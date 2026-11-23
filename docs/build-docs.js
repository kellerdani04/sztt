'use strict';
// A Markdown-dokumentaciok PDF-fe alakitasa: `npm run docs` (az Electronnal fut, kulso program nem kell).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const DOCS = [
  ['FELHASZNALOI-DOKUMENTACIO.md', 'UML Studio - Felhasznaloi dokumentacio.pdf'],
  ['FEJLESZTOI-DOKUMENTACIO.md', 'UML Studio - Fejlesztoi dokumentacio.pdf'],
  ['TESZTELESI-TERV.md', 'UML Studio - Tesztelesi terv.pdf']
];

const slug = (t) => t.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
const renderer = new marked.Renderer();
renderer.heading = function ({ tokens, depth, text }) {
  return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
};
marked.use({ renderer, gfm: true });

const CSS = `
 @page { size: A4; margin: 18mm 16mm; }
 body { font: 10.5pt/1.5 'Segoe UI', Roboto, 'DejaVu Sans', Arial, sans-serif; color: #0f172a; }
 h1 { font-size: 24pt; border-bottom: 3px solid #2563eb; padding-bottom: 6px; margin-top: 0; }
 h2 { font-size: 15pt; margin-top: 22px; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; page-break-after: avoid; }
 h3 { font-size: 12pt; margin-top: 16px; page-break-after: avoid; }
 table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 9.5pt; page-break-inside: avoid; }
 th, td { border: 1px solid #cbd5e1; padding: 4px 7px; vertical-align: top; }
 th { background: #eef2ff; text-align: left; }
 code { font: 9pt Consolas, 'DejaVu Sans Mono', monospace; background: #f1f5f9; padding: 0 3px; border-radius: 3px; }
 pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; overflow: hidden; page-break-inside: avoid; }
 pre code { background: none; padding: 0; white-space: pre-wrap; }
 img { max-width: 100%; border: 1px solid #cbd5e1; border-radius: 4px; margin: 6px 0; page-break-inside: avoid; }
 blockquote { border-left: 4px solid #f59e0b; background: #fffbeb; margin: 8px 0; padding: 4px 12px; }
 a { color: #1d4ed8; text-decoration: none; }
 hr { border: 0; border-top: 1px solid #e2e8f0; margin: 18px 0; }
`;

app.on('window-all-closed', () => { /* a program a vegen kilep */ });
app.whenReady().then(async () => {
  const outDir = path.join(__dirname, 'pdf');
  fs.mkdirSync(outDir, { recursive: true });
  for (const [md, pdf] of DOCS) {
    const src = fs.readFileSync(path.join(__dirname, md), 'utf8');
    const html = `<!doctype html><html lang="hu"><head><meta charset="utf-8"><style>${CSS}</style></head><body>${marked.parse(src)}</body></html>`;
    const tmp = path.join(__dirname, '.tmp-' + md + '.html');
    fs.writeFileSync(tmp, html, 'utf8');
    const w = new BrowserWindow({ show: false, width: 1000, height: 800 });
    await w.loadFile(tmp);
    await new Promise(r => setTimeout(r, 400));
    if (process.env.DOCS_SHOT) fs.writeFileSync(path.join(process.env.DOCS_SHOT, md + '.png'), (await w.webContents.capturePage()).toPNG());
    const data = await w.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#64748b"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margins: { top: 0.7, bottom: 0.7, left: 0.6, right: 0.6 }
    });
    fs.writeFileSync(path.join(outDir, pdf), data);
    w.destroy();
    fs.unlinkSync(tmp);
    console.log('PDF ' + pdf + ' ' + data.length);
  }
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
