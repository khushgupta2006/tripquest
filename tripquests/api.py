"""
api.py — All Flask routes
"""
from flask import Blueprint, request, jsonify, current_app, session, redirect, Response, make_response
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from csv_manager import CSVManager
from weather_distance import get_weather, get_distance, weather_emoji
from recommender import get_recommendations, explain_recommendation
from collab import (create_room, get_room, join_room, add_message as collab_add_message,
                    add_itinerary_stop, remove_itinerary_stop,
                    add_expense, settle_expense, get_balances)
from memory import (get_or_create_user, add_message as mem_add,
                    get_history_for_llm, get_interest_summary,
                    get_sessions, get_session_messages,
                    clear_user_history, get_all_users,
                    save_trip, get_saved_trips, delete_trip,
                    add_review, get_reviews, verify_place)
from mongo_reviews import (get_mongo_reviews, build_review_context,
                           get_review_summary, get_city_from_message,
                           get_mongo_experiences, build_experience_context)
from chat import get_chat_response, detect_city, extract_itinerary_json
import uuid, os, json, re, requests

api_blueprint = Blueprint("api", __name__)
csv_manager   = CSVManager()

limiter = Limiter(key_func=get_remote_address, default_limits=[])

def _sanitize(text, max_len=2000):
    """Strip HTML tags and enforce a length cap."""
    text = re.sub(r'<[^>]+>', '', str(text))
    return text[:max_len].strip()

def _safe_name(text, max_len=60):
    """Allow only letters, numbers, spaces, hyphens for names."""
    text = re.sub(r'[^\w\s\-]', '', str(text))
    return text[:max_len].strip()


def _get_user_ip():
    return (request.headers.get("X-Forwarded-For","").split(",")[0].strip()
            or request.headers.get("X-Real-IP","")
            or request.remote_addr
            or "0.0.0.0")

def _resolve_user():
    """Return uid for the current request.
    Google-logged-in users get a stable ID; anonymous users get IP-hashed ID."""
    google = session.get("google_user")
    if google and google.get("id"):
        uid, user = get_or_create_user("google:" + google["id"])
        return uid
    return get_or_create_user(_get_user_ip())[0]


# ── Admin auth ─────────────────────────────────────────────
@api_blueprint.route("/admin-login", methods=["POST"])
def admin_login():
    if request.form.get("password","").strip() == current_app.config.get("ADMIN_PASSWORD",""):
        session["admin_logged_in"] = True; session.modified = True
        return redirect("/admin")
    return redirect("/admin?error=1")

@api_blueprint.route("/admin-logout")
def admin_logout():
    session.clear(); return redirect("/admin")

def _admin():
    if not session.get("admin_logged_in"):
        return jsonify({"error":"Unauthorized"}), 401
    return None


# ── Chat ───────────────────────────────────────────────────
@api_blueprint.route("/chat", methods=["POST"])
@limiter.limit("20 per minute")
def chat():
    body = request.get_json(silent=True) or {}
    msg  = _sanitize(body.get("message",""), max_len=2000)
    lang = _sanitize(body.get("language","English"), max_len=50)
    if not msg: return jsonify({"error":"message required"}),400
    key = current_app.config.get("NVIDIA_API_KEY","")
    if not key: return jsonify({"error":"NVIDIA API key not set in .env"}),500

    uid = _resolve_user()
    history = get_history_for_llm(uid)
    summary = get_interest_summary(uid)
    locations = csv_manager.load_locations()

    # ── Detect city (from reviews DB first, then locations CSV as fallback) ──
    mongo_revs    = get_mongo_reviews()
    detected_city = get_city_from_message(msg, mongo_revs) or detect_city(msg, locations)

    # ── Build reviews context ──
    review_ctx = ""
    if mongo_revs:
        review_lines  = build_review_context(mongo_revs, city=detected_city, max_reviews=10)
        review_summary = get_review_summary(mongo_revs)
        review_ctx = review_summary
        if review_lines:
            review_ctx += "\n" + review_lines

    # ── Build experiences context ──
    mongo_exps = get_mongo_experiences()
    exp_ctx    = build_experience_context(mongo_exps, city=detected_city, max_exp=6)

    reply = get_chat_response(msg, locations, key,
                              current_app.config.get("NVIDIA_MODEL","deepseek-ai/deepseek-v4-pro"),
                              current_app.config.get("MAX_TOKENS", 500),
                              lang, history=history, interest_summary=summary,
                              reviews_context=review_ctx,
                              experiences_context=exp_ctx)

    mem_add(uid, "user", msg)

    # Extract structured itinerary JSON FIRST, then store CLEAN reply in memory
    # (never store the raw ```json block in memory — it pollutes history display)
    clean_reply, itinerary_data = extract_itinerary_json(reply)
    mem_add(uid, "assistant", clean_reply)

    response = {"reply": clean_reply, "user_id": uid}
    if itinerary_data:
        response["itinerary"] = itinerary_data
    return jsonify(response)


