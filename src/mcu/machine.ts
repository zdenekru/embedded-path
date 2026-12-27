/**
 * The machine that runs a player's program: one syntax tree for both languages (cpp.ts and py.ts
 * write it) and an interpreter with its own clock. A statement takes a hundredth of a millisecond,
 * delay() and sleep() take what they say; the bench lets the clock run by advance(). Nothing here
 * knows about circuits: pins are set and read through `McuIo`.
 */

import { t } from '../i18n';
import { PINS, type CodeLang, type McuPin } from './uno';

/** A mistake in a program, found while it is read or while it runs. */
export class CodeError extends Error {
  constructor(
    readonly line: number,
    readonly msg: string,
  ) {
    super(msg);
  }
}

export type CType = 'int' | 'bool' | 'byte' | 'ulong' | 'void';

export type Expr = { line: number } & (
  | { k: 'val'; v: Val }
  | { k: 'var'; name: string }
  | { k: 'un'; op: '-' | '!' | '+'; e: Expr }
  | { k: 'bin'; op: string; a: Expr; b: Expr }
  /** A function by its name (C++). */
  | { k: 'call'; name: string; args: Expr[] }
  /** Whatever the expression is, called (Python). */
  | { k: 'pycall'; fn: Expr; args: Expr[]; named: Record<string, Expr> }
  | { k: 'attr'; of: Expr; name: string }
);

export type Stmt = { line: number } & (
  /** `type`: declared here (C++). */
  | { k: 'set'; name: string; op: string; e: Expr; type?: CType }
  | { k: 'expr'; e: Expr }
  | { k: 'if'; cond: Expr; then: Stmt[]; else: Stmt[] }
  | { k: 'while'; cond: Expr; body: Stmt[] }
  | { k: 'for'; init: Stmt[]; cond: Expr | null; step: Stmt | null; body: Stmt[] }
  /** for name in range(…) */
  | { k: 'range'; name: string; args: Expr[]; body: Stmt[] }
  | { k: 'block'; body: Stmt[] }
  | { k: 'return'; e: Expr | null }
  | { k: 'break' | 'continue' | 'pass' }
  | { k: 'import'; binds: [string, Val][] }
  | { k: 'def'; fn: Func }
);

export interface Func {
  name: string;
  params: { name: string; type?: CType }[];
  type?: CType;
  body: Stmt[];
  /** Python: the names that live inside (assigned there and not `global`). */
  locals?: ReadonlySet<string>;
}

export interface Program {
  lang: CodeLang;
  /** C++: the globals; Python: the whole file. */
  top: Stmt[];
  funcs: Map<string, Func>;
}

interface PinObj {
  pin: string;
}
export type Val = number | boolean | null | string | PinObj | { mod: string } | { std: string } | { cls: 'Pin' } | { fn: Func } | { bound: PinObj; method: string };  // i18n-ignore (program word)

export interface McuIo {
  set(pin: string, state: McuPin): void;
  read(pin: string): boolean;
}

/** An output changed: when, on the machine's clock (ms). */
export interface Edge {
  pin: string;
  high: boolean;
  at: number;
}

/** Milliseconds one statement takes. */
const STEP_MS = 0.01;
const LOG = 600;

type Flow = 'break' | 'continue' | { ret: Val } | undefined;
type Run<T> = Generator<void, T>;

class Scope {
  private readonly vars = new Map<string, { v: Val; type?: CType }>();
  constructor(readonly parent: Scope | null = null) {}
  find(name: string): { v: Val; type?: CType } | undefined {
    return this.vars.get(name) ?? this.parent?.find(name);
  }
  own(name: string): boolean {
    return this.vars.has(name);
  }
  put(name: string, v: Val, type?: CType): void {
    this.vars.set(name, { v, type });
  }
}

/** Arduino counts A0 on from 14. */
export function pinByNumber(n: number): string | undefined {
  return PINS[n];
}

const fit = (v: Val, type?: CType): Val => {
  if (typeof v === 'boolean') v = Number(v);
  if (typeof v !== 'number' || !type) return v;
  if (type === 'bool') return v ? 1 : 0;
  if (type === 'byte') return v & 255;
  return type === 'ulong' ? v >>> 0 : v | 0;
};

