"""Порівняння цін: шукає в базі однакові товари (та сама назва, той самий об'єм) у різних магазинах.

Рахується на сервері один раз після кожного оновлення бази, готові пари лежать у Supabase (таблиця compare_groups).
Телефон покупця нічого не шукає: він отримує вже готовий список.

Два товари — той самий, лише якщо:
  1) збігається артикул (Сільпо і Фора — одна мережа, номер у кінці адреси товару спільний), АБО
  2) однаковий об'єм/вага/кількість, однакові всі числа (SPF, %, мг, модель) і назви відрізняються
     тільки словами, які нічого не змінюють («чоловічий», «п/флакон», «для»…).
Сумнівний збіг краще пропустити: неправильне порівняння гірше за відсутнє.
"""
import hashlib
import json
import math
import re
import threading
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from urllib.parse import quote

from flask import jsonify, request

SKIP_STORES = {"Sinsay", "JYSK"}                 # лише власні марки, порівнювати нема з чим
BASE = "АТБ"                                      # від товарів цього магазину шукаємо такі самі в інших
SKIP_NAME = re.compile(r"уцін|вітрин|пошкодж|б/в\b|тестер|tester|\bпробник", re.I)
PER_PAGE = 24                                     # товарів за один запит сторінки
MIN_WEIGHT = 9.0                                  # «Лимон 1 кг» замало, щоб казати «той самий товар», потрібна марка
MIN_WEIGHT_NO_SIZE = 20.0                         # без об'єму назва має бути довшою і точнішою
MAX_RATIO = 3.0                                   # ціна «того самого» товару не різниться в 3 рази — це помилка збігу

_TR = dict(zip("абвгґдезийіїйклмнопрстуфхыэёъь", ["a", "b", "v", "h", "g", "d", "e", "z", "y", "i", "i", "i", "i", "k", "l", "m", "n", "o", "p", "r", "s", "t", "u", "f", "h", "y", "e", "e", "", ""]))
_TR.update({"й": "i", "и": "y", "є": "e", "ж": "zh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch", "ю": "iu", "я": "ia"})
_UNIT = {"кг": ("g", 1000), "kg": ("g", 1000), "г": ("g", 1), "гр": ("g", 1), "g": ("g", 1), "мл": ("ml", 1), "ml": ("ml", 1),
         "л": ("ml", 1000), "l": ("ml", 1000), "шт": ("pc", 1), "штук": ("pc", 1), "уп": ("pc", 1), "пар": ("pc", 1), "мг": ("mg", 1), "mg": ("mg", 1),
         "мкг": ("mcg", 1), "см": ("cm", 1), "cm": ("cm", 1), "мм": ("mm", 1), "м": ("m", 1), "вт": ("w", 1), "w": ("w", 1), "мо": ("iu", 1)}
_QTY = re.compile(r"(?<![\w.,])(?:(\d+)\s*[xх×*]\s*)?(\d+(?:[.,]\s?\d+)?)\s*(кг|гр|г|мл|л|штук|шт|пар|мкг|мг|мо|см|мм|м|вт|kg|ml|mg|cm|g|l|w)(?![а-яіїєґa-z])")
_NO = re.compile(r"(?:№|\bn)\s?(\d+)\b")
_PCT = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")
_WORD = re.compile(r"[a-zа-яіїєґёыэъ0-9]+")

# слова, що пишуть по-різному, а означають одне й те саме (корені після транслітерації)
_SYN_SRC = """твердий=стік стик=стік stick=стік аерозольний=спрей аерозоль=спрей spray=спрей гелевий=гель gel=гель антиперспірант=дезодорант deodorant=дезодорант
антиперсперант=дезодорант дезодорантантиперспірант=дезодорант shampoo=шампунь кондиціонер=бальзам cream=крем зернова=зернах зерна=зернах
печ=печиво шок=шоколад шоколадний=шоколад чол=чоловічий жін=жіночий men=чоловічий women=жіночий дит=дитячий kids=дитячий дез=дезодорант д=для миючий=миття мийний=миття мит=миття
edp=парфумована edt=туалетна освіжаючий=освіжувальний зволожуючий=зволожувальний живлячий=живильний poмашка=ромашка lemon=лимон
daniels=daniel danie=daniel віши=vichy віші=vichy юцерин=eucerin біодерма=bioderma цетафіл=cetaphil урьяж=uriage уряж=uriage
нівея=nivea вайтвотер=whitewater вулфхорн=wolfthorn кептен=captain боржомі=borjomi класік=класичний classic=класичний
чорн=чорний дорос=дорослих гетьман=hetman джаффа=jaffa тістечко=бісквіт слайси=нарізка припр=приправа гор=горілка цук=цукерки пельм=пельмені ромовий=рому ром=рому карамель=льодяники дім=домашньою деліція=delicia"""
# слова, відсутність яких в одній із назв нічого не змінює
_SOFT_SRC = """для та і й з зі із на в у від до по а або при під of the and with for de la le
чоловічий чоловіків жіночий жінок unisex унісекс натуральний розчинний сублімований економ пакет пак упаковка флакон фл бутилка пляшка скло скляна банка бан жб сб пет пл
м п д к с б уп ту стік газований сильногазований слабогазований спеціальний напій кавовий ніжний якісний новий новинка new original оригінал
засіб продукт виріб харчовий тм бренд україна україни польща італія франція німеччина купаж міцний алкогольний рідина рідкий рідке очищення
дезодорант ароматизований смаком смак зі запахом ароматом аромат сухий шматочки фасований ваговий охолоджений заморожений
волосся обличчя шкіри тіла рук типів усіх всіх тип шкірі щоденний догляд догляду ефект ефектом комплекс ля рош
універсальний преміум класичний звичайний вкриті вкритий оболонкою зовнішнього перорального орального внутрішнього застосування контейнер полімерний контейнері полімерному сонцезахисний етикетка купажований irish liqueur стакан стаканчик ванночка фольга тетра тетрапак дой пачка міс professional chew liner liners стерилізований начинка начинкою світлий світле природний природна мінеральна суха швидкорозчинний фруктовий рафінований дезодорований пастеризований ультрапастеризований подрібнений білизни соковитий ск спрей лікувальна столова лікувальностолова whisky whiskey vodka wine beer
ол фас короб коробка коробці к металевій металевою подарунковій саше стіки пластиковий тубі туба тюбик помпою дозатором насадкою
окздх азшв artwinery освітлене мін питний питне пастеризоване пастеризовані нефільтроване наповнювачем прозорий shower purina зерниста пач еколін спирт спиртний слабоалкогольний ведмедик
байховий карибського фірмовий вершковій соковмісний pro prov сублімована питна men nestle асортименті асорті"""

