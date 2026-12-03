import type { MeterState } from '../circuit/meter';
import type { Battery, Circuit, Part } from '../circuit/types';
import { LED_MODEL, simulate, type MeterReading, type SimResult } from '../sim/analyze';
import { formatAmps, formatOhms, formatWatts } from '../ui/format';

export type ToolItem = { kind: 'resistor'; ohms: number; unmarked?: string } | { kind: 'led' } | { kind: 'switch' } | { kind: 'button' };

/** Everything a goal or hint can look at. */
export interface GoalCtx {
  sim: SimResult;
  circuit: Circuit;
  meter: MeterState | null;
  reading: MeterReading | null;
  /** Parts burnt since the challenge was (re)started. */
  burntCount: number;
}

export interface Goal {
  id: string;
  label: string;
  /** Once met, stays met (for things measured one after another). */
  latch?: boolean;
  met(ctx: GoalCtx): boolean;
}

export interface KnowledgeCard {
  title: string;
  /** Trusted static markup. */
  html: string;
}

export type HintLevel = 'info' | 'good' | 'warn' | 'bad';
export interface Hint {
  level: HintLevel;
  text: string;
}

export interface ChallengeDef {
  id: string;
  title: string;
  brief: string;
  /** Shown when the player first opens this challenge. */
  intro?: { kicker: string; headline: string; body: string; tools: string[]; knowledge: string[] };
  success: string;
  battery: Battery;
  /** Parts already on the board when the challenge starts. */
  initial?: Part[];
  /** Whether the multimeter is on the desk. */
  meter?: boolean;
  toolbox: ToolItem[];
  goals: Goal[];
  knowledge: KnowledgeCard[];
  hint(ctx: GoalCtx): Hint;
}

const BATTERY: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };

const leds = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'led');
const resistors = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'resistor');
const ohmsText = (p: Part): string => (p.unmarked ? `unmarked ${p.unmarked}` : formatOhms(p.ohms ?? 0));

/** The LED circuit from First Light, prebuilt: + rail → R1 → D1 → − rail. */
function ledLoop(withReturnWire: boolean): Part[] {
  const parts: Part[] = [
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp8', 'j8'], color: '#C9281C' },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h8', 'h12'], ohms: 470 },
    { id: 'd1', kind: 'led', label: 'D1', legs: ['f12', 'f13'] },
  ];
  if (withReturnWire) parts.push({ id: 'w2', kind: 'wire', label: 'W2', legs: ['j13', 'bn13'], color: '#1F1F1F' });
  return parts;
}

/** Whether the probes touch exactly the two nets of a part (in either order). */
function probesAcross(ctx: GoalCtx, part: Part | undefined): boolean {
  const r = ctx.reading;
  if (!part || !r || !r.redNet || !r.blackNet) return false;
  const nl = ctx.sim.netlist;
  const a = nl.netOfHole(part.legs[0]);
  const b = nl.netOfHole(part.legs[1]);
  return a !== b && ((r.redNet === a && r.blackNet === b) || (r.redNet === b && r.blackNet === a));
}

const ledLit = (ctx: GoalCtx): boolean => leds(ctx.circuit).some((p) => ['lit', 'hot'].includes(ctx.sim.led.get(p.id) ?? ''));
const ledSafe = (ctx: GoalCtx): boolean =>
  leds(ctx.circuit).some((p) => ctx.sim.led.get(p.id) === 'lit') && !leds(ctx.circuit).some((p) => ctx.sim.led.get(p.id) === 'hot');

/** Problems with the meter itself, which matter more than anything else. */
function meterTrouble(ctx: GoalCtx): Hint | null {
  const r = ctx.reading;
  if (!r) return null;
  if (r.status === 'FUSE') {
    return {
      level: 'bad',
      text: 'Pop! The meter’s fuse blew. In mA mode the meter is almost a plain wire, so it must go in series, never across a battery or a part. Turn the dial to OFF to fit the spare fuse.',
    };
  }
  if (r.status === 'Err') {
    return { level: 'warn', text: 'Err: there is a voltage across the probes. Resistance can only be measured on parts that are not powered: put the resistor somewhere on its own.' };
  }
  return null;
}

