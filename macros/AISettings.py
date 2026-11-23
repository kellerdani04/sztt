#
# AISettings 1.0 -- AI-szolgaltato beallitasa (API-kulcs vagy helyi modell)
#
# Description:
#  Itt allitod be, melyik AI-t hasznalja a "Leiras - UML" makro az "AI elemzes"
#  gombnal: Anthropic (Claude) API-kulcssal, vagy OpenAI-kompatibilis (helyi)
#  vegponttal (Ollama, llama.cpp, LM Studio). A kulcsot Windows DPAPI-val
#  titkositva menti, csak a te Windows-fiokod tudja visszafejteni.
#
# Applicable on: barmi
#
# Author: Claude (Modelio Turbo UX csomag)
#

import os
from org.eclipse.swt import SWT
from org.eclipse.swt.widgets import Display, Shell, Label, Text, Button, Listener, Combo
from org.eclipse.swt.layout import GridLayout, GridData
from java.lang import System

display = Display.getCurrent()

_p = os.path.join(System.getProperty("user.home"), ".modelio", "5.4", "macros", "ai_common.py")
ai = {}
execfile(_p, ai)

PROVIDERS = ai["PROVIDERS"]
DEFAULTS = ai["DEFAULTS"]

base = ai["load_settings"]()
state = {"prev": base["provider"], "busy": False}


def idx_of(provider):
    for i, p in enumerate(PROVIDERS):
        if p[0] == provider:
            return i
    return 0


parent = display.getActiveShell()
sh = Shell(parent, SWT.DIALOG_TRIM | SWT.APPLICATION_MODAL)
sh.setText(u"AI be\u00e1ll\u00edt\u00e1sok (Turbo)")
sh.setLayout(GridLayout(2, False))


def label(text):
    l = Label(sh, SWT.NONE)
    l.setText(text)
    l.setLayoutData(GridData(SWT.BEGINNING, SWT.CENTER, False, False))
    return l


def field(style=SWT.BORDER):
    t = Text(sh, style)
    gd = GridData(SWT.FILL, SWT.CENTER, True, False)
    gd.widthHint = 360
    t.setLayoutData(gd)
    return t


label(u"Szolg\u00e1ltat\u00f3:")
combo = Combo(sh, SWT.READ_ONLY)
for k, name in PROVIDERS:
    combo.add(name)
combo.select(idx_of(base["provider"]))
combo.setLayoutData(GridData(SWT.FILL, SWT.CENTER, True, False))

label(u"V\u00e9gpont (URL):")
url = field()
url.setText(base["base_url"] or DEFAULTS[base["provider"]][0])

label(u"Modell:")
model = field()
model.setText(base["model"] or DEFAULTS[base["provider"]][1])

label(u"API-kulcs:")
key = field(SWT.BORDER | SWT.PASSWORD)

note = Label(sh, SWT.WRAP)
gd = GridData(SWT.FILL, SWT.TOP, True, False)
gd.horizontalSpan = 2
gd.widthHint = 460
note.setLayoutData(gd)
note.setText((u"A kulcs Windows DPAPI-val titkos\u00edtva ker\u00fcl ment\u00e9sre (csak ez a Windows-fi\u00f3k fejti vissza). " if ai["IS_WIN"] else
              u"A kulcs base64-k\u00f3dolva, csak a te felhaszn\u00e1l\u00f3dnak olvashat\u00f3 f\u00e1jlban t\u00e1rol\u00f3dik (nem titkos\u00edt\u00e1s). ") +
             u"Hagyd \u00fcresen, ha a mentett kulcsot meg akarod tartani. Helyi modellhez (Ollama, llama.cpp) nem kell kulcs. "
             u"Figyelem: az AI elemz\u00e9sn\u00e9l a le\u00edr\u00e1s sz\u00f6vege a be\u00e1ll\u00edtott szolg\u00e1ltat\u00f3hoz ker\u00fcl.")

