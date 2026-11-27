// Akadalykerulo utvonalak: a kapcsolatvonalak ne menjenek at mas elemeken.
// - Derekszogu (ortho) stilus: ha az alap Z/L alak utkozik, A* keresés egy ritka racson, amelynek vonalai az akadalyok
//   (rahagyassal novelt) szelei es a vegpontok koordinatai; koltseg = hossz + toresbuntetes.
// - Egyenes stilus: a vegpontok (es a kezi torespontok) kozotti szakaszokat, ha utkoznek, az akadalyok (novelt) sarkain
//   at vezetjuk (lathatosagi graf, legrovidebb ut).
// A fuggvenyek tisztak (csak teglalapokkal dolgoznak), igy Node-ban is tesztelhetok.

export const ROUTE_MARGIN = 14;   // ennyi helyet hagy a vonal az akadaly korul
const BEND_COST = 24;             // egy toresert jaro buntetes (px)

// r: {x,y,w,h}; a szakasz atmegy-e a teglalap BELSEJEN (a szel erintese nem utkozes)
export function segHitsRect(p, q, r, pad) {
  const x0 = r.x - pad + 0.5, y0 = r.y - pad + 0.5, x1 = r.x + r.w + pad - 0.5, y1 = r.y + r.h + pad - 0.5;
  if (x1 <= x0 || y1 <= y0) return false;
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  const clip = (pp, qq) => {
    if (pp === 0) return qq > 0;
    const t = qq / pp;
    if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!clip(-dx, p.x - x0)) return false;
  if (!clip(dx, x1 - p.x)) return false;
  if (!clip(-dy, p.y - y0)) return false;
  if (!clip(dy, y1 - p.y)) return false;
  return t1 - t0 > 1e-9;
}
function inside(pt, r, pad) {
  return pt.x > r.x - pad + 0.5 && pt.x < r.x + r.w + pad - 0.5 && pt.y > r.y - pad + 0.5 && pt.y < r.y + r.h + pad - 0.5;
}
export function pathHits(pts, obstacles, pad) {
  for (let i = 1; i < pts.length; i++) for (const r of obstacles) if (segHitsRect(pts[i - 1], pts[i], r, pad)) return true;
  return false;
}

// egymas utani egyenesbe eso / egybeeso pontok elhagyasa
export function simplify(pts) {
  const out = [];
  for (const p of pts) {
    const q = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
    if (out.length && Math.abs(out[out.length - 1].x - q.x) < 0.5 && Math.abs(out[out.length - 1].y - q.y) < 0.5) continue;
    out.push(q);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (Math.abs(cross) < 0.5 && dot >= 0) out.splice(i, 1);
  }
  return out;
}

// ---------------------------------------------------------------- binaris kupac
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(v, k) {
    const a = this.a; a.push({ v, k }); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].k <= a[i].k) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l].k < a[m].k) m = l;
        if (r < a.length && a[r].k < a[m].k) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top.v;
  }
}

const DIRS = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const SIDE_DIR = { r: 0, l: 1, b: 2, t: 3 };

