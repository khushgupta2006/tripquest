"""
mongo_reviews.py — Fetches user reviews and experiences from the Node.js/MongoDB
backend and formats them as context for the chatbot's LLM prompt.
"""

import httpx
import time
import threading
from datetime import datetime

# ── Cache config ────────────────────────────────────────────
CACHE_TTL = 300  # 5 minutes

_cache      = {"reviews": [], "fetched_at": 0}
_cache_lock = threading.Lock()

_exp_cache      = {"experiences": [], "fetched_at": 0}
_exp_cache_lock = threading.Lock()

NODE_REVIEWS_URL     = "http://127.0.0.1:3000/api/reviews-for-chatbot"
NODE_EXPERIENCES_URL = "http://127.0.0.1:3000/api/experiences-for-chatbot"


# ════════════════════════════════════════════════════════════
# REVIEWS
# ════════════════════════════════════════════════════════════

def _fetch_reviews_from_mongo():
    try:
        resp = httpx.get(NODE_REVIEWS_URL, timeout=8)
        if resp.status_code == 200:
            return resp.json().get("reviews", [])
    except Exception as e:
        print(f"[mongo_reviews] Error fetching reviews: {e}")
    return []


def get_mongo_reviews(force_refresh=False):
    """Return cached MongoDB reviews. Refreshes if stale (>5 min)."""
    with _cache_lock:
        now = time.time()
        if force_refresh or (now - _cache["fetched_at"]) > CACHE_TTL:
            reviews = _fetch_reviews_from_mongo()
            _cache["reviews"]    = reviews
            _cache["fetched_at"] = now
            print(f"[mongo_reviews] Reviews cache refreshed: {len(reviews)} loaded")
        return _cache["reviews"]


def build_review_context(reviews, city=None, max_reviews=15):
    """
    Build a concise review context string for the LLM.
    Filters by city if specified, then sorts by rating/recency.
    """
    if not reviews:
        return ""

    if city:
        filtered = [r for r in reviews if r.get("city", "").lower() == city.lower()]
        if filtered:
            reviews = filtered

    reviews = sorted(reviews, key=lambda r: (-r.get("rating", 0), r.get("createdAt", "")))
    reviews = reviews[:max_reviews]

    if not reviews:
        return ""

    lines = []
    for r in reviews:
        city_name = r.get("city", "Unknown")
        state     = r.get("state", "")
        rating    = r.get("rating", 0)
        text      = r.get("reviewText", "").strip()
        user      = r.get("username", "Traveler")
        if len(text) > 120:
            text = text[:117] + "..."
        stars = "★" * rating + "☆" * (5 - rating)
        lines.append(f"{city_name}, {state} | {stars} | \"{text}\" — {user}")

    return "\n".join(lines)


def get_review_summary(reviews):
    """Generate aggregate stats: total reviews, top-rated cities."""
    if not reviews:
        return ""

    total  = len(reviews)
    cities = set(r.get("city", "") for r in reviews if r.get("city"))

    city_ratings = {}
    for r in reviews:
        c = r.get("city", "")
        if c:
            city_ratings.setdefault(c, []).append(r.get("rating", 0))

    city_avgs = sorted(
        [(c, round(sum(v)/len(v), 1), len(v)) for c, v in city_ratings.items()],
        key=lambda x: (-x[1], -x[2])
    )[:5]

    top_str = ", ".join(f"{c} ({avg}★, {cnt} reviews)" for c, avg, cnt in city_avgs)
    return f"{total} real traveler reviews across {len(cities)} cities. Top-rated: {top_str}"


def get_city_from_message(message, reviews):
    """Detect city from message based on cities present in the reviews database."""
    if not message or not reviews:
        return None
    msg_lower = message.lower()
    cities = set(r.get("city", "").lower() for r in reviews if r.get("city"))
    for city in sorted(cities, key=len, reverse=True):
        if city and city in msg_lower:
            return city.title()
    return None


# ════════════════════════════════════════════════════════════
# EXPERIENCES
# ════════════════════════════════════════════════════════════

def _fetch_experiences_from_mongo():
    try:
        resp = httpx.get(NODE_EXPERIENCES_URL, timeout=8)
        if resp.status_code == 200:
            return resp.json().get("experiences", [])
    except Exception as e:
        print(f"[mongo_reviews] Error fetching experiences: {e}")
    return []


def get_mongo_experiences(force_refresh=False):
    """Return cached MongoDB experiences. Refreshes if stale (>5 min)."""
    with _exp_cache_lock:
        now = time.time()
        if force_refresh or (now - _exp_cache["fetched_at"]) > CACHE_TTL:
            exps = _fetch_experiences_from_mongo()
            _exp_cache["experiences"] = exps
            _exp_cache["fetched_at"]  = now
            print(f"[mongo_reviews] Experiences cache refreshed: {len(exps)} loaded")
        return _exp_cache["experiences"]


def build_experience_context(experiences, city=None, max_exp=8):
    """
    Build a concise experience context string for the LLM.
    Filters to the given city; formats each experience on one line.
    """
    if not experiences:
        return ""

    if city:
        filtered = [e for e in experiences if e.get("city", "").lower() == city.lower()]
        experiences = filtered if filtered else []

    if not experiences:
        return ""

    experiences = experiences[:max_exp]

    lines = []
    for e in experiences:
        title    = e.get("title", "")
        cat      = e.get("category", "")
        date_raw = e.get("date", "")
        time_str = (e.get("time", "") or "").strip()
        price    = "Free" if e.get("isFree") else f"₹{e.get('price', '?')}"
        host     = e.get("hostName", "Unknown Host")
        desc     = (e.get("description", "") or "").strip()[:80]

        date_str = ""
        if date_raw:
            try:
                d = datetime.fromisoformat(str(date_raw)[:10])
                date_str = d.strftime("%d %b %Y")
            except Exception:
                date_str = str(date_raw)[:10]

        parts = [title, cat]
        if date_str:
            parts.append(date_str + (f" {time_str}" if time_str else ""))
        parts += [price, f"Host: {host}"]
        if desc:
            parts.append(desc)

        lines.append(" | ".join(p for p in parts if p))

    return "\n".join(lines)
