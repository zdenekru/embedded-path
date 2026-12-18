/**
 * The PCB Maker's schematic, KiCad style: symbols (one per footprint, the same reference R1, U1),
 * wires between their pins, and power symbols that name a net (GND, +9V). The netlist read from
 * it drives the board: its ratsnest, its DRC and its zones. Millimetres, y down, pins on a
 * 2.54 mm grid. Pure: the editor and the tests share it.
 */

import { rotatePt, type Netlist, type Pt } from './model';

export const SCH_GRID = 2.54;

/** Drawing of a symbol, in its own coordinates (unturned). */
export type SymGfx =
  | { k: 'line'; pts: [number, number][] }
  | { k: 'rect'; x: number; y: number; w: number; h: number }
  | { k: 'circle'; x: number; y: number; r: number }
  | { k: 'poly'; pts: [number, number][]; fill: boolean }
  | { k: 'text'; x: number; y: number; t: string; size: number };

export interface SymPin {
  /** The footprint pad it becomes: "1", "2". */
  num: string;
  x: number;
  y: number;
  name?: string;
}

export interface SymbolDef {
  pins: SymPin[];
  gfx: SymGfx[];
  /** Where the reference and the value are written (unturned). */
  refAt: [number, number];
  valueAt: [number, number];
}

const G = SCH_GRID;
const L = (...pts: [number, number][]): SymGfx => ({ k: 'line', pts });

const RESISTOR: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: 2 * G, y: 0 },
  ],
  gfx: [L([-2 * G, 0], [-G, 0]), { k: 'rect', x: -G, y: -1.016, w: 2 * G, h: 2.032 }, L([G, 0], [2 * G, 0])],
  refAt: [0, -2],
  valueAt: [0, 3.2],
};

const diode = (led: boolean): SymbolDef => ({
  // Anode (pad 2) on the left, cathode (pad 1, the bar) on the right: current flows left to right.
  pins: [
    { num: '2', x: -2 * G, y: 0, name: 'A' },
    { num: '1', x: 2 * G, y: 0, name: 'K' },
  ],
  gfx: [
    L([-2 * G, 0], [-1.27, 0]),
    { k: 'poly', pts: [[-1.27, -1.27], [-1.27, 1.27], [1.27, 0]], fill: !led },
    L([1.27, -1.27], [1.27, 1.27]),
    L([1.27, 0], [2 * G, 0]),
    ...(led
      ? [L([-0.3, -1.7], [0.9, -2.9]), L([0.9, -2.9], [0.3, -2.8]), L([0.9, -2.9], [0.8, -2.3]), L([0.7, -1.7], [1.9, -2.9]), L([1.9, -2.9], [1.3, -2.8]), L([1.9, -2.9], [1.8, -2.3])]
      : []),
  ],
  refAt: [0, led ? -4.4 : -2.6],
  valueAt: [0, 3],
});

const capacitor = (polar: boolean): SymbolDef => ({
  pins: [
    { num: '1', x: -2 * G, y: 0, ...(polar ? { name: '+' } : {}) },
    { num: '2', x: 2 * G, y: 0 },
  ],
  gfx: [
    L([-2 * G, 0], [-0.508, 0]),
    L([-0.508, -2.032], [-0.508, 2.032]),
    polar ? L([1.2, -2.032], [0.75, -1.2], [0.6, 0], [0.75, 1.2], [1.2, 2.032]) : L([0.508, -2.032], [0.508, 2.032]),
    L([polar ? 0.6 : 0.508, 0], [2 * G, 0]),
    ...(polar ? [{ k: 'text', x: -1.6, y: -1.4, t: '+', size: 1.4 } as SymGfx] : []),
  ],
  refAt: [0, -3],
  valueAt: [0, 3.6],
});

