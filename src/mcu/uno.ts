/**
 * The microcontroller board that lies beside the breadboard: an Arduino UNO R4 WiFi, drawn to the
 * same scale (2.54 mm between two sockets, like two holes). Its sockets are holes of their own,
 * named `u:VIN`, `u:GND1`, `u:D13`…; only jumper wires go into them. Numbers are from its datasheet
 * (ABX00087); where the datasheet is silent the model's own simplification is marked as such.
 */

const P = 18;

/** The board's outline in world units: 68.6 × 53.3 mm, left of the breadboard. */
export const UNO = { x: -480, y: 45, w: 486, h: 378 } as const;

export interface Socket {
  /** The socket's hole id. */
  id: string;
  /** What is printed beside it. */
  label: string;
  /** Sockets on the same net are joined on the board (three GND). */
  net: string;
  x: number;
  y: number;
}

/** 100 mil steps from the board's left edge. */
const at = (steps: number): number => UNO.x + steps * P;
const TOP_Y = UNO.y + P;
const BOTTOM_Y = UNO.y + UNO.h - P;

const socket = (name: string, label: string, net: string, x: number, y: number): Socket => ({ id: `u:${name}`, label, net: `U:${net}`, x, y });

export const SOCKETS: readonly Socket[] = [
  ...Array.from({ length: 6 }, (_, k) => socket(`D${13 - k}`, String(13 - k), `D${13 - k}`, at(11.4 + k), TOP_Y)),
  socket('GND3', 'GND', 'GND', at(10.4), TOP_Y),
  ...Array.from({ length: 8 }, (_, k) => socket(`D${7 - k}`, String(7 - k), `D${7 - k}`, at(18 + k), TOP_Y)),
  socket('3V3', '3.3V', '3V3', at(14), BOTTOM_Y),
  socket('5V', '5V', '5V', at(15), BOTTOM_Y),
  socket('GND1', 'GND', 'GND', at(16), BOTTOM_Y),
  socket('GND2', 'GND', 'GND', at(17), BOTTOM_Y),
  socket('VIN', 'VIN', 'VIN', at(18), BOTTOM_Y),
  ...Array.from({ length: 6 }, (_, k) => socket(`A${k}`, `A${k}`, `A${k}`, at(20 + k), BOTTOM_Y)),
];

const BY_ID = new Map(SOCKETS.map((x) => [x.id, x]));
export const socketOf = (id: string): Socket | undefined => BY_ID.get(id);
export const isSocket = (id: string): boolean => BY_ID.has(id);

/** The pins a program can use, D0–D13 and A0–A5, by the number Arduino code gives them (A0 is 14). */
export const PINS: readonly string[] = [...Array.from({ length: 14 }, (_, k) => `D${k}`), ...Array.from({ length: 6 }, (_, k) => `A${k}`)];
/** The small LED marked L on the board hangs on this pin. */
export const LED_PIN = 'D13';

export const UNO_SPEC = {
  /** VIN: lowest and highest voltage the board's converter takes. */
  vinMin: 6,
  vinMax: 24,
  /** The 5 V rail from VIN, and from USB (a Schottky diode takes the rest). */
  railV: 5,
  usbV: 4.7,
  /** The most a pin may carry. */
  pinA: 0.008,
  /** Simplification: past this a pin is gone for good. */
  pinBurnA: 0.04,
  /** Simplification: an output's own resistance, and that of the pull-up inside. */
  pinOhms: 40,
  pullupOhms: 20e3,
  /** Simplification: what the board itself takes at 5 V, the converter's efficiency, its current limit. */
  idleA: 0.08,
  efficiency: 0.85,
  railA: 1.2,
  /** Past this on the 5 V or 3.3 V socket the chips die. */
  rail5Burn: 5.8,
  rail3Burn: 3.9,
} as const;

/**
 * What feeds the board: off (nothing, or too little), its converter from VIN, the USB cable, 5 V put
 * straight into the 5V socket, or `short` (the 5 V rail overloaded: the converter gives up).
 */
export type McuMode = 'off' | 'vin' | 'usb' | '5v' | 'short';

/** What the program has made of a pin. Not listed in `pins`: an input, as after a reset. */
export interface McuPin {
  mode: 'in' | 'pullup' | 'out';
  high: boolean;
}

export type CodeLang = 'cpp' | 'py';

/** The board on the desk, part of the circuit. */
export interface McuBoard {
  /** The USB-C cable to the laptop is plugged in. */
  usb: boolean;
  pins: Record<string, McuPin>;
  /** Burnt pins by name; 'board' when the whole board is dead. */
  dead: string[];
  /** The program in its memory: it stays there without power. */
  flash?: { lang: CodeLang; text: string };
  /** What fed it a moment ago, and what it draws from VIN then (kept by the simulation). */
  mode?: McuMode;
  vinA?: number;
}

/** The board as the simulation found it. */
export interface McuState {
  mode: McuMode;
  /** VIN and the 5 V rail, measured from the board's GND. */
  vin: number;
  v5: number;
  v3: number;
  /** What the board's own source gives the 5 V rail. */
  railA: number;
  /** The supply on VIN is enough until the board starts: then it sags away. */
  starved: boolean;
  /** Each pin: volts from GND, current out of it, what a program would read (null: neither clearly high nor low), nothing holding it. */
  pins: Record<string, { v: number; i: number; high: boolean | null; floating: boolean }>;
  /** Current out of the power sockets VIN, 5V, 3V3 and GND (all three together). */
  out: Record<string, number>;
  /** Pins (or 'board') that burnt in this step. */
  newlyDead: string[];
}

export const freshBoard = (): McuBoard => ({ usb: false, pins: {}, dead: [] });
export const isOn = (m: McuMode | undefined): boolean => m === 'vin' || m === 'usb' || m === '5v';
