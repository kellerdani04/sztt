// Ikon-generator (nincs kulso fuggoseg): build/icon.png (512x512) es build/icon.ico (256x256 PNG-beagyazassal).
'use strict';
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const N = 512;
const img = Buffer.alloc(N * N * 4);

function sdRoundRect(px, py, x, y, w, h, r) {
  const cx = x + w / 2, cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r), qy = Math.abs(py - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
const cov = d => Math.max(0, Math.min(1, 0.5 - d));
function over(i, c, a) {
  const k = a;
  img[i] = Math.round(img[i] * (1 - k) + c[0] * k);
  img[i + 1] = Math.round(img[i + 1] * (1 - k) + c[1] * k);
  img[i + 2] = Math.round(img[i + 2] * (1 - k) + c[2] * k);
  img[i + 3] = Math.max(img[i + 3], Math.round(255 * Math.max(k, img[i + 3] / 255)));
}

for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const bg = cov(sdRoundRect(x + 0.5, y + 0.5, 16, 16, N - 32, N - 32, 96));
    if (bg > 0) {
      const t = y / N;
      const c = [Math.round(37 + (29 - 37) * t), Math.round(99 + (78 - 99) * t), Math.round(235 + (216 - 235) * t)];
      img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; img[i + 3] = Math.round(255 * bg);
    }
    if (bg <= 0) continue;
    // 1. osztaly (bal felul)
    const box = (bx, by, bw, bh) => {
      const d = sdRoundRect(x + 0.5, y + 0.5, bx, by, bw, bh, 10);
      if (cov(d) > 0) over(i, [255, 255, 255], cov(d));
      const hd = sdRoundRect(x + 0.5, y + 0.5, bx, by, bw, 46, 10);
      if (cov(hd) > 0 && y < by + 46) over(i, [214, 226, 252], cov(hd));
      for (const ly of [by + 46, by + 46 + (bh - 46) / 2]) {
        const dl = sdSeg(x + 0.5, y + 0.5, bx, ly, bx + bw, ly) - 2;
        if (cov(dl) > 0 && Math.abs(d) < 200 && d < 0) over(i, [30, 58, 138], cov(dl) * 0.9);
      }
      const bd = Math.abs(d) - 2;
      if (cov(bd) > 0) over(i, [30, 58, 138], cov(bd));
    };
    box(96, 92, 190, 136);
    box(226, 284, 190, 136);
    // oroklesi nyil (haromszog + vonal)
    const ax = 321, ay = 284;
    const dl = sdSeg(x + 0.5, y + 0.5, ax, ay, ax, 250) - 4;
    if (cov(dl) > 0) over(i, [255, 255, 255], cov(dl));
    // ures haromszog
    const tri = (px, py) => {
      const d1 = sdSeg(px, py, ax - 20, 250, ax + 20, 250), d2 = sdSeg(px, py, ax - 20, 250, ax, 214), d3 = sdSeg(px, py, ax + 20, 250, ax, 214);
      return Math.min(d1, d2, d3) - 3.5;
    };
    const dt = tri(x + 0.5, y + 0.5);
    if (cov(dt) > 0) over(i, [255, 255, 255], cov(dt));
  }
}

function png(buf, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; buf.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// 256x256-os valtozat (2x2 atlagolas)
const small = Buffer.alloc(256 * 256 * 4);
for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) for (let c = 0; c < 4; c++) {
  let s = 0;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s += img[((y * 2 + dy) * N + (x * 2 + dx)) * 4 + c];
  small[(y * 256 + x) * 4 + c] = Math.round(s / 4);
}
const p512 = png(img, N, N), p256 = png(small, 256, 256);
fs.writeFileSync(path.join(__dirname, 'icon.png'), p512);
const hdr = Buffer.alloc(22);
hdr.writeUInt16LE(0, 0); hdr.writeUInt16LE(1, 2); hdr.writeUInt16LE(1, 4);
hdr[6] = 0; hdr[7] = 0; hdr[8] = 0; hdr[9] = 0; hdr.writeUInt16LE(1, 10); hdr.writeUInt16LE(32, 12);
hdr.writeUInt32LE(p256.length, 14); hdr.writeUInt32LE(22, 18);
fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([hdr, p256]));
console.log('icon ok', p512.length, p256.length);
