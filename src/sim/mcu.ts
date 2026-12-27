/**
 * The microcontroller board as the circuit solver sees it: a converter that takes its power from VIN
 * and holds a 5 V rail, and pins that are inputs (nothing but protection diodes, or a pull-up) or
 * outputs (joined to the 5 V rail or to GND through a small resistance). What the program does with
 * the pins is not decided here: it is in `McuBoard.pins`.
 */

import { PINS, UNO_SPEC as U, isOn, type McuBoard, type McuMode, type McuPin, type McuState } from '../mcu/uno';
import { diodeCurrent, type Elem } from './solver';

/** The solver's nodes of the board's nets; `pins` in the order of PINS. */
export interface McuNodes {
  gnd: number;
  vin: number;
  v5: number;
  v3: number;
  pins: number[];
}

/** The 5 V rail is this stiff (ohms), the 3.3 V one too. */
const RAIL_OHMS = 0.1;
const V3 = 3.3;
const CLAMP = { is: 1e-12, nvt: 0.05 } as const;
/** Through a pin's protection diodes more than this kills it. */
const CLAMP_BURN_A = 0.01;

const railVolts = (m: McuMode | undefined): number | null => (m === 'vin' ? U.railV : m === 'usb' ? U.usbV : null);

/** A pin as it is now: without power, or burnt, it is let go. */
const pinNow = (b: McuBoard, name: string): McuPin => (isOn(b.mode) && !b.dead.includes(name) && b.pins[name]) || { mode: 'in', high: false };

export function mcuElems(b: McuBoard, n: McuNodes, elems: Elem[]): void {
  const g = (a: number, to: number, siemens: number): void => {
    if (a !== to) elems.push({ kind: 'G', a, b: to, g: siemens });
  };
  /** A source of `volts` above GND behind a small resistance. */
  const rail = (node: number, volts: number): void => {
    if (node !== n.gnd) elems.push({ kind: 'G', a: node, b: n.gnd, g: 1 / RAIL_OHMS }, { kind: 'I', a: node, b: n.gnd, i: volts / RAIL_OHMS });
  };
  // What the board itself eats, and a trace of a load on VIN.
  g(n.v5, n.gnd, U.idleA / U.railV);
  g(n.vin, n.gnd, 1e-6);
  g(n.v3, n.gnd, 1e-5);
  if (b.dead.includes('board')) return;
  const volts = railVolts(b.mode);
  if (volts !== null) rail(n.v5, volts);
  if (isOn(b.mode)) rail(n.v3, V3);
  if (b.mode === 'vin' && b.vinA && n.vin !== n.gnd) elems.push({ kind: 'I', a: n.gnd, b: n.vin, i: b.vinA });
  PINS.forEach((name, k) => {
    const p = pinNow(b, name);
    if (p.mode === 'out') g(n.pins[k], p.high ? n.v5 : n.gnd, 1 / U.pinOhms);
    else if (p.mode === 'pullup') g(n.pins[k], n.v5, 1 / U.pullupOhms);
  });
}

/** The protection diodes in every pin: to the 5 V rail and from GND. They hold nothing by themselves. */
export function mcuClamps(b: McuBoard, n: McuNodes): Elem[] {
  if (b.dead.includes('board')) return [];
  return PINS.flatMap((name, k): Elem[] => {
    const a = n.pins[k];
    if (b.dead.includes(name)) return [];
    return [...(a !== n.v5 ? [{ kind: 'D' as const, a, b: n.v5, ...CLAMP }] : []), ...(a !== n.gnd ? [{ kind: 'D' as const, a: n.gnd, b: a, ...CLAMP }] : [])];
  });
}

/** What the solution says about the board. */
export function readMcu(b: McuBoard, n: McuNodes, volts: (node: number) => number, held: readonly boolean[]): McuState {
  const gnd = volts(n.gnd);
  const v5 = volts(n.v5) - gnd;
  const pins: McuState['pins'] = {};
  /** What the pins take from the 5 V rail, and give in all. */
  let fromRail = 0;
  let given = 0;
  PINS.forEach((name, k) => {
    const node = n.pins[k];
    const v = volts(node) - gnd;
    const p = pinNow(b, name);
    const gone = b.dead.includes(name) || b.dead.includes('board');
    // Current out of the pin: from its own output or pull-up, less what runs in through the diodes.
    const own = p.mode === 'out' ? ((p.high ? v5 : 0) - v) / U.pinOhms : p.mode === 'pullup' ? (v5 - v) / U.pullupOhms : 0;
    if (p.mode === 'pullup' || (p.mode === 'out' && p.high)) fromRail += own;
    const clamp = gone ? 0 : diodeCurrent(-v, CLAMP.is, CLAMP.nvt) - diodeCurrent(v - v5, CLAMP.is, CLAMP.nvt);
    given += own + clamp;
    const floating = p.mode === 'in' && node >= 0 && node !== n.gnd && !held[node];
    pins[name] = { v, i: own + clamp, high: gone || floating ? null : v > 0.8 * v5 ? true : v < 0.2 * v5 ? false : null, floating };
  });
  const rail = railVolts(b.mode);
  const railA = rail === null || b.dead.includes('board') ? 0 : (rail - v5) / RAIL_OHMS;
  const vin = volts(n.vin) - gnd;
  const v3 = volts(n.v3) - gnd;
  const alive = isOn(b.mode) && !b.dead.includes('board');
  const out = {
    VIN: -(alive && b.mode === 'vin' ? (b.vinA ?? 0) : 0) - vin * 1e-6,
    '5V': railA - (v5 * U.idleA) / U.railV - fromRail,
    '3V3': (alive ? (V3 - v3) / RAIL_OHMS : 0) - v3 * 1e-5,
  };
  return { mode: b.mode ?? 'off', vin, v5, v3, railA, starved: false, pins, out: { ...out, GND: -(out.VIN + out['5V'] + out['3V3'] + given) }, newlyDead: [] };
}

/** What feeds the board next, given what it did in the last solution. */
export function nextMcuMode(b: McuBoard, s: McuState, starved: boolean, tripped: boolean): McuMode {
  if (b.dead.includes('board')) return 'off';
  if (tripped) return 'short';
  if ((b.mode === 'vin' || b.mode === 'usb') && s.railA > U.railA) return 'short';
  if (!starved && s.vin >= U.vinMin - (b.mode === 'vin' ? 0.1 : 0)) return 'vin';
  if (b.usb) return 'usb';
  // Whoever put 5 V on the rail from outside: the converter is not needed.
  if (railVolts(b.mode) === null && s.v5 >= 4.5) return '5v';
  return 'off';
}

/** Pins (or the whole 'board') that this solution kills. */
export function burntMcu(b: McuBoard, s: McuState): string[] {
  if (b.dead.includes('board')) return [];
  const pins = PINS.filter((name) => {
    if (b.dead.includes(name)) return false;
    const p = s.pins[name];
    return Math.abs(p.i) > (pinNow(b, name).mode === 'out' ? U.pinBurnA : CLAMP_BURN_A);
  });
  // A pin that has just gone was what let the voltage in: look at the rails again without it.
  if (pins.length) return pins;
  return s.vin > U.vinMax + 0.5 || s.v5 > U.rail5Burn || s.v3 > U.rail3Burn ? ['board'] : [];
}
