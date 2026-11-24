"""v5 tanitoadat: hosszu, feladatkiiras-szeru leirasok RESZEI -> tomor osztalydiagram (modell -> szoveg -> reszek vetitese).

A v4 modell a rovid, szemleltetes feladatokon jol teljesit, de egy teljes egyetemi feladatkiirasnal (celok, technikai
megszoritasok, szerepkorok, uzleti szabalyok, kimutatasok) hurkol / zajos osztalyokat ad. Az alkalmazas a hosszu szoveget ~900
karakteres reszekre bontja (src/js/aitext.js), ezert itt is ilyen reszekre tanitunk.

A cimkek MEGBIZHATOAK, mert fordított iranyban keszulnek (a szoveget a modellbol irjuk, nem a modellt a szovegbol):
1. fazis: a tanitomodell (Qwen3.5-9B) tomor osztalymodellt tervez egy temahoz (6-9 osztaly, attributumok, kapcsolatok).
2. fazis: ugyanaz hosszu, kiiras-szeru magyar szoveget ir a modell alapjan (az osztalyok es attributumok nevei megjelennek benne).
3. fazis: a szoveget az alkalmazas algoritmusaval reszekre bontjuk; minden reszhez a cel = a modell VETULETE: azok az osztalyok
   (es csak azok az attributumok, muveletek, kapcsolatok), amelyek az adott reszben szerepelnek. A csak technikai reszek celja: "@class".

Hasznalat: python gen_long.py OUT.jsonl N_MODELL [seed]     (kornyezet: TEACHER, TP, QUANT, MNS, MEMUTIL, BATCH, MAXSEC)
"""
import json
import os
import random
import re
import sys
import time

from transformers import AutoTokenizer

import umlfmt
import gen_v3 as G
from gen_data import DOMAINS, NL, first_diagram

CHUNK_CHARS = 900
EXTRA_DOMAINS = [
    "rendezvényjegy-értékesítés", "autószerviz időpontfoglalás", "fodrászszalon", "edzőterem bérletkezelés", "kerékpárkölcsönző",
    "coworking iroda bérlése", "nyelviskola kurzusai", "uszoda jegyei és bérletei", "orvosi rendelő időpontjai", "fogászati rendelő",
    "autóbérlő cég", "szállodai szobafoglalás", "mozi vetítései és jegyei", "színházi előadások és páholyok", "étterem asztalfoglalás",
    "tanfolyamszervező cég", "könyvtári kölcsönzés", "sportpálya-foglalás", "kiállítás és múzeumi tárlatvezetések", "repülőtéri parkolás",
    "csomagautomata-hálózat", "élelmiszer-futárszolgálat", "bútorszerelő szolgáltatás", "takarítócég megbízásai", "kertészet rendelései",
    "gyógyszertár receptkezelése", "laboratóriumi vizsgálatok időpontjai", "vérellátó és véradás", "ingatlanközvetítő iroda", "lakásbérbeadás",
    "egyetemi vizsgajelentkezés", "kollégiumi szobakiosztás", "alapítvány adománygyűjtése", "kórházi ágykezelés",
    "gyermekfelügyelet és napközi", "zeneiskola órarendje", "táncstúdió csoportjai", "rendezvényhelyszín bérlése", "esküvőszervezés",
    "fotóstúdió időpontfoglalás", "használtautó-kereskedés", "növényáruház és webshop",
    "folyóirat-előfizetés", "podcast-stúdió foglalása", "esport-bajnokság szervezése", "versenyfutás nevezés és eredmények", "teniszklub pályabérlés",
]
ROLE_IDEAS = ["két felhasználói szerepkör és az adminisztrátor", "a szolgáltatást igénybe vevő, a szolgáltató és az adminisztrátor", "az ügyfél, a munkatárs és az adminisztrátor"]
RULE_IDEAS = [
    "a kapacitás betelte utáni jelentkezők várólistára kerülnek, és lemondáskor a legrégebbi várakozó automatikusan előlép",
    "a lemondás csak egy határidőig lehetséges, a lemondott elem megmarad a nyilvántartásban",
    "ugyanaz a személy ugyanarra csak egyszer jelentkezhet", "a létrehozott elem később nem módosítható, csak inaktiválható",
    "új elem csak jelenlegi vagy jövőbeli időpontra hozható létre, inaktívhoz nem kapcsolható", "az inaktiválás nem töröl régi adatot",
    "két időintervallum nem fedheti át egymást ugyanannál a személynél", "egy egységen belül legfeljebb adott számú másik egység lehet",
    "az állapot meghatározott értékek egyike, a lezárt állapot nem módosítható", "a keresés több szempont szerint szűr, és csak az érvényes, aktív elemeket adja vissza",
]
STAT_IDEAS = ["kihasználtság százalékban", "a legkeresettebb elemek darabszám szerint csökkenő sorrendben", "időszakonkénti darabszám fajtánkénti bontásban",
              "átlagértékelés szerinti toplista legfeljebb öt elemmel", "a legaktívabb szereplők a teljesített feladatok száma alapján"]


