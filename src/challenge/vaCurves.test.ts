import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import type { LedColor, Part } from '../circuit/types';
import { breadboardToSchematic } from '../pcb/fromBreadboard';
import { LAMP, simulate, traceCurve } from '../sim/analyze';
import { crossing, currentAt, straight, through } from '../sim/tracer';
import { CHALLENGES } from './challenges';
import { sandboxKit } from './sandbox';
import { Bench, wire } from './testBench';

const BAT = { volts: 9, rInternal: 0.5, plus: 'bp2' as HoleId, minus: 'bn3' as HoleId };
const start = (id: string, meter: MeterState = newMeter()): Bench => new Bench(CHALLENGES[id], (CHALLENGES[id].initial ?? []).map((p) => ({ ...p })), meter);
const res = (id: string, a: string, b: string, ohms: number): Part => ({ id, kind: 'resistor', label: id.toUpperCase(), legs: [a as HoleId, b as HoleId], ohms });
const led = (id: string, a: string, b: string, ledColor: LedColor = 'red'): Part => ({ id, kind: 'led', label: id.toUpperCase(), legs: [a as HoleId, b as HoleId], ledColor });
const diode = (id: string, a: string, b: string): Part => ({ id, kind: 'diode', label: id.toUpperCase(), legs: [a as HoleId, b as HoleId] });
const lamp = (id: string, a: string, b: string): Part => ({ id, kind: 'lamp', label: id.toUpperCase(), legs: [a as HoleId, b as HoleId] });
const add = (b: Bench, ...parts: Part[]): void => void b.act(() => b.circuit.parts.push(...parts));
const clip = (b: Bench, red: string, black: string): void => void b.act(() => Object.assign(b.meter!, { red: { hole: red }, black: { hole: black } }));
const set = (b: Bench, id: string, change: Partial<Part>): void => void b.act(() => Object.assign(b.part(id), change));
const hint = (b: Bench): string => b.def.hint(b.ctx()).text;

describe('lamp and curve tracer', () => {
  it('a lamp is 12 Ω cold and 120 Ω at 6 V; it glows on 9 V without burning', () => {
    const at = (v: number): number => currentAt(traceCurve({ battery: BAT, parts: [lamp('l', 'e10', 'e12')] }, 'a10', 'a12', 10, 0.08), v)!;
    expect(at(6)).toBeCloseTo(LAMP.amps, 3);
    expect(0.05 / at(0.05)).toBeLessThan(20);
    const sim = simulate({ battery: BAT, parts: [wire('w1', 'bp10', 'j10'), lamp('l', 'h10', 'h12'), wire('w2', 'j12', 'bn12')] });
    expect(sim.lamps.get('l')!.i).toBeCloseTo(0.06, 2);
    expect(sim.newlyBurnt).toEqual([]);
  });

  it('a lamp straight on a much bigger supply burns out', () => {
    const sim = simulate({ battery: { ...BAT, volts: 24 }, parts: [wire('w1', 'bp10', 'j10'), lamp('l', 'h10', 'h12'), wire('w2', 'j12', 'bn12')] });
    expect(sim.newlyBurnt).toContain('l');
  });

  it('traces a resistor as a straight line, an LED as a knee', () => {
    const r = traceCurve({ battery: BAT, parts: [res('r', 'e10', 'e14', 1000)] }, 'a10', 'a14', 10, 0.02);
    expect(straight(r, { v: 10, i: 0.02 })).toBe(true);
    expect(currentAt(r, 4)).toBeCloseTo(0.004, 5);
    const d = traceCurve({ battery: BAT, parts: [led('d', 'e10', 'e11')] }, 'a10', 'a11', 5, 0.02);
    expect(straight(d, { v: 5, i: 0.02 })).toBe(false);
    expect(through(d, { v: 2, i: 0.015 }, { v: 5, i: 0.02 })).toBe(true);
    expect(Math.abs(currentAt(d, -4)!)).toBeLessThan(1e-6);
  });

  it('a supply traced with the current turned over crosses the LED at its operating point', () => {
    const range = { v: 10, i: 0.02 };
    const ledCurve = traceCurve({ battery: BAT, parts: [led('d', 'e30', 'e31')] }, 'a30', 'a31', range.v, range.i);
    const supply = traceCurve({ battery: BAT, parts: [wire('w1', 'bp10', 'j10'), res('r1', 'h10', 'h15', 470)] }, 'i15', 'bn20', range.v, range.i).map((p) => ({ v: p.v, i: -p.i }));
    const q = crossing(ledCurve, supply, range)!;
    const real = simulate({ battery: BAT, parts: [wire('w1', 'bp10', 'j10'), res('r1', 'h10', 'h15', 470), led('d', 'f15', 'f16'), wire('w2', 'j16', 'bn16')] });
    expect(q.i).toBeCloseTo(real.current.get('d')!, 3);
  });

  it('moves to the PCB Maker as LA1 on its own footprint', () => {
    const sch = breadboardToSchematic({ battery: BAT, parts: [wire('w1', 'bp10', 'j10'), lamp('l', 'h10', 'h12'), wire('w2', 'j12', 'bn12')] });
    const sym = sch.symbols.find((x) => x.fp === 'LAMP')!;
    expect(sym.ref).toBe('LA1');
  });

  it('comes into the sandbox with the tracer once their challenges are met', () => {
    const kit = sandboxKit(['va-line', 'lp-curve']);
    expect(kit.toolbox).toEqual(expect.arrayContaining([{ kind: 'lamp' }]));
    expect(kit.instruments).toContain('tracer');
  });
});

