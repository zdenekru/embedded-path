import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { legsValid } from '../circuit/rules';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { BATTERY, CHALLENGES, type GoalCtx } from './challenges';

const wire = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'wire', label: id.toUpperCase(), legs: [a, b] });
const res = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'resistor', label: 'R1', legs: [a, b], ohms: 470 });
const led = (a: HoleId, k: HoleId): Part => ({ id: 'd1', kind: 'led', label: 'D1', legs: [a, k] });
const sw = (n: number, a: HoleId, b: HoleId): Part => ({ id: `s${n}`, kind: 'switch', label: `S${n}`, legs: [a, b], closed: false });

function goals(id: string, parts: Part[]): Record<string, boolean> {
  const placed: Part[] = [];
  for (const p of parts) {
    expect(legsValid({ battery: BATTERY, parts: placed }, p.kind, p.legs), `${p.id} at ${p.legs}`).toBe(true);
    placed.push(p);
  }
  const circuit: Circuit = { battery: { ...BATTERY }, parts };
  const ctx: GoalCtx = { sim: simulate(circuit), circuit, meter: null, reading: null, burntCount: 0, latched: new Set() };
  return Object.fromEntries(CHALLENGES[id].goals.map((g) => [g.id, g.met(ctx)]));
}

/** + rail → 470 Ω (col 5 → 9) → LED (9 → 10) → −. Column 9 is the output strip. */
const lamp = (): Part[] => [wire('wp', 'bp5', 'j5'), res('r1', 'i5', 'i9'), led('g9', 'g10'), wire('wn', 'j10', 'bn10')];

describe('Switch Logic', () => {
  it('NOT: a switch from the output strip to − steals the LED’s current', () => {
    const not = [...lamp(), sw(1, 'f9', 'f11'), wire('ws', 'j11', 'bn11')];
    expect(Object.values(goals('sl-not', not)).every(Boolean)).toBe(true);
    // In the LED's path instead, it is a plain light switch: wrong way round.
    const plain = [wire('wp', 'bp3', 'j3'), sw(1, 'i3', 'i5'), res('r1', 'h5', 'h9'), led('g9', 'g10'), wire('wn', 'j10', 'bn10')];
    expect(goals('sl-not', plain).table).toBe(false);
  });

  it('NAND: two switches in series across the LED', () => {
    const nand = [...lamp(), sw(1, 'f9', 'f11'), sw(2, 'g11', 'g13'), wire('ws', 'j13', 'bn13')];
    expect(Object.values(goals('sl-nand', nand)).every(Boolean)).toBe(true);
    // Side by side they make NOR, not NAND.
    const nor = [...lamp(), sw(1, 'f9', 'f11'), sw(2, 'h9', 'h11'), wire('ws', 'j11', 'bn11')];
    expect(goals('sl-nand', nor).table).toBe(false);
  });

  it('S1 AND (S2 OR S3): the key in series with two switches side by side, whichever switch is which', () => {
    const combo = [wire('wp', 'bp3', 'j3'), sw(1, 'i3', 'i5'), sw(2, 'h5', 'h7'), sw(3, 'g5', 'g7'), res('r1', 'j7', 'j11'), led('h11', 'h12'), wire('wn', 'j12', 'bn12')];
    expect(Object.values(goals('sl-combo', combo)).every(Boolean)).toBe(true);
    // Labels swapped (the key placed last): still accepted.
    const relabelled = combo.map((p) => (p.id === 's1' ? { ...p, label: 'S3' } : p.id === 's3' ? { ...p, label: 'S1' } : p));
    expect(goals('sl-combo', relabelled).table).toBe(true);
    // All three side by side: OR of three, wrong.
    const or3 = [wire('wp', 'bp3', 'j3'), sw(1, 'i3', 'i5'), sw(2, 'h3', 'h5'), sw(3, 'g3', 'g5'), res('r1', 'j5', 'j9'), led('h9', 'h10'), wire('wn', 'j10', 'bn10')];
    expect(goals('sl-combo', or3).table).toBe(false);
  });
});
