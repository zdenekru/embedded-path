import { choice, nice, pick, type QuestionGen, type QuizBank } from './quiz';
import { csPlural, t } from '../i18n';
import { LADDER_1_QUESTIONS, LADDER_2_QUESTIONS, PLC_QUESTIONS } from './plcBank';
import { PNEUMATICS_QUESTIONS } from './pnuBank';
import { MOTOR_QUESTIONS, SAFETY_QUESTIONS, SENSOR_QUESTIONS } from './driveBank';
import { MCU_QUESTIONS } from './mcuBank';
import { MODBUS_QUESTIONS } from './modBank';
import { FB_1_QUESTIONS, FB_2_QUESTIONS, FB_3_QUESTIONS } from './fbdBank';
import { ST_1_QUESTIONS, ST_2_QUESTIONS, ST_3_QUESTIONS } from './stBank';

/**
 * Question banks for the test diamonds, one per main hex (keyed by its id). Add questions freely:
 * each try asks `ask` of them (3–5). Calculations draw their numbers from small lists of
 * realistic values, so every try differs but the arithmetic stays sensible.
 */

const E12_SMALL = [100, 150, 220, 330, 470, 680, 1000];
const ohms = (r: number): string => (r >= 1000 ? `${nice(r / 1000)} kΩ` : `${r} Ω`);

// ------------------------------------------------------------------ First Light

const FL: QuestionGen[] = [
  {
    id: 'fl-resistor',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const ma = pick(rng, [10, 12, 15, 20]);
      const r = (v - 2) / (ma / 1000);
      return {
        kind: 'number',
        prompt: t(`A red LED (about 2 V) should get ${ma} mA from a ${v} V battery. Which resistor does it need?`, `Červená LED (asi 2 V) má z ${v}V baterie dostat ${ma} mA. Jaký rezistor potřebuje?`),
        unit: 'Ω',
        answer: r,
        explain: t(`R = (${v} V − 2 V) / ${ma} mA = ${v - 2} V / ${ma / 1000} A ≈ ${nice(r)} Ω.`, `R = (${v} V − 2 V) / ${ma} mA = ${v - 2} V / ${ma / 1000} A ≈ ${nice(r)} Ω.`),
      };
    },
  },
  {
    id: 'fl-current',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [220, 330, 470, 680, 1000]);
      const ma = ((v - 2) / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A ${v} V battery, a ${ohms(r)} resistor and a red LED (about 2 V) in one loop. How much current flows?`, `${v}V baterie, rezistor ${ohms(r)} a červená LED (asi 2 V) v jedné smyčce. Jaký proud teče?`),
        unit: 'mA',
        answer: ma,
        explain: t(`The resistor gets what the LED leaves: ${v} V − 2 V = ${v - 2} V. I = ${v - 2} V / ${r} Ω ≈ ${nice(ma)} mA.`, `Na rezistor zbude, co nechá LED: ${v} V − 2 V = ${v - 2} V. I = ${v - 2} V / ${r} Ω ≈ ${nice(ma)} mA.`),
      };
    },
  },
  {
    id: 'fl-ohm',
    make(rng) {
      const ma = pick(rng, [5, 10, 15, 20, 25]);
      const r = pick(rng, [100, 220, 330, 470]);
      const v = (ma / 1000) * r;
      return {
        kind: 'number',
        prompt: t(`${ma} mA flows through a ${ohms(r)} resistor. What voltage is across it?`, `Rezistorem ${ohms(r)} teče ${ma} mA. Jaké napětí je na něm?`),
        unit: 'V',
        answer: v,
        explain: t(`Ohm’s law: V = I × R = ${ma / 1000} A × ${r} Ω = ${nice(v)} V.`, `Ohmův zákon: V = I × R = ${ma / 1000} A × ${r} Ω = ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'fl-anode',
    make: (rng) =>
      choice(rng, t('Which leg of an LED is the anode, the one that goes towards +?', 'Která nožička LED je anoda, ta, která jde k +?'), t('The longer leg', 'Delší nožička'), [t('The shorter leg', 'Kratší nožička'), t('The leg on the flat side of the rim', 'Nožička u zploštělé strany okraje'), t('Either one: LEDs work both ways round', 'Kterákoli: LED funguje v obou směrech')], t('The anode is the longer leg; the cathode (−) is shorter, on the flat side of the rim.', 'Anoda je delší nožička; katoda (−) je kratší, u zploštělé strany okraje.')),
  },
  {
    id: 'fl-no-resistor',
    make: (rng) =>
      choice(rng, t('A red LED goes straight onto a 9 V battery, with no resistor. What happens?', 'Červenou LED připojíš přímo na 9V baterii, bez rezistoru. Co se stane?'), t('Far too much current flows and it burns out', 'Teče příliš velký proud a LED se spálí'), [t('It glows normally', 'Svítí normálně'), t('Nothing: without a resistor no current can flow', 'Nic: bez rezistoru nemůže téct proud'), t('It glows dimly, because 9 V is too much', 'Svítí slabě, protože 9 V je moc')], t('Above its forward voltage an LED conducts more and more steeply. Only a resistor keeps the current in check.', 'Nad svým napětím v propustném směru vede LED čím dál prudčeji. Proud udrží na uzdě jen rezistor.')),
  },
  {
    id: 'fl-breadboard',
    make: (rng) =>
      choice(rng, t('Which holes of a breadboard are joined inside?', 'Které otvory nepájivého pole jsou uvnitř propojené?'), t('The five holes a–e of one column', 'Pět otvorů a–e v jednom sloupci'), [t('All the holes of row a, along the whole board', 'Všechny otvory řady a, po celé délce desky'), t('Holes e and f of the same column, across the middle gap', 'Otvory e a f téhož sloupce, přes prostřední mezeru'), t('None: you always need a wire', 'Žádné: vždycky potřebuješ drát')], t('Each column has two strips of five, a–e and f–j, split by the middle gap. Only the long rails run along the board.', 'Každý sloupec má dva pruhy po pěti, a–e a f–j, oddělené prostřední mezerou. Po délce desky vedou jen dlouhé napájecí lišty.')),
  },
  {
    id: 'fl-backwards',
    make: (rng) =>
      choice(rng, t('An LED with its resistor on 9 V is put in backwards. What happens?', 'LED s rezistorem na 9 V zapojíš obráceně. Co se stane?'), t('It stays dark: current cannot flow that way', 'Zůstane tmavá: tímto směrem proud téct nemůže'), [t('It lights just the same', 'Svítí úplně stejně'), t('It burns out at once', 'Hned se spálí'), t('It lights in another colour', 'Svítí jinou barvou')], t('A diode conducts in one direction only. Turned round it blocks, and at a few volts nothing is harmed.', 'Dioda vede jen jedním směrem. Obrácená nevede a při pár voltech se nic nepoškodí.')),
  },
];

// ------------------------------------------------------------------ Measuring

const ME: QuestionGen[] = [
  {
    id: 'me-series',
    make: (rng) =>
      choice(rng, t('To measure the current through a resistor, where does the meter (on mA) go?', 'Kam zapojíš multimetr (na mA), když chceš měřit proud rezistorem?'), t('In series: open the circuit and let the meter close the gap', 'Do série: rozpoj obvod a mezeru uzavři multimetrem'), [t('Across the resistor, a probe on each leg', 'Paralelně k rezistoru, hrot na každou nožičku'), t('Straight across the battery', 'Přímo na baterii'), t('Anywhere; it does not matter', 'Kamkoli, na tom nezáleží')], t('On mA the meter is nearly a wire. The current must flow through it, so it replaces a piece of the loop.', 'Na rozsahu mA je multimetr skoro drát. Proud jím musí protékat, takže nahradí kus smyčky.')),
  },
  {
    id: 'me-voltage',
    make: (rng) =>
      choice(rng, t('How do you measure the voltage across an LED?', 'Jak změříš napětí na LED?'), t('Dial on V, probes on both LED legs, circuit running', 'Přepínač na V, hroty na obě nožičky LED, obvod zapnutý'), [t('Dial on V, take the LED out and probe its legs', 'Přepínač na V, LED vyndej a změř její nožičky'), t('Dial on mA, probes on both LED legs', 'Přepínač na mA, hroty na obě nožičky LED'), t('Dial on Ω, probes on both LED legs', 'Přepínač na Ω, hroty na obě nožičky LED')], t('A voltage is a difference between two points: probe both ends of the part while current flows.', 'Napětí je rozdíl mezi dvěma body: dej hroty na oba konce součástky, zatímco teče proud.')),
  },
  {
    id: 'me-fuse',
    make: (rng) =>
      choice(rng, t('The dial is on mA and the probes go straight across the battery. What happens?', 'Přepínač je na mA a hroty dáš přímo na baterii. Co se stane?'), t('The meter is nearly a wire: a huge current blows its fuse', 'Multimetr je skoro drát: obrovský proud přepálí jeho pojistku'), [t('It reads the battery voltage', 'Ukáže napětí baterie'), t('It reads 0, because nothing is in the circuit', 'Ukáže 0, protože v obvodu nic není'), t('It shows Err and nothing happens', 'Ukáže Err a nic se nestane')], t('A 2 Ω shunt across 9 V would take amps. The fuse protects the meter: that is why mA goes only in series.', 'Bočník 2 Ω na 9 V by táhl ampéry. Pojistka chrání multimetr: proto se na mA měří jen v sérii.')),
  },
  {
    id: 'me-ohm-powered',
    make: (rng) =>
      choice(rng, t('Why must a part be unpowered when you measure its resistance?', 'Proč musí být součástka bez napájení, když měříš její odpor?'), t('The meter pushes its own small current; a voltage already there spoils the reading', 'Multimetr pouští vlastní malý proud; napětí, které už tam je, měření pokazí'), [t('A powered resistor changes its value', 'Napájený rezistor změní hodnotu'), t('The battery would blow the meter’s fuse', 'Baterie by přepálila pojistku multimetru'), t('It does not matter: Ω works in a running circuit too', 'Na tom nezáleží: Ω funguje i v zapnutém obvodu')], t('An ohmmeter sends a test current and reads the voltage it makes. Any other voltage gets mixed in: the meter shows Err.', 'Ohmmetr pošle zkušební proud a měří napětí, které vytvoří. Jakékoli jiné napětí se do toho přimíchá: multimetr ukáže Err.')),
  },
  {
    id: 'me-calc-current',
    make(rng) {
      const r = pick(rng, [220, 330, 470, 1000]);
      const v = pick(rng, [2.4, 3.3, 4.8, 6.0, 7.2]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`The meter reads ${v} V across a ${ohms(r)} resistor. How much current flows through it?`, `Multimetr ukazuje na rezistoru ${ohms(r)} napětí ${v} V. Jaký proud jím teče?`),
        unit: 'mA',
        answer: ma,
        explain: t(`I = V / R = ${v} V / ${r} Ω ≈ ${nice(ma)} mA. Measure a voltage, know the resistor, and you know the current without opening the circuit.`, `I = V / R = ${v} V / ${r} Ω ≈ ${nice(ma)} mA. Změř napětí, znáš rezistor, a víš proud, aniž bys rozpojil obvod.`),
      };
    },
  },
  {
    id: 'me-drops',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const led = pick(rng, [1.8, 1.9, 2.0, 2.1]);
      return {
        kind: 'number',
        prompt: t(`A ${v} V battery feeds a resistor and an LED in series. The meter reads ${led} V across the LED. What does it read across the resistor?`, `${v}V baterie napájí rezistor a LED v sérii. Multimetr ukazuje na LED ${led} V. Co ukáže na rezistoru?`),
        unit: 'V',
        answer: v - led,
        explain: t(`The drops round the loop add up to the battery: ${v} V − ${led} V = ${nice(v - led)} V.`, `Úbytky ve smyčce dají dohromady napětí baterie: ${v} V − ${led} V = ${nice(v - led)} V.`),
      };
    },
  },
  {
    id: 'me-v-resistance',
    make: (rng) =>
      choice(rng, t('On V, what is the meter’s own resistance like?', 'Jaký vlastní odpor má multimetr na rozsahu V?'), t('Very high (megohms), so it barely disturbs the circuit', 'Velmi vysoký (megaohmy), takže obvod skoro neovlivní'), [t('Very low, almost a wire', 'Velmi nízký, skoro drát'), t('Exactly 1 kΩ', 'Přesně 1 kΩ'), t('The same as the part being measured', 'Stejný jako měřená součástka')], t('A voltmeter sits across a part. With megohms inside it takes almost no current, so the circuit works as before.', 'Voltmetr je připojený paralelně k součástce. S megaohmy uvnitř si nevezme skoro žádný proud, takže obvod funguje jako předtím.')),
  },
];

// ------------------------------------------------------------------ Series & Parallel

const SP: QuestionGen[] = [
  {
    id: 'sp-series',
    make(rng) {
      const a = pick(rng, E12_SMALL);
      const b = pick(rng, E12_SMALL);
      return {
        kind: 'number',
        prompt: t(`${ohms(a)} and ${ohms(b)} in series. What is the total resistance?`, `${ohms(a)} a ${ohms(b)} v sérii. Jaký je celkový odpor?`),
        unit: 'Ω',
        answer: a + b,
        explain: t(`In series resistances add: ${a} Ω + ${b} Ω = ${a + b} Ω.`, `V sérii se odpory sčítají: ${a} Ω + ${b} Ω = ${a + b} Ω.`),
      };
    },
  },
  {
    id: 'sp-parallel',
    make(rng) {
      const a = pick(rng, [220, 330, 470, 680, 1000]);
      const b = pick(rng, [1000, 1500, 2200, 3300, 4700].filter((x) => x !== a));
      const r = (a * b) / (a + b);
      return {
        kind: 'number',
        prompt: t(`${ohms(a)} and ${ohms(b)} in parallel. What is the total resistance?`, `${ohms(a)} a ${ohms(b)} paralelně. Jaký je celkový odpor?`),
        unit: 'Ω',
        answer: r,
        explain: t(`R = R₁ × R₂ / (R₁ + R₂) = ${a} × ${b} / ${a + b} ≈ ${nice(r)} Ω: always less than the smaller one.`, `R = R₁ × R₂ / (R₁ + R₂) = ${a} × ${b} / ${a + b} ≈ ${nice(r)} Ω: vždy méně než ten menší.`),
      };
    },
  },
  {
    id: 'sp-equal',
    make(rng) {
      const n = pick(rng, [2, 3, 4]);
      const r = pick(rng, [220, 330, 470, 1000, 2200]);
      return {
        kind: 'number',
        prompt: t(`${n} resistors of ${ohms(r)} each, all in parallel. What is the total resistance?`, `${n} rezistory po ${ohms(r)}, všechny paralelně. Jaký je celkový odpor?`),
        unit: 'Ω',
        answer: r / n,
        explain: t(`n equal resistors in parallel: R / n = ${r} Ω / ${n} ≈ ${nice(r / n)} Ω.`, `n stejných rezistorů paralelně: R / n = ${r} Ω / ${n} ≈ ${nice(r / n)} Ω.`),
      };
    },
  },
  {
    id: 'sp-current-same',
    make: (rng) =>
      choice(rng, t('In a series circuit, the current…', 'V sériovém obvodu je proud…'), t('Is the same through every part', 'Stejný ve všech součástkách'), [t('Is biggest through the biggest resistor', 'Největší v největším rezistoru'), t('Gets used up along the way', 'Cestou se spotřebuje'), t('Splits between the parts', 'Rozdělený mezi součástky')], t('In series there is only one path: every electron goes through every part, so the current is the same everywhere.', 'V sérii je jen jedna cesta: každý elektron projde každou součástkou, takže proud je všude stejný.')),
  },
  {
    id: 'sp-voltage-same',
    make: (rng) =>
      choice(rng, t('Parts in parallel all share the same…', 'Součástky zapojené paralelně mají všechny stejné…'), t('Voltage across them', 'Napětí'), [t('Current through them', 'Proud'), t('Resistance', 'Odpor'), t('Power', 'Výkon')], t('Parallel parts hang between the same two nodes, so they see the same voltage; the current splits between them.', 'Paralelní součástky visí mezi stejnými dvěma uzly, takže mají stejné napětí; proud se mezi ně dělí.')),
  },
  {
    id: 'sp-two-leds',
    make(rng) {
      const v = pick(rng, [9, 12]);
      const r = pick(rng, [220, 330, 470]);
      const ma = ((v - 4) / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`Two red LEDs (about 2 V each) and a ${ohms(r)} resistor in series on ${v} V. How much current flows?`, `Dvě červené LED (každá asi 2 V) a rezistor ${ohms(r)} v sérii na ${v} V. Jaký proud teče?`),
        unit: 'mA',
        answer: ma,
        explain: t(`The LEDs take 2 × 2 V = 4 V; the resistor the rest, ${v - 4} V. I = ${v - 4} V / ${r} Ω ≈ ${nice(ma)} mA.`, `LED si vezmou 2 × 2 V = 4 V; rezistor zbytek, ${v - 4} V. I = ${v - 4} V / ${r} Ω ≈ ${nice(ma)} mA.`),
      };
    },
  },
  {
    id: 'sp-branches',
    make(rng) {
      const v = pick(rng, [5, 9]);
      const a = pick(rng, [470, 1000]);
      const b = pick(rng, [220, 330, 680]);
      const ma = (v / a + v / b) * 1000;
      return {
        kind: 'number',
        prompt: t(`${ohms(a)} and ${ohms(b)} in parallel, straight on a ${v} V battery. How much current does the battery give?`, `${ohms(a)} a ${ohms(b)} paralelně, přímo na ${v}V baterii. Jaký proud baterie dodává?`),
        unit: 'mA',
        answer: ma,
        explain: t(`Each branch gets the full ${v} V: ${nice((v / a) * 1000)} mA + ${nice((v / b) * 1000)} mA ≈ ${nice(ma)} mA. The currents add (Kirchhoff).`, `Každá větev dostane plných ${v} V: ${nice((v / a) * 1000)} mA + ${nice((v / b) * 1000)} mA ≈ ${nice(ma)} mA. Proudy se sčítají (Kirchhoff).`),
      };
    },
  },
];

// ------------------------------------------------------------------ Switches

const SW: QuestionGen[] = [
  {
    id: 'sw-and',
    make: (rng) =>
      choice(rng, t('Two switches in series with an LED. When is it lit?', 'Dva spínače v sérii s LED. Kdy svítí?'), t('Only when both are closed (AND)', 'Jen když jsou sepnuté oba (AND)'), [t('When either one is closed (OR)', 'Když je sepnutý kterýkoli z nich (OR)'), t('When exactly one is closed', 'Když je sepnutý právě jeden'), t('Never: two switches block each other', 'Nikdy: dva spínače se navzájem blokují')], t('In series the current must pass both: one open switch breaks the whole loop.', 'V sérii musí proud projít oběma: jeden rozepnutý spínač přeruší celou smyčku.')),
  },
  {
    id: 'sw-or',
    make: (rng) =>
      choice(rng, t('Two push buttons in parallel, in series with an LED. When is it lit?', 'Dvě tlačítka paralelně, v sérii s LED. Kdy svítí?'), t('When either one, or both, is pressed (OR)', 'Když je stisknuté kterékoli z nich, nebo obě (OR)'), [t('Only when both are pressed (AND)', 'Jen když jsou stisknutá obě (AND)'), t('Only when exactly one is pressed', 'Jen když je stisknuté právě jedno'), t('Always', 'Vždycky')], t('In parallel each button is its own path round the gap: either one closes the loop.', 'Paralelně je každé tlačítko samostatná cesta přes mezeru: smyčku uzavře kterékoli z nich.')),
  },
  {
    id: 'sw-momentary',
    make: (rng) =>
      choice(rng, t('What makes a push button different from a slide switch?', 'Čím se tlačítko liší od posuvného spínače?'), t('It is closed only while you hold it (momentary)', 'Je sepnuté, jen dokud ho držíš (bez aretace)'), [t('It can carry more current', 'Unese větší proud'), t('It has no contacts inside', 'Nemá uvnitř žádné kontakty'), t('It stays closed until pressed again', 'Zůstane sepnuté, dokud ho znovu nestiskneš')], t('A push button springs back when released: a doorbell, not a light switch.', 'Tlačítko se po puštění vrátí zpět: jako zvonek, ne jako vypínač světla.')),
  },
  {
    id: 'sw-combos',
    make(rng) {
      const n = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: t(`A circuit has ${n} on/off switches. How many different on/off combinations must you try to check every case?`, `Obvod má ${n} ${csPlural(n, 'spínač', 'spínače', 'spínačů')}. Kolik různých kombinací zapnuto/vypnuto musíš vyzkoušet, abys prověřil každý případ?`),
        unit: t('combinations', 'kombinací'),
        answer: 2 ** n,
        tolerance: 0,
        explain: t(`Each switch doubles the count: 2^${n} = ${2 ** n}. This is how the game checks your switch circuits.`, `Každý spínač počet zdvojnásobí: 2^${n} = ${2 ** n}. Přesně takhle hra kontroluje tvoje obvody se spínači.`),
      };
    },
  },
  {
    id: 'sw-across-led',
    make: (rng) =>
      choice(rng, t('A switch is wired across an LED (in parallel with it); the resistor stays in series. Closing the switch…', 'Spínač je zapojený paralelně k LED; rezistor zůstává v sérii. Sepnutí spínače…'), t('Turns the LED off: the current takes the switch instead', 'LED zhasne: proud půjde místo ní spínačem'), [t('Turns the LED on', 'LED rozsvítí'), t('Burns the LED out', 'LED spálí'), t('Shorts the battery', 'Zkratuje baterii')], t('A closed switch is nearly a wire, so the LED gets almost no voltage. The resistor still limits the current, so nothing is shorted.', 'Sepnutý spínač je skoro drát, takže LED nedostane skoro žádné napětí. Rezistor dál omezuje proud, takže nic není ve zkratu.')),
  },
  {
    id: 'sw-relay-coil',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [100, 200, 400]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A relay coil of ${r} Ω is switched onto ${v} V. How much current does the coil take?`, `Cívku relé s odporem ${r} Ω připojíš na ${v} V. Jaký proud si cívka vezme?`),
        unit: 'mA',
        answer: ma,
        explain: t(`The coil is a resistance of wire: I = ${v} V / ${r} Ω ≈ ${nice(ma)} mA. More than a small button or chip pin likes to switch.`, `Cívka je odpor drátu: I = ${v} V / ${r} Ω ≈ ${nice(ma)} mA. Víc, než rádo spíná malé tlačítko nebo vývod čipu.`),
      };
    },
  },
  {
    id: 'sw-placement',
    make: (rng) =>
      choice(rng, t('Where does a simple on/off switch for an LED go?', 'Kam patří jednoduchý vypínač pro LED?'), t('In series with the LED, so it breaks the loop when off', 'Do série s LED, aby ve vypnutém stavu přerušil smyčku'), [t('In parallel with the battery', 'Paralelně k baterii'), t('Across the resistor', 'Paralelně k rezistoru'), t('Anywhere on the breadboard, as long as it is near', 'Kamkoli na nepájivé pole, hlavně ať je blízko')], t('Open, the switch is a gap in the only path: no current, no light.', 'Rozepnutý spínač je mezera v jediné cestě: žádný proud, žádné světlo.')),
  },
];

// ------------------------------------------------------------------ Transistors

const TR: QuestionGen[] = [
  {
    id: 'tr-ib',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const rb = pick(rng, [4700, 10000, 22000, 47000]);
      const ua = ((v - 0.7) / rb) * 1e6;
      return {
        kind: 'number',
        prompt: t(`An NPN transistor’s base is fed from ${v} V through ${ohms(rb)}; base to emitter takes about 0.7 V. How much base current flows?`, `Báze tranzistoru NPN je napájená z ${v} V přes ${ohms(rb)}; mezi bází a emitorem je asi 0.7 V. Jaký proud teče do báze?`),
        unit: 'µA',
        answer: ua,
        explain: t(`Ib = (${v} V − 0.7 V) / ${rb} Ω = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ua)} µA.`, `Ib = (${v} V − 0.7 V) / ${rb} Ω = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ua)} µA.`),
      };
    },
  },
  {
    id: 'tr-ic',
    make(rng) {
      const beta = pick(rng, [100, 150, 200, 250]);
      const ib = pick(rng, [20, 40, 50, 80]);
      const ma = (beta * ib) / 1000;
      return {
        kind: 'number',
        prompt: t(`A transistor with gain β = ${beta} gets ${ib} µA into its base, and it is not saturated. What is its collector current?`, `Tranzistor se zesílením β = ${beta} dostává do báze ${ib} µA a není v saturaci. Jaký je jeho kolektorový proud?`),
        unit: 'mA',
        answer: ma,
        explain: t(`Ic = β × Ib = ${beta} × ${ib} µA = ${beta * ib} µA = ${nice(ma)} mA.`, `Ic = β × Ib = ${beta} × ${ib} µA = ${beta * ib} µA = ${nice(ma)} mA.`),
      };
    },
  },
  {
    id: 'tr-beta',
    make(rng) {
      const beta = pick(rng, [120, 150, 180, 200, 250]);
      const ib = pick(rng, [20, 25, 40, 50]);
      const ic = (beta * ib) / 1000;
      return {
        kind: 'number',
        prompt: t(`You measure ${ib} µA into the base and ${nice(ic)} mA into the collector. What is the transistor’s gain β?`, `Naměříš ${ib} µA do báze a ${nice(ic)} mA do kolektoru. Jaké je zesílení tranzistoru β?`),
        unit: '×',
        answer: beta,
        explain: t(`β = Ic / Ib = ${nice(ic)} mA / ${ib} µA = ${beta * ib} µA / ${ib} µA = ${beta}.`, `β = Ic / Ib = ${nice(ic)} mA / ${ib} µA = ${beta * ib} µA / ${ib} µA = ${beta}.`),
      };
    },
  },
  {
    id: 'tr-ie',
    make(rng) {
      const ic = pick(rng, [5, 10, 15, 20]);
      const ib = pick(rng, [0.5, 1, 2]);
      return {
        kind: 'number',
        prompt: t(`A saturated transistor switch: ${ic} mA into the collector, ${ib} mA into the base. How much current leaves the emitter?`, `Tranzistorový spínač v saturaci: ${ic} mA do kolektoru, ${ib} mA do báze. Jaký proud vytéká z emitoru?`),
        unit: 'mA',
        answer: ic + ib,
        tolerance: 0.01,
        explain: t(`Everything that goes in comes out: Ie = Ic + Ib = ${ic} mA + ${ib} mA = ${nice(ic + ib)} mA.`, `Co vteče dovnitř, musí vytéct ven: Ie = Ic + Ib = ${ic} mA + ${ib} mA = ${nice(ic + ib)} mA.`),
      };
    },
  },
  {
    id: 'tr-min-ib',
    make(rng) {
      const ic = pick(rng, [20, 50, 100]);
      const beta = pick(rng, [100, 150, 200]);
      const ua = (ic / beta) * 1000;
      return {
        kind: 'number',
        prompt: t(`A load needs ${ic} mA through the collector, and β = ${beta}. What is the least base current that can let it through?`, `Zátěž potřebuje ${ic} mA kolektorem a β = ${beta}. Jaký nejmenší proud báze ho dokáže propustit?`),
        unit: 'µA',
        answer: ua,
        explain: t(`Ib = Ic / β = ${ic} mA / ${beta} ≈ ${nice(ua)} µA. For a switch, give it several times more, to be sure it saturates.`, `Ib = Ic / β = ${ic} mA / ${beta} ≈ ${nice(ua)} µA. Pro spínač dej několikrát víc, aby určitě přešel do saturace.`),
      };
    },
  },
  {
    id: 'tr-pins',
    make: (rng) =>
      choice(rng, t('A 2N3904 in a TO-92 case, flat face towards you. Which are its pins, left to right?', '2N3904 v pouzdře TO-92, plochou stranou k tobě. Jaké má vývody zleva doprava?'), 'E B C', ['C B E', 'B C E', 'E C B'], t('Emitter, base, collector, flat face towards you: check the datasheet, since other transistors differ.', 'Emitor, báze, kolektor, plochou stranou k tobě: ověř si to v katalogovém listu, jiné tranzistory to mají jinak.')),
  },
  {
    id: 'tr-base-resistor',
    make: (rng) =>
      choice(rng, t('Why does the base always need a resistor?', 'Proč báze vždycky potřebuje rezistor?'), t('Base to emitter is a diode: without a resistor its current shoots up and burns the transistor', 'Mezi bází a emitorem je dioda: bez rezistoru proud vyletí nahoru a spálí tranzistor'), [t('To make the transistor switch faster', 'Aby tranzistor spínal rychleji'), t('The base resistor sets the collector voltage', 'Rezistor v bázi nastavuje napětí kolektoru'), t('It does not; the base can go straight to +', 'Nepotřebuje; báze může jít přímo na +')], t('Like an LED, the base-emitter junction conducts steeply above about 0.7 V. The resistor sets a safe base current.', 'Přechod báze–emitor vede nad asi 0.7 V prudce, stejně jako LED. Rezistor nastaví bezpečný proud báze.')),
  },
  {
    id: 'tr-saturated',
    make: (rng) =>
      choice(rng, t('A transistor switch is fully on (saturated) when…', 'Tranzistorový spínač je plně sepnutý (v saturaci), když…'), t('C to E drops under about 0.3 V and the load gets all it can', 'napětí C–E klesne pod asi 0.3 V a zátěž dostane všechno, co může'), [t('The base current is exactly Ic / β', 'proud báze je přesně Ic / β'), t('The collector current equals the base current', 'kolektorový proud se rovná proudu báze'), t('The base voltage reaches the battery voltage', 'napětí báze dosáhne napětí baterie')], t('With plenty of base current the transistor cannot pass more than the load allows: C–E is nearly a wire.', 'S dostatkem proudu báze tranzistor nemůže propustit víc, než dovolí zátěž: C–E je skoro drát.')),
  },
  {
    id: 'tr-not',
    make: (rng) =>
      choice(rng, t('The base is fed through 10 kΩ, and a button joins the base to −. Pressing the button…', 'Báze je napájená přes 10 kΩ a tlačítko spojuje bázi s −. Stisk tlačítka…'), t('Turns the transistor off: the base current goes through the button instead', 'tranzistor vypne: proud báze půjde místo toho tlačítkem'), [t('Turns the transistor fully on', 'tranzistor plně sepne'), t('Shorts the battery', 'zkratuje baterii'), t('Burns the transistor', 'spálí tranzistor')], t('The button gives the base current an easier way out. The 10 kΩ keeps + from shorting to −: a NOT gate.', 'Tlačítko dá proudu báze snazší cestu ven. Rezistor 10 kΩ brání zkratu + na −: hradlo NOT.')),
  },
];

// ------------------------------------------------------------------ Diodes

const DI: QuestionGen[] = [
  {
    id: 'di-led-current',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [220, 330, 470, 680]);
      const ma = ((v - 0.7 - 2) / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A ${v} V battery, a 1N4001 diode (0.7 V), a red LED (2 V) and ${ohms(r)} in one loop. How much current flows?`, `${v}V baterie, dioda 1N4001 (0.7 V), červená LED (2 V) a ${ohms(r)} v jedné smyčce. Jaký proud teče?`),
        unit: 'mA',
        answer: ma,
        explain: t(`The resistor gets what the diode and LED leave: ${v} − 0.7 − 2 = ${nice(v - 2.7)} V. I = ${nice(v - 2.7)} V / ${ohms(r)} ≈ ${nice(ma)} mA.`, `Na rezistor zbude, co nechá dioda a LED: ${v} − 0.7 − 2 = ${nice(v - 2.7)} V. I = ${nice(v - 2.7)} V / ${ohms(r)} ≈ ${nice(ma)} mA.`),
      };
    },
  },
  {
    id: 'di-resistor-voltage',
    make(rng) {
      const v = pick(rng, [5, 6, 9, 12]);
      return {
        kind: 'number',
        prompt: t(`A ${v} V battery, a silicon diode the right way round and a resistor in series. What does the meter show across the resistor?`, `${v}V baterie, správně otočená křemíková dioda a rezistor v sérii. Co ukáže multimetr na rezistoru?`),
        unit: 'V',
        answer: v - 0.7,
        explain: t(`The conducting diode keeps about 0.7 V: the resistor gets ${v} − 0.7 = ${nice(v - 0.7)} V.`, `Vodivá dioda si nechá asi 0.7 V: rezistor dostane ${v} − 0.7 = ${nice(v - 0.7)} V.`),
      };
    },
  },
  {
    id: 'di-zener-r',
    make(rng) {
      const v = pick(rng, [9, 12, 15]);
      const ma = pick(rng, [5, 10, 15, 20]);
      const r = (v - 5.1) / (ma / 1000);
      return {
        kind: 'number',
        prompt: t(`A 5.1 V zener on a ${v} V supply should carry ${ma} mA. Which series resistor does it need?`, `Zenerovou diodou 5.1 V na napájení ${v} V má téct ${ma} mA. Jaký sériový rezistor potřebuje?`),
        unit: 'Ω',
        answer: r,
        explain: t(`The resistor takes ${v} − 5.1 = ${nice(v - 5.1)} V. R = ${nice(v - 5.1)} V / ${ma} mA ≈ ${nice(r)} Ω.`, `Na rezistoru bude ${v} − 5.1 = ${nice(v - 5.1)} V. R = ${nice(v - 5.1)} V / ${ma} mA ≈ ${nice(r)} Ω.`),
      };
    },
  },
  {
    id: 'di-zener-power',
    make(rng) {
      const ma = pick(rng, [10, 20, 30, 40, 60]);
      const mw = 5.1 * ma;
      return {
        kind: 'number',
        prompt: t(`A BZX55C5V1 (5.1 V zener) carries ${ma} mA. How much power does it turn into heat?`, `BZX55C5V1 (Zenerova dioda 5.1 V) vede ${ma} mA. Jaký výkon mění na teplo?`),
        unit: 'mW',
        answer: mw,
        explain: t(`P = V × I = 5.1 V × ${ma} mA ≈ ${nice(mw)} mW. Its limit is 500 mW.`, `P = V × I = 5.1 V × ${ma} mA ≈ ${nice(mw)} mW. Její limit je 500 mW.`),
      };
    },
  },
  {
    id: 'di-band',
    make: (rng) =>
      choice(rng, t('Which way does a diode let current through?', 'Kterým směrem dioda propouští proud?'), t('From the anode into the cathode: towards the band', 'Z anody do katody: směrem k proužku'), [t('From the band towards the plain end', 'Od proužku k neoznačenému konci'), t('Both ways, but more one way', 'Oběma směry, ale jedním víc'), t('Only when the band faces +', 'Jen když proužek míří k +')], t('The band marks the cathode. Conventional current flows from anode to cathode, in the direction the triangle in the symbol points.', 'Proužek označuje katodu. Proud (technický směr) teče z anody do katody, tam, kam ukazuje trojúhelník ve schematické značce.')),
  },
  {
    id: 'di-reverse',
    make: (rng) =>
      choice(rng, t('A diode is in backwards, in series with a resistor, on 9 V. What does the meter show across the diode?', 'Dioda je zapojená obráceně, v sérii s rezistorem, na 9 V. Co ukáže multimetr na diodě?'), t('About 9 V: nothing flows, so the resistor drops nothing', 'Asi 9 V: nic neteče, takže na rezistoru nic neubyde'), [t('About 0.7 V', 'Asi 0.7 V'), '0 V', t('About 8.3 V', 'Asi 8.3 V')], t('A blocking diode is an open gap. With no current, the resistor drops 0 V, so the whole battery appears across the gap.', 'Nevodivá dioda je rozpojená mezera. Bez proudu je úbytek na rezistoru 0 V, takže celé napětí baterie je na té mezeře.')),
  },
  {
    id: 'di-flyback',
    make: (rng) =>
      choice(rng, t('How does a flyback diode go across a relay coil?', 'Jak se zapojuje ochranná (nulová) dioda k cívce relé?'), t('Across the coil, band towards the + side', 'Paralelně k cívce, proužkem k +'), [t('Across the coil, band towards −', 'Paralelně k cívce, proužkem k −'), t('In series with the coil, band towards −', 'Do série s cívkou, proužkem k −'), t('Across the switch contact', 'Paralelně ke kontaktu spínače')], t('Band to +: while powered it is reversed and idle. When the current is cut, the coil’s current circles through it. Band to −, it would short the supply.', 'Proužek k +: dokud je cívka napájená, je dioda v závěrném směru a nic nedělá. Když se proud přeruší, proud cívky krouží přes ni. Proužkem k − by zkratovala napájení.')),
  },
  {
    id: 'di-steering',
    make: (rng) =>
      choice(rng, t('Two buttons should both light one shared LED, but each also its own. Why diodes from each button, instead of a wire joining them?', 'Dvě tlačítka mají obě rozsvítit jednu společnou LED, ale každé i svou vlastní. Proč diody od každého tlačítka, a ne drát, který je spojí?'), t('A wire joins the buttons: either one would light both own LEDs. Diodes only let current into the shared LED', 'Drát tlačítka propojí: kterékoli by rozsvítilo obě vlastní LED. Diody pustí proud jen do společné LED'), [t('Diodes make the shared LED brighter', 'Diody udělají společnou LED jasnější'), t('A wire would short the battery', 'Drát by zkratoval baterii'), t('Diodes debounce the buttons', 'Diody odstraní zákmity tlačítek')], t('Diodes let current go only one way: from each button into the shared node, never back out to the other button.', 'Diody pustí proud jen jedním směrem: od každého tlačítka do společného uzlu, nikdy zpátky k druhému tlačítku.')),
  },
  {
    id: 'di-zener-load',
    make: (rng) =>
      choice(rng, t('A zener regulator: the load suddenly wants more current than the series resistor can pass. What happens?', 'Stabilizátor se Zenerovou diodou: zátěž najednou chce víc proudu, než sériový rezistor propustí. Co se stane?'), t('The zener gets nothing, stops regulating, and the voltage sags', 'Na Zenerovu diodu nic nezbude, přestane stabilizovat a napětí poklesne'), [t('The zener burns out', 'Zenerova dioda se spálí'), t('The voltage rises above the zener voltage', 'Napětí vystoupí nad Zenerovo napětí'), t('The zener takes current from the load', 'Zenerova dioda vezme proud zátěži')], t('The resistor sets the total. The zener only takes what the load leaves; with nothing left, it is just a blocking diode.', 'Rezistor určuje celkový proud. Zenerova dioda si vezme jen to, co nechá zátěž; když nic nezbude, je to jen nevodivá dioda.')),
  },
  {
    id: 'di-stack',
    make(rng) {
      const k = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: t(`${k} silicon diodes in series, all conducting a few mA. Roughly what voltage is across the whole string?`, `${k} ${csPlural(k, 'křemíková dioda', 'křemíkové diody', 'křemíkových diod')} v sérii, všemi teče pár mA. Jaké napětí je zhruba na celé řadě?`),
        unit: 'V',
        answer: k * 0.7,
        tolerance: 0.05,
        explain: t(`Each conducting diode takes about 0.7 V: ${k} × 0.7 = ${nice(k * 0.7)} V. It barely changes with the current.`, `Každá vodivá dioda si vezme asi 0.7 V: ${k} × 0.7 = ${nice(k * 0.7)} V. S proudem se to skoro nemění.`),
      };
    },
  },
  {
    id: 'di-and',
    make: (rng) =>
      choice(rng, t('A diode AND gate: a resistor pulls the output up to +, each input connects through a diode (band towards the input). One input is at −. The output is…', 'Diodové hradlo AND: rezistor táhne výstup nahoru k +, každý vstup je připojený přes diodu (proužkem ke vstupu). Jeden vstup je na −. Výstup je…'), t('Low, about 0.7 V: that input’s diode pulls it down', 'nízko, asi 0.7 V: dioda toho vstupu ho stáhne dolů'), [t('High: the other input is still at +', 'vysoko: druhý vstup je pořád na +'), t('Exactly half the supply', 'přesně na polovině napájení'), t('Floating: nothing drives it', 'plovoucí: nic ho neřídí')], t('Any input at − conducts through its diode and drags the output down. Only with all inputs at + do the diodes block and the pull-up wins.', 'Kterýkoli vstup na − vede přes svou diodu a stáhne výstup dolů. Jen když jsou všechny vstupy na +, diody nevedou a vyhraje rezistor k +.')),
  },
];

