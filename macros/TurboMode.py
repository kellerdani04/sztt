#
# TurboMode 1.0  --  Billentyuzet-elso UX reteg a Modeliohoz
#
# Description:
#  Bekapcsolja a "Turbo modot": a modell bongeszoben (fa nezet) egyetlen
#  billentyu lenyomasaval diagramot vagy elemet hozhatsz letre a kijelolt
#  elem alatt. A diagram azonnal meg is nyilik, buborek-visszajelzessel.
#
#  Gyorsbillentyuk (a modellfaban, kijelolt elemen):
#    C - Osztalydiagram          U - Hasznalati eset diagram
#    S - Szekvencia diagram      A - Aktivitas diagram
#    T - Allapotgep diagram      D - Telepitesi diagram
#    O - Objektum diagram        N - Uj osztaly
#    P - Uj csomag               E - Uj szereplo (actor)
#    H - Sugo (billentyulista)
#
# Applicable on: barmi (futtasd egyszer a munkamenet elejen)
#
# Author: Claude (Modelio Turbo UX csomag)
#

from org.eclipse.swt import SWT
from org.eclipse.swt.widgets import Display, Listener, Tree, Text, Combo, Shell, Label, ToolTip
from org.eclipse.swt.custom import StyledText, CCombo
from org.eclipse.swt.layout import GridLayout
from org.eclipse.swt.graphics import Color
from java.lang import Runnable
from org.modelio.api.modelio import Modelio
from org.modelio.vcore.smkernel.mapi import MObject
from org.modelio.metamodel.uml.statik import Package, NameSpace
from org.modelio.metamodel.uml.infrastructure import ModelElement

TURBO_KEY = "modelio.turbo.filters"

display = Display.getCurrent()


# ---------------------------------------------------------------- segedek

def getSession():
    try:
        return Modelio.getInstance().getModelingSession()
    except:
        return None


def getTarget():
    """A legutobb kijelolt elem, vagy a projekt gyoker csomagja."""
    el = display.getData("modelio.turbo.lastSelection")
    try:
        if el is not None and not el.isDeleted():
            return el
    except:
        pass
    session = getSession()
    if session is None:
        return None
    try:
        for root in session.getModelRoots():
            if isinstance(root, Package) and root.getStatus().isModifiable():
                return root
    except:
        pass
    return None


def uniqueName(base, owner):
    """base, base_2, base_3... hogy ne legyen nevutkozes."""
    names = {}
    try:
        for d in owner.getProduct():
            names[d.getName()] = 1
    except:
        pass
    try:
        for ch in owner.getOwnedElement():
            names[ch.getName()] = 1
    except:
        pass
    if base not in names:
        return base
    i = 2
    while ("%s_%d" % (base, i)) in names:
        i = i + 1
    return "%s_%d" % (base, i)


class _HideTip(Runnable):
    def __init__(self, tip):
        self.tip = tip

    def run(self):
        try:
            if not self.tip.isDisposed():
                self.tip.setVisible(False)
                self.tip.dispose()
        except:
            pass


def toast(title, msg, error=False):
    try:
        sh = display.getActiveShell()
        if sh is None:
            return
        style = SWT.BALLOON | (error and SWT.ICON_WARNING or SWT.ICON_INFORMATION)
        tip = ToolTip(sh, style)
        tip.setText(title)
        tip.setMessage(msg)
        loc = display.getCursorLocation()
        tip.setLocation(loc.x + 16, loc.y + 16)
        tip.setVisible(True)
        display.timerExec(2600, _HideTip(tip))
    except:
        pass


def openDiagram(diagram):
    try:
        Modelio.getInstance().getEditionService().openEditor(diagram)
    except:
        pass


def navigateTo(element):
    try:
        Modelio.getInstance().getNavigationService().fireNavigate(element)
    except:
        pass


# ------------------------------------------------------- letrehozo muveletek

def mkClassDiagram(model, target):
    name = uniqueName("Osztalydiagram", target)
    return model.createClassDiagram(name, target, None), name, u"Oszt\u00e1lydiagram"


def mkUseCaseDiagram(model, target):
    name = uniqueName("HasznalatiEsetek", target)
    return model.createUseCaseDiagram(name, target, None), name, u"Haszn\u00e1lati eset diagram"


def mkObjectDiagram(model, target):
    name = uniqueName("Objektumdiagram", target)
    return model.createObjectDiagram(name, target, None), name, u"Objektumdiagram"


def mkDeploymentDiagram(model, target):
    name = uniqueName("Telepites", target)
    return model.createDeploymentDiagram(name, target, None), name, u"Telep\u00edt\u00e9si diagram"


