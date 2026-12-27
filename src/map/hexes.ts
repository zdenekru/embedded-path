/**
 * The progress map. Main hexes sit on an axial hex grid (q, r), pointy-top, spread apart so that
 * small optional side hexes fit in the triangular gaps between them. Under them lie a few **big
 * hexes**, the worlds of the game (realms): Basic Electronics in the middle, the others around it.
 * Every world stands on its own: its first hex sits in its middle, open from the start, so a player
 * can begin with whichever world they like.
 */

import { t } from '../i18n';

/** A big hex under the map: one world of the game, with its own main hexes. */
export interface RealmDef {
  id: string;
  /** Unique code, like a main hex's; never reused. */
  code: string;
  title: string;
  blurb: string;
  /** Which side of Basic Electronics it lies on, 0–5 clockwise from the right. */
  dir?: number;
}

export const REALMS: RealmDef[] = [
  { id: 'basic', code: 'BE', title: t('Basic Electronics', 'Základy elektroniky'), blurb: t('From one LED to transistors and logic gates: the parts, the laws and the instruments everything else is built on.', 'Od jedné LED po tranzistory a logická hradla: součástky, zákony a přístroje, na kterých stojí všechno ostatní.') },
  { id: 'automation', code: 'AUT', title: t('Automation', 'Automatizace'), blurb: t('Machines that run themselves: control with relay logic, then with programmable logic controllers.', 'Stroje, které běží samy: řízení reléovou logikou, pak programovatelnými automaty.'), dir: 3 },
  { id: 'analog', code: 'AN', title: t('Analog Devices', 'Analogové obvody'), blurb: t('Amplify, compare, filter and shape signals: op-amps and their friends.', 'Zesiluj, porovnávej, filtruj a tvaruj signály: operační zesilovače a jejich přátelé.'), dir: 2 },
  { id: 'pcb', code: 'PCB', title: 'PCB', blurb: t('From the breadboard to a real board: lay out your schematic as copper tracks on a printed circuit board, then solder it together.', 'Z nepájivého pole na skutečnou desku: převeď schéma na měděné spoje na desce plošných spojů a pak ji zapájej.'), dir: 5 },
  { id: 'radio', code: 'RF', title: t('Radio & Electromagnetism', 'Rádio a elektromagnetismus'), blurb: t('Magnets, coils and waves: electromagnets and motors, then a radio that picks one station out of the air.', 'Magnety, cívky a vlny: elektromagnety a motory, pak rádio, které ze vzduchu vybere jednu stanici.'), dir: 0 },
  { id: 'iot', code: 'IOT', title: 'IoT', blurb: t('Chips that run your code and boards that sense, decide and talk: a microcontroller, Arduino, then the Wi-Fi ESP32.', 'Čipy, které spouštějí tvůj kód, a desky, které snímají, rozhodují a komunikují: mikrokontrolér, Arduino a pak ESP32 s Wi-Fi.'), dir: 1 },
];

export interface HexDef {
  id: string;
  /**
   * Short unique code shown with the title: 2–3 letters for a main hex (TR), the parent's code
   * and a number for a side hex (TR-1). Never reused or renumbered, so it can be quoted in notes.
   */
  code: string;
  q: number;
  r: number;
  title: string;
  blurb: string;
  /** All of these must be mastered before this hex is revealed. */
  requires: string[];
  /** Which development phase brings it to life. */
  phase: number;
  /** Challenge ids, in order; mastering the hex means completing them all. Empty: not built yet. */
  challenges: string[];
  /**
   * Side hexes only: the main hex they branch off. They are optional (never needed to progress,
   * worth bonus XP) and appear together with their parent.
   */
  parent?: string;
  /** Side hexes only: which gap around the parent, 0–5 clockwise from lower right. */
  slot?: number;
  /**
   * A test diamond: every main hex with challenges has one. Optional, 3–5 random questions on the
   * parent's theme (src/quiz/banks.ts); mastered only with every answer right.
   */
  quiz?: boolean;
  /** Test diamonds only: which edge of the parent it sits off, 0–5 clockwise from the right. */
  edge?: number;
  /**
   * Main hexes: the world (big hex) it lies in; default Basic Electronics. Its q, r count from
   * that world's middle (Basic Electronics keeps the original grid). Off-shoots follow their parent.
   */
  realm?: string;
}

