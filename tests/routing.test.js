'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');
const R = load(['routing.js'], 'segHitsRect, pathHits, orthoPath, straightDetour, simplify, ROUTE_MARGIN');

const box = (x, y, w, h) => ({ x, y, w, h });

test('szakasz es teglalap utkozese: atmeno igen, erinto es mellette futo nem', () => {
  const r = box(100, 100, 50, 50);
  assert.ok(R.segHitsRect({ x: 0, y: 125 }, { x: 300, y: 125 }, r, 0));
  assert.ok(!R.segHitsRect({ x: 0, y: 100 }, { x: 300, y: 100 }, r, 0));
  assert.ok(!R.segHitsRect({ x: 0, y: 90 }, { x: 300, y: 90 }, r, 0));
  assert.ok(R.segHitsRect({ x: 0, y: 90 }, { x: 300, y: 90 }, r, 14));
});

test('derekszogu ut: a ket osztaly koze tett elemet kikeruli', () => {
  // A (0,100)-(100,160) jobb oldalarol B (400,100)-(500,160) bal oldalara; kozepen akadaly
  const obs = [box(200, 90, 100, 80)];
  const pa = { x: 100, y: 130 }, pb = { x: 400, y: 130 };
  assert.ok(R.pathHits([pa, pb], obs, 2));
  const p = R.orthoPath(pa, 'r', pb, 'l', obs);
  assert.ok(p, 'van ut');
  assert.ok(!R.pathHits(p, obs, 2), 'az uj ut nem megy at az akadalyon');
  assert.deepStrictEqual(p[0], pa); assert.deepStrictEqual(p[p.length - 1], pb);
  for (let i = 1; i < p.length; i++) assert.ok(p[i].x === p[i - 1].x || p[i].y === p[i - 1].y, 'minden szakasz vizszintes vagy fuggoleges');
  assert.ok(p.length <= 6, 'keves tores: ' + JSON.stringify(p));
});

test('derekszogu ut: tobb akadaly kozott is talal utat, ha bezart a cel, null', () => {
  const obs = [box(200, 0, 60, 200), box(300, 120, 60, 200)];
  const p = R.orthoPath({ x: 100, y: 150 }, 'r', { x: 450, y: 150 }, 'l', obs);
  assert.ok(p && !R.pathHits(p, obs, 2));
  const walled = [box(380, 50, 20, 200)];
  assert.strictEqual(R.orthoPath({ x: 100, y: 150 }, 'r', { x: 400, y: 150 }, 'l', walled), null);
});

test('egyenes ut: szabad szakasznal nincs torespont, akadalynal a sarkain at megy', () => {
  assert.deepStrictEqual(R.straightDetour({ x: 0, y: 0 }, { x: 300, y: 0 }, [box(100, 50, 50, 50)]), []);
  const obs = [box(100, -30, 80, 60)];
  const mids = R.straightDetour({ x: 0, y: 0 }, { x: 300, y: 0 }, obs);
  assert.ok(mids && mids.length >= 1 && mids.length <= 2, JSON.stringify(mids));
  assert.ok(!R.pathHits([{ x: 0, y: 0 }, ...mids, { x: 300, y: 0 }], obs, 2));
});

test('egyszerusites: egyenesbe eso pontok kiesnek', () => {
  assert.deepStrictEqual(R.simplify([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }]), [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }]);
});

test('teljesitmeny: 60 akadaly, 100 utkozo el gyorsan szamolodik', () => {
  const obs = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 10; j++) obs.push(box(j * 220 + 40, i * 160 + 30, 140, 90));
  const t0 = Date.now();
  let ok = 0;
  for (let k = 0; k < 100; k++) {
    const y = 75 + (k % 6) * 160;
    const p = R.orthoPath({ x: 0, y }, 'r', { x: 2300, y }, 'l', obs);
    if (p && !R.pathHits(p, obs, 2)) ok++;
    R.straightDetour({ x: 0, y: y + 3 }, { x: 2300, y: y + 40 }, obs);
  }
  const ms = Date.now() - t0;
  assert.strictEqual(ok, 100);
  assert.ok(ms < 1500, 'tul lassu: ' + ms + ' ms');
});

