import { shapeBounds, shapeDist, type Pt } from './geom';
import type { Board, CopperItem, Zone } from './model';
import { edgeOf, RULES } from './model';

/**
 * Copper zones (pours), filled the way KiCad fills them: the zone's outline, less a clearance round
 * copper of every other net and round the board edge; pads of its own net joined by thermal reliefs
 * (a gap and four spokes) or solidly. The fill is worked out on a fine grid of square cells.
 * Which islands of fill stay (the ones joined to a pad of the zone's net) is decided by the
 * connectivity in model.ts, which can see through vias to the other layer.
 */

/** KiCad's defaults for a new zone. */
export const ZONE_RULES = { clearance: 0.5, thermalGap: 0.5, spokeWidth: 0.5, minSpokes: 2 } as const;

export interface ZoneIsland {
  /** Cell indexes (row * cols + col). */
  cells: number[];
  /** Indexes of the copper items (CopperItem[]) this island touches. */
  touches: number[];
  /** Set by the connectivity: joined to a pad of the zone's net (otherwise dead copper, removed). */
  kept: boolean;
}

export interface ZoneFill {
  zone: Zone;
  /** Cell size, mm; cell (c, r) covers [c·res, (c+1)·res] × [r·res, (r+1)·res]. */
  res: number;
  cols: number;
  rows: number;
  /** Island number + 1 of each cell, 0 where there is no copper. */
  label: Int32Array;
  islands: ZoneIsland[];
}

/** A same-net pad joined by a thermal relief, and how many of its spokes reach the fill. */
export interface Thermal {
  item: number;
  padId: string;
  at: Pt;
  spokes: number;
  zoneId: string;
}

/**
 * Fill every zone of the board, highest priority (first in the list) first.
 * `netOf(i)`: the net of copper item i before zones count (null: none yet, '*': two nets, a short).
 */