/** Feedback on an LED circuit: burnt parts, shorts, polarity, brightness. */
function circuitHint(ctx: GoalCtx): Hint {
  const { sim, circuit: c } = ctx;
  const all = leds(c);
  if (sim.short) {
    return { level: 'bad', text: 'Short circuit! Current runs from + to − with nothing to limit it, and the battery is heating up. Remove the part or wire causing it.' };
  }
  if (sim.newlyBurnt.length > 0) {
    const part = c.parts.find((p) => p.id === sim.newlyBurnt[0]);
    if (part?.kind === 'resistor') return { level: 'bad', text: `Pfff! ${part.label} burned out: far more than its ¼ W went through it. Remove it.` };
    return { level: 'bad', text: 'Pop! Too much current burned the LED out. Remove it (select it, then Delete) and try a bigger resistor.' };
  }
  const burnt = c.parts.find((p) => p.burnt);
  if (burnt) {
    return { level: 'warn', text: `${burnt.label} is burnt out and will never work again. Remove it (select it, then Delete) and place a fresh one.` };
  }
  const hotR = c.parts.find((p) => sim.hotResistors.has(p.id));
  if (hotR) {
    return { level: 'warn', text: `${hotR.label} is getting hot (${formatWatts(sim.resistorPower.get(hotR.id) ?? 0)}; a small resistor handles ¼ W). Too much current is flowing through it.` };
  }
  if (all.length === 0) {
    return { level: 'info', text: 'Drag an LED from the parts bin onto the breadboard. Tap a part to drop it in a free spot.' };
  }
  const statuses = all.map((p) => sim.led.get(p.id));
  if (statuses.includes('lit') && !statuses.includes('hot')) {
    const lit = all.find((p) => sim.led.get(p.id) === 'lit')!;
    return { level: 'good', text: `${lit.label} glows at a safe ${formatAmps(sim.current.get(lit.id) ?? 0)}. Nicely done!` };
  }
  if (statuses.includes('hot')) {
    const hot = all.find((p) => sim.led.get(p.id) === 'hot')!;
    return { level: 'warn', text: `${hot.label} is very bright at ${formatAmps(sim.current.get(hot.id) ?? 0)}: over 20 mA it wears out fast. Use a bigger resistor.` };
  }
  if (statuses.includes('dim')) {
    return { level: 'info', text: `The LED barely glows (under ${formatAmps(LED_MODEL.litA)}). The resistor lets too little current through: try a smaller one.` };
  }
  if (statuses.includes('shorted')) {
    return { level: 'warn', text: 'Both LED legs are in the same connected strip, so current goes around it. Put the legs in different columns.' };
  }
  if (statuses.includes('reversed')) {
    return { level: 'warn', text: 'The LED is in backwards: its + leg (anode) must face the battery +. Select it and press Flip.' };
  }
  if (resistors(c).length === 0) {
    return { level: 'info', text: 'An LED straight on 9 V would burn out instantly. Add a resistor in series to limit the current.' };
  }
  return { level: 'info', text: 'No current flows yet. Close the loop: battery + → resistor → LED (+ leg first) → battery −. Drag from hole to hole to add wires.' };
}

// ====================================================================== First Light

export const FIRST_LIGHT: ChallengeDef = {
  id: 'first-light-led',
  title: 'Light the LED without burning it',
  brief: 'A red LED needs about 2 V and at most 20 mA. Build a loop from the battery through a resistor and the LED, and pick a resistor that keeps it safe.',
  intro: {
    kicker: 'New hex',
    headline: 'First Light',
    body: 'Every electronic gadget starts the same way: a power source, a path for the current, and something that uses it. Your first job is to make an LED glow, without letting it burn out.',
    tools: ['9 V battery (already wired to the bottom rails)', 'Resistors: 100 Ω to 10 kΩ', 'Red LEDs', 'Jumper wires'],
    knowledge: ['How a breadboard connects holes', 'LED polarity', "Ohm's law"],
  },
  success: 'Your LED glows safely: the resistor limits the current, exactly as Ohm’s law predicts.',
  battery: BATTERY,
  toolbox: [
    { kind: 'led' },
    { kind: 'resistor', ohms: 100 },
    { kind: 'resistor', ohms: 220 },
    { kind: 'resistor', ohms: 330 },
    { kind: 'resistor', ohms: 470 },
    { kind: 'resistor', ohms: 1000 },
    { kind: 'resistor', ohms: 10000 },
  ],
  goals: [
    { id: 'lit', label: 'The LED is lit', met: ledLit },
    { id: 'safe', label: 'LED current at most 20 mA', met: ledSafe },
    { id: 'noshort', label: 'No short circuit', met: (ctx) => !ctx.sim.short },
    { id: 'noburnt', label: 'No burnt parts on the board', met: (ctx) => !ctx.circuit.parts.some((p) => p.burnt) },
  ],
  knowledge: [
    {
      title: 'The breadboard',
      html: '<p>Inside, metal strips join the holes: each column of <b>a–e</b> is one strip, each column of <b>f–j</b> another. The long <b>+</b> and <b>−</b> rails run the whole length.</p><p>Hover over or tap a hole to see what it is connected to.</p>',
    },
    {
      title: 'LED polarity',
      html: '<p>An LED only lets current flow one way: from the <b>anode (+, long leg)</b> to the <b>cathode (−, flat side of the rim)</b>.</p><p>Put it in backwards and it stays dark. Select it and press <b>Flip</b> to turn it around.</p>',
    },
    {
      title: "Ohm's law",
      html: '<p class="formula">I = (V<sub>battery</sub> − V<sub>LED</sub>) / R</p><p>The resistor takes up the voltage the LED does not need. Bigger R means less current.</p><p>Example: (9 V − 2 V) / 1 kΩ = 7 mA.</p>',
    },
    {
      title: 'Resistor colours',
      html: '<p>Bands 1 and 2 are digits, band 3 is the number of zeros, gold is ±5 %.</p><p class="code-table"><span><i style="background:#1B1B1B"></i>0</span><span><i style="background:#6B3A1E"></i>1</span><span><i style="background:#C62B1F"></i>2</span><span><i style="background:#E8761C"></i>3</span><span><i style="background:#E3B81E"></i>4</span><span><i style="background:#2E8B3A"></i>5</span><span><i style="background:#2856C4"></i>6</span><span><i style="background:#7A3FA8"></i>7</span><span><i style="background:#8C8C8C"></i>8</span><span><i style="background:#F2F2F2"></i>9</span></p><p>Yellow-violet-brown = 4, 7, one zero = 470 Ω.</p>',
    },
  ],
  hint: circuitHint,
};

