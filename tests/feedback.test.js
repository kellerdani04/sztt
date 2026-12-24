'use strict';
// 1.7.0: a tanari visszajelzes pontjai (szekvencia: valasz, doboz, letrehozas; elfeliratok; parameterek; igazi Modelio-export).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
global.document = { createElement: () => ({ getContext: () => ({ measureText: (s) => ({ width: String(s).length * 7 }) }) }) };
const { load } = require('./load');
const M = load(['model.js', 'members.js', 'routing.js', 'render.js', 'layout.js', 'dsl.js', 'xmi.js'],
  'newProject, newDiagram, makeNode, makeEdge, normalizeProject, splitTransition, joinTransition, splitFlow, joinFlow, flowInput, unbracket, pairReplies, activations, setExecEnd, setExecStart, completeMessage, createdBy, computeRoutes, addPart, pinSideOf, parseParams, formatParam, typeGroups, projectTypes, parseDSL, exportXMI, importXMI');

function seq(n) {
  const d = M.newDiagram('sequence', 'Sz');
  for (let i = 0; i < n; i++) { const l = M.makeNode(d, 'lifeline', 40 + i * 200, 30); l.id = 'abc'[i]; l.name = 'abc'[i]; d.nodes.push(l); }
  const msg = (kind, from, to, y, extra) => { const e = Object.assign(M.makeEdge(kind, from, to), { y }, extra || {}); d.edges.push(e); return e; };
  return { d, msg };
}

