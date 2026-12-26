/**
 * The cabinet's simulation, on the level of switches: which terminals are joined (wires, terminal
 * blocks, closed contacts), which of L1 L2 L3 N PE (and a 24 V DC signal) each net carries, and
 * what that does to coils, lights, breakers and the loads outside. Plus the panel builder's checks
 * on every wire.
 */

import { t } from '../i18n';
import { linkMask } from '../net/net';

const nice = (x: number): string => String(Math.round(x * 10) / 10);
import { COLOR, PARTS, clampMax, clampRange, hasLever, isBreaker, isCoil, isJumper, isLamp, isPE, isRcd, isTerminal, size, sizeFor, termLabel, type WireColor } from './parts';
import { bridged, contactKey, contactShut, devName, outKey, railNode, splitKey, type CabinetState, type Device, type LoadDef, type LoadKind, type Src } from './model';

export interface UnionFind {
  f(k: string): string;
  u(a: string, b: string): void;
}

function unionFind(): UnionFind {
  const p = new Map<string, string>();
  const f = (k: string): string => {
    if (!p.has(k)) p.set(k, k);
    let r = k;
    while (p.get(r) !== r) r = p.get(r)!;
    let c = k;
    while (p.get(c) !== r) {
      const n = p.get(c)!;
      p.set(c, r);
      c = n;
    }
    return r;
  };
  return { f, u: (a, b) => void p.set(f(a), f(b)) };
}

/** 'flow': as it is now, but with every breaker open: what a breaker's output feeds this moment. */
type Mode = 'state' | 'prot' | 'flow';

/**
 * Terminal pairs a part joins. 'prot' closes every contact and opens every breaker: what is left
 * joined to a breaker's output is what that breaker protects.
 */
function links(d: Device, mode: Mode): [string, string][] {
  const all = contacts(d, mode);
  // A contact that has failed looks like any other. (What a wire is, and what protects it, does not change with that.)
  return d.bad && mode !== 'prot' ? all.filter(([a, b]) => `${a}-${b}` !== d.bad) : all;
}
function contacts(d: Device, mode: Mode): [string, string][] {
  const st = d.st;
  const all = mode === 'prot';
  const open = mode !== 'state';
  switch (d.type) {
    case 'term':
    case 'termN':
    case 'termPE':
      return [['t', 'b']];
    case 'term4':
    case 'termN4':
    case 'termPE4':
      return [['t', 't2'], ['t', 'b'], ['t', 'b2']];
    case 'mcb3':
    case 'mcb3n':
    case 'mpcb':
      return !open && st.on ? [['1', '2'], ['3', '4'], ['5', '6']] : [];
    case 'mcb1':
    case 'mcb1c':
    case 'mcb1d':
      return !open && st.on ? [['1', '2']] : [];
    case 'rcd':
      // No overcurrent trip: for what protects a wire it is just closed.
      return all || st.on ? [['1', '2'], ['3', '4']] : [];
    case 'km':
      if (all) return [['1', '2'], ['3', '4'], ['5', '6'], ['13', '14'], ['21', '22']];
      if (st.coil) return [['1', '2'], ['3', '4'], ['5', '6'], ['13', '14']];
      // Welded: the main contacts stay closed, and 21-22, a mirror contact (IEC 60947-4-1, annex F), cannot close.
      return st.weld ? [['1', '2'], ['3', '4'], ['5', '6']] : [['21', '22']];
    case 'olr':
      // The heaters are always in the circuit: a trip only moves the two small contacts.
      return [['1', '2'], ['3', '4'], ['5', '6'], ...(all || !st.tripped ? [['95', '96'] as [string, string]] : []), ...(all || st.tripped ? [['97', '98'] as [string, string]] : [])];
    case 'tmr':
      if (all) return [['17', '18'], ['17', '28']];
      return st.step === 1 ? [['17', '18']] : st.step === 3 ? [['17', '28']] : [];
    case 'srel':
      return all || st.coil ? [['13', '14'], ['23', '24'], ['33', '34']] : [];
    case 'relay':
    case 'relay24':
      return all ? [['11', '12'], ['11', '14']] : st.coil ? [['11', '14']] : [['11', '12']];
    case 'sel':
      return all || st.on ? [['13', '14']] : [];
    case 'start':
      return all || st.pressed ? [['13', '14']] : [];
    case 'stop':
      return all || !st.pressed ? [['11', '12']] : [];
    case 'patron':
      // NPN outputs: each one that is on joins its terminal to DOGND.
      return [1, 2, 3, 4].filter((i) => all || (st.dout ?? 0) & (1 << (i - 1))).map((i) => [`DO${i}`, 'DOGND']);
    default:
      return [];
  }
}

export function nets(st: CabinetState, mode: Mode = 'state'): UnionFind {
  const uf = unionFind();
  for (const d of st.devs) for (const [a, b] of links(d, mode)) uf.u(`${d.id}.${a}`, `${d.id}.${b}`);
  // A comb bridge joins the terminal blocks it sits in.
  for (const j of st.devs) {
    if (!isJumper(j.type)) continue;
    const [first, ...rest] = bridged(st, j);
    for (const d of rest) uf.u(`${first.id}.t`, `${d.id}.t`);
  }
  // A PE terminal block's foot clamps onto the DIN rail: the rail joins every PE block on it (in a metal cabinet, every rail).
  for (const d of st.devs) if (isPE(d.type)) uf.u(`${d.id}.t`, railNode(st, d.rail));
  for (const w of st.wires) if (!w.bad || mode === 'prot') uf.u(w.a, w.b);
  // A float switch outside is a contact between its two terminals: closed while the water is up.
  for (const l of st.setup.loads) if (l.kind === 'float' && (mode === 'prot' || (l.input && st.inputs[l.input]))) uf.u(l.pins[0], l.pins[1]);
  for (const l of st.setup.loads) {
    // A switch outside, at rest or worked; its first wire may be broken, its first contact stuck closed.
    l.contacts?.forEach((c, i) => {
      if (mode === 'prot' || contactShut(st, l, i)) uf.u(c.a, c.b);
    });
    // A sensor's output is a transistor: to its + (PNP) or to its − (NPN).
    if (l.kind === 'sensor' && (mode === 'prot' || st.out[l.id] === 'on')) uf.u(l.pins[2], l.pins[l.npn ? 1 : 0]);
  }
  // A machine's contacts: each between the strip's + and its own terminal.
  for (const l of st.setup.loads) for (const c of l.io?.di ?? []) if (mode === 'prot' || st.inputs[contactKey(c.n)]) uf.u(l.io!.plus, c.pin);
  // A short in a load's cable: its first two cores touch (L and N, or two phases).
  if (mode !== 'prot') for (const l of st.setup.loads) if (l.fault && st.inputs[l.fault]) uf.u(l.pins[0], l.pins[1]);
  return uf;
}

export type Sources = Map<string, Set<Src>>;
const AC: Src[] = ['L1', 'L2', 'L3', 'N', 'PE'];
const PH: Src[] = ['L1', 'L2', 'L3'];