// Derekszogu ut 'pa'-bol (a 'sa' oldalon kilepve) 'pb'-be (a 'sb' oldalon belepve), az akadalyok kikerulesevel.
// Ha nincs ut (pl. egymasba lognak az elemek), null.
// 'stub': ennyit halad egyenesen kilepeskor/belepeskor (a nyilheg ne essen torespontra); alapesetben a rahagyas.
export function orthoPath(pa, sa, pb, sb, obstacles, margin = ROUTE_MARGIN, stub = margin) {
  // gyorsitas: eloszor csak a vegpontok kornyeken levo akadalyokkal keres; ha az igy talalt ut egy kimaradt akadalyba
  // utkozik, vagy nincs ut, a teljes listaval ujra
  const R = 320, minX = Math.min(pa.x, pb.x) - R, maxX = Math.max(pa.x, pb.x) + R, minY = Math.min(pa.y, pb.y) - R, maxY = Math.max(pa.y, pb.y) + R;
  const near = obstacles.filter(r => r.x + r.w > minX && r.x < maxX && r.y + r.h > minY && r.y < maxY);
  if (near.length < obstacles.length) {
    const p = orthoSearch(pa, sa, pb, sb, near, margin, stub);
    if (p && !pathHits(p, obstacles, margin - 1)) return p;
  }
  return orthoSearch(pa, sa, pb, sb, obstacles, margin, stub);
}
function orthoSearch(pa, sa, pb, sb, obstacles, margin, stub) {
  const da = DIRS[SIDE_DIR[sa]], db = DIRS[SIDE_DIR[sb]];
  const s = { x: pa.x + da.x * stub, y: pa.y + da.y * stub };
  const g = { x: pb.x + db.x * stub, y: pb.y + db.y * stub };
  const pad = margin - 1;
  if (obstacles.some(r => inside(s, r, pad) || inside(g, r, pad))) return null;
  const xsSet = new Set([s.x, g.x]), ysSet = new Set([s.y, g.y]);
  for (const r of obstacles) {
    xsSet.add(r.x - margin); xsSet.add(r.x + r.w + margin);
    ysSet.add(r.y - margin); ysSet.add(r.y + r.h + margin);
  }
  const xs = [...xsSet].sort((p, q) => p - q), ys = [...ysSet].sort((p, q) => p - q);
  const NX = xs.length, NY = ys.length;
  const sx = xs.indexOf(s.x), sy = ys.indexOf(s.y), gx = xs.indexOf(g.x), gy = ys.indexOf(g.y);
  // csak a szakaszhoz kozeli akadalyokat kell vizsgalni: rácsszakaszonkenti gyorsitotar
  const blocked = new Map();
  const segBlocked = (x1, y1, x2, y2) => {
    const key = x1 + ',' + y1 + ',' + x2 + ',' + y2;
    let v = blocked.get(key);
    if (v === undefined) {
      const p = { x: xs[x1], y: ys[y1] }, q = { x: xs[x2], y: ys[y2] };
      v = obstacles.some(r => segHitsRect(p, q, r, pad));
      blocked.set(key, v);
    }
    return v;
  };
  const goalDir = SIDE_DIR[sb] ^ 1; // a 'g' pontbol 'pb' fele mutato irany ellentettje szerint erkezunk
  const idx = (x, y, d) => (y * NX + x) * 4 + d;
  const best = new Float64Array(NX * NY * 4).fill(Infinity);
  const prev = new Int32Array(NX * NY * 4).fill(-1);
  const h = (x, y) => Math.abs(xs[x] - xs[gx]) + Math.abs(ys[y] - ys[gy]);
  const heap = new Heap();
  const d0 = SIDE_DIR[sa];
  best[idx(sx, sy, d0)] = 0; heap.push(idx(sx, sy, d0), h(sx, sy));
  let found = -1, guard = 0;
  while (heap.size && guard++ < 200000) {
    const cur = heap.pop();
    const d = cur % 4, cell = (cur - d) / 4, x = cell % NX, y = (cell - x) / NX;
    const c = best[cur];
    if (x === gx && y === gy) {
      // a celba erkezes iranya: ha nem egyezik a belepesi irannyal, meg egy tores
      const fin = c + (d === goalDir ? 0 : BEND_COST);
      if (found < 0 || fin < best[found] + (found % 4 === goalDir ? 0 : BEND_COST)) found = cur;
      if (d === goalDir) break;
      continue;
    }
    for (let nd = 0; nd < 4; nd++) {
      if ((nd ^ 1) === d) continue; // visszafordulas nincs
      const nx = x + DIRS[nd].x, ny = y + DIRS[nd].y;
      if (nx < 0 || ny < 0 || nx >= NX || ny >= NY) continue;
      if (segBlocked(Math.min(x, nx), Math.min(y, ny), Math.max(x, nx), Math.max(y, ny))) continue;
      const len = Math.abs(xs[nx] - xs[x]) + Math.abs(ys[ny] - ys[y]);
      const nc = c + len + (nd === d ? 0 : BEND_COST);
      const ni = idx(nx, ny, nd);
      if (nc < best[ni]) { best[ni] = nc; prev[ni] = cur; heap.push(ni, nc + h(nx, ny)); }
    }
  }
  if (found < 0) return null;
  const rev = [];
  for (let cur = found; cur >= 0; cur = prev[cur]) {
    const d = cur % 4, cell = (cur - d) / 4, x = cell % NX, y = (cell - x) / NX;
    rev.push({ x: xs[x], y: ys[y] });
  }
  rev.reverse();
  return simplify([pa].concat(rev, [pb]));
}

// Egyenes (toroot) ut P-bol Q-ba az akadalyok novelt sarkain at; a ket vegpont kozotti kozbulso pontokat adja vissza
// (ures tomb, ha a szakasz szabad; null, ha nincs ut).
export function straightDetour(P, Q, obstacles, margin = ROUTE_MARGIN) {
  const pad = 2;
  if (!obstacles.some(r => segHitsRect(P, Q, r, pad))) return [];
  // csak a szakasz kornyeken levo akadalyokkal dolgozunk (gyorsasag)
  const minX = Math.min(P.x, Q.x) - 260, maxX = Math.max(P.x, Q.x) + 260, minY = Math.min(P.y, Q.y) - 260, maxY = Math.max(P.y, Q.y) + 260;
  const obs = obstacles.filter(r => r.x + r.w > minX && r.x < maxX && r.y + r.h > minY && r.y < maxY);
  if (obs.some(r => inside(P, r, pad) || inside(Q, r, pad))) return null;
  const pts = [P, Q];
  for (const r of obs) {
    for (const c of [{ x: r.x - margin, y: r.y - margin }, { x: r.x + r.w + margin, y: r.y - margin }, { x: r.x - margin, y: r.y + r.h + margin }, { x: r.x + r.w + margin, y: r.y + r.h + margin }]) {
      if (!obs.some(o => inside(c, o, pad))) pts.push(c);
    }
  }
  const n = pts.length;
  const vis = (i, j) => !obs.some(r => segHitsRect(pts[i], pts[j], r, pad));
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[0] = 0;
  const heap = new Heap(); heap.push(0, Math.hypot(P.x - Q.x, P.y - Q.y));
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = true;
    if (i === 1) break;
    for (let j = 1; j < n; j++) {
      if (done[j]) continue;
      const nd = dist[i] + Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
      if (nd >= dist[j]) continue;
      if (!vis(i, j)) continue;
      dist[j] = nd; prev[j] = i;
      heap.push(j, nd + Math.hypot(pts[j].x - Q.x, pts[j].y - Q.y));
    }
  }
  if (!done[1]) return null;
  const mids = [];
  for (let k = prev[1]; k > 0; k = prev[k]) mids.unshift({ x: pts[k].x, y: pts[k].y });
  return mids;
}