// ------------------------------------------------------------------ Rectifiers

const RE: QuestionGen[] = [
  {
    id: 're-half-peak',
    make(rng) {
      const peak = pick(rng, [6, 9, 12, 15, 24]);
      return {
        kind: 'number',
        prompt: t(`AC with a ${peak} V peak goes through one silicon diode into a resistor. How high do the bumps on the resistor reach?`, `Střídavé napětí s vrcholem ${peak} V jde přes jednu křemíkovou diodu do rezistoru. Kam až sahají vrcholky na rezistoru?`),
        unit: 'V',
        answer: peak - 0.7,
        explain: t(`One diode drop: ${peak} − 0.7 = ${nice(peak - 0.7)} V. And only on every other half-wave.`, `Jeden úbytek na diodě: ${peak} − 0.7 = ${nice(peak - 0.7)} V. A jen v každé druhé půlvlně.`),
      };
    },
  },
  {
    id: 're-bridge-peak',
    make(rng) {
      const peak = pick(rng, [6, 9, 12, 15, 24]);
      return {
        kind: 'number',
        prompt: t(`AC with a ${peak} V peak feeds a bridge of four silicon diodes and a resistor. What is the peak voltage on the resistor?`, `Střídavé napětí s vrcholem ${peak} V napájí můstek ze čtyř křemíkových diod a rezistor. Jaké je vrcholové napětí na rezistoru?`),
        unit: 'V',
        answer: peak - 1.4,
        explain: t(`Two diodes conduct in each half: ${peak} − 2 × 0.7 = ${nice(peak - 1.4)} V, on every half-wave.`, `V každé půlvlně vedou dvě diody: ${peak} − 2 × 0.7 = ${nice(peak - 1.4)} V, v každé půlvlně.`),
      };
    },
  },
  {
    id: 're-dc-meter',
    make: (rng) =>
      choice(rng, t('A DC voltmeter on a 9 V peak, 50 Hz sine (no diode) shows about…', 'Stejnosměrný voltmetr na sinusovce s vrcholem 9 V a 50 Hz (bez diody) ukáže asi…'), t('0 V: the + and − halves average out', '0 V: kladná a záporná půlvlna se vyprůměrují'), ['9 V', '6.4 V', '18 V'], t('A DC meter averages; a symmetric sine averages to zero. To see AC, use a scope (or the meter’s AC range).', 'Stejnosměrný rozsah průměruje; souměrná sinusovka má průměr nula. Na střídavé napětí použij osciloskop (nebo střídavý rozsah multimetru).')),
  },
  {
    id: 're-ripple',
    make(rng) {
      const ma = pick(rng, [10, 20, 30, 50]);
      const uf = pick(rng, [220, 470, 1000, 2200]);
      const v = ma / 1000 / (50 * uf * 1e-6);
      return {
        kind: 'number',
        prompt: t(`A half-wave rectifier on 50 Hz, a ${uf} µF capacitor, and the load draws ${ma} mA. About how big is the ripple?`, `Jednocestný usměrňovač na 50 Hz, kondenzátor ${uf} µF a zátěž odebírá ${ma} mA. Jak velké je zhruba zvlnění?`),
        unit: 'V',
        answer: v,
        tolerance: 0.05,
        explain: t(`Ripple ≈ I ÷ (f × C) = ${ma} mA ÷ (50 Hz × ${uf} µF) ≈ ${nice(v)} V.`, `Zvlnění ≈ I ÷ (f × C) = ${ma} mA ÷ (50 Hz × ${uf} µF) ≈ ${nice(v)} V.`),
      };
    },
  },
  {
    id: 're-cap-needed',
    make(rng) {
      const ma = pick(rng, [20, 40, 50, 100]);
      const ripple = pick(rng, [0.5, 1, 2]);
      const uf = (ma / 1000 / (100 * ripple)) * 1e6;
      return {
        kind: 'number',
        prompt: t(`A bridge rectifier on 50 Hz (so 100 refills a second) feeds ${ma} mA. Which capacitance keeps the ripple to ${ripple} V?`, `Můstkový usměrňovač na 50 Hz (tedy 100 dobití za sekundu) dodává ${ma} mA. Jaká kapacita udrží zvlnění na ${ripple} V?`),
        unit: 'µF',
        answer: uf,
        tolerance: 0.05,
        explain: t(`C ≈ I ÷ (f × ripple) = ${ma} mA ÷ (100 Hz × ${ripple} V) ≈ ${nice(uf)} µF. Then pick the next bigger standard value.`, `C ≈ I ÷ (f × zvlnění) = ${ma} mA ÷ (100 Hz × ${ripple} V) ≈ ${nice(uf)} µF. Pak vyber nejbližší vyšší řadovou hodnotu.`),
      };
    },
  },
  {
    id: 're-full-vs-half',
    make: (rng) =>
      choice(rng, t('Same load, same capacitor: you swap a half-wave rectifier for a bridge. The ripple…', 'Stejná zátěž, stejný kondenzátor: jednocestný usměrňovač vyměníš za můstek. Zvlnění…'), t('Halves: the capacitor is refilled twice as often', 'se zmenší na polovinu: kondenzátor se dobíjí dvakrát častěji'), [t('Doubles', 'se zdvojnásobí'), t('Stays the same', 'zůstane stejné'), t('Disappears completely', 'úplně zmizí')], t('A bridge passes both halves: 100 refills a second instead of 50, so the capacitor has half as long to sag.', 'Můstek propustí obě půlvlny: 100 dobití za sekundu místo 50, takže kondenzátor má na pokles poloviční čas.')),
  },
  {
    id: 're-polarity',
    make: (rng) =>
      choice(rng, t('Where does the stripe of an electrolytic capacitor go in a rectifier?', 'Kam patří proužek elektrolytického kondenzátoru v usměrňovači?'), t('To the − side (the stripe marks the negative leg)', 'K − (proužek označuje zápornou nožičku)'), [t('To the + side', 'K +'), t('Either way, it does not matter', 'Kamkoli, na tom nezáleží'), t('Towards the AC source', 'Ke zdroji střídavého napětí')], t('Electrolytics are polarised: the stripe is −. Backwards they heat up and can pop.', 'Elektrolytické kondenzátory mají polaritu: proužek je −. Obráceně se zahřívají a můžou bouchnout.')),
  },
  {
    id: 're-load-ripple',
    make: (rng) =>
      choice(rng, t('A smoothed supply: the load suddenly draws three times the current. The ripple becomes…', 'Vyfiltrovaný zdroj: zátěž najednou odebírá trojnásobný proud. Zvlnění bude…'), t('About three times bigger', 'asi třikrát větší'), [t('About three times smaller', 'asi třikrát menší'), t('The same', 'stejné'), t('Zero', 'nulové')], t('Ripple ≈ I ÷ (f × C): it grows in proportion to the current the capacitor must deliver between refills.', 'Zvlnění ≈ I ÷ (f × C): roste úměrně proudu, který musí kondenzátor dodat mezi dobitími.')),
  },
];

// ------------------------------------------------------------------ RLC Passives

const RLC: QuestionGen[] = [
  {
    id: 'rlc-tau',
    make(rng) {
      const r = pick(rng, [1000, 2200, 4700, 10000, 47000]);
      const uf = pick(rng, [100, 220, 470, 1000]);
      const tau = r * uf * 1e-6;
      return {
        kind: 'number',
        prompt: t(`A ${ohms(r)} resistor charges a ${uf} µF capacitor. What is the time constant τ?`, `Rezistor ${ohms(r)} nabíjí kondenzátor ${uf} µF. Jaká je časová konstanta τ?`),
        unit: 's',
        answer: tau,
        explain: t(`τ = R × C = ${r} Ω × ${uf / 1e6} F = ${nice(tau)} s.`, `τ = R × C = ${r} Ω × ${uf / 1e6} F = ${nice(tau)} s.`),
      };
    },
  },
  {
    id: 'rlc-63',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      return {
        kind: 'number',
        prompt: t(`An empty capacitor charges from ${v} V through a resistor. What voltage does it reach after one time constant?`, `Prázdný kondenzátor se nabíjí z ${v} V přes rezistor. Jakého napětí dosáhne po jedné časové konstantě?`),
        unit: 'V',
        answer: v * 0.632,
        tolerance: 0.03,
        explain: t(`After τ it has 63 % of the way: 0.63 × ${v} V ≈ ${nice(v * 0.632)} V.`, `Po τ má za sebou 63 % cesty: 0.63 × ${v} V ≈ ${nice(v * 0.632)} V.`),
      };
    },
  },
  {
    id: 'rlc-full',
    make: (rng) =>
      choice(rng, t('After about how many time constants is a charging capacitor as good as full (over 99 %)?', 'Zhruba po kolika časových konstantách je nabíjený kondenzátor prakticky plný (přes 99 %)?'), t('Five', 'Po pěti'), [t('One', 'Po jedné'), t('Two', 'Po dvou'), t('Never, it only gets to 63 %', 'Nikdy, dostane se jen na 63 %')], t('1τ: 63 %, 2τ: 86 %, 3τ: 95 %, 5τ: over 99 %. Engineers call 5τ “done”.', '1τ: 63 %, 2τ: 86 %, 3τ: 95 %, 5τ: přes 99 %. Inženýři po 5τ říkají „hotovo“.')),
  },
  {
    id: 'rlc-parallel',
    make(rng) {
      const a = pick(rng, [100, 220, 470]);
      const b = pick(rng, [470, 1000, 2200]);
      return {
        kind: 'number',
        prompt: t(`A ${a} µF and a ${b} µF capacitor side by side (in parallel). What capacitance do they make together?`, `Kondenzátor ${a} µF a kondenzátor ${b} µF vedle sebe (paralelně). Jakou kapacitu mají dohromady?`),
        unit: 'µF',
        answer: a + b,
        explain: t(`In parallel, capacitances add: ${a} + ${b} = ${a + b} µF. (The opposite of resistors.)`, `Paralelně se kapacity sčítají: ${a} + ${b} = ${a + b} µF. (Opačně než u rezistorů.)`),
      };
    },
  },
  {
    id: 'rlc-series',
    make(rng) {
      const c = pick(rng, [220, 470, 1000, 2200]);
      return {
        kind: 'number',
        prompt: t(`Two ${c} µF capacitors in series. What capacitance do they make?`, `Dva kondenzátory ${c} µF v sérii. Jakou kapacitu mají dohromady?`),
        unit: 'µF',
        answer: c / 2,
        explain: t(`Two equal capacitors in series give half: ${c} ÷ 2 = ${nice(c / 2)} µF. In exchange, each sees only half the voltage.`, `Dva stejné kondenzátory v sérii dají polovinu: ${c} ÷ 2 = ${nice(c / 2)} µF. Výměnou za to je na každém jen polovina napětí.`),
      };
    },
  },
  {
    id: 'rlc-energy',
    make(rng) {
      const uf = pick(rng, [470, 1000, 2200]);
      const v = pick(rng, [5, 9, 12]);
      const mj = 0.5 * uf * 1e-6 * v * v * 1000;
      return {
        kind: 'number',
        prompt: t(`How much energy does a ${uf} µF capacitor hold at ${v} V?`, `Kolik energie má kondenzátor ${uf} µF nabitý na ${v} V?`),
        unit: 'mJ',
        answer: mj,
        tolerance: 0.03,
        explain: t(`E = ½ × C × V² = ½ × ${uf / 1e6} F × ${v}² V² ≈ ${nice(mj)} mJ.`, `E = ½ × C × V² = ½ × ${uf / 1e6} F × ${v}² V² ≈ ${nice(mj)} mJ.`),
      };
    },
  },
  {
    id: 'rlc-rating',
    make: (rng) =>
      choice(rng, t('A 1000 µF electrolytic rated 6.3 V goes straight across a 9 V battery. What happens?', 'Elektrolytický kondenzátor 1000 µF na 6.3 V připojíš přímo na 9V baterii. Co se stane?'), t('It is over its rating: the oxide breaks down and it can pop', 'Je nad svým jmenovitým napětím: oxid se prorazí a kondenzátor může bouchnout'), [t('It charges to 6.3 V and stops there', 'Nabije se na 6.3 V a tam se zastaví'), t('Nothing, the rating is only a recommendation', 'Nic, jmenovité napětí je jen doporučení'), t('It charges to 9 V more slowly', 'Nabije se na 9 V, jen pomaleji')], t('The rated voltage is a hard limit. Above it the insulating oxide fails; pick a rating well above what the capacitor will see.', 'Jmenovité napětí je tvrdá mez. Nad ní izolační oxid selže; vyber kondenzátor na napětí s dobrou rezervou nad tím, co na něm bude.')),
  },
  {
    id: 'rlc-smd3',
    make(rng) {
      const [code, value] = pick(rng, [['471', 470], ['102', 1000], ['472', 4700], ['103', 10000], ['221', 220], ['333', 33000]] as [string, number][]);
      return {
        kind: 'number',
        prompt: t(`An SMD resistor is marked “${code}”. What is its resistance?`, `SMD rezistor je označený „${code}“. Jaký má odpor?`),
        unit: 'Ω',
        answer: value,
        explain: t(`Two digits, then that many zeros: ${code.slice(0, 2)} and ${code[2]} zero${code[2] === '1' ? '' : 's'} = ${value} Ω.`, `Dvě číslice a za nimi tolik nul: ${code.slice(0, 2)} a ${code[2]} ${csPlural(Number(code[2]), 'nula', 'nuly', 'nul')} = ${value} Ω.`),
      };
    },
  },
  {
    id: 'rlc-smd-r',
    make: (rng) =>
      choice(rng, t('An SMD resistor is marked “4R7”. What is it?', 'SMD rezistor je označený „4R7“. Co to je?'), '4.7 Ω', ['47 Ω', '4.7 kΩ', '470 Ω'], t('R stands for the decimal point: 4R7 = 4.7 Ω, 68R0 = 68 Ω.', 'R stojí místo desetinné tečky: 4R7 = 4.7 Ω, 68R0 = 68 Ω.')),
  },
  {
    id: 'rlc-coil-dc',
    make: (rng) =>
      choice(rng, t('A 100 mH inductor with 25 Ω of copper sits in a steady DC circuit. What does it look like to the circuit?', 'Cívka 100 mH s odporem mědi 25 Ω je v ustáleném stejnosměrném obvodu. Jak se obvodu jeví?'), t('A 25 Ω resistor', 'Jako rezistor 25 Ω'), [t('An open circuit', 'Jako rozpojený obvod'), t('A short at first, then an open circuit', 'Nejdřív jako zkrat, pak jako rozpojený obvod'), t('A 100 Ω resistor', 'Jako rezistor 100 Ω')], t('On steady DC a coil is just its copper. Its inductance only matters while the current changes.', 'V ustáleném stejnosměrném obvodu je cívka jen svá měď. Její indukčnost se projeví, jen když se proud mění.')),
  },
  {
    id: 'rlc-coil-kick',
    make: (rng) =>
      choice(rng, t('Current flows through a coil; you open the switch. Why can a big voltage appear?', 'Cívkou teče proud; rozepneš spínač. Proč se může objevit velké napětí?'), t('The coil keeps its current flowing and raises the voltage until it finds a path', 'Cívka udržuje svůj proud a zvyšuje napětí, dokud nenajde cestu'), [t('The battery’s voltage adds up inside the coil', 'Napětí baterie se v cívce sčítá'), t('The switch stores charge like a capacitor', 'Spínač uchovává náboj jako kondenzátor'), t('It cannot: a coil only ever drops voltage', 'Nemůže: na cívce napětí vždycky jen ubývá')], t('A coil fights changes of current. Cut off, its field drives the current on, at whatever voltage that takes: an arc at the contact, or a flash through an LED.', 'Cívka se brání změnám proudu. Když ji odpojíš, její pole žene proud dál, s jakýmkoli napětím, které je k tomu potřeba: jiskra na kontaktu nebo záblesk LED.')),
  },
];

// ------------------------------------------------------------------ Logic Gates

const GATES: Record<string, (a: boolean, b: boolean) => boolean> = {
  AND: (a, b) => a && b,
  OR: (a, b) => a || b,
  NAND: (a, b) => !(a && b),
  NOR: (a, b) => !(a || b),
  XOR: (a, b) => a !== b,
};
const b01 = (x: boolean): string => (x ? '1' : '0');

const LG: QuestionGen[] = [
  {
    id: 'lg-eval',
    make(rng) {
      const gate = pick(rng, Object.keys(GATES));
      const a = rng() < 0.5;
      const b = rng() < 0.5;
      const out = GATES[gate](a, b);
      const rule = { AND: t('1 only when both are 1', '1 jen když jsou oba 1'), OR: t('1 when at least one is 1', '1 když je aspoň jeden 1'), NAND: t('0 only when both are 1', '0 jen když jsou oba 1'), NOR: t('1 only when both are 0', '1 jen když jsou oba 0'), XOR: t('1 when they differ', '1 když se liší') }[gate];
      return choice(rng, t(`A ${gate} gate gets A = ${b01(a)} and B = ${b01(b)}. What is its output?`, `Hradlo ${gate} dostane A = ${b01(a)} a B = ${b01(b)}. Jaký je jeho výstup?`), b01(out), [b01(!out)], t(`${gate}: ${rule}. So ${b01(a)} ${gate} ${b01(b)} = ${b01(out)}.`, `${gate}: ${rule}. Takže ${b01(a)} ${gate} ${b01(b)} = ${b01(out)}.`));
    },
  },
  {
    id: 'lg-which',
    make(rng) {
      const gate = pick(rng, ['AND', 'OR', 'NAND', 'NOR']);
      const table = [false, true].flatMap((a) => [false, true].map((b) => `${b01(a)}${b01(b)}→${b01(GATES[gate](a, b))}`)).join(', ');
      return choice(rng, t(`Which gate has this truth table (A B → out): ${table}?`, `Které hradlo má tuto pravdivostní tabulku (A B → výstup): ${table}?`), gate, ['AND', 'OR', 'NAND', 'NOR', 'XOR'].filter((g) => g !== gate).slice(0, 3), t(`Read the rows: ${table}. That is ${gate}.`, `Přečti řádky: ${table}. To je ${gate}.`));
    },
  },
  {
    id: 'lg-rows',
    make(rng) {
      const n = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: t(`How many rows does the truth table of a gate with ${n} inputs have?`, `Kolik řádků má pravdivostní tabulka hradla s ${n} vstupy?`),
        unit: t('rows', 'řádků'),
        answer: 2 ** n,
        tolerance: 0,
        explain: t(`Each input is 0 or 1, so the combinations double with every input: 2^${n} = ${2 ** n}.`, `Každý vstup je 0 nebo 1, takže s každým vstupem se počet kombinací zdvojnásobí: 2^${n} = ${2 ** n}.`),
      };
    },
  },
  {
    id: 'lg-ib',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const rb = pick(rng, [4700, 10000, 22000]);
      const ma = (v - 0.7) / rb * 1000;
      return {
        kind: 'number',
        prompt: t(`An input switch feeds a gate transistor’s base from ${v} V through ${ohms(rb)}. How much current does the input carry (base–emitter takes 0.7 V)?`, `Vstupní spínač napájí bázi tranzistoru hradla z ${v} V přes ${ohms(rb)}. Jaký proud vstupem teče (na přechodu báze–emitor je 0.7 V)?`),
        unit: 'mA',
        answer: ma,
        explain: t(`I = (${v} V − 0.7 V) / ${ohms(rb)} = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ma)} mA: only a trickle, while the transistor switches the LED’s full current.`, `I = (${v} V − 0.7 V) / ${ohms(rb)} = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ma)} mA: jen malinký proud, zatímco tranzistor spíná plný proud LED.`),
      };
    },
  },
  {
    id: 'lg-ibmin',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [330, 470, 680]);
      const beta = pick(rng, [100, 150, 200]);
      const ic = (v - 2) / r;
      const ua = (ic / beta) * 1e6;
      return {
        kind: 'number',
        prompt: t(`A gate’s transistor switches a red LED (2 V) with ${r} Ω from ${v} V. Its gain is β = ${beta}. What is the least base current that lets the full LED current flow?`, `Tranzistor hradla spíná červenou LED (2 V) s ${r} Ω z ${v} V. Jeho zesílení je β = ${beta}. Jaký nejmenší proud báze nechá téct plný proud LED?`),
        unit: 'µA',
        answer: ua,
        explain: t(`The LED wants Ic = (${v} − 2) V / ${r} Ω ≈ ${nice(ic * 1000)} mA. Ib = Ic / β = ${nice(ic * 1000)} mA / ${beta} ≈ ${nice(ua)} µA. Real gates give several times more, to be sure it saturates.`, `LED chce Ic = (${v} − 2) V / ${r} Ω ≈ ${nice(ic * 1000)} mA. Ib = Ic / β = ${nice(ic * 1000)} mA / ${beta} ≈ ${nice(ua)} µA. Skutečná hradla dávají několikrát víc, aby tranzistor určitě přešel do saturace.`),
      };
    },
  },
  {
    id: 'lg-led-off',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [330, 470, 680, 1000]);
      const ma = ((v - 2) / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A NOR gate: + ${v} V → ${ohms(r)} → output → red LED (2 V) → −, transistors from the output to −. Both inputs are 0. How much current does the LED get?`, `Hradlo NOR: + ${v} V → ${ohms(r)} → výstup → červená LED (2 V) → −, tranzistory z výstupu na −. Oba vstupy jsou 0. Jaký proud dostane LED?`),
        unit: 'mA',
        answer: ma,
        explain: t(`With both inputs 0 both transistors are off and steal nothing: the LED gets (${v} V − 2 V) / ${r} Ω ≈ ${nice(ma)} mA.`, `Když jsou oba vstupy 0, oba tranzistory jsou vypnuté a nic neberou: LED dostane (${v} V − 2 V) / ${r} Ω ≈ ${nice(ma)} mA.`),
      };
    },
  },
  {
    id: 'lg-stacked',
    make: (rng) =>
      choice(rng, t('Two transistors are stacked (one’s emitter into the other’s collector) between the output and −, with the LED fed from + through a resistor to the output. Which gate is it?', 'Dva tranzistory jsou nad sebou (emitor jednoho do kolektoru druhého) mezi výstupem a −, LED je napájená z + přes rezistor do výstupu. Které hradlo to je?'), 'NAND', ['AND', 'NOR', 'OR'], t('The output is pulled down (LED dark) only when both transistors are on: NOT (A AND B) = NAND.', 'Výstup se stáhne dolů (LED nesvítí), jen když jsou oba tranzistory sepnuté: NOT (A AND B) = NAND.')),
  },
  {
    id: 'lg-base-r',
    make: (rng) =>
      choice(rng, t('Why does every gate input feed its transistor’s base through 10 kΩ, and not straight from the switch?', 'Proč každý vstup hradla napájí bázi svého tranzistoru přes 10 kΩ, a ne přímo ze spínače?'), t('The base–emitter junction is a diode: without a resistor the current shoots up and burns it', 'Přechod báze–emitor je dioda: bez rezistoru proud vyletí nahoru a spálí ho'), [t('To make the gate slower, so it does not flicker', 'Aby bylo hradlo pomalejší a neblikalo'), t('The resistor adds 10 kΩ of gain', 'Rezistor přidá 10 kΩ zesílení'), t('So that the LED gets more current', 'Aby LED dostala víc proudu')], t('Base to emitter takes about 0.7 V, then the current rises steeply. The resistor sets a safe base current: (9 − 0.7) V / 10 kΩ ≈ 0.83 mA.', 'Mezi bází a emitorem je asi 0.7 V a nad tím proud prudce roste. Rezistor nastaví bezpečný proud báze: (9 − 0.7) V / 10 kΩ ≈ 0.83 mA.')),
  },
  {
    id: 'lg-demorgan',
    make: (rng) =>
      choice(rng, t('Which is the same as NOT (A AND B)?', 'Co je totéž jako NOT (A AND B)?'), '(NOT A) OR (NOT B)', ['(NOT A) AND (NOT B)', 'A OR B', 'NOT (A OR B)'], t('De Morgan’s law: inverting an AND turns it into an OR of the inverted inputs. NAND is 0 only when both are 1, so it is 1 whenever at least one input is 0.', 'De Morganův zákon: negací AND vznikne OR negovaných vstupů. NAND je 0 jen tehdy, když jsou oba vstupy 1, takže je 1 vždy, když je aspoň jeden vstup 0.')), // i18n-ignore (logic expressions)
  },
  {
    id: 'lg-universal',
    make: (rng) =>
      choice(rng, t('You join both inputs of a NAND gate together. What does it become?', 'Spojíš oba vstupy hradla NAND dohromady. Co z něj bude?'), t('A NOT gate', 'Hradlo NOT'), [t('An AND gate', 'Hradlo AND'), t('An OR gate', 'Hradlo OR'), t('A wire: out = in', 'Drát: výstup = vstup')], t('With A = B the table has only 00→1 and 11→0: the output is the input inverted. That is how NAND alone builds every other gate.', 'S A = B má tabulka jen 00→1 a 11→0: výstup je negovaný vstup. Takhle se ze samotných NAND dá postavit každé jiné hradlo.')),
  },
];

// ------------------------------------------------------------------ Switch Logic

const SL: QuestionGen[] = [
  {
    id: 'sl-series',
    make: (rng) =>
      choice(rng, t('Two switches in series in the LED’s path. Which logic do they make?', 'Dva spínače v sérii v cestě LED. Jakou logiku tvoří?'), 'AND', ['OR', 'NOT', 'NOR'], t('The current must pass both: the LED lights only when both are closed. 1 · 1 = 1, any 0 gives 0.', 'Proud musí projít oběma: LED svítí, jen když jsou sepnuté oba. 1 · 1 = 1, jakákoli 0 dá 0.')),
  },
  {
    id: 'sl-parallel',
    make: (rng) =>
      choice(rng, t('Two switches side by side (in parallel) in the LED’s path. Which logic do they make?', 'Dva spínače vedle sebe (paralelně) v cestě LED. Jakou logiku tvoří?'), 'OR', ['AND', 'NAND', 'NOT'], t('Either switch gives the current a road: one closed is enough.', 'Každý ze spínačů dá proudu cestu: stačí jeden sepnutý.')),
  },
  {
    id: 'sl-across',
    make(rng) {
      const series = rng() < 0.5;
      const gate = series ? 'NAND' : 'NOR';
      const how = series ? t('in series', 'v sérii') : t('side by side', 'vedle sebe');
      const why = series ? t('series (AND) turned upside down is NAND', 'sériové zapojení (AND) obrácené naruby je NAND') : t('parallel (OR) turned upside down is NOR', 'paralelní zapojení (OR) obrácené naruby je NOR');
      return choice(
        rng,
        t(`Two switches ${how} across the LED (from the point between resistor and LED to −). What is the LED?`, `Dva spínače ${how} paralelně k LED (z bodu mezi rezistorem a LED na −). Co je LED?`),
        gate,
        [series ? 'AND' : 'OR', series ? 'NOR' : 'NAND', 'NOT'],
        t(`Closed, they carry the current past the LED, so the LED is the opposite of what the switches conduct: ${why}.`, `Sepnuté vedou proud mimo LED, takže LED dělá opak toho, co spínače vedou: ${why}.`),
      );
    },
  },
  {
    id: 'sl-eval',
    make(rng) {
      const [a, b, c] = [rng() < 0.5, rng() < 0.5, rng() < 0.5];
      const out = a && (b || c);
      return choice(rng, t(`A machine runs for A AND (B OR C). A = ${b01(a)}, B = ${b01(b)}, C = ${b01(c)}. Does it run?`, `Stroj běží pro A AND (B OR C). A = ${b01(a)}, B = ${b01(b)}, C = ${b01(c)}. Běží?`), out ? t('Yes (1)', 'Ano (1)') : t('No (0)', 'Ne (0)'), [out ? t('No (0)', 'Ne (0)') : t('Yes (1)', 'Ano (1)')], t(`B OR C = ${b01(b || c)}; A AND that = ${b01(a)} AND ${b01(b || c)} = ${b01(out)}.`, `B OR C = ${b01(b || c)}; A AND tohle = ${b01(a)} AND ${b01(b || c)} = ${b01(out)}.`));
    },
  },
  {
    id: 'sl-rows',
    make(rng) {
      const n = pick(rng, [2, 3, 4]);
      return { kind: 'number', prompt: t(`A control panel has ${n} switches. How many combinations must you try to test its logic completely?`, `Ovládací panel má ${n} spínače. Kolik kombinací musíš vyzkoušet, abys jeho logiku otestoval úplně?`), unit: t('rows', 'řádků'), answer: 2 ** n, tolerance: 0, explain: t(`Each switch is on or off: 2 · 2 … = 2^${n} = ${2 ** n} rows.`, `Každý spínač je zapnutý nebo vypnutý: 2 · 2 … = 2^${n} = ${2 ** n} řádků.`) };
    },
  },
  {
    id: 'sl-bypass',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [220, 330, 470, 680]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A NOT gate from a switch: + ${v} V → ${ohms(r)} → LED → −, the switch from between resistor and LED to −. With the switch closed, how much current flows through it?`, `Hradlo NOT ze spínače: + ${v} V → ${ohms(r)} → LED → −, spínač z bodu mezi rezistorem a LED na −. Jaký proud teče sepnutým spínačem?`),
        unit: 'mA',
        answer: ma,
        explain: t(`Closed, the switch puts the resistor straight across the battery (the LED gets 0 V and is dark): I = ${v} V / ${ohms(r)} ≈ ${nice(ma)} mA. That is why the resistor must stay: without it the switch would short the battery.`, `Sepnutý spínač připojí rezistor přímo na baterii (LED dostane 0 V a nesvítí): I = ${v} V / ${ohms(r)} ≈ ${nice(ma)} mA. Proto tam rezistor musí zůstat: bez něj by spínač zkratoval baterii.`),
      };
    },
  },
  {
    id: 'sl-notnot',
    make: (rng) => choice(rng, t('Two NOT gates one after the other. What comes out?', 'Dvě hradla NOT za sebou. Co vyjde ven?'), t('The input, unchanged', 'Vstup, beze změny'), [t('Always 0', 'Vždy 0'), t('Always 1', 'Vždy 1'), t('The input, inverted', 'Vstup, negovaný')], t('Inverting twice brings you back: NOT (NOT A) = A.', 'Dvojí negace tě vrátí zpátky: NOT (NOT A) = A.')),
  },
];

