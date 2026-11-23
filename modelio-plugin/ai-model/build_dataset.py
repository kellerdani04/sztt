"""Nyers generalt peldak -> szurt, deduplikalt train/val/test.

A TEST halmaz teljes domainekbol all, amiket a tanitas sosem lat (altalanosito kepesseg merese).
Hasznalat: python build_dataset.py OUTDIR RAW1.jsonl [RAW2.jsonl ...]
"""
import hashlib
import re
import json
import os
import random
import sys
from collections import Counter

import umlfmt
from gen_data import DOMAINS, check_pair, split_camel

TEST_DOMAINS = set(sorted(DOMAINS, key=lambda d: hashlib.md5(d.encode()).hexdigest())[:14])


def normalize_target(text):
    """Feliratokban (atmenet-trigger, asszociacio-szerep) az alsovonas -> szokoz."""
    out = []
    for l in text.replace("\r", "").split("\n"):
        t = l.strip()
        if " : " in t and not l[:1] in " \t" and not t.lower().startswith(("actor:", "usecase:", "state:", "participant:", "action:", "decision:", "fork:", "join:")):
            head, label = t.split(" : ", 1)
            l = head + " : " + label.replace("_", " ")
        out.append(l.rstrip())
    return "\n".join(out).strip() + "\n"


def style_ok(d):
    """Elnevezesi konvenciok: Tipusnevek NagyKezdobetu (nem csupa nagybetu), tagok kiskezdobetu, nincs alsovonas."""
    def type_name(n):
        return n[:1].isupper() and not (len(n) > 3 and n.upper() == n) and "_" not in n and len(n) <= 40

    def member(n):
        return n[:1].islower() and "_" not in n and len(n) <= 40
    if d["type"] == "class":
        return all(type_name(c) for c in d["classes"]) and all(
            member(a) for c in d["classes"] for a in d["members"][c]["attrs"] + d["members"][c]["ops"])
    if d["type"] == "usecase":
        return all(type_name(n) for n in d["actors"] + d["cases"])
    if d["type"] == "sequence":
        return all(type_name(n) for n in d["parts"])
    if d["type"] == "activity":
        return all(type_name(n) for n in d["nodes"])
    return all(type_name(s) for s in d["states"])


def names_of(d):
    if d["type"] == "class":
        return d["classes"] + [a for c in d["classes"] for a in d["members"][c]["attrs"] + d["members"][c]["ops"]]
    if d["type"] == "usecase":
        return d["actors"] + d["cases"]
    if d["type"] == "sequence":
        return d["parts"]
    if d["type"] == "activity":
        return d["nodes"]
    return d["states"]


def accent_folded(target, desc):
    """Igaz, ha a cel egy azonosito-szava ekezet nelkuli, miközben a leirasban ugyanaz a szo ekezettel szerepel."""
    toks = set(re.findall(r"\w+", desc.lower()))
    accented = {}
    for t in toks:
        f = umlfmt.strip_accents(t)
        if f != t:
            accented.setdefault(f, []).append(t)
    for n in names_of(umlfmt.parse(target)):
        for w in split_camel(n):
            if umlfmt.strip_accents(w) == w and len(w) >= 3 and w in accented:
                return True
    return False


def main():
    outdir = sys.argv[1]
    os.makedirs(outdir, exist_ok=True)
    rows, seen, dropped = [], set(), Counter()
    for path in sys.argv[2:]:
        for line in open(path, encoding="utf-8"):
            if not line.strip():
                continue
            r = json.loads(line)
            r["target"] = normalize_target(r["target"])
            if not style_ok(umlfmt.parse(r["target"])):
                dropped["elnevezesi stilus"] += 1
                continue
            key =umlfmt.parse(r["target"])["type"] + "|" + "|".join(sorted(map(str, umlfmt.elements(umlfmt.parse(r["target"])))))
            if key in seen:
                dropped["duplikatum"] += 1
                continue
            if not umlfmt.deep_ok(umlfmt.parse(r["target"])):
                dropped["szerkezet"] += 1
                continue
            if r["lang"] == "hu" and accent_folded(r["target"], r["description"]):
                dropped["ekezetvesztes"] += 1
                continue
            if not check_pair(r["target"], r["description"], r["lang"]):
                dropped["szuro"] += 1
                continue
            seen.add(key)
            rows.append(r)
    rnd = random.Random(3)
    test = [r for r in rows if r["domain"] in TEST_DOMAINS]
    rest = [r for r in rows if r["domain"] not in TEST_DOMAINS]
    rnd.shuffle(rest)
    nval = max(20, int(0.04 * len(rest)))
    val, train = rest[:nval], rest[nval:]
    for name, part in (("train", train), ("val", val), ("test", test)):
        with open(os.path.join(outdir, name + ".jsonl"), "w", encoding="utf-8") as f:
            for r in part:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        c = Counter((r["lang"], r["kind"]) for r in part)
        print("%-5s %5d  %s" % (name, len(part), dict(c)))
    print("eldobva:", dict(dropped), "| teszt-domainek:", sorted(TEST_DOMAINS))


if __name__ == "__main__":
    main()
