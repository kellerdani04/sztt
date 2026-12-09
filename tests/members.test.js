'use strict';
// Osztalytagok ellenorzese, tipusvalasztas, atnevezes, asszociaciovegek, kezi derekszogu utvonal, uj elemfajtak.
const test = require('node:test');
const assert = require('node:assert');
global.document = { createElement: () => ({ getContext: () => ({ measureText: (s) => ({ width: String(s).length * 7 }) }) }) };
const { load } = require('./load');
const M = load(['model.js', 'routing.js', 'render.js', 'members.js'],
  'newProject, newDiagram, makeNode, makeEdge, normalizeProject, canConnect, aggOf, syncAssocKind, setAssocKind, orthoManual, fragmentParts, ' +
  'compositeHeader, layoutNode, checkType, checkMult, parseAttr, formatAttr, parseOp, formatOp, parseParams, checkAttrLines, checkOpLines, memberErrors, projectTypes, typeChoices, renameType, operationsOf, splitInstance, joinInstance, messageOpName, computeRoutes, destroyedAt');

function project() {
  const p = M.newProject('t'), d = M.newDiagram('class', 'O'), s = M.newDiagram('sequence', 'Sz');
  const hero = M.makeNode(d, 'class', 0, 0); hero.name = 'HeroCharacter'; hero.attrs = '- hp : int'; hero.ops = '+ attack(target : HeroCharacter) : boolean';
  const base = M.makeNode(d, 'class', 0, 0); base.name = 'Entity'; base.ops = '+ move(dx : int, dy : int)';
  const kind = M.makeNode(d, 'enum', 0, 0); kind.name = 'Faction'; kind.attrs = 'GOOD\nEVIL';
  d.nodes.push(hero, base, kind);
  d.edges.push(M.makeEdge('generalization', hero.id, base.id));
  const l = M.makeNode(s, 'lifeline', 0, 0); l.name = 'h : HeroCharacter';
  s.nodes.push(l);
  p.diagrams.push(d, s);
  return { p, d, s, hero, base, kind, l };
}

test('tipusok: beepitett, sajat osztaly, gyujtemeny, tomb; ismeretlen tipus hiba', () => {
  const { p } = project(), k = M.projectTypes(p);
  assert.deepStrictEqual([...k.keys()].sort(), ['Entity', 'Faction', 'HeroCharacter']);
  for (const t of ['int', 'String', 'HeroCharacter', 'List<HeroCharacter>', 'Map<String, List<Faction>>', 'Faction[]']) assert.strictEqual(M.checkType(t, k, false), null, t);
  assert.match(M.checkType('Herocharacter', k, false), /Ismeretlen típus/);
  assert.match(M.checkType('void', k, false), /void/);
  assert.strictEqual(M.checkType('void', k, true), null);
  assert.match(M.checkType('Map<String>', k, false), /két típusparamétert/);
  assert.match(M.checkType('', k, false), /Hiányzik/);
  assert.ok(M.typeChoices(k, false).includes('HeroCharacter') && !M.typeChoices(k, false).includes('void') && M.typeChoices(k, true).includes('void'));
});

test('attributum: feldolgozas es formazas oda-vissza, hibas sorok', () => {
  const a = M.parseAttr('- /eletero : int [0..1] = 100 {readOnly}');
  assert.deepStrictEqual({ vis: a.vis, derived: a.derived, name: a.name, type: a.type, mult: a.mult, init: a.init, props: a.props }, { vis: '-', derived: true, name: 'eletero', type: 'int', mult: '0..1', init: '100', props: '{readOnly}' });
  assert.strictEqual(M.formatAttr(a), '- /eletero : int [0..1] = 100 {readOnly}');
  assert.strictEqual(M.formatAttr(M.parseAttr('+ nev')), '+ nev : String');
  const { p } = project(), k = M.projectTypes(p);
  const errs = M.checkAttrLines(['- hos : HeroCharacter', '- x : Kutya', '- 2x : int', '- hos : int', '- n : int [5..2]', 'ez nem tag : :'], k, false);
  assert.strictEqual(errs[0], null);
  assert.match(errs[1], /Ismeretlen típus: Kutya/);
  assert.match(errs[2], /Érvénytelen név/);
  assert.match(errs[3], /Ismétlődő/);
  assert.match(errs[4], /alsó határ/);
  assert.ok(errs[5]);
  assert.deepStrictEqual(M.checkAttrLines(['PIROS', 'PIROS', 'két szó'], k, true).map(Boolean), [false, true, true]);
});

