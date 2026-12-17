import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import type { Part } from '../circuit/types';
import { GEN_HZ, stepGen } from '../sim/scope';
import { CHALLENGES } from './challenges';
import { Bench } from './testBench';

const wire = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'wire', label: id, legs: [a, b] });
const res = (id: string, ohms: number, a: HoleId, b: HoleId): Part => ({ id, kind: 'resistor', label: id.toUpperCase(), legs: [a, b], ohms });
const film = (id: string, uf: number, a: HoleId, b: HoleId): Part => ({ id, kind: 'capacitor', label: id.toUpperCase(), legs: [a, b], uf, film: true });
const coil = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'inductor', label: id.toUpperCase(), legs: [a, b] });
const probes = (red: HoleId, black: HoleId): MeterState => ({ ...newMeter(), mode: 'V', red: { hole: red }, black: { hole: black } });

/** Set the generator, as its buttons do, and let a moment pass. */
function tune(b: Bench, hz: number): Bench {
  return b.act(() => (b.circuit.battery.ac = { ...b.circuit.battery.ac!, hz }));
}
/** The hint never comes back empty. */
const hinted = (b: Bench): Bench => {
  expect(b.def.hint(b.ctx()).text.length).toBeGreaterThan(0);
  return b;
};

describe('Function generator', () => {
  it('steps along E24 values, a decade at a time with « »', () => {
    expect(GEN_HZ[0]).toBe(10);
    expect(GEN_HZ[GEN_HZ.length - 1]).toBe(10000);
    expect(stepGen(100, 1)).toBe(110);
    expect(stepGen(1500, 1)).toBe(1600);
    expect(stepGen(1600, -10)).toBe(160);
    expect(stepGen(10000, 10)).toBe(10000);
    expect(stepGen(10, -1)).toBe(10);
  });
});

describe('Filters', () => {
  const lowpass = (): Part[] => [wire('w1', 'bp5', 'j5'), res('r1', 1000, 'h5', 'h10'), film('c1', 0.1, 'g10', 'g13'), wire('w2', 'j13', 'bn13')];

  it('low-pass: passes 100 Hz, cuts 5 kHz', () => {
    const b = hinted(new Bench(CHALLENGES['fi-lowpass'], lowpass(), probes('i10', 'i13')));
    expect(b.goals().built).toBe(true);
    expect(b.goals().pass).toBe(true);
    expect(b.goals().cut).toBe(false);
    hinted(tune(b, 5100));
    expect(b.done()).toBe(true);
  });

  it('low-pass: the parts swapped is not it, and the hint says so', () => {
    const b = new Bench(CHALLENGES['fi-lowpass'], [wire('w1', 'bp5', 'j5'), film('c1', 0.1, 'h5', 'h10'), res('r1', 1000, 'g10', 'g13'), wire('w2', 'j13', 'bn13')], probes('i10', 'i13'));
    expect(b.goals().built).toBe(false);
    expect(b.def.hint(b.ctx()).text).toMatch(/other way round/);
  });

  it('cut-off: 1.6 kHz with 1 kΩ, 750 Hz with 2.2 kΩ', () => {
    const def = CHALLENGES['fi-cutoff'];
    const b = hinted(new Bench(def, def.initial!.map((p) => ({ ...p })), probes('i10', 'i13')));
    tune(b, 1000);
    expect(b.goals().corner1).toBe(false);
    hinted(tune(b, 1600));
    expect(b.goals().corner1).toBe(true);
    b.act(() => (b.part('r1').ohms = 2200));
    expect(b.goals().corner2).toBe(false);
    tune(b, 750);
    expect(b.done()).toBe(true);
  });

  it('high-pass: blocks 200 Hz, passes 5.1 kHz', () => {
    const b = new Bench(CHALLENGES['fi-highpass'], [wire('w1', 'bp5', 'j5'), film('c1', 0.1, 'h5', 'h10'), res('r1', 1000, 'g10', 'g13'), wire('w2', 'j13', 'bn13')], probes('i10', 'i13'));
    tune(b, 200);
    expect(b.goals().block).toBe(true);
    hinted(tune(b, 5100));
    expect(b.done()).toBe(true);
  });

  it('RL low-pass: corner near 1.6 kHz', () => {
    const b = new Bench(CHALLENGES['fi-rl'], [wire('w1', 'bp5', 'j5'), coil('l1', 'h5', 'h10'), res('r1', 1000, 'g10', 'g13'), wire('w2', 'j13', 'bn13')], probes('i10', 'i13'));
    expect(b.goals().pass).toBe(true);
    tune(b, 1000);
    expect(b.goals().corner).toBe(false);
    hinted(tune(b, 1600));
    expect(b.goals().corner).toBe(true);
    tune(b, 5600);
    expect(b.done()).toBe(true);
  });

  it('Bode plot: logs a point per frequency, wiped when the probes move', () => {
    const def = CHALLENGES['bd-sweep'];
    const b = new Bench(def, def.initial!.map((p) => ({ ...p })), probes('i10', 'i13'));
    expect(b.goals().flat).toBe(true);
    for (const hz of [100, 160, 1000]) tune(b, hz);
    expect(b.goals().corner).toBe(true);
    expect(b.goals().slope).toBe(false);
    hinted(tune(b, 10000));
    expect(b.bode.points.size).toBe(5);
    expect(b.done()).toBe(true);
    b.act(() => (b.meter!.red = { hole: 'i5' }));
    expect(b.bode.points.size).toBe(1);
    expect(b.goals().flat).toBe(false);
  });

  it('resonance: peaks at 1.6 kHz, small an octave either side', () => {
    const b = new Bench(CHALLENGES['rs-peak'], [wire('w1', 'bp5', 'j5'), coil('l1', 'h5', 'h10'), film('c1', 0.1, 'g10', 'g14'), res('r1', 100, 'h14', 'h18'), wire('w2', 'j18', 'bn18')], probes('i14', 'i18'));
    tune(b, 1500);
    expect(b.goals().peak).toBe(false);
    hinted(tune(b, 1600));
    expect(b.goals().peak).toBe(true);
    tune(b, 750);
    tune(b, 3300);
    expect(b.done()).toBe(true);
  });

  it('a film capacitor takes AC either way round; an electrolytic pops', () => {
    const b = new Bench(CHALLENGES['fi-highpass'], [wire('w1', 'bp5', 'j5'), film('c1', 0.1, 'h5', 'h10'), res('r1', 1000, 'g10', 'g13'), wire('w2', 'j13', 'bn13')], probes('i10', 'i13'));
    tune(b, 20);
    expect(b.part('c1').burnt).toBeFalsy();
    const e = new Bench(CHALLENGES['fi-highpass'], [wire('w1', 'bp5', 'j5'), { id: 'c1', kind: 'capacitor', label: 'C1', legs: ['h5', 'h10'], uf: 0.1 }, res('r1', 1000, 'g10', 'g13'), wire('w2', 'j13', 'bn13')], probes('i10', 'i13'));
    tune(e, 20);
    expect(e.part('c1').burnt).toBe(true);
  });
});