# ---------------------------------------------------------------- 1. fazis: modell tervezes
SHOT_A = ("autószerviz időpontfoglalás", """@class
Ügyfél
  -név: String
  -email: String
  -telefon: String
Autó
  -rendszám: String
  -típus: String
  -évjárat: int
Szerelő
  -név: String
  -aktív: boolean
Szolgáltatás
  -név: String
  -ár: int
  -időtartamPerc: int
Időpont
  -kezdés: LocalDateTime
  -foglalt: boolean
Munkalap
  -felvétel: LocalDateTime
  -állapot: MunkalapÁllapot
  +lezár(): void
enum MunkalapÁllapot
  Nyitott
  Folyamatban
  Kész
Ügyfél [1] - [0..*] Autó : autók
Munkalap [0..*] - [1] Autó : autó
Munkalap [0..*] - [1] Szolgáltatás : szolgáltatás
Munkalap [0..*] - [1] Szerelő : szerelő
Munkalap [0..1] - [1] Időpont : időpont
Időpont [0..*] - [1] Szerelő : szerelő
Munkalap ..> MunkalapÁllapot""")
SHOT_B = ("edzőterem bérletkezelés", """@class
Tag
  -név: String
  -email: String
  -születésiDátum: LocalDate
BérletTípus
  -név: String
  -ár: int
  -érvényességNap: int
Bérlet
  -vásárlás: LocalDate
  -lejárat: LocalDate
  -aktív: boolean
Edző
  -név: String
  -szakterület: String
Óra
  -megnevezés: String
  -kezdés: LocalDateTime
  -létszámkorlát: int
Jelentkezés
  -jelentkezés: LocalDateTime
  -állapot: JelentkezésÁllapot
  +lemond(): void
enum JelentkezésÁllapot
  Elfogadott
  Várólistás
  Lemondott
Tag [1] - [0..*] Bérlet : bérletek
Bérlet [0..*] - [1] BérletTípus : típus
Óra [0..*] - [1] Edző : edző
Jelentkezés [0..*] - [1] Tag : tag
Jelentkezés [0..*] - [1] Óra : óra
Jelentkezés ..> JelentkezésÁllapot""")
SHOT_DOMAINS = (SHOT_A[0], SHOT_B[0])

