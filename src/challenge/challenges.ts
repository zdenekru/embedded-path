import type { Battery, Circuit } from '../circuit/types';
import { LED_MODEL, type SimResult } from '../sim/analyze';
import { formatAmps, formatWatts } from '../ui/format';

export type ToolItem = { kind: 'resistor'; ohms: number } | { kind: 'led' };

export interface Goal {
  id: string;
  label: string;
  met(sim: SimResult, circuit: Circuit): boolean;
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
  hexId: string;
  title: string;
  brief: string;
  intro: { headline: string; body: string; tools: string[]; knowledge: string[] };
  battery: Battery;
  toolbox: ToolItem[];
  goals: Goal[];
  knowledge: KnowledgeCard[];
  hint(sim: SimResult, circuit: Circuit): Hint;
}

const leds = (c: Circuit) => c.parts.filter((p) => p.kind === 'led');

export const FIRST_LIGHT: ChallengeDef = {
  id: 'first-light-led',
  hexId: 'first-light',
  title: 'Light the LED without burning it',
  brief: 'A red LED needs about 2 V and at most 20 mA. Build a loop from the battery through a resistor and the LED, and pick a resistor that keeps it safe.',
  intro: {
    headline: 'First Light',
    body: 'Every electronic gadget starts the same way: a power source, a path for the current, and something that uses it. Your first job is to make an LED glow, without letting it burn out.',
    tools: ['9 V battery (already wired to the bottom rails)', 'Resistors: 100 Ω to 10 kΩ', 'Red LEDs', 'Jumper wires'],
    knowledge: ['How a breadboard connects holes', 'LED polarity', "Ohm's law"],
  },
  battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' },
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
    {
      id: 'lit',
      label: 'The LED is lit',
      met: (sim, c) => leds(c).some((p) => ['lit', 'hot'].includes(sim.led.get(p.id) ?? '')),
    },
    {
      id: 'safe',
      label: 'LED current at most 20 mA',
      met: (sim, c) => leds(c).some((p) => sim.led.get(p.id) === 'lit') && !leds(c).some((p) => sim.led.get(p.id) === 'hot'),
    },
    { id: 'noshort', label: 'No short circuit', met: (sim) => !sim.short },
    { id: 'noburnt', label: 'No burnt LEDs on the board', met: (_sim, c) => !leds(c).some((p) => p.burnt) },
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
  hint(sim, c) {
    const all = leds(c);
    if (sim.short) {
      return { level: 'bad', text: 'Short circuit! Current runs from + to − with nothing to limit it, and the battery is heating up. Remove the part or wire causing it.' };
    }
    if (sim.newlyBurnt.length > 0) {
      return { level: 'bad', text: 'Pop! Too much current burned the LED out. Remove it (select it, then Delete) and try a bigger resistor.' };
    }
    const burnt = all.find((p) => p.burnt);
    if (burnt) {
      return { level: 'warn', text: `${burnt.label} is burnt out and will never light again. Remove it (select it, then Delete) and place a fresh LED.` };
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
    if (!c.parts.some((p) => p.kind === 'resistor')) {
      return { level: 'info', text: 'An LED straight on 9 V would burn out instantly. Add a resistor in series to limit the current.' };
    }
    return { level: 'info', text: 'No current flows yet. Close the loop: battery + → resistor → LED (+ leg first) → battery −. Drag from hole to hole to add wires.' };
  },
};

export const CHALLENGES: Record<string, ChallengeDef> = { [FIRST_LIGHT.hexId]: FIRST_LIGHT };
