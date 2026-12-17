import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterMode, type MeterState } from '../circuit/meter';
import { legsValid, pinsOf, transformerPins } from '../circuit/rules';
import type { Part } from '../circuit/types';
import { CHALLENGES } from './challenges';
import { Bench } from './testBench';

const wire = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'wire', label: id, legs: [a, b] });
const res = (id: string, ohms: number, a: HoleId, b: HoleId): Part => ({ id, kind: 'resistor', label: id.toUpperCase(), legs: [a, b], ohms });
const xf = (id: string, col: number, turns: number): Part => ({ id, kind: 'transformer', label: id.toUpperCase(), legs: [`f${col}`, `e${col}`], turns });
const probes = (red: HoleId, black: HoleId, mode: MeterMode = 'V'): MeterState => ({ ...newMeter(), mode, red: { hole: red }, black: { hole: black } });
const hinted = (b: Bench): Bench => {
  expect(b.def.hint(b.ctx()).text.length).toBeGreaterThan(0);
  return b;
};
const peak = (b: Bench): number => Math.max(...(b.sim.scope ?? [0]).map(Math.abs));
/** A transformer at column 8 fed from the source; a load on its secondary (cols 8 and 11, upper half). */
const fed = (turns: number): Part[] => [xf('t1', 8, turns), wire('w1', 'bp8', 'j8'), wire('w2', 'bn11', 'j11'), res('r1', 1000, 'a8', 'a11')];

describe('Transformer part', () => {
  it('straddles the gap: P1 P2 on leg 0’s row, S1 S2 across, three columns apart', () => {
    expect(transformerPins(['f8', 'e8'])).toEqual(['f8', 'f11', 'e8', 'e11']);
    expect(transformerPins(['e8', 'f8'])).toEqual(['e8', 'e5', 'f8', 'f5']);
    expect(pinsOf(xf('t', 8, 1))).toHaveLength(4);
    const circuit = { battery: CHALLENGES['tf-down'].battery, parts: [] };
    expect(legsValid(circuit, 'transformer', ['f8', 'e8'])).toBe(true);
    expect(legsValid(circuit, 'transformer', ['f8', 'f11'])).toBe(false);
  });
});

describe('Transformers', () => {
  it('2:1 halves the voltage', () => {
    const b = hinted(new Bench(CHALLENGES['tf-down'], fed(0.5), probes('b8', 'b11')));
    expect(peak(b)).toBeGreaterThan(4.3);
    expect(peak(b)).toBeLessThan(4.55);
    expect(b.done()).toBe(true);
  });

  it('2:1 with no load or the primary off the source is not done', () => {
    const b = new Bench(CHALLENGES['tf-down'], fed(0.5).filter((p) => p.id !== 'w2'), probes('b8', 'b11'));
    expect(b.goals().primary).toBe(false);
    expect(b.def.hint(b.ctx()).text).toMatch(/Feed the primary/);
  });

  it('1:2 nearly doubles it, primary then secondary', () => {
    const b = new Bench(CHALLENGES['tf-up'], fed(2), probes('g8', 'g11'));
    expect(b.goals().in).toBe(true);
    hinted(b.act(() => Object.assign(b.meter!, { red: { hole: 'b8' }, black: { hole: 'b11' } })));
    expect(peak(b)).toBeGreaterThan(16);
    expect(b.done()).toBe(true);
  });

  it('follow the dots: crossed it is upside down; swap the secondary wires and it follows', () => {
    const def = CHALLENGES['tf-phase'];
    const b = hinted(new Bench(def, def.initial!.map((p) => ({ ...p })), probes('d16', 'd20')));
    expect(b.goals().flipped).toBe(true);
    expect(b.goals().follow).toBe(false);
    b.act(() => {
      b.part('w3').legs = ['c8', 'c16'];
      b.part('w4').legs = ['b11', 'b20'];
    });
    hinted(b);
    expect(b.done()).toBe(true);
  });

  it('not on DC: nothing out, 0.86 A in, then unplugged', () => {
    const def = CHALLENGES['tf-dc'];
    const b = new Bench(def, [...def.initial!.map((p) => ({ ...p })), wire('w1', 'bp8', 'j8'), wire('w2', 'bn11', 'j11')], probes('d16', 'd20'));
    expect(b.goals().tried).toBe(true);
    expect(Math.abs(b.sim.current.get('t1')!)).toBeGreaterThan(0.8);
    expect(hinted(b).def.hint(b.ctx()).level).toBe('warn');
    b.act(() => (b.circuit.parts = b.circuit.parts.filter((p) => p.id !== 'w2')));
    expect(b.done()).toBe(true);
  });

  it('pick the windings: 4:1 gives 3 V from 12 V, 2:1 does not', () => {
    const b = new Bench(CHALLENGES['tn-pick'], fed(0.5), probes('b8', 'b11'));
    expect(hinted(b).goals().three).toBe(false);
    b.act(() => (b.part('t1').turns = 0.25));
    expect(b.done()).toBe(true);
  });

  it('two 2:1 in a row make 4:1', () => {
    const b = new Bench(
      CHALLENGES['tn-chain'],
      [xf('t1', 8, 0.5), wire('w1', 'bp8', 'j8'), wire('w2', 'bn11', 'j11'), xf('t2', 18, 0.5), wire('w3', 'c8', 'h18'), wire('w4', 'c11', 'i21'), res('r1', 1000, 'a18', 'a21')],
      probes('b18', 'b21'),
    );
    expect(b.goals().chain).toBe(true);
    expect(peak(b)).toBeGreaterThan(2.7);
    expect(peak(b)).toBeLessThan(3.1);
    expect(hinted(b).done()).toBe(true);
  });

  it('isolation: each winding a few ohms, OL between them', () => {
    const def = CHALLENGES['is-ohms'];
    const b = new Bench(def, def.initial!.map((p) => ({ ...p })), probes('i14', 'i17', 'ohm'));
    expect(b.goals().pri).toBe(true);
    b.act(() => Object.assign(b.meter!, { red: { hole: 'a14' }, black: { hole: 'a17' } }));
    expect(b.goals().sec).toBe(true);
    b.act(() => Object.assign(b.meter!, { red: { hole: 'i14' }, black: { hole: 'a14' } }));
    expect(hinted(b).done()).toBe(true);
  });
});
