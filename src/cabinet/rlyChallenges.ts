/**
 * Relay Logic (RLY) and its off-shoots, built in the electrical cabinet: RLY-0-1 … RLY-0-4,
 * RLY-1-1 Self-Holding, RLY-2-1 Interlock. Each brings its terminal strips and cables, the loads
 * outside, the parts bin, the schematic layout, its goals and a panel builder's answer.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import type { Note } from '../net/net';
import type { PlcChallengeDef } from '../plc/plcChallenges';
import type { PartType } from './parts';
import { RAIL_MM, TERM_W, builder, type CabinetSetup, type CabinetState, type StripDef } from './model';
import { allSelectors, breakers, burnt, feed, has, input, lit, nets, press, selector, tryOut, wireChecks } from './sim';
import type { SchLayout } from './schematicDraw';

export interface CabinetGoal {
  label: string;
  met(st: CabinetState): boolean;
}

export interface CabinetChallengeDef {
  id: string;
  title: string;
  brief: string;
  success: string;
  intro?: { kicker: string; headline: string; body: string; tools: string[]; knowledge: string[] };
  knowledge: KnowledgeCard[];
  setup: CabinetSetup;
  bin: PartType[];
  sch: SchLayout;
  /** The goals; with a PLC program (`plc`) they are phase 1, the wiring. */
  goals: CabinetGoal[];
  /** Phase 2: the program, its machine and its own goals. Left out: no program, a PLC runs on DirectSwitch. */
  plc?: PlcChallengeDef;
  /** The Network window: what to write down in its notebook, and the windows to start with, the one for a phone last. */
  net?: { notes: Note[]; open: ('cab' | 'net')[] };
  /** The multimeter is out from the start. */
  meter?: boolean;
  /** A sandbox challenge that opens once these levels are finished (else: once its parts are met). */
  after?: string[];
  /** The panel builder's answer (tests, Dev: Solution). */
  solve(st: CabinetState): void;
}

/* ------------------------------------------------------------------ shared pieces */

export const FEED_1: CabinetSetup['feedText'] = '1/N/PE ~ 230 V 50 Hz';
export const FEED_3: CabinetSetup['feedText'] = '3/N/PE ~ 400/230 V 50 Hz';

/** Added to a brief whose feed strip has a 4-conductor N block. */
export const N_FOUR = t(' X1:N is a 4-conductor block: its clamps are joined inside, one wire goes into each.', ' X1:N je čtyřvodičová svorka: její vývody jsou uvnitř spojené a do každého patří jeden vodič.');

/** A single-phase feed on X1 (L, N, PE), cable 3G2.5 through an M20 gland; `four`: the blocks with four clamps, where two wires start. */
export const feed1 = (four: ('L' | 'N')[] = []): StripDef => ({
  name: 'X1', rail: 0, x: 0, ext: 'top', cable: { type: '3G2.5', gland: 'M20', dia: '6–13' },
  terms: [
    { id: 'X1L', label: 'L', type: four.includes('L') ? 'term4' : 'term', src: 'L1', core: { color: 'brown', cs: 2.5 } },
    { id: 'X1N', label: 'N', type: four.includes('N') ? 'termN4' : 'termN', src: 'N', core: { color: 'lblue', cs: 2.5 } },
    { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs: 2.5 } },
  ],
});

export const wiresOk: CabinetGoal = {
  label: t('Every wire: the right colour, thick enough for its breaker, fits its terminals, one per terminal-block clamp.', 'Každý vodič: správná barva, dost silný pro svůj jistič, vejde se do svorek, v každém vývodu svorky jen jeden.'),
  met: (st) => st.wires.length > 0 && Object.values(wireChecks(st)).every((c) => c.ok),
};
export const allLocked: CabinetGoal = {
  label: t('Every part locked on its rail.', 'Každý přístroj zamčený na liště.'),
  met: (st) => st.devs.some((d) => !d.fixed) && st.devs.every((d) => d.fixed || d.locked),
};

export const BASIC_BIN: PartType[] = ['term', 'termN', 'termPE'];

export const coilOn = (st: CabinetState, type: PartType): boolean => st.devs.some((d) => d.type === type && d.st.coil);

/* ------------------------------------------------------------------ knowledge */

