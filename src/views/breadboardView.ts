import {
  BOARD,
  BOARD_STEP,
  COLS,
  PITCH,
  ROW_Y,
  colX,
  holeId,
  holePos,
  nearestHole,
  nearestSocket,
  parseHole,
  type HoleId,
  type Point,
} from '../circuit/breadboard';
import type { MeterMode, ProbePos } from '../circuit/meter';
import { buildNetlist } from '../circuit/netlist';
import { DEFAULT_SPAN_COLS, findFreeSpot, isChip, legsValid, occupiedHoles, pinsOf } from '../circuit/rules';
import { BATTERY_ID, type Battery, type LedColor, type Part, type PartKind } from '../circuit/types';
import type { BenchActions, BenchState, PartSpec } from '../challenge/bench';
import { LAMP, LED_MODEL, LIGHT_NAMES, NPN, POT, TRANSFORMER, fetModel, fetSpec, limitText, motorSpeed, type SimResult } from '../sim/analyze';
import { t } from '../i18n';
import { clear, h, s } from '../ui/dom';
import { formatAmps, formatFarads, formatOhms, formatTurns, formatWatts, resistorBands } from '../ui/format';
import { DSO_FRAME, button as dsoButton, drawDsoBody, onDsoScreen, screenDivs, type CursorId, type ScopeCommand } from './dsoDraw';
import { hzText } from '../sim/scope';
import { drawTracerBody } from './tracerDraw';
import { METER_FRAME, drawBodeBody, drawLead, drawMeterBody, drawPlug, drawProbe, drawScopeBody, probeTip } from './meterDraw';
import { PanZoom } from './panzoom';
import { UNO, isOn, socketOf } from '../mcu/uno';
import { UNO_ROOM, drawUno, drawUsb } from './unoDraw';

/** Fixed battery placement below the board (world units). */
const BATTERY_BOX = { x: 60, y: 448, w: 180, h: 84 };
/** The lab supply sits where the battery does, a little bigger (it stops short of the scope at x 262). */
const SUPPLY_BOX = { x: 36, y: 448, w: 222, h: 104 };
const BATTERY_TERMINALS = { plus: { x: 101, y: 440 }, minus: { x: 141, y: 440 } };
// Extra room at the bottom keeps the battery (and meter) clear of the hint bar.
const WORLD = { x: 20, y: 30, w: 620, h: 610 };
const WORLD_WITH_METER = { x: 20, y: 30, w: 620, h: 690 };
/** How far above a finger a part from the toolbox floats, in screen pixels. */
const TOUCH_LIFT_PX = 44;

/**
 * `rot` counts quarter turns clockwise added while dragging (R or Space);
 * `client` is the last pointer position, so a key press can re-place the part.
 */
type Drag =
  | { t: 'part'; id: string; pointerId: number; touch: boolean; start: Point; offset: Point; moved: boolean; legs: [HoleId, HoleId] | null; rot: number; client: Point; pressed: boolean }
  | { t: 'leg'; id: string; leg: 0 | 1; pointerId: number; touch: boolean; start: Point; moved: boolean; legs: [HoleId, HoleId] | null }
  /** `under`: the jumper lying across `from`; a tap (no drag) selects it instead of starting a wire. */
  | { t: 'wire'; from: HoleId; pointerId: number; touch: boolean; start: Point; moved: boolean; to: HoleId | null; end: Point; under?: string }
  | { t: 'new'; spec: PartSpec; touch: boolean; moved: boolean; legs: [HoleId, HoleId] | null; rot: number; client: Point }
  | { t: 'probe'; which: 'red' | 'black'; pointerId: number; touch: boolean; start: Point; offset: Point; moved: boolean; pos: ProbePos }
  /** A cursor line on the bench scope's screen. */
  | { t: 'cursor'; id: CursorId; pointerId: number; touch: boolean; start: Point; moved: boolean };

interface Preview {
  part: Part;
  valid: boolean;
  /** Dangling end of a wire being drawn, when it is not over a hole. */
  looseEnd?: Point;
}

export class BreadboardView {
  readonly el: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly highlightLayer: SVGGElement;
  private readonly partsLayer: SVGGElement;
  private readonly glowLayer: SVGGElement;
  private readonly labelsLayer: SVGGElement;
  private readonly meterLayer: SVGGElement;
  private world: { x: number; y: number; w: number; h: number };
  private readonly boardLayer: SVGGElement;
  /** The microcontroller board, its cable and the laptop. */
  private readonly mcuLayer: SVGGElement;
  private hasMcu = false;
  private mcuKey = '';
  private boardCount = 1;
  private readonly loupe: HTMLElement;
  private readonly loupeSvg: SVGSVGElement;
  private readonly pz: PanZoom;
  private state: BenchState | null = null;
  private drag: Drag | null = null;
  private hoverHole: HoleId | null = null;
  private pinnedHole: HoleId | null = null;
  private smoke: { at: Point; until: number }[] = [];
  private flashes: { id: string; until: number }[] = [];

  constructor(
    private readonly actions: BenchActions,
    private readonly opts: { meter: boolean; scope?: { single: boolean; bench?: boolean }; tracer?: boolean },
  ) {
    this.world = { ...(opts.meter ? WORLD_WITH_METER : WORLD) };
    this.boardLayer = s('g');
    this.boardLayer.append(buildBoard(0));
    this.svg = s('svg', {
      class: 'bb-svg',
      role: 'img',
      'aria-label': t('Breadboard. Drag parts from the parts bin onto it; drag between holes to add wires.', 'Nepájivé pole. Přetahuj na něj součástky ze zásobníku; tahem mezi otvory přidáš drát.'),
    });
    const world = s('g', { id: 'bb-world' });
    this.mcuLayer = s('g');
    this.highlightLayer = s('g', { class: 'bb-highlights' });
    this.partsLayer = s('g', { class: 'bb-parts' });
    this.glowLayer = s('g', { class: 'bb-glows', 'pointer-events': 'none' });
    this.labelsLayer = s('g', { class: 'bb-labels', 'pointer-events': 'none' });
    this.meterLayer = s('g', { class: 'bb-meter' });
    world.append(this.boardLayer, this.mcuLayer, this.highlightLayer, this.partsLayer, this.glowLayer, this.labelsLayer, this.meterLayer);
    this.svg.append(buildDefs(), world);

    this.loupeSvg = s('svg', { class: 'loupe-svg', 'aria-hidden': 'true' }, s('use', { href: '#bb-world' }));
    this.loupe = h('div', { class: 'loupe', hidden: true }, this.loupeSvg);
    this.el = h('div', { class: 'bb-view' }, this.svg, this.loupe);

    // Registered before PanZoom so parts, legs and holes win over panning.
    this.svg.addEventListener('pointerdown', this.onDown);
    this.svg.addEventListener('pointermove', this.onMove);
    this.svg.addEventListener('pointerup', this.onUp);
    this.svg.addEventListener('pointercancel', this.onCancel);
    this.svg.addEventListener('pointerover', this.onOver);
    this.svg.addEventListener('pointerleave', () => {
      this.hoverHole = null;
      if (!this.drag) this.actions.hover(null);
      this.renderHighlights();
    });

    this.svg.addEventListener('keydown', (e) => {
      const dial = (e.target as Element).closest('[data-dial]');
      if (dial && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        this.actions.setMeterMode(dial.getAttribute('data-dial') as MeterMode);
      }
      const knob = (e.target as Element).closest('[data-scope]');
      if (knob && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        this.actions.scopeCommand(knob.getAttribute('data-scope') as ScopeCommand);
      }
      const mcu = (e.target as Element).closest('[data-mcu]');
      if (mcu && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        const cmd = mcu.getAttribute('data-mcu') as 'usb' | 'reset';
        this.actions.mcu(cmd);
        // It was drawn anew: the keyboard stays on it.
        this.mcuLayer.querySelector<SVGElement>(`[data-mcu='${cmd}']`)?.focus();
      }
    });

    document.addEventListener('keydown', this.onKey, true);

    this.pz = new PanZoom(this.svg, this.world, {
      canStartPan: (e) => this.drag === null && !(e.target as Element).closest('[data-dial], [data-probe], [data-scope], [data-cursor], [data-mcu], .dso .scope-screen'),
      onPinchStart: () => this.cancelDrag(),
      minWidth: 120,
      maxWidth: 2600,
    });
  }

