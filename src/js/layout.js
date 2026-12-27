// Automatikus elrendezes: retegzett (hierarchikus) elhelyezes baricentrikus rendezessel.
import { NODE_KINDS, resetRoute } from './model.js';
import { layoutNode, pinSpots, placePin } from './render.js';


// Osztalydiagram oroklesi hierarchia nelkul: racsos elhelyezes szimulalt lehutessel - az osszekotott osztalyok kerulnek egymas melle.
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function gridLayout(nodes, edges) {
  const n = nodes.length;
  const idx = new Map(nodes.map((nd, i) => [nd.id, i]));
  const links = [];
  const seen = new Set();
  for (const e of edges) {
    if (e.kind === 'noteLink' || e.from === e.to || !idx.has(e.from) || !idx.has(e.to)) continue;
    const a = idx.get(e.from), b = idx.get(e.to), k = Math.min(a, b) + '|' + Math.max(a, b);
    if (!seen.has(k)) { seen.add(k); links.push([a, b]); }
  }
  const deg = new Array(n).fill(0);
  for (const [a, b] of links) { deg[a] += 1; deg[b] += 1; }
  const cols = Math.max(2, Math.ceil(Math.sqrt(n * 1.5)));
  const rows = Math.ceil(n / cols);
  // kezdeti sorrend: melysegi bejaras a legnagyobb fokszamu csucsbol (a szomszedok egymas utan)
  const adj = nodes.map(() => []);
  for (const [a, b] of links) { adj[a].push(b); adj[b].push(a); }
  const order = [], vis = new Array(n).fill(false);
  const dfs = (u) => { vis[u] = true; order.push(u); for (const v of adj[u].slice().sort((x, y) => deg[y] - deg[x])) if (!vis[v]) dfs(v); };
  for (const u of [...Array(n).keys()].sort((x, y) => deg[y] - deg[x])) if (!vis[u]) dfs(u);
  const cell = new Array(rows * cols).fill(-1);
  order.forEach((u, i) => { cell[i] = u; });
  const where = new Array(n);
  const refresh = () => { cell.forEach((u, c) => { if (u >= 0) where[u] = c; }); };
  refresh();
  const cost = () => {
    let c = 0;
    for (const [a, b] of links) {
      const ca = where[a], cb = where[b];
      const dx = Math.abs(ca % cols - cb % cols), dy = Math.abs(Math.floor(ca / cols) - Math.floor(cb / cols));
      c += dx + dy + (dx > 0 && dy > 0 ? 0.6 : 0) + (dx + dy > 1 ? 0.4 : 0);
    }
    return c;
  };
  const rnd = mulberry32(20251124);
  let cur = cost(), best = cur, bestCell = cell.slice();
  const iters = 12000 * Math.max(1, Math.min(3, n / 10));
  for (let it = 0; it < iters; it++) {
    const T = 1.6 * Math.pow(0.02, it / iters);
    const i = Math.floor(rnd() * cell.length), j = Math.floor(rnd() * cell.length);
    if (i === j || (cell[i] < 0 && cell[j] < 0)) continue;
    [cell[i], cell[j]] = [cell[j], cell[i]];
    if (cell[i] >= 0) where[cell[i]] = i;
    if (cell[j] >= 0) where[cell[j]] = j;
    const nc = cost();
    if (nc <= cur || rnd() < Math.exp((cur - nc) / T)) { cur = nc; if (cur < best) { best = cur; bestCell = cell.slice(); } }
    else {
      [cell[i], cell[j]] = [cell[j], cell[i]];
      if (cell[i] >= 0) where[cell[i]] = i;
      if (cell[j] >= 0) where[cell[j]] = j;
    }
  }
  for (let c = 0; c < cell.length; c++) cell[c] = bestCell[c];
  refresh();
  // koordinatak: oszlopszelesseg / sormagassag a legnagyobb elembol, az elemek a cella kozepen
  const colW = new Array(cols).fill(0), rowH = new Array(rows).fill(0);
  cell.forEach((u, c) => { if (u >= 0) { const nd = nodes[u]; colW[c % cols] = Math.max(colW[c % cols], nd.w); rowH[Math.floor(c / cols)] = Math.max(rowH[Math.floor(c / cols)], nd.h); } });
  const gapX = 110, gapY = 90;
  const xs = [], ys = [];
  let x = 50, y = 50;
  for (let c = 0; c < cols; c++) { xs.push(x); x += colW[c] + gapX; }
  for (let r = 0; r < rows; r++) { ys.push(y); y += rowH[r] + gapY; }
  cell.forEach((u, c) => {
    if (u < 0) return;
    const nd = nodes[u], col = c % cols, row = Math.floor(c / cols);
    nd.x = Math.round((xs[col] + (colW[col] - nd.w) / 2) / 10) * 10;
    nd.y = Math.round((ys[row] + (rowH[row] - nd.h) / 2) / 10) * 10;
  });
}