export const K_CABINET: KnowledgeCard = {
  title: t('A cabinet, not a breadboard', 'Rozvaděč, ne nepájivé pole'),
  html: t(
    '<p>Machines are wired in a <b>cabinet</b>: parts clip onto a 35 mm <b>DIN rail</b>, wires run in slotted <b>ducts</b>, and everything from outside lands on <b>terminal strips</b> (X1, X2…).</p><p>Every wire end gets a <b>ferrule</b> (its colour tells the cross-section) and a <b>heat-shrink marker</b> with the wire’s number, the same number as in the schematic. Lock each part on its rail when it sits where you want it.</p>',
    '<p>Stroje se zapojují v <b>rozvaděči</b>: přístroje se nacvaknou na 35mm <b>DIN lištu</b>, vodiče vedou v děrovaných <b>žlabech</b> a všechno zvenku končí na <b>svorkovnicích</b> (X1, X2…).</p><p>Každý konec vodiče dostane <b>dutinku</b> (její barva prozradí průřez) a <b>bužírku</b> s číslem vodiče, stejným jako ve schématu. Když přístroj sedí, kde chceš, zamkni ho na liště.</p>',
  ),
  wiki: 'DIN_rail',
};
export const K_COLOURS: KnowledgeCard = {
  title: t('Wire colours', 'Barvy vodičů'),
  html: t(
    '<p>IEC 60204-1 recommends a colour for every circuit in a machine:</p><ul><li><b>black</b>: power circuits</li><li><b>red</b>: AC control circuits (still 230 V!)</li><li><b>dark blue</b>: DC control circuits (24 V); red for + and black for − pass too</li><li><b>light blue</b>: neutral N</li><li><b>green-yellow</b>: protective earth PE, nothing else, ever</li></ul><p>Pick a colour in the wire tool and it tells you why.</p>',
    '<p>IEC 60204-1 doporučuje pro každý obvod stroje barvu:</p><ul><li><b>černá</b>: silové obvody</li><li><b>červená</b>: ovládací obvody AC (pořád 230 V!)</li><li><b>tmavě modrá</b>: ovládací obvody DC (24 V); projde i červená pro + a černá pro −</li><li><b>světle modrá</b>: střední vodič N</li><li><b>zelenožlutá</b>: ochranný vodič PE, nikdy nic jiného</li></ul><p>Vyber barvu v nástroji pro vodiče a řekne ti proč.</p>',
  ),
  wiki: 'Electrical_wiring',
};
export const K_BREAKER: KnowledgeCard = {
  title: t('The breaker sets the wire', 'Jistič určuje vodič'),
  html: t(
    '<p>A <b>circuit breaker</b> trips on a short or an overload, but only above its rating: a B6 lets 6 A through all day. So every wire after it must carry 6 A without cooking: at least 0.75 mm². A wire before any breaker is guarded only by the fuse in front of the cabinet (16 A: 2.5 mm²).</p><p>The datasheet adds one more rule: what the <b>terminal clamps</b>. The breaker (OEZ LTE) takes 0.75–25 mm², but the contactor (Schneider LC1D09) only 1–4 mm², coil and auxiliary contacts included: every wire to a contactor is at least 1 mm². Tap a part to see its datasheet.</p><p>On AC a breaker does not care which way the current flows: feed it on <b>1</b> from the top or on <b>2</b> from below, whatever suits the wiring. The side the feed comes in on is its input; it protects the other.</p>',
    '<p><b>Jistič</b> vypne při zkratu nebo přetížení, ale až nad svou hodnotou: B6 pustí 6 A celý den. Každý vodič za ním proto musí 6 A unést, aniž by se vařil: aspoň 0.75 mm². Vodič ještě před jističem chrání jen pojistka před rozvaděčem (16 A: 2.5 mm²).</p><p>Katalogový list přidá ještě jedno pravidlo: co <b>svorka sevře</b>. Jistič (OEZ LTE) bere 0.75–25 mm², ale stykač (Schneider LC1D09) jen 1–4 mm², i na cívce a pomocných kontaktech: každý vodič ke stykači má aspoň 1 mm². Klepni na přístroj a uvidíš jeho katalogový list.</p><p>Na střídavém napětí je jističi jedno, kudy proud teče: napájej ho na <b>1</b> shora, nebo na <b>2</b> zdola, jak se to zapojení hodí. Strana, kudy přichází přívod, je jeho vstup; chrání tu druhou.</p>',
  ),
  wiki: 'Circuit_breaker',
};
export const K_RELAY: KnowledgeCard = {
  title: t('Coil and contacts', 'Cívka a kontakty'),
  html: t(
    '<p>A relay’s <b>coil</b> (A1–A2) pulls its contacts over. Contact numbers tell what they do: <b>11-14</b> closes when the coil is on (NO), <b>11-12</b> opens (NC). In the schematic contacts are always drawn at rest, coil off.</p>',
    '<p><b>Cívka</b> relé (A1–A2) přitáhne jeho kontakty. Čísla kontaktů prozradí, co dělají: <b>11-14</b> sepne, když je cívka pod proudem (spínací), <b>11-12</b> rozepne (rozpínací). Ve schématu se kontakty kreslí vždy v klidu, s cívkou bez proudu.</p>',
  ),
  wiki: 'Relay', // i18n-ignore
};
export const K_SIGNAL: KnowledgeCard = {
  title: t('Signals at 24 V', 'Signály na 24 V'),
  html: t(
    '<p>A sensor has no power of its own: a <b>float switch</b> is only a contact that closes when the water lifts it. The cabinet’s <b>24 V DC power supply</b> sends +24 V out to it, and what comes back drives a coil. 24 V is safe to touch and easy to carry on thin cable.</p><p>An <b>interface relay</b> with a 24 V coil turns that signal into a contact that can switch 230 V. The two sides never meet: put 230 V on the 24 V coil and it burns. Wire the plus in <b>red</b> or <b>dark blue</b>, the minus in <b>black</b> or <b>dark blue</b>.</p>',
    '<p>Snímač nemá vlastní energii: <b>plovákový spínač</b> je jen kontakt, který sepne, když ho voda zvedne. <b>Napájecí zdroj 24 V DC</b> v rozvaděči mu pošle +24 V a to, co se vrátí, napájí cívku. 24 V je bezpečné na dotyk a snadno se vede tenkým kabelem.</p><p><b>Vazební relé</b> s cívkou na 24 V udělá z toho signálu kontakt, který spíná 230 V. Obě strany se nikdy nepotkají: dej na cívku 24 V napětí 230 V a shoří. Plus zapojuj <b>červeně</b> nebo <b>tmavě modře</b>, minus <b>černě</b> nebo <b>tmavě modře</b>.</p>',
  ),
  wiki: 'Float_switch',
};
export const K_THREE: KnowledgeCard = {
  title: t('Three phases', 'Tři fáze'),
  html: t(
    '<p>The <b>3/N/PE</b> feed brings three phases L1 L2 L3, 400 V between any two, 230 V from each to N. Big loads take all three: a 9 kW heater draws 9000 / (√3 × 400) ≈ 13 A per phase. A <b>contactor</b> switches the three with its main contacts 1-2, 3-4, 5-6; its 230 V coil sits between one phase and N, never between two phases.</p>',
    '<p>Přívod <b>3/N/PE</b> přivádí tři fáze L1 L2 L3, mezi kterýmikoli dvěma 400 V, z každé na N 230 V. Velké spotřebiče berou všechny tři: topení 9 kW odebírá 9000 / (√3 × 400) ≈ 13 A na fázi. <b>Stykač</b> je spíná hlavními kontakty 1-2, 3-4, 5-6; jeho cívka na 230 V patří mezi jednu fázi a N, nikdy mezi dvě fáze.</p>',
  ),
  wiki: 'Three-phase_electric_power',
};
export const K_GLAND: KnowledgeCard = {
  title: t('Cable glands', 'Kabelové průchodky'),
  html: t(
    '<p>Every cable enters the cabinet through a <b>cable gland</b> (M16, M20, M25…). The gland grips the cable’s jacket, seals the hole and takes the pull off the terminals. Each size takes a range of cable diameters: a 5G4 feed (Ø about 14 mm) needs an M25.</p>',
    '<p>Každý kabel vchází do rozvaděče <b>kabelovou průchodkou</b> (M16, M20, M25…). Průchodka sevře plášť kabelu, utěsní otvor a vezme tah ze svorek. Každá velikost bere určitý rozsah průměrů: přívod 5G4 (Ø asi 14 mm) potřebuje M25.</p>',
  ),
  wiki: 'Cable_gland',
};
export const K_HOLD: KnowledgeCard = {
  title: t('Self-holding', 'Samodržení'),
  html: t(
    '<p>A push-button springs back. To keep a motor running, the contactor’s own <b>13-14</b> contact goes in parallel with START: once KM1 is in, it feeds its own coil. <b>STOP</b> is an NC button in series: pressing it breaks the hold. A power cut drops the coil too, and the motor does not restart by itself when power returns. That is the point.</p>',
    '<p>Tlačítko se vrací. Aby motor běžel dál, dá se vlastní kontakt stykače <b>13-14</b> paralelně ke START: jakmile KM1 sepne, napájí si cívku sám. <b>STOP</b> je rozpínací tlačítko v sérii: jeho stisk přidržení přeruší. Výpadek proudu cívku také pustí a po návratu napětí se motor sám nerozjede. O to jde.</p>',
  ),
  wiki: 'Ladder_logic',
};
export const K_LOCK: KnowledgeCard = {
  title: t('Interlocking', 'Vzájemné blokování'),
  html: t(
    '<p>Two contactors that must never be on together (two pumps on one small feed, forward and reverse of one motor) <b>lock each other out</b>: each coil is fed through the other contactor’s <b>NC contact 21-22</b>. Whichever pulls in first opens the other’s path.</p>',
    '<p>Dva stykače, které nesmí nikdy sepnout spolu (dvě čerpadla na slabém přívodu, chod vpřed a vzad jednoho motoru), se <b>navzájem blokují</b>: každá cívka je napájená přes <b>rozpínací kontakt 21-22</b> toho druhého stykače. Který sepne první, ten druhému cestu rozpojí.</p>',
  ),
  wiki: 'Interlock', // i18n-ignore
};

