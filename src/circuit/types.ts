import type { HoleId } from './breadboard';

export type PartKind = 'resistor' | 'led' | 'rgb' | 'relay' | 'npn' | 'wire' | 'switch' | 'spdt' | 'button';

export type LedColor = 'red' | 'yellow' | 'green' | 'blue';

/** Parts that come from the parts bin (everything but wires). */
export type Component = Exclude<PartKind, 'wire'>;

export interface Part {
  id: string;
  kind: PartKind;
  /** Display name such as "R1" or "D1". */
  label: string;
  /**
   * Holes the two legs sit in. For an LED, legs[0] is the anode (+), legs[1] the cathode (−).
   * An RGB LED has four pins in a straight row, R, − (common cathode), G, B: legs are the outer two (R and B).
   * A relay likewise: coil, coil, COM, NO. An NPN transistor has three: emitter, base, collector;
   * a change-over switch (spdt) too: A, COM, B.
   */
  legs: [HoleId, HoleId];
  /** Resistance in ohms (resistors only). */
  ohms?: number;
  /** A resistor whose colour bands are worn off, known only by this letter. */
  unmarked?: string;
  /** A burnt part no longer conducts. */
  burnt?: boolean;
  /** LED colour (LEDs only; red when missing). */
  ledColor?: LedColor;
  /** A wire broken inside its insulation: looks fine, conducts nothing. */
  broken?: boolean;
  /**
   * Switch, button or relay contacts are closed (a button only while held, a relay while its coil pulls).
   * A change-over switch: false joins COM to A, true joins COM to B.
   */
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
