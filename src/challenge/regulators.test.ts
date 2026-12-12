import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterMode, type MeterState } from '../circuit/meter';
import type { Part, RegModel } from '../circuit/types';
import { breadboardToSchematic } from '../pcb/fromBreadboard';
import { simulate } from '../sim/analyze';
import { CHALLENGES } from './challenges';
import { sandboxKit } from './sandbox';
import { Bench, wire } from './testBench';

const BAT = { volts: 9, rInternal: 0.5, plus: 'bp2' as HoleId, minus: 'bn3' as HoleId };
const start = (id: string): Bench => new Bench(CHALLENGES[id], (CHALLENGES[id].initial ?? []).map((p) => ({ ...p })), newMeter());
const h = (x: string): HoleId => x as HoleId;
const res = (id: string, a: string, b: string, ohms: number): Part => ({ id, kind: 'resistor', label: id.toUpperCase(), legs: [h(a), h(b)], ohms });
const led = (id: string, a: string, b: string): Part => ({ id, kind: 'led', label: id.toUpperCase(), legs: [h(a), h(b)], ledColor: 'red' });
const lamp = (id: string, a: string, b: string): Part => ({ id, kind: 'lamp', label: id.toUpperCase(), legs: [h(a), h(b)] });
const reg = (id: string, a: string, b: string, model: RegModel = 'LM7805'): Part => ({ id, kind: 'reg', label: id.toUpperCase(), legs: [h(a), h(b)], model });
const pot = (id: string, a: string, b: string, ohms: number, pos: number): Part => ({ id, kind: 'pot', label: id.toUpperCase(), legs: [h(a), h(b)], ohms, pos });
const add = (b: Bench, ...parts: Part[]): void => void b.act(() => b.circuit.parts.push(...parts));
const probe = (b: Bench, red: string, black: string, mode: MeterMode = 'V'): void => void b.act(() => Object.assign(b.meter!, { mode, red: { hole: red }, black: { hole: black } }));
const set = (b: Bench, id: string, change: Partial<Part>): void => void b.act(() => Object.assign(b.part(id), change));
const hint = (b: Bench): string => b.def.hint(b.ctx()).text;
const volts = (b: Bench, hole: string): number => {
  const m: MeterState = { ...newMeter(), mode: 'V', red: { hole: hole as HoleId }, black: { hole: 'bn28' as HoleId } };
  return simulate(b.circuit, m).meter!.value ?? 0;
};

describe('regulator model', () => {
  const five = (vin: number, load: Part[]): ReturnType<typeof simulate> =>
    simulate({ battery: { ...BAT, volts: vin }, parts: [wire('w1', h('bp10'), h('j10')), reg('u1', 'g10', 'g12'), wire('w2', h('j11'), h('bn11')), ...load] });

  it('an LM7805 holds 5 V from 9 V or 15 V, with or without a load', () => {
    for (const vin of [9, 15]) {
      for (const load of [[], [res('r', 'h12', 'h16', 100), wire('w3', h('j16'), h('bn16'))]]) {
        const s = five(vin, load);
        const out = s.netVolts.get(s.netlist.netOfHole(h('i12')))!;
        expect(out, `${vin} V`).toBeCloseTo(5, 2);
        expect(s.regs.get('u1')!.mode).toBe('reg');
      }
    }
  });

  it('below 7 V in it drops out: the output follows 2 V below the input', () => {
    const s = five(6, [res('r', 'h12', 'h16', 1000), wire('w3', h('j16'), h('bn16'))]);
    expect(s.regs.get('u1')!.mode).toBe('drop');
    expect(s.netVolts.get(s.netlist.netOfHole(h('i12')))!).toBeCloseTo(4, 1);
  });

  it('turned the wrong way round (OUT on +) it does not regulate', () => {
    const s = simulate({ battery: BAT, parts: [wire('w1', h('bp12'), h('j12')), reg('u1', 'g10', 'g12'), wire('w2', h('j11'), h('bn11')), res('r', 'h10', 'h16', 1000), wire('w3', h('j16'), h('bn16'))] });
    expect(s.netVolts.get(s.netlist.netOfHole(h('i10')))!).not.toBeCloseTo(5, 1);
  });

  it('an LM317 sets 1.25 V · (1 + R2 / R1)', () => {
    const s = simulate({
      battery: { ...BAT, volts: 12 },
      parts: [reg('u1', 'g10', 'g12', 'LM317'), wire('w1', h('bp12'), h('j12')), res('r1', 'h11', 'h15', 240), wire('w2', h('i10'), h('i15')), res('r2', 'f15', 'f20', 720), wire('w3', h('j20'), h('bn20'))],
    });
    expect(s.netVolts.get(s.netlist.netOfHole(h('j11')))!).toBeCloseTo(1.25 * 4 + 50e-6 * 720, 2);
  });

  it('moves to the PCB Maker as U1 on a TO-220', () => {
    const sch = breadboardToSchematic({ battery: BAT, parts: [wire('w1', h('bp10'), h('j10')), reg('u1', 'g10', 'g12'), wire('w2', h('j11'), h('bn11'))] });
    const sym = sch.symbols.find((x) => x.fp === 'U_7805')!;
    expect(sym.ref).toBe('U1');
  });

  it('comes into the sandbox, with the heatsink, once its challenges are met', () => {
    const kit = sandboxKit(['rg-five', 'adj-set', 'heat-sink']);
    expect(kit.toolbox).toEqual(expect.arrayContaining([{ kind: 'reg', model: 'LM7805' }, { kind: 'reg', model: 'LM317' }]));
    expect(kit.heatsink).toBe(true);
  });
});

