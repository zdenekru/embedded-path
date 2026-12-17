/**
 * The bench oscilloscope (unlocked in the Oscilloscope hex): what its knobs are set to, and what
 * its screen shows for a given probe trace. Pure, so goals and tests can use it as the view does.
 *
 * The screen is 10 divisions wide and 8 high, 0 V in the middle. On AC the simulation gives two
 * periods of a steady wave, which repeat for as long as the window needs.
 */

/** Volts per division, the 1-2-5 steps of a real scope. */
export const V_DIVS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50];
/** Seconds per division. */
export const T_DIVS = [1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, 2e-2, 5e-2, 0.1, 0.2, 0.5, 1];
export const SCREEN_DIVS = { x: 10, y: 8 };
/** Trigger level steps (V per press). */
export const TRIG_STEP = 0.5;
/** Cursors move in tenths of a division. */
export const CURSOR_SNAP = 0.1;
/** Slower than this per division, a DC signal is drawn rolling (the last seconds, newest on the right). */
export const ROLL_FROM = 0.1;

export type CursorMode = 'off' | 'time' | 'volts';

export interface ScopeSettings {
  /** AUTO: the scope picks volts/div, time/div and the trigger level itself. Turning a knob ends it. */
  auto: boolean;
  vdiv: number;
  tdiv: number;
  /** Trigger level in volts, rising edge. */
  trig: number;
  cursors: CursorMode;
  /** Time cursors: divisions from the left edge (0–10). */
  x1: number;
  x2: number;
  /** Voltage cursors: divisions above the middle line (−4…4). */
  y1: number;
  y2: number;
}

export function newScope(): ScopeSettings {
  return { auto: true, vdiv: 2, tdiv: 5e-3, trig: 0, cursors: 'off', x1: 3, x2: 7, y1: -2, y2: 2 };
}

/** Next step up (+1) or down (−1) a list, from wherever the value is now. */
export function stepIn(list: readonly number[], value: number, dir: 1 | -1): number {
  if (dir > 0) return list.find((v) => v > value * 1.0001) ?? list[list.length - 1];
  return [...list].reverse().find((v) => v < value * 0.9999) ?? list[0];
}

/** A trace's frequency: 0 for DC (one value). */
export const traceHz = (trace: number[] | null, hz: number | undefined): number => (trace && trace.length > 1 && hz ? hz : 0);

/** The smallest volts/div that keeps ±peak on screen with a little room. */
export function fitVdiv(peak: number): number {
  return V_DIVS.find((d) => Math.abs(peak) <= d * (SCREEN_DIVS.y / 2) * 0.95) ?? V_DIVS[V_DIVS.length - 1];
}

/** What AUTO sets for this signal: everything fits, two periods or more, the trigger in the middle. */
export function autoset(s: ScopeSettings, trace: number[] | null, hz: number | undefined, roll?: number[]): ScopeSettings {
  if (!trace) return { ...s, auto: true };
  const all = [...trace, ...(roll ?? [])];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const f = traceHz(trace, hz);
  const tdiv = f ? (T_DIVS.find((d) => d * SCREEN_DIVS.x >= 2 / f) ?? T_DIVS[T_DIVS.length - 1]) : 0.5;
  return { ...s, auto: true, vdiv: fitVdiv(Math.max(Math.abs(lo), Math.abs(hi))), tdiv, trig: roundTo((lo + hi) / 2, 0.1) };
}

const roundTo = (v: number, step: number): number => Math.round(v / step) * step;

/** The trace's voltage at time t (seconds) of its repeating window: linear between samples. */
function valueAt(trace: number[], hz: number, t: number): number {
  // The samples cover two periods.
  const span = 2 / hz;
  const n = trace.length;
  const pos = ((((t % span) + span) % span) / span) * n;
  const i = Math.floor(pos) % n;
  const k = pos - Math.floor(pos);
  return trace[i] * (1 - k) + trace[(i + 1) % n] * k;
}

/** Where (s, within the first period) the trace crosses `level` going up; null if it never does. */
export function triggerTime(trace: number[], hz: number, level: number): number | null {
  const n = trace.length / 2;
  const eps = 1e-9;
  for (let i = 0; i < trace.length; i++) {
    const a = trace[i];
    const b = trace[(i + 1) % trace.length];
    if (a < level - eps && b >= level - eps) return (((i + (level - a) / (b - a)) / n) % 1) * (1 / hz);
  }
  return null;
}

export interface ScopeView {
  kind: 'none' | 'dc' | 'roll' | 'wave';
  /** Points to draw: x in divisions (0–10), v in volts. */
  points: [number, number][];
  /** So many periods on screen that the line becomes a band: draw lo…hi instead. */
  band: { lo: number; hi: number } | null;
  /** A wave locked by the trigger. False: it would run across the screen. */
  triggered: boolean;
  /** Any part of the signal beyond the top or bottom of the screen. */
  clipped: boolean;
  /** Whole periods on screen (wave only). */
  periods: number;
  lo: number;
  hi: number;
}

