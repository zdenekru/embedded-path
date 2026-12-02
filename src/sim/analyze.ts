import { buildNetlist, type Netlist } from '../circuit/netlist';
import type { Circuit, Part } from '../circuit/types';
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

/** A standard ¼ W resistor. */
export const RESISTOR_MAX_W = 0.25;
/** Battery current above which we call it a short circuit. */
export const SHORT_A = 1;

export type LedState = 'off' | 'dim' | 'lit' | 'hot' | 'burnt' | 'reversed' | 'shorted';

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
  /** LEDs that burned out in this simulation step (the caller marks them burnt). */
  newlyBurnt: string[];
}

export function simulate(circuit: Circuit): SimResult {
  const burnt = new Set(circuit.parts.filter((p) => p.burnt).map((p) => p.id));
  const newlyBurnt: string[] = [];
  let result = solveOnce(circuit, burnt);
  // Burning an LED opens its path, which changes everything else: repeat until stable.
  for (let pass = 0; pass < 10; pass++) {
    const over = circuit.parts.filter(
      (p) => p.kind === 'led' && !burnt.has(p.id) && (result.current.get(p.id) ?? 0) > LED_MODEL.burnA,
    );
    if (over.length === 0) break;
    for (const p of over) {
      burnt.add(p.id);
      newlyBurnt.push(p.id);
    }
    result = solveOnce(circuit, burnt);
  }
  result.newlyBurnt = newlyBurnt;
  return result;
}

function solveOnce(circuit: Circuit, burnt: ReadonlySet<string>): SimResult {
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

  const elems: Elem[] = [];
  // Battery as its Norton equivalent: V/Rint pushed into +, with Rint across it.
  const gInt = 1 / battery.rInternal;
  elems.push({ kind: 'I', a: plusNode, b: -1, i: battery.volts * gInt });
  elems.push({ kind: 'G', a: plusNode, b: -1, g: gInt });

  for (const p of components) {
    const [a, b] = legNodes.get(p.id)!;
    if (a === b) continue;
    if (p.kind === 'resistor') elems.push({ kind: 'G', a, b, g: 1 / (p.ohms ?? 1) });
    else if (p.kind === 'led' && !burnt.has(p.id)) {
      elems.push({ kind: 'D', a, b, is: LED_MODEL.is, nvt: LED_MODEL.nvt });
    }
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
    if (p.kind === 'resistor') {
      const i = a === b ? 0 : vab / (p.ohms ?? 1);
      const power = i * i * (p.ohms ?? 1);
      current.set(p.id, i);
      resistorPower.set(p.id, power);
      if (power > RESISTOR_MAX_W) hotResistors.add(p.id);
    } else if (p.kind === 'led') {
      const isBurnt = burnt.has(p.id);
      const i = isBurnt || a === b ? 0 : diodeCurrent(vab, LED_MODEL.is, LED_MODEL.nvt);
      current.set(p.id, i);
      led.set(p.id, ledState(p, i, vab, isBurnt, a === b));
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
  };
}

function ledState(_p: Part, i: number, vd: number, burnt: boolean, shorted: boolean): LedState {
  if (burnt) return 'burnt';
  if (shorted) return 'shorted';
  if (i > LED_MODEL.maxA) return 'hot';
  if (i >= LED_MODEL.litA) return 'lit';
  if (i >= LED_MODEL.dimA) return 'dim';
  if (vd < -1) return 'reversed';
  return 'off';
}