# якщо в обох назвах є слова з однієї групи, але різні, — це різні товари
_GROUPS_SRC = ("чоловічий чоловіків,жіночий жінок,дитячий дітей", "волосся,обличчя,тіла,рук,ніг,губ,очей,зубів,посуду,підлоги,прання", "жб,сб,пет,тетрапак",
               "світле світлий,темне темний,напівтемне", "спрей,стік,гель,кульковий ролер roll", "рафінований,нерафінований", "слабогазований,сильногазований,негазований", "день денний,ніч нічний", "сухий,рідкий рідке рідина,гель", "мелена,зернах,розчинний")
# схожі корені, що означають різне
_NOT_SAME = {frozenset(x.split("=")) for x in "чорний=чорниця лимон=лимонад вино=виноград молоко=молочко шампунь=шампанське".split()}
# такі товари без кількості в упаковці не порівнюємо
_NEED_PCS = re.compile(r"підгуз|трусик|прокладк|тампон|серветк|пелюш|таблет|капсул|саше|\bчай\b|папір|рушник|бинт|пластир|набір|шкарпет", re.I)


PHARM = {"АНЦ", "Подорожник", "Аптека 9-1-1", "Аптека 3і", "Бажаємо здоров'я"}
_MED = re.compile(r"таблет|капсул|мазь|розчин|ампул|суспенз|сироп|настойк|настоянк|супозитор|свічк|порошок|краплі|мг\b", re.I)


def _tr(w):
    return "".join(_TR.get(c, c) for c in w)


def _stem(w):
    """Корінь слова: транслітерація (Рошен = Roshen) і без закінчення (розчинна = розчинний)."""
    cyr = bool(re.search("[а-яіїєґ]", w))
    t = _tr(w)
    if any(c.isdigit() for c in t):
        return t
    if cyr and len(t) > 5:
        t = re.sub(r"(?:ishchyi|nyi|yi|oho|omu|ykh|yh|oiu|eiu|iiu|ami|iamy|amy|iam|am|oi|ei|iu|ia|yi|ie|om|a|e|y|i|u|o)$", "", t)
        if len(t) > 5 and t.endswith("n"):
            t = t[:-1]                            # ванільний = ваніль
    elif not cyr and len(t) > 4:
        t = re.sub(r"(?:es|s)$", "", t)
    return re.sub(r"(.)\1", r"\1", t)


_SYN = {_stem(a): _stem(b) for a, b in (x.split("=") for x in _SYN_SRC.split())}
_SOFT = {_SYN.get(_stem(w), _stem(w)) for w in _SOFT_SRC.split()}


_NOT_SAME = {frozenset(map(_stem, p)) for p in _NOT_SAME}
_GROUPS = [{_SYN.get(_stem(w), _stem(w)): i for i, part in enumerate(g.split(",")) for w in part.split()} for g in _GROUPS_SRC]


def num(s):
    return float(s.replace(",", ".").replace(" ", ""))


_LAT, _CYR = "aceiopxykmthb", "асеіорхукмтнв"          # літери-близнюки: АТБ часом пише «Винo» з латинською «o»
_TO_CYR, _TO_LAT = str.maketrans(_LAT, _CYR), str.maketrans(_CYR, _LAT)


def _one_alphabet(m):
    """Слово з двох абеток -> з однієї. Вирішує літера, що не має близнюка: «Vісhy» — латинка, «Нaпій» — кирилиця."""
    w = m[0]
    if not re.search("[a-z]", w) or not re.search("[а-яіїєґ]", w) or re.search("[а-яіїєґ]{3}", w) and re.search("[^aceiopxyа-яіїєґ]", w) and re.search("[a-z]{3}", w):      # «Рябchick»
        return w
    lat = any("a" <= c <= "z" and c not in _LAT for c in w)
    return w.translate(_TO_LAT if lat else _TO_CYR)


# упаковка скороченнями: п/стакан, об ск/бут, вак/уп, к/уп
_PACK = re.compile(r"(?<!\w)(?:об\s+)?(?:п|м|к|в|х|д|ск|скл|ст|вак|пл|мет|карт)\s?/\s?(?:стакан|ст|уп|у|бутилка|бут|банка|бан|б|пляшка|пл|пак|пакет|п|флакон|фл|ет|е|туба|кор|конт|короб|лоток|відро)(?!\w)\.?")


