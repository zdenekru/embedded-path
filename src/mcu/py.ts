/** Reads MicroPython: the part of it a first program needs, with machine.Pin and time. */

import { t } from '../i18n';
import type { Tok } from './cpp';
import { CodeError, TIME_FNS, type Expr, type Func, type Program, type Stmt, type Val } from './machine';

const RE = /(#[^\n]*)|(\x22(?:[^\x22\n\\]|\\.)*\x22?|\x27(?:[^\x27\n\\]|\\.)*\x27?)|(\d+\.\d*|\.\d+|0[xX][\da-fA-F]+|\d+)|([A-Za-z_]\w*)|(==|!=|<=|>=|\+=|-=|\*=|\/\/=|\/=|%=|\/\/|[-+*/%<>=():,.])|(\S)/g;

export function pyTokens(text: string): Tok[] {
  const out: Tok[] = [];
  let line = 1;
  let at = 0;
  for (const m of text.matchAll(RE)) {
    line += text.slice(at, m.index).split('\n').length - 1;
    at = m.index;
    out.push({ k: m[1] ? 'note' : m[2] ? 'str' : m[3] ? 'num' : m[4] ? 'id' : m[5] ? 'op' : 'bad', s: m[0], at: m.index, line });
  }
  return out;
}

export const PY_KEYWORDS = new Set(['if', 'elif', 'else', 'while', 'for', 'in', 'def', 'return', 'break', 'continue', 'pass', 'global', 'and', 'or', 'not', 'import', 'from', 'as', 'is']);
export const PY_CONSTS = new Set(['True', 'False', 'None']);  // i18n-ignore (program word)
const LATER = new Set(['print', 'class', 'try', 'except', 'with', 'lambda', 'yield', 'async', 'await', 'assert', 'del', 'raise', 'len', 'list', 'dict', 'str', 'int', 'float', 'input']);

interface Line {
  no: number;
  indent: number;
  toks: Tok[];
}

/** The text as lines with their indent; inside open brackets a line goes on. */
function lines(text: string): Line[] {
  const starts = [0];
  for (let k = 0; k < text.length; k++) if (text[k] === '\n') starts.push(k + 1);
  const out: Line[] = [];
  let open = 0;
  for (const x of pyTokens(text)) {
    if (x.k === 'note') continue;
    const last = out[out.length - 1];
    if (last && (open > 0 || last.toks[last.toks.length - 1].line === x.line)) last.toks.push(x);
    else {
      const lead = text.slice(starts[x.line - 1], x.at);
      out.push({ no: x.line, indent: lead.replace(/\t/g, '    ').length, toks: [x] });
    }
    if (x.k === 'op' && x.s === '(') open++;
    if (x.k === 'op' && x.s === ')') open = Math.max(0, open - 1);
  }
  return out;
}

export function parsePy(text: string): Program {
  const all = lines(text);
  let at = 0;
  let toks: Tok[] = [];
  let i = 0;
  let lineNo = 1;
  let fnLocals: { set: Set<string>; global: Set<string> } | null = null;
  let loops = 0;

  const fail = (line: number, msg: string): never => {
    throw new CodeError(line, msg);
  };
  const peek = (): Tok | undefined => toks[i];
  const is = (s: string): boolean => peek()?.s === s && peek()?.k !== 'str';
  const eat = (s: string): boolean => {
    if (!is(s)) return false;
    i++;
    return true;
  };
  const need = (s: string): void => {
    if (eat(s)) return;
    if (s === ')') fail(lineNo, t('A closing ) is missing.', 'Chybí uzavírací závorka ).'));
    fail(lineNo, peek() ? t(`Here should be ${s}, not “${peek()!.s}”.`, `Tady má být ${s}, ne „${peek()!.s}“.`) : t(`${s} is missing at the end of this line.`, `Na konci tohohle řádku chybí ${s}`));
  };
  const name = (): string => {
    const w = peek();
    if (w?.k !== 'id' || PY_KEYWORDS.has(w.s) || PY_CONSTS.has(w.s)) return fail(lineNo, t('A name belongs here.', 'Sem patří jméno.'));
    i++;
    return w.s;
  };
  const assigned = (n: string): void => {
    if (fnLocals && !fnLocals.global.has(n)) fnLocals.set.add(n);
  };

  /* ---- expressions ---- */

  const LEVELS = [['or'], ['and'], ['not'], ['==', '!=', '<', '>', '<=', '>='], ['+', '-'], ['*', '/', '//', '%']];
  function expr(level = 0): Expr {
    if (level === LEVELS.length) return unary();
    if (level === 2) return eat('not') ? { k: 'un', op: '!', e: expr(2), line: lineNo } : expr(3);
    let a = expr(level + 1);
    while (peek() && peek()!.k !== 'str' && LEVELS[level].includes(peek()!.s)) {
      const op = toks[i++].s;
      a = { k: 'bin', op: op === 'or' ? '||' : op === 'and' ? '&&' : op, a, b: expr(level + 1), line: lineNo };
    }
    return a;
  }
  function unary(): Expr {
    if (is('-') || is('+')) {
      const op = toks[i++].s as '-' | '+';
      return { k: 'un', op, e: unary(), line: lineNo };
    }
    let e = atom();
    for (;;) {
      if (eat('.')) e = { k: 'attr', of: e, name: name(), line: lineNo };
      else if (eat('(')) {
        const args: Expr[] = [];
        const named: Record<string, Expr> = {};
        while (!is(')')) {
          if (peek()?.k === 'id' && toks[i + 1]?.s === '=') {
            const n = name();
            i++;
            if (n !== 'value' && n !== 'pull') fail(lineNo, t(`“${n}=” is not used here.`, `„${n}=“ se tu nepoužívá.`));
            named[n] = expr();
          } else args.push(expr());
          if (!eat(',')) break;
        }
        need(')');
        e = { k: 'pycall', fn: e, args, named, line: lineNo };
      } else return e;
    }
  }
  function atom(): Expr {
    const w = peek();
    if (!w) return fail(lineNo, t('A value is missing at the end of this line.', 'Na konci tohohle řádku chybí hodnota.'));
    if (eat('(')) {
      const e = expr();
      need(')');
      return e;
    }
    i++;
    const val = (v: Val): Expr => ({ k: 'val', v, line: lineNo });
    if (w.k === 'num') return val(Number(w.s));
    if (w.k === 'str') {
      if (w.s.length < 2 || w.s[w.s.length - 1] !== w.s[0]) fail(lineNo, t('The closing quote is missing.', 'Chybí uzavírací uvozovka.'));
      return val(w.s.slice(1, -1));
    }
    if (PY_CONSTS.has(w.s)) return val(w.s === 'None' ? null : w.s === 'True');  // i18n-ignore (program word)
    if (LATER.has(w.s)) fail(lineNo, t(`${w.s} is a real Python word, but this hex does not use it yet.`, `${w.s} je opravdové slovo Pythonu, ale tenhle hex ho ještě nepoužívá.`));
    if (w.k === 'id' && !PY_KEYWORDS.has(w.s)) return { k: 'var', name: w.s, line: lineNo };
    if (w.k === 'bad') fail(lineNo, w.s === ';' || w.s === '{' || w.s === '}' ? t(`Python does without ${w.s}`, `Python se bez ${w.s} obejde.`) : t(`The sign “${w.s}” is not used here.`, `Znak „${w.s}“ se tu nepoužívá.`));
    return fail(lineNo, t(`A value is missing before “${w.s}”.`, `Před „${w.s}“ chybí hodnota.`));
  }

  /* ---- lines ---- */

  const endLine = (): void => {
    const w = peek();
    if (!w) return;
    if (w.k === 'op' && w.s === '=') fail(lineNo, t('One = stores a value. To compare, write two: ==', 'Jedno = ukládá hodnotu. Na porovnání piš dvě: =='));
    fail(lineNo, w.s === ';' || w.s === '{' ? t(`Python does without ${w.s}`, `Python se bez ${w.s} obejde.`) : t(`“${w.s}” does not belong here.`, `„${w.s}“ sem nepatří.`));
  };
  /** The colon and the indented lines under it. */
  function suite(indent: number): Stmt[] {
    const no = lineNo;
    if (is('=')) endLine();
    if (!eat(':')) fail(no, t('A colon : is missing at the end of this line.', 'Na konci tohohle řádku chybí dvojtečka :'));
    endLine();
    const next = all[at];
    if (!next || next.indent <= indent) fail(next?.no ?? no, t('What belongs under the line with the colon has to be moved in by four spaces.', 'Co patří pod řádek s dvojtečkou, musí být odsazené o čtyři mezery.'));
    return block(next.indent);
  }
  function block(indent: number): Stmt[] {
    const out: Stmt[] = [];
    while (at < all.length && all[at].indent >= indent) {
      const l = all[at];
      if (l.indent > indent) fail(l.no, t('This line is moved in too far.', 'Tenhle řádek je odsazený moc.'));
      at++;
      [toks, i, lineNo] = [l.toks, 0, l.no];
      out.push(statement(indent));
    }
    if (at < all.length && indent > 0 && all[at].indent > 0 && !indents.includes(all[at].indent)) fail(all[at].no, t('The indent of this line fits no line above it.', 'Odsazení tohohle řádku nesedí k žádnému řádku nad ním.'));
    return out;
  }
  /** Indents of the blocks open now. */
  const indents: number[] = [];
  function nested(indent: number): Stmt[] {
    indents.push(indent);
    const b = suite(indent);
    indents.pop();
    return b;
  }
  function looped(indent: number): Stmt[] {
    loops++;
    const b = nested(indent);
    loops--;
    return b;
  }
  /** The rest of an if: elif and else at the same indent. */
  function otherwise(indent: number): Stmt[] {
    const l = all[at];
    if (!l || l.indent !== indent || !['elif', 'else'].includes(l.toks[0].s)) return [];
    at++;
    [toks, i, lineNo] = [l.toks, 1, l.no];
    if (l.toks[0].s === 'else') return nested(indent);
    const line = l.no;
    const cond = expr();
    const then = nested(indent);
    return [{ k: 'if', cond, then, else: otherwise(indent), line }];
  }

  function statement(indent: number): Stmt {
    const line = lineNo;
    const w = toks[0];
    const done = (x: Stmt): Stmt => {
      endLine();
      return x;
    };
    if (w.k === 'id') {
      if (LATER.has(w.s)) atom();
      if (eat('import')) return done({ k: 'import', binds: [module()], line });
      if (eat('from')) {
        const m = name();
        if (m !== 'machine' && m !== 'time') fail(line, t(`There is no “${m}” here: only machine and time.`, `„${m}“ tu není: jen machine a time.`));
        need('import');
        const binds: [string, Val][] = [];
        do {
          const n = name();
          if (m === 'machine' ? n !== 'Pin' : !TIME_FNS.includes(n)) fail(line, t(`${m} has nothing called “${n}” that works here.`, `${m} tu nic jménem „${n}“ nemá.`));  // i18n-ignore (program word)
          binds.push([n, m === 'machine' ? { cls: 'Pin' } : { std: n }]);  // i18n-ignore (program word)
        } while (eat(','));
        return done({ k: 'import', binds, line });
      }
      if (eat('if')) {
        const cond = expr();
        const then = nested(indent);
        return { k: 'if', cond, then, else: otherwise(indent), line };
      }
      if (is('elif') || is('else')) fail(line, t(`This ${w.s} has no if right above it with the same indent.`, `Tenhle ${w.s} nemá těsně nad sebou if se stejným odsazením.`));
      if (eat('while')) return { k: 'while', cond: expr(), body: looped(indent), line };
      if (eat('for')) {
        const n = name();
        assigned(n);
        need('in');
        if (!eat('range')) fail(line, t('Here a for always counts: for i in range(3):', 'Tady for vždycky počítá: for i in range(3):'));
        need('(');
        const args: Expr[] = [];
        do args.push(expr());
        while (eat(','));
        need(')');
        if (args.length > 3) fail(line, t('range() takes at most three numbers.', 'range() bere nejvýš tři čísla.'));
        return { k: 'range', name: n, args, body: looped(indent), line };
      }
      if (eat('def')) {
        if (fnLocals) fail(line, t('A function inside a function is not used here.', 'Funkce uvnitř funkce se tu nepoužívá.'));
        const f: Func = { name: name(), params: [], body: [] };
        need('(');
        while (!is(')')) {
          f.params.push({ name: name() });
          if (!eat(',')) break;
        }
        need(')');
        const was = loops;
        loops = 0;
        fnLocals = { set: new Set(f.params.map((p) => p.name)), global: new Set() };
        f.body = nested(indent);
        f.locals = fnLocals.set;
        fnLocals = null;
        loops = was;
        return { k: 'def', fn: f, line };
      }
      if (eat('return')) {
        if (!fnLocals) fail(line, t('return belongs inside a function.', 'return patří dovnitř funkce.'));
        return done({ k: 'return', e: peek() ? expr() : null, line });
      }
      if (eat('break') || eat('continue')) {
        if (!loops) fail(line, t(`${w.s} belongs inside a loop.`, `${w.s} patří dovnitř smyčky.`));
        return done({ k: w.s as 'break' | 'continue', line });
      }
      if (eat('pass')) return done({ k: 'pass', line });
      if (eat('global')) {
        do {
          const n = name();
          fnLocals?.global.add(n);
          fnLocals?.set.delete(n);
        } while (eat(','));
        return done({ k: 'pass', line });
      }
      const op = toks[1];
      if (op?.k === 'op' && ['=', '+=', '-=', '*=', '/=', '//=', '%='].includes(op.s)) {
        const n = name();
        assigned(n);
        i++;
        return done({ k: 'set', name: n, op: op.s === '=' ? '=' : op.s.slice(0, -1), e: expr(), line });
      }
    }
    const e = expr();
    endLine();
    if (e.k === 'attr') fail(line, t(`Brackets are missing: ${e.name}()`, `Chybí závorky: ${e.name}()`));
    return { k: 'expr', e, line };
  }
  function module(): [string, Val] {
    const m = name();
    if (m !== 'machine' && m !== 'time') fail(lineNo, t(`There is no “${m}” here: only machine and time.`, `„${m}“ tu není: jen machine a time.`));
    return [m, { mod: m }];
  }

  if (all[0]?.indent) fail(all[0].no, t('This line is moved in too far.', 'Tenhle řádek je odsazený moc.'));
  return { lang: 'py', top: block(0), funcs: new Map() };
}