export function fillZones(board: Board, items: CopperItem[], netOf: (i: number) => string | null): { fills: ZoneFill[]; thermals: Thermal[] } {
  const zones = board.zones ?? [];
  const fills: ZoneFill[] = [];
  const thermals: Thermal[] = [];
  if (!zones.length) return { fills, thermals };
  // Fine enough to look smooth, coarse enough to stay quick on bigger boards.
  const res = Math.max(0.05, Math.sqrt((board.w * board.h) / 250000));
  const cols = Math.ceil(board.w / res);
  const rows = Math.ceil(board.h / res);
  const n = cols * rows;
  const half = res * Math.SQRT1_2;
  const cx = (c: number): number => (c + 0.5) * res;
  const cy = (r: number): number => (r + 0.5) * res;

  for (const zone of zones) {
    const inside = new Uint8Array(n);
    const block = new Uint8Array(n);
    const relief = new Uint8Array(n);
    const spoke = new Uint8Array(n);
    const clr = Math.max(ZONE_RULES.clearance, RULES.clearance);

    // The outline, row by row (even-odd), kept off the board edge.
    const edge = edgeOf(board) + half;
    const poly = zone.outline;
    for (let r = 0; r < rows; r++) {
      const y = cy(r);
      if (y < edge || y > board.h - edge) continue;
      const xs: number[] = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        if ((a.y <= y && y < b.y) || (b.y <= y && y < a.y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(Math.max(xs[k], edge) / res - 0.5));
        const c1 = Math.min(cols - 1, Math.floor(Math.min(xs[k + 1], board.w - edge) / res - 0.5));
        for (let c = c0; c <= c1; c++) inside[r * cols + c] = 1;
      }
    }

    // Copper on the zone's layer: other nets push the fill back; the zone's own pads get reliefs.
    const same: number[] = [];
    const stamp = (i: number, reach: number, out: Uint8Array, test?: (x: number, y: number) => boolean): void => {
      const [x0, y0, x1, y1] = shapeBounds(items[i].shape);
      const c0 = Math.max(0, Math.floor((x0 - reach) / res));
      const c1 = Math.min(cols - 1, Math.ceil((x1 + reach) / res));
      const r0 = Math.max(0, Math.floor((y0 - reach) / res));
      const r1 = Math.min(rows - 1, Math.ceil((y1 + reach) / res));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const x = cx(c);
          const y = cy(r);
          if (shapeDist(items[i].shape, { x, y }) < reach && (!test || test(x, y))) out[r * cols + c] = 1;
        }
      }
    };
    items.forEach((it, i) => {
      if (it.layer !== zone.layer || it.kind === 'zone') return;
      const net = netOf(i);
      const adopted = net === null && it.kind !== 'pad' && touchesOutline(it, poly);
      if (net === zone.net || adopted) {
        same.push(i);
        if (it.kind === 'pad' && zone.connect === 'thermal') {
          stamp(i, ZONE_RULES.thermalGap + half, relief);
          const { c, hw, hh } = padBox(it);
          const sw = ZONE_RULES.spokeWidth / 2;
          const reach = ZONE_RULES.thermalGap + res;
          stamp(i, ZONE_RULES.thermalGap + half, spoke, (x, y) => (Math.abs(y - c.y) < sw && Math.abs(x - c.x) <= hw + reach) || (Math.abs(x - c.x) < sw && Math.abs(y - c.y) <= hh + reach));
        }
      } else {
        stamp(i, clr + half, block);
      }
    });

    // Zones of other nets filled before this one keep their clearance too.
    for (const f of fills) {
      if (f.zone.layer !== zone.layer || f.zone.net === zone.net) continue;
      const rad = Math.ceil(clr / res) + 1;
      for (let idx = 0; idx < n; idx++) {
        if (!f.label[idx]) continue;
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        // Only the rim matters: inner cells are covered by their neighbours' discs.
        if (c > 0 && c < cols - 1 && r > 0 && r < rows - 1 && f.label[idx - 1] && f.label[idx + 1] && f.label[idx - cols] && f.label[idx + cols]) continue;
        for (let dr = -rad; dr <= rad; dr++) {
          for (let dc = -rad; dc <= rad; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
            if (Math.hypot(dr, dc) * res < clr + res) block[rr * cols + cc] = 1;
          }
        }
      }
    }

    // Islands of what is left (cells joined edge to edge).
    const label = new Int32Array(n);
    const islands: ZoneIsland[] = [];
    const stack = new Int32Array(n);
    for (let start = 0; start < n; start++) {
      if (label[start] || !filled(start)) continue;
      const id = islands.length + 1;
      const cells: number[] = [];
      let top = 0;
      stack[top++] = start;
      label[start] = id;
      while (top) {
        const idx = stack[--top];
        cells.push(idx);
        const c = idx % cols;
        const nb = [c > 0 ? idx - 1 : -1, c < cols - 1 ? idx + 1 : -1, idx - cols, idx + cols];
        for (const q of nb) {
          if (q < 0 || q >= n || label[q] || !filled(q)) continue;
          label[q] = id;
          stack[top++] = q;
        }
      }
      islands.push({ cells, touches: [], kept: true });
    }
    function filled(idx: number): boolean {
      return inside[idx] === 1 && block[idx] === 0 && (relief[idx] === 0 || spoke[idx] === 1);
    }

    // What each island touches: copper of its own net that overlaps its cells.
    for (const i of same) {
      const touched = new Set<number>();
      const [x0, y0, x1, y1] = shapeBounds(items[i].shape);
      for (let r = Math.max(0, Math.floor((y0 - res) / res)); r <= Math.min(rows - 1, Math.ceil((y1 + res) / res)); r++) {
        for (let c = Math.max(0, Math.floor((x0 - res) / res)); c <= Math.min(cols - 1, Math.ceil((x1 + res) / res)); c++) {
          const l = label[r * cols + c];
          if (l && !touched.has(l) && shapeDist(items[i].shape, { x: cx(c), y: cy(r) }) <= half) touched.add(l);
        }
      }
      for (const l of touched) islands[l - 1].touches.push(i);
      // Thermal spokes: count the directions whose spoke crosses the gap into the fill.
      const it = items[i];
      if (it.kind === 'pad' && zone.connect === 'thermal') {
        const { c, hw, hh } = padBox(it);
        const dirs: [number, number, number][] = [
          [1, 0, hw],
          [-1, 0, hw],
          [0, 1, hh],
          [0, -1, hh],
        ];
        let spokes = 0;
        for (const [dx, dy, h0] of dirs) {
          let ok = true;
          for (let d = h0 + res / 2; d <= h0 + ZONE_RULES.thermalGap + res * 1.5 && ok; d += res / 2) {
            const col = Math.floor((c.x + dx * d) / res);
            const row = Math.floor((c.y + dy * d) / res);
            if (col < 0 || row < 0 || col >= cols || row >= rows || !label[row * cols + col]) ok = false;
          }
          if (ok) spokes++;
        }
        thermals.push({ item: i, padId: it.id, at: c, spokes, zoneId: zone.id });
      }
    }
    fills.push({ zone, res, cols, rows, label, islands });
  }
  return { fills, thermals };
}

