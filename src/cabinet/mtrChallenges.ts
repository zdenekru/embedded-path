/**
 * Motor Control (MTR) and its off-shoots, built in the electrical cabinet: MTR-0-1 direct start,
 * MTR-0-2 the overload relay, MTR-0-3 two control stations, MTR-1 Reversing (two phases swapped,
 * the interlock), MTR-2 Star-Delta (six leads, the timer). MTR-0-4, the PLC in front of a contactor,
 * is a program: src/plc/driveLevels.ts.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { builder, type CabinetState, type Device, type LoadDef } from './model';
import { BASIC_BIN, K_BREAKER, K_HOLD, K_LOCK, K_THREE, N_FOUR, coilOn, type CabinetChallengeDef } from './rlyChallenges';
import { K_OVERLOAD, cooked } from './prtChallenges';
import { outStrip } from './trmChallenges';
import { FEED3, PREWIRED, TIDY, UVW, bots, motorSheet, powerCut, pre, runsAfter, setup3, tap, three, tops, type PreWire } from './shared';
import { breakers, elapse, has, input, lit, press, pressId, resetOverload, selector, tryOut, type Step } from './sim';

/* ------------------------------------------------------------------ knowledge */

export const K_DOL: KnowledgeCard = {
  title: t('Direct on line', 'Přímý rozběh'),
  html: t(
    '<p>The simplest way to start a three-phase motor: a <b>contactor</b> puts all three phases on it at once. It takes 5–8 times its rated current for a second or two, then settles. Up to about 3 or 4 kW nobody minds.</p><p>Two circuits, always drawn apart:</p><ul><li><b>power circuit</b>: breaker Q1 → contactor KM1 → motor, black, thick</li><li><b>control circuit</b>: F1 → STOP → START → KM1’s coil, red, thin</li></ul><p>A motor is not lit by one phase or two: with a phase missing it hums, draws too much and burns.</p>',
    '<p>Nejjednodušší způsob, jak rozběhnout třífázový motor: <b>stykač</b> na něj pustí všechny tři fáze naráz. Motor si na vteřinu nebo dvě vezme 5–8× víc než jmenovitý proud a pak se ustálí. Asi do 3 nebo 4 kW to nikomu nevadí.</p><p>Dva obvody, vždycky kreslené zvlášť:</p><ul><li><b>silový obvod</b>: jistič Q1 → stykač KM1 → motor, černě, silně</li><li><b>ovládací obvod</b>: F1 → STOP → START → cívka KM1, červeně, tence</li></ul><p>Jedna nebo dvě fáze motoru nestačí: když některá chybí, motor bručí, bere moc a shoří.</p>',
  ),
  wiki: 'Magnetic_starter',
};
export const K_OLR: KnowledgeCard = {
  title: t('The overload relay', 'Nadproudové relé'),
  html: t(
    '<p>A thermal <b>overload relay</b> (Schneider LRD12) warms three bimetal strips with the motor’s own current. Set its dial to the motor’s <b>nameplate current</b>. At 1.05 times that it holds for ever, at 1.2 times it trips within two hours, and much sooner when more flows.</p><p>It <b>cannot switch the motor off by itself</b>. It only moves two small contacts:</p><ul><li><b>95-96</b> (NC) opens. Wired in front of the coil, it drops the contactor.</li><li><b>97-98</b> (NO) closes: for a red light or a PLC.</li></ul><p>It does not break short circuits either: the breaker in front does that. After a trip, first find out why, then press RESET.</p>',
    '<p>Tepelné <b>nadproudové relé</b> (Schneider LRD12) zahřívá tři dvojkovy proudem samotného motoru. Jeho číselník nastav na <b>proud ze štítku</b> motoru. 1.05× tolik vydrží navždy, při 1.2× vypne do dvou hodin a při větším proudu mnohem dřív.</p><p>Motor ale <b>samo vypnout neumí</b>. Jen přehodí dva malé kontakty:</p><ul><li><b>95-96</b> (rozpínací) rozepne. Zapojený před cívkou shodí stykač.</li><li><b>97-98</b> (spínací) sepne: pro červenou signálku nebo PLC.</li></ul><p>Zkrat taky nevypne: od toho je jistič před ním. Když vypadne, nejdřív zjisti proč, pak teprve stiskni RESET.</p>',
  ),
  wiki: 'Motor_controller',
};
export const K_TWO_PLACES: KnowledgeCard = {
  title: t('Series to stop, parallel to start', 'Zastavit v sérii, spustit paralelně'),
  html: t(
    '<p>Any number of control stations, one rule:</p><ul><li>every <b>STOP</b> is NC and they all sit <b>in series</b>: any one of them breaks the circuit</li><li>every <b>START</b> is NO and they all sit <b>in parallel</b> with the contactor’s 13-14: any one of them closes it</li></ul><p>Whatever must be able to stop the motor (a STOP, the overload relay, a guard) goes in series <b>before</b> the hold. If it sat only in the START branch, 13-14 would carry the current past it.</p>',
    '<p>Ovládacích míst může být kolik chceš, pravidlo je jedno:</p><ul><li>každý <b>STOP</b> je rozpínací a všechny jsou <b>v sérii</b>: kterýkoli obvod přeruší</li><li>každý <b>START</b> je spínací a všechny jsou <b>paralelně</b> s kontaktem 13-14 stykače: kterýkoli ho uzavře</li></ul><p>Všechno, co má umět motor zastavit (STOP, nadproudové relé, kryt), patří do série <b>před</b> samodržení. Kdyby to bylo jen ve větvi se START, proud by to přes 13-14 obešel.</p>',
  ),
  wiki: 'Series_and_parallel_circuits',
};
const K_ROTATION: KnowledgeCard = {
  title: t('Swap two phases', 'Prohoď dvě fáze'),
  html: t(
    '<p>The three phases peak one after another: L1, L2, L3. That makes a <b>magnetic field that turns</b>, and the rotor follows it. L1 L2 L3 on U V W: seen from the shaft end, it turns right.</p><p>Swap <b>any two</b> of them and the order runs backwards, and so does the motor. Swap all three round (L2 L3 L1) and nothing changes: the order is the same.</p><p>So one contactor passes the phases straight, the other swaps two. Swap them <b>once</b>: crossed above and crossed again below is straight.</p>',
    '<p>Tři fáze vrcholí jedna po druhé: L1, L2, L3. Tím vzniká <b>magnetické pole, které se točí</b>, a rotor jde za ním. L1 L2 L3 na U V W: při pohledu na hřídel se točí doprava.</p><p>Prohoď <b>kterékoli dvě</b> a pořadí běží pozpátku, a motor s ním. Když posuneš všechny tři dokola (L2 L3 L1), nezmění se nic: pořadí je stejné.</p><p>Jeden stykač tedy pouští fáze rovně, druhý dvě prohodí. Prohoď je jen <b>jednou</b>: zkřížit je nahoře a pak znovu dole je zase rovně.</p>',
  ),
  wiki: 'Induction_motor',
};
export const K_REVERSE_LOCK: KnowledgeCard = {
  title: t('Both in: a short circuit', 'Oba sepnuté: zkrat'),
  html: t(
    '<p>With both reversing contactors in, two phases meet on the motor’s terminals: <b>400 V short-circuited</b>. The breaker trips, and the contacts may be ruined.</p><p>So each coil goes through the other contactor’s <b>21-22</b>. On these contactors 21-22 is a <b>mirror contact</b>: it cannot close while a main contact is still shut, not even a welded one. In real cabinets a <b>mechanical interlock</b> between the two (LAD9V2) comes on top: a lever that lets only one of them move.</p><p>And a motor should be stopped before it is reversed.</p>',
    '<p>Když sepnou oba reverzační stykače, potkají se na svorkách motoru dvě fáze: <b>zkrat na 400 V</b>. Jistič vypadne a kontakty to můžou odnést.</p><p>Každá cívka proto vede přes <b>21-22</b> druhého stykače. U těchto stykačů je 21-22 <b>zrcadlový kontakt</b>: nemůže sepnout, dokud je některý hlavní kontakt sepnutý, ani když je svařený. Ve skutečných rozvaděčích se k tomu přidává <b>mechanické blokování</b> (LAD9V2): páčka, která pustí jen jeden z nich.</p><p>A motor se má před změnou směru nejdřív zastavit.</p>',
  ),
  wiki: 'Interlock', // i18n-ignore
};
const K_SIX: KnowledgeCard = {
  title: t('Star and delta', 'Hvězda a trojúhelník'),
  html: t(
    '<p>A bigger motor brings out <b>both ends</b> of its three windings: U1-U2, V1-V2, W1-W2.</p><ul><li><b>Star (Y)</b>: U2, V2, W2 joined. Each winding gets 230 V.</li><li><b>Delta (Δ)</b>: each winding between two phases, 400 V: U1 with W2, V1 with U2, W1 with V2.</li></ul><p>In star the motor draws only <b>a third</b> of the current, and pushes with a third of the torque. So: start in star, then change to delta. The nameplate must say <b>400/690 V</b>, meaning 400 V in delta.</p>',
    '<p>Větší motor má vyvedené <b>oba konce</b> svých tří vinutí: U1-U2, V1-V2, W1-W2.</p><ul><li><b>Hvězda (Y)</b>: U2, V2 a W2 spojené. Každé vinutí dostane 230 V.</li><li><b>Trojúhelník (Δ)</b>: každé vinutí mezi dvěma fázemi, 400 V: U1 s W2, V1 s U2, W1 s V2.</li></ul><p>Ve hvězdě bere motor jen <b>třetinu</b> proudu a táhne třetinovým momentem. Proto: rozběh ve hvězdě, pak přepnout do trojúhelníku. Na štítku musí být <b>400/690 V</b>, tedy 400 V v trojúhelníku.</p>',
  ),
  wiki: 'Y-Δ_transform',
};
const K_SD_SET: KnowledgeCard = {
  title: t('Three contactors, one overload relay', 'Tři stykače, jedno nadproudové relé'),
  html: t(
    '<ul><li><b>KM1</b>, line: always in while the motor runs</li><li><b>KM2</b>, delta: brings L1 to W2, L2 to U2, L3 to V2</li><li><b>KM3</b>, star: joins U2, V2 and W2</li></ul><p>KM2 and KM3 must <b>never be in together</b>: that is a dead short across all three phases.</p><p>The overload relay sits behind KM1, in the leads to U1 V1 W1. In delta only one winding’s current flows there: the nameplate current divided by <b>√3</b>, that is × 0.58. 11 A on the nameplate: set 6.4 A.</p>',
    '<ul><li><b>KM1</b>, síťový: sepnutý pořád, dokud motor běží</li><li><b>KM2</b>, trojúhelník: přivede L1 na W2, L2 na U2, L3 na V2</li><li><b>KM3</b>, hvězda: spojí U2, V2 a W2</li></ul><p>KM2 a KM3 nesmí být <b>nikdy sepnuté spolu</b>: to je zkrat všech tří fází.</p><p>Nadproudové relé sedí za KM1, v přívodech k U1 V1 W1. V trojúhelníku tudy teče proud jen jednoho vinutí: proud ze štítku dělený <b>√3</b>, tedy × 0.58. Na štítku 11 A: nastav 6.4 A.</p>',
  ),
  wiki: 'Motor_soft_starter',
};
const K_KT: KnowledgeCard = {
  title: t('The star-delta timer', 'Časové relé hvězda-trojúhelník'),
  html: t(
    '<p>Finder 80.82 is made for this one job. When its supply A1-A2 comes, contact <b>17-18</b> closes: star. After the set time (5 s here) it opens, and after a pause of some <b>50 ms</b> contact <b>17-28</b> closes: delta. In the pause the arc in the star contactor goes out.</p><p>Do not lean on the pause alone: 21-22 of KM2 and KM3 still lock each other out. How long to stay in star? Until the motor is nearly at full speed. Change too soon and the current jumps up as in a direct start.</p>',
    '<p>Finder 80.82 je vyrobený přesně na tohle. Když dostane napájení A1-A2, sepne kontakt <b>17-18</b>: hvězda. Po nastaveném čase (tady 5 s) rozepne a po pauze asi <b>50 ms</b> sepne <b>17-28</b>: trojúhelník. V té pauze zhasne oblouk ve stykači hvězdy.</p><p>Na samotnou pauzu nespoléhej: kontakty 21-22 stykačů KM2 a KM3 se dál blokují navzájem. Jak dlouho nechat hvězdu? Dokud se motor nedostane skoro na plné otáčky. Když přepneš moc brzy, proud vyskočí jako při přímém rozběhu.</p>',
  ),
  wiki: 'Relay', // i18n-ignore
};