# ── Sessions (chat history sidebar) ───────────────────────
@api_blueprint.route("/sessions")
def get_user_sessions():
    uid = _resolve_user()
    sessions = get_sessions(uid)
    sidebar = [{"id": s["id"], "title": s["title"], "date": s["date"]} for s in sessions]
    return jsonify({"sessions": sidebar, "user_id": uid})

@api_blueprint.route("/sessions/<sid>")
def get_session(sid):
    uid = _resolve_user()
    msgs = get_session_messages(uid, sid)
    return jsonify({"messages": msgs})

@api_blueprint.route("/clear-history", methods=["POST"])
def clear_history():
    uid = _resolve_user()
    clear_user_history(uid)
    session.pop("view_history", None); session.modified = True
    return jsonify({"ok": True})


# ── Saved Trips ────────────────────────────────────────────
@api_blueprint.route("/trips", methods=["GET"])
def list_trips():
    uid = _resolve_user()
    return jsonify({"trips": get_saved_trips(uid)})

@api_blueprint.route("/trips", methods=["POST"])
@limiter.limit("30 per hour")
def create_trip():
    uid = _resolve_user()
    body = request.get_json(silent=True) or {}
    title   = _sanitize(body.get("title","My Trip"), max_len=200)
    content = _sanitize(body.get("content",""), max_len=10000)
    if not content: return jsonify({"error":"content required"}),400
    trip = save_trip(uid, title, content)
    return jsonify({"trip": trip})

@api_blueprint.route("/trips/<tid>", methods=["DELETE"])
def remove_trip(tid):
    uid = _resolve_user()
    delete_trip(uid, tid)
    return jsonify({"ok": True})


# ── Share Itinerary ────────────────────────────────────────
@api_blueprint.route("/share", methods=["POST"])
@limiter.limit("20 per hour")
def share_trip():
    body    = request.get_json(silent=True) or {}
    content = _sanitize(body.get("content",""), max_len=10000)
    title   = _sanitize(body.get("title","Shared Trip"), max_len=200)
    if not content: return jsonify({"error":"content required"}),400
    share_id = str(uuid.uuid4())[:8]
    base_dir    = os.path.dirname(os.path.abspath(__file__))
    shares_file = os.path.join(base_dir, "data", "shared_trips.json")
    try:
        with open(shares_file,"r") as f: shares = json.load(f)
    except: shares = {}
    from datetime import datetime
    shares[share_id] = {"title":title,"content":content,
                        "created_at":datetime.now().strftime("%Y-%m-%d %H:%M")}
    with open(shares_file,"w") as f: json.dump(shares, f, indent=2)
    return jsonify({"share_id":share_id,"url":f"/trip/{share_id}"})

@api_blueprint.route("/share/<sid>")
def get_shared(sid):
    base_dir    = os.path.dirname(os.path.abspath(__file__))
    shares_file = os.path.join(base_dir, "data","shared_trips.json")
    try:
        with open(shares_file,"r") as f: shares = json.load(f)
        if sid in shares: return jsonify(shares[sid])
    except: pass
    return jsonify({"error":"Not found"}), 404


# ── Reviews & Verify ──────────────────────────────────────
@api_blueprint.route("/reviews/<path:place>", methods=["GET"])
def place_reviews(place):
    return jsonify(get_reviews(place))

@api_blueprint.route("/reviews/<path:place>", methods=["POST"])
@limiter.limit("10 per hour")
def post_review(place):
    uid = _resolve_user()
    body    = request.get_json(silent=True) or {}
    try:
        rating = int(body.get("rating", 5))
    except (ValueError, TypeError):
        return jsonify({"error":"rating must be a number"}),400
    comment = _sanitize(body.get("comment",""), max_len=1000)
    verify  = bool(body.get("verify", False))
    if not 1 <= rating <= 5: return jsonify({"error":"rating must be 1-5"}),400
    add_review(place, uid, rating, comment, verify)
    return jsonify(get_reviews(place))

@api_blueprint.route("/verify/<path:place>", methods=["POST"])
def verify_gem(place):
    uid = _resolve_user()
    count = verify_place(place, uid)
    return jsonify({"verify_count":count,"locally_verified":count>=3})


