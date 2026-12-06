import type { HoleId } from '../circuit/breadboard';
import type { MeterMode, MeterState, ProbePos } from '../circuit/meter';
import type { Circuit, Component, LedColor } from '../circuit/types';
import type { SimResult } from '../sim/analyze';
import type { ScopeCapture } from '../views/meterDraw';

/** A part as it comes out of the parts bin. */
export interface PartSpec {
  kind: Component;
  ohms?: number;
  uf?: number;
  unmarked?: string;
  ledColor?: LedColor;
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
  /** Short message for the player, e.g. why a drop did not work. */
  notify(text: string): void;
}
