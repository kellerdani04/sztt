// UML Studio - alkalmazas: projekt, fajlok, paletta, fa, fulek, parancsok, billentyuk.
import { TYPE_NAMES, TYPE_ORDER, NODE_KINDS, EDGE_KINDS, PALETTE, newProject, newDiagram, normalizeProject, repairedCount, safeFileName, History, interruptProblem, addReply, pairReplies, hasOwnRoute, resetRoute } from './model.js';
import { Editor } from './editor.js';
import { openProps, refreshOpenProps, propsBox, propsOpen, closeProps, messageProblem } from './props.js';
import { projectTypes, memberErrors, splitInstance, findClassifier } from './members.js';
import { diagramToSVG, setDarkColors, setRefResolver } from './render.js';
import { validateProject } from './validate.js';
import { exportXMI, importXMI } from './xmi.js';
import { relayout } from './layout.js';
import { toDSL, parseDSL } from './dsl.js';
import { describeDialog, SAMPLE_DSL } from './describe.js';
import { ICONS } from './icons.js';
import { h, showDialog, confirmBox, promptBox, toast, contextMenu } from './ui.js';

window.__errors = [];
window.addEventListener('error', e => window.__errors.push(String(e.message)));
window.addEventListener('unhandledrejection', e => window.__errors.push(String(e.reason)));

const $ = id => document.getElementById(id);
const CHIP = { class: 'C', usecase: 'U', state: 'S', sequence: 'Q', activity: 'A' };
const AUTOSAVE = 'uml-studio-autosave';

// ---------------------------------------------------------------- bongeszos tartalek (fejlesztes / teszt)
function browserShim() {
  const dl = (name, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  return {
    isElectron: false,
    openFile: () => new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.umlproj,.json,.xmi,.uml';
      i.onchange = () => { const f = i.files[0]; if (!f) return res(null); f.text().then(t => res({ path: f.name, text: t })); };
      i.click();
    }),
    readFile: async () => null,
    saveFile: async (p, text, suggest) => { const name = p || (suggest || 'diagram') + '.umlproj'; dl(name, new Blob([text], { type: 'application/json' })); return name; },
    exportFile: async ({ kind, name, data }) => {
      const ext = kind;
      if (kind === 'png') { const b = await (await fetch(data)).blob(); dl(name + '.png', b); }
      else dl(name + '.' + (kind === 'pdf' ? 'svg' : ext), new Blob([data], { type: 'text/plain' }));
      return name;
    },
    getSettings: async () => { try { return JSON.parse(localStorage.getItem('uml-settings') || '{}'); } catch (e) { return {}; } },
    setSettings: async s => { localStorage.setItem('uml-settings', JSON.stringify(s)); return true; },
    aiStatus: async () => ({ provider: 'none', local: false, searched: [] }),
    aiComplete: async () => ({ ok: false, error: 'Az AI-hívás csak az asztali alkalmazásban érhető el.' }),
    setTheme: async t => { applyTheme(t === 'dark'); }, setDirty: () => {}, appInfo: async () => ({ version: 'web', electron: '-', platform: navigator.platform }),
    onMenu: () => {}
  };
}
const native = window.native || browserShim();
if (!window.native) window.native = native;

// ---------------------------------------------------------------- vilagos / sotet megjelenes (a fo folyamat nativeTheme-jet koveti)
const isDark = () => document.documentElement.dataset.theme === 'dark';
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  setDarkColors(dark);
  const b = $('btnTheme');
  if (b) { b.textContent = dark ? '☀' : '☾'; b.title = dark ? 'Váltás világos megjelenésre' : 'Váltás sötét megjelenésre'; b.setAttribute('aria-label', b.title); }
  if (app.editor && app.diag) app.editor.render();
}