// ====================================================================== Measuring

const MULTIMETER_CARD: KnowledgeCard = {
  title: 'The multimeter',
  html: '<p>Click the dial to choose what to measure: <b>V⎓</b> voltage, <b>Ω</b> resistance, <b>mA</b> current, or <b>OFF</b>.</p><p>Drag the probe tips into breadboard holes. A probe in a hole touches whatever is in that strip.</p>',
};

export const MEASURE_BATTERY: ChallengeDef = {
  id: 'measure-battery',
  title: 'Check the battery',
  brief: 'Before building anything, check the supply. Set the dial to V⎓, put the red probe on the + rail and the black probe on the − rail, and read the voltage.',
  intro: {
    kicker: 'New hex',
    headline: 'Measuring',
    body: 'You can’t see electricity, but a multimeter can. This pocket meter has four dial positions: OFF, V⎓ for voltage, Ω for resistance and mA for current. Drag its red and black probes into the breadboard to measure.',
    tools: ['Pocket multimeter: V⎓, Ω, mA'],
    knowledge: ['Measuring voltage', 'Probe polarity', 'Voltage drops', 'Measuring current', 'Measuring resistance'],
  },
  success: 'Nine volts: a healthy battery. Voltage is always measured between two points, here the + and − rails.',
  battery: BATTERY,
  meter: true,
  toolbox: [],
  goals: [
    { id: 'dial', label: 'Dial set to V⎓ (DC volts)', latch: true, met: (ctx) => ctx.meter?.mode === 'V' },
    {
      id: 'probes',
      label: 'Red probe on +, black probe on −',
      latch: true,
      met: (ctx) => ctx.reading?.redNet === ctx.sim.netlist.plus && ctx.reading?.blackNet === ctx.sim.netlist.minus,
    },
    { id: 'read', label: 'The meter shows about 9 V', latch: true, met: (ctx) => ctx.meter?.mode === 'V' && (ctx.reading?.value ?? 0) > 8.5 },
  ],
  knowledge: [
    MULTIMETER_CARD,
    {
      title: 'Voltage',
      html: '<p>Voltage is a <b>difference</b> between two points, like the height difference between two steps.</p><p>The <b>black</b> probe is the reference (0 V); the meter shows how much higher the <b>red</b> probe is.</p>',
    },
    {
      title: 'Probe polarity',
      html: '<p>Swap the probes and the meter shows the same number with a <b>minus</b> sign: the red point is now lower than the black one.</p><p>Nothing breaks: in V⎓ mode the meter only listens.</p>',
    },
  ],
  hint(ctx) {
    const m = ctx.meter!;
    const r = ctx.reading!;
    if (m.mode === 'off') return { level: 'info', text: 'The meter is off. Click V⎓ on its dial.' };
    if (m.mode !== 'V') return { level: 'info', text: 'For voltage, the dial must point to V⎓. Click V⎓ on the dial.' };
    if (!r.redNet || !r.blackNet) return { level: 'info', text: 'Drag the probe tips into the breadboard: red into a hole on the + rail (red line), black into the − rail (blue line).' };
    if ((r.value ?? 0) < -8.5) return { level: 'warn', text: 'Minus 9 V? The probes are swapped: the red one belongs on +, the black one on −.' };
    if ((r.value ?? 0) > 8.5) return { level: 'good', text: `${r.text} V: a fresh 9 V battery.` };
    return { level: 'info', text: 'Both probes are in, but not across the battery. Red on the + rail, black on the − rail.' };
  },
};

export const MEASURE_DROPS: ChallengeDef = {
  id: 'measure-drops',
  title: 'Where does the voltage go?',
  brief: 'Your LED circuit is already built and glowing. Measure the voltage across the LED, then across the resistor. Where do the 9 volts go?',
  success: 'About 2 V across the LED and 7 V across the resistor: together they make the battery’s 9 V. Around any loop, the voltages add up.',
  battery: BATTERY,
  initial: ledLoop(true),
  meter: true,
  toolbox: [],
  goals: [
    {
      id: 'led',
      label: 'Measure across the LED (about 2 V)',
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'V' && probesAcross(ctx, leds(ctx.circuit)[0]) && Math.abs(ctx.reading?.value ?? 0) > 1.5,
    },
    {
      id: 'res',
      label: 'Measure across the resistor (about 7 V)',
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'V' && probesAcross(ctx, resistors(ctx.circuit)[0]) && Math.abs(ctx.reading?.value ?? 0) > 5,
    },
  ],
  knowledge: [
    {
      title: 'Measuring across a part',
      html: '<p>Put one probe on each side of the part: on a breadboard, any hole in the same strip as a leg will do.</p><p>The meter sits <b>beside</b> the part (in parallel), so the circuit keeps working.</p>',
    },
    {
      title: 'Voltage drops',
      html: '<p>Each part in a loop takes a share of the battery voltage. The shares always <b>add up</b> to the supply:</p><p class="formula">9 V = V<sub>LED</sub> + V<sub>R</sub></p><p>This is Kirchhoff’s voltage law.</p>',
    },
    {
      title: 'Why about 2 V?',
      html: '<p>A red LED holds roughly <b>2 V</b> across itself whatever the current. The resistor takes whatever is left over, which is why it decides the current.</p>',
    },
    MULTIMETER_CARD,
  ],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    const m = ctx.meter!;
    const r = ctx.reading!;
    const led = leds(ctx.circuit)[0];
    const res = resistors(ctx.circuit)[0];
    if (!led || !res || !ledLit(ctx)) return { level: 'warn', text: 'The LED circuit is not working any more. Press Reset to rebuild it.' };
    if (m.mode !== 'V') return { level: 'info', text: 'Set the dial to V⎓ to measure voltage.' };
    if (probesAcross(ctx, led)) return { level: 'good', text: `${r.text} V across the LED. Now measure across the resistor.` };
    if (probesAcross(ctx, res)) return { level: 'good', text: `${r.text} V across the resistor. Add the LED’s share: do they make 9 V?` };
    return { level: 'info', text: 'Put one probe in a hole of each LED leg’s strip (the two columns under the LED). Then do the same for the resistor.' };
  },
};

