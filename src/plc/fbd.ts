/**
 * Function Block Diagram (FBD, IEC 61131-3): the program as blocks on a sheet joined by lines, a
 * compact text form (saving, solutions, tests), the order the blocks are worked through, and the scan.
 *
 * Text form, one block per line, inputs in the order of its pins:
 *   b1 DI1 @0,0            reads a terminal (DI1, AI1, or DO1 as the last scan left it)
 *   b2 #2.5 @0,40          a number
 *   b3 AND @120,0 b1 !b4   `!` turns an input over, `-` is an open one
 *   b4 TON:3000 @240,0 b3  time in ms; CTU:5, CTUD:5 with their preset
 *   b5 =DO1 @360,0 b4      writes a terminal; `b4.CV` is a further output of a block
 * Without @x,y the sheet is laid out by itself. For writing by hand a line may start with `=DO1`,
 * and an input may name a terminal or a number: `b3 OR DI1 b4`, `=AO1 #5`.
 */

import { NET_VAR } from './ladder';

export type FbType =
  | 'in' | 'num' | 'out'
  | 'not' | 'and' | 'or' | 'xor'
  | 'sr' | 'rs' | 'r_trig' | 'f_trig'
  | 'ton' | 'tof' | 'tp' | 'ctu' | 'ctud'
  | 'gt' | 'ge' | 'lt' | 'sel' | 'limit' | 'add' | 'sub' | 'mul';

/** In palette order. */
export const FB_TYPES: FbType[] = ['in', 'out', 'num', 'not', 'and', 'or', 'xor', 'sr', 'rs', 'r_trig', 'f_trig', 'ton', 'tof', 'tp', 'ctu', 'ctud', 'gt', 'ge', 'lt', 'sel', 'limit', 'add', 'sub', 'mul'];

/** What a line carries: yes or no, or a number. */
export type Kind = 'b' | 'n';
interface Pin {
  name: string;
  kind: Kind;
  /** May stay open: it then counts as 0. */
  free?: boolean;
}
interface Spec {
  ins: Pin[];
  outs: Pin[];
  /** Takes up to four inputs. */
  grows?: boolean;
}
const b = (name: string, free = false): Pin => ({ name, kind: 'b', free });
const n = (name: string): Pin => ({ name, kind: 'n' });
export const SPEC: Record<FbType, Spec> = {
  in: { ins: [], outs: [b('')] },
  num: { ins: [], outs: [n('')] },
  out: { ins: [b('')], outs: [] },
  not: { ins: [b('')], outs: [b('')] },
  and: { ins: [b(''), b('')], outs: [b('')], grows: true },
  or: { ins: [b(''), b('')], outs: [b('')], grows: true },
  xor: { ins: [b(''), b('')], outs: [b('')] },
  sr: { ins: [b('S1'), b('R')], outs: [b('Q1')] },
  rs: { ins: [b('S'), b('R1')], outs: [b('Q1')] },
  r_trig: { ins: [b('CLK')], outs: [b('Q')] },
  f_trig: { ins: [b('CLK')], outs: [b('Q')] },
  ton: { ins: [b('IN')], outs: [b('Q')] },
  tof: { ins: [b('IN')], outs: [b('Q')] },
  tp: { ins: [b('IN')], outs: [b('Q')] },
  ctu: { ins: [b('CU'), b('R', true)], outs: [b('Q'), n('CV')] },
  ctud: { ins: [b('CU'), b('CD', true), b('R', true)], outs: [b('QU'), b('QD'), n('CV')] },
  gt: { ins: [n(''), n('')], outs: [b('')] },
  ge: { ins: [n(''), n('')], outs: [b('')] },
  lt: { ins: [n(''), n('')], outs: [b('')] },
  sel: { ins: [b('G'), n('IN0'), n('IN1')], outs: [n('')] },
  limit: { ins: [n('MN'), n('IN'), n('MX')], outs: [n('')] },
  add: { ins: [n(''), n('')], outs: [n('')], grows: true },
  sub: { ins: [n(''), n('')], outs: [n('')] },
  mul: { ins: [n(''), n('')], outs: [n('')] },
};
export const MAX_INS = 4;