// ---------------------------------------------------------------- allapot
export const app = {
  project: null, diag: null, editor: null, history: null, path: null, dirty: false, expanded: new Set(), clipboardOk: true,
  // a fulsoron megnyitott diagramok (a tobbi csak a modellfaban latszik)
  tabs: [],

  get diagType() { return this.diag ? this.diag.type : 'class'; },

  markDirty() { if (!this.dirty) { this.dirty = true; native.setDirty(true); } this.updateTitle(); clearTimeout(this._as); this._as = setTimeout(() => this.autosave(), 300); },
  // a folyamatban levo szerkesztesek (helyben atnevezes, tulajdonsagmezo) atvezetese a modellbe; a mezo fokusza megmarad
  flushEdits(fields) {
    this.editor.commitInline();
    if (!fields) return;
    const box = propsBox(), a = document.activeElement;
    if (!box || !a || !box.contains(a) || !/^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    const i = [...box.querySelectorAll('input,textarea')].indexOf(a);
    let pos = null; try { pos = a.selectionStart; } catch (e) { /* number mezo */ }
    a.blur();
    const b = [...box.querySelectorAll('input,textarea')][i];
    if (b) { b.focus(); try { if (pos !== null) b.setSelectionRange(pos, pos); } catch (e) { /* number mezo */ } }
  },
  // 'defer': mezobol kilepeskor a panelek csak a kattintas / fokuszvaltas utan rajzolodnak ujra,
  // kulonben eltunne az elem, amire a felhasznalo eppen kattint
  commit(defer) {
    clearTimeout(this._nt); this._nt = 0;
    const isNew = this.history.commit(this.project);
    this.syncDirty();
    const panels = () => { this.refreshTree(); this.refreshTabs(); this.refreshProps(); this.refreshChecks(); };
    if (defer || this._down) {
      clearTimeout(this._rt); this._late = panels;
      if (!this._down) this._rt = setTimeout(() => this.runLate(), 0);
    } else { this._late = null; panels(); }
    this.updateButtons();
    if (isNew) this.autosave();
  },
  runLate() { clearTimeout(this._rt); const f = this._late; this._late = null; if (f) f(); },
  // az epp kesobbre halasztott nyilas mozgatas rogzitese
  flushNudge() { if (this._nt) this.commit(); },
  // nem mentett-e a projekt: a mentett allapothoz kepest (visszavonassal is visszaterhet hozza)
  syncDirty() {
    if (this.history.current() !== this.saved) { this.markDirty(); return; }
    if (this.dirty) { this.dirty = false; native.setDirty(false); this.updateTitle(); this.autosave(); }
  },
  autosave() {
    clearTimeout(this._as);
    try { localStorage.setItem(AUTOSAVE, JSON.stringify({ project: this.project, path: this.path, active: this.diag && this.diag.id, tabs: this.tabs, dirty: this.dirty })); this._asErr = false; } catch (e) {
      if (!this._asErr) { this._asErr = true; toast('Az automatikus mentés nem sikerült (betelt a tárhely). Ments kézzel: Ctrl+S.', true); }
    }
  },
  updateTitle() {
    const base = this.path ? this.path.split(/[\\/]/).pop() : 'nincs mentve';
    document.title = (this.dirty ? '● ' : '') + this.project.name + ' (' + base + ') – UML Studio';
  },
  updateButtons() {
    $('btnUndo').disabled = !this.history.canUndo(); $('btnRedo').disabled = !this.history.canRedo();
    $('btnGrid').classList.toggle('on', !!(this.diag && this.diag.grid));
    const seq = this.diag && this.diag.type === 'sequence';
    $('btnStyle').style.display = seq ? 'none' : '';
    $('btnStyle').textContent = 'Vonal: ' + (this.diag && this.diag.style === 'straight' ? 'egyenes' : 'derékszögű');
    this.updateHint();
  },
  updateHint() {
    const hint = $('hint');
    if (this.diag && !this.diag.nodes.length) {
      hint.className = 'show';
      hint.replaceChildren(h('h2', null, TYPE_NAMES[this.diag.type]),
        h('div', null, 'Válassz elemet a bal oldali palettáról, és kattints a vászonra. Elemek összekötése: válaszd a kapcsolat típusát, majd kattints a két elemre.'),
        h('button', { class: 'btn primary', onclick: () => runCommand('describe') }, 'Diagram leírásból…'),
        h('button', { class: 'btn', onclick: () => loadSample() }, 'Minta projekt betöltése'));
    } else hint.className = '';
  },

  setProject(p, path, activeId, tabs) {
    // ha az uj projekt nem jelenitheto meg, minden marad a regiben
    const old = { project: this.project, path: this.path, dirty: this.dirty, history: this.history, expanded: this.expanded, diag: this.diag, saved: this.saved, tabs: this.tabs };
    const views = this.editor.views;
    try {
      clearTimeout(this._nt); this._nt = 0;
      this.editor.cancelInline(false); this.editor.views = new Map(); this.editor.diag = null;
      this.project = p; this.path = path || null; this.dirty = false;
      if (!p.diagrams.length) p.diagrams.push(newDiagram('class', 'Osztálydiagram'));
      this.history = new History(p); this.saved = this.history.current();
      this.expanded = new Set();
      // megnyitaskor csak az aktiv diagram (es a korabban nyitva hagyott fulek) kerul a fulsorra
      this.tabs = Array.isArray(tabs) ? tabs.filter(id => p.diagrams.some(d => d.id === id)) : [];
      this.openDiagram(activeId && p.diagrams.find(d => d.id === activeId) ? activeId : p.diagrams[0].id);
    } catch (e) {
      Object.assign(this, old); this.editor.views = views;
      if (old.diag) this.openDiagram(old.diag.id);
      throw e;
    }
    native.setDirty(false);
    this.updateTitle(); this.updateButtons(); this.autosave();
  },
  openDiagram(id) {
    this.flushNudge();
    const d = this.project.diagrams.find(x => x.id === id) || this.project.diagrams[0];
    this.diag = d; this.expanded.add(d.id);
    if (!this.tabs.includes(d.id)) this.tabs.push(d.id);
    this.editor.setDiagram(d);
    this.refreshPalette(); this.refreshTree(); this.refreshTabs(); this.refreshProps(); this.refreshChecks(); this.updateButtons(); this.updateStatus();
    clearTimeout(this._as); this._as = setTimeout(() => this.autosave(), 300);   // az utoljara nezett ful megjegyzese
  },
  // visszavonas / ujra: a teljes projekt cserelodik
  restore(p, what) {
    if (!p) return;
    const activeId = this.diag && this.diag.id, old = new Map(this.project.diagrams.map(d => [d.id, d]));
    // ha a valtozas egy masik diagramon volt, azt mutatja (kulonben lathatatlanul valtozna meg)
    const text = d => JSON.stringify([d.name, d.nodes.map(({ w, h, ...n }) => n), d.edges, d.style, d.grid, d.activations, d.autoReply, d.hops]);
    const diff = p.diagrams.filter(d => old.has(d.id) && text(old.get(d.id)) !== text(d));
    const added = p.diagrams.filter(d => !old.has(d.id));
    const removed = [...old.values()].filter(d => !p.diagrams.some(x => x.id === d.id));
    const active = p.diagrams.find(x => x.id === activeId);
    const other = active && diff.length && !diff.includes(active) ? diff[0] : null;
    this.project = p;
    const d = other || active || p.diagrams[0];
    // a visszahozott diagram ujra a fulsorra kerul, a megszunt lekerul rola
    this.tabs = this.tabs.filter(id => p.diagrams.some(x => x.id === id));
    for (const x of [...added, d]) if (!this.tabs.includes(x.id)) this.tabs.push(x.id);
    this.diag = d; this.expanded.add(d.id);
    this.editor.setDiagram(d, d.id === activeId);
    this.syncDirty(); this.refreshPalette(); this.refreshTree(); this.refreshTabs(); this.refreshProps(); this.refreshChecks(); this.updateButtons(); this.updateStatus(); this.updateTitle(); this.autosave();
    const q = x => '„' + x.name + '”';
    if (other) toast(what + ' itt: ' + q(other));
    else if (added.length) toast(what + ': újra megvan a(z) ' + q(added[0]) + ' diagram.');
    else if (removed.length) toast(what + ': eltűnt a(z) ' + q(removed[0]) + ' diagram.');
  },
  undo() {
    if (this.editor.drag && this.editor.drag.kind !== 'pan') { this.editor.cancelDrag(); return; }
    this.editor.cancelInline(false); this.flushEdits(true); this.flushNudge();
    this.restore(this.history.undo(), 'Visszavonva');
  },
  redo() { if (this.editor.cancelDrag()) return; this.flushEdits(true); this.flushNudge(); this.restore(this.history.redo(), 'Újra végrehajtva'); },

  addDiagramObject(d) {
    this.project.diagrams.push(d);
    this.commit();
    this.openDiagram(d.id);
    this.editor.fit();
  },
  async newDiagramDialog() {
    let type = this.diag ? this.diag.type : 'class';
    const nameIn = h('input', { type: 'text', class: 'full', value: TYPE_NAMES[type] });
    const list = h('div', { style: { display: 'grid', gap: '6px', marginBottom: '8px' } });
    const draw = (focus) => {
      list.replaceChildren(...TYPE_ORDER.map(t => h('label', { class: 'check', style: { padding: '6px 8px', border: '1px solid var(--line)', borderRadius: '6px', cursor: 'pointer', background: t === type ? 'var(--sel)' : 'var(--field)' } },
        h('input', { type: 'radio', name: 'dtype', checked: t === type, onchange: () => { type = t; nameIn.value = TYPE_NAMES[t]; draw(true); } }), TYPE_NAMES[t])));
      if (focus) list.querySelector('input:checked').focus();
    };
    draw();
    setTimeout(() => { nameIn.focus(); nameIn.select(); }, 20);
    await new Promise(res => showDialog({ title: 'Új diagram', width: 400, content: [list, h('label', null, 'Név'), nameIn],
      buttons: [{ label: 'Mégse', value: null }, { label: 'Létrehozás', primary: true, onClick: () => {
        const d = newDiagram(type, nameIn.value.trim() || TYPE_NAMES[type]);
        this.addDiagramObject(d);
        return true;
      } }], onClose: res }));
  },
  async renameDiagram(d) {
    d = d || this.diag;
    const n = await promptBox('Diagram átnevezése', d.name, 'Új név');
    if (n) { d.name = n; this.commit(); }
  },
  async deleteDiagram(d) {
    d = d || this.diag;
    if (this.project.diagrams.length === 1) { toast('Az utolsó diagram nem törölhető.', true); return; }
    if (!(await confirmBox('Törlöd a(z) „' + d.name + '” diagramot?', 'Törlés', 'A művelet visszavonható (Ctrl+Z).'))) return;
    const i = this.project.diagrams.indexOf(d), ti = this.tabs.indexOf(d.id);
    this.project.diagrams.splice(i, 1);
    if (ti >= 0) this.tabs.splice(ti, 1);
    const near = this.tabs.length ? this.project.diagrams.find(x => x.id === this.tabs[Math.min(Math.max(ti, 0), this.tabs.length - 1)]) : null;
    const next = d === this.diag ? near || this.project.diagrams[Math.min(i, this.project.diagrams.length - 1)] : this.diag;
    this.expanded.delete(d.id);
    this.openDiagram(next.id);
    this.commit();
  },
  // ful bezarasa: a diagram megmarad a projektben (a modellfabol ujra megnyithato)
  closeTab(id) {
    id = id || (this.diag && this.diag.id);
    const i = this.tabs.indexOf(id);
    if (i < 0) return;
    if (this.tabs.length === 1) { toast('Ez az egyetlen nyitott diagram. Másikat a bal oldali modellfából nyithatsz meg.'); return; }
    this.flushEdits(true);
    this.tabs.splice(i, 1);
    if (this.diag && this.diag.id === id) this.openDiagram(this.tabs[Math.min(i, this.tabs.length - 1)]);
    else this.refreshTabs();
    this.autosave();
  },
  closeOtherTabs(id) { id = id || this.diag.id; this.tabs = [id]; this.openDiagram(id); this.autosave(); },
  openAllTabs() { for (const d of this.project.diagrams) if (!this.tabs.includes(d.id)) this.tabs.push(d.id); this.refreshTabs(); this.autosave(); },
  duplicateDiagram(d) {
    d = d || this.diag;
    const c = JSON.parse(JSON.stringify(d));
    const ids = new Map();
    c.id = 'd' + Math.random().toString(36).slice(2, 9); c.name = d.name + ' (másolat)';
    for (const n of c.nodes) { const nid = 'n' + Math.random().toString(36).slice(2, 10); ids.set(n.id, nid); n.id = nid; }
    const eids = new Map(c.edges.map(e => [e.id, 'e' + Math.random().toString(36).slice(2, 10)]));
    for (const e of c.edges) { e.id = eids.get(e.id); e.from = ids.get(e.from); e.to = ids.get(e.to); if (e.call) e.call = eids.get(e.call); }
    this.addDiagramObject(c);
  },

  // ------------------------------------------------------------ paneles
  refreshPalette() {
    const box = $('palette');
    box.replaceChildren();
    const t = this.diag.type;
    const tool = this.editor.tool;
    const btn = (key, label, icon, on, onclick) => h('button', { class: 'pbtn' + (on ? ' on' : ''), type: 'button', title: label, onclick }, h('span', { html: '' }), label);
    const mk = (key, label, on, onclick, title) => { const b = h('button', { class: 'pbtn' + (on ? ' on' : ''), type: 'button', title: title || label, onclick }); b.innerHTML = ICONS[key] + ''; b.appendChild(document.createTextNode(label)); return b; };
    box.appendChild(mk('select', 'Kijelölés', tool.type === 'select', () => this.editor.setTool(null), 'Kijelölés (A)'));
    box.appendChild(mk('hand', 'Kéz', tool.type === 'hand', () => this.editor.setTool({ type: 'hand' }), 'Kéz: a vászon húzása (H)'));
    box.appendChild(h('div', { class: 'ptitle' }, 'Elemek'));
    for (const k of PALETTE[t].nodes) box.appendChild(mk(k, NODE_KINDS[k].label, tool.type === 'node' && tool.kind === k, () => this.editor.setTool({ type: 'node', kind: k })));
    box.appendChild(h('div', { class: 'ptitle' }, t === 'sequence' ? 'Üzenetek' : 'Kapcsolatok'));
    for (const k of PALETTE[t].edges) box.appendChild(mk(k, EDGE_KINDS[k].label, tool.type === 'edge' && tool.kind === k, () => this.editor.setTool({ type: 'edge', kind: k })));
    void btn;
  },
  refreshTabs() {
    const box = $('tabs');
    box.replaceChildren();
    const open = this.tabs.map(id => this.project.diagrams.find(d => d.id === id)).filter(Boolean);
    for (const d of open) {
      const tab = h('div', { class: 'tab' + (d === this.diag ? ' active' : ''), title: TYPE_NAMES[d.type] + ' (középső gomb: bezárás)', onclick: () => this.openDiagram(d.id),
        onauxclick: e => { if (e.button === 1) { e.preventDefault(); this.closeTab(d.id); } }, onmousedown: e => { if (e.button === 1) e.preventDefault(); },
        oncontextmenu: e => { e.preventDefault(); this.diagramMenu(e, d); }, ondblclick: () => this.renameDiagram(d) },
        h('span', { class: 'chip' }, CHIP[d.type]), d.name.trim() || TYPE_NAMES[d.type],
        open.length > 1 ? h('span', { class: 'tclose', title: 'Bezárás (a diagram megmarad a projektben)', onclick: e => { e.stopPropagation(); this.closeTab(d.id); } }, '×') : null);
      box.appendChild(tab);
    }
    box.appendChild(h('div', { class: 'tab add', onclick: () => this.newDiagramDialog(), title: 'Új diagram' }, '+ Új diagram'));
  },
  diagramMenu(e, d) {
    const isOpen = this.tabs.includes(d.id);
    contextMenu(e.clientX, e.clientY, [
      isOpen ? { label: 'Bezárás', run: () => this.closeTab(d.id) } : { label: 'Megnyitás', run: () => this.openDiagram(d.id) },
      ...(isOpen && this.tabs.length > 1 ? [{ label: 'Többi bezárása', run: () => this.closeOtherTabs(d.id) }] : []),
      ...(this.tabs.length < this.project.diagrams.length ? [{ label: 'Összes diagram megnyitása', run: () => this.openAllTabs() }] : []),
      '-',
      { label: 'Átnevezés', run: () => this.renameDiagram(d) },
      { label: 'Duplikálás', run: () => this.duplicateDiagram(d) },
      '-',
      { label: 'Törlés', danger: true, run: () => this.deleteDiagram(d) }]);
  },
  refreshTree() {
    const box = $('tree');
    box.replaceChildren();
    const renameProject = async () => { const n = await promptBox('Projekt átnevezése', this.project.name, 'Projektnév'); if (n) { this.project.name = n; this.commit(); this.updateTitle(); } };
    const nameEl = h('div', { class: 'tproj', title: 'Dupla kattintás: átnevezés; jobb kattintás: menü', ondblclick: renameProject,
      oncontextmenu: e => { e.preventDefault(); contextMenu(e.clientX, e.clientY, [{ label: 'Átnevezés', run: renameProject }, { label: 'Összes diagram megnyitása', run: () => this.openAllTabs() }, '-', { label: 'Projekt bezárása', run: () => runCommand('close-project') }]); } }, this.project.name);
    box.appendChild(nameEl);
    for (const d of this.project.diagrams) {
      const open = this.expanded.has(d.id);
      box.appendChild(h('div', { class: 'tnode' + (d === this.diag ? ' active' : ''), oncontextmenu: e => { e.preventDefault(); this.diagramMenu(e, d); },
        onclick: () => { if (d === this.diag) { if (open) this.expanded.delete(d.id); else this.expanded.add(d.id); this.refreshTree(); } else this.openDiagram(d.id); } },
        h('span', { class: 'twist' }, open ? '▾' : '▸'), h('span', { class: 'chip' }, CHIP[d.type]), d.name.trim() || TYPE_NAMES[d.type]));
      if (open) {
        const items = d.nodes.filter(n => NODE_KINDS[n.kind].label && (n.name || n.text || n.kind === 'note'));
        for (const n of items) {
          const label = n.kind === 'note' ? 'Megjegyzés: ' + String(n.text || '').slice(0, 24) : n.kind === 'constraint' ? 'Kényszer: {' + String(n.text || '').slice(0, 24) + '}' : n.name;
          box.appendChild(h('div', { class: 'tnode child' + (d === this.diag && this.editor.sel.has(n.id) ? ' sel' : ''), title: NODE_KINDS[n.kind].label,
            onclick: () => { if (d !== this.diag) this.openDiagram(d.id); this.editor.select([n.id], false); this.refreshProps(); this.refreshTree(); },
            ondblclick: () => { if (d !== this.diag) this.openDiagram(d.id); this.editor.select([n.id], false); this.openProps(); } }, label));
        }
        if (!items.length) box.appendChild(h('div', { class: 'tnode child muted' }, '(üres)'));
      }
    }
  },
  // tulajdonsagok: dupla kattintasra nyilo ablak (nincs allando oldalpanel)
  refreshProps() { refreshOpenProps(this); },
  // Ellenorzes panel: a vasznon jelolt hibak es a modell-szabalyok (validate.js) az osszes diagramra
  checkList() {
    const out = [];
    for (const d of this.project.diagrams) for (const p of this.problems(d, true)) out.push({ diag: d.id, id: p.id, level: 'error', msg: p.msg });
    out.push(...validateProject(this.project));
    return out;
  },
  refreshChecks() {
    if (!this.project) return;
    const list = this.checkList();
    // a vasznon (piros jel) a szabalyhibak is megjelennek; ha valtozott, az aktiv diagram ujrarajzolodik
    const key = d => JSON.stringify(list.filter(x => x.diag === d && x.level === 'error' && x.id).map(x => x.id + x.msg));
    const before = this._ruleKey;
    this._rules = list;
    this._ruleKey = this.diag ? key(this.diag.id) : '';
    if (before !== undefined && before !== this._ruleKey && this.diag && !this._down) this.editor.render();
    const errs = list.filter(x => x.level === 'error').length, warns = list.length - errs;
    const title = $('checkTitle'), box = $('checks');
    title.replaceChildren('Ellenőrzés', list.length ? h('span', { class: 'cnt ' + (errs ? 'err' : 'warn'), title: errs + ' hiba, ' + warns + ' figyelmeztetés' }, String(list.length)) : null);
    box.replaceChildren();
    if (!list.length) { box.appendChild(h('div', { class: 'cok' }, '✓ Nincs talált hiba.')); return; }
    const order = [this.diag && this.diag.id, ...this.project.diagrams.map(d => d.id)];
    for (const did of [...new Set(order)].filter(Boolean)) {
      const d = this.project.diagrams.find(x => x.id === did), items = list.filter(x => x.diag === did);
      if (!d || !items.length) continue;
      items.sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1));
      box.appendChild(h('div', { class: 'cgroup' }, d.name.trim() || TYPE_NAMES[d.type]));
      for (const it of items) box.appendChild(h('div', { class: 'citem ' + it.level, title: 'Kattintás: az elem megmutatása', onclick: () => this.showCheck(it) },
        h('span', { class: 'ico' }, it.level === 'error' ? '!' : 'i'), h('span', null, it.msg)));
    }
  },
  showCheck(it) {
    if (!this.diag || this.diag.id !== it.diag) this.openDiagram(it.diag);
    if (!it.id) return;
    this.editor.select([it.id], false);
    this.editor.reveal(it.id);
    this.refreshTree(); this.updateStatus();
  },
  // a vasznon piros jellel jelolt hibak: ervenytelen osztalytagok, ismeretlen eletvonal-osztaly, nem letezo muveletet hivo uzenet
  problems(diag, own) {
    const out = [];
    // szabalyhibak (validate.js) is a vasznon; a figyelmeztetesek csak az Ellenorzes panelen
    if (!own && this._rules) for (const r of this._rules) if (r.diag === diag.id && r.level === 'error' && r.id) out.push({ id: r.id, msg: r.msg });
    if (diag.type === 'activity') { for (const e of diag.edges) { const m = interruptProblem(diag, e); if (m) out.push({ id: e.id, msg: m }); } return out; }
    if (!this.project || (diag.type !== 'class' && diag.type !== 'sequence')) return out;
    const known = projectTypes(this.project);
    for (const n of diag.nodes) {
      if (diag.type === 'class') {
        const c = memberErrors(n, known).count;
        if (c) out.push({ id: n.id, msg: c + ' hibás tag (dupla kattintás: részletek)' });
      } else if (n.kind === 'lifeline') {
        const t = splitInstance(n.name).type;
        if (t && !known.has(t)) out.push({ id: n.id, msg: 'Ismeretlen osztály: ' + t });
      }
    }
    if (diag.type === 'sequence') for (const e of diag.edges) {
      const m = messageProblem(this.project, e, diag.nodes.find(x => x.id === e.to));
      if (m) out.push({ id: e.id, msg: m });
    }
    if (diag.type === 'sequence') {
      // a megszuntetett eletvonal utan nem johet uzenet
      const gone = new Map();
      for (const e of diag.edges) if (e.kind === 'destroy' && (!gone.has(e.to) || e.y < gone.get(e.to))) gone.set(e.to, e.y || 0);
      for (const e of diag.edges) {
        if (e.kind === 'noteLink' || (e.kind === 'destroy' && gone.get(e.to) === e.y)) continue;
        const dead = [e.from, e.to].find(id => gone.has(id) && (e.y || 0) > gone.get(id));
        if (dead) out.push({ id: e.id, msg: 'Az életvonal (' + (diag.nodes.find(x => x.id === dead) || {}).name + ') ekkor már meg van szüntetve.' });
      }
    }
    return out;
  },
  openProps() { if (!this.diag) return; this.editor.cancelInline(true); this.flushNudge(); openProps(this); },
  // jobb kattintas a vasznon
  canvasMenu(ev) {
    const ed = this.editor, n = ed.sel.size, run = c => () => runCommand(c);
    let items;
    if (!n) items = [{ label: 'Diagram tulajdonságai…', run: () => this.openProps() }, '-', { label: 'Beillesztés', run: run('paste') }, { label: 'Mindent kijelöl', run: run('select-all') }];
    else if (n === 1) {
      const isNode = ed.selectedNodes().length === 1;
      const rot = isNode && ed.canRotate(ed.selectedNodes()[0]) ? [{ label: 'Forgatás 90°', run: () => ed.rotate() }] : [];
      const one = isNode ? ed.selectedNodes()[0] : null;
      if (ed.canAddPart(one)) rot.push({ label: one.kind === 'composite' ? 'Új régió (partíció)' : 'Új operandus', run: () => ed.addPart(one) });
      const call = isNode ? null : ed.selectedEdges()[0];
      if (call && call.kind === 'sync' && call.from !== call.to && !pairReplies(this.diag).has(call.id)) rot.push({ label: 'Válasz hozzáadása', run: () => { addReply(this.diag, call); ed.changed(true); } });
      const own = isNode ? null : ed.selectedEdges()[0];
      if (own && this.diag.type !== 'sequence' && hasOwnRoute(own)) rot.push({ label: 'Útvonal visszaállítása (automatikus)', run: () => { resetRoute(own); ed.changed(true); this.refreshProps(); } });
      if (own && own.labels) rot.push({ label: 'Feliratok visszaállítása a vonalhoz', run: () => { delete own.labels; ed.changed(true); } });
      const ref = one && one.ref && this.project.diagrams.find(d => d.id === one.ref);
      if (ref) rot.push({ label: 'Hivatkozott diagram megnyitása (' + ref.name + ')', run: () => this.openDiagram(ref.id) });
      const cls = one && one.kind === 'lifeline' && splitInstance(one.name).type, hit = cls && findClassifier(this.project, cls);
      if (hit) rot.push({ label: 'Osztály megnyitása (' + cls + ')', run: () => { this.openDiagram(hit.d.id); this.editor.select([hit.n.id], false); this.editor.reveal(hit.n.id); this.refreshTree(); } });
      items = [{ label: 'Tulajdonságok…', run: () => this.openProps() }, { label: 'Átnevezés (F2)', run: () => ed.startInline([...ed.sel][0]) }, ...rot, '-',
        ...(isNode ? [{ label: 'Másolás', run: run('copy') }, { label: 'Kivágás', run: run('cut') }, { label: 'Duplikálás', run: run('duplicate') }, '-'] : []),
        { label: 'Törlés', danger: true, run: run('delete') }];
    } else {
      const al = (label, mode) => ({ label, run: () => ed.align(mode) });
      items = [{ label: 'Tulajdonságok…', run: () => this.openProps() }, '-'];
      if (ed.selectedNodes().length > 1) items.push(al('Igazítás balra', 'left'), al('Igazítás középre ↔', 'hcenter'), al('Igazítás jobbra', 'right'), al('Igazítás felülre', 'top'), al('Igazítás középre ↕', 'vcenter'), al('Igazítás alulra', 'bottom'), al('Elosztás egyenletesen ↔', 'hspread'), al('Elosztás egyenletesen ↕', 'vspread'), '-');
      if (ed.selectedNodes().some(x => ed.canRotate(x))) items.push({ label: 'Forgatás 90°', run: () => ed.rotate() }, '-');
      items.push({ label: 'Másolás', run: run('copy') }, { label: 'Duplikálás', run: run('duplicate') }, { label: 'Kijelöltek törlése', danger: true, run: run('delete') });
    }
    contextMenu(ev.clientX, ev.clientY, items);
  },
  updateStatus() {
    const s = this.editor.sel.size;
    $('statusInfo').textContent = this.diag ? `${this.diag.nodes.length} elem · ${this.diag.edges.length} kapcsolat · ${s ? s + ' kijelölve · dupla kattintás / Enter: tulajdonságok' : 'nincs kijelölés'}` : '';
  },
  setMsg(t) { $('statusMsg').textContent = t; }
};

