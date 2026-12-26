/** Cabinet challenges with motors, guards and sensors (SBX-CAB-11 …), after Motor Control, Machine Safety and Sensors. Part of CAB_PRACTICE. */

import { t } from '../i18n';
import { HOW, K_DEAD, K_METER, K_METHOD, K_NEUTRAL, again, clean } from '../cabinet/faultChallenges';
import { mendAll } from '../cabinet/mend';
import { BIN as NET_BIN, COMET, K_ADDRESS, K_ONE_OFF, K_POE, near, note, noted, setup as netSetup, sheet as netSheet, write } from '../cabinet/modChallenges';
import { C2, HOURS, K_COMP, K_UDP } from '../cabinet/netChallenges';
import { alive, compWorld, plug, reach, world } from '../net/net';
import { builder, type CabinetState, type LoadDef } from '../cabinet/model';
import { HOIST_A, K_DOL, K_OLR, K_REVERSE_LOCK, NAME_A, POWER, TRIP, fan, goWays, winch } from '../cabinet/mtrChallenges';
import { BASIC_BIN, K_HOLD, K_LOCK, RLY_CHALLENGES, coilOn, type CabinetChallengeDef } from '../cabinet/rlyChallenges';
import { BASE, COIL_N, DOWN, G1, K_CHANNELS, K_ESTOP, K_FAILSAFE, K_GUARD, K_RESET, MOTOR, UP, estop, free, hit, ks, outside, robot, two } from '../cabinet/safChallenges';
import { PREWIRED, TIDY, bots, motorSheet, pre, runsAfter, setup1, setup3, tap, three, tops } from '../cabinet/shared';
import { allSelectors, burnt, lit, pressId, press, simulate, tryOut, type Step } from '../cabinet/sim';
import { K_LIMIT, K_THREE_WIRE, sensor, sensorSheet, sensorStrip, setup24 } from '../cabinet/snsChallenges';
import { lnpe } from '../cabinet/trmChallenges';

const click = (id: string): Step[] => [pressId(id, true), pressId(id, false)];
const out = (st: CabinetState, steps: Step[]): string => { const r = tryOut(st, steps); return r.bad ? 'bad' : r.st.out.M1; };

