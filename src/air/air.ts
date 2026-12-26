/**
 * The air bench: pneumatic parts joined with hoses, and what the air in them does. Every chamber of
 * a cylinder holds an amount of air; valves, hoses and flow controls let it through more or less
 * easily; pressure times area moves the piston. Pressures are in bar above the room's.
 */

import { t } from '../i18n';

export type AirType = 'unit' | 'button' | 'lever' | 'sol' | 'single' | 'double' | 'flow';

export interface AirPart {
  id: string;
  type: AirType;
  x: number;
  y: number;
}
/** A hose between two ports, `part.port`. */
export interface Hose {
  a: string;
  b: string;
}
/** What the player has done: the hoses, the regulator (key `bar`) and the screws of the flow controls (by part, 0–10 turns). */
export interface AirState {
  hoses: Hose[];
  set: Record<string, number>;
}

export interface AirProduct {
  name: string;
  what: string;
  /** The real product: type and part number; `ds`: its data sheet. */
  items: { pn: string; ds: string }[];
  /** Valves worked by a pilot need this much pressure on port 1 to move at all, bar. */
  pilot?: number;
}

const DS = (n: number): string => `https://www.ias-components.com/documentation/${n}.pdf`;
/** All of them Festo; the numbers used in the simulation are those of the data sheets. */
export const PRODUCTS: Record<AirType, AirProduct> = {
  unit: { name: t('Service unit', 'Jednotka na úpravu vzduchu'), what: t('shut-off valve that lets the air out again, filter and regulator with a gauge', 'uzavírací ventil s odvzdušněním, filtr a regulátor s manometrem'), items: [{ pn: 'Festo MS4-EM1-1/4-S', ds: DS(541259) }, { pn: 'Festo MS4-LFR-1/4-D7-ERM-AS', ds: DS(529156) }] },
  button: { name: t('Push-button valve 3/2', 'Tlačítkový ventil 3/2'), what: t('normally closed, spring return; needs 3.5 bar', 'v klidu zavřený, vrací ho pružina; potřebuje 3.5 bar'), items: [{ pn: 'Festo VHEF-PTC-M32-M-G18', ds: DS(5299705) }], pilot: 3.5 },
  lever: { name: t('Hand lever valve 5/2', 'Ruční pákový ventil 5/2'), what: t('stays where you leave it', 'zůstane, kde ho necháš'), items: [{ pn: 'Festo VHEF-HS-B52-G18', ds: DS(4165863) }] },
  sol: { name: t('Solenoid valve 5/2, one coil', 'Elektroventil 5/2, jedna cívka'), what: t('24 V DC, 2.4 W, returns by itself; needs 1.5 bar', '24 V DC, 2.4 W, vrací se sám; potřebuje 1.5 bar'), items: [{ pn: 'Festo VUVS-LK20-M52-AD-G18-1C1-S', ds: DS(8043214) }], pilot: 1.5 },
  single: { name: t('Single-acting cylinder', 'Jednočinný válec'), what: t('piston 25 mm, stroke 50 mm, 271 N at 6 bar; a spring pulls it back', 'píst 25 mm, zdvih 50 mm, 271 N při 6 bar; zpátky ho táhne pružina'), items: [{ pn: 'Festo ESNU-25-50-P-A', ds: DS(19271) }] },
  double: { name: t('Double-acting cylinder', 'Dvojčinný válec'), what: t('piston 25 mm, stroke 100 mm; at 6 bar 294 N out, 247 N in', 'píst 25 mm, zdvih 100 mm; při 6 bar 294 N ven, 247 N dovnitř'), items: [{ pn: 'Festo DSNU-25-100-PPV-A', ds: DS(19248) }] },
  flow: { name: t('One-way flow control valve', 'Škrticí ventil se zpětným ventilem'), what: t('throttles the air coming out of the cylinder; going in it is free', 'škrtí vzduch, který jde z válce ven; dovnitř ho pouští volně'), items: [{ pn: 'Festo GRLA-1/8-QS-6-D', ds: DS(193144) }] },
};
export const HOSE_PRODUCT = { pn: 'Festo PUN-6X1-BL', ds: DS(159664) };
export const MUFFLER_PRODUCT = { pn: 'Festo U-1/8', ds: DS(2307) };

