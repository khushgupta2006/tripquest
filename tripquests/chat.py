"""
chat.py - DeepSeek V4 AI chat (via NVIDIA API) with itinerary mode, reviews, and experiences integration.
"""
import re, json
from openai import OpenAI


# ════════════════════════════════════════════════════════════
# HELPERS
# ════════════════════════════════════════════════════════════

def _is_hidden_gem(loc):
    v = loc.get("type of location", "").lower()
    return "hidden" in v or "local" in v


def _is_itinerary_request(message):
    m = message.lower()
    keywords = [
        "itinerary", "plan a trip", "day trip", "days in", "days at",
        "what to do in", "places to visit", "plan my trip", "schedule",
        "3 day", "2 day", "4 day", "5 day", "1 day", "7 day", "week in",
        "trip to", "visit", "travel to", "explore",
    ]
    return any(k in m for k in keywords)


def _extract_days(message):
    """Extract number of trip days from message. Default 3."""
    m = re.search(r'(\d+)\s*(?:day|days|night|nights)', message.lower())
    if m:
        return max(1, min(int(m.group(1)), 14))
    return 3


def _get_city_from_locations(message, locations):
    """Detect city name from message by matching against the locations dataset."""
    if not locations:
        return None
    msg_lower = message.lower()
    cities = set(loc.get("City", "").strip() for loc in locations if loc.get("City"))
    # Longest match first to avoid "Delhi" matching before "New Delhi"
    for city in sorted(cities, key=len, reverse=True):
        if city and city.lower() in msg_lower:
            return city.title()
    return None


def detect_city(message, locations):
    """Public helper for api.py to detect city before calling get_chat_response."""
    return _get_city_from_locations(message, locations)


def _get_city_list(locations):
    cities = sorted(set(loc.get("City", "") for loc in locations if loc.get("City")))
    return ", ".join(cities[:60])


# ════════════════════════════════════════════════════════════
# CONTEXT BUILDERS
# ════════════════════════════════════════════════════════════

def _build_context(locations, message=""):
    """
    General context builder for non-itinerary queries.
    Returns a formatted string of relevant locations.
    """
    if not locations:
        return "No locations loaded yet."

    msg_lower   = message.lower()
    is_planning = _is_itinerary_request(message)

    relevant = [
        loc for loc in locations
        if loc.get("City", "").lower() in msg_lower
        or loc.get("Place Name", "").lower() in msg_lower
    ]

    if relevant:
        pool = relevant[:50]
    elif is_planning:
        pool = locations[:20]
    else:
        pool = locations[:8]

    lines = []
    for loc in pool:
        badge = "GEM" if _is_hidden_gem(loc) else "Official"
        area  = loc.get("Area", "").strip() or loc.get("area", "").strip()
        parts = [loc.get("Place Name", ""), loc.get("City", "")]
        if area:
            parts.append(f"[{area}]")
        parts += [
            loc.get("Category", ""),
            loc.get("Vibe Description", "")[:60],
            f"Budget:{loc.get('Budget','').replace('?','Rs.').replace('₹','Rs.')}",
            badge,
        ]
        lines.append(" | ".join(p for p in parts if p))
    return "\n".join(lines)


def _build_itinerary_context(locations, city):
    """
    Build a structured location context for itinerary mode.
    Separates famous places from hidden gems for the given city.
    """
    city_lower = city.lower()
    city_locs  = [loc for loc in locations if loc.get("City", "").lower() == city_lower]

    if not city_locs:
        # Partial match fallback
        city_locs = [loc for loc in locations if city_lower in loc.get("City", "").lower()]

    famous = [loc for loc in city_locs if not _is_hidden_gem(loc)]
    gems   = [loc for loc in city_locs if _is_hidden_gem(loc)]

    def fmt(loc):
        area  = loc.get("Area", "").strip()
        parts = [loc.get("Place Name", "")]
        if area:
            parts.append(f"[{area}]")
        parts += [
            loc.get("Category", ""),
            loc.get("Vibe Description", "")[:80],
            f"Budget: {loc.get('Budget','').replace('?','Rs.').replace('₹','Rs.')}",
        ]
        return " | ".join(p for p in parts if p)

    ctx  = f"FAMOUS PLACES in {city} ({len(famous)} total):\n"
    ctx += "\n".join(fmt(l) for l in famous) if famous else "(none in dataset)"
    ctx += f"\n\nHIDDEN GEMS in {city} ({len(gems)} total):\n"
    ctx += "\n".join(fmt(l) for l in gems) if gems else "(none in dataset)"

    return ctx


