/**
 * The Cabinet sandbox (Rozvodnice): a free cabinet with a three-phase feed and three things
 * outside to run (a heater, a pump and a float switch in a tank), or in their place a 24 V machine
 * for a PLC; no goals, and every part from
 * the cabinet challenges the player has finished.
 */

import { t } from '../i18n';
import { RAIL_MM, TERM_W } from './model';
import { BIN_ORDER, type PartType } from './parts';
import { CAB_BASICS, CAB_CHALLENGES, type CabinetChallengeDef } from './cabChallenges';
import type { Plant } from '../plc/plants';
import { MACHINE, plantSheet, plantStrip } from './plcSetup';

export const CABINET_SANDBOX_ID = 'cabinet-sandbox';

/** Parts from every cabinet challenge finished so far, in the bin's usual order. */
export function cabinetSandboxBin(completed: (challengeId: string) => boolean): PartType[] {
  const met = new Set(Object.values(CAB_CHALLENGES).filter((c) => completed(c.id)).flatMap((c) => c.bin));
  // The network switch stays out: the free cabinet has no network to put on it yet.
  return BIN_ORDER.filter((p) => met.has(p) && p !== 'esw');
}

export function cabinetSandbox(bin: PartType[], machine: Plant | null = null): CabinetChallengeDef {
  const def = heaterPumpFloat(bin);
  if (!machine) return def;
  const { strip, load } = plantStrip(machine, 2);
  const sheet = plantSheet(machine, { in: 210, out: 330, ana: 492, plus: 180, zero: 466, y: 225, top: 78 });
  const slots = def.sch.slots;
  return {
    ...def,
    brief: t(
      `A free cabinet: three phases come in on X1. Outside, on X2, stands a 24 V machine for a PLC: ${machine.title}. Give it +24 V on X2:+, wire its contacts and loads to a PLC, and write the program in the Code window.`,
      `Volná rozvodnice: na X1 přicházejí tři fáze. Venku na X2 stojí stroj na 24 V pro PLC: ${machine.title}. Přiveď mu +24 V na X2:+, jeho kontakty a zátěže zapoj do PLC a program napiš v okně Kód.`,
    ),
    setup: { ...def.setup, strips: [def.setup.strips[0], strip], loads: [load] },
    sch: {
      ...def.sch,
      fixed: { X1L1: { x: 35, y: 45, dir: 1 }, X1L2: { x: 68, y: 45, dir: 1 }, X1L3: { x: 101, y: 45, dir: 1 }, X1N: { x: 134, y: 45, dir: 1 }, X1PE: { x: 186, y: 45, dir: 1 }, ...sheet.fixed },
      slots: { ...slots, mcb1: [{ x: 48, y: 110 }, { x: 100, y: 110 }, ...slots.mcb1], psu: [{ x: 60, y: 225 }], 'patron:pwr': [{ x: 48, y: 350 }], 'patron:in': [{ x: 210, y: 350 }], 'patron:out': [{ x: 330, y: 350 }], 'patron:ana': [{ x: 492, y: 350 }], mcb3: [{ x: 60, y: 430 }], mcb1c: [{ x: 200, y: 430 }], 'km:main': [{ x: 60, y: 490 }, { x: 200, y: 490 }], 'relay:coil': [{ x: 330, y: 430 }, { x: 380, y: 430 }], 'relay:con': [{ x: 330, y: 490 }, { x: 380, y: 490 }], 'km:coil': [{ x: 430, y: 430 }, { x: 480, y: 430 }] },
      loads: { [MACHINE]: sheet.load },
      dense: 'X2',
    },
  };
}

