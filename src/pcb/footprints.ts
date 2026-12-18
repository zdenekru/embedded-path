/**
 * Footprints for the PCB editor: the copper pads a part is soldered to, its silkscreen drawing and
 * its courtyard (the room it needs). Millimetres, relative to the footprint's middle, unrotated.
 * Names and dimensions follow KiCad's standard libraries.
 */

import { t } from '../i18n';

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
  title: t('Resistor, through-hole (axial, 10.16 mm pitch)', 'Rezistor, vývodový (axiální, rozteč 10.16 mm)'),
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
  title: t('LED, through-hole (5 mm)', 'LED, vývodová (5 mm)'),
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
  title: t('Battery connector (2-pin header)', 'Konektor baterie (2pinová lišta)'),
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
  title: t('Resistor, SMD 0805 (2.0 × 1.25 mm)', 'Rezistor, SMD 0805 (2.0 × 1.25 mm)'),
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
  title: t('LED, SMD 0805 (2.0 × 1.25 mm)', 'LED, SMD 0805 (2.0 × 1.25 mm)'),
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

const TERMINAL_BLOCK: FootprintDef = {
  id: 'TERM_2P',
  lib: 'TerminalBlock:TerminalBlock_bornier-2_P5.08mm',
  title: t('Screw terminal, 2 ways (5.08 mm pitch)', 'Šroubovací svorkovnice, 2 pozice (rozteč 5.08 mm)'),
  smd: false,
  pads: [
    { num: '1', x: -2.54, y: 0, w: 3, h: 3, shape: 'rect', tht: true, drill: 1.52 },
    { num: '2', x: 2.54, y: 0, w: 3, h: 3, shape: 'circle', tht: true, drill: 1.52 },
  ],
  silk: [
    { kind: 'rect', x: -5.1, y: -3.8, w: 10.2, h: 7.6 },
    { kind: 'line', x1: -5.1, y1: 2.5, x2: 5.1, y2: 2.5 },
  ],
  court: { hw: 5.35, hh: 4.05 },
};

const PIN_HEADER_2: FootprintDef = {
  id: 'HDR_2P',
  lib: 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical',
  title: t('Pin header, 2 pins (2.54 mm)', 'Kolíková lišta, 2 piny (2.54 mm)'),
  smd: false,
  pads: [
    { num: '1', x: 0, y: -1.27, w: 1.7, h: 1.7, shape: 'rect', tht: true, drill: 1.0 },
    { num: '2', x: 0, y: 1.27, w: 1.7, h: 1.7, shape: 'circle', tht: true, drill: 1.0 },
  ],
  silk: [{ kind: 'rect', x: -1.33, y: -2.6, w: 2.66, h: 5.2 }],
  court: { hw: 1.8, hh: 3.05 },
};

const TO220: FootprintDef = {
  id: 'TO220',
  lib: 'Package_TO_SOT_THT:TO-220-3_Vertical',
  title: t('TO-220, 3 legs, standing (power transistor)', 'TO-220, 3 vývody, nastojato (výkonový tranzistor)'),
  smd: false,
  pads: [
    { num: '1', x: -2.54, y: 0, w: 1.905, h: 2.0, shape: 'rect', tht: true, drill: 1.1, name: 'G' },
    { num: '2', x: 0, y: 0, w: 1.905, h: 2.0, shape: 'roundrect', tht: true, drill: 1.1, name: 'D' },
    { num: '3', x: 2.54, y: 0, w: 1.905, h: 2.0, shape: 'roundrect', tht: true, drill: 1.1, name: 'S' },
  ],
  silk: [
    { kind: 'rect', x: -5.1, y: -2.6, w: 10.2, h: 4.4 },
    // The metal tab at the back.
    { kind: 'line', x1: -5.1, y1: -1.4, x2: 5.1, y2: -1.4 },
  ],
  court: { hw: 5.35, hh: 2.85 },
};

