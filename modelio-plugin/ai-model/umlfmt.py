"""A Modelio kompakt UML-szoveg formatumanak parsere, validatora es pontozoja.

Ugyanezt a nyelvtant eri az DescribeToUML.py epitoje.

@class     : 'Name' sor, utana 2 szokozzel behuzott tagok ('attr: Type' / '+op(): Type'),
             oroklodes 'Child -> Parent', asszociacio 'A - B : role'
@usecase   : 'actor: Name', 'usecase: Name', kapcsolat 'Actor - UseCase'
@state     : 'state: Name', atmenet 'A -> B : trigger', kezdo '[*] -> A', veg 'A -> [*]'
@sequence  : 'participant: Name', uzenetek idorendben 'A -> B : uzenet'
@activity  : 'action: Name', 'decision: Name', 'fork: Name', 'join: Name', folyamat 'A -> B : feltetel',
             kezdo '[*] -> A', veg 'A -> [*]'
"""
import re
import unicodedata

TYPES = ("class", "usecase", "state", "sequence", "activity")
IDENT = re.compile(r"^[^\W\d_][\w]*$", re.UNICODE)


class FormatError(ValueError):
    pass


def _ident(s, what):
    s = s.strip()
    if not IDENT.match(s):
        raise FormatError("ervenytelen azonosito (%s): %r" % (what, s))
    return s


def parse(text):
    """Szoveg -> dict(type=..., ...). FormatError, ha nem ervenyes."""
    try:
        return _parse(text)
    except FormatError:
        raise
    except (ValueError, IndexError, KeyError) as e:
        raise FormatError("ervenytelen sor: %s" % e)


def _parse(text):
    lines = [l.rstrip() for l in text.replace("\r", "").split("\n") if l.strip()]
    if not lines or not lines[0].strip().startswith("@"):
        raise FormatError("hianyzik a @tipus fejlec")
    kind = lines[0].strip()[1:].strip().lower()
    if kind not in TYPES:
        raise FormatError("ismeretlen tipus: " + kind)
    body = lines[1:]
    if not body:
        raise FormatError("ures torzs")
    if kind == "class":
        return _parse_class(body)
    if kind == "usecase":
        return _parse_usecase(body)
    if kind == "sequence":
        return _parse_sequence(body)
    if kind == "activity":
        return _parse_activity(body)
    return _parse_state(body)


_NAME = r"([^\W\d_][\w]*)"
_REL = re.compile(r"^" + _NAME + r"(?:\s*\[([^\]]*)\])?\s+(\.\.\|>|\.\.>|\*-|o-|->|-)\s+(?:\[([^\]]*)\]\s*)?" + _NAME +
                  r"\s*(?::\s*(.*))?$", re.UNICODE)
_MULT = re.compile(r"^(\*|\d+)(\.\.(\*|\d+))?$")
_HEAD = re.compile(r"^(?:(abstract|interface|enum)\s+)?" + _NAME + r"$", re.UNICODE)
REL_KINDS = {"->": "inh", "..|>": "real", "..>": "dep", "*-": "comp", "o-": "aggr", "-": "assoc"}


def _mult(m):
    if m is None:
        return ""
    m = m.strip()
    if not _MULT.match(m):
        raise FormatError("ervenytelen multiplicitas: " + m)
    return m


