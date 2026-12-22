/**
 * Circuit Breakers (PRT) and its off-shoots, built in the electrical cabinet:
 * PRT-0-1 overload, PRT-0-2 the D curve, PRT-0-3 selectivity, PRT-0-4 breaking capacity,
 * PRT-1 Residual Current (30 mA, N through the RCD), PRT-2 Motor Protection (the nameplate).
 * Each brings its terminal strips and cables, the loads outside, the parts bin, the schematic
 * layout, its goals and a panel builder's answer.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { RAIL_MM, TERM_W, builder, type CabinetState, type Device, type StripDef } from './model';
import { burnt, each, has, input, lit, tryOut } from './sim';
import { BASIC_BIN, FEED_1, FEED_3, K_BREAKER, K_COLOURS, K_THREE, allLocked, feed1, wiresOk, type CabinetChallengeDef } from './rlyChallenges';
import { K_CURVES, K_SECTION, core, joined, lnpe, outStrip } from './trmChallenges';
import { isBreaker, isRcd, type PartType } from './parts';

/* ------------------------------------------------------------------ shared pieces */

/** A three-phase feed on X1 (L1 L2 L3 N PE), its cores this thick. */
const feed3 = (cs: number, cable: StripDef['cable']): StripDef => ({
  name: 'X1', rail: 0, x: 0, ext: 'top', cable,
  terms: [
    { id: 'X1L1', label: 'L1', type: 'term', src: 'L1', core: { color: 'brown', cs } },
    { id: 'X1L2', label: 'L2', type: 'term', src: 'L2', core: { color: 'black', cs } },
    { id: 'X1L3', label: 'L3', type: 'term', src: 'L3', core: { color: 'grey', cs } },
    { id: 'X1N', label: 'N', type: 'termN', src: 'N', core: { color: 'lblue', cs } },
    { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs } },
  ],
});

/** U V W PE out to a three-phase load. */
const uvwpe = (name: string, rail: number, cs: number, x?: number): StripDef => outStrip(name, rail, { type: `4G${cs}`, gland: 'M20', dia: '6–13' }, [
  { id: `${name}U`, label: 'U', type: 'term', power: true, core: { color: 'brown', cs } },
  { id: `${name}V`, label: 'V', type: 'term', power: true, core: { color: 'black', cs } },
  { id: `${name}W`, label: 'W', type: 'term', power: true, core: { color: 'grey', cs } },
  { id: `${name}PE`, label: 'PE', type: 'termPE', core: core('termPE', cs) },
], x);

/** Two single-phase loads on one cable: 1, 2, a shared N and PE. */
const twoOut = (name: string, rail: number, cs: number): StripDef => outStrip(name, rail, { type: `4G${cs}`, gland: 'M20', dia: '6–13' }, [
  { id: `${name}1`, label: '1', type: 'term', power: true, core: core('term', cs) },
  { id: `${name}2`, label: '2', type: 'term', power: true, core: core('term', cs, 'black') },
  { id: `${name}N`, label: 'N', type: 'termN', core: core('termN', cs) },
  { id: `${name}PE`, label: 'PE', type: 'termPE', core: core('termPE', cs) },
]);

const ofType = (st: CabinetState, f: (t: PartType) => boolean): Device[] => st.devs.filter((d) => f(d.type));
const allBreakersOff = each((d) => void (isBreaker(d.type) && (d.st.on = false)));
const rcdTripped = (st: CabinetState): boolean => ofType(st, isRcd).some((d) => d.st.tripped);
const shocked = (st: CabinetState): boolean => (st.alarms ?? []).some((a) => a.startsWith('shock:'));
const cooked = (st: CabinetState): boolean => (st.alarms ?? []).some((a) => a.startsWith('hot:'));

/* ------------------------------------------------------------------ knowledge */

