"""Оновлення бази за розкладом на сервері (адмінка → «База й сервер»).

Один запит на Vercel живе щонайбільше 5 хвилин, а всі магазини разом стільки не встигають. Тому кожен магазин — окрема
задача в таблиці queue (kind = auto), до MAX_RUN задач одночасно. Не встиг магазин за раз — наступний запит продовжує
з тієї ж сторінки (part). Старі товари магазину зникають лише тоді, коли зібрано достатньо нових.

Будить це pg_cron: job update-db щохвилини кличе /api/cron/update, лише коли upd_left() > 0 (supabase.sql).
Магазини з BLOCKED сервер не пускають: їх ставимо в чергу програмі на Mac. Оновлення, запущене з адмінки на самому Mac
(127.0.0.1:8765), повністю йде програмі на Mac: Vercel на нього процесора не витрачає.
Галочка cmp — після оновлення ще дознайти товари для «Порівняння» (compare.py): на Mac одразу, на Vercel через pg_cron.
"""
import hashlib
import json
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from itertools import zip_longest
from urllib.parse import quote
from zoneinfo import ZoneInfo

from flask import jsonify, request

import compare

S = {}                                            # спільні функції server.py
KYIV = ZoneInfo("Europe/Kyiv")
BLOCKED = {"eva", "avrora", "jysk", "rozetka"}    # не віддають товари серверу Vercel
PART_SECONDS = 225                                # скільки збирати за один запит; решта до 300 с — на збереження
MAX_PARTS = 5                                     # скільки разів продовжувати один магазин
MAX_PLANS = 20
REPEAT = {"": 0, "day": 1, "week": 7}


def db(method, path, body=None, prefer="return=representation"):
    r = S["supa_req"](method, path, data=None if body is None else json.dumps(body, ensure_ascii=False).encode(),
                      headers={"Prefer": prefer})
    return r.json() if r.text else None


def rpc(name, **args):
    return db("POST", "rpc/" + name, args)


def now():
    return datetime.now(timezone.utc)


def hid(*parts):
    return hashlib.md5("|".join(map(str, parts)).encode()).hexdigest()[:10]


def khash(key):
    return hashlib.md5(key.encode()).hexdigest()[:12]           # так само рахує upd_drop у базі


class Known:
    """Ключі товарів, зібраних попередніми запитами (зберігаємо лише короткі хеші)."""
    def __init__(self, hashes):
        self.h = set(hashes)

    def __contains__(self, key):
        return khash(key) in self.h


# ─────────── розклад ───────────
def next_at(at, rep, after):
    """Наступний час за київським годинником: 03:00 лишається 03:00 і після переведення годинників."""
    days = REPEAT[rep]
    loc = at.astimezone(KYIV).replace(tzinfo=None)
    while True:
        loc += timedelta(days=days)
        t = loc.replace(tzinfo=KYIV).astimezone(timezone.utc)
        if t > after:
            return t


def start_run(rid, settings, plan="", cmp=False, here=True):
    """Одне оновлення: рядок у upd_runs і по задачі на магазин. Повтор із тим самим rid нічого не дублює.
    here=False — усе робить програма на Mac."""
    keys, lim = settings["stores"], settings["limits"]
    mac = [k for k in keys if k in BLOCKED or not here]
    skip = "resolution=ignore-duplicates,return=representation"
    tasks = [{"id": hid(rid, k), "kind": "auto", "params": {"run": rid, "store": k, "limit": lim.get(k)}}
             for k in keys if k not in mac]
    if tasks:
        db("POST", "queue?on_conflict=id", tasks, skip)
    if mac:                                       # невиконані задачі з минулих разів уже не потрібні
        db("DELETE", "queue?kind=eq.update&status=eq.queued&params->>auto=eq.true", prefer="return=minimal")
        db("POST", "queue?on_conflict=id", [{"id": hid(rid, "mac"), "params": {
            "target": "main", "auto": True, "save_default": False, "run": rid, "cmp": bool(cmp and not tasks),
            "settings": {"stores": mac, "limits": {k: lim.get(k) for k in mac}, "total": None}}}], skip)
    db("POST", "upd_runs?on_conflict=id", [{"id": rid, "plan": plan, "settings": dict(settings, cmp=bool(cmp))}], skip)
    S["log_event"]("info", f"Оновлення за розкладом: магазинів на сервері {len(tasks)}, на Mac {len(mac)}")