const DIODE_DO41: FootprintDef = {
  id: 'D_DO41',
  lib: 'Diode_THT:D_DO-41_SOD81_P10.16mm_Horizontal',
  title: t('Diode, through-hole (DO-41, 10.16 mm pitch)', 'Dioda, vývodová (DO-41, rozteč 10.16 mm)'),
  smd: false,
  pads: [
    // Pad 1 is the cathode, square, on the side of the band.
    { num: '1', x: -5.08, y: 0, w: 2.2, h: 2.2, shape: 'rect', tht: true, drill: 1.1, name: 'K' },
    { num: '2', x: 5.08, y: 0, w: 2.2, h: 2.2, shape: 'circle', tht: true, drill: 1.1, name: 'A' },
  ],
  silk: [
    { kind: 'rect', x: -2.6, y: -1.35, w: 5.2, h: 2.7 },
    { kind: 'line', x1: -1.8, y1: -1.35, x2: -1.8, y2: 1.35 },
    { kind: 'line', x1: -1.6, y1: -1.35, x2: -1.6, y2: 1.35 },
  ],
  court: { hw: 6.45, hh: 1.65 },
};

const DIP8: FootprintDef = {
  id: 'DIP8',
  lib: 'Package_DIP:DIP-8_W7.62mm',
  title: t('DIP-8 chip (two rows of 4, 7.62 mm apart)', 'Čip DIP-8 (dvě řady po 4, 7.62 mm od sebe)'),
  smd: false,
  // Pin 1 top left, counting down the left row and back up the right one, as on the chip.
  pads: [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i): PadDef => ({
      num: String(i + 1),
      x: i < 4 ? -3.81 : 3.81,
      y: i < 4 ? -3.81 + 2.54 * i : -3.81 + 2.54 * (7 - i),
      w: 1.6,
      h: 1.6,
      shape: i === 0 ? 'rect' : 'circle',
      tht: true,
      drill: 0.8,
    }),
  ),
  silk: [
    { kind: 'rect', x: -2.6, y: -5.1, w: 5.2, h: 10.2 },
    // The notch at the pin-1 end.
    { kind: 'circle', x: 0, y: -5.1, r: 0.9 },
  ],
  court: { hw: 4.9, hh: 5.35 },
};

const CAP_DISC: FootprintDef = {
  id: 'C_DISC',
  lib: 'Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P5.00mm',
  title: t('Ceramic capacitor, through-hole (disc, 5 mm pitch)', 'Keramický kondenzátor, vývodový (diskový, rozteč 5 mm)'),
  smd: false,
  pads: [
    { num: '1', x: -2.5, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8 },
    { num: '2', x: 2.5, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8 },
  ],
  silk: [{ kind: 'rect', x: -2.5, y: -1.25, w: 5, h: 2.5 }],
  court: { hw: 3.55, hh: 1.5 },
};

const CAP_RADIAL: FootprintDef = {
  id: 'CP_RADIAL',
  lib: 'Capacitor_THT:CP_Radial_D5.0mm_P2.50mm',
  title: t('Electrolytic capacitor, through-hole (5 mm, 2.5 mm pitch)', 'Elektrolytický kondenzátor, vývodový (5 mm, rozteč 2.5 mm)'),
  smd: false,
  pads: [
    // Pad 1 is +, square, as on every KiCad polarised capacitor.
    { num: '1', x: -1.25, y: 0, w: 1.6, h: 1.6, shape: 'rect', tht: true, drill: 0.8, name: '+' },
    { num: '2', x: 1.25, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8, name: '−' },
  ],
  silk: [
    { kind: 'circle', x: 0, y: 0, r: 2.6 },
    { kind: 'text', x: -2.9, y: -1.6, text: '+', size: 1.2 },
  ],
  court: { hw: 2.85, hh: 2.85 },
};

// Footprints for the breadboard parts the sandbox can send to the PCB Maker.

const DIODE_DO35: FootprintDef = {
  id: 'D_DO35',
  lib: 'Diode_THT:D_DO-35_SOD27_P7.62mm_Horizontal',
  title: t('Zener diode, through-hole (DO-35 glass, 7.62 mm pitch)', 'Zenerova dioda, vývodová (sklo DO-35, rozteč 7.62 mm)'),
  smd: false,
  pads: [
    { num: '1', x: -3.81, y: 0, w: 1.6, h: 1.6, shape: 'rect', tht: true, drill: 0.8, name: 'K' },
    { num: '2', x: 3.81, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8, name: 'A' },
  ],
  silk: [
    { kind: 'rect', x: -2, y: -0.95, w: 4, h: 1.9 },
    { kind: 'line', x1: -1.4, y1: -0.95, x2: -1.4, y2: 0.95 },
  ],
  court: { hw: 4.85, hh: 1.25 },
};

