'use strict';
// Fejlesztoi eszkoz: szoveg -> UDPipe -> Abbott-szabalyok -> DSL.  node tools/nlp-run.js <fajl | "szoveg"> [class|usecase] [--conllu]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { load } = require('../tests/load');
const N = load(['nlp.js'], 'parseConllu, detectLanguage, extractModel, modelToDsl, prepareText, fixTokens');

const arg = process.argv[2] || '';
const kind = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 'class';
const text = fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : arg;
const lang = N.detectLanguage(text);
const root = path.join(__dirname, '..', 'nlp');
const exe = path.join(root, process.platform === 'win32' ? 'win/udpipe.exe' : 'linux/udpipe');
const model = (lang === 'hu' && process.env.NLP_HU_MODEL) || path.join(root, 'models', lang === 'hu' ? 'hungarian-uml-1.0.udpipe' : 'english-ewt-ud-2.5-191206.udpipe');
const t0 = Date.now();
const r = spawnSync(exe, ['--tokenize', '--tag', '--parse', '--immediate', model], { input: N.prepareText(text), encoding: 'utf8', maxBuffer: 64 << 20 });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
if (process.argv.includes('--conllu')) console.log(r.stdout);
const sents = N.fixTokens(N.parseConllu(r.stdout), lang);
const m = N.extractModel(sents, lang);
console.error('lang=' + lang + ' sentences=' + sents.length + ' ms=' + (Date.now() - t0));
const dsl = N.modelToDsl(m, kind);
console.log(dsl);
const ri = process.argv.indexOf('--rubric');
if (ri > 0) {
  // pontozas a spec-eval.js-sel azonos modon (elvart entitasok es kapcsolatok)
  const A = load(['aitext.js'], 'parseClass, key');
  const rub = JSON.parse(fs.readFileSync(path.join(__dirname, 'spec-rubrics.json'), 'utf8'))[process.argv[ri + 1]];
  const fold = (x) => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (kind === 'usecase') {
    const actors = [], cases = [];
    for (const l of dsl.split(/\n/)) { const mm = /^(actor|usecase):\s*(.+)$/.exec(l.trim()); if (mm) (mm[1] === 'actor' ? actors : cases).push(mm[2]); }
    const hit = (list, rx) => list.some(n => new RegExp(rx).test(fold(n)));
    console.log(JSON.stringify({ actors: actors.length, cases: cases.length, actorRecall: rub.actors.filter(rx => hit(actors, rx)).length + '/' + rub.actors.length, caseRecall: rub.cases.filter(rx => hit(cases, rx)).length + '/' + rub.cases.length, missingCases: rub.cases.filter(rx => !hit(cases, rx)) }));
  } else {
    const p = A.parseClass(dsl);
    const names = [...p.classes.values()].map(c => c.name);
    const hit = (rx) => names.filter(n => new RegExp(rx).test(fold(n)));
    const found = rub.entities.map(rx => [rx, hit(rx)]);
    let rel = 0;
    for (const [a, b] of rub.relations) { const ca = hit(a), cb = hit(b); if (p.rels.some(r => (ca.some(n => A.key(n) === A.key(r.a)) && cb.some(n => A.key(n) === A.key(r.b))) || (cb.some(n => A.key(n) === A.key(r.a)) && ca.some(n => A.key(n) === A.key(r.b))))) rel += 1; }
    const matched = new Set(found.flatMap(f => f[1]));
    console.log(JSON.stringify({ classes: names.length, entityRecall: found.filter(f => f[1].length).length + '/' + rub.entities.length, relRecall: rel + '/' + rub.relations.length, relations: p.rels.length, missing: found.filter(f => !f[1].length).map(f => f[0]), extra: names.filter(n => !matched.has(n)) }));
  }
}