def start_due():
    for p in db("GET", "upd_plans?at=lte." + quote(now().isoformat(), safe="") + "&order=at.asc") or []:
        at = datetime.fromisoformat(p["at"])
        start_run(hid(p["id"], at.timestamp()), S["clean_settings"](p["settings"]), p["id"], cmp=p["settings"].get("cmp", True))
        where = f"upd_plans?id=eq.{p['id']}&at=eq." + quote(p["at"], safe="")
        if p["rep"]:
            db("PATCH", where, {"at": next_at(at, p["rep"], now()).isoformat()}, "return=minimal")
        else:
            db("DELETE", where, prefer="return=minimal")


# ─────────── один магазин ───────────
def count(name):
    r = S["supa_req"]("HEAD", "products?select=key&found_at=is.null&store=eq." + quote(name, safe=""), headers={"Prefer": "count=exact", "Range": "0-0"})
    return int(r.headers.get("Content-Range", "*/0").split("/")[-1] or 0)


def run_store(task):
    p = task["params"]
    key, part, dry = p["store"], int(p.get("part") or 0), bool(p.get("dry"))
    name, limit = S["store_name"](key), p.get("limit")
    known = Known(p.get("keys") or [])
    got0 = len(known.h)
    old = p["old"] if part else count(name)
    if not part:
        S["_cache"].clear()                       # ціни з сайту, а не з пам'яті сервера

    def fn(job):
        job.feed = True
        job.title = f"Оновлення за розкладом: {name}" + (f", частина {part + 1}" if part else "")
        if limit:
            job.limits = {name: limit - got0}
        if part:
            job.append, job.resume, job.db_keys = True, p.get("resume") or {}, known
        S["job_stores"]([key])(job)
    jid = S["start_job"](fn, keep=True)
    job, task["job"] = S["_jobs"][jid], jid
    db("PATCH", f"queue?id=eq.{task['id']}", {"result": dict(task.get("result") or {}, job=jid, products=got0)}, "return=minimal")
    t0, cut = time.time(), False
    while job.status == "running" and time.time() - t0 < PART_SECONDS and not job.cancel:
        time.sleep(0.5)
    if job.status == "running" and not job.cancel:
        cut = job.cancel = True
    t1 = time.time()
    while job.status == "running" and time.time() - t1 < 25:     # сторінки, що вже вантажаться
        time.sleep(0.5)
    if job.cancel and not cut:
        return finish(task, "cancelled", products=got0, note="Зупинено")

    items = [x for x in S["collect_products"](job) if x.get("store") == name]
    seen, rows, stamp = set(), [], datetime.now(KYIV).replace(tzinfo=None).isoformat(timespec="seconds")
    for i, it in enumerate(items):
        r = S["supa_row"](dict(it, seen=stamp), got0 + i, "auto")
        r.pop("q")                                # позначки «знайдено пошуком» не чіпаємо
        if r["key"] and r["key"] not in seen:
            seen.add(r["key"])
            rows.append(r)
    if not dry:
        for i in range(0, len(rows), 1000):
            db("POST", "products?on_conflict=key", rows[i:i + 1000], "resolution=merge-duplicates,return=minimal")
    known.h |= {khash(k) for k in seen}
    got, full = len(known.h), bool(limit and len(known.h) >= limit)
    if cut and rows and not full and part + 1 < MAX_PARTS:
        nxt = dict(p, part=part + 1, old=old, keys=sorted(known.h), resume=dict(p.get("resume") or {}, **job.progress))
        db("PATCH", f"queue?id=eq.{task['id']}&status=eq.taken", {"status": "queued", "params": nxt, "result": {"products": got, "job": jid}},
           "return=minimal")
        return
    if not got:
        return finish(task, "error", products=0, note="Сайт магазину нічого не віддав, у базі лишилось як було")
    if not full and got < old * 0.5 and (cut or job.ps(name)["errors"]):     # сайт віддав не все: старе не прибираємо
        return finish(task, "done", products=got, note="Зібрано менше половини, тому старі товари теж лишились")
    gone = 0 if dry else rpc("upd_drop", p_store=name, p_keep=sorted(known.h))
    finish(task, "done", products=got, gone=gone)


def finish(task, status, **result):
    p = {k: v for k, v in task["params"].items() if k not in ("keys", "resume")}
    if task.get("job"):
        result["job"] = task["job"]               # щоб адмінка встигла показати останні знайдені товари
    db("PATCH", f"queue?id=eq.{task['id']}&status=eq.taken", {"status": status, "params": p, "result": result, "finished_at": now().isoformat()},
       "return=minimal")


