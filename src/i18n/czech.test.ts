import { beforeAll, describe, expect, it } from 'vitest';
import { setLangForTests } from './index';
import type { ChallengeDef } from '../challenge/challenges';
import type { HexDef, RealmDef } from '../map/hexes';
import type { QuizBank } from '../quiz/quiz';

// The game's data is built when its modules load, so switch to Czech first, then load them.
let CHALLENGES: Record<string, ChallengeDef>;
let CAB: Record<string, Pick<ChallengeDef, 'id' | 'title' | 'brief' | 'success' | 'intro' | 'knowledge'> & { goals: { label: string }[] }>;
let HEXES: HexDef[];
let REALMS: RealmDef[];
let QUIZ_BANKS: Record<string, QuizBank>;
let seeded: (seed: number) => () => number;

beforeAll(async () => {
  setLangForTests('cs');
  ({ CHALLENGES } = await import('../challenge/challenges'));
  ({ CAB_CHALLENGES: CAB } = await import('../cabinet/cabChallenges'));
  ({ HEXES, REALMS } = await import('../map/hexes'));
  ({ QUIZ_BANKS } = await import('../quiz/banks'));
  ({ seeded } = await import('../quiz/quiz'));
});

/** Text that went wrong on the way: a missing value, or English left in the Czech version. */
function broken(s: string): boolean {
  const text = s.replace(/<[^>]*>/g, ' ');
  return /undefined|\bNaN\b|\[object /.test(text) || /\b(the|your|with)\b/i.test(text);
}

describe('the game in Czech', () => {
  it('names every world and hex in Czech', () => {
    for (const x of [...REALMS, ...HEXES]) {
      expect(x.title.trim(), x.id).not.toBe('');
      expect(broken(x.blurb), `${x.id}: ${x.blurb}`).toBe(false);
    }
    expect(HEXES.find((x) => x.id === 'measuring')!.title).toBe('Měření');
  });

  it('writes every challenge in Czech', () => {
    for (const c of Object.values(CHALLENGES)) {
      const texts = [c.title, c.brief, c.success, ...(c.intro ? [c.intro.kicker, c.intro.headline, c.intro.body, ...c.intro.tools, ...c.intro.knowledge] : []), ...c.knowledge.flatMap((k) => [k.title, k.html])];
      for (const s of texts) expect(broken(s), `${c.id}: ${s}`).toBe(false);
    }
  });

  it('writes every cabinet challenge in Czech', () => {
    for (const c of Object.values(CAB)) {
      const texts = [c.title, c.brief, c.success, ...c.goals.map((g) => g.label), ...(c.intro ? [c.intro.kicker, c.intro.headline, c.intro.body, ...c.intro.tools, ...c.intro.knowledge] : []), ...c.knowledge.flatMap((k) => [k.title, k.html])];
      for (const s of texts) expect(broken(s), `${c.id}: ${s}`).toBe(false);
    }
    expect(CAB['rly-first-rail'].title).toBe('První lišta');
  });

  it('asks every test question in Czech, with sound numbers', () => {
    for (const bank of Object.values(QUIZ_BANKS)) {
      for (const gen of bank.questions) {
        for (let seed = 1; seed <= 20; seed++) {
          const q = gen.make(seeded(seed));
          const texts = [q.prompt, q.explain, ...(q.kind === 'choice' ? q.options : [q.unit])];
          for (const s of texts) expect(broken(s), `${gen.id}: ${s}`).toBe(false);
          if (q.kind === 'choice') expect(new Set(q.options).size, `${gen.id}: ${q.options.join(' | ')}`).toBe(q.options.length);
        }
      }
    }
  });
});
