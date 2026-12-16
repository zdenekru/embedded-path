import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { CHALLENGES, type ChallengeDef, type GoalCtx } from './challenges';

let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const led = (anode: HoleId, cathode: HoleId, ledColor: Part['ledColor'] = 'red'): Part => ({ id: `d${++n}`, kind: 'led', label: 'D', legs: [anode, cathode], ledColor });
const btn = (a: HoleId, b: HoleId, closed: boolean): Part => ({ id: `b${++n}`, kind: 'button', label: 'PB', legs: [a, b], closed });
const pnp = (e: HoleId, c: HoleId): Part => ({ id: `q${++n}`, kind: 'pnp', label: 'Q', legs: [e, c] });
const npn = (e: HoleId, c: HoleId): Part => ({ id: `q${++n}`, kind: 'npn', label: 'Q', legs: [e, c] });
const clone = (parts: Part[]): Part[] => parts.map((p) => ({ ...p }));
const probes = (red: HoleId, black: HoleId): MeterState => ({ ...newMeter(), mode: 'V', red: { hole: red }, black: { hole: black } });

function goals(def: ChallengeDef, parts: Part[], meter: MeterState | null = null, latched?: Set<string>): Record<string, boolean> {
  const circuit: Circuit = { battery: def.battery, parts };
  const sim = simulate(circuit, meter);
  for (const id of sim.newlyBurnt) parts.find((p) => p.id === id)!.burnt = true;
  const ctx: GoalCtx = { sim, circuit, meter, reading: sim.meter, burntCount: sim.newlyBurnt.length, latched };
  expect(def.hint(ctx).text.length).toBeGreaterThan(0);
  return Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
}
const allMet = (r: Record<string, boolean>): boolean => Object.values(r).every(Boolean);

describe('PNP transistor', () => {
  it('switches on with its base pulled below the emitter, mirrored numbers', () => {
    const parts = [pnp('f10', 'f12'), wire('j10', 'bp10'), res(10000, 'h11', 'h15'), wire('j15', 'bn15'), res(470, 'h12', 'h16'), led('g16', 'g17'), wire('j17', 'bn17')];
    const sim = simulate({ battery: CHALLENGES['pnp-switch'].battery, parts });
    const q = sim.transistors.get(parts[0].id)!;
    expect(q.region).toBe('saturated');
    expect(q.ic).toBeGreaterThan(0.01);
    expect(q.vbe).toBeGreaterThan(0.6);
    expect(sim.led.get(parts[5].id)).toBe('lit');
  });
});

