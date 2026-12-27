// Adatmodell: projekt, diagramok, elemek (csomopontok) es kapcsolatok (elek), kind-katalogusok.
export const TYPE_NAMES = {
  class: 'Osztálydiagram',
  usecase: 'Használati eset diagram',
  state: 'Állapotgép diagram',
  sequence: 'Szekvencia diagram',
  activity: 'Aktivitás diagram'
};
export const TYPE_ORDER = ['class', 'usecase', 'state', 'sequence', 'activity'];

// Csomopont-fajtak: label, alapmeret, fixed = nem atmeretezheto, free = kezzel merezett (nem automatikus), back = a hatterben rajzolt keret
export const NODE_KINDS = {
  class:     { label: 'Osztály', w: 140, h: 80 },
  interface: { label: 'Interfész', w: 140, h: 70 },
  enum:      { label: 'Enum', w: 120, h: 80 },
  datatype:  { label: 'Adattípus', w: 120, h: 70 },
  naryAssoc: { label: 'N-áris asszociáció', w: 40, h: 30, fixed: true },
  constraint:{ label: 'Kényszer', w: 130, h: 40 },
  package:   { label: 'Csomag', w: 300, h: 220, free: true, back: true, connectable: true },
  note:      { label: 'Megjegyzés', w: 130, h: 60 },
  actor:     { label: 'Szereplő', w: 60, h: 90, fixed: true },
  usecase:   { label: 'Használati eset', w: 130, h: 56 },
  system:    { label: 'Rendszerhatár', w: 320, h: 260, free: true, back: true },
  state:     { label: 'Állapot', w: 120, h: 50 },
  composite: { label: 'Összetett állapot', w: 340, h: 220, free: true, back: true, connectable: true },
  submachine:{ label: 'Alállapotgép-állapot', w: 150, h: 56 },
  initial:   { label: 'Kezdőpont', w: 24, h: 24, fixed: true },
  final:     { label: 'Végpont', w: 28, h: 28, fixed: true },
  terminate: { label: 'Megszakítás (terminate)', w: 24, h: 24, fixed: true },
  shallowHistory: { label: 'Előzmény (H)', w: 28, h: 28, fixed: true },
  deepHistory:    { label: 'Mély előzmény (H*)', w: 28, h: 28, fixed: true },
  entryPoint: { label: 'Belépési pont', w: 20, h: 20, fixed: true },
  exitPoint:  { label: 'Kilépési pont', w: 20, h: 20, fixed: true },
  choice:    { label: 'Döntés', w: 36, h: 36, fixed: true },
  bar:       { label: 'Fork/Join sáv', w: 90, h: 8, free: true },
  lifeline:  { label: 'Életvonal', w: 110, h: 36 },
  fragment:  { label: 'Fragmens', w: 300, h: 150, free: true, back: true },
  action:    { label: 'Akció', w: 120, h: 50 },
  decision:  { label: 'Döntés/Összefuttatás', w: 36, h: 36, fixed: true },
  flowfinal: { label: 'Folyamat vége', w: 28, h: 28, fixed: true },
  object:    { label: 'Objektum', w: 110, h: 44 },
  dataStore: { label: 'Adattár', w: 120, h: 50 },
  centralBuffer: { label: 'Központi puffer', w: 130, h: 50 },
  activityParameter: { label: 'Aktivitásparaméter', w: 120, h: 40 },
  callBehavior: { label: 'Viselkedéshívás', w: 130, h: 50 },
  inputPin:  { label: 'Bemeneti pin', w: 14, h: 14, fixed: true },
  outputPin: { label: 'Kimeneti pin', w: 14, h: 14, fixed: true },
  valuePin:  { label: 'Érték-pin', w: 14, h: 14, fixed: true },
  sendSignal:  { label: 'Jelküldés', w: 130, h: 44 },
  acceptEvent: { label: 'Eseményfogadás', w: 130, h: 44 },
  timeEvent:   { label: 'Időesemény', w: 30, h: 36, fixed: true },
  swimlane:  { label: 'Sáv (partíció)', w: 260, h: 420, free: true, back: true },
  interruptRegion: { label: 'Megszakítható régió', w: 260, h: 160, free: true, back: true },
  expansionRegion: { label: 'Kiterjesztési régió', w: 300, h: 180, free: true, back: true, connectable: true },
  expansionNode: { label: 'Kiterjesztési csomópont', w: 44, h: 14, fixed: true }
};

export const EDGE_KINDS = {
  association:   { label: 'Asszociáció' },
  aggregation:   { label: 'Aggregáció' },
  composition:   { label: 'Kompozíció' },
  generalization:{ label: 'Általánosítás (öröklés)' },
  realization:   { label: 'Megvalósítás' },
  dependency:    { label: 'Függőség' },
  include:       { label: 'Include' },
  extend:        { label: 'Extend' },
  transition:    { label: 'Átmenet' },
  flow:          { label: 'Vezérlési folyam' },
  objectFlow:    { label: 'Objektumfolyam' },
  exceptionHandler: { label: 'Kivételkezelő' },
  sync:          { label: 'Szinkron üzenet' },
  async:         { label: 'Aszinkron üzenet' },
  reply:         { label: 'Válasz' },
  create:        { label: 'Létrehozás' },
  destroy:       { label: 'Megszüntetés' },
  noteLink:      { label: 'Megjegyzés-kapcsolat' }
};

