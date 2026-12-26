import { describe, expect, it } from 'vitest';
import { PLC_PRACTICE, plcId } from '../practice/plcPractice';
import { ANALOG_PLANTS, BARE, FREE_PLANTS, freePlants, kitLangs, plcKit, plcSandbox, type PlcChallengeDef } from './plcChallenges';
import { Rig } from './rig';
import { StRun, WORDS, compile, tokens, type Word } from './st';
import { ST_LEVELS } from './stChallenges';
import { colours, declare } from './stText';

/** Runs a program for some scans and gives its variables. */
function run(text: string, scans = 1, di: boolean[] = [false, false, false, false], ai = 0): StRun {
  const { prog, error } = compile(text);
  expect(error).toBeNull();
  const r = new StRun(prog!);
  for (let i = 0; i < scans; i++) r.scan(di, ai, 10);
  return r;
}
const val = (decl: string, expr: string): unknown => run(`VAR ${decl} END_VAR x := ${expr};`).frame.x;
const err = (text: string, words?: Word[]): { line: number; msg: string } | null => compile(text, words && new Set(words)).error;

describe('the language', () => {
  it('works out expressions in the right order', () => {
    expect(val('x : INT;', '2 + 3 * 4')).toBe(14);
    expect(val('x : INT;', '(2 + 3) * 4 - 10 / 3')).toBe(17);
    expect(val('x : INT;', '-7 / 2')).toBe(-3);
    expect(val('x : INT;', '17 MOD 5')).toBe(2);
    expect(val('x : REAL;', '7 / 2.0')).toBe(3.5);
    expect(val('x : INT;', '10 - 3 - 2')).toBe(5);
    expect(val('x : BOOL;', 'TRUE OR FALSE AND FALSE')).toBe(true);
    expect(val('x : BOOL;', 'TRUE XOR TRUE AND FALSE')).toBe(true);
    expect(val('x : BOOL;', 'NOT FALSE AND FALSE')).toBe(false);
    expect(val('x : BOOL;', '1 + 1 = 2 AND 3 > 2')).toBe(true);
    expect(val('x : BOOL;', '3 <> 3 OR 2 >= 2')).toBe(true);
    expect(val('x : INT;', '32767 + 1')).toBe(-32768);
    expect(val('x : INT;', 'REAL_TO_INT(2.7)')).toBe(3);
    expect(val('x : REAL;', 'LIMIT(0.0, 12, 10.0) + ABS(-2.5) + MIN(1, 2) + MAX(1.5, 0.5)')).toBe(15);
    expect(val('x : REAL;', 'LIMIT(MX := 5.0, IN := 7.0, MN := 1.0)')).toBe(5);
    expect(val('x : TIME;', 'T#1m30s + T#500ms * 2')).toBe(91000);
  });

  it('knows its statements', () => {
    expect(run('VAR n : INT := 4; END_VAR IF n = 1 THEN n := 10; ELSIF n = 4 THEN n := 20; ELSIF n = 20 THEN n := 30; ELSE n := 40; END_IF;').frame.n).toBe(20);
    expect(run('VAR n, k : INT; END_VAR FOR k := 1 TO 10 BY 3 DO n := n + k; END_FOR;').frame.n).toBe(22);
    expect(run('VAR n, k : INT; END_VAR FOR k := 5 TO 1 BY -1 DO IF k = 2 THEN EXIT; END_IF; n := n + k; END_FOR;').frame.n).toBe(12);
    expect(run('VAR n : INT; END_VAR WHILE n < 7 DO n := n + 1; END_WHILE;').frame.n).toBe(7);
    expect(run('VAR n : INT := 3; r : INT; END_VAR CASE n OF 0, 1: r := 1; 2..4: r := 2; ELSE r := 3; END_CASE;').frame.r).toBe(2);
    expect(run('VAR n : INT := -1; r : INT; END_VAR CASE n OF -1: r := 1; END_CASE;').frame.r).toBe(1);
    expect(run('VAR a : ARRAY[0..3] OF INT; END_VAR a[2] := 5; a[3] := a[2] * 2;').frame.a).toEqual([0, 0, 5, 10]);
    expect(run('do1 := TRUE; (* a note\n over lines *) DO2 := Do1; // and one more').out).toEqual([true, true, false, false]);
    expect(run('RETURN; DO1 := TRUE;').out[0]).toBe(false);
  });

  it('runs functions and blocks of the player', () => {
    const f = 'FUNCTION Add : INT VAR_INPUT a, b : INT; END_VAR Add := a + b; END_FUNCTION ';
    expect(run(`${f} VAR n : INT; END_VAR n := Add(2, 3) * Add(b := 1, a := 1);`).frame.n).toBe(10);
    const b = 'FUNCTION_BLOCK Up VAR_INPUT inc : INT; END_VAR VAR_OUTPUT n : INT; END_VAR n := n + inc; END_FUNCTION_BLOCK ';
    const r = run(`${b} VAR a, b : Up; x, y : INT; END_VAR a(inc := 1); b(inc := 10, n => y); x := a.n;`, 3);
    expect([r.frame.x, r.frame.y]).toEqual([3, 30]);
  });

  it('keeps time and counts edges', () => {
    const on = [true, false, false, false];
    expect(run('VAR T : TON; END_VAR T(IN := DI1, PT := T#100ms); DO1 := T.Q;', 10, on).out[0]).toBe(false);
    expect(run('VAR T : TON; END_VAR T(IN := DI1, PT := T#100ms); DO1 := T.Q;', 11, on).out[0]).toBe(true);
    expect((run('VAR C : CTU; END_VAR C(CU := DI1, PV := 2);', 50, on).frame.C ?? run('VAR C : CTU; END_VAR C(CU := DI1, PV := 2);', 50, on).frame.c)).toMatchObject({ cv: 1 });
  });

  it('says what is wrong, and on which line', () => {
    const cases: [string, number, RegExp][] = [
      ['DO1 := DI1\nDO2 := DI2;', 1, /;/],
      ['\nDO1 = TRUE;', 2, /:=/],
      ['IF DI1 THEN\n  DO1 := TRUE;', 1, /END_IF/],
      ['IF DI1\n  DO1 := TRUE;\nEND_IF;', 2, /THEN/],
      ['DO1 := (DI1 OR DI2;', 1, /\)/],
      ['DO1 := D01;', 1, /DO1|DI1/],
      ['DO1 := motor;', 1, /VAR/],
      ['DO5 := TRUE;', 1, /S107/],
      ['DI1 := TRUE;', 1, /DI1/],
      ['DO1 := 5;', 1, /BOOL/],
      ['VAR n : INT; END_VAR n := 2.5;', 1, /REAL_TO_INT/],
      ['VAR T1 : TON; END_VAR T1(IN := DI1, PT := 3);', 1, /T#3s/],
      ['VAR T1 : TON; END_VAR DO1 := T1;', 1, /T1\.Q/],
      ['VAR T1 : TON; END_VAR DO1 := T1.X;', 1, /Q, ET/],
      ['TON(IN := DI1);', 1, /VAR/],
      ['VAR n : INT; END_VAR n(1);', 1, /INT/],
      ['VAR DO1 : BOOL; END_VAR', 1, /DO1/],
      ['VAR a : BOOL; a : INT; END_VAR', 1, /a/],
      ['END_IF;', 1, /IF/],
      ['DO1 := DI1 AND;', 1, /;/],
      ['DO1 := ', 1, /./],
      ['DO1 := DI1 § DI2;', 1, /§/],
      ['CASE 1 OF 1: DO1 := TRUE; 1: DO1 := FALSE; END_CASE;', 1, /1/],
      ['FUNCTION f : INT VAR t1 : TON; END_VAR END_FUNCTION', 1, /FUNCTION_BLOCK/],
      ['IF DI1 THEN DO1 := TRUE; ELSE IF DI2 THEN DO1 := FALSE; END_IF; END_IF;', 1, /ELSIF/],
      ['EXIT;', 1, /EXIT/],
      ['VAR a : BOOL;\n', 1, /END_VAR/],
      ['DO1 := DI1 = 3;', 1, /BOOL/],
      ['VAR t : TIME := T#3x; END_VAR', 1, /T#3s/],
    ];
    for (const [text, line, msg] of cases) {
      const e = err(text);
      expect(e?.msg, text).toMatch(msg);
      expect(e?.line, text).toBe(line);
    }
  });

  it('never throws, whatever is typed', () => {
    const whole = ST_LEVELS.map((d) => d.solve).join('\n');
    for (const d of ST_LEVELS) for (let i = 0; i <= d.solve.length; i += 3) expect(() => compile(d.solve.slice(0, i))).not.toThrow();
    const bits = tokens(whole).map((k) => k.s);
    let seed = 7;
    const rnd = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let n = 0; n < 3000; n++) {
      const { prog } = compile(Array.from({ length: 1 + rnd(14) }, () => bits[rnd(bits.length)]).join(' '));
      if (prog) expect(() => new StRun(prog).scan([true, false, true, false], 5, 10)).not.toThrow();
    }
  });

  it('refuses words that are not open yet, and those only', () => {
    expect(err('IF DI1 THEN DO1 := TRUE; END_IF;', ['assign'])?.msg).toMatch(/IF/);
    expect(err('DO1 := AI1 > 5.0;', ['assign', 'cmp'])?.msg).toMatch(/AI1/);
    expect(err('IF DI1 THEN DO1 := TRUE; END_IF;', ['assign', 'if'])).toBeNull();
  });

  it('stops at an endless loop, a division by zero and a place outside an array', () => {
    for (const [text, line] of [['DO1 := TRUE;\nWHILE NOT DI1 DO\n  DO2 := TRUE;\nEND_WHILE;', 2], ['VAR n : INT; END_VAR\nn := 5 / n;', 2], ['VAR a : ARRAY[1..3] OF INT; i : INT; END_VAR\ni := 4;\na[i] := 1;', 3], ['VAR n : INT; END_VAR\nWHILE TRUE DO END_WHILE;', 2]] as const) {
      const r = run(text);
      expect(r.fault?.line, text).toBeDefined();
      expect(r.fault!.line).toBe(line);
      expect(r.out).toEqual([false, false, false, false]);
    }
  });

  it('keeps the values of variables when the program changes while it runs', () => {
    const r = run('VAR n : INT; END_VAR n := n + 1;', 5);
    r.swap(compile('VAR n : INT; m : REAL; END_VAR n := n + 1; m := n;').prog!);
    r.scan([], 0, 10);
    expect(r.frame).toMatchObject({ n: 6, m: 6 });
  });
});

