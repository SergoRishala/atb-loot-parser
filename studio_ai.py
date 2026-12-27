"""ШІ в редакторі реклами (/admin/studio, вкладка «ШІ»): сценарій, 10 стилів і перегенерування частин окремо.

Працює на тому самому ключі Gemini, що й ШІ сайту; ключ лишається на сервері. Доступ лише адміну:
шлях починається з /api/admin/, тож пароль перевіряє server.py. Усе, що відповів ШІ, проходить через clean_*:
редактор отримує тільки відомі йому назви, межі й кольори.
"""
import json
import re

from flask import jsonify, request

S = {}

VIEWS = ("phone", "grid", "hero", "list", "radar", "logo", "none")
TRANS = ("fade", "slide", "up", "cover", "zoom", "circle", "blur", "bars", "none")
TITLES = ("blur", "words", "up", "type", "drop", "wave", "zoom", "flip")
OUTS = ("blur", "fade", "up", "down", "none")
CARDS = ("pop", "up", "side", "flip", "spin")
PHONES = ("up", "swing", "zoom", "turn", "fade")
FONTS = ("Google Sans", "Montserrat", "Unbounded", "Rubik", "Manrope", "Raleway", "Caveat")
MUSIC = ("pop", "lofi", "synth", "house", "final", "none")
TOUCH = ("tap", "dbl", "hold", "swipe")
AIMS = ("card1", "card2", "card3", "card4", "dock1", "dock2", "dock3", "dock4", "center", "up", "down", "left", "right")
ICONS = ("home", "promo", "cats", "cart", "fav", "radar", "ai", "cmp", "stats", "star", "shops", "search", "bell", "wallet")
COLORS = ("bg", "bg2", "title", "sub", "ac", "ac2", "card", "ctext", "price", "badge", "frame", "screen")
STORES = ("АТБ", "Сільпо", "Сімі", "Аврора", "Копійочка", "Ашан", "Ева", "Брокард", "Мейкап", "JYSK", "Sinsay", "Епіцентр", "Rozetka", "Varus", "Фора",
          "АНЦ", "Аптека 9-1-1", "Бажаємо здоров'я", "Близенько", "Рукавичка")
SOUND = {"tr": ("auto", "svyst1", "svyst2", "svyst3", "zmakh", "nablyzhennia", "viddalennia", "hup", ""), "card": ("pop", "klats", "tik", "hup", ""),
         "tap": ("dotyk", "klats", "pop", "tik"), "swipe": ("zmakh", "svyst1", "svyst2"), "price": ("kasa", "spovishchennia", "hotovo", ""),
         "end": ("hotovo", "blysk", "udar", "spovishchennia", "")}

SITE = """«На радарі» (naradari.vercel.app) — український сайт знижок: акційні товари багатьох магазинів в одному місці. Відкривається просто в браузері.
Що вміє сайт (новіше вгорі):
- стрічка щоразу показує інші товари, переглянуті йдуть у кінець;
- «Статистика»: порівняння магазинів, хто дає більші знижки і на що;
- «Порівняння» (бета): однаковий товар у різних магазинах і де він дешевший;
- сповіщення про знижки в Telegram: обираєш магазини й категорії або товар;
- сайт можна додати на головний екран телефона як застосунок;
- «Рекомендації», повзунок цін, фільтри за магазинами й категоріями;
- радар: магазини й знижки навколо, наче на екрані радара;
- ШІ-помічник, який підбирає товари за запитом;
- кошик з товарами різних магазинів і «Обране»."""

RULES = """Пиши українською, живо й просто, як сильний рекламний копірайтер. Без канцеляриту, без довгих тире, без емодзі.
Заголовок: 2–5 слів, найважливіше слово або два обгорни в *зірочки*, розрив рядка став символом нового рядка. Підзаголовок: до 6 слів, доповнює заголовок, а не повторює його.
Заборонено вигадувати: ціни, відсотки, кількість користувачів, магазинів чи товарів, нагороди, відгуки, терміни акцій, функції, яких немає в описі. Ціни й відсотки редактор сам показує на картках із бази.
Не пиши «найкращий», «№1», «гарантуємо». Не обіцяй доставку: сайт показує знижки, а не продає."""

