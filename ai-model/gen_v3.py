"""v3 tanitoadat: a kurzus valodi UML-feladatai alapjan (stilus + bonyolultsag) uj, hosszu feladatok es konszenzusos celok.

1. fazis: a tanitomodell (nyilt, Qwen3.5-9B) a valodi feladatokbol vett 2 mintaval UJ feladatleirast ir egy domainrol.
2. fazis: K mintat ker a celformatumban (few-shot + szabalyok), a parse/szerkezeti szuro utan a "medoid" (a tobbivel
   legjobban egyezo) mintat tartja meg; ha az egyezes alacsony, eldobja (konszenzus-szuro = minosegbiztositas).
A valodi feladatokat is feldolgozza (K=5): ezek kerulnek a tanitashoz (a tesztre kijeloltek NEM, azok sztt/real_test.jsonl).

Hasznalat: python gen_v3.py REAL_TASKS.jsonl OUT.jsonl N [seed]
Kornyezeti valtozok: TEACHER, TP, MEMUTIL, CHUNK, K
"""
import hashlib
import json
import os
import random
import re
import sys
import time

from vllm import LLM, SamplingParams
from transformers import AutoTokenizer

import umlfmt
from gen_data import DOMAINS, clean_model_text, first_diagram, NL

TEACHER = os.environ.get("TEACHER", "Qwen/Qwen3.5-9B")
TP = int(os.environ.get("TP", "2"))
MEMUTIL = float(os.environ.get("MEMUTIL", "0.82"))
CHUNK = int(os.environ.get("CHUNK", "192"))
K = int(os.environ.get("K", "2"))
KINDW = [float(x) for x in os.environ.get("KINDW", "0.62,0.18,0.20").split(",")]

KIND_HU = {"class": "osztálydiagram", "usecase": "use case diagram", "activity": "aktivitásdiagram"}
HINTS_HU = {
    "class": ("A szöveg említsen: általánosítást/öröklést (néhány fajta valamiből), olyan képességet, amit csak egyes osztályok "
              "támogatnak (interfész), felsorolt típust (\"lehet A, B vagy C\"), részt-egész kapcsolatot (az egész nélkül a rész nem létezik), "
              "multiplicitásokat (legalább/legfeljebb, pontosan), néhány műveletet, és azt, hogy mi nem érhető el kívülről (privát)."),
    "usecase": ("A szöveg említsen: szereplőket (actor), köztük olyat, aki egy másik szereplő minden tevékenységére képes (általánosítás), "
                "fő tevékenységeket, olyat, ami mindig része egy másiknak (include), és olyat, ami csak néha történik meg (extend), "
                "valamint olyan tevékenységet, ami nem része a rendszernek."),
    "activity": ("A szöveg írjon le egy folyamatot: sorrendben végrehajtott lépéseket, döntéseket feltételekkel, párhuzamosan végzett "
                 "lépéseket, visszalépést/újrapróbálkozást és a befejezést (akár több befejezéssel)."),
}
HINTS_EN = {
    "class": ("Mention: generalization (several kinds of something), a capability supported only by some classes (interface), "
              "an enumeration of values, part-whole relations, multiplicities (at least/at most/exactly), a few operations and what is private."),
    "usecase": ("Mention: actors, one actor who can do everything another actor can (generalization), main activities, an activity that is "
                "always part of another (include) and one that only sometimes happens (extend), and something outside the system."),
    "activity": ("Describe a process: ordered steps, decisions with conditions, steps done in parallel, loops/retries and the end (maybe several ends)."),
}

SPEC = """Output format (UML as compact text). The first line is the type.

@class
ClassName
  -attribute: Type
  +operation(params): Type
abstract AbstractName
interface InterfaceName
  +operation(): Type
enum EnumName
  LITERAL
Child -> Parent                      (inheritance)
Class ..|> Interface                 (realization)
A ..> B                              (dependency, e.g. a class uses an enum)
A [1] - [0..*] B : role              (association, multiplicities optional)
Whole [1] *- [1..4] Part : role      (composition)
Whole o- Part                        (aggregation)

@usecase
actor: Name
usecase: Name
Actor - UseCase
UseCase ..> Other : include
UseCase ..> Other : extend
ChildActor -> ParentActor            (generalization)

@activity
action: Name
decision: Name
fork: Name
join: Name
[*] -> First
A -> B : condition
Last -> [*]

Names are identifiers: no spaces, CamelCase (types, use cases, actions), lowerCamelCase for attributes and operations; keep the accents of the task language."""