const BATTERY: SymbolDef = {
  pins: [
    { num: '1', x: 0, y: -2 * G, name: '+' },
    { num: '2', x: 0, y: 2 * G, name: '−' },
  ],
  gfx: [L([0, -2 * G], [0, -0.762]), L([-2.032, -0.762], [2.032, -0.762]), L([-1.016, 0.762], [1.016, 0.762]), L([0, 0.762], [0, 2 * G]), { k: 'text', x: 1.6, y: -1.4, t: '+', size: 1.4 }],
  refAt: [3.4, -0.4],
  valueAt: [3.4, 1.6],
};

const CONNECTOR: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: -2 * G, y: G },
  ],
  gfx: [L([-2 * G, 0], [-G, 0]), L([-2 * G, G], [-G, G]), { k: 'rect', x: -G, y: -1.27, w: G, h: 2 * G }, { k: 'text', x: -3.8, y: -0.5, t: '1', size: 1 }, { k: 'text', x: -3.8, y: G - 0.5, t: '2', size: 1 }],
  refAt: [-1.27, -2.4],
  valueAt: [-1.27, G + 2.8],
};

const NMOS: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0, name: 'G' },
    { num: '2', x: G, y: -2 * G, name: 'D' },
    { num: '3', x: G, y: 2 * G, name: 'S' },
  ],
  gfx: [
    L([-2 * G, 0], [-1.27, 0]),
    L([-1.27, -1.905], [-1.27, 1.905]),
    L([-0.508, -2.2], [-0.508, -1.2]),
    L([-0.508, -0.5], [-0.508, 0.5]),
    L([-0.508, 1.2], [-0.508, 2.2]),
    L([-0.508, -1.7], [G, -1.7], [G, -2 * G]),
    L([-0.508, 1.7], [G, 1.7], [G, 2 * G]),
    L([-0.508, 0], [G, 0], [G, 1.7]),
    { k: 'poly', pts: [[-0.4, 0], [0.5, -0.5], [0.5, 0.5]], fill: true },
    { k: 'circle', x: 0.5, y: 0, r: 3.1 },
  ],
  refAt: [4.4, -0.6],
  valueAt: [4.4, 1.6],
};

/** The 2N7000's symbol: the NMOS, its pads in the TO-92's order (S G D). */
const NMOS_TO92: SymbolDef = { ...NMOS, pins: NMOS.pins.map((p) => ({ ...p, num: { G: '2', D: '3', S: '1' }[p.name!]! })) };

/** P-channel MOSFET: the arrow on the body points out, away from the channel. */
const PMOS: SymbolDef = { ...NMOS, gfx: [...NMOS.gfx.filter((g) => g.k !== 'poly'), { k: 'poly', pts: [[1.6, 0], [0.7, -0.5], [0.7, 0.5]], fill: true }] };

/** N-channel JFET: one solid channel, the gate's arrow pointing in. Pads D S G (TO-92). */
const JFET: SymbolDef = {
  pins: [
    { num: '3', x: -2 * G, y: 0, name: 'G' },
    { num: '1', x: G, y: -2 * G, name: 'D' },
    { num: '2', x: G, y: 2 * G, name: 'S' },
  ],
  gfx: [
    L([-2 * G, 0], [-0.508, 0]),
    { k: 'poly', pts: [[-0.6, 0], [-1.5, -0.5], [-1.5, 0.5]], fill: true },
    L([-0.508, -1.905], [-0.508, 1.905]),
    L([-0.508, -1.7], [G, -1.7], [G, -2 * G]),
    L([-0.508, 1.7], [G, 1.7], [G, 2 * G]),
    { k: 'circle', x: 0.5, y: 0, r: 3.1 },
  ],
  refAt: [4.4, -0.6],
  valueAt: [4.4, 1.6],
};