def design_prompt(domain, rnd):
    n = rnd.choice([6, 7, 8, 9])
    return ("%s\n\n%s\n\n"
            "Te egy tapasztalt szoftvertervező vagy. Tervezz tömör osztálymodellt (UML osztálydiagram) egy egyetemi házi feladathoz a következő témában: \"%s\". "
            "Az alkalmazás asztali, az adatait egy JSON-fájlból tölti be; három szerepkör van (két felhasználói és az adminisztrátor), de a szerepkörök maguk NEM osztályok, "
            "kivéve ha adataik vannak (pl. Kliens név és email adattal).\n"
            "Pontosan %d osztályt készíts: a téma fő nyilvántartott dolgai (személyek adatokkal, időpontok/események/tételek, foglalások/jelentkezések/megrendelések, kategóriák, értékelések/bejegyzések), "
            "szükség esetén egy enum az állapotokhoz/típusokhoz. Minden osztálynak 2-4 attribútuma legyen (típussal), legfeljebb 2 művelete. "
            "Minden hivatkozást (egy osztály egy másikra mutat) asszociációval írj le multiplicitásokkal (pl. [1] - [0..*]), "
            "legalább %d kapcsolat legyen; öröklést csak ha a téma természetes módon kívánja. A nevek magyarok, ékezettel, CamelCase (osztály) és lowerCamelCase (tag). "
            "Ne készíts osztályt az alkalmazásnak, a fájlnak, a felületnek, a kimutatásoknak. Egy enum fejléce egy sor: 'enum Név', alatta a literálok. "
            "Csak a modellt add vissza, a megadott formátumban, magyarázat nélkül.\n\nPÉLDA 1 (téma: %s):\n%s\n\nPÉLDA 2 (téma: %s):\n%s\n\nMost az új téma: \"%s\"."
            % (G.spec_for("class"), G.RULES["class"], domain, n, n - 1, SHOT_A[0], SHOT_A[1], SHOT_B[0], SHOT_B[1], domain))


def parse_blocks(dsl):
    """Egyszeru feldolgozas: osztalyok (nev, elotag, attributum/muvelet/literal sorok) + kapcsolat sorok."""
    classes, rels, cur = [], [], None
    for raw in dsl.split(NL):
        if not raw.strip() or raw.startswith("@"):
            continue
        t = raw.strip()
        if not raw[:1] in (" ", "\t"):
            m = re.match(r"^(\S+)(?:\s*\[[^\]]*\])?\s+(->|\.\.\|>|\.\.>|\*-|o-|-)\s+(?:\[[^\]]*\]\s*)?(\S+)", t)
            if m:
                rels.append({"raw": t, "a": m.group(1), "b": m.group(3)})
                cur = None
                continue
            m = re.match(r"^(abstract |interface |enum )?(\S+)$", t)
            if m:
                cur = {"name": m.group(2), "prefix": (m.group(1) or "").strip(), "attrs": [], "ops": [], "lits": []}
                classes.append(cur)
            continue
        if cur is None:
            continue
        if cur["prefix"] == "enum":
            cur["lits"].append(t)
        elif "(" in t:
            cur["ops"].append(t)
        else:
            cur["attrs"].append(t)
    return classes, rels


def fold(s):
    return umlfmt.strip_accents(s).lower()


def camel_words(name):
    return re.findall(r"[A-ZÁÉÍÓÖŐÚÜŰ]?[a-záéíóöőúüű0-9]+", name)


def mentioned(name, folded, minlen=3):
    w = camel_words(name)
    if not w:
        return False
    stem = fold(w[0])[:5]
    return len(stem) >= minlen and re.search(r"\b" + re.escape(stem), folded) is not None


def member_name(line):
    m = re.match(r"^[+\-#~]?\s*([^\s:(]+)", line)
    return m.group(1) if m else line