RULES = {
    "class": """Rules: every thing in the system is a class. 'X is a kind of Y' / several kinds of Y -> inheritance. A capability that only some classes support -> interface + '..|>' realizations. A fixed set of allowed values -> enum with literals (and '..>' dependency from the user class). A part that cannot exist without the whole -> composition '*-' (otherwise association or aggregation). Use multiplicities from phrases like 'at least 1, at most 4' -> [1..4]. Mentioned behaviours become operations (+name(): Type); data that is not accessible from outside gets a '-' attribute. Use 'abstract' for classes whose behaviour differs per subclass. Do not invent classes that the task does not need. Keep it compact: at most 12 classes and at most 3 attributes and 3 operations per class. Every class that is used in a relation must be declared on its own line first. Never write the word 'class' or 'extends': a class is just its name on its own line; inheritance is 'Child -> Parent'.""",
    "usecase": """Rules: every kind of user is an actor; 'X can do everything Y can' -> 'X -> Y' generalization between actors. Each activity of the system is a use case. An activity that is always part of another -> '..> : include'. An activity that happens only sometimes/conditionally -> '..> : extend'. Link actors to the use cases they take part in with 'Actor - UseCase'. Leave out things that are explicitly outside the system.""",
    "activity": """Rules: one action per step in order; a decision node for every condition, with labelled outgoing flows (every outgoing flow of a decision has a label); parallel steps go between a fork and a join (fork has 1 incoming and at least 2 outgoing flows, join the opposite); loops/retries are flows back to an earlier node; every path ends in '-> [*]'; exactly one start '[*] -> First'. Declare every node (action:/decision:/fork:/join:) before using it in a flow; there are no actors or use cases in an activity diagram.""",
}

SHOT_CLASS = (
    "Egy közösségi kerékpárkölcsönző járművei közül biciklik és elektromos biciklik vannak; minden járműnek van azonosítója, és "
    "kölcsönözhetőnek kell lennie. Csak az elektromos biciklit lehet feltölteni. Egy jármű állapota szabad, kölcsönzött vagy szervizben "
    "lehet. Az állomásnak neve van (kívülről nem módosítható), és 5-20 dokkot tartalmaz, a dokkok az állomás nélkül nem léteznek. "
    "Egy dokkban legfeljebb egy jármű áll. A felhasználók legfeljebb két járművet kölcsönözhetnek egyszerre.",
    """@class
abstract Jármű
  -azonosító: String
  +kölcsönözhető(): boolean
interface IFeltölthető
  +feltölt(): void
enum Állapot
  Szabad
  Kölcsönzött
  Szervizben
Bicikli
ElektromosBicikli
Állomás
  -név: String
Dokk
Felhasználó
Bicikli -> Jármű
ElektromosBicikli -> Jármű
ElektromosBicikli ..|> IFeltölthető
Jármű ..> Állapot
Állomás [1] *- [5..20] Dokk : dokkok
Dokk [1] - [0..1] Jármű : benneÁllóJármű
Felhasználó [1] - [0..2] Jármű : kölcsönzöttJárművek""")
SHOT_USECASE = (
    "A könyvtárban az olvasók könyveket kölcsönöznek. A törzsolvasó mindent tud, amit az olvasó, de előjegyezni is tud. Kölcsönzéskor mindig "
    "ellenőrzik az olvasójegyet. Ha a könyv késve érkezik vissza, késedelmi díjat kell fizetni, de ez nem minden visszavételnél fordul elő. "
    "A könyvtáros a kölcsönzésben és a visszavételben vesz részt. A könyvtár takarítása nem része a rendszernek.",
    """@usecase
actor: Olvasó
actor: Törzsolvasó
actor: Könyvtáros
usecase: Kölcsönzés
usecase: Olvasójegy ellenőrzése
usecase: Visszavétel
usecase: Késedelmi díj fizetése
usecase: Előjegyzés
Törzsolvasó -> Olvasó
Olvasó - Kölcsönzés
Törzsolvasó - Előjegyzés
Könyvtáros - Kölcsönzés
Könyvtáros - Visszavétel
Kölcsönzés ..> Olvasójegy ellenőrzése : include
Késedelmi díj fizetése ..> Visszavétel : extend""".replace("Olvasójegy ellenőrzése", "OlvasójegyEllenőrzése").replace("Késedelmi díj fizetése", "KésedelmiDíjFizetése"))
SHOT_ACTIVITY = (
    "A folyamat azzal indul, hogy a vásárló kiválasztja a terméket és fizet. Ezután egyszerre történik két dolog: a raktáros kikeresi a "
    "terméket, és a rendszer számlát készít. Ha mindkettő kész, ellenőrzik a csomagot. Ha hibás, a raktáros újra kikeresi a terméket "
    "(és a csomagot újra ellenőrzik), ha hibátlan, elküldik a csomagot, és a folyamat véget ér.",
    """@activity
action: TermékKiválasztás
action: Fizetés
fork: Párhuzamos
action: TermékKikeresés
action: SzámlaKészítés
join: Összefutás
action: CsomagEllenőrzés
decision: Hibás
action: Küldés
[*] -> TermékKiválasztás
TermékKiválasztás -> Fizetés
Fizetés -> Párhuzamos
Párhuzamos -> TermékKikeresés
Párhuzamos -> SzámlaKészítés
TermékKikeresés -> Összefutás
SzámlaKészítés -> Összefutás
Összefutás -> CsomagEllenőrzés
CsomagEllenőrzés -> Hibás
Hibás -> TermékKikeresés : igen
Hibás -> Küldés : nem
Küldés -> [*]""")
SHOTS = {"class": SHOT_CLASS, "usecase": SHOT_USECASE, "activity": SHOT_ACTIVITY}


