/** What the levels of Motor Control, Machine Safety and Sensors have in common: parts wired from the start, a motor's sheet, goals. */

import { t } from '../i18n';
import type { CabinetSetup, CabinetState, LoadDef } from './model';
import type { PartType, WireColor } from './parts';
import { FEED_1, FEED_3, allLocked, feed1, pumpOut, wiresOk, type CabinetGoal } from './rlyChallenges';
import { feed3, uvwpe } from './prtChallenges';
import type { SchLayout } from './schematicDraw';
import { feed, press, tryOut, type Step } from './sim';

export type PrePart = [id: string, type: PartType, rail: number, x: number, set?: number];
export type PreWire = [a: string, b: string, color: WireColor, cs: number];
export const pre = (parts: PrePart[], wires: PreWire[]): NonNullable<CabinetSetup['pre']> => ({
  parts: parts.map(([id, type, rail, x, set]) => ({ id, type, rail, x, ...(set === undefined ? {} : { set }) })),
  wires: wires.map(([a, b, color, cs]) => ({ a, b, color, cs })),
});

/** Three wires from one part's 1 3 5 or 2 4 6 to three other terminals. */
export const three = (from: [string, string, string], to: [string, string, string], cs: number): PreWire[] => from.map((a, i) => [a, to[i], 'black', cs]);
export const tops = (id: string): [string, string, string] => [`${id}.1`, `${id}.3`, `${id}.5`];
export const bots = (id: string): [string, string, string] => [`${id}.2`, `${id}.4`, `${id}.6`];
export const FEED3: [string, string, string] = ['X1L1.b', 'X1L2.b', 'X1L3.b'];
export const UVW: [string, string, string] = ['X2U.t', 'X2V.t', 'X2W.t'];

/** Wires and parts are checked once the player has added something to what was there. */
const mine = (g: CabinetGoal): CabinetGoal => ({ label: g.label, met: (st) => st.wires.length > (st.setup.pre?.wires.length ?? 0) && g.met(st) });
export const TIDY: CabinetGoal[] = [mine(wiresOk), mine(allLocked)];

export const PREWIRED = t(' What is drawn already is wired and right.', ' Co už je nakreslené, je zapojené správně.');

/* ------------------------------------------------------------------ steps */

/** Press a button and let it go. */
export const tap = (type: 'start' | 'stop'): Step[] => [press(type, true), press(type, false)];
export const powerCut: Step[] = [feed(false), feed(true)];
export const runsAfter = (st: CabinetState, steps: Step[], id = 'M1'): boolean => ['on', 'rev', 'star'].includes(tryOut(st, steps).st.out[id]);

/* ------------------------------------------------------------------ a three-phase motor behind Q1, on X2 */

/** The motor's own column of the sheet, and the terminals of X1 and X2. */
export function motorSheet(title: string, o: Omit<SchLayout, 'title' | 'fixed' | 'loads'> & { fixed?: SchLayout['fixed']; loads?: SchLayout['loads'] }): SchLayout {
  return {
    title: `=A1 ${title}`,
    fixed: {
      X1L1: { x: 50, y: 45, dir: 1 }, X1L2: { x: 90, y: 45, dir: 1 }, X1L3: { x: 130, y: 45, dir: 1 }, X1PE: { x: 185, y: 45, dir: 1 }, X1N: { x: 260, y: 505, dir: -1 },
      X2U: { x: 50, y: 365, dir: -1 }, X2V: { x: 90, y: 365, dir: -1 }, X2W: { x: 130, y: 365, dir: -1 }, X2PE: { x: 185, y: 365, dir: -1 },
      ...o.fixed,
    },
    slots: { mcb3: [{ x: 50, y: 115 }], mpcb: [{ x: 50, y: 115 }], ...o.slots },
    loads: { M1: { box: { x: 32, y: 392, w: 170, h: 45 }, lines: [50, 90, 130, 185].map((x) => [[x, 365], [x, 392]]) }, ...o.loads },
  };
}

export const setup3 = (o: Partial<CabinetSetup> & { loads: LoadDef[]; pre?: CabinetSetup['pre'] }, fourN = true): CabinetSetup => ({
  rails: 3, fuseA: 25, feedText: FEED_3, ...o,
  strips: [feed3(4, { type: '5G4', gland: 'M25', dia: '9–17' }, fourN), ...(o.strips ?? [uvwpe('X2', 2, 2.5)])],
});

/** A single-phase motor on X2: L, N, PE. */
export const setup1 = (o: Partial<CabinetSetup> & { loads: LoadDef[] }): CabinetSetup => ({
  rails: 3, fuseA: 16, feedText: FEED_1, ...o,
  strips: [feed1(['N']), pumpOut([{ id: 'X2L', label: 'L', type: 'term', power: true }, { id: 'X2N', label: 'N', type: 'termN' }, { id: 'X2PE', label: 'PE', type: 'termPE' }], '3G1.5'), ...(o.strips ?? [])],
});
