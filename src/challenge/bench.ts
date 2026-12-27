import type { HoleId } from '../circuit/breadboard';
import type { MeterMode, MeterState, ProbePos } from '../circuit/meter';
import type { Circuit, Component, FetModel, LedColor, RegModel } from '../circuit/types';
import type { SimResult } from '../sim/analyze';
import type { ScopeSettings } from '../sim/scope';
import type { TracerView } from '../sim/tracer';
import type { CursorId, ScopeCommand } from '../views/dsoDraw';
import type { ScopeCapture } from '../views/meterDraw';

/** A part as it comes out of the parts bin. */
export interface PartSpec {
  kind: Component;
  ohms?: number;
  uf?: number;
  ratedV?: number;
  film?: boolean;
  turns?: number;
  unmarked?: string;
  smd?: boolean;
  ledColor?: LedColor;
  model?: RegModel;
  fet?: FetModel;
}

/** What both circuit views draw. */
export interface BenchState {
  circuit: Circuit;
  sim: SimResult;
  selectedId: string | null;
  hoverId: string | null;
  /** The multimeter, when this challenge has one. */
  meter: MeterState | null;
  /** Measuring challenges: the views do not print currents, so only the meter tells them. */
  hideCurrents?: boolean;
  /** Single-shot oscilloscope: the last kick it caught. */
  capture?: ScopeCapture | null;
  /** Oscilloscope on DC, rolling: the last few seconds of the probe voltage, `t` in seconds up to `now`. */
  roll?: { now: number; points: { t: number; v: number }[] } | null;
  /** The bench oscilloscope's settings as they act now (AUTO already applied). */
  scope?: ScopeSettings | null;
  /** The curve tracer's screen, when it is on the desk. */
  tracer?: TracerView | null;
  /** An oscilloscope (simple, single-shot or bench) is on the desk instead of the multimeter. */
  scopeOnDesk?: boolean;
  /** The Bode plotter, when it is on the desk: what it has logged, and where the generator is now. */
  bode?: { points: ReadonlyMap<number, number>; hz: number; gain: number | null } | null;
}

/** What the views can ask the workbench to do. */
export interface BenchActions {
  addPart(spec: PartSpec, legs: [HoleId, HoleId]): void;
  /** Flip a slide switch. */
  toggleSwitch(id: string): void;
  /** Press (down) or release a push button. */
  pressButton(id: string, down: boolean): void;
  addWire(a: HoleId, b: HoleId): void;
  moveLegs(id: string, legs: [HoleId, HoleId]): void;
  select(id: string | null): void;
  hover(id: string | null): void;
  setMeterMode(mode: MeterMode): void;
  moveProbe(which: 'red' | 'black', pos: ProbePos): void;
  /** The bench scope: a button on its panel. */
  scopeCommand(cmd: ScopeCommand): void;
  /** The bench scope: put a cursor here (divisions: x from the left, y above the middle). */
  moveCursor(id: CursorId, at: number): void;
  /** The microcontroller board: its USB-C cable, its RESET button. */
  mcu(cmd: 'usb' | 'reset'): void;
  /** Short message for the player, e.g. why a drop did not work. */
  notify(text: string): void;
}
