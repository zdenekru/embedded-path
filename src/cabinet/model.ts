/**
 * The cabinet's state: parts clipped on DIN rails, the wires between their terminals, and the
 * cables that come in (feed, signals) and go out (to the loads) through cable glands. What is fixed
 * (terminal strips, cables, the loads outside) comes from the challenge's setup.
 */

import { t } from '../i18n';
import { freshNet, type NetSetup, type NetState } from '../net/net';
import { JUMPER_POLES, PARTS, clampMax, hasLever, isJumper, isTerminal, type PartType, type WireColor } from './parts';

/** What a feed or signal terminal brings: phases, N, PE, or a 24 V DC signal and its 0 V. */
export type Src = 'L1' | 'L2' | 'L3' | 'N' | 'PE' | 'P24' | 'M0';

export interface DevState {
  /** Breakers and selector switches. */
  on?: boolean;
  tripped?: boolean;
  /** Push-buttons, while held. */
  pressed?: boolean;
  /** Contactor and relay coils. */
  coil?: boolean;
  burnt?: boolean;
  /** Pilot lights; a power supply's DC OK light; a PLC that has its 24 V. */
  lit?: boolean;
  /** A PLC's inputs and outputs that are on: bit 0 = DI1 / DO1. */
  din?: number;
  dout?: number;
  /** What a PLC's program wants its outputs to do (same bits). Left out: no program, DirectSwitch copies the inputs. */
  po?: number;
  /** A PLC in STOP. */
  stop?: boolean;
  /** A contactor whose main contacts have welded together. */
  weld?: boolean;
  /** A star-delta timer: 0 at rest, 1 star, 2 its time is up (neither), 3 delta. */
  step?: number;
  /** A safety relay: its start button is held; which channels have opened since it let go; the two disagree. */
  rst?: boolean;
  o1?: boolean;
  o2?: boolean;
  fault?: boolean;
}

export interface Device {
  id: string;
  type: PartType;
  /** X1, Q1, KM1… (terminal blocks: the strip's name, with label as the terminal). */
  name: string;
  label?: string;
  rail: number;
  /** Left edge along the rail, mm. */
  x: number;
  locked: boolean;
  /** Input and output terminals: on the rail from the start, never moved. */
  fixed?: boolean;
  /** Feed and signal terminals: the potential they bring. */
  src?: Src;
  /** A signal terminal brings its potential only while this input is on (a float switch…). */
  gate?: string;
  /** Output terminal of a power circuit (to a motor, a heater): its wires are black. */
  power?: boolean;
  /** The side wired from outside (feed from above, loads below). */
  ext?: 'top' | 'bot';
  /** A comb bridge: how many terminal blocks it joins. */
  poles?: number;
  /** A motor breaker or an overload relay: where its thermal trip is set, A. */
  set?: number;
  /** What inside it has failed, though nothing shows: a contact that conducts no more ("3-4"), its 'coil', or 'all' of a power supply or a light. */
  bad?: string;
  st: DevState;
}

/** Where a wire runs in the schematic, when the player has dragged it: a bend at this y or x. */
export interface WireBend {
  by?: number;
  bx?: number;
}

export interface Wire {
  id: string;
  /** The number on its heat-shrink markers. */
  num: number;
  /** Terminal keys: `${deviceId}.${terminal}`. */
  a: string;
  b: string;
  color: WireColor;
  /** Cross-section, mm². */
  cs: number;
  sch?: WireBend;
  /** Broken inside or loose in its clamp: it looks whole and conducts nothing. */
  bad?: boolean;
}

/** A core of a cable from outside, landing on a fixed terminal. */
export interface Core {
  num: number;
  term: string;
  color: WireColor;
  cs: number;
  /** The strip it lands on. */
  strip: string;
}

/* ------------------------------------------------------------------ setup */

export interface StripTermDef {
  /** Device id, e.g. X1L1. */
  id: string;
  label: string;
  type: 'term' | 'termN' | 'termPE' | 'term4' | 'termN4';
  src?: Src;
  gate?: string;
  power?: boolean;
  /** The core of the outside cable on it. */
  core: { color: WireColor; cs: number };
}

export interface StripDef {
  name: string;
  rail: number;
  /** Left edge, mm. */
  x: number;
  ext: 'top' | 'bot';
  /** The cable from outside: type (5G4), gland (M25) and the cable diameters the gland takes. */
  cable: { type: string; gland: string; dia: string };
  terms: StripTermDef[];
}

