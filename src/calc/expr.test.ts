import { describe, expect, it } from 'vitest';
import { evaluate, formatResult } from './expr';

describe('calculator expressions', () => {
  it('respects precedence and brackets', () => {
    expect(evaluate('2+3*4')).toBe(14);
    expect(evaluate('(2+3)*4')).toBe(20);
    expect(evaluate('(9−2)÷470')).toBeCloseTo(0.014894, 5);
    expect(evaluate('10-4-3')).toBe(3);
    expect(evaluate('8/4/2')).toBe(1);
  });

  it('handles decimals and unary minus', () => {
    expect(evaluate('0.5+.25')).toBe(0.75);
    expect(evaluate('-3*-2')).toBe(6);
    expect(evaluate('-(2+3)')).toBe(-5);
    expect(evaluate('1/(1/1000+1/1000)')).toBe(500);
  });

  it('rejects broken input', () => {
    for (const bad of ['2+', '(1+2', '1..2', '3/0', '2)', '*3', '1.2.3']) expect(() => evaluate(bad)).toThrow();
  });

  it('formats results', () => {
    expect(formatResult(0.1 + 0.2)).toBe('0.3');
    expect(formatResult(7 / 470)).toBe('0.01489361702');
    expect(formatResult(1 / 3)).toBe('0.3333333333');
    expect(formatResult(2e12)).toBe('2e12');
    expect(formatResult(-42)).toBe('-42');
  });
});