export const isTimerFb = (t: FbType): boolean => t === 'ton' || t === 'tof' || t === 'tp';
export const isCounterFb = (t: FbType): boolean => t === 'ctu' || t === 'ctud';

/** A line that ends at an input: where it comes from. */
export interface Src {
  id: string;
  /** Which output of that block. */
  o: number;
}
export interface InPin {
  from: Src | null;
  /** A bubble on the pin: the value is turned over. */
  neg: boolean;
}
export interface Block {
  id: string;
  t: FbType;
  x: number;
  y: number;
  /** in, out: the terminal; '' = not chosen yet. */
  v: string;
  /** num: its value; timers: preset time in ms; counters: preset. */
  k: number;
  ins: InPin[];
}

export interface FbdProgram {
  lang: 'fbd';
  blocks: Block[];
  /** The order the blocks are worked through. */
  order: Block[];
  /** Lines that run against that order and so carry the value of the last scan: `block/pin`. */
  back: ReadonlySet<string>;
}

export const MAX_MS = 3_600_000;
export const MAX_PV = 9999;
export const MAX_NUM = 9999;
const analog = (v: string): boolean => /^A[IO]1$/.test(v);

export const pinsIn = (x: Block): Pin[] => {
  const s = SPEC[x.t].ins;
  if (x.t === 'out') return [{ ...s[0], kind: analog(x.v) ? 'n' : 'b' }];
  return SPEC[x.t].grows ? x.ins.map((_, i) => s[Math.min(i, s.length - 1)]) : s;
};
export const pinsOut = (x: Block): Pin[] => (x.t === 'in' ? [{ ...SPEC.in.outs[0], kind: analog(x.v) ? 'n' : 'b' }] : SPEC[x.t].outs);

export function nextId(blocks: readonly Block[]): string {
  const top = Math.max(0, ...blocks.map((x) => Number(/^b(\d+)$/.exec(x.id)?.[1] ?? 0)));
  return `b${top + 1}`;
}

/** A new block, its inputs open. */
export function newBlock(t: FbType, blocks: readonly Block[], x = 0, y = 0): Block {
  const k = isTimerFb(t) ? 3000 : isCounterFb(t) ? 5 : t === 'num' ? 5 : 0;
  return { id: nextId(blocks), t, x, y, v: '', k, ins: SPEC[t].ins.map(() => ({ from: null, neg: false })) };
}

/** Whether a line may run from this output to that input. */
export function fits(blocks: readonly Block[], from: Src, to: string, pin: number): boolean {
  const a = blocks.find((x) => x.id === from.id);
  const z = blocks.find((x) => x.id === to);
  const [o, i] = [a && pinsOut(a)[from.o], z && pinsIn(z)[pin]];
  return Boolean(o && i && o.kind === i.kind);
}

/** Take off the lines that no longer fit (a block gone, another terminal, another kind). */
export function prune(blocks: Block[]): number {
  let cut = 0;
  for (const x of blocks) {
    x.ins.forEach((p, i) => {
      if (p.neg && pinsIn(x)[i]?.kind !== 'b') p.neg = false;
      if (!p.from || fits(blocks, p.from, x.id, i)) return;
      p.from = null;
      cut++;
    });
  }
  return cut;
}

/** Another kind of block in its place: pins of the same name keep their lines. */
export function retype(blocks: Block[], x: Block, t: FbType): void {
  const old = { ins: pinsIn(x), outs: pinsOut(x), pins: x.ins };
  const same = (a: string, z: string): boolean => a === z || a.replace(/[U1]$/, '') === z.replace(/[U1]$/, '');
  const named = (xs: Pin[]): boolean => xs.some((p) => p.name);
  const spec = SPEC[t];
  const at = (from: Pin[], to: Pin[], i: number): number => (named(from) && named(to) ? from.findIndex((p) => same(p.name, to[i].name)) : i);
  const count = spec.grows ? Math.max(2, Math.min(MAX_INS, x.ins.length)) : spec.ins.length;
  const want = Array.from({ length: count }, (_, i) => spec.ins[Math.min(i, spec.ins.length - 1)]);
  x.t = t;
  x.ins = want.map((_, i) => old.pins[at(old.ins, want, i)] ?? { from: null, neg: false });
  const moved = old.outs.map((_, o) => spec.outs.findIndex((_p, i) => at(old.outs, spec.outs, i) === o));
  for (const z of blocks) for (const p of z.ins) if (p.from?.id === x.id) p.from = moved[p.from.o] >= 0 ? { id: x.id, o: moved[p.from.o] } : null;
  prune(blocks);
}

