/**
 * The progress map. Main hexes sit on an axial hex grid (q, r), pointy-top, spread apart so that
 * small optional side hexes fit in the triangular gaps between them.
 */

export interface HexDef {
  id: string;
  q: number;
  r: number;
  title: string;
  blurb: string;
  /** All of these must be mastered before this hex is revealed. */
  requires: string[];
  /** Which development phase brings it to life. */
  phase: number;
  /** Challenge ids, in order; mastering the hex means completing them all. Empty: not built yet. */
  challenges: string[];
  /**
   * Side hexes only: the main hex they branch off. They are optional (never needed to progress,
   * worth bonus XP) and appear together with their parent.
   */
  parent?: string;
  /** Side hexes only: which gap around the parent, 0–5 clockwise from lower right. */
  slot?: number;
}

const MAIN: HexDef[] = [
  {
    id: 'first-light',
    q: 0,
    r: 0,
    title: 'First Light',
    blurb: 'Battery, resistor, LED. Build your first working circuit without burning anything.',
    requires: [],
    phase: 1,
    challenges: ['first-light-led'],
  },
  { id: 'measuring', q: 1, r: 0, title: 'Measuring', blurb: 'Meet the multimeter: read voltage and current anywhere in a circuit.', requires: ['first-light'], phase: 1, challenges: ['measure-battery', 'measure-drops', 'measure-current', 'mystery-resistors'] },
  { id: 'series-parallel', q: 0, r: 1, title: 'Series & Parallel', blurb: 'Several resistors and LEDs: predict how voltage and current split.', requires: ['first-light'], phase: 2, challenges: ['sp-series', 'sp-parallel', 'sp-led-chain', 'sp-three-leds'] },
  { id: 'switches', q: -1, r: 1, title: 'Switches', blurb: 'Take control with switches and push buttons.', requires: ['first-light'], phase: 2, challenges: ['sw-light', 'sw-doorbell', 'sw-either', 'sw-armed'] },
  { id: 'divider', q: 2, r: 0, title: 'Voltage Divider', blurb: 'Two resistors make any voltage you need. Then a potentiometer.', requires: ['measuring', 'series-parallel'], phase: 2, challenges: [] },
  { id: 'va-curves', q: 2, r: -1, title: 'V-A Curves', blurb: 'V-A characteristics: plot current against voltage with a curve tracer. Why a resistor is a straight line and a diode bends.', requires: ['measuring'], phase: 3, challenges: [] },
  { id: 'diodes', q: 3, r: -1, title: 'Diodes', blurb: 'One-way valves for current: polarity, forward drop, reverse protection, turning AC into DC.', requires: ['va-curves'], phase: 3, challenges: [] },
  { id: 'rlc', q: 1, r: 1, title: 'RLC Passives', blurb: 'Resistors, capacitors and inductors: what each one resists or stores, and how charge drains away over time.', requires: ['measuring', 'series-parallel'], phase: 3, challenges: [] },
  { id: 'filters', q: 2, r: 1, title: 'Filters', blurb: 'RC and RL low-pass and high-pass filters, cut-off frequency, then RLC resonance.', requires: ['rlc', 'divider'], phase: 3, challenges: [] },
  { id: 'transistors', q: -1, r: 2, title: 'Transistors', blurb: 'A tiny current switches a big one.', requires: ['switches'], phase: 4, challenges: ['tr-switch', 'tr-base', 'tr-gain', 'tr-not'] },
  { id: 'logic', q: 0, r: 2, title: 'Logic Gates', blurb: 'AND, OR, NOT, built from transistors.', requires: ['transistors', 'series-parallel'], phase: 4, challenges: [] },
  { id: 'microcontroller', q: 0, r: 3, title: 'Microcontroller', blurb: 'Write code that blinks an LED.', requires: ['logic', 'rlc'], phase: 5, challenges: [] },
];

