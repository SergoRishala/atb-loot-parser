"""Чия це IP-адреса і чи схоже, що з неї заходять через мобільну мережу.

Діапазони українських провайдерів лежать у ua_nets.json (iptoasn.com, суспільне надбання PDDL 1.0),
тож адреси гостей нікуди не надсилаються. Оновити файл: пакунки iptoasn-asn та iptoasn-country в npm.
"""
import bisect
import functools
import ipaddress
import json
import os

NAMES = {15895: "Київстар", 21497: "Vodafone", 34058: "lifecell", 6849: "Укртелеком", 13188: "Тріолан", 39608: "Ланет", 202103: "Ланет", 41911: "Ланет",
         25229: "Воля", 35680: "Воля", 6703: "Vega", 12883: "Vega", 34700: "Maxnet", 16223: "Maxnet", 6876: "ТеНеТ", 25133: "МакЛаут", 15377: "Фрегат",
         31148: "Freenet", 31520: "Датагруп", 3326: "Датагруп", 13249: "Датагруп", 3255: "УАРНЕТ", 204384: "Sweet.TV", 31272: "WildPark", 43139: "Maximum-Net"}
MOBILE = {15895, 21497, 34058}      # оператори; Київстар дає ще й домашній інтернет, тому здогад про нього слабший


@functools.lru_cache(1)
def _table():
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "ua_nets.json"), encoding="utf-8") as f:
        d = json.load(f)
    v4 = [(a, a + n, k) for a, n, k in d["v4"]]
    v6 = [(int(a, 16), int(b, 16), k) for a, b, k in d["v6"]]
    return {4: (v4, [r[0] for r in v4]), 6: (v6, [r[0] for r in v6])}, d["names"]


def asn(ip):
    """Номер мережі провайдера або None, якщо адреса не українська."""
    try:
        a = ipaddress.ip_address(str(ip))
    except ValueError:
        return None
    rows, starts = _table()[0][a.version]
    n = int(a) >> (64 if a.version == 6 else 0)
    i = bisect.bisect_right(starts, n) - 1
    return rows[i][2] if i >= 0 and n <= rows[i][1] else None


def isp(n):
    """Назва провайдера для людини."""
    if n is None:
        return None
    raw = _table()[1].get(str(n), "")
    if n in NAMES:
        return NAMES[n]
    head, _, tail = raw.partition(" ")
    return (tail.strip(" -") if 3 < len(tail) < 30 and "," not in tail else head.replace("-AS", "").replace("AS-", "").strip("-_")) or f"AS{n}"


def describe(r):
    """Рядок guest_nets → провайдер, тип з'єднання і звідки він відомий.

    how: exact — сказав сам браузер; same — з цієї ж адреси інший візит назвав тип; isp — здогад за провайдером.
    """
    n = asn(r.get("ip")) if r.get("ip") else None
    kind, how = r.get("net"), "exact"
    if not kind and r.get("known"):
        kind, how = r["known"], "same"
    if not kind and n is not None:
        kind, how = ("cellular" if n in MOBILE else "home"), "isp"
    return {"ip": r.get("ip"), "city": r.get("city"), "country": r.get("country"), "first": r.get("t0"), "last": r.get("t1"), "n": r.get("n"),
            "isp": isp(n), "kind": kind, "how": how if kind else None, "both": n == 15895 and how == "isp"}
