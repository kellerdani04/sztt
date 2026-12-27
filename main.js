'use strict';
// UML Studio - Electron fo folyamat: ablak, menu, fajlmuveletek, helyi AI-szerver kezelese.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { grammarFor } = require('./grammar.js');
const { UdpipeWorker } = require('./nlp-proc.js');
const { writeFileAtomic } = require('./fs-atomic.js');

const IS_WIN = process.platform === 'win32';
const SELFTEST = process.argv.includes('--selftest');
const DOCSHOTS = process.argv.includes('--docshots');
// Onteszt / dokumentacios kepernyokepek: kulon, eldobhato profil, hogy a felhasznalo sajat adatait (automatikus mentes, beallitasok) ne irja felul.
if (SELFTEST || DOCSHOTS) app.setPath('userData', path.join(os.tmpdir(), 'umlstudio-test-profile-' + process.pid));
// AppImage-ben nincs SUID sandbox-segedprogram (pl. Ubuntu 24.04 korlatozza a felhasznaloi nevtereket) - a program csak helyi tartalmat tolt be.
if (process.platform === 'linux' && process.env.APPIMAGE) app.commandLine.appendSwitch('no-sandbox');
let win = null;
let dirty = false;
let serverProc = null;
let pendingOpen = null;

// ------------------------------------------------------------------ beallitasok
function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
function loadSettings() {
  const def = { provider: 'uml', baseUrl: 'http://127.0.0.1:8089/v1', model: 'uml-qwen3.5-4b', apiKey: '', modelDir: '', recent: [], theme: 'system' };
  try { return Object.assign(def, JSON.parse(fs.readFileSync(settingsPath(), 'utf8'))); } catch (e) { return def; }
}
function saveSettings(s) {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2), { mode: 0o600 });
}

// ------------------------------------------------------------------ helyi UML-modell
function modelDirs() {
  const s = loadSettings();
  const dirs = [];
  if (s.modelDir) dirs.push(s.modelDir);
  dirs.push(path.join(app.getPath('userData'), 'uml-model'));
  dirs.push(path.join(os.homedir(), '.modelio', '5.4', 'uml-model'));
  return dirs;
}
// Modellvalasztas diagramtipusonkent: a modell-mappaban egy opcionalis uml-models.json adhatja meg, melyik GGUF-ot hasznalja az egyes tipusok
// ({"default": "uml-...-v4-q4km.gguf", "usecase": "uml-...-v5-q4km.gguf"}); ennek hianyaban a legujabb uml-*.gguf. (Mereseink szerint a v5 a
// hosszu feladatkiirasok hasznalati eset diagramjaira jobb, az osztalydiagramokra a v4 megbizhatobb.)
function readManifest(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'uml-models.json'), 'utf8')); } catch (e) { return {}; }
}
function findLocalModel(kind) {
  const exeName = IS_WIN ? 'llama-server.exe' : 'llama-server';
  for (const d of modelDirs()) {
    try {
      const exe = path.join(d, exeName);
      const ggufs = fs.readdirSync(d).filter(n => n.startsWith('uml-') && n.endsWith('.gguf')).sort();
      if (!fs.existsSync(exe) || !ggufs.length) continue;
      const man = readManifest(d);
      const want = man[kind] || man.default;
      const pick = want && ggufs.includes(want) ? want : ggufs[ggufs.length - 1];
      return { dir: d, exe, gguf: path.join(d, pick) };
    } catch (e) { /* nincs ilyen mappa */ }
  }
  return null;
}
async function healthOk(base) {
  try {
    const u = new URL(base);
    const r = await fetch(u.origin + '/health', { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch (e) { return false; }
}
let serverModel = null;
async function ensureLocalServer(base, kind) {
  const m = findLocalModel(kind);
  if (await healthOk(base)) {
    // a mar futo, sajat inditasu szerver modellje megfelel? ha nem (masik diagramtipus), ujrainditjuk a megfelelo modellel
    if (!serverProc || !m || serverModel === m.gguf) return;
    stopServer();
    for (let i = 0; i < 20 && await healthOk(base); i++) await new Promise(r => setTimeout(r, 500));
  }
  const u = new URL(base);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw new Error('A helyi modell vegpontja csak localhost lehet.');
  if (!m) throw new Error('A helyi UML-modell nincs telepitve (keresett mappak: ' + modelDirs().join(', ') + ').');
  const env = Object.assign({}, process.env);
  if (!IS_WIN) env.LD_LIBRARY_PATH = m.dir + (env.LD_LIBRARY_PATH ? ':' + env.LD_LIBRARY_PATH : '');
  const threads = String(Math.max(2, Math.min(8, os.cpus().length - 1)));
  const log = fs.openSync(path.join(app.getPath('userData'), 'llama-server.log'), 'w');
  serverModel = m.gguf;
  const proc = spawn(m.exe, ['-m', m.gguf, '--host', '127.0.0.1', '--port', u.port || '8089', '-c', '4096', '-t', threads],
    { cwd: m.dir, env, stdio: ['ignore', log, log], windowsHide: true });
  serverProc = proc;
  proc.on('exit', () => { if (serverProc === proc) { serverProc = null; serverModel = null; } });
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 1000));
    if (await healthOk(base)) return;
    if (!serverProc) break;
  }
  throw new Error('A helyi modell szerver nem indult el (lasd: ' + path.join(app.getPath('userData'), 'llama-server.log') + ').');
}
function stopServer() { try { if (serverProc) serverProc.kill(); } catch (e) { /* mar leallt */ } serverProc = null; serverModel = null; }

async function aiComplete(system, user, kind) {
  const s = loadSettings();
  const base = String(s.baseUrl || '').replace(/\/+$/, '');
  if (s.provider === 'none') throw new Error('Nincs AI-szolgaltato beallitva (Beallitasok -> AI).');
  if (!s.model) throw new Error('Nincs megadva modellnev.');
  let url, headers, body, timeout = 120000;
  if (s.provider === 'anthropic') {
    if (!s.apiKey) throw new Error('Az Anthropic API-hoz API-kulcs kell.');
    url = (base || 'https://api.anthropic.com') + '/v1/messages';
    headers = { 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
    body = { model: s.model, max_tokens: 2048, system, messages: [{ role: 'user', content: user }] };
  } else {
    url = base + '/chat/completions';
    headers = { 'content-type': 'application/json' };
    if (s.apiKey) headers.authorization = 'Bearer ' + s.apiKey;
    body = { model: s.model, temperature: 0, max_tokens: s.provider === 'uml' ? 700 : 2048,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    if (s.provider === 'uml') { await ensureLocalServer(base, kind); timeout = 600000; body.grammar = grammarFor(kind); }
  }
  if (s.provider !== 'anthropic') return streamChat(url, headers, body, timeout);
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  const text = await r.text();
  if (!r.ok) throw new Error('AI hiba (' + r.status + '): ' + text.slice(0, 300));
  const j = JSON.parse(text);
  const out = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  if (!out) throw new Error('Ures valasz az AI-szolgaltatotol.');
  return { text: out, finish: j.stop_reason === 'max_tokens' ? 'length' : 'stop' };
}

// A kis helyi modell hosszu, "kiiras-szeru" szovegnel beleragadhat egy ismetlodo ciklusba (ugyanazok a tagok vegtelenul).
// Ezt menet kozben felismerjuk, es megszakitjuk a generalast (a kapcsolat lezarasaval a szerver is abbahagyja).
function looksDegenerate(text) {
  const raw = text.split('\n');
  const ls = raw.map(l => l.trim()).filter(Boolean);
  if (ls.length < 6) return false;
  let same = 1, members = 0, maxMembers = 0;
  for (let i = 0; i < raw.length; i++) {
    members = /^\s+\S/.test(raw[i]) ? members + 1 : 0;
    maxMembers = Math.max(maxMembers, members);
  }
  for (let i = 1; i < ls.length; i++) { same = ls[i] === ls[i - 1] ? same + 1 : 1; if (same >= 4) return true; }
  if (maxMembers > 24) return true;
  if (ls.length >= 16) {
    const win = ls.slice(-6).join('\n');
    const before = ls.slice(0, -6).join('\n');
    if (before.includes(win)) return true;
  }
  return false;
}

async function streamChat(url, headers, body, timeout) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let text = '', finish = 'stop', degenerate = false;
  try {
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(Object.assign({}, body, { stream: true })), signal: ctrl.signal });
    if (!r.ok) throw new Error('AI hiba (' + r.status + '): ' + (await r.text()).slice(0, 300));
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    outer: for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim();
        if (d === '[DONE]') continue;
        let j;
        try { j = JSON.parse(d); } catch (e) { continue; }
        const c = j.choices && j.choices[0];
        if (!c) continue;
        if (c.delta && c.delta.content) text += c.delta.content;
        if (c.finish_reason) finish = c.finish_reason;
        if (c.delta && c.delta.content && c.delta.content.includes('\n') && looksDegenerate(text)) { degenerate = true; ctrl.abort(); break outer; }
      }
    }
  } catch (e) {
    if (!degenerate) throw e;
  } finally { clearTimeout(timer); }
  if (!text) throw new Error('Ures valasz az AI-szolgaltatotol.');
  return { text, finish: degenerate ? 'degenerate' : finish };
}

// ------------------------------------------------------------------ fajlok
const FILTERS = [{ name: 'UML Studio projekt', extensions: ['umlproj', 'json'] }];
// megnyitaskor az XMI (Modelio, UML2) is valaszthato; az importalt modell uj, mentetlen projekt lesz
const XMI_FILTER = { name: 'XMI modell (Modelio, UML2)', extensions: ['xmi', 'uml'] };
function addRecent(p) {
  const s = loadSettings();
  s.recent = [p].concat((s.recent || []).filter(x => x !== p)).slice(0, 8);
  saveSettings(s);
  rebuildMenu();
}
function readProject(p) { return { path: p, text: fs.readFileSync(p, 'utf8') }; }

