import { describe, expect, it } from 'vitest';
import { PLC_PRACTICE } from '../practice/plcPractice';
import { FB_TYPES, MAX_INS, fbdText, fits, geom, lintFbd, newBlock, parseFbd, pinsOut, plan, prune, readFbd, retype, tidy, type Block, type FbType } from './fbd';
import { drawFbd, fbIcon, routes } from './fbdDraw';
import { ANALOG_PLANTS, FBD_LEVELS, kitLangs, langCards, plcKit, plcSandbox, sandboxSlot, type PlcChallengeDef } from './plcChallenges';
import { Rig } from './rig';

const ALL: PlcChallengeDef[] = [...FBD_LEVELS, ...PLC_PRACTICE.filter((d) => d.lang === 'fbd')];
const def = (id: string): PlcChallengeDef => ALL.find((d) => d.id === id)!;
const met = (d: PlcChallengeDef, text: string): boolean[] => {
  const p = readFbd(text);
  return d.goals.map((g) => g.met(() => Rig.scene(d.plant, p), text));
};
const box = (x: Block): [number, number, number, number] => [x.x, x.y, x.x + geom(x).w, x.y + geom(x).h];

describe('Function block levels and challenges', () => {
  for (const d of ALL) {
    it(`${d.id}: its solution meets every goal, an empty or unfinished sheet does not`, () => {
      const { blocks, skipped } = parseFbd(d.solve);
      expect(skipped).toBe(0);
      expect(lintFbd(blocks)).toBeNull();
      expect(met(d, d.solve)).toEqual(d.goals.map(() => true));
      expect(met(d, '')).toContain(false);
      if (d.start) expect(met(d, d.start)).toContain(false);
      // Only blocks the level hands out, and terminals the machine has.
      for (const x of blocks) {
        expect(d.fbs, `${d.id}: ${x.t}`).toContain(x.t);
        if (x.v.startsWith('DI')) expect(d.plant.inputs.map((p) => `DI${p.n}`)).toContain(x.v);
        if (x.v.startsWith('DO')) expect(d.plant.outputs.map((p) => `DO${p.n}`)).toContain(x.v);
      }
    });

    it(`${d.id}: no goal is met by an empty sheet all by itself`, () => {
      const none = met(d, '');
      expect(none.filter(Boolean).length, none.join()).toBeLessThan(d.goals.length);
      // Every single block taken out of the solution breaks something.
      const { blocks } = parseFbd(d.solve);
      for (const x of blocks) {
        if (x.t === 'in' || x.t === 'num') continue;
        const rest = structuredClone(blocks).filter((y) => y.id !== x.id);
        prune(rest);
        const p = plan(rest);
        expect(d.goals.map((g) => g.met(() => Rig.scene(d.plant, p), '')), `without ${x.t} ${x.v}`).toContain(false);
      }
    });

    it(`${d.id}: the solution is drawn without blocks or lines on top of blocks`, () => {
      for (const text of [d.solve, d.start ?? '']) {
        const { blocks } = parseFbd(text);
        blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => {
          const [p, q] = [box(a), box(b)];
          expect(p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3], `${a.id} on ${b.id}`).toBe(false);
        }));
        const lines = routes(blocks);
        expect(lines).toHaveLength(blocks.flatMap((x) => x.ins.filter((p) => p.from)).length);
        for (const l of lines) {
          expect(l.pts.length).toBeGreaterThan(1);
          l.pts.slice(1).forEach((p, i) => {
            const q = l.pts[i];
            expect(p.x === q.x || p.y === q.y).toBe(true);
            for (const x of blocks) {
              const [x0, y0, x1, y1] = box(x);
              const through = Math.min(p.x, q.x) < x1 - 1 && Math.max(p.x, q.x) > x0 + 1 && Math.min(p.y, q.y) < y1 - 1 && Math.max(p.y, q.y) > y0 + 1;
              expect(through, `${l.key} runs through ${x.id}`).toBe(false);
            }
          });
        }
        expect(drawFbd(plan(blocks), { sel: null, sym: {} }).svg).not.toMatch(/NaN|undefined/);
      }
    });
  }

  const WRONG: [string, string, string][] = [
    ['fbd-airlock', 'XOR for “at least one”', 'a AND DI1 DI2\n=DO1 a\nb XOR DI1 DI2\n=DO2 b\nc AND DI1 DI2\n=DO3 !c'],
    ['fbd-start-stop', 'without the way back', 'a AND DI1 DI2\n=DO1 a'],
    ['fbd-start-stop', 'STOP turned over', 'a OR DI1 b\nb AND a !DI2\n=DO1 b'],
    ['fbd-alarm', 'the wrong flip-flop', 'a RS DI1 DI2\n=DO1 a'],
    ['fbd-tank', 'one float only', '=DO1 !DI1'],
    ['fbd-tank', 'up to the upper float, no memory', '=DO1 !DI2'],
    ['fbd-toggle', 'no edge', 'a XOR DI1 DO1\n=DO1 a'],
    ['fbd-fix', 'only the gate put right', 'a AND DI1 DI3\nb RS a DI2\n=DO1 b\n=DO2 b'],
    ['fbd-run-on', 'the timers changed over', '=DO1 DI1\na TOF:5000 DI1\nb TON:3000 a\n=DO2 b'],
    ['fbd-buffer', 'full and empty changed over', 'c CTUD:5 DI1 DI2 DI3\n=DO1 !c.QD\n=DO2 !c'],
    ['fbd-belts', 'the same order both ways', '=DO1 DI1\na TON:2000 DI1\n=DO2 a\nb TON:4000 DI1\n=DO3 b'],
    ['fbd-service', 'one long timer', '=DO1 DI1\na TON:10000 DI1\nb SR a DI2\n=DO2 b'],
    ['fbd-level', 'one comparison', 'a LT AI1 #3\n=DO1 a\nd LT AI1 #1.5\n=DO2 d'],
    ['fbd-dimmer', 'the limit behind the loop', 'u SEL DI1 #0 #0.02\nd SEL DI2 #0 #0.02\na ADD b u\nb SUB a d\nc LIMIT #0 b #10\n=AO1 c'],
    ['fbd-exact', 'P only', 'a SUB #5 AI1\np MUL a #20\nl LIMIT #0 p #10\no SEL DI1 #0 l\n=AO1 o'],
    ['sbx-plc-27', 'a plain AND', 'a AND DI1 DI2\n=DO1 a'],
    ['sbx-plc-28', 'no pause', 'a OR DI1 b\nb AND a DI2\n=DO1 b\nc TON:4000 b\nd AND b !c\n=DO2 d\n=DO3 c'],
  ];
  for (const [id, how, text] of WRONG) it(`${id}: ${how}: not accepted`, () => expect(met(def(id), text)).toContain(false));

  const OTHER: [string, string, string][] = [
    ['fbd-first', 'with a NOT block', '=DO1 DI1\na NOT DI2\n=DO2 a'],
    ['fbd-start-stop', 'reading DO1', 'a OR DI1 DO1\nb AND a DI2\n=DO1 b'],
    ['fbd-start-stop', 'with a flip-flop', 'a RS DI1 !DI2\n=DO1 a'],
    ['fbd-alarm', 'with gates', 'a AND b !DI2\nb OR DI1 a\n=DO1 b'],
    ['fbd-boxes', 'with gates', 'c CTU:5 DI3 DI4\n=DO2 c\na OR DI1 DO1\nb AND a DI2 !c\n=DO1 b'],
    ['fbd-blink', 'with one pulse and one timer', 'a AND DI1 !d\nc TON:500 a\nd TON:500 c\n=DO1 c'],
    ['fbd-belts', 'the timers in chains', 'a TON:2000 DI1\nb TON:2000 a\nc AND b DI1\n=DO3 c\nd TOF:2000 DI1\ne AND a d\nf TOF:2000 a\n=DO2 f\ng TOF:4000 DI1\n=DO1 g'],
    ['fbd-oven', 'with a base value', 'a SUB #5 AI1\nb MUL a #15\nc ADD b #3.75\nd LIMIT #0 c #10\ne SEL DI1 #0 d\n=AO1 e'],
    ['sbx-plc-25', 'with loops', 'a OR DI2 DI3 DI4\nb SR DI1 a\n=DO1 b\nc OR DI1 DI3 DI4\nd SR DI2 c\n=DO2 d\ne OR DI1 DI2 DI4\nf SR DI3 e\n=DO3 f'],
  ];
  for (const [id, how, text] of OTHER) it(`${id}: ${how}: accepted`, () => expect(met(def(id), text)).not.toContain(false));

  it('hands out the blocks step by step, all of them in the end', () => {
    let had: FbType[] = [];
    for (const id of ['fbd-first', 'fbd-airlock', 'fbd-alarm', 'fbd-toggle', 'fbd-warning', 'fbd-run-on', 'fbd-pulse', 'fbd-boxes', 'fbd-buffer', 'fbd-level', 'fbd-night', 'fbd-places']) {
      const now = def(id).fbs!;
      expect(now.length, id).toBeGreaterThan(had.length);
      for (const x of had) expect(now, id).toContain(x);
      had = now;
    }
    expect(new Set(had)).toEqual(new Set(FB_TYPES));
    expect(plcKit(() => true).fbs).toEqual(FB_TYPES);
    expect(plcKit((id) => id === 'fbd-first').fbs).toEqual(['in', 'out', 'not']);
  });

  it('gives the free cabinet a sheet of its own', () => {
    const kit = plcKit((id) => id === 'fbd-first');
    expect(kitLangs(kit)).toEqual(['fbd']);
    const d = plcSandbox(plcKit(() => true), ANALOG_PLANTS[0], 'fbd');
    expect([d.lang, d.fbs]).toEqual(['fbd', FB_TYPES]);
    expect(sandboxSlot('tank', 'fbd')).not.toBe(sandboxSlot('tank', 'ladder'));
    expect(langCards('fbd').length).toBeGreaterThan(20);
  });
});