def make_llm(seed):
    extra = {}
    if os.environ.get("QUANT"):
        extra["quantization"] = os.environ["QUANT"]
    if os.environ.get("MNS"):
        extra["max_num_seqs"] = int(os.environ["MNS"])
    return LLM(model=TEACHER, tensor_parallel_size=TP, dtype="bfloat16", gpu_memory_utilization=MEMUTIL,
               max_model_len=7168, limit_mm_per_prompt={"image": 0, "video": 0}, seed=seed, **extra)


def render(tok, p):
    msgs = [{"role": "user", "content": p}]
    try:
        return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False)
    except TypeError:
        return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)


def gen(llm, tok, prompts, max_tokens, temperature, n=1):
    outs = llm.generate([render(tok, p) for p in prompts],
                        SamplingParams(temperature=temperature, top_p=0.95, max_tokens=max_tokens, n=n), use_tqdm=False)
    res = []
    for o in outs:
        res.append([(clean_model_text(c.text), c.finish_reason == "length") for c in o.outputs])
    return res


def is_test_task(text):
    return int(hashlib.md5(text.encode("utf-8")).hexdigest(), 16) % 8 == 0


def task_prompt(kind, domain, lang, words, examples):
    if lang == "hu":
        ex = "\n\n".join("PÉLDA %d:\n%s" % (i + 1, e) for i, e in enumerate(examples))
        return ("Egy egyetemi Szoftvertechnológia kurzus %s feladatai közül látsz példákat.\n\n%s\n\n"
                "Írj egy ÚJ feladatleírást a következő témáról: \"%s\". Hasonló stílusban, tárgyilagos, szöveges specifikációként, kb. %d szóban, "
                "magyarul. %s Csak a feladat szövegét írd le, megoldás, cím vagy magyarázat nélkül."
                % (KIND_HU[kind], ex, domain, words, HINTS_HU[kind]))
    ex = "\n\n".join("EXAMPLE %d:\n%s" % (i + 1, e) for i, e in enumerate(examples))
    return ("Here are example tasks of a university software engineering course (%s).\n\n%s\n\n"
            "Write a NEW task description about: \"%s\". Same style, a plain textual specification of about %d words, in English. %s "
            "Output only the task text, without solution, title or explanation." % (kind, ex, domain, words, HINTS_EN[kind]))


def spec_for(kind):
    """Csak a megfelelo tipus formatumleirasa (a tobbi tipus osszezavarja a modellt)."""
    parts = SPEC.split("\n\n@")
    return parts[0] + "\n\n@" + [p for p in parts[1:] if p.startswith(kind)][0]


def target_prompt(kind, text, lang):
    shot = SHOTS[kind]
    return ("%s\n\n%s\n\nExample task:\n%s\n\nExample answer:\n%s\n\nNow the real task (%s). Output ONLY the model in the format above, "
            "no explanations, no markdown.\n\nTask:\n%s"
            % (spec_for(kind), RULES[kind], shot[0], shot[1], "Hungarian" if lang == "hu" else "English", text))


