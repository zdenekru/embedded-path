import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter } from '../circuit/meter';
import type { Battery, LedColor, Part } from '../circuit/types';
import { pressSupply, simulate, stepSupplyLimit, stepSupplyVolts } from '../sim/analyze';
import { CHALLENGES, labSupply } from './challenges';
import { readSandboxProject, sandboxKit } from './sandbox';
import { Bench, wire } from './testBench';

const h = (x: string): HoleId => x as HoleId;
const start = (id: string): Bench => new Bench(CHALLENGES[id], (CHALLENGES[id].initial ?? []).map((p) => ({ ...p })), CHALLENGES[id].meter ? newMeter() : null);
/** An LED straight across the rails: + rail → column 12 → LED → column 13 → − rail. */
const ledOnRails = (color: LedColor = 'red', id = 'd1'): Part[] => [wire(`${id}w1`, h('bp12'), h('j12')), { id, kind: 'led', label: id.toUpperCase(), legs: [h('f12'), h('f13')], ledColor: color }, wire(`${id}w2`, h('j13'), h('bn13'))];
const lampOnRails = (): Part[] => [wire('lw1', h('bp12'), h('j12')), { id: 'la1', kind: 'lamp', label: 'LA1', legs: [h('f12'), h('f16')] }, wire('lw2', h('j16'), h('bn16'))];
const press = (b: Bench, cmd: string, times = 1): void => {
  for (let k = 0; k < times; k++) b.act(() => (b.circuit.battery = pressSupply(b.circuit.battery, cmd)));
};
const add = (b: Bench, ...parts: Part[]): void => void b.act(() => b.circuit.parts.push(...parts));
const remove = (b: Bench, ...ids: string[]): void => void b.act(() => b.circuit.parts.splice(0, b.circuit.parts.length, ...b.circuit.parts.filter((p) => !ids.includes(p.id))));
const hint = (b: Bench): string => b.def.hint(b.ctx()).text;

describe('lab supply model', () => {
  const run = (battery: Battery, parts: Part[]) => simulate({ battery, parts });

  it('holds its voltage while the load takes less than the limit (CV)', () => {
    const s = run(labSupply(9, 0.1, true), [wire('w1', h('bp12'), h('j12')), { id: 'r1', kind: 'resistor', label: 'R1', legs: [h('f12'), h('f16')], ohms: 1000 }, wire('w2', h('j16'), h('bn16'))]);
    expect(s.supply!.mode).toBe('cv');
    expect(s.supply!.v).toBeCloseTo(9, 2);
    expect(s.supply!.i).toBeCloseTo(0.009, 4);
  });

  it('holds the limit and lets the voltage fall when the load wants more (CC)', () => {
    const s = run(labSupply(5, 0.015, true), ledOnRails());
    expect(s.supply!.mode).toBe('cc');
    expect(s.supply!.i).toBeCloseTo(0.015, 4);
    expect(s.supply!.v).toBeGreaterThan(1.8);
    expect(s.supply!.v).toBeLessThan(2.1);
    expect(s.led.get('d1')).toBe('lit');
    expect(s.newlyBurnt).toEqual([]);
  });

  it('burns an LED with a limit far above what it takes', () => {
    expect(run(labSupply(5, 1, true), ledOnRails()).newlyBurnt).toEqual(['d1']);
  });

  it('a short is no short circuit: CC at 0 V', () => {
    const s = run(labSupply(9, 0.1, true), [wire('w1', h('bp20'), h('bn20'))]);
    expect(s.short).toBe(false);
    expect(s.supply!.mode).toBe('cc');
    expect(s.supply!.v).toBeLessThan(0.01);
    expect(s.supply!.i).toBeCloseTo(0.1, 4);
  });

  it('gives nothing with OUT off', () => {
    const s = run(labSupply(9, 0.1, false), ledOnRails());
    expect(s.supply).toEqual({ mode: 'off', v: 0, i: 0 });
    expect(s.led.get('d1')).toBe('off');
  });

  it('steps volts within 0–30 V and the limit through its list', () => {
    expect(stepSupplyVolts(0, -1)).toBe(0);
    expect(stepSupplyVolts(29.5, 1)).toBe(30);
    expect(stepSupplyVolts(1.9, 0.1)).toBe(2);
    expect(stepSupplyLimit(0.015, 1)).toBe(0.02);
    expect(stepSupplyLimit(3, 1)).toBe(3);
    expect(stepSupplyLimit(0.001, -1)).toBe(0.001);
    expect(stepSupplyLimit(0.04, 0)).toBe(0.05);
    expect(pressSupply(labSupply(5, 0.1), 'psu:out').supply!.on).toBe(true);
  });
});