# усталені звороти, які один магазин пише, а інший пропускає
_PHRASE = [(re.compile(a), b) for a, b in (
    (r"кремовою начинкою", "начинкою"), (r"(?:швидкого|миттєвого) приготування", " "),
    (r"натуральна смажена|смажена натуральна", " "), (r"вищ\w* (?:ґ|г)атун\w*|(?:ґ|г)атун\w* вищ\w*", " "), (r"перша прив\w* бровар\w*", " "),
    (r"(whitewater|вайтвотер)\s?/\s?captain", "whitewater"),          # АТБ продає обидва запахи одним рядком
    (r"фруктово-злаков\w*", " "), (r"\b(?:вологий )?корм\b(.*?)\bконсерви\b", r"корм\1"), (r"\bвологий корм\b", "корм"), (r"дорослих котів", "котів"),
    (r"\bна основі ", " "), (r"\bс/к\b", "сирокопчений"), (r"\bв/к\b", "варенокопчений"), (r"\bш-нь\b", "шампунь"), (r"\bп/лупи\b", "проти лупи"),
    (r"екстра спешл", "extra special"), (r"з? ?коров.?ячого молока", " "))]


def _split(name):
    """Назва -> (слова, {одиниця: числа})"""
    s = (name or "").lower().replace("ё", "е")
    s = re.sub(r"[a-zа-яіїєґ]+", _one_alphabet, s)
    for rx, to in _PHRASE:
        s = rx.sub(to, s)
    if "nemiroff" in s:                           # «горілка особлива» тут просто вид горілки
        s = re.sub(r"\bособл\w*", " ", s)
    s = _PACK.sub(" ", s)
    s = re.sub(r"[’ʼ`'´®™©]", "", s)
    s = re.sub(r"\d+(?:[.,]\d+)?\s?[-–]\s?(?=\d+(?:[.,]\d+)?\s?%)", " ", s)             # «9-13%» -> 13%
    s = re.sub(r"\b(?:з|від|от)?\s?\d+\s?(?:-?ти)?\s?(?:міс\w*|м\+)", " ", s)              # дитяче «з 6 міс»
    s = re.sub(r"\([^)]*\)", lambda m: " " if re.fullmatch(r"\([а-яіїєґ\d\s\-/.]+\)", m[0]) and not re.search(r"\d", m[0]) else " " + m[0][1:-1] + " ", s)
    s = re.sub(r"\b([жз])\s?/\s?б\b", " жб ", s)
    s = re.sub(r"\bс\s?/\s?б\b", " сб ", s)
    s = re.sub(r"\bпет?\s?/\s?(?:пляшка|пл|ет)\b", " пет ", s)
    s = re.sub(r"(\d+)\s?[-–]\s?(\d+)\s?кг\b", r" r\1x\2 ", s)          # підгузки «9-14 кг» — це розмір, а не вага
    q = defaultdict(list)

    def take(m):
        u, k = _UNIT[m[3]]
        v = num(m[2]) * k if not re.match(r"0\d", m[2]) else 0
        if m[1] and u in ("g", "ml"):              # «6 x 0,5 л» — упаковка, а «55х30 см» — ні
            q["pc"].append(float(m[1]))
        if v > 0:
            q[u].append(round(v, 3))
        return " "
    s = _QTY.sub(take, s)
    s = _NO.sub(lambda m: q["pc"].append(float(m[1])) or " ", s)
    s = _PCT.sub(lambda m: q["pct"].append(num(m[1])) or " ", s)
    s = re.sub(r"\b(\d)\s*(?:-?\s*[вb]\s*-?|\s*in\s*)\s*(\d)\b", r" \1in\2 ", s)      # 3-в-1 = 3 в 1 = 3в1
    s = re.sub(r"spf\s?(\d+)\s?\+?", r" spf\1 ", s)
    s = re.sub(r"(?<=[a-z])-(?=[a-z]\b)|(?<=\b[a-z])-(?=[a-z])", "", s)
    return _WORD.findall(s), q


class Item:
    __slots__ = ("r", "store", "words", "hard", "digits", "groups", "need_pcs", "med", "q", "size", "pcs", "price")


def parse(r, vol=None):
    """Рядок бази -> розібраний товар; None — порівнювати не можна (уцінка, без ціни, без назви)."""
    price = r.get("new_price")
    if not price or price <= 0 or r.get("store") in SKIP_STORES or SKIP_NAME.search(r.get("name") or ""):
        return None
    it = Item()
    it.r, it.store, it.price = r, r["store"], float(price)
    words, q = _split(r["name"])
    v = vol or r.get("volume") or ""
    if v and v != "1 шт":
        _, vq = _split(v)
        for u, L in vq.items():                  # об'єм з окремого поля магазину (Сільпо пише його не в назві)
            for x in L:
                if x not in q[u]:
                    q[u].append(x)
    it.q = {u: sorted(set(L)) for u, L in q.items() if L}
    pcs = [x for x in it.q.pop("pc", []) if x > 1]
    it.pcs = max(pcs) if pcs else 1.0
    g, ml = it.q.get("g", []), it.q.get("ml", [])
    if len(g) == len(ml) == 1 and .5 < g[0] / ml[0] < 1.6:      # «0,85 л (0,782 кг)» — це один об'єм, а не два
        del it.q["g"]
    m = it.q.get("g", []) + it.q.get("ml", [])
    it.size = max(m) if m else None
    ws = [_SYN.get(t, t) for t in (_stem(w) for w in words) if t]
    it.words = frozenset(ws)
    if _stem("душу") in ws:                       # «гель для душу» і «гель для душу + шампунь 3-в-1» — одна пляшка
        ws = [w for w in ws if w != _stem("шампунь")]
    it.words = frozenset(ws)
    it.groups = [frozenset(g[w] for w in it.words if w in g) for g in _GROUPS]
    it.need_pcs = bool(_NEED_PCS.search(r["name"]))
    it.med = bool(r["store"] in PHARM and _MED.search(r["name"]))
    if it.med:                                    # «Цитрамон В» і «Цитрамон-М» — різні ліки
        ws += ["1" + _tr(x.lower()) for x in re.findall(r"(?<=[\s-])[A-ZА-ЯІЇЄҐ](?=[\s,]|$)", r["name"])]
    it.digits = frozenset(w for w in ws if any(c.isdigit() for c in w) and not re.fullmatch(r"\d{7,}|\din\d", w))
    it.hard = frozenset(w for w in ws if w not in _SOFT and not w[0].isdigit() and w not in it.digits and len(w) > 1)
    return it if it.hard else None


