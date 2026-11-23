"""Szetvalaszto meres: mennyit szamit a CPU (kernelinditas, vezerles) es mennyit a ket kartya kozti PCIe-szinkron.
Hasznalat: python bench_tp.py MODEL TP EAGER(0/1) [N] [TOK]   -> egy JSON sor a kimeneten
"""
import json
import sys
import time

from vllm import LLM, SamplingParams

def main():
    model, tp, eager = sys.argv[1], int(sys.argv[2]), sys.argv[3] == "1"
    n = int(sys.argv[4]) if len(sys.argv) > 4 else 192
    tok = int(sys.argv[5]) if len(sys.argv) > 5 else 256
    mns = int(sys.argv[6]) if len(sys.argv) > 6 else None
    text = ("A rendszer egy kuzemi szoftvertechnologiai feladat leirasa, amelyben tobb osztaly es kapcsolat szerepel. " * 12)
    llm = LLM(model=model, tensor_parallel_size=tp, dtype="bfloat16", gpu_memory_utilization=0.92, max_model_len=7168, quantization="fp8", max_num_seqs=int(__import__("os").environ.get("MNS","64")),
              enforce_eager=eager, limit_mm_per_prompt={"image": 0, "video": 0}, seed=1)
    sp = SamplingParams(temperature=0.0, max_tokens=tok, min_tokens=tok, ignore_eos=True)
    prompts = [text + " Peldaszam: %d." % i for i in range(n)]
    llm.generate(prompts[:8], SamplingParams(temperature=0.0, max_tokens=16, ignore_eos=True), use_tqdm=False)  # bemelegites
    t = time.time()
    outs = llm.generate(prompts, sp, use_tqdm=False)
    dt = time.time() - t
    gen = sum(len(o.outputs[0].token_ids) for o in outs)
    print("BENCH " + json.dumps({"model": model, "tp": tp, "eager": eager, "max_num_seqs": mns, "n": n, "tok_s": round(gen / dt, 1), "sec": round(dt, 1)}))


if __name__ == "__main__":
    main()
