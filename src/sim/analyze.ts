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
import type { Circuit } from '../circuit/types';
import { diodeCurrent, nodeVoltage, solveDC, type Elem } from './solver';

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
  /** Nets the probes touch (null when a probe rests on the desk). */
  redNet: string | null;
  blackNet: string | null;
}

export interface SimResult {
  converged: boolean;
  netlist: Netlist;
  /** Voltage of every net that has something attached, relative to battery −. */
  netVolts: Map<string, number>;
  /** Current through each part from legs[0] to legs[1], in amps. */
  current: Map<string, number>;
  led: Map<string, LedState>;
  resistorPower: Map<string, number>;
  hotResistors: Set<string>;
  batteryCurrent: number;
  short: boolean;
  /** Parts that burned out in this simulation step (the caller marks them burnt). */
  newlyBurnt: string[];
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

  let result = solveOnce(circuit, burnt, probes, load());
  // A burnt part or a blown fuse opens its path, which changes everything else: repeat until stable.
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    if (meter?.mode === 'mA' && probes && !fuseBlown && Math.abs(result.probeDiff / METER_SHUNT_OHMS) > METER_FUSE_A) {
      fuseBlown = true;
      fuseJustBlew = true;
      changed = true;
    }
    for (const p of circuit.parts) {
      if (burnt.has(p.id)) continue;
      const over =
        (p.kind === 'led' && (result.current.get(p.id) ?? 0) > LED_MODEL.burnA) ||
        (p.kind === 'resistor' && (result.resistorPower.get(p.id) ?? 0) > RESISTOR_BURN_W);
      if (over) {
        burnt.add(p.id);
        newlyBurnt.push(p.id);
        changed = true;
      }
    }
    if (!changed) break;
    result = solveOnce(circuit, burnt, probes, load());
  }

  const { probeDiff: _diff, ...rest } = result;
  const out: SimResult = { ...rest, newlyBurnt };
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
      return { ...common, status: 'ok', value: a, text: digits(a * 1000), unit: 'mA' };
    }
    case 'ohm': {
      if (!probes) return { ...common, status: 'OL', value: null, text: 'OL', unit: 'MΩ' };
      // A voltage already across the probes makes a resistance reading meaningless.
      if (Math.abs(base.probeDiff) > 0.02) return { ...common, status: 'Err', value: null, text: 'Err', unit: '' };
      const test = solveOnce(circuit, burnt, probes, { i: METER_TEST_A });
      const r = (test.probeDiff - base.probeDiff) / METER_TEST_A;
      if (!(r < METER_OL_OHMS)) return { ...common, status: 'OL', value: null, text: 'OL', unit: 'MΩ' };
      const ohms = Math.max(0, r);
      if (ohms < 1000) return { ...common, status: 'ok', value: ohms, text: ohms.toFixed(1), unit: 'Ω' };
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

function solveOnce(circuit: Circuit, burnt: ReadonlySet<string>, probes: Probes | null, load: MeterLoad): Solved {
  const netlist = buildNetlist(circuit);
  const { battery } = circuit;
  const ground = netlist.minus;
  const components = circuit.parts.filter((p) => p.kind !== 'wire');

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
    else if (p.kind === 'led') elems.push({ kind: 'D', a, b, is: LED_MODEL.is, nvt: LED_MODEL.nvt });
    else if ((p.kind === 'switch' || p.kind === 'button') && p.closed) elems.push({ kind: 'G', a, b, g: 1 / SWITCH_OHMS });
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
    } else if (p.kind === 'led') {
      const i = isBurnt || a === b ? 0 : diodeCurrent(vab, LED_MODEL.is, LED_MODEL.nvt);
      current.set(p.id, i);
      led.set(p.id, ledState(i, vab, isBurnt, a === b));
    } else if (p.kind === 'switch' || p.kind === 'button') {
      current.set(p.id, p.closed && a !== b ? vab / SWITCH_OHMS : 0);
    }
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
