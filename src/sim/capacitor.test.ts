import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import type { Battery, Part } from '../circuit/types';
import { simulate } from './analyze';

const DC: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
const AC: Battery = { ...DC, ac: { hz: 50 } };
let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const diode = (a: HoleId, k: HoleId, kind: 'diode' | 'zener' = 'diode'): Part => ({ id: `d${++n}`, kind, label: 'D', legs: [a, k] });
const cap = (uf: number, plus: HoleId, minus: HoleId): Part => ({ id: `c${++n}`, kind: 'capacitor', label: 'C', legs: [plus, minus], uf });
const scope = (red: HoleId, black: HoleId) => ({ mode: 'V' as const, red: { hole: red }, black: { hole: black }, fuseBlown: false });
const ripple = (t: number[]): number => Math.max(...t) - Math.min(...t);

/** + rail → D1 → col 9 (load R to col 14 → −), optional cap at col 9 to −. */
const halfWave = (load: number, uf?: number): Part[] => [
  wire('bp5', 'j5'), diode('g5', 'g9'), res(load, 'h9', 'h14'), wire('j14', 'bn14'),
  ...(uf ? [cap(uf, 'f9', 'f11'), wire('j11', 'bn11')] : []),
];

describe('capacitors', () => {
  it('smooth a half-wave: the bigger, the smaller the ripple', () => {
    const r = (load: number, uf?: number): number[] => simulate({ battery: AC, parts: halfWave(load, uf) }, scope('i9', 'i14')).scope!;
    // Ripple ≈ I / (f·C): 1 kΩ with 100 µF ≈ 1.3 V, 470 µF ≈ 0.3 V; 220 Ω with 1000 µF ≈ 0.6 V.
    expect(ripple(r(1000))).toBeGreaterThan(8);
    expect(ripple(r(1000, 100))).toBeGreaterThan(1);
    expect(ripple(r(1000, 470))).toBeLessThan(0.5);
    expect(ripple(r(220, 470))).toBeGreaterThan(1);
    expect(ripple(r(220, 1000))).toBeLessThan(1);
    expect(Math.min(...r(1000, 470))).toBeGreaterThan(7.5);
    expect(ripple(r(1000, 470))).toBeLessThan(ripple(r(1000, 100)));
  });

  it('pops when it goes in backwards', () => {
    const c = cap(100, 'f9', 'f5');
    const sim = simulate({ battery: DC, parts: [wire('bp5', 'j5'), res(1000, 'h9', 'h14'), wire('j14', 'bn14'), c] });
    expect(sim.newlyBurnt).toContain(c.id);
  });

  it('is an open circuit on DC', () => {
    const c = cap(100, 'f5', 'f9');
    const sim = simulate({ battery: DC, parts: [wire('bp5', 'j5'), c, wire('j9', 'bn9')] });
    expect(sim.short).toBe(false);
    expect(sim.newlyBurnt).toEqual([]);
    expect(sim.caps.get(c.id)).toBeCloseTo(9, 1);
  });
});
