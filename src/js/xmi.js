// XMI 2.1 csere (Modelio-kompatibilis UML2 dialektus): export a projekt osszes diagramjabol, import Modelio
// (es mas UML2 XMI-t ado eszkoz) fajljaibol. Az exportalt fajlban minden diagram mellett egy "UMLStudio" jelolesu
// eAnnotations orzi az elrendezest, igy a sajat fajl visszaolvasva ugyanugy nez ki; idegen fajl automatikus elrendezest kap.
import { newProject, newDiagram, makeNode, makeEdge, NODE_KINDS, PIN_KINDS, ASSOC_KINDS, aggOf, syncAssocKind, normalizeProject, memberMods, canHost, uid, splitTransition, joinTransition, splitFlow, joinFlow, createdBy } from './model.js';
import { parseAttr, parseOp, parseParams, lines, splitInstance, joinInstance } from './members.js';
import { layoutNode, fragmentParts } from './render.js';
import { autoLayout } from './layout.js';

// ---------------------------------------------------------------- XML olvaso / iro
const XML_ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
function xmlDecode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#'
    ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    : (XML_ENT[e.toLowerCase()] !== undefined ? XML_ENT[e.toLowerCase()] : m));
}
function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;').replace(/\t/g, '&#9;'); }

// egyszeru XML-elemzo: { tag, attrs, kids, text }
export function parseXml(src) {
  src = String(src || '').replace(/^﻿/, '');
  const root = { tag: '#doc', attrs: {}, kids: [], text: '' }, stack = [root];
  const lineAt = p => src.slice(0, p).split('\n').length;
  const START = /<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y, ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i), top = stack[stack.length - 1];
    if (lt < 0) { top.text += xmlDecode(src.slice(i)); break; }
    if (lt > i) top.text += xmlDecode(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt); if (e < 0) throw new Error('Hibás XML: lezáratlan megjegyzés.'); i = e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); if (e < 0) throw new Error('Hibás XML: lezáratlan CDATA.'); top.text += src.slice(lt + 9, e); i = e + 3; continue; }
    if (src.startsWith('<?', lt) || src.startsWith('<!', lt)) { const e = src.indexOf('>', lt); if (e < 0) break; i = e + 1; continue; }
    if (src[lt + 1] === '/') {
      const e = src.indexOf('>', lt), tag = src.slice(lt + 2, e).trim(), cur = stack.pop();
      if (e < 0 || !cur || cur === root || cur.tag !== tag) throw new Error('Hibás XML a(z) ' + lineAt(lt) + '. sorban: váratlan </' + tag + '>.');
      i = e + 1; continue;
    }
    START.lastIndex = lt;
    const m = START.exec(src);
    if (!m) throw new Error('Hibás XML a(z) ' + lineAt(lt) + '. sorban.');
    const attrs = {};
    let a;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(m[2]))) attrs[a[1]] = xmlDecode(a[2] !== undefined ? a[2] : a[3]);
    const node = { tag: m[1], attrs, kids: [], text: '' };
    top.kids.push(node);
    if (!m[3]) stack.push(node);
    i = START.lastIndex;
  }
  if (stack.length !== 1) throw new Error('Hibás XML: lezáratlan elem (' + stack[stack.length - 1].tag + ').');
  const el = root.kids[0];
  if (!el) throw new Error('Üres XML-fájl.');
  return el;
}
function xe(tag, attrs, kids) { return { tag, attrs: attrs || {}, kids: kids || [], text: '' }; }
function xmlWrite(n, ind) {
  ind = ind || '';
  const at = Object.entries(n.attrs).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false).map(([k, v]) => ' ' + k + '="' + xmlEsc(v === true ? 'true' : v) + '"').join('');
  if (!n.kids.length && !n.text) return ind + '<' + n.tag + at + '/>';
  if (!n.kids.length) return ind + '<' + n.tag + at + '>' + xmlEsc(n.text).replace(/&#10;/g, '\n') + '</' + n.tag + '>';
  return ind + '<' + n.tag + at + '>\n' + n.kids.map(k => xmlWrite(k, ind + '  ')).join('\n') + '\n' + ind + '</' + n.tag + '>';
}

// ---------------------------------------------------------------- kozos segedek
const XT = n => n.attrs['xmi:type'] || '';
const XID = n => n.attrs['xmi:id'] || n.attrs.id || '';
const VIS_OUT = { '+': 'public', '-': 'private', '#': 'protected', '~': 'package' };
const VIS_IN = { public: '+', private: '-', protected: '#', package: '~' };
const PRIM = { int: 'Integer', integer: 'Integer', long: 'Integer', short: 'Integer', byte: 'Integer', bool: 'Boolean', boolean: 'Boolean', string: 'String', str: 'String', char: 'String',
  // (a valos tipusok kimaradnak: az UML2 3.0 konyvtaraban nincs Real, a Modelio elvesztene a tipust; helyi PrimitiveType lesz beloluk)
  unlimitednatural: 'UnlimitedNatural' };
const PRIM_BACK = { Integer: 'int', Boolean: 'boolean', String: 'String', Real: 'double', UnlimitedNatural: 'UnlimitedNatural' };
const SORT_OUT = { sync: 'synchCall', async: 'asynchCall', reply: 'reply', create: 'createMessage', destroy: 'deleteMessage' };
const SORT_IN = { synchCall: 'sync', asynchCall: 'async', asynchSignal: 'async', reply: 'reply', createMessage: 'create', deleteMessage: 'destroy' };
const ACT_OUT = { action: 'uml:OpaqueAction', callBehavior: 'uml:CallBehaviorAction', sendSignal: 'uml:SendSignalAction', acceptEvent: 'uml:AcceptEventAction', timeEvent: 'uml:AcceptEventAction',
  initial: 'uml:InitialNode', final: 'uml:ActivityFinalNode', flowfinal: 'uml:FlowFinalNode', object: 'uml:CentralBufferNode', centralBuffer: 'uml:CentralBufferNode',
  dataStore: 'uml:DataStoreNode', activityParameter: 'uml:ActivityParameterNode' };
const ACT_IN = { OpaqueAction: 'action', CallBehaviorAction: 'callBehavior', CallOperationAction: 'action', SendSignalAction: 'sendSignal', BroadcastSignalAction: 'sendSignal', AcceptEventAction: 'acceptEvent',
  AcceptCallAction: 'acceptEvent', InitialNode: 'initial', ActivityFinalNode: 'final', FlowFinalNode: 'flowfinal', DecisionNode: 'decision', MergeNode: 'decision', ForkNode: 'bar', JoinNode: 'bar',
  CentralBufferNode: 'centralBuffer', DataStoreNode: 'dataStore', ActivityParameterNode: 'activityParameter', ObjectNode: 'object', ExpansionRegion: 'expansionRegion', ExpansionNode: 'expansionNode' };
