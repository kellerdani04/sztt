'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');
const R = load(['routing.js'], 'segHitsRect, pathHits, orthoPath, straightDetour, simplify, ROUTE_MARGIN');

const box = (x, y, w, h) => ({ x, y, w, h });

test('szakasz es teglalap utkozese: atmeno igen, erinto es mellette futo nem', () => {
  const r = box(100, 100, 50, 50);
  assert.ok(R.segHitsRect({ x: 0, y: 125 }, { x: 300, y: 125 }, r, 0));
  assert.ok(!R.segHitsRect({ x: 0, y: 100 }, { x: 300, y: 100 }, r, 0));
  assert.ok(!R.segHitsRect({ x: 0, y: 90 }, { x: 300, y: 90 }, r, 0));
  assert.ok(R.segHitsRect({ x: 0, y: 90 }, { x: 300, y: 90 }, r, 14));
});

test('derekszogu ut: a ket osztaly koze tett elemet kikeruli', () => {
  // A (0,100)-(100,160) jobb oldalarol B (400,100)-(500,160) bal oldalara; kozepen akadaly
  const obs = [box(200, 90, 100, 80)];
  const pa = { x: 100, y: 130 }, pb = { x: 400, y: 130 };
  assert.ok(R.pathHits([pa, pb], obs, 2));
  const p = R.orthoPath(pa, 'r', pb, 'l', obs);
  assert.ok(p, 'van ut');
  assert.ok(!R.pathHits(p, obs, 2), 'az uj ut nem megy at az akadalyon');
  assert.deepStrictEqual(p[0], pa); assert.deepStrictEqual(p[p.length - 1], pb);
  for (let i = 1; i < p.length; i++) assert.ok(p[i].x === p[i - 1].x || p[i].y === p[i - 1].y, 'minden szakasz vizszintes vagy fuggoleges');
  assert.ok(p.length <= 6, 'keves tores: ' + JSON.stringify(p));
});

test('derekszogu ut: tobb akadaly kozott is talal utat, ha bezart a cel, null', () => {
  const obs = [box(200, 0, 60, 200), box(300, 120, 60, 200)];
  const p = R.orthoPath({ x: 100, y: 150 }, 'r', { x: 450, y: 150 }, 'l', obs);
  assert.ok(p && !R.pathHits(p, obs, 2));
  const walled = [box(380, 50, 20, 200)];
  assert.strictEqual(R.orthoPath({ x: 100, y: 150 }, 'r', { x: 400, y: 150 }, 'l', walled), null);
});

test('egyenes ut: szabad szakasznal nincs torespont, akadalynal a sarkain at megy', () => {
  assert.deepStrictEqual(R.straightDetour({ x: 0, y: 0 }, { x: 300, y: 0 }, [box(100, 50, 50, 50)]), []);
  const obs = [box(100, -30, 80, 60)];
  const mids = R.straightDetour({ x: 0, y: 0 }, { x: 300, y: 0 }, obs);
  assert.ok(mids && mids.length >= 1 && mids.length <= 2, JSON.stringify(mids));
  assert.ok(!R.pathHits([{ x: 0, y: 0 }, ...mids, { x: 300, y: 0 }], obs, 2));
});

test('egyszerusites: egyenesbe eso pontok kiesnek', () => {
  assert.deepStrictEqual(R.simplify([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }]), [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }]);
});

test('teljesitmeny: 60 akadaly, 100 utkozo el gyorsan szamolodik', () => {
  const obs = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 10; j++) obs.push(box(j * 220 + 40, i * 160 + 30, 140, 90));
  const t0 = Date.now();
  let ok = 0;
  for (let k = 0; k < 100; k++) {
    const y = 75 + (k % 6) * 160;
    const p = R.orthoPath({ x: 0, y }, 'r', { x: 2300, y }, 'l', obs);
    if (p && !R.pathHits(p, obs, 2)) ok++;
    R.straightDetour({ x: 0, y: y + 3 }, { x: 2300, y: y + 40 }, obs);
  }
  const ms = Date.now() - t0;
  assert.strictEqual(ok, 100);
  assert.ok(ms < 1500, 'tul lassu: ' + ms + ' ms');
});