/** Which potentials each net carries. The feed needs the isolator on; signals from outside come on their own. */
export function sources(st: CabinetState, uf: UnionFind, always = false): Sources {
  const m: Sources = new Map();
  for (const d of st.devs) {
    if (!d.src) continue;
    if (!always) {
      if (AC.includes(d.src) && (!st.feed || st.fuse)) continue;
      if (!AC.includes(d.src) && st.dcFault) continue;
      if (d.gate && !st.inputs[d.gate]) continue;
    }
    const r = uf.f(`${d.id}.t`);
    if (!m.has(r)) m.set(r, new Set());
    m.get(r)!.add(d.src);
  }
  // A 24 V power supply gives +24 V and 0 V while 230 V reaches its L and N.
  const add = (k: string, s: Src): void => {
    const r = uf.f(k);
    if (!m.has(r)) m.set(r, new Set());
    m.get(r)!.add(s);
  };
  for (const d of st.devs) {
    if (d.type !== 'psu') continue;
    if (!always && (st.dcFault || d.st.burnt || d.bad)) continue;
    if (!always) {
      const x = volts(m, uf, `${d.id}.L`, `${d.id}.N`);
      if (x.dc || x.v < 150 || x.v > 300) continue;
    }
    add(`${d.id}.+`, 'P24');
    add(`${d.id}.-`, 'M0');
  }
  return m;
}

/** Two things that must never meet: two phases, a phase and N/PE/0 V, +24 V and anything else. */
function isShort(s: Set<Src>): boolean {
  const hot = [...PH, 'P24' as Src].filter((p) => s.has(p));
  return hot.length > 1 || (hot.length === 1 && (s.has('N') || s.has('PE') || s.has('M0')));
}

export function potential(srcs: Sources, uf: UnionFind, key: string): Src | null {
  const s = srcs.get(uf.f(key));
  if (!s) return null;
  return PH.find((p) => s.has(p)) ?? (s.has('P24') ? 'P24' : s.has('M0') ? 'M0' : s.has('N') ? 'N' : s.has('PE') ? 'PE' : null);
}

/** Voltage between two terminals: 400 phase to phase, 230 phase to N, PE or the DC side, 24 V DC. */
export function volts(srcs: Sources, uf: UnionFind, a: string, b: string): { v: number; dc: boolean } {
  const pa = potential(srcs, uf, a);
  const pb = potential(srcs, uf, b);
  if (!pa || !pb || pa === pb) return { v: 0, dc: false };
  const phA = PH.includes(pa);
  const phB = PH.includes(pb);
  if (phA && phB) return { v: 400, dc: false };
  if (phA || phB) return { v: 230, dc: false };
  const dc = new Set([pa, pb]);
  if (dc.has('P24') && (dc.has('M0') || dc.has('PE') || dc.has('N'))) return { v: 24, dc: true };
  return { v: 0, dc: false };
}

export interface SimResult {
  /** What happened: trips, burns (already translated). */
  events: string[];
  uf: UnionFind;
  /** Net roots that carry a phase or +24 V. */
  live: Set<string>;
}

/** Whether a coil pulls in at this voltage, and whether it burns. */
function coilAt(d: Device, x: { v: number; dc: boolean }): { on: boolean; burn: boolean } {
  if (d.type === 'tmr') return { on: x.v > 16 && x.v < 266, burn: x.v > 300 };
  if (d.type === 'relay24') return { on: x.dc && x.v > 18 && x.v < 30, burn: !x.dc && x.v > 100 };
  return { on: !x.dc && x.v > 150 && x.v < 300, burn: x.v > 300 };
}

/** How many times its rated current a breaker's magnetic trip needs at the least: B 3×, C 5×, D 10×. */
export const INSTANT: Record<string, [number, number]> = { B: [3, 5], C: [5, 10], D: [10, 20] };
/** A small motor starting draws this many times its running current for a moment. */
export const INRUSH = 7;
/** Running current of a pump outside (0.55 kW, 230 V) unless its load says otherwise, A. */
export const PUMP_A = 4;
/** Running current of each kind of load when its def gives none, A (three-phase: per phase). */
export const LOAD_A: Record<LoadKind, number> = { heater3: 13, heater1: 8.7, pump1: PUMP_A, motor3: 4.8, motor6: 11, xfmr: 4.3, coil: 0, led24: 0, float: 0, contact: 0, sensor: 0, plant: 0 };
/** Switch-on current of each kind, × its running current: motors about 7, a transformer's core up to 15 and more. */
export const LOAD_INRUSH: Record<LoadKind, number> = { heater3: 1, heater1: 1, pump1: INRUSH, motor3: INRUSH, motor6: INRUSH, xfmr: 15, coil: 1, led24: 1, float: 1, contact: 1, sensor: 1, plant: 1 };
/** A jammed motor draws this many times its rated current. */
export const JAM = 1.2;
/**
 * Thermal trip: a breaker holds this many times its rating for an hour and more (EN 60898: 1.13;
 * a motor breaker, IEC 60947-4-1 class 10: 1.05). Above it, it trips: in minutes, the game says at once.
 */
export const HOLD = 1.13;
export const HOLD_MOTOR = 1.05;

/** Whether a load runs, whichever way and in star or delta. */
export const runs = (st: CabinetState, l: LoadDef): boolean => ['on', 'rev', 'star'].includes(st.out[l.id]) && l.kind !== 'sensor' && l.kind !== 'led24';
/** A load's current now: its rating, more if its shaft is jammed, a third of it in star. */
export function loadAmps(st: CabinetState, l: LoadDef): number {
  return (l.amps ?? LOAD_A[l.kind]) * (l.jam && st.inputs[l.jam] ? JAM : 1) / (st.out[l.id] === 'star' ? 3 : 1);
}
const threePhase = (l: LoadDef): boolean => l.kind === 'heater3' || l.kind === 'motor3' || l.kind === 'motor6';
/** The pins that carry a load's phase current: L, or U V W (a six-lead motor's U1 V1 W1). */
const phasePins = (l: LoadDef): string[] => (threePhase(l) ? l.pins.slice(0, 3) : [l.pins[0]]);

/** A breaker's thermal rating now (a motor breaker: where its dial is). */
export function ratingOf(d: Device): number {
  return d.set ?? PARTS[d.type].rating ?? 0;
}
/** From what current a breaker's magnetic trip may act at once, A. */
export function instantOf(d: Device): number {
  const p = PARTS[d.type];
  return p.magnetic ?? INSTANT[p.curve ?? 'C'][0] * (p.rating ?? 0);
}
/** C16, D10, or a motor breaker's setting. */
export function protLabel(d: Device): string {
  const p = PARTS[d.type];
  return p.adjust ? `${nice(ratingOf(d))} A` : `${p.curve}${p.rating}`;
}

/**
 * Every breaker pole a current at this terminal flows through: the nearest breaker (whose output
 * it is joined to with every contact closed), then whatever feeds that one, up to the feed.
 */
function upstream(st: CabinetState, uf: UnionFind, key: string, sides = poleSides(st, uf), seen = new Set<string>()): { b: Device; pole: number }[] {
  const r = uf.f(key);
  const out: { b: Device; pole: number }[] = [];
  for (const p of sides) {
    const k = `${p.b.id}:${p.pole}`;
    if (seen.has(k) || uf.f(p.down) !== r) continue;
    seen.add(k);
    out.push({ b: p.b, pole: p.pole }, ...upstream(st, uf, p.up, sides, seen));
  }
  return out;
}