// a teljes utvonalazas (render.js: computeRoutes) a felhasznaloi hibajelentes elrendezesen
const V = load(['model.js', 'routing.js', 'render.js'], 'computeRoutes');
const cls = (id, x, y) => ({ id, kind: 'class', name: id, x, y, w: 205, h: 150, attrs: '', ops: '' });
const oblique = (pts) => pts.some((v, i) => i && Math.abs(v.x - pts[i - 1].x) > 0.5 && Math.abs(v.y - pts[i - 1].y) > 0.5);
const overlapOrCross = (p, q) => {
  for (let i = 1; i < p.length; i++) for (let j = 1; j < q.length; j++) {
    const [a, b, c, d] = [p[i - 1], p[i], q[j - 1], q[j]];
    const ha = a.y === b.y, hc = c.y === d.y;
    if (ha === hc) { // parhuzamos: fedes
      const [u, v, w, z] = ha ? [a.x, b.x, c.x, d.x] : [a.y, b.y, c.y, d.y];
      if ((ha ? Math.abs(a.y - c.y) : Math.abs(a.x - c.x)) < 6 && Math.min(Math.max(u, v), Math.max(w, z)) - Math.max(Math.min(u, v), Math.min(w, z)) > 1) return true;
    } else { // meroleges: kereszetezes (belso pont)
      const [h, vv] = ha ? [[a, b], [c, d]] : [[c, d], [a, b]];
      const x = vv[0].x, y = h[0].y;
      if (x > Math.min(h[0].x, h[1].x) + 0.5 && x < Math.max(h[0].x, h[1].x) - 0.5 && y > Math.min(vv[0].y, vv[1].y) + 0.5 && y < Math.max(vv[0].y, vv[1].y) - 0.5) return true;
    }
  }
  return false;
};

test('kerules: egyenes stilusban is derekszogu kerulo, a nyil elott nincs lepcso', () => {
  for (const style of [undefined, 'ortho']) {
    const d = { type: 'class', style, nodes: [cls('A', 30, 95), cls('C', 405, 130), cls('B', 705, 55)], edges: [{ id: 'g', kind: 'generalization', from: 'A', to: 'B', wps: [] }] };
    const p = V.computeRoutes(d).get('g').pts;
    assert.ok(!R.pathHits(p, [d.nodes[1]], 2), JSON.stringify(p));
    assert.ok(!oblique(p), 'ferde szakasz: ' + JSON.stringify(p));
    const n = p.length, last = Math.hypot(p[n - 1].x - p[n - 2].x, p[n - 1].y - p[n - 2].y);
    assert.ok(last >= 18, 'tul rovid utolso szakasz a nyilhegynek: ' + JSON.stringify(p));
  }
});

test('kerules: ket parhuzamos el egy kozejuk tett osztaly korul, egymast nem fedik es nem keresztezik', () => {
  for (const style of [undefined, 'ortho']) {
    const d = { type: 'class', style, nodes: [cls('A', 30, 95), cls('C', 370, 110), cls('B', 705, 75)],
      edges: [{ id: 'g', kind: 'generalization', from: 'A', to: 'B', wps: [] }, { id: 'a', kind: 'association', from: 'A', to: 'B', wps: [] }] };
    const r = V.computeRoutes(d), p = r.get('g').pts, q = r.get('a').pts;
    for (const x of [p, q]) { assert.ok(!R.pathHits(x, [d.nodes[1]], 2), (style || 'straight') + ' ' + JSON.stringify(x)); assert.ok(!oblique(x)); }
    assert.ok(!overlapOrCross(p, q), (style || 'straight') + ' fedes/keresztezes:\n' + JSON.stringify(p) + '\n' + JSON.stringify(q));
  }
});

