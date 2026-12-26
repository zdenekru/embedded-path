/**
 * PLC (ladder logic) and its off-shoots Timers and Counters: PLC-0-2 … PLC-0-7, PLC-1-1 … 3,
 * PLC-2-1 … 2. The first level, wiring the controller, is built in the cabinet (plcCabinet.ts).
 * Every goal plays a scene with the player's program on a machine of its own (rig.ts).
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import type { ElType } from './ladder';
import { belt, carPark, gate, panel, tank, trafficLight, type Plant } from './plants';
import type { Rig } from './rig';

export interface PlcGoal {
  label: string;
  /** `rig` gives a fresh machine with the player's program, in RUN. */
  met(rig: () => Rig): boolean;
}

export interface PlcChallengeDef {
  id: string;
  title: string;
  brief: string;
  success: string;
  intro?: { kicker: string; headline: string; body: string; tools: string[]; knowledge: string[] };
  knowledge: KnowledgeCard[];
  plant: Plant;
  /** The elements in the palette. */
  pal: ElType[];
  /** Offers the memory bits M1–M8. */
  mem?: boolean;
  goals: PlcGoal[];
  /** One right program (tests, Dev: Solution). */
  solve: string;
}

/* ------------------------------------------------------------------ knowledge */

export const K_PLC: KnowledgeCard = {
  title: t('What a PLC is', 'Co je PLC'),
  html: t(
    '<p>A <b>PLC</b> (programmable logic controller) is a small industrial computer on the DIN rail. Sensors and buttons bring 24 V to its <b>inputs</b> (DI), its <b>outputs</b> (DO) switch relays, valves and lights. The wiring between them is a program now: a new idea means a new program, not new wires.</p><p>Ours is the <b>Unipi Patron S107</b>: 4 digital inputs, 4 digital outputs, one analog input and output, Ethernet and RS485.</p>',
    '<p><b>PLC</b> (programovatelný automat) je malý průmyslový počítač na DIN liště. Snímače a tlačítka přivádějí 24 V na jeho <b>vstupy</b> (DI), jeho <b>výstupy</b> (DO) spínají relé, ventily a světla. Propojení mezi nimi je teď program: nový nápad znamená nový program, ne nové dráty.</p><p>Náš je <b>Unipi Patron S107</b>: 4 digitální vstupy, 4 digitální výstupy, jeden analogový vstup a výstup, Ethernet a RS485.</p>',
  ),
  wiki: 'Programmable_logic_controller',
};
export const K_SINK: KnowledgeCard = {
  title: t('Outputs that switch to 0 V', 'Výstupy, které spínají k 0 V'),
  html: t(
    '<p>The outputs of the Patron S107 are <b>NPN transistors</b> with an open collector, like your NPN with a load on its collector. Switched on, DO1 joins its terminal to <b>DOGND</b> (0 V). So the load sits between <b>+24 V and DO1</b>, never between DO1 and 0 V. Each carries up to 0.75 A.</p><p><b>FBD</b> is the common end of flyback diodes inside: join it to +24 V and they catch the kick of a relay coil. (In programming, FBD means something else: Function Block Diagram.)</p>',
    '<p>Výstupy Patron S107 jsou <b>tranzistory NPN</b> s otevřeným kolektorem, jako tvůj NPN se zátěží na kolektoru. Sepnutý DO1 spojí svou svorku s <b>DOGND</b> (0 V). Zátěž proto patří mezi <b>+24 V a DO1</b>, nikdy mezi DO1 a 0 V. Každý snese až 0.75 A.</p><p><b>FBD</b> je společný konec ochranných diod uvnitř: spoj ho s +24 V a diody zachytí napěťový ráz cívky relé. (V programování znamená FBD něco jiného: Function Block Diagram.)</p>',
  ),
  wiki: 'Open_collector',
};
const K_LADDER: KnowledgeCard = {
  title: t('Reading a ladder', 'Jak číst žebříček'),
  html: t(
    '<p><b>Ladder diagram</b> looks like relay logic drawn on its side. The left rail is the +, each <b>rung</b> is one circuit, and power flows from left to right. <b>┤ ├</b> lets it through while its bit is 1, <b>┤/├</b> while it is 0, and at the right end the coil <b>( )</b> writes what arrived.</p><p>A contact may look at anything: an input (DI1), an output (DO1), a timer. And as many times as you like: here contacts cost nothing.</p>',
    '<p><b>Žebříčkový diagram</b> vypadá jako reléová logika položená na bok. Levá lišta je plus, každá <b>příčka</b> je jeden obvod a proud teče zleva doprava. <b>┤ ├</b> ho pustí, když je jeho bit 1, <b>┤/├</b>, když je 0, a na pravém konci cívka <b>( )</b> zapíše, co dorazilo.</p><p>Kontakt se může dívat na cokoli: na vstup (DI1), výstup (DO1), časovač. A kolikrát chceš: tady kontakty nic nestojí.</p>',
  ),
  wiki: 'Ladder_logic',
};
const K_SCAN: KnowledgeCard = {
  title: t('The scan cycle', 'Cyklus programu'),
  html: t(
    '<p>A PLC does not watch everything at once. It goes round: <b>read all inputs</b>, work through the <b>rungs from the top down</b>, then <b>switch all outputs</b>, and again, here every 10 ms.</p><p>So order matters. A bit written in rung 1 is new for rung 2, but rung 1 sees what rung 2 wrote only next time round. And if two coils write the same output, <b>the last one wins</b>: use one coil per output.</p>',
    '<p>PLC nesleduje všechno najednou. Jede dokola: <b>načte všechny vstupy</b>, projde <b>příčky odshora dolů</b>, pak <b>sepne všechny výstupy</b>, a znovu, tady každých 10 ms.</p><p>Na pořadí tedy záleží. Bit zapsaný v příčce 1 je pro příčku 2 už nový, ale příčka 1 uvidí, co zapsala příčka 2, až v dalším kole. A když dvě cívky zapisují stejný výstup, <b>vyhraje ta poslední</b>: na každý výstup jen jedna cívka.</p>',
  ),
  wiki: 'Programmable_logic_controller',
};
const K_LANG: KnowledgeCard = {
  title: t('Five languages, one standard', 'Pět jazyků, jedna norma'),
  html: t(
    '<p><b>IEC 61131-3</b> describes the languages of PLCs: Ladder Diagram (LD), Function Block Diagram (FBD), Structured Text (ST), Sequential Function Chart and the old Instruction List. The logic is the same in all of them, and so are the blocks TON, TOF and CTU.</p><p>Which ones you get depends on the software. <b>Mervis</b>, Unipi’s own, offers FBD and ST; ladder you will meet on most other makes, and in every electrician’s head. That is why it comes first here.</p>',
    '<p><b>IEC 61131-3</b> popisuje jazyky PLC: žebříčkový diagram (LD), Function Block Diagram (FBD), strukturovaný text (ST), Sequential Function Chart a starý Instruction List. Logika je ve všech stejná a bloky TON, TOF a CTU taky.</p><p>Které z nich máš, záleží na softwaru. <b>Mervis</b> přímo od Unipi nabízí FBD a ST; žebříček potkáš u většiny ostatních značek a v hlavě každého elektrikáře. Proto je tady první.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_ANDOR: KnowledgeCard = {
  title: t('Series is AND, parallel is OR', 'Sériově je A, paralelně je NEBO'),
  html: t(
    '<p>Contacts <b>in series</b>: power passes only if every one lets it, so this <b>and</b> that. Contacts <b>in parallel</b>: one way through is enough, so this <b>or</b> that. ┤/├ is <b>not</b>. With those three you can say any logic at all.</p><p>To draw a branch, put a contact on the <b>+ under</b> another one.</p>',
    '<p>Kontakty <b>v sérii</b>: proud projde, jen když ho pustí každý, tedy tohle <b>a</b> tamto. Kontakty <b>paralelně</b>: stačí jedna cesta, tedy tohle <b>nebo</b> tamto. ┤/├ je <b>ne</b>. Těmihle třemi řekneš jakoukoli logiku.</p><p>Větev nakreslíš tak, že kontakt položíš na <b>+ pod</b> jiným kontaktem.</p>',
  ),
  wiki: 'Boolean_algebra',
};
const K_STOPNC: KnowledgeCard = {
  title: t('STOP is a break contact', 'STOP je rozpínací kontakt'),
  html: t(
    '<p>A STOP button is wired as <b>NC</b>: at rest it <b>sends 24 V</b>, pressed it does not. If its wire breaks or a clamp works loose, the PLC sees the same as a pressed STOP, and the machine stops. With an NO button a broken wire would go unnoticed until the day you need it.</p><p>The catch: the input is <b>1 at rest</b>. In the program it is therefore an <b>NO contact ┤ ├</b>: it lets power through while all is well.</p><p>An emergency stop needs more than a program: a safety relay that cuts the power itself.</p>',
    '<p>Tlačítko STOP se zapojuje jako <b>rozpínací (NC)</b>: v klidu <b>posílá 24 V</b>, stisknuté ne. Když se vodič přeruší nebo se uvolní svorka, vidí PLC totéž co stisknutý STOP a stroj se zastaví. U spínacího tlačítka by sis přerušeného vodiče nevšiml až do dne, kdy ho potřebuješ.</p><p>Háček: vstup je <b>v klidu 1</b>. V programu je to proto <b>kontakt ┤ ├</b>: pouští proud, dokud je všechno v pořádku.</p><p>Nouzové zastavení potřebuje víc než program: bezpečnostní relé, které odpojí přímo napájení.</p>',
  ),
  wiki: 'Fail-safe', // i18n-ignore (article name)
};
const K_HOLD: KnowledgeCard = {
  title: t('Holding on', 'Samodržný obvod'),
  html: t(
    '<p>The same trick as with a contactor: put a contact of the <b>output itself in parallel</b> with START. The first scan switches DO1 on through START; every next one keeps it on through DO1. Whatever is in series after them, STOP for one, breaks the circle.</p>',
    '<p>Stejný trik jako u stykače: <b>paralelně</b> ke STARTu dej kontakt <b>samotného výstupu</b>. První cyklus zapne DO1 přes START, každý další ho drží přes DO1. Co je za nimi v sérii, třeba STOP, ten kruh přeruší.</p>',
  ),
  wiki: 'Latching_relay',
};
const K_LOCK: KnowledgeCard = {
  title: t('Interlock', 'Blokování'),
  html: t(
    '<p>Two outputs that must never be on together each get an <b>NC contact of the other</b> in their rung: while K1 is on, K2’s rung is broken, and the other way round. For a motor that turns both ways this is the difference between a gate and a short circuit.</p><p>Real reversing contactors are interlocked <b>in the wiring as well</b>: a program can be changed, and a contact can weld.</p>',
    '<p>Dva výstupy, které nikdy nesmí být zapnuté naráz, dostanou do své příčky <b>rozpínací kontakt toho druhého</b>: dokud je zapnutý K1, je příčka K2 přerušená, a naopak. U motoru, který se točí na obě strany, je to rozdíl mezi vraty a zkratem.</p><p>Skutečné reverzační stykače se blokují <b>i v zapojení</b>: program může někdo změnit a kontakt se může přivařit.</p>',
  ),
  wiki: 'Interlock_(engineering)',
};
const K_SR: KnowledgeCard = {
  title: t('Set and Reset', 'Set a Reset'),
  html: t(
    '<p><b>(S)</b> switches its bit on when power arrives, and when the power goes it <b>leaves it on</b>. <b>(R)</b> switches it off, the same way. Two rungs, one bit that remembers.</p><p>If both get power in the same scan, the <b>lower rung wins</b>, because it writes last. For a machine put Reset below (stopping wins); for an alarm put Set below (a fault that is still there wins).</p>',
    '<p><b>(S)</b> zapne svůj bit, když dorazí proud, a když proud zmizí, <b>nechá ho zapnutý</b>. <b>(R)</b> ho stejně tak vypne. Dvě příčky, jeden bit, který si pamatuje.</p><p>Když dostanou proud obě ve stejném cyklu, <b>vyhraje spodní příčka</b>, protože zapisuje poslední. U stroje dej dolů Reset (zastavení vyhraje), u alarmu Set (porucha, která pořád trvá, vyhraje).</p>',
  ),
  wiki: 'Flip-flop_(electronics)',
};
const K_EDGE: KnowledgeCard = {
  title: t('Edges and memory bits', 'Hrany a paměťové bity'),
  html: t(
    '<p>A button held for half a second is 1 for some fifty scans. When something should happen <b>once per press</b>, use an edge: <b>┤P├</b> lets power through for one scan as its bit goes 0 → 1, <b>┤N├</b> as it goes 1 → 0.</p><p><b>M1–M8</b> are memory bits: coils with no terminal, notes the program writes for itself. Catch the edge into M1 in one rung, use it in the next.</p>',
    '<p>Tlačítko podržené půl sekundy je 1 asi padesát cyklů. Když se má něco stát <b>jednou na stisk</b>, použij hranu: <b>┤P├</b> pustí proud na jeden cyklus, když se jeho bit změní 0 → 1, <b>┤N├</b>, když 1 → 0.</p><p><b>M1–M8</b> jsou paměťové bity: cívky bez svorky, poznámky, které si program píše sám pro sebe. V jedné příčce zachyť hranu do M1, v další ji použij.</p>',
  ),
  wiki: 'Signal_edge',
};
const K_TON: KnowledgeCard = {
  title: t('TON: on-delay', 'TON: zpožděné zapnutí'),
  html: t(
    '<p>While power comes in, <b>TON</b> counts the elapsed time <b>ET</b>. When ET reaches the preset <b>PT</b>, its output <b>Q</b> goes on. When the power goes, Q is off at once and ET is back at zero: a short press does nothing.</p><p>Each timer has its own name, T1 to T4, and <b>T1.Q</b> is a contact you can use in any rung.</p>',
    '<p>Dokud přichází proud, <b>TON</b> počítá uplynulý čas <b>ET</b>. Když ET dosáhne nastaveného <b>PT</b>, zapne se výstup <b>Q</b>. Když proud zmizí, Q se hned vypne a ET je zpátky na nule: krátký stisk neudělá nic.</p><p>Každý časovač má své jméno, T1 až T4, a <b>T1.Q</b> je kontakt, který můžeš použít v kterékoli příčce.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_TOF: KnowledgeCard = {
  title: t('TOF: off-delay', 'TOF: zpožděné vypnutí'),
  html: t(
    '<p><b>TOF</b> is the mirror image: its output <b>Q</b> goes on at once with the power, and stays on for the time <b>PT</b> <b>after the power has gone</b>. If power comes back meanwhile, the time starts over.</p><p>Stairwell lights, fans that run on, pumps that must not stop at every splash: all TOF.</p>',
    '<p><b>TOF</b> je zrcadlový obraz: výstup <b>Q</b> se zapne hned s proudem a zůstane zapnutý ještě čas <b>PT</b> <b>poté, co proud zmizel</b>. Když se mezitím proud vrátí, čas běží znovu od začátku.</p><p>Světla na schodišti, ventilátory s doběhem, čerpadla, která se nemají zastavit při každém šplouchnutí: všechno TOF.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_BLINK: KnowledgeCard = {
  title: t('Two timers that chase each other', 'Dva časovače, které se honí'),
  html: t(
    '<p>T1 waits half a second and starts T2. T2 waits half a second and, through its <b>NC contact</b> ┤/├ in T1’s rung, resets T1. That resets T2 as well, and it all starts again. T1.Q is on for T2’s time and off for its own.</p><p>A rung may end in the timer: a block needs no coil after it.</p>',
    '<p>T1 počká půl sekundy a spustí T2. T2 počká půl sekundy a svým <b>rozpínacím kontaktem</b> ┤/├ v příčce T1 vynuluje T1. Tím se vynuluje i T2 a jede se znovu. T1.Q je zapnuté po dobu T2 a vypnuté po dobu T1.</p><p>Příčka může končit časovačem: blok za sebou žádnou cívku nepotřebuje.</p>',
  ),
  wiki: 'Multivibrator', // i18n-ignore (article name)
};
const K_CTU: KnowledgeCard = {
  title: t('CTU: counting up', 'CTU: počítání nahoru'),
  html: t(
    '<p><b>CTU</b> adds one to its value <b>CV</b> each time power <b>arrives</b> at CU: it counts edges, so a part that stands in the light barrier for a minute is still one part. When CV reaches the preset <b>PV</b>, its output <b>Q</b> goes on.</p><p><b>R</b> sets CV back to zero, and holds it there for as long as it is 1. Without a reset a counter counts to its preset once, and never again.</p>',
    '<p><b>CTU</b> přičte ke své hodnotě <b>CV</b> jedničku pokaždé, když na CU proud <b>dorazí</b>: počítá hrany, takže díl, který stojí ve světelné závoře minutu, je pořád jeden díl. Když CV dosáhne nastavené <b>PV</b>, zapne se výstup <b>Q</b>.</p><p><b>R</b> vrátí CV na nulu a drží ji tam, dokud je 1. Bez nulování dopočítá čítač do své předvolby jednou a pak už nikdy.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_CTUD: KnowledgeCard = {
  title: t('CTUD: up and down', 'CTUD: nahoru i dolů'),
  html: t(
    '<p><b>CTUD</b> counts up on CU and down on <b>CD</b>. <b>C1.Q</b> is on while CV is at the preset or above, <b>C1.QD</b> while it is zero. It keeps the balance of what came in and what went out: cars, people, parts in a buffer.</p><p>It believes its sensors. One missed car and the number is wrong for good, so every such counter needs a way to be set right by hand.</p>',
    '<p><b>CTUD</b> počítá nahoru na CU a dolů na <b>CD</b>. <b>C1.Q</b> je zapnuté, dokud je CV na předvolbě nebo výš, <b>C1.QD</b>, dokud je nula. Drží bilanci toho, co přišlo a co odešlo: auta, lidi, díly v zásobníku.</p><p>Svým snímačům věří. Jedno přehlédnuté auto a číslo je špatně napořád, takže každý takový čítač potřebuje možnost, jak ho ručně srovnat.</p>',
  ),
  wiki: 'IEC_61131-3',
};

const BASE: ElType[] = ['no', 'nc', 'coil'];
const MORE: ElType[] = ['no', 'nc', 'p', 'n', 'coil', 'set', 'reset'];
const near = (r: Rig, n: number, on: boolean): boolean => r.on(n) === on;

/* ------------------------------------------------------------------ PLC-0-2 */

const firstRung: PlcChallengeDef = {
  id: 'plc-first-rung',
  title: t('First rungs', 'První příčky'),
  brief: t('The controller is wired; now it needs a program. The green light H1 (DO1) lights while you hold S1 (DI1). The red light H2 (DO2) does the opposite with the switch S2 (DI2): lit while S2 is at 0, dark at I. Then switch the PLC to RUN.', 'Automat je zapojený, teď potřebuje program. Zelená H1 (DO1) svítí, dokud držíš S1 (DI1). Červená H2 (DO2) dělá s přepínačem S2 (DI2) opak: svítí v poloze 0, zhasne v poloze I. Pak přepni PLC do RUN.'),
  success: t('Two rungs, two circuits, and not one wire moved.', 'Dvě příčky, dva obvody, a nepohnul se ani jeden drát.'),
  intro: {
    kicker: t('PLC · Ladder logic', 'PLC · Žebříčková logika'),
    headline: t('Wires become a program', 'Z drátů je program'),
    body: t('You know this drawing already: contacts on the left, a coil on the right, exactly like relay logic. Only now nobody wires it. Pick a contact in the palette, tap a + in the rung, and tell it which input to look at. In RUN the live path lights up, so you can watch your logic work.', 'Tenhle výkres už znáš: vlevo kontakty, vpravo cívka, přesně jako reléová logika. Jen ho teď nikdo nedrátuje. Vyber v paletě kontakt, klepni v příčce na + a řekni mu, na který vstup se má dívat. V RUN se živá cesta rozsvítí, takže svou logiku uvidíš pracovat.'),
    tools: [t('Ladder editor: contacts ┤ ├ and ┤/├, coil ( )', 'Editor žebříčku: kontakty ┤ ├ a ┤/├, cívka ( )'), t('RUN and STOP', 'RUN a STOP'), t('The machine: hold its buttons, turn its switches', 'Stroj: drž jeho tlačítka, otáčej přepínače')],
    knowledge: [t('How to read a ladder diagram', 'Jak číst žebříčkový diagram'), t('The scan cycle of a PLC', 'Cyklus programu v PLC')],
  },
  knowledge: [K_LADDER, K_SCAN, K_PLC, K_LANG],
  plant: panel('panel-first', t('Control panel', 'Ovládací panel'), [{ sym: 'S1', name: t('light', 'světlo'), kind: 'button' }, { sym: 'S2', name: t('red off', 'červená vyp.'), kind: 'switch' }], [{ sym: 'H1', name: t('green', 'zelená'), kind: 'lamp' }, { sym: 'H2', name: t('red', 'červená'), kind: 'lamp', tint: 'red' }]),
  pal: BASE,
  goals: [
    { label: t('Hold S1: H1 lights. Let go: it goes dark.', 'Drž S1: H1 svítí. Pusť: zhasne.'), met: (rig) => { const r = rig().wait(100); return !r.on(1) && r.set('i1', 1).wait(100).on(1) && !r.set('i1', 0).wait(100).on(1); } },
    { label: t('S2 at 0: H2 lights. S2 at I: it goes dark.', 'S2 v poloze 0: H2 svítí. S2 v poloze I: zhasne.'), met: (rig) => { const r = rig().wait(100); return r.on(2) && !r.set('i2', 1).wait(100).on(2) && r.set('i2', 0).wait(100).on(2); } },
    { label: t('The two do not disturb each other.', 'Navzájem se neovlivňují.'), met: (rig) => { const r = rig().set('i1', 1).set('i2', 1).wait(100); return r.on(1) && !r.on(2) && !r.set('i1', 0).wait(50).on(2) && r.set('i2', 0).wait(50).on(2) && !r.on(1); } },
  ],
  solve: 'DI1 = DO1\n!DI2 = DO2',
};

/* ------------------------------------------------------------------ PLC-0-3 */

const andOr: PlcChallengeDef = {
  id: 'plc-and-or',
  title: t('This and that, this or that', 'A zároveň, nebo'),
  brief: t('A long machine has a jog button at each end, S1 (DI1) and S2 (DI2). Holding either one runs the motor K1 (DO1), but only while the guard is closed (switch B3, DI3, at I).', 'Dlouhý stroj má na každém konci tlačítko pro popojetí, S1 (DI1) a S2 (DI2). Motor K1 (DO1) běží, když držíš kterékoli z nich, ale jen dokud je zavřený kryt (spínač B3, DI3, v poloze I).'),
  success: t('Parallel for or, series for and. That is most of the logic in most machines.', 'Paralelně je nebo, sériově a zároveň. To je většina logiky ve většině strojů.'),
  knowledge: [K_ANDOR, K_LADDER, K_SCAN],
  plant: panel('panel-jog', t('Control panel', 'Ovládací panel'), [{ sym: 'S1', name: t('jog left', 'vlevo'), kind: 'button', tint: 'white' }, { sym: 'S2', name: t('jog right', 'vpravo'), kind: 'button', tint: 'white' }, { sym: 'B3', name: t('guard closed', 'kryt zavřený'), kind: 'switch' }], [{ sym: 'K1', name: t('motor', 'motor'), kind: 'motor' }]),
  pal: BASE,
  goals: [
    { label: t('Guard closed: S1 runs the motor, and so does S2.', 'Kryt zavřený: motor běží na S1 i na S2.'), met: (rig) => ['i1', 'i2'].every((k) => { const r = rig().set('i3', 1).wait(50); return !r.on(1) && r.set(k, 1).wait(50).on(1) && !r.set(k, 0).wait(50).on(1); }) },
    { label: t('Guard open: neither of them does.', 'Kryt otevřený: motor neběží na žádné z nich.'), met: (rig) => { const r = rig().set('i3', 1).set('i1', 1).wait(50); return r.on(1) && !r.set('i3', 0).wait(50).on(1) && !r.set('i2', 1).wait(50).on(1) && !r.set('i1', 0).wait(50).on(1); } },
    { label: t('Both held: it runs as well.', 'Držíš obě: běží taky.'), met: (rig) => rig().set('i3', 1).set('i1', 1).set('i2', 1).wait(50).on(1) },
  ],
  solve: '(DI1 | DI2) DI3 = DO1',
};

/* ------------------------------------------------------------------ PLC-0-4 */

const startStop: PlcChallengeDef = {
  id: 'plc-start-stop',
  title: t('Start, stop, hold', 'Start, stop a držet'),
  brief: t('One press of START S1 (DI1) runs the motor K1 (DO1) until someone presses STOP S2 (DI2). S2 is a break contact (NC): DI2 is 1 at rest and 0 when pressed. If its wire is cut, the motor must stop too.', 'Jeden stisk START S1 (DI1) rozběhne motor K1 (DO1), dokud někdo nestiskne STOP S2 (DI2). S2 je rozpínací (NC): DI2 je v klidu 1 a po stisku 0. Když se přeruší jeho vodič, musí se motor zastavit taky.'),
  success: t('The start–stop circuit once more, this time without the auxiliary contact. A broken wire stops the machine: that is fail-safe.', 'Zapojení start–stop ještě jednou, tentokrát bez pomocného kontaktu. Přerušený vodič stroj zastaví: tomu se říká fail-safe.'),
  knowledge: [K_STOPNC, K_HOLD, K_SCAN],
  plant: panel('panel-start-stop', t('Control panel', 'Ovládací panel'), [{ sym: 'S1', name: 'START', kind: 'button' }, { sym: 'S2', name: 'STOP', kind: 'button', nc: true, cut: true }], [{ sym: 'K1', name: t('motor', 'motor'), kind: 'motor' }]), // i18n-ignore (START, STOP)
  pal: BASE,
  goals: [
    { label: t('Off at first. One press of START: the motor keeps running.', 'Na začátku stojí. Jeden stisk START: motor běží dál.'), met: (rig) => { const r = rig().wait(300); return !r.on(1) && r.tap('i1').wait(2000).on(1); } },
    { label: t('STOP stops it, and it stays off.', 'STOP ho zastaví a zůstane stát.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.set('i2', 1).wait(50).on(1) && !r.set('i2', 0).wait(500).on(1); } },
    { label: t('Both held: STOP wins.', 'Držíš obě: vyhraje STOP.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.set('i1', 1).set('i2', 1).wait(100).on(1); } },
    { label: t('The wire to STOP cut: the motor stops and will not start.', 'Přestřižený vodič ke STOP: motor se zastaví a nejde spustit.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.set('cut', 1).wait(50).on(1) && !r.tap('i1').on(1); } },
  ],
  solve: '(DI1 | DO1) DI2 = DO1',
};

/* ------------------------------------------------------------------ PLC-0-5 */

const gateDef: PlcChallengeDef = {
  id: 'plc-gate',
  title: t('Gate, up and down', 'Vrata nahoru a dolů'),
  brief: t('A press of S1 (DI1) sends the gate up (K1, DO1), a press of S2 (DI2) sends it down (K2, DO2). The limit switches S3 at the top (DI3) and S4 at the bottom (DI4) are NC: 1 until the gate gets there, then 0. The motor must stop at each end, and K1 and K2 must never be on together.', 'Stisk S1 (DI1) pošle vrata nahoru (K1, DO1), stisk S2 (DI2) dolů (K2, DO2). Koncové spínače S3 nahoře (DI3) a S4 dole (DI4) jsou rozpínací: 1, dokud tam vrata nedojedou, pak 0. Motor se musí na obou koncích zastavit a K1 a K2 nesmí být nikdy zapnuté naráz.'),
  success: t('Two holding rungs, two limits and an interlock: this program opens real gates.', 'Dvě samodržné příčky, dva koncáky a blokování: takový program otevírá skutečná vrata.'),
  knowledge: [K_LOCK, K_STOPNC, K_HOLD],
  plant: gate('gate'),
  pal: BASE,
  goals: [
    { label: t('A press of S1: the gate goes all the way up and stops.', 'Stisk S1: vrata vyjedou až nahoru a zastaví se.'), met: (rig) => { const r = rig().tap('s1'); return r.until((x) => x.m.pos >= 1, 6000) && !r.wait(1000).on(1) && !r.fault; } },
    { label: t('A press of S2: all the way down, and stops.', 'Stisk S2: sjedou až dolů a zastaví se.'), met: (rig) => { const r = rig().set('pos', 1).tap('s2'); return r.until((x) => x.m.pos <= 0, 6000) && !r.wait(1000).on(2) && !r.fault; } },
    { label: t('K1 and K2 are never on together, whatever you press.', 'K1 a K2 nejsou nikdy zapnuté naráz, ať mačkáš cokoli.'), met: (rig) => { const a = rig().set('pos', 0.5).set('s1', 1).set('s2', 1).wait(500); const b = rig().tap('s1').tap('s2').wait(500); const c = rig().set('pos', 1).tap('s2').tap('s1').wait(500); const moved = rig().set('pos', 0.5).tap('s1'); return moved.on(1) && [a, b, c].every((r) => !r.m.both); } },
  ],
  solve: '(DI1 | DO1) DI3 !DO2 = DO1\n(DI2 | DO2) DI4 !DO1 = DO2',
};

/* ------------------------------------------------------------------ PLC-0-6 */

const alarm: PlcChallengeDef = {
  id: 'plc-alarm',
  title: t('An alarm that stays', 'Alarm, který zůstane'),
  brief: t('The pressure switch P1 (DI1) goes on when the pressure is too high, sometimes only for a blink. The alarm light H1 (DO1) must stay lit until someone acknowledges it with S2 (DI2). While the pressure is still too high, S2 must not put it out.', 'Tlakový spínač P1 (DI1) sepne, když je tlak moc vysoký, někdy jen na mžik. Světlo alarmu H1 (DO1) musí svítit, dokud ho někdo nepotvrdí tlačítkem S2 (DI2). Dokud je tlak pořád moc vysoký, nesmí ho S2 zhasnout.'),
  success: t('The alarm remembers what nobody saw, and cannot be waved away while the fault is there. The order of two rungs decided that.', 'Alarm si pamatuje, co nikdo neviděl, a nejde odbýt, dokud porucha trvá. Rozhodlo o tom pořadí dvou příček.'),
  knowledge: [K_SR, K_SCAN],
  plant: panel('panel-alarm', t('Alarm panel', 'Panel alarmu'), [{ sym: 'P1', name: t('pressure high', 'vysoký tlak'), kind: 'switch' }, { sym: 'S2', name: t('acknowledge', 'potvrdit'), kind: 'button', tint: 'blue' }], [{ sym: 'H1', name: t('alarm', 'alarm'), kind: 'lamp', tint: 'red' }]),
  pal: ['no', 'nc', 'coil', 'set', 'reset'],
  goals: [
    { label: t('P1 on for a moment: H1 lights and stays lit.', 'P1 na okamžik sepne: H1 se rozsvítí a svítí dál.'), met: (rig) => { const r = rig().wait(200); return !r.on(1) && r.tap('i1', 50).wait(3000).on(1); } },
    { label: t('Pressure fine again, S2 pressed: H1 goes dark.', 'Tlak už je v pořádku, stisk S2: H1 zhasne.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.tap('i2').wait(500).on(1); } },
    { label: t('S2 pressed while P1 is still on: H1 stays lit, without a flicker.', 'Stisk S2, když je P1 pořád sepnutý: H1 svítí dál, ani neblikne.'), met: (rig) => { const r = rig().set('i1', 1).wait(200); return r.on(1) && r.set('i2', 1).always((x) => near(x, 1, true), 300) && r.set('i2', 0).always((x) => near(x, 1, true), 300) && r.set('i1', 0).always((x) => near(x, 1, true), 300); } },
  ],
  solve: 'DI2 = R:DO1\nDI1 = S:DO1',
};

/* ------------------------------------------------------------------ PLC-0-7 */

const toggle: PlcChallengeDef = {
  id: 'plc-toggle',
  title: t('One button, on and off', 'Jedno tlačítko, zapnout i vypnout'),
  brief: t('A single button S1 (DI1) for the light H1 (DO1): the first press switches it on, the next one off, and so on. However long you hold it, one press counts once.', 'Jediné tlačítko S1 (DI1) pro světlo H1 (DO1): první stisk ho zapne, další vypne a tak dál. Ať držíš, jak dlouho chceš, jeden stisk platí jednou.'),
  success: t('One scan long, and it is enough: the edge turns a press into an event.', 'Trvá jediný cyklus, a stačí to: hrana udělá ze stisku událost.'),
  knowledge: [K_EDGE, K_SCAN, K_ANDOR],
  plant: panel('panel-toggle', t('Control panel', 'Ovládací panel'), [{ sym: 'S1', name: t('on / off', 'zap. / vyp.'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('light', 'světlo'), kind: 'lamp', tint: 'yellow' }]),
  pal: MORE,
  mem: true,
  goals: [
    { label: t('First press: H1 lights, and stays lit after you let go.', 'První stisk: H1 se rozsvítí a svítí i po puštění.'), met: (rig) => { const r = rig().wait(100); return !r.on(1) && r.tap('i1').wait(500).on(1); } },
    { label: t('Second press: H1 goes dark and stays dark.', 'Druhý stisk: H1 zhasne a zůstane zhasnutá.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.tap('i1').wait(500).on(1); } },
    { label: t('Held for three seconds: it changes once, not again and again.', 'Držíš tři sekundy: změní se jednou, ne pořád dokola.'), met: (rig) => { const r = rig().set('i1', 1).wait(50); return r.on(1) && r.always((x) => x.on(1), 3000) && r.set('i1', 0).always((x) => x.on(1), 200); } },
    { label: t('Nine presses in a row end with the light on, whatever their length.', 'Devět stisků za sebou, ať jsou jakkoli dlouhé, skončí se světlem zapnutým.'), met: (rig) => { const r = rig(); for (let i = 0; i < 9; i++) r.tap('i1', 50 + i * 30); return r.on(1); } },
  ],
  solve: '^DI1 = M1\n(M1 !DO1 | !M1 DO1) = DO1',
};

/* ------------------------------------------------------------------ PLC-1: timers */

const TIMED: ElType[] = [...MORE, 'ton'];

const startWarning: PlcChallengeDef = {
  id: 'plc-start-warning',
  title: t('Warn before it moves', 'Varuj, než se pohne'),
  brief: t('The conveyor K1 (DO1) must not start without a warning. Switch S1 (DI1) to I: the horn H2 (DO2) sounds at once, and after 3 seconds it falls silent and the conveyor starts. S1 at 0 stops everything at once.', 'Dopravník K1 (DO1) se nesmí rozjet bez varování. Přepni S1 (DI1) do I: hned se rozezní houkačka H2 (DO2), po 3 sekundách ztichne a dopravník se rozjede. S1 v poloze 0 hned všechno zastaví.'),
  success: t('Three seconds to pull your hand away. Long conveyors really do this.', 'Tři sekundy na to, abys stihl ucuknout. Dlouhé dopravníky to opravdu dělají.'),
  knowledge: [K_TON, K_SCAN],
  plant: panel('panel-warning', t('Conveyor', 'Dopravník'), [{ sym: 'S1', name: t('conveyor', 'dopravník'), kind: 'switch' }], [{ sym: 'K1', name: t('conveyor', 'dopravník'), kind: 'motor' }, { sym: 'H2', name: t('horn', 'houkačka'), kind: 'horn' }]),
  pal: TIMED,
  mem: true,
  goals: [
    { label: t('S1 to I: the horn sounds at once, the conveyor waits.', 'S1 do I: houkačka houká hned, dopravník čeká.'), met: (rig) => { const r = rig().wait(100); return !r.on(1) && !r.on(2) && r.set('i1', 1).wait(50).on(2) && !r.on(1) && r.always((x) => x.on(2) && !x.on(1), 2700); } },
    { label: t('After 3 s the conveyor runs and the horn is silent.', 'Po 3 s dopravník běží a houkačka mlčí.'), met: (rig) => { const r = rig().set('i1', 1).wait(3200); return r.on(1) && !r.on(2) && r.always((x) => x.on(1) && !x.on(2), 5000); } },
    { label: t('S1 back at 0, early or late: both stop, and the next start warns for the full 3 s again.', 'S1 zpátky na 0, brzy nebo pozdě: obojí skončí a další start zase varuje celé 3 s.'), met: (rig) => [1500, 4000].every((ms) => { const r = rig().set('i1', 1).wait(ms); const ran = r.on(1) || r.on(2); r.set('i1', 0).wait(50); return ran && r.always((x) => !x.on(1) && !x.on(2), 3000) && r.set('i1', 1).wait(20).always((x) => x.on(2) && !x.on(1), 2700) && r.wait(500).on(1); }) },
  ],
  solve: 'DI1 TON:T1:3000 = DO1\nDI1 !DO1 = DO2',
};

const stairs: PlcChallengeDef = {
  id: 'plc-stairs',
  title: t('Stairwell light', 'Světlo na schodišti'),
  brief: t('A button on each floor, S1 (DI1) and S2 (DI2). A press on either lights H1 (DO1) at once; it goes out by itself 5 seconds after the button is let go. A new press meanwhile starts the 5 seconds over.', 'Na každém patře je tlačítko, S1 (DI1) a S2 (DI2). Stisk kteréhokoli hned rozsvítí H1 (DO1); to samo zhasne 5 sekund po puštění tlačítka. Nový stisk mezitím začne 5 sekund znovu.'),
  success: t('One TOF does what a whole staircase timer used to.', 'Jediný TOF udělá to, na co dřív byl celý schodišťový automat.'),
  knowledge: [K_TOF, K_TON],
  plant: panel('panel-stairs', t('Stairwell', 'Schodiště'), [{ sym: 'S1', name: t('ground floor', 'přízemí'), kind: 'button', tint: 'white' }, { sym: 'S2', name: t('first floor', '1. patro'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('light', 'světlo'), kind: 'lamp', tint: 'yellow' }]),
  pal: [...TIMED, 'tof'],
  mem: true,
  goals: [
    { label: t('Either button lights H1 at once.', 'H1 se hned rozsvítí kterýmkoli tlačítkem.'), met: (rig) => ['i1', 'i2'].every((k) => { const r = rig().wait(100); return !r.on(1) && r.set(k, 1).wait(30).on(1); }) },
    { label: t('It stays lit for 5 s after you let go, then goes out.', 'Po puštění svítí ještě 5 s, pak zhasne.'), met: (rig) => ['i1', 'i2'].every((k) => { const r = rig().set(k, 1).wait(1000).set(k, 0); return r.wait(10).always((x) => x.on(1), 4700) && !r.wait(500).on(1) && !r.wait(3000).on(1); }) },
    { label: t('A press at 4 s starts the time over.', 'Stisk ve 4. sekundě začne čas znovu.'), met: (rig) => { const r = rig().tap('i1').wait(4000); return r.on(1) && r.tap('i2').always((x) => x.on(1), 4600) && !r.wait(700).on(1); } },
  ],
  solve: '(DI1 | DI2) TOF:T1:5000 = DO1',
};

/** On and off times of an output while the machine runs for some seconds (whole ones only). */
export function pulses(r: Rig, n: number, ms: number): { on: number[]; off: number[] } {
  const res = { on: [] as number[], off: [] as number[] };
  let was = r.on(n);
  let since: number | null = null;
  const end = r.now + ms;
  while (r.now < end) {
    r.tick();
    if (r.on(n) === was) continue;
    if (since !== null) res[was ? 'on' : 'off'].push(r.now - since);
    since = r.now;
    was = r.on(n);
  }
  return res;
}
/** Blinks half a second on, half a second off. */
export const blinks = (r: Rig, n: number): boolean => {
  const p = pulses(r, n, 8000);
  return p.on.length >= 6 && p.off.length >= 6 && [...p.on, ...p.off].every((x) => x >= 420 && x <= 580);
};

const blink: PlcChallengeDef = {
  id: 'plc-blink',
  title: t('Blinker', 'Blikač'),
  brief: t('While S1 (DI1) is at I, the beacon H1 (DO1) blinks: half a second on, half a second off. At 0 it is dark. Two timers can keep each other going.', 'Dokud je S1 (DI1) v poloze I, bliká maják H1 (DO1): půl sekundy svítí, půl sekundy ne. V poloze 0 nesvítí. Dva časovače se umí navzájem popohánět.'),
  success: t('A 555 in two rungs, and to change its pace you type a number.', 'Časovač 555 ve dvou příčkách, a když chceš jiné tempo, napíšeš jiné číslo.'),
  knowledge: [K_BLINK, K_TON, K_SCAN],
  plant: panel('panel-blink', t('Beacon', 'Maják'), [{ sym: 'S1', name: t('beacon', 'maják'), kind: 'switch' }], [{ sym: 'H1', name: t('beacon', 'maják'), kind: 'lamp', tint: 'yellow' }]),
  pal: [...TIMED, 'tof'],
  mem: true,
  goals: [
    { label: t('S1 at I: 0.5 s on, 0.5 s off, over and over.', 'S1 v poloze I: 0.5 s svítí, 0.5 s ne, pořád dokola.'), met: (rig) => blinks(rig().set('i1', 1), 1) },
    { label: t('S1 at 0: dark, and it stays dark.', 'S1 v poloze 0: nesvítí a zůstane tak.'), met: (rig) => { const a = rig(); if (!a.always((x) => !x.on(1), 2000)) return false; const r = rig().set('i1', 1); return r.until((x) => x.on(1), 3000) && r.set('i1', 0).wait(600).always((x) => !x.on(1), 3000); } },
  ],
  solve: 'DI1 !T2.Q TON:T1:500 =\nT1.Q TON:T2:500 =\nT1.Q = DO1',
};

/* ------------------------------------------------------------------ PLC-2: counters */

const COUNTED: ElType[] = [...TIMED, 'tof', 'ctu'];
const boxFull = (r: Rig): boolean => r.until((x) => !x.on(1), 12000) && r.wait(600).on(2);

const boxes: PlcChallengeDef = {
  id: 'plc-boxes',
  title: t('Five to a box', 'Pět do krabice'),
  brief: t('START S1 (DI1) runs the belt M1 (DO1), STOP S2 (DI2, NC) stops it. Every part that falls into the box passes the light barrier B1 (DI3). With the fifth the belt stops by itself and H1 (DO2) says BOX FULL. NEW BOX S4 (DI4) clears the count; START then goes on.', 'START S1 (DI1) rozjede pás M1 (DO1), STOP S2 (DI2, NC) ho zastaví. Každý díl, který padá do krabice, projde světelnou závorou B1 (DI3). S pátým se pás sám zastaví a H1 (DO2) hlásí PLNÁ KRABICE. NOVÁ KRABICE S4 (DI4) vynuluje počet; START pak pokračuje.'),
  success: t('The counter counts edges, the reset starts the next box, and nobody counts by hand any more.', 'Čítač počítá hrany, nulování začne další krabici a nikdo už nic nepočítá ručně.'),
  knowledge: [K_CTU, K_STOPNC],
  plant: belt('belt'),
  pal: COUNTED,
  mem: true,
  goals: [
    { label: t('START and STOP work as before.', 'START a STOP fungují jako dřív.'), met: (rig) => { const r = rig().wait(100); return !r.on(1) && r.tap('s1').wait(1500).on(1) && !r.tap('s2').on(1) && !r.wait(1000).on(1); } },
    { label: t('The belt stops with exactly 5 parts in the box, and H1 lights.', 'Pás se zastaví přesně s 5 díly v krabici a H1 svítí.'), met: (rig) => { const r = rig().wait(50); if (r.on(2)) return false; r.tap('s1'); return boxFull(r) && r.m.box === 5 && r.wait(3000).m.box === 5; } },
    { label: t('Full: START does nothing until the box is changed.', 'Plná krabice: START nic neudělá, dokud ji nevyměníš.'), met: (rig) => { const r = rig().tap('s1'); return boxFull(r) && !r.tap('s1').wait(500).on(1); } },
    { label: t('NEW BOX puts H1 out, START goes on, and the next box gets 5 as well.', 'NOVÁ KRABICE zhasne H1, START pokračuje a další krabice dostane taky 5.'), met: (rig) => { const r = rig().tap('s1'); if (!boxFull(r)) return false; r.tap('s4'); if (r.on(2)) return false; if (!r.on(1)) r.tap('s1'); return r.on(1) && boxFull(r) && r.m.box === 5; } },
  ],
  solve: '(DI1 | DO1) DI2 !C1.Q = DO1\nDI3 CTU:C1:5:DI4 = DO2',
};

const arrive = (r: Rig): Rig => r.set('in', 1).wait(1700);
const leave = (r: Rig): Rig => r.set('out', 1).wait(1700);

const parking: PlcChallengeDef = {
  id: 'plc-car-park',
  title: t('Car park for four', 'Parkoviště pro čtyři'),
  brief: t('A loop in the road at the way in (B1, DI1) and one at the way out (B2, DI2) notice every car. There are 4 places: with 4 cars inside the red light H1 (DO1) says FULL, otherwise the green H2 (DO2) says FREE. The key switch S3 (DI3) sets the count to zero when the place is empty.', 'Smyčka ve vozovce na vjezdu (B1, DI1) a na výjezdu (B2, DI2) zaznamená každé auto. Jsou tu 4 místa: se 4 auty uvnitř hlásí červená H1 (DO1) PLNO, jinak zelená H2 (DO2) VOLNO. Klíčový spínač S3 (DI3) vynuluje počet, když je prázdno.'),
  success: t('Up for every car in, down for every car out: the number in C1 is the car park.', 'Nahoru za každé auto dovnitř, dolů za každé ven: číslo v C1 je to parkoviště.'),
  knowledge: [K_CTUD, K_CTU],
  plant: carPark('car-park'),
  pal: [...COUNTED, 'ctud'],
  mem: true,
  goals: [
    { label: t('Up to 3 cars inside: green, not red.', 'Do 3 aut uvnitř: zelená, ne červená.'), met: (rig) => { const r = rig().wait(50); for (let i = 0; i < 4; i++) { if (r.on(1) || !r.on(2)) return false; if (i < 3) arrive(r); } return r.m.cars === 3; } },
    { label: t('The fourth car: red, not green, and the fifth waits outside.', 'Čtvrté auto: červená, ne zelená, a páté čeká venku.'), met: (rig) => { const r = rig(); for (let i = 0; i < 4; i++) arrive(r); return r.on(1) && !r.on(2) && arrive(r).wait(2000).m.cars === 4 && !r.fault; } },
    { label: t('One leaves: green again, room for one more, then red.', 'Jedno odjede: zase zelená, místo pro jedno, pak červená.'), met: (rig) => { const r = rig(); for (let i = 0; i < 4; i++) arrive(r); if (!r.on(1)) return false; leave(r); if (r.on(1) || !r.on(2)) return false; arrive(r); return r.on(1) && !r.on(2) && r.m.cars === 4; } },
    { label: t('S3 clears the count: then 4 cars fit again.', 'S3 vynuluje počet: pak se zase vejdou 4 auta.'), met: (rig) => { const r = rig(); arrive(arrive(r)); r.set('cars', 0).tap('s3'); for (let i = 0; i < 4; i++) { if (r.on(1)) return false; arrive(r); } return r.on(1) && r.m.cars === 4; } },
  ],
  solve: 'DI1 CTUD:C1:4:DI3:DI2 = DO1\n!DO1 = DO2',
};

export const PLC_LEVELS: PlcChallengeDef[] = [firstRung, andOr, startStop, gateDef, alarm, toggle, startWarning, stairs, blink, boxes, parking];
export const PLC_CHALLENGES: Record<string, PlcChallengeDef> = Object.fromEntries(PLC_LEVELS.map((d) => [d.id, d]));

/* ------------------------------------------------------------------ the free workshop */

export const PLC_SANDBOX_ID = 'plc-sandbox';

/** Everything the finished levels have handed out: elements in palette order, and whether memory bits are known. */
export function plcKit(completed: (id: string) => boolean): { pal: ElType[]; mem: boolean } {
  const done = PLC_LEVELS.filter((d) => completed(d.id));
  const met = new Set(done.flatMap((d) => d.pal));
  return { pal: (['no', 'nc', 'p', 'n', 'coil', 'set', 'reset', 'ton', 'tof', 'ctu', 'ctud'] as ElType[]).filter((x) => met.has(x)), mem: done.some((d) => d.mem) };
}

/** The machines the free workshop can be wired to. */
export const FREE_PLANTS: Plant[] = [
  panel('free-panel', t('Control panel', 'Ovládací panel'), [{ sym: 'S1', name: 'START', kind: 'button' }, { sym: 'S2', name: 'STOP', kind: 'button', nc: true }, { sym: 'S3', name: t('button', 'tlačítko'), kind: 'button', tint: 'blue' }, { sym: 'S4', name: t('switch', 'přepínač'), kind: 'switch' }], [{ sym: 'K1', name: t('motor', 'motor'), kind: 'motor' }, { sym: 'H2', name: t('green', 'zelená'), kind: 'lamp' }, { sym: 'H3', name: t('red', 'červená'), kind: 'lamp', tint: 'red' }, { sym: 'H4', name: t('horn', 'houkačka'), kind: 'horn' }]), // i18n-ignore (START, STOP)
  gate('gate'),
  tank('tank'),
  belt('belt'),
  carPark('car-park'),
  trafficLight('traffic-light'),
];

export function plcSandbox(kit: { pal: ElType[]; mem: boolean }, plantId?: string): PlcChallengeDef {
  return {
    id: PLC_SANDBOX_ID,
    title: t('PLC Workshop', 'Dílna PLC'),
    brief: t('A Unipi Patron S107 and a machine of your choice: pick one above its picture. Program whatever you like with the elements you have met. Every machine keeps its own program.', 'Unipi Patron S107 a stroj podle tvého výběru: vyber si ho nad obrázkem. Naprogramuj, co chceš, prvky, které už znáš. Každý stroj si drží vlastní program.'),
    success: '',
    knowledge: [K_LADDER, K_SCAN, K_ANDOR, K_STOPNC, K_HOLD, K_LOCK, K_SR, K_EDGE, K_TON, K_TOF, K_BLINK, K_CTU, K_CTUD, K_SINK, K_LANG],
    plant: FREE_PLANTS.find((p) => p.id === plantId) ?? FREE_PLANTS[0],
    pal: kit.pal,
    mem: kit.mem,
    goals: [],
    solve: '',
  };
}

export const CARDS = { K_LADDER, K_SCAN, K_ANDOR, K_STOPNC, K_HOLD, K_LOCK, K_SR, K_EDGE, K_TON, K_TOF, K_BLINK, K_CTU, K_CTUD };
export { BASE, MORE, TIMED, COUNTED };