export interface PoleSide {
  b: Device;
  pole: number;
  /** The terminal on the feed's side, and the one it protects. */
  up: string;
  down: string;
}

/**
 * Which side of each breaker pole the feed comes from. On AC a breaker does not care: OEZ LTE / LTN,
 * the GV2ME and the LFN may be fed on 1 or on 2 alike. Walked out from the feed terminals with every
 * breaker open (`uf` from nets 'prot'): the side reached first is the supply side. A pole the feed
 * does not reach yet: 1 up, 2 down.
 */
export function poleSides(st: CabinetState, uf: UnionFind): PoleSide[] {
  const poles = st.devs.filter((d) => isBreaker(d.type)).flatMap((b) => PARTS[b.type].top.map((x, i) => ({ b, pole: i, a: `${b.id}.${x}`, z: `${b.id}.${PARTS[b.type].bot[i]}` })));
  const seen = new Set(st.devs.filter((d) => d.src).map((d) => uf.f(`${d.id}.t`)));
  let frontier = new Set(seen);
  const out: PoleSide[] = [];
  const done = new Set<(typeof poles)[number]>();
  while (frontier.size) {
    const next = new Set<string>();
    for (const p of poles) {
      if (done.has(p)) continue;
      const [ra, rz] = [uf.f(p.a), uf.f(p.z)];
      const fromA = frontier.has(ra);
      if (!fromA && !frontier.has(rz)) continue;
      done.add(p);
      const [up, down] = fromA ? [p.a, p.z] : [p.z, p.a];
      out.push({ b: p.b, pole: p.pole, up, down });
      const rd = uf.f(down);
      if (!seen.has(rd)) {
        seen.add(rd);
        next.add(rd);
      }
    }
    frontier = next;
  }
  for (const p of poles) if (!done.has(p)) out.push({ b: p.b, pole: p.pole, up: p.a, down: p.z });
  return out;
}

/** Current through each breaker pole from these loads (each load's current times f), with the loads' names. */
function poleCurrents(st: CabinetState, loads: LoadDef[], f: (l: LoadDef) => number): Map<Device, { amps: number; names: string[] }> {
  const uf = nets(st, 'flow');
  const per = new Map<string, { b: Device; amps: number; names: string[] }>();
  for (const l of loads) {
    for (const pin of phasePins(l)) {
      for (const { b, pole } of upstream(st, uf, pin)) {
        const k = `${b.id}:${pole}`;
        const x = per.get(k) ?? { b, amps: 0, names: [] };
        x.amps += f(l);
        if (!x.names.includes(l.name)) x.names.push(l.name);
        per.set(k, x);
      }
    }
  }
  // Per breaker, its most loaded pole.
  const out = new Map<Device, { amps: number; names: string[] }>();
  for (const x of per.values()) if (!out.has(x.b) || out.get(x.b)!.amps < x.amps) out.set(x.b, { amps: x.amps, names: x.names });
  return out;
}

const trip = (b: Device): void => {
  b.st.on = false;
  b.st.tripped = true;
};

/** Settles the circuit: trips breakers on a short, pulls coils in one at a time, lights lamps, runs the loads; then start-up surges, overloads and RCDs. */
export function simulate(st: CabinetState): SimResult {
  const was = { ...st.out };
  const r = settle(st);
  for (let k = 0; k < 6; k++) {
    let changed = false;
    // Loads that just started: their inrush, added up per breaker, trips one whose instant trip is too low (a B curve on a motor).
    const started = st.setup.loads.filter((l) => runs(st, l) && !['on', 'rev', 'star'].includes(was[l.id]) && (l.inrush ?? LOAD_INRUSH[l.kind]) > 1);
    for (const [b, x] of poleCurrents(st, started, (l) => (l.inrush ?? LOAD_INRUSH[l.kind]) * loadAmps(st, l))) {
      const lim = instantOf(b);
      // It may trip anywhere in its instant band: from the band's bottom on, count on it.
      if (!b.st.on || x.amps < lim) continue;
      trip(b);
      changed = true;
      const amps = nice(x.amps);
      const p = PARTS[b.type];
      r.events.push(p.magnetic
        ? t(`${b.name} tripped as ${x.names.join(', ')} switched on: ${amps} A for a moment, and its magnetic trip acts from ${p.magnetic} A`, `${b.name} vypadl při zapnutí ${x.names.join(', ')}: na okamžik ${amps} A a jeho zkratová spoušť působí od ${p.magnetic} A`)
        : t(
          `${b.name} (${p.curve}${p.rating}) tripped as ${x.names.join(', ')} switched on: it draws many times its current for a moment (${amps} A here), and a ${p.curve} curve may trip instantly from ${INSTANT[p.curve!][0]} × ${p.rating} A = ${lim} A`,
          `${b.name} (${p.curve}${p.rating}) vypadl při zapnutí ${x.names.join(', ')}: na okamžik si vezme mnohonásobek svého proudu (tady ${amps} A) a charakteristika ${p.curve} smí vypnout okamžitě už od ${INSTANT[p.curve!][0]} × ${p.rating} A = ${lim} A`,
        ));
    }
    // Overload: more than a breaker holds, for minutes on end; its bimetal warms up and trips it.
    const running = st.setup.loads.filter((l) => runs(st, l));
    for (const { d, amps, names } of overloads(st, running)) {
      d.st.tripped = true;
      changed = true;
      r.events.push(t(
        `${d.name} tripped after a few minutes: ${names.join(' + ')} draws ${nice(amps)} A through it and it is set to ${nice(ratingOf(d))} A. It opened 95-96 and closed 97-98`,
        `${d.name} po pár minutách vypnulo: ${names.join(' + ')} si přes něj bere ${nice(amps)} A a je nastavené na ${nice(ratingOf(d))} A. Rozepnulo 95-96 a sepnulo 97-98`,
      ));
    }
    for (const [b, x] of poleCurrents(st, running, (l) => loadAmps(st, l))) {
      const motor = Boolean(PARTS[b.type].adjust);
      const hold = ratingOf(b) * (motor ? HOLD_MOTOR : HOLD);
      if (!b.st.on || x.amps <= hold + 1e-9) continue;
      trip(b);
      changed = true;
      const amps = nice(x.amps);
      r.events.push(t(
        `${b.name} (${protLabel(b)}) tripped on overload after a few minutes: ${x.names.join(' + ')} draw ${amps} A, and it holds only up to ${motor ? HOLD_MOTOR : HOLD} × ${nice(ratingOf(b))} A = ${nice(hold)} A`,
        `${b.name} (${protLabel(b)}) vypadl po pár minutách na přetížení: ${x.names.join(' + ')} berou ${amps} A a on vydrží jen do ${motor ? HOLD_MOTOR : HOLD} × ${nice(ratingOf(b))} A = ${nice(hold)} A`,
      ));
    }
    // RCDs: whatever goes out through one on L must come back through it on N.
    for (const q of st.devs) {
      if (!isRcd(q.type) || !q.st.on) continue;
      // What lies behind it: what its outputs reach with it open (closed, its input and output are one net).
      q.st.on = false;
      const behind = nets(st);
      q.st.on = true;
      // Fed from below (on 2 and 4), what lies behind it is on 1 and 3: it does not care which way.
      const fedAt = (k: string): boolean => st.devs.some((d) => d.src && behind.f(`${d.id}.t`) === behind.f(k));
      const rev = fedAt(`${q.id}.2`) && !fedAt(`${q.id}.1`);
      const why = rcdTrip(st, r, behind, `${q.id}.${rev ? 1 : 2}`, `${q.id}.${rev ? 3 : 4}`);
      if (!why) continue;
      trip(q);
      changed = true;
      r.events.push(why(q.name));
    }
    if (!changed) break;
    const again = settle(st);
    r.events.push(...again.events);
    r.uf = again.uf;
    r.live = again.live;
  }
  r.events.push(...alarms(st, r));
  return { events: r.events, uf: r.uf, live: r.live };
}

