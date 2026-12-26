/**
 * The levels of the Pneumatics hex that are about the air itself: parts on a bench, joined with
 * hoses. Those with a PLC in front of the valves are in src/plc/airLevels.ts.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { AirRig, joinHose, type AirPart, type AirState, type Block } from './air';

export interface AirGoal {
  label: string;
  /** `rig`: a bench of its own with the player's hoses and settings, air on; `live`: the one the player works. */
  met(rig: () => AirRig, live: AirRig): boolean;
}
export interface AirChallengeDef {
  id: string;
  title: string;
  brief: string;
  success: string;
  intro?: { kicker: string; headline: string; body: string; tools: string[]; knowledge: string[] };
  knowledge: KnowledgeCard[];
  parts: AirPart[];
  start: AirState;
  block?: Block;
  goals: AirGoal[];
  /** What the player still has to find out, once nothing leaks and nothing is loose. */
  tip: string;
  solve(st: AirState): void;
}

/* ------------------------------------------------------------------ knowledge */

export const K_AIR: KnowledgeCard = {
  title: t('Air that works', 'Vzduch, který pracuje'),
  html: t(
    '<p>A compressor squeezes air to 6–8 times the pressure of the room, and hoses take it to the machine. Wherever it is let in it pushes: light, fast, strong for its size, and it does not mind being stopped by force.</p><p>The <b>service unit</b> stands at the entrance: a <b>shut-off valve</b> that also lets the air out of the machine, a <b>filter</b> for water and dirt, and a <b>regulator</b> with a gauge. Usual working pressure: <b>6 bar</b>.</p>',
    '<p>Kompresor stlačí vzduch na 6 až 8krát větší tlak, než je v místnosti, a hadičky ho dovedou ke stroji. Kam ho pustíš, tam tlačí: je lehký, rychlý, na svou velikost silný a nevadí mu, když ho něco zastaví násilím.</p><p>U vstupu stojí <b>jednotka na úpravu vzduchu</b>: <b>uzavírací ventil</b>, který stroj zároveň odvzdušní, <b>filtr</b> na vodu a nečistoty a <b>regulátor</b> s manometrem. Obvyklý pracovní tlak: <b>6 bar</b>.</p>',
  ),
  wiki: 'Pneumatics', // i18n-ignore (article name)
};
export const K_VALVE: KnowledgeCard = {
  title: t('3/2: three ports, two positions', '3/2: tři přípojky, dvě polohy'),
  html: t(
    '<p>A valve’s name counts: <b>3/2</b> has 3 ports and 2 positions. The numbers on it are the same at every maker:</p><ul><li><b>1</b>: air comes in</li><li><b>2</b> (and <b>4</b>): to the cylinder</li><li><b>3</b> (and <b>5</b>): exhaust, back into the room</li></ul><p>At rest port 2 is open to 3, so the cylinder is empty. Pressed, 1 goes to 2. In a plan each position is a <b>square</b> with its arrows; the one next to the hoses is the one that counts now.</p>',
    '<p>Jméno ventilu počítá: <b>3/2</b> má 3 přípojky a 2 polohy. Čísla na něm jsou u všech výrobců stejná:</p><ul><li><b>1</b>: sem vzduch přichází</li><li><b>2</b> (a <b>4</b>): k válci</li><li><b>3</b> (a <b>5</b>): odfuk, zpátky do místnosti</li></ul><p>V klidu je 2 spojená s 3, takže je válec prázdný. Po stisku jde 1 do 2. Na schématu je každá poloha <b>čtverec</b> se svými šipkami; platí ten, který je zrovna u hadiček.</p>',
  ),
  wiki: 'Pneumatic_circuit',
};
export const K_SINGLE: KnowledgeCard = {
  title: t('Single-acting', 'Jednočinný válec'),
  html: t(
    '<p>One port, one chamber. Air pushes the <b>piston</b> and its <b>rod</b> out, a <b>spring</b> brings them back, but only if the air can get out: a cylinder shut in stays where it is.</p><p>It needs half the air and one hose. In return the spring eats some of the force (271 N instead of 294 N for ours), the way back is weak and the strokes are short. Good for clamping, ejecting, stamping.</p>',
    '<p>Jedna přípojka, jedna komora. Vzduch vytlačí <b>píst</b> s <b>pístnicí</b> ven, <b>pružina</b> je vrátí, ale jen když má vzduch kudy odejít: uzavřený válec zůstane, kde je.</p><p>Stačí mu polovina vzduchu a jedna hadička. Pružina mu za to kus síly sní (náš má 271 N místo 294 N), cesta zpátky je slabá a zdvihy krátké. Hodí se na upínání, vyhazování, ražení.</p>',
  ),
  wiki: 'Pneumatic_cylinder',
};
export const K_NAMES: KnowledgeCard = {
  title: t('1A1, 1V1, 0Z1', '1A1, 1V1, 0Z1'), // i18n-ignore (designations)
  html: t(
    '<p>In a pneumatic plan (ISO 1219) every part has a name of three: the <b>circuit</b> it belongs to, a <b>letter</b> and a number.</p><ul><li><b>A</b> actuator: a cylinder</li><li><b>V</b> valve</li><li><b>S</b> sensor or button, <b>Z</b> everything else</li></ul><p>Circuit 0 is the supply. So 2V1 is the first valve of the second cylinder. The plan is read from the bottom up: supply, valve, cylinder.</p>',
    '<p>Na pneumatickém schématu (ISO 1219) má každá součást jméno ze tří částí: <b>obvod</b>, do kterého patří, <b>písmeno</b> a číslo.</p><ul><li><b>A</b> akční člen: válec</li><li><b>V</b> ventil</li><li><b>S</b> snímač nebo tlačítko, <b>Z</b> všechno ostatní</li></ul><p>Obvod 0 je přívod. 2V1 je tedy první ventil druhého válce. Schéma se čte zdola nahoru: přívod, ventil, válec.</p>',
  ),
  wiki: 'Pneumatic_circuit',
};
export const K_DOUBLE: KnowledgeCard = {
  title: t('Double-acting', 'Dvojčinný válec'),
  html: t(
    '<p>Two chambers, one on each side of the piston, and no spring. While one side gets air, the other must <b>let its air go</b>, or the piston is stuck between two cushions.</p><p>It pushes and pulls with force and can be as long as you like. Pulling is weaker: on that side the <b>rod</b> takes up some of the area. This is the usual cylinder.</p>',
    '<p>Dvě komory, na každé straně pístu jedna, a žádná pružina. Když jedna strana vzduch dostává, druhá ho musí <b>pouštět ven</b>, jinak píst uvázne mezi dvěma polštáři.</p><p>Silou tlačí i táhne a může být tak dlouhý, jak potřebuješ. Tahem je slabší: na té straně zabírá kus plochy <b>pístnice</b>. Tohle je ten obvyklý válec.</p>',
  ),
  wiki: 'Pneumatic_cylinder',
};
export const K_52: KnowledgeCard = {
  title: t('5/2: one in, one out', '5/2: jeden dovnitř, druhý ven'),
  html: t(
    '<p>A <b>5/2</b> valve does both jobs at once. At rest <b>1 → 2</b> and 4 → 5; over it is <b>1 → 4</b> and 2 → 3. One side of the cylinder always gets air while the other gets rid of it.</p><p>A habit worth keeping: hose <b>4</b> to the back of the cylinder and <b>2</b> to the rod side. Then “valve at rest” means “rod in”, on every machine. In ports 3 and 5 sit <b>silencers</b>: without them each stroke is a bang.</p>',
    '<p>Ventil <b>5/2</b> zvládne obojí naráz. V klidu <b>1 → 2</b> a 4 → 5, přestavený <b>1 → 4</b> a 2 → 3. Jedna strana válce vždycky vzduch dostává a druhá se ho zbavuje.</p><p>Zvyk, který se vyplatí: <b>4</b> veď do zadní strany válce a <b>2</b> na stranu pístnice. „Ventil v klidu“ pak na každém stroji znamená „pístnice uvnitř“. V přípojkách 3 a 5 jsou <b>tlumiče hluku</b>: bez nich je každý zdvih rána.</p>',
  ),
  wiki: 'Pneumatic_circuit',
};
export const K_SPEED: KnowledgeCard = {
  title: t('Brake the air that leaves', 'Brzdi vzduch, který odchází'),
  html: t(
    '<p>A <b>one-way flow control</b> is a screw and a check valve side by side: one way the air squeezes past the screw, the other way it goes free. It is screwed into the cylinder so that it slows the air <b>coming out</b>.</p><p>The piston then runs between two cushions and moves evenly, whatever the load does. Throttle the air going in instead and it starts, stops and jumps. So the way <b>out</b> is set at the <b>rod side</b>, the way back at the rear.</p>',
    '<p><b>Škrticí ventil se zpětným ventilem</b> je šroub a zpětný ventil vedle sebe: jedním směrem se vzduch protlačí kolem šroubu, druhým jde volně. Do válce se šroubuje tak, aby brzdil vzduch, který jde <b>ven</b>.</p><p>Píst pak jede mezi dvěma polštáři a pohybuje se rovnoměrně, ať zátěž dělá cokoli. Když přiškrtíš vzduch dovnitř, rozjíždí se, staví a poskakuje. Cesta <b>ven</b> se proto nastavuje na <b>straně pístnice</b>, cesta zpátky vzadu.</p>',
  ),
  wiki: 'Flow_control_valve',
};
export const K_FORCE: KnowledgeCard = {
  title: t('Force = pressure × area', 'Síla = tlak × plocha'),
  html: t(
    '<p><b>F = p · A</b>. With p in bar and A in cm²: <b>F [N] = 10 · p · A</b>. A piston of 25 mm has 4.91 cm², so every bar is worth <b>49 N</b>, about 5 kg. At 6 bar: 294 N, as its data sheet says.</p><p>Twice the diameter is four times the force. Real cylinders lose some 10 % to friction, and a load that has to be moved briskly should take no more than about half of what the cylinder can do.</p>',
    '<p><b>F = p · A</b>. Když je p v barech a A v cm²: <b>F [N] = 10 · p · A</b>. Píst 25 mm má 4.91 cm², takže každý bar dá <b>49 N</b>, asi 5 kg. Při 6 bar: 294 N, jak stojí v jeho katalogovém listu.</p><p>Dvojnásobný průměr je čtyřnásobná síla. Skutečné válce ztratí asi 10 % třením a zátěž, která se má pohybovat svižně, by neměla brát víc než zhruba polovinu toho, co válec dokáže.</p>',
  ),
  wiki: 'Pressure', // i18n-ignore (article name)
};
export const K_REST: KnowledgeCard = {
  title: t('What happens when the power goes?', 'Co se stane, když vypadne proud?'),
  html: t(
    '<p>A valve with <b>one coil</b> has a home: without 24 V it goes back there, whoever pulled the plug. So ask first what the cylinder should do <b>then</b>, and hose it so that rest is the safe side. A clamp keeps holding, a press opens, a gate stays shut.</p><p>It works only as long as there is <b>air</b>. If that must not matter either, a spring in the cylinder or a check valve on it has to do the holding.</p>',
    '<p>Ventil s <b>jednou cívkou</b> má svůj domov: bez 24 V se tam vrátí, ať zástrčku vytáhl kdokoli. Nejdřív se proto ptej, co má válec dělat <b>pak</b>, a zapoj ho tak, aby byl klid ta bezpečná strana. Upínač drží dál, lis se otevře, závora zůstane zavřená.</p><p>Platí to, jen dokud je <b>vzduch</b>. Když nemá vadit ani jeho výpadek, musí držet pružina ve válci nebo zpětný ventil na něm.</p>',
  ),
  wiki: 'Solenoid_valve',
};
export const K_PILOT: KnowledgeCard = {
  title: t('A small coil and a big spool', 'Malá cívka a velké šoupátko'),
  html: t(
    '<p>2.4 W could hardly push a valve’s <b>spool</b> across. So the coil only opens a pinhole, and the machine’s own air does the pushing: a <b>pilot-operated</b> valve. That is why ours needs at least <b>1.5 bar</b> on port 1: without air it clicks and nothing moves.</p><p>The small button on the valve is the <b>manual override</b>: it does by hand what the coil does, good for trying the hoses before there is any program.</p>',
    '<p>2.4 W by <b>šoupátko</b> ventilu sotva přesunulo. Cívka proto jen otevře dírku a tlačí vzduch samotného stroje: <b>nepřímo řízený</b> ventil. Ten náš proto potřebuje na přípojce 1 aspoň <b>1.5 bar</b>: bez vzduchu cvakne a nepohne se nic.</p><p>Malé tlačítko na ventilu je <b>ruční ovládání</b>: udělá rukou to, co cívka, a hodí se na vyzkoušení hadiček dřív, než je nějaký program.</p>',
  ),
  wiki: 'Solenoid_valve',
};
export const AIR_CARDS = { K_AIR, K_VALVE, K_SINGLE, K_NAMES, K_DOUBLE, K_52, K_SPEED, K_FORCE, K_REST, K_PILOT };

