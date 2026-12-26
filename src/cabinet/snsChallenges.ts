/**
 * Sensors (SNS) and its off-shoots, built in the electrical cabinet: SNS-0-1 a limit switch,
 * SNS-0-2 three wires, SNS-0-3 a light barrier, SNS-1 Proximity (inductive and capacitive),
 * SNS-2 NPN or PNP (to a relay, to a PLC input).
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { K_SINK } from '../plc/plcChallenges';
import { builder, type CabinetSetup, type CabinetState, type LoadDef, type StripDef } from './model';
import { BASIC_BIN, FEED_1, K_HOLD, K_RELAY, K_SIGNAL, coilOn, feed1, type CabinetChallengeDef } from './rlyChallenges';
import { K_FAILSAFE, outside } from './safChallenges';
import { outStrip } from './trmChallenges';
import type { SchLayout } from './schematicDraw';
import { PREWIRED, TIDY, pre, runsAfter, setup1, tap, type PrePart, type PreWire } from './shared';
import { burnt, input, lit, press, selector, tryOut, type Step } from './sim';

/* ------------------------------------------------------------------ knowledge */

export const K_LIMIT: KnowledgeCard = {
  title: t('Limit switches', 'Koncové spínače'),
  html: t(
    '<p>The oldest sensor there is: something runs into a lever, and the lever moves contacts. A <b>limit switch</b> (Telemecanique XCKN2118P20) has two:</p><ul><li><b>21-22</b> (NC) opens: to <b>stop</b> what is moving. Break its wire and the machine stops too.</li><li><b>13-14</b> (NO) closes: to <b>report</b> “I have arrived”.</li></ul><p>It needs no supply and switches 230 V as happily as 24 V, on any contactor coil. But it is touched, so it wears, and it is slow: for thousands of parts an hour take a sensor that touches nothing.</p>',
    '<p>Nejstarší snímač vůbec: něco najede na páčku a páčka pohne kontakty. <b>Koncový spínač</b> (Telemecanique XCKN2118P20) má dva:</p><ul><li><b>21-22</b> (rozpínací) rozepne: <b>zastaví</b>, co se pohybuje. Když se jeho vodič přeruší, stroj se zastaví taky.</li><li><b>13-14</b> (spínací) sepne: <b>ohlásí</b> „jsem na místě“.</li></ul><p>Nepotřebuje napájení a spíná 230 V stejně ochotně jako 24 V, třeba rovnou cívku stykače. Jenže se ho něco dotýká, takže se opotřebuje, a je pomalý: na tisíce dílů za hodinu si vezmi snímač, který se ničeho nedotýká.</p>',
  ),
  wiki: 'Limit_switch',
};
export const K_THREE_WIRE: KnowledgeCard = {
  title: t('Three wires', 'Tři vodiče'),
  html: t(
    '<p>A sensor with electronics inside has a cable of three cores, the same at every maker (IEC 60947-5-2):</p><ul><li><b>brown</b>: +24 V</li><li><b>blue</b>: 0 V</li><li><b>black</b>: the output</li></ul><p>Brown and blue feed it all the time. When it sees something, a transistor inside joins black to brown: <b>+24 V comes out</b>. That is a <b>PNP</b> sensor, the usual one in Europe. The load (a relay coil, a PLC input) sits between black and 0 V.</p><p>The output carries 100–200 mA: plenty for a relay, never for a motor. Our SICK IME12-04BPSZC0K sees steel at up to 4 mm.</p>',
    '<p>Snímač s elektronikou uvnitř má kabel se třemi žilami, u každého výrobce stejnými (IEC 60947-5-2):</p><ul><li><b>hnědá</b>: +24 V</li><li><b>modrá</b>: 0 V</li><li><b>černá</b>: výstup</li></ul><p>Hnědá a modrá ho napájejí pořád. Když něco vidí, tranzistor uvnitř spojí černou s hnědou: <b>ven jde +24 V</b>. To je snímač <b>PNP</b>, v Evropě ten obvyklý. Zátěž (cívka relé, vstup PLC) patří mezi černou a 0 V.</p><p>Výstup snese 100–200 mA: na relé bohatě, na motor nikdy. Náš SICK IME12-04BPSZC0K vidí ocel až na 4 mm.</p>',
  ),
  wiki: 'Proximity_sensor',
};
export const K_LIGHT: KnowledgeCard = {
  title: t('Light barriers', 'Světelné závory'),
  html: t(
    '<p>A <b>retro-reflective</b> sensor (SICK GL6-P1111) sends red light to a reflector and looks for it to come back. Whatever breaks the beam is seen: wood, steel or cardboard, metres away.</p><p>A switch on it chooses when the output is on:</p><ul><li><b>L</b>, light-on: while the light comes back, the way is <b>free</b></li><li><b>D</b>, dark-on: while the beam is <b>broken</b></li></ul><p>Which one? Think of the torn wire, the dirty lens, the dead supply: each gives “no signal”. Choose so that <b>no signal means stop</b>. (To protect people it takes more: a safety <b>light curtain</b>, which checks itself.)</p>',
    '<p><b>Reflexní</b> závora (SICK GL6-P1111) pošle červené světlo na odrazku a čeká, až se vrátí. Vidí všechno, co paprsek přeruší: dřevo, ocel i karton, i na metry daleko.</p><p>Přepínač na ní určuje, kdy je výstup sepnutý:</p><ul><li><b>L</b> (světlo): když se světlo vrací, cesta je <b>volná</b></li><li><b>D</b> (tma): když je paprsek <b>přerušený</b></li></ul><p>Který zvolit? Mysli na přetržený vodič, zaprášenou čočku, výpadek napájení: vždycky z toho je „žádný signál“. Vyber tak, aby <b>žádný signál znamenal stůj</b>. (Na ochranu lidí je potřeba víc: bezpečnostní <b>světelná mříž</b>, která kontroluje sama sebe.)</p>',
  ),
  wiki: 'Photoelectric_sensor',
};
export const K_IND_CAP: KnowledgeCard = {
  title: t('Inductive or capacitive', 'Indukční, nebo kapacitní'),
  html: t(
    '<p>Two cylinders that look alike and see differently:</p><ul><li><b>Inductive</b>: a coil makes a small alternating field; metal near it draws energy from it. It sees <b>only metal</b>, a few millimetres away. Steel best; aluminium only at about 0.45 of the distance, copper at 0.4 (IME12).</li><li><b>Capacitive</b> (SICK CM18-08BPP-KC1): its face is one plate of a capacitor, and anything near it changes the capacitance. It sees <b>almost everything</b>: metal, water, wood, plastic. Water best, dry plastic at about 0.4 of the distance.</li></ul><p>Dirt does not bother the first; the second needs its sensitivity set, or it sees its own mounting.</p>',
    '<p>Dva válečky, které vypadají stejně a každý vidí něco jiného:</p><ul><li><b>Indukční</b>: cívka vytváří malé střídavé pole a kov v blízkosti mu bere energii. Vidí <b>jen kov</b>, na pár milimetrů. Nejlíp ocel; hliník asi jen na 0.45 vzdálenosti, měď na 0.4 (IME12).</li><li><b>Kapacitní</b> (SICK CM18-08BPP-KC1): jeho čelo je jedna deska kondenzátoru a cokoli v blízkosti změní kapacitu. Vidí <b>skoro všechno</b>: kov, vodu, dřevo, plast. Nejlíp vodu, suchý plast asi na 0.4 vzdálenosti.</li></ul><p>Prvnímu nečistota nevadí; druhému se musí nastavit citlivost, jinak vidí i vlastní držák.</p>',
  ),
  wiki: 'Inductive_sensor',
};
export const K_THROUGH: KnowledgeCard = {
  title: t('A level through the wall', 'Hladina přes stěnu'),
  html: t(
    '<p>A capacitive sensor strapped to a <b>plastic</b> tank looks through its wall: the thin dry plastic hardly counts, the water behind it does. Nothing gets wet, nothing leaks, nothing rusts. Through a metal wall it sees only the metal.</p><p>Two of them and one contactor make a filling control that does not chatter: full at the top sensor, start again only below the bottom one. The gap between them is <b>hysteresis</b>, and what remembers which way it is going is the contactor’s own <b>hold</b>.</p>',
    '<p>Kapacitní snímač připásaný na <b>plastovou</b> nádrž vidí skrz stěnu: tenký suchý plast skoro nic neznamená, voda za ním ano. Nic se nenamočí, nic neteče, nic nerezaví. Přes kovovou stěnu vidí jen ten kov.</p><p>Dva takové a jeden stykač stačí na napouštění, které nekmitá: plno je u horního snímače, znovu se pouští až pod tím dolním. Mezera mezi nimi je <b>hystereze</b> a to, co si pamatuje, kterým směrem se jede, je <b>samodržení</b> stykače.</p>',
  ),
  wiki: 'Capacitive_displacement_sensor',
};
export const K_NPN_PNP: KnowledgeCard = {
  title: t('PNP gives plus, NPN gives minus', 'PNP dává plus, NPN mínus'),
  html: t(
    '<p>Same case, same three colours, opposite transistor:</p><table><tr><th></th><th>PNP</th><th>NPN</th></tr><tr><td>black is joined to</td><td>+24 V (brown)</td><td>0 V (blue)</td></tr><tr><td>the load sits between</td><td>black and 0 V</td><td>+24 V and black</td></tr><tr><td>also called</td><td>sourcing</td><td>sinking</td></tr></table><p>PNP is usual in Europe: if its black wire touches earth, nothing switches on. With NPN the same fault looks like a signal. NPN is common in Asian machines and electronics.</p><p>The last letters tell: IME12-04B<b>P</b>S is PNP, IME12-04B<b>N</b>S is NPN.</p>',
    '<p>Stejné pouzdro, stejné tři barvy, opačný tranzistor:</p><table><tr><th></th><th>PNP</th><th>NPN</th></tr><tr><td>černá se spojí s</td><td>+24 V (hnědá)</td><td>0 V (modrá)</td></tr><tr><td>zátěž patří mezi</td><td>černou a 0 V</td><td>+24 V a černou</td></tr><tr><td>anglicky</td><td>sourcing</td><td>sinking</td></tr></table><p>V Evropě je obvyklý PNP: když se jeho černý vodič dotkne kostry, nic se nesepne. U NPN vypadá stejná porucha jako signál. NPN potkáš u asijských strojů a v elektronice.</p><p>Prozradí to písmena v typu: IME12-04B<b>P</b>S je PNP, IME12-04B<b>N</b>S je NPN.</p>',
  ),
  wiki: 'Open_collector',
};
export const K_PLC_IN: KnowledgeCard = {
  title: t('Which sensor for this input?', 'Jaký snímač k tomuhle vstupu?'),
  html: t(
    '<p>Look at what the input is measured against. The Patron S107’s inputs count from <b>DIGND</b>, which is on 0 V here: they are on when <b>+24 V arrives</b>. A PNP sensor sends exactly that: black straight to DI1.</p><p>An NPN sensor sends 0 V, and 0 V on the input looks the same as nothing at all. Two ways out: buy the PNP version, or let the NPN pull a <b>relay</b> whose contact brings +24 V to the input.</p><p>Many PLCs have a common terminal that may go to 0 V or to +24 V: with it on +24 V, NPN sensors fit. All inputs of one common must then be of one kind.</p>',
    '<p>Podívej se, vůči čemu vstup měří. Vstupy Patronu S107 počítají od <b>DIGND</b>, a to je tady na 0 V: sepnou, když <b>přijde +24 V</b>. Přesně to posílá snímač PNP: černá rovnou na DI1.</p><p>Snímač NPN posílá 0 V a 0 V na vstupu vypadá stejně, jako když nepřijde nic. Dvě cesty ven: koupit verzi PNP, nebo nechat NPN přitáhnout <b>relé</b>, jehož kontakt přivede na vstup +24 V.</p><p>Hodně PLC má společnou svorku, která smí na 0 V i na +24 V: když je na +24 V, hodí se snímače NPN. Všechny vstupy jedné společné svorky pak musí být stejného druhu.</p>',
  ),
  wiki: 'Programmable_logic_controller',
};

