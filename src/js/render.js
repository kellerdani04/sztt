// SVG-megjelenites: elemek meretezese, elek utvonala (egyenes / derekszogu), rajzolas, SVG-export.
import { NODE_KINDS, aggOf, ASSOC_KINDS, PIN_KINDS, PIN_HOSTS, canHost, displayMember, activations, createdBy, unbracket, validAnchor, SELF_H } from './model.js';
import { pathHits, orthoPath, straightDetour, simplify, ROUTE_MARGIN } from './routing.js';

// kerulo utaknal: a parhuzamos elek kulon savban mennek, a vegpontnal eleg hosszu egyenes szakasz marad a nyilhegynek
const LANE = 10, STUB = 24, STUBS = [STUB, 18, 34, 44, 54];

// ket tores vonal "utkozese": az egymasra fekvo (parhuzamos, kozeli) szakaszok hossza, 'cross' eseten a keresztezesek is
// (kulonbozo elemek kozotti vonalaknal a keresztezes suru abran elkerulhetetlen, ott csak a fedes szamit)
function conflict(p, q, cross = true) {
  let c = 0;
  for (let i = 1; i < p.length; i++) for (let j = 1; j < q.length; j++) {
    const a = p[i - 1], b = p[i], d = q[j - 1], e = q[j];
    const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(d.y - e.y) < 0.5, v1 = Math.abs(a.x - b.x) < 0.5, v2 = Math.abs(d.x - e.x) < 0.5;
    if (h1 && h2 && Math.abs(a.y - d.y) < 6) c += Math.max(0, Math.min(Math.max(a.x, b.x), Math.max(d.x, e.x)) - Math.max(Math.min(a.x, b.x), Math.min(d.x, e.x)));
    else if (v1 && v2 && Math.abs(a.x - d.x) < 6) c += Math.max(0, Math.min(Math.max(a.y, b.y), Math.max(d.y, e.y)) - Math.max(Math.min(a.y, b.y), Math.min(d.y, e.y)));
    else if (cross && ((h1 && v2) || (v1 && h2))) {
      const [hs, vs] = h1 ? [[a, b], [d, e]] : [[d, e], [a, b]];
      const x = vs[0].x, y = hs[0].y;
      if (x > Math.min(hs[0].x, hs[1].x) + 0.5 && x < Math.max(hs[0].x, hs[1].x) - 0.5 && y > Math.min(vs[0].y, vs[1].y) + 0.5 && y < Math.max(vs[0].y, vs[1].y) - 0.5) c += 40;
    }
  }
  return c;
}
// rovid "lepcso" a vegpont elott (pl. 11 px-es fuggoleges szakasz a nyilhegy elott): a vegpontot az elem oldalan
// elcsusztatja, hogy a vonal toresmentesen fusson be (csak teglalap alaku elemnel, az oldal szelen belul)
function tidyEnds(pts, a, sa, b, sb) {
  if (!pts || pts.length < 4) return pts;
  const out = pts.map(p => ({ x: p.x, y: p.y }));
  const fix = (n, side, iEnd, iStub, iJog) => {
    if (shapeOf(n) !== 'rect') return;
    const E = out[iEnd], S = out[iStub], J = out[iJog];
    const horiz = side === 'l' || side === 'r';
    const len = horiz ? Math.abs(S.y - J.y) : Math.abs(S.x - J.x);
    if (len < 0.5 || len > 20) return;
    if (horiz) { const y = J.y; if (y < n.y + 4 || y > n.y + n.h - 4) return; E.y = y; S.y = y; }
    else { const x = J.x; if (x < n.x + 4 || x > n.x + n.w - 4) return; E.x = x; S.x = x; }
  };
  fix(b, sb, out.length - 1, out.length - 2, out.length - 3);
  fix(a, sa, 0, 1, 2);
  return simplify(out);
}
// kerulo ut a valtozatok kozul a legkevesebb utkozessel a mar meghuzott testverelekkel (azonos elpar)
// (legfeljebb 10 valtozat: suru abran gyakran nincs utkozesmentes, ott a legjobb elerhetovel beeri)
function bestDetour(cands, siblings) {
  let best = null, bc = Infinity, n = 0;
  for (const f of cands) {
    if (n >= 10) break;
    const pts = f();
    if (!pts) continue;
    n++;
    const c = siblings.reduce((s, q) => s + conflict(pts, q.pts, q.pair), 0);
    if (c < bc) { bc = c; best = pts; if (!c) break; }
  }
  return best;
}

export const NS = 'http://www.w3.org/2000/svg';
export const FONT = "'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const LIGHT = { stroke: '#334155', fill: '#ffffff', hdr: '#e6edfb', text: '#0f172a', muted: '#64748b', sel: '#2563eb', note: '#fff7c2', dark: '#1e293b', paper: '#ffffff', sub: '#f8fafc', obj: '#c2410c' };
const DARK = { stroke: '#a9b8cf', fill: '#1b2536', hdr: '#263754', text: '#e6edf7', muted: '#9fb0c8', sel: '#60a5fa', note: '#4a431f', dark: '#cbd5e1', paper: '#111827', sub: '#182132', obj: '#fb923c' };
const C = Object.assign({}, LIGHT);
let dark = false;
export function setDarkColors(on) { dark = !!on; Object.assign(C, dark ? DARK : LIGHT); }
export const COLORS = C;
// hivatkozott diagram neve (alallapotgep, viselkedeshivas, ref fragmens); az alkalmazas allitja be
let refName = () => '';
export function setRefResolver(f) { refName = typeof f === 'function' ? f : () => ''; }
export function refLabel(n) { return n && n.ref ? String(refName(n.ref) || '') : ''; }
// alallapotgep-allapot felirata: "nev : Allapotgep"
function submachineText(n) { const r = refLabel(n); return (n.name || '') + (r ? ' : ' + r : ''); }

export function el(tag, attrs, ...kids) {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
  for (const k of kids) if (k) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
}

// ---------------------------------------------------------------- szovegmeres
let _ctx = null;
export function textW(str, size, weight, style) {
  if (!_ctx) _ctx = document.createElement('canvas').getContext('2d');
  _ctx.font = (style || 'normal') + ' ' + (weight || 'normal') + ' ' + (size || 13) + 'px ' + FONT;
  return _ctx.measureText(str).width;
}
export function wrapText(str, maxW, size, weight) {
  const out = [];
  for (const para of String(str || '').split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && textW(t, size, weight) > maxW) { out.push(cur); cur = w; } else cur = t;
    }
    out.push(cur);
  }
  return out.length ? out : [''];
}
function memberLines(s) { return String(s || '').split('\n').map(x => x.replace(/\s+$/, '')).filter(x => x.trim() !== ''); }

function text(x, y, str, o) {
  o = o || {};
  const t = el('text', {
    x, y, 'text-anchor': o.anchor || 'middle', 'dominant-baseline': 'central', 'font-family': FONT,
    'font-size': o.size || 13, 'font-weight': o.weight || 'normal', 'font-style': o.style || 'normal', fill: o.fill || C.text,
    'text-decoration': o.deco || null
  });
  if (o.halo) { t.setAttribute('paint-order', 'stroke'); t.setAttribute('stroke', C.paper); t.setAttribute('stroke-width', '4'); t.setAttribute('stroke-linejoin', 'round'); }
  t.textContent = str;
  return t;
}

// ---------------------------------------------------------------- elemek merete
export function classMetrics(n) {
  const stereo = n.kind === 'interface' ? '«interface»' : n.kind === 'enum' ? '«enumeration»' : n.kind === 'datatype' ? '«dataType»'
    : (n.stereotype ? '«' + String(n.stereotype).replace(/[«»]/g, '') + '»' : '');
  const attrs = memberLines(n.attrs).map(n.kind === 'enum' ? (l => ({ text: l })) : displayMember);
  const ops = n.kind === 'enum' ? [] : memberLines(n.ops).map(displayMember);
  let mw = Math.max(textW(n.name || '', 14, 'bold'), stereo ? textW(stereo, 11) : 0);
  for (const l of attrs.concat(ops)) mw = Math.max(mw, textW(l.text, 12, 'normal', l.abstract ? 'italic' : 'normal'));
  const w = Math.max(n.kind === 'class' ? 110 : 100, Math.ceil(mw) + 26, n.minW || 0);
  const hh = (stereo ? 15 : 0) + 32;
  const ah = attrs.length ? attrs.length * 16 + 10 : 24;
  let oh = n.kind === 'enum' ? 0 : (ops.length ? ops.length * 16 + 10 : 24);
  let h = hh + ah + oh;
  let ah2 = ah;
  if ((n.minH || 0) > h) { const extra = n.minH - h; if (n.kind === 'enum') ah2 += extra; else oh += extra; h = n.minH; }
  return { stereo, attrs, ops, w, h, hh, ah: ah2, oh };
}

export function layoutNode(n) {
  const def = NODE_KINDS[n.kind];
  let w = n.w, h = n.h;
  switch (n.kind) {
    case 'class': case 'interface': case 'enum': case 'datatype': { const m = classMetrics(n); w = m.w; h = m.h; break; }
    case 'usecase': {
      const lines = wrapText(n.name, 150, 13), ep = memberLines(n.extPoints);
      let mw = Math.max(...lines.map(l => textW(l, 13)));
      if (ep.length) for (const l of ['extension points', ...ep]) mw = Math.max(mw, textW(l, 11) + 16);
      w = Math.max(120, Math.ceil(mw) + (ep.length ? 80 : 54), n.minW || 0);
      h = Math.max(56, lines.length * 17 + 28 + (ep.length ? 30 + ep.length * 14 : 0), n.minH || 0); break;
    }
    case 'actor': w = Math.max(60, Math.ceil(textW(n.name || '', 13)) + 12, n.role ? Math.ceil(textW(actorRole(n), 11)) + 12 : 0); h = n.role ? 104 : 90; break;
    case 'submachine': w = Math.max(130, Math.ceil(textW(submachineText(n), 14, 'bold')) + 44, n.minW || 0); h = Math.max(56, n.minH || 0); break;
    case 'state': {
      const tl = memberLines(n.text);
      let mw = textW(n.name || '', 14, 'bold');
      for (const l of tl) mw = Math.max(mw, textW(l, 12));
      w = Math.max(110, Math.ceil(mw) + 28, n.minW || 0);
      h = Math.max(tl.length ? 36 + tl.length * 15 + 6 : 46, n.minH || 0); break;
    }
    case 'action': case 'object': case 'sendSignal': case 'acceptEvent': case 'dataStore': case 'callBehavior': case 'centralBuffer': case 'activityParameter': {
      const lines = wrapText(nodeLabel(n), 170, 13), st = OBJ_STEREO[n.kind];
      const extra = n.kind === 'action' || n.kind === 'object' || st ? 30 : n.kind === 'callBehavior' ? 56 : 48;
      w = Math.max(100, Math.ceil(Math.max(...lines.map(l => textW(l, 13)), st ? textW(st, 11) : 0)) + extra, n.minW || 0);
      h = Math.max(44, lines.length * 16 + 22 + (st ? 14 : 0), n.minH || 0); break;
    }
    case 'note': case 'constraint': {
      const lines = wrapText(n.kind === 'constraint' ? constraintText(n) : n.text, 220, 12);
      w = Math.max(90, Math.ceil(Math.max(...lines.map(l => textW(l, 12)))) + 28, n.minW || 0);
      h = Math.max(40, lines.length * 16 + 18, n.minH || 0); break;
    }
    case 'lifeline': w = Math.max(90, Math.ceil(textW(n.name || '', 13, 'bold')) + 26, n.minW || 0); h = 36; break;
    default: w = n.w || def.w; h = n.h || def.h;
  }
  n.w = Math.round(w); n.h = Math.round(h);
}

