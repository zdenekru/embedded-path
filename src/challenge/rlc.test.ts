import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import type { Circuit, Part } from '../circuit/types';
import { coilKey, simulate, type SimResult } from '../sim/analyze';
import { CHALLENGES, type ChallengeDef, type GoalCtx } from './challenges';

/**
 * A bench like the challenge screen's: the clock, capacitors keeping their charge, coils their
 * current, latched and held goals.
 */
class Bench {
  readonly circuit: Circuit;
  clock = 0;
  sim!: SimResult;
  readonly latched = new Set<string>();
  private readonly since = new Map<string, number>();
  constructor(
    readonly def: ChallengeDef,
    parts: Part[],
    readonly meter: MeterState | null = null,
  ) {
    this.circuit = { battery: { ...def.battery }, parts };
    this.step(1e-4);
  }
  part(id: string): Part {
    return this.circuit.parts.find((p) => p.id === id)!;
  }
  /** One moment, dt seconds on. */
  step(dt: number): void {
    this.sim = simulate(this.circuit, this.meter, dt);
    for (const p of this.circuit.parts) {
      if (p.kind === 'capacitor') p.vC = p.burnt ? 0 : (this.sim.caps.get(p.id) ?? 0);
      if (p.kind === 'relay' || p.kind === 'inductor') p.coilA = this.sim.current.get(coilKey(p)) ?? 0;
    }
    for (const id of this.sim.newlyBurnt) this.part(id).burnt = true;
    this.goals();
  }
  /** Let `seconds` pass at 30 updates a second. */
  run(seconds: number): this {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 30) {
      this.clock += 1 / 30;
      this.step(1 / 30);
    }
    return this;
  }
  /** Change something (a switch, a probe): an instant. */
  act(fn: () => void): this {
    fn();
    this.step(1e-4);
    return this;
  }
  goals(): Record<string, boolean> {
    const ctx: GoalCtx = { sim: this.sim, circuit: this.circuit, meter: this.meter, reading: this.sim.meter, burntCount: 0, latched: this.latched };
    return Object.fromEntries(
      this.def.goals.map((g) => {
        if (this.latched.has(g.id)) return [g.id, true];
        let met = g.met(ctx);
        if (g.holdS) {
          if (!met) this.since.delete(g.id);
          else {
            if (!this.since.has(g.id)) this.since.set(g.id, this.clock);
            met = this.clock - this.since.get(g.id)! >= g.holdS - 1e-6;
          }
        }
        if (met && g.latch) this.latched.add(g.id);
        return [g.id, met];
      }),
    );
  }
  done(): boolean {
    return Object.values(this.goals()).every(Boolean);
  }
}

const wire = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'wire', label: id, legs: [a, b] });
const res = (id: string, ohms: number, a: HoleId, b: HoleId, extra: Partial<Part> = {}): Part => ({ id, kind: 'resistor', label: id, legs: [a, b], ohms, ...extra });
const cap = (id: string, uf: number, plus: HoleId, minus: HoleId, ratedV?: number): Part => ({ id, kind: 'capacitor', label: id, legs: [plus, minus], uf, ...(ratedV ? { ratedV } : {}) });
const led = (id: string, a: HoleId, k: HoleId, ledColor?: Part['ledColor']): Part => ({ id, kind: 'led', label: id, legs: [a, k], ...(ledColor ? { ledColor } : {}) });