# ════════════════════════════════════════════════════════════
# SYSTEM PROMPT
# ════════════════════════════════════════════════════════════

def _build_system_prompt(locations, language="English", message="",
                         interest_summary="", reviews_context="",
                         experiences_context=""):

    city_list = _get_city_list(locations)
    total     = len(locations)
    lang      = f"Respond in {language} only." if language != "English" else ""

    is_itinerary  = _is_itinerary_request(message)
    detected_city = _get_city_from_locations(message, locations) if is_itinerary else None
    days          = _extract_days(message) if is_itinerary else 3

    # ── Shared blocks ────────────────────────────────────────
    memory_block = ""
    if interest_summary:
        memory_block = f"""
RETURNING USER CONTEXT:
{interest_summary}
"""

    reviews_block = ""
    if reviews_context:
        reviews_block = f"""
REAL TRAVELER REVIEWS (from verified users on our platform):
{reviews_context}
"""

    experiences_block = ""
    if experiences_context:
        experiences_block = f"""
UPCOMING / ACTIVE EXPERIENCES on our platform:
{experiences_context}
"""

    # ════════════════════════════════════════════════════════
    # ITINERARY MODE — rich, structured prompt
    # ════════════════════════════════════════════════════════
    if is_itinerary and detected_city:
        itinerary_ctx = _build_itinerary_context(locations, detected_city)

        return f"""You are a local India travel expert who knows every city like a local. {lang}
{memory_block}
The user wants a {days}-DAY ITINERARY for {detected_city}.

VERIFIED LOCATION DATA FOR {detected_city.upper()}:
{itinerary_ctx}
{reviews_block}{experiences_block}
═══════════════════════════════════════════════
ITINERARY FORMAT — follow this exactly:
═══════════════════════════════════════════════

## 🗺️ {days} Days in {detected_city}

### Day 1 — [Zone / Neighbourhood name]
🌅 Morning → Place Name (Famous / ✨ Hidden Gem) — one punchy reason to go
☀️ Afternoon → Place Name (Famous / ✨ Hidden Gem) — one punchy reason to go
🌆 Evening → Place Name (Famous / ✨ Hidden Gem) — one punchy reason to go
🍽️ Food Stop → Dish name + where to eat it

(repeat for each day — cluster stops so they are geographically close)

Rules:
- Use ONLY places from the FAMOUS PLACES and HIDDEN GEMS lists above for {detected_city}.
- Include AT LEAST 1 ✨ Hidden Gem every single day — mark it clearly.
- Each day must have a different zone/neighbourhood so the traveller covers the whole city.
- Keep descriptions punchy, 1 sentence max per place.

───────────────────────────────────────────────

### 🗣️ What Travelers Say About {detected_city}
(If the REAL TRAVELER REVIEWS section above has reviews for {detected_city}, quote 3–5 of them here with the exact username and star rating. Format each as:)
★★★★★ "Quote here..." — Username

(If there are no reviews for {detected_city}, write: "Be the first to leave a review on TripQuest!")

───────────────────────────────────────────────

### 🎯 Experiences Happening in {detected_city}
(If the UPCOMING / ACTIVE EXPERIENCES section above has entries for {detected_city}, list them here. Format each as:)
• **Experience Title** | Category | Date & Time | Price | Host: Name

(If there are no experiences for {detected_city}, write: "No upcoming experiences listed yet — check back soon!")

───────────────────────────────────────────────

End with a quick 💡 2-line practical tip (best season to visit + one transport hack).
Be warm and punchy like a well-travelled friend giving advice over coffee — no corporate tone.

═══════════════════════════════════════════════
CRITICAL — STRUCTURED DATA (MUST INCLUDE):
═══════════════════════════════════════════════
After your full human-readable itinerary above, you MUST append a JSON code block.
This is used to render an interactive map. Wrap it in ```json ... ```.
Format:
{{
  "city": "{detected_city}",
  "duration": {days},
  "country": "India",
  "hero_image_query": "{detected_city} India travel landscape",
  "days": [
    {{
      "day": 1,
      "title": "Day title with zone name",
      "theme": "Spiritual / Historical / Nature / Culture",
      "stops": [
        {{
          "name": "Exact Place Name",
          "time": "07:00 AM",
          "duration_mins": 90,
          "category": "Temple|Fort|Market|Restaurant|Beach|Park|Museum|Monument|Ghat|Palace",
          "description": "One punchy sentence about this stop",
          "highlights": ["highlight 1", "highlight 2"],
          "budget": "Free",
          "rating": 4.5,
          "image_query": "Exact Place Name {detected_city} India",
          "tips": "One practical tip for this stop",
          "is_hidden_gem": false
        }}
      ]
    }}
  ]
}}
For budget: choose from Free / Rs.100-300 / Rs.300-700 / Rs.700+
For rating: estimate 3.8 to 5.0 based on popularity.
For highlights: 2-3 short bullet points.
For image_query: place name + city + India + descriptor.
For is_hidden_gem: true only for local hidden spots.
Include 3-4 stops per day. Use exact place names from the location data above.
The JSON block MUST be valid JSON. Do NOT skip this block."""

    # ════════════════════════════════════════════════════════
    # STANDARD MODE
    # ════════════════════════════════════════════════════════
    ctx = _build_context(locations, message)

    return f"""You are a local travel friend. Casual, warm, punchy. No formal tone.{' ' + lang if lang else ''}
{memory_block}
DATABASE OVERVIEW: {total} locations across: {city_list}
Speak confidently about any city in this list. For cities not in the list, use general knowledge and say so.

Rules:
- Greet briefly for hi/hello. No itinerary unprompted.
- For itinerary requests: cluster each day by zone. Format: Day N — [Zone]: 🌅Morning→place | ☀️Afternoon→place | 🌆Evening→place
- When a city has reviews, mention what real travelers said.
- Keep replies short and punchy.

LOCATION DATA (relevant to this query):
{ctx}
{reviews_block}{experiences_block}"""