VIEWS_T = """Що може бути в кадрі (view): phone — телефон із сайтом і картками товарів; grid — великі картки; hero — один товар; list — список цін; radar — радар із товарами; logo — лого й QR-код для фіналу; none — лише текст.
Дотики (touch), тільки для view phone: k = tap (натиск), dbl (подвійний), hold (утримання), swipe (свайп). to для натисків: card1…card4 (картка), dock1…dock4 (кнопка нижнього меню), center. to для swipe: up (гортає стрічку), down, left, right. t — секунда від початку сцени, не раніше 1.2 і не пізніше ніж за 0.6 с до кінця сцени. Натиск у кінці сцени гарно веде в наступну сцену з переходом circle."""


def init(g):
    S.update(g)
    g["app"].add_url_rule("/api/admin/studio/ai", "studio_ai", api, methods=["POST"])


# ─────────── перевірка того, що відповів ШІ ───────────
def one(v, allowed, d):
    return v if v in allowed else d


def num(v, a, b, d):
    try:
        v = float(v)
        return round(max(a, min(b, v)), 2) if v == v else d
    except (TypeError, ValueError):
        return d


def line(v, n):
    """Текст для кадру: без HTML, зайвих пробілів і незакритих зірочок."""
    v = v if isinstance(v, str) else ""
    v = re.sub(r"<[^>]{0,80}>", "", v).replace("\\n", "\n").replace("**", "*").replace(" — ", ", ")
    v = "\n".join(" ".join(x.split()) for x in v.split("\n") if x.strip())[:n].strip()
    return v.replace("*", "") if v.count("*") % 2 else v


def lum(c):
    p = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    p = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in p]
    return .2126 * p[0] + .7152 * p[1] + .0722 * p[2]


def ratio(a, b):
    a, b = sorted((lum(a), lum(b)))
    return (b + .05) / (a + .05)


def readable(c, bgs, need):
    """Колір, який видно на кожному з тлів: якщо ШІ дав невиразний, поступово темнимо або світлимо його."""
    if min(ratio(c, b) for b in bgs) >= need:
        return c
    best = (0, c)
    for to in (0, 255):
        for k in range(1, 11):
            x = "#" + "".join(f"{round(int(c[i:i + 2], 16) + (to - int(c[i:i + 2], 16)) * k / 10):02x}" for i in (1, 3, 5))
            r = min(ratio(x, b) for b in bgs)
            if r >= need:
                return x
            best = max(best, (r, x))
    return best[1]


