/**
 * The board on the bench: keeps the program (Machine) and the circuit together. The bench solves the
 * circuit and shows the result to after(); the program then sees its inputs, and what it does with
 * the outputs is in `circuit.mcu.pins` for the next solution.
 */

import type { Circuit } from '../circuit/types';
import type { SimResult } from '../sim/analyze';
import { compileCode, type CodeMistake } from './code';
import { Machine } from './machine';
import { freshBoard, isOn, type CodeLang, type McuBoard, type McuState } from './uno';

/** What goals and hints can look at. */
export interface McuView {
  board: McuBoard;
  state: McuState;
  /** The program, while the board has power and one in its memory. */
  machine: Machine | null;
}

export class McuDesk {
  machine: Machine | null = null;
  private state: McuState | null = null;
  private wasOn = false;
  private wasOver = false;
  /** The pins changed since the circuit was last solved; since advance() last told the bench. */
  private dirty = false;
  private moved = false;
  private readonly last = new Map<string, boolean>();

  constructor(
    private readonly circuit: Circuit,
    /** Solve the circuit again at once and show it to after(): the program wants to read a pin. */
    private readonly solve: () => void,
  ) {}

  get board(): McuBoard {
    return this.circuit.mcu!;
  }
  view(): McuView | null {
    return this.state ? { board: this.board, state: this.state, machine: this.machine } : null;
  }

  /** The circuit was solved: power, burnt pins and what the inputs read. */
  after(sim: SimResult): void {
    if (!sim.mcu) return;
    this.state = sim.mcu;
    const b = this.board;
    b.mode = sim.mcu.mode;
    b.dead.push(...sim.mcu.newlyDead.filter((x) => !b.dead.includes(x)));
    const on = isOn(b.mode) && !b.dead.includes('board');
    if (on !== this.wasOn) {
      this.wasOn = on;
      if (on) this.start();
      else this.stop();
    }
  }

  /** The program begins again from its first line, as after the RESET button. */
  start(): void {
    this.stop();
    const { flash } = this.board;
    if (!this.wasOn || !flash) return;
    const { prog } = compileCode(flash.lang, flash.text);
    if (!prog) return;
    this.machine = new Machine(prog, {
      set: (pin, p) => {
        const was = this.board.pins[pin];
        if (was && was.mode === p.mode && was.high === p.high) return;
        this.board.pins[pin] = { ...p };
        this.dirty = this.moved = true;
      },
      read: (pin) => this.read(pin),
    });
  }
  private stop(): void {
    if (this.machine) this.machine.halted = true;
    this.machine = null;
    this.board.pins = {};
    this.last.clear();
    this.dirty = this.moved = true;
  }

  /** Put a program in the board's memory; the mistake, if there is one (the old program then stays). */
  upload(lang: CodeLang, text: string): CodeMistake | null {
    const { error } = compileCode(lang, text);
    if (error) return error;
    this.board.flash = { lang, text };
    this.start();
    return null;
  }

  private read(pin: string): boolean {
    if (this.dirty) {
      this.dirty = false;
      this.solve();
    }
    const p = this.state?.pins[pin];
    if (!p) return false;
    // Nothing holds the pin: it picks up whatever hums around.
    if (p.floating) return Math.random() < 0.5;
    if (p.high !== null) this.last.set(pin, p.high);
    return this.last.get(pin) ?? false;
  }

  /** Let the program run; true when it has changed something in the circuit. */
  advance(ms: number): boolean {
    this.machine?.advance(ms);
    // Whether the machine has just stopped (a crash, its end) is news too.
    const over = this.machine !== null && !this.machine.running;
    const was = this.moved || (over && !this.wasOver);
    this.wasOver = over;
    this.dirty = this.moved = false;
    return was;
  }

  /** A new board in place of a burnt one: the cable stays, the memory is empty. */
  replace(): void {
    const { usb } = this.board;
    this.stop();
    this.circuit.mcu = { ...freshBoard(), usb };
    this.wasOn = false;
    this.state = null;
  }
}