// ---------------------------------------------------------------- parancsok
async function confirmDiscard() {
  if (!app.dirty) return true;
  return confirmBox('A projektnek vannak nem mentett változtatásai.', 'Eldobás', 'Ha folytatod, a módosítások elvesznek.');
}

function projectText() { return JSON.stringify(app.project, null, 1); }

async function save(as) {
  try {
    app.flushNudge();
    const text = projectText();
    const p = await native.saveFile(as ? null : app.path, text, safeFileName(app.project.name));
    if (!p) return;
    const now = projectText() === text;
    // a mentett allapot: ehhez visszaterve (visszavonassal) a projekt ujra mentettnek szamit
    app.saved = JSON.stringify(JSON.parse(text));
    if (now) app.history.settle(app.project);
    // ha mentes kozben tovabb szerkesztettek, a projekt nem szamit mentettnek
    app.path = p; app.dirty = !now; native.setDirty(app.dirty); app.updateTitle(); app.autosave();
    toast('Mentve: ' + String(p).split(/[\\/]/).pop());
  } catch (e) { toast('Mentési hiba: ' + errText(e), true); }
}
// a fo folyamat hibauzenete a technikai elotag nelkul
function errText(e) {
  const m = String(e && e.message || e).replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^\w*Error:\s*/, '');
  if (/ENOENT/.test(m)) return 'a fájl vagy a mappa nem található.';
  if (/EACCES|EPERM|EROFS/.test(m)) return 'nincs jogosultság a fájlhoz.';
  if (/ENOSPC/.test(m)) return 'nincs elég hely a lemezen.';
  if (/EBUSY/.test(m)) return 'a fájlt egy másik program használja.';
  if (/EISDIR/.test(m)) return 'ez egy mappa, nem fájl.';
  return m;
}
async function openRes(r) {
  if (!r) return;
  // XMI (Modelio, UML2): uj, mentetlen projekt lesz belole (a forrasfajl nem irodik felul)
  if (/^\s*</.test(r.text.replace(/^\uFEFF/, ''))) {
    try {
      const { project, warnings } = importXMI(r.text, String(r.path).split(/[\\/]/).pop().replace(/\.[^.]+$/, ''));
      app.setProject(project, null);
      app.saved = null; app.syncDirty(); app.markDirty();
      app.editor.fit();
      toast('XMI importálva: ' + project.diagrams.length + ' diagram' + (warnings.length ? ' (' + warnings.length + ' elem kihagyva: ' + warnings[0] + ')' : '') + '. Mentés: Ctrl+S.', !!warnings.length);
    } catch (e) { toast('Nem sikerült az XMI beolvasása: ' + errText(e), true); }
    return;
  }
  try {
    const p = normalizeProject(JSON.parse(r.text.replace(/^﻿/, '')));
    const rep = repairedCount();
    app.setProject(p, r.path);
    if (rep) { app.saved = null; app.syncDirty(); }
    toast('Megnyitva: ' + String(r.path).split(/[\\/]/).pop() + (rep ? ' (' + rep + ' hibás adat javítva vagy kihagyva)' : ''), !!rep);
  } catch (e) { toast('Nem sikerült megnyitni: ' + errText(e), true); }
}
function loadSample() {
  const p = newProject('Webshop (minta)');
  const names = { class: 'Osztályok', usecase: 'Használati esetek', state: 'Rendelés állapotai', sequence: 'Bejelentkezés', activity: 'Rendelés feldolgozása' };
  for (const t of TYPE_ORDER) { const r = parseDSL(SAMPLE_DSL[t], t); r.diagram.name = names[t]; p.diagrams.push(r.diagram); }
  app.setProject(p, null);
  app.saved = null; app.markDirty();
  app.editor.fit();
}

