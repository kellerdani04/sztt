// Diagramszerkeszto: SVG vaszon, kijeloles, huzas, atmeretezes, elek, nagyitas, helyben szerkesztes.
import { NODE_KINDS, PALETTE, PIN_KINDS, PIN_HOSTS, canHost, flowKind, makeNode, makeEdge, canConnect, uid, MULTI_OPERAND, flowInput, activations, setExecStart, setExecEnd, completeMessage, boundReply } from './model.js';
import { renderDiagram, el, NS, COLORS, layoutNode, boundaryPoint, center, fragmentParts, compositeHeader, addPart, textW, pinSpots, placePin, pinSideOf, anchorPoint } from './render.js';

const HANDLES = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
const INLINE_FIELD = {
  class: 'name', interface: 'name', enum: 'name', usecase: 'name', actor: 'name', state: 'name', action: 'name', object: 'name',
  lifeline: 'name', system: 'name', swimlane: 'name', decision: 'name', choice: 'name', note: 'text', fragment: 'guard',
  composite: 'name', sendSignal: 'name', acceptEvent: 'name', timeEvent: 'name', package: 'name',
  datatype: 'name', naryAssoc: 'name', constraint: 'text', entryPoint: 'name', exitPoint: 'name', dataStore: 'name', callBehavior: 'name',
  inputPin: 'name', outputPin: 'name', valuePin: 'name', interruptRegion: 'name'
};


export class Editor {
  constructor(host, hooks) {
    this.host = host; this.hooks = hooks;
    this.diag = null; this.sel = new Set(); this.tool = { type: 'select' };
    this.pending = null; this.drag = null; this.view = { x: 40, y: 40, s: 1 };
    this.routes = new Map(); this.bounds = null; this.space = false; this.clip = null; this.inline = null; this.mouse = { x: 0, y: 0 };
    this.views = new Map();   // diagramonkent megjegyzett nagyitas es gorgetes
    this.svg = el('svg', { class: 'canvas', width: '100%', height: '100%', tabindex: '0' });
    const defs = el('defs', null, el('pattern', { id: 'grid', width: 20, height: 20, patternUnits: 'userSpaceOnUse' },
      el('path', { d: 'M20 0 L0 0 0 20', fill: 'none', class: 'gridline', 'stroke-width': 1 })));
    this.gView = el('g', { id: 'view' });
    this.gridRect = el('rect', { x: -20000, y: -20000, width: 40000, height: 40000, fill: 'url(#grid)', 'pointer-events': 'none' });
    this.gContent = el('g'); this.gOverlay = el('g', { 'data-overlay': '1' });
    this.gView.append(this.gridRect, this.gContent, this.gOverlay);
    this.svg.append(defs, this.gView);
    host.appendChild(this.svg);
    this.applyView();
    const s = this.svg;
    s.addEventListener('pointerdown', e => this.onDown(e));
    s.addEventListener('pointermove', e => this.onMove(e));
    s.addEventListener('pointerup', e => this.onUp(e));
    s.addEventListener('pointercancel', e => this.onUp(e));
    s.addEventListener('dblclick', e => this.onDbl(e));
    s.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    s.addEventListener('contextmenu', e => this.onContext(e));
    s.addEventListener('mousedown', e => { if (this.tool.type !== 'select') e.preventDefault(); });
    new ResizeObserver(() => this.applyView()).observe(host);
  }

  capture(ev) { try { this.svg.setPointerCapture(ev.pointerId); } catch (e) { /* szintetikus esemeny */ } }

  // ------------------------------------------------------------ nezet
  applyView() {
    this.gView.setAttribute('transform', `translate(${this.view.x},${this.view.y}) scale(${this.view.s})`);
    this.gridRect.setAttribute('display', this.diag && this.diag.grid ? '' : 'none');
    if (this.inline) this.inline.place();   // a nevszerkeszto mezo az elemmel egyutt mozog
    if (this.hooks.onZoom) this.hooks.onZoom(this.view.s);
  }
  world(ev) {
    const r = this.svg.getBoundingClientRect();
    return { x: (ev.clientX - r.left - this.view.x) / this.view.s, y: (ev.clientY - r.top - this.view.y) / this.view.s };
  }
  screenOf(p) { return { x: p.x * this.view.s + this.view.x, y: p.y * this.view.s + this.view.y }; }
  zoomAt(f, cx, cy) {
    const r = this.svg.getBoundingClientRect();
    if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
    const ns = Math.max(0.15, Math.min(4, this.view.s * f));
    const k = ns / this.view.s;
    this.view.x = cx - (cx - this.view.x) * k; this.view.y = cy - (cy - this.view.y) * k; this.view.s = ns;
    this.applyView(); this.drawOverlay();
  }
  zoomTo(s) { this.zoomAt(s / this.view.s); }
  // az elem (vagy el) a lathato teruletre kerul, ha kilog onnan
  reveal(id) {
    const n = this.byId(id), r = n ? null : this.routes && this.routes.get(id);
    const c = n ? { x: n.x + n.w / 2, y: n.y + n.h / 2 } : r ? r.pts[Math.floor(r.pts.length / 2)] : null;
    if (!c) return;
    const rect = this.svg.getBoundingClientRect(), p = this.screenOf(c), m = 60;
    if (p.x > m && p.x < rect.width - m && p.y > m && p.y < rect.height - m) return;
    this.view.x = rect.width / 2 - c.x * this.view.s; this.view.y = rect.height / 2 - c.y * this.view.s;
    this.applyView(); this.drawOverlay();
  }
  fit() {
    if (!this.diag) return;
    const r = this.svg.getBoundingClientRect();
    const b = this.bounds;
    if (!b || !this.diag.nodes.length) { this.view = { x: 40, y: 40, s: 1 }; this.applyView(); return; }
    const pad = 50;
    const s = Math.max(0.15, Math.min(1.5, Math.min((r.width - pad * 2) / (b.w + 40), (r.height - pad * 2) / (b.h + 20))));
    this.view = { s, x: (r.width - b.w * s) / 2 - b.x * s, y: (r.height - b.h * s) / 2 - b.y * s };
    this.applyView(); this.drawOverlay();
  }
  snap(v) { return this.diag && this.diag.grid ? Math.round(v / 10) * 10 : Math.round(v); }