/* ------------------------------------------------------------------ the levels */

const UNIT: AirPart = { id: '0Z1', type: 'unit', x: 36, y: 320 };
const VALVE = { id: '1V1', x: 268, y: 268 };
const TRIED = t('Air on: work the valve yourself, until the rod has gone out and come back.', 'Pusť vzduch a ovládej ventil: pístnice vyjede a zase se vrátí.');
const NO_LEAK = t('No air blows out, in either position of the valve.', 'Vzduch nikde neuniká, ani v jedné poloze ventilu.');
const dry = (r: AirRig, key: string): boolean => {
  if (r.leak()) return false;
  r.set(key, true).wait(50);
  return r.at('1V1.1') > 3 && !r.leak();
};
const tried = { label: TRIED, met: (_: () => AirRig, live: AirRig) => live.seen.back };
const hoses = (st: AirState, ...xs: [string, string][]): void => xs.forEach(([a, b]) => joinHose(st, a, b));

const firstAir: AirChallengeDef = {
  id: 'pnu-first-air',
  title: t('One hose in, one hose out', 'Jedna hadička tam, druhá dál'),
  brief: t('A small cylinder 1A1 should push a label onto a box while the button of the valve 1V1 is held. Hose the service unit to the valve and the valve to the cylinder. Drag from port to port, on the bench or in the plan, then turn the air on and press.', 'Malý válec 1A1 má přitlačit štítek na krabici, dokud držíš tlačítko ventilu 1V1. Přiveď hadičkou vzduch z jednotky do ventilu a z ventilu do válce. Táhni z přípojky na přípojku, na stole nebo na schématu, pak pusť vzduch a stiskni.'),
  success: t('In at 1, out at 2, and back through 3. The spring did the rest.', 'Dovnitř jedničkou, ven dvojkou a zpátky trojkou. Zbytek udělala pružina.'),
  intro: {
    kicker: t('New hex · Pneumatics', 'Nový hex · Pneumatika'),
    headline: t('Hoses instead of wires', 'Hadičky místo drátů'),
    body: t('Half the machines in a factory move with air. It flows like current and pushes like a spring, but there is no return wire: used air just goes back into the room. First you work it by hand, then the PLC does.', 'Půlka strojů v továrně se hýbe vzduchem. Teče jako proud a tlačí jako pružina, ale zpětný vodič nemá: použitý vzduch prostě odejde do místnosti. Nejdřív ho budeš ovládat rukou, potom PLC.'),
    tools: [t('The air bench: hoses, valves, cylinders', 'Vzduchový stůl: hadičky, ventily, válce'), t('Its plan beside it, with real symbols', 'Vedle něj schéma se skutečnými značkami')],
    knowledge: [t('Port numbers 1 to 5', 'Čísla přípojek 1 až 5'), t('What moves a piston, and what lets it back', 'Co pístem pohne a co ho pustí zpátky')],
  },
  knowledge: [K_AIR, K_VALVE, K_SINGLE, K_NAMES],
  parts: [UNIT, { ...VALVE, type: 'button' }, { id: '1A1', type: 'single', x: 230, y: 70 }],
  start: { hoses: [], set: { bar: 6 } },
  goals: [
    { label: t('Button held: the rod goes all the way out.', 'Tlačítko držíš: pístnice vyjede až na konec.'), met: (rig) => rig().set('1V1', true).wait(1200).out() },
    { label: t('Let go: the spring pulls it back in.', 'Pustíš: pružina ji stáhne zpátky.'), met: (rig) => { const r = rig().set('1V1', true).wait(1200); return r.out() && r.set('1V1', false).wait(2000).in(); } },
    { label: NO_LEAK, met: (rig) => dry(rig(), '1V1') },
    tried,
  ],
  tip: t('Port 1 is where the air comes in, port 2 goes to the cylinder, port 3 stays free: that is the way out.', 'Jedničkou vzduch přichází, dvojka vede k válci, trojka zůstává volná: tudy jde ven.'),
  solve: (st) => hoses(st, ['0Z1.2', '1V1.1'], ['1V1.2', '1A1.A']),
};