function exportName() { return safeFileName(app.project.name + ' - ' + app.diag.name); }
// a teljes projekt (minden diagram) XMI-ben, Modelio-kompatibilis UML2 alakban
async function exportXmiFile() {
  if (!app.project.diagrams.some(d => d.nodes.length)) { toast('A projekt üres.', true); return; }
  try {
    const r = await native.exportFile({ kind: 'xmi', name: safeFileName(app.project.name), data: exportXMI(app.project) });
    if (r) toast('XMI exportálva: ' + String(r).split(/[\\/]/).pop());
  } catch (e) { toast('XMI-export hiba: ' + errText(e), true); }
}
async function exportAs(kind) {
  const d = app.diag;
  if (!d.nodes.length) { toast('A diagram üres.', true); return; }
  try {
    const { svg, width, height } = diagramToSVG(d);
    let r;
    if (kind === 'svg') r = await native.exportFile({ kind: 'svg', name: exportName(), data: svg });
    else if (kind === 'pdf') r = await native.exportFile({ kind: 'pdf', name: exportName(), data: svg, width, height });
    else {
      const scale = Math.min(2, 8000 / Math.max(width, height));
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('SVG betöltési hiba')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
      const c = document.createElement('canvas'); c.width = Math.round(width * scale); c.height = Math.round(height * scale);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      r = await native.exportFile({ kind: 'png', name: exportName(), data: c.toDataURL('image/png') });
    }
    if (r) toast('Exportálva: ' + String(r).split(/[\\/]/).pop());
  } catch (e) { toast('Exportálási hiba: ' + errText(e), true); }
}

