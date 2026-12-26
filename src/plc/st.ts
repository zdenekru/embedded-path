/**
 * Structured Text (ST, IEC 61131-3): a compiler for the part of the language the game teaches, and
 * the machine that runs it, scan by scan. One text holds everything: the player's own FUNCTIONs and
 * FUNCTION_BLOCKs first, then VAR … END_VAR and the program. DI1–DI4, DO1–DO4, AI1 and AO1 are there
 * without declaring them. What the language offers grows level by level: `words` says what is open.
 */

import { t } from '../i18n';

/** A piece of the language that a level can open. */
export type Word =
  | 'assign' | 'not' | 'and' | 'or' | 'xor' | 'if' | 'elsif' | 'var' | 'r_trig' | 'f_trig'
  | 'int' | 'math' | 'cmp' | 'ton' | 'case' | 'ctu' | 'ctud' | 'tof' | 'tp' | 'mod' | 'time'
  | 'real' | 'ai' | 'ao' | 'limit' | 'minmax' | 'abs' | 'conv' | 'array' | 'for' | 'while' | 'function' | 'function_block';

/** In the order they are learnt. */
export const WORDS: Word[] = [
  'assign', 'not', 'and', 'or', 'xor', 'if', 'elsif', 'var', 'r_trig', 'f_trig', 'int', 'math', 'cmp', 'ton', 'case', 'ctu', 'ctud', 'tof', 'tp', 'mod', 'time',
  'real', 'ai', 'ao', 'limit', 'minmax', 'abs', 'conv', 'array', 'for', 'while', 'function_block', 'function',
];

export type Value = number | boolean;
export type Frame = Record<string, unknown>;
type Base = 'BOOL' | 'INT' | 'REAL' | 'TIME';
export type Type = { k: Base } | { k: 'ARRAY'; lo: number; hi: number; of: Base } | { k: 'FB'; fb: FbDef };

interface FbDef {
  name: string;
  ins: Record<string, Type>;
  outs: Record<string, Type>;
  fresh(): Frame;
  run(c: Ctx, inst: Frame): void;
}

/** What one scan works with. */
interface Ctx {
  di: readonly boolean[];
  ai: number;
  dout: boolean[];
  ao: number;
  /** Variables of the network, by their name in small letters. */
  net: Record<string, boolean>;
  now: number;
  steps: number;
  /** The loop at work: the line to blame when it never ends. */
  loop: number;
  /** Lines that ran in this scan, and what each one came to (for the picture); null: nobody is looking. */
  seen: Map<number, string> | null;
}
type Ev = (c: Ctx, f: Frame) => Value;
type Run = (c: Ctx, f: Frame) => void;
interface Ex {
  t: Type;
  ev: Ev;
  /** A whole number written in the text: it fits INT and REAL. */
  lit?: number;
}

export interface StErr {
  /** Counted from 1. */
  line: number;
  msg: string;
}
class CompileError extends Error {
  constructor(readonly line: number, msg: string) {
    super(msg);
  }
}
class Fault extends Error {
  constructor(readonly line: number, msg: string) {
    super(msg);
  }
}

export interface StProgram {
  lang: 'st';
  vars: { name: string; key: string; type: Type }[];
  fresh(): Frame;
  run: Run;
}

const B: Type = { k: 'BOOL' };
const I: Type = { k: 'INT' };
const Q: Type = { k: 'REAL' };
const TM: Type = { k: 'TIME' };
const nameOf = (x: Type): string => (x.k === 'FB' ? x.fb.name : x.k === 'ARRAY' ? `ARRAY OF ${x.of}` : x.k); // i18n-ignore (program text)
const isNum = (x: Type): boolean => x.k === 'INT' || x.k === 'REAL';

/** INT has 16 bits: past 32767 it goes on at −32768, as in the real thing. */
const wrap = (n: number): number => ((((Math.trunc(n) + 32768) % 65536) + 65536) % 65536) - 32768;
/** A loop that takes longer than this in one scan is a loop that never ends. */
const WATCHDOG = 20000;

/* ------------------------------------------------------------------ blocks of the standard */

const timer = (name: string, step: (x: { in: boolean; pt: number; q: boolean; et: number; was: boolean; from: number; busy: boolean }, now: number) => void): FbDef => ({
  name,
  ins: { in: B, pt: TM },
  outs: { q: B, et: TM },
  fresh: () => ({ in: false, pt: 0, q: false, et: 0, was: false, from: 0, busy: false }),
  run: (c, x) => {
    step(x as never, c.now);
    x.was = x.in;
  },
});

const STD: Record<string, FbDef> = {
  ton: timer('TON', (x, now) => {
    if (!x.in) Object.assign(x, { et: 0, q: false });
    else {
      if (!x.was) x.from = now;
      x.et = Math.min(x.pt, now - x.from);
      x.q = x.et >= x.pt;
    }
  }),
  tof: timer('TOF', (x, now) => {
    if (x.in) Object.assign(x, { et: 0, q: true });
    else if (x.q) {
      if (x.was) x.from = now;
      x.et = Math.min(x.pt, now - x.from);
      x.q = x.et < x.pt;
    }
  }),
  tp: timer('TP', (x, now) => {
    if (x.in && !x.was && !x.busy) Object.assign(x, { busy: true, from: now });
    if (x.busy) {
      x.et = Math.min(x.pt, now - x.from);
      x.q = x.et < x.pt;
      if (!x.q) x.busy = false;
    } else if (!x.in) x.et = 0;
  }),
  r_trig: { name: 'R_TRIG', ins: { clk: B }, outs: { q: B }, fresh: () => ({ clk: false, q: false, was: false }), run: (_c, x) => { x.q = Boolean(x.clk) && !x.was; x.was = x.clk; } },
  f_trig: { name: 'F_TRIG', ins: { clk: B }, outs: { q: B }, fresh: () => ({ clk: false, q: false, was: false }), run: (_c, x) => { x.q = !x.clk && Boolean(x.was); x.was = x.clk; } },
  ctu: {
    name: 'CTU', ins: { cu: B, r: B, pv: I }, outs: { q: B, cv: I }, fresh: () => ({ cu: false, r: false, pv: 0, q: false, cv: 0, was: false }),
    run: (_c, x) => {
      if (x.r) x.cv = 0;
      else if (x.cu && !x.was) x.cv = Math.min(32767, (x.cv as number) + 1);
      x.was = x.cu;
      x.q = (x.cv as number) >= (x.pv as number);
    },
  },
  ctud: {
    name: 'CTUD', ins: { cu: B, cd: B, r: B, pv: I }, outs: { qu: B, qd: B, cv: I }, fresh: () => ({ cu: false, cd: false, r: false, pv: 0, qu: false, qd: true, cv: 0, wu: false, wd: false }),
    run: (_c, x) => {
      const up = x.cu && !x.wu;
      const dn = x.cd && !x.wd;
      if (x.r) x.cv = 0;
      else if (up && !dn) x.cv = Math.min(32767, (x.cv as number) + 1);
      else if (dn && !up) x.cv = Math.max(0, (x.cv as number) - 1);
      Object.assign(x, { wu: x.cu, wd: x.cd, qu: (x.cv as number) >= (x.pv as number), qd: (x.cv as number) <= 0 });
    },
  },
};

/* ------------------------------------------------------------------ the text into tokens */

export interface Tok {
  k: 'id' | 'int' | 'real' | 'time' | 'op' | 'bad' | 'note' | 'end';
  s: string;
  line: number;
  at: number;
  v?: number;
}

const UNIT: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000, ms: 1 };

