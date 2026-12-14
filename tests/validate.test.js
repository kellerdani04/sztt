'use strict';
// Modell-ellenorzes (Ellenorzes panel), interfesz-szabalyok, statikus / absztrakt tagok, uj aktivitas- es allapotelemek.
const test = require('node:test');
const assert = require('node:assert');
global.document = { createElement: () => ({ getContext: () => ({ measureText: (s) => ({ width: String(s).length * 7 }) }) }) };
const { load } = require('./load');
const M = load(['model.js', 'members.js', 'routing.js', 'render.js', 'validate.js'],
  'newProject, newDiagram, makeNode, makeEdge, canConnect, validateProject, memberMods, setMemberMod, displayMember, normalizeProject, computeHops, computeRoutes, layoutNode, canHost');

function diag(type, nodes, edges) {
  const d = M.newDiagram(type, 'D');
  const byName = {};
  nodes.forEach(([kind, name, x, y, extra], i) => {
    const n = M.makeNode(d, kind, x === undefined ? i * 200 : x, y === undefined ? 0 : y);
    n.id = name || kind + i; if (name !== undefined) n.name = name;
    Object.assign(n, extra || {});
    M.layoutNode(n);
    d.nodes.push(n); byName[n.id] = n;
  });
  (edges || []).forEach(([kind, a, b, label, extra], i) => { const e = M.makeEdge(kind, a, b); e.id = 'e' + i; e.label = label || ''; Object.assign(e, extra || {}); d.edges.push(e); });
  return d;
}
function check(...ds) {
  const p = M.newProject('t'); p.diagrams = ds;
  return M.validateProject(p);
}
const has = (list, id, re, level) => list.some(x => x.id === id && re.test(x.msg) && (!level || x.level === level));

test('interfesz: osztalybol altalanositas helyett megvalositas kell, interfesz csak interfesztol orokol', () => {
  const d = diag('class', [['class', 'A'], ['interface', 'I'], ['interface', 'J']]);
  const [a, i, j] = d.nodes;
  assert.match(M.canConnect('class', 'generalization', a, i), /megvalósítás/);
  assert.match(M.canConnect('class', 'generalization', i, a), /interfésztől/);
  assert.strictEqual(M.canConnect('class', 'generalization', i, j), null);
  assert.strictEqual(M.canConnect('class', 'realization', a, i), null);
  assert.match(M.canConnect('class', 'realization', i, j), /Interfész nem valósít meg/);
  // a regi fajlban maradt hibas el az ellenorzesben hibakent jelenik meg
  d.edges.push(Object.assign(M.makeEdge('generalization', 'A', 'I'), { id: 'g' }));
  assert.ok(has(check(d), 'g', /megvalósítás kell/, 'error'));
});

test('osztaly: oroklesi kor, absztrakt muvelet nem absztrakt osztalyban, hianyzo interfeszmuvelet, ket aggregalo veg', () => {
  const d = diag('class', [['class', 'A', 0, 0, { ops: '+ f() {abstract}' }], ['class', 'B'], ['interface', 'I', 0, 0, { ops: '+ g()\n+ h()' }], ['class', 'C', 0, 0, { ops: '+ g()' }], ['enum', 'E']],
    [['generalization', 'A', 'B'], ['generalization', 'B', 'A'], ['realization', 'C', 'I'], ['composition', 'A', 'C', '', { srcAgg: 'composite', tgtAgg: 'shared' }]]);
  const r = check(d);
  assert.ok(has(r, 'A', /öröklési kör/, 'error'));
  assert.ok(has(r, 'A', /absztrakt művelete van \(f\(\)\)/, 'error'));
  assert.ok(has(r, 'C', /nem valósítja meg.*h\(\)/, 'warn'));
  assert.ok(!has(r, 'C', /g\(\)/));
  assert.ok(has(r, 'E', /nincs literálja/));
  assert.ok(has(r, 'e3', /mindkét vége/, 'error'));
  // absztrakt osztalynal nincs hiba; az orokolt muvelet is megvalositas
  d.nodes[0].abstract = true;
  assert.ok(!has(check(d), 'A', /absztrakt művelete/));
  const d2 = diag('class', [['class', 'P', 0, 0, { ops: '+ h()' }], ['class', 'C', 0, 0, { ops: '+ g()' }], ['interface', 'I', 0, 0, { ops: '+ g()\n+ h()' }]], [['generalization', 'C', 'P'], ['realization', 'C', 'I']]);
  assert.ok(!has(check(d2), 'C', /nem valósítja meg/));
});