describe('Regulators hex', () => {
  it('rg-five: wired, measured, then measured again with an LED on it', () => {
    const b = start('rg-five');
    add(b, reg('u1', 'g10', 'g12'));
    expect(hint(b)).toMatch(/IN \(left leg\)/);
    add(b, wire('w1', h('bp10'), h('j10')), wire('w2', h('j11'), h('bn11')));
    expect(b.goals().wired).toBe(true);
    probe(b, 'i12', 'bn20');
    expect(b.goals()).toMatchObject({ measured: true, loaded: false });
    expect(hint(b)).toMatch(/nothing takes current/);
    add(b, led('l1', 'f12', 'f13'), res('r1', 'h13', 'h17', 470), wire('w3', h('j17'), h('bn17')));
    expect(b.done()).toBe(true);
  });

  it('rg-five: OUT on the + rail is called out', () => {
    const b = start('rg-five');
    add(b, reg('u1', 'g10', 'g12'), wire('w1', h('bp12'), h('j12')), wire('w2', h('j11'), h('bn11')));
    expect(b.goals().wired).toBe(false);
    expect(hint(b)).toMatch(/OUT is on the \+ rail/);
  });

  it('rg-dropout: 470 Ω keeps 5 V, 220 Ω sags, and IN is under 7 V', () => {
    const b = start('rg-dropout');
    add(b, res('r2', 'i12', 'i20', 470), wire('w9', h('j20'), h('bn20')));
    probe(b, 'j12', 'bn30');
    expect(b.goals().ok).toBe(true);
    set(b, 'r2', { ohms: 220 });
    expect(b.sim.regs.get('u1')!.mode).toBe('drop');
    expect(b.goals().sag).toBe(true);
    expect(hint(b)).toMatch(/Measure IN/);
    probe(b, 'i10', 'bn30');
    expect(b.done()).toBe(true);
  });

  it('rg-mains: the regulator after the capacitor gives a flat 5 V on the scope', () => {
    const b = start('rg-mains');
    add(b, reg('u1', 'd20', 'd22'));
    b.run(0.5);
    expect(hint(b)).toMatch(/load from OUT/);
    add(b, led('l1', 'b22', 'b23'), res('r1', 'e23', 'e21', 470));
    b.run(0.5);
    probe(b, 'a22', 'b21');
    b.run(0.2);
    expect(Math.min(...b.sim.scope!)).toBeGreaterThan(4.9);
    expect(b.done()).toBe(true);
  });

  it('rg-mains: without the capacitor the output dips with every half-wave', () => {
    const b = start('rg-mains');
    b.act(() => b.circuit.parts.splice(b.circuit.parts.findIndex((p) => p.id === 'c1'), 1));
    add(b, reg('u1', 'd20', 'd22'), led('l1', 'b22', 'b23'), res('r1', 'e23', 'e21', 470));
    probe(b, 'a22', 'b21');
    b.run(0.3);
    expect(Math.min(...b.sim.scope!)).toBeLessThan(4);
    expect(b.goals().flat).toBe(false);
  });
});

