/**
 * Footprints for the PCB editor: the copper pads a part is soldered to, its silkscreen drawing and
 * its courtyard (the room it needs). Millimetres, relative to the footprint's middle, unrotated.
 * Names and dimensions follow KiCad's standard libraries.
 */

export interface PadDef {
  /** Pad number, as in the netlist: "R1.1" is pad 1 of R1. */
  num: string;
  x: number;
  y: number;
  w: number;
  h: number;
  shape: 'circle' | 'rect' | 'roundrect';
  /** Through-hole: drilled, with copper on both layers. Otherwise surface-mount, on the top only. */
  tht: boolean;
  drill?: number;
  /** What the pad is, for labels: "K" (cathode), "+". */
  name?: string;
}

/** Silkscreen: lines, circles and short texts on the top, in footprint coordinates. */
export type SilkItem =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'circle'; x: number; y: number; r: number }
  | { kind: 'text'; x: number; y: number; text: string; size: number };

export interface FootprintDef {
  id: string;
  /** Library name as KiCad shows it. */
  lib: string;
  /** Short description for the parts bin and the status bar. */
  title: string;
  smd: boolean;
  pads: PadDef[];
  silk: SilkItem[];
  /** Courtyard: half width and half height around the middle. Two courtyards must not overlap. */
  court: { hw: number; hh: number };
}

const THT_RESISTOR: FootprintDef = {
  id: 'R_THT',
  lib: 'Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal',
  title: 'Resistor, through-hole (axial, 10.16 mm pitch)',
  smd: false,
  pads: [
    { num: '1', x: -5.08, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8 },
    { num: '2', x: 5.08, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8 },
  ],
  silk: [
    { kind: 'rect', x: -3.15, y: -1.25, w: 6.3, h: 2.5 },
    { kind: 'line', x1: -4.1, y1: 0, x2: -3.15, y2: 0 },
    { kind: 'line', x1: 3.15, y1: 0, x2: 4.1, y2: 0 },
  ],
  court: { hw: 6.1, hh: 1.5 },
};

const THT_LED: FootprintDef = {
  id: 'LED_THT',
  lib: 'LED_THT:LED_D5.0mm',
  title: 'LED, through-hole (5 mm)',
  smd: false,
  pads: [
    // Pad 1 is square and is the cathode, as on every KiCad LED.
    { num: '1', x: -1.27, y: 0, w: 1.8, h: 1.8, shape: 'rect', tht: true, drill: 0.9, name: 'K' },
    { num: '2', x: 1.27, y: 0, w: 1.8, h: 1.8, shape: 'circle', tht: true, drill: 0.9, name: 'A' },
  ],
  silk: [
    { kind: 'circle', x: 0, y: 0, r: 2.6 },
    // The flat on the cathode side.
    { kind: 'line', x1: -2.0, y1: -1.65, x2: -2.0, y2: 1.65 },
  ],
  court: { hw: 3.2, hh: 3.2 },
};

const BATTERY_HEADER: FootprintDef = {
  id: 'BAT_2P',
  lib: 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical',
  title: 'Battery connector (2-pin header)',
  smd: false,
  pads: [
    { num: '1', x: 0, y: -1.27, w: 1.7, h: 1.7, shape: 'rect', tht: true, drill: 1.0, name: '+' },
    { num: '2', x: 0, y: 1.27, w: 1.7, h: 1.7, shape: 'circle', tht: true, drill: 1.0, name: '−' },
  ],
  silk: [
    { kind: 'rect', x: -1.33, y: -2.6, w: 2.66, h: 5.2 },
    { kind: 'text', x: -2.3, y: -0.8, text: '+', size: 1.2 },
  ],
  court: { hw: 1.8, hh: 3.05 },
};

const SMD_RESISTOR: FootprintDef = {
  id: 'R_0805',
  lib: 'Resistor_SMD:R_0805_2012Metric',
  title: 'Resistor, SMD 0805 (2.0 × 1.25 mm)',
  smd: true,
  pads: [
    { num: '1', x: -0.9125, y: 0, w: 1.025, h: 1.4, shape: 'roundrect', tht: false },
    { num: '2', x: 0.9125, y: 0, w: 1.025, h: 1.4, shape: 'roundrect', tht: false },
  ],
  silk: [
    { kind: 'line', x1: -0.23, y1: -0.84, x2: 0.23, y2: -0.84 },
    { kind: 'line', x1: -0.23, y1: 0.84, x2: 0.23, y2: 0.84 },
  ],
  court: { hw: 1.68, hh: 0.95 },
};

const SMD_LED: FootprintDef = {
  id: 'LED_0805',
  lib: 'LED_SMD:LED_0805_2012Metric',
  title: 'LED, SMD 0805 (2.0 × 1.25 mm)',
  smd: true,
  pads: [
    { num: '1', x: -0.9375, y: 0, w: 0.975, h: 1.4, shape: 'roundrect', tht: false, name: 'K' },
    { num: '2', x: 0.9375, y: 0, w: 0.975, h: 1.4, shape: 'roundrect', tht: false, name: 'A' },
  ],
  silk: [
    // Polarity: a bracket round the cathode end.
    { kind: 'line', x1: 1.0, y1: -0.96, x2: -1.69, y2: -0.96 },
    { kind: 'line', x1: -1.69, y1: -0.96, x2: -1.69, y2: 0.96 },
    { kind: 'line', x1: -1.69, y1: 0.96, x2: 1.0, y2: 0.96 },
  ],
  court: { hw: 1.68, hh: 0.95 },
};

export const FOOTPRINTS: Record<string, FootprintDef> = Object.fromEntries(
  [THT_RESISTOR, THT_LED, BATTERY_HEADER, SMD_RESISTOR, SMD_LED].map((f) => [f.id, f]),
);