const mid2 = n => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
const xInside = (f, n) => { const c = mid2(n); return f !== n && c.x > f.x && c.x < f.x + f.w && c.y > f.y && c.y < f.y + f.h; };
// a legkisebb tartalmazo keret a megadott fajtakbol
function frameOf(diag, n, kinds) {
  return diag.nodes.filter(f => kinds.includes(f.kind) && xInside(f, n)).sort((p, q) => p.w * p.h - q.w * q.h)[0] || null;
}
function multParts(m) {
  const t = String(m || '').trim();
  if (!t) return null;
  const [lo, up] = t.includes('..') ? t.split('..').map(s => s.trim()) : [t, t];
  return { lo: lo === '*' ? '0' : lo, up };
}
function multEls(kids, m, ids) {
  const p = multParts(m);
  if (!p) return;
  kids.push(xe('lowerValue', { 'xmi:type': 'uml:LiteralInteger', 'xmi:id': ids(), value: p.lo === '0' ? '' : p.lo }));
  kids.push(xe('upperValue', { 'xmi:type': 'uml:LiteralUnlimitedNatural', 'xmi:id': ids(), value: p.up }));
}
const unbr = s => String(s || '').trim().replace(/^\[\s*|\s*\]$/g, '');
const guardOf = label => { const m = /\[([^\]]*)\]/.exec(String(label || '')); return m ? m[1].trim() : ''; };
// ---------------------------------------------------------------- EXPORT
export function exportXMI(project) {
  let seq = 0;
  const ids = () => '_u' + (++seq).toString(36);
  const classByName = new Map();
  for (const d of project.diagrams) if (d.type === 'class') for (const n of d.nodes) if (['class', 'interface', 'enum', 'datatype'].includes(n.kind) && String(n.name || '').trim() && !classByName.has(n.name.trim())) classByName.set(n.name.trim(), n.id);
  const localPrims = new Map();
  const model = xe('uml:Model', { 'xmi:version': '2.1', 'xmlns:xmi': 'http://schema.omg.org/spec/XMI/2.1', 'xmlns:uml': 'http://www.eclipse.org/uml2/3.0.0/UML', 'xmi:id': ids(), name: project.name || 'Model' });
  model.kids.push(xe('eAnnotations', { 'xmi:id': ids(), source: 'Objing' }, [xe('contents', { 'xmi:type': 'uml:Property', 'xmi:id': ids(), name: 'exporterVersion' }, [xe('defaultValue', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: '3.0.0' })])]));
  // tipushivatkozas: sajat osztaly id-je, UML primitiv tipus, vagy helyi PrimitiveType
  const typeRef = (name, attrs, kids) => {
    const t = String(name || '').trim();
    if (!t) return;
    if (classByName.has(t)) { attrs.type = classByName.get(t); return; }
    const p = PRIM[t.toLowerCase()];
    if (p) { kids.push(xe('type', { 'xmi:type': 'uml:PrimitiveType', href: 'pathmap://UML_LIBRARIES/UMLPrimitiveTypes.library.uml#' + p })); return; }
    if (!localPrims.has(t)) localPrims.set(t, ids());
    attrs.type = localPrims.get(t);
  };
  const events = new Map();
  const eventRef = name => { if (!events.has(name)) events.set(name, ids()); return events.get(name); };
  const annot = (d) => xe('eAnnotations', { 'xmi:id': ids(), source: 'UMLStudio' }, [xe('details', { 'xmi:id': ids(), key: 'diagram', value: JSON.stringify(d) })]);
  const comments = (d, owner) => {
    for (const n of d.nodes) {
      if (n.kind !== 'note' && n.kind !== 'constraint') continue;
      const linked = d.edges.filter(e => e.kind === 'noteLink' && (e.from === n.id || e.to === n.id)).map(e => e.from === n.id ? e.to : e.from);
      if (n.kind === 'note') owner.kids.push(xe('ownedComment', { 'xmi:id': n.id, annotatedElement: linked.join(' ') }, [Object.assign(xe('body'), { text: String(n.text || '') })]));
      else owner.kids.push(xe('ownedRule', { 'xmi:type': 'uml:Constraint', 'xmi:id': n.id, name: n.name || '', constrainedElement: linked.join(' ') },
        [xe('specification', { 'xmi:type': 'uml:OpaqueExpression', 'xmi:id': ids() }, [Object.assign(xe('body'), { text: String(n.text || '').trim().replace(/^\{|\}$/g, '') })])]));
    }
  };

  for (const d of project.diagrams) {
    let owner;
    if (d.type === 'class' || d.type === 'usecase') {
      owner = xe('packagedElement', { 'xmi:type': 'uml:Package', 'xmi:id': d.id, name: d.name });
      (d.type === 'class' ? exportClass : exportUseCase)(d, owner);
    } else if (d.type === 'state') { owner = xe('packagedElement', { 'xmi:type': 'uml:StateMachine', 'xmi:id': d.id, name: d.name }); exportState(d, owner); }
    else if (d.type === 'activity') { owner = xe('packagedElement', { 'xmi:type': 'uml:Activity', 'xmi:id': d.id, name: d.name }); exportActivity(d, owner); }
    else { owner = xe('packagedElement', { 'xmi:type': 'uml:Interaction', 'xmi:id': d.id, name: d.name }); exportSequence(d, owner); }
    comments(d, owner);
    owner.kids.unshift(annot(d));
    model.kids.push(owner);
  }
  for (const [name, id] of events) model.kids.push(xe('packagedElement', { 'xmi:type': 'uml:SignalEvent', 'xmi:id': id, name }));
  for (const [name, id] of localPrims) model.kids.push(xe('packagedElement', { 'xmi:type': 'uml:PrimitiveType', 'xmi:id': id, name }));
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + xmlWrite(model) + '\n';

  // ---------------- osztalydiagram
  function exportClass(d, pkg) {
    const byId = new Map(d.nodes.map(n => [n.id, n])), els = new Map();
    const containerOf = new Map();
    for (const n of d.nodes) if (n.kind !== 'note' && n.kind !== 'constraint') { const f = frameOf(d, n, ['package']); if (f) containerOf.set(n.id, f.id); }
    const ownerEl = n => (containerOf.has(n.id) ? els.get(containerOf.get(n.id)) : null) || pkg;
    // csomagok kulsotol befele
    for (const n of d.nodes.filter(x => x.kind === 'package').sort((p, q) => q.w * q.h - p.w * p.h)) { const el = xe('packagedElement', { 'xmi:type': 'uml:Package', 'xmi:id': n.id, name: n.name }); els.set(n.id, el); ownerEl(n).kids.push(el); }
    const TYPE = { class: 'uml:Class', interface: 'uml:Interface', enum: 'uml:Enumeration', datatype: 'uml:DataType' };
    for (const n of d.nodes.filter(x => TYPE[x.kind])) {
      const el = xe('packagedElement', { 'xmi:type': TYPE[n.kind], 'xmi:id': n.id, name: n.name, isAbstract: n.kind === 'class' && n.abstract ? 'true' : '' });
      els.set(n.id, el); ownerEl(n).kids.push(el);
      if (n.stereotype) el.kids.push(xe('eAnnotations', { 'xmi:id': ids(), source: 'UMLStudio' }, [xe('details', { 'xmi:id': ids(), key: 'stereotype', value: n.stereotype })]));
      if (n.kind === 'enum') { for (const l of lines(n.attrs)) el.kids.push(xe('ownedLiteral', { 'xmi:id': ids(), name: l.trim().replace(/^[+\-#~]\s*/, '') })); continue; }
      for (const l of lines(n.attrs)) {
        const a = parseAttr(l);
        if (!a) continue;
        const mods = memberMods(a.props), at = { 'xmi:id': ids(), name: a.name, visibility: VIS_OUT[a.vis] || '', isStatic: mods.static ? 'true' : '', isDerived: a.derived ? 'true' : '' }, kids = [];
        typeRef(a.type, at, kids); multEls(kids, a.mult, ids);
        if (a.init) kids.push(xe('defaultValue', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: a.init }));
        el.kids.push(xe('ownedAttribute', at, kids));
      }
      for (const l of lines(n.ops)) {
        const o = parseOp(l);
        if (!o) continue;
        const mods = memberMods(o.props), op = xe('ownedOperation', { 'xmi:id': ids(), name: o.name, visibility: VIS_OUT[o.vis] || '', isStatic: mods.static ? 'true' : '', isAbstract: mods.abstract || n.kind === 'interface' ? 'true' : '' });
        for (const p of parseParams(o.params)) {
          if (p.bad) continue;
          const pa = { 'xmi:id': ids(), name: p.name, direction: p.dir || '' }, pk = [];
          typeRef(p.type, pa, pk);
          if (p.def) pk.push(xe('defaultValue', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: p.def }));
          op.kids.push(xe('ownedParameter', pa, pk));
        }
        if (o.ret && o.ret !== 'void') { const ra = { 'xmi:id': ids(), direction: 'return' }, rk = []; typeRef(o.ret, ra, rk); op.kids.push(xe('ownedParameter', ra, rk)); }
        el.kids.push(op);
      }
    }
    const nary = new Map();
    for (const e of d.edges) {
      const a = byId.get(e.from), b = byId.get(e.to), ea = a && els.get(a.id);
      if (!a || !b) continue;
      if (a.kind === 'naryAssoc' || b.kind === 'naryAssoc') {
        const dia = a.kind === 'naryAssoc' ? a : b, cls = dia === a ? b : a;
        if (!nary.has(dia.id)) nary.set(dia.id, []);
        nary.get(dia.id).push({ e, cls, role: dia === a ? e.tgtRole : e.srcRole, mult: dia === a ? e.tgtMult : e.srcMult });
        continue;
      }
      if (e.kind === 'generalization' && ea) ea.kids.push(xe('generalization', { 'xmi:id': e.id, general: b.id }));
      else if (e.kind === 'realization' && ea) ea.kids.push(xe('interfaceRealization', { 'xmi:id': e.id, name: e.label, supplier: b.id, client: a.id, contract: b.id }));
      else if (e.kind === 'dependency') pkg.kids.push(xe('packagedElement', { 'xmi:type': 'uml:Dependency', 'xmi:id': e.id, name: e.label, supplier: b.id, client: a.id }));
      else if (ASSOC_KINDS.has(e.kind)) {
        const s = e.id + '_s', t = e.id + '_t';
        const as = xe('packagedElement', { 'xmi:type': 'uml:Association', 'xmi:id': e.id, name: e.label, memberEnd: s + ' ' + t });
        // a forras vegen levo rombusz a cel tipusu tulajdonsag aggregacioja (UML: a resz-vegen)
        const end = (id, type, role, mult, nav, agg, owner) => {
          const k = []; multEls(k, mult, ids);
          const p = xe(nav && owner ? 'ownedAttribute' : 'ownedEnd', { 'xmi:id': id, name: role, visibility: 'public', type, association: e.id, aggregation: agg !== 'none' ? agg : '' }, k);
          (nav && owner ? owner : as).kids.push(p);
        };
        end(s, a.id, e.srcRole, e.srcMult, e.srcNav, aggOf(e, 'tgt'), els.get(b.id));
        end(t, b.id, e.tgtRole, e.tgtMult, e.navigable, aggOf(e, 'src'), ea);
        pkg.kids.push(as);
      }
    }
    for (const [id, ends] of nary) {
      const as = xe('packagedElement', { 'xmi:type': 'uml:Association', 'xmi:id': id, name: (byId.get(id) || {}).name || '', memberEnd: ends.map(x => x.e.id).join(' ') });
      for (const x of ends) { const k = []; multEls(k, x.mult, ids); as.kids.push(xe('ownedEnd', { 'xmi:id': x.e.id, name: x.role, type: x.cls.id, association: id }, k)); }
      pkg.kids.push(as);
    }
  }

  // ---------------- hasznalati eset diagram
  function exportUseCase(d, pkg) {
    const byId = new Map(d.nodes.map(n => [n.id, n])), els = new Map();
    for (const s of d.nodes.filter(n => n.kind === 'system')) pkg.kids.push(xe('packagedElement', { 'xmi:type': 'uml:Component', 'xmi:id': s.id, name: s.name }));
    for (const n of d.nodes) {
      if (n.kind === 'actor') {
        const el = xe('packagedElement', { 'xmi:type': 'uml:Actor', 'xmi:id': n.id, name: n.name });
        if (n.role) el.kids.push(xe('eAnnotations', { 'xmi:id': ids(), source: 'UmlTool' }, [xe('details', { 'xmi:id': ids(), key: 'actorRole', value: n.role === 'primary' ? 'Primary' : 'Secondary' })]));
        els.set(n.id, el); pkg.kids.push(el);
      } else if (n.kind === 'usecase') {
        const sys = frameOf(d, n, ['system']);
        const el = xe('packagedElement', { 'xmi:type': 'uml:UseCase', 'xmi:id': n.id, name: n.name, subject: sys ? sys.id : '' });
        String(n.extPoints || '').split('\n').map(x => x.trim()).filter(Boolean).forEach((p, i) => el.kids.push(xe('extensionPoint', { 'xmi:id': n.id + '_x' + i, name: p })));
        els.set(n.id, el); pkg.kids.push(el);
      }
    }
    for (const e of d.edges) {
      const a = byId.get(e.from), b = byId.get(e.to), ea = a && els.get(a.id);
      if (!a || !b || !ea || !els.has(b.id)) continue;
      if (e.kind === 'include') ea.kids.push(xe('include', { 'xmi:id': e.id, addition: b.id }));
      else if (e.kind === 'extend') {
        const pts = String(b.extPoints || '').split('\n').map(x => x.trim()).filter(Boolean), k = pts.indexOf(String(e.extPoint || '').trim());
        const g = guardOf(e.label) || unbr(String(e.label || '').replace(/«?extend»?/i, ''));
        ea.kids.push(xe('extend', { 'xmi:id': e.id, extendedCase: b.id, extensionLocation: k >= 0 ? b.id + '_x' + k : '' },
          g ? [xe('condition', { 'xmi:id': ids() }, [xe('specification', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: g })])] : []));
      } else if (e.kind === 'generalization') ea.kids.push(xe('generalization', { 'xmi:id': e.id, general: b.id }));
      else if (e.kind === 'association') {
        const s = e.id + '_s', t = e.id + '_t', ks = [], kt = [];
        multEls(ks, e.srcMult, ids); multEls(kt, e.tgtMult, ids);
        pkg.kids.push(xe('packagedElement', { 'xmi:type': 'uml:Association', 'xmi:id': e.id, name: e.label, memberEnd: s + ' ' + t }, [
          xe('ownedEnd', { 'xmi:id': s, type: a.id, association: e.id }, ks), xe('ownedEnd', { 'xmi:id': t, type: b.id, association: e.id }, kt)]));
      }
    }
  }

  // ---------------- allapotgep
  function exportState(d, sm) {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    const comps = d.nodes.filter(n => n.kind === 'composite');
    const regions = new Map();   // composite id | '' -> [region elemek]
    const regionFor = (n) => {
      const c = frameOf(d, n, ['composite']);
      const key = c ? c.id : '';
      const list = regions.get(key);
      if (!c) return list[0];
      const parts = fragmentParts(c), y = mid2(n).y - c.y;
      let k = 0;
      parts.forEach((p, i) => { if (y > p.dy) k = i + 1; });
      return list[Math.min(k, list.length - 1)];
    };
    regions.set('', [xe('region', { 'xmi:id': d.id + '_r', name: 'Region' })]);
    sm.kids.push(regions.get('')[0]);
    const els = new Map();
    const order = d.nodes.filter(n => !['note', 'constraint'].includes(n.kind)).sort((p, q) => (q.w * q.h) - (p.w * p.h));
    const behav = (tag, body) => xe(tag, { 'xmi:type': 'uml:OpaqueBehavior', 'xmi:id': ids(), name: body }, [Object.assign(xe('body'), { text: body })]);
    for (const n of order) {
      if (n.kind === 'entryPoint' || n.kind === 'exitPoint') continue;
      let el;
      if (n.kind === 'state' || n.kind === 'composite' || n.kind === 'submachine') {
        el = xe('subvertex', { 'xmi:type': 'uml:State', 'xmi:id': n.id, name: n.name, submachine: n.kind === 'submachine' && n.ref ? n.ref : '' });
        for (const l of lines(n.text)) {
          const m = /^\s*(entry|do|exit)\s*\/\s*(.*)$/i.exec(l);
          if (m) el.kids.push(behav(m[1].toLowerCase() === 'do' ? 'doActivity' : m[1].toLowerCase(), m[2].trim()));
        }
      } else if (n.kind === 'final') el = xe('subvertex', { 'xmi:type': 'uml:FinalState', 'xmi:id': n.id, name: n.name });
      else {
        let kind = { initial: '', terminate: 'terminate', shallowHistory: 'shallowHistory', deepHistory: 'deepHistory', choice: 'choice' }[n.kind];
        if (n.kind === 'bar') kind = d.edges.filter(e => e.to === n.id).length > 1 ? 'join' : 'fork';
        if (kind === undefined) continue;
        el = xe('subvertex', { 'xmi:type': 'uml:Pseudostate', 'xmi:id': n.id, name: n.name, kind });
      }
      els.set(n.id, el);
      regionFor(n).kids.push(el);
      if (n.kind === 'composite') {
        const k = fragmentParts(n).length + 1, list = [];
        for (let i = 0; i < k; i++) { const r = xe('region', { 'xmi:id': n.id + '_r' + i, name: (n.parts && fragmentParts(n)[i - 1] && fragmentParts(n)[i - 1].guard) || 'Region' }); list.push(r); el.kids.push(r); }
        regions.set(n.id, list);
      }
    }
    // belepesi / kilepesi pont: a legkozelebbi osszetett allapot kapcsolodasi pontja
    for (const n of d.nodes.filter(x => x.kind === 'entryPoint' || x.kind === 'exitPoint')) {
      const c = mid2(n), host = comps.filter(f => c.x >= f.x - 16 && c.x <= f.x + f.w + 16 && c.y >= f.y - 16 && c.y <= f.y + f.h + 16).sort((p, q) => p.w * p.h - q.w * q.h)[0];
      const el = xe('connectionPoint', { 'xmi:type': 'uml:Pseudostate', 'xmi:id': n.id, name: n.name, kind: n.kind });
      if (host) els.get(host.id).kids.push(el); else { el.tag = 'subvertex'; regionFor(n).kids.push(el); }
    }
    for (const e of d.edges.filter(x => x.kind === 'transition')) {
      const a = byId.get(e.from);
      if (!a || !byId.get(e.to)) continue;
      const t = splitTransition(e.label), kids = [];
      let guard = '';
      if (t.guard) {
        guard = e.id + '_g';
        sm.kids.push(xe('ownedRule', { 'xmi:type': 'uml:Constraint', 'xmi:id': guard }, [xe('specification', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: t.guard })]));
      }
      if (t.effect) kids.push(behav('effect', t.effect));
      // az esemeny kulon SignalEvent (enelkul a Modelio elhagyna a triggert)
      for (const tr of t.trigger.split(',').map(x => x.trim()).filter(Boolean)) kids.push(xe('trigger', { 'xmi:id': ids(), name: tr, event: eventRef(tr) }));
      const r = a.kind === 'entryPoint' || a.kind === 'exitPoint' ? regions.get('')[0] : regionFor(a);
      r.kids.push(xe('transition', { 'xmi:id': e.id, source: e.from, target: e.to, guard }, kids));
    }
  }

  // ---------------- aktivitas
  function exportActivity(d, act) {
    const byId = new Map(d.nodes.map(n => [n.id, n])), els = new Map();
    const hostOf = new Map();
    for (const p of d.nodes.filter(x => PIN_KINDS.has(x.kind))) {
      const c = mid2(p), h = d.nodes.find(n => n !== p && canHost(n, p) && c.x >= n.x - 3 && c.x <= n.x + n.w + 3 && c.y >= n.y - 3 && c.y <= n.y + n.h + 3);
      if (h) hostOf.set(p.id, h);
    }
    const ownerOf = n => { const f = frameOf(d, n, ['expansionRegion']); return f && els.get(f.id) ? els.get(f.id) : act; };
    const order = d.nodes.filter(n => !['note', 'constraint', 'swimlane', 'interruptRegion'].includes(n.kind)).sort((p, q) => (q.kind === 'expansionRegion' ? q.w * q.h : 0) - (p.kind === 'expansionRegion' ? p.w * p.h : 0));
    const outs = id => d.edges.filter(e => e.from === id && e.kind !== 'noteLink'), ins = id => d.edges.filter(e => e.to === id && e.kind !== 'noteLink');
    // a pinek es kiterjesztesi csomopontok a gazdajuk utan
    for (const n of order.filter(x => !hostOf.has(x.id))) {
      let type = ACT_OUT[n.kind];
      if (n.kind === 'decision') type = ins(n.id).length > 1 && outs(n.id).length <= 1 ? 'uml:MergeNode' : 'uml:DecisionNode';
      if (n.kind === 'bar') type = ins(n.id).length > 1 ? 'uml:JoinNode' : 'uml:ForkNode';
      if (n.kind === 'expansionRegion') type = 'uml:ExpansionRegion';
      if (PIN_KINDS.has(n.kind)) type = n.kind === 'expansionNode' ? 'uml:ExpansionNode' : n.kind === 'outputPin' ? 'uml:OutputPin' : n.kind === 'valuePin' ? 'uml:ValuePin' : 'uml:InputPin';
      if (!type) continue;
      const el = xe('node', { 'xmi:type': type, 'xmi:id': n.id, name: n.name, behavior: n.kind === 'callBehavior' && n.ref ? n.ref : '', mode: n.kind === 'expansionRegion' ? n.mode || 'iterative' : '' });
      if (n.kind === 'timeEvent' || n.kind === 'acceptEvent') {
        const ev = ids();
        model.kids.push(xe('packagedElement', { 'xmi:type': n.kind === 'timeEvent' ? 'uml:TimeEvent' : 'uml:SignalEvent', 'xmi:id': ev, name: n.name },
          n.kind === 'timeEvent' ? [xe('when', { 'xmi:id': ids() }, [xe('expr', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: n.name })])] : []));
        el.kids.push(xe('trigger', { 'xmi:id': ids(), name: n.name, event: ev }));
      }
      els.set(n.id, el);
      ownerOf(n).kids.push(el);
    }
    // pinek a gazdaelemben
    for (const [pid, h] of hostOf) {
      const p = byId.get(pid), host = els.get(h.id);
      if (!host) continue;
      if (p.kind === 'expansionNode') {
        // bemenet, ha a regio belsejebe vezet belole el (vagy a regio felso felen ul)
        const isIn = outs(p.id).some(e => byId.get(e.to) && xInside(h, byId.get(e.to))) || (!ins(p.id).some(e => byId.get(e.from) && xInside(h, byId.get(e.from))) && mid2(p).y < h.y + h.h / 2);
        const el = xe('node', { 'xmi:type': 'uml:ExpansionNode', 'xmi:id': p.id, name: p.name, [isIn ? 'regionAsInput' : 'regionAsOutput']: h.id });
        act.kids.push(el); els.set(p.id, el);
        host.attrs[isIn ? 'inputElement' : 'outputElement'] = ((host.attrs[isIn ? 'inputElement' : 'outputElement'] || '') + ' ' + p.id).trim();
        continue;
      }
      const tag = p.kind === 'outputPin' ? (h.kind === 'action' ? 'outputValue' : 'result') : (h.kind === 'action' ? 'inputValue' : 'argument');
      const el = xe(tag, { 'xmi:type': p.kind === 'outputPin' ? 'uml:OutputPin' : p.kind === 'valuePin' ? 'uml:ValuePin' : 'uml:InputPin', 'xmi:id': p.id, name: p.name },
        p.kind === 'valuePin' ? [xe('value', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: p.name })] : []);
      host.kids.push(el); els.set(p.id, el);
    }
    const groups = [];
    for (const g of d.nodes.filter(n => n.kind === 'swimlane' || n.kind === 'interruptRegion')) {
      const mem = d.nodes.filter(n => !NODE_KINDS[n.kind].back && !PIN_KINDS.has(n.kind) && els.has(n.id) && xInside(g, n));
      const el = xe('group', { 'xmi:type': g.kind === 'swimlane' ? 'uml:ActivityPartition' : 'uml:InterruptibleActivityRegion', 'xmi:id': g.id, name: g.name, node: mem.map(n => n.id).join(' ') });
      if (g.kind === 'swimlane') for (const n of mem) els.get(n.id).attrs.inPartition = ((els.get(n.id).attrs.inPartition || '') + ' ' + g.id).trim();
      groups.push([g, el]);
    }
    for (const e of d.edges) {
      if (!els.has(e.from) || !els.has(e.to)) continue;
      if (e.kind === 'exceptionHandler') {
        const t = byId.get(e.to), body = t.kind === 'inputPin' && hostOf.get(t.id) ? hostOf.get(t.id).id : t.id;
        const tyId = classByName.get(String(e.label || '').trim());
        els.get(e.from).kids.push(xe('handler', { 'xmi:type': 'uml:ExceptionHandler', 'xmi:id': e.id, handlerBody: body, exceptionInput: t.kind === 'inputPin' ? t.id : '', exceptionType: tyId || '' }));
        continue;
      }
      if (e.kind !== 'flow' && e.kind !== 'objectFlow') continue;
      const { guard: g, name } = splitFlow(e.label), kids = [];
      if (g) kids.push(xe('guard', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: g }));
      const w = String(e.weight || '').trim();
      if (w) kids.push(xe('weight', w === '*' ? { 'xmi:type': 'uml:LiteralUnlimitedNatural', 'xmi:id': ids(), value: '*' } : { 'xmi:type': 'uml:LiteralInteger', 'xmi:id': ids(), value: w }));
      let interrupts = '';
      if (e.interrupting) { const r = frameOf(d, byId.get(e.from), ['interruptRegion']); if (r) { interrupts = r.id; const gr = groups.find(([x]) => x === r); if (gr) gr[1].attrs.interruptingEdge = ((gr[1].attrs.interruptingEdge || '') + ' ' + e.id).trim(); } }
      act.kids.push(xe('edge', { 'xmi:type': e.kind === 'objectFlow' ? 'uml:ObjectFlow' : 'uml:ControlFlow', 'xmi:id': e.id, name, source: e.from, target: e.to, interrupts }, kids));
      els.get(e.from).attrs.outgoing = ((els.get(e.from).attrs.outgoing || '') + ' ' + e.id).trim();
      els.get(e.to).attrs.incoming = ((els.get(e.to).attrs.incoming || '') + ' ' + e.id).trim();
    }
    for (const [, el] of groups) act.kids.push(el);
  }

  // ---------------- szekvencia
  function exportSequence(d, inter) {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    const life = d.nodes.filter(n => n.kind === 'lifeline').sort((p, q) => p.x - q.x);
    const covered = new Map(life.map(n => [n.id, []]));
    const lifeEl = new Map();
    for (const n of life) {
      const { obj, type } = splitInstance(n.name), pa = { 'xmi:id': n.id + '_p', name: obj || type }, pk = [];
      typeRef(type, pa, pk);
      inter.kids.push(xe('ownedAttribute', pa, pk));
    }
    for (const n of life) { const el = xe('lifeline', { 'xmi:id': n.id, name: splitInstance(n.name).obj, represents: n.id + '_p' }); lifeEl.set(n.id, el); inter.kids.push(el); }
    const msgs = d.edges.filter(e => e.kind !== 'noteLink' && byId.get(e.from) && byId.get(e.to)).sort((p, q) => (p.y || 0) - (q.y || 0));
    const frags = d.nodes.filter(n => n.kind === 'fragment');
    const cx = n => n.x + n.w / 2;
    // a legbelso operandus, amelybe az uzenet / fragmens esik
    const opOf = (y, x1, x2, self) => {
      let best = null;
      for (const f of frags) {
        if ((f.operator || 'alt') === 'ref') continue;   // a hivatkozas nem tartalmaz uzenetet: a kereteben levo is a kulso szintre kerul
        if (f === self || (self && !(f.w * f.h > self.w * self.h))) continue;
        if (!(y > f.y && y < f.y + f.h && x2 > f.x && x1 < f.x + f.w)) continue;
        if (!best || f.w * f.h < best.f.w * best.f.h) {
          let k = 0;
          fragmentParts(f).forEach((p, i) => { if (y > f.y + p.dy) k = i + 1; });
          best = { f, k };
        }
      }
      return best ? best.f.id + ':' + best.k : '';
    };
    const items = [];
    for (const m of msgs) { const a = byId.get(m.from), b = byId.get(m.to); items.push({ y: m.y || 0, m, key: opOf(m.y || 0, Math.min(cx(a), cx(b)), Math.max(cx(a), cx(b))) }); }
    for (const f of frags) items.push({ y: f.y, f, key: opOf(f.y + 1, f.x + 1, f.x + f.w - 1, f) });
    items.sort((p, q) => p.y - q.y);
    // a fragmens kezdete utan letrejovo eletvonal nem lehet a "covered" listaban: a Modelioban a letrehozas az eletvonal
    // elso esemenye, kulonben az egesz importot elveti
    const made = createdBy(d);
    const cover = (f) => life.filter(n => cx(n) > f.x && cx(n) < f.x + f.w && !(made.has(n.id) && made.get(n.id).y > f.y)).map(n => n.id);
    const emit = (kids, key) => {
      for (const it of items.filter(x => x.key === key)) {
        if (it.m) {
          const m = it.m, s = m.id + '_se', r = m.id + '_re';
          kids.push(xe('fragment', { 'xmi:type': 'uml:MessageOccurrenceSpecification', 'xmi:id': s, covered: m.from, message: m.id }));
          kids.push(xe('fragment', { 'xmi:type': 'uml:MessageOccurrenceSpecification', 'xmi:id': r, covered: m.to, message: m.id }));
          covered.get(m.from) && covered.get(m.from).push(s); covered.get(m.to) && covered.get(m.to).push(r);
          if (m.kind === 'destroy') { kids.push(xe('fragment', { 'xmi:type': 'uml:DestructionOccurrenceSpecification', 'xmi:id': m.id + '_x', covered: m.to })); covered.get(m.to) && covered.get(m.to).push(m.id + '_x'); }
          continue;
        }
        const f = it.f, cov = cover(f);
        if ((f.operator || 'alt') === 'ref') {
          const ok = f.ref && project.diagrams.some(x => x.id === f.ref);
          // cel nelkuli hivatkozas: ures interakcio all a helyen (refersTo nelkul a Modelio az egesz importot elveti)
          if (!ok) model.kids.push(xe('packagedElement', { 'xmi:type': 'uml:Interaction', 'xmi:id': f.id + '_ref', name: f.name || unbr(f.guard) || 'ref' }, [xe('eAnnotations', { 'xmi:id': ids(), source: 'UMLStudio' }, [xe('details', { 'xmi:id': ids(), key: 'placeholder', value: 'true' })])]));
          kids.push(xe('fragment', { 'xmi:type': 'uml:InteractionUse', 'xmi:id': f.id, name: f.name || f.guard || '', refersTo: ok ? f.ref : f.id + '_ref', covered: cov.join(' ') }));
          continue;
        }
        const el = xe('fragment', { 'xmi:type': 'uml:CombinedFragment', 'xmi:id': f.id, name: f.name || '', interactionOperator: f.operator || 'alt', covered: cov.join(' ') });
        const guards = [f.guard, ...fragmentParts(f).map(p => p.guard)];
        guards.forEach((g, k) => {
          const op = xe('operand', { 'xmi:id': f.id + '_o' + k });
          if (unbr(g)) op.kids.push(xe('guard', { 'xmi:type': 'uml:InteractionConstraint', 'xmi:id': ids() }, [xe('specification', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: unbr(g) })]));
          emit(op.kids, f.id + ':' + k);
          el.kids.push(op);
        });
        kids.push(el);
      }
    };
    const fragKids = [];
    emit(fragKids, '');
    inter.kids.push(...fragKids);
    for (const m of msgs) {
      const lab = String(m.label || '').trim(), pm = /^(.*?)\((.*)\)\s*(?::.*)?$/.exec(lab);
      const kids = pm ? parseParams(pm[2]).map(p => xe('argument', { 'xmi:type': 'uml:LiteralString', 'xmi:id': ids(), value: p.text })) : [];
      inter.kids.push(xe('message', { 'xmi:id': m.id, name: pm ? pm[1].trim() : lab, messageSort: SORT_OUT[m.kind] || 'synchCall', sendEvent: m.id + '_se', receiveEvent: m.id + '_re' }, kids));
    }
    for (const n of life) lifeEl.get(n.id).attrs.coveredBy = covered.get(n.id).join(' ');
  }
}

