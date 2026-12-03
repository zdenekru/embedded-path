import type { HoleId } from '../circuit/breadboard';
import type { MeterMode, MeterState, ProbePos } from '../circuit/meter';
import type { Circuit, Component } from '../circuit/types';
import type { SimResult } from '../sim/analyze';

/** What both circuit views draw. */
export interface BenchState {
  circuit: Circuit;
  sim: SimResult;
  selectedId: string | null;
  hoverId: string | null;
  /** The multimeter, when this challenge has one. */
  meter: MeterState | null;
}

/** What the views can ask the workbench to do. */
export interface BenchActions {
  addPart(kind: Component, legs: [HoleId, HoleId], ohms?: number, unmarked?: string): void;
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