// Diagramtipusonkenti paletta
export const PALETTE = {
  class: {
    nodes: ['class', 'interface', 'enum', 'datatype', 'package', 'naryAssoc', 'constraint', 'note'],
    edges: ['association', 'aggregation', 'composition', 'generalization', 'realization', 'dependency', 'noteLink']
  },
  usecase: {
    nodes: ['actor', 'usecase', 'system', 'constraint', 'note'],
    edges: ['association', 'include', 'extend', 'generalization', 'noteLink']
  },
  state: {
    nodes: ['state', 'composite', 'submachine', 'initial', 'final', 'terminate', 'shallowHistory', 'deepHistory', 'entryPoint', 'exitPoint', 'choice', 'bar', 'constraint', 'note'],
    edges: ['transition', 'noteLink']
  },
  sequence: {
    nodes: ['lifeline', 'fragment', 'constraint', 'note'],
    edges: ['sync', 'async', 'reply', 'create', 'destroy', 'noteLink']
  },
  activity: {
    nodes: ['action', 'callBehavior', 'initial', 'final', 'flowfinal', 'decision', 'bar', 'object', 'dataStore', 'centralBuffer', 'activityParameter', 'inputPin', 'outputPin', 'valuePin', 'sendSignal', 'acceptEvent', 'timeEvent', 'swimlane', 'interruptRegion', 'expansionRegion', 'expansionNode', 'constraint', 'note'],
    edges: ['flow', 'objectFlow', 'exceptionHandler', 'noteLink']
  }
};

// Azonos csoportba tartozo fajtak (a tulajdonsagpanelen at cserelhetok)
export const KIND_GROUPS = [['class', 'interface', 'enum', 'datatype'], ['initial', 'final', 'flowfinal'], ['state', 'composite', 'submachine'], ['action', 'callBehavior', 'sendSignal', 'acceptEvent', 'timeEvent'], ['shallowHistory', 'deepHistory'],
  ['entryPoint', 'exitPoint'], ['inputPin', 'outputPin', 'valuePin'], ['object', 'dataStore', 'centralBuffer', 'activityParameter'], ['note', 'constraint']];
// objektumcsomopont-jellegu elemek (objektumfolyam vege lehet)
export const OBJECT_KINDS = new Set(['object', 'dataStore', 'centralBuffer', 'activityParameter', 'inputPin', 'outputPin', 'valuePin', 'expansionNode']);
// keretre tapado kis elemek: pinek (akcion) es kiterjesztesi csomopontok (kiterjesztesi region)
export const PIN_KINDS = new Set(['inputPin', 'outputPin', 'valuePin', 'expansionNode']);
// a pinek ezekre az elemekre tapadnak
export const PIN_HOSTS = new Set(['action', 'callBehavior', 'sendSignal', 'acceptEvent']);
export function canHost(host, pin) { return pin.kind === 'expansionNode' ? host.kind === 'expansionRegion' : PIN_HOSTS.has(host.kind); }
// akcio-jellegu elemek (kivetelkezelo el vegei)
export const ACTION_KINDS = new Set(['action', 'callBehavior', 'sendSignal', 'acceptEvent']);
// megjegyzes-jellegu elemek (csak megjegyzes-kapcsolattal kothetok)
export const NOTE_KINDS = new Set(['note', 'constraint']);
// a sorozatdiagram tobb operandusu fragmensei (az operandusokat szaggatott vonal valasztja el)
export const MULTI_OPERAND = new Set(['alt', 'par', 'seq', 'strict']);
// asszociaciovegek aggregacioja: none | shared (ures rombusz) | composite (teli rombusz)
export const ASSOC_KINDS = new Set(['association', 'aggregation', 'composition']);
export function aggOf(e, end) {
  const v = end === 'src' ? e.srcAgg : e.tgtAgg;
  if (v === 'shared' || v === 'composite' || v === 'none') return v;
  if (end === 'src') return e.kind === 'aggregation' ? 'shared' : e.kind === 'composition' ? 'composite' : 'none';
  return 'none';
}
// a fajta a vegek aggregaciojabol kovetkezik (barmelyik vegen teli rombusz: kompozicio)
export function syncAssocKind(e) {
  if (!ASSOC_KINDS.has(e.kind)) return;
  const a = aggOf(e, 'src'), b = aggOf(e, 'tgt');
  e.srcAgg = a; e.tgtAgg = b;
  e.kind = a === 'composite' || b === 'composite' ? 'composition' : a === 'shared' || b === 'shared' ? 'aggregation' : 'association';
}
// fajtavaltas a listabol: a rombusz a kezdo vegre kerul
export function setAssocKind(e, kind) {
  e.kind = kind;
  if (!ASSOC_KINDS.has(kind)) return;
  const agg = kind === 'aggregation' ? 'shared' : kind === 'composition' ? 'composite' : 'none';
  const tgtHas = aggOf(e, 'tgt') !== 'none';
  if (tgtHas && agg !== 'none') { e.tgtAgg = agg; e.srcAgg = 'none'; } else { e.srcAgg = agg; e.tgtAgg = 'none'; }
}

