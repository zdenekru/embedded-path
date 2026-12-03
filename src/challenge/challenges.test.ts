import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { CHALLENGES, type ChallengeDef, type GoalCtx } from './challenges';

const BATTERY = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const led = (anode: HoleId, cathode: HoleId): Part => ({ id: `d${++n}`, kind: 'led', label: 'D', legs: [anode, cathode] });
const sw = (a: HoleId, b: HoleId, closed = false): Part => ({ id: `s${++n}`, kind: 'switch', label: 'S', legs: [a, b], closed });
const btn = (a: HoleId, b: HoleId, closed = false): Part => ({ id: `b${++n}`, kind: 'button', label: 'PB', legs: [a, b], closed });

function goals(def: ChallengeDef, parts: Part[]): Record<string, boolean> {
  const circuit: Circuit = { battery: BATTERY, parts };
  const sim = simulate(circuit);
  for (const id of sim.newlyBurnt) parts.find((p) => p.id === id)!.burnt = true;
  const ctx: GoalCtx = { sim, circuit, meter: null, reading: null, burntCount: sim.newlyBurnt.length };
  return Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
}
const allMet = (r: Record<string, boolean>): boolean => Object.values(r).every(Boolean);

describe('Series & Parallel', () => {
  it('two 220 Ω in series light the LED safely; one burns it', () => {
    const ok = [wire('bp5', 'j5'), res(220, 'h5', 'h9'), res(220, 'g9', 'g13'), led('f13', 'f14'), wire('j14', 'bn14')];
    expect(allMet(goals(CHALLENGES['sp-series'], ok))).toBe(true);
    const one = [wire('bp5', 'j5'), res(220, 'h5', 'h9'), led('f9', 'f10'), wire('j10', 'bn10')];
    expect(allMet(goals(CHALLENGES['sp-series'], one))).toBe(false);
  });

  it('two 1 kΩ in parallel are bright enough; one is too dim', () => {
    const one = [wire('bp5', 'j5'), res(1000, 'h5', 'h9'), led('f9', 'f10'), wire('j10', 'bn10')];
    expect(goals(CHALLENGES['sp-parallel'], one).bright).toBe(false);
    const two = [wire('bp5', 'j5'), res(1000, 'h5', 'h9'), res(1000, 'g5', 'g9'), led('f9', 'f10'), wire('j10', 'bn10')];
    expect(allMet(goals(CHALLENGES['sp-parallel'], two))).toBe(true);
  });

  it('two LEDs in series on one 330 Ω', () => {
    const parts = [wire('bp5', 'j5'), res(330, 'h5', 'h9'), led('f9', 'f10'), led('g10', 'g11'), wire('j11', 'bn11')];
    expect(allMet(goals(CHALLENGES['sp-led-chain'], parts))).toBe(true);
  });

  it('three LEDs: 1 kΩ branches fit the budget, 470 Ω branches do not', () => {
    const branches = (ohms: number): Part[] =>
      [5, 12, 19].flatMap((c) => [wire(`bp${c}` as HoleId, `j${c}` as HoleId), res(ohms, `h${c}`, `h${c + 4}`), led(`f${c + 4}`, `f${c + 5}`), wire(`j${c + 5}`, `bn${c + 5}`)]);
    expect(allMet(goals(CHALLENGES['sp-three-leds'], branches(1000)))).toBe(true);
    const r = goals(CHALLENGES['sp-three-leds'], branches(470));
    expect(r.three && r.safe && !r.budget).toBe(true);
  });
});

describe('Switches', () => {
  const loop = (control: Part[], end: string = 'f13'): Part[] => [
    wire('bp5', 'j5'),
    res(470, 'h5', 'h9'),
    led('f9', 'f10'),
    ...control,
    wire(`j${end.slice(1)}` as HoleId, `bn${end.slice(1)}` as HoleId),
  ];

  it('a closed switch conducts, an open one does not', () => {
    const on = simulate({ battery: BATTERY, parts: loop([sw('g10', 'g12', true)], 'f12') });
    const off = simulate({ battery: BATTERY, parts: loop([sw('g10', 'g12', false)], 'f12') });
    expect(on.batteryCurrent).toBeGreaterThan(0.01);
    expect(Math.abs(off.batteryCurrent)).toBeLessThan(1e-6);
  });

  it('light switch in series works; switch beside the loop does not', () => {
    expect(allMet(goals(CHALLENGES['sw-light'], loop([sw('g10', 'g12', true)], 'f12')))).toBe(true);
    // Switch parked elsewhere, LED wired straight to −: lit regardless of the switch.
    const bypass = [wire('bp5', 'j5'), res(470, 'h5', 'h9'), led('f9', 'f10'), wire('j10', 'bn10'), sw('c20', 'c22', true)];
    expect(goals(CHALLENGES['sw-light'], bypass).control).toBe(false);
  });

  it('doorbell: lit only while held', () => {
    const r = goals(CHALLENGES['sw-doorbell'], loop([btn('g10', 'g12', true)], 'f12'));
    expect(r.control && r.press).toBe(true);
  });

  it('two buttons in parallel make OR, in series AND', () => {
    const parallel = loop([btn('g10', 'g12'), btn('h10', 'h12', true)], 'f12');
    expect(allMet(goals(CHALLENGES['sw-either'], parallel))).toBe(true);
    const series = loop([btn('g10', 'g12'), btn('h12', 'h14')], 'f14');
    expect(goals(CHALLENGES['sw-either'], series).or).toBe(false);
  });

  it('switch and button in series make AND', () => {
    const parts = loop([sw('g10', 'g12', true), btn('h12', 'h14', true)], 'f14');
    expect(allMet(goals(CHALLENGES['sw-armed'], parts))).toBe(true);
    const parallel = loop([sw('g10', 'g12', true), btn('h10', 'h12')], 'f12');
    expect(goals(CHALLENGES['sw-armed'], parallel).and).toBe(false);
  });
});