export const MEASURE_CURRENT: ChallengeDef = {
  id: 'measure-current',
  title: 'Count the current',
  brief: 'Current is measured through a part, so the meter must become part of the loop. The return wire is missing: set the dial to mA and let the current flow through the meter instead.',
  success: 'The meter counted the current flowing round the loop. In a single loop, it is the same everywhere: in the resistor, the LED and the meter.',
  battery: BATTERY,
  initial: ledLoop(false),
  meter: true,
  toolbox: [],
  goals: [
    { id: 'dial', label: 'Dial set to mA', latch: true, met: (ctx) => ctx.meter?.mode === 'mA' && ctx.reading?.status === 'ok' },
    { id: 'series', label: 'The LED lights through the meter', latch: true, met: (ctx) => ctx.meter?.mode === 'mA' && ledLit(ctx) && Math.abs(ctx.reading?.value ?? 0) > 1e-3 },
    { id: 'positive', label: 'A positive reading: current enters at red', latch: true, met: (ctx) => ctx.meter?.mode === 'mA' && ledLit(ctx) && (ctx.reading?.value ?? 0) > 1e-3 },
  ],
  knowledge: [
    {
      title: 'Current flows through',
      html: '<p>To count current, it has to pass <b>through</b> the meter: open the loop and let the meter close it. This is called <b>in series</b>.</p>',
    },
    {
      title: 'Never across a battery',
      html: '<p>In mA mode the meter is almost a plain wire. Across a battery or a part, it makes a short circuit and its <b>fuse</b> blows to protect it.</p>',
    },
    {
      title: 'Same everywhere',
      html: '<p>In a single loop there is nowhere else for the current to go, so it is the <b>same</b> in every part: battery, resistor, LED and meter.</p>',
    },
    MULTIMETER_CARD,
  ],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    const m = ctx.meter!;
    const r = ctx.reading!;
    if (ctx.circuit.parts.some((p) => p.burnt) || ctx.sim.short) return circuitHint(ctx);
    if (m.mode !== 'mA') return { level: 'info', text: 'Set the dial to mA to measure current.' };
    if (ledLit(ctx) && (r.value ?? 0) < -1e-3) return { level: 'warn', text: 'A minus sign: the current enters through the black probe. Swap the probes.' };
    if (ledLit(ctx) && (r.value ?? 0) > 1e-3) return { level: 'good', text: `${r.text} mA flows round the loop, through the meter too.` };
    if (ledLit(ctx)) return { level: 'warn', text: 'The LED is lit but not through the meter. Remove the extra wire and let the meter close the loop.' };
    return { level: 'info', text: 'Close the gap with the meter: red probe in the lower strip of column 13 (the LED’s − leg), black probe on the − rail.' };
  },
};