export const K_OVERLOAD: KnowledgeCard = {
  title: t('Overload and short circuit', 'Přetížení a zkrat'),
  html: t(
    '<p>A breaker has two trips in one case:</p><ul><li><b>thermal</b>: a bimetal strip the current warms. A little too much current, for a long time, bends it until it trips. EN 60898: it holds <b>1.13 ×</b> its rating for an hour and more, and trips by <b>1.45 ×</b> within the hour. That is an <b>overload</b>: too many things on one circuit.</li><li><b>magnetic</b>: a coil that yanks the latch open within milliseconds on a <b>short circuit</b>, hundreds of amps.</li></ul><p>Add up what runs on a breaker at once. 8.7 A of heater and 3 A of pump is 11.7 A, more than a C10 holds (11.3 A): it trips after a few minutes, every time. Split the loads.</p>',
    '<p>Jistič má v jednom pouzdře dvě spouště:</p><ul><li><b>tepelnou</b>: dvojkov, který proud zahřívá. O něco víc proudu po dlouhou dobu ho ohne, až jistič vypne. EN 60898: <b>1.13×</b> jmenovitý proud vydrží hodinu i déle, při <b>1.45×</b> vypne do hodiny. To je <b>přetížení</b>: moc spotřebičů na jednom obvodu.</li><li><b>elektromagnetickou</b>: cívku, která při <b>zkratu</b>, stovkách ampér, vytrhne západku během milisekund.</li></ul><p>Sečti, co na jističi běží současně. 8.7 A topení a 3 A čerpadla je 11.7 A, víc, než C10 vydrží (11.3 A): po pár minutách vypadne, pokaždé. Rozděl spotřebiče.</p>',
  ),
  wiki: 'Overcurrent', // i18n-ignore
};
export const K_INRUSH: KnowledgeCard = {
  title: t('Switch-on current', 'Zapínací proud'),
  html: t(
    '<p>Some loads gulp at the moment they are switched on: a motor about 7 × its running current until it spins up, a <b>transformer</b> 10–20 × for a few milliseconds while its iron core magnetises, LED drivers and power supplies while their capacitors charge.</p><p>A 1 kVA transformer runs on 4.3 A but takes about 65 A for an instant. A C10 may trip instantly from 50 A: it trips at every switch-on. A <b>D10</b> trips instantly only from 100 A, and still guards the 1 mm² wire like any 10 A breaker.</p>',
    '<p>Některé spotřebiče se v okamžiku zapnutí pořádně napijí: motor asi 7× svůj provozní proud, než se roztočí, <b>transformátor</b> 10–20× na pár milisekund, než se zmagnetuje jeho železné jádro, LED zdroje a napáječe, než se nabijí jejich kondenzátory.</p><p>Transformátor 1 kVA běží na 4.3 A, ale na okamžik si vezme asi 65 A. C10 smí vypnout okamžitě už od 50 A: vypadne při každém zapnutí. <b>D10</b> vypíná okamžitě až od 100 A a vodič 1 mm² chrání stejně jako každý jiný jistič 10 A.</p>',
  ),
  wiki: 'Inrush_current',
};
export const K_SELECT: KnowledgeCard = {
  title: t('Selectivity', 'Selektivita'),
  html: t(
    '<p>A fault should switch off only its own circuit: the breaker <b>nearest the fault</b> trips, everything upstream holds. That is <b>selectivity</b>.</p><ul><li>Every load or group gets its own branch breaker.</li><li>The main breaker in front of them is <b>bigger</b>: C16 in front of C10s. Two alike in a row trip together.</li><li>On a hard short with miniature breakers this works only partly: a big enough fault current can reach both magnetic trips. Where it really matters, the main is a fuse or a selective main breaker, checked against the makers’ selectivity tables.</li></ul>',
    '<p>Porucha má vypnout jen svůj vlastní obvod: vypadne jistič <b>nejblíž poruše</b>, všechno před ním vydrží. To je <b>selektivita</b>.</p><ul><li>Každý spotřebič nebo skupina má vlastní jistič vývodu.</li><li>Hlavní jistič před nimi je <b>větší</b>: C16 před jističi C10. Dva stejné za sebou vypadnou spolu.</li><li>Při tvrdém zkratu to s jističi funguje jen zčásti: dost velký zkratový proud dosáhne na elektromagnetické spouště obou. Kde na tom opravdu záleží, je hlavní ochranou pojistka nebo selektivní hlavní jistič, ověřený podle tabulek selektivity výrobce.</li></ul>',
  ),
  wiki: 'Power-system_protection',
};
export const K_ICN: KnowledgeCard = {
  title: t('Breaking capacity', 'Vypínací schopnost'),
  html: t(
    '<p>Near a big transformer a short can drive thousands of amps: the <b>prospective short-circuit current</b> Ik, which the network operator or a calculation gives for the feed point. A breaker must be able to break it: its <b>breaking capacity</b> Icn, printed in a box on its front.</p><ul><li><b>6000</b>: OEZ LTE, 6 kA, homes and small buildings</li><li><b>10000</b>: OEZ LTN, 10 kA, industry, near the transformer</li></ul><p>A breaker asked to break more than it can does not just trip: its arc does not go out, it can burst, and the fuse in front has to clear the fault. Two breakers of the same rating and curve are not the same part.</p>',
    '<p>Blízko velkého transformátoru může zkrat hnát tisíce ampér: <b>předpokládaný zkratový proud</b> Ik, který pro místo připojení udá distributor nebo výpočet. Jistič ho musí umět vypnout: jeho <b>vypínací schopnost</b> Icn je v rámečku na čelní straně.</p><ul><li><b>6000</b>: OEZ LTE, 6 kA, byty a menší budovy</li><li><b>10000</b>: OEZ LTN, 10 kA, průmysl, blízko transformátoru</li></ul><p>Jistič, po kterém se chce vypnout víc, než umí, jen tak nevypadne: oblouk v něm nezhasne, může se roztrhnout a poruchu musí vypnout pojistka před ním. Dva jističe stejného proudu a charakteristiky nejsou stejný přístroj.</p>',
  ),
  wiki: 'Breaking_capacity',
};
export const K_RCD: KnowledgeCard = {
  title: t('The residual-current device', 'Proudový chránič'),
  html: t(
    '<p>A breaker guards wires, not people: 30 mA through a person’s chest can stop the heart, and a C10 would not even notice 30 A. A <b>residual-current device</b> (RCD) compares the current going out on L with the current coming back on N, in a ring core both pass through. If they differ by its <b>30 mA</b>, the rest went somewhere else, through someone to earth, and it trips within 30 ms.</p><p>It has no overcurrent trip of its own: a breaker goes with it. Its <b>T</b> button leaks a test current past N: press it every few months, it must trip.</p>',
    '<p>Jistič chrání vodiče, ne lidi: 30 mA přes hrudník může zastavit srdce a C10 by si nevšiml ani 30 A. <b>Proudový chránič</b> porovnává proud, který odchází po L, s proudem, který se vrací po N, v prstencovém jádře, kterým oba procházejí. Když se liší o jeho <b>30 mA</b>, zbytek odtekl jinudy, přes někoho do země, a chránič do 30 ms vypne.</p><p>Vlastní nadproudovou spoušť nemá: patří k němu jistič. Jeho tlačítko <b>T</b> pustí zkušební proud mimo N: zmáčkni ho jednou za pár měsíců, musí vypadnout.</p>',
  ),
  wiki: 'Residual-current_device',
};
export const K_RCD_N: KnowledgeCard = {
  title: t('N goes through the RCD too', 'I N vede přes chránič'),
  html: t(
    '<p>Behind an RCD, the circuit’s <b>N comes from the RCD’s N output</b>, never from the main N bar. A load whose L goes through the RCD but whose N returns past it looks, to the RCD, like current lost to earth: it trips the moment the load switches on.</p><p>The other way round fails too: a load fed from before the RCD whose N goes back through it. Keep each circuit’s L and N together: both behind the RCD, or neither.</p>',
    '<p>Za chráničem se <b>N bere z výstupu N chrániče</b>, nikdy z hlavní přípojnice N. Spotřebič, jehož L vede přes chránič, ale N se vrací mimo něj, vypadá pro chránič jako proud, který utekl do země: vypadne, jakmile se spotřebič zapne.</p><p>Obráceně to nefunguje taky: spotřebič napájený před chráničem, jehož N se vrací přes něj. Drž L a N každého obvodu pohromadě: obojí za chráničem, nebo ani jedno.</p>',
  ),
  wiki: 'Ground_and_neutral',
};
export const K_MOTOR: KnowledgeCard = {
  title: t('Motor protection', 'Ochrana motoru'),
  html: t(
    '<p>A miniature breaker is sized for the wire. A motor needs closer protection: jam its shaft and it draws a little more than its rated current, not enough to trip a C16, but enough to cook its winding in a quarter of an hour.</p><p>A <b>motor circuit breaker</b> (Schneider GV2ME10: 4–6.3 A) has a thermal trip you <b>set on a dial</b> to the current on the motor’s <b>nameplate</b>. It holds 1.05 × the setting and trips at 1.2 × (IEC 60947-4-1, class 10). Its magnetic trip, fixed at 91 A, lets the start through. It also trips if a phase is lost.</p>',
    '<p>Jistič se dimenzuje podle vodiče. Motor potřebuje ochranu těsnější: zablokuj mu hřídel a vezme si o něco víc než jmenovitý proud, málo na to, aby vypadl C16, ale dost na to, aby se mu za čtvrt hodiny upeklo vinutí.</p><p><b>Motorový spouštěč</b> (Schneider GV2ME10: 4–6.3 A) má tepelnou spoušť, kterou <b>nastavíš na číselníku</b> na proud ze <b>štítku</b> motoru. Vydrží 1.05× nastavení a vypne při 1.2× (IEC 60947-4-1, třída 10). Jeho zkratová spoušť, pevně na 91 A, pustí rozběh. Vypne i při výpadku fáze.</p>',
  ),
  wiki: 'Motor_controller',
};