describe('V-A Curves hex', () => {
  it('va-line: 1 kΩ through cross 1, two of them side by side through cross 2', () => {
    const b = start('va-line');
    add(b, res('r1', 'e10', 'e14', 2200));
    clip(b, 'a10', 'a14');
    expect(b.goals()).toMatchObject({ one: false });
    expect(hint(b)).toMatch(/2\.2 kΩ.*steeper/);
    set(b, 'r1', { ohms: 1000 });
    expect(b.goals()).toMatchObject({ one: true, two: false });
    add(b, res('r2', 'd10', 'd14', 1000));
    expect(b.done()).toBe(true);
  });

  it('va-line: the clips on one strip are a short, a part nowhere is a flat line', () => {
    const b = start('va-line');
    add(b, res('r1', 'e10', 'e14', 1000));
    clip(b, 'a10', 'b10');
    expect(hint(b)).toMatch(/vertical line/);
    clip(b, 'a10', 'a20');
    expect(hint(b)).toMatch(/flat line/);
  });

  it('va-knee: the diode, then on HOLD a red LED, then the green one', () => {
    const b = start('va-knee');
    add(b, diode('d1', 'e10', 'e13'));
    clip(b, 'a13', 'a10');
    expect(hint(b)).toMatch(/backwards/);
    clip(b, 'a10', 'a13');
    expect(b.goals().diode).toBe(true);
    b.hold();
    add(b, led('l1', 'e20', 'e21'), led('l2', 'e25', 'e26', 'blue'), led('l3', 'e28', 'e29', 'green'));
    clip(b, 'a20', 'a21');
    expect(b.goals().red).toBe(true);
    clip(b, 'a25', 'a26');
    expect(b.goals().green).toBe(false);
    expect(hint(b)).toMatch(/3\.10 V.*lower knee/);
    clip(b, 'a28', 'a29');
    expect(b.done()).toBe(true);
  });

  it('va-knee: a red LED without the diode on HOLD does not count', () => {
    const b = start('va-knee');
    add(b, led('l1', 'e20', 'e21'));
    clip(b, 'a20', 'a21');
    expect(b.goals().red).toBe(false);
  });

  it('va-add: LED plus 100 Ω in a row, then two 220 Ω side by side', () => {
    const b = start('va-add');
    add(b, led('l1', 'e10', 'e11'), res('r1', 'b11', 'b15', 220));
    clip(b, 'a10', 'a15');
    expect(b.goals().series).toBe(false);
    expect(hint(b)).toMatch(/Less resistance/);
    set(b, 'r1', { ohms: 100 });
    expect(b.goals().series).toBe(true);
    add(b, res('r2', 'e20', 'e24', 100));
    clip(b, 'a20', 'a24');
    expect(b.goals().parallel).toBe(false);
    set(b, 'r2', { ohms: 220 });
    add(b, res('r3', 'd20', 'd24', 220));
    expect(b.done()).toBe(true);
  });
});