/** Overload relays that carry more than they hold. What lies behind one: what its outputs still reach with it taken out. */
function overloads(st: CabinetState, running: LoadDef[]): { d: Device; amps: number; names: string[] }[] {
  const out: { d: Device; amps: number; names: string[] }[] = [];
  for (const d of st.devs) {
    if (d.type !== 'olr' || d.st.tripped) continue;
    const uf = nets({ ...st, devs: st.devs.filter((x) => x !== d) });
    const srcs = sources(st, uf);
    let top = 0;
    const names = new Set<string>();
    for (const [a, b] of [['1', '2'], ['3', '4'], ['5', '6']]) {
      const fed = (k: string): boolean => PH.includes(potential(srcs, uf, `${d.id}.${k}`) as Src);
      if (fed(a) === fed(b)) continue;
      const down = uf.f(`${d.id}.${fed(a) ? b : a}`);
      let amps = 0;
      for (const l of running) {
        const n = (threePhase(l) ? l.pins : [l.pins[0]]).filter((k) => uf.f(k) === down).length;
        if (!n) continue;
        // In delta one lead carries the current of one winding, 1/√3 of the line's; both leads together, all of it.
        amps += loadAmps(st, l) / (l.kind === 'motor6' && st.out[l.id] !== 'star' && n === 1 ? Math.sqrt(3) : 1);
        names.add(l.name);
      }
      top = Math.max(top, amps);
    }
    if (top > ratingOf(d) * HOLD_MOTOR + 1e-9) out.push({ d, amps: top, names: [...names] });
  }
  return out;
}

/** Why an RCD trips now (a message for its name), or null. `behind` joins its outputs to what they feed, with it open. */
function rcdTrip(st: CabinetState, r: SimResult, behind: UnionFind, lKey: string, nKey: string): ((name: string) => string) | null {
  const lOut = behind.f(lKey);
  const nOut = behind.f(nKey);
  // Someone touching a live part behind it: current to earth, never back on N.
  for (const l of st.setup.loads) {
    if (!l.leak || !st.inputs[l.leak]) continue;
    const k = l.pins[0];
    if (r.live.has(r.uf.f(k)) && behind.f(k) === lOut) {
      return (name) => t(`${name} tripped in about 30 ms: current flowed to earth through the person at ${l.name} and never came back on N. A shock, but a harmless one`, `${name} vypadl asi za 30 ms: proud tekl přes člověka u ${l.name} do země a po N se nevrátil. Rána, ale neškodná`);
    }
  }
  // Every consumer: both its ends behind the RCD, or neither.
  const ends: [string, string, string][] = [];
  for (const l of st.setup.loads) if (!threePhase(l) && l.kind !== 'float' && l.kind !== 'sensor' && st.out[l.id] === 'on') ends.push([l.name, l.pins[0], l.pins[1]]);
  for (const d of st.devs) {
    if (isLamp(d.type) && d.st.lit) ends.push([d.name, `${d.id}.X1`, `${d.id}.X2`]);
    if (isCoil(d.type) && d.st.coil) ends.push([d.name, `${d.id}.A1`, `${d.id}.A2`]);
    if (d.type === 'psu' && d.st.lit) ends.push([d.name, `${d.id}.L`, `${d.id}.N`]);
  }
  for (const [who, a, b] of ends) {
    const l = [a, b].some((k) => behind.f(k) === lOut);
    const n = [a, b].some((k) => behind.f(k) === nOut);
    if (l === n) continue;
    return l
      ? (name) => t(`${name} tripped at once: ${who}’s current goes out through it on L but comes back past it, not through its N. It cannot tell that from current lost to earth`, `${name} vypadl hned: proud ${who} odchází přes něj po L, ale vrací se mimo jeho N. To nerozezná od proudu, který utekl do země`)
      : (name) => t(`${name} tripped at once: ${who}’s current comes back through its N but went out past it, not through its L. It cannot tell that from current lost to earth`, `${name} vypadl hned: proud ${who} se vrací přes jeho N, ale odešel mimo jeho L. To nerozezná od proudu, který utekl do země`);
  }
  return null;
}

/** Dangers nothing switched off: a person on a live part with no RCD in front, a jammed motor no breaker trips. Each told once, while it lasts. */
function alarms(st: CabinetState, r: SimResult): string[] {
  const now: [string, string][] = [];
  for (const l of st.setup.loads) {
    if (l.leak && st.inputs[l.leak] && r.live.has(r.uf.f(l.pins[0]))) {
      now.push([`shock:${l.id}`, t(`Nothing tripped: 230 V drives current through the person at ${l.name} to earth. 30 mA through the chest can stop a heart, and no breaker even notices: only an RCD does`, `Nic nevypadlo: 230 V žene proud přes člověka u ${l.name} do země. 30 mA přes hrudník může zastavit srdce a jistič si toho ani nevšimne: všimne si jen proudový chránič`)]);
    }
    if (l.jam && st.inputs[l.jam] && runs(st, l)) {
      now.push([`hot:${l.id}`, t(`${l.name} is jammed and draws ${nice(loadAmps(st, l))} A, and nothing trips: its winding heats up until the insulation burns`, `${l.name} je zablokovaný a bere ${nice(loadAmps(st, l))} A a nic nevypadne: vinutí se hřeje, dokud izolace neshoří`)]);
    }
  }
  const before = new Set(st.alarms ?? []);
  st.alarms = now.map(([k]) => k);
  return now.filter(([k]) => !before.has(k)).map(([, m]) => m);
}

/* A phase as an arrow: L2 a third of a turn behind L1, L3 two thirds. */
const PHASOR: Record<string, [number, number]> = { L1: [1, 0], L2: [-0.5, -Math.sqrt(3) / 2], L3: [-0.5, Math.sqrt(3) / 2] };
/** Below zero: the second arrow follows the first, and the field turns to the right. */
const turn = (a: [number, number], b: [number, number]): number => a[0] * b[1] - a[1] * b[0];

