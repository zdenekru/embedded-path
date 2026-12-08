/** Plane geometry for copper shapes, in millimetres. */

export interface Pt {
  x: number;
  y: number;
}

export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/** An axis-aligned box. */
export interface Box {
  c: Pt;
  hw: number;
  hh: number;
}

/** A capsule: a segment with a radius (a circle when a = b). */
export interface Capsule {
  a: Pt;
  b: Pt;
  r: number;
}

/** Copper shapes are capsules (tracks, round pads, vias) or boxes (square pads). */
/** Copper shapes are capsules (tracks, round pads, vias) or boxes (square pads); a zone's fill is cells (see zones.ts). */
export type Shape = { kind: 'cap'; s: Capsule } | { kind: 'box'; s: Box } | { kind: 'cells' };

export function pointSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segSeg(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segsCross(a, b, c, d)) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}

export function pointBox(p: Pt, x: Box): number {
  const dx = Math.max(Math.abs(p.x - x.c.x) - x.hw, 0);
  const dy = Math.max(Math.abs(p.y - x.c.y) - x.hh, 0);
  return Math.hypot(dx, dy);
}

function boxCorners(x: Box): Pt[] {
  return [
    { x: x.c.x - x.hw, y: x.c.y - x.hh },
    { x: x.c.x + x.hw, y: x.c.y - x.hh },
    { x: x.c.x + x.hw, y: x.c.y + x.hh },
    { x: x.c.x - x.hw, y: x.c.y + x.hh },
  ];
}

function segBox(a: Pt, b: Pt, x: Box): number {
  if (pointBox(a, x) === 0 || pointBox(b, x) === 0) return 0;
  const k = boxCorners(x);
  let best = Math.min(pointBox(a, x), pointBox(b, x));
  for (let i = 0; i < 4; i++) best = Math.min(best, segSeg(a, b, k[i], k[(i + 1) % 4]));
  return best;
}

function boxBox(p: Box, q: Box): number {
  const dx = Math.max(Math.abs(p.c.x - q.c.x) - p.hw - q.hw, 0);
  const dy = Math.max(Math.abs(p.c.y - q.c.y) - p.hh - q.hh, 0);
  return Math.hypot(dx, dy);
}

/** Gap between two copper shapes: 0 when they touch or overlap. */
export function gap(p: Shape, q: Shape): number {
  if (p.kind === 'cells' || q.kind === 'cells') return Infinity;
  if (p.kind === 'cap' && q.kind === 'cap') return Math.max(0, segSeg(p.s.a, p.s.b, q.s.a, q.s.b) - p.s.r - q.s.r);
  if (p.kind === 'box' && q.kind === 'box') return boxBox(p.s, q.s);
  const c = (p.kind === 'cap' ? p.s : q.s) as Capsule;
  const x = (p.kind === 'box' ? p.s : q.s) as Box;
  return Math.max(0, segBox(c.a, c.b, x) - c.r);
}

/** Distance from a point to a shape (0 inside it). */
export function shapeDist(sh: Shape, p: Pt): number {
  if (sh.kind === 'cells') return Infinity;
  if (sh.kind === 'box') return pointBox(p, sh.s);
  return Math.max(0, pointSeg(p, sh.s.a, sh.s.b) - sh.s.r);
}

/** A shape's bounding box: [x0, y0, x1, y1]. */
export function shapeBounds(sh: Shape): [number, number, number, number] {
  if (sh.kind === 'cells') return [0, 0, 0, 0];
  if (sh.kind === 'box') return [sh.s.c.x - sh.s.hw, sh.s.c.y - sh.s.hh, sh.s.c.x + sh.s.hw, sh.s.c.y + sh.s.hh];
  const { a, b, r } = sh.s;
  return [Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r];
}