// ---------------------------------------------------------------- IMPORT
export function importXMI(text, name) {
  const root = parseXml(text);
  const all = [];
  const walk = (n, parent) => { n.parent = parent; all.push(n); for (const k of n.kids) walk(k, n); };
  walk(root, null);
  const byId = new Map(all.filter(n => XID(n)).map(n => [XID(n), n]));
  const typeOf = n => XT(n).replace(/^uml:/, '') || (n.tag.startsWith('uml:') ? n.tag.slice(4) : '');
  const model = /Model$|Package$/.test(typeOf(root)) ? root : all.find(n => /^(Model|Package)$/.test(typeOf(n))) || root;
  const project = newProject(String(model.attrs.name || name || 'Importált modell'));
  const warnings = [];
  const usedIds = new Set();
  const idFor = (x) => { const v = XID(x); if (v && /^[\w.\-:]+$/.test(v) && !usedIds.has(v)) { usedIds.add(v); return v; } const u = uid(); usedIds.add(u); return u; };
  // a modellezo altal adott alapnevek (pl. Modelio: "ControlFlow", "Fork/Join") nem feliratok
  const DEFAULT_NAMES = /^(ControlFlow|ObjectFlow|Transition|Message|CombinedFragment|InteractionOperand|InteractionUse|Decision-Merge|Fork\/Join|Region|ExceptionHandler|Generalization|InterfaceRealization|Dependency|Association|Include|Extend|Initial|Final)\d*$/;
  const nameOf = n => String(n && n.attrs.name || '').trim();
  const labelOf = n => { const v = nameOf(n); return DEFAULT_NAMES.test(v) ? '' : v; };
  const body = n => { if (!n) return ''; const b = n.kids.find(k => k.tag === 'body'); return (b ? b.text : n.attrs.body || n.attrs.value || nameOf(n) || '').trim(); };
  const valueOf = n => { if (!n) return ''; if (n.attrs.value !== undefined) return n.attrs.value; const s = n.kids.find(k => k.tag === 'specification' || k.tag === 'body'); return s ? (s.tag === 'body' ? s.text.trim() : valueOf(s)) : body(n); };
  const kidsOf = (n, tag) => n.kids.filter(k => k.tag === tag);
  // a Modelio sajat jeloleseben ("Objing" eAnnotations) tarolt szoveges tulajdonsag
  const objing = (n, key) => {
    const p = kidsOf(n, 'eAnnotations').filter(a => a.attrs.source === 'Objing').flatMap(a => a.kids).find(c => c.attrs.name === key), v = p && p.kids.find(k => k.tag === 'defaultValue');
    return v ? String(v.attrs.value || '').trim() : '';
  };
  const typeName = (p) => {
    const t = p.attrs.type ? byId.get(p.attrs.type) : null;
    if (t) return PRIM_BACK[nameOf(t)] && typeOf(t) === 'PrimitiveType' ? nameOf(t) : nameOf(t);
    const href = (p.kids.find(k => k.tag === 'type') || { attrs: {} }).attrs.href || '';
    const h = href.split('#')[1] || '';
    return h ? (PRIM_BACK[h] && h !== 'String' ? PRIM_BACK[h] : h) : '';
  };
  const multOf = (p, attr) => {
    const lo = p.kids.find(k => k.tag === 'lowerValue'), up = p.kids.find(k => k.tag === 'upperValue');
    if (!lo && !up) return '';
    const l = lo ? (lo.attrs.value === undefined || lo.attrs.value === '' ? '0' : lo.attrs.value) : '1';
    const u = up ? (up.attrs.value === undefined || up.attrs.value === '' ? (typeOf(up) === 'LiteralUnlimitedNatural' ? '0' : '1') : up.attrs.value === '-1' ? '*' : up.attrs.value) : '1';
    if (l === u) return attr && l === '1' ? '' : l;
    return l + '..' + u;
  };
  // a sajat exportbol szarmazo elrendezes
  const saved = (el) => {
    const a = kidsOf(el, 'eAnnotations').find(x => x.attrs.source === 'UMLStudio');
    const d = a && a.kids.find(x => x.tag === 'details' && x.attrs.key === 'diagram');
    if (!d) return null;
    try { const v = JSON.parse(d.attrs.value); return v && Array.isArray(v.nodes) ? v : null; } catch (e) { return null; }
  };
  const diagFor = new Map();   // viselkedes / csomag xmi:id -> diagram (a hivatkozasokhoz)
  const pending = [];          // [diagram, mentett elrendezes | null, elrendezo fuggveny]
  const ruleUsed = new Set();
  // megjegyzesek es kenyszerek (az orfeltetelkent hasznalt szabalyok kivetelevel)
  const notes = (owner, d, map) => {
    const link = (n, list) => { for (const t of String(list || '').split(/\s+/).filter(Boolean)) if (map.has(t)) { const e = makeEdge('noteLink', n.id, map.get(t)); e.id = n.id + '_' + map.get(t); d.edges.push(e); } };
    for (const c of kidsOf(owner, 'ownedComment')) { const n = makeNode(d, 'note', 0, 0); n.id = idFor(c); n.text = body(c); d.nodes.push(n); link(n, c.attrs.annotatedElement); }
    for (const r of kidsOf(owner, 'ownedRule')) {
      if (ruleUsed.has(r) || all.some(x => x.tag === 'transition' && x.attrs.guard === XID(r))) continue;
      const n = makeNode(d, 'constraint', 0, 0); n.id = idFor(r); n.name = nameOf(r); n.text = valueOf(r.kids.find(k => k.tag === 'specification')); d.nodes.push(n);
      link(n, r.attrs.constrainedElement);
    }
  };

  const paramDef = p => { const v = p.kids.find(k => k.tag === 'defaultValue'); return v ? valueOf(v) : ''; };
  // szereplo / hasznalati eset vegu asszociacio (nem az osztalydiagramra tartozik)
  const caseAssoc = el => String(el.attrs.memberEnd || '').split(/\s+/).some(id => { const p = byId.get(id), t = p && byId.get(p.attrs.type); return !!t && /^(Actor|UseCase)$/.test(typeOf(t)); });

  // ---- osztalyok (a modell vagy egy csomag kozvetlen elemei)
  const CLS_IN = { Class: 'class', Interface: 'interface', Enumeration: 'enum', DataType: 'datatype', PrimitiveType: null, AssociationClass: 'class' };
  const classDiagram = (pkgEl, title) => {
    const d = newDiagram('class', title);
    const map = new Map(), parentOf = new Map();
    const visit = (owner, frame) => {
      for (const el of kidsOf(owner, 'packagedElement')) {
        const t = typeOf(el);
        if (t === 'Package' && frame !== undefined) {
          const p = makeNode(d, 'package', 0, 0); p.id = idFor(el); p.name = nameOf(el); d.nodes.push(p); map.set(XID(el), p.id);
          if (frame) parentOf.set(p.id, frame);
          visit(el, p.id);
          continue;
        }
        const kind = CLS_IN[t];
        if (!kind) continue;
        const n = makeNode(d, kind, 0, 0); n.id = idFor(el); n.name = nameOf(el);
        if (kind === 'class') n.abstract = el.attrs.isAbstract === 'true';
        const st = kidsOf(el, 'eAnnotations').flatMap(a => a.kids).find(x => x.attrs.key === 'stereotype');
        if (st && 'stereotype' in n) n.stereotype = st.attrs.value || '';
        if (kind === 'enum') n.attrs = kidsOf(el, 'ownedLiteral').map(nameOf).join('\n');
        else {
          n.attrs = kidsOf(el, 'ownedAttribute').filter(p => !p.attrs.association).map(p => {
            const mods = [p.attrs.isStatic === 'true' ? 'static' : '', p.attrs.isReadOnly === 'true' ? 'readOnly' : ''].filter(Boolean);
            const dv = p.kids.find(k => k.tag === 'defaultValue');
            return (VIS_IN[p.attrs.visibility] || '+') + ' ' + (p.attrs.isDerived === 'true' ? '/' : '') + nameOf(p) + (typeName(p) ? ' : ' + typeName(p) : '')
              + (multOf(p, true) ? ' [' + multOf(p, true) + ']' : '') + (dv && valueOf(dv) ? ' = ' + valueOf(dv) : '') + (mods.length ? ' {' + mods.join(', ') + '}' : '');
          }).join('\n');
          if ('ops' in n) n.ops = kidsOf(el, 'ownedOperation').map(o => {
            const ps = kidsOf(o, 'ownedParameter'), ret = ps.find(p => p.attrs.direction === 'return');
            const args = ps.filter(p => p !== ret).map(p => (p.attrs.direction && p.attrs.direction !== 'in' ? p.attrs.direction + ' ' : '') + nameOf(p) + (typeName(p) ? ' : ' + typeName(p) : '') + (paramDef(p) ? ' = ' + paramDef(p) : ''));
            const mods = [o.attrs.isStatic === 'true' ? 'static' : '', o.attrs.isAbstract === 'true' && kind === 'class' ? 'abstract' : ''].filter(Boolean);
            return (VIS_IN[o.attrs.visibility] || '+') + ' ' + nameOf(o) + '(' + args.join(', ') + ')' + (ret && typeName(ret) ? ' : ' + typeName(ret) : '') + (mods.length ? ' {' + mods.join(', ') + '}' : '');
          }).join('\n');
        }
        d.nodes.push(n); map.set(XID(el), n.id);
        if (frame) parentOf.set(n.id, frame);
      }
    };
    visit(pkgEl, pkgEl === model ? null : null);
    const own = (owner) => { const out = []; const rec = o => { for (const el of kidsOf(o, 'packagedElement')) { out.push(el); if (typeOf(el) === 'Package') rec(el); } }; rec(owner); return out; };
    const els = own(pkgEl);
    for (const el of els) {
      if (!map.has(XID(el))) continue;
      const from = map.get(XID(el));
      for (const g of kidsOf(el, 'generalization')) if (map.has(g.attrs.general)) { const e = makeEdge('generalization', from, map.get(g.attrs.general)); e.id = idFor(g); d.edges.push(e); }
      for (const r of kidsOf(el, 'interfaceRealization')) { const t = r.attrs.contract || r.attrs.supplier; if (map.has(t)) { const e = makeEdge('realization', from, map.get(t)); e.id = idFor(r); d.edges.push(e); } }
    }
    for (const el of els) {
      const t = typeOf(el);
      if ((t === 'Dependency' || t === 'Usage' || t === 'Abstraction') && map.has(el.attrs.client) && map.has(el.attrs.supplier)) {
        const e = makeEdge(t === 'Abstraction' ? 'realization' : 'dependency', map.get(el.attrs.client), map.get(el.attrs.supplier)); e.id = idFor(el); e.label = nameOf(el); d.edges.push(e);
      }
      if ((t !== 'Association' && t !== 'AssociationClass') || caseAssoc(el)) continue;
      const ends = String(el.attrs.memberEnd || '').split(/\s+/).filter(Boolean).map(id => byId.get(id)).filter(Boolean);
      if (ends.length < 2) continue;
      const tid = p => map.get(p.attrs.type);
      if (ends.some(p => !tid(p))) { warnings.push('Kihagyott asszociáció: ismeretlen végtípus (' + (nameOf(el) || XID(el)) + ').'); continue; }
      const nav = p => p.tag === 'ownedAttribute' || String(el.attrs.navigableOwnedEnd || '').split(/\s+/).includes(XID(p));
      if (ends.length > 2) {
        const dia = makeNode(d, 'naryAssoc', 0, 0); dia.id = idFor(el); dia.name = nameOf(el); d.nodes.push(dia);
        for (const p of ends) { const e = makeEdge('association', dia.id, tid(p)); e.id = idFor(p); e.tgtRole = nameOf(p); e.tgtMult = multOf(p); d.edges.push(e); }
        continue;
      }
      const [s, tg] = ends, e = makeEdge('association', tid(s), tid(tg));
      e.id = idFor(el); e.label = nameOf(el);
      e.srcRole = nameOf(s); e.srcMult = multOf(s); e.srcNav = nav(s) && !nav(tg) ? true : nav(s) && nav(tg);
      e.tgtRole = nameOf(tg); e.tgtMult = multOf(tg); e.navigable = nav(tg);
      if (nav(s) && nav(tg)) { e.srcNav = true; e.navigable = true; }
      e.srcAgg = ['shared', 'composite'].includes(tg.attrs.aggregation) ? tg.attrs.aggregation : 'none';
      e.tgtAgg = ['shared', 'composite'].includes(s.attrs.aggregation) ? s.attrs.aggregation : 'none';
      syncAssocKind(e);
      if (t === 'AssociationClass') { const c = makeNode(d, 'class', 0, 0); c.id = uid(); c.name = nameOf(el); d.nodes.push(c); e.assocClass = c.id; }
      d.edges.push(e);
    }
    notes(pkgEl, d, map);
    return { d, parentOf };
  };

  // ---- hasznalati esetek
  const useCaseDiagram = (pkgEl, title) => {
    const d = newDiagram('usecase', title), map = new Map(), subj = new Map();
    const els = kidsOf(pkgEl, 'packagedElement');
    for (const el of els) {
      const t = typeOf(el);
      if (t === 'Actor' || t === 'UseCase') {
        const n = makeNode(d, t === 'Actor' ? 'actor' : 'usecase', 0, 0); n.id = idFor(el); n.name = nameOf(el);
        if (t === 'Actor') {
          const r = all.filter(x => x.tag === 'details' && x.parent && x.parent.parent === el).map(x => String(x.attrs.value || '') + ' ' + String(x.attrs.key || '')).join(' ');
          n.role = /primary/i.test(r) ? 'primary' : /secondary/i.test(r) ? 'secondary' : '';
        } else {
          n.extPoints = kidsOf(el, 'extensionPoint').map(nameOf).join('\n');
          for (const s of String(el.attrs.subject || '').split(/\s+/).filter(Boolean)) { if (!subj.has(s)) subj.set(s, []); subj.get(s).push(n.id); }
        }
        d.nodes.push(n); map.set(XID(el), n.id);
      }
    }
    for (const [sid, list] of subj) {
      const s = byId.get(sid), n = makeNode(d, 'system', 0, 0); n.id = idFor(s || { attrs: {} }); n.name = nameOf(s) || 'Rendszer'; n._members = list; d.nodes.push(n);
    }
    for (const el of els) {
      const from = map.get(XID(el));
      if (from) {
        for (const g of kidsOf(el, 'generalization')) if (map.has(g.attrs.general)) { const e = makeEdge('generalization', from, map.get(g.attrs.general)); e.id = idFor(g); d.edges.push(e); }
        for (const g of kidsOf(el, 'include')) if (map.has(g.attrs.addition)) { const e = makeEdge('include', from, map.get(g.attrs.addition)); e.id = idFor(g); d.edges.push(e); }
        for (const g of kidsOf(el, 'extend')) if (map.has(g.attrs.extendedCase)) {
          const e = makeEdge('extend', from, map.get(g.attrs.extendedCase)); e.id = idFor(g);
          const loc = byId.get(String(g.attrs.extensionLocation || '').split(/\s+/)[0]);
          if (loc) e.extPoint = nameOf(loc);
          const c = g.kids.find(k => k.tag === 'condition');
          if (c && valueOf(c.kids.find(k => k.tag === 'specification'))) e.label = '[' + valueOf(c.kids.find(k => k.tag === 'specification')) + ']';
          d.edges.push(e);
        }
      }
      if (typeOf(el) === 'Association') {
        const ends = String(el.attrs.memberEnd || '').split(/\s+/).map(id => byId.get(id)).filter(Boolean);
        if (ends.length !== 2 || !map.has(ends[0].attrs.type) || !map.has(ends[1].attrs.type)) continue;
        let [a, b] = ends;
        // a szereplo legyen a forras
        if (d.nodes.find(n => n.id === map.get(b.attrs.type)).kind === 'actor' && d.nodes.find(n => n.id === map.get(a.attrs.type)).kind !== 'actor') [a, b] = [b, a];
        const e = makeEdge('association', map.get(a.attrs.type), map.get(b.attrs.type)); e.id = idFor(el); e.srcMult = multOf(a); e.tgtMult = multOf(b); d.edges.push(e);
      }
    }
    notes(pkgEl, d, map);
    return d;
  };

  // ---- allapotgep
  const stateDiagram = (sm) => {
    const d = newDiagram('state', nameOf(sm) || 'Állapotgép'), map = new Map(), regionsOf = new Map(), subRefs = [];
    const guardText = t => {
      if (t.attrs.guard) { const r = byId.get(t.attrs.guard); if (r) { ruleUsed.add(r); return valueOf(r.kids.find(k => k.tag === 'specification') || r); } }
      const g = t.kids.find(k => k.tag === 'guard');
      return g ? valueOf(g.kids.find(k => k.tag === 'specification') || g) : '';
    };
    const vertex = (v, owner) => {
      const t = typeOf(v);
      let kind;
      if (t === 'FinalState') kind = 'final';
      else if (t === 'Pseudostate') kind = { initial: 'initial', '': 'initial', deepHistory: 'deepHistory', shallowHistory: 'shallowHistory', join: 'bar', fork: 'bar', junction: 'choice', choice: 'choice', entryPoint: 'entryPoint', exitPoint: 'exitPoint', terminate: 'terminate' }[v.attrs.kind || ''];
      else if (t === 'State') kind = kidsOf(v, 'region').length || kidsOf(v, 'connectionPoint').length ? 'composite' : v.attrs.submachine ? 'submachine' : 'state';
      if (!kind) return null;
      const n = makeNode(d, kind, 0, 0); n.id = idFor(v); n.name = kind === 'initial' || kind === 'final' || kind === 'bar' || kind === 'choice' ? '' : nameOf(v);
      if (t === 'State') {
        const tl = [];
        for (const [tag, lab] of [['entry', 'entry'], ['doActivity', 'do'], ['exit', 'exit']]) for (const b of kidsOf(v, tag)) tl.push(lab + ' / ' + body(b));
        if ('text' in n || kind === 'state' || kind === 'composite') n.text = tl.join('\n');
        if (kind === 'submachine') subRefs.push([n, v.attrs.submachine]);
      }
      d.nodes.push(n); map.set(XID(v), n.id);
      if (owner) n._parent = owner.id;
      if (kind === 'composite') {
        const regs = [];
        for (const r of kidsOf(v, 'region')) { const list = []; regs.push({ list, name: nameOf(r) }); region(r, n, list); }
        regionsOf.set(n.id, regs);
        for (const cp of kidsOf(v, 'connectionPoint')) { const p = vertex(cp, null); if (p) p._border = n.id; }
      }
      return n;
    };
    const region = (r, owner, list) => {
      for (const v of kidsOf(r, 'subvertex')) { const n = vertex(v, owner); if (n) list.push(n.id); }
    };
    const top = [];
    for (const r of kidsOf(sm, 'region')) region(r, null, top);
    for (const cp of kidsOf(sm, 'connectionPoint')) vertex(cp, null);
    for (const t of all.filter(x => x.tag === 'transition' && isUnder(x, sm))) {
      if (!map.has(t.attrs.source) || !map.has(t.attrs.target)) continue;
      const e = makeEdge('transition', map.get(t.attrs.source), map.get(t.attrs.target)); e.id = idFor(t);
      const trig = kidsOf(t, 'trigger').map(x => nameOf(x) || nameOf(byId.get(x.attrs.event))).filter(Boolean).join(', ') || objing(t, 'ReceivedEvent');
      const eff = kidsOf(t, 'effect').map(body).filter(Boolean).join('; ');
      e.label = joinTransition(trig || labelOf(t), guardText(t), eff);
      d.edges.push(e);
    }
    notes(sm, d, map);
    diagFor.set(XID(sm), d);
    d._subRefs = subRefs; d._regions = regionsOf;
    return d;
  };
  function isUnder(x, anc) { for (let p = x.parent; p; p = p.parent) if (p === anc) return true; return false; }

  // ---- aktivitas
  const activityDiagram = (act) => {
    const d = newDiagram('activity', nameOf(act) || 'Aktivitás'), map = new Map(), callRefs = [];
    const pinTypes = { InputPin: 'inputPin', ActionInputPin: 'inputPin', ValuePin: 'valuePin', OutputPin: 'outputPin' };
    const addNode = (el, parent) => {
      const t = typeOf(el);
      let kind = ACT_IN[t];
      if (!kind && pinTypes[t]) kind = pinTypes[t];
      if (!kind) { for (const k of kidsOf(el, 'node')) addNode(k, parent); return; }
      if (kind === 'acceptEvent') {
        const ev = kidsOf(el, 'trigger').map(tr => byId.get(tr.attrs.event)).find(Boolean);
        if (ev && typeOf(ev) === 'TimeEvent') kind = 'timeEvent';
      }
      const n = makeNode(d, kind, 0, 0); n.id = idFor(el); n.name = nameOf(el);
      if (kind === 'decision' || kind === 'bar' || kind === 'initial' || kind === 'final' || kind === 'flowfinal') n.name = '';
      if (kind === 'decision' && /^decision-merge$/i.test(nameOf(el))) n.name = '';
      if (kind === 'valuePin') { const v = el.kids.find(k => k.tag === 'value'); if (v && valueOf(v)) n.name = valueOf(v); }
      if (kind === 'expansionRegion') n.mode = ['parallel', 'stream'].includes(el.attrs.mode) ? el.attrs.mode : 'iterative';
      if (kind === 'expansionNode') n._exp = el.attrs.regionAsInput ? ['in', el.attrs.regionAsInput] : el.attrs.regionAsOutput ? ['out', el.attrs.regionAsOutput] : null;
      if (kind === 'callBehavior' && el.attrs.behavior) callRefs.push([n, el.attrs.behavior]);
      if (parent) n._parent = parent;
      d.nodes.push(n); map.set(XID(el), n.id);
      // pinek
      for (const k of el.kids) {
        const pk = pinTypes[typeOf(k)] || (/^(input|inputValue|argument|target|object|request|value)$/.test(k.tag) && !typeOf(k) ? 'inputPin' : /^(output|outputValue|result|returnValue)$/.test(k.tag) && !typeOf(k) ? 'outputPin' : null);
        if (!pk || k.tag === 'node') continue;
        const p = makeNode(d, pk, 0, 0); p.id = idFor(k); p.name = nameOf(k);
        if (pk === 'valuePin') { const v = k.kids.find(x => x.tag === 'value'); if (v && valueOf(v)) p.name = valueOf(v); }
        p._host = n.id; d.nodes.push(p); map.set(XID(k), p.id);
      }
      if (kind === 'expansionRegion') for (const k of kidsOf(el, 'node')) addNode(k, n.id);
    };
    for (const el of kidsOf(act, 'node')) addNode(el, null);
    for (const el of kidsOf(act, 'ownedNode')) addNode(el, null);
    for (const n of d.nodes) if (n._exp) { const r = map.get(n._exp[1]); if (r) n._host = r; n._side = n._exp[0]; delete n._exp; }
    // csoportok: partíciok (sav) es megszakithato regiok
    const groups = [...kidsOf(act, 'group'), ...kidsOf(act, 'partition')];
    const lanes = [];
    for (const g of groups) {
      const t = typeOf(g);
      if (t === 'ActivityPartition' || g.tag === 'partition') {
        const s = makeNode(d, 'swimlane', 0, 0); s.id = idFor(g); s.name = nameOf(g); d.nodes.push(s); lanes.push(s);
        s._members = String(g.attrs.node || '').split(/\s+/).map(x => map.get(x)).filter(Boolean);
        for (const n of all.filter(x => String(x.attrs.inPartition || '').split(/\s+/).includes(XID(g)))) if (map.has(XID(n)) && !s._members.includes(map.get(XID(n)))) s._members.push(map.get(XID(n)));
      } else if (t === 'InterruptibleActivityRegion') {
        const s = makeNode(d, 'interruptRegion', 0, 0); s.id = idFor(g); s.name = nameOf(g); d.nodes.push(s);
        s._members = String(g.attrs.node || '').split(/\s+/).map(x => map.get(x)).filter(Boolean);
        map.set(XID(g), s.id);
      }
    }
    for (const el of all.filter(x => x.tag === 'edge' && isUnder(x, act))) {
      if (!map.has(el.attrs.source) || !map.has(el.attrs.target)) continue;
      const e = makeEdge(typeOf(el) === 'ObjectFlow' ? 'objectFlow' : 'flow', map.get(el.attrs.source), map.get(el.attrs.target)); e.id = idFor(el);
      const g = el.kids.find(k => k.tag === 'guard');
      const gv = g ? String(valueOf(g)).trim() : '';
      e.label = joinFlow(labelOf(el), gv === 'true' ? '' : gv);
      const w = el.kids.find(k => k.tag === 'weight');
      if (w && valueOf(w) && valueOf(w) !== '1') e.weight = valueOf(w) === '-1' ? '*' : String(valueOf(w));
      if (el.attrs.interrupts) e.interrupting = true;
      d.edges.push(e);
    }
    for (const h of all.filter(x => x.tag === 'handler' && isUnder(x, act))) {
      const from = map.get(XID(h.parent)), to = map.get(h.attrs.exceptionInput) || map.get(h.attrs.handlerBody);
      if (!from || !to) continue;
      const e = makeEdge('exceptionHandler', from, to); e.id = idFor(h);
      const ty = byId.get(h.attrs.exceptionType); if (ty) e.label = nameOf(ty);
      d.edges.push(e);
    }
    notes(act, d, map);
    diagFor.set(XID(act), d);
    d._callRefs = callRefs;
    return d;
  };

  // ---- szekvencia
  const sequenceDiagram = (inter) => {
    const d = newDiagram('sequence', nameOf(inter) || 'Interakció'), map = new Map();
    const lifeOf = new Map();
    for (const l of kidsOf(inter, 'lifeline')) {
      const n = makeNode(d, 'lifeline', 0, 0); n.id = idFor(l);
      const rep = byId.get(l.attrs.represents);
      let cls = '';
      if (rep) { const ty = byId.get(rep.attrs.type) || byId.get(rep.attrs.classifier); cls = ty ? nameOf(ty) : typeName(rep); }
      const obj = nameOf(l) || (rep ? nameOf(rep) : '');
      n.name = cls ? joinInstance(obj === cls ? '' : obj, cls) : obj || 'Életvonal';
      d.nodes.push(n); map.set(XID(l), n.id);
    }
    const msgs = new Map(kidsOf(inter, 'message').map(m => [XID(m), m]));
    let y = 110;
    const seen = new Set(), open = [];
    const placeMsg = (mid) => {
      if (seen.has(mid)) return;
      const m = msgs.get(mid);
      if (!m) return;
      seen.add(mid);
      const se = byId.get(m.attrs.sendEvent), re = byId.get(m.attrs.receiveEvent);
      const a = se && map.get(se.attrs.covered), b = re && map.get(re.attrs.covered);
      if (!a || !b) { warnings.push('Kihagyott üzenet (hiányzó küldő vagy fogadó): ' + (nameOf(m) || mid)); return; }
      const kind = SORT_IN[m.attrs.messageSort || 'synchCall'] || 'sync';
      const e = makeEdge(kind, a, b); e.id = idFor(m);
      let nm = labelOf(m);
      if (!nm && m.attrs.signature) nm = nameOf(byId.get(m.attrs.signature));
      if (!nm && re && re.attrs.event) { const ev = byId.get(re.attrs.event); if (ev && ev.attrs.operation) nm = nameOf(byId.get(ev.attrs.operation)); }
      if (!nm && se && se.attrs.event) { const ev = byId.get(se.attrs.event); if (ev && ev.attrs.operation) nm = nameOf(byId.get(ev.attrs.operation)); }
      const args = kidsOf(m, 'argument').map(valueOf).filter(x => x !== '');
      if (kind === 'reply') e.label = args.length ? (nm ? nm + ' = ' : '') + args.join(', ') : nm;
      else if (kind === 'sync' || kind === 'async') e.label = nm ? nm + '(' + args.join(', ') + ')' : args.join(', ');
      else e.label = nm && !/^(create|destroy)$/i.test(nm) ? nm : '';
      e.y = y; y += a === b ? 62 : 48;
      for (const f of open) for (const id of [a, b]) if (!f._cover.includes(id)) f._cover.push(id);
      d.edges.push(e);
    };
    const walkF = (frags, depth) => {
      for (const f of frags) {
        const t = typeOf(f);
        if (t === 'MessageOccurrenceSpecification' && f.attrs.message) placeMsg(f.attrs.message);
        else if (t === 'CombinedFragment' || t === 'InteractionUse') {
          const n = makeNode(d, 'fragment', 0, 0); n.id = idFor(f); n.name = '';
          n._cover = String(f.attrs.covered || '').split(/\s+/).map(x => map.get(x)).filter(Boolean); n._depth = depth;
          open.push(n);
          const top = y - 18; y += 22;
          if (t === 'InteractionUse') { n.operator = 'ref'; n.guard = labelOf(f) || nameOf(byId.get(f.attrs.refersTo)); n._ref = f.attrs.refersTo; y += 26; }
          else {
            n.operator = f.attrs.interactionOperator || 'seq';   // az UML alaperteke: a hianyzo operator seq
             n.parts = [];
            kidsOf(f, 'operand').forEach((op, k) => {
              const g = op.kids.find(x => x.tag === 'guard'), gv = g ? valueOf(g.kids.find(x => x.tag === 'specification') || g) : '';
              if (k === 0) n.guard = gv ? '[' + gv + ']' : '';
              else { n.parts.push({ dy: y - top - 8, guard: gv ? '[' + gv + ']' : '' }); y += 22; }
              const before = y;
              walkF(kidsOf(op, 'fragment'), depth + 1);
              if (y === before) y += 30;
            });
          }
          open.pop();
          n.y = top; n.h = y - top + 4; y += 30;
          d.nodes.push(n);
        }
      }
    };
    walkF(kidsOf(inter, 'fragment'), 0);
    for (const mid of msgs.keys()) placeMsg(mid);
    notes(inter, d, map);
    diagFor.set(XID(inter), d);
    return d;
  };

  // ---- a modell bejarasa
  const behaviors = all.filter(n => /^(StateMachine|Activity|Interaction)$/.test(typeOf(n)) && !n.kids.some(a => a.attrs.source === 'UMLStudio' && a.kids.some(x => x.attrs.key === 'placeholder')));
  const hasClasses = owner => kidsOf(owner, 'packagedElement').some(el => CLS_IN[typeOf(el)] || (typeOf(el) === 'Association' && !caseAssoc(el)));
  const hasUseCases = owner => kidsOf(owner, 'packagedElement').some(el => typeOf(el) === 'Actor' || typeOf(el) === 'UseCase');
  const packages = [model, ...all.filter(n => n !== model && typeOf(n) === 'Package' && n.tag === 'packagedElement')];
  const done = new Set();
  for (const p of packages) {
    if (done.has(p)) continue;
    const title = p === model ? '' : nameOf(p);
    const sv = saved(p);
    if (sv && sv.type === 'usecase') { const d = useCaseDiagram(p, title || 'Használati esetek'); d.id = idFor(p); pending.push([d, sv]); continue; }
    if (hasClasses(p) || (sv && sv.type === 'class')) {
      const { d, parentOf } = classDiagram(p, title || 'Osztálydiagram');
      if (p !== model) d.id = idFor(p);
      d._parentOf = parentOf;
      pending.push([d, sv]);
      // a sajat exportban a beagyazott csomagok a diagram kereteit jelentik
      for (const q of all.filter(x => x !== p && typeOf(x) === 'Package' && isUnder(x, p))) done.add(q);
    }
    if (hasUseCases(p) && !(sv && sv.type === 'class')) { const d = useCaseDiagram(p, title || 'Használati esetek'); if (p !== model && !hasClasses(p)) d.id = idFor(p); pending.push([d, sv && sv.type === 'usecase' ? sv : null]); }
  }
  for (const b of behaviors) {
    const t = typeOf(b), sv = saved(b);
    const d = t === 'StateMachine' ? stateDiagram(b) : t === 'Activity' ? activityDiagram(b) : sequenceDiagram(b);
    d.id = idFor({ attrs: { 'xmi:id': XID(b) } });
    pending.push([d, sv]);
  }
  // diagramok kozotti hivatkozasok (alallapotgep, viselkedeshivas, ref)
  for (const [d] of pending) {
    for (const [n, ref] of d._subRefs || []) { const t = diagFor.get(ref); n.ref = t ? t.id : ''; }
    for (const [n, ref] of d._callRefs || []) { const t = diagFor.get(ref); n.ref = t ? t.id : ''; if (!n.name && t) n.name = ''; }
    for (const n of d.nodes) if (n._ref) { const t = diagFor.get(n._ref); if (t) n.ref = t.id; }
  }
  // az ures viselkedes is megmarad (hivatkozhat ra alallapotgep vagy viselkedeshivas)
  for (const [d, sv] of pending) {
    if (!d.nodes.length && (d.type === 'class' || d.type === 'usecase') && !sv) continue;
    if (!d.nodes.length) { if (sv) Object.assign(d, { name: sv.name || d.name, style: sv.style || d.style }); project.diagrams.push(d); continue; }
    if (sv && mergeSaved(d, sv)) { project.diagrams.push(d); continue; }
    arrange(d);
    project.diagrams.push(d);
  }
  for (const d of project.diagrams) {
    for (const k of ['_subRefs', '_callRefs', '_regions', '_parentOf']) delete d[k];
    for (const n of d.nodes) for (const k of Object.keys(n)) if (k[0] === '_') delete n[k];
  }
  if (!project.diagrams.length) throw new Error('Az XMI-fájlban nincs beolvasható diagramelem (osztály, használati eset, állapotgép, aktivitás vagy interakció).');
  normalizeProject(project);
  return { project, warnings };
}