/* ------------------------------------------------------------------ ports */

export interface AirPort {
  key: string;
  part: AirPart;
  name: string;
  x: number;
  y: number;
  /** Which way a hose leaves it. */
  dir: 'up' | 'down' | 'right';
}
const PORTS: Record<AirType, [name: string, x: number, y: number, dir: AirPort['dir']][]> = {
  unit: [['2', 124, 34, 'right']],
  button: [['2', 68, 0, 'up'], ['1', 68, 60, 'down'], ['3', 112, 60, 'down']],
  lever: [['4', 68, 0, 'up'], ['2', 112, 0, 'up'], ['5', 54, 60, 'down'], ['1', 90, 60, 'down'], ['3', 126, 60, 'down']],
  sol: [['4', 68, 0, 'up'], ['2', 112, 0, 'up'], ['5', 54, 60, 'down'], ['1', 90, 60, 'down'], ['3', 126, 60, 'down']],
  single: [['A', 24, 50, 'down']],
  double: [['A', 24, 50, 'down'], ['B', 206, 50, 'down']],
  flow: [['2', 20, 0, 'up'], ['1', 20, 44, 'down']],
};
export const portsOf = (p: AirPart): AirPort[] => PORTS[p.type].map(([name, x, y, dir]) => ({ key: `${p.id}.${name}`, part: p, name, x: p.x + x, y: p.y + y, dir }));
export const isValve = (k: AirType): boolean => k === 'button' || k === 'lever' || k === 'sol';
export const isCylinder = (k: AirType): boolean => k === 'single' || k === 'double';
/** Ports with a silencer in them: air may leave there. */
export const isExhaust = (p: AirPart, name: string): boolean => isValve(p.type) && (name === '3' || name === '5');

/** One hose per port. A new one replaces what was there. */
export function joinHose(st: AirState, a: string, b: string): boolean {
  if (a === b) return false;
  st.hoses = st.hoses.filter((q) => ![q.a, q.b].some((k) => k === a || k === b));
  st.hoses.push({ a, b });
  return true;
}
export const sameHose = (q: Hose, a: string, b: string): boolean => (q.a === a && q.b === b) || (q.a === b && q.b === a);

/** A saved bench, made to fit the parts that are there now. */
export function readAir(raw: unknown, parts: AirPart[], start: AirState): AirState | null {
  const r = raw as Partial<AirState> | null;
  if (!r || !Array.isArray(r.hoses) || typeof r.set !== 'object' || !r.set) return null;
  const ports = new Set(parts.flatMap(portsOf).map((p) => p.key));
  const st: AirState = { hoses: [], set: { ...start.set } };
  for (const q of r.hoses) if (q && ports.has(q.a) && ports.has(q.b)) joinHose(st, q.a, q.b);
  for (const k of Object.keys(st.set)) if (Number.isFinite(r.set[k])) st.set[k] = Math.min(k === 'bar' ? 8 : 10, Math.max(0, r.set[k]));
  return st;
}

/* ------------------------------------------------------------------ the air */

const AREA = (Math.PI * 0.025 ** 2) / 4;
const RING = AREA - (Math.PI * 0.01 ** 2) / 4;
const STROKE: Record<'single' | 'double', number> = { single: 0.05, double: 0.1 };
/** Air left in a chamber and its port with the piston against the end, m³. */
const DEAD = 8e-6;
/** How easily air gets through, m³·bar/s per bar. */
const G_VALVE = 1.5e-3;
const G_HOSE = 3e-3;
const G_FLOW = 1.7e-4;
/** The other way through a flow control, past its check valve. */
const G_CHECK = 1.5e-3;
const FRICTION = 8;
const DT = 1;

export interface CylState {
  /** 0 = in, 1 = out. */
  x: number;
  /** Amount of air on both sides, bar·m³ (absolute). */
  n: [number, number];
  /** Pressure on both sides, bar. */
  p: [number, number];
  /** What it pushes with against what stands in its way, N. */
  push: number;
}
/** Something the rod runs into: at which part of the stroke. */
export interface Block {
  cyl: string;
  at: number;
}

interface Edge {
  a: number;
  b: number;
  g: number;
  /** For a flow control: how much gets through from b to a. */
  back?: number;
}

