/**
 * PCB Maker sandbox challenges (SBX-PCB-01 …): boards to lay out again, for practice. Each opens
 * once the PCB Maker's library has its footprints and its tools are unlocked (see practice.ts).
 */

import { t } from '../i18n';
import { LAYER_NAMES, type Netlist } from '../pcb/model';
import {
  CLEAN, CURRENT_CARD, GROUND_CARD, LAYERS_CARD, PLACED, PLACEMENT_CARD, PLANE_CARD, POUR_CARD, POUR_GND, RATSNEST_CARD, RETURN_CARD, ROUTED, ROUTING_CARD, SIZE_CARD, THT_SMD_CARD, WIDTH_TOOL_CARD, ZONE_CLEARANCE_CARD,
  fp, groundBelow, layHint, pcbHint, poured, widePaths, zoneHint,
  type PcbChallengeDef, type PcbTools, type PowerPath,
} from '../pcb/pcbChallenges';

export const pcbId = (n: number): string => `sbx-pcb-${String(n).padStart(2, '0')}`;

const LED_NETS: Netlist = { '+9V': ['J1.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['D1.1', 'J1.2'] };
const TWO_LEDS: Netlist = { '+9V': ['J1.1', 'R1.1', 'R2.1'], LED1: ['R1.2', 'D1.2'], LED2: ['R2.2', 'D2.2'], GND: ['J1.2', 'D1.1', 'D2.1'] };
const TOP: PcbTools = { layers: ['F'], vias: false, move: false };
const TOP_MOVE: PcbTools = { layers: ['F'], vias: false, move: true };

const p1: PcbChallengeDef = {
  id: pcbId(1),
  title: t('Two branches on one layer', 'Dvě větve v jedné vrstvě'),
  brief: t('Two LEDs, each with its own 470 Ω, from J1. The parts are already placed: route everything on the top copper.', 'Dvě LED, každá s vlastním 470 Ω, z J1. Součástky už jsou rozmístěné: propoj všechno v horní mědi.'),
  success: t('Five tracks, no crossings: the placement made it possible.', 'Pět spojů, žádné křížení: umožnilo to rozmístění.'),
  board: { w: 30, h: 22 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 10.16), fp('R1', 'R_THT', '470 Ω', 15.24, 5.08), fp('R2', 'R_THT', '470 Ω', 15.24, 10.16), fp('D1', 'LED_THT', 'red', 22.86, 17.78), fp('D2', 'LED_THT', 'green', 15.24, 17.78)],
  netlist: TWO_LEDS,
  tools: TOP,
  goals: [ROUTED, CLEAN],
  knowledge: [RATSNEST_CARD, ROUTING_CARD],
  hint: (ctx) => pcbHint(ctx, TOP),
};

const p2: PcbChallengeDef = {
  id: pcbId(2),
  title: t('Three branches', 'Tři větve'),
  brief: t('Three LEDs, each with its own resistor, from one battery connector. Place the parts yourself, then route them on the top.', 'Tři LED, každá s vlastním rezistorem, z jednoho konektoru baterie. Rozmísti součástky sám a pak je propoj nahoře.'),
  success: t('Placement decided most of it: short ratsnest, no crossings, easy tracks.', 'Většinu rozhodlo rozmístění: krátké vzdušné spoje, žádné křížení, snadné spoje.'),
  board: { w: 36, h: 26 },
  footprints: [
    fp('J1', 'BAT_2P', '9 V', -6.35, 3.81),
    fp('R1', 'R_THT', '470 Ω', -10.16, 8.89),
    fp('R2', 'R_THT', '470 Ω', -10.16, 12.7),
    fp('R3', 'R_THT', '470 Ω', -10.16, 16.51),
    fp('D1', 'LED_THT', 'red', -6.35, 21.59),
    fp('D2', 'LED_THT', 'green', -13.97, 21.59),
    fp('D3', 'LED_THT', 'red', -6.35, 27.94),
  ],
  netlist: { '+9V': ['J1.1', 'R1.1', 'R2.1', 'R3.1'], LED1: ['R1.2', 'D1.2'], LED2: ['R2.2', 'D2.2'], LED3: ['R3.2', 'D3.2'], GND: ['J1.2', 'D1.1', 'D2.1', 'D3.1'] },
  tools: TOP_MOVE,
  goals: [PLACED, ROUTED, CLEAN],
  knowledge: [PLACEMENT_CARD, ROUTING_CARD],
  hint: (ctx) => pcbHint(ctx, TOP_MOVE),
};

const p3: PcbChallengeDef = {
  id: pcbId(3),
  title: t('Small again', 'Zase malé'),
  brief: t('The LED circuit in 0805 surface-mount parts, a green LED this time. Route it on the top: zoom in, the pads are tiny.', 'Obvod s LED v pouzdrech 0805 pro povrchovou montáž, tentokrát se zelenou LED. Propoj ho nahoře: přibliž si to, plošky jsou maličké.'),
  success: t('Three tracks on a board the size of a fingernail.', 'Tři spoje na desce velké jako nehet.'),
  board: { w: 16, h: 11 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 5.08), fp('R1', 'R_0805', '470 Ω', 10.16, 2.54), fp('D1', 'LED_0805', 'green', 10.16, 7.62)],
  netlist: LED_NETS,
  tools: TOP,
  goals: [ROUTED, CLEAN],
  knowledge: [THT_SMD_CARD, SIZE_CARD],
  hint: (ctx) => pcbHint(ctx, TOP),
};