/** An 8-pin chip: pins 1–4 down the left, 8–5 down the right, as on the package. */
const CHIP8: SymbolDef = {
  pins: [1, 2, 3, 4, 5, 6, 7, 8].map((n): SymPin => ({ num: String(n), x: n <= 4 ? -4 * G : 4 * G, y: n <= 4 ? (n - 3) * G : (6 - n) * G })),
  gfx: [{ k: 'rect', x: -3 * G, y: -3 * G, w: 6 * G, h: 6 * G }, ...[-2, -1, 0, 1].flatMap((k) => [L([-4 * G, k * G], [-3 * G, k * G]), L([3 * G, k * G], [4 * G, k * G])])],
  refAt: [0, -3 * G - 1.2],
  valueAt: [0, 3 * G + 2.2],
};

/** A zener: a diode whose bar has its ends bent, the Z. */
const ZENER: SymbolDef = {
  ...diode(false),
  gfx: [
    L([-2 * G, 0], [-1.27, 0]),
    { k: 'poly', pts: [[-1.27, -1.27], [-1.27, 1.27], [1.27, 0]], fill: true },
    L([0.7, -1.6], [1.27, -1.27], [1.27, 1.27], [1.84, 1.6]),
    L([1.27, 0], [2 * G, 0]),
  ],
};

/** Four half-turns of wire. */
const INDUCTOR: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: 2 * G, y: 0 },
  ],
  gfx: [
    L([-2 * G, 0], [-G * 1.6, 0]),
    ...[0, 1, 2, 3].map((k): SymGfx => {
      const cx = -G * 1.2 + k * G * 0.8;
      const r = G * 0.4;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI - (Math.PI * i) / 8;
        pts.push([Math.round((cx + r * Math.cos(a)) * 1e3) / 1e3, Math.round(-r * Math.sin(a) * 1e3) / 1e3]);
      }
      return { k: 'line', pts };
    }),
    L([G * 1.6, 0], [2 * G, 0]),
  ],
  refAt: [0, -2.2],
  valueAt: [0, 2.2],
};

/** Two contacts and a lever (SPST), or a bar pushed onto them (a button). */
const switchSym = (button: boolean): SymbolDef => ({
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: 2 * G, y: 0 },
  ],
  gfx: [
    L([-2 * G, 0], [-1.67, 0]),
    { k: 'circle', x: -1.27, y: 0, r: 0.4 },
    { k: 'circle', x: 1.27, y: 0, r: 0.4 },
    L([1.67, 0], [2 * G, 0]),
    ...(button ? [L([-1.9, -1.2], [1.9, -1.2]), L([0, -1.2], [0, -2.5]), L([-0.8, -2.5], [0.8, -2.5])] : [L([-0.9, -0.2], [1.5, -1.6])]),
  ],
  refAt: [0, button ? -3.6 : -2.8],
  valueAt: [0, 2],
});

/** A change-over switch: the common contact on the left swings between A (top) and B (bottom). */
const SPDT: SymbolDef = {
  pins: [
    { num: '1', x: 2 * G, y: -G, name: 'A' },
    { num: '2', x: -2 * G, y: 0, name: 'C' },
    { num: '3', x: 2 * G, y: G, name: 'B' },
  ],
  gfx: [
    L([-2 * G, 0], [-1.67, 0]),
    { k: 'circle', x: -1.27, y: 0, r: 0.4 },
    { k: 'circle', x: 1.27, y: -G, r: 0.4 },
    { k: 'circle', x: 1.27, y: G, r: 0.4 },
    L([-0.9, -0.2], [1.0, -2.0]),
    L([1.67, -G], [2 * G, -G]),
    L([1.67, G], [2 * G, G]),
  ],
  refAt: [0, -4.2],
  valueAt: [0, 4.2],
};