export class Machine {
  /** Milliseconds since the program started. */
  now = 0;
  /** The line being run. */
  line = 0;
  crash: { line: number; msg: string } | null = null;
  /** The program has come to its end (Python without a loop). */
  ended = false;
  /** Switched off from outside (no power, another program). */
  halted = false;
  /** Outputs that changed, the last ones. */
  readonly log: Edge[] = [];
  readonly pins = new Map<string, McuPin>();
  /** Pins the program writes to without having made them outputs. */
  readonly unset = new Set<string>();
  private wake = 0;
  private until = 0;
  private depth = 0;
  private readonly globals = new Scope();
  private readonly run: Run<void>;

  constructor(
    readonly prog: Program,
    private readonly io: McuIo,
  ) {
    this.run = prog.lang === 'cpp' ? this.runCpp() : this.runPy();
  }

  get running(): boolean {
    return !this.crash && !this.ended && !this.halted;
  }

  /** Let `ms` milliseconds pass. */
  advance(ms: number): void {
    const from = Math.max(this.until, this.now);
    this.until = from + ms;
    while (this.running && this.wake <= this.until) {
      this.now = Math.max(this.now, this.wake);
      if (this.now >= this.until) break;
      try {
        if (this.run.next().done) this.ended = true;
      } catch (e) {
        if (!(e instanceof CodeError)) throw e;
        this.crash = { line: e.line, msg: e.msg };
      }
    }
    if (!this.running || this.wake > this.until) this.now = Math.max(this.now, this.until);
  }

  /* ---------------------------------------------------------------- the program */

  private *runCpp(): Run<void> {
    yield* this.block(this.prog.top, this.globals);
    yield* this.callFn(this.prog.funcs.get('setup')!, [], 0);
    for (;;) {
      yield* this.callFn(this.prog.funcs.get('loop')!, [], 0);
      yield* this.tick();
    }
  }
  private *runPy(): Run<void> {
    yield* this.block(this.prog.top, this.globals);
  }

  /** One statement's worth of time; hands over when this slice of the bench's time is used up. */
  private *tick(): Run<void> {
    this.now += STEP_MS;
    this.wake = this.now;
    if (this.now >= this.until) yield;
  }

  private *block(body: Stmt[], scope: Scope): Run<Flow> {
    for (const x of body) {
      const f = yield* this.stmt(x, scope);
      if (f) return f;
    }
    return undefined;
  }

  private *stmt(x: Stmt, scope: Scope): Run<Flow> {
    this.line = x.line;
    yield* this.tick();
    const cpp = this.prog.lang === 'cpp';
    const inner = (): Scope => (cpp ? new Scope(scope) : scope);
    switch (x.k) {
      case 'set': {
        const v = yield* this.ev(x.e, scope);
        if (x.type) scope.put(x.name, fit(v, x.type), x.type);
        else this.assign(x, v, scope);
        return undefined;
      }
      case 'expr':
        yield* this.ev(x.e, scope);
        return undefined;
      case 'if':
        return yield* this.block(this.truth(yield* this.ev(x.cond, scope)) ? x.then : x.else, inner());
      case 'while':
        while (this.truth(yield* this.ev(x.cond, scope))) {
          const f = yield* this.block(x.body, inner());
          if (f === 'break') break;
          if (typeof f === 'object') return f;
          this.line = x.line;
          yield* this.tick();
        }
        return undefined;
      case 'for': {
        const own = inner();
        for (const y of x.init) yield* this.stmt(y, own);
        while (!x.cond || this.truth(yield* this.ev(x.cond, own))) {
          const f = yield* this.block(x.body, new Scope(own));
          if (f === 'break') break;
          if (typeof f === 'object') return f;
          this.line = x.line;
          if (x.step) yield* this.stmt(x.step, own);
          else yield* this.tick();
        }
        return undefined;
      }
      case 'range': {
        const n: number[] = [];
        for (const a of x.args) n.push(this.num(yield* this.ev(a, scope), x.line));
        const [from, to, step] = n.length === 1 ? [0, n[0], 1] : [n[0], n[1], n[2] ?? 1];
        if (!step) throw new CodeError(x.line, t('range() cannot count in steps of 0.', 'range() neumí počítat po 0.'));
        for (let i = from; step > 0 ? i < to : i > to; i += step) {
          this.assign({ name: x.name, op: '=', line: x.line }, i, scope);
          const f = yield* this.block(x.body, scope);
          if (f === 'break') break;
          if (typeof f === 'object') return f;
          this.line = x.line;
          yield* this.tick();
        }
        return undefined;
      }
      case 'block':
        return yield* this.block(x.body, inner());
      case 'return':
        return { ret: x.e ? yield* this.ev(x.e, scope) : null };
      case 'break':
      case 'continue':
        return x.k;
      case 'pass':
        return undefined;
      case 'import':
        for (const [name, v] of x.binds) scope.put(name, v);
        return undefined;
      case 'def':
        scope.put(x.fn.name, { fn: x.fn });
        return undefined;
    }
  }

