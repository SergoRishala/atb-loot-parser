"""Кружечок «Контакти» на сайті: де знайти власника й форма для відгуків і побажань.

Контакти: meta k=contacts, редагуються в адмінці → «Відгуки й контакти». У коді особистих даних немає (репозиторій відкритий).
Відгуки: таблиця feedback (supabase_stats.sql); новий одразу йде адміну в Telegram (notify.on_feedback).
"""
import hashlib
import json
import re
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlparse

from flask import jsonify, request

import notify

S = {}
KINDS = ("review", "wish", "bug")
SOCIAL = {"telegram": ("https://t.me/", ("t.me", "telegram.me"), r"[A-Za-z]\w{3,31}"),
          "instagram": ("https://www.instagram.com/", ("instagram.com",), r"[\w.]{1,30}"),
          "tiktok": ("https://www.tiktok.com/@", ("tiktok.com",), r"[\w.]{2,24}"),
          "facebook": ("https://www.facebook.com/", ("facebook.com", "fb.com"), r"[\w.\-]{3,60}")}
TYPES = (*SOCIAL, "viber", "whatsapp", "phone", "email", "site")
DEF = {"on": True, "title": "Контакти", "text": "", "items": []}
_c = {"t": 0, "v": None}


# ─────────── контакти ───────────
def clean_item(x):
    """Один контакт → {t, v, l, href} або None, якщо значення не схоже на такий контакт. Посилання будує лише сервер."""
    if not isinstance(x, dict) or x.get("t") not in TYPES:
        return None
    t, v = x["t"], str(x.get("v") or "").strip()[:200]
    label = " ".join(str(x.get("l") or "").split())[:40]
    if t in SOCIAL:
        base, hosts, rx = SOCIAL[t]
        nick = v
        if re.match(r"https?://", v, re.I) or v.lower().removeprefix("www.").split("/")[0] in hosts:
            u = urlparse(v if "://" in v else "https://" + v)
            if (u.hostname or "").lower().removeprefix("www.").removeprefix("m.") not in hosts:
                return None
            nick = u.path.strip("/").split("/")[0]
            pid = re.search(r"(?:^|&)id=(\d{5,20})(?:&|$)", u.query)
            if t == "facebook" and nick == "profile.php":              # профіль без ніка: лишаємо номер
                return None if not pid else {"t": t, "v": "facebook.com/profile.php?id=" + pid[1], "l": label, "href": base + "profile.php?id=" + pid[1]}
        nick = nick.lstrip("@")
        if not re.fullmatch(rx, nick, re.A):
            return None
        v, href = ("" if t == "facebook" else "@") + nick, base + nick
    elif t in ("viber", "whatsapp", "phone"):
        n = re.sub(r"[\s()\-.]", "", v)
        if re.fullmatch(r"0\d{9}", n):
            n = "+38" + n
        n = "+" + n.lstrip("+")
        if not re.fullmatch(r"\+\d{9,15}", n):
            return None
        v, href = n, {"viber": "viber://chat?number=" + quote(n, safe=""), "whatsapp": "https://wa.me/" + n[1:], "phone": "tel:" + n}[t]
    elif t == "email":
        if not re.fullmatch(r"[\w.+\-]+@[\w\-]+(\.[\w\-]+)+", v, re.A):
            return None
        href = "mailto:" + v
    else:
        href = v if re.match(r"https?://", v, re.I) else "https://" + v
        if not re.fullmatch(r"https?://[^\s/\"'<>]+\.[^\s\"'<>]+", href, re.I):
            return None
        v = re.sub(r"^https?://(www\.)?", "", href, flags=re.I).rstrip("/")
    return {"t": t, "v": v, "l": label, "href": href}


def clean(v):
    v = v if isinstance(v, dict) else {}
    items = v.get("items") if isinstance(v.get("items"), list) else []
    return {"on": v.get("on", True) is not False, "title": " ".join(str(v.get("title") or "").split())[:24] or DEF["title"],
            "text": str(v.get("text") or "").strip()[:500], "items": [y for y in map(clean_item, items[:12]) if y]}


def _read():
    if S["supa_on"]():
        return clean((S["supa_req"]("GET", "meta?k=eq.contacts&select=v").json() or [{}])[0].get("v"))
    return clean(S["load_admin"]()["site"].get("contacts"))


def cfg():
    if _c["v"] is None or time.time() - _c["t"] > 60:
        try:
            _c["v"] = _read()
        except Exception:
            _c["v"] = _c["v"] or clean(None)
        _c["t"] = time.time()
    return _c["v"]