const SIDES: PcbTools = { layers: ['F', 'B'], vias: true, move: false };
const p4: PcbChallengeDef = {
  id: pcbId(4),
  title: t('Down through a via', 'Dolů přes prokov'),
  brief: t('Route + and the LED on the top; take GND from the SMD LED’s cathode down through a via and along the bottom to J1’s − pin.', 'Veď + a LED nahoře; GND vezmi z katody SMD LED dolů přes prokov a po spodní straně k pinu − konektoru J1.'),
  success: t('Top for the signals, bottom for ground, a via between.', 'Nahoře signály, dole zem, mezi nimi prokov.'),
  board: { w: 20, h: 12 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 6.35), fp('R1', 'R_0805', '470 Ω', 12.7, 3.81), fp('D1', 'LED_0805', 'red', 12.7, 8.89, 180)],
  netlist: LED_NETS,
  tools: SIDES,
  goals: [ROUTED, { id: 'below', label: t(`GND runs on the bottom (${LAYER_NAMES.B}), through a via`, `GND vede dole (${LAYER_NAMES.B}), přes prokov`), met: groundBelow }, CLEAN],
  knowledge: [LAYERS_CARD, GROUND_CARD],
  hint(ctx) {
    const h = pcbHint(ctx, SIDES);
    if (h.level === 'good' && !groundBelow(ctx)) return { level: 'info', text: t('Joined, but GND is not underneath: route from D1 pad 1, press V for a via, carry on along the bottom to J1 pin 2.', 'Propojeno, ale GND nevede dole: veď spoj z plošky 1 diody D1, stiskni V pro prokov a pokračuj dole k pinu 2 konektoru J1.') };
    return h;
  },
};

const ZONES: PcbTools = { layers: ['F'], vias: false, move: false, zones: true };
const p5: PcbChallengeDef = {
  id: pcbId(5),
  title: t('Route, then pour', 'Propoj a rozlij'),
  brief: t('Route +9V and the LED net yourself, then pour GND as a zone over the whole board: no GND track.', 'Propoj sám +9V a síť LED a pak rozlij GND jako zónu přes celou desku: žádný spoj GND.'),
  success: t('Tracks first, pour last: the copper flows round what is already there.', 'Nejdřív spoje, rozlitá měď nakonec: oteče to, co už na desce je.'),
  board: { w: 30, h: 20 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 5.08, 10.16), fp('R1', 'R_THT', '470 Ω', 16.51, 6.35), fp('D1', 'LED_THT', 'red', 16.51, 13.97)],
  netlist: LED_NETS,
  tools: ZONES,
  goals: [POUR_GND, ROUTED, CLEAN],
  knowledge: [POUR_CARD, ZONE_CLEARANCE_CARD],
  hint: (ctx) => zoneHint(ctx, ZONES),
};

