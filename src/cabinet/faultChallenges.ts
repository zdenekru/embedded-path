/**
 * The multimeter (TRM-0-5) and Fault Finding (TRM-1): cabinets that used to work. Nothing is built
 * here: the player measures, finds the one thing that has failed inside and puts a new one in.
 * TRM-1-1 a wire, TRM-1-2 the neutral, TRM-1-3 the load itself, TRM-1-4 one phase, TRM-1-5 three call-outs.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { wasSeen } from './meter';
import { mendAll } from './mend';
import type { Call, CabinetSetup, CabinetState, LoadDef, Reading, StripDef } from './model';
import type { PartType } from './parts';
import { BASIC_BIN, FEED_1, FEED_3, feed1, type CabinetChallengeDef, type CabinetGoal } from './rlyChallenges';
import type { SchLayout } from './schematicDraw';
import { pre, type PrePart, type PreWire } from './shared';

/* ------------------------------------------------------------------ knowledge */

export const K_METER: KnowledgeCard = {
  title: t('What to set the meter to', 'Na co multimetr přepnout'),
  html: t(
    '<table><tr><td><b>V&nbsp;~</b></td><td>230 V and 400 V, everything from the feed</td></tr><tr><td><b>V&nbsp;⎓</b></td><td>24 V from the power supply; a minus means the probes are swapped</td></tr><tr><td><b>Ω</b></td><td>resistance, only with the power <b>off</b></td></tr><tr><td><b>🔊</b></td><td>beeps when two points are joined, only with the power <b>off</b></td></tr></table><p>The wrong range is worse than no meter: on <b>V&nbsp;⎓</b> a live 230 V phase reads <b>0</b>. Look at the dial before you believe the display.</p><p>A meter for a cabinet is marked <b>CAT III</b> with its voltage, and so are its leads.</p>',
    '<table><tr><td><b>V&nbsp;~</b></td><td>230 V a 400 V, všechno z přívodu</td></tr><tr><td><b>V&nbsp;⎓</b></td><td>24 V ze zdroje; minus znamená prohozené hroty</td></tr><tr><td><b>Ω</b></td><td>odpor, jen s <b>vypnutým</b> přívodem</td></tr><tr><td><b>🔊</b></td><td>pípne, když jsou dvě místa spojená, jen s <b>vypnutým</b> přívodem</td></tr></table><p>Špatný rozsah je horší než žádný přístroj: na <b>V&nbsp;⎓</b> ukáže živá fáze 230 V <b>nulu</b>. Než uvěříš displeji, podívej se na přepínač.</p><p>Přístroj do rozvaděče má označení <b>CAT III</b> a napětí, a jeho měřicí šňůry taky.</p>',
  ),
  wiki: 'Multimeter', // i18n-ignore (article name)
};
export const K_DEAD: KnowledgeCard = {
  title: t('Prove it dead', 'Ověř, že je bez napětí'),
  html: t(
    '<p>Before a hand goes in, in this order:</p><ol><li><b>Switch off</b> and lock the switch, so that nobody turns it back on.</li><li>Try the meter on something <b>live</b>: does it work?</li><li>Measure where you will work: <b>every phase</b> to N, to PE and to the other phases. Zero everywhere.</li><li>Try the meter on something live <b>once more</b>. A flat battery shows zero too.</li></ol><p>Electricians do this with a <b>two-pole voltage tester</b>: it has no dial to forget. A screwdriver with a glow lamp proves nothing.</p><p class="muted">In the game a shock costs nothing. In a real cabinet this is work for people with the qualification for it.</p>',
    '<p>Než tam sáhneš, v tomhle pořadí:</p><ol><li><b>Vypni</b> a zamkni vypínač, aby ho nikdo nezapnul.</li><li>Vyzkoušej měřák na něčem <b>živém</b>: funguje?</li><li>Změř místo, kde budeš pracovat: <b>každou fázi</b> proti N, proti PE i proti ostatním fázím. Všude nula.</li><li>Vyzkoušej měřák na živém <b>ještě jednou</b>. Nulu ukáže i vybitá baterie.</li></ol><p>Elektrikáři na to mají <b>dvoupólovou zkoušečku</b>: nemá přepínač, na který by se dalo zapomenout. Šroubovák s doutnavkou nic nedokáže.</p><p class="muted">Ve hře rána nic nestojí. Ve skutečném rozvaděči je tohle práce pro lidi s příslušnou kvalifikací.</p>',
  ),
  wiki: 'Lockout–tagout',
};
export const K_METHOD: KnowledgeCard = {
  title: t('Halve it', 'Půl na půl'),
  html: t(
    '<p>A circuit is a chain: feed, breaker, wire, terminal, load, and back along N. One link is broken. Do not look at them one after another:</p><ol><li>Leave the black probe on <b>N</b> at the feed.</li><li>Put the red one in the <b>middle</b> of the chain.</li><li>230 V? Everything before it is fine, go on. Nothing? The fault is before it.</li><li>Halve what is left.</li></ol><p>The fault lies between the <b>last point that has voltage</b> and the <b>first that has none</b>. Eight links take three measurements.</p><p>Only then a screwdriver. Swapping parts until it works costs parts, and hides the reason.</p>',
    '<p>Obvod je řetěz: přívod, jistič, vodič, svorka, spotřebič a zpátky po N. Jeden článek je přerušený. Neprohlížej je jeden po druhém:</p><ol><li>Černý hrot nech na <b>N</b> u přívodu.</li><li>Červený dej <b>doprostřed</b> řetězu.</li><li>230 V? Všechno před ním je v pořádku, jdi dál. Nic? Porucha je před ním.</li><li>Zbytek zase rozpůl.</li></ol><p>Porucha leží mezi <b>posledním místem, kde napětí je</b>, a <b>prvním, kde není</b>. Na osm článků stačí tři měření.</p><p>Teprve pak ber do ruky šroubovák. Měnit díly, dokud to nezačne fungovat, stojí díly a příčinu to schová.</p>',
  ),
  wiki: 'Troubleshooting', // i18n-ignore (article name)
};
export const K_NEUTRAL: KnowledgeCard = {
  title: t('A blue wire that bites', 'Modrý vodič, který kope'),
  html: t(
    '<p>Break the <b>neutral</b> and no current flows: the heater is cold. But the phase still reaches it, goes through its coil and waits at the other end. The blue wire <b>behind the break</b> now carries <b>230 V</b>.</p><table><tr><td>L to N at the heater</td><td><b>0 V</b></td></tr><tr><td>N at the heater to PE</td><td><b>230 V</b></td></tr></table><p>So never take the N beside you for zero: measure against the N of the <b>feed</b> or against <b>PE</b>. And no breaker trips: for it there is simply no current.</p>',
    '<p>Přeruš <b>střední vodič</b> a proud neteče: topení je studené. Fáze k němu ale pořád dojde, projde jeho spirálou a čeká na druhém konci. Modrý vodič <b>za přerušením</b> má teď <b>230 V</b>.</p><table><tr><td>L proti N u topení</td><td><b>0 V</b></td></tr><tr><td>N u topení proti PE</td><td><b>230 V</b></td></tr></table><p>Nikdy proto neber N vedle sebe jako nulu: měř proti N <b>přívodu</b> nebo proti <b>PE</b>. A žádný jistič nevypadne: pro něj prostě žádný proud neteče.</p>',
  ),
  wiki: 'Ground_and_neutral',
};
const K_OHMS: KnowledgeCard = {
  title: t('Is it the heater itself?', 'Není to samo topení?'),
  html: t(
    '<p>If the right voltage stands <b>at the load</b> and it does nothing, the cabinet has done its part. Switch off and measure the load’s resistance.</p><table><tr><td><b>26 Ω</b></td><td>a healthy 2 kW heater: 230 V / 8.7 A</td></tr><tr><td><b>OL</b></td><td>an open line: its coil has burnt through</td></tr><tr><td><b>about 0 Ω</b></td><td>a short: the breaker has probably told you already</td></tr></table><p>You can work out what to expect: <b>R = U² / P</b>. Whoever knows the number beforehand sees the fault at once.</p>',
    '<p>Když je <b>na spotřebiči</b> správné napětí a on nic, rozvaděč svoje udělal. Vypni a změř odpor spotřebiče.</p><table><tr><td><b>26 Ω</b></td><td>zdravé topení 2 kW: 230 V / 8,7 A</td></tr><tr><td><b>OL</b></td><td>přerušeno: spirála se přepálila</td></tr><tr><td><b>skoro 0 Ω</b></td><td>zkrat: to už ti nejspíš řekl jistič</td></tr></table><p>Co máš čekat, se dá spočítat: <b>R = U² / P</b>. Kdo zná číslo předem, vidí poruchu hned.</p>',
  ),
  wiki: 'Electrical_resistance_and_conductance',
};
const K_GHOST: KnowledgeCard = {
  title: t('Numbers that make no sense', 'Čísla, která nedávají smysl'),
  html: t(
    '<p>400 V between phases, 230 V to N, or 0. If you read <b>115 V</b> somewhere, that point is not fed at all: it only hangs on the other phases <b>through the load</b>.</p><p>So with a missing phase the missing terminal is not simply dead. Three signs:</p><ul><li>a reading that is neither 230 nor 0 V to N,</li><li>less than 400 V to both other phases,</li><li><b>voltage across a closed contact</b>. A good contact has 0 V between its two ends; a burnt one shows what it no longer lets through.</li></ul><p>A motor does not forgive this: on two phases it hums, does not start and burns out.</p>',
    '<p>400 V mezi fázemi, 230 V proti N, nebo 0. Když někde čteš <b>115 V</b>, to místo vůbec není napájené: jen visí na ostatních fázích <b>přes spotřebič</b>.</p><p>Když tedy chybí fáze, její svorka není prostě mrtvá. Tři znamení:</p><ul><li>napětí proti N, které není 230 ani 0 V,</li><li>míň než 400 V k oběma dalším fázím,</li><li><b>napětí na sepnutém kontaktu</b>. Dobrý kontakt má mezi svými konci 0 V; opálený ukáže to, co už nepustí dál.</li></ul><p>Motor tohle neodpustí: na dvou fázích bručí, nerozběhne se a shoří.</p>',
  ),
  wiki: 'Three-phase_electric_power',
};

