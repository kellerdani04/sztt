"""Programozottan generalt Java-kod -> szekvenciadiagram tanitopeldak (tokeletes cimkekkel, tanitomodell nelkul).

A kurzus szekvenciadiagram-feladatai Java kodot adnak; a diagram: az elso metodus hivasatol a hivasok sorrendje.
Hasznalat: python gen_java_seq.py OUT.jsonl N [seed]
"""
import json
import random
import sys

CLASSES = """GameEngine Player Dragon Ticket GamblingSystem OnlineLottery Robot Garden Greenhouse Gardener Plant Library Reader Book
Loan Catalog Shop Cart Customer Invoice Payment Warehouse Courier Parcel Router Packet Server Client Session Database Cache
Logger Scheduler Task Worker Queue Printer Scanner Document Account Bank Transaction Auditor Elevator Door Sensor Controller
Thermostat Heater Display Menu Order Kitchen Chef Waiter Drone Battery Camera Planet Spaceship Captain Crew Cargo Dock Student
Teacher Exam Grade Course Registry Hospital Doctor Nurse Patient Ward Pharmacy Recipe Oven Timer Alarm Monitor Report""".split()
VERBS = """start init run update render check validate load save send receive process notify reset open close read write
fetch store compute calculate connect disconnect register approve reject refresh clear print scan log schedule dispatch
deliver collect verify prepare assemble pack ship charge refund book cancel confirm select apply build parse encode decode
heal attack defend move rotate heat cool measure report""".split()
NOUNS = """State Data Cache Config Status Result Record Message Request Item List Queue Report Order Token Plan Signal Frame
Stock Balance Route Point Level Mode Timer Buffer Event Entry Page""".split()

INTRO_HU = ["Készítsen szekvenciadiagramot az alábbi Java kódrészlet alapján! Ügyeljen a helyes jelölések használatára!",
            "Rajzolja fel a szekvenciadiagramot az alábbi Java kód alapján!",
            "Készítsen szekvenciadiagramot a következő kódrészlet alapján!"]
START_HU = ["A szekvenciadiagram a {c} objektum {m}() metódusának meghívásával kezdődjön!",
            "A diagram a {c} objektum {m}() metódusának meghívásával induljon!",
            "Az interakció a {c} osztály {m}() metódusának meghívásával kezdődik."]
INTRO_EN = ["Create a sequence diagram based on the following Java code!",
            "Draw the sequence diagram for the Java code below!"]
START_EN = ["The sequence diagram starts with calling the {m}() method of the {c} object.",
            "Start the diagram with the {m}() method of {c}."]


def lower_first(s):
    return s[0].lower() + s[1:]


def make(rnd):
    k = rnd.randint(3, 5)
    names = rnd.sample(CLASSES, k)
    cls = []
    for i, n in enumerate(names):
        nm = rnd.randint(2, 5)
        verbs = rnd.sample(VERBS, nm)
        meths = []
        for v in verbs:
            meths.append(v + rnd.choice(NOUNS) if rnd.random() < 0.45 else v)
        meths = list(dict.fromkeys(meths))
        fields = []
        for j in range(i + 1, k):
            if rnd.random() < 0.7 or (not fields and j == i + 1):
                fields.append(j)
        cls.append({"name": n, "methods": meths, "fields": fields, "body": {}})
    entry = cls[0]
    if "start" in entry["methods"]:
        entry["methods"].remove("start")
    entry["methods"].insert(0, "start")
    for ci, c in enumerate(cls):
        for t, m in enumerate(c["methods"]):
            stmts = []
            want = rnd.randint(1, 3) if (ci == 0 and m == "start") or rnd.random() < 0.7 else 0
            for _ in range(want):
                later = list(range(t + 1, len(c["methods"])))
                if rnd.random() < 0.3 and later:
                    u = rnd.choice(later)
                    stmts.append(("self", c["methods"][u], rnd.random() < 0.3))
                elif c["fields"]:
                    f = rnd.choice(c["fields"])
                    tm = rnd.choice(cls[f]["methods"])
                    stmts.append(("field", f, tm))
            wrap = rnd.random()
            if stmts and wrap < 0.18:
                stmts = [("wrap", "if", stmts)]
            elif stmts and wrap < 0.30:
                stmts = [("wrap", "while", stmts)]
            c["body"][m] = stmts
    return cls


