import { fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { PanZoom } from '../views/panzoom';
import {
  allPads,
  copperAt,
  courtyard,
  drc,
  fpDef,
  LAYER_NAMES,
  netOfPad,
  netsOfItem,
  posture,
  RULES,
  snap,
  type Board,
  type DrcReport,
  type Footprint,
  type Layer,
  type Netlist,
  type Pt,
} from './model';
import type { PcbTools } from './pcbChallenges';

/**
 * A small board editor in the spirit of KiCad's: dark canvas, red top copper, blue bottom copper,
 * gold through-hole pads, white ratsnest, magenta courtyards. Millimetres throughout.
 */

/** KiCad's default colour theme. */
const C = {
  bg: '#001023',
  grid: '#4f5a73',
  edge: '#D0D2CD',
  F: '#C83434',
  B: '#4D7FC4',
  tht: '#E3B72E',
  via: '#ECECEC',
  hole: '#0b1322',
  silk: '#F2EDA1',
  court: '#FF26E2',
  rats: '#FFFFFF',
  drc: '#FF3030',
  select: '#FFFFFF',
};

export interface PcbViewOptions {
  tools: PcbTools;
  netlist: Netlist;
  /** The board changed (a track, a via, a part moved): goals and hints should look again. */
  onChange(): void;
  toast(text: string): void;
}

type Selection = { kind: 'fp'; ref: string } | { kind: 'track'; id: string } | { kind: 'via'; id: string } | null;

/** A track being routed: where it is now, on which layer, and what it has laid so far (for Backspace). */
interface Routing {
  layer: Layer;
  last: Pt;
  net: string | null;
  laid: { kind: 'track' | 'via'; id: string; prevLast: Pt; prevLayer: Layer }[];
}

export class PcbView {
  readonly el: HTMLElement;
  /** The canvas; the screen puts its hint and toast on it. */
  readonly stage: HTMLElement;
  board: Board;
  report: DrcReport;
  private readonly svg: SVGSVGElement;
  private readonly world: SVGGElement;
  private readonly preview: SVGGElement;
  private readonly pz: PanZoom;
  private readonly status: HTMLElement;
  private readonly toolbar: HTMLElement;
  private tool: 'select' | 'route' = 'select';
  private layer: Layer = 'F';
  private selection: Selection = null;
  private routing: Routing | null = null;
  private diagonalFirst = false;
  private cursor: Pt = { x: 0, y: 0 };
  private drag: { ref: string; dx: number; dy: number; before: string; moved: boolean; id: number } | null = null;
  private readonly undoStack: string[] = [];
  private nextId = 1;

  constructor(
    board: Board,
    private readonly opts: PcbViewOptions,
  ) {
    this.board = board;
    this.report = drc(board, opts.netlist);
    this.svg = s('svg', { class: 'pcb-svg', role: 'img', 'aria-label': 'Printed circuit board editor' });
    this.svg.append(
      s(
        'defs',
        {},
        s('pattern', { id: 'pcb-grid', width: RULES.grid, height: RULES.grid, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 0, cy: 0, r: 0.07, fill: C.grid })),
      ),
    );
    this.world = s('g', {});
    this.preview = s('g', { class: 'pcb-preview', 'pointer-events': 'none' });
    this.svg.append(this.world, this.preview);
    // Our own pointerdown runs before PanZoom's: a press on a movable part starts dragging it instead of panning.
    this.svg.addEventListener('pointerdown', this.onDown);
    this.svg.addEventListener('pointermove', this.onMove);
    this.svg.addEventListener('pointerup', this.onUp);
    this.svg.addEventListener('pointercancel', this.onUp);
    this.pz = new PanZoom(this.svg, this.bounds(), {
      canStartPan: () => !this.drag,
      onPinchStart: () => this.cancelDrag(),
      onTap: (_t, e) => this.onTap(e),
      minWidth: 4,
      maxWidth: 200,
    });
    this.toolbar = h('div', { class: 'pcb-tools', role: 'toolbar', 'aria-label': 'Board tools', 'aria-orientation': 'vertical' });
    this.status = h('div', { class: 'pcb-status' });
    this.stage = h('div', { class: 'stage pcb-stage' }, this.svg, this.zoomControls());
    this.el = h('div', { class: 'pcb-body' }, this.toolbar, h('div', { class: 'pcb-main' }, this.stage, this.status));
    this.render();
  }

  // ---------------------------------------------------------------- public

  fit(): void {
    // Leave room at the bottom for the hint that sits over the canvas.
    const b = this.bounds();
    this.pz.fit({ ...b, h: b.h * 1.22 }, 0.06);
  }

  zoom(f: number): void {
    this.pz.zoomBy(f);
  }

  /** Replace the whole board (restart), forgetting the undo history. */
  setBoard(b: Board): void {
    this.board = b;
    this.undoStack.length = 0;
    this.routing = null;
    this.selection = null;
    this.changed();
  }

  /** Keyboard shortcuts, KiCad's where it has them. Returns whether the key was used. */
  key(e: KeyboardEvent): boolean {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) {
      this.undo();
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (k === 'x' || k === 'X') this.setTool('route');
    else if (k === 'v' || k === 'V') this.placeVia();
    else if (k === 'r' || k === 'R') this.rotateSelected();
    else if (k === '/') {
      this.diagonalFirst = !this.diagonalFirst;
      this.renderPreview();
    } else if (k === 'PageUp' || k === 'PageDown' || k === 'l' || k === 'L') this.switchLayer();
    else if (k === 'Escape') {
      if (this.routing) this.endRoute();
      else if (this.tool === 'route') this.setTool('select');
      else this.select(null);
    } else if (k === 'Backspace' && this.routing) this.backOne();
    else if (k === 'Delete' || k === 'Backspace') this.deleteSelected();
    else return false;
    return true;
  }

  destroy(): void {
    this.svg.removeEventListener('pointerdown', this.onDown);
  }

  // ---------------------------------------------------------------- actions

  private setTool(t: 'select' | 'route'): void {
    if (t === this.tool) return;
    this.endRoute();
    this.tool = t;
    if (t === 'route') this.selection = null;
    this.render();
  }

  private switchLayer(): void {
    if (!this.opts.tools.layers.includes(this.other(this.layer))) {
      this.opts.toast('Only the top copper (F.Cu) so far: the bottom layer opens later.');
      return;
    }
    if (this.routing) {
      // KiCad drops a via when the layer changes mid-route.
      this.placeVia();
      return;
    }
    this.layer = this.other(this.layer);
    this.render();
  }

  private other(l: Layer): Layer {
    return l === 'F' ? 'B' : 'F';
  }

  /** While routing: lay the track to the cursor, put a via there and carry on on the other layer. */
  private placeVia(): void {
    if (!this.opts.tools.vias) {
      this.opts.toast('Vias come later, with the bottom layer.');
      return;
    }
    const r = this.routing;
    if (!r) {
      this.opts.toast('A via goes in while routing: start a track (X), then press V where it should drop through.');
      return;
    }
    this.snapshot();
    if (dist(this.cursor, r.last) > 1e-6) this.layTo(this.cursor);
    const id = `v${this.nextId++}`;
    this.board.vias.push({ id, at: { ...r.last }, size: RULES.viaSize, drill: RULES.viaDrill });
    r.laid.push({ kind: 'via', id, prevLast: { ...r.last }, prevLayer: r.layer });
    r.layer = this.other(r.layer);
    this.layer = r.layer;
    this.changed();
  }

  private rotateSelected(): void {
    const f = this.selectedFp();
    if (!f) return;
    if (!this.opts.tools.move) {
      this.opts.toast('The parts are placed for you in this one.');
      return;
    }
    this.snapshot();
    f.rot = (f.rot + 90) % 360;
    this.changed();
  }

  private deleteSelected(): void {
    const sel = this.selection;
    if (!sel) return;
    if (sel.kind === 'fp') {
      this.opts.toast('Parts come from the schematic and stay: move them instead.');
      return;
    }
    this.snapshot();
    if (sel.kind === 'track') this.board.tracks = this.board.tracks.filter((t) => t.id !== sel.id);
    else this.board.vias = this.board.vias.filter((v) => v.id !== sel.id);
    this.selection = null;
    this.changed();
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.routing = null;
    this.selection = null;
    this.board = JSON.parse(prev) as Board;
    this.changed();
  }

  private snapshot(): void {
    this.undoStack.push(JSON.stringify(this.board));
    if (this.undoStack.length > 200) this.undoStack.shift();
  }

  private select(sel: Selection): void {
    this.selection = sel;
    this.render();
  }

  private selectedFp(): Footprint | undefined {
    const sel = this.selection;
    return sel?.kind === 'fp' ? this.board.footprints.find((f) => f.ref === sel.ref) : undefined;
  }

  // ---------------------------------------------------------------- routing

  /** Where a tap at p lands: on copper of the layer (its middle), else on the grid. */
  private target(p: Pt, layer: Layer): { at: Pt; copper: ReturnType<typeof copperAt> } {
    const copper = copperAt(this.board, p, layer, this.reach());
    return { at: copper ? { ...copper.at } : { x: snap(p.x), y: snap(p.y) }, copper };
  }

  /** How near (mm) a tap must be to count as on a pad: a few screen pixels, at least a little. */
  private reach(): number {
    const ctm = this.svg.getScreenCTM();
    return Math.max(0.3, ctm && ctm.a ? 8 / ctm.a : 0.5);
  }

  private routeTap(p: Pt): void {
    const r = this.routing;
    if (!r) {
      const t = this.target(p, this.layer);
      if (!t.copper) {
        this.opts.toast(`Start a track on a pad or on the end of a track (${LAYER_NAMES[this.layer]}).`);
        return;
      }
      if (t.copper.kind === 'pad' && !allPads(this.board).find((q) => q.id === t.copper!.id)?.layers.includes(this.layer)) return;
      this.routing = { layer: this.layer, last: t.at, net: this.netAt(t.copper), laid: [] };
      this.cursor = t.at;
      this.render();
      return;
    }
    const t = this.target(p, r.layer);
    // A second tap on the same spot ends the track there.
    if (dist(t.at, r.last) < 1e-6) {
      this.endRoute();
      return;
    }
    this.snapshot();
    this.layTo(t.at);
    const finished = t.copper && r.laid.length > 0;
    if (finished) this.routing = null;
    this.changed();
  }

  /** Lay the two-segment posture from the route's end to `to`. */
  private layTo(to: Pt): void {
    const r = this.routing!;
    let from = r.last;
    for (const pt of posture(from, to, this.diagonalFirst)) {
      const id = `t${this.nextId++}`;
      this.board.tracks.push({ id, layer: r.layer, a: { ...from }, b: { ...pt }, width: RULES.trackWidth });
      r.laid.push({ kind: 'track', id, prevLast: { ...from }, prevLayer: r.layer });
      from = pt;
    }
    r.last = { ...from };
  }

  /** Backspace while routing: take back the last piece (a segment or a via). */
  private backOne(): void {
    const r = this.routing!;
    const piece = r.laid.pop();
    if (!piece) {
      this.endRoute();
      return;
    }
    if (piece.kind === 'track') this.board.tracks = this.board.tracks.filter((t) => t.id !== piece.id);
    else this.board.vias = this.board.vias.filter((v) => v.id !== piece.id);
    r.last = piece.prevLast;
    r.layer = piece.prevLayer;
    this.layer = r.layer;
    this.changed();
  }

  private endRoute(): void {
    if (!this.routing) return;
    this.routing = null;
    this.render();
  }

  private netAt(c: NonNullable<ReturnType<typeof copperAt>>): string | null {
    if (c.kind === 'pad') return netOfPad(this.opts.netlist, c.id) ?? null;
    return netsOfItem(this.report, c.kind, c.id)[0] ?? null;
  }

  // ---------------------------------------------------------------- pointer

  private world_(e: PointerEvent | MouseEvent): Pt {
    return this.pz.toWorld(e.clientX, e.clientY);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (this.tool !== 'select' || e.button !== 0 || !e.isPrimary) return;
    const p = this.world_(e);
    const f = this.fpAt(p);
    if (!f || !this.opts.tools.move || this.trackAt(p) || this.viaAt(p)) return;
    this.drag = { ref: f.ref, dx: f.x - p.x, dy: f.y - p.y, before: JSON.stringify(this.board), moved: false, id: e.pointerId };
    this.svg.setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent): void => {
    const p = this.world_(e);
    const d = this.drag;
    if (d && e.pointerId === d.id) {
      const f = this.board.footprints.find((q) => q.ref === d.ref)!;
      const x = snap(p.x + d.dx);
      const y = snap(p.y + d.dy);
      if (x !== f.x || y !== f.y) {
        f.x = x;
        f.y = y;
        d.moved = true;
        this.selection = { kind: 'fp', ref: f.ref };
        this.changed();
      }
      return;
    }
    if (this.tool === 'route') {
      this.cursor = this.target(p, this.routing?.layer ?? this.layer).at;
      this.renderPreview();
    } else this.cursor = { x: snap(p.x), y: snap(p.y) };
    this.renderStatus();
  };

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
      this.board = JSON.parse(d.before) as Board;
      this.changed();
    }
  }

  private onTap(e: PointerEvent): void {
    const p = this.world_(e);
    if (this.tool === 'route') {
      this.routeTap(p);
      return;
    }
    const via = this.viaAt(p);
    const track = this.trackAt(p);
    const f = this.fpAt(p);
    this.select(via ? { kind: 'via', id: via } : track ? { kind: 'track', id: track } : f ? { kind: 'fp', ref: f.ref } : null);
  }

  private viaAt(p: Pt): string | undefined {
    return this.board.vias.find((v) => dist(v.at, p) <= v.size / 2 + this.reach() / 3)?.id;
  }

  /** The track under p, the active layer's first. */
  private trackAt(p: Pt): string | undefined {
    const near = (layer: Layer) => this.board.tracks.find((t) => t.layer === layer && pointSeg(p, t.a, t.b) <= Math.max(t.width / 2, this.reach() / 2))?.id;
    return near(this.layer) ?? near(this.other(this.layer));
  }

  private fpAt(p: Pt): Footprint | undefined {
    return [...this.board.footprints].reverse().find((f) => {
      const c = courtyard(f);
      return Math.abs(p.x - c.c.x) <= c.hw && Math.abs(p.y - c.c.y) <= c.hh;
    });
  }

  // ---------------------------------------------------------------- drawing

  private changed(): void {
    this.report = drc(this.board, this.opts.netlist);
    this.render();
    this.opts.onChange();
  }

  /** Board and every part, wherever they wait. */
  private bounds(): { x: number; y: number; w: number; h: number } {
    let x0 = 0;
    let y0 = 0;
    let x1 = this.board.w;
    let y1 = this.board.h;
    for (const f of this.board.footprints) {
      const c = courtyard(f);
      x0 = Math.min(x0, c.c.x - c.hw);
      y0 = Math.min(y0, c.c.y - c.hh);
      x1 = Math.max(x1, c.c.x + c.hw);
      y1 = Math.max(y1, c.c.y + c.hh);
    }
    return { x: x0 - 2, y: y0 - 2, w: x1 - x0 + 4, h: y1 - y0 + 4 };
  }

  render(): void {
    const { board } = this;
    const g = this.world;
    const active = this.routing?.layer ?? this.layer;
    const inactive = this.other(active);
    const selNet = this.selectionNet();
    g.replaceChildren(
      s('rect', { x: -500, y: -500, width: 1000, height: 1000, fill: C.bg }),
      s('rect', { x: -500, y: -500, width: 1000, height: 1000, fill: 'url(#pcb-grid)' }),
      s('rect', { class: 'pcb-edge', x: 0, y: 0, width: board.w, height: board.h, fill: 'rgba(255,255,255,0.025)', stroke: C.edge, 'stroke-width': 0.1 }),
    );
    // The inactive layer underneath, dimmed; then the active one on top, as KiCad does.
    g.append(this.copperLayer(inactive, true, selNet), this.copperLayer(active, false, selNet));
    g.append(this.padsLayer(active, selNet), this.viasLayer(), this.silkLayer(), this.ratsLayer(), this.drcLayer());
    this.renderPreview();
    this.renderTools();
    this.renderStatus();
  }

  /** Net of whatever is selected (or being routed): its copper is drawn brighter. */
  private selectionNet(): string | null {
    if (this.routing) return this.routing.net;
    const sel = this.selection;
    if (sel?.kind === 'track' || sel?.kind === 'via') return netsOfItem(this.report, sel.kind, sel.id)[0] ?? null;
    return null;
  }

  private copperLayer(layer: Layer, dim: boolean, selNet: string | null): SVGGElement {
    const g = s('g', { class: `pcb-cu pcb-${layer}`, opacity: dim ? 0.45 : 1 });
    const sel = this.selection;
    for (const t of this.board.tracks) {
      if (t.layer !== layer) continue;
      const picked = sel?.kind === 'track' && sel.id === t.id;
      const lit = !picked && selNet !== null && netsOfItem(this.report, 'track', t.id).includes(selNet);
      if (picked) g.append(s('line', { x1: t.a.x, y1: t.a.y, x2: t.b.x, y2: t.b.y, stroke: C.select, 'stroke-width': t.width + 0.16, 'stroke-linecap': 'round' }));
      g.append(
        s('line', {
          x1: t.a.x,
          y1: t.a.y,
          x2: t.b.x,
          y2: t.b.y,
          stroke: lit ? lighten(C[layer]) : C[layer],
          'stroke-width': t.width,
          'stroke-linecap': 'round',
        }),
      );
    }
    // SMD pads are copper of the top layer.
    if (layer === 'F') {
      for (const p of allPads(this.board)) {
        if (p.def.tht) continue;
        g.append(this.padShape(p.at, p.hw, p.hh, p.def.shape, C.F, null));
      }
    }
    return g;
  }

  private padsLayer(active: Layer, selNet: string | null): SVGGElement {
    const g = s('g', { class: 'pcb-pads' });
    for (const p of allPads(this.board)) {
      const net = netOfPad(this.opts.netlist, p.id);
      const lit = selNet !== null && net === selNet;
      if (p.def.tht) {
        g.append(this.padShape(p.at, p.hw, p.hh, p.def.shape, lit ? lighten(C.tht) : C.tht, p.def.drill ?? 0.8));
      } else if (lit) {
        g.append(this.padShape(p.at, p.hw, p.hh, p.def.shape, lighten(C.F), null));
      } else if (active === 'B') {
        // On the bottom layer an SMD pad is out of reach: draw it faint.
        g.append(this.padShape(p.at, p.hw, p.hh, p.def.shape, 'none', null, 'rgba(200,52,52,0.7)'));
      }
      // Pad numbers on SMD pads (a THT pad's middle is its hole).
      if (p.def.tht) continue;
      const size = Math.min(p.hw, p.hh) * 0.9;
      g.append(s('text', { x: p.at.x, y: p.at.y + size * 0.36, 'font-size': size, class: 'pcb-padnum', fill: '#ffffff' }, p.def.num));
    }
    return g;
  }

  private padShape(at: Pt, hw: number, hh: number, shape: string, fill: string, drill: number | null, stroke?: string): SVGGElement {
    const g = s('g', {});
    const sw = stroke ? 0.06 : 0;
    if (shape === 'circle') g.append(s('circle', { cx: at.x, cy: at.y, r: hw, fill, stroke, 'stroke-width': sw }));
    else {
      const rx = shape === 'roundrect' ? Math.min(hw, hh) * 0.5 : 0;
      g.append(s('rect', { x: at.x - hw, y: at.y - hh, width: 2 * hw, height: 2 * hh, rx, fill, stroke, 'stroke-width': sw }));
    }
    if (drill) g.append(s('circle', { cx: at.x, cy: at.y, r: drill / 2, fill: C.hole }));
    return g;
  }

  private viasLayer(): SVGGElement {
    const g = s('g', { class: 'pcb-vias' });
    const sel = this.selection;
    for (const v of this.board.vias) {
      if (sel?.kind === 'via' && sel.id === v.id) g.append(s('circle', { cx: v.at.x, cy: v.at.y, r: v.size / 2 + 0.12, fill: C.select }));
      g.append(s('circle', { cx: v.at.x, cy: v.at.y, r: v.size / 2, fill: C.via }), s('circle', { cx: v.at.x, cy: v.at.y, r: v.drill / 2, fill: C.hole }));
    }
    return g;
  }

  private silkLayer(): SVGGElement {
    const g = s('g', { class: 'pcb-silk', fill: 'none', stroke: C.silk, 'stroke-width': 0.12, 'stroke-linecap': 'round' });
    const sel = this.selection;
    for (const f of this.board.footprints) {
      const def = fpDef(f);
      const fg = s('g', { transform: `translate(${f.x} ${f.y}) rotate(${f.rot})` });
      for (const it of def.silk) {
        if (it.kind === 'line') fg.append(s('line', { x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2 }));
        else if (it.kind === 'rect') fg.append(s('rect', { x: it.x, y: it.y, width: it.w, height: it.h }));
        else if (it.kind === 'circle') fg.append(s('circle', { cx: it.x, cy: it.y, r: it.r }));
        else fg.append(s('text', { x: it.x, y: it.y, 'font-size': it.size, fill: C.silk, stroke: 'none', class: 'pcb-silk-text' }, it.text));
      }
      g.append(fg);
      // Courtyard, thin magenta; brighter round the selected part.
      const c = courtyard(f);
      const picked = sel?.kind === 'fp' && sel.ref === f.ref;
      g.append(
        s('rect', {
          x: c.c.x - c.hw,
          y: c.c.y - c.hh,
          width: 2 * c.hw,
          height: 2 * c.hh,
          stroke: picked ? C.select : C.court,
          'stroke-width': picked ? 0.1 : 0.05,
          'stroke-dasharray': picked ? '0.4 0.25' : undefined,
          opacity: picked ? 1 : 0.8,
        }),
      );
      // Reference above the part (or beside it, when the part stands upright).
      const tall = c.hh > c.hw;
      const rx = tall ? c.c.x + c.hw + 0.3 : c.c.x;
      const ry = tall ? c.c.y + 0.35 : c.c.y - c.hh - 0.35;
      const size = def.smd ? 0.8 : 1.0;
      g.append(s('text', { x: rx, y: ry, 'font-size': size, fill: C.silk, stroke: 'none', class: 'pcb-ref', 'text-anchor': tall ? 'start' : 'middle' }, f.ref));
    }
    return g;
  }

  private ratsLayer(): SVGGElement {
    const g = s('g', { class: 'pcb-rats', stroke: C.rats, 'stroke-width': 0.08, opacity: 0.75 });
    for (const l of this.report.unrouted) g.append(s('line', { x1: l.a.x, y1: l.a.y, x2: l.b.x, y2: l.b.y }));
    return g;
  }

  private drcLayer(): SVGGElement {
    const g = s('g', { class: 'pcb-drc' });
    for (const e of this.report.errors) {
      if (e.kind === 'edge' && this.opts.tools.move && this.isWaiting(e.text)) continue;
      const { x, y } = e.at;
      g.append(
        s('circle', { cx: x, cy: y, r: 0.55, fill: 'none', stroke: C.drc, 'stroke-width': 0.14 }),
        s('path', { d: `M${x} ${y - 0.32} V${y + 0.06} M${x} ${y + 0.22} v0.01`, stroke: C.drc, 'stroke-width': 0.14, 'stroke-linecap': 'round' }),
        s('title', {}, e.text),
      );
    }
    return g;
  }

  /** A part not yet placed is waiting beside the board: not a DRC marker, just not done. */
  private isWaiting(text: string): boolean {
    return / is not on the board$/.test(text);
  }

  /** The track that would be laid by tapping where the pointer is. */
  private renderPreview(): void {
    const r = this.routing;
    this.preview.replaceChildren();
    if (this.tool !== 'route') return;
    const c = this.cursor;
    // A small crosshair at the snapped cursor.
    this.preview.append(s('path', { d: `M${c.x - 0.6} ${c.y} H${c.x + 0.6} M${c.x} ${c.y - 0.6} V${c.y + 0.6}`, stroke: '#ffffff', 'stroke-width': 0.05, opacity: 0.8 }));
    if (!r) return;
    let from = r.last;
    for (const pt of posture(from, c, this.diagonalFirst)) {
      this.preview.append(s('line', { x1: from.x, y1: from.y, x2: pt.x, y2: pt.y, stroke: lighten(C[r.layer]), 'stroke-width': RULES.trackWidth, 'stroke-linecap': 'round', opacity: 0.75 }));
      from = pt;
    }
  }

  private renderStatus(): void {
    const { cursor, report } = this;
    const layer = this.routing?.layer ?? this.layer;
    const errs = report.errors.filter((e) => !(e.kind === 'edge' && this.opts.tools.move && this.isWaiting(e.text))).length;
    const parts = [
      `X ${cursor.x.toFixed(2)}  Y ${cursor.y.toFixed(2)} mm`,
      `grid ${RULES.grid}`,
      `track ${RULES.trackWidth} mm`,
      this.routing ? `routing ${this.routing.net ?? ''} on ${LAYER_NAMES[layer]}` : LAYER_NAMES[layer],
      `unrouted ${report.unrouted.length}`,
      `DRC ${errs}`,
    ];
    const sel = this.selectedFp();
    if (sel) parts.push(`${sel.ref} · ${fpDef(sel).lib}`);
    this.status.replaceChildren(...parts.map((t, i) => h('span', { class: i === 5 && errs ? 'bad' : '' }, t)));
  }

  private renderTools(): void {
    const t = this.opts.tools;
    const items: HTMLElement[] = [
      this.toolBtn(ICONS.pointer, 'Select and move (Esc)', 'Select', this.tool === 'select', () => this.setTool('select'), 'pcb-ico-select'),
      this.toolBtn(ICONS.route, 'Route tracks (X)', 'Route', this.tool === 'route', () => this.setTool('route'), 'pcb-ico-route'),
    ];
    // The layer switch, red or blue like the copper.
    const layer = this.routing?.layer ?? this.layer;
    const lb = h('button', { class: `pcb-tool pcb-layer pcb-layer-${layer}`, type: 'button', title: t.layers.length > 1 ? 'Switch the copper layer (PgUp / PgDn)' : 'Top copper only, for now' }, h('span', { class: 'pcb-swatch' }), h('span', {}, LAYER_NAMES[layer]));
    lb.disabled = t.layers.length < 2;
    lb.addEventListener('click', () => this.switchLayer());
    items.push(lb);
    if (t.vias) items.push(this.toolBtn(ICONS.via, 'Drop through to the other layer while routing (V)', 'Via', false, () => this.placeVia(), 'pcb-ico-via', !this.routing));
    if (this.routing) {
      items.push(this.toolBtn(ICONS.back, 'Take back the last piece (Backspace)', 'Back', false, () => this.backOne(), 'pcb-ico-back'));
      items.push(this.toolBtn(ICONS.check, 'Stop routing here (Esc, or tap the same spot twice)', 'Done', false, () => this.endRoute(), 'pcb-ico-done'));
      items.push(this.toolBtn(ICONS.posture, 'Straight first or diagonal first (/)', this.diagonalFirst ? '45° first' : 'Straight 1st', false, () => {
        this.diagonalFirst = !this.diagonalFirst;
        this.render();
      }, 'pcb-ico-posture'));
    }
    const sel = this.selection;
    if (t.move && sel?.kind === 'fp') items.push(this.toolBtn(ICONS.rotate, 'Turn the part 90° (R)', 'Rotate', false, () => this.rotateSelected(), 'pcb-ico-rotate'));
    if (sel && sel.kind !== 'fp') items.push(this.toolBtn(ICONS.trash, 'Delete the selected track or via (Delete)', 'Delete', false, () => this.deleteSelected(), 'pcb-ico-delete'));
    items.push(this.toolBtn(ICONS.undo, 'Undo (Ctrl+Z)', 'Undo', false, () => this.undo(), 'pcb-ico-undo', this.undoStack.length === 0));
    this.toolbar.replaceChildren(...items);
  }

  private toolBtn(icon: string, title: string, text: string, on: boolean, run: () => void, cls: string, disabled = false): HTMLButtonElement {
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
    return h('div', { class: 'zoom-controls' }, btn('+', 'Zoom in', () => this.zoom(1.3)), btn('−', 'Zoom out', () => this.zoom(1 / 1.3)), btn('⤢', 'Fit to view', () => this.fit()));
  }
}

// ------------------------------------------------------------------ helpers

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** A lighter version of a #RRGGBB colour, for highlighted copper. */
function lighten(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * 0.4);
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