/* ------------------------------------------------------------------ the cabinet: a heater and a 24 V light */

const near = (r: Reading, v: number, tol = 3): boolean => r.v !== null && Math.abs(Math.abs(r.v) - v) <= tol;

const lnpe = (name: string, rail: number, x: number): StripDef => ({
  name, rail, x, ext: 'bot', cable: { type: '3G1.5', gland: 'M20', dia: '6–13' },
  terms: [
    { id: `${name}L`, label: 'L', type: 'term', power: true, core: { color: 'brown', cs: 1.5 } },
    { id: `${name}N`, label: 'N', type: 'termN', core: { color: 'lblue', cs: 1.5 } },
    { id: `${name}PE`, label: 'PE', type: 'termPE', core: { color: 'gy', cs: 1.5 } },
  ],
});
const dc = (name: string, rail: number, x: number): StripDef => ({
  name, rail, x, ext: 'bot', cable: { type: '2×0.75', gland: 'M16', dia: '4.5–10' },
  terms: [
    { id: `${name}P`, label: '+', type: 'term', core: { color: 'brown', cs: 0.75 } },
    { id: `${name}M`, label: '−', type: 'term', core: { color: 'lblue', cs: 0.75 } },
  ],
});
const HEATER: LoadDef = { id: 'E1', name: 'E1', desc: t('heater 2 kW', 'topení 2 kW'), kind: 'heater1', pins: ['X2L.b', 'X2N.b'] };
const LIGHT: LoadDef = { id: 'P1', name: 'P1', desc: t('LED light 24 V', 'LED světlo 24 V'), kind: 'led24', pins: ['X3P.b', 'X3M.b'] };