/* ------------------------------------------------------------------ the order */

/** A block comes after everything that feeds it. In a loop somebody has to begin: the block furthest left. */
export function plan(blocks: Block[]): FbdProgram {
  const left = new Set(blocks);
  const by = new Map(blocks.map((x) => [x.id, x]));
  const feeds = (x: Block): Block[] => x.ins.flatMap((p) => (p.from && by.has(p.from.id) ? [by.get(p.from.id)!] : [])).filter((y) => left.has(y));
  const first = (xs: Block[]): Block => xs.reduce((p, q) => (q.x < p.x || (q.x === p.x && q.y < p.y) ? q : p));
  const above = (x: Block): Set<Block> => {
    const seen = new Set<Block>();
    const todo = feeds(x);
    for (let y = todo.pop(); y; y = todo.pop()) {
      if (seen.has(y)) continue;
      seen.add(y);
      todo.push(...feeds(y));
    }
    return seen;
  };
  const order: Block[] = [];
  while (left.size) {
    let ready = [...left].filter((x) => !feeds(x).length);
    if (!ready.length) {
      // Only loops are left, and what hangs on them: begin in a loop that waits for nobody else.
      const up = new Map([...left].map((x) => [x, above(x)]));
      ready = [...left].filter((x) => up.get(x)!.has(x) && [...up.get(x)!].every((y) => up.get(y)!.has(x)));
    }
    const x = first(ready);
    order.push(x);
    left.delete(x);
  }
  const pos = new Map(order.map((x, i) => [x.id, i]));
  const back = new Set(blocks.flatMap((x) => x.ins.flatMap((p, i) => (p.from && pos.get(p.from.id)! >= pos.get(x.id)! ? [`${x.id}/${i}`] : []))));
  return { lang: 'fbd', blocks, order, back };
}

/* ------------------------------------------------------------------ text */

const num = (x: number): string => String(Number(x.toFixed(4)));

export function fbdText(blocks: readonly Block[]): string {
  return blocks.map((x) => {
    const head = x.t === 'in' ? x.v || '?' : x.t === 'out' ? `=${x.v || '?'}` : x.t === 'num' ? `#${num(x.k)}` : x.t.toUpperCase() + (isTimerFb(x.t) || isCounterFb(x.t) ? `:${x.k}` : '');
    const pins = x.ins.map((p) => {
      const a = p.from && blocks.find((y) => y.id === p.from!.id);
      return (p.neg ? '!' : '') + (a ? a.id + (p.from!.o ? `.${pinsOut(a)[p.from!.o].name}` : '') : '-');
    });
    return [x.id, head, `@${x.x},${x.y}`, ...pins].join(' ');
  }).join('\n');
}

