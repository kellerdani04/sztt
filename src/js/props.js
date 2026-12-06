// Tulajdonsagok ablak (dupla kattintasra, mint a Modelio-ban): a kijelolt elem / el / diagram szerkesztese.
import { h, toast, showDialog } from './ui.js';
import { NODE_KINDS, EDGE_KINDS, KIND_GROUPS, PALETTE, TYPE_NAMES, fillAttrTypes, canConnect } from './model.js';

const OPERATORS = ['alt', 'opt', 'loop', 'par', 'break', 'critical', 'neg', 'ref'];
const NAME_KINDS = new Set(['class', 'interface', 'enum', 'usecase', 'actor', 'state', 'action', 'object', 'lifeline', 'system', 'swimlane', 'decision', 'choice']);

const FIELDS = 'input,textarea,select,button';

// az eppen nyitott tulajdonsagablak (egyszerre legfeljebb egy)
let open = null;
// (ha az ablakot kivulrol vettek ki a dokumentumbol, mar nem szamit nyitottnak)
const alive = () => { if (open && !open.box.isConnected) open = null; return open; };
export function propsOpen() { return !!alive(); }
export function propsBox() { return alive() ? open.box : null; }

// Megnyitas a jelenlegi kijelolesre (ures kijeloles: a diagram beallitasai)
export function openProps(app) {
  if (!app.diag) return;
  if (alive()) open.close();
  const box = h('div', { id: 'props', class: 'props' }), titleEl = h('span', null, 'Tulajdonságok');
  const d = showDialog({ title: titleEl, content: box, width: 460,
    buttons: [{ label: 'Bezárás', primary: true }],
    onClose: () => { if (open && open.box === box) open = null; app.editor.svg.focus({ preventScroll: true }); } });
  d.dlg.classList.add('props-dlg');
  open = { box, titleEl, close: d.close, key: null };
  draw(app, box, titleEl);
  box._key = keyOf(app);
  open.key = box._key;
  // az elso szerkesztheto mezo kapja a fokuszt (a nev, ha van)
  const first = box.querySelector('input[type=text],textarea,input[type=number]');
  setTimeout(() => { if (first && first.isConnected) { first.focus(); if (first.select && first.tagName === 'INPUT') first.select(); } }, 20);
}
export function closeProps() { if (alive()) open.close(); }

const keyOf = app => app.diag ? app.diag.id + '|' + [...app.editor.sel].sort().join(',') : '';

// Frissites (pl. visszavonas vagy fajtavaltas utan); ha az ablak targya megszunt, az ablak bezarul
export function refreshOpenProps(app) {
  if (!alive()) return;
  if (keyOf(app) !== open.key) { open.close(); return; }
  renderProps(app, open.box, open.titleEl);
}
// Ujrarajzolas ugy, hogy az ugyanahhoz az elemhez tartozo mezo fokusza es kurzora megmaradjon
export function renderProps(app, box, titleEl) {
  const a = document.activeElement, inside = !!a && a !== box && box.contains(a);
  const i = inside ? [...box.querySelectorAll(FIELDS)].indexOf(a) : -1, tag = inside ? a.tagName : '';
  let pos = null;
  if (inside) {
    try { pos = [a.selectionStart, a.selectionEnd]; } catch (e) { /* nincs kurzor */ }
    a.blur();   // a begepelt szoveg elobb a modellbe kerul (kulonben a csere kozben futna le a valtozasesemeny)
  }
  const key = keyOf(app);
  const same = box._key === key;
  box._key = key;
  draw(app, box, titleEl);
  if (!same || i < 0) return;
  const b = box.querySelectorAll(FIELDS)[i];
  if (!b || b.tagName !== tag) return;
  b.focus({ preventScroll: true });
  try { if (pos && pos[0] !== null) b.setSelectionRange(pos[0], pos[1]); } catch (e) { /* nincs kurzor */ }
}