/**
 * What the screen shows. A wave is placed with its trigger point in the middle of the screen; an
 * untriggered one starts wherever `runOffset` says (the view draws a few such sweeps). DC is a flat line, or with a slow
 * timebase the recent history rolling by.
 */
export function scopeView(
  s: ScopeSettings,
  trace: number[] | null,
  hz: number | undefined,
  roll?: { now: number; points: { t: number; v: number }[] } | null,
  /** Untriggered: where this sweep happens to start (s). */
  runOffset = 0,
): ScopeView {
  const none: ScopeView = { kind: 'none', points: [], band: null, triggered: false, clipped: false, periods: 0, lo: 0, hi: 0 };
  if (!trace) return none;
  const lo = Math.min(...trace);
  const hi = Math.max(...trace);
  const limit = (s.vdiv * SCREEN_DIVS.y) / 2;
  const f = traceHz(trace, hz);
  if (!f) {
    const v = trace[0];
    const window = s.tdiv * SCREEN_DIVS.x;
    if (roll && s.tdiv >= ROLL_FROM) {
      const from = roll.now - window;
      const pts = roll.points.filter((p) => p.t >= from).map((p): [number, number] => [((p.t - from) / window) * SCREEN_DIVS.x, p.v]);
      const points: [number, number][] = pts.length >= 2 ? pts : [[0, v], [SCREEN_DIVS.x, v]];
      const vs = points.map(([, x]) => x);
      return { ...none, kind: 'roll', points, triggered: true, clipped: vs.some((x) => Math.abs(x) > limit), lo: Math.min(...vs), hi: Math.max(...vs) };
    }
    return { ...none, kind: 'dc', points: [[0, v], [SCREEN_DIVS.x, v]], triggered: true, clipped: Math.abs(v) > limit, lo: v, hi: v };
  }
  const window = s.tdiv * SCREEN_DIVS.x;
  const periods = window * f;
  const flat = hi - lo < 1e-3;
  const t0 = triggerTime(trace, f, s.trig);
  const triggered = flat || (t0 !== null && s.trig > lo && s.trig < hi);
  const clipped = hi > limit || lo < -limit;
  if (periods > 25) return { ...none, kind: 'wave', band: { lo, hi }, triggered, clipped, periods, lo, hi };
  // The trigger point sits in the middle of the screen.
  const start = (triggered && t0 !== null ? t0 : runOffset) - window / 2;
  const n = 300;
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const x = (i / n) * SCREEN_DIVS.x;
    return [x, valueAt(trace, f, start + (x / SCREEN_DIVS.x) * window)];
  });
  return { kind: 'wave', points, band: null, triggered, clipped, periods, lo, hi };
}

/** What the cursors measure: time between the time cursors and its inverse, or volts between the voltage cursors. */
export function cursorReadout(s: ScopeSettings): { dt: number; hz: number; dv: number } {
  const dt = Math.abs(s.x2 - s.x1) * s.tdiv;
  return { dt, hz: dt > 0 ? 1 / dt : 0, dv: Math.abs(s.y2 - s.y1) * s.vdiv };
}

/** Settings as they follow the signal: AUTO keeps re-fitting, manual stays put. */
export function effectiveScope(s: ScopeSettings, trace: number[] | null, hz: number | undefined, roll?: number[]): ScopeSettings {
  return s.auto ? autoset(s, trace, hz, roll) : s;
}

/** Engineering text: 0.005 s → "5 ms". */
export function timeText(sec: number): string {
  const a = Math.abs(sec);
  if (a >= 1) return `${trim(sec)} s`;
  if (a >= 1e-3) return `${trim(sec * 1e3)} ms`;
  return `${trim(sec * 1e6)} µs`;
}

export function voltText(v: number): string {
  return Math.abs(v) < 1 && v !== 0 ? `${trim(v * 1000)} mV` : `${trim(v)} V`;
}

/** The function generator's frequencies: the E24 series, 10 Hz to 10 kHz. */
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
export const GEN_HZ: readonly number[] = [...[1, 10, 100].flatMap((m) => E24.map((v) => v * m)), 10000];

/** The generator one step (±1) or one decade (±10) on from `hz`, kept on GEN_HZ. */
export function stepGen(hz: number, by: 1 | -1 | 10 | -10): number {
  const at = GEN_HZ.reduce((best, v, i) => (Math.abs(Math.log(v / hz)) < Math.abs(Math.log(GEN_HZ[best] / hz)) ? i : best), 0);
  const to = Math.abs(by) === 10 ? at + Math.sign(by) * E24.length : at + by;
  return GEN_HZ[Math.max(0, Math.min(GEN_HZ.length - 1, to))];
}

export function hzText(hz: number): string {
  return hz >= 1000 ? `${trim(hz / 1000)} kHz` : `${trim(hz)} Hz`;
}

function trim(x: number): string {
  const r = Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2);
  return r.includes('.') ? r.replace(/\.?0+$/, '') : r;
}