status = Label(sh, SWT.WRAP)
gd = GridData(SWT.FILL, SWT.TOP, True, False)
gd.horizontalSpan = 2
gd.widthHint = 460
status.setLayoutData(gd)


def refresh_status():
    cur = ai["load_settings"]()
    if cur["key_enc"]:
        status.setText(u"Mentett kulcs: van.")
    else:
        status.setText(u"Mentett kulcs: nincs.")


refresh_status()

btnClear = Button(sh, SWT.PUSH)
btnClear.setText(u"Mentett kulcs t\u00f6rl\u00e9se")
btnClear.setLayoutData(GridData(SWT.BEGINNING, SWT.CENTER, False, False))
btnTest = Button(sh, SWT.PUSH)
btnTest.setText(u"Kapcsolat tesztel\u00e9se")
btnTest.setLayoutData(GridData(SWT.END, SWT.CENTER, True, False))

btnSave = Button(sh, SWT.PUSH)
btnSave.setText(u"Ment\u00e9s")
btnSave.setLayoutData(GridData(SWT.END, SWT.CENTER, True, False))
btnClose = Button(sh, SWT.PUSH)
btnClose.setText(u"Bez\u00e1r\u00e1s")
btnClose.setLayoutData(GridData(SWT.END, SWT.CENTER, False, False))
sh.setDefaultButton(btnSave)


def current():
    s = ai["load_settings"]()
    s["provider"] = PROVIDERS[combo.getSelectionIndex()][0]
    s["base_url"] = url.getText().strip()
    s["model"] = model.getText().strip()
    return s


class ProviderChanged(Listener):
    def handleEvent(self, ev):
        new = PROVIDERS[combo.getSelectionIndex()][0]
        old = state["prev"]
        if url.getText().strip() in ("", DEFAULTS[old][0]):
            url.setText(DEFAULTS[new][0])
        if model.getText().strip() in ("", DEFAULTS[old][1]):
            model.setText(DEFAULTS[new][1])
        state["prev"] = new


class DoTest(Listener):
    def handleEvent(self, ev):
        if state["busy"]:
            return
        s = current()
        typed = key.getText()
        state["busy"] = True
        btnTest.setEnabled(False)
        status.setText(u"Tesztel\u00e9s...")

        def work():
            k = typed if typed else None
            return ai["complete"](s, "Reply with the single word OK.", "ping", key=k, max_tokens=16, timeout_ms=30000)

        def done(ok, res):
            state["busy"] = False
            if sh.isDisposed():
                return
            btnTest.setEnabled(True)
            if ok:
                status.setText(u"Kapcsolat rendben. V\u00e1lasz: " + res.strip()[:60])
            else:
                status.setText(u"Hiba: " + res)

        ai["run_async"](display, work, done)


class DoSave(Listener):
    def handleEvent(self, ev):
        s = current()
        typed = key.getText()
        try:
            if typed:
                s["key_enc"] = ai["protect"](typed)
            ai["save_settings"](s)
            key.setText(u"")
            refresh_status()
            status.setText(status.getText() + u"  Be\u00e1ll\u00edt\u00e1sok mentve.")
        except:
            status.setText(u"Ment\u00e9si hiba: " + ai["_exc_text"]())


class DoClear(Listener):
    def handleEvent(self, ev):
        s = ai["load_settings"]()
        s["key_enc"] = ""
        ai["save_settings"](s)
        refresh_status()


class DoClose(Listener):
    def handleEvent(self, ev):
        sh.dispose()


combo.addListener(SWT.Selection, ProviderChanged())
btnTest.addListener(SWT.Selection, DoTest())
btnSave.addListener(SWT.Selection, DoSave())
btnClear.addListener(SWT.Selection, DoClear())
btnClose.addListener(SWT.Selection, DoClose())

sh.pack()
if parent is not None:
    pb = parent.getBounds()
    sb = sh.getBounds()
    sh.setLocation(pb.x + (pb.width - sb.width) / 2, pb.y + (pb.height - sb.height) / 2)
sh.open()
while not sh.isDisposed():
    if not display.readAndDispatch():
        display.sleep()
