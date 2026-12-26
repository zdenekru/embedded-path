/**
 * The valve and the vacuum pump of the Modbus levels. Both are made up for the game (their cards say so);
 * their registers are laid out the way real manuals do it. One table says what may be written.
 */

/** Tenths of a percent the valve moves in a millisecond: 4 s from end to end. */
export const VALVE_MS = 4000;
const RATE = 1000 / VALVE_MS;

export interface Valve {
  /** Setpoint in 0.1 %. */
  sp: number;
  /** Who gives the orders: 0 the knob on the valve, 1 the network. */
  ctl: number;
  /** Where it was at `t0`, 0.1 %. */
  from: number;
  t0: number;
}
export const freshValve = (ctl = 0): Valve => ({ sp: 0, ctl, from: 0, t0: 0 });
/** Where it is heading: its knob stands at zero. */
export const valveGoal = (v: Pick<Valve, 'sp' | 'ctl'>): number => (v.ctl ? v.sp : 0);
export const toward = (at: number, goal: number, ms: number): number => (at < goal ? Math.min(goal, at + ms * RATE) : Math.max(goal, at - ms * RATE));
export const valveAt = (v: Valve, now: number): number => toward(v.from, valveGoal(v), Math.max(0, now - v.t0));

/** Y1: 0 setpoint, 1 position, 2 who is in control, 3 status bits (0 closed, 1 fully open, 2 moving). */
export function valveRegs(sp: number, at: number, ctl: number): Map<number, number> {
  const pos = Math.round(at);
  const moving = Math.abs(at - valveGoal({ sp, ctl })) > 0.01;
  return new Map([[0, sp], [1, pos], [2, ctl], [3, Number(at <= 0) | (Number(at >= 1000) << 1) | (Number(moving) << 2)]]);
}

export interface Pump {
  run: number;
  /** 0 to 1. */
  speed: number;
  trip: number;
  /** Limit for “vacuum reached” in 0.1 mbar. */
  lim: number;
  /** Pressure in the chamber, mbar. */
  p: number;
}
/** P1, as on the wire (its manual counts from 1): 0 control, 1 status bits (0 running, 1 at full speed, 2 fault, 3 vacuum), 2 limit, 3 pressure, 4 speed. */
export function pumpRegs(p: Pump): Map<number, number> {
  const mbar = Math.round(p.p * 10);
  const on = p.run && !p.trip;
  return new Map([[0, p.run], [1, Number(Boolean(on)) | (Number(atSpeed(p)) << 1) | (Number(Boolean(p.trip)) << 2) | (Number(mbar < p.lim) << 3)], [2, p.lim], [3, mbar], [4, Math.round(p.speed * 1450)]]);
}
export const atSpeed = (p: Pick<Pump, 'speed'>): boolean => p.speed >= 0.9;

/** What may be written, and from where to where. Any other register can only be read, if it is there at all. */
export const WRITABLE: Record<string, Record<number, [min: number, max: number]>> = {
  valve: { 0: [0, 1000], 2: [0, 1] },
  pump: { 0: [0, 1], 2: [1, 10000] },
};