const MAIN: HexDef[] = [
  {
    id: 'first-light',
    code: 'FL',
    q: 0,
    r: 0,
    title: t('First Light', 'První světlo'),
    blurb: t('Battery, resistor, LED. Build your first working circuit without burning anything.', 'Baterie, rezistor, LED. Postav svůj první fungující obvod a nic nespal.'),
    requires: [],
    phase: 1,
    challenges: ['first-light-led'],
  },
  { id: 'measuring', code: 'ME', q: -1, r: 1, title: t('Measuring', 'Měření'), blurb: t('Meet the multimeter: read voltage and current anywhere in a circuit.', 'Seznam se s multimetrem: změř napětí a proud kdekoli v obvodu.'), requires: ['first-light'], phase: 1, challenges: ['measure-battery', 'measure-drops', 'measure-current', 'mystery-resistors'] },
  { id: 'lab-supply', code: 'PSU', q: -2, r: 2, title: t('Lab Supply', 'Laboratorní zdroj'), blurb: t('The bench instrument that powers everything from here on: set any voltage, set a current limit, and learn what CV and CC mean.', 'Přístroj na stole, který odteď napájí všechno: nastav jakékoli napětí, nastav proudový limit a pochop, co znamená CV a CC.'), requires: ['measuring'], phase: 2, challenges: ['psu-set', 'psu-limit', 'psu-short', 'psu-knee', 'psu-lamp'] },
  { id: 'series-parallel', code: 'SP', q: 1, r: 0, title: t('Series & Parallel', 'Sériově a paralelně'), blurb: t('Several resistors and LEDs: predict how voltage and current split.', 'Víc rezistorů a LED: předpověz, jak se rozdělí napětí a proud.'), requires: ['first-light'], phase: 2, challenges: ['sp-series', 'sp-parallel', 'sp-led-chain', 'sp-three-leds'] },
  { id: 'switches', code: 'SW', q: 0, r: -1, title: t('Switches', 'Spínače'), blurb: t('Take control with switches and push buttons.', 'Převezmi řízení se spínači a tlačítky.'), requires: ['first-light'], phase: 2, challenges: ['sw-light', 'sw-doorbell', 'sw-either', 'sw-armed'] },
  { id: 'divider', code: 'VD', q: 0, r: 1, title: t('Voltage Divider', 'Dělič napětí'), blurb: t('Two resistors make any voltage you need. Then a potentiometer.', 'Dva rezistory vyrobí jakékoli napětí, které potřebuješ. Pak potenciometr.'), requires: ['measuring', 'series-parallel'], phase: 2, challenges: ['vd-half', 'vd-five', 'vd-pot'] },
  { id: 'oscilloscope', code: 'OSC', q: -1, r: 0, title: t('Oscilloscope', 'Osciloskop'), blurb: t('See voltage change in time: timebase, volts per division and the trigger, then measure period, frequency and peaks of real signals.', 'Uvidíš, jak se napětí mění v čase: časová základna, volty na dílek a spouštění, pak změříš periodu, kmitočet a špičky skutečných signálů.'), requires: ['measuring'], phase: 3, challenges: ['osc-first', 'osc-knobs', 'osc-measure'] },
  { id: 'va-curves', code: 'VA', q: -1, r: 2, title: t('V-A Curves', 'V-A charakteristiky'), blurb: t('V-A characteristics: plot current against voltage with a curve tracer. Why a resistor is a straight line and a diode bends.', 'V-A charakteristiky: vykresli proud v závislosti na napětí charakterografem. Proč je rezistor přímka a dioda se ohýbá.'), requires: ['measuring'], phase: 3, challenges: ['va-line', 'va-knee', 'va-add'] },
  { id: 'rlc', code: 'RLC', q: 0, r: 2, title: t('RLC Passives', 'Pasivní součástky RLC'), blurb: t('Resistors, capacitors and inductors: what each one resists or stores, and how charge drains away over time.', 'Rezistory, kondenzátory a cívky: čemu se která brání nebo co uchovává a jak náboj časem odtéká.'), requires: ['measuring', 'series-parallel'], phase: 3, challenges: ['rlc-store', 'rlc-fade', 'rlc-tau'] },
  { id: 'filters', code: 'FI', q: 1, r: 1, title: t('Filters', 'Filtry'), blurb: t('RC and RL low-pass and high-pass filters, cut-off frequency, then RLC resonance.', 'Dolní a horní propusti RC a RL, mezní kmitočet, pak rezonance RLC.'), requires: ['rlc', 'divider'], phase: 3, challenges: ['fi-lowpass', 'fi-cutoff', 'fi-highpass', 'fi-rl'] },
  { id: 'transformers', code: 'TF', q: 1, r: 2, title: t('Transformers', 'Transformátory'), blurb: t('Two coils on one iron core: AC in on one side, more or fewer volts out on the other, with no wire between them.', 'Dvě cívky na jednom železném jádru: na jedné straně střídavé napětí dovnitř, na druhé víc nebo míň voltů ven, a mezi nimi žádný drát.'), requires: ['rlc'], phase: 3, challenges: ['tf-down', 'tf-up', 'tf-phase', 'tf-dc'] },
  { id: 'switch-logic', code: 'SL', q: 1, r: -1, title: t('Switch Logic', 'Logika se spínači'), blurb: t('Logic before transistors: AND, OR and NOT from plain switches, wired in series, in parallel and as change-overs, with their truth tables.', 'Logika před tranzistory: AND, OR a NOT z obyčejných spínačů zapojených sériově, paralelně a jako přepínače, i s pravdivostními tabulkami.'), requires: ['switches'], phase: 2, challenges: ['sl-not', 'sl-nand', 'sl-combo'] },
  { id: 'diodes', code: 'DI', q: -1, r: -1, title: t('Diodes', 'Diody'), blurb: t('One-way valves for current: polarity, the forward drop, steering current and diode logic.', 'Jednosměrné ventily pro proud: polarita, úbytek v propustném směru, směrování proudu a diodová logika.'), requires: ['switches'], phase: 3, challenges: ['di-oneway', 'di-drop', 'di-steering', 'di-stack'] },
  { id: 'rectifiers', code: 'RE', q: -2, r: 0, title: t('Rectifiers', 'Usměrňovače'), blurb: t('Turn AC into DC: one diode, then four, then a capacitor to fill the gaps. Meet the oscilloscope.', 'Udělej ze střídavého stejnosměrné: jedna dioda, pak čtyři, pak kondenzátor, který vyplní mezery. Seznam se s osciloskopem.'), requires: ['diodes'], phase: 3, challenges: ['re-halfwave', 're-smooth', 're-load'] },
  { id: 'regulators', code: 'REG', q: -2, r: 1, title: t('Regulators', 'Stabilizátory'), blurb: t('A chip that holds 5 V whatever comes in: the LM7805, its headroom, and a real power supply from AC.', 'Čip, který drží 5 V, ať přijde cokoli: LM7805, jeho rezerva napětí a skutečný napájecí zdroj ze střídavého napětí.'), requires: ['rectifiers'], phase: 3, challenges: ['rg-five', 'rg-dropout', 'rg-mains'] },
  { id: 'transistors', code: 'TR', q: 0, r: -2, title: t('Transistors', 'Tranzistory'), blurb: t('A tiny current switches a big one.', 'Malinký proud spíná velký.'), requires: ['diodes'], phase: 4, challenges: ['tr-switch', 'tr-base', 'tr-gain', 'tr-not'] },
  { id: 'pnp', code: 'PNP', q: 1, r: -3, title: t('PNP Transistors', 'Tranzistory PNP'), blurb: t('The NPN’s mirror image: it switches the + side of a load, and pairs up with an NPN.', 'Zrcadlový obraz NPN: spíná plusovou stranu zátěže a tvoří pár s NPN.'), requires: ['transistors'], phase: 4, challenges: ['pnp-switch', 'pnp-volts', 'pnp-pair'] },
  { id: 'fet', code: 'FET', q: -1, r: -2, title: t('Unipolar Transistors', 'Unipolární tranzistory'), blurb: t('MOSFETs and JFETs: switched by a voltage on the gate instead of a current, so the gate takes almost nothing.', 'MOSFETy a JFETy: spíná je napětí na gate místo proudu, takže gate neodebírá skoro nic.'), requires: ['transistors'], phase: 4, challenges: ['fet-switch', 'fet-threshold', 'fet-high'] },
  { id: 'logic', code: 'LG', q: 1, r: -2, title: t('Logic Gates', 'Logická hradla'), blurb: t('AND, OR, NAND and NOR, built from transistors: inputs that take a trickle, an output that drives a load.', 'AND, OR, NAND a NOR z tranzistorů: vstupy, které odeberou jen kapku, a výstup, který utáhne zátěž.'), requires: ['transistors', 'switch-logic'], phase: 4, challenges: ['lg-and', 'lg-or', 'lg-nand', 'lg-nor'] },
  // Other worlds: each one's first hex sits in its middle (q = r = 0), open from the start.
  // Automation, opened by Relays.
  { id: 'terminals', code: 'TRM', realm: 'automation', q: 0, r: 0, title: t('Terminals & Wires', 'Svorky a vodiče'), blurb: t('Where every cabinet starts: terminal strips, wire colours and cross-sections, which breaker suits which load, what colour plus and minus have, and a multimeter to check it all.', 'Kde začíná každý rozvaděč: svorkovnice, barvy a průřezy vodičů, jaký jistič patří ke kterému spotřebiči, jakou barvu má plus a minus, a multimetr, kterým to všechno ověříš.'), requires: [], phase: 7, challenges: ['trm-terminal-strip', 'trm-thick-enough', 'trm-b-or-c', 'trm-dc-colours', 'trm-meter'] },
  { id: 'junctions', code: 'JCT', realm: 'automation', q: 0, r: 1, title: t('Junctions', 'Rozbočení'), blurb: t('One wire in, many out: comb bridges, 4-conductor terminal blocks, and the rail that shares PE.', 'Jeden vodič dovnitř, mnoho ven: hřebenové můstky, čtyřvodičové svorky a lišta, která rozvádí PE.'), requires: ['terminals'], phase: 7, challenges: ['trm-comb-bridge', 'jct-four-clamps', 'jct-more-ways', 'trm-plastic-case'] },
  { id: 'protection', code: 'PRT', realm: 'automation', q: -1, r: 1, title: t('Circuit Breakers', 'Jističe'), blurb: t('What trips and why: overloads and short circuits, the D curve for a hard inrush, breakers that trip in the right order, and the short-circuit current a breaker must be able to break.', 'Co vypadne a proč: přetížení a zkrat, charakteristika D na velký záběrový proud, jističe, které vypínají ve správném pořadí, a zkratový proud, který musí jistič umět vypnout.'), requires: ['terminals'], phase: 7, challenges: ['prt-overload', 'prt-d-curve', 'prt-selectivity', 'prt-breaking-capacity'] },
  { id: 'relay-logic', code: 'RLY', realm: 'automation', q: 1, r: 0, title: t('Relay Logic', 'Reléová logika'), blurb: t('Relay logic control: contacts and coils wired into interlocks, self-holding circuits and sequences, the way machines were run before chips.', 'Řízení reléovou logikou: kontakty a cívky zapojené do blokování, samodržných obvodů a sekvencí, tak jak se stroje řídily před čipy.'), requires: ['terminals'], phase: 7, challenges: ['rly-first-rail', 'rly-coil-contact', 'rly-signal-in', 'rly-three-phases'] },
  { id: 'plc', code: 'PLC', realm: 'automation', q: 1, r: -1, title: t('PLC Basics', 'Základy PLC'), blurb: t('A controller instead of a wall of relays: wire a Unipi Patron S107, inputs and outputs, then give it its first program and see in what order it works.', 'Automat místo stěny relé: zapoj Unipi Patron S107, vstupy i výstupy, pak mu dej první program a podívej se, v jakém pořadí pracuje.'), requires: ['relay-logic'], phase: 7, challenges: ['plc-wire', 'plc-two-io', 'plc-first-rung', 'plc-last-wins'] },
  { id: 'ladder-1', code: 'LDA', realm: 'automation', q: 1, r: -2, title: t('Ladder Logic 1', 'Žebříčková logika 1'), blurb: t('Contacts that decide and rungs that hold themselves: and, or, start and stop, and a gate whose two directions lock each other out.', 'Kontakty, které rozhodují, a příčky, které se samy drží: a, nebo, start a stop a vrata, jejichž dva směry se navzájem blokují.'), requires: ['plc'], phase: 7, challenges: ['plc-and-or', 'plc-start-stop', 'plc-two-stations', 'plc-gate'] },
  { id: 'ladder-2', code: 'LDB', realm: 'automation', q: 0, r: -2, title: t('Ladder Logic 2', 'Žebříčková logika 2'), blurb: t('Time and numbers in the ladder: on-delay and off-delay timers, counters that go up and down.', 'Čas a čísla v žebříčku: zpožděné zapnutí a vypnutí, čítače nahoru i dolů.'), requires: ['ladder-1'], phase: 7, challenges: ['plc-start-warning', 'plc-stairs', 'plc-boxes', 'plc-car-park'] },
  { id: 'structured-text', code: 'STA', realm: 'automation', q: -1, r: 0, title: t('Structured Text 1', 'Strukturovaný text 1'), blurb: t('The same controller, programmed in words: one line instead of a rung, AND, OR and NOT, IF, THEN and ELSE, and variables with names of your own.', 'Stejný automat, programovaný slovy: řádek místo příčky, AND, OR a NOT, IF, THEN a ELSE a proměnné, kterým dáš vlastní jména.'), requires: ['plc'], phase: 7, challenges: ['st-first', 'st-and-or', 'st-if', 'st-elsif', 'st-var'] },
  { id: 'structured-text-2', code: 'STB', realm: 'automation', q: -2, r: 0, title: t('Structured Text 2', 'Strukturovaný text 2'), blurb: t('Numbers, time and steps: count and compare, timers in text, and CASE, which turns a program into a sequence.', 'Čísla, čas a kroky: počítej a porovnávej, časovače v textu a CASE, který z programu udělá posloupnost.'), requires: ['structured-text'], phase: 7, challenges: ['st-count', 'st-ton', 'st-case', 'st-boxer'] },
  { id: 'structured-text-3', code: 'STC', realm: 'automation', q: -2, r: 1, title: t('Structured Text 3', 'Strukturovaný text 3'), blurb: t('Volts instead of yes and no: the analog input and output, a controller that holds a temperature, arrays, loops, and blocks you write yourself.', 'Volty místo ano a ne: analogový vstup a výstup, regulátor, který drží teplotu, pole, smyčky a bloky, které si napíšeš.'), requires: ['structured-text-2'], phase: 7, challenges: ['st-level', 'st-fan', 'st-oven', 'st-waves', 'st-motors'] },
  { id: 'function-blocks', code: 'FBA', realm: 'automation', q: 2, r: -1, title: t('Function Blocks 1', 'Funkční bloky 1'), blurb: t('The same controller, programmed as a drawing: gates as boxes, lines between them, and a line that runs back and remembers.', 'Stejný automat, programovaný jako výkres: hradla jako krabičky, mezi nimi čáry a čára, která vede zpátky a pamatuje si.'), requires: ['plc'], phase: 7, challenges: ['fbd-first', 'fbd-airlock', 'fbd-select', 'fbd-start-stop'] },
  { id: 'function-blocks-2', code: 'FBB', realm: 'automation', q: 2, r: 0, title: t('Function Blocks 2', 'Funkční bloky 2'), blurb: t('Boxes with a clock and a number inside: timers in a row, a pulse of the right length, and counters that go up and down.', 'Krabičky, ve kterých jsou hodiny a číslo: časovače za sebou, impulz správné délky a čítače nahoru i dolů.'), requires: ['function-blocks'], phase: 7, challenges: ['fbd-warning', 'fbd-run-on', 'fbd-pulse', 'fbd-boxes', 'fbd-buffer'] },
  { id: 'function-blocks-3', code: 'FBC', realm: 'automation', q: 1, r: 1, title: t('Function Blocks 3', 'Funkční bloky 3'), blurb: t('Lines that carry volts: compare them, choose, limit, do sums, and draw a controller the way engineers have for a hundred years.', 'Čáry, které nesou volty: porovnávej, vybírej, omezuj, počítej a nakresli regulátor tak, jak se kreslí už sto let.'), requires: ['function-blocks-2'], phase: 7, challenges: ['fbd-level', 'fbd-night', 'fbd-places', 'fbd-oven'] },
  { id: 'sensors', code: 'SNS', realm: 'automation', q: 0, r: 2, title: t('Sensors', 'Snímače'), blurb: t('How a machine knows where things are: limit switches, proximity and light-barrier sensors, and the signal each one gives.', 'Jak stroj ví, kde co je: koncové spínače, přibližovací snímače a světelné závory a signál, který každý z nich dává.'), requires: ['relay-logic'], phase: 7, challenges: ['sns-limit', 'sns-three-wire', 'sns-light'] },
  { id: 'modbus-tcp', code: 'MBT', realm: 'automation', q: -1, r: 2, title: t('Modbus TCP', 'Modbus TCP'), blurb: t('One network cable, a hundred values: addresses, registers, and how a line in a manual becomes a number you can trust.', 'Jeden síťový kabel, sto hodnot: adresy, registry a jak se z řádku v návodu stane číslo, kterému se dá věřit.'), requires: ['sensors'], phase: 7, challenges: ['mod-hello', 'mod-one-too-high', 'mod-three-registers', 'mod-open-valve', 'mod-pump-down'] },
  { id: 'motor-control', code: 'MTR', realm: 'automation', q: 0, r: -1, title: t('Motor Control', 'Řízení motorů'), blurb: t('Start, stop and protect a motor: contactors, overload relays and the classic start–stop circuit.', 'Rozběhni, zastav a ochraň motor: stykače, nadproudová relé a klasické zapojení start–stop.'), requires: ['plc'], phase: 7, challenges: ['mtr-dol', 'mtr-overload', 'mtr-two-places', 'mtr-plc-feedback'] },
  { id: 'pneumatics', code: 'PNU', realm: 'automation', q: 2, r: -2, title: t('Pneumatics', 'Pneumatika'), blurb: t('Compressed air does the pushing: valves switch it, cylinders move, and end-position sensors report back.', 'Práci odvede stlačený vzduch: ventily ho přepínají, válce se pohybují a snímače koncových poloh hlásí zpět.'), requires: ['plc'], phase: 7, challenges: ['pnu-first-air', 'pnu-double', 'pnu-speed', 'pnu-force', 'pnu-plc'] },
  { id: 'safety', code: 'SAF', realm: 'automation', q: -1, r: -1, title: t('Machine Safety', 'Bezpečnost strojů'), blurb: t('Machines that stop when they must: emergency stops, guard doors and circuits that fail safe.', 'Stroje, které se zastaví, když musí: nouzové zastavení, ochranné kryty a obvody, které při poruše přejdou do bezpečného stavu.'), requires: ['motor-control'], phase: 7, challenges: ['saf-broken-wire', 'saf-guard', 'saf-two-contactors', 'saf-plc-watch'] },
  // The outer ring: placed, not built yet.
  { id: 'modbus-rtu', code: 'RTU', realm: 'automation', q: -2, r: 2, title: t('Modbus RTU', 'Modbus RTU'), blurb: t('The same registers on two wires: RS-485, station numbers, baud rate and parity, and the resistor at each end of the line.', 'Stejné registry po dvou vodičích: RS-485, čísla stanic, rychlost a parita a odpor na každém konci vedení.'), requires: ['modbus-tcp'], phase: 7, challenges: [] },
  { id: 'hmi', code: 'HMI', realm: 'automation', q: -1, r: 3, title: 'HMI', blurb: t('The screen on the cabinet door: lights, buttons, numbers and alarms that read your PLC and tell people what the machine is doing.', 'Obrazovka na dveřích rozvaděče: kontrolky, tlačítka, čísla a alarmy, které čtou tvoje PLC a říkají lidem, co stroj právě dělá.'), requires: ['modbus-tcp'], phase: 7, challenges: [] },
  { id: 'analog-signals', code: 'ANS', realm: 'automation', q: 1, r: 2, title: t('Analog Signals', 'Analogové signály'), blurb: t('Pressure, level and temperature as a current: 4–20 mA, why zero is not zero, a broken wire that gives itself away, and scaling to real units.', 'Tlak, hladina a teplota jako proud: 4–20 mA, proč nula není nula, přerušený vodič, který se sám prozradí, a přepočet na skutečné jednotky.'), requires: ['sensors'], phase: 7, challenges: [] },
  { id: 'frequency-converter', code: 'VFD', realm: 'automation', q: -1, r: -2, title: t('Frequency Converter', 'Frekvenční měnič'), blurb: t('A motor at any speed: wire the converter, give it the motor’s nameplate, set its ramps, then drive it from a PLC.', 'Motor s libovolnými otáčkami: zapoj měnič, zadej mu štítek motoru, nastav rampy a pak ho řiď z PLC.'), requires: ['motor-control'], phase: 7, challenges: [] },
  { id: 'cabinet-design', code: 'CBD', realm: 'automation', q: -2, r: -1, title: t('Cabinet Design', 'Návrh rozvaděče'), blurb: t('From an empty sheet to a finished cabinet: add up the loads, choose the supply and the breakers, keep it cool, and draw it so that others can read it.', 'Od prázdného výkresu k hotovému rozvaděči: sečti spotřebiče, vyber zdroj a jističe, uhlídej teplotu a nakresli ho tak, aby se v něm vyznali i ostatní.'), requires: ['safety'], phase: 7, challenges: [] },
  { id: 'motion', code: 'MTN', realm: 'automation', q: 3, r: -2, title: t('Motion', 'Polohování'), blurb: t('A cylinder knows two ends, a drive stops anywhere: encoders, steppers and servos, finding home, and moving to an exact place.', 'Válec zná jen dva konce, pohon zastaví kdekoli: enkodéry, krokové motory a serva, hledání výchozí polohy a přejezd na přesné místo.'), requires: ['pneumatics'], phase: 7, challenges: [] },
  // Analog Devices, opened by Transistors.
  { id: 'op-amps', code: 'OPA', realm: 'analog', q: 0, r: 0, title: t('Op-Amps', 'Operační zesilovače'), blurb: t('The operational amplifier: two inputs, one output, a huge gain. Supplies, the output that cannot pass the rails, and the two golden rules.', 'Operační zesilovač: dva vstupy, jeden výstup, obrovské zesílení. Napájení, výstup, který nepřekročí napájecí napětí, a dvě zlatá pravidla.'), requires: [], phase: 7, challenges: [] },
  { id: 'comparators', code: 'CMP', realm: 'analog', q: -1, r: 0, title: t('Comparators', 'Komparátory'), blurb: t('An op-amp with no feedback: its output slams to one rail or the other as one input passes the other. Thresholds, light and temperature switches.', 'Operační zesilovač bez zpětné vazby: jeho výstup skočí k jednomu nebo druhému napájení, jakmile jeden vstup přeroste druhý. Prahy, spínače podle světla a teploty.'), requires: ['op-amps'], phase: 7, challenges: [] },
  { id: 'amplifiers', code: 'AMP', realm: 'analog', q: 1, r: 0, title: t('Amplifiers', 'Zesilovače'), blurb: t('Negative feedback tames the gain: inverting and non-inverting amplifiers, the gain set by two resistors.', 'Záporná zpětná vazba zkrotí zesílení: invertující a neinvertující zesilovače, zesílení nastavené dvěma rezistory.'), requires: ['op-amps'], phase: 7, challenges: [] },
  { id: 'op-amp-maths', code: 'MTH', realm: 'analog', q: 0, r: 1, title: t('Op-Amp Maths', 'Počítání s OZ'), blurb: t('Circuits that calculate: add voltages, subtract them, and integrate over time.', 'Obvody, které počítají: sčítají napětí, odčítají je a integrují v čase.'), requires: ['amplifiers'], phase: 7, challenges: [] },
  { id: 'active-filters', code: 'AF', realm: 'analog', q: 1, r: -1, title: t('Active Filters', 'Aktivní filtry'), blurb: t('Filters with gain and a sharp edge: an op-amp with resistors and capacitors, no coils needed.', 'Filtry se zesílením a ostrou hranou: operační zesilovač s rezistory a kondenzátory, cívky nejsou potřeba.'), requires: ['amplifiers'], phase: 7, challenges: [] },
  { id: 'oscillators', code: 'WAV', realm: 'analog', q: -1, r: 1, title: t('Oscillators', 'Oscilátory'), blurb: t('Feedback that never settles: square, triangle and sine waves from an op-amp, two resistors and a capacitor.', 'Zpětná vazba, která se nikdy neuklidní: obdélník, trojúhelník a sinus z operačního zesilovače, dvou rezistorů a kondenzátoru.'), requires: ['comparators'], phase: 7, challenges: [] },
  // PCB, opened by Measuring: the circuit leaves the breadboard.
  { id: 'first-lines', code: 'FLN', realm: 'pcb', q: 0, r: 0, title: t('First Lines', 'První spoje'), blurb: t('Your first printed circuit board, in a small KiCad-like editor: route copper tracks between pads, place parts yourself, meet surface-mount parts and the bottom layer.', 'Tvoje první deska plošných spojů v malém editoru podobném KiCadu: veď měděné spoje mezi ploškami, rozmísti součástky sám, seznam se se součástkami SMD a spodní vrstvou.'), requires: [], phase: 6, challenges: ['fln-first', 'fln-place', 'fln-smd', 'fln-sides'] },
  { id: 'zones', code: 'ZON', realm: 'pcb', q: 0, r: 1, title: t('Zones', 'Zóny'), blurb: t('Copper pours: fill a zone with ground, keep it clear of other nets, and never cut the plane in two.', 'Rozlitá měď: vyplň zónu zemí, drž ji stranou od ostatních sítí a nikdy nerozřízni plochu na dvě.'), requires: ['first-lines'], phase: 6, challenges: ['zon-pour', 'zon-below', 'zon-slot'] },
  { id: 'pcb-layout', code: 'LAY', realm: 'pcb', q: -1, r: 1, title: t('PCB Layout', 'Návrh DPS'), blurb: t('Turn a whole schematic into a board: footprints from the netlist, placement, track widths for the current, a chip and its decoupling capacitor.', 'Převeď celé schéma na desku: pouzdra z netlistu, rozmístění, šířky spojů podle proudu, čip a jeho blokovací kondenzátor.'), requires: ['zones'], phase: 6, challenges: ['lay-wide', 'lay-fan', 'lay-blink'] },
  { id: 'adv-zones', code: 'AZ', realm: 'pcb', q: -1, r: 0, title: t('Advanced Zones', 'Pokročilé zóny'), blurb: t('Pours the way KiCad does them: refill by hand before a stale pour shorts a track, several zones on one layer instead of power tracks, copper kept off the board edge, and ground on both sides.', 'Rozlitá měď tak, jak ji dělá KiCad: přelij ručně, než zastaralá zóna zkratuje spoj, několik zón v jedné vrstvě místo napájecích spojů, měď v bezpečné vzdálenosti od okraje desky a zem na obou stranách.'), requires: ['pcb-layout'], phase: 6, challenges: ['az-refill', 'az-planes', 'az-edge', 'az-both'] },
  { id: 'soldering', code: 'SLD', realm: 'pcb', q: 1, r: 0, title: t('Soldering', 'Pájení'), blurb: t('Build the board for real: a hot iron, solder that flows, and joints that hold.', 'Postav desku doopravdy: horká páječka, pájka, která teče, a spoje, které drží.'), requires: ['pcb-layout'], phase: 7, challenges: [] },
  // Radio & Electromagnetism, opened by Oscilloscope.
  { id: 'electromagnets', code: 'EM', realm: 'radio', q: 0, r: 0, title: t('Electromagnets', 'Elektromagnety'), blurb: t('A current makes a magnet: coils that pull, motors that spin, and generators that turn it around.', 'Proud vyrobí magnet: cívky, které přitahují, motory, které se točí, a generátory, které to obrátí.'), requires: [], phase: 7, challenges: [] },
  { id: 'am-radio', code: 'RAD', realm: 'radio', q: 1, r: -1, title: t('Radio', 'Rádio'), blurb: t('An antenna, a tuned circuit and a diode: hear a station from thin air.', 'Anténa, laděný obvod a dioda: uslyš stanici ze vzduchu.'), requires: ['electromagnets'], phase: 7, challenges: [] },
  { id: 'motors', code: 'MG', realm: 'radio', q: 1, r: 0, title: t('Motors & Generators', 'Motory a generátory'), blurb: t('A magnet and a coil make things spin, and spinning makes current: brushed motors, generators and the back-EMF between them.', 'Magnet a cívka roztočí hřídel a otáčení zase vyrobí proud: kartáčové motory, generátory a indukované napětí mezi nimi.'), requires: ['electromagnets'], phase: 7, challenges: [] },
  { id: 'antennas', code: 'ANT', realm: 'radio', q: 0, r: -1, title: t('Antennas', 'Antény'), blurb: t('A wire sized to the wave: wavelength, how long an antenna must be, and why it matters which way it points.', 'Drát šitý na míru vlně: vlnová délka, jak dlouhá musí anténa být a proč záleží na tom, kam míří.'), requires: ['am-radio'], phase: 7, challenges: [] },
  { id: 'modulation', code: 'MOD', realm: 'radio', q: -1, r: 0, title: t('Modulation', 'Modulace'), blurb: t('Put sound onto a carrier: change its strength (AM) or its frequency (FM), and get it back out.', 'Přenes zvuk na nosnou vlnu: měň její sílu (AM) nebo kmitočet (FM) a pak ho zase získej zpět.'), requires: ['am-radio'], phase: 7, challenges: [] },
  { id: 'transmitters', code: 'TX', realm: 'radio', q: -1, r: 1, title: t('Transmitters', 'Vysílače'), blurb: t('The other end of the link: an oscillator, a modulator and an antenna send your own signal out.', 'Druhý konec spojení: oscilátor, modulátor a anténa vyšlou do éteru tvůj vlastní signál.'), requires: ['modulation', 'antennas'], phase: 7, challenges: [] },
  // IoT, opened by Logic Gates: first a bare microcontroller, then boards built around one.
  { id: 'microcontroller', code: 'MCU', realm: 'iot', q: 0, r: 0, title: t('Microcontroller', 'Mikrokontrolér'), blurb: t('Power a small computer, plug in its cable and write what its pins do: blink an LED, ask a button, run a traffic light.', 'Napájej malý počítač, zapoj jeho kabel a napiš, co mají dělat jeho piny: blikej LED, zeptej se tlačítka, řiď semafor.'), requires: [], phase: 5, challenges: ['mcu-wake', 'mcu-blink', 'mcu-led', 'mcu-button', 'mcu-traffic'] },
  { id: 'arduino', code: 'ARD', realm: 'iot', q: 1, r: 0, title: t('Arduino', 'Arduino'), blurb: t('An emulated Arduino: write code, blink an LED, read buttons, dim with PWM, talk over serial.', 'Emulované Arduino: piš kód, blikej LED, čti tlačítka, stmívej pomocí PWM, komunikuj po sériové lince.'), requires: ['microcontroller'], phase: 7, challenges: [] },
  { id: 'esp32', code: 'ESP', realm: 'iot', q: 0, r: 1, title: 'ESP32', blurb: t('A faster board with Wi-Fi and Bluetooth: put your circuit on the network.', 'Rychlejší deska s Wi-Fi a Bluetooth: připoj svůj obvod do sítě.'), requires: ['arduino'], phase: 7, challenges: [] },
  { id: 'buses', code: 'BUS', realm: 'iot', q: 1, r: -1, title: t('Buses', 'Sběrnice'), blurb: t('Chips talking to chips over a few shared wires: I²C with addresses, SPI with a select line for each.', 'Čipy, které si povídají po několika společných vodičích: I²C s adresami, SPI se samostatným výběrovým vodičem pro každý čip.'), requires: ['arduino'], phase: 7, challenges: [] },
  { id: 'displays', code: 'DSP', realm: 'iot', q: 0, r: -1, title: t('Displays', 'Displeje'), blurb: t('Show what your code knows: segment displays, character LCDs and small graphic screens.', 'Ukaž, co tvůj kód ví: segmentovky, znakové LCD a malé grafické displeje.'), requires: ['buses'], phase: 7, challenges: [] },
  { id: 'networking', code: 'NET', realm: 'iot', q: -1, r: 1, title: t('Networking', 'Sítě'), blurb: t('From one board to the internet: Wi-Fi, HTTP and MQTT, so devices report data and take commands.', 'Z jedné desky až do internetu: Wi-Fi, HTTP a MQTT, aby zařízení posílala data a přijímala příkazy.'), requires: ['esp32'], phase: 7, challenges: [] },
];

