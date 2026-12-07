import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { legsValid, timerPins } from '../circuit/rules';
import type { Part } from '../circuit/types';
import { BATTERY, CHALLENGES } from './challenges';
import { Bench, wire } from './testBench';

const res = (id: string, ohms: number, a: HoleId, b: HoleId): Part => ({ id, kind: 'resistor', label: id, legs: [a, b], ohms });
const cap = (id: string, uf: number, plus: HoleId, minus: HoleId): Part => ({ id, kind: 'capacitor', label: id, legs: [plus, minus], uf });
const led = (id: string, a: HoleId, k: HoleId): Part => ({ id, kind: 'led', label: id, legs: [a, k] });
const button = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'button', label: id, legs: [a, b], closed: false });
const chip = (): Part => ({ id: 'u1', kind: 'timer', label: 'U1', legs: ['f10', 'e10'] });

function placeable(parts: Part[]): void {
  const placed: Part[] = [];
  for (const p of parts) {
    expect(legsValid({ battery: BATTERY, parts: placed }, p.kind, p.legs), `${p.id} at ${p.legs}`).toBe(true);
    placed.push(p);
  }
}

/** Pins of U1: 1 f10, 2 f11, 3 f12, 4 f13, 5 e13, 6 e12, 7 e11, 8 e10. Power, RESET high, LED on OUT. */
const base = (): Part[] => [
  chip(),
  wire('gnd', 'j10', 'bn10'),
  wire('vcc', 'a10', 'bp1'),
  wire('rst', 'j13', 'bp13'),
  res('ro', 470, 'h12', 'h16'),
  led('d1', 'g16', 'g17'),
  wire('wl', 'j17', 'bn17'),
];

/** R1 1 kΩ + → DIS, R2 from DIS to THR, THR joined to TRIG, C from THR to −. */
const astable = (uf: number): Part[] => [
  ...base(),
  res('r1', 1000, 'c11', 'c3'),
  wire('r1v', 'a3', 'bp3'),
  res('r2', 10000, 'b11', 'b16'),
  wire('w6', 'a16', 'a12'),
  wire('w26', 'g11', 'd12'),
  cap('c1', uf, 'c12', 'c14'),
  wire('wc', 'a14', 'bn14'),
];

describe('555 Timer', () => {
  it('sits across the gap with pins numbered anticlockwise from the notch', () => {
    expect(timerPins(['f10', 'e10'])).toEqual(['f10', 'f11', 'f12', 'f13', 'e13', 'e12', 'e11', 'e10']);
    expect(timerPins(['e13', 'f13'])).toEqual(['e13', 'e12', 'e11', 'e10', 'f10', 'f11', 'f12', 'f13']);
    expect(timerPins(['f10', 'f13'])).toBeNull();
  });

  it('blinky: 1 kΩ, 10 kΩ, 100 µF blink about once every 1.45 s', () => {
    const parts = astable(100);
    placeable(parts);
    const b = new Bench(CHALLENGES['nt-blink'], parts);
    b.run(6);
    const u = b.part('u1');
    expect(u.lastHighS!).toBeGreaterThan(0.65);
    expect(u.lastHighS!).toBeLessThan(0.85);
    expect(u.lastLowS!).toBeGreaterThan(0.6);
    expect(u.lastLowS!).toBeLessThan(0.8);
    expect(b.done()).toBe(true);
  });

  it('blinky: 10 µF blinks, but ten times too fast', () => {
    const b = new Bench(CHALLENGES['nt-blink'], astable(10));
    b.run(3);
    const g = b.goals();
    expect(g.osc).toBe(true);
    expect(g.rate).toBe(false);
  });

  it('a floating RESET pin holds the output low', () => {
    const parts = astable(100).filter((p) => p.id !== 'rst');
    const b = new Bench(CHALLENGES['nt-blink'], parts);
    b.run(3);
    expect(b.part('u1').flips ?? 0).toBe(0);
    expect(b.goals().power).toBe(false);
  });

  it('stairwell light: one press, about 5.2 s of light (1.1 · 47 kΩ · 100 µF)', () => {
    const parts = [
      ...base(),
      res('rp', 10000, 'i11', 'i5'),
      wire('rpv', 'j5', 'bp5'),
      button('sw', 'h11', 'h8'),
      wire('swg', 'j8', 'bn8'),
      wire('w67', 'd11', 'd12'),
      res('rt', 47000, 'c11', 'c4'),
      wire('rtv', 'a4', 'bp4'),
      cap('c1', 100, 'c12', 'c14'),
      wire('wc', 'a14', 'bn14'),
    ];
    placeable(parts);
    const b = new Bench(CHALLENGES['nt-oneshot'], parts);
    b.run(0.5);
    expect(b.goals().idle).toBe(true);
    b.act(() => (b.part('sw').closed = true));
    b.run(0.2);
    expect(b.goals().press).toBe(true);
    b.act(() => (b.part('sw').closed = false));
    b.run(4);
    expect(b.sim.led.get('d1')).toBe('lit');
    b.run(2);
    expect(b.sim.led.get('d1')).not.toBe('lit');
    const t = b.part('u1').lastHighS!;
    expect(t).toBeGreaterThan(4.9);
    expect(t).toBeLessThan(5.6);
    expect(b.done()).toBe(true);
  });
});