def _parse_class(lines):
    classes, order, kinds, lits = {}, [], {}, {}
    rels = []
    cur = None
    for raw in lines:
        indented = raw[0] in " 	"
        l = raw.strip()
        if indented:
            if cur is None:
                raise FormatError("tag osztaly nelkul: " + l)
            if kinds[cur] == "enum":
                lits[cur].append(_ident(l, "enum-ertek"))
            elif "(" in l:
                m = re.match(r"^([+\-#]?)\s*([^\W\d_][\w]*)\s*\(\s*[^)]*\)\s*(?::\s*(\S.*))?$", l, re.UNICODE)
                if not m:
                    raise FormatError("ervenytelen muvelet: " + l)
                classes[cur]["ops"].append(m.group(2))
            else:
                m = re.match(r"^([+\-#]?)\s*([^\W\d_][\w]*)\s*(?::\s*(\S.*))?$", l, re.UNICODE)
                if not m:
                    raise FormatError("ervenytelen attributum: " + l)
                classes[cur]["attrs"].append(m.group(2))
            continue
        h = _HEAD.match(l)
        if h:
            cur = h.group(2)
            if cur not in classes:
                classes[cur] = {"attrs": [], "ops": []}
                kinds[cur] = h.group(1) or "class"
                lits[cur] = []
                order.append(cur)
            continue
        m = _REL.match(l)
        if not m:
            raise FormatError("ervenytelen sor: " + l)
        a, ma, tok, mb, b, role = m.groups()
        rels.append((REL_KINDS[tok], a, b, _mult(ma), _mult(mb), (role or "").strip()))
    if not order:
        raise FormatError("nincs osztaly")
    for k, a, b, _, _, _ in rels:
        if a not in classes or b not in classes:
            raise FormatError("ismeretlen osztaly a kapcsolatban: %s, %s" % (a, b))
    for k, a, b, _, _, _ in rels:
        if k == "real" and kinds[b] != "interface":
            raise FormatError("a megvalositas celja nem interface: " + b)
    return {"type": "class", "classes": order, "members": classes, "kinds": kinds, "lits": lits, "rels": rels,
            "inherits": [(a, b) for k, a, b, _, _, _ in rels if k == "inh"],
            "assocs": [(a, b) for k, a, b, _, _, _ in rels if k == "assoc"]}


def _parse_usecase(lines):
    actors, cases, links, ucrels = [], [], [], []
    for l in [x.strip() for x in lines]:
        low = l.lower()
        if low.startswith("actor:"):
            actors.append(_ident(l.split(":", 1)[1], "actor"))
        elif low.startswith("usecase:"):
            cases.append(_ident(l.split(":", 1)[1], "usecase"))
        else:
            m = _REL.match(l)
            if not m:
                raise FormatError("ervenytelen sor: " + l)
            a, ma, tok, mb, b, role = m.groups()
            if tok == "-":
                links.append((a, b))
            elif tok == "..>":
                if (role or "").strip().lower() not in ("include", "extend"):
                    raise FormatError("include vagy extend kell: " + l)
                ucrels.append((role.strip().lower(), a, b))
            elif tok == "->":
                ucrels.append(("gen", a, b))
            else:
                raise FormatError("ervenytelen use case kapcsolat: " + l)
    if not actors or not cases:
        raise FormatError("kell legalabb egy actor es egy usecase")
    for a, c in links:
        if a not in actors or c not in cases:
            raise FormatError("ismeretlen elem a kapcsolatban: %s - %s" % (a, c))
    for k, a, b in ucrels:
        if k in ("include", "extend"):
            if a not in cases or b not in cases:
                raise FormatError("include/extend use case-ek kozott: %s, %s" % (a, b))
        elif not ((a in actors and b in actors) or (a in cases and b in cases)):
            raise FormatError("altalanositas azonos tipusu elemek kozott: %s, %s" % (a, b))
    return {"type": "usecase", "actors": actors, "cases": cases, "links": links, "ucrels": ucrels}


def _parse_state(lines):
    states, trans = [], []
    for l in [x.strip() for x in lines]:
        if l.lower().startswith("state:"):
            states.append(_ident(l.split(":", 1)[1], "state"))
        elif "->" in l:
            label = ""
            if " : " in l:
                l, label = l.split(" : ", 1)
            a, b = [x.strip() for x in l.split("->", 1)]
            if a != "[*]":
                a = _ident(a, "atmenet")
            if b != "[*]":
                b = _ident(b, "atmenet")
            trans.append((a, b, label.strip()))
        else:
            raise FormatError("ervenytelen sor: " + l)
    if len(states) < 2:
        raise FormatError("kell legalabb ket allapot")
    for a, b, _ in trans:
        for x in (a, b):
            if x != "[*]" and x not in states:
                raise FormatError("ismeretlen allapot: " + x)
    return {"type": "state", "states": states, "trans": trans}


