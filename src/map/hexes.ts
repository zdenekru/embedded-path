/** The progress map. Axial hex coordinates (q, r), pointy-top. */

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
}

export const HEXES: HexDef[] = [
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
  { id: 'capacitors', q: 1, r: 1, title: 'Capacitors', blurb: 'Store charge, watch it drain away over time.', requires: ['measuring', 'series-parallel'], phase: 3, challenges: [] },
  { id: 'transistors', q: -1, r: 2, title: 'Transistors', blurb: 'A tiny current switches a big one.', requires: ['switches'], phase: 4, challenges: [] },
  { id: 'logic', q: 0, r: 2, title: 'Logic Gates', blurb: 'AND, OR, NOT, built from transistors.', requires: ['transistors', 'series-parallel'], phase: 4, challenges: [] },
  { id: 'microcontroller', q: 0, r: 3, title: 'Microcontroller', blurb: 'Write code that blinks an LED.', requires: ['logic', 'capacitors'], phase: 5, challenges: [] },
];

export type HexStatus = 'mastered' | 'available' | 'soon' | 'fog' | 'hidden';

export function hexStatus(hex: HexDef, mastered: (id: string) => boolean): HexStatus {
  if (mastered(hex.id)) return 'mastered';
  if (isRevealed(hex, mastered)) return hex.challenges.length > 0 ? 'available' : 'soon';
  // Fog: an unrevealed hex next to a revealed one hints that there is more to find.
  const neighbourRevealed = HEXES.some((o) => o !== hex && isNeighbour(o, hex) && isRevealed(o, mastered));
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

export function hexCenter(hex: { q: number; r: number }): { x: number; y: number } {
  return { x: HEX_SIZE * Math.sqrt(3) * (hex.q + hex.r / 2), y: HEX_SIZE * 1.5 * hex.r };
}

export function hexPoints(size = HEX_SIZE): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    pts.push(`${(size * Math.cos(a)).toFixed(2)},${(size * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