/** A motor with both ends of each winding brought out: star (the far ends joined), delta (each winding between two phases), or neither. */
function sixLeads(l: LoadDef, at: (k: string) => Src | null, uf: UnionFind): 'on' | 'rev' | 'star' | 'part' | 'off' {
  const p = l.pins.map((k) => at(k)).map((x) => (x && PH.includes(x) ? x : null));
  const near = p.slice(0, 3);
  const far = l.pins.slice(3).map((k) => uf.f(k));
  if (new Set(far).size === 1 && !p[3] && new Set(near.filter(Boolean)).size > 1) return new Set(near).size === 3 && !near.includes(null) ? 'star' : 'part';
  const v = [0, 1, 2].map((i): [number, number] | null => (p[i] && p[i + 3] && p[i] !== p[i + 3] ? [PHASOR[p[i]!][0] - PHASOR[p[i + 3]!][0], PHASOR[p[i]!][1] - PHASOR[p[i + 3]!][1]] : null));
  if (v.every((x) => !x)) return 'off';
  if (v.some((x) => !x)) return 'part';
  const [a, b, c] = v as [number, number][];
  // Three windings a third of a turn apart add up to nothing; anything else is a wrong end somewhere.
  if (Math.hypot(a[0] + b[0] + c[0], a[1] + b[1] + c[1]) > 1e-6 || Math.abs(turn(a, b)) < 1e-6) return 'part';
  return l.dir && turn(a, b) > 0 ? 'rev' : 'on';
}

/**
 * Safety relays: on when both channels are closed and a button at Y1-Y2 has been pressed and let go
 * (a monitored start on the falling edge). A channel that opened alone is a fault: no start until both have opened.
 */
function safetyRelays(st: CabinetState, uf: UnionFind, srcs: Sources, events: string[]): boolean {
  let changed = false;
  for (const d of st.devs) {
    if (d.type !== 'srel') continue;
    const at = (k: string): Src | null => potential(srcs, uf, `${d.id}.${k}`);
    if (!d.st.burnt && ['A1', 'A2', 'Y1', 'Y2', 'S11', 'S12', 'S21', 'S22', 'B2', 'Z1'].some((k) => PH.includes(at(k) as Src))) {
      d.st.burnt = true;
      events.push(t(`${d.name}: 230 V burnt the safety relay out: only 13-14, 23-24 and 33-34 may carry it`, `${d.name}: 230 V spálilo bezpečnostní relé: smí být jen na 13-14, 23-24 a 33-34`));
    }
    const same = (a: string, b: string): boolean => uf.f(`${d.id}.${a}`) === uf.f(`${d.id}.${b}`);
    d.st.lit = !d.st.burnt && at('A1') === 'P24' && at('A2') === 'M0';
    if (!d.st.lit) Object.assign(d.st, { rst: false, o1: false, o2: false, fault: false });
    const [c1, c2, rst] = [same('S11', 'S12'), same('S21', 'S22'), same('Y1', 'Y2')];
    let on = Boolean(d.st.coil) && Boolean(d.st.lit) && c1 && c2;
    if (d.st.lit) {
      if (!c1) d.st.o1 = true;
      if (!c2) d.st.o2 = true;
      const wait = Boolean(d.st.o1) !== Boolean(d.st.o2);
      const was = Boolean(d.st.fault);
      d.st.fault = wait && c1 && c2;
      if (d.st.fault && !was) events.push(t(`${d.name} stays off: only one of its channels opened, so something is wrong with the other. Mend it, then open both`, `${d.name} zůstává vypnuté: rozpojil se jen jeden jeho kanál, takže s tím druhým není něco v pořádku. Oprav ho a pak rozpoj oba`));
      if (!on && d.st.rst && !rst && c1 && c2 && !wait) {
        on = true;
        Object.assign(d.st, { o1: false, o2: false });
      }
      d.st.rst = rst;
    }
    if (on !== Boolean(d.st.coil)) {
      d.st.coil = on;
      changed = true;
    }
  }
  return changed;
}

/** Sensors with electronics: they need their + and −, and then switch their output as what is in front of them says. */
function sensors(st: CabinetState, uf: UnionFind, srcs: Sources): boolean {
  let changed = false;
  for (const l of st.setup.loads) {
    if (l.kind !== 'sensor') continue;
    const [p, m] = l.pins.map((k) => potential(srcs, uf, k));
    const powered = p === 'P24' && m === 'M0' && !(l.cut && st.inputs[l.cut]);
    const there = [l.input, ...(l.sees ?? [])].some((k) => k && st.inputs[k]);
    // A light barrier in L: on while it sees the light back, which is while nothing stands in the beam. In D the other way round.
    const act = l.look === 'photo' && (!l.light || st.inputs[l.light]) ? !there : there;
    const now = powered ? (act ? 'on' : 'part') : p === 'M0' && m === 'P24' ? 'rev' : 'off';
    if (now === st.out[l.id]) continue;
    st.out[l.id] = now;
    changed = true;
  }
  return changed;
}