describe('PNP Transistors', () => {
  const switchBoard = (held: boolean): Part[] => [
    pnp('f10', 'f12'), wire('j10', 'bp10'), res(10000, 'h11', 'h15'), btn('g15', 'g18', held), wire('j18', 'bn18'),
    res(470, 'h12', 'h16'), led('g16', 'g17'), wire('j17', 'bn17'),
  ];

  it('PNP-0-1: the button pulls the base down and the LED lights', () => {
    expect(allMet(goals(CHALLENGES['pnp-switch'], switchBoard(true)))).toBe(true);
    // Collector on + (upside down) does not count.
    const wrong = [pnp('f12', 'f10'), wire('j10', 'bp10'), res(10000, 'h11', 'h15'), btn('g15', 'g18', true), wire('j18', 'bn18'), res(470, 'h12', 'h16'), led('g16', 'g17'), wire('j17', 'bn17')];
    expect(goals(CHALLENGES['pnp-switch'], wrong).tiny).toBe(false);
  });

  it('PNP-0-2: −0.7 V on the base, just under 0 V on the collector, the base 8.3 V above −', () => {
    const def = CHALLENGES['pnp-volts'];
    expect(goals(def, clone(def.initial!), probes('i21', 'i20')).vbe).toBe(true);
    expect(goals(def, clone(def.initial!), probes('i22', 'i20')).vce).toBe(true);
    expect(goals(def, clone(def.initial!), probes('i21', 'bn30')).vbase).toBe(true);
    // The other way round reads +0.7 V: not it.
    expect(goals(def, clone(def.initial!), probes('i20', 'i21')).vbe).toBe(false);
  });

  it('PNP-0-3: NPN pulls the PNP base, the LED keeps its ground, pull-up fitted', () => {
    const def = CHALLENGES['pnp-pair'];
    const board = (held: boolean, pullUp: boolean): Part[] => [
      npn('f20', 'f22'), wire('j20', 'bn20'), btn('g14', 'g17', held), wire('j14', 'bp14'), res(10000, 'h17', 'h21'),
      pnp('f5', 'f7'), wire('j5', 'bp5'), res(10000, 'i6', 'i22'), ...(pullUp ? [res(10000, 'g6', 'g5')] : []),
      res(470, 'h7', 'h11'), led('g11', 'g12'), wire('j12', 'bn12'),
    ];
    expect(allMet(goals(def, board(true, true)))).toBe(true);
    expect(goals(def, board(true, false)).pullup).toBe(false);
    const free = goals(def, board(false, true));
    expect(free.on).toBe(false);
    expect(free.control).toBe(true);
  });

  it('PNP-1: an NPN on top never saturates; a PNP does', () => {
    const def = CHALLENGES['hs-motor'];
    const withNpn = [...clone(def.initial!), npn('f12', 'f14'), wire('j14', 'bp14'), wire('i12', 'i17'), btn('g5', 'g8', true), wire('j5', 'bp5'), res(1000, 'h8', 'h13')];
    const a = goals(def, withNpn);
    expect(a.npn).toBe(true);
    expect(a.pnp).toBe(false);
    const withPnp = (held: boolean): Part[] => [...clone(def.initial!), pnp('f12', 'f14'), wire('j12', 'bp12'), wire('i14', 'i17'), res(1000, 'h13', 'h8'), btn('g8', 'g5', held), wire('j5', 'bn5')];
    const b = goals(def, withPnp(true));
    expect(b.pnp && b.stops && b.noburnt).toBe(true);
    expect(goals(def, withPnp(false)).stops).toBe(true);
  });

  it('PNP-2: push-pull drives one LED or the other', () => {
    const def = CHALLENGES['pp-swing'];
    const board = (onB: boolean): Part[] => [
      npn('f10', 'f12'), wire('j12', 'bp12'), pnp('f14', 'f16'), wire('j16', 'bn16'), wire('i10', 'i14'), wire('h11', 'h15'),
      { id: 'sw', kind: 'spdt', label: 'S1', legs: ['f20', 'f22'], closed: onB }, wire('j20', 'bp20'), wire('j22', 'bn22'), res(1000, 'g11', 'g21'),
      res(470, 'h10', 'h6'), led('g6', 'g7', 'red'), wire('j7', 'bn7'),
      wire('bp25', 'j25'), res(470, 'h25', 'h28'), led('g28', 'g29', 'green'), wire('i29', 'j10'),
    ];
    const up = goals(def, board(false));
    expect(up.push && up.both && up.noburnt).toBe(true);
    expect(up.pull).toBe(false);
    const down = goals(def, board(true));
    expect(down.pull && down.both).toBe(true);
  });

  it('PNP-3: the mirror copies R1’s current into 220 Ω and 470 Ω loads, not 1 kΩ', () => {
    const def = CHALLENGES['cm-copy'];
    const board = (ohms: number): Part[] => [...clone(def.initial!), pnp('f20', 'f22'), wire('j20', 'bp20'), wire('i21', 'i11'), res(ohms, 'h22', 'h26'), led('g26', 'g27'), wire('j27', 'bn27')];
    const small = goals(def, board(220));
    expect(small.copy && small.small && small.noburnt).toBe(true);
    expect(goals(def, board(470)).big).toBe(true);
    expect(goals(def, board(1000)).copy).toBe(false);
    // Q1 alone: nothing to copy into.
    expect(goals(def, clone(def.initial!)).copy).toBe(false);
  });
});