test('muvelet: parameterek es visszateresi tipus ellenorzese', () => {
  const { p } = project(), k = M.projectTypes(p);
  const o = M.parseOp('+ attack(target : HeroCharacter, in n : int = 1) : boolean');
  assert.strictEqual(o.name, 'attack');
  assert.deepStrictEqual(M.parseParams(o.params).map(x => [x.dir, x.name, x.type, x.def]), [['', 'target', 'HeroCharacter', ''], ['in', 'n', 'int', '1']]);
  assert.strictEqual(M.formatOp(o), '+ attack(target : HeroCharacter, in n : int = 1) : boolean');
  const errs = M.checkOpLines(['+ a() : void', '+ b(x : Kutya)', '+ c(x) : int', '+ d() : Macska', '+ a() : int', '+ e(x : int, x : int)', 'nincs zarojel'], k);
  assert.strictEqual(errs[0], null);
  assert.match(errs[1], /Paraméter \(x\): Ismeretlen típus: Kutya/);
  assert.match(errs[2], /nincs típusa/);
  assert.match(errs[3], /Visszatérési típus/);
  assert.match(errs[4], /Ismétlődő művelet/);
  assert.match(errs[5], /Ismétlődő paraméternév/);
  assert.ok(errs[6]);
  const n = { kind: 'class', attrs: '- a : Kutya', ops: '+ f() : int' };
  assert.strictEqual(M.memberErrors(n, k).count, 1);
});

test('multiplicitas', () => {
  for (const m of ['', '1', '0..1', '1..*', '*', '2..*', '0..10']) assert.strictEqual(M.checkMult(m), null, m);
  for (const m of ['a', '1..', '*..1', '3..2', '1-5']) assert.ok(M.checkMult(m), m);
});

test('atnevezett osztaly: a hivatkozasok is atirodnak (attributum, parameter, visszateresi tipus, eletvonal)', () => {
  const { p, hero, l } = project();
  hero.name = 'Hero';
  const c = M.renameType(p, 'HeroCharacter', 'Hero');
  assert.strictEqual(hero.ops, '+ attack(target : Hero) : boolean');
  assert.strictEqual(l.name, 'h : Hero');
  assert.strictEqual(c, 2);
  // a muvelet neve, az attributum neve nem valtozik
  const q = project();
  q.hero.attrs = '- HeroCharacter : HeroCharacter';
  M.renameType(q.p, 'HeroCharacter', 'Hero');
  assert.strictEqual(q.hero.attrs, '- HeroCharacter : Hero');
});

test('eletvonal es uzenet: osztaly muveletei (orokolttel), uzenetbol muveletnev', () => {
  const { p } = project();
  assert.deepStrictEqual(M.operationsOf(p, 'HeroCharacter').map(o => o.name + '@' + o.owner), ['attack@HeroCharacter', 'move@Entity']);
  assert.deepStrictEqual(M.splitInstance('h : HeroCharacter'), { obj: 'h', type: 'HeroCharacter' });
  assert.deepStrictEqual(M.splitInstance(': Szerver'), { obj: '', type: 'Szerver' });
  assert.strictEqual(M.joinInstance('', 'Szerver'), ': Szerver');
  assert.strictEqual(M.joinInstance('h', ''), 'h');
  assert.strictEqual(M.messageOpName('attack(e)'), 'attack');
  assert.strictEqual(M.messageOpName('ok = attack(e, 2)'), 'attack');
  assert.strictEqual(M.messageOpName('valami'), null);
});

