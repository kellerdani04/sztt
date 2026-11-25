'use strict';
// Fejlesztoi mero: AI-kimenet (gyorsitotarbol) + mondatelemzes egyesitese, pontozas a rubrika szerint.
//   node tools/combine-eval.js <kiiras.txt> <cache.json> <rubrika-szam> [--add-rels]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { load } = require('../tests/load');
const M = load(['aitext.js', 'jsonschema.js', 'aigen.js'], 'generateDsl, parseClass, key, extractJson');
const N = load(['nlp.js'], 'parseConllu, detectLanguage, prepareText, fixTokens, extractModel, modelToDsl, combineWithAi');
const [file, cachePath, ri] = process.argv.slice(2);
const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const rub = JSON.parse(fs.readFileSync(path.join(__dirname, 'spec-rubrics.json'), 'utf8'))[ri];
function score(dsl) {
  const p = M.parseClass(dsl);
  const names = [...p.classes.values()].map(c => c.name);
  const hit = (rx) => names.filter(n => new RegExp(rx).test(fold(n)));
  const found = rub.entities.map(rx => [rx, hit(rx)]);
  let rel = 0;
  for (const [a, b] of rub.relations) { const ca = hit(a), cb = hit(b); if (p.rels.some(r => (ca.some(n => M.key(n) === M.key(r.a)) && cb.some(n => M.key(n) === M.key(r.b))) || (cb.some(n => M.key(n) === M.key(r.a)) && ca.some(n => M.key(n) === M.key(r.b))))) rel += 1; }
  const matched = new Set(found.flatMap(f => f[1]));
  const pairOk = (r) => rub.relations.some(([x, y]) => (new RegExp(x).test(fold(r.a)) && new RegExp(y).test(fold(r.b))) || (new RegExp(y).test(fold(r.a)) && new RegExp(x).test(fold(r.b))));
  return 'ent ' + found.filter(f => f[1].length).length + '/' + rub.entities.length + '  rel ' + rel + '/' + rub.relations.length + '  classes ' + names.length + ' (extra ' + names.filter(n => !matched.has(n)).length + ')  rels ' + p.rels.length + ' (prec ' + (p.rels.length ? Math.round(100 * p.rels.filter(pairOk).length / p.rels.length) : 0) + '%)';
}
(async () => {
  const full = fs.readFileSync(file, 'utf8');
  const text = full.replace(/\{[\s\S]*\}/, '');
  const native = { aiComplete: async (s, u, k) => cache[k + '|' + u] || { ok: false, error: 'nincs a gyorsitotarban' } };
  const r = await M.generateDsl(native, text, 'class', {});
  if (!r.ok) { console.log('AI hiba', r.error); return; }
  const js = M.extractJson(full);
  const t2 = js && js.text ? js.text : full;
  const lang = N.detectLanguage(t2);
  const exe = path.join(__dirname, '..', 'nlp', 'win', 'udpipe.exe');
  const mdl = path.join(__dirname, '..', 'nlp', 'models', lang === 'hu' ? 'hungarian-szeged-ud-2.5-191206.udpipe' : 'english-ewt-ud-2.5-191206.udpipe');
  const sents = N.fixTokens(N.parseConllu(spawnSync(exe, ['--tokenize', '--tag', '--parse', '--immediate', mdl], { input: N.prepareText(t2), encoding: 'utf8', maxBuffer: 1 << 26 }).stdout), lang);
  const model = N.extractModel(sents, lang);
  const p = M.parseClass(r.dsl);
  const aiC = [...p.classes.values()].map(c => ({ name: c.name, prefix: c.prefix, attrs: c.attrs.map(a => a.text), ops: c.ops.map(a => a.text) }));
  console.log('AI        ', score(r.dsl));
  console.log('parse     ', score(N.modelToDsl(model, 'class')));
  for (const [nm, op] of [['drop', { drop: true, add: false }], ['add', { drop: false, add: true }], ['drop+add', { drop: true, add: true }], ['drop+add+rels', { drop: true, add: true, addRels: true }]]) {
    const c = N.combineWithAi(aiC, p.rels, model, sents, op);
    console.log(nm.padEnd(10), score(c.dsl), ' dropped=' + c.dropped.join(',') + ' added=' + c.added.join(','));
  }
})();