/** Side hexes: [parent, slot, id, code, title, blurb, challenges]. Slots are chosen so no two share a gap or sit on a trace. */
const SIDES: [string, number, string, string, string, string, string[]?][] = [
  ['first-light', 2, 'led-colours', 'FL-1', t('LED Colours', 'Barvy LED'), t('Red, yellow, green and blue LEDs need different voltages: on 5 V, pick a resistor for each.', 'Červená, žlutá, zelená a modrá LED potřebují různá napětí: na 5 V vyber rezistor pro každou.'), ['lc-rainbow', 'lc-traffic']],
  ['first-light', 3, 'rgb-led', 'FL-2', 'RGB LED', t('Three LEDs in one package: mix any colour.', 'Tři LED v jednom pouzdře: namíchej jakoukoli barvu.'), ['rgb-white', 'rgb-mix']],
  ['measuring', 3, 'continuity', 'ME-1', t('Continuity', 'Prozvánění'), t('Beep out broken wires and find hidden shorts.', 'Prozvoň přerušené dráty a najdi skryté zkraty.'), ['ct-broken-wire', 'ct-hidden-short']],
  ['measuring', 1, 'power', 'ME-2', t('Power', 'Výkon'), t('Volts times amps: how many watts does each part turn into heat?', 'Volty krát ampéry: kolik wattů promění každá součástka v teplo?'), ['pw-heat', 'pw-share']],
  ['series-parallel', 3, 'kirchhoff', 'SP-1', t('Kirchhoff', 'Kirchhoffovy zákony'), t('Currents into a node equal currents out; voltages round a loop add to zero.', 'Proudy do uzlu se rovnají proudům z uzlu; napětí ve smyčce dají v součtu nulu.'), ['kc-node', 'kc-loop']],
  ['series-parallel', 4, 'e-series', 'SP-2', t('E-Series', 'Řady E'), t('Why resistors come in 10, 12, 15, 18, 22… and how to build the values in between.', 'Proč se rezistory vyrábějí v hodnotách 10, 12, 15, 18, 22… a jak poskládat hodnoty mezi nimi.'), ['es-build', 'es-led']],
  ['switches', 0, 'changeover', 'SW-1', t('Change-over', 'Přepínač'), t('Switches with three legs: choose between two circuits, or a two-way staircase light.', 'Spínače se třemi vývody: vyber mezi dvěma obvody nebo zapoj schodišťové světlo ovládané ze dvou míst.'), ['co-choose', 'co-stairs']],
  ['switches', 2, 'relays', 'SW-2', t('Relays', 'Relé'), t('A switch flipped by an electromagnet: click, then make it hold itself.', 'Spínač přepínaný elektromagnetem: cvak, a pak ať se drží sám.'), ['rl-click', 'rl-latch']],
  ['divider', 3, 'light-sensor', 'VD-1', t('Light Sensor', 'Senzor světla'), t('A light-dependent resistor in a divider: voltage that follows the light.', 'Fotorezistor v děliči: napětí, které sleduje světlo.'), ['ls-dark', 'ls-dusk']],
  ['divider', 4, 'loading', 'VD-2', t('Loading', 'Zatížení'), t('Why a divider’s voltage sags when you connect something to it.', 'Proč napětí děliče klesne, když k němu něco připojíš.'), ['ld-sag', 'ld-stiff']],
  ['va-curves', 0, 'lamp-curve', 'VA-1', t('Lamp Curve', 'Charakteristika žárovky'), t('A light bulb is not a resistor: its resistance rises as it heats up.', 'Žárovka není rezistor: její odpor roste, jak se zahřívá.'), ['lp-curve', 'lp-pair']],
  ['va-curves', 1, 'load-line', 'VA-2', t('Load Line', 'Zatěžovací přímka'), t('Find the operating point where a part’s curve meets the circuit’s line.', 'Najdi pracovní bod, kde se charakteristika součástky potká s přímkou obvodu.'), ['ll-meet', 'll-pick']],
  ['diodes', 1, 'zener', 'DI-1', t('Zener', 'Zenerova dioda'), t('A diode that breaks down on purpose: a simple voltage regulator.', 'Dioda, která se schválně prorazí: jednoduchý stabilizátor napětí.'), ['zn-reg', 'zn-load']],
  ['diodes', 5, 'diode-logic', 'DI-2', t('Diode Logic', 'Diodová logika'), t('Gates without transistors: diodes and a resistor make AND.', 'Hradla bez tranzistorů: diody a rezistor udělají AND.'), ['dl-and']],
  ['rectifiers', 0, 'bridge', 'RE-1', t('Bridge', 'Můstek'), t('Four diodes turn both halves of AC into DC, and any battery the right way round.', 'Čtyři diody udělají z obou půlvln střídavého napětí stejnosměrné a jakoukoli baterii otočí správně.'), ['br-full', 'br-polarity']],
  ['rectifiers', 1, 'bench-supply', 'RE-2', t('Zener Supply', 'Zdroj se Zenerovou diodou'), t('Bridge, capacitor and zener: a steady 5.1 V from AC.', 'Můstek, kondenzátor a Zenerova dioda: stálých 5.1 V ze střídavého napětí.'), ['bs-five']],
  ['rectifiers', 3, 'doubler', 'RE-3', t('Voltage Doubler', 'Zdvojovač napětí'), t('Two diodes and two capacitors stack up twice the peak.', 'Dvě diody a dva kondenzátory naskládají dvojnásobek špičky.')],
  ['op-amps', 0, 'rail-to-rail', 'OPA-1', t('Rail to Rail', 'Rail-to-rail'), t('How close the output gets to the supply rails, and why single-supply op-amps care.', 'Jak blízko se výstup dostane k napájecímu napětí a proč na tom záleží OZ s jednoduchým napájením.')],
  ['op-amps', 1, 'opamp-specs', 'OPA-2', t('Datasheet Specs', 'Parametry z katalogového listu'), t('Offset voltage, bias current, slew rate: what the numbers in an op-amp datasheet mean.', 'Napěťová nesymetrie, vstupní klidový proud, rychlost přeběhu: co znamenají čísla v katalogovém listu OZ.')],
  ['comparators', 5, 'hysteresis', 'CMP-1', t('Hysteresis', 'Hystereze'), t('The Schmitt trigger: two thresholds, so a slow or noisy input switches cleanly once.', 'Schmittův klopný obvod: dva prahy, takže pomalý nebo zašuměný vstup přepne čistě a jen jednou.')],
  ['comparators', 4, 'window-comparator', 'CMP-2', t('Window Comparator', 'Okénkový komparátor'), t('Two comparators: is the voltage inside the window, too low or too high?', 'Dva komparátory: je napětí uvnitř okénka, příliš nízko, nebo příliš vysoko?')],
  ['amplifiers', 3, 'follower', 'AMP-1', t('Voltage Follower', 'Napěťový sledovač'), t('Gain of one, yet so useful: a buffer that copies a voltage without loading it.', 'Zesílení jedna, a přece tak užitečný: oddělovač, který zkopíruje napětí, aniž by ho zatížil.')],
  ['amplifiers', 4, 'gain-bandwidth', 'AMP-2', t('Gain-Bandwidth', 'Zesílení a šířka pásma'), t('More gain, less bandwidth: why an amplifier runs out of speed.', 'Víc zesílení, užší pásmo: proč zesilovači dojde rychlost.')],
  ['op-amp-maths', 5, 'integrator', 'MTH-1', t('Integrator', 'Integrátor'), t('A capacitor in the feedback: the output ramps for as long as the input stays.', 'Kondenzátor ve zpětné vazbě: výstup stoupá tak dlouho, dokud vstup trvá.')],
  ['op-amp-maths', 2, 'difference-amp', 'MTH-2', t('Difference Amplifier', 'Rozdílový zesilovač'), t('Subtract one voltage from another, and reject what both have in common.', 'Odečti jedno napětí od druhého a potlač to, co mají obě společné.')],
  ['active-filters', 2, 'sallen-key', 'AF-1', t('Sallen-Key', 'Sallen-Key'), t('The classic two-pole active low-pass and high-pass filter.', 'Klasická aktivní dolní a horní propust druhého řádu.')],
  ['active-filters', 3, 'band-pass', 'AF-2', t('Band-Pass', 'Pásmová propust'), t('Let one band of frequencies through: a tone picker.', 'Propusť jen jedno pásmo kmitočtů: vybírač tónů.')],
  ['oscillators', 4, 'relaxation', 'WAV-1', t('Square & Triangle', 'Obdélník a trojúhelník'), t('A Schmitt trigger and an integrator in a loop: a function generator.', 'Schmittův klopný obvod a integrátor ve smyčce: funkční generátor.')],
  ['oscillators', 3, 'wien-bridge', 'WAV-2', t('Wien Bridge', 'Wienův můstek'), t('A sine wave from feedback that is just strong enough, and how to keep it that way.', 'Sinusovka ze zpětné vazby, která je tak akorát silná, a jak ji takovou udržet.')],
  ['lab-supply', 0, 'dual-supply', 'PSU-1', t('Dual Supply', 'Symetrické napájení'), t('Two outputs in series: +9 V, 0 V and −9 V, the split supply op-amps want.', 'Dva výstupy do série: +9 V, 0 V a −9 V, souměrné napájení, které chtějí operační zesilovače.')],
  ['lab-supply', 1, 'build-supply', 'PSU-2', t('Build Your Own', 'Postav si vlastní'), t('An LM317 for the voltage and a second one as a current limiter: a lab supply on the breadboard.', 'Jeden LM317 na napětí a druhý jako omezovač proudu: laboratorní zdroj na nepájivém poli.')],
  ['regulators', 0, 'adjustable', 'REG-1', 'LM317', t('The adjustable regulator: two resistors set any voltage from 1.25 V up.', 'Nastavitelný stabilizátor: dva rezistory nastaví jakékoli napětí od 1.25 V výš.'), ['adj-set', 'adj-knob']],
  ['regulators', 1, 'reg-heat', 'REG-2', t('Heat', 'Teplo'), t('Where the extra volts go: watts, heatsinks, thermal shutdown and efficiency.', 'Kam se poděje přebytečné napětí: watty, chladiče, tepelná ochrana a účinnost.'), ['heat-sink', 'heat-watts']],
  ['diodes', 2, 'flyback', 'DI-3', t('Flyback', 'Ochranná dioda'), t('Catch a relay coil’s kick on the scope, then tame it with one diode.', 'Zachyť na osciloskopu napěťový ráz cívky relé a pak ho zkroť jednou diodou.'), ['fb-kick']],
  ['rlc', 5, 'cap-types', 'RLC-1', t('Cap Types', 'Typy kondenzátorů'), t('Ceramic, film, electrolytic: which one where, and the voltage each one stands.', 'Keramický, fóliový, elektrolytický: který kam a jaké napětí který vydrží.'), ['ct-rating']],
  ['rlc', 0, 'smd-codes', 'RLC-2', t('SMD Codes', 'Kódy SMD'), t('Read the tiny printed codes on surface-mount resistors.', 'Přečti drobné kódy natištěné na SMD rezistorech.'), ['smd-three', 'smd-four']],
  ['rlc', 1, 'coils', 'RLC-3', t('Coils', 'Cívky'), t('Inductors resist changes in current, and store energy in a magnetic field.', 'Cívky se brání změnám proudu a uchovávají energii v magnetickém poli.'), ['cl-dc', 'cl-boost']],
  ['filters', 4, 'bode', 'FI-1', t('Bode Plot', 'Bodeho diagram'), t('Draw how a filter treats every frequency.', 'Nakresli, jak filtr zachází s každým kmitočtem.'), ['bd-sweep']],
  ['filters', 5, 'resonance', 'FI-2', t('Resonance', 'Rezonance'), t('An LC circuit that rings at one frequency.', 'Obvod LC, který kmitá na jednom kmitočtu.'), ['rs-peak']],
  ['transistors', 0, 'darlington', 'TR-1', t('Darlington', 'Darlington'), t('Two transistors, one huge gain.', 'Dva tranzistory, jedno obrovské zesílení.')],
  ['transistors', 2, 'motor-driver', 'TR-2', t('Motor Driver', 'Budič motoru'), t('Switch a motor on and off safely.', 'Bezpečně zapínej a vypínej motor.'), ['md-drive', 'md-kick']],
  ['logic', 1, 'flip-flops', 'LG-1', t('Flip-Flops', 'Klopné obvody'), t('Logic that remembers: the first bit of memory.', 'Logika, která si pamatuje: první bit paměti.'), ['ff-latch', 'ff-alarm']],
  ['logic', 0, 'timer-555', 'LG-2', t('555 Timer', 'Časovač 555'), t('The famous chip that blinks, beeps and times.', 'Slavný čip, který bliká, pípá a odměřuje čas.'), ['nt-blink', 'nt-oneshot']],
  ['pnp', 0, 'high-side', 'PNP-1', t('High-Side Switch', 'Spínání plusu'), t('Switch the + side of a load, so the load keeps its ground.', 'Spínej plusovou stranu zátěže, aby si zátěž nechala svou zem.'), ['hs-motor']],
  ['pnp', 1, 'push-pull', 'PNP-2', t('Push-Pull', 'Dvojčinný stupeň'), t('An NPN and a PNP back to back drive a line hard both up and down.', 'NPN a PNP proti sobě táhnou vodič silně nahoru i dolů.'), ['pp-swing']],
  ['pnp', 2, 'current-mirror', 'PNP-3', t('Current Mirror', 'Proudové zrcadlo'), t('Two matched transistors copy a current from one branch into another.', 'Dva stejné tranzistory zkopírují proud z jedné větve do druhé.'), ['cm-copy']],
  ['fet', 1, 'logic-level', 'FET-1', t('Logic-Level', 'Logická úroveň'), t('Which MOSFETs turn fully on from a 3.3 V or 5 V microcontroller pin.', 'Které MOSFETy se plně otevřou z pinu mikrokontroléru s 3.3 V nebo 5 V.'), ['lv-pin']],
  ['fet', 2, 'h-bridge', 'FET-2', t('H-Bridge', 'H-můstek'), t('Four switches spin a motor either way.', 'Čtyři spínače roztočí motor na obě strany.'), ['hb-spin']],
  ['fet', 5, 'jfet', 'FET-3', 'JFET', t('The other unipolar transistor: normally on, pinched off by its gate.', 'Ten druhý unipolární tranzistor: normálně vede a gate ho zaškrtí.'), ['jf-on', 'jf-steady']],
  ['zones', 5, 'thermal-relief', 'ZON-1', t('Thermal Relief', 'Tepelné propojky'), t('Spokes instead of solid copper, so a pad in a pour can still be soldered.', 'Paprsky místo plné mědi, aby ploška v rozlité mědi šla pořád zapájet.'), ['thr-solid', 'thr-starved']],
  ['zones', 2, 'stitching', 'ZON-2', t('Stitching Vias', 'Sešívací prokovy'), t('Dead copper islands, and vias that sew the pours of both layers into one ground.', 'Mrtvé ostrůvky mědi a prokovy, které sešijí rozlitou měď obou vrstev do jedné země.'), ['sti-island', 'sti-both']],
  ['transformers', 4, 'turns-ratio', 'TF-1', t('Turns Ratio', 'Převod'), t('Twice the turns, twice the volts: the windings set what comes out.', 'Dvakrát víc závitů, dvakrát víc voltů: vinutí určí, co vyjde ven.'), ['tn-pick', 'tn-chain']],
  ['transformers', 5, 'isolation', 'TF-2', t('Isolation', 'Galvanické oddělení'), t('Why nothing on the low side touches the mains: safety by a gap in the copper.', 'Proč se nic na straně nízkého napětí nedotýká sítě: bezpečnost díky mezeře v mědi.'), ['is-ohms']],
  ['microcontroller', 0, 'pwm', 'MCU-1', 'PWM', t('Dim an LED by switching it fast.', 'Stmívej LED rychlým spínáním.')],
  ['microcontroller', 1, 'serial', 'MCU-2', t('Serial', 'Sériová linka'), t('Talk to your computer over a serial line.', 'Komunikuj s počítačem po sériové lince.')],
  ['modbus-tcp', 1, 'modbus-quiet', 'MBT-1', t('When It Goes Quiet', 'Když to ztichne'), t('A network hides a torn cable: the last number stays on the screen and the last order stays in force. How to notice silence, on both sides.', 'Síť přetržený kabel schová: na obrazovce zůstane poslední číslo a platí poslední povel. Jak si všimnout ticha, na obou stranách.'), ['mod-old-numbers', 'mod-cable-out']],
  ['modbus-tcp', 5, 'modbus-udp', 'MBT-2', t('TCP or UDP', 'TCP, nebo UDP'), t('Some equipment speaks Modbus over UDP. Then lost answers, late ones and orders carried out twice are your business.', 'Některá zařízení mluví Modbusem po UDP. Pak jsou ztracené a opožděné odpovědi i povely provedené dvakrát tvoje starost.'), ['mod-udp-hello', 'mod-udp-lost', 'mod-udp-twice', 'mod-two-masters']],
  ['terminals', 1, 'fault-finding', 'TRM-1', t('Fault Finding', 'Hledání poruch'), t('It worked yesterday, today it does not, and nothing can be seen: follow the voltage with a multimeter and find the one thing that has failed.', 'Včera to fungovalo, dnes ne a není nic vidět: sleduj napětí multimetrem a najdi tu jednu věc, která selhala.'), ['trf-dead-end', 'trf-neutral', 'trf-load', 'trf-phase', 'trf-call-outs']],
  ['protection', 1, 'residual-current', 'PRT-1', t('Residual Current', 'Proudové chrániče'), t('A breaker guards the wire, an RCD guards people: 30 mA that never came back on N.', 'Jistič chrání vodič, proudový chránič lidi: 30 mA, které se po N nevrátily.'), ['prt-rcd-30ma', 'prt-rcd-n']],
  ['protection', 0, 'motor-protection', 'PRT-2', t('Motor Protection', 'Ochrana motoru'), t('A motor breaker set to the nameplate: it trips on a jammed shaft that a C16 never notices.', 'Motorový spouštěč nastavený podle štítku: vypne při zablokované hřídeli, které si C16 nikdy nevšimne.'), ['prt-mpcb-nameplate']],
  ['relay-logic', 0, 'self-holding', 'RLY-1', t('Self-Holding', 'Samodržný obvod'), t('A contact that keeps its own coil on: press start once, and it holds until stop.', 'Kontakt, který drží vlastní cívku: jednou stiskneš start a obvod drží až do stisku stop.'), ['rly-self-holding']],
  ['relay-logic', 2, 'interlocks', 'RLY-2', t('Interlocks', 'Blokování'), t('Two things that must never happen at once: contacts that lock each other out.', 'Dvě věci, které se nikdy nesmí stát současně: kontakty, které se navzájem blokují.'), ['rly-interlock']],
  ['plc', 1, 'plc-faults', 'PLC-1', t('Program Faults', 'Chyby v programu'), t('A program someone else wrote, and it does the wrong thing: read it, watch it run, put it right.', 'Program napsal někdo jiný a dělá něco špatně: přečti ho, sleduj ho za běhu a oprav ho.'), ['plc-fix-address', 'plc-fix-nc']],
  ['plc', 0, 'plc-loads', 'PLC-2', t('Big Loads', 'Velké zátěže'), t('From a transistor for 0.75 A to a pump on 230 V: output, relay, contactor.', 'Od tranzistoru na 0.75 A k čerpadlu na 230 V: výstup, relé, stykač.'), ['plc-big-load']],
  ['ladder-1', 1, 'ladder-memory', 'LDA-1', t('Set and Reset', 'Set a Reset'), t('Bits that remember: an alarm that stays, and a fault that keeps the motor locked until someone has looked.', 'Bity, které si pamatují: alarm, který zůstane, a porucha, která drží motor zablokovaný, dokud se někdo nepřijde podívat.'), ['plc-alarm', 'plc-fault-trip']],
  ['ladder-1', 0, 'ladder-edges', 'LDA-2', t('Edges', 'Hrany'), t('One press, one step, however long you hold the button.', 'Jeden stisk, jeden krok, ať tlačítko držíš jakkoli dlouho.'), ['plc-toggle', 'plc-step-lights']],
  ['ladder-2', 3, 'ladder-sequences', 'LDB-1', t('Sequences', 'Posloupnosti'), t('Timers that start each other: a blinker, and a mixer that fills, stirs and empties by itself.', 'Časovače, které spouštějí jeden druhý: blikač a míchačka, která se sama napustí, zamíchá a vypustí.'), ['plc-blink', 'plc-mixer']],
  ['ladder-2', 5, 'ladder-count-time', 'LDB-2', t('Counters and Time', 'Čítače a čas'), t('A timer feeds a counter, a timer empties it: running hours, and a lock that knows its knock.', 'Časovač čítač krmí, časovač ho i vyprázdní: provozní hodiny a zámek, který pozná své zaťukání.'), ['plc-service', 'plc-knock']],
  ['structured-text', 1, 'st-edges', 'STA-1', t('Edges in Text', 'Hrany v textu'), t('R_TRIG and F_TRIG: blocks that notice the moment a button goes down, or comes up.', 'R_TRIG a F_TRIG: bloky, které si všimnou okamžiku, kdy se tlačítko stiskne, nebo pustí.'), ['st-toggle', 'st-release']],
  ['structured-text', 2, 'st-mistakes', 'STA-2', t('What the PLC Says', 'Co říká PLC'), t('A program that will not load, and one that loads and still does the wrong thing: read the message, read the values.', 'Program, který se nenahraje, a program, který se nahraje, a přesto dělá něco špatně: čti hlášení, čti hodnoty.'), ['st-fix-syntax', 'st-fix-order']],
  ['structured-text-2', 1, 'st-counters', 'STB-1', t('Counters and Pulses', 'Čítače a impulzy'), t('CTUD, TP and TOF called from text: a car park, and a dose that is always the same.', 'CTUD, TP a TOF volané z textu: parkoviště a dávka, která je pokaždé stejná.'), ['st-car-park', 'st-pulse']],
  ['structured-text-2', 4, 'st-sums', 'STB-2', t('Doing Sums', 'Počítání'), t('The rest after dividing, and time you can add up like money.', 'Zbytek po dělení a čas, který jde sčítat jako peníze.'), ['st-mod', 'st-paid']],
  ['structured-text-3', 0, 'st-own', 'STC-1', t('Your Own Tools', 'Vlastní nástroje'), t('A FUNCTION that converts any range, and a ramp that starts a fan gently.', 'FUNCTION, která přepočte jakýkoli rozsah, a rampa, která zlehka rozběhne ventilátor.'), ['st-function', 'st-ramp']],
  ['structured-text-3', 2, 'st-compare', 'STC-2', t('Records and Near Misses', 'Rekordy a dost blízko'), t('MAX keeps the strongest gust, ABS says when a valve is close enough.', 'MAX si pamatuje nejsilnější náraz, ABS řekne, kdy je ventil dost blízko.'), ['st-peak', 'st-valve']],
  ['function-blocks', 5, 'fb-flipflops', 'FBA-1', t('Memory in a Box', 'Paměť v krabičce'), t('SR and RS: one bit of memory in one block, and the number that says who wins.', 'SR a RS: jeden bit paměti v jednom bloku a číslo, které říká, kdo vyhraje.'), ['fbd-alarm', 'fbd-tank']],
  ['function-blocks', 1, 'fb-edges', 'FBA-2', t('Edges and Bubbles', 'Hrany a kolečka'), t('A press that counts once, and a colleague’s sheet with three small mistakes.', 'Stisk, který platí jednou, a list od kolegy se třemi malými chybami.'), ['fbd-toggle', 'fbd-fix']],
  ['function-blocks-2', 5, 'fb-sequences', 'FBB-1', t('Timers as a Team', 'Časovače v týmu'), t('Two timers in a ring make a beacon, four in rows start and stop three belts in order.', 'Dva časovače v kruhu udělají maják, čtyři v řadách rozjedou a zastaví tři pásy ve správném pořadí.'), ['fbd-blink', 'fbd-belts']],
  ['function-blocks-2', 0, 'fb-counting', 'FBB-2', t('Counting Everything', 'Počítat se dá všechno'), t('Hours of running, and presses of a button that also clears the count.', 'Hodiny chodu i stisky tlačítka, které počet zároveň nuluje.'), ['fbd-service', 'fbd-one-button']],
  ['function-blocks-3', 0, 'fb-loops', 'FBC-1', t('Numbers in a Ring', 'Čísla v kruhu'), t('An adder that feeds itself: it calms a trembling needle and remembers how bright the light was.', 'Sčítačka, která krmí sama sebe: uklidní třesoucí se ručičku a pamatuje si, jak jasné bylo světlo.'), ['fbd-waves', 'fbd-dimmer']],
  ['function-blocks-3', 1, 'fb-control', 'FBC-2', t('Closing the Loop', 'Uzavřená smyčka'), t('A valve that stops where it should, and an oven that holds fifty degrees exactly.', 'Ventil, který zastaví tam, kde má, a pec, která drží přesně padesát stupňů.'), ['fbd-valve', 'fbd-exact']],
  ['sensors', 2, 'proximity', 'SNS-1', t('Proximity', 'Bezdotykové snímače'), t('Sensors that notice metal or objects without touching them: inductive and capacitive.', 'Snímače, které zaznamenají kov nebo předmět bez dotyku: indukční a kapacitní.'), ['sns-sorting', 'sns-level']],
  ['sensors', 1, 'npn-pnp', 'SNS-2', t('NPN or PNP', 'NPN, nebo PNP'), t('Sinking or sourcing: wire a three-wire sensor to the right kind of input.', 'Spínání k zemi, nebo k plusu: připoj třívodičový snímač ke správnému typu vstupu.'), ['sns-npn-relay', 'sns-plc-input']],
  ['motor-control', 2, 'reversing', 'MTR-1', t('Reversing', 'Reverzace'), t('Two contactors swap two phases: forward and back, never both.', 'Dva stykače prohodí dvě fáze: dopředu a dozadu, nikdy obojí naráz.'), ['mtr-swap', 'mtr-never-both']],
  ['motor-control', 4, 'star-delta', 'MTR-2', t('Star-Delta', 'Hvězda-trojúhelník'), t('Start a big motor gently in star, then switch to delta for full power.', 'Rozběhni velký motor šetrně do hvězdy, pak přepni do trojúhelníku na plný výkon.'), ['mtr-star-delta', 'mtr-star-delta-timer']],
  ['pneumatics', 1, 'valves', 'PNU-1', t('Solenoid Valves', 'Elektroventily'), t('A coil moves the spool of a valve. With one coil it returns by itself, with two it stays: choose by what should happen when the power goes.', 'Cívka přesune šoupátko ventilu. S jednou cívkou se vrátí samo, se dvěma zůstane: vybírej podle toho, co se má stát, když vypadne proud.'), ['pnu-power-cut', 'pnu-bistable']],
  ['pneumatics', 3, 'cylinders', 'PNU-2', t('Cylinders', 'Pneumatické válce'), t('Cylinders that take turns: sensors at both ends say when the next move may start.', 'Válce, které se střídají: snímače na obou koncích řeknou, kdy smí začít další pohyb.'), ['pnu-shuttle', 'pnu-clamp-drill']],
  ['safety', 1, 'e-stop', 'SAF-1', t('Emergency Stop', 'Nouzové zastavení'), t('The big red button: why it opens a circuit instead of closing one.', 'Velké červené tlačítko: proč obvod rozpojuje, a ne spíná.'), ['saf-estop', 'saf-estop-chain']],
  ['safety', 3, 'safety-relay', 'SAF-2', t('Safety Relay', 'Bezpečnostní relé'), t('Two channels that check each other, so a single fault cannot hide.', 'Dva kanály, které se navzájem hlídají, aby se jediná porucha nemohla skrýt.'), ['saf-relay-two', 'saf-relay-feedback']],
  ['electromagnets', 0, 'solenoid', 'EM-1', t('Solenoid', 'Solenoid'), t('A coil that pulls an iron plunger: locks, valves and pinball flippers.', 'Cívka, která vtáhne železné jádro: zámky, ventily a pinballové páčky.')],
  ['electromagnets', 1, 'reed-switch', 'EM-2', t('Reed Switch', 'Jazýčkový kontakt'), t('A switch in a glass tube that closes when a magnet comes near.', 'Spínač ve skleněné trubičce, který sepne, když se přiblíží magnet.')],
  ['motors', 1, 'generator', 'MG-1', t('Generator', 'Generátor'), t('Turn a motor by hand and it gives current back: the dynamo.', 'Roztoč motor rukou a vrátí ti proud: dynamo.')],
  ['motors', 5, 'stepper', 'MG-2', t('Stepper Motor', 'Krokový motor'), t('A motor that moves in exact steps, one pulse at a time.', 'Motor, který se otáčí po přesných krocích, jeden impulz za druhým.')],
  ['am-radio', 1, 'crystal-radio', 'RAD-1', t('Crystal Radio', 'Krystalka'), t('A radio with no battery at all: the station itself powers the earphone.', 'Rádio úplně bez baterie: sluchátko napájí sama stanice.')],
  ['am-radio', 0, 'superhet', 'RAD-2', t('Superhet', 'Superhet'), t('Mix every station down to one frequency, and filter it sharply there.', 'Převeď každou stanici na jeden kmitočet a tam ji ostře odfiltruj.')],
  ['antennas', 2, 'wavelength', 'ANT-1', t('Wavelength', 'Vlnová délka'), t('Speed of light divided by frequency: how long one wave is.', 'Rychlost světla dělená kmitočtem: jak dlouhá je jedna vlna.')],
  ['antennas', 5, 'dipole', 'ANT-2', t('Dipole', 'Dipól'), t('Two quarter-wave wires, end to end: the classic antenna.', 'Dva čtvrtvlnné dráty za sebou: klasická anténa.')],
  ['modulation', 1, 'am', 'MOD-1', t('AM', 'AM'), t('Amplitude modulation: the sound rides on the carrier’s strength.', 'Amplitudová modulace: zvuk se veze na síle nosné vlny.')],
  ['modulation', 3, 'fm', 'MOD-2', t('FM', 'FM'), t('Frequency modulation: the sound nudges the carrier’s frequency, and noise stays out.', 'Kmitočtová modulace: zvuk posouvá kmitočet nosné vlny a šum zůstane venku.')],
  ['transmitters', 0, 'beacon', 'TX-1', t('Morse Beacon', 'Morseův maják'), t('Key a carrier on and off: the simplest transmitter there is.', 'Klíčuj nosnou vlnu zapnuto–vypnuto: nejjednodušší vysílač, jaký existuje.')],
  ['transmitters', 1, 'harmonics', 'TX-2', t('Harmonics', 'Harmonické'), t('A transmitter must stay in its band: filter out the multiples of its frequency.', 'Vysílač musí zůstat ve svém pásmu: odfiltruj násobky jeho kmitočtu.')],
  ['arduino', 3, 'debounce', 'ARD-1', t('Debounce', 'Ošetření zákmitů'), t('A button bounces for a few milliseconds: read it once, not ten times.', 'Tlačítko pár milisekund zakmitává: přečti ho jednou, ne desetkrát.')],
  ['arduino', 4, 'analog-in', 'ARD-2', t('Analog Input', 'Analogový vstup'), t('The ADC turns a voltage into a number: read a pot or a light sensor.', 'Převodník A/D změní napětí na číslo: přečti potenciometr nebo snímač světla.')],
  ['esp32', 5, 'web-server', 'ESP-1', t('Web Server', 'Webový server'), t('Your board serves a web page: switch an LED from your phone.', 'Tvoje deska poskytuje webovou stránku: přepni LED z mobilu.')],
  ['esp32', 2, 'ble', 'ESP-2', t('Bluetooth LE', 'Bluetooth LE'), t('Low-energy radio for short distances: send readings to a phone.', 'Úsporné rádio na krátkou vzdálenost: posílej naměřené hodnoty do mobilu.')],
  ['buses', 2, 'i2c', 'BUS-1', t('I²C', 'I²C'), t('Two wires, many chips: addresses, pull-ups and who talks when.', 'Dva vodiče, mnoho čipů: adresy, pull-up rezistory a kdo kdy mluví.')],
  ['buses', 3, 'spi', 'BUS-2', t('SPI', 'SPI'), t('Fast and simple: clock, data in, data out, and a select line per chip.', 'Rychlá a jednoduchá: hodiny, data dovnitř, data ven a výběrový vodič pro každý čip.')],
  ['displays', 1, 'seven-segment', 'DSP-1', t('7-Segment', 'Sedmisegmentovka'), t('Digits from seven LEDs, and multiplexing several digits on few pins.', 'Číslice ze sedmi LED a multiplexování několika číslic na pár vývodech.')],
  ['displays', 2, 'oled', 'DSP-2', t('OLED', 'OLED'), t('A small graphic screen: pixels, fonts and drawing over I²C.', 'Malý grafický displej: pixely, písma a kreslení přes I²C.')],
  ['networking', 4, 'mqtt', 'NET-1', t('MQTT', 'MQTT'), t('Publish and subscribe: devices share readings through a broker.', 'Publikuj a odebírej: zařízení si sdílejí hodnoty přes broker.')],
  ['networking', 3, 'ota', 'NET-2', t('Over the Air', 'Aktualizace vzduchem'), t('Update a board’s code over Wi-Fi, without a cable.', 'Nahraj do desky nový kód přes Wi-Fi, bez kabelu.')],
];