/* ------------------------------------------------------------------ RLY-0-1 */

const firstRail: CabinetChallengeDef = {
  id: 'rly-first-rail',
  title: t('First rail', 'První lišta'),
  brief: t('X1 brings 230 V: L, N and PE. Clip a B6 circuit breaker F1 and a pilot light H1 onto the rail, wire L → F1 → H1 → N, and lock both parts. Mind the colours and the cross-sections. Then switch the feed on: the cabinet goes live and H1 must light.', 'X1 přivádí 230 V: L, N a PE. Nacvakni na lištu jistič B6 F1 a signálku H1, zapoj L → F1 → H1 → N a oba přístroje zamkni. Hlídej barvy a průřezy. Pak zapni přívod: rozvaděč bude pod napětím a H1 musí svítit.'),
  success: t('A breaker, a light, three wires with ferrules and markers: your first control circuit works, and it is wired by the rules.', 'Jistič, signálka, tři vodiče s dutinkami a bužírkami: tvůj první ovládací obvod funguje a je zapojený podle pravidel.'),
  intro: {
    kicker: t('Automation · Relay Logic', 'Automatizace · Reléová logika'),
    headline: t('Control circuits', 'Ovládací obvody'),
    body: t('The power circuit feeds the loads; the control circuit decides when. Before any chip, machines were run by lights, buttons, relays and contactors, wired so that the wiring itself is the program. It still is in many machines, and every PLC speaks its language.', 'Silová část napájí spotřebiče, ovládací část rozhoduje kdy. Před čipy řídily stroje signálky, tlačítka, relé a stykače, zapojené tak, že program je samo zapojení. V mnoha strojích to tak je dodnes a každé PLC mluví stejným jazykem.'),
    tools: [t('Pilot lights, push-buttons, a rotary switch', 'Signálky, tlačítka, otočný vypínač'), t('Relays and contactors: a coil and its contacts', 'Relé a stykače: cívka a její kontakty'), t('Red control wires: AC control at 230 V', 'Červené ovládací vodiče: ovládání AC na 230 V')],
    knowledge: [t('Power circuit and control circuit', 'Silová a ovládací část'), t('A control circuit has its own small breaker', 'Ovládací obvod má vlastní malý jistič'), t('Coils, contacts and their numbers', 'Cívky, kontakty a jejich čísla')],
  },
  knowledge: [K_CABINET, K_COLOURS, K_BREAKER],
  setup: { rails: 1, fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 first rail · RLY-0-1', '=A1 první lišta · RLY-0-1'),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 470, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 150 }], lamp: [{ x: 60, y: 330 }] },
    loads: {},
  },
  goals: [
    { label: t('H1 lights while F1 (B6) is on.', 'H1 svítí, když je F1 (B6) zapnutý.'), met: (st) => has(st, 'mcb1') && lit(tryOut(st, []).st, 'lamp') },
    { label: t('F1 off: H1 goes dark (it is fed through F1).', 'F1 vypnutý: H1 zhasne (je napájená přes F1).'), met: (st) => has(st, 'mcb1') && lit(tryOut(st, []).st, 'lamp') && !lit(tryOut(st, [breakers('mcb1', false)]).st, 'lamp') },
    wiresOk,
    allLocked,
    {
      label: t('Switch the feed on: the cabinet is live and H1 lights.', 'Zapni přívod: rozvaděč je pod napětím a H1 svítí.'),
      met: (st) => st.feed && !st.fuse && lit(st, 'lamp'),
    },
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const h = b.put('lamp', 0, 56);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${h.id}.X1`, 'red', 1);
    b.wire(`${h.id}.X2`, 'X1N.b', 'lblue', 0.75);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ RLY-0-2 */

const coilContact: CabinetChallengeDef = {
  id: 'rly-coil-contact',
  title: t('Coil and contact', 'Cívka a kontakt'),
  brief: t('Push-button S1 drives relay K1’s coil. K1’s change-over contact shows the state: 11-14 lights the green H1 while the coil is on, 11-12 lights the red H2 while it is off. Feed it all through F1 (B6).', 'Tlačítko S1 ovládá cívku relé K1. Přepínací kontakt K1 ukazuje stav: 11-14 rozsvítí zelenou H1, když je cívka pod proudem, 11-12 červenou H2, když není. Všechno napájej přes F1 (B6).'),
  success: t('One coil, two contacts, opposite states: NO and NC from one change-over contact.', 'Jedna cívka, dva kontakty, opačné stavy: spínací a rozpínací z jednoho přepínacího kontaktu.'),
  knowledge: [K_RELAY, K_COLOURS, K_BREAKER],
  setup: { fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'start', 'relay', 'lamp', 'lampRed', ...BASIC_BIN],
  sch: {
    title: t('=A1 coil and contact · RLY-0-2', '=A1 cívka a kontakt · RLY-0-2'),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 490, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 130 }], sw: [{ x: 60, y: 230 }], 'relay:coil': [{ x: 60, y: 360 }], 'relay:con': [{ x: 200, y: 230 }], lamp: [{ x: 240, y: 360 }, { x: 160, y: 360 }] },
    loads: {},
  },
  goals: [
    {
      label: t('Hold S1: K1 pulls in, the green H1 lights, the red H2 goes dark.', 'Drž S1: K1 přitáhne, zelená H1 svítí, červená H2 zhasne.'),
      met: (st) => {
        const r = tryOut(st, [press('start', true)]).st;
        return coilOn(r, 'relay') && lit(r, 'lamp') && !lit(r, 'lampRed');
      },
    },
    {
      label: t('Let go: K1 drops out, the red H2 lights, the green H1 goes dark.', 'Pusť: K1 odpadne, červená H2 svítí, zelená H1 zhasne.'),
      met: (st) => {
        const r = tryOut(st, [press('start', true), press('start', false)]).st;
        return has(st, 'relay') && !coilOn(r, 'relay') && lit(r, 'lampRed') && !lit(r, 'lamp');
      },
    },
    {
      label: t('All of it fed through F1 (B6).', 'Všechno napájené přes F1 (B6).'),
      met: (st) => {
        const off = tryOut(st, [breakers('mcb1', false), press('start', true)]).st;
        return has(st, 'mcb1') && lit(tryOut(st, [press('start', true)]).st, 'lamp') && !lit(off, 'lamp') && !lit(off, 'lampRed');
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const s1 = b.put('start', 1, 10);
    const k = b.put('relay', 1, 40);
    const h1 = b.put('lamp', 2, 10);
    const h2 = b.put('lampRed', 2, 40);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${s1.id}.13`, 'red', 1);
    b.wire(`${s1.id}.14`, `${k.id}.A1`, 'red', 0.75);
    b.wire(`${k.id}.A2`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${f.id}.2`, `${k.id}.11`, 'red', 1);
    b.wire(`${k.id}.14`, `${h1.id}.X1`, 'red', 0.75);
    b.wire(`${k.id}.12`, `${h2.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, `${k.id}.A2`, 'lblue', 0.75);
    b.wire(`${h2.id}.X2`, `${h1.id}.X2`, 'lblue', 0.75);
  },
};