  fit(): void {
    this.pz.fit(this.world, 0);
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKey, true);
  }

  /** Where a point of the board is on the screen (client pixels); null while the board is not shown. */
  clientPoint(p: Point): Point | null {
    const ctm = this.svg.getScreenCTM();
    if (!ctm || this.svg.getBoundingClientRect().width === 0) return null;
    const q = new DOMPoint(p.x, p.y).matrixTransform(ctm);
    return { x: q.x, y: q.y };
  }

  /** A box of the board (world units) on the screen. */
  clientRect(r: { x: number; y: number; w: number; h: number }): DOMRect | null {
    const a = this.clientPoint({ x: r.x, y: r.y });
    const b = this.clientPoint({ x: r.x + r.w, y: r.y + r.h });
    return a && b ? new DOMRect(a.x, a.y, b.x - a.x, b.y - a.y) : null;
  }

  zoom(factor: number): void {
    this.pz.zoomBy(factor);
  }

  /** How many breadboards are on the bench. */
  private boards(): number {
    return this.state?.circuit.boards ?? 1;
  }

  render(state: BenchState): void {
    this.state = state;
    const boards = state.circuit.boards ?? 1;
    const mcu = Boolean(state.circuit.mcu);
    if (boards !== this.boardCount || mcu !== this.hasMcu) {
      // Boards were added or taken away: redraw them and show the whole bench.
      this.boardCount = boards;
      this.hasMcu = mcu;
      this.boardLayer.replaceChildren(...Array.from({ length: boards }, (_, k) => buildBoard(k)));
      this.world = { ...(this.opts.meter ? WORLD_WITH_METER : WORLD) };
      this.world.w += (boards - 1) * BOARD_STEP;
      if (mcu) {
        this.world.x -= UNO_ROOM;
        this.world.w += UNO_ROOM;
      }
      requestAnimationFrame(() => this.fit());
    }
    this.renderParts();
    this.renderHighlights();
  }

  /** A coil's kick through an LED: it flashes for a moment. */
  flashLed(partId: string): void {
    this.flashes.push({ id: partId, until: performance.now() + 350 });
    this.renderParts();
    window.setTimeout(() => this.renderParts(), 400);
  }

  /** A burnt LED gets a puff of smoke. */
  puffSmoke(partId: string): void {
    const part = this.state?.circuit.parts.find((p) => p.id === partId);
    if (!part) return;
    this.smoke.push({ at: midpoint(holePos(part.legs[0]), holePos(part.legs[1])), until: performance.now() + 2200 });
    this.renderParts();
    window.setTimeout(() => this.renderParts(), 2300);
  }

  /** A burnt pin of the microcontroller board, or the whole board. */
  puffMcu(name: string): void {
    const at = name === 'board' ? { x: UNO.x + 243, y: UNO.y + 230 } : holePos(`u:${name}`);
    this.smoke.push({ at, until: performance.now() + 2200 });
    this.renderParts();
    window.setTimeout(() => this.renderParts(), 2300);
  }

  /** The hole at a point: on the breadboards, or a socket of the microcontroller board. */
  private holeAt(x: number, y: number, maxDist: number): HoleId | null {
    return nearestHole(x, y, maxDist, this.boards()) ?? (this.hasMcu ? nearestSocket(x, y, maxDist) : null);
  }
  /** A part dropped on the microcontroller board: say what goes there. */
  private onUno(client: Point): boolean {
    if (!this.hasMcu) return false;
    const p = this.pz.toWorld(client.x, client.y);
    return p.x > UNO.x && p.x < UNO.x + UNO.w - 20 && p.y > UNO.y && p.y < UNO.y + UNO.h;
  }
  private notOnUno(): void {
    this.actions.notify(t('Only wires go into the board’s sockets. Put the part on the breadboard and lead a wire to it.', 'Do zdířek desky patří jen dráty. Součástku dej na nepájivé pole a natáhni k ní drát.'));
  }

  /** Start dragging a new part out of the parts bin. */
  /**
   * Legs for a placed part turned about its middle: the next quarter turn clockwise that lands in
   * free holes (a 555 only turns round, 180°). Null when no turn fits, and for wires.
   */
  turnedLegs(partId: string): [HoleId, HoleId] | null {
    const state = this.state;
    const part = state?.circuit.parts.find((x) => x.id === partId);
    if (!state || !part || part.kind === 'wire') return null;
    const m = partCentre(part);
    if (isChip(part.kind)) {
      const legs = snapTimer(m, !part.legs[0].startsWith('e'), this.boards());
      return legs && legsValid(state.circuit, part.kind, legs, part.id) ? legs : null;
    }
    const a0 = holePos(part.legs[0]);
    const b0 = holePos(part.legs[1]);
    for (let rot = 1; rot < 4; rot++) {
      const legs = snapLegs(m, rotate({ x: b0.x - a0.x, y: b0.y - a0.y }, rot), 14, this.boards());
      if (legs && legsValid(state.circuit, part.kind, legs, part.id)) return legs;
    }
    return null;
  }

  beginNewPart(spec: PartSpec, e: PointerEvent, source: HTMLElement): void {
    if (!this.state) return;
    const { kind } = spec;
    const touch = e.pointerType !== 'mouse';
    const start = { x: e.clientX, y: e.clientY };
    const drag: Drag = { t: 'new', spec, touch, moved: false, legs: null, rot: 0, client: start };
    this.drag = drag;
    try {
      source.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId || this.drag !== drag) return;
      if (!drag.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      drag.moved = true;
      drag.client = { x: ev.clientX, y: ev.clientY };
      this.placeNew(drag);
    };
    const end = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      source.removeEventListener('pointermove', move);
      source.removeEventListener('pointerup', end);
      source.removeEventListener('pointercancel', cancel);
      this.hideLoupe();
      if (this.drag !== drag) return;
      this.drag = null;
      const state = this.state!;
      if (!drag.moved) {
        const legs = findFreeSpot(state.circuit, kind);
        if (legs) this.actions.addPart(spec, legs);
        else this.actions.notify(t('The breadboard is full: remove something first.', 'Nepájivé pole je plné: nejdřív něco odeber.'));
      } else if (drag.legs && legsValid(state.circuit, kind, drag.legs)) {
        this.actions.addPart(spec, drag.legs);
      } else {
        if (this.onUno(drag.client)) this.notOnUno();
        else if (drag.legs) this.actions.notify(t('Those holes are taken: drop it somewhere free.', 'Tyhle otvory jsou obsazené: pusť ji někam, kde je volno.'));
        this.renderParts();
        this.renderHighlights();
      }
    };
    const cancel = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      source.removeEventListener('pointermove', move);
      source.removeEventListener('pointerup', end);
      source.removeEventListener('pointercancel', cancel);
      this.cancelDrag();
    };
    source.addEventListener('pointermove', move);
    source.addEventListener('pointerup', end);
    source.addEventListener('pointercancel', cancel);
  }

  /** Snap a part from the bin to the holes under the pointer (centred on it). */
  private placeNew(drag: Extract<Drag, { t: 'new' }>): void {
    const r = this.svg.getBoundingClientRect();
    const lift = drag.touch ? TOUCH_LIFT_PX : 0;
    const { x, y } = drag.client;
    const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    if (!inside) {
      drag.legs = null;
      this.hideLoupe();
    } else {
      const p = this.pz.toWorld(x, y - lift);
      drag.legs =
        isChip(drag.spec.kind)
          ? snapTimer(p, drag.rot % 2 === 1, this.boards())
          : snapLegs(p, rotate({ x: DEFAULT_SPAN_COLS[drag.spec.kind] * PITCH, y: 0 }, drag.rot), 16, this.boards());
      if (drag.touch) this.showLoupe(x, y - lift, p);
    }
    this.renderParts();
    this.renderHighlights();
  }

  /** Snap a part being moved: it turns about its middle, which keeps its place under the pointer. */
  private placePart(drag: Extract<Drag, { t: 'part' }>, part: Part): void {
    const p = this.pz.toWorld(drag.client.x, drag.client.y);
    if (isChip(part.kind)) {
      // A chip only fits across the gap: R turns it round, 180°.
      const turned = (part.legs[0].startsWith('e') ? 1 : 0) ^ (drag.rot % 2);
      drag.legs = snapTimer({ x: p.x - drag.offset.x, y: p.y - drag.offset.y }, turned === 1, this.boards());
      return;
    }
    const a0 = holePos(part.legs[0]);
    const b0 = holePos(part.legs[1]);
    drag.legs = snapLegs({ x: p.x - drag.offset.x, y: p.y - drag.offset.y }, rotate({ x: b0.x - a0.x, y: b0.y - a0.y }, drag.rot), 14, this.boards());
  }

  /**
   * A press right on a free hole that a jumper merely lies across starts a new wire there when the
   * pointer drags, instead of grabbing the jumper; a plain tap there still selects the jumper (its
   * ends and the rest of its length grab it as usual).
   */
  private freeHoleUnderWire(partEl: Element, p: Point): boolean {
    if (!partEl.classList.contains('wire') || !this.state) return false;
    const hole = this.holeAt(p.x, p.y, 5);
    return hole !== null && !occupiedHoles(this.state.circuit).has(hole);
  }

  /** R or Space while dragging a part turns it 90° clockwise. */
  private readonly onKey = (e: KeyboardEvent): void => {
    const drag = this.drag;
    if (!drag || (drag.t !== 'part' && drag.t !== 'new') || e.repeat) return;
    if (e.key !== 'r' && e.key !== 'R' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    drag.rot = (drag.rot + 1) % 4;
    if (drag.t === 'new') {
      if (drag.moved) this.placeNew(drag);
      return;
    }
    const part = this.state?.circuit.parts.find((x) => x.id === drag.id);
    if (!part) return;
    this.releaseButton(drag);
    drag.moved = true;
    this.placePart(drag, part);
    this.renderParts();
    this.renderHighlights();
  };

  /** A push button held down by the pointer lets go once the player starts moving it instead. */
  private releaseButton(drag: Extract<Drag, { t: 'part' }>): void {
    if (!drag.pressed) return;
    drag.pressed = false;
    this.actions.pressButton(drag.id, false);
  }

  // ---------------------------------------------------------------- input

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.state || this.drag || e.button !== 0) return;
    const target = e.target as Element;
    const p = this.pz.toWorld(e.clientX, e.clientY);
    const touch = e.pointerType !== 'mouse';
    const start = { x: e.clientX, y: e.clientY };
    const legEl = target.closest('[data-leg]');
    const partEl = target.closest('[data-part-id]');
    const dialEl = target.closest('[data-dial]');
    const probeEl = target.closest('[data-probe]');
    const knobEl = target.closest('[data-scope]');
    const cursorEl = target.closest('[data-cursor]');
    const mcuEl = target.closest('[data-mcu]');

    if (mcuEl) {
      this.actions.mcu(mcuEl.getAttribute('data-mcu') as 'usb' | 'reset');
      e.preventDefault();
      return;
    }
    if (dialEl) {
      this.actions.setMeterMode(dialEl.getAttribute('data-dial') as MeterMode);
      e.preventDefault();
      return;
    }
    if (knobEl) {
      this.actions.scopeCommand(knobEl.getAttribute('data-scope') as ScopeCommand);
      e.preventDefault();
      return;
    }
    const scope = this.state.scope;
    if (!probeEl && scope && scope.cursors !== 'off' && (cursorEl || onDsoScreen(p))) {
      // Grab a cursor line, or the nearer one of the pair and bring it here.
      const at = screenDivs(p);
      const pair: [CursorId, CursorId] = scope.cursors === 'time' ? ['x1', 'x2'] : ['y1', 'y2'];
      const coord = scope.cursors === 'time' ? at.x : at.y;
      const id = (cursorEl?.getAttribute('data-cursor') as CursorId | null) ?? (Math.abs(scope[pair[0]] - coord) <= Math.abs(scope[pair[1]] - coord) ? pair[0] : pair[1]);
      this.drag = { t: 'cursor', id, pointerId: e.pointerId, touch, start, moved: true };
      if (!cursorEl) this.actions.moveCursor(id, coord);
      this.svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (probeEl && this.state.meter) {
      const which = probeEl.getAttribute('data-probe') as 'red' | 'black';
      const tip = probeTip(this.state.meter[which]);
      // Keep the grab point under the pointer: the tip stays where it was relative to it.
      const offset = { x: p.x - tip.x, y: p.y - tip.y };
      this.drag = { t: 'probe', which, pointerId: e.pointerId, touch, start, offset, moved: false, pos: this.state.meter[which] };
    } else if (legEl) {
      const id = legEl.getAttribute('data-for')!;
      const leg = Number(legEl.getAttribute('data-leg')) as 0 | 1;
      this.drag = { t: 'leg', id, leg, pointerId: e.pointerId, touch, start, moved: false, legs: null };
    } else if (partEl && partEl.getAttribute('data-part-id') !== BATTERY_ID && !this.freeHoleUnderWire(partEl, p)) {
      const id = partEl.getAttribute('data-part-id')!;
      const part = this.state.circuit.parts.find((x) => x.id === id);
      if (!part) return;
      const m = partCentre(part);
      // A push button conducts while it is held.
      const pressed = part.kind === 'button' && !part.burnt;
      this.drag = { t: 'part', id, pointerId: e.pointerId, touch, start, offset: { x: p.x - m.x, y: p.y - m.y }, moved: false, legs: null, rot: 0, client: start, pressed };
      this.svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      if (pressed) this.actions.pressButton(id, true);
      return;
    } else {
      const hole = this.holeAt(p.x, p.y, touch ? 9 : 8);
      if (!hole) return; // let PanZoom pan
      if (occupiedHoles(this.state.circuit).has(hole)) return;
      const under = partEl?.classList.contains('wire') ? (partEl.getAttribute('data-part-id') ?? undefined) : undefined;
      this.drag = { t: 'wire', from: hole, pointerId: e.pointerId, touch, start, moved: false, to: null, end: p, under };
    }
    this.svg.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  private readonly onMove = (e: PointerEvent): void => {
    const state = this.state;
    if (!state) return;
    const drag = this.drag;
    const p = this.pz.toWorld(e.clientX, e.clientY);

    if (!drag || drag.t === 'new') {
      if (e.pointerType === 'mouse' && !this.pz.isGesturing()) {
        const hole = this.holeAt(p.x, p.y, 8);
        if (hole !== this.hoverHole) {
          this.hoverHole = hole;
          this.renderHighlights();
        }
      }
      return;
    }
    if (e.pointerId !== drag.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.start.x, e.clientY - drag.start.y) < 5) return;
    drag.moved = true;

    if (drag.t === 'cursor') {
      const at = screenDivs(p);
      this.actions.moveCursor(drag.id, drag.id[0] === 'x' ? at.x : at.y);
      return;
    }
    if (drag.t === 'probe') {
      const tip = { x: p.x - drag.offset.x, y: p.y - drag.offset.y };
      const hole = this.holeAt(tip.x, tip.y, 12);
      const before = 'hole' in drag.pos ? drag.pos.hole : null;
      drag.pos = hole ? { hole } : { park: tip };
      // Probes measure live while they slide from hole to hole.
      if (hole !== before && (hole || before)) this.actions.moveProbe(drag.which, drag.pos);
      else this.renderParts();
      if (drag.touch) this.showLoupe(e.clientX, e.clientY, tip);
      this.renderHighlights();
      return;
    } else if (drag.t === 'part') {
      const part = state.circuit.parts.find((x) => x.id === drag.id)!;
      this.releaseButton(drag);
      drag.client = { x: e.clientX, y: e.clientY };
      this.placePart(drag, part);
    } else if (drag.t === 'leg') {
      const part = state.circuit.parts.find((x) => x.id === drag.id)!;
      const hole = part.kind === 'wire' ? this.holeAt(p.x, p.y, 14) : nearestHole(p.x, p.y, 14, this.boards());
      if (hole) {
        const legs: [HoleId, HoleId] = [...part.legs];
        legs[drag.leg] = hole;
        drag.legs = legs;
      } else drag.legs = null;
    } else {
      drag.to = this.holeAt(p.x, p.y, 10);
      drag.end = p;
    }
    if (drag.touch) this.showLoupe(e.clientX, e.clientY, p);
    this.renderParts();
    this.renderHighlights();
  };

  private readonly onUp = (e: PointerEvent): void => {
    const drag = this.drag;
    const state = this.state;
    if (!drag || drag.t === 'new' || e.pointerId !== drag.pointerId || !state) return;
    this.drag = null;
    this.hideLoupe();

    if (drag.t === 'probe') {
      if (drag.moved) this.actions.moveProbe(drag.which, drag.pos);
      else this.renderParts();
      return;
    }
    if (drag.t === 'cursor') return;

    if (!drag.moved) {
      if (drag.t === 'wire' && drag.under) {
        // A tap on a jumper, even right over a hole it lies across, selects the jumper.
        this.pinnedHole = null;
        this.actions.select(drag.under);
      } else if (drag.t === 'wire') {
        // Tapping a hole shows what it is connected to.
        this.pinnedHole = this.pinnedHole === drag.from ? null : drag.from;
        this.actions.select(null);
      } else {
        this.pinnedHole = null;
        this.actions.select(drag.id);
        if (drag.t === 'part') {
          this.releaseButton(drag);
          const part = state.circuit.parts.find((x) => x.id === drag.id);
          // Tapping a slide switch flips it.
          if (part?.kind === 'switch' || part?.kind === 'spdt') this.actions.toggleSwitch(part.id);
        }
      }
      this.renderParts();
      this.renderHighlights();
      return;
    }

    if (drag.t === 'wire') {
      if (drag.to && legsValid(state.circuit, 'wire', [drag.from, drag.to])) this.actions.addWire(drag.from, drag.to);
      else this.rejected(drag.to !== null);
    } else {
      const part = state.circuit.parts.find((x) => x.id === drag.id)!;
      if (drag.legs && legsValid(state.circuit, part.kind, drag.legs, part.id)) {
        this.actions.moveLegs(part.id, drag.legs);
        this.actions.select(part.id);
      } else {
        if (drag.t === 'part' && !drag.legs && this.onUno(drag.client)) this.notOnUno();
        this.rejected(drag.legs !== null, part.kind, drag.t === 'leg');
      }
    }
  };

  private readonly onCancel = (e: PointerEvent): void => {
    if (this.drag && this.drag.t !== 'new' && this.drag.pointerId === e.pointerId) this.cancelDrag();
  };

  private readonly onOver = (e: PointerEvent): void => {
    if (this.drag || e.pointerType !== 'mouse') return;
    const partEl = (e.target as Element).closest('[data-part-id]');
    this.actions.hover(partEl?.getAttribute('data-part-id') ?? null);
  };

  private rejected(overHole: boolean, kind?: PartKind, legOnly = false): void {
    if (overHole) {
      if (legOnly && kind === 'led') this.actions.notify(t('LED legs are short: keep them 1–3 holes apart, in free holes.', 'LED má krátké nožičky: dej je 1–3 otvory od sebe, do volných otvorů.'));
      else if (legOnly && kind === 'resistor') this.actions.notify(t('Resistor legs reach 3–8 holes apart, into free holes.', 'Nožičky rezistoru dosáhnou 3–8 otvorů od sebe, do volných otvorů.'));
      else if (kind === 'rgb') this.actions.notify(t('All four RGB LED pins need free holes in one straight row.', 'Všechny čtyři vývody RGB LED potřebují volné otvory v jedné rovné řadě.'));
      else if (kind === 'relay') this.actions.notify(t('All four relay pins need free holes in one straight row.', 'Všechny čtyři vývody relé potřebují volné otvory v jedné rovné řadě.'));
      else if (kind === 'npn' || kind === 'pnp' || kind === 'fet') this.actions.notify(t('All three transistor pins need free holes side by side in one row.', 'Všechny tři vývody tranzistoru potřebují volné otvory vedle sebe v jedné řadě.'));
      else if (kind === 'spdt') this.actions.notify(t('All three switch pins need free holes side by side in one row.', 'Všechny tři vývody přepínače potřebují volné otvory vedle sebe v jedné řadě.'));
      else if (kind === 'pot') this.actions.notify(t('All three pot pins need free holes side by side in one row.', 'Všechny tři vývody potenciometru potřebují volné otvory vedle sebe v jedné řadě.'));
      else if (legOnly && (kind === 'switch' || kind === 'button')) this.actions.notify(t('Its pins are stiff: keep them 1–3 holes apart, in free holes.', 'Vývody jsou tuhé: dej je 1–3 otvory od sebe, do volných otvorů.'));
      else this.actions.notify(t('That spot is taken or out of reach.', 'To místo je obsazené nebo mimo dosah.'));
    }
    this.renderParts();
    this.renderHighlights();
  }

  private cancelDrag(): void {
    if (this.drag?.t === 'part') this.releaseButton(this.drag);
    this.drag = null;
    this.hideLoupe();
    this.renderParts();
    this.renderHighlights();
  }

  private showLoupe(clientX: number, clientY: number, world: Point): void {
    const host = this.el.getBoundingClientRect();
    const size = 132;
    const span = 64;
    this.loupeSvg.setAttribute('viewBox', `${world.x - span / 2} ${world.y - span / 2} ${span} ${span}`);
    const left = Math.min(Math.max(clientX - host.left - size / 2, 4), host.width - size - 4);
    const top = Math.max(clientY - host.top - size - 56, 4);
    this.loupe.style.transform = `translate(${left}px, ${top}px)`;
    this.loupe.hidden = false;
  }

  private hideLoupe(): void {
    this.loupe.hidden = true;
  }

  // ---------------------------------------------------------------- drawing

  private preview(): Preview | null {
    const state = this.state;
    const drag = this.drag;
    if (!state || !drag || !drag.moved) return null;
    if (drag.t === 'new') {
      if (!drag.legs) return null;
      const { kind, ohms, unmarked, ledColor, smd, uf, ratedV, model, fet } = drag.spec;
      const part: Part = { id: '__new', kind, label: '', legs: drag.legs, ohms, unmarked, ledColor, smd, uf, ratedV, model, fet };
      return { part, valid: legsValid(state.circuit, kind, drag.legs) };
    }
    if (drag.t === 'probe' || drag.t === 'cursor') return null;
    if (drag.t === 'wire') {
      const to = drag.to ?? drag.from;
      const part: Part = { id: '__wire', kind: 'wire', label: '', legs: [drag.from, to], color: '#2856C4' };
      const valid = drag.to !== null && legsValid(state.circuit, 'wire', [drag.from, drag.to]);
      return { part, valid, looseEnd: drag.to ? undefined : drag.end };
    }
    const orig = state.circuit.parts.find((x) => x.id === drag.id);
    if (!orig) return null;
    if (!drag.legs) return { part: orig, valid: false };
    return { part: { ...orig, legs: drag.legs }, valid: legsValid(state.circuit, orig.kind, drag.legs, orig.id) };
  }

  private renderParts(): void {
    const state = this.state;
    if (!state) return;
    clear(this.partsLayer);
    clear(this.glowLayer);
    clear(this.labelsLayer);

    const preview = this.preview();
    const drag = this.drag;
    const { circuit, sim } = state;

    this.renderMcu();
    this.partsLayer.append(drawBattery(circuit.battery, sim, state.selectedId === BATTERY_ID || state.hoverId === BATTERY_ID));

    // Wires under components, like on a real board.
    const ordered = [...circuit.parts].sort((a, b) => Number(b.kind === 'wire') - Number(a.kind === 'wire'));
    for (const part of ordered) {
      const isDragged = preview && preview.part.id === part.id;
      const shown = isDragged ? preview.part : part;
      const g = drawPart(shown, {
        selected: state.selectedId === part.id,
        hovered: state.hoverId === part.id,
        ghost: Boolean(isDragged),
        invalid: Boolean(isDragged && !preview.valid),
        hot: sim.hotResistors.has(part.id) || Boolean(sim.regs.get(part.id)?.hot) || sim.regs.get(part.id)?.mode === 'shutdown' || fetHot(part, sim),
        ledCurrent: sim.current.get(part.id) ?? 0,
        glow: part.kind === 'lamp' ? lampGlow(sim.lamps.get(part.id)?.power ?? 0) : 0,
        spin: part.kind === 'motor' && !part.burnt ? Math.sign(sim.current.get(part.id) ?? 0) * motorSpeed(sim.current.get(part.id) ?? 0) : 0,
        rgb: rgbCurrents(sim, part.id),
        burnt: Boolean(part.burnt),
      });
      this.partsLayer.append(g);

      if (part.kind === 'led' && !isDragged) {
        const i = sim.current.get(part.id) ?? 0;
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        if (i >= LED_MODEL.dimA && !part.burnt) this.glowLayer.append(drawGlow(c, i, part.ledColor ?? 'red'));
        if (Math.abs(i) >= LED_MODEL.dimA && !state.hideCurrents) this.labelsLayer.append(tag(c.x, c.y - 30, formatAmps(i), i > LED_MODEL.maxA ? 'warn' : ''));
      }
      if (part.kind === 'rgb' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const cur = rgbCurrents(sim, part.id);
        if (!part.burnt && Math.max(...cur) >= LED_MODEL.dimA) this.glowLayer.append(drawMixedGlow(part.id, c, cur));
        const shown = cur.map((i, k) => (i >= LED_MODEL.dimA ? `${'RGB'[k]} ${(i * 1000).toFixed(1)}` : '')).filter(Boolean);
        if (shown.length && !state.hideCurrents) this.labelsLayer.append(tag(c.x, c.y - 32, `${shown.join(' · ')} mA`, cur.some((i) => i > LED_MODEL.maxA) ? 'warn' : ''));
      }
      if ((part.kind === 'npn' || part.kind === 'pnp') && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const tr = sim.transistors.get(part.id);
        if (tr && Math.abs(tr.ic) >= 1e-5 && !state.hideCurrents) {
          this.labelsLayer.append(tag(c.x, c.y - 48, `Ic ${formatAmps(tr.ic)} · Ib ${formatAmps(tr.ib)}`, tr.power > NPN.maxW ? 'warn' : ''));
        }
      }
      if (part.kind === 'fet' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const f = sim.fets.get(part.id);
        const m = fetSpec(part);
        const warm = Boolean(f && (f.power > m.maxW || Math.abs(f.id) > m.maxA));
        if (f && Math.abs(f.id) >= 1e-5 && !state.hideCurrents) this.labelsLayer.append(tag(c.x, c.y - 48, `Id ${formatAmps(Math.abs(f.id))}${warm ? t(` · hot, ${formatWatts(f.power)}`, ` · horký, ${formatWatts(f.power)}`) : ''}`, warm ? 'warn' : ''));
        const floating = f?.floating && !part.burnt ? t(' · gate floating', ' · gate plave') : '';
        this.labelsLayer.append(tag(c.x, c.y + (m.to220 ? 26 : 24), `${part.label} ${fetModel(part)}${floating}`, floating ? 'warn' : 'muted'));
      }
      if (part.kind === 'capacitor' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const rating = part.ratedV && !part.film ? ` ${part.ratedV} V` : '';
        // A charged capacitor shows what it holds (the views print no currents in measuring challenges).
        const held = !state.hideCurrents && Math.abs(part.vC ?? 0) >= 0.05 ? ` · ${(part.vC ?? 0).toFixed(1)} V` : '';
        this.labelsLayer.append(tag(c.x, c.y + 24, `${part.label} ${formatFarads(part.uf ?? 0)}${rating}${part.film ? '' : held}`, 'muted'));
      }
      if (part.kind === 'motor' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const i = sim.current.get(part.id) ?? 0;
        const now = Math.abs(i) >= 1e-4 && !state.hideCurrents ? ` · ${formatAmps(Math.abs(i))}` : '';
        this.labelsLayer.append(tag(c.x, c.y + 30, t(`${part.label} motor${now}`, `${part.label} motor${now}`), 'muted'));
      }
      if (part.kind === 'inductor' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        this.labelsLayer.append(tag(c.x, c.y + 26, `${part.label} 100 mH`, 'muted'));
      }
      if ((part.kind === 'diode' || part.kind === 'zener') && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        this.labelsLayer.append(tag(c.x, c.y + 22, `${part.label} ${part.kind === 'zener' ? '5.1 V' : '1N4001'}`, 'muted'));
      }
      if (part.kind === 'timer' && !isDragged) {
        const c = partCentre(part);
        const out = part.burnt ? t('burnt', 'spálený') : part.timer === 'high' ? t('OUT high', 'výstup vysoko') : part.timer === 'low' ? t('OUT low', 'výstup nízko') : t('off', 'vypnutý');
        this.labelsLayer.append(tag(c.x, c.y + 58, `${part.label} 555 · ${out}`, part.timer === 'high' ? '' : 'muted'));
      }
      if (part.kind === 'transformer' && !isDragged) {
        const c = partCentre(part);
        // On DC the primary is just copper: show what it draws, and warn when that heats it.
        const ip = Math.abs(sim.current.get(part.id) ?? 0);
        const dc = !state.circuit.battery.ac && ip >= 1e-3 && !state.hideCurrents;
        const hot = dc && ip > TRANSFORMER.hotA;
        const now = dc ? ` · ${formatAmps(ip)}${hot ? t(' · hot!', ' · hřeje!') : ''}` : '';
        this.labelsLayer.append(tag(c.x, c.y + 58, t(`${part.label} transformer ${formatTurns(part.turns ?? 1)}${now}`, `${part.label} transformátor ${formatTurns(part.turns ?? 1)}${now}`), hot ? 'warn' : 'muted'));
      }
      if (part.kind === 'pot' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const tagText = `${part.label} ${formatOhms(part.ohms ?? POT.defaultOhms)} · ${Math.round((part.pos ?? 0.5) * 100)} %`;
        this.labelsLayer.append(tag(c.x, c.y + 26, tagText, sim.hotResistors.has(part.id) ? 'warn' : 'muted'));
      }
      if (part.kind === 'reg' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const r = sim.regs.get(part.id);
        const what = !r || part.burnt ? '' : r.mode === 'shutdown' ? t(' · TOO HOT: shut down', ' · PŘEHŘÁTÝ: vypnul se') : r.hot ? t(` · hot, ${formatWatts(r.power)}`, ` · horký, ${formatWatts(r.power)}`) : r.mode === 'drop' ? t(' · dropout', ' · mimo regulaci (dropout)') : r.mode === 'limit' ? t(' · current limit', ' · proudové omezení') : '';
        this.labelsLayer.append(tag(c.x, c.y + 26, `${part.label} ${part.model ?? 'LM7805'}${part.heatsink ? t(' + heatsink', ' + chladič') : ''}${what}`, what && r?.mode !== 'drop' ? 'warn' : 'muted'));
      }
      if (part.kind === 'lamp' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const l = sim.lamps.get(part.id);
        const k = part.burnt ? 0 : lampGlow(l?.power ?? 0);
        if (k > 0) this.glowLayer.append(drawGlow(c, 0.002 + 0.013 * k, 'yellow'));
        const now = l && Math.abs(l.i) >= 1e-4 && !state.hideCurrents ? ` · ${formatAmps(Math.abs(l.i))}` : '';
        this.labelsLayer.append(tag(c.x, c.y + 24, t(`${part.label} 6 V lamp${now}`, `${part.label} žárovka 6 V${now}`), (l?.power ?? 0) > LAMP.volts * LAMP.amps * 1.2 ? 'warn' : 'muted'));
      }
      if (part.kind === 'ldr' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        this.labelsLayer.append(tag(c.x, c.y + 24, `${part.label} LDR · ${LIGHT_NAMES[part.light ?? 'room']}`, sim.hotResistors.has(part.id) ? 'warn' : 'muted'));
      }
      if (part.kind === 'resistor' && !isDragged) {
        const c = midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
        const value = part.smd ? `SMD ${part.unmarked}` : part.unmarked ? `· ${part.unmarked}` : formatOhms(part.ohms ?? 0);
        this.labelsLayer.append(tag(c.x, c.y + 24, `${part.label} ${value}`, sim.hotResistors.has(part.id) ? 'warn' : 'muted'));
      }
    }

    if (preview && !circuit.parts.some((p) => p.id === preview.part.id)) {
      if (preview.looseEnd) {
        const a = holePos(preview.part.legs[0]);
        this.partsLayer.append(
          s('line', { class: 'wire-draft', x1: a.x, y1: a.y, x2: preview.looseEnd.x, y2: preview.looseEnd.y }),
        );
      } else {
        this.partsLayer.append(
          drawPart(preview.part, { selected: false, hovered: false, ghost: true, invalid: !preview.valid, hot: false, ledCurrent: 0, rgb: [0, 0, 0], burnt: false }),
        );
      }
    }

    const now = performance.now();
    this.flashes = this.flashes.filter((f) => f.until > now);
    for (const f of this.flashes) {
      const part = circuit.parts.find((p) => p.id === f.id && p.kind === 'led' && !p.burnt);
      if (part) this.glowLayer.append(drawGlow(midpoint(holePos(part.legs[0]), holePos(part.legs[1])), 0.02, part.ledColor ?? 'red'));
    }
    this.smoke = this.smoke.filter((sm) => sm.until > now);
    for (const sm of this.smoke) this.labelsLayer.append(drawSmoke(sm.at));
    for (const id of sim.hotResistors) {
      const part = circuit.parts.find((p) => p.id === id);
      if (part) this.labelsLayer.append(drawSmoke(midpoint(holePos(part.legs[0]), holePos(part.legs[1])), true));
    }

    clear(this.meterLayer);
    const meter = state.meter;
    if (meter) {
      const posOf = (which: 'red' | 'black'): ProbePos => (drag?.t === 'probe' && drag.which === which ? drag.pos : meter[which]);
      // Leads run under the meter into its jacks; probes lie on top. The dragged probe is drawn last.
      const order: ('red' | 'black')[] = drag?.t === 'probe' && drag.which === 'black' ? ['red', 'black'] : ['black', 'red'];
      const bench = this.opts.scope?.bench && state.scope;
      const tracer = this.opts.tracer && state.tracer;
      const frame = bench || tracer ? DSO_FRAME : METER_FRAME;
      for (const which of order) this.meterLayer.append(drawLead(which, posOf(which), frame));
      this.meterLayer.append(
        state.bode
          ? drawBodeBody(state.bode.points, state.bode.hz, state.bode.gain)
          : tracer
          ? drawTracerBody(tracer)
          : bench
          ? drawDsoBody(sim.scope, state.circuit.battery.ac?.hz, state.scope!, state.roll ?? null)
          : this.opts.scope
            ? drawScopeBody(sim.scope, { single: this.opts.scope.single, capture: state.capture ?? null, roll: state.roll ?? null, hz: state.circuit.battery.ac?.hz })
            : drawMeterBody(meter, sim.meter),
      );
      for (const which of order) this.meterLayer.append(drawPlug(which, frame));
      for (const which of order) this.meterLayer.append(drawProbe(which, posOf(which), drag?.t === 'probe' && drag.which === which));
    }
  }

  /** Drawn again only when something on it changes: buttons redrawn under a finger would lose it. */
  private renderMcu(): void {
    const { circuit, sim } = this.state!;
    const b = circuit.mcu;
    const st = sim.mcu;
    const key = b ? JSON.stringify([b.usb, b.dead, isOn(st?.mode), (st?.pins.D13.v ?? 0) > 2.5, Object.entries(st?.pins ?? {}).filter(([, p]) => Math.abs(p.i) > 0.008).map(([k]) => k)]) : '';
    if (key === this.mcuKey) return;
    this.mcuKey = key;
    this.mcuLayer.replaceChildren(...(b ? [drawUsb(b), drawUno(b, st)] : []));
  }

  /** The name of the socket under the pointer, readable however far the view is zoomed out. */
  private tagSocket(hole: HoleId | null): void {
    this.svg.querySelector('.socket-tag')?.remove();
    const q = hole && this.hasMcu ? socketOf(hole) : undefined;
    const scale = this.svg.getScreenCTM()?.a;
    if (!q || !scale) return;
    const k = 1 / scale;
    const text = /^\d+$/.test(q.label) ? `pin ${q.label}` : q.label;
    const w = (text.length * 9 + 14) * k;
    const top = q.y < UNO.y + UNO.h / 2 ? q.y - 38 * k : q.y + 14 * k;
    this.labelsLayer.parentNode!.append(s('g', { class: 'socket-tag' }, s('rect', { x: q.x - w / 2, y: top, width: w, height: 24 * k, rx: 5 * k }), s('text', { x: q.x, y: top + 17 * k, 'text-anchor': 'middle', 'font-size': 15 * k }, text)));
  }

  private renderHighlights(): void {
    const state = this.state;
    clear(this.highlightLayer);
    if (!state) return;
    const holes = new Set<HoleId>();
    const drag = this.drag;
    const preview = this.preview();
    if (drag?.t === 'probe' && 'hole' in drag.pos) holes.add(drag.pos.hole);
    if (drag && preview) {
      const legs = drag.t === 'leg' ? [preview.part.legs[drag.leg]] : preview.part.legs;
      for (const l of legs) holes.add(l);
    }
    const focus = drag ? null : (this.hoverHole ?? this.pinnedHole);
    if (focus) {
      // What the board is meant to connect: a hidden broken wire stays hidden (find it with the meter).
      const nl = buildNetlist(state.circuit, true);
      for (const hole of nl.holesOnNet(nl.netOfHole(focus))) holes.add(hole);
    }
    const bad = Boolean(preview && !preview.valid);
    for (const hole of holes) {
      const p = holePos(hole);
      this.highlightLayer.append(
        s('rect', { class: bad ? 'hole-hl bad' : 'hole-hl', x: p.x - 6, y: p.y - 6, width: 12, height: 12, rx: 2.5 }),
      );
    }
    this.tagSocket(drag?.t === 'wire' ? (drag.to ?? drag.from) : drag?.t === 'leg' ? (preview?.part.legs[drag.leg] ?? null) : drag?.t === 'probe' ? ('hole' in drag.pos ? drag.pos.hole : null) : focus);
  }
}