ipcMain.handle('file:open', async (_e, kind) => {
  const r = await dialog.showOpenDialog(win, { filters: kind === 'xmi' ? [XMI_FILTER, ...FILTERS] : [...FILTERS, XMI_FILTER], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const res = readProject(r.filePaths[0]);
  addRecent(r.filePaths[0]);
  return res;
});
ipcMain.handle('file:read', async (_e, p) => {
  let r;
  try { r = readProject(p); } catch (e) {
    // az eltunt fajl ne maradjon a legutobbiak kozott
    if (e.code === 'ENOENT') { const s = loadSettings(); s.recent = (s.recent || []).filter(x => x !== p); saveSettings(s); rebuildMenu(); }
    throw e;
  }
  addRecent(p);
  return r;
});
ipcMain.handle('file:save', async (_e, { path: p, text, suggest }) => {
  if (!p) {
    const r = await dialog.showSaveDialog(win, { filters: FILTERS, defaultPath: (suggest || 'diagram') + '.umlproj' });
    if (r.canceled || !r.filePath) return null;
    p = r.filePath;
  }
  await writeFileAtomic(p, text);
  try { addRecent(p); } catch (e) { /* a mentes sikerult; a legutobbi fajlok listaja nem letfontossagu */ }
  return p;
});
async function writePdf(filePath, svg, width, height) {
  const w = new BrowserWindow({ show: false, width: 1000, height: 800 });
  const html = '<html><body style="margin:0">' + svg + '</body></html>';
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pw = Math.max(1, Math.round(width)), ph = Math.max(1, Math.round(height));
  const pdf = await w.webContents.printToPDF({ printBackground: true, pageSize: { width: pw / 96, height: ph / 96 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  w.destroy();
  fs.writeFileSync(filePath, pdf);
}
ipcMain.handle('file:export', async (_e, { kind, name, data, width, height }) => {
  const exts = { png: ['png'], svg: ['svg'], pdf: ['pdf'], txt: ['txt'], xmi: ['xmi'] };
  const r = await dialog.showSaveDialog(win, { filters: [{ name: kind.toUpperCase(), extensions: exts[kind] }], defaultPath: name + '.' + exts[kind][0] });
  if (r.canceled || !r.filePath) return null;
  if (kind === 'png') {
    fs.writeFileSync(r.filePath, Buffer.from(data.replace(/^data:image\/png;base64,/, ''), 'base64'));
  } else if (kind === 'pdf') {
    await writePdf(r.filePath, data, width, height);
  } else {
    fs.writeFileSync(r.filePath, data, 'utf8');
  }
  return r.filePath;
});
ipcMain.handle('settings:get', async () => { const s = loadSettings(); s.hasKey = !!s.apiKey; return s; });
ipcMain.handle('settings:set', async (_e, s) => {
  const cur = loadSettings();
  const next = Object.assign(cur, s);
  if (s.apiKey === undefined || s.apiKey === '__keep__') next.apiKey = cur.apiKey;
  saveSettings(next);
  return true;
});
ipcMain.handle('ai:status', async () => {
  const s = loadSettings();
  const m = findLocalModel();
  return { provider: s.provider, local: !!m, localDir: m ? m.dir : null, searched: modelDirs() };
});
ipcMain.handle('ai:complete', async (_e, { system, user, kind }) => {
  try { const r = await aiComplete(system, user, kind); return { ok: true, text: r.text, finish: r.finish }; } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
// megjelenes: 'system' | 'light' | 'dark' (a felulet a prefers-color-scheme erteket koveti)
const THEMES = [['system', 'Rendszer szerint'], ['light', 'Világos'], ['dark', 'Sötét']];
function currentTheme() { const t = loadSettings().theme; return THEMES.some(x => x[0] === t) ? t : 'system'; }
function setTheme(t) {
  if (!THEMES.some(x => x[0] === t)) return;
  nativeTheme.themeSource = t;
  const s = loadSettings(); s.theme = t; saveSettings(s);
  rebuildMenu();
}
nativeTheme.on('updated', () => { if (win && !win.isDestroyed()) win.webContents.send('theme', nativeTheme.shouldUseDarkColors); });
ipcMain.handle('theme:set', async (_e, t) => { setTheme(t); return true; });
ipcMain.on('dirty', (_e, v) => { dirty = !!v; });
// ---------------------------------------------------------------- mondatelemzes (UDPipe 1.2; sajat magyar es UD 2.5 angol modell; offline)
// A program es a modellek a telepito resources/nlp mappajaban vannak (fejlesztoi futtataskor: ./nlp). Kimenet: CoNLL-U.
const NLP_MODELS = { hu: 'hungarian-uml-1.1.udpipe', en: 'english-ewt-ud-2.5-191206.udpipe' };
function nlpPaths() {
  const exeName = IS_WIN ? 'udpipe.exe' : 'udpipe';
  const roots = app.isPackaged ? [path.join(process.resourcesPath, 'nlp')] : [];
  roots.push(path.join(__dirname, 'nlp'));
  for (const r of roots) {
    const exe = [path.join(r, 'bin', exeName), path.join(r, IS_WIN ? 'win' : 'linux', exeName)].find(f => fs.existsSync(f));
    if (exe && fs.existsSync(path.join(r, 'models'))) return { exe, models: path.join(r, 'models') };
  }
  return null;
}
// Linuxon a csomagbol (AppImage: csak olvashato) masolt binaris futtatasi jog nelkul lehet: ilyenkor a felhasznaloi mappaba masoljuk
function runnableExe(exe) {
  if (IS_WIN) return exe;
  try { fs.accessSync(exe, fs.constants.X_OK); return exe; } catch (e) { /* nincs futtatasi jog */ }
  const dst = path.join(app.getPath('userData'), 'nlp-bin', 'udpipe');
  try {
    if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(exe).size) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(exe, dst); }
    fs.chmodSync(dst, 0o755);
  } catch (e) { /* marad az eredeti */ }
  return dst;
}
// nyelvenkent egy tartos UDPipe folyamat (nlp-proc.js): a modell csak egyszer toltodik be
const nlpWorkers = new Map();
function nlpWorker(lang) {
  const p = nlpPaths();
  if (!p) return { error: 'A mondatelemző (UDPipe) nem található a telepítésben.' };
  const l = NLP_MODELS[lang] ? lang : 'en';
  const model = path.join(p.models, NLP_MODELS[l]);
  if (!fs.existsSync(model)) return { error: 'Hiányzik a(z) ' + l + ' nyelvi modell: ' + model };
  if (!nlpWorkers.has(l)) nlpWorkers.set(l, new UdpipeWorker(runnableExe(p.exe), model));
  return { worker: nlpWorkers.get(l) };
}
async function nlpParse(text, lang, onProgress) {
  const w = nlpWorker(lang);
  if (w.error) return { ok: false, error: w.error };
  return w.worker.parseLong(text, onProgress);
}
app.on('will-quit', () => { for (const w of nlpWorkers.values()) w.stop(); });
ipcMain.handle('nlp:parse', async (e, { text, lang }) => nlpParse(text, lang, (p) => { if (!e.sender.isDestroyed()) e.sender.send('nlp:progress', p); }));
ipcMain.handle('nlp:warm', async (_e, lang) => { const w = nlpWorker(lang || 'hu'); if (w.worker) w.worker.warm(); return { ok: !w.error }; });
ipcMain.handle('nlp:status', async () => { const p = nlpPaths(); return { ok: !!p }; });

ipcMain.handle('app:info', async () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform }));

// ------------------------------------------------------------------ menu
function send(cmd, arg) { if (win && !win.isDestroyed()) win.webContents.send('menu', cmd, arg); }
function rebuildMenu() {
  const recent = (loadSettings().recent || []).map(p => ({ label: p, click: () => send('open-path', p) }));
  const tpl = [
    { label: 'Fájl', submenu: [
      { label: 'Új projekt', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
      { label: 'Megnyitás...', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
      { label: 'Legutóbbi fájlok', submenu: recent.length ? recent : [{ label: '(nincs)', enabled: false }] },
      { type: 'separator' },
      { label: 'Mentés', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
      { label: 'Mentés másként...', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('save-as') },
      { label: 'Projekt bezárása', click: () => send('close-project') },
      { type: 'separator' },
      { label: 'Exportálás PNG-be...', click: () => send('export-png') },
      { label: 'Exportálás SVG-be...', click: () => send('export-svg') },
      { label: 'Exportálás PDF-be...', click: () => send('export-pdf') },
      { label: 'Diagram szöveges alakja (DSL)...', click: () => send('export-dsl') },
      { type: 'separator' },
      { label: 'XMI importálása (Modelio)...', click: () => send('import-xmi') },
      { label: 'Exportálás XMI-be (Modelio)...', click: () => send('export-xmi') },
      { type: 'separator' },
      { role: 'quit', label: 'Kilépés' } ] },
    { label: 'Szerkesztés', submenu: [
      { label: 'Visszavonás (Ctrl+Z)', click: () => send('undo') },
      { label: 'Újra (Ctrl+Y)', click: () => send('redo') },
      { type: 'separator' },
      { label: 'Kivágás (Ctrl+X)', click: () => send('cut') },
      { label: 'Másolás (Ctrl+C)', click: () => send('copy') },
      { label: 'Beillesztés (Ctrl+V)', click: () => send('paste') },
      { label: 'Duplikálás (Ctrl+D)', click: () => send('duplicate') },
      { label: 'Összes kijelölése (Ctrl+A)', click: () => send('select-all') },
      { label: 'Törlés (Del)', click: () => send('delete') } ] },
    { label: 'Diagram', submenu: [
      { label: 'Új diagram...', accelerator: 'CmdOrCtrl+T', click: () => send('new-diagram') },
      { label: 'Diagram átnevezése', click: () => send('rename-diagram') },
      { label: 'Diagram bezárása', accelerator: 'CmdOrCtrl+W', click: () => send('close-diagram') },
      { label: 'Diagram törlése', click: () => send('delete-diagram') },
      { type: 'separator' },
      { label: 'Automatikus elrendezés', accelerator: 'CmdOrCtrl+L', click: () => send('auto-layout') },
      { label: 'Illesztés az ablakhoz', accelerator: 'CmdOrCtrl+0', click: () => send('fit') },
      { type: 'separator' },
      { label: 'Diagram leírásból...', accelerator: 'CmdOrCtrl+G', click: () => send('describe') } ] },
    { label: 'Nézet', submenu: [
      { label: 'Nagyítás', click: () => send('zoom-in') },
      { label: 'Kicsinyítés', click: () => send('zoom-out') },
      { label: '100%', click: () => send('zoom-100') },
      { type: 'separator' },
      { label: 'Megjelenés', submenu: THEMES.map(([v, label]) => ({ label, type: 'radio', checked: currentTheme() === v, click: () => setTheme(v) })) },
      { role: 'togglefullscreen', label: 'Teljes képernyő' },
      { role: 'toggleDevTools', label: 'Fejlesztői eszközök' } ] },
    { label: 'Súgó', submenu: [
      { label: 'AI beállítások...', click: () => send('settings') },
      { label: 'Billentyűparancsok', click: () => send('help') },
      { label: 'Névjegy', click: () => send('about') } ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

// ------------------------------------------------------------------ ablak
function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 920, minWidth: 900, minHeight: 600, show: !(SELFTEST || DOCSHOTS),
    title: 'UML Studio', backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b1220' : '#f3f4f6',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('did-finish-load', () => {
    if (pendingOpen) { send('open-path', pendingOpen); pendingOpen = null; }
    if (SELFTEST) selftest();
    if (DOCSHOTS) docshots();
  });
  win.on('close', (e) => {
    if (!dirty || SELFTEST) return;
    const c = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Bezárás mentés nélkül', 'Mégse'], defaultId: 1, cancelId: 1,
      message: 'Nem mentett változtatásaid vannak.', detail: 'Ha most bezárod, a módosítások elvesznek.' });
    if (c === 1) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
}

async function selftest() {
  // Onteszt (--selftest): betoltes, minta projekt, mentes/megnyitas, exportok, kepernyokepek.
  const dir = process.env.SELFTEST_DIR || os.tmpdir();
  const report = { steps: [] };
  const step = (name, ok, extra) => report.steps.push({ name, ok: !!ok, extra });
  const js = (code) => win.webContents.executeJavaScript(code);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  try {
    await sleep(1200);
    step('startup', true, await js('JSON.stringify({title:document.title,err:window.__errors||[]})'));
    await js('window.__loadSample()');
    await sleep(300);
    const n = await js('window.__app.project.diagrams.length');
    step('sample-5-diagrams', n === 5, n);
    // mentes / megnyitas a fajlrendszeren at
    const p = path.join(dir, 'selftest-project.umlproj');
    const text = await js('JSON.stringify(window.__app.project)');
    fs.writeFileSync(p, text);
    const back = JSON.parse(readProject(p).text);
    step('save-open-roundtrip', back.diagrams.length === 5 && back.format === 'sztt-uml-studio');
    // exportok minden diagramra + kepernyokepek
    const shots = process.env.SELFTEST_SHOTS;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const names = ['class', 'usecase', 'state', 'sequence', 'activity'];
    for (let i = 0; i < 5; i++) {
      await js('window.__app.openDiagram(window.__app.project.diagrams[' + i + '].id); window.__app.editor.fit();');
      await sleep(250);
      const info = JSON.parse(await js("(async () => { const r = await import('./js/render.js'); const s = r.diagramToSVG(window.__app.diag); return JSON.stringify({ w: s.width, h: s.height, svg: s.svg }); })()"));
      const pdfPath = path.join(dir, 'selftest-' + names[i] + '.pdf');
      await writePdf(pdfPath, info.svg, info.w, info.h);
      step('export-pdf-' + names[i], fs.statSync(pdfPath).size > 1500, fs.statSync(pdfPath).size);
      fs.writeFileSync(path.join(dir, 'selftest-' + names[i] + '.svg'), info.svg);
      if (shots) fs.writeFileSync(path.join(shots, names[i] + '.png'), (await win.webContents.capturePage()).toPNG());
    }
    // diagram torlese VALODI egeresemenyekkel: fulek/modellfa helyi menuje, menusor-parancs, visszavonas, export menu
    {
      const wc = win.webContents;
      const rectOf = async (expr) => JSON.parse(await js("(() => { const e = " + expr + "; if (!e) return 'null'; const r = e.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })()"));
      const click = async (expr, button = 'left') => {
        const r = await rectOf(expr); if (!r) return false;
        wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y });
        wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button, clickCount: 1 }); await sleep(60);
        wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button, clickCount: 1 });
        if (button === 'right') await js("(() => { const e = " + expr + "; if (e && !document.querySelector('.ctx')) e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: " + r.x + ", clientY: " + r.y + " })); })()");
        await sleep(250); return true;
      };
      const byText = (sel, t) => "[...document.querySelectorAll('" + sel + "')].find(x => x.textContent.trim().endsWith('" + t + "'))";
      const count = () => js('window.__app.project.diagrams.length');
      const active = () => js('window.__app.diag.name');
      const cleanup = () => js("document.querySelectorAll('.ctx').forEach(m => m.remove()); document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); })");
      await js('window.__app.openDiagram(window.__app.project.diagrams[0].id); window.__app.openAllTabs()'); await sleep(200);
      for (const [name, target] of [['tab', "document.querySelectorAll('#tabs .tab')[4]"], ['tree', "[...document.querySelectorAll('#tree .tnode:not(.child)')][4]"]]) {
        const before = await count(), act = await active();
        await click(target, 'right'); const opened = await js("!!document.querySelector('.ctx')");
        await click(byText('.ctx-item', 'Törlés')); const asked = await js("!!document.querySelector('dialog[open]')");
        await click(byText('dialog[open] button', 'Törlés'));
        const after = await count(), act2 = await active();
        await cleanup();
        if (after < before) { await js('window.__app.undo()'); await sleep(150); }
        step('delete-diagram-' + name, opened && asked && after === before - 1 && act2 === act && await count() === before, { opened, asked, before, after, act, act2 });
      }
      const b = await count();
      await js('window.__app.openDiagram(window.__app.project.diagrams[0].id)');
      send('delete-diagram'); await sleep(300);
      await click(byText('dialog[open] button', 'Törlés'));
      const a = await count(); await cleanup();
      if (a < b) { await js('window.__app.undo()'); await sleep(150); }
      step('delete-diagram-menu', a === b - 1 && await count() === b, { b, a });
      await click("document.querySelectorAll('#tabs .tab')[4]", 'right'); await click(byText('.ctx-item', 'Átnevezés'));
      step('context-rename', await js("!!document.querySelector('dialog[open] input')")); await cleanup();
      await click("document.querySelectorAll('#tabs .tab')[4]", 'right'); await click(byText('.ctx-item', 'Duplikálás'));
      const dup = await count(); if (dup > b) { await js('window.__app.undo()'); await sleep(150); }
      step('context-duplicate', dup === b + 1 && await count() === b, { b, dup });
      await click("document.querySelector('#btnExport')");
      await js("window.__em = 0; document.querySelectorAll('.ctx-item').forEach(x => x.addEventListener('click', ev => { window.__em++; ev.stopImmediatePropagation(); ev.preventDefault(); }, true))");
      await click("document.querySelector('.ctx-item')");
      step('export-menu-clickable', await js('window.__em') === 1); await cleanup();
      // a menun kivuli kattintas tovabbra is bezarja a menut
      await click("document.querySelectorAll('#tabs .tab')[1]", 'right');
      await click("document.querySelector('#statusInfo')");
      step('context-menu-closes-outside', !(await js("!!document.querySelector('.ctx')")));
      await cleanup();
      await js('window.__app.openDiagram(window.__app.project.diagrams[0].id)');
    }
    // akadalykerules: egy harmadik elemet a kapcsolat kozepere teszunk, a vonalnak ki kell kerulnie (egyenes es derekszogu stilusban is)
    await js('window.__app.openDiagram(window.__app.project.diagrams[0].id); window.__app.editor.fit();');
    for (const style of ['straight', 'ortho']) {
      const r = JSON.parse(await js("(async () => { const R = await import('./js/render.js'); const T = await import('./js/routing.js'); const a = window.__app; const d = a.diag; d.style = '" + style + "';" +
        " const e = d.edges.find(x => x.from !== x.to && x.kind === 'association'); const ids = new Set([e.from, e.to]); const n = d.nodes.find(x => !ids.has(x.id) && x.kind === 'class');" +
        " const A = d.nodes.find(x => x.id === e.from), B = d.nodes.find(x => x.id === e.to); A.x = 40; A.y = 900; B.x = 760; B.y = 900;" +
        " const ro = R.computeRoutes(d).get(e.id).pts; const m = { x: (ro[0].x + ro[ro.length - 1].x) / 2, y: (ro[0].y + ro[ro.length - 1].y) / 2 }; n.x = Math.round(m.x - n.w / 2); n.y = Math.round(m.y - n.h / 2);" +
        " const before = T.pathHits(ro, [n], 2); a.editor.render(); a.editor.fit(); const after = R.computeRoutes(d).get(e.id).pts;" +
        " const all = R.computeRoutes(d); let hits = 0; for (const x of d.edges) { if (x.from === x.to) continue; const obs = d.nodes.filter(k => k.id !== x.from && k.id !== x.to && k.kind !== 'system'); if (T.pathHits(all.get(x.id).pts, obs, 2)) hits++; }" +
        " return JSON.stringify({ before, after: T.pathHits(after, [n], 2), pts: after.length, otherHits: hits }); })()"));
      step('route-avoid-' + style, !r.after, r);
      if (shots) { await sleep(300); fs.writeFileSync(path.join(shots, 'route-avoid-' + style + '.png'), (await win.webContents.capturePage()).toPNG()); }
    }
    // ket parhuzamos el (oroklodes + asszociacio) ugyanazon ket osztaly kozott, a kozepukre tett harmadik osztallyal:
    // egyik vonal sem mehet at rajta, es a ket kerulo ut nem fedheti/keresztezheti egymast
    for (const style of ['straight', 'ortho']) {
      const r = JSON.parse(await js("(async () => { const R = await import('./js/render.js'); const T = await import('./js/routing.js'); const a = window.__app; const d = a.diag;" +
        " const keep = { nodes: d.nodes, edges: d.edges, style: d.style }; const cls = d.nodes.filter(x => x.kind === 'class').slice(0, 3).map(x => Object.assign({}, x));" +
        " const [A, C, B] = cls; Object.assign(A, { x: 30, y: 95 }); Object.assign(C, { x: 370, y: 110 }); Object.assign(B, { x: 705, y: 75 });" +
        " d.nodes = cls; d.style = '" + style + "'; d.edges = [{ id: 'stg', kind: 'generalization', from: A.id, to: B.id, label: '', wps: [] }, { id: 'sta', kind: 'association', from: A.id, to: B.id, label: '', wps: [] }];" +
        " a.editor.render(); a.editor.fit(); const ro = R.computeRoutes(d); const p = ro.get('stg').pts, q = ro.get('sta').pts;" +
        " const hits = [p, q].filter(x => T.pathHits(x, [C], 2)).length; const oblique = [p, q].some(x => x.some((v, i) => i && Math.abs(v.x - x[i - 1].x) > 0.5 && Math.abs(v.y - x[i - 1].y) > 0.5));" +
        " await new Promise(res => setTimeout(res, " + (shots ? 400 : 0) + ")); window.__shotDone = 0;" +
        " return JSON.stringify({ hits, oblique, p: p.map(v => Math.round(v.x) + ',' + Math.round(v.y)).join(' '), q: q.map(v => Math.round(v.x) + ',' + Math.round(v.y)).join(' '), keep: 1, _k: (window.__keepRoute = keep, 0) }); })()"));
      if (shots) fs.writeFileSync(path.join(shots, 'route-parallel-' + style + '.png'), (await win.webContents.capturePage()).toPNG());
      await js("(() => { const a = window.__app, k = window.__keepRoute; Object.assign(a.diag, k); a.editor.render(); a.editor.fit(); })()");
      step('route-parallel-' + style, !r.hits && !r.oblique && r.p !== r.q, r);
    }
    // mondatelemzes a "Diagram leirasbol" parbeszedben (UDPipe, magyar es angol), a valodi gombbal
    for (const [lang, text, kind] of [['hu', 'Egy webshopban a Vásárló rendelést ad le. A Rendelés tételeket tartalmaz, minden tétel egy Termékre vonatkozik. A Vásárlónak van neve és e-mail címe. A Rendelésnek van dátuma és állapota. A Termék ára és neve mellett készletet is tárol. A Fizetés lehet Bankkártyás vagy Utalásos.', 'class'],
      ['en', 'A guest can register. A customer can log in, browse products and place orders. The administrator can add new products.', 'usecase']]) {
      await js("window.__runCommand('describe')"); await sleep(300);
      const t0 = Date.now();
      await js("(() => { const d = document.querySelector('dialog[open]'); const ta = d.querySelector('textarea'); ta.value = " + JSON.stringify(text) + "; d.querySelector('select').value = '" + kind + "'; [...d.querySelectorAll('.btn')].find(b => b.textContent === 'Mondatelemzés').click(); })()");
      let out = '';
      for (let i = 0; i < 240 && !out; i++) { await sleep(250); out = await js("(() => { const d = document.querySelector('dialog[open]'); const st = d.querySelector('.ai-status').textContent; return /kész|hiba|nem/i.test(st) && !/…$/.test(st) && (d.querySelector('.preview svg') || /hiba/i.test(st)) ? JSON.stringify({ st, dsl: d.querySelectorAll('textarea')[1].value, items: d.querySelectorAll('.nlp-item').length, tags: d.querySelectorAll('.nlp-text span').length, svg: !!d.querySelector('.preview svg') }) : ''; })()"); }
      const r = out ? JSON.parse(out) : { st: 'idotullepes' };
      r.ms = Date.now() - t0;
      const ok = r.svg && r.items > 3 && r.tags > 3 && (kind === 'class' ? /Vasarlo/.test(r.dsl) && /Rendeles.*\*- .*Tetel/.test(r.dsl) : /actor: Customer/.test(r.dsl) && /usecase: Register/.test(r.dsl));
      step('nlp-' + lang + '-' + kind, ok, r);
      if (shots) { await sleep(400); fs.writeFileSync(path.join(shots, 'nlp-' + lang + '.png'), (await win.webContents.capturePage()).toPNG()); }
      await js("(() => { const b = [...document.querySelectorAll('dialog[open] .btn')].find(x => /Mégse/.test(x.textContent)); if (b) b.click(); })()");
      await sleep(200);
    }
    if (process.env.SELFTEST_AI_DIALOG) {
      // a "Diagram leirasbol" parbeszed AI-gombja, valodi helyi modellel (hosszu szoveg: reszekre bontas + kitalalt osztalyok szurese)
      const t0 = Date.now();
      const text = fs.readFileSync(process.env.SELFTEST_AI_DIALOG, 'utf8');
      await js("window.__runCommand('describe')"); await sleep(300);
      await js("(() => { const d = document.querySelector('dialog[open]'); d.querySelector('textarea').value = " + JSON.stringify(text) + "; d.querySelector('select').value = 'class'; [...d.querySelectorAll('.btn')].find(b => b.textContent === 'AI generálás').click(); })()");
      let out = '';
      for (let i = 0; i < 1800 && !out; i++) { await sleep(1000); out = await js("(() => { const d = document.querySelector('dialog[open]'); const st = d.querySelector('.ai-status'); return /\\b(ok|err)\\b/.test(st.className) ? JSON.stringify({ st: st.textContent, dsl: d.querySelectorAll('textarea')[1].value }) : ''; })()"); }
      const r = out ? JSON.parse(out) : { st: 'idotullepes' };
      r.seconds = Math.round((Date.now() - t0) / 1000);
      step('ai-dialog', /^Kész/.test(r.st), r);
      if (shots) { await sleep(500); fs.writeFileSync(path.join(shots, 'ai-dialog.png'), (await win.webContents.capturePage()).toPNG()); }
    }
    if (process.env.SELFTEST_AI) {
      const t0 = Date.now();
      const specText = process.env.SELFTEST_AI_FILE ? fs.readFileSync(process.env.SELFTEST_AI_FILE, 'utf8') : null;
      const code = "(async () => { const d = await import('./js/describe.js'); const s = await import('./js/dsl.js'); const text = " + (specText ? JSON.stringify(specText) : 'd.EXAMPLES.usecase') +
        "; const r = await d.generateDsl(window.native, text, '" + (process.env.SELFTEST_AI_KIND || 'auto') + "', {}); if (!r.ok) return JSON.stringify({ ok: false, error: r.error }); const p = s.parseDSL(r.dsl); window.__app.addDiagramObject(p.diagram); window.__app.editor.fit(); const cnt = (x) => String(x || '').split('\\n').filter(Boolean).length;" +
        " return JSON.stringify({ ok: true, dsl: r.dsl, parts: r.parts, removed: r.removed, truncated: r.truncated, type: p.diagram.type, nodes: p.diagram.nodes.length, edges: p.diagram.edges.length, maxMembers: Math.max(0, ...p.diagram.nodes.map(n => Math.max(cnt(n.attrs), cnt(n.ops)))) }); })()";
      const r = JSON.parse(await js(code));
      step('ai-generate', r.ok && r.nodes > 0 && r.maxMembers <= 12, Object.assign(r, { seconds: Math.round((Date.now() - t0) / 1000) }));
      if (process.env.SELFTEST_SHOTS) { await sleep(500); fs.writeFileSync(path.join(process.env.SELFTEST_SHOTS, 'ai-generated.png'), (await win.webContents.capturePage()).toPNG()); }
    }

    // ---- adatvesztes elleni vedelem (A1-A6), attributumtipus, sotet megjelenes: valodi bevitellel
    {
      const wc = win.webContents, A = 'window.__app';
      const clean = () => js("document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); }); window.__loadSample(); 0");
      const prop = (l) => "[...document.querySelectorAll('#props .prow')].find(r => r.querySelector('label').textContent.startsWith('" + l + "')).querySelector('input,textarea')";
      const open = (f) => { send('open-path', f); return sleep(500); };
      const asked = () => js("!!document.querySelector('dialog[open]')");
      const stored = () => js("localStorage.getItem('uml-studio-autosave')");
      const file = path.join(dir, 'biztonsag.umlproj');
      // A2: mentes helyben szerkesztes es tulajdonsagmezo kozben
      await clean(); await sleep(200);
      await js(A + ".path = " + JSON.stringify(file) + "; " + A + ".editor.startInline(" + A + ".diag.nodes[1].id); 0"); await sleep(350);
      await js("document.querySelector('.inline-edit').select(); document.execCommand('insertText', false, 'HelybenIrt'); 0");
      send('save'); await sleep(600);
      const t2 = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      step('A2-save-inline', t2.includes('HelybenIrt') && !(await js(A + '.dirty')), t2.length);
      await js(A + ".editor.select([" + A + ".diag.nodes[2].id], false); " + A + ".openProps(); " + prop('Név') + ".focus(); " + prop('Név') + ".select(); document.execCommand('insertText', false, 'MezobenIrt'); 0");
      send('save'); await sleep(600);
      { const a2 = { saved: fs.readFileSync(file, 'utf8').includes('MezobenIrt'), focus: await js("document.activeElement === " + prop('Név')), active: await js("document.activeElement.tagName + '|' + document.activeElement.value"), dirty: await js(A + '.dirty') };
        step('A2-save-field', a2.saved && a2.focus && !a2.dirty, a2); }
      step('A6-no-temp-left', !fs.readdirSync(dir).some(f => f.endsWith('.tmp')));
      // A5: gepeles kozben is keszul automatikus mentes
      await clean();
      await js(A + ".editor.select([" + A + ".diag.nodes[2].id], false); " + A + ".openProps(); " + prop('Név') + ".focus(); document.execCommand('insertText', false, 'GepeltSzoveg'); 0"); await sleep(600);
      step('A5-autosave-typing', (await stored()).includes('GepeltSzoveg'));
      // attributum tipusa: mezobol kilepve String
      const mtoggle = "document.querySelector('#props .members[data-mode=attr] .mhead button').click()";
      await js("document.activeElement.blur(); " + A + ".editor.select([" + A + ".diag.nodes[2].id], false); " + A + ".openProps(); " + mtoggle + "; " + prop('Attrib') + ".focus(); " + prop('Attrib') + ".select(); document.execCommand('insertText', false, '- szin\\n- db : int'); document.activeElement.blur(); " + mtoggle + "; 0");
      const at = await js(A + '.diag.nodes[2].attrs');
      step('attr-default-type', at === '- szin : String\n- db : int', at);
      // A3: nyitott parbeszedablak mogott nem fut parancs, a fajlmegnyitas megvarja
      await clean();
      const n3 = await js(A + '.diag.nodes.length');
      send('new-diagram'); await sleep(150); send('new-diagram'); send('select-all'); send('delete'); send('describe'); await sleep(300);
      const d3 = await js("document.querySelectorAll('dialog[open]').length"), m3 = await js(A + '.diag.nodes.length');
      step('A3-dialog-blocks-commands', d3 === 1 && m3 === n3, { dialogs: d3, before: n3, after: m3 });
      await js(A + '.dirty = false; 0'); await open(file);
      const still = await js(A + '.path');
      await js("[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Mégse').click(); 0"); await sleep(900);
      step('A3-open-waits-for-dialog', still !== file && await js(A + '.path') === file, still);
      // A4: hibas fajl nem valthatja le a projektet
      const bads = { type: [{ id: 'a', type: 'component', name: 'K', nodes: [], edges: [] }], node: [{ id: 'a', type: 'class', name: 'K', nodes: [null] }], render: [{ id: 'a', type: 'sequence', name: 'K', nodes: [{ id: 'n', kind: 'class', name: 5, attrs: {} }], edges: [{ id: 'e', kind: 'sync', from: 'n', to: 'n', wps: 7, label: {} }] }, { id: 'b', type: 'class', name: 'B', nodes: [{ id: 'n', kind: 'class' }], edges: [{ kind: 'association', from: 'n', to: 'n', wps: 3 }] }] };
      for (const k of ['type', 'node']) {
        const bf = path.join(dir, 'hibas-' + k + '.umlproj');
        fs.writeFileSync(bf, JSON.stringify({ format: 'sztt-uml-studio', version: 1, name: 'HIBAS', diagrams: bads[k] }));
        await js(A + '.dirty = false; 0'); await open(bf);
        const st = JSON.parse(await js("JSON.stringify({ name: " + A + ".project.name, path: " + A + ".path, shown: document.querySelector('.tproj').textContent, d: " + A + ".project.diagrams.includes(" + A + ".diag) })"));
        step('A4-bad-file-' + k, st.name !== 'HIBAS' && st.path === file && st.shown === st.name && st.d && !(await stored()).includes('HIBAS'), st);
      }
      // A4: rajzolas kozbeni hiba is visszaall
      const rb = await js("(() => { const a = " + A + ", before = a.project, t = a.refreshTabs; let n = 0; a.refreshTabs = function () { if (n++ === 0) throw new Error('proba'); return t.call(a); }; try { a.setProject({ format: 'sztt-uml-studio', name: 'HIBAS', diagrams: [{ id: 'z', type: 'class', name: 'Z', nodes: [], edges: [] }] }, 'x'); return 'nincs hiba'; } catch (e) { return a.project === before && a.path !== 'x' && before.diagrams.includes(a.diag) ? 'ok' : 'nem allt vissza'; } finally { a.refreshTabs = t; } })()");
      step('A4-render-rollback', rb === 'ok', rb);
      // A1: ujrainditas utan a nem mentett munka nem mentett marad
      const reload = async () => { const p = new Promise(r => wc.once('did-finish-load', r)); wc.removeAllListeners('did-finish-load'); const q = new Promise(r => wc.once('did-finish-load', r)); wc.reload(); await q; void p; await sleep(900); };
      const errs = JSON.parse(await js('JSON.stringify(window.__errors)'));
      await clean(); await js(A + ".diag.nodes[1].name = 'NemMentett'; " + A + ".commit(); 0");
      await reload();
      const dirty1 = await js(A + '.dirty'), main1 = dirty;
      send('new'); await sleep(400);
      const ask1 = await asked();
      await js("[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Mégse')?.click(); 0"); await sleep(200);
      step('A1-restored-work-stays-unsaved', dirty1 && main1 && ask1 && (await js("JSON.stringify(" + A + ".project)")).includes('NemMentett'), { dirty1, main1, ask1 });
      // A1: gepeles kozbeni ujratoltes
      await clean(); await js(A + ".editor.startInline(" + A + ".diag.nodes[1].id); 0"); await sleep(350);
      await js("document.querySelector('.inline-edit').select(); document.execCommand('insertText', false, 'FelbeHagyott'); 0"); await sleep(50);
      const typingDirty = dirty; await reload();
      step('A1-inline-survives-reload', typingDirty && (await js("JSON.stringify(" + A + ".project)")).includes('FelbeHagyott'), { typingDirty });
      // mentett projekt ujrainditas utan mentett marad
      await clean(); await js(A + '.path = ' + JSON.stringify(file) + '; 0'); send('save'); await sleep(500); await reload();
      step('A1-saved-stays-saved', !(await js(A + '.dirty')) && await js(A + '.path') === file);
      // regi (dirty mezo nelkuli) es serult automatikus mentes
      const tamper = async (code) => { await js("window.addEventListener('beforeunload', ev => { ev.stopImmediatePropagation(); }, true); " + A + ".autosave = () => {}; " + code + "; 0"); await reload(); };
      await clean(); await tamper("(() => { const a = JSON.parse(localStorage.getItem('uml-studio-autosave')); delete a.dirty; localStorage.setItem('uml-studio-autosave', JSON.stringify(a)); })()");
      step('A1-old-autosave-format', await js(A + '.dirty'));
      await tamper("localStorage.setItem('uml-studio-autosave', '{serult')");
      step('A1-corrupt-autosave-kept', await js("localStorage.getItem('uml-studio-autosave-serult')") === '{serult' && await js(A + '.project.diagrams.length') === 1);
      // sotet megjelenes: a felulet sotet, az exportalt kep vilagos es azonos
      await clean(); await sleep(200);
      const svg = () => js("(async () => (await import('./js/render.js')).diagramToSVG(" + A + ".diag).svg)()");
      const look = async () => JSON.parse(await js("JSON.stringify({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.querySelector('#canvasWrap')).backgroundColor, fill: document.querySelector('svg.canvas [data-type=node] rect').getAttribute('fill') })"));
      const l0 = await look(), s0 = await svg();
      nativeTheme.themeSource = 'dark'; await sleep(400);
      const l1 = await look(), s1 = await svg(), l2 = await look();
      if (process.env.SELFTEST_SHOTS) fs.writeFileSync(path.join(process.env.SELFTEST_SHOTS, 'dark.png'), (await wc.capturePage()).toPNG());
      nativeTheme.themeSource = 'light'; await sleep(300);
      const l3 = await look();
      step('dark-mode', l0.t === 'light' && l1.t === 'dark' && l1.bg !== l0.bg && l1.fill !== l0.fill && l2.fill === l1.fill && JSON.stringify(l3) === JSON.stringify(l0), [l0, l1, l3]);
      step('dark-export-light', s0 === s1);
      await js("document.querySelector('#btnTheme').click(); 0"); await sleep(400);
      step('dark-toggle-button', (await look()).t === 'dark' && loadSettings().theme === 'dark');
      setTheme('system'); nativeTheme.themeSource = 'light'; await sleep(200);
      await js('window.__errors.push(...' + JSON.stringify(errs) + '); 0');
    }
    // ---- hibalista (B-F): valodi eger- es billentyuesemenyekkel
    {
      const wc = win.webContents, D = wc.debugger;
      D.attach('1.3');
      const cdp = (m, o) => D.sendCommand(m, o);
      await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
      const J = (c) => js(c.replace(/\$A/g, 'window.__app'));
      const at = async (e) => JSON.parse(await J('(() => { const e = ' + e + "; if (!e) return 'null'; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()"));
      const mouse = (type, p, o) => cdp('Input.dispatchMouseEvent', Object.assign({ type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, o));
      const click = async (e, o) => { const p = await at(e); if (!p) throw new Error('nincs ilyen elem: ' + e); await mouse('mouseMoved', p, { button: 'none', buttons: 0 }); await mouse('mousePressed', p, o); await sleep(40); await mouse('mouseReleased', p, o); await sleep(160); };
      const type = (t) => cdp('Input.insertText', { text: t });
      const keyEv = (t, k, vk, mod) => cdp('Input.dispatchKeyEvent', Object.assign({ type: t, key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk, modifiers: mod || 0 }, t === 'keyDown' && (k === 'Enter' || k === ' ') ? { text: k === ' ' ? ' ' : '\r' } : {}));
      const key = async (k, vk, mod) => { await keyEv('keyDown', k, vk, mod); await keyEv('keyUp', k, vk, mod); await sleep(120); };
      const reset = async () => { await J("document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); }); document.querySelectorAll('.ctx').forEach(d => d.remove()); $A.editor.drag = null; window.__loadSample(); $A.openAllTabs(); document.getElementById('toast').textContent = ''; document.activeElement.blur(); 0"); await sleep(200); };
      const node = (i) => "window.__app.editor.gContent.querySelector('[data-id=\"' + window.__app.diag.nodes[" + i + "].id + '\"]')";
      const prop = (l) => "[...document.querySelectorAll('#props .prow')].find(r => r.querySelector('label').textContent.startsWith('" + l + "')).querySelector('input,textarea,select')";
      const btn = (t) => "[...document.querySelectorAll('#props button')].find(b => b.textContent === '" + t + "')";
      const mf = (m, c) => "document.querySelector('#props .members[data-mode=" + m + "] " + c + "')";
      const sel = async (i) => { await J('$A.editor.select([$A.diag.nodes[' + i + '].id], false); 0'); await sleep(60); };
      const edit = async (i) => { await sel(i); await J('$A.openProps(); 0'); await sleep(80); };   // tulajdonsagablak (mint dupla kattintasra)
      const dbl = async (p) => { for (const c of [1, 2]) { await mouse('mousePressed', p, { clickCount: c }); await mouse('mouseReleased', p, { clickCount: c }); } await sleep(200); };
      const toastText = () => J("document.getElementById('toast').textContent");
      const T = async (name, fn) => { try { await reset(); const r = await fn(); step(name, r === true || (r && r.ok), r); } catch (e) { step(name, false, String(e && e.stack || e)); } };
      const F = (n, t) => { const f = path.join(dir, n); fs.writeFileSync(f, t); return f; };
      const openF = async (f) => { await J('$A.dirty = false; 0'); send('open-path', f); await sleep(500); };
      const saveDlg = dialog.showSaveDialog;
      const errs0 = JSON.parse(await J('JSON.stringify(window.__errors)'));
      const tab = (i) => "document.querySelectorAll('#tabs .tab')[" + i + ']';

      await T('B1-props-click-next-field', async () => { await edit(1); await click(prop('Név')); await key('End', 35); await type('X'); await click(mf('op', '.m-name')); await key('Home', 36); await type('QQ'); await sleep(200); const r = JSON.parse(await J("JSON.stringify({ n: $A.diag.nodes[1].name, o: $A.diag.nodes[1].ops, f: document.activeElement.className })")); return { ok: r.n === 'VasarloX' && r.o.startsWith('+ QQrendelesLead(') && r.f === 'm-name', r }; });
      await T('B1-props-tab-key', async () => { await edit(1); await click(prop('Név')); await key('End', 35); await type('X'); await key('Tab', 9); await key('End', 35); await type('YY'); const r = JSON.parse(await J("JSON.stringify({ n: $A.diag.nodes[1].name, all: $A.diag.nodes[1] })")); return { ok: r.n === 'VasarloX' && JSON.stringify(r.all).includes('YY') || (r.n === 'VasarloX' && await J("document.activeElement.tagName") === 'SELECT'), r }; });
      await T('B2-props-button-first-click', async () => { await edit(1); const n = await J('$A.diag.nodes.length'); await click(prop('Név')); await key('End', 35); await type('X'); await click(btn('Duplikálás')); return await J('$A.diag.nodes.length') === n + 1 && await J('$A.diag.nodes[1].name') === 'VasarloX'; });
      await T('B3-inline-then-tab', async () => { await J('$A.editor.startInline($A.diag.nodes[1].id); 0'); await sleep(350); await type('Atnevezve'); await click(tab(2)); return await J('$A.diag === $A.project.diagrams[2]') && await J('$A.project.diagrams[0].nodes[1].name') === 'Atnevezve' && (await J("document.querySelector('#tree').textContent")).includes('Atnevezve'); });
      await T('B3-field-then-esc', async () => { await edit(1); await click(prop('Név')); await key('End', 35); await type('Z'); await key('Escape', 27); await sleep(150); return { ok: !(await J("!!document.querySelector('dialog[open]')")) && await J('$A.diag.nodes[1].name') === 'VasarloZ' && await J('$A.history.i') === 1 && (await J("document.querySelector('#tree').textContent")).includes('VasarloZ') }; });
      await T('B3-field-then-enter', async () => { await edit(1); await click(prop('Név')); await key('End', 35); await type('Z'); await key('Enter', 13); await sleep(150); return !(await J("!!document.querySelector('dialog[open]')")) && await J('$A.diag.nodes[1].name') === 'VasarloZ'; });
      await T('B3-member-then-close-button', async () => { await edit(1); await click(mf('op', '.m-name')); await key('Home', 36); await type('QQ'); await click("[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(b => b.textContent === 'Bezárás')"); return !(await J("!!document.querySelector('dialog[open]')")) && (await J('$A.diag.nodes[1].ops')).startsWith('+ QQrendelesLead(') && await J('$A.history.i') === 1; });
      await T('P1-no-side-panel', async () => !(await J("!!document.querySelector('#right, #props')")));
      await T('P2-dblclick-node-opens-props', async () => { await J('$A.editor.fit(); 0'); await sleep(100); const p2 = await at(node(1)); const hitAt = await J("(() => { const e = document.elementFromPoint(" + p2.x + ", " + p2.y + "); return e.tagName + ' ' + (e.closest('[data-id]') ? e.closest('[data-id]').getAttribute('data-type') : '-'); })()"); await dbl(p2); const r = JSON.parse(await J("JSON.stringify({ hitAt: " + JSON.stringify(hitAt) + ", open: !!document.querySelector('dialog[open] #props'), sel: [...$A.editor.sel], id: $A.diag.nodes[1].id, inline: !!document.querySelector('.inline-edit') })")); return { ok: r.open && r.sel.length === 1 && r.sel[0] === r.id && !r.inline, r }; });
      await T('P3-dblclick-empty-diagram-props', async () => { await J('$A.editor.fit(); 0'); await sleep(100); const q = JSON.parse(await J("(() => { const r = $A.editor.svg.getBoundingClientRect(); return JSON.stringify({ x: r.left + 8, y: r.bottom - 8 }); })()")); await dbl(q); return J("!!document.querySelector('dialog[open] #props') && document.querySelector('dialog[open] .dlg-title').textContent.includes('Diagram')"); });
      await T('P4-context-menu', async () => { await J('$A.editor.fit(); 0'); await sleep(100); const p = await at(node(1)); await mouse('mousePressed', p, { button: 'right', buttons: 2 }); await mouse('mouseReleased', p, { button: 'right', buttons: 0 }); await sleep(150); const items = JSON.parse(await J("JSON.stringify([...document.querySelectorAll('.ctx-item')].map(x => x.textContent))")); const s1 = await J('$A.diag.nodes[1].id === [...$A.editor.sel][0]'); await click("[...document.querySelectorAll('.ctx-item')].find(x => x.textContent === 'Tulajdonságok…')"); return { ok: s1 && items.includes('Átnevezés (F2)') && await J("!!document.querySelector('dialog[open] #props')"), items }; });
      await T('P5-enter-opens-props', async () => { await sel(1); await J('$A.editor.svg.focus(); 0'); await key('Enter', 13); return J("!!document.querySelector('dialog[open] #props')"); });
      await T('P6-delete-in-dialog-closes', async () => { await edit(1); const n = await J('$A.diag.nodes.length'); await click(btn('Törlés')); return !(await J("!!document.querySelector('dialog[open]')")) && await J('$A.diag.nodes.length') === n - 1; });
      await T('B4-nudge-quick-undo', async () => { await sel(1); const x = await J('$A.diag.nodes[1].x'); await key('ArrowRight', 39); const x1 = await J('$A.diag.nodes[1].x'); await key('z', 90, 2); await sleep(600); const x2 = await J('$A.diag.nodes[1].x'); await key('y', 89, 2); return { ok: x1 === x + 10 && x2 === x && await J('$A.diag.nodes[1].x') === x1, x, x1, x2 }; });
      await T('B4-nudge-tab-switch-undo', async () => { await sel(1); await key('ArrowRight', 39); await click(tab(1)); await sleep(500); return await J('$A.history.i') === 1; });
      await T('B5-undo-shows-changed-diagram', async () => { const x = await J('(() => { const n = $A.diag.nodes[0], x = n.x; n.x += 10; $A.commit(); $A.openDiagram($A.project.diagrams[2].id); return x; })()'); await key('z', 90, 2); const r = await J('$A.diag === $A.project.diagrams[0]'); const u = await J('$A.diag.nodes[0].x'); return { ok: r && u === x && /Visszavonva/.test(await toastText()), r, x, u }; });
      await T('B5-undo-same-diagram-stays', async () => { await J('$A.openDiagram($A.project.diagrams[2].id); $A.diag.nodes[0].x += 10; $A.commit(); 0'); await key('z', 90, 2); return J('$A.diag === $A.project.diagrams[2]'); });
      await T('B6-esc-cancels-drag', async () => { const x = await J('$A.diag.nodes[1].x'); const p = await at(node(1)); await mouse('mousePressed', p); await mouse('mouseMoved', { x: p.x + 80, y: p.y }); const mid = await J('$A.diag.nodes[1].x'); await key('Escape', 27); await mouse('mouseMoved', { x: p.x + 120, y: p.y }); await mouse('mouseReleased', { x: p.x + 120, y: p.y }); const end = await J('$A.diag.nodes[1].x'); return { ok: mid > x && end === x && await J('$A.history.i') === 0, x, mid, end }; });
      await T('B6-drag-still-works', async () => { const x = await J('$A.diag.nodes[1].x'); const p = await at(node(1)); await mouse('mousePressed', p); await mouse('mouseMoved', { x: p.x + 80, y: p.y }); await mouse('mouseReleased', { x: p.x + 80, y: p.y }); await sleep(100); return await J('$A.diag.nodes[1].x') > x && await J('$A.history.i') === 1; });
      await T('B7-nudge-message', async () => { await J('$A.openDiagram($A.project.diagrams[3].id); $A.editor.select([$A.diag.edges[0].id], false); 0'); const y = await J('$A.diag.edges[0].y'); await key('ArrowDown', 40); await sleep(500); return await J('$A.diag.edges[0].y') === y + 10 && await J('$A.history.i') === 1; });
      await T('B8-nudge-system-moves-content', async () => { const pos = "(() => { const s = $A.diag.nodes.find(n => n.kind === 'system'), u = $A.diag.nodes.find(n => n.kind === 'usecase'), k = $A.diag.nodes.find(n => n.kind === 'actor'); return [s.x, u.x, k.x]; })()"; await J("$A.openDiagram($A.project.diagrams[1].id); $A.editor.select([$A.diag.nodes.find(n => n.kind === 'system').id], false); 0"); const a0 = await J(pos); await key('ArrowRight', 39); const a1 = await J(pos); return { ok: a1[0] === a0[0] + 10 && a1[1] === a0[1] + 10 && a1[2] === a0[2], a0, a1 }; });
      await T('B9-shift-click-deselects-edge', async () => { await J("(() => { const e = $A.editor.gContent.querySelector('[data-type=edge]'); window.__eid = e.getAttribute('data-id'); $A.editor.select([window.__eid], false); })(); 0"); const p = JSON.parse(await J("(() => { const r = $A.editor.routes.get(window.__eid).pts, a = r[0], b = r[1], s = $A.editor.screenOf({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), q = $A.editor.svg.getBoundingClientRect(); return JSON.stringify({ x: q.left + s.x, y: q.top + s.y }); })()")); await mouse('mousePressed', p, { modifiers: 8 }); await mouse('mouseReleased', p, { modifiers: 8 }); const off = await J('!$A.editor.sel.size'); await mouse('mousePressed', p, { modifiers: 8 }); await mouse('mouseReleased', p, { modifiers: 8 }); return { ok: off && await J('$A.editor.sel.has(window.__eid)'), off }; });
      await T('B10-enter-creates-diagram', async () => { send('new-diagram'); await sleep(250); await type('Enterrel'); await key('Enter', 13); await sleep(150); return await J("$A.diag.name") === 'Enterrel' && !(await J("!!document.querySelector('dialog[open]')")); });
      await T('B10-enter-after-type-choice', async () => { send('new-diagram'); await sleep(250); await click("document.querySelectorAll('dialog input[type=radio]')[2]"); await key('Enter', 13); await sleep(150); return J("$A.diag.type === 'state' && $A.project.diagrams.length === 6"); });
      await T('B10-enter-rename-once', async () => { send('rename-diagram'); await sleep(250); await type('UjNev'); await key('Enter', 13); await sleep(150); return await J('$A.diag.name') === 'UjNev' && await J('$A.history.i') === 1; });
      await T('B11-space-presses-button', async () => { await J("document.querySelector('[data-cmd=help]').focus(); 0"); await key(' ', 32); await sleep(150); return J("!!document.querySelector('dialog[open]')"); });
      await T('B11-space-pans-after-toolbar-click', async () => { const g = await J('$A.diag.grid'); await click("document.querySelector('#btnGrid')"); await keyEv('keyDown', ' ', 32); const sp = await J('$A.editor.space'); await keyEv('keyUp', ' ', 32); await sleep(100); return { ok: sp && await J('$A.diag.grid') === !g && !(await J('$A.editor.space')), sp }; });
      await T('B12-space-released-on-blur', async () => { await keyEv('keyDown', ' ', 32); const sp = await J('$A.editor.space'); await J("window.dispatchEvent(new Event('blur')); 0"); const r = await J('$A.editor.space'); await keyEv('keyUp', ' ', 32); return sp && !r; });
      // H: kez mod (a vaszon huzhato, az elemek nem mozdulnak), A: ujra kijeloles
      await T('B14-hand-mode', async () => {
        const st = async () => JSON.parse(await J("JSON.stringify({ t: $A.editor.tool.type, v: [$A.editor.view.x, $A.editor.view.y], n: $A.diag.nodes[1].x, s: $A.editor.sel.size, on: document.querySelector('#palette .pbtn.on').textContent, h: $A.history.i })"));
        const cur = (e) => J('getComputedStyle(' + e + ').cursor');
        const pull = async () => { const p = await at(node(1)); await mouse('mousePressed', p); await mouse('mouseMoved', { x: p.x + 80, y: p.y + 40 }); const c = await cur(node(1)); await mouse('mouseReleased', { x: p.x + 80, y: p.y + 40 }); await sleep(100); return c; };
        const s0 = await st(); await key('h', 72); const grab = await cur(node(1)), grabbing = await pull(), s1 = await st(), after = await cur(node(1));
        await click(tab(2)); const kept = (await st()).t; await click(tab(0)); await J('$A.editor.fit(); 0');
        await key('a', 65); const s2 = await st(), normal = await cur('$A.editor.svg'); await pull(); const s3 = await st();
        const ok = s1.t === 'hand' && s1.on === 'Kéz' && s1.v[0] === s0.v[0] + 80 && s1.v[1] === s0.v[1] + 40 && s1.n === s0.n && s1.s === 0 && s1.h === s0.h && grab === 'grab' && grabbing === 'grabbing' && after === 'grab' && kept === 'hand'
          && s2.t === 'select' && s2.on === 'Kijelölés' && normal === 'default' && s3.n > s2.n && s3.v[0] === s2.v[0];
        return { ok, s0, s1, s2, s3, grab, grabbing, after, kept, normal };
      });
      await T('B14-hand-keys-in-text', async () => {
        const letter = async (c, vk) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: c, windowsVirtualKeyCode: vk, text: c }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: c, windowsVirtualKeyCode: vk }); };
        await J('$A.editor.startInline($A.diag.nodes[1].id); 0'); await sleep(350); for (const [c, vk] of [['h', 72], ['a', 65], ['h', 72]]) await letter(c, vk);
        const t1 = await J('$A.editor.tool.type'); await key('Enter', 13); const n1 = await J('$A.diag.nodes[1].name');
        await key('h', 72); await edit(1); await click(prop('Név')); await key('End', 35); await letter('a', 65); const t2 = await J('$A.editor.tool.type'), n2 = await J('$A.diag.nodes[1].name');
        await key('Escape', 27); await sleep(100); await J('$A.editor.svg.focus(); 0'); await key('a', 65); await key('h', 72); await key('a', 65, 2); const all = await J('$A.editor.sel.size > 1 && $A.editor.tool.type === "hand"'); await key('a', 65);
        return { ok: t1 === 'select' && n1 === 'hah' && t2 === 'hand' && n2 === 'haha' && all && await J('$A.editor.tool.type') === 'select', t1, n1, t2, n2, all };
      });
      await T('B13-inline-follows-scroll-zoom', async () => { await J('$A.editor.startInline($A.diag.nodes[1].id); 0'); await sleep(350); const pos = "(() => { const i = document.querySelector('.inline-edit').getBoundingClientRect(), n = $A.diag.nodes[1], s = $A.editor.screenOf(n), q = $A.editor.svg.getBoundingClientRect(); return [i.left - q.left - s.x, i.top - q.top - s.y, i.top]; })()"; const a0 = await J(pos); const c = await at('window.__app.editor.svg'); await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: 120 }); await sleep(200); const a1 = await J(pos); await J('$A.editor.zoomAt(1.5); 0'); const a2 = await J(pos); const near = (p, q) => Math.abs(p[0] - q[0]) < 2 && Math.abs(p[1] - q[1]) < 2; return { ok: a1[2] !== a0[2] && near(a0, a1) && near(a0, a2), a0, a1, a2 }; });

      await T('C1-pending-edge-deleted-source', async () => J("(() => { const ed = $A.editor, ns = $A.diag.nodes, b = ns[3].id, n = $A.diag.edges.length; ed.setTool({ type: 'edge', kind: 'association' }); ed.edgeClick({ type: 'node', id: ns[1].id }, { x: 0, y: 0 }); ed.select([ns[1].id], false); ed.deleteSelection(); const p = ed.pending === null; ed.edgeClick({ type: 'node', id: b }, { x: 0, y: 0 }); return p && ed.pending && ed.pending.from === b && $A.diag.edges.length <= n; })()"));
      for (const what of ['resize', 'move', 'wp']) await T('C2-delete-while-' + what, async () => J("(() => { const ed = $A.editor, n = $A.diag.nodes[1], ev = { pointerId: 1, clientX: 5, clientY: 5 }; if ('" + what + "' === 'wp') { const e = $A.diag.edges[0]; ed.select([e.id], false); ed.drag = { kind: 'wp', id: e.id, i: 0 }; } else { ed.select([n.id], false); if ('" + what + "' === 'move') ed.startMove({ x: 0, y: 0 }, ev); else ed.startResize({ id: n.id, handle: 'se' }, { x: 0, y: 0 }, ev); } ed.deleteSelection(); ed.onMove(ev); ed.onUp(ev); return ed.drag === null; })()"));
      await T('C3-incomplete-file', async () => { await openF(F('hianyos.umlproj', JSON.stringify({ format: 'sztt-uml-studio', version: 1, name: 'Hianyos', diagrams: [{ id: 'a', type: 'class', name: 'K', nodes: [{ id: 'n', kind: 'class', name: 'A' }], edges: [{ id: 'e', kind: 'association', from: 'n', to: 'zz' }] }] }))); return await J("$A.project.name === 'Hianyos' && !$A.editor.gContent.innerHTML.includes('NaN') && $A.diag.edges.length === 0 && $A.dirty") && /hibás adat/.test(await toastText()); });
      await T('C4-control-char-export', async () => J("(async () => { $A.diag.nodes[1].name = 'A' + String.fromCharCode(11) + 'B' + String.fromCharCode(0xd800); const r = await import('./js/render.js'), s = r.diagramToSVG($A.diag); if (new DOMParser().parseFromString(s.svg, 'image/svg+xml').querySelector('parsererror')) return false; const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('kep')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.svg); }); return img.width > 0; })()"));
      await T('C5-paste-into-other-type', async () => J("(() => { const a = $A; a.editor.selectAll(); a.editor.copy(); a.openDiagram(a.project.diagrams[2].id); const n = a.diag.nodes.length; a.editor.paste(); const none = a.diag.nodes.length === n; a.openDiagram(a.project.diagrams[0].id); const m = a.diag.nodes.length, e = a.diag.edges.length; a.editor.paste(); return none && a.diag.nodes.length === 2 * m && a.diag.edges.length === 2 * e; })()"));
      await T('C6-edge-kind-rules', async () => J("(() => { const e = $A.diag.edges.find(x => x.kind === 'association'); $A.editor.select([e.id], false); $A.openProps(); const o = [...document.querySelectorAll('#props select option')].map(x => x.value); return !o.includes('noteLink') && !o.includes('realization') && o.includes('composition'); })()"));
      await T('C6-reverse-rule', async () => { await J("$A.editor.select([$A.diag.edges.find(x => x.kind === 'realization').id], false); window.__f = $A.diag.edges.find(x => x.kind === 'realization').from; $A.openProps(); 0"); await click(btn('Irány megfordítása')); return J("$A.diag.edges.find(x => x.kind === 'realization').from === window.__f"); });
      await T('C6-node-kind-rule', async () => J("(() => { const n = $A.diag.nodes.find(x => x.kind === 'interface'); $A.editor.select([n.id], false); $A.openProps(); const s = document.querySelector('#props select'); s.value = 'class'; s.dispatchEvent(new Event('change')); const kept = n.kind === 'interface' && document.querySelector('#props select').value === 'interface'; const c = $A.diag.nodes.find(x => x.name === 'Termek'); $A.editor.select([c.id], false); $A.openProps(); const t = document.querySelector('#props select'); t.value = 'interface'; t.dispatchEvent(new Event('change')); return kept && c.kind === 'interface'; })()"));

      await T('D-text-view-roundtrip', async () => J("(async () => { const m = await import('./js/dsl.js'); for (const d of $A.project.diagrams) { d.nodes[0].name = 'Ékezetes név'; d.nodes.push(Object.assign({}, d.nodes[0], { id: 'nn', kind: 'note', name: '', text: 'Egy \"megjegyzés\"' })); const r = m.parseDSL(m.toDSL(d), 'auto'), c = x => x.nodes.filter(n => n.kind !== 'system').length; if (r.warnings.length || r.diagram.type !== d.type || c(r.diagram) !== c(d) || r.diagram.edges.length !== d.edges.length) return d.type + m.toDSL(d); } return true; })()"));

      await T('E1-missing-recent-file', async () => { const f = path.join(dir, 'nincs-ilyen.umlproj'); const st = loadSettings(); st.recent = [f]; saveSettings(st); await openF(f); return /nem található/.test(await toastText()) && !loadSettings().recent.includes(f); });
      await T('E2-text-export-error', async () => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path.join(dir, 'nincs-mappa', 'x.txt') }); send('export-dsl'); await sleep(250); await click("[...document.querySelectorAll('dialog button')].find(b => b.textContent.startsWith('Mentés'))"); const vis = await J("document.getElementById('toast').matches(':popover-open')"); return /nem található/.test(await toastText()) && vis; });
      await T('E3-bom-file', async () => { const t = await J("JSON.stringify(Object.assign({}, $A.project, { name: 'BOMOS' }))"); await openF(F('bom.umlproj', '﻿' + t)); return J("$A.project.name === 'BOMOS' && !$A.dirty"); });
      await T('E4-save-name', async () => { let got; dialog.showSaveDialog = async (_w, o) => { got = o.defaultPath; return { canceled: true }; }; await J("$A.project.name = 'Webshop 1/2: terv?'; $A.path = null; 0"); send('save'); await sleep(250); return got === 'Webshop 1_2_ terv_.umlproj'; });
      await T('E5-empty-diagram-name', async () => { await J('$A.editor.clearSelection(); $A.openProps(); 0'); const n = await J('$A.diag.name'); await click(prop('Név')); await J("document.activeElement.select(); 0"); await key('Delete', 46); await key('Tab', 9); await sleep(100); return { ok: await J('$A.diag.name') === n && (await J(tab(0) + '.textContent')).replace(/×$/, '').endsWith(n) && /nem lehet üres/.test(await toastText()), n }; });

      await T('F1-view-kept-per-tab', async () => J("(() => { const a = $A; a.editor.zoomTo(2.5); a.editor.view.x = -77; a.editor.applyView(); a.openDiagram(a.project.diagrams[2].id); const o = a.editor.view.s; a.openDiagram(a.project.diagrams[0].id); return o !== 2.5 && a.editor.view.s === 2.5 && a.editor.view.x === -77; })()"));
      await T('F2-active-tab-remembered', async () => { await sleep(700); await J('$A.openDiagram($A.project.diagrams[3].id); 0'); await sleep(500); return J("JSON.parse(localStorage.getItem('uml-studio-autosave')).active === $A.diag.id"); });
      await T('F3-undo-to-saved-is-clean', async () => { await J('$A.path = ' + JSON.stringify(path.join(dir, 'f3.umlproj')) + '; 0'); send('save'); await sleep(400); const a0 = await J('$A.dirty'); await J('$A.diag.nodes[0].x += 10; $A.commit(); 0'); const a1 = await J('$A.dirty'); await J('$A.undo(); 0'); await sleep(50); const a2 = await J('$A.dirty'), m2 = dirty; await J('$A.redo(); 0'); const a3 = await J('$A.dirty'); send('save'); await sleep(400); await J('$A.undo(); 0'); const a4 = await J('$A.dirty'); return { ok: !a0 && a1 && !a2 && !m2 && a3 && a4, a0, a1, a2, m2, a3, a4 }; });
      await T('F3-unsaved-stays-dirty', async () => { await J('$A.diag.nodes[0].x += 10; $A.commit(); $A.undo(); 0'); return J('$A.dirty'); });
      await T('F4-many-analyses', async () => { const t0 = Date.now(); for (let i = 0; i < 12; i++) { const r = await Promise.race([J("window.native.nlpParse('A tanár " + i + " jegyet ír be.', 'hu').then(r => r.ok)"), sleep(20000).then(() => 'fagyas')]); if (r !== true) return { ok: false, i, r }; } return { ok: true, ms: Date.now() - t0 }; });

      // G: osztalytagok tablazata es ellenorzese, asszociaciovegek, kezi derekszogu utvonal, fragmens operandusai, forgatas, uzenet-muvelet, uj elemek
      const diagOf = (i) => J('$A.openDiagram($A.project.diagrams[' + i + '].id); 0').then(() => sleep(150));
      const addNode = (k, x, y, extra) => J("import('./js/model.js').then(M => { const n = M.makeNode($A.diag, '" + k + "', " + x + ", " + y + "); Object.assign(n, " + JSON.stringify(extra || {}) + "); $A.diag.nodes.push(n); $A.editor.render(); $A.commit(); return n.id; })");
      await T('G1-member-type-from-project', async () => {
        await edit(1); await click(btn('+ Új attribútum')); await type('hos'); await key('Tab', 9); await J('document.activeElement.select(); 0'); await type('HeroKarakter'); await sleep(150);
        const bad = await J(mf('attr', '.mrow.bad') + ' !== null'), badge = await J("!!$A.editor.gContent.querySelector('[data-problems] .problem')");
        await J('document.activeElement.select(); 0'); await type('Rendeles'); await key('Tab', 9); await sleep(150);
        const r = { bad, badge, after: await J(mf('attr', '.mrow.bad') + ' === null'), attrs: await J('$A.diag.nodes[1].attrs'), opts: await J("[...document.getElementById('uml-types').options].map(o => o.value).includes('Rendeles')"), badge2: await J("!!$A.editor.gContent.querySelector('[data-problems] .problem')") };
        return { ok: r.bad && r.badge && r.after && r.attrs.includes('- hos : Rendeles') && r.opts && !r.badge2, r };
      });
      await T('G2-op-validation', async () => { await J("$A.diag.nodes[1].ops = '+ f(x : Kutya) : int\\n+ f(x : Kutya) : int'; 0"); await edit(1); const n = await J("document.querySelectorAll('#props .members[data-mode=op] .mrow.bad').length"); const m = await J(mf('op', '.err-msg') + '.textContent'); return { ok: n === 2 && /Kutya/.test(m), n, m }; });
      await T('G3-assoc-ends-separate', async () => {
        const id = await J("$A.diag.edges.find(e => e.kind === 'composition').id"); await J("$A.editor.select(['" + id + "'], false); $A.openProps(); 0"); await sleep(80);
        const setAgg = (end, v) => J("(() => { const s = document.querySelector('#props .end[data-end=" + end + "] select'); s.value = '" + v + "'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()");
        const e = () => J("JSON.stringify((({ kind, srcAgg, tgtAgg }) => ({ kind, srcAgg, tgtAgg }))($A.diag.edges.find(e => e.id === '" + id + "')))").then(JSON.parse);
        await setAgg('src', 'none'); const a = await e(); await setAgg('tgt', 'shared'); const b = await e(); await setAgg('src', 'composite'); const c = await e();
        return { ok: a.kind === 'association' && b.kind === 'aggregation' && b.tgtAgg === 'shared' && c.srcAgg === 'composite' && c.tgtAgg === 'shared', a, b, c };
      });
      await T('G4-ortho-segment-drag', async () => {
        await J("$A.diag.style = 'ortho'; $A.editor.render(); 0");
        const id = await J("$A.diag.edges.find(e => e.kind === 'composition').id"); await J("$A.editor.select(['" + id + "'], false); 0"); await sleep(80);
        const h = "document.querySelector('[data-seg]')"; if (!(await J('!!' + h))) return { ok: false, why: 'nincs szakaszfogantyu' };
        const p = await at(h), ns = await J(h + ".style.cursor || getComputedStyle(" + h + ").cursor"), d = /ns/.test(ns) ? { x: 0, y: 30 } : { x: 30, y: 0 };
        await mouse('mouseMoved', p, { button: 'none', buttons: 0 }); await mouse('mousePressed', p); await mouse('mouseMoved', { x: p.x + d.x / 2, y: p.y + d.y / 2 }); await mouse('mouseMoved', { x: p.x + d.x, y: p.y + d.y }); await mouse('mouseReleased', { x: p.x + d.x, y: p.y + d.y }); await sleep(150);
        const r = JSON.parse(await J("JSON.stringify({ owps: $A.diag.edges.find(e => e.id === '" + id + "').owps, pts: $A.editor.routes.get('" + id + "').pts, h: $A.history.i })"));
        const orth = r.pts.every((q, i) => !i || Math.abs(q.x - r.pts[i - 1].x) < 0.6 || Math.abs(q.y - r.pts[i - 1].y) < 0.6);
        return { ok: r.owps.length > 0 && orth && r.h === 1, r, ns };
      });
      await T('G4b-ortho-segment-over-boxes', async () => {
        // a jobbra kihuzott, majd a dobozok fole visszahuzott szakasz az elemek aljan/tetejen csatlakozik, a feliratok kivul maradnak
        await diagOf(0);
        const shot = async (name) => { if (process.env.SELFTEST_SHOTS) { await sleep(400); await wc.capturePage(); await sleep(200); fs.writeFileSync(path.join(process.env.SELFTEST_SHOTS, name + '.png'), (await wc.capturePage()).toPNG()); } };
        const ids = JSON.parse(await J("import('./js/model.js').then(M => { const d = $A.diag; d.style = 'ortho'; const mk = (name, x, y, attrs) => { const n = M.makeNode(d, 'class', x, y); Object.assign(n, { name, attrs, ops: '' }); d.nodes.push(n); return n.id; }; const a = mk('Fizetes', 1500, 100, '- id : UUID\\n- mod : FizetesiMod\\n- osszeg : int\\n- szolgaltatoAzonosito : String'), b = mk('Rendeles', 1510, 380, '- id : UUID\\n- letrehozva : DateTime\\n- osszeg : int'); const e = M.makeEdge('association', a, b); Object.assign(e, { srcMult: '0..*', srcRole: 'fizetesek', tgtMult: '1' }); d.edges.push(e); $A.editor.render(); $A.commit(); $A.editor.view = { x: -1200, y: 40, s: 1 }; $A.editor.applyView(); $A.editor.select([e.id], false); return JSON.stringify({ a, b, e: e.id }); })"));
        await sleep(200);
        const n = (id) => "$A.diag.nodes.find(n => n.id === '" + id + "')", e = "$A.diag.edges.find(e => e.id === '" + ids.e + "')";
        const auto = JSON.parse(await J("JSON.stringify($A.editor.routes.get('" + ids.e + "').pts)"));
        // a jobb oldalon kerulo allapot
        await J("(() => { const a = " + n(ids.a) + ", b = " + n(ids.b) + ", x = a.x + a.w + 100; " + e + ".owps = [{ x, y: Math.round(a.y + a.h / 2) }, { x, y: Math.round(b.y + b.h / 2) }]; $A.editor.render(); $A.editor.drawOverlay(); return 0; })()"); await sleep(120);
        const side = JSON.parse(await J("JSON.stringify($A.editor.routes.get('" + ids.e + "').pts)"));
        await shot('G4b-1-oldalt');
        const p = await at("document.querySelector('[data-seg=\"1\"]')"), s = await J('$A.editor.view.s'), dx = -170 * s;
        await mouse('mouseMoved', p, { button: 'none', buttons: 0 }); await mouse('mousePressed', p); await mouse('mouseMoved', { x: p.x + dx / 2, y: p.y }); await mouse('mouseMoved', { x: p.x + dx, y: p.y }); await sleep(80);
        await shot('G4b-2-huzas'); await mouse('mouseReleased', { x: p.x + dx, y: p.y }); await sleep(150);
        await shot('G4b-3-kesz');
        const r = JSON.parse(await J("JSON.stringify({ pts: $A.editor.routes.get('" + ids.e + "').pts, owps: " + e + ".owps, a: (({ x, y, w, h }) => ({ x, y, w, h }))(" + n(ids.a) + "), b: (({ x, y, w, h }) => ({ x, y, w, h }))(" + n(ids.b) + ") })"));
        const ok = side.length === 4 && r.pts.length === 2 && r.pts[0].x === r.pts[1].x && r.pts[0].y === r.a.y + r.a.h && r.pts[1].y === r.b.y && r.owps.length === 1;
        await J("$A.diag.edges = $A.diag.edges.filter(e => e.id !== '" + ids.e + "'); $A.diag.nodes = $A.diag.nodes.filter(n => n.id !== '" + ids.a + "' && n.id !== '" + ids.b + "'); $A.editor.clearSelection(); $A.editor.render(); $A.commit(); $A.editor.fit(); 0");
        return { ok, auto, side, r };
      });
      await T('G5-fragment-operands', async () => {
        await diagOf(3); const id = await addNode('fragment', 40, 260); await J("$A.editor.select(['" + id + "'], false); $A.openProps(); 0"); await sleep(80);
        const f = "$A.diag.nodes.find(n => n.id === '" + id + "')";
        const a = await J(f + '.parts.length'), lines = await J("$A.editor.gContent.querySelectorAll('[data-id=\"" + id + "\"] [data-part-line]').length");
        const op = (v) => J("(() => { const s = " + prop('Operátor') + "; s.value = '" + v + "'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()");
        await op('opt'); const b = await J(f + '.parts.length'); await op('par'); const c = await J(f + '.parts.length');
        await click(btn('+ Új operandus')); const d = await J(f + '.parts.length');
        return { ok: a === 1 && b === 0 && c === 1 && d === 2, a, b, c, d, lines };
      });
      await T('G6-message-bound-to-operation', async () => {
        await diagOf(3); await J("$A.diag.nodes[1].name = 's : Vasarlo'; $A.editor.render(); $A.commit(); 0");
        const id = await J('$A.diag.edges[0].id'); const badge = await J("!!$A.editor.gContent.querySelector('[data-problems] .problem[data-id=\"" + id + "\"]')");
        await J("$A.editor.select(['" + id + "'], false); $A.openProps(); 0"); await sleep(80);
        await J("(() => { const s = " + prop('Művelet') + "; s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()"); await sleep(80);
        const r = { badge, label: await J('$A.diag.edges[0].label'), badge2: await J("!!$A.editor.gContent.querySelector('[data-problems] .problem[data-id=\"" + id + "\"]')"), unknown: await J("$A.diag.nodes[2].name = 'x : Nincs'; $A.editor.render(); !!$A.editor.gContent.querySelector('[data-problems] .problem')") };
        return { ok: r.badge && r.label === 'rendelesLead()' && !r.badge2 && r.unknown, r };
      });
      await T('G7-rotate-bar-and-lane', async () => {
        await diagOf(4); const b = await addNode('bar', 600, 100), l = await addNode('swimlane', 700, 40);
        const wh = (id) => J("JSON.stringify((n => [n.w, n.h, !!n.horizontal])($A.diag.nodes.find(n => n.id === '" + id + "')))");
        const b0 = await wh(b), l0 = await wh(l);
        await J("$A.editor.select(['" + b + "', '" + l + "'], false); $A.editor.rotate(); 0");
        const b1 = await wh(b), l1 = await wh(l); await J('$A.undo(); 0'); const b2 = await wh(b);
        return { ok: b0 === '[90,8,false]' && b1 === '[8,90,false]' && JSON.parse(l1)[2] === true && JSON.parse(l1)[0] === JSON.parse(l0)[1] && b2 === b0, b0, b1, l0, l1, b2 };
      });
      await T('G8-new-kinds', async () => {
        await diagOf(4); const s = await addNode('sendSignal', 600, 40, { name: 'Jel' }), o = await addNode('object', 600, 200, { name: 'r : Rendeles' });
        const cc = await J("import('./js/model.js').then(M => [M.canConnect('activity', 'objectFlow', $A.diag.nodes[0], $A.diag.nodes.find(n => n.id === '" + o + "')), M.canConnect('activity', 'objectFlow', $A.diag.nodes[0], $A.diag.nodes.find(n => n.id === '" + s + "'))])");
        await diagOf(2); const c = await addNode('composite', 500, 40, { name: 'Fizetes' });
        const st = await J("import('./js/model.js').then(M => M.canConnect('state', 'transition', $A.diag.nodes[0], $A.diag.nodes.find(n => n.id === '" + c + "')))");
        const drawn = await J("!!$A.editor.gContent.querySelector('[data-id=\"" + c + "\"]')");
        return { ok: cc[0] === null && !!cc[1] && st === null && drawn, cc, st, drawn };
      });
      await T('G9-package-history-destroy', async () => {
        const pk = await addNode('package', 20, 300, { name: 'webshop', w: 300, h: 200 }), cl = await J('$A.diag.nodes[1].id');
        const cc = await J("import('./js/model.js').then(M => { const f = id => $A.diag.nodes.find(n => n.id === id); return [M.canConnect('class', 'dependency', f('" + cl + "'), f('" + pk + "')), M.canConnect('class', 'association', f('" + cl + "'), f('" + pk + "'))]; })");
        const tab = await J("!!$A.editor.gContent.querySelector('[data-id=\"" + pk + "\"] rect')");
        await diagOf(2); const h = await addNode('deepHistory', 500, 40), t = await addNode('terminate', 500, 140);
        const hs = await J("import('./js/model.js').then(M => { const f = id => $A.diag.nodes.find(n => n.id === id); return [M.canConnect('state', 'transition', f('" + h + "'), $A.diag.nodes[1]), M.canConnect('state', 'transition', f('" + t + "'), $A.diag.nodes[1])]; })");
        const htext = await J("$A.editor.gContent.querySelector('[data-id=\"" + h + "\"]').textContent");
        await diagOf(3);
        await J("import('./js/model.js').then(M => { const l = $A.diag.nodes, e = M.makeEdge('destroy', l[1].id, l[2].id); e.y = 400; const g = M.makeEdge('sync', l[0].id, l[2].id); g.y = 460; $A.diag.edges.push(e, g); $A.editor.render(); $A.commit(); return 0; })");
        const line = await J("(() => { const ln = $A.editor.gContent.querySelector('[data-id=\"' + $A.diag.nodes[2].id + '\"] line'); return +ln.getAttribute('y2'); })()");
        const probs = await J("[...$A.editor.gContent.querySelectorAll('[data-problems] .problem title')].map(t => t.textContent).join('|')");
        const dsl = await J("import('./js/dsl.js').then(D => D.toDSL($A.diag))");
        return { ok: cc[0] === null && !!cc[1] && tab && hs[0] === null && !!hs[1] && htext === 'H*' && Math.abs(line - 400) < 1 && /meg van szüntetve/.test(probs) && /: destroy/.test(dsl), cc, hs, htext, line, probs };
      });
      await T('G10-datatype-nary-regions-pins-actor', async () => {
        const F = "const f = id => $A.diag.nodes.find(n => n.id === id);";
        await diagOf(0); const dt = await addNode('datatype', 900, 40, { name: 'Penz', attrs: '- osszeg : double' }), na = await addNode('naryAssoc', 900, 300, { name: 'Foglal' });
        const cl = await J('$A.diag.nodes.find(n => n.kind === "class").id');
        await J(F + " f('" + cl + "').attrs = '- ar : Penz'; $A.editor.render(); 0");
        const typeOk = await J("!$A.editor.gContent.querySelector('[data-problems] .problem[data-id=\"" + cl + "\"]')");
        const cc = await J("import('./js/model.js').then(M => { " + F + " return [M.canConnect('class', 'association', f('" + cl + "'), f('" + na + "')), M.canConnect('class', 'generalization', f('" + cl + "'), f('" + na + "'))]; })");
        const ac = await J("import('./js/dsl.js').then(D => { const e = $A.diag.edges.find(x => x.kind === 'association' || x.kind === 'aggregation' || x.kind === 'composition'); e.assocClass = '" + cl + "'; $A.editor.render(); return D.toDSL($A.diag); })");
        await diagOf(1); const uc = await addNode('usecase', 600, 400, { name: 'Kupon', extPoints: 'Fizetes' });
        const ep = await J("$A.editor.gContent.querySelector('[data-id=\"" + uc + "\"]').textContent");
        await diagOf(2); const cp = await addNode('composite', 600, 300, { name: 'Par', w: 300, h: 240, minW: 300, minH: 240, parts: [{ dy: 130, guard: 'R2' }] });
        const reg = await J("$A.editor.gContent.querySelectorAll('[data-id=\"" + cp + "\"] line[stroke-dasharray]').length");
        await diagOf(4); const act = await J('$A.diag.nodes.find(n => n.kind === "action").id');
        const pin = await J("import('./js/model.js').then(M => { " + F + " const a = f('" + act + "'), p = M.makeNode($A.diag, 'outputPin', a.x + a.w - 4, a.y + 10); $A.diag.nodes.push(p); $A.editor.snapPin(p); $A.editor.select([a.id], false); const x0 = p.x; $A.editor.nudge(20, 0); return [p.x - x0, p.x + p.w / 2 - a.x - a.w]; })");
        await diagOf(3); await J("$A.diag.nodes[0].actor = true; $A.editor.render(); 0");
        const actor = await J("!!$A.editor.gContent.querySelector('[data-id=\"' + $A.diag.nodes[0].id + '\"] circle')");
        const r = { typeOk, cc, ac: /assocclass: /.test(ac), ep, reg, pin, actor };
        return { ok: typeOk && cc[0] === null && !!cc[1] && r.ac && /extension points/.test(ep) && reg >= 2 && pin[0] === 20 && pin[1] === 0 && actor, r };
      });
      await T('G11-interruptible-region', async () => {
        await diagOf(4);
        const r = await J("import('./js/model.js').then(M => { const add = (k, x, y, o) => { const n = M.makeNode($A.diag, k, x, y); Object.assign(n, o || {}); $A.diag.nodes.push(n); return n; }; const g = add('interruptRegion', 1200, 300, { w: 300, h: 180, minW: 300, minH: 180 }), a = add('acceptEvent', 1250, 350, { name: 'Megse' }), b = add('action', 1600, 350, { name: 'Vissza' }), c = add('action', 1300, 420, { name: 'Belso' }); const ok = M.makeEdge('flow', a.id, b.id), bad = M.makeEdge('flow', a.id, c.id); ok.interrupting = bad.interrupting = true; $A.diag.edges.push(ok, bad); $A.editor.render(); $A.commit(); const probs = [...$A.editor.gContent.querySelectorAll('[data-problems] .problem')].map(p => p.getAttribute('data-id')); return [probs.includes(ok.id), probs.includes(bad.id), $A.editor.gContent.querySelectorAll('[data-id=\"' + ok.id + '\"] polyline').length, !!M.canConnect('activity', 'flow', g, b)]; })");
        const dsl = await J("import('./js/dsl.js').then(D => D.toDSL($A.diag))");
        return { ok: r[0] === false && r[1] === true && r[2] >= 4 && r[3] && /Megse -> Vissza : interrupt/.test(dsl), r };
      });
      await T('G12-new-member-keeps-visibility', async () => {
        await edit(1); await click(btn('+ Új attribútum')); await sleep(150);
        const focused = await J('document.activeElement.value');
        await J("(() => { const rs = document.querySelectorAll('#props .members[data-mode=attr] .mrow'), s = rs[rs.length - 1].querySelector('select'); s.value = '#'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()"); await sleep(200);
        const attrs = await J('$A.diag.nodes[1].attrs'), rows = await J("document.querySelectorAll('#props .members[data-mode=attr] .mrow').length");
        return { ok: focused === 'attribute1' && /# attribute1 : String/.test(attrs) && rows >= 1, focused, attrs, rows };
      });
      await T('G13-close-tabs-and-project', async () => {
        const n0 = await J('$A.tabs.length'), id = await J('$A.project.diagrams[1].id');
        await click("[...document.querySelectorAll('#tabs .tab')].find(t => t.textContent.includes('" + "Használati" + "')).querySelector('.tclose')");
        const r = { n0, n1: await J('$A.tabs.length'), kept: await J('$A.project.diagrams.length'), shown: await J("document.querySelectorAll('#tabs .tab:not(.add)').length") };
        await click("[...document.querySelectorAll('#tree .tnode:not(.child)')][1]"); r.back = await J("$A.tabs.includes('" + id + "') && $A.diag.id === '" + id + "'");
        await J("$A.closeOtherTabs(); 0"); r.only = await J('$A.tabs.length');
        await J("$A.dirty = false; window.__runCommand('close-project'); 0"); await sleep(300);
        r.closed = await J('$A.project.name'); r.tabs = await J('$A.tabs.length');
        return { ok: r.n0 === 5 && r.n1 === 4 && r.kept === 5 && r.shown === 4 && r.back && r.only === 1 && r.closed === 'Névtelen projekt' && r.tabs === 1, r };
      });
      // 1.6.0: XMI, modell-ellenorzes, statikus / absztrakt tag, szereplo szerepe, ativeles, alallapotgep
      await T('H1-xmi-export-import', async () => {
        const f = path.join(dir, 'selftest.xmi'), openDlg = dialog.showOpenDialog;
        try { fs.unlinkSync(f); } catch (e) { /* nincs */ }
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
        send('export-xmi'); await sleep(600);
        const x = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
        await J('$A.dirty = false; 0'); send('import-xmi'); await sleep(800);
        dialog.showOpenDialog = openDlg;
        const r = JSON.parse(await J("JSON.stringify({ n: $A.project.diagrams.length, types: $A.project.diagrams.map(d => d.type).join(','), path: $A.path, dirty: $A.dirty, nodes: $A.project.diagrams.map(d => d.nodes.length).join(','), toast: document.getElementById('toast').textContent })"));
        return { ok: /^<\?xml[\s\S]*<uml:Model xmi:version="2.1"/.test(x) && r.n === 5 && r.types === 'class,usecase,state,sequence,activity' && r.path === null && r.dirty && /XMI importálva/.test(r.toast), r, size: x.length };
      });
      await T('H2-validation-panel', async () => {
        await J("(async () => { const M = await import('./js/model.js'); const d = $A.project.diagrams[1]; $A.openDiagram(d.id); const n = M.makeNode(d, 'actor', 900, 600); n.name = 'Magányos'; d.nodes.push(n); $A.commit(); })()"); await sleep(200);
        const r = JSON.parse(await J("JSON.stringify({ items: document.querySelectorAll('#checks .citem').length, list: $A.checkList().length, title: document.getElementById('checkTitle').textContent, hit: [...document.querySelectorAll('#checks .citem')].some(x => x.textContent.includes('Magányos')) })"));
        await J("$A.openDiagram($A.project.diagrams[0].id); [...document.querySelectorAll('#checks .citem')].find(x => x.textContent.includes('Magányos')).scrollIntoView({ block: 'center' }); 0"); await sleep(100);
        await click("[...document.querySelectorAll('#checks .citem')].find(x => x.textContent.includes('Magányos'))");
        const sel = await J("$A.diag === $A.project.diagrams[1] && $A.editor.sel.size === 1 && $A.diag.nodes.find(n => $A.editor.sel.has(n.id)).name === 'Magányos'");
        await click('document.getElementById("checkTitle")'); const hidden = await J("getComputedStyle(document.getElementById('checks')).display === 'none'"); await click('document.getElementById("checkTitle")');
        return { ok: r.items === r.list && r.hit && sel && hidden && /Ellenőrzés\d+/.test(r.title), r, sel, hidden };
      });
      await T('H3-static-abstract-members', async () => {
        await J("$A.diag.nodes[1].attrs = '- db : int {static}'; $A.diag.nodes[1].ops = '+ f() {abstract}'; $A.diag.nodes[1].abstract = true; $A.commit(); $A.editor.render(); 0");
        const look = JSON.parse(await J("(() => { const g = " + node(1) + "; const t = [...g.querySelectorAll('text')]; const a = t.find(x => x.textContent === '- db : int'), o = t.find(x => x.textContent === '+ f()'); return JSON.stringify({ a: a && a.getAttribute('text-decoration'), o: o && o.getAttribute('font-style'), raw: t.some(x => /\\{static\\}|\\{abstract\\}/.test(x.textContent)) }); })()"));
        await edit(1); await click(mf('attr', '.m-mod input')); await sleep(100);
        const attrs = await J('$A.diag.nodes[1].attrs');
        return { ok: look.a === 'underline' && look.o === 'italic' && !look.raw && attrs === '- db : int', look, attrs };
      });
      await T('H4-interface-rules', async () => J("(async () => { const M = await import('./js/model.js'); const d = $A.diag, c = d.nodes.find(n => n.kind === 'class'), i = M.makeNode(d, 'interface', 0, 0), j = M.makeNode(d, 'interface', 0, 0); return !!M.canConnect('class', 'generalization', c, i) && !!M.canConnect('class', 'realization', i, j) && !M.canConnect('class', 'generalization', i, j) && !M.canConnect('class', 'realization', c, i); })()"));
      await T('H5-edge-hops', async () => {
        const r = JSON.parse(await J("(async () => { const M = await import('./js/model.js'); const d = M.newDiagram('class', 'Kereszt'); const mk = (x, y, n) => { const c = M.makeNode(d, 'class', x, y); c.name = n; d.nodes.push(c); return c; }; const a = mk(0, 150, 'A'), b = mk(500, 150, 'B'), c = mk(250, 0, 'C'), e = mk(250, 320, 'D'); d.edges.push(M.makeEdge('association', a.id, b.id), M.makeEdge('dependency', c.id, e.id)); $A.addDiagramObject(d); const on = document.querySelectorAll('#canvas [data-hops]').length; $A.openProps(); const box = [...document.querySelectorAll('#props label')].find(l => l.textContent.includes('Átívelés')).querySelector('input'); box.click(); const off = document.querySelectorAll('#canvas [data-hops]').length; return JSON.stringify({ on, off, flag: d.hops }); })()"));
        return { ok: r.on === 1 && r.off === 0 && r.flag === false, r };
      });
      await T('H6-submachine-reference', async () => {
        await J("(async () => { const M = await import('./js/model.js'); const d = $A.project.diagrams[2]; $A.openDiagram(d.id); const n = M.makeNode(d, 'submachine', 700, 500); n.name = 'Fizet'; d.nodes.push(n); $A.commit(); $A.editor.select([n.id], false); $A.openProps(); })()"); await sleep(150);
        const n0 = await J('$A.project.diagrams.length');
        await click("[...document.querySelectorAll('#props button')].find(b => b.textContent.startsWith('Új állapotgép'))"); await sleep(200);
        const r = JSON.parse(await J("(() => { const s = $A.project.diagrams[2], n = s.nodes.find(x => x.kind === 'submachine'), t = $A.project.diagrams.find(d => d.id === n.ref); return JSON.stringify({ n: $A.project.diagrams.length, ref: !!t, name: t && t.name, active: $A.diag === t }); })()"));
        await J("$A.openDiagram($A.project.diagrams[2].id); 0"); await sleep(100);
        const label = await J("[...$A.editor.gContent.querySelectorAll('text')].some(t => t.textContent === 'Fizet : Fizet')");
        return { ok: r.n === n0 + 1 && r.ref && r.name === 'Fizet' && r.active && label, r, label };
      });
      await T('H7-actor-role-and-new-palette', async () => {
        await J("$A.openDiagram($A.project.diagrams[1].id); 0"); await sleep(100);
        const i = await J("$A.diag.nodes.findIndex(n => n.kind === 'actor')");
        await edit(i);
        await J("(() => { const s = " + prop('Szerep') + "; s.value = 'primary'; s.dispatchEvent(new Event('change')); })()"); await sleep(100);
        const role = await J("[...$A.editor.gContent.querySelectorAll('text')].some(t => t.textContent === '«primary»')");
        await J("document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); }); $A.openDiagram($A.project.diagrams[4].id); 0"); await sleep(100);
        const pal = await J("['Központi puffer', 'Aktivitásparaméter', 'Kiterjesztési régió', 'Kiterjesztési csomópont', 'Kivételkezelő'].every(t => [...document.querySelectorAll('#palette button')].some(b => b.title === t))");
        return { ok: role && pal, role, pal };
      });
      // 1.7.0: a tanari visszajelzes pontjai (valodi egeresemenyekkel)
      const scr = async (x, y) => JSON.parse(await J('(() => { const s = $A.editor.screenOf({ x: ' + x + ', y: ' + y + ' }), q = $A.editor.svg.getBoundingClientRect(); return JSON.stringify({ x: q.left + s.x, y: q.top + s.y }); })()'));
      const press = async (p) => { await mouse('mouseMoved', p, { button: 'none', buttons: 0 }); await mouse('mousePressed', p); await sleep(30); await mouse('mouseReleased', p); await sleep(120); };
      const dragTo = async (p, q) => { await mouse('mouseMoved', p, { button: 'none', buttons: 0 }); await mouse('mousePressed', p); await mouse('mouseMoved', { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }); await mouse('mouseMoved', q); await mouse('mouseReleased', q); await sleep(120); };
      const pal = (t) => click("[...document.querySelectorAll('#palette button')].find(b => b.title === '" + t + "')");
      const view1 = () => J('$A.editor.view = { x: 60, y: 40, s: 1 }; $A.editor.applyView(); 0');
      const snapTo = async (n) => { if (process.env.SELFTEST_SHOTS) { await sleep(300); await wc.capturePage(); await sleep(300); fs.writeFileSync(path.join(process.env.SELFTEST_SHOTS, n + '.png'), (await wc.capturePage()).toPNG()); } };
      const seqDiagram = async (names) => { await J("import('./js/model.js').then(M => { const d = M.newDiagram('sequence', 'Teszt'); " + JSON.stringify(names) + ".forEach((t, i) => { const n = M.makeNode(d, 'lifeline', 40 + i * 200, 30); n.name = t; d.nodes.push(n); }); $A.addDiagramObject(d); return 0; })"); await view1(); await sleep(100); };
      const cx = (i) => J('(n => n.x + n.w / 2)($A.diag.nodes[' + i + '])');
      const send2 = async (kind, i, j, y) => { await pal(kind); await press(await scr(await cx(i), y)); await press(await scr(await cx(j), y)); await sleep(300); await key('Enter', 13); };
      const E = () => J("JSON.stringify($A.diag.edges.map(e => [e.kind, e.y, e.actLen || 0, e.from === e.to]))").then(JSON.parse);
      const acts = () => J("import('./js/model.js').then(M => JSON.stringify(M.activations($A.diag).map(a => [a.start, a.end, a.depth])))").then(JSON.parse);
      await T('I1-operation-parameters-one-by-one', async () => {
        await edit(1); await click(btn('+ Új művelet')); await sleep(100);
        const last = "[...document.querySelectorAll('#props .members[data-mode=op] .mrow')].pop()";
        await click(last + ".querySelector('.m-plist')"); await click(btn('+ Új paraméter')); await type('db');
        const pick = (k, v) => J("(() => { const s = [...document.querySelectorAll('#props .params .prm')][" + k + "].querySelector('.p-type select'); s.value = '" + v + "'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()");
        await pick(0, 'int'); await sleep(150); await click(btn('+ Új paraméter')); await type('mit'); await pick(1, 'Rendeles'); await sleep(150);
        const own = await J("[...document.querySelectorAll('#props .params .p-type optgroup')].some(g => g.label === 'A projekt típusai' && [...g.children].some(o => o.value === 'Rendeles'))");
        await snapTo('i01-parameterek');
        const a = await J('$A.diag.nodes[1].ops.split(String.fromCharCode(10)).pop()');
        await click("[...document.querySelectorAll('#props .params .prm')][1].querySelector('[title=\"Paraméter feljebb\"]')");
        const b = await J('$A.diag.nodes[1].ops.split(String.fromCharCode(10)).pop()');
        await click("[...document.querySelectorAll('#props .params .prm')][0].querySelector('[title=\"Paraméter törlése\"]')");
        const c = await J('$A.diag.nodes[1].ops.split(String.fromCharCode(10)).pop()');
        return { ok: own && a === '+ operation1(db : int, mit : Rendeles)' && b === '+ operation1(mit : Rendeles, db : int)' && c === '+ operation1(db : int)', own, a, b, c };
      });
      await T('I2-sync-gets-reply', async () => {
        await seqDiagram(['a', 'b', 'c']);
        await send2('Szinkron üzenet', 0, 1, 110); const e1 = await E();
        await send2('Szinkron üzenet', 1, 2, 130); const e2 = await E(), ac = await acts(); await snapTo('i02-valasz');
        await J("$A.editor.select([$A.diag.edges[0].id], false); $A.editor.deleteSelection(); 0"); const e3 = await E();
        await J("$A.diag.autoReply = false; 0"); await send2('Szinkron üzenet', 0, 2, 300); const e4 = await E();
        // beagyazott hivas: a kulso valasz lejjebb csuszik, a belso doboz a kulson belul marad
        return { ok: e1.length === 2 && e1[1][0] === 'reply' && e1[1][1] === 150 && e2.length === 4 && e2[1][1] > e2[3][1] && ac.length === 2 && e3.length === 2 && e4.length === 3, e1, e2, ac, e3, e4 };
      });
      await T('I3-seq-fragment', async () => {
        await diagOf(3); const id = await addNode('fragment', 40, 260); await J("$A.editor.select(['" + id + "'], false); $A.openProps(); 0"); await sleep(80);
        await J("(() => { const s = " + prop('Operátor') + "; s.value = 'seq'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()"); await sleep(100);
        const f = JSON.parse(await J("JSON.stringify($A.diag.nodes.find(n => n.id === '" + id + "'))"));
        const drawn = await J("[...$A.editor.gContent.querySelectorAll('text')].some(t => t.textContent === 'seq')"); await snapTo('i03-seq');
        return { ok: f.operator === 'seq' && f.parts.length === 1 && drawn, f };
      });
      await T('I4-create-points-to-object', async () => {
        await seqDiagram(['a', 'b']); await send2('Szinkron üzenet', 0, 0, 100); await send2('Létrehozás', 0, 1, 220);
        const g = () => J("(() => { const n = $A.diag.nodes[1], e = $A.diag.edges.find(x => x.kind === 'create'), p = e && $A.editor.routes.get(e.id).pts; return JSON.stringify({ y: n.y, h: n.h, x: n.x, end: p && p[p.length - 1] }); })()").then(JSON.parse);
        const r = await g(); await snapTo('i04-create');
        await J("$A.editor.select([$A.diag.edges.find(x => x.kind === 'create').id], false); $A.editor.deleteSelection(); 0"); const back = await g();
        return { ok: r.end.x === r.x && r.end.y === r.y + r.h / 2 && r.end.y === 220 && back.y === 30, r, back };
      });
      await T('I5-execution-resize', async () => {
        await seqDiagram(['a', 'b']); await send2('Szinkron üzenet', 0, 1, 110); await send2('Aszinkron üzenet', 0, 1, 250); await J('$A.editor.clearSelection(); 0');
        const x = await cx(1), a0 = await acts();
        await dragTo(await scr(x, a0[0][1] - 2), await scr(x, a0[0][1] + 48)); const a1 = await acts();                     // a doboz alja, kijeloles nelkul
        await dragTo(await scr(x, a1[1][1]), await scr(x, a1[1][1] + 60)); const a2 = await acts();
        await J('$A.editor.clearSelection(); 0'); await press(await scr(x, a2[1][0] + 40)); const sel = await J("$A.editor.sel.size === 1 && document.querySelectorAll('[data-overlay] [data-acth]').length"); await snapTo('i05-doboz');
        await dragTo(await scr(x, a2[1][0]), await scr(x, a2[1][0] + 30)); const a3 = await acts(), e = await E(); await J('$A.undo(); 0'); const a4 = await acts();
        await J("$A.editor.select([$A.diag.edges[0].id], false); $A.openProps(); 0"); await sleep(80);
        await J("(() => { const i = " + prop('Végrehajtás') + "; i.value = 120; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); return 0; })()"); const a5 = await acts();
        return { ok: a1[0][1] === a0[0][1] + 50 && a2[1][1] === 350 && sel === 2 && a3[1][0] === a2[1][0] + 30 && a3[1][1] === a2[1][1] && a4[1][0] === a2[1][0] && a5[0][1] - a5[0][0] === 120, a0, a1, a2, a3, a4, a5, sel, e };
      });
      await T('I6-self-call-has-box', async () => {
        await seqDiagram(['a', 'b']); await send2('Szinkron üzenet', 0, 1, 110); await send2('Szinkron üzenet', 1, 1, 130);
        const a = await acts(), n = await J("$A.editor.gContent.querySelectorAll('[data-act]').length"), e = await E(); await snapTo('i06-onhivas');
        await send2('Szinkron üzenet', 0, 0, 300); await snapTo('i06b'); const b = await acts();
        return { ok: a.length === 2 && n === 2 && e.length === 3 && a[1][2] === 1 && a[1][0] === 152 && a[1][1] <= a[0][1] && b.length === 3 && b[2][2] === 0, a, n, e, b };
      });
      await T('I7-transition-fields', async () => {
        await diagOf(2); await J("$A.diag.edges[1].label = ''; $A.editor.select([$A.diag.edges[1].id], false); $A.openProps(); 0"); await sleep(80);
        await click(prop('Esemény')); await type('fizet'); await key('Tab', 9); await type('[osszeg > 0]'); await key('Tab', 9); await type('kuld()'); await key('Tab', 9); await sleep(100); await snapTo('i07-atmenet');
        const l = await J('$A.diag.edges[1].label'), g = await J(prop('Őrfeltétel') + '.value');
        return { ok: l === 'fizet [osszeg > 0] / kuld()' && g === 'osszeg > 0', l, g };
      });
      await T('I8-composite-regions', async () => {
        await diagOf(2); await J('$A.editor.view = { x: 60, y: 40, s: 0.7 }; $A.editor.applyView(); 0');
        await pal('Összetett állapot'); await press(await scr(560, 100)); await sleep(300); await key('Enter', 13);
        const n = "$A.diag.nodes.find(x => x.kind === 'composite')", a = await J(n + '.parts.length');
        await click("document.querySelector('[data-addpart] rect')"); const b = await J(n + '.parts.length');
        await pal('Állapot'); await press(await scr(660, 180)); await sleep(300); await key('Enter', 13); await J('$A.editor.select([' + n + '.id], false); 0'); await snapTo('i08-regio');
        const p = await scr(700, 114); await mouse('mousePressed', p, { button: 'right', buttons: 2 }); await mouse('mouseReleased', p, { button: 'right', buttons: 0 }); await sleep(150);
        await click("[...document.querySelectorAll('.ctx-item')].find(x => x.textContent === 'Új régió (partíció)')"); const c = await J(n + '.parts.length');
        await J('$A.openProps(); 0'); await sleep(80); await click(btn('+ Új régió')); const d = await J(n + '.parts.length');
        return { ok: a === 0 && b === 1 && c === 2 && d === 3, a, b, c, d };
      });
      await T('I9-flow-guard-in-brackets', async () => {
        await diagOf(4); const id = await J("$A.diag.edges.find(e => e.kind === 'flow').id"), lab = () => J("$A.diag.edges.find(e => e.id === '" + id + "').label");
        await J("$A.diag.edges.find(e => e.id === '" + id + "').label = ''; $A.editor.startInline('" + id + "'); 0"); await sleep(300); await type('szép'); await key('Enter', 13); await sleep(100); const a = await lab();
        await J("$A.editor.select(['" + id + "'], false); $A.openProps(); 0"); await sleep(80); const f = await J(prop('Őrfeltétel') + '.value');
        await click(prop('Őrfeltétel')); await J('document.activeElement.select(); 0'); await type('x > 0'); await key('Tab', 9); await sleep(80); const b = await lab();
        return { ok: a === '[szép]' && f === 'szép' && b === '[x > 0]', a, f, b };
      });
      await T('I10-pins-and-object-flow', async () => {
        await J("import('./js/model.js').then(M => { const d = M.newDiagram('activity', 'Pinek'); for (const [i, t] of ['Akció4', 'Akció5'].entries()) { const n = M.makeNode(d, 'action', 60 + i * 260, 100); n.name = t; d.nodes.push(n); } $A.addDiagramObject(d); return 0; })"); await view1();
        await pal('Bemeneti pin'); await press(await scr(110, 125)); await sleep(300); await key('Enter', 13); await pal('Kimeneti pin'); await press(await scr(110, 125)); await sleep(300); await key('Enter', 13);
        await pal('Bemeneti pin'); await press(await scr(418, 125)); await sleep(300); await key('Enter', 13);
        await J("import('./js/model.js').then(M => { const n = $A.diag.nodes; $A.diag.edges.push(M.makeEdge('objectFlow', n[3].id, n[4].id), M.makeEdge('flow', n[0].id, n[1].id)); $A.editor.clearSelection(); $A.editor.render(); return 0; })"); await snapTo('i10-pinek');
        const r = JSON.parse(await J("(() => { const n = $A.diag.nodes, a = n[0], at = p => p.x + p.w / 2, g = p => $A.editor.gContent.querySelector('[data-id=\"' + p.id + '\"] path').getAttribute('transform').match(/rotate\\((\\d+)/)[1], c = e => [...$A.editor.gContent.querySelectorAll('[data-id=\"' + e.id + '\"] polyline')].map(x => x.getAttribute('stroke')).find(x => x !== 'transparent'); return JSON.stringify({ in: at(n[2]) - a.x, out: at(n[3]) - a.x - a.w, rot: [g(n[2]), g(n[3]), g(n[4])], obj: c($A.diag.edges[0]), ctl: c($A.diag.edges[1]) }); })()"));
        return { ok: r.in === 0 && r.out === 0 && r.rot.join() === '0,0,180' && r.obj !== r.ctl, r };
      });
      // az elemlistaban minden nev teljesen latszik, barmilyen szelesre huzva
      // K: vonalvegek athuzasa, sarokpontok, feliratok, akcio torlese a pinjeivel (Dani 2026-12-27-i visszajelzese)
      const shotK = async (name) => { if (process.env.SELFTEST_SHOTS) { await sleep(400); await wc.capturePage(); await sleep(200); fs.writeFileSync(path.join(process.env.SELFTEST_SHOTS, name + '.png'), (await wc.capturePage()).toPNG()); } };
      const dragK = async (p, q, name) => {
        await mouse('mouseMoved', p, { button: 'none', buttons: 0 }); await mouse('mousePressed', p);
        await mouse('mouseMoved', { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }); await mouse('mouseMoved', q); await sleep(80);
        if (name) await shotK(name);
        await mouse('mouseReleased', q); await sleep(150);
      };
      const scrK = async (x, y) => JSON.parse(await J("(() => { const r = $A.editor.svg.getBoundingClientRect(), p = $A.editor.screenOf({ x: " + x + ", y: " + y + " }); return JSON.stringify({ x: p.x + r.left, y: p.y + r.top }); })()"));
      const edgeK = async (id) => JSON.parse(await J("(() => { const e = $A.diag.edges.find(e => e.id === '" + id + "'); return JSON.stringify(e ? { e, pts: $A.editor.routes.get(e.id).pts } : null); })()"));
      const setupK = async () => {
        const ids = JSON.parse(await J("Promise.all([import('./js/model.js'), import('./js/render.js')]).then(([M]) => { const d = M.newDiagram('activity', 'K'); const mk = (k, name, x, y) => { const n = M.makeNode(d, k, x, y); n.name = name; d.nodes.push(n); return n; }; const a = mk('action', 'Akció1', 100, 60), b = mk('action', 'Akció2', 220, 230); $A.project.diagrams.push(d); $A.openDiagram(d.id); $A.editor.view = { x: 60, y: 40, s: 1 }; $A.editor.render(); const o = mk('outputPin', 'ki1', a.x + a.w - 7, a.y + a.h / 2 - 7), i = mk('inputPin', 'be1', b.x - 7, b.y + 10); const e = M.makeEdge('objectFlow', o.id, b.id); d.edges.push(e); $A.editor.render(); $A.commit(); $A.editor.select([e.id], false); return JSON.stringify({ d: d.id, a: a.id, b: b.id, o: o.id, i: i.id, e: e.id }); })"));
        await sleep(200); return ids;
      };
      const boxK = async (id) => JSON.parse(await J("(() => { const n = $A.diag.nodes.find(n => n.id === '" + id + "'); return JSON.stringify(n ? { x: n.x, y: n.y, w: n.w, h: n.h } : null); })()"));
      const tipK = (k) => at("document.querySelector('[data-tip=" + k + "]')");
      await T('K1-edge-end-to-pin', async () => {
        const id = await setupK(), i = await boxK(id.i); await shotK('K1-1-elotte');
        await dragK(await tipK('to'), await scrK(i.x + 7, i.y + 7), 'K1-2-huzas'); await shotK('K1-3-utana');
        const r = await edgeK(id.e), last = r.pts[r.pts.length - 1];
        await key('z', 90, 2); await sleep(150); const u = await edgeK(id.e);
        return { ok: r.e.to === id.i && last.x === i.x && u.e.to === id.b, r, u: u.e.to };
      });
      await T('K2-edge-end-slide-and-invalid', async () => {
        const id = await setupK(), b = await boxK(id.b), a = await boxK(id.a);
        await dragK(await tipK('to'), await scrK(b.x + b.w - 2, b.y + 30)); const s = await edgeK(id.e); await shotK('K2-1-jobb-oldal');
        await J("$A.editor.nudge(0, 0); $A.editor.select(['" + id.b + "'], false); $A.editor.nudge(100, 40); 0"); const m = await edgeK(id.e), b2 = await boxK(id.b);
        await J("$A.editor.select(['" + id.e + "'], false); 0"); await sleep(80);
        // a kimeneti pinbe nem vezethet el, ures helyre ejtve pedig minden marad
        const o = await boxK(id.o); await dragK(await tipK('to'), await scrK(o.x + 7, o.y + 7)); const x = await edgeK(id.e);
        await dragK(await tipK('to'), await scrK(a.x - 40, a.y + 250)); const y = await edgeK(id.e);
        const end = q => q.pts[q.pts.length - 1];
        return { ok: s.e.tgtAt && s.e.tgtAt.s === 'r' && end(s).x === b.x + b.w && end(m).x === b2.x + b2.w && x.e.to === id.b && y.e.to === id.b && x.e.tgtAt.s === 'r', s, m, x, y };
      });
      await T('K3-manual-shape-follows-node', async () => {
        const id = await setupK(), i = await boxK(id.i);
        await dragK(await tipK('to'), await scrK(i.x + 7, i.y + 7)); const r0 = await edgeK(id.e);
        const segs = r0.pts.length - 1, k = segs >> 1, h = await at("document.querySelector('[data-seg=\"" + k + "\"]')"), hz = Math.abs(r0.pts[k].y - r0.pts[k + 1].y) < 1;
        await dragK(h, hz ? { x: h.x, y: h.y - 40 } : { x: h.x + 20, y: h.y }); const r1 = await edgeK(id.e); await shotK('K3-1-szakasz');
        await J("$A.editor.select(['" + id.b + "'], false); $A.editor.nudge(60, 50); 0"); const r2 = await edgeK(id.e); await J("$A.editor.select(['" + id.e + "'], false); 0"); await shotK('K3-2-kovet');
        const c = await at("document.querySelector('[data-corner=\"1\"]')"); await dragK(c, { x: c.x + 20, y: c.y + 20 }); const r3 = await edgeK(id.e); await shotK('K3-3-sarok');
        const orth = q => q.pts.every((v, j) => !j || Math.abs(v.x - q.pts[j - 1].x) < 0.6 || Math.abs(v.y - q.pts[j - 1].y) < 0.6);
        const kept = hz ? r2.pts[k].y === r1.pts[k].y : r2.pts[k].x === r1.pts[k].x;
        await J("$A.editor.select([], false); 0"); await J("(() => { const b = document.querySelector('[data-cmd=auto-layout]'); if (b) b.click(); return !!b; })()"); await sleep(150);
        const l = await edgeK(id.e), side = await J("import('./js/render.js').then(R => $A.diag.nodes.filter(n => /Pin/.test(n.kind)).map(n => R.pinSideOf($A.diag, n)).join())");
        await shotK('K3-4-rendezes');
        return { ok: r1.e.owps.length > 0 && kept && r2.pts.length === r1.pts.length && [r1, r2, r3, l].every(orth) && !l.e.owps && side === 'r,l', r0, r1, r2, r3, l, side };
      });
      await T('K4-delete-action-with-pins', async () => {
        const id = await setupK(), i = await boxK(id.i); await dragK(await tipK('to'), await scrK(i.x + 7, i.y + 7));
        // atmeretezes utan is a kereten marad a pin, igy a torles is viszi
        await J("(() => { const n = $A.diag.nodes.find(n => n.id === '" + id.b + "'); n.name = 'Nagyon hosszú nevű második akció'; n.minH = 90; $A.editor.render(); $A.commit(); return 0; })()");
        const b = await boxK(id.b), i2 = await boxK(id.i);
        await J("$A.editor.select(['" + id.b + "'], false); 0"); await key('Delete', 46); await sleep(150); await shotK('K4-torles-utan');
        const r = JSON.parse(await J("JSON.stringify({ n: $A.diag.nodes.map(n => n.name), e: $A.diag.edges.length })"));
        await key('z', 90, 2); await sleep(100); const back = await J("$A.diag.nodes.length + '/' + $A.diag.edges.length");
        return { ok: Math.abs(i2.x + 7 - b.x) <= 1 && r.n.join() === 'Akció1,ki1' && r.e === 0 && back === '4/1', r, back, b, i2 };
      });
      await T('K5-label-move-with-leader', async () => {
        const id = await setupK();
        await J("(() => { const d = $A.diag, e = d.edges[0]; e.kind = 'flow'; e.from = '" + id.a + "'; e.label = '[opcionális]'; d.nodes = d.nodes.filter(n => !/Pin/.test(n.kind)); d.nodes[1].y = 160; e.interrupting = true; $A.editor.render(); $A.commit(); return 0; })()"); await shotK('K5-1-alap');
        const L = "document.querySelector('[data-label=label]')", lead = "document.querySelectorAll('[data-leader]').length";
        const n0 = await J(lead), p = await at(L); await dragK(p, { x: p.x + 90, y: p.y - 50 }); const n1 = await J(lead), q = await at(L), e1 = await edgeK(id.e); await shotK('K5-2-elhuzva');
        await J("$A.editor.select(['" + id.a + "', '" + id.b + "'], false); $A.editor.nudge(30, 20); 0"); const q2 = await at(L);
        return { ok: n0 === 0 && n1 === 1 && Math.abs(q.x - p.x - 90) < 3 && Math.abs(q.y - p.y + 50) < 3 && Math.abs(q2.x - q.x - 30) < 2 && Math.abs(q2.y - q.y - 20) < 2 && !!e1.e.labels.label, n0, n1, p, q, q2, l: e1.e.labels };
      });
      await T('I11-palette-names-fully-visible', async () => {
        // a nev szovege (Range) a gombon es a gorgetosav nelkuli panelen belul van-e
        const cut = () => J("(() => { const p = document.querySelector('#palette'), R = p.getBoundingClientRect().left + p.clientLeft + p.clientWidth, bad = []; for (const b of p.querySelectorAll('button')) { const g = document.createRange(); g.selectNodeContents(b.lastChild); const r = g.getBoundingClientRect(), q = b.getBoundingClientRect(); if (r.right > q.right || r.right > R || r.bottom > q.bottom + 0.5) bad.push(b.title); } if (p.scrollWidth > p.clientWidth) bad.push('vizszintes gorgetes'); return bad.join('|'); })()");
        const width = () => J("document.querySelector('#palette').offsetWidth");
        const grip = async () => JSON.parse(await J("(() => { const r = document.querySelector('#paletteSplit').getBoundingClientRect(); return JSON.stringify({ x: r.left + 2, y: r.top + 200 }); })()"));
        const drag = async (dx) => { const p = await grip(); await dragTo(p, { x: p.x + dx, y: p.y }); await sleep(100); };
        const all = async () => { const o = []; for (let i = 0; i < 5; i++) { await diagOf(i); await sleep(60); o.push({ w: await width(), cut: await cut() }); } return o; };
        const auto = await all(); await snapTo('i11-alap');
        const w0 = await width(); await drag(90); const w1 = await width(), wide = await all();
        await drag(-400); const w2 = await width(), narrow = await all(); await snapTo('i11-keskeny');
        const saved = await J("Number(localStorage.getItem('uml-studio-palette-width'))");
        await J("document.querySelector('#paletteSplit').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0"); const w3 = await width();
        return { ok: [...auto, ...wide, ...narrow].every(x => !x.cut) && w1 === w0 + 90 && w2 < w0 && saved === w2 && w3 === w0, auto, wide, narrow, w0, w1, w2, w3, saved };
      });
      dialog.showSaveDialog = saveDlg;
      D.detach();
      await J("document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); }); window.__errors.unshift(...[]); 0"); void errs0;
    }
    report.errors = await js('JSON.stringify(window.__errors)');
    step('no-js-errors', report.errors === '[]');
  } catch (e) { step('exception', false, String(e && e.stack || e)); }
  const ok = report.steps.every(s => s.ok);
  fs.writeFileSync(path.join(dir, 'umlstudio-selftest.json'), JSON.stringify(report, null, 1));
  console.log('SELFTEST ' + (ok ? 'OK' : 'FAIL'));
  stopServer();
  app.exit(ok ? 0 : 1);
}