/* ------------------------------------------------------------------ RLY-0-3 */

const signalIn: CabinetChallengeDef = {
  id: 'rly-signal-in',
  title: t('Signal in', 'Signál zvenku'),
  brief: t('A float switch B1 in the tank is only a contact: it closes when the water is up. Give it 24 V from a power supply G1 (fed with 230 V through F1, B6): +24 V out on X2:1, through the float, back on X2:2 to the coil of a 24 V interface relay K1, and from A2 back to G1’s −. K1’s contact then sends 230 V (through F1) to the pump panel on X3. Tap the tank to fill or drain it.', 'Plovákový spínač B1 v nádrži je jen kontakt: sepne, když je voda nahoře. Dej mu 24 V ze zdroje G1 (napájeného 230 V přes F1, B6): +24 V ven na X2:1, přes plovák, zpátky na X2:2 do cívky vazebního relé K1 na 24 V a z A2 zpět na − zdroje G1. Kontakt K1 pak pošle 230 V (přes F1) do rozvaděče čerpadla na X3. Klepnutím na nádrž ji napustíš nebo vypustíš.') + N_FOUR,
  success: t('24 V out to the sensor, 24 V back to the coil, 230 V out to the pump panel, and the two sides never touch: that is what an interface relay is for.', '24 V ven ke snímači, 24 V zpět do cívky, 230 V ven do rozvaděče čerpadla a ty dvě strany se nikdy nedotknou: přesně k tomu je vazební relé.'),
  intro: {
    kicker: t('Relay Logic · Inputs', 'Reléová logika · Vstupy'),
    headline: t('A signal from outside', 'Signál zvenku'),
    body: t('Not everything that comes into a cabinet is power. Sensors send signals, usually at 24 V DC, and the 24 V comes from the cabinet itself: a power supply sends it out, the sensor’s contact sends it back. Here a float switch tells you the tank is full, and the cabinet has to pass that on to a pump at 230 V.', 'Ne všechno, co přichází do rozvaděče, je napájení. Snímače posílají signály, většinou 24 V DC, a těch 24 V dává sám rozvaděč: zdroj je pošle ven a kontakt snímače je vrátí zpátky. Tady ti plovákový spínač hlásí plnou nádrž a rozvaděč to musí předat čerpadlu na 230 V.'),
    tools: [t('Power supply 24 V DC', 'Napájecí zdroj 24 V DC'), t('Interface relay with a 24 V DC coil', 'Vazební relé s cívkou 24 V DC'), t('A signal input (X2) and an output (X3)', 'Signálový vstup (X2) a výstup (X3)'), t('The tank: tap it to move the float', 'Nádrž: klepnutím pohneš plovákem')],
    knowledge: [t('A sensor gets its 24 V from the cabinet', 'Snímač dostává 24 V z rozvaděče'), t('24 V DC signals and their wire colours', 'Signály 24 V DC a barvy jejich vodičů'), t('Keeping 24 V and 230 V apart', 'Oddělení 24 V a 230 V')],
  },
  knowledge: [K_SIGNAL, K_RELAY, K_GLAND],
  setup: {
    fuseA: 16,
    feedText: FEED_1,
    strips: [
      feed1(['N']),
      {
        name: 'X2', rail: 2, x: 100, ext: 'bot', cable: { type: '2×0.75', gland: 'M16', dia: '4.5–10' },
        terms: [
          { id: 'X2A', label: '1', type: 'term', core: { color: 'brown', cs: 0.75 } },
          { id: 'X2B', label: '2', type: 'term', core: { color: 'lblue', cs: 0.75 } },
        ],
      },
      {
        name: 'X3', rail: 2, x: 170, ext: 'bot', cable: { type: '2×1.5', gland: 'M16', dia: '4.5–10' },
        terms: [
          { id: 'X3A', label: '1', type: 'term', core: { color: 'brown', cs: 1.5 } },
          { id: 'X3N', label: 'N', type: 'termN', core: { color: 'lblue', cs: 1.5 } },
        ],
      },
    ],
    loads: [
      { id: 'B1', name: 'B1', desc: t('float switch', 'plovák'), kind: 'float', pins: ['X2A.b', 'X2B.b'], input: 'float' },
      { id: 'KM10', name: 'KM10', desc: t('pump panel', 'rozvaděč čerpadla'), kind: 'coil', pins: ['X3A.b', 'X3N.b'] },
    ],
  },
  bin: ['mcb1', 'psu', 'relay24', 'relay', ...BASIC_BIN],
  sch: {
    title: t('=A1 float signal · RLY-0-3', '=A1 signál plováku · RLY-0-3'),
    fixed: {
      X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 260, y: 50, dir: 1 },
      X2A: { x: 300, y: 330, dir: -1 }, X2B: { x: 420, y: 330, dir: -1 }, X3A: { x: 68, y: 370, dir: -1 }, X3N: { x: 130, y: 370, dir: -1 },
    },
    slots: { mcb1: [{ x: 60, y: 130 }], psu: [{ x: 200, y: 250 }], 'relay:con': [{ x: 60, y: 250 }], 'relay:coil': [{ x: 470, y: 230 }] },
    loads: {
      KM10: { box: { x: 40, y: 395, w: 120, h: 45 }, lines: [[[68, 370], [68, 395]], [[130, 370], [130, 395]]] },
      B1: { box: { x: 280, y: 395, w: 160, h: 45 }, lines: [[[300, 330], [300, 395]], [[420, 330], [420, 395]]] },
    },
  },
  goals: [
    {
      label: t('Float up: K1 (24 V DC) pulls in and the pump panel gets 230 V.', 'Plovák nahoře: K1 (24 V DC) přitáhne a rozvaděč čerpadla dostane 230 V.'),
      met: (st) => {
        const r = tryOut(st, [input('float', true)]);
        return !r.bad && coilOn(r.st, 'relay24') && r.st.out.KM10 === 'on';
      },
    },
    { label: t('Float down: the command goes off.', 'Plovák dole: povel zmizí.'), met: (st) => tryOut(st, [input('float', true)]).st.out.KM10 === 'on' && tryOut(st, [input('float', true), input('float', false)]).st.out.KM10 === 'off' },
    { label: t('Both G1 and the 230 V for the command come through F1 (B6).', 'G1 i 230 V pro povel jdou přes F1 (B6).'), met: (st) => has(st, 'mcb1') && tryOut(st, [input('float', true)]).st.out.KM10 === 'on' && ((r) => r.out.KM10 === 'off' && !coilOn(r, 'relay24'))(tryOut(st, [breakers('mcb1', false), input('float', true)]).st) },
    { label: t('K1’s coil runs on 24 V from G1: nothing burnt, no short.', 'Cívka K1 běží na 24 V ze zdroje G1: nic neshořelo, žádný zkrat.'), met: (st) => has(st, 'psu') && has(st, 'relay24') && coilOn(tryOut(st, [input('float', true)]).st, 'relay24') && [tryOut(st, [input('float', true)]), tryOut(st, [])].every((r) => !r.bad && !burnt(r.st)) },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const g = b.put('psu', 0, 60);
    const k = b.put('relay24', 1, 20);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${g.id}.L`, 'black', 1);
    b.wire(`${g.id}.N`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${g.id}.+`, 'X2A.t', 'dblue', 0.5);
    b.wire('X2B.t', `${k.id}.A1`, 'dblue', 0.5);
    b.wire(`${k.id}.A2`, `${g.id}.-`, 'dblue', 0.5);
    b.wire(`${f.id}.2`, `${k.id}.11`, 'red', 1);
    b.wire(`${k.id}.14`, 'X3A.t', 'red', 0.75);
    b.wire('X3N.t', 'X1N.b2', 'lblue', 0.75);
  },
};

