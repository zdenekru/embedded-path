/**
 * Arithmetic for the pocket calculator: + − × ÷, brackets, decimal point (or comma), unary minus.
 * A small recursive-descent parser (no eval), so later calculators can add functions.
 *
 *   expr   = term (('+' | '-') term)*
 *   term   = factor (('*' | '/') factor)*
 *   factor = ('-' | '+') factor | number | '(' expr ')'
 */

import { t } from '../i18n';

export class CalcError extends Error {}

type Token = { t: 'num'; v: number } | { t: 'op'; v: string };

/** Accepts both ASCII and display symbols (×, ÷, −), and a decimal comma as well as a point. */
export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.');
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') {
      i++;
    } else if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const text = s.slice(i, j);
      if ((text.match(/\./g) ?? []).length > 1 || text === '.') throw new CalcError(t(`Bad number ${text}`, `Chybné číslo ${text}`));
      out.push({ t: 'num', v: Number(text) });
      i = j;
    } else if ('+-*/()'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
    } else {
      throw new CalcError(t(`Unexpected ${c}`, `Nečekané ${c}`));
    }
  }
  return out;
}

export function evaluate(src: string): number {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const isOp = (v: string): boolean => peek()?.t === 'op' && peek()!.v === v;

  function expr(): number {
    let v = term();
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++].v;
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  function term(): number {
    let v = factor();
    while (isOp('*') || isOp('/')) {
      const op = tokens[pos++].v;
      const r = factor();
      if (op === '/' && r === 0) throw new CalcError(t('Division by zero', 'Dělení nulou'));
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function factor(): number {
    const tok = peek();
    if (!tok) throw new CalcError(t('Unexpected end', 'Nečekaný konec'));
    if (isOp('-') || isOp('+')) {
      pos++;
      const v = factor();
      return tok.v === '-' ? -v : v;
    }
    if (tok.t === 'num') {
      pos++;
      return tok.v;
    }
    if (isOp('(')) {
      pos++;
      const v = expr();
      if (!isOp(')')) throw new CalcError(t('Missing )', 'Chybí )'));
      pos++;
      return v;
    }
    throw new CalcError(t(`Unexpected ${tok.v}`, `Nečekané ${tok.v}`));
  }

  if (tokens.length === 0) return 0;
  const v = expr();
  if (pos < tokens.length) throw new CalcError(t(`Unexpected ${tokens[pos].v}`, `Nečekané ${tokens[pos].v}`));
  if (!Number.isFinite(v)) throw new CalcError(t('Overflow', 'Přetečení'));
  return v;
}

/** Display text: up to 10 significant digits, exponent form for very large or small numbers. */
export function formatResult(v: number): string {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e10 || a < 1e-6) {
    const [m, e] = v.toExponential(6).split('e');
    return `${trimZeros(m)}e${e.replace('+', '')}`;
  }
  return trimZeros(v.toPrecision(10));
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}