/**
 * Test diamonds: [parent, edge]. Code PARENT-T, e.g. FL-T. They sit halfway along an edge of
 * their parent that carries no trace, since the gaps are taken by side hexes.
 */
const QUIZZES: [string, number][] = [
  ['first-light', 3],
  ['measuring', 3],
  ['lab-supply', 2],
  ['series-parallel', 4],
  ['switches', 2],
  ['diodes', 1],
  ['rectifiers', 0],
  ['rlc', 4],
  ['transistors', 1],
  ['pnp', 1],
  ['fet', 1],
  ['filters', 4],
  ['logic', 2],
  ['switch-logic', 2],
  ['transformers', 4],
  ['first-lines', 0],
  ['zones', 5],
  ['pcb-layout', 5],
  ['adv-zones', 0],
  ['oscilloscope', 2],
  ['divider', 4],
  ['va-curves', 0],
  ['regulators', 1],
  ['op-amps', 1],
  ['comparators', 5],
  ['amplifiers', 5],
  ['op-amp-maths', 3],
  ['active-filters', 2],
  ['oscillators', 5],
  ['relay-logic', 0],
  ['terminals', 3],
  ['junctions', 2],
  ['protection', 4],
  ['plc', 2],
  ['ladder-1', 2],
  ['ladder-2', 3],
  ['structured-text', 2],
  ['structured-text-2', 3],
  ['structured-text-3', 2],
  ['function-blocks', 5],
  ['function-blocks-2', 5],
  ['function-blocks-3', 0],
  ['sensors', 1],
  ['modbus-tcp', 2],
  ['motor-control', 4],
  ['pneumatics', 1],
  ['safety', 2],
  ['electromagnets', 1],
  ['motors', 2],
  ['am-radio', 1],
  ['antennas', 2],
  ['modulation', 2],
  ['transmitters', 5],
  ['microcontroller', 2],
  ['arduino', 5],
  ['esp32', 4],
  ['buses', 2],
  ['displays', 1],
  ['networking', 4],
];

