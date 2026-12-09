import { modal } from '../ui/chrome';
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
  TRACK_WIDTHS,
  trackRun,
  GRIDS,
  type Board,
  type DrcReport,
  type Footprint,
  type Layer,
  type Netlist,
  type Pt,
  type Zone,
} from './model';
import { refPrefix } from './footprints';
import { fillPath, pointInPolygon } from './zones';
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
  /** Currents some nets carry, in amps: the status bar shows them while routing. */
  currents?: Record<string, number>;
  /** PCB Maker: parts come from a library (Place part, A) and may be deleted. */
  library?: () => void;
  /** The board changed (a track, a via, a part moved): goals and hints should look again. */
  onChange(): void;
  toast(text: string): void;
}

type Selection = { kind: 'fp'; ref: string } | { kind: 'track'; id: string } | { kind: 'via'; id: string } | { kind: 'zone'; id: string } | null;
type Tool = 'select' | 'route' | 'zone' | 'via';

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
  private tool: Tool = 'select';
  /** Corners of a zone outline being drawn. */
  private zoneDraft: Pt[] | null = null;
  private layer: Layer = 'F';
  /** Width of new tracks, mm. */
  private width: number = RULES.trackWidth;
  /** Snapping grid, mm. */
  private grid: number = RULES.grid;
  private readonly gridPattern = s('pattern', { id: 'pcb-grid', width: RULES.grid, height: RULES.grid, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 0, cy: 0, r: 0.07, fill: C.grid }));
  /** A part from the library, hanging on the cursor until a tap puts it down. */
  private placing: { ref: string; before: string } | null = null;
  private selection: Selection = null;
  private routing: Routing | null = null;
  private diagonalFirst = false;
  private cursor: Pt = { x: 0, y: 0 };
  /** Whether the pointer has been over the board yet (a new part appears there). */
  private cursorKnown = false;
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
        this.gridPattern,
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
    this.syncIds();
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
    this.zoneDraft = null;
    this.selection = null;
    this.syncIds();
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
    const moving = this.placing ?? (this.drag ? { ref: this.drag.ref } : null);
    if (moving && (k === 'r' || k === 'R' || k === ' ')) {
      // R or Space turns the part on the cursor (or being dragged).
      const f = this.board.footprints.find((q) => q.ref === moving.ref);
      if (f) {
        f.rot = (f.rot + 90) % 360;
        this.changed();
      }
      return true;
    }
    if (this.placing && k === 'Escape') {
      this.cancelPlacing();
      return true;
    }
    if (k === 'x' || k === 'X') this.setTool('route');
    else if (k === 'n' || k === 'N') this.stepGrid(e.shiftKey ? -1 : 1);
    else if ((k === 'a' || k === 'A') && this.opts.library) this.opts.library();
    else if (k === 'w' || k === 'W') this.stepWidth(e.shiftKey ? -1 : 1);
    else if ((k === 'z' || k === 'Z') && this.opts.tools.zones) this.setTool('zone');
    else if ((k === 'e' || k === 'E') && this.selection?.kind === 'zone') this.editZone();
    else if (k === 'Enter' && this.zoneDraft) this.finishZone();
    else if (k === 'v' || k === 'V') this.placeVia();
    else if (k === 'r' || k === 'R') this.rotateSelected();
    else if (k === '/') {
      this.diagonalFirst = !this.diagonalFirst;
      this.renderPreview();
    } else if (k === 'PageUp' || k === 'PageDown' || k === 'l' || k === 'L') this.switchLayer();
    else if (k === 'Escape') {
      if (this.routing) this.endRoute();
      else if (this.zoneDraft) {
        this.zoneDraft = null;
        this.render();
      } else if (this.tool !== 'select') this.setTool('select');
      else this.select(null);
    } else if (k === 'Backspace' && this.routing) this.backOne();
    else if (k === 'Backspace' && this.zoneDraft) {
      this.zoneDraft.pop();
      if (!this.zoneDraft.length) this.zoneDraft = null;
      this.render();
    }
    else if (k === 'Delete' || k === 'Backspace') this.deleteSelected();
    else return false;
    return true;
  }

  destroy(): void {
    this.svg.removeEventListener('pointerdown', this.onDown);
  }

  // ---------------------------------------------------------------- actions

  private setTool(t: Tool): void {
    if (t === this.tool) return;
    this.endRoute();
    this.zoneDraft = null;
    this.tool = t;
    if (t !== 'select') this.selection = null;
    if (t === 'zone') this.opts.toast('Zone: tap the corners of the outline, then tap the first corner again (or Enter) to close it.');
    if (t === 'via') this.opts.toast('Via: tap where it goes. A via in a zone with no track of its own joins the zone’s net (a stitching via).');
    this.render();
  }

  /** New ids continue after the highest number already on the board (tracks, vias and zones come with the challenge). */
  private syncIds(): void {
    const ids = [...this.board.tracks, ...this.board.vias, ...(this.board.zones ?? [])].map((x) => Number(/\d+/.exec(x.id)?.[0] ?? 0));
    this.nextId = Math.max(this.nextId, ...ids.map((n) => n + 1));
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
      this.setTool(this.tool === 'via' ? 'select' : 'via');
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

  /**
   * W: the next pre-defined track width (Shift+W the one before). With a track selected, its whole
   * run (pad to pad) takes it; otherwise it is the width of the tracks routed from now on.
   */
  private stepWidth(dir: 1 | -1, wrap = false): void {
    if (!this.opts.tools.widths) {
      this.opts.toast(`Tracks are ${RULES.trackWidth} mm here: other widths come with PCB Layout.`);
      return;
    }
    const W = TRACK_WIDTHS;
    const next = (w: number): number => {
      // The next width up (or down) the list; the button wraps round from the widest to the thinnest.
      const up = W.find((x) => x > w + 1e-6);
      const down = [...W].reverse().find((x) => x < w - 1e-6);
      if (dir > 0) return up ?? (wrap ? W[0] : W[W.length - 1]);
      return down ?? W[0];
    };
    const sel = this.selection;
    if (sel?.kind === 'track' && !this.routing) {
      const run = trackRun(this.board, sel.id);
      const w = next(run[0]?.width ?? this.width);
      this.snapshot();
      for (const t of run) t.width = w;
      this.width = w;
      this.opts.toast(`Track ${w} mm wide (${run.length} segment${run.length === 1 ? '' : 's'})`);
      this.changed();
      return;
    }
    this.width = next(this.width);
    this.opts.toast(`New tracks: ${this.width} mm wide`);
    this.render();
  }

  private snapG(v: number): number {
    return snap(v, this.grid);
  }

  /** N: a finer grid, Shift+N a coarser one (the button goes round from the finest to the coarsest). */
  private stepGrid(dir: 1 | -1, wrap = false): void {
    if (!this.opts.tools.grids) {
      this.opts.toast(`The grid is ${RULES.grid} mm here: finer grids come with PCB Layout.`);
      return;
    }
    const i = GRIDS.findIndex((g) => Math.abs(g - this.grid) < 1e-9);
    let j = i + dir;
    if (j >= GRIDS.length) j = wrap ? 0 : GRIDS.length - 1;
    if (j < 0) j = 0;
    this.grid = GRIDS[j];
    this.gridPattern.setAttribute('width', String(this.grid));
    this.gridPattern.setAttribute('height', String(this.grid));
    this.gridPattern.firstElementChild?.setAttribute('r', String(Math.min(0.07, this.grid * 0.06)));
    this.opts.toast(`Grid ${this.grid} mm${this.grid < 1 ? `: parts and tracks now move in ${this.grid} mm steps` : ''}`);
    this.render();
  }

  /** PCB Maker: hang a new part from the library on the cursor; a tap puts it down. */
  startPlacing(fp: string, value: string): void {
    this.endRoute();
    this.zoneDraft = null;
    this.tool = 'select';
    if (this.placing) this.cancelPlacing();
    const prefix = refPrefix(fp);
    const used = new Set(this.board.footprints.map((f) => f.ref));
    let n = 1;
    while (used.has(`${prefix}${n}`)) n++;
    const ref = `${prefix}${n}`;
    const before = JSON.stringify(this.board);
    const at = this.cursorKnown ? this.cursor : { x: this.board.w / 2, y: this.board.h / 2 };
    this.board.footprints.push({ ref, fp, value, x: this.snapG(at.x), y: this.snapG(at.y), rot: 0 });
    this.placing = { ref, before };
    this.selection = { kind: 'fp', ref };
    this.opts.toast(`${ref}: move it where it goes and tap. R or Space turns it, Esc puts it back.`);
    this.changed();
  }

  private cancelPlacing(): void {
    const p = this.placing;
    if (!p) return;
    this.placing = null;
    this.board = JSON.parse(p.before) as Board;
    this.selection = null;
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
      if (!this.opts.library) {
        this.opts.toast('Parts come from the schematic and stay: move them instead.');
        return;
      }
      this.snapshot();
      this.board.footprints = this.board.footprints.filter((f) => f.ref !== sel.ref);
      this.selection = null;
      this.changed();
      return;
    }
    this.snapshot();
    if (sel.kind === 'track') this.board.tracks = this.board.tracks.filter((t) => t.id !== sel.id);
    else if (sel.kind === 'zone') this.board.zones = (this.board.zones ?? []).filter((z) => z.id !== sel.id);
    else this.board.vias = this.board.vias.filter((v) => v.id !== sel.id);
    this.selection = null;
    this.changed();
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.routing = null;
    this.zoneDraft = null;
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
    return { at: copper ? { ...copper.at } : { x: this.snapG(p.x), y: this.snapG(p.y) }, copper };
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
      this.board.tracks.push({ id, layer: r.layer, a: { ...from }, b: { ...pt }, width: this.width });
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
    if (this.tool !== 'select' || e.button !== 0 || !e.isPrimary || this.placing) return;
    const p = this.world_(e);
    const f = this.fpAt(p);
    if (!f || !this.opts.tools.move || this.trackAt(p) || this.viaAt(p)) return;
    this.drag = { ref: f.ref, dx: f.x - p.x, dy: f.y - p.y, before: JSON.stringify(this.board), moved: false, id: e.pointerId };
    this.svg.setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent): void => {
    const p = this.world_(e);
    this.cursorKnown = true;
    if (this.placing) {
      const f = this.board.footprints.find((q) => q.ref === this.placing!.ref)!;
      const x = this.snapG(p.x);
      const y = this.snapG(p.y);
      if (x !== f.x || y !== f.y) {
        f.x = x;
        f.y = y;
        this.changed();
      }
      this.cursor = { x, y };
      this.renderStatus();
      return;
    }
    const d = this.drag;
    if (d && e.pointerId === d.id) {
      const f = this.board.footprints.find((q) => q.ref === d.ref)!;
      const x = this.snapG(p.x + d.dx);
      const y = this.snapG(p.y + d.dy);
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
    } else {
      this.cursor = { x: this.snapG(p.x), y: this.snapG(p.y) };
      if (this.tool === 'zone' || this.tool === 'via') this.renderPreview();
    }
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
    if (this.placing) {
      // Put it down where tapped (on touch there was no hover to follow).
      const f = this.board.footprints.find((q) => q.ref === this.placing!.ref)!;
      f.x = this.snapG(p.x);
      f.y = this.snapG(p.y);
      this.undoStack.push(this.placing.before);
      this.placing = null;
      this.selection = { kind: 'fp', ref: f.ref };
      this.changed();
      return;
    }
    if (this.tool === 'route') {
      this.routeTap(p);
      return;
    }
    if (this.tool === 'zone') {
      this.zoneTap(p);
      return;
    }
    if (this.tool === 'via') {
      this.snapshot();
      this.board.vias.push({ id: `v${this.nextId++}`, at: { x: this.snapG(p.x), y: this.snapG(p.y) }, size: RULES.viaSize, drill: RULES.viaDrill });
      this.changed();
      return;
    }
    const via = this.viaAt(p);
    const track = this.trackAt(p);
    const f = this.fpAt(p);
    const zone = this.zoneAt(p);
    this.select(via ? { kind: 'via', id: via } : track ? { kind: 'track', id: track } : f ? { kind: 'fp', ref: f.ref } : zone ? { kind: 'zone', id: zone } : null);
  }

  private viaAt(p: Pt): string | undefined {
    return this.board.vias.find((v) => dist(v.at, p) <= v.size / 2 + this.reach() / 3)?.id;
  }

  /** The track under p, the active layer's first. */
  private trackAt(p: Pt): string | undefined {
    const near = (layer: Layer) => this.board.tracks.find((t) => t.layer === layer && pointSeg(p, t.a, t.b) <= Math.max(t.width / 2, this.reach() / 2))?.id;
    return near(this.layer) ?? near(this.other(this.layer));
  }

  /** The zone whose outline holds p, the active layer's first. */
  private zoneAt(p: Pt): string | undefined {
    const zs = this.board.zones ?? [];
    const on = (l: Layer) => zs.find((z) => z.layer === l && pointInPolygon(p, z.outline))?.id;
    return on(this.layer) ?? on(this.other(this.layer));
  }

  // ---------------------------------------------------------------- zones

  private zoneTap(p: Pt): void {
    const at = { x: this.snapG(p.x), y: this.snapG(p.y) };
    const d = this.zoneDraft;
    if (!d) {
      this.zoneDraft = [at];
    } else if (d.length >= 3 && (dist(at, d[0]) < 1e-6 || dist(at, d[d.length - 1]) < 1e-6)) {
      this.finishZone();
      return;
    } else if (!d.length || dist(at, d[d.length - 1]) > 1e-6) {
      d.push(at);
    }
    this.cursor = at;
    this.render();
  }

  /** Close the outline being drawn and ask for its net, layer and pad connections, as KiCad does. */
  private finishZone(): void {
    const d = this.zoneDraft;
    if (!d || d.length < 3) {
      this.opts.toast('A zone needs at least three corners.');
      return;
    }
    const nets = Object.keys(this.opts.netlist);
    const start: Zone = { id: `z${this.nextId++}`, layer: this.layer, net: nets.includes('GND') ? 'GND' : nets[0], outline: d.map((q) => ({ ...q })), connect: 'thermal' };
    this.zoneDraft = null;
    this.zoneDialog(start, 'Add copper zone', (z) => {
      this.snapshot();
      (this.board.zones ??= []).push(z);
      this.tool = 'select';
      this.selection = { kind: 'zone', id: z.id };
      this.changed();
    });
    this.render();
  }

  private editZone(): void {
    const sel = this.selection;
    const z = sel?.kind === 'zone' ? this.board.zones?.find((q) => q.id === sel.id) : undefined;
    if (!z) return;
    this.zoneDialog(z, 'Copper zone properties', (next) => {
      this.snapshot();
      Object.assign(this.board.zones!.find((q) => q.id === z.id)!, next);
      this.changed();
    });
  }

  /** KiCad's Copper Zone Properties, the parts this game has: net, layer, pad connections. */
  private zoneDialog(z: Zone, title: string, ok: (z: Zone) => void): void {
    const draft: Zone = { ...z, outline: z.outline.map((q) => ({ ...q })) };
    const group = <T extends string>(name: string, options: [T, string][], get: () => T, set: (v: T) => void): HTMLElement => {
      const row = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
      const paint = (): void => {
        for (const b of row.children) b.setAttribute('aria-checked', String(b.getAttribute('data-value') === get()));
      };
      for (const [v, label] of options) {
        const b = h('button', { class: 'seg-btn', type: 'button', role: 'radio', 'data-value': v }, label);
        b.addEventListener('click', () => {
          set(v);
          paint();
        });
        row.append(b);
      }
      paint();
      return h('div', { class: 'zone-field' }, h('div', { class: 'zone-label' }, name), row);
    };
    const t = this.opts.tools;
    const fields = [
      group('Net', Object.keys(this.opts.netlist).map((n): [string, string] => [n, n]), () => draft.net, (v) => (draft.net = v)),
      group('Layer', t.layers.map((l): [Layer, string] => [l, LAYER_NAMES[l]]), () => draft.layer, (v) => (draft.layer = v)),
    ];
    if (t.thermal) fields.push(group('Pad connections', [['thermal', 'Thermal reliefs'], ['solid', 'Solid']], () => draft.connect, (v) => (draft.connect = v)));
    modal(
      [
        h('div', { class: 'modal-kicker' }, 'Zone'),
        h('h2', {}, title),
        ...fields,
        h('p', { class: 'muted small' }, 'Clearance 0.5 mm, thermal relief gap 0.5 mm, spokes 0.5 mm wide (KiCad’s defaults). Islands joined to nothing are removed.'),
      ],
      [
        { label: 'Cancel', onClick: () => this.render() },
        { label: 'OK', primary: true, onClick: () => ok(draft) },
      ],
    );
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
    if (sel?.kind === 'zone') return this.board.zones?.find((z) => z.id === sel.id)?.net ?? null;
    return null;
  }

  private copperLayer(layer: Layer, dim: boolean, selNet: string | null): SVGGElement {
    const g = s('g', { class: `pcb-cu pcb-${layer}`, opacity: dim ? 0.45 : 1 });
    const sel = this.selection;
    // Zones: the fill a little darker than tracks (so tracks stand out), the outline thin and dashed.
    for (const f of this.report.conn.fills) {
      if (f.zone.layer !== layer) continue;
      const lit = selNet !== null && f.zone.net === selNet;
      g.append(s('path', { class: 'pcb-fill', d: fillPath(f), fill: lit ? lighten(C[layer]) : C[layer], opacity: 0.62 }));
    }
    for (const z of this.board.zones ?? []) {
      if (z.layer !== layer) continue;
      const picked = sel?.kind === 'zone' && sel.id === z.id;
      g.append(
        s('polygon', {
          points: z.outline.map((q) => `${q.x},${q.y}`).join(' '),
          fill: 'none',
          stroke: picked ? C.select : lighten(C[layer]),
          'stroke-width': picked ? 0.14 : 0.08,
          'stroke-dasharray': '0.6 0.3',
        }),
      );
    }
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
      // Pad number and net, as KiCad writes them on pads: on an SMD pad the number fills it; on a
      // THT pad the number sits above the hole and the net below it.
      if (!p.def.tht) {
        const size = Math.min(p.hw, p.hh) * 0.9;
        g.append(s('text', { x: p.at.x, y: p.at.y + size * 0.36, 'font-size': size, class: 'pcb-padnum', fill: '#ffffff' }, p.def.num));
        continue;
      }
      const r = Math.min(p.hw, p.hh);
      const size = r * 0.5;
      const label = (y: number, text: string, weight: number): SVGTextElement =>
        s('text', { x: p.at.x, y, 'font-size': size, class: 'pcb-padnum pcb-padlabel', fill: '#ffffff', stroke: '#000000', 'stroke-width': size * 0.18, 'paint-order': 'stroke', 'font-weight': weight }, text);
      g.append(label(p.at.y - r * 0.42, p.def.num, 700));
      if (net) g.append(label(p.at.y + r * 0.42 + size * 0.36, net, 500));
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
    if (this.tool === 'zone' || this.tool === 'via') {
      const c = this.cursor;
      this.preview.append(s('path', { d: `M${c.x - 0.6} ${c.y} H${c.x + 0.6} M${c.x} ${c.y - 0.6} V${c.y + 0.6}`, stroke: '#ffffff', 'stroke-width': 0.05, opacity: 0.8 }));
      if (this.tool === 'via') this.preview.append(s('circle', { cx: c.x, cy: c.y, r: RULES.viaSize / 2, fill: 'none', stroke: C.via, 'stroke-width': 0.06, opacity: 0.7 }));
      const d = this.zoneDraft;
      if (d?.length) {
        const pts = [...d, c];
        const col = lighten(C[this.layer]);
        this.preview.append(s('polyline', { points: pts.map((q) => `${q.x},${q.y}`).join(' '), fill: 'none', stroke: col, 'stroke-width': 0.1 }));
        if (d.length >= 2) this.preview.append(s('line', { x1: c.x, y1: c.y, x2: d[0].x, y2: d[0].y, stroke: col, 'stroke-width': 0.06, 'stroke-dasharray': '0.4 0.3', opacity: 0.7 }));
        for (const q of d) this.preview.append(s('circle', { cx: q.x, cy: q.y, r: 0.18, fill: col }));
      }
      return;
    }
    if (this.tool !== 'route') return;
    const c = this.cursor;
    // A small crosshair at the snapped cursor.
    this.preview.append(s('path', { d: `M${c.x - 0.6} ${c.y} H${c.x + 0.6} M${c.x} ${c.y - 0.6} V${c.y + 0.6}`, stroke: '#ffffff', 'stroke-width': 0.05, opacity: 0.8 }));
    if (!r) return;
    let from = r.last;
    for (const pt of posture(from, c, this.diagonalFirst)) {
      this.preview.append(s('line', { x1: from.x, y1: from.y, x2: pt.x, y2: pt.y, stroke: lighten(C[r.layer]), 'stroke-width': this.width, 'stroke-linecap': 'round', opacity: 0.75 }));
      from = pt;
    }
  }

  private renderStatus(): void {
    const { cursor, report } = this;
    const layer = this.routing?.layer ?? this.layer;
    const errs = report.errors.filter((e) => !(e.kind === 'edge' && this.opts.tools.move && this.isWaiting(e.text))).length;
    const parts = [
      `X ${cursor.x.toFixed(2)}  Y ${cursor.y.toFixed(2)} mm`,
      `grid ${this.grid}`,
      `track ${this.width} mm`,
      this.routing ? `routing ${this.routing.net ?? ''}${this.currentOf(this.routing.net)} on ${LAYER_NAMES[layer]}` : this.tool === 'zone' ? `zone on ${LAYER_NAMES[layer]}` : LAYER_NAMES[layer],
      `unrouted ${report.unrouted.length}`,
      `DRC ${errs}`,
    ];
    const sel = this.selectedFp();
    if (sel) parts.push(`${sel.ref} · ${fpDef(sel).lib}`);
    const st = this.selection?.kind === 'track' ? this.board.tracks.find((t) => this.selection?.kind === 'track' && t.id === this.selection.id) : undefined;
    if (st) {
      const net = netsOfItem(report, 'track', st.id)[0] ?? null;
      parts.push(`selected: ${st.width} mm track${net ? `, ${net}${this.currentOf(net)}` : ''}`);
    }
    this.status.replaceChildren(...parts.map((t, i) => h('span', { class: i === 5 && errs ? 'bad' : '' }, t)));
  }

  /** " (2 A)" for a net with a known current. */
  private currentOf(net: string | null): string {
    const a = net ? this.opts.currents?.[net] : undefined;
    return a === undefined ? '' : ` (${a} A)`;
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
    if (this.opts.library) items.unshift(this.toolBtn(ICONS.part, 'Place a part from the library (A)', 'Place part', this.placing !== null, () => this.opts.library!(), 'pcb-ico-part'));
    if (t.grids) items.push(this.toolBtn(ICONS.grid, 'Grid: N finer, Shift+N coarser', `grid ${this.grid}`, false, () => this.stepGrid(1, true), 'pcb-ico-grid'));
    if (t.widths) {
      const selTrack = this.selection?.kind === 'track' && !this.routing;
      items.push(
        this.toolBtn(ICONS.width, selTrack ? 'Make the selected track wider (W) or narrower (Shift+W)' : 'Track width for new tracks (W, Shift+W)', `${this.width} mm`, false, () => this.stepWidth(1, true), 'pcb-ico-width'),
      );
    }
    if (t.vias) items.push(this.toolBtn(ICONS.via, this.routing ? 'Drop through to the other layer here (V)' : 'Place vias (V)', 'Via', this.tool === 'via', () => this.placeVia(), 'pcb-ico-via'));
    if (t.zones) items.push(this.toolBtn(ICONS.zone, 'Add a filled copper zone (Z)', 'Zone', this.tool === 'zone', () => this.setTool(this.tool === 'zone' ? 'select' : 'zone'), 'pcb-ico-zone'));
    if (this.zoneDraft) {
      items.push(this.toolBtn(ICONS.back, 'Take back the last corner (Backspace)', 'Back', false, () => this.key(new KeyboardEvent('keydown', { key: 'Backspace' })), 'pcb-ico-back'));
      items.push(this.toolBtn(ICONS.check, 'Close the outline (Enter)', 'Close', false, () => this.finishZone(), 'pcb-ico-done', this.zoneDraft.length < 3));
    }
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
    if (sel?.kind === 'zone') items.push(this.toolBtn(ICONS.menu, 'Zone properties: net, layer, pad connections (E)', 'Properties', false, () => this.editZone(), 'pcb-ico-props'));
    if (sel && (sel.kind !== 'fp' || (this.opts.library && !this.placing))) items.push(this.toolBtn(ICONS.trash, 'Delete the selection (Delete)', 'Delete', false, () => this.deleteSelected(), 'pcb-ico-delete'));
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

