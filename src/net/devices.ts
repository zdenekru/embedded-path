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

/** Y1: 0 setpoint, 1 position, 2 who is in control, 3 status bits (0 closed, 1 fully open, 2 moving); with a watchdog also 4: seconds of silence before it shuts. */
export function valveRegs(sp: number, at: number, ctl: number, dog?: number): Map<number, number> {
  const pos = Math.round(at);
  const moving = Math.abs(at - valveGoal({ sp, ctl })) > 0.01;
  return new Map([[0, sp], [1, pos], [2, ctl], [3, Number(at <= 0) | (Number(at >= 1000) << 1) | (Number(moving) << 2)], ...(dog === undefined ? [] : [[4, dog] as [number, number]])]);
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
  /** Seconds of silence after which it stops by itself, 0 never. Left out: this pump has no such register. */
  dog?: number;
}
/** P1, as on the wire (its manual counts from 1): 0 control, 1 status bits (0 running, 1 at full speed, 2 fault, 3 vacuum), 2 limit, 3 pressure, 4 speed. */
export function pumpRegs(p: Pump): Map<number, number> {
  const mbar = Math.round(p.p * 10);
  const on = p.run && !p.trip;
  return new Map([[0, p.run], [1, Number(Boolean(on)) | (Number(atSpeed(p)) << 1) | (Number(Boolean(p.trip)) << 2) | (Number(mbar < p.lim) << 3)], [2, p.lim], [3, mbar], [4, Math.round(p.speed * 1450)], ...(p.dog === undefined ? [] : [[5, p.dog] as [number, number]])]);
}
export const atSpeed = (p: Pick<Pump, 'speed'>): boolean => p.speed >= 0.9;

/** What may be written, and from where to where. Any other register can only be read, if it is there at all. */
export const WRITABLE: Record<string, Record<number, [min: number, max: number]>> = {
  valve: { 0: [0, 1000], 2: [0, 1], 4: [0, 60] },
  pump: { 0: [0, 1], 2: [1, 10000], 5: [0, 60] },
  comp: { 4: [40, 100], 5: [1, 20], 7: [0, 254] },
};

/** Compressor C2, as it was last told; the rest follows from the time. */
export interface Comp {
  /** Pressure it keeps, 0.1 bar. */
  sp: number;
  /** Last number of the address that gave the last order, 0 nobody yet. */
  by: number;
  /** The only address it takes orders from (last number), 0 anyone. */
  only: number;
  /** When the last order came. */
  t: number;
}
export const freshComp = (): Comp => ({ sp: 60, by: 0, only: 0, t: 0 });
/** The control room's station OP1 repeats its order this often; its address ends in 20 and it wants 8 bar. */
export const RIVAL = { ms: 1500, by: 20, sp: 80 };
/** C2 as it is now; `rival`: OP1 can reach it. */
export const compNow = (c: Comp, now: number, rival: boolean): Comp => (rival && (!c.only || c.only === RIVAL.by) && now - c.t > RIVAL.ms ? { ...c, sp: RIVAL.sp, by: RIVAL.by } : c);
/** C2: 0 pressure 0.01 bar, 1 oil 0.1 °C, 2 hours to its service, 3 status bits (0 running, 1 making air, 2 service soon), 4 pressure to keep, 5 raise it by, 6 who ordered last, 7 whose orders it takes. */
export function compRegs(c: Comp, w: { oil: number; hours: number }, now: number): Map<number, number> {
  const p = c.sp * 10 + Math.round(12 * Math.sin(now / 1900));
  return new Map([[0, p], [1, w.oil + Math.round(3 * Math.sin(now / 7000))], [2, w.hours], [3, 1 | (Number(p < c.sp * 10) << 1) | (Number(w.hours < 200) << 2)], [4, c.sp], [5, 0], [6, c.by], [7, c.only]]);
}