// ------------------------------------------------------------------ First Lines (PCB)

const FLN: QuestionGen[] = [
  {
    id: 'fln-ratsnest',
    make: (rng) =>
      choice(rng, t('In the board editor, what are the thin white lines between pads?', 'Co jsou v editoru desky tenké bílé čáry mezi ploškami?'), t('The ratsnest: connections the schematic wants that are not copper yet', 'Ratsnest (vzdušné spoje): propojení, která chce schéma, ale ještě nejsou z mědi'), [t('Tracks already routed on the bottom layer', 'Spoje už vedené ve spodní vrstvě'), t('The board outline', 'Obrys desky'), t('Where the drill goes', 'Kde se bude vrtat')], t('Each line is a connection still missing. Route a track along it and it disappears; none left means every net is joined.', 'Každá čára je propojení, které ještě chybí. Veď podél ní spoj a zmizí; když žádná nezbude, jsou propojené všechny sítě.')),
  },
  {
    id: 'fln-cross',
    make: (rng) =>
      choice(rng, t('Two tracks of different nets cross each other on F.Cu. What happens?', 'Dva spoje různých sítí se na F.Cu kříží. Co se stane?'), t('A short circuit: copper that touches is one wire', 'Zkrat: měď, která se dotýká, je jeden vodič'), [t('Nothing, tracks are insulated', 'Nic, spoje jsou izolované'), t('The upper one wins', 'Vyhraje ten horní'), t('DRC adds a via', 'DRC přidá prokov')], t('Tracks on one layer are bare copper on the same surface: where they cross they join. To cross, one of them must go to the other layer.', 'Spoje v jedné vrstvě jsou holá měď na stejném povrchu: kde se kříží, tam se spojí. Aby se mohly křížit, jeden z nich musí přejít do druhé vrstvy.')),
  },
  {
    id: 'fln-smd-bottom',
    make: (rng) =>
      choice(rng, t('A track on the bottom layer (B.Cu) runs to an SMD resistor on the top. How does it get there?', 'Spoj ve spodní vrstvě (B.Cu) vede k SMD rezistoru nahoře. Jak se k němu dostane?'), t('Through a via, then the last bit on top', 'Přes prokov a poslední kousek nahoře'), [t('Straight onto the pad: pads are on both sides', 'Přímo na plošku: plošky jsou na obou stranách'), t('Through the resistor’s leg hole', 'Otvorem pro nožičku rezistoru'), t('It cannot: SMD parts only take top tracks, ever', 'Nijak: k SMD součástkám vedou vždy jen horní spoje')], t('An SMD pad is copper on the top surface only, with no hole. A via is the plated hole that carries the track up.', 'SMD ploška je měď jen na horním povrchu, bez otvoru. Prokov je pokovený otvor, který spoj převede nahoru.')),
  },
  {
    id: 'fln-tht',
    make: (rng) =>
      choice(rng, t('Why can a through-hole (THT) pad be reached from either layer?', 'Proč se k plošce pro vývodovou součástku (THT) dá dostat z kterékoli vrstvy?'), t('Its drilled hole is plated: the pad is copper on top, bottom and inside', 'Její vrtaný otvor je pokovený: ploška je měď nahoře, dole i uvnitř'), [t('THT pads are bigger', 'THT plošky jsou větší'), t('The leg bends over on the bottom', 'Nožička se dole ohne'), t('It cannot: only from the top', 'Nedá: jen shora')], t('The plated hole joins the pad on both sides, just like a via does.', 'Pokovený otvor spojí plošku na obou stranách, přesně jako prokov.')),
  },
  {
    id: 'fln-0805',
    make: (rng) =>
      choice(rng, t('An 0805 resistor measures about…', 'Rezistor 0805 měří asi…'), '2.0 × 1.25 mm', ['8 × 5 mm', '0.8 × 0.5 mm', '20 × 12.5 mm'], t('0805 is 0.08 × 0.05 inch: about 2.0 × 1.25 mm (metric name 2012).', '0805 znamená 0.08 × 0.05 palce: asi 2.0 × 1.25 mm (metrické označení 2012).')),
  },
  {
    id: 'fln-why-smd',
    make: (rng) =>
      choice(rng, t('Why are nearly all boards made with surface-mount parts today?', 'Proč se dnes skoro všechny desky dělají se součástkami pro povrchovou montáž?'), t('Smaller, no drilling, both sides usable, and machines place them fast', 'Jsou menší, nic se nevrtá, dají se využít obě strany a stroje je osazují rychle'), [t('They carry more current', 'Snesou větší proud'), t('They are easier to solder by hand', 'Snáz se pájejí ručně'), t('Through-hole parts are no longer made', 'Vývodové součástky se už nevyrábějí')], t('Hand soldering and strength favour through-hole; size, cost and automatic assembly favour SMD.', 'Ruční pájení a pevnost mluví pro vývodové součástky; velikost, cena a automatické osazování pro SMD.')),
  },
  {
    id: 'fln-led-pad',
    make: (rng) =>
      choice(rng, t('On a KiCad LED footprint, pad 1 is the square one. What is it?', 'Na pouzdru (footprintu) LED v KiCadu je ploška 1 ta čtvercová. Co to je?'), t('The cathode (K), the − side', 'Katoda (K), strana −'), [t('The anode (A), the + side', 'Anoda (A), strana +'), t('Either: LEDs do not care', 'Kterákoli: LED je to jedno'), t('A mounting pad, not connected', 'Montážní ploška, nepřipojená')], t('Pad 1 of a diode or LED is the cathode, marked square; the silkscreen flat or bracket is on that side too.', 'Ploška 1 diody nebo LED je katoda, označená čtvercem; zploštění nebo závorka v potisku je taky na té straně.')),
  },
  {
    id: 'fln-gap',
    make(rng) {
      const pitch = pick(rng, [0.6, 0.635, 0.8, 1.0, 1.27]);
      const w = pick(rng, [0.2, 0.25, 0.3, 0.4]);
      const gap = pitch - w;
      const verdict = gap >= 0.2 ? t('That passes a 0.2 mm clearance rule.', 'To splní pravidlo izolační mezery 0.2 mm.') : t('Under the 0.2 mm rule: DRC would complain.', 'Pod pravidlem 0.2 mm: DRC by si stěžovalo.');
      return {
        kind: 'number',
        prompt: t(`Two parallel tracks, each ${w} mm wide, run with their centre lines ${pitch} mm apart. How wide is the copper-free gap between them?`, `Dva rovnoběžné spoje, každý ${w} mm široký, mají osy ${pitch} mm od sebe. Jak široká je mezera bez mědi mezi nimi?`),
        unit: 'mm',
        answer: gap,
        tolerance: 0.01,
        explain: t(`Each track takes half its width from the space: ${pitch} − ${w}/2 − ${w}/2 = ${nice(gap)} mm. ${verdict}`, `Každý spoj ubere z prostoru polovinu své šířky: ${pitch} − ${w}/2 − ${w}/2 = ${nice(gap)} mm. ${verdict}`),
      };
    },
  },
  {
    id: 'fln-track-r',
    make(rng) {
      const w = pick(rng, [0.25, 0.5, 1.0]);
      const len = pick(rng, [50, 80, 100, 150]);
      // 1 oz copper is 35 µm thick; copper's resistivity is 1.72·10⁻⁸ Ω·m.
      const mohm = ((1.72e-8 * (len / 1000)) / ((w / 1000) * 35e-6)) * 1000;
      return {
        kind: 'number',
        prompt: t(`A track is ${w} mm wide, ${len} mm long, in standard 35 µm copper (resistivity 1.72·10⁻⁸ Ω·m). What is its resistance?`, `Spoj je ${w} mm široký, ${len} mm dlouhý, ve standardní mědi 35 µm (rezistivita 1.72·10⁻⁸ Ω·m). Jaký má odpor?`),
        unit: 'mΩ',
        answer: mohm,
        tolerance: 0.03,
        explain: t(`R = ρ·L / (w·t) = 1.72·10⁻⁸ · ${len / 1000} m / (${w / 1000} m · 35·10⁻⁶ m) ≈ ${nice(mohm)} mΩ. Small, but a wider track carries big currents with less drop and less heat.`, `R = ρ·L / (w·t) = 1.72·10⁻⁸ · ${len / 1000} m / (${w / 1000} m · 35·10⁻⁶ m) ≈ ${nice(mohm)} mΩ. Málo, ale širší spoj povede velké proudy s menším úbytkem a menším teplem.`),
      };
    },
  },
  {
    id: 'fln-pitch',
    make(rng) {
      const n = pick(rng, [3, 4, 6, 8, 10]);
      const len = (n - 1) * 2.54;
      return { kind: 'number', prompt: t(`A pin header has ${n} pins at the standard 2.54 mm (0.1 inch) pitch. How far is the first pin’s centre from the last one’s?`, `Kolíková lišta má ${n} ${csPlural(n, 'kolík', 'kolíky', 'kolíků')} ve standardní rozteči 2.54 mm (0.1 palce). Jak daleko je střed prvního kolíku od středu posledního?`), unit: 'mm', answer: len, tolerance: 0.005, explain: t(`${n} pins leave ${n - 1} gaps: ${n - 1} · 2.54 mm = ${nice(len)} mm. That is why the editor’s grid is 1.27 mm, half a pitch.`, `${n} ${csPlural(n, 'kolík', 'kolíky', 'kolíků')} = ${n - 1} ${csPlural(n - 1, 'mezera', 'mezery', 'mezer')}: ${n - 1} · 2.54 mm = ${nice(len)} mm. Proto má mřížka editoru 1.27 mm, polovinu rozteče.`) };
    },
  },
];

// ------------------------------------------------------------------ Zones (PCB)

const ZON: QuestionGen[] = [
  {
    id: 'zon-what',
    make: (rng) =>
      choice(rng, t('What does a copper zone (pour) do on a board?', 'Co dělá na desce měděná zóna (rozlitá měď)?'), t('Fills an outline with copper of one net, keeping clear of all other nets', 'Vyplní obrys mědí jedné sítě a drží si odstup od všech ostatních sítí'), [t('Draws the board outline', 'Kreslí obrys desky'), t('Marks where no copper may go', 'Označuje, kde nesmí být měď'), t('Joins every net into one', 'Spojí všechny sítě do jedné')], t('You give it an outline and a net (usually GND); the editor fills it wherever the clearance rules allow.', 'Zadáš jí obrys a síť (obvykle GND); editor ji vyplní všude, kde to dovolí pravidla izolačních mezer.')),
  },
  {
    id: 'zon-slot',
    make(rng) {
      const w = pick(rng, [0.25, 0.3, 0.4, 0.5]);
      const c = pick(rng, [0.3, 0.4, 0.5]);
      const slot = w + 2 * c;
      return {
        kind: 'number',
        prompt: t(`A ${w} mm track of another net runs through a ground pour with a zone clearance of ${c} mm. How wide is the gap the pour leaves for it, from pour edge to pour edge?`, `Spoj jiné sítě o šířce ${w} mm vede přes zemní zónu s izolační mezerou zóny ${c} mm. Jak širokou mezeru mu zóna nechá, od okraje zóny k okraji?`),
        unit: 'mm',
        answer: slot,
        tolerance: 0.01,
        explain: t(`The track itself plus the clearance on both sides: ${w} + 2 · ${c} = ${nice(slot)} mm.`, `Samotný spoj plus izolační mezera na obou stranách: ${w} + 2 · ${c} = ${nice(slot)} mm.`),
      };
    },
  },
  {
    id: 'zon-thermal',
    make: (rng) =>
      choice(rng, t('Why are pads joined to a pour by thermal reliefs (spokes) and not solid copper?', 'Proč se plošky připojují k zóně tepelnými propojkami (thermal relief, paprsky), a ne plnou mědí?'), t('So the pour does not soak up the soldering iron’s heat', 'Aby zóna nevysála teplo páječky'), [t('To carry more current', 'Aby vedly větší proud'), t('To keep the clearance rule', 'Aby se dodrželo pravidlo izolační mezery'), t('So the pad cannot short', 'Aby ploška nemohla udělat zkrat')], t('A solid connection to a big copper area cools the joint faster than the iron heats it; narrow spokes carry the current but little heat.', 'Plné spojení s velkou plochou mědi chladí pájený spoj rychleji, než ho páječka ohřeje; úzké paprsky vedou proud, ale málo tepla.')),
  },
  {
    id: 'zon-starved',
    make: (rng) =>
      choice(rng, t('A pad’s thermal relief reaches the pour by only one spoke: tracks of other nets hug it. What does DRC call it?', 'Tepelná propojka plošky dosáhne na zónu jen jedním paprskem: kolem se tisknou spoje jiných sítí. Jak tomu DRC říká?'), t('A starved thermal: KiCad wants at least two spokes', 'Hladová propojka (starved thermal): KiCad chce aspoň dva paprsky'), [t('A short circuit', 'Zkrat'), t('Dead copper', 'Mrtvá měď'), t('Nothing: one spoke is enough', 'Nijak: jeden paprsek stačí')], t('Other copper pushes the pour back from the pad, so its spokes find nothing to join. Give the pad room for two or more.', 'Jiná měď odtlačí zónu od plošky, takže její paprsky nemají kam se připojit. Dej plošce místo pro dva nebo víc.')),
  },
  {
    id: 'zon-dead',
    make: (rng) =>
      choice(rng, t('A patch of the ground pour is ringed by other tracks and joins no ground pad. What does KiCad do with it?', 'Kousek zemní zóny je obklíčený jinými spoji a nepřipojuje se k žádné zemní plošce. Co s ním KiCad udělá?'), t('Removes it: an unconnected island is dead copper', 'Odstraní ho: nepřipojený ostrůvek je mrtvá měď'), [t('Joins it to the nearest net', 'Připojí ho k nejbližší síti'), t('Reports a short circuit', 'Ohlásí zkrat'), t('Keeps it as it is', 'Nechá ho, jak je')], t('Unconnected copper is an antenna, not ground. A stitching via to the other layer’s pour can bring it back.', 'Nepřipojená měď je anténa, ne zem. Vrátit ho může sešívací prokov do zóny v druhé vrstvě.')),
  },
  {
    id: 'zon-stitch',
    make: (rng) =>
      choice(rng, t('GND is poured on both layers. What are stitching vias for?', 'GND je rozlitá v obou vrstvách. K čemu jsou sešívací prokovy?'), t('Joining the two pours into one ground, in many places', 'Spojují obě zóny do jedné země, na mnoha místech'), [t('Carrying signals between layers', 'Převádějí signály mezi vrstvami'), t('Holding the board in its case', 'Drží desku v krabičce'), t('Marking where to drill', 'Označují, kde vrtat')], t('Many vias sew the pours together: no part of either is left hanging, and return currents always find a short path.', 'Mnoho prokovů zóny sešije dohromady: žádná část nezůstane viset ve vzduchu a zpětné proudy vždy najdou krátkou cestu.')),
  },
  {
    id: 'zon-cut',
    make: (rng) =>
      choice(rng, t('A track on the bottom layer runs across the whole ground plane, from one side of its outline to the other. What happens to the plane?', 'Spoj ve spodní vrstvě vede přes celou zemní plochu, z jedné strany jejího obrysu na druhou. Co se s plochou stane?'), t('It is cut in two halves that no longer join', 'Rozdělí se na dvě poloviny, které už nejsou spojené'), [t('Nothing, the pour flows under the track', 'Nic, zóna proteče pod spojem'), t('The track becomes ground', 'Ze spoje se stane zem'), t('DRC moves the track', 'DRC spoj posune')], t('The pour keeps its clearance round the track, so a track from edge to edge is a wall. Move it to the other layer, or keep it short.', 'Zóna si kolem spoje drží izolační mezeru, takže spoj od okraje k okraji je zeď. Přesuň ho do druhé vrstvy, nebo ho udělej krátký.')),
  },
  {
    id: 'zon-smd',
    make: (rng) =>
      choice(rng, t('The ground plane is on the bottom (B.Cu). How does an SMD part’s ground pad on the top reach it?', 'Zemní plocha je dole (B.Cu). Jak se k ní dostane zemní ploška SMD součástky nahoře?'), t('A short track to a via that drops into the plane', 'Krátkým spojem k prokovu, který vede dolů do plochy'), [t('It touches the plane through the board', 'Dotýká se plochy skrz desku'), t('A thermal relief joins it', 'Připojí ji tepelná propojka'), t('It cannot, SMD parts need a top pour', 'Nedostane, SMD součástky potřebují zónu nahoře')], t('An SMD pad is top copper only; the via carries ground down to the plane.', 'SMD ploška je jen horní měď; prokov převede zem dolů do plochy.')),
  },
  {
    id: 'zon-refill',
    make: (rng) => choice(rng, t('In KiCad, you moved a track through a pour. Which key refills all zones?', 'V KiCadu jsi posunul spoj přes zónu. Která klávesa znovu vyplní všechny zóny?'), 'B', ['R', 'Z', 'V'], t('B refills the zones (here they refill by themselves). R rotates, V adds a via, and Ctrl+Shift+Z starts a new zone.', 'B znovu vyplní zóny (tady se vyplňují samy). R otáčí, V přidá prokov a Ctrl+Shift+Z začne novou zónu.')),
  },
  {
    id: 'zon-spokes',
    make(rng) {
      const n = pick(rng, [2, 3, 4]);
      const w = pick(rng, [0.3, 0.5, 0.8]);
      const area = n * w * 0.035;
      return {
        kind: 'number',
        prompt: t(`A thermal relief has ${n} spokes, each ${w} mm wide, in 35 µm copper. What copper cross-section carries the pad’s current?`, `Tepelná propojka má ${n} paprsky, každý ${w} mm široký, v mědi 35 µm. Jaký průřez mědi vede proud plošky?`),
        unit: 'mm²',
        answer: area,
        tolerance: 0.02,
        explain: t(`Each spoke is ${w} mm × 0.035 mm; ${n} of them: ${n} · ${w} · 0.035 = ${nice(area)} mm². A 0.25 mm track has 0.00875 mm².`, `Každý paprsek má ${w} mm × 0.035 mm; ${n} paprsky: ${n} · ${w} · 0.035 = ${nice(area)} mm². Spoj 0.25 mm má 0.00875 mm².`),
      };
    },
  },
  {
    id: 'zon-mass',
    make(rng) {
      const a = pick(rng, [30, 50, 80, 100]);
      const b = pick(rng, [20, 40, 50]);
      // 35 µm thick, copper 8.96 g/cm³.
      const g = a * b * 0.035 * 8.96e-3;
      return {
        kind: 'number',
        prompt: t(`A ${a} × ${b} mm board is poured with copper on one whole side, 35 µm thick. Copper weighs 8.96 g/cm³. About how much copper is that?`, `Deska ${a} × ${b} mm má celou jednu stranu zalitou mědí o tloušťce 35 µm. Měď má hustotu 8.96 g/cm³. Kolik mědi to zhruba je?`),
        unit: 'g',
        answer: g,
        tolerance: 0.03,
        explain: t(`Volume ${a} · ${b} · 0.035 = ${nice(a * b * 0.035)} mm³ = ${nice((a * b * 0.035) / 1000)} cm³; times 8.96 g/cm³ ≈ ${nice(g)} g. That is the copper a pour keeps; without it the etching bath dissolves it.`, `Objem ${a} · ${b} · 0.035 = ${nice(a * b * 0.035)} mm³ = ${nice((a * b * 0.035) / 1000)} cm³; krát 8.96 g/cm³ ≈ ${nice(g)} g. Tolik mědi zóna zachová; bez ní by ji leptací lázeň rozpustila.`),
      };
    },
  },
];

// ------------------------------------------------------------------ PCB Layout

/** IPC-2221 outer-layer width in mm for a current, a warming and copper weight (see src/pcb/model.ts). */
const ipcMm = (amps: number, rise = 10, oz = 1): number => ((amps / (0.048 * rise ** 0.44)) ** (1 / 0.725) / (1.378 * oz)) * 0.0254;

const LAY: QuestionGen[] = [
  {
    id: 'lay-ipc',
    make(rng) {
      const a = pick(rng, [0.5, 1, 1.5, 2, 2.5, 3]);
      const w = ipcMm(a);
      const area = (a / 0.1322) ** (1 / 0.725);
      return {
        kind: 'number',
        prompt: t(`By IPC-2221 (outer layer, 1 oz = 1.378 mil copper, 10 °C warming: A = (I / 0.1322)^1.379 square mils), how wide must a track be for ${a} A?`, `Podle IPC-2221 (vnější vrstva, 1 oz = 1.378 mil mědi, oteplení 10 °C: A = (I / 0.1322)^1.379 čtverečních milů) jak široký musí být spoj pro ${a} A?`),
        unit: 'mm',
        answer: w,
        tolerance: 0.05,
        explain: t(`A = (${a} / 0.1322)^1.379 ≈ ${nice(area)} mil². Width = ${nice(area)} / 1.378 ≈ ${nice(area / 1.378)} mil = ${nice(w)} mm.`, `A = (${a} / 0.1322)^1.379 ≈ ${nice(area)} mil². Šířka = ${nice(area)} / 1.378 ≈ ${nice(area / 1.378)} mil = ${nice(w)} mm.`),
      };
    },
  },
  {
    id: 'lay-pick',
    make(rng) {
      const a = pick(rng, [1, 2, 3]);
      const [right, ...wrong] = { 1: ['0.5 mm', '0.25 mm', '0.8 mm', '1.5 mm'], 2: ['0.8 mm', '0.25 mm', '0.5 mm', '1.5 mm'], 3: ['1.5 mm', '0.5 mm', '1.0 mm', '2.0 mm'] }[a]!;
      return choice(rng, t(`A track must carry ${a} A (IPC-2221 asks ${nice(ipcMm(a))} mm). Which is the narrowest of KiCad’s usual widths that will do?`, `Spoj musí vést ${a} A (IPC-2221 žádá ${nice(ipcMm(a))} mm). Která z obvyklých šířek v KiCadu je nejužší, jež postačí?`), right, wrong, t(`Round up, never down: ${right} is the first width at or above ${nice(ipcMm(a))} mm. Wider is fine too, just uses more room.`, `Zaokrouhluj nahoru, nikdy dolů: ${right} je první šířka rovná nebo větší než ${nice(ipcMm(a))} mm. Širší je taky v pořádku, jen zabere víc místa.`));
    },
  },
  {
    id: 'lay-return',
    make: (rng) =>
      choice(rng, t('A motor draws 2 A through a wide + track. How wide must its ground (return) track be?', 'Motor odebírá 2 A širokým spojem +. Jak široký musí být jeho zemní (zpětný) spoj?'), t('Just as wide: the same 2 A comes back', 'Stejně široký: vrací se stejné 2 A'), [t('Thin: ground carries no current', 'Tenký: zemí neteče proud'), t('Half as wide', 'Poloviční'), t('It does not matter, ground is everywhere', 'Na tom nezáleží, zem je všude')], t('Every amp that goes out comes back. A thin return is as bad as a thin + track; a ground pour is wide anyway.', 'Každý ampér, který odteče, se zase vrátí. Tenký zpětný spoj je stejně špatný jako tenký spoj +; zemní zóna je široká tak jako tak.')),
  },
  {
    id: 'lay-why-wide',
    make: (rng) =>
      choice(rng, t('Why does a track carrying amps need to be wide?', 'Proč musí být spoj, kterým tečou ampéry, široký?'), t('A thin one heats up: its resistance turns the current into heat', 'Tenký se zahřeje: jeho odpor mění proud na teplo'), [t('Wide tracks look better', 'Široké spoje vypadají líp'), t('Current flows only along the edges', 'Proud teče jen po okrajích'), t('So the solder sticks', 'Aby chytla pájka')], t('Copper on a board is only 35 µm thick. P = I²·R: more current in the same thin track means much more heat.', 'Měď na desce je silná jen 35 µm. P = I²·R: větší proud ve stejném tenkém spoji znamená mnohem víc tepla.')),
  },
  {
    id: 'lay-drop',
    make(rng) {
      const w = pick(rng, [0.25, 0.5, 1.0]);
      const len = pick(rng, [40, 60, 100]);
      const a = pick(rng, [1, 2, 3]);
      const r = (1.72e-8 * (len / 1000)) / ((w / 1000) * 35e-6);
      const mv = r * a * 1000;
      return {
        kind: 'number',
        prompt: t(`A ${w} mm wide, ${len} mm long track (35 µm copper, 1.72·10⁻⁸ Ω·m) carries ${a} A. How much voltage does it lose?`, `Spojem ${w} mm širokým a ${len} mm dlouhým (měď 35 µm, 1.72·10⁻⁸ Ω·m) teče ${a} A. Kolik napětí na něm ubude?`),
        unit: 'mV',
        answer: mv,
        tolerance: 0.03,
        explain: t(`R = ρ·L / (w·t) = 1.72·10⁻⁸ · ${len / 1000} / (${w / 1000} · 35·10⁻⁶) ≈ ${nice(r * 1000)} mΩ. V = I·R = ${a} A · ${nice(r * 1000)} mΩ ≈ ${nice(mv)} mV.`, `R = ρ·L / (w·t) = 1.72·10⁻⁸ · ${len / 1000} / (${w / 1000} · 35·10⁻⁶) ≈ ${nice(r * 1000)} mΩ. V = I·R = ${a} A · ${nice(r * 1000)} mΩ ≈ ${nice(mv)} mV.`),
      };
    },
  },
  {
    id: 'lay-heat',
    make(rng) {
      const w = pick(rng, [0.25, 0.5]);
      const len = pick(rng, [50, 100]);
      const a = pick(rng, [1, 2, 3]);
      const r = (1.72e-8 * (len / 1000)) / ((w / 1000) * 35e-6);
      const mw = a * a * r * 1000;
      return {
        kind: 'number',
        prompt: t(`A ${w} mm, ${len} mm long track in 35 µm copper (1.72·10⁻⁸ Ω·m) carries ${a} A. How much heat does it make?`, `Spojem ${w} mm, ${len} mm dlouhým v mědi 35 µm (1.72·10⁻⁸ Ω·m) teče ${a} A. Kolik tepla vyrobí?`),
        unit: 'mW',
        answer: mw,
        tolerance: 0.03,
        explain: t(`R ≈ ${nice(r * 1000)} mΩ; P = I²·R = ${a}² · ${nice(r)} Ω ≈ ${nice(mw)} mW, all of it in a strip of copper thinner than a hair.`, `R ≈ ${nice(r * 1000)} mΩ; P = I²·R = ${a}² · ${nice(r)} Ω ≈ ${nice(mw)} mW, a to všechno v proužku mědi tenčím než vlas.`),
      };
    },
  },
  {
    id: 'lay-2oz',
    make: (rng) =>
      choice(rng, t('The board house offers 2 oz copper (70 µm) instead of 1 oz (35 µm). What does it do for a power track?', 'Výrobce desek nabízí měď 2 oz (70 µm) místo 1 oz (35 µm). Co to udělá pro výkonový spoj?'), t('The same current fits in about half the width', 'Stejný proud se vejde zhruba do poloviční šířky'), [t('Nothing, only the width counts', 'Nic, počítá se jen šířka'), t('It needs twice the width', 'Potřebuje dvojnásobnou šířku'), t('It makes the track solder better', 'Spoj se líp pájí')], t('Twice as thick, twice the cross-section per millimetre of width: the track can be about half as wide for the same current.', 'Dvakrát silnější, dvakrát větší průřez na milimetr šířky: pro stejný proud může být spoj zhruba poloviční.')),
  },
  {
    id: 'lay-decouple',
    make: (rng) =>
      choice(rng, t('Where does a chip’s 100 nF decoupling capacitor go?', 'Kam patří blokovací kondenzátor 100 nF u čipu?'), t('Right next to its supply and ground pins, with short tracks', 'Hned vedle jeho napájecích a zemních vývodů, s krátkými spoji'), [t('Anywhere on the + line', 'Kamkoli na vedení +'), t('Next to the battery connector', 'Vedle konektoru baterie'), t('Under the chip on the far side of the board, as far as possible', 'Pod čip na druhou stranu desky, co nejdál')], t('It delivers the chip’s quick gulps of current on the spot. Long tracks to it act as coils and make it useless.', 'Dodává čipu rychlé doušky proudu přímo na místě. Dlouhé spoje k němu se chovají jako cívky a udělají ho k ničemu.')),
  },
  {
    id: 'lay-dip',
    make(rng) {
      const n = pick(rng, [8, 14, 16]);
      const k = pick(rng, [1, 2, 3]);
      return choice(rng, t(`On a DIP-${n} chip seen from the top, pin 1 is top left by the notch. Which pin sits opposite pin ${k}, in the other row?`, `Na čipu DIP-${n} při pohledu shora je vývod 1 vlevo nahoře u výřezu. Který vývod leží naproti vývodu ${k}, ve druhé řadě?`), t(`Pin ${n + 1 - k}`, `Vývod ${n + 1 - k}`), [...new Set([k + n / 2, n - k, k + 1, n / 2 + 1 - k, n])].filter((x) => x !== n + 1 - k && x !== k && x > 0).slice(0, 3).map((x) => t(`Pin ${x}`, `Vývod ${x}`)), t(`The count runs down the left row and back up the right one, so opposite pins add up to ${n + 1}: ${k} + ${n + 1 - k}.`, `Číslování jde dolů levou řadou a zpátky nahoru pravou, takže protilehlé vývody dají dohromady ${n + 1}: ${k} + ${n + 1 - k}.`));
    },
  },
  {
    id: 'lay-place',
    make: (rng) =>
      choice(rng, t('You start a layout from the netlist: all footprints lie in a heap beside the board. What do you place first?', 'Začínáš návrh desky z netlistu: všechna pouzdra leží na hromadě vedle desky. Co umístíš jako první?'), t('The connectors, at the board’s edge, then the parts with big currents', 'Konektory na okraj desky, pak součástky s velkými proudy'), [t('The smallest resistors', 'Nejmenší rezistory'), t('The silkscreen text', 'Text potisku'), t('The ground pour', 'Zemní zónu')], t('Connectors are fixed by the case and the cables; then power parts close together, so the big-current paths are short; the small parts fill in round them.', 'Konektory určuje krabička a kabely; pak výkonové součástky blízko sebe, aby cesty velkých proudů byly krátké; malé součástky se doplní kolem nich.')),
  },
];

