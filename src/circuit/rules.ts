import { COLS, MAX_BOARDS, PITCH, boardOf, distance, holePos, isHole, nearestHole, parseHole, shiftHole, ROWS, holeId, type HoleId } from './breadboard';
import { isSocket } from '../mcu/uno';
import type { Circuit, Part, PartKind } from './types';

/** How far apart (in world units) a part's legs may be. */
export const LEG_SPAN: Record<PartKind, { min: number; max: number }> = {
  resistor: { min: 3 * PITCH - 1, max: 8 * PITCH + 1 },
  led: { min: PITCH - 1, max: 3 * PITCH + 1 },
  wire: { min: PITCH - 1, max: Infinity },
  switch: { min: PITCH - 1, max: 3 * PITCH + 1 },
  button: { min: PITCH - 1, max: 3 * PITCH + 1 },
  rgb: { min: 3 * PITCH - 1, max: 3 * PITCH + 1 },
  relay: { min: 3 * PITCH - 1, max: 3 * PITCH + 1 },
  npn: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  pnp: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  fet: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  spdt: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  pot: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  ldr: { min: PITCH - 1, max: 4 * PITCH + 1 },
  lamp: { min: PITCH - 1, max: 4 * PITCH + 1 },
  reg: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  diode: { min: 2 * PITCH - 1, max: 6 * PITCH + 1 },
  zener: { min: 2 * PITCH - 1, max: 6 * PITCH + 1 },
  capacitor: { min: PITCH - 1, max: 3 * PITCH + 1 },
  inductor: { min: 2 * PITCH - 1, max: 4 * PITCH + 1 },
  motor: { min: 2 * PITCH - 1, max: 5 * PITCH + 1 },
  // Pin 1 and pin 8 face each other across the centre gap (rows f and e).
  timer: { min: 3 * PITCH - 1, max: 3 * PITCH + 1 },
  // P1 and S1 face each other across the gap, the same way.
  transformer: { min: 3 * PITCH - 1, max: 3 * PITCH + 1 },
};

/** How many pins a part has. Parts with more than two have them in a straight row; legs are the outer two. */
export const pinCount = (kind: PartKind): number => (kind === 'timer' ? 8 : kind === 'rgb' || kind === 'relay' || kind === 'transformer' ? 4 : kind === 'npn' || kind === 'pnp' || kind === 'fet' || kind === 'spdt' || kind === 'pot' || kind === 'reg' ? 3 : 2);
export const isMultiPin = (kind: PartKind): boolean => pinCount(kind) > 2;

/** `count` pins evenly between two outer legs; null if they miss the holes. */
export function rowPins(legs: readonly [HoleId, HoleId], count: number): HoleId[] | null {
  const a = holePos(legs[0]);
  const b = holePos(legs[1]);
  const pins: HoleId[] = [];
  for (let i = 0; i < count; i++) {
    const hole = nearestHole(a.x + ((b.x - a.x) * i) / (count - 1), a.y + ((b.y - a.y) * i) / (count - 1), 3, MAX_BOARDS);
    if (!hole) return null;
    pins.push(hole);
  }
  return new Set(pins).size === count ? pins : null;
}

/** The four pins of an RGB LED (R, common cathode, G, B) or a relay (coil, coil, COM, NO). */
export function rgbPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 4) as [HoleId, HoleId, HoleId, HoleId] | null;
}

/** The three pins of a transistor: emitter, base, collector. */
export function npnPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 3) as [HoleId, HoleId, HoleId] | null;
}

/** The three pins of a field-effect transistor in a row, pin 1 first (which is which: see FET_MODELS). */
export function fetPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 3) as [HoleId, HoleId, HoleId] | null;
}

/** The three pins of a change-over switch: A, COM, B. */
export function spdtPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 3) as [HoleId, HoleId, HoleId] | null;
}

/** The three pins of a regulator in a row, pin 1 first (LM7805: IN, GND, OUT; LM317: ADJ, OUT, IN). */
export function regPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 3) as [HoleId, HoleId, HoleId] | null;
}