describe('the editor', () => {
  it('colours a text without losing a letter', () => {
    for (const d of ST_LEVELS) {
      const text = `${d.start ?? ''}\n(* a < b\n c *) ${d.solve}`;
      const plain = colours(text).map((x) => x.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&amp;/g, '&')).join('\n');
      expect(plain).toBe(text);
    }
  });

  it('declares under the right VAR', () => {
    const a = declare('DO1 := DI1;', 11, 'T', 'TON');
    expect(a).toEqual({ text: 'VAR\n  T1 : TON;\nEND_VAR\n\nDO1 := DI1;', caret: 11 + 25, name: 'T1' });
    const b = declare(a.text, a.caret, 'T', 'TON');
    expect(b.text).toBe('VAR\n  T1 : TON;\n  T2 : TON;\nEND_VAR\n\nDO1 := DI1;');
    // In a block of one's own when the caret is there, in the program otherwise.
    const fb = 'FUNCTION_BLOCK B\nVAR_INPUT\n  a : BOOL;\nEND_VAR\n\na;\nEND_FUNCTION_BLOCK\n\nDO1 := DI1;';
    expect(declare(fb, fb.indexOf('a;'), 'n', 'INT').text).toBe(fb.replace('END_VAR\n', 'END_VAR\nVAR\n  n1 : INT;\nEND_VAR\n'));
    const main = declare(fb, fb.length, 'n', 'INT').text;
    expect(main.indexOf('n1')).toBeGreaterThan(main.indexOf('END_FUNCTION_BLOCK'));
  });
});

