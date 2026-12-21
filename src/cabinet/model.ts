/**
 * The cabinet's state: parts clipped on DIN rails, the wires between their terminals, and the
 * cables that come in (feed, signals) and go out (to the loads) through cable glands. What is fixed
 * (terminal strips, cables, the loads outside) comes from the challenge's setup.
 */

import { PARTS, isTerminal, type PartType, type WireColor } from './parts';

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
  /** Pilot lights; a power supply's DC OK light. */
  lit?: boolean;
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
  type: 'term' | 'termN' | 'termPE';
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

export type LoadKind = 'heater3' | 'pump1' | 'coil' | 'float';

/** Something outside the cabinet, on a strip's outer side. */
export interface LoadDef {
  id: string;
  /** E1, M1, B1… */
  name: string;
  /** What it is (translated). */
  desc: string;
  kind: LoadKind;
  /** Terminal keys it hangs on (outer side of a strip): heater U V W, pump / coil L N. */
  pins: string[];
  /** A float switch (input): the input it drives. */
  input?: string;
}

export interface CabinetSetup {
  /** DIN rails in the cabinet (3 when left out). */
  rails?: number;
  /** The fuse in front of the feed, A gG. */
  fuseA: number;
  /** "3/N/PE ~ 400/230 V 50 Hz" or "1/N/PE ~ 230 V 50 Hz". */
  feedText: string;
  strips: StripDef[];
  loads: LoadDef[];
}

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
  /** What each load outside does. */
  out: Record<string, 'on' | 'part' | 'off'>;
  seq: number;
  /** Schematic symbols the player moved, by piece key. */
  schPos: Record<string, { x: number; y: number }>;
  /** Schematic symbols the player turned, by piece key: quarter turns clockwise. */
  schRot?: Record<string, number>;
}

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
  return isTerminal(d.type) ? `${d.name}:${d.label}` : d.name;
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
  return {
    setup: structuredClone(setup), devs, wires: [], cores, next: num + 1, feed: false, fuse: false, dcFault: false,
    inputs: {}, out: Object.fromEntries(setup.loads.filter((l) => l.kind !== 'float').map((l) => [l.id, 'off'])), seq: 0, schPos: {}, schRot: {},
  };
}

/** The next free name for a new part: Q1, Q2… (terminal blocks: X9:1, X9:2…). */
export function nextName(st: CabinetState, type: PartType): { name: string; label?: string } {
  const p = PARTS[type].prefix;
  if (p === 'X') {
    const used = st.devs.filter((d) => d.name === 'X9').map((d) => Number(d.label));
    let n = 1;
    while (used.includes(n)) n++;
    return { name: 'X9', label: String(n) };
  }
  const used = st.devs.filter((d) => PARTS[d.type].prefix === p && !isTerminal(d.type)).map((d) => Number(d.name.slice(p.length)));
  let n = 1;
  while (used.includes(n)) n++;
  return { name: p + n };
}

/** The free spot on a rail nearest to `want` (mm), or null when the part does not fit. */
export function freeSpot(st: CabinetState, rail: number, wmm: number, want: number, ignoreId?: string): number | null {
  const others = st.devs.filter((o) => o.rail === rail && o.id !== ignoreId).map((o) => [o.x, o.x + PARTS[o.type].w] as const);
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
  const loose = st.devs.filter((d) => !d.fixed).sort((a, b) => a.rail - b.rail || a.x - b.x);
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
  for (const d of st.devs.filter((x) => !x.fixed && !placed.devs.includes(x))) removeDevice(st, d);
  return { moved, removed };
}

export function addDevice(st: CabinetState, type: PartType, rail: number, x: number): Device {
  const d: Device = { id: `d${++st.seq}`, type, ...nextName(st, type), rail, x, locked: false, st: {} };
  st.devs.push(d);
  return d;
}

export function addWire(st: CabinetState, a: string, b: string, color: WireColor, cs: number): Wire {
  const w: Wire = { id: `w${++st.seq}`, num: st.next++, a, b, color, cs };
  st.wires.push(w);
  return w;
}

/** Wires on a terminal (cores from outside count too: a clamp takes at most two). */
export function wiresOn(st: CabinetState, key: string): number {
  return st.wires.filter((w) => w.a === key || w.b === key).length + st.cores.filter((c) => c.term === key).length;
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
} {
  return {
    put(type, rail, x) {
      const d = addDevice(st, type, rail, x);
      d.locked = true;
      if (type === 'mcb3' || type === 'mcb1' || type === 'mcb1c') d.st.on = true;
      return d;
    },
    wire(a, b, color, cs) {
      addWire(st, a, b, color, cs);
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
