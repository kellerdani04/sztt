"""Tanitoadat-generalas nyilt tanitomodellel (Apache 2.0): szerkezet -> leiras.

1. fazis: a tanitomodell UML-szerkezetet ir (a celformatumban) egy adott domainre/nyelvre/tipusra.
2. fazis: ugyanaz a modell termeszetes leirast ir a szerkezethez (kulonbozo stilusokban).
Szures: a formatum ervenyes, a leiras minden elemet megemlit, nincs benne formatum-szintaxis / idegen irasrendszer.

Hasznalat: python gen_data.py OUT.jsonl N [seed]
"""
import json
import os
import random
import re
import sys
import time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

import umlfmt

TEACHER = os.environ.get("TEACHER", "Qwen/Qwen3.5-9B")
BATCH = int(os.environ.get("BATCH", "16"))

DOMAINS = """library;web shop;hospital;primary school;university;bank;hotel;airline;restaurant;gym;car rental;cinema;
pharmacy;post office;parcel delivery;taxi service;train ticketing;bus network;parking garage;supermarket;bakery;pizzeria;
coffee shop;bookstore;toy store;clothing store;electronics store;real estate agency;insurance company;law firm;
dental clinic;veterinary clinic;zoo;museum;theatre;concert hall;football club;swimming pool;ski resort;campsite;
travel agency;conference organizer;online course platform;student dormitory;exam management;job portal;
recruitment agency;payroll system;warehouse;factory production line;farm management;greenhouse;vineyard;brewery;
power plant monitoring;smart home;traffic lights;elevator control;vending machine;ATM;ticket vending machine;
mobile game;social network;chat application;photo sharing app;music streaming;video streaming;podcast app;
news portal;blog platform;online auction;crowdfunding site;food delivery;car repair shop;bike sharing;car wash;
hair salon;fitness tracker;recipe app;weather station;library of tools;city council services;tax office;
fire brigade;emergency call center;blood donation;charity organization;church parish;wedding planner;
laundry service;cleaning company;moving company;printing shop;photo studio;language school;driving school""".replace("\n", "").split(";")
DOMAINS = [d.strip() for d in DOMAINS if d.strip()]

STYLES = {
    "student": "a short paragraph written by a student for a course assignment",
    "formal": "a formal requirements specification paragraph",
    "bullets": "a bullet list of requirements (use '-' bullets, one fact per bullet)",
    "informal": "an informal explanation as if talking to a colleague",
    "story": "short user-story style sentences",
}

FORMAT_SPEC = """Output format (UML as compact text). First line is the type.
@class
ClassName
  attribute: Type
  +operation(): Type
Child -> Parent
A - B : role

@usecase
actor: Name
usecase: Name
Actor - UseCase

@state
state: Name
[*] -> First : trigger
A -> B : trigger
Last -> [*]

@sequence
participant: Name
A -> B : message

@activity
action: Name
decision: Name
fork: Name
join: Name
[*] -> First
A -> B : condition
Last -> [*]

Names are identifiers: no spaces, CamelCase for classes, use cases, states, actors, participants and activity nodes, lowerCamelCase for attributes, operations and message texts."""

EXAMPLES = {
    "class": """@class
Book
  title: String
  isbn: String
Member
  name: String
  +borrow(): void
Novel
Novel -> Book
Member - Book : borrows""",
    "usecase": """@usecase
actor: Customer
actor: Admin
usecase: SearchProducts
usecase: AddProduct
Customer - SearchProducts
Admin - AddProduct""",
    "sequence": """@sequence
participant: Customer
participant: WebShop
participant: PaymentService
Customer -> WebShop : placeOrder
WebShop -> PaymentService : charge
PaymentService -> WebShop : paymentOk
WebShop -> Customer : sendConfirmation""",
    "activity": """@activity
action: ReceiveOrder
decision: InStock
action: ShipOrder
action: NotifyCustomer
[*] -> ReceiveOrder
ReceiveOrder -> InStock
InStock -> ShipOrder : yes
InStock -> NotifyCustomer : no
ShipOrder -> [*]
NotifyCustomer -> [*]""",
    "state": """@state
state: Idle
state: Running
[*] -> Idle
Idle -> Running : start
Running -> Idle : stop
Running -> [*] : shutdown""",
}

LANG_NAME = {"en": "English", "hu": "Hungarian"}
HU_NOTE = (" Use proper Hungarian words with correct accents (á é í ó ö ő ú ü ű) in all identifiers, "
           "for example Könyvtár, Olvasó, Kölcsönzés, Állapot. Do not use English words.")


