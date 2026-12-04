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
  note:      { label: 'Megjegyzés', w: 130, h: 60 },
  actor:     { label: 'Szereplő', w: 60, h: 90, fixed: true },
  usecase:   { label: 'Használati eset', w: 130, h: 56 },
  system:    { label: 'Rendszerhatár', w: 320, h: 260, free: true, back: true },
  state:     { label: 'Állapot', w: 120, h: 50 },
  initial:   { label: 'Kezdőpont', w: 24, h: 24, fixed: true },
  final:     { label: 'Végpont', w: 28, h: 28, fixed: true },
  choice:    { label: 'Döntés', w: 36, h: 36, fixed: true },
  bar:       { label: 'Fork/Join sáv', w: 90, h: 8, free: true },
  lifeline:  { label: 'Életvonal', w: 110, h: 36 },
  fragment:  { label: 'Fragmens', w: 300, h: 150, free: true, back: true },
  action:    { label: 'Akció', w: 120, h: 50 },
  decision:  { label: 'Döntés/Összefuttatás', w: 36, h: 36, fixed: true },
  flowfinal: { label: 'Folyamat vége', w: 28, h: 28, fixed: true },
  object:    { label: 'Objektum', w: 110, h: 44 },
  swimlane:  { label: 'Sáv (partíció)', w: 260, h: 420, free: true, back: true }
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
  sync:          { label: 'Szinkron üzenet' },
  async:         { label: 'Aszinkron üzenet' },
  reply:         { label: 'Válasz' },
  create:        { label: 'Létrehozás' },
  noteLink:      { label: 'Megjegyzés-kapcsolat' }
};

// Diagramtipusonkenti paletta
export const PALETTE = {
  class: {
    nodes: ['class', 'interface', 'enum', 'note'],
    edges: ['association', 'aggregation', 'composition', 'generalization', 'realization', 'dependency', 'noteLink']
  },
  usecase: {
    nodes: ['actor', 'usecase', 'system', 'note'],
    edges: ['association', 'include', 'extend', 'generalization', 'noteLink']
  },
  state: {
    nodes: ['state', 'initial', 'final', 'choice', 'bar', 'note'],
    edges: ['transition', 'noteLink']
  },
  sequence: {
    nodes: ['lifeline', 'fragment', 'note'],
    edges: ['sync', 'async', 'reply', 'create', 'noteLink']
  },
  activity: {
    nodes: ['action', 'initial', 'final', 'flowfinal', 'decision', 'bar', 'object', 'swimlane', 'note'],
    edges: ['flow', 'noteLink']
  }
};

// Azonos csoportba tartozo fajtak (a tulajdonsagpanelen at cserelhetok)
export const KIND_GROUPS = [['class', 'interface', 'enum'], ['initial', 'final', 'flowfinal']];

let counter = 0;
export function uid() {
  counter += 1;
  return 'n' + Date.now().toString(36) + counter.toString(36) + Math.floor(Math.random() * 1296).toString(36);
}

export function newProject(name) {
  return { format: 'sztt-uml-studio', version: 1, name: name || 'Névtelen projekt', diagrams: [] };
}

export function newDiagram(type, name) {
  return { id: uid(), type, name: name || TYPE_NAMES[type], nodes: [], edges: [], style: type === 'sequence' ? 'straight' : 'ortho', grid: true, activations: true };
}

export function uniqueName(diag, base) {
  const used = new Set(diag.nodes.map(n => n.name));
  let i = 1;
  while (used.has(base + i)) i += 1;
  return base + i;
}

const NAME_BASE = {
  class: 'Osztály', interface: 'Interfész', enum: 'Enum', actor: 'Szereplő', usecase: 'Esemény', state: 'Állapot',
  lifeline: 'objektum', action: 'Akció', object: 'Objektum', system: 'Rendszer', swimlane: 'Szereplő', decision: '', choice: ''
};

export function makeNode(diag, kind, x, y) {
  const def = NODE_KINDS[kind];
  const n = { id: uid(), kind, x: Math.round(x), y: Math.round(y), w: def.w, h: def.h, name: '' };
  if (NAME_BASE[kind] !== undefined) n.name = NAME_BASE[kind] === '' ? '' : uniqueName(diag, NAME_BASE[kind]);
  if (kind === 'class') { n.attrs = ''; n.ops = ''; n.abstract = false; n.stereotype = ''; }
  if (kind === 'interface') { n.attrs = ''; n.ops = ''; n.stereotype = ''; }
  if (kind === 'enum') { n.attrs = ''; n.stereotype = ''; }
  if (kind === 'note') { n.text = 'Megjegyzés'; }
  if (kind === 'state') { n.text = ''; }
  if (kind === 'fragment') { n.operator = 'alt'; n.guard = ''; n.name = ''; }
  if (kind === 'system') n.name = 'Rendszer';
  return n;
}

export function makeEdge(kind, from, to) {
  const e = { id: uid(), kind, from, to, label: '', srcMult: '', tgtMult: '', srcRole: '', tgtRole: '', navigable: false, wps: [] };
  return e;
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
      str(n, ['name', 'attrs', 'ops', 'text', 'stereotype', 'guard', 'operator']);
    });
    d.edges.forEach((e, i) => {
      e.id = e.id || uid();
      if (!EDGE_KINDS[e.kind]) throw new Error('Ismeretlen kapcsolatfajta: ' + e.kind);
      e.wps = Array.isArray(e.wps) ? e.wps.filter(q => q && num(q.x) && num(q.y)) : [];
      if (d.type === 'sequence' && e.kind !== 'noteLink' && !num(e.y)) e.y = 110 + i * 48;
      else if (e.y !== undefined && !num(e.y)) delete e.y;
      str(e, ['label', 'srcMult', 'tgtMult', 'srcRole', 'tgtRole']);
    });
    // a nem letezo elemre mutato kapcsolat nem rajzolhato ki es nem is torolheto: kimarad
    const n0 = d.edges.length;
    d.edges = d.edges.filter(e => ids.has(e.from) && ids.has(e.to));
    fixed += n0 - d.edges.length;
  }
  return p;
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
  const isNote = n => n.kind === 'note';
  if (kind === 'noteLink') {
    if (isNote(a) === isNote(b)) return 'A megjegyzés-kapcsolat egy megjegyzést és egy másik elemet köt össze.';
    return null;
  }
  if (isNote(a) || isNote(b)) return 'Megjegyzéshez csak megjegyzés-kapcsolat húzható.';
  const back = n => NODE_KINDS[n.kind].back;
  if (back(a) || back(b)) return 'Keretet (rendszerhatár, sáv, fragmens) nem lehet összekötni.';
  const self = a.id === b.id;
  switch (diagType) {
    case 'class':
      if (['generalization', 'realization'].includes(kind) && self) return 'Önmagára nem lehet öröklést húzni.';
      if (kind === 'realization' && b.kind !== 'interface') return 'A megvalósítás célja csak interfész lehet.';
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
      return null;
    case 'sequence':
      if (a.kind !== 'lifeline' || b.kind !== 'lifeline') return 'Üzenet csak életvonalak között küldhető.';
      return null;
    case 'activity':
      if (b.kind === 'initial') return 'A kezdőpontba nem vezethet él.';
      if (a.kind === 'final' || a.kind === 'flowfinal') return 'A végpontból nem indulhat él.';
      if (self) return 'Önmagába nem vezethet vezérlési él.';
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
