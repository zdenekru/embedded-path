import { choice, nice, pick, type QuestionGen, type QuizBank } from './quiz';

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
        prompt: `A red LED (about 2 V) should get ${ma} mA from a ${v} V battery. Which resistor does it need?`,
        unit: 'Ω',
        answer: r,
        explain: `R = (${v} V − 2 V) / ${ma} mA = ${v - 2} V / ${ma / 1000} A ≈ ${nice(r)} Ω.`,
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
        prompt: `A ${v} V battery, a ${ohms(r)} resistor and a red LED (about 2 V) in one loop. How much current flows?`,
        unit: 'mA',
        answer: ma,
        explain: `The resistor gets what the LED leaves: ${v} V − 2 V = ${v - 2} V. I = ${v - 2} V / ${r} Ω ≈ ${nice(ma)} mA.`,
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
        prompt: `${ma} mA flows through a ${ohms(r)} resistor. What voltage is across it?`,
        unit: 'V',
        answer: v,
        explain: `Ohm’s law: V = I × R = ${ma / 1000} A × ${r} Ω = ${nice(v)} V.`,
      };
    },
  },
  {
    id: 'fl-anode',
    make: (rng) =>
      choice(rng, 'Which leg of an LED is the anode, the one that goes towards +?', 'The longer leg', ['The shorter leg', 'The leg on the flat side of the rim', 'Either one: LEDs work both ways round'], 'The anode is the longer leg; the cathode (−) is shorter, on the flat side of the rim.'),
  },
  {
    id: 'fl-no-resistor',
    make: (rng) =>
      choice(rng, 'A red LED goes straight onto a 9 V battery, with no resistor. What happens?', 'Far too much current flows and it burns out', ['It glows normally', 'Nothing: without a resistor no current can flow', 'It glows dimly, because 9 V is too much'], 'Above its forward voltage an LED conducts more and more steeply. Only a resistor keeps the current in check.'),
  },
  {
    id: 'fl-breadboard',
    make: (rng) =>
      choice(rng, 'Which holes of a breadboard are joined inside?', 'The five holes a–e of one column', ['All the holes of row a, along the whole board', 'Holes e and f of the same column, across the middle gap', 'None: you always need a wire'], 'Each column has two strips of five, a–e and f–j, split by the middle gap. Only the long rails run along the board.'),
  },
  {
    id: 'fl-backwards',
    make: (rng) =>
      choice(rng, 'An LED with its resistor on 9 V is put in backwards. What happens?', 'It stays dark: current cannot flow that way', ['It lights just the same', 'It burns out at once', 'It lights in another colour'], 'A diode conducts in one direction only. Turned round it blocks, and at a few volts nothing is harmed.'),
  },
];

// ------------------------------------------------------------------ Measuring

const ME: QuestionGen[] = [
  {
    id: 'me-series',
    make: (rng) =>
      choice(rng, 'To measure the current through a resistor, where does the meter (on mA) go?', 'In series: open the circuit and let the meter close the gap', ['Across the resistor, a probe on each leg', 'Straight across the battery', 'Anywhere; it does not matter'], 'On mA the meter is nearly a wire. The current must flow through it, so it replaces a piece of the loop.'),
  },
  {
    id: 'me-voltage',
    make: (rng) =>
      choice(rng, 'How do you measure the voltage across an LED?', 'Dial on V, probes on both LED legs, circuit running', ['Dial on V, take the LED out and probe its legs', 'Dial on mA, probes on both LED legs', 'Dial on Ω, probes on both LED legs'], 'A voltage is a difference between two points: probe both ends of the part while current flows.'),
  },
  {
    id: 'me-fuse',
    make: (rng) =>
      choice(rng, 'The dial is on mA and the probes go straight across the battery. What happens?', 'The meter is nearly a wire: a huge current blows its fuse', ['It reads the battery voltage', 'It reads 0, because nothing is in the circuit', 'It shows Err and nothing happens'], 'A 2 Ω shunt across 9 V would take amps. The fuse protects the meter: that is why mA goes only in series.'),
  },
  {
    id: 'me-ohm-powered',
    make: (rng) =>
      choice(rng, 'Why must a part be unpowered when you measure its resistance?', 'The meter pushes its own small current; a voltage already there spoils the reading', ['A powered resistor changes its value', 'The battery would blow the meter’s fuse', 'It does not matter: Ω works in a running circuit too'], 'An ohmmeter sends a test current and reads the voltage it makes. Any other voltage gets mixed in: the meter shows Err.'),
  },
  {
    id: 'me-calc-current',
    make(rng) {
      const r = pick(rng, [220, 330, 470, 1000]);
      const v = pick(rng, [2.4, 3.3, 4.8, 6.0, 7.2]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: `The meter reads ${v} V across a ${ohms(r)} resistor. How much current flows through it?`,
        unit: 'mA',
        answer: ma,
        explain: `I = V / R = ${v} V / ${r} Ω ≈ ${nice(ma)} mA. Measure a voltage, know the resistor, and you know the current without opening the circuit.`,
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
        prompt: `A ${v} V battery feeds a resistor and an LED in series. The meter reads ${led} V across the LED. What does it read across the resistor?`,
        unit: 'V',
        answer: v - led,
        explain: `The drops round the loop add up to the battery: ${v} V − ${led} V = ${nice(v - led)} V.`,
      };
    },
  },
  {
    id: 'me-v-resistance',
    make: (rng) =>
      choice(rng, 'On V, what is the meter’s own resistance like?', 'Very high (megohms), so it barely disturbs the circuit', ['Very low, almost a wire', 'Exactly 1 kΩ', 'The same as the part being measured'], 'A voltmeter sits across a part. With megohms inside it takes almost no current, so the circuit works as before.'),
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
        prompt: `${ohms(a)} and ${ohms(b)} in series. What is the total resistance?`,
        unit: 'Ω',
        answer: a + b,
        explain: `In series resistances add: ${a} Ω + ${b} Ω = ${a + b} Ω.`,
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
        prompt: `${ohms(a)} and ${ohms(b)} in parallel. What is the total resistance?`,
        unit: 'Ω',
        answer: r,
        explain: `R = R₁ × R₂ / (R₁ + R₂) = ${a} × ${b} / ${a + b} ≈ ${nice(r)} Ω: always less than the smaller one.`,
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
        prompt: `${n} resistors of ${ohms(r)} each, all in parallel. What is the total resistance?`,
        unit: 'Ω',
        answer: r / n,
        explain: `n equal resistors in parallel: R / n = ${r} Ω / ${n} ≈ ${nice(r / n)} Ω.`,
      };
    },
  },
  {
    id: 'sp-current-same',
    make: (rng) =>
      choice(rng, 'In a series circuit, the current…', 'Is the same through every part', ['Is biggest through the biggest resistor', 'Gets used up along the way', 'Splits between the parts'], 'In series there is only one path: every electron goes through every part, so the current is the same everywhere.'),
  },
  {
    id: 'sp-voltage-same',
    make: (rng) =>
      choice(rng, 'Parts in parallel all share the same…', 'Voltage across them', ['Current through them', 'Resistance', 'Power'], 'Parallel parts hang between the same two nodes, so they see the same voltage; the current splits between them.'),
  },
  {
    id: 'sp-two-leds',
    make(rng) {
      const v = pick(rng, [9, 12]);
      const r = pick(rng, [220, 330, 470]);
      const ma = ((v - 4) / r) * 1000;
      return {
        kind: 'number',
        prompt: `Two red LEDs (about 2 V each) and a ${ohms(r)} resistor in series on ${v} V. How much current flows?`,
        unit: 'mA',
        answer: ma,
        explain: `The LEDs take 2 × 2 V = 4 V; the resistor the rest, ${v - 4} V. I = ${v - 4} V / ${r} Ω ≈ ${nice(ma)} mA.`,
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
        prompt: `${ohms(a)} and ${ohms(b)} in parallel, straight on a ${v} V battery. How much current does the battery give?`,
        unit: 'mA',
        answer: ma,
        explain: `Each branch gets the full ${v} V: ${nice((v / a) * 1000)} mA + ${nice((v / b) * 1000)} mA ≈ ${nice(ma)} mA. The currents add (Kirchhoff).`,
      };
    },
  },
];

// ------------------------------------------------------------------ Switches