/** NPN: base on the left, collector up, emitter down with its arrow pointing out. */
const NPN: SymbolDef = {
  pins: [
    { num: '1', x: G, y: 2 * G, name: 'E' },
    { num: '2', x: -2 * G, y: 0, name: 'B' },
    { num: '3', x: G, y: -2 * G, name: 'C' },
  ],
  gfx: [
    L([-2 * G, 0], [-0.6, 0]),
    L([-0.6, -1.6], [-0.6, 1.6]),
    L([-0.6, -0.7], [G, -1.9], [G, -2 * G]),
    L([-0.6, 0.7], [G, 1.9], [G, 2 * G]),
    { k: 'poly', pts: [[G, 1.9], [1.2, 1.0], [0.6, 1.8]], fill: true },
    { k: 'circle', x: 0.5, y: 0, r: 3.1 },
  ],
  refAt: [4.4, -0.6],
  valueAt: [4.4, 1.6],
};

/** PNP: like the NPN, but the emitter's arrow points in, towards the base. */
const PNP: SymbolDef = {
  ...NPN,
  gfx: [...NPN.gfx.filter((g) => g.k !== 'poly'), { k: 'poly', pts: [[-0.23, 0.84], [0.54, 1.62], [0.86, 0.78]], fill: true }],
};

/** RGB LED, common cathode: three anodes on the left, the cathode on the right. */
const RGB: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: -G, name: 'R' },
    { num: '2', x: 2 * G, y: 0, name: 'K' },
    { num: '3', x: -2 * G, y: 0, name: 'G' },
    { num: '4', x: -2 * G, y: G, name: 'B' },
  ],
  gfx: [
    { k: 'rect', x: -G, y: -2 * G + 0.6, w: 2 * G, h: 4 * G - 1.2 },
    L([-2 * G, -G], [-G, -G]),
    L([-2 * G, 0], [-G, 0]),
    L([-2 * G, G], [-G, G]),
    L([G, 0], [2 * G, 0]),
    { k: 'text', x: -1.6, y: -G + 0.45, t: 'R', size: 1 },
    { k: 'text', x: -1.6, y: 0.45, t: 'G', size: 1 },
    { k: 'text', x: -1.6, y: G + 0.45, t: 'B', size: 1 },
    { k: 'text', x: 1.6, y: 0.45, t: 'K', size: 1 },
  ],
  refAt: [0, -2 * G - 0.4],
  valueAt: [0, 2 * G + 1.6],
};

/** Relay: the coil (a box) on the left, its contact (COM, NO) on the right. */
const RELAY: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: -G },
    { num: '2', x: -2 * G, y: G },
    { num: '3', x: 2 * G, y: -G, name: 'C' },
    { num: '4', x: 2 * G, y: G, name: 'NO' },
  ],
  gfx: [
    { k: 'rect', x: -2 * G, y: -2 * G + 0.6, w: 4 * G, h: 4 * G - 1.2 },
    { k: 'rect', x: -1.27 * 1.6, y: -0.9, w: 2, h: 1.8 },
    L([-2 * G, -G], [-1.0, -G], [-1.0, -0.9]),
    L([-2 * G, G], [-1.0, G], [-1.0, 0.9]),
    L([2 * G, -G], [1.0, -G], [1.0, -0.4]),
    L([1.0, -0.4], [2.2, 0.8]),
    L([2 * G, G], [1.0, G], [1.0, 0.9]),
  ],
  refAt: [0, -2 * G - 0.4],
  valueAt: [0, 2 * G + 1.6],
};

/** Potentiometer: the track from pin 1 (left) to pin 3 (right), the wiper's arrow pressing down from pin 2 above. */
const POT: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: 0, y: -2 * G, name: 'W' },
    { num: '3', x: 2 * G, y: 0 },
  ],
  gfx: [
    L([-2 * G, 0], [-G, 0]),
    { k: 'rect', x: -G, y: -1.016, w: 2 * G, h: 2.032 },
    L([G, 0], [2 * G, 0]),
    L([0, -2 * G], [0, -1.9]),
    { k: 'poly', pts: [[0, -1.016], [-0.6, -2.0], [0.6, -2.0]], fill: true },
  ],
  refAt: [3.4, -3.4],
  valueAt: [0, 3.2],
};