/** For each island of a fill: the copper items of its layer (any net) that lie on its cells. */
export function islandTouches(f: ZoneFill, items: CopperItem[]): number[][] {
  const { res, cols, rows, label } = f;
  const half = res * Math.SQRT1_2;
  const out: number[][] = f.islands.map(() => []);
  items.forEach((it, i) => {
    if (it.layer !== f.zone.layer || it.kind === 'zone') return;
    const seen = new Set<number>();
    const [x0, y0, x1, y1] = shapeBounds(it.shape);
    for (let r = Math.max(0, Math.floor((y0 - res) / res)); r <= Math.min(rows - 1, Math.ceil((y1 + res) / res)); r++) {
      for (let c = Math.max(0, Math.floor((x0 - res) / res)); c <= Math.min(cols - 1, Math.ceil((x1 + res) / res)); c++) {
        const l = label[r * cols + c];
        if (l && !seen.has(l) && shapeDist(it.shape, { x: (c + 0.5) * res, y: (r + 0.5) * res }) <= half) {
          seen.add(l);
          out[l - 1].push(i);
        }
      }
    }
  });
  return out;
}

/** Middle and half sizes of a pad's copper. */
function padBox(it: CopperItem): { c: Pt; hw: number; hh: number } {
  const sh = it.shape;
  if (sh.kind === 'box') return { c: sh.s.c, hw: sh.s.hw, hh: sh.s.hh };
  if (sh.kind === 'cap') return { c: sh.s.a, hw: sh.s.r, hh: sh.s.r };
  return { c: it.at, hw: 0, hh: 0 };
}

/** Whether a piece of copper lies (at least partly) inside the outline: a track or via with no net there joins the zone. */
function touchesOutline(it: CopperItem, poly: Pt[]): boolean {
  const sh = it.shape;
  if (sh.kind !== 'cap') return false;
  return pointInPolygon(sh.s.a, poly) || pointInPolygon(sh.s.b, poly);
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Whether the kept fill of a layer covers a point. */
export function pourAt(fills: ZoneFill[], layer: string, p: Pt): boolean {
  return fills.some((f) => {
    if (f.zone.layer !== layer) return false;
    const c = Math.floor(p.x / f.res);
    const r = Math.floor(p.y / f.res);
    if (c < 0 || r < 0 || c >= f.cols || r >= f.rows) return false;
    const l = f.label[r * f.cols + c];
    return l > 0 && f.islands[l - 1].kept;
  });
}

/**
 * The kept fill as one SVG path: runs of cells along each row, runs that repeat on the rows below
 * merged into one taller rectangle.
 */
export function fillPath(f: ZoneFill): string {
  const { res, cols, rows, label, islands } = f;
  const on = (idx: number): boolean => label[idx] > 0 && islands[label[idx] - 1].kept;
  const runsOf = (r: number): [number, number][] => {
    const out: [number, number][] = [];
    let c = 0;
    while (c < cols) {
      if (!on(r * cols + c)) {
        c++;
        continue;
      }
      const s = c;
      while (c < cols && on(r * cols + c)) c++;
      out.push([s, c]);
    }
    return out;
  };
  const parts: string[] = [];
  let open = new Map<string, { r0: number; s: number; e: number }>();
  const flush = (b: { r0: number; s: number; e: number }, r1: number): void => {
    const x = +(b.s * res).toFixed(3);
    const y = +(b.r0 * res).toFixed(3);
    const w = +((b.e - b.s) * res).toFixed(3);
    const h = +((r1 - b.r0) * res).toFixed(3);
    parts.push(`M${x} ${y}h${w}v${h}h${-w}z`);
  };
  for (let r = 0; r <= rows; r++) {
    const runs = r < rows ? runsOf(r) : [];
    const next = new Map<string, { r0: number; s: number; e: number }>();
    for (const [s, e] of runs) {
      const k = `${s}:${e}`;
      next.set(k, open.get(k) ?? { r0: r, s, e });
    }
    for (const [k, b] of open) if (!next.has(k)) flush(b, r);
    open = next;
  }
  return parts.join('');
}
