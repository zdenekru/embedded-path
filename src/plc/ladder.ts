/**
 * Ladder diagram (LD, IEC 61131-3): the program as a tree of contacts and blocks per rung, the
 * edits the editor makes on it, a compact text form (saving, solutions, tests) and the scan cycle.
 *
 * Text form, one rung per line: `(DI1 | DO1) DI2 = DO1`
 *   DI1 NO contact   !DI1 NC contact   ^DI1 rising edge   ~DI1 falling edge
 *   ( a b | c ) parallel branches      TON:T1:3000 / TOF:T1:3000 (ms)
 *   CTU:C1:5:DI4 (preset, reset)       CTUD:C1:5:DI4:DI2 (preset, reset, count down)
 *   after `=`: DO1 coil, S:DO1 set, R:DO1 reset. `?` is a variable not chosen yet.
 */

export type ContactType = 'no' | 'nc' | 'p' | 'n';
export type CoilType = 'coil' | 'set' | 'reset';
export type BlockType = 'ton' | 'tof' | 'ctu' | 'ctud';
export type ElType = ContactType | CoilType | BlockType;

export const CONTACTS: ContactType[] = ['no', 'nc', 'p', 'n'];
export const COILS: CoilType[] = ['coil', 'set', 'reset'];
export const isContact = (x: ElType): x is ContactType => (CONTACTS as ElType[]).includes(x);
export const isCoilEl = (x: ElType): x is CoilType => (COILS as ElType[]).includes(x);
export const isTimer = (x: ElType): boolean => x === 'ton' || x === 'tof';
export const isCounter = (x: ElType): boolean => x === 'ctu' || x === 'ctud';
export const isBlock = (x: ElType): x is BlockType => isTimer(x) || isCounter(x);

export interface El {
  k: 'el';
  id: string;
  t: ElType;
  /** The variable: DI1, DO1, M1, T1.Q, C1.Q, C1.QD; a block's own instance: T1, C1. '' = not chosen yet. */
  v: string;
  /** Timers: preset time, ms. */
  ms?: number;
  /** Counters: preset value, and the variables on R and CD ('' = left open). */
  pv?: number;
  r?: string;
  cd?: string;
}
export interface Ser {
  k: 'ser';
  id: string;
  items: Node[];
}
export interface Par {
  k: 'par';
  id: string;
  items: Ser[];
}
export type Node = El | Ser | Par;

export interface Rung {
  id: string;
  logic: Ser;
  outs: El[];
}
export type Program = Rung[];

let seq = 0;
const nid = (): string => `e${++seq}`;

export const newRung = (): Rung => ({ id: nid(), logic: { k: 'ser', id: nid(), items: [] }, outs: [] });

export const INSTANCES = 4;
export const MEMORY = 8;

/** A new element; a block takes the first timer or counter the program does not use yet. */
export function newEl(t: ElType, prog: Program = [], v = ''): El {
  const el: El = { k: 'el', id: nid(), t, v };
  if (isBlock(t) && !v) {
    const p = isTimer(t) ? 'T' : 'C';
    const used = new Set(elements(prog).filter((e) => isBlock(e.t)).map((e) => e.v));
    el.v = Array.from({ length: INSTANCES }, (_, i) => `${p}${i + 1}`).find((x) => !used.has(x)) ?? `${p}1`;
  }
  if (isTimer(t)) el.ms = 1000;
  if (isCounter(t)) Object.assign(el, { pv: 3, r: '' });
  if (t === 'ctud') el.cd = '';
  return el;
}

/** Every element of the program, in the order the PLC works through them. */
export function elements(prog: Program): El[] {
  const out: El[] = [];
  const walk = (n: Node): void => {
    if (n.k === 'el') out.push(n);
    else n.items.forEach(walk);
  };
  for (const r of prog) {
    walk(r.logic);
    out.push(...r.outs);
  }
  return out;
}

export const findEl = (prog: Program, id: string): El | undefined => elements(prog).find((e) => e.id === id);
export const rungOf = (prog: Program, id: string): Rung | undefined => prog.find((r) => r.id === id || elements([r]).some((e) => e.id === id));

/* ------------------------------------------------------------------ edits */

/** Where an element can go: into a series at a position, parallel to an item of one, onto a rung's right end, or a rung of its own. */
export type Target =
  | { kind: 'ser'; ser: string; at: number }
  | { kind: 'par'; ser: string; at: number }
  | { kind: 'out'; rung: string }
  | { kind: 'rung' };

/** The series holding a node with this id, with its rung and the parallel it is a branch of. */
function findSer(prog: Program, id: string): { ser: Ser; par: Par | null } | null {
  const walk = (s: Ser, par: Par | null): { ser: Ser; par: Par | null } | null => {
    if (s.id === id) return { ser: s, par };
    for (const n of s.items) if (n.k === 'par') for (const b of n.items) {
      const f = walk(b, n);
      if (f) return f;
    }
    return null;
  };
  for (const r of prog) {
    const f = walk(r.logic, null);
    if (f) return f;
  }
  return null;
}