const SW: QuestionGen[] = [
  {
    id: 'sw-and',
    make: (rng) =>
      choice(rng, 'Two switches in series with an LED. When is it lit?', 'Only when both are closed (AND)', ['When either one is closed (OR)', 'When exactly one is closed', 'Never: two switches block each other'], 'In series the current must pass both: one open switch breaks the whole loop.'),
  },
  {
    id: 'sw-or',
    make: (rng) =>
      choice(rng, 'Two push buttons in parallel, in series with an LED. When is it lit?', 'When either one, or both, is pressed (OR)', ['Only when both are pressed (AND)', 'Only when exactly one is pressed', 'Always'], 'In parallel each button is its own path round the gap: either one closes the loop.'),
  },
  {
    id: 'sw-momentary',
    make: (rng) =>
      choice(rng, 'What makes a push button different from a slide switch?', 'It is closed only while you hold it (momentary)', ['It can carry more current', 'It has no contacts inside', 'It stays closed until pressed again'], 'A push button springs back when released: a doorbell, not a light switch.'),
  },
  {
    id: 'sw-combos',
    make(rng) {
      const n = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: `A circuit has ${n} on/off switches. How many different on/off combinations must you try to check every case?`,
        unit: 'combinations',
        answer: 2 ** n,
        tolerance: 0,
        explain: `Each switch doubles the count: 2^${n} = ${2 ** n}. This is how the game checks your switch circuits.`,
      };
    },
  },
  {
    id: 'sw-across-led',
    make: (rng) =>
      choice(rng, 'A switch is wired across an LED (in parallel with it); the resistor stays in series. Closing the switch…', 'Turns the LED off: the current takes the switch instead', ['Turns the LED on', 'Burns the LED out', 'Shorts the battery'], 'A closed switch is nearly a wire, so the LED gets almost no voltage. The resistor still limits the current, so nothing is shorted.'),
  },
  {
    id: 'sw-relay-coil',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      const r = pick(rng, [100, 200, 400]);
      const ma = (v / r) * 1000;
      return {
        kind: 'number',
        prompt: `A relay coil of ${r} Ω is switched onto ${v} V. How much current does the coil take?`,
        unit: 'mA',
        answer: ma,
        explain: `The coil is a resistance of wire: I = ${v} V / ${r} Ω ≈ ${nice(ma)} mA. More than a small button or chip pin likes to switch.`,
      };
    },
  },
  {
    id: 'sw-placement',
    make: (rng) =>
      choice(rng, 'Where does a simple on/off switch for an LED go?', 'In series with the LED, so it breaks the loop when off', ['In parallel with the battery', 'Across the resistor', 'Anywhere on the breadboard, as long as it is near'], 'Open, the switch is a gap in the only path: no current, no light.'),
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
        prompt: `An NPN transistor’s base is fed from ${v} V through ${ohms(rb)}; base to emitter takes about 0.7 V. How much base current flows?`,
        unit: 'µA',
        answer: ua,
        explain: `Ib = (${v} V − 0.7 V) / ${rb} Ω = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ua)} µA.`,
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
        prompt: `A transistor with gain β = ${beta} gets ${ib} µA into its base, and it is not saturated. What is its collector current?`,
        unit: 'mA',
        answer: ma,
        explain: `Ic = β × Ib = ${beta} × ${ib} µA = ${beta * ib} µA = ${nice(ma)} mA.`,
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
        prompt: `You measure ${ib} µA into the base and ${nice(ic)} mA into the collector. What is the transistor’s gain β?`,
        unit: '×',
        answer: beta,
        explain: `β = Ic / Ib = ${nice(ic)} mA / ${ib} µA = ${beta * ib} µA / ${ib} µA = ${beta}.`,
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
        prompt: `A saturated transistor switch: ${ic} mA into the collector, ${ib} mA into the base. How much current leaves the emitter?`,
        unit: 'mA',
        answer: ic + ib,
        tolerance: 0.01,
        explain: `Everything that goes in comes out: Ie = Ic + Ib = ${ic} mA + ${ib} mA = ${nice(ic + ib)} mA.`,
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
        prompt: `A load needs ${ic} mA through the collector, and β = ${beta}. What is the least base current that can let it through?`,
        unit: 'µA',
        answer: ua,
        explain: `Ib = Ic / β = ${ic} mA / ${beta} ≈ ${nice(ua)} µA. For a switch, give it several times more, to be sure it saturates.`,
      };
    },
  },
  {
    id: 'tr-pins',
    make: (rng) =>
      choice(rng, 'A 2N3904 in a TO-92 case, flat face towards you. Which are its pins, left to right?', 'E B C', ['C B E', 'B C E', 'E C B'], 'Emitter, base, collector, flat face towards you: check the datasheet, since other transistors differ.'),
  },
  {
    id: 'tr-base-resistor',
    make: (rng) =>
      choice(rng, 'Why does the base always need a resistor?', 'Base to emitter is a diode: without a resistor its current shoots up and burns the transistor', ['To make the transistor switch faster', 'The base resistor sets the collector voltage', 'It does not; the base can go straight to +'], 'Like an LED, the base-emitter junction conducts steeply above about 0.7 V. The resistor sets a safe base current.'),
  },
  {
    id: 'tr-saturated',
    make: (rng) =>
      choice(rng, 'A transistor switch is fully on (saturated) when…', 'C to E drops under about 0.3 V and the load gets all it can', ['The base current is exactly Ic / β', 'The collector current equals the base current', 'The base voltage reaches the battery voltage'], 'With plenty of base current the transistor cannot pass more than the load allows: C–E is nearly a wire.'),
  },
  {
    id: 'tr-not',
    make: (rng) =>
      choice(rng, 'The base is fed through 10 kΩ, and a button joins the base to −. Pressing the button…', 'Turns the transistor off: the base current goes through the button instead', ['Turns the transistor fully on', 'Shorts the battery', 'Burns the transistor'], 'The button gives the base current an easier way out. The 10 kΩ keeps + from shorting to −: a NOT gate.'),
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
        prompt: `A ${v} V battery, a 1N4001 diode (0.7 V), a red LED (2 V) and ${ohms(r)} in one loop. How much current flows?`,
        unit: 'mA',
        answer: ma,
        explain: `The resistor gets what the diode and LED leave: ${v} − 0.7 − 2 = ${nice(v - 2.7)} V. I = ${nice(v - 2.7)} V / ${ohms(r)} ≈ ${nice(ma)} mA.`,
      };
    },
  },
  {
    id: 'di-resistor-voltage',
    make(rng) {
      const v = pick(rng, [5, 6, 9, 12]);
      return {
        kind: 'number',
        prompt: `A ${v} V battery, a silicon diode the right way round and a resistor in series. What does the meter show across the resistor?`,
        unit: 'V',
        answer: v - 0.7,
        explain: `The conducting diode keeps about 0.7 V: the resistor gets ${v} − 0.7 = ${nice(v - 0.7)} V.`,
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
        prompt: `A 5.1 V zener on a ${v} V supply should carry ${ma} mA. Which series resistor does it need?`,
        unit: 'Ω',
        answer: r,
        explain: `The resistor takes ${v} − 5.1 = ${nice(v - 5.1)} V. R = ${nice(v - 5.1)} V / ${ma} mA ≈ ${nice(r)} Ω.`,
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
        prompt: `A BZX55C5V1 (5.1 V zener) carries ${ma} mA. How much power does it turn into heat?`,
        unit: 'mW',
        answer: mw,
        explain: `P = V × I = 5.1 V × ${ma} mA ≈ ${nice(mw)} mW. Its limit is 500 mW.`,
      };
    },
  },
  {
    id: 'di-band',
    make: (rng) =>
      choice(rng, 'Which way does a diode let current through?', 'From the anode into the cathode: towards the band', ['From the band towards the plain end', 'Both ways, but more one way', 'Only when the band faces +'], 'The band marks the cathode. Conventional current flows from anode to cathode, in the direction the triangle in the symbol points.'),
  },
  {
    id: 'di-reverse',
    make: (rng) =>
      choice(rng, 'A diode is in backwards, in series with a resistor, on 9 V. What does the meter show across the diode?', 'About 9 V: nothing flows, so the resistor drops nothing', ['About 0.7 V', '0 V', 'About 8.3 V'], 'A blocking diode is an open gap. With no current, the resistor drops 0 V, so the whole battery appears across the gap.'),
  },
  {
    id: 'di-flyback',
    make: (rng) =>
      choice(rng, 'How does a flyback diode go across a relay coil?', 'Across the coil, band towards the + side', ['Across the coil, band towards −', 'In series with the coil, band towards −', 'Across the switch contact'], 'Band to +: while powered it is reversed and idle. When the current is cut, the coil’s current circles through it. Band to −, it would short the supply.'),
  },
  {
    id: 'di-steering',
    make: (rng) =>
      choice(rng, 'Two buttons should both light one shared LED, but each also its own. Why diodes from each button, instead of a wire joining them?', 'A wire joins the buttons: either one would light both own LEDs. Diodes only let current into the shared LED', ['Diodes make the shared LED brighter', 'A wire would short the battery', 'Diodes debounce the buttons'], 'Diodes let current go only one way: from each button into the shared node, never back out to the other button.'),
  },
  {
    id: 'di-zener-load',
    make: (rng) =>
      choice(rng, 'A zener regulator: the load suddenly wants more current than the series resistor can pass. What happens?', 'The zener gets nothing, stops regulating, and the voltage sags', ['The zener burns out', 'The voltage rises above the zener voltage', 'The zener takes current from the load'], 'The resistor sets the total. The zener only takes what the load leaves; with nothing left, it is just a blocking diode.'),
  },
  {
    id: 'di-stack',
    make(rng) {
      const k = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: `${k} silicon diodes in series, all conducting a few mA. Roughly what voltage is across the whole string?`,
        unit: 'V',
        answer: k * 0.7,
        tolerance: 0.05,
        explain: `Each conducting diode takes about 0.7 V: ${k} × 0.7 = ${nice(k * 0.7)} V. It barely changes with the current.`,
      };
    },
  },
  {
    id: 'di-and',
    make: (rng) =>
      choice(rng, 'A diode AND gate: a resistor pulls the output up to +, each input connects through a diode (band towards the input). One input is at −. The output is…', 'Low, about 0.7 V: that input’s diode pulls it down', ['High: the other input is still at +', 'Exactly half the supply', 'Floating: nothing drives it'], 'Any input at − conducts through its diode and drags the output down. Only with all inputs at + do the diodes block and the pull-up wins.'),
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
        prompt: `AC with a ${peak} V peak goes through one silicon diode into a resistor. How high do the bumps on the resistor reach?`,
        unit: 'V',
        answer: peak - 0.7,
        explain: `One diode drop: ${peak} − 0.7 = ${nice(peak - 0.7)} V. And only on every other half-wave.`,
      };
    },
  },
  {
    id: 're-bridge-peak',
    make(rng) {
      const peak = pick(rng, [6, 9, 12, 15, 24]);
      return {
        kind: 'number',
        prompt: `AC with a ${peak} V peak feeds a bridge of four silicon diodes and a resistor. What is the peak voltage on the resistor?`,
        unit: 'V',
        answer: peak - 1.4,
        explain: `Two diodes conduct in each half: ${peak} − 2 × 0.7 = ${nice(peak - 1.4)} V, on every half-wave.`,
      };
    },
  },
  {
    id: 're-dc-meter',
    make: (rng) =>
      choice(rng, 'A DC voltmeter on a 9 V peak, 50 Hz sine (no diode) shows about…', '0 V: the + and − halves average out', ['9 V', '6.4 V', '18 V'], 'A DC meter averages; a symmetric sine averages to zero. To see AC, use a scope (or the meter’s AC range).'),
  },
  {
    id: 're-ripple',
    make(rng) {
      const ma = pick(rng, [10, 20, 30, 50]);
      const uf = pick(rng, [220, 470, 1000, 2200]);
      const v = ma / 1000 / (50 * uf * 1e-6);
      return {
        kind: 'number',
        prompt: `A half-wave rectifier on 50 Hz, a ${uf} µF capacitor, and the load draws ${ma} mA. About how big is the ripple?`,
        unit: 'V',
        answer: v,
        tolerance: 0.05,
        explain: `Ripple ≈ I ÷ (f × C) = ${ma} mA ÷ (50 Hz × ${uf} µF) ≈ ${nice(v)} V.`,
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
        prompt: `A bridge rectifier on 50 Hz (so 100 refills a second) feeds ${ma} mA. Which capacitance keeps the ripple to ${ripple} V?`,
        unit: 'µF',
        answer: uf,
        tolerance: 0.05,
        explain: `C ≈ I ÷ (f × ripple) = ${ma} mA ÷ (100 Hz × ${ripple} V) ≈ ${nice(uf)} µF. Then pick the next bigger standard value.`,
      };
    },
  },
  {
    id: 're-full-vs-half',
    make: (rng) =>
      choice(rng, 'Same load, same capacitor: you swap a half-wave rectifier for a bridge. The ripple…', 'Halves: the capacitor is refilled twice as often', ['Doubles', 'Stays the same', 'Disappears completely'], 'A bridge passes both halves: 100 refills a second instead of 50, so the capacitor has half as long to sag.'),
  },
  {
    id: 're-polarity',
    make: (rng) =>
      choice(rng, 'Where does the stripe of an electrolytic capacitor go in a rectifier?', 'To the − side (the stripe marks the negative leg)', ['To the + side', 'Either way, it does not matter', 'Towards the AC source'], 'Electrolytics are polarised: the stripe is −. Backwards they heat up and can pop.'),
  },
  {
    id: 're-load-ripple',
    make: (rng) =>
      choice(rng, 'A smoothed supply: the load suddenly draws three times the current. The ripple becomes…', 'About three times bigger', ['About three times smaller', 'The same', 'Zero'], 'Ripple ≈ I ÷ (f × C): it grows in proportion to the current the capacitor must deliver between refills.'),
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
        prompt: `A ${ohms(r)} resistor charges a ${uf} µF capacitor. What is the time constant τ?`,
        unit: 's',
        answer: tau,
        explain: `τ = R × C = ${r} Ω × ${uf / 1e6} F = ${nice(tau)} s.`,
      };
    },
  },
  {
    id: 'rlc-63',
    make(rng) {
      const v = pick(rng, [5, 9, 12]);
      return {
        kind: 'number',
        prompt: `An empty capacitor charges from ${v} V through a resistor. What voltage does it reach after one time constant?`,
        unit: 'V',
        answer: v * 0.632,
        tolerance: 0.03,
        explain: `After τ it has 63 % of the way: 0.63 × ${v} V ≈ ${nice(v * 0.632)} V.`,
      };
    },
  },
  {
    id: 'rlc-full',
    make: (rng) =>
      choice(rng, 'After about how many time constants is a charging capacitor as good as full (over 99 %)?', 'Five', ['One', 'Two', 'Never, it only gets to 63 %'], '1τ: 63 %, 2τ: 86 %, 3τ: 95 %, 5τ: over 99 %. Engineers call 5τ “done”.'),
  },
  {
    id: 'rlc-parallel',
    make(rng) {
      const a = pick(rng, [100, 220, 470]);
      const b = pick(rng, [470, 1000, 2200]);
      return {
        kind: 'number',
        prompt: `A ${a} µF and a ${b} µF capacitor side by side (in parallel). What capacitance do they make together?`,
        unit: 'µF',
        answer: a + b,
        explain: `In parallel, capacitances add: ${a} + ${b} = ${a + b} µF. (The opposite of resistors.)`,
      };
    },
  },
  {
    id: 'rlc-series',
    make(rng) {
      const c = pick(rng, [220, 470, 1000, 2200]);
      return {
        kind: 'number',
        prompt: `Two ${c} µF capacitors in series. What capacitance do they make?`,
        unit: 'µF',
        answer: c / 2,
        explain: `Two equal capacitors in series give half: ${c} ÷ 2 = ${nice(c / 2)} µF. In exchange, each sees only half the voltage.`,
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
        prompt: `How much energy does a ${uf} µF capacitor hold at ${v} V?`,
        unit: 'mJ',
        answer: mj,
        tolerance: 0.03,
        explain: `E = ½ × C × V² = ½ × ${uf / 1e6} F × ${v}² V² ≈ ${nice(mj)} mJ.`,
      };
    },
  },
  {
    id: 'rlc-rating',
    make: (rng) =>
      choice(rng, 'A 1000 µF electrolytic rated 6.3 V goes straight across a 9 V battery. What happens?', 'It is over its rating: the oxide breaks down and it can pop', ['It charges to 6.3 V and stops there', 'Nothing, the rating is only a recommendation', 'It charges to 9 V more slowly'], 'The rated voltage is a hard limit. Above it the insulating oxide fails; pick a rating well above what the capacitor will see.'),
  },
  {
    id: 'rlc-smd3',
    make(rng) {
      const [code, value] = pick(rng, [['471', 470], ['102', 1000], ['472', 4700], ['103', 10000], ['221', 220], ['333', 33000]] as [string, number][]);
      return {
        kind: 'number',
        prompt: `An SMD resistor is marked “${code}”. What is its resistance?`,
        unit: 'Ω',
        answer: value,
        explain: `Two digits, then that many zeros: ${code.slice(0, 2)} and ${code[2]} zero${code[2] === '1' ? '' : 's'} = ${value} Ω.`,
      };
    },
  },
  {
    id: 'rlc-smd-r',
    make: (rng) =>
      choice(rng, 'An SMD resistor is marked “4R7”. What is it?', '4.7 Ω', ['47 Ω', '4.7 kΩ', '470 Ω'], 'R stands for the decimal point: 4R7 = 4.7 Ω, 68R0 = 68 Ω.'),
  },
  {
    id: 'rlc-coil-dc',
    make: (rng) =>
      choice(rng, 'A 100 mH inductor with 25 Ω of copper sits in a steady DC circuit. What does it look like to the circuit?', 'A 25 Ω resistor', ['An open circuit', 'A short at first, then an open circuit', 'A 100 Ω resistor'], 'On steady DC a coil is just its copper. Its inductance only matters while the current changes.'),
  },
  {
    id: 'rlc-coil-kick',
    make: (rng) =>
      choice(rng, 'Current flows through a coil; you open the switch. Why can a big voltage appear?', 'The coil keeps its current flowing and raises the voltage until it finds a path', ['The battery’s voltage adds up inside the coil', 'The switch stores charge like a capacitor', 'It cannot: a coil only ever drops voltage'], 'A coil fights changes of current. Cut off, its field drives the current on, at whatever voltage that takes: an arc at the contact, or a flash through an LED.'),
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
      return choice(rng, `A ${gate} gate gets A = ${b01(a)} and B = ${b01(b)}. What is its output?`, b01(out), [b01(!out)], `${gate}: ${{ AND: '1 only when both are 1', OR: '1 when at least one is 1', NAND: '0 only when both are 1', NOR: '1 only when both are 0', XOR: '1 when they differ' }[gate]}. So ${b01(a)} ${gate} ${b01(b)} = ${b01(out)}.`);
    },
  },
  {
    id: 'lg-which',
    make(rng) {
      const gate = pick(rng, ['AND', 'OR', 'NAND', 'NOR']);
      const table = [false, true].flatMap((a) => [false, true].map((b) => `${b01(a)}${b01(b)}→${b01(GATES[gate](a, b))}`)).join(', ');
      return choice(rng, `Which gate has this truth table (A B → out): ${table}?`, gate, ['AND', 'OR', 'NAND', 'NOR', 'XOR'].filter((g) => g !== gate).slice(0, 3), `Read the rows: ${table}. That is ${gate}.`);
    },
  },
  {
    id: 'lg-rows',
    make(rng) {
      const n = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: `How many rows does the truth table of a gate with ${n} inputs have?`,
        unit: 'rows',
        answer: 2 ** n,
        tolerance: 0,
        explain: `Each input is 0 or 1, so the combinations double with every input: 2^${n} = ${2 ** n}.`,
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
        prompt: `An input switch feeds a gate transistor’s base from ${v} V through ${ohms(rb)}. How much current does the input carry (base–emitter takes 0.7 V)?`,
        unit: 'mA',
        answer: ma,
        explain: `I = (${v} V − 0.7 V) / ${ohms(rb)} = ${nice(v - 0.7)} V / ${rb} Ω ≈ ${nice(ma)} mA: only a trickle, while the transistor switches the LED’s full current.`,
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
        prompt: `A gate’s transistor switches a red LED (2 V) with ${r} Ω from ${v} V. Its gain is β = ${beta}. What is the least base current that lets the full LED current flow?`,
        unit: 'µA',
        answer: ua,
        explain: `The LED wants Ic = (${v} − 2) V / ${r} Ω ≈ ${nice(ic * 1000)} mA. Ib = Ic / β = ${nice(ic * 1000)} mA / ${beta} ≈ ${nice(ua)} µA. Real gates give several times more, to be sure it saturates.`,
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
        prompt: `A NOR gate: + ${v} V → ${ohms(r)} → output → red LED (2 V) → −, transistors from the output to −. Both inputs are 0. How much current does the LED get?`,
        unit: 'mA',
        answer: ma,
        explain: `With both inputs 0 both transistors are off and steal nothing: the LED gets (${v} V − 2 V) / ${r} Ω ≈ ${nice(ma)} mA.`,
      };
    },
  },
  {
    id: 'lg-stacked',
    make: (rng) =>
      choice(rng, 'Two transistors are stacked (one’s emitter into the other’s collector) between the output and −, with the LED fed from + through a resistor to the output. Which gate is it?', 'NAND', ['AND', 'NOR', 'OR'], 'The output is pulled down (LED dark) only when both transistors are on: NOT (A AND B) = NAND.'),
  },
  {
    id: 'lg-base-r',
    make: (rng) =>
      choice(rng, 'Why does every gate input feed its transistor’s base through 10 kΩ, and not straight from the switch?', 'The base–emitter junction is a diode: without a resistor the current shoots up and burns it', ['To make the gate slower, so it does not flicker', 'The resistor adds 10 kΩ of gain', 'So that the LED gets more current'], 'Base to emitter takes about 0.7 V, then the current rises steeply. The resistor sets a safe base current: (9 − 0.7) V / 10 kΩ ≈ 0.83 mA.'),
  },
  {
    id: 'lg-demorgan',
    make: (rng) =>
      choice(rng, 'Which is the same as NOT (A AND B)?', '(NOT A) OR (NOT B)', ['(NOT A) AND (NOT B)', 'A OR B', 'NOT (A OR B)'], 'De Morgan’s law: inverting an AND turns it into an OR of the inverted inputs. NAND is 0 only when both are 1, so it is 1 whenever at least one input is 0.'),
  },
  {
    id: 'lg-universal',
    make: (rng) =>
      choice(rng, 'You join both inputs of a NAND gate together. What does it become?', 'A NOT gate', ['An AND gate', 'An OR gate', 'A wire: out = in'], 'With A = B the table has only 00→1 and 11→0: the output is the input inverted. That is how NAND alone builds every other gate.'),
  },
];

