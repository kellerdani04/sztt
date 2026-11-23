"""Tanitoadat-generalas vLLM-mel (gyors: CUDA-grafok, folyamatos batchelés, tobb GPU).

Ugyanaz a logika, mint a gen_data.py-ban (szerkezet -> leiras, ellenorzessel), csak a motor mas.
Hasznalat: python gen_data_vllm.py OUT.jsonl N [seed]
Kornyezeti valtozok: TEACHER, TP (tensor parallel, alap 2), MEMUTIL (alap 0.80), CHUNK (alap 384)
"""
import json
import os
import random
import re
import sys
import time

from vllm import LLM, SamplingParams
from transformers import AutoTokenizer

import umlfmt
from gen_data import (DOMAINS, STYLES, structure_prompt, description_prompt, check_pair,
                      first_diagram, clean_model_text, NL)

TEACHER = os.environ.get("TEACHER", "Qwen/Qwen3.5-9B")
TP = int(os.environ.get("TP", "2"))
MEMUTIL = float(os.environ.get("MEMUTIL", "0.80"))
CHUNK = int(os.environ.get("CHUNK", "384"))
KINDS = os.environ.get("KINDS", "class,usecase,state,sequence,activity").split(",")
WEIGHTS = [float(x) for x in os.environ.get("WEIGHTS", "0.2,0.15,0.15,0.25,0.25").split(",")]
HU_SHARE = float(os.environ.get("HU_SHARE", "0.6"))


def render(tok, p):
    msgs = [{"role": "user", "content": p}]
    try:
        return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False)
    except TypeError:
        return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)


def gen(llm, tok, prompts, max_tokens, temperature=0.8):
    outs = llm.generate([render(tok, p) for p in prompts],
                        SamplingParams(temperature=temperature, top_p=0.95, max_tokens=max_tokens),
                        use_tqdm=False)
    res = []
    for o in outs:
        c = o.outputs[0]
        res.append((clean_model_text(c.text), c.finish_reason == "length"))
    return res


def main():
    out_path, n = sys.argv[1], int(sys.argv[2])
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    rnd = random.Random(seed)
    tok = AutoTokenizer.from_pretrained(TEACHER)
    llm = LLM(model=TEACHER, tensor_parallel_size=TP, dtype="bfloat16", gpu_memory_utilization=MEMUTIL,
              max_model_len=2048, limit_mm_per_prompt={"image": 0, "video": 0}, seed=seed)
    done, stats, t0 = 0, {"struct_bad": 0, "desc_bad": 0, "ok": 0}, time.time()
    with open(out_path, "a", encoding="utf-8") as f:
        while done < n:
            jobs = []
            for _ in range(CHUNK):
                kind = rnd.choices(KINDS, WEIGHTS)[0]
                jobs.append({"domain": rnd.choice(DOMAINS), "lang": rnd.choices(["hu", "en"], [HU_SHARE, 1 - HU_SHARE])[0], "kind": kind,
                             "size": rnd.choices(["small", "medium", "large"], [0.4, 0.45, 0.15])[0],
                             "style": rnd.choice(list(STYLES))})
            structs = gen(llm, tok, [structure_prompt(j["domain"], j["lang"], j["kind"], j["size"])
                                     for j in jobs], 480)
            good = []
            for j, (s, tr) in zip(jobs, structs):
                if tr:
                    s = NL.join(s.split(NL)[:-1])
                s = re.sub(NL + r"\s*" + NL, NL, s)
                s = first_diagram(s)
                try:
                    d = umlfmt.parse(s)
                    if d["type"] != j["kind"]:
                        raise umlfmt.FormatError("tipus")
                    if not umlfmt.deep_ok(d):
                        raise umlfmt.FormatError("szerkezet")
                    j["target"] = s.strip() + NL
                    good.append(j)
                except umlfmt.FormatError:
                    stats["struct_bad"] += 1
            descs = gen(llm, tok, [description_prompt(j["target"], j["lang"], j["kind"], j["style"])
                                   for j in good], 420)
            for j, (d, _) in zip(good, descs):
                if check_pair(j["target"], d, j["lang"]):
                    j["description"] = d
                    f.write(json.dumps(j, ensure_ascii=False) + NL)
                    f.flush()
                    done += 1
                    stats["ok"] += 1
                else:
                    stats["desc_bad"] += 1
            print("ok=%d struct_bad=%d desc_bad=%d  %.0fs" % (stats["ok"], stats["struct_bad"],
                                                              stats["desc_bad"], time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