/** Every token, comments too (the editor colours them); nothing is thrown away or refused here. */
export function tokens(text: string): Tok[] {
  const re = /(\(\*[\s\S]*?(?:\*\)|$)|\/\/[^\n]*)|(\b(?:T|TIME)#[0-9a-z_.]*)|(\d+\.\d+(?:E[+-]?\d+)?)|(\d+)|([A-Z_]\w*)|(:=|=>|<=|>=|<>|\.\.|[-+*/=<>()[\];:,.&])|(\S)/gi;
  const out: Tok[] = [];
  let line = 1;
  let from = 0;
  const lineAt = (i: number): number => {
    for (; from < i; from++) if (text[from] === '\n') line++;
    return line;
  };
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const base = { s: m[0], line: lineAt(m.index), at: m.index };
    if (m[1]) out.push({ k: 'note', ...base });
    else if (m[2]) {
      const body = m[2].split('#')[1].toLowerCase().replace(/_/g, '');
      const parts = [...body.matchAll(/(\d+(?:\.\d+)?)(ms|d|h|m|s)/g)];
      const good = parts.length > 0 && parts.map((p) => p[0]).join('') === body;
      out.push({ k: good ? 'time' : 'bad', ...base, v: Math.round(parts.reduce((n, p) => n + Number(p[1]) * UNIT[p[2]], 0)) });
    } else if (m[3]) out.push({ k: 'real', ...base, v: Number(m[3]) });
    else if (m[4]) out.push({ k: 'int', ...base, v: Number(m[4]) });
    else out.push({ k: m[5] ? 'id' : m[6] ? 'op' : 'bad', ...base });
  }
  return out;
}

export const KEYWORDS = new Set([
  'if', 'then', 'elsif', 'else', 'end_if', 'case', 'of', 'end_case', 'for', 'to', 'by', 'do', 'end_for', 'while', 'end_while', 'exit', 'return', 'var', 'var_input', 'var_output', 'end_var',
  'function', 'end_function', 'function_block', 'end_function_block', 'program', 'end_program', 'and', 'or', 'xor', 'not', 'mod', 'true', 'false', 'array',
]);
export const TYPES = new Set(['bool', 'int', 'real', 'time', ...Object.keys(STD)]);
export const FUNCTIONS = new Set(['limit', 'min', 'max', 'abs', 'int_to_real', 'real_to_int']);
const IO = /^(di|do)[1-4]$/;

/* ------------------------------------------------------------------ the compiler */

interface Scope {
  vars: Map<string, { name: string; type: Type; readOnly?: boolean }>;
  init: ((f: Frame) => void)[];
  /** Inside a FUNCTION: it may not keep anything, so no blocks. */
  fn: boolean;
}
interface FnDef {
  name: string;
  ret: Type;
  args: { key: string; name: string; type: Type }[];
  call(c: Ctx, args: Value[]): Value;
}

const EXIT = Symbol('exit');
const RETURN = Symbol('return');

/** A variable that comes (in) or goes (out) over the network. */
export interface NetName {
  v: string;
  dir: 'in' | 'out' | 'set';
}

/** Text into a program, or the first thing wrong with it. `words`: what may be used (all, if left out); `net`: the network's variables, there without declaring them. */
export function compile(text: string, words?: ReadonlySet<Word>, net: readonly NetName[] = []): { prog: StProgram | null; error: StErr | null } {
  try {
    return { prog: new Compiler(text, words, net).program(), error: null };
  } catch (e) {
    if (e instanceof CompileError) return { prog: null, error: { line: e.line, msg: e.message } };
    throw e;
  }
}

class Compiler {
  private readonly toks: Tok[];
  private i = 0;
  private scope: Scope = { vars: new Map(), init: [], fn: false };
  private readonly fbs = new Map<string, FbDef>();
  private readonly fns = new Map<string, FnDef>();
  private loops = 0;

  constructor(text: string, private readonly words: ReadonlySet<Word> | undefined, private readonly net: readonly NetName[]) {
    this.toks = tokens(text).filter((x) => x.k !== 'note');
    const last = text.split('\n').length;
    this.toks.push({ k: 'end', s: '', line: this.toks.length ? this.toks[this.toks.length - 1].line : last, at: text.length });
  }

  /* ---- reading ---- */

  private get tk(): Tok {
    return this.toks[this.i];
  }
  private over(): boolean {
    return this.tk.k === 'end';
  }
  private get prev(): Tok {
    return this.toks[Math.max(0, this.i - 1)];
  }
  private low(n = 0): string {
    const x = this.toks[Math.min(this.toks.length - 1, this.i + n)];
    return x.k === 'id' || x.k === 'op' ? x.s.toLowerCase() : '';
  }
  private is(s: string): boolean {
    return this.low() === s;
  }
  private eat(s: string): boolean {
    if (!this.is(s)) return false;
    this.i++;
    return true;
  }
  private fail(msg: string, line = this.tk.line): never {
    throw new CompileError(line, msg);
  }
  private shown(): string {
    return this.tk.k === 'end' ? t('the end of the program', 'konec programu') : `“${this.tk.s}”`;
  }
  private expect(s: string, why?: string): void {
    if (this.eat(s)) return;
    if (s === ';') this.fail(t(`A ; is missing at the end of this line (before ${this.shown()}).`, `Na konci tohoto řádku chybí ; (před ${this.shown()}).`), this.prev.line);
    this.fail(why ?? t(`${s.toUpperCase()} should come before ${this.shown()}.`, `Před ${this.shown()} má být ${s.toUpperCase()}.`));
  }
  private need(w: Word, name: string, line = this.prev.line): void {
    if (this.words && !this.words.has(w)) this.fail(t(`${name} is not open yet: it comes in a later level.`, `${name} ještě není k dispozici: přijde v některé další úrovni.`), line);
  }

  /* ---- whole text ---- */

  program(): StProgram {
    for (;;) {
      if (this.is('function_block')) this.ownBlock();
      else if (this.is('function')) this.ownFunction();
      else break;
    }
    if (this.eat('program')) this.i++;
    const scope: Scope = { vars: new Map(), init: [], fn: false };
    this.scope = scope;
    while (this.is('var')) this.section('var');
    if (this.is('var_input') || this.is('var_output')) this.fail(t('Only a FUNCTION or a FUNCTION_BLOCK has VAR_INPUT and VAR_OUTPUT. The program itself uses VAR.', 'VAR_INPUT a VAR_OUTPUT má jen FUNCTION nebo FUNCTION_BLOCK. Samotný program používá VAR.'));
    const body = this.block(['end_program']);
    this.eat('end_program');
    if (this.is('function') || this.is('function_block')) this.fail(t('Your own functions and blocks go to the very top, above VAR and the program.', 'Vlastní funkce a bloky patří úplně nahoru, nad VAR a program.'));
    if (this.is('var')) this.fail(t('VAR … END_VAR goes to the top, before the first statement.', 'VAR … END_VAR patří nahoru, před první příkaz.'));
    if (this.tk.k !== 'end') this.stray();
    return {
      lang: 'st',
      vars: [...scope.vars].map(([key, v]) => ({ key, name: v.name, type: v.type })),
      fresh: () => {
        const f: Frame = {};
        scope.init.forEach((g) => g(f));
        return f;
      },
      run: (c, f) => {
        try {
          body(c, f);
        } catch (e) {
          if (e !== RETURN) throw e;
        }
      },
    };
  }

  private stray(): never {
    const w = this.low();
    const opener: Record<string, string> = { end_if: 'IF', else: 'IF', elsif: 'IF', end_case: 'CASE', end_for: 'FOR', end_while: 'WHILE', end_var: 'VAR' };
    if (opener[w]) this.fail(t(`${this.tk.s} has no ${opener[w]} before it.`, `${this.tk.s} nemá před sebou žádné ${opener[w]}.`));
    this.fail(t(`${this.shown()} does not belong here.`, `${this.shown()} sem nepatří.`));
  }

