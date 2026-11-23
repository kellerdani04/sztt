"""Ertekeles: modell (+ opcionalis LoRA) a teszthalmazon.

Hasznalat: python evaluate.py TEST.jsonl OUT_PREDICTIONS.jsonl [ADAPTER_DIR]
Kornyezeti valtozok: BASE, QUANT (0/1), BATCH
"""
import json
import os
import sys
from collections import defaultdict

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

import prompt as P
import umlfmt

BASE = os.environ.get("BASE", "Qwen/Qwen3.5-4B")
QUANT = os.environ.get("QUANT", "0") == "1"
BATCH = int(os.environ.get("BATCH", "8"))


def main():
    test_path, out_path = sys.argv[1], sys.argv[2]
    adapter = sys.argv[3] if len(sys.argv) > 3 else None
    rows = [json.loads(l) for l in open(test_path, encoding="utf-8") if l.strip()]
    tok = AutoTokenizer.from_pretrained(BASE)
    tok.padding_side = "left"
    kw = {}
    if QUANT:
        kw["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                                       bnb_4bit_compute_dtype=torch.bfloat16)
    model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.bfloat16, device_map={"": 0}, **kw)
    if adapter:
        from peft import PeftModel
        model = PeftModel.from_pretrained(model, adapter)
    model.eval()

    preds = []
    for i in range(0, len(rows), BATCH):
        chunk = rows[i:i + BATCH]
        texts = [P.render_prompt(tok, r["description"], None) for r in chunk]
        enc = tok(texts, return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
        with torch.no_grad():
            out = model.generate(**enc, max_new_tokens=1400, do_sample=False,
                                 pad_token_id=tok.pad_token_id or tok.eos_token_id)
        for j, r in enumerate(chunk):
            gen = out[j][enc["input_ids"].shape[1]:]
            text = tok.decode(gen, skip_special_tokens=True).strip()
            preds.append(text)
        print("%d/%d" % (min(i + BATCH, len(rows)), len(rows)), flush=True)

    agg = defaultdict(list)
    with open(out_path, "w", encoding="utf-8") as f:
        for r, p in zip(rows, preds):
            try:
                s = umlfmt.score(p, r["target"])
                kind = umlfmt.parse(r["target"])["type"]
            except umlfmt.FormatError:
                print("hibas cel kihagyva:", r["target"][:60].replace(chr(10), " | "), flush=True)
                continue
            lang = r.get("lang", "?")
            for key in ("all", "type:" + kind, "lang:" + lang):
                agg[key].append(s)
            f.write(json.dumps({"description": r["description"], "target": r["target"], "pred": p,
                                "lang": lang, "kind": kind, **s}, ensure_ascii=False) + "\n")
    print("\n%-14s %5s %7s %7s %9s %9s" % ("csoport", "n", "valid", "tipus", "F1", "F1(ekezet-nelkul)"))
    for key in sorted(agg):
        L = agg[key]
        n = len(L)
        print("%-14s %5d %6.0f%% %6.0f%% %9.3f %9.3f" % (
            key, n, 100 * sum(x["valid"] for x in L) / n, 100 * sum(x["type_ok"] for x in L) / n,
            sum(x["f1"] for x in L) / n, sum(x["f1_fold"] for x in L) / n))


if __name__ == "__main__":
    main()
