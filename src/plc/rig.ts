/** A PLC with a program, wired to a machine: the running level uses one, and the goals play scenes on another. */

import { FbdRun, type FbdProgram } from './fbd';
import { SCAN_MS, freshPlc, outputs, scan, type PlcState, type Program } from './ladder';
import { WRITABLE } from '../net/devices';
import type { MapRow } from '../net/net';
import { tableRows, type Plant, type PlantState } from './plants';
import { StRun, type StErr, type StProgram } from './st';

/** A program in any of the languages. */
export type AnyProgram = Program | StProgram | FbdProgram;

/** The analog terminals work in volts, 0–10 V in 4096 steps (12 bits). */
const adc = (v: number): number => Math.round((Math.min(10, Math.max(0, Number.isFinite(v) ? v : 0)) / 10) * 4095) / 409.5;

/** The wiring between the PLC and the machine, as it is in the player's cabinet. */
export interface Link {
  /** The PLC has its 24 V. */
  on: boolean;
  /** What its inputs really see, and which of the machine's loads really run. */
  di: boolean[];
  out: boolean[];
  /** Whether the 0–10 V wires arrive. */
  ai: boolean;
  ao: boolean;
  /** The lines of the PLC's table whose device answers, by variable. */
  net?: Record<string, MapRow>;
}

/** How often the PLC goes through its table, ms. */
export const POLL_MS = 100;

export class Rig {
  /** Left out: wired as it should be (a goal's scene). */
  link: Link | null = null;
  /** A ladder program's bits, timers and counters. */
  plc: PlcState = freshPlc();
  /** Structured Text: the program at work. Null in another language. */
  st: StRun | null = null;
  /** Function blocks: the program at work. */
  fbd: FbdRun | null = null;
  m: PlantState;
  run = true;
  /** Time since the start, ms. */
  now = 0;

  private ladder: Program = [];
  private pollAt = 0;

  constructor(readonly plant: Plant, prog: AnyProgram) {
    this.m = plant.fresh();
    this.prog = prog;
  }

  get prog(): AnyProgram {
    return this.st?.program ?? this.fbd?.program ?? this.ladder;
  }
  /** Another program, also while it runs: what both of them know keeps its value. */
  set prog(p: AnyProgram) {
    if (Array.isArray(p)) {
      this.ladder = p;
      this.st = this.fbd = null;
    } else if (p.lang === 'fbd') {
      this.st = null;
      if (this.fbd) this.fbd.swap(p);
      else this.fbd = new FbdRun(p);
    } else if (this.st) this.st.swap(p);
    else this.st = new StRun(p);
  }

  /** A rig for a goal's scene: the PLC has been in RUN for a moment before anyone touches the machine. */
  static scene(plant: Plant, prog: AnyProgram): Rig {
    return new Rig(plant, prog).wait(50);
  }

  /** The program is at work: in RUN, and the PLC has power. */
  get live(): boolean {
    return this.run && (this.link?.on ?? true);
  }
  /** The outputs as they are at the terminals: all off in STOP. */
  get out(): boolean[] {
    return this.live ? this.st?.out ?? this.fbd?.out ?? outputs(this.plc) : [false, false, false, false];
  }
  /** Volts on AO1. */
  get ao(): number {
    return this.live ? adc(this.st?.ao ?? this.fbd?.ao ?? 0) : 0;
  }
  /** Volts on AI1. */
  get ai(): number {
    return this.link && !this.link.ai ? 0 : adc(this.plant.ai?.(this.m) ?? 0);
  }
  get di(): boolean[] {
    return this.link?.di ?? this.plant.read(this.m);
  }
  /** What reaches the machine of the outputs, and of AO1. */
  get works(): boolean[] {
    return this.link?.out ?? this.out;
  }
  get volts(): number {
    return this.link && !this.link.ao ? 0 : this.ao;
  }
  /** Output n (1–4). */
  on(n: number): boolean {
    return this.out[n - 1];
  }

