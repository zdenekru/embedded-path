import type { HoleId } from '../circuit/breadboard';
import {
  METER_FUSE_A,
  METER_OL_OHMS,
  METER_SHUNT_OHMS,
  METER_TEST_A,
  METER_V_OHMS,
  probeHole,
  type MeterMode,
  type MeterState,
} from '../circuit/meter';
import { buildNetlist, type Netlist } from '../circuit/netlist';
import { npnPins, rgbPins, spdtPins } from '../circuit/rules';
import type { Circuit, LedColor, Part } from '../circuit/types';
import { bjtCurrents, diodeCurrent, nodeVoltage, solveDC, type Elem } from './solver';

/** Red 5 mm LED: about 2.0 V at 15 mA. */
export const LED_MODEL = {
  is: 2.4e-19,
  nvt: 0.0517,
  /** Below this it is visibly dark. */
  dimA: 5e-5,
  /** From this on it counts as properly lit. */
  litA: 1e-3,
  /** Recommended maximum continuous current. */
  maxA: 0.02,
  /** Above this it burns out. */
  burnA: 0.03,
} as const;

/**
 * Diode models per LED colour, all with the same slope: red about 2.0 V, yellow 2.1 V, green 2.9 V
 * and blue 3.1 V at 15 mA (green and blue are InGaN LEDs).
 */
export const LED_COLORS: Record<LedColor, { is: number; name: string }> = {
  red: { is: LED_MODEL.is, name: 'red' },
  yellow: { is: 0.015 / Math.exp(2.1 / LED_MODEL.nvt), name: 'yellow' },
  green: { is: 0.015 / Math.exp(2.9 / LED_MODEL.nvt), name: 'green' },
  blue: { is: 0.015 / Math.exp(3.1 / LED_MODEL.nvt), name: 'blue' },
};

/**
 * One light-emitting junction: an LED, or one colour of an RGB LED.
 * Its results are keyed by `id` (the part id for an LED, "<part id>:r|g|b" for an RGB LED).
 */
export interface LedChannel {
  id: string;
  part: Part;
  anode: HoleId;
  cathode: HoleId;
  color: LedColor;
}

export function ledChannels(circuit: Circuit): LedChannel[] {
  const out: LedChannel[] = [];
  for (const p of circuit.parts) {
    if (p.kind === 'led') out.push({ id: p.id, part: p, anode: p.legs[0], cathode: p.legs[1], color: p.ledColor ?? 'red' });
    if (p.kind === 'rgb') {
      const pins = rgbPins(p.legs);
      if (!pins) continue;
      const [r, k, g, b] = pins;
      out.push(
        { id: `${p.id}:r`, part: p, anode: r, cathode: k, color: 'red' },
        { id: `${p.id}:g`, part: p, anode: g, cathode: k, color: 'green' },
        { id: `${p.id}:b`, part: p, anode: b, cathode: k, color: 'blue' },
      );
    }
  }
  return out;
}

/** A small 9 V signal relay: 400 Ω coil, pulls in at 15 mA, lets go below 5 mA. */
export const RELAY = { coilOhms: 400, pullInA: 0.015, dropOutA: 0.005 } as const;

/**
 * A small NPN transistor like the 2N3904: gain about 150, 200 mA and 625 mW at most.
 * It burns out with far too much base current (a base wired straight to the battery), collector
 * current or heat.
 */
export const NPN = { is: 1e-14, bf: 150, br: 4, nvt: 0.02585, maxIc: 0.2, burnIb: 0.05, burnIc: 0.5, maxW: 0.625, burnW: 1.5 } as const;

/** Operating point of a transistor. */
export interface TransistorState {
  /** Into the collector, the base; volts collector–emitter and base–emitter. */
  ic: number;
  ib: number;
  vce: number;
  vbe: number;
  power: number;
  /** off: no base current; active: Ic ≈ β·Ib; saturated: fully on, Vce under 0.3 V. */
  region: 'off' | 'active' | 'saturated' | 'reversed' | 'burnt';
}

/** The resistance range beeps below this: continuity. */
export const CONTINUITY_OHMS = 50;