function dslDialog() {
  const text = toDSL(app.diag);
  const pre = h('pre', { class: 'dsl' }, text);
  showDialog({ title: 'Szöveges nézet – ' + app.diag.name, width: 620, content: [h('p', { class: 'muted' }, 'A diagram tömör szöveges alakja (ugyanez a formátum építhető vissza a „Diagram leírásból” ablakban).'), pre],
    buttons: [{ label: 'Másolás', keepOpen: true, onClick: async () => { try { await navigator.clipboard.writeText(text); toast('Vágólapra másolva.'); } catch (e) { toast('A másolás nem sikerült.', true); } } },
      { label: 'Mentés fájlba…', keepOpen: true, onClick: async () => { try { const p = await native.exportFile({ kind: 'txt', name: exportName(), data: text }); if (p) toast('Mentve: ' + String(p).split(/[\\/]/).pop()); } catch (e) { toast('Mentési hiba: ' + errText(e), true); } } },
      { label: 'Bezárás', primary: true, value: null }] });
}

async function settingsDialog() {
  const s = await native.getSettings();
  const st = await native.aiStatus();
  const prov = h('select', { class: 'full' }, [['uml', 'Helyi UML-modell (finomhangolt, llama.cpp)'], ['openai', 'OpenAI-kompatibilis (Ollama, LM Studio, llama.cpp…)'], ['anthropic', 'Anthropic (Claude) API'], ['none', 'Ki']].map(([v, l]) => h('option', { value: v, selected: s.provider === v }, l)));
  const url = h('input', { type: 'text', class: 'full', value: s.baseUrl || '' });
  const model = h('input', { type: 'text', class: 'full', value: s.model || '' });
  const key = h('input', { type: 'password', class: 'full', placeholder: s.hasKey ? '(mentett kulcs megtartva – üresen hagyva nem változik)' : '' });
  const mdir = h('input', { type: 'text', class: 'full', value: s.modelDir || '', placeholder: 'pl. C:\\Users\\neved\\.modelio\\5.4\\uml-model' });
  const info = h('div', { class: 'ai-status' }, st.local ? 'Helyi modell megtalálva: ' + st.localDir : 'Helyi modell nincs telepítve. Keresett mappák: ' + (st.searched || []).join(', '));
  const D = { uml: ['http://127.0.0.1:8089/v1', 'uml-qwen3.5-4b'], openai: ['http://localhost:11434/v1', 'llama3.2'], anthropic: ['https://api.anthropic.com', 'claude-haiku-5-5'], none: ['', ''] };
  let prev = prov.value;
  prov.addEventListener('change', () => {
    if (!url.value || url.value === D[prev][0]) url.value = D[prov.value][0];
    if (!model.value || model.value === D[prev][1]) model.value = D[prov.value][1];
    prev = prov.value;
  });
  const save = async () => {
    await native.setSettings({ provider: prov.value, baseUrl: url.value.trim(), model: model.value.trim(), apiKey: key.value ? key.value : '__keep__', modelDir: mdir.value.trim() });
  };
  showDialog({ title: 'AI beállítások', width: 560, content: [
    h('p', { class: 'muted' }, 'A „Diagram leírásból” funkcióhoz. Az alkalmazás AI nélkül is teljes értékű; a szöveges formátum kézzel is megadható. Figyelem: felhő-szolgáltatónál a leírás szövege a szolgáltatóhoz kerül; a helyi modell nem küld adatot a gépről.'),
    h('label', null, 'Szolgáltató'), prov, h('label', null, 'Végpont (URL)'), url, h('label', null, 'Modell neve'), model,
    h('label', null, 'API-kulcs (felhős szolgáltatóhoz)'), key, h('label', null, 'Helyi modell mappája (opcionális)'), mdir, info],
    buttons: [{ label: 'Kapcsolat tesztelése', keepOpen: true, onClick: async (c, btn) => {
      await save(); btn.disabled = true; info.className = 'ai-status busy'; info.textContent = 'Tesztelés…';
      const r = await native.aiComplete('Reply with the single word OK.', 'ping');
      btn.disabled = false; info.className = 'ai-status ' + (r.ok ? 'ok' : 'err'); info.textContent = r.ok ? 'Kapcsolat rendben: ' + r.text.trim().slice(0, 60) : r.error;
    } }, { label: 'Mégse', value: null }, { label: 'Mentés', primary: true, onClick: async () => { await save(); toast('Beállítások mentve.'); return true; } }] });
}

