import type { McuBoard } from '../mcu/uno';
import type { HoleId } from './breadboard';

export type PartKind = 'resistor' | 'led' | 'rgb' | 'relay' | 'npn' | 'wire' | 'switch' | 'spdt' | 'button' | 'diode' | 'zener' | 'capacitor' | 'inductor' | 'timer' | 'pot' | 'ldr' | 'lamp' | 'reg' | 'motor' | 'pnp' | 'transformer' | 'fet';

/** A 555 timer's output stage: unpowered, low (discharge on) or high. */
export type TimerState = 'off' | 'low' | 'high';

export type LedColor = 'red' | 'yellow' | 'green' | 'blue';

/** Linear voltage regulators: the fixed 5 V LM7805 or the adjustable LM317 (1.25 V above its ADJ pin). */
export type RegModel = 'LM7805' | 'LM317';

/** Field-effect transistors: N-channel MOSFETs (2N7000, IRLZ44N logic-level, IRFZ44N standard), a P-channel MOSFET (IRF9540N), an N-channel JFET (2N5457). */
export type FetModel = '2N7000' | 'IRLZ44N' | 'IRFZ44N' | 'IRF9540N' | '2N5457';

/** How much light falls on a light-dependent resistor. */
export type LightLevel = 'dark' | 'dusk' | 'room' | 'torch';

/** Parts that come from the parts bin (everything but wires). */
export type Component = Exclude<PartKind, 'wire'>;

export interface Part {
  id: string;
  kind: PartKind;
  /** Display name such as "R1" or "D1". */
  label: string;
  /**
   * Holes the two legs sit in. For an LED, a diode or a zener, legs[0] is the anode (+), legs[1] the cathode (−).
   * An RGB LED has four pins in a straight row, R, − (common cathode), G, B: legs are the outer two (R and B).
   * A relay likewise: coil, coil, COM, NO. An NPN or PNP transistor has three: emitter, base, collector;
   * a change-over switch (spdt) too: A, COM, B. An electrolytic capacitor: legs[0] is +, legs[1] − (the stripe).
   * A potentiometer (pot): pin 1, wiper, pin 3, in a row; legs are pins 1 and 3.
   * A regulator (reg), TO-220 pins in a row: LM7805 IN, GND, OUT; LM317 ADJ, OUT, IN.
   * A 555 timer (8-pin DIP across the centre gap): legs[0] is pin 1, legs[1] pin 8, in the same column on
   * either side of the gap; pins 1–4 run along pin 1's row away from the notch, 5–8 come back along pin 8's.
   */
  legs: [HoleId, HoleId];
  /** Capacitance in microfarads (capacitors only). */
  uf?: number;
  /** Capacitors: rated voltage (25 V when missing); above it the can pops. */
  ratedV?: number;
  /**
   * Transformer: secondary turns ÷ primary turns (0.5 steps 2:1 down, 2 steps 1:2 up). Its legs are
   * P1 and S1, across the centre gap like a chip; P2 and S2 sit three columns along.
   */
  turns?: number;
  /** Capacitor: a film capacitor, no polarity, nothing to pop either way round (values under 1 µF). */
  film?: boolean;
  /** Capacitors: the voltage they hold now (+ leg minus − leg), carried from one moment to the next. */
  vC?: number;
  /** Resistance in ohms (resistors; a pot's whole track, end to end). */
  ohms?: number;
  /** Pots: where the wiper sits along the track, 0 at pin 1 (legs[0]) to 1 at pin 3 (legs[1]). 0.5 when missing. */
  pos?: number;
  /** Regulators: which one (LM7805 when missing), and whether a heatsink is screwed to its tab. */
  model?: RegModel;
  heatsink?: boolean;
  /**
   * Field-effect transistors (kind fet): which one. Its three pins in a row follow the part's case
   * (see FET_MODELS): 2N7000 S G D, 2N5457 D S G (TO-92); IRLZ44N, IRFZ44N, IRF9540N G D S (TO-220).
   */
  fet?: FetModel;
  /** MOSFETs: the charge on the gate as a voltage (gate minus source), carried from one moment to the next. */
  gateV?: number;
  /** Light-dependent resistors: the light on them (room light when missing). */
  light?: LightLevel;
  /** A resistor whose colour bands are worn off, known only by this letter (or, with `smd`, its printed code). */
  unmarked?: string;
  /** A surface-mount resistor: `unmarked` holds its printed code, such as "472". */
  smd?: boolean;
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
  /** Relays, inductors and motors: coil current at the last simulation, to work out the kick when it is cut off. */
  coilA?: number;
  /** 555 timers: the output stage now, carried from one moment to the next (its flip-flop remembers). */
  timer?: TimerState;
  /** 555 timers, kept by the bench: output changes so far, when the last one was (bench clock, s), how long the last high and low lasted (s). */
  flips?: number;
  flipAt?: number;
  lastHighS?: number;
  lastLowS?: number;
  /** Insulation colour (wires only). */
  color?: string;
}

export interface Battery {
  /** DC: the voltage. AC: the peak voltage of the sine. */
  volts: number;
  /**
   * An AC source (a small transformer) instead of a battery: a sine of this frequency. `tunable`:
   * a function generator instead, its frequency set by the player (GEN_HZ steps).
   */
  ac?: { hz: number; tunable?: boolean };
  /** A source whose label is covered: its voltage and frequency are for the player to measure. */
  mystery?: boolean;
  /** Internal resistance in ohms; limits the current of a short circuit. */
  rInternal: number;
  /**
   * A lab power supply instead of a battery: `volts` is its set voltage (the player turns it), and
   * it never gives more than `limitA`: past that it holds the current and lets the voltage drop
   * (constant current, CC). `on`: the OUTPUT button; off, nothing comes out.
   */
  supply?: { limitA: number; on: boolean };
  plus: HoleId;
  minus: HoleId;
}

export interface Circuit {
  battery: Battery;
  parts: Part[];
  /** Breadboards side by side (sandbox); 1 when missing. */
  boards?: number;
  /** The microcontroller board beside the breadboard, when there is one. */
  mcu?: McuBoard;
}

export const BATTERY_ID = 'battery';
/** The microcontroller board's id in the views (it is not a part on the breadboard). */
export const MCU_ID = 'mcu';
