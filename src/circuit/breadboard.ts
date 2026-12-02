/**
 * Breadboard geometry and built-in connectivity.
 *
 * Layout (top to bottom): top power rails (+, −), terminal rows a–e,
 * centre channel, terminal rows f–j, bottom power rails (−, +).
 * Holes a–e in one column form one strip, as do f–j; each rail row is a single strip.
 */

export type HoleId = string;

export const COLS = 30;
export const PITCH = 18;
const X0 = 63;

export const ROW_Y = {
  tp: 81,
  tn: 99,
  a: 135,
  b: 153,
  c: 171,
  d: 189,
  e: 207,
  f: 261,
  g: 279,
  h: 297,
  i: 315,
  j: 333,
  bn: 369,
  bp: 387,
} as const;

export type Row = keyof typeof ROW_Y;
export const ROWS = Object.keys(ROW_Y) as Row[];
export const RAIL_ROWS: readonly Row[] = ['tp', 'tn', 'bn', 'bp'];
const UPPER_ROWS: readonly Row[] = ['a', 'b', 'c', 'd', 'e'];
const LOWER_ROWS: readonly Row[] = ['f', 'g', 'h', 'i', 'j'];

/** The board's outline in world (SVG) units. */
export const BOARD = { x: 36, y: 48, w: 588, h: 372 } as const;

export interface Point {
  x: number;
  y: number;
}

export function holeId(row: Row, col: number): HoleId {
  return `${row}${col}`;
}

const HOLE_RE = /^(tp|tn|bn|bp|[a-j])(\d{1,2})$/;

export function parseHole(id: HoleId): { row: Row; col: number } | null {
  const m = HOLE_RE.exec(id);
  if (!m) return null;
  const col = Number(m[2]);
  if (col < 1 || col > COLS) return null;
  return { row: m[1] as Row, col };
}

export function isHole(id: HoleId): boolean {
  return parseHole(id) !== null;
}

export function colX(col: number): number {
  return X0 + (col - 1) * PITCH;
}

export function holePos(id: HoleId): Point {
  const p = parseHole(id);
  if (!p) throw new Error(`Not a breadboard hole: ${id}`);
  return { x: colX(p.col), y: ROW_Y[p.row] };
}

/** Name of the metal strip a hole belongs to, e.g. "T12", "B3", "TP". */
export function stripOf(id: HoleId): string {
  const p = parseHole(id);
  if (!p) throw new Error(`Not a breadboard hole: ${id}`);
  if (RAIL_ROWS.includes(p.row)) return p.row.toUpperCase();
  return (UPPER_ROWS.includes(p.row) ? 'T' : 'B') + p.col;
}

export function stripHoles(strip: string): HoleId[] {
  if (/^(TP|TN|BN|BP)$/.test(strip)) {
    const row = strip.toLowerCase() as Row;
    return range(1, COLS).map((c) => holeId(row, c));
  }
  const col = Number(strip.slice(1));
  const rows = strip[0] === 'T' ? UPPER_ROWS : LOWER_ROWS;
  return rows.map((r) => holeId(r, col));
}

export const ALL_HOLES: readonly HoleId[] = ROWS.flatMap((r) => range(1, COLS).map((c) => holeId(r, c)));

/** The hole closest to a world point, if one lies within maxDist. */
export function nearestHole(x: number, y: number, maxDist = 12): HoleId | null {
  const col = Math.round((x - X0) / PITCH) + 1;
  if (col < 1 || col > COLS) return null;
  let best: Row = ROWS[0];
  let bestDist = Infinity;
  for (const r of ROWS) {
    const d = Math.abs(ROW_Y[r] - y);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  const dist = Math.hypot(colX(col) - x, ROW_Y[best] - y);
  return dist <= maxDist ? holeId(best, col) : null;
}

/** Hole at a column offset from another hole in the same row, or null if off the board. */
export function shiftHole(id: HoleId, dCol: number): HoleId | null {
  const p = parseHole(id);
  if (!p) return null;
  const col = p.col + dCol;
  return col >= 1 && col <= COLS ? holeId(p.row, col) : null;
}

export function distance(a: HoleId, b: HoleId): number {
  const pa = holePos(a);
  const pb = holePos(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}