# ── Surprise Me ────────────────────────────────────────────
@api_blueprint.route("/surprise", methods=["POST"])
@limiter.limit("10 per minute")
def surprise_me():
    import random
    body      = request.get_json(silent=True) or {}
    lang      = body.get("language","English")
    locations = csv_manager.load_locations()
    gems = [l for l in locations if "hidden" in l.get("type of location","").lower()
            or "local" in l.get("type of location","").lower()]
    pool = gems if gems else locations
    if not pool: return jsonify({"error":"No locations loaded"}),400
    pick  = random.choice(pool)
    city  = pick.get("City","")
    name  = pick.get("Place Name","")
    prompt = f"Surprise me! Plan a fun day trip to {city} centred around {name}. Be exciting and punchy!"
    key   = current_app.config.get("NVIDIA_API_KEY","")
    uid = _resolve_user()

    # ── Include MongoDB reviews for the surprise city ──
    mongo_revs = get_mongo_reviews()
    review_ctx = ""
    if mongo_revs:
        review_lines = build_review_context(mongo_revs, city=city, max_reviews=5)
        if review_lines:
            review_ctx = get_review_summary(mongo_revs) + "\n" + review_lines

    reply = get_chat_response(prompt, locations, key,
                              current_app.config.get("NVIDIA_MODEL","deepseek-ai/deepseek-v4-pro"),
                              current_app.config.get("MAX_TOKENS",500), lang,
                              reviews_context=review_ctx)
    mem_add(uid, "user",      "🎲 Surprise me!")
    mem_add(uid, "assistant", reply)
    return jsonify({"reply":reply,"destination":city,"place":name})


# ── Compare ────────────────────────────────────────────────
@api_blueprint.route("/compare", methods=["POST"])
@limiter.limit("10 per minute")
def compare_trips():
    body  = request.get_json(silent=True) or {}
    city1 = _safe_name(body.get("city1",""), max_len=100)
    city2 = _safe_name(body.get("city2",""), max_len=100)
    try:
        days = max(1, min(int(body.get("days", 3)), 14))
    except (ValueError, TypeError):
        days = 3
    lang  = _sanitize(body.get("language","English"), max_len=50)
    if not city1 or not city2: return jsonify({"error":"city1 and city2 required"}),400
    key       = current_app.config.get("NVIDIA_API_KEY","")
    locations = csv_manager.load_locations()
    prompt = (f"Compare {city1} vs {city2} for a {days}-day trip. "
              f"Side-by-side: best for, vibe, budget, hidden gems, food. "
              f"End with a clear recommendation for different traveller types.")
    reply = get_chat_response(prompt, locations, key,
                              current_app.config.get("NVIDIA_MODEL","deepseek-ai/deepseek-v4-pro"),
                              current_app.config.get("MAX_TOKENS",600), lang)
    return jsonify({"reply":reply})


# ── Locations ──────────────────────────────────────────────
@api_blueprint.route("/locations")
def get_locations():
    locs = csv_manager.load_locations()
    return jsonify({**csv_manager.stats(),"locations":locs})

# ── Weather ────────────────────────────────────────────────
@api_blueprint.route("/weather/<city>")
@limiter.limit("30 per minute")
def weather(city):
    key = current_app.config.get("WEATHER_API_KEY","")
    if not key: return jsonify({"error":"Weather key not set"}),500
    d = get_weather(city, key)
    if not d: return jsonify({"error":"City not found"}),404
    d["emoji"] = weather_emoji(d["condition"], d["is_day"])
    return jsonify(d)

# ── Distance ───────────────────────────────────────────────
@api_blueprint.route("/distance")
def distance():
    orig = request.args.get("from","").strip()
    dest = request.args.get("to","").strip()
    if not orig or not dest: return jsonify({"error":"Need from and to"}),400
    key = current_app.config.get("ORS_API_KEY","")
    d = get_distance(orig, dest, key)
    if not d: return jsonify({"error":"Could not calculate"}),404
    return jsonify(d)

# ── Track view ─────────────────────────────────────────────
@api_blueprint.route("/track-view", methods=["POST"])
def track_view():
    name = (request.get_json(silent=True) or {}).get("place_name","").strip()
    if not name: return jsonify({"error":"place_name required"}),400
    history = session.get("view_history",[])
    history = [h for h in history if h.lower()!=name.lower()]
    history.insert(0,name); session["view_history"]=history[:20]; session.modified=True
    return jsonify({"ok":True})