/** A standard ¼ W resistor: gets hot above its rating, burns out at four times it. */
export const RESISTOR_MAX_W = 0.25;
export const RESISTOR_BURN_W = 1;
/** Contact resistance of a closed switch or button. */
export const SWITCH_OHMS = 0.05;
/** Battery current above which we call it a short circuit. */
export const SHORT_A = 1;

export type LedState = 'off' | 'dim' | 'lit' | 'hot' | 'burnt' | 'reversed' | 'shorted';

export type MeterStatus = 'off' | 'ok' | 'OL' | 'Err' | 'FUSE';

export interface MeterReading {
  mode: MeterMode;
  status: MeterStatus;
  /** Volts, amps or ohms, depending on mode (null when there is no number to show). */
  value: number | null;
  /** What the display shows, e.g. "9.00", "14.8", "OL". */
  text: string;
  unit: string;
  fuseJustBlew: boolean;
  /** Resistance range, under 50 Ω: the meter beeps. */
  beep: boolean;
  /** Nets the probes touch (null when a probe rests on the desk). */
  redNet: string | null;
  blackNet: string | null;
}

export interface SimResult {
  converged: boolean;
  netlist: Netlist;
  /** Voltage of every net that has something attached, relative to battery −. */
  netVolts: Map<string, number>;
  /** Current through each part from legs[0] to legs[1], in amps; for LEDs keyed by channel (see LedChannel). */
  current: Map<string, number>;
  /** LED state by channel id. */
  led: Map<string, LedState>;
  resistorPower: Map<string, number>;
  hotResistors: Set<string>;
  batteryCurrent: number;
  short: boolean;
  /** Parts that burned out in this simulation step (the caller marks them burnt). */
  newlyBurnt: string[];
  /** Whether each relay's contact is closed now (the caller stores it on the part). */
  relays: Map<string, boolean>;
  /** Transistors by part id. Their collector current is also in `current`, the base current under "<id>:b". */
  transistors: Map<string, TransistorState>;
  meter: MeterReading | null;
}

interface Probes {
  red: HoleId;
  black: HoleId;
}

/** What the meter puts between its probes: a conductance, or a test current pushed from red to black. */
type MeterLoad = { g: number } | { i: number } | null;

interface Solved extends SimResult {
  /** V(red) − V(black), when both probes are in holes. */
  probeDiff: number;
}

export function simulate(circuit: Circuit, meter: MeterState | null = null): SimResult {
  const burnt = new Set(circuit.parts.filter((p) => p.burnt).map((p) => p.id));
  const newlyBurnt: string[] = [];
  const red = meter ? probeHole(meter.red) : null;
  const black = meter ? probeHole(meter.black) : null;
  const probes: Probes | null = red && black ? { red, black } : null;
  let fuseBlown = meter?.fuseBlown ?? false;
  let fuseJustBlew = false;

  const load = (): MeterLoad => {
    if (!meter || !probes) return null;
    if (meter.mode === 'V') return { g: 1 / METER_V_OHMS };
    if (meter.mode === 'mA' && !fuseBlown) return { g: 1 / METER_SHUNT_OHMS };
    return null;
  };

  // Relays keep their state (hysteresis): they only move when the coil current crosses pull-in or drop-out.
  const relays = new Map(circuit.parts.filter((p) => p.kind === 'relay').map((p) => [p.id, Boolean(p.closed) && !p.burnt]));
  let result = solveOnce(circuit, burnt, probes, load(), relays);
  // A burnt part, a blown fuse or a relay that moves changes everything else: repeat until stable.
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (const [id, closed] of relays) {
      const coil = Math.abs(result.current.get(`${id}:coil`) ?? 0);
      const next = closed ? coil >= RELAY.dropOutA : coil >= RELAY.pullInA;
      if (next !== closed) {
        relays.set(id, next);
        changed = true;
      }
    }
    if (meter?.mode === 'mA' && probes && !fuseBlown && Math.abs(result.probeDiff / METER_SHUNT_OHMS) > METER_FUSE_A) {
      fuseBlown = true;
      fuseJustBlew = true;
      changed = true;
    }
    const over = new Set<string>();
    for (const ch of ledChannels(circuit)) if ((result.current.get(ch.id) ?? 0) > LED_MODEL.burnA) over.add(ch.part.id);
    for (const p of circuit.parts) if (p.kind === 'resistor' && (result.resistorPower.get(p.id) ?? 0) > RESISTOR_BURN_W) over.add(p.id);
    for (const [id, t] of result.transistors) {
      if (Math.abs(t.ib) > NPN.burnIb || Math.abs(t.ic) > NPN.burnIc || t.power > NPN.burnW) over.add(id);
    }
    for (const id of over) {
      if (burnt.has(id)) continue;
      burnt.add(id);
      newlyBurnt.push(id);
      changed = true;
    }
    if (!changed) break;
    result = solveOnce(circuit, burnt, probes, load(), relays);
  }

  const { probeDiff: _diff, ...rest } = result;
  const out: SimResult = { ...rest, newlyBurnt, relays };
  if (meter) out.meter = readMeter(meter, result, circuit, burnt, probes, fuseBlown, fuseJustBlew);
  return out;
}

