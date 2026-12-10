'use strict';
// Szoveges nezet oda-vissza, hibas fajlok javitasa, fajlnevek, hosszu szoveg elemzese.
const test = require('node:test');
const assert = require('node:assert');
// a szovegmereshez a bongeszo canvas-a helyett egy kozelito meres
global.document = { createElement: () => ({ getContext: () => ({ measureText: (s) => ({ width: String(s).length * 7 }) }) }) };
const { load } = require('./load');
const M = load(['model.js', 'routing.js', 'render.js', 'layout.js', 'dsl.js'], 'newDiagram, makeNode, makeEdge, toDSL, parseDSL, detectType, normalizeProject, repairedCount, safeFileName, canConnect, cleanXml, interruptProblem');
const { splitParagraphs, UdpipeWorker } = require('../nlp-proc.js');

function make(type, nodes, edges) {
  const d = M.newDiagram(type, 'x');
  nodes.forEach(([kind, name], i) => {
    const n = M.makeNode(d, kind, i * 100, 0);
    if (kind === 'note') n.text = name; else n.name = name;
    n.id = 'i' + i; d.nodes.push(n);
  });
  for (const [kind, a, b, label] of edges || []) { const e = M.makeEdge(kind, 'i' + a, 'i' + b); e.label = label || ''; e.y = 100 + d.edges.length * 40; d.edges.push(e); }
  return d;
}
const shape = (d) => {
  const ns = d.nodes.filter(n => n.kind !== 'system'), ix = new Map(ns.map(n => [n.id, n]));
  const s = n => n.kind + ':' + (n.kind === 'note' ? n.text : n.name);
  return { nodes: ns.map(s).sort(), edges: d.edges.map(e => e.kind + '|' + s(ix.get(e.from)) + '|' + s(ix.get(e.to)) + '|' + (e.label || e.tgtRole || '')).sort() };
};
function same(type, nodes, edges) {
  const d = make(type, nodes, edges), t = M.toDSL(d);
  for (const forced of [type, 'auto']) {
    const r = M.parseDSL(t, forced);
    assert.deepStrictEqual(r.warnings, [], t);
    assert.deepStrictEqual(shape(r.diagram), shape(d), t);
    for (const n of r.diagram.nodes) assert.ok(isFinite(n.x) && isFinite(n.y) && n.w > 0, t);
  }
  return t;
}