test('kerules: kezi torespontos el egyenes marad (sarkokon at), a nem utkozo el valtozatlan', () => {
  const d = { type: 'class', nodes: [cls('A', 30, 95), cls('C', 405, 130), cls('B', 705, 55), cls('D', 30, 400)],
    edges: [{ id: 'w', kind: 'association', from: 'A', to: 'B', wps: [{ x: 380, y: 60 }] }, { id: 'f', kind: 'association', from: 'A', to: 'D', wps: [] }] };
  const r = V.computeRoutes(d);
  assert.ok(r.get('w').pts.some(v => v.x === 380 && v.y === 60));
  assert.strictEqual(r.get('f').pts.length, 2);
});

test('teljesitmeny: 60 osztaly, 100 el teljes utvonalazasa', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const nodes = []; for (let i = 0; i < 60; i++) nodes.push({ id: 'n' + i, kind: 'class', name: 'N' + i, x: (i % 10) * 220, y: Math.floor(i / 10) * 200, w: 150, h: 110, attrs: '', ops: '' });
  const edges = []; for (let i = 0; i < 100; i++) { const a = Math.floor(rnd() * 60); let b = Math.floor(rnd() * 60); if (b === a) b = (a + 7) % 60; edges.push({ id: 'e' + i, kind: 'association', from: 'n' + a, to: 'n' + b, wps: [] }); }
  for (const style of [undefined, 'ortho']) {
    const t0 = Date.now(); const r = V.computeRoutes({ type: 'class', style, nodes, edges }); const ms = Date.now() - t0;
    let hits = 0; for (const e of edges) if (R.pathHits(r.get(e.id).pts, nodes.filter(n => n.id !== e.from && n.id !== e.to), 1)) hits++;
    assert.strictEqual(hits, 0);
    assert.ok(ms < 1500, 'tul lassu: ' + ms + ' ms');
  }
});

// kezzel athuzott derekszogu szakasz (tanari/felhasznaloi hiba: a vonal a dobozok belsejeben futott, a feliratok ott ragadtak)
const M = load(['model.js', 'routing.js', 'render.js'], 'orthoManual');
const F = box(100, 40, 206, 180), O = box(111, 317, 183, 144);   // Fizetes felul, Rendeles alul
const orth = (p) => p.every((v, i) => !i || v.x === p[i - 1].x || v.y === p[i - 1].y);

test('kezi szakasz: a dobozok fole huzott fuggoleges szakasz az aljan / tetejen csatlakozik', () => {
  assert.deepStrictEqual(M.orthoManual(F, O, [{ x: 222, y: 130 }, { x: 222, y: 389 }]), [{ x: 222, y: 220 }, { x: 222, y: 317 }]);
  assert.deepStrictEqual(M.orthoManual(O, F, [{ x: 222, y: 389 }, { x: 222, y: 130 }]), [{ x: 222, y: 317 }, { x: 222, y: 220 }]);
});

test('kezi szakasz: a jobb oldalra kihuzott vonal tovabbra is oldalt csatlakozik', () => {
  assert.deepStrictEqual(M.orthoManual(F, O, [{ x: 410, y: 130 }, { x: 410, y: 389 }]), [{ x: 306, y: 130 }, { x: 410, y: 130 }, { x: 410, y: 389 }, { x: 294, y: 389 }]);
});

test('kezi szakasz: a doboz fole emelt vizszintes szakasz a tetejen csatlakozik, nem fordul vissza', () => {
  const p = M.orthoManual(F, O, [{ x: 410, y: 10 }, { x: 410, y: 389 }]);
  assert.deepStrictEqual(p.slice(0, 3), [{ x: 203, y: 40 }, { x: 203, y: 10 }, { x: 410, y: 10 }]);
});