def structure_prompt(domain, lang, kind, size):
    n = {"small": "2 to 3", "medium": "4 to 5", "large": "6 to 8"}[size]
    what = {"class": "classes (with 1 to 3 attributes each, sometimes an operation) and relations between them",
            "usecase": "actors and use cases and which actor can do which use case",
            "state": "states and the transitions between them with short trigger texts",
            "sequence": "participants (people or system parts) and the messages they send each other in time order (include at least one reply)",
            "activity": "a workflow: actions in order, at least one decision with labelled branches (yes/no or conditions), and optionally parallel actions between a fork and a join"}[kind]
    return ("%s\n\nExample of the format for @%s:\n%s\n\n"
            "Task: invent a UML %s model for the domain \"%s\". Use about %s main elements: %s. "
            "Write the identifiers in %s.%s Output ONLY the model in the format above: no blank lines, no comments, nothing else."
            % (FORMAT_SPEC, kind, EXAMPLES[kind], kind, domain, n, what, LANG_NAME[lang],
               HU_NOTE if lang == "hu" else ""))


def description_prompt(target, lang, kind, style):
    topic = {"class": "the data model (which things exist, what properties they have, how they are related)",
             "usecase": "who uses the system and what each person can do",
             "state": "the life cycle: the states and what makes the system change from one state to another",
             "sequence": "the interaction: who talks to whom and the exact ORDER of the messages (use words such as first, then, after that, finally)",
             "activity": "the workflow: the steps in order, every decision with what happens in each branch, steps that run in parallel (if any), where it starts and where it ends"}[kind]
    return ("Here is a UML model in a compact text format:\n\n%s\n\n"
            "Write, in %s, %s describing %s. Mention EVERY element of the model and every relation, "
            "using ordinary words: NEVER write the identifiers in CamelCase or with underscores (turn "
            "'startLine' into 'start line' or a natural phrase, and use correct grammar and word endings "
            "of the language). Do not copy the format; no code, no arrows, no markdown. Write as a human "
            "would describe the system without knowing the model. Output ONLY the text."
            % (target, LANG_NAME[lang], STYLES[style], topic))


# --------------------------------------------------------------- ellenorzes

CJK = re.compile(r"[\u3000-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff]")


def split_camel(name):
    return [w.lower() for w in re.findall(r"[A-ZÁÉÍÓÖŐÚÜŰ]?[a-záéíóöőúüű0-9]+|[A-ZÁÉÍÓÖŐÚÜŰ]+(?![a-záéíóöőúüű])", name)]


def mentioned(name, desc_fold):
    words = split_camel(name)
    if not words:
        return True
    key = umlfmt.strip_accents(words[0])[:4]
    return key in desc_fold


def check_pair(target, desc, lang):
    try:
        d = umlfmt.parse(target)
    except umlfmt.FormatError:
        return False
    if len(desc) < 40 or len(desc) > 1800:
        return False
    if CJK.search(desc) or CJK.search(target):
        return False
    if any(x in desc for x in ("->", "@class", "@state", "@usecase", "```", "[*]", "**")):
        return False
    if re.match(r"\s*(Sziasztok|Szia|Hello|Hi|Hey)", desc):
        return False
    if lang == "hu" and not re.search(r"[áéíóöőúüű]", desc.lower()):
        return False
    fold = umlfmt.strip_accents(desc).lower()
    names = []
    if d["type"] == "class":
        names = d["classes"] + [a for c in d["classes"] for a in d["members"][c]["attrs"]]
    elif d["type"] == "usecase":
        names = d["actors"] + d["cases"]
    elif d["type"] == "sequence":
        names = d["parts"] + [m[2].replace(" ", "") for m in d["msgs"] if m[2]]
        names = [n for n in names if n]
    elif d["type"] == "activity":
        names = d["nodes"]
    else:
        names = d["states"]
    hit = sum(1 for n in names if mentioned(n, fold))
    return hit >= max(1, int(0.9 * len(names) + 0.5))


NL = chr(10)


def first_diagram(text):
    """Megismetelt fejlecek torlese, es a masodik (mas tipusu) diagram levagasa."""
    lines = [l for l in text.split(NL)]
    if not lines or not lines[0].strip().startswith("@"):
        return text
    head = lines[0].strip().lower()
    out = [lines[0].strip()]
    for l in lines[1:]:
        t = l.strip()
        if t.startswith("@"):
            if t.lower() == head:
                continue
            break
        out.append(l)
    return NL.join(out)


