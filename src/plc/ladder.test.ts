import { describe, expect, it } from 'vitest';
import { SCAN_MS, elements, freshPlc, insert, lint, newEl, newRung, outputs, parse, remove, scan, targets, toText, type Program } from './ladder';

const P = (t: string): Program => parse(t).prog;
/** Runs the program over inputs given as '1010' for a number of scans each; returns DO1 after each step. */
function drive(text: string, steps: [string, number][], out = 1): string {
  const prog = P(text);
  const st = freshPlc();
  return steps.map(([di, n]) => {
    for (let i = 0; i < n; i++) scan(prog, st, [...di].map((c) => c === '1'));
    return outputs(st)[out - 1] ? '1' : '0';
  }).join('');
}
const ms = (x: number): number => x / SCAN_MS;

describe('the text form', () => {
  it('writes back what it reads', () => {
    for (const s of ['(DI1 | DO1) DI2 = DO1', '!DI1 ^DI2 ~M3 = S:DO1 R:M2', 'DI1 TON:T1:3000 = DO2', '((DI1 DI2 | M1) DI3 | C1.QD) CTUD:C1:4:DI3:DI2 =', '? CTU:C2:5:? = ?', '= DO1']) expect(toText(P(s))).toBe(s);
  });
  it('skips what it does not know and never throws', () => {
    for (const s of ['DI9 = DO1', 'DI1 ) ( | = X', 'FOO:T1:1 = DO1', '((((', '||', 'TON:T1:x = DO7', '\0', 'DI1 = DI1']) expect(() => parse(s)).not.toThrow();
    expect(parse('DI9 DI1 = DO1')).toMatchObject({ skipped: 1 });
    expect(toText(P('DI1 = DI1'))).toBe('DI1 =');
  });
});

describe('the scan', () => {
  it('contacts, series and parallel', () => {
    expect(drive('DI1 = DO1', [['0', 1], ['1', 1], ['0', 1]])).toBe('010');
    expect(drive('!DI1 = DO1', [['0', 1], ['1', 1]])).toBe('10');
    expect(drive('(DI1 | DI2) DI3 = DO1', [['100', 1], ['101', 1], ['011', 1], ['001', 1]])).toBe('0110');
  });
  it('a self-holding rung', () => {
    expect(drive('(DI1 | DO1) DI2 = DO1', [['01', 1], ['11', 1], ['01', 5], ['00', 1], ['01', 1]])).toBe('01100');
  });
  it('set and reset: the lower rung wins', () => {
    expect(drive('DI1 = S:DO1\nDI2 = R:DO1', [['10', 1], ['00', 1], ['11', 1], ['00', 1]])).toBe('1100');
    expect(drive('DI2 = R:DO1\nDI1 = S:DO1', [['10', 1], ['11', 1], ['01', 1]])).toBe('110');
  });
  it('two coils of one output: the last rung wins', () => {
    expect(drive('DI1 = DO1\nDI2 = DO1', [['10', 3], ['01', 1]])).toBe('01');
  });
  it('edges last one scan', () => {
    expect(drive('^DI1 = DO1', [['0', 1], ['1', 1], ['1', 1], ['0', 1], ['1', 1]])).toBe('01001');
    expect(drive('~DI1 = DO1', [['1', 1], ['0', 1], ['0', 1]])).toBe('010');
    expect(drive('^DI1 = M1\n(M1 !DO1 | !M1 DO1) = DO1', [['0', 1], ['1', 9], ['0', 3], ['1', 4], ['0', 1]])).toBe('01100');
  });
  it('TON waits, and starts over when the power goes', () => {
    expect(drive('DI1 TON:T1:1000 = DO1', [['1', ms(980)], ['1', ms(50)], ['0', 1], ['1', ms(900)], ['0', 1], ['1', ms(900)]])).toBe('010000');
  });
  it('TOF holds on after the power goes', () => {
    expect(drive('DI1 TOF:T1:1000 = DO1', [['0', 1], ['1', 1], ['0', ms(950)], ['1', 1], ['0', ms(950)], ['0', ms(100)]])).toBe('011110');
  });
  it('CTU counts rising edges only, R clears it', () => {
    expect(drive('DI1 CTU:C1:2:DI2 = DO1', [['1', 50], ['0', 1], ['1', 1], ['0', 9], ['01', 1], ['0', 1]])).toBe('001100');
  });
  it('CTUD counts up and down, never below zero', () => {
    expect(drive('DI1 CTUD:C1:1:DI3:DI2 = DO1', [['01', 1], ['0', 1], ['1', 1], ['0', 1], ['01', 1]])).toBe('00110');
  });
});

