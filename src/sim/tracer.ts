import { probeHole, type MeterState } from '../circuit/meter';
import type { Circuit } from '../circuit/types';
import { traceCurve, type TracePoint } from './analyze';

/**
 * The curve tracer: a desk instrument that sweeps its own voltage through the two clips and draws
 * the current against the voltage (a V-A characteristic). HOLD keeps a trace on screen, −I turns
 * the current upside down (to see what a supply pushes out instead of what a part takes in).
 */

/** The screen: ±v volts across, ±i amps up and down. */
export interface TracerRange {
  v: number;
  i: number;
}

/** A cross on the screen the curve has to pass through. */
export interface TracerTarget {
  v: number;
  i: number;
}

/** What the tracer shows now. */
export interface TracerView {
  range: TracerRange;
  /** The sweep between the clips (current already turned over by −I), or null with a clip on the desk. */
  live: TracePoint[] | null;
  /** The trace HOLD kept, as it was drawn then. */
  held: TracePoint[] | null;
  flip: boolean;
  targets: TracerTarget[];
}

/** The knobs: what HOLD kept and whether −I is pressed. */
export interface TracerSettings {
  held: TracePoint[] | null;
  flip: boolean;
}

export const newTracer = (): TracerSettings => ({ held: null, flip: false });

/** Screen divisions: 10 across (volts), 8 up (current). */
export const TRACER_DIVS = { x: 10, y: 8 } as const;

/** How close (a fraction of the half-screen) a curve must pass a cross to count. */
export const TARGET_TOL = 0.02;

export function tracerView(circuit: Circuit, meter: MeterState | null, st: TracerSettings, range: TracerRange, targets: TracerTarget[] = []): TracerView {
  const red = meter ? probeHole(meter.red) : null;
  const black = meter ? probeHole(meter.black) : null;
  const raw = red && black ? traceCurve(circuit, red, black, range.v, range.i) : null;
  const live = raw && st.flip ? raw.map((p) => ({ v: p.v, i: -p.i })) : raw;
  return { range, live, held: st.held, flip: st.flip, targets };
}

/** Distance from a point to a segment, on the screen's scale (the half-screen is 1 both ways). */
function segDist(p: TracerTarget, a: TracePoint, b: TracePoint, r: TracerRange): number {
  const [px, py, ax, ay, bx, by] = [p.v / r.v, p.i / r.i, a.v / r.v, a.i / r.i, b.v / r.v, b.i / r.i];
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether a curve passes through a cross (within TARGET_TOL of the half-screen). */
export function through(curve: readonly TracePoint[] | null | undefined, t: TracerTarget, r: TracerRange, tol = TARGET_TOL): boolean {
  if (!curve) return false;
  for (let k = 1; k < curve.length; k++) if (segDist(t, curve[k - 1], curve[k], r) < tol) return true;
  return false;
}

/** The current a curve passes at `v` volts (the first crossing of that voltage), or null if it never gets there. */
export function currentAt(curve: readonly TracePoint[] | null | undefined, v: number): number | null {
  if (!curve) return null;
  for (let k = 1; k < curve.length; k++) {
    const a = curve[k - 1];
    const b = curve[k];
    if ((a.v - v) * (b.v - v) <= 0 && a.v !== b.v) return a.i + ((b.i - a.i) * (v - a.v)) / (b.v - a.v);
  }
  return null;
}

/** The voltage at which a curve passes `i` amps (the first time), or null. */
export function voltsAt(curve: readonly TracePoint[] | null | undefined, i: number): number | null {
  if (!curve) return null;
  for (let k = 1; k < curve.length; k++) {
    const a = curve[k - 1];
    const b = curve[k];
    if ((a.i - i) * (b.i - i) <= 0 && a.i !== b.i) return a.v + ((b.v - a.v) * (i - a.i)) / (b.i - a.i);
  }
  return null;
}

/**
 * Where two curves cross, inside the screen: the operating point when one is a part and the other
 * the line of the circuit that feeds it. Null when they do not meet (or lie on top of each other).
 */
export function crossing(a: readonly TracePoint[] | null | undefined, b: readonly TracePoint[] | null | undefined, r: TracerRange): TracePoint | null {
  if (!a || !b) return null;
  const inside = (p: TracePoint): boolean => Math.abs(p.v) <= r.v * 1.001 && Math.abs(p.i) <= r.i * 1.001;
  for (let j = 1; j < a.length; j++) {
    const [p, q] = [a[j - 1], a[j]];
    for (let k = 1; k < b.length; k++) {
      const [u, w] = [b[k - 1], b[k]];
      // Solve p + s·(q − p) = u + t·(w − u), in screen units so both axes weigh the same.
      const d1 = { x: (q.v - p.v) / r.v, y: (q.i - p.i) / r.i };
      const d2 = { x: (w.v - u.v) / r.v, y: (w.i - u.i) / r.i };
      const den = d1.x * d2.y - d1.y * d2.x;
      if (Math.abs(den) < 1e-12) continue;
      const ex = (u.v - p.v) / r.v;
      const ey = (u.i - p.i) / r.i;
      const s = (ex * d2.y - ey * d2.x) / den;
      const t = (ex * d1.y - ey * d1.x) / den;
      if (s < 0 || s > 1 || t < 0 || t > 1) continue;
      const hit = { v: p.v + s * (q.v - p.v), i: p.i + s * (q.i - p.i) };
      if (inside(hit)) return hit;
    }
  }
  return null;
}

/** Whether a curve is a straight line through zero (a resistor), within a few per cent. */
export function straight(curve: readonly TracePoint[] | null | undefined, r: TracerRange): boolean {
  if (!curve) return false;
  const pts = curve.filter((p) => Math.abs(p.v) <= r.v && Math.abs(p.i) <= r.i && (Math.abs(p.v) > r.v * 0.1 || Math.abs(p.i) > r.i * 0.1));
  if (pts.length < 6) return false;
  // Best slope through the origin, on the screen's scale; then the worst miss.
  const sxy = pts.reduce((s, p) => s + (p.v / r.v) * (p.i / r.i), 0);
  const sxx = pts.reduce((s, p) => s + (p.v / r.v) ** 2, 0);
  if (!sxx) return false;
  const k = sxy / sxx;
  return pts.every((p) => Math.abs(p.i / r.i - k * (p.v / r.v)) / Math.hypot(1, k) < 0.03);
}