// objektumcsomopontok sztereotipiaja a nev felett
const OBJ_STEREO = { dataStore: '«datastore»', centralBuffer: '«centralBuffer»', activityParameter: '«parameter»' };
// a viselkedeshivas felirata: a sajat neve, vagy (ha nincs) a meghivott aktivitas neve
function nodeLabel(n) { return n.kind === 'callBehavior' && !String(n.name || '').trim() ? refLabel(n) : n.name; }
function actorRole(n) { return n.role === 'primary' ? '«primary»' : n.role === 'secondary' ? '«secondary»' : ''; }

// ---------------------------------------------------------------- geometria
export function center(n) { return { x: n.x + n.w / 2, y: n.y + n.h / 2 }; }
function shapeOf(n) {
  switch (n.kind) {
    case 'usecase': case 'initial': case 'final': case 'flowfinal': case 'shallowHistory': case 'deepHistory': case 'entryPoint': case 'exitPoint': return 'ellipse';
    case 'choice': case 'decision': case 'naryAssoc': return 'diamond';
    default: return 'rect';
  }
}
export function boundaryPoint(n, toward) {
  const c = center(n);
  let dx = toward.x - c.x, dy = toward.y - c.y;
  if (!dx && !dy) dx = 1;
  const a = n.w / 2, b = n.h / 2;
  let t;
  switch (shapeOf(n)) {
    case 'ellipse': t = 1 / Math.sqrt((dx / a) ** 2 + (dy / b) ** 2); break;
    case 'diamond': t = 1 / (Math.abs(dx) / a + Math.abs(dy) / b); break;
    default: t = Math.min(dx ? a / Math.abs(dx) : Infinity, dy ? b / Math.abs(dy) : Infinity);
  }
  return { x: c.x + dx * t, y: c.y + dy * t };
}
// pont egy oldalon, a kozepponttol 'off' pixelre eltolva
function sidePoint(n, side, off) {
  const c = center(n), a = n.w / 2, b = n.h / 2, sh = shapeOf(n);
  if (side === 'r' || side === 'l') {
    const sg = side === 'r' ? 1 : -1;
    const lim = b - 4;
    let dy = Math.max(-lim, Math.min(lim, off));
    if (sh === 'ellipse') { dy = Math.max(-b * 0.8, Math.min(b * 0.8, dy)); return { x: c.x + sg * a * Math.sqrt(1 - (dy / b) ** 2), y: c.y + dy }; }
    if (sh === 'diamond') { dy = Math.max(-b * 0.8, Math.min(b * 0.8, dy)); return { x: c.x + sg * a * (1 - Math.abs(dy) / b), y: c.y + dy }; }
    return { x: c.x + sg * a, y: c.y + dy };
  }
  const sg = side === 'b' ? 1 : -1;
  const lim = a - 4;
  let dx = Math.max(-lim, Math.min(lim, off));
  if (sh === 'ellipse') { dx = Math.max(-a * 0.8, Math.min(a * 0.8, dx)); return { x: c.x + dx, y: c.y + sg * b * Math.sqrt(1 - (dx / a) ** 2) }; }
  if (sh === 'diamond') { dx = Math.max(-a * 0.8, Math.min(a * 0.8, dx)); return { x: c.x + dx, y: c.y + sg * b * (1 - Math.abs(dx) / a) }; }
  return { x: c.x + dx, y: c.y + sg * b };
}

// ---------------------------------------------------------------- utvonalak
export function lifeBottom(diag) {
  let b = 0;
  for (const e of diag.edges) b = Math.max(b, (e.y || 0) + 30);
  for (const n of diag.nodes) if (n.kind === 'fragment') b = Math.max(b, n.y + n.h + 24);
  for (const a of activations(diag)) b = Math.max(b, a.end + 20);
  const made = createdBy(diag);
  for (const n of diag.nodes) if (made.has(n.id)) b = Math.max(b, n.y + n.h + 40);
  const top = Math.max(0, ...diag.nodes.filter(n => n.kind === 'lifeline' && !made.has(n.id)).map(n => n.y + n.h));
  return Math.max(b + 40, top + 260);
}

// a vonal rogzitett vegenek helye az elem szelen
export function anchorPoint(n, at) { return sidePoint(n, at.s, (at.k - 0.5) * (at.s === 'l' || at.s === 'r' ? n.h : n.w)); }

// az elemekre tapadt pinek helye: { p, host, side, k } (k: hely az oldal menten, 0..1)
export function pinSpots(diag) {
  const out = [];
  for (const p of diag.nodes) {
    const t = pinHostOf(diag, p);
    if (!t) continue;
    const c = center(p), h = t.host, v = t.side === 'l' || t.side === 'r';
    out.push({ p, host: h, side: t.side, k: v ? (c.y - h.y) / h.h : (c.x - h.x) / h.w });
  }
  return out;
}
export function placePin({ p, host: h, side, k }) {
  const v = side === 'l' || side === 'r';
  p.x = Math.round((v ? (side === 'l' ? h.x : h.x + h.w) : h.x + h.w * k) - p.w / 2);
  p.y = Math.round((v ? h.y + h.h * k : side === 't' ? h.y : h.y + h.h) - p.h / 2);
}
// a pin melyik oldalara tapad a gazdaelemnek: l | r | t | b, vagy null (nincs elemre teve)
export function pinSideOf(diag, p) { const t = pinHostOf(diag, p); return t && t.side; }
export function pinHostOf(diag, p) {
  if (!PIN_KINDS.has(p.kind)) return null;
  const c = center(p);
  for (const n of diag.nodes) {
    if (!canHost(n, p)) continue;
    const inX = c.x >= n.x - 2 && c.x <= n.x + n.w + 2, inY = c.y >= n.y - 2 && c.y <= n.y + n.h + 2;
    if (inY && Math.abs(c.x - n.x) <= 2) return { host: n, side: 'l' };
    if (inY && Math.abs(c.x - n.x - n.w) <= 2) return { host: n, side: 'r' };
    if (inX && Math.abs(c.y - n.y) <= 2) return { host: n, side: 't' };
    if (inX && Math.abs(c.y - n.y - n.h) <= 2) return { host: n, side: 'b' };
  }
  return null;
}
// letrehozott eletvonal: a fejlece a letrehozo uzenet magassagaban all (baseY: az eredeti helye, ha az uzenet megszunik)
function placeLifelines(diag) {
  const made = createdBy(diag);
  for (const n of diag.nodes) {
    if (n.kind !== 'lifeline') continue;
    const m = made.get(n.id);
    if (m) { if (n.baseY === undefined) n.baseY = n.y; n.y = Math.round((m.y || 0) + (n.actor ? 8 : -n.h / 2)); }
    else if (n.baseY !== undefined) { n.y = n.baseY; delete n.baseY; }
  }
}