// Besides the terminals: variables of the network (AtSpeed), as in ladder.ts.
const READ = /^(DI[1-4]|DO[1-4]|AI1|[A-Z][a-z][A-Za-z]{1,10})$/;
const WRITE = /^(DO[1-4]|AO1|[A-Z][a-z][A-Za-z]{1,10})$/;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** Reads a program; what it cannot read is skipped and counted, never thrown (saves from other versions). */
export function parseFbd(text: string): { blocks: Block[]; skipped: number } {
  let skipped = 0;
  const blocks: Block[] = [];
  const pins: { x: Block; args: string[] }[] = [];
  let placed = true;
  const taken = new Set<string>();
  const lines = text.split('\n').map((l) => l.trim().split(/\s+/)).filter((l) => l[0]);
  for (const l of lines) if (!l[0].startsWith('=')) taken.add(l[0]);
  let made = 0;
  const fresh = (): string => {
    do made++; while (taken.has(`b${made}`));
    taken.add(`b${made}`);
    return `b${made}`;
  };
  const block = (id: string, head: string): Block | null => {
    const mk = (t: FbType, v = '', k = 0): Block => ({ id, t, x: 0, y: 0, v, k, ins: SPEC[t].ins.map(() => ({ from: null, neg: false })) });
    if (head === '?' || READ.test(head)) return mk('in', head === '?' ? '' : head);
    if (head === '=?' || (head[0] === '=' && WRITE.test(head.slice(1)))) return mk('out', head === '=?' ? '' : head.slice(1));
    if (head[0] === '#') return /^#-?\d+(\.\d+)?$/.test(head) ? mk('num', '', clamp(Number(head.slice(1)), -MAX_NUM, MAX_NUM)) : null;
    const m = /^([A-Z_]+)(?::(\d+))?$/.exec(head);
    const t = m?.[1].toLowerCase() as FbType | undefined;
    if (!m || !t || !Object.hasOwn(SPEC, t) || t === 'in' || t === 'out' || t === 'num') return null;
    const preset = isTimerFb(t) || isCounterFb(t);
    if (preset !== (m[2] !== undefined)) return null;
    return mk(t, '', preset ? clamp(Number(m[2]), 0, isTimerFb(t) ? MAX_MS : MAX_PV) : 0);
  };
  for (const l of lines) {
    const own = !l[0].startsWith('=');
    const id = own ? l[0] : fresh();
    const x = /^[a-z]\w*$/.test(id) && !blocks.some((y) => y.id === id) ? block(id, (own ? l[1] : l[0]) ?? '') : null;
    if (!x) {
      skipped++;
      continue;
    }
    const args = l.slice(own ? 2 : 1);
    const at = args.findIndex((a) => a[0] === '@');
    const xy = at >= 0 ? /^@(-?\d+),(-?\d+)$/.exec(args.splice(at, 1)[0]) : null;
    if (xy) [x.x, x.y] = [clamp(Number(xy[1]), 0, 6000), clamp(Number(xy[2]), 0, 6000)];
    else placed = false;
    blocks.push(x);
    pins.push({ x, args });
  }
  for (const { x, args } of pins) {
    if (SPEC[x.t].grows) while (x.ins.length < Math.min(MAX_INS, args.length)) x.ins.push({ from: null, neg: false });
    args.forEach((arg, i) => {
      const p = x.ins[i];
      if (!p) {
        skipped++;
        return;
      }
      p.neg = arg[0] === '!' && pinsIn(x)[i].kind === 'b';
      const ref = arg.replace(/^!/, '');
      if (ref === '-') return;
      if (READ.test(ref) || ref[0] === '#') {
        const y = block(fresh(), ref);
        if (!y) {
          skipped++;
          return;
        }
        placed = false;
        blocks.push(y);
        p.from = { id: y.id, o: 0 };
      } else {
        const [id, name] = ref.split('.');
        const y = blocks.find((z) => z.id === id);
        const o = y ? (name ? pinsOut(y).findIndex((q) => q.name === name) : 0) : -1;
        if (o < 0) {
          skipped++;
          return;
        }
        p.from = { id, o };
      }
      if (!fits(blocks, p.from, x.id, i)) {
        p.from = null;
        skipped++;
      }
    });
  }
  if (!placed) tidy(blocks);
  return { blocks, skipped };
}
export const readFbd = (text: string): FbdProgram => plan(parseFbd(text).blocks);

/* ------------------------------------------------------------------ sizes and places */

export const GRID = 10;
/** Where a block's pins are, from its top left corner. */
export interface Geom {
  w: number;
  h: number;
  ins: number[];
  outs: number[];
}
export function geom(x: Block): Geom {
  if (x.t === 'in' || x.t === 'out') return { w: 60, h: 40, ins: x.t === 'out' ? [20] : [], outs: x.t === 'in' ? [20] : [] };
  if (x.t === 'num') return { w: 60, h: 20, ins: [], outs: [10] };
  const rows = Math.max(x.ins.length, SPEC[x.t].outs.length);
  const row = (_: unknown, i: number): number => 30 + i * 20;
  const extra = isTimerFb(x.t) ? 30 : isCounterFb(x.t) ? 20 : 0;
  const w = isTimerFb(x.t) || isCounterFb(x.t) ? 100 : ['sr', 'rs', 'r_trig', 'f_trig', 'limit', 'sel'].includes(x.t) ? 80 : 50;
  return { w, h: 20 + rows * 20 + extra, ins: x.ins.map(row), outs: SPEC[x.t].outs.map(row) };
}

