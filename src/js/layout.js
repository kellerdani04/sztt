// Automatikus elrendezes: retegzett (hierarchikus) elhelyezes baricentrikus rendezessel.
import { NODE_KINDS } from './model.js';
import { layoutNode } from './render.js';

export function autoLayout(diag) {
  for (const n of diag.nodes) layoutNode(n);
  if (diag.type === 'sequence') return layoutSequence(diag);
  const nodes = diag.nodes.filter(n => n.kind !== 'note' && !NODE_KINDS[n.kind].back);
  if (!nodes.length) return;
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
