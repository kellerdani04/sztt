'use strict';
// Fejlesztoi eszkoz: a helyi UML-modell kozvetlen kiprobalasa (nem resze az alkalmazasnak).
// Hasznalat: node tools/ai-probe.js <leiras.txt> [--chunk N] [--rp 1.1] [--max 900] [--raw]
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--') && fs.existsSync(a));
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const text = fs.readFileSync(file, 'utf8');

function load(name, names) {
  let src = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', name), 'utf8');
  src = src.replace(/^import .*$/gm, '').replace(/export /g, '');
  return new Function(src + '; return {' + names + '};')();
}
const D = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'describe.js'), 'utf8');
const SYSTEM = new Function('return (' + D.match(/export const SYSTEM_PROMPT =([\s\S]*?);\n/)[1] + ')')();
const T = fs.existsSync(path.join(__dirname, '..', 'src', 'js', 'aitext.js')) ? load('aitext.js', 'splitDescription,sanitizeDsl,mergeDsl,analyzeDsl') : {};

const dir = path.join(os.homedir(), '.modelio', '5.4', 'uml-model');
async function ensure() {
  try { if ((await fetch('http://127.0.0.1:8089/health')).ok) return; } catch (e) { /* nem fut */ }
  const g = fs.readdirSync(dir).filter(n => n.startsWith('uml-') && n.endsWith('.gguf') && !n.endsWith('.bak')).sort().pop();
  spawn(path.join(dir, 'llama-server.exe'), ['-m', path.join(dir, g), '--host', '127.0.0.1', '--port', '8089', '-c', '4096', '-t', '6'], { cwd: dir, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 90; i++) { await new Promise(r => setTimeout(r, 1000)); try { if ((await fetch('http://127.0.0.1:8089/health')).ok) return; } catch (e) { /* var */ } }
  throw new Error('server nem indult');
}
async function ask(desc, extra) {
  const body = Object.assign({ model: 'uml', temperature: 0, max_tokens: +opt('max', 900),
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: (opt('kind') ? 'Diagram type: @' + opt('kind') + '\n' : '') + '<description>\n' + desc.trim() + '\n</description>' }] }, extra);
  const t0 = Date.now();
  const r = await fetch('http://127.0.0.1:8089/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!j.choices) throw new Error(JSON.stringify(j).slice(0, 300));
  return { text: j.choices[0].message.content, finish: j.choices[0].finish_reason, tokens: j.usage && j.usage.completion_tokens, sec: Math.round((Date.now() - t0) / 1000) };
}
(async () => {
  await ensure();
  const extra = {};
  if (opt('rp')) extra.repeat_penalty = +opt('rp');
  if (args.includes('--grammar')) extra.grammar = require('../grammar.js').grammarFor(opt('kind', 'auto'));
  const chunk = +opt('chunk', 0);
  const parts = chunk && T.splitDescription ? T.splitDescription(text, chunk) : [text];
  console.log('reszek: ' + parts.length + ' (' + parts.map(p => p.length).join(', ') + ' karakter)');
  const outs = [];
  for (const [i, p] of parts.entries()) {
    const r = await ask(p, extra);
    console.log('--- resz ' + (i + 1) + ' finish=' + r.finish + ' tokens=' + r.tokens + ' ' + r.sec + 's');
    if (args.includes('--raw')) console.log(r.text.split('\n').slice(0, 60).join('\n'));
    outs.push(r.text);
  }
  if (T.mergeDsl) {
    const merged = T.mergeDsl(outs);
    console.log('=== osszefuzve ===\n' + merged.dsl);
    console.log(JSON.stringify(T.analyzeDsl(merged.dsl)));
  }
})();