// ------------------------------------------------------------------ Switch Logic

const SL: QuestionGen[] = [
  {
    id: 'sl-series',
    make: (rng) =>
      choice(rng, 'Two switches in series in the LED’s path. Which logic do they make?', 'AND', ['OR', 'NOT', 'NOR'], 'The current must pass both: the LED lights only when both are closed. 1 · 1 = 1, any 0 gives 0.'),
  },
  {
    id: 'sl-parallel',
    make: (rng) =>
      choice(rng, 'Two switches side by side (in parallel) in the LED’s path. Which logic do they make?', 'OR', ['AND', 'NAND', 'NOT'], 'Either switch gives the current a road: one closed is enough.'),
  },
  {
    id: 'sl-across',
    make(rng) {
      const series = rng() < 0.5;
      const gate = series ? 'NAND' : 'NOR';
      return choice(
        rng,
        `Two switches ${series ? 'in series' : 'side by side'} across the LED (from the point between resistor and LED to −). What is the LED?`,
        gate,
        [series ? 'AND' : 'OR', series ? 'NOR' : 'NAND', 'NOT'],
        `Closed, they carry the current past the LED, so the LED is the opposite of what the switches conduct: ${series ? 'series (AND) turned upside down is NAND' : 'parallel (OR) turned upside down is NOR'}.`,
      );
    },
  },
  {
    id: 'sl-eval',
    make(rng) {
      const [a, b, c] = [rng() < 0.5, rng() < 0.5, rng() < 0.5];
      const out = a && (b || c);
      return choice(rng, `A machine runs for A AND (B OR C). A = ${b01(a)}, B = ${b01(b)}, C = ${b01(c)}. Does it run?`, out ? 'Yes (1)' : 'No (0)', [out ? 'No (0)' : 'Yes (1)'], `B OR C = ${b01(b || c)}; A AND that = ${b01(a)} AND ${b01(b || c)} = ${b01(out)}.`);
    },
  },
  {
    id: 'sl-rows',
    make(rng) {
      const n = pick(rng, [2, 3, 4]);
      return { kind: 'number', prompt: `A control panel has ${n} switches. How many combinations must you try to test its logic completely?`, unit: 'rows', answer: 2 ** n, tolerance: 0, explain: `Each switch is on or off: 2 · 2 … = 2^${n} = ${2 ** n} rows.` };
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
        prompt: `A NOT gate from a switch: + ${v} V → ${ohms(r)} → LED → −, the switch from between resistor and LED to −. With the switch closed, how much current flows through it?`,
        unit: 'mA',
        answer: ma,
        explain: `Closed, the switch puts the resistor straight across the battery (the LED gets 0 V and is dark): I = ${v} V / ${ohms(r)} ≈ ${nice(ma)} mA. That is why the resistor must stay: without it the switch would short the battery.`,
      };
    },
  },
  {
    id: 'sl-notnot',
    make: (rng) => choice(rng, 'Two NOT gates one after the other. What comes out?', 'The input, unchanged', ['Always 0', 'Always 1', 'The input, inverted'], 'Inverting twice brings you back: NOT (NOT A) = A.'),
  },
];

