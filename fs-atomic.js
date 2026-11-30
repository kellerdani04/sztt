'use strict';
// Biztonsagos fajliras: elobb egy ideiglenes fajlba ir ugyanabban a mappaban, majd egy lepesben a helyere nevezi at.
// Ha az iras kozben megszakad, az eredeti fajl ep marad.
const path = require('path');

async function writeFileAtomic(target, text, fs = require('fs')) {
  let file = target, mode;
  try { file = fs.realpathSync(target); mode = fs.statSync(file).mode; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // irasvedett fajlt az atnevezes (Linuxon) szo nelkul lecserelne
  if (mode !== undefined) fs.accessSync(file, fs.constants.W_OK);
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '-' + Date.now().toString(36) + '.tmp');
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', mode === undefined ? 0o666 : mode & 0o777);
    fs.writeFileSync(fd, text, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = undefined;
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); break; } catch (e) {
        // Windows: a virusirto / felhoszinkron rovid idore foghatja a fajlt
        if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
        await new Promise(r => setTimeout(r, 60 * (i + 1)));
      }
    }
  } catch (e) {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (x) { /* mar zarva */ }
    try { fs.unlinkSync(tmp); } catch (x) { /* nem jott letre */ }
    throw e;
  }
}
module.exports = { writeFileAtomic };