  private ident(what: string): Tok {
    const x = this.tk;
    if (x.k !== 'id') this.fail(t(`${what} should come here, not ${this.shown()}.`, `Tady má být ${what}, ne ${this.shown()}.`));
    this.i++;
    return x;
  }

  /** VAR … END_VAR, with the variables it declares. */
  private section(kind: string, readOnly = false): { key: string; name: string; type: Type }[] {
    const from = this.tk.line;
    this.i++;
    if (kind === 'var') this.need('var', 'VAR');
    const made: { key: string; name: string; type: Type }[] = [];
    while (!this.eat('end_var')) {
      if (this.tk.k === 'end') this.fail(t('This VAR has no END_VAR.', 'Tomuhle VAR chybí END_VAR.'), from);
      const names = [this.newName()];
      while (this.eat(',')) names.push(this.newName());
      this.expect(':', t(`After the name comes a colon and a type, for example ${names[0].s} : BOOL;`, `Za jménem patří dvojtečka a typ, například ${names[0].s} : BOOL;`));
      const type = this.type();
      let init: Value | undefined;
      const at = this.tk.line;
      if (this.eat(':=')) {
        if (type.k === 'FB' || type.k === 'ARRAY') this.fail(t('Only a plain variable takes a starting value.', 'Počáteční hodnotu může mít jen obyčejná proměnná.'), at);
        const e = this.fit(this.expr(), type, at);
        try {
          init = e.ev({ di: [], ai: 0, dout: [], ao: 0, net: {}, now: 0, steps: 0, loop: 0, seen: null }, {});
        } catch {
          init = undefined;
        }
        if (init === undefined) this.fail(t('A starting value is a number, a time, TRUE or FALSE.', 'Počáteční hodnota je číslo, čas, TRUE nebo FALSE.'), at);
      }
      this.expect(';');
      for (const n of names) {
        const key = n.s.toLowerCase();
        this.scope.vars.set(key, { name: n.s, type, readOnly });
        this.scope.init.push((f) => {
          f[key] = type.k === 'FB' ? type.fb.fresh() : type.k === 'ARRAY' ? Array.from({ length: type.hi - type.lo + 1 }, () => (type.of === 'BOOL' ? false : 0)) : init ?? (type.k === 'BOOL' ? false : 0);
        });
        made.push({ key, name: n.s, type });
      }
    }
    return made;
  }

  private newName(): Tok {
    const x = this.ident(t('the name of a variable', 'jméno proměnné'));
    const k = x.s.toLowerCase();
    if (KEYWORDS.has(k) || TYPES.has(k) || FUNCTIONS.has(k)) this.fail(t(`${x.s} is a word of the language: choose another name.`, `${x.s} je slovo jazyka: zvol jiné jméno.`), x.line);
    if (IO.test(k) || k === 'ai1' || k === 'ao1') this.fail(t(`${x.s} is a terminal of the PLC: it is there without declaring it.`, `${x.s} je svorka PLC: je k dispozici i bez deklarace.`), x.line);
    if (this.net.some((n) => n.v.toLowerCase() === k)) this.fail(t(`${x.s} is a variable of the network: it is there without declaring it.`, `${x.s} je síťová proměnná: je k dispozici i bez deklarace.`), x.line);
    if (this.scope.vars.has(k) || this.fbs.has(k) || this.fns.has(k)) this.fail(t(`The name ${x.s} is taken already.`, `Jméno ${x.s} už je obsazené.`), x.line);
    return x;
  }

  private type(): Type {
    const x = this.ident(t('a type (BOOL, INT…)', 'typ (BOOL, INT…)'));
    const k = x.s.toLowerCase();
    if (k === 'bool') return B;
    if (k === 'int') return this.need('int', 'INT'), I;
    if (k === 'real') return this.need('real', 'REAL'), Q;
    if (k === 'time') return this.need('time', 'TIME'), TM;
    if (k === 'array') {
      this.need('array', 'ARRAY');
      this.expect('[');
      const lo = this.whole();
      this.expect('..', t('An array has a first and a last index, for example ARRAY[1..10] OF INT.', 'Pole má první a poslední index, například ARRAY[1..10] OF INT.'));
      const hi = this.whole();
      this.expect(']');
      this.expect('of');
      const of = this.type();
      if (of.k === 'FB' || of.k === 'ARRAY') this.fail(t('Here an array holds BOOL, INT, REAL or TIME.', 'Pole tu obsahuje BOOL, INT, REAL nebo TIME.'), x.line);
      if (hi < lo || hi - lo >= 1000) this.fail(t('The last index must be higher than the first, and an array has at most 1000 places.', 'Poslední index musí být vyšší než první a pole má nejvýš 1000 míst.'), x.line);
      return { k: 'ARRAY', lo, hi, of: of.k };
    }
    if (STD[k]) {
      this.need(k as Word, STD[k].name);
      return this.block1(STD[k], x);
    }
    const own = this.fbs.get(k);
    if (own) return this.block1(own, x);
    return this.fail(t(`There is no type ${x.s}.`, `Typ ${x.s} neexistuje.`), x.line);
  }
  private block1(fb: FbDef, x: Tok): Type {
    if (this.scope.fn) this.fail(t(`A FUNCTION remembers nothing, so it cannot hold a ${fb.name}. Use a FUNCTION_BLOCK.`, `FUNCTION si nic nepamatuje, takže v ní nemůže být ${fb.name}. Použij FUNCTION_BLOCK.`), x.line);
    return { k: 'FB', fb };
  }
  private whole(): number {
    const neg = this.eat('-');
    if (this.tk.k !== 'int') this.fail(t(`A whole number should come here, not ${this.shown()}.`, `Tady má být celé číslo, ne ${this.shown()}.`));
    const v = this.tk.v!;
    this.i++;
    return neg ? -v : v;
  }

  /* ---- the player's own ---- */

  private ownFunction(): void {
    const from = this.tk.line;
    this.i++;
    this.need('function', 'FUNCTION');
    const name = this.newName();
    const key = name.s.toLowerCase();
    this.expect(':', t('A FUNCTION says what it gives back: FUNCTION Name : REAL', 'FUNCTION říká, co vrací: FUNCTION Jmeno : REAL'));
    const ret = this.type();
    if (ret.k === 'FB' || ret.k === 'ARRAY') this.fail(t('A FUNCTION gives back one plain value.', 'FUNCTION vrací jednu obyčejnou hodnotu.'), name.line);
    this.eat(';');
    const outer = this.scope;
    const scope: Scope = { vars: new Map(), init: [], fn: true };
    this.scope = scope;
    const args: FnDef['args'] = [];
    for (;;) {
      if (this.is('var_input')) args.push(...this.section('var_input', true));
      else if (this.is('var')) this.section('var');
      else break;
    }
    if (this.is('var_output')) this.fail(t('A FUNCTION has no VAR_OUTPUT: its result goes into its own name.', 'FUNCTION nemá VAR_OUTPUT: výsledek patří do jejího vlastního jména.'));
    scope.vars.set(key, { name: name.s, type: ret });
    scope.init.push((f) => (f[key] = ret.k === 'BOOL' ? false : 0));
    const body = this.block(['end_function']);
    if (!this.eat('end_function')) this.fail(t('This FUNCTION has no END_FUNCTION.', 'Téhle FUNCTION chybí END_FUNCTION.'), from);
    this.eat(';');
    this.scope = outer;
    this.fns.set(key, {
      name: name.s, ret, args,
      call: (c, given) => {
        const f: Frame = {};
        scope.init.forEach((g) => g(f));
        args.forEach((a, i) => (f[a.key] = given[i]));
        try {
          body(c, f);
        } catch (e) {
          if (e !== RETURN) throw e;
        }
        return f[key] as Value;
      },
    });
  }