const INDUCTOR_AXIAL: FootprintDef = {
  id: 'L_AXIAL',
  lib: 'Inductor_THT:L_Axial_L9.5mm_D4.0mm_P12.70mm_Horizontal',
  title: t('Inductor, through-hole (axial choke, 12.7 mm pitch)', 'Cívka, vývodová (axiální tlumivka, rozteč 12.7 mm)'),
  smd: false,
  pads: [
    { num: '1', x: -6.35, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8 },
    { num: '2', x: 6.35, y: 0, w: 1.6, h: 1.6, shape: 'circle', tht: true, drill: 0.8 },
  ],
  silk: [
    { kind: 'rect', x: -4.75, y: -2, w: 9.5, h: 4 },
    { kind: 'line', x1: -5.4, y1: 0, x2: -4.75, y2: 0 },
    { kind: 'line', x1: 4.75, y1: 0, x2: 5.4, y2: 0 },
  ],
  court: { hw: 7.4, hh: 2.25 },
};

const SWITCH_SPST: FootprintDef = {
  id: 'SW_SPST',
  lib: 'Button_Switch_THT:SW_Slide_SPST_P2.54mm',
  title: t('On/off switch, through-hole (2 legs)', 'Vypínač, vývodový (2 vývody)'),
  smd: false,
  pads: [
    { num: '1', x: -1.27, y: 0, w: 1.7, h: 1.7, shape: 'rect', tht: true, drill: 1.0 },
    { num: '2', x: 1.27, y: 0, w: 1.7, h: 1.7, shape: 'circle', tht: true, drill: 1.0 },
  ],
  silk: [
    { kind: 'rect', x: -3.4, y: -1.6, w: 6.8, h: 3.2 },
    { kind: 'rect', x: -1, y: -2.6, w: 2, h: 1 },
  ],
  court: { hw: 3.65, hh: 2.85 },
};

const SWITCH_SPDT: FootprintDef = {
  id: 'SW_SPDT',
  lib: 'Button_Switch_THT:SW_Slide_SPDT_P2.54mm',
  title: t('Change-over switch, through-hole (3 legs, middle one common)', 'Přepínač, vývodový (3 vývody, prostřední společný)'),
  smd: false,
  pads: [
    { num: '1', x: -2.54, y: 0, w: 1.7, h: 1.7, shape: 'rect', tht: true, drill: 1.0, name: 'A' },
    { num: '2', x: 0, y: 0, w: 1.7, h: 1.7, shape: 'circle', tht: true, drill: 1.0, name: 'C' },
    { num: '3', x: 2.54, y: 0, w: 1.7, h: 1.7, shape: 'circle', tht: true, drill: 1.0, name: 'B' },
  ],
  silk: [
    { kind: 'rect', x: -4.6, y: -1.6, w: 9.2, h: 3.2 },
    { kind: 'rect', x: -1, y: -2.6, w: 2, h: 1 },
  ],
  court: { hw: 4.85, hh: 2.85 },
};

const PUSH_BUTTON: FootprintDef = {
  id: 'SW_PUSH',
  lib: 'Button_Switch_THT:SW_PUSH_6mm_2pin',
  title: t('Push button, through-hole (6 mm tactile, 2 legs)', 'Tlačítko, vývodové (6mm mikrospínač, 2 vývody)'),
  smd: false,
  pads: [
    { num: '1', x: -3.25, y: 0, w: 2, h: 2, shape: 'circle', tht: true, drill: 1.1 },
    { num: '2', x: 3.25, y: 0, w: 2, h: 2, shape: 'circle', tht: true, drill: 1.1 },
  ],
  silk: [
    { kind: 'rect', x: -3, y: -3, w: 6, h: 6 },
    { kind: 'circle', x: 0, y: 0, r: 1.75 },
  ],
  court: { hw: 4.5, hh: 3.25 },
};