export type LoadKind = 'heater3' | 'heater1' | 'pump1' | 'motor3' | 'motor6' | 'xfmr' | 'coil' | 'led24' | 'float' | 'contact' | 'sensor' | 'plant';

/** A machine for the PLC (kind 'plant'): what hangs on each terminal of its strip. Terminal keys on the strip's outer side. */
export interface PlantPins {
  /** +24 V out to its contacts and loads, and 0 V for its analog parts. */
  plus: string;
  zero?: string;
  /** A contact each, between plus and the terminal; closed while `inputs['di1']`… is on. */
  di: { n: number; sym: string; pin: string }[];
  /** A 24 V load each, between plus and the terminal: runs while the terminal is pulled to 0 V. */
  out: { n: number; sym: string; pin: string }[];
  /** 0–10 V from it (to AI) and to it (from AO). */
  ai?: { sym: string; pin: string };
  ao?: { sym: string; pin: string };
}

/** A switch outside (kind 'contact'): one or two contacts worked together; `n` is what they are printed as. */
export interface OutsideContact {
  a: string;
  b: string;
  nc?: boolean;
  n: [string, string];
}
/** A button under a load: an input it turns on and off, and what it says then. */
export interface TryDef {
  key: string;
  off: string;
  on: string;
  title: string;
}

/** Whether contact i of a switch outside is closed now: at rest or worked, its cable broken, its first contact stuck. */
export function contactShut(st: CabinetState, l: LoadDef, i: number): boolean {
  const on = (k?: string): boolean => Boolean(k && st.inputs[k]);
  if (i === 0 && on(l.stuck)) return true;
  // Two channels run in cables of their own; the two contacts of a push-button share one.
  if ((i === 0 || l.look === 'button') && on(l.cut)) return false;
  return on(l.input) !== Boolean(l.contacts?.[i].nc);
}

/** Something outside the cabinet, on a strip's outer side. */
export interface LoadDef {
  id: string;
  /** E1, M1, B1… */
  name: string;
  /** What it is (translated). */
  desc: string;
  kind: LoadKind;
  /** Terminal keys it hangs on (outer side of a strip): heater U V W, pump / coil L N, 24 V light + −, a six-lead motor U1 V1 W1 U2 V2 W2. */
  pins: string[];
  /** A machine for the PLC: its terminals. */
  io?: PlantPins;
  /** A float switch, a contact or a sensor: the input that works it (a tap on it). */
  input?: string;
  /** A contact outside: what it looks like and its contacts. */
  look?: 'button' | 'limit' | 'door' | 'estop' | 'ind' | 'cap' | 'photo';
  contacts?: OutsideContact[];
  /** A sensor with electronics (pins: + brown, − blue, output black): it switches its output to − instead of to +. */
  npn?: boolean;
  /** What a sensor reacts to besides its own input (the same part in front of two sensors). */
  sees?: string[];
  /** A light barrier comes with its L/D switch at D (output on while the beam is broken): the input that turns it to L. A setting, so a goal's scene keeps it. */
  light?: string;
  /** Faults of a contact or sensor: its cable broken (of two separate channels only the first); its first contact stuck closed. */
  cut?: string;
  stuck?: string;
  /** While such an input is on, the contactor of this name welds as soon as it pulls in. */
  weld?: { key: string; km: string }[];
  /** A motor that must turn the right way: 'rev' in `out` tells when it does not. */
  dir?: boolean;
  /** More buttons under it. */
  tries?: TryDef[];
  /** Its running current, A (per phase for a three-phase load; LOAD_A when left out). */
  amps?: number;
  /** How many times its running current it draws for a moment when switched on (motors 7, LOAD_INRUSH when left out). */
  inrush?: number;
  /** Inputs the player can set off at this load (a button under it): a short in its cable, */
  fault?: string;
  /** a person touching a live part (current to earth, past N), */
  leak?: string;
  /** a jammed shaft (a motor draws more than its rated current). */
  jam?: string;
}