// ------------------------------------------------------------------ First Lines (PCB)

const FLN: QuestionGen[] = [
  {
    id: 'fln-ratsnest',
    make: (rng) =>
      choice(rng, 'In the board editor, what are the thin white lines between pads?', 'The ratsnest: connections the schematic wants that are not copper yet', ['Tracks already routed on the bottom layer', 'The board outline', 'Where the drill goes'], 'Each line is a connection still missing. Route a track along it and it disappears; none left means every net is joined.'),
  },
  {
    id: 'fln-cross',
    make: (rng) =>
      choice(rng, 'Two tracks of different nets cross each other on F.Cu. What happens?', 'A short circuit: copper that touches is one wire', ['Nothing, tracks are insulated', 'The upper one wins', 'DRC adds a via'], 'Tracks on one layer are bare copper on the same surface: where they cross they join. To cross, one of them must go to the other layer.'),
  },
  {
    id: 'fln-smd-bottom',
    make: (rng) =>
      choice(rng, 'A track on the bottom layer (B.Cu) runs to an SMD resistor on the top. How does it get there?', 'Through a via, then the last bit on top', ['Straight onto the pad: pads are on both sides', 'Through the resistor’s leg hole', 'It cannot: SMD parts only take top tracks, ever'], 'An SMD pad is copper on the top surface only, with no hole. A via is the plated hole that carries the track up.'),
  },
  {
    id: 'fln-tht',
    make: (rng) =>
      choice(rng, 'Why can a through-hole (THT) pad be reached from either layer?', 'Its drilled hole is plated: the pad is copper on top, bottom and inside', ['THT pads are bigger', 'The leg bends over on the bottom', 'It cannot: only from the top'], 'The plated hole joins the pad on both sides, just like a via does.'),
  },
  {
    id: 'fln-0805',
    make: (rng) =>
      choice(rng, 'An 0805 resistor measures about…', '2.0 × 1.25 mm', ['8 × 5 mm', '0.8 × 0.5 mm', '20 × 12.5 mm'], '0805 is 0.08 × 0.05 inch: about 2.0 × 1.25 mm (metric name 2012).'),
  },
  {
    id: 'fln-why-smd',
    make: (rng) =>
      choice(rng, 'Why are nearly all boards made with surface-mount parts today?', 'Smaller, no drilling, both sides usable, and machines place them fast', ['They carry more current', 'They are easier to solder by hand', 'Through-hole parts are no longer made'], 'Hand soldering and strength favour through-hole; size, cost and automatic assembly favour SMD.'),
  },
  {
    id: 'fln-led-pad',
    make: (rng) =>
      choice(rng, 'On a KiCad LED footprint, pad 1 is the square one. What is it?', 'The cathode (K), the − side', ['The anode (A), the + side', 'Either: LEDs do not care', 'A mounting pad, not connected'], 'Pad 1 of a diode or LED is the cathode, marked square; the silkscreen flat or bracket is on that side too.'),
  },
  {
    id: 'fln-gap',
    make(rng) {
      const pitch = pick(rng, [0.6, 0.635, 0.8, 1.0, 1.27]);
      const w = pick(rng, [0.2, 0.25, 0.3, 0.4]);
      const gap = pitch - w;
      return {
        kind: 'number',
        prompt: `Two parallel tracks, each ${w} mm wide, run with their centre lines ${pitch} mm apart. How wide is the copper-free gap between them?`,
        unit: 'mm',
        answer: gap,
        tolerance: 0.01,
        explain: `Each track takes half its width from the space: ${pitch} − ${w}/2 − ${w}/2 = ${nice(gap)} mm. ${gap >= 0.2 ? 'That passes a 0.2 mm clearance rule.' : 'Under the 0.2 mm rule: DRC would complain.'}`,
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
        prompt: `A track is ${w} mm wide, ${len} mm long, in standard 35 µm copper (resistivity 1.72·10⁻⁸ Ω·m). What is its resistance?`,
        unit: 'mΩ',
        answer: mohm,
        tolerance: 0.03,
        explain: `R = ρ·L / (w·t) = 1.72·10⁻⁸ · ${len / 1000} m / (${w / 1000} m · 35·10⁻⁶ m) ≈ ${nice(mohm)} mΩ. Small, but a wider track carries big currents with less drop and less heat.`,
      };
    },
  },
  {
    id: 'fln-pitch',
    make(rng) {
      const n = pick(rng, [3, 4, 6, 8, 10]);
      const len = (n - 1) * 2.54;
      return { kind: 'number', prompt: `A pin header has ${n} pins at the standard 2.54 mm (0.1 inch) pitch. How far is the first pin’s centre from the last one’s?`, unit: 'mm', answer: len, tolerance: 0.005, explain: `${n} pins leave ${n - 1} gaps: ${n - 1} · 2.54 mm = ${nice(len)} mm. That is why the editor’s grid is 1.27 mm, half a pitch.` };
    },
  },
];