const doubleActing: AirChallengeDef = {
  id: 'pnu-double',
  title: t('Push and pull', 'Tlačit i táhnout'),
  brief: t('A drawer is pushed shut and pulled open by the double-acting cylinder 1A1. The hand lever valve 1V1 is a 5/2. With the lever at rest the rod should be in; lever over, the rod goes out; and each way with force, not with a spring.', 'Zásuvku zavírá a otevírá dvojčinný válec 1A1. Ruční pákový ventil 1V1 je 5/2. S pákou v klidu má být pístnice uvnitř, s přestavenou pákou vyjede, a oběma směry silou, ne pružinou.'),
  success: t('While one side fills the other empties. That is what the two extra ports are for.', 'Zatímco se jedna strana plní, druhá se vyprazdňuje. Na to jsou ty dvě přípojky navíc.'),
  knowledge: [K_DOUBLE, K_52, K_NAMES],
  parts: [UNIT, { ...VALVE, type: 'lever' }, { id: '1A1', type: 'double', x: 220, y: 70 }],
  start: { hoses: [], set: { bar: 6 } },
  goals: [
    { label: t('Lever at rest: the rod is held in with full pressure.', 'Páka v klidu: pístnici drží uvnitř plný tlak.'), met: (rig) => { const r = rig().wait(500); return r.in() && r.cyl['1A1'].p[1] > 5 && r.cyl['1A1'].p[0] < 0.5; } },
    { label: t('Lever over: the rod goes all the way out.', 'Páka přestavená: pístnice vyjede až na konec.'), met: (rig) => rig().set('1V1', true).wait(1500).out() },
    { label: t('Lever back: it comes in again.', 'Páka zpátky: zase zajede.'), met: (rig) => { const r = rig().set('1V1', true).wait(1500); return r.out() && r.set('1V1', false).wait(1500).in(); } },
    { label: NO_LEAK, met: (rig) => dry(rig(), '1V1') },
    tried,
  ],
  tip: t('At rest 1 leads to 2: which side of the piston needs air for the rod to stay in?', 'V klidu vede 1 do 2: která strana pístu potřebuje vzduch, aby pístnice zůstala uvnitř?'),
  solve: (st) => hoses(st, ['0Z1.2', '1V1.1'], ['1V1.4', '1A1.A'], ['1V1.2', '1A1.B']),
};

