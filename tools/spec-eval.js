'use strict';
// Fejlesztoi mero: egy hosszu feladatkiiras -> diagram (az alkalmazassal azonos lanc: JSON-gyorsut / darabolas, nyelvtan, osszefuzes),
// majd pontozas egy "rubrika" ellen (elvart entitasok es kapcsolatok). Hasznalat:
//   node tools/spec-eval.js <kiiras.txt> [--rubric N] [--rubrics tools/spec-rubrics.json] [--url http://127.0.0.1:8089] [--no-json] [--kind class]
const fs = require('fs');
const path = require('path');
const { load } = require('../tests/load');
const M = load(['aitext.js', 'jsonschema.js', 'aigen.js'], 'generateDsl, parseClass, key, analyzeDsl, splitDescription, extractJson, SYSTEM_PROMPT');
const { grammarFor } = require('../grammar.js');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const file = args.find(a => !a.startsWith('--') && fs.existsSync(a));
const url = opt('url', 'http://127.0.0.1:8089');
const kind = opt('kind', 'auto');

// Valasz-gyorsitotar (--cache fajl.json): a modell nyers kimenetet elmenti, igy az utofeldolgozas valtoztatasa utan ujra lehet pontozni modellhivas nelkul.
const cachePath = opt('cache');
const cache = cachePath && fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};
const rawAi = async (system, user, k) => {
    const body = { model: 'uml', temperature: 0, max_tokens: 700, grammar: grammarFor(k), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    const t0 = Date.now();
    const r = await fetch(url + '/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!j.choices) return { ok: false, error: JSON.stringify(j).slice(0, 200) };
    process.stderr.write('  resz kesz ' + Math.round((Date.now() - t0) / 1000) + ' s, ' + (j.usage ? j.usage.completion_tokens : '?') + ' token\n');
    return { ok: true, text: j.choices[0].message.content, finish: j.choices[0].finish_reason };
};
const native = {
  aiComplete: async (system, user, k) => {
    const ck = k + '|' + user;
    if (cachePath && cache[ck]) return cache[ck];
    const r = await rawAi(system, user, k);
    if (cachePath && r.ok) { cache[ck] = r; fs.writeFileSync(cachePath, JSON.stringify(cache)); }
    return r;
  }
};

const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function score(dsl, rub) {
  const p = M.parseClass(dsl);
  const names = [...p.classes.values()].map(c => c.name);
  const hit = (rx) => names.filter(n => new RegExp(rx).test(fold(n)));
  const found = rub.entities.map(rx => [rx, hit(rx)]);
  const ent = found.filter(f => f[1].length).length;
  let rel = 0; const missingRel = [];
  for (const [a, b] of rub.relations) {
    const ca = hit(a), cb = hit(b);
    const ok = p.rels.some(r => (ca.some(n => M.key(n) === M.key(r.a)) && cb.some(n => M.key(n) === M.key(r.b))) || (cb.some(n => M.key(n) === M.key(r.a)) && ca.some(n => M.key(n) === M.key(r.b))));
    if (ok) rel += 1; else missingRel.push(a + '-' + b);
  }
  const matched = new Set(found.flatMap(f => f[1]));
  const extra = names.filter(n => !matched.has(n));
  const mx = Math.max(0, ...[...p.classes.values()].map(c => Math.max(c.attrs.length, c.ops.length)));
  const pairOk = (r) => rub.relations.some(([x, y]) => (new RegExp(x).test(fold(r.a)) && new RegExp(y).test(fold(r.b))) || (new RegExp(y).test(fold(r.a)) && new RegExp(x).test(fold(r.b))));
  const precision = p.rels.length ? Math.round(100 * p.rels.filter(pairOk).length / p.rels.length) + '%' : '-';
  return { classes: names.length, precision, entityRecall: ent + '/' + rub.entities.length, relRecall: rel + '/' + rub.relations.length, missingEntities: found.filter(f => !f[1].length).map(f => f[0]), missingRel, extraClasses: extra, relations: p.rels.length, maxMembers: mx };
}

function scoreUc(dsl, rub) {
  const actors = [], cases = [];
  for (const l of dsl.split('\n')) {
    const m = /^(actor|usecase):\s*(.+)$/.exec(l.trim());
    if (m) (m[1] === 'actor' ? actors : cases).push(m[2].trim());
  }
  const hit = (list, rx) => list.some(n => new RegExp(rx).test(fold(n)));
  const missA = rub.actors.filter(rx => !hit(actors, rx));
  const missC = rub.cases.filter(rx => !hit(cases, rx));
  const tech = cases.concat(actors).filter(n => /(betolt|json|fajl|hitelesit|hivatkozasellenorz|ellenorz|rendszer$|szerepkor)/.test(fold(n)));
  const links = dsl.split('\n').filter(l => /\s(-|\.\.>|->)\s/.test(l)).length;
  return { actors: actors.length, useCases: cases.length, actorRecall: (rub.actors.length - missA.length) + '/' + rub.actors.length, caseRecall: (rub.cases.length - missC.length) + '/' + rub.cases.length, missingActors: missA, missingCases: missC, technical: tech, links };
}

(async () => {
  let text = fs.readFileSync(file, 'utf8');
  if (args.includes('--json-file')) text += '\n' + fs.readFileSync(opt('json-file'), 'utf8');
  const t0 = Date.now();
  const r = await M.generateDsl(args.includes('--no-json') ? { aiComplete: native.aiComplete } : native, args.includes('--no-json') ? text.replace(/\{[\s\S]*\}/, '') : text, kind, {});
  if (!r.ok) { console.log('HIBA', r.error); process.exit(1); }
  console.log(r.dsl);
  console.log(JSON.stringify({ source: r.source, parts: r.parts, truncated: r.truncated, removed: r.removed, seconds: Math.round((Date.now() - t0) / 1000) }));
  const ui = opt('uc-rubric');
  if (ui) {
    const rubs = JSON.parse(fs.readFileSync(opt('rubrics', path.join(__dirname, 'spec-rubrics.json')), 'utf8'));
    console.log(JSON.stringify(scoreUc(r.dsl, rubs['uc' + ui]), null, 1));
  }
  const ri = opt('rubric');
  if (ri) {
    const rubs = JSON.parse(fs.readFileSync(opt('rubrics', path.join(__dirname, 'spec-rubrics.json')), 'utf8'));
    console.log(JSON.stringify(score(r.dsl, rubs[ri]), null, 1));
  }
})();