/** A fault to find in a cabinet that used to work: one wire, one part (what in it, see Device.bad) or one load outside. */
export interface Call {
  /** What the people at the machine say. */
  say: string;
  wire?: [string, string];
  part?: [id: string, what: string];
  load?: string;
  /** What must work again: loads and lights by their names. */
  works: string[];
}
/** How the player stands with the faults: `order` of the calls drawn, `at` the one at hand, `done` how many work again. */
export interface Mend {
  order: number[];
  at: number;
  done: number;
  /** Healthy things replaced. */
  waste: number;
  /** Readings taken. */
  tests: number;
}
/** A reading of the multimeter, for the goals: what each probe touched (a potential, or none) and the feed's state. */
export interface Reading {
  m: 'vac' | 'vdc' | 'ohm' | 'beep';
  a: string;
  b: string;
  pa: Src | null;
  pb: Src | null;
  /** V or Ω; null: open line, or not measured because it was live. */
  v: number | null;
  feed: boolean;
}

export interface CabinetSetup {
  /** Somebody else's cabinet with a fault in it: `count` of these calls, drawn by lot, one after another. Nothing is built, only mended. */
  mend?: { calls: Call[]; count: number };
  /** DIN rails in the cabinet (3 when left out). */
  rails?: number;
  /** The fuse in front of the feed, A gG. */
  fuseA: number;
  /**
   * Metal (when left out): the rails sit on a steel mounting plate bonded to the enclosure, so every rail is one PE.
   * Plastic: each rail on its own. Either way a PE terminal block clamps onto its rail.
   */
  enclosure?: 'metal' | 'plastic';
  /** The prospective short-circuit current at the feed, kA: a breaker must be able to break it. */
  ik?: number;
  /** "3/N/PE ~ 400/230 V 50 Hz" or "1/N/PE ~ 230 V 50 Hz". */
  feedText: string;
  strips: StripDef[];
  loads: LoadDef[];
  /** A network: the devices outside with an Ethernet socket, and a laptop. */
  net?: NetSetup;
  /** Parts and wires that are in the cabinet from the start (the player can take them off like any other). */
  pre?: { parts: { id: string; type: PartType; rail: number; x: number; set?: number }[]; wires: { a: string; b: string; color: WireColor; cs: number }[] };
}

/** The input a machine's contact drives, and where the simulation keeps what its load, or its analog wire, does. */
export const contactKey = (n: number): string => `di${n}`;
export const outKey = (l: LoadDef, what: number | 'ai' | 'ao'): string => `${l.id}:${what}`;
/** The `out` entries of a load: one, or for a machine one per terminal it is worked by. */
const outKeys = (l: LoadDef): string[] => (l.kind === 'float' || l.kind === 'contact' ? [] : l.io ? [...l.io.out.map((o) => outKey(l, o.n)), ...(l.io.ai ? [outKey(l, 'ai')] : []), ...(l.io.ao ? [outKey(l, 'ao')] : [])] : [l.id]);

export interface CabinetState {
  setup: CabinetSetup;
  devs: Device[];
  wires: Wire[];
  cores: Core[];
  /** Marker number for the next wire. */
  next: number;
  /** The building's isolator in front of the cabinet. */
  feed: boolean;
  /** The upstream fuse blew. */
  fuse: boolean;
  /** The 24 V supply shut off (a short on its output; it comes back once the short is gone). */
  dcFault: boolean;
  /** Inputs from outside (float switch up). */
  inputs: Record<string, boolean>;
  /** What each load outside does. A sensor: its output on, only its supply there (part), the supply swapped (rev). A six-lead motor in star: star. */
  out: Record<string, 'on' | 'part' | 'rev' | 'star' | 'off'>;
  seq: number;
  /** Schematic symbols the player moved, by piece key. */
  schPos: Record<string, { x: number; y: number }>;
  /** Schematic symbols the player turned, by piece key: quarter turns clockwise. */
  schRot?: Record<string, number>;
  /** The network's cables and addresses, and what the player has read. */
  net?: NetState;
  /** The language chosen for the PLC, in a level that leaves it to the player. */
  lang?: string;
  /** Loads outside that have failed inside. */
  dead?: string[];
  mend?: Mend;
  /** What the multimeter has shown. */
  seen?: Reading[];
  /** Dangers going on now (a shock, a motor cooking), so each is told once. */
  alarms?: string[];
}

/** The conductor a PE terminal block on this rail touches: the rail itself, or in a metal cabinet the whole plate. */
export const railNode = (st: CabinetState, rail: number): string => (st.setup.enclosure === 'plastic' ? `rail:${rail}` : 'rail:plate');

/** Usable rail length, mm, and how many rails. */
export const RAIL_MM = 218;
export const RAIL_COUNT = 3;
/** Width of a terminal block, mm. */
export const TERM_W = PARTS.term.w;