const PLANE: PcbTools = { layers: ['F', 'B'], vias: true, move: false, zones: true };
const p6: PcbChallengeDef = {
  id: pcbId(6),
  title: t('A plane underneath', 'Plocha vespod'),
  brief: t('Route + and the LED on the top, make the whole bottom a GND zone, and drop the SMD LED’s cathode into it through a via.', 'Veď + a LED nahoře, udělej z celé spodní strany zónu GND a katodu SMD LED do ní spusť prokovem.'),
  success: t('A ground plane, built from nothing.', 'Zemní plocha, postavená od nuly.'),
  board: { w: 20, h: 12 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 6.35), fp('R1', 'R_0805', '470 Ω', 12.7, 3.81), fp('D1', 'LED_0805', 'red', 12.7, 8.89, 180)],
  netlist: LED_NETS,
  tools: PLANE,
  goals: [{ id: 'plane', label: t(`A GND zone on the bottom (${LAYER_NAMES.B})`, `Zóna GND dole (${LAYER_NAMES.B})`), met: (ctx) => poured(ctx, 'GND', 'B') }, POUR_GND, ROUTED, CLEAN],
  knowledge: [PLANE_CARD, LAYERS_CARD],
  hint: (ctx) => zoneHint(ctx, PLANE),
};

const WIDE: PcbTools = { layers: ['F'], vias: false, move: false, widths: true };
const FAN_PATHS: PowerPath[] = [
  { net: '+12V', from: 'J1.1', to: 'J2.1' },
  { net: 'GND', from: 'J2.2', to: 'J1.2' },
];
const p7: PcbChallengeDef = {
  id: pcbId(7),
  title: t('A pump on 1.5 A', 'Čerpadlo na 1.5 A'),
  brief: t('A 12 V pump on J2 draws 1.5 A; an LED shows the power. Route the pump’s two paths wide enough for 1.5 A, the LED thin.', 'Čerpadlo 12 V na J2 bere 1.5 A; LED ukazuje napájení. Veď obě cesty čerpadla dost široké pro 1.5 A a LED tence.'),
  success: t('Wide where the amps go, thin where they do not.', 'Široké, kudy jdou ampéry, tenké, kudy ne.'),
  board: { w: 40, h: 25 },
  footprints: [fp('J1', 'TERM_2P', '12 V', 5.08, 12.7, 90), fp('J2', 'TERM_2P', t('pump', 'čerpadlo'), 34.29, 12.7, 90), fp('R1', 'R_THT', '1 kΩ', 19.05, 10.16, 90), fp('D1', 'LED_THT', 'green', 19.05, 20.32, 270)],
  netlist: { '+12V': ['J1.1', 'J2.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['J2.2', 'J1.2', 'D1.1'] },
  currents: { '+12V': 1.5, GND: 1.5, LED: 0.01 },
  tools: WIDE,
  goals: [widePaths('wide', t('The pump’s path (+12V and GND, J1 to J2) wide enough for 1.5 A', 'Cesta čerpadla (+12V a GND, z J1 do J2) dost široká pro 1.5 A'), FAN_PATHS, 1.5), ROUTED, CLEAN],
  knowledge: [CURRENT_CARD, WIDTH_TOOL_CARD, RETURN_CARD],
  hint: (ctx) => layHint(ctx, WIDE, FAN_PATHS, 1.5, true),
};

export const PCB_PRACTICE: PcbChallengeDef[] = [p1, p2, p3, p4, p5, p6, p7];