/* ------------------------------------------------------------------ RLY-0-4 */

const threePhases: CabinetChallengeDef = {
  id: 'rly-three-phases',
  title: t('Three phases', 'Tři fáze'),
  brief: t('The feed X1 brings three phases, 3/N/PE 400/230 V. Switch the 9 kW heater E1 on X2 with contactor KM1 behind a 3-pole breaker Q1 (C16). Control at 230 V: L1 after Q1 → F1 (B6) → selector S1 → KM1’s coil → N. H1 shows the heater runs. PE needs no wire: the cabinet is steel, and its rails carry PE from X1 to X2.', 'Přívod X1 přivádí tři fáze, 3/N/PE 400/230 V. Spínej topení E1 o 9 kW na X2 stykačem KM1 za 3pólovým jističem Q1 (C16). Ovládání na 230 V: L1 za Q1 → F1 (B6) → přepínač S1 → cívka KM1 → N. H1 ukazuje, že topení topí. PE žádný vodič nepotřebuje: rozvaděč je ocelový a jeho lišty dovedou PE z X1 na X2.'),
  success: t('Power and control, black and red, 4, 2.5 and 1 mm²: a real heater panel.', 'Silová a ovládací část, černá a červená, 4, 2.5 a 1 mm²: skutečný rozvaděč topení.'),
  knowledge: [K_THREE, K_BREAKER, K_GLAND],
  setup: {
    fuseA: 25,
    feedText: FEED_3,
    strips: [
      {
        name: 'X1', rail: 0, x: 0, ext: 'top', cable: { type: '5G4', gland: 'M25', dia: '9–17' },
        terms: [
          { id: 'X1L1', label: 'L1', type: 'term', src: 'L1', core: { color: 'brown', cs: 4 } },
          { id: 'X1L2', label: 'L2', type: 'term', src: 'L2', core: { color: 'black', cs: 4 } },
          { id: 'X1L3', label: 'L3', type: 'term', src: 'L3', core: { color: 'grey', cs: 4 } },
          { id: 'X1N', label: 'N', type: 'termN', src: 'N', core: { color: 'lblue', cs: 4 } },
          { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs: 4 } },
        ],
      },
      {
        name: 'X2', rail: 2, x: RAIL_MM - 4 * TERM_W, ext: 'bot', cable: { type: '4G2.5', gland: 'M20', dia: '6–13' },
        terms: [
          { id: 'X2U', label: 'U', type: 'term', power: true, core: { color: 'brown', cs: 2.5 } },
          { id: 'X2V', label: 'V', type: 'term', power: true, core: { color: 'black', cs: 2.5 } },
          { id: 'X2W', label: 'W', type: 'term', power: true, core: { color: 'grey', cs: 2.5 } },
          { id: 'X2PE', label: 'PE', type: 'termPE', core: { color: 'gy', cs: 2.5 } },
        ],
      },
    ],
    loads: [{ id: 'E1', name: 'E1', desc: t('heater 3 × 3 kW', 'topení 3 × 3 kW'), kind: 'heater3', pins: ['X2U.b', 'X2V.b', 'X2W.b'] }],
  },
  bin: ['mcb3', 'mcb1', 'km', 'sel', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 heater control · RLY-0-4', '=A1 ovládání topení · RLY-0-4'),
    fixed: {
      X1L1: { x: 50, y: 45, dir: 1 }, X1L2: { x: 90, y: 45, dir: 1 }, X1L3: { x: 130, y: 45, dir: 1 }, X1PE: { x: 175, y: 45, dir: 1 }, X1N: { x: 260, y: 495, dir: -1 },
      X2U: { x: 50, y: 350, dir: -1 }, X2V: { x: 90, y: 350, dir: -1 }, X2W: { x: 130, y: 350, dir: -1 }, X2PE: { x: 175, y: 350, dir: -1 },
    },
    slots: {
      mcb3: [{ x: 50, y: 115 }], mcb1: [{ x: 260, y: 190 }], 'km:main': [{ x: 50, y: 235 }], 'km:coil': [{ x: 260, y: 410 }], 'km:aux': [{ x: 320, y: 310 }], 'km:aux2': [{ x: 400, y: 310 }],
      sw: [{ x: 260, y: 310 }], stop: [{ x: 260, y: 250 }], lamp: [{ x: 360, y: 410 }],
    },
    loads: { E1: { box: { x: 30, y: 380, w: 165, h: 50 }, lines: [[[50, 350], [50, 380]], [[90, 350], [90, 380]], [[130, 350], [130, 380]], [[175, 350], [175, 380]]] } },
  },
  goals: [
    {
      label: t('Q1 (3-pole C16) feeds the heater through KM1’s main contacts: all three phases while S1 is on, none when it is off.', 'Q1 (3pólový C16) napájí topení přes hlavní kontakty KM1: všechny tři fáze, když je S1 zapnutý, žádnou, když je vypnutý.'),
      met: (st) => {
        const on = tryOut(st, [allSelectors(true)]);
        return has(st, 'mcb3') && has(st, 'km') && !on.bad && on.st.out.E1 === 'on' && tryOut(st, [allSelectors(true), allSelectors(false)]).st.out.E1 === 'off';
      },
    },
    {
      label: t('Control at 230 V: L1 after Q1 → F1 (B6) → S1 → KM1 coil → N.', 'Ovládání na 230 V: L1 za Q1 → F1 (B6) → S1 → cívka KM1 → N.'),
      met: (st) => {
        const on = tryOut(st, [allSelectors(true)]);
        return has(st, 'mcb1') && on.st.out.E1 === 'on' && !burnt(on.st) && tryOut(st, [breakers('mcb1', false), allSelectors(true)]).st.out.E1 === 'off';
      },
    },
    { label: t('H1 lights while the heater runs.', 'H1 svítí, když topení topí.'), met: (st) => lit(tryOut(st, [allSelectors(true)]).st, 'lamp') && !lit(tryOut(st, []).st, 'lamp') },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb3', 0, 40);
    const f = b.put('mcb1', 0, 100);
    const km = b.put('km', 1, 30);
    const s1 = b.put('sel', 2, 20);
    const h1 = b.put('lamp', 2, 84);
    b.wire('X1L1.b', `${q.id}.1`, 'black', 4);
    b.wire('X1L2.b', `${q.id}.3`, 'black', 4);
    b.wire('X1L3.b', `${q.id}.5`, 'black', 4);
    b.wire(`${q.id}.2`, `${km.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.4`, `${km.id}.3`, 'black', 2.5);
    b.wire(`${q.id}.6`, `${km.id}.5`, 'black', 2.5);
    b.wire(`${km.id}.2`, 'X2U.t', 'black', 2.5);
    b.wire(`${km.id}.4`, 'X2V.t', 'black', 2.5);
    b.wire(`${km.id}.6`, 'X2W.t', 'black', 2.5);
    b.wire(`${q.id}.2`, `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${s1.id}.13`, 'red', 1);
    b.wire(`${s1.id}.14`, `${km.id}.A1`, 'red', 1);
    b.wire(`${km.id}.A1`, `${h1.id}.X1`, 'red', 1);
    b.wire(`${km.id}.A2`, 'X1N.b', 'lblue', 1);
    b.wire(`${h1.id}.X2`, `${km.id}.A2`, 'lblue', 1);
  },
};