/** A three-pin regulator: a box, IN on the left, OUT on the right, GND (or ADJ) below. */
const regulator = (pads: { in: string; ref: string; out: string }, ref: 'GND' | 'ADJ'): SymbolDef => ({
  pins: [
    { num: pads.in, x: -2 * G, y: 0, name: 'IN' },
    { num: pads.ref, x: 0, y: 2 * G, name: ref },
    { num: pads.out, x: 2 * G, y: 0, name: 'OUT' },
  ],
  gfx: [
    L([-2 * G, 0], [-G, 0]),
    { k: 'rect', x: -G, y: -1.905, w: 2 * G, h: 3.81 },
    L([G, 0], [2 * G, 0]),
    L([0, 1.905], [0, 2 * G]),
    { k: 'text', x: -2.2, y: 0.35, t: 'IN', size: 0.8 },
    { k: 'text', x: 1.0, y: 0.35, t: 'OUT', size: 0.8 },
    { k: 'text', x: -0.6, y: 1.6, t: ref, size: 0.8 },
  ],
  refAt: [0, -2.8],
  valueAt: [0, -4.2],
});

/** Filament lamp: a circle with a cross in it. */
const LAMP: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: 2 * G, y: 0 },
  ],
  gfx: [
    L([-2 * G, 0], [-1.8, 0]),
    { k: 'circle', x: 0, y: 0, r: 1.8 },
    L([-1.27, -1.27], [1.27, 1.27]),
    L([-1.27, 1.27], [1.27, -1.27]),
    L([1.8, 0], [2 * G, 0]),
  ],
  refAt: [0, -2.8],
  valueAt: [0, 3.2],
};

/** Transformer: two coils face to face, the core's two lines between them, dots on pins 1 and 3. */
const coilArcs = (x: number, open: 1 | -1): SymGfx[] =>
  [0, 1, 2, 3].map((k): SymGfx => {
    const cy = -G * 1.2 + k * G * 0.8;
    const r = G * 0.4;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 8;
      pts.push([Math.round((x + open * r * Math.cos(a)) * 1e3) / 1e3, Math.round((cy + r * Math.sin(a)) * 1e3) / 1e3]);
    }
    return { k: 'line', pts };
  });
const TRANSFORMER: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: -2 * G },
    { num: '2', x: -2 * G, y: 2 * G },
    { num: '3', x: 2 * G, y: -2 * G },
    { num: '4', x: 2 * G, y: 2 * G },
  ],
  gfx: [
    L([-2 * G, -2 * G], [-G, -2 * G], [-G, -G * 1.6]),
    L([-2 * G, 2 * G], [-G, 2 * G], [-G, G * 1.6]),
    ...coilArcs(-G, -1),
    L([-0.4, -G * 1.8], [-0.4, G * 1.8]),
    L([0.4, -G * 1.8], [0.4, G * 1.8]),
    ...coilArcs(G, 1),
    L([2 * G, -2 * G], [G, -2 * G], [G, -G * 1.6]),
    L([2 * G, 2 * G], [G, 2 * G], [G, G * 1.6]),
    { k: 'circle', x: -G * 1.6, y: -G * 1.5, r: 0.35 },
    { k: 'circle', x: G * 1.6, y: -G * 1.5, r: 0.35 },
  ],
  refAt: [0, -2 * G - 1.6],
  valueAt: [0, 2 * G + 2],
};

/** DC motor: a circle with an M in it. */
const MOTOR: SymbolDef = {
  pins: [
    { num: '1', x: -2 * G, y: 0 },
    { num: '2', x: 2 * G, y: 0 },
  ],
  gfx: [
    L([-2 * G, 0], [-2.2, 0]),
    { k: 'circle', x: 0, y: 0, r: 2.2 },
    { k: 'text', x: -0.75, y: 0.75, t: 'M', size: 2 },
    L([2.2, 0], [2 * G, 0]),
  ],
  refAt: [0, -3.2],
  valueAt: [0, 3.6],
};

