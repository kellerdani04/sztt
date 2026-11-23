#
# TextToUML 1.0  --  Szovegbol UML modell + kesz osztalydiagram
#
# Description:
#  PlantUML/Mermaid stilusu gyors bevitel: beirod szovegesen az osztalyokat,
#  attributumokat, muveleteket es kapcsolatokat, a makro pedig felepiti a
#  modellt ES general egy elrendezett osztalydiagramot, amit meg is nyit.
#
#  Szintaxis (soronkent):
#    Szemely                      <- uj osztaly
#      nev: String                <- attributum (behuzva!)
#      kor: int
#      +koszon(): String          <- muvelet ( () jelzi), +/-/# lathatosag
#    Hallgato -> Szemely          <- oroklodes
#    Szemely - Cim : lakik        <- asszociacio (szerepnevvel)
#    # megjegyzes                 <- komment sor
#
# Applicable on: Package
#
# Author: Claude (Modelio Turbo UX csomag)
#

from org.eclipse.swt import SWT
from org.eclipse.swt.widgets import Display, Shell, Label, Text, Button, Listener
from org.eclipse.swt.layout import GridLayout, GridData
from org.eclipse.swt.graphics import Font
from org.modelio.api.modelio import Modelio
from org.modelio.metamodel.uml.statik import Package, VisibilityMode

display = Display.getCurrent()

EXAMPLE = (u"Szemely\n"
           u"  nev: String\n"
           u"  kor: int\n"
           u"  +bemutatkozik(): String\n"
           u"Hallgato\n"
           u"  neptunKod: String\n"
           u"Cim\n"
           u"  varos: String\n"
           u"Hallgato -> Szemely\n"
           u"Szemely - Cim : lakcim\n")

HINT = (u"Soronk\u00e9nt egy elem.  Oszt\u00e1ly: a neve.  Tag: beh\u00fazva, pl.  nev: String\n"
        u"M\u0171velet: z\u00e1r\u00f3jellel, pl.  +koszon(): String      \u00d6r\u00f6kl\u00e9s:  A -> B\n"
        u"Asszoci\u00e1ci\u00f3:  A - B : szerepn\u00e9v          Komment:  # sz\u00f6veg")


# ------------------------------------------------------------------ dialog

def askText():
    parent = display.getActiveShell()
    sh = Shell(parent, SWT.DIALOG_TRIM | SWT.APPLICATION_MODAL | SWT.RESIZE)
    sh.setText(u"Sz\u00f6veg \u2192 UML (Turbo)")
    sh.setLayout(GridLayout(2, False))

    hint = Label(sh, SWT.NONE)
    hint.setText(HINT)
    gd = GridData(SWT.FILL, SWT.TOP, True, False)
    gd.horizontalSpan = 2
    hint.setLayoutData(gd)

    txt = Text(sh, SWT.MULTI | SWT.BORDER | SWT.V_SCROLL | SWT.H_SCROLL)
    txt.setText(EXAMPLE)
    gd = GridData(SWT.FILL, SWT.FILL, True, True)
    gd.horizontalSpan = 2
    gd.widthHint = 460
    gd.heightHint = 300
    txt.setLayoutData(gd)
    try:
        txt.setFont(Font(display, "Consolas", 10, SWT.NORMAL))
    except:
        pass

    result = [None]

    ok = Button(sh, SWT.PUSH)
    ok.setText(u"L\u00e9trehoz\u00e1s")
    ok.setLayoutData(GridData(SWT.END, SWT.CENTER, True, False))
    cancel = Button(sh, SWT.PUSH)
    cancel.setText(u"M\u00e9gse")
    cancel.setLayoutData(GridData(SWT.END, SWT.CENTER, False, False))

    class OkL(Listener):
        def handleEvent(self, ev):
            result[0] = txt.getText()
            sh.dispose()

    class CancelL(Listener):
        def handleEvent(self, ev):
            sh.dispose()

    ok.addListener(SWT.Selection, OkL())
    cancel.addListener(SWT.Selection, CancelL())
    sh.setDefaultButton(ok)

    sh.pack()
    if parent is not None:
        pb = parent.getBounds()
        sb = sh.getBounds()
        sh.setLocation(pb.x + (pb.width - sb.width) / 2, pb.y + (pb.height - sb.height) / 2)
    sh.open()
    while not sh.isDisposed():
        if not display.readAndDispatch():
            display.sleep()
    return result[0]


# ------------------------------------------------------------------ parser

def parse(text):
    classes = []      # [name, [members]]  sorrendben
    byname = {}
    inherits = []     # (child, parent)
    assocs = []       # (a, b, role)
    for raw in text.replace("\r", "").split("\n"):
        if not raw.strip():
            continue
        line = raw.strip()
        if line.startswith("#"):
            continue
        indented = raw[0] in (" ", "\t")
        if "->" in line and not indented:
            a, b = line.split("->", 1)
            inherits.append((a.strip(), b.strip()))
        elif (" - " in line) and not indented:
            rest = line
            role = ""
            if ":" in rest:
                rest, role = rest.rsplit(":", 1)
                role = role.strip()
            a, b = rest.split(" - ", 1)
            assocs.append((a.strip(), b.strip(), role))
        elif indented:
            if classes:
                classes[-1][1].append(line)
        else:
            name = line
            for kw in ("class ", "osztaly ", u"oszt\u00e1ly "):
                if name.lower().startswith(kw):
                    name = name[len(kw):].strip()
            if name and name not in byname:
                entry = [name, []]
                classes.append(entry)
                byname[name] = entry
    return classes, inherits, assocs