# ── Recommendations ────────────────────────────────────────
@api_blueprint.route("/recommendations")
def recommendations():
    history   = session.get("view_history",[])
    locations = csv_manager.load_locations()
    recs      = get_recommendations(history, locations, top_n=int(request.args.get("n",4)))
    hist_locs = [l for l in locations if l.get("Place Name","") in history]
    result    = [{"Place Name":r.get("Place Name",""),"City":r.get("City",""),
                  "Category":r.get("Category",""),"Vibe Description":r.get("Vibe Description",""),
                  "Budget":r.get("Budget","").replace("₹","Rs.").replace("?","Rs."),
                  "type of location":r.get("type of location",""),
                  "reason":explain_recommendation(r,hist_locs)} for r in recs]
    return jsonify({"recommendations":result,"based_on":history[:5],"history_count":len(history)})

# ── Submit gem ─────────────────────────────────────────────
@api_blueprint.route("/submit-gem", methods=["POST"])
@limiter.limit("5 per hour")
def submit_gem():
    data = request.get_json(silent=True) or {}
    for f in ["name","city","category","description"]:
        if not data.get(f): return jsonify({"error":f"'{f}' required"}),400
    clean = {
        "name":        _sanitize(data["name"], 200),
        "city":        _safe_name(data["city"], 100),
        "category":    _sanitize(data["category"], 100),
        "description": _sanitize(data["description"], 2000),
    }
    return jsonify({"message":"Submitted!","gem_id":csv_manager.add_pending_gem(clean)})

# ── Admin routes ───────────────────────────────────────────
@api_blueprint.route("/upload-csv", methods=["POST"])
def upload_csv():
    e=_admin()
    if e: return e
    if "csv_file" not in request.files: return jsonify({"error":"No file"}),400
    f = request.files["csv_file"]
    if not f.filename.lower().endswith(".csv"): return jsonify({"error":"CSV only"}),400
    try:
        count,preview = csv_manager.upload_csv(f)
        return jsonify({"message":f"CSV loaded — {count} locations.","count":count,"preview":preview[:10]})
    except Exception as ex: return jsonify({"error":str(ex)}),500

@api_blueprint.route("/pending-gems")
def get_pending_gems():
    e=_admin()
    if e: return e
    p=csv_manager.get_pending_gems(); return jsonify({"pending":p,"count":len(p)})

@api_blueprint.route("/approve-gem/<gid>", methods=["POST"])
def approve_gem(gid):
    e=_admin()
    if e: return e
    try: gem=csv_manager.approve_gem(gid); return jsonify({"message":f"'{gem['Place Name']}' approved!"})
    except ValueError as ex: return jsonify({"error":str(ex)}),404

@api_blueprint.route("/reject-gem/<gid>", methods=["POST"])
def reject_gem(gid):
    e=_admin()
    if e: return e
    try: csv_manager.reject_gem(gid); return jsonify({"message":"Rejected."})
    except ValueError as ex: return jsonify({"error":str(ex)}),404

@api_blueprint.route("/export-csv")
def export_csv():
    e=_admin()
    if e: return e
    return Response(csv_manager.export_csv(),mimetype="text/csv",
                    headers={"Content-Disposition":"attachment; filename=culturequest_locations.csv"})

@api_blueprint.route("/admin/users")
def admin_users():
    e=_admin()
    if e: return e
    return jsonify({"users":get_all_users()})

@api_blueprint.route("/admin/users/<uid>/clear", methods=["POST"])
def admin_clear_user(uid):
    e=_admin()
    if e: return e
    clear_user_history(uid)
    return jsonify({"ok":True})

# ── Collab rooms ───────────────────────────────────────────
@api_blueprint.route("/room/create", methods=["POST"])
@limiter.limit("10 per hour")
def room_create():
    body=request.get_json(silent=True) or {}
    creator=_safe_name(body.get("creator",""), max_len=60)
    trip_name=_sanitize(body.get("trip_name","My Trip"), max_len=200)
    if not creator: return jsonify({"error":"creator name required"}),400
    return jsonify(create_room(creator,trip_name))

@api_blueprint.route("/room/<rid>")
def room_get(rid):
    room=get_room(rid)
    if not room: return jsonify({"error":"Room not found"}),404
    return jsonify(room)

@api_blueprint.route("/room/<rid>/join", methods=["POST"])
def room_join(rid):
    name=(request.get_json(silent=True) or {}).get("name","").strip()
    if not name: return jsonify({"error":"name required"}),400
    try: return jsonify(join_room(rid,name))
    except ValueError as e: return jsonify({"error":str(e)}),404

@api_blueprint.route("/room/<rid>/message", methods=["POST"])
@limiter.limit("60 per minute")
def room_message(rid):
    body=request.get_json(silent=True) or {}
    sender=_safe_name(body.get("sender",""), max_len=60)
    text=_sanitize(body.get("text",""), max_len=1000)
    if not sender or not text: return jsonify({"error":"sender and text required"}),400
    return jsonify(collab_add_message(rid,sender,text))

