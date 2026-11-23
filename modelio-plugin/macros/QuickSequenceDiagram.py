#
# QuickSequenceDiagram 1.0 -- Egy kattintas: szekvencia diagram + megnyitas
#
# Applicable on: NameSpace (Package, Class, UseCase...)
# Author: Claude (Modelio Turbo UX csomag)
#

from org.modelio.api.modelio import Modelio


def uniqueName(base, owner):
    names = {}
    try:
        for d in owner.getProduct():
            names[d.getName()] = 1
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


session = Modelio.getInstance().getModelingSession()
target = elt
if target is not None:
    t = session.createTransaction("Gyors szekvencia diagram")
    try:
        model = session.getModel()
        name = uniqueName("Szekvencia", target)
        interaction = model.createInteraction()
        interaction.setName(name)
        interaction.setOwner(target)
        diag = model.createSequenceDiagram()
        diag.setName(name)
        diag.setOrigin(interaction)
        t.commit()
        Modelio.getInstance().getEditionService().openEditor(diag)
    except:
        t.rollback()
        raise