export const HEXES: HexDef[] = [
  ...MAIN,
  ...QUIZZES.map(([parent, edge]): HexDef => {
    const p = MAIN.find((x) => x.id === parent)!;
    return {
      id: `${parent}-test`,
      code: `${p.code}-T`,
      q: p.q,
      r: p.r,
      title: t('Test', 'Test'),
      blurb: t(`Show what you learned in ${p.title}: a few questions, some with a calculation, different every try. All right, and the diamond is yours.`, `Ukaž, co umíš z hexu ${p.title}: pár otázek, některé s výpočtem, pokaždé jiné. Všechno správně a diamant je tvůj.`),
      requires: [],
      phase: p.phase,
      challenges: [],
      parent,
      quiz: true,
      edge,
    };
  }),
  ...SIDES.map(([parent, slot, id, code, title, blurb, challenges = []]): HexDef => {
    const p = MAIN.find((x) => x.id === parent)!;
    return { id, code, q: p.q, r: p.r, title, blurb, requires: [], phase: p.phase, challenges, parent, slot };
  }),
];

/** The world a hex lies in (an off-shoot: its parent's). */
export function realmOf(hex: HexDef): RealmDef {
  const main = hex.parent ? HEXES.find((x) => x.id === hex.parent)! : hex;
  return REALMS.find((r) => r.id === (main.realm ?? 'basic'))!;
}