  private ownBlock(): void {
    const from = this.tk.line;
    this.i++;
    this.need('function_block', 'FUNCTION_BLOCK');
    const name = this.newName();
    this.eat(';');
    const outer = this.scope;
    const scope: Scope = { vars: new Map(), init: [], fn: false };
    this.scope = scope;
    const ins: Record<string, Type> = {};
    const outs: Record<string, Type> = {};
    for (;;) {
      if (this.is('var_input')) for (const x of this.section('var_input', true)) ins[x.key] = x.type;
      else if (this.is('var_output')) for (const x of this.section('var_output')) outs[x.key] = x.type;
      else if (this.is('var')) this.section('var');
      else break;
    }
    const body = this.block(['end_function_block']);
    if (!this.eat('end_function_block')) this.fail(t('This FUNCTION_BLOCK has no END_FUNCTION_BLOCK.', 'Tomuhle FUNCTION_BLOCK chybí END_FUNCTION_BLOCK.'), from);
    this.eat(';');
    this.scope = outer;
    this.fbs.set(name.s.toLowerCase(), {
      name: name.s, ins, outs,
      fresh: () => {
        const f: Frame = {};
        scope.init.forEach((g) => g(f));
        return f;
      },
      run: (c, inst) => {
        try {
          body(c, inst);
        } catch (e) {
          if (e !== RETURN) throw e;
        }
      },
    });
  }

  /* ---- statements ---- */

  /** Statements up to one of these words (which stays unread) or the end. */
  private block(until: string[]): Run {
    const list: Run[] = [];
    while (this.tk.k !== 'end' && !until.includes(this.low())) {
      if (this.eat(';')) continue;
      const w = this.low();
      if (['end_if', 'else', 'elsif', 'end_case', 'end_for', 'end_while', 'end_var', 'end_function', 'end_function_block', 'end_program', 'var', 'function', 'function_block'].includes(w)) break;
      list.push(this.statement());
    }
    return (c, f) => {
      for (const x of list) x(c, f);
    };
  }

  private tick(line: number, run: (c: Ctx, f: Frame) => string | void): Run {
    return (c, f) => {
      if (++c.steps > WATCHDOG) throw new Fault(c.loop || line, t('This loop never ended: the watchdog stopped the PLC.', 'Tahle smyčka nikdy neskončila: watchdog PLC zastavil.'));
      if (c.seen) c.seen.set(line, '');
      const s = run(c, f);
      if (c.seen && typeof s === 'string') c.seen.set(line, s);
    };
  }

  private statement(): Run {
    const x = this.tk;
    const line = x.line;
    switch (this.low()) {
      case 'if': return this.ifs();
      case 'case': return this.cases();
      case 'for': return this.fors();
      case 'while': {
        this.i++;
        this.need('while', 'WHILE');
        const cond = this.cond('WHILE');
        this.expect('do');
        const body = this.loop('end_while', line, 'WHILE');
        return (c, f) => {
          const head = this.tick(line, () => void (c.loop = line));
          try {
            for (head(c, f); cond(c, f); head(c, f)) body(c, f);
          } catch (e) {
            if (e !== EXIT) throw e;
          }
        };
      }
      case 'exit':
        this.i++;
        if (!this.loops) this.fail(t('EXIT leaves a loop, and there is none here.', 'EXIT opouští smyčku a tady žádná není.'), line);
        this.expect(';');
        return this.tick(line, () => { throw EXIT; });
      case 'return':
        this.i++;
        this.expect(';');
        return this.tick(line, () => { throw RETURN; });
    }
    if (x.k !== 'id' || KEYWORDS.has(this.low())) this.stray();
    // A block is called by its name.
    if (this.low(1) === '(') return this.call();
    const { type, set, name } = this.target();
    if (this.is('=')) this.fail(t('To write a value use := (a plain = only asks whether two things are equal).', 'Hodnota se zapisuje pomocí := (samotné = se jen ptá, jestli se dvě věci rovnají).'));
    this.expect(':=', type.k === 'FB' ? t(`${name} is a block: call it with brackets, ${name}(…);`, `${name} je blok: volá se závorkami, ${name}(…);`) : t(`After ${name} there should be :=, not ${this.shown()}.`, `Za ${name} má být :=, ne ${this.shown()}.`));
    this.need('assign', ':=');
    const e = this.fit(this.expr(), type, line);
    this.expect(';');
    return this.tick(line, (c, f) => {
      const v = e.ev(c, f);
      set(c, f, v);
      return c.seen ? show(v, type) : undefined;
    });
  }

  private cond(of: string): Ev {
    const line = this.tk.line;
    const e = this.expr();
    if (e.t.k !== 'BOOL') this.fail(t(`${of} needs something that is TRUE or FALSE; this is ${nameOf(e.t)}.`, `${of} potřebuje něco, co je TRUE nebo FALSE; tohle je ${nameOf(e.t)}.`), line);
    return e.ev;
  }

  private ifs(): Run {
    const from = this.tk.line;
    const arms: { line: number; cond: Ev; body: Run }[] = [];
    let other: Run | null = null;
    let otherLine = 0;
    this.i++;
    this.need('if', 'IF');
    for (;;) {
      const line = this.prev.line;
      const cond = this.cond('IF');
      if (this.is(':=')) this.fail(t('A condition asks with =, it does not write with :=.', 'Podmínka se ptá pomocí =, nezapisuje pomocí :=.'));
      this.expect('then', t(`THEN is missing after the condition.`, 'Za podmínkou chybí THEN.'));
      arms.push({ line, cond, body: this.block([]) });
      if (this.is('elsif')) {
        this.i++;
        this.need('elsif', 'ELSIF');
        continue;
      }
      if (this.is('else')) {
        otherLine = this.tk.line;
        this.i++;
        this.need('elsif', 'ELSE');
        if (this.is('if') && this.tk.line === otherLine) this.fail(t('ELSE IF is written as one word here: ELSIF.', 'ELSE IF se tu píše jedním slovem: ELSIF.'), otherLine);
        other = this.block([]);
      }
      break;
    }
    if (!this.eat('end_if')) {
      if (this.tk.k !== 'end' && !['end_case', 'end_for', 'end_while'].includes(this.low())) this.stray();
      this.fail(t('This IF has no END_IF.', 'Tomuhle IF chybí END_IF.'), from);
    }
    this.expect(';');
    return (c, f) => {
      for (const a of arms) {
        const yes = a.cond(c, f);
        this.note(c, a.line, yes);
        if (yes) return a.body(c, f);
      }
      if (other) {
        c.seen?.set(otherLine, '');
        other(c, f);
      }
    };
  }
  private note(c: Ctx, line: number, v: Value): void {
    if (++c.steps > WATCHDOG) throw new Fault(c.loop || line, t('This loop never ended: the watchdog stopped the PLC.', 'Tahle smyčka nikdy neskončila: watchdog PLC zastavil.'));
    c.seen?.set(line, v ? 'TRUE' : 'FALSE');
  }