/** The three pins of a potentiometer: pin 1, wiper, pin 3. */
export function potPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 3) as [HoleId, HoleId, HoleId] | null;
}

/**
 * The eight pins of a 555 timer, pin 1 first: legs are pin 1 and pin 8, in one column across the
 * centre gap. Pin 1 in row f: the chip reads left to right (notch on the left), pins 1–4 along row f,
 * 5–8 back along row e. Pin 1 in row e: turned round. Null if it does not fit on one board.
 */
export function timerPins(legs: readonly [HoleId, HoleId]): HoleId[] | null {
  const a = parseHole(legs[0]);
  const b = parseHole(legs[1]);
  if (!a || !b || a.col !== b.col) return null;
  const up = a.row === 'f' && b.row === 'e';
  if (!up && !(a.row === 'e' && b.row === 'f')) return null;
  const d = up ? 1 : -1;
  const last = a.col + 3 * d;
  if (last < 1 || boardOf(last) !== boardOf(a.col)) return null;
  const pins: HoleId[] = [];
  for (let k = 1; k <= 4; k++) pins.push(holeId(a.row, a.col + d * (k - 1)));
  for (let k = 5; k <= 8; k++) pins.push(holeId(b.row, a.col + d * (8 - k)));
  return pins;
}

/** Parts that sit across the centre gap like a DIP chip: they only turn round, 180°. */
export const isChip = (kind: PartKind): boolean => kind === 'timer' || kind === 'transformer';

/**
 * The four pins of a small transformer straddling the gap: P1, P2 (primary, on leg 0's row) and
 * S1, S2 (secondary, across the gap). P1 and S1 are the dotted ends: in phase. Null if it does not
 * fit on one board.
 */
export function transformerPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId, HoleId] | null {
  const a = parseHole(legs[0]);
  const b = parseHole(legs[1]);
  if (!a || !b || a.col !== b.col) return null;
  const up = a.row === 'f' && b.row === 'e';
  if (!up && !(a.row === 'e' && b.row === 'f')) return null;
  const last = a.col + 3 * (up ? 1 : -1);
  if (last < 1 || boardOf(last) !== boardOf(a.col)) return null;
  return [holeId(a.row, a.col), holeId(a.row, last), holeId(b.row, a.col), holeId(b.row, last)];
}

/** The chip's pins, whichever chip it is. */
const chipPins = (kind: PartKind, legs: readonly [HoleId, HoleId]): HoleId[] | null => (kind === 'timer' ? timerPins(legs) : transformerPins(legs));

/** Every hole a part's pins sit in. */
export function pinsOf(part: Pick<Part, 'kind' | 'legs'>): HoleId[] {
  if (isChip(part.kind)) return chipPins(part.kind, part.legs) ?? [...part.legs];
  if (isMultiPin(part.kind)) return rowPins(part.legs, pinCount(part.kind)) ?? [...part.legs];
  return [...part.legs];
}

/** How many columns apart a part's legs are when it comes out of the bin. */
export const DEFAULT_SPAN_COLS: Record<Exclude<PartKind, 'wire'>, number> = { resistor: 4, led: 1, rgb: 3, relay: 3, npn: 2, switch: 2, spdt: 2, button: 2, diode: 3, zener: 3, capacitor: 2, inductor: 3, timer: 3, pot: 2, ldr: 2, lamp: 2, reg: 2, motor: 3, pnp: 2, transformer: 3, fet: 2 };

/** Holes taken by battery leads and part legs, optionally ignoring one part. */
export function occupiedHoles(circuit: Circuit, ignorePartId?: string): Set<HoleId> {
  const taken = new Set<HoleId>([circuit.battery.plus, circuit.battery.minus]);
  for (const p of circuit.parts) {
    if (p.id === ignorePartId) continue;
    for (const hole of pinsOf(p)) taken.add(hole);
  }
  return taken;
}

