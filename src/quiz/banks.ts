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

export const QUIZ_BANKS: Record<string, QuizBank> = {
  'first-light': { hexId: 'first-light', ask: 4, questions: FL },
  measuring: { hexId: 'measuring', ask: 4, questions: ME },
  'series-parallel': { hexId: 'series-parallel', ask: 4, questions: SP },
  switches: { hexId: 'switches', ask: 4, questions: SW },
  transistors: { hexId: 'transistors', ask: 5, questions: TR },
};