export const MYSTERY_RESISTORS: ChallengeDef = {
  id: 'mystery-resistors',
  title: 'Mystery resistors',
  brief: 'Three resistors with worn-off colour bands. One keeps the LED safe, one makes it barely glow, one burns it out. Measure them with Ω first, then light the LED without burning anything.',
  success: 'Measured, calculated, built: no guessing and no smoke. That is how engineers work.',
  battery: BATTERY,
  meter: true,
  toolbox: [
    { kind: 'led' },
    { kind: 'resistor', ohms: 68, unmarked: 'A' },
    { kind: 'resistor', ohms: 680, unmarked: 'B' },
    { kind: 'resistor', ohms: 68000, unmarked: 'C' },
  ],
  goals: [
    {
      id: 'measured',
      label: 'Measure a resistor with Ω',
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'ohm' && ctx.reading?.status === 'ok' && resistors(ctx.circuit).some((p) => probesAcross(ctx, p)),
    },
    { id: 'lit', label: 'The LED is lit', met: ledLit },
    { id: 'safe', label: 'LED current at most 20 mA', met: ledSafe },
    { id: 'noburn', label: 'Nothing burned out in this attempt', met: (ctx) => ctx.burntCount === 0 },
  ],
  knowledge: [
    {
      title: 'Measuring resistance',
      html: '<p>Set the dial to <b>Ω</b> and touch one probe to each leg. The meter pushes a tiny current through and works out the resistance.</p><p>Only on parts with <b>no power</b> on them: put the resistor on the board by itself.</p>',
    },
    {
      title: 'OL and Err',
      html: '<p><b>OL</b> (over limit): nothing connects the probes, like an open switch.</p><p><b>Err</b>: there is voltage across the probes, so the reading would be wrong.</p>',
    },
    {
      title: 'Pick the right one',
      html: '<p class="formula">I = (9 V − 2 V) / R</p><p>Aim for 5–20 mA: R between about 350 Ω and 1.4 kΩ.</p>',
    },
    MULTIMETER_CARD,
  ],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    if (ctx.burntCount > 0 && !ctx.sim.newlyBurnt.length) {
      return { level: 'warn', text: 'Something burned out in this attempt. Press Reset to start fresh, and measure before you build.' };
    }
    const r = ctx.reading!;
    if (ctx.meter?.mode === 'ohm') {
      const measured = resistors(ctx.circuit).find((p) => probesAcross(ctx, p));
      if (measured && r.status === 'ok') {
        return { level: 'good', text: `${measured.label} (${ohmsText(measured)}) reads ${r.text} ${r.unit}. With it, the LED would get about (9 − 2) V / R.` };
      }
      if (r.status === 'OL' && r.redNet && r.blackNet) return { level: 'info', text: 'OL: nothing connects the probes. Put them on the two legs (the two strips) of one resistor.' };
    }
    if (ledLit(ctx) || ctx.sim.newlyBurnt.length || ctx.sim.short || ctx.circuit.parts.some((p) => p.burnt)) return circuitHint(ctx);
    if (resistors(ctx.circuit).length === 0) return { level: 'info', text: 'Put one of the unmarked resistors on the board by itself, set the dial to Ω and touch its legs with the probes.' };
    return { level: 'info', text: 'Measure each resistor with Ω (probes on its two legs), then build the LED loop with the right one.' };
  },
};

// ====================================================================== Series & Parallel

const noBurnt: Goal = { id: 'noburnt', label: 'No burnt parts on the board', met: (ctx) => !ctx.circuit.parts.some((p) => p.burnt) };
const ledCurrent = (ctx: GoalCtx, p: Part): number => ctx.sim.current.get(p.id) ?? 0;
const isLit = (ctx: GoalCtx, p: Part): boolean => ['lit', 'hot'].includes(ctx.sim.led.get(p.id) ?? '');
/** LEDs that are lit and within their 20 mA. */
const safeLeds = (ctx: GoalCtx): Part[] => leds(ctx.circuit).filter((p) => ctx.sim.led.get(p.id) === 'lit');
const anyHot = (ctx: GoalCtx): boolean => leds(ctx.circuit).some((p) => ctx.sim.led.get(p.id) === 'hot');

/** Feedback that matters in every challenge before anything specific: shorts, smoke, burnt parts. */
function troubleHint(ctx: GoalCtx): Hint | null {
  const h = circuitHint(ctx);
  if (ctx.sim.short || ctx.sim.newlyBurnt.length || ctx.circuit.parts.some((p) => p.burnt)) return h;
  if (ctx.circuit.parts.some((p) => ctx.sim.hotResistors.has(p.id))) return h;
  return null;
}

const SERIES_CARD: KnowledgeCard = {
  title: 'Resistors in series',
  html: '<p>One after another, the current must pass through <b>each</b> of them, so their resistances add up:</p><p class="formula">R = R<sub>1</sub> + R<sub>2</sub></p><p>Two 220 Ω in series act like one 440 Ω.</p>',
};
const PARALLEL_CARD: KnowledgeCard = {
  title: 'Resistors in parallel',
  html: '<p>Side by side (both legs in the same two strips), the current has <b>two paths</b>, so more of it flows:</p><p class="formula">1/R = 1/R<sub>1</sub> + 1/R<sub>2</sub></p><p>Two equal resistors in parallel make <b>half</b> the resistance: two 1 kΩ make 500 Ω.</p>',
};

export const SP_SERIES: ChallengeDef = {
  id: 'sp-series',
  title: 'Only 220 Ω on the shelf',
  brief: 'The parts bin has only 220 Ω resistors, and one alone lets about 32 mA through, which burns an LED. Find a way to light the LED safely anyway.',
  intro: {
    kicker: 'New hex',
    headline: 'Series & Parallel',
    body: 'Real projects rarely have exactly the part you need. Combine resistors to make new values, and run several LEDs from one battery, knowing where the current goes.',
    tools: ['Several resistors at once', 'More LEDs'],
    knowledge: ['Resistors in series', 'Resistors in parallel', 'LEDs in series', 'Currents add up'],
  },
  success: 'Two 220 Ω in series make 440 Ω: (9 V − 2 V) / 440 Ω ≈ 16 mA. In series, resistances add.',
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 220 }],
  goals: [
    { id: 'lit', label: 'The LED is lit', met: ledLit },
    { id: 'safe', label: 'LED current at most 20 mA', met: ledSafe },
    noBurnt,
  ],
  knowledge: [
    SERIES_CARD,
    {
      title: 'Same current',
      html: '<p>Parts in series share <b>one</b> current, like cars on a single-lane road: whatever passes the first resistor must pass the second one too.</p>',
    },
    PARALLEL_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (ctx.sim.newlyBurnt.length && resistors(ctx.circuit).length < 2) {
      return { level: 'bad', text: 'Pop! One 220 Ω lets about 32 mA through: too much. What if the current had to squeeze through two of them, one after another?' };
    }
    if (trouble) return trouble;
    const h = circuitHint(ctx);
    if (anyHot(ctx) && resistors(ctx.circuit).length >= 2) {
      return { level: 'warn', text: 'Still too bright. Are the resistors one after the other (in series)? Side by side they let even more current through.' };
    }
    return h;
  },
};