  private cases(): Run {
    const from = this.tk.line;
    this.i++;
    this.need('case', 'CASE');
    const e = this.expr();
    if (e.t.k !== 'INT') this.fail(t(`CASE chooses by a whole number (INT); this is ${nameOf(e.t)}.`, `CASE vybírá podle celého čísla (INT); tohle je ${nameOf(e.t)}.`), from);
    this.expect('of');
    const arms: { line: number; has: (n: number) => boolean; body: Run }[] = [];
    const used = new Set<number>();
    let other: Run | null = null;
    while (!this.eat('end_case')) {
      if (this.tk.k === 'end') this.fail(t('This CASE has no END_CASE.', 'Tomuhle CASE chybí END_CASE.'), from);
      if (this.eat('else')) {
        this.eat(':');
        other = this.block([]);
        if (!this.eat('end_case')) this.fail(t('After ELSE the CASE ends: END_CASE is missing.', 'Po ELSE už CASE končí: chybí END_CASE.'));
        break;
      }
      const line = this.tk.line;
      const ranges: [number, number][] = [];
      do {
        const a = this.whole();
        const b = this.eat('..') ? this.whole() : a;
        for (let n = a; n <= Math.min(b, a + 999); n++) {
          if (used.has(n)) this.fail(t(`The value ${n} is in this CASE twice.`, `Hodnota ${n} je v tomhle CASE dvakrát.`), line);
          used.add(n);
        }
        ranges.push([a, b]);
      } while (this.eat(','));
      this.expect(':', t('After the value comes a colon, for example 1: …', 'Za hodnotou patří dvojtečka, například 1: …'));
      // The statements of this value end where the next value begins.
      const list: Run[] = [];
      while (!this.over() && this.tk.k !== 'int' && !this.is('-') && !this.is('else') && !this.is('end_case')) {
        if (this.eat(';')) continue;
        list.push(this.statement());
      }
      arms.push({ line, has: (n) => ranges.some(([a, b]) => n >= a && n <= b), body: (c, f) => list.forEach((x) => x(c, f)) });
    }
    this.expect(';');
    return (c, f) => {
      const n = e.ev(c, f) as number;
      c.steps++;
      c.seen?.set(from, String(n));
      const a = arms.find((x) => x.has(n));
      if (a) {
        c.seen?.set(a.line, '');
        a.body(c, f);
      } else other?.(c, f);
    };
  }

  private loop(end: string, from: number, name: string): Run {
    this.loops++;
    const body = this.block([]);
    this.loops--;
    if (!this.eat(end)) {
      if (this.tk.k !== 'end') this.stray();
      this.fail(t(`This ${name} has no ${end.toUpperCase()}.`, `Tomuhle ${name} chybí ${end.toUpperCase()}.`), from);
    }
    this.expect(';');
    return body;
  }

  private fors(): Run {
    const line = this.tk.line;
    this.i++;
    this.need('for', 'FOR');
    const v = this.target();
    if (v.type.k !== 'INT') this.fail(t(`FOR counts with an INT variable; ${v.name} is ${nameOf(v.type)}.`, `FOR počítá v proměnné INT; ${v.name} je ${nameOf(v.type)}.`), line);
    this.expect(':=');
    const a = this.fit(this.expr(), I, line);
    this.expect('to');
    const b = this.fit(this.expr(), I, line);
    const by = this.eat('by') ? this.fit(this.expr(), I, line) : null;
    this.expect('do');
    const body = this.loop('end_for', line, 'FOR');
    return (c, f) => {
      const end = b.ev(c, f) as number;
      const step = by ? (by.ev(c, f) as number) : 1;
      if (!step) throw new Fault(line, t('BY 0: this loop would never move on.', 'BY 0: tahle smyčka by se nikdy nepohnula.'));
      try {
        for (let n = a.ev(c, f) as number; step > 0 ? n <= end : n >= end; n = (v.get(c, f) as number) + step) {
          v.set(c, f, n);
          c.loop = line;
          if (++c.steps > WATCHDOG) throw new Fault(c.loop || line, t('This loop never ended: the watchdog stopped the PLC.', 'Tahle smyčka nikdy neskončila: watchdog PLC zastavil.'));
          c.seen?.set(line, `${v.name} = ${n}`);
          body(c, f);
        }
      } catch (e) {
        if (e !== EXIT) throw e;
      }
    };
  }

  /** T1(IN := DI1, PT := T#3s); */
  private call(): Run {
    const x = this.tk;
    this.i += 2;
    const v = this.scope.vars.get(x.s.toLowerCase());
    if (!v) {
      if (this.fns.has(x.s.toLowerCase()) || FUNCTIONS.has(x.s.toLowerCase())) this.fail(t(`${x.s} gives back a value: write it into something, … := ${x.s}(…);`, `${x.s} vrací hodnotu: někam ji zapiš, … := ${x.s}(…);`), x.line);
      if (STD[x.s.toLowerCase()] || this.fbs.has(x.s.toLowerCase())) this.fail(t(`${x.s} is a type of block. Declare one under VAR (myBlock : ${x.s};) and call it by its name.`, `${x.s} je typ bloku. Založ si ho ve VAR (mujBlok : ${x.s};) a volej ho jeho jménem.`), x.line);
      this.unknown(x);
    }
    if (v.type.k !== 'FB') this.fail(t(`${x.s} is ${nameOf(v.type)}, not a block: it cannot be called.`, `${x.s} je ${nameOf(v.type)}, ne blok: nejde zavolat.`), x.line);
    const { fb } = v.type;
    const key = x.s.toLowerCase();
    const ins: { k: string; ev: Ev }[] = [];
    const outs: { k: string; set: (c: Ctx, f: Frame, v: Value) => void }[] = [];
    while (!this.eat(')')) {
      const p = this.ident(t(`the name of an input (${list(fb.ins)})`, `jméno vstupu (${list(fb.ins)})`));
      const k = p.s.toLowerCase();
      if (this.eat('=>')) {
        if (!fb.outs[k]) this.fail(t(`${fb.name} has no output ${p.s}. It has ${list(fb.outs)}.`, `${fb.name} nemá výstup ${p.s}. Má ${list(fb.outs)}.`), p.line);
        const to = this.target();
        if (to.type.k !== fb.outs[k].k) this.fail(t(`${p.s} is ${nameOf(fb.outs[k])}, ${to.name} is ${nameOf(to.type)}.`, `${p.s} je ${nameOf(fb.outs[k])}, ${to.name} je ${nameOf(to.type)}.`), p.line);
        outs.push({ k, set: to.set });
      } else {
        if (!fb.ins[k]) this.fail(t(`${fb.name} has no input ${p.s}. It has ${list(fb.ins)}.`, `${fb.name} nemá vstup ${p.s}. Má ${list(fb.ins)}.`), p.line);
        this.expect(':=', t(`The inputs of a block are given by name: ${p.s} := …`, `Vstupy bloku se zadávají jménem: ${p.s} := …`));
        ins.push({ k, ev: this.fit(this.expr(), fb.ins[k], p.line).ev });
      }
      if (!this.is(')')) this.expect(',', t(`Between two inputs comes a comma, and a ) at the end; not ${this.shown()}.`, `Mezi vstupy patří čárka a na konec ); ne ${this.shown()}.`));
    }
    this.expect(';');
    return this.tick(x.line, (c, f) => {
      const inst = f[key] as Frame;
      for (const p of ins) inst[p.k] = p.ev(c, f);
      fb.run(c, inst);
      for (const p of outs) p.set(c, f, inst[p.k] as Value);
      return c.seen ? showBlock(fb, inst) : undefined;
    });
  }