@api_blueprint.route("/room/<rid>/itinerary", methods=["POST"])
def room_add_stop(rid):
    body=request.get_json(silent=True) or {}
    added_by=body.get("added_by","").strip()
    stop={"day":body.get("day","Day 1"),"time":body.get("time",""),
          "place":body.get("place","").strip(),"city":body.get("city","").strip(),
          "note":body.get("note","").strip()}
    if not stop["place"]: return jsonify({"error":"place required"}),400
    return jsonify(add_itinerary_stop(rid,added_by,stop))

@api_blueprint.route("/room/<rid>/itinerary/<stop_id>", methods=["DELETE"])
def room_remove_stop(rid,stop_id):
    try: remove_itinerary_stop(rid,stop_id); return jsonify({"ok":True})
    except ValueError as e: return jsonify({"error":str(e)}),404

@api_blueprint.route("/room/<rid>/expense", methods=["POST"])
def room_add_expense(rid):
    body=request.get_json(silent=True) or {}
    paid_by=body.get("paid_by","").strip(); description=body.get("description","").strip()
    amount=body.get("amount",0); split_among=body.get("split_among",[])
    if not paid_by or not description or not amount or not split_among:
        return jsonify({"error":"paid_by, description, amount, split_among required"}),400
    try: return jsonify(add_expense(rid,paid_by,description,float(amount),split_among))
    except Exception as e: return jsonify({"error":str(e)}),500

@api_blueprint.route("/room/<rid>/expense/<eid>/settle", methods=["POST"])
def room_settle(rid,eid):
    member=(request.get_json(silent=True) or {}).get("member","").strip()
    if not member: return jsonify({"error":"member required"}),400
    settle_expense(rid,eid,member); return jsonify({"ok":True})

@api_blueprint.route("/room/<rid>/balances")
def room_balances(rid):
    try: return jsonify(get_balances(rid))
    except Exception as e: return jsonify({"error":str(e)}),500

@api_blueprint.route("/health")
def health():
    return jsonify({"status":"ok",
                    "nvidia":bool(current_app.config.get("NVIDIA_API_KEY")),
                    "weather":bool(current_app.config.get("WEATHER_API_KEY")),
                    "ors":bool(current_app.config.get("ORS_API_KEY")),
                    **csv_manager.stats()})


# ── Pexels Image Proxy ─────────────────────────────────────
@api_blueprint.route("/pexels-image")
@limiter.limit("120 per minute")
def pexels_image():
    """Server-side proxy for Pexels API to avoid CORS issues."""
    query = _sanitize(request.args.get("q", ""), max_len=200)
    if not query:
        return jsonify({"error": "q param required"}), 400

    pexels_key = current_app.config.get("PEXELS_API", "")
    if not pexels_key:
        return jsonify({"error": "Pexels API not configured"}), 503

    try:
        resp = requests.get(
            "https://api.pexels.com/v1/search",
            params={"query": query, "per_page": 1, "orientation": "landscape"},
            headers={"Authorization": pexels_key},
            timeout=5
        )
        if not resp.ok:
            return jsonify({"url": None}), 200
        data = resp.json()
        photos = data.get("photos", [])
        if photos:
            src = photos[0].get("src", {})
            return jsonify({
                "url": src.get("large") or src.get("medium"),
                "thumb": src.get("tiny"),
                "photographer": photos[0].get("photographer", ""),
                "pexels_url": photos[0].get("url", "")
            })
        return jsonify({"url": None}), 200
    except Exception as e:
        return jsonify({"url": None, "error": str(e)}), 200


# ── Save Full Itinerary ────────────────────────────────────
@api_blueprint.route("/save-itinerary", methods=["POST"])
@limiter.limit("30 per hour")
def save_itinerary():
    """Save a full structured itinerary (text + JSON data) as a named trip."""
    uid = _resolve_user()
    body = request.get_json(silent=True) or {}
    title   = _sanitize(body.get("title", "My Itinerary"), max_len=200)
    content = _sanitize(body.get("content", ""), max_len=15000)
    city    = _sanitize(body.get("city", ""), max_len=100)
    days    = body.get("days", 0)
    if not content:
        return jsonify({"error": "content required"}), 400
    if city and days:
        full_title = f"{city} — {days} Day{'s' if days != 1 else ''} Itinerary"
    else:
        full_title = title
    trip = save_trip(uid, full_title, content)
    return jsonify({"trip": trip, "message": "Itinerary saved!"})