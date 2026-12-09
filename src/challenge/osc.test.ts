import { describe, expect, it } from 'vitest';
import { newMeter, type MeterState } from '../circuit/meter';
import { autoset, cursorReadout, newScope, scopeView, stepIn, triggerTime, T_DIVS, V_DIVS, type ScopeSettings } from '../sim/scope';
import { simulate } from '../sim/analyze';
import { CHALLENGES } from './challenges';
import { Bench } from './testBench';

const probes = (red: string, black: string): MeterState => ({ ...newMeter(), mode: 'V', red: { hole: red }, black: { hole: black } });
const start = (id: string, meter: MeterState): Bench => {
  const def = CHALLENGES[id];
  const b = new Bench(def, (def.initial ?? []).map((p) => ({ ...p })), meter);
  if (def.benchScope) b.scope = { ...newScope(), ...def.scopeStart };
  b.step(1e-4);
  return b;
};
/** Move the probes, as the player drags them. */
const moveProbes = (b: Bench, red: string, black: string): void => void b.act(() => Object.assign(b.meter!, { red: { hole: red }, black: { hole: black } }));
const turn = (b: Bench, change: Partial<ScopeSettings>): void => void b.act(() => (b.scope = { ...b.scope!, ...change }));

describe('the bench scope', () => {
  const sine = (peak: number): number[] => Array.from({ length: 48 }, (_, k) => peak * Math.sin((4 * Math.PI * k) / 48));

  it('steps its knobs 1-2-5, from any value', () => {
    expect(stepIn(V_DIVS, 2, 1)).toBe(5);
    expect(stepIn(V_DIVS, 2, -1)).toBe(1);
    expect(stepIn(V_DIVS, 50, 1)).toBe(50);
    expect(stepIn(T_DIVS, 3e-3, -1)).toBe(2e-3);
  });

  it('autosets a 6 V, 50 Hz sine to 2 V/div, 5 ms/div, triggered in the middle', () => {
    const s = autoset(newScope(), sine(6), 50);
    expect(s.vdiv).toBe(2);
    expect(s.tdiv).toBe(5e-3);
    expect(s.trig).toBeCloseTo(0, 6);
    const v = scopeView(s, sine(6), 50);
    expect(v.triggered).toBe(true);
    expect(v.clipped).toBe(false);
    expect(v.periods).toBeCloseTo(2.5, 6);
  });

  it('puts the trigger point in the middle of the screen, rising', () => {
    const s: ScopeSettings = { ...newScope(), auto: false, vdiv: 2, tdiv: 2e-3, trig: 3 };
    expect(triggerTime(sine(6), 50, 3)! * 1000).toBeCloseTo((Math.asin(0.5) / (2 * Math.PI)) * 20, 1);
    const v = scopeView(s, sine(6), 50);
    const mid = v.points[(v.points.length - 1) / 2];
    expect(mid[0]).toBeCloseTo(5, 6);
    expect(mid[1]).toBeCloseTo(3, 1);
    // Rising there: a little later it is higher.
    expect(v.points[(v.points.length - 1) / 2 + 5][1]).toBeGreaterThan(3);
  });

  it('runs untriggered with the level outside the wave, clips when the scale is too small, bands when too many periods', () => {
    const s: ScopeSettings = { ...newScope(), auto: false, vdiv: 0.5, tdiv: 0.5, trig: 7.5 };
    const v = scopeView(s, sine(6), 50);
    expect(v.triggered).toBe(false);
    expect(v.clipped).toBe(true);
    expect(v.band).not.toBeNull();
  });

  it('shows DC flat, or rolling on a slow timebase', () => {
    const s: ScopeSettings = { ...newScope(), auto: false, tdiv: 0.5 };
    expect(scopeView({ ...s, tdiv: 1e-3 }, [4], undefined).kind).toBe('dc');
    const roll = { now: 6, points: [0, 1, 2, 3, 4, 5, 6].map((t) => ({ t, v: t })) };
    const v = scopeView(s, [6], undefined, roll);
    expect(v.kind).toBe('roll');
    expect(v.points[0]).toEqual([0, 1]);
    expect(v.points.at(-1)).toEqual([10, 6]);
  });

  it('cursors read time, frequency and volts', () => {
    const r = cursorReadout({ ...newScope(), tdiv: 1e-3, vdiv: 2, x1: 3, x2: 7, y1: -2, y2: 2 });
    expect(r.dt).toBeCloseTo(4e-3, 9);
    expect(r.hz).toBeCloseTo(250, 6);
    expect(r.dv).toBeCloseTo(8, 9);
  });
});