export const splitKey = (key: string): [string, string] => {
  const i = key.indexOf('.');
  return [key.slice(0, i), key.slice(i + 1)];
};

export function devName(d: Device): string {
  if (isJumper(d.type)) return t(`Bridge ${d.name}`, `Můstek ${d.name}`);
  return isTerminal(d.type) ? `${d.name}:${d.label}` : d.name;
}

/** How much rail a part takes, mm (a comb bridge: the terminal blocks under it). */
export function devW(d: { type: PartType; poles?: number }): number {
  return isJumper(d.type) ? PARTS.jumper.w * (d.poles ?? JUMPER_POLES[0]) : PARTS[d.type].w;
}

const EPS = 1e-6;

/** The terminal blocks a comb bridge sits in, left to right. */
export function bridged(st: CabinetState, j: Device): Device[] {
  const end = j.x + devW(j);
  return st.devs.filter((d) => isTerminal(d.type) && d.rail === j.rail && d.x >= j.x - EPS && d.x + TERM_W <= end + EPS).sort((a, b) => a.x - b.x);
}

/** The comb bridge in a terminal block, if one is. */
export function bridgeOver(st: CabinetState, d: Device): Device | null {
  if (!isTerminal(d.type)) return null;
  return st.devs.find((j) => isJumper(j.type) && bridged(st, j).includes(d)) ?? null;
}

/**
 * Where an n-pole comb bridge can go on a rail: over n terminal blocks side by side, none of them
 * bridged already. The spot nearest to `want` (its left edge, mm), or null.
 */
export function jumperSpot(st: CabinetState, rail: number, poles: number, want: number, ignoreId?: string): number | null {
  const terms = st.devs.filter((d) => isTerminal(d.type) && d.rail === rail).sort((a, b) => a.x - b.x);
  const taken = new Set(st.devs.filter((j) => isJumper(j.type) && j.id !== ignoreId && j.rail === rail).flatMap((j) => bridged(st, j)));
  let best: number | null = null;
  for (let i = 0; i + poles <= terms.length; i++) {
    const run = terms.slice(i, i + poles);
    if (run.some((d, k) => taken.has(d) || (k > 0 && Math.abs(d.x - run[k - 1].x - TERM_W) > 1e-3))) continue;
    if (best === null || Math.abs(run[0].x - want) < Math.abs(best - want)) best = run[0].x;
  }
  return best;
}

/** A cabinet as a challenge starts: its terminal strips on the rails, the cables on them, numbered first. */
export function freshCabinet(setup: CabinetSetup): CabinetState {
  const devs: Device[] = [];
  const cores: Core[] = [];
  let num = 0;
  for (const strip of setup.strips) {
    strip.terms.forEach((tm, i) => {
      devs.push({
        id: tm.id, type: tm.type, name: strip.name, label: tm.label, rail: strip.rail, x: strip.x + i * TERM_W, locked: true, fixed: true, ext: strip.ext,
        ...(tm.src ? { src: tm.src } : {}), ...(tm.gate ? { gate: tm.gate } : {}), ...(tm.power ? { power: true } : {}), st: {},
      });
      cores.push({ num: ++num, term: `${tm.id}.${strip.ext === 'top' ? 't' : 'b'}`, color: tm.core.color, cs: tm.core.cs, strip: strip.name });
    });
  }
  const st: CabinetState = {
    setup: structuredClone(setup), devs, wires: [], cores, next: num + 1, feed: false, fuse: false, dcFault: false,
    inputs: {}, out: Object.fromEntries(setup.loads.flatMap(outKeys).map((k) => [k, 'off'])), seq: 0, schPos: {}, schRot: {},
    ...(setup.net ? { net: freshNet(setup.net) } : {}),
  };
  for (const p of setup.pre?.parts ?? []) devs.push({ ...p, ...nextName(st, p.type), ...(PARTS[p.type].adjust ? { set: p.set ?? PARTS[p.type].adjust![1] } : {}), locked: true, st: hasLever(p.type) ? { on: true } : {} });
  for (const w of setup.pre?.wires ?? []) addWire(st, w.a, w.b, w.color, w.cs);
  if (setup.mend) {
    const { calls, count } = setup.mend;
    const lot = calls.map((_, i) => i);
    for (let i = lot.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lot[i], lot[j]] = [lot[j], lot[i]];
    }
    st.mend = { order: lot.slice(0, count), at: 0, done: 0, waste: 0, tests: 0 };
    breakIt(st);
  }
  return st;
}