/* ------------------------------------------------------------------ shared pieces */

/** The nameplate of the pump station's motor. */
export const NAME_A = 6.5;
export const fan = (o: Partial<LoadDef> = {}): LoadDef => ({ id: 'M1', name: 'M1', desc: t(`fan 3~ · 3 kW · ${NAME_A} A`, `ventilátor 3~ · 3 kW · ${NAME_A} A`), kind: 'motor3', pins: ['X2U.b', 'X2V.b', 'X2W.b'], amps: NAME_A, ...o });
export const TRIP: Step = input('jam', true);
const FREE: Step = input('jam', false);
const ofType = (st: CabinetState, type: Device['type']): Device[] => st.devs.filter((d) => d.type === type);
const out = (st: CabinetState, steps: Step[], id = 'M1'): string => tryOut(st, steps).st.out[id];
const FEED_CONTROL: PreWire = ['Q1.2', 'F1.1', 'black', 2.5];

/* ------------------------------------------------------------------ MTR-0-1 */

const direct: CabinetChallengeDef = {
  id: 'mtr-dol',
  title: t('Direct start', 'Přímý rozběh'),
  brief: t(`Fan M1 on X2 is a three-phase motor: 3 kW, ${NAME_A} A. Run it from contactor KM1 behind the 3-pole breaker Q1 (C16). The control circuit starts at L1 after Q1: F1 (B6), a red STOP, a green START, KM1’s coil, N. KM1’s 13-14 holds it in, STOP drops it, and after a power cut the fan stays off.`, `Ventilátor M1 na X2 je třífázový motor: 3 kW, ${NAME_A} A. Spouštěj ho stykačem KM1 za 3pólovým jističem Q1 (C16). Ovládání začíná na L1 za Q1: F1 (B6), červené STOP, zelené START, cívka KM1, N. Kontakt 13-14 KM1 ho podrží, STOP ho shodí a po výpadku proudu zůstane ventilátor stát.`),
  success: t('Three phases in black, one control circuit in red. Most motors in the world start exactly like this.', 'Tři fáze černě, jeden ovládací obvod červeně. Přesně takhle se rozbíhá většina motorů na světě.'),
  intro: {
    kicker: t('Automation · Motor Control', 'Automatizace · Řízení motorů'),
    headline: t('Making things turn', 'Ať se to točí'),
    body: t('A motor is the muscle of nearly every machine. It wants three phases, it starts with a gulp, it burns if nobody watches it, and it turns whichever way you wire it. Here you learn to start one, guard it, stop it from anywhere and let a PLC keep an eye on it.', 'Motor je sval skoro každého stroje. Chce tři fáze, při rozběhu se pořádně napije, shoří, když ho nikdo nehlídá, a točí se tam, kam ho zapojíš. Tady se naučíš motor rozběhnout, chránit, zastavit odkudkoli a nechat na něj dohlížet PLC.'),
    tools: [t('Contactor KM1: three main contacts, a coil, 13-14 and 21-22', 'Stykač KM1: tři hlavní kontakty, cívka, 13-14 a 21-22'), t('An overload relay with a dial', 'Nadproudové relé s číselníkem'), t('Buttons outside the cabinet, at the machine', 'Tlačítka mimo rozvaděč, přímo u stroje')],
    knowledge: [t('Power circuit and control circuit', 'Silový a ovládací obvod'), t('What a breaker sees and what an overload relay sees', 'Co vidí jistič a co nadproudové relé'), t('Series to stop, parallel to start', 'Zastavit v sérii, spustit paralelně')],
  },
  knowledge: [K_DOL, K_HOLD, K_THREE, K_BREAKER],
  setup: setup3({ loads: [fan()] }),
  bin: ['mcb3', 'mcb1', 'km', 'start', 'stop', 'lamp', ...BASIC_BIN],
  sch: motorSheet(t('direct start · MTR-0-1', 'přímý rozběh · MTR-0-1'), {
    slots: { 'km:main': [{ x: 50, y: 240 }], mcb1: [{ x: 260, y: 150 }], stop: [{ x: 260, y: 230 }], sw: [{ x: 260, y: 315 }], 'km:aux': [{ x: 320, y: 315 }], 'km:coil': [{ x: 260, y: 430 }], 'km:aux2': [{ x: 430, y: 315 }], lamp: [{ x: 370, y: 430 }] },
  }),
  goals: [
    { label: t('Press START and let go: M1 runs on all three phases and keeps running.', 'Stiskni START a pusť: M1 běží na všechny tři fáze a běží dál.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, tap('start'))) && !runsAfter(st, []) },
    { label: t('STOP stops it, and it stays stopped.', 'STOP ho zastaví a zůstane stát.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), press('stop', true)]) && !runsAfter(st, [...tap('start'), ...tap('stop')]) },
    { label: t('After a power cut M1 stays off until START.', 'Po výpadku proudu M1 stojí, dokud nestiskneš START.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), ...powerCut]) },
    { label: t('The motor through Q1 (C16), the control through F1 (B6).', 'Motor přes Q1 (C16), ovládání přes F1 (B6).'), met: (st) => has(st, 'mcb3') && has(st, 'mcb1') && runsAfter(st, tap('start')) && !runsAfter(st, [breakers('mcb1', false), ...tap('start')]) && !runsAfter(st, [breakers('mcb3', false), ...tap('start')]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb3', 0, 40).id;
    const f = b.put('mcb1', 0, 100).id;
    const km = b.put('km', 1, 30).id;
    const stop = b.put('stop', 2, 10).id;
    const start = b.put('start', 2, 34).id;
    for (const w of [...three(FEED3, tops(q), 4), ...three(bots(q), tops(km), 2.5), ...three(bots(km), UVW, 2.5)]) b.wire(...w);
    b.wire(`${q}.2`, `${f}.1`, 'black', 2.5);
    b.wire(`${f}.2`, `${stop}.11`, 'red', 1);
    b.wire(`${stop}.12`, `${start}.13`, 'red', 1);
    b.wire(`${start}.13`, `${km}.13`, 'red', 1);
    b.wire(`${km}.14`, `${start}.14`, 'red', 1);
    b.wire(`${start}.14`, `${km}.A1`, 'red', 1);
    b.wire(`${km}.A2`, 'X1N.b', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ MTR-0-2 */

const overloadRelay: CabinetChallengeDef = {
  id: 'mtr-overload',
  title: t('The overload relay', 'Nadproudové relé'),
  brief: t(`The fan starts and stops already. Jam its shaft and it draws 7.8 A: Q1, a C16, never notices, and the winding burns. Put the overload relay FT1 between KM1 and X2, set its dial to the nameplate current, ${NAME_A} A (tap FT1, then − and +), and bring the control circuit from F1 to STOP through its 95-96. Its 97-98 lights a red H1.`, `Ventilátor se už rozbíhá a zastavuje. Zablokuj mu hřídel a vezme si 7.8 A: Q1, jistič C16, si toho nikdy nevšimne a vinutí shoří. Dej mezi KM1 a X2 nadproudové relé FT1, nastav jeho číselník na proud ze štítku, ${NAME_A} A (klepni na FT1, pak − a +), a ovládání z F1 ke STOP veď přes jeho 95-96. Kontakt 97-98 rozsvítí červenou H1.`) + PREWIRED,
  success: t('The relay feels the heat, 95-96 drops the contactor, and a red light says why the fan is standing. RESET alone does not start it again.', 'Relé cítí teplo, 95-96 shodí stykač a červená signálka řekne, proč ventilátor stojí. Samotný RESET ho znovu nerozjede.'),
  knowledge: [K_OLR, K_OVERLOAD, K_DOL],
  setup: setup3({
    loads: [fan({ jam: 'jam' })],
    pre: pre(
      [['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 20], ['S1', 'stop', 2, 10], ['S2', 'start', 2, 34]],
      [...three(FEED3, tops('Q1'), 4), ...three(bots('Q1'), tops('KM1'), 2.5), FEED_CONTROL, ['S1.12', 'S2.13', 'red', 1], ['S2.13', 'KM1.13', 'red', 1], ['KM1.14', 'S2.14', 'red', 1], ['S2.14', 'KM1.A1', 'red', 1], ['KM1.A2', 'X1N.b', 'lblue', 1]],
    ),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'start', 'stop', 'lampRed', ...BASIC_BIN],
  sch: motorSheet(t('overload relay · MTR-0-2', 'nadproudové relé · MTR-0-2'), {
    slots: { 'km:main': [{ x: 50, y: 205 }], 'olr:main': [{ x: 50, y: 290 }], mcb1: [{ x: 260, y: 110 }], 'olr:nc': [{ x: 260, y: 185 }], 'olr:no': [{ x: 400, y: 185 }], stop: [{ x: 260, y: 260 }], sw: [{ x: 260, y: 335 }], 'km:aux': [{ x: 320, y: 335 }], 'km:coil': [{ x: 260, y: 435 }], 'km:aux2': [{ x: 470, y: 335 }], lamp: [{ x: 400, y: 435 }] },
  }),
  goals: [
    { label: t(`M1 runs through FT1, set to ${NAME_A} A, and nothing trips.`, `M1 běží přes FT1 nastavené na ${NAME_A} A a nic nevypadne.`), met: (st) => ofType(st, 'olr').some((d) => Math.abs((d.set ?? 0) - NAME_A) < 0.05) && ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, tap('start'))) },
    { label: t('The shaft jams: FT1 trips and KM1 drops before the winding burns.', 'Hřídel se zablokuje: FT1 vypne a KM1 odpadne dřív, než vinutí shoří.'), met: (st) => runsAfter(st, tap('start')) && ((s) => s.out.M1 === 'off' && !coilOn(s, 'km') && !cooked(s) && s.devs.some((d) => d.type === 'olr' && d.st.tripped))(tryOut(st, [...tap('start'), TRIP]).st) },
    { label: t('The red H1 lights after a trip, and only then.', 'Červená H1 svítí po vypnutí nadproudem, a jen tehdy.'), met: (st) => lit(tryOut(st, [...tap('start'), TRIP]).st, 'lampRed') && !lit(tryOut(st, tap('start')).st, 'lampRed') && !lit(tryOut(st, []).st, 'lampRed') },
    { label: t('Freed and RESET, M1 waits for START.', 'Po uvolnění a RESETu M1 čeká na START.'), met: (st) => { const reset = [...tap('start'), TRIP, FREE, resetOverload]; return runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), TRIP]) && !runsAfter(st, reset) && runsAfter(st, [...reset, ...tap('start')]); } },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const ft = b.put('olr', 1, 80);
    ft.set = NAME_A;
    const h = b.put('lampRed', 2, 62).id;
    for (const w of [...three(bots('KM1'), tops(ft.id), 2.5), ...three(bots(ft.id), UVW, 2.5)]) b.wire(...w);
    b.wire('F1.2', `${ft.id}.95`, 'red', 1);
    b.wire(`${ft.id}.96`, 'S1.11', 'red', 1);
    b.wire(`${ft.id}.95`, `${ft.id}.97`, 'red', 1);
    b.wire(`${ft.id}.98`, `${h}.X1`, 'red', 1);
    b.wire(`${h}.X2`, 'KM1.A2', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ MTR-0-3 */

/** The whole power circuit with its overload relay, ready. */
export const POWER: PreWire[] = [...three(FEED3, tops('Q1'), 4), ...three(bots('Q1'), tops('KM1'), 2.5), ...three(bots('KM1'), tops('FT1'), 2.5), ...three(bots('FT1'), UVW, 2.5), FEED_CONTROL, ['KM1.A2', 'X1N.b', 'lblue', 1]];

/** A control station at the machine: X3, seven numbered cores. */
export const station = (rail: number, x: number) => outStrip('X3', rail, { type: '7G1.5', gland: 'M20', dia: '6–13' }, ['1', '2', '3', '4'].map((label) => ({ id: `X3${label}`, label, type: 'term' as const, core: { color: 'black' as const, cs: 1.5 } })), x);

const twoPlaces: CabinetChallengeDef = {
  id: 'mtr-two-places',
  title: t('From two places', 'Ze dvou míst'),
  brief: t('The fan stands far from the cabinet and should obey from both ends. In the cabinet: a STOP and a START of your own. At the fan, on X3: S3 STOP (terminals 1-2) and S4 START (terminals 3-4). Either START runs it, either STOP stops it. From F1 the circuit goes first through 95-96 of FT1. Hold the buttons outside to press them.', 'Ventilátor stojí daleko od rozvaděče a má poslouchat na obou koncích. V rozvaděči: tvoje vlastní STOP a START. U ventilátoru, na X3: S3 STOP (svorky 1-2) a S4 START (svorky 3-4). Spustí ho kterékoli START, zastaví kterékoli STOP. Z F1 vede obvod nejdřív přes 95-96 relé FT1. Tlačítka venku stiskneš podržením.') + PREWIRED,
  success: t('STOPs in series, STARTs in parallel. A third station would cost you one more of each, wired the same way.', 'STOP v sérii, START paralelně. Třetí ovládací místo by tě stálo jen další dvojici, zapojenou stejně.'),
  knowledge: [K_TWO_PLACES, K_HOLD, K_OLR],
  setup: setup3({
    strips: [setup3({ loads: [] }).strips[1], station(2, 100)],
    loads: [
      { id: 'S3', name: 'S3', desc: 'STOP', kind: 'contact', look: 'button', pins: ['X31.b'], input: 'stop2', contacts: [{ a: 'X31.b', b: 'X32.b', nc: true, n: ['11', '12'] }] }, // i18n-ignore (as printed)
      { id: 'S4', name: 'S4', desc: 'START', kind: 'contact', look: 'button', pins: ['X33.b'], input: 'start2', contacts: [{ a: 'X33.b', b: 'X34.b', n: ['13', '14'] }] }, // i18n-ignore (as printed)
      fan({ jam: 'jam' }),
    ],
    pre: pre([['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 20], ['FT1', 'olr', 1, 80, NAME_A]], POWER),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('two stations · MTR-0-3', 'dvě místa · MTR-0-3'), {
    fixed: { X31: { x: 445, y: 292, dir: -1 }, X32: { x: 490, y: 292, dir: -1 }, X33: { x: 375, y: 400, dir: -1 }, X34: { x: 420, y: 400, dir: -1 } },
    slots: { 'km:main': [{ x: 50, y: 205 }], 'olr:main': [{ x: 50, y: 290 }], mcb1: [{ x: 260, y: 100 }], 'olr:nc': [{ x: 260, y: 165 }], stop: [{ x: 260, y: 240 }], sw: [{ x: 260, y: 335 }], 'km:aux': [{ x: 325, y: 335 }], 'km:coil': [{ x: 260, y: 435 }], 'km:aux2': [{ x: 440, y: 180 }], 'olr:no': [{ x: 500, y: 180 }] },
    loads: {
      S3: { box: { x: 431, y: 314, w: 74, h: 44 }, lines: [[[445, 292], [445, 314]], [[490, 292], [490, 314]]] },
      S4: { box: { x: 361, y: 422, w: 74, h: 44 }, lines: [[[375, 400], [375, 422]], [[420, 400], [420, 422]]] },
    },
  }),
  goals: [
    { label: t('START in the cabinet runs M1, and it keeps running.', 'START v rozvaděči rozběhne M1 a ten běží dál.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, []) },
    { label: t('S4 START at the fan does the same.', 'S4 START u ventilátoru udělá totéž.'), met: (st) => runsAfter(st, far('start2')) && !runsAfter(st, []) },
    { label: t('Either STOP stops it, whichever START it was.', 'Zastaví ho kterékoli STOP, ať ho spustilo kterékoli START.'), met: (st) => [tap('start'), far('start2')].every((on) => runsAfter(st, on) && [tap('stop'), far('stop2')].every((off) => !runsAfter(st, [...on, ...off]))) },
    { label: t('While one STOP is held down, neither START works.', 'Dokud někdo drží jedno STOP, žádné START nefunguje.'), met: (st) => runsAfter(st, tap('start')) && [press('stop', true), input('stop2', true)].every((s) => !runsAfter(st, [s, ...tap('start')]) && !runsAfter(st, [s, ...far('start2')])) },
    { label: t('A trip of FT1 stops it too.', 'Zastaví ho i vypnutí FT1.'), met: (st) => runsAfter(st, tap('start')) && !runsAfter(st, [...tap('start'), TRIP]) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const s1 = b.put('stop', 2, 10).id;
    const s2 = b.put('start', 2, 34).id;
    b.wire('F1.2', 'FT1.95', 'red', 1);
    b.wire('FT1.96', `${s1}.11`, 'red', 1);
    b.wire(`${s1}.12`, 'X31.t', 'red', 1);
    b.wire('X32.t', `${s2}.13`, 'red', 1);
    b.wire(`${s2}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.13', 'X33.t', 'red', 1);
    b.wire('KM1.14', 'X34.t', 'red', 1);
    b.wire('KM1.14', `${s2}.14`, 'red', 1);
    b.wire(`${s2}.14`, 'KM1.A1', 'red', 1);
  },
};
/** Press a button outside and let it go. */
function far(id: string): Step[] {
  return [input(id, true), input(id, false)];
}

/* ------------------------------------------------------------------ MTR-1 Reversing */

export const HOIST_A = 6.5;
export const winch = (o: Partial<LoadDef> = {}): LoadDef => ({ id: 'M1', name: 'M1', desc: t('winch 3~ · 3 kW', 'naviják 3~ · 3 kW'), kind: 'motor3', pins: ['X2U.b', 'X2V.b', 'X2W.b'], amps: HOIST_A, dir: true, ...o });

const swapPhases: CabinetChallengeDef = {
  id: 'mtr-swap',
  title: t('The other way round', 'Na druhou stranu'),
  brief: t('Winch M1 turns right through KM1. It has to turn left too: contactor KM2 is on the rail and the control circuit is ready (S1 right, S2 left, each locking the other out). Wire KM2’s six main terminals: its feed from KM1’s 1, 3, 5, its outputs to FT1 together with KM1’s, with two phases swapped on the way.', 'Naviják M1 se přes KM1 točí doprava. Má se točit i doleva: stykač KM2 už je na liště a ovládání je hotové (S1 doprava, S2 doleva, navzájem se blokují). Zapoj šest hlavních svorek KM2: přívod vezmi z 1, 3, 5 na KM1, výstupy veď na FT1 spolu s KM1, a cestou prohoď dvě fáze.') + PREWIRED,
  success: t('Two wires changed places and three kilowatts turn the other way.', 'Dva vodiče si vyměnily místo a tři kilowatty se točí opačně.'),
  knowledge: [K_ROTATION, K_REVERSE_LOCK, K_DOL],
  setup: setup3({
    loads: [winch()],
    pre: pre(
      [['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 10], ['KM2', 'km', 1, 66], ['FT1', 'olr', 1, 122, HOIST_A], ['S1', 'sel', 2, 6], ['S2', 'sel', 2, 70]],
      [...POWER, ['F1.2', 'FT1.95', 'red', 1], ['FT1.96', 'S1.13', 'red', 1], ['S1.13', 'S2.13', 'red', 1], ['S1.14', 'KM2.21', 'red', 1], ['KM2.22', 'KM1.A1', 'red', 1], ['S2.14', 'KM1.21', 'red', 1], ['KM1.22', 'KM2.A1', 'red', 1], ['KM2.A2', 'KM1.A2', 'lblue', 1]],
    ),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'sel', ...BASIC_BIN],
  sch: motorSheet(t('reversing, power · MTR-1-1', 'reverzace, silová část · MTR-1-1'), {
    slots: {
      'km:main': [{ x: 50, y: 205 }, { x: 190, y: 205 }], 'olr:main': [{ x: 50, y: 300 }], mcb1: [{ x: 370, y: 95 }], 'olr:nc': [{ x: 370, y: 160 }], sw: [{ x: 370, y: 240 }, { x: 480, y: 240 }],
      'km:aux2': [{ x: 480, y: 325 }, { x: 370, y: 325 }], 'km:coil': [{ x: 370, y: 430 }, { x: 480, y: 430 }], 'km:aux': [{ x: 300, y: 300 }, { x: 300, y: 360 }], 'olr:no': [{ x: 240, y: 330 }],
    },
    fixed: { X1N: { x: 370, y: 505, dir: -1 } },
  }),
  goals: [
    { label: t('S1: M1 turns right.', 'S1: M1 se točí doprava.'), met: (st) => out(st, [selector('S1', true)]) === 'on' && st.wires.length > (st.setup.pre?.wires.length ?? 0) },
    { label: t('S2: M1 turns left, on all three phases.', 'S2: M1 se točí doleva, na všechny tři fáze.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'rev')(tryOut(st, [selector('S2', true)])) },
    { label: t('From right to left and back: nothing trips.', 'Zprava doleva a zpátky: nic nevypadne.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [selector('S2', true), selector('S2', false), selector('S1', true)])) && ((r) => !r.bad && r.st.out.M1 === 'rev')(tryOut(st, [selector('S1', true), selector('S1', false), selector('S2', true)])) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    for (const w of [...three(tops('KM1'), tops('KM2'), 2.5), ...three(bots('KM2'), ['FT1.5', 'FT1.3', 'FT1.1'], 2.5)]) b.wire(...w);
  },
};

/** Which push-button starts it which way: [right, left], by id. */
function ways(st: CabinetState): [string, string] | null {
  const ids = ofType(st, 'start').map((d) => d.id);
  const by = (o: string): string | undefined => ids.find((id) => out(st, [pressId(id, true)]) === o);
  const [r, l] = [by('on'), by('rev')];
  return r && l ? [r, l] : null;
}
const click = (id: string): Step[] => [pressId(id, true), pressId(id, false)];
export const goWays = (st: CabinetState, f: (one: string, other: string, dir: string) => boolean): boolean => {
  const w = ways(st);
  return Boolean(w) && f(w![0], w![1], 'on') && f(w![1], w![0], 'rev');
};

const neverBoth: CabinetChallengeDef = {
  id: 'mtr-never-both',
  title: t('Never both at once', 'Nikdy oba naráz'),
  brief: t('Now the control circuit is yours. One STOP and two STARTs: S2 runs the winch right (KM1), S3 left (KM2). Each contactor holds itself in through its 13-14, and each coil goes through the other contactor’s 21-22: both in at once is a short circuit. To change direction, STOP comes first. The circuit starts at 96 of FT1.', 'Teď je ovládání na tobě. Jedno STOP a dvě START: S2 točí naviják doprava (KM1), S3 doleva (KM2). Každý stykač se drží svým 13-14 a každá cívka vede přes 21-22 toho druhého: oba sepnuté naráz jsou zkrat. Před změnou směru musí přijít STOP. Obvod začíná na 96 relé FT1.') + PREWIRED,
  success: t('Whichever comes first locks the other out, even if somebody leans on both buttons.', 'Kdo přijde první, druhého zablokuje, i kdyby se někdo opřel o obě tlačítka.'),
  knowledge: [K_REVERSE_LOCK, K_LOCK, K_HOLD, K_ROTATION],
  setup: setup3({
    loads: [winch({ jam: 'jam' })],
    pre: pre(
      [['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 10], ['KM2', 'km', 1, 66], ['FT1', 'olr', 1, 122, HOIST_A]],
      [...POWER, ...three(tops('KM1'), tops('KM2'), 2.5), ...three(bots('KM2'), ['FT1.5', 'FT1.3', 'FT1.1'], 2.5), ['F1.2', 'FT1.95', 'red', 1], ['KM2.A2', 'KM1.A2', 'lblue', 1]],
    ),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'start', 'stop', ...BASIC_BIN],
  sch: motorSheet(t('reversing, control · MTR-1-2', 'reverzace, ovládání · MTR-1-2'), {
    slots: {
      'km:main': [{ x: 50, y: 205 }, { x: 180, y: 205 }], 'olr:main': [{ x: 50, y: 300 }], mcb1: [{ x: 340, y: 85 }], 'olr:nc': [{ x: 340, y: 140 }], stop: [{ x: 340, y: 195 }], sw: [{ x: 340, y: 270 }, { x: 475, y: 270 }],
      'km:aux': [{ x: 385, y: 270 }, { x: 517, y: 270 }], 'km:aux2': [{ x: 475, y: 350 }, { x: 340, y: 350 }], 'km:coil': [{ x: 340, y: 440 }, { x: 475, y: 440 }], 'olr:no': [{ x: 240, y: 330 }],
    },
    fixed: { X1N: { x: 340, y: 505, dir: -1 } },
  }),
  goals: [
    { label: t('One START turns M1 right, the other left, and both keep running.', 'Jedno START točí M1 doprava, druhé doleva a obojí běží dál.'), met: (st) => goWays(st, (a, _b, dir) => out(st, click(a)) === dir) },
    { label: t('STOP stops it both ways.', 'STOP ho zastaví v obou směrech.'), met: (st) => goWays(st, (a) => runsAfter(st, click(a)) && !runsAfter(st, [...click(a), ...tap('stop')])) },
    { label: t('While it turns one way, the other START does nothing.', 'Dokud se točí jedním směrem, druhé START nic neudělá.'), met: (st) => goWays(st, (a, b, dir) => ((r) => !r.bad && r.st.out.M1 === dir)(tryOut(st, [...click(a), ...click(b)]))) },
    { label: t('Both STARTs held down: one contactor, never two, and no short.', 'Obě START držená: jeden stykač, nikdy dva, a žádný zkrat.'), met: (st) => goWays(st, (a, b) => [[a, b], [b, a]].every((o) => ((r) => !r.bad && ofType(r.st, 'km').filter((d) => d.st.coil).length === 1)(tryOut(st, o.map((id) => pressId(id, true)))))) && ((r) => !r.bad && ofType(r.st, 'km').filter((d) => d.st.coil).length === 1)(tryOut(st, [press('start', true)])) },
    { label: t('A trip of FT1 stops it.', 'Vypnutí FT1 ho zastaví.'), met: (st) => goWays(st, (a) => runsAfter(st, click(a)) && !runsAfter(st, [...click(a), TRIP])) },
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
    b.wire('KM2.22', 'KM1.A1', 'red', 1);
    b.wire(`${s3}.14`, 'KM1.21', 'red', 1);
    b.wire('KM1.22', 'KM2.A1', 'red', 1);
  },
};

/* ------------------------------------------------------------------ MTR-2 Star-Delta */

const MILL_A = 11;
/** The setting of the overload relay in the leads to U1 V1 W1. */
const MILL_SET = 6.4;
const mill = (o: Partial<LoadDef> = {}): LoadDef => ({ id: 'M1', name: 'M1', desc: t(`mill 5.5 kW · 400/690 V · ${MILL_A} A`, `drtič 5.5 kW · 400/690 V · ${MILL_A} A`), kind: 'motor6', pins: ['X2U1.b', 'X2V1.b', 'X2W1.b', 'X2U2.b', 'X2V2.b', 'X2W2.b'], amps: MILL_A, inrush: 7.5, jam: 'jam', ...o });
const SIX = outStrip('X2', 2, { type: '7G2.5', gland: 'M25', dia: '9–17' }, [
  ...['U1', 'V1', 'W1', 'U2', 'V2', 'W2'].map((label) => ({ id: `X2${label}`, label, type: 'term' as const, power: true, core: { color: 'black' as const, cs: 2.5 } })),
  { id: 'X2PE', label: 'PE', type: 'termPE', core: { color: 'gy', cs: 2.5 } },
]);
const NEAR: [string, string, string] = ['X2U1.t', 'X2V1.t', 'X2W1.t'];
const FAR: [string, string, string] = ['X2U2.t', 'X2V2.t', 'X2W2.t'];
/** KM1 and FT1 to U1 V1 W1, and the feed of the control circuit. */
const LINE: PreWire[] = [...three(FEED3, tops('Q1'), 4), ...three(bots('Q1'), tops('KM1'), 2.5), ...three(bots('KM1'), tops('FT1'), 2.5), ...three(bots('FT1'), NEAR, 2.5), FEED_CONTROL, ['F1.2', 'FT1.95', 'red', 1], ['KM1.A2', 'X1N.b', 'lblue', 1], ['KM2.A2', 'KM1.A2', 'lblue', 1], ['KM3.A2', 'KM2.A2', 'lblue', 1]];
/** Delta through KM2 (L1 to W2, L2 to U2, L3 to V2), star through KM3. */
const DELTA_STAR: PreWire[] = [
  ...three(tops('KM1'), tops('KM2'), 2.5), ...three(bots('KM2'), ['KM3.6', 'KM3.2', 'KM3.4'], 2.5), ...three(bots('KM3'), FAR, 2.5),
  ['KM3.1', 'KM3.3', 'black', 2.5], ['KM3.3', 'KM3.5', 'black', 2.5],
];
const millSheet = (title: string, slots: Parameters<typeof motorSheet>[1]['slots'], loads = {}) => motorSheet(title, {
  slots: { mcb3: [{ x: 50, y: 105 }], 'km:main': [{ x: 50, y: 185 }, { x: 192, y: 185 }, { x: 192, y: 275 }], 'olr:main': [{ x: 50, y: 275 }], ...slots },
  fixed: {
    X1PE: { x: 175, y: 45, dir: 1 }, X1N: { x: 340, y: 515, dir: -1 },
    X2U1: { x: 50, y: 365, dir: -1 }, X2V1: { x: 90, y: 365, dir: -1 }, X2W1: { x: 130, y: 365, dir: -1 }, X2U2: { x: 192, y: 365, dir: -1 }, X2V2: { x: 232, y: 365, dir: -1 }, X2W2: { x: 272, y: 365, dir: -1 }, X2PE: { x: 25, y: 365, dir: -1 },
  },
  loads: { M1: { box: { x: 10, y: 392, w: 278, h: 45 }, lines: [25, 50, 90, 130, 192, 232, 272].map((x) => [[x, 365], [x, 392]]) }, ...loads },
});
/** A sheet without the plain motor's X2U X2V X2W. */
const only = (s: ReturnType<typeof motorSheet>): ReturnType<typeof motorSheet> => {
  const { X2U: _u, X2V: _v, X2W: _w, ...fixed } = s.fixed;
  return { ...s, fixed, noRefs: true };
};
const both = (s: CabinetState): boolean => ['KM2', 'KM3'].every((n) => s.devs.some((d) => d.name === n && d.st.coil));

const sixLeads: CabinetChallengeDef = {
  id: 'mtr-star-delta',
  title: t('Six leads', 'Šest vývodů'),
  brief: t(`Mill M1 is too big for a direct start: in delta it would gulp 82 A and trip Q1. All six ends of its windings come to X2. S1 switches the line (KM1), S2 changes over: 0 is star (KM3), I is delta (KM2). That control circuit is ready. Wire the power: KM2 takes L1 L2 L3 from the top of KM1 and brings L1 to W2, L2 to U2, L3 to V2; KM3 joins U2, V2 and W2. Then set FT1 to ${MILL_A} A ÷ √3 = ${MILL_SET} A.`, `Drtič M1 je na přímý rozběh moc velký: v trojúhelníku by si lokl 82 A a vyhodil Q1. Na X2 vede všech šest konců jeho vinutí. S1 spíná síť (KM1), S2 přepíná: 0 je hvězda (KM3), I trojúhelník (KM2). Tohle ovládání je hotové. Zapoj silovou část: KM2 bere L1 L2 L3 z horních svorek KM1 a přivede L1 na W2, L2 na U2, L3 na V2; KM3 spojí U2, V2 a W2. Pak nastav FT1 na ${MILL_A} A ÷ √3 = ${MILL_SET} A.`) + PREWIRED,
  success: t('Star with a third of the current, then delta with all of the power. Try S2 on I before S1 and see what the start does to Q1.', 'Hvězda s třetinovým proudem, pak trojúhelník s plným výkonem. Zkus dát S2 na I ještě před S1 a sleduj, co takový rozběh udělá s Q1.'),
  knowledge: [K_SIX, K_SD_SET, K_OLR],
  setup: setup3({
    strips: [SIX],
    loads: [mill()],
    pre: pre(
      [['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['K1', 'relay', 0, 130], ['KM1', 'km', 1, 2], ['FT1', 'olr', 1, 52], ['KM2', 'km', 1, 104], ['KM3', 'km', 1, 156], ['S1', 'sel', 2, 6], ['S2', 'sel', 2, 70]],
      [...LINE, ['FT1.96', 'S1.13', 'red', 1], ['S1.14', 'KM1.A1', 'red', 1], ['KM1.A1', 'S2.13', 'red', 1], ['S2.14', 'K1.A1', 'red', 1], ['S2.13', 'K1.11', 'red', 1], ['K1.12', 'KM2.21', 'red', 1], ['KM2.22', 'KM3.A1', 'red', 1], ['K1.14', 'KM3.21', 'red', 1], ['KM3.22', 'KM2.A1', 'red', 1], ['K1.A2', 'KM3.A2', 'lblue', 1]],
    ),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'relay', 'sel', ...BASIC_BIN],
  sch: only(millSheet(t('star and delta, power · MTR-2-1', 'hvězda a trojúhelník · MTR-2-1'), {
    mcb1: [{ x: 340, y: 90 }], 'olr:nc': [{ x: 340, y: 150 }], sw: [{ x: 340, y: 215 }, { x: 400, y: 330 }], 'relay:con': [{ x: 470, y: 260 }], 'km:aux2': [{ x: 40, y: 480 }, { x: 454, y: 345 }, { x: 500, y: 345 }],
    'km:coil': [{ x: 340, y: 440 }, { x: 510, y: 440 }, { x: 454, y: 440 }], 'relay:coil': [{ x: 400, y: 440 }], 'km:aux': [{ x: 145, y: 480 }, { x: 195, y: 480 }, { x: 245, y: 480 }], 'olr:no': [{ x: 92, y: 480 }],
  })),
  goals: [
    { label: t('S1 on, S2 at 0: M1 starts in star.', 'S1 zapnutý, S2 na 0: M1 se rozbíhá ve hvězdě.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'star')(tryOut(st, [selector('S1', true)])) },
    { label: t('Then S2 to I: delta, every winding between the right two phases, and nothing trips.', 'Pak S2 na I: trojúhelník, každé vinutí mezi správnými dvěma fázemi, a nic nevypadne.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [selector('S1', true), selector('S2', true)])) },
    { label: t(`FT1 carries the current of one winding and is set to ${MILL_SET} A: a jammed mill trips it.`, `FT1 vede proud jednoho vinutí a je nastavené na ${MILL_SET} A: zablokovaný drtič ho vypne.`), met: (st) => ofType(st, 'olr').some((d) => Math.abs((d.set ?? 0) - MILL_SET) < 0.05) && ((s) => s.out.M1 === 'off' && !cooked(s))(tryOut(st, [selector('S1', true), selector('S2', true), TRIP]).st) && runsAfter(st, [selector('S1', true), selector('S2', true)]) },
    { label: t('S1 off: all dead, both ends of every winding.', 'S1 vypnutý: všechno bez napětí, oba konce každého vinutí.'), met: (st) => runsAfter(st, [selector('S1', true)]) && ((r) => !r.bad && r.st.out.M1 === 'off')(tryOut(st, [selector('S1', true), selector('S2', true), selector('S1', false)])) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    for (const w of DELTA_STAR) b.wire(...w);
    ofType(st, 'olr')[0].set = MILL_SET;
  },
};

const autoStarDelta: CabinetChallengeDef = {
  id: 'mtr-star-delta-timer',
  title: t('Star, five seconds, delta', 'Hvězda, pět vteřin, trojúhelník'),
  brief: t('Nobody should have to count. The power circuit is ready; build the control. From 96 of FT1: STOP, START, KM1 with its hold. With KM1 the timer KT1 starts: 17-18 pulls in KM3 (star), and after 5 s 17-28 pulls in KM2 (delta). Lead each of those two coils through the other’s 21-22.', 'Odpočítávat to by neměl nikdo. Silová část je hotová, postav ovládání. Z 96 relé FT1: STOP, START, KM1 se samodržením. S KM1 se rozběhne časové relé KT1: 17-18 přitáhne KM3 (hvězda) a po 5 s přitáhne 17-28 stykač KM2 (trojúhelník). Každou z těchto dvou cívek veď přes 21-22 té druhé.') + PREWIRED + N_FOUR,
  success: t('One press, and the mill walks through star into delta by itself.', 'Jeden stisk a drtič projde hvězdou do trojúhelníku úplně sám.'),
  knowledge: [K_KT, K_SD_SET, K_SIX, K_LOCK],
  setup: setup3({
    strips: [SIX],
    loads: [mill()],
    pre: pre([['Q1', 'mcb3', 0, 40], ['F1', 'mcb1', 0, 100], ['KM1', 'km', 1, 2], ['FT1', 'olr', 1, 52, MILL_SET], ['KM2', 'km', 1, 104], ['KM3', 'km', 1, 156]], [...LINE, ...DELTA_STAR]),
  }),
  bin: ['mcb3', 'mcb1', 'km', 'olr', 'tmr', 'start', 'stop', ...BASIC_BIN],
  sch: only(millSheet(t('star-delta, automatic · MTR-2-2', 'hvězda-trojúhelník sám · MTR-2-2'), {
    mcb1: [{ x: 340, y: 75 }], 'olr:nc': [{ x: 340, y: 125 }], stop: [{ x: 340, y: 180 }], sw: [{ x: 340, y: 250 }], 'km:aux': [{ x: 385, y: 250 }, { x: 145, y: 480 }, { x: 195, y: 480 }], 'tmr:con': [{ x: 482, y: 270 }], 'km:aux2': [{ x: 40, y: 480 }, { x: 454, y: 350 }, { x: 510, y: 350 }],
    'km:coil': [{ x: 340, y: 440 }, { x: 510, y: 440 }, { x: 454, y: 440 }], 'tmr:coil': [{ x: 398, y: 440 }], 'olr:no': [{ x: 92, y: 480 }],
  })),
  goals: [
    { label: t('START: M1 starts in star and holds.', 'START: M1 se rozbíhá ve hvězdě a drží.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'star')(tryOut(st, tap('start'))) && !runsAfter(st, []) },
    { label: t('After the time it changes to delta, and nothing trips.', 'Po uplynutí času přejde do trojúhelníku a nic nevypadne.'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [...tap('start'), elapse])) },
    { label: t('KM2 and KM3 lock each other out through 21-22.', 'KM2 a KM3 se navzájem blokují přes 21-22.'), met: (st) => runsAfter(st, tap('start')) && lockedOut(st) && !both(tryOut(st, tap('start')).st) && !both(tryOut(st, [...tap('start'), elapse]).st) },
    { label: t('STOP stops it, in star and in delta; the next start begins in star again.', 'STOP ho zastaví ve hvězdě i v trojúhelníku; další rozběh začne zase hvězdou.'), met: (st) => runsAfter(st, tap('start')) && [[], [elapse]].every((x) => !runsAfter(st, [...tap('start'), ...x, ...tap('stop')]) && out(st, [...tap('start'), ...x, ...tap('stop'), ...tap('start')]) === 'star') },
    { label: t('A trip of FT1 stops everything.', 'Vypnutí FT1 zastaví všechno.'), met: (st) => runsAfter(st, [...tap('start'), elapse]) && ((s) => s.out.M1 === 'off' && !coilOn(s, 'km'))(tryOut(st, [...tap('start'), elapse, TRIP]).st) },
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const kt = b.put('tmr', 0, 130).id;
    const s1 = b.put('stop', 2, 10).id;
    const s2 = b.put('start', 2, 40).id;
    b.wire('FT1.96', `${s1}.11`, 'red', 1);
    b.wire(`${s1}.12`, `${s2}.13`, 'red', 1);
    b.wire(`${s2}.13`, 'KM1.13', 'red', 1);
    b.wire('KM1.14', `${s2}.14`, 'red', 1);
    b.wire(`${s2}.14`, 'KM1.A1', 'red', 1);
    b.wire('KM1.A1', `${kt}.A1`, 'red', 1);
    b.wire(`${kt}.A1`, `${kt}.17`, 'red', 1);
    b.wire(`${kt}.18`, 'KM2.21', 'red', 1);
    b.wire('KM2.22', 'KM3.A1', 'red', 1);
    b.wire(`${kt}.28`, 'KM3.21', 'red', 1);
    b.wire('KM3.22', 'KM2.A1', 'red', 1);
    b.wire(`${kt}.A2`, 'X1N.b2', 'lblue', 1);
  },
};
/** Held in by hand (its armature pushed), either of the two keeps the other out. */
function lockedOut(st: CabinetState): boolean {
  const weld = (name: string): CabinetState => ({ ...st, setup: { ...st.setup, loads: st.setup.loads.map((l) => ({ ...l, weld: [{ key: 'stay', km: name }] })) } });
  // Star welded: no delta. (Welded delta: the next start gets no star.)
  const a = tryOut(weld('KM3'), [...tap('start'), input('stay', true), elapse]).st;
  const b = tryOut(weld('KM2'), [...tap('start'), elapse, input('stay', true), ...tap('stop'), ...tap('start')]).st;
  const coil = (s: CabinetState, n: string): boolean => s.devs.some((d) => d.name === n && d.st.coil);
  return !coil(a, 'KM2') && !coil(b, 'KM3') && !a.fuse && !b.fuse;
}

export const MTR_CHALLENGES: CabinetChallengeDef[] = [direct, overloadRelay, twoPlaces, swapPhases, neverBoth, sixLeads, autoStarDelta];