def close_runs():
    """Усі магазини готові → оновити підсумок бази й перевірити сповіщення про знижки (один раз на оновлення)."""
    for r in db("GET", "upd_runs?finished_at=is.null") or []:
        if db("GET", f"queue?kind=eq.auto&params->>run=eq.{r['id']}&status=in.(queued,taken)&select=id&limit=1"):
            continue
        if not db("PATCH", f"upd_runs?id=eq.{r['id']}&finished_at=is.null", {"finished_at": now().isoformat()}):
            continue                              # інший запит уже завершив
        ts = db("GET", f"queue?kind=eq.auto&params->>run=eq.{r['id']}&select=status,result") or []
        n = sum((t["result"] or {}).get("products") or 0 for t in ts if t["status"] == "done")
        if not n:
            continue
        if (r["settings"] or {}).get("cmp"):
            compare.want()
        sec = int((now() - datetime.fromisoformat(r["started_at"])).total_seconds())
        rpc("upd_head", p_time=datetime.now(KYIV).replace(tzinfo=None).isoformat(timespec="seconds"), p_sec=sec, p_settings=r["settings"])
        S["_supa_state"]["info"] = None
        ok = sum(t["status"] == "done" for t in ts)
        S["radar"].kick(lambda m: S["log_event"]("info", m), f"✅ База оновлена за розкладом: {n} товарів, магазинів: {ok} з {len(ts)}")


def api_cron_update():
    """Будить pg_cron. Адреса відкрита: робить лише те, що вже заплановано в базі."""
    if not S["supa_on"]():
        return jsonify({"skipped": True})
    t0, done = time.time(), 0
    try:
        start_due()
        while time.time() - t0 < 40:              # короткі магазини беремо підряд, довгому потрібен цілий запит
            task = rpc("upd_take")
            if not task:
                break
            done += 1
            try:
                run_store(task)
            except Exception as e:
                S["log_exc"]("Оновлення за розкладом: " + str(task["params"].get("store")))
                finish(task, "error", note=f"Помилка: {type(e).__name__}")
        close_runs()
        return jsonify({"ok": True, "tasks": done})
    except Exception:
        S["log_exc"]("Оновлення за розкладом")
        return jsonify({"error": "не вдалося"}), 500


# ─────────── адмінка ───────────
def parse_settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    ready = {s["key"] for s in S["STORES"] if s["ready"]}
    keys = [k for k in raw.get("stores") or [] if k in ready]
    if not keys:
        raise ValueError("Обери хоча б один магазин")
    return dict(S["clean_settings"]({"stores": keys, "limits": raw.get("limits")}), total=None, cmp=raw.get("cmp") is not False)


def fresh(ts):
    """Товари, знайдені за останні секунди: з живих задач сервера, а для магазинів Mac — із самої бази."""
    ids = [j for j in ((t["result"] or {}).get("job") for t in ts if t["kind"] == "auto") if j]
    lists = []
    if ids:
        since = quote((now() - timedelta(seconds=40)).isoformat(), safe="")
        lists = [j["new"] or [] for j in db("GET", f"jobs?id=in.({','.join(ids)})&updated_at=gte.{since}&select=new:snap->new") or []]
    mac = [S["store_name"](k) for t in ts if t["kind"] == "update" and t["status"] == "taken" for k in t["stores"] or []]
    if mac:
        since = (datetime.now(KYIV) - timedelta(seconds=30)).strftime("%Y-%m-%dT%H:%M:%S")
        names = quote(",".join(f'"{n}"' for n in mac), safe="")
        rows = db("GET", f"products?store=in.({names})&seen=gte.{since}&image=neq.&order=seen.desc&limit=40"
                         "&select=k:key,n:name,i:image,u:url,s:store,p:new_price") or []
        lists.append(rows[::-1])
    return [x for row in zip_longest(*lists) for x in row if x]         # магазини впереміш, найновіші в кінці