def project(classes, rels, chunk):
    """A modell vetulete egy szovegreszre: csak a megemlitett osztalyok, tagok es a koztuk levo kapcsolatok."""
    f = fold(chunk)
    hit = [c for c in classes if mentioned(c["name"], f)]
    if not hit:
        return "@class" + NL, []
    names = {c["name"] for c in hit}
    out = ["@class"]
    for c in hit:
        out.append((c["prefix"] + " " if c["prefix"] else "") + c["name"])
        if c["prefix"] == "enum":
            lits = [l for l in c["lits"] if mentioned(l, f, 4)] or c["lits"][:3]
            out.extend("  " + l for l in lits[:4])
            continue
        attrs = [a for a in c["attrs"] if mentioned(member_name(a), f, 4)][:4]
        ops = [o for o in c["ops"] if mentioned(member_name(o), f, 4)][:2]
        out.extend("  " + l for l in attrs + ops)
    for r in rels:
        if r["a"] in names and r["b"] in names:
            out.append(r["raw"])
    return NL.join(out) + NL, [c["name"] for c in hit]


# ---------------------------------------------------------------- 2. fazis: szoveg a modellbol
def spec_prompt(domain, model, classes, rnd):
    words = rnd.choice([330, 400, 470, 540])
    names = ", ".join(c["name"] for c in classes if c["prefix"] != "enum")
    rules = "; ".join(rnd.sample(RULE_IDEAS, 4))
    stats = " és ".join(rnd.sample(STAT_IDEAS, 2))
    return (
        "Írj egy egyetemi házi feladat-kiírást (szöveges specifikációt) magyarul a következő témáról: \"%s\". A kiírás mögötti osztálymodell (ezt NE említsd, ne másold a szintaxisát):\n%s\n"
        "Követelmények: kb. %d szó; tárgyilagos, több bekezdéses folyó szöveg (nincs cím, nincs lista, nincs markdown, nincs kód, nincs UML-említés). Szerkezet:\n"
        "1. bekezdés: a szoftver célja, és hogy mely dolgokat tartja nyilván.\n"
        "2. bekezdés: technikai megszorítások: asztali alkalmazás hálózati kapcsolat nélkül, az adatok induláskor egyetlen JSON-fájlból töltődnek be, a memóriában tárolódnak, "
        "a hivatkozásokat ellenőrizni kell, hibás fájlnál értelmes hibaüzenet, hitelesítés nincs.\n"
        "3. bekezdés: %s; indításkor szerepkört és felhasználót kell választani.\n"
        "Ezután a modell MINDEN osztályáról (%s) legalább egy-két mondat: használd pontosan ezeket a magyar fogalmakat (ragozva szabad), sorold fel természetes mondatban az adataikat "
        "(az attribútumok magyar neveit), és írd le, ki kezelheti őket. A kapcsolatokat mondatokban fogalmazd meg a modell multiplicitásai szerint (pl. \"egy ...-hoz több ... tartozhat\", "
        "\"minden ... pontosan egy ...-hoz kapcsolódik\").\n"
        "Végül üzleti szabályok a téma saját fogalmaival (ötletek: %s), majd két kimutatás: %s, az időszak megadásával. Csak a kiírás szövegét add vissza."
        % (domain, model.strip(), words, rnd.choice(ROLE_IDEAS), names, rules, stats))


def split_description(text, max_chars=CHUNK_CHARS):
    """Az src/js/aitext.js splitDescription Python megfeleloje."""
    clean = text.replace("\r", "").strip()
    if len(clean) <= max_chars * 1.25:
        return [clean]
    units = []
    for para in re.split(r"\n+", clean):
        p = para.strip()
        if not p:
            continue
        sents = re.findall(r"[^.!?…]+(?:[.!?…]+[\"”')\]]*|$)\s*", p) or [p]
        for s in sents:
            t = s.strip()
            if t:
                units.append({"t": t, "end": False})
        if units:
            units[-1]["end"] = True
    parts, cur = [], ""
    for u in units:
        if cur and len(cur) + len(u["t"]) + 1 > max_chars:
            parts.append(cur)
            cur = ""
        cur += (" " if cur else "") + u["t"]
        if len(cur) > max_chars * 1.1 and u["end"]:
            parts.append(cur)
            cur = ""
    if cur:
        parts.append(cur)
    if len(parts) > 1 and len(parts[-1]) < max_chars * 0.25:
        last = parts.pop()
        parts[-1] += " " + last
    return parts


