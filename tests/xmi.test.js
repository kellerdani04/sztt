'use strict';
// XMI 2.1 csere (Modelio-kompatibilis UML2): XML-olvaso, export, oda-vissza ut, idegen (Modelio-szeru) fajl importja.
const test = require('node:test');
const assert = require('node:assert');
global.document = { createElement: () => ({ getContext: () => ({ measureText: (s) => ({ width: String(s).length * 7 }) }) }) };
const { load } = require('./load');
const M = load(['model.js', 'members.js', 'routing.js', 'render.js', 'layout.js', 'xmi.js'],
  'newProject, newDiagram, makeNode, makeEdge, layoutNode, exportXMI, importXMI, parseXml');

function add(d, kind, name, x, y, extra) {
  const n = M.makeNode(d, kind, x, y); n.name = name; Object.assign(n, extra || {}); M.layoutNode(n); d.nodes.push(n); return n;
}
function link(d, kind, a, b, extra) { const e = M.makeEdge(kind, a.id, b.id); Object.assign(e, extra || {}); d.edges.push(e); return e; }

function sampleProject() {
  const p = M.newProject('Webshop');
  const c = M.newDiagram('class', 'Osztályok');
  const shape = add(c, 'class', 'Termek', 40, 40, { abstract: true, attrs: '- nev : String\n- db : int {static}\n+ ar : double [0..1] = 0', ops: '+ ar(kedvezmeny : int) : double {abstract}\n+ szamol() : int {static}' });
  const konyv = add(c, 'class', 'Konyv', 40, 300);
  const i = add(c, 'interface', 'Arazhato', 400, 40, { ops: '+ ar(kedvezmeny : int) : double' });
  const kosar = add(c, 'class', 'Kosar', 400, 300);
  const e = add(c, 'enum', 'Allapot', 700, 40, { attrs: 'UJ\nFIZETVE' });
  link(c, 'generalization', konyv, shape);
  link(c, 'realization', shape, i);
  link(c, 'composition', kosar, shape, { srcAgg: 'composite', srcRole: 'kosar', tgtRole: 'tetelek', srcMult: '1', tgtMult: '0..*', navigable: true });
  link(c, 'dependency', kosar, e);
  const note = add(c, 'note', '', 700, 300); note.text = 'Megjegyzés a kosárhoz';
  link(c, 'noteLink', note, kosar);
  const u = M.newDiagram('usecase', 'Használati esetek');
  const sys = add(u, 'system', 'Webshop', 200, 20, { w: 360, h: 260 });
  const vevo = add(u, 'actor', 'Vevő', 20, 100, { role: 'primary' });
  const rendel = add(u, 'usecase', 'Rendelés', 260, 80, { extPoints: 'fizetés' });
  const fizet = add(u, 'usecase', 'Fizetés', 260, 190);
  const kupon = add(u, 'usecase', 'Kupon', 420, 190);
  link(u, 'association', vevo, rendel, { srcMult: '1', tgtMult: '*' });
  link(u, 'include', rendel, fizet);
  link(u, 'extend', kupon, rendel, { extPoint: 'fizetés', label: '[van kupon]' });
  void sys;
  const sub = M.newDiagram('state', 'Fizetés');
  const s = M.newDiagram('state', 'Rendelés');
  const s0 = add(s, 'initial', '', 20, 20);
  const uj = add(s, 'state', 'Új', 100, 20, { text: 'entry / naplóz\ndo / vár' });
  const comp = add(s, 'composite', 'Feldolgozás', 60, 140, { w: 360, h: 220 });
  const c0 = add(s, 'initial', '', 90, 200);
  const cs = add(s, 'state', 'Csomagol', 160, 200);
  const fz = add(s, 'submachine', 'Fizet', 600, 20, { ref: sub.id });
  const ch = add(s, 'choice', '', 300, 30);
  const vege = add(s, 'final', '', 700, 200);
  link(s, 'transition', s0, uj);
  link(s, 'transition', uj, ch, { label: 'megrendel [tetelek > 0] / visszaigazol' });
  link(s, 'transition', ch, comp, { label: '[raktaron]' });
  link(s, 'transition', ch, fz, { label: '[else]' });
  link(s, 'transition', c0, cs);
  link(s, 'transition', comp, vege);
  const a = M.newDiagram('activity', 'Feldolgozás');
  const lane = add(a, 'swimlane', 'Raktár', 0, 0, { w: 520, h: 520 });
  const ai = add(a, 'initial', '', 60, 30);
  const act = add(a, 'action', 'Ellenőriz', 30, 100);
  const pin = add(a, 'inputPin', 'rendelés', 23, 115);
  const dec = add(a, 'decision', '', 60, 200);
  const cb = add(a, 'callBehavior', 'Fizetés', 200, 200, { ref: '' });
  const reg = add(a, 'expansionRegion', '', 100, 290, { w: 300, h: 150, mode: 'parallel' });
  const en = add(a, 'expansionNode', '', 230, 283);
  const tetel = add(a, 'action', 'Tétel csomagolása', 180, 340);
  const hiba = add(a, 'action', 'Hiba kezelése', 600, 100);
  const buf = add(a, 'centralBuffer', 'Rendelések', 600, 250);
  const af = add(a, 'final', '', 60, 470);
  void lane;
  link(a, 'flow', ai, act);
  link(a, 'objectFlow', buf, pin, { weight: '3' });
  link(a, 'flow', act, dec);
  link(a, 'flow', dec, cb, { label: '[fizetős]' });
  link(a, 'flow', dec, en, { label: '[ingyenes]' });
  link(a, 'objectFlow', en, tetel);
  link(a, 'flow', cb, af);
  link(a, 'exceptionHandler', act, hiba, { label: 'Hiba' });
  const q = M.newDiagram('sequence', 'Bejelentkezés');
  const l1 = add(q, 'lifeline', 'v : Vevo', 40, 30), l2 = add(q, 'lifeline', ': Kosar', 240, 30), l3 = add(q, 'lifeline', 'b : Bank', 440, 30);
  const fr = add(q, 'fragment', '', 20, 150, { w: 480, h: 150, operator: 'alt', guard: '[fedezet]', parts: [{ dy: 80, guard: '[else]' }] });
  link(q, 'sync', l1, l2, { label: 'fizet(osszeg)', y: 110 });
  link(q, 'sync', l2, l3, { label: 'terhel(osszeg)', y: 190 });
  link(q, 'reply', l3, l2, { label: 'ok', y: 210 });
  link(q, 'async', l2, l1, { label: 'hiba()', y: 260 });
  link(q, 'destroy', l1, l2, { y: 330 });
  void fr;
  p.diagrams.push(c, u, s, sub, a, q);
  return p;
}
const shape = d => ({
  type: d.type, name: d.name,
  nodes: d.nodes.map(n => [n.kind, n.name || n.text || '', n.attrs || '', n.ops || '', n.abstract || false, n.role || '', n.mode || '', n.extPoints || ''].join('|')).sort(),
  edges: d.edges.map(e => { const f = d.nodes.find(n => n.id === e.from), t = d.nodes.find(n => n.id === e.to); return [e.kind, f.kind + ':' + (f.name || f.text), t.kind + ':' + (t.name || t.text), e.label || '', e.weight || ''].join('|'); }).sort()
});