/* ------------------------------------------------------------------ PRT-0-1 */

const overload: CabinetChallengeDef = {
  id: 'prt-overload',
  title: t('Overload', 'Přetížení'),
  brief: t('A workshop: heater E1 on X2 (2 kW, 8.7 A) and two pumps M1, M2 on X3 (3 A each). Someone ran all three through one C10 and it trips after a few minutes, every day. Try it first: wire everything through one C10, switch the feed on, and watch. Then share the loads among breakers so that all three run together and nothing trips. A 20 A fuse guards the feed.', 'Dílna: topení E1 na X2 (2 kW, 8.7 A) a dvě čerpadla M1, M2 na X3 (každé 3 A). Někdo pustil všechny tři přes jeden C10 a ten každý den po pár minutách vypadne. Nejdřív to zkus: zapoj všechno přes jeden C10, zapni přívod a sleduj. Pak rozděl spotřebiče mezi jističe tak, aby běžely všechny tři zároveň a nic nevypadlo. Přívod jistí pojistka 20 A.'),
  success: t('8.7 A on one C10, 6 A on the other: each breaker carries what it can hold all day. Adding up the loads is the first job of every circuit.', '8.7 A na jednom C10, 6 A na druhém: každý jistič nese, co vydrží celý den. Sečíst spotřebiče je první práce u každého obvodu.'),
  intro: {
    kicker: t('Automation · Circuit Breakers', 'Automatizace · Jističe'),
    headline: t('What trips, and why', 'Co vypadne a proč'),
    body: t('A breaker is not just a switch that sometimes goes off. It has two trips inside, a slow one for overloads and a fast one for shorts, and a rating, a curve and a breaking capacity that must suit what it guards. Pick them wrong and it trips for nothing, or not when it must.', 'Jistič není jen vypínač, který občas cvakne. Má v sobě dvě spouště, pomalou na přetížení a rychlou na zkrat, a jmenovitý proud, charakteristiku a vypínací schopnost, které musí sedět k tomu, co chrání. Zvol je špatně a vypadne pro nic, nebo nevypadne, když má.'),
    tools: [t('Loads with their running current, added up per breaker', 'Spotřebiče s provozním proudem, sečtené na každém jističi'), t('Buttons out by the loads: a short in a cable, a person touching, a jammed shaft', 'Tlačítka u spotřebičů venku: zkrat v kabelu, dotyk člověka, zablokovaná hřídel'), t('New parts: a D-curve breaker, a 10 kA breaker, an RCD, a motor breaker', 'Nové přístroje: jistič s charakteristikou D, jistič 10 kA, proudový chránič, motorový spouštěč')],
    knowledge: [t('Thermal and magnetic trips', 'Tepelná a elektromagnetická spoušť'), t('Inrush current and the D curve', 'Záběrový proud a charakteristika D'), t('Selectivity and breaking capacity', 'Selektivita a vypínací schopnost')],
  },
  knowledge: [K_OVERLOAD, K_CURVES, K_SECTION],
  setup: {
    rails: 2,
    fuseA: 20,
    feedText: FEED_1,
    strips: [
      {
        name: 'X1', rail: 0, x: 0, ext: 'top', cable: { type: '3G4', gland: 'M20', dia: '6–13' },
        terms: [
          { id: 'X1L', label: 'L', type: 'term', src: 'L1', core: { color: 'brown', cs: 4 } },
          { id: 'X1N', label: 'N', type: 'termN', src: 'N', core: { color: 'lblue', cs: 4 } },
          { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs: 4 } },
        ],
      },
      lnpe('X2', 1, 1.5, 20),
      twoOut('X3', 1, 1.5),
    ],
    loads: [
      { id: 'E1', name: 'E1', desc: t('heater 2 kW · 8.7 A', 'topení 2 kW · 8.7 A'), kind: 'heater1', pins: ['X2L.b', 'X2N.b'], amps: 8.7 },
      { id: 'M1', name: 'M1', desc: t('pump · 3 A', 'čerpadlo · 3 A'), kind: 'pump1', pins: ['X31.b', 'X3N.b'], amps: 3 },
      { id: 'M2', name: 'M2', desc: t('pump · 3 A', 'čerpadlo · 3 A'), kind: 'pump1', pins: ['X32.b', 'X3N.b'], amps: 3 },
    ],
  },
  bin: ['mcb1c', 'mcb1', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 workshop · PRT-0-1', '=A1 dílna · PRT-0-1'),
    fixed: {
      X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 440, y: 50, dir: 1 }, X1PE: { x: 490, y: 50, dir: 1 },
      X2L: { x: 60, y: 340, dir: -1 }, X2N: { x: 100, y: 355, dir: -1 }, X2PE: { x: 140, y: 370, dir: -1 },
      X31: { x: 260, y: 340, dir: -1 }, X32: { x: 340, y: 340, dir: -1 }, X3N: { x: 440, y: 355, dir: -1 }, X3PE: { x: 490, y: 370, dir: -1 },
    },
    slots: { mcb1c: [{ x: 60, y: 190 }, { x: 260, y: 190 }, { x: 340, y: 230 }], mcb1: [{ x: 160, y: 190 }] },
    loads: {
      E1: { box: { x: 40, y: 400, w: 120, h: 50 }, lines: [[[60, 340], [60, 400]], [[100, 355], [100, 400]], [[140, 370], [140, 400]]] },
      M1: { box: { x: 235, y: 400, w: 90, h: 50 }, lines: [[[260, 340], [260, 400]], [[440, 355], [440, 385], [300, 385], [300, 400]]] },
      M2: { box: { x: 335, y: 400, w: 90, h: 50 }, lines: [[[340, 340], [340, 400]], [[440, 385], [440, 395], [400, 395], [400, 400]], [[490, 370], [490, 392], [410, 392], [410, 400]]] },
    },
  },
  goals: [
    {
      label: t('E1, M1 and M2 all run at once, and nothing trips, not even after minutes.', 'E1, M1 i M2 běží zároveň a nic nevypadne, ani po minutách.'),
      met: (st) => ((r) => !r.bad && ['E1', 'M1', 'M2'].every((m) => r.st.out[m] === 'on'))(tryOut(st, [])),
    },
    {
      label: t('Every load is behind a breaker: all breakers off, all three stop.', 'Každý spotřebič je za jističem: všechny jističe vypnuté, všechny tři stojí.'),
      met: (st) => ofType(st, isBreaker).length > 0 && ['E1', 'M1', 'M2'].every((m) => tryOut(st, [allBreakersOff]).st.out[m] === 'off'),
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q1 = b.put('mcb1c', 0, 30);
    const q2 = b.put('mcb1c', 0, 50);
    b.bridge(1, RAIL_MM - 4 * TERM_W, 2);
    b.wire('X1L.b', `${q1.id}.1`, 'black', 4);
    b.wire(`${q1.id}.1`, `${q2.id}.1`, 'black', 4);
    b.wire(`${q1.id}.2`, 'X2L.t', 'black', 1);
    b.wire(`${q2.id}.2`, 'X31.t', 'black', 1);
    b.wire('X1N.b', 'X2N.t', 'lblue', 1);
    b.wire('X1N.b', 'X3N.t', 'lblue', 1);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 1);
    b.wire('X1PE.b', 'X3PE.t', 'gy', 1);
  },
};

