/** A PLC with a program, wired to a machine: the running level uses one, and the goals play scenes on another. */

import { SCAN_MS, freshPlc, outputs, scan, type PlcState, type Program } from './ladder';
import type { Plant, PlantState } from './plants';
import { StRun, type StErr, type StProgram } from './st';

/** The analog terminals work in volts, 0–10 V in 4096 steps (12 bits). */
const adc = (v: number): number => Math.round((Math.min(10, Math.max(0, Number.isFinite(v) ? v : 0)) / 10) * 4095) / 409.5;

export class Rig {
  /** A ladder program's bits, timers and counters. */
  plc: PlcState = freshPlc();
  /** Structured Text: the program at work. Null with a ladder. */
  st: StRun | null = null;
  m: PlantState;
  run = true;
  /** Time since the start, ms. */
  now = 0;

  private ladder: Program = [];

  constructor(readonly plant: Plant, prog: Program | StProgram) {
    this.m = plant.fresh();
    this.prog = prog;
  }

  get prog(): Program | StProgram {
    return this.st?.program ?? this.ladder;
  }
  /** Another program, also while it runs: what both of them know keeps its value. */
  set prog(p: Program | StProgram) {
    if (Array.isArray(p)) {
      this.ladder = p;
      this.st = null;
    } else if (this.st) this.st.swap(p);
    else this.st = new StRun(p);
  }

  /** A rig for a goal's scene: the PLC has been in RUN for a moment before anyone touches the machine. */
  static scene(plant: Plant, prog: Program | StProgram): Rig {
    return new Rig(plant, prog).wait(50);
  }

  /** The outputs as they are at the terminals: all off in STOP. */
  get out(): boolean[] {
    return this.run ? this.st?.out ?? outputs(this.plc) : [false, false, false, false];
  }
  /** Volts on AO1. */
  get ao(): number {
    return this.run && this.st ? adc(this.st.ao) : 0;
  }
  /** Volts on AI1. */
  get ai(): number {
    return adc(this.plant.ai?.(this.m) ?? 0);
  }
  get di(): boolean[] {
    return this.plant.read(this.m);
  }
  /** Output n (1–4). */
  on(n: number): boolean {
    return this.out[n - 1];
  }

  /** One scan of the PLC, then the machine moves on by as much. */
  tick(): void {
    if (this.run) {
      if (this.st) this.st.scan(this.di, this.ai, SCAN_MS);
      else scan(this.ladder, this.plc, this.di);
    }
    this.plant.step(this.m, this.out, SCAN_MS, this.ao);
    this.now += SCAN_MS;
  }

  /** STOP → RUN starts with everything cleared, like a PLC after power-up. */
  setRun(on: boolean): void {
    if (on && !this.run) {
      this.plc = freshPlc();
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