const speed: AirChallengeDef = {
  id: 'pnu-speed',
  title: t('Two seconds out, one second back', 'Dvě sekundy ven, sekundu zpátky'),
  brief: t('Without a brake the rod shoots out in a third of a second and glasses fall over. Put a flow control into each hose of the cylinder, 1V2 at the back and 1V3 at the rod side, with port 2 towards the cylinder. Then set the screws: out in 2 s, back in 1 s, each within 0.3 s.', 'Bez brzdy pístnice vystřelí za třetinu sekundy a skleničky popadají. Dej do každé hadičky k válci škrticí ventil, 1V2 dozadu a 1V3 na stranu pístnice, přípojkou 2 k válci. Pak nastav šrouby: ven za 2 s, zpátky za 1 s, obojí s přesností 0.3 s.'),
  success: t('The screw on the far side sets the speed: it brakes the air in front of the piston.', 'Rychlost nastavuje šroub na opačné straně: brzdí vzduch před pístem.'),
  knowledge: [K_SPEED, K_52, K_DOUBLE],
  parts: [UNIT, { ...VALVE, type: 'lever' }, { id: '1V2', type: 'flow', x: 224, y: 170 }, { id: '1V3', type: 'flow', x: 406, y: 170 }, { id: '1A1', type: 'double', x: 220, y: 50 }],
  start: { hoses: [{ a: '0Z1.2', b: '1V1.1' }], set: { bar: 6, '1V2': 10, '1V3': 10 } },
  goals: [
    { label: t('Out in 2 s (1.7 to 2.3 s).', 'Ven za 2 s (1.7 až 2.3 s).'), met: (rig) => within(rig().set('1V1', true).time((r) => r.out(), 4000), 1700, 2300) },
    { label: t('Back in 1 s (0.7 to 1.3 s).', 'Zpátky za 1 s (0.7 až 1.3 s).'), met: (rig) => { const r = rig().set('1V1', true).wait(6000); return r.out() && within(r.set('1V1', false).time((x) => x.in(), 3000), 700, 1300); } },
    { label: t('It runs between two cushions: more than 2 bar in front of the piston on the way out.', 'Jede mezi dvěma polštáři: cestou ven je před pístem víc než 2 bar.'), met: (rig) => { const r = rig().set('1V1', true); return r.time((x) => x.cyl['1A1'].x > 0.5, 6000) < Infinity && r.cyl['1A1'].p[1] > 2; } },
    { label: NO_LEAK, met: (rig) => dry(rig(), '1V1') },
    tried,
  ],
  tip: t('Which air is in the way of the piston when it goes out? The screw that lets that air go is the one for the way out.', 'Který vzduch překáží pístu cestou ven? Šroub, který ten vzduch pouští, patří k cestě ven.'),
  solve: (st) => {
    hoses(st, ['0Z1.2', '1V1.1'], ['1V1.4', '1V2.1'], ['1V2.2', '1A1.A'], ['1V1.2', '1V3.1'], ['1V3.2', '1A1.B']);
    st.set['1V3'] = 3.5;
    st.set['1V2'] = 8;
  },
};
const within = (v: number, a: number, b: number): boolean => v >= a && v <= b;