  /** Something that can be written to. */
  private target(): { name: string; type: Type; get: Ev; set: (c: Ctx, f: Frame, v: Value) => void } {
    const x = this.ident(t('the name of a variable', 'jméno proměnné'));
    const k = x.s.toLowerCase();
    if (/^di[1-4]$/.test(k) || k === 'ai1') this.fail(t(`${x.s} is an input: the program can only read it.`, `${x.s} je vstup: program ho může jen číst.`), x.line);
    if (/^do[1-4]$/.test(k)) {
      const n = Number(k[2]) - 1;
      return { name: x.s, type: B, get: (c) => c.dout[n], set: (c, _f, v) => void (c.dout[n] = Boolean(v)) };
    }
    if (k === 'ao1') {
      this.need('ao', 'AO1', x.line);
      return { name: x.s, type: Q, get: (c) => c.ao, set: (c, _f, v) => void (c.ao = Number(v)) };
    }
    const nv = this.scope.vars.has(k) ? undefined : this.net.find((n) => n.v.toLowerCase() === k);
    if (nv?.dir === 'in') this.fail(t(`${x.s} comes from the network: the program can only read it.`, `${x.s} přichází ze sítě: program ji může jen číst.`), x.line);
    if (nv) return { name: x.s, type: B, get: (c) => c.net[k] ?? false, set: (c, _f, v) => void (c.net[k] = Boolean(v)) };
    const v = this.scope.vars.get(k);
    if (!v) this.unknown(x);
    if (v.readOnly) this.fail(t(`${x.s} is an input of this block: it can only be read here.`, `${x.s} je vstup tohoto bloku: tady se dá jen číst.`), x.line);
    if (v.type.k === 'ARRAY') {
      const { at, of } = this.index(x, v.type);
      return { name: x.s, type: { k: of }, get: (c, f) => (f[k] as Value[])[at(c, f)], set: (c, f, y) => void ((f[k] as Value[])[at(c, f)] = y) };
    }
    if (v.type.k === 'FB' && this.is('.')) {
      this.i++;
      const m = this.ident(t('an input of the block', 'vstup bloku'));
      const type = v.type.fb.ins[m.s.toLowerCase()];
      if (!type) this.fail(t(`${x.s}.${m.s} cannot be written: the inputs of ${v.type.fb.name} are ${list(v.type.fb.ins)}.`, `Do ${x.s}.${m.s} nejde zapsat: vstupy ${v.type.fb.name} jsou ${list(v.type.fb.ins)}.`), m.line);
      const mk = m.s.toLowerCase();
      return { name: `${x.s}.${m.s}`, type, get: (_c, f) => (f[k] as Frame)[mk] as Value, set: (_c, f, y) => void ((f[k] as Frame)[mk] = y) };
    }
    return { name: x.s, type: v.type, get: (_c, f) => f[k] as Value, set: (_c, f, y) => void (f[k] = y) };
  }

  private index(x: Tok, a: { lo: number; hi: number; of: Base }): { at: (c: Ctx, f: Frame) => number; of: Base } {
    this.expect('[', t(`${x.s} is an array: say which place, ${x.s}[1].`, `${x.s} je pole: řekni, které místo, ${x.s}[1].`));
    const e = this.fit(this.expr(), I, x.line);
    this.expect(']');
    return {
      of: a.of,
      at: (c, f) => {
        const n = e.ev(c, f) as number;
        if (n < a.lo || n > a.hi) throw new Fault(x.line, t(`${x.s}[${n}] does not exist: the array goes from ${a.lo} to ${a.hi}. The PLC stopped.`, `${x.s}[${n}] neexistuje: pole jde od ${a.lo} do ${a.hi}. PLC se zastavilo.`));
        return n - a.lo;
      },
    };
  }

  private unknown(x: Tok): never {
    const k = x.s.toLowerCase();
    if (/^d[io]\d+$/.test(k) || /^a[io]\d+$/.test(k)) this.fail(t(`The Patron S107 has no ${x.s}: DI1–DI4, DO1–DO4, AI1 and AO1.`, `Patron S107 nemá ${x.s}: má DI1–DI4, DO1–DO4, AI1 a AO1.`), x.line); // i18n-ignore (part name inside)
    const near = [...[...this.scope.vars.values()].map((v) => v.name), ...this.net.map((n) => n.v), 'DI1', 'DI2', 'DI3', 'DI4', 'DO1', 'DO2', 'DO3', 'DO4', 'AI1', 'AO1'].find((v) => dist(v.toLowerCase(), k) === 1);
    const hint = near ? t(` Did you mean ${near}?`, ` Nemá tam být ${near}?`) : this.words && !this.words.has('var') ? '' : t(` Declare it under VAR.`, ' Založ ho ve VAR.');
    this.fail(t(`Nothing here is called ${x.s}.`, `Nic se tu nejmenuje ${x.s}.`) + hint, x.line);
  }

  /* ---- expressions, from the weakest binding to the strongest ---- */

  private expr(): Ex {
    return this.logic('or', () => this.logic('xor', () => this.logic('and', () => this.equal())));
  }

  private logic(op: 'or' | 'xor' | 'and', next: () => Ex): Ex {
    let a = next();
    while (this.is(op) || (op === 'and' && this.is('&'))) {
      const line = this.tk.line;
      this.i++;
      this.need(op, op.toUpperCase());
      const b = next();
      for (const x of [a, b]) if (x.t.k !== 'BOOL') this.fail(t(`${op.toUpperCase()} joins things that are TRUE or FALSE; one of these is ${nameOf(x.t)}.`, `${op.toUpperCase()} spojuje věci, které jsou TRUE nebo FALSE; jedna z nich je ${nameOf(x.t)}.`), line);
      const [p, q] = [a.ev, b.ev];
      // No shortcuts: both sides are worked out, as in most PLCs.
      a = { t: B, ev: op === 'or' ? (c, f) => { const y = q(c, f); return Boolean(p(c, f)) || Boolean(y); } : op === 'and' ? (c, f) => { const y = q(c, f); return Boolean(p(c, f)) && Boolean(y); } : (c, f) => Boolean(p(c, f)) !== Boolean(q(c, f)) };
    }
    return a;
  }

  private equal(): Ex {
    let a = this.compare();
    while (this.is('=') || this.is('<>')) a = this.cmp(a, () => this.compare());
    return a;
  }
  private compare(): Ex {
    let a = this.sum();
    while (['<', '>', '<=', '>='].includes(this.low())) a = this.cmp(a, () => this.sum());
    return a;
  }
  private cmp(a: Ex, next: () => Ex): Ex {
    const op = this.low();
    const line = this.tk.line;
    this.i++;
    this.need('cmp', op);
    const b = next();
    const same = (isNum(a.t) && isNum(b.t)) || (a.t.k === b.t.k && (a.t.k === 'TIME' || (a.t.k === 'BOOL' && (op === '=' || op === '<>'))));
    if (!same) this.fail(t(`${nameOf(a.t)} and ${nameOf(b.t)} cannot be compared with ${op}.`, `${nameOf(a.t)} a ${nameOf(b.t)} nejde porovnat pomocí ${op}.`) + (a.t.k === 'TIME' || b.t.k === 'TIME' ? t(' A time is written like T#3s.', ' Čas se píše jako T#3s.') : ''), line);
    const [p, q] = [a.ev, b.ev];
    const f: Record<string, (x: Value, y: Value) => boolean> = { '=': (x, y) => x === y, '<>': (x, y) => x !== y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y };
    const g = f[op];
    return { t: B, ev: (c, fr) => g(p(c, fr), q(c, fr)) };
  }