function settle(st: CabinetState): SimResult & { was: Record<string, string> } {
  const was = { ...st.out };
  const events: string[] = [];
  // A 24 V supply in hiccup mode: it comes back by itself once the short is gone.
  const dcWas = st.dcFault;
  st.dcFault = false;
  // A contactor told to weld does so while it is in; mended, its contacts part again.
  const welds = st.setup.loads.flatMap((l) => l.weld ?? []);
  for (const w of welds) {
    const km = st.devs.find((d) => d.type === 'km' && d.name === w.km);
    if (km) km.st.weld = Boolean(st.inputs[w.key]) && Boolean(km.st.weld || km.st.coil);
  }
  let uf = nets(st);
  let srcs = sources(st, uf);
  for (let iter = 0; iter < 60; iter++) {
    uf = nets(st);
    srcs = sources(st, uf);
    const short = [...srcs.values()].find(isShort);
    if (short) {
      if (!PH.some((p) => short.has(p))) {
        st.dcFault = true;
        if (!dcWas) events.push(t('The 24 V power supply shut off: short circuit on its output', 'Zdroj 24 V se vypnul: zkrat na výstupu'));
        continue;
      }
      // The smallest closed breaker that clears the short trips (and any as big as it that clears
      // it too: two alike in a row both trip); with none, the feed fuse blows.
      const cands = st.devs.filter((b) => isBreaker(b.type) && b.st.on).sort((a, b) => instantOf(a) - instantOf(b));
      const clears = (b: Device): boolean => {
        b.st.on = false;
        const ok = ![...sources(st, nets(st)).values()].some(isShort);
        b.st.on = true;
        return ok;
      };
      const first = cands.find(clears);
      const out = first ? cands.filter((b) => b === first || (instantOf(b) === instantOf(first) && clears(b))) : [];
      for (const b of out) {
        trip(b);
        const icn = PARTS[b.type].icn ?? Infinity;
        const ik = st.setup.ik ?? 0;
        if (icn < ik) {
          // Too much current to break: the arc does not go out, the breaker is wrecked and the fuse in front has to clear it.
          b.st.burnt = true;
          st.fuse = true;
          events.push(t(`${b.name} could not break the short: up to ${ik} kA flows here and it is rated for ${icn} kA. Its arc did not go out, the breaker burst, and the feed fuse had to clear it`, `${b.name} zkrat nevypnul: teče tu až ${ik} kA a on je stavěný na ${icn} kA. Oblouk nezhasl, jistič se roztrhl a musela to vypnout pojistka přívodu`));
        } else events.push(t(`${b.name} tripped: short circuit`, `${b.name} vypadl: zkrat`));
      }
      if (!first) {
        st.fuse = true;
        events.push(t(`The ${st.setup.fuseA} A feed fuse blew: a short circuit before any breaker`, `Pojistka ${st.setup.fuseA} A před rozvaděčem se přepálila: zkrat ještě před jističem`));
      }
      continue;
    }
    // One coil at a time, in the order the parts went on: two coils that lock each other out
    // settle the way a real race does, instead of chattering.
    let changed = false;
    for (const d of st.devs) {
      if (!isCoil(d.type)) continue;
      const x = volts(srcs, uf, `${d.id}.A1`, `${d.id}.A2`);
      const c = coilAt(d, x);
      if (c.burn && !d.st.burnt) {
        d.st.burnt = true;
        events.push(d.type === 'relay24'
          ? t(`${d.name}: a 24 V coil on ${x.v} V burnt out`, `${d.name}: cívka na 24 V dostala ${x.v} V a shořela`)
          : t(`${d.name}: a 230 V coil on 400 V burnt out`, `${d.name}: cívka na 230 V dostala 400 V a shořela`));
      }
      const on = !d.st.burnt && d.bad !== 'coil' && c.on;
      if (on !== Boolean(d.st.coil)) {
        d.st.coil = on;
        if (d.type === 'tmr') d.st.step = on ? 1 : 0;
        if (on && welds.some((w) => w.km === d.name && st.inputs[w.key])) d.st.weld = true;
        changed = true;
        break;
      }
    }
    if (!changed) changed = safetyRelays(st, uf, srcs, events);
    if (!changed) changed = sensors(st, uf, srcs);
    // The timer's pause is over: everything has let go of star, now delta.
    if (!changed) for (const d of st.devs) if (d.type === 'tmr' && d.st.step === 2) { d.st.step = 3; changed = true; }
    // A PLC reads its inputs and sets its outputs: as its program says (po), or with none by its DirectSwitch, DOx follows DIx.
    if (!changed) {
      for (const d of st.devs) {
        if (d.type !== 'patron') continue;
        const at = (term: string): Src | null => potential(srcs, uf, `${d.id}.${term}`);
        const hot = [...PARTS.patron.top, ...PARTS.patron.bot].find((x) => PH.includes(at(x) as Src));
        if (hot && !d.st.burnt) {
          d.st.burnt = true;
          events.push(t(`${d.name}: 230 V on ${termLabel('patron', hot)} burnt the controller out: every terminal here is for 24 V`, `${d.name}: 230 V na ${termLabel('patron', hot)} spálilo automat: všechny svorky tu jsou na 24 V`));
        }
        // Supply the wrong way round: protected, it just stays off.
        d.st.lit = !d.st.burnt && at('P24') === 'P24' && at('GND') === 'M0';
        d.st.din = d.st.lit && at('DIGND') === 'M0' ? [1, 2, 3, 4].reduce((m, i) => (at(`DI${i}`) === 'P24' ? m | (1 << (i - 1)) : m), 0) : 0;
        const want = d.st.lit ? d.st.po ?? d.st.din : 0;
        if (want !== (d.st.dout ?? 0)) {
          d.st.dout = want;
          changed = true;
          break;
        }
      }
    }
    if (!changed) break;
    if (iter === 59) events.push(t('The relays keep chattering', 'Relé pořád cvakají sem a tam'));
  }
  for (const d of st.devs) {
    if (d.type !== 'psu') continue;
    const x = volts(srcs, uf, `${d.id}.L`, `${d.id}.N`);
    if (x.v > 300 && !d.st.burnt) {
      d.st.burnt = true;
      events.push(t(`${d.name}: a 230 V power supply on 400 V burnt out`, `${d.name}: zdroj na 230 V dostal 400 V a shořel`));
    }
    d.st.lit = !d.st.burnt && !d.bad && !st.dcFault && !x.dc && x.v > 150 && x.v < 300;
  }
  for (const d of st.devs) {
    if (d.type !== 'esw') continue;
    const at = (term: string): Src | null => potential(srcs, uf, `${d.id}.${term}`);
    if (!d.st.burnt && PARTS.esw.top.some((x) => PH.includes(at(x) as Src))) {
      d.st.burnt = true;
      events.push(t(`${d.name}: 230 V burnt the switch out, it takes 12 to 54 V DC`, `${d.name}: 230 V switch spálilo, patří mu 12 až 54 V DC`));
    }
    // Either input will do; the wrong way round it is protected and just stays dark.
    d.st.lit = !d.st.burnt && ['V1', 'V2'].some((v) => at(`${v}+`) === 'P24' && at(`${v}-`) === 'M0');
    d.st.din = st.net && st.setup.net ? linkMask(st.net, st.setup.net, d.st.lit) : 0;
  }
  for (const d of st.devs) {
    if (!isLamp(d.type)) continue;
    const x = volts(srcs, uf, `${d.id}.X1`, `${d.id}.X2`);
    if (x.v > 300 && !d.st.burnt) {
      d.st.burnt = true;
      events.push(t(`${d.name}: a 230 V light on 400 V burnt out`, `${d.name}: signálka na 230 V dostala 400 V a shořela`));
    }
    d.st.lit = !d.st.burnt && !d.bad && !x.dc && x.v > 150 && x.v < 300;
  }
  for (const l of st.setup.loads) {
    if (l.kind === 'float' || l.kind === 'contact' || l.kind === 'sensor') continue;
    if (l.io) {
      // A machine: each load runs while its terminal is pulled to 0 V; an analog wire counts once both ends share a 0 V.
      const io = l.io;
      const at = (k: string): Src | null => potential(srcs, uf, k);
      const fed = at(io.plus) === 'P24';
      for (const o of io.out) st.out[outKey(l, o.n)] = fed && at(o.pin) === 'M0' ? 'on' : 'off';
      const a = st.devs.find((d) => d.type === 'patron');
      const ref = fed && Boolean(a?.st.lit) && at(`${a!.id}.AGND`) === 'M0' && Boolean(io.zero) && at(io.zero!) === 'M0';
      const joined = (pin: string, term: string): boolean => ref && uf.f(pin) === uf.f(`${a!.id}.${term}`) && at(pin) === null;
      if (io.ai) st.out[outKey(l, 'ai')] = joined(io.ai.pin, 'AI') ? 'on' : 'off';
      if (io.ao) st.out[outKey(l, 'ao')] = joined(io.ao.pin, 'AO') ? 'on' : 'off';
    } else if (l.kind === 'led24') {
      // A 24 V LED light cares which way round it is: plus on its first pin.
      const [p, m] = l.pins.map((k) => potential(srcs, uf, k));
      st.out[l.id] = p === 'P24' && m === 'M0' ? 'on' : p === 'M0' && m === 'P24' ? 'rev' : 'off';
    } else if (l.kind === 'motor6') {
      st.out[l.id] = sixLeads(l, (k) => potential(srcs, uf, k), uf);
    } else if (threePhase(l)) {
      const phases = new Set(l.pins.map((k) => potential(srcs, uf, k)).filter((p): p is Src => p !== null && PH.includes(p)));
      st.out[l.id] = phases.size === 3 ? (l.dir && turn(PHASOR[potential(srcs, uf, l.pins[0])!], PHASOR[potential(srcs, uf, l.pins[1])!]) > 0 ? 'rev' : 'on') : phases.size === 2 ? 'part' : 'off';
    } else {
      const x = volts(srcs, uf, l.pins[0], l.pins[1]);
      st.out[l.id] = !x.dc && x.v > 150 && x.v < 300 ? 'on' : 'off';
    }
    if (st.dead?.includes(l.id)) st.out[l.id] = 'off';
  }
  const live = new Set([...srcs.entries()].filter(([, s]) => PH.some((p) => s.has(p)) || s.has('P24')).map(([r]) => r));
  return { events, uf, live, was };
}