describe('Oscilloscope hex', () => {
  it('osc-first: the whole source, R2 alone, then upside down', () => {
    const b = start('osc-first', { ...newMeter(), mode: 'V' });
    expect(CHALLENGES['osc-first'].hint(b.ctx()).text).toMatch(/probe tips/);
    moveProbes(b, 'i5', 'bn20');
    expect(b.goals().whole).toBe(true);
    moveProbes(b, 'f10', 'f15');
    expect(b.goals().half).toBe(true);
    expect(b.done()).toBe(false);
    moveProbes(b, 'f15', 'f10');
    expect(b.done()).toBe(true);
  });

  it('osc-knobs: starts clipped, sliver, running; 2 V/div, 2 ms/div and the trigger in the wave fix it', () => {
    const b = start('osc-knobs', probes('g5', 'g12'));
    const def = CHALLENGES['osc-knobs'];
    expect(b.goals()).toEqual({ vdiv: false, tdiv: false, trig: false });
    expect(def.hint(b.ctx()).text).toMatch(/CLIP/);
    turn(b, { vdiv: 1 });
    expect(b.goals().vdiv).toBe(false);
    turn(b, { vdiv: 2 });
    expect(b.goals().vdiv).toBe(true);
    turn(b, { vdiv: 5 });
    expect(def.hint(b.ctx()).text).toMatch(/small wiggle/);
    turn(b, { vdiv: 2 });
    expect(def.hint(b.ctx()).text).toMatch(/TIME\/DIV/);
    turn(b, { tdiv: 2e-3 });
    expect(b.goals().tdiv).toBe(true);
    turn(b, { tdiv: 1e-2 });
    expect(b.goals().tdiv).toBe(false);
    turn(b, { tdiv: 5e-3 });
    expect(def.hint(b.ctx()).text).toMatch(/runs/);
    turn(b, { trig: 2 });
    expect(b.done()).toBe(true);
    expect(def.hint(b.ctx()).level).toBe('good');
  });

  it('osc-knobs: AUTO fits it, but the goals want the knobs turned by hand', () => {
    const b = start('osc-knobs', probes('g5', 'g12'));
    turn(b, { auto: true });
    expect(b.done()).toBe(false);
    expect(CHALLENGES['osc-knobs'].hint(b.ctx()).text).toMatch(/by hand/);
  });

  it('osc-measure: the source hides its label; cursors on one period and peak to peak', () => {
    const b = start('osc-measure', { ...newMeter(), mode: 'V' });
    const def = CHALLENGES['osc-measure'];
    expect(b.circuit.battery.mystery).toBe(true);
    moveProbes(b, 'g5', 'g12');
    expect(b.goals().look).toBe(true);
    // AUTO: 2 V/div, 1 ms/div for 4 V at 250 Hz.
    expect(b.ctx().scope!.vdiv).toBe(2);
    expect(b.ctx().scope!.tdiv).toBe(1e-3);
    turn(b, { cursors: 'time', x1: 3, x2: 5 });
    expect(b.goals().period).toBe(false);
    turn(b, { x1: 1, x2: 9 });
    expect(def.hint(b.ctx()).text).toMatch(/2 periods/);
    turn(b, { x1: 3, x2: 7 });
    expect(b.goals().period).toBe(true);
    turn(b, { cursors: 'volts', y1: -2, y2: 1.5 });
    expect(b.goals().pp).toBe(false);
    turn(b, { y2: 2 });
    expect(b.done()).toBe(true);
  });

  it('every OSC source and board simulates cleanly', () => {
    for (const id of ['osc-first', 'osc-knobs', 'osc-measure']) {
      const def = CHALLENGES[id];
      const sim = simulate({ battery: def.battery, parts: def.initial ?? [] });
      expect(sim.short, id).toBe(false);
      expect(sim.newlyBurnt, id).toEqual([]);
    }
  });
});