  // ------------------------------------------------------------ diagram
  setDiagram(diag, keepView) {
    this.cancelInline(false);
    if (this.diag && !keepView) this.views.set(this.diag.id, Object.assign({}, this.view));
    this.diag = diag; this.sel = new Set(); this.pending = null; this.drag = null;
    if (this.tool.type !== 'hand') this.tool = { type: 'select' };   // a kez mod diagramvaltaskor is megmarad
    this.showCursor();
    const v = keepView ? null : this.views.get(diag.id);
    if (v) this.view = Object.assign({}, v);
    this.render();
    if (!keepView && !v) this.fit();
    this.hooks.onSelect && this.hooks.onSelect();
    this.hooks.onTool && this.hooks.onTool();
  }
  byId(id) { return this.diag.nodes.find(n => n.id === id); }
  edgeById(id) { return this.diag.edges.find(e => e.id === id); }
  render() {
    this.gContent.replaceChildren();
    if (!this.diag) return;
    this.followPins();
    let r = renderDiagram(this.diag);
    // a felirat miatt megnott elem pinjei is a kereten maradnak
    if (this.followPins()) r = renderDiagram(this.diag);
    this.notePins();
    this.routes = r.routes; this.bounds = r.bounds;
    this.gContent.appendChild(r.root);
    this.drawProblems();
    // elavult kijeloles eltavolitasa
    for (const id of [...this.sel]) if (!this.byId(id) && !this.edgeById(id)) this.sel.delete(id);
    if (this.pending && !this.byId(this.pending.from)) this.pending = null;
    this.applyView();
    this.drawOverlay();
  }
  // a pinek helye az elemuk szelen; ha az elem merete vagy helye nelkuluk valtozik (atmeretezes, atnevezes, igazitas), kovetik
  notePins() {
    const old = new Map((this.spots || []).map(s => [s.p, s]));
    this.spots = pinSpots(this.diag).map(s => {
      const o = old.get(s.p), h = s.host;
      if (o && o.host === h && o.side === s.side && o.px === s.p.x && o.py === s.p.y) s.k = o.k;
      return Object.assign(s, { px: s.p.x, py: s.p.y, box: [h.x, h.y, h.w, h.h].join() });
    });
  }
  followPins() {
    let moved = false;
    for (const s of this.spots || []) {
      const h = s.host, box = [h.x, h.y, h.w, h.h].join();
      if (box === s.box || this.byId(h.id) !== h || this.byId(s.p.id) !== s.p || s.p.x !== s.px || s.p.y !== s.py) continue;
      placePin(s); s.px = s.p.x; s.py = s.p.y; s.box = box; moved = true;
    }
    return moved;
  }
  // piros jel a hibas elemen / uzeneten (csak a szerkesztoben; az exportalt kepen nem jelenik meg)
  drawProblems() {
    const list = this.hooks.problems ? this.hooks.problems(this.diag) : [];
    if (!list.length) return;
    const g = el('g', { 'data-problems': '1' });
    // egy elemhez egy jel tartozik, a buborekban az osszes uzenete
    const merged = new Map();
    for (const p of list) merged.set(p.id, merged.has(p.id) ? { id: p.id, msg: merged.get(p.id).msg + '\n' + p.msg } : p);
    for (const p of merged.values()) {
      const n = this.byId(p.id), r = n ? null : this.routes.get(p.id);
      let at = null;
      if (n) at = { x: n.x + n.w - 2, y: n.y + 2 };
      else if (r) { const a = r.pts[0], b = r.pts[r.pts.length - 1]; at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 12 }; }
      if (!at) continue;
      const b = el('g', { class: 'problem', 'data-id': p.id, 'data-type': n ? 'node' : 'edge', style: 'cursor:help' },
        el('title', null, p.msg),
        el('circle', { cx: at.x, cy: at.y, r: 7.5, fill: '#dc2626', stroke: '#fff', 'stroke-width': 1.5 }),
        el('text', { x: at.x, y: at.y + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 11, 'font-weight': 'bold', fill: '#fff', 'font-family': 'Segoe UI, Arial, sans-serif' }, '!'));
      g.appendChild(b);
    }
    this.gContent.appendChild(g);
  }
  changed(commit) {
    this.render();
    this.hooks.onChange && this.hooks.onChange();
    if (commit) this.hooks.onCommit && this.hooks.onCommit();
  }

  // ------------------------------------------------------------ kijeloles
  select(ids, additive) {
    if (!additive) this.sel = new Set();
    for (const id of ids) { if (additive && this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); }
    this.drawOverlay();
    this.hooks.onSelect && this.hooks.onSelect();
  }
  clearSelection() { if (this.sel.size) { this.sel = new Set(); this.drawOverlay(); this.hooks.onSelect && this.hooks.onSelect(); } }
  selectedNodes() { return this.diag.nodes.filter(n => this.sel.has(n.id)); }
  selectedEdges() { return this.diag.edges.filter(e => this.sel.has(e.id)); }
  selectAll() { this.sel = new Set([...this.diag.nodes.map(n => n.id), ...this.diag.edges.map(e => e.id)]); this.drawOverlay(); this.hooks.onSelect && this.hooks.onSelect(); }

  // kez modban (es Szokoz alatt) az elemek es fogantyuk sajat kurzora sem latszik
  showCursor() {
    const pan = !!this.drag && this.drag.kind === 'pan', hand = this.space || this.tool.type === 'hand';
    this.svg.classList.toggle('hand', hand && !pan);
    this.svg.classList.toggle('panning', pan);
    this.svg.style.cursor = this.tool.type === 'select' ? 'default' : 'crosshair';
  }
  setTool(t) {
    this.tool = t || { type: 'select' };
    this.pending = null;
    this.showCursor();
    this.drawOverlay();
    this.hooks.onTool && this.hooks.onTool();
  }

  // ------------------------------------------------------------ overlay
  drawOverlay() {
    this.svg.classList.toggle('tooling', this.tool.type !== 'select');
    this.gOverlay.replaceChildren();
    if (!this.diag) return;
    const o = this.gOverlay;
    const selCol = COLORS.sel;
    for (const n of this.selectedNodes()) {
      o.appendChild(el('rect', { x: n.x - 3, y: n.y - 3, width: n.w + 6, height: n.h + 6, fill: 'none', stroke: selCol, 'stroke-width': 1.5, 'stroke-dasharray': '5 3', 'pointer-events': 'none' }));
      // fragmens operandusainak elvalasztoi: fuggolegesen huzhatok
      if ((n.kind === 'fragment' || n.kind === 'composite') && this.sel.size === 1) {
        for (const q of fragmentParts(n)) o.appendChild(el('rect', { x: n.x + n.w / 2 - 9, y: n.y + q.dy - 4, width: 18, height: 8, rx: 2, fill: COLORS.paper, stroke: selCol, 'stroke-width': 1.5, 'data-id': n.id, 'data-part': (n.parts || []).indexOf(q), style: 'cursor:ns-resize' }));
      }
      // uj regio / operandus gombja a keret folott
      if (this.sel.size === 1 && this.canAddPart(n)) {
        const t = n.kind === 'composite' ? '+ Új régió (partíció)' : '+ Új operandus', w = Math.ceil(textW(t, 12)) + 16;
        o.appendChild(el('g', { 'data-addpart': '1', 'data-id': n.id, style: 'cursor:pointer' },
          el('rect', { x: n.x + n.w - w, y: n.y - 28, width: w, height: 20, rx: 5, fill: COLORS.paper, stroke: selCol, 'stroke-width': 1.3 }),
          el('text', { x: n.x + n.w - w / 2, y: n.y - 18, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 12, fill: selCol, 'font-family': 'Segoe UI, Roboto, Arial, sans-serif' }, t)));
      }
      if (this.sel.size === 1 && !NODE_KINDS[n.kind].fixed) {
        for (const h in HANDLES) {
          const [fx, fy] = HANDLES[h];
          o.appendChild(el('rect', { x: n.x + n.w * fx - 4, y: n.y + n.h * fy - 4, width: 8, height: 8, fill: COLORS.paper, stroke: selCol, 'stroke-width': 1.5, 'data-handle': h, 'data-id': n.id, style: `cursor:${h}-resize` }));
        }
      }
    }
    const acts = this.diag.type === 'sequence' && this.diag.activations && this.sel.size === 1 ? activations(this.diag) : [];
    for (const e of this.selectedEdges()) {
      const r = this.routes.get(e.id);
      if (!r) continue;
      // a hivas vegrehajtasa (doboz): a teteje es az alja fogantyuval huzhato
      const a = acts.find(q => q.id === e.id), ln = a && this.byId(a.node);
      if (ln) {
        const x = ln.x + ln.w / 2 + (a.depth - 1) * 5;
        o.appendChild(el('rect', { x: x - 2, y: a.start - 2, width: 14, height: a.end - a.start + 4, fill: 'none', stroke: selCol, 'stroke-width': 1.5, 'pointer-events': 'none' }));
        for (const [k, y] of [['start', a.start], ['end', a.end]]) o.appendChild(el('rect', { x: x - 4, y: y - 5, width: 18, height: 10, rx: 2, fill: COLORS.paper, stroke: selCol, 'stroke-width': 1.5, 'data-id': e.id, 'data-type': 'edge', 'data-acth': k, style: 'cursor:ns-resize' }));
      }
      o.appendChild(el('polyline', { points: r.pts.map(p => p.x + ',' + p.y).join(' '), fill: 'none', stroke: selCol, 'stroke-width': 3, 'stroke-opacity': 0.45, 'pointer-events': 'none', 'stroke-linejoin': 'round' }));
      if (this.diag.style === 'straight' && this.diag.type !== 'sequence' && this.sel.size === 1) {
        (e.wps || []).forEach((p, i) => o.appendChild(el('circle', { cx: p.x, cy: p.y, r: 5, fill: COLORS.paper, stroke: selCol, 'stroke-width': 2, 'data-wp': i, 'data-id': e.id, style: 'cursor:move' })));
      }
      // derekszogu vonal: a szakaszok kozepen fogantyu, a szakasz merolegesen athuzhato
      if (this.diag.style === 'ortho' && this.diag.type !== 'sequence' && this.sel.size === 1 && e.from !== e.to) {
        for (let i = 1; i < r.pts.length; i++) {
          const p = r.pts[i - 1], q = r.pts[i], horiz = Math.abs(p.y - q.y) < 0.5;
          // a vonal vegen a nyilhegynek es a vegpont fogantyujanak is hely kell
          if (Math.hypot(q.x - p.x, q.y - p.y) < (r.pts.length > 2 && (i === 1 || i === r.pts.length - 1) ? 28 : 16)) continue;
          const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
          o.appendChild(el('rect', { x: mx - (horiz ? 7 : 3), y: my - (horiz ? 3 : 7), width: horiz ? 14 : 6, height: horiz ? 6 : 14, rx: 2, fill: COLORS.paper, stroke: selCol, 'stroke-width': 1.5, 'data-id': e.id, 'data-type': 'edge', 'data-seg': i - 1, style: `cursor:${horiz ? 'ns' : 'ew'}-resize` }));
        }
        // kezzel rogzitett sarokpontok: mindket iranyban huzhatok
        if (r.manual) r.pts.slice(1, -1).forEach((p, i) => o.appendChild(el('rect', { x: p.x - 4, y: p.y - 4, width: 8, height: 8, rx: 1.5, fill: selCol, stroke: COLORS.paper, 'stroke-width': 1.2, 'data-id': e.id, 'data-type': 'edge', 'data-corner': i, style: 'cursor:move' })));
      }
      // a vonal ket vege: az elem szelen elcsusztathato, masik elemre athuzhato
      if (this.sel.size === 1 && this.canMoveEnds(e)) {
        for (const [k, p] of [['from', r.pts[0]], ['to', r.pts[r.pts.length - 1]]]) o.appendChild(el('circle', { cx: p.x, cy: p.y, r: 5, fill: COLORS.paper, stroke: selCol, 'stroke-width': 2, 'data-id': e.id, 'data-type': 'edge', 'data-tip': k, style: 'cursor:move' }));
      }
    }
    if (this.pending) {
      const a = this.byId(this.pending.from);
      if (a) {
        o.appendChild(el('rect', { x: a.x - 3, y: a.y - 3, width: a.w + 6, height: a.h + 6, fill: 'none', stroke: '#16a34a', 'stroke-width': 2, 'pointer-events': 'none' }));
        let p0, p1 = this.mouse;
        if (this.diag.type === 'sequence') { p0 = { x: a.x + a.w / 2, y: this.pending.y }; p1 = { x: this.mouse.x, y: this.pending.y }; }
        else p0 = boundaryPoint(a, this.mouse);
        o.appendChild(el('line', { x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y, stroke: '#16a34a', 'stroke-width': 2, 'stroke-dasharray': '6 4', 'pointer-events': 'none' }));
      }
    }
    if (this.drag && this.drag.kind === 'end' && this.drag.moved) {
      const d = this.drag, t = this.byId(d.over);
      if (t) o.appendChild(el('rect', { x: t.x - 4, y: t.y - 4, width: t.w + 8, height: t.h + 8, rx: 4, fill: 'none', stroke: d.err ? '#dc2626' : '#16a34a', 'stroke-width': 2, 'pointer-events': 'none' }));
      if (!t || d.err) o.appendChild(el('line', { x1: d.far.x, y1: d.far.y, x2: this.mouse.x, y2: this.mouse.y, stroke: d.err ? '#dc2626' : selCol, 'stroke-width': 2, 'stroke-dasharray': '6 4', 'pointer-events': 'none' }));
    }
    if (this.drag && this.drag.kind === 'band') {
      const d = this.drag;
      o.appendChild(el('rect', { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), width: Math.abs(d.x1 - d.x0), height: Math.abs(d.y1 - d.y0), fill: 'rgba(37,99,235,0.08)', stroke: selCol, 'stroke-width': 1, 'pointer-events': 'none' }));
    }
  }

  // ------------------------------------------------------------ egerkezeles
  hit(ev) {
    const t = ev.target.closest ? ev.target.closest('[data-handle],[data-tip],[data-corner],[data-wp],[data-part],[data-seg],[data-acth],[data-addpart],[data-id]') : null;
    if (!t) return null;
    return { el: t, id: t.getAttribute('data-id'), handle: t.getAttribute('data-handle'), wp: t.getAttribute('data-wp'), type: t.getAttribute('data-type') || (t.hasAttribute('data-part') ? 'node' : null), part: t.getAttribute('data-part'), seg: t.getAttribute('data-seg'), tip: t.getAttribute('data-tip'), corner: t.getAttribute('data-corner'), label: t.getAttribute('data-label'), acth: t.getAttribute('data-acth'), addpart: t.hasAttribute('data-addpart') };
  }
  canAddPart(n) { return !!n && (n.kind === 'composite' || (n.kind === 'fragment' && MULTI_OPERAND.has(n.operator || 'alt'))); }
  addPart(n) { if (!this.canAddPart(n)) return; addPart(n); this.changed(true); this.hooks.onSelect && this.hooks.onSelect(); }
  // szekvencia: az uzenet vege az az eletvonal, amelynek a vonalan (dobozan, a rajta futo uzeneten) kattintottak
  lifelineAt(h, w) {
    if (h && h.type === 'node' && (this.byId(h.id) || {}).kind === 'lifeline') return h;
    const near = this.diag.nodes.filter(n => n.kind === 'lifeline' && w.y >= n.y).map(n => ({ id: n.id, d: Math.abs(n.x + n.w / 2 - w.x) })).sort((p, q) => p.d - q.d)[0];
    return near && near.d <= 24 ? { type: 'node', id: near.id } : h;
  }

  onDown(ev) {
    if (!this.diag) return;
    this.svg.focus({ preventScroll: true });
    if (this.inline) this.commitInline();
    const w = this.world(ev);
    this.mouse = w;
    // huzas megszakitasahoz (Esc): az elemek allapota a huzas elott
    this.before = null;
    if (ev.button === 0 && this.tool.type === 'select') this.before = JSON.stringify({ nodes: this.diag.nodes, edges: this.diag.edges });
    if (ev.button === 1 || (ev.button === 0 && (this.space || this.tool.type === 'hand'))) {
      this.drag = { kind: 'pan', cx: ev.clientX, cy: ev.clientY, vx: this.view.x, vy: this.view.y };
      this.showCursor();
      this.capture(ev); ev.preventDefault(); return;
    }
    if (ev.button !== 0) return;
    const h = this.hit(ev);
    if (this.tool.type === 'node') { ev.preventDefault(); this.placeNode(w, ev.shiftKey); return; }
    if (this.tool.type === 'edge') { ev.preventDefault(); this.edgeClick(h, w, ev.shiftKey); return; }

    if (h && h.addpart) { this.addPart(this.byId(h.id)); return; }
    if (h && h.acth) {
      if (!(this.sel.size === 1 && this.sel.has(h.id))) this.select([h.id], false);
      const a = activations(this.diag).find(q => q.id === h.id);
      if (a) { this.drag = { kind: 'exec', id: h.id, end: h.acth, y0: w.y, oy: a[h.acth], moved: false }; this.capture(ev); }
      return;
    }
    if (h && h.handle) { this.startResize(h, w, ev); return; }
    if (h && h.part !== null && h.part !== undefined) {
      const n = this.byId(h.id), q = n && (n.parts || [])[+h.part];
      if (q) { this.drag = { kind: 'part', id: n.id, i: +h.part, y0: w.y, oy: q.dy, moved: false }; this.capture(ev); return; }
    }
    if (h && h.wp !== null && h.wp !== undefined) {
      this.drag = { kind: 'wp', id: h.id, i: +h.wp, moved: false };
      this.capture(ev); return;
    }
    if (h && h.tip) { this.startEnd(this.edgeById(h.id), h.tip, w); this.capture(ev); return; }
    if (h && h.corner !== null && h.corner !== undefined) {
      const pts = this.routes.get(h.id).pts.map(p => ({ x: p.x, y: p.y }));
      this.drag = { kind: 'corner', id: h.id, i: +h.corner, pts, x0: w.x, y0: w.y, moved: false };
      this.capture(ev); return;
    }
    if (h && h.type === 'node') {
      if (!this.sel.has(h.id)) this.select([h.id], ev.shiftKey);
      else if (ev.shiftKey) { this.select([h.id], true); return; }
      this.startMove(w, ev);
      return;
    }
    // felirat: a vonaltol fuggetlenul elhuzhato
    if (h && h.label && !ev.shiftKey) {
      const q = this.routes.get(h.id).labels[h.label];
      if (!(this.sel.size === 1 && this.sel.has(h.id))) this.select([h.id], false);
      this.drag = { kind: 'label', id: h.id, key: h.label, x0: w.x, y0: w.y, ox: q.x - q.ref.x, oy: q.y - q.ref.y, moved: false };
      this.capture(ev); return;
    }
    if (h && h.type === 'edge') {
      if (!this.sel.has(h.id)) this.select([h.id], ev.shiftKey);
      else if (ev.shiftKey) { this.select([h.id], true); return; }
      const e = this.edgeById(h.id);
      if (e) {
        if (this.diag.type === 'sequence' && e.kind !== 'noteLink') { const r = boundReply(this.diag, e); this.drag = { kind: 'msgy', id: e.id, y0: w.y, oy: e.y, reply: r, ry: r ? r.y : 0, moved: false }; }
        else if (h.seg === null && !ev.shiftKey && this.sel.size === 1 && this.nearEnd(e, w)) this.startEnd(e, this.nearEnd(e, w), w);
        else if (e.from !== e.to) this.drag = { kind: 'edgebend', id: e.id, x0: w.x, y0: w.y, cx: ev.clientX, cy: ev.clientY, moved: false, seg: h.seg === null || h.seg === undefined ? null : +h.seg };
        if (this.drag) this.capture(ev);
      }
      return;
    }
    // ures hatter: gumiteglalap
    if (!ev.shiftKey) this.clearSelection();
    this.drag = { kind: 'band', x0: w.x, y0: w.y, x1: w.x, y1: w.y, add: ev.shiftKey };
    this.capture(ev);
  }

  // Esc huzas kozben: minden visszaall a huzas elotti allapotba
  cancelDrag() {
    const d = this.drag;
    if (!d) return false;
    this.drag = null;
    if (d.kind === 'pan') { this.view.x = d.vx; this.view.y = d.vy; this.applyView(); this.showCursor(); return true; }
    if (d.moved && this.before && this.diag) {
      Object.assign(this.diag, JSON.parse(this.before));
      this.render();
      this.hooks.onSelect && this.hooks.onSelect();
      this.hooks.onCommit && this.hooks.onCommit();
    } else this.drawOverlay();
    return true;
  }

  // a kijeloltekkel egyutt mozgo elemek (a keret viszi a tartalmat) es torespontok
  movers() {
    const moving = new Map();
    const add = n => moving.set(n.id, { n, x: n.x, y: n.y });
    for (const n of this.selectedNodes()) {
      add(n);
      for (const p of this.pinsOf(n)) add(p);
      if (NODE_KINDS[n.kind].back) {
        for (const m of this.diag.nodes) {
          if (m.id !== n.id && m.x >= n.x && m.y >= n.y && m.x + m.w <= n.x + n.w && m.y + m.h <= n.y + n.h && (!NODE_KINDS[m.kind].back || m.w * m.h < n.w * n.h)) add(m);
        }
      }
    }
    const wps = [];
    for (const e of this.diag.edges) if (this.sel.has(e.id) || (moving.has(e.from) && moving.has(e.to))) [...(e.wps || []), ...(e.owps || [])].forEach(p => wps.push({ p, x: p.x, y: p.y }));
    // ahol csak az el egyik vege mozog, a kezi utvonal vegso szakasza koveti az elemet, a tobbi a helyen marad
    const ties = [];
    for (const e of this.diag.edges) if (!this.sel.has(e.id) && moving.has(e.from) !== moving.has(e.to)) ties.push(this.tie(e, moving.has(e.from) ? 'from' : 'to'));
    return { moving, wps, ties: ties.filter(Boolean) };
  }
  // huzas kozben: ha a vonal mar csak a sajat elemen at futhatna, az utolso jo alaknal marad
  renderManual(e, was) {
    this.render();
    const r = this.routes.get(e.id);
    if (r && !r.manual) { e.owps = JSON.parse(was); this.render(); }
  }
  // az el egyik vegehez igazodo kezi torespontok (a vegpont elmozdulasat a vegso szakasszal egyutt kovetik)
  tie(e, end) {
    const r = this.routes.get(e.id), n = this.byId(e[end]);
    if (!r || !r.manual || !n || !(e.owps || []).length) return null;
    const pts = end === 'from' ? r.pts : r.pts.slice().reverse(), W = e.owps.map((p, i) => ({ i, p }));
    if (end === 'to') W.reverse();
    const P = pts[0], Q = pts[pts.length - 1], same = (k, p) => Math.abs(p[k] - P[k]) < 1;
    const key = same('y', W[0].p) ? 'y' : same('x', W[0].p) ? 'x' : null;
    if (!key || same(key, Q)) return null;
    const items = [];
    for (const { i, p } of W) { if (!same(key, p)) break; items.push({ i, v: p[key] }); }
    return { e, n, key, items, v: P[key], k: key === 'x' ? (P.x - n.x) / n.w : (P.y - n.y) / n.h };
  }
  pull(ties) {
    for (const t of ties) {
      const d = (t.key === 'x' ? t.n.x + t.k * t.n.w : t.n.y + t.k * t.n.h) - t.v;
      for (const { i, v } of t.items) if (t.e.owps[i]) t.e.owps[i][t.key] = Math.round((v + d) * 10) / 10;
    }
  }
  allTies() { return this.diag.edges.flatMap(e => [this.tie(e, 'from'), this.tie(e, 'to')]).filter(Boolean); }

  // ------------------------------------------------------------ a vonal vegeinek athelyezese
  canMoveEnds(e) { return this.diag.type !== 'sequence' || e.kind === 'noteLink'; }
  // a vonal vege (a nyilhegy) kozeleben fogta-e meg
  nearEnd(e, w) {
    const r = this.routes.get(e.id);
    if (!r || !this.canMoveEnds(e)) return null;
    const p = r.pts[0], q = r.pts[r.pts.length - 1], len = r.pts.reduce((s, v, i) => i ? s + Math.hypot(v.x - r.pts[i - 1].x, v.y - r.pts[i - 1].y) : 0, 0), lim = Math.min(14, len / 4);
    const dp = Math.hypot(w.x - p.x, w.y - p.y), dq = Math.hypot(w.x - q.x, w.y - q.y);
    return Math.min(dp, dq) > lim ? null : dq <= dp ? 'to' : 'from';
  }
  startEnd(e, end, w) {
    const r = this.routes.get(e.id), pts = r.pts;
    this.drag = { kind: 'end', id: e.id, end, x0: w.x, y0: w.y, base: JSON.stringify(e), tie: this.tie(e, end), at: end === 'from' ? pts[0] : pts[pts.length - 1], far: end === 'from' ? pts[pts.length - 1] : pts[0], over: null, err: null, moved: false };
  }
  // az elem, amelyre a vonal vege kerulne: a pin elonyben van, egyebkent a legkisebb elem az eger alatt
  endTarget(w) {
    const within = (n, m) => w.x >= n.x - m && w.x <= n.x + n.w + m && w.y >= n.y - m && w.y <= n.y + n.h + m;
    const pick = (list) => list.sort((p, q) => p.w * p.h - q.w * q.h)[0];
    const ns = this.diag.nodes.filter(n => !NODE_KINDS[n.kind].back || NODE_KINDS[n.kind].connectable);
    const pins = ns.filter(n => PIN_KINDS.has(n.kind) && within(n, 6)).sort((p, q) => Math.hypot(center(p).x - w.x, center(p).y - w.y) - Math.hypot(center(q).x - w.x, center(q).y - w.y));
    return pins[0] || pick(ns.filter(n => within(n, 0))) || pick(ns.filter(n => !NODE_KINDS[n.kind].back && within(n, 8))) || null;
  }
  // a vonal vegenek helye az elem szelen; null (automatikus hely), ha az eger az elem belsejeben van
  anchorAt(n, w, far) {
    const dist = [['l', w.x - n.x], ['r', n.x + n.w - w.x], ['t', w.y - n.y], ['b', n.y + n.h - w.y]];
    const cand = n.kind === 'bar' ? dist.filter(q => (n.w >= n.h) === (q[0] === 't' || q[0] === 'b')) : dist;
    const [s, d] = cand.sort((p, q) => p[1] - q[1])[0];
    if (n.kind !== 'bar' && d > Math.min(12, Math.min(n.w, n.h) / 4)) return null;
    const v = s === 'l' || s === 'r', o = v ? n.y : n.x, len = v ? n.h : n.w, c = v ? w.y : w.x, f = v ? far.y : far.x;
    const at = Math.abs(c - f) < 6 && f > o + 4 && f < o + len - 4 ? f : Math.abs(c - o - len / 2) < 6 ? o + len / 2 : this.snap(c);
    return { s, k: Math.round(Math.max(0, Math.min(1, (Math.max(o + 4, Math.min(o + len - 4, at)) - o) / len)) * 10000) / 10000 };
  }
  moveEnd(d, w) {
    const e = this.edgeById(d.id), base = JSON.parse(d.base), key = d.end === 'from' ? 'srcAt' : 'tgtAt';
    // minden lepes az eredeti allapotbol indul
    for (const k of Object.keys(e)) if (!(k in base)) delete e[k];
    Object.assign(e, base);
    const t = this.endTarget(w);
    d.over = t ? t.id : null; d.err = null;
    if (!t) return;
    const at = pinSideOf(this.diag, t) || PIN_KINDS.has(t.kind) ? null : this.anchorAt(t, w, d.far);
    if (t.id === base[d.end]) {
      if (e.from === e.to || PIN_KINDS.has(t.kind)) return;
      if (at) e[key] = at; else delete e[key];
      const p = at && anchorPoint(t, at), onSide = at && { l: Math.abs(d.at.x - t.x), r: Math.abs(d.at.x - t.x - t.w), t: Math.abs(d.at.y - t.y), b: Math.abs(d.at.y - t.y - t.h) }[at.s] < 1;
      // ugyanazon az oldalon csuszva a kezi utvonal megmarad, mas oldalra athuzva ujra automatikus
      if (d.tie && onSide && d.tie.key === (at.s === 'l' || at.s === 'r' ? 'y' : 'x')) for (const { i } of d.tie.items) e.owps[i][d.tie.key] = p[d.tie.key];
      else delete e.owps;
      return;
    }
    const a = d.end === 'from' ? t : this.byId(e.from), b = d.end === 'from' ? this.byId(e.to) : t;
    const kind = this.diag.type === 'activity' ? flowKind(e.kind, a, b) : e.kind;
    d.err = canConnect(this.diag.type, kind, a, b);
    if (d.err) return;
    e.kind = kind; e[d.end] = t.id;
    if (at) e[key] = at; else delete e[key];
    delete e.owps;
  }
  // az elem keretere tapado pinek
  pinsOf(n) {
    if (!PIN_HOSTS.has(n.kind) && n.kind !== 'expansionRegion') return [];
    return this.diag.nodes.filter(p => PIN_KINDS.has(p.kind) && canHost(n, p) && onBorder(n, center(p)));
  }
  // a pin az alatta / mellette levo akcio legkozelebbi oldalara ugrik (a pin kozeppontja a kereten)
  snapPin(p) {
    const c = center(p);
    const host = this.diag.nodes.find(n => canHost(n, p) && c.x > n.x - 16 && c.x < n.x + n.w + 16 && c.y > n.y - 16 && c.y < n.y + n.h + 16);
    if (!host) return false;
    const cx = Math.max(host.x + 6, Math.min(host.x + host.w - 6, c.x)), cy = Math.max(host.y + 6, Math.min(host.y + host.h - 6, c.y));
    const d = [['l', Math.abs(c.x - host.x)], ['r', Math.abs(c.x - host.x - host.w)], ['t', Math.abs(c.y - host.y)], ['b', Math.abs(c.y - host.y - host.h)]].sort((a, b) => a[1] - b[1])[0][0];
    const q = d === 'l' ? { x: host.x, y: cy } : d === 'r' ? { x: host.x + host.w, y: cy } : d === 't' ? { x: cx, y: host.y } : { x: cx, y: host.y + host.h };
    p.x = Math.round(q.x - p.w / 2); p.y = Math.round(q.y - p.h / 2);
    return true;
  }
  // akcio belsejebe tett uj pin: a bemeneti (es ertek-pin) balra, a kimeneti jobbra kerul, a mar ott levo pinek ala
  pinToSide(p, w) {
    const host = this.diag.nodes.find(n => PIN_HOSTS.has(n.kind) && canHost(n, p) && w.x > n.x + 14 && w.x < n.x + n.w - 14 && w.y > n.y + 8 && w.y < n.y + n.h - 8);
    if (!host) return;
    const x = p.kind === 'outputPin' ? host.x + host.w : host.x;
    const used = this.pinsOf(host).filter(q => q !== p && Math.abs(center(q).x - x) <= 2).map(q => center(q).y);
    const ys = [0.5, 0.25, 0.75, 0.1, 0.9].map(k => host.y + host.h * k);
    const y = ys.find(v => used.every(u => Math.abs(u - v) >= p.h - 1)) || ys[0];
    p.x = Math.round(x - p.w / 2); p.y = Math.round(y - p.h / 2);
  }
  startMove(w, ev) {
    const { moving, wps, ties } = this.movers();
    this.drag = { kind: 'move', x0: w.x, y0: w.y, moving, wps, ties, moved: false };
    this.capture(ev);
  }

  // derekszogu vonal szakaszanak athuzasa: az utvonal sarokpontjai kezi torespontta valnak, a fogott szakasz ket vege mozog
  startSegment(e, d) {
    const pts = this.routes.get(e.id).pts.map(p => ({ x: p.x, y: p.y }));
    let k = d.seg;
    if (k === null || k === undefined || k >= pts.length - 1) {
      let bd = Infinity;
      for (let i = 1; i < pts.length; i++) { const dd = distSeg({ x: d.x0, y: d.y0 }, pts[i - 1], pts[i]); if (dd < bd) { bd = dd; k = i - 1; } }
    }
    const p = pts[k], q = pts[k + 1], horiz = Math.abs(p.y - q.y) <= Math.abs(p.x - q.x);
    let idx;
    if (pts.length === 2) {
      // egyetlen szakasz: ket uj sarokpont a harmadoloknal, ezek mozognak egyutt (lepcso / parhuzamos eltolas)
      e.owps = [{ x: Math.round(p.x + (q.x - p.x) / 3), y: Math.round(p.y + (q.y - p.y) / 3) }, { x: Math.round(p.x + (q.x - p.x) * 2 / 3), y: Math.round(p.y + (q.y - p.y) * 2 / 3) }];
      idx = [0, 1];
    } else {
      e.owps = pts.slice(1, -1);
      idx = [k - 1, k].filter(i => i >= 0 && i < e.owps.length);
      // pinnel a vonal vege nem csuszhat el: a pin elott uj sarokpont keletkezik
      const pin = id => !!pinSideOf(this.diag, this.byId(id)), t = Math.min(20, Math.hypot(q.x - p.x, q.y - p.y) / 2) / (Math.hypot(q.x - p.x, q.y - p.y) || 1);
      if (k === 0 && pin(e.from)) { e.owps.unshift({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); idx = [0, 1]; }
      else if (k === pts.length - 2 && pin(e.to)) { e.owps.push({ x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t }); idx = [e.owps.length - 2, e.owps.length - 1]; }
    }
    // az elhuzott vegso szakasszal a vonal vege is elcsuszik az elem szelen
    if (k === 0) delete e.srcAt;
    if (k === pts.length - 2) delete e.tgtAt;
    this.drag = { kind: 'oseg', id: e.id, idx, horiz, base: e.owps.map(w => ({ x: w.x, y: w.y })), x0: d.x0, y0: d.y0, moved: false };
    this.render();
  }
  // huzas utan a lathato ut sarokpontjai maradnak meg kezi torespontnak; ha az ut nem rajzolhato, ujra automatikus
  tidyWps(e) {
    const r = this.routes.get(e.id);
    if (!r || !r.manual) { delete e.owps; return; }
    const [p, q] = r.pts;
    e.owps = r.pts.length > 2 ? r.pts.slice(1, -1).map(v => ({ x: v.x, y: v.y })) : [{ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }];
  }
  // forgatas 90 fokkal: fork/join sav (fekvo <-> allo), particio (allo <-> fekvo)
  canRotate(n) { return !!n && (n.kind === 'bar' || n.kind === 'swimlane'); }
  rotate(ids) {
    const ns = (ids ? ids.map(id => this.byId(id)) : this.selectedNodes()).filter(n => this.canRotate(n));
    if (!ns.length) return false;
    for (const n of ns) {
      const c = center(n);
      [n.w, n.h] = [n.h, n.w];
      if (n.minW || n.minH) [n.minW, n.minH] = [n.minH, n.minW];
      if (n.kind === 'swimlane') n.horizontal = !n.horizontal;
      else { n.x = this.snap(c.x - n.w / 2); n.y = this.snap(c.y - n.h / 2); }
    }
    this.changed(true);
    this.hooks.onSelect && this.hooks.onSelect();
    return true;
  }

  startResize(h, w, ev) {
    const n = this.byId(h.id);
    this.drag = { kind: 'resize', id: n.id, handle: h.handle, x0: w.x, y0: w.y, orig: { x: n.x, y: n.y, w: n.w, h: n.h }, ties: this.allTies(), moved: false };
    this.capture(ev);
  }

  onMove(ev) {
    if (!this.diag) return;
    const w = this.world(ev);
    this.mouse = w;
    const d = this.drag;
    if (!d) { if (this.pending) this.drawOverlay(); return; }
    if (d.kind === 'pan') {
      this.view.x = d.vx + (ev.clientX - d.cx); this.view.y = d.vy + (ev.clientY - d.cy);
      this.applyView(); return;
    }
    const dx = w.x - (d.x0 !== undefined ? d.x0 : w.x), dy = w.y - (d.y0 !== undefined ? d.y0 : w.y);
    if (d.kind === 'band') { d.x1 = w.x; d.y1 = w.y; this.drawOverlay(); return; }
    if (d.kind === 'move') {
      if (!d.moved && Math.hypot(dx, dy) * this.view.s < 3) return;
      d.moved = true;
      const first = d.moving.values().next().value;
      let sx = this.snap(first.x + dx) - first.x, sy = this.snap(first.y + dy) - first.y;
      for (const m of d.moving.values()) {
        m.n.x = m.x + sx;
        m.n.y = this.diag.type === 'sequence' && m.n.kind === 'lifeline' ? m.y : m.y + sy;
      }
      for (const q of d.wps) { q.p.x = q.x + sx; q.p.y = q.y + sy; }
      this.pull(d.ties);
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'msgy') {
      if (!d.moved && Math.abs(dy) * this.view.s < 3) return;
      d.moved = true;
      const e = this.edgeById(d.id);
      if (!e) { this.drag = null; return; }
      e.y = Math.max(70, this.snap(d.oy + (w.y - d.y0)));
      if (d.reply) d.reply.y = d.ry + e.y - d.oy;   // a hivas viszi a valaszat (a doboz merete megmarad)
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'exec') {
      if (!d.moved && Math.abs(dy) * this.view.s < 3) return;
      d.moved = true;
      (d.end === 'end' ? setExecEnd : setExecStart)(this.diag, d.id, this.snap(d.oy + dy));
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'part') {
      if (!d.moved && Math.abs(dy) * this.view.s < 3) return;
      const n = this.byId(d.id), q = n && (n.parts || [])[d.i];
      if (!q) { this.drag = null; return; }
      d.moved = true;
      q.dy = Math.max(n.kind === 'composite' ? compositeHeader(n) + 10 : 26, Math.min(n.h - 12, this.snap(d.oy + (w.y - d.y0))));
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'oseg') {
      const e = this.edgeById(d.id);
      if (!e) { this.drag = null; return; }
      const delta = d.horiz ? w.y - d.y0 : w.x - d.x0;
      const was = JSON.stringify(e.owps);
      for (const i of d.idx) { const b = d.base[i]; e.owps[i] = d.horiz ? { x: b.x, y: this.snap(b.y + delta) } : { x: this.snap(b.x + delta), y: b.y }; }
      d.moved = true;
      this.renderManual(e, was); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'label') {
      const e = this.edgeById(d.id);
      if (!e) { this.drag = null; return; }
      if (!d.moved && Math.hypot(dx, dy) * this.view.s < 3) return;
      d.moved = true;
      e.labels = Object.assign({}, e.labels, { [d.key]: { dx: Math.round(d.ox + dx), dy: Math.round(d.oy + dy) } });
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'end') {
      if (!d.moved && Math.hypot(dx, dy) * this.view.s < 3) return;
      if (!this.edgeById(d.id)) { this.drag = null; return; }
      d.moved = true;
      this.moveEnd(d, w);
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'corner') {
      const e = this.edgeById(d.id);
      if (!e) { this.drag = null; return; }
      if (!d.moved && Math.hypot(dx, dy) * this.view.s < 3) return;
      d.moved = true;
      const W = d.pts.map(p => ({ x: p.x, y: p.y })), j = d.i + 1, c = W[j], horiz = (p, q) => Math.abs(p.y - q.y) < 0.6;
      const n = { x: this.snap(c.x + dx), y: this.snap(c.y + dy) };
      // a szomszedos sarkok kovetik, hogy a vonal derekszogu maradjon
      for (const i of [j - 1, j + 1]) if (horiz(d.pts[i], d.pts[j])) W[i].y = n.y; else W[i].x = n.x;
      W[j] = n;
      if (j === 1) delete e.srcAt;
      if (j === W.length - 2) delete e.tgtAt;
      const was = JSON.stringify(e.owps || d.pts.slice(1, -1));
      e.owps = W.slice(1, -1);
      this.renderManual(e, was); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'edgebend') {
      if (!d.moved && Math.hypot(ev.clientX - d.cx, ev.clientY - d.cy) < 4) return;
      const e = this.edgeById(d.id);
      if (!e || !this.routes.get(e.id)) { this.drag = null; return; }
      if (this.diag.style === 'ortho') { this.startSegment(e, d); return; }
      if (!d.moved) {
        // uj torespont beszurasa a legkozelebbi szakaszba
        const r = this.routes.get(e.id);
        let best = 0, bd = Infinity;
        for (let i = 1; i < r.pts.length; i++) { const dd = distSeg(w, r.pts[i - 1], r.pts[i]); if (dd < bd) { bd = dd; best = i - 1; } }
        e.wps = e.wps || [];
        // ha az utvonalnak automatikus torespontjai vannak (akadalykerules), azok kezi torespontta valnak, hogy az alak megmaradjon
        if (!e.wps.length && this.diag.style !== 'ortho' && r.pts.length > 2) e.wps = r.pts.slice(1, -1).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
        const at = Math.max(0, Math.min(e.wps.length, best));
        e.wps.splice(at, 0, { x: this.snap(w.x), y: this.snap(w.y) });
        this.drag = { kind: 'wp', id: e.id, i: at, moved: true };
      }
      this.render(); return;
    }
    if (d.kind === 'wp') {
      const e = this.edgeById(d.id);
      if (!e || !e.wps[d.i]) return;
      e.wps[d.i] = { x: this.snap(w.x), y: this.snap(w.y) };
      d.moved = true;
      this.render(); this.hooks.onChange && this.hooks.onChange(true); return;
    }
    if (d.kind === 'resize') {
      const n = this.byId(d.id), o = d.orig, hd = d.handle;
      if (!n) { this.drag = null; return; }
      let x = o.x, y = o.y, wd = o.w, ht = o.h;
      const minW = 24, minH = 8;
      if (hd.includes('e')) wd = Math.max(minW, this.snap(o.w + dx));
      if (hd.includes('s')) ht = Math.max(minH, this.snap(o.h + dy));
      if (hd.includes('w')) { const nx = Math.min(this.snap(o.x + dx), o.x + o.w - minW); wd = o.w + (o.x - nx); x = nx; }
      if (hd.includes('n')) { const ny = Math.min(this.snap(o.y + dy), o.y + o.h - minH); ht = o.h + (o.y - ny); y = ny; }
      n.x = x; n.y = y; n.w = wd; n.h = ht;
      n.minW = wd; n.minH = ht;
      this.followPins(); this.pull(d.ties);
      d.moved = true;
      this.render(); this.hooks.onChange && this.hooks.onChange(true);
      // az automatikus meret felulirhatja: az igazitast a belso meret szerint vegezzuk
      const n2 = this.byId(d.id);
      if (hd.includes('w')) n2.x = o.x + o.w - n2.w;
      if (hd.includes('n')) n2.y = o.y + o.h - n2.h;
      if (n2.w !== wd || n2.h !== ht) this.render();
      return;
    }
  }

  onUp(ev) {
    const d = this.drag;
    this.drag = null;
    try { this.svg.releasePointerCapture(ev.pointerId); } catch (e) { /* nincs rogzitve */ }
    if (!d) return;
    if (d.kind === 'band') {
      const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
      if (x1 - x0 > 3 || y1 - y0 > 3) {
        const ids = this.diag.nodes.filter(n => n.x < x1 && n.x + n.w > x0 && n.y < y1 && n.y + n.h > y0 && !(NODE_KINDS[n.kind].back && !(n.x >= x0 && n.y >= y0 && n.x + n.w <= x1 && n.y + n.h <= y1))).map(n => n.id);
        for (const e of this.diag.edges) {
          const r = this.routes.get(e.id);
          if (r && r.pts.every(p => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)) ids.push(e.id);
        }
        if (d.add) { for (const id of ids) this.sel.add(id); this.drawOverlay(); this.hooks.onSelect && this.hooks.onSelect(); }
        else this.select(ids, false);
      } else this.drawOverlay();
      return;
    }
    if (d.kind === 'pan') { this.showCursor(); return; }
    if (d.kind === 'oseg' || (d.kind === 'corner' && d.moved)) { const e = this.edgeById(d.id); if (e) { this.tidyWps(e); this.render(); } }
    if (d.kind === 'end' && d.moved) {
      if (d.err) this.hooks.toast && this.hooks.toast(d.err, true);
      this.hooks.onSelect && this.hooks.onSelect();
    }
    if (d.kind === 'move' && d.moved) {
      // az egyedul mozgatott pin az akcio keretere tapad
      const ms = [...d.moving.values()].map(m => m.n);
      if (ms.length === 1 && PIN_KINDS.has(ms[0].kind) && this.snapPin(ms[0])) this.render();
    }
    this.drawOverlay();
    if (d.moved) { this.hooks.onChange && this.hooks.onChange(); this.hooks.onCommit && this.hooks.onCommit(); }
  }

  onDbl(ev) {
    if (!this.diag || this.tool.type !== 'select') return;
    // az elso kattintas utan az elem ujrarajzolodhat, ezert a dblclick celja helyett a kurzor alatti elem szamit
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const h = this.hit(under && this.svg.contains(under) ? { target: under } : ev);
    if (h && h.wp !== null && h.wp !== undefined) {
      const e = this.edgeById(h.id); e.wps.splice(+h.wp, 1); this.changed(true); return;
    }
    // dupla kattintas (mint a Modelio-ban): az elem / kapcsolat tulajdonsagai; ures vasznon a diagrame
    if (!h) this.clearSelection();
    else if ((h.type === 'node' || h.type === 'edge') && !(this.sel.size === 1 && this.sel.has(h.id))) this.select([h.id], false);
    if (this.hooks.onProps) this.hooks.onProps();
  }

  // jobb kattintas: a kattintott elem kijelolese (ha meg nem az), majd helyi menu
  onContext(ev) {
    ev.preventDefault();
    if (!this.diag || this.drag) return;
    if (this.inline) this.commitInline();
    if (this.tool.type !== 'select' && this.tool.type !== 'hand') { this.pending = null; this.setTool(null); }
    const h = this.hit(ev);
    if (h && (h.type === 'node' || h.type === 'edge')) { if (!this.sel.has(h.id)) this.select([h.id], false); }
    else if (!h) this.clearSelection();
    if (this.hooks.onContext) this.hooks.onContext(ev);
  }

  onWheel(ev) {
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey) {
      const r = this.svg.getBoundingClientRect();
      this.zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, ev.clientX - r.left, ev.clientY - r.top);
    } else {
      this.view.x -= ev.shiftKey ? ev.deltaY : ev.deltaX; this.view.y -= ev.shiftKey ? 0 : ev.deltaY;
      this.applyView();
    }
  }

  // ------------------------------------------------------------ letrehozas
  placeNode(w, sticky) {
    const kind = this.tool.kind;
    const n = makeNode(this.diag, kind, 0, 0);
    layoutNode(n);
    if (this.diag.type === 'sequence' && kind === 'lifeline') { n.x = this.snap(w.x - n.w / 2); n.y = 30; }
    else if (NODE_KINDS[kind].back) { n.x = this.snap(w.x); n.y = this.snap(w.y); }
    else { n.x = this.snap(w.x - n.w / 2); n.y = this.snap(w.y - n.h / 2); }
    this.diag.nodes.push(n);
    if (PIN_KINDS.has(kind)) { this.pinToSide(n, w); this.snapPin(n); }
    if (kind === 'composite') this.hooks.toast && this.hooks.toast('Az alállapotokat a keretbe tedd. Párhuzamos régió (partíció): „+ Új régió” a kijelölt keret fölött, vagy jobb kattintás.');
    if (!sticky) this.setTool(null);
    this.sel = new Set([n.id]);
    this.changed(true);
    this.hooks.onSelect && this.hooks.onSelect();
    if (INLINE_FIELD[kind] && !['system', 'swimlane', 'package', 'interruptRegion', 'naryAssoc', 'entryPoint', 'exitPoint'].includes(kind)) this.startInline(n.id);
  }

  edgeClick(h, w, sticky) {
    if (this.diag.type === 'sequence' && this.tool.kind !== 'noteLink') h = this.lifelineAt(h, w);
    if (!h || h.type !== 'node') { this.pending = null; this.drawOverlay(); return; }
    if (!this.pending) {
      this.pending = { from: h.id, y: this.snap(Math.max(80, w.y)) };
      this.drawOverlay(); this.hooks.toast && this.hooks.toast('Kattints a cél elemre (Esc: mégse).'); return;
    }
    const a = this.byId(this.pending.from), b = this.byId(h.id);
    if (!a || !b) { this.pending = null; this.drawOverlay(); return; }
    // objektumcsomoponthoz vezeto vezerlesi folyam helyett objektumfolyam
    let kind = this.tool.kind;
    if (kind === 'flow') kind = flowKind(kind, a, b);
    const err = canConnect(this.diag.type, kind, a, b);
    if (err) { this.hooks.toast && this.hooks.toast(err, true); this.pending = null; this.drawOverlay(); return; }
    const e = makeEdge(kind, a.id, b.id);
    if (this.diag.type === 'sequence') e.y = Math.max(80, this.pending.y);
    this.diag.edges.push(e);
    if (this.diag.type === 'sequence') completeMessage(this.diag, e);
    this.pending = null;
    if (!sticky) this.setTool(null);
    this.sel = new Set([e.id]);
    this.changed(true);
    this.hooks.onSelect && this.hooks.onSelect();
    if (this.diag.type !== 'class' || kind === 'dependency') this.startInline(e.id);
  }

  // ------------------------------------------------------------ helyben szerkesztes
  inlineRect(id) {
    const n = this.byId(id), e = n ? null : this.edgeById(id);
    if (n) {
      const a = this.screenOf({ x: n.x, y: n.y });
      const rect = { x: a.x, y: a.y, w: Math.max(120, n.w * this.view.s), h: Math.max(30, n.h * this.view.s) };
      if (n.kind === 'class' || n.kind === 'interface' || n.kind === 'enum' || n.kind === 'datatype') rect.h = 34 * this.view.s;
      if (PIN_KINDS.has(n.kind) || n.kind === 'entryPoint' || n.kind === 'exitPoint' || n.kind === 'naryAssoc') { const b = this.screenOf({ x: n.x + n.w / 2, y: n.y + n.h + 2 }); return { x: b.x - 60, y: b.y, w: 120, h: 26 }; }
      if (n.kind === 'usecase' && n.extPoints) rect.h = 34 * this.view.s;
      if (n.kind === 'lifeline' && n.actor) { const b = this.screenOf({ x: n.x, y: n.y + n.h - 22 }); return { x: b.x, y: b.y, w: Math.max(120, n.w * this.view.s), h: 26 }; }
      if (['system', 'swimlane', 'composite', 'package', 'interruptRegion'].includes(n.kind)) rect.h = 30 * this.view.s;
      if (n.kind === 'swimlane' && n.horizontal) rect.w = 160;
      if (n.kind === 'timeEvent') { const b = this.screenOf({ x: n.x - 50, y: n.y + n.h + 2 }); return { x: b.x, y: b.y, w: 140, h: 28 }; }
      if (n.kind === 'fragment') { rect.h = 26; rect.w = 160; }
      if (n.kind === 'decision' || n.kind === 'choice') { rect.w = 140; rect.h = 28; }
      return rect;
    }
    const r = e && this.routes.get(e.id);
    if (!r) return null;
    const lb = e.labels && e.labels.label && r.labels && r.labels.label;
    if (lb) { const c = this.screenOf(lb); return { x: c.x - 80, y: c.y - 14, w: 160, h: 28 }; }
    const mid = r.pts[Math.floor(r.pts.length / 2)];
    const a = this.screenOf(r.pts.length % 2 === 0 ? { x: (r.pts[r.pts.length / 2 - 1].x + mid.x) / 2, y: (r.pts[r.pts.length / 2 - 1].y + mid.y) / 2 } : mid);
    return { x: a.x - 80, y: a.y - 14, w: 160, h: 28 };
  }
  startInline(id) {
    this.cancelInline(false);
    const n = this.byId(id), e = n ? null : this.edgeById(id);
    if (!n && !e) return;
    const field = n ? INLINE_FIELD[n.kind] : e.kind === 'noteLink' ? null : 'label';
    if (!field || !this.inlineRect(id)) return;
    const ml = !!n && (n.kind === 'note' || n.kind === 'constraint');
    const target = n || e;
    const input = document.createElement(ml ? 'textarea' : 'input');
    input.className = 'inline-edit';
    input.value = target[field] || '';
    if (e) input.placeholder = e.kind === 'transition' ? 'esemény [őr] / akció' : e.kind === 'flow' || e.kind === 'objectFlow' ? 'őrfeltétel' : '';
    const place = () => { const rect = this.inlineRect(id); if (rect) Object.assign(input.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' }); };
    place();
    this.host.appendChild(input);
    input.focus(); input.select();
    input.addEventListener('input', () => this.hooks.onTyping && this.hooks.onTyping(true));
    const done = (ok) => { if (!this.inline) return; this.inline = null; if (this.hooks.onTyping) this.hooks.onTyping(false); const v = input.value; input.remove(); if (ok && v !== target[field]) { target[field] = ml ? v : e ? String(flowInput(e, v)).trim() : v.replace(/\s+$/, ''); this.changed(true); } };
    input.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (ev.key === 'Escape') done(false);
      else if (ev.key === 'Enter' && (!ml || ev.ctrlKey)) { ev.preventDefault(); done(true); }
    });
    const born = performance.now();
    input.addEventListener('blur', () => { if (performance.now() - born < 250 && this.inline) { setTimeout(() => { if (this.inline) input.focus(); }, 0); return; } done(true); });
    this.inline = { input, done, place };
  }
  commitInline() { if (this.inline) this.inline.done(true); }
  cancelInline(ok) { if (this.inline) this.inline.done(!!ok); }

  // ------------------------------------------------------------ muveletek
  deleteSelection() {
    if (!this.diag || !this.sel.size) return false;
    const ids = new Set(this.sel);
    // a hivassal egyutt a hozza kotott valasza is torlodik
    for (const e of this.diag.edges) if (ids.has(e.id)) { const r = boundReply(this.diag, e); if (r) ids.add(r.id); }
    // az elemmel a keretere tapadt pinjei is torlodnek (ha nem egy megmarado elemhez is tartoznak), a kapcsolataikkal egyutt
    const gone = this.selectedNodes(), left = this.diag.nodes.filter(n => !ids.has(n.id));
    for (const p of gone.flatMap(n => this.pinsOf(n))) if (!left.some(n => this.pinsOf(n).includes(p))) ids.add(p.id);
    this.drag = null;
    this.diag.nodes = this.diag.nodes.filter(n => !ids.has(n.id));
    const alive = new Set(this.diag.nodes.map(n => n.id));
    this.diag.edges = this.diag.edges.filter(e => !ids.has(e.id) && alive.has(e.from) && alive.has(e.to));
    this.sel = new Set();
    this.changed(true);
    this.hooks.onSelect && this.hooks.onSelect();
    return true;
  }
  copy() {
    const own = new Set(this.selectedNodes().flatMap(n => [n, ...this.pinsOf(n)])), nodes = this.diag.nodes.filter(n => own.has(n));
    if (!nodes.length) return false;
    const ids = new Set(nodes.map(n => n.id));
    const edges = this.diag.edges.filter(e => ids.has(e.from) && ids.has(e.to) && (this.sel.has(e.id) || true));
    this.clip = JSON.stringify({ nodes, edges });
    this.pasteCount = 0;
    return true;
  }
  paste(offset) {
    if (!this.clip || !this.diag) return false;
    const c = JSON.parse(this.clip), pal = PALETTE[this.diag.type];
    // csak az kerul at, ami ebben a diagramtipusban ertelmes
    const all = c.nodes.length + c.edges.length;
    c.nodes = c.nodes.filter(n => pal.nodes.includes(n.kind));
    const kept = new Map(c.nodes.map(n => [n.id, n]));
    c.edges = c.edges.filter(e => kept.has(e.from) && kept.has(e.to) && pal.edges.includes(e.kind) && !canConnect(this.diag.type, e.kind, kept.get(e.from), kept.get(e.to)));
    const lost = all - c.nodes.length - c.edges.length;
    if (!c.nodes.length) { this.hooks.toast && this.hooks.toast('A vágólapon lévő elemek ebbe a diagramtípusba nem illeszthetők be.', true); return false; }
    if (lost) this.hooks.toast && this.hooks.toast(lost + ' elem kimaradt, mert ebben a diagramtípusban nem használható.', true);
    this.pasteCount = (this.pasteCount || 0) + 1;
    const off = offset !== undefined ? offset : 30 * this.pasteCount;
    const map = new Map();
    for (const n of c.nodes) {
      const id = uid(); map.set(n.id, id);
      n.id = id; n.x += off; if (!(this.diag.type === 'sequence' && n.kind === 'lifeline')) n.y += off;
      this.diag.nodes.push(n);
    }
    const newIds = [...map.values()], emap = new Map(c.edges.map(e => [e.id, uid()]));
    for (const e of c.edges) { e.id = emap.get(e.id); if (e.call) { if (emap.has(e.call)) e.call = emap.get(e.call); else delete e.call; } e.from = map.get(e.from); e.to = map.get(e.to); [...(e.wps || []), ...(e.owps || [])].forEach(p => { p.x += off; p.y += off; }); this.diag.edges.push(e); newIds.push(e.id); }
    this.sel = new Set(newIds);
    this.changed(true);
    this.hooks.onSelect && this.hooks.onSelect();
    return true;
  }
  duplicate() { if (this.copy()) { this.pasteCount = 0; return this.paste(30); } return false; }
  nudge(dx, dy) {
    const { moving, wps, ties } = this.movers();
    const msgs = this.diag.type === 'sequence' ? this.selectedEdges().filter(e => e.kind !== 'noteLink') : [];
    if (!moving.size && !msgs.length) return false;
    for (const { n } of moving.values()) { n.x += dx; if (!(this.diag.type === 'sequence' && n.kind === 'lifeline')) n.y += dy; }
    if (moving.size) for (const q of wps) { q.p.x += dx; q.p.y += dy; }
    this.pull(ties);
    for (const r of msgs.map(e => boundReply(this.diag, e))) if (r && !msgs.includes(r)) msgs.push(r);
    for (const e of msgs) e.y = Math.max(70, (e.y || 100) + dy);
    this.changed(false);
    return true;
  }
  align(mode) {
    const ns = this.selectedNodes();
    if (ns.length < 2) return;
    const ties = this.allTies();
    const minX = Math.min(...ns.map(n => n.x)), maxX = Math.max(...ns.map(n => n.x + n.w));
    const minY = Math.min(...ns.map(n => n.y)), maxY = Math.max(...ns.map(n => n.y + n.h));
    for (const n of ns) {
      if (mode === 'left') n.x = minX;
      else if (mode === 'right') n.x = maxX - n.w;
      else if (mode === 'hcenter') n.x = Math.round((minX + maxX) / 2 - n.w / 2);
      else if (mode === 'top') n.y = minY;
      else if (mode === 'bottom') n.y = maxY - n.h;
      else if (mode === 'vcenter') n.y = Math.round((minY + maxY) / 2 - n.h / 2);
    }
    if (mode === 'hspread' || mode === 'vspread') {
      const horiz = mode === 'hspread';
      const sorted = [...ns].sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
      const total = sorted.reduce((s, n) => s + (horiz ? n.w : n.h), 0);
      const span = horiz ? maxX - minX : maxY - minY;
      const gap = (span - total) / (sorted.length - 1);
      let p = horiz ? minX : minY;
      for (const n of sorted) { if (horiz) n.x = Math.round(p); else n.y = Math.round(p); p += (horiz ? n.w : n.h) + gap; }
    }
    this.followPins(); this.pull(ties);
    this.changed(true);
  }
  startPan(on) { this.space = on; this.showCursor(); }
}

function onBorder(n, c) {
  const inX = c.x >= n.x - 2 && c.x <= n.x + n.w + 2, inY = c.y >= n.y - 2 && c.y <= n.y + n.h + 2;
  return (inY && (Math.abs(c.x - n.x) <= 2 || Math.abs(c.x - n.x - n.w) <= 2)) || (inX && (Math.abs(c.y - n.y) <= 2 || Math.abs(c.y - n.y - n.h) <= 2));
}
function distSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