describe('editing', () => {
  it('builds start–stop–hold from the places offered', () => {
    const prog: Program = [newRung()];
    const root = prog[0].logic;
    expect(insert(prog, newEl('no', prog, 'DI1'), { kind: 'ser', ser: root.id, at: 0 })).toBe(true);
    expect(insert(prog, newEl('no', prog, 'DO1'), { kind: 'par', ser: root.id, at: 0 })).toBe(true);
    expect(insert(prog, newEl('no', prog, 'DI2'), { kind: 'ser', ser: root.id, at: 1 })).toBe(true);
    expect(insert(prog, newEl('coil', prog, 'DO1'), { kind: 'out', rung: prog[0].id })).toBe(true);
    expect(toText(prog)).toBe('(DI1 | DO1) DI2 = DO1');
    // A third branch under a single one joins the same parallel.
    const par = root.items[0];
    if (par.k !== 'par') throw new Error('no parallel');
    insert(prog, newEl('no', prog, 'M1'), { kind: 'par', ser: par.items[1].id, at: 0 });
    expect(toText(prog)).toBe('(DI1 | DO1 | M1) DI2 = DO1');
    for (const v of ['DO1', 'M1']) remove(prog, elements(prog).find((e) => e.v === v)!.id);
    expect(toText(prog)).toBe('DI1 DI2 = DO1');
  });
  it('every place offered takes the element, and coils go only to the right end', () => {
    for (const t of ['no', 'ton', 'coil'] as const) {
      const text = '((DI1 DI2 | M1) DI3 | C1.Q) DI4 = DO1\n= DO2';
      for (let i = 0; i < targets(P(text), t).length; i++) {
        const prog = P(text);
        const el = newEl(t, prog);
        expect(insert(prog, el, targets(prog, t)[i])).toBe(true);
        expect(elements(prog)).toHaveLength(9);
        // What was built survives the text form, and comes apart again.
        expect(toText(P(toText(prog)))).toBe(toText(prog));
        remove(prog, el.id);
        expect(elements(prog)).toHaveLength(8);
      }
    }
    const prog = P('DI1 = DO1');
    expect(insert(prog, newEl('coil'), { kind: 'ser', ser: prog[0].logic.id, at: 0 })).toBe(false);
  });
  it('blocks get instances of their own', () => {
    expect(newEl('ton', P('DI1 TON:T1:5 =')).v).toBe('T2');
    expect(newEl('ctu', P('DI1 TON:T1:5 =')).v).toBe('C1');
  });
  it('points out the usual mistakes', () => {
    const k = (s: string): string | undefined => lint(P(s))?.kind;
    expect(k('')).toBe('empty');
    expect(k('? = DO1')).toBe('unset');
    expect(k('DI1 =')).toBe('open');
    expect(k('= DO1')).toBe('always');
    expect(k('DI1 = DO1\nDI2 = DO1')).toBe('twice');
    expect(k('DI1 = DO1\nDI2 = R:DO1')).toBe('mixed');
    expect(k('DI1 TON:T1:5 =\nDI2 TOF:T1:5 = DO1')).toBe('instance');
    expect(k('DI1 TON:T1:5 =\n(T1.Q | DO1) = DO1')).toBeUndefined();
  });
});