def clean_style(x):
    if not isinstance(x, dict):
        return None
    c = {k: str(x.get(k) or "").strip().lower() for k in COLORS}
    d = dict(bg="#ffffff", title="#000000", sub="#6d6f78", ac="#e30713", card="#f0f1f5", ctext="#111111", price="#d90b17", badge="#e30713", frame="#000000", screen="#ffffff")
    for k in COLORS:
        if not re.fullmatch(r"#[0-9a-f]{6}", c[k]):
            c[k] = d.get(k) or {"bg2": c["bg"], "ac2": c["ac"]}[k]
    bk = one(x.get("bgk"), ("solid", "grad", "glow", "blobs"), "solid")
    # на градієнті й плямах текст лежить на обох кольорах, тож другий колір не має сперечатися з першим
    bgs = [c["bg"]] + ([c["bg2"]] if bk in ("grad", "blobs") else [])
    if len(bgs) > 1 and max(min(ratio(t, b) for b in bgs) for t in ("#000000", "#ffffff")) < 4.5:
        bk, bgs = "glow", [c["bg"]]
    c["title"] = readable(c["title"], bgs, 4.5)
    c["sub"] = readable(c["sub"], bgs, 3)
    c["ac"], c["ac2"] = readable(c["ac"], bgs, 3), readable(c["ac2"], bgs, 3)
    c["ctext"], c["price"] = readable(c["ctext"], [c["card"]], 4.5), readable(c["price"], [c["card"]], 3)
    c.update(photo="#ffffff", dock=c["card"], don=c["ctext"], dic=readable("#8a8a8e", [c["card"]], 2.5))
    return {"name": line(x.get("name"), 28).replace("\n", " ") or "Стиль", "c": c, "bgk": bk, "ang": int(num(x.get("ang"), 0, 360, 160)),
            "pat": one(x.get("pat"), ("none", "dots", "grid", "lines", "rings"), "none"), "fx": one(x.get("fx"), ("none", "snow", "conf", "spark"), "none"),
            "font": one(x.get("font"), FONTS, "Google Sans"), "wt": int(num(x.get("wt"), 500, 800, 700) // 100 * 100),
            "title": one(x.get("anim"), TITLES, "blur"), "out": one(x.get("out"), OUTS, "blur"), "cards": one(x.get("cards"), CARDS, "pop"),
            "phone": one(x.get("phone"), PHONES, "up"), "tr": one(x.get("tr"), TRANS, "circle"), "cut": one(x.get("cut"), ("top", "bottom", "none"), "top"),
            "dock": one(x.get("dock"), ("flat", "sh", "glass"), "flat"), "r": int(num(x.get("r"), 0, 160, 86)), "sh": x.get("sh") is True}


def clean_touch(L, dur):
    out = []
    for x in (L if isinstance(L, list) else [])[:4]:
        if not isinstance(x, dict) or x.get("k") not in TOUCH:
            continue
        k, to = x["k"], x.get("to")
        ok = ("up", "down", "left", "right") if k == "swipe" else AIMS[:9]
        out.append({"k": k, "to": to if to in ok else ok[0], "t": num(x.get("t"), .8, max(.8, dur - .5), 1.5)})
    return sorted(out, key=lambda q: q["t"])


def clean_scene(x, shots=0):
    if not isinstance(x, dict):
        return None
    dur = num(x.get("dur"), 2, 12, 4)
    sh = x.get("shot")
    return {"view": one(x.get("view"), VIEWS, "phone"), "title": line(x.get("title"), 70), "sub": line(x.get("sub"), 80).replace("\n", " "), "say": line(x.get("say"), 240),
            "dur": dur, "tr": one(x.get("tr"), TRANS, "circle"), "touch": clean_touch(x.get("touch"), dur) if x.get("view") == "phone" else [],
            "q": line(x.get("q"), 40).replace("*", ""), "store": one(x.get("store"), STORES, ""), "scroll": int(num(x.get("scroll"), 0, 80, 0)),
            "dock": [i for i in dict.fromkeys(x.get("dock") or []) if i in ICONS][:5] if isinstance(x.get("dock"), list) else [],
            "shot": sh if isinstance(sh, int) and not isinstance(sh, bool) and 1 <= sh <= shots else 0}


def clean_sound(x):
    x = x if isinstance(x, dict) else {}
    return {"music": one(x.get("music"), MUSIC, "pop"), "map": {k: one(x.get(k), v, v[0]) for k, v in SOUND.items()}}


# ─────────── опис відповіді для Gemini ───────────
def T(*names):
    return {n: {"type": "STRING"} for n in names}


def E(v):
    return {"type": "STRING", "enum": [x for x in v if x]}


def obj(p, req=None):
    return {"type": "OBJECT", "properties": p, "required": req or list(p)}


def arr(i):
    return {"type": "ARRAY", "items": i}


TOUCH_S = arr(obj({"k": E(TOUCH), "to": E(AIMS), "t": {"type": "NUMBER"}}))
SOUND_S = obj({"music": E(MUSIC), **{k: E(v) for k, v in SOUND.items()}})
STYLE_S = obj({"name": {"type": "STRING"}, **T(*COLORS), "bgk": E(("solid", "grad", "glow", "blobs")), "ang": {"type": "INTEGER"}, "pat": E(("none", "dots", "grid", "lines", "rings")),
               "fx": E(("none", "snow", "conf", "spark")), "font": E(FONTS), "wt": {"type": "INTEGER"}, "anim": E(TITLES), "out": E(OUTS), "cards": E(CARDS), "phone": E(PHONES),
               "tr": E(TRANS), "cut": E(("top", "bottom", "none")), "dock": E(("flat", "sh", "glass")), "r": {"type": "INTEGER"}, "sh": {"type": "BOOLEAN"}})
SCENE_P = {"view": E(VIEWS), **T("title", "sub", "say", "q", "store"), "dur": {"type": "NUMBER"}, "tr": E(TRANS), "touch": TOUCH_S, "scroll": {"type": "INTEGER"},
           "dock": arr(E(ICONS)), "shot": {"type": "INTEGER"}}
SCENE_S = obj(SCENE_P, ["view", "title", "sub", "say", "dur", "tr", "touch"])


def ask(system, user, schema, refs=(), temp=1.0):
    parts = [{"text": user}]
    for r in refs:
        parts += [{"text": r["cap"]}, {"inlineData": {"mimeType": "image/jpeg", "data": r["data"]}}]
    body = {"systemInstruction": {"parts": [{"text": system}]}, "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"temperature": temp, "responseMimeType": "application/json", "responseSchema": schema, "maxOutputTokens": 16384}}
    try:
        d = S["ai_generate"](body, timeout=50)
    except RuntimeError as e:
        if "помилка 400" not in str(e):
            raise
        del body["generationConfig"]["responseSchema"]                # завелику схему Google інколи відхиляє: тоді описуємо її словами, а перевіряє відповідь clean_*
        parts.append({"text": "Відповідь лише JSON за схемою: " + json.dumps(schema, ensure_ascii=False)})
        d = S["ai_generate"](body, timeout=50)
    p = (((d.get("candidates") or [{}])[0].get("content") or {}).get("parts")) or []
    return S["_json_loose"]("".join(x.get("text", "") for x in p if not x.get("thought")))


def get_refs(b):
    """Референси приходять зменшеними jpeg; номер «у кадр» рахуємо окремо, бо сценарій посилається на нього."""
    out, n = [], 0
    for r in (b.get("refs") or [])[:6]:
        if not isinstance(r, dict) or not isinstance(r.get("data"), str) or len(r["data"]) > 600_000 or not re.fullmatch(r"[A-Za-z0-9+/=]+", r["data"]):
            continue
        shot = r.get("kind") == "shot"
        n += shot
        cap = f"Скриншот сайту №{n}, його можна показати на екрані телефона (shot: {n}):" if shot else \
            "Референс стилю" + (", кадри з відео по порядку" if r.get("vid") else "") + ". Перейми кольори, настрій, композицію й манеру тексту, але не чужі назви та лого:"
        out.append({"cap": cap, "data": r["data"], "shot": shot})
    return out, n


def told(b):
    """Що просить людина: опис реклами, побажання до цього разу і що вже є в ролику."""
    wish = line(b.get("wish"), 300)
    t = f"Завдання: {line(b.get('brief'), 1500) or 'реклама сайту «На радарі»'}\nФормат: {'один банер' if b.get('kind') == 'banner' else 'відео'}, екран {line(b.get('fmt'), 40)}."
    return t + (f"\nПобажання саме до цього разу: {wish}" if wish else "")


def now(b):
    L = [x for x in (b.get("scenes") or [])[:12] if isinstance(x, dict)]
    return L, "\n".join(f"{i + 1}. [{one(x.get('view'), VIEWS, 'phone')}, {num(x.get('dur'), 1, 20, 4)} с] {line(x.get('title'), 80)!r} / {line(x.get('sub'), 90)!r}" for i, x in enumerate(L))


# ─────────── завдання ───────────
def t_script(b):
    refs, shots = get_refs(b)
    ban = b.get("kind") == "banner"
    sec = int(num(b.get("len"), 6, 90, 30))
    n = 1 if ban else max(3, min(10, round(sec / 4.5)))
    u = f"""{told(b)}
{"Придумай один банер: рівно одна сцена, touch порожній." if ban else f"Придумай сценарій ролика: {n} сцен, разом {sec} секунд. Перша сцена чіпляє за 2 секунди, далі по одній думці на сцену, остання — view logo із закликом зайти на сайт. Роби сцени різними: не став той самий view більше ніж двічі поспіль. Щонайменше у двох сценах із телефоном покажи дотики."}
{VIEWS_T}
say — текст для голосу за кадром до цієї сцени (1–2 короткі речення). tr — перехід від попередньої сцени. scroll — чи їде стрічка карток сама (0 = ні).
q — які товари показати: одне-два слова з назви товару (кава, сир, шампунь) або порожньо, тоді редактор візьме найбільші знижки. store — магазин зі списку, лише якщо він названий у завданні: {", ".join(STORES)}.
dock — іконки нижнього меню, які пасують до сцени.
{f"Є скриншоти сайту: {shots}. У сцені з потрібною функцією постав view phone і shot з номером скриншота." if shots else "Скриншотів немає, shot завжди 0."}
sound — музика й звуки під настрій. name — коротка назва ролика."""
    d = ask(f"Ти режисер коротких рекламних роликів.\n{SITE}\n\n{RULES}", u, obj({"name": {"type": "STRING"}, "scenes": arr(SCENE_S), "sound": SOUND_S}), refs)
    L = [s for s in (clean_scene(x, shots) for x in (d.get("scenes") or [])[:n + 2]) if s]
    L = [s for s in L if s["title"] or s["view"] != "none"][:1 if ban else 12]
    if not L:
        raise ValueError("порожній сценарій")
    for s in L if ban else []:
        s["touch"] = []
    if not ban:                                                       # тривалість підганяємо під обрану, бо ШІ рахує приблизно
        k = sec / sum(s["dur"] for s in L)
        for s in L:
            o, s["dur"] = s["dur"], max(2, round(s["dur"] * k * 2) / 2)
            s["touch"] = clean_touch([{**g, "t": g["t"] * s["dur"] / o} for g in s["touch"]], s["dur"])
    return {"name": line(d.get("name"), 40).replace("\n", " ").replace("*", ""), "scenes": L, "sound": clean_sound(d.get("sound"))}


def t_styles(b):
    refs, _ = get_refs(b)
    refs = [r for r in refs if not r["shot"]]
    n = int(num(b.get("n"), 1, 10, 10))
    old = ", ".join(line(x, 28) for x in (b.get("old") or [])[:20] if isinstance(x, str))
    u = f"""{told(b)}
Сцени:
{now(b)[1]}

Запропонуй стилів: {n}. {"Вони мають помітно відрізнятися між собою: світлі й темні, спокійні й гучні, різні шрифти, тло, рух." if n > 1 else "Він має бути несподіваним."}{f" Не повторюй ці: {old}." if old else ""}
{f"Є референси стилю: щонайменше {max(1, n // 2)} зроби близькими до них, решту в тому самому дусі." if refs else ""}
Кольори лише як #rrggbb. bg і bg2 — тло, title/sub — текст на ньому, ac/ac2 — виділене слово, card/ctext/price — картка товару, badge — кружечок знижки, frame/screen — телефон.
bgk: solid рівне, grad градієнт, glow сяйво, blobs живі плями. anim — поява заголовка (blur = слова виринають із розмиття), out — зникнення, cards і phone — поява карток і телефона, tr — основний перехід, cut — де телефон тане, r — заокруглення карток, sh — тінь. Unbounded широкий і гучний, Caveat рукописний, Raleway тонкий.
name — коротка назва стилю українською, 1–3 слова."""
    d = ask("Ти артдиректор, який робить рухому рекламу для соцмереж рівня великих брендів. Тримай високий контраст і не більше двох яскравих кольорів у стилі.", u,
            obj({"styles": arr(STYLE_S)}), refs, 1.2)
    L = [s for s in (clean_style(x) for x in (d.get("styles") or [])[:n]) if s]
    if not L:
        raise ValueError("немає стилів")
    return {"styles": L}


PART = {"text": ("Напиши зовсім інші тексти до цих сцен: новий заголовок, підзаголовок і say для кожної. Зміст і порядок сцен той самий.", ("title", "sub", "say")),
        "trans": ("Підбери інші переходи між сценами (tr), щоб монтаж був цікавим. Не став один перехід скрізь.", ("tr",)),
        "motion": ("Підбери інший рух: anim — поява заголовка, out — його зникнення, cards — поява карток, phone — поява телефона, scroll — чи їде стрічка (0–80).", ("anim", "out", "cards", "phone", "scroll")),
        "touch": ("Придумай інші дотики для сцен із телефоном (touch). Для решти сцен порожній список.\n" + VIEWS_T, ("touch",)),
        "scene": ("Придумай заново лише сцену {i}: інший заголовок, підзаголовок, say і, якщо доречно, що в кадрі. Вона має пасувати до сусідніх. Поверни рівно одну сцену.\n" + VIEWS_T,
                  ("view", "title", "sub", "say", "dur", "tr", "touch", "q", "scroll"))}


def t_part(b):
    what = b.get("what")
    L, text = now(b)
    if what == "sound":
        d = ask("Ти звукорежисер коротких рекламних роликів.", f"{told(b)}\nСцени:\n{text}\nПідбери інші музику й звуки. Зараз: {line(str(b.get('was')), 300)}\n"
                "music: pop бадьорий поп, lofi спокійний біт, synth синтвейв, house хаус, final урочистий фінал, none без музики. tr перехід, card поява картки, tap натиск, swipe свайп, price ціна, end фінал.", SOUND_S)
        return {"sound": clean_sound(d)}
    if what not in PART or not L:
        raise ValueError("невідоме завдання")
    say, keys = PART[what]
    i = int(num(b.get("i"), 0, len(L) - 1, 0))
    props = {**SCENE_P, "anim": E(TITLES), "out": E(OUTS), "cards": E(CARDS), "phone": E(PHONES)}
    solo = what == "scene"
    d = ask(f"Ти режисер коротких рекламних роликів.\n{SITE}\n\n{RULES}",
            f"{told(b)}\nСцени зараз:\n{text}\n\n{say.format(i=i + 1) if solo else say}" + ("" if solo else f"\nПоверни рівно {len(L)} елементів у тому самому порядку."),
            obj({"scenes": arr(obj({k: props[k] for k in keys}))}))
    out = []
    for j, x in enumerate((d.get("scenes") or [])[:1 if solo else len(L)]):
        x = x if isinstance(x, dict) else {}
        was = L[i if solo else j]
        s = clean_scene({**{"view": was.get("view"), "dur": was.get("dur")}, **x})
        s.update(anim=one(x.get("anim"), TITLES, "blur"), out=one(x.get("out"), OUTS, "blur"), cards=one(x.get("cards"), CARDS, "pop"), phone=one(x.get("phone"), PHONES, "up"))
        out.append({k: s[k] for k in keys})
    if len(out) != (1 if solo else len(L)):
        raise ValueError("не для всіх сцен")
    return {"scenes": out}


def api():
    b = request.get_json(silent=True)
    f = {"script": t_script, "styles": t_styles, "part": t_part}.get(b.get("task")) if isinstance(b, dict) else None
    if not f:
        return jsonify({"error": "Невідоме завдання"}), 400
    if not S["ai_key"]():
        return jsonify({"error": "На сервері немає ключа Gemini"}), 503
    try:
        return jsonify(f(b))
    except RuntimeError as e:                                         # зрозумілі людині причини від ai_generate
        return jsonify({"error": f"ШІ не відповів: {e}"}), 502
    except Exception as e:
        print("[studio_ai]", type(e).__name__, str(e)[:200])
        slow = "timeout" in type(e).__name__.lower()
        return jsonify({"error": "ШІ думав надто довго. Спробуй ще раз" if slow else "ШІ відповів не так, як треба. Спробуй ще раз"}), 502