// a felhasznalo altal kert ujrarendezes: a pinek az akciojukon maradnak, a kezi utvonalak helyett automatikusak lesznek
export function relayout(diag) {
  const spots = pinSpots(diag), hostOf = new Map(spots.map(s => [s.p.id, s.host.id])), at = id => hostOf.get(id) || id;
  autoLayout(Object.assign({}, diag, { nodes: diag.nodes.filter(n => !hostOf.has(n.id)), edges: diag.edges.map(e => hostOf.has(e.from) || hostOf.has(e.to) ? Object.assign({}, e, { from: at(e.from), to: at(e.to) }) : e) }));
  for (const s of spots) placePin(s);
  for (const e of diag.edges) { resetRoute(e); delete e.labels; }
}
export function autoLayout(diag) {
  for (const n of diag.nodes) layoutNode(n);
  if (diag.type === 'sequence') return layoutSequence(diag);
  const nodes = diag.nodes.filter(n => n.kind !== 'note' && !NODE_KINDS[n.kind].back);
  if (!nodes.length) return;
  if (diag.type === 'class' && !diag.edges.some(e => e.kind === 'generalization' || e.kind === 'realization')) { gridLayout(nodes, diag.edges); return; }
  const dir = diag.type === 'usecase' ? 'LR' : 'TB';
  // osztalydiagramon a sor szelessege a nodeok szamatol fugg (sok osztaly -> szelesebb racs, nem egy hosszu oszlop)
  const maxRow = diag.type === 'class' ? Math.max(4, Math.ceil(Math.sqrt(nodes.length) * 1.9)) : diag.type === 'usecase' ? 6 : 4;
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const arcs = [];
  const allLinks = [];
  const kindOf = new Map(nodes.map(n => [n.id, n.kind]));
  for (const e of diag.edges) {
    if (e.kind === 'noteLink' || e.from === e.to || !idx.has(e.from) || !idx.has(e.to)) continue;
    if (diag.type === 'usecase' && (kindOf.get(e.from) === 'actor' && kindOf.get(e.to) === 'actor' || kindOf.get(e.to) === 'actor')) continue;
    const up = (e.kind === 'generalization' || e.kind === 'realization');
    allLinks.push([e.from, e.to]);
    // osztalydiagramon csak az oroklesi hierarchia hataroz meg retegeket; az asszociaciok csak a sorrendet (kozelseget) befolyasoljak
    if (diag.type === 'class' && !up) continue;
    arcs.push(up ? [e.to, e.from] : [e.from, e.to]);
  }
  // korok megszakitasa (DFS visszael-eldobas)
  const out = new Map(nodes.map(n => [n.id, []]));
  for (const [a, b] of arcs) out.get(a).push(b);
  const state = new Map(), keep = [];
  const dfs = (u) => {
    state.set(u, 1);
    for (const v of out.get(u)) {
      if (state.get(v) === 1) continue;       // visszael
      keep.push([u, v]);
      if (!state.has(v)) dfs(v);
    }
    state.set(u, 2);
  };
  for (const n of nodes) if (!state.has(n.id)) dfs(n.id);
  // leghosszabb ut -> reteg
  const inn = new Map(nodes.map(n => [n.id, []]));
  for (const [a, b] of keep) inn.get(b).push(a);
  const layer = new Map();
  const lay = (u) => {
    if (layer.has(u)) return layer.get(u);
    layer.set(u, 0);
    let l = 0;
    for (const p of inn.get(u)) l = Math.max(l, lay(p) + 1);
    layer.set(u, l);
    return l;
  };
  for (const n of nodes) lay(n.id);
  // aktor mindig a legelso reteg (use case)
  if (diag.type === 'usecase') for (const n of nodes) layer.set(n.id, n.kind === 'actor' ? 0 : Math.max(1, layer.get(n.id)));
  const nl = Math.max(...layer.values()) + 1;
  const layers = Array.from({ length: nl }, () => []);
  for (const n of nodes) layers[layer.get(n.id)].push(n);

  // baricentrikus rendezes
  const nbr = new Map(nodes.map(n => [n.id, new Set()]));
  for (const [a, b] of allLinks) { nbr.get(a).add(b); nbr.get(b).add(a); }
  const pos = new Map();
  const reindex = () => layers.forEach(L => L.forEach((n, i) => pos.set(n.id, i)));
  reindex();
  const sweep = (order) => {
    for (const li of order) {
      const L = layers[li];
      const bc = new Map();
      for (const n of L) {
        const ns = [...nbr.get(n.id)].filter(v => layer.get(v) !== li);
        bc.set(n.id, ns.length ? ns.reduce((s, v) => s + pos.get(v), 0) / ns.length : pos.get(n.id));
      }
      L.sort((p, q) => bc.get(p.id) - bc.get(q.id) || pos.get(p.id) - pos.get(q.id));
      L.forEach((n, i) => pos.set(n.id, i));
    }
  };
  const down = [...Array(nl).keys()], up = [...down].reverse();
  for (let i = 0; i < 4; i++) { sweep(down); sweep(up); }

  // szelessegi sorok: a tul szeles reteg tobb sorra tordelve
  const rows = [];
  for (const L of layers) for (let i = 0; i < L.length; i += maxRow) rows.push(L.slice(i, i + maxRow));
  const mainSize = n => dir === 'TB' ? n.h : n.w;
  const crossSize = n => dir === 'TB' ? n.w : n.h;
  const gapCross = dir === 'TB' ? 70 : 46;
  const gapMain = dir === 'TB' ? (diag.type === 'class' ? 100 : 70) : 110;

  const mainPos = [];
  let m = 0;
  for (const R of rows) { mainPos.push(m); m += Math.max(...R.map(mainSize)) + gapMain; }
  const cross = new Map();
  const placeRow = (R, desired) => {
    let prev = -Infinity;
    const xs = R.map((n, i) => { const x = Math.max(desired[i] - crossSize(n) / 2, prev + gapCross); prev = x + crossSize(n); return x; });
    let shift = 0;
    R.forEach((n, i) => { shift += desired[i] - (xs[i] + crossSize(n) / 2); });
    shift /= R.length;
    R.forEach((n, i) => cross.set(n.id, xs[i] + shift));
  };
  // kezdeti kozepre igazitas
  for (const R of rows) {
    const total = R.reduce((s, n) => s + crossSize(n), 0) + gapCross * (R.length - 1);
    let x = -total / 2;
    for (const n of R) { cross.set(n.id, x); x += crossSize(n) + gapCross; }
  }
  const cc = n => cross.get(n.id) + crossSize(n) / 2;
  const rowOf = new Map();
  rows.forEach((R, ri) => R.forEach(n => rowOf.set(n.id, ri)));
  const relax = (order, useUp) => {
    for (const ri of order) {
      const R = rows[ri];
      const desired = R.map(n => {
        const ns = [...nbr.get(n.id)].filter(v => (useUp ? rowOf.get(v) < ri : rowOf.get(v) > ri));
        return ns.length ? ns.reduce((s, v) => s + cc(nodes[idx.get(v)]), 0) / ns.length : cc(n);
      });
      placeRow(R, desired);
    }
  };
  const rd = [...rows.keys()], ru = [...rd].reverse();
  for (let i = 0; i < 3; i++) { relax(rd, true); relax(ru, false); }
  relax(rd, true);

  rows.forEach((R, ri) => {
    const rowMain = Math.max(...R.map(mainSize));
    for (const n of R) {
      const mp = mainPos[ri] + (rowMain - mainSize(n)) / 2;
      if (dir === 'TB') { n.x = cross.get(n.id); n.y = mp; } else { n.x = mp; n.y = cross.get(n.id); }
    }
  });
  // eltolas a pozitiv tartomanyba, racsra illesztes
  const minX = Math.min(...nodes.map(n => n.x)), minY = Math.min(...nodes.map(n => n.y));
  for (const n of nodes) { n.x = Math.round((n.x - minX + 50) / 10) * 10; n.y = Math.round((n.y - minY + 50) / 10) * 10; }
}

function layoutSequence(diag) {
  const ls = diag.nodes.filter(n => n.kind === 'lifeline').sort((a, b) => a.x - b.x);
  let x = 40;
  for (const n of ls) { n.x = x; n.y = 30; x += Math.max(n.w + 60, 170); }
  const msgs = diag.edges.filter(e => e.kind !== 'noteLink').sort((a, b) => (a.y || 0) - (b.y || 0));
  let y = 110;
  for (const e of msgs) { e.y = y; y += e.from === e.to ? 62 : 48; }
}
