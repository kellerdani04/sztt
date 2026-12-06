// Kis UI-segedek: elemgyarto, parbeszedablak, ertesites, megerosites, szovegbekeres.
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') e[k] = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  return e;
}

export function showDialog({ title, content, buttons, width, onClose }) {
  const dlg = h('dialog', { class: 'dlg' });
  if (width) dlg.style.width = width + 'px';
  // a fokuszban levo mezo valtozasa bezaras elott meg rogzul (change esemeny)
  const flush = () => { const a = document.activeElement; if (a && a !== dlg && dlg.contains(a)) a.blur(); };
  let closed = false;
  const close = (v) => { if (closed) return; closed = true; flush(); dlg.close(); dlg.remove(); if (onClose) onClose(v); };
  const foot = h('div', { class: 'dlg-foot' });
  for (const b of buttons || []) {
    const btn = h('button', { class: 'btn' + (b.primary ? ' primary' : ''), type: 'button' }, b.label);
    btn.addEventListener('click', async () => { const r = b.onClick ? await b.onClick(close, btn) : undefined; if (r !== false && !b.keepOpen) close(b.value); });
    foot.appendChild(btn);
  }
  dlg.append(h('div', { class: 'dlg-title' }, title), h('div', { class: 'dlg-body' }, content), foot);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
  // Enter egysoros mezoben vagy valasztogombon: az elsodleges gomb
  dlg.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
    const b = foot.querySelector('.btn.primary');
    if (b) { e.preventDefault(); b.click(); }
  });
  document.body.appendChild(dlg);
  dlg.showModal();
  return { dlg, close };
}

export function confirmBox(message, okLabel, detail) {
  return new Promise(res => {
    showDialog({ title: 'Megerősítés', width: 420, content: [h('p', null, message), detail ? h('p', { class: 'muted' }, detail) : null],
      buttons: [{ label: 'Mégse', value: false }, { label: okLabel || 'OK', primary: true, value: true }],
      onClose: v => res(v === true) });
  });
}

export function promptBox(title, value, label) {
  return new Promise(res => {
    const input = h('input', { type: 'text', class: 'full', value: value || '' });
    let result = null;
    showDialog({ title, width: 380, content: [label ? h('label', null, label) : null, input],
      buttons: [{ label: 'Mégse', value: null }, { label: 'OK', primary: true, onClick: () => { result = input.value.trim(); return true; } }],
      onClose: v => res(result) });
    setTimeout(() => { input.focus(); input.select(); }, 20);
  });
}

let toastTimer = null;
export function toast(msg, isErr) {
  let t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  // nyitott parbeszedablak fole is keruljon (a modalis ablak a legfelso retegben van)
  if (t.showPopover) { t.setAttribute('popover', 'manual'); try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch (e) { /* marad a sima megjelenes */ } }
  t.className = 'show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, isErr ? 4500 : 2600);
}

export function contextMenu(x, y, items) {
  document.querySelectorAll('.ctx').forEach(m => m.remove());
  const m = h('div', { class: 'ctx' });
  for (const it of items) {
    if (it === '-') { m.appendChild(h('div', { class: 'ctx-sep' })); continue; }
    m.appendChild(h('div', { class: 'ctx-item' + (it.danger ? ' danger' : ''), onclick: () => { m.remove(); it.run(); } }, it.label));
  }
  m.style.left = Math.min(x, window.innerWidth - 190) + 'px';
  m.style.top = Math.min(y, window.innerHeight - items.length * 30 - 12) + 'px';
  document.body.appendChild(m);
  // a menun beluli lenyomas nem zarhatja be a menut: kulonben a click mar nem erne el a menupontot
  const off = (e) => { if (m.isConnected && m.contains(e.target)) return; m.remove(); document.removeEventListener('pointerdown', off, true); };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
}