def clean_model_text(t):
    t = re.sub(r"<think>.*?</think>", "", t, flags=re.S).strip()
    t = re.sub(r"^```[a-z]*\n|\n```$", "", t).strip()
    return t


# ------------------------------------------------------------------- modell

def load():
    tok = AutoTokenizer.from_pretrained(TEACHER)
    tok.padding_side = "left"
    q = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                           bnb_4bit_compute_dtype=torch.bfloat16)
    model = AutoModelForCausalLM.from_pretrained(TEACHER, quantization_config=q, device_map={"": 0},
                                                 torch_dtype=torch.bfloat16)
    model.eval()
    return tok, model


def chat_batch(tok, model, prompts, max_new, temperature=0.8):
    texts = []
    for p in prompts:
        msgs = [{"role": "user", "content": p}]
        try:
            texts.append(tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True,
                                                 enable_thinking=False))
        except TypeError:
            texts.append(tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True))
    enc = tok(texts, return_tensors="pt", padding=True).to(model.device)
    with torch.no_grad():
        out = model.generate(**enc, max_new_tokens=max_new, do_sample=True, temperature=temperature,
                             top_p=0.95, pad_token_id=tok.pad_token_id or tok.eos_token_id)
    res, trunc = [], []
    eos = {tok.eos_token_id, tok.pad_token_id}
    for i in range(len(prompts)):
        gen = out[i][enc["input_ids"].shape[1]:]
        ntok = int(sum(1 for t in gen.tolist() if t not in eos))
        trunc.append(ntok >= max_new - 1)
        res.append(clean_model_text(tok.decode(gen, skip_special_tokens=True)))
    return res, trunc


def main():
    out_path, n = sys.argv[1], int(sys.argv[2])
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    # kozos szerveren: ne vegyuk el a teljes kartyat mas szolgaltatasoktol
    torch.cuda.set_per_process_memory_fraction(float(os.environ.get("MEMFRAC", "0.72")))
    rnd = random.Random(seed)
    tok, model = load()
    done = 0
    stats = {"struct_bad": 0, "desc_bad": 0, "ok": 0}
    t0 = time.time()
    with open(out_path, "a", encoding="utf-8") as f:
        while done < n:
            jobs = []
            for _ in range(BATCH):
                kind = rnd.choices(["class", "usecase", "state"], [0.5, 0.25, 0.25])[0]
                jobs.append({"domain": rnd.choice(DOMAINS), "lang": rnd.choice(["hu", "en"]),
                             "kind": kind, "size": rnd.choices(["small", "medium", "large"], [0.4, 0.45, 0.15])[0],
                             "style": rnd.choice(list(STYLES))})
            structs, trunc = chat_batch(tok, model, [structure_prompt(j["domain"], j["lang"], j["kind"], j["size"])
                                                     for j in jobs], 480)
            good = []
            for j, s, tr in zip(jobs, structs, trunc):
                if tr:  # csonka kimenet: az utolso (felbehagyott) sort eldobjuk
                    s = NL.join(s.split(NL)[:-1])
                s = re.sub(NL + r"\s*" + NL, NL, s)  # ures sorok ki
                s = first_diagram(s)
                try:
                    d = umlfmt.parse(s)
                    if d["type"] != j["kind"]:
                        raise umlfmt.FormatError("tipus")
                    j["target"] = s.strip() + "\n"
                    good.append(j)
                except umlfmt.FormatError as e:
                    stats["struct_bad"] += 1
                    with open(out_path + ".fail", "a", encoding="utf-8") as ff:
                        ff.write(json.dumps({"why": str(e), "kind": j["kind"], "lang": j["lang"],
                                             "text": s[:400]}, ensure_ascii=False) + "\n")
            if not good:
                continue
            descs, _ = chat_batch(tok, model, [description_prompt(j["target"], j["lang"], j["kind"], j["style"])
                                               for j in good], 420)
            for j, d in zip(good, descs):
                if check_pair(j["target"], d, j["lang"]):
                    j["description"] = d
                    f.write(json.dumps(j, ensure_ascii=False) + "\n")
                    f.flush()
                    done += 1
                    stats["ok"] += 1
                else:
                    stats["desc_bad"] += 1
            print("ok=%d struct_bad=%d desc_bad=%d  %.0fs" % (stats["ok"], stats["struct_bad"],
                                                              stats["desc_bad"], time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
