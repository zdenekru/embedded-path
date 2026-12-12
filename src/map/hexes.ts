/**
 * The progress map. Main hexes sit on an axial hex grid (q, r), pointy-top, spread apart so that
 * small optional side hexes fit in the triangular gaps between them. Under them lie a few **big
 * hexes**, the worlds of the game (realms): Basic Electronics in the middle, the others around it,
 * each opened by mastering one hex of Basic Electronics.
 */

/** A big hex under the map: one world of the game, with its own main hexes. */
export interface RealmDef {
  id: string;
  /** Unique code, like a main hex's; never reused. */
  code: string;
  title: string;
  blurb: string;
  /** The hex whose mastery opens this world. None: open from the start. */
  gate?: string;
  /** Which side of Basic Electronics it lies on, 0–5 clockwise from the right. */
  dir?: number;
}

export const REALMS: RealmDef[] = [
  { id: 'basic', code: 'BE', title: 'Basic Electronics', blurb: 'From one LED to transistors and logic gates: the parts, the laws and the instruments everything else is built on.' },
  { id: 'automation', code: 'AUT', title: 'Automation', blurb: 'Machines that run themselves: control with relay logic, then with programmable logic controllers.', gate: 'relays', dir: 3 },
  { id: 'analog', code: 'AN', title: 'Analog Devices', blurb: 'Amplify, compare, filter and shape signals: op-amps and their friends.', gate: 'transistors', dir: 2 },
  { id: 'pcb', code: 'PCB', title: 'PCB', blurb: 'From the breadboard to a real board: lay out your schematic as copper tracks on a printed circuit board, then solder it together.', gate: 'measuring', dir: 5 },
  { id: 'radio', code: 'RF', title: 'Radio & Electromagnetism', blurb: 'Magnets, coils and waves: electromagnets and motors, then a radio that picks one station out of the air.', gate: 'oscilloscope', dir: 0 },
  { id: 'iot', code: 'IOT', title: 'IoT', blurb: 'Chips that run your code and boards that sense, decide and talk: a microcontroller, Arduino, then the Wi-Fi ESP32.', gate: 'logic', dir: 1 },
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
    title: 'First Light',
    blurb: 'Battery, resistor, LED. Build your first working circuit without burning anything.',
    requires: [],
    phase: 1,
    challenges: ['first-light-led'],
  },
  { id: 'measuring', code: 'ME', q: 1, r: -1, title: 'Measuring', blurb: 'Meet the multimeter: read voltage and current anywhere in a circuit.', requires: ['first-light'], phase: 1, challenges: ['measure-battery', 'measure-drops', 'measure-current', 'mystery-resistors'] },
  { id: 'series-parallel', code: 'SP', q: 0, r: 1, title: 'Series & Parallel', blurb: 'Several resistors and LEDs: predict how voltage and current split.', requires: ['first-light'], phase: 2, challenges: ['sp-series', 'sp-parallel', 'sp-led-chain', 'sp-three-leds'] },
  { id: 'switches', code: 'SW', q: -1, r: 1, title: 'Switches', blurb: 'Take control with switches and push buttons.', requires: ['first-light'], phase: 2, challenges: ['sw-light', 'sw-doorbell', 'sw-either', 'sw-armed'] },
  { id: 'divider', code: 'VD', q: 2, r: 0, title: 'Voltage Divider', blurb: 'Two resistors make any voltage you need. Then a potentiometer.', requires: ['measuring', 'series-parallel'], phase: 2, challenges: ['vd-half', 'vd-five', 'vd-pot'] },
  { id: 'oscilloscope', code: 'OSC', q: 3, r: 1, title: 'Oscilloscope', blurb: 'See voltage change in time: timebase, volts per division and the trigger, then measure period, frequency and peaks of real signals.', requires: ['measuring'], phase: 3, challenges: ['osc-first', 'osc-knobs', 'osc-measure'] },
  { id: 'va-curves', code: 'VA', q: 2, r: -1, title: 'V-A Curves', blurb: 'V-A characteristics: plot current against voltage with a curve tracer. Why a resistor is a straight line and a diode bends.', requires: ['measuring'], phase: 3, challenges: ['va-line', 'va-knee', 'va-add'] },
  { id: 'rlc', code: 'RLC', q: 1, r: 1, title: 'RLC Passives', blurb: 'Resistors, capacitors and inductors: what each one resists or stores, and how charge drains away over time.', requires: ['measuring', 'series-parallel'], phase: 3, challenges: ['rlc-store', 'rlc-fade', 'rlc-tau'] },
  { id: 'filters', code: 'FI', q: 2, r: 1, title: 'Filters', blurb: 'RC and RL low-pass and high-pass filters, cut-off frequency, then RLC resonance.', requires: ['rlc', 'divider'], phase: 3, challenges: [] },
  { id: 'transformers', code: 'TF', q: 1, r: 2, title: 'Transformers', blurb: 'Two coils on one iron core: AC in on one side, more or fewer volts out on the other, with no wire between them.', requires: ['rlc'], phase: 3, challenges: [] },
  { id: 'switch-logic', code: 'SL', q: 0, r: 2, title: 'Switch Logic', blurb: 'Logic before transistors: AND, OR and NOT from plain switches, wired in series, in parallel and as change-overs, with their truth tables.', requires: ['switches'], phase: 2, challenges: ['sl-not', 'sl-nand', 'sl-combo'] },
  { id: 'diodes', code: 'DI', q: -1, r: 2, title: 'Diodes', blurb: 'One-way valves for current: polarity, the forward drop, steering current and diode logic.', requires: ['switches'], phase: 3, challenges: ['di-oneway', 'di-drop', 'di-steering', 'di-stack'] },
  { id: 'rectifiers', code: 'RE', q: -2, r: 2, title: 'Rectifiers', blurb: 'Turn AC into DC: one diode, then four, then a capacitor to fill the gaps. Meet the oscilloscope.', requires: ['diodes'], phase: 3, challenges: ['re-halfwave', 're-smooth', 're-load'] },
  { id: 'regulators', code: 'REG', q: -3, r: 3, title: 'Regulators', blurb: 'A chip that holds 5 V whatever comes in: the LM7805, its headroom, and a real power supply from AC.', requires: ['rectifiers'], phase: 3, challenges: ['rg-five', 'rg-dropout', 'rg-mains'] },
  { id: 'transistors', code: 'TR', q: -1, r: 3, title: 'Transistors', blurb: 'A tiny current switches a big one.', requires: ['diodes'], phase: 4, challenges: ['tr-switch', 'tr-base', 'tr-gain', 'tr-not'] },
  { id: 'pnp', code: 'PNP', q: -2, r: 4, title: 'PNP Transistors', blurb: 'The NPN’s mirror image: it switches the + side of a load, and pairs up with an NPN.', requires: ['transistors'], phase: 4, challenges: [] },
  { id: 'fet', code: 'FET', q: -1, r: 4, title: 'Unipolar Transistors', blurb: 'MOSFETs and JFETs: switched by a voltage on the gate instead of a current, so the gate takes almost nothing.', requires: ['transistors'], phase: 4, challenges: [] },
  { id: 'logic', code: 'LG', q: 0, r: 4, title: 'Logic Gates', blurb: 'AND, OR, NAND and NOR, built from transistors: inputs that take a trickle, an output that drives a load.', requires: ['transistors', 'switch-logic'], phase: 4, challenges: ['lg-and', 'lg-or', 'lg-nand', 'lg-nor'] },
  // Other worlds: each one's first hex sits near the gate it is opened by, placed so the trace
  // from the gate passes clear of every hex of Basic Electronics (a test checks).
  // Automation, opened by Relays.
  { id: 'relay-logic', code: 'RLY', realm: 'automation', q: 3, r: -1, title: 'Relay Logic', blurb: 'Relay logic control: contacts and coils wired into interlocks, self-holding circuits and sequences, the way machines were run before chips.', requires: ['relays'], phase: 7, challenges: [] },
  { id: 'plc', code: 'PLC', realm: 'automation', q: 2, r: -1, title: 'PLC', blurb: 'Programmable logic control: the same logic as a program, in ladder diagrams, on an industrial controller.', requires: ['relay-logic'], phase: 7, challenges: [] },
  // Analog Devices, opened by Transistors.
  { id: 'op-amps', code: 'OPA', realm: 'analog', q: 1, r: -3, title: 'Op-Amps', blurb: 'The operational amplifier: two inputs, one output, a huge gain. Supplies, the output that cannot pass the rails, and the two golden rules.', requires: ['transistors'], phase: 7, challenges: [] },
  { id: 'comparators', code: 'CMP', realm: 'analog', q: 1, r: -2, title: 'Comparators', blurb: 'An op-amp with no feedback: its output slams to one rail or the other as one input passes the other. Thresholds, light and temperature switches.', requires: ['op-amps'], phase: 7, challenges: [] },
  { id: 'amplifiers', code: 'AMP', realm: 'analog', q: 0, r: -2, title: 'Amplifiers', blurb: 'Negative feedback tames the gain: inverting and non-inverting amplifiers, the gain set by two resistors.', requires: ['op-amps'], phase: 7, challenges: [] },
  { id: 'op-amp-maths', code: 'MTH', realm: 'analog', q: -1, r: -1, title: 'Op-Amp Maths', blurb: 'Circuits that calculate: add voltages, subtract them, and integrate over time.', requires: ['amplifiers'], phase: 7, challenges: [] },
  { id: 'active-filters', code: 'AF', realm: 'analog', q: 0, r: -1, title: 'Active Filters', blurb: 'Filters with gain and a sharp edge: an op-amp with resistors and capacitors, no coils needed.', requires: ['amplifiers'], phase: 7, challenges: [] },
  { id: 'oscillators', code: 'WAV', realm: 'analog', q: 1, r: -1, title: 'Oscillators', blurb: 'Feedback that never settles: square, triangle and sine waves from an op-amp, two resistors and a capacitor.', requires: ['comparators'], phase: 7, challenges: [] },
  // PCB, opened by Measuring: the circuit leaves the breadboard.
  { id: 'first-lines', code: 'FLN', realm: 'pcb', q: -4, r: 2, title: 'First Lines', blurb: 'Your first printed circuit board, in a small KiCad-like editor: route copper tracks between pads, place parts yourself, meet surface-mount parts and the bottom layer.', requires: ['measuring'], phase: 6, challenges: ['fln-first', 'fln-place', 'fln-smd', 'fln-sides'] },
  { id: 'zones', code: 'ZON', realm: 'pcb', q: -3, r: 2, title: 'Zones', blurb: 'Copper pours: fill a zone with ground, keep it clear of other nets, and never cut the plane in two.', requires: ['first-lines'], phase: 6, challenges: ['zon-pour', 'zon-below', 'zon-slot'] },
  { id: 'pcb-layout', code: 'LAY', realm: 'pcb', q: -2, r: 2, title: 'PCB Layout', blurb: 'Turn a whole schematic into a board: footprints from the netlist, placement, track widths for the current, a chip and its decoupling capacitor.', requires: ['zones'], phase: 6, challenges: ['lay-wide', 'lay-fan', 'lay-blink'] },
  { id: 'adv-zones', code: 'AZ', realm: 'pcb', q: -2, r: 3, title: 'Advanced Zones', blurb: 'Pours the way KiCad does them: refill by hand before a stale pour shorts a track, several zones on one layer instead of power tracks, copper kept off the board edge, and ground on both sides.', requires: ['pcb-layout'], phase: 6, challenges: ['az-refill', 'az-planes', 'az-edge', 'az-both'] },
  { id: 'soldering', code: 'SLD', realm: 'pcb', q: -1, r: 2, title: 'Soldering', blurb: 'Build the board for real: a hot iron, solder that flows, and joints that hold.', requires: ['pcb-layout'], phase: 7, challenges: [] },
  // Radio & Electromagnetism, opened by Oscilloscope.
  { id: 'electromagnets', code: 'EM', realm: 'radio', q: -3, r: 0, title: 'Electromagnets', blurb: 'A current makes a magnet: coils that pull, motors that spin, and generators that turn it around.', requires: ['oscilloscope'], phase: 7, challenges: [] },
  { id: 'am-radio', code: 'RAD', realm: 'radio', q: -2, r: 0, title: 'Radio', blurb: 'An antenna, a tuned circuit and a diode: hear a station from thin air.', requires: ['electromagnets'], phase: 7, challenges: [] },
  // IoT, opened by Logic Gates: first a bare microcontroller, then boards built around one.
  { id: 'microcontroller', code: 'MCU', realm: 'iot', q: 0, r: -3, title: 'Microcontroller', blurb: 'Write code that blinks an LED.', requires: ['logic'], phase: 5, challenges: [] },
  { id: 'arduino', code: 'ARD', realm: 'iot', q: 0, r: -2, title: 'Arduino', blurb: 'An emulated Arduino: write code, blink an LED, read buttons, dim with PWM, talk over serial.', requires: ['microcontroller'], phase: 7, challenges: [] },
  { id: 'esp32', code: 'ESP', realm: 'iot', q: 0, r: -1, title: 'ESP32', blurb: 'A faster board with Wi-Fi and Bluetooth: put your circuit on the network.', requires: ['arduino'], phase: 7, challenges: [] },
];