  private assign(x: { name: string; op: string; line: number }, v: Val, scope: Scope): void {
    if (this.prog.lang === 'cpp') {
      const at = scope.find(x.name)!;
      at.v = fit(x.op === '=' ? v : this.math(x.op, at.v, v, x.line), at.type);
      return;
    }
    // Python: a name set inside a function lives there, unless it was declared global.
    const home = this.homeOf(x.name, scope);
    if (x.op !== '=') v = this.math(x.op, this.look(x.name, scope, x.line), v, x.line);
    home.put(x.name, v);
  }
  private homeOf(name: string, scope: Scope): Scope {
    return scope !== this.globals && !this.localsOf.get(scope)?.has(name) ? this.globals : scope;
  }
  private readonly localsOf = new Map<Scope, ReadonlySet<string>>();

  private look(name: string, scope: Scope, line: number): Val {
    const mine = this.localsOf.get(scope);
    if (mine?.has(name) && !scope.own(name)) {
      throw new CodeError(line, t(`“${name}” has no value here yet. To use the one from outside the function, write global ${name} at its start.`, `„${name}“ tu ještě nemá hodnotu. Chceš-li tu zvenku funkce, napiš na její začátek global ${name}.`));
    }
    const at = scope.find(name);
    if (at) return at.v;
    const from: Record<string, string> = { Pin: 'from machine import Pin', time: 'import time', sleep: 'from time import sleep', sleep_ms: 'from time import sleep_ms', ticks_ms: 'from time import ticks_ms', machine: 'import machine' }; // i18n-ignore (program text)
    if (Object.hasOwn(from, name)) throw new CodeError(line, t(`${name} has to be brought in first: write ${from[name]} at the top.`, `${name} se musí nejdřív načíst: napiš nahoru ${from[name]}.`));
    const low = name.toLowerCase();
    if (low === 'true' || low === 'false') throw new CodeError(line, t(`Python writes it with a capital letter: ${low === 'true' ? 'True' : 'False'}.`, `Python to píše s velkým písmenem: ${low === 'true' ? 'True' : 'False'}.`));  // i18n-ignore (program word)
    throw new CodeError(line, t(`Nothing is called “${name}” here. Check the spelling, or give it a value first.`, `Nic se tu nejmenuje „${name}“. Zkontroluj, jak je to napsané, nebo tomu nejdřív dej hodnotu.`));
  }

  /* ---------------------------------------------------------------- values */

  private truth(v: Val): boolean {
    return Boolean(v);
  }
  private num(v: Val, line: number): number {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return Number(v);
    throw new CodeError(line, t('A number belongs here.', 'Sem patří číslo.'));
  }