def style_ok(d):
    tn = lambda n: n[:1].isupper() and "_" not in n and len(n) <= 40
    mem = lambda n: n[:1].islower() and "_" not in n and len(n) <= 40
    return all(tn(c) for c in d["classes"]) and all(mem(a) for c in d["classes"] for a in d["members"][c]["attrs"] + d["members"][c]["ops"])



# ---------------------------------------------------------------- hasznalati eset valtozat (MODE=usecase)
UC_SHOT_A = ("autószerviz időpontfoglalás", """@usecase
actor: Ügyfél
actor: Szerelő
actor: Adminisztrátor
usecase: Autóregisztrálás
usecase: IdőpontFoglalás
usecase: FoglalásLemondása
usecase: SajátMunkalapokMegtekintése
usecase: MunkalapFelvétele
usecase: MunkalapLezárása
usecase: SzolgáltatásKezelése
usecase: SzerelőKezelése
usecase: KihasználtságiKimutatás
Ügyfél - Autóregisztrálás
Ügyfél - IdőpontFoglalás
Ügyfél - FoglalásLemondása
Ügyfél - SajátMunkalapokMegtekintése
Szerelő - MunkalapFelvétele
Szerelő - MunkalapLezárása
Adminisztrátor - SzolgáltatásKezelése
Adminisztrátor - SzerelőKezelése
Adminisztrátor - KihasználtságiKimutatás
IdőpontFoglalás ..> Autóregisztrálás : include""")
UC_SHOT_B = ("edzőterem bérletkezelés", """@usecase
actor: Tag
actor: Edző
actor: Adminisztrátor
usecase: BérletVásárlás
usecase: ÓraKeresés
usecase: ÓraJelentkezés
usecase: JelentkezésLemondása
usecase: ÓraMeghirdetése
usecase: RészvételRögzítése
usecase: BérlettípusKezelése
usecase: TagKezelése
usecase: LegnépszerűbbÓrákKimutatás
Tag - BérletVásárlás
Tag - ÓraKeresés
Tag - ÓraJelentkezés
Tag - JelentkezésLemondása
Edző - ÓraMeghirdetése
Edző - RészvételRögzítése
Adminisztrátor - BérlettípusKezelése
Adminisztrátor - TagKezelése
Adminisztrátor - LegnépszerűbbÓrákKimutatás
ÓraJelentkezés ..> ÓraKeresés : include""")
UC_SHOT_DOMAINS = (UC_SHOT_A[0], UC_SHOT_B[0])


def design_prompt_uc(domain, rnd):
    n = rnd.choice([8, 9, 10, 11])
    return ("%s\n\n%s\n\n"
            "Te egy tapasztalt szoftvertervező vagy. Tervezz tömör használati eset diagramot (UML use case) egy egyetemi házi feladathoz a következő témában: \"%s\". "
            "Az alkalmazás asztali; három szerepkör (két felhasználói és az adminisztrátor). Pontosan 3 szereplő legyen (a szerepkörök, magyar nevekkel), és pontosan %d használati eset: "
            "a szereplők által ELÉRHETŐ funkciók (létrehozás, keresés, jelentkezés/foglalás, lemondás, saját adatok megtekintése, kezelés/inaktiválás, kimutatás), főnévi alakban, "
            "CamelCase magyar nevekkel (pl. IdőpontFoglalás). Minden használati esethez tartozzon legalább egy szereplő (Szereplő - Használatieset sorok); legfeljebb 2 include/extend kapcsolat, ha természetes. "
            "NE legyen használati eset az adatbetöltés, a hivatkozás-ellenőrzés, a szerepkörválasztás, a hitelesítés, és ne legyen szereplő a rendszer vagy a fájl. "
            "Csak a modellt add vissza a megadott formátumban, magyarázat nélkül.\n\nPÉLDA 1 (téma: %s):\n%s\n\nPÉLDA 2 (téma: %s):\n%s\n\nMost az új téma: \"%s\"."
            % (G.spec_for("usecase"), G.RULES["usecase"], domain, n, UC_SHOT_A[0], UC_SHOT_A[1], UC_SHOT_B[0], UC_SHOT_B[1], domain))