def f1(a, b):
    if not a or not b:
        return 0.0
    tp = len(a & b)
    if tp == 0:
        return 0.0
    p, r = tp / len(b), tp / len(a)
    return 2 * p * r / (p + r)


def coarse(d):
    """Durva elemhalmaz: csak nevek es kapcsolatok (attributumok, muveletek, multiplicitasok nelkul)."""
    return set(e for e in umlfmt.elements(d, True) if e[0] not in ("attr", "op", "mult", "lit"))


_REL_TOK = ("->", "..|>", "..>", "*-", "o-", " - ")


def repair(kind, s, desc=None):
    """Gyakori formai hibak javitasa (class/extends kulcsszo, nem deklarali osztaly/csomopont)."""
    lines = [l.rstrip() for l in s.split(NL) if l.strip()]
    if not lines:
        return s
    out, extra, declared, used = [lines[0]], [], set(), []
    for l in lines[1:]:
        if kind == "class":
            l = re.sub(r"^(\s*)(abstract\s+)?class\s+(?=\S)", lambda mo: mo.group(1) + (mo.group(2) or ""), l)
            m = re.match(r"^(abstract\s+)?class\s+(\S+)(?:\s+extends\s+(\S+))?\s*$", l)
            if m:
                name = m.group(2)
                l = (m.group(1) or "") + name
                if m.group(3):
                    extra.append("%s -> %s" % (name, m.group(3)))
        indent = l[:1] in (" ", "	")
        t = l.strip()
        if not indent:
            if any(tok in t for tok in _REL_TOK):
                used.append(t)
            else:
                mm = re.match(r"^(?:abstract |interface |enum |action: ?|decision: ?|fork: ?|join: ?)?(\S+)$", t)
                if mm:
                    declared.add(mm.group(1))
        out.append(l)
    out.extend(extra)
    if kind == "class":
        ifaces = set(re.sub(r"^interface\s+", "", l.strip()) for l in out if l.startswith("interface "))
        fixed = []
        for l in out:
            m = re.match(r"^(\S+)\s+\.\.\|>\s+(\S+)\s*$", l)
            if m and m.group(2) not in ifaces:
                l = "%s -> %s" % (m.group(1), m.group(2))
            fixed.append(l)
        out = fixed
    names = set()
    for t in used + extra:
        if kind == "class":
            m = re.match(r"^(\S+)(?:\s*\[[^\]]*\])?\s*(?:->|\.\.\|>|\.\.>|\*-|o-|-)\s*(?:\[[^\]]*\]\s*)?(\S+)", t)
            if m:
                names.update(m.groups())
        elif kind == "activity":
            m = re.match(r"^(\S+)\s*->\s*(\S+)", t)
            if m:
                names.update(x for x in m.groups() if x != "[*]")
    miss = []
    for n in sorted(names):
        if n in declared or not n[:1].isupper():
            continue
        if kind == "class" and desc is not None and not umlfmt.strip_accents(n).lower()[:5] in umlfmt.strip_accents(desc).lower():
            continue
        miss.append(("action: " + n) if kind == "activity" else n)
    if miss:
        i = len(out)
        for k, l in enumerate(out):
            if k and not l[:1] in (" ", "	") and any(tok in l for tok in _REL_TOK):
                i = k
                break
        out[i:i] = miss
    return NL.join(out) + NL


def consensus(kind, samples, desc=None):
    """samples: [(text, truncated)] -> (best_text, mean_f1) vagy None. A kapu a DURVA egyezes (>= 0.45), a valasztas a teljes."""
    good = []
    for s, tr in samples:
        if tr:
            continue
        s = re.sub(NL + r"\s*" + NL, NL, s)
        s = repair(kind, first_diagram(s).strip() + NL, desc)
        try:
            d = umlfmt.parse(s)
            if d["type"] != kind or not umlfmt.deep_ok(d):
                continue
        except umlfmt.FormatError:
            continue
        good.append((s, umlfmt.elements(d, True), coarse(d)))
    if len(good) < 2:
        return None
    best, bs, bc = None, -1.0, 0.0
    for i, (s, e, c) in enumerate(good):
        m = sum(f1(e, e2) for j, (_, e2, _) in enumerate(good) if j != i) / (len(good) - 1)
        mc = sum(f1(c, c2) for j, (_, _, c2) in enumerate(good) if j != i) / (len(good) - 1)
        if m > bs:
            best, bs, bc = s, m, mc
    if bc < 0.45:
        return None
    return best, bs