test('hasznalati eset: magányos szereplo, include-kor, ismeretlen kiterjesztesi pont, szereplo a rendszerhataron belul', () => {
  const d = diag('usecase', [['system', 'S', 300, 0, { w: 400, h: 300 }], ['actor', 'Magany', 0, 0], ['actor', 'Bent', 400, 100], ['usecase', 'U1', 350, 50, { extPoints: 'fizetés' }], ['usecase', 'U2', 500, 200]],
    [['association', 'Bent', 'U1'], ['include', 'U1', 'U2'], ['include', 'U2', 'U1'], ['extend', 'U2', 'U1', '', { extPoint: 'nincs ilyen' }]]);
  const r = check(d);
  assert.ok(has(r, 'Magany', /nincs összekötve/));
  assert.ok(has(r, 'Bent', /rendszerhatáron belül/));
  assert.ok(has(r, 'U1', /include-kör/, 'error'));
  assert.ok(has(r, 'e3', /kiterjesztési pontja/, 'error'));
});

test('allapotgep: kezdoallapot, elerhetetlen allapot, donto orfeltetelek, osszetett allapot belseje, alallapotgep hivatkozasa', () => {
  const sub = M.newDiagram('state', 'Fizetés');
  const d = diag('state', [['initial', 'i0', 0, 0], ['state', 'A', 100, 0], ['choice', 'ch', 250, 0], ['state', 'B', 400, 0], ['state', 'Elszigetelt', 600, 300],
    ['composite', 'K', 0, 200, { w: 300, h: 200 }], ['initial', 'i1', 30, 260], ['state', 'Belso', 120, 300], ['submachine', 'SM', 800, 0, { ref: sub.id }], ['submachine', 'Rossz', 800, 200, { ref: 'nincs' }]],
    [['transition', 'i0', 'A'], ['transition', 'A', 'ch'], ['transition', 'ch', 'B', '[x > 0]'], ['transition', 'ch', 'K'], ['transition', 'i1', 'Belso'], ['transition', 'B', 'SM'], ['transition', 'B', 'Rossz']]);
  const r = check(d, sub);
  assert.ok(has(r, 'Elszigetelt', /nem érhető el/));
  assert.ok(!has(r, 'Belso', /nem érhető el/), 'az osszetett allapotba lepes a belso kezdoallapotot is inditja');
  assert.ok(has(r, 'e3', /őrfeltétele/));
  assert.ok(!has(r, 'e2', /őrfeltétele/));
  assert.ok(has(r, 'Rossz', /már nincs a projektben/, 'error'));
  assert.ok(!r.some(x => x.id === 'SM'));
  const empty = diag('state', [['state', 'X']]);
  assert.ok(check(empty).some(x => x.id === null && /kezdőállapota/.test(x.msg)));
});

test('aktivitas: suly, zsakutca, elerhetetlen elem, dontes orfeltetel, fork/join, pin a gazdaval egyutt', () => {
  const d = diag('activity', [['initial', 'i', 0, 0], ['action', 'A', 100, 0], ['decision', 'D', 300, 0], ['action', 'B', 400, 0], ['final', 'F', 500, 100], ['action', 'Arva', 600, 400],
    ['action', 'C', 100, 300], ['inputPin', 'p', 0, 0], ['bar', 'bar', 700, 0]],
    [['flow', 'i', 'A', '', { weight: 'sok' }], ['flow', 'A', 'D'], ['flow', 'D', 'B', '[ok]'], ['flow', 'D', 'C'], ['flow', 'B', 'F'], ['flow', 'B', 'p'], ['flow', 'C', 'F'], ['flow', 'C', 'bar']]);
  const pin = d.nodes.find(n => n.id === 'p'), host = d.nodes.find(n => n.id === 'Arva');
  pin.x = host.x - 7; pin.y = host.y + 10;
  const r = check(d);
  assert.ok(has(r, 'e0', /súlya/, 'error'));
  assert.ok(has(r, 'e3', /őrfeltétele/));
  assert.ok(!has(r, 'Arva', /nem érhető el/), 'a pinbe futo el a gazdaelemet is eleri');
  assert.ok(has(r, 'Arva', /zsákutca/));
  assert.ok(has(r, 'bar', /fork\/join/));
  // a kivetelkezelo el nem szamit rendes kimenetnek
  assert.match(M.canConnect('activity', 'exceptionHandler', d.nodes[0], d.nodes[1]), /védett akcióból/);
  assert.strictEqual(M.canConnect('activity', 'exceptionHandler', d.nodes[1], d.nodes[3]), null);
});