describe('LM317', () => {
  const adjBuild = (r1: number, r2: Part): Part[] => [reg('u1', 'g10', 'g12', 'LM317'), wire('w1', h('bp12'), h('j12')), res('r1', 'h11', 'h15', r1), wire('w2', h('i10'), h('i15')), r2];

  it('adj-set: 330 and 560 give 3.4 V; 220 and 560 are too much', () => {
    const b = start('adj-set');
    add(b, ...adjBuild(220, res('r2', 'f15', 'f20', 560)), wire('w3', h('j20'), h('bn20')));
    expect(b.goals().adj).toBe(true);
    probe(b, 'j11', 'bn30');
    expect(b.goals().v33).toBe(false);
    expect(hint(b)).toMatch(/Less R2 or more R1/);
    set(b, 'r1', { ohms: 330 });
    expect(b.done()).toBe(true);
  });

  it('adj-set: ADJ straight on − is not the circuit', () => {
    const b = start('adj-set');
    add(b, reg('u1', 'g10', 'g12', 'LM317'), wire('w1', h('bp12'), h('j12')), wire('w2', h('j10'), h('bn10')));
    expect(b.goals().adj).toBe(false);
  });

  it('adj-knob: the pot turned to 3 V, then to 9 V', () => {
    const b = start('adj-knob');
    add(b, ...adjBuild(1000, pot('rv1', 'f15', 'f17', 10000, 0.135)), wire('w3', h('j16'), h('bn16')));
    probe(b, 'j11', 'bn30');
    expect(b.goals()).toMatchObject({ low: true, high: false });
    expect(hint(b)).toMatch(/9 V wanted/);
    set(b, 'rv1', { pos: 0.596 });
    expect(b.done()).toBe(true);
  });
});

describe('Heat', () => {
  const wired = (): Part[] => [reg('u1', 'g10', 'g12'), wire('w1', h('bp10'), h('j10')), wire('w2', h('j11'), h('bn11')), wire('w3', h('j12'), h('j24'))];
  const lamps = (n: number): Part[] => ['f24', 'g24', 'h24', 'i24', 'f12'].slice(0, n).map((x, k) => lamp(`la${k + 1}`, x, `bn${25 + k}`));

  it('heat-sink: four lamps are fine, the fifth shuts it down, the heatsink lights all five', () => {
    const b = start('heat-sink');
    add(b, ...wired(), ...lamps(4));
    expect(b.sim.regs.get('u1')!.mode).toBe('reg');
    expect(b.goals().shut).toBe(false);
    add(b, lamps(5)[4]);
    expect(b.sim.regs.get('u1')!.mode).toBe('shutdown');
    expect(b.goals()).toMatchObject({ shut: true, lit: false });
    expect(hint(b)).toMatch(/Heatsink on/);
    set(b, 'u1', { heatsink: true });
    expect(b.done()).toBe(true);
    expect(b.circuit.parts.some((p) => p.burnt)).toBe(false);
  });

  it('heat-watts: the current in, then the current out, about the same', () => {
    const b = start('heat-watts');
    expect(hint(b)).toMatch(/dial to mA/);
    add(b, wire('w9', h('j12'), h('j14')));
    probe(b, 'bp20', 'j10', 'mA');
    expect(b.goals()).toMatchObject({ in: true, out: false });
    const iin = b.sim.meter!.value!;
    b.act(() => b.circuit.parts.splice(b.circuit.parts.findIndex((p) => p.id === 'w9'), 1));
    add(b, wire('w8', h('bp10'), h('j10')));
    probe(b, 'i12', 'i14', 'mA');
    const iout = b.sim.meter!.value!;
    expect(b.done()).toBe(true);
    expect(iin - iout).toBeGreaterThan(0.003);
  });
});

describe('every Regulators challenge', () => {
  it('starts clean, with a hint', () => {
    for (const id of ['rg-five', 'rg-dropout', 'rg-mains', 'adj-set', 'adj-knob', 'heat-sink', 'heat-watts']) {
      const b = start(id);
      expect(b.sim.newlyBurnt, id).toEqual([]);
      expect(b.sim.short, id).toBe(false);
      expect(b.done(), id).toBe(false);
      expect(hint(b).length, id).toBeGreaterThan(10);
    }
  });

  it('reports volts the probe reads at the output', () => {
    const b = start('rg-dropout');
    add(b, res('r2', 'i12', 'i20', 1000), wire('w9', h('j20'), h('bn20')));
    expect(volts(b, 'j12')).toBeCloseTo(5, 1);
  });
});