def names_covered(kind, target, desc, lang, thr=0.7):
    d = umlfmt.parse(target)
    fold = umlfmt.strip_accents(desc).lower()
    from gen_data import mentioned
    names = d["classes"] if kind == "class" else (d["actors"] + d["cases"] if kind == "usecase" else d["nodes"])
    hit = sum(1 for n in names if mentioned(n, fold))
    return hit >= max(1, int(thr * len(names) + 0.5))


def main():
    real_path, out_path, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
    seed = int(sys.argv[4]) if len(sys.argv) > 4 else 11
    rnd = random.Random(seed)
    real = [json.loads(l) for l in open(real_path, encoding="utf-8") if l.strip()]
    pool = {k: [t["text"] for t in real if t["kind"] == k and not is_test_task(t["text"])] for k in KIND_HU}
    print("minta-feladatok:", {k: len(v) for k, v in pool.items()}, flush=True)
    tok = AutoTokenizer.from_pretrained(TEACHER)
    llm = make_llm(seed)
    f = open(out_path, "a", encoding="utf-8")
    st = {"ok": 0, "task_bad": 0, "no_consensus": 0, "cover": 0}
    t0 = time.time()

    # --- valodi feladatok (egyszer): K=5
    for kind in ([] if os.environ.get("SKIPREAL") else KIND_HU):
        items = [t for t in real if t["kind"] == kind]
        outs = gen(llm, tok, [target_prompt(kind, t["text"], "hu") for t in items], 1700, 0.6, n=5)
        for t, o in zip(items, outs):
            c = consensus(kind, o, t['text'])
            if c is None:
                continue
            f.write(json.dumps({"kind": kind, "lang": "hu", "domain": "real", "real": True,
                                "split": "test" if is_test_task(t["text"]) else "train", "description": t["text"],
                                "target": c[0], "agree": round(c[1], 3)}, ensure_ascii=False) + NL)
            f.flush()
    print("valodi feladatok kesz %.0fs" % (time.time() - t0), flush=True)

    done = 0
    maxsec = float(os.environ.get("MAXSEC", "9000"))
    while done < n and time.time() - t0 < maxsec:
        jobs = []
        for _ in range(CHUNK):
            kind = rnd.choices(["class", "usecase", "activity"], KINDW)[0]
            lang = rnd.choices(["hu", "en"], [0.85, 0.15])[0]
            src = pool[kind]
            jobs.append({"kind": kind, "lang": lang, "domain": rnd.choice(DOMAINS), "words": rnd.choice([110, 150, 190, 230]),
                         "ex": rnd.sample(src, 2)})
        outs = gen(llm, tok, [task_prompt(j["kind"], j["domain"], j["lang"], j["words"], j["ex"]) for j in jobs], 600, 0.85)
        tasks = []
        for j, o in zip(jobs, outs):
            text, tr = o[0]
            text = re.sub(r"^\s*(FELADAT|TASK|Feladat)\s*:?\s*", "", text.strip())
            text = re.sub(r"\s+", " ", text)
            if tr or not (350 <= len(text) <= 2200) or "```" in text or "@" in text:
                st["task_bad"] += 1
                continue
            j["text"] = text
            tasks.append(j)
        touts = gen(llm, tok, [target_prompt(j["kind"], j["text"], j["lang"]) for j in tasks], 1500, 0.6, n=K)
        for j, o in zip(tasks, touts):
            c = consensus(j["kind"], o, j["text"])
            if c is None:
                st["no_consensus"] += 1
                continue
            if not names_covered(j["kind"], c[0], j["text"], j["lang"]):
                st["cover"] += 1
                continue
            f.write(json.dumps({"kind": j["kind"], "lang": j["lang"], "domain": j["domain"], "real": False,
                                "description": j["text"], "target": c[0], "agree": round(c[1], 3)}, ensure_ascii=False) + NL)
            f.flush()
            done += 1
            st["ok"] += 1
        print("ok=%d %s %.0fs" % (st["ok"], {k: v for k, v in st.items() if k != "ok"}, time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