export const SP_PARALLEL: ChallengeDef = {
  id: 'sp-parallel',
  title: 'Brighter with 1 kΩ',
  brief: 'This time there is only 1 kΩ. One gives a weak 7 mA. Make the LED shine brighter, between 12 and 20 mA, using only 1 kΩ resistors.',
  success: 'Two 1 kΩ side by side make 500 Ω: about 14 mA. In parallel the current has two paths, so the total resistance drops.',
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'lit', label: 'The LED is lit', met: ledLit },
    { id: 'bright', label: 'LED current between 12 and 20 mA', met: (ctx) => safeLeds(ctx).some((p) => ledCurrent(ctx, p) >= 0.012) && !anyHot(ctx) },
    noBurnt,
  ],
  knowledge: [PARALLEL_CARD, SERIES_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const lit = safeLeds(ctx)[0];
    if (lit && !anyHot(ctx)) {
      const i = ledCurrent(ctx, lit);
      if (i >= 0.012) return { level: 'good', text: `${formatAmps(i)}: bright and safe.` };
      return {
        level: 'info',
        text: `${formatAmps(i)}: lit, but dim. More resistors in series would make it dimmer still. How else can two resistors be connected?`,
      };
    }
    if (anyHot(ctx)) return { level: 'warn', text: 'Too bright: three 1 kΩ in parallel make only 333 Ω. Take one out.' };
    return circuitHint(ctx);
  },
};

export const SP_LED_CHAIN: ChallengeDef = {
  id: 'sp-led-chain',
  title: 'Two LEDs, one resistor',
  brief: 'Light two LEDs with a single resistor, both within 20 mA. Hint: each red LED takes about 2 V of the 9.',
  success: 'In series both LEDs carry the same current, and each takes its 2 V: the resistor gets 9 − 2 − 2 = 5 V. With 330 Ω that is about 15 mA.',
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'two', label: 'Two LEDs lit', met: (ctx) => leds(ctx.circuit).filter((p) => isLit(ctx, p)).length >= 2 },
    { id: 'safe', label: 'Every LED at most 20 mA', met: (ctx) => safeLeds(ctx).length >= 2 && !anyHot(ctx) },
    { id: 'one', label: 'Only one resistor on the board', met: (ctx) => resistors(ctx.circuit).length === 1 },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'LEDs in series',
      html: '<p>Chain LEDs + to −, one after another: each takes about <b>2 V</b>, and the resistor takes the rest.</p><p class="formula">I = (9 V − 2 V − 2 V) / R</p>',
    },
    {
      title: 'Why not side by side?',
      html: '<p>Two LEDs in parallel on one resistor share its current, but real LEDs are never exactly alike: the one that conducts a bit more grabs most of it. Give each parallel LED its own resistor.</p>',
    },
    SERIES_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const n = resistors(ctx.circuit).length;
    const lit = leds(ctx.circuit).filter((p) => isLit(ctx, p));
    if (n > 1) return { level: 'info', text: `${n} resistors on the board: this time, use just one for both LEDs.` };
    if (lit.length >= 2 && anyHot(ctx)) return { level: 'warn', text: 'Both lit, but too bright: 5 V is left for the resistor. Which value gives at most 20 mA?' };
    if (lit.length >= 2) return { level: 'good', text: `Both LEDs glow at ${formatAmps(ledCurrent(ctx, lit[0]))}.` };
    if (lit.length === 1) return { level: 'info', text: 'One LED glows. Put the second one in the same loop, + leg towards the first LED’s − leg.' };
    return circuitHint(ctx);
  },
};

export const SP_THREE_LEDS: ChallengeDef = {
  id: 'sp-three-leds',
  title: 'Three lights, small battery',
  brief: 'Light three LEDs, each within 20 mA, while the battery supplies at most 30 mA in total. Currents in parallel branches add up.',
  success: 'Every branch draws its own current, and the battery supplies the sum. Gentle currents (or LEDs in series) keep the battery happy.',
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'three', label: 'Three LEDs lit', met: (ctx) => leds(ctx.circuit).filter((p) => isLit(ctx, p)).length >= 3 },
    { id: 'safe', label: 'Every LED at most 20 mA', met: (ctx) => safeLeds(ctx).length >= 3 && !anyHot(ctx) },
    { id: 'budget', label: 'Battery current at most 30 mA', met: (ctx) => ctx.sim.batteryCurrent <= 0.03 && safeLeds(ctx).length >= 3 },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'Currents add up',
      html: '<p>Where branches split, the current splits; where they join, it adds up again. The battery supplies the <b>sum</b> of all branches:</p><p class="formula">I<sub>battery</sub> = I<sub>1</sub> + I<sub>2</sub> + I<sub>3</sub></p><p>This is Kirchhoff’s current law.</p>',
    },
    {
      title: 'Battery budget',
      html: '<p>A 9 V battery holds roughly 500 mAh: at 30 mA it lasts about 16 hours, at 45 mA only 11.</p>',
    },
    PARALLEL_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const lit = leds(ctx.circuit).filter((p) => isLit(ctx, p));
    const total = formatAmps(Math.max(0, ctx.sim.batteryCurrent));
    if (anyHot(ctx)) return circuitHint(ctx);
    if (lit.length >= 3 && ctx.sim.batteryCurrent > 0.03) {
      return { level: 'warn', text: `All three glow, but the battery supplies ${total}. Each branch adds its share: make each one draw less.` };
    }
    if (lit.length >= 3) return { level: 'good', text: `Three LEDs on ${total} in total.` };
    if (lit.length > 0) return { level: 'info', text: `${lit.length} of 3 lit, battery current ${total}. Add the next one.` };
    return circuitHint(ctx);
  },
};