/** `locked`: a side hex with challenges, waiting for its parent to be mastered (or, in dev mode's View All, any hex not open yet). */
export type HexStatus = 'mastered' | 'available' | 'locked' | 'soon' | 'fog' | 'hidden';

export function hexStatus(hex: HexDef, mastered: (id: string) => boolean, revealAll = false): HexStatus {
  if (mastered(hex.id)) return 'mastered';
  if (revealAll) {
    // Dev mode's View All: everything in sight; what cannot be played yet shows locked.
    if (!hasContent(hex)) return 'soon';
    const ready = hex.parent ? mastered(hex.parent) : isRevealed(hex, mastered);
    return ready ? 'available' : 'locked';
  }
  if (hex.parent) {
    // A side hex shows up with its parent and is never fogged.
    const parent = HEXES.find((x) => x.id === hex.parent)!;
    if (!isRevealed(parent, mastered)) return 'hidden';
    if (!hasContent(hex)) return 'soon';
    return mastered(parent.id) ? 'available' : 'locked';
  }
  if (isRevealed(hex, mastered)) return hasContent(hex) ? 'available' : 'soon';
  // Fog: an unrevealed hex next to a revealed one hints that there is more to find.
  const neighbourRevealed = HEXES.some((o) => o !== hex && !o.parent && isNeighbour(o, hex) && isRevealed(o, mastered));
  return neighbourRevealed ? 'fog' : 'hidden';
}