// ------------------------------------------------------------------ Zones (PCB)

const ZON: QuestionGen[] = [
  {
    id: 'zon-what',
    make: (rng) =>
      choice(rng, 'What does a copper zone (pour) do on a board?', 'Fills an outline with copper of one net, keeping clear of all other nets', ['Draws the board outline', 'Marks where no copper may go', 'Joins every net into one'], 'You give it an outline and a net (usually GND); the editor fills it wherever the clearance rules allow.'),
  },
  {
    id: 'zon-slot',
    make(rng) {
      const w = pick(rng, [0.25, 0.3, 0.4, 0.5]);
      const c = pick(rng, [0.3, 0.4, 0.5]);
      const slot = w + 2 * c;
      return {
        kind: 'number',
        prompt: `A ${w} mm track of another net runs through a ground pour with a zone clearance of ${c} mm. How wide is the gap the pour leaves for it, from pour edge to pour edge?`,
        unit: 'mm',
        answer: slot,
        tolerance: 0.01,
        explain: `The track itself plus the clearance on both sides: ${w} + 2 · ${c} = ${nice(slot)} mm.`,
      };
    },
  },
  {
    id: 'zon-thermal',
    make: (rng) =>
      choice(rng, 'Why are pads joined to a pour by thermal reliefs (spokes) and not solid copper?', 'So the pour does not soak up the soldering iron’s heat', ['To carry more current', 'To keep the clearance rule', 'So the pad cannot short'], 'A solid connection to a big copper area cools the joint faster than the iron heats it; narrow spokes carry the current but little heat.'),
  },
  {
    id: 'zon-starved',
    make: (rng) =>
      choice(rng, 'A pad’s thermal relief reaches the pour by only one spoke: tracks of other nets hug it. What does DRC call it?', 'A starved thermal: KiCad wants at least two spokes', ['A short circuit', 'Dead copper', 'Nothing: one spoke is enough'], 'Other copper pushes the pour back from the pad, so its spokes find nothing to join. Give the pad room for two or more.'),
  },
  {
    id: 'zon-dead',
    make: (rng) =>
      choice(rng, 'A patch of the ground pour is ringed by other tracks and joins no ground pad. What does KiCad do with it?', 'Removes it: an unconnected island is dead copper', ['Joins it to the nearest net', 'Reports a short circuit', 'Keeps it as it is'], 'Unconnected copper is an antenna, not ground. A stitching via to the other layer’s pour can bring it back.'),
  },
  {
    id: 'zon-stitch',
    make: (rng) =>
      choice(rng, 'GND is poured on both layers. What are stitching vias for?', 'Joining the two pours into one ground, in many places', ['Carrying signals between layers', 'Holding the board in its case', 'Marking where to drill'], 'Many vias sew the pours together: no part of either is left hanging, and return currents always find a short path.'),
  },
  {
    id: 'zon-cut',
    make: (rng) =>
      choice(rng, 'A track on the bottom layer runs across the whole ground plane, from one side of its outline to the other. What happens to the plane?', 'It is cut in two halves that no longer join', ['Nothing, the pour flows under the track', 'The track becomes ground', 'DRC moves the track'], 'The pour keeps its clearance round the track, so a track from edge to edge is a wall. Move it to the other layer, or keep it short.'),
  },
  {
    id: 'zon-smd',
    make: (rng) =>
      choice(rng, 'The ground plane is on the bottom (B.Cu). How does an SMD part’s ground pad on the top reach it?', 'A short track to a via that drops into the plane', ['It touches the plane through the board', 'A thermal relief joins it', 'It cannot, SMD parts need a top pour'], 'An SMD pad is top copper only; the via carries ground down to the plane.'),
  },
  {
    id: 'zon-refill',
    make: (rng) => choice(rng, 'In KiCad, you moved a track through a pour. Which key refills all zones?', 'B', ['R', 'Z', 'V'], 'B refills the zones (here they refill by themselves). R rotates, V adds a via, and Ctrl+Shift+Z starts a new zone.'),
  },
  {
    id: 'zon-spokes',
    make(rng) {
      const n = pick(rng, [2, 3, 4]);
      const w = pick(rng, [0.3, 0.5, 0.8]);
      const area = n * w * 0.035;
      return {
        kind: 'number',
        prompt: `A thermal relief has ${n} spokes, each ${w} mm wide, in 35 µm copper. What copper cross-section carries the pad’s current?`,
        unit: 'mm²',
        answer: area,
        tolerance: 0.02,
        explain: `Each spoke is ${w} mm × 0.035 mm; ${n} of them: ${n} · ${w} · 0.035 = ${nice(area)} mm². A 0.25 mm track has 0.00875 mm².`,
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
        prompt: `A ${a} × ${b} mm board is poured with copper on one whole side, 35 µm thick. Copper weighs 8.96 g/cm³. About how much copper is that?`,
        unit: 'g',
        answer: g,
        tolerance: 0.03,
        explain: `Volume ${a} · ${b} · 0.035 = ${nice(a * b * 0.035)} mm³ = ${nice((a * b * 0.035) / 1000)} cm³; times 8.96 g/cm³ ≈ ${nice(g)} g. That is the copper a pour keeps; without it the etching bath dissolves it.`,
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
        prompt: `By IPC-2221 (outer layer, 1 oz = 1.378 mil copper, 10 °C warming: A = (I / 0.1322)^1.379 square mils), how wide must a track be for ${a} A?`,
        unit: 'mm',
        answer: w,
        tolerance: 0.05,
        explain: `A = (${a} / 0.1322)^1.379 ≈ ${nice(area)} mil². Width = ${nice(area)} / 1.378 ≈ ${nice(area / 1.378)} mil = ${nice(w)} mm.`,
      };
    },
  },
  {
    id: 'lay-pick',
    make(rng) {
      const a = pick(rng, [1, 2, 3]);
      const [right, ...wrong] = { 1: ['0.5 mm', '0.25 mm', '0.8 mm', '1.5 mm'], 2: ['0.8 mm', '0.25 mm', '0.5 mm', '1.5 mm'], 3: ['1.5 mm', '0.5 mm', '1.0 mm', '2.0 mm'] }[a]!;
      return choice(rng, `A track must carry ${a} A (IPC-2221 asks ${nice(ipcMm(a))} mm). Which is the narrowest of KiCad’s usual widths that will do?`, right, wrong, `Round up, never down: ${right} is the first width at or above ${nice(ipcMm(a))} mm. Wider is fine too, just uses more room.`);
    },
  },
  {
    id: 'lay-return',
    make: (rng) =>
      choice(rng, 'A motor draws 2 A through a wide + track. How wide must its ground (return) track be?', 'Just as wide: the same 2 A comes back', ['Thin: ground carries no current', 'Half as wide', 'It does not matter, ground is everywhere'], 'Every amp that goes out comes back. A thin return is as bad as a thin + track; a ground pour is wide anyway.'),
  },
  {
    id: 'lay-why-wide',
    make: (rng) =>
      choice(rng, 'Why does a track carrying amps need to be wide?', 'A thin one heats up: its resistance turns the current into heat', ['Wide tracks look better', 'Current flows only along the edges', 'So the solder sticks'], 'Copper on a board is only 35 µm thick. P = I²·R: more current in the same thin track means much more heat.'),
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
        prompt: `A ${w} mm wide, ${len} mm long track (35 µm copper, 1.72·10⁻⁸ Ω·m) carries ${a} A. How much voltage does it lose?`,
        unit: 'mV',
        answer: mv,
        tolerance: 0.03,
        explain: `R = ρ·L / (w·t) = 1.72·10⁻⁸ · ${len / 1000} / (${w / 1000} · 35·10⁻⁶) ≈ ${nice(r * 1000)} mΩ. V = I·R = ${a} A · ${nice(r * 1000)} mΩ ≈ ${nice(mv)} mV.`,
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
        prompt: `A ${w} mm, ${len} mm long track in 35 µm copper (1.72·10⁻⁸ Ω·m) carries ${a} A. How much heat does it make?`,
        unit: 'mW',
        answer: mw,
        tolerance: 0.03,
        explain: `R ≈ ${nice(r * 1000)} mΩ; P = I²·R = ${a}² · ${nice(r)} Ω ≈ ${nice(mw)} mW, all of it in a strip of copper thinner than a hair.`,
      };
    },
  },
  {
    id: 'lay-2oz',
    make: (rng) =>
      choice(rng, 'The board house offers 2 oz copper (70 µm) instead of 1 oz (35 µm). What does it do for a power track?', 'The same current fits in about half the width', ['Nothing, only the width counts', 'It needs twice the width', 'It makes the track solder better'], 'Twice as thick, twice the cross-section per millimetre of width: the track can be about half as wide for the same current.'),
  },
  {
    id: 'lay-decouple',
    make: (rng) =>
      choice(rng, 'Where does a chip’s 100 nF decoupling capacitor go?', 'Right next to its supply and ground pins, with short tracks', ['Anywhere on the + line', 'Next to the battery connector', 'Under the chip on the far side of the board, as far as possible'], 'It delivers the chip’s quick gulps of current on the spot. Long tracks to it act as coils and make it useless.'),
  },
  {
    id: 'lay-dip',
    make(rng) {
      const n = pick(rng, [8, 14, 16]);
      const k = pick(rng, [1, 2, 3]);
      return choice(rng, `On a DIP-${n} chip seen from the top, pin 1 is top left by the notch. Which pin sits opposite pin ${k}, in the other row?`, `Pin ${n + 1 - k}`, [...new Set([k + n / 2, n - k, k + 1, n / 2 + 1 - k, n])].filter((x) => x !== n + 1 - k && x !== k && x > 0).slice(0, 3).map((x) => `Pin ${x}`), `The count runs down the left row and back up the right one, so opposite pins add up to ${n + 1}: ${k} + ${n + 1 - k}.`);
    },
  },
  {
    id: 'lay-place',
    make: (rng) =>
      choice(rng, 'You start a layout from the netlist: all footprints lie in a heap beside the board. What do you place first?', 'The connectors, at the board’s edge, then the parts with big currents', ['The smallest resistors', 'The silkscreen text', 'The ground pour'], 'Connectors are fixed by the case and the cables; then power parts close together, so the big-current paths are short; the small parts fill in round them.'),
  },
];

