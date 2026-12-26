/**
 * Machine Safety (SAF) and its off-shoots, built in the electrical cabinet: SAF-0-1 a stop that
 * survives a broken wire, SAF-0-2 guards, SAF-0-3 two contactors in series, SAF-1 Emergency Stop
 * (nothing restarts by itself, several buttons), SAF-2 Safety Relay (two channels, feedback).
 * SAF-0-4, a program behind a safety relay, is in src/plc/driveLevels.ts.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { builder, type CabinetState, type LoadDef, type StripDef } from './model';
import { BASIC_BIN, K_HOLD, K_RELAY, coilOn, pumpOut, type CabinetChallengeDef } from './rlyChallenges';
import { uvwpe } from './prtChallenges';
import { K_TWO_PLACES } from './mtrChallenges';
import { outStrip } from './trmChallenges';
import { FEED3, PREWIRED, TIDY, UVW, bots, motorSheet, pre, runsAfter, setup1, setup3, tap, three, tops, type PrePart, type PreWire } from './shared';
import { allSelectors, burnt, has, input, lit, nets, press, pressId, tryOut, type Step } from './sim';

/* ------------------------------------------------------------------ knowledge */

export const K_FAILSAFE: KnowledgeCard = {
  title: t('Fail to the safe side', 'Porucha na bezpečnou stranu'),
  html: t(
    '<p>Ask of every circuit: <b>what happens when a wire breaks?</b> Cables get crushed, screws work loose, and nobody notices until the day the button is needed.</p><ul><li>A STOP that <b>closes</b> a contact (NO): with a broken wire it does nothing at all, and the machine runs on.</li><li>A STOP that <b>opens</b> a contact (NC): a broken wire looks just like a press. The machine stops, and somebody comes to see why.</li></ul><p>So whatever must stop a machine works by <b>taking current away</b>. That is called <b>fail-safe</b>, or the closed-circuit principle.</p>',
    '<p>U každého obvodu se zeptej: <b>co se stane, když se přeruší vodič?</b> Kabel se přimáčkne, šroub se povolí a nikdo si toho nevšimne až do dne, kdy je tlačítko potřeba.</p><ul><li>STOP, které kontakt <b>spíná</b>: s přerušeným vodičem neudělá vůbec nic a stroj běží dál.</li><li>STOP, které kontakt <b>rozpíná</b>: přerušený vodič vypadá stejně jako stisk. Stroj se zastaví a někdo se přijde podívat proč.</li></ul><p>Všechno, co má stroj zastavit, proto pracuje tak, že <b>proud odebere</b>. Říká se tomu <b>fail-safe</b> neboli princip klidového proudu.</p>',
  ),
  wiki: 'Fail-safe', // i18n-ignore
};
export const K_GUARD: KnowledgeCard = {
  title: t('Guard doors', 'Ochranné kryty'),
  html: t(
    '<p>A guard keeps hands out. A <b>guard switch</b> (Telemecanique XCSPA791) tells the control circuit that it is shut: a key on the door goes into the switch and holds its NC contacts closed. Open the door and the key <b>pulls the contacts apart by force</b>, even welded ones. That is <b>positive opening</b>, marked ⊖.</p><p>Two rules:</p><ul><li>Open guard: the machine stops.</li><li>Shut again: it <b>stays off</b> until someone presses START. Somebody may still be standing inside.</li></ul>',
    '<p>Kryt drží ruce venku. <b>Spínač krytu</b> (Telemecanique XCSPA791) říká ovládání, že je zavřený: klíč na dvířkách zajede do spínače a drží jeho rozpínací kontakty sepnuté. Když dvířka otevřeš, klíč kontakty <b>silou roztrhne</b>, i kdyby byly svařené. To je <b>nucené rozepnutí</b>, značka ⊖.</p><p>Dvě pravidla:</p><ul><li>Kryt otevřený: stroj stojí.</li><li>Kryt zase zavřený: stroj <b>dál stojí</b>, dokud někdo nestiskne START. Uvnitř pořád může někdo být.</li></ul>',
  ),
  wiki: 'Interlock', // i18n-ignore
};
export const K_REDUNDANT: KnowledgeCard = {
  title: t('When the contactor sticks', 'Když se stykač zasekne'),
  html: t(
    '<p>A perfect STOP circuit takes the current from the coil, and the motor may still run: after a hard short or years of work the main contacts can <b>weld together</b>. That one part was a <b>single point of failure</b>.</p><p>The cure is <b>redundancy</b>: two contactors <b>in series</b>. If one sticks, the other still opens. But then you live on one, and must find out. So 21-22 of both go into the START path: a welded contactor cannot close its 21-22 (a <b>mirror contact</b>), and the machine will not start again until it is mended.</p>',
    '<p>Dokonalý obvod STOP vezme cívce proud, a motor přesto může běžet dál: po tvrdém zkratu nebo po letech práce se hlavní kontakty můžou <b>svařit</b>. Celé to stálo na jediném přístroji.</p><p>Lék je <b>redundance</b>: dva stykače <b>v sérii</b>. Když se jeden zasekne, druhý pořád rozepne. Jenže pak už žiješ jen na ten jeden a musíš se to dozvědět. Proto patří 21-22 obou do cesty ke START: svařený stykač svůj 21-22 sepnout nemůže (je to <b>zrcadlový kontakt</b>) a stroj se znovu nerozjede, dokud ho někdo neopraví.</p>',
  ),
  wiki: 'Redundancy_(engineering)',
};
export const K_ESTOP: KnowledgeCard = {
  title: t('The emergency stop', 'Nouzové zastavení'),
  html: t(
    '<p>A red mushroom head on a yellow ground (Schneider XALK178F), within reach wherever someone works. ISO 13850 asks:</p><ul><li>its contacts are <b>NC</b> and open by force</li><li>it <b>latches</b>: it stays in until somebody twists it</li><li>it <b>goes before everything else</b>: no START, selector or program may override it</li><li>twisting it back <b>starts nothing</b>: that only allows a new START</li></ul><p>It is the last help, not a replacement for guards, and not the everyday STOP.</p>',
    '<p>Červený hřib na žlutém podkladu (Schneider XALK178F), na dosah všude, kde někdo pracuje. ISO 13850 chce, aby:</p><ul><li>jeho kontakty byly <b>rozpínací</b> a rozpojily se silou</li><li><b>zůstal stisknutý</b>, dokud ho někdo neotočí</li><li>měl <b>přednost před vším</b>: žádné START, přepínač ani program ho nepřebije</li><li>jeho odblokování <b>nic nespustilo</b>: jen dovolí nový START</li></ul><p>Je to poslední pomoc, ne náhrada krytů a ne STOP na každý den.</p>',
  ),
  wiki: 'Kill_switch',
};
export const K_MASTER: KnowledgeCard = {
  title: t('Control on', 'Ovládání zapnuto'),
  html: t(
    '<p>A machine on a <b>selector</b> runs whenever the selector says so. Give the control circuit its voltage back (after an emergency stop, after a power cut) and it starts by itself, with somebody’s hand inside.</p><p>So the whole control voltage goes through a relay that <b>holds itself in</b>: K1 with its button CONTROL ON. Whatever drops it, it stays dropped, and everything behind it is dead until a person presses the button.</p><p>One change-over contact is enough: 11-14 feeds the line behind it, and the coil hangs on that same line.</p>',
    '<p>Stroj na <b>přepínači</b> běží, kdykoli to přepínač říká. Vrať ovládání napětí (po nouzovém zastavení, po výpadku) a rozjede se sám, i když v něm má někdo ruku.</p><p>Celé ovládací napětí proto vede přes relé, které <b>se drží samo</b>: K1 s tlačítkem OVLÁDÁNÍ ZAPNUTO. Ať ho shodí cokoli, zůstane dole a všechno za ním je mrtvé, dokud někdo nestiskne tlačítko.</p><p>Stačí jeden přepínací kontakt: 11-14 napájí větev za sebou a na stejné větvi visí i cívka.</p>',
  ),
  wiki: 'Emergency_stop',
};
export const K_CHANNELS: KnowledgeCard = {
  title: t('Two channels', 'Dva kanály'),
  html: t(
    '<p>One contact can stick, one cable can be crushed so that its two cores touch: then the button does nothing, and nothing shows it. So the emergency stop gets <b>two NC contacts</b>, each with its own loop to a <b>safety relay</b>: S11-S12 and S21-S22.</p><p>Either one that opens is enough to stop. And the relay <b>compares</b> them: if only one opened, something is wrong, and it refuses to start until both have opened and closed again.</p><p>One fault does not take the safety away, and it does not stay hidden. How far you must go is set by a <b>performance level</b>, PL a to e (ISO 13849-1), from how badly and how easily someone can be hurt.</p>',
    '<p>Jeden kontakt se může zaseknout, jeden kabel přimáčknout tak, že se jeho dvě žíly dotknou: tlačítko pak nedělá nic a nic to neukáže. Nouzové zastavení má proto <b>dva rozpínací kontakty</b>, každý s vlastní smyčkou do <b>bezpečnostního relé</b>: S11-S12 a S21-S22.</p><p>K zastavení stačí, když se rozpojí kterýkoli. A relé je <b>porovnává</b>: když se rozpojil jen jeden, něco není v pořádku a relé se odmítne zapnout, dokud se oba nerozpojí a znovu nesepnou.</p><p>Jedna porucha bezpečnost nevezme a nezůstane skrytá. Jak daleko musíš jít, určuje <b>úroveň vlastností</b> PL a až e (ISO 13849-1) podle toho, jak vážně a jak snadno se někdo může zranit.</p>',
  ),
  wiki: 'Safety_relay',
};
export const K_RESET: KnowledgeCard = {
  title: t('Wiring the XPSUAF', 'Zapojení XPSUAF'),
  html: t(
    '<ul><li><b>A1, A2</b>: its 24 V supply, + and −</li><li><b>S11-S12</b>, <b>S21-S22</b>: the two channels. It sends its own signal out on S11 and S21 and wants it back.</li><li><b>Y1-Y2</b>: the start button. It starts when the button is <b>let go</b>, so one that is taped down or stuck starts nothing.</li><li><b>13-14, 23-24, 33-34</b>: the safe contacts, for 230 V too. Inside, each is two relays in series.</li></ul><p>Give S and Y no voltage from outside: only the loops. Real relays also have a selector for the kind of start and of sensor.</p>',
    '<ul><li><b>A1, A2</b>: napájení 24 V, + a −</li><li><b>S11-S12</b>, <b>S21-S22</b>: dva kanály. Na S11 a S21 vysílá vlastní signál a chce ho zpátky.</li><li><b>Y1-Y2</b>: tlačítko startu. Zapne, když tlačítko <b>pustíš</b>, takže přilepené nebo zaseknuté tlačítko nic nespustí.</li><li><b>13-14, 23-24, 33-34</b>: bezpečné kontakty, i pro 230 V. Uvnitř je každý složený ze dvou relé v sérii.</li></ul><p>Na svorky S a Y nepřiváděj žádné napětí zvenku, jen smyčky. Skutečné relé má navíc přepínač na druh startu a snímače.</p>',
  ),
  wiki: 'Safety_relay',
};
export const K_FEEDBACK_LOOP: KnowledgeCard = {
  title: t('The feedback loop', 'Zpětnovazební smyčka'),
  html: t(
    '<p>The safety relay watches its inputs, but the contactors behind it can weld. So it gets to see them too: <b>21-22 of both contactors in series with the start button</b>, between Y1 and Y2.</p><p>All contactors out: the loop is closed and the start works. One of them stuck: its mirror contact stays open, the start button is cut off, and the relay will not come on. Manufacturers call this <b>EDM</b>, external device monitoring.</p><p>Remember where each contact works: 13-14 and 23-24 of the relay at 230 V, the loop Y1-Y2 at 24 V, in the same contactor.</p>',
    '<p>Bezpečnostní relé hlídá své vstupy, jenže stykače za ním se můžou svařit. Ať je tedy vidí taky: <b>21-22 obou stykačů v sérii s tlačítkem startu</b>, mezi Y1 a Y2.</p><p>Všechny stykače odpadlé: smyčka je uzavřená a start funguje. Jeden zaseknutý: jeho zrcadlový kontakt zůstane rozepnutý, tlačítko je odříznuté a relé se nezapne. Výrobci tomu říkají <b>EDM</b>, kontrola externích přístrojů.</p><p>Pamatuj, který kontakt kde pracuje: 13-14 a 23-24 relé na 230 V, smyčka Y1-Y2 na 24 V, v jednom a tomtéž stykači.</p>',
  ),
  wiki: 'Single_point_of_failure',
};