def parse_uc(dsl):
    actors, cases, rels = [], [], []
    for raw in dsl.split(NL):
        t = raw.strip()
        if t.startswith("actor:"):
            actors.append(t.split(":", 1)[1].strip())
        elif t.startswith("usecase:"):
            cases.append(t.split(":", 1)[1].strip())
        elif t and not t.startswith("@"):
            m = re.match(r"^(\S+)\s+(-|\.\.>|->)\s+(\S+)", t)
            if m:
                rels.append({"raw": t, "a": m.group(1), "b": m.group(3)})
    return actors, cases, rels


def uc_mentioned(name, folded):
    w = [fold(x) for x in camel_words(name) if len(x) >= 3]
    if not w:
        return False
    if re.search(r"\b" + re.escape(w[0][:5]), folded) is None:
        return False
    hit = sum(1 for x in w if re.search(r"\b" + re.escape(x[:5]), folded))
    return hit >= max(1, int(0.6 * len(w) + 0.5))


def project_uc(actors, cases, rels, chunk):
    f = fold(chunk)
    ha = [a for a in actors if mentioned(a, f)]
    hc = [c for c in cases if uc_mentioned(c, f)]
    if not hc:
        return "@usecase" + NL, [], []
    names = set(ha) | set(hc)
    # a szereplo kapcsolatait akkor is megtartjuk, ha a szereplo neve nem szerepel a reszben (a szoveg "ugyanaz a szereplo" hivatkozasokat hasznal) - de csak ha a hasznalati eset szerepel
    out = ["@usecase"]
    used_actors = []
    link_lines = []
    for r in rels:
        if r["b"] in hc and r["a"] in ha:
            link_lines.append(r["raw"]); used_actors.append(r["a"])
        elif r["a"] in hc and r["b"] in hc:
            link_lines.append(r["raw"])
    for a in ha:
        out.append("actor: " + a)
    for c in hc:
        out.append("usecase: " + c)
    out.extend(link_lines)
    return NL.join(out) + NL, ha, hc


def spec_prompt_uc(domain, model, actors, cases, rnd):
    words = rnd.choice([330, 400, 470, 540])
    return (
        "Írj egy egyetemi házi feladat-kiírást (szöveges specifikációt) magyarul a következő témáról: \"%s\". A kiírás mögötti használati eset modell (ezt NE említsd, ne másold a szintaxisát):\n%s\n"
        "Követelmények: kb. %d szó; tárgyilagos, több bekezdéses folyó szöveg (nincs cím, nincs lista, nincs markdown, nincs kód, nincs UML-említés). Szerkezet:\n"
        "1. bekezdés: a szoftver célja. 2. bekezdés: technikai megszorítások (asztali alkalmazás hálózat nélkül, egyetlen JSON-fájlból töltődik be, hitelesítés nincs). 3. bekezdés: a három szerepkör (%s), indításkor kiválasztandók.\n"
        "Ezután szerepkörönként egy-egy bekezdés, amelyben a szerepkör MINDEN funkcióját (a modell minden használati esetét) természetes mondatban írod le a szerepkör szemszögéből "
        "(pl. \"az ügyfél időpontot foglalhat\", \"a szerelő lezárhatja a munkalapot\"), a használati esetek nevének szavait használva (ragozva szabad). "
        "Végül üzleti szabályok és két kimutatás a téma fogalmaival. Csak a kiírás szövegét add vissza."
        % (domain, model.strip(), words, ", ".join(actors)))