test('D1: ekezetes, szokozos es kulonleges nevek megmaradnak', () => {
  same('class', [['class', 'Rendelés tétel'], ['class', 'E-mail'], ['class', 'List<T>'], ['interface', '2. sor'], ['class', 'A "b" \\ c'], ['class', 'interface'], ['class', 'A -> B : c']],
    [['association', 0, 1, 'több szó: kettőspont'], ['generalization', 2, 0], ['dependency', 4, 5, 'hív'], ['realization', 1, 3], ['association', 6, 2]]);
  same('usecase', [['actor', 'Külső fél: A'], ['usecase', 'Be - ki jelentkezés'], ['usecase', 'Fizetés -> vége']], [['association', 0, 1], ['include', 1, 2], ['extend', 2, 1]]);
  same('state', [['state', 'Szállítás alatt'], ['state', '[*]'], ['state', 'a..b']], [['transition', 0, 1, 'idő [x -> y] / z: 1'], ['transition', 1, 2], ['transition', 2, 0, 'x - y']]);
});
test('D2: azonos nevu elemek kulon maradnak, a kapcsolataik is', () => {
  same('class', [['class', 'A'], ['class', 'A'], ['class', 'A_1'], ['class', 'B']], [['association', 0, 3, 'x'], ['composition', 1, 3, 'y'], ['association', 2, 3, 'z']]);
  same('usecase', [['actor', 'X'], ['usecase', 'X']], [['association', 0, 1]]);
  same('state', [['state', ''], ['state', ''], ['state', ' a ']], [['transition', 0, 1], ['transition', 1, 2]]);
});
test('D3-D4: nevtelen dontesek, savok, tobb kezdo- es vegpont', () => {
  same('activity', [['initial', ''], ['action', 'S'], ['decision', ''], ['decision', ''], ['bar', ''], ['bar', 'Sáv'], ['flowfinal', ''], ['final', ''], ['object', 'O b']],
    [['flow', 0, 1], ['flow', 1, 2], ['flow', 2, 3, '[igen]'], ['flow', 2, 4, '[nem]'], ['flow', 4, 5], ['flow', 5, 6], ['flow', 3, 7], ['objectFlow', 1, 8]]);
  same('state', [['initial', ''], ['state', 'S'], ['choice', ''], ['choice', ''], ['bar', ''], ['final', ''], ['final', '']],
    [['transition', 0, 1], ['transition', 1, 2], ['transition', 2, 3], ['transition', 3, 4], ['transition', 4, 5], ['transition', 2, 6]]);
  same('activity', [['initial', ''], ['initial', ''], ['action', 'S']], [['flow', 0, 2], ['flow', 1, 2]]);
  same('state', [['initial', ''], ['state', 'S']], []);
  same('state', [['initial', ''], ['state', 'S'], ['shallowHistory', ''], ['deepHistory', ''], ['terminate', '']], [['transition', 0, 1], ['transition', 2, 1], ['transition', 1, 3], ['transition', 3, 4, 'hiba']]);
});
test('D5b: szekvencia megszunteto uzenettel', () => {
  const t = same('sequence', [['lifeline', 'a'], ['lifeline', 'b']], [['create', 0, 1, ''], ['sync', 0, 1, 'f()'], ['destroy', 0, 1, ''], ['destroy', 1, 1, 'vege']]);
  assert.ok(t.includes('a -> b : destroy') && t.includes('b -> b : destroy vege'), t);
});
test('D5: szekvencia "objektum : Tipus" eletvonalakkal', () => {
  const t = same('sequence', [['lifeline', 'u : User'], ['lifeline', ': Szerver'], ['lifeline', 'db']], [['sync', 0, 1, 'kér(a : int)'], ['reply', 1, 0, 'ok'], ['async', 1, 2, 'x'], ['sync', 2, 2, 'y']]);
  assert.ok(t.includes('participant: "u : User"') && t.includes('participant: db'), t);
});
test('D6: megjegyzesek es kapcsolataik minden diagramtipusban', () => {
  const tx = 'Fontos: "A" -> B\nmásodik sor';
  same('class', [['class', 'A'], ['note', tx], ['note', ''], ['note', 'A']], [['noteLink', 1, 0], ['noteLink', 0, 3]]);
  same('usecase', [['usecase', 'A'], ['note', tx]], [['noteLink', 1, 0]]);
  same('state', [['state', 'A'], ['note', tx]], [['noteLink', 1, 0]]);
  same('activity', [['action', 'A'], ['note', tx]], [['noteLink', 0, 1]]);
  same('sequence', [['lifeline', 'A'], ['note', tx]], [['noteLink', 1, 0]]);
});
test('a regi, idezojel nelkuli formatum ugyanugy ertelmezheto', () => {
  const d = M.parseDSL('@class\nabstract A\n  - x : int\n  + f()\ninterface B\nA ..|> B\nA [1] - [0..*] C : elemek\n').diagram;
  assert.deepStrictEqual(shape(d), { nodes: ['class:A', 'class:C', 'interface:B'], edges: ['association|class:A|class:C|elemek', 'realization|class:A|interface:B|'] });
  assert.strictEqual(d.nodes[0].attrs, '- x : int');
  const s = M.parseDSL('@state\nstate: Új rendelés\n[*] -> Új rendelés\nÚj rendelés --> Kész : fizet\nKész -> [*]\n').diagram;
  assert.deepStrictEqual(shape(s).nodes, ['final:', 'initial:', 'state:Kész', 'state:Új rendelés']);
  const a = M.parseDSL('@activity\naction: A\nfork: F\ndecision: D\n[*] -> A\nA -> F\nF -> D\n').diagram;
  assert.deepStrictEqual(shape(a).nodes, ['action:A', 'bar:F', 'decision:D', 'initial:']);
  const u = M.parseDSL('@usecase\nactor: Vevő\nusecase: Save as draft\nVevő - Save as draft\n').diagram;
  assert.deepStrictEqual(shape(u).nodes, ['actor:Vevő', 'usecase:Save as draft']);
});