/** Put an element where the target says; false when it does not fit there (a coil in the logic, a contact at the right end). */
export function insert(prog: Program, el: El, to: Target): boolean {
  if (to.kind === 'rung') {
    const r = newRung();
    if (isCoilEl(el.t)) r.outs.push(el);
    else r.logic.items.push(el);
    prog.push(r);
    return true;
  }
  if (to.kind === 'out') {
    const r = prog.find((x) => x.id === to.rung);
    if (!r || !isCoilEl(el.t)) return false;
    r.outs.push(el);
    return true;
  }
  const f = findSer(prog, to.ser);
  if (!f || isCoilEl(el.t)) return false;
  if (to.kind === 'ser') {
    f.ser.items.splice(to.at, 0, el);
    return true;
  }
  const item = f.ser.items[to.at];
  if (!item) return false;
  const branch: Ser = { k: 'ser', id: nid(), items: [el] };
  if (item.k === 'par') item.items.push(branch);
  else if (f.par && f.ser.items.length === 1) f.par.items.splice(f.par.items.indexOf(f.ser) + 1, 0, branch);
  else f.ser.items[to.at] = { k: 'par', id: nid(), items: [{ k: 'ser', id: nid(), items: [item] }, branch] };
  return true;
}

/** Take an element out; a branch left empty goes with it, and a parallel of one branch becomes plain series again. */
export function remove(prog: Program, id: string): El | null {
  let got: El | null = null;
  const clean = (s: Ser): void => {
    const items: Node[] = [];
    for (const n of s.items) {
      if (n.k === 'el') {
        if (n.id === id) got = n;
        else items.push(n);
      } else if (n.k === 'par') {
        n.items.forEach(clean);
        n.items = n.items.filter((b) => b.items.length);
        if (n.items.length > 1) items.push(n);
        else if (n.items.length) items.push(...n.items[0].items);
      } else items.push(n);
    }
    s.items = items;
  };
  for (const r of prog) {
    clean(r.logic);
    const i = r.outs.findIndex((o) => o.id === id);
    if (i >= 0) got = r.outs.splice(i, 1)[0];
  }
  return got;
}

/** Every place this kind of element may go. */
export function targets(prog: Program, t: ElType): Target[] {
  const out: Target[] = [];
  const walk = (s: Ser, par: Par | null): void => {
    for (let i = 0; i <= s.items.length; i++) out.push({ kind: 'ser', ser: s.id, at: i });
    s.items.forEach((n, i) => {
      if (n.k === 'el') {
        out.push({ kind: 'par', ser: s.id, at: i });
        return;
      }
      if (n.k !== 'par') return;
      for (const b of n.items) walk(b, n);
      // A last branch of one element already offers "one more branch" under it.
      const last = n.items[n.items.length - 1];
      if (last.items.length > 1 || last.items[0]?.k !== 'el') out.push({ kind: 'par', ser: s.id, at: i });
    });
    void par;
  };
  for (const r of prog) {
    if (isCoilEl(t)) out.push({ kind: 'out', rung: r.id });
    else walk(r.logic, null);
  }
  out.push({ kind: 'rung' });
  return out;
}

/* ------------------------------------------------------------------ text form */

const MARK: Record<ContactType, string> = { no: '', nc: '!', p: '^', n: '~' };
const OUT: Record<CoilType, string> = { coil: '', set: 'S:', reset: 'R:' };

function elText(e: El): string {
  const v = e.v || '?';
  if (isContact(e.t)) return MARK[e.t] + v;
  if (isCoilEl(e.t)) return OUT[e.t] + v;
  if (isTimer(e.t)) return `${e.t.toUpperCase()}:${v}:${e.ms ?? 0}`;
  return `${e.t.toUpperCase()}:${v}:${e.pv ?? 0}:${e.r || '?'}${e.t === 'ctud' ? `:${e.cd || '?'}` : ''}`;
}

export function toText(prog: Program): string {
  const ser = (s: Ser): string => s.items.map((n) => (n.k === 'el' ? elText(n) : n.k === 'par' ? `(${n.items.map(ser).join(' | ')})` : ser(n))).join(' ');
  return prog.map((r) => `${ser(r.logic)} = ${r.outs.map(elText).join(' ')}`.trim()).join('\n');
}

