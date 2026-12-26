import { describe, expect, it } from 'vitest';
import { PLC_PRACTICE, plcId } from '../practice/plcPractice';
import { elements, lint, parse, toText } from './ladder';
import { FREE_PLANTS, PLC_LEVELS, plcKit, type PlcChallengeDef } from './plcChallenges';
import { Rig } from './rig';

const met = (d: PlcChallengeDef, text: string): boolean[] => {
  const { prog } = parse(text);
  return d.goals.map((g) => g.met(() => Rig.scene(d.plant, prog), text));
};
const ALL: PlcChallengeDef[] = [...PLC_LEVELS, ...PLC_PRACTICE.filter((d) => !d.lang || d.lang === 'ladder')];
const def = (id: string): PlcChallengeDef => ALL.find((d) => d.id === id)!;

describe('PLC levels and challenges', () => {
  for (const d of ALL) {
    it(`${d.id}: its solution meets every goal, no program does not`, () => {
      expect(met(d, d.solve)).toEqual(d.goals.map(() => true));
      expect(met(d, '')).not.toEqual(d.goals.map(() => true));
      const { prog, skipped } = parse(d.solve);
      expect(skipped).toBe(0);
      expect(toText(prog)).toBe(d.solve);
      expect(lint(prog)).toBeNull();
      // Built only from what the palette and the machine offer.
      for (const e of elements(prog)) {
        expect(d.pal, e.t).toContain(e.t);
        for (const v of [e.v, e.r, e.cd]) {
          if (v?.startsWith('DI')) expect(d.plant.inputs.map((x) => `DI${x.n}`)).toContain(v);
          if (v?.startsWith('DO')) expect(d.plant.outputs.map((x) => `DO${x.n}`)).toContain(v);
          if (v?.startsWith('M')) expect(d.mem).toBe(true);
        }
      }
    });
  }

  it('opens a level to put right with a program that is wrong, readable and not the solution', () => {
    for (const d of ALL) {
      if (!d.start) continue;
      const { prog, skipped } = parse(d.start);
      expect(skipped, d.id).toBe(0);
      expect(toText(prog)).toBe(d.start);
      expect(met(d, d.start), d.id).toContain(false);
    }
    expect(ALL.filter((d) => d.start).map((d) => d.id)).toEqual(['plc-last-wins', 'plc-fix-address', 'plc-fix-nc', 'mod-cable-out']);
  });

  const WRONG: [string, string, string][] = [
    ['plc-first-rung', 'S2 the wrong way round', 'DI1 = DO1\nDI2 = DO2'],
    ['plc-and-or', 'the guard on one branch only', '(DI1 | DI2 DI3) = DO1'],
    ['plc-start-stop', 'no holding contact', 'DI1 DI2 = DO1'],
    ['plc-start-stop', 'STOP read as if it were NO', '(DI1 | DO1) !DI2 = DO1'],
    ['plc-start-stop', 'STOP does not win', '(DI1 | DO1 DI2) = DO1'],
    ['plc-gate', 'no interlock', '(DI1 | DO1) DI3 = DO1\n(DI2 | DO2) DI4 = DO2'],
    ['plc-gate', 'no limit switches', '(DI1 | DO1) !DO2 = DO1\n(DI2 | DO2) !DO1 = DO2'],
    ['plc-alarm', 'reset below set', 'DI1 = S:DO1\nDI2 = R:DO1'],
    ['plc-alarm', 'no memory', 'DI1 = DO1'],
    ['plc-toggle', 'no edge', '(DI1 !DO1 | !DI1 DO1) = DO1'],
    ['plc-start-warning', 'no delay', 'DI1 = DO1'],
    ['plc-start-warning', 'the horn never stops', 'DI1 TON:T1:3000 = DO1\nDI1 = DO2'],
    ['plc-stairs', 'the wrong timer', '(DI1 | DI2) TON:T1:5000 = DO1'],
    ['plc-stairs', 'too short', '(DI1 | DI2) TOF:T1:3000 = DO1'],
    ['plc-blink', 'lit all the time', 'DI1 = DO1'],
    ['plc-boxes', 'no reset', '(DI1 | DO1) DI2 !C1.Q = DO1\nDI3 CTU:C1:5:? = DO2'],
    ['plc-boxes', 'counts to six', '(DI1 | DO1) DI2 !C1.Q = DO1\nDI3 CTU:C1:6:DI4 = DO2'],
    ['plc-car-park', 'cars that leave are not counted', 'DI1 CTUD:C1:4:DI3:? = DO1\n!DO1 = DO2'],
    ['plc-car-park', 'no reset', 'DI1 CTUD:C1:4:?:DI2 = DO1\n!DO1 = DO2'],
    ['plc-last-wins', 'both at once only', 'DI1 DI2 = DO1'],
    ['plc-fix-nc', 'red all the time', 'DI1 = DO1\n(DI1 | !DI1) = DO2'],
    ['plc-two-stations', 'STOPs side by side', '(DI1 | DI3 | DO1) (DI2 | DI4) = DO1'],
    ['plc-two-stations', 'the right STOP on the right START only', '(DI1 DI2 | DI3 DI4 | DO1 DI2) = DO1'],
    ['plc-fault-trip', 'the fault is not remembered', '(DI1 | DO1) DI2 DI4 = DO1\n!DI2 = DO2'],
    ['plc-fault-trip', 'reset wins over a fault that is still there', '!DI2 = S:DO2\nDI3 = R:DO2\n(DI1 | DO1) DI4 !DO2 = DO1'],
    ['plc-step-lights', 'steps from the top: one press runs through all', '^DI1 = M1\nM1 !DO1 !DO2 !DO3 = S:DO1\nM1 DO1 = S:DO2 R:DO1\nM1 DO2 = S:DO3 R:DO2\nM1 DO3 = R:DO3'],
    ['plc-mixer', 'STOP does not reset the batch', '(DI1 | M1) !T3.Q = M1\nM1 TON:T1:3000 =\nT1.Q TON:T2:5000 =\nT2.Q TON:T3:4000 =\nM1 !T1.Q DI2 = DO1\nT1.Q !T2.Q DI2 = DO2\nT2.Q DI2 = DO3'],
    ['plc-service', 'one timer: a break starts it over', 'DI1 = DO1\nDO1 TON:T1:10000 = S:DO2\nDI2 = R:DO2'],
    ['plc-service', 'time standing still counts too', 'DI1 = DO1\n!T1.Q TON:T1:1000 =\nT1.Q CTU:C1:10:DI2 = DO2'],
    ['plc-knock', 'no window', 'C1.Q TON:T2:2000 =\nDI1 CTU:C1:3:T2.Q = DO1'],
    [plcId(12), 'the siren stops when the door closes', '(!DI1 | !DI2) DI3 = DO1'],
    [plcId(13), 'starts at once', '(DI1 | DO1) DI2 = DO1'],
    [plcId(14), 'always the same pump', 'DI1 = DO1'],
    [plcId(16), 'never starts over', 'DI1 CTU:C1:5:? = DO1'],
    [plcId(1), 'either hand', '(DI1 | DI2) = DO1'],
    [plcId(2), 'plain or', '(DI1 | DI2) = DO1'],
    [plcId(3), 'nobody locked out', '(DI1 | DO1) !DI4 = DO1\n(DI2 | DO2) !DI4 = DO2\n(DI3 | DO3) !DI4 = DO3'],
    [plcId(4), 'one float only', '!DI1 = DO1'],
    [plcId(4), 'the upper float only', '!DI2 = DO1'],
    [plcId(7), 'closes on people', '(DI1 | DO1) DI3 !DO2 = DO1\n!DI3 TON:T1:3000 =\n(T1.Q | DO2) DI4 !DO1 = DO2'],
    [plcId(10), 'the belt never stops', 'DI3 CTU:C1:3:T1.Q = DO2\nC1.Q TON:T1:2000 =\nDI1 = DO1'],
  ];
  for (const [id, why, text] of WRONG) it(`${id}: ${why}: not accepted`, () => expect(met(def(id), text)).toContain(false));

  const OTHER: [string, string, string][] = [
    ['plc-start-stop', 'with Set and Reset', 'DI1 = S:DO1\n!DI2 = R:DO1'],
    ['plc-alarm', 'as a holding rung', '(DI1 | DO1 !DI2) = DO1'],
    ['plc-start-warning', 'the horn first', 'DI1 !T1.Q = DO2\nDI1 TON:T1:3000 = DO1'],
    ['plc-fault-trip', 'as holding rungs', '(!DI2 | DO2 !DI3) = DO2\n(DI1 | DO1) DI4 !DO2 = DO1'],
    ['plc-step-lights', 'with coils only', '^DI1 = M1\n(M1 DO2 | !M1 DO3) = M4\n(M1 DO1 | !M1 DO2) = M3\n(M1 !DO1 !DO2 !DO3 | !M1 DO1) = DO1\nM3 = DO2\nM4 = DO3'],
    ['plc-boxes', 'the counter first', 'DI3 CTU:C1:5:DI4 = DO2\n(DI1 | DO1) DI2 !DO2 = DO1'],
    [plcId(4), 'as a holding rung', '(!DI1 | DO1) !DI2 = DO1'],
    [plcId(7), 'the closing rung first', '(T1.Q | DO2) DI4 !DI1 !DI2 !DO1 = DO2\n(DI1 | DI2 | DO1) DI3 !DO2 = DO1\n!DI3 !DI2 TON:T1:3000 ='],
  ];
  for (const [id, how, text] of OTHER) it(`${id}: ${how}: accepted`, () => expect(met(def(id), text)).not.toContain(false));

  it('hands out its elements level by level', () => {
    expect(plcKit(() => false).pal).toEqual([]);
    expect(plcKit((id) => id === 'plc-first-rung')).toEqual({ pal: ['no', 'nc', 'coil'], mem: false, words: [], fbs: [] });
    expect(plcKit(() => true).pal).toHaveLength(11);
  });

  it('draws every machine in every state it gets into', () => {
    for (const p of [...ALL.map((d) => d.plant), ...FREE_PLANTS]) {
      const r = new Rig(p, []);
      for (const c of p.controls) r.set(c.key, 1).wait(500);
      for (const out of [[true, false, true, false], [false, true, false, true], [true, true, true, true]]) {
        for (let i = 0; i < 300; i++) p.step(r.m, out, 10);
        const svg = p.draw(r.m, out);
        expect(svg, p.id).not.toMatch(/NaN|undefined/);
        for (const c of p.controls) expect(svg, `${p.id} ${c.key}`).toContain(`data-ctl="${c.key}"`);
      }
      expect(p.read(p.fresh()).length).toBeLessThanOrEqual(4);
    }
  });
});
