#
# GenerateAccessors 1.0 -- Getter/setter generalas a kijelolt osztaly(ok) attributumaihoz
#
# Description:
#  Minden attributumhoz legeneralja a getXxx() es setXxx(value) muveleteket,
#  helyes tipusokkal. A mar letezoket kihagyja, tobbszor is futtathato.
#
# Applicable on: Class
# Author: Claude (Modelio Turbo UX csomag)
#

from org.modelio.api.modelio import Modelio
from org.modelio.metamodel.uml.statik import Class, VisibilityMode


def cap(s):
    if not s:
        return s
    return s[0].upper() + s[1:]


def existingOps(clazz):
    names = {}
    for op in clazz.getOwnedOperation():
        names[op.getName()] = 1
    return names


def generate(model, clazz):
    count = 0
    ops = existingOps(clazz)
    for att in clazz.getOwnedAttribute():
        n = att.getName()
        atype = att.getType()
        getter = "get" + cap(n)
        setter = "set" + cap(n)
        if getter not in ops:
            op = model.createOperation(getter, clazz)
            op.setVisibility(VisibilityMode.PUBLIC)
            if atype is not None:
                model.createReturnParameter("", atype, op)
            count = count + 1
        if setter not in ops:
            op = model.createOperation(setter, clazz)
            op.setVisibility(VisibilityMode.PUBLIC)
            model.createIOParameter("value", atype, op)
            count = count + 1
    return count


session = Modelio.getInstance().getModelingSession()
targets = []
try:
    for el in elements:
        if isinstance(el, Class):
            targets.append(el)
except:
    pass

if targets:
    t = session.createTransaction("Getter/setter generalas")
    try:
        total = 0
        for clazz in targets:
            total = total + generate(session.getModel(), clazz)
        t.commit()
    except:
        t.rollback()
        raise