let counter = 0;
export function uid() {
  counter += 1;
  return 'n' + Date.now().toString(36) + counter.toString(36) + Math.floor(Math.random() * 1296).toString(36);
}

export function newProject(name) {
  return { format: 'sztt-uml-studio', version: 2, name: name || 'Névtelen projekt', diagrams: [] };
}

export function newDiagram(type, name) {
  return { id: uid(), type, name: name || TYPE_NAMES[type], nodes: [], edges: [], style: type === 'sequence' ? 'straight' : 'ortho', grid: true, activations: true, autoReply: true, hops: true };
}

export function uniqueName(diag, base) {
  const used = new Set(diag.nodes.map(n => n.name));
  let i = 1;
  while (used.has(base + i)) i += 1;
  return base + i;
}

const NAME_BASE = {
  class: 'Osztály', interface: 'Interfész', enum: 'Enum', actor: 'Szereplő', usecase: 'Esemény', state: 'Állapot',
  lifeline: 'objektum', action: 'Akció', object: 'Objektum', system: 'Rendszer', swimlane: 'Szereplő', decision: '', choice: '',
  composite: 'Összetett', sendSignal: 'Jel', acceptEvent: 'Esemény', timeEvent: '', package: 'csomag',
  datatype: 'Adattípus', naryAssoc: '', entryPoint: '', exitPoint: '', dataStore: 'Adattár', callBehavior: 'Hívás', inputPin: 'be', outputPin: 'ki', valuePin: 'érték', interruptRegion: '',
  submachine: 'Alállapot', centralBuffer: 'Puffer', activityParameter: 'paraméter', expansionRegion: '', expansionNode: ''
};

export function makeNode(diag, kind, x, y) {
  const def = NODE_KINDS[kind];
  const n = { id: uid(), kind, x: Math.round(x), y: Math.round(y), w: def.w, h: def.h, name: '' };
  if (NAME_BASE[kind] !== undefined) n.name = NAME_BASE[kind] === '' ? '' : uniqueName(diag, NAME_BASE[kind]);
  if (kind === 'class') { n.attrs = ''; n.ops = ''; n.abstract = false; n.stereotype = ''; }
  if (kind === 'interface') { n.attrs = ''; n.ops = ''; n.stereotype = ''; }
  if (kind === 'enum') { n.attrs = ''; n.stereotype = ''; }
  if (kind === 'datatype') { n.attrs = ''; n.ops = ''; }
  if (kind === 'constraint') { n.text = 'feltétel'; }
  if (kind === 'usecase') { n.extPoints = ''; }
  if (kind === 'note') { n.text = 'Megjegyzés'; }
  if (kind === 'state') { n.text = ''; }
  if (kind === 'composite') { n.text = ''; n.parts = []; }
  if (kind === 'submachine') { n.ref = ''; }
  if (kind === 'callBehavior') { n.ref = ''; }
  if (kind === 'expansionRegion') { n.mode = 'iterative'; }
  if (kind === 'timeEvent') { n.name = 'idő'; }
  if (kind === 'fragment') { n.operator = 'alt'; n.guard = ''; n.name = ''; n.parts = [{ dy: Math.round(def.h / 2), guard: 'else' }]; }
  if (kind === 'system') n.name = 'Rendszer';
  return n;
}

// aktivitas: objektumcsomoponthoz (pin, objektum) kotott vezerlesi folyambol objektumfolyam lesz, es forditva
export function flowKind(kind, a, b) {
  const obj = OBJECT_KINDS.has(a.kind) || OBJECT_KINDS.has(b.kind);
  return kind === 'flow' && obj ? 'objectFlow' : kind === 'objectFlow' && !obj ? 'flow' : kind;
}
// a vonal kezzel rogzitett vege: { s: oldal (l | r | t | b), k: hely az oldal menten (0..1) }; hianyzik, ha automatikus
export function validAnchor(q) { return !!q && ['l', 'r', 't', 'b'].includes(q.s) && typeof q.k === 'number' && q.k >= 0 && q.k <= 1; }
// az el kezi utvonala (torespontok, rogzitett vegek) torlodik: ujra automatikus
export function hasOwnRoute(e) { return !!((e.wps && e.wps.length) || (e.owps && e.owps.length) || e.srcAt || e.tgtAt); }
export function resetRoute(e) { e.wps = []; delete e.owps; delete e.srcAt; delete e.tgtAt; }