def state():
    wk = S["worker_status"]()
    runs = db("GET", "upd_runs?order=started_at.desc&limit=1") or []
    run = runs[0] if runs else None
    if run:
        ts = db("GET", f"queue?params->>run=eq.{run['id']}&select=id,kind,status,result,store:params->>store,part:params->>part,stores:params->settings->stores") or []
        live = [(t["result"] or {}).get("job") for t in ts if t["status"] == "taken" and t["kind"] == "auto"]
        live = [j for j in live if j]
        if live:                                  # живі цифри магазинів, що зараз збираються
            js = {j["id"]: j["n"] for j in db("GET", f"jobs?id=in.({','.join(live)})&select=id,n:snap->stats->products") or []}
            for t in ts:
                r = t["result"] or {}
                if r.get("job") in js:
                    r["products"] = (r.get("products") or 0) + (js[r["job"]] or 0)
        mj = [t["id"] for t in ts if t["kind"] == "update" and t["status"] in ("taken", "done")]
        if mj:                                    # Mac пише стан у jobs під id задачі: скільки зібрав кожен магазин
            per = {j["id"]: j["per"] or [] for j in db("GET", f"jobs?id=in.({','.join(mj)})&select=id,per:snap->per") or []}
            for t in ts:
                if t["id"] in per:
                    t["per"] = {S["NAME2KEY"].get(p["name"], p["name"]): [p.get("products") or 0, p.get("status")] for p in per[t["id"]]}
        run["tasks"] = ts
        ended = run["finished_at"] and now() - datetime.fromisoformat(run["finished_at"]) > timedelta(seconds=40)
        mac = wk["online"] and any(t["kind"] == "update" and (t["status"] == "taken" or t["status"] == "queued" and now() - datetime.fromisoformat(r0) < timedelta(minutes=15))
                                   for t, r0 in ((t, run["started_at"]) for t in ts))   # закрита програма нічого не робить
        run["live"] = not run["finished_at"] or mac
        run["fresh"] = [] if ended and not mac else fresh(ts)
    return {"plans": db("GET", "upd_plans?order=at.asc") or [], "run": run, "blocked": sorted(BLOCKED), "here": S["PUBLIC"], "cmp": compare.status(),
            "worker": wk, "now": datetime.now(KYIV).strftime("%Y-%m-%dT%H:%M")}


def api_admin_upd():
    if not S["supa_on"]():
        return jsonify({"error": "Розклад працює через Supabase, потрібен секретний ключ"}), 400
    if request.method == "POST":
        b = request.get_json(silent=True) or {}
        act = b.get("action")
        try:
            if act == "now":
                if db("GET", "upd_runs?finished_at=is.null&select=id&limit=1") or db("GET", "queue?kind=eq.update&status=eq.taken&select=id&limit=1"):
                    raise ValueError("Оновлення вже йде")
                st = parse_settings(b.get("settings"))
                start_run(uuid.uuid4().hex[:10], st, cmp=st.pop("cmp"), here=S["PUBLIC"])
            elif act == "add":
                st, rep = parse_settings(b.get("settings")), b.get("rep") or ""
                if rep not in REPEAT:
                    raise ValueError("Невідомий повтор")
                try:
                    at = datetime.strptime(str(b.get("at")), "%Y-%m-%dT%H:%M").replace(tzinfo=KYIV).astimezone(timezone.utc)
                except ValueError:
                    raise ValueError("Вкажи дату й час") from None
                if at <= now():
                    raise ValueError("Цей час уже минув, вибери пізніший")
                if at > now() + timedelta(days=366):
                    raise ValueError("Дата має бути в межах року")
                if len(db("GET", "upd_plans?select=id") or []) >= MAX_PLANS:
                    raise ValueError("Забагато запланованих оновлень, видали зайві")
                db("POST", "upd_plans", [{"id": uuid.uuid4().hex[:10], "at": at.isoformat(), "rep": rep, "settings": st}], "return=minimal")
            elif act == "del" and re.fullmatch(r"[a-f0-9]{10}", str(b.get("id"))):
                db("DELETE", f"upd_plans?id=eq.{b['id']}", prefer="return=minimal")
            elif act == "stop":                     # зупиняє все: задачі сервера, програму на Mac і дошук для «Порівняння»
                stamp = {"status": "cancelled", "finished_at": now().isoformat()}
                db("PATCH", "queue?kind=in.(auto,update)&status=eq.queued", stamp, "return=minimal")
                taken = db("GET", "queue?kind=in.(auto,update)&status=eq.taken&select=id,kind,result") or []
                live = [(t["result"] or {}).get("job") if t["kind"] == "auto" else t["id"] for t in taken]
                if any(live):
                    db("PATCH", f"jobs?id=in.({','.join(j for j in live if j)})", {"cancel": True, "save": False}, "return=minimal")
                if not S["worker_status"]()["online"]:     # програма на Mac закрита: її задача вже нічого не робить
                    db("PATCH", "queue?kind=eq.update&status=eq.taken", stamp, "return=minimal")
                db("PATCH", "upd_runs?finished_at=is.null", {"finished_at": now().isoformat()}, "return=minimal")
                compare.halt()
            else:
                raise ValueError("Невідома дія")
        except ValueError as e:
            return jsonify({"error": str(e)}), 400
    return jsonify(state())


def init(g):
    S.update(g)
    g["app"].add_url_rule("/api/cron/update", view_func=api_cron_update, methods=["GET", "POST"])
    g["app"].add_url_rule("/api/admin/upd", view_func=api_admin_upd, methods=["GET", "POST"])