// ------------------------------------------------------------------ Advanced Zones

const AZ: QuestionGen[] = [
  {
    id: 'az-stale',
    make: (rng) =>
      choice(rng, 'In KiCad you route a new +5V track straight through the ground pour and send the board off without refilling the zones. What comes back?', 'A board where the old ground copper runs across the new track: a short', ['A board with the pour opened round the track', 'A board without the ground pour', 'Nothing: the board house refills it'], 'A zone keeps the shape of its last fill. Press B after every change, and always before plotting the Gerbers; DRC warns while fills are out of date.'),
  },
  {
    id: 'az-when',
    make: (rng) =>
      choice(rng, 'When must the zones be refilled at the very latest?', 'Right before making the Gerbers for the board house', ['Only when a new zone is drawn', 'Never, the copper follows by itself', 'After soldering'], 'The Gerbers carry the fills exactly as they are. Refill (B), run DRC, then plot.'),
  },
  {
    id: 'az-via',
    make: (rng) =>
      choice(rng, 'Zones are refilled by hand. You drop a stitching via into the ground pour. When does the pour take it in?', 'At the next refill (B)', ['At once', 'Never, vias need a track', 'When DRC runs'], 'Until the refill, the pour keeps its old shape; the refill then pours round the via and joins it.'),
  },
  {
    id: 'az-priority',
    make: (rng) =>
      choice(rng, 'A +12V zone and a GND zone on the same layer overlap. What does the editor do?', 'The zone with the higher priority fills first; the other keeps its clearance from it', ['It joins them: a short', 'It fills neither', 'It fills both, one on top of the other'], 'Zones of different nets never touch: where outlines overlap, priority decides who gets the copper, and the zone clearance stays between them.'),
  },
  {
    id: 'az-power-pour',
    make: (rng) =>
      choice(rng, 'Why pour the supply of a motor board as a zone instead of routing a track?', 'A pour is far wider than a track: less warming and less voltage drop', ['Zones need no clearance', 'Zones carry no current', 'Tracks cannot carry more than 1 A'], 'A zone is the widest track there is. Thin signal tracks still get routed, and the pours flow round them.'),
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
        prompt: `A +12V pour, ${w} mm wide and ${len} mm long, 35 µm copper (0.0172 Ω·mm²/m), carries ${amps} A. How much voltage does it lose along its length?`,
        unit: 'mV',
        answer: mv,
        tolerance: 0.03,
        explain: `R = ρ · L / A = 0.0172 · ${len / 1000} m / (${w} · 0.035 mm²) ≈ ${nice(ohm * 1000)} mΩ. ΔV = ${amps} A · ${nice(ohm * 1000)} mΩ ≈ ${nice(mv)} mV. A 0.25 mm track would lose ${nice(w / 0.25)} times as much.`,
      };
    },
  },
  {
    id: 'az-edge-why',
    make: (rng) =>
      choice(rng, 'Why should a pour not run right up to the board edge?', 'The board is milled or V-scored out of its panel: the cut would tear the copper', ['Copper at the edge is not conductive', 'The solder mask cannot cover it', 'The ratsnest cannot reach it'], 'Cut copper leaves burrs and bare copper that corrodes, and smeared copper can join layers. Keep copper back from the outline.'),
  },
  {
    id: 'az-edge-default',
    make: (rng) => choice(rng, 'What is KiCad’s default copper-to-board-edge clearance (Board Setup → Constraints)?', '0.5 mm', ['0 mm', '0.05 mm', '5 mm'], 'Half a millimetre keeps the cutter off the copper; V-scored panels often want more, about 1 mm.'),
  },
  {
    id: 'az-edge-width',
    make(rng) {
      const w = pick(rng, [20, 30, 40, 50]);
      const e = pick(rng, [0.3, 0.5, 1]);
      const fill = w - 2 * e;
      return {
        kind: 'number',
        prompt: `A GND zone is drawn exactly on the outline of a ${w} mm wide board; copper to board edge is ${e} mm. How wide is the poured copper from side to side?`,
        unit: 'mm',
        answer: fill,
        tolerance: 0.005,
        explain: `The rule pulls the fill back on both sides: ${w} − 2 · ${e} = ${nice(fill)} mm.`,
      };
    },
  },
  {
    id: 'az-both-gnd',
    make: (rng) =>
      choice(rng, 'A two-layer board: GND poured on the top. Which pour is safest on the bottom?', 'GND as well, stitched to the top with vias', ['+V, so the supply has a plane too', 'No copper at all', 'A pour with no net'], 'Top and bottom are only the board’s thickness apart. A burr or scratch at the edge joining GND to GND does nothing; joining GND to +V shorts the supply.'),
  },
  {
    id: 'az-thick',
    make: (rng) => choice(rng, 'How far apart are the top and bottom copper of a standard two-layer board?', 'About 1.6 mm, the board’s thickness', ['About 0.035 mm', 'About 16 mm', 'About 0.2 mm'], 'A standard FR-4 board is 1.6 mm thick; the copper itself is only 35 µm. At the edge, a scratch easily bridges 1.6 mm.'),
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
        prompt: `The scope is set to ${nice(vdiv)} V/div. The top of a sine wave is ${nice(divs)} divisions above the middle line. What is its peak voltage?`,
        unit: 'V',
        answer: v,
        explain: `Divisions times volts per division: ${nice(divs)} × ${nice(vdiv)} V = ${nice(v)} V.`,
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
        prompt: `At ${nice(tdiv)} ms/div, one whole period of a wave spans ${divs} divisions. What is its frequency?`,
        unit: 'Hz',
        answer: hz,
        explain: `T = ${divs} × ${nice(tdiv)} ms = ${nice(ms)} ms, and f = 1 / T = 1 / ${nice(ms / 1000)} s = ${nice(hz)} Hz.`,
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
        prompt: `A ${hz} Hz signal on a scope with 10 divisions across, set to ${tdiv} ms/div. How many whole periods are on the screen?`,
        unit: 'periods',
        answer: periods,
        explain: `The screen shows 10 × ${tdiv} ms = ${10 * tdiv} ms. One period is 1 / ${hz} Hz = ${nice(1000 / hz)} ms, so ${10 * tdiv} / ${nice(1000 / hz)} = ${nice(periods)} periods.`,
      };
    },
  },
  {
    id: 'osc-rms',
    make(rng) {
      const peak = pick(rng, [5, 9, 12, 17, 325]);
      const rms = peak / Math.SQRT2;
      return {
        kind: 'number',
        prompt: `A sine wave peaks at ${peak} V. What is its RMS voltage?`,
        unit: 'V',
        answer: rms,
        tolerance: 0.02,
        explain: `For a sine, RMS = peak / √2 = ${peak} / 1.414 ≈ ${nice(rms)} V.${peak === 325 ? ' That is mains: 230 V RMS.' : ''}`,
      };
    },
  },
  {
    id: 'osc-pp',
    make(rng) {
      const peak = pick(rng, [3, 4.5, 6, 9, 12]);
      return {
        kind: 'number',
        prompt: `A sine wave goes from −${nice(peak)} V to +${nice(peak)} V. What is its peak-to-peak voltage?`,
        unit: 'V',
        answer: 2 * peak,
        explain: `From the bottom to the top: ${nice(peak)} V − (−${nice(peak)} V) = ${nice(2 * peak)} V, twice the peak.`,
      };
    },
  },
  {
    id: 'osc-clip',
    make: (rng) =>
      choice(rng, 'The scope shows the wave with flat tops and bottoms, cut off at the edges of the screen. What do you turn?', 'VOLTS/DIV up, so each division is worth more volts', ['TIME/DIV up', 'The trigger level down', 'Nothing: the signal really is flat-topped'], 'The wave is taller than the 8 divisions at this setting. More volts per division makes it smaller on screen, so the peaks come back into view.'),
  },
  {
    id: 'osc-runs',
    make: (rng) =>
      choice(rng, 'The wave on the scope keeps sliding across the screen and will not stand still. What is wrong?', 'The trigger level is outside the wave, so no sweep is triggered', ['The volts per division are too small', 'The probes are the wrong way round', 'The signal has no frequency'], 'Every sweep starts where the wave crosses the trigger level going up. With the level above or below the whole wave there is no such point, and each sweep starts somewhere else.'),
  },
  {
    id: 'osc-swap',
    make: (rng) =>
      choice(rng, 'You swap the red and the black probe on an AC signal. What happens on the screen?', 'The wave turns upside down', ['Nothing changes', 'The wave doubles in height', 'The frequency halves'], 'The scope draws red measured from black. Swapped, every value changes sign.'),
  },
  {
    id: 'osc-dc-meter',
    make: (rng) =>
      choice(rng, 'A DC multimeter across a 9 V-peak, 50 Hz sine shows nearly 0 V. Why?', 'A DC meter shows the average, and the + and − halves cancel', ['The meter is broken', 'The sine is only 0 V', 'The meter reads RMS'], 'Half of each period is +, half is −: the average is 0 V. A scope shows the whole wave; a true-RMS AC meter would show 6.4 V.'),
  },
  {
    id: 'osc-mains',
    make: (rng) => choice(rng, 'How long is one period of 50 Hz mains?', '20 ms', ['50 ms', '2 ms', '5 ms'], 'T = 1 / f = 1 / 50 Hz = 0.02 s = 20 ms. (60 Hz mains in America: 16.7 ms.)'),
  },
  {
    id: 'osc-auto',
    make: (rng) =>
      choice(rng, 'What does the AUTO (autoset) button of a scope do?', 'Picks volts/div, time/div and the trigger level to fit the signal', ['Measures the frequency on its own', 'Turns the scope off when idle', 'Swaps the probes'], 'Autoset looks at the signal and sets the three main knobs. Good to start from, but it can only guess what you want to see.'),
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
        prompt: `${ohms(r1)} from +${vin} V to a middle strip, ${ohms(r2)} from there to 0 V. What voltage is on the middle strip?`,
        unit: 'V',
        answer: v,
        explain: `V = ${vin} V × ${ohms(r2)} / (${ohms(r1)} + ${ohms(r2)}) ≈ ${nice(v)} V. The lower resistor’s share of the total sets the voltage.`,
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
        prompt: `A divider from ${vin} V should give ${vout} V. The upper resistor is ${ohms(r1)}. Which lower resistor does it need?`,
        unit: 'Ω',
        answer: r2,
        explain: `The lower one takes ${vout} V, the upper one the other ${vin - vout} V, and the same current runs through both, so R₂ / R₁ = ${vout} / ${vin - vout}: R₂ = ${ohms(r1)} × ${vout} / ${vin - vout} ≈ ${ohms(Math.round(r2))}.`,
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
        prompt: `Two ${ohms(r)} resistors divide ${vin} V in half. How much current runs down the divider?`,
        unit: 'mA',
        answer: ma,
        explain: `They are in series: ${ohms(2 * r)} in total. I = ${vin} V / ${2 * r} Ω ≈ ${nice(ma)} mA, all the time, whether anything uses the middle or not.`,
      };
    },
  },
  {
    id: 'vd-scale',
    make: (rng) =>
      choice(rng, 'A 1 kΩ + 1 kΩ divider is swapped for 10 kΩ + 10 kΩ. With nothing connected to the middle, what changes?', 'The voltage stays the same; ten times less current flows', ['The voltage drops to a tenth', 'The voltage rises ten times', 'Nothing at all, not even the current'], 'Only the ratio sets the voltage. The total resistance sets the current, so bigger values waste less power, but they sag more under a load.'),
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
        prompt: `Two ${ohms(r)} resistors divide ${vin} V. A ${ohms(load)} load is connected from the middle to 0 V. What is the middle voltage now?`,
        unit: 'V',
        answer: v,
        explain: `The load sits in parallel with the lower resistor: ${ohms(r)} ∥ ${ohms(load)} = ${ohms(Math.round(par))}. Then V = ${vin} V × ${ohms(Math.round(par))} / (${ohms(r)} + ${ohms(Math.round(par))}) ≈ ${nice(v)} V, not ${nice(vin / 2)} V.`,
      };
    },
  },
  {
    id: 'vd-sag',
    make: (rng) =>
      choice(rng, 'Why does a divider’s output drop when a load is connected to it?', 'The load is in parallel with the lower resistor, which lowers its resistance', ['The load raises the battery’s voltage', 'The load is in series with the upper resistor', 'The divider’s resistors heat up and change value'], 'Current into the load comes through the upper resistor too, while the lower half now has two paths: less resistance below, so a smaller share of the voltage.'),
  },
  {
    id: 'vd-stiff',
    make: (rng) =>
      choice(rng, 'A rule of thumb for a divider that holds its voltage under a load:', 'Let at least ten times the load’s current run down the divider', ['Make the upper resistor ten times the lower one', 'Make both resistors ten times the load’s resistance', 'Put a resistor in series with the load'], 'If the divider carries much more current than the load takes, the load is a small change. The price is power wasted all the time.'),
  },
  {
    id: 'vd-wiper',
    make(rng) {
      const vin = pick(rng, [5, 9, 12]);
      const pct = pick(rng, [20, 25, 40, 60, 75]);
      const v = (vin * pct) / 100;
      return {
        kind: 'number',
        prompt: `A pot has its ends on 0 V and ${vin} V. Its wiper is turned ${pct} % of the way from the 0 V end. What voltage is on the wiper?`,
        unit: 'V',
        answer: v,
        explain: `The wiper splits the track: ${pct} % of it lies below, so it gets ${pct} % of ${vin} V = ${nice(v)} V.`,
      };
    },
  },
  {
    id: 'vd-ldr',
    make: (rng) =>
      choice(rng, 'An LDR from a middle strip to 0 V, a 10 kΩ resistor from +9 V to that strip. The room gets darker. What does the middle do?', 'It rises: the LDR’s resistance grows, so it takes a bigger share', ['It falls: less light, less voltage', 'Nothing: a divider always gives half', 'It rises, but only if the LDR is at the top'], 'In the dark the LDR’s resistance shoots up. As the lower part of the divider, a bigger resistance means a bigger share of the 9 V.'),
  },
  {
    id: 'vd-rheostat',
    make: (rng) =>
      choice(rng, 'A pot is wired with only its wiper and one end pin. What has it become?', 'A variable resistor: from 0 Ω up to its full value', ['A short circuit', 'A fixed resistor of its full value', 'A voltage divider with three outputs'], 'With the third pin free, only the stretch of track between the end and the wiper counts. Turning it sets the resistance (a rheostat).'),
  },
  {
    id: 'vd-power',
    make: (rng) =>
      choice(rng, 'Why don’t circuits power a motor or a lamp from a voltage divider?', 'The voltage sags under the load, and the divider wastes power all the time', ['Dividers only work on AC', 'A divider can only make half the supply', 'The motor would see a higher voltage than the battery'], 'A load comparable to the divider pulls the middle down; a stiff divider must carry far more current than the load. To feed real loads, use a regulator.'),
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
        prompt: `A straight line through zero on the curve tracer passes through ${v} V, ${nice(ma)} mA. What resistance is it?`,
        unit: 'Ω',
        answer: r,
        explain: `R = V / I = ${v} V / ${nice(ma)} mA ≈ ${ohms(r)}. Any point on a straight line through zero gives the same answer.`,
      };
    },
  },
  {
    id: 'va-steeper',
    make: (rng) =>
      choice(rng, 'Two straight lines through zero on the tracer: line A is steeper than line B. Which part has less resistance?', 'A: at the same voltage it passes more current', ['B: the flatter line', 'Both the same: both are straight', 'You cannot tell without the voltage'], 'Steep means much current for little voltage. The slope is 1 / R: the steeper the line, the smaller the resistance.'),
  },
  {
    id: 'va-parallel',
    make(rng) {
      const r = pick(rng, [220, 470, 1000, 2200]);
      const v = pick(rng, [2, 3, 5]);
      const ma = ((2 * v) / r) * 1000;
      return {
        kind: 'number',
        prompt: `Two ${ohms(r)} resistors side by side are traced together. How much current does the curve show at ${v} V?`,
        unit: 'mA',
        answer: ma,
        explain: `Side by side, both get ${v} V and each takes ${nice((v / r) * 1000)} mA: the currents add, ${nice(ma)} mA. The pair is ${ohms(r / 2)}.`,
      };
    },
  },
  {
    id: 'va-knee-si',
    make: (rng) =>
      choice(rng, 'Where does the forward curve of a silicon rectifier diode such as the 1N4001 bend upwards (its knee)?', 'At about 0.6–0.7 V', ['At about 2 V', 'At 0 V: it conducts from the start', 'At the supply voltage'], 'Below the knee almost nothing flows; past it the current shoots up while the voltage hardly moves. That is the familiar 0.7 V drop.'),
  },
  {
    id: 'va-reverse',
    make: (rng) =>
      choice(rng, 'What does a diode’s curve look like at negative voltage (connected backwards)?', 'Flat along zero: almost no current', ['A straight line, like a resistor', 'A mirror of the forward knee', 'A vertical line'], 'A diode is a one-way valve: backwards it blocks (until a much higher breakdown voltage, which zeners use on purpose).'),
  },
  {
    id: 'va-led-colour',
    make: (rng) =>
      choice(rng, 'Two LEDs on the tracer: one has its knee at about 2.0 V, the other at 2.9 V. Which colours are they most likely?', '2.0 V red, 2.9 V green', ['2.0 V green, 2.9 V red', 'Both red', 'You cannot tell anything from the knee'], 'Red LEDs bend at about 1.8–2.0 V, yellow 2.1 V, green and blue (InGaN) at 2.9–3.1 V. The knee is the forward voltage.'),
  },
  {
    id: 'va-series',
    make(rng) {
      const r = pick(rng, [47, 100, 150, 220]);
      const ma = pick(rng, [5, 10, 15]);
      const v = 2 + (r * ma) / 1000;
      return {
        kind: 'number',
        prompt: `A red LED needs 2.0 V for ${ma} mA. It is traced in a row with ${ohms(r)}. At what voltage does the pair’s curve pass ${ma} mA?`,
        unit: 'V',
        answer: v,
        explain: `In a row, the same ${ma} mA flows through both and the volts add: 2.0 V + ${ohms(r)} × ${ma} mA = ${nice(v)} V.`,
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
        prompt: `A bulb is rated ${v} V, ${nice(a * 1000)} mA. What is its resistance when it glows at its rated voltage?`,
        unit: 'Ω',
        answer: r,
        explain: `R = ${v} V / ${nice(a * 1000)} mA = ${ohms(r)}. Cold, a tungsten filament has only about a tenth of that.`,
      };
    },
  },
  {
    id: 'va-lamp-shape',
    make: (rng) =>
      choice(rng, 'Why does a filament lamp’s V-A curve bend over instead of being a straight line?', 'The filament heats up, and hot tungsten resists more', ['The glass blocks current at high voltage', 'It has a knee like a diode', 'The battery runs down during the sweep'], 'More voltage, more power, a hotter filament, more resistance: the current grows slower than the voltage. Cold, it is steep (low resistance): the switch-on surge.'),
  },
  {
    id: 'll-ends',
    make(rng) {
      const vin = pick(rng, [5, 9, 12]);
      const r = pick(rng, [220, 330, 470, 1000]);
      const ma = (vin / r) * 1000;
      return {
        kind: 'number',
        prompt: `A ${vin} V battery feeds a part through ${ohms(r)}. Its load line starts at ${vin} V with no current. How much current does it show at 0 V (the part replaced by a wire)?`,
        unit: 'mA',
        answer: ma,
        explain: `At 0 V across the part, the whole ${vin} V is on the resistor: I = ${vin} V / ${ohms(r)} ≈ ${nice(ma)} mA. The load line runs straight between the two ends.`,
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
        prompt: `A red LED’s curve passes 2.0 V at ${ma} mA. From ${vin} V, which resistor makes the load line cross it right there?`,
        unit: 'Ω',
        answer: r,
        explain: `The line must pass ${vin} V at 0 mA and 2.0 V at ${ma} mA: the resistor takes the other ${vin - 2} V at ${ma} mA, R = ${vin - 2} V / ${ma} mA ≈ ${ohms(Math.round(r))}.`,
      };
    },
  },
  {
    id: 'll-flatter',
    make: (rng) =>
      choice(rng, 'A load line feeds an LED. The resistor is swapped for a bigger one. What happens on the tracer?', 'The line gets flatter and the crossing slides down to less current', ['The line moves up: more current', 'The LED’s curve changes shape', 'Nothing: the line always ends at the battery voltage'], 'Both lines still start at the battery voltage, but a bigger resistor gives less current at 0 V: a flatter line, meeting the LED’s knee lower down.'),
  },
];