/* ------------------------------------------------------------------ PRT-0-2 */

const dCurve: CabinetChallengeDef = {
  id: 'prt-d-curve',
  title: t('The D curve', 'Charakteristika D'),
  brief: t('X2 feeds T1, a 1 kVA transformer for a machine’s 24 V lighting: 4.3 A running, about 15 × that for an instant at switch-on. Guard it with a 10 A breaker, but which one? The bin has B6, C10 and D10. Try them: switch the feed on and see which one lets T1 come on.', 'X2 napájí T1, transformátor 1 kVA pro osvětlení stroje na 24 V: za chodu 4.3 A, v okamžiku zapnutí asi patnáctkrát víc. Jisti ho jističem 10 A, ale kterým? V zásobníku je B6, C10 a D10. Vyzkoušej je: zapni přívod a sleduj, se kterým T1 naběhne.'),
  success: t('65 A for a few milliseconds: past a C10’s instant trip (50 A), well below a D10’s (100 A). Same 10 A, same 1 mm² wire, a later letter.', '65 A na pár milisekund: přes okamžitou spoušť C10 (50 A), hluboko pod spouští D10 (100 A). Stejných 10 A, stejný vodič 1 mm², jen pozdější písmeno.'),
  knowledge: [K_INRUSH, K_CURVES, K_OVERLOAD],
  setup: {
    rails: 1,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), lnpe('X2', 0, 1.5)],
    loads: [{ id: 'T1', name: 'T1', desc: t('transformer 230/24 V · 1 kVA · 4.3 A', 'transformátor 230/24 V · 1 kVA · 4.3 A'), kind: 'xfmr', pins: ['X2L.b', 'X2N.b'], amps: 4.3, inrush: 15 }],
  },
  bin: ['mcb1', 'mcb1c', 'mcb1d', ...BASIC_BIN],
  sch: {
    title: t('=A1 transformer · PRT-0-2', '=A1 transformátor · PRT-0-2'),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 110, y: 50, dir: 1 }, X1PE: { x: 160, y: 50, dir: 1 }, X2L: { x: 60, y: 350, dir: -1 }, X2N: { x: 110, y: 350, dir: -1 }, X2PE: { x: 160, y: 350, dir: -1 } },
    slots: { mcb1d: [{ x: 60, y: 180 }], mcb1c: [{ x: 60, y: 180 }], mcb1: [{ x: 60, y: 180 }] },
    loads: { T1: { box: { x: 40, y: 380, w: 150, h: 60 }, lines: [[[60, 350], [60, 380]], [[110, 350], [110, 380]], [[160, 350], [160, 380]]] } },
  },
  goals: [
    {
      label: t('T1 switches on and stays on: nothing trips.', 'T1 se zapne a zůstane zapnutý: nic nevypadne.'),
      met: (st) => ((r) => !r.bad && r.st.out.T1 === 'on')(tryOut(st, [])),
    },
    {
      label: t('T1 is behind a breaker: switch it off and T1 goes dead.', 'T1 je za jističem: vypni ho a T1 je bez napětí.'),
      met: (st) => ofType(st, isBreaker).length > 0 && tryOut(st, []).st.out.T1 === 'on' && tryOut(st, [allBreakersOff]).st.out.T1 === 'off',
    },
    { label: t('PE goes to T1’s case.', 'PE vede na kostru T1.'), met: (st) => joined(st, 'X1PE.t', 'X2PE.t') },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1d', 0, 30);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X1N.b', 'X2N.t', 'lblue', 1);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 1);
  },
};

/* ------------------------------------------------------------------ PRT-0-3 */

