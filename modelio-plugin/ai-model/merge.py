"""LoRA -> alapmodell egyesites. Hasznalat: python merge.py RUN_DIR   (pl. runs/v2)"""
import sys
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

run = sys.argv[1]
base = "Qwen/Qwen3.5-4B"
m = AutoModelForCausalLM.from_pretrained(base, torch_dtype=torch.bfloat16, device_map={"": 0})
m = PeftModel.from_pretrained(m, run + "/final").merge_and_unload()
m.save_pretrained(run + "/merged", safe_serialization=True)
AutoTokenizer.from_pretrained(base).save_pretrained(run + "/merged")
print("MERGED")
