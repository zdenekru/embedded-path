/** Reads Arduino C++: the part of it a first program needs. What it does not know it names, with the line. */

import { t } from '../i18n';
import { CodeError, type CType, type Expr, type Func, type Program, type Stmt } from './machine';

export interface Tok {
  k: 'id' | 'num' | 'op' | 'str' | 'note' | 'bad';
  s: string;
  at: number;
  line: number;
}

const RE = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(\x22(?:[^\x22\n\\]|\\.)*\x22?)|(\d+\.\d*|\.\d+|0[xX][\da-fA-F]+|\d+)|([A-Za-z_]\w*)|(&&|\|\||==|!=|<=|>=|\+\+|--|\+=|-=|\*=|\/=|%=|[-+*/%<>=!(){};,])|(\S)/g;

export function cppTokens(text: string): Tok[] {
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

/** Functions of the board: how many values they want, and whether they give one back. */
export const CPP_FNS: Record<string, { args: number; gives: boolean }> = {
  pinMode: { args: 2, gives: false },
  digitalWrite: { args: 2, gives: false },
  digitalRead: { args: 1, gives: true },
  delay: { args: 1, gives: false },
  millis: { args: 0, gives: true },
};
export const CPP_CONSTS: Record<string, number> = {
  LOW: 0, HIGH: 1, false: 0, true: 1, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, LED_BUILTIN: 13,
  A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19,
};
export const CPP_KEYWORDS = new Set(['if', 'else', 'while', 'for', 'return', 'break', 'continue', 'const']);
const TYPES: Record<string, CType> = { int: 'int', bool: 'bool', boolean: 'bool', byte: 'byte', long: 'int', void: 'void' };
export const CPP_TYPES = new Set([...Object.keys(TYPES), 'unsigned']);
/** Real Arduino words that come later in the game. */
const LATER = new Set(['analogWrite', 'analogRead', 'Serial', 'float', 'double', 'String', 'char', 'switch', 'do', 'tone', 'attachInterrupt', 'delayMicroseconds', 'micros', 'random', 'map', 'static', 'struct', 'enum']);  // i18n-ignore (program word)

type Known = { is: 'var' | 'const' };

export function parseCpp(text: string): Program {
  const toks = cppTokens(text).filter((x) => x.k !== 'note');
  const lastLine = toks[toks.length - 1]?.line ?? 1;
  const funcs = new Map<string, Func>();
  const top: Stmt[] = [];
  /** Calls to check once every function is known. */
  const calls: { name: string; args: number; line: number; value: boolean }[] = [];
  const scopes: Map<string, Known>[] = [new Map()];
  let inFn: Func | null = null;
  let loops = 0;
  let i = 0;

  const peek = (d = 0): Tok | undefined => toks[i + d];
  const is = (s: string, d = 0): boolean => peek(d)?.s === s && peek(d)?.k !== 'str';
  const lineNow = (): number => peek()?.line ?? lastLine;
  const lineBefore = (): number => toks[i - 1]?.line ?? 1;
  const fail = (line: number, msg: string): never => {
    throw new CodeError(line, msg);
  };
  const eat = (s: string): boolean => {
    if (!is(s)) return false;
    i++;
    return true;
  };
  const semi = (): void => {
    if (!eat(';')) fail(lineBefore(), t('A semicolon ; is missing at the end of this line.', 'Na konci tohohle řádku chybí středník ;'));
  };
  const need = (s: string): void => {
    if (eat(s)) return;
    const got = peek();
    if (s === '}') fail(lineBefore(), t('A closing } is missing: every { needs its }.', 'Chybí uzavírací }: každá { potřebuje svou }.'));
    if (s === ')') fail(lineBefore(), t('A closing ) is missing.', 'Chybí uzavírací závorka ).'));
    fail(got?.line ?? lastLine, got ? t(`Here should be ${s}, not “${got.s}”.`, `Tady má být ${s}, ne „${got.s}“.`) : t(`The program ends too early: ${s} is missing.`, `Program končí moc brzy: chybí ${s}.`));
  };
  const known = (name: string): Known | undefined => {
    for (let k = scopes.length - 1; k >= 0; k--) if (scopes[k].has(name)) return scopes[k].get(name);
    return undefined;
  };

  /** "Did you mean digitalWrite?" for a name that differs only in capitals. */
  const strange = (name: string, line: number): never => {
    if (LATER.has(name)) fail(line, t(`${name} is a real Arduino word, but this hex does not use it yet.`, `${name} je opravdové slovo Arduina, ale tenhle hex ho ještě nepoužívá.`));
    const all = [...Object.keys(CPP_FNS), ...Object.keys(CPP_CONSTS), ...CPP_KEYWORDS, ...CPP_TYPES, ...funcs.keys(), ...scopes.flatMap((x) => [...x.keys()])];
    const near = all.find((x) => x.toLowerCase() === name.toLowerCase());
    if (near) fail(line, t(`“${name}” is not known. Capitals matter: did you mean ${near}?`, `„${name}“ neznám. Na velikosti písmen záleží: nemá to být ${near}?`));
    return fail(line, t(`“${name}” is not known. Check the spelling, or declare it first: int ${name} = 0;`, `„${name}“ neznám. Zkontroluj, jak je to napsané, nebo to nejdřív založ: int ${name} = 0;`));
  };

  const type = (): CType | null => {
    const w = peek();
    if (w?.k !== 'id') return null;
    if (w.s === 'unsigned') {
      i++;
      if (is('long') || is('int')) i++;
      return 'ulong';
    }
    if (!Object.hasOwn(TYPES, w.s)) return null;
    i++;
    if (w.s === 'long' && is('int')) i++;
    return TYPES[w.s];
  };
  const name = (): Tok => {
    const w = peek();
    if (w?.k !== 'id' || CPP_KEYWORDS.has(w.s) || CPP_TYPES.has(w.s) || Object.hasOwn(CPP_CONSTS, w.s)) return fail(lineNow(), t('A name of your own belongs here: letters, digits and _, not starting with a digit.', 'Sem patří vlastní jméno: písmena, číslice a _, na začátku ne číslice.'));
    i++;
    return w;
  };

  /* ---- expressions ---- */

  const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
  function expr(level = 0): Expr {
    if (level === LEVELS.length) return unary();
    let a = expr(level + 1);
    while (peek()?.k === 'op' && LEVELS[level].includes(peek()!.s)) {
      const op = toks[i++];
      a = { k: 'bin', op: op.s, a, b: expr(level + 1), line: op.line };
    }
    return a;
  }
  function unary(): Expr {
    const w = peek();
    if (w?.k === 'op' && (w.s === '!' || w.s === '-' || w.s === '+')) {
      i++;
      return { k: 'un', op: w.s, e: unary(), line: w.line };
    }
    return atom();
  }
  function atom(): Expr {
    const w = peek();
    if (!w) return fail(lastLine, t('The program ends in the middle of a line.', 'Program končí uprostřed řádku.'));
    if (eat('(')) {
      const e = expr();
      need(')');
      return e;
    }
    if (w.k === 'num') {
      i++;
      if (w.s.includes('.')) fail(w.line, t('Only whole numbers here: delay counts in milliseconds, so half a second is 500.', 'Tady jen celá čísla: delay počítá v milisekundách, takže půl sekundy je 500.'));
      return { k: 'val', v: Number(w.s), line: w.line };
    }
    if (w.k === 'id' && !CPP_KEYWORDS.has(w.s) && !CPP_TYPES.has(w.s)) {
      i++;
      if (is('(')) return call(w, true);
      if (Object.hasOwn(CPP_CONSTS, w.s)) return { k: 'val', v: CPP_CONSTS[w.s], line: w.line };
      if (!known(w.s)) strange(w.s, w.line);
      return { k: 'var', name: w.s, line: w.line };
    }
    return fail(w.k === 'op' && i > 0 ? lineBefore() : w.line, t(`A value is missing before “${w.s}”.`, `Před „${w.s}“ chybí hodnota.`));
  }
  function call(w: Tok, value: boolean): Expr {
    need('(');
    const args: Expr[] = [];
    if (!is(')')) {
      do args.push(expr());
      while (eat(','));
    }
    need(')');
    calls.push({ name: w.s, args: args.length, line: w.line, value });
    return { k: 'call', name: w.s, args, line: w.line };
  }
  /** A condition in brackets; a single = in it is the oldest trap there is. */
  function cond(): Expr {
    need('(');
    const e = expr();
    if (is('=')) fail(lineNow(), t('One = stores a value. To compare, write two: ==', 'Jedno = ukládá hodnotu. Na porovnání piš dvě: =='));
    need(')');
    if (is(';')) fail(lineNow(), t('No semicolon after the brackets of an if, a while or a for: it would cut off what follows.', 'Za závorkou if, while ani for středník nepatří: odřízl by to, co následuje.'));
    return e;
  }

  /* ---- statements ---- */

  function declare(w: Tok, k: Known): void {
    const here = scopes[scopes.length - 1];
    if (here.has(w.s) || (scopes.length === 1 && funcs.has(w.s))) fail(w.line, t(`“${w.s}” is there twice.`, `„${w.s}“ je tu dvakrát.`));
    here.set(w.s, k);
  }
  function variables(ty: CType, constant: boolean, into: Stmt[], w = name()): void {
    if (ty === 'void') fail(w.line, t('A variable cannot be void: write int.', 'Proměnná nemůže být void: napiš int.'));
    for (;;) {
      let e: Expr = { k: 'val', v: 0, line: w.line };
      if (eat('=')) e = expr();
      else if (constant) fail(w.line, t('A const needs its value at once: const int LED = 8;', 'Konstanta potřebuje hodnotu hned: const int LED = 8;'));
      declare(w, { is: constant ? 'const' : 'var' });
      into.push({ k: 'set', name: w.s, op: '=', e, type: ty, line: w.line });
      if (!eat(',')) break;
      w = name();
    }
    semi();
  }
  /** name = …, name += …, name++ — without the semicolon. */
  function change(): Stmt {
    const pre = is('++') || is('--') ? toks[i++] : null;
    const w = peek()!;
    if (w?.k !== 'id') return fail(lineNow(), t(`This line cannot start with “${w?.s ?? ''}”.`, `Řádek nemůže začínat „${w?.s ?? ''}“.`));
    i++;
    if (!pre && is('(')) return { k: 'expr', e: call(w, false), line: w.line };
    const k = known(w.s);
    const op = pre ?? peek();
    const step = op && (op.s === '++' || op.s === '--');
    const sets = op && ['=', '+=', '-=', '*=', '/=', '%='].includes(op.s);
    if (!k && Object.hasOwn(CPP_CONSTS, w.s)) fail(w.line, t(`${w.s} is a fixed value: it cannot be changed.`, `${w.s} je pevná hodnota: nejde změnit.`));
    if (!k) strange(w.s, w.line);
    if (!step && !sets) return fail(w.line, t(`This does nothing with “${w.s}”. Did you want to set it with = ?`, `Tohle s „${w.s}“ nic nedělá. Mělo se nastavit pomocí = ?`));
    if (k!.is === 'const') fail(w.line, t(`“${w.s}” is const: it cannot be changed.`, `„${w.s}“ je const: nejde změnit.`));
    if (!pre) i++;
    if (step) return { k: 'set', name: w.s, op: op.s === '++' ? '+' : '-', e: { k: 'val', v: 1, line: w.line }, line: w.line };
    return { k: 'set', name: w.s, op: op!.s === '=' ? '=' : op!.s[0], e: expr(), line: w.line };
  }
  function body(): Stmt[] {
    need('{');
    scopes.push(new Map());
    const out: Stmt[] = [];
    while (!is('}')) {
      if (!peek()) need('}');
      statement(out);
    }
    i++;
    scopes.pop();
    return out;
  }
  /** What an if or a loop does: a { block }, or one statement. */
  function inside(): Stmt[] {
    if (is('{')) return body();
    scopes.push(new Map());
    const out: Stmt[] = [];
    statement(out);
    scopes.pop();
    return out;
  }
  function looped(): Stmt[] {
    loops++;
    const b = inside();
    loops--;
    return b;
  }
  function statement(out: Stmt[]): void {
    const w = peek();
    if (!w) return need('}');
    const { line } = w;
    if (eat(';')) return;
    if (is('{')) return void out.push({ k: 'block', body: body(), line });
    if (w.k === 'id') {
      if (eat('const')) {
        const ty = type();
        if (!ty) fail(line, t('After const comes a type: const int LED = 8;', 'Za const patří typ: const int LED = 8;'));
        return variables(ty!, true, out);
      }
      const ty = type();
      if (ty) {
        const n = name();
        if (is('(')) fail(n.line, t(`${n.s}() starts inside another function: a } is missing above it.`, `${n.s}() začíná uvnitř jiné funkce: nad ní chybí }.`));
        return variables(ty, false, out, n);
      }
      if (eat('if')) {
        const c = cond();
        const then = inside();
        return void out.push({ k: 'if', cond: c, then, else: eat('else') ? inside() : [], line });
      }
      if (is('else')) fail(line, t('This else has no if right before it.', 'Tenhle else nemá těsně před sebou žádné if.'));
      if (eat('while')) return void out.push({ k: 'while', cond: cond(), body: looped(), line });
      if (eat('for')) {
        need('(');
        scopes.push(new Map());
        const init: Stmt[] = [];
        if (!eat(';')) {
          const ft = type();
          if (ft) variables(ft, false, init);
          else {
            init.push(change());
            semi();
          }
        }
        const c = is(';') ? null : expr();
        semi();
        const step = is(')') ? null : change();
        need(')');
        if (is(';')) fail(lineNow(), t('No semicolon after the brackets of an if, a while or a for: it would cut off what follows.', 'Za závorkou if, while ani for středník nepatří: odřízl by to, co následuje.'));
        const b = looped();
        scopes.pop();
        return void out.push({ k: 'for', init, cond: c, step, body: b, line });
      }
      if (eat('return')) {
        const e = is(';') ? null : expr();
        if (inFn && (inFn.type === 'void') === Boolean(e)) fail(line, e ? t('A void function gives nothing back.', 'Funkce void nic nevrací.') : t('This function has to give a value back.', 'Tahle funkce musí vrátit hodnotu.'));
        semi();
        return void out.push({ k: 'return', e, line });
      }
      if (is('break') || is('continue')) {
        if (!loops) fail(line, t(`${w.s} belongs inside a loop.`, `${w.s} patří dovnitř smyčky.`));
        i++;
        semi();
        return void out.push({ k: w.s as 'break' | 'continue', line });
      }
    }
    out.push(change());
    semi();
  }

  /* ---- the whole file ---- */

  const bad = toks.find((x) => x.k === 'bad' || (x.k === 'str'));
  while (i < toks.length) {
    const w = peek()!;
    if (w.s === '}') fail(w.line, t('One } too many.', 'Jedna } je tu navíc.'));
    if (w === bad) break;
    if (eat('const')) {
      const ty = type();
      if (!ty) fail(w.line, t('After const comes a type: const int LED = 8;', 'Za const patří typ: const int LED = 8;'));
      variables(ty!, true, top);
      continue;
    }
    const ty = type();
    if (!ty) {
      if (w.k === 'id' && peek(1)?.s === '(' && (w.s === 'setup' || w.s === 'loop')) fail(w.line, t(`Write void ${w.s}()`, `Napiš void ${w.s}()`));
      if (w.k === 'id' && !Object.hasOwn(CPP_FNS, w.s) && !known(w.s) && !CPP_KEYWORDS.has(w.s)) strange(w.s, w.line);
      fail(w.line, t('Commands belong inside setup() or loop(), between { and }.', 'Příkazy patří dovnitř setup() nebo loop(), mezi { a }.'));
    }
    const n = name();
    if (!is('(')) {
      variables(ty!, false, top, n);
      continue;
    }
    if (funcs.has(n.s) || known(n.s) || Object.hasOwn(CPP_FNS, n.s)) fail(n.line, t(`“${n.s}” is there twice.`, `„${n.s}“ je tu dvakrát.`));
    i++;
    const f: Func = { name: n.s, params: [], type: ty!, body: [] };
    scopes.push(new Map());
    if (!is(')')) {
      do {
        const pt = type();
        if (!pt || pt === 'void') fail(lineNow(), t('Every value in the brackets needs its type: int pin', 'Každá hodnota v závorce potřebuje typ: int pin'));
        const pn = name();
        declare(pn, { is: 'var' });
        f.params.push({ name: pn.s, type: pt! });
      } while (eat(','));
    }
    need(')');
    if (is(';')) fail(lineNow(), t(`No semicolon here: ${n.s}() goes on with {`, `Tady středník nepatří: ${n.s}() pokračuje složenou závorkou {`));
    funcs.set(n.s, f);
    inFn = f;
    f.body = body();
    inFn = null;
    scopes.pop();
  }
  if (bad) fail(bad.line, bad.k === 'str' ? t('Texts in quotes come later, with the serial line.', 'Texty v uvozovkách přijdou později, se sériovou linkou.') : t(`The sign “${bad.s}” is not used here.`, `Znak „${bad.s}“ se tu nepoužívá.`));
  for (const c of calls) {
    const own = funcs.get(c.name);
    const std = Object.hasOwn(CPP_FNS, c.name) ? CPP_FNS[c.name] : undefined;
    if (!own && !std) strange(c.name, c.line);
    const args = own ? own.params.length : std!.args;
    if (args !== c.args) fail(c.line, t(`${c.name}() wants ${args} value(s) in its brackets, here are ${c.args}.`, `${c.name}() chce v závorce tolik hodnot: ${args}, tady jich je ${c.args}.`));
    if (c.value && (own ? own.type === 'void' : !std!.gives)) fail(c.line, t(`${c.name}() gives no value back.`, `${c.name}() žádnou hodnotu nevrací.`));
  }
  for (const must of ['setup', 'loop']) if (!funcs.has(must)) fail(lastLine, t(`void ${must}() is missing: every Arduino program has setup() and loop().`, `Chybí void ${must}(): každý program pro Arduino má setup() a loop().`));
  return { lang: 'cpp', top, funcs };
}