/* ------------------------------------------------------------------ shared pieces */

/** + − and output of a three-wire sensor on a strip: the cable's own colours. */
const sensorStrip = (name: string, rail: number, x: number): StripDef => outStrip(name, rail, { type: '3×0.34', gland: 'M12', dia: '3–6.5' }, [
  { id: `${name}P`, label: '+', type: 'term', core: { color: 'brown', cs: 0.5 } },
  { id: `${name}M`, label: '−', type: 'term', core: { color: 'lblue', cs: 0.5 } },
  { id: `${name}S`, label: 'S', type: 'term', core: { color: 'black', cs: 0.5 } },
], x);
export const sensor = (name: string, strip: string, desc: string, o: Partial<LoadDef>): LoadDef => ({ id: name, name, desc, kind: 'sensor', pins: [`${strip}P.b`, `${strip}M.b`, `${strip}S.b`], ...o });
export { sensorStrip };
/** 230 V through F1 into the power supply G1. */
const SUPPLY: PrePart[] = [['F1', 'mcb1', 0, 30], ['G1', 'psu', 0, 60]];
const SUPPLY_W: PreWire[] = [['X1L.b', 'F1.1', 'black', 2.5], ['F1.2', 'G1.L', 'black', 1], ['G1.N', 'X1N.b', 'lblue', 1]];
export const setup24 = (o: Partial<CabinetSetup> & { loads: LoadDef[]; strips: StripDef[] }): CabinetSetup => ({ rails: 2, fuseA: 16, feedText: FEED_1, pre: pre(SUPPLY, SUPPLY_W), ...o, strips: [feed1(['N']), ...o.strips] });