/** The fault at hand happens. */
export function breakIt(st: CabinetState): void {
  const c = callNow(st);
  if (!c) return;
  if (c.wire) for (const w of st.wires) if ((w.a === c.wire[0] && w.b === c.wire[1])) w.bad = true;
  if (c.part) for (const d of st.devs) if (d.id === c.part[0]) d.bad = c.part[1];
  if (c.load) st.dead = [c.load];
}
export const callNow = (st: CabinetState): Call | null => (st.mend && st.setup.mend?.calls[st.mend.order[st.mend.at]]) ?? null;

/** The next free name for a new part: Q1, Q2… (terminal blocks: X9:1, X9:2…). */
export function nextName(st: CabinetState, type: PartType): { name: string; label?: string } {
  const p = PARTS[type].prefix;
  if (isJumper(type)) {
    const used = st.devs.filter((d) => isJumper(d.type)).map((d) => Number(d.name));
    let n = 1;
    while (used.includes(n)) n++;
    return { name: String(n) };
  }
  if (p === 'X') {
    const used = st.devs.filter((d) => d.name === 'X9').map((d) => Number(d.label));
    let n = 1;
    while (used.includes(n)) n++;
    return { name: 'X9', label: String(n) };
  }
  const used = st.devs.filter((d) => PARTS[d.type].prefix === p && !isTerminal(d.type) && !isJumper(d.type)).map((d) => Number(d.name.slice(p.length)));
  let n = 1;
  while (used.includes(n)) n++;
  return { name: p + n };
}

/** The free spot on a rail nearest to `want` (mm), or null when the part does not fit. Comb bridges take no rail of their own. */
export function freeSpot(st: CabinetState, rail: number, wmm: number, want: number, ignoreId?: string): number | null {
  const others = st.devs.filter((o) => o.rail === rail && o.id !== ignoreId && !isJumper(o.type)).map((o) => [o.x, o.x + PARTS[o.type].w] as const);
  const eps = 1e-6;
  const ok = (x: number): boolean => x >= -eps && x + wmm <= RAIL_MM + eps && others.every(([a, b]) => x + wmm <= a + eps || x >= b - eps);
  const cands = [Math.round(want), ...others.flatMap(([a, b]) => [a - wmm, b])];
  let best: number | null = null;
  for (const c of cands) if (ok(c) && (best === null || Math.abs(c - want) < Math.abs(best - want))) best = c;
  return best;
}

/**
 * Make sure no two parts share rail space, whatever a saved cabinet or a project file says (a part
 * may have grown wider since it was saved). Fixed terminals stay; every other part keeps its spot
 * if it fits, else slides to the nearest free gap on its rail, else comes off with its wires.
 * Parts on a rail that no longer exists come off too. Returns the names of what moved and what came off.
 */
export function settleParts(st: CabinetState, rails: number): { moved: string[]; removed: string[] } {
  const moved: string[] = [];
  const removed: string[] = [];
  const loose = st.devs.filter((d) => !d.fixed && !isJumper(d.type)).sort((a, b) => a.rail - b.rail || a.x - b.x);
  const placed: CabinetState = { ...st, devs: st.devs.filter((d) => d.fixed) };
  for (const d of loose) {
    const w = PARTS[d.type].w;
    const onRail = d.rail >= 0 && d.rail < rails && Number.isInteger(d.rail);
    const fits = onRail && d.x >= -1e-6 && d.x + w <= RAIL_MM + 1e-6 && placed.devs.every((o) => o.rail !== d.rail || d.x + w <= o.x + 1e-6 || d.x >= o.x + PARTS[o.type].w - 1e-6);
    const x = fits ? d.x : onRail ? freeSpot(placed, d.rail, w, d.x) : null;
    if (x === null) {
      removed.push(devName(d));
      continue;
    }
    if (Math.abs(x - d.x) > 1e-6) moved.push(devName(d));
    d.x = x;
    placed.devs.push(d);
  }
  // Comb bridges last: each over a run of terminal blocks of its own, else nearest such run, else off.
  for (const j of st.devs.filter((d) => isJumper(d.type)).sort((a, b) => a.rail - b.rail || a.x - b.x)) {
    const poles = Math.round(j.poles ?? 0);
    const onRail = j.rail >= 0 && j.rail < rails && Number.isInteger(j.rail);
    const ok = poles >= JUMPER_POLES[0] && poles <= JUMPER_POLES[1] && onRail;
    const x = ok ? jumperSpot(placed, j.rail, poles, j.x, j.id) : null;
    if (x === null) {
      removed.push(devName(j));
      continue;
    }
    if (Math.abs(x - j.x) > 1e-6) moved.push(devName(j));
    j.x = x;
    j.poles = poles;
    j.locked = true;
    placed.devs.push(j);
  }
  for (const d of st.devs.filter((x) => !x.fixed && !placed.devs.includes(x))) removeDevice(st, d);
  return { moved, removed };
}