/** The off-shoots of a main hex that can be played now (side hexes with content, and its test). */
export function playableChildren(hex: HexDef): HexDef[] {
  return HEXES.filter((x) => x.parent === hex.id && hasContent(x));
}

/**
 * A main hex earns its crown when it is mastered together with every off-shoot that has content
 * and its test. Off-shoots still "coming soon" do not count (yet).
 */
export function isCrowned(hex: HexDef, mastered: (id: string) => boolean): boolean {
  return !hex.parent && hasContent(hex) && mastered(hex.id) && playableChildren(hex).every((x) => mastered(x.id));
}

/**
 * How much of the game is done: every challenge and every test diamond counts once. A challenge
 * of a mastered hex counts as done (dev mode can master a hex without playing it). With a realm,
 * only that world is counted.
 */
export function completion(mastered: (id: string) => boolean, completed: (challengeId: string) => boolean, realm?: RealmDef): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const hex of HEXES) {
    if (realm && realmOf(hex) !== realm) continue;
    if (hex.quiz) {
      if (!hasContent(hex)) continue;
      total++;
      if (mastered(hex.id)) done++;
      continue;
    }
    for (const c of hex.challenges) {
      total++;
      if (completed(c) || mastered(hex.id)) done++;
    }
  }
  return { done, total };
}