// ====================================================================== Switches

const controls = (c: Circuit): Part[] => c.parts.filter((p) => (p.kind === 'switch' || p.kind === 'button') && !p.burnt);

/** Whether some LED would be lit with the given switches and buttons closed (and all others open). */
function litWith(ctx: GoalCtx, closed: ReadonlySet<string>): boolean {
  const parts = ctx.circuit.parts.map((p) => (p.kind === 'switch' || p.kind === 'button' ? { ...p, closed: closed.has(p.id) } : p));
  const sim = simulate({ ...ctx.circuit, parts });
  return leds(ctx.circuit).some((p) => !sim.newlyBurnt.includes(p.id) && ['lit', 'hot'].includes(sim.led.get(p.id) ?? ''));
}

/** Whether the LED follows `rule` for every on/off combination of the board's switches and buttons. */
function obeys(ctx: GoalCtx, rule: (closed: boolean[]) => boolean): boolean {
  const cs = controls(ctx.circuit);
  if (cs.length === 0 || cs.length > 4) return false;
  for (let mask = 0; mask < 1 << cs.length; mask++) {
    const state = cs.map((_, i) => Boolean(mask & (1 << i)));
    const closed = new Set(cs.filter((_, i) => state[i]).map((p) => p.id));
    if (litWith(ctx, closed) !== rule(state)) return false;
  }
  return true;
}

const SWITCH_CARD: KnowledgeCard = {
  title: 'Switches',
  html: '<p>A switch is a gap you can close. <b>Closed</b> (on), it is a plain wire; <b>open</b> (off), nothing flows through it.</p><p>Put it <b>in series</b> with what it controls: it breaks the loop when off.</p>',
};
const BUTTON_CARD: KnowledgeCard = {
  title: 'Push buttons',
  html: '<p>A push button is a switch that only stays closed while you hold it (<b>momentary</b>). Hold the pointer on it, or select it and hold <b>Space</b>.</p>',
};

export const SW_LIGHT: ChallengeDef = {
  id: 'sw-light',
  title: 'Light switch',
  brief: 'Build the LED circuit with a slide switch, so that the switch turns the LED on and off. Tap the switch to flip it.',
  intro: {
    kicker: 'New hex',
    headline: 'Switches',
    body: 'A circuit that is always on is not very useful. Switches and buttons let you decide when the current flows, and combined, they already make simple logic.',
    tools: ['Slide switch (on/off)', 'Push button (on while held)'],
    knowledge: ['Open and closed', 'Switch in series', 'Momentary buttons', 'OR and AND'],
  },
  success: 'The switch opens and closes the loop. Every light switch in your home does exactly this.',
  battery: BATTERY,
  toolbox: [{ kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'control', label: 'Off: LED dark. On: LED lit', met: (ctx) => controls(ctx.circuit).some((p) => p.kind === 'switch') && obeys(ctx, (s) => s.every(Boolean)) },
    { id: 'on', label: 'Turn the light on (safely)', met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).some((p) => p.kind === 'switch' && p.closed) },
    noBurnt,
  ],
  knowledge: [SWITCH_CARD, BUTTON_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const sw = controls(ctx.circuit).find((p) => p.kind === 'switch');
    if (!sw) return leds(ctx.circuit).length ? { level: 'info', text: 'Now add the slide switch into the loop, so the current has to go through it.' } : circuitHint(ctx);
    const works = obeys(ctx, (s) => s.every(Boolean));
    if (works && sw.closed) return { level: 'good', text: 'Click! The switch controls the light.' };
    if (works) return { level: 'info', text: 'Wired right. Tap the switch to turn the light on.' };
    if (ledLit(ctx) && !sw.closed) return { level: 'warn', text: 'The LED is lit while the switch is off: the current goes around the switch. Put the switch in the loop, in series.' };
    if (ledLit(ctx)) return { level: 'info', text: 'Lit. Does it go dark when you switch off? If not, the switch is not in the loop.' };
    if (!sw.closed) return { level: 'info', text: 'The switch is off, so no current flows. Tap it to turn it on.' };
    return circuitHint(ctx);
  },
};