const N_HEATER: [string, string] = ['X1N.b', 'X2N.t'];
const PARTS_1: PrePart[] = [['Q1', 'mcb1c', 0, 40], ['F1', 'mcb1', 0, 65], ['G1', 'psu', 0, 105]];
const WIRES_1: PreWire[] = [
  ['X1L.b', 'Q1.1', 'black', 2.5], ['Q1.1', 'F1.1', 'black', 2.5], ['Q1.2', 'X2L.t', 'black', 1], [...N_HEATER, 'lblue', 1],
  ['F1.2', 'G1.L', 'black', 0.75], ['G1.N', 'X1N.b2', 'lblue', 0.75], ['G1.+', 'X3P.t', 'red', 0.75], ['G1.-', 'X3M.t', 'black', 0.75],
];
const setup1 = (mend?: CabinetSetup['mend']): CabinetSetup => ({
  rails: 2, fuseA: 16, feedText: FEED_1, strips: [feed1(['N']), lnpe('X2', 1, 20), dc('X3', 1, 150)], loads: [HEATER, LIGHT], pre: pre(PARTS_1, WIRES_1), ...(mend ? { mend } : {}),
});
const BIN_1: PartType[] = ['mcb1c', 'mcb1', 'psu', ...BASIC_BIN];
const sheet1 = (code: string): SchLayout => ({
  title: t(`=A1 heater and light · ${code}`, `=A1 topení a světlo · ${code}`),
  fixed: {
    X1L: { x: 60, y: 45, dir: 1 }, X1PE: { x: 160, y: 45, dir: 1 }, X1N: { x: 400, y: 45, dir: 1 },
    X2L: { x: 60, y: 350, dir: -1 }, X2N: { x: 110, y: 350, dir: -1 }, X2PE: { x: 160, y: 350, dir: -1 }, X3P: { x: 290, y: 330, dir: -1 }, X3M: { x: 350, y: 370, dir: -1 },
  },
  slots: { mcb1c: [{ x: 60, y: 190 }], mcb1: [{ x: 270, y: 130 }], psu: [{ x: 300, y: 225 }] },
  loads: {
    E1: { box: { x: 40, y: 382, w: 140, h: 48 }, lines: [60, 110, 160].map((x) => [[x, 350], [x, 382]]) },
    P1: { box: { x: 255, y: 400, w: 130, h: 48 }, lines: [[[290, 330], [290, 400]], [[350, 370], [350, 400]]] },
  },
});