/** Side hexes: [parent, slot, id, code, title, blurb, challenges]. Slots are chosen so no two share a gap or sit on a trace. */
const SIDES: [string, number, string, string, string, string, string[]?][] = [
  ['first-light', 1, 'led-colours', 'FL-1', 'LED Colours', 'Red, yellow, green and blue LEDs need different voltages: on 5 V, pick a resistor for each.', ['lc-rainbow', 'lc-traffic']],
  ['first-light', 2, 'rgb-led', 'FL-2', 'RGB LED', 'Three LEDs in one package: mix any colour.', ['rgb-white', 'rgb-mix']],
  ['measuring', 5, 'continuity', 'ME-1', 'Continuity', 'Beep out broken wires and find hidden shorts.', ['ct-broken-wire', 'ct-hidden-short']],
  ['measuring', 3, 'power', 'ME-2', 'Power', 'Volts times amps: how many watts does each part turn into heat?', ['pw-heat', 'pw-share']],
  ['series-parallel', 0, 'kirchhoff', 'SP-1', 'Kirchhoff', 'Currents into a node equal currents out; voltages round a loop add to zero.', ['kc-node', 'kc-loop']],
  ['series-parallel', 4, 'e-series', 'SP-2', 'E-Series', 'Why resistors come in 10, 12, 15, 18, 22… and how to build the values in between.', ['es-build', 'es-led']],
  ['switches', 1, 'changeover', 'SW-1', 'Change-over', 'Switches with three legs: choose between two circuits, or a two-way staircase light.', ['co-choose', 'co-stairs']],
  ['switches', 2, 'relays', 'SW-2', 'Relays', 'A switch flipped by an electromagnet: click, then make it hold itself.', ['rl-click', 'rl-latch']],
  ['divider', 5, 'light-sensor', 'VD-1', 'Light Sensor', 'A light-dependent resistor in a divider: voltage that follows the light.', ['ls-dark', 'ls-dusk']],
  ['divider', 3, 'loading', 'VD-2', 'Loading', 'Why a divider’s voltage sags when you connect something to it.', ['ld-sag', 'ld-stiff']],
  ['va-curves', 0, 'lamp-curve', 'VA-1', 'Lamp Curve', 'A light bulb is not a resistor: its resistance rises as it heats up.', ['lp-curve', 'lp-pair']],
  ['va-curves', 4, 'load-line', 'VA-2', 'Load Line', 'Find the operating point where a part’s curve meets the circuit’s line.', ['ll-meet', 'll-pick']],
  ['diodes', 0, 'zener', 'DI-1', 'Zener', 'A diode that breaks down on purpose: a simple voltage regulator.', ['zn-reg', 'zn-load']],
  ['diodes', 1, 'diode-logic', 'DI-2', 'Diode Logic', 'Gates without transistors: diodes and a resistor make AND.', ['dl-and']],
  ['rectifiers', 1, 'bridge', 'RE-1', 'Bridge', 'Four diodes turn both halves of AC into DC, and any battery the right way round.', ['br-full', 'br-polarity']],
  ['rectifiers', 2, 'bench-supply', 'RE-2', 'Bench Supply', 'Bridge, capacitor and zener: a steady 5.1 V from AC.', ['bs-five']],
  ['rectifiers', 3, 'doubler', 'RE-3', 'Voltage Doubler', 'Two diodes and two capacitors stack up twice the peak.'],
  ['op-amps', 0, 'rail-to-rail', 'OPA-1', 'Rail to Rail', 'How close the output gets to the supply rails, and why single-supply op-amps care.'],
  ['op-amps', 3, 'opamp-specs', 'OPA-2', 'Datasheet Specs', 'Offset voltage, bias current, slew rate: what the numbers in an op-amp datasheet mean.'],
  ['comparators', 0, 'hysteresis', 'CMP-1', 'Hysteresis', 'The Schmitt trigger: two thresholds, so a slow or noisy input switches cleanly once.'],
  ['comparators', 1, 'window-comparator', 'CMP-2', 'Window Comparator', 'Two comparators: is the voltage inside the window, too low or too high?'],
  ['amplifiers', 0, 'follower', 'AMP-1', 'Voltage Follower', 'Gain of one, yet so useful: a buffer that copies a voltage without loading it.'],
  ['amplifiers', 1, 'gain-bandwidth', 'AMP-2', 'Gain-Bandwidth', 'More gain, less bandwidth: why an amplifier runs out of speed.'],
  ['op-amp-maths', 0, 'integrator', 'MTH-1', 'Integrator', 'A capacitor in the feedback: the output ramps for as long as the input stays.'],
  ['op-amp-maths', 1, 'difference-amp', 'MTH-2', 'Difference Amplifier', 'Subtract one voltage from another, and reject what both have in common.'],
  ['active-filters', 0, 'sallen-key', 'AF-1', 'Sallen-Key', 'The classic two-pole active low-pass and high-pass filter.'],
  ['active-filters', 1, 'band-pass', 'AF-2', 'Band-Pass', 'Let one band of frequencies through: a tone picker.'],
  ['oscillators', 0, 'relaxation', 'WAV-1', 'Square & Triangle', 'A Schmitt trigger and an integrator in a loop: a function generator.'],
  ['oscillators', 1, 'wien-bridge', 'WAV-2', 'Wien Bridge', 'A sine wave from feedback that is just strong enough, and how to keep it that way.'],
  ['regulators', 0, 'adjustable', 'REG-1', 'LM317', 'The adjustable regulator: two resistors set any voltage from 1.25 V up.', ['adj-set', 'adj-knob']],
  ['regulators', 2, 'reg-heat', 'REG-2', 'Heat', 'Where the extra volts go: watts, heatsinks, thermal shutdown and efficiency.', ['heat-sink', 'heat-watts']],
  ['diodes', 2, 'flyback', 'DI-3', 'Flyback', 'Catch a relay coil’s kick on the scope, then tame it with one diode.', ['fb-kick']],
  ['rlc', 0, 'cap-types', 'RLC-1', 'Cap Types', 'Ceramic, film, electrolytic: which one where, and the voltage each one stands.', ['ct-rating']],
  ['rlc', 1, 'smd-codes', 'RLC-2', 'SMD Codes', 'Read the tiny printed codes on surface-mount resistors.', ['smd-three', 'smd-four']],
  ['rlc', 5, 'coils', 'RLC-3', 'Coils', 'Inductors resist changes in current, and store energy in a magnetic field.', ['cl-dc', 'cl-boost']],
  ['filters', 0, 'bode', 'FI-1', 'Bode Plot', 'Draw how a filter treats every frequency.'],
  ['filters', 1, 'resonance', 'FI-2', 'Resonance', 'An LC circuit that rings at one frequency.'],
  ['transistors', 1, 'darlington', 'TR-1', 'Darlington', 'Two transistors, one huge gain.'],
  ['transistors', 5, 'motor-driver', 'TR-2', 'Motor Driver', 'Switch a motor on and off safely.'],
  ['logic', 0, 'flip-flops', 'LG-1', 'Flip-Flops', 'Logic that remembers: the first bit of memory.', ['ff-latch', 'ff-alarm']],
  ['logic', 2, 'timer-555', 'LG-2', '555 Timer', 'The famous chip that blinks, beeps and times.', ['nt-blink', 'nt-oneshot']],
  ['pnp', 0, 'high-side', 'PNP-1', 'High-Side Switch', 'Switch the + side of a load, so the load keeps its ground.'],
  ['pnp', 2, 'push-pull', 'PNP-2', 'Push-Pull', 'An NPN and a PNP back to back drive a line hard both up and down.'],
  ['pnp', 1, 'current-mirror', 'PNP-3', 'Current Mirror', 'Two matched transistors copy a current from one branch into another.'],
  ['fet', 5, 'logic-level', 'FET-1', 'Logic-Level', 'Which MOSFETs turn fully on from a 3.3 V or 5 V microcontroller pin.'],
  ['fet', 1, 'h-bridge', 'FET-2', 'H-Bridge', 'Four switches spin a motor either way.'],
  ['fet', 4, 'jfet', 'FET-3', 'JFET', 'The other unipolar transistor: normally on, pinched off by its gate.'],
  ['zones', 4, 'thermal-relief', 'ZON-1', 'Thermal Relief', 'Spokes instead of solid copper, so a pad in a pour can still be soldered.', ['thr-solid', 'thr-starved']],
  ['zones', 1, 'stitching', 'ZON-2', 'Stitching Vias', 'Dead copper islands, and vias that sew the pours of both layers into one ground.', ['sti-island', 'sti-both']],
  ['transformers', 0, 'turns-ratio', 'TF-1', 'Turns Ratio', 'Twice the turns, twice the volts: the windings set what comes out.'],
  ['transformers', 1, 'isolation', 'TF-2', 'Isolation', 'Why nothing on the low side touches the mains: safety by a gap in the copper.'],
  ['microcontroller', 0, 'pwm', 'MCU-1', 'PWM', 'Dim an LED by switching it fast.'],
  ['microcontroller', 1, 'serial', 'MCU-2', 'Serial', 'Talk to your computer over a serial line.'],
];