const SHEET_AT = { x: 20, y: 20 };

/** Lays the sheet out: from left to right as the values flow, with as few crossings as a few sweeps find. */
export function tidy(blocks: Block[]): void {
  if (!blocks.length) return;
  const { back } = plan(blocks);
  const by = new Map(blocks.map((x) => [x.id, x]));
  const lines = blocks.flatMap((x) => x.ins.flatMap((p, i) => (p.from ? [{ a: by.get(p.from.id)!, o: p.from.o, z: x, i, back: back.has(`${x.id}/${i}`) }] : [])));
  const fwd = lines.filter((l) => !l.back);
  const col = new Map<Block, number>(blocks.map((x) => [x, 0]));
  for (let k = 0; k < blocks.length; k++) {
    let moved = false;
    for (const l of fwd) {
      if (col.get(l.z)! > col.get(l.a)!) continue;
      col.set(l.z, col.get(l.a)! + 1);
      moved = true;
    }
    if (!moved) break;
  }
  // What only reads stands right before whoever uses it first.
  for (const x of blocks) {
    if (x.ins.length) continue;
    const to = fwd.filter((l) => l.a === x).map((l) => col.get(l.z)!);
    if (to.length) col.set(x, Math.min(...to) - 1);
  }
  const cols: Block[][] = [];
  for (const x of blocks) (cols[col.get(x)!] ??= []).push(x);
  const used = cols.filter(Boolean);
  // Heights: each block next to what it is joined with, and none on top of another.
  const GAP = 20;
  const y = new Map<Block, number>();
  for (const c of used) {
    let at = 0;
    for (const x of c) {
      y.set(x, at);
      at += geom(x).h + GAP;
    }
  }
  const wish = (x: Block, side: 'a' | 'z'): number | null => {
    const near = fwd.filter((l) => (side === 'a' ? l.z : l.a) === x);
    if (!near.length) return null;
    const sum = near.reduce((s, l) => {
      const mine = side === 'a' ? geom(x).ins[l.i] : geom(x).outs[l.o];
      const other = side === 'a' ? y.get(l.a)! + geom(l.a).outs[l.o] : y.get(l.z)! + geom(l.z).ins[l.i];
      return s + other - mine;
    }, 0);
    return sum / near.length;
  };
  const settle = (c: Block[], side: 'a' | 'z'): void => {
    const want = new Map(c.map((x) => [x, wish(x, side) ?? y.get(x)!]));
    c.sort((p, q) => want.get(p)! - want.get(q)! || blocks.indexOf(p) - blocks.indexOf(q));
    // Blocks that push each other share the difference: groups as in isotonic regression.
    const groups: { xs: Block[]; h: number; at: number }[] = [];
    for (const x of c) {
      let g = { xs: [x], h: geom(x).h + GAP, at: want.get(x)! };
      for (let p = groups[groups.length - 1]; p && p.at + p.h > g.at; p = groups[groups.length - 1]) {
        const k = p.xs.length + g.xs.length;
        g = { xs: [...p.xs, ...g.xs], h: p.h + g.h, at: (p.at * p.xs.length + (g.at - p.h) * g.xs.length) / k };
        groups.pop();
      }
      groups.push(g);
    }
    for (const g of groups) {
      let at = g.at;
      for (const x of g.xs) {
        y.set(x, at);
        at += geom(x).h + GAP;
      }
    }
  };
  for (let k = 0; k < 6; k++) {
    for (let i = 1; i < used.length; i++) settle(used[i], 'a');
    for (let i = used.length - 2; i >= 0; i--) settle(used[i], 'z');
  }
  for (let i = 1; i < used.length; i++) settle(used[i], 'a');
  // Lines that run back need room above.
  const top = Math.min(...blocks.map((x) => y.get(x)!));
  const head = lines.some((l) => l.back) ? 20 : 0;
  let x0 = SHEET_AT.x;
  used.forEach((c, i) => {
    const w = Math.max(...c.map((x) => geom(x).w));
    for (const x of c) {
      // Readers stand at the right of their column, near their lines.
      x.x = x0 + (x.ins.length ? 0 : w - geom(x).w);
      x.y = Math.round((y.get(x)! - top) / GRID) * GRID + SHEET_AT.y + head;
    }
    const after = lines.filter((l) => l.back || used[i + 1]?.includes(l.z) || c.includes(l.a)).length;
    x0 += w + 40 + Math.min(40, Math.floor(after / 3) * 10);
  });
  // Rounding may have closed a gap.
  for (const c of used) {
    const s = [...c].sort((p, q) => p.y - q.y);
    for (let i = 1; i < s.length; i++) s[i].y = Math.max(s[i].y, s[i - 1].y + geom(s[i - 1]).h + GRID);
  }
}