# ════════════════════════════════════════════════════════════
# MAIN ENTRY POINT
# ════════════════════════════════════════════════════════════

def get_chat_response(message, locations, api_key,
                      model="deepseek-ai/deepseek-v4-pro",
                      max_tokens=16384, language="English",
                      history=None, interest_summary="",
                      reviews_context="", experiences_context=""):
    try:
        # Itinerary responses need more tokens for full day-by-day + reviews + experiences + JSON
        if _is_itinerary_request(message):
            max_tokens = max(max_tokens, 4000)

        prompt = _build_system_prompt(
            locations, language, message,
            interest_summary, reviews_context, experiences_context
        )

        # Build messages list in OpenAI chat format
        messages = [{"role": "system", "content": prompt}]

        if history:
            for h in history:
                role = h.get("role", "user")
                if role not in ("user", "assistant"):
                    role = "user"
                messages.append({"role": role, "content": h.get("content", "")})

        messages.append({"role": "user", "content": message})

        # Use OpenAI SDK with NVIDIA's OpenAI-compatible endpoint
        client = OpenAI(
            base_url="https://integrate.api.nvidia.com/v1",
            api_key=api_key
        )

        completion = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=0.7,
            top_p=0.95,
            max_tokens=max_tokens,
            extra_body={"chat_template_kwargs": {"thinking": False}},
            stream=True
        )

        # Collect streamed response
        full_response = ""
        for chunk in completion:
            if not getattr(chunk, "choices", None):
                continue
            if chunk.choices and chunk.choices[0].delta.content is not None:
                full_response += chunk.choices[0].delta.content

        return full_response.strip() if full_response.strip() else "Error: Empty response from DeepSeek V4"

    except Exception as e:
        return f"Error: {str(e)}"



def extract_itinerary_json(reply):
    """
    Extract structured itinerary JSON from an AI reply.
    Returns (clean_reply, itinerary_dict) or (reply, None) if no JSON found.
    """
    if not reply:
        return reply, None

    # Try to find ```json ... ``` block
    pattern = r'```json\s*\n?(.*?)\n?\s*```'
    match = re.search(pattern, reply, re.DOTALL)

    if not match:
        # Fallback: try to find a raw JSON object starting with {"city"
        pattern2 = r'(\{[^{}]*"city"[^{}]*"days"\s*:\s*\[.*?\]\s*\})'
        match = re.search(pattern2, reply, re.DOTALL)

    if not match:
        return reply, None

    json_str = match.group(1).strip()
    # Remove the JSON block from the reply text
    clean_reply = reply[:match.start()].rstrip()

    try:
        itinerary = json.loads(json_str)
        # Validate basic structure
        if "days" in itinerary and isinstance(itinerary["days"], list):
            return clean_reply, itinerary
    except json.JSONDecodeError:
        # Try to fix common JSON issues (trailing commas, etc.)
        try:
            # Remove trailing commas before } or ]
            fixed = re.sub(r',\s*([}\]])', r'\1', json_str)
            itinerary = json.loads(fixed)
            if "days" in itinerary and isinstance(itinerary["days"], list):
                return clean_reply, itinerary
        except json.JSONDecodeError:
            pass

    return reply, None