// ------------------------------------------------------------------ static board

function buildDefs(): SVGDefsElement {
  const stop = (offset: string, cls: string): SVGStopElement => s('stop', { offset, class: cls });
  return s(
    'defs',
    {},
    s('pattern', { id: 'bb-holes', x: 0, y: 0, width: PITCH, height: PITCH, patternUnits: 'userSpaceOnUse' },
      s('rect', { class: 'bb-hole', x: 5.5, y: 5.5, width: 7, height: 7, rx: 1 }),
      s('rect', { class: 'bb-hole-deep', x: 6.5, y: 6.5, width: 5, height: 2 }),
    ),
    s('linearGradient', { id: 'bb-board-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, stop('0', 'bb-board-top'), stop('1', 'bb-board-bot')),
    s('linearGradient', { id: 'bb-res', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: '0', 'stop-color': '#F0D9A8' }),
      s('stop', { offset: '0.5', 'stop-color': '#D9B77A' }),
      s('stop', { offset: '1', 'stop-color': '#A9834E' }),
    ),
    s('linearGradient', { id: 'bb-lead', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: '0', 'stop-color': '#EDEDED' }),
      s('stop', { offset: '1', 'stop-color': '#8E8E8E' }),
    ),
    s('linearGradient', { id: 'bb-batt', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: '0', 'stop-color': '#3A3A3A' }),
      s('stop', { offset: '1', 'stop-color': '#161616' }),
    ),
    s('radialGradient', { id: 'bb-glow', cx: 0.5, cy: 0.5, r: 0.5 }, stop('0', 'glow-in'), stop('1', 'glow-out')),
    ...(['yellow', 'green', 'blue'] as const).map((c) =>
      s('radialGradient', { id: `bb-glow-${c}`, cx: 0.5, cy: 0.5, r: 0.5 }, stop('0', `glow-in ${c}`), stop('1', `glow-out ${c}`)),
    ),
    ...(['yellow', 'green', 'blue'] as const).flatMap((c) => {
      const [hi, mid, lo, offHi, offMid, offLo] = {
        yellow: ['#FFFBE0', '#FFD21F', '#A87F00', '#E3D08A', '#9C7F14', '#4F3F06'],
        green: ['#E2FFE6', '#35D35A', '#137A2A', '#8FD09A', '#1F7A33', '#0D3F18'],
        blue: ['#E2ECFF', '#3B7DFF', '#123E9E', '#8CA9DD', '#1F4392', '#0C2253'],
      }[c];
      return [
        s('radialGradient', { id: `bb-led-on-${c}`, cx: 0.38, cy: 0.35, r: 0.7 },
          s('stop', { offset: '0', 'stop-color': hi }), s('stop', { offset: '0.35', 'stop-color': mid }), s('stop', { offset: '1', 'stop-color': lo })),
        s('radialGradient', { id: `bb-led-off-${c}`, cx: 0.38, cy: 0.35, r: 0.7 },
          s('stop', { offset: '0', 'stop-color': offHi }), s('stop', { offset: '0.4', 'stop-color': offMid }), s('stop', { offset: '1', 'stop-color': offLo })),
      ];
    }),
    s('radialGradient', { id: 'bb-led-on', cx: 0.38, cy: 0.35, r: 0.7 },
      s('stop', { offset: '0', 'stop-color': '#FFE4DC' }),
      s('stop', { offset: '0.35', 'stop-color': '#FF4A35' }),
      s('stop', { offset: '1', 'stop-color': '#A3160C' }),
    ),
    s('radialGradient', { id: 'bb-led-off', cx: 0.38, cy: 0.35, r: 0.7 },
      s('stop', { offset: '0', 'stop-color': '#D88A80' }),
      s('stop', { offset: '0.4', 'stop-color': '#9A2219' }),
      s('stop', { offset: '1', 'stop-color': '#5A0F09' }),
    ),
    s('radialGradient', { id: 'bb-led-burnt', cx: 0.4, cy: 0.4, r: 0.7 },
      s('stop', { offset: '0', 'stop-color': '#5A4A44' }),
      s('stop', { offset: '1', 'stop-color': '#1E1714' }),
    ),
    s('filter', { id: 'bb-shadow', x: '-30%', y: '-30%', width: '160%', height: '160%' },
      s('feDropShadow', { dx: 1.5, dy: 3, stdDeviation: 2.5, 'flood-color': '#000', 'flood-opacity': 0.35 }),
    ),
  );
}