// az el feliratainak kezzel beallitott helye: eltolas a vonalon levo viszonyitasi ponttol (label: felirat, sm / sr: kezdo oldali
// multiplicitas / szerep, tm / tr: ugyanez a cel oldalon); a hianyzo felirat automatikus helyre kerul
export const LABEL_KEYS = ['label', 'sm', 'sr', 'tm', 'tr'];
export function flipLabels(e) {
  const L = e.labels;
  if (!L) return;
  [L.sm, L.tm, L.sr, L.tr] = [L.tm, L.sm, L.tr, L.sr];
  for (const k of LABEL_KEYS) if (!L[k]) delete L[k];
}

export function makeEdge(kind, from, to) {
  const e = { id: uid(), kind, from, to, label: '', srcMult: '', tgtMult: '', srcRole: '', tgtRole: '', navigable: false, wps: [] };
  if (ASSOC_KINDS.has(kind)) { e.srcNav = false; e.srcAgg = aggOf(e, 'src'); e.tgtAgg = 'none'; }
  return e;
}

// megszakito el ellenorzese: a forras egy megszakithato regioban van, a cel azon kivul
export function interruptProblem(diag, e) {
  if (!e.interrupting) return null;
  const at = id => diag.nodes.find(n => n.id === id), a = at(e.from), b = at(e.to);
  if (!a || !b) return null;
  const inside = (r, n) => { const cx = n.x + n.w / 2, cy = n.y + n.h / 2; return cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h; };
  const regs = diag.nodes.filter(r => r.kind === 'interruptRegion' && inside(r, a));
  if (!regs.length) return 'A megszakító él forrása nincs megszakítható régióban.';
  if (regs.every(r => inside(r, b))) return 'A megszakító élnek ki kell vezetnie a megszakítható régióból.';
  return null;
}

export function findNode(diag, id) { return diag.nodes.find(n => n.id === id); }
export function findEdge(diag, id) { return diag.edges.find(e => e.id === id); }

// Alapertelmezett (hianyzo) mezok potlasa betoltes utan
let fixed = 0;
// hany hibas adatot kellett potolni vagy elhagyni a legutobbi betolteskor
export function repairedCount() { return fixed; }
export function normalizeProject(p) {
  fixed = 0;
  if (!p || p.format !== 'sztt-uml-studio') throw new Error('Ez nem UML Studio projektfájl.');
  if (p.diagrams === undefined || p.diagrams === null) p.diagrams = [];
  if (!Array.isArray(p.diagrams)) throw new Error('Hibás projektfájl: a diagramok listája sérült.');
  for (const d of p.diagrams) {
    if (!d || typeof d !== 'object') throw new Error('Hibás projektfájl: sérült diagram.');
    if (!TYPE_ORDER.includes(d.type)) throw new Error('Ismeretlen diagramtípus: ' + d.type);
    for (const k of ['nodes', 'edges']) if (d[k] && (!Array.isArray(d[k]) || d[k].some(x => !x || typeof x !== 'object'))) throw new Error('Hibás projektfájl: sérült elemlista.');
    d.id = d.id || uid();
    if (typeof d.name !== 'string' || !d.name.trim()) d.name = TYPE_NAMES[d.type];
    d.nodes = d.nodes || [];
    d.edges = d.edges || [];
    if (!d.style) d.style = 'ortho';
    if (d.grid === undefined) d.grid = true;
    if (d.activations === undefined) d.activations = true;
    if (d.autoReply === undefined) d.autoReply = true;
    if (d.hops === undefined) d.hops = true;
    const num = (v) => typeof v === 'number' && isFinite(v);
    const str = (o, keys) => { for (const k of keys) if (o[k] !== undefined && typeof o[k] !== 'string') o[k] = o[k] === null || typeof o[k] === 'object' ? '' : String(o[k]); };
    const ids = new Set();
    d.nodes.forEach((n, i) => {
      const def = NODE_KINDS[n.kind];
      if (!def) throw new Error('Ismeretlen elemfajta: ' + n.kind);
      if (!n.id || ids.has(n.id)) { n.id = uid(); fixed += 1; }
      ids.add(n.id);
      if (!num(n.x) || !num(n.y)) { n.x = 40 + (i % 5) * 220; n.y = 30 + Math.floor(i / 5) * 180; fixed += 1; }
      if (!num(n.w) || n.w <= 0) n.w = def.w;
      if (!num(n.h) || n.h <= 0) n.h = def.h;
      for (const k of ['minW', 'minH']) if (n[k] !== undefined && !num(n[k])) n[k] = 0;
      str(n, ['name', 'attrs', 'ops', 'text', 'stereotype', 'guard', 'operator', 'extPoints', 'ref', 'mode', 'role']);
      if (n.actor !== undefined) n.actor = !!n.actor;
      if (n.baseY !== undefined && !num(n.baseY)) delete n.baseY;
      if (n.kind === 'fragment' || n.kind === 'composite') n.parts = Array.isArray(n.parts) ? n.parts.filter(q => q && num(q.dy)).map(q => ({ dy: q.dy, guard: typeof q.guard === 'string' ? q.guard : '' })) : [];
      if (n.horizontal !== undefined) n.horizontal = !!n.horizontal;
    });
    d.edges.forEach((e, i) => {
      e.id = e.id || uid();
      if (!EDGE_KINDS[e.kind]) throw new Error('Ismeretlen kapcsolatfajta: ' + e.kind);
      e.wps = Array.isArray(e.wps) ? e.wps.filter(q => q && num(q.x) && num(q.y)) : [];
      if (e.owps !== undefined) e.owps = Array.isArray(e.owps) ? e.owps.filter(q => q && num(q.x) && num(q.y)) : [];
      if (e.labels !== undefined) {
        const L = {};
        for (const k of LABEL_KEYS) { const q = e.labels && e.labels[k]; if (q && num(q.dx) && num(q.dy)) L[k] = { dx: q.dx, dy: q.dy }; }
        if (Object.keys(L).length) e.labels = L; else delete e.labels;
      }
      for (const k of ['srcAt', 'tgtAt']) if (e[k] !== undefined && !validAnchor(e[k])) delete e[k];
      if (d.type === 'sequence' && e.kind !== 'noteLink' && !num(e.y)) e.y = 110 + i * 48;
      else if (e.y !== undefined && !num(e.y)) delete e.y;
      str(e, ['label', 'srcMult', 'tgtMult', 'srcRole', 'tgtRole', 'extPoint', 'weight']);
      if (e.assocClass !== undefined && typeof e.assocClass !== 'string') delete e.assocClass;
      if (ASSOC_KINDS.has(e.kind)) { syncAssocKind(e); e.srcNav = !!e.srcNav; e.navigable = !!e.navigable; }
      if (e.interrupting !== undefined) e.interrupting = !!e.interrupting;
      if (e.actLen !== undefined && !(num(e.actLen) && e.actLen > 0)) delete e.actLen;
      if (e.call !== undefined && !d.edges.some(x => x.id === e.call)) delete e.call;
      // regi (1.x) fajl: a vezerlesi folyam felirata az orfeltetel volt, szogletes zarojel nelkul is
      if (!(p.version >= 2) && d.type === 'activity') e.label = flowInput(e, e.label);
    });
    // a nem letezo elemre mutato kapcsolat nem rajzolhato ki es nem is torolheto: kimarad
    const n0 = d.edges.length;
    d.edges = d.edges.filter(e => ids.has(e.from) && ids.has(e.to));
    fixed += n0 - d.edges.length;
  }
  if (!(p.version >= 2)) p.version = 2;
  return p;
}

