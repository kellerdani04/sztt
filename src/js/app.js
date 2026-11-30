// UML Studio - alkalmazas: projekt, fajlok, paletta, fa, fulek, parancsok, billentyuk.
import { TYPE_NAMES, TYPE_ORDER, NODE_KINDS, EDGE_KINDS, PALETTE, newProject, newDiagram, normalizeProject, History } from './model.js';
import { Editor } from './editor.js';
import { renderProps } from './props.js';
import { diagramToSVG, setDarkColors } from './render.js';
import { autoLayout } from './layout.js';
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
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.umlproj,.json';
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

  get diagType() { return this.diag ? this.diag.type : 'class'; },

  markDirty() { if (!this.dirty) { this.dirty = true; native.setDirty(true); } this.updateTitle(); clearTimeout(this._as); this._as = setTimeout(() => this.autosave(), 300); },
  // a folyamatban levo szerkesztesek (helyben atnevezes, tulajdonsagmezo) atvezetese a modellbe; a mezo fokusza megmarad
  flushEdits(fields) {
    this.editor.commitInline();
    if (!fields) return;
    const box = $('props'), a = document.activeElement;
    if (!a || !box.contains(a) || !/^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    const i = [...box.querySelectorAll('input,textarea')].indexOf(a);
    let pos = null; try { pos = a.selectionStart; } catch (e) { /* number mezo */ }
    a.blur();
    const b = [...box.querySelectorAll('input,textarea')][i];
    if (b) { b.focus(); try { if (pos !== null) b.setSelectionRange(pos, pos); } catch (e) { /* number mezo */ } }
  },
  commit() {
    if (this.history.commit(this.project)) {
      this.markDirty(); this.refreshTree(); this.refreshTabs(); this.refreshProps(); this.updateButtons(); this.autosave();
    } else { this.refreshTree(); this.refreshProps(); }
  },
  autosave() {
    clearTimeout(this._as);
    try { localStorage.setItem(AUTOSAVE, JSON.stringify({ project: this.project, path: this.path, active: this.diag && this.diag.id, dirty: this.dirty })); this._asErr = false; } catch (e) {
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

  setProject(p, path, activeId) {
    // ha az uj projekt nem jelenitheto meg, minden marad a regiben
    const old = { project: this.project, path: this.path, dirty: this.dirty, history: this.history, expanded: this.expanded, diag: this.diag };
    try {
      this.project = p; this.path = path || null; this.dirty = false;
      if (!p.diagrams.length) p.diagrams.push(newDiagram('class', 'Osztálydiagram'));
      this.history = new History(p);
      this.expanded = new Set();
      this.openDiagram(activeId && p.diagrams.find(d => d.id === activeId) ? activeId : p.diagrams[0].id);
    } catch (e) {
      Object.assign(this, old);
      if (old.diag) this.openDiagram(old.diag.id);
      throw e;
    }
    native.setDirty(false);
    this.updateTitle(); this.updateButtons(); this.autosave();
  },
  openDiagram(id) {
    const d = this.project.diagrams.find(x => x.id === id) || this.project.diagrams[0];
    this.diag = d; this.expanded.add(d.id);
    this.editor.setDiagram(d);
    this.refreshPalette(); this.refreshTree(); this.refreshTabs(); this.refreshProps(); this.updateButtons(); this.updateStatus();
  },
  // visszavonas / ujra: a teljes projekt cserelodik
  restore(p) {
    if (!p) return;
    const activeId = this.diag && this.diag.id;
    this.project = p;
    const d = p.diagrams.find(x => x.id === activeId) || p.diagrams[0];
    this.diag = d;
    this.editor.setDiagram(d, true);
    this.markDirty(); this.refreshPalette(); this.refreshTree(); this.refreshTabs(); this.refreshProps(); this.updateButtons(); this.autosave();
  },
  undo() { this.editor.cancelInline(false); this.restore(this.history.undo()); },
  redo() { this.restore(this.history.redo()); },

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
    const draw = () => {
      list.replaceChildren(...TYPE_ORDER.map(t => h('label', { class: 'check', style: { padding: '6px 8px', border: '1px solid var(--line)', borderRadius: '6px', cursor: 'pointer', background: t === type ? 'var(--sel)' : 'var(--field)' } },
        h('input', { type: 'radio', name: 'dtype', checked: t === type, onchange: () => { type = t; nameIn.value = TYPE_NAMES[t]; draw(); } }), TYPE_NAMES[t])));
    };
    draw();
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
    const i = this.project.diagrams.indexOf(d);
    this.project.diagrams.splice(i, 1);
    const next = d === this.diag ? this.project.diagrams[Math.min(i, this.project.diagrams.length - 1)] : this.diag;
    this.expanded.delete(d.id);
    this.openDiagram(next.id);
    this.commit();
  },
  duplicateDiagram(d) {
    d = d || this.diag;
    const c = JSON.parse(JSON.stringify(d));
    const ids = new Map();
    c.id = 'd' + Math.random().toString(36).slice(2, 9); c.name = d.name + ' (másolat)';
    for (const n of c.nodes) { const nid = 'n' + Math.random().toString(36).slice(2, 10); ids.set(n.id, nid); n.id = nid; }
    for (const e of c.edges) { e.id = 'e' + Math.random().toString(36).slice(2, 10); e.from = ids.get(e.from); e.to = ids.get(e.to); }
    this.addDiagramObject(c);
  },

  // ------------------------------------------------------------ paneles
  refreshPalette() {
    const box = $('palette');
    box.replaceChildren();
    const t = this.diag.type;
    const tool = this.editor.tool;
    const btn = (key, label, icon, on, onclick) => h('button', { class: 'pbtn' + (on ? ' on' : ''), type: 'button', title: label, onclick }, h('span', { html: '' }), label);
    const mk = (key, label, on, onclick) => { const b = h('button', { class: 'pbtn' + (on ? ' on' : ''), type: 'button', title: label, onclick }); b.innerHTML = ICONS[key] + ''; b.appendChild(document.createTextNode(label)); return b; };
    box.appendChild(mk('select', 'Kijelölés', tool.type === 'select', () => this.editor.setTool(null)));
    box.appendChild(h('div', { class: 'ptitle' }, 'Elemek'));
    for (const k of PALETTE[t].nodes) box.appendChild(mk(k, NODE_KINDS[k].label, tool.type === 'node' && tool.kind === k, () => this.editor.setTool({ type: 'node', kind: k })));
    box.appendChild(h('div', { class: 'ptitle' }, t === 'sequence' ? 'Üzenetek' : 'Kapcsolatok'));
    for (const k of PALETTE[t].edges) box.appendChild(mk(k, EDGE_KINDS[k].label, tool.type === 'edge' && tool.kind === k, () => this.editor.setTool({ type: 'edge', kind: k })));
    void btn;
  },
  refreshTabs() {
    const box = $('tabs');
    box.replaceChildren();
    for (const d of this.project.diagrams) {
      const tab = h('div', { class: 'tab' + (d === this.diag ? ' active' : ''), title: TYPE_NAMES[d.type], onclick: () => this.openDiagram(d.id),
        oncontextmenu: e => { e.preventDefault(); this.diagramMenu(e, d); }, ondblclick: () => this.renameDiagram(d) },
        h('span', { class: 'chip' }, CHIP[d.type]), d.name);
      box.appendChild(tab);
    }
    box.appendChild(h('div', { class: 'tab add', onclick: () => this.newDiagramDialog(), title: 'Új diagram' }, '+ Új diagram'));
  },
  diagramMenu(e, d) {
    contextMenu(e.clientX, e.clientY, [
      { label: 'Átnevezés', run: () => this.renameDiagram(d) },
      { label: 'Duplikálás', run: () => this.duplicateDiagram(d) },
      '-',
      { label: 'Törlés', danger: true, run: () => this.deleteDiagram(d) }]);
  },
  refreshTree() {
    const box = $('tree');
    box.replaceChildren();
    const nameEl = h('div', { class: 'tproj', title: 'Dupla kattintás: átnevezés', ondblclick: async () => { const n = await promptBox('Projekt átnevezése', this.project.name, 'Projektnév'); if (n) { this.project.name = n; this.commit(); this.updateTitle(); } } }, this.project.name);
    box.appendChild(nameEl);
    for (const d of this.project.diagrams) {
      const open = this.expanded.has(d.id);
      box.appendChild(h('div', { class: 'tnode' + (d === this.diag ? ' active' : ''), oncontextmenu: e => { e.preventDefault(); this.diagramMenu(e, d); },
        onclick: () => { if (d === this.diag) { if (open) this.expanded.delete(d.id); else this.expanded.add(d.id); this.refreshTree(); } else this.openDiagram(d.id); } },
        h('span', { class: 'twist' }, open ? '▾' : '▸'), h('span', { class: 'chip' }, CHIP[d.type]), d.name));
      if (open) {
        const items = d.nodes.filter(n => NODE_KINDS[n.kind].label && (n.name || n.text || n.kind === 'note'));
        for (const n of items) {
          const label = n.kind === 'note' ? 'Megjegyzés: ' + String(n.text || '').slice(0, 24) : n.name;
          box.appendChild(h('div', { class: 'tnode child' + (d === this.diag && this.editor.sel.has(n.id) ? ' sel' : ''), title: NODE_KINDS[n.kind].label,
            onclick: () => { if (d !== this.diag) this.openDiagram(d.id); this.editor.select([n.id], false); this.refreshProps(); this.refreshTree(); } }, label));
        }
        if (!items.length) box.appendChild(h('div', { class: 'tnode child muted' }, '(üres)'));
      }
    }
  },
  refreshProps() { renderProps(this, $('props'), $('propsTitle')); },
  updateStatus() {
    const s = this.editor.sel.size;
    $('statusInfo').textContent = this.diag ? `${this.diag.nodes.length} elem · ${this.diag.edges.length} kapcsolat · ${s ? s + ' kijelölve' : 'nincs kijelölés'}` : '';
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
    const text = projectText();
    const p = await native.saveFile(as ? null : app.path, text, app.project.name);
    if (!p) return;
    // ha mentes kozben tovabb szerkesztettek, a projekt nem szamit mentettnek
    app.path = p; app.dirty = projectText() !== text; native.setDirty(app.dirty); app.updateTitle(); app.autosave();
    toast('Mentve: ' + String(p).split(/[\\/]/).pop());
  } catch (e) { toast('Mentési hiba: ' + e.message, true); }
}
async function openRes(r) {
  if (!r) return;
  try {
    const p = normalizeProject(JSON.parse(r.text));
    app.setProject(p, r.path);
    toast('Megnyitva: ' + String(r.path).split(/[\\/]/).pop());
  } catch (e) { toast('Nem sikerült megnyitni: ' + e.message, true); }
}
function loadSample() {
  const p = newProject('Webshop (minta)');
  const names = { class: 'Osztályok', usecase: 'Használati esetek', state: 'Rendelés állapotai', sequence: 'Bejelentkezés', activity: 'Rendelés feldolgozása' };
  for (const t of TYPE_ORDER) { const r = parseDSL(SAMPLE_DSL[t], t); r.diagram.name = names[t]; p.diagrams.push(r.diagram); }
  app.setProject(p, null);
  app.markDirty();
  app.editor.fit();
}

function exportName() { return (app.project.name + ' - ' + app.diag.name).replace(/[\\/:*?"<>|]+/g, '_'); }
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
  } catch (e) { toast('Exportálási hiba: ' + e.message, true); }
}

function dslDialog() {
  const text = toDSL(app.diag);
  const pre = h('pre', { class: 'dsl' }, text);
  showDialog({ title: 'Szöveges nézet – ' + app.diag.name, width: 620, content: [h('p', { class: 'muted' }, 'A diagram tömör szöveges alakja (ugyanez a formátum építhető vissza a „Diagram leírásból” ablakban).'), pre],
    buttons: [{ label: 'Másolás', keepOpen: true, onClick: async () => { try { await navigator.clipboard.writeText(text); toast('Vágólapra másolva.'); } catch (e) { toast('A másolás nem sikerült.', true); } } },
      { label: 'Mentés fájlba…', keepOpen: true, onClick: async () => { await native.exportFile({ kind: 'txt', name: exportName(), data: text }); } },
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
    ['Kapcsolat', 'Paletta → kapcsolat → forrás → cél elem (szekvencia: a forrás életvonalon a magasság számít)'], ['Átnevezés', 'Dupla kattintás vagy F2'],
    ['Áthelyezés / átméretezés', 'Húzás / sarokpontok; nyilak: 10 px (Shift: 1 px)'], ['Töréspont (egyenes vonalstílus)', 'Kapcsolat húzása; dupla kattintás a ponton: törlés'],
    ['Törlés', 'Del / Backspace'], ['Visszavonás / Újra', 'Ctrl+Z / Ctrl+Y'], ['Másolás, kivágás, beillesztés, duplikálás', 'Ctrl+C / X / V / D'],
    ['Nagyítás', 'Ctrl + görgő, +/−; mozgatás: görgő, középső gomb vagy Szóköz + húzás'], ['Illesztés', 'Ctrl+0'], ['Automatikus elrendezés', 'Ctrl+L'],
    ['Diagram leírásból', 'Ctrl+G'], ['Mentés', 'Ctrl+S (Ctrl+Shift+S: mentés másként)']];
  showDialog({ title: 'Súgó és billentyűparancsok', width: 640, content: [h('table', { class: 'keys' }, rows.map(r => h('tr', null, h('td', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, r[0]), h('td', null, r[1]))))],
    buttons: [{ label: 'Bezárás', primary: true, value: null }] });
}

async function aboutDialog() {
  const i = await native.appInfo();
  showDialog({ title: 'UML Studio', width: 420, content: [h('p', null, 'Önálló UML-szerkesztő: osztály-, használati eset-, állapotgép-, szekvencia- és aktivitásdiagram, leírásból generálással.'),
    h('p', { class: 'muted' }, `Verzió: ${i.version} · Electron ${i.electron} · ${i.platform}`), h('p', { class: 'muted' }, 'MIT licenc.')], buttons: [{ label: 'Bezárás', primary: true, value: null }] });
}

const EXCLUSIVE = new Set(['new', 'open', 'open-path', 'save', 'save-as', 'export-png', 'export-svg', 'export-pdf', 'settings', 'about']);
let busy = false;
// nyitott parbeszedablak (vagy futo fajlmuvelet) mogott a menuparancsok nem futhatnak; a fajlmegnyitas megvarja a bezarasat
export async function runCommand(cmd, arg) {
  if (busy || document.querySelector('dialog[open]')) {
    if (cmd === 'open-path') setTimeout(() => runCommand(cmd, arg), 300);
    return;
  }
  if (cmd !== 'undo' && cmd !== 'redo') app.flushEdits(['new', 'open', 'open-path', 'save', 'save-as', 'theme', 'toggle-theme'].includes(cmd));
  const ex = EXCLUSIVE.has(cmd);
  if (ex) busy = true;
  try { await execCommand(cmd, arg); } finally { if (ex) busy = false; }
}
async function execCommand(cmd, arg) {
  const ed = app.editor;
  switch (cmd) {
    case 'new': if (await confirmDiscard()) { const p = newProject(); app.setProject(p, null); } break;
    case 'open': if (await confirmDiscard()) await openRes(await native.openFile()); break;
    case 'open-path': if (await confirmDiscard()) await openRes(await native.readFile(arg)); break;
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
    case 'auto-layout': autoLayout(app.diag); ed.changed(true); ed.fit(); break;
    case 'toggle-style': app.diag.style = app.diag.style === 'ortho' ? 'straight' : 'ortho'; ed.render(); app.commit(); app.updateButtons(); break;
    case 'toggle-grid': app.diag.grid = !app.diag.grid; ed.applyView(); app.commit(); app.updateButtons(); break;
    case 'describe': describeDialog(app); break;
    case 'export-png': await exportAs('png'); break;
    case 'export-svg': await exportAs('svg'); break;
    case 'export-pdf': await exportAs('pdf'); break;
    case 'export-dsl': dslDialog(); break;
    case 'export-menu': { const r = $('btnExport').getBoundingClientRect(); contextMenu(r.left, r.bottom + 2, [
      { label: 'PNG kép…', run: () => exportAs('png') }, { label: 'SVG (vektoros)…', run: () => exportAs('svg') }, { label: 'PDF…', run: () => exportAs('pdf') }]); break; }
    case 'new-diagram': app.newDiagramDialog(); break;
    case 'rename-diagram': app.renameDiagram(); break;
    case 'delete-diagram': app.deleteDiagram(); break;
    case 'theme': await native.setTheme(arg); break;
    case 'toggle-theme': await native.setTheme(isDark() ? 'light' : 'dark'); break;
    case 'settings': await settingsDialog(); break;
    case 'help': helpDialog(); break;
    case 'about': await aboutDialog(); break;
    default: break;
  }
}

// ---------------------------------------------------------------- inditas
function init() {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  applyTheme(mq.matches);
  if (native.onTheme) native.onTheme(applyTheme); else mq.addEventListener('change', () => applyTheme(mq.matches));
  app.editor = new Editor($('canvas'), {
    onChange: (live) => { app.markDirty(); app.updateStatus(); app.updateHint(); },
    onCommit: () => app.commit(),
    onTyping: (on) => native.setDirty(on || app.dirty),
    onSelect: () => { app.refreshProps(); app.updateStatus(); app.refreshTree(); },
    onTool: () => app.refreshPalette(),
    onZoom: (s) => { $('btnZoom').textContent = Math.round(s * 100) + '%'; },
    toast
  });
  document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => runCommand(b.getAttribute('data-cmd'))));
  native.onMenu((cmd, arg) => runCommand(cmd, arg));

  document.addEventListener('keydown', e => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (typing) return;
    if (document.querySelector('dialog[open]')) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), ed = app.editor;
    if (ctrl) {
      const map = { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', c: 'copy', x: 'cut', v: 'paste', d: 'duplicate', a: 'select-all' };
      let cmd = map[k];
      if (!native.isElectron) { Object.assign(map, { s: e.shiftKey ? 'save-as' : 'save', o: 'open', n: 'new', l: 'auto-layout', g: 'describe', '0': 'fit', t: 'new-diagram' }); cmd = map[k]; }
      if (cmd) { e.preventDefault(); runCommand(cmd); }
      return;
    }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); ed.deleteSelection(); }
    else if (k === 'escape') { ed.pending = null; ed.setTool(null); ed.clearSelection(); }
    else if (k === 'f2') { const ids = [...ed.sel]; if (ids.length === 1) ed.startInline(ids[0]); }
    else if (k.startsWith('arrow')) { const st = e.shiftKey ? 1 : 10; const d = { arrowleft: [-st, 0], arrowright: [st, 0], arrowup: [0, -st], arrowdown: [0, st] }[k]; if (ed.nudge(d[0], d[1])) { e.preventDefault(); app.markDirty(); clearTimeout(app._nt); app._nt = setTimeout(() => app.commit(), 400); } }
    else if (k === '+' || k === '=') ed.zoomAt(1.2);
    else if (k === '-') ed.zoomAt(1 / 1.2);
    else if (k === ' ') { e.preventDefault(); ed.startPan(true); }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') app.editor.startPan(false); });
  window.addEventListener('beforeunload', () => { app.flushEdits(true); app.autosave(); });
  window.addEventListener('beforeunload', e => { if (app.dirty && !native.isElectron) { e.preventDefault(); e.returnValue = ''; } });

  let restored = false;
  try {
    const raw = localStorage.getItem(AUTOSAVE);
    if (raw) {
      // a serult mentes se vesszen el: masolat, mielott az uj projekt automatikus mentese felulirna
      try {
        const a = JSON.parse(raw), p = normalizeProject(a.project);
        app.setProject(p, a.path, a.active); restored = true;
        // a visszaallitott, nem mentett munka tovabbra is nem mentett (regi bejegyzesnel: ha van benne elem)
        if (a.dirty === undefined ? p.diagrams.some(d => d.nodes.length) : a.dirty) { app.markDirty(); app.autosave(); }
      } catch (e) { localStorage.setItem(AUTOSAVE + '-serult', raw); throw e; }
    }
  } catch (e) { restored = false; }
  if (!restored) app.setProject(newProject(), null);
  if (!restored && localStorage.getItem(AUTOSAVE + '-serult')) toast('Az előző munkamenet nem volt visszaállítható.', true);
  window.__app = app; window.__loadSample = loadSample; window.__runCommand = runCommand;
  native.appInfo().then(i => app.setMsg('UML Studio ' + i.version + ' – kész.'));
}
init();
