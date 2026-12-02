import type { HoleId } from '../circuit/breadboard';
import type { Circuit, PartKind } from '../circuit/types';
import type { SimResult } from '../sim/analyze';

/** What both circuit views draw. */
export interface BenchState {
  circuit: Circuit;
  sim: SimResult;
  selectedId: string | null;
  hoverId: string | null;
}

/** What the views can ask the workbench to do. */
export interface BenchActions {
  addPart(kind: Exclude<PartKind, 'wire'>, legs: [HoleId, HoleId], ohms?: number): void;
  addWire(a: HoleId, b: HoleId): void;
  moveLegs(id: string, legs: [HoleId, HoleId]): void;
  select(id: string | null): void;
  hover(id: string | null): void;
  /** Short message for the player, e.g. why a drop did not work. */
  notify(text: string): void;
}
