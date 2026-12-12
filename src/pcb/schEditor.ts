import { csPlural, t } from '../i18n';
import { modal } from '../ui/chrome';
import { fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { PanZoom } from '../views/panzoom';
import { refPrefix } from './footprints';
import { rotatePt, type Pt } from './model';
import { CHIP_PINS, nextRef, onSegment, POWER_NETS, readNets, SCH_GRID, SYMBOLS, symbolPins, type Schematic, type SchNets, type SchSymbol } from './schematic';

/**
 * The PCB Maker's schematic editor, after KiCad's Eeschema: place symbols (A), power symbols (P),
 * draw wires (W) from pin to pin, turn (R or Space, also while moving), delete, undo.
 */

/** KiCad's classic schematic colours. */
const C = {
  bg: '#F5F4EF',
  grid: '#B5B5B5',
  wire: '#009600',
  body: '#840000',
  fill: '#FFFFC2',
  pin: '#840000',
  ref: '#006464',
  value: '#006464',
  power: '#840000',
  pinText: '#008484',
  select: '#2F7DE1',
  unconnected: '#C83434',
};

export interface SchEditorOptions {
  /** Open the parts library; the screen calls startSymbol with the choice. */
  library(): void;
  /** The schematic changed: the board should follow. */
  onChange(sch: Schematic, nets: SchNets): void;
  /** A symbol was selected (or nothing): the board selects its footprint. */
  onSelect(ref: string | null): void;
  toast(text: string): void;
}

type Selection = { kind: 'sym'; ref: string } | { kind: 'power'; id: string } | { kind: 'wire'; id: string } | null;
type Moving = { kind: 'sym'; ref: string } | { kind: 'power'; id: string };

export class SchEditor {
  readonly el: HTMLElement;
  readonly stage: HTMLElement;
  sch: Schematic;
  nets: SchNets;
  private readonly svg: SVGSVGElement;
  private readonly world: SVGGElement;
  private readonly preview: SVGGElement;
  private readonly pz: PanZoom;
  private readonly toolbar: HTMLElement;
  private readonly status: HTMLElement;
  private tool: 'select' | 'wire' = 'select';
  private selection: Selection = null;
  /** A new symbol or power symbol on the cursor, until a tap puts it down. */
  private placing: { what: Moving; before: string } | null = null;
  private drag: { what: Moving; last: Pt; before: string; moved: boolean; id: number; ends: { id: string; end: 'a' | 'b' }[] } | null = null;
  private wiring: { last: Pt; laid: string[] } | null = null;
  private verticalFirst = false;
  private cursor: Pt = { x: 0, y: 0 };
  private cursorKnown = false;
  private readonly undoStack: string[] = [];
  private nextId = 1;

  constructor(
    sch: Schematic,
    private readonly opts: SchEditorOptions,
  ) {
    this.sch = sch;
    this.nets = readNets(sch);
    this.svg = s('svg', { class: 'sch-edit-svg', role: 'img', 'aria-label': t('Schematic editor', 'Editor schématu') });
    this.svg.append(s('defs', {}, s('pattern', { id: 'sch-edit-grid', width: SCH_GRID, height: SCH_GRID, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 0, cy: 0, r: 0.12, fill: C.grid }))));
    this.world = s('g', {});
    this.preview = s('g', { 'pointer-events': 'none' });
    this.svg.append(this.world, this.preview);
    this.svg.addEventListener('pointerdown', this.onDown);
    this.svg.addEventListener('pointermove', this.onMove);
    this.svg.addEventListener('pointerup', this.onUp);
    this.svg.addEventListener('pointercancel', this.onUp);
    this.pz = new PanZoom(this.svg, this.bounds(), {
      canStartPan: () => !this.drag,
      onPinchStart: () => this.cancelDrag(),
      onTap: (_t, e) => this.onTap(e),
      minWidth: 10,
      maxWidth: 600,
    });
    this.toolbar = h('div', { class: 'pcb-tools sch-tools', role: 'toolbar', 'aria-label': t('Schematic tools', 'Nástroje schématu'), 'aria-orientation': 'vertical' });
    this.status = h('div', { class: 'pcb-status sch-status' });
    this.stage = h('div', { class: 'stage pcb-stage sch-edit-stage' }, this.svg, this.zoomControls());
    this.el = h('div', { class: 'pcb-body' }, this.toolbar, h('div', { class: 'pcb-main' }, this.stage, this.status));
    const ids = [...sch.wires, ...sch.power].map((x) => Number(/\d+/.exec(x.id)?.[0] ?? 0));
    this.nextId = Math.max(1, ...ids.map((n) => n + 1));
    this.render();
  }

  // ---------------------------------------------------------------- public

  fit(): void {
    const b = this.bounds();
    this.pz.fit({ ...b, h: b.h * 1.2 }, 0.08);
  }

  /** Hang a new symbol on the cursor; a tap puts it down. */
  startSymbol(fp: string, value: string): void {
    this.stopTools();
    const ref = nextRef(refPrefix(fp), this.sch.symbols.map((x) => x.ref));
    const before = JSON.stringify(this.sch);
    const at = this.cursorKnown ? this.cursor : this.middle();
    this.sch.symbols.push({ ref, fp, value, x: this.snap(at.x), y: this.snap(at.y), rot: 0 });
    this.placing = { what: { kind: 'sym', ref }, before };
    this.selection = { kind: 'sym', ref };
    this.opts.toast(t(`${ref}: move it where it goes and tap. R or Space turns it, Esc puts it back.`, `${ref}: přesuň ji, kam patří, a ťukni. R nebo mezerník ji otočí, Esc ji vrátí.`));
    this.changed();
  }

  /** The board selected a footprint: select its symbol. */
  selectRef(ref: string | null): void {
    if (this.placing || this.drag) return;
    const next: Selection = ref && this.sch.symbols.some((x) => x.ref === ref) ? { kind: 'sym', ref } : null;
    if (JSON.stringify(next) === JSON.stringify(this.selection)) return;
    this.selection = next;
    this.render();
  }

  /** Keyboard shortcuts, KiCad's. Returns whether the key was used. */
  key(e: KeyboardEvent): boolean {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) {
      this.undo();
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (k === 'r' || k === 'R' || k === ' ') this.rotate();
    else if (this.placing && k === 'Escape') this.cancelPlacing();
    else if (k === 'a' || k === 'A') this.opts.library();
    else if (k === 'p' || k === 'P') this.pickPower();
    else if (k === 'w' || k === 'W') this.setTool('wire');
    else if (k === '/') {
      this.verticalFirst = !this.verticalFirst;
      this.renderPreview();
    } else if (k === 'Escape') {
      if (this.wiring) this.endWire();
      else if (this.tool !== 'select') this.setTool('select');
      else this.select(null);
    } else if (k === 'Backspace' && this.wiring) this.backOne();
    else if (k === 'Delete' || k === 'Backspace') this.deleteSelected();
    else return false;
    return true;
  }

  destroy(): void {
    this.svg.removeEventListener('pointerdown', this.onDown);
  }

  // ---------------------------------------------------------------- actions

  private setTool(tool: 'select' | 'wire'): void {
    if (this.placing) this.cancelPlacing();
    this.endWire();
    this.tool = tool;
    if (tool === 'wire') {
      this.selection = null;
      this.opts.toast(t('Wire: tap a pin, tap where the wire turns, finish on another pin or wire. / turns the corner the other way.', 'Vodič: ťukni na pin, ťukni tam, kde vodič zatáčí, a skonči na jiném pinu nebo vodiči. / otočí roh na druhou stranu.'));
    }
    this.render();
  }

  private stopTools(): void {
    if (this.placing) this.cancelPlacing();
    this.endWire();
    this.tool = 'select';
  }

  private middle(): Pt {
    const vb = this.pz.viewBox;
    return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
  }

  private snap(v: number): number {
    return Math.round(Math.round(v / SCH_GRID) * SCH_GRID * 1e4) / 1e4;
  }

  /** P: choose a power net, then place its symbol. */
  private pickPower(): void {
    if (document.querySelector('dialog[open]')) return;
    this.stopTools();
    const row = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Power net', 'Napájecí síť') });
    let net: string = POWER_NETS[0];
    let close: () => void = () => undefined;
    const go = (): void => {
      close();
      this.startPower(net);
    };
    for (const n of POWER_NETS) {
      const b = h('button', { class: 'seg-btn', type: 'button', role: 'radio', 'aria-checked': String(n === net) }, n);
      b.addEventListener('click', () => {
        net = n;
        for (const x of row.children) x.setAttribute('aria-checked', String(x === b));
      });
      b.addEventListener('dblclick', go);
      row.append(b);
    }
    close = modal(
      [h('div', { class: 'modal-kicker' }, t('Power symbol', 'Napájecí značka')), h('h2', {}, t('Which net?', 'Která síť?')), h('p', { class: 'muted small' }, t('Every power symbol of one name is the same net, wired or not: GND here and GND there are joined.', 'Všechny napájecí značky se stejným jménem jsou jedna síť, ať jsou propojené, nebo ne: GND tady a GND tamhle jsou spojené.')), row],
      [
        { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
        { label: t('Place', 'Umístit'), primary: true, onClick: () => this.startPower(net) },
      ],
    );
  }

  private startPower(net: string): void {
    const id = `p${this.nextId++}`;
    const before = JSON.stringify(this.sch);
    const at = this.cursorKnown ? this.cursor : this.middle();
    this.sch.power.push({ id, net, x: this.snap(at.x), y: this.snap(at.y) });
    this.placing = { what: { kind: 'power', id }, before };
    this.selection = { kind: 'power', id };
    this.opts.toast(t(`${net}: tap to put it down on the end of a wire or a pin.`, `${net}: ťuknutím ji polož na konec vodiče nebo na pin.`));
    this.changed();
  }

  private cancelPlacing(): void {
    const p = this.placing;
    if (!p) return;
    this.placing = null;
    this.sch = JSON.parse(p.before) as Schematic;
    this.selection = null;
    this.changed();
  }

  /** R or Space: turn the symbol on the cursor, being dragged, or selected. Wires on its pins follow. */
  private rotate(): void {
    const m = this.placing?.what ?? this.drag?.what ?? (this.selection?.kind === 'sym' ? this.selection : null);
    if (!m || m.kind !== 'sym') return;
    const sym = this.sch.symbols.find((x) => x.ref === m.ref);
    if (!sym) return;
    if (!this.placing && !this.drag) this.snapshot();
    const old = symbolPins(sym);
    sym.rot = (sym.rot + 90) % 360;
    const now = symbolPins(sym);
    this.followPins(old, now);
    this.changed();
  }

  /** Wire ends that sat on pins move to where the pins went. */
  private followPins(old: { id: string; at: Pt }[], now: { id: string; at: Pt }[]): void {
    for (const p of old) {
      const to = now.find((q) => q.id === p.id)!.at;
      for (const w of this.sch.wires) {
        if (same(w.a, p.at)) w.a = { ...to };
        else if (same(w.b, p.at)) w.b = { ...to };
      }
    }
  }

  private deleteSelected(): void {
    const sel = this.selection;
    if (!sel) return;
    this.snapshot();
    if (sel.kind === 'sym') this.sch.symbols = this.sch.symbols.filter((x) => x.ref !== sel.ref);
    else if (sel.kind === 'power') this.sch.power = this.sch.power.filter((x) => x.id !== sel.id);
    else this.sch.wires = this.sch.wires.filter((x) => x.id !== sel.id);
    this.selection = null;
    this.opts.onSelect(null);
    this.changed();
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.placing = null;
    this.wiring = null;
    this.selection = null;
    this.sch = JSON.parse(prev) as Schematic;
    this.changed();
  }

  private snapshot(): void {
    this.undoStack.push(JSON.stringify(this.sch));
    if (this.undoStack.length > 200) this.undoStack.shift();
  }

  private select(sel: Selection): void {
    this.selection = sel;
    this.opts.onSelect(sel?.kind === 'sym' ? sel.ref : null);
    this.render();
  }

  // ---------------------------------------------------------------- wires

  /** Is there something a wire can end on at p (a pin, a power symbol, another wire)? */
  private connectsAt(p: Pt, skip: string[] = []): boolean {
    if (this.sch.symbols.some((x) => symbolPins(x).some((q) => same(q.at, p)))) return true;
    if (this.sch.power.some((x) => same({ x: x.x, y: x.y }, p))) return true;
    return this.sch.wires.some((w) => !skip.includes(w.id) && onSegment(p, w.a, w.b));
  }

  /** The corner points from a to b: straight, or an L (horizontal first unless / was pressed). */
  private elbow(a: Pt, b: Pt): Pt[] {
    if (same(a, b)) return [];
    if (Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6) return [b];
    return [this.verticalFirst ? { x: a.x, y: b.y } : { x: b.x, y: a.y }, b];
  }

  private wireTap(p: Pt): void {
    const at = { x: this.snap(p.x), y: this.snap(p.y) };
    const w = this.wiring;
    if (!w) {
      this.wiring = { last: at, laid: [] };
      this.cursor = at;
      this.render();
      return;
    }
    if (same(at, w.last)) {
      this.endWire();
      return;
    }
    this.snapshot();
    let from = w.last;
    for (const q of this.elbow(from, at)) {
      const id = `w${this.nextId++}`;
      this.sch.wires.push({ id, a: { ...from }, b: { ...q } });
      w.laid.push(id);
      from = q;
    }
    w.last = at;
    if (this.connectsAt(at, w.laid)) this.wiring = null;
    this.changed();
  }

  private backOne(): void {
    const w = this.wiring!;
    const id = w.laid.pop();
    if (!id) {
      this.endWire();
      return;
    }
    const wire = this.sch.wires.find((x) => x.id === id)!;
    this.sch.wires = this.sch.wires.filter((x) => x.id !== id);
    w.last = wire.a;
    this.changed();
  }

  private endWire(): void {
    if (!this.wiring) return;
    this.wiring = null;
    this.render();
  }

  // ---------------------------------------------------------------- pointer

  private readonly onDown = (e: PointerEvent): void => {
    if (this.tool !== 'select' || e.button !== 0 || !e.isPrimary || this.placing) return;
    const p = this.pz.toWorld(e.clientX, e.clientY);
    const what = this.itemAt(p);
    if (!what || what.kind === 'wire') return;
    // Wire ends on the item's pins come along.
    const pins = what.kind === 'sym' ? symbolPins(this.sch.symbols.find((x) => x.ref === what.ref)!).map((q) => q.at) : [this.powerAt(what.id)];
    const ends: { id: string; end: 'a' | 'b' }[] = [];
    for (const w of this.sch.wires) {
      if (pins.some((q) => same(q, w.a))) ends.push({ id: w.id, end: 'a' });
      if (pins.some((q) => same(q, w.b))) ends.push({ id: w.id, end: 'b' });
    }
    this.drag = { what, last: { x: this.snap(p.x), y: this.snap(p.y) }, before: JSON.stringify(this.sch), moved: false, id: e.pointerId, ends };
    this.svg.setPointerCapture(e.pointerId);
  };

  private powerAt(id: string): Pt {
    const pw = this.sch.power.find((x) => x.id === id)!;
    return { x: pw.x, y: pw.y };
  }

  private readonly onMove = (e: PointerEvent): void => {
    const p = this.pz.toWorld(e.clientX, e.clientY);
    this.cursorKnown = true;
    const at = { x: this.snap(p.x), y: this.snap(p.y) };
    if (this.placing) {
      this.moveItem(this.placing.what, at, null);
      this.cursor = at;
      this.renderStatus();
      return;
    }
    const d = this.drag;
    if (d && e.pointerId === d.id) {
      const dx = at.x - d.last.x;
      const dy = at.y - d.last.y;
      if (dx || dy) {
        const it = this.item(d.what);
        this.moveItem(d.what, { x: it.x + dx, y: it.y + dy }, d.ends);
        d.last = at;
        d.moved = true;
        this.selection = d.what;
      }
      return;
    }
    this.cursor = at;
    if (this.tool === 'wire') this.renderPreview();
    this.renderStatus();
  };

  private item(m: Moving): { x: number; y: number } {
    return m.kind === 'sym' ? this.sch.symbols.find((x) => x.ref === m.ref)! : this.sch.power.find((x) => x.id === m.id)!;
  }

  /** Move a symbol or power symbol to `to`; the listed wire ends move with it. */
  private moveItem(m: Moving, to: Pt, ends: { id: string; end: 'a' | 'b' }[] | null): void {
    const it = this.item(m);
    const dx = to.x - it.x;
    const dy = to.y - it.y;
    if (!dx && !dy) return;
    it.x = to.x;
    it.y = to.y;
    for (const e of ends ?? []) {
      const w = this.sch.wires.find((x) => x.id === e.id);
      if (!w) continue;
      w[e.end] = { x: Math.round((w[e.end].x + dx) * 1e4) / 1e4, y: Math.round((w[e.end].y + dy) * 1e4) / 1e4 };
    }
    this.changed();
  }

  private readonly onUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (d.moved) {
      this.undoStack.push(d.before);
      this.changed();
    }
  };

  private cancelDrag(): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (d.moved) {
      this.sch = JSON.parse(d.before) as Schematic;
      this.changed();
    }
  }

  private onTap(e: PointerEvent): void {
    const p = this.pz.toWorld(e.clientX, e.clientY);
    if (this.placing) {
      this.moveItem(this.placing.what, { x: this.snap(p.x), y: this.snap(p.y) }, null);
      this.undoStack.push(this.placing.before);
      const what = this.placing.what;
      this.placing = null;
      this.select(what);
      this.changed();
      return;
    }
    if (this.tool === 'wire') {
      this.wireTap(p);
      return;
    }
    this.select(this.itemAt(p));
  }

  /** What is under p: a symbol's body or pins, a power symbol, a wire. */
  private itemAt(p: Pt): Selection {
    const reach = this.reach();
    for (const x of [...this.sch.power].reverse()) if (Math.abs(p.x - x.x) < 1.6 && p.y > x.y - 3.4 && p.y < x.y + 3.4) return { kind: 'power', id: x.id };
    for (const x of [...this.sch.symbols].reverse()) {
      const b = symbolBox(x);
      if (p.x >= b.x0 - 0.3 && p.x <= b.x1 + 0.3 && p.y >= b.y0 - 0.3 && p.y <= b.y1 + 0.3) return { kind: 'sym', ref: x.ref };
    }
    const w = this.sch.wires.find((x) => distSeg(p, x.a, x.b) <= reach);
    return w ? { kind: 'wire', id: w.id } : null;
  }

  private reach(): number {
    const ctm = this.svg.getScreenCTM();
    return Math.max(0.4, ctm && ctm.a ? 6 / ctm.a : 0.6);
  }

  // ---------------------------------------------------------------- drawing

  private changed(): void {
    this.nets = readNets(this.sch);
    this.render();
    this.opts.onChange(this.sch, this.nets);
  }

  private bounds(): { x: number; y: number; w: number; h: number } {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const x of this.sch.symbols) {
      const b = symbolBox(x);
      xs.push(b.x0, b.x1);
      ys.push(b.y0, b.y1);
    }
    for (const w of this.sch.wires) xs.push(w.a.x, w.b.x), ys.push(w.a.y, w.b.y);
    for (const p of this.sch.power) xs.push(p.x), ys.push(p.y);
    if (!xs.length) return { x: 0, y: 0, w: 80, h: 50 };
    const x0 = Math.min(...xs) - 10;
    const y0 = Math.min(...ys) - 10;
    return { x: x0, y: y0, w: Math.max(60, Math.max(...xs) + 10 - x0), h: Math.max(40, Math.max(...ys) + 10 - y0) };
  }

  render(): void {
    const g = this.world;
    g.replaceChildren(s('rect', { x: -2000, y: -2000, width: 4000, height: 4000, fill: C.bg }), s('rect', { x: -2000, y: -2000, width: 4000, height: 4000, fill: 'url(#sch-edit-grid)' }));
    const sel = this.selection;
    for (const w of this.sch.wires) {
      const picked = sel?.kind === 'wire' && sel.id === w.id;
      if (picked) g.append(s('line', { x1: w.a.x, y1: w.a.y, x2: w.b.x, y2: w.b.y, stroke: C.select, 'stroke-width': 0.6, 'stroke-linecap': 'round', opacity: 0.5 }));
      g.append(s('line', { x1: w.a.x, y1: w.a.y, x2: w.b.x, y2: w.b.y, stroke: C.wire, 'stroke-width': 0.25, 'stroke-linecap': 'round' }));
    }
    for (const j of this.nets.junctions) g.append(s('circle', { cx: j.x, cy: j.y, r: 0.5, fill: C.wire }));
    for (const x of this.sch.symbols) g.append(this.symbolEl(x, sel?.kind === 'sym' && sel.ref === x.ref));
    for (const p of this.sch.power) g.append(powerEl(p.net, p.x, p.y, sel?.kind === 'power' && sel.id === p.id));
    // Pins that join nothing: a small square, as KiCad's ERC would flag.
    const loose = new Set(this.nets.unconnected);
    for (const x of this.sch.symbols) for (const q of symbolPins(x)) if (loose.has(q.id)) g.append(s('rect', { x: q.at.x - 0.4, y: q.at.y - 0.4, width: 0.8, height: 0.8, fill: 'none', stroke: C.unconnected, 'stroke-width': 0.12 }));
    this.renderPreview();
    this.renderTools();
    this.renderStatus();
  }

  private symbolEl(x: SchSymbol, picked: boolean): SVGGElement {
    const def = SYMBOLS[x.fp];
    const g = s('g', {});
    const body = s('g', { transform: `translate(${x.x} ${x.y}) rotate(${x.rot})`, stroke: C.body, 'stroke-width': 0.254, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    for (const it of def.gfx) {
      if (it.k === 'line') body.append(s('polyline', { points: it.pts.map((p) => p.join(',')).join(' ') }));
      else if (it.k === 'rect') body.append(s('rect', { x: it.x, y: it.y, width: it.w, height: it.h, fill: C.fill }));
      else if (it.k === 'circle') body.append(s('circle', { cx: it.x, cy: it.y, r: it.r }));
      else if (it.k === 'poly') body.append(s('polygon', { points: it.pts.map((p) => p.join(',')).join(' '), fill: it.fill ? C.body : C.fill }));
    }
    if (picked) {
      const b = symbolBox(x);
      g.append(s('rect', { x: b.x0 - 0.6, y: b.y0 - 0.6, width: b.x1 - b.x0 + 1.2, height: b.y1 - b.y0 + 1.2, fill: 'rgba(47,125,225,0.10)', stroke: C.select, 'stroke-width': 0.18, 'stroke-dasharray': '0.8 0.5' }));
    }
    g.append(body);
    // Texts stay upright: only their places turn with the symbol.
    const text = (at: [number, number], t: string, size: number, fill: string, weight = 400): SVGTextElement => {
      const o = rotatePt({ x: at[0], y: at[1] }, x.rot);
      return s('text', { x: x.x + o.x, y: x.y + o.y + size * 0.35, 'font-size': size, fill, 'text-anchor': 'middle', class: 'sch-edit-text', 'font-weight': weight }, t);
    };
    for (const it of def.gfx) if (it.k === 'text') g.append(text([it.x, it.y], it.t, it.size, C.body));
    g.append(text(def.refAt, x.ref, 1.5, C.ref, 600), text(def.valueAt, x.value, 1.3, C.value));
    // Pin numbers (and a chip's pin names inside its box).
    const names = CHIP_PINS[x.value];
    if (x.fp === 'DIP8') {
      for (const p of def.pins) {
        const inside = p.x < 0 ? p.x + 2.2 + SCH_GRID : p.x - 2.2 - SCH_GRID;
        g.append(text([p.x + (p.x < 0 ? 1.4 : -1.4), p.y - 0.5], p.num, 1, C.pinText));
        if (names) g.append(text([inside, p.y], names[p.num], 1.05, C.body));
      }
    }
    return g;
  }

  private renderPreview(): void {
    this.preview.replaceChildren();
    if (this.tool !== 'wire') return;
    const c = this.cursor;
    this.preview.append(s('path', { d: `M${c.x - 1} ${c.y} H${c.x + 1} M${c.x} ${c.y - 1} V${c.y + 1}`, stroke: '#333', 'stroke-width': 0.1 }));
    const w = this.wiring;
    if (!w) return;
    let from = w.last;
    for (const q of this.elbow(from, c)) {
      this.preview.append(s('line', { x1: from.x, y1: from.y, x2: q.x, y2: q.y, stroke: C.wire, 'stroke-width': 0.25, opacity: 0.6, 'stroke-dasharray': '0.6 0.4' }));
      from = q;
    }
  }

  private renderStatus(): void {
    const n = Object.keys(this.nets.netlist).filter((k) => !k.startsWith('unconnected')).length;
    const parts = [`X ${this.cursor.x.toFixed(2)}  Y ${this.cursor.y.toFixed(2)} mm`, t(`grid ${SCH_GRID}`, `mřížka ${SCH_GRID}`), t(`${this.sch.symbols.length} symbols`, `${this.sch.symbols.length} ${csPlural(this.sch.symbols.length, 'značka', 'značky', 'značek')}`), t(`${n} nets`, `${n} ${csPlural(n, 'síť', 'sítě', 'sítí')}`), t(`unconnected pins ${this.nets.unconnected.length}`, `nezapojené piny ${this.nets.unconnected.length}`)];
    if (this.nets.clashes.length) parts.push(t(`shorted power: ${this.nets.clashes[0].join(' + ')}`, `zkratované napájení: ${this.nets.clashes[0].join(' + ')}`));
    this.status.replaceChildren(...parts.map((t, i) => h('span', { class: (i === 4 && this.nets.unconnected.length) || i === 5 ? 'bad' : '' }, t)));
  }

  private renderTools(): void {
    const sel = this.selection;
    const items = [
      this.btn(ICONS.part, t('Add a symbol from the library (A)', 'Přidat značku z knihovny (A)'), t('Symbol', 'Značka'), this.placing?.what.kind === 'sym', () => this.opts.library(), 'sch-ico-sym'),
      this.btn(ICONS.powerSym, t('Add a power symbol: GND, +5V, +9V, +12V (P)', 'Přidat napájecí značku: GND, +5V, +9V, +12V (P)'), t('Power', 'Napájení'), this.placing?.what.kind === 'power', () => this.pickPower(), 'sch-ico-power'),
      this.btn(ICONS.pointer, t('Select and move (Esc)', 'Vybrat a přesunout (Esc)'), t('Select', 'Výběr'), this.tool === 'select' && !this.placing, () => this.setTool('select'), 'sch-ico-select'),
      this.btn(ICONS.wire, t('Draw wires (W)', 'Kreslit vodiče (W)'), t('Wire', 'Vodič'), this.tool === 'wire', () => this.setTool(this.tool === 'wire' ? 'select' : 'wire'), 'sch-ico-wire'),
    ];
    if (this.wiring) items.push(this.btn(ICONS.back, t('Take back the last piece (Backspace)', 'Vrátit poslední úsek (Backspace)'), t('Back', 'Zpět'), false, () => this.backOne(), 'sch-ico-back'), this.btn(ICONS.check, t('Stop the wire here (Esc)', 'Ukončit vodič tady (Esc)'), t('Done', 'Hotovo'), false, () => this.endWire(), 'sch-ico-done'));
    if (sel?.kind === 'sym' || this.placing?.what.kind === 'sym') items.push(this.btn(ICONS.rotate, t('Turn 90° (R or Space)', 'Otočit o 90° (R nebo mezerník)'), t('Rotate', 'Otočit'), false, () => this.rotate(), 'sch-ico-rotate'));
    if (sel && !this.placing) items.push(this.btn(ICONS.trash, t('Delete the selection (Delete)', 'Smazat výběr (Delete)'), t('Delete', 'Smazat'), false, () => this.deleteSelected(), 'sch-ico-delete'));
    items.push(this.btn(ICONS.undo, t('Undo (Ctrl+Z)', 'Vrátit (Ctrl+Z)'), t('Undo', 'Vrátit'), false, () => this.undo(), 'sch-ico-undo', this.undoStack.length === 0));
    this.toolbar.replaceChildren(...items);
  }

  private btn(icon: string, title: string, text: string, on: boolean, run: () => void, cls: string, disabled = false): HTMLButtonElement {
    const b = h('button', { class: `pcb-tool ${cls}`, type: 'button', title, 'aria-pressed': on ? 'true' : null }, fragment(icon), h('span', {}, text));
    b.disabled = disabled;
    b.addEventListener('click', run);
    return b;
  }

  private zoomControls(): HTMLElement {
    const btn = (text: string, label: string, run: () => void): HTMLButtonElement => {
      const b = h('button', { class: 'zoom-btn', type: 'button', 'aria-label': label, title: label }, text);
      b.addEventListener('click', run);
      return b;
    };
    return h('div', { class: 'zoom-controls' }, btn('+', t('Zoom in', 'Přiblížit'), () => this.pz.zoomBy(1.3)), btn('−', t('Zoom out', 'Oddálit'), () => this.pz.zoomBy(1 / 1.3)), btn('⤢', t('Fit to view', 'Přizpůsobit zobrazení'), () => this.fit()));
  }
}

// ------------------------------------------------------------------ helpers

const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;

function distSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** A symbol's outline on the sheet (its drawing and pins), for hit tests and the selection box. */
export function symbolBox(x: SchSymbol): { x0: number; y0: number; x1: number; y1: number } {
  const def = SYMBOLS[x.fp];
  const pts: Pt[] = def.pins.map((p) => ({ x: p.x, y: p.y }));
  for (const it of def.gfx) {
    if (it.k === 'rect') pts.push({ x: it.x, y: it.y }, { x: it.x + it.w, y: it.y + it.h });
    else if (it.k === 'line' || it.k === 'poly') pts.push(...it.pts.map(([px, py]) => ({ x: px, y: py })));
    else if (it.k === 'circle') pts.push({ x: it.x - it.r, y: it.y - it.r }, { x: it.x + it.r, y: it.y + it.r });
  }
  const turned = pts.map((p) => rotatePt(p, x.rot));
  return {
    x0: x.x + Math.min(...turned.map((p) => p.x)),
    y0: x.y + Math.min(...turned.map((p) => p.y)),
    x1: x.x + Math.max(...turned.map((p) => p.x)),
    y1: x.y + Math.max(...turned.map((p) => p.y)),
  };
}

/** A power symbol: GND's triangle below its pin, a bar and the name above it for the others. */
function powerEl(net: string, x: number, y: number, picked: boolean): SVGGElement {
  const g = s('g', { stroke: C.power, 'stroke-width': 0.254, fill: 'none', 'stroke-linecap': 'round' });
  if (picked) g.append(s('rect', { x: x - 2, y: y - (net === 'GND' ? 0.6 : 4), width: 4, height: 4.6, fill: 'rgba(47,125,225,0.10)', stroke: C.select, 'stroke-width': 0.18, 'stroke-dasharray': '0.8 0.5' }));
  if (net === 'GND') {
    g.append(s('line', { x1: x, y1: y, x2: x, y2: y + 1.27 }), s('polygon', { points: `${x - 1.27},${y + 1.27} ${x + 1.27},${y + 1.27} ${x},${y + 2.54}` }));
    g.append(s('text', { x, y: y + 4, 'font-size': 1.3, fill: C.power, stroke: 'none', 'text-anchor': 'middle', class: 'sch-edit-text' }, net));
  } else {
    g.append(s('line', { x1: x, y1: y, x2: x, y2: y - 1.27 }), s('polyline', { points: `${x - 0.76},${y - 0.5} ${x},${y - 1.27} ${x + 0.76},${y - 0.5}` }), s('line', { x1: x - 1.27, y1: y - 1.27, x2: x + 1.27, y2: y - 1.27 }));
    g.append(s('text', { x, y: y - 2, 'font-size': 1.3, fill: C.power, stroke: 'none', 'text-anchor': 'middle', class: 'sch-edit-text' }, net));
  }
  return g;
}