/** A variable that comes or goes over the network (AtSpeed): never looks like a terminal, a memory bit or a block. */
export const NET_VAR = /^[A-Z][a-z][A-Za-z]{1,10}$/;
const VAR = /^(DI[1-4]|DO[1-4]|M[1-8]|T[1-4]\.Q|C[1-4]\.QD?|[A-Z][a-z][A-Za-z]{1,10})$/;
const COIL_VAR = /^(DO[1-4]|M[1-8]|[A-Z][a-z][A-Za-z]{1,10})$/;
export const MAX_MS = 3_600_000;
export const MAX_PV = 9999;

/** Reads a program; what it cannot read is skipped and counted, never thrown (saves from other versions). */
export function parse(text: string): { prog: Program; skipped: number } {
  let skipped = 0;
  const vr = (s: string | undefined, re = VAR): string => (s !== undefined && re.test(s) ? s : '');
  const one = (tok: string): El | null => {
    const m = /^(TON|TOF|CTU|CTUD):([^:]*):([^:]*)(?::([^:]*))?(?::([^:]*))?$/.exec(tok);
    if (m) {
      const t = m[1].toLowerCase() as BlockType;
      if (!(isTimer(t) ? /^T[1-4]$/ : /^C[1-4]$/).test(m[2]) || !/^\d+$/.test(m[3])) return null;
      const el: El = { k: 'el', id: nid(), t, v: m[2] };
      if (isTimer(t)) el.ms = Math.min(MAX_MS, Number(m[3]));
      else {
        el.pv = Math.min(MAX_PV, Number(m[3]));
        el.r = vr(m[4]);
        if (t === 'ctud') el.cd = vr(m[5]);
      }
      return el;
    }
    const t: ContactType = tok[0] === '!' ? 'nc' : tok[0] === '^' ? 'p' : tok[0] === '~' ? 'n' : 'no';
    const v = t === 'no' ? tok : tok.slice(1);
    return v === '?' || VAR.test(v) ? { k: 'el', id: nid(), t, v: v === '?' ? '' : v } : null;
  };
  const prog: Program = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const at = line.indexOf('=');
    const toks = (at < 0 ? line : line.slice(0, at)).match(/[()|]|[^\s()|]+/g) ?? [];
    let i = 0;
    const series = (depth: number): Ser => {
      const s: Ser = { k: 'ser', id: nid(), items: [] };
      while (i < toks.length && toks[i] !== ')' && toks[i] !== '|') {
        if (toks[i] === '(') {
          i++;
          const branches: Ser[] = [series(depth + 1)];
          while (toks[i] === '|') {
            i++;
            branches.push(series(depth + 1));
          }
          if (toks[i] === ')') i++;
          const full = branches.filter((b) => b.items.length);
          if (full.length > 1) s.items.push({ k: 'par', id: nid(), items: full });
          else if (full.length) s.items.push(...full[0].items);
        } else {
          const e = one(toks[i++]);
          if (e) s.items.push(e);
          else skipped++;
        }
      }
      // A stray bracket at the top: step over it.
      if (depth === 0 && i < toks.length) {
        i++;
        skipped++;
        s.items.push(...series(0).items);
      }
      return s;
    };
    const r: Rung = { id: nid(), logic: series(0), outs: [] };
    for (const tok of at < 0 ? [] : line.slice(at + 1).trim().split(/\s+/).filter(Boolean)) {
      const t: CoilType = tok.startsWith('S:') ? 'set' : tok.startsWith('R:') ? 'reset' : 'coil';
      const v = t === 'coil' ? tok : tok.slice(2);
      if (v === '?' || COIL_VAR.test(v)) r.outs.push({ k: 'el', id: nid(), t, v: v === '?' ? '' : v });
      else skipped++;
    }
    prog.push(r);
  }
  return { prog, skipped };
}

/* ------------------------------------------------------------------ the scan */

/** The PLC's cycle time here, ms. */
export const SCAN_MS = 10;

export interface Timer {
  et: number;
  q: boolean;
  was: boolean;
}
export interface Counter {
  cv: number;
  q: boolean;
  qd: boolean;
  cu: boolean;
  cd: boolean;
}

export interface PlcState {
  /** Every variable's bit: DI1…, DO1…, M1…, T1.Q…, C1.Q…, C1.QD…. */
  bits: Record<string, boolean>;
  timers: Record<string, Timer>;
  counters: Record<string, Counter>;
  /** Edge contacts: what they saw last scan. */
  seen: Record<string, boolean>;
  /** Power into and out of each node in the last scan (for the picture). */
  flow: Record<string, [boolean, boolean]>;
  scans: number;
}

export const freshPlc = (): PlcState => ({ bits: {}, timers: {}, counters: {}, seen: {}, flow: {}, scans: 0 });