def _sim(a, b, strict=False):
    """Те саме слово з різним закінченням, скороченням чи написанням: шоколадн/шоколад, jagermeist/jagermeister."""
    if a[0] != b[0] or frozenset((a, b)) in _NOT_SAME:
        return False
    n = min(len(a), len(b))
    if strict:                                    # назви ліків: Преднізол і Преднізолон — різне
        return n >= 5 and a[:n] == b[:n] and abs(len(a) - len(b)) <= 1
    if n >= 4 and a[:n] == b[:n] and abs(len(a) - len(b)) <= 3 or n >= 6 and a[:n - 1] == b[:n - 1]:
        return True
    if n < 6 or abs(len(a) - len(b)) > 1:
        return False
    i = next((k for k in range(n) if a[k] != b[k]), n)      # одна зайва, пропущена або інша літера
    return a[i + 1:] == b[i + 1:] or a[i:] == b[i + 1:] or a[i + 1:] == b[i:]


def _left(A, B, strict=False):
    """Слова, що є лише в одній із назв (після нечіткого звіряння)."""
    a, b = set(A - B), set(B - A)
    for x in sorted(a):
        y = next((y for y in sorted(b) if _sim(x, y, strict)), None)
        if y:
            a.discard(x)
            b.discard(y)
    return a, b


def _near(x, y, tol=.001):
    return abs(x - y) <= tol * max(x, y)


def same_size(a, b):
    if a.pcs != b.pcs:
        return False
    if a.size is None and b.size is None:
        if a.pcs == 1 and (a.need_pcs or b.need_pcs):
            return False
    elif a.size is None or b.size is None or not _near(a.size, b.size):
        return False
    for u in set(a.q) | set(b.q):
        if u in ("g", "ml"):
            continue
        x, y = a.q.get(u), b.q.get(u)
        if u == "pct" and x and y and len(x) == len(y) and all(i > 4 and abs(i - j) <= .5 for i, j in zip(x, y)):
            continue                              # масло 72,6% і 73%, пиво 4,4% і 4,6% — магазини округлюють по-різному
        if x and y and x != y or (not x or not y) and u != "pct":
            return False
    ga, gb = a.q.get("g", []) + a.q.get("ml", []), b.q.get("g", []) + b.q.get("ml", [])
    return len(ga) < 2 and len(gb) < 2 or sorted(ga) == sorted(gb)      # набір із кількох різних флаконів


def similar_price(a, b):
    return max(a.price, b.price) <= MAX_RATIO * min(a.price, b.price)


def same_product(a, b, w):
    """Чи це той самий товар; w — вага слів (рідкісне слово важить більше)."""
    if a.digits != b.digits or not same_size(a, b):
        return False
    if not similar_price(a, b):
        return False
    if any(x and y and not x & y for x, y in zip(a.groups, b.groups)):
        return False
    x, y = _left(a.hard, b.hard, a.med or b.med)
    if x or y:
        return False
    common = sum(w[t] for t in a.hard)
    return common >= (MIN_WEIGHT if a.size or a.pcs > 1 or a.digits else MIN_WEIGHT_NO_SIZE)


def weights(items):
    df = Counter(t for i in items for t in i.hard)
    n = len(items)
    return {t: math.log(n / c) for t, c in df.items()}


def sku(r):
    """Артикул мережі Fozzy (Сільпо, Фора): число в кінці адреси товару."""
    m = re.search(r"-(\d{3,8})$", r.get("url") or r.get("key") or "") if r.get("store") in ("Сільпо", "Фора") else None
    return m[1] if m else None


def pairs(items, w):
    """Пари однакових товарів. Порівнюємо лише товари однакового розміру, що мають спільні слова."""
    boxes = defaultdict(list)
    for n, i in enumerate(items):
        boxes[(i.size, i.pcs, i.digits)].append(n)
    for box in boxes.values():
        inv = defaultdict(list)
        for n in box:
            for x in {x[:3] for x in items[n].hard}:
                inv[x].append(n)
        for n in box:
            a = items[n]
            keys = sorted({x[:3] for x in a.hard}, key=lambda x: len(inv[x]))
            # однакові товари мають спільними ВСІ важливі слова, тож досить найрідкіснішого
            for m in inv[keys[0]] if keys else ():
                if m > n and items[m].store != a.store and same_product(a, items[m], w):
                    yield n, m