  /** A network variable of the program, by its name. */
  bit(v: string): boolean {
    return Boolean(this.st ? this.st.net[v.toLowerCase()] : this.fbd ? this.fbd.net[v] : this.plc.bits[v]);
  }
  private setBit(v: string, on: boolean): void {
    if (this.st) this.st.net[v.toLowerCase()] = on;
    else if (this.fbd) this.fbd.net[v] = on;
    else this.plc.bits[v] = on;
  }
  /** Goes through the table one way: read before the scan, written after it. A line that gets no answer leaves everything as it was. */
  private poll(dir: 'in' | 'out'): void {
    const { net } = this.plant;
    for (const v of net ? tableRows(net) : []) {
      if ((v.dir === 'in') !== (dir === 'in')) continue;
      const row = this.link?.net ? this.link.net[v.v] : v;
      const heard = Boolean(row) && !net!.silent?.(this.m, row!.node);
      if (v.link) this.setBit(v.v, heard);
      if (!row || !heard) continue;
      net!.hear?.(this.m, row.node);
      if (v.link) continue;
      const regs = net!.regs(this.m, row.node);
      if (dir === 'in') {
        const x = regs.get(row.addr);
        if (x !== undefined) this.setBit(v.v, Boolean((x >> row.bit) & 1));
      } else {
        const value = v.dir === 'set' || this.bit(v.v) ? row.on : 0;
        const range = WRITABLE[net!.models[row.node]]?.[row.addr];
        if (range && value >= range[0] && value <= range[1]) net!.write(this.m, row.node, row.addr, value);
      }
    }
  }

  /** One scan of the PLC, then the machine moves on by as much. */
  tick(): void {
    if (this.live) {
      const due = this.now >= this.pollAt;
      if (due) {
        this.pollAt = this.now + POLL_MS;
        this.poll('in');
      }
      if (this.st) this.st.scan(this.di, this.ai, SCAN_MS);
      else if (this.fbd) this.fbd.scan(this.di, this.ai, SCAN_MS);
      else scan(this.ladder, this.plc, this.di);
      if (due) this.poll('out');
    }
    this.plant.step(this.m, this.works, SCAN_MS, this.volts);
    this.now += SCAN_MS;
  }

  /** STOP → RUN starts with everything cleared, like a PLC after power-up. */
  setRun(on: boolean): void {
    if (on && !this.run) {
      this.pollAt = this.now;
      this.plc = freshPlc();
      if (this.fbd) this.fbd = new FbdRun(this.fbd.program);
      if (this.st) {
        const watched = this.st.watched;
        this.st = new StRun(this.st.program);
        if (watched) this.st.watch();
      }
    }
    this.run = on;
  }

  /* ---- for scenes ---- */

  set(key: string, on: boolean | number): this {
    this.m[key] = Number(on);
    return this;
  }
  wait(ms: number): this {
    for (let k = 0; k < ms; k += SCAN_MS) this.tick();
    return this;
  }
  /** Hold a button for a moment and let go. */
  tap(key: string, ms = 200): this {
    return this.set(key, 1).wait(ms).set(key, 0).wait(50);
  }
  /** Runs until it is so; false if it does not come within the time. */
  until(f: (r: Rig) => boolean, ms: number): boolean {
    for (let k = 0; k <= ms; k += SCAN_MS) {
      if (f(this)) return true;
      this.tick();
    }
    return false;
  }
  /** Runs for a time; true if it was so all along. */
  always(f: (r: Rig) => boolean, ms: number): boolean {
    for (let k = 0; k < ms; k += SCAN_MS) {
      this.tick();
      if (!f(this)) return false;
    }
    return true;
  }
  /** What stopped the program itself (Structured Text only). */
  get crash(): StErr | null {
    return this.st?.fault ?? null;
  }
  get fault(): string | null {
    return this.plant.fault?.(this.m) ?? null;
  }
}