describe('RLC Passives', () => {
  it('charge and hold: fills through 1 kΩ, keeps its charge with the switch off', () => {
    const meter = { ...newMeter(), mode: 'V' as const, red: { hole: 'i14' }, black: { hole: 'bn20' } };
    const b = new Bench(CHALLENGES['rlc-store'], [
      wire('w1', 'bp5', 'j5'),
      { id: 's1', kind: 'switch', label: 'S1', legs: ['h5', 'h7'], closed: false },
      res('r1', 1000, 'g7', 'g12'),
      cap('c1', 1000, 'f12', 'f14'),
      wire('w2', 'j14', 'bn14'),
    ], { ...meter, red: { hole: 'i12' }, black: { hole: 'i14' } });
    b.run(1);
    expect(b.goals().charged).toBe(false);
    b.act(() => (b.part('s1').closed = true)).run(1);
    expect(b.part('c1').vC!).toBeGreaterThan(5.4);
    expect(b.part('c1').vC!).toBeLessThan(6.2);
    b.run(3);
    expect(b.goals().charged).toBe(true);
    b.act(() => (b.part('s1').closed = false)).run(2);
    expect(b.goals().held).toBe(false);
    b.run(1.1);
    expect(b.done()).toBe(true);
  });

  const fade = (uf: number, ohms: number): Bench =>
    new Bench(CHALLENGES['rlc-fade'], [
      wire('w1', 'bp5', 'j5'),
      { id: 'pb', kind: 'button', label: 'PB1', legs: ['h5', 'h7'], closed: false },
      res('r1', 100, 'g7', 'g11'),
      cap('c1', uf, 'f11', 'f13'),
      wire('w2', 'j13', 'bn13'),
      res('r2', ohms, 'i11', 'i16'),
      led('d1', 'f16', 'f17'),
      wire('w3', 'j17', 'bn17'),
    ]);

  it('slow goodbye: 1000 µF with 1 kΩ glows long enough, with 470 Ω it does not', () => {
    for (const [ohms, ok] of [[1000, true], [470, false]] as const) {
      const b = fade(1000, ohms);
      b.act(() => (b.part('pb').closed = true)).run(1);
      expect(b.goals().on).toBe(true);
      b.act(() => (b.part('pb').closed = false)).run(3);
      expect(b.done()).toBe(ok);
    }
  });

  it('slow goodbye: a capacitor in series with the LED fills, blocks and never empties; the hint says so', () => {
    const b = new Bench(CHALLENGES['rlc-fade'], [
      wire('w1', 'bp1', 'j3'),
      { id: 'pb', kind: 'button', label: 'PB1', legs: ['h3', 'h5'], closed: false },
      wire('w2', 'i5', 'f8'),
      cap('c2', 470, 'g8', 'g10'),
      res('r1', 470, 'h10', 'h14'),
      led('d1', 'i14', 'i15'),
      wire('w3', 'j15', 'bn15'),
    ]);
    b.act(() => (b.part('pb').closed = true)).run(2);
    expect(b.goals().on).toBe(true);
    b.act(() => (b.part('pb').closed = false)).run(2);
    expect(b.part('c2').vC!).toBeGreaterThan(7);
    expect(b.goals().glow).toBe(false);
    const ctx = { sim: b.sim, circuit: b.circuit, meter: null, reading: null, burntCount: 0, latched: b.latched };
    expect(CHALLENGES['rlc-fade'].hint(ctx).text).toMatch(/in series/);
  });

  it('one time constant: 10 kΩ × 470 µF, from empty past 5.7 V in about 4.7 s', () => {
    const meter: MeterState = { ...newMeter(), mode: 'V', red: { hole: 'i12' }, black: { hole: 'bn20' } };
    const b = new Bench(CHALLENGES['rlc-tau'], [
      wire('w1', 'bp5', 'j5'),
      { id: 's1', kind: 'switch', label: 'S1', legs: ['h5', 'h7'], closed: false },
      res('r1', 10000, 'g7', 'g12'),
      cap('c1', 470, 'f12', 'f14'),
      wire('w2', 'j14', 'bn14'),
    ], meter);
    expect(b.goals().tau).toBe(true);
    expect(b.goals().empty).toBe(true);
    b.act(() => (b.part('s1').closed = true)).run(4.4);
    expect(b.goals().curve).toBe(false);
    b.run(0.6);
    expect(b.done()).toBe(true);
    // 47 kΩ × 470 µF is far too slow.
    const slow = new Bench(CHALLENGES['rlc-tau'], [wire('w1', 'bp5', 'j5'), res('r1', 47000, 'g5', 'g12'), cap('c1', 470, 'f12', 'f14'), wire('w2', 'j14', 'bn14')]);
    expect(slow.goals().tau).toBe(false);
  });
});