export const SW_DOORBELL: ChallengeDef = {
  id: 'sw-doorbell',
  title: 'Doorbell',
  brief: 'A push button only conducts while held. Wire it so the LED lights only while you press the button.',
  success: 'Momentary contact: on only while pressed. Doorbells, keyboards and game controllers all work like this.',
  battery: BATTERY,
  toolbox: [{ kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'control', label: 'LED lit only while the button is held', met: (ctx) => controls(ctx.circuit).some((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean)) },
    { id: 'press', label: 'Press it: the LED lights (safely)', latch: true, met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).some((p) => p.kind === 'button' && p.closed) },
    noBurnt,
  ],
  knowledge: [BUTTON_CARD, SWITCH_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const btn = controls(ctx.circuit).find((p) => p.kind === 'button');
    if (!btn) return leds(ctx.circuit).length ? { level: 'info', text: 'Add the push button into the loop.' } : circuitHint(ctx);
    const works = obeys(ctx, (s) => s.every(Boolean));
    if (works && btn.closed) return { level: 'good', text: 'Ding-dong! Lit while held.' };
    if (works) return { level: 'info', text: 'Wired right. Hold the pointer on the button (or select it and hold Space).' };
    if (ledLit(ctx) && !btn.closed) return { level: 'warn', text: 'The LED is lit without pressing: the current goes around the button. Put it in series.' };
    return { level: 'info', text: 'Press and hold the button. If the LED stays dark, check the loop: + → resistor → LED → button → −.' };
  },
};

export const SW_EITHER: ChallengeDef = {
  id: 'sw-either',
  title: 'Front door, back door',
  brief: 'Two push buttons, one LED. Pressing either button must light it: the front door OR the back door.',
  success: 'Buttons in parallel give the current two paths: either one closes the loop. That is OR logic.',
  battery: BATTERY,
  toolbox: [{ kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'two', label: 'Two buttons on the board', met: (ctx) => controls(ctx.circuit).filter((p) => p.kind === 'button').length === 2 },
    { id: 'or', label: 'Either button lights the LED; none, dark', met: (ctx) => controls(ctx.circuit).length === 2 && obeys(ctx, (s) => s.some(Boolean)) },
    { id: 'press', label: 'Try it: press a button', latch: true, met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).some((p) => p.closed) },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'OR: in parallel',
      html: '<p>Two switches side by side (both connecting the same two strips) give the current two roads. Closing <b>either</b> one completes the loop.</p><p class="formula">LED = A OR B</p>',
    },
    BUTTON_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const n = controls(ctx.circuit).length;
    if (n < 2) return { level: 'info', text: n === 0 ? 'Build the LED loop with a push button in it, then add a second button.' : 'Now add the second button, so that it can close the loop too.' };
    if (n > 2) return { level: 'info', text: 'Use exactly two buttons.' };
    if (obeys(ctx, (s) => s.some(Boolean))) return { level: 'good', text: 'Either button works. Press one to see.' };
    if (obeys(ctx, (s) => s.every(Boolean))) return { level: 'warn', text: 'Right now both buttons must be held: they are one after another (series). Put them side by side instead.' };
    return { level: 'info', text: 'Each button alone must be able to close the loop: connect both between the same two strips.' };
  },
};

export const SW_ARMED: ChallengeDef = {
  id: 'sw-armed',
  title: 'Safety switch',
  brief: 'Like a machine with a safety catch: the LED may light only when the switch is on AND the button is held.',
  success: 'Switch and button in series: the current has to pass both, so both must be closed. That is AND logic.',
  battery: BATTERY,
  toolbox: [{ kind: 'switch' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    {
      id: 'and',
      label: 'Lit only with switch on AND button held',
      met: (ctx) => {
        const cs = controls(ctx.circuit);
        return cs.length === 2 && cs.some((p) => p.kind === 'switch') && cs.some((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean));
      },
    },
    { id: 'press', label: 'Try it: arm and press', latch: true, met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).length === 2 && controls(ctx.circuit).every((p) => p.closed) },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'AND: in series',
      html: '<p>Two switches one after another: the current must pass <b>both</b>, so both have to be closed.</p><p class="formula">LED = A AND B</p>',
    },
    SWITCH_CARD,
    BUTTON_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const cs = controls(ctx.circuit);
    const sw = cs.find((p) => p.kind === 'switch');
    const btn = cs.find((p) => p.kind === 'button');
    if (!sw || !btn) return { level: 'info', text: 'You need one slide switch and one push button in the LED loop.' };
    if (cs.length > 2) return { level: 'info', text: 'Use exactly one switch and one button.' };
    if (obeys(ctx, (s) => s.every(Boolean))) {
      if (!sw.closed) return { level: 'info', text: 'Wired right. Turn the switch on, then hold the button.' };
      return btn.closed ? { level: 'good', text: 'Armed and pressed: light!' } : { level: 'info', text: 'Armed. Now hold the button.' };
    }
    if (obeys(ctx, (s) => s.some(Boolean))) return { level: 'warn', text: 'Either one lights it now: they are side by side (parallel). Put them one after another.' };
    return { level: 'info', text: 'Make the loop pass through the switch and then the button: + → resistor → LED → switch → button → −.' };
  },
};

export const CHALLENGES: Record<string, ChallengeDef> = Object.fromEntries(
  [
    FIRST_LIGHT,
    MEASURE_BATTERY,
    MEASURE_DROPS,
    MEASURE_CURRENT,
    MYSTERY_RESISTORS,
    SP_SERIES,
    SP_PARALLEL,
    SP_LED_CHAIN,
    SP_THREE_LEDS,
    SW_LIGHT,
    SW_DOORBELL,
    SW_EITHER,
    SW_ARMED,
  ].map((c) => [c.id, c]),
);