// ---------------------------------------------------------------- elfeliratok reszei
// az elso [..] resz hatarai (a belso zarojelparokat is kezeli, pl. [t[i] > 0]); null, ha nincs
function guardSpan(t) {
  const a = t.indexOf('[');
  if (a < 0) return null;
  for (let i = a, k = 0; i < t.length; i++) {
    if (t[i] === '[') k++;
    else if (t[i] === ']' && --k === 0) return [a, i + 1];
  }
  return null;
}
// a teljes szoveget korulvevo szogletes zarojel elhagyasa
export function unbracket(s) {
  const t = String(s || '').trim(), g = guardSpan(t);
  return g && g[0] === 0 && g[1] === t.length ? t.slice(1, -1).trim() : t;
}
// allapotatmenet: "esemeny [orfeltetel] / akcio"
export function splitTransition(label) {
  const t = String(label || ''), sl = t.indexOf('/');
  let g = guardSpan(t);
  if (g && sl >= 0 && sl < g[0]) g = null;   // az akcio szovegeben levo [..] nem orfeltetel
  const slash = g ? t.indexOf('/', g[1]) : sl;
  const head = slash >= 0 ? t.slice(0, slash) : t;
  const trigger = (g ? head.slice(0, g[0]).trim() + ' ' + head.slice(g[1]).trim() : head).trim();
  return { trigger, guard: g ? t.slice(g[0] + 1, g[1] - 1).trim() : '', effect: slash >= 0 ? t.slice(slash + 1).trim() : '' };
}
export function joinTransition(trigger, guard, effect) {
  const T = String(trigger || '').trim(), G = unbracket(guard), E = String(effect || '').trim();
  return [T, G ? '[' + G + ']' : '', E ? '/ ' + E : ''].filter(Boolean).join(' ');
}
// aktivitas ele: "nev [orfeltetel]"
export function splitFlow(label) {
  const t = String(label || ''), g = guardSpan(t);
  return g ? { name: (t.slice(0, g[0]).trim() + ' ' + t.slice(g[1]).trim()).trim(), guard: t.slice(g[0] + 1, g[1] - 1).trim() } : { name: t.trim(), guard: '' };
}
export function joinFlow(name, guard) {
  const N = String(name || '').trim(), G = unbracket(guard);
  return [N, G ? '[' + G + ']' : ''].filter(Boolean).join(' ');
}
// a vasznon begepelt felirat: aktivitas elen zarojel nelkul is orfeltetel
export function flowInput(e, v) {
  const t = String(v || '').trim();
  return (e.kind === 'flow' || e.kind === 'objectFlow') && !e.interrupting && t && !guardSpan(t) ? '[' + t + ']' : v;
}