test('asszociacio: mindket vegen kulon aggregacio es navigalhatosag; regi fajlok atalakitasa', () => {
  const e = M.makeEdge('aggregation', 'a', 'b');
  assert.strictEqual(M.aggOf(e, 'src'), 'shared');
  e.tgtAgg = 'composite'; M.syncAssocKind(e);
  assert.strictEqual(e.kind, 'composition');
  e.srcAgg = 'none'; e.tgtAgg = 'none'; M.syncAssocKind(e);
  assert.strictEqual(e.kind, 'association');
  const f = M.makeEdge('association', 'a', 'b'); f.tgtAgg = 'shared'; M.syncAssocKind(f);
  M.setAssocKind(f, 'composition');
  assert.deepStrictEqual([f.kind, f.srcAgg, f.tgtAgg], ['composition', 'none', 'composite']);
  // regi fajl: kind = composition, vegadat nelkul
  const p = { format: 'sztt-uml-studio', version: 1, name: 'x', diagrams: [{ id: 'd', type: 'class', name: 'K', nodes: [{ id: 'a', kind: 'class', name: 'A', x: 0, y: 0 }, { id: 'b', kind: 'class', name: 'B', x: 200, y: 0 }], edges: [{ id: 'e', kind: 'composition', from: 'a', to: 'b' }] }] };
  const g = M.normalizeProject(p).diagrams[0].edges[0];
  assert.deepStrictEqual([g.kind, g.srcAgg, g.tgtAgg, g.srcNav], ['composition', 'composite', 'none', false]);
});

test('kezi derekszogu utvonal: minden szakasz vizszintes vagy fuggoleges, a vegek az elem szelen', () => {
  const a = { id: 'a', kind: 'class', x: 0, y: 0, w: 100, h: 60 }, b = { id: 'b', kind: 'class', x: 300, y: 200, w: 100, h: 60 };
  for (const wps of [[{ x: 150, y: 30 }, { x: 150, y: 230 }], [{ x: 200, y: -40 }], [{ x: 50, y: 120 }, { x: 350, y: 120 }], [{ x: 180, y: 90 }, { x: 260, y: 140 }]]) {
    const pts = M.orthoManual(a, b, wps);
    for (let i = 1; i < pts.length; i++) assert.ok(Math.abs(pts[i].x - pts[i - 1].x) < 0.6 || Math.abs(pts[i].y - pts[i - 1].y) < 0.6, JSON.stringify(pts));
    const on = (n, p) => (Math.abs(p.x - n.x) < 0.6 || Math.abs(p.x - n.x - n.w) < 0.6 || Math.abs(p.y - n.y) < 0.6 || Math.abs(p.y - n.y - n.h) < 0.6);
    assert.ok(on(a, pts[0]) && on(b, pts[pts.length - 1]), JSON.stringify(pts));
  }
});

test('uj elemek: osszetett allapot kotheto, objektumfolyam, fragmens operandusai', () => {
  const st = M.newDiagram('state'), c = M.makeNode(st, 'composite', 0, 0), s = M.makeNode(st, 'state', 0, 0);
  assert.strictEqual(M.canConnect('state', 'transition', s, c), null);
  const ac = M.newDiagram('activity'), o = M.makeNode(ac, 'object', 0, 0), x = M.makeNode(ac, 'action', 0, 0), y = M.makeNode(ac, 'sendSignal', 0, 0);
  assert.strictEqual(M.canConnect('activity', 'objectFlow', x, o), null);
  assert.match(M.canConnect('activity', 'objectFlow', x, y), /objektumcsomópont/);
  const sq = M.newDiagram('sequence'), f = M.makeNode(sq, 'fragment', 0, 0);
  assert.strictEqual(f.operator, 'alt');
  assert.strictEqual(M.fragmentParts(f).length, 1);
  f.parts.push({ dy: 500, guard: 'kint' });
  assert.strictEqual(M.fragmentParts(f).length, 1);
});