export function computeRoutes(diag) {
  const routes = new Map();
  const byId = new Map(diag.nodes.map(n => [n.id, n]));
  if (diag.type === 'sequence') {
    const acts = diag.activations ? activations(diag) : [], made = createdBy(diag);
    // az uzenet a vegrehajtas (doboz) szelehez csatlakozik, doboz nelkul az eletvonalhoz
    const edgeX = (n, y, right) => {
      let d = -1;
      for (const q of acts) if (q.node === n.id && y >= q.start - 0.5 && y <= q.end + 0.5) d = Math.max(d, q.depth);
      return n.x + n.w / 2 + (d < 0 ? 0 : right ? ACT_W / 2 + d * ACT_W / 2 : -ACT_W / 2);
    };
    for (const e of diag.edges) {
      const a = byId.get(e.from), b = byId.get(e.to);
      if (!a || !b) continue;
      if (e.kind === 'noteLink') { routes.set(e.id, straightPts(e, a, b, [])); continue; }
      const cb = b.x + b.w / 2, y = e.y || 100;
      if (a.id === b.id) {
        const x0 = edgeX(a, y, true), x1 = e.kind === 'destroy' ? cb : edgeX(a, y + SELF_H, true), xr = Math.max(x0, x1) + 32;
        routes.set(e.id, { pts: [{ x: x0, y }, { x: xr, y }, { x: xr, y: y + SELF_H }, { x: x1, y: y + SELF_H }] });
        continue;
      }
      const right = cb > a.x + a.w / 2;
      // a letrehozo uzenet a letrejovo objektum fejlecebe fut (szereplonel a palcikaemberig)
      const head = b.actor ? cb + (right ? -16 : 16) : right ? b.x : b.x + b.w;
      const bx = made.get(b.id) === e ? head : e.kind === 'destroy' ? cb : edgeX(b, y, !right);
      routes.set(e.id, { pts: [{ x: edgeX(a, y, right), y }, { x: bx, y }] });
    }
    return routes;
  }
  // parhuzamos elek indexei (azonos elpar)
  const pairs = new Map();
  for (const e of diag.edges) {
    if (e.from === e.to) continue;
    const k = [e.from, e.to].sort().join('|');
    if (!pairs.has(k)) pairs.set(k, []);
    pairs.get(k).push(e);
  }
  const pairIdx = new Map();
  for (const list of pairs.values()) list.forEach((e, i) => pairIdx.set(e.id, { i, m: list.length }));
  // a mar meghuzott elek, amelyek az el valamelyik vegpontjahoz csatlakoznak (ezekkel ne fedje/keresztezze egymast a kerulo ut)
  const siblings = (e) => diag.edges.filter(x => x.id !== e.id && routes.has(x.id) && (x.from === e.from || x.from === e.to || x.to === e.from || x.to === e.to))
    .map(x => ({ pts: routes.get(x.id).pts, pair: (x.from === e.from && x.to === e.to) || (x.from === e.to && x.to === e.from) }));

  const ortho = diag.style === 'ortho';
  // akadalyok: minden elem, ami nem hatter-keret (rendszerhatar, sav, fragmens); az el sajat vegpontjai kimaradnak
  const solid = diag.nodes.filter(n => !(NODE_KINDS[n.kind] && NODE_KINDS[n.kind].back));
  const obstaclesFor = (a, b) => solid.filter(n => n.id !== a.id && n.id !== b.id);
  const manual = new Map(); // edge.id -> kezi torespontokon atmeno ut (null, ha nem rajzolhato: ilyenkor automatikus)
  const plan = new Map();   // edge.id -> {sa, sb}
  const slots = new Map();  // 'nodeId:side' -> [{id,end,key}]
  const addSlot = (nid, side, id, end, key) => { const k = nid + ':' + side; if (!slots.has(k)) slots.set(k, []); slots.get(k).push({ id, end, key }); };

  for (const e of diag.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    if (a.id === b.id) { routes.set(e.id, { pts: selfLoop(a) }); continue; }
    if (!ortho) continue;
    // rogzitett vegek: akciora tapado pinnel a pin kulso oldala (nem az akcion at), egyebkent a kezzel beallitott hely
    const pa = pinHostOf(diag, a), pb = pinHostOf(diag, b);
    const fa = pa ? { s: pa.side, k: 0.5, host: pa.host } : validAnchor(e.srcAt) ? e.srcAt : null;
    const fb = pb ? { s: pb.side, k: 0.5, host: pb.host } : validAnchor(e.tgtAt) ? e.tgtAt : null;
    if (e.owps && e.owps.length) manual.set(e.id, orthoManual(a, b, e.owps, fa, fb));
    if (manual.get(e.id)) continue;
    const s = chooseSides(a, b);
    if (fa) s.sa = fa.s;
    if (fb) s.sb = fb.s;
    s.fixed = !!(fa || fb); s.fa = pa ? null : fa; s.fb = pb ? null : fb;
    plan.set(e.id, s);
    const ca = center(a), cb = center(b);
    const horiz = s.sa === 'l' || s.sa === 'r';
    if (!s.fa) addSlot(a.id, s.sa, e.id, 'a', horiz ? cb.y : cb.x);
    if (!s.fb) addSlot(b.id, s.sb, e.id, 'b', horiz ? ca.y : ca.x);
  }
  const offsets = new Map(); // 'edgeId:a|b' -> offset
  for (const [k, list] of slots) {
    const nid = k.split(':')[0], side = k.split(':')[1];
    const n = byId.get(nid);
    const len = (side === 'l' || side === 'r') ? n.h : n.w;
    list.sort((p, q) => p.key - q.key);
    list.forEach((s, i) => offsets.set(s.id + ':' + s.end, len * ((i + 1) / (list.length + 1) - 0.5)));
  }
  // egy el utja; 'lane': a kerulo ut savja (a parhuzamos elek kulon savban mennek)
  const routeOne = (e, a, b, lane) => {
    if (manual.get(e.id)) return { pts: manual.get(e.id), manual: true };
    const pi = pairIdx.get(e.id) || { i: 0, m: 1 };
    const obs = obstaclesFor(a, b), m = ROUTE_MARGIN + lane * LANE;
    if (ortho && plan.has(e.id)) {
      const s = plan.get(e.id);
      const pa = s.fa ? anchorPoint(a, s.fa) : sidePoint(a, s.sa, offsets.get(e.id + ':a') || 0);
      const pb = s.fb ? anchorPoint(b, s.fb) : sidePoint(b, s.sb, offsets.get(e.id + ':b') || 0);
      const ends = s.fa || s.fb ? p => p : p => tidyEnds(p, a, s.sa, b, s.sb);
      // rogzitett vegnel a ket oldal nem feltetlenul nez egymas fele: ekkor a vonal a ket sajat elemet is megkeruli
      if (s.fixed && !facing(pa, s.sa, pb, s.sb)) {
        const own = [...obs, a, b];
        const alt = bestDetour(STUBS.map(st => () => ends(orthoPath(pa, s.sa, pb, s.sb, own, m, st))), siblings(e)) || orthoPath(pa, s.sa, pb, s.sb, own, 6, 8) || orthoPath(pa, s.sa, pb, s.sb, obs);
        if (alt) return { pts: alt, det: true };
      }
      const shift = (pi.i - (pi.m - 1) / 2) * 14;
      let pts;
      if (s.sa === 'l' || s.sa === 'r') {
        if (Math.abs(pa.y - pb.y) < 7) pts = [pa, { x: pb.x, y: pa.y }];
        else { const xm = (pa.x + pb.x) / 2 + shift; pts = [pa, { x: xm, y: pa.y }, { x: xm, y: pb.y }, pb]; }
      } else {
        if (Math.abs(pa.x - pb.x) < 7) pts = [pa, { x: pa.x, y: pb.y }];
        else { const ym = (pa.y + pb.y) / 2 + shift; pts = [pa, { x: pa.x, y: ym }, { x: pb.x, y: ym }, pb]; }
      }
      if (obs.length && pathHits(pts, obs, 2)) {
        const alt = bestDetour(STUBS.map(st => () => ends(orthoPath(pa, s.sa, pb, s.sb, obs, m, st))), siblings(e)) || orthoPath(pa, s.sa, pb, s.sb, obs);
        if (alt) return { pts: alt, det: true };
      }
      return { pts };
    }
    const plain = straightPts(e, a, b, e.wps || [], pi);
    // az utban levo elemet derekszogu kerulovel kerulik meg (a ferde, sarkon atbukó vonal nehezen olvashato);
    // kezi torespontoknal es ha nincs derekszogu ut, marad a sarkokon at vezetett egyenes
    if (!obs.length || !pathHits(plain.pts, obs, 2)) return plain;
    if (!(e.wps && e.wps.length)) {
      const s = chooseSides(a, b);
      const off = (pi.i - (pi.m - 1) / 2) * 20;
      // a testverelek vegpontjai melle (folott/alatt) is kiprobalja, hogy a kerulok egymasba agyazodjanak, ne keresztezzek egymast
      const offs = [...new Set([off, -off, off + 20, off - 20, (pi.m + 1) / 2 * 20, -(pi.m + 1) / 2 * 20])];
      const cands = [], fa = validAnchor(e.srcAt) && e.srcAt, fb = validAnchor(e.tgtAt) && e.tgtAt;
      if (fa) s.sa = fa.s;
      if (fb) s.sb = fb.s;
      const pa = o => fa ? anchorPoint(a, fa) : sidePoint(a, s.sa, o), pb = o => fb ? anchorPoint(b, fb) : sidePoint(b, s.sb, o);
      const ends = fa || fb ? p => p : p => tidyEnds(p, a, s.sa, b, s.sb);
      for (const st of STUBS) for (const o of offs) cands.push(() => ends(orthoPath(pa(o), s.sa, pb(o), s.sb, obs, m, st)));
      const alt = bestDetour(cands, siblings(e)) || orthoPath(pa(off), s.sa, pb(off), s.sb, obs);
      if (alt) return { pts: alt, det: true };
    }
    return straightPts(e, a, b, e.wps || [], pi, obs);
  };
  for (const e of diag.edges) {
    if (routes.has(e.id)) continue;
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    const pi = pairIdx.get(e.id) || { i: 0, m: 1 };
    routes.set(e.id, routeOne(e, a, b, pi.i));
  }
  // a kerulo utakat meg egyszer kiszamolja, most mar az osszes tobbi el ismereteben (a sorrend ne szamitson)
  for (const e of diag.edges) {
    const r = routes.get(e.id);
    if (!r || !r.det) continue;
    if (!siblings(e).some(q => conflict(r.pts, q.pts, q.pair))) continue;
    routes.delete(e.id);
    routes.set(e.id, routeOne(e, byId.get(e.from), byId.get(e.to), (pairIdx.get(e.id) || { i: 0 }).i));
  }
  // parhuzamos elek: ha a kerulo utjaik keresztezik/fedik egymast, a savok mas kiosztasaval is probalkozik (legfeljebb 4 el)
  const total = (list) => { let c = 0; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) c += conflict(routes.get(list[i].id).pts, routes.get(list[j].id).pts); return c; };
  const perms = (n) => n <= 1 ? [[0]] : perms(n - 1).flatMap(p => Array.from({ length: n }, (_, k) => [...p.slice(0, k), n - 1, ...p.slice(k)]));
  for (const list0 of pairs.values()) {
    const list = list0.filter(e => routes.has(e.id) && byId.get(e.from) && byId.get(e.to));
    if (list.length < 2 || list.length > 4) continue;
    let bestC = total(list);
    if (!bestC) continue;
    let best = list.map(e => routes.get(e.id));
    for (const pm of perms(list.length)) {
      // a sorrend is szamit (a kesobbi el a korabbiakhoz igazodik): a savkiosztas szerinti sorrendben utvonalaz
      const order = list.map((e, k) => [e, pm[k]]).sort((x, y) => x[1] - y[1]);
      for (const [e] of order) routes.delete(e.id);
      for (const [e, lane] of order) routes.set(e.id, routeOne(e, byId.get(e.from), byId.get(e.to), lane));
      const c = total(list);
      if (c < bestC) { bestC = c; best = list.map(e => routes.get(e.id)); if (!c) break; }
    }
    list.forEach((e, k) => routes.set(e.id, best[k]));
  }
  return routes;
}