test('szekvencia: valasz hivas nelkul, letrehozas elotti uzenet, alt egy aggal, ures fragmens, ref hivatkozas', () => {
  const d = diag('sequence', [['lifeline', 'a', 0, 30], ['lifeline', 'b', 200, 30], ['lifeline', 'c', 400, 30],
    ['fragment', 'alt', -20, 300, { w: 300, h: 80, operator: 'alt', parts: [] }], ['fragment', 'ref', -20, 500, { w: 300, h: 60, operator: 'ref', ref: 'nincs' }]],
    [['reply', 'b', 'a', 'x', { y: 120 }], ['sync', 'a', 'c', 'f()', { y: 160 }], ['create', 'a', 'c', '', { y: 200 }], ['sync', 'a', 'b', '', { y: 240 }]]);
  const r = check(d);
  assert.ok(has(r, 'e0', /nincs előtte álló szinkron hívása/));
  assert.ok(has(r, 'e1', /még nem létezik/, 'error'));
  assert.ok(has(r, 'e3', /nincs neve/));
  assert.ok(has(r, 'alt', /legalább két ága/));
  assert.ok(has(r, 'alt', /Üres alt fragmens/));
  assert.ok(has(r, 'ref', /már nincs a projektben/, 'error'));
});

test('tagmodositok: {static} / {abstract} megjelenitese es kapcsolasa', () => {
  assert.deepStrictEqual(M.displayMember('+ f() : int {static, query}'), { text: '+ f() : int {query}', static: true, abstract: false });
  assert.deepStrictEqual(M.displayMember('+ g() {abstract}'), { text: '+ g()', static: false, abstract: true });
  assert.deepStrictEqual(M.displayMember('- x : int'), { text: '- x : int', static: false, abstract: false });
  assert.strictEqual(M.setMemberMod('', 'static', true), '{static}');
  assert.strictEqual(M.setMemberMod('{readOnly}', 'abstract', true), '{abstract, readOnly}');
  assert.strictEqual(M.setMemberMod('{static, abstract}', 'static', false), '{abstract}');
  assert.strictEqual(M.setMemberMod('{static}', 'static', false), '');
});

test('uj elemek: normalizalas alapertekei, kiterjesztesi csomopont csak regiora tapad, keresztezodes ativelese', () => {
  const p = { format: 'sztt-uml-studio', version: 1, name: 'x', diagrams: [{ type: 'activity', nodes: [{ id: 'r', kind: 'expansionRegion', x: 0, y: 0, w: 300, h: 200, mode: 5 }], edges: [{ id: 'e', kind: 'flow', from: 'r', to: 'r', weight: 3 }] }] };
  M.normalizeProject(p);
  assert.strictEqual(p.diagrams[0].hops, true);
  assert.strictEqual(p.diagrams[0].nodes[0].mode, '5');
  assert.strictEqual(p.diagrams[0].edges[0].weight, '3');
  assert.ok(M.canHost({ kind: 'expansionRegion' }, { kind: 'expansionNode' }));
  assert.ok(!M.canHost({ kind: 'action' }, { kind: 'expansionNode' }));
  assert.ok(M.canHost({ kind: 'action' }, { kind: 'inputPin' }));
  const d = diag('class', [['class', 'A', 0, 150], ['class', 'B', 500, 150], ['class', 'C', 250, 0], ['class', 'D', 250, 320]], [['association', 'A', 'B'], ['dependency', 'C', 'D']]);
  const routes = M.computeRoutes(d);
  const hops = M.computeHops(d, routes);
  assert.strictEqual(hops.size, 1);
  assert.ok(hops.has('e0'), 'a vizszintes vonal ivel at a fuggolegesen');
  d.hops = false;
  assert.strictEqual(M.computeHops(d, routes).size, 0);
});