const REG: QuestionGen[] = [
  {
    id: 'reg-headroom',
    make: (rng) =>
      choice(rng, 'What is the lowest input voltage at which an LM7805 still gives a steady 5 V?', 'About 7 V: it needs about 2 V of headroom', ['5 V: input and output are the same', '5.7 V: one diode drop above', '12 V: it is made for car batteries'], 'The transistor inside can only take voltage away, and needs about 2 V across itself to work. Below 7 V in, the output follows the input 2 V lower: dropout.'),
  },
  {
    id: 'reg-power',
    make(rng) {
      const vin = pick(rng, [9, 12, 15]);
      const ma = pick(rng, [100, 200, 250, 400]);
      const w = ((vin - 5) * ma) / 1000;
      return {
        kind: 'number',
        prompt: `An LM7805 runs from ${vin} V and supplies ${ma} mA. How many watts of heat does it make (ignore its own few mA)?`,
        unit: 'W',
        answer: w,
        explain: `It drops ${vin} − 5 = ${vin - 5} V at ${ma} mA: P = ${vin - 5} V × ${nice(ma / 1000)} A = ${nice(w)} W.`,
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
        prompt: `An LM7805 makes 5 V from ${vin} V. Roughly what is its efficiency, in per cent?`,
        unit: '%',
        answer: eff,
        explain: `The same current flows in and out, so power out / power in = 5 V / ${vin} V ≈ ${nice(eff)} %. The rest is heat.`,
      };
    },
  },
  {
    id: 'reg-current',
    make: (rng) =>
      choice(rng, 'An LM7805 on 12 V supplies 100 mA to its load. About how much current does it take from the 12 V side?', 'About 100 mA (plus a few mA for itself)', ['About 42 mA: power in equals power out', 'About 240 mA: 12 / 5 times as much', 'Nothing: it makes its own'], 'A linear regulator is a valve, not a transformer: the current passes through it. Only the voltage is cut, and the difference becomes heat.'),
  },
  {
    id: 'reg-317-out',
    make(rng) {
      const r1 = pick(rng, [220, 240, 330]);
      const r2 = pick(rng, [330, 560, 680, 1000, 2200]);
      const v = 1.25 * (1 + r2 / r1);
      return {
        kind: 'number',
        prompt: `An LM317 has R1 = ${ohms(r1)} from OUT to ADJ and R2 = ${ohms(r2)} from ADJ to ground. What is its output voltage?`,
        unit: 'V',
        answer: v,
        explain: `V = 1.25 V × (1 + R2 / R1) = 1.25 × (1 + ${r2} / ${r1}) ≈ ${nice(v)} V.`,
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
        prompt: `An LM317 with R1 = 240 Ω should give ${nice(v)} V. What R2 (ADJ to ground) does it need?`,
        unit: 'Ω',
        answer: r2,
        explain: `${nice(v)} V / 1.25 V = ${nice(v / 1.25)}, so R2 / R1 = ${nice(v / 1.25 - 1)} and R2 = ${nice(r2)} Ω.`,
      };
    },
  },
  {
    id: 'reg-heatsink',
    make: (rng) =>
      choice(rng, 'An LM7805 gets too hot and its output switches off by itself. What happened?', 'Thermal shutdown: it protects itself until it cools', ['It burnt out for good', 'The input capacitor is empty', 'It went into dropout'], 'Too much power, (V_in − 5 V) × I, for the package. Less load, a lower input or a heatsink fixes it; the chip comes back once it cools.'),
  },
  {
    id: 'reg-heatsink-why',
    make: (rng) =>
      choice(rng, 'What does a heatsink on a regulator do?', 'Spreads its heat into the air, so it can burn more watts', ['Lowers the power it makes', 'Raises the output voltage', 'Lets it work with less headroom'], 'The watts are the same; the heatsink only gets rid of them faster, so the chip stays below its shutdown temperature.'),
  },
  {
    id: 'reg-ripple',
    make(rng) {
      const peak = pick(rng, [9, 10, 12]);
      const ripple = pick(rng, [1, 2, 3, 4]);
      const low = peak - ripple;
      const ok = low >= 7;
      return choice(
        rng,
        `After a bridge and capacitor, the voltage swings between ${peak} V and ${low} V. Will an LM7805 give a flat 5 V from it?`,
        ok ? 'Yes: even the bottom of the ripple is 7 V or more' : 'No: at the bottom of the ripple it has less than 2 V of headroom',
        [ok ? 'No: it needs a ripple-free input' : 'Yes: it only needs more than 5 V', 'Only without a load', 'Only if the capacitor is removed'],
        `What counts is the lowest point: ${low} V ${ok ? 'still leaves 2 V of headroom' : 'is less than 7 V, so the output dips with every ripple'}.`,
      );
    },
  },
  {
    id: 'reg-vs-zener',
    make: (rng) =>
      choice(rng, 'Why use a regulator chip instead of a resistor and a zener diode?', 'It holds the voltage at any load and wastes little current when the load is small', ['It needs less input voltage', 'It makes no heat', 'It works on AC directly'], 'A zener needs a resistor chosen for one load and burns the spare current all the time; the regulator passes only what the load takes, from no load up to an amp or more.'),
  },
  {
    id: 'reg-pins',
    make: (rng) =>
      choice(rng, 'An LM7805 in a TO-220 package, printed face towards you, legs down. Which are its legs, from the left?', 'IN, GND, OUT', ['OUT, GND, IN', 'GND, IN, OUT', 'ADJ, OUT, IN'], 'IN, GND, OUT; the metal tab is GND too. ADJ, OUT, IN is the LM317, a different order: always check the datasheet.'),
  },
];

export const QUIZ_BANKS: Record<string, QuizBank> = {
  'first-light': { hexId: 'first-light', ask: 4, questions: FL },
  measuring: { hexId: 'measuring', ask: 4, questions: ME },
  'series-parallel': { hexId: 'series-parallel', ask: 4, questions: SP },
  switches: { hexId: 'switches', ask: 4, questions: SW },
  diodes: { hexId: 'diodes', ask: 5, questions: DI },
  rectifiers: { hexId: 'rectifiers', ask: 4, questions: RE },
  rlc: { hexId: 'rlc', ask: 5, questions: RLC },
  transistors: { hexId: 'transistors', ask: 5, questions: TR },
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