// ---------------------------------------------------------------- mentett elrendezes visszatoltese
const SEM_NODE = ['name', 'attrs', 'ops', 'abstract', 'text', 'extPoints', 'ref', 'role', 'mode', 'stereotype', 'operator', 'guard'];
const SEM_EDGE = ['from', 'to', 'label', 'srcMult', 'tgtMult', 'srcRole', 'tgtRole', 'navigable', 'srcNav', 'srcAgg', 'tgtAgg', 'extPoint', 'weight', 'interrupting'];
const KIND_COMPAT = { centralBuffer: ['object'], state: ['submachine'], composite: ['state'], decision: ['decision'], inputPin: ['inputPin', 'valuePin'], action: ['callBehavior'] };
function mergeSaved(d, sv) {
  const old = new Map(sv.nodes.map(n => [n.id, n])), oldE = new Map((sv.edges || []).map(e => [e.id, e]));
  if (!d.nodes.some(n => old.has(n.id))) return false;
  d.name = sv.name || d.name;
  for (const k of ['style', 'grid', 'activations', 'autoReply', 'hops']) if (sv[k] !== undefined) d[k] = sv[k];
  const nodes = [];
  for (const n of d.nodes) {
    const o = old.get(n.id);
    if (!o) { layoutNode(n); n.x = 40; n.y = 40 + nodes.length * 10; nodes.push(n); continue; }
    const m = Object.assign({}, o);
    for (const k of SEM_NODE) if (n[k] !== undefined && (n[k] !== '' || k === 'name' || k === 'text')) m[k] = n[k];
    if (o.kind !== n.kind && !(KIND_COMPAT[n.kind] || []).includes(o.kind)) m.kind = n.kind;
    // a jegyzet / kenyszer szoveget, a fragmens reszeit a mentett valtozat orzi
    if (o.kind === 'fragment') { m.parts = o.parts; m.guard = o.guard; }
    nodes.push(m);
  }
  const ids = new Set(nodes.map(n => n.id));
  // a sajat exportban nem abrazolt keretek (pl. rendszerhatar nelkuli csomag) a mentesbol
  for (const o of sv.nodes) if (!ids.has(o.id) && ['package', 'system', 'swimlane', 'interruptRegion'].includes(o.kind)) { nodes.push(Object.assign({}, o)); ids.add(o.id); }
  const edges = [];
  for (const e of d.edges) {
    const o = oldE.get(e.id) || (e.kind === 'noteLink' ? (sv.edges || []).find(x => x.kind === 'noteLink' && ((x.from === e.from && x.to === e.to) || (x.from === e.to && x.to === e.from))) : null);
    if (!o) { edges.push(e); continue; }
    const m = Object.assign({}, o);
    for (const k of SEM_EDGE) if (e[k] !== undefined) m[k] = e[k];
    // a felirat XMI-ben egyszerusodhet (zarojelek, szogletes zarojel): ha lenyegeben azonos, a mentett alak marad
    const norm = t => String(t || '').replace(/[\s()[\]]/g, '');
    if (norm(e.label) === norm(o.label)) m.label = o.label;
    if (e.kind === 'exceptionHandler' && !e.label) m.label = o.label || '';
    if (o.kind !== e.kind && !(ASSOC_KINDS.has(o.kind) && ASSOC_KINDS.has(e.kind))) m.kind = e.kind;
    if (ASSOC_KINDS.has(m.kind)) syncAssocKind(m);
    if (d.type === 'sequence' && o.y !== undefined) m.y = o.y;
    edges.push(m);
  }
  d.nodes = nodes; d.edges = edges.filter(e => ids.has(e.from) && ids.has(e.to));
  return true;
}