// derekszogu ut kezi torespontokon at (a felhasznalo altal athuzott szakaszok): az ut mindket elem belsejebol indul, es
// az alakzatok koruljan vagjuk el. Igy a vonal mindig azon az oldalon lep ki, amerre tenylegesen halad, es akkor sem megy
// at a ket elemen, ha egy athuzott szakasz folejuk kerult. Ha nem marad lathato ut, null (automatikus utvonal kell).
// fa, fb: rogzitett vegek ({ s, k, host }), ezeknel az ut a megadott pontbol, a megadott oldalra merolegesen indul.
export function orthoManual(a, b, wps, fa, fb) {
  if (fa || fb) return orthoManualFixed(a, b, wps, fa, fb);
  if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return orthoManualNested(a, b, wps);
  const W = wps.map(p => ({ x: p.x, y: p.y }));
  offEdge(a, W, W[0]); offEdge(b, W, W[W.length - 1]);
  let best = null, bestC = Infinity;
  for (const s of manualEnds(a, W[0])) for (const t of manualEnds(b, W[W.length - 1])) {
    const full = [];
    for (const q of [...s, ...W, ...t.slice().reverse()]) {
      const prev = full[full.length - 1];
      if (prev && Math.abs(prev.x - q.x) > 0.5 && Math.abs(prev.y - q.y) > 0.5) full.push({ x: q.x, y: prev.y });
      full.push(q);
    }
    let pts = cutInside(full, a);
    pts = pts && cutInside(pts.reverse(), b);
    if (!pts) continue;
    pts = simplify(pts.reverse());
    if (pts.length < 2) continue;
    // a visszafordulo (onmagat fedo) ut a legrosszabb, utana a hossz es a toresek szama dont
    const c = polyLen(pts) + 24 * pts.length + 10000 * reversals(pts).length;
    if (c < bestC - 0.01) { bestC = c; best = pts; }
  }
  if (!best) return null;
  for (let r = reversals(best); r.length; r = reversals(best)) { best.splice(r[0], 1); best = simplify(best); }
  return best.length < 2 ? null : best;
}
// kezi ut rogzitett veggel (pin vagy kezzel beallitott hely). Ha csak az elemeken at vezetne, null: automatikus ut kell.
function orthoManualFixed(a, b, wps, fa, fb) {
  const own = [a, b, fa && fa.host, fb && fb.host].filter(Boolean);
  const over = own.some((p, i) => own.some((q, j) => j > i && !(PIN_KINDS.has(p.kind) || PIN_KINDS.has(q.kind)) && p !== q && p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h));
  const avoid = over ? [] : own;
  const W = wps.map(p => ({ x: p.x, y: p.y }));
  if (!fa) offEdge(a, W, W[0]);
  if (!fb) offEdge(b, W, W[W.length - 1]);
  let best = null, bestC = Infinity;
  for (const s of fa ? fixedEnds(a, fa, W[0]) : manualEnds(a, W[0])) for (const t of fb ? fixedEnds(b, fb, W[W.length - 1]) : manualEnds(b, W[W.length - 1])) {
    let pts = [];
    for (const q of [...s, ...W, ...t.slice().reverse()]) {
      const prev = pts[pts.length - 1];
      if (prev && Math.abs(prev.x - q.x) > 0.5 && Math.abs(prev.y - q.y) > 0.5) pts.push({ x: q.x, y: prev.y });
      pts.push(q);
    }
    if (!fa) pts = cutInside(pts, a);
    if (pts && !fb) { pts = cutInside(pts.reverse(), b); if (pts) pts.reverse(); }
    if (!pts) continue;
    pts = simplify(pts);
    if (pts.length < 2 || pathHits(pts, avoid, 0)) continue;
    const c = polyLen(pts) + 24 * pts.length + 10000 * reversals(pts).length;
    if (c < bestC - 0.01) { bestC = c; best = pts; }
  }
  return best && !reversals(best).length ? best : null;
}
// a rogzitett vegtol a 'q' torespontig vezeto lehetseges kezdesek: egyenesen, egy sarokkal, vagy az elemet megkerulve
function fixedEnds(n, at, q) {
  const P = anchorPoint(n, at), hz = at.s === 'l' || at.s === 'r', sg = at.s === 'r' || at.s === 'b' ? 1 : -1, h = at.host || n;
  const fwd = sg * (hz ? q.x - P.x : q.y - P.y), across = Math.abs(hz ? q.y - P.y : q.x - P.x), out = [];
  const mk = (along, acr) => hz ? { x: along, y: acr } : { x: acr, y: along };
  const s = (hz ? P.x : P.y) + sg * 18, p0 = hz ? P.y : P.x, q0 = hz ? q.y : q.x, q1 = hz ? q.x : q.y;
  if (fwd > 0 && across < 0.5) out.push([P]);
  if (fwd >= 8) out.push([P, mk(q1, p0)]);
  out.push([P, mk(s, p0), mk(s, q0)]);
  for (const v of hz ? [h.y - ROUTE_MARGIN, h.y + h.h + ROUTE_MARGIN] : [h.x - ROUTE_MARGIN, h.x + h.w + ROUTE_MARGIN]) out.push([P, mk(s, p0), mk(s, v), mk(q1, v)]);
  return out;
}
// a ket oldal egymas fele nez, es van koztuk hely
function facing(pa, sa, pb, sb) {
  return sa === 'r' && sb === 'l' ? pb.x - pa.x > 16 : sa === 'l' && sb === 'r' ? pa.x - pb.x > 16 : sa === 'b' && sb === 't' ? pb.y - pa.y > 16 : sa === 't' && sb === 'b' ? pa.y - pb.y > 16 : false;
}
// az alakzaton belul 1-nel kisebb, a koruljan 1
function gauge(n, p) {
  const c = center(n), u = Math.abs(p.x - c.x) / (n.w / 2), v = Math.abs(p.y - c.y) / (n.h / 2), sh = shapeOf(n);
  return sh === 'ellipse' ? Math.hypot(u, v) : sh === 'diamond' ? u + v : Math.max(u, v);
}
const IN = 1 - 1e-6;
// az elem belsejebol a 'q' torespontig vezeto lehetseges kezdesek
function manualEnds(n, q) {
  if (gauge(n, q) < IN) return [[]];
  const c = center(n);
  const inX = q.x > n.x + 3 && q.x < n.x + n.w - 3, inY = q.y > n.y + 3 && q.y < n.y + n.h - 3;
  if (inX && inY) return [[{ x: q.x, y: c.y }], [{ x: c.x, y: q.y }]];
  if (inY) return [[{ x: c.x, y: q.y }]];
  if (inX) return [[{ x: q.x, y: c.y }]];
  return [[c, { x: q.x, y: c.y }], [c, { x: c.x, y: q.y }]];
}
// az ut elejebol elhagyja az elem alatti reszt: az utolso kilepesi ponttol indul (null, ha a vege is az elemben van)
function cutInside(pts, n) {
  if (gauge(n, pts[pts.length - 1]) < IN) return null;
  for (let i = pts.length - 1; i > 0; i--) {
    const p = pts[i - 1], q = pts[i], at = t => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    // a gauge a szakasz menten konvex: eloszor a legmelyebb pont, onnan felezessel a kilepes
    let lo = 0, hi = 1;
    for (let k = 0; k < 60; k++) { const u = lo + (hi - lo) / 3, v = hi - (hi - lo) / 3; if (gauge(n, at(u)) <= gauge(n, at(v))) hi = v; else lo = u; }
    let t0 = gauge(n, p) < IN ? 0 : (lo + hi) / 2, t1 = 1;
    if (gauge(n, at(t0)) >= IN) continue;
    for (let k = 0; k < 40; k++) { const m = (t0 + t1) / 2; if (gauge(n, at(m)) < 1) t0 = m; else t1 = m; }
    return [at(t1), ...pts.slice(i)];
  }
  return pts;
}
// a torespont ne essen az elem szelere: a vonal a kerettel egybeolvadna; az egesz szakasz beljebb kerul
function offEdge(n, W, q) {
  for (const [k, l, len, other] of [['x', 'w', n.w, 'y'], ['y', 'h', n.h, 'x']]) {
    const o = other === 'y' ? n.h : n.w;
    if (len < 30 || q[other] < n[other] || q[other] > n[other] + o) continue;
    const v = q[k], to = Math.abs(v - n[k]) <= 4 ? n[k] + 6 : Math.abs(v - n[k] - n[l]) <= 4 ? n[k] + n[l] - 6 : null;
    if (to === null) continue;
    const at = W.indexOf(q), step = at === 0 ? 1 : -1;
    for (let i = at; i >= 0 && i < W.length && W[i][k] === v; i += step) W[i][k] = to;
  }
}
// azok a pontok, ahol az ut sajat magan fordul vissza
function reversals(pts) {
  const out = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, r] = [pts[i - 1], pts[i], pts[i + 1]];
    const ux = q.x - p.x, uy = q.y - p.y, vx = r.x - q.x, vy = r.y - q.y;
    if (Math.abs(ux * vy - uy * vx) < 0.5 && ux * vx + uy * vy < 0) out.push(i);
  }
  return out;
}
// egymasba logo elemek (pl. osszetett allapot es a sajat alallapota): a vagas nem ertelmezheto, a vonal a keretekhez igazodik
function orthoManualNested(a, b, wps) {
  const W = wps.map(p => ({ x: p.x, y: p.y }));
  const attach = (n, q) => {
    const inX = q.x > n.x + 3 && q.x < n.x + n.w - 3, inY = q.y > n.y + 3 && q.y < n.y + n.h - 3;
    const right = q.x >= n.x + n.w, left = q.x <= n.x, below = q.y >= n.y + n.h, above = q.y <= n.y;
    if (inY && (right || left)) return [{ x: right ? n.x + n.w : n.x, y: q.y }];
    if (inX && (below || above)) return [{ x: q.x, y: below ? n.y + n.h : n.y }];
    const c = center(n);
    if (right || left) return [{ x: right ? n.x + n.w : n.x, y: c.y }, { x: q.x, y: c.y }];
    if (below || above) return [{ x: c.x, y: below ? n.y + n.h : n.y }, { x: c.x, y: q.y }];
    return [boundaryPoint(n, q)];
  };
  const out = attach(a, W[0]);
  for (let i = 0; i < W.length; i++) {
    const prev = out[out.length - 1], q = W[i];
    if (Math.abs(prev.x - q.x) > 0.5 && Math.abs(prev.y - q.y) > 0.5) out.push({ x: q.x, y: prev.y });
    out.push(q);
  }
  out.push(...attach(b, W[W.length - 1]).reverse());
  return simplify(out);
}

function chooseSides(a, b) {
  const gx = b.x - (a.x + a.w), gx2 = a.x - (b.x + b.w), gy = b.y - (a.y + a.h), gy2 = a.y - (b.y + b.h);
  const hg = Math.max(gx, gx2), vg = Math.max(gy, gy2);
  if (hg <= 0 && vg <= 0) {
    const ca = center(a), cb = center(b);
    if (Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)) return cb.x >= ca.x ? { sa: 'r', sb: 'l' } : { sa: 'l', sb: 'r' };
    return cb.y >= ca.y ? { sa: 'b', sb: 't' } : { sa: 't', sb: 'b' };
  }
  if (hg >= vg) return gx > 0 ? { sa: 'r', sb: 'l' } : { sa: 'l', sb: 'r' };
  return gy > 0 ? { sa: 'b', sb: 't' } : { sa: 't', sb: 'b' };
}
function selfLoop(n) {
  const r = n.x + n.w, t = n.y;
  return [{ x: r, y: t + n.h * 0.28 }, { x: r + 32, y: t + n.h * 0.28 }, { x: r + 32, y: t + n.h * 0.72 }, { x: r, y: t + n.h * 0.72 }];
}
function straightPts(e, a, b, wps, pi, obs) {
  let mids = (wps || []).map(p => ({ x: p.x, y: p.y }));
  const fa = validAnchor(e.srcAt) ? anchorPoint(a, e.srcAt) : null, fb = validAnchor(e.tgtAt) ? anchorPoint(b, e.tgtAt) : null;
  const ca = fa || center(a), cb = fb || center(b);
  if (!mids.length && pi && pi.m > 1) {
    const [lo, hi] = a.id < b.id ? [ca, cb] : [cb, ca];
    const dx = hi.x - lo.x, dy = hi.y - lo.y, len = Math.hypot(dx, dy) || 1;
    const k = (pi.i - (pi.m - 1) / 2) * 46;
    mids = [{ x: (ca.x + cb.x) / 2 - dy / len * k, y: (ca.y + cb.y) / 2 + dx / len * k }];
  }
  // a szakaszok (kozeppont -> torespontok -> kozeppont) kozul az utkozoket az akadalyok sarkain at vezetjuk
  if (obs && obs.length) {
    const chain = [ca].concat(mids, [cb]);
    const out = [];
    for (let i = 1; i < chain.length; i++) {
      const det = straightDetour(chain[i - 1], chain[i], obs);
      if (det && det.length) out.push(...det);
      if (i < chain.length - 1) out.push(chain[i]);
    }
    mids = out;
  }
  const first = fa || boundaryPoint(a, mids.length ? mids[0] : cb);
  const last = fb || boundaryPoint(b, mids.length ? mids[mids.length - 1] : ca);
  return { pts: [first].concat(mids, [last]) };
}

// ---------------------------------------------------------------- elek rajzolasa
export { PIN_HOSTS };
const DASHED = new Set(['realization', 'dependency', 'include', 'extend', 'reply', 'create', 'destroy', 'noteLink']);
const HOP = 5, ACT_W = 10;

function unit(p, q) { const dx = p.x - q.x, dy = p.y - q.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; }
function addv(p, d, k) { return { x: p.x + d.x * k, y: p.y + d.y * k }; }
function pt(p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }

function endMarker(kind, p, q, sw, col = C.stroke) {
  const d = unit(p, q), perp = { x: -d.y, y: d.x };
  const g = [];
  const stroke = { stroke: col, 'stroke-width': sw, 'stroke-linejoin': 'miter' };
  if (kind === 'triangle') {
    const base = addv(p, d, -15);
    g.push(el('polygon', Object.assign({ points: [pt(p), pt(addv(base, perp, 8)), pt(addv(base, perp, -8))].join(' '), fill: C.fill }, stroke)));
  } else if (kind === 'diamondEmpty' || kind === 'diamondFull') {
    const m = addv(p, d, -10), base = addv(p, d, -20);
    g.push(el('polygon', Object.assign({ points: [pt(p), pt(addv(m, perp, 7)), pt(base), pt(addv(m, perp, -7))].join(' '), fill: kind === 'diamondFull' ? C.stroke : C.fill }, stroke)));
  } else if (kind === 'open') {
    const base = addv(p, d, -12);
    g.push(el('polyline', Object.assign({ points: [pt(addv(base, perp, 6)), pt(p), pt(addv(base, perp, -6))].join(' '), fill: 'none' }, stroke)));
  } else if (kind === 'solid') {
    const base = addv(p, d, -13);
    g.push(el('polygon', { points: [pt(p), pt(addv(base, perp, 5.5)), pt(addv(base, perp, -5.5))].join(' '), fill: col, stroke: col, 'stroke-width': 1 }));
  }
  return g;
}

const AGG_MARK = { shared: 'diamondEmpty', composite: 'diamondFull' };
function endStyles(e) {
  if (ASSOC_KINDS.has(e.kind)) {
    // mindket veg kulon: rombusz (aggregacio / kompozicio) vagy nyil (navigalhato)
    const sa = aggOf(e, 'src'), ta = aggOf(e, 'tgt');
    return { start: AGG_MARK[sa] || (e.srcNav ? 'open' : null), end: AGG_MARK[ta] || (e.navigable ? 'open' : null) };
  }
  switch (e.kind) {
    case 'generalization': case 'realization': return { start: null, end: 'triangle' };
    case 'aggregation': return { start: 'diamondEmpty', end: e.navigable ? 'open' : null };
    case 'composition': return { start: 'diamondFull', end: e.navigable ? 'open' : null };
    case 'dependency': case 'include': case 'extend': case 'async': case 'reply': case 'create': case 'destroy': case 'exceptionHandler': return { start: null, end: 'open' };
    case 'sync': case 'transition': case 'flow': case 'objectFlow': return { start: null, end: 'solid' };
    case 'association': return { start: null, end: e.navigable ? 'open' : null };
    default: return { start: null, end: null };
  }
}

export function pointsAttr(pts) { return pts.map(pt).join(' '); }

function polyLen(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return l; }
export function labelAnchor(pts) {
  let best = 0, bl = -1;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (l > bl) { bl = l; best = i; }
  }
  const p = pts[best - 1], q = pts[best];
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, horizontal: Math.abs(q.x - p.x) >= Math.abs(q.y - p.y) };
}

// a vonal hosszanak felezopontja (a kezzel elmozgatott felirat ehhez kepest marad a helyen)
function midPoint(pts) {
  let d = polyLen(pts) / 2;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (d <= l && l > 0) return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * d / l, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * d / l };
    d -= l;
  }
  return { x: pts[0].x, y: pts[0].y };
}
function nearestOn(pts, c) {
  let best = pts[0], bd = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy) / l2)) : 0, r = { x: p.x + dx * t, y: p.y + dy * t }, d = Math.hypot(r.x - c.x, r.y - c.y);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

function edgeLabelText(e) {
  if (e.kind === 'include') return '«include»' + (e.label ? ' ' + e.label : '');
  if (e.kind === 'extend') return '«extend»' + (e.extPoint ? ' (' + e.extPoint + ')' : '') + (e.label ? ' ' + e.label : '');
  if (e.kind === 'create') return '«create»' + (e.label ? ' ' + e.label : '');
  if (e.kind === 'destroy') return '«destroy»' + (e.label ? ' ' + e.label : '');
  if ((e.kind === 'flow' || e.kind === 'objectFlow') && String(e.weight || '').trim()) return ((e.label || '') + ' {weight=' + String(e.weight).trim() + '}').trim();
  return e.label || '';
}

// keresztezodesek: az egyik vonal kis ivvel atugorja a masikat (vizszintes a fuggoleges folott, kulonben a kesobb rajzolt)
function segCross(p, q, r, s) {
  const d1x = q.x - p.x, d1y = q.y - p.y, d2x = s.x - r.x, d2y = s.y - r.y, den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((r.x - p.x) * d2y - (r.y - p.y) * d2x) / den, u = ((r.x - p.x) * d1y - (r.y - p.y) * d1x) / den;
  if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return null;
  return { x: p.x + d1x * t, y: p.y + d1y * t };
}
export function computeHops(diag, routes) {
  const out = new Map();
  if (diag.type === 'sequence' || diag.hops === false) return out;
  const list = diag.edges.filter(e => routes.has(e.id)).map(e => ({ id: e.id, pts: routes.get(e.id).pts }));
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) >= HOP * 2;
  const flat = (a, b) => Math.abs(a.y - b.y) < 0.5, upright = (a, b) => Math.abs(a.x - b.x) < 0.5;
  for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const P = list[a].pts, Q = list[b].pts;
    for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) {
      const x = segCross(P[i - 1], P[i], Q[j - 1], Q[j]);
      if (!x || !far(x, P[i - 1]) || !far(x, P[i]) || !far(x, Q[j - 1]) || !far(x, Q[j])) continue;
      const onA = flat(P[i - 1], P[i]) && upright(Q[j - 1], Q[j]);
      const id = onA ? list[a].id : list[b].id, seg = onA ? i : j;
      if (!out.has(id)) out.set(id, new Map());
      const m = out.get(id);
      if (!m.has(seg)) m.set(seg, []);
      m.get(seg).push(x);
    }
  }
  return out;
}
function hopPath(pts, hops) {
  let d = 'M' + pt(pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], u = unit(q, p);
    const xs = (hops.get(i) || []).map(c => ({ c, t: (c.x - p.x) * u.x + (c.y - p.y) * u.y })).sort((a, b) => a.t - b.t);
    let last = -Infinity;
    for (const { c, t } of xs) {
      if (t - last < HOP * 2 + 2) continue;
      const sweep = Math.abs(u.x) >= Math.abs(u.y) ? (u.x > 0 ? 1 : 0) : (u.y > 0 ? 0 : 1);
      d += ' L' + pt(addv(c, u, -HOP)) + ' A' + HOP + ',' + HOP + ' 0 0 ' + sweep + ' ' + pt(addv(c, u, HOP));
      last = t;
    }
    d += ' L' + pt(q);
  }
  return d;
}

function drawEdge(e, route, labels, isSeq, hops) {
  const pts = route.pts;
  const g = el('g', { 'data-id': e.id, 'data-type': 'edge' });
  const dash = DASHED.has(e.kind) ? '6 4' : null;
  // az objektumfolyam sajat szinnel valik el a vezerlesi folyamtol
  const col = e.kind === 'objectFlow' ? C.obj : C.stroke;
  g.appendChild(el('polyline', { points: pointsAttr(pts), fill: 'none', stroke: 'transparent', 'stroke-width': 12, 'pointer-events': 'stroke' }));
  if (hops && hops.size) g.appendChild(el('path', { d: hopPath(pts, hops), fill: 'none', stroke: col, 'stroke-width': 1.4, 'stroke-dasharray': dash, 'stroke-linejoin': 'round', 'data-hops': '1' }));
  else g.appendChild(el('polyline', { points: pointsAttr(pts), fill: 'none', stroke: col, 'stroke-width': 1.4, 'stroke-dasharray': dash, 'stroke-linejoin': 'round' }));
  const st = endStyles(e);
  if (st.end) for (const m of endMarker(st.end, pts[pts.length - 1], pts[pts.length - 2], 1.4, col)) g.appendChild(m);
  if (st.start) for (const m of endMarker(st.start, pts[0], pts[1], 1.4, col)) g.appendChild(m);
  if ((e.interrupting || e.kind === 'exceptionHandler') && pts.length > 1) {
    // megszakito el: villam (cikcakk) a vonal kozepen
    const a = labelAnchor(pts), i = pts.findIndex((p, k) => k && Math.abs((p.x + pts[k - 1].x) / 2 - a.x) < 0.01 && Math.abs((p.y + pts[k - 1].y) / 2 - a.y) < 0.01);
    const d = unit(pts[Math.max(1, i)], pts[Math.max(1, i) - 1]), pp = { x: -d.y, y: d.x }, m = { x: a.x, y: a.y };
    const z = [addv(m, d, -14), addv(addv(m, d, -3), pp, 8), addv(addv(m, d, 3), pp, -8), addv(m, d, 14)];
    g.appendChild(el('polyline', { points: pointsAttr([addv(m, d, -15), addv(m, d, 15)]), fill: 'none', stroke: C.paper, 'stroke-width': 4 }));
    g.appendChild(el('polyline', { points: pointsAttr(z), fill: 'none', stroke: C.stroke, 'stroke-width': 1.6, 'stroke-linejoin': 'miter' }));
  }
  // felirat: az automatikus helyen, vagy a kezzel beallitott helyen (ekkor szaggatott vonal koti a sajat nyilahoz)
  route.labels = {};
  const putLabel = (key, x, y, str, o, ref, near) => {
    const w = textW(str, 12), off = e.labels && e.labels[key], hh = 16;
    let c = { x: o.anchor === 'start' ? x + w / 2 : o.anchor === 'end' ? x - w / 2 : x, y };
    const box = el('g', { 'data-id': e.id, 'data-type': 'edge', 'data-label': key, 'pointer-events': 'all', style: 'cursor:move' });
    if (off) {
      c = { x: ref.x + off.dx, y: ref.y + off.dy };
      const q = nearestOn(near, c), b = { x: Math.max(c.x - w / 2 - 3, Math.min(c.x + w / 2 + 3, q.x)), y: Math.max(c.y - hh / 2, Math.min(c.y + hh / 2, q.y)) };
      if (Math.hypot(q.x - b.x, q.y - b.y) > 8) labels.push(el('line', { x1: b.x, y1: b.y, x2: q.x, y2: q.y, stroke: C.muted, 'stroke-width': 1.1, 'stroke-dasharray': '4 3', 'data-leader': key }));
    }
    route.labels[key] = { x: c.x, y: c.y, w, h: hh, ref, moved: !!off };
    box.append(el('rect', { x: c.x - w / 2 - 3, y: c.y - hh / 2, width: w + 6, height: hh, fill: 'transparent' }), off ? text(c.x, c.y, str, Object.assign({}, o, { anchor: 'middle' })) : text(x, y, str, o));
    labels.push(box);
  };
  const txt = edgeLabelText(e);
  if (txt) {
    const a = labelAnchor(pts);
    let lx = a.x, ly = a.y, anchor = 'middle';
    const zig = e.interrupting || e.kind === 'exceptionHandler';
    // a rovid vizszintes szakasznal szelesebb felirat eltakarna a fuggoleges reszeket (es a nyilhegyet): a vonal melle kerul
    const seg = a.horizontal ? pts.findIndex((p, k) => k && Math.abs((p.x + pts[k - 1].x) / 2 - a.x) < 0.01 && Math.abs((p.y + pts[k - 1].y) / 2 - a.y) < 0.01) : -1;
    if (seg > 0 && !isSeq && pts.length > 2 && textW(txt, 12) > Math.abs(pts[seg].x - pts[seg - 1].x)) { lx = Math.max(pts[seg].x, pts[seg - 1].x) + 10; anchor = 'start'; }
    else if (a.horizontal) ly -= zig ? 19 : 11; else { lx += zig ? 15 : 8; anchor = 'start'; }
    if (isSeq && pts.length === 4) { lx = pts[1].x + 6; ly = (pts[0].y + pts[3].y) / 2; anchor = 'start'; }
    putLabel('label', lx, ly, txt, { size: 12, anchor, halo: true }, midPoint(pts), pts);
  }
  const p0 = pts[0], p1 = pts[1], pn = pts[pts.length - 1], pm = pts[pts.length - 2];
  const endLabel = (p, q, mult, role, atStart) => {
    if (!mult && !role) return;
    const d = unit(q, p), perp = { x: -d.y, y: d.x };
    const vertical = Math.abs(d.y) > Math.abs(d.x);
    const place = (key, k, along, str, o) => {
      const t = addv(addv(p, d, along), perp, vertical ? 7 * k : 11 * k);
      const anchor = vertical ? (k * perp.x > 0 ? 'start' : 'end') : 'middle';
      putLabel(key, t.x, t.y, str, Object.assign({ size: 12, halo: true, anchor }, o), { x: p.x, y: p.y }, [p, q]);
    };
    if (mult) place(atStart ? 'sm' : 'tm', 1, 16, mult);
    if (role) place(atStart ? 'sr' : 'tr', -1, 22, role, { fill: C.muted });
  };
  endLabel(p0, p1, e.srcMult, e.srcRole, true);
  endLabel(pn, pm, e.tgtMult, e.tgtRole, false);
  return g;
}