test('XML-olvaso: entitasok, CDATA, megjegyzes, onzaro elemek, hibas szerkezet', () => {
  const r = M.parseXml('<?xml version="1.0"?><!-- x --><a b="1 &lt; 2" c=\'&quot;q&quot;\'><c/><d>t&amp;x<![CDATA[<raw>]]></d></a>');
  assert.strictEqual(r.tag, 'a');
  assert.strictEqual(r.attrs.b, '1 < 2');
  assert.strictEqual(r.attrs.c, '"q"');
  assert.strictEqual(r.kids.length, 2);
  assert.strictEqual(r.kids[1].text, 't&x<raw>');
  assert.throws(() => M.parseXml('<a><b></a>'), /Hibás XML/);
  assert.throws(() => M.parseXml('<a>'), /lezáratlan/);
});

test('export: Modelio-fejlec, minden diagram egy UML-elem, tagok es kapcsolatok UML2 alakban', () => {
  const p = sampleProject(), x = M.exportXMI(p);
  assert.match(x, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<uml:Model xmi:version="2.1" xmlns:xmi="http:\/\/schema.omg.org\/spec\/XMI\/2.1" xmlns:uml="http:\/\/www.eclipse.org\/uml2\/3.0.0\/UML"/);
  assert.match(x, /source="Objing"[\s\S]*name="exporterVersion"[\s\S]*value="3.0.0"/);
  for (const t of ['uml:Package', 'uml:StateMachine', 'uml:Activity', 'uml:Interaction', 'uml:Class', 'uml:Interface', 'uml:Enumeration', 'uml:Actor', 'uml:UseCase', 'uml:Component',
    'uml:OpaqueAction', 'uml:CallBehaviorAction', 'uml:DecisionNode', 'uml:CentralBufferNode', 'uml:ExpansionRegion', 'uml:ExpansionNode', 'uml:ExceptionHandler', 'uml:ActivityPartition',
    'uml:CombinedFragment', 'uml:MessageOccurrenceSpecification', 'uml:DestructionOccurrenceSpecification', 'uml:Pseudostate', 'uml:FinalState'])
    assert.ok(x.includes('"' + t + '"'), t);
  assert.match(x, /ownedAttribute[^>]*name="db"[^>]*isStatic="true"/);
  assert.match(x, /ownedOperation[^>]*name="ar"[^>]*isAbstract="true"/);
  assert.match(x, /href="pathmap:\/\/UML_LIBRARIES\/UMLPrimitiveTypes.library.uml#Integer"/);
  assert.match(x, /<generalization xmi:id="[^"]+" general="/);
  assert.match(x, /<interfaceRealization [^>]*contract="/);
  assert.match(x, /aggregation="composite"/);
  assert.match(x, /messageSort="synchCall"[\s\S]*messageSort="reply"[\s\S]*messageSort="deleteMessage"/);
  assert.match(x, /interactionOperator="alt"/);
  assert.match(x, /<weight xmi:type="uml:LiteralInteger" [^>]*value="3"/);
  assert.match(x, /mode="parallel"/);
  assert.match(x, /key="actorRole" value="Primary"/);
  assert.match(x, /<extend [^>]*extensionLocation="[^"]+"/);
  assert.match(x, /submachine="/);
  assert.match(x, /<entry xmi:type="uml:OpaqueBehavior"/);
  // jol formalt: sajat olvasonk is beolvassa
  assert.strictEqual(M.parseXml(x).tag, 'uml:Model');
});

test('oda-vissza: a sajat XMI ugyanazt a projektet adja (elrendezessel)', () => {
  const p = sampleProject(), back = M.importXMI(M.exportXMI(p)).project;
  assert.strictEqual(back.name, 'Webshop');
  assert.deepStrictEqual(back.diagrams.map(d => d.type + ':' + d.name), p.diagrams.map(d => d.type + ':' + d.name));
  p.diagrams.forEach((d, k) => {
    assert.deepStrictEqual(shape(back.diagrams[k]), shape(d), d.name);
    for (const n of d.nodes) {
      const m = back.diagrams[k].nodes.find(x => x.id === n.id);
      assert.ok(m, d.name + ': ' + n.kind);
      assert.deepStrictEqual([m.x, m.y], [n.x, n.y], d.name + ': ' + n.kind + ' helye');
    }
  });
  // a diagramok kozotti hivatkozas megmarad
  const sm = back.diagrams[2].nodes.find(n => n.kind === 'submachine');
  assert.strictEqual(sm.ref, back.diagrams[3].id);
  // a szekvencia uzeneteinek sorrendje es az alt agai
  const q = back.diagrams[5];
  assert.deepStrictEqual(q.edges.slice().sort((a, b) => a.y - b.y).map(e => e.label), ['fizet(osszeg)', 'terhel(osszeg)', 'ok', 'hiba()', '']);
  assert.deepStrictEqual(q.nodes.find(n => n.kind === 'fragment').parts.map(x => x.guard), ['[else]']);
});

test('idegen fajl (elrendezes nelkul): ugyanaz a modell, automatikus elrendezessel', () => {
  const p = sampleProject();
  const x = M.exportXMI(p).replace(/<eAnnotations xmi:id="[^"]+" source="UMLStudio">[\s\S]*?<\/eAnnotations>/g, '');
  assert.ok(!x.includes('UMLStudio'));
  const back = M.importXMI(x).project;
  p.diagrams.forEach((d, k) => {
    const b = back.diagrams[k], s1 = shape(d), s2 = shape(b);
    // a sajat jelolesu reszletek nelkul is: elemfajtak, nevek, kapcsolatok
    assert.deepStrictEqual(s2.edges.length, s1.edges.length, d.name);
    assert.deepStrictEqual(s2.nodes.map(t => t.split('|')[0]).sort(), s1.nodes.map(t => t.split('|')[0]).map(k2 => k2 === 'centralBuffer' ? 'centralBuffer' : k2).sort(), d.name);
    for (const n of b.nodes) assert.ok(n.x >= 0 && n.y >= 0 && n.w > 0 && n.h > 0, d.name + ': ' + n.kind + ' helye');
  });
  // pin a gazdaelem keretén, kiterjesztesi csomopont a regio keretén, a tetel a regioban
  const a = back.diagrams[4], at = k => a.nodes.find(n => n.kind === k);
  const host = a.nodes.find(n => n.name === 'Ellenőriz'), pin = at('inputPin');
  const c = { x: pin.x + pin.w / 2, y: pin.y + pin.h / 2 };
  assert.ok(Math.abs(c.y - host.y) < 1 || Math.abs(c.y - host.y - host.h) < 1 || Math.abs(c.x - host.x) < 1 || Math.abs(c.x - host.x - host.w) < 1, 'a pin a gazda szelen');
  const reg = at('expansionRegion'), tet = a.nodes.find(n => n.name === 'Tétel csomagolása');
  assert.ok(tet.x > reg.x && tet.x + tet.w < reg.x + reg.w && tet.y > reg.y && tet.y + tet.h < reg.y + reg.h, 'a tetel a regio belsejeben');
  const lane = at('swimlane');
  assert.ok(host.x > lane.x && host.x + host.w < lane.x + lane.w, 'az akcio a savjaban');
  // az osszetett allapot tartalmazza a belso allapotot
  const s = back.diagrams[2], comp = s.nodes.find(n => n.kind === 'composite'), cs = s.nodes.find(n => n.name === 'Csomagol');
  assert.ok(cs.x > comp.x && cs.y > comp.y && cs.x + cs.w < comp.x + comp.w && cs.y + cs.h < comp.y + comp.h);
  // a fragmens lefedi az uzenetek eletvonalait
  const q = back.diagrams[5], f = q.nodes.find(n => n.kind === 'fragment');
  for (const l of q.nodes.filter(n => n.kind === 'lifeline' && !/^v/.test(n.name))) assert.ok(l.x + l.w / 2 > f.x && l.x + l.w / 2 < f.x + f.w);
  assert.deepStrictEqual(q.nodes.filter(n => n.kind === 'lifeline').map(n => n.name), ['v : Vevo', ': Kosar', 'b : Bank']);
});

// Modelio-szeru (kezzel irt) bemenet: OpaqueExpression orfeltetel, pinek inputValue alakban, "Decision-Merge" nevek,
// beagyazott regio, kapcsolodasi pont, ownedRule orfeltetel, nevtelen uzenetek muveleti esemennyel.
const MODELIO = `<?xml version="1.0" encoding="UTF-8"?>
<uml:Model xmi:version="2.1" xmlns:xmi="http://schema.omg.org/spec/XMI/2.1" xmlns:uml="http://www.eclipse.org/uml2/3.0.0/UML" xmi:id="_m" name="minta">
  <eAnnotations xmi:id="_a" source="Objing"><contents xmi:type="uml:Property" xmi:id="_a1" name="exporterVersion"><defaultValue xmi:type="uml:LiteralString" xmi:id="_a2" value="3.0.0"/></contents></eAnnotations>
  <packagedElement xmi:type="uml:Class" xmi:id="_c1" name="Ora">
    <ownedAttribute xmi:id="_c1a" name="ido" visibility="private" isUnique="false"><type xmi:type="uml:PrimitiveType" href="pathmap://UML_LIBRARIES/UMLPrimitiveTypes.library.uml#Integer"/><upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:id="_u" value="1"/><lowerValue xmi:type="uml:LiteralInteger" xmi:id="_l" value="1"/></ownedAttribute>
    <ownedAttribute xmi:id="_c1b" name="kijelzo" visibility="private" type="_c2" association="_as"/>
    <ownedOperation xmi:id="_op1" name="tick" visibility="public"/>
    <ownedOperation xmi:id="_op2" name="olvas" visibility="public"><ownedParameter xmi:id="_r" direction="return"><type xmi:type="uml:PrimitiveType" href="pathmap://UML_LIBRARIES/UMLPrimitiveTypes.library.uml#String"/></ownedParameter></ownedOperation>
  </packagedElement>
  <packagedElement xmi:type="uml:Class" xmi:id="_c2" name="Kijelzo"/>
  <packagedElement xmi:type="uml:Association" xmi:id="_as" memberEnd="_c1b _e2"><ownedEnd xmi:id="_e2" type="_c1" association="_as"><lowerValue xmi:type="uml:LiteralInteger" xmi:id="_l2"/></ownedEnd></packagedElement>
  <packagedElement xmi:type="uml:Activity" xmi:id="_act" name="Folyamat">
    <node xmi:type="uml:InitialNode" xmi:id="_n0" name="Initial" outgoing="_f0"/>
    <node xmi:type="uml:OpaqueAction" xmi:id="_n1" name="Beolvas" incoming="_f0" outgoing="_f1">
      <inputValue xmi:type="uml:InputPin" xmi:id="_pin" name="adat"/>
    </node>
    <node xmi:type="uml:DecisionNode" xmi:id="_n2" name="Decision-Merge" incoming="_f1" outgoing="_f2 _f3"/>
    <node xmi:type="uml:OpaqueAction" xmi:id="_n3" name="Feldolgoz" incoming="_f2"/>
    <node xmi:type="uml:ActivityFinalNode" xmi:id="_n4" name="Final" incoming="_f3"/>
    <node xmi:type="uml:CentralBufferNode" xmi:id="_n5" name="Puffer" outgoing="_f4"/>
    <edge xmi:type="uml:ControlFlow" xmi:id="_f0" name="ControlFlow" source="_n0" target="_n1"/>
    <edge xmi:type="uml:ControlFlow" xmi:id="_f1" name="ControlFlow" source="_n1" target="_n2"/>
    <edge xmi:type="uml:ControlFlow" xmi:id="_f2" name="ControlFlow" source="_n2" target="_n3"><guard xmi:type="uml:OpaqueExpression" xmi:id="_g1"><body>x &gt; 0</body></guard></edge>
    <edge xmi:type="uml:ControlFlow" xmi:id="_f3" name="ControlFlow" source="_n2" target="_n4"><guard xmi:type="uml:OpaqueExpression" xmi:id="_g2"><body>else</body></guard></edge>
    <edge xmi:type="uml:ObjectFlow" xmi:id="_f4" name="ObjectFlow" source="_n5" target="_pin"/>
  </packagedElement>
  <packagedElement xmi:type="uml:StateMachine" xmi:id="_sm" name="Gep">
    <region xmi:id="_r0" name="Region">
      <subvertex xmi:type="uml:Pseudostate" xmi:id="_s0" name="Initial"/>
      <subvertex xmi:type="uml:State" xmi:id="_s1" name="Ures"><entry xmi:type="uml:OpaqueBehavior" xmi:id="_b1" name="x"><body>nulláz</body></entry></subvertex>
      <subvertex xmi:type="uml:State" xmi:id="_s2" name="Mukodik">
        <connectionPoint xmi:type="uml:Pseudostate" xmi:id="_cp" name="be" kind="entryPoint"/>
        <region xmi:id="_r1" name="Region"><subvertex xmi:type="uml:State" xmi:id="_s3" name="Belso"/></region>
        <region xmi:id="_r2" name="Region"><subvertex xmi:type="uml:State" xmi:id="_s4" name="Masik"/></region>
      </subvertex>
      <transition xmi:id="_t0" source="_s0" target="_s1"/>
      <transition xmi:id="_t1" source="_s1" target="_cp" guard="_rule"><trigger xmi:id="_tr" name="start"/></transition>
      <transition xmi:id="_t2" source="_cp" target="_s3"/>
    </region>
    <ownedRule xmi:type="uml:Constraint" xmi:id="_rule"><specification xmi:type="uml:LiteralString" xmi:id="_rs" value="kesz"/></ownedRule>
  </packagedElement>
  <packagedElement xmi:type="uml:InstanceSpecification" xmi:id="_is" name="o" classifier="_c1"/>
  <packagedElement xmi:type="uml:Interaction" xmi:id="_int" name="Interaction">
    <lifeline xmi:id="_l1" name="o" represents="_is"/>
    <lifeline xmi:id="_lk" name="k"/>
    <fragment xmi:type="uml:MessageOccurrenceSpecification" xmi:id="_m1s" covered="_lk" message="_m1" event="_ev"/>
    <fragment xmi:type="uml:MessageOccurrenceSpecification" xmi:id="_m1r" covered="_l1" message="_m1" event="_ev2"/>
    <fragment xmi:type="uml:CombinedFragment" xmi:id="_cf" interactionOperator="loop" covered="_l1">
      <operand xmi:id="_o1"><guard xmi:type="uml:InteractionConstraint" xmi:id="_ig"><specification xmi:type="uml:LiteralString" xmi:id="_igs" value="i &lt; 3"/></guard>
        <fragment xmi:type="uml:MessageOccurrenceSpecification" xmi:id="_m2s" covered="_l1" message="_m2"/>
        <fragment xmi:type="uml:MessageOccurrenceSpecification" xmi:id="_m2r" covered="_lk" message="_m2"/>
      </operand>
    </fragment>
    <message xmi:id="_m1" receiveEvent="_m1r" sendEvent="_m1s"/>
    <message xmi:id="_m2" name="ertesit" messageSort="reply" receiveEvent="_m2r" sendEvent="_m2s"><argument xmi:type="uml:LiteralString" xmi:id="_ar" value="12"/></message>
  </packagedElement>
  <packagedElement xmi:type="uml:SendOperationEvent" xmi:id="_ev2" operation="_op1"/>
</uml:Model>`;

test('Modelio-szeru fajl importja: osztaly, aktivitas, allapotgep, interakcio', () => {
  const { project, warnings } = M.importXMI(MODELIO);
  assert.deepStrictEqual(warnings, []);
  assert.strictEqual(project.name, 'minta');
  assert.deepStrictEqual(project.diagrams.map(d => d.type).sort(), ['activity', 'class', 'sequence', 'state']);
  const [c, s, a, q] = ['class', 'state', 'activity', 'sequence'].map(t => project.diagrams.find(d => d.type === t));
  const ora = c.nodes.find(n => n.name === 'Ora');
  assert.strictEqual(ora.attrs, '- ido : int');
  assert.strictEqual(ora.ops, '+ tick()\n+ olvas() : String');
  const as = c.edges.find(e => e.kind === 'association');
  assert.ok(as, 'asszociacio');
  assert.strictEqual(as.tgtRole === 'kijelzo' || as.srcRole === 'kijelzo', true);
  // aktivitas: orfeltetelek OpaqueExpression-bol, alapnevek nelkul, pin a gazdan, el a pinbe
  assert.deepStrictEqual(a.edges.map(e => e.label).sort(), ['', '', '', '[else]', '[x > 0]']);
  const dec = a.nodes.find(n => n.kind === 'decision');
  assert.strictEqual(dec.name, '');
  assert.strictEqual(a.nodes.filter(n => n.kind === 'inputPin').length, 1);
  assert.strictEqual(a.edges.find(e => e.kind === 'objectFlow').to, a.nodes.find(n => n.kind === 'inputPin').id);
  assert.strictEqual(a.nodes.find(n => n.name === 'Puffer').kind, 'centralBuffer');
  // allapotgep: belepesi tevekenyseg, ket regio (elvalasztoval), kapcsolodasi pont, orfeltetel az ownedRule-bol
  assert.strictEqual(s.nodes.find(n => n.name === 'Ures').text, 'entry / nulláz');
  const comp = s.nodes.find(n => n.name === 'Mukodik');
  assert.strictEqual(comp.kind, 'composite');
  assert.strictEqual(comp.parts.length, 1);
  assert.ok(s.nodes.some(n => n.kind === 'entryPoint'));
  assert.ok(s.edges.some(e => e.label === 'start [kesz]'));
  assert.ok(!s.nodes.some(n => n.kind === 'constraint'), 'az orfeltetel nem lesz kulon kenyszer');
  // interakcio: eletvonal az osztalyaval, nevtelen uzenet a muveleti esemenybol, loop fragmens
  assert.deepStrictEqual(q.nodes.filter(n => n.kind === 'lifeline').map(n => n.name), ['o : Ora', 'k']);
  assert.deepStrictEqual(q.edges.map(e => [e.kind, e.label]), [['sync', 'tick()'], ['reply', 'ertesit = 12']]);
  const f = q.nodes.find(n => n.kind === 'fragment');
  assert.strictEqual(f.operator, 'loop');
  assert.strictEqual(f.guard, '[i < 3]');
  const m2 = q.edges[1];
  assert.ok(m2.y > f.y && m2.y < f.y + f.h, 'a ciklusban levo uzenet a fragmensben');
  // ujra exportalhato
  assert.strictEqual(M.parseXml(M.exportXMI(project)).tag, 'uml:Model');
});

test('import: hibas es ures bemenet ertheto hibauzenettel', () => {
  assert.throws(() => M.importXMI('<uml:Model xmi:version="2.1"><packagedElement></uml:Model>'), /Hibás XML/);
  assert.throws(() => M.importXMI('<uml:Model xmi:version="2.1" name="x"/>'), /nincs beolvasható/);
});
