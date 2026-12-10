import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import { legsValid, pinsOf } from '../circuit/rules';
import type { LightLevel, Part } from '../circuit/types';
import { breadboardToSchematic } from '../pcb/fromBreadboard';
import { LDR_OHMS, simulate } from '../sim/analyze';
import { CHALLENGES } from './challenges';
import { sandboxKit } from './sandbox';
import { Bench, wire } from './testBench';

const volts = (red: string, black = 'bn28'): MeterState => ({ ...newMeter(), mode: 'V', red: { hole: red }, black: { hole: black } });
const start = (id: string, meter: MeterState = volts('a1')): Bench => new Bench(CHALLENGES[id], (CHALLENGES[id].initial ?? []).map((p) => ({ ...p })), meter);
const res = (id: string, a: string, b: string, ohms: number): Part => ({ id, kind: 'resistor', label: id.toUpperCase(), legs: [a as HoleId, b as HoleId], ohms });
const pot = (id: string, a: string, b: string, ohms: number, pos: number): Part => ({ id, kind: 'pot', label: 'RV1', legs: [a as HoleId, b as HoleId], ohms, pos });
const ldr = (id: string, a: string, b: string, light: LightLevel = 'room'): Part => ({ id, kind: 'ldr', label: 'LDR1', legs: [a as HoleId, b as HoleId], light });
const add = (b: Bench, ...parts: Part[]): void => void b.act(() => b.circuit.parts.push(...parts));
const remove = (b: Bench, id: string): void => void b.act(() => b.circuit.parts.splice(b.circuit.parts.findIndex((p) => p.id === id), 1));
const probe = (b: Bench, red: string, black = 'bn28'): void => void b.act(() => Object.assign(b.meter!, { red: { hole: red }, black: { hole: black } }));
const set = (b: Bench, id: string, change: Partial<Part>): void => void b.act(() => Object.assign(b.part(id), change));
const hint = (b: Bench): string => b.def.hint(b.ctx()).text;

describe('pot and LDR parts', () => {
  it('a pot is two resistors meeting at the wiper', () => {
    const parts = [wire('w1', 'bp5', 'j5'), pot('rv', 'h5', 'h7', 10000, 0.25), wire('w2', 'j7', 'bn7')];
    expect(pinsOf(parts[1])).toEqual(['h5', 'h6', 'h7']);
    const sim = simulate({ battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts });
    // Pin 1 on +: a quarter of the track above the wiper, three quarters below.
    expect(sim.netVolts.get(sim.netlist.netOfHole('i6'))).toBeCloseTo(6.75, 2);
    expect(sim.current.get('rv')).toBeCloseTo(9 / 10000, 5);
  });

  it('a pot needs three free holes side by side', () => {
    const c = { battery: { volts: 9, rInternal: 0.5, plus: 'bp2' as HoleId, minus: 'bn3' as HoleId }, parts: [res('r1', 'h6', 'h10', 100)] };
    expect(legsValid(c, 'pot', ['h12', 'h14'])).toBe(true);
    expect(legsValid(c, 'pot', ['h4', 'h6'])).toBe(false);
    expect(legsValid(c, 'pot', ['h12', 'h15'])).toBe(false);
  });

  it('a pot turned to its end with the wiper on a rail burns out', () => {
    const parts = [wire('w1', 'bp5', 'j5'), pot('rv', 'h5', 'h7', 10000, 0), wire('w2', 'j6', 'bn6')];
    const sim = simulate({ battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts });
    expect(sim.newlyBurnt).toContain('rv');
  });

  it('an LDR follows the light', () => {
    for (const light of ['dark', 'dusk', 'room', 'torch'] as const) {
      const parts = [wire('w1', 'bp5', 'j5'), ldr('l', 'h5', 'h7', light), wire('w2', 'j7', 'bn7')];
      const sim = simulate({ battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts });
      expect(sim.current.get('l')! / (9 / LDR_OHMS[light])).toBeCloseTo(1, 2);
    }
  });

  it('both move to the PCB Maker with their own footprints, the wiper on pad 2', () => {
    const parts = [wire('w1', 'bp5', 'j5'), pot('rv', 'h5', 'h7', 10000, 0.5), ldr('l', 'g6', 'g9'), wire('w2', 'j9', 'bn9')];
    const sch = breadboardToSchematic({ battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts });
    const fps = sch.symbols.map((x) => x.fp);
    expect(fps).toContain('R_POT');
    expect(fps).toContain('R_LDR');
    expect(sch.symbols.find((x) => x.fp === 'R_POT')!.ref).toBe('RV1');
  });

  it('come into the sandbox once their challenges are met', () => {
    const kit = sandboxKit(['vd-pot', 'ls-dark', 'ls-dusk']);
    expect(kit.toolbox).toEqual(expect.arrayContaining([{ kind: 'pot', ohms: 10000 }, { kind: 'pot', ohms: 100000 }, { kind: 'ldr' }]));
  });
});