test('kezi szakasz: barhova huzva derekszogu, a vegek a kereten vannak, es a vonal egyik dobozon sem megy at', () => {
  for (const B of [O, box(400, 300, 150, 100), box(420, 60, 120, 90), box(280, 320, 200, 90)]) for (const [P, Q] of [[F, B], [B, F]])
    for (let x = -50; x <= 650; x += 5) for (const ys of [[130, 389], [130, 260], [260, 389], [10, 350], [130, 500], [100, 100]]) {
      const w = ys.map(y => ({ x, y })), p = M.orthoManual(P, Q, w), msg = JSON.stringify([P, Q, w, p]);
      if (!p) continue;
      assert.ok(orth(p), msg);
      assert.ok(!R.pathHits(p, [P, Q], 0), 'atmegy a dobozon: ' + msg);
      for (const [n, q] of [[P, p[0]], [Q, p[p.length - 1]]]) assert.ok(q.x === n.x || q.x === n.x + n.w || q.y === n.y || q.y === n.y + n.h, 'nem a kereten: ' + msg);
    }
});

test('kezi szakasz: ellipszisnel a vonal az alakzat koruljaig er, ha pedig nem rajzolhato, automatikus az ut', () => {
  const U = { kind: 'usecase', x: 0, y: 0, w: 200, h: 60 }, B = box(0, 200, 200, 60);
  const p = M.orthoManual(U, B, [{ x: 160, y: 130 }]);
  assert.deepStrictEqual(p, [{ x: 160, y: 54 }, { x: 160, y: 200 }]);
  const d = { type: 'class', style: 'ortho', nodes: [cls('A', 0, 0), cls('B', 0, 400)], edges: [{ id: 'e', kind: 'association', from: 'A', to: 'B', owps: [{ x: 100, y: 50 }] }] };
  const r = V.computeRoutes(d).get('e').pts;
  assert.ok(r.length >= 2 && !R.pathHits(r, d.nodes, 0));
});

// ---------------------------------------------------------------- rogzitett vonalvegek, pinek, ujrarendezes
const P = load(['model.js', 'routing.js', 'render.js', 'layout.js'], 'orthoManual, computeRoutes, pinSideOf, pinSpots, placePin, anchorPoint, flowKind, normalizeProject, makeNode, newDiagram, flipLabels, hasOwnRoute, resetRoute');
const act = (id, x, y) => ({ id, kind: 'action', name: id, x, y, w: 100, h: 44 });
const pinAt = (id, kind, x, y) => ({ id, kind, name: id, x: x - 7, y: y - 7, w: 14, h: 14 });
const pinDiagram = (from, to, extra) => ({ type: 'activity', style: 'ortho', nodes: [act('A1', 0, 0), pinAt('ki', 'outputPin', 100, 22), act('A2', 120, 170), pinAt('be', 'inputPin', 120, 187)], edges: [Object.assign({ id: 'e', kind: 'objectFlow', from, to, wps: [] }, extra)] });

test('pinrol pinre: a vonal a pinek kulso oldalan csatlakozik, es egyik akcion sem megy at (automatikusan es kezi szakasszal)', () => {
  for (const owps of [undefined, [{ x: 112, y: 100 }], [{ x: 112, y: 22 }, { x: 112, y: 100 }, { x: 60, y: 100 }, { x: 60, y: 187 }], [{ x: 300, y: 22 }, { x: 300, y: 300 }], [{ x: 50, y: 20 }]]) {
    const d = pinDiagram('ki', 'be', { owps }), p = P.computeRoutes(d).get('e').pts;
    assert.deepStrictEqual([p[0], p[p.length - 1]], [{ x: 107, y: 22 }, { x: 113, y: 187 }]);
    assert.ok(orth(p) && !R.pathHits(p, d.nodes, 0), JSON.stringify(p));
    assert.ok(p[1].x > p[0].x && p[p.length - 2].x < 113, 'kifele indul: ' + JSON.stringify(p));
  }
});