def build(rows):
    """Уся база -> групи однакових товарів: [{gid, title, image, size, cat, keys, n}]"""
    # rows — база, потім знайдене пошуком (found=True); товар, який є і там, і там, беремо з бази, а об'єм — звідки є
    base = {}
    for r in rows:
        o = base.get(r["key"])
        if o is None:
            base[r["key"]] = r
        elif o.get("volume") in (None, "", "1 шт") and r.get("volume"):
            base[r["key"]] = {**o, "volume": r["volume"]}
    rows = list(base.values())
    vol = {}
    for r in rows:
        s = sku(r)
        if s and r.get("volume") not in (None, "", "1 шт"):
            vol.setdefault(s, r["volume"])
    items, by_sku = [], defaultdict(list)
    for r in rows:
        s = sku(r)
        v = vol.get(s) if s else None
        i = parse(r, v)
        if not i:
            continue
        if s:
            by_sku[s].append(len(items))
        if r["store"] == "Фора" and not v and i.size is None and i.pcs == 1:
            i.pcs = -1.0                          # Фора не пише об'єм — за назвою такий товар не порівнюємо
        items.append(i)
    w = weights(items)
    links = {}
    for L in by_sku.values():
        for x in L:
            for y in L:
                # ковбаса на вагу: в одному магазині ціна за 100 г, в іншому — за кілограм
                if x < y and items[x].store != items[y].store and similar_price(items[x], items[y]):
                    links[(x, y)] = 1
    for x, y in pairs(items, w):
        links.setdefault((x, y), 0)
    # склеюємо пари в групи: у групі кожен товар має збігатися з КОЖНИМ іншим, від магазину — один товар
    near = defaultdict(set)
    for x, y in links:
        near[x].add(y)
        near[y].add(x)
    group = {}
    order = sorted(links, key=lambda p: (BASE not in (items[p[0]].store, items[p[1]].store), -links[p], len(items[p[0]].words ^ items[p[1]].words), items[p[0]].price + items[p[1]].price, items[p[0]].r["key"], items[p[1]].r["key"]))
    for x, y in order:
        gx, gy = group.get(x) or {x}, group.get(y) or {y}
        if gx is gy:
            continue
        if {items[i].store for i in gx} & {items[i].store for i in gy}:
            continue
        # основа групи — товар АТБ: досить, щоб інші збігалися з ним; без АТБ — кожен з кожним
        base = next((i for i in (*gx, *gy) if items[i].store == BASE), None)
        if any(b not in near[a] for a in gx for b in gy) and (base is None or any(i != base and i not in near[base] for i in (*gx, *gy))):
            continue
        g = gx | gy
        for i in g:
            group[i] = g
    out = []
    for g in {id(g): g for g in group.values()}.values():
        L = sorted((items[i] for i in g), key=lambda i: (i.price, i.store))
        best = max(L, key=lambda i: (bool(i.r.get("image")), i.store in ("Сільпо", "Ева", "Varus"), i.r["key"]))
        keys = [i.r["key"] for i in L]
        out.append({"gid": hashlib.md5("\n".join(sorted(keys)).encode()).hexdigest()[:12], "title": best.r["name"], "image": best.r.get("image") or "",
                    "size": size_text(L), "cat": cat_of(L), "keys": keys, "n": len(L),
                    "ext": [{k: v for k, v in i.r.items() if k != "found"} for i in L if i.r.get("found")]})
    out.sort(key=lambda g: g["gid"])
    return out


def size_text(L):
    """Об'єм людською мовою: 450 мл, 1,5 л, 30 шт"""
    f = lambda x: ("%g" % round(x, 3)).replace(".", ",")
    i = next((i for i in L if i.size), None)
    pcs = max(i.pcs for i in L)
    t = ""
    if i:
        ml = "ml" in i.q
        t = f"{f(i.size / 1000)} {'л' if ml else 'кг'}" if i.size >= 1000 else f"{f(i.size)} {'мл' if ml else 'г'}"
    if pcs > 1:
        t = f"{t} × {f(pcs)} шт" if t else f"{f(pcs)} шт"
    return t


# ── розділ товару для фільтра у вкладці ──
_CATS = [(k, re.compile(p, re.I | re.M)) for k, p in (
    ("alco", r"\b(пиво|вин[оa]|горілка|віскі|коньяк|бренді|ром|ромовий|джин|лікер|текіла|аперитив|сидр|настоянка \"?nemiroff|вермут|шампанське)\b|(?<!без)алкогольн|на основі (?:вина|рому|віскі)"),
    ("beauty", r"зубн|зубів|термальн"),
    ("home", r"прання|посуд|підлог|прибиран|білизни|\blenor\b|сміття|лампа|батаре|свічк|освіжувач|для туалет|щітка для|губк[аи] (?:кух|для пос)|корм для|наповнювач для|шкарпет|іграш|миюч|відбілюв|плям|^фольга|рукав для"),
    ("kids", r"дитяч|підгуз|для дітей|чудо.чадо|gerber|milupa|малят"),
    ("beauty", r"шампун|бальзам|крем(?![ -]?сир|.?брюле|ов|а)|мило|душ[уі]\b|дезодорант|антиперсп|зубн|прокладк|тампон|обличч|шкір|волосс|губ\b|парфум|туалетна вода|сироватк|лосьйон|скраб|маска|патчі|презерв|гоління|макіяж|серветк|папір туал|міцеляр|spf|ватн"),
    ("drink", r"^(?:мінеральна |питна )?(?:вода|напій|сік|нектар|кава|чай|какао|лимонад|квас|енергет\w+)\b"))]


def cat_of(items):
    if all(i.store in PHARM for i in items) and any(i.med or i.need_pcs for i in items):
        return "med"
    names = "\n".join(i.r["name"] for i in items)
    return next((k for k, rx in _CATS if rx.search(names)), "med" if any(i.med or i.store in PHARM for i in items) else "food")