/* ------------------------------------------------------------------ wire checks */

export type WireKind = 'PE' | 'N' | 'dc' | 'analog' | 'feed' | 'power' | 'control' | 'open';

export interface WireCheck {
  kind: WireKind;
  /** What protects it, e.g. "Q1 C16". */
  prot: string | null;
  color: WireColor | null;
  /** Other colours that pass too (24 V DC: red for plus, black for minus). */
  also: WireColor[];
  /** 24 V DC: which side of the supply it belongs to. */
  pole: '+' | '-' | null;
  /** Least cross-section, mm². */
  need: number;
  ok: boolean;
  problems: string[];
  /** Shares a clamp with another wire: a twin ferrule. */
  twin: boolean;
}

/** The colours a wire may have, e.g. "red or dark blue". */
export const colorNames = (c: WireCheck): string => [...c.also, ...(c.color ? [c.color] : [])].map((x) => COLOR[x].name.toLowerCase()).join(t(' or ', ' nebo '));

export function kindName(k: WireKind, pole: WireCheck['pole'] = null): string {
  if (k === 'dc' && pole) return pole === '+' ? t('plus of the 24 V DC (+24 V)', 'plus 24 V DC (+24 V)') : t('minus of the 24 V DC (0 V)', 'minus 24 V DC (0 V)');
  switch (k) {
    case 'PE': return t('protective earth', 'ochranný vodič');
    case 'N': return t('neutral', 'střední vodič');
    case 'dc': return t('DC control circuit (24 V)', 'ovládací obvod DC (24 V)');
    case 'analog': return t('analog signal, 0–10 V DC', 'analogový signál 0–10 V DC');
    case 'feed': return t('power, before any breaker', 'silový, ještě před jističem');
    case 'power': return t('power circuit', 'silový obvod');
    case 'control': return t('AC control circuit', 'ovládací obvod AC');
    case 'open': return t('not connected yet', 'zatím nepřipojený');
  }
}

/** A terminal of a power circuit: a power breaker, a contactor's main contact, a load's output terminal,
 * a power supply's 230 V input (IEC 60204-1 counts what feeds the control supply as a power circuit). */
function powerTerm(d: Device | undefined, term: string): boolean {
  if (!d) return false;
  if (d.type === 'mcb3' || d.type === 'mcb3n' || d.type === 'mcb1c' || d.type === 'mcb1d' || d.type === 'mpcb') return true;
  if (d.type === 'rcd') return term === '1' || term === '2';
  if (d.type === 'km' || d.type === 'olr') return ['1', '2', '3', '4', '5', '6'].includes(term);
  if (d.type === 'psu') return term === 'L';
  return Boolean(d.fixed && d.power);
}

/** What every wire is, what protects it, and whether its colour and size are right. */
export function wireChecks(st: CabinetState): Record<string, WireCheck> {
  const uf = nets(st, 'prot');
  const srcs = sources(st, uf, true);
  const byId = new Map(st.devs.map((d) => [d.id, d]));
  // What each breaker protects: its side away from the feed, whichever terminal that is.
  const outs = new Map<string, Device[]>();
  for (const p of poleSides(st, uf)) {
    const r = uf.f(p.down);
    outs.set(r, [...(outs.get(r) ?? []), p.b]);
  }
  /** A load's N terminal (an output strip's): the size its phase needs, from the breaker that feeds that strip. */
  const loadN = (d: Device | undefined, term: string): number => {
    if (!d?.fixed || d.type !== 'termN' || d.ext !== 'bot' || term !== 't') return 0;
    const strip = st.setup.strips.find((x) => x.terms.some((y) => y.id === d.id));
    let need = 0;
    for (const tm of strip?.terms ?? []) {
      if (!tm.power) continue;
      const bs = outs.get(uf.f(`${tm.id}.t`)) ?? [];
      for (const b of bs) need = Math.max(need, sizeFor(PARTS[b.type].rating ?? 0));
    }
    return need;
  };
  const perTerm: Record<string, number> = {};
  for (const k of [...st.cores.map((c) => c.term), ...st.wires.flatMap((w) => [w.a, w.b])]) perTerm[k] = (perTerm[k] ?? 0) + 1;
  /** Nets that feed a power supply: a wire from a breaker through a terminal block to it may be the shared trunk of power and control. */
  const psuNets = new Set(st.devs.filter((d) => d.type === 'psu').map((d) => uf.f(`${d.id}.L`)));
  /** Nets of the 0–10 V signals: from a PLC's analog terminal or a machine's. */
  const analog = new Set([...st.devs.filter((d) => d.type === 'patron').flatMap((d) => [`${d.id}.AI`, `${d.id}.AO`]), ...st.setup.loads.flatMap((l) => [l.io?.ai?.pin, l.io?.ao?.pin])].filter((k): k is string => Boolean(k)).map((k) => uf.f(k)));
  /** Nets of a safety relay's own loops: 24 V it sends out and wants back, neither plus nor minus of the supply. */
  const loops = new Set(st.devs.filter((d) => d.type === 'srel').flatMap((d) => ['Y1', 'Y2', 'S11', 'S12', 'S21', 'S22', 'Z1'].map((k) => uf.f(`${d.id}.${k}`))));
  const passes = (d: Device | undefined): boolean => Boolean(d && (isBreaker(d.type) || isTerminal(d.type)));
  const res: Record<string, WireCheck> = {};
  const peWires: string[] = [];
  let powerNeed = 1;
  for (const w of st.wires) {
    const r = uf.f(w.a);
    const s = srcs.get(r) ?? new Set<Src>();
    const bs = outs.get(r) ?? [];
    const ends = [w.a, w.b].map((k) => {
      const [id, term] = splitKey(k);
      return { d: byId.get(id), term };
    });
    let kind: WireKind = 'open';
    let prot: string | null = null;
    let color: WireColor | null = null;
    let also: WireColor[] = [];
    let pole: WireCheck['pole'] = null;
    let need = 0;
    if (s.has('PE')) {
      kind = 'PE';
      color = 'gy';
      peWires.push(w.id);
    } else if (s.has('N')) {
      kind = 'N';
      color = 'lblue';
      // The N to a load carries what its phase carries: as thick as the power wires to that load.
      need = Math.max(0.75, ...ends.map((e) => loadN(e.d, e.term)));
    } else if (s.has('P24') || s.has('M0')) {
      kind = 'dc';
      // Dark blue goes for both; red for plus and black for minus are just as common in workshops.
      color = 'dblue';
      also = [...(s.has('P24') ? ['red' as const] : []), ...(s.has('M0') ? ['black' as const] : [])];
      pole = s.has('P24') && s.has('M0') ? null : s.has('P24') ? '+' : '-';
      need = 0.5;
    } else if (PH.some((p) => s.has(p))) {
      kind = 'feed';
      prot = t(`feed fuse ${st.setup.fuseA} A gG`, `pojistka ${st.setup.fuseA} A gG před rozvaděčem`);
      color = 'black';
      need = sizeFor(st.setup.fuseA);
    } else if (bs.length) {
      const b = bs.reduce((a, c) => ((PARTS[c.type].rating ?? 0) < (PARTS[a.type].rating ?? 0) ? c : a));
      const p = PARTS[b.type];
      kind = ends.some((e) => powerTerm(e.d, e.term)) ? 'power' : 'control';
      // A motor breaker can be turned up to the top of its range: the wire must take that.
      prot = p.adjust ? `${b.name} ${p.pn} ≤ ${p.rating} A` : `${b.name} ${p.curve}${p.rating}`;
      color = kind === 'control' ? 'red' : 'black';
      if (kind === 'control' && psuNets.has(r) && ends.every((e) => passes(e.d))) also = ['black'];
      need = Math.max(sizeFor(p.rating ?? 0), kind === 'control' ? 0.75 : 0);
      if (kind === 'power') powerNeed = Math.max(powerNeed, need);
    } else if (loops.has(r)) {
      kind = 'dc';
      color = 'dblue';
      also = ['red', 'black'];
      need = 0.5;
    } else if (analog.has(r)) {
      // A signal of the 24 V side: blue like the rest of it; red passes as for any other plus.
      kind = 'analog';
      color = 'dblue';
      also = ['red'];
      need = 0.5;
    }
    res[w.id] = { kind, prot, color, also, pole, need, ok: true, problems: [], twin: [w.a, w.b].some((k) => perTerm[k] > 1) };
    for (const e of ends) {
      if (!e.d) continue;
      const [lo, hi] = clampRange(e.d.type, e.term);
      if (w.cs < lo || w.cs > hi) res[w.id].problems.push(t(`${devName(e.d)} ${e.term} clamps ${lo}–${hi} mm² only`, `${devName(e.d)} ${e.term} svírá jen ${lo}–${hi} mm²`));
      if (perTerm[`${e.d.id}.${e.term}`] > clampMax(e.d.type)) res[w.id].problems.push(t(`shares a clamp of ${devName(e.d)}: a terminal block takes one wire per clamp`, `sdílí vývod ${devName(e.d)}: do každého vývodu svorky patří jeden vodič`));
    }
  }
  // PE as thick as the power wires it guards (at least 1 mm²).
  for (const id of peWires) res[id].need = powerNeed;
  for (const w of st.wires) {
    const c = res[w.id];
    const pre: string[] = [];
    if (c.kind === 'open') pre.push(t('not connected to the feed, a signal or a breaker yet', 'zatím nevede k přívodu, signálu ani jističi'));
    else {
      if (c.color && w.color !== c.color && !c.also.includes(w.color)) pre.push(t(`should be ${colorNames(c)}: ${kindName(c.kind, c.pole)}`, `má být ${colorNames(c)}: ${kindName(c.kind, c.pole)}`));
      if (w.cs < c.need) {
        pre.push(c.prot
          ? t(`${w.cs} mm² is too thin: ${c.prot} lets through more than its ${size(w.cs).amp} A; needs ${c.need} mm²`, `${w.cs} mm² je moc tenký: ${c.prot} pustí víc než jeho ${size(w.cs).amp} A; potřeba ${c.need} mm²`)
          : t(`${w.cs} mm² is too thin: needs ${c.need} mm²`, `${w.cs} mm² je moc tenký: potřeba ${c.need} mm²`));
      }
    }
    c.problems = [...pre, ...c.problems];
    c.ok = c.problems.length === 0;
  }
  return res;
}