const selectivity: CabinetChallengeDef = {
  id: 'prt-selectivity',
  title: t('Selectivity', 'Selektivita'),
  brief: t('Pumps M1 and M2 hang on X2 (4 A each); pilot light H1 shows the cabinet has power. Everything goes through a main breaker Q1, a 3-pole C16. Behind it each pump and the light get a breaker of their own, so a fault in one switches off only that one. Then try it: set off a short in a pump’s cable, out by the pump. Only its own breaker may trip.', 'Čerpadla M1 a M2 visí na X2 (každé 4 A); signálka H1 ukazuje, že je rozvaděč pod napětím. Všechno jde přes hlavní jistič Q1, 3pólový C16. Za ním dostane každé čerpadlo i signálka vlastní jistič, aby porucha v jednom vypnula jen ten jeden. Pak to vyzkoušej: venku u čerpadla vyvolej zkrat v jeho kabelu. Vypadnout smí jen jeho vlastní jistič.'),
  success: t('A short in M2’s cable: Q3 trips, Q1 holds, M1 pumps on and H1 stays lit. The fault stays where it happened.', 'Zkrat v kabelu M2: vypadne Q3, Q1 vydrží, M1 čerpá dál a H1 svítí. Porucha zůstala tam, kde vznikla.'),
  knowledge: [K_SELECT, K_OVERLOAD, K_THREE],
  setup: {
    rails: 2,
    fuseA: 25,
    feedText: FEED_3,
    strips: [feed3(4, { type: '5G4', gland: 'M25', dia: '9–17' }), twoOut('X2', 1, 1.5)],
    loads: [
      { id: 'M1', name: 'M1', desc: t('pump · 4 A', 'čerpadlo · 4 A'), kind: 'pump1', pins: ['X21.b', 'X2N.b'], fault: 'fault1' },
      { id: 'M2', name: 'M2', desc: t('pump · 4 A', 'čerpadlo · 4 A'), kind: 'pump1', pins: ['X22.b', 'X2N.b'], fault: 'fault2' },
    ],
  },
  bin: ['mcb3', 'mcb1c', 'mcb1', 'lamp', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 main and branches · PRT-0-3', '=A1 hlavní jistič a vývody · PRT-0-3'),
    fixed: {
      X1L1: { x: 70, y: 45, dir: 1 }, X1L2: { x: 110, y: 45, dir: 1 }, X1L3: { x: 150, y: 45, dir: 1 }, X1N: { x: 420, y: 45, dir: 1 }, X1PE: { x: 480, y: 45, dir: 1 },
      X21: { x: 70, y: 370, dir: -1 }, X22: { x: 170, y: 370, dir: -1 }, X2N: { x: 230, y: 385, dir: -1 }, X2PE: { x: 270, y: 400, dir: -1 },
    },
    slots: { mcb3: [{ x: 70, y: 130 }], mcb1c: [{ x: 70, y: 260 }, { x: 170, y: 260 }, { x: 250, y: 260 }], mcb1: [{ x: 360, y: 230 }], lamp: [{ x: 360, y: 350 }] },
    loads: {
      M1: { box: { x: 45, y: 425, w: 100, h: 50 }, lines: [[[70, 370], [70, 425]], [[230, 385], [230, 412], [120, 412], [120, 425]]] },
      M2: { box: { x: 155, y: 425, w: 130, h: 50 }, lines: [[[170, 370], [170, 425]], [[230, 412], [230, 425]], [[270, 400], [270, 425]]] },
    },
  },
  goals: [
    {
      label: t('M1 and M2 pump and H1 lights, all through the main breaker Q1 (C16): Q1 off, everything off.', 'M1 a M2 čerpají a H1 svítí, vše přes hlavní jistič Q1 (C16): Q1 vypnutý, vše vypnuté.'),
      met: (st) => {
        const on = tryOut(st, []);
        const off = tryOut(st, [each((d) => void (d.type === 'mcb3' && (d.st.on = false)))]).st;
        return has(st, 'mcb3') && !on.bad && on.st.out.M1 === 'on' && on.st.out.M2 === 'on' && lit(on.st, 'lamp') && off.out.M1 === 'off' && off.out.M2 === 'off' && !lit(off, 'lamp');
      },
    },
    {
      label: t('A short in M2’s cable trips only M2’s own breaker: Q1 holds, M1 pumps on, H1 stays lit.', 'Zkrat v kabelu M2 vyhodí jen vlastní jistič M2: Q1 vydrží, M1 čerpá dál, H1 svítí.'),
      met: (st) => ((s) => !s.fuse && s.out.M1 === 'on' && s.out.M2 === 'off' && lit(s, 'lamp') && ofType(s, (x) => x === 'mcb3').every((d) => d.st.on))(tryOut(st, [input('fault2', true)]).st),
    },
    {
      label: t('And a short in M1’s cable: M2 pumps on, H1 stays lit.', 'A zkrat v kabelu M1: M2 čerpá dál, H1 svítí.'),
      met: (st) => ((s) => !s.fuse && s.out.M2 === 'on' && s.out.M1 === 'off' && lit(s, 'lamp') && ofType(s, (x) => x === 'mcb3').every((d) => d.st.on))(tryOut(st, [input('fault1', true)]).st),
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q1 = b.put('mcb3', 0, 35);
    const q2 = b.put('mcb1c', 0, 90);
    const q3 = b.put('mcb1c', 0, 108);
    const f1 = b.put('mcb1', 0, 126);
    const h1 = b.put('lamp', 0, 146);
    b.wire('X1L1.b', `${q1.id}.1`, 'black', 4);
    b.wire('X1L2.b', `${q1.id}.3`, 'black', 4);
    b.wire('X1L3.b', `${q1.id}.5`, 'black', 4);
    b.wire(`${q1.id}.2`, `${q2.id}.1`, 'black', 2.5);
    b.wire(`${q1.id}.4`, `${q3.id}.1`, 'black', 2.5);
    b.wire(`${q1.id}.6`, `${f1.id}.1`, 'black', 2.5);
    b.wire(`${q2.id}.2`, 'X21.t', 'black', 1);
    b.wire(`${q3.id}.2`, 'X22.t', 'black', 1);
    b.wire(`${f1.id}.2`, `${h1.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, 'X1N.b', 'lblue', 0.75);
    b.wire('X1N.b', 'X2N.t', 'lblue', 1);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 2.5);
  },
};

/* ------------------------------------------------------------------ PRT-0-4 */

const breakingCapacity: CabinetChallengeDef = {
  id: 'prt-breaking-capacity',
  title: t('Breaking capacity', 'Vypínací schopnost'),
  brief: t('This cabinet stands right next to the plant’s transformer: a short here can drive up to 9 kA (Ik, on the feed’s label). Heater E1 on X2 (9 kW) needs a 3-pole C16, and the bin has two that look alike. Look at the boxed number on each, wire E1, then set off a short in its cable and see which breaker survives it.', 'Tento rozvaděč stojí hned vedle transformátoru závodu: zkrat tu může hnát až 9 kA (Ik, na štítku přívodu). Topení E1 na X2 (9 kW) potřebuje 3pólový C16 a v zásobníku jsou dva, které vypadají stejně. Podívej se na číslo v rámečku na každém, zapoj E1, pak vyvolej zkrat v jeho kabelu a sleduj, který jistič ho přežije.'),
  success: t('6000 or 10000 in the little box: 6 kA or 10 kA. Here only the LTN can break the short; the LTE would burst and leave it to the fuse.', '6000, nebo 10000 v malém rámečku: 6 kA, nebo 10 kA. Tady zkrat vypne jen LTN; LTE by se roztrhl a nechal to na pojistce.'),
  knowledge: [K_ICN, K_OVERLOAD, K_SECTION],
  setup: {
    rails: 2,
    fuseA: 32,
    ik: 9,
    feedText: FEED_3,
    strips: [feed3(6, { type: '5G6', gland: 'M32', dia: '13–21' }), uvwpe('X2', 1, 2.5)],
    loads: [{ id: 'E1', name: 'E1', desc: t('heater 3 × 3 kW', 'topení 3 × 3 kW'), kind: 'heater3', pins: ['X2U.b', 'X2V.b', 'X2W.b'], fault: 'fault' }],
  },
  bin: ['mcb3', 'mcb3n', ...BASIC_BIN],
  sch: {
    title: t('=A1 heater near the transformer · PRT-0-4', '=A1 topení u transformátoru · PRT-0-4'),
    fixed: {
      X1L1: { x: 90, y: 45, dir: 1 }, X1L2: { x: 130, y: 45, dir: 1 }, X1L3: { x: 170, y: 45, dir: 1 }, X1N: { x: 360, y: 45, dir: 1 }, X1PE: { x: 420, y: 45, dir: 1 },
      X2U: { x: 90, y: 340, dir: -1 }, X2V: { x: 130, y: 340, dir: -1 }, X2W: { x: 170, y: 340, dir: -1 }, X2PE: { x: 420, y: 340, dir: -1 },
    },
    slots: { mcb3: [{ x: 90, y: 180 }], mcb3n: [{ x: 90, y: 180 }] },
    loads: { E1: { box: { x: 70, y: 380, w: 370, h: 50 }, lines: [[[90, 340], [90, 380]], [[130, 340], [130, 380]], [[170, 340], [170, 380]], [[420, 340], [420, 380]]] } },
  },
  goals: [
    {
      label: t('E1 heats on all three phases through a 3-pole C16.', 'E1 topí na všech třech fázích přes 3pólový C16.'),
      met: (st) => ofType(st, isBreaker).length > 0 && ((r) => !r.bad && r.st.out.E1 === 'on')(tryOut(st, [])) && tryOut(st, [allBreakersOff]).st.out.E1 === 'off',
    },
    {
      label: t('A short in E1’s cable: the breaker clears it and survives, the feed fuse holds.', 'Zkrat v kabelu E1: jistič ho vypne a přežije, pojistka přívodu vydrží.'),
      met: (st) => ofType(st, isBreaker).length > 0 && ((s) => !s.fuse && !burnt(s) && s.out.E1 === 'off')(tryOut(st, [input('fault', true)]).st),
    },
    { label: t('PE goes to E1.', 'PE vede k E1.'), met: (st) => joined(st, 'X1PE.t', 'X2PE.t') },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb3n', 0, 50);
    b.wire('X1L1.b', `${q.id}.1`, 'black', 6);
    b.wire('X1L2.b', `${q.id}.3`, 'black', 6);
    b.wire('X1L3.b', `${q.id}.5`, 'black', 6);
    b.wire(`${q.id}.2`, 'X2U.t', 'black', 2.5);
    b.wire(`${q.id}.4`, 'X2V.t', 'black', 2.5);
    b.wire(`${q.id}.6`, 'X2W.t', 'black', 2.5);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 2.5);
  },
};

/* ------------------------------------------------------------------ PRT-1-1 */

const rcd30: CabinetChallengeDef = {
  id: 'prt-rcd-30ma',
  title: t('30 mA', '30 mA'),
  brief: t('Pond pump M1 on X2 runs in the garden, in water. Its cable will crack one day, and someone will reach in. A breaker Q1 (C10) guards the wire; add the RCD Q2 (30 mA), with both L and N through it. Then set off the fault out by the pump: someone touches the cracked case.', 'Jezírkové čerpadlo M1 na X2 běží na zahradě, ve vodě. Jeho kabel jednou praskne a někdo do vody sáhne. Jistič Q1 (C10) chrání vodič; přidej proudový chránič Q2 (30 mA), přes který vede L i N. Pak venku u čerpadla vyvolej poruchu: někdo sáhne na prasklý kryt.'),
  success: t('A few milliamps went to earth through a hand, never came back on N, and Q2 was off in 30 ms. The C10 never noticed: it is there for the wire.', 'Pár miliampér odteklo přes ruku do země, po N se nevrátilo a Q2 byl do 30 ms venku. C10 si ničeho nevšiml: ten je tu kvůli vodiči.'),
  knowledge: [K_RCD, K_RCD_N, K_COLOURS],
  setup: {
    rails: 1,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), lnpe('X2', 0, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t('pond pump · 1.2 A', 'jezírkové čerpadlo · 1.2 A'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'], amps: 1.2, leak: 'leak' }],
  },
  bin: ['mcb1c', 'rcd', ...BASIC_BIN],
  sch: {
    title: t('=A1 pond pump · PRT-1-1', '=A1 jezírkové čerpadlo · PRT-1-1'),
    fixed: { X1L: { x: 80, y: 50, dir: 1 }, X1N: { x: 120, y: 50, dir: 1 }, X1PE: { x: 220, y: 50, dir: 1 }, X2L: { x: 80, y: 370, dir: -1 }, X2N: { x: 120, y: 370, dir: -1 }, X2PE: { x: 220, y: 370, dir: -1 } },
    slots: { mcb1c: [{ x: 80, y: 140 }], rcd: [{ x: 80, y: 260 }] },
    loads: { M1: { box: { x: 60, y: 400, w: 180, h: 50 }, lines: [[[80, 370], [80, 400]], [[120, 370], [120, 400]], [[220, 370], [220, 400]]] } },
  },
  goals: [
    {
      label: t('M1 pumps through Q1 (C10) and an RCD, and nothing trips.', 'M1 čerpá přes Q1 (C10) a proudový chránič a nic nevypadne.'),
      met: (st) => has(st, 'mcb1c') && has(st, 'rcd') && ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [])),
    },
    {
      label: t('Someone touches the cracked pump: the RCD trips, M1 stops, nobody gets hurt.', 'Někdo sáhne na prasklé čerpadlo: chránič vypadne, M1 se zastaví, nikomu se nic nestane.'),
      met: (st) => ((s) => rcdTripped(s) && s.out.M1 === 'off' && !shocked(s))(tryOut(st, [input('leak', true)]).st),
    },
    { label: t('PE goes to the pump.', 'PE vede k čerpadlu.'), met: (st) => joined(st, 'X1PE.t', 'X2PE.t') },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q1 = b.put('mcb1c', 0, 30);
    const q2 = b.put('rcd', 0, 52);
    b.wire('X1L.b', `${q1.id}.1`, 'black', 2.5);
    b.wire(`${q1.id}.2`, `${q2.id}.1`, 'black', 1);
    b.wire(`${q2.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X1N.b', `${q2.id}.3`, 'lblue', 1);
    b.wire(`${q2.id}.4`, 'X2N.t', 'lblue', 1);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 1);
  },
};

/* ------------------------------------------------------------------ PRT-1-2 */

const rcdN: CabinetChallengeDef = {
  id: 'prt-rcd-n',
  title: t('N through the RCD', 'N přes chránič'),
  brief: t('Two garden pumps on X2, M1 and M2, share one RCD Q1, each behind its own C10. The cabinet light H1 (F1, B6) must not go dark when someone outside touches a pump, so it stays in front of the RCD. Mind where each N comes from: the pumps’ N from the RCD’s N output, H1’s from X1:N.', 'Dvě zahradní čerpadla na X2, M1 a M2, sdílejí jeden proudový chránič Q1, každé za vlastním C10. Signálka H1 (F1, B6) nesmí zhasnout, když venku někdo sáhne na čerpadlo, takže zůstane před chráničem. Hlídej, odkud bere který obvod N: čerpadla z výstupu N chrániče, H1 z X1:N.'),
  success: t('L and N of each circuit together: the pumps both behind the RCD, H1 both in front of it. A touch outside darkens the garden, not the cabinet.', 'L a N každého obvodu pohromadě: čerpadla obojí za chráničem, H1 obojí před ním. Dotyk venku zhasne zahradu, ne rozvaděč.'),
  knowledge: [K_RCD_N, K_RCD, K_BREAKER],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), twoOut('X2', 1, 1.5)],
    loads: [
      { id: 'M1', name: 'M1', desc: t('pond pump · 1.2 A', 'jezírkové čerpadlo · 1.2 A'), kind: 'pump1', pins: ['X21.b', 'X2N.b'], amps: 1.2, leak: 'leak1' },
      { id: 'M2', name: 'M2', desc: t('fountain pump · 1.2 A', 'čerpadlo fontány · 1.2 A'), kind: 'pump1', pins: ['X22.b', 'X2N.b'], amps: 1.2, leak: 'leak2' },
    ],
  },
  bin: ['rcd', 'mcb1c', 'mcb1', 'lamp', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 garden pumps · PRT-1-2', '=A1 zahradní čerpadla · PRT-1-2'),
    fixed: {
      X1L: { x: 80, y: 45, dir: 1 }, X1N: { x: 120, y: 45, dir: 1 }, X1PE: { x: 480, y: 45, dir: 1 },
      X21: { x: 80, y: 390, dir: -1 }, X22: { x: 200, y: 390, dir: -1 }, X2N: { x: 240, y: 405, dir: -1 }, X2PE: { x: 280, y: 420, dir: -1 },
    },
    slots: { rcd: [{ x: 80, y: 130 }], mcb1c: [{ x: 80, y: 260 }, { x: 200, y: 260 }], mcb1: [{ x: 400, y: 200 }], lamp: [{ x: 400, y: 330 }] },
    loads: {
      M1: { box: { x: 55, y: 445, w: 110, h: 50 }, lines: [[[80, 390], [80, 445]], [[240, 405], [240, 432], [130, 432], [130, 445]]] },
      M2: { box: { x: 175, y: 445, w: 125, h: 50 }, lines: [[[200, 390], [200, 445]], [[240, 432], [240, 445]], [[280, 420], [280, 445]]] },
    },
  },
  goals: [
    {
      label: t('M1 and M2 pump, H1 lights, and nothing trips.', 'M1 a M2 čerpají, H1 svítí a nic nevypadne.'),
      met: (st) => has(st, 'rcd') && ((r) => !r.bad && r.st.out.M1 === 'on' && r.st.out.M2 === 'on' && lit(r.st, 'lamp'))(tryOut(st, [])),
    },
    {
      label: t('Someone touches M1: the RCD trips, both pumps stop, H1 stays lit.', 'Někdo sáhne na M1: chránič vypadne, obě čerpadla stojí, H1 svítí dál.'),
      met: (st) => ((s) => rcdTripped(s) && s.out.M1 === 'off' && s.out.M2 === 'off' && lit(s, 'lamp') && !shocked(s))(tryOut(st, [input('leak1', true)]).st),
    },
    {
      label: t('Someone touches M2: the same.', 'Někdo sáhne na M2: totéž.'),
      met: (st) => ((s) => rcdTripped(s) && s.out.M2 === 'off' && lit(s, 'lamp') && !shocked(s))(tryOut(st, [input('leak2', true)]).st),
    },
    {
      label: t('Each pump behind a C10 of its own, H1 behind F1 (B6).', 'Každé čerpadlo za vlastním C10, H1 za F1 (B6).'),
      met: (st) => {
        const pumps = (s: CabinetState): string[] => ['M1', 'M2'].filter((m) => s.out[m] === 'on');
        const offs = ofType(st, (x) => x === 'mcb1c').map((q) => pumps(tryOut(st, [each((d) => void (d.id === q.id && (d.st.on = false)))]).st));
        return offs.some((p) => p.join() === 'M2') && offs.some((p) => p.join() === 'M1') && has(st, 'mcb1') && !lit(tryOut(st, [each((d) => void (d.type === 'mcb1' && (d.st.on = false)))]).st, 'lamp');
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q1 = b.put('rcd', 0, 22);
    const q2 = b.put('mcb1c', 0, 60);
    const q3 = b.put('mcb1c', 0, 78);
    const f1 = b.put('mcb1', 0, 98);
    const h1 = b.put('lamp', 0, 118);
    b.wire('X1L.b', `${q1.id}.1`, 'black', 2.5);
    b.wire('X1L.b', `${f1.id}.1`, 'black', 2.5);
    b.wire(`${q1.id}.2`, `${q2.id}.1`, 'black', 2.5);
    b.wire(`${q2.id}.1`, `${q3.id}.1`, 'black', 2.5);
    b.wire(`${q2.id}.2`, 'X21.t', 'black', 1);
    b.wire(`${q3.id}.2`, 'X22.t', 'black', 1);
    b.wire('X1N.b', `${q1.id}.3`, 'lblue', 1);
    b.wire(`${q1.id}.4`, 'X2N.t', 'lblue', 1);
    b.wire(`${f1.id}.2`, `${h1.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, 'X1N.b', 'lblue', 0.75);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 1);
  },
};

/* ------------------------------------------------------------------ PRT-2-1 */

const NAMEPLATE_A = 4.8;

const nameplate: CabinetChallengeDef = {
  id: 'prt-mpcb-nameplate',
  title: t('The nameplate', 'Štítek motoru'),
  brief: t(`Conveyor motor M1 on X2: three-phase, 2.2 kW, and its nameplate says ${NAMEPLATE_A} A at 400 V. Feed it through the motor breaker Q1 (GV2ME10) and set its thermal trip to the nameplate current: tap Q1, then − and +. A 3-pole C16 would run it too; try what each does when the belt jams.`, `Motor dopravníku M1 na X2: třífázový, 2.2 kW a na štítku má ${NAMEPLATE_A} A při 400 V. Napájej ho přes motorový spouštěč Q1 (GV2ME10) a nastav jeho tepelnou spoušť na proud ze štítku: klepni na Q1, pak − a +. Rozběhl by ho i 3pólový C16; vyzkoušej, co který udělá, když se pás zasekne.`),
  success: t('Jammed, M1 draws 5.8 A: a C16 never notices, the GV2 set to 4.8 A trips before the winding cooks. Set to the nameplate, not to the top of the dial.', 'Zablokovaný M1 bere 5.8 A: C16 si toho nikdy nevšimne, GV2 nastavený na 4.8 A vypne dřív, než se vinutí upeče. Nastavuj podle štítku, ne na konec stupnice.'),
  knowledge: [K_MOTOR, K_OVERLOAD, K_THREE],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_3,
    strips: [feed3(2.5, { type: '5G2.5', gland: 'M25', dia: '9–17' }), uvwpe('X2', 1, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t(`conveyor motor 3~ · 2.2 kW · ${NAMEPLATE_A} A`, `motor dopravníku 3~ · 2.2 kW · ${NAMEPLATE_A} A`), kind: 'motor3', pins: ['X2U.b', 'X2V.b', 'X2W.b'], amps: NAMEPLATE_A, jam: 'jam' }],
  },
  bin: ['mpcb', 'mcb3', ...BASIC_BIN],
  sch: {
    title: t('=A1 conveyor motor · PRT-2-1', '=A1 motor dopravníku · PRT-2-1'),
    fixed: {
      X1L1: { x: 90, y: 45, dir: 1 }, X1L2: { x: 130, y: 45, dir: 1 }, X1L3: { x: 170, y: 45, dir: 1 }, X1N: { x: 360, y: 45, dir: 1 }, X1PE: { x: 420, y: 45, dir: 1 },
      X2U: { x: 90, y: 340, dir: -1 }, X2V: { x: 130, y: 340, dir: -1 }, X2W: { x: 170, y: 340, dir: -1 }, X2PE: { x: 420, y: 340, dir: -1 },
    },
    slots: { mpcb: [{ x: 90, y: 180 }], mcb3: [{ x: 90, y: 180 }] },
    loads: { M1: { box: { x: 70, y: 380, w: 370, h: 50 }, lines: [[[90, 340], [90, 380]], [[130, 340], [130, 380]], [[170, 340], [170, 380]], [[420, 340], [420, 380]]] } },
  },
  goals: [
    {
      label: t('M1 runs through the motor breaker Q1, and nothing trips.', 'M1 běží přes motorový spouštěč Q1 a nic nevypadne.'),
      met: (st) => has(st, 'mpcb') && ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [])) && tryOut(st, [each((d) => void (d.type === 'mpcb' && (d.st.on = false)))]).st.out.M1 === 'off',
    },
    {
      label: t(`Q1’s thermal trip is set to M1’s nameplate current, ${NAMEPLATE_A} A.`, `Tepelná spoušť Q1 je nastavená na proud ze štítku M1, ${NAMEPLATE_A} A.`),
      met: (st) => ofType(st, (x) => x === 'mpcb').some((d) => Math.abs((d.set ?? 0) - NAMEPLATE_A) < 1e-6),
    },
    {
      label: t('The belt jams: Q1 trips and M1 stops before its winding cooks.', 'Pás se zasekne: Q1 vypadne a M1 se zastaví dřív, než se mu upeče vinutí.'),
      met: (st) => has(st, 'mpcb') && ((s) => s.out.M1 === 'off' && !cooked(s) && s.devs.some((d) => d.type === 'mpcb' && d.st.tripped))(tryOut(st, [input('jam', true)]).st),
    },
    { label: t('PE goes to the motor.', 'PE vede k motoru.'), met: (st) => joined(st, 'X1PE.t', 'X2PE.t') },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mpcb', 0, 50);
    q.set = NAMEPLATE_A;
    b.wire('X1L1.b', `${q.id}.1`, 'black', 2.5);
    b.wire('X1L2.b', `${q.id}.3`, 'black', 2.5);
    b.wire('X1L3.b', `${q.id}.5`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X2U.t', 'black', 1);
    b.wire(`${q.id}.4`, 'X2V.t', 'black', 1);
    b.wire(`${q.id}.6`, 'X2W.t', 'black', 1);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 1);
  },
};

export const PRT_CHALLENGES: CabinetChallengeDef[] = [overload, dCurve, selectivity, breakingCapacity, rcd30, rcdN, nameplate];