export class AirRig {
  /** The shut-off valve of the service unit. */
  air = false;
  /** What is worked by hand or has 24 V: a valve's id (button held, lever over), a coil `id.14`. */
  on: Record<string, boolean> = {};
  /** Where each valve's spool is: true = 14 (1 → 4). */
  pos: Record<string, boolean> = {};
  cyl: Record<string, CylState> = {};
  now = 0;
  /** The rod has been right out, and after that right in again (by the player's own hand). */
  seen = { out: false, back: false };

  private nodes = new Map<string, number>();
  private p: number[] = [];
  private fixed: boolean[] = [];
  private edges: Edge[] = [];
  private near: Edge[][] = [];
  private hosed = new Set<string>();
  private built = '';

  constructor(readonly parts: AirPart[], public st: AirState, readonly block?: Block) {
    for (const x of parts) {
      if (isCylinder(x.type)) this.cyl[x.id] = { x: 0, n: [DEAD, DEAD], p: [0, 0], push: 0 };
      if (isValve(x.type)) this.pos[x.id] = false;
    }
  }

  private node(k: string): number {
    let i = this.nodes.get(k);
    if (i === undefined) {
      i = this.p.length;
      this.nodes.set(k, i);
      this.p.push(0);
      this.fixed.push(false);
    }
    return i;
  }

  /** Ports joined inside a valve, as its spool is. */
  private ways(x: AirPart): [string, string][] {
    const over = this.pos[x.id];
    if (x.type === 'button') return over ? [['1', '2']] : [['2', '3']];
    return over ? [['1', '4'], ['2', '3']] : [['1', '2'], ['4', '5']];
  }

  private build(): void {
    const key = JSON.stringify([this.st, this.air, this.pos]);
    if (key === this.built) return;
    this.built = key;
    this.edges = [];
    this.hosed = new Set(this.st.hoses.flatMap((q) => [q.a, q.b]));
    const room = this.node('room');
    const supply = this.node('supply');
    this.fixed[room] = this.fixed[supply] = true;
    this.p[supply] = this.st.set.bar;
    const join = (a: string, b: string, g: number, back?: number): void => void this.edges.push({ a: this.node(a), b: this.node(b), g, back });
    for (const q of this.st.hoses) join(q.a, q.b, G_HOSE);
    for (const x of this.parts) {
      if (x.type === 'unit') join(`${x.id}.2`, this.air ? 'supply' : 'room', G_HOSE);
      if (isValve(x.type)) for (const [a, b] of this.ways(x)) join(`${x.id}.${a}`, `${x.id}.${b}`, G_VALVE);
      // Screwed in tight it still lets a little through; the last turns count for less.
      if (x.type === 'flow') join(`${x.id}.1`, `${x.id}.2`, G_CHECK, 1e-7 + G_FLOW * ((this.st.set[x.id] ?? 10) / 10) ** 2);
      if (isCylinder(x.type)) {
        join(`${x.id}.A`, `${x.id}/0`, G_HOSE);
        if (x.type === 'double') join(`${x.id}.B`, `${x.id}/1`, G_HOSE);
        this.fixed[this.node(`${x.id}/0`)] = this.fixed[this.node(`${x.id}/1`)] = true;
      }
      // The coupling of the service unit shuts itself when no hose is in it.
      for (const q of portsOf(x)) if (!this.hosed.has(q.key) && x.type !== 'unit') join(q.key, 'room', G_VALVE);
    }
    this.near = this.p.map((_, i) => this.edges.filter((e) => e.a === i || e.b === i));
  }

  private easy(e: Edge): number {
    return e.back !== undefined && this.p[e.b] > this.p[e.a] ? e.back : e.g;
  }

  /** The pressure at a port, bar. */
  at(port: string): number {
    this.build();
    return this.p[this.nodes.get(port) ?? 0];
  }

