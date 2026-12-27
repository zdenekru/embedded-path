import type { HoleId } from '../circuit/breadboard';
import type { MeterState } from '../circuit/meter';
import type { Circuit, Part } from '../circuit/types';
import { McuDesk } from '../mcu/desk';
import { freshBoard } from '../mcu/uno';
import { coilKey, isCoil, rememberGates, rememberTimers, simulate, type SimResult } from '../sim/analyze';
import { newBodeLog, recordBode } from '../sim/bode';
import { effectiveScope, type ScopeSettings } from '../sim/scope';
import { newTracer, tracerView, type TracerSettings, type TracerView } from '../sim/tracer';
import type { ChallengeDef, GoalCtx } from './challenges';

/** Test helpers only (imported by *.test.ts, never by the game). */

/**
 * A bench like the challenge screen's: the clock, capacitors keeping their charge, coils their
 * current, latched and held goals.
 */
export class Bench {
  readonly circuit: Circuit;
  clock = 0;
  sim!: SimResult;
  readonly latched = new Set<string>();
  private readonly since = new Map<string, number>();
  /** The bench scope's knobs (AUTO applied when goals look), when the test puts one on the desk. */
  scope: ScopeSettings | null = null;
  /** The curve tracer's HOLD and −I, when the challenge has one. */
  readonly tracer: TracerSettings = newTracer();
  /** The Bode plotter's log, when the challenge has one. */
  readonly bode = newBodeLog();
  /** The microcontroller board's program, when the challenge has the board. */
  readonly desk: McuDesk | null = null;
  constructor(
    readonly def: ChallengeDef,
    parts: Part[],
    readonly meter: MeterState | null = null,
  ) {
    this.circuit = { battery: { ...def.battery }, parts, ...(def.mcu ? { mcu: freshBoard() } : {}) };
    if (def.mcu) this.desk = new McuDesk(this.circuit, () => this.solve(1e-4));
    this.step(1e-4);
  }
  part(id: string): Part {
    return this.circuit.parts.find((p) => p.id === id)!;
  }
  /** One moment, dt seconds on. */
  step(dt: number): void {
    this.solve(dt);
    this.goals();
  }
  private solve(dt: number): void {
    this.sim = simulate(this.circuit, this.meter, dt, this.sim);
    if (this.def.bode) recordBode(this.bode, this.circuit, this.sim);
    for (const p of this.circuit.parts) {
      if (p.kind === 'capacitor') p.vC = p.burnt ? 0 : (this.sim.caps.get(p.id) ?? 0);
      if (isCoil(p)) p.coilA = this.sim.current.get(coilKey(p)) ?? 0;
    }
    rememberGates(this.circuit.parts, this.sim);
    for (const id of this.sim.newlyBurnt) this.part(id).burnt = true;
    rememberTimers(this.circuit.parts, this.sim.timers, this.clock);
    this.desk?.after(this.sim);
  }
  /** Let `seconds` pass at 30 updates a second. */
  run(seconds: number): this {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 30) {
      this.clock += 1 / 30;
      this.desk?.advance(1000 / 30);
      this.step(1 / 30);
    }
    return this;
  }
  /** Change something (a switch, a probe): an instant. */
  act(fn: () => void): this {
    fn();
    this.step(1e-4);
    return this;
  }
  /** The curve tracer's screen now. */
  tracerView(): TracerView | null {
    const t = this.def.tracer;
    return this.def.instrument === 'tracer' && t ? tracerView(this.circuit, this.meter, this.tracer, t.range, t.targets) : null;
  }
  /** Press HOLD: keep what the tracer shows now. */
  hold(): this {
    this.tracer.held = this.tracerView()?.live ?? null;
    this.goals();
    return this;
  }
  /** Press −I. */
  flip(): this {
    this.tracer.flip = !this.tracer.flip;
    this.goals();
    return this;
  }
  ctx(): GoalCtx {
    const scope = this.scope ? effectiveScope(this.scope, this.sim.scope, this.circuit.battery.ac?.hz) : null;
    return { sim: this.sim, circuit: this.circuit, meter: this.meter, reading: this.sim.meter, burntCount: 0, latched: this.latched, scope, tracer: this.tracerView(), bode: this.def.bode ? this.bode.points : null, mcu: this.desk?.view() ?? null };
  }
  goals(): Record<string, boolean> {
    const ctx = this.ctx();
    return Object.fromEntries(
      this.def.goals.map((g) => {
        if (this.latched.has(g.id)) return [g.id, true];
        let met = g.met(ctx);
        if (g.holdS) {
          if (!met) this.since.delete(g.id);
          else {
            if (!this.since.has(g.id)) this.since.set(g.id, this.clock);
            met = this.clock - this.since.get(g.id)! >= g.holdS - 1e-6;
          }
        }
        if (met && g.latch) this.latched.add(g.id);
        return [g.id, met];
      }),
    );
  }
  done(): boolean {
    return Object.values(this.goals()).every(Boolean);
  }
}


export const wire = (id: string, a: HoleId, b: HoleId): Part => ({ id, kind: 'wire', label: id, legs: [a, b] });
