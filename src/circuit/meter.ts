import { t } from '../i18n';
import type { HoleId, Point } from './breadboard';

/**
 * A simple pocket multimeter: auto-ranging, four dial positions.
 * Probes either sit in a breadboard hole (touching whatever is there) or rest on the desk.
 */

export type MeterMode = 'off' | 'V' | 'ohm' | 'mA';

export type ProbePos = { hole: HoleId } | { park: Point };

export interface MeterState {
  mode: MeterMode;
  red: ProbePos;
  black: ProbePos;
  fuseBlown: boolean;
}

/** Input resistance in the voltage range. */
export const METER_V_OHMS = 10e6;
/** Shunt resistance in the current range. */
export const METER_SHUNT_OHMS = 2;
/** The current-range fuse blows above this. */
export const METER_FUSE_A = 0.4;
/** Test current the resistance range pushes through the probes. */
export const METER_TEST_A = 1e-5;
/** Above this the resistance range reads "OL" (open). */
export const METER_OL_OHMS = 40e6;

export const METER_MODES: { mode: MeterMode; label: string; name: string }[] = [
  { mode: 'off', label: 'OFF', name: t('Off', 'Vypnuto') },
  { mode: 'V', label: 'V⎓', name: t('DC voltage', 'Stejnosměrné napětí') },
  { mode: 'ohm', label: 'Ω', name: t('Resistance', 'Odpor') },
  { mode: 'mA', label: 'mA', name: t('DC current', 'Stejnosměrný proud') },
];

export function probeHole(p: ProbePos): HoleId | null {
  return 'hole' in p ? p.hole : null;
}

export function newMeter(): MeterState {
  return { mode: 'off', red: { park: { x: 352, y: 548 } }, black: { park: { x: 318, y: 566 } }, fuseBlown: false };
}
