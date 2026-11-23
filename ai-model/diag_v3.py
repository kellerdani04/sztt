"""Diagnozis: miert esnek el a tanitomodell mintai? Hasznalat: python diag_v3.py REAL_TASKS.jsonl KIND N_TASKS K"""
import collections
import json
import re
import sys

import gen_v3 as g
import umlfmt
from gen_data import first_diagram, NL


def main():
    real_path, kind, n, k = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    import random
    rnd = random.Random(3)
    real = [json.loads(l) for l in open(real_path, encoding="utf-8") if l.strip()]
    pool = [t["text"] for t in real if t["kind"] == kind and not g.is_test_task(t["text"])]
    tok = g.AutoTokenizer.from_pretrained(g.TEACHER)
    llm = g.make_llm(5)
    from gen_data import DOMAINS
    jobs = [{"kind": kind, "lang": "hu", "domain": rnd.choice(DOMAINS), "words": rnd.choice([150, 190, 230]), "ex": rnd.sample(pool, 2)} for _ in range(n)]
    outs = g.gen(llm, tok, [g.task_prompt(kind, j["domain"], "hu", j["words"], j["ex"]) for j in jobs], 600, 0.85)
    tasks = []
    bad = collections.Counter()
    for j, o in zip(jobs, outs):
        text, tr = o[0]
        text = re.sub(r"^\s*(FELADAT|TASK|Feladat)\s*:?\s*", "", text.strip())
        text = re.sub(r"\s+", " ", text)
        if tr or not (350 <= len(text) <= 2200) or "```" in text or "@" in text:
            bad["task:%s" % ("trunc" if tr else len(text))] += 1
            continue
        j["text"] = text
        tasks.append(j)
    print("feladat ok:", len(tasks), "/", n, dict(bad), flush=True)
    touts = g.gen(llm, tok, [g.target_prompt(kind, j["text"], "hu") for j in tasks], 1500, 0.6, n=k)
    why = collections.Counter()
    ex = collections.defaultdict(list)
    for j, o in zip(tasks, touts):
        for s, tr in o:
            descj = j["text"]
            if tr:
                why["truncated"] += 1
                continue
            s = re.sub(NL + r"\s*" + NL, NL, s)
            s = g.repair(kind, first_diagram(s).strip() + NL, descj)
            try:
                d = umlfmt.parse(s)
            except umlfmt.FormatError as e:
                key = "parse:" + str(e)[:70]
                why[key] += 1
                ex[key].append(s)
                continue
            if d["type"] != kind:
                why["type"] += 1
                continue
            if not umlfmt.deep_ok(d):
                r = umlfmt.activity_why(d) if kind == "activity" else "?"
                why["deep:" + str(r)] += 1
                ex["deep:" + str(r)].append(s)
                continue
            why["ok"] += 1
    for k_, v in why.most_common():
        print("%4d %s" % (v, k_))
    for k_, lst in list(ex.items())[:4]:
        print("=====", k_)
        print(lst[0][:900])


if __name__ == "__main__":
    main()