def api_admin_contacts():
    if request.method == "GET":
        try:
            return jsonify({"ok": True, "contacts": _read()})      # редактор має бачити саме базу, інакше затре її запасними значеннями
        except Exception as e:
            return jsonify({"error": "База не відповіла: " + str(e)[:150]}), 502
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return jsonify({"error": "Порожній запит"}), 400
    for x in (d.get("items") if isinstance(d.get("items"), list) else [])[:12]:
        if not clean_item(x):
            return jsonify({"error": f"Перевір контакт: «{str((x or {}).get('v') if isinstance(x, dict) else x)[:60]}»"}), 400
    v = clean(d)
    if S["PUBLIC"] and not S["supa_on"]():
        return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
    try:
        if S["supa_on"]():
            S["supa_req"]("POST", "meta?on_conflict=k", data=json.dumps([{"k": "contacts", "v": v}], ensure_ascii=False).encode(),
                          headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        else:
            with S["_admin_lock"]:
                ad = S["load_admin"]()
                ad["site"]["contacts"] = v
                S["save_admin"](ad)
    except Exception as e:
        return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    _c.update(t=time.time(), v=v)
    return jsonify({"ok": True, "contacts": v})


# ─────────── відгуки ───────────
def _count(path):
    r = S["supa_req"]("HEAD", path, headers={"Prefer": "count=exact", "Range": "0-0"})
    return int(r.headers.get("Content-Range", "*/0").split("/")[-1] or 0)


def _since(**k):
    return quote((datetime.now(timezone.utc) - timedelta(**k)).isoformat(timespec="seconds"))


def api_feedback():
    d = request.get_json(silent=True)
    d = d if isinstance(d, dict) else {}
    text = str(d.get("text") or "").strip()[:2000]
    if len(text) < 3:
        return jsonify({"error": "Напиши хоча б кілька слів"}), 400
    if not S["supa_on"]():
        return jsonify({"error": "Зараз не можу зберегти, спробуй пізніше"}), 503
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    iph = hashlib.sha256((S["_TRK_SALT"] + ip).encode()).hexdigest()[:16]
    dev, os_, _ = S["ua_info"](request.headers.get("User-Agent", ""))
    row = {"kind": d.get("kind") if d.get("kind") in KINDS else "review", "text": text, "contact": " ".join(str(d.get("contact") or "").split())[:120],
           "vid": re.sub(r"[^a-z0-9]", "", str(d.get("vid") or ""))[:24] or None, "ip_hash": iph, "device": f"{dev}, {os_}"[:80]}
    try:
        if _count(f"feedback?select=id&ip_hash=eq.{iph}&at=gte.{_since(hours=1)}") >= 6 or _count(f"feedback?select=id&at=gte.{_since(days=1)}") >= 300:
            return jsonify({"error": "Забагато повідомлень поспіль. Спробуй за годину"}), 429
        S["supa_req"]("POST", "feedback", data=json.dumps(row, ensure_ascii=False).encode(), headers={"Prefer": "return=minimal"})
    except Exception:
        S["log_exc"]("Відгук гостя")
        return jsonify({"error": "База не відповіла, спробуй ще раз"}), 502
    notify.on_feedback(row)
    return jsonify({"ok": True})


def api_admin_feedback():
    try:
        if request.method == "POST":
            d = request.get_json(silent=True)
            d = d if isinstance(d, dict) else {}
            i = d.get("id")
            if not isinstance(i, int) or isinstance(i, bool) or d.get("action") not in ("read", "del"):
                return jsonify({"error": "Невідома дія"}), 400
            if d["action"] == "del":
                S["supa_req"]("DELETE", f"feedback?id=eq.{i}", headers={"Prefer": "return=minimal"})
            else:                                             # прочитано все, що адмін уже бачив, а не те, що прийшло щойно
                S["supa_req"]("PATCH", f"feedback?id=lte.{i}&seen=is.false", data=b'{"seen":true}', headers={"Prefer": "return=minimal"})
            return jsonify({"ok": True})
        new = _count("feedback?select=id&seen=is.false")
        if request.args.get("count"):
            return jsonify({"new": new})
        return jsonify({"new": new, "items": S["supa_req"]("GET", "feedback?select=id,at,kind,text,contact,vid,device,seen&order=at.desc&limit=300").json()})
    except Exception as e:
        return jsonify({"error": "База не відповіла: " + str(e)[:150]}), 502


def init(g):
    S.update(g)
    app = g["app"]
    app.add_url_rule("/api/feedback", view_func=api_feedback, methods=["POST"])
    app.add_url_rule("/api/admin/feedback", view_func=api_admin_feedback, methods=["GET", "POST"])
    app.add_url_rule("/api/admin/contacts", view_func=api_admin_contacts, methods=["GET", "POST"])