const force: AirChallengeDef = {
  id: 'pnu-force',
  title: t('As strong as it has to be', 'Tak silně, jak je potřeba'),
  brief: t('The cylinder presses two halves of a plastic case together. Below 180 N they do not click, above 200 N they crack. The piston has a diameter of 25 mm. Work out the pressure and set the regulator of 0Z1; the scale under the case shows whether you were right. The hoses are in place.', 'Válec přitlačí k sobě dvě půlky plastové krabičky. Pod 180 N nezacvaknou, nad 200 N prasknou. Píst má průměr 25 mm. Spočítej tlak a nastav regulátor na 0Z1; váha pod krabičkou ukáže, jestli to vyšlo. Hadičky už tam jsou.'),
  success: t('49 N for every bar. Less pressure is also less air, and air is the most expensive energy in the hall.', '49 N za každý bar. Menší tlak je taky míň vzduchu a vzduch je nejdražší energie v celé hale.'),
  knowledge: [K_FORCE, K_AIR],
  parts: [UNIT, { ...VALVE, type: 'lever' }, { id: '1A1', type: 'double', x: 220, y: 70 }],
  start: { hoses: [{ a: '0Z1.2', b: '1V1.1' }, { a: '1V1.4', b: '1A1.A' }, { a: '1V1.2', b: '1A1.B' }], set: { bar: 6 } },
  block: { cyl: '1A1', at: 0.7 },
  goals: [
    { label: t('Lever over: it presses with 180 to 200 N.', 'Páka přestavená: tlačí silou 180 až 200 N.'), met: (rig) => within(rig().set('1V1', true).wait(2500).cyl['1A1'].push, 180, 200) },
    { label: t('Lever back: the rod is in again.', 'Páka zpátky: pístnice je zase uvnitř.'), met: (rig) => { const r = rig().set('1V1', true).wait(2500); return r.out() && r.set('1V1', false).wait(2500).in(); } },
    { label: t('Air on: press one case, then let it go.', 'Pusť vzduch: jednu krabičku stiskni a zase pusť.'), met: (_, live) => live.seen.back },
  ],
  tip: t('F = 10 · p · A with A in cm². The area of a circle: π · d² / 4.', 'F = 10 · p · A, kde A je v cm². Plocha kruhu: π · d² / 4.'),
  solve: (st) => { st.set.bar = 3.9; },
};