def mkSequenceDiagram(model, target):
    name = uniqueName("Szekvencia", target)
    interaction = model.createInteraction()
    interaction.setName(name)
    interaction.setOwner(target)
    diag = model.createSequenceDiagram()
    diag.setName(name)
    diag.setOrigin(interaction)
    return diag, name, u"Szekvencia diagram"


def mkActivityDiagram(model, target):
    name = uniqueName("Aktivitas", target)
    act = model.createActivity()
    act.setName(name)
    act.setOwner(target)
    return model.createActivityDiagram(name, act), name, u"Aktivit\u00e1s diagram"


def mkStateDiagram(model, target):
    name = uniqueName("Allapotgep", target)
    sm = model.createStateMachine()
    sm.setName(name)
    sm.setOwner(target)
    return model.createStateMachineDiagram(name, sm, None), name, u"\u00c1llapotg\u00e9p diagram"


def doCreateDiagram(maker):
    session = getSession()
    if session is None:
        toast(u"Nincs megnyitott projekt", u"Nyiss meg egy projektet el\u0151bb.", True)
        return
    target = getTarget()
    if target is None:
        toast(u"Nincs c\u00e9l", u"Jel\u00f6lj ki egy csomagot a modellf\u00e1ban.", True)
        return
    t = session.createTransaction("Turbo diagram")
    try:
        diag, name, kind = maker(session.getModel(), target)
        t.commit()
        openDiagram(diag)
        toast(u"\u2713 " + kind, name + u"  \u2192  " + target.getName(), False)
    except:
        try:
            t.rollback()
        except:
            pass
        toast(u"Nem siker\u00fclt", u"Ide nem hozhat\u00f3 l\u00e9tre ilyen diagram.\nJel\u00f6lj ki egy csomagot.", True)


def doCreateElement(kind):
    session = getSession()
    if session is None:
        toast(u"Nincs megnyitott projekt", u"Nyiss meg egy projektet el\u0151bb.", True)
        return
    target = getTarget()
    if target is None:
        toast(u"Nincs c\u00e9l", u"Jel\u00f6lj ki egy csomagot a modellf\u00e1ban.", True)
        return
    t = session.createTransaction("Turbo elem")
    try:
        model = session.getModel()
        if kind == "class":
            el = model.createClass(uniqueName("UjOsztaly", target), target)
            label = u"\u00daj oszt\u00e1ly"
        elif kind == "package":
            el = model.createPackage(uniqueName("ujcsomag", target), target)
            label = u"\u00daj csomag"
        else:
            el = model.createActor(uniqueName("UjSzereplo", target), target)
            label = u"\u00daj szerepl\u0151"
        t.commit()
        navigateTo(el)
        toast(u"\u2713 " + label, el.getName() + u"  \u2192  " + target.getName() + u"\n(F2 = \u00e1tnevez\u00e9s)", False)
    except:
        try:
            t.rollback()
        except:
            pass
        toast(u"Nem siker\u00fclt", u"Ide nem hozhat\u00f3 l\u00e9tre ez az elem.\nJel\u00f6lj ki egy csomagot.", True)


# ------------------------------------------------------------------- sugo

HELP_TEXT = (u"  MODELIO TURBO \u2014 gyorsbillenty\u0171k a modellf\u00e1ban  \n"
             u"\n"
             u"  Diagramok (a kijel\u00f6lt elem al\u00e1, azonnal megny\u00edlik):\n"
             u"    C   Oszt\u00e1lydiagram\n"
             u"    U   Haszn\u00e1lati eset diagram\n"
             u"    S   Szekvencia diagram\n"
             u"    A   Aktivit\u00e1s diagram\n"
             u"    T   \u00c1llapotg\u00e9p diagram\n"
             u"    D   Telep\u00edt\u00e9si diagram\n"
             u"    O   Objektumdiagram\n"
             u"\n"
             u"  Elemek:\n"
             u"    N   \u00daj oszt\u00e1ly        P   \u00daj csomag\n"
             u"    E   \u00daj szerepl\u0151       F2  \u00c1tnevez\u00e9s (be\u00e9p\u00edtett)\n"
             u"\n"
             u"  H  \u2014  ez a s\u00fag\u00f3       Esc  \u2014  bez\u00e1r\u00e1s  ")