export function legsValid(
  circuit: Circuit,
  kind: PartKind,
  legs: readonly [HoleId | null, HoleId | null],
  ignorePartId?: string,
): legs is readonly [HoleId, HoleId] {
  const [a, b] = legs;
  if (!a || !b || !isHole(a) || !isHole(b) || a === b) return false;
  // Only on boards that are there; into a microcontroller board's sockets only jumper wires.
  if ((isSocket(a) || isSocket(b)) && (kind !== 'wire' || !circuit.mcu)) return false;
  const lastCol = COLS * (circuit.boards ?? 1);
  if ([a, b].some((x) => (parseHole(x)?.col ?? 0) > lastCol)) return false;
  const taken = occupiedHoles(circuit, ignorePartId);
  if (taken.has(a) || taken.has(b)) return false;
  const d = distance(a, b);
  const span = LEG_SPAN[kind];
  if (d < span.min || d > span.max) return false;
  if (isChip(kind)) {
    const pins = chipPins(kind, [a, b]);
    return pins !== null && pins.every((h) => !taken.has(h) && parseHole(h)!.col <= lastCol);
  }
  if (isMultiPin(kind)) {
    // All pins must land in free holes, in a straight row.
    const pins = rowPins([a, b], pinCount(kind));
    return pins !== null && pins.every((h) => !taken.has(h));
  }
  return true;
}

/** Default leg positions for a part dropped with its first leg at `hole`. */
export function defaultLegs(kind: PartKind, hole: HoleId): [HoleId, HoleId] | null {
  if (isChip(kind)) {
    // Across the gap, reading left to right from this column.
    const col = parseHole(hole)?.col;
    return col ? [holeId('f', col), holeId('e', col)] : null;
  }
  const dCol = kind === 'wire' ? 1 : DEFAULT_SPAN_COLS[kind];
  const right = shiftHole(hole, dCol);
  if (right) return [hole, right];
  const left = shiftHole(hole, -dCol);
  return left ? [left, hole] : null;
}

/** First free spot for a part, scanning outward from the middle of the board. */
export function findFreeSpot(circuit: Circuit, kind: PartKind): [HoleId, HoleId] | null {
  const rowOrder = ['c', 'h', 'b', 'g', 'd', 'i', 'a', 'f', 'e', 'j'] as const;
  const cols: number[] = [];
  for (let d = 0; d < 15; d++) cols.push(12 + d, 12 - d - 1);
  for (const row of rowOrder) {
    if (!ROWS.includes(row)) continue;
    for (const col of cols) {
      if (col < 1 || col > 30) continue;
      const legs = defaultLegs(kind, holeId(row, col));
      if (legs && legsValid(circuit, kind, legs) && !overlapsBodies(circuit, pinsOf({ kind, legs }))) return legs;
    }
  }
  return null;
}

/**
 * Whether a part with these legs would sit on top of another component's body.
 * Holes may be free while a resistor's body still covers them, so for automatic
 * placement we keep one free column around every component.
 */
function overlapsBodies(circuit: Circuit, pins: readonly HoleId[]): boolean {
  const covered = new Set<string>();
  for (const p of circuit.parts) {
    if (p.kind === 'wire') continue;
    for (const key of footprint(pinsOf(p), 1)) covered.add(key);
  }
  return footprint(pins, 0).some((key) => covered.has(key));
}

/** Holes (as "row:col") spanned by a part's pins, widened by `margin` columns on each side. */
function footprint(pins: readonly HoleId[], margin: number): string[] {
  const parsed = pins.map(parseHole).filter((x) => x !== null);
  if (parsed.length < 2) return [];
  const rows = new Set(parsed.map((x) => x.row));
  const lo = Math.min(...parsed.map((x) => x.col)) - margin;
  const hi = Math.max(...parsed.map((x) => x.col)) + margin;
  const out: string[] = [];
  for (const row of rows) for (let c = lo; c <= hi; c++) out.push(`${row}:${c}`);
  return out;
}