/** Side hexes: [parent, slot, id, title, blurb]. Slots are chosen so no two share a gap or sit on a trace. */
const SIDES: [string, number, string, string, string, string[]?][] = [
  ['first-light', 1, 'led-colours', 'LED Colours', 'Red, yellow, green and blue LEDs need different voltages: on 5 V, pick a resistor for each.', ['lc-rainbow', 'lc-traffic']],
  ['first-light', 2, 'rgb-led', 'RGB LED', 'Three LEDs in one package: mix any colour.', ['rgb-white', 'rgb-mix']],
  ['measuring', 2, 'continuity', 'Continuity', 'Beep out broken wires and find hidden shorts.', ['ct-broken-wire', 'ct-hidden-short']],
  ['measuring', 3, 'power', 'Power', 'Volts times amps: how many watts does each part turn into heat?'],
  ['series-parallel', 1, 'kirchhoff', 'Kirchhoff', 'Currents into a node equal currents out; voltages round a loop add to zero.', ['kc-node', 'kc-loop']],
  ['series-parallel', 2, 'e-series', 'E-Series', 'Why resistors come in 10, 12, 15, 18, 22… and how to build the values in between.'],
  ['switches', 1, 'changeover', 'Change-over', 'Switches with three legs: choose between two circuits, or a two-way staircase light.'],
  ['switches', 2, 'relays', 'Relays', 'A switch flipped by an electromagnet: click, then make it hold itself.', ['rl-click', 'rl-latch']],
  ['divider', 0, 'light-sensor', 'Light Sensor', 'A light-dependent resistor in a divider: voltage that follows the light.'],
  ['divider', 3, 'loading', 'Loading', 'Why a divider’s voltage sags when you connect something to it.'],
  ['va-curves', 0, 'lamp-curve', 'Lamp Curve', 'A light bulb is not a resistor: its resistance rises as it heats up.'],
  ['va-curves', 2, 'load-line', 'Load Line', 'Find the operating point where a part’s curve meets the circuit’s line.'],
  ['diodes', 0, 'zener', 'Zener', 'A diode that breaks down on purpose: a simple voltage regulator.'],
  ['diodes', 1, 'bridge', 'Bridge', 'Four diodes turn both halves of AC into DC.'],
  ['diodes', 3, 'flyback', 'Flyback', 'Protect a transistor from a relay coil’s kick.'],
  ['rlc', 0, 'cap-types', 'Cap Types', 'Ceramic, film, electrolytic: which one where, and why polarity matters.'],
  ['rlc', 2, 'smd-codes', 'SMD Codes', 'Read the tiny markings on surface-mount resistors and capacitors.'],
  ['rlc', 5, 'coils', 'Coils', 'Inductors resist changes in current, and store energy in a magnetic field.'],
  ['filters', 0, 'bode', 'Bode Plot', 'Draw how a filter treats every frequency.'],
  ['filters', 1, 'resonance', 'Resonance', 'An LC circuit that rings at one frequency.'],
  ['transistors', 1, 'darlington', 'Darlington', 'Two transistors, one huge gain.'],
  ['transistors', 2, 'motor-driver', 'Motor Driver', 'Switch a motor on and off safely.'],
  ['logic', 1, 'flip-flops', 'Flip-Flops', 'Logic that remembers: the first bit of memory.'],
  ['logic', 2, 'timer-555', '555 Timer', 'The famous chip that blinks, beeps and times.'],
  ['microcontroller', 0, 'pwm', 'PWM', 'Dim an LED by switching it fast.'],
  ['microcontroller', 1, 'serial', 'Serial', 'Talk to your computer over a serial line.'],
];

export const HEXES: HexDef[] = [
  ...MAIN,
  ...SIDES.map(([parent, slot, id, title, blurb, challenges = []]): HexDef => {
    const p = MAIN.find((x) => x.id === parent)!;
    return { id, q: p.q, r: p.r, title, blurb, requires: [], phase: p.phase, challenges, parent, slot };
  }),
];

/** `locked`: a side hex with challenges, waiting for its parent to be mastered. */
export type HexStatus = 'mastered' | 'available' | 'locked' | 'soon' | 'fog' | 'hidden';

export function hexStatus(hex: HexDef, mastered: (id: string) => boolean): HexStatus {
  if (mastered(hex.id)) return 'mastered';
  if (hex.parent) {
    // A side hex shows up with its parent and is never fogged.
    const parent = HEXES.find((x) => x.id === hex.parent)!;
    if (!isRevealed(parent, mastered)) return 'hidden';
    if (hex.challenges.length === 0) return 'soon';
    return mastered(parent.id) ? 'available' : 'locked';
  }
  if (isRevealed(hex, mastered)) return hex.challenges.length > 0 ? 'available' : 'soon';
  // Fog: an unrevealed hex next to a revealed one hints that there is more to find.
  const neighbourRevealed = HEXES.some((o) => o !== hex && !o.parent && isNeighbour(o, hex) && isRevealed(o, mastered));
  return neighbourRevealed ? 'fog' : 'hidden';
}

function isRevealed(hex: HexDef, mastered: (id: string) => boolean): boolean {
  return hex.requires.every(mastered);
}

/** The first challenge of a hex not yet completed (or its first, when all are done). */
export function nextChallenge(hex: HexDef, completed: (id: string) => boolean): string | null {
  return hex.challenges.find((c) => !completed(c)) ?? hex.challenges[0] ?? null;
}

export function isNeighbour(a: HexDef, b: HexDef): boolean {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 1;
}

export const HEX_SIZE = 72;
/** Main hexes are this many hex widths apart, leaving room for side hexes. */
const SPREAD = 2;
/** Drawn radius of main and side hexes. */
export const MAIN_RADIUS = HEX_SIZE - 9;
export const SIDE_RADIUS = 38;

export function hexCenter(hex: HexDef): { x: number; y: number } {
  const c = { x: HEX_SIZE * SPREAD * Math.sqrt(3) * (hex.q + hex.r / 2), y: HEX_SIZE * SPREAD * 1.5 * hex.r };
  if (hex.slot === undefined) return c;
  // The centre of the triangle between the parent and two of its neighbours.
  const a = (Math.PI / 180) * (30 + 60 * hex.slot);
  const d = HEX_SIZE * SPREAD;
  return { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
}

export function hexPoints(size = HEX_SIZE): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    pts.push(`${(size * Math.cos(a)).toFixed(2)},${(size * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