const TO92: FootprintDef = {
  id: 'TO92',
  lib: 'Package_TO_SOT_THT:TO-92_Inline_Wide',
  title: t('TO-92, 3 legs in a row (small transistor)', 'TO-92, 3 vývody v řadě (malý tranzistor)'),
  smd: false,
  pads: [
    { num: '1', x: -2.54, y: 0, w: 1.5, h: 1.5, shape: 'rect', tht: true, drill: 0.8, name: 'E' },
    { num: '2', x: 0, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.8, name: 'B' },
    { num: '3', x: 2.54, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.8, name: 'C' },
  ],
  silk: [
    // The flat face at the front, the round back behind it.
    { kind: 'line', x1: -2.6, y1: 1.6, x2: 2.6, y2: 1.6 },
    { kind: 'circle', x: 0, y: 0, r: 2.6 },
  ],
  court: { hw: 3.6, hh: 2.85 },
};

/** The same TO-92 case for a PNP: only the schematic symbol differs. */
const TO92_PNP: FootprintDef = { ...TO92, id: 'TO92_PNP', title: t('TO-92, 3 legs in a row (small PNP transistor)', 'TO-92, 3 vývody v řadě (malý tranzistor PNP)') };

/** TO-92 small FETs: the same case, their own pin order (2N7000 S G D; 2N5457 D S G). */
const to92Fet = (id: string, names: [string, string, string], title: string): FootprintDef => ({ ...TO92, id, title, pads: TO92.pads.map((p, i) => ({ ...p, name: names[i] })) });
const TO92_NMOS = to92Fet('TO92_NMOS', ['S', 'G', 'D'], t('TO-92, 3 legs in a row (small N-channel MOSFET)', 'TO-92, 3 vývody v řadě (malý MOSFET s kanálem N)'));
const TO92_JFET = to92Fet('TO92_JFET', ['D', 'S', 'G'], t('TO-92, 3 legs in a row (N-channel JFET)', 'TO-92, 3 vývody v řadě (JFET s kanálem N)'));
/** The TO-220 for a P-channel MOSFET: the same pins (G D S), another symbol. */
const TO220_PMOS: FootprintDef = { ...TO220, id: 'TO220_PMOS', title: t('TO-220, 3 legs, standing (P-channel MOSFET)', 'TO-220, 3 vývody, nastojato (MOSFET s kanálem P)') };

const LED_RGB: FootprintDef = {
  id: 'LED_RGB',
  lib: 'LED_THT:LED_D5.0mm-4_RGB',
  title: t('RGB LED, through-hole (5 mm, 4 legs, common cathode)', 'RGB LED, vývodová (5 mm, 4 vývody, společná katoda)'),
  smd: false,
  pads: [
    { num: '1', x: -3.81, y: 0, w: 1.5, h: 1.5, shape: 'rect', tht: true, drill: 0.8, name: 'R' },
    { num: '2', x: -1.27, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.8, name: 'K' },
    { num: '3', x: 1.27, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.8, name: 'G' },
    { num: '4', x: 3.81, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.8, name: 'B' },
  ],
  silk: [{ kind: 'circle', x: 0, y: 0, r: 4.6 }],
  court: { hw: 4.85, hh: 4.85 },
};

const RELAY: FootprintDef = {
  id: 'RELAY_4P',
  lib: 'Relay_THT:Relay_SPST-NO_4pin',
  title: t('Relay, through-hole (coil on the left, switch COM and NO on the right)', 'Relé, vývodové (cívka vlevo, kontakty COM a NO vpravo)'),
  smd: false,
  pads: [
    { num: '1', x: -3.81, y: -3.81, w: 2, h: 2, shape: 'rect', tht: true, drill: 1.1 },
    { num: '2', x: -3.81, y: 3.81, w: 2, h: 2, shape: 'circle', tht: true, drill: 1.1 },
    { num: '3', x: 3.81, y: -3.81, w: 2, h: 2, shape: 'circle', tht: true, drill: 1.1, name: 'C' },
    { num: '4', x: 3.81, y: 3.81, w: 2, h: 2, shape: 'circle', tht: true, drill: 1.1, name: 'NO' },
  ],
  silk: [{ kind: 'rect', x: -5.5, y: -5.5, w: 11, h: 11 }],
  court: { hw: 5.75, hh: 5.75 },
};

