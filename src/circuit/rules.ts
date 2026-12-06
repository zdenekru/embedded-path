import { COLS, MAX_BOARDS, PITCH, distance, holePos, isHole, nearestHole, parseHole, shiftHole, ROWS, holeId, type HoleId } from './breadboard';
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
  spdt: { min: 2 * PITCH - 1, max: 2 * PITCH + 1 },
  diode: { min: 2 * PITCH - 1, max: 6 * PITCH + 1 },
  zener: { min: 2 * PITCH - 1, max: 6 * PITCH + 1 },
  capacitor: { min: PITCH - 1, max: 3 * PITCH + 1 },
  inductor: { min: 2 * PITCH - 1, max: 4 * PITCH + 1 },
};

/** How many pins a part has. Parts with more than two have them in a straight row; legs are the outer two. */
export const pinCount = (kind: PartKind): number => (kind === 'rgb' || kind === 'relay' ? 4 : kind === 'npn' || kind === 'spdt' ? 3 : 2);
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

/** The three pins of a change-over switch: A, COM, B. */
export function spdtPins(legs: readonly [HoleId, HoleId]): [HoleId, HoleId, HoleId] | null {
  return rowPins(legs, 3) as [HoleId, HoleId, HoleId] | null;
}

/** Every hole a part's pins sit in. */
export function pinsOf(part: Pick<Part, 'kind' | 'legs'>): HoleId[] {
  if (isMultiPin(part.kind)) return rowPins(part.legs, pinCount(part.kind)) ?? [...part.legs];
  return [...part.legs];
}

/** How many columns apart a part's legs are when it comes out of the bin. */
export const DEFAULT_SPAN_COLS: Record<Exclude<PartKind, 'wire'>, number> = { resistor: 4, led: 1, rgb: 3, relay: 3, npn: 2, switch: 2, spdt: 2, button: 2, diode: 3, zener: 3, capacitor: 2, inductor: 3 };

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
  // Only on boards that are there.
  const lastCol = COLS * (circuit.boards ?? 1);
  if (parseHole(a)!.col > lastCol || parseHole(b)!.col > lastCol) return false;
  const taken = occupiedHoles(circuit, ignorePartId);
  if (taken.has(a) || taken.has(b)) return false;
  const d = distance(a, b);
  const span = LEG_SPAN[kind];
  if (d < span.min || d > span.max) return false;
  if (isMultiPin(kind)) {
    // All pins must land in free holes, in a straight row.
    const pins = rowPins([a, b], pinCount(kind));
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
