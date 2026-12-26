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

  it('writes every air level and its parts in Czech', async () => {
    const { AIR_LEVELS } = await import('../air/airChallenges');
    const { PRODUCTS } = await import('../air/air');
    for (const c of AIR_LEVELS) {
      const texts = [c.title, c.brief, c.success, c.tip, ...c.goals.map((g) => g.label), ...(c.intro ? [c.intro.kicker, c.intro.headline, c.intro.body, ...c.intro.tools, ...c.intro.knowledge] : []), ...c.knowledge.flatMap((k) => [k.title, k.html])];
      for (const s of texts) expect(broken(s), `${c.id}: ${s}`).toBe(false);
    }
    for (const p of Object.values(PRODUCTS)) expect(broken(`${p.name} ${p.what}`), p.name).toBe(false);
    expect(AIR_LEVELS[1].title).toBe('Tlačit i táhnout');
  });

  it('writes every PLC level, challenge and machine in Czech', async () => {
    const { PLC_LEVELS, FBD_LEVELS, FREE_PLANTS, ANALOG_PLANTS } = await import('../plc/plcChallenges');
    const { ST_LEVELS } = await import('../plc/stChallenges');
    const { PLC_PRACTICE } = await import('../practice/plcPractice');
    for (const c of [...PLC_LEVELS, ...ST_LEVELS, ...FBD_LEVELS, ...PLC_PRACTICE]) {
      const texts = [c.title, c.brief, c.success, ...c.goals.map((g) => g.label), ...(c.intro ? [c.intro.kicker, c.intro.headline, c.intro.body, ...c.intro.tools, ...c.intro.knowledge] : []), ...c.knowledge.flatMap((k) => [k.title, k.html])];
      for (const s of texts) expect(broken(s), `${c.id}: ${s}`).toBe(false);
    }
    for (const p of [...PLC_LEVELS, ...ST_LEVELS, ...FBD_LEVELS, ...PLC_PRACTICE].map((c) => c.plant).concat(FREE_PLANTS, ANALOG_PLANTS)) {
      for (const s of [p.title, ...[...p.inputs, ...p.outputs].map((x) => x.name), ...p.controls.map((x) => x.label), p.draw(p.fresh(), [true, true, false, false])]) expect(broken(s), `${p.id}: ${s}`).toBe(false);
    }
    expect(PLC_LEVELS[0].title).toBe('První příčky');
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
