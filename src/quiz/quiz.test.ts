import { describe, expect, it } from 'vitest';
import { HEXES, hexStatus } from '../map/hexes';
import { QUIZ_BANKS } from './banks';
import { drawQuiz, isRight, nice, parseAnswer, seeded } from './quiz';

describe('test diamonds', () => {
  it('every question builds sensibly for many random draws, and its own answer passes', () => {
    for (const bank of Object.values(QUIZ_BANKS)) {
      const ids = bank.questions.map((g) => g.id);
      expect(new Set(ids).size, bank.hexId).toBe(ids.length);
      for (const gen of bank.questions) {
        for (let seed = 1; seed <= 60; seed++) {
          const q = gen.make(seeded(seed));
          expect(q.prompt.length, gen.id).toBeGreaterThan(10);
          expect(q.explain.length, gen.id).toBeGreaterThan(10);
          if (q.kind === 'choice') {
            expect(new Set(q.options).size, gen.id).toBe(q.options.length);
            expect(q.options[q.answer], gen.id).toBeDefined();
            expect(isRight(q, q.answer)).toBe(true);
            expect(isRight(q, (q.answer + 1) % q.options.length)).toBe(false);
          } else {
            expect(Number.isFinite(q.answer) && q.answer > 0, gen.id).toBe(true);
            // What the explanation prints, rounded to 3 digits, is accepted; half as much is not.
            expect(isRight(q, nice(q.answer)), `${gen.id}: ${q.answer}`).toBe(true);
            expect(isRight(q, String(q.answer / 2))).toBe(false);
          }
        }
      }
    }
  });

  it('numbers vary between tries', () => {
    const gen = QUIZ_BANKS['first-light'].questions.find((g) => g.id === 'fl-resistor')!;
    const answers = new Set(Array.from({ length: 30 }, (_, i) => (gen.make(seeded(i + 1)) as { answer: number }).answer));
    expect(answers.size).toBeGreaterThan(4);
  });

  it('a try asks 3–5 different questions', () => {
    for (const bank of Object.values(QUIZ_BANKS)) {
      const qs = drawQuiz(bank, seeded(7));
      expect(qs.length).toBe(bank.ask);
      expect(new Set(qs.map((x) => x.id)).size).toBe(qs.length);
    }
  });

  it('reads typed numbers with a comma or a dot', () => {
    expect(parseAnswer(' 3,5 ')).toBe(3.5);
    expect(parseAnswer('470')).toBe(470);
    expect(Number.isNaN(parseAnswer('470 Ω'))).toBe(true);
    expect(isRight({ kind: 'number', prompt: '', unit: 'Ω', answer: 466.67, explain: '' }, '467')).toBe(true);
    expect(isRight({ kind: 'number', prompt: '', unit: 'Ω', answer: 466.67, explain: '' }, '')).toBe(false);
  });

  it('takes a Czech decimal comma as well as a dot', () => {
    expect(parseAnswer('4,7')).toBe(4.7);
    expect(parseAnswer('0,63')).toBe(0.63);
    expect(parseAnswer(',5')).toBe(0.5);
    expect(Number.isNaN(parseAnswer('4,7,1'))).toBe(true);
    const q = { kind: 'number' as const, prompt: '', unit: 'kΩ', answer: 4.7, explain: '' };
    expect(isRight(q, '4,7')).toBe(true);
    expect(isRight(q, '4.7')).toBe(true);
    expect(isRight(q, '47')).toBe(false);
  });

  it('appears with its parent, unlocks when the parent is mastered, never blocks progress', () => {
    const mastered = new Set<string>();
    const st = (id: string): string => hexStatus(HEXES.find((x) => x.id === id)!, (h) => mastered.has(h));
    expect(st('measuring-test')).toBe('hidden');
    mastered.add('first-light');
    expect(st('first-light-test')).toBe('available');
    expect(st('measuring-test')).toBe('locked');
    mastered.add('first-light-test');
    expect(st('first-light-test')).toBe('mastered');
    for (const h of HEXES) expect(h.requires.some((r) => r.endsWith('-test'))).toBe(false);
  });
});