# ═════════════════════════ СЕРВЕР: рахуємо один раз після оновлення бази, віддаємо готове ═════════════════════════
ALG = "3"                                         # змінились правила порівняння — збільш, і групи перерахуються
S = {}                                            # усе з server.py (див. init)
_cfg = {"t": 0, "on": None}


def _meta(k):
    return (S["supa_req"]("GET", f"meta?k=eq.{k}&select=v").json() or [{}])[0].get("v") or {}


def _meta_set(k, v):
    S["supa_req"]("POST", "meta?on_conflict=k", data=json.dumps([{"k": k, "v": v}], ensure_ascii=False).encode(),
                  headers={"Prefer": "resolution=merge-duplicates,return=minimal"})


def enabled():
    """Чи показувати вкладку «Порівняння» (перемикач в адмінці)."""
    if not S["supa_on"]():
        return False
    if _cfg["on"] is None or time.time() - _cfg["t"] > 60:
        try:
            _cfg["on"] = _meta("compare").get("enabled") is not False
        except Exception:
            _cfg["on"] = bool(_cfg["on"])
        _cfg["t"] = time.time()
    return _cfg["on"]


def set_enabled(on):
    """Показує чи прибирає вкладку (перемикач в адмінці й налаштування нижнього дока)."""
    _meta_set("compare", {**_meta("compare"), "enabled": on})
    _cfg.update(t=time.time(), on=on)


def _base_version():
    v = _meta("db")
    return ALG + ":" + str(_meta("compare_seek").get("n") or 0) + ":" + hashlib.md5(json.dumps([v.get("updated"), v.get("merged"), v.get("count")]).encode()).hexdigest()[:10]


def _read_all():
    rows, last = [], ""
    while True:
        cond = f"&key=gt.{quote(last, safe='')}" if last else ""
        part = S["_supa_read"](f"products?select=key,store,name,new_price,volume,url,image&order=key.asc&limit=1000{cond}").json()
        rows += part
        if len(part) < 1000:
            return rows
        last = part[-1]["key"]