const jog: CabinetChallengeDef = {
  id: 'sbx-cab-11',
  after: ['mtr-dol', 'mtr-overload'],
  title: t('Jog or run', 'Krokovat, nebo jet'),
  brief: t('A fitter wants the motor to turn only while START is held, to line things up; the operator wants it to keep running. Build the control from 96 of FT1: a red STOP, a green START and a selector. Selector on: START starts it for good. Selector off: it runs only while START is pressed.', 'Seřizovač chce, aby se motor točil jen dokud drží START, když něco vyrovnává; obsluha chce, aby běžel dál. Postav ovládání od 96 relé FT1: červené STOP, zelené START a přepínač. Zapnutý přepínač: START motor rozběhne natrvalo. Vypnutý: běží, jen dokud START držíš.') + PREWIRED,
  success: t('The selector sits in series with 13-14 and nowhere else: it takes away the memory, not the motor.', 'Přepínač je v sérii s 13-14 a nikde jinde: bere obvodu paměť, ne motor.'),
  knowledge: [K_HOLD, K_DOL, K_OLR],
  setup: setup3({
    loads: [fan({ jam: 'jam' })],
    pre: pre([['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 20], ['FT1', 'olr', 1, 80, NAME_A]], [...POWER, ['F1.2', 'FT1.95', 'red', 1]]),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'start', 'stop', 'sel', ...BASIC_BIN],
  sch: motorSheet(t('jog or run · SBX-CAB-11', 'krokovat, nebo jet · SBX-CAB-11'), {
    slots: { 'km:main': [{ x: 50, y: 205 }], 'olr:main': [{ x: 50, y: 290 }], mcb1: [{ x: 260, y: 100 }], 'olr:nc': [{ x: 260, y: 165 }], stop: [{ x: 260, y: 235 }], sw: [{ x: 260, y: 335 }, { x: 360, y: 290 }], 'km:aux': [{ x: 360, y: 360 }], 'km:coil': [{ x: 260, y: 435 }], 'km:aux2': [{ x: 450, y: 360 }], 'olr:no': [{ x: 450, y: 290 }] },
  }),
  goals: [
    { label: t('Selector on: one press of START and it keeps running.', 'Přepínač zapnutý: jeden stisk START a běží dál.'), met: (st) => out(st, [allSelectors(true)]) === 'off' && out(st, [allSelectors(true), ...tap('start')]) === 'on' },
    { label: t('Selector off: it runs only while START is held.', 'Přepínač vypnutý: běží, jen dokud držíš START.'), met: (st) => out(st, [allSelectors(false), press('start', true)]) === 'on' && out(st, [allSelectors(false), ...tap('start')]) === 'off' },
    { label: t('STOP and a trip of FT1 stop it either way.', 'STOP i vypnutí FT1 ho zastaví v obou režimech.'), met: (st) => [true, false].every((on) => { const go = [allSelectors(on), press('start', true)]; return out(st, go) === 'on' && out(st, [...go, press('stop', true)]) === 'off' && !runsAfter(st, [...go, TRIP]); }) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('stop', 2, 6).id;
    const s2 = b.put('start', 2, 32).id;
    const s3 = b.put('sel', 2, 60).id;
    b.wire('FT1.96', `${s1}.11`, 'red', 1);
    b.wire(`${s1}.12`, `${s2}.13`, 'red', 1);
    b.wire(`${s2}.13`, `${s3}.13`, 'red', 1);
    b.wire(`${s3}.14`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s2}.14`, 'red', 1);
    b.wire(`${s2}.14`, 'KM1.A1', 'red', 1);
  },
};

/** Which push-button starts M1 and which one M2, once M1 runs. */
function inTurn(st: CabinetState, f: (first: string, second: string) => boolean): boolean {
  const ids = st.devs.filter((d) => d.type === 'start').map((d) => d.id);
  const first = ids.find((id) => runsAfter(st, click(id)));
  const second = first && ids.find((id) => id !== first && runsAfter(st, [...click(first), ...click(id)], 'M2'));
  return Boolean(second) && f(first!, second!);
}
const pump = (id: string, strip: string, desc: string): LoadDef => ({ id, name: id, desc, kind: 'pump1', pins: [`${strip}L.b`, `${strip}N.b`] });
const column = (x: number): [number, number][][] => [0, 50, 100].map((d) => [[x + d, 350], [x + d, 382]]);

const inOrder: CabinetChallengeDef = {
  id: 'sbx-cab-12',
  after: ['mtr-dol', 'rly-self-holding'],
  title: t('First the cooling', 'Nejdřív chlazení'),
  brief: t('Coolant pump M1 (X2, KM1) and grinder M2 (X3, KM2). The grinder must never run dry: M2 may start only while M1 runs, and when M1 stops, M2 stops with it. Build the control from F1: one STOP for both, a START for each contactor, both hold themselves in.', 'Čerpadlo chladiva M1 (X2, KM1) a bruska M2 (X3, KM2). Bruska nikdy nesmí jet nasucho: M2 se smí rozběhnout, jen když běží M1, a když se M1 zastaví, zastaví se i M2. Postav ovládání od F1: jedno STOP pro oba, pro každý stykač jedno START, oba se drží samy.') + PREWIRED,
  success: t('The second circuit is fed from behind the first contactor’s 13-14. Conveyors in a row start like this too, the last one first.', 'Druhý obvod je napájený až za kontaktem 13-14 prvního stykače. Takhle se rozbíhají i dopravníky za sebou, poslední jako první.'),
  knowledge: [K_HOLD, K_LOCK, K_DOL],
  setup: setup1({
    strips: [lnpe('X3', 2, 1.5, 120)],
    loads: [pump('M1', 'X2', t('coolant pump', 'čerpadlo chladiva')), pump('M2', 'X3', t('grinder', 'bruska'))],
    pre: pre(
      [['Q1', 'mcb1c', 0, 30], ['F1', 'mcb1', 0, 60], ['KM1', 'km', 1, 20], ['KM2', 'km', 1, 90]],
      [
        ['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.1', 'F1.1', 'black', 2.5], ['Q1.2', 'KM1.1', 'black', 1], ['KM1.1', 'KM2.1', 'black', 1], ['KM1.2', 'X2L.t', 'black', 1], ['KM2.2', 'X3L.t', 'black', 1],
        ['X1N.b', 'X2N.t', 'lblue', 1], ['X1N.b2', 'KM1.A2', 'lblue', 1], ['KM1.A2', 'KM2.A2', 'lblue', 1], ['KM2.A2', 'X3N.t', 'lblue', 1],
      ],
    ),
  }),
  bin: ['mcb1c', 'mcb1', 'km', 'start', 'stop', ...BASIC_BIN],
  sch: {
    title: t('=A1 one after the other · SBX-CAB-12', '=A1 jeden po druhém · SBX-CAB-12'),
    fixed: {
      X1L: { x: 40, y: 45, dir: 1 }, X1PE: { x: 140, y: 45, dir: 1 }, X1N: { x: 340, y: 505, dir: -1 }, X2L: { x: 40, y: 350, dir: -1 }, X2N: { x: 90, y: 350, dir: -1 }, X2PE: { x: 140, y: 350, dir: -1 },
      X3L: { x: 190, y: 350, dir: -1 }, X3N: { x: 240, y: 350, dir: -1 }, X3PE: { x: 290, y: 350, dir: -1 },
    },
    slots: { mcb1c: [{ x: 40, y: 130 }], mcb1: [{ x: 340, y: 90 }], 'km:main': [{ x: 40, y: 240 }, { x: 190, y: 240 }], stop: [{ x: 340, y: 165 }], sw: [{ x: 340, y: 255 }, { x: 460, y: 330 }], 'km:aux': [{ x: 395, y: 255 }, { x: 515, y: 330 }], 'km:coil': [{ x: 340, y: 435 }, { x: 460, y: 435 }], 'km:aux2': [{ x: 460, y: 170 }, { x: 515, y: 170 }] },
    loads: { M1: { box: { x: 25, y: 382, w: 130, h: 45 }, lines: column(40) }, M2: { box: { x: 175, y: 382, w: 130, h: 45 }, lines: column(190) } },
  },
  goals: [
    { label: t('One START runs M1, then the other runs M2, and both keep running.', 'Jedno START rozběhne M1, potom druhé M2 a oba běží dál.'), met: (st) => inTurn(st, (a, b) => { const s = [...click(a), ...click(b)]; return runsAfter(st, s) && runsAfter(st, s, 'M2') && !runsAfter(st, click(a), 'M2'); }) },
    { label: t('M2’s START alone does nothing.', 'Samotné START pro M2 nic neudělá.'), met: (st) => inTurn(st, (_a, b) => !runsAfter(st, [pressId(b, true)], 'M2') && !runsAfter(st, [pressId(b, true)])) },
    { label: t('STOP stops both, and both stay off.', 'STOP zastaví oba a oba zůstanou stát.'), met: (st) => inTurn(st, (a, b) => ['M1', 'M2'].every((m) => !runsAfter(st, [...click(a), ...click(b), ...tap('stop')], m))) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('stop', 2, 10).id;
    const s2 = b.put('start', 2, 40).id;
    const s3 = b.put('start', 2, 70).id;
    b.wire('F1.2', `${s1}.11`, 'red', 1);
    b.wire(`${s1}.12`, `${s2}.13`, 'red', 1);
    b.wire(`${s2}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s2}.14`, 'red', 1);
    b.wire(`${s2}.14`, 'KM1.A1', 'red', 1);
    b.wire('KM1.14', `${s3}.13`, 'red', 1);
    b.wire(`${s3}.13`, 'KM2.13', 'red', 1);
    b.wire('KM2.14', `${s3}.14`, 'red', 1);
    b.wire(`${s3}.14`, 'KM2.A1', 'red', 1);
  },
};

const end = (name: string, a: string, b: string, key: string, cut: string, desc: string): LoadDef => ({ id: name, name, desc, kind: 'contact', look: 'limit', pins: [`${a}.b`], input: key, cut, contacts: [{ a: `${a}.b`, b: `${b}.b`, nc: true, n: ['21', '22'] }] });

const toTheEnd: CabinetChallengeDef = {
  id: 'sbx-cab-13',
  after: ['mtr-never-both', 'sns-limit'],
  title: t('As far as it goes', 'Až na konec'),
  brief: t('A trolley runs right (KM1) and left (KM2). Limit switch B1 on X3:1-2 opens at the right end, B2 on X3:3-4 at the left end. Build the control from 96 of FT1: one STOP, a START for each way, both hold themselves in and lock each other out. At its end the trolley stops by itself, and from there it can only drive back.', 'Vozík jezdí doprava (KM1) a doleva (KM2). Koncový spínač B1 na X3:1-2 rozepne na pravém konci, B2 na X3:3-4 na levém. Postav ovládání od 96 relé FT1: jedno STOP, pro každý směr jedno START, oba stykače se drží samy a navzájem se blokují. Na konci se vozík sám zastaví a odtud může jen zpátky.') + PREWIRED,
  success: t('Each limit switch stands in the path of one coil only. In the common line it would strand the trolley at the first end.', 'Každý koncový spínač stojí v cestě jen jedné cívce. Ve společném přívodu by vozík na prvním konci uvázl.'),
  knowledge: [K_REVERSE_LOCK, K_LIMIT, K_FAILSAFE],
  setup: setup3({
    strips: [setup3({ loads: [] }).strips[1], outside('X3', 4, 2, 110, '4×1')],
    loads: [end('B1', 'X31', 'X32', 'right', 'cutR', t('right end', 'pravý konec')), end('B2', 'X33', 'X34', 'left', 'cutL', t('left end', 'levý konec')), winch({ desc: t('trolley 3~ · 3 kW', 'vozík 3~ · 3 kW'), jam: 'jam' })],
    pre: pre(
      [['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 10], ['KM2', 'km', 1, 66], ['FT1', 'olr', 1, 122, HOIST_A]],
      [...POWER, ...three(tops('KM1'), tops('KM2'), 2.5), ...three(bots('KM2'), ['FT1.5', 'FT1.3', 'FT1.1'], 2.5), ['F1.2', 'FT1.95', 'red', 1], ['KM2.A2', 'KM1.A2', 'lblue', 1]],
    ),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('trolley · SBX-CAB-13', 'vozík · SBX-CAB-13'), {
    slots: {
      'km:main': [{ x: 50, y: 205 }, { x: 180, y: 205 }], 'olr:main': [{ x: 50, y: 300 }], mcb1: [{ x: 320, y: 75 }], 'olr:nc': [{ x: 320, y: 125 }], stop: [{ x: 320, y: 175 }], sw: [{ x: 320, y: 235 }, { x: 455, y: 235 }],
      'km:aux': [{ x: 365, y: 235 }, { x: 505, y: 235 }], 'km:aux2': [{ x: 455, y: 295 }, { x: 320, y: 295 }], 'km:coil': [{ x: 320, y: 455 }, { x: 455, y: 455 }], 'olr:no': [{ x: 240, y: 330 }],
    },
    fixed: { X1N: { x: 320, y: 510, dir: -1 }, X31: { x: 320, y: 350, dir: -1 }, X32: { x: 370, y: 350, dir: -1 }, X33: { x: 455, y: 350, dir: -1 }, X34: { x: 505, y: 350, dir: -1 } },
    loads: { B1: { box: { x: 308, y: 372, w: 78, h: 42 }, lines: [320, 370].map((x) => [[x, 350], [x, 372]]) }, B2: { box: { x: 443, y: 372, w: 78, h: 42 }, lines: [455, 505].map((x) => [[x, 350], [x, 372]]) } },
  }),
  goals: [
    { label: t('Both ways: one press and it keeps going, STOP stops it.', 'Oběma směry: jeden stisk a jede dál, STOP ho zastaví.'), met: (st) => goWays(st, (a, _b, dir) => out(st, click(a)) === dir && out(st, [...click(a), ...tap('stop')]) === 'off') },
    { label: t('Both STARTs held: one contactor only, no short.', 'Obě START držená: jen jeden stykač, žádný zkrat.'), met: (st) => goWays(st, (a, b) => ((r) => !r.bad && r.st.devs.filter((d) => d.type === 'km' && d.st.coil).length === 1)(tryOut(st, [pressId(a, true), pressId(b, true)]))) },
    { label: t('At an end it stops and will not go further, but it drives back.', 'Na konci se zastaví a dál nejede, ale zpátky ano.'), met: (st) => goWays(st, (a, b, dir) => { const key = dir === 'on' ? 'right' : 'left'; const back = dir === 'on' ? 'rev' : 'on'; return out(st, [...click(a), hit(key)]) === 'off' && out(st, [hit(key), ...click(a)]) === 'off' && out(st, [hit(key), pressId(a, true)]) === 'off' && out(st, [...click(a), hit(key), ...click(b)]) === back; }) },
    { label: t('A torn wire at a limit switch stops the drive towards it.', 'Přetržený vodič u koncového spínače zastaví jízdu k němu.'), met: (st) => goWays(st, (a, _b, dir) => out(st, click(a)) === dir && out(st, [...click(a), hit(dir === 'on' ? 'cutR' : 'cutL')]) === 'off') },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('stop', 2, 10).id;
    const s2 = b.put('start', 2, 40).id;
    const s3 = b.put('start', 2, 70).id;
    b.wire('FT1.96', `${s1}.11`, 'red', 1);
    b.wire(`${s1}.12`, `${s2}.13`, 'red', 1);
    b.wire(`${s1}.12`, `${s3}.13`, 'red', 1);
    b.wire(`${s2}.13`, 'KM1.13', 'red', 1);
    b.wire(`${s3}.13`, 'KM2.13', 'red', 1);
    b.wire('KM1.14', `${s2}.14`, 'red', 1);
    b.wire('KM2.14', `${s3}.14`, 'red', 1);
    b.wire(`${s2}.14`, 'KM2.21', 'red', 1);
    b.wire('KM2.22', 'X31.t', 'red', 1);
    b.wire('X32.t', 'KM1.A1', 'red', 1);
    b.wire(`${s3}.14`, 'KM1.21', 'red', 1);
    b.wire('KM1.22', 'X33.t', 'red', 1);
    b.wire('X34.t', 'KM2.A1', 'red', 1);
  },
};

const inSeries: CabinetChallengeDef = {
  id: 'sbx-cab-14',
  after: ['saf-relay-two', 'saf-guard'],
  title: t('One relay for both', 'Jedno relé pro obojí'),
  brief: t('The robot has an emergency stop S10 (X3:1-2 and 3-4) and a guard switch S11 (X3:5-6 and 7-8), two contacts each, and one safety relay KS1 for both. Channel 1 (S11, S12) goes through the first contact of each, channel 2 (S21, S22) through the second. 24 V on A1 and A2, a green RESET between Y1 and Y2, and 13-14 between F1 and STOP S1.', 'Robot má nouzové zastavení S10 (X3:1-2 a 3-4) a spínač krytu S11 (X3:5-6 a 7-8), oba po dvou kontaktech, a pro obojí jedno bezpečnostní relé KS1. Kanál 1 (S11, S12) vede přes první kontakt každého z nich, kanál 2 (S21, S22) přes druhý. 24 V na A1 a A2, zelený RESET mezi Y1 a Y2 a 13-14 mezi F1 a STOP S1.') + PREWIRED,
  success: t('In series, channel by channel. It saves a relay; the price is that the relay cannot tell you which of the two was opened.', 'Do série, kanál po kanálu. Ušetří to relé; cena je, že relé neprozradí, které z obou se otevřelo.'),
  knowledge: [K_CHANNELS, K_GUARD, K_ESTOP, K_RESET],
  setup: setup3({
    strips: [MOTOR, outside('X3', 8, 2, 90, '8×1')],
    loads: [
      estop('S10', 'estop', [['X31', 'X32'], ['X33', 'X34']]),
      { ...estop('S11', 'guard', [['X35', 'X36'], ['X37', 'X38']], { stuck: 'stuck' }), look: 'door', desc: t('guard', 'kryt') },
      robot(),
    ],
    pre: pre(
      [...BASE, ['G1', 'psu', 0, 120], ['KM1', 'km', 1, 10], ['S1', 'stop', 2, 6], ['S2', 'start', 2, 28]],
      [...UP, ...DOWN, COIL_N, ...G1, ['S1.12', 'S2.13', 'red', 1], ['S2.13', 'KM1.13', 'red', 1], ['KM1.14', 'S2.14', 'red', 1], ['S2.14', 'KM1.A1', 'red', 1]],
    ),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'psu', 'srel', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('guard and stop · SBX-CAB-14', 'kryt a zastavení · SBX-CAB-14'), {
    fixed: {
      X1N: { x: 240, y: 510, dir: -1 }, ...Object.fromEntries([400, 440, 475, 525].flatMap((x, i) => [[`X3${i + 1}`, { x, y: 90, dir: -1 as const }], [`X3${i + 5}`, { x, y: 205, dir: -1 as const }]])),
    },
    slots: {
      'km:main': [{ x: 50, y: 240 }], mcb1: [{ x: 240, y: 90 }], psu: [{ x: 330, y: 150 }], 'srel:pwr': [{ x: 330, y: 330 }], 'srel:in': [{ x: 412, y: 330 }], 'srel:out': [{ x: 240, y: 200 }, { x: 430, y: 490 }, { x: 490, y: 490 }],
      stop: [{ x: 240, y: 265 }], sw: [{ x: 240, y: 340 }, { x: 480, y: 410 }], 'km:aux': [{ x: 300, y: 390 }], 'km:coil': [{ x: 240, y: 440 }], 'km:aux2': [{ x: 370, y: 490 }],
    },
    loads: { S10: { box: { x: 388, y: 112, w: 150, h: 44 }, lines: [400, 440, 475, 525].map((x) => [[x, 90], [x, 112]]) }, S11: { box: { x: 388, y: 227, w: 150, h: 44 }, lines: [400, 440, 475, 525].map((x) => [[x, 205], [x, 227]]) } },
  }),
  goals: [
    { label: t('RESET, then START: the robot runs.', 'RESET, potom START: robot běží.'), met: (st) => two(st, (rst, go) => ((r) => !r.bad && !burnt(r.st) && ks(r.st) === 'on' && r.st.out.M1 === 'on')(tryOut(st, [...click(rst), ...click(go)])) && !runsAfter(st, click(go))) },
    ...(['estop', 'guard'] as const).map((key) => ({
      label: key === 'estop' ? t('S10 stops it; released, it needs RESET and START.', 'S10 ho zastaví; po uvolnění chce RESET a START.') : t('The open guard stops it; shut, it needs RESET and START.', 'Otevřený kryt ho zastaví; po zavření chce RESET a START.'),
      met: (st: CabinetState) => two(st, (rst, go) => { const on = [...click(rst), ...click(go)]; return runsAfter(st, on) && !runsAfter(st, [...on, hit(key)]) && !runsAfter(st, [hit(key), ...on]) && !runsAfter(st, [...on, hit(key), free(key), ...click(go)]) && runsAfter(st, [...on, hit(key), free(key), ...on]); }),
    })),
    { label: t('Two real channels: with one contact of the guard stuck, the other still stops it.', 'Dva opravdové kanály: když se jeden kontakt krytu zasekne, druhý robota pořád zastaví.'), met: (st) => two(st, (rst, go) => { const on = [...click(rst), ...click(go)]; const s = [...on, hit('stuck'), hit('guard')]; return runsAfter(st, on) && !runsAfter(st, s) && ks(tryOut(st, [...s, free('guard'), ...on]).st) === 'fault'; }) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k = b.put('srel', 1, 80).id;
    const s3 = b.put('start', 2, 60).id;
    b.wire('G1.+', `${k}.A1`, 'dblue', 0.75);
    b.wire('G1.-', `${k}.A2`, 'dblue', 0.75);
    for (const [x, y] of [[`${k}.S11`, 'X31.t'], ['X32.t', 'X35.t'], ['X36.t', `${k}.S12`], [`${k}.S21`, 'X33.t'], ['X34.t', 'X37.t'], ['X38.t', `${k}.S22`], [`${k}.Y1`, `${s3}.13`], [`${s3}.14`, `${k}.Y2`]]) b.wire(x, y, 'dblue', 0.75);
    b.wire('F1.2', `${k}.13`, 'red', 1);
    b.wire(`${k}.14`, 'S1.11', 'red', 1);
  },
};

const bothSee: CabinetChallengeDef = {
  id: 'sbx-cab-15',
  after: ['sns-three-wire', 'rly-self-holding'],
  title: t('Both must see it', 'Musí ho vidět oba'),
  brief: t('A steel lid is seated only when it lies flat: inductive sensors B1 (X3) and B2 (X4), both PNP, look at its two ends. Give each its 24 V from G1 and a relay of its own, K1 and K2. The green H1, 230 V from F1, lights only when both see steel.', 'Ocelové víko sedí, jen když leží rovně: na jeho dva konce se dívají indukční snímače B1 (X3) a B2 (X4), oba PNP. Dej každému 24 V z G1 a vlastní relé, K1 a K2. Zelená H1 na 230 V z F1 svítí, jen když ocel vidí oba.') + PREWIRED,
  success: t('Two contacts in series: AND, made of relays. A torn sensor cable gives a dark lamp, never a false “seated”.', 'Dva kontakty v sérii: AND z relé. Přetržený kabel snímače dá zhasnutou signálku, nikdy falešné „sedí“.'),
  knowledge: [K_THREE_WIRE, K_FAILSAFE],
  setup: setup24({
    strips: [sensorStrip('X3', 1, 130), sensorStrip('X4', 1, 185)],
    loads: [sensor('B1', 'X3', t('left end', 'levý konec'), { look: 'ind', input: 'left', cut: 'cutL' }), sensor('B2', 'X4', t('right end', 'pravý konec'), { look: 'ind', input: 'right', cut: 'cutR' })],
  }),
  bin: ['mcb1', 'psu', 'relay24', 'lamp', ...BASIC_BIN],
  sch: sensorSheet(t('lid seated · SBX-CAB-15', 'víko sedí · SBX-CAB-15'), [{ name: 'B1', strip: 'X3', x: 270 }, { name: 'B2', strip: 'X4', x: 420 }], { 'relay:coil': [{ x: 350, y: 330 }, { x: 500, y: 330 }], 'relay:con': [{ x: 200, y: 320 }, { x: 200, y: 395 }], lamp: [{ x: 216, y: 470 }] }),
  goals: [
    { label: t('Both see steel: K1 and K2 are in and H1 lights.', 'Oba vidí ocel: K1 i K2 jsou přitažená a H1 svítí.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && coilOn(r.st, 'relay24') && r.st.devs.filter((d) => d.type === 'relay24' && d.st.coil).length === 2 && lit(r.st, 'lamp'))(tryOut(st, [hit('left'), hit('right')])) },
    { label: t('Only one, or neither: H1 is dark.', 'Jen jeden, nebo žádný: H1 nesvítí.'), met: (st) => lit(tryOut(st, [hit('left'), hit('right')]).st, 'lamp') && [[], [hit('left')], [hit('right')]].every((s) => ((r) => !r.bad && !lit(r.st, 'lamp'))(tryOut(st, s))) },
    { label: t('A torn cable at either sensor: H1 is dark.', 'Přetržený kabel u kteréhokoli snímače: H1 nesvítí.'), met: (st) => lit(tryOut(st, [hit('left'), hit('right')]).st, 'lamp') && ['cutL', 'cutR'].every((k) => !lit(tryOut(st, [hit('left'), hit('right'), hit(k)]).st, 'lamp')) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k1 = b.put('relay24', 1, 10).id;
    const k2 = b.put('relay24', 1, 34).id;
    const h1 = b.put('lamp', 1, 60).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('G1.+', 'X4P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('G1.-', `${k1}.A2`, 'dblue', 0.75);
    b.wire(`${k1}.A2`, `${k2}.A2`, 'dblue', 0.75);
    b.wire(`${k2}.A2`, 'X4M.t', 'dblue', 0.75);
    b.wire('X3S.t', `${k1}.A1`, 'dblue', 0.75);
    b.wire('X4S.t', `${k2}.A1`, 'dblue', 0.75);
    b.wire('F1.2', `${k1}.11`, 'red', 1);
    b.wire(`${k1}.14`, `${k2}.11`, 'red', 1);
    b.wire(`${k2}.14`, `${h1}.X1`, 'red', 1);
    b.wire(`${h1}.X2`, 'X1N.b2', 'lblue', 1);
  },
};

const DEW = note('dew', t('Dew point in the hall', 'Rosný bod v hale'), '°C', (net, v) => near(world(net).dew, 0.05)(v));
const STANDS = t('We press START and nothing happens.', 'Mačkáme START a nic se neděje.');
const pumpCalls: CabinetChallengeDef = {
  id: 'sbx-cab-16',
  after: ['trf-call-outs', 'rly-self-holding'],
  title: t('The pump that will not', 'Čerpadlo, které nechce'),
  brief: t('Pump M1 with START, STOP and a contactor that holds itself in: you built one like it. This one has served for years, and three times it lets its people down. Listen to what they say: whether KM1 clicks, and whether the pump keeps running, halves the cabinet before you touch a probe.', 'Čerpadlo M1 se START, STOP a stykačem, který se sám drží: takové už znáš z vlastní stavby. Tohle slouží roky a třikrát své lidi zklame. Poslouchej, co říkají: jestli KM1 cvakne a jestli čerpadlo běží dál, to ti rozpůlí rozvaděč dřív, než sáhneš na hrot.') + HOW,
  success: t('Clicks but stands: the main contact. Runs only while pressed: 13-14. Does not click at all: the way to the coil, or the way back from it.', 'Cvakne, ale stojí: hlavní kontakt. Běží, jen dokud držíš: 13-14. Vůbec necvakne: cesta k cívce, nebo od ní zpátky.'),
  knowledge: [K_HOLD, K_METHOD, K_NEUTRAL, K_METER, K_DEAD],
  setup: setup1({
    loads: [pump('M1', 'X2', t('pump 230 V', 'čerpadlo 230 V'))],
    pre: pre([['Q1', 'mcb1c', 0, 30], ['F1', 'mcb1', 0, 50], ['KM1', 'km', 1, 20], ['S1', 'stop', 2, 10], ['S2', 'start', 2, 40]], [
      ['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.2', 'KM1.1', 'black', 1], ['KM1.2', 'X2L.t', 'black', 1], ['X1N.b', 'X2N.t', 'lblue', 1], ['Q1.2', 'F1.1', 'black', 1], ['F1.2', 'S1.11', 'red', 1],
      ['S1.12', 'S2.13', 'red', 1], ['S2.14', 'KM1.A1', 'red', 1], ['S1.12', 'KM1.13', 'red', 1], ['KM1.14', 'KM1.A1', 'red', 1], ['KM1.A2', 'X1N.b2', 'lblue', 1],
    ]),
    mend: {
      count: 3,
      calls: [
        { say: STANDS, part: ['KM1', 'coil'], works: ['M1'] },
        { say: STANDS, part: ['S2', '13-14'], works: ['M1'] },
        { say: STANDS, wire: ['S1.12', 'S2.13'], works: ['M1'] },
        { say: STANDS, wire: ['KM1.A2', 'X1N.b2'], works: ['M1'] },
        { say: t('It runs, but only while we hold START.', 'Běží, ale jen dokud držíme START.'), part: ['KM1', '13-14'], works: ['M1'] },
        { say: t('We hear KM1 click, but the pump stands.', 'Slyšíme, jak KM1 cvakne, ale čerpadlo stojí.'), part: ['KM1', '1-2'], works: ['M1'] },
      ],
    },
  }),
  bin: ['mcb1c', 'mcb1', 'km', 'start', 'stop', ...BASIC_BIN],
  sch: { ...RLY_CHALLENGES.find((c) => c.id === 'rly-self-holding')!.sch, title: t('=A1 pump, call-outs · SBX-CAB-16', '=A1 čerpadlo, výjezdy · SBX-CAB-16') },
  meter: true,
  goals: [
    again(t('The first call: M1 runs again.', 'První výjezd: M1 zase běží.')), again(t('The second call too.', 'Druhý výjezd taky.'), 2), again(t('And the third.', 'A třetí.'), 3),
    clean(t('At most one healthy part wasted in all three.', 'Ve všech třech přišel nazmar nejvýš jeden zdravý díl.'), 1),
  ],
  solve: (st) => mendAll(st, (s) => { press('start', true)(s); simulate(s); press('start', false)(s); simulate(s); }),
};

const handedOver: CabinetChallengeDef = {
  id: 'sbx-cab-17',
  after: ['mod-udp-hello'],
  title: t('The colleague’s laptop', 'Notebook po kolegovi'),
  brief: t('A colleague went on holiday in the middle of the job and left you the laptop: “everything is set, just read it”. Nothing answers. Sensor B1 has its factory address 192.168.1.213 and lives from the network cable, compressor C2 is at 192.168.1.45. Get both of them to talk, and write down the dew point in the hall (register 53, Int*10) and the hours until C2’s service (register 2). There are four mistakes, and the manuals count from 0.', 'Kolega odjel uprostřed práce na dovolenou a nechal ti notebook: „všechno je nastavené, stačí to přečíst“. Neodpovídá nic. Snímač B1 má tovární adresu 192.168.1.213 a žije ze síťového kabelu, kompresor C2 je na 192.168.1.45. Rozmluv oba a zapiš rosný bod v hale (registr 53, Int*10) a hodiny do servisu C2 (registr 2). Chyby jsou tu čtyři a návody počítají od 0.'),
  success: t('Power, address, protocol, register: the same order as always, and no mistake could hide.', 'Napájení, adresa, protokol, registr: pořadí jako vždycky, a žádná chyba se neschová.'),
  knowledge: [K_POE, K_ADDRESS, K_UDP, K_ONE_OFF, K_COMP],
  setup: netSetup({
    nodes: [COMET, C2], cables: [['B1:lan', 'sw:5'], ['C2:lan', 'sw:2'], ['pc:lan', 'sw:1']],
    pc: { ip: COMET.ip, mask: '255.255.255.0' }, tool: { ip: COMET.ip, addr: 53, count: 1, base: 1, proto: 'udp' },
  }, true),
  bin: NET_BIN,
  sch: netSheet,
  net: { notes: [DEW, HOURS], open: ['net'] },
  goals: [
    { label: t('B1 has power from its cable.', 'B1 má z kabelu napájení.'), met: (st) => alive(st.net!, COMET, true) },
    { label: t('The laptop has an address of its own in their network.', 'Notebook má v jejich síti vlastní adresu.'), met: (st) => 'node' in reach(st.net!, st.setup.net!, true, C2.ip) && 'node' in reach(st.net!, st.setup.net!, true, COMET.ip) },
    noted(DEW, t('The dew point is in the notebook, in °C.', 'Rosný bod je v zápisníku, ve °C.')),
    noted(HOURS, t('The hours until C2’s service are in the notebook.', 'Hodiny do servisu C2 jsou v zápisníku.')),
  ],
  solve(st) {
    const net = st.net!;
    plug(net, 'B1:lan', 'sw:3');
    net.pc.ip = '192.168.1.10';
    Object.assign(net.tool, { base: 0, proto: 'tcp' });
    write(st, DEW, world(net).dew);
    write(st, HOURS, compWorld(net).hours);
    st.feed = true;
  },
};

export const DRIVE_CAB_PRACTICE: CabinetChallengeDef[] = [jog, inOrder, toTheEnd, inSeries, bothSee, pumpCalls, handedOver];
