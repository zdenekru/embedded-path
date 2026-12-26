/**
 * The multimeter of the cabinet. It sees what a real one with its high input resistance sees: also a
 * wire that hangs on a phase only through a heater or a coil, which is where the odd readings of a
 * broken neutral or a missing phase come from. So every load is a resistor here, and the little network
 * of them is solved.
 */

import { t } from '../i18n';
import { type CabinetState, type LoadDef, type Reading, type Src } from './model';
import { nets, potential, sources, type UnionFind } from './sim';

export type MeterMode = Reading['m'];
export const METER_MODES: { m: MeterMode; label: string; name: string }[] = [
  { m: 'vac', label: 'V ~', name: t('AC voltage', 'střídavé napětí') },
  { m: 'vdc', label: 'V ⎓', name: t('DC voltage', 'stejnosměrné napětí') },
  { m: 'ohm', label: 'Ω', name: t('resistance', 'odpor') },
  { m: 'beep', label: '🔊', name: t('continuity: beeps when joined', 'propojení: pípne, když je spojeno') },
];
/** Below this the continuity range beeps, Ω. */
export const BEEP_OHMS = 5;
/** What the leads and contacts themselves have, Ω. */
const LEADS = 0.2;

export interface Shown {
  text: string;
  unit: string;
  v: number | null;
  /** Resistance asked for on something live: nothing was measured. */
  live?: boolean;
  beep?: boolean;
  pa: Src | null;
  pb: Src | null;
}

type Edge = [a: string, b: string, ohms: number];

/** Resistance of each thing outside, Ω: from its current for heaters, a round number for motors and coils. */
function loadEdges(st: CabinetState, l: LoadDef): Edge[] {
  if (st.dead?.includes(l.id) || (l.cut && st.inputs[l.cut])) return [];
  const p = l.pins;
  const star = (r: number): Edge[] => p.slice(0, 3).map((k) => [k, `star:${l.id}`, r]);
  switch (l.kind) {
    case 'heater1': return [[p[0], p[1], 230 / (l.amps ?? 8.7)]];
    case 'heater3': return star(230 / (l.amps ?? 13));
    case 'pump1': return [[p[0], p[1], 12]];
    case 'motor3': return star(6);
    case 'motor6': return [0, 1, 2].map((i) => [p[i], p[i + 3], 6]);
    case 'xfmr': return [[p[0], p[1], 8]];
    case 'coil': return [[p[0], p[1], 900]];
    case 'led24': return [[p[0], p[1], 2400]];
    case 'sensor': return [[p[0], p[1], 2400]];
    case 'plant': return (l.io?.out ?? []).map((o) => [l.io!.plus, o.pin, 480]);
    default: return [];
  }
}

/** Everything that joins two nets by more than a wire. */
function edges(st: CabinetState, ohms: boolean): Edge[] {
  const out: Edge[] = [];
  for (const d of st.devs) {
    const k = (a: string, b: string, r: number): void => void out.push([`${d.id}.${a}`, `${d.id}.${b}`, r]);
    if (d.st.burnt || d.bad === 'coil' || d.bad === 'all') continue;
    switch (d.type) {
      case 'lamp': case 'lampRed': k('X1', 'X2', 47000); break;
      case 'km': k('A1', 'A2', 1100); break;
      case 'relay': k('A1', 'A2', 28000); break;
      case 'relay24': k('A1', 'A2', 1200); break;
      case 'tmr': k('A1', 'A2', 40000); break;
      // The rectifier at a power supply's input does not open for the meter's own small voltage.
      case 'psu': if (!ohms) k('L', 'N', 300000); k('+', '-', 5000); break;
      case 'esw': k('V1+', 'V1-', 1500); k('V2+', 'V2-', 1500); break;
      case 'patron': k('P24', 'GND', 400); for (const i of [1, 2, 3, 4]) k(`DI${i}`, 'DIGND', 4700); break;
      case 'srel':
        k('A1', 'A2', 480);
        // It sends its 24 V out on one terminal of each loop and listens on the other.
        if (d.st.lit) for (const o of ['S11', 'S21', 'Y1']) k('A1', o, 100);
        for (const i of ['S12', 'S22', 'Y2']) k(i, 'A2', 4700);
        break;
      default:
    }
  }
  return [...out, ...st.setup.loads.flatMap((l) => loadEdges(st, l))];
}

/** Voltage of a phase as an arrow, and the 24 V on an axis of its own: [real, imaginary, DC]. */
type Vec = [number, number, number];
const VOLTS: Record<Src, Vec> = { L1: [230, 0, 0], L2: [-115, -199.186, 0], L3: [-115, 199.186, 0], N: [0, 0, 0], PE: [0, 0, 0], M0: [0, 0, 0], P24: [0, 0, 24] };