// ------------------------------------------------------------------ Advanced Zones

const AZ: QuestionGen[] = [
  {
    id: 'az-stale',
    make: (rng) =>
      choice(rng, t('In KiCad you route a new +5V track straight through the ground pour and send the board off without refilling the zones. What comes back?', 'V KiCadu povedeš nový spoj +5V přímo přes zemní zónu a desku pošleš do výroby, aniž bys znovu vyplnil zóny. Co ti přijde?'), t('A board where the old ground copper runs across the new track: a short', 'Deska, kde stará zemní měď vede přes nový spoj: zkrat'), [t('A board with the pour opened round the track', 'Deska se zónou otevřenou kolem spoje'), t('A board without the ground pour', 'Deska bez zemní zóny'), t('Nothing: the board house refills it', 'Nic: výrobce desek ji vyplní znovu')], t('A zone keeps the shape of its last fill. Press B after every change, and always before plotting the Gerbers; DRC warns while fills are out of date.', 'Zóna si drží tvar posledního vyplnění. Po každé změně zmáčkni B, a vždycky před vykreslením Gerberů; DRC varuje, dokud je vyplnění zastaralé.')),
  },
  {
    id: 'az-when',
    make: (rng) =>
      choice(rng, t('When must the zones be refilled at the very latest?', 'Kdy nejpozději se musí zóny znovu vyplnit?'), t('Right before making the Gerbers for the board house', 'Těsně před vytvořením Gerberů pro výrobce desek'), [t('Only when a new zone is drawn', 'Jen když se kreslí nová zóna'), t('Never, the copper follows by itself', 'Nikdy, měď se přizpůsobí sama'), t('After soldering', 'Po zapájení')], t('The Gerbers carry the fills exactly as they are. Refill (B), run DRC, then plot.', 'Gerbery obsahují vyplnění přesně tak, jak jsou. Znovu vyplň (B), spusť DRC, pak vykresli.')),
  },
  {
    id: 'az-via',
    make: (rng) =>
      choice(rng, t('Zones are refilled by hand. You drop a stitching via into the ground pour. When does the pour take it in?', 'Zóny se vyplňují ručně. Vložíš sešívací prokov do zemní zóny. Kdy ho zóna pohltí?'), t('At the next refill (B)', 'Při dalším vyplnění (B)'), [t('At once', 'Okamžitě'), t('Never, vias need a track', 'Nikdy, prokovy potřebují spoj'), t('When DRC runs', 'Když se spustí DRC')], t('Until the refill, the pour keeps its old shape; the refill then pours round the via and joins it.', 'Až do vyplnění si zóna drží starý tvar; vyplnění ji pak rozlije kolem prokovu a připojí ho.')),
  },
  {
    id: 'az-priority',
    make: (rng) =>
      choice(rng, t('A +12V zone and a GND zone on the same layer overlap. What does the editor do?', 'Zóna +12V a zóna GND ve stejné vrstvě se překrývají. Co udělá editor?'), t('The zone with the higher priority fills first; the other keeps its clearance from it', 'Zóna s vyšší prioritou se vyplní první; druhá od ní drží izolační mezeru'), [t('It joins them: a short', 'Spojí je: zkrat'), t('It fills neither', 'Nevyplní ani jednu'), t('It fills both, one on top of the other', 'Vyplní obě, jednu přes druhou')], t('Zones of different nets never touch: where outlines overlap, priority decides who gets the copper, and the zone clearance stays between them.', 'Zóny různých sítí se nikdy nedotýkají: kde se obrysy překrývají, rozhodne priorita, kdo dostane měď, a izolační mezera zóny mezi nimi zůstane.')),
  },
  {
    id: 'az-power-pour',
    make: (rng) =>
      choice(rng, t('Why pour the supply of a motor board as a zone instead of routing a track?', 'Proč rozlít napájení desky pro motor jako zónu, místo abys vedl spoj?'), t('A pour is far wider than a track: less warming and less voltage drop', 'Zóna je mnohem širší než spoj: menší oteplení a menší úbytek napětí'), [t('Zones need no clearance', 'Zóny nepotřebují izolační mezeru'), t('Zones carry no current', 'Zónami neteče proud'), t('Tracks cannot carry more than 1 A', 'Spoje neunesou víc než 1 A')], t('A zone is the widest track there is. Thin signal tracks still get routed, and the pours flow round them.', 'Zóna je ten nejširší spoj, jaký existuje. Tenké signálové spoje se dál vedou a zóny je obtečou.')),
  },
  {
    id: 'az-drop',
    make(rng) {
      const len = pick(rng, [30, 40, 50, 60]);
      const w = pick(rng, [5, 8, 10, 15]);
      const amps = pick(rng, [1, 2, 3, 5]);
      // Copper: 0.0172 Ω·mm²/m; 35 µm thick.
      const ohm = (0.0172 * (len / 1000)) / (w * 0.035);
      const mv = amps * ohm * 1000;
      return {
        kind: 'number',
        prompt: t(`A +12V pour, ${w} mm wide and ${len} mm long, 35 µm copper (0.0172 Ω·mm²/m), carries ${amps} A. How much voltage does it lose along its length?`, `Zónou +12V, ${w} mm širokou a ${len} mm dlouhou, z mědi 35 µm (0.0172 Ω·mm²/m), teče ${amps} A. Kolik napětí po délce ztratí?`),
        unit: 'mV',
        answer: mv,
        tolerance: 0.03,
        explain: t(`R = ρ · L / A = 0.0172 · ${len / 1000} m / (${w} · 0.035 mm²) ≈ ${nice(ohm * 1000)} mΩ. ΔV = ${amps} A · ${nice(ohm * 1000)} mΩ ≈ ${nice(mv)} mV. A 0.25 mm track would lose ${nice(w / 0.25)} times as much.`, `R = ρ · L / A = 0.0172 · ${len / 1000} m / (${w} · 0.035 mm²) ≈ ${nice(ohm * 1000)} mΩ. ΔV = ${amps} A · ${nice(ohm * 1000)} mΩ ≈ ${nice(mv)} mV. Spoj 0.25 mm by ztratil ${nice(w / 0.25)}krát víc.`),
      };
    },
  },
  {
    id: 'az-edge-why',
    make: (rng) =>
      choice(rng, t('Why should a pour not run right up to the board edge?', 'Proč by zóna neměla sahat až k okraji desky?'), t('The board is milled or V-scored out of its panel: the cut would tear the copper', 'Deska se z panelu frézuje nebo drážkuje (V-score): řez by měď roztrhl'), [t('Copper at the edge is not conductive', 'Měď na okraji nevede'), t('The solder mask cannot cover it', 'Nepájivá maska ji nedokáže zakrýt'), t('The ratsnest cannot reach it', 'Ratsnest na ni nedosáhne')], t('Cut copper leaves burrs and bare copper that corrodes, and smeared copper can join layers. Keep copper back from the outline.', 'Říznutá měď nechá otřepy a holou měď, která koroduje, a rozmazaná měď může spojit vrstvy. Drž měď dál od obrysu.')),
  },
  {
    id: 'az-edge-default',
    make: (rng) => choice(rng, t('What is KiCad’s default copper-to-board-edge clearance (Board Setup → Constraints)?', 'Jaká je výchozí izolační mezera mezi mědí a okrajem desky v KiCadu (Board Setup → Constraints)?'), '0.5 mm', ['0 mm', '0.05 mm', '5 mm'], t('Half a millimetre keeps the cutter off the copper; V-scored panels often want more, about 1 mm.', 'Půl milimetru udrží frézu od mědi; drážkované panely (V-score) často chtějí víc, asi 1 mm.')),
  },
  {
    id: 'az-edge-width',
    make(rng) {
      const w = pick(rng, [20, 30, 40, 50]);
      const e = pick(rng, [0.3, 0.5, 1]);
      const fill = w - 2 * e;
      return {
        kind: 'number',
        prompt: t(`A GND zone is drawn exactly on the outline of a ${w} mm wide board; copper to board edge is ${e} mm. How wide is the poured copper from side to side?`, `Zóna GND je nakreslená přesně po obrysu desky široké ${w} mm; mezera mezi mědí a okrajem desky je ${e} mm. Jak široká je rozlitá měď od strany ke straně?`),
        unit: 'mm',
        answer: fill,
        tolerance: 0.005,
        explain: t(`The rule pulls the fill back on both sides: ${w} − 2 · ${e} = ${nice(fill)} mm.`, `Pravidlo stáhne vyplnění zpět na obou stranách: ${w} − 2 · ${e} = ${nice(fill)} mm.`),
      };
    },
  },
  {
    id: 'az-both-gnd',
    make: (rng) =>
      choice(rng, t('A two-layer board: GND poured on the top. Which pour is safest on the bottom?', 'Dvouvrstvá deska: GND rozlitá nahoře. Která zóna je dole nejbezpečnější?'), t('GND as well, stitched to the top with vias', 'Taky GND, sešitá s horní prokovy'), [t('+V, so the supply has a plane too', '+V, aby i napájení mělo svou plochu'), t('No copper at all', 'Vůbec žádná měď'), t('A pour with no net', 'Zóna bez sítě')], t('Top and bottom are only the board’s thickness apart. A burr or scratch at the edge joining GND to GND does nothing; joining GND to +V shorts the supply.', 'Horní a spodní strana jsou od sebe jen o tloušťku desky. Otřep nebo škrábnutí na okraji, které spojí GND s GND, nic neudělá; spojení GND s +V zkratuje napájení.')),
  },
  {
    id: 'az-thick',
    make: (rng) => choice(rng, t('How far apart are the top and bottom copper of a standard two-layer board?', 'Jak daleko od sebe je horní a spodní měď standardní dvouvrstvé desky?'), t('About 1.6 mm, the board’s thickness', 'Asi 1.6 mm, tloušťka desky'), [t('About 0.035 mm', 'Asi 0.035 mm'), t('About 16 mm', 'Asi 16 mm'), t('About 0.2 mm', 'Asi 0.2 mm')], t('A standard FR-4 board is 1.6 mm thick; the copper itself is only 35 µm. At the edge, a scratch easily bridges 1.6 mm.', 'Standardní deska FR-4 je silná 1.6 mm; samotná měď jen 35 µm. Na okraji škrábnutí snadno přemostí 1.6 mm.')),
  },
];

// ------------------------------------------------------------------ Oscilloscope

