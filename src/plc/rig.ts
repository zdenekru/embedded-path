/** A PLC with a program, wired to a machine: the running level uses one, and the goals play scenes on another. */

import { SCAN_MS, freshPlc, outputs, scan, type PlcState, type Program } from './ladder';
import type { Plant, PlantState } from './plants';

export class Rig {
  plc: PlcState = freshPlc();
  m: PlantState;
  run = true;
  /** Time since the start, ms. */
  now = 0;

  constructor(readonly plant: Plant, public prog: Program) {
    this.m = plant.fresh();
  }

  /** A rig for a goal's scene: the PLC has been in RUN for a moment before anyone touches the machine. */
  static scene(plant: Plant, prog: Program): Rig {
    return new Rig(plant, prog).wait(50);
  }

  /** The outputs as they are at the terminals: all off in STOP. */
  get out(): boolean[] {
    return this.run ? outputs(this.plc) : [false, false, false, false];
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
    if (this.run) scan(this.prog, this.plc, this.di);
    this.plant.step(this.m, this.out, SCAN_MS);
    this.now += SCAN_MS;
  }

  /** STOP → RUN starts with everything cleared, like a PLC after power-up. */
  setRun(on: boolean): void {
    if (on && !this.run) this.plc = freshPlc();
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
  get fault(): string | null {
    return this.plant.fault?.(this.m) ?? null;
  }
}