const powerCut: AirChallengeDef = {
  id: 'pnu-power-cut',
  title: t('Hold on when the power goes', 'Držet, i když vypadne proud'),
  brief: t('A clamp holds a workpiece while it is milled: rod out means clamped. The valve 1V1 has one coil, Y1. As it is hosed now, a power cut lets the workpiece fly. Change it so that the clamp holds without 24 V and opens while Y1 is on.', 'Upínač drží obrobek při frézování: pístnice venku znamená upnuto. Ventil 1V1 má jednu cívku, Y1. Jak je to zapojené teď, při výpadku proudu obrobek uletí. Předělej to tak, aby upínač bez 24 V držel a otevřel se, dokud je Y1 zapnutá.'),
  success: t('Two hoses changed over, and the plug may be pulled at any time.', 'Prohodily se dvě hadičky a zástrčku může kdokoli kdykoli vytáhnout.'),
  knowledge: [K_REST, K_PILOT, K_52],
  parts: [UNIT, { ...VALVE, type: 'sol' }, { id: '1A1', type: 'double', x: 220, y: 70 }],
  start: { hoses: [{ a: '0Z1.2', b: '1V1.1' }, { a: '1V1.4', b: '1A1.A' }, { a: '1V1.2', b: '1A1.B' }], set: { bar: 6 } },
  goals: [
    { label: t('No 24 V: the clamp goes out and holds with full pressure.', 'Bez 24 V: upínač vyjede a drží plným tlakem.'), met: (rig) => { const r = rig().wait(1500); return r.out() && r.cyl['1A1'].p[0] > 5; } },
    { label: t('Y1 on: it opens.', 'Y1 zapnutá: otevře se.'), met: (rig) => rig().wait(1500).set('1V1.14', true).wait(1500).in() },
    { label: t('The power goes while it is open: it clamps again.', 'Proud vypadne, když je otevřený: zase upne.'), met: (rig) => { const r = rig().set('1V1.14', true).wait(1500); return r.in() && r.set('1V1.14', false).wait(1500).out(); } },
    { label: NO_LEAK, met: (rig) => dry(rig(), '1V1.14') },
    { label: t('Air on: clamp and open it yourself.', 'Pusť vzduch: upni i otevři vlastní rukou.'), met: (_, live) => live.seen.back },
  ],
  tip: t('Without 24 V the air goes from 1 to 2. Where should 2 lead, so that it clamps?', 'Bez 24 V jde vzduch z 1 do 2. Kam má dvojka vést, aby to upínalo?'),
  solve: (st) => hoses(st, ['1V1.2', '1A1.A'], ['1V1.4', '1A1.B']),
};

export const AIR_LEVELS: AirChallengeDef[] = [firstAir, doubleActing, speed, force, powerCut];
export const AIR_CHALLENGES: Record<string, AirChallengeDef> = Object.fromEntries(AIR_LEVELS.map((d) => [d.id, d]));

/** A bench for a goal's scene: the air has been on for a moment. */
export const airScene = (d: AirChallengeDef, st: AirState): AirRig => {
  const r = new AirRig(d.parts, structuredClone(st), d.block);
  r.air = true;
  return r.wait(300);
};
export const freshAir = (d: AirChallengeDef): AirState => structuredClone(d.start);