/** One cycle: read the inputs, work the rungs from the top down, and leave the outputs in the bits. */
export function scan(prog: Program, st: PlcState, di: readonly boolean[], dt = SCAN_MS): void {
  for (let i = 0; i < 4; i++) st.bits[`DI${i + 1}`] = Boolean(di[i]);
  st.flow = {};
  const bit = (v: string | undefined): boolean => Boolean(v && st.bits[v]);
  const run = (n: Node, pin: boolean): boolean => {
    let out: boolean;
    // No shortcuts: every branch and block runs in every scan, with power or without.
    if (n.k === 'ser') out = n.items.reduce((p, x) => run(x, p), pin);
    else if (n.k === 'par') out = n.items.map((b) => run(b, pin)).some(Boolean);
    else out = element(n, pin);
    st.flow[n.id] = [pin, out];
    return out;
  };
  const element = (e: El, pin: boolean): boolean => {
    if (e.t === 'ton' || e.t === 'tof') {
      const T = (st.timers[e.v] ??= { et: 0, q: false, was: false });
      const pt = e.ms ?? 0;
      if (e.t === 'ton') {
        T.et = pin ? Math.min(pt, T.was ? T.et + dt : 0) : 0;
        T.q = pin && T.et >= pt;
      } else if (pin) {
        T.et = 0;
        T.q = true;
      } else if (T.q) {
        T.et = Math.min(pt, T.was ? 0 : T.et + dt);
        T.q = T.et < pt;
      }
      T.was = pin;
      st.bits[`${e.v}.Q`] = T.q;
      return T.q;
    }
    if (e.t === 'ctu' || e.t === 'ctud') {
      const C = (st.counters[e.v] ??= { cv: 0, q: false, qd: true, cu: false, cd: false });
      const down = e.t === 'ctud' && bit(e.cd);
      if (bit(e.r)) C.cv = 0;
      else {
        const up = pin && !C.cu;
        const dn = down && !C.cd;
        if (up && !dn && C.cv < MAX_PV) C.cv++;
        if (dn && !up && C.cv > 0) C.cv--;
      }
      C.cu = pin;
      C.cd = down;
      C.q = C.cv >= (e.pv ?? 0);
      C.qd = C.cv <= 0;
      st.bits[`${e.v}.Q`] = C.q;
      st.bits[`${e.v}.QD`] = C.qd;
      return C.q;
    }
    const x = bit(e.v);
    if (!e.v) return false;
    if (e.t === 'no') return pin && x;
    if (e.t === 'nc') return pin && !x;
    const was = st.seen[e.id] ?? x;
    st.seen[e.id] = x;
    return pin && (e.t === 'p' ? x && !was : !x && was);
  };
  for (const r of prog) {
    const p = run(r.logic, true);
    for (const o of r.outs) {
      st.flow[o.id] = [p, p];
      if (!o.v) continue;
      if (o.t === 'coil') st.bits[o.v] = p;
      else if (p) st.bits[o.v] = o.t === 'set';
    }
  }
  st.scans++;
}

export const outputs = (st: PlcState): boolean[] => [1, 2, 3, 4].map((i) => Boolean(st.bits[`DO${i}`]));

/* ------------------------------------------------------------------ what looks wrong */

export type Lint =
  | { kind: 'empty' }
  | { kind: 'unset'; id: string }
  | { kind: 'open'; id: string; rung: number }
  | { kind: 'always'; id: string; rung: number }
  | { kind: 'twice'; id: string; v: string; rungs: number[] }
  | { kind: 'instance'; id: string; v: string }
  | { kind: 'mixed'; id: string; v: string };

/** The first thing in the program a colleague would point at, or null. */
export function lint(prog: Program): Lint | null {
  if (!elements(prog).length) return { kind: 'empty' };
  const all = elements(prog);
  const un = all.find((e) => !e.v);
  if (un) return { kind: 'unset', id: un.id };
  for (const [i, r] of prog.entries()) {
    const inner = elements([{ ...r, outs: [] }]);
    if (r.outs.length && !inner.length) return { kind: 'always', id: r.id, rung: i + 1 };
    if (!r.outs.length && inner.length && !inner.some((e) => isBlock(e.t))) return { kind: 'open', id: r.id, rung: i + 1 };
  }
  const coils = new Map<string, number[]>();
  prog.forEach((r, i) => r.outs.forEach((o) => o.t === 'coil' && coils.set(o.v, [...(coils.get(o.v) ?? []), i + 1])));
  for (const [v, rungs] of coils) {
    if (rungs.length > 1) return { kind: 'twice', id: all.find((e) => e.t === 'coil' && e.v === v)!.id, v, rungs };
    const sr = all.find((e) => (e.t === 'set' || e.t === 'reset') && e.v === v);
    if (sr) return { kind: 'mixed', id: sr.id, v };
  }
  const seen = new Set<string>();
  for (const e of all) {
    if (!isBlock(e.t)) continue;
    if (seen.has(e.v)) return { kind: 'instance', id: e.id, v: e.v };
    seen.add(e.v);
  }
  return null;
}