  private sum(): Ex {
    let a = this.product();
    while (this.is('+') || this.is('-')) a = this.arith(a, () => this.product());
    return a;
  }
  private product(): Ex {
    let a = this.unary();
    while (this.is('*') || this.is('/') || this.is('mod')) a = this.arith(a, () => this.unary());
    return a;
  }
  private arith(a: Ex, next: () => Ex): Ex {
    const op = this.low();
    const line = this.tk.line;
    this.i++;
    if (op === 'mod') this.need('mod', 'MOD');
    else this.need('math', op);
    const b = next();
    const [p, q] = [a.ev, b.ev];
    const num = (f: Ev): ((c: Ctx, fr: Frame) => number) => f as (c: Ctx, fr: Frame) => number;
    const [x, y] = [num(p), num(q)];
    const zero = (): never => {
      throw new Fault(line, t('Division by zero: the PLC stopped.', 'Dělení nulou: PLC se zastavilo.'));
    };
    const tt = a.t.k === 'TIME';
    if (tt && ((b.t.k === 'TIME' && (op === '+' || op === '-')) || (isNum(b.t) && (op === '*' || op === '/')))) {
      return { t: TM, ev: op === '+' ? (c, f) => x(c, f) + y(c, f) : op === '-' ? (c, f) => Math.max(0, x(c, f) - y(c, f)) : op === '*' ? (c, f) => Math.max(0, Math.round(x(c, f) * y(c, f))) : (c, f) => Math.max(0, Math.round(x(c, f) / (y(c, f) || zero()))) };
    }
    if (!isNum(a.t) || !isNum(b.t)) this.fail(t(`${nameOf(a.t)} ${op.toUpperCase()} ${nameOf(b.t)} makes no sense: this works with numbers.`, `${nameOf(a.t)} ${op.toUpperCase()} ${nameOf(b.t)} nedává smysl: tohle počítá s čísly.`), line);
    const real = a.t.k === 'REAL' || b.t.k === 'REAL';
    if (op === 'mod') {
      if (real) this.fail(t('MOD is the remainder of whole numbers: both sides must be INT.', 'MOD je zbytek po dělení celých čísel: obě strany musí být INT.'), line);
      return { t: I, ev: (c, f) => { const m = y(c, f) || zero(); return x(c, f) % m; } };
    }
    if (real) return { t: Q, ev: op === '+' ? (c, f) => x(c, f) + y(c, f) : op === '-' ? (c, f) => x(c, f) - y(c, f) : op === '*' ? (c, f) => x(c, f) * y(c, f) : (c, f) => x(c, f) / (y(c, f) || zero()) };
    return { t: I, ev: op === '+' ? (c, f) => wrap(x(c, f) + y(c, f)) : op === '-' ? (c, f) => wrap(x(c, f) - y(c, f)) : op === '*' ? (c, f) => wrap(x(c, f) * y(c, f)) : (c, f) => wrap(x(c, f) / (y(c, f) || zero())) };
  }

  private unary(): Ex {
    const line = this.tk.line;
    if (this.eat('not')) {
      this.need('not', 'NOT');
      const e = this.unary();
      if (e.t.k !== 'BOOL') this.fail(t(`NOT turns TRUE and FALSE round; this is ${nameOf(e.t)}.`, `NOT obrací TRUE a FALSE; tohle je ${nameOf(e.t)}.`), line);
      return { t: B, ev: (c, f) => !e.ev(c, f) };
    }
    if (this.eat('-')) {
      const e = this.unary();
      if (!isNum(e.t)) this.fail(t(`A minus goes in front of a number, not of ${nameOf(e.t)}.`, `Minus patří před číslo, ne před ${nameOf(e.t)}.`), line);
      return { t: e.t, ev: (c, f) => -(e.ev(c, f) as number), ...(e.lit !== undefined && { lit: -e.lit }) };
    }
    return this.atom();
  }