/** Potential of every net that some path leads to from a fixed one. */
function solve(es: Edge[], uf: UnionFind, fixed: Map<string, Vec>): Map<string, Vec> {
  const g = new Map<string, [string, number][]>();
  for (const [a, b, r] of es) {
    const [x, y] = [uf.f(a), uf.f(b)];
    if (x === y) continue;
    g.set(x, [...(g.get(x) ?? []), [y, 1 / r]]);
    g.set(y, [...(g.get(y) ?? []), [x, 1 / r]]);
  }
  // Only what hangs on something fixed has a voltage at all.
  const seen = new Set(fixed.keys());
  const todo = [...seen];
  while (todo.length) for (const [n] of g.get(todo.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); todo.push(n); }
  const free = [...seen].filter((n) => !fixed.has(n));
  const idx = new Map(free.map((n, i) => [n, i]));
  const m = free.map((n) => {
    const row = new Array<number>(free.length + 3).fill(0);
    for (const [o, s] of g.get(n) ?? []) {
      row[idx.get(n)!] += s;
      const v = fixed.get(o);
      if (v) for (let k = 0; k < 3; k++) row[free.length + k] += s * v[k];
      else row[idx.get(o)!] -= s;
    }
    return row;
  });
  for (let i = 0; i < free.length; i++) {
    const best = m.slice(i).reduce((b, r, j) => (Math.abs(r[i]) > Math.abs(m[b][i]) ? i + j : b), i);
    [m[i], m[best]] = [m[best], m[i]];
    for (let j = 0; j < free.length; j++) {
      if (j === i || !m[j][i]) continue;
      const f = m[j][i] / m[i][i];
      for (let k = i; k < free.length + 3; k++) m[j][k] -= f * m[i][k];
    }
  }
  const out = new Map(fixed);
  free.forEach((n, i) => out.set(n, [0, 1, 2].map((k) => m[i][free.length + k] / m[i][i]) as Vec));
  return out;
}

const num = (x: number): string => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1));

/**
 * What the display says with the red probe on `a` and the black one on `b`.
 * `signals`: terminals a PLC or a machine drives with an analog voltage, V.
 */
export function measure(st: CabinetState, a: string, b: string, m: MeterMode, signals: Record<string, number> = {}): Shown {
  const uf = nets(st);
  const srcs = sources(st, uf);
  const [ra, rb] = [uf.f(a), uf.f(b)];
  const pa = potential(srcs, uf, a);
  const pb = potential(srcs, uf, b);
  const fixed = new Map<string, Vec>();
  for (const [r, s] of srcs) {
    const p = potential(srcs, uf, r);
    if (s.size && p) fixed.set(r, VOLTS[p]);
  }
  for (const [k, v] of Object.entries(signals)) if (!fixed.has(uf.f(k))) fixed.set(uf.f(k), [0, 0, v]);
  const es = edges(st, m === 'ohm' || m === 'beep');
  const at = solve(es, uf, fixed);
  if (m === 'vac' || m === 'vdc') {
    const [x, y] = [at.get(ra), at.get(rb)];
    const v = !x || !y ? 0 : m === 'vac' ? Math.hypot(x[0] - y[0], x[1] - y[1]) : x[2] - y[2];
    const r = Math.abs(v) < 0.05 ? 0 : v;
    return { text: num(r), unit: m === 'vac' ? 'V~' : 'V⎓', v: r, pa, pb };
  }
  if (at.has(ra) || at.has(rb)) return { text: '⚠', unit: '', v: null, live: true, pa, pb };
  let ohms: number | null = LEADS;
  if (ra !== rb) {
    // One volt across the probes: what flows says what is between them.
    const one = solve(es, uf, new Map<string, Vec>([[ra, [0, 0, 1]], [rb, [0, 0, 0]]]));
    let i = 0;
    for (const [x, y, r] of es) {
      const [p, q] = [uf.f(x), uf.f(y)];
      if (p === q || (p !== ra && q !== ra)) continue;
      const o = one.get(p === ra ? q : p);
      if (o) i += (1 - o[2]) / r;
    }
    ohms = i > 1e-9 ? 1 / i + LEADS : null;
  }
  const beep = m === 'beep' && ohms !== null && ohms < BEEP_OHMS;
  if (ohms === null || (m === 'beep' && ohms > 2000)) return { text: 'OL', unit: '', v: null, pa, pb };
  return { ...(ohms >= 1000 ? { text: (ohms / 1000).toFixed(1), unit: 'kΩ' } : { text: num(ohms), unit: 'Ω' }), v: ohms, beep, pa, pb };
}

/** Remembers a reading, for the goals; the same one only once. */
export function noteReading(st: CabinetState, a: string, b: string, m: MeterMode, s: Shown): void {
  const r: Reading = { m, a, b, pa: s.pa, pb: s.pb, v: s.v, feed: st.feed };
  const key = JSON.stringify(r);
  st.seen = [...(st.seen ?? []).filter((x) => JSON.stringify(x) !== key), r].slice(-60);
}
/** A reading like this was taken, whichever probe was where. */
export const wasSeen = (st: CabinetState, f: (r: Reading) => boolean): boolean => (st.seen ?? []).some((r) => f(r) || f({ ...r, a: r.b, b: r.a, pa: r.pb, pb: r.pa }));

