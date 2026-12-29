"""Історія дій гостей: щодня окремий JSON-файл, у базі лише останні KEEP днів.

Файли лежать у закритому сховищі Supabase Storage (бакет history, <рік>/<рік-місяць-день>.json.gz): репозиторій і файли сайту
публічні, тож там їм не місце. Прочитати їх може лише сервер, а сервер віддає їх лише адміну.
День зникає з бази тільки тоді, коли його файл щойно прочитано назад і записів у ньому рівно стільки, скільки в базі (hist_drop).
Будить це pg_cron: job history-day о 00:25 за Києвом і ще раз пізніше, лише коли hist_left() > 0 (supabase_history.sql).
"""
import gzip
import hashlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor

import requests
from flask import Response, jsonify

S = {}                                            # спільні функції server.py
BUCKET = "history"
SECONDS = 200                                     # запит на Vercel живе до 300 с; решту днів добере наступний
PARTS = ("events", "taps", "moves", "env")
MAX_FILES = 120                                   # скільки архівних днів одного гостя відкривати для відтворення
MAX_RAW = 24_000_000                              # відповідь Vercel до 4,5 МБ; стиснений JSON приблизно в 8 разів менший


def rpc(name, **args):
    return S["_rpc"](name, **args)


def off(e):
    """supabase_history.sql ще не застосовано: PostgREST не знає функцій hist_*."""
    return "PGRST202" in str(e)


def store(method, path, data=None, headers=None):
    c = S["supa_cfg"]()
    h = {"apikey": c["key"], "Authorization": "Bearer " + c["key"], **(headers or {})}
    r = requests.request(method, f"{c['url']}/storage/v1/object/{path}", data=data, headers=h, timeout=60)
    if r.status_code >= 300:
        raise RuntimeError(f"Сховище {r.status_code}: {r.text[:200]}")
    return r.content


def path_of(day):
    return f"{day[:4]}/{day}.json.gz"


def load(day):
    """Файл дня зі сховища: (вміст, контрольна сума)."""
    raw = store("GET", f"authenticated/{BUCKET}/{path_of(day)}")
    return json.loads(gzip.decompress(raw)), hashlib.sha256(raw).hexdigest()


def counts(d):
    return {k: len(d.get(k) or []) for k in PARTS}


def save(day):
    """Записати день у файл і одразу перечитати його, щоб переконатися, що він цілий."""
    d = rpc("hist_day", p_day=day)
    raw = gzip.compress(json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode(), 9)
    store("POST", f"{BUCKET}/{path_of(day)}", raw, {"Content-Type": "application/gzip", "x-upsert": "true", "Cache-Control": "no-store"})
    back, sha = load(day)
    if sha != hashlib.sha256(raw).hexdigest() or counts(back) != counts(d):
        raise RuntimeError(f"Файл історії за {day} записався з помилкою")
    rpc("hist_saved", p_day=day, p_path=path_of(day), p_bytes=len(raw), p_sha=sha, p_n=counts(d),
        p_vids=sorted({r["vid"] for k in PARTS for r in d[k]}))


def drop(day, sha):
    """Прибрати день із бази. Спершу читаємо файл; якщо записів у базі вже інша кількість, база лишається як є."""
    d, now = load(day)
    if now != sha or d.get("day") != day:
        raise RuntimeError(f"Файл історії за {day} не збігається із записаним, у базі нічого не видаляю")
    return rpc("hist_drop", p_day=day, p_n=counts(d))


def run():
    t0, out = time.time(), {"saved": 0, "dropped": 0}
    todo = rpc("hist_todo") or {}
    for day in todo.get("make") or []:
        if time.time() - t0 > SECONDS:
            return out
        save(day)
        out["saved"] += 1
    for x in (rpc("hist_todo") or {}).get("drop") or []:
        if time.time() - t0 > SECONDS:
            return out
        out["dropped"] += bool(drop(x["day"], x["sha"]))
    return out


def api_cron_history():
    """Будить pg_cron. Адреса відкрита: повтори безпечні, у відповіді лише кількість днів."""
    if not S["supa_on"]():
        return jsonify({"skipped": True})
    try:
        return jsonify(run())
    except Exception:
        S["log_exc"]("Щоденний файл історії")
        return jsonify({"error": "не вдалося"}), 500


# ── відтворення: останній місяць із бази, старіше з файлів ──
def rows_of(d, vid):
    """Дії одного гостя з файлу дня у тому ж вигляді, що й an_replay."""
    ev = [r for r in d.get("events") or [] if r["vid"] == vid and r.get("sid")]
    sids = {}
    for r in ev:                                  # записи йдуть за часом, тож останній відомий стан перемагає
        m = sids.setdefault(r["sid"], [None, None, None, None, None, False])
        for i, k in enumerate(("screen", "device", "os", "browser", "city")):
            m[i] = r.get(k) or m[i]
        m[5] = m[5] or bool(r.get("standalone"))
    return {"sids": sids,
            "ev": [[r["t"], r["sid"], r["type"], r["data"]] for r in ev if r["type"] != "search_done" and not re.search(r"[?&]edit=", r.get("path") or "")],
            "tp": [[r[k] for k in ("t", "sid", "k", "z", "l", "x", "y", "w")] for r in d.get("taps") or [] if r["vid"] == vid and r.get("sid")],
            "mv": [[r["t"], r["sid"], r["d"]] for r in d.get("moves") or [] if r["vid"] == vid]}


def replay(vid):
    out = rpc("an_replay", p_vid=vid) or {}
    try:
        days = (rpc("hist_files", p_vid=vid) or [])[:MAX_FILES]
    except Exception as e:
        if not off(e):
            raise
        days = []
    size = len(json.dumps(out, ensure_ascii=False))
    with ThreadPoolExecutor(6) as ex:
        for i in range(0, len(days), 6):          # від найновішого дня; зайве пам'яті не тримаємо
            if size > MAX_RAW:
                out["cut"] = True
                break
            for p in ex.map(lambda day: rows_of(load(day)[0], vid), days[i:i + 6]):
                size += len(json.dumps(p, ensure_ascii=False))
                for k in ("ev", "tp", "mv"):
                    out[k] = p[k] + (out.get(k) or [])
                out["sids"] = {**p["sids"], **(out.get("sids") or {})}
    return out


def packed(d):
    r = Response(gzip.compress(json.dumps(d, ensure_ascii=False).encode(), 6), mimetype="application/json")
    r.headers.update({"Content-Encoding": "gzip", "Cache-Control": "no-store"})
    return r


def api_list():
    try:
        return jsonify(rpc("hist_list") or {})
    except Exception as e:
        return jsonify({"error": "щоденні файли ще не ввімкнено в базі" if off(e) else str(e)[:300]}), 502


def api_file(day):
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", day):
        return jsonify({"error": "Невідомий день"}), 404
    try:
        raw = store("GET", f"authenticated/{BUCKET}/{path_of(day)}")
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502
    r = Response(raw, mimetype="application/json")
    r.headers.update({"Content-Encoding": "gzip", "Cache-Control": "no-store", "Content-Disposition": f'attachment; filename="istoriia-{day}.json"'})
    return r


def init(g):
    S.update(g)
    app = g["app"]
    app.add_url_rule("/api/cron/history", view_func=api_cron_history, methods=["GET", "POST"])
    app.add_url_rule("/api/admin/an/history", view_func=api_list)
    app.add_url_rule("/api/admin/an/history/<day>", view_func=api_file)