function draw(app, box, titleEl) {
  box.replaceChildren();
  const ed = app.editor, diag = app.diag;
  if (!diag) return;
  // a kijelolest megszunteto / lecserelo gombok utan az ablak bezarul
  const andClose = f => () => { closeProps(); f(); };
  const nodes = ed.selectedNodes(), edges = ed.selectedEdges();
  const live = () => { ed.render(); app.markDirty(); };      // gepeles kozben
  const done = () => app.commit(true);                           // mezobol kilepes
  const row = (label, input, hint) => h('div', { class: 'prow' }, h('label', null, label), input, hint ? h('div', { class: 'hint' }, hint) : null);
  const text = (obj, key, ph) => h('input', { type: 'text', value: obj[key] || '', placeholder: ph || '', oninput: e => { obj[key] = e.target.value; live(); }, onchange: done });
  const area = (obj, key, rows, ph, fix) => h('textarea', { rows: rows || 4, spellcheck: 'false', placeholder: ph || '', oninput: e => { obj[key] = e.target.value; live(); },
    onchange: e => { if (fix) { obj[key] = e.target.value = fix(e.target.value); live(); } done(); } }, obj[key] || '');
  const check = (obj, key, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!obj[key], onchange: e => { obj[key] = e.target.checked; ed.render(); app.markDirty(); done(); } }), label);
  const select = (cur, options, onPick) => h('select', { onchange: e => { onPick(e.target.value); } }, options.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));

  if (nodes.length + edges.length === 0) {
    titleEl.textContent = 'Diagram: ' + diag.name;
    box.append(...[
      row('Név', (() => {
        const was = diag.name, t = text(diag, 'name');
        t.addEventListener('change', () => { if (!diag.name.trim()) { diag.name = was.trim() || TYPE_NAMES[diag.type]; t.value = diag.name; toast('A diagram neve nem lehet üres.', true); live(); done(); } });
        return t;
      })()),
      row('Típus', h('div', { class: 'static' }, TYPE_NAMES[diag.type])),
      diag.type === 'sequence' ? null : row('Vonalstílus', select(diag.style, [['ortho', 'Derékszögű'], ['straight', 'Egyenes (törésponttal)']], v => { diag.style = v; ed.render(); app.markDirty(); done(); })),
      row('Megjelenítés', h('div', null, check(diag, 'grid', 'Rács és igazítás'), diag.type === 'sequence' ? check(diag, 'activations', 'Aktivációs sávok') : null)),
      h('div', { class: 'info' }, `${diag.nodes.length} elem, ${diag.edges.length} kapcsolat.`),
      h('div', { class: 'hint' }, 'Elem vagy kapcsolat tulajdonságai: dupla kattintás rajta (vagy kijelölés után Enter). Átnevezés: F2.')
    ].filter(Boolean));
    return;
  }
  if (nodes.length + edges.length > 1) {
    titleEl.textContent = 'Kijelölés';
    box.append(h('div', { class: 'info' }, `${nodes.length} elem, ${edges.length} kapcsolat kijelölve.`));
    if (nodes.length > 1) {
      const b = (label, mode) => h('button', { class: 'btn small', type: 'button', onclick: () => ed.align(mode) }, label);
      box.append(row('Igazítás', h('div', { class: 'btnrow' }, b('Balra', 'left'), b('Középre ↔', 'hcenter'), b('Jobbra', 'right'), b('Felülre', 'top'), b('Középre ↕', 'vcenter'), b('Alulra', 'bottom'), b('Egyenletesen ↔', 'hspread'), b('Egyenletesen ↕', 'vspread'))));
    }
    box.append(h('button', { class: 'btn danger', type: 'button', onclick: andClose(() => ed.deleteSelection()) }, 'Kijelöltek törlése'));
    return;
  }

  if (nodes.length === 1) {
    const n = nodes[0];
    titleEl.textContent = NODE_KINDS[n.kind].label;
    const group = KIND_GROUPS.find(g => g.includes(n.kind));
    if (group && !(diag.type === 'state' && ['initial', 'final'].includes(n.kind) && false)) {
      const opts = group.filter(k => (PALETTE[diag.type].nodes.includes(k)) || k === n.kind).map(k => [k, NODE_KINDS[k].label]);
      if (opts.length > 1) box.append(row('Fajta', select(n.kind, opts, v => {
        // a fajtavaltas nem tehet szabalytalanna meglevo kapcsolatot
        const was = n.kind, at = id => diag.nodes.find(x => x.id === id), errOf = e => { const p = at(e.from), q = at(e.to); return p && q ? canConnect(diag.type, e.kind, p, q) : null; };
        const ok = diag.edges.filter(e => (e.from === n.id || e.to === n.id) && !errOf(e));
        n.kind = v;
        const bad = ok.map(errOf).find(Boolean);
        n.kind = was;
        if (bad) { toast('A meglévő kapcsolatok miatt nem váltható át: ' + bad, true); app.refreshProps(); return; }
        switchKind(n, v); ed.render(); app.markDirty(); done(); app.refreshProps();
      })));
    }
    if (NAME_KINDS.has(n.kind)) box.append(row(n.kind === 'lifeline' ? 'Név (objektum : Típus)' : (n.kind === 'decision' || n.kind === 'choice') ? 'Felirat' : 'Név', text(n, 'name')));
    if (['class', 'interface', 'enum'].includes(n.kind)) {
      if (n.kind === 'class') box.append(row('Absztrakt?', select(n.abstract ? 'abstract' : 'concrete', [['concrete', 'Osztály'], ['abstract', 'Absztrakt osztály']], v => { n.abstract = v === 'abstract'; ed.render(); app.markDirty(); done(); })));
      if (n.kind === 'class') box.append(row('Sztereotípia', text(n, 'stereotype', 'pl. entity')));
      box.append(row(n.kind === 'enum' ? 'Literálok' : 'Attribútumok', area(n, 'attrs', 5, n.kind === 'enum' ? 'PIROS\nZOLD' : '- nev : String\n- kor : int', n.kind === 'enum' ? null : fillAttrTypes),
        n.kind === 'enum' ? 'Soronként egy literál.' : 'Soronként egy tag: láthatóság (+ - # ~), név, : típus. Típus nélkül String lesz.'));
      if (n.kind !== 'enum') box.append(row('Műveletek', area(n, 'ops', 5, '+ szamol(a : int) : int'), 'Soronként egy művelet.'));
    }
    if (n.kind === 'state') box.append(row('Belső tevékenységek', area(n, 'text', 3, 'entry / init()\ndo / feldolgoz()\nexit / takarit()'), 'Soronként egy sor, az állapot alsó részében jelenik meg.'));
    if (n.kind === 'note') box.append(row('Szöveg', area(n, 'text', 5)));
    if (n.kind === 'fragment') {
      box.append(row('Operátor', select(n.operator || 'alt', OPERATORS.map(o => [o, o]), v => { n.operator = v; ed.render(); app.markDirty(); done(); })));
      box.append(row('Őrfeltétel', text(n, 'guard', 'pl. x > 0')));
    }
    if (NODE_KINDS[n.kind].free) {
      const num = (key) => h('input', { type: 'number', min: 8, step: 10, value: Math.round(n[key]), oninput: e => { const v = Math.max(8, +e.target.value || 8); n[key] = v; if (key === 'w') n.minW = v; else n.minH = v; live(); }, onchange: done });
      box.append(row('Szélesség', num('w')), row('Magasság', num('h')));
    }
    box.append(h('div', { class: 'btnrow' },
      h('button', { class: 'btn small', type: 'button', onclick: andClose(() => ed.duplicate()) }, 'Duplikálás'),
      h('button', { class: 'btn small danger', type: 'button', onclick: andClose(() => ed.deleteSelection()) }, 'Törlés')));
    return;
  }

  const e = edges[0];
  titleEl.textContent = EDGE_KINDS[e.kind].label;
  const a = app.diag.nodes.find(x => x.id === e.from), b = app.diag.nodes.find(x => x.id === e.to);
  const kinds = PALETTE[diag.type].edges.filter(k => k === e.kind || (a && b && !canConnect(diag.type, k, a, b)));
  box.append(row('Fajta', select(e.kind, kinds.map(k => [k, EDGE_KINDS[k].label]), v => { e.kind = v; ed.render(); app.markDirty(); done(); app.refreshProps(); })));
  box.append(h('div', { class: 'info' }, `${a ? a.name || NODE_KINDS[a.kind].label : '?'}  →  ${b ? b.name || NODE_KINDS[b.kind].label : '?'}`));
  if (e.kind !== 'noteLink') box.append(row(diag.type === 'sequence' ? 'Üzenet' : diag.type === 'class' ? 'Név' : 'Felirat', text(e, 'label', diag.type === 'state' ? 'esemény [őr] / akció' : diag.type === 'activity' ? '[feltétel]' : '')));
  if (diag.type === 'class' && ['association', 'aggregation', 'composition'].includes(e.kind)) {
    box.append(row('Multiplicitás (kezdő)', text(e, 'srcMult', 'pl. 1')), row('Multiplicitás (cél)', text(e, 'tgtMult', 'pl. 0..*')),
      row('Szerepnév (kezdő)', text(e, 'srcRole')), row('Szerepnév (cél)', text(e, 'tgtRole')),
      row('Irány', check(e, 'navigable', 'Navigálható a cél felé (nyíl)')));
  }
  if (diag.type === 'class' && e.kind === 'dependency') { /* felirat elég */ }
  if (diag.type === 'sequence' && e.kind !== 'noteLink') {
    const y = h('input', { type: 'number', step: 10, min: 70, value: Math.round(e.y || 100), oninput: ev => { e.y = Math.max(70, +ev.target.value || 70); live(); }, onchange: done });
    box.append(row('Függőleges pozíció', y, 'Az üzenetek sorrendjét a pozíció adja; húzással is mozgathatók.'));
  }
  const btns = h('div', { class: 'btnrow' },
    h('button', { class: 'btn small', type: 'button', onclick: () => { const err = a && b && !canConnect(diag.type, e.kind, a, b) ? canConnect(diag.type, e.kind, b, a) : null; if (err) { toast(err, true); return; } [e.from, e.to] = [e.to, e.from]; (e.wps || []).reverse(); [e.srcMult, e.tgtMult] = [e.tgtMult, e.srcMult]; [e.srcRole, e.tgtRole] = [e.tgtRole, e.srcRole]; ed.render(); app.markDirty(); done(); app.refreshProps(); } }, 'Irány megfordítása'),
    ...(e.wps && e.wps.length ? [h('button', { class: 'btn small', type: 'button', onclick: () => { e.wps = []; ed.render(); app.markDirty(); done(); app.refreshProps(); } }, 'Töréspontok törlése')] : []),
    h('button', { class: 'btn small danger', type: 'button', onclick: andClose(() => ed.deleteSelection()) }, 'Törlés'));
  box.append(btns);
}

function switchKind(n, k) {
  n.kind = k;
  const def = NODE_KINDS[k];
  if (k === 'class' || k === 'interface') { n.attrs = n.attrs || ''; n.ops = n.ops || ''; }
  if (k === 'enum') n.attrs = n.attrs || '';
  if (k !== 'class') n.abstract = false;
  n.minW = 0; n.minH = 0;
  n.w = def.w; n.h = def.h;
}