describe('Function block sheets', () => {
  it('text and sheet say the same, and nonsense is skipped', () => {
    for (const d of ALL) {
      const a = fbdText(parseFbd(d.solve).blocks);
      expect(fbdText(parseFbd(a).blocks)).toBe(a);
      expect(met(d, a)).not.toContain(false);
    }
    const bad = parseFbd('b1 DI1 @0,0\nrubbish here\nb2 AND b1 b9 @50,0\n<script>\nb3 TON:x b1 @0,90');
    expect(bad.skipped).toBeGreaterThan(0);
    expect(() => plan(bad.blocks)).not.toThrow();
  });

  it('a line that runs back brings the value of the last scan', () => {
    const p = readFbd('a OR DI1 b\nb AND a DI2\n=DO1 b');
    expect(p.back.size).toBe(1);
    expect(readFbd('a AND DI1 DI2\n=DO1 a').back.size).toBe(0);
  });

  it('knows which lines fit', () => {
    const { blocks } = parseFbd('n #2\ni DI1\na AND i -\ng GT n -\n=DO1 a');
    const [n, i, a, g] = ['num', 'in', 'and', 'gt'].map((k) => blocks.find((x) => x.t === k)!);
    expect(fits(blocks, { id: i.id, o: 0 }, a.id, 1)).toBe(true);
    expect(fits(blocks, { id: n.id, o: 0 }, a.id, 1)).toBe(false);
    expect(fits(blocks, { id: n.id, o: 0 }, g.id, 1)).toBe(true);
    expect(fits(blocks, { id: g.id, o: 0 }, a.id, 1)).toBe(true);
  });

  it('a block changed for another keeps the lines that still fit', () => {
    const { blocks } = parseFbd('a AND DI1 DI2\n=DO1 a');
    const x = blocks.find((y) => y.t === 'and')!;
    retype(blocks, x, 'or');
    expect(x.ins.map((p) => Boolean(p.from))).toEqual([true, true]);
    retype(blocks, x, 'sr');
    expect(x.ins.map((p) => Boolean(p.from))).toEqual([true, true]);
  });

  it('warns about what is missing', () => {
    const lint = (t: string): string | undefined => lintFbd(parseFbd(t).blocks)?.kind;
    expect(lint('')).toBe('empty');
    expect(lint('=DO1 -')).toBe('open');
    expect(lint('=DO1 DI1\n=DO1 DI2')).toBe('twice');
    expect(lint('=DO1 DI1\na AND DI1 DI2')).toBe('unused');
    expect(lint('=DO1 DI1')).toBeUndefined();
  });

  it('every block can be put down, drawn and tidied', () => {
    const blocks: Block[] = [];
    for (const k of FB_TYPES) blocks.push(newBlock(k, blocks, 0, 0));
    expect(new Set(blocks.map((x) => x.id)).size).toBe(FB_TYPES.length);
    tidy(blocks);
    blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => expect(a.x === b.x && a.y === b.y).toBe(false)));
    expect(drawFbd(plan(blocks), { sel: null, sym: {} }).svg).not.toMatch(/NaN|undefined/);
    for (const k of FB_TYPES) expect(fbIcon(k)).toContain('<svg');
    for (const x of blocks) expect(pinsOut(x).length + x.ins.length).toBeGreaterThan(0);
    expect(MAX_INS).toBe(4);
  });
});