// ---------------------------------------------------------------- szekvencia: valaszok, vegrehajtasok (aktivacios dobozok), letrehozas
export const SELF_H = 22;              // az onuzenet hurkanak magassaga
const ACT_MIN = 10, REPLY_GAP = 40;
const CALLS = new Set(['sync', 'async']);
const messages = diag => diag.edges.filter(e => e.kind !== 'noteLink').sort((p, q) => (p.y || 0) - (q.y || 0));
// hivas -> a hozza tartozo valasz: a hivashoz kotott (call), kulonben a legutobbi nyitott hivashoz tartozo
export function pairReplies(diag) {
  const out = new Map(), used = new Set(), msgs = messages(diag), byId = new Map(msgs.map(m => [m.id, m]));
  const fits = (c, r) => c.from === r.to && c.to === r.from && (r.y || 0) > (c.y || 0);
  for (const r of msgs) {
    const c = r.kind === 'reply' && r.call && byId.get(r.call);
    if (c && c.kind === 'sync' && fits(c, r) && !out.has(c.id)) { out.set(c.id, r); used.add(r.id); }
  }
  const open = [];
  for (const m of msgs) {
    if (CALLS.has(m.kind)) { if (!out.has(m.id)) open.push(m); continue; }
    if (m.kind !== 'reply' || used.has(m.id)) continue;
    const c = open.filter(x => x.kind === 'sync' && fits(x, m)).pop() || open.filter(x => fits(x, m)).pop();
    if (c) { out.set(c.id, m); open.splice(open.indexOf(c), 1); }
  }
  return out;
}
// vegrehajtasok: { id (a hivas), node, start, end, reply, depth (egymasba agyazas), self }
export function activations(diag) {
  if (diag.type !== 'sequence') return [];
  const reply = pairReplies(diag), life = new Set(diag.nodes.filter(n => n.kind === 'lifeline').map(n => n.id)), list = [];
  for (const m of messages(diag)) {
    if (!CALLS.has(m.kind) || !life.has(m.to) || !life.has(m.from)) continue;
    const self = m.from === m.to, start = (m.y || 0) + (self ? SELF_H : 0), r = reply.get(m.id) || null;
    list.push({ id: m.id, node: m.to, start, end: Math.max(start + ACT_MIN, r ? r.y || 0 : start + (m.actLen || (self ? 30 : 36))), reply: r, depth: 0, self, auto: !r && !m.actLen });
  }
  list.sort((p, q) => p.start - q.start);
  list.forEach((a, i) => {
    for (const b of list.slice(0, i)) {
      if (b.node !== a.node || b.end <= a.start) continue;
      a.depth = Math.max(a.depth, b.depth + 1);
      // a belso doboz alapmerete nem log ki a kulsobol
      if (a.auto && a.end > b.end - 4) a.end = Math.max(a.start + ACT_MIN, b.end - 4);
    }
  });
  return list;
}
// a doboz aljanak / tetejenek athelyezese: valasznal a valasz, kulonben a doboz hossza valtozik
export function setExecEnd(diag, id, y) {
  const a = activations(diag).find(x => x.id === id), m = findEdge(diag, id);
  if (!a) return;
  const v = Math.max(a.start + ACT_MIN, y);
  if (a.reply) a.reply.y = v; else m.actLen = v - a.start;
}
export function setExecStart(diag, id, y) {
  const a = activations(diag).find(x => x.id === id), m = findEdge(diag, id);
  if (!a) return;
  const off = a.self ? SELF_H : 0, v = Math.max(70 + off, Math.min(a.end - ACT_MIN, y));
  m.y = v - off;
  if (!a.reply) m.actLen = a.end - v;
}
// hely az y magassagban beszurt uzenetnek: ami lejjebb van es utban lenne, lejjebb csuszik (a fragmensek megnyulnak)
function makeRoom(diag, m, need) {
  const y = m.y, at = id => { const n = findNode(diag, id); return n ? n.x + n.w / 2 : 0; };
  const x1 = Math.min(at(m.from), at(m.to)), x2 = Math.max(at(m.from), at(m.to));
  const msgs = messages(diag).filter(e => e !== m && (e.y || 0) >= y), frags = diag.nodes.filter(n => n.kind === 'fragment');
  const stops = msgs.map(e => e.y);
  for (const f of frags) if (f.x < x2 && f.x + f.w > x1) stops.push(...[f.y, f.y + f.h, ...(f.parts || []).map(q => f.y + q.dy)].filter(v => v > y));
  const by = stops.length ? y + need - Math.min(...stops) : 0;
  if (by <= 0) return;
  for (const e of msgs) e.y += by;
  for (const f of frags) {
    if (f.y >= y) { f.y += by; continue; }
    if (f.y + f.h <= y) continue;
    for (const q of f.parts || []) if (f.y + q.dy > y) q.dy += by;
    f.h += by; f.minH = f.h;
  }
}
export function addReply(diag, call) {
  const r = makeEdge('reply', call.to, call.from);
  r.call = call.id;
  makeRoom(diag, call, REPLY_GAP + 20);
  r.y = call.y + REPLY_GAP;
  diag.edges.push(r);
  return r;
}
// ujonnan rajzolt uzenet kiegeszitese: szinkron hivasnak valasz, onhivasnak hely a doboznak
export function completeMessage(diag, m) {
  if (m.from === m.to) { if (CALLS.has(m.kind)) makeRoom(diag, m, SELF_H + 40); }
  else if (m.kind === 'sync' && diag.autoReply !== false) addReply(diag, m);
}
// a hivashoz kotott valasz (egyutt mozognak, egyutt torlodnek)
export function boundReply(diag, call) { return call.kind === 'sync' ? diag.edges.find(r => r.kind === 'reply' && r.call === call.id && r.from === call.to && r.to === call.from) || null : null; }
// eletvonal -> az ot letrehozo (legkorabbi) uzenet
export function createdBy(diag) {
  const out = new Map();
  if (diag.type === 'sequence') for (const m of messages(diag)) if (m.kind === 'create' && m.from !== m.to && !out.has(m.to)) out.set(m.to, m);
  return out;
}