describe('Lab Supply challenges', () => {
  it('Five volts, please: set, switch on, measure', () => {
    const b = start('psu-set');
    expect(b.done()).toBe(false);
    press(b, 'psu:v:+1', 5);
    expect(b.goals().set).toBe(true);
    expect(b.goals().on).toBe(false);
    expect(hint(b)).toMatch(/OUT/);
    press(b, 'psu:out');
    expect(b.goals().on).toBe(true);
    b.act(() => Object.assign(b.meter!, { mode: 'V', red: { hole: h('bn20') }, black: { hole: h('bp20') } }));
    expect(b.goals().measured).toBe(false);
    expect(hint(b)).toMatch(/wrong way round/);
    b.act(() => Object.assign(b.meter!, { red: { hole: h('bp20') }, black: { hole: h('bn20') } }));
    expect(b.done()).toBe(true);
  });

  it('The limit is a fuse: 1 A burns the LED, 20 mA keeps it in CC', () => {
    const wrong = start('psu-limit');
    add(wrong, ...ledOnRails());
    press(wrong, 'psu:out');
    expect(wrong.part('d1').burnt).toBe(true);
    expect(hint(wrong)).toMatch(/burned out/);
    expect(wrong.goals().lit).toBe(false);

    const b = start('psu-limit');
    add(b, ...ledOnRails());
    expect(hint(b)).toMatch(/far more than an LED/);
    press(b, 'psu:i:-1', 6);
    expect(b.circuit.battery.supply!.limitA).toBe(0.02);
    press(b, 'psu:out');
    expect(b.part('d1').burnt).toBeFalsy();
    expect(b.sim.supply!.mode).toBe('cc');
    expect(b.done()).toBe(true);
  });

  it('Short it on purpose: CC at 0 V, then back to CV', () => {
    const b = start('psu-short');
    expect(b.sim.supply!.mode).toBe('cv');
    expect(b.goals().short).toBe(false);
    add(b, wire('ws', h('bp25'), h('bn25')));
    expect(b.goals().short).toBe(true);
    expect(b.goals().back).toBe(false);
    expect(b.circuit.parts.some((p) => p.burnt)).toBe(false);
    remove(b, 'ws');
    expect(b.done()).toBe(true);
  });

  it('Find the knee by hand: red near 2 V, green near 2.9 V, in CV', () => {
    const b = start('psu-knee');
    add(b, ...ledOnRails('red'));
    press(b, 'psu:v:+1', 1);
    press(b, 'psu:v:+0.1', 9);
    expect(b.goals().red).toBe(false);
    press(b, 'psu:v:+0.1');
    expect(b.circuit.battery.volts).toBe(2);
    expect(b.goals().red).toBe(true);
    remove(b, 'd1');
    add(b, ...ledOnRails('green', 'd2'));
    expect(b.sim.supply!.mode).toBe('cv');
    expect(b.sim.supply!.i).toBeLessThan(0.001);
    expect(b.goals().green).toBe(false);
    press(b, 'psu:v:+0.1', 9);
    expect(b.circuit.battery.volts).toBe(2.9);
    expect(b.done()).toBe(true);
  });

  it('Not enough to light: CC at 20 mA, then CV with a limit of 100 mA or less', () => {
    const big = start('psu-lamp');
    big.act(() => (big.circuit.battery = labSupply(6, 3, true)));
    add(big, ...lampOnRails());
    expect(big.sim.supply!.mode).toBe('cv');
    expect(hint(big)).toMatch(/no safety net/);
    expect(big.goals().full).toBe(false);

    const b = start('psu-lamp');
    add(b, ...lampOnRails());
    expect(b.goals().held).toBe(true);
    expect(b.sim.supply!.v).toBeLessThan(1.5);
    press(b, 'psu:i:+1', 2);
    expect(b.circuit.battery.supply!.limitA).toBe(0.05);
    expect(b.done()).toBe(true);
  });

  it('puts the lab supply in the sandbox once met, and reads it back from a project', () => {
    expect(sandboxKit(['measure-battery']).supply).toBe(false);
    const kit = sandboxKit(['psu-set']);
    expect(kit.supply).toBe(true);
    const back = readSandboxProject({ battery: { ...labSupply(12.3, 0.2, true) }, parts: [] }, kit);
    expect(back.save.battery.supply).toEqual({ limitA: 0.2, on: true });
    expect(back.save.battery.volts).toBe(12.3);
    const without = readSandboxProject({ battery: { ...labSupply(12.3, 0.2, true) }, parts: [] }, sandboxKit(['measure-battery']));
    expect(without.save.battery.supply).toBeUndefined();
    expect(without.skipped.empty).toBe(false);
  });
});
