#
# QuickUseCaseDiagram 1.0 -- Egy kattintas: hasznalati eset diagram + megnyitas
#
# Applicable on: ModelTree (Package...)
# Author: Claude (Modelio Turbo UX csomag)
#

from org.modelio.api.modelio import Modelio


def uniqueName(base, owner):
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


session = Modelio.getInstance().getModelingSession()
target = elt
if target is not None:
    t = session.createTransaction("Gyors use case diagram")
    try:
        diag = session.getModel().createUseCaseDiagram(uniqueName("HasznalatiEsetek", target), target, None)
        t.commit()
        Modelio.getInstance().getEditionService().openEditor(diag)
    except:
        t.rollback()
        raise