/* ------------------------------------------------------------------ TRM-0-5 */

const firstReading: CabinetChallengeDef = {
  id: 'trm-meter',
  title: t('Meet the multimeter', 'Seznam se s multimetrem'),
  brief: t(
    'This cabinet is finished and it works: heater E1 behind Q1, 24 V light P1 behind F1 and G1. So far you believed it; now you will measure it. Tap a terminal and the red probe lands there, tap another for the black one; tap a probe’s name to say which one moves next. First with the feed on, then switch it off and find out what the meter can tell you about a dead cabinet. From now on the meter lies ready in every cabinet.',
    'Tenhle rozvaděč je hotový a funguje: topení E1 za Q1, světlo P1 na 24 V za F1 a G1. Zatím to bylo jen na slovo, teď si to změříš. Klepni na svorku a dosedne na ni červený hrot, klepni na další a je tam černý; klepnutím na jméno hrotu řekneš, který se pohne příště. Nejdřív se zapnutým přívodem, pak ho vypni a zjisti, co ti měřák poví o mrtvém rozvaděči. Odteď je měřák po ruce v každém rozvaděči.',
  ),
  success: t('Voltage tells you where the power gets to. Resistance and the beep tell you what is whole, once it is off. With these two questions you find most faults there are.', 'Napětí ti řekne, kam až se proud dostane. Odpor a pípnutí ti po vypnutí řeknou, co je celé. S těmihle dvěma otázkami najdeš většinu poruch, jaké existují.'),
  intro: {
    kicker: t('Terminals & Wires · The multimeter', 'Svorky a vodiče · Multimetr'),
    headline: t('Do not believe, measure', 'Nevěř, měř'),
    body: t('A cabinet does not look any different when a wire inside it has broken, nor when it is live. The one tool everybody who opens a cabinet has in hand is a meter with two probes. It always answers the same question: what is the difference between this point and that one?', 'Na rozvaděči není poznat, že se v něm přerušil vodič, ani že je pod napětím. Každý, kdo rozvaděč otevírá, má proto v ruce jeden nástroj: přístroj se dvěma hroty. Odpovídá pořád na stejnou otázku: jaký je rozdíl mezi tímhle místem a tamtím?'),
    tools: [t('Multimeter: AC and DC voltage, resistance, continuity', 'Multimetr: střídavé a stejnosměrné napětí, odpor, propojení'), t('Two probes: tap a terminal to touch it', 'Dva hroty: klepnutím na svorku se jí dotkneš')],
    knowledge: [t('Which range for what', 'Jaký rozsah na co'), t('How to be sure that a cabinet is dead', 'Jak mít jistotu, že je rozvaděč bez napětí'), t('What resistance tells you about a load', 'Co ti odpor řekne o spotřebiči')],
  },
  knowledge: [K_METER, K_DEAD, K_OHMS],
  setup: setup1(),
  bin: BIN_1,
  sch: sheet1('TRM-0-5'),
  meter: true,
  goals: [
    { label: t('Feed on: 230 V between L and N.', 'Přívod zapnutý: 230 V mezi L a N.'), met: (st) => wasSeen(st, (r) => r.m === 'vac' && r.pa === 'L1' && r.pb === 'N' && near(r, 230)) },
    { label: t('230 V between L and PE too, but nothing between N and PE.', '230 V i mezi L a PE, ale mezi N a PE nic.'), met: (st) => wasSeen(st, (r) => r.m === 'vac' && r.pa === 'L1' && r.pb === 'PE' && near(r, 230)) && wasSeen(st, (r) => r.m === 'vac' && r.pa === 'N' && r.pb === 'PE' && near(r, 0)) },
    { label: t('24 V between + and − of G1, on the right range.', '24 V mezi + a − zdroje G1, na správném rozsahu.'), met: (st) => wasSeen(st, (r) => r.m === 'vdc' && r.pa === 'P24' && r.pb === 'M0' && near(r, 24, 1)) },
    { label: t('Feed off: prove it dead, 0 V between X1:L and X1:N.', 'Přívod vypnutý: ověř to, 0 V mezi X1:L a X1:N.'), met: (st) => wasSeen(st, (r) => r.m === 'vac' && !r.feed && r.a.startsWith('X1L.') && r.b.startsWith('X1N.') && near(r, 0)) && wasSeen(st, (r) => r.m === 'vac' && r.feed && near(r, 230)) },
    { label: t('Still off: the meter beeps through the closed breaker F1.', 'Pořád vypnutý: měřák pípne přes zapnutý jistič F1.'), met: (st) => wasSeen(st, (r) => r.m === 'beep' && r.a === 'F1.1' && r.b === 'F1.2' && near(r, 0, 1)) }, // i18n-ignore (terminal names)
    { label: t('The resistance of heater E1, measured at X2:L and X2:N.', 'Odpor topení E1, změřený na X2:L a X2:N.'), met: (st) => wasSeen(st, (r) => r.m === 'ohm' && r.a.startsWith('X2L.') && r.b.startsWith('X2N.') && near(r, 26.4, 2)) },
  ],
  solve(st) {
    const x = (m: Reading['m'], a: string, b: string, pa: Reading['pa'], pb: Reading['pb'], v: number, feed: boolean): Reading => ({ m, a, b, pa, pb, v, feed });
    st.seen = [
      x('vac', 'X1L.b', 'X1N.b', 'L1', 'N', 230, true), x('vac', 'X1L.b', 'X1PE.b', 'L1', 'PE', 230, true), x('vac', 'X1N.b', 'X1PE.b', 'N', 'PE', 0, true), x('vdc', 'G1.+', 'G1.-', 'P24', 'M0', 24, true),
      x('vac', 'X1L.b', 'X1N.b', null, null, 0, false), x('beep', 'F1.1', 'F1.2', null, null, 0.2, false), x('ohm', 'X2L.b', 'X2N.b', null, null, 26.6, false),
    ];
  },
};