def rebuild(force=False):
    """Шукає однакові товари в усій базі й зберігає групи. Якщо база не змінилась — нічого не робить."""
    if not S["supa_on"]():
        return {"skipped": True}
    v, info = _base_version(), _meta("compare_info")
    if info.get("v") == v and not force:
        return {"skipped": True, **info}
    t0 = time.time()
    rows = _read_all()
    base = len(rows)
    groups = build(rows + _read_found())
    if not groups:                                # порожня база або збій — старі групи не чіпаємо
        return {"skipped": True, **info}
    by_store = {r["key"]: r["store"] for r in rows if r["store"] == BASE}
    run = f"{time.time():.0f}"
    data = [{"gid": g["gid"], "title": g["title"], "image": g["image"], "size": g["size"], "cat": g["cat"], "keys": g["keys"], "ext": g["ext"], "run": run} for g in groups]
    for i in range(0, len(data), 500):
        S["supa_req"]("POST", "compare_groups?on_conflict=gid", data=json.dumps(data[i:i + 500], ensure_ascii=False).encode(),
                      headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
    S["supa_req"]("DELETE", f"compare_groups?run=neq.{run}", headers={"Prefer": "return=minimal"})
    info = {"v": v, "n": len(groups), "base": base, "atb": sum(any(BASE == by_store.get(k) for k in g["keys"]) for g in groups), "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "s": round(time.time() - t0, 1)}
    _meta_set("compare_info", info)
    S["log_event"]("info", f"⚖️ Порівняння цін: {len(groups)} однакових товарів серед {base} ({info['s']} с)")
    return info


# ── дошук: для кожного товару АТБ питаємо пошук інших магазинів (там є й товари без знижки, яких немає в нашій базі) ──
SEEK = {"silpo": 3, "fora": 3, "varus": 3, "rukavychka": 2, "epicentr": 2, "auchan": 2}      # магазин -> запитів одночасно
SEEK_EVERY = 12 * 3600                            # щоночі перевіряємо знову (менше доби, бо ніч на ніч починається не хвилина у хвилину)
SEEK_KEEP = 3 * 24 * 3600                         # старішим знайденим цінам не віримо
OWN = re.compile(r"сво[яa] л[іi]н[іi]я|розумний вибір|день у день|de luxe foods", re.I)     # власні марки АТБ, в інших магазинах їх немає
FOUND_COLS = ("key", "store", "name", "new_price", "old_price", "discount", "image", "url", "volume", "unit_price", "unit_label")
_NOISE = {"арт", "вак", "вир", "україна", "польща", "італія", "іспанія", "туреччина", "німеччина", "франція", "китай"}     # для пошуку зайве
_BRAND = {"рошен": "roshen", "орео": "oreo", "мілка": "milka", "боржомі": "borjomi", "шабо": "shabo", "гетьман": "hetman", "азнаурі": "aznauri"}


def queries(name, df):
    """Що писати в пошук: чотири найрідкісніші слова назви, потім два, потім «вид товару + марка»."""
    seen, ws = set(), []
    for x in _split(name)[0]:
        t = _SYN.get(_stem(x), _stem(x))
        if len(x) > 2 and t not in _SOFT and t not in seen and x not in _NOISE and not re.match(r"\d", x):
            seen.add(t)
            ws.append((df.get(t, 0), x))
    out = []
    # марка: латинське слово або перше слово з великої літери всередині назви («Торт 1 кг Вацак»)
    caps = {w.lower() for w in re.findall(r"(?<=[\s\"«(])[A-ZА-ЯІЇЄҐ][\w'’&]{2,}", name)}
    brand = next((x for _, x in ws if x in caps or re.fullmatch(r"[a-z]{3,}", x)), None)
    for top in ({x for _, x in sorted(ws, key=lambda z: z[0])[:4]}, {x for _, x in sorted(ws, key=lambda z: z[0])[:2]}, {brand, ws[0][1]} if brand else ()):
        q = " ".join(_BRAND.get(x, x) for _, x in ws if x in top)
        if q and q not in out:
            out.append(q)
    return out


def search_page(k, q):
    """Перша сторінка пошуку магазину -> товари."""
    ad = S["ADAPTERS"][k]
    url = ad["search"](q)
    return (ad["api"](url) if ad.get("api") else S["page_rows"](ad, url))[1]


def close(a, rows):
    """Кандидати на «той самий товар»: до чотирьох найближчих. Остаточно вирішує build, коли збирає групи."""
    out = {}
    for r in rows:
        i = parse(r)
        if not i or i.digits != a.digits or not same_size(a, i) or not similar_price(a, i):
            continue
        x, y = _left(a.hard, i.hard, a.med or i.med)
        if len(x) + len(y) <= 4 and len(x) < len(a.hard):
            out[r["url"]] = (len(x) + len(y), i.price, r)
    return sorted(out.values(), key=lambda z: z[:2])[:4]


def seek_one(k, a, df):
    best = []
    for q in queries(a.r["name"], df):
        best = close(a, [r for *_, r in best] + search_page(k, q))
        if best and best[0][0] == 0:              # назви збіглися повністю — далі не шукаємо
            break
    return [{**{c: r.get(c) for c in FOUND_COLS}, "key": r["url"]} for *_, r in best]


def _pages(path):
    rows = []
    while True:
        part = S["_supa_read"](f"{path}&limit=1000&offset={len(rows)}").json()
        rows += part
        if len(part) < 1000:
            return rows


def _since(sec):
    return quote(datetime.fromtimestamp(time.time() - sec, timezone.utc).isoformat(timespec="seconds"), safe="")


def _read_found():
    out = []
    for f in _pages(f"compare_found?select=items&at=gt.{_since(SEEK_KEEP)}&items=neq.[]&order=atb_key.asc,store.asc"):
        out += [{**r, "found": True} for r in f["items"]]
    return out


def _save_found(rows):
    # помилка магазину (items=None): час оновлюємо, а знайдене раніше не чіпаємо
    for part in ([r for r in rows if r["items"] is not None], [{k: v for k, v in r.items() if k != "items"} for r in rows if r["items"] is None]):
        if part:
            S["supa_req"]("POST", "compare_found?on_conflict=atb_key,store", data=json.dumps(part, ensure_ascii=False).encode(),
                          headers={"Prefer": "resolution=merge-duplicates,return=minimal"})


def seek(budget=40):
    """Один крок дошуку (менше хвилини). На Mac кроки запускає nightly, на Vercel — pg_cron, коли оновлення попросило (want)."""
    st, t0 = _meta("compare_seek"), time.time()
    if st.get("until", 0) > t0:
        return {"busy": True}
    st = {**st, "src": S["SRC"], "t": t0}
    _meta_set("compare_seek", {**st, "until": t0 + 75})
    atb = _pages(f"products?select=key,store,name,new_price,volume,url&store=eq.{quote(BASE)}&order=key.asc")
    done = {(f["atb_key"], f["store"]) for f in _pages(f"compare_found?select=atb_key,store&at=gt.{_since(SEEK_EVERY)}&order=atb_key.asc,store.asc")}
    items = [(r, parse(r)) for r in atb]
    df = Counter(t for _, i in items if i for t in i.words)
    todo, out, lock = {}, [], threading.Lock()
    row = lambda key, k, got: {"atb_key": key, "store": k, "items": got, "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    for k in SEEK:
        L = [(r, i) for r, i in items if (r["key"], k) not in done]
        out += [row(r["key"], k, []) for r, i in L if not i or OWN.search(r["name"].translate(_TO_CYR) + r["name"])]
        todo[k] = [i for r, i in L if i and not OWN.search(r["name"].translate(_TO_CYR) + r["name"])]
    left = sum(map(len, todo.values()))
    if left == 0 and not st.get("dirty") and not out:
        _meta_set("compare_seek", {**st, "until": 0, "left": 0, "want": False})
        return {"left": 0}
    fresh = t0 - st.get("built", 0) < 900         # групи перебудовуємо не частіше ніж раз на 15 хвилин
    if left == 0 and fresh:
        _save_found(out)
        _meta_set("compare_seek", {**st, "dirty": True, "until": 0, "left": 0})
        return {"left": 0, "wait": True}
    if left == 0 or st.get("dirty") and not fresh:                           # показуємо знайдене
        _save_found(out)
        n = (st.get("n") or 0) + 1
        keep = {"want": st.get("want") and left > 0, "src": st["src"], "t": t0}
        _meta_set("compare_seek", {**keep, "n": n, "built": t0, "until": time.time() + 45, "left": left})
        info = refresh()
        _meta_set("compare_seek", {**keep, "n": n, "built": time.time(), "until": 0, "left": left})
        return {"left": left, "built": info.get("n")}
    fails = Counter()

    def lane(k):
        while time.time() - t0 < budget and fails[k] < 6:
            with lock:
                if not todo[k]:
                    return
                i = todo[k].pop(0)
            try:
                got = seek_one(k, i, df)
                fails[k] = 0
            except Exception as e:
                got = None
                fails[k] += 1
                errs[k] = type(e).__name__ + ": " + str(e)[:80]
            with lock:
                out.append(row(i.r["key"], k, got))
    errs = {}
    th = [threading.Thread(target=lane, args=(k,), daemon=True) for k, n in SEEK.items() for _ in range(n)]
    for t in th:
        t.start()
    for t in th:
        t.join(max(0, t0 + budget + 6 - time.time()))
    with lock:
        ready = out[:]
    for n in range(0, len(ready), 500):
        _save_found(ready[n:n + 500])
    left = sum(map(len, todo.values()))
    _meta_set("compare_seek", {**st, "dirty": True, "built": st.get("built") or t0, "until": 0, "left": left, "errs": errs})
    return {"left": left, "saved": len(ready), "errs": errs}


def done(r):
    return r.get("left") == 0 and not r.get("wait") and "saved" not in r      # усе знайдено і вже показано на сайті


def halt():
    """Кнопка «Зупинити» в адмінці: дошук на Mac і на Vercel припиняється після поточного кроку."""
    _meta_set("compare_seek", {**_meta("compare_seek"), "want": False, "halt": time.time(), "t": 0})


def want():
    """Оновлення на Vercel попросило дошук: далі щохвилини будить pg_cron (cmp_want у supabase.sql)."""
    _meta_set("compare_seek", {**_meta("compare_seek"), "want": True})


def api_cron_compare():
    """Будить pg_cron, лише коли want. Адреса відкрита: повтори безпечні, одночасно працює лише один крок."""
    if not S["supa_on"]() or not enabled() or not _meta("compare_seek").get("want"):    # без прохання Vercel процесор не витрачає
        return jsonify({"skipped": True})
    try:
        return jsonify(seek())
    except Exception:
        S["log_exc"]("Дошук цін для порівняння")
        return jsonify({"error": "не вдалося"}), 500


def status():
    st = _meta("compare_seek")
    return {"on": enabled(), "left": st.get("left"), "src": st.get("src"), "want": bool(st.get("want")),
            "busy": time.time() - (st.get("t") or 0) < 150 and not (st.get("left") == 0 and not st.get("dirty"))}


def nightly(job=None, hours=4):
    """На Mac після нічного оновлення бази: чекає його кінця і дошукує ціни крок за кроком. Vercel цього не робить, бо там ліміт процесора."""
    while job and job.status == "running":
        time.sleep(5)
    if job and job.cancel:                         # оновлення зупинили кнопкою — дошук теж не потрібен
        return
    t0, bad = time.time(), 0
    print(f"[{datetime.now():%d.%m %H:%M}] ⚖️ дошукую ціни для «Порівняння»…")
    while time.time() - t0 < hours * 3600 and bad < 10:
        try:
            if not S["supa_on"]() or not enabled() or _meta("compare_seek").get("halt", 0) > t0:   # кнопка «Зупинити»
                return
            r, bad = seek(), 0
        except Exception:
            S["log_exc"]("Дошук цін для порівняння")
            r, bad = {}, bad + 1
        if done(r):
            print(f"[{datetime.now():%d.%m %H:%M}] ⚖️ дошук цін завершено")
            return
        time.sleep(2 if "saved" in r or "built" in r else 30)


def refresh():
    """Після оновлення бази і раз на день. Збій порівняння не має заважати решті."""
    try:
        return rebuild()
    except Exception:
        S["log_exc"]("Порівняння цін")
        return {}


def api_compare():
    """of — ключ товару: він же в інших магазинах. Інакше сторінка готового списку: q — слова, cat — розділ, store — магазин, sort — atb | n | pct | sum, p — номер сторінки."""
    if not enabled():
        return jsonify({"error": "Порівняння вимкнено"}), 403
    a = request.args
    if a.get("of"):                               # картка товару: де ще є цей самий товар
        body = json.dumps({"p_key": a["of"][:600]}, ensure_ascii=False).encode()
        return S["_db_answer"](lambda: {"items": S["supa_req"]("POST", "rpc/compare_of", data=body).json()})
    try:
        p = max(0, min(200, int(a.get("p") or 0)))
    except ValueError:
        p = 0
    sort = a.get("sort") if a.get("sort") in ("atb", "pct", "sum", "n") else "atb"
    args = {"p_q": " ".join(a.get("q", "").split())[:80], "p_cat": a.get("cat", "")[:20], "p_store": a.get("store", "")[:60],
            "p_sort": sort, "p_off": p * PER_PAGE, "p_lim": PER_PAGE}
    return S["_db_answer"](lambda: S["supa_req"]("POST", "rpc/compare_page", data=json.dumps(args, ensure_ascii=False).encode()).json())


def api_admin_compare():
    """GET — стан; POST {"on": bool} — показати чи прибрати вкладку; POST {"rebuild": true} — перерахувати зараз."""
    if not S["supa_on"]():
        return jsonify({"error": "Порівняння працює лише з базою Supabase"}), 503
    b = request.get_json(silent=True) if request.method == "POST" else {}
    b = b if isinstance(b, dict) else {}
    try:
        if "on" in b:
            set_enabled(bool(b["on"]))
        info = rebuild(force=True) if b.get("rebuild") else _meta("compare_info")
        return jsonify({"ok": True, "on": _meta("compare").get("enabled") is not False, "info": info})
    except Exception as e:
        S["log_exc"]("Порівняння цін")
        return jsonify({"error": "База не відповіла: " + str(e)[:150]}), 502


def init(g):
    S.update(g)
    g["app"].add_url_rule("/api/compare", view_func=api_compare)
    g["app"].add_url_rule("/api/cron/compare", view_func=api_cron_compare, methods=["GET", "POST"])
    g["app"].add_url_rule("/api/admin/compare", view_func=api_admin_compare, methods=["GET", "POST"])
