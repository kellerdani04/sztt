'use strict';
// Tartos UDPipe folyamat (egy modellhez). A modell betoltese a nagy magyar modellnel kb. 4-5 s, ezert a folyamatot
// egyszer inditjuk el, es a kereseket egymas utan kuldjuk be. A UDPipe --immediate modban bekezdesenkent dolgoz fel, de a
// kimenetet nem uriti (stdout puffer), ezert minden keres utan egy kitolto bekezdest kuldunk ("Zzzvege." mondatok): ennek
// kimenete kiszoritja a pufferbol a valodi eredmenyt; a kitolto mondatokat eldobjuk. A keres veget a sajat sorszamos jelzo
// mondata jelzi ("Zzzjobbc."). Tetlenseg utan a folyamat leall (memoria).
const { spawn } = require('child_process');

const MARK = 'Zzzvege';
const PAD_SENTENCES = 160;
const BATCH_CHARS = 6000, CACHE_CHARS = 20e6;

// a kimenet bekezdesenkent (a '# newpar' jelzes menten)
function splitParagraphs(conllu) {
  const out = [];
  for (const b of String(conllu).split(/\n\n+/)) {
    if (!b.trim()) continue;
    if (/^# newpar/m.test(b) || !out.length) out.push('');
    out[out.length - 1] += b + '\n\n';
  }
  return out;
}

class UdpipeWorker {
  constructor(exe, model, opts = {}) {
    this.exe = exe; this.model = model;
    this.timeoutMs = opts.timeoutMs || 60000;
    this.idleMs = opts.idleMs || 10 * 60 * 1000;
    this.proc = null; this.queue = []; this.cur = null; this.job = 0; this.buf = ''; this.got = []; this.err = '';
    this.idleTimer = null;
    this.cache = new Map(); this.cacheSize = 0;
  }
  start() {
    if (this.proc) return;
    this.buf = ''; this.err = '';
    const p = spawn(this.exe, ['--tokenize', '--tag', '--parse', '--immediate', this.model], { windowsHide: true });
    this.proc = p;
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', d => this.onData(d));
    p.stderr.on('data', d => { this.err = (this.err + d).slice(-2000); });
    const dead = (msg) => {
      if (this.proc !== p) return;
      this.proc = null;
      const all = (this.cur ? [this.cur] : []).concat(this.queue); this.cur = null; this.queue = [];
      for (const j of all) { clearTimeout(j.timer); j.resolve({ ok: false, error: msg }); }
    };
    p.on('error', e => dead('A mondatelemző nem indítható: ' + e.message));
    p.on('close', code => dead('A mondatelemző leállt (' + code + '): ' + this.err.slice(-300)));
    p.stdin.on('error', () => { /* a close esemeny kezeli */ });
  }
  onData(d) {
    this.buf += d.split('\r').join('');
    let i;
    while ((i = this.buf.indexOf('\n\n')) >= 0) {
      const block = this.buf.slice(0, i + 2); this.buf = this.buf.slice(i + 2);
      const m = /^# text = (.*)$/m.exec(block);
      if (m && m[1].startsWith('Zzz')) {
        if (this.cur && m[1].trim() === this.cur.mark) this.finish({ ok: true, conllu: this.got.join('') });
        continue;
      }
      if (this.cur) this.got.push(block);
    }
  }
  finish(r) {
    const j = this.cur; if (!j) return;
    clearTimeout(j.timer); this.cur = null; this.got = [];
    j.resolve(r);
    this.next();
  }
  next() {
    if (this.cur || !this.queue.length) { if (!this.cur) this.armIdle(); return; }
    clearTimeout(this.idleTimer);
    this.start();
    const j = this.queue.shift(); this.cur = j; this.got = [];
    j.timer = setTimeout(() => { this.stop(); j.resolve({ ok: false, error: 'A mondatelemzés túllépte az időkorlátot.' }); }, this.timeoutMs);
    // a szoveg ne tartalmazzon jelzo mondatot; a sorvegeket egysegesitjuk
    const text = String(j.text || '').replace(/\r\n?/g, '\n').replace(/\bZzz/g, 'Zz');
    const pad = '\n\n' + j.mark + ' ' + Array(PAD_SENTENCES).fill(MARK + '.').join(' ') + '\n\n';
    try { this.proc.stdin.write(text + pad, 'utf8'); } catch (e) { this.finish({ ok: false, error: 'A mondatelemző nem érhető el: ' + e.message }); }
  }
  armIdle() {
    clearTimeout(this.idleTimer);
    if (this.proc) this.idleTimer = setTimeout(() => this.stop(), this.idleMs);
    if (this.idleTimer && this.idleTimer.unref) this.idleTimer.unref();
  }
  parse(text) {
    // a jelzo szo csak betukbol all: a szam utani pontot ("Zzzjob10.") a magyar modell nem veszi mondatvegnek
    const mark = 'Zzzjob' + String(++this.job).replace(/\d/g, d => 'abcdefghij'[d]) + '.';
    return new Promise(resolve => { this.queue.push({ mark, text, resolve }); this.next(); });
  }
  // Hosszu szoveg: bekezdesenkent megjegyzi az eredmenyt (egy modositas utan csak a megvaltozott bekezdeseket elemzi ujra),
  // es adagonkent halad, hogy a felulet mutathassa, hol tart. A bekezdesek elemzese egymastol fuggetlen, az eredmeny azonos.
  async parseLong(text, onProgress) {
    const src = String(text || '').replace(/\r\n?/g, '\n');
    const paras = src.split(/\n[ \t]*\n+/).filter(p => p.trim());
    const todo = [...new Set(paras.filter(p => !this.cache.has(p)))];
    const total = todo.reduce((s, p) => s + p.length, 0) || 1;
    const got = new Map(paras.filter(p => this.cache.has(p)).map(p => [p, this.cache.get(p)]));
    let ready = 0;
    for (let i = 0; i < todo.length;) {
      const part = [];
      for (let n = 0; i < todo.length && (!part.length || n + todo[i].length <= BATCH_CHARS); i++) { part.push(todo[i]); n += todo[i].length; }
      const r = await this.parse(part.join('\n\n'));
      if (!r.ok) return r;
      const out = splitParagraphs(r.conllu);
      // ha a bekezdeshatarok nem feleltethetok meg, biztonsagbol a regi modon, egyben elemez
      if (out.length !== part.length) return this.parse(src);
      part.forEach((p, k) => { got.set(p, out[k]); this.cache.set(p, out[k]); this.cacheSize += p.length + out[k].length; });
      ready += part.reduce((s, p) => s + p.length, 0);
      if (onProgress && ready < total) onProgress(Math.round(ready / total * 100));
    }
    for (const [k, c] of this.cache) { if (this.cacheSize <= CACHE_CHARS) break; this.cache.delete(k); this.cacheSize -= k.length + c.length; }
    return { ok: true, conllu: paras.map(p => got.get(p)).join('') };
  }
  // betoltes elore (a parbeszedablak megnyitasakor), hogy az elso elemzes is gyors legyen
  warm() { if (!this.proc) { this.start(); this.armIdle(); } }
  stop() {
    clearTimeout(this.idleTimer);
    const p = this.proc; if (!p) return;
    try { p.stdin.end(); } catch (e) { /* mar zarva */ }
    try { p.kill(); } catch (e) { /* mar leallt */ }
  }
}

module.exports = { UdpipeWorker, splitParagraphs };