/* ------------------------------------------------------------------ TRM-1 */

export const again = (label: string, n = 1): CabinetGoal => ({ label, met: (st) => (st.mend?.done ?? 0) >= n });
/** Found with the meter: measured at all, and at most `waste` healthy things thrown away. */
export const clean = (label: string, waste = 0): CabinetGoal => ({ label, met: (st) => Boolean(st.mend) && st.mend!.done >= st.mend!.order.length && st.mend!.waste <= waste && st.mend!.tests >= 1 });
const CLEAN = clean(t('Found with the meter: nothing healthy was replaced.', 'Nalezeno měřením: nic zdravého se nevyměnilo.'));
export const HOW = t(' Nothing is built here. Measure, then switch the feed off, tap what you suspect and replace it. Clear starts again.', ' Tady se nic nestaví. Změř, pak vypni přívod, klepni na to, co podezíráš, a vyměň to. Vyčistit začne znovu.');

const one = (o: { id: string; title: string; brief: string; success: string; code: string; call: Call; knowledge: KnowledgeCard[]; intro?: CabinetChallengeDef['intro'] }): CabinetChallengeDef => ({
  id: o.id, title: o.title, brief: o.brief + HOW, success: o.success, knowledge: o.knowledge, ...(o.intro ? { intro: o.intro } : {}),
  setup: setup1({ calls: [o.call], count: 1 }),
  bin: BIN_1,
  sch: sheet1(o.code),
  meter: true,
  goals: [again(t('E1 heats again.', 'E1 zase topí.')), CLEAN],
  solve: solveIt,
});
function solveIt(st: CabinetState): void {
  mendAll(st);
  st.mend!.tests = Math.max(st.mend!.tests, 1);
}

const deadEnd = one({
  id: 'trf-dead-end',
  code: 'TRM-1-1',
  title: t('Where does it stop?', 'Kde to končí?'),
  brief: t('It worked for years, and this morning heater E1 is cold. The light P1 shines, no breaker has tripped, every wire is in its place. Somewhere on its way the phase gets lost: follow it from X1 to E1 and find the last point where it still is.', 'Roky to fungovalo a dnes ráno je topení E1 studené. Světlo P1 svítí, žádný jistič nevypadl, všechny vodiče jsou na svém místě. Fáze se cestou někde ztrácí: sleduj ji od X1 k E1 a najdi poslední místo, kde ještě je.'),
  success: t('230 V on one end of a wire, nothing on the other: that wire is broken, however good it looks. It mostly happens in the clamp, where it was bent or nicked.', '230 V na jednom konci vodiče, na druhém nic: ten vodič je přerušený, ať vypadá jakkoli dobře. Většinou k tomu dojde ve svorce, kde ho někdo ohnul nebo nařízl.'),
  knowledge: [K_METHOD, K_METER, K_DEAD],
  call: { say: t('E1 is cold. P1 shines.', 'E1 je studené. P1 svítí.'), wire: ['Q1.2', 'X2L.t'], works: ['E1'] },
  intro: {
    kicker: t('Terminals & Wires · Fault Finding', 'Svorky a vodiče · Hledání poruch'),
    headline: t('It worked yesterday', 'Včera to fungovalo'),
    body: t('Most cabinets a technician opens are not new. They ran for years and today they do not, and nothing can be seen. From here on a cabinet may have one thing in it that has failed. Do not guess: let the meter lead you.', 'Většina rozvaděčů, které technik otevře, není nová. Roky běžely, dnes neběží a není nic vidět. Odteď může v rozvaděči jedna věc nefungovat. Nehádej: nech se vést měřákem.'),
    tools: [t('Replace: a new wire, part or load in place of the old one', 'Vyměnit: nový vodič, přístroj nebo spotřebič místo starého')],
    knowledge: [t('How to halve a circuit', 'Jak obvod rozpůlit'), t('Last point with voltage, first without', 'Poslední místo s napětím, první bez něj')],
  },
});