def main_uc(out_path, n, seed):
    rnd = random.Random(seed)
    tok = AutoTokenizer.from_pretrained(G.TEACHER)
    llm = G.make_llm(seed)
    f = open(out_path, "a", encoding="utf-8")
    t0 = time.time()
    maxsec = float(os.environ.get("MAXSEC", "1500"))
    batch = int(os.environ.get("BATCH", "32"))
    st = {"models": 0, "model_bad": 0, "specs": 0, "spec_bad": 0, "chunks": 0, "rows": 0, "empty": 0}
    pool = [d for d in list(DOMAINS) + EXTRA_DOMAINS if not any(h in d for h in ("veterinary", "zoo", "library of tools")) and d not in UC_SHOT_DOMAINS]
    done = 0
    while done < n and time.time() - t0 < maxsec:
        jobs = [{"domain": rnd.choice(pool)} for _ in range(batch)]
        outs = G.gen(llm, tok, [design_prompt_uc(j["domain"], rnd) for j in jobs], 900, 0.8)
        models = []
        for j, o in zip(jobs, outs):
            text, tr = o[0]
            if tr:
                st["model_bad"] += 1
                continue
            text = first_diagram(text).strip() + NL
            try:
                d = umlfmt.parse(text)
                actors, cases, rels = parse_uc(text)
                ok = d["type"] == "usecase" and umlfmt.deep_ok(d) and len(actors) == 3 and 6 <= len(cases) <= 13 and \
                    all(n_[:1].isupper() and "_" not in n_ for n_ in actors + cases) and \
                    not any(re.search(r"betölt|json|fájl|hitelesít|szerepkörválaszt|ellenőrz", n_, re.I) for n_ in actors + cases)
                if not ok:
                    raise umlfmt.FormatError("shape")
            except umlfmt.FormatError:
                st["model_bad"] += 1
                continue
            j["model"], j["actors"], j["cases"], j["rels"] = text, actors, cases, rels
            models.append(j)
        st["models"] += len(models)
        souts = G.gen(llm, tok, [spec_prompt_uc(j["domain"], j["model"], j["actors"], j["cases"], rnd) for j in models], 2600, 0.85)
        for j, o in zip(models, souts):
            text, tr = o[0]
            text = re.sub(r"\*\*|__|^#+\s*", "", text.strip(), flags=re.M)
            text = re.sub(r"[ \t]+", " ", text)
            if tr or not (1800 <= len(text) <= 6500) or "```" in text or "@" in text or "{" in text:
                st["spec_bad"] += 1
                continue
            ft = fold(text)
            if sum(1 for c in j["cases"] if uc_mentioned(c, ft)) < 0.7 * len(j["cases"]):
                st["spec_bad"] += 1
                continue
            st["specs"] += 1
            for i, chunk in enumerate(split_description(text)):
                target, ha, hc = project_uc(j["actors"], j["cases"], j["rels"], chunk)
                st["chunks"] += 1
                if not hc:
                    st["empty"] += 1
                    if rnd.random() < 0.5:
                        continue
                f.write(json.dumps({"kind": "usecase", "lang": "hu", "domain": j["domain"], "real": False, "long": True, "chunk": i,
                                    "description": chunk, "target": target, "agree": 1.0, "hit": hc}, ensure_ascii=False) + NL)
                st["rows"] += 1
            f.flush()
        done += len(models)
        print("modellek=%d %s %.0fs" % (done, st, time.time() - t0), flush=True)



