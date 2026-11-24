"""v5 adatkeszlet: hosszu feladatkiiras-reszletek (gen_long.py) + a v4 adatkeszlet egy resze (felejtes ellen).

Hasznalat: python build_dataset_v5.py OUTDIR RAW_LONG_A.jsonl RAW_LONG_B.jsonl DS4_DIR
Kimenet: train.jsonl, val.jsonl, test_long.jsonl (a tesztteruletek hosszu reszletei), test_mix.jsonl (a v4 tesztje)
"""
import hashlib
import json
import os
import random
import sys
from collections import Counter

INTRO = ["Készítsen osztálydiagramot az alábbi specifikáció alapján!",
         "Készítsen osztálydiagramot az alábbi szöveges leírás alapján! Törekedjen rá, hogy a modell minél kifejezőbb legyen!"]


def read(path):
    return [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]


def write(path, rows):
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def is_test_domain(d):
    return int(hashlib.md5(d.encode("utf-8")).hexdigest(), 16) % 8 == 0


def main():
    outdir, raw_a, raw_b, ds4 = sys.argv[1:5]
    extra = sys.argv[5:]
    os.makedirs(outdir, exist_ok=True)
    rnd = random.Random(21)
    new = read(raw_a) + read(raw_b)
    for x in extra:
        new += read(x)
    train_new, test_long, seen = [], [], set()
    for r in new:
        key = (r["description"][:120], r["target"][:80])
        if key in seen:
            continue
        seen.add(key)
        (test_long if is_test_domain(r["domain"]) else train_new).append(r)
    # az ures celok (technikai reszek) aranya legfeljebb ~12%
    EMPTY = ("@class", "@usecase")
    empty = [r for r in train_new if r["target"].strip() in EMPTY]
    rnd.shuffle(empty)
    full = []
    for kind, cap in (("class", 2600), ("usecase", 1100)):
        part = [r for r in train_new if r["kind"] == kind and r["target"].strip() not in EMPTY]
        rnd.shuffle(part)
        full += part[:cap]
    train_new = full + empty[: max(60, int(0.14 * len(full)))]
    for r in train_new:
        if rnd.random() < 0.5 and len(r["description"]) > 300:
            r["description"] = rnd.choice(INTRO) + " " + r["description"]

    old = read(ds4 + "/train.jsonl")
    rnd.shuffle(old)
    quota = {"class": 700, "usecase": 350, "activity": 350, "state": 350, "sequence": 350}
    cnt, replay = Counter(), []
    for r in old:
        if r.get("real"):
            replay.append(r)
            continue
        if cnt[r["kind"]] < quota.get(r["kind"], 0):
            cnt[r["kind"]] += 1
            replay.append(r)
    train = train_new + replay
    rnd.shuffle(train)
    old_val = read(ds4 + "/val.jsonl")[:150]
    new_val = [r for r in train if r.get("long")][:150]
    ids = set(id(r) for r in new_val)
    train = [r for r in train if id(r) not in ids]
    val = old_val + new_val
    write(outdir + "/train.jsonl", train)
    write(outdir + "/val.jsonl", val)
    write(outdir + "/test_long.jsonl", test_long)
    write(outdir + "/test_mix.jsonl", read(ds4 + "/test_mix.jsonl"))
    write(outdir + "/test_real.jsonl", read(ds4 + "/test_real.jsonl"))
    print("train %d (uj hosszu: %d, ures cel: %d, ismetles: %d)  val %d  test_long %d" % (len(train), len(train_new), len([r for r in train_new if r['target'].strip() in EMPTY]), len(replay), len(val), len(test_long)))
    print("ismetles fajtak:", dict(Counter(r["kind"] for r in replay)))


if __name__ == "__main__":
    main()
