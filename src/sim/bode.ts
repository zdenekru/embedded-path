/**
 * The Bode plotter (the Bode Plot off-shoot): a scope that remembers, for every frequency the
 * generator has been set to, how much of the generator's sine reached the probes. Pure, so the
 * challenge screen, goals and tests share it.
 */
import type { Circuit } from '../circuit/types';
import type { SimResult } from './analyze';

/** Its screen: 10 Hz to 10 kHz across (three decades), 0 dB at the top to −40 dB at the bottom. */
export const BODE_RANGE = { fromHz: 10, toHz: 10000, topDb: 0, bottomDb: -40 } as const;

export interface BodeLog {
  /** The circuit and probes the points belong to: change either and they are wiped. */
  key: string;
  /** Frequency → gain (output amplitude ÷ the generator's). */
  points: Map<number, number>;
}

export const newBodeLog = (): BodeLog => ({ key: '', points: new Map() });

/** How much of the generator's sine the probes see now (half its peak to peak ÷ the peak), or null. */
export function bodeGain(circuit: Circuit, sim: SimResult): number | null {
  const tr = sim.scope;
  if (!circuit.battery.ac || !tr || tr.length < 2 || !sim.meter?.redNet || !sim.meter.blackNet) return null;
  return (Math.max(...tr) - Math.min(...tr)) / 2 / circuit.battery.volts;
}

export const toDb = (gain: number): number => 20 * Math.log10(Math.max(gain, 1e-6));

/** After a new simulation: wipe the points if the circuit or the probes changed, then log this one. */
export function recordBode(log: BodeLog, circuit: Circuit, sim: SimResult): void {
  const parts = circuit.parts.map((p) => [p.kind, p.legs, p.ohms, p.uf, p.burnt, p.closed]);
  const key = JSON.stringify([parts, circuit.battery.plus, circuit.battery.minus, sim.meter?.redNet, sim.meter?.blackNet]);
  if (key !== log.key) {
    log.key = key;
    log.points = new Map();
  }
  const g = bodeGain(circuit, sim);
  if (g !== null && circuit.battery.ac) log.points.set(circuit.battery.ac.hz, g);
}