const TRIMMER: FootprintDef = {
  id: 'R_POT',
  lib: 'Potentiometer_THT:Potentiometer_Bourns_3296W_Vertical',
  title: t('Trimmer potentiometer, through-hole (3 legs in a row, wiper in the middle)', 'Trimr, vývodový (3 vývody v řadě, jezdec uprostřed)'),
  smd: false,
  pads: [
    { num: '1', x: -2.54, y: 0, w: 1.44, h: 1.44, shape: 'rect', tht: true, drill: 0.8 },
    { num: '2', x: 0, y: 0, w: 1.44, h: 1.44, shape: 'circle', tht: true, drill: 0.8, name: 'W' },
    { num: '3', x: 2.54, y: 0, w: 1.44, h: 1.44, shape: 'circle', tht: true, drill: 0.8 },
  ],
  silk: [
    { kind: 'rect', x: -4.8, y: -3.6, w: 9.6, h: 4.8 },
    { kind: 'circle', x: -3.6, y: -2.6, r: 0.6 },
  ],
  court: { hw: 5.05, hh: 3.85 },
};

/** A regulator in a standing TO-220: pins named by the part's own pinout. */
const regTo220 = (id: string, names: [string, string, string], what: string): FootprintDef => ({
  id,
  lib: 'Package_TO_SOT_THT:TO-220-3_Vertical',
  title: t(`TO-220, 3 legs, standing (${what})`, `TO-220, 3 vývody, nastojato (${what})`),
  smd: false,
  pads: names.map((name, k) => ({ num: String(k + 1), x: (k - 1) * 2.54, y: 0, w: 1.905, h: 2.0, shape: k === 0 ? 'rect' : 'roundrect', tht: true, drill: 1.1, name })) as FootprintDef['pads'],
  silk: [
    { kind: 'rect', x: -5.1, y: -2.6, w: 10.2, h: 4.4 },
    { kind: 'line', x1: -5.1, y1: -1.4, x2: 5.1, y2: -1.4 },
  ],
  court: { hw: 5.35, hh: 2.85 },
});
const REG_7805 = regTo220('U_7805', ['IN', 'GND', 'OUT'], t('LM7805 regulator', 'stabilizátor LM7805'));
const REG_317 = regTo220('U_317', ['ADJ', 'OUT', 'IN'], t('LM317 regulator', 'stabilizátor LM317'));

/** A wire-ended miniature bulb: its two leads soldered into the board, the glass standing over the silk circle. */
const LAMP_WIRE: FootprintDef = {
  id: 'LAMP',
  lib: 'Connector_Wire:SolderWire-0.1sqmm_1x02_P3.6mm_D0.4mm_OD1mm',
  title: t('Miniature filament lamp, wire-ended (2 leads, 3.6 mm)', 'Miniaturní žárovka s drátovými vývody (2 vývody, 3.6 mm)'),
  smd: false,
  pads: [
    { num: '1', x: -1.8, y: 0, w: 1.4, h: 1.4, shape: 'rect', tht: true, drill: 0.5 },
    { num: '2', x: 1.8, y: 0, w: 1.4, h: 1.4, shape: 'circle', tht: true, drill: 0.5 },
  ],
  silk: [{ kind: 'circle', x: 0, y: 0, r: 3.2 }],
  court: { hw: 3.45, hh: 3.45 },
};

/** A DC motor sits off the board: its two leads come in as wires, soldered into two big pads. */
const MOTOR_WIRES: FootprintDef = {
  id: 'MOTOR',
  lib: 'Connector_Wire:SolderWire-0.5sqmm_1x02_P4.6mm_D0.9mm_OD2.1mm',
  title: t('DC motor, two solder wires off the board (4.6 mm)', 'Stejnosměrný motor, dva pájené dráty mimo desku (4.6 mm)'),
  smd: false,
  pads: [
    { num: '1', x: -2.3, y: 0, w: 2.4, h: 2.4, shape: 'rect', tht: true, drill: 0.9 },
    { num: '2', x: 2.3, y: 0, w: 2.4, h: 2.4, shape: 'circle', tht: true, drill: 0.9 },
  ],
  silk: [{ kind: 'rect', x: -4.0, y: -1.7, w: 8.0, h: 3.4 }],
  court: { hw: 4.25, hh: 1.95 },
};

