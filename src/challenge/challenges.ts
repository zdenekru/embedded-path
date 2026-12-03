import type { MeterState } from '../circuit/meter';
import type { Battery, Circuit, Part } from '../circuit/types';
import { LED_MODEL, type MeterReading, type SimResult } from '../sim/analyze';
import { formatAmps, formatOhms, formatWatts } from '../ui/format';

export type ToolItem = { kind: 'resistor'; ohms: number; unmarked?: string } | { kind: 'led' };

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

export const CHALLENGES: Record<string, ChallengeDef> = Object.fromEntries(
  [FIRST_LIGHT, MEASURE_BATTERY, MEASURE_DROPS, MEASURE_CURRENT, MYSTERY_RESISTORS].map((c) => [c.id, c]),
);