/**
 * Test diamonds: [parent, edge]. Code PARENT-T, e.g. FL-T. They sit halfway along an edge of
 * their parent that carries no trace, since the gaps are taken by side hexes.
 */
const QUIZZES: [string, number][] = [
  ['first-light', 4],
  ['measuring', 4],
  ['series-parallel', 1],
  ['switches', 3],
  ['diodes', 0],
  ['rectifiers', 1],
  ['rlc', 5],
  ['transistors', 3],
  ['logic', 5],
  ['switch-logic', 2],
  ['transformers', 1],
  ['first-lines', 1],
  ['zones', 5],
  ['pcb-layout', 5],
  ['adv-zones', 0],
  ['oscilloscope', 2],
  ['divider', 0],
  ['va-curves', 5],
  ['regulators', 4],
  ['op-amps', 0],
  ['comparators', 0],
  ['amplifiers', 0],
  ['op-amp-maths', 0],
  ['active-filters', 0],
  ['oscillators', 0],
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
      title: 'Test',
      blurb: `Show what you learned in ${p.title}: a few questions, some with a calculation, different every try. All right, and the diamond is yours.`,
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

/**
 * `open`: its gate is mastered (Basic Electronics always is). `locked`: its gate hex is on the map
 * but not mastered yet, so the big hex shows, waiting. `hidden`: not even the gate is in sight.
 */
export type RealmStatus = 'open' | 'locked' | 'hidden';

export function realmStatus(realm: RealmDef, mastered: (id: string) => boolean, revealAll = false): RealmStatus {
  if (revealAll || !realm.gate || mastered(realm.gate)) return 'open';
  const st = hexStatus(HEXES.find((x) => x.id === realm.gate)!, mastered);
  return st === 'hidden' || st === 'fog' ? 'hidden' : 'locked';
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
  if (realmStatus(realmOf(hex), mastered) !== 'open') return 'hidden';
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
 * of a mastered hex counts as done (dev mode can master a hex without playing it).
 */
export function completion(mastered: (id: string) => boolean, completed: (challengeId: string) => boolean): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const hex of HEXES) {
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
  // An off-shoot sits around its parent, wherever the parent is now (dev mode's map editor moves it).
  const base = hex.parent ? HEXES.find((x) => x.id === hex.parent)! : hex;
  const c = cellCenter(realmOf(hex), base.q, base.r);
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

/** Distance between the centres of two neighbouring main hexes. */
export const GRID_STEP = HEX_SIZE * SPREAD * Math.sqrt(3);

/** Where the main hex at (q, r) of a world sits. */
export function cellCenter(realm: RealmDef, q: number, r: number): { x: number; y: number } {
  const o = realmOrigin(realm);
  return { x: o.x + HEX_SIZE * SPREAD * Math.sqrt(3) * (q + r / 2), y: o.y + HEX_SIZE * SPREAD * 1.5 * r };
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
  basicFrame = null;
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

/** Room between the outermost hex of Basic Electronics and the edge of its big hex (the title sits there). */
const REALM_MARGIN = 150;
/** Gap between two big hexes. */
const REALM_GAP = 48;

/**
 * How far a point is from the centre in a pointy-top hex's own measure: it lies inside a hex of
 * circumradius R exactly when this is at most R.
 */
function hexNorm(x: number, y: number): number {
  return Math.max((Math.abs(x) * 2) / Math.sqrt(3), Math.abs(x) / Math.sqrt(3) + Math.abs(y));
}

let basicFrame: { center: { x: number; y: number }; radius: number } | null = null;

/** The big hex of Basic Electronics: centred on its hexes, just big enough for all of them. */
function basicRealmFrame(): { center: { x: number; y: number }; radius: number } {
  if (basicFrame) return basicFrame;
  const mine = HEXES.filter((x) => realmOf(x).id === 'basic');
  const cs = mine.map((x) => ({ c: hexCenter(x), r: hexRadius(x) }));
  const center = {
    x: (Math.min(...cs.map((p) => p.c.x - p.r)) + Math.max(...cs.map((p) => p.c.x + p.r))) / 2,
    y: (Math.min(...cs.map((p) => p.c.y - p.r)) + Math.max(...cs.map((p) => p.c.y + p.r))) / 2,
  };
  const radius = Math.max(...cs.map((p) => hexNorm(p.c.x - center.x, p.c.y - center.y) + p.r)) + REALM_MARGIN;
  basicFrame = { center, radius };
  return basicFrame;
}

/** Circumradius of every big hex: all are as big as Basic Electronics. */
export function realmRadius(): number {
  return basicRealmFrame().radius;
}

/** The middle of a world's big hex. */
export function realmCenter(realm: RealmDef): { x: number; y: number } {
  const { center, radius } = basicRealmFrame();
  if (realm.dir === undefined) return center;
  // Pointy-top big hexes touch across their flat sides, which face 0°, 60°, … 300°.
  const a = (Math.PI / 180) * 60 * realm.dir;
  const d = radius * Math.sqrt(3) + REALM_GAP;
  return { x: center.x + d * Math.cos(a), y: center.y + d * Math.sin(a) };
}

/** Where q = r = 0 of a world's grid lies: the original grid for Basic Electronics, the middle for the others. */
function realmOrigin(realm: RealmDef): { x: number; y: number } {
  return realm.dir === undefined ? { x: 0, y: 0 } : realmCenter(realm);
}