const ALL: PlcChallengeDef[] = [...ST_LEVELS, ...PLC_PRACTICE.filter((d) => d.lang === 'st')];
const met = (d: PlcChallengeDef, text: string): boolean[] => {
  const { prog } = compile(text, new Set(d.words));
  return d.goals.map((g) => prog !== null && g.met(() => Rig.scene(d.plant, prog), text));
};

describe('Structured Text levels and challenges', () => {
  for (const d of ALL) {
    it(`${d.id}: its solution meets every goal, no program does not`, () => {
      expect(compile(d.solve, new Set(d.words)).error).toBeNull();
      expect(met(d, d.solve)).toEqual(d.goals.map(() => true));
      expect(met(d, '')).not.toEqual(d.goals.map(() => true));
      if (d.start) expect(met(d, d.start)).toContain(false);
      expect(d.lang).toBe('st');
      // Only terminals that the machine uses.
      for (const k of tokens(d.solve)) {
        const io = k.s.toUpperCase().match(/^D([IO])([1-4])$/);
        if (io) expect((io[1] === 'I' ? d.plant.inputs : d.plant.outputs).map((x) => x.n), k.s).toContain(Number(io[2]));
        if (k.s.toUpperCase() === 'AI1') expect(d.plant.ain).toBeDefined();
        if (k.s.toUpperCase() === 'AO1') expect(d.plant.aout).toBeDefined();
      }
    });
  }

  const M = 'IF DI1 THEN DO1 := TRUE; END_IF; ';
  const WRONG: [string, string, string][] = [
    ['st-and-or', 'no brackets', 'DO1 := DI1 OR DI2 AND DI3; DO2 := NOT DI3;'],
    ['st-if', 'STOP does not win', 'IF NOT DI2 THEN DO1 := FALSE; END_IF; IF DI1 THEN DO1 := TRUE; END_IF;'],
    ['st-if', 'STOP read as if it were NO', `${M} IF DI2 THEN DO1 := FALSE; END_IF;`],
    ['st-elsif', 'no limit switches', 'DO1 := DI1; DO2 := DI2 AND NOT DI1;'],
    ['st-elsif', 'no interlock', 'DO1 := DI1 AND DI3; DO2 := DI2 AND DI4;'],
    ['st-var', 'the horn stays quiet for ever', 'VAR q : BOOL; END_VAR IF DI2 THEN q := TRUE; END_IF; DO1 := DI1; DO2 := DI1 AND NOT q;'],
    ['st-toggle', 'no edge', 'IF DI1 THEN DO1 := NOT DO1; END_IF;'],
    ['st-release', 'on the press', `${M} IF NOT DI2 THEN DO1 := FALSE; END_IF;`],
    ['st-release', 'starts by itself at power-up', 'VAR r : R_TRIG; END_VAR r(CLK := NOT DI1); IF r.Q THEN DO1 := TRUE; END_IF; IF NOT DI2 THEN DO1 := FALSE; END_IF;'],
    ['st-count', 'no edge', 'VAR n : INT; END_VAR IF DI3 THEN n := n + 1; END_IF; IF DI4 THEN n := 0; END_IF; DO2 := n >= 5; IF DI1 THEN DO1 := TRUE; END_IF; IF NOT DI2 OR DO2 THEN DO1 := FALSE; END_IF;'],
    ['st-case', 'red only', 'DO1 := DI1;'],
    ['st-pulse', 'as long as the button is held', 'VAR T2 : TOF; END_VAR DO1 := DI1; T2(IN := DI1, PT := T#5s); DO2 := T2.Q;'],
    ['st-mod', 'lit at zero', 'VAR p : R_TRIG; n : INT; END_VAR p(CLK := DI1); IF p.Q THEN n := n + 1; END_IF; DO1 := n MOD 3 = 0;'],
    ['st-paid', 'coins are not added up', 'VAR T1 : TON; END_VAR IF DI1 THEN DO1 := TRUE; END_IF; T1(IN := DO1, PT := T#2s); IF T1.Q THEN DO1 := FALSE; END_IF;'],
    ['st-level', 'one limit', 'DO1 := AI1 < 8.0; DO2 := AI1 < 1.5;'],
    ['st-fan', 'no limits', 'IF DI1 THEN AO1 := AI1; ELSE AO1 := 0.0; END_IF;'],
    ['st-oven', 'full on, full off', 'IF DI1 AND AI1 < 5.0 THEN AO1 := 10.0; ELSE AO1 := 0.0; END_IF;'],
    ['st-waves', 'straight through', 'AO1 := AI1;'],
    ['st-motors', 'written twice', 'IF DI1 THEN DO1 := TRUE; END_IF; IF NOT DI2 THEN DO1 := FALSE; END_IF; IF DI3 THEN DO2 := TRUE; END_IF; IF NOT DI4 THEN DO2 := FALSE; END_IF;'],
    ['st-function', 'no function', 'IF DI1 THEN AO1 := 5.0 + AI1 * 0.5; ELSE AO1 := 2.0 + AI1 * 0.3; END_IF;'],
    ['st-ramp', 'at once', 'IF DI1 THEN AO1 := 8.0; ELSE AO1 := 0.0; END_IF; DO1 := DI1;'],
    ['st-peak', 'no memory', 'AO1 := AI1; DO1 := AI1 > 7.0;'],
    ['st-valve', 'no dead band', 'VAR g : REAL; END_VAR IF DI1 THEN g := 8.0; ELSE g := 2.0; END_IF; DO1 := AI1 < g; DO2 := AI1 > g;'],
    [plcId(17), 'one is enough', 'DO1 := DI1 OR DI2 OR DI3;'],
    [plcId(18), 'at least one', 'DO1 := DI1 OR DI2 OR DI3;'],
    [plcId(21), 'a fixed level', 'VAR p : R_TRIG; END_VAR p(CLK := DI1); IF p.Q THEN DO1 := TRUE; END_IF; IF AI1 > 3.0 THEN DO1 := FALSE; END_IF;'],
  ];
  for (const [id, why, text] of WRONG) {
    it(`${id}: ${why}: not accepted`, () => {
      const d = ALL.find((x) => x.id === id)!;
      expect(compile(text, new Set(d.words)).error).toBeNull();
      expect(met(d, text)).toContain(false);
    });
  }

  const OTHER: [string, string, string][] = [
    ['st-if', 'as one line', 'DO1 := (DI1 OR DO1) AND DI2;'],
    ['st-elsif', 'as two lines', 'DO1 := DI1 AND DI3; DO2 := DI2 AND DI4 AND NOT DI1;'],
    ['st-release', 'with a memory of one scan', 'VAR was : BOOL; END_VAR IF was AND NOT DI1 THEN DO1 := TRUE; END_IF; was := DI1; IF NOT DI2 THEN DO1 := FALSE; END_IF;'],
    ['st-waves', 'as a slow filter', 'VAR f : REAL; END_VAR IF f = 0.0 THEN f := 5.0; END_IF; f := f + (AI1 - f) * 0.02; AO1 := f;'],
    ['st-oven', 'with a base value', 'IF DI1 THEN AO1 := LIMIT(0.0, 3.75 + (50.0 - AI1 * 10.0) * 1.5, 10.0); ELSE AO1 := 0.0; END_IF;'],
    ['st-car-park', 'with sums', 'VAR a, b : R_TRIG; n : INT; END_VAR a(CLK := DI1); b(CLK := DI2); IF a.Q THEN n := n + 1; END_IF; IF b.Q THEN n := n - 1; END_IF; IF DI3 THEN n := 0; END_IF; DO1 := n >= 4; DO2 := n < 4;'],
    [plcId(17), 'the other way round', 'DO1 := (DI1 OR DI2) AND (DI3 OR DI1 AND DI2);'],
    [plcId(23), 'with a rounded number', 'VAR n : INT; END_VAR n := REAL_TO_INT(AI1 - 0.4); DO1 := n >= 2; DO2 := n >= 4; DO3 := n >= 6; DO4 := n >= 8;'],
  ];
  for (const [id, how, text] of OTHER) it(`${id}: ${how}: accepted`, () => expect(met(ALL.find((x) => x.id === id)!, text)).not.toContain(false));

  it('hands out the language level by level, and every word at some point', () => {
    expect(plcKit(() => false).words).toEqual([]);
    expect(plcKit((id) => id === 'st-first').words).toEqual(['assign', 'not']);
    expect(plcKit(() => true).words).toEqual(WORDS);
    expect(new Set(ST_LEVELS.flatMap((d) => d.fresh ?? []))).toEqual(new Set(WORDS));
    for (const d of ST_LEVELS) for (const w of d.fresh ?? []) expect(d.words, d.id).toContain(w);
  });

  it('offers the free cabinet the languages and machines that are known', () => {
    expect(freePlants(plcKit(() => false))).toEqual([]);
    const st = plcKit((id) => id === 'st-first');
    expect(kitLangs(st)).toEqual(['st']);
    expect(freePlants(st)).toEqual(FREE_PLANTS);
    const all = plcKit(() => true);
    expect(kitLangs(all)).toEqual(['ladder', 'st', 'fbd']);
    expect(freePlants(all)).toEqual([...FREE_PLANTS, ...ANALOG_PLANTS]);
    expect(plcSandbox(all, ANALOG_PLANTS[0], 'st').plant).toBe(ANALOG_PLANTS[0]);
    expect(plcSandbox(all, null, 'ladder').plant).toBe(BARE);
  });

  it('draws every machine in every state it gets into', () => {
    const idle = compile('').prog!;
    for (const p of [...ALL.map((d) => d.plant), ...ANALOG_PLANTS]) {
      for (const [out, ao] of [[[true, false, true, false], 0], [[false, true, false, true], 10], [[false, false, false, false], 4.5]] as [boolean[], number][]) {
        const r = new Rig(p, idle);
        for (const c of p.controls) if (c.kind !== 'step') r.set(c.key, 1).wait(300);
        for (let i = 0; i < 800; i++) p.step(r.m, out, 10, ao);
        const svg = p.draw(r.m, out, ao);
        expect(svg, p.id).not.toMatch(/NaN|undefined/);
        for (const c of p.controls) expect(svg, `${p.id} ${c.key}`).toContain(`data-ctl="${c.key}"`);
      }
    }
  });
});
