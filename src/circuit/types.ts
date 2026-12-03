import type { HoleId } from './breadboard';

export type PartKind = 'resistor' | 'led' | 'wire' | 'switch' | 'button';

/** Parts that come from the parts bin (everything but wires). */
export type Component = Exclude<PartKind, 'wire'>;

export interface Part {
  id: string;
  kind: PartKind;
  /** Display name such as "R1" or "D1". */
  label: string;
  /** Holes the two legs sit in. For an LED, legs[0] is the anode (+), legs[1] the cathode (−). */
  legs: [HoleId, HoleId];
  /** Resistance in ohms (resistors only). */
  ohms?: number;
  /** A resistor whose colour bands are worn off, known only by this letter. */
  unmarked?: string;
  /** A burnt part no longer conducts. */
  burnt?: boolean;
  /** Switch or button contacts are closed (a button only while held). */
  closed?: boolean;
  /** Insulation colour (wires only). */
  color?: string;
}

export interface Battery {
  volts: number;
  /** Internal resistance in ohms; limits the current of a short circuit. */
  rInternal: number;
  plus: HoleId;
  minus: HoleId;
}

export interface Circuit {
  battery: Battery;
  parts: Part[];
}

export const BATTERY_ID = 'battery';