/** Light-dependent resistor: a resistor with two arrows of light falling on it. */
const LDR: SymbolDef = {
  ...RESISTOR,
  gfx: [
    ...RESISTOR.gfx,
    L([-2.2, -3.6], [-0.9, -1.6]),
    { k: 'poly', pts: [[-0.6, -1.2], [-1.3, -1.8], [-0.7, -2.1]], fill: true },
    L([-0.2, -3.6], [1.1, -1.6]),
    { k: 'poly', pts: [[1.4, -1.2], [0.7, -1.8], [1.3, -2.1]], fill: true },
  ],
  refAt: [0, -4.4],
};

/** The symbol drawn for each footprint. */
export const SYMBOLS: Record<string, SymbolDef> = {
  R_THT: RESISTOR,
  R_0805: RESISTOR,
  LED_THT: diode(true),
  LED_0805: diode(true),
  D_DO41: diode(false),
  C_DISC: capacitor(false),
  CP_RADIAL: capacitor(true),
  BAT_2P: BATTERY,
  HDR_2P: CONNECTOR,
  TERM_2P: CONNECTOR,
  TO220: NMOS,
  DIP8: CHIP8,
  D_DO35: ZENER,
  L_AXIAL: INDUCTOR,
  SW_SPST: switchSym(false),
  SW_PUSH: switchSym(true),
  SW_SPDT: SPDT,
  TO92: NPN,
  TO92_PNP: PNP,
  TO92_NMOS: NMOS_TO92,
  TO92_JFET: JFET,
  TO220_PMOS: PMOS,
  LED_RGB: RGB,
  RELAY_4P: RELAY,
  R_POT: POT,
  R_LDR: LDR,
  LAMP,
  MOTOR,
  XFMR: TRANSFORMER,
  U_7805: regulator({ in: '1', ref: '2', out: '3' }, 'GND'),
  U_317: regulator({ in: '3', ref: '1', out: '2' }, 'ADJ'),
};

/** Pin names of chips the game knows, by value: written inside the box. */
export const CHIP_PINS: Record<string, Record<string, string>> = {
  NE555: { '1': 'GND', '2': 'TRIG', '3': 'OUT', '4': 'RST', '5': 'CV', '6': 'THR', '7': 'DIS', '8': 'VCC' },
};

/** Power symbols: the nets they name. */
export const POWER_NETS = ['GND', '+5V', '+9V', '+12V'] as const;

export interface SchSymbol {
  /** Same as its footprint's: R1. */
  ref: string;
  fp: string;
  value: string;
  x: number;
  y: number;
  rot: number;
}

export interface SchPower {
  id: string;
  net: string;
  x: number;
  y: number;
}

export interface SchWire {
  id: string;
  a: Pt;
  b: Pt;
}

export interface Schematic {
  symbols: SchSymbol[];
  wires: SchWire[];
  power: SchPower[];
}

export function emptySchematic(): Schematic {
  return { symbols: [], wires: [], power: [] };
}

/** Pins of a symbol where they are on the sheet. */
export function symbolPins(s: SchSymbol): { id: string; num: string; at: Pt; name?: string }[] {
  return SYMBOLS[s.fp].pins.map((p) => {
    const o = rotatePt({ x: p.x, y: p.y }, s.rot);
    return { id: `${s.ref}.${p.num}`, num: p.num, at: { x: round(s.x + o.x), y: round(s.y + o.y) }, name: p.name };
  });
}

const round = (v: number): number => Math.round(v * 1e4) / 1e4;
const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;