def _parse_sequence(lines):
    parts, msgs = [], []
    for l in [x.strip() for x in lines]:
        if l.lower().startswith("participant:"):
            parts.append(_ident(l.split(":", 1)[1], "participant"))
        elif "->" in l:
            label = ""
            if " : " in l:
                l, label = l.split(" : ", 1)
            a, b = [x.strip() for x in l.split("->", 1)]
            msgs.append((_ident(a, "uzenet"), _ident(b, "uzenet"), label.strip()))
        else:
            raise FormatError("ervenytelen sor: " + l)
    if len(parts) < 2:
        raise FormatError("kell legalabb ket participant")
    if not msgs:
        raise FormatError("nincs uzenet")
    for a, b, _ in msgs:
        for x in (a, b):
            if x not in parts:
                raise FormatError("ismeretlen participant: " + x)
    return {"type": "sequence", "parts": parts, "msgs": msgs}


NODE_KINDS = ("action", "decision", "fork", "join")


def _parse_activity(lines):
    nodes, kinds, flows = [], {}, []
    for l in [x.strip() for x in lines]:
        low = l.lower()
        k = next((n for n in NODE_KINDS if low.startswith(n + ":")), None)
        if k:
            name = _ident(l.split(":", 1)[1], k)
            nodes.append(name)
            kinds[name] = k
        elif "->" in l:
            label = ""
            if " : " in l:
                l, label = l.split(" : ", 1)
            a, b = [x.strip() for x in l.split("->", 1)]
            if a != "[*]":
                a = _ident(a, "folyamat")
            if b != "[*]":
                b = _ident(b, "folyamat")
            flows.append((a, b, label.strip()))
        else:
            raise FormatError("ervenytelen sor: " + l)
    if len(nodes) < 2:
        raise FormatError("kell legalabb ket csomopont")
    for a, b, _ in flows:
        for x in (a, b):
            if x != "[*]" and x not in kinds:
                raise FormatError("ismeretlen csomopont: " + x)
    if not any(a == "[*]" for a, _, _ in flows):
        raise FormatError("hianyzik a kezdo folyam")
    return {"type": "activity", "nodes": nodes, "kinds": kinds, "flows": flows}


# ------------------------------------------------------------- pontozas