/* ------------------------------------------------------------------ the scan */

/** What a block remembers between scans; `v`: its outputs (0 / 1, or numbers). */
export interface FbState {
  t: FbType;
  v: number[];
  et: number;
  cv: number;
  was: boolean;
  was2: boolean;
  busy: boolean;
}
const fresh = (x: Block): FbState => ({ t: x.t, v: pinsOut(x).map((_, i) => (x.t === 'ctud' && i === 1 ? 1 : 0)), et: 0, cv: 0, was: false, was2: false, busy: false });

/** One FBD program at work. */
export class FbdRun {
  st: Record<string, FbState> = {};
  out = [false, false, false, false];
  /** Volts on AO1. */
  ao = 0;
  /** Variables of the network. */
  net: Record<string, boolean> = {};

  constructor(private prog: FbdProgram) {
    for (const x of prog.blocks) this.st[x.id] = fresh(x);
  }
  get program(): FbdProgram {
    return this.prog;
  }

  /** The sheet changed while it runs: blocks that are still there keep what they remember. */
  swap(prog: FbdProgram): void {
    const old = this.st;
    const before = new Set(this.prog.blocks.filter((x) => x.t === 'out').map((x) => x.v));
    this.st = {};
    for (const x of prog.blocks) this.st[x.id] = old[x.id]?.t === x.t ? old[x.id] : fresh(x);
    this.prog = prog;
    for (const v of Object.keys(this.net)) if (before.has(v) && !prog.blocks.some((x) => x.t === 'out' && x.v === v)) this.net[v] = false;
    if (!prog.blocks.some((x) => x.t === 'out' && x.v === 'AO1')) this.ao = 0;
    this.out = this.out.map((on, i) => on && prog.blocks.some((x) => x.t === 'out' && x.v === `DO${i + 1}`));
  }

  scan(di: readonly boolean[], ai: number, dt: number): void {
    const was = [...this.out];
    for (const x of this.prog.order) {
      const s = this.st[x.id];
      const p = x.ins.map((q) => {
        const v = q.from ? this.st[q.from.id]?.v[q.from.o] ?? 0 : 0;
        return q.neg ? Number(!v) : v;
      });
      this.work(x, s, p, di, ai, dt, was);
    }
  }

