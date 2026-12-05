import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from './analyze';

const BATTERY = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const led = (a: HoleId, k: HoleId): Part => ({ id: `d${++n}`, kind: 'led', label: 'D', legs: [a, k] });
/** Transistor with E, B, C in columns col, col+1, col+2 of row f. */
const npn = (col: number): Part => ({ id: 'q1', kind: 'npn', label: 'Q1', legs: [`f${col}` as HoleId, `f${col + 2}` as HoleId] });

/** + → 470 Ω → LED → collector (col 12); emitter (col 10) → −; base (col 11) through `rb` from + (or nothing). */
function lowSide(rb: number | null): Circuit {
  const parts = [npn(10), wire('j10', 'bn10'), wire('bp18', 'j18'), res(470, 'h18', 'h14'), led('g14', 'g12')];
  if (rb !== null) parts.push(wire('bp5', 'j5'), res(rb, 'h5', 'h11'));
  return { battery: BATTERY, parts };
}

describe('NPN transistor', () => {
  it('is off with no base current', () => {
    const sim = simulate(lowSide(null));
    expect(sim.converged).toBe(true);
    expect(sim.transistors.get('q1')!.region).toBe('off');
    expect(Math.abs(sim.current.get('q1')!)).toBeLessThan(1e-6);
  });

  it('saturates with 10 kΩ on the base: the LED gets nearly all of (9 − 2) / 470', () => {
    const sim = simulate(lowSide(10000));
    const t = sim.transistors.get('q1')!;
    expect(sim.converged).toBe(true);
    expect(t.region).toBe('saturated');
    expect(t.ib).toBeGreaterThan(0.0007);
    expect(t.ib).toBeLessThan(0.0009);
    expect(t.ic).toBeGreaterThan(0.013);
    expect(t.vce).toBeLessThan(0.3);
  });

  it('amplifies with 1 MΩ: Ic ≈ 150 · Ib', () => {
    const t = simulate(lowSide(1e6)).transistors.get('q1')!;
    expect(t.region).toBe('active');
    expect(t.ic / t.ib).toBeGreaterThan(140);
    expect(t.ic / t.ib).toBeLessThan(155);
  });

  it('burns out with the base wired straight to +', () => {
    const c = lowSide(null);
    c.parts.push(wire('bp11', 'j11'));
    const sim = simulate(c);
    expect(sim.newlyBurnt).toContain('q1');
  });

  it('burns out with only 100 Ω on the base', () => {
    expect(simulate(lowSide(100)).newlyBurnt).toContain('q1');
  });
});
