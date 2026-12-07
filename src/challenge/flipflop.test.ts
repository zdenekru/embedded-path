import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { legsValid } from '../circuit/rules';
import type { Part } from '../circuit/types';
import { BATTERY, CHALLENGES } from './challenges';
import { Bench, wire } from './testBench';

const res = (id: string, ohms: number, a: HoleId, b: HoleId): Part => ({ id, kind: 'resistor', label: id, legs: [a, b], ohms });
const led = (id: string, a: HoleId, k: HoleId): Part => ({ id, kind: 'led', label: id, legs: [a, k] });
const npn = (id: string, e: HoleId, c: HoleId): Part => ({ id, kind: 'npn', label: id, legs: [e, c] });
const button = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'button', label: id, legs: [a, b], closed: false });

/** Every part where the breadboard would accept it, in order. */
function placeable(parts: Part[]): void {
  const placed: Part[] = [];
  for (const p of parts) {
    expect(legsValid({ battery: BATTERY, parts: placed }, p.kind, p.legs), `${p.id} at ${p.legs}`).toBe(true);
    placed.push(p);
  }
}

function press(b: Bench, id: string, down: boolean): void {
  b.act(() => (b.part(id).closed = down));
}

describe('Flip-Flops', () => {
  it('one bit of memory: SET and RESET flip the prebuilt latch, and it remembers', () => {
    const def = CHALLENGES['ff-latch'];
    const parts = [
      ...def.initial!.map((p) => ({ ...p })),
      // SET: Q2's base (column 15) → button → column 12 → − rail.
      button('set', 'i15', 'i12'),
      wire('ws', 'j12', 'bn12'),
      // RESET: Q1's base (column 7) → button → column 10 → − rail.
      button('rst', 'i7', 'i10'),
      wire('wr', 'j10', 'bn10'),
    ];
    placeable(parts);
    const b = new Bench(def, parts);
    press(b, 'set', true);
    expect(b.goals().set).toBe(true);
    press(b, 'set', false);
    b.run(1);
    expect(b.goals().keep).toBe(true);
    press(b, 'rst', true);
    press(b, 'rst', false);
    b.run(1);
    expect(b.done()).toBe(true);
    expect(b.sim.led.get('d2')).toBe('lit');
    expect(b.sim.led.get('d1')).not.toBe('lit');
  });

  it('burglar alarm: the player’s own latch, ALARM LED on Q1, a plain 1 kΩ on Q2', () => {
    const def = CHALLENGES['ff-alarm'];
    // Q1 E 8, B 9, C 10; Q2 E 20, B 21, C 22 (both in row f). Cross: C10 → B21 and C22 → B9 via the top half.
    const parts = [
      npn('q1', 'f8', 'f10'),
      wire('we1', 'j8', 'bn8'),
      led('d1', 'h12', 'h10'),
      res('r1', 470, 'i12', 'i16'),
      wire('wp1', 'bp16', 'j16'),
      npn('q2', 'f20', 'f22'),
      wire('we2', 'j20', 'bn20'),
      res('r2', 1000, 'h22', 'h26'),
      wire('wp2', 'bp26', 'j26'),
      // The cross links run through the top half: C10 → jumper up → 10 kΩ → jumpers to B21, and back.
      wire('wx1', 'g10', 'e10'),
      res('rx1', 10000, 'd10', 'd17'),
      wire('wx2', 'c17', 'c21'),
      wire('wx3', 'a21', 'g21'),
      wire('wy1', 'g22', 'e23'),
      res('ry1', 10000, 'd23', 'd15'),
      wire('wy2', 'b15', 'b9'),
      wire('wy3', 'a9', 'g9'),
      // DOOR: Q2's base → − ; RESET: Q1's base → −.
      button('door', 'i21', 'i24'),
      wire('wd', 'j24', 'bn24'),
      button('rst', 'i9', 'i6'),
      wire('wr', 'j6', 'bn6'),
    ];
    placeable(parts);
    const b = new Bench(def, parts);
    // Whatever state it starts in: RESET and let go first.
    press(b, 'rst', true);
    press(b, 'rst', false);
    expect(b.goals().quiet).toBe(true);
    press(b, 'door', true);
    expect(b.goals().trip).toBe(true);
    press(b, 'door', false);
    b.run(0.5);
    expect(b.goals().stays).toBe(true);
    press(b, 'rst', true);
    press(b, 'rst', false);
    expect(b.done()).toBe(true);
  });

  it('a circuit without the ring forgets: the alarm goes dark when DOOR is let go', () => {
    const def = CHALLENGES['ff-alarm'];
    // DOOR feeds Q1's base directly; no cross-coupling.
    const parts = [
      npn('q1', 'f8', 'f10'),
      wire('we1', 'j8', 'bn8'),
      led('d1', 'h12', 'h10'),
      res('r1', 470, 'i12', 'i16'),
      wire('wp1', 'bp16', 'j16'),
      npn('q2', 'f20', 'f22'),
      wire('we2', 'j20', 'bn20'),
      res('rb', 10000, 'g9', 'g3'),
      button('door', 'h3', 'h1'),
      wire('wd', 'j1', 'bp1'),
      button('rst', 'i9', 'i6'),
      wire('wr', 'j6', 'bn6'),
    ];
    const b = new Bench(def, parts);
    expect(b.goals().quiet).toBe(true);
    press(b, 'door', true);
    expect(b.goals().trip).toBe(true);
    press(b, 'door', false);
    expect(b.goals().stays).toBe(false);
  });
});
