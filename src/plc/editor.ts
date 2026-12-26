/** What the PLC screen asks of the editor of a language: ladder (ladderEditor.ts), Structured Text (stEditor.ts) or function blocks (fbdEditor.ts). */

import type { FbdProgram } from './fbd';
import type { Program } from './ladder';
import type { PlcChallengeDef } from './plcChallenges';
import type { Rig } from './rig';
import type { StProgram, Word } from './st';

export interface Hint {
  level: 'info' | 'good' | 'warn';
  text: string;
}

export interface EditorHost {
  def: PlcChallengeDef;
  rig: Rig;
  /** The program to open with. */
  text: string;
  /** What hangs on each terminal: DI1 → S1. */
  syms: Record<string, string>;
  /** Structured Text: the words this player may use. */
  words: ReadonlySet<Word>;
  toast(text: string): void;
  /** The program is different now: save it, load it into the PLC, try the goals. */
  changed(): void;
  /** Look at the goals and the hint again. */
  check(): void;
  /** Draw what is live again. */
  paint(): void;
}

export interface ProgramEditor {
  side: HTMLElement[];
  sideTitle: string;
  label: string;
  stage: HTMLElement;
  undoBtn: HTMLButtonElement;
  /** Null: there is a mistake in it, the PLC cannot take it. */
  program(): Program | StProgram | FbdProgram | null;
  text(): string;
  /** Another program in its place; Undo brings the old one back. */
  load(text: string): void;
  clear(): void;
  /** Everything is on the screen: begin. */
  start(): void;
  paint(run: boolean): void;
  /** What the program itself needs first, if anything. */
  hint(): Hint | null;
  /** The hint while the PLC runs and not all is done. */
  running: string;
  /** A key pressed outside any text field; true if it was for the editor. */
  key(e: KeyboardEvent): boolean;
  destroy(): void;
}
