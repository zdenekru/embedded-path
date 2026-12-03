import { describe, expect, it } from 'vitest';
import type { Circuit, Part } from '../circuit/types';
import type { MeterState } from '../circuit/meter';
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

describe('multimeter', () => {
  const meter = (mode: MeterState['mode'], red: string | null, black: string | null): MeterState => ({
    mode,
    red: red ? { hole: red } : { park: { x: 0, y: 0 } },
    black: black ? { hole: black } : { park: { x: 0, y: 0 } },
    fuseBlown: false,
  });

  it('reads the battery voltage, negative with swapped probes', () => {
    const c: Circuit = { battery, parts: [] };
    expect(simulate(c, meter('V', 'bp20', 'bn20')).meter!.text).toBe('9.00');
    expect(simulate(c, meter('V', 'bn20', 'bp20')).meter!.text).toBe('-9.00');
  });

  it('shows the voltage split between LED and resistor', () => {
    const c = ledCircuit(470);
    const led = simulate(c, meter('V', 'f12', 'f13')).meter!.value!;
    const res = simulate(c, meter('V', 'h8', 'h12')).meter!.value!;
    expect(led).toBeCloseTo(2.0, 1);
    expect(led + res).toBeCloseTo(9, 1);
  });

  it('measures current in series, and the fuse blows across the battery', () => {
    const c = ledCircuit(470);
    c.parts = c.parts.filter((p) => p.id !== 'w2'); // open the return path
    const r = simulate(c, meter('mA', 'j13', 'bn13'));
    expect(r.meter!.value! * 1000).toBeCloseTo(14.8, 0);
    expect(r.led.get('d1')).toBe('lit');
    const fuse = simulate({ battery, parts: [] }, meter('mA', 'bp20', 'bn20'));
    expect(fuse.meter!.status).toBe('FUSE');
    expect(fuse.meter!.fuseJustBlew).toBe(true);
    expect(fuse.short).toBe(false);
  });

  it('measures a loose resistor, refuses a powered one, and reads OL when open', () => {
    const lone: Circuit = { battery, parts: [{ id: 'r', kind: 'resistor', label: 'R1', ohms: 680, legs: ['c3', 'c7'] }] };
    expect(simulate(lone, meter('ohm', 'b3', 'b7')).meter!.text).toBe('680.0');
    expect(simulate(ledCircuit(470), meter('ohm', 'h8', 'h12')).meter!.status).toBe('Err');
    expect(simulate(lone, meter('ohm', 'b3', 'b20')).meter!.status).toBe('OL');
  });
});

describe('resistor burnout', () => {
  it('a small resistor straight across the battery burns out', () => {
    const r = simulate({
      battery,
      parts: [
        { id: 'r', kind: 'resistor', label: 'R1', ohms: 68, legs: ['c3', 'c7'] },
        { id: 'w1', kind: 'wire', label: 'W1', legs: ['tp3', 'a3'] },
        { id: 'w2', kind: 'wire', label: 'W2', legs: ['tn7', 'a7'] },
        { id: 'w3', kind: 'wire', label: 'W3', legs: ['tp1', 'bp1'] },
        { id: 'w4', kind: 'wire', label: 'W4', legs: ['tn1', 'bn1'] },
      ],
    });
    expect(r.newlyBurnt).toEqual(['r']);
    expect(r.current.get('r')).toBe(0);
  });
});