  private step(): void {
    this.build();
    // Every place without a volume of its own takes the pressure at which as much flows in as out.
    for (let k = 0; k < 14; k++) {
      for (let i = 0; i < this.p.length; i++) {
        if (this.fixed[i]) continue;
        let sum = 0;
        let flow = 0;
        for (const e of this.near[i]) {
          const g = this.easy(e);
          sum += g;
          flow += g * this.p[e.a === i ? e.b : e.a];
        }
        this.p[i] = sum ? flow / sum : 0;
      }
    }
    const s = DT / 1000;
    for (const x of this.parts) {
      const c = this.cyl[x.id];
      if (!c) continue;
      const L = STROKE[x.type as 'single' | 'double'];
      for (const side of [0, 1] as const) {
        if (side === 1 && x.type === 'single') continue;
        const i = this.nodes.get(`${x.id}/${side}`)!;
        for (const e of this.near[i]) c.n[side] += this.easy(e) * (this.p[e.a === i ? e.b : e.a] - this.p[i]) * s;
      }
      const press = (): void => {
        c.p[0] = Math.max(0, c.n[0] / (DEAD + AREA * L * c.x) - 1);
        c.p[1] = x.type === 'single' ? 0 : Math.max(0, c.n[1] / (DEAD + RING * L * (1 - c.x)) - 1);
      };
      press();
      // The spring of the single-acting one: 23.5 N less at the end of the stroke (294.5 − 271 N).
      const spring = x.type === 'single' ? 15 + 8.5 * c.x : 0;
      const force = (c.p[0] * AREA - c.p[1] * RING) * 1e5 - spring;
      const free = Math.sign(force) * Math.max(0, Math.abs(force) - FRICTION);
      const end = this.block?.cyl === x.id ? this.block.at : 1;
      const v = Math.min(0.35, Math.max(-0.35, free / 100));
      const to = c.x + (v * s) / L;
      c.push = to >= end && end < 1 ? Math.max(0, force) : 0;
      c.x = Math.min(end, Math.max(0, to));
      press();
      for (const side of [0, 1] as const) this.p[this.nodes.get(`${x.id}/${side}`)!] = c.p[side];
      if (c.x > 0.98 * end) this.seen.out = true;
      else if (c.x < 0.02 && this.seen.out) this.seen.back = true;
    }
    for (const x of this.parts) {
      if (!isValve(x.type)) continue;
      // Once over it holds with less: the pressure dips while the cylinder fills.
      if (this.at(`${x.id}.1`) < (PRODUCTS[x.type].pilot ?? 0) * (this.pos[x.id] ? 0.6 : 1)) {
        // No pressure to move the spool with: what returns by itself is at rest, a lever stays.
        if (x.type === 'button' || x.type === 'sol') this.pos[x.id] = false;
        continue;
      }
      if (x.type === 'button' || x.type === 'lever') this.pos[x.id] = Boolean(this.on[x.id]);
      else this.pos[x.id] = Boolean(this.on[`${x.id}.14`]);
    }
    this.now += DT;
  }

  /** Where air from the service unit blows straight out: a port with no hose, or an exhaust. Null: nowhere. */
  leak(): string | null {
    this.build();
    if (!this.air) return null;
    const seen = new Set<number>([this.node('supply')]);
    const todo = [...seen];
    const room = this.node('room');
    while (todo.length) {
      const i = todo.pop()!;
      for (const e of this.near[i]) {
        const j = e.a === i ? e.b : e.a;
        if (j === room) return [...this.nodes].find(([, n]) => n === i)![0];
        // A cylinder ends the way: the piston seals it.
        if (seen.has(j) || this.fixed[j]) continue;
        seen.add(j);
        todo.push(j);
      }
    }
    return null;
  }

  /* ---- working it ---- */

  set(key: string, on: boolean): this {
    this.on[key] = on;
    return this;
  }
  wait(ms: number): this {
    for (let k = 0; k < ms; k += DT) this.step();
    return this;
  }
  /** Runs until it is so and returns after how many ms; Infinity if it does not come in time. */
  time(f: (r: AirRig) => boolean, ms: number): number {
    for (let k = 0; k <= ms; k += DT) {
      if (f(this)) return k;
      this.step();
    }
    return Infinity;
  }
  always(f: (r: AirRig) => boolean, ms: number): boolean {
    for (let k = 0; k < ms; k += DT) {
      this.step();
      if (!f(this)) return false;
    }
    return true;
  }
  out(id = '1A1'): boolean {
    return this.cyl[id].x > 0.98 * (this.block?.cyl === id ? this.block.at : 1);
  }
  in(id = '1A1'): boolean {
    return this.cyl[id].x < 0.02;
  }
}
