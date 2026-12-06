import { describe, expect, it } from 'vitest';
import { HEXES, challengeCode, hexCenter, hexRadius, hexStatus } from './hexes';
import { QUIZ_BANKS } from '../quiz/banks';

const main = HEXES.filter((x) => !x.parent);
const sides = HEXES.filter((x) => x.parent && !x.quiz);
const quizzes = HEXES.filter((x) => x.quiz);

function segmentDistance(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

describe('hex map layout', () => {
  it('has unique ids and valid references', () => {
    const ids = HEXES.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const x of HEXES) for (const r of [...x.requires, ...(x.parent ? [x.parent] : [])]) expect(ids).toContain(r);
  });

  it('gives every hex a unique code: 2–3 letters, or its parent’s code and a number', () => {
    const codes = HEXES.map((x) => x.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const x of main) expect(x.code).toMatch(/^[A-Z]{2,3}$/);
    for (const x of sides) expect(x.code).toMatch(new RegExp(`^${HEXES.find((p) => p.id === x.parent)!.code}-\\d+$`));
  });

  it('gives every challenge a code unique among all hex and challenge codes', () => {
    const codes = [...HEXES.map((x) => x.code), ...HEXES.flatMap((x) => x.challenges.map((c) => challengeCode(x, c)))];
    expect(new Set(codes).size).toBe(codes.length);
    const power = HEXES.find((x) => x.id === 'power')!;
    expect(challengeCode(power, 'pw-heat')).toBe('ME-2-1');
    expect(challengeCode(HEXES.find((x) => x.id === 'transistors')!, 'tr-gain')).toBe('TR-0-3');
  });

  it('gives every main hex with challenges exactly one test diamond, with a question bank', () => {
    for (const m of main.filter((x) => x.challenges.length > 0)) {
      const mine = quizzes.filter((q) => q.parent === m.id);
      expect(mine.length, m.id).toBe(1);
      expect(mine[0].code).toBe(`${m.code}-T`);
      const bank = QUIZ_BANKS[m.id];
      expect(bank, `${m.id} needs a question bank`).toBeDefined();
      expect(bank.ask).toBeGreaterThanOrEqual(3);
      expect(bank.ask).toBeLessThanOrEqual(5);
      expect(bank.questions.length).toBeGreaterThanOrEqual(bank.ask);
    }
    expect(quizzes.every((q) => QUIZ_BANKS[q.parent!])).toBe(true);
  });

  it('puts every hex somewhere free', () => {
    const all = HEXES.map((x) => ({ x, c: hexCenter(x), r: hexRadius(x) }));
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const d = Math.hypot(all[i].c.x - all[j].c.x, all[i].c.y - all[j].c.y);
        expect(d, `${all[i].x.id} vs ${all[j].x.id}`).toBeGreaterThan(all[i].r + all[j].r);
      }
    }
  });

  it('keeps side hexes off the traces between main hexes', () => {
    for (const s of [...sides, ...quizzes]) {
      for (const m of main) {
        for (const req of m.requires) {
          const d = segmentDistance(hexCenter(s), hexCenter(m), hexCenter(main.find((x) => x.id === req)!));
          expect(d, `${s.id} on ${m.id}–${req}`).toBeGreaterThan(hexRadius(s) + 6);
        }
      }
    }
  });

  it('shows side hexes with their parent, as soon, and never needs them', () => {
    const mastered = new Set(['first-light']);
    const st = (id: string): string => hexStatus(HEXES.find((x) => x.id === id)!, (h) => mastered.has(h));
    expect(st('light-sensor')).toBe('hidden'); // parent Voltage Divider not revealed yet
    expect(st('led-colours')).toBe('available'); // parent First Light is mastered
    expect(st('continuity')).toBe('locked'); // has challenges; parent Measuring revealed but not mastered
    mastered.add('measuring');
    expect(st('continuity')).toBe('available');
    mastered.add('series-parallel');
    expect(st('light-sensor')).toBe('soon'); // no challenges yet; parent Voltage Divider is revealed
    expect(st('zener')).toBe('hidden'); // Diodes not revealed yet
    for (const m of main) expect(m.requires.some((r) => sides.some((s) => s.id === r))).toBe(false);
  });
});

describe('crowns and completion', () => {
  it('crowns a main hex only with every playable off-shoot and the test mastered', async () => {
    const { isCrowned, playableChildren } = await import('./hexes');
    const sw = HEXES.find((x) => x.id === 'switches')!;
    const kids = playableChildren(sw).map((x) => x.id);
    expect(kids).toContain('switches-test');
    const done = new Set(['switches', ...kids]);
    expect(isCrowned(sw, (id) => done.has(id))).toBe(true);
    done.delete('switches-test');
    expect(isCrowned(sw, (id) => done.has(id))).toBe(false);
    // "Coming soon" off-shoots do not block: Rectifiers' Voltage Doubler has no content.
    const re = HEXES.find((x) => x.id === 'rectifiers')!;
    expect(playableChildren(re).map((x) => x.id)).not.toContain('doubler');
  });

  it('counts every challenge and test once', async () => {
    const { completion } = await import('./hexes');
    const none = completion(() => false, () => false);
    const challenges = HEXES.reduce((n, x) => n + x.challenges.length, 0);
    const tests = HEXES.filter((x) => x.quiz).length;
    expect(none).toEqual({ done: 0, total: challenges + tests });
    const all = completion(() => true, () => true);
    expect(all.done).toBe(all.total);
  });
});