// ---------------------------------------------------------------- elemek rajzolasa
function rectNode(n, o) {
  return el('rect', Object.assign({ x: n.x, y: n.y, width: n.w, height: n.h, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }, o || {}));
}

function drawNode(n, diag, ctx) {
  const g = el('g', { 'data-id': n.id, 'data-type': 'node' });
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  switch (n.kind) {
    case 'class': case 'interface': case 'enum': case 'datatype': {
      const m = classMetrics(n);
      g.appendChild(rectNode(n));
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: m.hh, fill: C.hdr, stroke: C.stroke, 'stroke-width': 1.4 }));
      let ty = n.y + 16;
      if (m.stereo) { g.appendChild(text(cx, ty, m.stereo, { size: 11, fill: C.muted })); ty += 15; }
      g.appendChild(text(cx, ty + 1, n.name, { size: 14, weight: 'bold', style: (n.abstract && n.kind === 'class') ? 'italic' : 'normal' }));
      let y = n.y + m.hh;
      const member = (l, yy) => text(n.x + 8, yy, l.text, { anchor: 'start', size: 12, deco: l.static ? 'underline' : null, style: l.abstract ? 'italic' : 'normal' });
      m.attrs.forEach((l, i) => g.appendChild(member(l, y + 13 + i * 16)));
      y += m.ah;
      if (n.kind !== 'enum') {
        g.appendChild(el('line', { x1: n.x, y1: y, x2: n.x + n.w, y2: y, stroke: C.stroke, 'stroke-width': 1.4 }));
        m.ops.forEach((l, i) => g.appendChild(member(l, y + 13 + i * 16)));
      }
      break;
    }
    case 'usecase': {
      g.appendChild(el('ellipse', { cx, cy, rx: n.w / 2, ry: n.h / 2, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      const lines = wrapText(n.name, 150, 13), ep = memberLines(n.extPoints);
      if (!ep.length) { lines.forEach((l, i) => g.appendChild(text(cx, cy + (i - (lines.length - 1) / 2) * 17, l))); break; }
      // kiterjesztesi pontok: a nev alatt vonal, alatta a pontok listaja
      const total = lines.length * 17 + 8 + 16 + ep.length * 14, top = cy - total / 2;
      lines.forEach((l, i) => g.appendChild(text(cx, top + 8 + i * 17, l)));
      const sy = top + lines.length * 17 + 4, rx = n.w / 2, ry = n.h / 2, hx = rx * Math.sqrt(Math.max(0, 1 - ((sy - cy) / ry) ** 2));
      g.appendChild(el('line', { x1: cx - hx, y1: sy, x2: cx + hx, y2: sy, stroke: C.stroke, 'stroke-width': 1.2 }));
      g.appendChild(text(cx, sy + 10, 'extension points', { size: 11, fill: C.muted, style: 'italic' }));
      ep.forEach((l, i) => g.appendChild(text(cx, sy + 25 + i * 14, l, { size: 11 })));
      break;
    }
    case 'actor': {
      const s = { stroke: C.stroke, 'stroke-width': 1.6, fill: 'none', 'stroke-linecap': 'round' };
      const top = n.y + 2;
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: 'transparent' }));
      g.appendChild(el('circle', Object.assign({}, s, { cx, cy: top + 9, r: 9, fill: C.fill })));
      g.appendChild(el('line', Object.assign({ x1: cx, y1: top + 18, x2: cx, y2: top + 46 }, s)));
      g.appendChild(el('line', Object.assign({ x1: cx - 16, y1: top + 29, x2: cx + 16, y2: top + 29 }, s)));
      g.appendChild(el('line', Object.assign({ x1: cx, y1: top + 46, x2: cx - 14, y2: top + 64 }, s)));
      g.appendChild(el('line', Object.assign({ x1: cx, y1: top + 46, x2: cx + 14, y2: top + 64 }, s)));
      g.appendChild(text(cx, n.y + n.h - 9, n.name));
      if (n.role) g.appendChild(text(cx, n.y + n.h - 24, actorRole(n), { size: 11, fill: C.muted }));
      break;
    }
    case 'submachine': {
      // alallapotgep-allapot: allapot "nev : Allapotgep" felirattal, a jobb also sarokban a ket osszekotott ovalis jel
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 14, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      g.appendChild(text(cx - 6, cy - 3, submachineText(n), { size: 14, weight: 'bold' }));
      const gx = n.x + n.w - 30, gy = n.y + n.h - 12;
      g.appendChild(el('rect', { x: gx, y: gy - 3.5, width: 8, height: 7, rx: 3.5, fill: 'none', stroke: C.stroke, 'stroke-width': 1.2 }));
      g.appendChild(el('rect', { x: gx + 14, y: gy - 3.5, width: 8, height: 7, rx: 3.5, fill: 'none', stroke: C.stroke, 'stroke-width': 1.2 }));
      g.appendChild(el('line', { x1: gx + 8, y1: gy, x2: gx + 14, y2: gy, stroke: C.stroke, 'stroke-width': 1.2 }));
      break;
    }
    case 'expansionRegion': {
      // kiterjesztesi regio: szaggatott, lekerekitett keret, a bal felso sarokban a modja
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 14, fill: 'none', stroke: C.stroke, 'stroke-width': 1.3, 'stroke-dasharray': '7 5', 'pointer-events': 'stroke' }));
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 14, fill: 'none', stroke: 'transparent', 'stroke-width': 8, 'pointer-events': 'stroke' }));
      g.appendChild(text(n.x + 12, n.y + 13, '«' + (n.mode || 'iterative') + '»', { anchor: 'start', size: 12, fill: C.muted }));
      if (n.name) g.appendChild(text(n.x + 12, n.y + 29, n.name, { anchor: 'start', size: 12 }));
      break;
    }
    case 'expansionNode': {
      // kiterjesztesi csomopont: negy rekeszre osztott kis teglalap a regio keretén
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.3 }));
      for (let k = 1; k < 4; k++) g.appendChild(el('line', { x1: n.x + n.w * k / 4, y1: n.y, x2: n.x + n.w * k / 4, y2: n.y + n.h, stroke: C.stroke, 'stroke-width': 1 }));
      if (n.name) g.appendChild(text(cx, n.y - 9, n.name, { size: 11, halo: true }));
      break;
    }
    case 'composite': {
      // osszetett allapot: lekerekitett keret, fejlec a nevvel (es a belso tevekenysegekkel), alatta az alallapotok
      const tl = memberLines(n.text), hh = compositeHeader(n);
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 16, fill: 'none', stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'stroke' }));
      g.appendChild(el('path', { d: `M${n.x},${n.y + hh} V${n.y + 16} Q${n.x},${n.y} ${n.x + 16},${n.y} H${n.x + n.w - 16} Q${n.x + n.w},${n.y} ${n.x + n.w},${n.y + 16} V${n.y + hh} Z`, fill: C.sub, stroke: 'none' }));
      g.appendChild(el('line', { x1: n.x, y1: n.y + hh, x2: n.x + n.w, y2: n.y + hh, stroke: C.stroke, 'stroke-width': 1.2, 'stroke-dasharray': '6 4' }));
      g.appendChild(text(cx, n.y + 16, n.name, { size: 14, weight: 'bold' }));
      tl.forEach((l, i) => g.appendChild(text(n.x + 12, n.y + 34 + i * 15, l, { anchor: 'start', size: 12 })));
      // parhuzamos regiok: szaggatott elvalaszto, a regio neve a bal felso sarkaban
      const regs = fragmentParts(n);
      if (regs.length && n.guard) g.appendChild(text(n.x + 10, n.y + hh + 11, n.guard, { anchor: 'start', size: 11, fill: C.muted }));
      for (const q of regs) {
        const y = n.y + q.dy;
        g.appendChild(el('line', { x1: n.x, y1: y, x2: n.x + n.w, y2: y, stroke: C.stroke, 'stroke-width': 1.2, 'stroke-dasharray': '7 5' }));
        g.appendChild(el('line', { x1: n.x, y1: y, x2: n.x + n.w, y2: y, stroke: 'transparent', 'stroke-width': 8 }));
        if (q.guard) g.appendChild(text(n.x + 10, y + 11, q.guard, { anchor: 'start', size: 11, fill: C.muted }));
      }
      break;
    }
    case 'package': {
      // csomag: ful a nevvel a bal felso sarokban, alatta a keret (a benne levo elemek vele mozognak)
      const tw = Math.min(n.w, Math.max(70, Math.ceil(textW(n.name || '', 13, 'bold')) + 22)), th = 24;
      g.appendChild(el('rect', { x: n.x, y: n.y + th, width: n.w, height: Math.max(0, n.h - th), fill: 'none', stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'stroke' }));
      g.appendChild(el('rect', { x: n.x, y: n.y, width: tw, height: th, fill: C.hdr, stroke: C.stroke, 'stroke-width': 1.4 }));
      g.appendChild(text(n.x + tw / 2, n.y + th / 2, n.name, { weight: 'bold' }));
      break;
    }
    case 'interruptRegion': {
      // megszakithato regio: szaggatott, lekerekitett keret, a neve a bal felso sarokban
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 14, fill: 'none', stroke: C.stroke, 'stroke-width': 1.3, 'stroke-dasharray': '7 5', 'pointer-events': 'stroke' }));
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 14, fill: 'none', stroke: 'transparent', 'stroke-width': 8, 'pointer-events': 'stroke' }));
      if (n.name) g.appendChild(text(n.x + 12, n.y + 13, n.name, { anchor: 'start', size: 12, fill: C.muted }));
      break;
    }
    case 'system': case 'swimlane': case 'fragment': {
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: 'none', stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'stroke', 'stroke-dasharray': n.kind === 'swimlane' ? null : null }));
      if (n.kind === 'fragment') {
        const lab = n.operator || 'alt', w = textW(lab, 12, 'bold') + 22;
        g.appendChild(el('polygon', { points: [pt({ x: n.x, y: n.y }), pt({ x: n.x + w, y: n.y }), pt({ x: n.x + w, y: n.y + 10 }), pt({ x: n.x + w - 8, y: n.y + 20 }), pt({ x: n.x, y: n.y + 20 })].join(' '), fill: C.hdr, stroke: C.stroke, 'stroke-width': 1.2 }));
        g.appendChild(text(n.x + 10, n.y + 10, lab, { anchor: 'start', size: 12, weight: 'bold' }));
        if (n.guard) g.appendChild(text(n.x + w + 8, n.y + 10, '[' + unbracket(n.guard) + ']', { anchor: 'start', size: 12 }));
        g.appendChild(el('rect', { x: n.x, y: n.y, width: w, height: 20, fill: 'transparent' }));
        // tovabbi operandusok: szaggatott elvalaszto vonal, alatta az orfeltetel
        for (const q of fragmentParts(n)) {
          const y = n.y + q.dy;
          g.appendChild(el('line', { x1: n.x, y1: y, x2: n.x + n.w, y2: y, stroke: C.stroke, 'stroke-width': 1.2, 'stroke-dasharray': '7 5' }));
          g.appendChild(el('line', { x1: n.x, y1: y, x2: n.x + n.w, y2: y, stroke: 'transparent', 'stroke-width': 8 }));
          if (q.guard) g.appendChild(text(n.x + 10, y + 12, '[' + unbracket(q.guard) + ']', { anchor: 'start', size: 12 }));
        }
      } else if (n.kind === 'swimlane' && n.horizontal) {
        // fekvo sav: a fejlec bal oldalt, fuggoleges felirattal
        g.appendChild(el('rect', { x: n.x, y: n.y, width: 28, height: n.h, fill: C.hdr, stroke: C.stroke, 'stroke-width': 1.4 }));
        const t = text(n.x + 14, cy, n.name, { weight: 'bold' });
        t.setAttribute('transform', `rotate(-90 ${n.x + 14} ${cy})`);
        g.appendChild(t);
      } else {
        const hdr = n.kind === 'swimlane' ? 28 : 26;
        g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: hdr, fill: n.kind === 'swimlane' ? C.hdr : C.sub, stroke: C.stroke, 'stroke-width': 1.4 }));
        g.appendChild(text(cx, n.y + hdr / 2, n.name, { weight: 'bold' }));
      }
      break;
    }
    case 'state': {
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 14, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      const tl = memberLines(n.text);
      if (tl.length) {
        g.appendChild(text(cx, n.y + 16, n.name, { size: 14, weight: 'bold' }));
        g.appendChild(el('line', { x1: n.x, y1: n.y + 30, x2: n.x + n.w, y2: n.y + 30, stroke: C.stroke, 'stroke-width': 1.2 }));
        tl.forEach((l, i) => g.appendChild(text(n.x + 10, n.y + 42 + i * 15, l, { anchor: 'start', size: 12 })));
      } else g.appendChild(text(cx, cy, n.name, { size: 14, weight: 'bold' }));
      break;
    }
    case 'initial': g.appendChild(el('circle', { cx, cy, r: 10, fill: C.dark, stroke: C.dark })); break;
    case 'final':
      g.appendChild(el('circle', { cx, cy, r: 13, fill: C.fill, stroke: C.dark, 'stroke-width': 1.6 }));
      g.appendChild(el('circle', { cx, cy, r: 7, fill: C.dark })); break;
    case 'flowfinal':
      g.appendChild(el('circle', { cx, cy, r: 12, fill: C.fill, stroke: C.dark, 'stroke-width': 1.6 }));
      g.appendChild(el('path', { d: `M${cx - 6},${cy - 6} L${cx + 6},${cy + 6} M${cx + 6},${cy - 6} L${cx - 6},${cy + 6}`, stroke: C.dark, 'stroke-width': 1.6 })); break;
    case 'terminate':
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: 'transparent' }));
      g.appendChild(el('path', { d: `M${n.x + 3},${n.y + 3} L${n.x + n.w - 3},${n.y + n.h - 3} M${n.x + n.w - 3},${n.y + 3} L${n.x + 3},${n.y + n.h - 3}`, stroke: C.dark, 'stroke-width': 2.2, 'stroke-linecap': 'round' })); break;
    case 'shallowHistory': case 'deepHistory':
      g.appendChild(el('circle', { cx, cy, r: 13, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      g.appendChild(text(cx, cy + 0.5, n.kind === 'deepHistory' ? 'H*' : 'H', { size: 13, weight: 'bold' })); break;
    case 'entryPoint': case 'exitPoint':
      g.appendChild(el('circle', { cx, cy, r: 9, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      if (n.kind === 'exitPoint') g.appendChild(el('path', { d: `M${cx - 6},${cy - 6} L${cx + 6},${cy + 6} M${cx + 6},${cy - 6} L${cx - 6},${cy + 6}`, stroke: C.stroke, 'stroke-width': 1.4 }));
      if (n.name) g.appendChild(text(cx, n.y + n.h + 10, n.name, { size: 12, halo: true }));
      break;
    case 'inputPin': case 'outputPin': case 'valuePin':
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: n.kind === 'valuePin' ? C.hdr : C.fill, stroke: C.stroke, 'stroke-width': 1.3 }));
      // nyil a pin belsejeben: a bemeneti pine az akcio fele, a kimenetie az akciotol kifele mutat (barmelyik oldalon ul)
      if (n.kind !== 'valuePin') {
        const out = { l: 180, r: 0, t: 270, b: 90 }[pinSideOf(diag, n) || (n.kind === 'inputPin' ? 'l' : 'r')];
        g.appendChild(el('path', { d: `M${cx - 5},${cy} H${cx + 1} M${cx + 5},${cy} L${cx},${cy - 3.5} V${cy + 3.5} Z`, fill: C.stroke, stroke: C.stroke, 'stroke-width': 1,
          transform: `rotate(${n.kind === 'inputPin' ? (out + 180) % 360 : out} ${cx} ${cy})` }));
      }
      if (n.name) g.appendChild(text(cx, n.y - 9, n.name, { size: 11, halo: true }));
      break;
    case 'naryAssoc':
      g.appendChild(el('polygon', { points: [pt({ x: cx, y: n.y }), pt({ x: n.x + n.w, y: cy }), pt({ x: cx, y: n.y + n.h }), pt({ x: n.x, y: cy })].join(' '), fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      if (n.name) g.appendChild(text(n.x + n.w + 6, n.y - 2, n.name, { anchor: 'start', size: 12, halo: true }));
      break;
    case 'choice': case 'decision':
      g.appendChild(el('polygon', { points: [pt({ x: cx, y: n.y }), pt({ x: n.x + n.w, y: cy }), pt({ x: cx, y: n.y + n.h }), pt({ x: n.x, y: cy })].join(' '), fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      if (n.name) g.appendChild(text(n.x + n.w + 6, n.y - 2, n.name, { anchor: 'start', size: 12, halo: true }));
      break;
    case 'bar': g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 2, fill: C.dark, stroke: C.dark })); break;
    case 'lifeline': {
      if (n.actor) {
        // szereplo eletvonal: palcikaember (a fejlec fole nyulik, hogy az eletvonalak egy magassagban kezdodjenek), alatta a nev
        const s = { stroke: C.stroke, 'stroke-width': 1.6, fill: 'none', 'stroke-linecap': 'round' }, top = n.y - 32;
        g.appendChild(el('rect', { x: n.x, y: top, width: n.w, height: n.h + 32, fill: 'transparent' }));
        g.appendChild(el('circle', Object.assign({}, s, { cx, cy: top + 7, r: 7, fill: C.fill })));
        g.appendChild(el('path', Object.assign({ d: `M${cx},${top + 14} V${top + 34} M${cx - 13},${top + 21} H${cx + 13} M${cx},${top + 34} L${cx - 11},${top + 48} M${cx},${top + 34} L${cx + 11},${top + 48}` }, s)));
        g.appendChild(text(cx, n.y + n.h - 9, n.name, { weight: 'bold' }));
      } else {
        g.appendChild(rectNode(n, { fill: C.hdr }));
        g.appendChild(text(cx, cy, n.name, { weight: 'bold' }));
      }
      // megszuntetett eletvonal: a vonal a megszunteto uzenet X jelenel er veget
      const bottom = ctx.lifeEnd && ctx.lifeEnd.has(n.id) ? Math.max(n.y + n.h + 10, ctx.lifeEnd.get(n.id)) : ctx.lifeBottom;
      g.appendChild(el('line', { x1: cx, y1: n.y + n.h, x2: cx, y2: bottom, stroke: C.stroke, 'stroke-width': 1.2, 'stroke-dasharray': '7 5' }));
      g.appendChild(el('rect', { x: cx - 8, y: n.y + n.h, width: 16, height: Math.max(0, bottom - n.y - n.h), fill: 'transparent', 'data-role': 'line' }));
      break;
    }
    case 'action': case 'callBehavior': {
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 16, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4 }));
      const lines = wrapText(nodeLabel(n), 170, 13), sh = n.kind === 'callBehavior' ? -8 : 0;
      lines.forEach((l, i) => g.appendChild(text(cx + sh, cy + (i - (lines.length - 1) / 2) * 16, l)));
      if (n.kind === 'callBehavior') {
        // viselkedeshivas: "gereblye" jel a jobb also sarokban
        const rx = n.x + n.w - 22, ry = n.y + n.h - 22;
        g.appendChild(el('path', { d: `M${rx + 6},${ry} V${ry + 14} M${rx},${ry + 7} H${rx + 12} M${rx},${ry + 7} V${ry + 14} M${rx + 12},${ry + 7} V${ry + 14}`, fill: 'none', stroke: C.stroke, 'stroke-width': 1.4 }));
      }
      break;
    }
    case 'object': case 'dataStore': case 'centralBuffer': case 'activityParameter': {
      g.appendChild(rectNode(n));
      const st = OBJ_STEREO[n.kind], lines = wrapText(n.name, 170, 13), sh = st ? 7 : 0;
      if (st) g.appendChild(text(cx, cy - (lines.length * 16) / 2 - 1, st, { size: 11, fill: C.muted }));
      lines.forEach((l, i) => g.appendChild(text(cx, cy + sh + (i - (lines.length - 1) / 2) * 16, l)));
      break;
    }
    case 'sendSignal': case 'acceptEvent': {
      // jelkuldes: jobbra mutato otszog; esemenyfogadas: bal oldalan bemetszett teglalap
      const r = n.x + n.w, b = n.y + n.h, k = Math.min(16, n.h / 2);
      const d = n.kind === 'sendSignal'
        ? `M${n.x},${n.y} H${r - k} L${r},${cy} L${r - k},${b} H${n.x} Z`
        : `M${n.x},${n.y} H${r} V${b} H${n.x} L${n.x + k},${cy} Z`;
      g.appendChild(el('path', { d, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4, 'stroke-linejoin': 'miter' }));
      const lines = wrapText(n.name, 170, 13), sh = n.kind === 'sendSignal' ? -k / 3 : k / 3;
      lines.forEach((l, i) => g.appendChild(text(cx + sh, cy + (i - (lines.length - 1) / 2) * 16, l)));
      break;
    }
    case 'timeEvent': {
      // idoesemeny: homokora, alatta a felirat
      const x0 = n.x + 3, x1 = n.x + n.w - 3, y0 = n.y + 2, y1 = n.y + n.h - 2;
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: 'transparent' }));
      g.appendChild(el('path', { d: `M${x0},${y0} H${x1} L${x0},${y1} H${x1} Z`, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.4, 'stroke-linejoin': 'miter' }));
      if (n.name) g.appendChild(text(cx, n.y + n.h + 11, n.name, { size: 12, halo: true }));
      break;
    }
    case 'note': {
      const f = 12, r = n.x + n.w, b = n.y + n.h;
      g.appendChild(el('path', { d: `M${n.x},${n.y} L${r - f},${n.y} L${r},${n.y + f} L${r},${b} L${n.x},${b} Z`, fill: C.note, stroke: C.stroke, 'stroke-width': 1.2 }));
      g.appendChild(el('path', { d: `M${r - f},${n.y} L${r - f},${n.y + f} L${r},${n.y + f}`, fill: 'none', stroke: C.stroke, 'stroke-width': 1.2 }));
      wrapText(n.text, 220, 12).forEach((l, i) => g.appendChild(text(n.x + 10, n.y + 16 + i * 16, l, { anchor: 'start', size: 12 })));
      break;
    }
    case 'constraint': {
      // kenyszer: kapcsos zarojelben, szaggatott keretben (megjegyzes-kapcsolattal kotheto az elemekhez)
      g.appendChild(el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, fill: C.fill, stroke: C.muted, 'stroke-width': 1.1, 'stroke-dasharray': '4 3' }));
      wrapText(constraintText(n), 220, 12).forEach((l, i) => g.appendChild(text(n.x + 10, n.y + 16 + i * 16, l, { anchor: 'start', size: 12, style: 'italic' })));
      break;
    }
    default: g.appendChild(rectNode(n));
  }
  return g;
}