/** Board number `k` (0 = the first), drawn to the right of the ones before it. */
function buildBoard(k: number): SVGGElement {
  const g = s('g', { class: 'bb-board-layer', transform: k ? `translate(${k * BOARD_STEP} 0)` : null });
  g.append(
    s('rect', { class: 'bb-board', x: BOARD.x, y: BOARD.y, width: BOARD.w, height: BOARD.h, rx: 8, filter: 'url(#bb-shadow)' }),
    s('line', { class: 'rail-plus', x1: 54, y1: 68, x2: 594, y2: 68 }),
    s('line', { class: 'rail-minus', x1: 54, y1: 112, x2: 594, y2: 112 }),
    s('line', { class: 'rail-minus', x1: 54, y1: 356, x2: 594, y2: 356 }),
    s('line', { class: 'rail-plus', x1: 54, y1: 400, x2: 594, y2: 400 }),
    s('rect', { x: 54, y: 72, width: COLS * PITCH, height: 36, fill: 'url(#bb-holes)' }),
    s('rect', { x: 54, y: 126, width: COLS * PITCH, height: 90, fill: 'url(#bb-holes)' }),
    s('rect', { x: 54, y: 252, width: COLS * PITCH, height: 90, fill: 'url(#bb-holes)' }),
    s('rect', { x: 54, y: 360, width: COLS * PITCH, height: 36, fill: 'url(#bb-holes)' }),
    s('rect', { class: 'bb-channel', x: 40, y: 228, width: 580, height: 12 }),
  );
  const labels = s('g', { class: 'bb-label' });
  for (const r of ['a', 'e', 'f', 'j'] as const) {
    labels.append(s('text', { x: 46, y: ROW_Y[r] + 3, 'text-anchor': 'middle' }, r));
  }
  // Later boards carry on the column numbers (board 2: 31–60), as the hole names do.
  for (const c of [1, 5, 10, 15, 20, 25, 30]) {
    labels.append(s('text', { x: colX(c), y: 124, 'text-anchor': 'middle' }, String(c + k * COLS)));
    labels.append(s('text', { x: colX(c), y: 350, 'text-anchor': 'middle' }, String(c + k * COLS)));
  }
  labels.append(
    s('text', { class: 'plus', x: 606, y: 85, 'text-anchor': 'middle' }, '+'),
    s('text', { class: 'minus', x: 606, y: 103, 'text-anchor': 'middle' }, '−'),
    s('text', { class: 'minus', x: 606, y: 373, 'text-anchor': 'middle' }, '−'),
    s('text', { class: 'plus', x: 606, y: 391, 'text-anchor': 'middle' }, '+'),
  );
  g.append(labels);
  return g;
}