const brokenN = one({
  id: 'trf-neutral',
  code: 'TRM-1-2',
  title: t('It is there, and it is cold', 'Napětí je, a přesto zima'),
  brief: t('E1 is cold again. A colleague has already measured: 230 V at X2:L, so the cabinet is fine, order a new heater. Before you do, measure what they did not: between X2:L and X2:N, and between X2:N and PE.', 'E1 je zase studené. Kolega už měřil: na X2:L je 230 V, takže rozvaděč je v pořádku, objednej nové topení. Než to uděláš, změř, co nezměřil: mezi X2:L a X2:N a mezi X2:N a PE.'),
  success: t('The phase was fine; the way back was not. And that harmless blue terminal had 230 V on it all the time.', 'Fáze byla v pořádku, cesta zpátky ne. A na té nevinné modré svorce bylo celou dobu 230 V.'),
  knowledge: [K_NEUTRAL, K_METHOD, K_DEAD],
  call: { say: t('E1 is cold, though X2:L has 230 V.', 'E1 je studené, i když na X2:L je 230 V.'), wire: N_HEATER, works: ['E1'] },
});

const notUs = one({
  id: 'trf-load',
  code: 'TRM-1-3',
  title: t('Not the cabinet', 'Rozvaděč za to nemůže'),
  brief: t('Cold for the third time. This time look first at what arrives: is there 230 V between X2:L and X2:N? If there is, the cabinet has done its job. Then switch off and ask the heater itself, in ohms.', 'Do třetice studené. Tentokrát se nejdřív podívej, co k němu přijde: je mezi X2:L a X2:N 230 V? Jestli ano, rozvaděč svoje udělal. Pak vypni přívod a zeptej se samotného topení, v ohmech.'),
  success: t('Measure at the load first: one reading tells you which side of the terminals the fault is on. Here it saved you the whole cabinet.', 'Měř nejdřív u spotřebiče: jediné číslo ti řekne, na které straně svorek je porucha. Tady ti ušetřilo celý rozvaděč.'),
  knowledge: [K_OHMS, K_METER, K_DEAD],
  call: { say: t('E1 is cold. P1 shines.', 'E1 je studené. P1 svítí.'), load: 'E1', works: ['E1'] },
});

/* ------------------------------------------------------------------ three phases: a heater, a pump, a light */