/* ------------------------------------------------------------------ shared pieces */

const MIX_A = 4.8;
const mixer = (o: Partial<LoadDef> = {}): LoadDef => ({ id: 'M1', name: 'M1', desc: t(`mixer 3~ · 2.2 kW`, `míchačka 3~ · 2.2 kW`), kind: 'motor3', pins: ['X2U.b', 'X2V.b', 'X2W.b'], amps: MIX_A, ...o });
/** Q1 is a motor breaker set to the nameplate: the motor is looked after, the level is about stopping it. */
export const BASE: PrePart[] = [['Q1', 'mpcb', 0, 40, MIX_A], ['F1', 'mcb1', 0, 94]];
export const UP: PreWire[] = [...three(FEED3, tops('Q1'), 4), ...three(bots('Q1'), tops('KM1'), 1.5), ['Q1.2', 'F1.1', 'black', 1.5]];
export const DOWN: PreWire[] = three(bots('KM1'), UVW, 1.5);
export const COIL_N: PreWire = ['KM1.A2', 'X1N.b', 'lblue', 1];
export const MOTOR = uvwpe('X2', 2, 1.5);

/** Terminals 1 … n for switches outside. */
export const outside = (name: string, n: number, rail: number, x: number, cable: string, gland = 'M20', dia = '6–13'): StripDef => outStrip(name, rail, { type: cable, gland, dia }, Array.from({ length: n }, (_, i) => ({ id: `${name}${i + 1}`, label: String(i + 1), type: 'term' as const, core: { color: 'black' as const, cs: 1 } })), x);
/** An emergency stop on two terminals of X3 (or two channels on four). */
export const estop = (name: string, key: string, pairs: [string, string][], o: Partial<LoadDef> = {}): LoadDef => ({
  id: name, name, desc: t('emergency stop', 'nouzové zastavení'), kind: 'contact', look: 'estop', pins: [`${pairs[0][0]}.b`], input: key,
  contacts: pairs.map(([a, b], i) => ({ a: `${a}.b`, b: `${b}.b`, nc: true, n: [`${i + 1}1`, `${i + 1}2`] as [string, string] })), ...o,
});
const guard = (name: string, key: string, a: string, b: string, desc: string, o: Partial<LoadDef> = {}): LoadDef => ({ id: name, name, desc, kind: 'contact', look: 'door', pins: [`${a}.b`], input: key, contacts: [{ a: `${a}.b`, b: `${b}.b`, nc: true, n: ['11', '12'] }], ...o });
export const hit = (key: string): Step => input(key, true);
export const free = (key: string): Step => input(key, false);
const others = (st: CabinetState, not: string): string | undefined => st.devs.find((d) => d.type === 'start' && d.id !== not)?.id;