const proj = (d) => ({ format: 'sztt-uml-studio', version: 1, name: 'x', diagrams: [d] });
test('C3: hianyos fajl: koordinata, azonosito, torespont, nem letezo veg', () => {
  const p = M.normalizeProject(proj({ type: 'class', name: ' ', nodes: [{ id: 'a', kind: 'class', name: 5 }, { id: 'a', kind: 'class', x: NaN, y: 2, w: -1, attrs: {} }, { id: 'b', kind: 'note', x: 1, y: 2, w: 100, h: 50 }],
    edges: [{ kind: 'association', from: 'a', to: 'zz' }, { kind: 'noteLink', from: 'b', to: 'a', wps: [{ x: 1 }, null, { x: 1, y: 2 }], label: {} }] }));
  const d = p.diagrams[0];
  assert.ok(M.repairedCount() >= 3);
  assert.strictEqual(d.name, 'Osztálydiagram');
  assert.strictEqual(new Set(d.nodes.map(n => n.id)).size, 3);
  for (const n of d.nodes) for (const k of ['x', 'y', 'w', 'h']) assert.ok(Number.isFinite(n[k]), k);
  assert.strictEqual(d.nodes[0].name, '5'); assert.strictEqual(d.nodes[1].attrs, '');
  assert.deepStrictEqual([d.nodes[2].x, d.nodes[2].y, d.nodes[2].w], [1, 2, 100]);
  assert.strictEqual(d.edges.length, 1);
  assert.deepStrictEqual(d.edges[0].wps, [{ x: 1, y: 2 }]);
  const q = M.normalizeProject(proj({ type: 'sequence', nodes: [{ id: 'l', kind: 'lifeline', x: 1, y: 1 }], edges: [{ kind: 'sync', from: 'l', to: 'l' }, { kind: 'sync', from: 'l', to: 'l' }] }));
  assert.ok(q.diagrams[0].edges[0].y < q.diagrams[0].edges[1].y);
});
test('C3: ep projekt valtozatlan marad', () => {
  const p = proj(make('class', [['class', 'A'], ['class', 'B']], [['association', 0, 1, 'x']])), before = JSON.stringify(p);
  assert.strictEqual(JSON.stringify(M.normalizeProject(p)), before);
  assert.strictEqual(M.repairedCount(), 0);
});
test('C4: az SVG-szovegbol kimaradnak a tiltott karakterek', () => {
  assert.strictEqual(M.cleanXml('A\u000bB\u0000\tC\nD￾'), 'AB\tC\nD');
  assert.strictEqual(M.cleanXml('😀 ok \ud800'), '😀 ok �');
});
test('E4: fajlnev', () => {
  assert.strictEqual(M.safeFileName('Webshop 1/2: terv?'), 'Webshop 1_2_ terv_');
  assert.strictEqual(M.safeFileName('a\nb. .'), 'a_b');
  assert.strictEqual(M.safeFileName('con'), '_con');
  assert.strictEqual(M.safeFileName('Árvíztűrő terv'), 'Árvíztűrő terv');
  assert.strictEqual(M.safeFileName(' . '), 'diagram');
});