const X1_3: StripDef = {
  name: 'X1', rail: 0, x: 0, ext: 'top', cable: { type: '5G4', gland: 'M25', dia: '9–17' },
  terms: [
    { id: 'X1L1', label: 'L1', type: 'term', src: 'L1', core: { color: 'brown', cs: 4 } },
    { id: 'X1L2', label: 'L2', type: 'term', src: 'L2', core: { color: 'black', cs: 4 } },
    { id: 'X1L3', label: 'L3', type: 'term', src: 'L3', core: { color: 'grey', cs: 4 } },
    { id: 'X1N', label: 'N', type: 'termN4', src: 'N', core: { color: 'lblue', cs: 4 } },
    { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs: 4 } },
  ],
};
const X2_3: StripDef = {
  name: 'X2', rail: 1, x: 10, ext: 'bot', cable: { type: '4G2.5', gland: 'M20', dia: '6–13' },
  terms: [
    { id: 'X2U', label: 'U', type: 'term', power: true, core: { color: 'brown', cs: 2.5 } },
    { id: 'X2V', label: 'V', type: 'term', power: true, core: { color: 'black', cs: 2.5 } },
    { id: 'X2W', label: 'W', type: 'term', power: true, core: { color: 'grey', cs: 2.5 } },
    { id: 'X2PE', label: 'PE', type: 'termPE', core: { color: 'gy', cs: 2.5 } },
  ],
};
const E1_3: LoadDef = { id: 'E1', name: 'E1', desc: t('heater 3 × 3 kW', 'topení 3 × 3 kW'), kind: 'heater3', pins: ['X2U.b', 'X2V.b', 'X2W.b'] };
const Q1_WIRES: PreWire[] = [
  ['X1L1.b', 'Q1.1', 'black', 4], ['X1L2.b', 'Q1.3', 'black', 4], ['X1L3.b', 'Q1.5', 'black', 4], ['Q1.2', 'X2U.t', 'black', 2.5], ['Q1.4', 'X2V.t', 'black', 2.5], ['Q1.6', 'X2W.t', 'black', 2.5],
];
const FIX_3: SchLayout['fixed'] = {
  X1L1: { x: 50, y: 45, dir: 1 }, X1L2: { x: 90, y: 45, dir: 1 }, X1L3: { x: 130, y: 45, dir: 1 }, X1PE: { x: 180, y: 45, dir: 1 }, X1N: { x: 480, y: 45, dir: 1 },
  X2U: { x: 50, y: 360, dir: -1 }, X2V: { x: 90, y: 360, dir: -1 }, X2W: { x: 130, y: 360, dir: -1 }, X2PE: { x: 175, y: 360, dir: -1 },
};
const BOX_E1 = { box: { x: 30, y: 392, w: 165, h: 45 }, lines: [50, 90, 130, 175].map((x): [number, number][] => [[x, 360], [x, 392]]) };

const twoOfThree: CabinetChallengeDef = {
  id: 'trf-phase',
  title: t('Two of three', 'Dvě ze tří'),
  brief: t('A bigger heater on three phases, and it only gets lukewarm. All three phases come in and Q1 is on. Measure each of X2:U, V and W against N, and do not let an odd number fool you. Then look for the place where a closed contact has voltage across it.', 'Větší topení na tři fáze, a hřeje sotva vlažně. Všechny tři fáze přicházejí a Q1 je zapnutý. Změř X2:U, V i W proti N a nenech se zmást divným číslem. Pak hledej místo, kde je na sepnutém kontaktu napětí.') + HOW,
  success: t('One pole of the breaker had burnt out inside. 115 V came back from the other two phases through the heater: the number that belongs nowhere was the clue.', 'Jeden pól jističe byl uvnitř opálený. 115 V se vracelo z dalších dvou fází přes topení: číslo, které nikam nepatří, bylo stopou.'),
  knowledge: [K_GHOST, K_METHOD, K_METER],
  setup: {
    rails: 2, fuseA: 25, feedText: FEED_3, strips: [X1_3, X2_3], loads: [E1_3], pre: pre([['Q1', 'mcb3', 0, 60]], Q1_WIRES),
    mend: { calls: [{ say: t('E1 only gets lukewarm.', 'E1 hřeje jen vlažně.'), part: ['Q1', '3-4'], works: ['E1'] }], count: 1 },
  },
  bin: ['mcb3', ...BASIC_BIN],
  sch: { title: t('=A1 heater, three phases · TRM-1-4', '=A1 topení na tři fáze · TRM-1-4'), fixed: { ...FIX_3, X1N: { x: 230, y: 45, dir: 1 } }, slots: { mcb3: [{ x: 50, y: 190 }] }, loads: { E1: BOX_E1 } },
  meter: true,
  goals: [again(t('E1 heats on all three phases again.', 'E1 zase topí na všech třech fázích.')), CLEAN],
  solve: solveIt,
};