function helpDialog() {
  const rows = [['Kijelölés', 'Kattintás; Shift: többszörös; üres hely húzása: gumikeret'], ['Elem létrehozása', 'Paletta → elem → kattintás a vászonra (Shift: több egymás után)'],
    ['Kapcsolat', 'Paletta → kapcsolat → forrás → cél elem (szekvencia: a forrás életvonalon a magasság számít)'], ['Tulajdonságok', 'Dupla kattintás az elemen / kapcsolaton, vagy kijelölés után Enter; üres vásznon: a diagram beállításai'], ['Átnevezés', 'F2 (vagy jobb kattintás → Átnevezés)'], ['Helyi menü', 'Jobb kattintás a vásznon (többes kijelölésnél: igazítás; sávnál, fork/join-nál: forgatás)'], ['Vonal útvonala (derékszögű)', 'A kijelölt vonal szakaszát húzd el (fogantyú a szakasz közepén)'],
    ['Áthelyezés / átméretezés', 'Húzás / sarokpontok; nyilak: 10 px (Shift: 1 px)'], ['Végrehajtás (doboz) mérete', 'Szekvencián a doboz aljának húzása, vagy a dobozra kattintva a felső / alsó fogantyú'], ['Töréspont (egyenes vonalstílus)', 'Kapcsolat húzása; dupla kattintás a ponton: törlés'],
    ['Törlés', 'Del / Backspace'], ['Visszavonás / Újra', 'Ctrl+Z / Ctrl+Y'], ['Másolás, kivágás, beillesztés, duplikálás', 'Ctrl+C / X / V / D'],
    ['Nagyítás', 'Ctrl + görgő, +/−; mozgatás: görgő, középső gomb vagy Szóköz + húzás'], ['Kéz mód / Kijelölés mód', 'H: a vászon bal gombbal húzható, az elemek nem mozdulnak; A: vissza a kijelöléshez'], ['Illesztés', 'Ctrl+0'], ['Automatikus elrendezés', 'Ctrl+L'],
    ['Diagram leírásból', 'Ctrl+G'], ['Mentés', 'Ctrl+S (Ctrl+Shift+S: mentés másként)']];
  showDialog({ title: 'Súgó és billentyűparancsok', width: 640, content: [h('table', { class: 'keys' }, rows.map(r => h('tr', null, h('td', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, r[0]), h('td', null, r[1]))))],
    buttons: [{ label: 'Bezárás', primary: true, value: null }] });
}