describe('Voltage Divider hex', () => {
  it('vd-half: two equal resistors, measured', () => {
    const b = start('vd-half');
    expect(hint(b)).toMatch(/Two resistors in series/);
    add(b, wire('w1', 'bp5', 'j5'), res('r1', 'h5', 'h10', 1000), res('r2', 'g10', 'g15', 2200), wire('w2', 'j15', 'bn15'));
    expect(b.goals()).toMatchObject({ divider: true, half: false });
    expect(hint(b)).toMatch(/6\.19 V.*Too high/);
    set(b, 'r2', { ohms: 1000 });
    expect(b.goals()).toMatchObject({ half: true, measured: false });
    probe(b, 'i10');
    expect(b.done()).toBe(true);
    expect(hint(b)).toMatch(/4\.50 V/);
  });

  it('vd-five: 1.2 kΩ over 1.5 kΩ', () => {
    const b = start('vd-five');
    add(b, wire('w1', 'bp5', 'j5'), res('r1', 'h5', 'h10', 1200), res('r2', 'g10', 'g15', 1500), wire('w2', 'j15', 'bn15'));
    probe(b, 'i10');
    expect(b.done()).toBe(true);
  });

  it('vd-pot: ends on the rails, the wiper at 1.5 V then 7.5 V', () => {
    const b = start('vd-pot');
    add(b, wire('w1', 'bp10', 'j10'), pot('rv', 'h10', 'h12', 10000, 0.5));
    expect(b.goals().ends).toBe(false);
    add(b, wire('w2', 'j12', 'bn12'));
    expect(b.goals().ends).toBe(true);
    probe(b, 'i11');
    expect(hint(b)).toMatch(/4\.50 V on the wiper.*towards the pin on −/);
    set(b, 'rv', { pos: 0.83 });
    expect(b.goals()).toMatchObject({ low: true, high: false });
    set(b, 'rv', { pos: 0.17 });
    expect(b.done()).toBe(true);
  });
});

describe('Light Sensor', () => {
  it('ls-dark: LDR at the bottom with 10 kΩ, covered and measured', () => {
    const b = start('ls-dark');
    add(b, wire('w1', 'bp5', 'j5'), res('r1', 'h5', 'h12', 1000000), ldr('l', 'g12', 'g14'), wire('w2', 'j14', 'bn14'));
    expect(b.goals()).toMatchObject({ dark: false });
    expect(hint(b)).toMatch(/Not enough swing|hardly moves/);
    set(b, 'r1', { ohms: 10000 });
    expect(b.goals()).toMatchObject({ dark: true, torch: true, measured: false });
    probe(b, 'i12');
    expect(b.goals().measured).toBe(false);
    expect(hint(b)).toMatch(/cover the LDR/);
    set(b, 'l', { light: 'dark' });
    expect(b.done()).toBe(true);
  });

  it('ls-dark: LDR on top is backwards', () => {
    const b = start('ls-dark');
    add(b, wire('w1', 'bp5', 'j5'), ldr('l', 'h5', 'h7'), res('r1', 'g7', 'g12', 10000), wire('w2', 'j12', 'bn12'));
    expect(b.goals().dark).toBe(false);
    expect(hint(b)).toMatch(/Backwards/);
  });

  it('ls-dusk: the pot as a 25 kΩ variable resistor on top', () => {
    const b = start('ls-dusk');
    add(b, wire('w1', 'bp8', 'j8'), pot('rv', 'h8', 'h10', 100000, 0.5), ldr('l', 'g9', 'g11'), wire('w2', 'j11', 'bn11'));
    expect(b.goals()).toMatchObject({ pot: true, dusk: false });
    expect(hint(b)).toMatch(/Too low: less resistance on top/);
    set(b, 'rv', { pos: 0.25 });
    expect(b.goals()).toMatchObject({ dusk: true, room: true, measured: false });
    probe(b, 'i9');
    set(b, 'l', { light: 'dusk' });
    expect(b.done()).toBe(true);
  });
});

describe('Loading', () => {
  it('ld-sag: 4.5 V bare, under 1 V with 1 kΩ, 4.3 V with 100 kΩ', () => {
    const b = start('ld-sag', volts('i12', 'bn14'));
    expect(b.goals()).toMatchObject({ bare: true, heavy: false });
    add(b, res('rl', 'f12', 'f17', 1000), wire('w9', 'j17', 'bn17'));
    expect(b.sim.meter!.value!).toBeCloseTo(0.75, 1);
    expect(b.goals().heavy).toBe(true);
    set(b, 'rl', { ohms: 100000 });
    expect(b.done()).toBe(true);
  });

  it('ld-sag: two loads at once do not count', () => {
    const b = start('ld-sag', volts('i12', 'bn14'));
    add(b, res('rl', 'f12', 'f17', 1000), wire('w9', 'j17', 'bn17'), res('rm', 'i12', 'i17', 100000));
    expect(b.goals().heavy).toBe(false);
  });

  it('ld-stiff: 100 Ω over 100 Ω holds; 220 Ω sags; 47 Ω runs hot', () => {
    const b = start('ld-stiff');
    expect(b.sim.newlyBurnt).toEqual([]);
    add(b, wire('w5', 'bp13', 'j13'), res('r1', 'i13', 'i20', 220), res('r2', 'g20', 'g26', 220), wire('w6', 'j26', 'bn26'));
    expect(b.goals()).toMatchObject({ loaded: false, unloaded: true });
    expect(hint(b)).toMatch(/too weak/);
    set(b, 'r1', { ohms: 47 });
    set(b, 'r2', { ohms: 47 });
    expect(b.goals()).toMatchObject({ loaded: true, unloaded: true, cool: false });
    set(b, 'r1', { ohms: 100 });
    set(b, 'r2', { ohms: 100 });
    expect(b.done()).toBe(true);
    remove(b, 'r2');
    expect(b.goals().unloaded).toBe(false);
  });
});

describe('every new challenge', () => {
  it('starts clean, with a hint', () => {
    for (const id of ['vd-half', 'vd-five', 'vd-pot', 'ls-dark', 'ls-dusk', 'ld-sag', 'ld-stiff']) {
      const b = start(id);
      expect(b.sim.newlyBurnt, id).toEqual([]);
      expect(b.sim.short, id).toBe(false);
      expect(b.done(), id).toBe(false);
      expect(hint(b).length, id).toBeGreaterThan(10);
    }
  });
});