/** The sheet of a 24 V sensor cabinet: supply on the left, then sensors on their terminals. */
export function sensorSheet(title: string, sensors: { name: string; strip: string; x: number }[], slots: SchLayout['slots'], more: Partial<SchLayout> = {}, y = 210): SchLayout {
  return {
    title: `=A1 ${title}`,
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 120, y: 50, dir: 1 }, X1PE: { x: 180, y: 50, dir: 1 }, ...Object.fromEntries(sensors.flatMap(({ strip, x }) => ['P', 'M', 'S'].map((p, i) => [`${strip}${p}`, { x: x + i * 40, y, dir: 1 as const }]))), ...more.fixed },
    slots: { mcb1: [{ x: 60, y: 130 }], psu: [{ x: 90, y: 245 }], ...slots },
    loads: { ...Object.fromEntries(sensors.map(({ name, x }) => [name, { box: { x: x - 16, y: y - 85, w: 112, h: 52 }, lines: [0, 1, 2].map((i) => [[x + i * 40, y - 3], [x + i * 40, y - 33]] as [number, number][]) }])), ...more.loads },
  };
}
const see = (k: string): Step => input(k, true);
const gone = (k: string): Step => input(k, false);

/* ------------------------------------------------------------------ SNS-0-1 */

const limit: CabinetChallengeDef = {
  id: 'sns-limit',
  title: t('Up to the lever', 'Až na páčku'),
  brief: t('Belt M1 carries a crate to its end, where limit switch B1 waits: 21-22 (NC) on X3:1-2 and 13-14 (NO) on X3:3-4. START S1 sets the belt going and KM1 holds itself in; when the crate reaches the lever, the belt stops by itself and the green H1 lights. If the wire to B1’s stopping contact breaks, the belt must stop too. Tap B1 to run the crate into it.', 'Pás M1 veze bednu na konec, kde čeká koncový spínač B1: 21-22 (rozpínací) na X3:1-2 a 13-14 (spínací) na X3:3-4. START S1 pás rozjede a KM1 se drží sám; když bedna dojede na páčku, pás se sám zastaví a rozsvítí se zelená H1. Když se vodič k zastavovacímu kontaktu B1 přeruší, musí se pás zastavit taky. Klepnutím na B1 na něj bedna najede.') + PREWIRED,
  success: t('One lever, two answers: the NC contact stops, the NO contact reports.', 'Jedna páčka, dvě odpovědi: rozpínací kontakt zastaví, spínací ohlásí.'),
  intro: {
    kicker: t('Automation · Sensors', 'Automatizace · Snímače'),
    headline: t('How a machine sees', 'Jak stroj vidí'),
    body: t('A machine knows only what its sensors tell it: is the crate there, is the door shut, is that metal? Some sensors are just contacts that something runs into. Others see metal, plastic or a broken beam without touching anything, and want a supply of their own.', 'Stroj ví jen to, co mu řeknou snímače: je tam bedna, jsou zavřená dvířka, je to kov? Některé snímače jsou jen kontakty, na které něco najede. Jiné vidí kov, plast nebo přerušený paprsek, aniž se čehokoli dotknou, a chtějí vlastní napájení.'),
    tools: [t('Limit switches, inductive, capacitive and light sensors', 'Koncové spínače, indukční, kapacitní a optické snímače'), t('Interface relays with a 24 V coil', 'Vazební relé s cívkou na 24 V'), t('Tap a sensor to put something in front of it', 'Klepni na snímač a něco se před ním objeví')],
    knowledge: [t('NC to stop, NO to report', 'Rozpínací zastaví, spínací ohlásí'), t('Brown, blue, black', 'Hnědá, modrá, černá'), t('What a missing signal should mean', 'Co má znamenat chybějící signál')],
  },
  knowledge: [K_LIMIT, K_HOLD, K_RELAY],
  setup: setup1({
    strips: [outside('X3', 4, 2, 90, '4×1')],
    loads: [
      { id: 'B1', name: 'B1', desc: t('limit switch', 'koncový spínač'), kind: 'contact', look: 'limit', pins: ['X31.b'], input: 'end', cut: 'cut', contacts: [{ a: 'X31.b', b: 'X32.b', nc: true, n: ['21', '22'] }, { a: 'X33.b', b: 'X34.b', n: ['13', '14'] }] },
      { id: 'M1', name: 'M1', desc: t('belt motor', 'motor pásu'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] },
    ],
    pre: pre(
      [['Q1', 'mcb1c', 0, 30], ['F1', 'mcb1', 0, 50], ['KM1', 'km', 1, 20]],
      [['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.1', 'F1.1', 'black', 2.5], ['Q1.2', 'KM1.1', 'black', 1], ['KM1.2', 'X2L.t', 'black', 1], ['X1N.b', 'X2N.t', 'lblue', 1], ['X1N.b2', 'KM1.A2', 'lblue', 1]],
    ),
  }),
  bin: ['mcb1c', 'mcb1', 'km', 'start', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 limit switch · SNS-0-1', '=A1 koncový spínač · SNS-0-1'),
    fixed: {
      X1L: { x: 60, y: 45, dir: 1 }, X1PE: { x: 170, y: 45, dir: 1 }, X1N: { x: 250, y: 505, dir: -1 }, X2L: { x: 60, y: 350, dir: -1 }, X2N: { x: 110, y: 350, dir: -1 }, X2PE: { x: 170, y: 350, dir: -1 },
      X31: { x: 340, y: 160, dir: -1 }, X32: { x: 385, y: 160, dir: -1 }, X33: { x: 440, y: 160, dir: -1 }, X34: { x: 485, y: 160, dir: -1 },
    },
    slots: { mcb1c: [{ x: 60, y: 130 }], mcb1: [{ x: 250, y: 110 }], 'km:main': [{ x: 60, y: 240 }], sw: [{ x: 250, y: 310 }], 'km:aux': [{ x: 310, y: 310 }], 'km:coil': [{ x: 250, y: 430 }], lamp: [{ x: 440, y: 430 }], 'km:aux2': [{ x: 380, y: 400 }] },
    loads: {
      B1: { box: { x: 325, y: 183, w: 175, h: 44 }, lines: [340, 385, 440, 485].map((x) => [[x, 160], [x, 183]]) },
      M1: { box: { x: 40, y: 382, w: 150, h: 45 }, lines: [[[60, 350], [60, 382]], [[110, 350], [110, 382]], [[170, 350], [170, 382]]] },
    },
  },
  goals: [
    { label: t('START: the belt runs and keeps running.', 'START: pás se rozjede a jede dál.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, tap('start'))) && !runsAfter(st, []) },
    { label: t('The crate reaches B1: the belt stops, and stays stopped when the crate is taken away.', 'Bedna dojede na B1: pás se zastaví a stojí, i když bednu odebereš.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), see('end')]) && !runsAfter(st, [...tap('start'), see('end'), gone('end')]) },
    { label: t('H1 lights while the crate is there, and only then.', 'H1 svítí, dokud tam bedna je, a jen tehdy.'), met: (st) => lit(tryOut(st, [see('end')]).st, 'lamp') && !lit(tryOut(st, []).st, 'lamp') && !lit(tryOut(st, tap('start')).st, 'lamp') },
    { label: t('A broken wire at B1 stops the belt.', 'Přerušený vodič u B1 pás zastaví.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), see('cut')]) && !runsAfter(st, [see('cut'), press('start', true)]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('start', 2, 20).id;
    const h1 = b.put('lamp', 2, 50).id;
    b.wire('F1.2', 'X31.t', 'red', 1);
    b.wire('X32.t', `${s1}.13`, 'red', 1);
    b.wire(`${s1}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s1}.14`, 'red', 1);
    b.wire(`${s1}.14`, 'KM1.A1', 'red', 1);
    b.wire('F1.2', 'X33.t', 'red', 1);
    b.wire('X34.t', `${h1}.X1`, 'red', 1);
    b.wire(`${h1}.X2`, 'KM1.A2', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ SNS-0-2 */

const threeWire: CabinetChallengeDef = {
  id: 'sns-three-wire',
  title: t('Brown, blue, black', 'Hnědá, modrá, černá'),
  brief: t('B1 on X3 is an inductive sensor: it sees metal without touching it, but it needs a supply. Bring +24 V from G1 to X3:+ (brown) and 0 V to X3:− (blue). Its output X3:S (black) gives +24 V when it sees metal: let it pull relay K1 (24 V coil), and K1’s 11-14 light the green H1 at 230 V from F1. Tap B1 to put a piece of steel in front of it.', 'B1 na X3 je indukční snímač: vidí kov bez dotyku, ale potřebuje napájení. Přiveď +24 V z G1 na X3:+ (hnědá) a 0 V na X3:− (modrá). Jeho výstup X3:S (černá) dá +24 V, když vidí kov: ať přitáhne relé K1 (cívka 24 V) a kontakt K1 11-14 ať rozsvítí zelenou H1 na 230 V z F1. Klepnutím na B1 před něj dáš kus oceli.') + PREWIRED,
  success: t('Two wires to live on, one to talk. Every three-wire sensor in the world is connected this way.', 'Dva vodiče na živobytí, jeden na mluvení. Takhle se připojuje každý třívodičový snímač na světě.'),
  knowledge: [K_THREE_WIRE, K_SIGNAL, K_RELAY],
  setup: setup24({ strips: [sensorStrip('X3', 1, 120)], loads: [sensor('B1', 'X3', t('inductive, PNP', 'indukční, PNP'), { look: 'ind', input: 'metal' })] }),
  bin: ['mcb1', 'psu', 'relay24', 'lamp', ...BASIC_BIN],
  sch: sensorSheet(t('three wires · SNS-0-2', 'tři vodiče · SNS-0-2'), [{ name: 'B1', strip: 'X3', x: 300 }], { 'relay:coil': [{ x: 380, y: 330 }], 'relay:con': [{ x: 220, y: 330 }], lamp: [{ x: 236, y: 430 }] }),
  goals: [
    { label: t('B1 has its supply the right way round: +24 V on +, 0 V on −.', 'B1 má správně pólované napájení: +24 V na +, 0 V na −.'), met: (st) => ((r) => !r.bad && r.st.out.B1 === 'part')(tryOut(st, [])) },
    { label: t('Metal in front of it: K1 pulls in and H1 lights.', 'Kov před snímačem: K1 přitáhne a H1 svítí.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && coilOn(r.st, 'relay24') && lit(r.st, 'lamp'))(tryOut(st, [see('metal')])) },
    { label: t('Metal gone: H1 goes out.', 'Kov pryč: H1 zhasne.'), met: (st) => lit(tryOut(st, [see('metal')]).st, 'lamp') && !lit(tryOut(st, []).st, 'lamp') && !lit(tryOut(st, [see('metal'), gone('metal')]).st, 'lamp') },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k = b.put('relay24', 1, 20).id;
    const h = b.put('lamp', 1, 50).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('X3S.t', `${k}.A1`, 'dblue', 0.75);
    b.wire(`${k}.A2`, 'G1.-', 'dblue', 0.75);
    b.wire('F1.2', `${k}.11`, 'red', 1);
    b.wire(`${k}.14`, `${h}.X1`, 'red', 1);
    b.wire(`${h}.X2`, 'X1N.b2', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ SNS-0-3 */

const lightBarrier: CabinetChallengeDef = {
  id: 'sns-light',
  title: t('No signal means stop', 'Žádný signál znamená stůj'),
  brief: t('A roller door M1 closes while S1 is on, but only as long as nothing stands in its way. Light barrier B1 on X3 looks across: a PNP output, and a switch L/D under it. Its output drives K1, and K1 lets S1 pull in KM1. Door free: it runs. Beam broken: it stops. And now the hard part: a torn sensor cable must stop it as well. Set L/D to suit.', 'Rolovací vrata M1 se zavírají, když je zapnutý S1, ale jen dokud jim nic nestojí v cestě. Napříč se dívá světelná závora B1 na X3: výstup PNP a pod ní přepínač L/D. Výstup ovládá K1 a K1 dovolí S1 přitáhnout KM1. Cesta volná: vrata jedou. Paprsek přerušený: stojí. A teď to těžší: zastavit je musí i přetržený kabel snímače. Podle toho nastav L/D.') + PREWIRED,
  success: t('On L the signal says “the way is free”. A box, a dirty lens, a torn cable: each takes the signal away, and the door stops.', 'V poloze L signál říká „cesta je volná“. Krabice, zaprášená čočka, přetržený kabel: každé z toho signál vezme a vrata stojí.'),
  knowledge: [K_LIGHT, K_FAILSAFE, K_THREE_WIRE],
  setup: setup1({
    strips: [sensorStrip('X3', 2, 90)],
    loads: [
      sensor('B1', 'X3', t('light barrier, PNP', 'světelná závora, PNP'), { look: 'photo', input: 'beam', cut: 'cut', light: 'light' }),
      { id: 'M1', name: 'M1', desc: t('roller door', 'rolovací vrata'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] },
    ],
    pre: pre(
      [['Q1', 'mcb1c', 0, 24], ['F1', 'mcb1', 0, 42], ['G1', 'psu', 0, 70], ['KM1', 'km', 1, 20], ['S1', 'sel', 2, 10]],
      [['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.1', 'F1.1', 'black', 2.5], ['Q1.2', 'KM1.1', 'black', 1], ['KM1.2', 'X2L.t', 'black', 1], ['X1N.b', 'X2N.t', 'lblue', 1], ['X1N.b2', 'KM1.A2', 'lblue', 1], ['KM1.A2', 'G1.N', 'lblue', 1], ['F1.2', 'G1.L', 'black', 1], ['F1.2', 'S1.13', 'red', 1]],
    ),
  }),
  bin: ['mcb1c', 'mcb1', 'km', 'psu', 'relay24', 'sel', ...BASIC_BIN],
  sch: {
    title: t('=A1 light barrier · SNS-0-3', '=A1 světelná závora · SNS-0-3'),
    fixed: {
      X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 160, y: 45, dir: 1 }, X1N: { x: 230, y: 505, dir: -1 }, X2L: { x: 50, y: 350, dir: -1 }, X2N: { x: 100, y: 350, dir: -1 }, X2PE: { x: 160, y: 350, dir: -1 },
      X3P: { x: 420, y: 240, dir: 1 }, X3M: { x: 460, y: 240, dir: 1 }, X3S: { x: 500, y: 240, dir: 1 },
    },
    slots: { mcb1c: [{ x: 50, y: 130 }], mcb1: [{ x: 230, y: 105 }], psu: [{ x: 340, y: 185 }], 'km:main': [{ x: 50, y: 240 }], sw: [{ x: 230, y: 250 }], 'relay:con': [{ x: 214, y: 335 }], 'km:coil': [{ x: 230, y: 430 }], 'relay:coil': [{ x: 480, y: 360 }], 'km:aux': [{ x: 350, y: 440 }], 'km:aux2': [{ x: 400, y: 440 }] },
    loads: {
      B1: { box: { x: 404, y: 150, w: 118, h: 52 }, lines: [420, 460, 500].map((x) => [[x, 237], [x, 202]]) },
      M1: { box: { x: 30, y: 382, w: 150, h: 45 }, lines: [[[50, 350], [50, 382]], [[100, 350], [100, 382]], [[160, 350], [160, 382]]] },
    },
  },
  goals: [
    { label: t('S1 on and the way free: the door runs.', 'S1 zapnutý a cesta volná: vrata jedou.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && r.st.out.M1 === 'on')(tryOut(st, [selector('S1', true)])) && !runsAfter(st, []) },
    { label: t('Something in the beam: it stops. Gone again: it goes on.', 'Něco v paprsku: stojí. Zase pryč: jede dál.'), met: (st) => runsAfter(st, [selector('S1', true)]) && !runsAfter(st, [selector('S1', true), see('beam')]) && runsAfter(st, [selector('S1', true), see('beam'), gone('beam')]) },
    { label: t('The sensor’s cable torn: it stops too.', 'Přetržený kabel snímače: stojí taky.'), met: (st) => runsAfter(st, [selector('S1', true)]) && !runsAfter(st, [selector('S1', true), see('cut')]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k = b.put('relay24', 1, 90).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('X3S.t', `${k}.A1`, 'dblue', 0.75);
    b.wire(`${k}.A2`, 'G1.-', 'dblue', 0.75);
    b.wire('S1.14', `${k}.11`, 'red', 1);
    b.wire(`${k}.14`, 'KM1.A1', 'red', 1);
    st.inputs.light = true;
  },
};

/* ------------------------------------------------------------------ SNS-1 Proximity */

const PARTS_TRY = [
  { key: 'metal', off: t('▣ Metal part', '▣ Kovový díl'), on: t('▣ Metal part there', '▣ Kovový díl je tu'), title: t('A steel part comes before both sensors', 'Před oba snímače přijede ocelový díl') },
  { key: 'plastic', off: t('▢ Plastic part', '▢ Plastový díl'), on: t('▢ Plastic part there', '▢ Plastový díl je tu'), title: t('A plastic part comes before both sensors', 'Před oba snímače přijede plastový díl') },
];
const sorting: CabinetChallengeDef = {
  id: 'sns-sorting',
  title: t('Metal or plastic?', 'Kov, nebo plast?'),
  brief: t('Parts pass two sensors that sit side by side: B1 on X3 is inductive and sees only metal, B2 on X4 is capacitive and sees both. Both are PNP. Each pulls a relay of its own, B1 K1 and B2 K2. The contacts then do the thinking, at 230 V from F1: the green H1 for a metal part, the red H2 for a plastic one, nothing when there is no part.', 'Díly jedou kolem dvou snímačů vedle sebe: B1 na X3 je indukční a vidí jen kov, B2 na X4 je kapacitní a vidí obojí. Oba jsou PNP. Každý přitáhne vlastní relé, B1 relé K1 a B2 relé K2. Přemýšlejí pak kontakty, na 230 V z F1: zelená H1 pro kovový díl, červená H2 pro plastový, a když tam díl není, nesvítí nic.') + PREWIRED,
  success: t('Something is there, and it is not metal: so it is plastic. Two simple sensors know more than one clever one.', 'Něco tam je a není to kov: takže je to plast. Dva jednoduché snímače ví víc než jeden chytrý.'),
  knowledge: [K_IND_CAP, K_THREE_WIRE, K_RELAY],
  setup: setup24({
    strips: [sensorStrip('X3', 1, 130), sensorStrip('X4', 1, 185)],
    loads: [sensor('B1', 'X3', t('inductive', 'indukční'), { look: 'ind', sees: ['metal'], tries: PARTS_TRY }), sensor('B2', 'X4', t('capacitive', 'kapacitní'), { look: 'cap', sees: ['metal', 'plastic'] })],
  }),
  bin: ['mcb1', 'psu', 'relay24', 'lamp', 'lampRed', ...BASIC_BIN],
  sch: sensorSheet(t('sorting · SNS-1-1', 'třídění · SNS-1-1'), [{ name: 'B1', strip: 'X3', x: 270 }, { name: 'B2', strip: 'X4', x: 420 }], { 'relay:coil': [{ x: 350, y: 330 }, { x: 500, y: 330 }], 'relay:con': [{ x: 200, y: 390 }, { x: 184, y: 315 }], lamp: [{ x: 216, y: 470 }, { x: 160, y: 470 }] }),
  goals: [
    { label: t('Both sensors have their 24 V.', 'Oba snímače mají svých 24 V.'), met: (st) => ((r) => !r.bad && r.st.out.B1 === 'part' && r.st.out.B2 === 'part')(tryOut(st, [])) },
    { label: t('A metal part: only the green H1.', 'Kovový díl: jen zelená H1.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && lit(r.st, 'lamp') && !lit(r.st, 'lampRed'))(tryOut(st, [see('metal')])) },
    { label: t('A plastic part: only the red H2.', 'Plastový díl: jen červená H2.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && lit(r.st, 'lampRed') && !lit(r.st, 'lamp'))(tryOut(st, [see('plastic')])) },
    { label: t('No part: both dark.', 'Žádný díl: obě zhasnuté.'), met: (st) => lit(tryOut(st, [see('metal')]).st, 'lamp') && lit(tryOut(st, [see('plastic')]).st, 'lampRed') && ((s) => !lit(s, 'lamp') && !lit(s, 'lampRed'))(tryOut(st, []).st) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k1 = b.put('relay24', 1, 10).id;
    const k2 = b.put('relay24', 1, 34).id;
    const h1 = b.put('lamp', 1, 60).id;
    const h2 = b.put('lampRed', 1, 84).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('G1.+', 'X4P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('G1.-', `${k1}.A2`, 'dblue', 0.75);
    b.wire(`${k1}.A2`, `${k2}.A2`, 'dblue', 0.75);
    b.wire(`${k2}.A2`, 'X4M.t', 'dblue', 0.75);
    b.wire('X3S.t', `${k1}.A1`, 'dblue', 0.75);
    b.wire('X4S.t', `${k2}.A1`, 'dblue', 0.75);
    b.wire('F1.2', `${k2}.11`, 'red', 1);
    b.wire(`${k2}.14`, `${k1}.11`, 'red', 1);
    b.wire(`${k1}.14`, `${h1}.X1`, 'red', 1);
    b.wire(`${k1}.12`, `${h2}.X1`, 'red', 1);
    b.wire(`${h1}.X2`, 'X1N.b2', 'lblue', 1);
    b.wire(`${h2}.X2`, `${h1}.X2`, 'lblue', 1);
  },
};

const LEVELS_TRY = [
  { key: 'low', off: t('≈ Water up to B1', '≈ Voda k B1'), on: t('≈ Water is at B1', '≈ Voda je u B1'), title: t('The water covers the lower sensor', 'Voda zakryje dolní snímač') },
  { key: 'high', off: t('≈ Water up to B2', '≈ Voda k B2'), on: t('≈ Water is at B2', '≈ Voda je u B2'), title: t('The water covers both sensors', 'Voda zakryje oba snímače') },
];
const level: CabinetChallengeDef = {
  id: 'sns-level',
  title: t('Through the wall', 'Skrz stěnu'),
  brief: t('Two capacitive PNP sensors look through the wall of a plastic tank: B1 (X3) low, B2 (X4) high. Pump M1 fills the tank. Below B1 it starts; it keeps filling past B1 until the water reaches B2; then it stays off until the level is below B1 again. B1 pulls K1, B2 pulls K2, and KM1 remembers with its 13-14.', 'Dva kapacitní snímače PNP se dívají skrz stěnu plastové nádrže: B1 (X3) dole, B2 (X4) nahoře. Čerpadlo M1 nádrž plní. Pod B1 se rozběhne; plní dál i nad B1, dokud voda nedosáhne k B2; pak stojí, dokud hladina zase neklesne pod B1. B1 přitahuje K1, B2 přitahuje K2 a KM1 si to pamatuje svým 13-14.') + PREWIRED,
  success: t('Between the two sensors the pump does whatever it was doing before. That gap keeps it from chattering. A question to take along: what would this tank do if B2’s cable were torn?', 'Mezi oběma snímači dělá čerpadlo to, co dělalo předtím. Díky té mezeře nekmitá. Otázka na cestu: co by tahle nádrž udělala, kdyby se kabel B2 přetrhl?'),
  knowledge: [K_THROUGH, K_IND_CAP, K_HOLD],
  setup: setup1({
    strips: [sensorStrip('X3', 2, 60), sensorStrip('X4', 2, 115)],
    loads: [sensor('B1', 'X3', t('low level', 'dolní hladina'), { look: 'cap', sees: ['low', 'high'], tries: LEVELS_TRY }), sensor('B2', 'X4', t('high level', 'horní hladina'), { look: 'cap', sees: ['high'] }), { id: 'M1', name: 'M1', desc: t('filling pump', 'plnicí čerpadlo'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
    pre: pre(
      [['Q1', 'mcb1c', 0, 24], ['F1', 'mcb1', 0, 42], ['G1', 'psu', 0, 70], ['KM1', 'km', 1, 20]],
      [['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.1', 'F1.1', 'black', 2.5], ['Q1.2', 'KM1.1', 'black', 1], ['KM1.2', 'X2L.t', 'black', 1], ['X1N.b', 'X2N.t', 'lblue', 1], ['X1N.b2', 'KM1.A2', 'lblue', 1], ['KM1.A2', 'G1.N', 'lblue', 1], ['F1.2', 'G1.L', 'black', 1]],
    ),
  }),
  bin: ['mcb1c', 'mcb1', 'km', 'psu', 'relay24', ...BASIC_BIN],
  sch: {
    title: t('=A1 level · SNS-1-2', '=A1 hladina · SNS-1-2'),
    fixed: {
      X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 160, y: 45, dir: 1 }, X1N: { x: 230, y: 505, dir: -1 }, X2L: { x: 50, y: 350, dir: -1 }, X2N: { x: 100, y: 350, dir: -1 }, X2PE: { x: 160, y: 350, dir: -1 },
      X3P: { x: 341, y: 300, dir: 1 }, X3M: { x: 371, y: 300, dir: 1 }, X3S: { x: 401, y: 300, dir: 1 }, X4P: { x: 445, y: 300, dir: 1 }, X4M: { x: 475, y: 300, dir: 1 }, X4S: { x: 505, y: 300, dir: 1 },
    },
    slots: { mcb1c: [{ x: 50, y: 130 }], mcb1: [{ x: 230, y: 105 }], psu: [{ x: 300, y: 150 }], 'km:main': [{ x: 50, y: 240 }], 'relay:con': [{ x: 246, y: 300 }, { x: 246, y: 200 }], 'km:aux': [{ x: 275, y: 345 }], 'km:coil': [{ x: 230, y: 430 }], 'relay:coil': [{ x: 401, y: 420 }, { x: 505, y: 420 }], 'km:aux2': [{ x: 445, y: 475 }] },
    loads: {
      B1: { box: { x: 325, y: 215, w: 96, h: 52 }, lines: [341, 371, 401].map((x) => [[x, 297], [x, 267]]) },
      B2: { box: { x: 429, y: 215, w: 100, h: 52 }, lines: [445, 475, 505].map((x) => [[x, 297], [x, 267]]) },
      M1: { box: { x: 30, y: 382, w: 150, h: 45 }, lines: [[[50, 350], [50, 382]], [[100, 350], [100, 382]], [[160, 350], [160, 382]]] },
    },
  },
  goals: [
    { label: t('Empty: the pump runs.', 'Prázdno: čerpadlo běží.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on' && r.st.out.B1 === 'part' && r.st.out.B2 === 'part')(tryOut(st, [])) },
    { label: t('The water passes B1: it goes on filling.', 'Voda mine B1: plní se dál.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [see('low')])) },
    { label: t('It reaches B2: the pump stops.', 'Dosáhne k B2: čerpadlo se zastaví.'), met: (st) => runsAfter(st, [see('low')]) && !runsAfter(st, [see('low'), see('high')]) },
    { label: t('Falling below B2 it stays off, and below B1 it starts again.', 'Když klesne pod B2, dál stojí, a pod B1 se zase rozběhne.'), met: (st) => runsAfter(st, [see('low')]) && !runsAfter(st, [see('low'), see('high'), gone('high')]) && runsAfter(st, [see('low'), see('high'), gone('high'), gone('low')]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k1 = b.put('relay24', 1, 80).id;
    const k2 = b.put('relay24', 1, 104).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('G1.+', 'X4P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('G1.-', `${k1}.A2`, 'dblue', 0.75);
    b.wire(`${k1}.A2`, `${k2}.A2`, 'dblue', 0.75);
    b.wire(`${k2}.A2`, 'X4M.t', 'dblue', 0.75);
    b.wire('X3S.t', `${k1}.A1`, 'dblue', 0.75);
    b.wire('X4S.t', `${k2}.A1`, 'dblue', 0.75);
    b.wire('F1.2', `${k2}.11`, 'red', 1);
    b.wire(`${k2}.12`, `${k1}.11`, 'red', 1);
    b.wire(`${k1}.11`, 'KM1.13', 'red', 1);
    b.wire(`${k1}.12`, 'KM1.A1', 'red', 1);
    b.wire('KM1.14', 'KM1.A1', 'red', 1);
  },
};

/* ------------------------------------------------------------------ SNS-2 NPN or PNP */

const sinking: CabinetChallengeDef = {
  id: 'sns-npn-relay',
  title: t('The other transistor', 'Ten druhý tranzistor'),
  brief: t('Two inductive sensors, the same on the outside. B1 on X3 is PNP: its black wire gives +24 V. B2 on X4 came with a machine from overseas and is NPN: its black wire is pulled to 0 V. B1 pulls K1, which lights the green H1; B2 pulls K2, which lights the red H2. Each coil has to sit on the right side of its sensor.', 'Dva indukční snímače, zvenku stejné. B1 na X3 je PNP: jeho černý vodič dá +24 V. B2 na X4 přišel se strojem ze zámoří a je NPN: jeho černý vodič se spojí s 0 V. B1 přitáhne K1 a to rozsvítí zelenou H1; B2 přitáhne K2 a to rozsvítí červenou H2. Každá cívka musí být na správné straně svého snímače.') + PREWIRED,
  success: t('One gives, one takes. A coil does not mind which, as long as its other end is where the current can come from.', 'Jeden dává, druhý bere. Cívce je to jedno, jen musí mít druhý konec tam, odkud proud může přijít.'),
  knowledge: [K_NPN_PNP, K_THREE_WIRE, K_SINK],
  setup: setup24({
    strips: [sensorStrip('X3', 1, 130), sensorStrip('X4', 1, 185)],
    loads: [sensor('B1', 'X3', 'IME12, PNP', { look: 'ind', input: 'part1' }), sensor('B2', 'X4', 'IME12, NPN', { look: 'ind', input: 'part2', npn: true })], // i18n-ignore (type)
  }),
  bin: ['mcb1', 'psu', 'relay24', 'lamp', 'lampRed', ...BASIC_BIN],
  sch: sensorSheet(t('PNP and NPN · SNS-2-1', 'PNP a NPN · SNS-2-1'), [{ name: 'B1', strip: 'X3', x: 270 }, { name: 'B2', strip: 'X4', x: 420 }], { 'relay:coil': [{ x: 350, y: 330 }, { x: 500, y: 330 }], 'relay:con': [{ x: 100, y: 390 }, { x: 180, y: 390 }], lamp: [{ x: 116, y: 480 }, { x: 196, y: 480 }] }),
  goals: [
    { label: t('Both sensors have their 24 V, the right way round.', 'Oba snímače mají svých 24 V, správně pólovaných.'), met: (st) => ((r) => !r.bad && r.st.out.B1 === 'part' && r.st.out.B2 === 'part')(tryOut(st, [])) },
    { label: t('Metal at B1 (PNP): only the green H1.', 'Kov u B1 (PNP): jen zelená H1.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && lit(r.st, 'lamp') && !lit(r.st, 'lampRed'))(tryOut(st, [see('part1')])) },
    { label: t('Metal at B2 (NPN): only the red H2.', 'Kov u B2 (NPN): jen červená H2.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && lit(r.st, 'lampRed') && !lit(r.st, 'lamp'))(tryOut(st, [see('part2')])) },
    { label: t('No metal: both dark.', 'Žádný kov: obě zhasnuté.'), met: (st) => lit(tryOut(st, [see('part1')]).st, 'lamp') && lit(tryOut(st, [see('part2')]).st, 'lampRed') && ((s) => !lit(s, 'lamp') && !lit(s, 'lampRed'))(tryOut(st, []).st) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k1 = b.put('relay24', 1, 10).id;
    const k2 = b.put('relay24', 1, 34).id;
    const h1 = b.put('lamp', 1, 60).id;
    const h2 = b.put('lampRed', 1, 84).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('G1.+', `${k2}.A1`, 'dblue', 0.75);
    b.wire(`${k2}.A1`, 'X4P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('G1.-', `${k1}.A2`, 'dblue', 0.75);
    b.wire(`${k1}.A2`, 'X4M.t', 'dblue', 0.75);
    b.wire('X3S.t', `${k1}.A1`, 'dblue', 0.75);
    b.wire(`${k2}.A2`, 'X4S.t', 'dblue', 0.75);
    b.wire('F1.2', `${k1}.11`, 'red', 1);
    b.wire(`${k1}.11`, `${k2}.11`, 'red', 1);
    b.wire(`${k1}.14`, `${h1}.X1`, 'red', 1);
    b.wire(`${k2}.14`, `${h2}.X1`, 'red', 1);
    b.wire(`${h1}.X2`, 'X1N.b2', 'lblue', 1);
    b.wire(`${h2}.X2`, `${h1}.X2`, 'lblue', 1);
  },
};

/** What the PLC sees: DI1 is bit 0. */
const din = (st: CabinetState): number => st.devs.find((d) => d.type === 'patron')?.st.din ?? 0;
const toPlc: CabinetChallengeDef = {
  id: 'sns-plc-input',
  title: t('Into the PLC', 'Do PLC'),
  brief: t('The same two sensors, now for a PLC. The Patron A1 has its supply, and DIGND sits on 0 V: its inputs want +24 V. B1 (PNP, X3) goes to DI1. B2 (NPN, X4) cannot go there directly: its signal is 0 V, which looks like nothing. Let it pull K1, and let K1’s contact bring +24 V to DI2.', 'Stejné dva snímače, teď pro PLC. Patron A1 už má napájení a DIGND je na 0 V: jeho vstupy chtějí +24 V. B1 (PNP, X3) patří na DI1. B2 (NPN, X4) tam rovnou nemůže: jeho signál je 0 V, a to vypadá jako nic. Ať přitáhne K1 a kontakt K1 přivede +24 V na DI2.') + PREWIRED,
  success: t('Before you order sensors, look at the inputs. It saves a drawer full of relays.', 'Než objednáš snímače, podívej se na vstupy. Ušetříš si šuplík plný relé.'),
  knowledge: [K_PLC_IN, K_NPN_PNP, K_THREE_WIRE],
  setup: setup24({
    strips: [sensorStrip('X3', 1, 130), sensorStrip('X4', 1, 185)],
    loads: [sensor('B1', 'X3', 'IME12, PNP', { look: 'ind', input: 'part1' }), sensor('B2', 'X4', 'IME12, NPN', { look: 'ind', input: 'part2', npn: true })], // i18n-ignore (type)
    pre: pre([...SUPPLY, ['A1', 'patron', 0, 130]], [...SUPPLY_W, ['G1.+', 'A1.P24', 'dblue', 0.75], ['G1.-', 'A1.GND', 'dblue', 0.75], ['A1.GND', 'A1.DIGND', 'dblue', 0.75]]),
  }),
  bin: ['mcb1', 'psu', 'patron', 'relay24', 'term4', ...BASIC_BIN],
  sch: sensorSheet(t('sensors and a PLC · SNS-2-2', 'snímače a PLC · SNS-2-2'), [{ name: 'B1', strip: 'X3', x: 270 }, { name: 'B2', strip: 'X4', x: 420 }], { 'patron:pwr': [{ x: 90, y: 360 }], 'patron:in': [{ x: 200, y: 470 }], 'patron:out': [{ x: 370, y: 470 }], 'relay:coil': [{ x: 500, y: 320 }], 'relay:con': [{ x: 210, y: 350 }], term4: [{ x: 420, y: 390 }, { x: 460, y: 390 }], term: [{ x: 420, y: 430 }, { x: 460, y: 430 }] }),
  goals: [
    { label: t('Both sensors have their 24 V, and A1 is on.', 'Oba snímače mají svých 24 V a A1 běží.'), met: (st) => ((r) => !r.bad && r.st.out.B1 === 'part' && r.st.out.B2 === 'part' && r.st.devs.some((d) => d.type === 'patron' && d.st.lit))(tryOut(st, [])) },
    { label: t('Metal at B1: DI1 is on, and only DI1.', 'Kov u B1: sepnutý je DI1 a jen ten.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && din(r.st) === 1)(tryOut(st, [see('part1')])) },
    { label: t('Metal at B2: DI2 is on, and only DI2.', 'Kov u B2: sepnutý je DI2 a jen ten.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && din(r.st) === 2)(tryOut(st, [see('part2')])) },
    { label: t('No metal: no input is on.', 'Žádný kov: žádný vstup není sepnutý.'), met: (st) => din(tryOut(st, [see('part1')]).st) === 1 && din(tryOut(st, [see('part2')]).st) === 2 && din(tryOut(st, []).st) === 0 },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k = b.put('relay24', 1, 20).id;
    b.wire('G1.+', 'X3P.t', 'dblue', 0.75);
    b.wire('A1.P24', `${k}.A1`, 'dblue', 0.75);
    b.wire(`${k}.A1`, `${k}.11`, 'dblue', 0.75);
    b.wire(`${k}.11`, 'X4P.t', 'dblue', 0.75);
    b.wire('G1.-', 'X3M.t', 'dblue', 0.75);
    b.wire('A1.DIGND', 'X4M.t', 'dblue', 0.75);
    b.wire('X3S.t', 'A1.DI1', 'dblue', 0.75);
    b.wire(`${k}.A2`, 'X4S.t', 'dblue', 0.75);
    b.wire(`${k}.14`, 'A1.DI2', 'dblue', 0.75);
  },
};

export const SNS_CHALLENGES: CabinetChallengeDef[] = [limit, threeWire, lightBarrier, sorting, level, sinking, toPlc];