const WARM = t('E1 only gets lukewarm. Everything else runs.', 'E1 hřeje jen vlažně. Ostatní běží.');
const PUMP = t('Pump M1 stands. Everything else runs.', 'Čerpadlo M1 stojí. Ostatní běží.');
const DARK = t('The light P1 is dark. Everything else runs.', 'Světlo P1 nesvítí. Ostatní běží.');
const CALLS: Call[] = [
  { say: WARM, wire: ['Q1.6', 'X2W.t'], works: ['E1'] },
  { say: WARM, part: ['Q1', '1-2'], works: ['E1'] },
  { say: PUMP, part: ['Q2', '1-2'], works: ['M1'] },
  { say: PUMP, wire: ['X1N.b', 'X3N.t'], works: ['M1'] },
  { say: PUMP, wire: ['Q2.2', 'X3L.t'], works: ['M1'] },
  { say: PUMP, load: 'M1', works: ['M1'] },
  { say: DARK, part: ['G1', 'all'], works: ['P1'] },
  { say: DARK, wire: ['G1.-', 'X4M.t'], works: ['P1'] },
  { say: DARK, wire: ['F1.2', 'G1.L'], works: ['P1'] },
  { say: DARK, load: 'P1', works: ['P1'] },
];
const callOuts: CabinetChallengeDef = {
  id: 'trf-call-outs',
  title: t('Three call-outs', 'Tři výjezdy'),
  brief: t('One cabinet, three mornings: heater E1, pump M1 and light P1, and each time something else has failed. The bar over the cabinet says what the people at the machine see; the rest you must find out. When it works again, take the next call. One healthy part may go to waste, no more. Which faults you get is drawn by lot, so you can come back for others.', 'Jeden rozvaděč, tři rána: topení E1, čerpadlo M1 a světlo P1, a pokaždé selhalo něco jiného. Lišta nad rozvaděčem říká, co vidí lidé u stroje; zbytek musíš zjistit. Až to zase poběží, vezmi další výjezd. Jeden zdravý díl smí přijít nazmar, víc ne. Poruchy se losují, takže se sem můžeš vrátit pro jiné.') + HOW,
  success: t('Listen, measure at the load, halve, replace one thing, try it. You will do it the same way in a cabinet ten times this size.', 'Vyslechnout, změřit u spotřebiče, rozpůlit, vyměnit jednu věc, vyzkoušet. V desetkrát větším rozvaděči to uděláš úplně stejně.'),
  knowledge: [K_METHOD, K_NEUTRAL, K_OHMS, K_GHOST, K_METER, K_DEAD],
  setup: {
    rails: 2, fuseA: 25, feedText: FEED_3, strips: [X1_3, X2_3, lnpe('X3', 1, 90), dc('X4', 1, 170)],
    loads: [E1_3, { id: 'M1', name: 'M1', desc: t('pump 230 V', 'čerpadlo 230 V'), kind: 'pump1', pins: ['X3L.b', 'X3N.b'] }, { ...LIGHT, pins: ['X4P.b', 'X4M.b'] }],
    pre: pre([['Q1', 'mcb3', 0, 40], ['Q2', 'mcb1c', 0, 97], ['F1', 'mcb1', 0, 120], ['G1', 'psu', 0, 150]], [
      ...Q1_WIRES, ['Q1.1', 'Q2.1', 'black', 4], ['Q2.1', 'F1.1', 'black', 4], ['Q2.2', 'X3L.t', 'black', 1], ['X1N.b', 'X3N.t', 'lblue', 1],
      ['F1.2', 'G1.L', 'black', 0.75], ['G1.N', 'X1N.b2', 'lblue', 0.75], ['G1.+', 'X4P.t', 'red', 0.75], ['G1.-', 'X4M.t', 'black', 0.75],
    ]),
    mend: { calls: CALLS, count: 3 },
  },
  bin: ['mcb3', 'mcb1c', 'mcb1', 'psu', ...BASIC_BIN],
  sch: {
    title: t('=A1 heater, pump, light · TRM-1-5', '=A1 topení, čerpadlo, světlo · TRM-1-5'),
    fixed: { ...FIX_3, X3L: { x: 240, y: 360, dir: -1 }, X3N: { x: 285, y: 360, dir: -1 }, X3PE: { x: 330, y: 360, dir: -1 }, X4P: { x: 410, y: 345, dir: -1 }, X4M: { x: 460, y: 375, dir: -1 } },
    slots: { mcb3: [{ x: 50, y: 190 }], mcb1c: [{ x: 240, y: 160 }], mcb1: [{ x: 370, y: 130 }], psu: [{ x: 400, y: 230 }] },
    loads: {
      E1: BOX_E1,
      M1: { box: { x: 220, y: 392, w: 130, h: 45 }, lines: [240, 285, 330].map((x) => [[x, 360], [x, 392]]) },
      P1: { box: { x: 375, y: 402, w: 120, h: 45 }, lines: [[[410, 345], [410, 402]], [[460, 375], [460, 402]]] },
    },
  },
  meter: true,
  goals: [
    again(t('The first call: it works again.', 'První výjezd: zase to funguje.')), again(t('The second call too.', 'Druhý výjezd taky.'), 2), again(t('And the third.', 'A třetí.'), 3),
    clean(t('Found with the meter: at most one healthy part wasted in all three.', 'Nalezeno měřením: ve všech třech přišel nazmar nejvýš jeden zdravý díl.'), 1),
  ],
  solve: solveIt,
};

export const METER_LEVEL = firstReading;
export const FAULT_CHALLENGES: CabinetChallengeDef[] = [firstReading, deadEnd, brokenN, notUs, twoOfThree, callOuts];