// Tagmodositok a sor vegi {…} tulajdonsagok kozott: {static} (alahuzva), {abstract} (dolt betuvel)
const MOD_RE = /^(static|abstract)$/i;
export function memberMods(props) {
  const t = String(props || '').trim().replace(/^\{|\}$/g, '').split(',').map(x => x.trim()).filter(Boolean);
  return { static: t.some(x => /^static$/i.test(x)), abstract: t.some(x => /^abstract$/i.test(x)), rest: t.filter(x => !MOD_RE.test(x)) };
}
// a modosito be- / kikapcsolasa a {…} szovegben
export function setMemberMod(props, mod, on) {
  const m = memberMods(props);
  const t = [];
  if (mod === 'static' ? on : m.static) t.push('static');
  if (mod === 'abstract' ? on : m.abstract) t.push('abstract');
  t.push(...m.rest);
  return t.length ? '{' + t.join(', ') + '}' : '';
}
// a tag megjelenitett alakja: a {static} / {abstract} jelolest a betustilus mutatja, nem a szoveg
export function displayMember(line) {
  const l = String(line || '');
  const m = /\s*\{([^{}]*)\}\s*$/.exec(l);
  if (!m) return { text: l, static: false, abstract: false };
  const mods = memberMods(m[1]);
  return { text: l.slice(0, m.index) + (mods.rest.length ? ' {' + mods.rest.join(', ') + '}' : ''), static: mods.static, abstract: mods.abstract };
}