describe('Lamp Curve', () => {
  it('lp-curve: the lamp through both crosses, then 120 Ω meets it at 6 V', () => {
    const b = start('lp-curve');
    add(b, lamp('l1', 'e10', 'e12'), res('r1', 'e20', 'e24', 47));
    clip(b, 'a20', 'a24');
    expect(b.goals().lamp).toBe(false);
    clip(b, 'a10', 'a12');
    expect(b.goals().lamp).toBe(true);
    clip(b, 'a20', 'a24');
    expect(b.goals().match).toBe(false);
    expect(hint(b)).toMatch(/HOLD/);
    clip(b, 'a10', 'a12');
    b.hold();
    clip(b, 'a20', 'a24');
    expect(b.goals().match).toBe(false);
    set(b, 'r1', { ohms: 120 });
    expect(b.done()).toBe(true);
  });

  it('lp-pair: two lamps in a row, then one alone with the pair on HOLD', () => {
    const b = start('lp-pair');
    add(b, lamp('l1', 'e10', 'e12'), lamp('l2', 'd12', 'd14'));
    clip(b, 'a10', 'a12');
    expect(b.goals().pair).toBe(false);
    expect(hint(b)).toMatch(/one lamp alone/);
    clip(b, 'a10', 'a14');
    expect(b.goals().pair).toBe(true);
    b.hold();
    clip(b, 'a10', 'a12');
    expect(b.done()).toBe(true);
  });
});

describe('Load Line', () => {
  it('ll-meet: LED on HOLD, the gap traced with −I, then the LED lit at the crossing', () => {
    const b = start('ll-meet');
    add(b, led('l1', 'e30', 'e31'));
    clip(b, 'a30', 'a31');
    b.hold();
    expect(b.goals().held).toBe(true);
    clip(b, 'i15', 'bn20');
    expect(b.goals().line).toBe(false);
    expect(hint(b)).toMatch(/−I/);
    b.flip();
    expect(b.goals().line).toBe(true);
    add(b, led('l2', 'f15', 'f16'), wire('w9', 'j16', 'bn16'));
    expect(b.done()).toBe(true);
  });

  it('ll-pick: 470 Ω crosses too high, 680 Ω on cross 1; then built', () => {
    const b = start('ll-pick');
    add(b, led('l1', 'e30', 'e31'));
    clip(b, 'a30', 'a31');
    b.hold();
    add(b, res('r1', 'h10', 'h15', 470));
    clip(b, 'i15', 'bn20');
    b.flip();
    expect(b.goals().q).toBe(false);
    expect(hint(b)).toMatch(/2\.00 V, 15 mA.*bigger resistor/);
    set(b, 'r1', { ohms: 680 });
    expect(b.goals().q).toBe(true);
    add(b, led('l2', 'f15', 'f16'), wire('w9', 'j16', 'bn16'));
    expect(b.done()).toBe(true);
  });
});

describe('every V-A challenge', () => {
  it('starts clean, with a hint', () => {
    for (const id of ['va-line', 'va-knee', 'va-add', 'lp-curve', 'lp-pair', 'll-meet', 'll-pick']) {
      const b = start(id);
      expect(b.sim.newlyBurnt, id).toEqual([]);
      expect(b.sim.short, id).toBe(false);
      expect(b.done(), id).toBe(false);
      expect(hint(b).length, id).toBeGreaterThan(10);
    }
  });
});