describe('Cap Types', () => {
  const charge = (parts: Part[]): Bench => new Bench(CHALLENGES['ct-rating'], [wire('w1', 'bp5', 'j5'), res('r1', 100, 'i5', 'i10'), ...parts]).run(3);

  it('a 6.3 V can on 9 V pops', () => {
    const b = charge([cap('c1', 1000, 'f10', 'f12', 6.3), wire('w2', 'j12', 'bn12')]);
    expect(b.part('c1').burnt).toBe(true);
    expect(b.done()).toBe(false);
  });

  it('three 16 V cans side by side store enough', () => {
    const b = charge([
      cap('c1', 470, 'f10', 'f12', 16), wire('w2', 'j12', 'bn12'),
      wire('w3', 'h10', 'h16'), cap('c2', 470, 'f16', 'f18', 16), wire('w4', 'j18', 'bn18'),
      wire('w5', 'g16', 'g22'), cap('c3', 470, 'f22', 'f24', 16), wire('w6', 'j24', 'bn24'),
    ]);
    expect(b.done()).toBe(true);
  });

  it('two 2200 µF 6.3 V in series share the 9 V and store enough', () => {
    const b = charge([cap('c1', 2200, 'f10', 'f12', 6.3), cap('c2', 2200, 'g12', 'g14', 6.3), wire('w2', 'j14', 'bn14')]);
    expect(b.part('c1').burnt || b.part('c2').burnt).toBeFalsy();
    expect(b.done()).toBe(true);
  });
});

describe('SMD Codes', () => {
  const smd = (id: string, code: string, ohms: number, a: HoleId, b: HoleId): Part => res(id, ohms, a, b, { unmarked: code, smd: true });
  const loop = (rs: Part[], end: number): Part[] => [wire('w1', 'bp5', 'j5'), ...rs, led('d1', `f${end}` as HoleId, `f${end + 1}` as HoleId), wire('w2', `j${end + 1}` as HoleId, `bn${end + 1}` as HoleId)];

  it('three digits: 471 bright, 472 dim', () => {
    const b = new Bench(CHALLENGES['smd-three'], loop([smd('r1', '471', 470, 'i5', 'i10')], 10));
    expect(b.goals().bright).toBe(true);
    b.act(() => (b.part('r1').ohms = 4700));
    expect(b.done()).toBe(true);
  });

  it('four digits: 2201 for 3 mA, 4700 + 68R0 for 13 mA', () => {
    const b = new Bench(CHALLENGES['smd-four'], loop([smd('r1', '2201', 2200, 'i5', 'i10')], 10));
    expect(b.goals().three).toBe(true);
    const two = new Bench(CHALLENGES['smd-four'], loop([smd('r1', '4700', 470, 'i5', 'i10'), smd('r2', '68R0', 68, 'h10', 'h14')], 14));
    expect(two.goals().thirteen).toBe(true);
  });
});

describe('Coils', () => {
  it('just a wire: about 25 Ω, and an LED lights through it', () => {
    const meter: MeterState = { ...newMeter(), mode: 'ohm', red: { hole: 'i12' }, black: { hole: 'i15' } };
    const b = new Bench(CHALLENGES['cl-dc'], [{ id: 'l1', kind: 'inductor', label: 'L1', legs: ['h12', 'h15'] }], meter);
    expect(b.sim.meter?.value).toBeCloseTo(25, 0);
    expect(b.goals().ohms).toBe(true);
    b.act(() => b.circuit.parts.push(wire('w1', 'bp12', 'j12'), res('r1', 470, 'g15', 'g20'), led('d1', 'f20', 'f21'), wire('w2', 'j21', 'bn21')));
    expect(b.done()).toBe(true);
  });

  const boost = (anodeAtMinusEnd: boolean): Bench =>
    new Bench(CHALLENGES['cl-boost'], [
      wire('w1', 'bp10', 'j10'),
      { id: 'pb', kind: 'button', label: 'PB1', legs: ['i10', 'i12'], closed: false },
      { id: 'l1', kind: 'inductor', label: 'L1', legs: ['h12', 'h15'] },
      wire('w2', 'j15', 'bn15'),
      anodeAtMinusEnd ? led('d1', 'g15', 'g12', 'blue') : led('d1', 'g12', 'g15', 'blue'),
    ]);

  it('more than the battery: the kick flashes the blue LED the right way round', () => {
    const b = boost(true);
    expect(b.sim.led.get('d1')).not.toBe('lit');
    b.act(() => (b.part('pb').closed = true));
    expect(b.goals().charge).toBe(true);
    b.act(() => (b.part('pb').closed = false));
    expect(b.done()).toBe(true);
    const wrong = boost(false);
    wrong.act(() => (wrong.part('pb').closed = true)).act(() => (wrong.part('pb').closed = false));
    expect(wrong.goals().flash).toBe(false);
  });
});