function heaterPumpFloat(bin: PartType[]): CabinetChallengeDef {
  // Outputs spread along the bottom rail, so the things outside have room: heater X2, pump X3, float X4.
  const x4 = RAIL_MM - 2 * TERM_W;
  const x3 = Math.round(RAIL_MM / 2 - 1.5 * TERM_W);
  const x2 = 0;
  return {
    id: CABINET_SANDBOX_ID,
    title: t('Cabinet', 'Rozvodnice'),
    brief: t(
      'A free cabinet: three phases come in on X1. Outside wait a 9 kW heater E1 (X2), a pump M1 (X3) and a float switch B1 in a tank (X4, tap the tank). Build whatever you like with the parts you have met; the wire checks still watch colours and cross-sections.',
      'Volná rozvodnice: na X1 přicházejí tři fáze. Venku čeká topení E1 o 9 kW (X2), čerpadlo M1 (X3) a plovákový spínač B1 v nádrži (X4, klepni na nádrž). Postav, co chceš, z přístrojů, které už znáš; kontrola vodičů dál hlídá barvy a průřezy.',
    ),
    success: '',
    knowledge: CAB_BASICS,
    setup: {
      enclosure: 'metal',
      fuseA: 25,
      feedText: '3/N/PE ~ 400/230 V 50 Hz',
      strips: [
        {
          name: 'X1', rail: 0, x: 0, ext: 'top', cable: { type: '5G4', gland: 'M25', dia: '9–17' },
          terms: [
            { id: 'X1L1', label: 'L1', type: 'term', src: 'L1', core: { color: 'brown', cs: 4 } },
            { id: 'X1L2', label: 'L2', type: 'term', src: 'L2', core: { color: 'black', cs: 4 } },
            { id: 'X1L3', label: 'L3', type: 'term', src: 'L3', core: { color: 'grey', cs: 4 } },
            { id: 'X1N', label: 'N', type: 'termN4', src: 'N', core: { color: 'lblue', cs: 4 } },
            { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs: 4 } },
          ],
        },
        {
          name: 'X2', rail: 2, x: x2, ext: 'bot', cable: { type: '4G2.5', gland: 'M20', dia: '6–13' },
          terms: [
            { id: 'X2U', label: 'U', type: 'term', power: true, core: { color: 'brown', cs: 2.5 } },
            { id: 'X2V', label: 'V', type: 'term', power: true, core: { color: 'black', cs: 2.5 } },
            { id: 'X2W', label: 'W', type: 'term', power: true, core: { color: 'grey', cs: 2.5 } },
            { id: 'X2PE', label: 'PE', type: 'termPE', core: { color: 'gy', cs: 2.5 } },
          ],
        },
        {
          name: 'X3', rail: 2, x: x3, ext: 'bot', cable: { type: '3G1.5', gland: 'M20', dia: '6–13' },
          terms: [
            { id: 'X3A', label: '1', type: 'term', power: true, core: { color: 'brown', cs: 1.5 } },
            { id: 'X3N', label: 'N', type: 'termN', core: { color: 'lblue', cs: 1.5 } },
            { id: 'X3PE', label: 'PE', type: 'termPE', core: { color: 'gy', cs: 1.5 } },
          ],
        },
        {
          name: 'X4', rail: 2, x: x4, ext: 'bot', cable: { type: '2×0.75', gland: 'M16', dia: '4.5–10' },
          terms: [
            { id: 'X4A', label: '1', type: 'term', core: { color: 'brown', cs: 0.75 } },
            { id: 'X4B', label: '2', type: 'term', core: { color: 'lblue', cs: 0.75 } },
          ],
        },
      ],
      loads: [
        { id: 'E1', name: 'E1', desc: t('heater 3 × 3 kW', 'topení 3 × 3 kW'), kind: 'heater3', pins: ['X2U.b', 'X2V.b', 'X2W.b'] },
        { id: 'M1', name: 'M1', desc: t('pump', 'čerpadlo'), kind: 'pump1', pins: ['X3A.b', 'X3N.b'] },
        { id: 'B1', name: 'B1', desc: t('float switch', 'plovák'), kind: 'float', pins: ['X4A.b', 'X4B.b'], input: 'float' },
      ],
    },
    bin,
    sch: {
      title: t('=A1 free cabinet', '=A1 volná rozvodnice'),
      fixed: {
        X1L1: { x: 40, y: 45, dir: 1 }, X1L2: { x: 70, y: 45, dir: 1 }, X1L3: { x: 100, y: 45, dir: 1 }, X1PE: { x: 160, y: 45, dir: 1 }, X1N: { x: 510, y: 495, dir: -1 },
        X2U: { x: 40, y: 390, dir: -1 }, X2V: { x: 70, y: 390, dir: -1 }, X2W: { x: 100, y: 390, dir: -1 }, X2PE: { x: 130, y: 390, dir: -1 },
        X3A: { x: 190, y: 390, dir: -1 }, X3N: { x: 220, y: 390, dir: -1 }, X3PE: { x: 250, y: 390, dir: -1 },
        X4A: { x: 310, y: 390, dir: -1 }, X4B: { x: 360, y: 390, dir: -1 },
      },
      slots: {
        mcb3: [{ x: 40, y: 110 }], mcb1c: [{ x: 190, y: 110 }], mcb1: [{ x: 260, y: 110 }, { x: 320, y: 110 }, { x: 380, y: 110 }],
        'km:main': [{ x: 40, y: 230 }, { x: 190, y: 230 }], 'km:coil': [{ x: 420, y: 330 }, { x: 470, y: 330 }],
        'km:aux': [{ x: 420, y: 270 }, { x: 470, y: 270 }], 'km:aux2': [{ x: 510, y: 270 }, { x: 510, y: 210 }],
        'relay:coil': [{ x: 320, y: 330 }, { x: 370, y: 330 }], 'relay:con': [{ x: 320, y: 230 }, { x: 370, y: 230 }],
        psu: [{ x: 280, y: 170 }], 'patron:pwr': [{ x: 110, y: 330 }], 'patron:in': [{ x: 180, y: 270 }], 'patron:out': [{ x: 180, y: 330 }], sw: [{ x: 420, y: 200 }, { x: 470, y: 200 }], stop: [{ x: 420, y: 150 }], 'olr:main': [{ x: 40, y: 310 }], 'olr:nc': [{ x: 370, y: 170 }], 'olr:no': [{ x: 510, y: 150 }],
        'tmr:coil': [{ x: 270, y: 330 }], 'tmr:con': [{ x: 270, y: 260 }], 'srel:pwr': [{ x: 180, y: 160 }], 'srel:in': [{ x: 275, y: 60 }], 'srel:out': [{ x: 320, y: 280 }, { x: 440, y: 90 }, { x: 500, y: 90 }], lamp: [{ x: 510, y: 330 }, { x: 510, y: 390 }],
      },
      loads: {
        E1: { box: { x: 25, y: 420, w: 120, h: 40 }, lines: [[[40, 390], [40, 420]], [[70, 390], [70, 420]], [[100, 390], [100, 420]], [[130, 390], [130, 420]]] },
        M1: { box: { x: 175, y: 420, w: 90, h: 40 }, lines: [[[190, 390], [190, 420]], [[220, 390], [220, 420]], [[250, 390], [250, 420]]] },
        B1: { box: { x: 295, y: 420, w: 80, h: 40 }, lines: [[[310, 390], [310, 420]], [[360, 390], [360, 420]]] },
      },
    },
    goals: [],
    solve() {},
  };
}