/** X1's PE reaches X2's PE. */
export function samePE(st: CabinetState): boolean {
  // Through wires, terminal blocks, bridges and the rails PE blocks clamp onto.
  const uf = nets(st, 'prot');
  return uf.f('X1PE.t') === uf.f('X2PE.t');
}

/* ------------------------------------------------------------------ RLY-1-1 */

export const pumpOut = (terms: { id: string; label: string; type: 'term' | 'termN' | 'termPE'; power?: boolean }[], cable: string): StripDef => ({
  name: 'X2', rail: 2, x: RAIL_MM - terms.length * TERM_W, ext: 'bot', cable: { type: cable, gland: 'M20', dia: '6–13' },
  terms: terms.map((x) => ({ ...x, core: { color: x.type === 'termN' ? 'lblue' : x.type === 'termPE' ? 'gy' : x.label === '2' ? 'black' : 'brown', cs: 1.5 } })),
});

const selfHolding: CabinetChallengeDef = {
  id: 'rly-self-holding',
  title: t('Start, stop, hold', 'Start, stop, držet'),
  brief: t('Pump M1 on X2 runs from contactor KM1 behind Q1 (C10). A green START button and a red STOP button control it through F1 (B6). One press of START keeps it running (KM1’s 13-14 holds the coil), STOP stops it, and after a power cut it must stay off.', 'Čerpadlo M1 na X2 běží přes stykač KM1 za Q1 (C10). Ovládá ho zelené tlačítko START a červené STOP přes F1 (B6). Jeden stisk START ho rozběhne natrvalo (kontakt 13-14 KM1 drží cívku), STOP ho zastaví a po výpadku proudu musí zůstat stát.') + N_FOUR,
  success: t('The classic start–stop circuit: every machine with a motor has one.', 'Klasické zapojení start–stop: má ho každý stroj s motorem.'),
  knowledge: [K_HOLD, K_RELAY, K_BREAKER],
  setup: {
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(['N']), pumpOut([{ id: 'X2L', label: 'L', type: 'term', power: true }, { id: 'X2N', label: 'N', type: 'termN' }, { id: 'X2PE', label: 'PE', type: 'termPE' }], '3G1.5')],
    loads: [{ id: 'M1', name: 'M1', desc: t('pump 230 V', 'čerpadlo 230 V'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1c', 'mcb1', 'km', 'start', 'stop', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 pump start-stop · RLY-1-1', '=A1 čerpadlo start-stop · RLY-1-1'),
    fixed: { X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 175, y: 45, dir: 1 }, X1N: { x: 200, y: 495, dir: -1 }, X2L: { x: 50, y: 350, dir: -1 }, X2N: { x: 90, y: 350, dir: -1 }, X2PE: { x: 175, y: 350, dir: -1 } },
    slots: {
      mcb1c: [{ x: 50, y: 115 }], mcb1: [{ x: 260, y: 190 }], 'km:main': [{ x: 50, y: 235 }], 'km:coil': [{ x: 260, y: 410 }], 'km:aux': [{ x: 310, y: 310 }], 'km:aux2': [{ x: 380, y: 310 }],
      stop: [{ x: 260, y: 250 }], sw: [{ x: 260, y: 310 }], lamp: [{ x: 360, y: 410 }],
    },
    loads: { M1: { box: { x: 30, y: 380, w: 165, h: 50 }, lines: [[[50, 350], [50, 380]], [[90, 350], [90, 380]], [[175, 350], [175, 380]]] } },
  },
  goals: [
    { label: t('Press START and let go: KM1 holds itself in, M1 keeps running.', 'Stiskni START a pusť: KM1 se sám drží, M1 běží dál.'), met: (st) => tryOut(st, [press('start', true), press('start', false)]).st.out.M1 === 'on' },
    {
      label: t('Press STOP: M1 stops, and stays stopped when you let go.', 'Stiskni STOP: M1 se zastaví a stojí, i když pustíš.'),
      met: (st) => tryOut(st, [press('start', true), press('start', false)]).st.out.M1 === 'on' && tryOut(st, [press('start', true), press('start', false), press('stop', true), press('stop', false)]).st.out.M1 === 'off',
    },
    {
      label: t('After a power cut M1 stays off until START is pressed again.', 'Po výpadku proudu M1 stojí, dokud znovu nestiskneš START.'),
      met: (st) => tryOut(st, [press('start', true), press('start', false)]).st.out.M1 === 'on' && tryOut(st, [press('start', true), press('start', false), feed(false), feed(true)]).st.out.M1 === 'off',
    },
    {
      label: t('M1 through Q1 (C10) and KM1’s main contact; the control through F1 (B6).', 'M1 přes Q1 (C10) a hlavní kontakt KM1; ovládání přes F1 (B6).'),
      met: (st) => has(st, 'mcb1c') && has(st, 'mcb1') && tryOut(st, [press('start', true)]).st.out.M1 === 'on'
        && tryOut(st, [breakers('mcb1', false), press('start', true)]).st.out.M1 === 'off' && tryOut(st, [breakers('mcb1c', false), press('start', true)]).st.out.M1 === 'off',
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 30);
    const f = b.put('mcb1', 0, 50);
    const km = b.put('km', 1, 20);
    const stop = b.put('stop', 2, 10);
    const start = b.put('start', 2, 30);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, `${km.id}.1`, 'black', 1);
    b.wire(`${km.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X2N.t', 'X1N.b', 'lblue', 1);
    b.wire(`${q.id}.2`, `${f.id}.1`, 'black', 1);
    b.wire(`${f.id}.2`, `${stop.id}.11`, 'red', 1);
    b.wire(`${stop.id}.12`, `${start.id}.13`, 'red', 1);
    b.wire(`${start.id}.14`, `${km.id}.A1`, 'red', 1);
    b.wire(`${stop.id}.12`, `${km.id}.13`, 'red', 1);
    b.wire(`${km.id}.14`, `${km.id}.A1`, 'red', 1);
    b.wire(`${km.id}.A2`, 'X1N.b2', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ RLY-2-1 */

const interlock: CabinetChallengeDef = {
  id: 'rly-interlock',
  title: t('Never both', 'Nikdy obě'),
  brief: t('Two pumps share one small feed: M1 on X2:1 through KM1, M2 on X2:2 through KM2, both behind Q1 (C10). Selector S1 asks for M1, S2 for M2, through F1 (B6). They must never run together: whichever starts first locks the other out, using each contactor’s NC contact 21-22.', 'Dvě čerpadla sdílí jeden slabý přívod: M1 na X2:1 přes KM1, M2 na X2:2 přes KM2, obě za Q1 (C10). Přepínač S1 chce M1, S2 chce M2, přes F1 (B6). Nikdy nesmí běžet spolu: které se rozběhne první, zablokuje druhé rozpínacím kontaktem 21-22 svého stykače.') + N_FOUR,
  success: t('Two contactors that lock each other out: the same trick keeps a motor from running forward and back at once.', 'Dva stykače, které se navzájem blokují: stejný trik brání motoru běžet zároveň vpřed i vzad.'),
  knowledge: [K_LOCK, K_RELAY, K_COLOURS],
  setup: {
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(['N']), pumpOut([{ id: 'X21', label: '1', type: 'term', power: true }, { id: 'X22', label: '2', type: 'term', power: true }, { id: 'X2N', label: 'N', type: 'termN' }, { id: 'X2PE', label: 'PE', type: 'termPE' }], '4G1.5')],
    loads: [
      { id: 'M1', name: 'M1', desc: t('pump 1', 'čerpadlo 1'), kind: 'pump1', pins: ['X21.b', 'X2N.b'] },
      { id: 'M2', name: 'M2', desc: t('pump 2', 'čerpadlo 2'), kind: 'pump1', pins: ['X22.b', 'X2N.b'] },
    ],
  },
  bin: ['mcb1c', 'mcb1', 'km', 'sel', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 two pumps, interlocked · RLY-2-1', '=A1 dvě čerpadla, blokování · RLY-2-1'),
    fixed: {
      X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 300, y: 45, dir: 1 }, X1N: { x: 390, y: 495, dir: -1 },
      X21: { x: 50, y: 350, dir: -1 }, X22: { x: 190, y: 350, dir: -1 }, X2N: { x: 120, y: 350, dir: -1 }, X2PE: { x: 300, y: 350, dir: -1 },
    },
    slots: {
      mcb1c: [{ x: 50, y: 115 }], mcb1: [{ x: 390, y: 170 }], 'km:main': [{ x: 50, y: 235 }, { x: 190, y: 235 }], 'km:coil': [{ x: 340, y: 420 }, { x: 440, y: 420 }],
      'km:aux': [{ x: 505, y: 250 }, { x: 505, y: 340 }], 'km:aux2': [{ x: 440, y: 330 }, { x: 340, y: 330 }], sw: [{ x: 340, y: 250 }, { x: 440, y: 250 }], lamp: [{ x: 260, y: 470 }],
    },
    loads: {
      M1: { box: { x: 30, y: 385, w: 100, h: 45 }, lines: [[[50, 350], [50, 385]], [[120, 350], [120, 385]]] },
      M2: { box: { x: 150, y: 385, w: 100, h: 45 }, lines: [[[190, 350], [190, 385]], [[120, 360], [230, 360], [230, 385]]] },
    },
  },
  goals: [
    { label: t('S1 on: KM1 runs pump M1 (and only M1).', 'S1 zapnutý: KM1 pouští čerpadlo M1 (a jen M1).'), met: (st) => ((r) => r.out.M1 === 'on' && r.out.M2 === 'off')(tryOut(st, [selector('S1', true)]).st) },
    { label: t('S2 on: KM2 runs pump M2 (and only M2).', 'S2 zapnutý: KM2 pouští čerpadlo M2 (a jen M2).'), met: (st) => ((r) => r.out.M2 === 'on' && r.out.M1 === 'off')(tryOut(st, [selector('S2', true)]).st) },
    { label: t('S1 first, then S2: M1 keeps running, M2 stays locked out.', 'Nejdřív S1, pak S2: M1 běží dál, M2 zůstane zablokované.'), met: (st) => ((r) => r.out.M1 === 'on' && r.out.M2 === 'off')(tryOut(st, [selector('S1', true), selector('S2', true)]).st) },
    { label: t('S2 first, then S1: M2 keeps running, M1 stays locked out.', 'Nejdřív S2, pak S1: M2 běží dál, M1 zůstane zablokované.'), met: (st) => ((r) => r.out.M2 === 'on' && r.out.M1 === 'off')(tryOut(st, [selector('S2', true), selector('S1', true)]).st) },
    {
      label: t('Pumps through Q1 (C10), selectors through F1 (B6).', 'Čerpadla přes Q1 (C10), přepínače přes F1 (B6).'),
      met: (st) => has(st, 'mcb1c') && has(st, 'mcb1') && tryOut(st, [selector('S1', true)]).st.out.M1 === 'on' && tryOut(st, [breakers('mcb1', false), selector('S1', true)]).st.out.M1 === 'off' && tryOut(st, [breakers('mcb1c', false), selector('S1', true)]).st.out.M1 === 'off',
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 40);
    const f = b.put('mcb1', 0, 60);
    const k1 = b.put('km', 1, 10);
    const k2 = b.put('km', 1, 70);
    const s1 = b.put('sel', 2, 10);
    const s2 = b.put('sel', 2, 76);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, `${k1.id}.1`, 'black', 1);
    b.wire(`${k1.id}.1`, `${k2.id}.1`, 'black', 1);
    b.wire(`${k1.id}.2`, 'X21.t', 'black', 1);
    b.wire(`${k2.id}.2`, 'X22.t', 'black', 1);
    b.wire('X2N.t', 'X1N.b', 'lblue', 1);
    b.wire(`${q.id}.2`, `${f.id}.1`, 'black', 1);
    b.wire(`${f.id}.2`, `${s1.id}.13`, 'red', 1);
    b.wire(`${f.id}.2`, `${s2.id}.13`, 'red', 1);
    b.wire(`${s1.id}.14`, `${k2.id}.21`, 'red', 1);
    b.wire(`${k2.id}.22`, `${k1.id}.A1`, 'red', 1);
    b.wire(`${s2.id}.14`, `${k1.id}.21`, 'red', 1);
    b.wire(`${k1.id}.22`, `${k2.id}.A1`, 'red', 1);
    b.wire(`${k1.id}.A2`, 'X1N.b2', 'lblue', 1);
    b.wire(`${k2.id}.A2`, `${k1.id}.A2`, 'lblue', 1);
  },
};

export const RLY_CHALLENGES: CabinetChallengeDef[] = [firstRail, coilContact, signalIn, threePhases, selfHolding, interlock];