test('atmenet felirata: esemeny, orfeltetel, akcio oda-vissza', () => {
  const s = (l) => { const t = M.splitTransition(l); return [t.trigger, t.guard, t.effect]; };
  assert.deepStrictEqual(s('fizet [osszeg > 0] / kuld()'), ['fizet', 'osszeg > 0', 'kuld()']);
  assert.deepStrictEqual(s('[t[i] > 0]'), ['', 't[i] > 0', '']);
  assert.deepStrictEqual(s('e / a[1] = 2'), ['e', '', 'a[1] = 2']);
  assert.deepStrictEqual(s('e [a/b > 1]'), ['e', 'a/b > 1', '']);
  assert.deepStrictEqual(s(''), ['', '', '']);
  assert.strictEqual(M.joinTransition('fizet', '[x > 0]', 'k()'), 'fizet [x > 0] / k()');
  assert.strictEqual(M.joinTransition('', '', 'k()'), '/ k()');
});
test('aktivitas ele: az orfeltetel szogletes zarojelbe kerul', () => {
  assert.strictEqual(M.flowInput({ kind: 'flow' }, 'szép'), '[szép]');
  assert.strictEqual(M.flowInput({ kind: 'flow' }, '[szép]'), '[szép]');
  assert.strictEqual(M.flowInput({ kind: 'flow', interrupting: true }, 'Lemond'), 'Lemond');
  assert.strictEqual(M.flowInput({ kind: 'transition' }, 'e'), 'e');
  assert.deepStrictEqual(M.splitFlow('nev [x > 0]'), { name: 'nev', guard: 'x > 0' });
  assert.strictEqual(M.joinFlow('', '[a]'), '[a]');
  const d = M.parseDSL('@activity\ndecision: D\naction: A\nD -> A : van\nA -> B : felirat\n').diagram;
  assert.deepStrictEqual(d.edges.map(e => e.label), ['[van]', 'felirat']);
});
test('regi projektfajl: a zarojel nelkuli folyamfelirat orfeltetel lesz, uj fajlban a nev nev marad', () => {
  const p = (v) => ({ format: 'sztt-uml-studio', version: v, name: 'x', diagrams: [{ type: 'activity', nodes: [{ id: 'a', kind: 'action', x: 0, y: 0 }, { id: 'b', kind: 'action', x: 9, y: 9 }], edges: [{ id: 'e', kind: 'flow', from: 'a', to: 'b', label: 'szép' }] }] });
  const o = M.normalizeProject(p(1));
  assert.strictEqual(o.diagrams[0].edges[0].label, '[szép]');
  assert.strictEqual(o.version, 2);
  assert.strictEqual(M.normalizeProject(p(2)).diagrams[0].edges[0].label, 'szép');
});
test('szinkron uzenet valaszt kap, a beagyazott hivas lejjebb tolja a kulso valaszt', () => {
  const { d, msg } = seq(3);
  const c1 = msg('sync', 'a', 'b', 100); M.completeMessage(d, c1);
  assert.deepStrictEqual(d.edges.map(e => [e.kind, e.from, e.to, e.y]), [['sync', 'a', 'b', 100], ['reply', 'b', 'a', 140]]);
  const c2 = msg('sync', 'b', 'c', 120); M.completeMessage(d, c2);
  const r = M.pairReplies(d);
  assert.strictEqual(r.get(c2.id).y, 160);
  assert.strictEqual(r.get(c1.id).y, 180);
  d.autoReply = false;
  M.completeMessage(d, msg('sync', 'a', 'c', 300));
  assert.strictEqual(d.edges.length, 5);
});
test('beszuraskor a fragmens megnyulik, az alatta levo lejjebb csuszik', () => {
  const { d, msg } = seq(2);
  const f = Object.assign(M.makeNode(d, 'fragment', 20, 90), { w: 400, h: 60, parts: [{ dy: 40, guard: '' }] }), g = Object.assign(M.makeNode(d, 'fragment', 20, 170), { w: 400, h: 60, parts: [] });
  d.nodes.push(f, g);
  M.completeMessage(d, msg('sync', 'a', 'b', 110));
  assert.ok(110 + 40 < f.y + f.parts[0].dy && f.h > 60 && g.y >= f.y + f.h, JSON.stringify([f, g]));
});
test('vegrehajtas: atmeretezes valasszal es anelkul, onhivas beagyazott doboza', () => {
  const { d, msg } = seq(2);
  const c = msg('sync', 'a', 'b', 100); M.completeMessage(d, c);
  const s = msg('sync', 'b', 'b', 120); M.completeMessage(d, s);
  const a = (id) => M.activations(d).find(x => x.id === id);
  assert.strictEqual(a(s.id).depth, 1);
  assert.strictEqual(a(s.id).start, 142);
  assert.ok(a(s.id).end <= a(c.id).end);
  M.setExecEnd(d, c.id, 260); assert.strictEqual(M.pairReplies(d).get(c.id).y, 260);
  M.setExecEnd(d, s.id, 230); assert.deepStrictEqual([a(s.id).start, a(s.id).end], [142, 230]);
  M.setExecStart(d, s.id, 172); assert.deepStrictEqual([s.y, a(s.id).start, a(s.id).end], [150, 172, 230]);
  M.setExecEnd(d, s.id, 0); assert.strictEqual(a(s.id).end, 182);
});
test('letrehozas: a nyil az objektum fejlecenek szeleig er', () => {
  const { d, msg } = seq(2);
  const e = msg('create', 'a', 'b', 200);
  d.nodes[1].y = 200 - d.nodes[1].h / 2;
  assert.strictEqual(M.createdBy(d).get('b'), e);
  const p = M.computeRoutes(d).get(e.id).pts;
  assert.deepStrictEqual(p[1], { x: d.nodes[1].x, y: 200 });
});
test('uj regio: a keret megnyulik, ha keves a hely', () => {
  const d = M.newDiagram('state', 'A'), c = M.makeNode(d, 'composite', 0, 0);
  M.addPart(c); M.addPart(c); M.addPart(c);
  assert.strictEqual(c.parts.length, 3);
  assert.ok(c.h > 220 && c.parts.every(q => q.dy > 30 && q.dy < c.h - 8));
});
test('pin oldala', () => {
  const d = M.newDiagram('activity', 'A'), a = M.makeNode(d, 'action', 100, 100), p = M.makeNode(d, 'inputPin', 100 + a.w - 7, 115);
  d.nodes.push(a, p);
  assert.strictEqual(M.pinSideOf(d, p), 'r');
  p.x = 93; assert.strictEqual(M.pinSideOf(d, p), 'l');
  p.x = 400; assert.strictEqual(M.pinSideOf(d, p), null);
});
test('parameterek oda-vissza, tipuslista a projekt osztalyaival', () => {
  const t = 'a : int, inout b : List<String> = null, out c : Map<String, int>';
  assert.strictEqual(M.parseParams(t).map(M.formatParam).join(', '), t);
  const p = M.newProject('p'), d = M.newDiagram('class', 'O'), n = M.makeNode(d, 'class', 0, 0);
  n.name = 'Rendeles'; d.nodes.push(n); p.diagrams.push(d);
  assert.deepStrictEqual(M.typeGroups(M.projectTypes(p))[1], ['A projekt típusai', ['Rendeles']]);
});
test('a Modelio 5.4.1 altal irt XMI importja (mind az ot diagramtipus)', () => {
  const { project, warnings } = M.importXMI(fs.readFileSync(path.join(__dirname, 'fixtures', 'modelio-5.4.1-export.xmi'), 'utf8'));
  assert.deepStrictEqual(warnings, []);
  const by = (t) => project.diagrams.find(d => d.type === t);
  assert.deepStrictEqual(project.diagrams.map(d => d.type).sort(), ['activity', 'class', 'sequence', 'state', 'usecase']);
  assert.ok(by('class').nodes.some(n => n.ops && n.ops.includes('+ felvesz(mit : Termek, inout db : int, ar : double) : boolean')), JSON.stringify(by('class').nodes.map(n => n.ops)));
  assert.ok(by('state').edges.some(e => e.label === 'fizet [osszeg > 0] / kuld()'));
  assert.strictEqual(by('state').nodes.find(n => n.kind === 'composite').parts.length, 1);
  assert.ok(by('activity').edges.some(e => e.label === '[szép]'));
  assert.deepStrictEqual(by('sequence').nodes.filter(n => n.kind === 'fragment').map(n => n.operator).sort(), ['alt', 'loop', 'seq']);
  assert.deepStrictEqual(by('sequence').edges.map(e => e.kind), ['sync', 'sync', 'reply', 'create', 'async', 'sync', 'reply', 'destroy']);
});
test('XMI: a Modelio altal elutasitott esetek (ref cel nelkul, fragmens kezdete utan letrejovo eletvonal)', () => {
  const p = M.newProject('p'), { d, msg } = seq(2);
  p.diagrams.push(d);
  msg('create', 'a', 'b', 160); const m = msg('async', 'a', 'b', 260, { label: 'f()' });
  d.nodes.push(Object.assign(M.makeNode(d, 'fragment', 0, 90), { id: 'f1', operator: 'opt', w: 500, h: 120, parts: [] }), Object.assign(M.makeNode(d, 'fragment', 0, 230), { id: 'f2', operator: 'ref', guard: 'Belepes', w: 500, h: 60, parts: [] }));
  const x = M.exportXMI(p);
  assert.match(x, /xmi:id="f1"[^>]*covered="a"/);
  assert.match(x, /refersTo="f2_ref"/);
  assert.ok(x.includes('xmi:id="' + m.id + '_se"'), 'a ref kereteben levo uzenet nem veszik el');
  const back = M.importXMI(x).project;
  assert.strictEqual(back.diagrams.length, 1);
  assert.strictEqual(back.diagrams[0].nodes.find(n => n.id === 'f2').ref || '', '');
});