/** Whether a hex can be played: it has challenges, or it is the test of a hex that has some. */
export function hasContent(hex: HexDef): boolean {
  if (hex.quiz) return HEXES.some((p) => p.id === hex.parent && p.challenges.length > 0);
  return hex.challenges.length > 0;
}

function isRevealed(hex: HexDef, mastered: (id: string) => boolean): boolean {
  return hex.requires.every(mastered);
}

/**
 * Unique code of a hex's challenge: the hex code, then the challenge's number (from 1). A side
 * hex's challenges read ME-2-1, ME-2-2; a main hex counts as number 0 of its family, so its
 * challenges read TR-0-1, TR-0-2 and never clash with a side hex code such as TR-1.
 */
export function challengeCode(hex: HexDef, challengeId: string): string {
  const n = hex.challenges.indexOf(challengeId) + 1;
  return hex.parent ? `${hex.code}-${n}` : `${hex.code}-0-${n}`;
}

/** The first challenge of a hex not yet completed (or its first, when all are done). */
export function nextChallenge(hex: HexDef, completed: (id: string) => boolean): string | null {
  return hex.challenges.find((c) => !completed(c)) ?? hex.challenges[0] ?? null;
}

/** Main hexes next to each other on the grid of the same world. */
export function isNeighbour(a: HexDef, b: HexDef): boolean {
  if ((a.realm ?? 'basic') !== (b.realm ?? 'basic')) return false;
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 1;
}

export const HEX_SIZE = 72;
/** Main hexes are this many hex widths apart, leaving room for side hexes. */
const SPREAD = 2;
/** Drawn radius of main and side hexes. */
export const MAIN_RADIUS = HEX_SIZE - 9;
export const SIDE_RADIUS = 38;
/** Test diamonds: corner-to-centre distance. */
export const QUIZ_RADIUS = 30;

export function hexRadius(hex: HexDef): number {
  return hex.quiz ? QUIZ_RADIUS : hex.parent ? SIDE_RADIUS : MAIN_RADIUS;
}

export function hexCenter(hex: HexDef): { x: number; y: number } {
  const o = realmOrigin(realmOf(hex));
  const p = hexOffset(hex);
  return { x: o.x + p.x, y: o.y + p.y };
}

/** Where a hex sits relative to the middle of its world. */
function hexOffset(hex: HexDef): { x: number; y: number } {
  // An off-shoot sits around its parent, wherever the parent is now (dev mode's map editor moves it).
  const base = hex.parent ? HEXES.find((x) => x.id === hex.parent)! : hex;
  const c = cellOffset(base.q, base.r);
  if (hex.edge !== undefined) {
    // Halfway to where the neighbouring main hex in that direction would be.
    const a = (Math.PI / 180) * 60 * hex.edge;
    const d = (HEX_SIZE * SPREAD * Math.sqrt(3)) / 2;
    return { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
  }
  if (hex.slot === undefined) return c;
  // The centre of the triangle between the parent and two of its neighbours.
  const a = (Math.PI / 180) * (30 + 60 * hex.slot);
  const d = HEX_SIZE * SPREAD;
  return { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
}

function cellOffset(q: number, r: number): { x: number; y: number } {
  return { x: HEX_SIZE * SPREAD * Math.sqrt(3) * (q + r / 2), y: HEX_SIZE * SPREAD * 1.5 * r };
}

/** Distance between the centres of two neighbouring main hexes. */
export const GRID_STEP = HEX_SIZE * SPREAD * Math.sqrt(3);

/** Where the main hex at (q, r) of a world sits. */
export function cellCenter(realm: RealmDef, q: number, r: number): { x: number; y: number } {
  const o = realmOrigin(realm);
  const p = cellOffset(q, r);
  return { x: o.x + p.x, y: o.y + p.y };
}

/** The grid cell (q, r) of a world nearest to a point. */
export function cellAt(realm: RealmDef, p: { x: number; y: number }): { q: number; r: number } {
  const o = realmOrigin(realm);
  const fr = (p.y - o.y) / (HEX_SIZE * SPREAD * 1.5);
  const fq = (p.x - o.x) / (HEX_SIZE * SPREAD * Math.sqrt(3)) - fr / 2;
  // Cube rounding.
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q: q + 0, r: r + 0 };
}

/** The world whose big hex holds a point, if any. */
export function realmAt(p: { x: number; y: number }): RealmDef | undefined {
  const R = realmRadius();
  return REALMS.find((realm) => {
    const c = realmCenter(realm);
    return hexNorm(p.x - c.x, p.y - c.y) <= R;
  });
}

/** Forget the cached size of the big hexes, after hexes moved (dev mode's map editor). */
export function invalidateLayout(): void {
  radiusCache = null;
}

/** A diamond: corners up, right, down, left. */
export function diamondPoints(size: number): string {
  return `0,${-size} ${size},0 0,${size} ${-size},0`;
}

export function hexPoints(size = HEX_SIZE): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    pts.push(`${(size * Math.cos(a)).toFixed(2)},${(size * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** Room between the outermost hex of a world and the edge of its big hex (the title sits there). */
const REALM_MARGIN = 215;
/** Gap between two big hexes. */
const REALM_GAP = 48;

/**
 * How far a point is from the centre in a pointy-top hex's own measure: it lies inside a hex of
 * circumradius R exactly when this is at most R.
 */
export function hexNorm(x: number, y: number): number {
  return Math.max((Math.abs(x) * 2) / Math.sqrt(3), Math.abs(x) / Math.sqrt(3) + Math.abs(y));
}

let radiusCache: number | null = null;

/**
 * Circumradius of every big hex: all are the same size, just big enough for the world that
 * reaches furthest from its middle (its first hex).
 */
export function realmRadius(): number {
  if (radiusCache !== null) return radiusCache;
  let far = 0;
  for (const x of HEXES) {
    const p = hexOffset(x);
    far = Math.max(far, hexNorm(p.x, p.y) + hexRadius(x));
  }
  radiusCache = far + REALM_MARGIN;
  return radiusCache;
}

/** The middle of a world's big hex: its first hex, at q = r = 0 of its grid. */
export function realmCenter(realm: RealmDef): { x: number; y: number } {
  if (realm.dir === undefined) return { x: 0, y: 0 };
  // Pointy-top big hexes touch across their flat sides, which face 0°, 60°, … 300°.
  const a = (Math.PI / 180) * 60 * realm.dir;
  const d = realmRadius() * Math.sqrt(3) + REALM_GAP;
  return { x: d * Math.cos(a), y: d * Math.sin(a) };
}

/** Where q = r = 0 of a world's grid lies: the middle of its big hex. */
function realmOrigin(realm: RealmDef): { x: number; y: number } {
  return realmCenter(realm);
}
