'use strict';
// Az ES-modulok (src/js) betoltese Node-ban buildlepes nelkul: az import/export sorok eltavolitasaval egyetlen fuggvenyhatokorben.
const fs = require('fs');
const path = require('path');
function load(files, names) {
  let src = '';
  for (const f of files) {
    src += '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'js', f), 'utf8').replace(/^import [\s\S]*?;\s*$/gm, '').replace(/^export \{[^}]*\};?\s*$/gm, '').replace(/export /g, '');
  }
  return new Function(src + '\nreturn {' + names + '};')();
}
module.exports = { load };