  private atom(): Ex {
    const x = this.tk;
    const k = this.low();
    if (this.eat('(')) {
      const e = this.expr();
      this.expect(')', t(`A ) is missing before ${this.shown()}.`, `Před ${this.shown()} chybí ).`));
      return e;
    }
    this.i++;
    if (x.k === 'int') {
      if (x.v! > 32767) this.fail(t(`${x.s} is too big for an INT (at most 32767).`, `${x.s} je na INT moc velké (nejvýš 32767).`), x.line);
      return { t: I, ev: () => x.v!, lit: x.v };
    }
    if (x.k === 'real') return this.need('real', t('A decimal number', 'Desetinné číslo'), x.line), { t: Q, ev: () => x.v! };
    if (x.k === 'time') return { t: TM, ev: () => x.v! };
    if (x.k === 'bad' && /^(t|time)#/i.test(x.s)) this.fail(t(`${x.s} is not a time. Write for example T#3s, T#500ms or T#1m30s.`, `${x.s} není čas. Napiš třeba T#3s, T#500ms nebo T#1m30s.`), x.line);
    if (x.k !== 'id') {
      this.i--;
      this.fail(t(`Here a value is missing: ${this.shown()} came instead.`, `Tady chybí hodnota: místo ní přišlo ${this.shown()}.`), x.k === 'end' ? this.prev.line : x.line);
    }
    if (k === 'true' || k === 'false') return { t: B, ev: () => k === 'true' };
    if (KEYWORDS.has(k)) {
      this.i--;
      this.fail(t(`Here a value is missing: ${this.shown()} came instead.`, `Tady chybí hodnota: místo ní přišlo ${this.shown()}.`), x.line);
    }
    if (this.is('(')) return this.fnCall(x);
    if (IO.test(k)) {
      const n = Number(k[2]) - 1;
      return { t: B, ev: k[1] === 'i' ? (c) => Boolean(c.di[n]) : (c) => c.dout[n] };
    }
    if (k === 'ai1') return this.need('ai', 'AI1', x.line), { t: Q, ev: (c) => c.ai };
    if (k === 'ao1') return this.need('ao', 'AO1', x.line), { t: Q, ev: (c) => c.ao };
    if (!this.scope.vars.has(k) && this.net.some((n) => n.v.toLowerCase() === k)) return { t: B, ev: (c) => c.net[k] ?? false };
    const v = this.scope.vars.get(k);
    if (!v) this.unknown(x);
    if (v.type.k === 'ARRAY') {
      const { at, of } = this.index(x, v.type);
      return { t: { k: of }, ev: (c, f) => (f[k] as Value[])[at(c, f)] };
    }
    if (v.type.k === 'FB') {
      const { fb } = v.type;
      this.expect('.', t(`${x.s} is a block: say which output, for example ${x.s}.${Object.keys(fb.outs)[0]?.toUpperCase() ?? 'Q'}.`, `${x.s} je blok: řekni, který výstup, například ${x.s}.${Object.keys(fb.outs)[0]?.toUpperCase() ?? 'Q'}.`));
      const m = this.ident(t('an output of the block', 'výstup bloku'));
      const mk = m.s.toLowerCase();
      const type = fb.outs[mk] ?? fb.ins[mk];
      if (!type) this.fail(t(`${fb.name} has no ${m.s}. Its outputs are ${list(fb.outs)}.`, `${fb.name} nemá ${m.s}. Jeho výstupy jsou ${list(fb.outs)}.`), m.line);
      return { t: type, ev: (_c, f) => (f[k] as Frame)[mk] as Value };
    }
    return { t: v.type, ev: (_c, f) => f[k] as Value };
  }

  private fnCall(x: Tok): Ex {
    const k = x.s.toLowerCase();
    this.i++;
    const given: { name?: string; e: Ex; line: number }[] = [];
    while (!this.eat(')')) {
      const line = this.tk.line;
      const name = this.tk.k === 'id' && this.low(1) === ':=' ? this.tk.s.toLowerCase() : undefined;
      if (name) this.i += 2;
      given.push({ name, e: this.expr(), line });
      if (!this.is(')')) this.expect(',', t(`Between two values comes a comma, and a ) at the end; not ${this.shown()}.`, `Mezi hodnotami patří čárka a na konec ); ne ${this.shown()}.`));
    }
    const count = (n: number, how: string): void => {
      if (given.length !== n) this.fail(t(`${x.s} takes ${n} value(s): ${how}.`, `${x.s} bere tolik hodnot: ${n}, tedy ${how}.`), x.line);
    };
    const pick = (names: string[]): Ex[] => (given.some((g) => g.name)
      ? names.map((n) => given.find((g) => g.name === n)?.e ?? this.fail(t(`${x.s} is missing ${n.toUpperCase()}.`, `V ${x.s} chybí ${n.toUpperCase()}.`), x.line))
      : given.map((g) => g.e));
    const numeric = (es: Ex[]): Type => {
      if (es.every((e) => e.t.k === 'TIME')) return TM;
      const bad = es.find((e) => !isNum(e.t));
      if (bad) this.fail(t(`${x.s} works with numbers; one of these is ${nameOf(bad.t)}.`, `${x.s} počítá s čísly; jedno z nich je ${nameOf(bad.t)}.`), x.line);
      return es.some((e) => e.t.k === 'REAL') ? Q : I;
    };
    const f1 = (e: Ex) => e.ev as (c: Ctx, f: Frame) => number;
    if (k === 'limit') {
      this.need('limit', 'LIMIT', x.line);
      count(3, 'LIMIT(MN, IN, MX)'); // i18n-ignore (program text)
      const es = pick(['mn', 'in', 'mx']);
      const [lo, v, hi] = es.map(f1);
      return { t: numeric(es), ev: (c, f) => Math.min(hi(c, f), Math.max(lo(c, f), v(c, f))) };
    }
    if (k === 'min' || k === 'max') {
      this.need('minmax', k.toUpperCase(), x.line);
      count(2, `${k.toUpperCase()}(a, b)`);
      const es = given.map((g) => g.e);
      const [a, b] = es.map(f1);
      return { t: numeric(es), ev: k === 'min' ? (c, f) => Math.min(a(c, f), b(c, f)) : (c, f) => Math.max(a(c, f), b(c, f)) };
    }
    if (k === 'abs') {
      this.need('abs', 'ABS', x.line);
      count(1, 'ABS(x)');
      const a = f1(given[0].e);
      return { t: numeric([given[0].e]), ev: (c, f) => Math.abs(a(c, f)) };
    }
    if (k === 'int_to_real' || k === 'real_to_int') {
      this.need('conv', x.s.toUpperCase(), x.line);
      count(1, `${k.toUpperCase()}(x)`);
      const { e } = given[0];
      const want = k === 'int_to_real' ? I : Q;
      const a = f1(this.fit(e, want, x.line));
      return k === 'int_to_real' ? { t: Q, ev: a } : { t: I, ev: (c, f) => wrap(Math.round(a(c, f))) };
    }
    const fn = this.fns.get(k);
    if (!fn) {
      const v = this.scope.vars.get(k);
      if (v?.type.k === 'FB') this.fail(t(`${x.s} is a block: call it on a line of its own, then read ${x.s}.${Object.keys(v.type.fb.outs)[0]?.toUpperCase() ?? 'Q'}.`, `${x.s} je blok: zavolej ho na samostatném řádku a pak čti ${x.s}.${Object.keys(v.type.fb.outs)[0]?.toUpperCase() ?? 'Q'}.`), x.line);
      return this.fail(t(`There is no function ${x.s}.`, `Funkce ${x.s} neexistuje.`), x.line);
    }
    count(fn.args.length, `${fn.name}(${fn.args.map((a) => a.name).join(', ')})`);
    const evs = pick(fn.args.map((a) => a.key)).map((e, i) => this.fit(e, fn.args[i].type, x.line).ev);
    return { t: fn.ret, ev: (c, f) => {
      if (++c.steps > WATCHDOG) throw new Fault(c.loop || x.line, t('This loop never ended: the watchdog stopped the PLC.', 'Tahle smyčka nikdy neskončila: watchdog PLC zastavil.'));
      return fn.call(c, evs.map((e) => e(c, f)));
    } };
  }

  /** The value as this type, or a complaint. A whole number fits a REAL by itself, never the other way. */
  private fit(e: Ex, to: Type, line: number): Ex {
    if (e.t.k === to.k && to.k !== 'FB' && to.k !== 'ARRAY') return e;
    if (e.t.k === 'INT' && to.k === 'REAL') return { t: Q, ev: e.ev };
    const more = e.t.k === 'REAL' && to.k === 'INT' ? t(' Round it with REAL_TO_INT(…).', ' Zaokrouhli ho pomocí REAL_TO_INT(…).')
      : to.k === 'TIME' && isNum(e.t) ? t(' A time is written like T#3s.', ' Čas se píše jako T#3s.')
        : to.k === 'BOOL' && isNum(e.t) ? t(' Write TRUE or FALSE, or compare it with something.', ' Napiš TRUE nebo FALSE, nebo ho s něčím porovnej.') : '';
    return this.fail(t(`${nameOf(to)} is needed here, and this is ${nameOf(e.t)}.`, `Tady je potřeba ${nameOf(to)} a tohle je ${nameOf(e.t)}.`) + more, line);
  }
}

const list = (x: Record<string, Type>): string => Object.keys(x).map((k) => k.toUpperCase()).join(', ');

/** 0 the same, 1 one letter off, 2 further. */
function dist(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y ? 1 : 2;
}

/* ------------------------------------------------------------------ showing values */

export function show(v: unknown, type: Type): string {
  if (type.k === 'BOOL') return v ? 'TRUE' : 'FALSE';
  if (type.k === 'REAL') return Number(v).toFixed(2);
  if (type.k === 'TIME') return `${(Number(v) / 1000).toFixed(1)} s`;
  if (type.k === 'ARRAY') return `[${(v as Value[]).slice(0, 4).map((x) => show(x, { k: type.of } as Type)).join(', ')}${(v as Value[]).length > 4 ? ', …' : ''}]`;
  if (type.k === 'FB') return showBlock(type.fb, v as Frame);
  return String(v);
}
function showBlock(fb: FbDef, x: Frame): string {
  return Object.entries(fb.outs).map(([k, ty]) => `${k.toUpperCase()} ${show(x[k], ty)}`).join(' · ');
}

/* ------------------------------------------------------------------ the PLC that runs it */

export class StRun {
  frame: Frame;
  /** What stopped the PLC, if something did (an endless loop, a division by zero). */
  fault: StErr | null = null;
  private readonly c: Ctx = { di: [], ai: 0, dout: [false, false, false, false], ao: 0, net: {}, now: 0, steps: 0, loop: 0, seen: null };

  constructor(private prog: StProgram) {
    this.frame = prog.fresh();
  }

  /** Keep what ran and what it came to, line by line, for whoever looks at the text. */
  watch(): void {
    this.c.seen = new Map();
  }
  get watched(): boolean {
    return this.c.seen !== null;
  }
  get seen(): ReadonlyMap<number, string> {
    return this.c.seen ?? new Map();
  }
  get out(): boolean[] {
    return this.c.dout;
  }
  get ao(): number {
    return this.c.ao;
  }
  get net(): Record<string, boolean> {
    return this.c.net;
  }
  get program(): StProgram {
    return this.prog;
  }

  /** Another version of the program in a running PLC: variables that are still there keep their values. */
  swap(prog: StProgram): void {
    const next = prog.fresh();
    for (const v of prog.vars) {
      const old = this.prog.vars.find((x) => x.key === v.key);
      if (old && JSON.stringify(old.type) === JSON.stringify(v.type) && (v.type.k !== 'FB' || STD[v.type.fb.name.toLowerCase()] === v.type.fb)) next[v.key] = this.frame[v.key];
    }
    this.prog = prog;
    this.frame = next;
    this.fault = null;
  }

  scan(di: readonly boolean[], ai: number, dt: number): void {
    if (this.fault) return;
    const { c } = this;
    c.di = di;
    c.ai = ai;
    c.steps = 0;
    c.loop = 0;
    c.seen?.clear();
    try {
      this.prog.run(c, this.frame);
    } catch (e) {
      if (!(e instanceof Fault)) throw e;
      this.fault = { line: e.line, msg: e.message };
      c.dout = [false, false, false, false];
      c.ao = 0;
    }
    c.now += dt;
  }
}