def main():
    if os.environ.get("MODE") == "usecase":
        return main_uc(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 5)
    out_path, n = sys.argv[1], int(sys.argv[2])
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 5
    rnd = random.Random(seed)
    tok = AutoTokenizer.from_pretrained(G.TEACHER)
    llm = G.make_llm(seed)
    f = open(out_path, "a", encoding="utf-8")
    t0 = time.time()
    maxsec = float(os.environ.get("MAXSEC", "7000"))
    batch = int(os.environ.get("BATCH", "32"))
    st = {"models": 0, "model_bad": 0, "specs": 0, "spec_bad": 0, "chunks": 0, "rows": 0, "empty": 0}
    HELDOUT = ("veterinary", "zoo", "library of tools")   # a meresben hasznalt feladatkiirasok temaihoz kozeli temakat nem tanitjuk
    pool = [d for d in list(DOMAINS) + EXTRA_DOMAINS if not any(h in d for h in HELDOUT) and d not in SHOT_DOMAINS]
    done = 0
    while done < n and time.time() - t0 < maxsec:
        jobs = [{"domain": rnd.choice(pool)} for _ in range(batch)]
        outs = G.gen(llm, tok, [design_prompt(j["domain"], rnd) for j in jobs], 900, 0.8)
        models = []
        for j, o in zip(jobs, outs):
            text, tr = o[0]
            if tr:
                st["model_bad"] += 1
                st["bad_trunc"] = st.get("bad_trunc", 0) + 1
                continue
            text = first_diagram(text).strip() + NL
            text = re.sub(r"^(abstract|interface|enum)[ \t]*\n+(?=\S)", lambda m: m.group(1) + " ", text, flags=re.M)
            text = re.sub(r"^(enum )(\S+)$", r"\1\2", text, flags=re.M)
            text = G.repair("class", text)
            why = None
            try:
                d = umlfmt.parse(text)
                if d["type"] != "class":
                    why = "type"
                elif not umlfmt.deep_ok(d):
                    why = "deep"
                elif not style_ok(d):
                    why = "style"
                elif not (5 <= len(d["classes"]) <= 10):
                    why = "size%d" % len(d["classes"])
                elif len(d["rels"]) < 4:
                    why = "rels"
            except umlfmt.FormatError as e:
                why = "parse"
            if why:
                st["model_bad"] += 1
                st["bad_" + why] = st.get("bad_" + why, 0) + 1
                if os.environ.get("DUMPBAD"):
                    open(out_path + ".bad", "a", encoding="utf-8").write("### %s %s" % (why, j["domain"]) + NL + text + NL)
                continue
            j["model"] = text
            j["classes"], j["rels"] = parse_blocks(text)
            models.append(j)
        st["models"] += len(models)
        souts = G.gen(llm, tok, [spec_prompt(j["domain"], j["model"], j["classes"], rnd) for j in models], 2600, 0.85)
        for j, o in zip(models, souts):
            text, tr = o[0]
            text = re.sub(r"\*\*|__|^#+\s*", "", text.strip(), flags=re.M)
            text = re.sub(r"^\s*(Feladat|FELADAT)[^\n]*\n", "", text)
            text = re.sub(r"[ \t]+", " ", text)
            if tr or not (1800 <= len(text) <= 6500) or "```" in text or "@" in text or "{" in text:
                st["spec_bad"] += 1
                continue
            f_text = fold(text)
            real_classes = [c for c in j["classes"] if c["prefix"] != "enum"]
            if sum(1 for c in real_classes if mentioned(c["name"], f_text)) < 0.85 * len(real_classes):
                st["spec_bad"] += 1
                continue
            st["specs"] += 1
            for i, chunk in enumerate(split_description(text)):
                target, hit = project(j["classes"], j["rels"], chunk)
                st["chunks"] += 1
                if not hit:
                    st["empty"] += 1
                    if rnd.random() < 0.5:      # az ures celok aranyat korlatozzuk
                        continue
                f.write(json.dumps({"kind": "class", "lang": "hu", "domain": j["domain"], "real": False, "long": True, "chunk": i,
                                    "description": chunk, "target": target, "agree": 1.0, "hit": hit}, ensure_ascii=False) + NL)
                st["rows"] += 1
            f.flush()
        done += len(models)
        print("modellek=%d %s %.0fs" % (done, st, time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
