import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { legsValid } from '../circuit/rules';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { BATTERY, CHALLENGES, type GoalCtx } from './challenges';

const wire = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'wire', label: id.toUpperCase(), legs: [a, b] });
const res = (id: string, ohms: number, a: HoleId, b: HoleId): Part => ({ id, kind: 'resistor', label: id.toUpperCase(), legs: [a, b], ohms });
const led = (id: string, a: HoleId, k: HoleId): Part => ({ id, kind: 'led', label: id.toUpperCase(), legs: [a, k] });
const npn = (id: string, e: HoleId, c: HoleId): Part => ({ id, kind: 'npn', label: id.toUpperCase(), legs: [e, c] });
const sw = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'switch', label: id.toUpperCase(), legs: [a, b], closed: false });

/** Goals of a challenge for a board, every part placed where the breadboard would accept it. */
function goals(id: string, parts: Part[]): Record<string, boolean> {
  const placed: Part[] = [];
  for (const p of parts) {
    expect(legsValid({ battery: BATTERY, parts: placed }, p.kind, p.legs), `${p.id} at ${p.legs}`).toBe(true);
    placed.push(p);
  }
  const circuit: Circuit = { battery: { ...BATTERY }, parts };
  const sim = simulate(circuit);
  const ctx: GoalCtx = { sim, circuit, meter: null, reading: null, burntCount: 0, latched: new Set() };
  const def = CHALLENGES[id];
  return Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
}

/**
 * Q1 at f10–f12 (E 10, B 11, C 12), Q2 at f14–f16 (E 14, B 15, C 16). A: + rail → col 4 → switch → col 6 → 10 kΩ → base 11.
 * B: + on col 22 → switch → col 20 → 10 kΩ → base 15.
 */
const inputs = (): Part[] => [
  npn('q1', 'f10', 'f12'),
  npn('q2', 'f14', 'f16'),
  wire('wa', 'bp4', 'j4'),
  sw('sa', 'h4', 'h6'),
  res('ra', 10000, 'i6', 'i11'),
  wire('wp', 'bp22', 'j22'),
  sw('sb', 'i20', 'i22'),
  res('rb', 10000, 'j15', 'j20'),
];

describe('Logic Gates', () => {
  it('AND: stacked transistors, LED under Q2’s collector', () => {
    const parts = [...inputs(), wire('we', 'j10', 'bn10'), wire('wm', 'g12', 'g14'), led('d1', 'g18', 'h16'), res('r1', 470, 'h18', 'h22')];
    expect(Object.values(goals('lg-and', parts)).every(Boolean)).toBe(true);
    expect(goals('lg-or', parts).table).toBe(false);
  });

  it('OR: side by side', () => {
    const parts = [...inputs(), wire('we', 'j10', 'bn10'), wire('we2', 'j14', 'bn14'), wire('wc', 'g12', 'g16'), led('d1', 'g18', 'h16'), res('r1', 470, 'h18', 'h22')];
    expect(goals('lg-or', parts).table).toBe(true);
    expect(goals('lg-and', parts).table).toBe(false);
  });

  it('NAND and NOR: transistors steal the LED’s current from the output strip', () => {
    const out = (): Part[] => [res('r1', 470, 'h18', 'h22'), led('d1', 'g18', 'g19'), wire('wl', 'j19', 'bn19'), wire('we', 'j10', 'bn10')];
    const nand = [...inputs(), ...out(), wire('wc', 'g16', 'i18'), wire('wm', 'g12', 'g14')];
    expect(goals('lg-nand', nand).table).toBe(true);
    const nor = [...inputs(), ...out(), wire('wc', 'g16', 'i18'), wire('wc1', 'g12', 'j18'), wire('we2', 'j14', 'bn14')];
    expect(goals('lg-nor', nor).table).toBe(true);
    expect(goals('lg-nand', nor).table).toBe(false);
  });

  it('switches that carry the LED’s current do not count, even with transistors on the board', () => {
    // Plain AND from two switches in series, two idle transistors beside it.
    const parts = [
      npn('q1', 'a10', 'a12'),
      npn('q2', 'a14', 'a16'),
      wire('wp', 'bp4', 'j4'),
      sw('sa', 'h4', 'h6'),
      sw('sb', 'i6', 'i8'),
      res('r1', 470, 'j8', 'j12'),
      led('d1', 'g12', 'g13'),
      wire('wn', 'j13', 'bn13'),
    ];
    const g = goals('lg-and', parts);
    expect(g.parts).toBe(true);
    expect(g.table).toBe(false);
  });

  it('switches alone do not count when a dim LED keeps their current small', () => {
    // Two 10 kΩ side by side: 1.4 mA lights the LED, and the switches stay under the signal limit.
    const feed = [npn('q1', 'a24', 'a26'), npn('q2', 'a28', 'a30'), wire('wp', 'bp4', 'j4'), res('r1', 10000, 'i4', 'i8'), res('r2', 10000, 'h4', 'h8')];
    const series = [sw('sa', 'g8', 'g10'), sw('sb', 'f10', 'f12')];
    const parallel = [sw('sa', 'g8', 'g10'), sw('sb', 'f8', 'f10')];
    const boards: Record<string, Part[]> = {
      'lg-and': [...feed, ...series, led('d1', 'j12', 'j14'), wire('wn', 'i14', 'bn14')],
      'lg-or': [...feed, ...parallel, led('d1', 'j10', 'j12'), wire('wn', 'i12', 'bn12')],
      'lg-nand': [...feed, ...series, wire('ws', 'j12', 'bn12'), led('d1', 'j8', 'j9'), wire('wn', 'i9', 'bn9')],
      'lg-nor': [...feed, ...parallel, led('d1', 'j8', 'j10'), wire('wn', 'i10', 'bn10')],
    };
    for (const [id, parts] of Object.entries(boards)) {
      const g = goals(id, parts);
      expect(g.parts, id).toBe(true);
      expect(g.table, id).toBe(false);
    }
  });
});