def showHelp():
    old = display.getData("modelio.turbo.helpShell")
    try:
        if old is not None and not old.isDisposed():
            old.dispose()
            display.setData("modelio.turbo.helpShell", None)
            return
    except:
        pass
    parent = display.getActiveShell()
    if parent is None:
        return
    sh = Shell(parent, SWT.TOOL | SWT.ON_TOP)
    sh.setLayout(GridLayout(1, True))
    bg = Color(display, 32, 34, 48)
    fg = Color(display, 235, 238, 245)
    sh.setBackground(bg)
    lbl = Label(sh, SWT.NONE)
    lbl.setText(HELP_TEXT)
    lbl.setBackground(bg)
    lbl.setForeground(fg)
    sh.pack()
    pb = parent.getBounds()
    sb = sh.getBounds()
    sh.setLocation(pb.x + (pb.width - sb.width) / 2, pb.y + (pb.height - sb.height) / 2)

    class _CloseOnDeactivate(Listener):
        def handleEvent(self, ev):
            try:
                if not sh.isDisposed():
                    sh.dispose()
                display.setData("modelio.turbo.helpShell", None)
            except:
                pass

    sh.addListener(SWT.Deactivate, _CloseOnDeactivate())
    lbl.addListener(SWT.MouseDown, _CloseOnDeactivate())
    sh.open()
    display.setData("modelio.turbo.helpShell", sh)


# ------------------------------------------------------------- esemenyszurok

class SelectionTracker(Listener):
    """Megjegyzi az utoljara kijelolt modellelemet a fa nezetekben."""

    def handleEvent(self, ev):
        try:
            item = ev.item
            if item is None:
                return
            data = item.getData()
            if isinstance(data, MObject):
                display.setData("modelio.turbo.lastSelection", data)
        except:
            pass


ACTIONS = {}
ACTIONS[ord('c')] = lambda: doCreateDiagram(mkClassDiagram)
ACTIONS[ord('u')] = lambda: doCreateDiagram(mkUseCaseDiagram)
ACTIONS[ord('s')] = lambda: doCreateDiagram(mkSequenceDiagram)
ACTIONS[ord('a')] = lambda: doCreateDiagram(mkActivityDiagram)
ACTIONS[ord('t')] = lambda: doCreateDiagram(mkStateDiagram)
ACTIONS[ord('d')] = lambda: doCreateDiagram(mkDeploymentDiagram)
ACTIONS[ord('o')] = lambda: doCreateDiagram(mkObjectDiagram)
ACTIONS[ord('n')] = lambda: doCreateElement("class")
ACTIONS[ord('p')] = lambda: doCreateElement("package")
ACTIONS[ord('e')] = lambda: doCreateElement("actor")
ACTIONS[ord('h')] = showHelp


class TurboKeyFilter(Listener):
    """Egybetus gyorsbillentyuk, csak a modellfa fokuszaban."""

    def handleEvent(self, ev):
        try:
            # Esc: sugo bezarasa barhol
            if ev.keyCode == SWT.ESC:
                old = display.getData("modelio.turbo.helpShell")
                if old is not None and not old.isDisposed():
                    old.dispose()
                    display.setData("modelio.turbo.helpShell", None)
                return
            # csak modositok nelkul
            if (ev.stateMask & (SWT.CTRL | SWT.ALT | SWT.COMMAND | SWT.SHIFT)) != 0:
                return
            w = ev.widget
            # csak fa nezetben (szovegmezoben soha!)
            if not isinstance(w, Tree):
                return
            if isinstance(w, (Text, StyledText, Combo, CCombo)):
                return
            ch = ev.character
            if isinstance(ch, int):
                if ch <= 0:
                    return
                c = unichr(ch)
            else:
                c = unicode(ch)
            c = c.lower()
            if len(c) != 1:
                return
            key = ord(c)
            action = ACTIONS.get(key)
            if action is None:
                return
            ev.doit = False
            ev.type = SWT.NONE
            action()
        except:
            pass


# -------------------------------------------------------------- telepites

existing = display.getData(TURBO_KEY)
if existing is not None:
    # mar fut -> kikapcsolas (toggle)
    try:
        for (etype, lst) in existing:
            display.removeFilter(etype, lst)
    except:
        pass
    display.setData(TURBO_KEY, None)
    display.setData("modelio.turbo.lastSelection", None)
    toast(u"Turbo m\u00f3d KI", u"A gyorsbillenty\u0171k kikapcsolva.", False)
else:
    tracker = SelectionTracker()
    keys = TurboKeyFilter()
    display.addFilter(SWT.Selection, tracker)
    display.addFilter(SWT.KeyDown, keys)
    display.setData(TURBO_KEY, [(SWT.Selection, tracker), (SWT.KeyDown, keys)])
    # induljon a mostani kijelolessel
    try:
        if elt is not None:
            display.setData("modelio.turbo.lastSelection", elt)
    except:
        pass
    toast(u"\u26a1 Turbo m\u00f3d BE", u"Kattints a modellf\u00e1ba, \u00e9s nyomj egy bet\u0171t:\nC=oszt\u00e1lydiagram  U=use case  S=szekvencia\nN=\u00faj oszt\u00e1ly  P=csomag  H=s\u00fag\u00f3", False)