def parseMember(m):
    """ '+nev: Tipus' vagy '+muvelet(): Tipus' -> (vis, isOp, nev, tipusnev) """
    vis = None
    if m[0] in "+-#":
        vis = {"+": VisibilityMode.PUBLIC, "-": VisibilityMode.PRIVATE, "#": VisibilityMode.PROTECTED}[m[0]]
        m = m[1:].strip()
    isOp = "(" in m
    typename = ""
    if isOp:
        name = m.split("(", 1)[0].strip()
        after = m.split(")", 1)
        if len(after) > 1 and ":" in after[1]:
            typename = after[1].split(":", 1)[1].strip()
    else:
        if ":" in m:
            name, typename = m.split(":", 1)
            name = name.strip()
            typename = typename.strip()
        else:
            name = m
    return vis, isOp, name, typename


TYPE_ALIASES = {
    "string": "STRING", "str": "STRING", "szoveg": "STRING",
    "int": "INTEGER", "integer": "INTEGER", "egesz": "INTEGER",
    "float": "FLOAT", "double": "FLOAT", "real": "FLOAT",
    "bool": "BOOLEAN", "boolean": "BOOLEAN", "logikai": "BOOLEAN",
    "date": "DATE", "datum": "DATE",
    "char": "CHAR", "long": "LONG", "byte": "BYTE",
}


def resolveType(model, typename, created):
    if not typename:
        return None
    if typename in created:
        return created[typename]
    alias = TYPE_ALIASES.get(typename.lower())
    if alias:
        try:
            types = model.getUmlTypes()
            return getattr(types, "get" + alias)()
        except:
            return None
    return None


# ------------------------------------------------------------------ build

def build(target, text):
    session = Modelio.getInstance().getModelingSession()
    model = session.getModel()
    classes, inherits, assocs = parse(text)
    if not classes:
        return None, 0

    created = {}
    t = session.createTransaction("Szoveg -> UML")
    try:
        for name, members in classes:
            cl = model.createClass(name, target)
            created[name] = cl
        for name, members in classes:
            cl = created[name]
            for m in members:
                vis, isOp, mname, typename = parseMember(m)
                mtype = resolveType(model, typename, created)
                if isOp:
                    op = model.createOperation(mname, cl)
                    if vis is not None:
                        op.setVisibility(vis)
                    if mtype is not None:
                        model.createReturnParameter("", mtype, op)
                else:
                    att = model.createAttribute(mname, mtype, cl)
                    if vis is not None:
                        att.setVisibility(vis)
        for child, parent in inherits:
            if child in created and parent in created:
                model.createGeneralization(created[child], created[parent])
        for a, b, role in assocs:
            if a in created and b in created:
                model.createAssociation(created[a], created[b], role or "")

        # diagram + racs-elrendezes
        diag = model.createClassDiagram(uniqueDiagName(target), target, None)
        t.commit()
    except:
        try:
            t.rollback()
        except:
            pass
        raise

    try:
        handle = Modelio.getInstance().getDiagramService().getDiagramHandle(diag)
        i = 0
        for name, members in classes:
            x = 60 + (i % 3) * 260
            y = 50 + (i // 3) * 200
            handle.unmask(created[name], x, y)
            i = i + 1
        handle.save()
        handle.close()
    except:
        pass
    try:
        Modelio.getInstance().getEditionService().openEditor(diag)
    except:
        pass
    return diag, len(classes)


def uniqueDiagName(owner):
    base = "Attekintes"
    names = {}
    try:
        for d in owner.getProduct():
            names[d.getName()] = 1
    except:
        pass
    if base not in names:
        return base
    i = 2
    while ("%s_%d" % (base, i)) in names:
        i = i + 1
    return "%s_%d" % (base, i)


# ------------------------------------------------------------------- main

def pickTarget():
    try:
        if elt is not None and isinstance(elt, Package):
            return elt
    except:
        pass
    try:
        session = Modelio.getInstance().getModelingSession()
        for root in session.getModelRoots():
            if isinstance(root, Package) and root.getStatus().isModifiable():
                return root
    except:
        pass
    return None


target = pickTarget()
if target is None:
    from org.eclipse.jface.dialogs import MessageDialog
    MessageDialog.openWarning(display.getActiveShell(), u"Sz\u00f6veg \u2192 UML",
                              u"Jel\u00f6lj ki egy csomagot a modellf\u00e1ban!")
else:
    text = askText()
    if text:
        build(target, text)
        # kesz: a diagram mar nyitva van, nem zavarunk tovabbi ablakkal
