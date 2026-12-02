import { describe, expect, it } from 'vitest';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from './analyze';

const battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };

/** + rail → wire → R (h8–h12) → LED (anode g12... ) → wire → − rail */
function ledCircuit(ohms: number, opts: { reversed?: boolean; noResistor?: boolean } = {}): Circuit {
  const parts: Part[] = [
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp8', 'j8'] },
    { id: 'd1', kind: 'led', label: 'D1', legs: opts.reversed ? ['f13', 'f12'] : ['f12', 'f13'] },
    { id: 'w2', kind: 'wire', label: 'W2', legs: ['j13', 'bn13'] },
  ];
  if (opts.noResistor) parts.push({ id: 'w3', kind: 'wire', label: 'W3', legs: ['h8', 'h12'] });
  else parts.push({ id: 'r1', kind: 'resistor', label: 'R1', ohms, legs: ['h8', 'h12'] });
  return { battery, parts };
}

describe('simulate', () => {
  it('470 Ω keeps a red LED safely lit at about 14.9 mA', () => {
    const r = simulate(ledCircuit(470));
    expect(r.converged).toBe(true);
    expect(r.current.get('d1')! * 1000).toBeCloseTo(14.9, 0);
    expect(r.led.get('d1')).toBe('lit');
    expect(r.short).toBe(false);
  });

  it('330 Ω lights it but over 20 mA', () => {
    const r = simulate(ledCircuit(330));
    expect(r.led.get('d1')).toBe('hot');
    expect(r.newlyBurnt).toEqual([]);
  });

  it('220 Ω burns it out, which stops the current', () => {
    const r = simulate(ledCircuit(220));
    expect(r.newlyBurnt).toEqual(['d1']);
    expect(r.led.get('d1')).toBe('burnt');
    expect(Math.abs(r.current.get('r1')!)).toBeLessThan(1e-6);
  });

  it('10 kΩ only makes it glow dimly', () => {
    const r = simulate(ledCircuit(10_000));
    expect(r.led.get('d1')).toBe('dim');
  });

  it('a reversed LED blocks current', () => {
    const r = simulate(ledCircuit(470, { reversed: true }));
    expect(r.led.get('d1')).toBe('reversed');
    expect(Math.abs(r.current.get('r1')!)).toBeLessThan(1e-6);
  });

  it('no resistor burns the LED instantly (and converges)', () => {
    const r = simulate(ledCircuit(0, { noResistor: true }));
    expect(r.newlyBurnt).toEqual(['d1']);
  });

  it('a wire across the rails is a short circuit', () => {
    const r = simulate({ battery, parts: [{ id: 'w', kind: 'wire', label: 'W1', legs: ['bp20', 'bn20'] }] });
    expect(r.short).toBe(true);
    expect(r.batteryCurrent).toBeCloseTo(18, 0);
  });

  it('an LED with both legs in one strip is shorted', () => {
    const r = simulate({
      battery,
      parts: [{ id: 'd1', kind: 'led', label: 'D1', legs: ['a5', 'b5'] }],
    });
    expect(r.led.get('d1')).toBe('shorted');
  });

  it('a lone part with nothing connected stays solvable', () => {
    const r = simulate({ battery, parts: [{ id: 'r1', kind: 'resistor', label: 'R1', ohms: 470, legs: ['c3', 'c7'] }] });
    expect(r.converged).toBe(true);
    expect(r.current.get('r1')).toBeCloseTo(0, 9);
  });
});