// a fragmens tovabbi operandusai / az osszetett allapot regioi (a keret belsejebe eso elvalasztokkal, felulrol lefele)
export function fragmentParts(n) {
  const min = n.kind === 'composite' ? compositeHeader(n) + 6 : 22;
  return (n.parts || []).filter(q => q && q.dy > min && q.dy < n.h - 8).sort((p, q) => p.dy - q.dy);
}
// az osszetett allapot fejlecenek magassaga (nev + belso tevekenysegek)
export function compositeHeader(n) { const tl = memberLines(n.text); return 30 + (tl.length ? tl.length * 15 + 4 : 0); }
// a kenyszer szovege kapcsos zarojelben
export function constraintText(n) { const t = String(n.text || '').trim(); return /^\{[\s\S]*\}$/.test(t) ? t : '{' + t + '}'; }

// ---------------------------------------------------------------- teljes diagram
export function renderDiagram(diag, opts) {
  opts = opts || {};
  for (const n of diag.nodes) layoutNode(n);
  if (diag.type === 'sequence') placeLifelines(diag);
  const routes = computeRoutes(diag);
  const ctx = { lifeBottom: diag.type === 'sequence' ? lifeBottom(diag) : 0, ...destroyedAt(diag, routes) };
  const root = el('g', { 'data-root': '1' });
  const labels = [];
  const byId = new Map(diag.nodes.map(n => [n.id, n]));
  const isSeq = diag.type === 'sequence';
  // a nagyobb keret kerul hatrebb (pl. egymasba agyazott osszetett allapotok)
  const back = diag.nodes.filter(n => NODE_KINDS[n.kind].back).sort((p, q) => q.w * q.h - p.w * p.h);
  const rest = diag.nodes.filter(n => !NODE_KINDS[n.kind].back);
  for (const n of back) root.appendChild(drawNode(n, diag, ctx));
  const edgeLayer = el('g');
  const hops = computeHops(diag, routes);
  for (const e of diag.edges) {
    const r = routes.get(e.id);
    if (r) edgeLayer.appendChild(drawEdge(e, r, labels, isSeq, hops.get(e.id)));
  }
  // asszociacios osztaly: szaggatott vonal az asszociacio kozepetol az osztalyig
  for (const e of diag.edges) {
    const c = e.assocClass && byId.get(e.assocClass), r = routes.get(e.id);
    if (!c || !r) continue;
    const a = labelAnchor(r.pts), p = boundaryPoint(c, a);
    edgeLayer.appendChild(el('line', { x1: a.x, y1: a.y, x2: p.x, y2: p.y, stroke: C.stroke, 'stroke-width': 1.3, 'stroke-dasharray': '6 4', 'pointer-events': 'none' }));
  }
  // megszuntetes: X a cel eletvonalon
  for (const [id, y] of ctx.lifeEnd) {
    const x = ctx.lifeX.get(id);
    edgeLayer.appendChild(el('path', { d: `M${x - 9},${y - 9} L${x + 9},${y + 9} M${x + 9},${y - 9} L${x - 9},${y + 9}`, stroke: C.dark, 'stroke-width': 2, 'stroke-linecap': 'round', 'pointer-events': 'none' }));
  }
  if (isSeq) {
    for (const n of rest) root.appendChild(drawNode(n, diag, ctx));
    if (diag.activations) drawActivations(root, diag, byId);
    root.appendChild(edgeLayer);
  } else {
    root.appendChild(edgeLayer);
    for (const n of rest) root.appendChild(drawNode(n, diag, ctx));
  }
  const lab = el('g', { 'pointer-events': 'none' });
  for (const l of labels) lab.appendChild(l);
  root.appendChild(lab);
  return { root, routes, bounds: diagramBounds(diag, routes, ctx) };
}