async function aboutDialog() {
  const i = await native.appInfo();
  showDialog({ title: 'UML Studio', width: 420, content: [h('p', null, 'Önálló UML-szerkesztő: osztály-, használati eset-, állapotgép-, szekvencia- és aktivitásdiagram, leírásból generálással.'),
    h('p', { class: 'muted' }, `Verzió: ${i.version} · Electron ${i.electron} · ${i.platform}`), h('p', { class: 'muted' }, 'MIT licenc.')], buttons: [{ label: 'Bezárás', primary: true, value: null }] });
}

const EXCLUSIVE = new Set(['new', 'close-project', 'open', 'open-path', 'import-xmi', 'save', 'save-as', 'export-png', 'export-svg', 'export-pdf', 'export-xmi', 'settings', 'about']);
let busy = false;
// nyitott parbeszedablak (vagy futo fajlmuvelet) mogott a menuparancsok nem futhatnak; a fajlmegnyitas megvarja a bezarasat
// a nyitott tulajdonsagablak mellett is futo parancsok (a tobbi elott az ablak bezarul, a mezo tartalma rogzul)
const WITH_PROPS = new Set(['save', 'save-as', 'toggle-theme', 'theme', 'fit', 'zoom-in', 'zoom-out', 'zoom-100']);
export async function runCommand(cmd, arg) {
  if (!busy && propsOpen() && document.querySelectorAll('dialog[open]').length === 1 && !WITH_PROPS.has(cmd)) closeProps();
  if (busy || (document.querySelector('dialog[open]') && !(propsOpen() && document.querySelectorAll('dialog[open]').length === 1))) {
    if (cmd === 'open-path') setTimeout(() => runCommand(cmd, arg), 300);
    return;
  }
  if (cmd !== 'undo' && cmd !== 'redo') app.flushEdits(['new', 'close-project', 'open', 'open-path', 'import-xmi', 'save', 'save-as', 'theme', 'toggle-theme'].includes(cmd));
  if (cmd !== 'undo' && cmd !== 'redo') app.flushNudge();
  const ex = EXCLUSIVE.has(cmd);
  if (ex) busy = true;
  try { await execCommand(cmd, arg); } finally { if (ex) busy = false; }
}
async function execCommand(cmd, arg) {
  const ed = app.editor;
  switch (cmd) {
    case 'new': if (await confirmDiscard()) { const p = newProject(); app.setProject(p, null); } break;
    case 'import-xmi': if (await confirmDiscard()) { let r; try { r = await native.openFile('xmi'); } catch (e) { toast('Nem sikerült megnyitni: ' + errText(e), true); break; } await openRes(r); } break;
    case 'export-xmi': await exportXmiFile(); break;
    case 'open': if (await confirmDiscard()) { let r; try { r = await native.openFile(); } catch (e) { toast('Nem sikerült megnyitni: ' + errText(e), true); break; } await openRes(r); } break;
    case 'open-path': {
      // elobb olvas, csak utana kerdez: hianyzo fajl miatt ne kelljen az eldobasrol donteni
      let r; try { r = await native.readFile(arg); } catch (e) { toast('Nem sikerült megnyitni (' + String(arg).split(/[\\/]/).pop() + '): ' + errText(e), true); break; }
      if (await confirmDiscard()) await openRes(r);
      break;
    }
    case 'save': await save(false); break;
    case 'save-as': await save(true); break;
    case 'undo': app.undo(); break;
    case 'redo': app.redo(); break;
    case 'delete': if (!ed.deleteSelection()) toast('Nincs kijelölt elem. Diagram törlése: jobb kattintás a fülén, vagy Diagram menü → Diagram törlése.'); break;
    case 'cut': if (ed.copy()) ed.deleteSelection(); break;
    case 'copy': ed.copy(); break;
    case 'paste': ed.paste(); break;
    case 'duplicate': ed.duplicate(); break;
    case 'select-all': ed.selectAll(); break;
    case 'zoom-in': ed.zoomAt(1.2); break;
    case 'zoom-out': ed.zoomAt(1 / 1.2); break;
    case 'zoom-100': ed.zoomTo(1); break;
    case 'fit': ed.fit(); break;
    case 'auto-layout': relayout(app.diag); ed.changed(true); ed.fit(); break;
    case 'toggle-style': app.diag.style = app.diag.style === 'ortho' ? 'straight' : 'ortho'; ed.render(); app.commit(); app.updateButtons(); break;
    case 'toggle-grid': app.diag.grid = !app.diag.grid; ed.applyView(); app.commit(); app.updateButtons(); break;
    case 'describe': describeDialog(app); break;
    case 'export-png': await exportAs('png'); break;
    case 'export-svg': await exportAs('svg'); break;
    case 'export-pdf': await exportAs('pdf'); break;
    case 'export-dsl': dslDialog(); break;
    case 'export-menu': { const r = $('btnExport').getBoundingClientRect(); contextMenu(r.left, r.bottom + 2, [
      { label: 'PNG kép…', run: () => exportAs('png') }, { label: 'SVG (vektoros)…', run: () => exportAs('svg') }, { label: 'PDF…', run: () => exportAs('pdf') }, '-',
      { label: 'XMI – teljes projekt (Modelio)…', run: () => runCommand('export-xmi') }, { label: 'XMI importálása…', run: () => runCommand('import-xmi') }]); break; }
    case 'new-diagram': app.newDiagramDialog(); break;
    case 'rename-diagram': app.renameDiagram(); break;
    case 'delete-diagram': app.deleteDiagram(); break;
    case 'close-diagram': app.closeTab(); break;
    // projekt bezarasa: a nem mentett valtozasokrol kerdez, a fajl megmarad; utana ures projekt
    case 'close-project': if (await confirmDiscard()) { app.setProject(newProject(), null); toast('A projekt bezárva. Megnyitás: Ctrl+O.'); } break;
    case 'theme': await native.setTheme(arg); break;
    case 'toggle-theme': await native.setTheme(isDark() ? 'light' : 'dark'); break;
    case 'settings': await settingsDialog(); break;
    case 'help': helpDialog(); break;
    case 'about': await aboutDialog(); break;
    default: break;
  }
}