// Osztaly-attributumok: a tipus nelkuli sorok String tipust kapnak ("- nev" -> "- nev : String").
// A nem egyertelmu sorokhoz (szam kezdoertek, muvelet, szabad szoveg) nem nyul.
const ATTR_RE = /^(\s*[+\-#~]?\s*\/?\s*[\p{L}_][\p{L}\p{N}_]*)\s*:?\s*(\[[^\]]*\])?\s*(=\s*(?:"[^"]*"|'[^']*'))?\s*(\{[^}]*\})?\s*$/u;
export function fillAttrTypes(attrs) {
  return String(attrs || '').split('\n').map(l => {
    const m = ATTR_RE.exec(l);
    return m ? [m[1] + ' : String', m[2], m[3], m[4]].filter(Boolean).join(' ') : l;
  }).join('\n');
}

// Vissza/ujra: a teljes projekt pillanatkepei
export class History {
  constructor(project) { this.stack = [JSON.stringify(project)]; this.i = 0; }
  commit(project) {
    const s = JSON.stringify(project);
    if (s === this.stack[this.i]) return false;
    this.stack = this.stack.slice(0, this.i + 1);
    this.stack.push(s);
    if (this.stack.length > 200) this.stack.shift();
    this.i = this.stack.length - 1;
    return true;
  }
  current() { return this.stack[this.i]; }
  // ugyanaz a logikai allapot, frissitett meretekkel (nem uj visszavonasi lepes)
  settle(project) { this.stack[this.i] = JSON.stringify(project); }
  canUndo() { return this.i > 0; }
  canRedo() { return this.i < this.stack.length - 1; }
  undo() { if (!this.canUndo()) return null; this.i -= 1; return JSON.parse(this.stack[this.i]); }
  redo() { if (!this.canRedo()) return null; this.i += 1; return JSON.parse(this.stack[this.i]); }
  reset(project) { this.stack = [JSON.stringify(project)]; this.i = 0; }
}

// Kapcsolat ervenyessege (a szerkeszto szuri a helytelen kapcsolasokat)
export function canConnect(diagType, kind, a, b) {
  const isNote = n => NOTE_KINDS.has(n.kind);
  if (kind === 'noteLink') {
    if (isNote(a) === isNote(b)) return 'A megjegyzés-kapcsolat egy megjegyzést és egy másik elemet köt össze.';
    return null;
  }
  if (isNote(a) || isNote(b)) return 'Megjegyzéshez csak megjegyzés-kapcsolat húzható.';
  const back = n => NODE_KINDS[n.kind].back && !NODE_KINDS[n.kind].connectable;
  if (back(a) || back(b)) return 'Keretet (rendszerhatár, sáv, fragmens) nem lehet összekötni.';
  if (a.kind === 'package' && a.id === b.id) return 'Csomag nem függhet önmagától.';
  if (b.kind === 'valuePin') return 'Az érték-pin értéke rögzített: nem vezethet bele él.';
  const self = a.id === b.id;
  switch (diagType) {
    case 'class':
      if ((a.kind === 'package' || b.kind === 'package') && kind !== 'dependency') return 'Csomaghoz csak függőség (pl. «import», «use») húzható.';
      if (a.kind === 'naryAssoc' || b.kind === 'naryAssoc') return kind === 'association' && a.kind !== b.kind ? null : 'Az n-áris asszociáció rombuszához csak asszociáció húzható, osztályból.';
      if (['generalization', 'realization'].includes(kind) && self) return 'Önmagára nem lehet öröklést húzni.';
      if (kind === 'realization' && b.kind !== 'interface') return 'A megvalósítás célja csak interfész lehet.';
      if (kind === 'realization' && a.kind === 'interface') return 'Interfész nem valósít meg interfészt: interfészek között általánosítás (öröklés) húzható.';
      if (kind === 'generalization' && (a.kind === 'interface') !== (b.kind === 'interface')) return b.kind === 'interface'
        ? 'Osztály és interfész között csak megvalósítás húzható (szaggatott vonal, üres háromszög).'
        : 'Interfész csak interfésztől örökölhet.';
      if (kind === 'generalization' && (a.kind === 'enum' || b.kind === 'enum')) return 'Enum nem vehet részt öröklésben.';
      return null;
    case 'usecase':
      if (kind === 'generalization') return (a.kind === b.kind && !self) ? null : 'Általánosítás csak azonos fajtájú elemek (szereplő–szereplő, eset–eset) között lehet.';
      if (kind === 'include' || kind === 'extend') return (a.kind === 'usecase' && b.kind === 'usecase' && !self) ? null : kind + ' csak használati esetek között lehet.';
      if (kind === 'association') return (a.kind !== b.kind && !self) ? null : 'Az asszociáció szereplő és használati eset között húzható.';
      return null;
    case 'state':
      if (b.kind === 'initial') return 'A kezdőpontba nem vezethet átmenet.';
      if (a.kind === 'final') return 'A végpontból nem indulhat átmenet.';
      if (a.kind === 'terminate') return 'A megszakításból (terminate) nem indulhat átmenet.';
      return null;
    case 'sequence':
      if (a.kind !== 'lifeline' || b.kind !== 'lifeline') return 'Üzenet csak életvonalak között küldhető.';
      return null;
    case 'activity':
      if (b.kind === 'initial') return 'A kezdőpontba nem vezethet él.';
      if (a.kind === 'final' || a.kind === 'flowfinal') return 'A végpontból nem indulhat él.';
      if (self) return 'Önmagába nem vezethet vezérlési él.';
      if (kind === 'exceptionHandler') {
        if (!ACTION_KINDS.has(a.kind) && a.kind !== 'expansionRegion') return 'A kivételkezelő él a védett akcióból (vagy kiterjesztési régióból) indul.';
        if (!ACTION_KINDS.has(b.kind) && b.kind !== 'inputPin') return 'A kivételkezelő él a kezelő akcióba (vagy annak bemeneti pinjébe) vezet.';
        return null;
      }
      if (kind === 'objectFlow' && !OBJECT_KINDS.has(a.kind) && !OBJECT_KINDS.has(b.kind)) return 'Az objektumfolyam egyik vége objektumcsomópont (objektum, adattár, pin) legyen.';
      if (a.kind === 'inputPin') return 'A bemeneti pinből nem indulhat él (a kimeneti pinből igen).';
      if (b.kind === 'outputPin') return 'A kimeneti pinbe nem vezethet él (a bemeneti pinbe igen).';
      return null;
    default: return null;
  }
}

// Fajlnevkent hasznalhato alak (Windowson tiltott jelek es foglalt nevek nelkul)
export function safeFileName(s, def) {
  const t = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().replace(/[. ]+$/, '').slice(0, 120);
  if (!t) return def || 'diagram';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(t) ? '_' + t : t;
}