function readMeter(
  meter: MeterState,
  base: Solved,
  circuit: Circuit,
  burnt: ReadonlySet<string>,
  probes: Probes | null,
  fuseBlown: boolean,
  fuseJustBlew: boolean,
): MeterReading {
  const nl = base.netlist;
  const redHole = probeHole(meter.red);
  const blackHole = probeHole(meter.black);
  const common = {
    mode: meter.mode,
    fuseJustBlew,
    beep: false,
    redNet: redHole ? nl.netOfHole(redHole) : null,
    blackNet: blackHole ? nl.netOfHole(blackHole) : null,
  };
  switch (meter.mode) {
    case 'off':
      return { ...common, status: 'off', value: null, text: '', unit: '' };
    case 'V': {
      const v = probes ? base.probeDiff : 0;
      return { ...common, status: 'ok', value: v, text: digits(v), unit: 'V' };
    }
    case 'mA': {
      if (fuseBlown) return { ...common, status: 'FUSE', value: null, text: 'FUSE', unit: '' };
      const a = probes ? base.probeDiff / METER_SHUNT_OHMS : 0;
      // Auto-ranging: tiny currents, such as a transistor's base current, read in µA.
      if (Math.abs(a) < 0.001 && Math.abs(a) >= 1e-7) return { ...common, status: 'ok', value: a, text: digits(a * 1e6), unit: 'µA' };
      return { ...common, status: 'ok', value: a, text: digits(a * 1000), unit: 'mA' };
    }
    case 'ohm': {
      if (!probes) return { ...common, status: 'OL', value: null, text: 'OL', unit: 'MΩ' };
      // A voltage already across the probes makes a resistance reading meaningless.
      if (Math.abs(base.probeDiff) > 0.02) return { ...common, status: 'Err', value: null, text: 'Err', unit: '' };
      const test = solveOnce(circuit, burnt, probes, { i: METER_TEST_A }, base.relays);
      const r = (test.probeDiff - base.probeDiff) / METER_TEST_A;
      if (!(r < METER_OL_OHMS)) return { ...common, status: 'OL', value: null, text: 'OL', unit: 'MΩ' };
      const ohms = Math.max(0, r);
      if (ohms < 1000) return { ...common, beep: ohms < CONTINUITY_OHMS, status: 'ok', value: ohms, text: ohms.toFixed(1), unit: 'Ω' };
      if (ohms < 1e6) return { ...common, status: 'ok', value: ohms, text: digits(ohms / 1e3), unit: 'kΩ' };
      return { ...common, status: 'ok', value: ohms, text: digits(ohms / 1e6), unit: 'MΩ' };
    }
  }
}

/** Four-digit auto-ranging display text. */
function digits(x: number): string {
  const a = Math.abs(x);
  if (a < 10) return x.toFixed(2);
  if (a < 100) return x.toFixed(1);
  return x.toFixed(0);
}