const block = (p) => '# newpar\n# text = ' + p + '\n1\t' + p + '\n\n';
const fake = () => { const w = new UdpipeWorker('x', 'y'); w.calls = []; w.parse = async (t) => { w.calls.push(t); return { ok: true, conllu: t.split('\n\n').map(block).join('') }; }; return w; };
test('F4: hosszu szoveg adagonkent, modositas utan csak az uj bekezdes', async () => {
  assert.strictEqual(splitParagraphs(block('a') + block('b')).length, 2);
  const w = fake(), ps = Array.from({ length: 40 }, (_, i) => 'Bekezdés ' + i + ' ' + 'x'.repeat(500)), pr = [];
  const r = await w.parseLong(ps.join('\n\n'), p => pr.push(p));
  assert.strictEqual(r.conllu, ps.map(block).join(''));
  assert.ok(w.calls.length > 2 && pr.length === w.calls.length - 1 && pr.every((p, i) => p > (pr[i - 1] || 0) && p < 100), pr.join());
  w.calls = [];
  const r2 = await w.parseLong([ps[3], 'Új.', ...ps.slice(5), ps[3]].join('\r\n\r\n'));
  assert.deepStrictEqual(w.calls, ['Új.']);
  assert.strictEqual(r2.conllu, [ps[3], 'Új.', ...ps.slice(5), ps[3]].map(block).join(''));
  assert.deepStrictEqual(await w.parseLong(''), { ok: true, conllu: '' });
});
test('F4: ha a bekezdeshatar nem egyertelmu, egyben elemez; a hibat tovabbadja', async () => {
  const w = fake(); w.parse = async (t) => { w.calls.push(t); return { ok: true, conllu: block('egy') }; };
  assert.strictEqual((await w.parseLong('a\n\nb')).conllu, block('egy'));
  assert.deepStrictEqual(w.calls, ['a\n\nb', 'a\n\nb']); assert.strictEqual(w.cache.size, 0);
  w.parse = async () => ({ ok: false, error: 'baj' });
  assert.deepStrictEqual(await w.parseLong('c'), { ok: false, error: 'baj' });
});
test('a mondatelemzo jelzo szavaban nincs szam (a 10. elemzesnel fagyott le)', () => {
  const w = new UdpipeWorker('x', 'y'); w.next = () => {};
  for (let i = 0; i < 120; i++) w.parse('a');
  const marks = w.queue.map(j => j.mark);
  assert.strictEqual(new Set(marks).size, 120);
  assert.ok(marks.every(m => /^Zzzjob[a-j]+\.$/.test(m)));
});
test('D7: adattipus, n-aris es asszociacios osztaly, kenyszer, kiterjesztesi pont, be-/kilepesi pont, pinek, szereplo eletvonal', () => {
  same('class', [['class', 'A'], ['class', 'B'], ['class', 'C'], ['datatype', 'Penz'], ['naryAssoc', 'Foglal'], ['class', 'Kapcsolat']],
    [['association', 0, 4], ['association', 1, 4], ['association', 2, 4], ['association', 0, 1, 'x']]);
  // asszociacios osztaly es kenyszer
  const d = make('class', [['class', 'A'], ['class', 'B'], ['class', 'K'], ['datatype', 'Penz']], [['association', 0, 1, 'r']]);
  d.edges[0].assocClass = 'i2';
  const k = M.makeNode(d, 'constraint', 0, 0); k.text = 'ar > 0'; k.id = 'k1'; d.nodes.push(k);
  d.edges.push(M.makeEdge('noteLink', 'k1', 'i3'));
  const t = M.toDSL(d);
  assert.ok(t.includes('datatype Penz') && t.includes('assocclass: K = A - B') && t.includes('constraint: "ar > 0"'), t);
  const r = M.parseDSL(t, 'auto');
  assert.deepStrictEqual(r.warnings, [], t);
  const by = n => r.diagram.nodes.find(x => x.name === n);
  assert.strictEqual(by('Penz').kind, 'datatype');
  assert.strictEqual(r.diagram.edges.find(e => e.kind === 'association').assocClass, by('K').id);
  const c = r.diagram.nodes.find(x => x.kind === 'constraint');
  assert.ok(c && c.text === 'ar > 0' && r.diagram.edges.some(e => e.kind === 'noteLink' && e.from === c.id), t);
  // kiterjesztesi pontok
  const u = make('usecase', [['actor', 'V'], ['usecase', 'Rendeles'], ['usecase', 'Kupon']], [['association', 0, 1], ['extend', 2, 1]]);
  u.nodes[1].extPoints = 'Fizetes\nKiszallitas'; u.edges[1].extPoint = 'Fizetes';
  const tu = M.toDSL(u), ru = M.parseDSL(tu, 'auto');
  assert.deepStrictEqual(ru.warnings, [], tu);
  assert.strictEqual(ru.diagram.nodes.find(x => x.name === 'Rendeles').extPoints, 'Fizetes\nKiszallitas', tu);
  assert.strictEqual(ru.diagram.edges.find(e => e.kind === 'extend').extPoint, 'Fizetes', tu);
  // allapotgep, aktivitas
  same('state', [['initial', ''], ['state', 'S'], ['entryPoint', 'be'], ['exitPoint', 'ki']], [['transition', 0, 2], ['transition', 2, 1], ['transition', 1, 3]]);
  same('activity', [['initial', ''], ['callBehavior', 'Fizetes'], ['dataStore', 'Raktar'], ['inputPin', 'p'], ['outputPin', 'q'], ['valuePin', '10'], ['action', 'A']],
    [['flow', 0, 1], ['objectFlow', 2, 3], ['objectFlow', 4, 2], ['flow', 1, 6]]);
  // szereplo eletvonal
  const s = make('sequence', [['lifeline', 'Ugyfel'], ['lifeline', 'Rendszer']], [['sync', 0, 1, 'f()']]);
  s.nodes[0].actor = true;
  const ts = M.toDSL(s), rs = M.parseDSL(ts, 'auto');
  assert.ok(ts.includes('actor: Ugyfel'), ts);
  assert.ok(rs.diagram.nodes.find(x => x.name === 'Ugyfel').actor && !rs.diagram.nodes.find(x => x.name === 'Rendszer').actor, ts);
});
test('D7b: kapcsolati szabalyok az uj elemekre', () => {
  const n = (kind, id) => ({ kind, id });
  assert.ok(M.canConnect('class', 'generalization', n('class', 'a'), n('naryAssoc', 'b')));
  assert.strictEqual(M.canConnect('class', 'association', n('class', 'a'), n('naryAssoc', 'b')), null);
  assert.ok(M.canConnect('class', 'association', n('naryAssoc', 'a'), n('naryAssoc', 'b')));
  assert.strictEqual(M.canConnect('class', 'noteLink', n('constraint', 'a'), n('class', 'b')), null);
  assert.ok(M.canConnect('class', 'association', n('constraint', 'a'), n('class', 'b')));
  assert.ok(M.canConnect('activity', 'objectFlow', n('action', 'a'), n('valuePin', 'b')));
  assert.ok(M.canConnect('activity', 'objectFlow', n('inputPin', 'a'), n('action', 'b')));
  assert.strictEqual(M.canConnect('activity', 'objectFlow', n('outputPin', 'a'), n('dataStore', 'b')), null);
  assert.strictEqual(M.canConnect('activity', 'objectFlow', n('dataStore', 'a'), n('inputPin', 'b')), null);
});
test('D8: megszakithato regio es megszakito el', () => {
  const d = make('activity', [['initial', ''], ['action', 'Feldolgozas'], ['acceptEvent', 'Megse'], ['action', 'Visszavonas']], [['flow', 0, 1], ['flow', 2, 3, '[x]']]);
  d.edges[1].interrupting = true;
  const t = M.toDSL(d);
  assert.ok(t.includes('Megse -> Visszavonas : interrupt [x]'), t);
  const r = M.parseDSL(t, 'auto');
  const e = r.diagram.edges.find(x => x.label === '[x]');
  assert.ok(e && e.interrupting, t);
  // ellenorzes: a forras a regioban, a cel kivul
  const g = M.newDiagram('activity', 'a');
  const reg = M.makeNode(g, 'interruptRegion', 0, 0); reg.w = 300; reg.h = 200;
  const a = M.makeNode(g, 'acceptEvent', 50, 50), b = M.makeNode(g, 'action', 400, 50), c = M.makeNode(g, 'action', 150, 120);
  g.nodes.push(reg, a, b, c);
  const ok = M.makeEdge('flow', a.id, b.id); ok.interrupting = true;
  const inner = M.makeEdge('flow', a.id, c.id); inner.interrupting = true;
  const out = M.makeEdge('flow', b.id, a.id); out.interrupting = true;
  assert.strictEqual(M.interruptProblem(g, ok), null);
  assert.match(M.interruptProblem(g, inner), /ki kell vezetnie/);
  assert.match(M.interruptProblem(g, out), /nincs megszakítható régióban/);
  assert.ok(M.canConnect('activity', 'flow', reg, b));
});
