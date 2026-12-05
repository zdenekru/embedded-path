import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import type { Battery, Part } from '../circuit/types';
import { ARC_VOLTS, simulate } from './analyze';

const DC: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
const AC: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3', ac: { hz: 50 } };
let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const diode = (a: HoleId, k: HoleId, kind: 'diode' | 'zener' = 'diode'): Part => ({ id: `d${++n}`, kind, label: 'D', legs: [a, k] });
const scope = (red: HoleId, black: HoleId) => ({ mode: 'V' as const, red: { hole: red }, black: { hole: black }, fuseBlown: false });

describe('diodes', () => {
  it('conducts one way with about 0.7 V, blocks the other', () => {
    const fwd = diode('f5', 'f9');
    const on = simulate({ battery: DC, parts: [wire('bp5', 'j5'), fwd, res(1000, 'g9', 'g14'), wire('j14', 'bn14')] });
    const d = on.diodes.get(fwd.id)!;
    expect(d.v).toBeGreaterThan(0.6);
    expect(d.v).toBeLessThan(0.75);
    expect(d.i).toBeCloseTo((9 - d.v) / 1000, 4);
    const rev = diode('f9', 'f5');
    const off = simulate({ battery: DC, parts: [wire('bp5', 'j5'), rev, res(1000, 'g9', 'g14'), wire('j14', 'bn14')] });
    expect(Math.abs(off.diodes.get(rev.id)!.i)).toBeLessThan(1e-6);
  });

  it('a zener in reverse holds about 5.1 V', () => {
    const z = diode('f14', 'f10', 'zener'); // cathode towards +
    const sim = simulate({ battery: DC, parts: [wire('bp5', 'j5'), res(470, 'h5', 'h10'), z, wire('j14', 'bn14')] });
    const v = -sim.diodes.get(z.id)!.v;
    expect(v).toBeGreaterThan(5.0);
    expect(v).toBeLessThan(5.2);
    expect(sim.converged).toBe(true);
  });

  it('a diode straight across the battery burns out', () => {
    const d = diode('f5', 'f9');
    expect(simulate({ battery: DC, parts: [wire('bp5', 'j5'), d, wire('j9', 'bn9')] }).newlyBurnt).toContain(d.id);
  });
});

describe('AC source and scope', () => {
  it('a half-wave rectifier passes only the positive half', () => {
    const parts = [wire('bp5', 'j5'), diode('f5', 'f9'), res(1000, 'g9', 'g14'), wire('j14', 'bn14')];
    const across = simulate({ battery: AC, parts }, scope('i9', 'i14')).scope!;
    expect(across.length).toBe(48);
    expect(Math.max(...across)).toBeGreaterThan(8);
    expect(Math.min(...across)).toBeGreaterThan(-0.05);
    const source = simulate({ battery: AC, parts }, scope('bp20', 'bn20')).scope!;
    expect(Math.min(...source)).toBeLessThan(-8.5);
  });
});

describe('coil kick', () => {
  const relay = (coilA?: number): Part => ({ id: 'k1', kind: 'relay', label: 'K1', legs: ['f10', 'f13'], coilA });
  // + → button (open now) → coil pin 1 (col 10); coil pin 2 (col 11) → −.
  const base = (): Part[] => [wire('bp5', 'j5'), { id: 'b1', kind: 'button', label: 'PB', legs: ['g5', 'g8'], closed: false }, wire('h8', 'h10'), wire('j11', 'bn11')];

  it('cutting the coil current off arcs at hundreds of volts', () => {
    const k = simulate({ battery: DC, parts: [...base(), relay(0.0225)] }).kicks.get('k1')!;
    expect(k.clamped).toBe(false);
    expect(Math.abs(k.volts)).toBe(ARC_VOLTS);
  });

  it('a diode across the coil (cathode to +) keeps the kick under a volt', () => {
    const k = simulate({ battery: DC, parts: [...base(), relay(0.0225), diode('i11', 'i10')] }).kicks.get('k1')!;
    expect(k.clamped).toBe(true);
    expect(Math.abs(k.volts)).toBeLessThan(1);
    expect(k.tauMs).toBeGreaterThan(0.1);
  });

  it('no kick while the current keeps flowing', () => {
    const held = base();
    held[1].closed = true;
    expect(simulate({ battery: DC, parts: [...held, relay(0.0225)] }).kicks.size).toBe(0);
  });
});