test('rogzitett vonalveg: barhol az elem szelen, a vonal onnan merolegesen indul, es nem megy at a sajat elemein', () => {
  for (const s of ['l', 'r', 't', 'b']) for (const t of [null, 'l', 'r', 't', 'b']) for (const k of [0.2, 0.5, 0.9]) for (const [x, y] of [[300, 0], [0, 250], [-280, -200], [200, 150]]) {
    const d = { type: 'activity', style: 'ortho', nodes: [act('A', 0, 0), act('B', x, y)], edges: [{ id: 'e', kind: 'flow', from: 'A', to: 'B', wps: [], srcAt: { s, k }, tgtAt: t ? { s: t, k: 0.3 } : undefined }] };
    const p = P.computeRoutes(d).get('e').pts, msg = JSON.stringify([s, t, k, x, y, p]);
    assert.deepStrictEqual(p[0], (({ x, y }) => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }))(P.anchorPoint(d.nodes[0], { s, k })), msg);
    assert.ok(orth(p.map(v => ({ x: Math.round(v.x), y: Math.round(v.y) }))), msg);
    assert.ok(!R.pathHits(p, d.nodes, 0), msg);
  }
});

test('kezi utvonal: a lathato sarokpontokbol ujraepitve ugyanaz a vonal', () => {
  const B = box(400, 300, 150, 100);
  for (const [fa, fb] of [[null, null], [{ s: 'r', k: 0.3 }, null], [{ s: 'b', k: 0.5 }, { s: 't', k: 0.2 }]])
    for (let x = -50; x <= 650; x += 25) for (const ys of [[130, 350], [10, 350], [130, 500], [250, 250]]) {
      const p = P.orthoManual(F, B, ys.map(y => ({ x, y })), fa, fb);
      if (!p || p.length < 3) continue;
      assert.deepStrictEqual(P.orthoManual(F, B, p.slice(1, -1), fa, fb), p, JSON.stringify([fa, fb, x, ys]));
    }
});

test('a pin az atmeretezett elem ugyanazon oldalan, aranyos helyen marad', () => {
  const d = pinDiagram('ki', 'be'), s = P.pinSpots(d);
  assert.deepStrictEqual(s.map(q => [q.p.id, q.host.id, q.side]), [['ki', 'A1', 'r'], ['be', 'A2', 'l']]);
  d.nodes[0].w = 160; d.nodes[0].h = 88;
  assert.strictEqual(P.pinSideOf(d, d.nodes[1]), null);
  P.placePin(s[0]);
  assert.deepStrictEqual([d.nodes[1].x, d.nodes[1].y, P.pinSideOf(d, d.nodes[1])], [153, 37, 'r']);
});

test('folyam fajtaja a vegpontok szerint; hibas rogzites es felirathely elhagyasa betolteskor; iranyfordito feliratok', () => {
  assert.strictEqual(P.flowKind('flow', { kind: 'action' }, { kind: 'inputPin' }), 'objectFlow');
  assert.strictEqual(P.flowKind('objectFlow', { kind: 'action' }, { kind: 'action' }), 'flow');
  assert.strictEqual(P.flowKind('exceptionHandler', { kind: 'action' }, { kind: 'inputPin' }), 'exceptionHandler');
  const d = pinDiagram('ki', 'be', { srcAt: { s: 'q', k: 0.5 }, tgtAt: { s: 'l', k: 0.25 }, labels: { label: { dx: 5, dy: 'x' }, sm: { dx: 1, dy: 2 }, z: 1 } });
  const e = P.normalizeProject({ format: 'sztt-uml-studio', version: 2, name: 'p', diagrams: [d] }).diagrams[0].edges[0];
  assert.deepStrictEqual([e.srcAt, e.tgtAt, e.labels], [undefined, { s: 'l', k: 0.25 }, { sm: { dx: 1, dy: 2 } }]);
  P.flipLabels(e); assert.deepStrictEqual(e.labels, { tm: { dx: 1, dy: 2 } });
  assert.ok(P.hasOwnRoute(e)); P.resetRoute(e); assert.ok(!P.hasOwnRoute(e));
});