/* ------------------------------------------------------------------ trying things out */

/** One thing done to a copy of the cabinet: press a button, lift the float, cut the power. */
export type Step = (st: CabinetState) => void;

/** Runs steps on a copy of the cabinet with the feed on and every breaker on; notes any fault. */
export function tryOut(base: CabinetState, steps: Step[]): { st: CabinetState; bad: boolean } {
  const st = structuredClone(base);
  st.feed = true;
  st.fuse = false;
  st.dcFault = false;
  // A sensor's switch is a setting of the player's, not something that happens: it stays.
  st.inputs = Object.fromEntries(st.setup.loads.flatMap((l) => (l.light && st.inputs[l.light] ? [[l.light, true]] : [])));
  st.out = Object.fromEntries(Object.keys(st.out).map((k) => [k, 'off' as const]));
  st.alarms = [];
  for (const d of st.devs) d.st = hasLever(d.type) ? { on: true } : {};
  let bad = Boolean(simulate(st).events.length);
  for (const step of steps) {
    step(st);
    if (simulate(st).events.length) bad = true;
  }
  return { st, bad: bad || st.fuse };
}

export const each = (f: (d: Device) => void): Step => (st) => st.devs.forEach(f);
/** One push-button, by its device id. */
export const pressId = (id: string, on: boolean): Step => each((d) => void (d.id === id && (d.st.pressed = on)));
export const press = (type: 'start' | 'stop', on: boolean): Step => each((d) => void (d.type === type && (d.st.pressed = on)));
export const selector = (name: string, on: boolean): Step => each((d) => void (d.type === 'sel' && d.name === name && (d.st.on = on)));
export const allSelectors = (on: boolean): Step => each((d) => void (d.type === 'sel' && (d.st.on = on)));
export const input = (id: string, on: boolean): Step => (st) => void (st.inputs[id] = on);
/** What the PLC's program does: these outputs on (bit 0 = DO1). */
export const program = (mask: number): Step => each((d) => void (d.type === 'patron' && (d.st.po = mask)));
/** The star-delta timers' time is up. */
export const elapse: Step = each((d) => void (d.type === 'tmr' && d.st.step === 1 && (d.st.step = 2)));
/** Reset the overload relays by hand. */
export const resetOverload: Step = each((d) => void (d.type === 'olr' && (d.st.tripped = false)));
export const feed = (on: boolean): Step => (st) => void (st.feed = on);
export const breakers = (type: Device['type'], on: boolean): Step => each((d) => void (d.type === type && (d.st.on = on)));
/** Rails that carry PE: a PE terminal block on it (or, in a metal cabinet, on any rail) brings it. */
export function earthedRails(st: CabinetState): boolean[] {
  const uf = nets(st, 'prot');
  const pe = new Set(st.devs.filter((d) => d.src === 'PE').map((d) => uf.f(`${d.id}.t`)));
  return Array.from({ length: st.setup.rails ?? 3 }, (_, r) => pe.has(uf.f(railNode(st, r))));
}
export const tripped = (st: CabinetState, type: Device['type']): boolean => st.devs.some((d) => d.type === type && d.st.tripped);
export const has = (st: CabinetState, type: Device['type']): boolean => st.devs.some((d) => d.type === type);
export const lit = (st: CabinetState, type: 'lamp' | 'lampRed'): boolean => st.devs.some((d) => d.type === type && d.st.lit);
export const burnt = (st: CabinetState): boolean => st.devs.some((d) => d.st.burnt);