// ---------------------------------------------------------------- inditas
// Az elemlista szelessege: alapbol a leghosszabb nevhez igazodik (CSS), az elvalasztoval allithato.
function initPaletteSplit() {
  const KEY = 'uml-studio-palette-width', box = $('palette'), split = $('paletteSplit');
  const store = w => { try { if (w) localStorage.setItem(KEY, w); else localStorage.removeItem(KEY); } catch (e) { /* csak kenyelmi beallitas */ } };
  try { const w = Number(localStorage.getItem(KEY)); if (w > 0) box.style.width = w + 'px'; } catch (e) { /* marad az alap */ }
  let from = null;
  split.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); split.setPointerCapture(e.pointerId); split.classList.add('drag');
    from = { x: e.clientX, w: box.offsetWidth, moved: false };
  });
  split.addEventListener('pointermove', e => { if (from && (from.moved || e.clientX !== from.x)) { from.moved = true; box.style.width = Math.max(0, from.w + e.clientX - from.x) + 'px'; } });
  split.addEventListener('lostpointercapture', () => { if (from && from.moved) { store(box.offsetWidth); box.style.width = box.offsetWidth + 'px'; } from = null; split.classList.remove('drag'); });
  split.addEventListener('dblclick', () => { box.style.width = ''; store(0); });
}

function init() {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  applyTheme(mq.matches);
  if (native.onTheme) native.onTheme(applyTheme); else mq.addEventListener('change', () => applyTheme(mq.matches));
  app.editor = new Editor($('canvas'), {
    onChange: (live) => { app.markDirty(); app.updateStatus(); app.updateHint(); },
    onCommit: () => app.commit(),
    onTyping: (on) => native.setDirty(on || app.dirty),
    onSelect: () => { app.refreshProps(); app.updateStatus(); app.refreshTree(); },
    onProps: () => app.openProps(),
    problems: (d) => app.problems(d),
    onContext: (ev) => app.canvasMenu(ev),
    onTool: () => app.refreshPalette(),
    onZoom: (s) => { $('btnZoom').textContent = Math.round(s * 100) + '%'; },
    toast
  });
  // hivatkozott diagram neve a rajzon (alallapotgep, viselkedeshivas, ref fragmens)
  setRefResolver(id => { const d = app.project && app.project.diagrams.find(x => x.id === id); return d ? (d.name.trim() || TYPE_NAMES[d.type]) : ''; });
  const toggleChecks = () => $('left').classList.toggle('checks-off');
  $('checkTitle').addEventListener('click', toggleChecks);
  $('checkTitle').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleChecks(); } });
  document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => runCommand(b.getAttribute('data-cmd'))));
  native.onMenu((cmd, arg) => runCommand(cmd, arg));

  document.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key === 'Escape' && app.editor.cancelDrag()) { e.preventDefault(); return; }
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (typing) return;
    if (document.querySelector('dialog[open]')) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), ed = app.editor;
    if (ctrl) {
      const map = { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', c: 'copy', x: 'cut', v: 'paste', d: 'duplicate', a: 'select-all' };
      let cmd = map[k];
      if (!native.isElectron) { Object.assign(map, { s: e.shiftKey ? 'save-as' : 'save', o: 'open', n: 'new', w: 'close-diagram', l: 'auto-layout', g: 'describe', '0': 'fit', t: 'new-diagram' }); cmd = map[k]; }
      if (cmd) { e.preventDefault(); runCommand(cmd); }
      return;
    }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); ed.deleteSelection(); }
    else if (k === 'escape') { ed.pending = null; ed.setTool(null); ed.clearSelection(); }
    else if (k === 'enter' && !e.altKey && !e.shiftKey) { if (t && t.closest && t.closest('button, .tab, #tree')) return; if (ed.sel.size) { e.preventDefault(); app.openProps(); } }
    else if (k === 'f2') { const ids = [...ed.sel]; if (ids.length === 1) ed.startInline(ids[0]); }
    else if (k.startsWith('arrow')) { const st = e.shiftKey ? 1 : 10; const d = { arrowleft: [-st, 0], arrowright: [st, 0], arrowup: [0, -st], arrowdown: [0, st] }[k]; if (ed.nudge(d[0], d[1])) { e.preventDefault(); app.markDirty(); clearTimeout(app._nt); app._nt = setTimeout(() => app.commit(true), 400); } }
    else if ((k === 'h' || k === 'a') && !e.altKey) { if (!e.repeat) ed.setTool(k === 'h' ? { type: 'hand' } : null); }
    else if (k === '+' || k === '=') ed.zoomAt(1.2);
    else if (k === '-') ed.zoomAt(1 / 1.2);
    else if (k === ' ') { if (t && t.closest && t.closest('button')) return; e.preventDefault(); ed.startPan(true); }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') app.editor.startPan(false); });
  window.addEventListener('blur', () => { if (app.editor.space) app.editor.startPan(false); });
  // gombnyomas kozben a panelek nem rajzolodnak ujra (a kattintas celja nem tunhet el), utana igen
  const up = () => { app._down = false; if (app._late) { clearTimeout(app._rt); app._rt = setTimeout(() => app.runLate(), 0); } };
  window.addEventListener('pointerdown', () => { app._down = true; }, true);
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, up, true);
  window.addEventListener('blur', up);
  // egerrel megnyomott eszkoztargomb utan a Szokoz ujra a vasznat mozgassa (ne a gombot nyomja meg megint)
  document.addEventListener('click', e => { const b = e.detail > 0 && e.target.closest && e.target.closest('#toolbar button, #palette button'); if (b && document.activeElement === b) app.editor.svg.focus({ preventScroll: true }); });
  window.addEventListener('beforeunload', () => { app.flushEdits(true); app.flushNudge(); app.autosave(); });
  window.addEventListener('beforeunload', e => { if (app.dirty && !native.isElectron) { e.preventDefault(); e.returnValue = ''; } });

  initPaletteSplit();

  let restored = false;
  try {
    const raw = localStorage.getItem(AUTOSAVE);
    if (raw) {
      // a serult mentes se vesszen el: masolat, mielott az uj projekt automatikus mentese felulirna
      try {
        const a = JSON.parse(raw), p = normalizeProject(a.project);
        app.setProject(p, a.path, a.active, a.tabs); restored = true;
        // a visszaallitott, nem mentett munka tovabbra is nem mentett (regi bejegyzesnel: ha van benne elem)
        if (a.dirty === undefined ? p.diagrams.some(d => d.nodes.length) : a.dirty) { app.saved = null; app.markDirty(); app.autosave(); }
      } catch (e) { localStorage.setItem(AUTOSAVE + '-serult', raw); throw e; }
    }
  } catch (e) { restored = false; }
  if (!restored) app.setProject(newProject(), null);
  if (!restored && localStorage.getItem(AUTOSAVE + '-serult')) toast('Az előző munkamenet nem volt visszaállítható.', true);
  window.__app = app; window.__loadSample = loadSample; window.__runCommand = runCommand;
  native.appInfo().then(i => app.setMsg('UML Studio ' + i.version + ' – kész.'));
}
init();