// eletvonal-azonosito -> a (legkorabbi) megszunteto uzenet vegpontja (lifeEnd: magassag, lifeX: vizszintes hely)
export function destroyedAt(diag, routes) {
  const lifeEnd = new Map(), lifeX = new Map();
  if (diag.type === 'sequence') for (const e of diag.edges) {
    const r = e.kind === 'destroy' && routes.get(e.id);
    if (!r) continue;
    const p = r.pts[r.pts.length - 1];
    if (!lifeEnd.has(e.to) || p.y < lifeEnd.get(e.to)) { lifeEnd.set(e.to, p.y); lifeX.set(e.to, p.x); }
  }
  return { lifeEnd, lifeX };
}

// vegrehajtasok (aktivacios dobozok): az uzenettel egyutt jelolhetok ki, az aljuk huzhato
function drawActivations(root, diag, byId) {
  for (const a of activations(diag)) {
    const n = byId.get(a.node), x = n.x + n.w / 2 + (a.depth - 1) * ACT_W / 2, at = { 'data-id': a.id, 'data-type': 'edge' };
    root.appendChild(el('rect', Object.assign({ x, y: a.start, width: ACT_W, height: a.end - a.start, fill: C.fill, stroke: C.stroke, 'stroke-width': 1.2, 'data-act': '1' }, at)));
    root.appendChild(el('rect', Object.assign({ x: x - 3, y: a.end - 6, width: ACT_W + 6, height: 10, fill: 'transparent', 'data-acth': 'end', style: 'cursor:ns-resize' }, at)));
  }
}
// uj regio (osszetett allapot) / operandus (fragmens): a legnagyobb rekesz kozepere kerul az elvalaszto; ha keves a hely, a keret megnyulik
export function addPart(n) {
  const comp = n.kind === 'composite', min = comp ? 100 : 80, grow = comp ? 90 : 70;
  n.parts = n.parts || [];
  const ys = [comp ? compositeHeader(n) : 20, ...n.parts.map(q => q.dy).sort((p, q) => p - q), n.h];
  let gi = 0;
  for (let i = 1; i < ys.length - 1; i++) if (ys[i + 1] - ys[i] > ys[gi + 1] - ys[gi]) gi = i;
  if (ys[gi + 1] - ys[gi] < min) { n.h += grow; n.minH = n.h; ys[ys.length - 1] = n.h; gi = ys.length - 2; }
  n.parts.push({ dy: Math.round((ys[gi] + ys[gi + 1]) / 2 / 10) * 10, guard: '' });
}

export function diagramBounds(diag, routes, ctx) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const n of diag.nodes) { add(n.x, n.y); add(n.x + n.w + (n.kind === 'decision' || n.kind === 'choice' || n.kind === 'naryAssoc' ? 60 : 0), n.y + n.h + (n.kind === 'timeEvent' || n.kind === 'entryPoint' || n.kind === 'exitPoint' ? 20 : 0)); if (PIN_KINDS.has(n.kind)) add(n.x, n.y - 18); if (n.actor && n.kind === 'lifeline') add(n.x, n.y - 34); }
  for (const r of routes.values()) {
    for (const p of r.pts) add(p.x, p.y);
    for (const l of Object.values(r.labels || {})) if (l.moved) { add(l.x - l.w / 2, l.y - l.h / 2); add(l.x + l.w / 2, l.y + l.h / 2); }
  }
  if (ctx && ctx.lifeBottom) add(x0, ctx.lifeBottom);
  if (!isFinite(x0)) return { x: 0, y: 0, w: 400, h: 300 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// Onallo SVG-szoveg (export, PDF)
export function diagramToSVG(diag, margin) {
  margin = margin === undefined ? 24 : margin;
  // az exportalt es az elonezeti kep mindig vilagos (nyomtatashoz, beadashoz)
  const was = dark;
  setDarkColors(false);
  try { return buildSVG(diag, margin); } finally { setDarkColors(was); }
}
// az XML-ben tiltott vezerlokarakterek es fel surrogate-ok nelkul
export function cleanXml(s) { return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '�'); }
function buildSVG(diag, margin) {
  const r = renderDiagram(diag);
  const b = r.bounds;
  const W = Math.ceil(b.w + margin * 2 + 40), H = Math.ceil(b.h + margin * 2);
  const svg = el('svg', { xmlns: NS, width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  svg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: C.paper }));
  const g = el('g', { transform: `translate(${(margin - b.x).toFixed(1)},${(margin - b.y).toFixed(1)})` });
  g.appendChild(r.root);
  svg.appendChild(g);
  return { svg: cleanXml(new XMLSerializer().serializeToString(svg)), width: W, height: H };
}