export function addDevice(st: CabinetState, type: PartType, rail: number, x: number): Device {
  const d: Device = { id: `d${++st.seq}`, type, ...nextName(st, type), rail, x, locked: false, st: {} };
  // A comb bridge is pushed into its terminal blocks: it holds there by itself.
  if (isJumper(type)) Object.assign(d, { poles: JUMPER_POLES[0], locked: true });
  // A motor breaker or an overload relay comes from the box set to the top of its range.
  const adj = PARTS[type].adjust;
  if (adj) d.set = adj[1];
  st.devs.push(d);
  return d;
}

export function addWire(st: CabinetState, a: string, b: string, color: WireColor, cs: number): Wire {
  const w: Wire = { id: `w${++st.seq}`, num: st.next++, a, b, color, cs };
  st.wires.push(w);
  return w;
}

/** Wires on a terminal (cores from outside count too). */
export function wiresOn(st: CabinetState, key: string): number {
  return st.wires.filter((w) => w.a === key || w.b === key).length + st.cores.filter((c) => c.term === key).length;
}

/** Whether this terminal's clamp holds all it can. */
export function clampFull(st: CabinetState, key: string): boolean {
  const d = st.devs.find((x) => key.startsWith(`${x.id}.`));
  return Boolean(d) && wiresOn(st, key) >= clampMax(d!.type);
}

/**
 * A cabinet kept from before its strips changed: the strips' blocks get the type they have now, and
 * a wire that shares a clamp moves to a free one of the same block (4-conductor blocks have spares).
 */
export function refitStrips(st: CabinetState): void {
  const types = new Map(st.setup.strips.flatMap((x) => x.terms.map((y) => [y.id, y.type] as const)));
  for (const d of st.devs) {
    if (!d.fixed) continue;
    d.type = types.get(d.id) ?? d.type;
    const keys = [...PARTS[d.type].bot, ...PARTS[d.type].top].map((k) => `${d.id}.${k}`);
    for (const k of keys) {
      for (const w of st.wires.filter((x) => x.a === k || x.b === k)) {
        const free = wiresOn(st, k) > 1 ? keys.find((q) => !wiresOn(st, q)) : undefined;
        if (!free) break;
        if (w.a === k) w.a = free;
        else w.b = free;
      }
    }
  }
}

export function removeDevice(st: CabinetState, d: Device): number {
  const before = st.wires.length;
  st.wires = st.wires.filter((w) => !w.a.startsWith(`${d.id}.`) && !w.b.startsWith(`${d.id}.`));
  st.devs = st.devs.filter((x) => x !== d);
  for (const k of Object.keys(st.schPos)) if (k.startsWith(`${d.id}:`)) delete st.schPos[k];
  return before - st.wires.length;
}

/** Helpers for building a challenge's answer: place locked parts and wire them. */
export function builder(st: CabinetState): {
  put(type: PartType, rail: number, x: number): Device;
  wire(a: string, b: string, color: WireColor, cs: number): void;
  /** A comb bridge over `poles` terminal blocks, the first at x. */
  bridge(rail: number, x: number, poles: number): Device;
} {
  return {
    put(type, rail, x) {
      const d = addDevice(st, type, rail, x);
      d.locked = true;
      if (hasLever(type)) d.st.on = true;
      return d;
    },
    wire(a, b, color, cs) {
      addWire(st, a, b, color, cs);
    },
    bridge(rail, x, poles) {
      const d = addDevice(st, 'jumper', rail, x);
      d.poles = poles;
      return d;
    },
  };
}

/** Dev: Restart: forget every cabinet the player left (one per challenge, kept by the cabinet screen). */
export function clearCabinets(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('embedded-path/cabinet')) localStorage.removeItem(k);
  } catch {
    /* nothing kept */
  }
}