async function docshots() {
  // Dokumentacios kepernyokepek (--docshots, DOCSHOTS_DIR): a felhasznaloi dokumentaciohoz.
  const dir = process.env.DOCSHOTS_DIR || path.join(os.tmpdir(), 'umlstudio-docshots');
  fs.mkdirSync(dir, { recursive: true });
  const js = (code) => win.webContents.executeJavaScript(code);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const shot = async (name) => { await sleep(400); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const closeDlg = () => js("(() => { const b = [...document.querySelectorAll('dialog[open] .btn')].find(x => /Mégse|Bezárás/.test(x.textContent)); if (b) b.click(); })()");
  const openDiag = (i) => js('window.__app.openDiagram(window.__app.project.diagrams[' + i + '].id); window.__app.editor.fit();');
  try {
    await sleep(1200);
    // 1. ures projekt (udvozlo kepernyo)
    await js("(async () => { const m = await import('./js/model.js'); window.__app.setProject(m.newProject('Új projekt'), null); })()");
    await shot('01-ures-projekt');
    // 2. minta projekt, osztalydiagram
    await js('window.__loadSample()'); await openDiag(0); await shot('02-osztalydiagram');
    // 3. kijelolt elem + tulajdonsagok
    await js("(() => { const a = window.__app; const n = a.diag.nodes.find(x => x.name === 'Vasarlo'); a.editor.select([n.id], false); })()");
    await shot('03-elem-tulajdonsagai');
    // 4. kijelolt kapcsolat
    await js("(() => { const a = window.__app; const e = a.diag.edges.find(x => x.kind === 'composition'); a.editor.select([e.id], false); })()");
    await shot('04-kapcsolat-tulajdonsagai');
    // 5. tobbszoros kijeloles
    await js("(() => { const a = window.__app; a.editor.select(a.diag.nodes.slice(1, 4).map(n => n.id), false); })()");
    await shot('05-tobbszoros-kijeloles');
    // 6. eszkoz kivalasztva (osztaly eszkoz)
    await js("window.__app.editor.clearSelection(); window.__app.editor.setTool({ type: 'edge', kind: 'association' })");
    await shot('06-kapcsolat-eszkoz');
    await js("window.__app.editor.setTool(null)");
    // 7-10. use case, allapot, szekvencia (kijelolt uzenet), aktivitas
    await openDiag(1); await shot('07-hasznalati-eset');
    await openDiag(2); await shot('08-allapotgep');
    await openDiag(3);
    await js("(() => { const a = window.__app; a.editor.select([a.diag.edges[0].id], false); })()");
    await shot('09-szekvencia');
    await openDiag(4); await shot('10-aktivitas');
    // 11. uj diagram parbeszed
    await js("window.__runCommand('new-diagram')"); await shot('11-uj-diagram'); await closeDlg();
    // 12. leirasbol
    await openDiag(0);
    await js("window.__runCommand('describe')"); await sleep(300);
    await js("[...document.querySelectorAll('dialog .btn')].find(b => b.textContent === 'Példa').click()"); await sleep(700);
    await shot('12-diagram-leirasbol'); await closeDlg();
    // 13. export menu
    await js("window.__runCommand('export-menu')"); await shot('13-export-menu'); await js("document.querySelectorAll('.ctx').forEach(m => m.remove())");
    // 14. szoveges nezet
    await js("window.__runCommand('export-dsl')"); await shot('14-szoveges-nezet'); await closeDlg();
    // 15. AI beallitasok
    await js("window.__runCommand('settings')"); await sleep(500); await shot('15-ai-beallitasok'); await closeDlg();
    // 16. sugo
    await js("window.__runCommand('help')"); await shot('16-sugo'); await closeDlg();
    // 17. diagram menu (jobb kattintas a fulon)
    await js("(() => { const t = document.querySelector('.tab'); const r = t.getBoundingClientRect(); t.dispatchEvent(new MouseEvent('contextmenu', { clientX: r.left + 20, clientY: r.bottom, bubbles: true })); })()");
    await shot('17-diagram-menu');
    console.log('DOCSHOTS OK ' + dir);
    app.exit(0);
  } catch (e) { fs.writeFileSync(path.join(dir, 'error.txt'), String(e && e.stack || e)); app.exit(1); }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !SELFTEST) { app.quit(); }
app.on('second-instance', (_e, argv) => {
  const f = argv.find(a => a.endsWith('.umlproj'));
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); if (f) send('open-path', f); }
});
app.on('open-file', (e, p) => { e.preventDefault(); if (win) send('open-path', p); else pendingOpen = p; });
app.whenReady().then(() => {
  const f = process.argv.slice(1).find(a => a.endsWith('.umlproj'));
  if (f) pendingOpen = path.resolve(f);
  nativeTheme.themeSource = SELFTEST || DOCSHOTS ? 'light' : currentTheme();
  rebuildMenu();
  createWindow();
});
app.on('window-all-closed', () => { stopServer(); app.quit(); });
app.on('before-quit', stopServer);