function solveOnce(
  circuit: Circuit,
  burnt: ReadonlySet<string>,
  probes: Probes | null,
  load: MeterLoad,
  relays: ReadonlyMap<string, boolean>,
): Solved {
  const netlist = buildNetlist(circuit);
  const { battery } = circuit;
  const ground = netlist.minus;
  const components = circuit.parts.filter((p) => p.kind !== 'wire' && p.kind !== 'led' && p.kind !== 'rgb' && p.kind !== 'relay' && p.kind !== 'npn' && p.kind !== 'spdt');
  const relayParts = circuit.parts.filter((p) => p.kind === 'relay');
  const npnParts = circuit.parts.filter((p) => p.kind === 'npn');
  const spdtParts = circuit.parts.filter((p) => p.kind === 'spdt');
  const channels = ledChannels(circuit);

  const index = new Map<string, number>();
  const nodeOf = (net: string): number => {
    if (net === ground) return -1;
    let i = index.get(net);
    if (i === undefined) {
      i = index.size;
      index.set(net, i);
    }
    return i;
  };

  const plusNode = nodeOf(netlist.plus);
  const legNodes = new Map<string, [number, number]>();
  for (const p of components) {
    legNodes.set(p.id, [nodeOf(netlist.netOfHole(p.legs[0])), nodeOf(netlist.netOfHole(p.legs[1]))]);
  }
  // Relay pins: coil, coil, COM, NO.
  const relayNodes = new Map<string, number[]>();
  for (const p of relayParts) {
    const pins = rgbPins(p.legs);
    if (pins) relayNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // Transistor pins: emitter, base, collector.
  const npnNodes = new Map<string, number[]>();
  for (const p of npnParts) {
    const pins = npnPins(p.legs);
    if (pins) npnNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // Change-over switch pins: A, COM, B.
  const spdtNodes = new Map<string, number[]>();
  for (const p of spdtParts) {
    const pins = spdtPins(p.legs);
    if (pins) spdtNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  const chanNodes = new Map(channels.map((ch) => [ch.id, [nodeOf(netlist.netOfHole(ch.anode)), nodeOf(netlist.netOfHole(ch.cathode))] as const]));
  const probeNodes = probes ? [nodeOf(netlist.netOfHole(probes.red)), nodeOf(netlist.netOfHole(probes.black))] : null;

  const elems: Elem[] = [];
  // Battery as its Norton equivalent: V/Rint pushed into +, with Rint across it.
  const gInt = 1 / battery.rInternal;
  elems.push({ kind: 'I', a: plusNode, b: -1, i: battery.volts * gInt });
  elems.push({ kind: 'G', a: plusNode, b: -1, g: gInt });

  for (const p of components) {
    const [a, b] = legNodes.get(p.id)!;
    if (a === b || burnt.has(p.id)) continue;
    if (p.kind === 'resistor') elems.push({ kind: 'G', a, b, g: 1 / (p.ohms ?? 1) });
    else if ((p.kind === 'switch' || p.kind === 'button') && p.closed) elems.push({ kind: 'G', a, b, g: 1 / SWITCH_OHMS });
  }

  for (const p of relayParts) {
    const n = relayNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    if (n[0] !== n[1]) elems.push({ kind: 'G', a: n[0], b: n[1], g: 1 / RELAY.coilOhms });
    if (relays.get(p.id) && n[2] !== n[3]) elems.push({ kind: 'G', a: n[2], b: n[3], g: 1 / SWITCH_OHMS });
  }

  for (const p of spdtParts) {
    const n = spdtNodes.get(p.id);
    if (!n) continue;
    const to = p.closed ? n[2] : n[0];
    if (to !== n[1]) elems.push({ kind: 'G', a: n[1], b: to, g: 1 / SWITCH_OHMS });
  }

  for (const p of npnParts) {
    const n = npnNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    elems.push({ kind: 'Q', e: n[0], b: n[1], c: n[2], is: NPN.is, bf: NPN.bf, br: NPN.br, nvt: NPN.nvt });
  }

  for (const ch of channels) {
    const [a, b] = chanNodes.get(ch.id)!;
    if (a === b || burnt.has(ch.part.id)) continue;
    elems.push({ kind: 'D', a, b, is: LED_COLORS[ch.color].is, nvt: LED_MODEL.nvt });
  }

  if (probeNodes && load && probeNodes[0] !== probeNodes[1]) {
    const [a, b] = probeNodes;
    if ('g' in load) elems.push({ kind: 'G', a, b, g: load.g });
    else elems.push({ kind: 'I', a, b, i: load.i });
  }

  const sol = solveDC(index.size, elems);
  const volts = (node: number): number => nodeVoltage(sol.v, node);

  const netVolts = new Map<string, number>();
  netVolts.set(ground, 0);
  for (const [net, i] of index) netVolts.set(net, sol.v[i]);

  const current = new Map<string, number>();
  const led = new Map<string, LedState>();
  const resistorPower = new Map<string, number>();
  const hotResistors = new Set<string>();

  for (const p of components) {
    const [a, b] = legNodes.get(p.id)!;
    const vab = volts(a) - volts(b);
    const isBurnt = burnt.has(p.id);
    if (p.kind === 'resistor') {
      const i = a === b || isBurnt ? 0 : vab / (p.ohms ?? 1);
      const power = i * i * (p.ohms ?? 1);
      current.set(p.id, i);
      resistorPower.set(p.id, power);
      if (power > RESISTOR_MAX_W) hotResistors.add(p.id);
    } else if (p.kind === 'switch' || p.kind === 'button') {
      current.set(p.id, p.closed && a !== b ? vab / SWITCH_OHMS : 0);
    }
  }

  for (const ch of channels) {
    const [a, b] = chanNodes.get(ch.id)!;
    const vab = volts(a) - volts(b);
    const isBurnt = burnt.has(ch.part.id);
    const i = isBurnt || a === b ? 0 : diodeCurrent(vab, LED_COLORS[ch.color].is, LED_MODEL.nvt);
    current.set(ch.id, i);
    led.set(ch.id, ledState(i, vab, isBurnt, a === b));
  }

  for (const p of relayParts) {
    const n = relayNodes.get(p.id);
    if (!n) continue;
    const off = burnt.has(p.id);
    current.set(`${p.id}:coil`, off || n[0] === n[1] ? 0 : (volts(n[0]) - volts(n[1])) / RELAY.coilOhms);
    // The part's own id carries the contact current, COM → NO.
    current.set(p.id, !off && relays.get(p.id) && n[2] !== n[3] ? (volts(n[2]) - volts(n[3])) / SWITCH_OHMS : 0);
  }

  for (const p of spdtParts) {
    // Current from COM into whichever throw it touches.
    const n = spdtNodes.get(p.id);
    const to = n && (p.closed ? n[2] : n[0]);
    current.set(p.id, n && to !== undefined && to !== n[1] ? (volts(n[1]) - volts(to)) / SWITCH_OHMS : 0);
  }

  const transistors = new Map<string, TransistorState>();
  for (const p of npnParts) {
    const n = npnNodes.get(p.id);
    if (!n) continue;
    const [ve, vb, vc] = n.map(volts);
    const vbe = vb - ve;
    const vce = vc - ve;
    if (burnt.has(p.id)) {
      transistors.set(p.id, { ic: 0, ib: 0, vce, vbe, power: 0, region: 'burnt' });
    } else {
      const { ic, ib } = bjtCurrents(vbe, vb - vc, NPN);
      const region = ib < 1e-6 ? 'off' : ic < 0 || vce < -0.05 ? 'reversed' : vce < 0.3 ? 'saturated' : 'active';
      transistors.set(p.id, { ic, ib, vce, vbe, power: Math.abs(ic * vce + ib * vbe), region });
    }
    current.set(p.id, transistors.get(p.id)!.ic);
    current.set(`${p.id}:b`, transistors.get(p.id)!.ib);
  }

  const batteryCurrent = (battery.volts - volts(plusNode)) * gInt;

  return {
    converged: sol.converged,
    netlist,
    netVolts,
    current,
    led,
    resistorPower,
    hotResistors,
    batteryCurrent,
    short: batteryCurrent > SHORT_A,
    newlyBurnt: [],
    relays: new Map(relays),
    transistors,
    meter: null,
    probeDiff: probeNodes ? volts(probeNodes[0]) - volts(probeNodes[1]) : 0,
  };
}

function ledState(i: number, vd: number, burnt: boolean, shorted: boolean): LedState {
  if (burnt) return 'burnt';
  if (shorted) return 'shorted';
  if (i > LED_MODEL.maxA) return 'hot';
  if (i >= LED_MODEL.litA) return 'lit';
  if (i >= LED_MODEL.dimA) return 'dim';
  if (vd < -1) return 'reversed';
  return 'off';
}