test('csomag, elozmeny, terminate, megszunteto uzenet', () => {
  const d = M.newDiagram('class'), p = M.makeNode(d, 'package', 0, 0), c = M.makeNode(d, 'class', 10, 40), q = M.makeNode(d, 'package', 400, 0);
  assert.strictEqual(M.canConnect('class', 'dependency', p, q), null);
  assert.strictEqual(M.canConnect('class', 'dependency', c, p), null);
  assert.match(M.canConnect('class', 'association', c, p), /függőség/);
  assert.match(M.canConnect('class', 'dependency', p, p), /önmagától/);
  const st = M.newDiagram('state'), t = M.makeNode(st, 'terminate', 0, 0), h = M.makeNode(st, 'deepHistory', 0, 0), s = M.makeNode(st, 'state', 0, 0);
  assert.match(M.canConnect('state', 'transition', t, s), /terminate/);
  assert.strictEqual(M.canConnect('state', 'transition', s, t), null);
  assert.strictEqual(M.canConnect('state', 'transition', h, s), null);
  const sq = M.newDiagram('sequence'), a = M.makeNode(sq, 'lifeline', 0, 30), b = M.makeNode(sq, 'lifeline', 200, 30);
  sq.nodes.push(a, b);
  const e1 = M.makeEdge('destroy', a.id, b.id); e1.y = 220; const e2 = M.makeEdge('destroy', a.id, b.id); e2.y = 160; sq.edges.push(e1, e2);
  for (const n of sq.nodes) { n.w = 100; n.h = 36; }
  const r = M.destroyedAt(sq, M.computeRoutes(sq));
  assert.strictEqual(r.lifeEnd.get(b.id), 160);
  assert.strictEqual(r.lifeX.get(b.id), 250);
  assert.ok(!r.lifeEnd.has(a.id));
});
test('adattipus tipuskent valaszthato, osszetett allapot regioi, normalizalas', () => {
  const p = M.newProject('t'), d = M.newDiagram('class', 'O');
  const dt = M.makeNode(d, 'datatype', 0, 0); dt.name = 'Penz'; dt.attrs = '- osszeg : double\n- penznem : String';
  const c = M.makeNode(d, 'class', 0, 0); c.name = 'Termek'; c.attrs = '- ar : Penz';
  d.nodes.push(dt, c); p.diagrams.push(d);
  const known = M.projectTypes(p);
  assert.strictEqual(known.get('Penz'), 'datatype');
  assert.strictEqual(M.memberErrors(c, known).count, 0);
  assert.strictEqual(M.renameType(p, 'Penz', 'Osszeg'), 1);
  assert.strictEqual(c.attrs, '- ar : Osszeg');
  // regiok: a fejlec alatti elvalasztok szamitanak
  const s = M.newDiagram('state', 'A'), k = M.makeNode(s, 'composite', 0, 0);
  k.h = 300; k.parts = [{ dy: 10, guard: 'rossz' }, { dy: 150, guard: 'R2' }];
  assert.deepStrictEqual(M.fragmentParts(k).map(q => q.guard), ['R2']);
  k.text = 'entry / a()\ndo / b()';
  assert.ok(M.compositeHeader(k) > 30);
  // regi fajl: osszetett allapot reszek nelkul, eletvonal actor jelzovel
  const raw = { format: 'sztt-uml-studio', diagrams: [{ type: 'state', nodes: [{ id: 'a', kind: 'composite', x: 0, y: 0, w: 100, h: 100, parts: [{ dy: 'x' }, { dy: 60, guard: 5 }] }], edges: [] },
    { type: 'sequence', nodes: [{ id: 'l', kind: 'lifeline', x: 0, y: 30, w: 90, h: 36, name: 'u', actor: 1 }], edges: [] }] };
  M.normalizeProject(raw);
  assert.deepStrictEqual(raw.diagrams[0].nodes[0].parts, [{ dy: 60, guard: '' }]);
  assert.strictEqual(raw.diagrams[1].nodes[0].actor, true);
  const l = raw.diagrams[1].nodes[0]; M.layoutNode(l);
  assert.strictEqual(l.h, 36);
});