  private *ev(x: Expr, scope: Scope): Run<Val> {
    const cpp = this.prog.lang === 'cpp';
    switch (x.k) {
      case 'val':
        return x.v;
      case 'var':
        return this.look(x.name, scope, x.line);
      case 'un': {
        const v = yield* this.ev(x.e, scope);
        if (x.op === '!') return cpp ? Number(!this.truth(v)) : !this.truth(v);
        return x.op === '-' ? -this.num(v, x.line) : this.num(v, x.line);
      }
      case 'bin': {
        const a = yield* this.ev(x.a, scope);
        if (x.op === '&&' || x.op === '||') {
          if (this.truth(a) === (x.op === '||')) return cpp ? Number(this.truth(a)) : a;
          const b = yield* this.ev(x.b, scope);
          return cpp ? Number(this.truth(b)) : b;
        }
        return this.math(x.op, a, yield* this.ev(x.b, scope), x.line);
      }
      case 'call': {
        const args: Val[] = [];
        for (const a of x.args) args.push(yield* this.ev(a, scope));
        const own = this.prog.funcs.get(x.name);
        return own ? yield* this.callFn(own, args, x.line) : yield* this.arduino(x.name, args, x.line);
      }
      case 'attr':
        return this.attr(yield* this.ev(x.of, scope), x.name, x.line);
      case 'pycall': {
        const f = yield* this.ev(x.fn, scope);
        const args: Val[] = [];
        for (const a of x.args) args.push(yield* this.ev(a, scope));
        const named: Record<string, Val> = {};
        for (const [k, e] of Object.entries(x.named)) named[k] = yield* this.ev(e, scope);
        return yield* this.pyCall(f, args, named, x.line);
      }
    }
  }

