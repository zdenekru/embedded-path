import { PITCH, distance, holePos, isHole, nearestHole, parseHole, shiftHole, ROWS, holeId, type HoleId } from './breadboard';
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
};

/** Parts with four pins in a row (legs are the outer two). */
export const isFourPin = (kind: PartKind): boolean => kind === 'rgb' || kind === 'relay';

/**
 * The four pins of a four-pin part, evenly between its outer legs; null if they miss the holes.
 * RGB LED: R, common cathode, G, B. Relay: coil, coil, COM, NO.
 */
export function rgbPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId, HoleId] | null {
  const a = holePos(legs[0]);
  const b = holePos(legs[1]);
  const pins: HoleId[] = [];
  for (let i = 0; i < 4; i++) {
    const hole = nearestHole(a.x + ((b.x - a.x) * i) / 3, a.y + ((b.y - a.y) * i) / 3, 3);
    if (!hole) return null;
    pins.push(hole);
  }
  return new Set(pins).size === 4 ? (pins as [HoleId, HoleId, HoleId, HoleId]) : null;
}

/** Every hole a part's pins sit in. */
export function pinsOf(part: Pick<Part, 'kind' | 'legs'>): HoleId[] {
  if (isFourPin(part.kind)) return rgbPins(part.legs) ?? [...part.legs];
  return [...part.legs];
}

/** How many columns apart a part's legs are when it comes out of the bin. */
export const DEFAULT_SPAN_COLS: Record<Exclude<PartKind, 'wire'>, number> = { resistor: 4, led: 1, rgb: 3, relay: 3, switch: 2, button: 2 };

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
  const taken = occupiedHoles(circuit, ignorePartId);
  if (taken.has(a) || taken.has(b)) return false;
  const d = distance(a, b);
  const span = LEG_SPAN[kind];
  if (d < span.min || d > span.max) return false;
  if (isFourPin(kind)) {
    // All four pins must land in free holes, in a straight row.
    const pins = rgbPins([a, b]);
    return pins !== null && pins.every((h) => !taken.has(h));
  }
  return true;
}

/** Default leg positions for a part dropped with its first leg at `hole`. */
export function defaultLegs(kind: PartKind, hole: HoleId): [HoleId, HoleId] | null {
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
      if (legs && legsValid(circuit, kind, legs) && !overlapsBodies(circuit, legs)) return legs;
    }
  }
  return null;
}

/**
 * Whether a part with these legs would sit on top of another component's body.
 * Holes may be free while a resistor's body still covers them, so for automatic
 * placement we keep one free column around every component.
 */
function overlapsBodies(circuit: Circuit, legs: readonly [HoleId, HoleId]): boolean {
  const covered = new Set<string>();
  for (const p of circuit.parts) {
    if (p.kind === 'wire') continue;
    for (const key of footprint(p.legs, 1)) covered.add(key);
  }
  return footprint(legs, 0).some((key) => covered.has(key));
}

/** Holes (as "row:col") spanned by a part, widened by `margin` columns on each side. */
function footprint(legs: readonly [HoleId, HoleId], margin: number): string[] {
  const a = parseHole(legs[0]);
  const b = parseHole(legs[1]);
  if (!a || !b) return [];
  const rows = new Set([a.row, b.row]);
  const lo = Math.min(a.col, b.col) - margin;
  const hi = Math.max(a.col, b.col) + margin;
  const out: string[] = [];
  for (const row of rows) for (let c = lo; c <= hi; c++) out.push(`${row}:${c}`);
  return out;
}