const TRANSFORMER_4P: FootprintDef = {
  id: 'XFMR',
  lib: 'Transformer_THT:Transformer_37x44',
  title: t('Small transformer, through-hole: primary pins 1–2, secondary 3–4', 'Malý transformátor, vývodový: primár vývody 1–2, sekundár 3–4'),
  smd: false,
  pads: [
    { num: '1', x: -3.75, y: 2.5, w: 2, h: 2, shape: 'rect', tht: true, drill: 1 },
    { num: '2', x: 3.75, y: 2.5, w: 2, h: 2, shape: 'circle', tht: true, drill: 1 },
    { num: '3', x: -3.75, y: -2.5, w: 2, h: 2, shape: 'circle', tht: true, drill: 1 },
    { num: '4', x: 3.75, y: -2.5, w: 2, h: 2, shape: 'circle', tht: true, drill: 1 },
  ],
  silk: [{ kind: 'rect', x: -5.5, y: -4.2, w: 11, h: 8.4 }],
  court: { hw: 5.75, hh: 4.45 },
};

const PHOTORESISTOR: FootprintDef = {
  id: 'R_LDR',
  lib: 'OptoDevice:R_LDR_5.1x4.3mm_P3.4mm_Vertical',
  title: t('Light-dependent resistor, through-hole (5 mm photocell)', 'Fotorezistor, vývodový (5mm fotobuňka)'),
  smd: false,
  pads: [
    { num: '1', x: -1.7, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.75 },
    { num: '2', x: 1.7, y: 0, w: 1.5, h: 1.5, shape: 'circle', tht: true, drill: 0.75 },
  ],
  silk: [{ kind: 'circle', x: 0, y: 0, r: 2.6 }],
  court: { hw: 2.85, hh: 2.85 },
};

export const FOOTPRINTS: Record<string, FootprintDef> = Object.fromEntries(
  [THT_RESISTOR, THT_LED, BATTERY_HEADER, SMD_RESISTOR, SMD_LED, TERMINAL_BLOCK, PIN_HEADER_2, TO220, DIODE_DO41, DIP8, CAP_DISC, CAP_RADIAL, DIODE_DO35, INDUCTOR_AXIAL, SWITCH_SPST, SWITCH_SPDT, PUSH_BUTTON, TO92, TO92_PNP, TO92_NMOS, TO92_JFET, TO220_PMOS, LED_RGB, RELAY, TRIMMER, PHOTORESISTOR, LAMP_WIRE, REG_7805, REG_317, MOTOR_WIRES, TRANSFORMER_4P].map((f) => [f.id, f]),
);

/** Reference letter for a footprint, as KiCad names parts: R1, RV1 (a pot), LA1 (a lamp), M1 (a motor), T1 (a transformer), D1, C1, L1, SW1, K1, J1, Q1, U1. */
export function refPrefix(fp: string): string {
  if (fp === 'R_POT') return 'RV';
  if (fp === 'MOTOR') return 'M';
  if (fp === 'XFMR') return 'T';
  if (fp === 'LAMP') return 'LA';
  if (fp.startsWith('U_')) return 'U';
  if (fp.startsWith('R_')) return 'R';
  if (fp.startsWith('L_')) return 'L';
  if (fp.startsWith('SW_')) return 'SW';
  if (fp.startsWith('RELAY')) return 'K';
  if (fp.startsWith('LED_') || fp.startsWith('D_')) return 'D';
  if (fp.startsWith('C_') || fp.startsWith('CP_')) return 'C';
  if (fp.startsWith('TO220') || fp.startsWith('TO92')) return 'Q';
  if (fp === 'DIP8') return 'U';
  return 'J';
}