def strip_accents(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def elements(d, fold=False):
    """A modell elemei halmazkent (osszehasonlitashoz)."""
    f = (lambda s: strip_accents(s).lower()) if fold else (lambda s: s.lower())
    out = set()
    if d["type"] == "class":
        for c in d["classes"]:
            out.add(("class", f(c)))
            if d["kinds"][c] != "class":
                out.add((d["kinds"][c], f(c)))
            for a in d["members"][c]["attrs"]:
                out.add(("attr", f(c), f(a)))
            for o in d["members"][c]["ops"]:
                out.add(("op", f(c), f(o)))
            for l in d["lits"][c]:
                out.add(("lit", f(c), f(l)))
        for k, a, b, ma, mb, role in d["rels"]:
            if k == "assoc":
                out.add(("assoc",) + tuple(sorted((f(a), f(b)))))
            else:
                out.add((k, f(a), f(b)))
            if ma or mb:
                out.add(("mult", k, f(a), f(b), ma, mb))
    elif d["type"] == "usecase":
        for a in d["actors"]:
            out.add(("actor", f(a)))
        for c in d["cases"]:
            out.add(("usecase", f(c)))
        for a, c in d["links"]:
            out.add(("link", f(a), f(c)))
        for k, a, b in d["ucrels"]:
            out.add((k, f(a), f(b)))
    elif d["type"] == "sequence":
        for p in d["parts"]:
            out.add(("part", f(p)))
        seen = {}
        for a, b, _ in d["msgs"]:
            k = (f(a), f(b))
            seen[k] = seen.get(k, 0) + 1
            out.add(("msg", k[0], k[1], seen[k]))
    elif d["type"] == "activity":
        for n in d["nodes"]:
            out.add((d["kinds"][n], f(n)))
        for a, b, _ in d["flows"]:
            out.add(("flow", f(a) if a != "[*]" else a, f(b) if b != "[*]" else b))
    else:
        for s in d["states"]:
            out.add(("state", f(s)))
        for a, b, _ in d["trans"]:
            out.add(("trans", f(a) if a != "[*]" else a, f(b) if b != "[*]" else b))
    return out


def score(pred_text, gold_text):
    """Visszaad: dict(valid, type_ok, p, r, f1, f1_fold). Ervenytelen kimenet -> 0."""
    gold = parse(gold_text)
    try:
        pred = parse(pred_text)
    except FormatError:
        return {"valid": 0, "type_ok": 0, "f1": 0.0, "f1_fold": 0.0}
    res = {"valid": 1, "type_ok": int(pred["type"] == gold["type"])}
    for key, fold in (("f1", False), ("f1_fold", True)):
        g, p = elements(gold, fold), elements(pred, fold)
        tp = len(g & p)
        prec = tp / len(p) if p else 0.0
        rec = tp / len(g) if g else 0.0
        res[key] = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    return res


# ------------------------------------------------------- szerkezeti josag (tanitoadat-szuro)

def activity_why(d):
    """None, ha az aktivitasdiagram szerkezete rendben van, kulonben a hiba oka."""
    kinds, flows = d["kinds"], d["flows"]
    starts = [f for f in flows if f[0] == "[*]"]
    ends = [f for f in flows if f[1] == "[*]"]
    if len(starts) != 1:
        return "start:%d" % len(starts)
    if not ends:
        return "nincs veg"
    if any(f[0] == "[*]" and f[1] == "[*]" for f in flows):
        return "start->end"
    out = dict((n, []) for n in kinds)
    inc = dict((n, 0) for n in kinds)
    for a, b, lab in flows:
        if a != "[*]":
            out[a].append(lab)
        if b != "[*]":
            inc[b] += 1
    for n, k in kinds.items():
        o, i = len(out[n]), inc[n]
        if i < 1:
            return "nincs bemeno:" + k
        if o < 1:
            return "nincs kimeno:" + k
        if k == "decision" and o < 2:
            return "decision<2 kimeno"
        if k == "decision" and any(not lab for lab in out[n]):
            return "decision cimke nelkul"
        if k == "fork" and (o < 2 or i != 1):
            return "fork"
        if k == "join" and (i < 2 or o != 1):
            return "join"
        if k == "action" and o != 1:
            return "action tobb kimeno"
    nf = sum(1 for k in kinds.values() if k == "fork")
    nj = sum(1 for k in kinds.values() if k == "join")
    if nf != nj:
        return "fork/join szam"
    seen, todo = set(), [starts[0][1]]
    adj = {}
    for a, b, _ in flows:
        adj.setdefault(a, []).append(b)
    while todo:
        x = todo.pop()
        if x in seen or x == "[*]":
            continue
        seen.add(x)
        todo.extend(adj.get(x, []))
    if len(seen) != len(kinds):
        return "nem elerheto csomopont"
    return None


def deep_ok(d):
    """Tartalmi ellenorzes a generalt tanitopeldakhoz (a parser csak a formatumot nezi)."""
    if d["type"] == "sequence":
        used = set()
        for a, b, _ in d["msgs"]:
            used.add(a)
            used.add(b)
        return len(d["msgs"]) >= 2 and all(p in used for p in d["parts"]) and all(a != b for a, b, _ in d["msgs"])
    if d["type"] == "activity":
        return activity_why(d) is None
    return True
