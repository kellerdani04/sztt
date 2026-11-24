"""QLoRA finomhangolas (Qwen3.5-4B) a leiras -> UML-szoveg feladatra.

Hasznalat (2 GPU, 2 folyamat): torchrun --nproc_per_node=2 train_lora.py TRAIN.jsonl VAL.jsonl OUTDIR
Kornyezeti valtozok: BASE (alap: Qwen/Qwen3.5-4B), EPOCHS, LR, MAXLEN, QUANT (1=4 bit, alap), GPU
"""
import json
import os
import random
import sys

import torch
from peft import LoraConfig, PeftModel, get_peft_model, prepare_model_for_kbit_training
from transformers import (AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, Trainer,
                          TrainingArguments)

import prompt as P

BASE = os.environ.get("BASE", "Qwen/Qwen3.5-4B")
EPOCHS = float(os.environ.get("EPOCHS", "2"))
LR = float(os.environ.get("LR", "2e-4"))
MAXLEN = int(os.environ.get("MAXLEN", "1100"))
QUANT = os.environ.get("QUANT", "0") == "1"
BS = int(os.environ.get("BS", "2"))
GA = int(os.environ.get("GA", "4"))
RANK = int(os.environ.get("LOCAL_RANK", "0"))
MAXSTEPS = int(os.environ.get("MAXSTEPS", "-1"))
INIT_ADAPTER = os.environ.get("INIT_ADAPTER")


def read(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]


class DS(torch.utils.data.Dataset):
    def __init__(self, rows, tok):
        self.items = []
        rnd = random.Random(7)
        skipped = 0
        for r in rows:
            kind = r.get("kind") if rnd.random() < 0.25 else None  # a peldak negyedeben tipus-tipp
            prompt = P.render_prompt(tok, r["description"], kind)
            p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
            t_ids = tok(r["target"].strip() + "<|im_end|>", add_special_tokens=False)["input_ids"]
            if len(p_ids) + len(t_ids) > MAXLEN:
                skipped += 1
                continue
            self.items.append({"input_ids": p_ids + t_ids, "labels": [-100] * len(p_ids) + t_ids})
        print("peldak: %d (kihagyva tul hosszu: %d)" % (len(self.items), skipped), flush=True)

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        return self.items[i]


def collate(batch, pad):
    m = max(len(b["input_ids"]) for b in batch)
    ids = torch.full((len(batch), m), pad, dtype=torch.long)
    lab = torch.full((len(batch), m), -100, dtype=torch.long)
    att = torch.zeros((len(batch), m), dtype=torch.long)
    for i, b in enumerate(batch):
        n = len(b["input_ids"])
        ids[i, :n] = torch.tensor(b["input_ids"])
        lab[i, :n] = torch.tensor(b["labels"])
        att[i, :n] = 1
    return {"input_ids": ids, "labels": lab, "attention_mask": att}


def main():
    train_path, val_path, outdir = sys.argv[1:4]
    tok = AutoTokenizer.from_pretrained(BASE)
    pad = tok.pad_token_id if tok.pad_token_id is not None else tok.eos_token_id
    kw = {}
    if QUANT:
        kw["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                                       bnb_4bit_use_double_quant=True,
                                                       bnb_4bit_compute_dtype=torch.bfloat16)
    model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.bfloat16, device_map={"": RANK}, **kw)
    model.config.use_cache = False
    if QUANT:
        model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True,
                                                gradient_checkpointing_kwargs={"use_reentrant": False})
    else:
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        model.enable_input_require_grads()
    cfg = LoraConfig(r=32, lora_alpha=64, lora_dropout=0.05, target_modules="all-linear",
                     exclude_modules=r".*visual.*", task_type="CAUSAL_LM")
    if INIT_ADAPTER:
        model = PeftModel.from_pretrained(model, INIT_ADAPTER, is_trainable=True)
    else:
        model = get_peft_model(model, cfg)
    model.print_trainable_parameters()

    train, val = DS(read(train_path), tok), DS(read(val_path), tok)
    args = TrainingArguments(
        output_dir=outdir, num_train_epochs=EPOCHS, max_steps=MAXSTEPS, learning_rate=LR, lr_scheduler_type="cosine",
        warmup_steps=0.03, per_device_train_batch_size=BS, per_device_eval_batch_size=BS,
        gradient_accumulation_steps=GA, ddp_find_unused_parameters=False, bf16=True, logging_steps=10, eval_strategy="steps", eval_steps=100,
        save_strategy="steps", save_steps=100, save_total_limit=3, report_to="none",
        load_best_model_at_end=True, metric_for_best_model="eval_loss", greater_is_better=False,
        gradient_checkpointing=False, remove_unused_columns=False, dataloader_num_workers=0,
        optim="adamw_torch")
    Trainer(model=model, args=args, train_dataset=train, eval_dataset=val,
            data_collator=lambda b: collate(b, pad)).train()
    if RANK == 0:
        model.save_pretrained(os.path.join(outdir, "final"))
        tok.save_pretrained(os.path.join(outdir, "final"))
    print("TRAINING DONE", flush=True)


if __name__ == "__main__":
    main()
