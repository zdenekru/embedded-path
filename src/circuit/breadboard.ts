/**
 * Breadboard geometry and built-in connectivity.
 *
 * Layout (top to bottom): top power rails (+, −), terminal rows a–e,
 * centre channel, terminal rows f–j, bottom power rails (−, +).
 * Holes a–e in one column form one strip, as do f–j; each rail row is a single strip.
 *
 * The sandbox can put more boards to the right. Their columns carry on the numbering
 * (board 2 has columns 31–60), and each board has its own rails ("TP2", "BN2", ...).
 *
 * The sockets of a microcontroller board beside it are holes too ("u:VIN", see mcu/uno.ts), but
 * they have no row and column: parseHole gives null for them.
 */

import { SOCKETS, isSocket, socketOf } from '../mcu/uno';

export type HoleId = string;

/** Columns on one board. */
export const COLS = 30;
/** Boards side by side at most (sandbox). */
export const MAX_BOARDS = 3;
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
/** From one board to the next, in world units. */
export const BOARD_STEP = BOARD.w + 36;

/** Which board (0, 1, ...) a column is on. */
export function boardOf(col: number): number {
  return Math.floor((col - 1) / COLS);
}

export interface Point {
  x: number;
  y: number;
}

export function holeId(row: Row, col: number): HoleId {
  return `${row}${col}`;
}

const HOLE_RE = /^(tp|tn|bn|bp|[a-j])(\d{1,3})$/;

export function parseHole(id: HoleId): { row: Row; col: number } | null {
  const m = HOLE_RE.exec(id);
  if (!m) return null;
  const col = Number(m[2]);
  if (col < 1 || col > COLS * MAX_BOARDS) return null;
  return { row: m[1] as Row, col };
}

export function isHole(id: HoleId): boolean {
  return isSocket(id) || parseHole(id) !== null;
}

export function colX(col: number): number {
  return X0 + boardOf(col) * BOARD_STEP + ((col - 1) % COLS) * PITCH;
}

export function holePos(id: HoleId): Point {
  const u = socketOf(id);
  if (u) return { x: u.x, y: u.y };
  const p = parseHole(id);
  if (!p) throw new Error(`Not a breadboard hole: ${id}`);
  return { x: colX(p.col), y: ROW_Y[p.row] };
}

/** Name of the metal strip a hole belongs to, e.g. "T12", "B3", "TP". */
export function stripOf(id: HoleId): string {
  const u = socketOf(id);
  if (u) return u.net;
  const p = parseHole(id);
  if (!p) throw new Error(`Not a breadboard hole: ${id}`);
  if (RAIL_ROWS.includes(p.row)) {
    const board = boardOf(p.col);
    return p.row.toUpperCase() + (board > 0 ? String(board + 1) : '');
  }
  return (UPPER_ROWS.includes(p.row) ? 'T' : 'B') + p.col;
}

export function stripHoles(strip: string): HoleId[] {
  if (strip.startsWith('U:')) return SOCKETS.filter((x) => x.net === strip).map((x) => x.id);
  const rail = /^(TP|TN|BN|BP)(\d?)$/.exec(strip);
  if (rail) {
    const row = rail[1].toLowerCase() as Row;
    const first = (Number(rail[2] || 1) - 1) * COLS + 1;
    return range(first, first + COLS - 1).map((c) => holeId(row, c));
  }
  const col = Number(strip.slice(1));
  const rows = strip[0] === 'T' ? UPPER_ROWS : LOWER_ROWS;
  return rows.map((r) => holeId(r, col));
}

export const ALL_HOLES: readonly HoleId[] = ROWS.flatMap((r) => range(1, COLS * MAX_BOARDS).map((c) => holeId(r, c)));

/** The hole closest to a world point on one of the first `boards` boards, if one lies within maxDist. */
export function nearestHole(x: number, y: number, maxDist = 12, boards = 1): HoleId | null {
  const board = Math.min(boards - 1, Math.max(0, Math.round((x - X0 - ((COLS - 1) * PITCH) / 2) / BOARD_STEP)));
  const local = Math.round((x - X0 - board * BOARD_STEP) / PITCH) + 1;
  if (local < 1 || local > COLS) return null;
  const col = board * COLS + local;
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

/** The socket of the microcontroller board closest to a world point, if one lies within maxDist. */
export function nearestSocket(x: number, y: number, maxDist = 12): HoleId | null {
  let best: HoleId | null = null;
  let dist = maxDist;
  for (const p of SOCKETS) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= dist) [best, dist] = [p.id, d];
  }
  return best;
}

/** Hole at a column offset from another hole in the same row, or null if off its board. */
export function shiftHole(id: HoleId, dCol: number): HoleId | null {
  const p = parseHole(id);
  if (!p) return null;
  const col = p.col + dCol;
  return boardOf(col) === boardOf(p.col) && col >= 1 ? holeId(p.row, col) : null;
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
