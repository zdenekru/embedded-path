import { describe, expect, it } from 'vitest';
import { HEXES, REALMS, challengeCode, hasContent, hexCenter, hexRadius, hexStatus, realmCenter, realmOf, realmRadius, realmStatus } from './hexes';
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

  it('lists only challenges that exist (breadboard or PCB)', async () => {
    const { CHALLENGES } = await import('../challenge/challenges');
    const { PCB_CHALLENGES } = await import('../pcb/pcbChallenges');
    for (const x of HEXES) for (const c of x.challenges) expect(Boolean(CHALLENGES[c] ?? PCB_CHALLENGES[c]), `${x.id}: ${c}`).toBe(true);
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
    // A test whose hex has no challenges yet is "coming soon", like the hex.
    for (const q of quizzes) expect(Boolean(QUIZ_BANKS[q.parent!]), q.id).toBe(main.find((m) => m.id === q.parent)!.challenges.length > 0);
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
          if (req === s.id) continue; // a gate's own trace into its world
          const d = segmentDistance(hexCenter(s), hexCenter(m), hexCenter(HEXES.find((x) => x.id === req)!));
          expect(d, `${s.id} on ${m.id}–${req}`).toBeGreaterThan(hexRadius(s) + 6);
        }
      }
    }
  });

  it('runs no trace over a main hex it does not join', () => {
    for (const m of main) {
      for (const req of m.requires) {
        const from = HEXES.find((x) => x.id === req)!;
        for (const o of main) {
          if (o === m || o === from) continue;
          const d = segmentDistance(hexCenter(o), hexCenter(m), hexCenter(from));
          expect(d, `${o.id} on ${m.id}–${req}`).toBeGreaterThan(hexRadius(o) + 6);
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
    expect(st('light-sensor')).toBe('locked'); // has challenges; parent Voltage Divider revealed but not mastered
    expect(st('lamp-curve')).toBe('locked'); // has challenges; parent V-A Curves revealed but not mastered
    expect(st('zener')).toBe('hidden'); // Diodes not revealed yet
    // Only a world's gate may be a side hex (Relays opens Automation).
    const gates = new Set(REALMS.map((r) => r.gate));
    for (const m of main) for (const r of m.requires) if (sides.some((s) => s.id === r)) expect(gates.has(r), `${m.id} needs side hex ${r}`).toBe(true);
  });
});

describe('dev mode: View All', () => {
  it('shows every world and hex: playable ones as they are, the rest locked or soon', () => {
    const none = (): boolean => false;
    for (const r of REALMS) expect(realmStatus(r, none, true), r.id).toBe('open');
    for (const x of HEXES) expect(hexStatus(x, none, true), x.id).not.toMatch(/hidden|fog/);
    const st = (id: string): string => hexStatus(HEXES.find((x) => x.id === id)!, none, true);
    expect(st('first-light')).toBe('available');
    expect(st('regulators')).toBe('locked');
    expect(st('led-colours')).toBe('locked');
    expect(st('op-amps')).toBe('soon');
    expect(st('op-amps-test')).toBe('soon');
    expect(hexStatus(HEXES.find((x) => x.id === 'regulators')!, none)).toBe('hidden');
  });
});

describe('worlds (big hexes)', () => {
  const realm = (id: string) => REALMS.find((r) => r.id === id)!;

  it('have codes unique among all hex codes, and gates in Basic Electronics', () => {
    const codes = [...HEXES.map((x) => x.code), ...REALMS.map((r) => r.code)];
    expect(new Set(codes).size).toBe(codes.length);
    for (const r of REALMS) expect(r.code).toMatch(/^[A-Z]{2,3}$/);
    for (const r of REALMS.filter((x) => x.gate)) expect(realmOf(HEXES.find((x) => x.id === r.gate)!).id).toBe('basic');
    expect(new Set(REALMS.map((r) => r.dir)).size).toBe(REALMS.length);
  });

  it('hold all their hexes inside their big hex, apart from the others', () => {
    const R = realmRadius();
    for (const x of HEXES) {
      const c = realmCenter(realmOf(x));
      const p = hexCenter(x);
      const dx = Math.abs(p.x - c.x);
      const dy = Math.abs(p.y - c.y);
      const norm = Math.max((dx * 2) / Math.sqrt(3), dx / Math.sqrt(3) + dy);
      expect(norm + hexRadius(x), x.id).toBeLessThanOrEqual(R);
    }
    for (const a of REALMS) for (const b of REALMS) if (a !== b) {
      const d = Math.hypot(realmCenter(a).x - realmCenter(b).x, realmCenter(a).y - realmCenter(b).y);
      expect(d).toBeGreaterThanOrEqual(R * Math.sqrt(3));
    }
  });

  it('run the trace from a gate into its world clear of every other hex', () => {
    for (const m of main) {
      for (const req of m.requires) {
        const from = HEXES.find((x) => x.id === req)!;
        if (realmOf(from) === realmOf(m)) continue;
        for (const o of HEXES) {
          if (o === m || o === from) continue;
          const d = segmentDistance(hexCenter(o), hexCenter(m), hexCenter(from));
          expect(d, `${o.id} on ${req}–${m.id}`).toBeGreaterThan(hexRadius(o) + 6);
        }
      }
    }
  });

  it('open with their gate: hidden, then waiting, then open', () => {
    const mastered = new Set<string>();
    const is = (h: string): boolean => mastered.has(h);
    const st = (id: string): string => hexStatus(HEXES.find((x) => x.id === id)!, is);
    expect(realmStatus(realm('automation'), is)).toBe('hidden');
    mastered.add('first-light');
    expect(realmStatus(realm('automation'), is)).toBe('locked'); // Relays shows with Switches
    expect(st('relay-logic')).toBe('hidden');
    mastered.add('switches');
    expect(st('relay-logic')).toBe('hidden');
    mastered.add('relays');
    expect(realmStatus(realm('automation'), is)).toBe('open');
    expect(st('relay-logic')).toBe('soon');
    expect(st('plc')).toBe('fog');
    expect(realmStatus(realm('basic'), is)).toBe('open');
  });

  it('never fog a hex across a world border', () => {
    // Everything in Basic Electronics mastered, no gate opened: no hex of another world shows.
    const basic = new Set(HEXES.filter((x) => realmOf(x).id === 'basic' && !REALMS.some((r) => r.gate === x.id)).map((x) => x.id));
    for (const x of HEXES.filter((h) => realmOf(h).id !== 'basic')) expect(hexStatus(x, (id) => basic.has(id)), x.id).toBe('hidden');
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
    const tests = HEXES.filter((x) => x.quiz && hasContent(x)).length;
    expect(none).toEqual({ done: 0, total: challenges + tests });
    const all = completion(() => true, () => true);
    expect(all.done).toBe(all.total);
  });
});
