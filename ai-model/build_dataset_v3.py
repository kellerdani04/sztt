"""v3 adatkeszlet: hosszu, kurzus-stilusu feladatok (valodi + generalt) + Java->szekvencia + a v2 rovid peldak resze.

Hasznalat: python build_dataset_v3.py OUTDIR RAW_V3.jsonl JAVA_TRAIN.jsonl JAVA_TEST.jsonl DS2_DIR
Kimenet: train.jsonl, val.jsonl, test_real.jsonl (valodi feladatok, konszenzus-cel), test_mix.jsonl (generalt + java + rovid)
"""
import json
import os
import random
import sys
from collections import Counter

import umlfmt
from build_dataset import TEST_DOMAINS, normalize_target, accent_folded
from gen_data import check_pair

INTRO = {
    "class": {"hu": ["Készítsen osztálydiagramot az alábbi specifikáció alapján!", "Készítsen osztálydiagramot az alábbi szöveges leírás alapján! Törekedjen rá, hogy a modell minél kifejezőbb legyen!"],
              "en": ["Create a class diagram based on the following specification!"]},
    "usecase": {"hu": ["Készítsen use case diagramot az alábbi specifikáció alapján!"], "en": ["Create a use case diagram based on the following specification!"]},
    "activity": {"hu": ["Készítsen aktivitásdiagramot az alábbi specifikáció alapján!"], "en": ["Create an activity diagram based on the following specification!"]},
}


def style_ok(d):
    def tn(n):
        return n[:1].isupper() and "_" not in n and len(n) <= 40

    def mem(n):
        return n[:1].islower() and "_" not in n and len(n) <= 40
    if d["type"] == "class":
        return all(tn(c) for c in d["classes"]) and all(
            mem(a) for c in d["classes"] for a in d["members"][c]["attrs"] + d["members"][c]["ops"])
    if d["type"] == "usecase":
        return all(tn(n) for n in d["actors"] + d["cases"])
    if d["type"] == "activity":
        return all(tn(n) for n in d["nodes"])
    return True


def read(path):
    return [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]


def write(path, rows):
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def with_intro(rnd, r):
    if r["kind"] in INTRO and rnd.random() < 0.5 and len(r["description"]) > 300:
        r = dict(r)
        r["description"] = rnd.choice(INTRO[r["kind"]][r["lang"]]) + " " + r["description"]
    return r


def main():
    outdir, raw_v3, java_train, java_test, ds2 = sys.argv[1:6]
    os.makedirs(outdir, exist_ok=True)
    rnd = random.Random(9)
    train, test_real, test_mix = [], [], []
    seen, dropped = set(), Counter()

    # 1. generalt + valodi hosszu feladatok
    for r in read(raw_v3):
        r["target"] = normalize_target(r["target"])
        try:
            d = umlfmt.parse(r["target"])
        except umlfmt.FormatError:
            dropped["parse"] += 1
            continue
        if not style_ok(d):
            dropped["stilus"] += 1
            continue
        if not umlfmt.deep_ok(d):
            dropped["szerkezet"] += 1
            continue
        if r["lang"] == "hu" and accent_folded(r["target"], r["description"]):
            dropped["ekezetvesztes"] += 1
            continue
        if r.get("real"):
            (test_real if r.get("split") == "test" else train).append(r)
            if r.get("split") != "test":
                train.extend([dict(r) for _ in range(2)])  # a valodi feladatok 3x
            continue
        key = d["type"] + "|" + "|".join(sorted(map(str, umlfmt.elements(d))))
        if key in seen:
            dropped["duplikatum"] += 1
            continue
        seen.add(key)
        if r["domain"] in TEST_DOMAINS:
            test_mix.append(r)
        else:
            train.append(r)

    # 2. Java -> szekvencia
    jt = read(java_train)
    train.extend(jt)
    test_mix.extend(read(java_test))

    # 3. a v2 rovid peldak resze (hogy a tobbi tipus ne felejtsen)
    quota = {"state": 1500, "sequence": 900, "class": 500, "usecase": 500, "activity": 10000}
    old = read(ds2 + "/train.jsonl")
    rnd.shuffle(old)
    cnt = Counter()
    for r in old:
        if cnt[r["kind"]] < quota.get(r["kind"], 0):
            cnt[r["kind"]] += 1
            train.append(r)
    old_test = read(ds2 + "/test.jsonl")
    rnd.shuffle(old_test)
    test_mix.extend(old_test[:200])

    rnd.shuffle(train)
    train = [with_intro(rnd, r) for r in train]
    test_real = [with_intro(rnd, r) for r in test_real]
    nval = 300
    val = [r for r in train if not r.get("real")][:nval]
    vids = set(id(r) for r in val)
    train = [r for r in train if id(r) not in vids]
    write(outdir + "/train.jsonl", train)
    write(outdir + "/val.jsonl", val)
    write(outdir + "/test_real.jsonl", test_real)
    write(outdir + "/test_mix.jsonl", test_mix)
    for name, part in (("train", train), ("val", val), ("test_real", test_real), ("test_mix", test_mix)):
        print("%-9s %5d  %s" % (name, len(part), dict(Counter((r["kind"], r["lang"]) for r in part))))
    print("eldobva:", dict(dropped))


if __name__ == "__main__":
    main()