/** Whether p lies on the segment a–b (ends included). */
export function onSegment(p: Pt, a: Pt, b: Pt): boolean {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  if (Math.abs(cross) > 1e-6) return false;
  return p.x >= Math.min(a.x, b.x) - 1e-6 && p.x <= Math.max(a.x, b.x) + 1e-6 && p.y >= Math.min(a.y, b.y) - 1e-6 && p.y <= Math.max(a.y, b.y) + 1e-6;
}

export interface SchNets {
  /** Net name → pads on it ("R1.1"), as the board wants it. */
  netlist: Netlist;
  /** Pin id → its net. */
  netOfPin: Map<string, string>;
  /** Power symbols of different nets wired together. */
  clashes: string[][];
  /** Pins on no wire and no other pin. */
  unconnected: string[];
  /** Where three or more things meet on a wire: drawn as junction dots. */
  junctions: Pt[];
}

/**
 * Read the netlist: wires join their ends; a pin, a wire end or a power symbol lying on a wire
 * (or on another one of them) joins it. Wires that merely cross do not join. A net is named by its
 * power symbol, else after its first pin, as KiCad does: Net-(R1-Pad2).
 */
export function readNets(sch: Schematic): SchNets {
  type Node = { at: Pt; pin?: string; power?: string };
  const nodes: Node[] = [];
  for (const s of sch.symbols) for (const p of symbolPins(s)) nodes.push({ at: p.at, pin: p.id });
  for (const p of sch.power) nodes.push({ at: { x: p.x, y: p.y }, power: p.net });
  const wireStart = nodes.length;
  for (const w of sch.wires) nodes.push({ at: w.a }, { at: w.b });

  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number): void => {
    parent[find(i)] = find(j);
  };
  sch.wires.forEach((_, k) => union(wireStart + 2 * k, wireStart + 2 * k + 1));
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (same(nodes[i].at, nodes[j].at)) union(i, j);
  sch.wires.forEach((w, k) => {
    nodes.forEach((n, i) => {
      if (onSegment(n.at, w.a, w.b)) union(i, wireStart + 2 * k);
    });
  });

  const groups = new Map<number, Node[]>();
  nodes.forEach((n, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), n]));
  const netlist: Netlist = {};
  const netOfPin = new Map<string, string>();
  const clashes: string[][] = [];
  const unconnected: string[] = [];
  const byRef = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });
  for (const g of groups.values()) {
    const pins = g.filter((n) => n.pin).map((n) => n.pin!).sort(byRef);
    const powers = [...new Set(g.filter((n) => n.power).map((n) => n.power!))].sort();
    if (powers.length > 1) clashes.push(powers);
    if (!pins.length) continue;
    if (pins.length === 1 && !powers.length && g.length === 1) unconnected.push(pins[0]);
    const [ref, num] = pins[0].split('.');
    const name = powers[0] ?? (pins.length === 1 && g.length === 1 ? `unconnected-(${ref}-Pad${num})` : `Net-(${ref}-Pad${num})`);
    netlist[name] = [...(netlist[name] ?? []), ...pins];
    for (const p of pins) netOfPin.set(p, name);
  }

  for (const k of Object.keys(netlist)) netlist[k].sort(byRef);

  // Junction dots: a point on a wire where three or more wire ends, pins or power symbols meet.
  const junctions: Pt[] = [];
  const pts = nodes.map((n) => n.at);
  const seen: Pt[] = [];
  for (const p of pts) {
    if (seen.some((q) => same(p, q))) continue;
    seen.push(p);
    let ends = 0;
    for (const w of sch.wires) {
      if (same(p, w.a) || same(p, w.b)) ends++;
      else if (onSegment(p, w.a, w.b)) ends += 2;
    }
    const others = nodes.filter((n, i) => i < wireStart && same(n.at, p)).length;
    if (ends + others >= 3 && ends > 0) junctions.push(p);
  }
  return { netlist, netOfPin, clashes, unconnected: unconnected.sort(byRef), junctions };
}

/** A new reference for a footprint kind: the next free number after its letter. */
export function nextRef(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