// ---------------------------------------------------------------- automatikus elrendezes (idegen fajl)
function arrange(d) {
  if (d.type === 'sequence') return arrangeSequence(d);
  const PH = 'state';
  // tartalmazo keretek: osszetett allapot, kiterjesztesi regio, csomag
  const parentOf = new Map();
  for (const n of d.nodes) if (n._parent) parentOf.set(n.id, n._parent);
  if (d._parentOf) for (const [k, v] of d._parentOf) parentOf.set(k, v);
  const kidsOf = id => d.nodes.filter(n => parentOf.get(n.id) === id && !n._host && !n._border);
  const free = n => !n._host && !n._border && !['swimlane', 'interruptRegion', 'system', 'note', 'constraint'].includes(n.kind);
  const top = d.nodes.filter(n => free(n) && !parentOf.has(n.id));
  const shift = (n, dx, dy) => { n.x += dx; n.y += dy; for (const k of d.nodes) if (parentOf.get(k.id) === n.id) shift(k, dx, dy); };
  const regs = d._regions || new Map();
  const level = (items, ownerId) => {
    if (!items.length) return { x: 0, y: 0, w: 0, h: 0 };
    const temp = [], real = new Map();
    for (const n of items) {
      const kids = kidsOf(n.id);
      if (kids.length || NODE_KINDS[n.kind].back) {
        const head = n.kind === 'composite' ? 34 + lines(n.text).length * 15 : n.kind === 'expansionRegion' ? 40 : 34;
        // tobb regio: egymas alatt, elvalaszto vonallal
        const groups = n.kind === 'composite' && regs.get(n.id) && regs.get(n.id).length > 1 ? regs.get(n.id).map(r => kids.filter(k => r.list.includes(k.id))) : [kids];
        let yy = 0, ww = 0;
        const boxes = groups.map(g => { const b = level(g, n.id); return b; });
        boxes.forEach((b, i) => { const g = groups[i]; for (const k of g) shift(k, -b.x, -b.y + yy); yy += b.h + 30; ww = Math.max(ww, b.w); });
        if (!kids.length) { layoutNode(n); ww = Math.max(0, n.w - 60); yy = Math.max(30, n.h - head) + 30; }
        n._inner = { w: ww, h: yy - 30, head, cuts: boxes.slice(0, -1).reduce((acc, b) => (acc.push((acc.length ? acc[acc.length - 1] : 0) + b.h + 30), acc), []) };
        const ph = { id: n.id, kind: PH, name: n.name, text: '', minW: ww + 60, minH: yy - 30 + head + 30, x: 0, y: 0, w: 0, h: 0 };
        temp.push(ph); real.set(n.id, [n, ph]);
      } else temp.push(n);
    }
    const ids = new Set(items.map(n => n.id));
    const up = id => { let x = id; const host = d.nodes.find(n => n.id === x); if (host && (host._host || host._border)) x = host._host || host._border; while (x !== undefined && !ids.has(x)) x = parentOf.get(x); return x; };
    const edges = d.edges.map(e => Object.assign({}, e, { from: up(e.from), to: up(e.to), wps: [] })).filter(e => e.from && e.to && e.from !== e.to);
    autoLayout({ type: d.type, nodes: temp, edges });
    for (const [n, ph] of real.values()) {
      const dx = ph.x + 30, dy = ph.y + n._inner.head;
      for (const k of kidsOf(n.id)) shift(k, dx, dy);
      n.x = ph.x; n.y = ph.y; n.w = ph.w; n.h = ph.h;
      if (n.kind === 'composite') n.parts = n._inner.cuts.map(c => ({ dy: n._inner.head + c - 15, guard: '' }));
    }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const n of items) { x1 = Math.min(x1, n.x); y1 = Math.min(y1, n.y); x2 = Math.max(x2, n.x + n.w); y2 = Math.max(y2, n.y + n.h); }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  level(top, null);
  // savok: minden partíció egy oszlop, a sajat elemeivel
  const lanes = d.nodes.filter(n => n.kind === 'swimlane');
  if (lanes.length) {
    for (const n of d.nodes) if (free(n)) n.y += 50;
    let cx = 20, maxY = 0;
    for (const n of d.nodes) if (free(n)) maxY = Math.max(maxY, n.y + n.h);
    for (const s of lanes) {
      const mem = (s._members || []).map(id => d.nodes.find(n => n.id === id)).filter(n => n && free(n) && !parentOf.has(n.id));
      if (!mem.length) { s.x = cx; s.y = 10; s.w = 160; s.h = maxY + 30; cx += 160; continue; }
      const x1 = Math.min(...mem.map(n => n.x)), x2 = Math.max(...mem.map(n => n.x + n.w));
      for (const n of mem) shift(n, cx + 30 - x1, 0);
      s.x = cx; s.y = 10; s.w = x2 - x1 + 60; s.h = maxY + 30; cx += s.w;
    }
    const rest = d.nodes.filter(n => free(n) && !parentOf.has(n.id) && !lanes.some(s => (s._members || []).includes(n.id)));
    if (rest.length) { const x1 = Math.min(...rest.map(n => n.x)); for (const n of rest) shift(n, cx + 40 - x1, 0); }
  }
  // pinek a gazdaelem keretén; kiterjesztesi csomopontok a regio felso / also szelen; belepesi / kilepesi pontok oldalt
  const byId = new Map(d.nodes.map(n => [n.id, n]));
  const hosted = new Map();
  for (const n of d.nodes) { const h = n._host || n._border; if (h) { if (!hosted.has(h)) hosted.set(h, []); hosted.get(h).push(n); } }
  for (const [hid, list] of hosted) {
    const h = byId.get(hid);
    if (!h) continue;
    const ins = list.filter(p => p.kind === 'inputPin' || p.kind === 'valuePin' || p.kind === 'entryPoint' || (p.kind === 'expansionNode' && p._side !== 'out'));
    const outs = list.filter(p => !ins.includes(p));
    const side = (arr, y, vertical) => arr.forEach((p, i) => {
      layoutNode(p);
      if (vertical) { p.x = Math.round((y ? h.x + h.w : h.x) - p.w / 2); p.y = Math.round(h.y + h.h * (i + 1) / (arr.length + 1) - p.h / 2); }
      else { p.x = Math.round(h.x + h.w * (i + 1) / (arr.length + 1) - p.w / 2); p.y = Math.round((y ? h.y + h.h : h.y) - p.h / 2); }
    });
    const vertical = h.kind === 'composite';
    side(ins, 0, vertical); side(outs, 1, vertical);
  }
  // keretek a tagjaik kore: megszakithato regio, rendszerhatar
  for (const f of d.nodes.filter(n => n.kind === 'interruptRegion' || n.kind === 'system')) {
    const mem = (f._members || []).map(id => byId.get(id)).filter(Boolean);
    if (!mem.length) { f.x = 0; f.y = 0; continue; }
    const pad = f.kind === 'system' ? 30 : 22, x1 = Math.min(...mem.map(n => n.x)), y1 = Math.min(...mem.map(n => n.y)), x2 = Math.max(...mem.map(n => n.x + n.w)), y2 = Math.max(...mem.map(n => n.y + n.h));
    f.x = x1 - pad; f.y = y1 - pad - (f.kind === 'system' ? 20 : 0); f.w = x2 - x1 + pad * 2; f.h = y2 - y1 + pad * 2 + (f.kind === 'system' ? 20 : 0);
  }
  // a szereplok a rendszerhatar ele kerulnek
  if (d.type === 'usecase') {
    const sys = d.nodes.filter(n => n.kind === 'system');
    for (const a of d.nodes.filter(n => n.kind === 'actor')) for (const s of sys) if (xInside(s, a)) a.x = s.x - a.w - 40;
  }
  // jegyzetek es kenyszerek a diagram mellett
  let ny = 20;
  const right = Math.max(0, ...d.nodes.filter(n => n.kind !== 'note' && n.kind !== 'constraint').map(n => n.x + n.w));
  for (const n of d.nodes.filter(x => x.kind === 'note' || x.kind === 'constraint')) { layoutNode(n); n.x = right + 60; n.y = ny; ny += n.h + 20; }
  // nem negativ koordinatak
  const minX = Math.min(...d.nodes.map(n => n.x)), minY = Math.min(...d.nodes.map(n => n.y));
  for (const n of d.nodes) { n.x = Math.round(n.x - minX + 40); n.y = Math.round(n.y - minY + 40); }
}

function arrangeSequence(d) {
  const life = d.nodes.filter(n => n.kind === 'lifeline');
  let x = 40;
  for (const n of life) { layoutNode(n); n.x = x; n.y = 30; x += Math.max(n.w + 60, 170); }
  const cx = n => n.x + n.w / 2;
  for (const f of d.nodes.filter(n => n.kind === 'fragment')) {
    const cov = (f._cover && f._cover.length ? f._cover : life.map(n => n.id)).map(id => life.find(n => n.id === id)).filter(Boolean);
    const a = Math.min(...cov.map(cx)), b = Math.max(...cov.map(cx)), pad = 70 - (f._depth || 0) * 12;
    f.x = Math.round(a - pad); f.w = Math.round(b - a + pad * 2);
  }
  for (const n of d.nodes.filter(x => x.kind === 'note')) { layoutNode(n); n.x = x + 20; n.y = 60; }
}