/* ------------------------------------------------------------------ SAF-0-1 */

const brokenWire: CabinetChallengeDef = {
  id: 'saf-broken-wire',
  title: t('What if a wire breaks?', 'Co když se přeruší vodič?'),
  brief: t('The mixer M1 starts from the cabinet (START S1) and stops at the mixer: button S2 on X3 has two contacts, 11-12 (NC) on terminals 1-2 and 13-14 (NO) on 3-4. Pick the one that still protects people when the cable to it is torn, and wire the control circuit: F1, stop, S1 with KM1’s hold, KM1’s coil. Relay K1 is in the bin for whoever thinks they need it.', 'Míchačka M1 se spouští z rozvaděče (START S1) a zastavuje přímo u stroje: tlačítko S2 na X3 má dva kontakty, 11-12 (rozpínací) na svorkách 1-2 a 13-14 (spínací) na 3-4. Vyber ten, který lidi ochrání, i když se kabel k němu přetrhne, a zapoj ovládání: F1, zastavení, S1 se samodržením KM1, cívka KM1. Relé K1 je v zásobníku pro toho, kdo si myslí, že ho potřebuje.') + PREWIRED,
  success: t('A torn cable now looks like a press on STOP. The machine stands, and that is a nuisance, not an accident.', 'Přetržený kabel teď vypadá jako stisk STOP. Stroj stojí, a to je otrava, ne úraz.'),
  intro: {
    kicker: t('Automation · Machine Safety', 'Automatizace · Bezpečnost strojů'),
    headline: t('It must stop', 'Musí se zastavit'),
    body: t('So far the question was: does it work? From now on it is: what happens when something breaks? A safe circuit stops the machine when a button is pressed, when a door opens, when a wire is torn and when a contactor sticks. This is a game to learn the ideas; a real machine needs a risk assessment and a qualified person.', 'Dosud zněla otázka: funguje to? Odteď zní: co se stane, když se něco rozbije? Bezpečný obvod zastaví stroj, když někdo stiskne tlačítko, otevře dvířka, když se přetrhne vodič i když se zasekne stykač. Tohle je hra na pochopení principů; skutečný stroj potřebuje posouzení rizik a člověka s kvalifikací.'),
    tools: [t('Buttons, guards and emergency stops outside', 'Tlačítka, kryty a nouzová zastavení venku'), t('Buttons that break things: a torn wire, a stuck contact, a welded contactor', 'Tlačítka, která věci rozbíjejí: přetržený vodič, zaseknutý kontakt, svařený stykač'), t('A safety relay', 'Bezpečnostní relé')],
    knowledge: [t('Fail-safe circuits', 'Obvody, které selžou bezpečně'), t('Redundancy and mirror contacts', 'Redundance a zrcadlové kontakty'), t('Why nothing may restart by itself', 'Proč se nic nesmí rozjet samo')],
  },
  knowledge: [K_FAILSAFE, K_HOLD, K_RELAY],
  setup: setup3({
    strips: [MOTOR, outside('X3', 4, 2, 90, '4×1')],
    loads: [
      { id: 'S2', name: 'S2', desc: t('stop at the mixer', 'stop u míchačky'), kind: 'contact', look: 'button', pins: ['X31.b'], input: 'stop2', cut: 'cut', contacts: [{ a: 'X31.b', b: 'X32.b', nc: true, n: ['11', '12'] }, { a: 'X33.b', b: 'X34.b', n: ['13', '14'] }] },
      mixer(),
    ],
    pre: pre([...BASE, ['KM1', 'km', 1, 20]], [...UP, ...DOWN, COIL_N]),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'relay', 'start', ...BASIC_BIN],
  sch: motorSheet(t('broken wire · SAF-0-1', 'přetržený vodič · SAF-0-1'), {
    fixed: { X31: { x: 370, y: 205, dir: -1 }, X32: { x: 410, y: 205, dir: -1 }, X33: { x: 460, y: 205, dir: -1 }, X34: { x: 500, y: 205, dir: -1 } },
    slots: { 'km:main': [{ x: 50, y: 240 }], mcb1: [{ x: 260, y: 125 }], sw: [{ x: 260, y: 310 }], 'km:aux': [{ x: 320, y: 310 }], 'km:coil': [{ x: 260, y: 430 }], 'km:aux2': [{ x: 510, y: 380 }], 'relay:coil': [{ x: 430, y: 430 }], 'relay:con': [{ x: 430, y: 320 }] },
    loads: { S2: { box: { x: 355, y: 228, w: 160, h: 44 }, lines: [370, 410, 460, 500].map((x) => [[x, 205], [x, 228]]) } },
  }),
  goals: [
    { label: t('S1 starts the mixer and it keeps running.', 'S1 míchačku rozběhne a ta běží dál.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, tap('start'))) && !runsAfter(st, []) },
    { label: t('S2 at the mixer stops it for good.', 'S2 u míchačky ji zastaví a zůstane stát.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), hit('stop2')]) && !runsAfter(st, [...tap('start'), hit('stop2'), free('stop2')]) },
    { label: t('The cable to S2 is torn while it runs: it stops.', 'Kabel k S2 se za chodu přetrhne: zastaví se.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), hit('cut')]) },
    { label: t('With the cable torn it cannot be started at all.', 'S přetrženým kabelem ji vůbec nejde spustit.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [hit('cut'), press('start', true)]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('start', 2, 20).id;
    b.wire('F1.2', 'X31.t', 'red', 1);
    b.wire('X32.t', `${s1}.13`, 'red', 1);
    b.wire(`${s1}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s1}.14`, 'red', 1);
    b.wire(`${s1}.14`, 'KM1.A1', 'red', 1);
  },
};

/* ------------------------------------------------------------------ SAF-0-2 */

const guards: CabinetChallengeDef = {
  id: 'saf-guard',
  title: t('Two guards', 'Dva kryty'),
  brief: t('The mixer got guards at the front (B1 on X3:1-2) and at the back (B2 on X3:3-4). Each switch is closed while its door is shut. The mixer may run only with both shut; opening either stops it, and shutting it again starts nothing. STOP S1 and START S2 are yours to add, with KM1’s hold.', 'Míchačka dostala kryt vpředu (B1 na X3:1-2) i vzadu (B2 na X3:3-4). Každý spínač je sepnutý, dokud jsou jeho dvířka zavřená. Míchačka smí běžet jen s oběma zavřenými; otevření kterýchkoli ji zastaví a zavření nic nespustí. Přidej STOP S1 a START S2 se samodržením KM1.') + PREWIRED,
  success: t('Everything that may stop the machine stands in one row before the hold. Anything put beside START alone would be bypassed by 13-14.', 'Všechno, co smí stroj zastavit, stojí v jedné řadě před samodržením. Co by bylo jen vedle START, to by 13-14 obešel.'),
  knowledge: [K_GUARD, K_FAILSAFE, K_TWO_PLACES],
  setup: setup3({
    strips: [MOTOR, outside('X3', 4, 2, 90, '4×1')],
    loads: [guard('B1', 'front', 'X31', 'X32', t('front guard', 'přední kryt'), { cut: 'cut' }), guard('B2', 'back', 'X33', 'X34', t('back guard', 'zadní kryt')), mixer()],
    pre: pre([...BASE, ['KM1', 'km', 1, 20]], [...UP, ...DOWN, COIL_N]),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('two guards · SAF-0-2', 'dva kryty · SAF-0-2'), {
    fixed: { X31: { x: 340, y: 205, dir: -1 }, X32: { x: 385, y: 205, dir: -1 }, X33: { x: 440, y: 205, dir: -1 }, X34: { x: 485, y: 205, dir: -1 }, X1N: { x: 515, y: 505, dir: -1 } },
    slots: { 'km:main': [{ x: 50, y: 240 }], mcb1: [{ x: 260, y: 105 }], stop: [{ x: 515, y: 305 }], sw: [{ x: 515, y: 370 }], 'km:aux': [{ x: 410, y: 370 }], 'km:coil': [{ x: 515, y: 445 }], 'km:aux2': [{ x: 300, y: 430 }] },
    loads: {
      B1: { box: { x: 326, y: 228, w: 78, h: 44 }, lines: [[[340, 205], [340, 228]], [[385, 205], [385, 228]]] },
      B2: { box: { x: 426, y: 228, w: 78, h: 44 }, lines: [[[440, 205], [440, 228]], [[485, 205], [485, 228]]] },
    },
  }),
  goals: [
    { label: t('Both guards shut: START runs the mixer, STOP stops it.', 'Oba kryty zavřené: START míchačku rozběhne, STOP zastaví.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, []) && !runsAfter(st, [...tap('start'), ...tap('stop')]) },
    { label: t('Either guard opened: it stops.', 'Otevřeš kterýkoli kryt: zastaví se.'), met: (st) => runsAfter(st, tap('start')) && ['front', 'back'].every((k) => !runsAfter(st, [...tap('start'), hit(k)])) },
    { label: t('Shut again: it stays off until START.', 'Zase ho zavřeš: stojí, dokud nestiskneš START.'), met: (st) => runsAfter(st, tap('start')) && ['front', 'back'].every((k) => !runsAfter(st, [...tap('start'), hit(k), free(k)]) && runsAfter(st, [...tap('start'), hit(k), free(k), ...tap('start')])) },
    { label: t('With a guard open START does nothing, even held down.', 'S otevřeným krytem START nic neudělá, ani když ho držíš.'), met: (st) => runsAfter(st, tap('start')) && ['front', 'back', 'cut'].every((k) => !runsAfter(st, [hit(k), press('start', true)])) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('stop', 2, 10).id;
    const s2 = b.put('start', 2, 40).id;
    b.wire('F1.2', 'X31.t', 'red', 1);
    b.wire('X32.t', 'X33.t', 'red', 1);
    b.wire('X34.t', `${s1}.11`, 'red', 1);
    b.wire(`${s1}.12`, `${s2}.13`, 'red', 1);
    b.wire(`${s2}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s2}.14`, 'red', 1);
    b.wire(`${s2}.14`, 'KM1.A1', 'red', 1);
  },
};

/* ------------------------------------------------------------------ SAF-0-3 */

const WELDS = [{ key: 'weld1', km: 'KM1' }, { key: 'weld2', km: 'KM2' }];
const twoContactors: CabinetChallengeDef = {
  id: 'saf-two-contactors',
  title: t('When a contactor sticks', 'Když se stykač zasekne'),
  brief: t('START and STOP work, but a contactor can weld shut. Put a second one, KM2, in series: the motor current goes Q1 → KM1 → KM2 → X2, and both coils pull in together. Then lead the way to START through 21-22 of both, so that a stuck contactor lets nobody start again. Try it with the buttons under the mixer.', 'START a STOP fungují, jenže stykač se může svařit. Dej do série druhý, KM2: proud motoru půjde Q1 → KM1 → KM2 → X2 a obě cívky přitáhnou společně. Cestu ke START pak veď přes 21-22 obou, aby zaseknutý stykač nikoho nenechal znovu spustit stroj. Vyzkoušej to tlačítky pod míchačkou.') + PREWIRED,
  success: t('One contactor welds, the other still stops the machine, and the machine itself refuses to go on with only one.', 'Jeden stykač se svaří, druhý stroj pořád zastaví a stroj sám odmítne jet dál jen na jeden.'),
  knowledge: [K_REDUNDANT, K_FAILSAFE, K_HOLD],
  setup: setup3({
    loads: [mixer({ weld: WELDS })],
    pre: pre([...BASE, ['KM1', 'km', 1, 20], ['S1', 'stop', 2, 10], ['S2', 'start', 2, 40]], [...UP, COIL_N, ['F1.2', 'S1.11', 'red', 1], ['S1.12', 'KM1.13', 'red', 1], ['KM1.14', 'KM1.A1', 'red', 1], ['S2.14', 'KM1.14', 'red', 1]]),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('two in series · SAF-0-3', 'dva v sérii · SAF-0-3'), {
    slots: { 'km:main': [{ x: 50, y: 200 }, { x: 50, y: 290 }], mcb1: [{ x: 270, y: 100 }], stop: [{ x: 270, y: 165 }], 'km:aux2': [{ x: 270, y: 230 }, { x: 270, y: 290 }], sw: [{ x: 270, y: 355 }], 'km:aux': [{ x: 370, y: 300 }, { x: 480, y: 300 }], 'km:coil': [{ x: 270, y: 440 }, { x: 400, y: 440 }] },
    fixed: { X1N: { x: 270, y: 510, dir: -1 } },
  }),
  goals: [
    { label: t('START runs the mixer through both contactors, STOP stops it.', 'START míchačku rozběhne přes oba stykače, STOP zastaví.'), met: (st) => has(st, 'km') && !runsAfter(st, [...tap('start'), ...tap('stop')]) && ((r) => !r.bad && r.st.out.M1 === 'on' && r.st.devs.filter((d) => d.type === 'km' && d.st.coil).length === 2)(tryOut(st, tap('start'))) },
    ...WELDS.map(({ key, km }) => ({
      label: t(`${km} welds shut: STOP still stops the mixer.`, `${km} se svaří: STOP míchačku pořád zastaví.`),
      met: (st: CabinetState) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), hit(key), ...tap('stop')]) && has(st, 'km'),
    })),
    { label: t('With either of them welded START does nothing; mended, it works again.', 'Když je kterýkoli svařený, START nic neudělá; po opravě zase funguje.'), met: (st) => runsAfter(st, tap('start')) && WELDS.every(({ key }) => { const s = [...tap('start'), hit(key), ...tap('stop'), press('start', true)]; return !runsAfter(st, s) && ((r) => r.devs.filter((d) => d.type === 'km' && d.st.coil).length === 0)(tryOut(st, s).st) && runsAfter(st, [...tap('start'), hit(key), ...tap('stop'), free(key), ...tap('start')]); }) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k2 = b.put('km', 1, 90).id;
    for (const w of [...three(bots('KM1'), tops(k2), 1.5), ...three(bots(k2), UVW, 1.5)]) b.wire(...w);
    b.wire('KM1.A1', `${k2}.A1`, 'red', 1);
    b.wire('KM1.A2', `${k2}.A2`, 'lblue', 1);
    b.wire('S1.12', 'KM1.21', 'red', 1);
    b.wire('KM1.22', `${k2}.21`, 'red', 1);
    b.wire(`${k2}.22`, 'S2.13', 'red', 1);
  },
};

/* ------------------------------------------------------------------ SAF-1 Emergency Stop */

const noRestart: CabinetChallengeDef = {
  id: 'saf-estop',
  title: t('Nothing restarts by itself', 'Nic se nerozjede samo'),
  brief: t('Saw M1 and dust extractor M2 run on selectors: S1 and S2 switch KM1 and KM2, all wired. Now add the emergency stop S10 (X3:1-2) and relay K1 with a green button S3, CONTROL ON. From F1 through S10 to K1’s 11; behind 14 hangs K1’s own coil and the feed of both selectors; S3 bridges 11-14. Hit S10 with the selectors on, twist it back: both motors must stay off.', 'Pila M1 a odsávání M2 běží na přepínače: S1 a S2 spínají KM1 a KM2, všechno je zapojené. Přidej nouzové zastavení S10 (X3:1-2) a relé K1 se zeleným tlačítkem S3, OVLÁDÁNÍ ZAPNUTO. Z F1 přes S10 na 11 relé K1; za 14 visí cívka samotného K1 a napájení obou přepínačů; S3 přemostí 11-14. Udeř do S10 se zapnutými přepínači a otoč ho zpátky: oba motory musí zůstat stát.') + PREWIRED,
  success: t('The selectors still say “run”, but nobody listens until a person presses CONTROL ON.', 'Přepínače pořád říkají „běž“, ale nikdo je neposlouchá, dokud člověk nestiskne OVLÁDÁNÍ ZAPNUTO.'),
  knowledge: [K_ESTOP, K_MASTER, K_FAILSAFE],
  setup: {
    ...setup1({ loads: [
      estop('S10', 'estop', [['X31', 'X32']], { cut: 'cut' }),
      { id: 'M1', name: 'M1', desc: t('saw', 'pila'), kind: 'pump1', pins: ['X21.b', 'X2N.b'] },
      { id: 'M2', name: 'M2', desc: t('dust extractor', 'odsávání'), kind: 'pump1', pins: ['X22.b', 'X2N.b'] },
    ] }),
    strips: [setup1({ loads: [] }).strips[0], outside('X3', 2, 2, 6, '2×1', 'M16', '4.5–10'), pumpOut([{ id: 'X21', label: '1', type: 'term', power: true }, { id: 'X22', label: '2', type: 'term', power: true }, { id: 'X2N', label: 'N', type: 'termN' }, { id: 'X2PE', label: 'PE', type: 'termPE' }], '4G1.5')],
    pre: pre(
      [['Q1', 'mcb1c', 0, 24], ['Q2', 'mcb1c', 0, 42], ['F1', 'mcb1', 0, 64], ['KM1', 'km', 1, 10], ['KM2', 'km', 1, 60], ['S1', 'sel', 2, 46], ['S2', 'sel', 2, 100]],
      [['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.1', 'Q2.1', 'black', 2.5], ['Q2.1', 'F1.1', 'black', 2.5], ['Q1.2', 'KM1.1', 'black', 1], ['Q2.2', 'KM2.1', 'black', 1], ['KM1.2', 'X21.t', 'black', 1], ['KM2.2', 'X22.t', 'black', 1], ['X1N.b', 'X2N.t', 'lblue', 1], ['X1N.b2', 'KM1.A2', 'lblue', 1], ['KM1.A2', 'KM2.A2', 'lblue', 1], ['S1.13', 'S2.13', 'red', 1], ['S1.14', 'KM1.A1', 'red', 1], ['S2.14', 'KM2.A1', 'red', 1]],
    ),
  },
  bin: ['mcb1c', 'mcb1', 'km', 'relay', 'sel', 'start', ...BASIC_BIN],
  sch: {
    title: t('=A1 emergency stop · SAF-1-1', '=A1 nouzové zastavení · SAF-1-1'),
    fixed: {
      X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 200, y: 45, dir: 1 }, X1N: { x: 390, y: 505, dir: -1 }, X21: { x: 50, y: 350, dir: -1 }, X22: { x: 180, y: 350, dir: -1 }, X2N: { x: 220, y: 350, dir: -1 }, X2PE: { x: 265, y: 350, dir: -1 },
      X31: { x: 400, y: 110, dir: -1 }, X32: { x: 460, y: 110, dir: -1 },
    },
    slots: {
      mcb1c: [{ x: 50, y: 120 }, { x: 180, y: 120 }], mcb1: [{ x: 320, y: 110 }], 'km:main': [{ x: 50, y: 275 }, { x: 180, y: 275 }], 'relay:con': [{ x: 320, y: 220 }], sw: [{ x: 390, y: 330 }, { x: 490, y: 330 }, { x: 262, y: 200 }],
      'relay:coil': [{ x: 318, y: 430 }], 'km:coil': [{ x: 390, y: 430 }, { x: 490, y: 430 }], 'km:aux': [{ x: 40, y: 480 }, { x: 140, y: 480 }], 'km:aux2': [{ x: 90, y: 480 }, { x: 190, y: 480 }],
    },
    loads: {
      S10: { box: { x: 380, y: 135, w: 100, h: 44 }, lines: [[[400, 110], [400, 135]], [[460, 110], [460, 135]]] },
      M1: { box: { x: 30, y: 382, w: 78, h: 45 }, lines: [[[50, 350], [50, 382]], [[220, 362], [90, 362], [90, 382]]] },
      M2: { box: { x: 164, y: 382, w: 116, h: 45 }, lines: [[[180, 350], [180, 382]], [[220, 350], [220, 382]], [[265, 350], [265, 382]]] },
    },
  },
  goals: [
    { label: t('CONTROL ON pressed, S1 and S2 run their motors, one by one.', 'Po OVLÁDÁNÍ ZAPNUTO spouští S1 a S2 své motory, jeden po druhém.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on' && r.st.out.M2 === 'on')(tryOut(st, [...tap('start'), allSelectors(true)])) && ((r) => r.out.M1 === 'off' && r.out.M2 === 'off')(tryOut(st, tap('start')).st) },
    { label: t('Without CONTROL ON the selectors switch nothing.', 'Bez OVLÁDÁNÍ ZAPNUTO přepínače nespínají nic.'), met: (st) => allRun(st, [...tap('start'), allSelectors(true)]) && noneRun(st, [allSelectors(true)]) },
    { label: t('S10 stops both at once, even with the button held.', 'S10 zastaví oba naráz, i když někdo drží tlačítko.'), met: (st) => allRun(st, [...tap('start'), allSelectors(true)]) && noneRun(st, [...tap('start'), allSelectors(true), hit('estop')]) && noneRun(st, [press('start', true), allSelectors(true), hit('estop')]) },
    { label: t('S10 twisted back with the selectors still on: both stay off until CONTROL ON.', 'S10 otočený zpátky a přepínače pořád zapnuté: oba stojí až do OVLÁDÁNÍ ZAPNUTO.'), met: (st) => { const s = [...tap('start'), allSelectors(true), hit('estop'), free('estop')]; return allRun(st, s.slice(0, 3)) && noneRun(st, s) && allRun(st, [...s, ...tap('start')]); } },
    { label: t('A torn wire to S10 does the same as a hit.', 'Přetržený vodič k S10 udělá totéž co úder.'), met: (st) => allRun(st, [...tap('start'), allSelectors(true)]) && noneRun(st, [...tap('start'), allSelectors(true), hit('cut')]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k1 = b.put('relay', 1, 120).id;
    const s3 = b.put('start', 2, 24).id;
    b.wire('F1.2', 'X31.t', 'red', 1);
    b.wire('X32.t', `${k1}.11`, 'red', 1);
    b.wire(`${k1}.11`, `${s3}.13`, 'red', 1);
    b.wire(`${s3}.14`, `${k1}.14`, 'red', 1);
    b.wire(`${k1}.14`, `${k1}.A1`, 'red', 1);
    b.wire(`${k1}.A1`, 'S1.13', 'red', 1);
    b.wire(`${k1}.A2`, 'KM2.A2', 'lblue', 1);
  },
};
function allRun(st: CabinetState, s: Step[]): boolean {
  const r = tryOut(st, s).st;
  return r.out.M1 === 'on' && r.out.M2 === 'on';
}
function noneRun(st: CabinetState, s: Step[]): boolean {
  const r = tryOut(st, s).st;
  return r.out.M1 === 'off' && r.out.M2 === 'off';
}

const STOPS = ['e1', 'e2', 'e3'];
const threeStops: CabinetChallengeDef = {
  id: 'saf-estop-chain',
  title: t('Three red buttons', 'Tři červená tlačítka'),
  brief: t('A long conveyor has an emergency stop at every work place: S11, S12 and S13 on X3 (1-2, 3-4, 5-6). Chain them, and let the chain feed relay K1. While all three are out, K1’s 11-14 feeds START and KM1 with its hold. As soon as one is hit, K1 drops, the conveyor stops, and 11-12 lights the red H1. Twisted back: the light goes out, the conveyor waits for START S1.', 'Dlouhý dopravník má nouzové zastavení na každém pracovišti: S11, S12 a S13 na X3 (1-2, 3-4, 5-6). Zapoj je za sebe a řetězem napájej relé K1. Dokud jsou všechna tři odblokovaná, napájí kontakt 11-14 relé K1 START a KM1 se samodržením. Jakmile do některého někdo udeří, K1 odpadne, dopravník stojí a 11-12 rozsvítí červenou H1. Po otočení zpátky signálka zhasne a dopravník čeká na START S1.') + PREWIRED,
  success: t('One loop, any number of buttons, and a light that says “somebody pressed one”. It would light for a torn wire too.', 'Jedna smyčka, libovolný počet tlačítek a signálka, která říká „někdo je stiskl“. Rozsvítila by se i při přetrženém vodiči.'),
  knowledge: [K_ESTOP, K_RELAY, K_TWO_PLACES],
  setup: setup3({
    strips: [MOTOR, outside('X3', 6, 2, 50, '7×1')],
    loads: [...STOPS.map((k, i) => estop(`S1${i + 1}`, k, [[`X3${2 * i + 1}`, `X3${2 * i + 2}`]], i === 1 ? { cut: 'cut' } : {})), mixer({ desc: t('conveyor 3~ · 2.2 kW', 'dopravník 3~ · 2.2 kW') })],
    pre: pre([...BASE, ['KM1', 'km', 1, 20]], [...UP, ...DOWN, COIL_N]),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'relay', 'start', 'lampRed', ...BASIC_BIN],
  sch: motorSheet(t('chain of stops · SAF-1-2', 'řetěz zastavení · SAF-1-2'), {
    fixed: { ...Object.fromEntries([0, 1, 2].flatMap((i) => [[`X3${2 * i + 1}`, { x: 300 + i * 78, y: 175, dir: -1 as const }], [`X3${2 * i + 2}`, { x: 341 + i * 78, y: 175, dir: -1 as const }]])), X1N: { x: 390, y: 510, dir: -1 } },
    slots: { 'km:main': [{ x: 50, y: 240 }], mcb1: [{ x: 260, y: 110 }], 'relay:con': [{ x: 260, y: 290 }], sw: [{ x: 390, y: 340 }], 'km:aux': [{ x: 450, y: 340 }], 'km:coil': [{ x: 390, y: 440 }], 'relay:coil': [{ x: 520, y: 440 }], lamp: [{ x: 260, y: 440 }], 'km:aux2': [{ x: 520, y: 320 }] },
    loads: Object.fromEntries([0, 1, 2].map((i) => [`S1${i + 1}`, { box: { x: 287 + i * 78, y: 197, w: 68, h: 44 }, lines: [[[300 + i * 78, 175], [300 + i * 78, 197]], [[341 + i * 78, 175], [341 + i * 78, 197]]] }])),
  }),
  goals: [
    { label: t('All three out: START runs the conveyor, and it keeps running.', 'Všechna tři odblokovaná: START dopravník rozběhne a ten běží dál.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, tap('start'))) && !runsAfter(st, []) },
    { label: t('Any of the three stops it.', 'Zastaví ho kterékoli ze tří.'), met: (st) => runsAfter(st, tap('start')) && STOPS.every((k) => !runsAfter(st, [...tap('start'), hit(k)]) && !runsAfter(st, [hit(k), press('start', true)])) },
    { label: t('The red H1 lights while one is pressed, and only then.', 'Červená H1 svítí, dokud je některé stisknuté, a jen tehdy.'), met: (st) => has(st, 'lampRed') && !lit(tryOut(st, []).st, 'lampRed') && !lit(tryOut(st, tap('start')).st, 'lampRed') && [...STOPS, 'cut'].every((k) => lit(tryOut(st, [hit(k)]).st, 'lampRed') && !lit(tryOut(st, [hit(k), free(k)]).st, 'lampRed')) },
    { label: t('Twisted back, the conveyor waits for START.', 'Po otočení zpátky dopravník čeká na START.'), met: (st) => runsAfter(st, tap('start')) && STOPS.every((k) => !runsAfter(st, [...tap('start'), hit(k), free(k)]) && runsAfter(st, [hit(k), free(k), ...tap('start')])) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k1 = b.put('relay', 1, 90).id;
    const s1 = b.put('start', 2, 6).id;
    const h1 = b.put('lampRed', 2, 28).id;
    b.wire('F1.2', 'X31.t', 'red', 1);
    b.wire('X32.t', 'X33.t', 'red', 1);
    b.wire('X34.t', 'X35.t', 'red', 1);
    b.wire('X36.t', `${k1}.A1`, 'red', 1);
    b.wire('F1.2', `${k1}.11`, 'red', 1);
    b.wire(`${k1}.12`, `${h1}.X1`, 'red', 1);
    b.wire(`${k1}.14`, `${s1}.13`, 'red', 1);
    b.wire(`${s1}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s1}.14`, 'red', 1);
    b.wire(`${s1}.14`, 'KM1.A1', 'red', 1);
    b.wire('KM1.A2', `${k1}.A2`, 'lblue', 1);
    b.wire(`${k1}.A2`, `${h1}.X2`, 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ SAF-2 Safety Relay */

/** The safety relay is off, on, or has found a fault. */
export const ks = (st: CabinetState): 'on' | 'fault' | 'off' => ((d) => (d?.st.coil ? 'on' : d?.st.fault ? 'fault' : 'off'))(st.devs.find((x) => x.type === 'srel'));
/** The button at Y1-Y2: with every contact closed it bridges them. */
function resetId(st: CabinetState): string | undefined {
  const k = st.devs.find((d) => d.type === 'srel')?.id;
  if (!k) return undefined;
  const uf = nets(st, 'prot');
  return st.devs.find((d) => d.type === 'start' && uf.f(`${d.id}.13`) === uf.f(`${k}.Y1`))?.id;
}
export const G1: PreWire[] = [['F1.2', 'G1.L', 'black', 1], ['G1.N', 'X1N.b2', 'lblue', 1]];
export const robot = (o: Partial<LoadDef> = {}): LoadDef => mixer({ desc: t('robot drive 3~ · 2.2 kW', 'pohon robota 3~ · 2.2 kW'), ...o });

const twoChannels: CabinetChallengeDef = {
  id: 'saf-relay-two',
  title: t('Two channels', 'Dva kanály'),
  brief: t('The robot’s emergency stop S10 has two contacts, on X3:1-2 and X3:3-4. Put the safety relay KS1 in: 24 V from G1 to A1 and A2, the first contact between S11 and S12, the second between S21 and S22, and a green button S3, RESET, between Y1 and Y2. Its safe contact 13-14 goes into the control circuit between F1 and STOP S1. Then let channel 1 stick and see what KS1 does.', 'Nouzové zastavení robota S10 má dva kontakty, na X3:1-2 a X3:3-4. Přidej bezpečnostní relé KS1: 24 V z G1 na A1 a A2, první kontakt mezi S11 a S12, druhý mezi S21 a S22 a zelené tlačítko S3, RESET, mezi Y1 a Y2. Jeho bezpečný kontakt 13-14 patří do ovládání mezi F1 a STOP S1. Pak nech kanál 1 zaseknout a sleduj, co KS1 udělá.') + PREWIRED,
  success: t('With one channel stuck the other one still stops the robot, and the relay will not let it start again. The fault has nowhere to hide.', 'Když se jeden kanál zasekne, druhý robota pořád zastaví a relé ho znovu nepustí. Porucha se nemá kam schovat.'),
  knowledge: [K_CHANNELS, K_RESET, K_ESTOP],
  setup: setup3({
    strips: [MOTOR, outside('X3', 4, 2, 90, '4×1')],
    loads: [estop('S10', 'estop', [['X31', 'X32'], ['X33', 'X34']], { stuck: 'stuck', cut: 'cut' }), robot()],
    pre: pre(
      [...BASE, ['G1', 'psu', 0, 120], ['KM1', 'km', 1, 10], ['S1', 'stop', 2, 6], ['S2', 'start', 2, 28]],
      [...UP, ...DOWN, COIL_N, ...G1, ['S1.12', 'S2.13', 'red', 1], ['S2.13', 'KM1.13', 'red', 1], ['KM1.14', 'S2.14', 'red', 1], ['S2.14', 'KM1.A1', 'red', 1]],
    ),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'psu', 'srel', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('safety relay · SAF-2-1', 'bezpečnostní relé · SAF-2-1'), {
    fixed: { X1N: { x: 240, y: 510, dir: -1 }, X31: { x: 400, y: 110, dir: -1 }, X32: { x: 440, y: 110, dir: -1 }, X33: { x: 475, y: 110, dir: -1 }, X34: { x: 525, y: 110, dir: -1 } },
    slots: {
      'km:main': [{ x: 50, y: 240 }], mcb1: [{ x: 240, y: 90 }], psu: [{ x: 330, y: 150 }], 'srel:pwr': [{ x: 330, y: 260 }], 'srel:in': [{ x: 412, y: 260 }], 'srel:out': [{ x: 240, y: 200 }, { x: 430, y: 450 }, { x: 490, y: 450 }],
      stop: [{ x: 240, y: 265 }], sw: [{ x: 240, y: 340 }, { x: 480, y: 350 }], 'km:aux': [{ x: 300, y: 340 }], 'km:coil': [{ x: 240, y: 440 }], 'km:aux2': [{ x: 370, y: 450 }],
    },
    loads: { S10: { box: { x: 388, y: 132, w: 150, h: 44 }, lines: [400, 440, 475, 525].map((x) => [[x, 110], [x, 132]]) } },
  }),
  goals: [
    { label: t('RESET pressed and let go: KS1 comes on. Then START runs the robot.', 'Stiskni a pusť RESET: KS1 se zapne. START pak robota rozběhne.'), met: (st) => two(st, (rst, go) => ks(tryOut(st, [pressId(rst, true)]).st) === 'off' && ((r) => !r.bad && !burnt(r.st) && ks(r.st) === 'on' && r.st.out.M1 === 'on')(tryOut(st, [...click(rst), ...click(go)])) && !runsAfter(st, click(go))) },
    { label: t('S10 stops it. Twisted back, it needs RESET and then START.', 'S10 ho zastaví. Po otočení zpátky ho oživí jen RESET a potom START.'), met: (st) => two(st, (rst, go) => { const on = [...click(rst), ...click(go)]; return runsAfter(st, on) && !runsAfter(st, [...on, hit('estop')]) && !runsAfter(st, [...on, hit('estop'), free('estop'), ...click(go)]) && runsAfter(st, [...on, hit('estop'), free('estop'), ...on]); }) },
    { label: t('Channel 1 stuck: S10 still stops it, and KS1 refuses the next RESET.', 'Kanál 1 zaseknutý: S10 ho pořád zastaví a KS1 další RESET odmítne.'), met: (st) => two(st, (rst, go) => { const on = [...click(rst), ...click(go)]; const s = [...on, hit('stuck'), hit('estop')]; return runsAfter(st, on) && !runsAfter(st, s) && ks(tryOut(st, [...s, free('estop'), ...on]).st) === 'fault'; }) },
    { label: t('A torn wire in channel 1 stops it too.', 'Zastaví ho i přetržený vodič v kanálu 1.'), met: (st) => two(st, (rst, go) => { const on = [...click(rst), ...click(go)]; return runsAfter(st, on) && !runsAfter(st, [...on, hit('cut')]); }) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k = b.put('srel', 1, 80).id;
    const s3 = b.put('start', 2, 60).id;
    b.wire('G1.+', `${k}.A1`, 'dblue', 0.75);
    b.wire('G1.-', `${k}.A2`, 'dblue', 0.75);
    b.wire(`${k}.S11`, 'X31.t', 'dblue', 0.75);
    b.wire('X32.t', `${k}.S12`, 'dblue', 0.75);
    b.wire(`${k}.S21`, 'X33.t', 'dblue', 0.75);
    b.wire('X34.t', `${k}.S22`, 'dblue', 0.75);
    b.wire(`${k}.Y1`, `${s3}.13`, 'dblue', 0.75);
    b.wire(`${s3}.14`, `${k}.Y2`, 'dblue', 0.75);
    b.wire('F1.2', `${k}.13`, 'red', 1);
    b.wire(`${k}.14`, 'S1.11', 'red', 1);
  },
};
export function two(st: CabinetState, f: (reset: string, go: string) => boolean): boolean {
  const r = resetId(st);
  const g = r && others(st, r);
  return Boolean(r && g) && f(r!, g!);
}
function click(id: string): Step[] {
  return [pressId(id, true), pressId(id, false)];
}

const feedback: CabinetChallengeDef = {
  id: 'saf-relay-feedback',
  title: t('The relay checks the contactors', 'Relé hlídá stykače'),
  brief: t('Both ends now: KS1 watches S10 over two channels, and behind it two contactors stand in series in the robot’s feed. 13-14 pulls in KM1, 23-24 pulls in KM2, both fed from F1. Between Y1 and Y2 goes a green START S1 and, in series with it, 21-22 of KM1 and of KM2. One press and release starts the robot. Then weld a contactor and try again.', 'Teď oba konce: KS1 hlídá S10 dvěma kanály a za ním stojí v přívodu robota dva stykače v sérii. 13-14 přitáhne KM1, 23-24 přitáhne KM2, oba napájené z F1. Mezi Y1 a Y2 patří zelené START S1 a v sérii s ním 21-22 stykačů KM1 a KM2. Jeden stisk a puštění robota spustí. Pak nech jeden stykač svařit a zkus to znovu.') + PREWIRED,
  success: t('Button, cable, relay, contactors: any one of them may fail, the robot still stops, and it will not start until it is mended.', 'Tlačítko, kabel, relé, stykače: selhat může kterýkoli z nich, robot se pořád zastaví a nerozjede se, dokud to někdo neopraví.'),
  knowledge: [K_FEEDBACK_LOOP, K_REDUNDANT, K_RESET, K_CHANNELS],
  setup: setup3({
    strips: [MOTOR, outside('X3', 4, 2, 90, '4×1')],
    loads: [estop('S10', 'estop', [['X31', 'X32'], ['X33', 'X34']], { stuck: 'stuck' }), robot({ weld: WELDS })],
    pre: pre(
      [...BASE, ['G1', 'psu', 0, 120], ['KM1', 'km', 1, 10], ['KM2', 'km', 1, 60], ['KS1', 'srel', 1, 130]],
      [
        ...UP, ...three(bots('KM1'), tops('KM2'), 1.5), ...three(bots('KM2'), UVW, 1.5), COIL_N, ['KM1.A2', 'KM2.A2', 'lblue', 1], ...G1, ['G1.+', 'KS1.A1', 'dblue', 0.75], ['G1.-', 'KS1.A2', 'dblue', 0.75],
        ['KS1.S11', 'X31.t', 'dblue', 0.75], ['X32.t', 'KS1.S12', 'dblue', 0.75], ['KS1.S21', 'X33.t', 'dblue', 0.75], ['X34.t', 'KS1.S22', 'dblue', 0.75],
      ],
    ),
  }),
  bin: ['mpcb', 'mcb1', 'km', 'psu', 'srel', 'start', ...BASIC_BIN],
  sch: motorSheet(t('feedback loop · SAF-2-2', 'zpětná vazba · SAF-2-2'), {
    fixed: { X1N: { x: 240, y: 510, dir: -1 }, X31: { x: 400, y: 110, dir: -1 }, X32: { x: 440, y: 110, dir: -1 }, X33: { x: 475, y: 110, dir: -1 }, X34: { x: 525, y: 110, dir: -1 } },
    slots: {
      'km:main': [{ x: 50, y: 200 }, { x: 50, y: 290 }], mcb1: [{ x: 240, y: 90 }], psu: [{ x: 330, y: 150 }], 'srel:pwr': [{ x: 330, y: 260 }], 'srel:in': [{ x: 412, y: 260 }], 'srel:out': [{ x: 240, y: 330 }, { x: 330, y: 340 }, { x: 390, y: 450 }],
      sw: [{ x: 480, y: 335 }], 'km:aux2': [{ x: 480, y: 395 }, { x: 480, y: 450 }], 'km:coil': [{ x: 240, y: 440 }, { x: 330, y: 440 }], 'km:aux': [{ x: 420, y: 390 }, { x: 435, y: 450 }],
    },
    loads: { S10: { box: { x: 388, y: 132, w: 150, h: 44 }, lines: [400, 440, 475, 525].map((x) => [[x, 110], [x, 132]]) } },
  }),
  goals: [
    { label: t('START pressed and let go: both contactors pull in and the robot runs.', 'Stiskni a pusť START: oba stykače přitáhnou a robot běží.'), met: (st) => ((r) => !r.bad && !burnt(r.st) && r.st.out.M1 === 'on' && r.st.devs.filter((d) => d.type === 'km' && d.st.coil).length === 2)(tryOut(st, tap('start'))) && !runsAfter(st, []) && !runsAfter(st, [press('start', true)]) },
    { label: t('S10 stops it, and twisted back it stays off.', 'S10 ho zastaví a po otočení zpátky dál stojí.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), hit('estop')]) && !runsAfter(st, [...tap('start'), hit('estop'), free('estop')]) },
    { label: t('Each contactor has a safe contact of its own: KM1 on 13-14, KM2 on 23-24.', 'Každý stykač má vlastní bezpečný kontakt: KM1 na 13-14, KM2 na 23-24.'), met: (st) => { const uf = nets(st, 'flow'); const f = (a: string, b: string): boolean => uf.f(a) === uf.f(b); return st.wires.length > (st.setup.pre?.wires.length ?? 0) && !coilOn(tryOut(st, []).st, 'km') && [['14', '24'], ['24', '14']].some(([a, b]) => f(`KS1.${a}`, 'KM1.A1') && f(`KS1.${b}`, 'KM2.A1')) && !f('KM1.A1', 'KM2.A1'); } },
    { label: t('Either contactor welded: S10 still stops the robot, and START is refused until it is mended.', 'Kterýkoli stykač svařený: S10 robota pořád zastaví a START nefunguje, dokud ho někdo neopraví.'), met: (st) => runsAfter(st, tap('start')) && WELDS.every(({ key }) => { const s = [...tap('start'), hit(key), hit('estop')]; return !runsAfter(st, s) && ks(tryOut(st, [...s, free('estop'), ...tap('start')]).st) !== 'on' && runsAfter(st, [...s, free('estop'), free(key), ...tap('start')]); }) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('start', 2, 20).id;
    b.wire('F1.2', 'KS1.13', 'red', 1);
    b.wire('KS1.13', 'KS1.23', 'red', 1);
    b.wire('KS1.14', 'KM1.A1', 'red', 1);
    b.wire('KS1.24', 'KM2.A1', 'red', 1);
    b.wire('KS1.Y1', `${s1}.13`, 'dblue', 0.75);
    b.wire(`${s1}.14`, 'KM1.21', 'dblue', 1);
    b.wire('KM1.22', 'KM2.21', 'dblue', 1);
    b.wire('KM2.22', 'KS1.Y2', 'dblue', 1);
  },
};

export const SAF_CHALLENGES: CabinetChallengeDef[] = [brokenWire, guards, twoContactors, noRestart, threeStops, twoChannels, feedback];