// ------------------------------------------------------------------ parts

interface DrawOpts {
  selected: boolean;
  hovered: boolean;
  ghost: boolean;
  invalid: boolean;
  hot: boolean;
  ledCurrent: number;
  /** RGB LEDs: current of the red, green and blue junctions. */
  rgb: [number, number, number];
  burnt: boolean;
  /** Lamps: how brightly the filament glows, 0–1. */
  glow?: number;
  /** Motors: how fast it turns, −1…1 (negative: backwards). */
  spin?: number;
}

/** A lamp's brightness, 0–1: from first glow to full (its rated 0.3 W) and beyond. */
function lampGlow(power: number): number {
  return power < LAMP.glowW ? 0 : Math.min(1, (power - LAMP.glowW) / (LAMP.volts * LAMP.amps - LAMP.glowW));
}

/** A FET past its continuous rating: too hot to touch. */
function fetHot(part: Part, sim: SimResult): boolean {
  const f = part.kind === 'fet' ? sim.fets.get(part.id) : undefined;
  return Boolean(f && (f.power > fetSpec(part).maxW || Math.abs(f.id) > fetSpec(part).maxA));
}

function drawPart(part: Part, o: DrawOpts): SVGGElement {
  const a = holePos(part.legs[0]);
  const b = holePos(part.legs[1]);
  const cls = ['part', part.kind, o.selected && 'selected', o.hovered && 'hovered', o.ghost && 'ghost', o.invalid && 'invalid']
    .filter(Boolean)
    .join(' ');
  const g = s('g', { class: cls, 'data-part-id': part.id });
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const m = midpoint(a, b);

  if (part.kind === 'wire') {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const bow = Math.min(18, 6 + len * 0.08);
    const nx = -(b.y - a.y) / (len || 1);
    const ny = (b.x - a.x) / (len || 1);
    const d = `M${a.x} ${a.y} Q ${m.x + nx * bow} ${m.y + ny * bow - bow * 0.4} ${b.x} ${b.y}`;
    if (o.selected || o.hovered) g.append(s('path', { class: 'sel-wire', d }));
    g.append(
      s('path', { class: 'wire-body part-body', d, stroke: part.color ?? '#2856C4' }),
      s('path', { class: 'wire-shine', d }),
    );
  } else if (part.kind === 'resistor' && part.smd) {
    // A surface-mount chip on a little carrier board, so it fits the breadboard: only its code is printed.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -25, y: -14, width: 50, height: 28, rx: 6 }));
    body.append(
      s('rect', { class: 'smd-carrier', x: -21, y: -10, width: 42, height: 20, rx: 2, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('rect', { class: o.burnt ? 'res-charred' : 'smd-chip', x: -13, y: -6.5, width: 26, height: 13, rx: 1 }),
      s('rect', { class: 'smd-cap', x: -13, y: -6.5, width: 3, height: 13 }),
      s('rect', { class: 'smd-cap', x: 10, y: -6.5, width: 3, height: 13 }),
    );
    if (!o.burnt) body.append(s('text', { class: 'smd-code', x: 0, y: 3.2, 'text-anchor': 'middle', transform: Math.abs(angle) > 90 ? 'rotate(180)' : null }, part.unmarked ?? ''));
    g.append(body);
  } else if (part.kind === 'inductor') {
    // Drum-core choke lying on its side: copper winding between dark flanges.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -21, y: -16, width: 42, height: 32, rx: 8 }));
    body.append(
      s('rect', { class: 'ind-flange', x: -17, y: -12, width: 5, height: 24, rx: 1.5, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('rect', { class: o.burnt ? 'res-charred' : 'ind-wind', x: -12, y: -9.5, width: 24, height: 19 }),
      s('rect', { class: 'ind-flange', x: 12, y: -12, width: 5, height: 24, rx: 1.5 }),
    );
    if (!o.burnt) for (let x = -10; x <= 10; x += 3) body.append(s('line', { class: 'ind-turn', x1: x, y1: -9.5, x2: x + 1.5, y2: 9.5 }));
    g.append(body);
  } else if (part.kind === 'resistor') {
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -29, y: -13, width: 58, height: 26, rx: 12 }));
    if (o.hot) body.append(s('rect', { class: 'res-hot', x: -26, y: -11, width: 52, height: 22, rx: 11 }));
    body.append(s('rect', { class: o.burnt ? 'res-charred' : null, x: -22, y: -8, width: 44, height: 16, rx: 8, fill: o.burnt ? null : 'url(#bb-res)', filter: o.ghost ? null : 'url(#bb-shadow)' }));
    if (o.burnt) {
      body.append(s('path', { class: 'led-crack', d: 'M-12 -6 L-6 0 L-9 6 M4 -7 L8 -1 L5 6' }));
    } else if (part.unmarked) {
      // Worn-off bands: faint smudges and a pencilled letter.
      for (const x of [-14, -7.5, -1, 11]) body.append(s('rect', { class: 'res-worn', x, y: -8, width: 4, height: 16 }));
      body.append(s('text', { class: 'res-letter', x: 0, y: 4, 'text-anchor': 'middle', transform: Math.abs(angle) > 90 ? 'rotate(180)' : null }, part.unmarked));
    } else {
      const bands = resistorBands(part.ohms ?? 100);
      const xs = [-14, -7.5, -1, 11];
      bands.forEach((band, i) => body.append(s('rect', { x: xs[i], y: -8, width: 4, height: 16, fill: band.color })));
    }
    g.append(body);
  } else if (part.kind === 'capacitor' && part.film) {
    // A boxed film capacitor from above: a yellow block across the leads, no polarity.
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -16, y: -10, width: 32, height: 20, rx: 5 }));
    body.append(s('rect', { class: o.burnt ? 'res-charred' : 'film-body', x: -12, y: -6, width: 24, height: 12, rx: 2, filter: o.ghost ? null : 'url(#bb-shadow)' }));
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-6 -5 L-2 0 L-5 5' }));
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }), body);
  } else if (part.kind === 'capacitor') {
    // Radial electrolytic seen from above: a blue can, the light stripe (marked −) over the − leg (legs[1]).
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('circle', { class: 'sel-outline', r: 15 }));
    body.append(
      s('circle', { class: o.burnt ? 'res-charred' : 'cap-body', r: 11, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('path', { class: 'cap-stripe', d: 'M4 -10.25 A11 11 0 0 1 4 10.25 Z' }),
      s('text', { class: 'cap-minus', x: 7.5, y: 3.5, 'text-anchor': 'middle' }, '−'),
    );
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-6 -6 L0 0 L-4 6' }));
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }), body);
  } else if (part.kind === 'diode' || part.kind === 'zener') {
    // Axial diode: the band marks the cathode (legs[1]). 1N4001: black epoxy, silver band; zener: orange glass, black band.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    const zener = part.kind === 'zener';
    const half = zener ? 11 : 13;
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -half - 5, y: -11, width: 2 * half + 10, height: 22, rx: 8 }));
    body.append(
      s('rect', { class: o.burnt ? 'res-charred' : zener ? 'zener-body' : 'diode-body', x: -half, y: zener ? -5 : -6.5, width: 2 * half, height: zener ? 10 : 13, rx: zener ? 4 : 2.5, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('rect', { class: zener ? 'zener-band' : 'diode-band', x: half - 8, y: zener ? -5 : -6.5, width: 4, height: zener ? 10 : 13 }),
    );
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-6 -5 L-2 0 L-5 5' }));
    g.append(body);
  } else if (part.kind === 'switch' || part.kind === 'button') {
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const len = Math.max(Math.hypot(b.x - a.x, b.y - a.y), PITCH);
    const body = s('g', { class: `part-body${part.closed ? ' closed' : ''}`, transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    const half = len / 2 + 9;
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -half - 4, y: -17, width: 2 * half + 8, height: 34, rx: 8 }));
    if (part.kind === 'switch') {
      // Slide switch: the knob sits on the ON side when closed.
      body.append(
        s('rect', { class: 'sw-case', x: -half, y: -12, width: 2 * half, height: 24, rx: 4, filter: o.ghost ? null : 'url(#bb-shadow)' }),
        s('rect', { class: 'sw-slot', x: -half + 6, y: -5, width: 2 * half - 12, height: 10, rx: 3 }),
        s('rect', { class: 'sw-knob', x: part.closed ? 0 : -half + 6, y: -7, width: half - 6, height: 14, rx: 2.5 }),
        s('text', { class: 'sw-text', x: half - 4, y: 10, 'text-anchor': 'end', transform: Math.abs(angle) > 90 ? `rotate(180 ${half / 2} 6)` : null }, part.closed ? 'ON' : ''),
      );
    } else {
      // Tactile push button seen from above: square case, round cap.
      // About a 6 mm tactile switch: it covers its own row, not the rows next to it.
      const side = 32;
      body.append(
        s('rect', { class: 'btn-case', x: -side / 2, y: -side / 2, width: side, height: side, rx: 3, filter: o.ghost ? null : 'url(#bb-shadow)' }),
        s('circle', { class: 'btn-cap', r: part.closed ? 8 : 9 }),
      );
      for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) body.append(s('circle', { class: 'btn-dot', cx: (cx * side) / 2.9, cy: (cy * side) / 2.9, r: 1.6 }));
    }
    g.append(body);
  } else if (part.kind === 'relay') {
    // A small sealed signal relay; its pins: coil, coil, COM, NO.
    const pins = pinsOf(part).map(holePos);
    const body = s('g', { class: `part-body relay-body${part.closed ? ' closed' : ''}`, transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    // Kept inside its own row, so wires can still start in the rows next to it.
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -43, y: -18, width: 86, height: 36, rx: 6 }));
    body.append(
      s('rect', { class: o.burnt ? 'relay-case burnt' : 'relay-case', x: -39, y: -15, width: 78, height: 30, rx: 3, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('text', { class: 'relay-text', x: -33, y: -4 }, 'RELAY 9V'),
      // Contact window: the lever lies flat when the contact is closed.
      s('rect', { class: 'relay-window', x: 8, y: -12, width: 26, height: 12, rx: 2 }),
      s('circle', { class: 'relay-contact', cx: 13, cy: -3, r: 1.6 }),
      s('circle', { class: 'relay-contact', cx: 29, cy: -3, r: 1.6 }),
      s('line', { class: 'relay-lever', x1: 13, y1: -3, x2: 29, y2: part.closed ? -3 : -9 }),
      s('text', { class: 'relay-pins', x: -18, y: 11, 'text-anchor': 'middle' }, t('coil', 'cívka')),
      s('text', { class: 'relay-pins', x: 9, y: 11, 'text-anchor': 'middle' }, 'COM'),
      s('text', { class: 'relay-pins', x: 27, y: 11, 'text-anchor': 'middle' }, 'NO'),
    );
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'pot') {
    // A trimmer potentiometer from above: pins 1, wiper, 3 in a row, a white rotor whose slot shows the wiper.
    const pins = pinsOf(part).map(holePos);
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -29, y: -17, width: 58, height: 34, rx: 6 }));
    // pos 0: the slot points at pin 1 (lower left), 1: at pin 3 (lower right), turning over the top.
    const th = ((225 - 270 * Math.min(1, Math.max(0, part.pos ?? 0.5))) * Math.PI) / 180;
    const ux = Math.cos(th);
    const uy = -Math.sin(th);
    body.append(
      s('rect', { class: o.burnt ? 'pot-case burnt' : 'pot-case', x: -25, y: -13, width: 50, height: 26, rx: 3, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('path', { class: 'pot-scale', d: 'M -8.5 8.5 A 12 12 0 1 1 8.5 8.5' }),
      s('circle', { class: 'pot-rotor', r: 9 }),
      s('line', { class: 'pot-slot', x1: -ux * 7, y1: -uy * 7, x2: ux * 7, y2: uy * 7 }),
      s('circle', { class: 'pot-tip', cx: ux * 6, cy: uy * 6, r: 1.6 }),
    );
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-20 -8 L-14 -2 L-17 5 M14 -9 L18 -3 L15 5' }));
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'reg' || (part.kind === 'fet' && fetSpec(part).to220)) {
    // A TO-220 regulator (or power MOSFET) standing up, seen from above: the black body, its metal tab behind, three legs in a row.
    const pins = pinsOf(part).map(holePos);
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -31, y: part.heatsink ? -30 : -21, width: 62, height: part.heatsink ? 44 : 35, rx: 6 }));
    if (part.heatsink) {
      body.append(s('rect', { class: 'reg-sink', x: -28, y: -27, width: 56, height: 14, rx: 1.5, filter: o.ghost ? null : 'url(#bb-shadow)' }));
      for (let k = -24; k <= 24; k += 6) body.append(s('line', { class: 'reg-fin', x1: k, y1: -26, x2: k, y2: -14 }));
    }
    body.append(
      s('rect', { class: 'reg-tab', x: -24, y: -17, width: 48, height: 8, rx: 1, filter: o.ghost || part.heatsink ? null : 'url(#bb-shadow)' }),
      s('rect', { class: o.burnt ? 'reg-case burnt' : `reg-case${o.hot ? ' hot' : ''}`, x: -25, y: -10, width: 50, height: 17, rx: 1.5, filter: o.ghost ? null : 'url(#bb-shadow)' }),
    );
    const flip = Math.abs(angle) > 90;
    if (part.kind === 'fet') {
      // Its type printed on the tab, its pin letters on the body under each pin.
      body.append(s('text', { class: 'fet-tab-text', x: 0, y: -11, 'text-anchor': 'middle', transform: flip ? 'rotate(180 0 -13)' : null }, fetModel(part)));
      fetSpec(part).pins.forEach((t, i) => {
        const x = (i - 1) * 18;
        body.append(s('text', { class: 'fet-pin', x: x + 5, y: 5.5, 'text-anchor': 'middle', transform: flip ? `rotate(180 ${x + 5} 3.5)` : null }, t));
      });
    } else body.append(s('text', { class: 'reg-text', x: 0, y: 1.5, 'text-anchor': 'middle', transform: flip ? 'rotate(180 0 -1.5)' : null }, (part.model ?? 'LM7805') === 'LM317' ? 'LM317' : '7805'));
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-14 -8 L-8 -2 L-11 5 M8 -9 L12 -3 L9 5' }));
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'motor') {
    // A can motor standing on its end, seen from above, with a two-blade fan on its shaft. The red dot marks the + tab.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('circle', { class: 'sel-outline', r: 22 }));
    body.append(
      s('circle', { class: o.burnt ? 'res-charred' : 'motor-can', r: 17, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('circle', { class: 'motor-boss', r: 6 }),
      s('circle', { class: 'motor-dot', cx: -12, cy: 6, r: 2.2 }),
    );
    const k = o.spin ?? 0;
    const fan = s('g', { class: k ? 'motor-fan spinning' : 'motor-fan' });
    if (k) {
      // The period follows the speed; the delay keeps the fan's angle steady across re-renders.
      const period = 0.5 / Math.abs(k);
      fan.setAttribute('style', `animation-duration: ${period.toFixed(3)}s; animation-delay: -${((performance.now() / 1000) % period).toFixed(3)}s; animation-direction: ${k < 0 ? 'reverse' : 'normal'}`);
    }
    fan.append(s('path', { class: 'motor-blade', d: 'M0 -2.5 C 8 -6, 19 -4, 20 0 C 19 4, 8 6, 0 2.5 Z M0 2.5 C -8 6, -19 4, -20 0 C -19 -4, -8 -6, 0 -2.5 Z' }), s('circle', { class: 'motor-hub', r: 2.6 }));
    body.append(fan);
    g.append(body);
  } else if (part.kind === 'lamp') {
    // A wire-ended bulb from above: the glass globe, the filament across its two posts, glowing.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('circle', { class: 'sel-outline', r: 15 }));
    const k = o.burnt ? 0 : (o.glow ?? 0);
    body.append(
      s('circle', { class: 'lamp-glass', r: 11, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('circle', { class: 'lamp-heat', r: 10, opacity: (0.9 * k).toFixed(2) }),
      s('path', { class: 'lamp-post', d: 'M-6 6 V-1 M6 6 V-1' }),
      s('path', { class: o.burnt ? 'lamp-filament broken' : 'lamp-filament', d: o.burnt ? 'M-6 -1 L-4 -4 L-2 -1 M2 -4 L4 -1 L6 -1' : 'M-6 -1 L-4 -4 L-2 -1 L0 -4 L2 -1 L4 -4 L6 -1', style: k > 0 ? `stroke: rgb(255, ${Math.round(120 + 135 * k)}, ${Math.round(40 + 160 * k)})` : null }),
      s('circle', { class: 'lamp-shine', cx: -4, cy: -5, r: 2.6 }),
    );
    if (o.burnt) body.append(s('circle', { class: 'lamp-smoked', r: 11 }));
    g.append(body);
  } else if (part.kind === 'ldr') {
    // A photocell from above: a round ceramic disc with its zigzag track under clear lacquer.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('circle', { class: 'sel-outline', r: 15 }));
    body.append(
      s('circle', { class: o.burnt ? 'res-charred' : 'ldr-disc', r: 11, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('path', { class: 'ldr-track', d: 'M-7 -5 H6 V-2.5 H-6 V0 H6 V2.5 H-6 V5 H7' }),
      s('circle', { class: 'ldr-lens', r: 11 }),
    );
    const light = part.light ?? 'room';
    if (light === 'dark') body.append(s('circle', { class: 'ldr-shade', r: 14 }));
    else if (light === 'dusk') body.append(s('circle', { class: 'ldr-shade dusk', r: 14 }));
    else if (light === 'torch') body.append(s('circle', { class: 'ldr-beam', r: 17 }));
    g.append(body);
  } else if (part.kind === 'spdt') {
    // Three-pin slide switch (A, COM, B): the knob slides over the pin COM is joined to.
    const pins = pinsOf(part).map(holePos);
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -33, y: -17, width: 66, height: 34, rx: 8 }));
    const flip = Math.abs(angle) > 90;
    body.append(
      s('rect', { class: 'sw-case', x: -29, y: -12, width: 58, height: 24, rx: 4, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('rect', { class: 'sw-slot', x: -23, y: -5, width: 46, height: 10, rx: 3 }),
      s('rect', { class: 'sw-knob', x: part.closed ? 1 : -23, y: -7, width: 22, height: 14, rx: 2.5 }),
    );
    ['A', 'B'].forEach((t, i) => {
      const x = i === 0 ? -25 : 25;
      body.append(s('text', { class: 'sw-text', x, y: 10.5, 'text-anchor': 'middle', transform: flip ? `rotate(180 ${x} 7)` : null }, t));
    });
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'npn' || part.kind === 'pnp' || part.kind === 'fet') {
    // TO-92 package seen from above: flat face towards the viewer, pins E, B, C left to right.
    // A PNP has its type printed on the flat face, in amber; a small FET its number and pins (S G D, D S G).
    const pins = pinsOf(part).map(holePos);
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -29, y: -18, width: 58, height: 32, rx: 8 }));
    body.append(
      s('path', { class: o.burnt ? 'npn-case burnt' : 'npn-case', d: 'M -25 9 L 25 9 L 25 -2 A 25 13 0 0 0 -25 -2 Z', filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('line', { class: 'npn-flat', x1: -24, y1: 9, x2: 24, y2: 9 }),
    );
    // Pin letters, kept upright whichever way the part is turned.
    const flip = Math.abs(angle) > 90;
    (part.kind === 'fet' ? fetSpec(part).pins : ['E', 'B', 'C']).forEach((t, i) => {
      const x = (i - 1) * 18;
      body.append(s('text', { class: 'npn-pin', x, y: -6, 'text-anchor': 'middle', transform: flip ? `rotate(180 ${x} -8.5)` : null }, t));
    });
    if (part.kind === 'pnp') body.append(s('text', { class: 'pnp-mark', x: 0, y: 6.5, 'text-anchor': 'middle', transform: flip ? 'rotate(180 0 4.5)' : null }, 'PNP'));
    if (part.kind === 'fet') body.append(s('text', { class: fetSpec(part).jfet ? 'fet-mark jfet' : 'fet-mark', x: 0, y: 6.5, 'text-anchor': 'middle', transform: flip ? 'rotate(180 0 4.5)' : null }, fetModel(part).replace(/^2N/, '')));
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-12 -8 L-6 -2 L-9 5 M6 -9 L10 -3 L7 5' }));
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'rgb') {
    // Diffused 5 mm RGB LED from above, four pins in a row; the longest (second) is the common cathode.
    const pins = pinsOf(part).map(holePos);
    for (let i = 0; i < pins.length - 1; i++) g.append(s('line', { class: 'lead', x1: pins[i].x, y1: pins[i].y, x2: pins[i + 1].x, y2: pins[i + 1].y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('circle', { class: 'sel-outline', r: 24 }));
    const [ir, ig, ib] = o.rgb;
    const k = (i: number): number => Math.min(1, Math.max(0, i / 0.012));
    const lit = !o.burnt && Math.max(ir, ig, ib) >= LED_MODEL.dimA;
    const mix = lit ? `rgb(${Math.round(200 + 55 * k(ir))}, ${Math.round(200 + 55 * k(ig))}, ${Math.round(200 + 55 * k(ib))})` : null;
    const core = lit
      ? `rgb(${Math.round(255 * Math.max(k(ir), 0.15))}, ${Math.round(255 * Math.max(k(ig), 0.15))}, ${Math.round(255 * Math.max(k(ib), 0.15))})`
      : null;
    body.append(
      s('path', { class: 'rgb-rim', d: 'M 15 -10 A 18 18 0 1 0 15 10 Z', filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('circle', { class: o.burnt ? 'rgb-dome burnt' : 'rgb-dome', r: 14.5, fill: mix }),
    );
    if (core) body.append(s('circle', { r: 8, fill: core, opacity: 0.85 }));
    body.append(s('ellipse', { class: 'led-shine', cx: -5, cy: -5, rx: 4, ry: 3 }));
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-7 -6 L-1 -1 L-3 4 L4 7 M-1 -1 L6 -4' }));
    g.append(body);
    // Pin marks: R, −, G, B.
    const ux = (pins[3].x - pins[0].x) / 54;
    const uy = (pins[3].y - pins[0].y) / 54;
    ['R', '−', 'G', 'B'].forEach((t, i) => {
      g.append(s('text', { class: `rgb-pin pin-${i}`, x: pins[i].x - uy * 26, y: pins[i].y + ux * 26 + 3, 'text-anchor': 'middle' }, t));
    });
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'transformer') {
    // A small transformer from above, straddling the gap: an iron core, the copper winding in it,
    // primary pins (P1, P2) on leg 0's side, secondary (S1, S2) across the gap. Dots mark P1 and S1.
    const pins = pinsOf(part).map(holePos);
    const c = partCentre(part);
    const turned = pins[0].y < c.y;
    const body = s('g', { class: 'part-body', transform: `translate(${c.x} ${c.y}) rotate(${turned ? 180 : 0})` });
    const half = 2 * PITCH;
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -half - 4, y: -29, width: 2 * half + 8, height: 58, rx: 6 }));
    for (const p of pins) g.append(s('rect', { class: 'chip-pin', x: p.x - 3, y: Math.min(p.y, c.y) + (p.y < c.y ? 0 : -9), width: 6, height: 9 }));
    body.append(
      s('rect', { class: o.burnt ? 'xf-core burnt' : 'xf-core', x: -half, y: -21, width: 2 * half, height: 42, rx: 2, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('rect', { class: 'xf-coil', x: -half + 9, y: -15, width: 2 * half - 18, height: 30, rx: 3 }),
      s('line', { class: 'xf-split', x1: -half + 9, y1: 0, x2: half - 9, y2: 0 }),
      s('circle', { class: 'xf-dot', cx: -half + 5, cy: 15, r: 2 }),
      s('circle', { class: 'xf-dot', cx: -half + 5, cy: -15, r: 2 }),
    );
    // Print stays readable whichever way it sits.
    const print = (x: number, y: number, text: string, cls: string): SVGTextElement => s('text', { class: cls, x, y, 'text-anchor': 'middle', transform: turned ? `rotate(180 ${x} ${y - 3})` : null }, text);
    body.append(
      print(-17, -4, 'S', 'xf-side'),
      print(-17, 10, 'P', 'xf-side'),
      s('rect', { class: 'xf-label', x: -6, y: -7, width: 28, height: 14, rx: 2 }),
      print(8, 3.5, formatTurns(part.turns ?? 1), 'xf-text'),
    );
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-14 -10 L-6 -2 L-10 8 M8 -12 L12 -2 L8 9' }));
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else if (part.kind === 'timer') {
    // NE555 in an 8-pin DIP straddling the gap; the notch marks the pin 1 end.
    const pins = pinsOf(part).map(holePos);
    const c = partCentre(part);
    const turned = pins[0].x > pins[3].x;
    const body = s('g', { class: 'part-body', transform: `translate(${c.x} ${c.y}) rotate(${turned ? 180 : 0})` });
    const half = 2 * PITCH;
    if (o.selected || o.hovered) body.append(s('rect', { class: 'sel-outline', x: -half - 4, y: -29, width: 2 * half + 8, height: 58, rx: 6 }));
    for (const p of pins) g.append(s('rect', { class: 'chip-pin', x: p.x - 3, y: Math.min(p.y, c.y) + (p.y < c.y ? 0 : -9), width: 6, height: 9 }));
    body.append(
      s('rect', { class: o.burnt ? 'chip-case burnt' : 'chip-case', x: -half, y: -21, width: 2 * half, height: 42, rx: 2.5, filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('path', { class: 'chip-notch', d: `M ${-half} -6 A 6 6 0 0 1 ${-half} 6 Z` }),
      s('circle', { class: 'chip-dot', cx: -half + 6, cy: 13, r: 2 }),
    );
    // Print stays readable whichever way the chip sits.
    body.append(s('text', { class: 'chip-text', x: 2, y: 3.5, 'text-anchor': 'middle', transform: turned ? 'rotate(180 2 0)' : null }, 'NE555'));
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-14 -10 L-6 -2 L-10 8 M8 -12 L12 -2 L8 9' }));
    g.append(body);
    for (const p of pins) g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    return g;
  } else {
    // LED seen from above: the leads disappear under the rim; the flat side marks the cathode.
    g.append(s('line', { class: 'lead', x1: a.x, y1: a.y, x2: m.x, y2: m.y }), s('line', { class: 'lead', x1: m.x, y1: m.y, x2: b.x, y2: b.y }));
    const body = s('g', { class: 'part-body', transform: `translate(${m.x} ${m.y}) rotate(${angle})` });
    if (o.selected || o.hovered) body.append(s('circle', { class: 'sel-outline', r: 19 }));
    const sfx = part.ledColor && part.ledColor !== 'red' ? `-${part.ledColor}` : '';
    const fill = o.burnt ? 'url(#bb-led-burnt)' : o.ledCurrent >= LED_MODEL.dimA ? `url(#bb-led-on${sfx})` : `url(#bb-led-off${sfx})`;
    body.append(
      s('path', { class: `led-rim ${part.ledColor ?? 'red'}`, d: 'M 11 -8.66 A 14 14 0 1 0 11 8.66 Z', filter: o.ghost ? null : 'url(#bb-shadow)' }),
      s('circle', { r: 11, fill }),
      s('ellipse', { class: 'led-shine', cx: -4, cy: -4, rx: 3.5, ry: 2.5 }),
    );
    if (o.burnt) body.append(s('path', { class: 'led-crack', d: 'M-6 -5 L-1 -1 L-3 3 L3 6 M-1 -1 L5 -3' }));
    g.append(body);
    // "+" outside the rim on the anode side.
    const ux = (a.x - b.x) / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
    const uy = (a.y - b.y) / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
    g.append(s('text', { class: 'anode-mark', x: m.x + ux * 22, y: m.y + uy * 22 + 3.5, 'text-anchor': 'middle' }, '+'));
  }

  // Pins and leg handles (drag a leg to bend it into another hole).
  for (const [i, p] of [a, b].entries()) {
    g.append(s('circle', { class: 'pin', cx: p.x, cy: p.y, r: 2.4 }));
    if (!o.ghost) {
      g.append(s('circle', { class: 'leg-handle', cx: p.x, cy: p.y, r: 7, 'data-leg': i, 'data-for': part.id }));
    }
  }
  return g;
}

function drawBattery(battery: Battery, sim: SimResult, highlighted: boolean): SVGGElement {
  if (battery.supply) return drawSupply(battery, sim, highlighted);
  const short = sim.short;
  const { x, y, w, h: ht } = BATTERY_BOX;
  const volts = battery.volts;
  const g = s('g', { class: `battery${short ? ' short' : ''}${highlighted ? ' hovered' : ''}`, 'data-part-id': BATTERY_ID });
  // The leads go wherever the battery is plugged in (swapped leads cross over).
  const plus = holePos(battery.plus);
  const minus = holePos(battery.minus);
  const term = BATTERY_TERMINALS;
  g.append(
    s('path', { class: 'wire-body', stroke: '#C9281C', d: `M${term.plus.x} ${term.plus.y} C ${term.plus.x} ${term.plus.y - 28}, ${plus.x} ${plus.y + 26}, ${plus.x} ${plus.y}` }),
    s('path', { class: 'wire-body', stroke: '#1F1F1F', d: `M${term.minus.x} ${term.minus.y} C ${term.minus.x} ${term.minus.y - 36}, ${minus.x} ${minus.y + 34}, ${minus.x} ${minus.y}` }),
    s('circle', { class: 'pin', cx: plus.x, cy: plus.y, r: 2.4 }),
    s('circle', { class: 'pin', cx: minus.x, cy: minus.y, r: 2.4 }),
  );
  if (highlighted) g.append(s('rect', { class: 'sel-outline', x: x - 8, y: y - 18, width: w + 16, height: ht + 26, rx: 10 }));
  if (battery.ac?.tunable) {
    // A function generator: a sine of the frequency on its display; « ‹ › » step it.
    const hz = battery.ac.hz;
    g.append(
      s('rect', { class: 'part-body', x, y, width: w, height: ht, rx: 6, fill: '#2F4456', filter: 'url(#bb-shadow)' }),
      s('rect', { x: x + 8, y: y + 8, width: w - 16, height: 32, rx: 3, fill: '#0E1A12' }),
      s('text', { class: 'gen-hz', x: x + w - 14, y: y + 31, 'text-anchor': 'end' }, hzText(hz)),
      s('text', { class: 'gen-wave', x: x + 14, y: y + 30 }, '∿'),
      s('text', { class: 'batt-small gen-peak', x: x + 10, y: y + 70 }, t(`${volts} V`, `${volts} V`)),
      s('text', { class: 'batt-small gen-peak', x: x + 10, y: y + 82 }, t('peak', 'špička')),
      s('rect', { x: term.plus.x - 9, y: term.plus.y - 4, width: 18, height: 12, rx: 2, fill: '#B9B9B9' }),
      s('rect', { x: term.minus.x - 9, y: term.minus.y - 4, width: 18, height: 12, rx: 2, fill: '#B9B9B9' }),
      s('text', { class: 'batt-pol', x: term.plus.x - 17, y: term.plus.y + 6, 'text-anchor': 'middle' }, '~'),
      s('text', { class: 'batt-pol', x: term.minus.x + 17, y: term.minus.y + 6, 'text-anchor': 'middle' }, '~'),
      dsoButton('gen:-10', x + 78, y + 50, 22, 26, '«', t('Ten times lower', 'Desetkrát níž')),
      dsoButton('gen:-1', x + 102, y + 50, 22, 26, '‹', t('Lower frequency', 'Nižší kmitočet')),
      dsoButton('gen:+1', x + 126, y + 50, 22, 26, '›', t('Higher frequency', 'Vyšší kmitočet')),
      dsoButton('gen:+10', x + 150, y + 50, 22, 26, '»', t('Ten times higher', 'Desetkrát výš')),
    );
    if (short) g.append(s('rect', { class: 'short-flash', x: x - 4, y: y - 4, width: w + 8, height: ht + 8, rx: 9 }));
    return g;
  }
  if (battery.ac) {
    // A small mains transformer: grey box, no polarity.
    g.append(
      s('rect', { class: 'part-body', x, y, width: w, height: ht, rx: 6, fill: '#5E646B', filter: 'url(#bb-shadow)' }),
      s('rect', { x: x + 8, y: y + 40, width: w - 16, height: 36, rx: 3, fill: '#474C52' }),
      s('text', { class: 'batt-big', x: x + 16, y: y + 28, fill: '#F1F1F1' }, battery.mystery ? '?? V~' : `${volts}V~`),
      s('text', { class: 'batt-small on-dark', x: x + 16, y: y + 63 }, battery.mystery ? t('AC ?? Hz · label worn off', 'AC ?? Hz · štítek setřený') : t(`AC ${battery.ac.hz} Hz · peak`, `AC ${battery.ac.hz} Hz · špička`)),
      s('rect', { x: term.plus.x - 9, y: term.plus.y - 4, width: 18, height: 12, rx: 2, fill: '#B9B9B9' }),
      s('rect', { x: term.minus.x - 9, y: term.minus.y - 4, width: 18, height: 12, rx: 2, fill: '#B9B9B9' }),
      s('text', { class: 'batt-pol', x: term.plus.x - 17, y: term.plus.y + 6, 'text-anchor': 'middle' }, '~'),
      s('text', { class: 'batt-pol', x: term.minus.x + 17, y: term.minus.y + 6, 'text-anchor': 'middle' }, '~'),
    );
    if (short) g.append(s('rect', { class: 'short-flash', x: x - 4, y: y - 4, width: w + 8, height: ht + 8, rx: 9 }));
    return g;
  }
  g.append(
    s('rect', { class: 'part-body', x, y, width: w, height: ht, rx: 6, fill: 'url(#bb-batt)', filter: 'url(#bb-shadow)' }),
    s('rect', { x, y: y + 42, width: w, height: 42, fill: '#C8A23A' }),
    s('rect', { x, y: y + 78, width: w, height: 6, fill: '#9C7C24' }),
    s('text', { class: 'batt-big', x: x + 16, y: y + 28 }, `${volts}V`),
    s('text', { class: 'batt-small', x: x + 16, y: y + 70 }, 'ALKALINE'),
    s('rect', { x: term.plus.x - 9, y: term.plus.y - 4, width: 18, height: 12, rx: 2, fill: '#B9B9B9' }),
    s('circle', { cx: term.minus.x, cy: term.minus.y + 2, r: 8, fill: '#B9B9B9', stroke: '#8A8A8A', 'stroke-width': 1.5 }),
    s('text', { class: 'batt-pol', x: term.plus.x - 17, y: term.plus.y + 6, 'text-anchor': 'middle' }, '+'),
    s('text', { class: 'batt-pol', x: term.minus.x + 17, y: term.minus.y + 6, 'text-anchor': 'middle' }, '−'),
  );
  if (short) g.append(s('rect', { class: 'short-flash', x: x - 4, y: y - 4, width: w + 8, height: ht + 8, rx: 9 }));
  return g;
}

/**
 * The lab power supply in the battery's place: what comes out on two displays (volts, amps), the set
 * voltage and the current limit under them, buttons for both, OUTPUT, and the CV / CC lights.
 */
function drawSupply(battery: Battery, sim: SimResult, highlighted: boolean): SVGGElement {
  const { x, y, w, h: ht } = SUPPLY_BOX;
  const sup = battery.supply!;
  const st = sim.supply;
  const on = sup.on && st !== undefined && st.mode !== 'off';
  const g = s('g', { class: `battery psu${on ? ' psu-on' : ''}${highlighted ? ' hovered' : ''}`, 'data-part-id': BATTERY_ID });
  const plus = holePos(battery.plus);
  const minus = holePos(battery.minus);
  const term = BATTERY_TERMINALS;
  g.append(
    s('path', { class: 'wire-body', stroke: '#C9281C', d: `M${term.plus.x} ${term.plus.y} C ${term.plus.x} ${term.plus.y - 28}, ${plus.x} ${plus.y + 26}, ${plus.x} ${plus.y}` }),
    s('path', { class: 'wire-body', stroke: '#1F1F1F', d: `M${term.minus.x} ${term.minus.y} C ${term.minus.x} ${term.minus.y - 36}, ${minus.x} ${minus.y + 34}, ${minus.x} ${minus.y}` }),
    s('circle', { class: 'pin', cx: plus.x, cy: plus.y, r: 2.4 }),
    s('circle', { class: 'pin', cx: minus.x, cy: minus.y, r: 2.4 }),
  );
  if (highlighted) g.append(s('rect', { class: 'sel-outline', x: x - 8, y: y - 18, width: w + 16, height: ht + 26, rx: 10 }));
  const vShown = on ? st!.v : battery.volts;
  const aShown = on ? Math.max(0, st!.i) : sup.limitA;
  const cc = on && st!.mode === 'cc';
  g.append(
    s('rect', { class: 'part-body', x, y, width: w, height: ht, rx: 6, fill: '#3B4148', filter: 'url(#bb-shadow)' }),
    // Binding posts on the top edge: + red, − black.
    s('rect', { x: term.plus.x - 8, y: term.plus.y - 4, width: 16, height: 12, rx: 3, fill: '#C9281C' }),
    s('rect', { x: term.minus.x - 8, y: term.minus.y - 4, width: 16, height: 12, rx: 3, fill: '#2A2A2A', stroke: '#777', 'stroke-width': 1 }),
    s('text', { class: 'batt-pol', x: term.plus.x - 15, y: term.plus.y + 6, 'text-anchor': 'middle' }, '+'),
    s('text', { class: 'batt-pol', x: term.minus.x + 15, y: term.minus.y + 6, 'text-anchor': 'middle' }, '−'),
    s('rect', { x: x + 8, y: y + 10, width: 100, height: 30, rx: 3, fill: '#0E1A12' }),
    s('rect', { x: x + 114, y: y + 10, width: 100, height: 30, rx: 3, fill: '#1E0F0E' }),
    s('text', { class: `psu-v${on ? '' : ' dim'}`, x: x + 92, y: y + 32, 'text-anchor': 'end' }, vShown.toFixed(2)),
    s('text', { class: 'psu-unit', x: x + 96, y: y + 32 }, 'V'),
    s('text', { class: `psu-a${on ? '' : ' dim'}${cc ? ' cc' : ''}`, x: x + 198, y: y + 32, 'text-anchor': 'end' }, aShown.toFixed(3)),
    s('text', { class: 'psu-unit', x: x + 202, y: y + 32 }, 'A'),
    s('text', { class: 'psu-small', x: x + 10, y: y + 52 }, t(`set ${battery.volts.toFixed(2)} V`, `nastaveno ${battery.volts.toFixed(2)} V`)),
    s('text', { class: 'psu-small', x: x + 116, y: y + 52 }, t(`limit ${limitText(sup.limitA)}`, `limit ${limitText(sup.limitA)}`)),
    dsoButton('psu:v:-1', x + 8, y + 58, 23, 22, '«', t('One volt less', 'O volt méně')),
    dsoButton('psu:v:-0.1', x + 33, y + 58, 23, 22, '‹', t('A tenth of a volt less', 'O desetinu voltu méně')),
    dsoButton('psu:v:+0.1', x + 58, y + 58, 23, 22, '›', t('A tenth of a volt more', 'O desetinu voltu více')),
    dsoButton('psu:v:+1', x + 83, y + 58, 23, 22, '»', t('One volt more', 'O volt více')),
    dsoButton('psu:i:-1', x + 114, y + 58, 23, 22, '‹', t('Lower current limit', 'Nižší proudový limit')),
    dsoButton('psu:i:+1', x + 139, y + 58, 23, 22, '›', t('Higher current limit', 'Vyšší proudový limit')),
    dsoButton('psu:out', x + 166, y + 58, 48, 22, 'OUT', t(sup.on ? 'Output on: press to switch it off' : 'Output off: press to switch it on', sup.on ? 'Výstup zapnutý: stiskem ho vypneš' : 'Výstup vypnutý: stiskem ho zapneš'), sup.on),
    s('circle', { class: `psu-lamp cv${on && !cc ? ' lit' : ''}`, cx: x + 16, cy: y + 92, r: 4 }),
    s('text', { class: 'psu-small', x: x + 24, y: y + 96 }, 'CV'),
    s('circle', { class: `psu-lamp cc${cc ? ' lit' : ''}`, cx: x + 52, cy: y + 92, r: 4 }),
    s('text', { class: 'psu-small', x: x + 60, y: y + 96 }, 'CC'),
    s('text', { class: 'psu-small psu-name', x: x + w - 8, y: y + 96, 'text-anchor': 'end' }, t('LAB SUPPLY 0–30 V 3 A', 'LAB. ZDROJ 0–30 V 3 A')),
  );
  return g;
}

function drawGlow(c: Point, current: number, color: LedColor): SVGCircleElement {
  const k = Math.min(1, Math.max(0.12, current / 0.015));
  const fill = color === 'red' ? 'url(#bb-glow)' : `url(#bb-glow-${color})`;
  return s('circle', { class: `led-glow ${color}`, cx: c.x, cy: c.y, r: 24 + 46 * k, fill, opacity: (0.35 + 0.65 * k).toFixed(2) });
}

/** One glow in the colour the three junctions mix to (light adds up: all three make white). */
function drawMixedGlow(id: string, c: Point, cur: [number, number, number]): SVGGElement {
  const max = Math.max(...cur);
  const ch = cur.map((i) => Math.round(255 * Math.min(1, i / max)));
  const color = `rgb(${ch.join(', ')})`;
  const k = Math.min(1, Math.max(0.12, (cur[0] + cur[1] + cur[2]) / 0.03));
  const gid = `bb-glow-mix-${id}`;
  return s(
    'g',
    { class: 'led-glow' },
    s(
      'radialGradient',
      { id: gid, cx: 0.5, cy: 0.5, r: 0.5 },
      s('stop', { offset: '0', 'stop-color': color, 'stop-opacity': 0.75 }),
      s('stop', { offset: '1', 'stop-color': color, 'stop-opacity': 0 }),
    ),
    s('circle', { cx: c.x, cy: c.y, r: 28 + 50 * k, fill: `url(#${gid})`, opacity: (0.4 + 0.6 * k).toFixed(2) }),
  );
}

function rgbCurrents(sim: SimResult, id: string): [number, number, number] {
  return [sim.current.get(`${id}:r`) ?? 0, sim.current.get(`${id}:g`) ?? 0, sim.current.get(`${id}:b`) ?? 0];
}

function drawSmoke(at: Point, gentle = false): SVGGElement {
  const g = s('g', { class: gentle ? 'smoke gentle' : 'smoke' });
  for (let i = 0; i < 3; i++) {
    g.append(s('circle', { cx: at.x + (i - 1) * 5, cy: at.y - 6, r: 6, style: `animation-delay:${i * 0.25}s` }));
  }
  return g;
}

function tag(x: number, y: number, text: string, variant: string): SVGGElement {
  const width = text.length * 6.6 + 12;
  return s(
    'g',
    { class: `bb-tag ${variant}` },
    s('rect', { x: x - width / 2, y: y - 10, width, height: 18, rx: 4 }),
    s('text', { x, y: y + 3, 'text-anchor': 'middle' }, text),
  );
}

/** Turn a vector by quarter turns clockwise (screen y points down). */
function rotate(v: Point, quarterTurns: number): Point {
  let r = v;
  for (let i = 0; i < quarterTurns; i++) r = { x: -r.y, y: r.x };
  return r;
}

/**
 * Legs of a 555 whose body is centred near `c`: it straddles the centre gap, pin 1 in row f with the
 * notch on the left, or turned round, pin 1 in row e on the right.
 */
function snapTimer(c: Point, turned: boolean, boards: number): [HoleId, HoleId] | null {
  if (Math.abs(c.y - (ROW_Y.e + ROW_Y.f) / 2) > 60) return null;
  const h = nearestHole(c.x + (turned ? 1.5 : -1.5) * PITCH, ROW_Y.f, PITCH, boards);
  const col = h ? parseHole(h)?.col : undefined;
  if (!col) return null;
  return turned ? [holeId('e', col), holeId('f', col)] : [holeId('f', col), holeId('e', col)];
}

/** Where a part is grabbed and turned about: the middle of its pins. */
function partCentre(part: Part): Point {
  if (!isChip(part.kind)) return midpoint(holePos(part.legs[0]), holePos(part.legs[1]));
  const pins = pinsOf(part).map(holePos);
  return { x: pins.reduce((s, p) => s + p.x, 0) / pins.length, y: pins.reduce((s, p) => s + p.y, 0) / pins.length };
}

/** Legs for a part centred at `c` with leg 1 at `span` from leg 0, snapped to holes. */
function snapLegs(c: Point, span: Point, reach: number, boards: number): [HoleId, HoleId] | null {
  const a = nearestHole(c.x - span.x / 2, c.y - span.y / 2, reach, boards);
  if (!a) return null;
  const pa = holePos(a);
  const b = nearestHole(pa.x + span.x, pa.y + span.y, 6, boards);
  return b ? [a, b] : null;
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