const OSC: QuestionGen[] = [
  {
    id: 'osc-read-v',
    make(rng) {
      const vdiv = pick(rng, [0.5, 1, 2, 5]);
      const divs = pick(rng, [1.5, 2, 2.5, 3, 3.5]);
      const v = vdiv * divs;
      return {
        kind: 'number',
        prompt: t(`The scope is set to ${nice(vdiv)} V/div. The top of a sine wave is ${nice(divs)} divisions above the middle line. What is its peak voltage?`, `Osciloskop je nastavený na ${nice(vdiv)} V/dílek. Vrchol sinusovky je ${nice(divs)} ${Number.isInteger(divs) ? csPlural(divs, 'dílek', 'dílky', 'dílků') : 'dílku'} nad prostřední čarou. Jaké je její vrcholové napětí?`),
        unit: 'V',
        answer: v,
        explain: t(`Divisions times volts per division: ${nice(divs)} × ${nice(vdiv)} V = ${nice(v)} V.`, `Dílky krát volty na dílek: ${nice(divs)} × ${nice(vdiv)} V = ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'osc-period',
    make(rng) {
      const tdiv = pick(rng, [0.5, 1, 2, 5]);
      const divs = pick(rng, [2, 4, 5, 8]);
      const ms = tdiv * divs;
      const hz = 1000 / ms;
      return {
        kind: 'number',
        prompt: t(`At ${nice(tdiv)} ms/div, one whole period of a wave spans ${divs} divisions. What is its frequency?`, `Při ${nice(tdiv)} ms/dílek zabere jedna celá perioda vlny ${divs} ${csPlural(divs, 'dílek', 'dílky', 'dílků')}. Jaký je její kmitočet?`),
        unit: 'Hz',
        answer: hz,
        explain: t(`T = ${divs} × ${nice(tdiv)} ms = ${nice(ms)} ms, and f = 1 / T = 1 / ${nice(ms / 1000)} s = ${nice(hz)} Hz.`, `T = ${divs} × ${nice(tdiv)} ms = ${nice(ms)} ms a f = 1 / T = 1 / ${nice(ms / 1000)} s = ${nice(hz)} Hz.`),
      };
    },
  },
  {
    id: 'osc-fit',
    make(rng) {
      const hz = pick(rng, [50, 100, 250, 500]);
      const tdiv = pick(rng, [1, 2, 5, 10]);
      const periods = (10 * tdiv * hz) / 1000;
      return {
        kind: 'number',
        prompt: t(`A ${hz} Hz signal on a scope with 10 divisions across, set to ${tdiv} ms/div. How many whole periods are on the screen?`, `Signál ${hz} Hz na osciloskopu s 10 dílky na šířku, nastaveném na ${tdiv} ms/dílek. Kolik celých period je na obrazovce?`),
        unit: t('periods', 'period'),
        answer: periods,
        explain: t(`The screen shows 10 × ${tdiv} ms = ${10 * tdiv} ms. One period is 1 / ${hz} Hz = ${nice(1000 / hz)} ms, so ${10 * tdiv} / ${nice(1000 / hz)} = ${nice(periods)} periods.`, `Obrazovka ukazuje 10 × ${tdiv} ms = ${10 * tdiv} ms. Jedna perioda je 1 / ${hz} Hz = ${nice(1000 / hz)} ms, takže ${10 * tdiv} / ${nice(1000 / hz)} = ${nice(periods)} ${csPlural(periods, 'perioda', 'periody', 'period')}.`),
      };
    },
  },
  {
    id: 'osc-rms',
    make(rng) {
      const peak = pick(rng, [5, 9, 12, 17, 325]);
      const rms = peak / Math.SQRT2;
      const mains = peak === 325 ? t(' That is mains: 230 V RMS.', ' To je síť: 230 V RMS.') : '';
      return {
        kind: 'number',
        prompt: t(`A sine wave peaks at ${peak} V. What is its RMS voltage?`, `Sinusovka má vrchol ${peak} V. Jaké je její efektivní napětí (RMS)?`),
        unit: 'V',
        answer: rms,
        tolerance: 0.02,
        explain: t(`For a sine, RMS = peak / √2 = ${peak} / 1.414 ≈ ${nice(rms)} V.${mains}`, `Pro sinusovku RMS = vrchol / √2 = ${peak} / 1.414 ≈ ${nice(rms)} V.${mains}`),
      };
    },
  },
  {
    id: 'osc-pp',
    make(rng) {
      const peak = pick(rng, [3, 4.5, 6, 9, 12]);
      return {
        kind: 'number',
        prompt: t(`A sine wave goes from −${nice(peak)} V to +${nice(peak)} V. What is its peak-to-peak voltage?`, `Sinusovka jde od −${nice(peak)} V do +${nice(peak)} V. Jaké je její napětí špička-špička?`),
        unit: 'V',
        answer: 2 * peak,
        explain: t(`From the bottom to the top: ${nice(peak)} V − (−${nice(peak)} V) = ${nice(2 * peak)} V, twice the peak.`, `Od spodku k vrcholu: ${nice(peak)} V − (−${nice(peak)} V) = ${nice(2 * peak)} V, dvojnásobek vrcholu.`),
      };
    },
  },
  {
    id: 'osc-clip',
    make: (rng) =>
      choice(rng, t('The scope shows the wave with flat tops and bottoms, cut off at the edges of the screen. What do you turn?', 'Osciloskop ukazuje vlnu s plochými vrcholy a dny, useknutou na okrajích obrazovky. Čím otočíš?'), t('VOLTS/DIV up, so each division is worth more volts', 'V/DÍLEK nahoru, aby každý dílek znamenal víc voltů'), [t('TIME/DIV up', 'ČAS/DÍLEK nahoru'), t('The trigger level down', 'Úrovní spouštění dolů'), t('Nothing: the signal really is flat-topped', 'Ničím: signál opravdu má ploché vrcholy')], t('The wave is taller than the 8 divisions at this setting. More volts per division makes it smaller on screen, so the peaks come back into view.', 'Vlna je při tomto nastavení vyšší než 8 dílků. Víc voltů na dílek ji na obrazovce zmenší, takže vrcholy se vrátí do zorného pole.')),
  },
  {
    id: 'osc-runs',
    make: (rng) =>
      choice(rng, t('The wave on the scope keeps sliding across the screen and will not stand still. What is wrong?', 'Vlna na osciloskopu pořád ujíždí po obrazovce a nechce stát. Co je špatně?'), t('The trigger level is outside the wave, so no sweep is triggered', 'Úroveň spouštění je mimo vlnu, takže se žádný běh nespustí'), [t('The volts per division are too small', 'Voltů na dílek je příliš málo'), t('The probes are the wrong way round', 'Sondy jsou obráceně'), t('The signal has no frequency', 'Signál nemá kmitočet')], t('Every sweep starts where the wave crosses the trigger level going up. With the level above or below the whole wave there is no such point, and each sweep starts somewhere else.', 'Každý běh začíná tam, kde vlna protne úroveň spouštění směrem nahoru. Když je úroveň nad celou vlnou nebo pod ní, takový bod neexistuje a každý běh začne jinde.')),
  },
  {
    id: 'osc-swap',
    make: (rng) =>
      choice(rng, t('You swap the red and the black probe on an AC signal. What happens on the screen?', 'Na střídavém signálu prohodíš červenou a černou sondu. Co se stane na obrazovce?'), t('The wave turns upside down', 'Vlna se otočí vzhůru nohama'), [t('Nothing changes', 'Nic se nezmění'), t('The wave doubles in height', 'Vlna bude dvakrát vyšší'), t('The frequency halves', 'Kmitočet se sníží na polovinu')], t('The scope draws red measured from black. Swapped, every value changes sign.', 'Osciloskop kreslí červenou měřenou vůči černé. Po prohození každá hodnota změní znaménko.')),
  },
  {
    id: 'osc-dc-meter',
    make: (rng) =>
      choice(rng, t('A DC multimeter across a 9 V-peak, 50 Hz sine shows nearly 0 V. Why?', 'Multimetr na stejnosměrném rozsahu ukazuje na sinusovce s vrcholem 9 V a 50 Hz skoro 0 V. Proč?'), t('A DC meter shows the average, and the + and − halves cancel', 'Stejnosměrný rozsah ukazuje průměr a kladná a záporná půlvlna se vyruší'), [t('The meter is broken', 'Multimetr je rozbitý'), t('The sine is only 0 V', 'Sinusovka má jen 0 V'), t('The meter reads RMS', 'Multimetr měří RMS')], t('Half of each period is +, half is −: the average is 0 V. A scope shows the whole wave; a true-RMS AC meter would show 6.4 V.', 'Polovina každé periody je +, polovina −: průměr je 0 V. Osciloskop ukáže celou vlnu; multimetr s True RMS na střídavém rozsahu by ukázal 6.4 V.')),
  },
  {
    id: 'osc-mains',
    make: (rng) => choice(rng, t('How long is one period of 50 Hz mains?', 'Jak dlouho trvá jedna perioda sítě 50 Hz?'), '20 ms', ['50 ms', '2 ms', '5 ms'], t('T = 1 / f = 1 / 50 Hz = 0.02 s = 20 ms. (60 Hz mains in America: 16.7 ms.)', 'T = 1 / f = 1 / 50 Hz = 0.02 s = 20 ms. (Síť 60 Hz v Americe: 16.7 ms.)')),
  },
  {
    id: 'osc-auto',
    make: (rng) =>
      choice(rng, t('What does the AUTO (autoset) button of a scope do?', 'Co dělá tlačítko AUTO (autoset) na osciloskopu?'), t('Picks volts/div, time/div and the trigger level to fit the signal', 'Zvolí V/dílek, čas/dílek a úroveň spouštění podle signálu'), [t('Measures the frequency on its own', 'Sám změří kmitočet'), t('Turns the scope off when idle', 'Vypne osciloskop, když se nepoužívá'), t('Swaps the probes', 'Prohodí sondy')], t('Autoset looks at the signal and sets the three main knobs. Good to start from, but it can only guess what you want to see.', 'Autoset se podívá na signál a nastaví tři hlavní knoflíky. Dobré pro začátek, ale může jen hádat, co chceš vidět.')),
  },
];

// ------------------------------------------------------------------ Voltage Divider

const DIV_R = [1000, 2200, 3300, 4700, 10000];

const VD: QuestionGen[] = [
  {
    id: 'vd-out',
    make(rng) {
      const vin = pick(rng, [5, 9, 12]);
      const r1 = pick(rng, DIV_R);
      const r2 = pick(rng, DIV_R.filter((r) => r !== r1));
      const v = (vin * r2) / (r1 + r2);
      return {
        kind: 'number',
        prompt: t(`${ohms(r1)} from +${vin} V to a middle strip, ${ohms(r2)} from there to 0 V. What voltage is on the middle strip?`, `${ohms(r1)} z +${vin} V na prostřední pruh, ${ohms(r2)} odtud na 0 V. Jaké napětí je na prostředním pruhu?`),
        unit: 'V',
        answer: v,
        explain: t(`V = ${vin} V × ${ohms(r2)} / (${ohms(r1)} + ${ohms(r2)}) ≈ ${nice(v)} V. The lower resistor’s share of the total sets the voltage.`, `V = ${vin} V × ${ohms(r2)} / (${ohms(r1)} + ${ohms(r2)}) ≈ ${nice(v)} V. Napětí určuje podíl spodního rezistoru na celku.`),
      };
    },
  },
  {
    id: 'vd-r2',
    make(rng) {
      const [vin, vout] = pick(rng, [[9, 3], [12, 4], [12, 3], [9, 6], [12, 8], [5, 1]] as const);
      const r1 = pick(rng, [1000, 2000, 10000]);
      const r2 = (r1 * vout) / (vin - vout);
      return {
        kind: 'number',
        prompt: t(`A divider from ${vin} V should give ${vout} V. The upper resistor is ${ohms(r1)}. Which lower resistor does it need?`, `Dělič z ${vin} V má dávat ${vout} V. Horní rezistor má ${ohms(r1)}. Jaký spodní rezistor potřebuje?`),
        unit: 'Ω',
        answer: r2,
        explain: t(`The lower one takes ${vout} V, the upper one the other ${vin - vout} V, and the same current runs through both, so R₂ / R₁ = ${vout} / ${vin - vout}: R₂ = ${ohms(r1)} × ${vout} / ${vin - vout} ≈ ${ohms(Math.round(r2))}.`, `Na spodním je ${vout} V, na horním zbylých ${vin - vout} V a oběma teče stejný proud, takže R₂ / R₁ = ${vout} / ${vin - vout}: R₂ = ${ohms(r1)} × ${vout} / ${vin - vout} ≈ ${ohms(Math.round(r2))}.`),
      };
    },
  },
  {
    id: 'vd-current',
    make(rng) {
      const vin = pick(rng, [9, 12]);
      const r = pick(rng, [1000, 2200, 4700, 10000]);
      const ma = (vin / (2 * r)) * 1000;
      return {
        kind: 'number',
        prompt: t(`Two ${ohms(r)} resistors divide ${vin} V in half. How much current runs down the divider?`, `Dva rezistory ${ohms(r)} dělí ${vin} V napůl. Jaký proud teče děličem?`),
        unit: 'mA',
        answer: ma,
        explain: t(`They are in series: ${ohms(2 * r)} in total. I = ${vin} V / ${2 * r} Ω ≈ ${nice(ma)} mA, all the time, whether anything uses the middle or not.`, `Jsou v sérii: celkem ${ohms(2 * r)}. I = ${vin} V / ${2 * r} Ω ≈ ${nice(ma)} mA, pořád, ať už střed něco používá, nebo ne.`),
      };
    },
  },
  {
    id: 'vd-scale',
    make: (rng) =>
      choice(rng, t('A 1 kΩ + 1 kΩ divider is swapped for 10 kΩ + 10 kΩ. With nothing connected to the middle, what changes?', 'Dělič 1 kΩ + 1 kΩ vyměníš za 10 kΩ + 10 kΩ. Ke středu není nic připojeno. Co se změní?'), t('The voltage stays the same; ten times less current flows', 'Napětí zůstane stejné; teče desetkrát menší proud'), [t('The voltage drops to a tenth', 'Napětí klesne na desetinu'), t('The voltage rises ten times', 'Napětí stoupne desetkrát'), t('Nothing at all, not even the current', 'Vůbec nic, ani proud')], t('Only the ratio sets the voltage. The total resistance sets the current, so bigger values waste less power, but they sag more under a load.', 'Napětí určuje jen poměr. Celkový odpor určuje proud, takže větší hodnoty plýtvají menším výkonem, ale pod zátěží víc poklesnou.')),
  },
  {
    id: 'vd-load',
    make(rng) {
      const vin = pick(rng, [9, 12]);
      const r = pick(rng, [1000, 10000]);
      const k = pick(rng, [1, 2, 4]);
      const load = r * k;
      const par = (r * load) / (r + load);
      const v = (vin * par) / (r + par);
      return {
        kind: 'number',
        prompt: t(`Two ${ohms(r)} resistors divide ${vin} V. A ${ohms(load)} load is connected from the middle to 0 V. What is the middle voltage now?`, `Dva rezistory ${ohms(r)} dělí ${vin} V. Ze středu na 0 V připojíš zátěž ${ohms(load)}. Jaké je teď napětí ve středu?`),
        unit: 'V',
        answer: v,
        explain: t(`The load sits in parallel with the lower resistor: ${ohms(r)} ∥ ${ohms(load)} = ${ohms(Math.round(par))}. Then V = ${vin} V × ${ohms(Math.round(par))} / (${ohms(r)} + ${ohms(Math.round(par))}) ≈ ${nice(v)} V, not ${nice(vin / 2)} V.`, `Zátěž je paralelně ke spodnímu rezistoru: ${ohms(r)} ∥ ${ohms(load)} = ${ohms(Math.round(par))}. Pak V = ${vin} V × ${ohms(Math.round(par))} / (${ohms(r)} + ${ohms(Math.round(par))}) ≈ ${nice(v)} V, ne ${nice(vin / 2)} V.`),
      };
    },
  },
  {
    id: 'vd-sag',
    make: (rng) =>
      choice(rng, t('Why does a divider’s output drop when a load is connected to it?', 'Proč napětí na výstupu děliče klesne, když k němu připojíš zátěž?'), t('The load is in parallel with the lower resistor, which lowers its resistance', 'Zátěž je paralelně ke spodnímu rezistoru, a tím snižuje jeho odpor'), [t('The load raises the battery’s voltage', 'Zátěž zvýší napětí baterie'), t('The load is in series with the upper resistor', 'Zátěž je v sérii s horním rezistorem'), t('The divider’s resistors heat up and change value', 'Rezistory děliče se zahřejí a změní hodnotu')], t('Current into the load comes through the upper resistor too, while the lower half now has two paths: less resistance below, so a smaller share of the voltage.', 'Proud do zátěže teče taky přes horní rezistor, zatímco spodní polovina má teď dvě cesty: menší odpor dole, takže i menší podíl napětí.')),
  },
  {
    id: 'vd-stiff',
    make: (rng) =>
      choice(rng, t('A rule of thumb for a divider that holds its voltage under a load:', 'Pravidlo palce pro dělič, který pod zátěží udrží napětí:'), t('Let at least ten times the load’s current run down the divider', 'Nech děličem téct aspoň desetinásobek proudu zátěže'), [t('Make the upper resistor ten times the lower one', 'Udělej horní rezistor desetkrát větší než spodní'), t('Make both resistors ten times the load’s resistance', 'Udělej oba rezistory desetkrát větší než odpor zátěže'), t('Put a resistor in series with the load', 'Dej do série se zátěží rezistor')], t('If the divider carries much more current than the load takes, the load is a small change. The price is power wasted all the time.', 'Když děličem teče mnohem víc proudu, než si bere zátěž, je zátěž jen malá změna. Cenou je výkon, který se neustále ztrácí.')),
  },
  {
    id: 'vd-wiper',
    make(rng) {
      const vin = pick(rng, [5, 9, 12]);
      const pct = pick(rng, [20, 25, 40, 60, 75]);
      const v = (vin * pct) / 100;
      return {
        kind: 'number',
        prompt: t(`A pot has its ends on 0 V and ${vin} V. Its wiper is turned ${pct} % of the way from the 0 V end. What voltage is on the wiper?`, `Potenciometr má konce na 0 V a ${vin} V. Jezdec je otočený na ${pct} % dráhy od konce 0 V. Jaké napětí je na jezdci?`),
        unit: 'V',
        answer: v,
        explain: t(`The wiper splits the track: ${pct} % of it lies below, so it gets ${pct} % of ${vin} V = ${nice(v)} V.`, `Jezdec rozdělí odporovou dráhu: ${pct} % z ní leží pod ním, takže dostane ${pct} % z ${vin} V = ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'vd-ldr',
    make: (rng) =>
      choice(rng, t('An LDR from a middle strip to 0 V, a 10 kΩ resistor from +9 V to that strip. The room gets darker. What does the middle do?', 'Fotorezistor z prostředního pruhu na 0 V, rezistor 10 kΩ z +9 V na tentýž pruh. V místnosti se setmí. Co udělá střed?'), t('It rises: the LDR’s resistance grows, so it takes a bigger share', 'Stoupne: odpor fotorezistoru roste, takže si vezme větší podíl'), [t('It falls: less light, less voltage', 'Klesne: méně světla, méně napětí'), t('Nothing: a divider always gives half', 'Nic: dělič dává vždycky polovinu'), t('It rises, but only if the LDR is at the top', 'Stoupne, ale jen když je fotorezistor nahoře')], t('In the dark the LDR’s resistance shoots up. As the lower part of the divider, a bigger resistance means a bigger share of the 9 V.', 'Ve tmě odpor fotorezistoru vyletí nahoru. Jako spodní část děliče znamená větší odpor větší podíl z 9 V.')),
  },
  {
    id: 'vd-rheostat',
    make: (rng) =>
      choice(rng, t('A pot is wired with only its wiper and one end pin. What has it become?', 'Potenciometr je zapojený jen jezdcem a jedním krajním vývodem. Co se z něj stalo?'), t('A variable resistor: from 0 Ω up to its full value', 'Proměnný rezistor: od 0 Ω až po plnou hodnotu'), [t('A short circuit', 'Zkrat'), t('A fixed resistor of its full value', 'Pevný rezistor s plnou hodnotou'), t('A voltage divider with three outputs', 'Dělič napětí se třemi výstupy')], t('With the third pin free, only the stretch of track between the end and the wiper counts. Turning it sets the resistance (a rheostat).', 'Když je třetí vývod volný, počítá se jen úsek dráhy mezi koncem a jezdcem. Otáčením nastavuješ odpor (reostat).')),
  },
  {
    id: 'vd-power',
    make: (rng) =>
      choice(rng, t('Why don’t circuits power a motor or a lamp from a voltage divider?', 'Proč obvody nenapájejí motor nebo žárovku z děliče napětí?'), t('The voltage sags under the load, and the divider wastes power all the time', 'Napětí pod zátěží poklesne a dělič neustále plýtvá výkonem'), [t('Dividers only work on AC', 'Děliče fungují jen se střídavým napětím'), t('A divider can only make half the supply', 'Dělič umí udělat jen polovinu napájení'), t('The motor would see a higher voltage than the battery', 'Motor by dostal vyšší napětí než baterie')], t('A load comparable to the divider pulls the middle down; a stiff divider must carry far more current than the load. To feed real loads, use a regulator.', 'Zátěž srovnatelná s děličem stáhne střed dolů; tvrdý dělič musí vést mnohem větší proud než zátěž. Na napájení skutečných zátěží použij stabilizátor.')),
  },
];

// ------------------------------------------------------------------ V-A Curves

const VA: QuestionGen[] = [
  {
    id: 'va-slope',
    make(rng) {
      const r = pick(rng, [220, 470, 1000, 2200, 4700]);
      const v = pick(rng, [2, 4, 5, 8]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A straight line through zero on the curve tracer passes through ${v} V, ${nice(ma)} mA. What resistance is it?`, `Přímka procházející nulou na charakterografu prochází bodem ${v} V, ${nice(ma)} mA. Jaký je to odpor?`),
        unit: 'Ω',
        answer: r,
        explain: t(`R = V / I = ${v} V / ${nice(ma)} mA ≈ ${ohms(r)}. Any point on a straight line through zero gives the same answer.`, `R = V / I = ${v} V / ${nice(ma)} mA ≈ ${ohms(r)}. Kterýkoli bod přímky procházející nulou dá stejný výsledek.`),
      };
    },
  },
  {
    id: 'va-steeper',
    make: (rng) =>
      choice(rng, t('Two straight lines through zero on the tracer: line A is steeper than line B. Which part has less resistance?', 'Dvě přímky procházející nulou na charakterografu: přímka A je strmější než přímka B. Která součástka má menší odpor?'), t('A: at the same voltage it passes more current', 'A: při stejném napětí propustí větší proud'), [t('B: the flatter line', 'B: ta plošší přímka'), t('Both the same: both are straight', 'Obě stejný: obě jsou přímky'), t('You cannot tell without the voltage', 'Bez napětí se to nedá říct')], t('Steep means much current for little voltage. The slope is 1 / R: the steeper the line, the smaller the resistance.', 'Strmá znamená velký proud při malém napětí. Sklon je 1 / R: čím strmější přímka, tím menší odpor.')),
  },
  {
    id: 'va-parallel',
    make(rng) {
      const r = pick(rng, [220, 470, 1000, 2200]);
      const v = pick(rng, [2, 3, 5]);
      const ma = ((2 * v) / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`Two ${ohms(r)} resistors side by side are traced together. How much current does the curve show at ${v} V?`, `Dva rezistory ${ohms(r)} vedle sebe se měří na charakterografu společně. Jaký proud ukáže charakteristika při ${v} V?`),
        unit: 'mA',
        answer: ma,
        explain: t(`Side by side, both get ${v} V and each takes ${nice((v / r) * 1000)} mA: the currents add, ${nice(ma)} mA. The pair is ${ohms(r / 2)}.`, `Vedle sebe mají oba ${v} V a každým teče ${nice((v / r) * 1000)} mA: proudy se sčítají, ${nice(ma)} mA. Dvojice má ${ohms(r / 2)}.`),
      };
    },
  },
  {
    id: 'va-knee-si',
    make: (rng) =>
      choice(rng, t('Where does the forward curve of a silicon rectifier diode such as the 1N4001 bend upwards (its knee)?', 'Kde se charakteristika křemíkové usměrňovací diody, jako je 1N4001, v propustném směru ohne nahoru (koleno)?'), t('At about 0.6–0.7 V', 'Asi při 0.6–0.7 V'), [t('At about 2 V', 'Asi při 2 V'), t('At 0 V: it conducts from the start', 'Při 0 V: vede od začátku'), t('At the supply voltage', 'Při napájecím napětí')], t('Below the knee almost nothing flows; past it the current shoots up while the voltage hardly moves. That is the familiar 0.7 V drop.', 'Pod kolenem neteče skoro nic; za ním proud vyletí nahoru, zatímco napětí se skoro nehne. To je známý úbytek 0.7 V.')),
  },
  {
    id: 'va-reverse',
    make: (rng) =>
      choice(rng, t('What does a diode’s curve look like at negative voltage (connected backwards)?', 'Jak vypadá charakteristika diody při záporném napětí (zapojené obráceně)?'), t('Flat along zero: almost no current', 'Plochá podél nuly: skoro žádný proud'), [t('A straight line, like a resistor', 'Přímka, jako u rezistoru'), t('A mirror of the forward knee', 'Zrcadlový obraz kolena v propustném směru'), t('A vertical line', 'Svislá čára')], t('A diode is a one-way valve: backwards it blocks (until a much higher breakdown voltage, which zeners use on purpose).', 'Dioda je jednosměrný ventil: v závěrném směru nevede (až do mnohem vyššího průrazného napětí, které Zenerovy diody využívají záměrně).')),
  },
  {
    id: 'va-led-colour',
    make: (rng) =>
      choice(rng, t('Two LEDs on the tracer: one has its knee at about 2.0 V, the other at 2.9 V. Which colours are they most likely?', 'Dvě LED na charakterografu: jedna má koleno asi při 2.0 V, druhá při 2.9 V. Jaké barvy to nejspíš jsou?'), t('2.0 V red, 2.9 V green', '2.0 V červená, 2.9 V zelená'), [t('2.0 V green, 2.9 V red', '2.0 V zelená, 2.9 V červená'), t('Both red', 'Obě červené'), t('You cannot tell anything from the knee', 'Z kolena se nedá nic poznat')], t('Red LEDs bend at about 1.8–2.0 V, yellow 2.1 V, green and blue (InGaN) at 2.9–3.1 V. The knee is the forward voltage.', 'Červené LED se ohýbají asi při 1.8–2.0 V, žluté při 2.1 V, zelené a modré (InGaN) při 2.9–3.1 V. Koleno je napětí v propustném směru.')),
  },
  {
    id: 'va-series',
    make(rng) {
      const r = pick(rng, [47, 100, 150, 220]);
      const ma = pick(rng, [5, 10, 15]);
      const v = 2 + (r * ma) / 1000;
      return {
        kind: 'number',
        prompt: t(`A red LED needs 2.0 V for ${ma} mA. It is traced in a row with ${ohms(r)}. At what voltage does the pair’s curve pass ${ma} mA?`, `Červená LED potřebuje na ${ma} mA napětí 2.0 V. Na charakterografu se měří v sérii s ${ohms(r)}. Při jakém napětí projde charakteristika dvojice hodnotou ${ma} mA?`),
        unit: 'V',
        answer: v,
        explain: t(`In a row, the same ${ma} mA flows through both and the volts add: 2.0 V + ${ohms(r)} × ${ma} mA = ${nice(v)} V.`, `V sérii teče oběma stejných ${ma} mA a napětí se sčítají: 2.0 V + ${ohms(r)} × ${ma} mA = ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'va-lamp-hot',
    make(rng) {
      const [v, a] = pick(rng, [[6, 0.05], [12, 0.1], [3.5, 0.2], [24, 0.05]] as const);
      const r = v / a;
      return {
        kind: 'number',
        prompt: t(`A bulb is rated ${v} V, ${nice(a * 1000)} mA. What is its resistance when it glows at its rated voltage?`, `Žárovka je na ${v} V, ${nice(a * 1000)} mA. Jaký má odpor, když svítí při jmenovitém napětí?`),
        unit: 'Ω',
        answer: r,
        explain: t(`R = ${v} V / ${nice(a * 1000)} mA = ${ohms(r)}. Cold, a tungsten filament has only about a tenth of that.`, `R = ${v} V / ${nice(a * 1000)} mA = ${ohms(r)}. Studené wolframové vlákno má jen asi desetinu.`),
      };
    },
  },
  {
    id: 'va-lamp-shape',
    make: (rng) =>
      choice(rng, t('Why does a filament lamp’s V-A curve bend over instead of being a straight line?', 'Proč se V-A charakteristika žárovky ohýbá, místo aby byla přímka?'), t('The filament heats up, and hot tungsten resists more', 'Vlákno se zahřívá a horký wolfram má větší odpor'), [t('The glass blocks current at high voltage', 'Sklo při vysokém napětí blokuje proud'), t('It has a knee like a diode', 'Má koleno jako dioda'), t('The battery runs down during the sweep', 'Baterie se během měření vybíjí')], t('More voltage, more power, a hotter filament, more resistance: the current grows slower than the voltage. Cold, it is steep (low resistance): the switch-on surge.', 'Víc napětí, víc výkonu, teplejší vlákno, větší odpor: proud roste pomaleji než napětí. Studená je strmá (malý odpor): proudový náraz při zapnutí.')),
  },
  {
    id: 'll-ends',
    make(rng) {
      const vin = pick(rng, [5, 9, 12]);
      const r = pick(rng, [220, 330, 470, 1000]);
      const ma = (vin / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A ${vin} V battery feeds a part through ${ohms(r)}. Its load line starts at ${vin} V with no current. How much current does it show at 0 V (the part replaced by a wire)?`, `${vin}V baterie napájí součástku přes ${ohms(r)}. Zatěžovací přímka začíná v ${vin} V bez proudu. Jaký proud ukazuje při 0 V (součástka nahrazená drátem)?`),
        unit: 'mA',
        answer: ma,
        explain: t(`At 0 V across the part, the whole ${vin} V is on the resistor: I = ${vin} V / ${ohms(r)} ≈ ${nice(ma)} mA. The load line runs straight between the two ends.`, `Při 0 V na součástce je celých ${vin} V na rezistoru: I = ${vin} V / ${ohms(r)} ≈ ${nice(ma)} mA. Zatěžovací přímka vede rovně mezi oběma konci.`),
      };
    },
  },
  {
    id: 'll-q',
    make(rng) {
      const vin = pick(rng, [5, 9, 12]);
      const ma = pick(rng, [5, 10, 15, 20]);
      const r = ((vin - 2) / ma) * 1000;
      return {
        kind: 'number',
        prompt: t(`A red LED’s curve passes 2.0 V at ${ma} mA. From ${vin} V, which resistor makes the load line cross it right there?`, `Charakteristika červené LED prochází bodem 2.0 V při ${ma} mA. Jaký rezistor z ${vin} V zajistí, že ji zatěžovací přímka protne právě tam?`),
        unit: 'Ω',
        answer: r,
        explain: t(`The line must pass ${vin} V at 0 mA and 2.0 V at ${ma} mA: the resistor takes the other ${vin - 2} V at ${ma} mA, R = ${vin - 2} V / ${ma} mA ≈ ${ohms(Math.round(r))}.`, `Přímka musí projít bodem ${vin} V při 0 mA a 2.0 V při ${ma} mA: na rezistoru je zbylých ${vin - 2} V při ${ma} mA, R = ${vin - 2} V / ${ma} mA ≈ ${ohms(Math.round(r))}.`),
      };
    },
  },
  {
    id: 'll-flatter',
    make: (rng) =>
      choice(rng, t('A load line feeds an LED. The resistor is swapped for a bigger one. What happens on the tracer?', 'Zatěžovací přímka napájí LED. Rezistor vyměníš za větší. Co se stane na charakterografu?'), t('The line gets flatter and the crossing slides down to less current', 'Přímka bude plošší a průsečík sklouzne dolů k menšímu proudu'), [t('The line moves up: more current', 'Přímka se posune nahoru: větší proud'), t('The LED’s curve changes shape', 'Charakteristika LED změní tvar'), t('Nothing: the line always ends at the battery voltage', 'Nic: přímka vždy končí na napětí baterie')], t('Both lines still start at the battery voltage, but a bigger resistor gives less current at 0 V: a flatter line, meeting the LED’s knee lower down.', 'Obě přímky pořád začínají na napětí baterie, ale větší rezistor dá při 0 V menší proud: plošší přímka, která potká koleno LED níž.')),
  },
];

const REG: QuestionGen[] = [
  {
    id: 'reg-headroom',
    make: (rng) =>
      choice(rng, t('What is the lowest input voltage at which an LM7805 still gives a steady 5 V?', 'Jaké nejnižší vstupní napětí ještě stačí, aby LM7805 dával stálých 5 V?'), t('About 7 V: it needs about 2 V of headroom', 'Asi 7 V: potřebuje asi 2 V rezervu'), [t('5 V: input and output are the same', '5 V: vstup a výstup jsou stejné'), t('5.7 V: one diode drop above', '5.7 V: o jeden úbytek diody víc'), t('12 V: it is made for car batteries', '12 V: je dělaný pro autobaterie')], t('The transistor inside can only take voltage away, and needs about 2 V across itself to work. Below 7 V in, the output follows the input 2 V lower: dropout.', 'Tranzistor uvnitř umí napětí jen ubrat a ke své práci potřebuje asi 2 V na sobě. Pod 7 V na vstupu sleduje výstup vstup o 2 V níž: dropout.')),
  },
  {
    id: 'reg-power',
    make(rng) {
      const vin = pick(rng, [9, 12, 15]);
      const ma = pick(rng, [100, 200, 250, 400]);
      const w = ((vin - 5) * ma) / 1000;
      return {
        kind: 'number',
        prompt: t(`An LM7805 runs from ${vin} V and supplies ${ma} mA. How many watts of heat does it make (ignore its own few mA)?`, `LM7805 běží z ${vin} V a dodává ${ma} mA. Kolik wattů tepla vyrobí (jeho vlastních pár mA zanedbej)?`),
        unit: 'W',
        answer: w,
        explain: t(`It drops ${vin} − 5 = ${vin - 5} V at ${ma} mA: P = ${vin - 5} V × ${nice(ma / 1000)} A = ${nice(w)} W.`, `Ubírá ${vin} − 5 = ${vin - 5} V při ${ma} mA: P = ${vin - 5} V × ${nice(ma / 1000)} A = ${nice(w)} W.`),
      };
    },
  },
  {
    id: 'reg-efficiency',
    make(rng) {
      const vin = pick(rng, [9, 10, 12, 20]);
      const eff = (5 / vin) * 100;
      return {
        kind: 'number',
        prompt: t(`An LM7805 makes 5 V from ${vin} V. Roughly what is its efficiency, in per cent?`, `LM7805 dělá 5 V z ${vin} V. Jaká je zhruba jeho účinnost v procentech?`),
        unit: '%',
        answer: eff,
        explain: t(`The same current flows in and out, so power out / power in = 5 V / ${vin} V ≈ ${nice(eff)} %. The rest is heat.`, `Dovnitř i ven teče stejný proud, takže výkon na výstupu / výkon na vstupu = 5 V / ${vin} V ≈ ${nice(eff)} %. Zbytek je teplo.`),
      };
    },
  },
  {
    id: 'reg-current',
    make: (rng) =>
      choice(rng, t('An LM7805 on 12 V supplies 100 mA to its load. About how much current does it take from the 12 V side?', 'LM7805 na 12 V dodává zátěži 100 mA. Jaký proud zhruba odebírá ze strany 12 V?'), t('About 100 mA (plus a few mA for itself)', 'Asi 100 mA (plus pár mA pro sebe)'), [t('About 42 mA: power in equals power out', 'Asi 42 mA: výkon na vstupu se rovná výkonu na výstupu'), t('About 240 mA: 12 / 5 times as much', 'Asi 240 mA: 12 / 5krát víc'), t('Nothing: it makes its own', 'Nic: vyrábí si vlastní')], t('A linear regulator is a valve, not a transformer: the current passes through it. Only the voltage is cut, and the difference becomes heat.', 'Lineární stabilizátor je ventil, ne transformátor: proud jím prochází. Ubere se jen napětí a rozdíl se změní v teplo.')),
  },
  {
    id: 'reg-317-out',
    make(rng) {
      const r1 = pick(rng, [220, 240, 330]);
      const r2 = pick(rng, [330, 560, 680, 1000, 2200]);
      const v = 1.25 * (1 + r2 / r1);
      return {
        kind: 'number',
        prompt: t(`An LM317 has R1 = ${ohms(r1)} from OUT to ADJ and R2 = ${ohms(r2)} from ADJ to ground. What is its output voltage?`, `LM317 má R1 = ${ohms(r1)} z OUT na ADJ a R2 = ${ohms(r2)} z ADJ na zem. Jaké je jeho výstupní napětí?`),
        unit: 'V',
        answer: v,
        explain: t(`V = 1.25 V × (1 + R2 / R1) = 1.25 × (1 + ${r2} / ${r1}) ≈ ${nice(v)} V.`, `V = 1.25 V × (1 + R2 / R1) = 1.25 × (1 + ${r2} / ${r1}) ≈ ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'reg-317-r2',
    make(rng) {
      const v = pick(rng, [5, 6.25, 7.5, 10, 12.5]);
      const r2 = 240 * (v / 1.25 - 1);
      return {
        kind: 'number',
        prompt: t(`An LM317 with R1 = 240 Ω should give ${nice(v)} V. What R2 (ADJ to ground) does it need?`, `LM317 s R1 = 240 Ω má dávat ${nice(v)} V. Jaký R2 (z ADJ na zem) potřebuje?`),
        unit: 'Ω',
        answer: r2,
        explain: t(`${nice(v)} V / 1.25 V = ${nice(v / 1.25)}, so R2 / R1 = ${nice(v / 1.25 - 1)} and R2 = ${nice(r2)} Ω.`, `${nice(v)} V / 1.25 V = ${nice(v / 1.25)}, takže R2 / R1 = ${nice(v / 1.25 - 1)} a R2 = ${nice(r2)} Ω.`),
      };
    },
  },
  {
    id: 'reg-heatsink',
    make: (rng) =>
      choice(rng, t('An LM7805 gets too hot and its output switches off by itself. What happened?', 'LM7805 se přehřeje a jeho výstup se sám vypne. Co se stalo?'), t('Thermal shutdown: it protects itself until it cools', 'Tepelná ochrana: chrání se, dokud nevychladne'), [t('It burnt out for good', 'Natrvalo se spálil'), t('The input capacitor is empty', 'Vstupní kondenzátor je prázdný'), t('It went into dropout', 'Přešel do dropoutu')], t('Too much power, (V_in − 5 V) × I, for the package. Less load, a lower input or a heatsink fixes it; the chip comes back once it cools.', 'Na pouzdro je to moc výkonu, (V_in − 5 V) × I. Pomůže menší zátěž, nižší vstupní napětí nebo chladič; čip se vrátí, jakmile vychladne.')),
  },
  {
    id: 'reg-heatsink-why',
    make: (rng) =>
      choice(rng, t('What does a heatsink on a regulator do?', 'Co dělá chladič na stabilizátoru?'), t('Spreads its heat into the air, so it can burn more watts', 'Rozvádí jeho teplo do vzduchu, takže může spálit víc wattů'), [t('Lowers the power it makes', 'Sníží výkon, který vyrábí'), t('Raises the output voltage', 'Zvýší výstupní napětí'), t('Lets it work with less headroom', 'Umožní mu pracovat s menší rezervou napětí')], t('The watts are the same; the heatsink only gets rid of them faster, so the chip stays below its shutdown temperature.', 'Wattů je stejně; chladič se jich jen rychleji zbaví, takže čip zůstane pod teplotou, při které se vypíná.')),
  },
  {
    id: 'reg-ripple',
    make(rng) {
      const peak = pick(rng, [9, 10, 12]);
      const ripple = pick(rng, [1, 2, 3, 4]);
      const low = peak - ripple;
      const ok = low >= 7;
      const why = ok ? t('still leaves 2 V of headroom', 'pořád nechává 2 V rezervu') : t('is less than 7 V, so the output dips with every ripple', 'je méně než 7 V, takže výstup klesne s každou vlnkou');
      return choice(
        rng,
        t(`After a bridge and capacitor, the voltage swings between ${peak} V and ${low} V. Will an LM7805 give a flat 5 V from it?`, `Za můstkem a kondenzátorem kolísá napětí mezi ${peak} V a ${low} V. Dá z toho LM7805 rovných 5 V?`),
        ok ? t('Yes: even the bottom of the ripple is 7 V or more', 'Ano: i spodek zvlnění je 7 V nebo víc') : t('No: at the bottom of the ripple it has less than 2 V of headroom', 'Ne: na spodku zvlnění má méně než 2 V rezervu'),
        [ok ? t('No: it needs a ripple-free input', 'Ne: potřebuje vstup bez zvlnění') : t('Yes: it only needs more than 5 V', 'Ano: stačí mu víc než 5 V'), t('Only without a load', 'Jen bez zátěže'), t('Only if the capacitor is removed', 'Jen když se kondenzátor odstraní')],
        t(`What counts is the lowest point: ${low} V ${why}.`, `Rozhoduje nejnižší bod: ${low} V ${why}.`),
      );
    },
  },
  {
    id: 'reg-vs-zener',
    make: (rng) =>
      choice(rng, t('Why use a regulator chip instead of a resistor and a zener diode?', 'Proč použít čip stabilizátoru místo rezistoru a Zenerovy diody?'), t('It holds the voltage at any load and wastes little current when the load is small', 'Drží napětí při jakékoli zátěži a při malé zátěži plýtvá jen málo proudem'), [t('It needs less input voltage', 'Potřebuje menší vstupní napětí'), t('It makes no heat', 'Nevyrábí žádné teplo'), t('It works on AC directly', 'Funguje přímo se střídavým napětím')], t('A zener needs a resistor chosen for one load and burns the spare current all the time; the regulator passes only what the load takes, from no load up to an amp or more.', 'Zenerova dioda potřebuje rezistor vybraný pro jednu zátěž a přebytečný proud neustále pálí; stabilizátor propustí jen to, co si zátěž vezme, od nulové zátěže až po ampér a víc.')),
  },
  {
    id: 'reg-pins',
    make: (rng) =>
      choice(rng, t('An LM7805 in a TO-220 package, printed face towards you, legs down. Which are its legs, from the left?', 'LM7805 v pouzdře TO-220, potištěnou stranou k tobě, nožičkami dolů. Jaké má vývody zleva?'), 'IN, GND, OUT', ['OUT, GND, IN', 'GND, IN, OUT', 'ADJ, OUT, IN'], t('IN, GND, OUT; the metal tab is GND too. ADJ, OUT, IN is the LM317, a different order: always check the datasheet.', 'IN, GND, OUT; kovová ploška je taky GND. ADJ, OUT, IN je LM317, jiné pořadí: vždycky si ověř katalogový list.')), // i18n-ignore (pin names)
  },
];

// ------------------------------------------------------------------ PNP Transistors

const PNP: QuestionGen[] = [
  {
    id: 'pnp-on',
    make: (rng) =>
      choice(rng, t('When does a PNP transistor switch on?', 'Kdy tranzistor PNP sepne?'), t('When its base is pulled about 0.7 V below its emitter', 'Když mu bázi stáhneš asi o 0.7 V pod emitor'), [t('When its base is raised about 0.7 V above its emitter', 'Když mu bázi zvedneš asi o 0.7 V nad emitor'), t('When its base is about 0.7 V above −', 'Když je báze asi 0.7 V nad −'), t('When its collector is on +', 'Když je kolektor na +')], t('A PNP is the NPN mirrored: current must flow out of its base, so the base goes about 0.7 V below the emitter, which sits on +.', 'PNP je zrcadlový NPN: proud musí z báze vytékat, takže báze jde asi 0.7 V pod emitor, který je na +.')),
  },
  {
    id: 'pnp-arrow',
    make: (rng) =>
      choice(rng, t('In the schematic symbol of a PNP transistor, where does the arrow point?', 'Kam míří šipka ve schematické značce tranzistoru PNP?'), t('On the emitter, inwards towards the base', 'Na emitoru, dovnitř k bázi'), [t('On the emitter, outwards away from the base', 'Na emitoru, ven od báze'), t('On the collector, inwards', 'Na kolektoru, dovnitř'), t('On the base, towards the circle', 'Na bázi, ke kroužku')], t('The arrow sits on the emitter and shows which way current flows: out of an NPN’s emitter, into a PNP’s.', 'Šipka je na emitoru a ukazuje směr proudu: z emitoru NPN ven, do emitoru PNP dovnitř.')),
  },
  {
    id: 'pnp-ib',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const rb = pick(rng, [1000, 2200, 4700, 10000]);
      const ma = ((v - 0.7) / rb) * 1000;
      return {
        kind: 'number',
        prompt: t(`A PNP’s emitter is on +${v} V. Its base is pulled down to 0 V through ${ohms(rb)}. How much current flows out of the base?`, `Emitor PNP je na +${v} V. Bázi stahuje ${ohms(rb)} dolů na 0 V. Jaký proud vytéká z báze?`),
        unit: 'mA',
        answer: ma,
        explain: t(`The base sits 0.7 V below the emitter, at ${nice(v - 0.7)} V. Ib = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ma)} mA.`, `Báze sedí 0.7 V pod emitorem, na ${nice(v - 0.7)} V. Ib = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ma)} mA.`),
      };
    },
  },
  {
    id: 'pnp-min-ib',
    make(rng) {
      const ma = pick(rng, [50, 100, 150, 200]);
      const beta = pick(rng, [100, 150, 200]);
      const ib = ma / beta;
      return {
        kind: 'number',
        prompt: t(`A PNP with β = ${beta} must switch a ${ma} mA load from the + side. What is the least base current that can do it?`, `PNP s β = ${beta} má ze strany + spínat zátěž ${ma} mA. Jaký nejmenší proud báze to zvládne?`),
        unit: 'mA',
        answer: ib,
        explain: t(`Ib = Ic / β = ${ma} mA / ${beta} ≈ ${nice(ib)} mA. To be sure it is fully on, a designer gives it five to ten times more.`, `Ib = Ic / β = ${ma} mA / ${beta} ≈ ${nice(ib)} mA. Aby byl jistě úplně sepnutý, dá mu konstruktér pětkrát až desetkrát víc.`),
      };
    },
  },
  {
    id: 'pnp-high-side',
    make: (rng) =>
      choice(rng, t('Why is an NPN a poor switch on the + side of a load (collector on +, load from the emitter to −)?', 'Proč je NPN špatný spínač na straně + zátěže (kolektor na +, zátěž z emitoru na −)?'), t('Its emitter stays 0.7 V below its base, so it never switches fully on', 'Emitor mu zůstane 0.7 V pod bází, takže nikdy úplně nesepne'), [t('It conducts backwards and burns out', 'Vede obráceně a spálí se'), t('It cannot carry more than 1 mA there', 'Tam neunese víc než 1 mA'), t('It works exactly as well as a PNP', 'Funguje přesně stejně dobře jako PNP')], t('Up there it is an emitter follower: the load gets the base voltage minus 0.7 V, and the transistor keeps the rest as heat. A PNP, emitter on +, saturates.', 'Nahoře je to emitorový sledovač: zátěž dostane napětí báze mínus 0.7 V a tranzistor si zbytek nechá jako teplo. PNP s emitorem na + se saturuje.')),
  },
  {
    id: 'pnp-pullup',
    make: (rng) =>
      choice(rng, t('What is the resistor from a PNP’s base to its emitter for?', 'K čemu je rezistor z báze PNP na jeho emitor?'), t('It holds the base at the emitter, so the PNP stays firmly off when nothing pulls it down', 'Drží bázi u emitoru, takže PNP zůstane spolehlivě zavřený, když ho nic nestahuje'), [t('It limits the collector current', 'Omezuje proud kolektoru'), t('It switches the PNP on', 'Spíná PNP'), t('It protects the base from reverse voltage', 'Chrání bázi před závěrným napětím')], t('A floating base can drift half on from leakage and noise. The pull-up keeps it at the emitter’s voltage; whatever drives the base easily overpowers it.', 'Plovoucí báze se svodem a rušením může napůl otevřít. Pull-up ji drží na napětí emitoru; cokoli bázi budí, ho snadno přetlačí.')),
  },
  {
    id: 'pnp-push-pull',
    make: (rng) =>
      choice(rng, t('In a push-pull stage (NPN to +, PNP to −, emitters joined), the input is high. What happens?', 'Ve dvojčinném stupni (NPN na +, PNP na −, emitory spojené) je vstup nahoře. Co se stane?'), t('The NPN conducts and pushes the output up; the PNP is off', 'NPN vede a vytlačí výstup nahoru; PNP je zavřený'), [t('The PNP conducts and pulls the output down', 'PNP vede a stáhne výstup dolů'), t('Both conduct and short the supply', 'Vedou oba a zkratují napájení'), t('Neither conducts', 'Nevede ani jeden')], t('Input high: the NPN’s base is above its emitter (on), the PNP’s base is above its emitter too (off). Only one ever conducts.', 'Vstup nahoře: báze NPN je nad jeho emitorem (sepnutý), báze PNP je taky nad jeho emitorem (zavřený). Vede vždy jen jeden.')),
  },
  {
    id: 'pnp-mirror',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [1000, 2200, 4700]);
      const ma = ((v - 0.7) / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A PNP current mirror runs from ${v} V; the reference transistor’s collector goes to 0 V through ${ohms(r)}. About how much current does the second transistor copy into its load?`, `Proudové zrcadlo s PNP běží z ${v} V; kolektor referenčního tranzistoru jde přes ${ohms(r)} na 0 V. Jaký proud zhruba zkopíruje druhý tranzistor do své zátěže?`),
        unit: 'mA',
        answer: ma,
        explain: t(`The reference: (${v} V − 0.7 V) / ${r} Ω ≈ ${nice(ma)} mA. The second, identical transistor with the same base voltage copies it.`, `Reference: (${v} V − 0.7 V) / ${r} Ω ≈ ${nice(ma)} mA. Druhý, stejný tranzistor se stejným napětím báze ho zkopíruje.`),
      };
    },
  },
  {
    id: 'pnp-twin',
    make: (rng) =>
      choice(rng, t('Which part is the PNP twin of the 2N3904?', 'Který typ je dvojče 2N3904 ve verzi PNP?'), '2N3906', ['1N4001', 'NE555', 'LM7805'], t('The 2N3906 is the complementary PNP: same case, same pins, every polarity reversed.', '2N3906 je komplementární PNP: stejné pouzdro, stejné vývody, každá polarita obráceně.')),
  },
];

// ------------------------------------------------------------------ Unipolar Transistors

const FET: QuestionGen[] = [
  {
    id: 'fet-gate',
    make: (rng) =>
      choice(rng, t('A MOSFET is switched on and stays on. How much current flows into its gate meanwhile?', 'MOSFET je sepnutý a zůstává sepnutý. Jaký proud mezitím teče do jeho gate?'), t('Practically none: the gate is insulated', 'Prakticky žádný: gate je izolovaná'), [t('The drain current divided by its gain', 'Proud drainu dělený zesílením'), t('About 0.7 mA, like a base', 'Asi 0.7 mA, jako do báze'), t('The same as the drain current', 'Stejný jako proud drainu')], t('The gate is a plate on a film of glass. Only while it charges or discharges does a little current flow; held steady, nothing does. A bipolar transistor needs a base current the whole time.', 'Gate je destička na vrstvičce skla. Jen když se nabíjí nebo vybíjí, teče trocha proudu; ustáleně neteče nic. Bipolární tranzistor potřebuje proud báze pořád.')),
  },
  {
    id: 'fet-float',
    make: (rng) =>
      choice(rng, t('A MOSFET’s gate was charged to 9 V through a button, and nothing else is connected to it. The button is let go. What does the MOSFET do?', 'Gate MOSFETu se přes tlačítko nabila na 9 V a nic dalšího k ní nevede. Tlačítko se pustí. Co MOSFET udělá?'), t('It stays on: the gate keeps its charge', 'Zůstane sepnutý: gate si drží náboj'), [t('It switches off at once', 'Okamžitě se vypne'), t('It burns out', 'Spálí se'), t('It switches on and off quickly', 'Rychle se zapíná a vypíná')], t('The insulated gate is a small capacitor with nowhere to discharge. That is why a gate needs a pull-down resistor to its source (or something that always drives it).', 'Izolovaná gate je malý kondenzátor, který se nemá kam vybít. Proto gate potřebuje pull-down rezistor na source (nebo něco, co ji pořád budí).')),
  },
  {
    id: 'fet-pins',
    make: (rng) =>
      choice(rng, t('A 2N7000 in its TO-92 case, flat face towards you, legs down. Which are its pins, from the left?', '2N7000 v pouzdře TO-92, plochou stranou k tobě, nožičkami dolů. Jaké má vývody zleva?'), 'S G D', ['E B C', 'G D S', 'D S G'], t('Source, gate, drain. E B C is the 2N3904’s, G D S a TO-220 power MOSFET’s, D S G the 2N5457 JFET’s. The case tells you nothing: read the datasheet.', 'Source, gate, drain. E B C má 2N3904, G D S výkonový MOSFET v TO-220, D S G JFET 2N5457. Pouzdro ti nic neřekne: čti katalogový list.')), // i18n-ignore (pin names)
  },
  {
    id: 'fet-logic',
    make: (rng) =>
      choice(rng, t('A 3.3 V microcontroller pin must switch a 2 A load through a MOSFET, gate straight on the pin. Which one?', 'Pin mikrokontroléru s 3.3 V má přes MOSFET spínat zátěž 2 A, gate přímo na pinu. Který?'), t('IRLZ44N, a logic-level MOSFET', 'IRLZ44N, MOSFET pro logickou úroveň'), [t('IRFZ44N, rated fully on at 10 V', 'IRFZ44N, zaručeně sepnutý při 10 V'), t('Any MOSFET rated for more than 2 A', 'Jakýkoli MOSFET na víc než 2 A'), t('Either: a gate takes no current', 'Kterýkoli: gate nebere žádný proud')], t('A standard MOSFET’s threshold can be up to 4 V and its R DS(on) is given at 10 V. A logic-level one is given at 4–5 V. Check R DS(on) at the gate voltage you really have.', 'Práh standardního MOSFETu může být až 4 V a jeho R DS(on) je udaný pro 10 V. Typ pro logickou úroveň má údaje pro 4–5 V. Kontroluj R DS(on) pro napětí gate, které opravdu máš.')),
  },
  {
    id: 'fet-heat',
    make(rng) {
      const a = pick(rng, [1, 2, 3, 5]);
      const mohm = pick(rng, [10, 22, 40, 100]);
      const w = a * a * mohm / 1000;
      return {
        kind: 'number',
        prompt: t(`A MOSFET fully on has R DS(on) = ${mohm} mΩ and carries ${a} A. How much heat does it make?`, `Sepnutý MOSFET má R DS(on) = ${mohm} mΩ a vede ${a} A. Kolik tepla vyrábí?`),
        unit: 'W',
        answer: w,
        explain: t(`P = I² × R = ${a}² × ${mohm / 1000} Ω = ${nice(w)} W. Fully on, a MOSFET is a resistor; its heat grows with the square of the current.`, `P = I² × R = ${a}² × ${mohm / 1000} Ω = ${nice(w)} W. Sepnutý MOSFET je rezistor; jeho teplo roste s druhou mocninou proudu.`),
      };
    },
  },
  {
    id: 'fet-drop',
    make(rng) {
      const ma = pick(rng, [50, 100, 150, 200]);
      const r = pick(rng, [1.2, 1.8, 2.5, 5]);
      const v = (ma / 1000) * r;
      return {
        kind: 'number',
        prompt: t(`A 2N7000, fully on, shows ${nice(r)} Ω from drain to source and carries ${ma} mA. What voltage is left across it?`, `Sepnutý 2N7000 má mezi drainem a source ${nice(r)} Ω a vede ${ma} mA. Jaké napětí na něm zbude?`),
        unit: 'V',
        answer: v,
        explain: t(`V = I × R = ${ma / 1000} A × ${nice(r)} Ω = ${nice(v)} V. A MOSFET has no fixed 0.2 V drop like a saturated bipolar transistor: it acts as a resistor.`, `V = I × R = ${ma / 1000} A × ${nice(r)} Ω = ${nice(v)} V. MOSFET nemá pevný úbytek 0.2 V jako saturovaný bipolární tranzistor: chová se jako rezistor.`),
      };
    },
  },
  {
    id: 'fet-threshold',
    make: (rng) =>
      choice(rng, t('A datasheet gives V GS(th) = 2 V. What happens with exactly 2 V on the gate?', 'Katalogový list udává V GS(th) = 2 V. Co se stane s přesně 2 V na gate?'), t('It just begins to conduct, a fraction of a milliamp', 'Právě začíná vést, zlomek miliampéru'), [t('It is fully on', 'Je úplně sepnutý'), t('It burns out', 'Spálí se'), t('The gate starts to take current', 'Gate začne brát proud')], t('The threshold is where a tiny test current flows (often 250 µA or 1 mA). Fully on takes a few volts more: look for R DS(on) and the gate voltage it is given at.', 'Práh je tam, kde teče malinký zkušební proud (často 250 µA nebo 1 mA). Úplné sepnutí chce o pár voltů víc: hledej R DS(on) a napětí gate, pro které platí.')),
  },
  {
    id: 'fet-pmos',
    make: (rng) =>
      choice(rng, t('A P-channel MOSFET switches a load from the + side. How is it wired?', 'MOSFET s kanálem P spíná zátěž ze strany +. Jak je zapojený?'), t('Source on +, load from the drain to −; pull the gate below the source to switch on', 'Source na +, zátěž z drainu na −; sepne, když gate stáhneš pod source'), [t('Drain on +, source to the load; raise the gate above + to switch on', 'Drain na +, source k zátěži; sepne, když gate zvedneš nad +'), t('Source on −, the load on its drain', 'Source na −, zátěž na drainu'), t('Gate on +, source to the load', 'Gate na +, source k zátěži')], t('The P-channel is the N-channel mirrored: source on +, on when the gate is a few volts below it. A pull-up from gate to source keeps it off.', 'Kanál P je zrcadlo kanálu N: source na +, sepnutý, když je gate o pár voltů pod ním. Pull-up z gate na source ho drží zavřený.')),
  },
  {
    id: 'fet-bridge',
    make: (rng) =>
      choice(rng, t('In an H-bridge, what must never happen?', 'Co se v H-můstku nesmí nikdy stát?'), t('Both transistors of one side conducting at once', 'Že vedou oba tranzistory jedné strany naráz'), [t('Both outputs low at once', 'Že jsou oba výstupy dole naráz'), t('The motor turning backwards', 'Že se motor točí pozpátku'), t('The motor’s current flowing through a body diode', 'Že proud motoru teče vnitřní diodou')], t('One side’s two transistors on together short + to − (shoot-through), and they burn. Both outputs alike just stops (brakes) the motor, and the body diodes catch its kick.', 'Dva tranzistory jedné strany sepnuté spolu zkratují + a − (průstřel) a shoří. Oba výstupy stejně motor jen zastaví (zabrzdí) a vnitřní diody zachytí jeho kopanec.')),
  },
  {
    id: 'fet-jfet',
    make: (rng) =>
      choice(rng, t('A JFET’s gate is wired straight to its source. What does it do?', 'Gate JFETu je spojená přímo se source. Co dělá?'), t('It conducts its full current, I DSS', 'Vede svůj plný proud, I DSS'), [t('Nothing: it is off', 'Nic: je zavřený'), t('It burns out', 'Spálí se'), t('It conducts only through its gate', 'Vede jen přes gate')], t('A JFET is normally on: its channel is open until the gate goes below the source and pinches it. Gate on source is as open as it gets.', 'JFET je normálně otevřený: kanál má otevřený, dokud gate nejde pod source a nezaškrtí ho. Gate na source je otevřený naplno.')),
  },
  {
    id: 'fet-saturation',
    make: (rng) =>
      choice(rng, t('A MOSFET is “in saturation”. What does that mean?', 'MOSFET je „v saturaci“. Co to znamená?'), t('The channel is pinched at the drain: it sets the current itself and keeps a good part of the voltage', 'Kanál je u drainu zaškrcený: proud si nastaví sám a nechá si velkou část napětí'), [t('It is fully on, like a closed switch', 'Je úplně sepnutý, jako sepnutý spínač'), t('It is off', 'Je zavřený'), t('Its gate is overloaded', 'Jeho gate je přetížená')], t('The opposite of a bipolar transistor’s saturation. Fully on, a MOSFET is in its ohmic (linear) region, acting as a small resistor.', 'Opak saturace bipolárního tranzistoru. Úplně sepnutý MOSFET je v odporové (lineární) oblasti a chová se jako malý rezistor.')),
  },
];

const TF: QuestionGen[] = [
  {
    id: 'tf-what',
    make: (rng) =>
      choice(rng, t('How does energy get from a transformer’s primary to its secondary?', 'Jak se energie dostane z primáru transformátoru do sekundáru?'), t('Through the changing magnetic field in the core', 'Přes měnící se magnetické pole v jádru'), [t('Through a wire inside joining the two windings', 'Drátem uvnitř, který obě vinutí spojuje'), t('Through the iron core, which conducts the current', 'Železným jádrem, které vede proud'), t('Through the air, as sparks', 'Vzduchem, jako jiskry')], t('No copper joins the windings: AC in the primary makes a field that keeps reversing, and that changing field pushes a voltage into the secondary.', 'Vinutí nespojuje žádná měď: střídavý proud v primáru vytvoří pole, které se pořád obrací, a to měnící se pole vtlačí napětí do sekundáru.')),
  },
  {
    id: 'tf-out',
    make(rng) {
      const vin = pick(rng, [12, 24, 230]);
      const [np, ns] = pick(rng, [[2, 1], [4, 1], [1, 2], [10, 1], [20, 1]] as [number, number][]);
      const v = (vin * ns) / np;
      return {
        kind: 'number',
        prompt: t(`A transformer with a ${np}:${ns} turns ratio (primary:secondary) gets ${vin} V AC. How many volts come out of the secondary?`, `Transformátor s převodem ${np}:${ns} (primár:sekundár) dostane ${vin} V střídavého. Kolik voltů vyjde ze sekundáru?`),
        unit: 'V',
        answer: v,
        tolerance: 0.02,
        explain: t(`V out = V in × Ns / Np = ${vin} V × ${ns} / ${np} = ${nice(v)} V.`, `U ven = U dovnitř × Ns / Np = ${vin} V × ${ns} / ${np} = ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'tf-ratio',
    make(rng) {
      const [vin, vout, ans] = pick(rng, [[230, 23, '10:1'], [12, 6, '2:1'], [9, 18, '1:2'], [24, 6, '4:1']] as [number, number, string][]);
      return choice(rng, t(`Which turns ratio (primary:secondary) turns ${vin} V AC into ${vout} V?`, `Který převod (primár:sekundár) udělá z ${vin} V střídavého ${vout} V?`), ans, ['10:1', '2:1', '1:2', '4:1', '1:10'].filter((r) => r !== ans).slice(0, 3), t(`${vout} V is ${nice(vout / vin)} times ${vin} V, so the secondary needs ${nice(vout / vin)} times the primary’s turns: ${ans}.`, `${vout} V je ${nice(vout / vin)}násobek ${vin} V, takže sekundár potřebuje ${nice(vout / vin)}násobek závitů primáru: ${ans}.`));
    },
  },
  {
    id: 'tf-dc',
    make: (rng) =>
      choice(rng, t('What happens if you connect a transformer’s primary to a DC battery?', 'Co se stane, když primár transformátoru připojíš na stejnosměrnou baterii?'), t('Nothing comes out of the secondary, and the primary draws a big current', 'Ze sekundáru nic nevyjde a primár táhne velký proud'), [t('The same voltage comes out, scaled by the ratio', 'Vyjde stejné napětí, přepočtené převodem'), t('It turns the DC into AC', 'Udělá ze stejnosměrného střídavé'), t('Nothing at all: no current flows anywhere', 'Vůbec nic: nikde neteče žádný proud')], t('Only a changing field induces a voltage, so DC gives nothing out. And the primary on DC is just its copper, a few ohms: it draws a lot and heats up.', 'Napětí indukuje jen měnící se pole, takže stejnosměrné nedá ven nic. A primár je na stejnosměrném jen jeho měď, pár ohmů: táhne hodně a hřeje se.')),
  },
  {
    id: 'tf-current',
    make(rng) {
      const ip = pick(rng, [0.1, 0.2, 0.5]);
      const n = pick(rng, [2, 4, 10]);
      const is = ip * n;
      return {
        kind: 'number',
        prompt: t(`An ideal ${n}:1 step-down transformer draws ${ip * 1000} mA on its primary. How much current can its secondary give?`, `Ideální snižovací transformátor ${n}:1 odebírá na primáru ${ip * 1000} mA. Jaký proud může dát jeho sekundár?`),
        unit: 'mA',
        answer: is * 1000,
        tolerance: 0.02,
        explain: t(`Power in = power out: a ${n}th of the voltage comes with ${n} times the current, ${ip * 1000} mA × ${n} = ${nice(is * 1000)} mA.`, `Výkon dovnitř = výkon ven: ${n}krát menší napětí přijde s ${n}krát větším proudem, ${ip * 1000} mA × ${n} = ${nice(is * 1000)} mA.`),
      };
    },
  },
  {
    id: 'tf-chain',
    make: (rng) =>
      choice(rng, t('Two 2:1 transformers in a row, the first one’s secondary feeding the second one’s primary. What is the overall ratio?', 'Dva transformátory 2:1 za sebou, sekundár prvního napájí primár druhého. Jaký je celkový převod?'), '4:1', ['2:1', '1:1', '1:4'], t('Ratios multiply: half, then half again, is a quarter.', 'Převody se násobí: polovina a pak zase polovina je čtvrtina.')),
  },
  {
    id: 'tf-dots',
    make: (rng) =>
      choice(rng, t('What do the dots on a transformer’s windings mark?', 'Co označují tečky na vinutích transformátoru?'), t('The ends that rise and fall together (in phase)', 'Konce, které stoupají a klesají spolu (ve fázi)'), [t('The ends to connect to +', 'Konce, které se připojují na +'), t('Where the core is earthed', 'Kde je uzemněné jádro'), t('The thicker of the two windings', 'Silnější z obou vinutí')], t('The dotted ends move in step. Swap the ends of one winding and its wave is upside down compared to the other.', 'Konce s tečkou se pohybují v kroku. Prohoď konce jednoho vinutí a jeho vlna je oproti druhému vzhůru nohama.')),
  },
  {
    id: 'tf-isolation',
    make: (rng) =>
      choice(rng, t('An ohmmeter between a transformer’s primary and its secondary shows…', 'Ohmmetr mezi primárem a sekundárem transformátoru ukáže…'), t('OL: there is no copper between them', 'OL: mezi nimi není žádná měď'), [t('A few ohms: the windings are joined inside', 'Pár ohmů: vinutí jsou uvnitř spojená'), t('Zero: the core shorts them', 'Nulu: jádro je zkratuje'), t('The turns ratio', 'Převod')], t('The windings are isolated from each other; only the magnetic field links them. That gap is what makes a mains adaptor safe to touch on its low side.', 'Vinutí jsou od sebe oddělená; spojuje je jen magnetické pole. Díky té mezeře je bezpečné sáhnout na stranu nízkého napětí síťového adaptéru.')),
  },
  {
    id: 'tf-why-ac',
    make: (rng) =>
      choice(rng, t('Why does the power grid carry electricity as AC rather than DC?', 'Proč rozvodná síť přenáší elektřinu jako střídavou, a ne stejnosměrnou?'), t('Transformers can step AC up for the long lines and down again for homes', 'Transformátory umí střídavé zvýšit pro dlouhá vedení a zase snížit pro domácnosti'), [t('AC cannot give you a shock', 'Střídavé nemůže dát ránu'), t('DC cannot flow through long wires', 'Stejnosměrné dlouhými dráty neteče'), t('AC needs no wires on the way back', 'Střídavé nepotřebuje zpáteční vodič')], t('High voltage means low current and little loss in the lines; transformers make that easy, but only for AC.', 'Vysoké napětí znamená malý proud a malé ztráty ve vedení; transformátory to umí snadno, ale jen se střídavým.')),
  },
];

const FI: QuestionGen[] = [
  {
    id: 'fi-lowpass',
    make: (rng) =>
      choice(rng, t('A resistor in series, then a capacitor from the output down to −. What does it do?', 'Rezistor do série, pak kondenzátor z výstupu dolů na −. Co to dělá?'), t('Passes low frequencies, cuts high ones (a low-pass)', 'Propouští nízké kmitočty, vysoké ořezává (dolní propust)'), [t('Passes high frequencies, cuts low ones (a high-pass)', 'Propouští vysoké kmitočty, nízké ořezává (horní propust)'), t('Passes only one frequency', 'Propouští jen jeden kmitočet'), t('Halves every frequency equally', 'Každý kmitočet stejně zmenší na polovinu')], t('At high frequencies the capacitor’s reactance falls and it shorts the output to −; at low ones it hardly conducts, so the output follows the input.', 'Při vysokých kmitočtech reaktance kondenzátoru klesne a ten zkratuje výstup na −; při nízkých skoro nevede, takže výstup sleduje vstup.')),
  },
  {
    id: 'fi-highpass',
    make: (rng) =>
      choice(rng, t('Which arrangement of one R and one C makes a high-pass filter?', 'Které zapojení jednoho R a jednoho C dělá horní propust?'), t('C in series, R from the output to −', 'C do série, R z výstupu na −'), [t('R in series, C from the output to −', 'R do série, C z výstupu na −'), t('R and C side by side from the input to −', 'R a C vedle sebe ze vstupu na −'), t('R and C in series straight from the input to −', 'R a C v sérii rovnou ze vstupu na −')], t('In series, the capacitor blocks slow sines and lets fast ones through to the resistor, where the output is taken.', 'Kondenzátor v sérii zadrží pomalé sinusy a rychlé pustí k rezistoru, ze kterého se bere výstup.')),
  },
  {
    id: 'fi-fc',
    make(rng) {
      const r = pick(rng, [1000, 2200, 4700, 10000]);
      const nf = pick(rng, [10, 22, 47, 100]);
      const hz = 1 / (2 * Math.PI * r * nf * 1e-9);
      return {
        kind: 'number',
        prompt: t(`An RC low-pass: ${ohms(r)} and ${nf} nF. What is its cut-off frequency?`, `Dolní propust RC: ${ohms(r)} a ${nf} nF. Jaký má mezní kmitočet?`),
        unit: 'Hz',
        answer: hz,
        tolerance: 0.05,
        explain: t(`fc = 1 / (2π R C) = 1 / (2π × ${r} Ω × ${nf} × 10⁻⁹ F) ≈ ${nice(hz)} Hz.`, `fc = 1 / (2π R C) = 1 / (2π × ${r} Ω × ${nf} × 10⁻⁹ F) ≈ ${nice(hz)} Hz.`),
      };
    },
  },
  {
    id: 'fi-xc',
    make(rng) {
      const nf = pick(rng, [100, 220, 470]);
      const hz = pick(rng, [100, 1000, 10000]);
      const x = 1 / (2 * Math.PI * hz * nf * 1e-9);
      return {
        kind: 'number',
        prompt: t(`What is the reactance of a ${nf} nF capacitor at ${hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`}?`, `Jakou reaktanci má kondenzátor ${nf} nF při ${hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`}?`),
        unit: 'Ω',
        answer: x,
        tolerance: 0.05,
        explain: t(`Xc = 1 / (2π f C) = 1 / (2π × ${hz} Hz × ${nf} × 10⁻⁹ F) ≈ ${nice(x)} Ω.`, `Xc = 1 / (2π f C) = 1 / (2π × ${hz} Hz × ${nf} × 10⁻⁹ F) ≈ ${nice(x)} Ω.`),
      };
    },
  },
  {
    id: 'fi-3db',
    make: (rng) =>
      choice(rng, t('At its cut-off frequency, how much of the input voltage gets through a simple RC filter?', 'Kolik vstupního napětí projde jednoduchým filtrem RC na jeho mezním kmitočtu?'), t('About 71 % (−3 dB)', 'Asi 71 % (−3 dB)'), [t('50 % (−6 dB)', '50 % (−6 dB)'), t('10 % (−20 dB)', '10 % (−20 dB)'), t('100 %: the cut-off is where it starts falling', '100 %: na mezním kmitočtu teprve začne klesat')], t('There the reactance equals the resistance, and the output is 1/√2 ≈ 0.71 of the input: −3 dB, half the power.', 'Tam se reaktance rovná odporu a výstup je 1/√2 ≈ 0.71 vstupu: −3 dB, polovina výkonu.')),
  },
  {
    id: 'fi-db',
    make(rng) {
      const [ratio, db] = pick(rng, [[0.1, -20], [0.01, -40], [1, 0], [0.5, -6]] as [number, number][]);
      return choice(rng, t(`An output ${ratio === 1 ? 'equal to' : `${ratio * 100} % of`} the input: how many decibels is that?`, `Výstup ${ratio === 1 ? 'rovný' : `${ratio * 100} %`} vstupu: kolik je to decibelů?`), `${db === 0 ? '0' : `−${-db}`} dB`, [0, -3, -6, -20, -40].filter((d) => d !== db).slice(0, 3).map((d) => `${d === 0 ? '0' : `−${-d}`} dB`), t(`dB = 20 · log₁₀(${ratio}) = ${db === 0 ? '0' : `−${-db}`} dB.`, `dB = 20 · log₁₀(${ratio}) = ${db === 0 ? '0' : `−${-db}`} dB.`));
    },
  },
  {
    id: 'fi-slope',
    make: (rng) =>
      choice(rng, t('Well above its cut-off, how fast does a simple RC low-pass fall?', 'Jak rychle klesá jednoduchá dolní propust RC vysoko nad mezním kmitočtem?'), t('20 dB per decade: a tenth of the voltage for every ten times the frequency', '20 dB na dekádu: desetina napětí na každý desetkrát vyšší kmitočet'), [t('3 dB per decade', '3 dB na dekádu'), t('It drops to zero just above the cut-off', 'Těsně nad mezním kmitočtem spadne na nulu'), t('40 dB per octave', '40 dB na oktávu')], t('The capacitor’s reactance falls in proportion to the frequency, so the output does too: ten times the frequency, a tenth of the voltage, −20 dB.', 'Reaktance kondenzátoru klesá úměrně kmitočtu, a výstup s ní: desetkrát vyšší kmitočet, desetina napětí, −20 dB.')),
  },
  {
    id: 'fi-rl',
    make(rng) {
      const r = pick(rng, [470, 1000, 2200]);
      const mh = pick(rng, [10, 47, 100]);
      const hz = r / (2 * Math.PI * mh * 1e-3);
      return {
        kind: 'number',
        prompt: t(`An RL low-pass: a ${mh} mH coil in series, ${ohms(r)} to −. What is its cut-off frequency (ignore the coil’s copper)?`, `Dolní propust RL: cívka ${mh} mH do série, ${ohms(r)} na −. Jaký má mezní kmitočet (měď cívky zanedbej)?`),
        unit: 'Hz',
        answer: hz,
        tolerance: 0.05,
        explain: t(`fc = R / (2π L) = ${r} Ω / (2π × ${mh / 1000} H) ≈ ${nice(hz)} Hz.`, `fc = R / (2π L) = ${r} Ω / (2π × ${mh / 1000} H) ≈ ${nice(hz)} Hz.`),
      };
    },
  },
  {
    id: 'fi-res',
    make(rng) {
      const mh = pick(rng, [10, 100]);
      const nf = pick(rng, [10, 100, 1000]);
      const hz = 1 / (2 * Math.PI * Math.sqrt(mh * 1e-3 * nf * 1e-9));
      return {
        kind: 'number',
        prompt: t(`A ${mh} mH coil and a ${nf} nF capacitor in series. At what frequency do they resonate?`, `Cívka ${mh} mH a kondenzátor ${nf} nF v sérii. Na jakém kmitočtu rezonují?`),
        unit: 'Hz',
        answer: hz,
        tolerance: 0.05,
        explain: t(`f₀ = 1 / (2π √(L C)) = 1 / (2π √(${mh / 1000} H × ${nf} × 10⁻⁹ F)) ≈ ${nice(hz)} Hz. There the two reactances are equal and cancel.`, `f₀ = 1 / (2π √(L C)) = 1 / (2π √(${mh / 1000} H × ${nf} × 10⁻⁹ F)) ≈ ${nice(hz)} Hz. Tam jsou obě reaktance stejné a vyruší se.`),
      };
    },
  },
];

/** TRM-T: terminals and wires. Terminal blocks, cross-sections, B/C/D curves and inrush, DC colours, the multimeter and finding faults. */
const TRM: QuestionGen[] = [
  {
    id: 'trm-dc-colour',
    make(rng) {
      const [q, ans, wrong, why] = pick(rng, [
        [
          t('A three-wire sensor cable has a brown, a blue and a black core. Where does the blue one go?', 'Kabel třívodičového snímače má hnědou, modrou a černou žílu. Kam patří modrá?'),
          t('To 0 V (−)', 'Na 0 V (−)'),
          [t('To +24 V', 'Na +24 V'), t('To the neutral N', 'Na střední vodič N'), t('To the PLC input', 'Na vstup PLC')],
          t('Sensor cables: brown +, blue −, black the signal. Here blue is the minus of the 24 V, not the neutral.', 'Kabely snímačů: hnědá +, modrá −, černá signál. Modrá je tu minus 24 V, ne střední vodič.'),
        ],
        [
          t('You open an unknown cabinet and see a red wire. What does it carry?', 'Otevřeš neznámý rozvaděč a vidíš červený vodič. Co nese?'),
          t('Perhaps 230 V, perhaps +24 V: check the schematic and measure', 'Možná 230 V, možná +24 V: podívej se do schématu a změř to'),
          [t('Always +24 V: safe to touch', 'Vždycky +24 V: dá se na něj sáhnout'), t('Always the neutral', 'Vždycky střední vodič'), t('Nothing: red is a spare wire', 'Nic: červená je rezervní vodič')],
          t('Red marks AC control circuits (230 V) and in many cabinets also the plus of 24 V DC. A colour is a hint, never a proof.', 'Červená značí ovládací obvody AC (230 V) a v mnoha rozvaděčích i plus 24 V DC. Barva je nápověda, nikdy důkaz.'),
        ],
        [
          t('In a cabinet all the 24 V wires, plus and minus, are dark blue. What does that tell you?', 'V rozvaděči jsou všechny vodiče 24 V, plus i minus, tmavě modré. Co ti to říká?'),
          t('They belong to a DC control circuit; the pole is on the markers and in the schematic', 'Patří do ovládacího obvodu DC; pól najdeš na bužírkách a ve schématu'),
          [t('Whoever wired it made a mistake', 'Kdo to zapojoval, udělal chybu'), t('They are all neutrals', 'Všechny jsou střední vodiče'), t('Plus and minus may be swapped freely', 'Plus a minus se dají libovolně prohodit')],
          t('IEC 60204-1 recommends blue for DC control circuits: the colour names the circuit, not the pole.', 'IEC 60204-1 doporučuje pro ovládací obvody DC modrou: barva říká, který je to obvod, ne který pól.'),
        ],
      ] as [string, string, string[], string][]);
      return choice(rng, q, ans, wrong, why);
    },
  },
  {
    id: 'trm-block',
    make(rng) {
      const [what, ans] = pick(rng, [
        [t('the neutral N', 'střední vodič N'), t('blue', 'modrá')],
        [t('the protective earth PE', 'ochranný vodič PE'), t('green-yellow', 'zelenožlutá')],
        [t('a phase, L1', 'fázi L1'), t('grey', 'šedá')],
        [t('a 24 V signal from a sensor', 'signál 24 V ze snímače'), t('grey', 'šedá')],
      ] as [string, string][]);
      const all = [t('grey', 'šedá'), t('blue', 'modrá'), t('green-yellow', 'zelenožlutá'), t('red', 'červená')];
      return choice(rng, t(`Which colour of terminal block takes ${what}?`, `Jaká barva řadové svorky patří pro ${what}?`), ans, all.filter((x) => x !== ans).slice(0, 3), t('Grey blocks carry phases and signals, blue ones the neutral, green-yellow ones PE: the green-yellow block also clamps onto the rail and earths it.', 'Šedé svorky nesou fáze a signály, modré střední vodič, zelenožluté PE: zelenožlutá svorka se navíc sevře na lištu a uzemní ji.'));
    },
  },
  {
    id: 'trm-why-strip',
    make: (rng) =>
      choice(rng, t('Why does a cable from outside land on a terminal strip, not straight on a breaker or contactor?', 'Proč kabel zvenku končí na svorkovnici, a ne rovnou na jističi nebo stykači?'), t('The strip is the border: test, disconnect and swap cables there without touching the inside', 'Svorkovnice je hranice: tam se měří, odpojuje a mění kabely, aniž by se sáhlo dovnitř'), [t('A terminal block protects the cable against overload', 'Svorka chrání kabel proti přetížení'), t('Breakers cannot take copper wire', 'Jističe neberou měděný vodič'), t('Terminal blocks lower the voltage', 'Svorky snižují napětí')], t('Every cable from outside ends on the strip (X1, X2…). A motor can be disconnected or measured there, and the cabinet’s own wiring stays untouched.', 'Každý kabel zvenku končí na svorkovnici (X1, X2…). Motor se tam dá odpojit nebo změřit a vnitřní zapojení rozvaděče zůstane nedotčené.')),
  },
  {
    id: 'trm-clamp',
    make: (rng) =>
      choice(rng, t('How many wires may go into one push-in clamp of a terminal block?', 'Kolik vodičů smí do jedné push-in svorky?'), t('One', 'Jeden'), [t('As many as fit', 'Kolik se jich vejde'), t('Two, always without ferrules', 'Dva, vždy bez dutinek'), t('Three, if they are thin', 'Tři, pokud jsou tenké')], t('One wire, one clamp. When a potential needs more clamps, take a block with four of them (2004-14xx), or join neighbouring blocks with a comb bridge.', 'Jeden vodič, jeden vývod. Když potenciál potřebuje víc vývodů, vezmi svorku se čtyřmi (2004-14xx), nebo spoj sousední svorky hřebenovým můstkem.')),
  },
  {
    id: 'trm-feed',
    make(rng) {
      const [fuse, ans] = pick(rng, [[10, '1 mm²'], [16, '2.5 mm²'], [25, '4 mm²'], [32, '6 mm²']] as [number, string][]);
      const all = ['1 mm²', '1.5 mm²', '2.5 mm²', '4 mm²', '6 mm²'];
      return choice(rng, t(`A ${fuse} A fuse guards the cabinet’s feed. How thick must a wire from the feed terminal to the first breaker be, at least?`, `Přívod rozvaděče jistí pojistka ${fuse} A. Jak silný musí být aspoň vodič od svorky přívodu k prvnímu jističi?`), ans, all.filter((x) => x !== ans).slice(0, 3), t(`Before any breaker only the ${fuse} A fuse guards the wire, so it must carry ${fuse} A: 1 mm² carries 10.4 A, 2.5 mm² 18.3 A, 4 mm² 25 A, 6 mm² 32 A (in a duct, IEC 60204-1).`, `Před jističem vodič hlídá jen pojistka ${fuse} A, takže musí unést ${fuse} A: 1 mm² snese 10.4 A, 2.5 mm² 18.3 A, 4 mm² 25 A, 6 mm² 32 A (ve žlabu, IEC 60204-1).`));
    },
  },
  {
    id: 'trm-n',
    make(rng) {
      const [rating, ans] = pick(rng, [[10, '1 mm²'], [16, '2.5 mm²'], [6, '0.75 mm²']] as [number, string][]);
      const all = ['0.5 mm²', '0.75 mm²', '1 mm²', '2.5 mm²', '4 mm²'];
      return choice(rng, t(`A pump runs through a C${rating} breaker. How thick is its N wire, at least?`, `Čerpadlo jede přes jistič C${rating}. Jak silný je aspoň jeho vodič N?`), ans, all.filter((x) => x !== ans).slice(0, 3), t('All the current that goes out on L comes back on N: the neutral to a load is as thick as its phase.', 'Všechen proud, který odejde po L, se vrací po N: střední vodič ke spotřebiči je stejně silný jako jeho fáze.'));
    },
  },
  {
    id: 'trm-thicker',
    make: (rng) =>
      choice(rng, t('Why not simply use 6 mm² for every wire in a cabinet?', 'Proč prostě nepoužít na všechno v rozvaděči 6 mm²?'), t('It costs copper, bends badly, fills the ducts and does not fit small clamps', 'Stojí víc mědi, špatně se ohýbá, zaplní žlaby a nevejde se do malých svorek'), [t('A thicker wire is more dangerous', 'Silnější vodič je nebezpečnější'), t('Breakers would no longer trip', 'Jističe by přestaly vypínat'), t('It carries less current', 'Unese menší proud')], t('The protection in front sets the least size. More than that buys nothing: a contactor’s coil terminal takes at most 4 mm², a push-button 6 mm², and a duct full of stiff wire is no fun to work in.', 'Ochrana před vodičem určí nejmenší průřez. Víc nic nepřinese: svorka cívky stykače bere nejvýš 4 mm², tlačítko 6 mm² a žlab plný tuhých vodičů je utrpení.')),
  },
  {
    id: 'trm-curve',
    make(rng) {
      const [what, ans] = pick(rng, [
        [t('a pump motor', 'motor čerpadla'), 'C'],
        [t('the lights in a hall', 'osvětlení haly'), 'B'],
        [t('a big transformer with a hard inrush', 'velký transformátor s velkým záběrovým proudem'), 'D'],
        [t('sockets at the end of a long cable', 'zásuvky na konci dlouhého kabelu'), 'B'],
        [t('a fan motor', 'motor ventilátoru'), 'C'],
      ] as [string, string][]);
      return choice(rng, t(`Which trip curve suits a breaker for ${what}?`, `Jaká vypínací charakteristika se hodí pro jistič pro ${what}?`), ans, ['B', 'C', 'D', 'K'].filter((x) => x !== ans).slice(0, 3), t('B trips instantly from 3–5 × its rating (lights, sockets, long cables), C from 5–10 × (motors), D from 10–20 × (transformers, welders). The higher the start-up current, the later the letter.', 'B vypíná okamžitě od 3–5× jmenovitého proudu (světla, zásuvky, dlouhé kabely), C od 5–10× (motory), D od 10–20× (transformátory, svářečky). Čím větší záběrový proud, tím pozdější písmeno.'));
    },
  },
  {
    id: 'trm-instant',
    make(rng) {
      const [curve, k] = pick(rng, [['B', 3], ['C', 5], ['D', 10]] as [string, number][]);
      const rating = pick(rng, [6, 10, 16]);
      return {
        kind: 'number',
        prompt: t(`From what current, at the least, may a ${curve}${rating} breaker trip instantly?`, `Od jakého proudu nejméně smí jistič ${curve}${rating} vypnout okamžitě?`),
        unit: 'A',
        answer: k * rating,
        explain: t(`The ${curve} curve’s instant trip starts at ${k} × its rating: ${k} × ${rating} A = ${k * rating} A.`, `Okamžité vypnutí charakteristiky ${curve} začíná na ${k}× jmenovitého proudu: ${k} × ${rating} A = ${k * rating} A.`),
      };
    },
  },
  {
    id: 'trm-inrush',
    make(rng) {
      const amps = pick(rng, [2, 3, 4, 5]);
      const peak = 7 * amps;
      const rating = pick(rng, [6, 10]);
      const trips = peak >= 3 * rating;
      return choice(
        rng,
        t(`A pump draws ${amps} A running and about 7 × that while it starts. It sits behind a B${rating}. What happens at every start?`, `Čerpadlo bere za chodu ${amps} A a při rozběhu asi sedminásobek. Je za jističem B${rating}. Co se stane při každém rozběhu?`),
        trips ? t('The breaker may trip', 'Jistič může vypadnout') : t('Nothing: the start is below the instant trip', 'Nic: rozběh je pod okamžitým vypnutím'),
        [trips ? t('Nothing: the start is below the instant trip', 'Nic: rozběh je pod okamžitým vypnutím') : t('The breaker may trip', 'Jistič může vypadnout'), t('The wire melts', 'Vodič se roztaví'), t('The pump runs backwards', 'Čerpadlo poběží pozpátku')],
        trips
          ? t(`7 × ${amps} A = ${peak} A at the start. A B${rating} may trip instantly from 3 × ${rating} A = ${3 * rating} A, so it may trip: use a C curve.`, `7 × ${amps} A = ${peak} A při rozběhu. B${rating} smí vypnout okamžitě od 3 × ${rating} A = ${3 * rating} A, takže může vypadnout: patří sem charakteristika C.`)
          : t(`7 × ${amps} A = ${peak} A at the start. A B${rating} may trip instantly only from 3 × ${rating} A = ${3 * rating} A, so it holds.`, `7 × ${amps} A = ${peak} A při rozběhu. B${rating} smí vypnout okamžitě až od 3 × ${rating} A = ${3 * rating} A, takže vydrží.`),
      );
    },
  },
  {
    id: 'trm-range',
    make(rng) {
      const [what, ans] = pick(rng, [
        [t('whether 230 V reaches a breaker', 'jestli k jističi přijde 230 V'), 'V ~'],
        [t('the output of a 24 V power supply', 'výstup zdroje 24 V'), 'V ⎓'],
        [t('whether a heater’s element is whole, with the power off', 'jestli je topná spirála celá, s vypnutým přívodem'), 'Ω'],
      ] as [string, string][]);
      return choice(rng, t(`You want to measure ${what}. Which range?`, `Chceš změřit ${what}. Jaký rozsah?`), ans, ['V ~', 'V ⎓', 'Ω'].filter((x) => x !== ans), t('V ~ for the feed, V ⎓ for the 24 V side, Ω and the beep only on a dead circuit. On V ⎓ a live 230 V phase reads 0.', 'V ~ na přívod, V ⎓ na stranu 24 V, Ω a pípání jen na obvod bez napětí. Na V ⎓ ukáže živá fáze 230 V nulu.'));
    },
  },
  {
    id: 'trm-dead-heater',
    make(rng) {
      const [q, ans, why] = pick(rng, [
        [t('230 V between its L and N terminals', '230 V mezi jeho svorkami L a N'), t('The heater, or its cable', 'Topení, nebo jeho kabel'), t('The full voltage arrives and nothing happens: the cabinet has done its job, the fault is on the load’s side.', 'Přijde plné napětí a nic se neděje: rozvaděč svoje udělal, porucha je na straně spotřebiče.')],
        [t('0 V between L and N, but 230 V from L to PE and from N to PE', '0 V mezi L a N, ale 230 V z L na PE i z N na PE'), t('The neutral is broken', 'Je přerušený střední vodič'), t('Through the heater the phase reaches the N terminal too, and it cannot get back: the N wire is open. That blue terminal is live.', 'Přes topení se fáze dostane i na svorku N a nemá se jak vrátit: vodič N je přerušený. Ta modrá svorka je pod napětím.')],
        [t('0 V between L and N, and 0 V from L to PE', '0 V mezi L a N a 0 V z L na PE'), t('The phase does not get there', 'Fáze se k němu nedostane'), t('No voltage at L at all: go back towards the feed and halve what is left.', 'Na L není vůbec žádné napětí: vrať se k přívodu a zbytek rozpůl.')],
      ] as [string, string, string][]);
      const all = [t('The heater, or its cable', 'Topení, nebo jeho kabel'), t('The neutral is broken', 'Je přerušený střední vodič'), t('The phase does not get there', 'Fáze se k němu nedostane')];
      return choice(rng, t(`A 230 V heater is cold. You measure ${q}. What is wrong?`, `Topení na 230 V je studené. Naměříš ${q}. Co je špatně?`), ans, all.filter((x) => x !== ans), why);
    },
  },
  {
    id: 'trm-heater-ohms',
    make(rng) {
      const [amps, ohms] = pick(rng, [[10, 23], [5, 46], [2, 115]] as [number, number][]);
      return {
        kind: 'number',
        prompt: t(`A healthy 230 V heater draws ${amps} A. What should the meter show across it with the power off?`, `Zdravé topení na 230 V bere ${amps} A. Kolik má měřák ukázat na jeho svorkách s vypnutým přívodem?`),
        unit: 'Ω',
        answer: ohms,
        explain: t(`R = U / I = 230 V / ${amps} A = ${ohms} Ω. OL would mean that the element is broken, almost 0 Ω a short.`, `R = U / I = 230 V / ${amps} A = ${ohms} Ω. OL by znamenalo přerušenou spirálu, skoro 0 Ω zkrat.`),
      };
    },
  },
  {
    id: 'trm-ol',
    make: (rng) =>
      choice(rng, t('Power off, one end of the wire taken out of its clamp. Across the wire the meter shows OL. What does it say?', 'Přívod je vypnutý, jeden konec vodiče vytažený ze svorky. Na vodiči měřák ukáže OL. Co tím říká?'), t('No path: the wire is broken inside', 'Není tudy cesta: vodič je uvnitř přerušený'), [t('No resistance: the wire is perfect', 'Žádný odpor: vodič je v nejlepším pořádku'), t('The wire is live', 'Vodič je pod napětím'), t('The wire is too long to measure', 'Vodič je na změření moc dlouhý')], t('OL means over the limit: more than the meter can show, so no connection at all. A healthy wire shows nearly 0 Ω and beeps.', 'OL znamená „mimo rozsah“: víc, než přístroj umí ukázat, takže žádné spojení. Zdravý vodič ukáže skoro 0 Ω a pípne.')),
  },
  {
    id: 'trm-dead-proof',
    make: (rng) =>
      choice(rng, t('You switched the feed off and the meter shows 0 V. What is still missing before you put your hands in?', 'Přívod je vypnutý a měřák ukazuje 0 V. Co ještě chybí, než tam sáhneš?'), t('Try the meter on something live again: a dead meter shows 0 too', 'Vyzkoušet měřák znovu na něčem živém: nulu ukáže i vybitý přístroj'), [t('Nothing: zero is zero', 'Nic: nula je nula'), t('Measure once more in ohms', 'Změřit to ještě jednou v ohmech'), t('Touch the terminal with the back of your hand', 'Dotknout se svorky hřbetem ruky')], t('Live, dead, live: test the meter on a known voltage, measure where you will work, every phase, then test the meter again. And lock the switch.', 'Živé, mrtvé, živé: vyzkoušej měřák na známém napětí, změř místo práce, každou fázi, a pak měřák vyzkoušej znovu. A zamkni vypínač.')),
  },
  {
    id: 'trm-halve',
    make(rng) {
      const [n, k] = pick(rng, [[8, 3], [16, 4], [4, 2]] as [number, number][]);
      return {
        kind: 'number',
        prompt: t(`A circuit is a chain of ${n} links and one of them is broken. You always measure in the middle of what is left. How many readings find it?`, `Obvod je řetěz ${n} článků a jeden z nich je přerušený. Měříš vždycky uprostřed toho, co zbývá. Kolik měření ho najde?`),
        unit: '×',
        answer: k,
        explain: t(`Every reading throws half away: ${n} links are halved ${k} times before one is left.`, `Každé měření vyřadí polovinu: ${n} článků rozpůlíš ${k}×, než zbude jediný.`),
      };
    },
  },
];

/** JCT-T: junctions. Comb bridges, 4-conductor blocks, counting clamps, the PE rail. */
const JCT: QuestionGen[] = [
  {
    id: 'jct-rail-pe',
    make(rng) {
      const metal = pick(rng, [true, false]);
      const none = t('None: the rails already carry it', 'Žádný: PE už vedou lišty');
      const one = t('One, to any PE block on the lower rail', 'Jeden, na kteroukoli svorku PE na dolní liště');
      return choice(
        rng,
        metal
          ? t('A steel cabinet: the feed’s PE block is on the top rail, three PE blocks for the motors on the lower rail. How many PE wires do those three need?', 'Ocelový rozvaděč: svorka PE přívodu je na horní liště, tři svorky PE pro motory na dolní. Kolik vodičů PE ty tři potřebují?')
          : t('A plastic enclosure: the feed’s PE block is on the top rail, three PE blocks for the motors on the lower rail. How many PE wires do those three need?', 'Plastová rozvodnice: svorka PE přívodu je na horní liště, tři svorky PE pro motory na dolní. Kolik vodičů PE ty tři potřebují?'),
        metal ? none : one,
        [metal ? one : none, t('Three, one to each block', 'Tři, ke každé svorce jeden'), t('Two, in a twin ferrule', 'Dva, ve dvojité dutince')],
        metal
          ? t('A green-yellow block clamps onto its rail and joins it. In a steel cabinet the rails sit on a mounting plate bonded to PE, so every rail already carries it.', 'Zelenožlutá svorka se sevře na lištu a spojí se s ní. V ocelovém rozvaděči sedí lišty na montážní desce pospojené s PE, takže ho už vede každá lišta.')
          : t('A green-yellow block clamps onto its rail and joins it, so one wire to any of the three earths the rail and all three. In plastic nothing joins the rails: the lower one needs that wire.', 'Zelenožlutá svorka se sevře na lištu a spojí se s ní, takže jeden vodič na kteroukoli ze tří uzemní lištu i všechny tři. V plastu lišty nic nespojuje: dolní ten vodič potřebuje.'),
      );
    },
  },
  {
    id: 'jct-jumper',
    make: (rng) =>
      choice(rng, t('Three fans need the same N on three neighbouring blue terminal blocks. What is the tidy way?', 'Tři ventilátory potřebují stejný N na třech sousedních modrých svorkách. Jak na to čistě?'), t('One N wire in, and a 3-pole comb bridge across the three blocks', 'Jeden vodič N dovnitř a přes tři svorky 3pólový hřebenový můstek'), [t('Wire loops from block to block, two wires per clamp', 'Smyčky z drátu ze svorky na svorku, dva vodiče na svorku'), t('One thick wire through all three clamps', 'Jeden silný vodič přes všechny tři svorky'), t('A green-yellow block between them', 'Mezi ně zelenožlutou svorku')], t('A comb bridge (WAGO 2004-402 … 410) pushes into the jumper slots of neighbouring blocks: each clamp stays free for its own wire, and nothing works loose.', 'Hřebenový můstek (WAGO 2004-402 … 410) se zasune do otvorů sousedních svorek: každá svorka zůstane volná pro svůj vodič a nic se neuvolní.')),
  },
  {
    id: 'jct-potentials',
    make: (rng) =>
      choice(rng, t('A 4-conductor block (WAGO 2004-1401) has four clamps. What does it do?', 'Čtyřvodičová svorka (WAGO 2004-1401) má čtyři vývody. Co dělá?'), t('Joins all four wires: one potential', 'Spojí všechny čtyři vodiče: jeden potenciál'), [t('Carries four separate circuits', 'Vede čtyři oddělené obvody'), t('Joins them in two separate pairs', 'Spojí je do dvou oddělených dvojic'), t('Protects each wire against overload', 'Chrání každý vodič proti přetížení')], t('One copper bar inside joins all four clamps: one wire in, three out. It is a junction, with no protection of its own.', 'Všechny čtyři vývody uvnitř spojuje jeden měděný pásek: jeden vodič dovnitř, tři ven. Je to rozbočka a sama nic nechrání.')),
  },
  {
    id: 'jct-colour',
    make(rng) {
      const [what, ans] = pick(rng, [
        [t('N to three pumps', 'N ke třem čerpadlům'), t('blue, 2004-1404', 'modrá, 2004-1404')],
        [t('L behind a breaker to three pumps', 'L za jističem ke třem čerpadlům'), t('grey, 2004-1401', 'šedá, 2004-1401')],
        [t('+24 V to three sensors', '+24 V ke třem snímačům'), t('grey, 2004-1401', 'šedá, 2004-1401')],
        [t('PE to three motors', 'PE ke třem motorům'), t('green-yellow, 2004-1407', 'zelenožlutá, 2004-1407')],
      ] as [string, string][]);
      const all = [t('blue, 2004-1404', 'modrá, 2004-1404'), t('grey, 2004-1401', 'šedá, 2004-1401'), t('green-yellow, 2004-1407', 'zelenožlutá, 2004-1407'), t('any of them, the colour is only for looks', 'kterákoli, barva je jen na okrasu')];
      return choice(rng, t(`Which 4-conductor block branches ${what}?`, `Která čtyřvodičová svorka rozbočí ${what}?`), ans, all.filter((x) => x !== ans), t('The colour says what is on it: blue only for N, green-yellow only for PE (it also touches the rail), grey for everything else.', 'Barva říká, co na ní je: modrá jen pro N, zelenožlutá jen pro PE (navíc se dotýká lišty), šedá pro všechno ostatní.'));
    },
  },
  {
    id: 'jct-blocks',
    make(rng) {
      const n = pick(rng, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      const blocks = Math.ceil((n + 1) / 4);
      return {
        kind: 'number',
        prompt: t(`One wire feeds ${n} branches, one wire per clamp. How many 4-conductor blocks, joined by a comb bridge, do you need at least?`, `Jeden vodič napájí ${n} ${csPlural(n, 'větev', 'větve', 'větví')}, do každého vývodu jeden vodič. Kolik čtyřvodičových svorek spojených hřebenovým můstkem potřebuješ nejméně?`),
        unit: '',
        answer: blocks,
        explain: t(`1 feed + ${n} branches = ${n + 1} clamps. With 4 clamps on each block: ${n + 1} / 4, rounded up, is ${blocks}.`, `1 přívod + ${n} ${csPlural(n, 'větev', 'větve', 'větví')} = ${n + 1} ${csPlural(n + 1, 'vývod', 'vývody', 'vývodů')}. Na svorce jsou 4: ${n + 1} / 4 zaokrouhleno nahoru je ${blocks}.`),
      };
    },
  },
  {
    id: 'jct-reserve',
    make(rng) {
      const k = pick(rng, [2, 3, 4]);
      const n = pick(rng, [4 * k - 2, 4 * k - 3, 4 * k - 4]);
      const free = 4 * k - n - 1;
      return {
        kind: 'number',
        prompt: t(`${k} 4-conductor blocks sit side by side under one comb bridge. One wire feeds them and ${n} go out, one per clamp. How many clamps are left in reserve?`, `Vedle sebe pod jedním hřebenovým můstkem ${k === 2 ? 'sedí dvě čtyřvodičové svorky' : k === 3 ? 'sedí tři čtyřvodičové svorky' : 'sedí čtyři čtyřvodičové svorky'}. Jeden vodič je napájí a ${n} ${csPlural(n, 'odchází', 'odcházejí', 'odchází')}, do každého vývodu jeden. Kolik vývodů zbývá v rezervě?`),
        unit: '',
        answer: free,
        explain: t(`${k} × 4 = ${4 * k} clamps, minus 1 for the feed and ${n} for the branches: ${free}. The bridge takes none, it has slots of its own.`, `${k} × 4 = ${4 * k} vývodů, minus 1 pro přívod a ${n} pro větve: ${free}. Můstek nezabere žádný, má vlastní otvory.`),
      };
    },
  },
  {
    id: 'jct-mixed',
    make: (rng) =>
      choice(rng, t('A strip goes L1 N1 PE1, L2 N2 PE2, L3 N3 PE3. Why can no comb bridge share L along it?', 'Svorkovnice jde L1 N1 PE1, L2 N2 PE2, L3 N3 PE3. Proč na ní L nerozvede plný hřebenový můstek?'), t('It joins neighbours, and here the neighbours are L, N and PE: a short', 'Spojuje sousedy a sousedé jsou tu L, N a PE: zkrat'), [t('Comb bridges are only for PE', 'Hřebenové můstky jsou jen pro PE'), t('A comb bridge carries too little current', 'Hřebenový můstek snese moc malý proud'), t('It can: the plastic keeps L apart from N', 'Rozvede: plast oddělí L od N')], t('A full comb bridge joins every block it sits in. Branch L on a 4-conductor block instead and run a wire to each L terminal.', 'Plný hřebenový můstek spojí každou svorku, ve které sedí. Rozboč L radši na čtyřvodičové svorce a veď vodič ke každé svorce L.')),
  },
  {
    id: 'jct-load',
    make(rng) {
      const amps = pick(rng, [2, 3, 4, 5]);
      const n = 3;
      return {
        kind: 'number',
        prompt: t(`A 4-conductor block feeds ${n} loads of ${amps} A each. How much current comes in through its first clamp?`, `Čtyřvodičová svorka napájí ${n} spotřebiče po ${amps} A. Jaký proud přichází jejím prvním vývodem?`),
        unit: 'A',
        answer: n * amps,
        explain: t(`Everything the branches draw comes in through one clamp: ${n} × ${amps} A = ${n * amps} A. The block takes 32 A; the wire in must suit the breaker in front.`, `Všechno, co větve odebírají, přichází jedním vývodem: ${n} × ${amps} A = ${n * amps} A. Svorka snese 32 A; přívodní vodič se řídí jističem před ní.`),
      };
    },
  },
];

/** RLY-T: relay logic in the cabinet. Colours and why, ferrules, cross-sections, contacts, holding, interlocks. */
const RLY: QuestionGen[] = [
  {
    id: 'rly-colour',
    make(rng) {
      const [what, ans, why] = pick(rng, [
        [t('a 230 V AC control circuit (a coil fed through a push-button)', 'ovládací obvod 230 V AC (cívka napájená přes tlačítko)'), t('red', 'červená'), t('IEC 60204-1: red marks AC control circuits. Red says “this is still mains voltage” even though it is only a control wire.', 'IEC 60204-1: červená značí ovládací obvody AC. Červená říká „pořád je to síťové napětí“, i když jde jen o ovládací vodič.')],
        [t('a 24 V DC control circuit, plus and minus alike', 'ovládací obvod 24 V DC, plus i minus stejně'), t('dark blue', 'tmavě modrá'), t('IEC 60204-1 recommends blue for DC control circuits, whichever the pole; workshops take dark blue, because light blue is N. Many panels use red for + and black for − instead.', 'IEC 60204-1 doporučuje pro ovládací obvody DC modrou, ať je to kterýkoli pól; dílny berou tmavě modrou, protože světle modrá je N. Mnoho rozvaděčů má místo toho + červeně a − černě.')],
        [t('the power circuit to a motor', 'silový obvod k motoru'), t('black', 'černá'), t('IEC 60204-1: power circuits, AC or DC, are black.', 'IEC 60204-1: silové obvody, AC i DC, jsou černé.')],
        [t('the protective earth', 'ochranný vodič'), t('green-yellow', 'zelenožlutá'), t('Green-yellow is reserved for PE, everywhere and always: nothing else may ever wear it.', 'Zelenožlutá patří jen PE, všude a vždy: nic jiného ji nesmí nosit.')],
        [t('the neutral N', 'střední vodič N'), t('light blue', 'světle modrá'), t('Light blue is the neutral (IEC 60445).', 'Světle modrá je střední vodič (IEC 60445).')],
      ] as [string, string, string][]);
      const all = [t('red', 'červená'), t('dark blue', 'tmavě modrá'), t('black', 'černá'), t('green-yellow', 'zelenožlutá'), t('light blue', 'světle modrá')];
      return choice(rng, t(`Which wire colour does IEC 60204-1 give to ${what}?`, `Jakou barvu vodiče dává IEC 60204-1 pro ${what}?`), ans, all.filter((x) => x !== ans).slice(0, 3), why);
    },
  },
  {
    id: 'rly-ferrule',
    make(rng) {
      const [mm, ans] = pick(rng, [[0.5, t('white', 'bílá')], [0.75, t('grey', 'šedá')], [1, t('red', 'červená')], [1.5, t('black', 'černá')], [2.5, t('blue', 'modrá')]] as [number, string][]);
      const all = [t('white', 'bílá'), t('grey', 'šedá'), t('red', 'červená'), t('black', 'černá'), t('blue', 'modrá')];
      return choice(rng, t(`What colour is the ferrule for a ${mm} mm² wire (DIN 46228-4)?`, `Jakou barvu má dutinka pro vodič ${mm} mm² (DIN 46228-4)?`), ans, all.filter((x) => x !== ans).slice(0, 3), t('DIN 46228-4: 0.5 white, 0.75 grey, 1 red, 1.5 black, 2.5 blue. The colour tells the size at a glance, and the crimp tool must match it.', 'DIN 46228-4: 0.5 bílá, 0.75 šedá, 1 červená, 1.5 černá, 2.5 modrá. Barva prozradí průřez na první pohled a krimpovací kleště musí sedět.'));
    },
  },
  {
    id: 'rly-cs',
    make(rng) {
      const [rating, ans] = pick(rng, [[6, '0.75 mm²'], [10, '1 mm²'], [13, '1.5 mm²'], [16, '2.5 mm²'], [25, '4 mm²']] as [number, string][]);
      const all = ['0.5 mm²', '0.75 mm²', '1 mm²', '1.5 mm²', '2.5 mm²', '4 mm²'];
      return choice(rng, t(`A wire is protected by a ${rating} A circuit breaker. What is the thinnest cross-section it may have (in a duct, IEC 60204-1)?`, `Vodič jistí jistič ${rating} A. Jaký nejtenčí průřez smí mít (ve žlabu, IEC 60204-1)?`), ans, all.filter((x) => x !== ans).slice(0, 3), t(`The breaker lets ${rating} A through all day, so the wire must carry ${rating} A without overheating: 0.75 mm² carries 7.6 A, 1 mm² 10.4 A, 1.5 mm² 13.5 A, 2.5 mm² 18.3 A, 4 mm² 25 A.`, `Jistič pustí ${rating} A celý den, takže vodič musí ${rating} A unést bez přehřátí: 0.75 mm² snese 7.6 A, 1 mm² 10.4 A, 1.5 mm² 13.5 A, 2.5 mm² 18.3 A, 4 mm² 25 A.`));
    },
  },
  {
    id: 'rly-nonc',
    make(rng) {
      const nc = rng() < 0.5;
      return choice(rng, nc ? t('Which contact of a contactor opens when its coil is energised?', 'Který kontakt stykače se rozepne, když jeho cívka dostane proud?') : t('Which contact of a contactor closes when its coil is energised?', 'Který kontakt stykače sepne, když jeho cívka dostane proud?'), nc ? '21-22' : '13-14', nc ? ['13-14', 'A1-A2', '1-2'] : ['21-22', 'A1-A2', '11-12'], t('The second digit tells the function: 1-2 opens (NC), 3-4 closes (NO). So 21-22 is a normally closed contact, 13-14 a normally open one. A1-A2 is the coil itself.', 'Druhá číslice prozradí funkci: 1-2 rozpíná (NC), 3-4 spíná (NO). 21-22 je tedy rozpínací kontakt, 13-14 spínací. A1-A2 je samotná cívka.'));
    },
  },
  {
    id: 'rly-letter',
    make(rng) {
      const [what, ans] = pick(rng, [[t('a contactor', 'stykač'), 'KM'], [t('a circuit breaker for a motor', 'motorový jistič'), 'Q'], [t('a pilot light', 'signálka'), 'H'], [t('a push-button', 'tlačítko'), 'S'], [t('a terminal strip', 'svorkovnice'), 'X']] as [string, string][]);
      return choice(rng, t(`Which letter marks ${what} in a cabinet schematic?`, `Jakým písmenem se ve schématu rozvaděče značí ${what}?`), ans, ['KM', 'Q', 'H', 'S', 'X'].filter((x) => x !== ans).slice(0, 3), t('The device letters: KM contactor, K relay, Q switching a power circuit, F protection, S manual switch or button, H light, X terminal strip, M motor.', 'Písmena přístrojů: KM stykač, K relé, Q spínání silového obvodu, F ochrana, S ruční spínač nebo tlačítko, H signálka, X svorkovnice, M motor.'));
    },
  },
  {
    id: 'rly-3ph',
    make(rng) {
      const kw = pick(rng, [6, 9, 12, 15]);
      const a = (kw * 1000) / (Math.sqrt(3) * 400);
      return {
        kind: 'number',
        prompt: t(`A ${kw} kW heater runs on three phases, 400 V between phases. How much current does each phase carry?`, `Topení ${kw} kW běží na třech fázích, mezi fázemi 400 V. Jaký proud teče každou fází?`),
        unit: 'A',
        answer: Math.round(a * 10) / 10,
        tolerance: 0.05,
        explain: t(`I = P / (√3 × U) = ${kw * 1000} W / (1.732 × 400 V) ≈ ${nice(Math.round(a * 10) / 10)} A per phase.`, `I = P / (√3 × U) = ${kw * 1000} W / (1.732 × 400 V) ≈ ${nice(Math.round(a * 10) / 10)} A na fázi.`),
      };
    },
  },
  {
    id: 'rly-1ph',
    make(rng) {
      const w = pick(rng, [460, 920, 1150, 1840, 2300]);
      return {
        kind: 'number',
        prompt: t(`A ${w} W pump runs on 230 V. How much current does it draw?`, `Čerpadlo ${w} W běží na 230 V. Jaký proud odebírá?`),
        unit: 'A',
        answer: w / 230,
        tolerance: 0.03,
        explain: t(`I = P / U = ${w} W / 230 V = ${nice(w / 230)} A.`, `I = P / U = ${w} W / 230 V = ${nice(w / 230)} A.`),
      };
    },
  },
  {
    id: 'rly-hold',
    make: (rng) =>
      choice(rng, t('In a start–stop circuit, what keeps the contactor in after START is released?', 'Co v zapojení start–stop drží stykač sepnutý, když pustíš START?'), t('Its own NO contact 13-14, wired in parallel with START', 'Jeho vlastní spínací kontakt 13-14, zapojený paralelně ke START'), [t('Its NC contact 21-22, wired in series with STOP', 'Jeho rozpínací kontakt 21-22, zapojený do série se STOP'), t('A magnet that keeps the push-button pressed', 'Magnet, který drží tlačítko stisknuté'), t('The circuit breaker, which remembers the last state', 'Jistič, který si pamatuje poslední stav')], t('Self-holding: once the coil pulls in, 13-14 closes and feeds the coil around the released START. STOP (NC, in series) breaks the hold; so does a power cut, and the machine then stays off.', 'Samodržení: jakmile cívka přitáhne, 13-14 sepne a napájí cívku kolem puštěného STARTu. STOP (rozpínací, v sérii) přidržení přeruší; stejně tak výpadek proudu, a stroj pak zůstane stát.')),
  },
  {
    id: 'rly-lock',
    make: (rng) =>
      choice(rng, t('Two contactors must never be on together. How are they interlocked?', 'Dva stykače nesmí nikdy sepnout spolu. Jak se vzájemně zablokují?'), t('Each coil is fed through the other contactor’s NC contact', 'Každá cívka je napájená přes rozpínací kontakt druhého stykače'), [t('Each coil is fed through the other contactor’s NO contact', 'Každá cívka je napájená přes spínací kontakt druhého stykače'), t('Both coils share one push-button', 'Obě cívky sdílí jedno tlačítko'), t('Each gets its own, smaller breaker', 'Každý dostane vlastní, menší jistič')], t('The NC contact (21-22) of KM1 sits in KM2’s coil path and the other way round: whichever pulls in first opens the other’s path.', 'Rozpínací kontakt (21-22) KM1 je v cestě cívky KM2 a naopak: který sepne první, ten druhému cestu rozpojí.')),
  },
  {
    id: 'rly-gland',
    make: (rng) =>
      choice(rng, t('What does a cable gland do where a cable enters the cabinet?', 'K čemu je kabelová průchodka tam, kde kabel vstupuje do rozvaděče?'), t('Seals the hole and takes the pull off the terminals', 'Utěsní otvor a vezme tah ze svorek'), [t('Earths the cable’s copper', 'Uzemní měď kabelu'), t('Protects the cable against overload', 'Chrání kabel proti přetížení'), t('Joins the cores to the terminals', 'Připojí žíly ke svorkám')], t('The gland grips the jacket: dust and water stay out, and a tug on the cable never reaches the terminals. Each size (M16, M20, M25…) takes a range of cable diameters.', 'Průchodka sevře plášť: prach a voda zůstanou venku a zatažení za kabel se nikdy nedostane ke svorkám. Každá velikost (M16, M20, M25…) bere určitý rozsah průměrů kabelu.')),
  },
  {
    id: 'rly-24',
    make: (rng) =>
      choice(rng, t('A float switch sends 24 V DC. What turns it into a command that switches 230 V?', 'Plovák posílá 24 V DC. Co z toho udělá povel, který spíná 230 V?'), t('An interface relay with a 24 V DC coil', 'Vazební relé s cívkou 24 V DC'), [t('A relay with a 230 V AC coil', 'Relé s cívkou 230 V AC'), t('A thicker wire', 'Silnější vodič'), t('A circuit breaker', 'Jistič')], t('The 24 V coil pulls in on the signal; its contact, isolated from the coil, switches the 230 V side. A 230 V coil would not move on 24 V.', 'Cívka 24 V přitáhne na signál; její kontakt, oddělený od cívky, spíná stranu 230 V. Cívka 230 V by se na 24 V ani nehnula.')),
  },
];

/** PRT-T: circuit breakers. Overload and short, the D curve, selectivity, breaking capacity, RCDs, motor breakers. */
const PRT: QuestionGen[] = [
  {
    id: 'prt-overload',
    make(rng) {
      const heater = pick(rng, [6.5, 7, 8.7]);
      const pump = pick(rng, [2, 3, 4]);
      const rating = pick(rng, [10, 16]);
      const sum = heater + pump;
      const trips = sum > 1.13 * rating;
      const holds = t('It holds: that is within what it carries all day', 'Vydrží: to je v mezích toho, co nese celý den');
      const trip = t('It trips after a few minutes: overload', 'Po pár minutách vypadne: přetížení');
      return choice(
        rng,
        t(`A heater (${heater} A) and a pump (${pump} A) run together on one C${rating}. What does the breaker do?`, `Topení (${heater} A) a čerpadlo (${pump} A) běží zároveň na jednom C${rating}. Co udělá jistič?`),
        trips ? trip : holds,
        [trips ? holds : trip, t('It trips at once: short circuit', 'Vypadne okamžitě: zkrat'), t('Nothing, but the wire melts', 'Nic, ale vodič se roztaví')],
        t(`${heater} A + ${pump} A = ${nice(sum)} A. A breaker holds 1.13 × its rating for an hour and more: 1.13 × ${rating} A = ${nice(1.13 * rating)} A.`, `${heater} A + ${pump} A = ${nice(sum)} A. Jistič vydrží 1.13× jmenovitý proud hodinu i déle: 1.13 × ${rating} A = ${nice(1.13 * rating)} A.`)
          + ' ' + (trips ? t('The load is more than that, so its bimetal warms up and trips it.', 'Zátěž je větší, takže se dvojkov zahřeje a jistič vypne.') : t('The load is less than that, so it holds.', 'Zátěž je menší, takže vydrží.')),
      );
    },
  },
  {
    id: 'prt-two-trips',
    make(rng) {
      const [what, ans, wrong, why] = pick(rng, [
        [t('a short circuit, hundreds of amps', 'zkrat, stovky ampér'), t('The magnetic trip, within milliseconds', 'Elektromagnetická spoušť, během milisekund'), t('The thermal trip, after minutes', 'Tepelná spoušť, po minutách'), t('A short needs clearing at once: a coil yanks the latch open.', 'Zkrat se musí vypnout hned: cívka vytrhne západku.')],
        [t('an overload, 1.5 × its rating', 'přetížení, 1.5× jmenovitý proud'), t('The thermal trip, after minutes', 'Tepelná spoušť, po minutách'), t('The magnetic trip, within milliseconds', 'Elektromagnetická spoušť, během milisekund'), t('A little too much current for a long time heats the bimetal until it bends and trips.', 'O něco víc proudu po dlouhou dobu zahřeje dvojkov, až se ohne a jistič vypne.')],
      ] as [string, string, string, string][]);
      return choice(rng, t(`Which part of a breaker switches off ${what}?`, `Která část jističe vypne ${what}?`), ans, [wrong, t('The N terminal', 'Svorka N'), t('The test button', 'Zkušební tlačítko')], why);
    },
  },
  {
    id: 'prt-instant-d',
    make(rng) {
      const rating = pick(rng, [6, 10, 13, 16]);
      return {
        kind: 'number',
        prompt: t(`From what current, at the least, may a D${rating} breaker trip instantly?`, `Od jakého proudu nejméně smí jistič D${rating} vypnout okamžitě?`),
        unit: 'A',
        answer: 10 * rating,
        explain: t(`The D curve’s instant trip starts at 10 × its rating: 10 × ${rating} A = ${10 * rating} A. That lets a transformer’s inrush through.`, `Okamžité vypnutí charakteristiky D začíná na 10× jmenovitého proudu: 10 × ${rating} A = ${10 * rating} A. Tím projde zapínací proud transformátoru.`),
      };
    },
  },
  {
    id: 'prt-xfmr',
    make(rng) {
      const amps = pick(rng, [3.5, 4, 4.3, 5, 6]);
      const peak = 15 * amps;
      return choice(
        rng,
        t(`A transformer runs on ${amps} A and takes about 15 × that for an instant when switched on. Which 10 A breaker lets it on every time?`, `Transformátor běží na ${amps} A a při zapnutí si na okamžik vezme asi patnáctkrát víc. Který jistič 10 A ho pokaždé pustí?`),
        'D10',
        ['B10', 'C10', t('None: it needs a 63 A breaker', 'Žádný: potřebuje jistič 63 A')],
        t(`15 × ${amps} A = ${nice(peak)} A for an instant. B10 may trip from 30 A, C10 from 50 A, D10 only from 100 A. The wire stays guarded as by any 10 A breaker.`, `15 × ${amps} A = ${nice(peak)} A na okamžik. B10 smí vypnout od 30 A, C10 od 50 A, D10 až od 100 A. Vodič zůstane chráněný jako za každým jističem 10 A.`),
      );
    },
  },
  {
    id: 'prt-select',
    make(rng) {
      const [main, branch] = pick(rng, [['C16', 'C10'], ['C20', 'C10'], ['C25', 'C16']] as [string, string][]);
      return choice(
        rng,
        t(`Pumps M1 and M2 each have a ${branch} of their own, behind a main ${main}. A short in M2’s cable. What should trip?`, `Čerpadla M1 a M2 mají každé vlastní ${branch}, před nimi je hlavní ${main}. Zkrat v kabelu M2. Co má vypadnout?`),
        t(`Only M2’s ${branch}: M1 runs on`, `Jen ${branch} čerpadla M2: M1 běží dál`),
        [t(`The main ${main}: everything stops`, `Hlavní ${main}: všechno stojí`), t('Both branch breakers', 'Oba jističe vývodů'), t('The feed fuse', 'Pojistka přívodu')],
        t('Selectivity: the breaker nearest the fault trips, everything upstream holds. That is why the main is bigger than the branches.', 'Selektivita: vypadne jistič nejblíž poruše, všechno před ním vydrží. Proto je hlavní jistič větší než jističe vývodů.'),
      );
    },
  },
  {
    id: 'prt-select-same',
    make: (rng) =>
      choice(rng, t('A C10 sits in front of another C10, and a short happens behind the second. What may happen?', 'Před jističem C10 je další C10 a za tím druhým vznikne zkrat. Co se může stát?'), t('Both trip: alike in a row, they are not selective', 'Vypadnou oba: dva stejné za sebou nejsou selektivní'), [t('Only the first one trips', 'Vypadne jen ten první'), t('Neither trips', 'Nevypadne ani jeden'), t('The second one burns', 'Ten druhý shoří')], t('Two breakers of the same rating and curve see the same current and trip together. Upstream must be bigger, and for real selectivity on a hard short, checked in the maker’s tables.', 'Dva jističe stejného proudu a charakteristiky vidí stejný proud a vypadnou spolu. Ten před ním musí být větší a pro skutečnou selektivitu při tvrdém zkratu ověřený v tabulkách výrobce.')),
  },
  {
    id: 'prt-icn',
    make(rng) {
      const ik = pick(rng, [3, 4.5, 5, 7, 8, 9]);
      const big = ik > 6;
      const six = t('An LTE, 6 kA (6000), is enough', 'Stačí LTE, 6 kA (6000)');
      const ten = t('It needs an LTN, 10 kA (10000)', 'Potřebuje LTN, 10 kA (10000)');
      return choice(
        rng,
        t(`A short at the cabinet’s feed can drive up to ${ik} kA. Which C16 breaker will do?`, `Zkrat na přívodu rozvaděče může hnát až ${ik} kA. Jaký jistič C16 tam stačí?`),
        big ? ten : six,
        [big ? six : ten, t('Any C16: the rating is what counts', 'Jakýkoli C16: rozhoduje jmenovitý proud'), t('A D16 instead', 'Místo něj D16')],
        big
          ? t(`A breaker must be able to break the prospective short-circuit current. ${ik} kA is more than an LTE’s 6 kA.`, `Jistič musí umět vypnout předpokládaný zkratový proud. ${ik} kA je víc než 6 kA jističe LTE.`)
          : t(`A breaker must be able to break the prospective short-circuit current. ${ik} kA is within an LTE’s 6 kA.`, `Jistič musí umět vypnout předpokládaný zkratový proud. ${ik} kA je v mezích 6 kA jističe LTE.`),
      );
    },
  },
  {
    id: 'prt-icn-box',
    make: (rng) =>
      choice(rng, t('A breaker has “6000” printed in a little box. What is it?', 'Na jističi je v malém rámečku „6000“. Co to je?'), t('Its breaking capacity: it can break a 6000 A short', 'Jeho vypínací schopnost: vypne zkrat 6000 A'), [t('Its order number', 'Jeho objednací číslo'), t('How many times it may trip', 'Kolikrát smí vypadnout'), t('The power it may feed, in watts', 'Výkon, který smí napájet, ve wattech')], t('EN 60898 has the rated short-circuit capacity Icn printed in a box: 6000 A for OEZ LTE, 10000 A for LTN. Asked to break more, its arc may not go out.', 'EN 60898 předepisuje vytisknout jmenovitou zkratovou schopnost Icn v rámečku: 6000 A u OEZ LTE, 10000 A u LTN. Kdyby měl vypnout víc, oblouk v něm nemusí zhasnout.')),
  },
  {
    id: 'prt-rcd-what',
    make: (rng) =>
      choice(rng, t('What does a residual-current device (RCD) measure?', 'Co měří proudový chránič?'), t('The difference between the current out on L and back on N', 'Rozdíl mezi proudem, který odchází po L, a který se vrací po N'), [t('The current on L, like a breaker', 'Proud ve vodiči L, jako jistič'), t('The voltage between L and PE', 'Napětí mezi L a PE'), t('The temperature of the wire', 'Teplotu vodiče')], t('L and N pass through one ring core. If less comes back than went out, the rest found another way to earth, perhaps through a person, and it trips.', 'L a N procházejí jedním prstencovým jádrem. Když se vrátí méně, než odešlo, zbytek si našel jinou cestu do země, třeba přes člověka, a chránič vypne.')),
  },
  {
    id: 'prt-rcd-ma',
    make: (rng) =>
      choice(rng, t('Which RCD trip current protects people against a shock?', 'Jaký vybavovací proud chrániče chrání lidi před úrazem?'), '30 mA', ['300 mA', '10 A', '1 A'], t('30 mA through the body is about where the heart can go into fibrillation; a 30 mA RCD trips within about 30 ms. 300 mA ones guard against fire, not people.', 'Kolem 30 mA přes tělo začíná hrozit fibrilace srdce; chránič 30 mA vypne asi do 30 ms. Chrániče 300 mA chrání před požárem, ne lidi.')),
  },
  {
    id: 'prt-rcd-n',
    make: (rng) =>
      choice(rng, t('A pump’s L goes through an RCD, but its N is taken from the main N bar, not from the RCD. What happens?', 'L čerpadla vede přes proudový chránič, ale jeho N je vzaté z hlavní přípojnice N, ne z chrániče. Co se stane?'), t('The RCD trips as soon as the pump runs', 'Chránič vypadne, jakmile se čerpadlo rozběhne'), [t('Nothing: N carries no danger', 'Nic: N nic nebezpečného nevede'), t('The pump runs on half voltage', 'Čerpadlo poběží na poloviční napětí'), t('The breaker trips on overload', 'Jistič vypadne na přetížení')], t('All the pump’s current goes out through the RCD on L and comes back past it: to the RCD that is current lost to earth. Behind an RCD, take N from its N output.', 'Celý proud čerpadla odchází přes chránič po L a vrací se mimo něj: pro chránič je to proud, který utekl do země. Za chráničem ber N z jeho výstupu N.')),
  },
  {
    id: 'prt-rcd-breaker',
    make: (rng) =>
      choice(rng, t('Does an RCD on its own protect a circuit’s wire against overload?', 'Chrání proudový chránič sám o sobě vodič obvodu proti přetížení?'), t('No: it needs a breaker with it', 'Ne: potřebuje k sobě jistič'), [t('Yes: it trips at 30 mA', 'Ano: vypíná při 30 mA'), t('Yes, if it is a 25 A one', 'Ano, pokud je na 25 A'), t('Only on a short', 'Jen při zkratu')], t('An RCCB like the OEZ LFN has no overcurrent trip at all. A breaker in front of or behind it guards the wire; an RCBO has both in one case.', 'Chránič jako OEZ LFN nemá žádnou nadproudovou spoušť. Vodič chrání jistič před ním nebo za ním; chránič s nadproudovou ochranou má obojí v jednom.')),
  },
  {
    id: 'prt-mpcb-set',
    make(rng) {
      const amps = pick(rng, [4.2, 4.6, 4.8, 5.3, 5.9]);
      return {
        kind: 'number',
        prompt: t(`A motor’s nameplate says ${amps} A at 400 V. Its GV2ME10 motor breaker (4–6.3 A): what do you set its thermal trip to?`, `Na štítku motoru je ${amps} A při 400 V. Na kolik nastavíš tepelnou spoušť jeho motorového spouštěče GV2ME10 (4–6.3 A)?`),
        unit: 'A',
        answer: amps,
        tolerance: 0.01,
        explain: t(`To the nameplate current, ${amps} A. Higher, and a jammed motor would cook before it trips; lower, and it trips in normal running.`, `Na proud ze štítku, ${amps} A. Výš a zablokovaný motor se upeče dřív, než spouštěč vypne; níž a vypne i za běžného chodu.`),
      };
    },
  },
  {
    id: 'prt-jam',
    make(rng) {
      const amps = pick(rng, [4, 4.8, 5.5]);
      const jam = 1.2 * amps;
      return choice(
        rng,
        t(`A ${amps} A motor sits behind a 3-pole C16 only. Its shaft jams and it draws ${nice(jam)} A. What happens?`, `Motor ${amps} A je jen za 3pólovým C16. Zasekne se mu hřídel a bere ${nice(jam)} A. Co se stane?`),
        t('Nothing trips, and the winding slowly cooks', 'Nic nevypadne a vinutí se pomalu upeče'),
        [t('The C16 trips at once', 'C16 vypadne okamžitě'), t('The C16 trips after a few minutes', 'C16 vypadne po pár minutách'), t('The motor runs backwards', 'Motor se roztočí pozpátku')],
        t(`${nice(jam)} A is far below what a C16 holds (18 A). A motor breaker set to ${amps} A trips at 1.2 × its setting, ${nice(jam)} A: that is what it is for.`, `${nice(jam)} A je hluboko pod tím, co C16 vydrží (18 A). Motorový spouštěč nastavený na ${amps} A vypne při 1.2× nastavení, tedy ${nice(jam)} A: na to tam je.`),
      );
    },
  },
];

const PSU: QuestionGen[] = [
  {
    id: 'psu-cv',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [100, 220, 470, 1000]);
      const lim = pick(rng, [0.1, 0.2, 0.5]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: t(`A lab supply is set to ${v} V with a ${lim * 1000} mA limit. A ${r} Ω resistor is connected across it. What current does the amps display show?`, `Laboratorní zdroj je nastavený na ${v} V s limitem ${lim * 1000} mA. Na výstup je připojený rezistor ${r} Ω. Jaký proud ukáže displej ampérů?`),
        unit: 'mA',
        answer: Math.min(ma, lim * 1000),
        explain: ma <= lim * 1000
          ? t(`${v} V / ${r} Ω = ${nice(ma)} mA, under the ${lim * 1000} mA limit: the supply stays in CV and the resistor takes what Ohm’s law says.`, `${v} V / ${r} Ω = ${nice(ma)} mA, pod limitem ${lim * 1000} mA: zdroj zůstane v CV a rezistor si vezme, co říká Ohmův zákon.`)
          : t(`${v} V / ${r} Ω would be ${nice(ma)} mA, over the ${lim * 1000} mA limit: the supply goes CC and holds ${lim * 1000} mA.`, `${v} V / ${r} Ω by bylo ${nice(ma)} mA, nad limitem ${lim * 1000} mA: zdroj přejde do CC a drží ${lim * 1000} mA.`),
      };
    },
  },
  {
    id: 'psu-cc-volts',
    make(rng) {
      const r = pick(rng, [47, 100, 150, 220]);
      const ma = pick(rng, [10, 20, 30, 50]);
      const v = (r * ma) / 1000;
      return {
        kind: 'number',
        prompt: t(`A lab supply set to 12 V with a ${ma} mA limit drives a ${r} Ω resistor and shows CC. What does its volts display show?`, `Laboratorní zdroj nastavený na 12 V s limitem ${ma} mA napájí rezistor ${r} Ω a ukazuje CC. Co ukáže displej voltů?`),
        unit: 'V',
        answer: v,
        explain: t(`In CC the supply holds the current at the limit and gives only the voltage that current needs: V = I × R = ${ma} mA × ${r} Ω = ${nice(v)} V.`, `V CC drží zdroj proud na limitu a dává jen napětí, které ten proud potřebuje: U = I × R = ${ma} mA × ${r} Ω = ${nice(v)} V.`),
      };
    },
  },
  {
    id: 'psu-short',
    make(rng) {
      const lim = pick(rng, [50, 100, 200, 500]);
      return choice(
        rng,
        t(`A lab supply at 9 V with a ${lim} mA limit is shorted by a wire. What do its displays show?`, `Laboratorní zdroj na 9 V s limitem ${lim} mA se zkratuje drátem. Co ukážou jeho displeje?`),
        t(`About 0 V and ${lim} mA, CC lit`, `Asi 0 V a ${lim} mA, svítí CC`),
        [t(`9 V and ${lim} mA, CV lit`, `9 V a ${lim} mA, svítí CV`), t('9 V and several amps', '9 V a několik ampérů'), t('0 V and 0 mA: it switches itself off', '0 V a 0 mA: sám se vypne')],
        t('A short wants endless current. The supply gives its limit and no more, so it goes CC, and a wire with that current across it has almost no voltage.', 'Zkrat chce nekonečný proud. Zdroj dá svůj limit a nic víc, takže přejde do CC, a na drátu s tím proudem není skoro žádné napětí.'),
      );
    },
  },
  {
    id: 'psu-which-mode',
    make: (rng) =>
      choice(
        rng,
        t('A lab supply’s CC light comes on. What does that tell you?', 'Na laboratorním zdroji se rozsvítí kontrolka CC. Co ti to říká?'),
        t('The load wants more current than the limit, so the voltage is lower than set', 'Zátěž chce víc proudu, než je limit, takže napětí je nižší, než je nastavené'),
        [t('The output is off', 'Výstup je vypnutý'), t('The voltage is exactly what you set', 'Napětí je přesně takové, jaké jsi nastavil'), t('The supply is broken', 'Zdroj je rozbitý')],
        t('CV and CC are the two things a supply can do. In CC it holds the current at the limit and the voltage falls to whatever that current needs.', 'CV a CC jsou dvě věci, které zdroj umí. V CC drží proud na limitu a napětí spadne na to, co ten proud potřebuje.'),
      ),
  },
  {
    id: 'psu-off',
    make: (rng) =>
      choice(
        rng,
        t('With OUT off, the supply’s displays show 5.00 V and 0.020 A. What reaches the board?', 'Při vypnutém OUT ukazují displeje zdroje 5.00 V a 0.020 A. Co jde do desky?'),
        t('Nothing: those are the set voltage and the limit', 'Nic: to je nastavené napětí a limit'),
        [t('5 V and 20 mA', '5 V a 20 mA'), t('5 V, but no current', '5 V, ale žádný proud'), t('20 mA, but no voltage', '20 mA, ale žádné napětí')],
        t('With the output off, a supply shows what it is set to, so you can set it up before anything is connected. Press OUT and the displays show what really flows.', 'S vypnutým výstupem ukazuje zdroj, na co je nastavený, takže ho připravíš dřív, než je cokoli připojené. Stiskni OUT a displeje ukážou, co opravdu teče.'),
      ),
  },
  {
    id: 'psu-led-limit',
    make(rng) {
      const ma = pick(rng, [10, 15, 20]);
      return choice(
        rng,
        t(`A red LED goes straight onto a lab supply at 5 V, with no resistor. Which setting keeps it alive and glowing at about ${ma} mA?`, `Červená LED jde přímo na laboratorní zdroj s 5 V, bez rezistoru. Které nastavení ji udrží naživu a svítící s asi ${ma} mA?`),
        t(`Current limit ${ma} mA: the supply goes CC`, `Proudový limit ${ma} mA: zdroj přejde do CC`),
        [t('Current limit 1 A: plenty of room', 'Proudový limit 1 A: spousta rezervy'), t('Nothing: 5 V is safe for an LED', 'Nic: 5 V je pro LED bezpečných'), t('Set 5 V and switch OUT on twice', 'Nastavit 5 V a dvakrát zapnout OUT')],
        t('An LED takes whatever current it is given above its knee. With the limit at the current you want, the supply drops its voltage to about 2 V and holds that current.', 'LED si nad kolenem vezme jakýkoli proud, který dostane. S limitem na požadovaném proudu stáhne zdroj napětí asi na 2 V a ten proud drží.'),
      );
    },
  },
  {
    id: 'psu-lamp',
    make(rng) {
      const lim = pick(rng, [10, 20, 30]);
      return choice(
        rng,
        t(`A 6 V 50 mA bulb on a lab supply set to 6 V with a ${lim} mA limit stays dark. Why?`, `Žárovka 6 V 50 mA na laboratorním zdroji nastaveném na 6 V s limitem ${lim} mA zůstane tmavá. Proč?`),
        t(`It needs 50 mA; the supply gives ${lim} mA in CC, at much less than 6 V`, `Potřebuje 50 mA; zdroj dá v CC ${lim} mA při mnohem menším napětí než 6 V`),
        [t('6 V is too little for a 6 V bulb', '6 V je na žárovku 6 V málo'), t('The bulb is burnt out', 'Žárovka je spálená'), t('The supply needs a resistor in front of the bulb', 'Zdroj potřebuje před žárovkou rezistor')],
        t('Raise the limit past 50 mA and the supply gives the full 6 V in CV. A limit a little above what the load needs is the sweet spot.', 'Zvedni limit nad 50 mA a zdroj dá plných 6 V v CV. Limit kousek nad tím, co zátěž potřebuje, je ideál.'),
      );
    },
  },
  {
    id: 'psu-watts',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const ma = pick(rng, [50, 100, 200]);
      const w = (v * ma) / 1000;
      return {
        kind: 'number',
        prompt: t(`A lab supply in CV shows ${v}.00 V and ${(ma / 1000).toFixed(3)} A. How many watts does it give the circuit?`, `Laboratorní zdroj v CV ukazuje ${v}.00 V a ${(ma / 1000).toFixed(3)} A. Kolik wattů dává obvodu?`),
        unit: 'W',
        answer: w,
        explain: t(`P = V × I = ${v} V × ${ma} mA = ${nice(w)} W. The two displays together tell the power.`, `P = U × I = ${v} V × ${ma} mA = ${nice(w)} W. Oba displeje dohromady řeknou výkon.`),
      };
    },
  },
];

export const QUIZ_BANKS: Record<string, QuizBank> = {
  'lab-supply': { hexId: 'lab-supply', ask: 5, questions: PSU },
  microcontroller: { hexId: 'microcontroller', ask: 5, questions: MCU_QUESTIONS },
  protection: { hexId: 'protection', ask: 5, questions: PRT },
  terminals: { hexId: 'terminals', ask: 5, questions: TRM },
  junctions: { hexId: 'junctions', ask: 5, questions: JCT },
  'relay-logic': { hexId: 'relay-logic', ask: 5, questions: RLY },
  plc: { hexId: 'plc', ask: 5, questions: PLC_QUESTIONS },
  'ladder-1': { hexId: 'ladder-1', ask: 5, questions: LADDER_1_QUESTIONS },
  'ladder-2': { hexId: 'ladder-2', ask: 5, questions: LADDER_2_QUESTIONS },
  'structured-text': { hexId: 'structured-text', ask: 5, questions: ST_1_QUESTIONS },
  'structured-text-2': { hexId: 'structured-text-2', ask: 5, questions: ST_2_QUESTIONS },
  'structured-text-3': { hexId: 'structured-text-3', ask: 5, questions: ST_3_QUESTIONS },
  'function-blocks': { hexId: 'function-blocks', ask: 5, questions: FB_1_QUESTIONS },
  'function-blocks-2': { hexId: 'function-blocks-2', ask: 5, questions: FB_2_QUESTIONS },
  'function-blocks-3': { hexId: 'function-blocks-3', ask: 5, questions: FB_3_QUESTIONS },
  pneumatics: { hexId: 'pneumatics', ask: 5, questions: PNEUMATICS_QUESTIONS },
  'motor-control': { hexId: 'motor-control', ask: 5, questions: MOTOR_QUESTIONS },
  safety: { hexId: 'safety', ask: 5, questions: SAFETY_QUESTIONS },
  sensors: { hexId: 'sensors', ask: 5, questions: SENSOR_QUESTIONS },
  'modbus-tcp': { hexId: 'modbus-tcp', ask: 5, questions: MODBUS_QUESTIONS },
  'first-light': { hexId: 'first-light', ask: 4, questions: FL },
  measuring: { hexId: 'measuring', ask: 4, questions: ME },
  'series-parallel': { hexId: 'series-parallel', ask: 4, questions: SP },
  switches: { hexId: 'switches', ask: 4, questions: SW },
  diodes: { hexId: 'diodes', ask: 5, questions: DI },
  rectifiers: { hexId: 'rectifiers', ask: 4, questions: RE },
  rlc: { hexId: 'rlc', ask: 5, questions: RLC },
  transistors: { hexId: 'transistors', ask: 5, questions: TR },
  pnp: { hexId: 'pnp', ask: 5, questions: PNP },
  fet: { hexId: 'fet', ask: 5, questions: FET },
  filters: { hexId: 'filters', ask: 5, questions: FI },
  transformers: { hexId: 'transformers', ask: 5, questions: TF },
  'switch-logic': { hexId: 'switch-logic', ask: 4, questions: SL },
  logic: { hexId: 'logic', ask: 5, questions: LG },
  'first-lines': { hexId: 'first-lines', ask: 5, questions: FLN },
  zones: { hexId: 'zones', ask: 5, questions: ZON },
  'pcb-layout': { hexId: 'pcb-layout', ask: 5, questions: LAY },
  'adv-zones': { hexId: 'adv-zones', ask: 5, questions: AZ },
  oscilloscope: { hexId: 'oscilloscope', ask: 5, questions: OSC },
  divider: { hexId: 'divider', ask: 5, questions: VD },
  'va-curves': { hexId: 'va-curves', ask: 5, questions: VA },
  regulators: { hexId: 'regulators', ask: 5, questions: REG },
};