  private work(x: Block, s: FbState, p: number[], di: readonly boolean[], ai: number, dt: number, was: readonly boolean[]): void {
    const q = (v: boolean | number): void => {
      s.v[0] = Number(v);
    };
    const pt = x.k;
    switch (x.t) {
      case 'in': return q(!x.v ? 0 : NET_VAR.test(x.v) ? this.net[x.v] ?? false : x.v === 'AI1' ? ai : (x.v[1] === 'I' ? di : was)[Number(x.v[2]) - 1] ?? false);
      case 'num': return q(x.k);
      case 'out':
        if (x.v === 'AO1') this.ao = Number.isFinite(p[0]) ? p[0] : 0;
        else if (NET_VAR.test(x.v)) this.net[x.v] = Boolean(p[0]);
        else if (x.v) this.out[Number(x.v[2]) - 1] = Boolean(p[0]);
        return;
      case 'not': return q(!p[0]);
      case 'and': return q(p.every(Boolean));
      case 'or': return q(p.some(Boolean));
      case 'xor': return q(Boolean(p[0]) !== Boolean(p[1]));
      case 'sr': return q(Boolean(p[0]) || (Boolean(s.v[0]) && !p[1]));
      case 'rs': return q(!p[1] && (Boolean(p[0]) || Boolean(s.v[0])));
      case 'r_trig': q(Boolean(p[0]) && !s.was); s.was = Boolean(p[0]); return;
      case 'f_trig': q(!p[0] && s.was); s.was = Boolean(p[0]); return;
      case 'ton':
        s.et = p[0] ? Math.min(pt, s.was ? s.et + dt : 0) : 0;
        q(Boolean(p[0]) && s.et >= pt);
        s.was = Boolean(p[0]);
        return;
      case 'tof':
        if (p[0]) {
          s.et = 0;
          q(true);
        } else if (s.v[0]) {
          s.et = Math.min(pt, s.was ? 0 : s.et + dt);
          q(s.et < pt);
        }
        s.was = Boolean(p[0]);
        return;
      case 'tp':
        if (s.busy) {
          s.et = Math.min(pt, s.et + dt);
          s.busy = s.et < pt;
        } else if (p[0] && !s.was) {
          s.et = 0;
          s.busy = pt > 0;
        } else if (!p[0]) s.et = 0;
        q(s.busy);
        s.was = Boolean(p[0]);
        return;
      case 'ctu':
        if (p[1]) s.cv = 0;
        else if (p[0] && !s.was) s.cv = Math.min(MAX_PV, s.cv + 1);
        s.was = Boolean(p[0]);
        s.v = [Number(s.cv >= x.k), s.cv];
        return;
      case 'ctud': {
        const [up, down] = [Boolean(p[0]) && !s.was, Boolean(p[1]) && !s.was2];
        if (p[2]) s.cv = 0;
        else if (up && !down) s.cv = Math.min(MAX_PV, s.cv + 1);
        else if (down && !up) s.cv = Math.max(0, s.cv - 1);
        [s.was, s.was2] = [Boolean(p[0]), Boolean(p[1])];
        s.v = [Number(s.cv >= x.k), Number(s.cv <= 0), s.cv];
        return;
      }
      case 'gt': return q(p[0] > p[1]);
      case 'ge': return q(p[0] >= p[1]);
      case 'lt': return q(p[0] < p[1]);
      case 'sel': return q(p[0] ? p[2] : p[1]);
      case 'limit': return q(Math.min(p[2], Math.max(p[0], p[1])));
      case 'add': return q(sane(p.reduce((a, z) => a + z, 0)));
      case 'sub': return q(sane(p[0] - p[1]));
      case 'mul': return q(sane(p[0] * p[1]));
    }
  }
}
/** A loop that grows without end stops at a wall, not at infinity. */
const sane = (x: number): number => clamp(x, -1e9, 1e9);

/* ------------------------------------------------------------------ what looks wrong */

export type FbLint =
  | { kind: 'empty' }
  | { kind: 'unset'; id: string }
  | { kind: 'open'; id: string; pin: number }
  | { kind: 'twice'; id: string; v: string }
  | { kind: 'unused'; id: string };

/** The first thing on the sheet a colleague would point at, or null. */
export function lintFbd(blocks: readonly Block[]): FbLint | null {
  if (!blocks.length) return { kind: 'empty' };
  const unset = blocks.find((x) => (x.t === 'in' || x.t === 'out') && !x.v);
  if (unset) return { kind: 'unset', id: unset.id };
  const seen = new Set<string>();
  for (const x of blocks) {
    if (x.t !== 'out') continue;
    if (seen.has(x.v)) return { kind: 'twice', id: x.id, v: x.v };
    seen.add(x.v);
  }
  for (const x of blocks) {
    const pin = x.ins.findIndex((p, i) => !p.from && !pinsIn(x)[i].free);
    if (pin >= 0) return { kind: 'open', id: x.id, pin };
  }
  const fed = new Set(blocks.flatMap((x) => x.ins.flatMap((p) => (p.from ? [p.from.id] : []))));
  const idle = blocks.find((x) => x.t !== 'out' && !fed.has(x.id));
  return idle ? { kind: 'unused', id: idle.id } : null;
}