def flatten(stmts):
    for s in stmts:
        if s[0] == "wrap":
            for x in flatten(s[2]):
                yield x
        else:
            yield s


def trace(cls, ci, m, out):
    c = cls[ci]
    for s in flatten(c["body"].get(m, [])):
        if s[0] == "self":
            out.append((ci, ci, s[1]))
            trace(cls, ci, s[1], out)
        else:
            out.append((ci, s[1], s[2]))
            trace(cls, s[1], s[2], out)


def java(cls):
    parts = []
    for ci, c in enumerate(cls):
        lines = ["public class %s {" % c["name"]]
        for f in c["fields"]:
            lines.append("  private %s %s;" % (cls[f]["name"], lower_first(cls[f]["name"])))
        if c["fields"]:
            params = ", ".join("%s %s%d" % (cls[f]["name"], lower_first(cls[f]["name"])[:1], n) for n, f in enumerate(c["fields"]))
            lines.append("  public %s(%s) {" % (c["name"], params))
            for n, f in enumerate(c["fields"]):
                lines.append("    this.%s = %s%d;" % (lower_first(cls[f]["name"]), lower_first(cls[f]["name"])[:1], n))
            lines.append("  }")
        for m in c["methods"]:
            body = c["body"].get(m, [])
            lines.append("  public void %s() {" % m)

            def emit(stmts, ind):
                for s in stmts:
                    if s[0] == "self":
                        lines.append(" " * ind + ("this.%s();" % s[1] if s[2] else "%s();" % s[1]))
                    elif s[0] == "field":
                        lines.append(" " * ind + "%s.%s();" % (lower_first(cls[s[1]]["name"]), s[2]))
                    else:
                        cond = "hp > 10" if s[1] == "if" else "counter < 3"
                        lines.append(" " * ind + "%s (%s) {" % (s[1], cond))
                        emit(s[2], ind + 2)
                        lines.append(" " * ind + "}")
            emit(body, 4)
            lines.append("  }")
        lines.append("}")
        parts.append("\n".join(lines))
    return "\n\n".join(parts)


def example(rnd):
    cls = out = None
    for _ in range(60):
        cls = make(rnd)
        out = []
        trace(cls, 0, "start", out)
        if 3 <= len(out) <= 14:
            break
    else:
        return None
    order = []
    for a, b, _ in out:
        for x in (a, b):
            if cls[x]["name"] not in order:
                order.append(cls[x]["name"])
    if len(order) < 2:
        return None
    target = "@sequence\n" + "\n".join("participant: " + n for n in order) + "\n" + \
        "\n".join("%s -> %s : %s" % (cls[a]["name"], cls[b]["name"], m) for a, b, m in out) + "\n"
    hu = rnd.random() < 0.8
    intro = rnd.choice(INTRO_HU if hu else INTRO_EN)
    start = rnd.choice(START_HU if hu else START_EN).format(c=cls[0]["name"], m="start")
    label = "FELADAT" if hu else "TASK"
    desc = "%s\n%s: %s\n%s" % (intro, label, start, java(cls))
    return {"kind": "sequence", "lang": "hu" if hu else "en", "description": desc, "target": target, "domain": "java"}


if __name__ == "__main__":
    out_path, n = sys.argv[1], int(sys.argv[2])
    rnd = random.Random(int(sys.argv[3]) if len(sys.argv) > 3 else 5)
    seen = set()
    with open(out_path, "w", encoding="utf-8") as f:
        k = 0
        while k < n:
            e = example(rnd)
            if e is None or e["description"] in seen:
                continue
            seen.add(e["description"])
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
            k += 1