  private math(op: string, x: Val, y: Val, line: number): Val {
    const cpp = this.prog.lang === 'cpp';
    const yes = (b: boolean): Val => (cpp ? Number(b) : b);
    if (op === '==' || op === '!=') {
      const plain = (v: Val): Val => (typeof v === 'boolean' ? Number(v) : v);
      return yes((plain(x) === plain(y)) === (op === '=='));
    }
    const a = this.num(x, line);
    const b = this.num(y, line);
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '<': return yes(a < b);
      case '>': return yes(a > b);
      case '<=': return yes(a <= b);
      case '>=': return yes(a >= b);
    }
    if (b === 0) throw new CodeError(line, t('Nothing can be divided by zero.', 'Nulou dělit nejde.'));
    // C++ whole numbers divide without the rest; Python's // rounds down, and % follows it.
    if (op === '/') return cpp ? Math.trunc(a / b) : a / b;
    if (op === '//') return Math.floor(a / b);
    return cpp ? a % b : a - b * Math.floor(a / b);
  }

  private *callFn(f: Func, args: Val[], line: number): Run<Val> {
    if (args.length !== f.params.length) throw new CodeError(line, t(`${f.name}() wants ${f.params.length} value(s) in its brackets, here are ${args.length}.`, `${f.name}() chce v závorce tolik hodnot: ${f.params.length}, tady jich je ${args.length}.`));
    if (++this.depth > 40) throw new CodeError(line, t(`${f.name}() keeps calling itself: the memory is full.`, `${f.name}() volá pořád sama sebe: paměť je plná.`));
    const scope = new Scope(this.globals);
    if (f.locals) this.localsOf.set(scope, f.locals);
    f.params.forEach((p, i) => scope.put(p.name, fit(args[i], p.type), p.type));
    const r = yield* this.block(f.body, scope);
    this.localsOf.delete(scope);
    this.depth--;
    return typeof r === 'object' ? fit(r.ret, f.type) : null;
  }

  /* ---------------------------------------------------------------- what the board can do */

  private drive(pin: string, p: McuPin): void {
    const was = this.pins.get(pin);
    if (was && was.mode === p.mode && was.high === p.high) return;
    this.pins.set(pin, p);
    const wasHigh = was?.mode === 'out' && was.high;
    const high = p.mode === 'out' && p.high;
    if (p.mode === 'out' && (wasHigh !== high || was?.mode !== 'out')) {
      this.log.push({ pin, high, at: this.now });
      if (this.log.length > LOG) this.log.splice(0, this.log.length - LOG);
    }
    this.io.set(pin, p);
  }
  private mode(pin: string, mode: McuPin['mode'], high = this.pins.get(pin)?.high ?? false): void {
    if (mode === 'out') this.unset.delete(pin);
    this.drive(pin, { mode, high });
  }
  private write(pin: string, high: boolean): void {
    const mode = this.pins.get(pin)?.mode ?? 'in';
    if (mode !== 'out') this.unset.add(pin);
    this.drive(pin, { mode, high });
  }
  private *wait(ms: number): Run<void> {
    this.wake = this.now + Math.max(0, ms);
    yield;
  }

  private *arduino(name: string, args: Val[], line: number): Run<Val> {
    const n = (k: number): number => this.num(args[k], line);
    const pin = (): string => {
      const p = pinByNumber(n(0));
      if (!p) throw new CodeError(line, t(`This board has no pin ${n(0)}: it has 0 to 13 and A0 to A5.`, `Tahle deska pin ${n(0)} nemá: má 0 až 13 a A0 až A5.`));
      return p;
    };
    switch (name) {
      case 'pinMode':
        this.mode(pin(), n(1) === 1 ? 'out' : n(1) === 2 ? 'pullup' : 'in');
        return null;
      case 'digitalWrite':
        this.write(pin(), n(1) !== 0);
        return null;
      case 'digitalRead':
        return Number(this.io.read(pin()));
      case 'delay':
        yield* this.wait(n(0));
        return null;
      default:
        return Math.floor(this.now);
    }
  }

  private attr(v: Val, name: string, line: number): Val {
    const no = (what: string): CodeError => new CodeError(line, t(`${what} has nothing called “${name}” that works here.`, `${what} tu nic jménem „${name}“ nemá.`));
    if (v !== null && typeof v === 'object') {
      if ('cls' in v) {
        const k = { IN: 0, OUT: 1, PULL_UP: 2 }[name];
        if (k === undefined) throw no('Pin');  // i18n-ignore (program word)
        return k;
      }
      if ('mod' in v) {
        if (v.mod === 'machine' && name === 'Pin') return { cls: 'Pin' };  // i18n-ignore (program word)
        if (v.mod === 'time' && TIME_FNS.includes(name)) return { std: name };
        throw no(v.mod);
      }
      if ('pin' in v) {
        if (['on', 'off', 'value', 'toggle'].includes(name)) return { bound: v, method: name };
        throw no('Pin');  // i18n-ignore (program word)
      }
    }
    throw no(t('This', 'Tohle'));
  }

  private *pyCall(f: Val, args: Val[], named: Record<string, Val>, line: number): Run<Val> {
    if (f !== null && typeof f === 'object') {
      if ('fn' in f) return yield* this.callFn(f.fn, args, line);
      if ('cls' in f) return this.newPin(args, named, line);
      if ('std' in f) {
        if (args.length !== (f.std === 'ticks_ms' ? 0 : f.std === 'ticks_diff' ? 2 : 1)) throw new CodeError(line, t(`The brackets of ${f.std}() do not hold the right number of values.`, `V závorce u ${f.std}() není správný počet hodnot.`));
        if (f.std === 'ticks_ms') return Math.floor(this.now);
        if (f.std === 'ticks_diff') return this.num(args[0], line) - this.num(args[1], line);
        yield* this.wait(this.num(args[0], line) * (f.std === 'sleep' ? 1000 : 1));
        return null;
      }
      if ('bound' in f) {
        const { pin } = f.bound;
        if (f.method === 'value' && !args.length) return Number(this.pins.get(pin)?.mode === 'out' ? this.pins.get(pin)!.high : this.io.read(pin));
        if (f.method !== 'value' && args.length) throw new CodeError(line, t(`${f.method}() takes nothing in its brackets.`, `${f.method}() má prázdnou závorku.`));
        this.write(pin, f.method === 'value' ? this.truth(args[0]) : f.method === 'toggle' ? !this.pins.get(pin)?.high : f.method === 'on');
        return null;
      }
    }
    throw new CodeError(line, t('Only a function can be followed by brackets.', 'Závorka může stát jen za funkcí.'));
  }

  private newPin(args: Val[], named: Record<string, Val>, line: number): Val {
    const id = args[0];
    const pin = typeof id === 'number' ? pinByNumber(id) : typeof id === 'string' ? (id === 'LED' ? 'D13' : PINS.find((p) => p === id)) : undefined;
    if (!pin) throw new CodeError(line, t('This board has no such pin: write "D0" to "D13" or "A0" to "A5".', 'Takový pin tahle deska nemá: piš "D0" až "D13" nebo "A0" až "A5".'));
    const mode = args[1];
    if (mode !== undefined) {
      const pull = args[2] ?? named.pull;
      if (mode === 1) this.mode(pin, 'out', named.value !== undefined ? this.truth(named.value) : undefined);
      else this.mode(pin, pull === 2 ? 'pullup' : 'in');
    }
    return { pin };
  }
}

export const TIME_FNS = ['sleep', 'sleep_ms', 'ticks_ms', 'ticks_diff'];
