import { csPlural, t } from '../i18n';
import { stripOf, type HoleId } from '../circuit/breadboard';
import type { ScopeCapture } from '../views/meterDraw';
import { cursorReadout, hzText, scopeView, timeText, voltText, type ScopeSettings, type ScopeView } from '../sim/scope';
import { probeHole, type MeterState } from '../circuit/meter';
import { npnPins, potPins, rgbPins, timerPins, transformerPins } from '../circuit/rules';
import type { Battery, Circuit, FetModel, LedColor, LightLevel, Part, RegModel } from '../circuit/types';
import { bodeGain, toDb } from '../sim/bode';
import { AC_SAMPLES, FET_MODELS, LAMP, LDR_OHMS, LED_MODEL, MOTOR, REG_MODELS, fetModel, fetRoles, limitText, motorSpeed, regRoles, rememberGates, simulate, type FetState, type MeterReading, type SimResult, type TransistorState } from '../sim/analyze';
import { formatAmps, formatOhms, formatTurns, formatWatts } from '../ui/format';
import type { McuView } from '../mcu/desk';
import { MCU_LEVELS } from '../mcu/levels';
import type { McuSetup } from '../mcu/words';
import { TARGET_TOL, crossing, currentAt, straight, through, voltsAt, type TracerRange, type TracerTarget, type TracerView } from '../sim/tracer';

export type ToolItem =
  | { kind: 'resistor'; ohms: number; unmarked?: string; smd?: boolean }
  | { kind: 'led'; ledColor?: LedColor }
  | { kind: 'rgb' }
  | { kind: 'relay' }
  | { kind: 'npn' }
  | { kind: 'pnp' }
  | { kind: 'timer' }
  | { kind: 'switch' }
  | { kind: 'spdt' }
  | { kind: 'button' }
  | { kind: 'diode' }
  | { kind: 'zener' }
  | { kind: 'capacitor'; uf: number; ratedV?: number; film?: boolean }
  | { kind: 'inductor' }
  | { kind: 'pot'; ohms: number }
  | { kind: 'ldr' }
  | { kind: 'lamp' }
  | { kind: 'motor' }
  | { kind: 'transformer'; turns: number }
  | { kind: 'reg'; model: RegModel }
  | { kind: 'fet'; fet: FetModel };

/** Everything a goal or hint can look at. */
export interface GoalCtx {
  sim: SimResult;
  circuit: Circuit;
  meter: MeterState | null;
  reading: MeterReading | null;
  /** Parts burnt since the challenge was (re)started. */
  burntCount: number;
  /** Ids of latched goals already met in this attempt. */
  latched?: ReadonlySet<string>;
  /** Single-shot scope: the last kick it caught. */
  capture?: ScopeCapture | null;
  /** The bench scope's settings as they act now (AUTO applied); null with any other instrument. */
  scope?: ScopeSettings | null;
  /** The curve tracer's screen; null with any other instrument. */
  tracer?: TracerView | null;
  /** The Bode plotter's points (frequency → gain) on this circuit; null with any other instrument. */
  bode?: ReadonlyMap<number, number> | null;
  /** The microcontroller board and its program, when there is one on the desk. */
  mcu?: McuView | null;
}

export interface Goal {
  id: string;
  label: string;
  /** Once met, stays met (for things measured one after another). */
  latch?: boolean;
  /** Counts only after `met` has stayed true this many seconds in a row. */
  holdS?: number;
  met(ctx: GoalCtx): boolean;
}

export interface KnowledgeCard {
  title: string;
  /** Trusted static markup. */
  html: string;
  /** English Wikipedia article to read more (the part after /wiki/). */
  wiki: string;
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
  /** How the meter starts: dial position and where the probes are clipped on. */
  meterStart?: Partial<MeterState>;
  /** Hide the current readouts on the board and the schematic: the meter is the only way to know. */
  hideCurrents?: boolean;
  /**
   * An oscilloscope, or a curve tracer, on the desk instead of the multimeter (same probes; `meter`
   * must be true).
   */
  instrument?: 'scope' | 'tracer';
  /** The curve tracer's screen (±volts, ±amps) and the crosses drawn on it. */
  tracer?: { range: TracerRange; targets?: TracerTarget[] };
  /** The scope waits for one event (a coil's kick) and freezes it on screen. */
  scopeSingle?: boolean;
  /** The scope is a Bode plotter: it logs the gain at every frequency the generator visits. */
  bode?: boolean;
  /** The bench scope (knobs, trigger, cursors) even before it is earned (see BENCH_SCOPE_FROM). */
  benchScope?: boolean;
  /** How the bench scope's knobs start. */
  scopeStart?: Partial<ScopeSettings>;
  /** A heatsink is at hand: a selected regulator gets a button to screw it on or off. */
  heatsink?: boolean;
  /** A guided tour of the bench screen: starts after the intro the first time, and a top-bar button replays it. */
  tour?: 'basics';
  /** The player may swap the source's leads (a button in the top bar of the board). */
  reversible?: boolean;
  /** A microcontroller board lies beside the breadboard, with a Code window behind its USB-C cable. */
  mcu?: McuSetup;
  toolbox: ToolItem[];
  goals: Goal[];
  knowledge: KnowledgeCard[];
  hint(ctx: GoalCtx): Hint;
}

export const BATTERY: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };

/** The lab supply on the battery's rails: set voltage, current limit, output on or off. */
export function labSupply(volts: number, limitA: number, on = false): Battery {
  return { volts, rInternal: 0.01, plus: 'bp2', minus: 'bn3', supply: { limitA, on } };
}

/** The lab supply as the sandbox first puts it on the desk: 5 V, 100 mA, output off. */
export const LAB_SUPPLY: Battery = labSupply(5, 0.1);

const leds = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'led');
const resistors = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'resistor');
const ohmsText = (p: Part): string => (p.unmarked ? t(`unmarked ${p.unmarked}`, `neoznačený ${p.unmarked}`) : formatOhms(p.ohms ?? 0));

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
      text: t('Pop! The meter’s fuse blew. In mA mode the meter is almost a plain wire, so it must go in series, never across a battery or a part. Turn the dial to OFF to fit the spare fuse.', 'Puk! V multimetru se přepálila pojistka. V režimu mA je měřák skoro obyčejný drát, takže patří do série, nikdy ne přímo na baterii nebo na součástku. Otoč přepínač na OFF a vyměň pojistku za náhradní.'),
    };
  }
  if (r.status === 'Err') { // i18n-ignore
    return { level: 'warn', text: t('Err: there is a voltage across the probes. Resistance can only be measured on parts that are not powered: put the resistor somewhere on its own.', 'Err: mezi hroty je napětí. Odpor se dá měřit jen na součástkách bez napájení: dej rezistor na desku někam samotný.') };
  }
  return null;
}

/** Feedback on an LED circuit: burnt parts, shorts, polarity, brightness. */
export function circuitHint(ctx: GoalCtx): Hint {
  const { sim, circuit: c } = ctx;
  const all = leds(c);
  if (sim.short) {
    return { level: 'bad', text: t('Short circuit! Current runs from + to − with nothing to limit it, and the battery is heating up. Remove the part or wire causing it.', 'Zkrat! Proud teče z + do − a nic ho neomezuje, baterie se zahřívá. Odstraň součástku nebo drát, který ho způsobuje.') };
  }
  if (sim.newlyBurnt.length > 0) {
    const part = c.parts.find((p) => p.id === sim.newlyBurnt[0]);
    if (part?.kind === 'resistor') return { level: 'bad', text: t(`Pfff! ${part.label} burned out: far more than its ¼ W went through it. Remove it.`, `Pfff! ${part.label} se spálil: prošlo jím mnohem víc než jeho ¼ W. Odstraň ho.`) };
    if (part?.kind === 'fet') {
      return { level: 'bad', text: t(`Pop! ${part.label} burned out: far more current or heat than its channel can take. Something drove a short through it (both transistors of a bridge leg on at once?), or it was left half on with a big load. Remove it.`, `Puk! ${part.label} se spálil: kanálem šel mnohem větší proud nebo teplo, než snese. Něco přes něj protlačilo zkrat (obě poloviny větve můstku sepnuté naráz?), nebo zůstal napůl otevřený s velkou zátěží. Odstraň ho.`) };
    }
    if (part?.kind === 'npn') {
      return { level: 'bad', text: t(`Pop! ${part.label} burned out. The base is a diode to the emitter: straight on the battery, or through a tiny resistor, it swallows a huge current. Always feed the base through a resistor.`, `Puk! ${part.label} se spálil. Báze je vůči emitoru dioda: přímo na baterii nebo přes malinký rezistor spolkne obrovský proud. Bázi vždy napájej přes rezistor.`) };
    }
    return { level: 'bad', text: t('Pop! Too much current burned the LED out. Remove it (select it, then Delete) and try a bigger resistor.', 'Puk! Příliš velký proud LED spálil. Odstraň ji (vyber ji a stiskni Delete) a zkus větší rezistor.') };
  }
  const burnt = c.parts.find((p) => p.burnt);
  if (burnt) {
    return { level: 'warn', text: t(`${burnt.label} is burnt out and will never work again. Remove it (select it, then Delete) and place a fresh one.`, `${burnt.label} je spálená součástka a už nikdy fungovat nebude. Odstraň ji (vyber ji a stiskni Delete) a dej tam novou.`) };
  }
  const hotR = c.parts.find((p) => sim.hotResistors.has(p.id));
  if (hotR) {
    return { level: 'warn', text: t(`${hotR.label} is getting hot (${formatWatts(sim.resistorPower.get(hotR.id) ?? 0)}; a small resistor handles ¼ W). Too much current is flowing through it.`, `${hotR.label} se zahřívá (${formatWatts(sim.resistorPower.get(hotR.id) ?? 0)}; malý rezistor snese ¼ W). Teče jím příliš velký proud.`) };
  }
  if (all.length === 0) {
    return { level: 'info', text: t('Drag an LED from the parts bin onto the breadboard. Tap a part to drop it in a free spot.', 'Přetáhni LED ze zásobníku součástek na nepájivé pole. Klepnutím na součástku ji položíš na volné místo.') };
  }
  const statuses = all.map((p) => sim.led.get(p.id));
  if (statuses.includes('lit') && !statuses.includes('hot')) {
    const lit = all.find((p) => sim.led.get(p.id) === 'lit')!;
    return { level: 'good', text: t(`${lit.label} glows at a safe ${formatAmps(sim.current.get(lit.id) ?? 0)}. Nicely done!`, `${lit.label} svítí s bezpečným proudem ${formatAmps(sim.current.get(lit.id) ?? 0)}. Pěkná práce!`) };
  }
  if (statuses.includes('hot')) {
    const hot = all.find((p) => sim.led.get(p.id) === 'hot')!;
    return { level: 'warn', text: t(`${hot.label} is very bright at ${formatAmps(sim.current.get(hot.id) ?? 0)}: over 20 mA it wears out fast. Use a bigger resistor.`, `${hot.label} svítí velmi jasně, teče jí ${formatAmps(sim.current.get(hot.id) ?? 0)}: nad 20 mA se rychle opotřebí. Použij větší rezistor.`) };
  }
  if (statuses.includes('dim')) {
    return { level: 'info', text: t(`The LED barely glows (under ${formatAmps(LED_MODEL.litA)}). The resistor lets too little current through: try a smaller one.`, `LED sotva svítí (méně než ${formatAmps(LED_MODEL.litA)}). Rezistor propouští příliš malý proud: zkus menší.`) };
  }
  if (statuses.includes('shorted')) {
    return { level: 'warn', text: t('Both LED legs are in the same connected strip, so current goes around it. Put the legs in different columns.', 'Obě nožičky LED jsou ve stejném propojeném pruhu, takže proud jde kolem ní. Dej nožičky do různých sloupců.') };
  }
  if (statuses.includes('reversed')) {
    return { level: 'warn', text: t('The LED is in backwards: its + leg (anode) must face the battery +. Select it and press Flip.', 'LED je zapojená obráceně: její nožička + (anoda) musí směřovat k + baterie. Vyber ji a stiskni Otočit.') };
  }
  if (resistors(c).length === 0) {
    return { level: 'info', text: t('An LED straight on 9 V would burn out instantly. Add a resistor in series to limit the current.', 'LED přímo na 9 V by se okamžitě spálila. Přidej do série rezistor, který omezí proud.') };
  }
  return { level: 'info', text: t('No current flows yet. Close the loop: battery + → resistor → LED (+ leg first) → battery −. Drag from hole to hole to add wires.', 'Zatím neteče žádný proud. Uzavři obvod: + baterie → rezistor → LED (nožičkou + napřed) → − baterie. Dráty přidáš tažením z otvoru do otvoru.') };
}

// ====================================================================== First Light

export const FIRST_LIGHT: ChallengeDef = {
  id: 'first-light-led',
  title: t('Light the LED without burning it', 'Rozsviť LED a nespal ji'),
  brief: t('A red LED needs about 2 V and at most 20 mA. Build a loop from the battery through a resistor and the LED, and pick a resistor that keeps it safe.', 'Červená LED potřebuje asi 2 V a nejvýš 20 mA. Postav obvod z baterie přes rezistor a LED a vyber rezistor, se kterým bude v bezpečí.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('First Light', 'První světlo'),
    body: t('Every electronic gadget starts the same way: a power source, a path for the current, and something that uses it. Your first job is to make an LED glow, without letting it burn out.', 'Každé elektronické zařízení začíná stejně: zdroj energie, cesta pro proud a něco, co ho využívá. Tvým prvním úkolem je rozsvítit LED, aniž by se spálila.'),
    tools: [t('9 V battery (already wired to the bottom rails)', 'Baterie 9 V (už připojená ke spodním napájecím lištám)'), t('Resistors: 100 Ω to 10 kΩ', 'Rezistory: 100 Ω až 10 kΩ'), t('Red LEDs', 'Červené LED'), t('Jumper wires', 'Propojovací dráty')],
    knowledge: [t('How a breadboard connects holes', 'Jak nepájivé pole propojuje otvory'), t('LED polarity', 'Polarita LED'), t("Ohm's law", 'Ohmův zákon')],
  },
  success: t('Your LED glows safely: the resistor limits the current, exactly as Ohm’s law predicts.', 'Tvoje LED bezpečně svítí: rezistor omezuje proud přesně tak, jak předpovídá Ohmův zákon.'),
  battery: BATTERY,
  tour: 'basics',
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
    { id: 'lit', label: t('The LED is lit', 'LED svítí'), met: ledLit },
    { id: 'safe', label: t('LED current at most 20 mA', 'Proud LED nejvýš 20 mA'), met: ledSafe },
    { id: 'noshort', label: t('No short circuit', 'Žádný zkrat'), met: (ctx) => !ctx.sim.short },
    { id: 'noburnt', label: t('No burnt parts on the board', 'Žádné spálené součástky na desce'), met: (ctx) => !ctx.circuit.parts.some((p) => p.burnt) },
  ],
  knowledge: [
    {
      title: t('The breadboard', 'Nepájivé pole'), wiki: 'Breadboard', // i18n-ignore
      html: t('<p>Inside, metal strips join the holes: each column of <b>a–e</b> is one strip, each column of <b>f–j</b> another. The long <b>+</b> and <b>−</b> rails run the whole length.</p><p>Hover over or tap a hole to see what it is connected to.</p>', '<p>Uvnitř propojují otvory kovové pruhy: každý sloupec <b>a–e</b> je jeden pruh, každý sloupec <b>f–j</b> další. Dlouhé lišty <b>+</b> a <b>−</b> vedou po celé délce.</p><p>Najeď myší na otvor nebo na něj klepni a uvidíš, s čím je propojený.</p>'),
    },
    {
      title: t('LED polarity', 'Polarita LED'), wiki: 'Light-emitting_diode',
      html: t('<p>An LED only lets current flow one way: from the <b>anode (+, long leg)</b> to the <b>cathode (−, flat side of the rim)</b>.</p><p>Put it in backwards and it stays dark. Select it and press <b>Flip</b> to turn it around.</p>', '<p>LED pouští proud jen jedním směrem: od <b>anody (+, dlouhá nožička)</b> ke <b>katodě (−, zploštělá strana okraje)</b>.</p><p>Zapojená obráceně zůstane tmavá. Vyber ji a stiskni <b>Otočit</b>.</p>'),
    },
    {
      title: t("Ohm's law", 'Ohmův zákon'), wiki: 'Ohm%27s_law',
      html: t('<p class="formula">I = (V<sub>battery</sub> − V<sub>LED</sub>) / R</p><p>The resistor takes up the voltage the LED does not need. Bigger R means less current.</p><p>Example: (9 V − 2 V) / 1 kΩ = 7 mA.</p>', '<p class="formula">I = (V<sub>baterie</sub> − V<sub>LED</sub>) / R</p><p>Rezistor si vezme napětí, které LED nepotřebuje. Větší R znamená menší proud.</p><p>Příklad: (9 V − 2 V) / 1 kΩ = 7 mA.</p>'),
    },
    {
      title: t('Resistor colours', 'Barvy rezistorů'), wiki: 'Electronic_color_code',
      html: t('<p>Bands 1 and 2 are digits, band 3 is the number of zeros, gold is ±5 %.</p><p class="code-table"><span><i style="background:#1B1B1B"></i>0</span><span><i style="background:#6B3A1E"></i>1</span><span><i style="background:#C62B1F"></i>2</span><span><i style="background:#E8761C"></i>3</span><span><i style="background:#E3B81E"></i>4</span><span><i style="background:#2E8B3A"></i>5</span><span><i style="background:#2856C4"></i>6</span><span><i style="background:#7A3FA8"></i>7</span><span><i style="background:#8C8C8C"></i>8</span><span><i style="background:#F2F2F2"></i>9</span></p><p>Yellow-violet-brown = 4, 7, one zero = 470 Ω.</p>', '<p>Proužky 1 a 2 jsou číslice, proužek 3 je počet nul, zlatý znamená ±5 %.</p><p class="code-table"><span><i style="background:#1B1B1B"></i>0</span><span><i style="background:#6B3A1E"></i>1</span><span><i style="background:#C62B1F"></i>2</span><span><i style="background:#E8761C"></i>3</span><span><i style="background:#E3B81E"></i>4</span><span><i style="background:#2E8B3A"></i>5</span><span><i style="background:#2856C4"></i>6</span><span><i style="background:#7A3FA8"></i>7</span><span><i style="background:#8C8C8C"></i>8</span><span><i style="background:#F2F2F2"></i>9</span></p><p>Žlutá-fialová-hnědá = 4, 7, jedna nula = 470 Ω.</p>'),
    },
  ],
  hint: circuitHint,
};

// ====================================================================== Measuring

const MULTIMETER_CARD: KnowledgeCard = {
  title: t('The multimeter', 'Multimetr'), wiki: 'Multimeter', // i18n-ignore
  html: t('<p>Click the dial to choose what to measure: <b>V⎓</b> voltage, <b>Ω</b> resistance, <b>mA</b> current, or <b>OFF</b>.</p><p>Drag the probe tips into breadboard holes. A probe in a hole touches whatever is in that strip.</p>', '<p>Kliknutím na přepínač vybereš, co měřit: <b>V⎓</b> napětí, <b>Ω</b> odpor, <b>mA</b> proud, nebo <b>OFF</b>.</p><p>Hroty přetáhni do otvorů nepájivého pole. Hrot v otvoru se dotýká všeho, co je v tom pruhu.</p>'),
};

export const MEASURE_BATTERY: ChallengeDef = {
  id: 'measure-battery',
  title: t('Check the battery', 'Zkontroluj baterii'),
  brief: t('Before building anything, check the supply. Set the dial to V⎓, put the red probe on the + rail and the black probe on the − rail, and read the voltage.', 'Než začneš cokoli stavět, zkontroluj napájení. Nastav přepínač na V⎓, červený hrot dej na lištu +, černý na lištu − a přečti napětí.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Measuring', 'Měření'),
    body: t('You can’t see electricity, but a multimeter can. This pocket meter has four dial positions: OFF, V⎓ for voltage, Ω for resistance and mA for current. Drag its red and black probes into the breadboard to measure.', 'Elektřinu nevidíš, ale multimetr ano. Tenhle kapesní měřák má na přepínači čtyři polohy: OFF, V⎓ pro napětí, Ω pro odpor a mA pro proud. Měříš tak, že jeho červený a černý hrot přetáhneš do nepájivého pole.'),
    tools: [t('Pocket multimeter: V⎓, Ω, mA', 'Kapesní multimetr: V⎓, Ω, mA')],
    knowledge: [t('Measuring voltage', 'Měření napětí'), t('Probe polarity', 'Polarita hrotů'), t('Voltage drops', 'Úbytky napětí'), t('Measuring current', 'Měření proudu'), t('Measuring resistance', 'Měření odporu')],
  },
  success: t('Nine volts: a healthy battery. Voltage is always measured between two points, here the + and − rails.', 'Devět voltů: zdravá baterie. Napětí se vždy měří mezi dvěma body, tady mezi lištami + a −.'),
  battery: BATTERY,
  meter: true,
  toolbox: [],
  goals: [
    { id: 'dial', label: t('Dial set to V⎓ (DC volts)', 'Přepínač na V⎓ (stejnosměrné napětí)'), latch: true, met: (ctx) => ctx.meter?.mode === 'V' },
    {
      id: 'probes',
      label: t('Red probe on +, black probe on −', 'Červený hrot na +, černý na −'),
      latch: true,
      met: (ctx) => ctx.reading?.redNet === ctx.sim.netlist.plus && ctx.reading?.blackNet === ctx.sim.netlist.minus,
    },
    { id: 'read', label: t('The meter shows about 9 V', 'Multimetr ukazuje asi 9 V'), latch: true, met: (ctx) => ctx.meter?.mode === 'V' && (ctx.reading?.value ?? 0) > 8.5 },
  ],
  knowledge: [
    MULTIMETER_CARD,
    {
      title: t('Voltage', 'Napětí'), wiki: 'Voltage', // i18n-ignore
      html: t('<p>Voltage is a <b>difference</b> between two points, like the height difference between two steps.</p><p>The <b>black</b> probe is the reference (0 V); the meter shows how much higher the <b>red</b> probe is.</p>', '<p>Napětí je <b>rozdíl</b> mezi dvěma body, jako výškový rozdíl mezi dvěma schody.</p><p><b>Černý</b> hrot je vztažný bod (0 V); multimetr ukazuje, o kolik výš je <b>červený</b> hrot.</p>'),
    },
    {
      title: t('Probe polarity', 'Polarita hrotů'), wiki: 'Test_probe',
      html: t('<p>Swap the probes and the meter shows the same number with a <b>minus</b> sign: the red point is now lower than the black one.</p><p>Nothing breaks: in V⎓ mode the meter only listens.</p>', '<p>Prohoď hroty a multimetr ukáže stejné číslo se znaménkem <b>minus</b>: červený bod je teď níž než černý.</p><p>Nic se nerozbije: v režimu V⎓ multimetr jen poslouchá.</p>'),
    },
  ],
  hint(ctx) {
    const m = ctx.meter!;
    const r = ctx.reading!;
    if (m.mode === 'off') return { level: 'info', text: t('The meter is off. Click V⎓ on its dial.', 'Multimetr je vypnutý. Klikni na přepínači na V⎓.') };
    if (m.mode !== 'V') return { level: 'info', text: t('For voltage, the dial must point to V⎓. Click V⎓ on the dial.', 'Pro napětí musí přepínač ukazovat na V⎓. Klikni na přepínači na V⎓.') };
    if (!r.redNet || !r.blackNet) return { level: 'info', text: t('Drag the probe tips into the breadboard: red into a hole on the + rail (red line), black into the − rail (blue line).', 'Přetáhni hroty do nepájivého pole: červený do otvoru na liště + (červená čára), černý na lištu − (modrá čára).') };
    if ((r.value ?? 0) < -8.5) return { level: 'warn', text: t('Minus 9 V? The probes are swapped: the red one belongs on +, the black one on −.', 'Minus 9 V? Hroty jsou prohozené: červený patří na +, černý na −.') };
    if ((r.value ?? 0) > 8.5) return { level: 'good', text: t(`${r.text} V: a fresh 9 V battery.`, `${r.text} V: čerstvá 9V baterie.`) };
    return { level: 'info', text: t('Both probes are in, but not across the battery. Red on the + rail, black on the − rail.', 'Oba hroty jsou zapíchnuté, ale ne na baterii. Červený na lištu +, černý na lištu −.') };
  },
};

export const MEASURE_DROPS: ChallengeDef = {
  id: 'measure-drops',
  title: t('Where does the voltage go?', 'Kam se ztrácí napětí?'),
  brief: t('Your LED circuit is already built and glowing. Measure the voltage across the LED, then across the resistor. Where do the 9 volts go?', 'Tvůj obvod s LED už je postavený a svítí. Změř napětí na LED a pak na rezistoru. Kam se poděje těch 9 voltů?'),
  success: t('About 2 V across the LED and 7 V across the resistor: together they make the battery’s 9 V. Around any loop, the voltages add up.', 'Asi 2 V na LED a 7 V na rezistoru: dohromady dávají 9 V baterie. V každé smyčce se napětí sčítají.'),
  battery: BATTERY,
  initial: ledLoop(true),
  meter: true,
  toolbox: [],
  goals: [
    {
      id: 'led',
      label: t('Measure across the LED (about 2 V)', 'Změř napětí na LED (asi 2 V)'),
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'V' && probesAcross(ctx, leds(ctx.circuit)[0]) && Math.abs(ctx.reading?.value ?? 0) > 1.5,
    },
    {
      id: 'res',
      label: t('Measure across the resistor (about 7 V)', 'Změř napětí na rezistoru (asi 7 V)'),
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'V' && probesAcross(ctx, resistors(ctx.circuit)[0]) && Math.abs(ctx.reading?.value ?? 0) > 5,
    },
  ],
  knowledge: [
    {
      title: t('Measuring across a part', 'Měření na součástce'), wiki: 'Voltmeter', // i18n-ignore
      html: t('<p>Put one probe on each side of the part: on a breadboard, any hole in the same strip as a leg will do.</p><p>The meter sits <b>beside</b> the part (in parallel), so the circuit keeps working.</p>', '<p>Dej jeden hrot na každou stranu součástky: na nepájivém poli stačí jakýkoli otvor ve stejném pruhu jako nožička.</p><p>Multimetr je <b>vedle</b> součástky (paralelně), takže obvod dál funguje.</p>'),
    },
    {
      title: t('Voltage drops', 'Úbytky napětí'), wiki: 'Kirchhoff%27s_circuit_laws',
      html: t('<p>Each part in a loop takes a share of the battery voltage. The shares always <b>add up</b> to the supply:</p><p class="formula">9 V = V<sub>LED</sub> + V<sub>R</sub></p><p>This is Kirchhoff’s voltage law.</p>', '<p>Každá součástka ve smyčce si vezme díl napětí baterie. Díly se vždy <b>sečtou</b> na napětí zdroje:</p><p class="formula">9 V = V<sub>LED</sub> + V<sub>R</sub></p><p>To je Kirchhoffův zákon o napětí (2. Kirchhoffův zákon).</p>'),
    },
    {
      title: t('Why about 2 V?', 'Proč asi 2 V?'), wiki: 'Light-emitting_diode_physics',
      html: t('<p>A red LED holds roughly <b>2 V</b> across itself whatever the current. The resistor takes whatever is left over, which is why it decides the current.</p>', '<p>Na červené LED je zhruba <b>2 V</b> bez ohledu na proud. Rezistor si vezme všechno, co zbude, a proto právě on určuje proud.</p>'),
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
    if (!led || !res || !ledLit(ctx)) return { level: 'warn', text: t('The LED circuit is not working any more. Press Reset to rebuild it.', 'Obvod s LED už nefunguje. Stiskni Obnovit a postaví se znovu.') };
    if (m.mode !== 'V') return { level: 'info', text: t('Set the dial to V⎓ to measure voltage.', 'Pro měření napětí nastav přepínač na V⎓.') };
    if (probesAcross(ctx, led)) return { level: 'good', text: t(`${r.text} V across the LED. Now measure across the resistor.`, `Na LED je ${r.text} V. Teď změř rezistor.`) };
    if (probesAcross(ctx, res)) return { level: 'good', text: t(`${r.text} V across the resistor. Add the LED’s share: do they make 9 V?`, `Na rezistoru je ${r.text} V. Přičti díl LED: dá to 9 V?`) };
    return { level: 'info', text: t('Put one probe in a hole of each LED leg’s strip (the two columns under the LED). Then do the same for the resistor.', 'Dej po jednom hrotu do pruhu každé nožičky LED (dva sloupce pod LED). Pak totéž udělej u rezistoru.') };
  },
};

export const MEASURE_CURRENT: ChallengeDef = {
  id: 'measure-current',
  title: t('Count the current', 'Spočítej proud'),
  brief: t('Current is measured through a part, so the meter must become part of the loop. The return wire is missing: set the dial to mA and let the current flow through the meter instead.', 'Proud se měří tak, že prochází měřákem, takže multimetr se musí stát součástí smyčky. Zpětný drát chybí: nastav přepínač na mA a nech proud téct místo něj přes multimetr.'),
  success: t('The meter counted the current flowing round the loop. In a single loop, it is the same everywhere: in the resistor, the LED and the meter.', 'Multimetr změřil proud, který teče smyčkou. V jediné smyčce je všude stejný: v rezistoru, v LED i v multimetru.'),
  battery: BATTERY,
  initial: ledLoop(false),
  meter: true,
  toolbox: [],
  goals: [
    { id: 'dial', label: t('Dial set to mA', 'Přepínač na mA'), latch: true, met: (ctx) => ctx.meter?.mode === 'mA' && ctx.reading?.status === 'ok' },
    { id: 'series', label: t('The LED lights through the meter', 'LED svítí přes multimetr'), latch: true, met: (ctx) => ctx.meter?.mode === 'mA' && ledLit(ctx) && Math.abs(ctx.reading?.value ?? 0) > 1e-3 },
    { id: 'positive', label: t('A positive reading: current enters at red', 'Kladná hodnota: proud vtéká červeným hrotem'), latch: true, met: (ctx) => ctx.meter?.mode === 'mA' && ledLit(ctx) && (ctx.reading?.value ?? 0) > 1e-3 },
  ],
  knowledge: [
    {
      title: t('Current flows through', 'Proud teče skrz'), wiki: 'Ammeter', // i18n-ignore
      html: t('<p>To count current, it has to pass <b>through</b> the meter: open the loop and let the meter close it. This is called <b>in series</b>.</p>', '<p>Aby multimetr proud změřil, musí proud téct <b>skrz</b> něj: rozpoj smyčku a nech ji multimetr uzavřít. Tomu se říká zapojení <b>do série</b>.</p>'),
    },
    {
      title: t('Never across a battery', 'Nikdy přímo na baterii'), wiki: 'Fuse_(electrical)',
      html: t('<p>In mA mode the meter is almost a plain wire. Across a battery or a part, it makes a short circuit and its <b>fuse</b> blows to protect it.</p>', '<p>V režimu mA je multimetr skoro obyčejný drát. Připojený přímo na baterii nebo na součástku udělá zkrat a jeho <b>pojistka</b> se přepálí, aby ho ochránila.</p>'),
    },
    {
      title: t('Same everywhere', 'Všude stejný'), wiki: 'Series_and_parallel_circuits',
      html: t('<p>In a single loop there is nowhere else for the current to go, so it is the <b>same</b> in every part: battery, resistor, LED and meter.</p>', '<p>V jediné smyčce nemá proud kam jinam téct, takže je v každé součástce <b>stejný</b>: v baterii, rezistoru, LED i multimetru.</p>'),
    },
    MULTIMETER_CARD,
  ],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    const m = ctx.meter!;
    const r = ctx.reading!;
    if (ctx.circuit.parts.some((p) => p.burnt) || ctx.sim.short) return circuitHint(ctx);
    if (m.mode !== 'mA') return { level: 'info', text: t('Set the dial to mA to measure current.', 'Pro měření proudu nastav přepínač na mA.') };
    if (ledLit(ctx) && (r.value ?? 0) < -1e-3) return { level: 'warn', text: t('A minus sign: the current enters through the black probe. Swap the probes.', 'Znaménko minus: proud vtéká černým hrotem. Prohoď hroty.') };
    if (ledLit(ctx) && (r.value ?? 0) > 1e-3) return { level: 'good', text: t(`${r.text} mA flows round the loop, through the meter too.`, `Smyčkou teče ${r.text} mA, a to i přes multimetr.`) };
    if (ledLit(ctx)) return { level: 'warn', text: t('The LED is lit but not through the meter. Remove the extra wire and let the meter close the loop.', 'LED svítí, ale ne přes multimetr. Odstraň přebytečný drát a nech smyčku uzavřít multimetr.') };
    return { level: 'info', text: t('Close the gap with the meter: red probe in the lower strip of column 13 (the LED’s − leg), black probe on the − rail.', 'Uzavři mezeru multimetrem: červený hrot do spodního pruhu sloupce 13 (nožička − LED), černý hrot na lištu −.') };
  },
};

export const MYSTERY_RESISTORS: ChallengeDef = {
  id: 'mystery-resistors',
  title: t('Mystery resistors', 'Záhadné rezistory'),
  brief: t('Three resistors with worn-off colour bands. One keeps the LED safe, one makes it barely glow, one burns it out. Measure them with Ω first, then light the LED without burning anything.', 'Tři rezistory s ošoupanými barevnými proužky. S jedním je LED v bezpečí, s druhým sotva svítí, třetí ji spálí. Nejdřív je změř na Ω, pak rozsviť LED a nic nespal.'),
  success: t('Measured, calculated, built: no guessing and no smoke. That is how engineers work.', 'Změřeno, spočítáno, postaveno: žádné hádání a žádný kouř. Tak pracují inženýři.'),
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
      label: t('Measure a resistor with Ω', 'Změř rezistor na Ω'),
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'ohm' && ctx.reading?.status === 'ok' && resistors(ctx.circuit).some((p) => probesAcross(ctx, p)),
    },
    { id: 'lit', label: t('The LED is lit', 'LED svítí'), met: ledLit },
    { id: 'safe', label: t('LED current at most 20 mA', 'Proud LED nejvýš 20 mA'), met: ledSafe },
    { id: 'noburn', label: t('Nothing burned out in this attempt', 'V tomto pokusu se nic nespálilo'), met: (ctx) => ctx.burntCount === 0 },
  ],
  knowledge: [
    {
      title: t('Measuring resistance', 'Měření odporu'), wiki: 'Ohmmeter', // i18n-ignore
      html: t('<p>Set the dial to <b>Ω</b> and touch one probe to each leg. The meter pushes a tiny current through and works out the resistance.</p><p>Only on parts with <b>no power</b> on them: put the resistor on the board by itself.</p>', '<p>Nastav přepínač na <b>Ω</b> a dotkni se hroty obou nožiček. Multimetr protlačí součástkou malinký proud a z něj spočítá odpor.</p><p>Jen u součástek <b>bez napájení</b>: dej rezistor na desku samotný.</p>'),
    },
    {
      title: t('OL and Err', 'OL a Err'), wiki: 'Open-circuit_voltage',
      html: t('<p><b>OL</b> (over limit): nothing connects the probes, like an open switch.</p><p><b>Err</b>: there is voltage across the probes, so the reading would be wrong.</p>', '<p><b>OL</b> (over limit, mimo rozsah): hroty nic nespojuje, jako rozpojený spínač.</p><p><b>Err</b>: mezi hroty je napětí, takže by údaj nebyl správný.</p>'),
    },
    {
      title: t('Pick the right one', 'Vyber ten pravý'), wiki: 'Resistor', // i18n-ignore
      html: t('<p class="formula">I = (9 V − 2 V) / R</p><p>Aim for 5–20 mA: R between about 350 Ω and 1.4 kΩ.</p>', '<p class="formula">I = (9 V − 2 V) / R</p><p>Miř na 5–20 mA: R zhruba mezi 350 Ω a 1.4 kΩ.</p>'),
    },
    MULTIMETER_CARD,
  ],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    if (ctx.burntCount > 0 && !ctx.sim.newlyBurnt.length) {
      return { level: 'warn', text: t('Something burned out in this attempt. Press Reset to start fresh, and measure before you build.', 'V tomto pokusu se něco spálilo. Stiskni Obnovit, začni znovu a před stavěním měř.') };
    }
    const r = ctx.reading!;
    if (ctx.meter?.mode === 'ohm') {
      const measured = resistors(ctx.circuit).find((p) => probesAcross(ctx, p));
      if (measured && r.status === 'ok') {
        return { level: 'good', text: t(`${measured.label} (${ohmsText(measured)}) reads ${r.text} ${r.unit}. With it, the LED would get about (9 − 2) V / R.`, `${measured.label} (${ohmsText(measured)}) ukazuje ${r.text} ${r.unit}. S ním by LED dostala asi (9 − 2) V / R.`) };
      }
      if (r.status === 'OL' && r.redNet && r.blackNet) return { level: 'info', text: t('OL: nothing connects the probes. Put them on the two legs (the two strips) of one resistor.', 'OL: hroty nic nespojuje. Dej je na obě nožičky (oba pruhy) jednoho rezistoru.') };
    }
    if (ledLit(ctx) || ctx.sim.newlyBurnt.length || ctx.sim.short || ctx.circuit.parts.some((p) => p.burnt)) return circuitHint(ctx);
    if (resistors(ctx.circuit).length === 0) return { level: 'info', text: t('Put one of the unmarked resistors on the board by itself, set the dial to Ω and touch its legs with the probes.', 'Dej jeden z neoznačených rezistorů samotný na desku, nastav přepínač na Ω a dotkni se hroty jeho nožiček.') };
    return { level: 'info', text: t('Measure each resistor with Ω (probes on its two legs), then build the LED loop with the right one.', 'Změř každý rezistor na Ω (hroty na jeho dvě nožičky) a pak postav obvod s LED s tím správným.') };
  },
};

// ====================================================================== Series & Parallel

const noBurnt: Goal = { id: 'noburnt', label: t('No burnt parts on the board', 'Žádné spálené součástky na desce'), met: (ctx) => !ctx.circuit.parts.some((p) => p.burnt) };
const ledCurrent = (ctx: GoalCtx, p: Part): number => ctx.sim.current.get(p.id) ?? 0;
const isLit = (ctx: GoalCtx, p: Part): boolean => ['lit', 'hot'].includes(ctx.sim.led.get(p.id) ?? '');
/** LEDs that are lit and within their 20 mA. */
const safeLeds = (ctx: GoalCtx): Part[] => leds(ctx.circuit).filter((p) => ctx.sim.led.get(p.id) === 'lit');
const anyHot = (ctx: GoalCtx): boolean => leds(ctx.circuit).some((p) => ctx.sim.led.get(p.id) === 'hot');

/** Feedback that matters in every challenge before anything specific: shorts, smoke, burnt parts. */
export function troubleHint(ctx: GoalCtx): Hint | null {
  const h = circuitHint(ctx);
  if (ctx.sim.short || ctx.sim.newlyBurnt.length || ctx.circuit.parts.some((p) => p.burnt)) return h;
  if (ctx.circuit.parts.some((p) => ctx.sim.hotResistors.has(p.id))) return h;
  return null;
}

const SERIES_CARD: KnowledgeCard = {
  title: t('Resistors in series', 'Rezistory v sérii'), wiki: 'Series_and_parallel_circuits',
  html: t('<p>One after another, the current must pass through <b>each</b> of them, so their resistances add up:</p><p class="formula">R = R<sub>1</sub> + R<sub>2</sub></p><p>Two 220 Ω in series act like one 440 Ω.</p>', '<p>Když jsou za sebou, musí proud projít <b>každým</b> z nich, takže se jejich odpory sčítají:</p><p class="formula">R = R<sub>1</sub> + R<sub>2</sub></p><p>Dva 220 Ω v sérii fungují jako jeden 440 Ω.</p>'),
};
const PARALLEL_CARD: KnowledgeCard = {
  title: t('Resistors in parallel', 'Rezistory paralelně'), wiki: 'Series_and_parallel_circuits',
  html: t('<p>Side by side (both legs in the same two strips), the current has <b>two paths</b>, so more of it flows:</p><p class="formula">1/R = 1/R<sub>1</sub> + 1/R<sub>2</sub></p><p>Two equal resistors in parallel make <b>half</b> the resistance: two 1 kΩ make 500 Ω.</p>', '<p>Vedle sebe (obě nožičky ve stejných dvou pruzích) má proud <b>dvě cesty</b>, takže ho teče víc:</p><p class="formula">1/R = 1/R<sub>1</sub> + 1/R<sub>2</sub></p><p>Dva stejné rezistory paralelně dají <b>poloviční</b> odpor: dva 1 kΩ dají 500 Ω.</p>'),
};

export const SP_SERIES: ChallengeDef = {
  id: 'sp-series',
  title: t('Only 220 Ω on the shelf', 'V šuplíku jen 220 Ω'),
  brief: t('The parts bin has only 220 Ω resistors, and one alone lets about 32 mA through, which burns an LED. Find a way to light the LED safely anyway.', 'V zásobníku součástek jsou jen rezistory 220 Ω a jeden samotný pustí asi 32 mA, což LED spálí. Najdi způsob, jak LED přesto bezpečně rozsvítit.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Series & Parallel', 'Sériově a paralelně'),
    body: t('Real projects rarely have exactly the part you need. Combine resistors to make new values, and run several LEDs from one battery, knowing where the current goes.', 'Ve skutečných projektech máš málokdy po ruce přesně tu součástku, kterou potřebuješ. Kombinuj rezistory a vytvoř nové hodnoty, a napájej několik LED z jedné baterie s přehledem o tom, kudy teče proud.'),
    tools: [t('Several resistors at once', 'Několik rezistorů najednou'), t('More LEDs', 'Víc LED')],
    knowledge: [t('Resistors in series', 'Rezistory v sérii'), t('Resistors in parallel', 'Rezistory paralelně'), t('LEDs in series', 'LED v sérii'), t('Currents add up', 'Proudy se sčítají')],
  },
  success: t('Two 220 Ω in series make 440 Ω: (9 V − 2 V) / 440 Ω ≈ 16 mA. In series, resistances add.', 'Dva 220 Ω v sérii dají 440 Ω: (9 V − 2 V) / 440 Ω ≈ 16 mA. V sérii se odpory sčítají.'),
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 220 }],
  goals: [
    { id: 'lit', label: t('The LED is lit', 'LED svítí'), met: ledLit },
    { id: 'safe', label: t('LED current at most 20 mA', 'Proud LED nejvýš 20 mA'), met: ledSafe },
    noBurnt,
  ],
  knowledge: [
    SERIES_CARD,
    {
      title: t('Same current', 'Stejný proud'), wiki: 'Electric_current',
      html: t('<p>Parts in series share <b>one</b> current, like cars on a single-lane road: whatever passes the first resistor must pass the second one too.</p>', '<p>Součástky v sérii sdílejí <b>jeden</b> proud, jako auta na jednopruhové silnici: co projede prvním rezistorem, musí projet i druhým.</p>'),
    },
    PARALLEL_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (ctx.sim.newlyBurnt.length && resistors(ctx.circuit).length < 2) {
      return { level: 'bad', text: t('Pop! One 220 Ω lets about 32 mA through: too much. What if the current had to squeeze through two of them, one after another?', 'Puk! Jeden 220 Ω pustí asi 32 mA: to je moc. Co kdyby se proud musel protlačit dvěma, jedním po druhém?') };
    }
    if (trouble) return trouble;
    const h = circuitHint(ctx);
    if (anyHot(ctx) && resistors(ctx.circuit).length >= 2) {
      return { level: 'warn', text: t('Still too bright. Are the resistors one after the other (in series)? Side by side they let even more current through.', 'Pořád moc jasná. Jsou rezistory jeden za druhým (v sérii)? Vedle sebe pustí proudu ještě víc.') };
    }
    return h;
  },
};

export const SP_PARALLEL: ChallengeDef = {
  id: 'sp-parallel',
  title: t('Brighter with 1 kΩ', 'Jasněji s 1 kΩ'),
  brief: t('This time there is only 1 kΩ. One gives a weak 7 mA. Make the LED shine brighter, between 12 and 20 mA, using only 1 kΩ resistors.', 'Tentokrát máš jen 1 kΩ. Jeden dá slabých 7 mA. Rozsviť LED jasněji, mezi 12 a 20 mA, jen s rezistory 1 kΩ.'),
  success: t('Two 1 kΩ side by side make 500 Ω: about 14 mA. In parallel the current has two paths, so the total resistance drops.', 'Dva 1 kΩ vedle sebe dají 500 Ω: asi 14 mA. Paralelně má proud dvě cesty, takže celkový odpor klesne.'),
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'lit', label: t('The LED is lit', 'LED svítí'), met: ledLit },
    { id: 'bright', label: t('LED current between 12 and 20 mA', 'Proud LED mezi 12 a 20 mA'), met: (ctx) => safeLeds(ctx).some((p) => ledCurrent(ctx, p) >= 0.012) && !anyHot(ctx) },
    noBurnt,
  ],
  knowledge: [PARALLEL_CARD, SERIES_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const lit = safeLeds(ctx)[0];
    if (lit && !anyHot(ctx)) {
      const i = ledCurrent(ctx, lit);
      if (i >= 0.012) return { level: 'good', text: t(`${formatAmps(i)}: bright and safe.`, `${formatAmps(i)}: jasně a bezpečně.`) };
      return {
        level: 'info',
        text: t(`${formatAmps(i)}: lit, but dim. More resistors in series would make it dimmer still. How else can two resistors be connected?`, `${formatAmps(i)}: svítí, ale slabě. Víc rezistorů v sérii by ji ještě ztlumilo. Jak jinak se dají dva rezistory zapojit?`),
      };
    }
    if (anyHot(ctx)) return { level: 'warn', text: t('Too bright: three 1 kΩ in parallel make only 333 Ω. Take one out.', 'Moc jasná: tři 1 kΩ paralelně dají jen 333 Ω. Jeden vyndej.') };
    return circuitHint(ctx);
  },
};

export const SP_LED_CHAIN: ChallengeDef = {
  id: 'sp-led-chain',
  title: t('Two LEDs, one resistor', 'Dvě LED, jeden rezistor'),
  brief: t('Light two LEDs with a single resistor, both within 20 mA. Hint: each red LED takes about 2 V of the 9.', 'Rozsviť dvě LED s jediným rezistorem, obě nejvýš na 20 mA. Nápověda: každá červená LED si z 9 V vezme asi 2 V.'),
  success: t('In series both LEDs carry the same current, and each takes its 2 V: the resistor gets 9 − 2 − 2 = 5 V. With 330 Ω that is about 15 mA.', 'V sérii teče oběma LED stejný proud a každá si vezme svoje 2 V: na rezistor zbude 9 − 2 − 2 = 5 V. S 330 Ω je to asi 15 mA.'),
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'two', label: t('Two LEDs lit', 'Svítí dvě LED'), met: (ctx) => leds(ctx.circuit).filter((p) => isLit(ctx, p)).length >= 2 },
    { id: 'safe', label: t('Every LED at most 20 mA', 'Každá LED nejvýš 20 mA'), met: (ctx) => safeLeds(ctx).length >= 2 && !anyHot(ctx) },
    { id: 'one', label: t('Only one resistor on the board', 'Na desce jen jeden rezistor'), met: (ctx) => resistors(ctx.circuit).length === 1 },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('LEDs in series', 'LED v sérii'), wiki: 'LED_circuit',
      html: t('<p>Chain LEDs + to −, one after another: each takes about <b>2 V</b>, and the resistor takes the rest.</p><p class="formula">I = (9 V − 2 V − 2 V) / R</p>', '<p>Řaď LED za sebe, + na −: každá si vezme asi <b>2 V</b> a rezistor zbytek.</p><p class="formula">I = (9 V − 2 V − 2 V) / R</p>'),
    },
    {
      title: t('Why not side by side?', 'Proč ne vedle sebe?'), wiki: 'LED_circuit',
      html: t('<p>Two LEDs in parallel on one resistor share its current, but real LEDs are never exactly alike: the one that conducts a bit more grabs most of it. Give each parallel LED its own resistor.</p>', '<p>Dvě LED paralelně na jednom rezistoru si dělí jeho proud, jenže skutečné LED nejsou nikdy úplně stejné: ta, která vede o trochu líp, si vezme většinu. Dej každé paralelní LED vlastní rezistor.</p>'),
    },
    SERIES_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const n = resistors(ctx.circuit).length;
    const lit = leds(ctx.circuit).filter((p) => isLit(ctx, p));
    if (n > 1) return { level: 'info', text: t(`${n} resistors on the board: this time, use just one for both LEDs.`, `Na desce ${csPlural(n, 'je', 'jsou', 'je')} ${n} ${csPlural(n, 'rezistor', 'rezistory', 'rezistorů')}: tentokrát použij pro obě LED jen jeden.`) };
    if (lit.length >= 2 && anyHot(ctx)) return { level: 'warn', text: t('Both lit, but too bright: 5 V is left for the resistor. Which value gives at most 20 mA?', 'Obě svítí, ale moc jasně: na rezistor zbývá 5 V. Která hodnota dá nejvýš 20 mA?') };
    if (lit.length >= 2) return { level: 'good', text: t(`Both LEDs glow at ${formatAmps(ledCurrent(ctx, lit[0]))}.`, `Obě LED svítí s proudem ${formatAmps(ledCurrent(ctx, lit[0]))}.`) };
    if (lit.length === 1) return { level: 'info', text: t('One LED glows. Put the second one in the same loop, + leg towards the first LED’s − leg.', 'Jedna LED svítí. Dej druhou do stejné smyčky, nožičkou + k nožičce − první LED.') };
    return circuitHint(ctx);
  },
};

export const SP_THREE_LEDS: ChallengeDef = {
  id: 'sp-three-leds',
  title: t('Three lights, small battery', 'Tři světla, malá baterie'),
  brief: t('Light three LEDs, each within 20 mA, while the battery supplies at most 30 mA in total. Currents in parallel branches add up.', 'Rozsviť tři LED, každou nejvýš na 20 mA, přičemž baterie dodá celkem nejvýš 30 mA. Proudy v paralelních větvích se sčítají.'),
  success: t('Every branch draws its own current, and the battery supplies the sum. Gentle currents (or LEDs in series) keep the battery happy.', 'Každá větev odebírá svůj proud a baterie dodává jejich součet. Šetrné proudy (nebo LED v sérii) baterii potěší.'),
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'three', label: t('Three LEDs lit', 'Svítí tři LED'), met: (ctx) => leds(ctx.circuit).filter((p) => isLit(ctx, p)).length >= 3 },
    { id: 'safe', label: t('Every LED at most 20 mA', 'Každá LED nejvýš 20 mA'), met: (ctx) => safeLeds(ctx).length >= 3 && !anyHot(ctx) },
    { id: 'budget', label: t('Battery current at most 30 mA', 'Proud z baterie nejvýš 30 mA'), met: (ctx) => ctx.sim.batteryCurrent <= 0.03 && safeLeds(ctx).length >= 3 },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('Currents add up', 'Proudy se sčítají'), wiki: 'Kirchhoff%27s_circuit_laws',
      html: t('<p>Where branches split, the current splits; where they join, it adds up again. The battery supplies the <b>sum</b> of all branches:</p><p class="formula">I<sub>battery</sub> = I<sub>1</sub> + I<sub>2</sub> + I<sub>3</sub></p><p>This is Kirchhoff’s current law.</p>', '<p>Kde se větve rozdělují, rozdělí se i proud; kde se spojují, zase se sečte. Baterie dodává <b>součet</b> všech větví:</p><p class="formula">I<sub>baterie</sub> = I<sub>1</sub> + I<sub>2</sub> + I<sub>3</sub></p><p>To je Kirchhoffův zákon o proudu (1. Kirchhoffův zákon).</p>'),
    },
    {
      title: t('Battery budget', 'Rozpočet baterie'), wiki: 'Ampere_hour',
      html: t('<p>A 9 V battery holds roughly 500 mAh: at 30 mA it lasts about 16 hours, at 45 mA only 11.</p>', '<p>Baterie 9 V má kapacitu zhruba 500 mAh: při 30 mA vydrží asi 16 hodin, při 45 mA jen 11.</p>'),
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
      return { level: 'warn', text: t(`All three glow, but the battery supplies ${total}. Each branch adds its share: make each one draw less.`, `Všechny tři svítí, ale baterie dodává ${total}. Každá větev přidává svůj díl: ať každá odebírá míň.`) };
    }
    if (lit.length >= 3) return { level: 'good', text: t(`Three LEDs on ${total} in total.`, `Tři LED celkem na ${total}.`) };
    if (lit.length > 0) return { level: 'info', text: t(`${lit.length} of 3 lit, battery current ${total}. Add the next one.`, `Svítí ${lit.length} ze 3, proud z baterie ${total}. Přidej další.`) };
    return circuitHint(ctx);
  },
};

// ====================================================================== Switches

const controls = (c: Circuit): Part[] => c.parts.filter((p) => (p.kind === 'switch' || p.kind === 'spdt' || p.kind === 'button') && !p.burnt);

/** Whether some LED would be lit with the given switches and buttons closed (and all others open). */
function litWith(ctx: GoalCtx, closed: ReadonlySet<string>): boolean {
  // Relays start released, then settle according to their coils.
  const parts = ctx.circuit.parts.map((p) =>
    p.kind === 'switch' || p.kind === 'spdt' || p.kind === 'button' ? { ...p, closed: closed.has(p.id) } : p.kind === 'relay' ? { ...p, closed: false } : p,
  );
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
  title: t('Switches', 'Spínače'), wiki: 'Switch', // i18n-ignore
  html: t('<p>A switch is a gap you can close. <b>Closed</b> (on), it is a plain wire; <b>open</b> (off), nothing flows through it.</p><p>Put it <b>in series</b> with what it controls: it breaks the loop when off.</p>', '<p>Spínač je mezera, kterou můžeš uzavřít. <b>Sepnutý</b> (zapnuto) je obyčejný drát; <b>rozepnutý</b> (vypnuto) jím nic neteče.</p><p>Zapoj ho <b>do série</b> s tím, co ovládá: když je vypnutý, přeruší smyčku.</p>'),
};
const BUTTON_CARD: KnowledgeCard = {
  title: t('Push buttons', 'Tlačítka'), wiki: 'Push-button', // i18n-ignore
  html: t('<p>A push button is a switch that only stays closed while you hold it (<b>momentary</b>). Hold the pointer on it, or select it and hold <b>Space</b>.</p>', '<p>Tlačítko je spínač, který je sepnutý jen po dobu, co ho držíš (<b>bez aretace</b>). Podrž na něm ukazatel, nebo ho vyber a drž <b>mezerník</b>.</p>'),
};

export const SW_LIGHT: ChallengeDef = {
  id: 'sw-light',
  title: t('Light switch', 'Vypínač světla'),
  brief: t('Build the LED circuit with a slide switch, so that the switch turns the LED on and off. Tap the switch to flip it.', 'Postav obvod s LED a posuvným spínačem tak, aby spínač LED zapínal a vypínal. Klepnutím spínač přepneš.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Switches', 'Spínače'),
    body: t('A circuit that is always on is not very useful. Switches and buttons let you decide when the current flows, and combined, they already make simple logic.', 'Obvod, který je pořád zapnutý, moc užitečný není. Spínači a tlačítky rozhoduješ, kdy proud teče, a když je zkombinuješ, vznikne už jednoduchá logika.'),
    tools: [t('Slide switch (on/off)', 'Posuvný spínač (zap/vyp)'), t('Push button (on while held)', 'Tlačítko (sepnuté, dokud ho držíš)')],
    knowledge: [t('Open and closed', 'Rozepnuto a sepnuto'), t('Switch in series', 'Spínač v sérii'), t('Momentary buttons', 'Tlačítka bez aretace'), t('OR and AND', 'OR a AND')],
  },
  success: t('The switch opens and closes the loop. Every light switch in your home does exactly this.', 'Spínač rozpojuje a spojuje smyčku. Přesně tohle dělá každý vypínač světla u vás doma.'),
  battery: BATTERY,
  toolbox: [{ kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'control', label: t('Off: LED dark. On: LED lit', 'Vypnuto: LED nesvítí. Zapnuto: LED svítí'), met: (ctx) => controls(ctx.circuit).some((p) => p.kind === 'switch') && obeys(ctx, (s) => s.every(Boolean)) },
    { id: 'on', label: t('Turn the light on (safely)', 'Rozsviť světlo (bezpečně)'), met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).some((p) => p.kind === 'switch' && p.closed) },
    noBurnt,
  ],
  knowledge: [SWITCH_CARD, BUTTON_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const sw = controls(ctx.circuit).find((p) => p.kind === 'switch');
    if (!sw) return leds(ctx.circuit).length ? { level: 'info', text: t('Now add the slide switch into the loop, so the current has to go through it.', 'Teď přidej do smyčky posuvný spínač, aby jím proud musel projít.') } : circuitHint(ctx);
    const works = obeys(ctx, (s) => s.every(Boolean));
    if (works && sw.closed) return { level: 'good', text: t('Click! The switch controls the light.', 'Cvak! Spínač ovládá světlo.') };
    if (works) return { level: 'info', text: t('Wired right. Tap the switch to turn the light on.', 'Zapojeno správně. Klepni na spínač a rozsviť světlo.') };
    if (ledLit(ctx) && !sw.closed) return { level: 'warn', text: t('The LED is lit while the switch is off: the current goes around the switch. Put the switch in the loop, in series.', 'LED svítí, i když je spínač vypnutý: proud jde kolem spínače. Dej spínač do smyčky, do série.') };
    if (ledLit(ctx)) return { level: 'info', text: t('Lit. Does it go dark when you switch off? If not, the switch is not in the loop.', 'Svítí. Zhasne, když vypneš? Pokud ne, spínač není ve smyčce.') };
    if (!sw.closed) return { level: 'info', text: t('The switch is off, so no current flows. Tap it to turn it on.', 'Spínač je vypnutý, takže neteče žádný proud. Klepnutím ho zapni.') };
    return circuitHint(ctx);
  },
};

export const SW_DOORBELL: ChallengeDef = {
  id: 'sw-doorbell',
  title: t('Doorbell', 'Zvonek'),
  brief: t('A push button only conducts while held. Wire it so the LED lights only while you press the button.', 'Tlačítko vede proud, jen dokud ho držíš. Zapoj ho tak, aby LED svítila jen při stisknutém tlačítku.'),
  success: t('Momentary contact: on only while pressed. Doorbells, keyboards and game controllers all work like this.', 'Kontakt bez aretace: sepnutý, jen dokud je stisknutý. Takhle fungují zvonky, klávesnice i herní ovladače.'),
  battery: BATTERY,
  toolbox: [{ kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'control', label: t('LED lit only while the button is held', 'LED svítí jen při stisknutém tlačítku'), met: (ctx) => controls(ctx.circuit).some((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean)) },
    { id: 'press', label: t('Press it: the LED lights (safely)', 'Stiskni ho: LED se rozsvítí (bezpečně)'), latch: true, met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).some((p) => p.kind === 'button' && p.closed) },
    noBurnt,
  ],
  knowledge: [BUTTON_CARD, SWITCH_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const btn = controls(ctx.circuit).find((p) => p.kind === 'button');
    if (!btn) return leds(ctx.circuit).length ? { level: 'info', text: t('Add the push button into the loop.', 'Přidej do smyčky tlačítko.') } : circuitHint(ctx);
    const works = obeys(ctx, (s) => s.every(Boolean));
    if (works && btn.closed) return { level: 'good', text: t('Ding-dong! Lit while held.', 'Crrr! Svítí, dokud držíš.') };
    if (works) return { level: 'info', text: t('Wired right. Hold the pointer on the button (or select it and hold Space).', 'Zapojeno správně. Podrž ukazatel na tlačítku (nebo ho vyber a drž mezerník).') };
    if (ledLit(ctx) && !btn.closed) return { level: 'warn', text: t('The LED is lit without pressing: the current goes around the button. Put it in series.', 'LED svítí i bez stisknutí: proud jde kolem tlačítka. Zapoj ho do série.') };
    return { level: 'info', text: t('Press and hold the button. If the LED stays dark, check the loop: + → resistor → LED → button → −.', 'Stiskni a drž tlačítko. Pokud LED zůstane tmavá, zkontroluj smyčku: + → rezistor → LED → tlačítko → −.') };
  },
};

export const SW_EITHER: ChallengeDef = {
  id: 'sw-either',
  title: t('Front door, back door', 'Přední a zadní dveře'),
  brief: t('Two push buttons, one LED. Pressing either button must light it: the front door OR the back door.', 'Dvě tlačítka, jedna LED. Stisk kteréhokoli tlačítka ji musí rozsvítit: přední NEBO zadní dveře.'),
  success: t('Buttons in parallel give the current two paths: either one closes the loop. That is OR logic.', 'Tlačítka paralelně dávají proudu dvě cesty: smyčku uzavře kterékoli z nich. To je logika OR.'),
  battery: BATTERY,
  toolbox: [{ kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'two', label: t('Two buttons on the board', 'Na desce dvě tlačítka'), met: (ctx) => controls(ctx.circuit).filter((p) => p.kind === 'button').length === 2 },
    { id: 'or', label: t('Either button lights the LED; none, dark', 'Kterékoli tlačítko rozsvítí LED; žádné, tma'), met: (ctx) => controls(ctx.circuit).length === 2 && obeys(ctx, (s) => s.some(Boolean)) },
    { id: 'press', label: t('Try it: press a button', 'Vyzkoušej: stiskni tlačítko'), latch: true, met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).some((p) => p.closed) },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('OR: in parallel', 'OR: paralelně'), wiki: 'OR_gate',
      html: t('<p>Two switches side by side (both connecting the same two strips) give the current two roads. Closing <b>either</b> one completes the loop.</p><p class="formula">LED = A OR B</p>', '<p>Dva spínače vedle sebe (oba spojují stejné dva pruhy) dávají proudu dvě cesty. Sepnutí <b>kteréhokoli</b> z nich uzavře smyčku.</p><p class="formula">LED = A OR B</p>'),
    },
    BUTTON_CARD,
  ],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const n = controls(ctx.circuit).length;
    if (n < 2) return { level: 'info', text: n === 0 ? t('Build the LED loop with a push button in it, then add a second button.', 'Postav smyčku s LED a tlačítkem, pak přidej druhé tlačítko.') : t('Now add the second button, so that it can close the loop too.', 'Teď přidej druhé tlačítko, aby smyčku mohlo uzavřít také.') };
    if (n > 2) return { level: 'info', text: t('Use exactly two buttons.', 'Použij přesně dvě tlačítka.') };
    if (obeys(ctx, (s) => s.some(Boolean))) return { level: 'good', text: t('Either button works. Press one to see.', 'Funguje kterékoli tlačítko. Jedno stiskni a uvidíš.') };
    if (obeys(ctx, (s) => s.every(Boolean))) return { level: 'warn', text: t('Right now both buttons must be held: they are one after another (series). Put them side by side instead.', 'Teď se musí držet obě tlačítka: jsou jedno za druhým (v sérii). Dej je místo toho vedle sebe.') };
    return { level: 'info', text: t('Each button alone must be able to close the loop: connect both between the same two strips.', 'Každé tlačítko samo musí umět uzavřít smyčku: zapoj obě mezi stejné dva pruhy.') };
  },
};

export const SW_ARMED: ChallengeDef = {
  id: 'sw-armed',
  title: t('Safety switch', 'Bezpečnostní spínač'),
  brief: t('Like a machine with a safety catch: the LED may light only when the switch is on AND the button is held.', 'Jako stroj s pojistkou: LED smí svítit, jen když je spínač zapnutý A ZÁROVEŇ je stisknuté tlačítko.'),
  success: t('Switch and button in series: the current has to pass both, so both must be closed. That is AND logic.', 'Spínač a tlačítko v sérii: proud musí projít oběma, takže oba musí být sepnuté. To je logika AND.'),
  battery: BATTERY,
  toolbox: [{ kind: 'switch' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    {
      id: 'and',
      label: t('Lit only with switch on AND button held', 'Svítí jen se zapnutým spínačem A ZÁROVEŇ stisknutým tlačítkem'),
      met: (ctx) => {
        const cs = controls(ctx.circuit);
        return cs.length === 2 && cs.some((p) => p.kind === 'switch') && cs.some((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean));
      },
    },
    { id: 'press', label: t('Try it: arm and press', 'Vyzkoušej: odjisti a stiskni'), latch: true, met: (ctx) => ledSafe(ctx) && controls(ctx.circuit).length === 2 && controls(ctx.circuit).every((p) => p.closed) },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('AND: in series', 'AND: v sérii'), wiki: 'AND_gate',
      html: t('<p>Two switches one after another: the current must pass <b>both</b>, so both have to be closed.</p><p class="formula">LED = A AND B</p>', '<p>Dva spínače jeden za druhým: proud musí projít <b>oběma</b>, takže oba musí být sepnuté.</p><p class="formula">LED = A AND B</p>'),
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
    if (!sw || !btn) return { level: 'info', text: t('You need one slide switch and one push button in the LED loop.', 'Ve smyčce s LED potřebuješ jeden posuvný spínač a jedno tlačítko.') };
    if (cs.length > 2) return { level: 'info', text: t('Use exactly one switch and one button.', 'Použij přesně jeden spínač a jedno tlačítko.') };
    if (obeys(ctx, (s) => s.every(Boolean))) {
      if (!sw.closed) return { level: 'info', text: t('Wired right. Turn the switch on, then hold the button.', 'Zapojeno správně. Zapni spínač a pak drž tlačítko.') };
      return btn.closed ? { level: 'good', text: t('Armed and pressed: light!', 'Odjištěno a stisknuto: světlo!') } : { level: 'info', text: t('Armed. Now hold the button.', 'Odjištěno. Teď drž tlačítko.') };
    }
    if (obeys(ctx, (s) => s.some(Boolean))) return { level: 'warn', text: t('Either one lights it now: they are side by side (parallel). Put them one after another.', 'Teď ji rozsvítí kterýkoli z nich: jsou vedle sebe (paralelně). Dej je jeden za druhý.') };
    return { level: 'info', text: t('Make the loop pass through the switch and then the button: + → resistor → LED → switch → button → −.', 'Veď smyčku přes spínač a potom přes tlačítko: + → rezistor → LED → spínač → tlačítko → −.') };
  },
};

// ====================================================================== Side hex: Continuity

/** Whether the two probes sit in the strips of holes a and b (either way round, different strips). */
function probesOnStrips(ctx: GoalCtx, a: HoleId, b: HoleId): boolean {
  const m = ctx.meter;
  if (!m) return false;
  const red = probeHole(m.red);
  const black = probeHole(m.black);
  if (!red || !black) return false;
  const [sr, sb, sa, sz] = [stripOf(red), stripOf(black), stripOf(a), stripOf(b)];
  return sa !== sz && ((sr === sa && sb === sz) || (sr === sz && sb === sa));
}

const wires = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'wire');
const ohmMode = (ctx: GoalCtx): boolean => ctx.meter?.mode === 'ohm';

const CONTINUITY_CARD: KnowledgeCard = {
  title: t('Continuity beep', 'Pípání při prozvánění'), wiki: 'Continuity_test',
  html: t('<p>In the <b>Ω</b> position this meter <b>beeps</b> when the probes see less than about 50 Ω: a connection. <b>OL</b> means no connection at all.</p><p>Electricians call it “beeping out” a wire.</p>', '<p>V poloze <b>Ω</b> tenhle multimetr <b>pípne</b>, když mezi hroty naměří méně než asi 50 Ω: spojení. <b>OL</b> znamená, že spojení není vůbec žádné.</p><p>Elektrikáři tomu říkají „prozvonit“ drát.</p>'),
};
const POWER_OFF_CARD: KnowledgeCard = {
  title: t('Power off first', 'Nejdřív vypnout napájení'), wiki: 'Ohmmeter', // i18n-ignore
  html: t('<p>Resistance and continuity are measured on <b>unpowered</b> circuits. With voltage across the probes the meter shows <b>Err</b>.</p><p>That is why this circuit starts unplugged: connect the power only when you have repaired it.</p>', '<p>Odpor a vodivost se měří na obvodech <b>bez napájení</b>. Je-li mezi hroty napětí, multimetr ukáže <b>Err</b>.</p><p>Proto tenhle obvod začíná odpojený: napájení připoj, až ho opravíš.</p>'),
};

/**
 * The LED loop of the broken-wire challenge: resistor, LED, then a chain of jumpers back to −.
 * It starts unplugged (no wire from the + rail): resistance is only measured without power.
 */
const POWER_HOLE = 'j6';
const DEAD_CIRCUIT: Part[] = [
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h6', 'h10'], ohms: 470 },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['f10', 'f11'] },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j11', 'j14'], color: '#2856C4' },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['i14', 'i18'], color: '#2E8B3A' },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['h18', 'h22'], color: '#E3B81E', broken: true },
  { id: 'w5', kind: 'wire', label: 'W5', legs: ['j22', 'j25'], color: '#E8761C' },
  { id: 'w6', kind: 'wire', label: 'W6', legs: ['i25', 'bn25'], color: '#1F1F1F' },
];

export const CT_BROKEN_WIRE: ChallengeDef = {
  id: 'ct-broken-wire',
  title: t('The dead circuit', 'Mrtvý obvod'),
  brief: t('This LED circuit never worked: one jumper wire is broken inside its insulation. It looks fine but conducts nothing. The circuit is unplugged, so you can measure safely: find the broken wire with the continuity beep, replace it, then plug in the power (+ rail to column 6).', 'Tenhle obvod s LED nikdy nefungoval: jedna propojka je uvnitř izolace přerušená. Vypadá v pořádku, ale nevede vůbec nic. Obvod je odpojený, takže můžeš bezpečně měřit: najdi přerušený drát prozváněním, vyměň ho a pak připoj napájení (lištu + ke sloupci 6).'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Continuity', 'Prozvánění'),
    body: t('Wires break, joints crack, strips wear out. You cannot see it, but the meter can: in the Ω position it beeps when two points are connected.', 'Dráty se lámou, spoje praskají, pruhy se opotřebují. Ty to nevidíš, ale multimetr ano: v poloze Ω pípne, když jsou dva body spojené.'),
    tools: [t('Continuity beep (in the Ω position)', 'Pípání při prozvánění (v poloze Ω)')],
    knowledge: [t('Beeping out wires', 'Prozvánění drátů'), t('Power off before measuring Ω', 'Před měřením Ω vypni napájení')],
  },
  success: t('Beep, beep, silence: the silent wire was the broken one. Checking continuity is the first thing to do when a circuit that should work does not.', 'Píp, píp, ticho: ten tichý drát byl ten přerušený. Prozvonění je první, co uděláš, když obvod, který by měl fungovat, nefunguje.'),
  battery: BATTERY,
  initial: DEAD_CIRCUIT,
  meter: true,
  toolbox: [],
  goals: [
    {
      id: 'good',
      label: t('Beep out a good wire (probes on both its ends)', 'Prozvoň dobrý drát (hroty na oba jeho konce)'),
      latch: true,
      met: (ctx) => ohmMode(ctx) && Boolean(ctx.reading?.beep) && wires(ctx.circuit).some((w) => !w.broken && probesOnStrips(ctx, w.legs[0], w.legs[1])),
    },
    {
      id: 'found',
      label: t('Find the broken wire: no beep, OL', 'Najdi přerušený drát: žádné pípnutí, OL'),
      latch: true,
      met: (ctx) => ohmMode(ctx) && ctx.reading?.status === 'OL' && wires(ctx.circuit).some((w) => w.broken && probesOnStrips(ctx, w.legs[0], w.legs[1])),
    },
    { id: 'fixed', label: t('Replace it and plug in the power: the LED glows', 'Vyměň ho a připoj napájení: LED svítí'), met: (ctx) => ledSafe(ctx) },
  ],
  knowledge: [CONTINUITY_CARD, POWER_OFF_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const r = ctx.reading!;
    const broken = wires(ctx.circuit).find((w) => w.broken);
    const found = ctx.latched?.has('found') ?? false;
    if (ctx.sim.short || ctx.circuit.parts.some((p) => p.burnt)) return circuitHint(ctx);
    if (!broken && !found) {
      return { level: 'warn', text: t('The broken wire is gone before the meter found it. Press Reset and find it by measuring: across the broken wire the meter shows OL.', 'Přerušený drát zmizel dřív, než ho multimetr našel. Stiskni Obnovit a najdi ho měřením: na přerušeném drátu ukáže multimetr OL.') };
    }
    if (ledSafe(ctx)) return { level: 'good', text: t('The LED glows: circuit repaired.', 'LED svítí: obvod je opravený.') };
    if (r.status === 'FUSE') return meterTrouble(ctx)!;
    if (r.status === 'Err') { // i18n-ignore
      return { level: 'warn', text: t('Err: there is voltage across the probes, so resistance cannot be measured. Unplug the power again: remove the wire from the + rail.', 'Err: mezi hroty je napětí, takže odpor změřit nejde. Znovu odpoj napájení: odstraň drát z lišty +.') };
    }
    if (!broken) return { level: 'info', text: t(`Repaired! Now plug in the power: draw a wire from the + rail (bottom red line) to column 6 (e.g. ${POWER_HOLE}).`, `Opraveno! Teď připoj napájení: natáhni drát z lišty + (spodní červená čára) do sloupce 6 (třeba ${POWER_HOLE}).`) };
    if (!ohmMode(ctx)) return { level: 'info', text: t('Turn the dial to Ω. In this position the meter beeps when its probes are connected.', 'Otoč přepínač na Ω. V této poloze multimetr pípne, když jsou jeho hroty spojené.') };
    if (broken && probesOnStrips(ctx, broken.legs[0], broken.legs[1]) && r.status === 'OL') {
      return { level: 'good', text: t(`OL across ${broken.label}: no connection. That one is broken. Remove it and draw a new wire in its place.`, `OL na ${broken.label}: žádné spojení. Tenhle je přerušený. Odstraň ho a natáhni na jeho místo nový drát.`) };
    }
    if (r.beep) return { level: 'good', text: t('Beep! Those two points are connected. Try the next wire: one probe in each end’s strip.', 'Píp! Tyhle dva body jsou spojené. Zkus další drát: po jednom hrotu do pruhu každého konce.') };
    return { level: 'info', text: t('Put one probe in a hole next to one end of a wire, and the other next to its other end (same strips). A good wire beeps.', 'Dej jeden hrot do otvoru vedle jednoho konce drátu a druhý vedle jeho druhého konce (stejné pruhy). Dobrý drát pípne.') };
  },
};

/** An LED loop with a sneaky short across the LED, hidden among decoy wires. */
const SHORT_CHAIN = ['s1', 's2', 's3'];
const DECOYS = ['x1', 'x2', 'x3', 'x4'];
const SNEAKY_SHORT: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp6', 'j6'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h6', 'h10'], ohms: 470 },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['f10', 'f11'] },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j11', 'bn11'], color: '#1F1F1F' },
  { id: 's1', kind: 'wire', label: 'W3', legs: ['i10', 'a14'], color: '#2856C4' },
  { id: 's2', kind: 'wire', label: 'W4', legs: ['c14', 'c21'], color: '#E3B81E' },
  { id: 's3', kind: 'wire', label: 'W5', legs: ['e21', 'g11'], color: '#2E8B3A' },
  { id: 'x1', kind: 'wire', label: 'W6', legs: ['b4', 'b9'], color: '#2E8B3A' },
  { id: 'x2', kind: 'wire', label: 'W7', legs: ['d17', 'h17'], color: '#2856C4' },
  { id: 'x3', kind: 'wire', label: 'W8', legs: ['a24', 'a28'], color: '#E8761C' },
  { id: 'x4', kind: 'wire', label: 'W9', legs: ['e25', 'i23'], color: '#7A3FA8' },
];

export const CT_HIDDEN_SHORT: ChallengeDef = {
  id: 'ct-hidden-short',
  title: t('The sneaky short', 'Záludný zkrat'),
  brief: t('The LED stays dark although everything looks right. Measure across the LED: if it beeps, something connects its legs. Find the one wire that does it and remove only that one.', 'LED nesvítí, přestože všechno vypadá správně. Změř to na LED: když pípne, něco spojuje její nožičky. Najdi ten jeden drát, který to dělá, a odstraň jen ten.'),
  success: t('A short across the LED took all the current around it. Beeping across a part that should not beep is the fastest way to find one.', 'Zkrat přes LED vedl všechen proud kolem ní. Pípnutí na součástce, která by pípat neměla, je nejrychlejší způsob, jak zkrat najít.'),
  battery: BATTERY,
  initial: SNEAKY_SHORT,
  meter: true,
  toolbox: [],
  goals: [
    {
      id: 'beep',
      label: t('Beep across the LED: 0 Ω means a short', 'Pípnutí na LED: 0 Ω znamená zkrat'),
      latch: true,
      met: (ctx) => {
        const d = leds(ctx.circuit)[0];
        return ohmMode(ctx) && Boolean(ctx.reading?.beep) && Boolean(d) && probesOnStrips(ctx, d.legs[0], d.legs[1]);
      },
    },
    { id: 'lit', label: t('The LED glows', 'LED svítí'), met: (ctx) => ledSafe(ctx) },
    {
      id: 'only',
      label: t('Remove only the one wire causing it', 'Odstraň jen ten jeden drát, který ho způsobuje'),
      met: (ctx) => {
        const ids = new Set(ctx.circuit.parts.map((p) => p.id));
        const missing = SNEAKY_SHORT.filter((p) => !ids.has(p.id)).map((p) => p.id);
        return missing.length === 1 && SHORT_CHAIN.includes(missing[0]);
      },
    },
  ],
  knowledge: [
    {
      title: t('Finding a short', 'Hledání zkratu'), wiki: 'Short_circuit',
      html: t('<p>A part that should have resistance but <b>beeps</b> has something connected across it. Then follow every wire from one of its strips until you reach the other.</p>', '<p>Součástka, která by měla mít odpor, ale <b>pípá</b>, má k sobě něco připojeného paralelně. Pak sleduj každý drát z jednoho jejího pruhu, dokud nedojdeš k druhému.</p>'),
    },
    CONTINUITY_CARD,
    MULTIMETER_CARD,
  ],
  hint(ctx) {
    const r = ctx.reading!;
    const d = leds(ctx.circuit)[0];
    const ids = new Set(ctx.circuit.parts.map((p) => p.id));
    if (DECOYS.some((id) => !ids.has(id)) || ['w1', 'w2', 'r1', 'd1'].some((id) => !ids.has(id))) {
      return { level: 'warn', text: t('That wire was innocent. Press Reset and remove only the wire that causes the short.', 'Ten drát byl nevinný. Stiskni Obnovit a odstraň jen drát, který způsobuje zkrat.') };
    }
    if (ledSafe(ctx)) return { level: 'good', text: t('The short is gone and the LED glows.', 'Zkrat je pryč a LED svítí.') };
    if (r.status === 'FUSE') return meterTrouble(ctx)!;
    if (!ohmMode(ctx)) return { level: 'info', text: t('Set the dial to Ω and measure across the LED: one probe in each of its legs’ strips.', 'Nastav přepínač na Ω a změř to na LED: po jednom hrotu do pruhu každé její nožičky.') };
    if (d && probesOnStrips(ctx, d.legs[0], d.legs[1]) && r.beep) {
      return { level: 'good', text: t('Beep! The LED’s legs are connected to each other. Follow the wires leaving the LED’s strips: one path leads back round.', 'Píp! Nožičky LED jsou spojené navzájem. Sleduj dráty, které vedou z pruhů LED: jedna cesta se vrací zpátky.') };
    }
    return { level: 'info', text: t('Probes on the LED’s two strips (columns 10 and 11, rows f–j). An LED should not beep.', 'Hroty na oba pruhy LED (sloupce 10 a 11, řady f–j). LED by pípat neměla.') };
  },
};

// ====================================================================== Side hex: RGB LED

const rgbs = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'rgb');
const COLORS: [LedColor, string][] = [['red', 'r'], ['green', 'g'], ['blue', 'b']];
/** A colour's name for the player (feminine, like barva and LED; `acc` for the accusative). */
function colourName(c: LedColor, acc = false): string {
  const cs: Record<LedColor, [string, string]> = { red: ['červená', 'červenou'], yellow: ['žlutá', 'žlutou'], green: ['zelená', 'zelenou'], blue: ['modrá', 'modrou'] };
  return t(c, cs[c][acc ? 1 : 0]);
}
const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);
/** States of each colour of the first RGB LED on the board. */
function rgbState(ctx: GoalCtx): Record<LedColor, { state: string; i: number }> | null {
  const p = rgbs(ctx.circuit)[0];
  if (!p) return null;
  return Object.fromEntries(
    COLORS.map(([c, k]) => [c, { state: ctx.sim.led.get(`${p.id}:${k}`) ?? 'off', i: ctx.sim.current.get(`${p.id}:${k}`) ?? 0 }]),
  ) as Record<LedColor, { state: string; i: number }>;
}
const colourSafe = (ctx: GoalCtx, c: LedColor): boolean => rgbState(ctx)?.[c].state === 'lit';
const colourDark = (ctx: GoalCtx, c: LedColor): boolean => (rgbState(ctx)?.[c].i ?? 0) < LED_MODEL.dimA;

const RGB_CARD: KnowledgeCard = {
  title: t('Inside an RGB LED', 'Uvnitř RGB LED'), wiki: 'Light-emitting_diode#RGB_systems',
  html: t('<p>Three LEDs share one milky dome: <b>red, green, blue</b>. They share one leg too, the longest one: the <b>common cathode (−)</b>.</p><p>Pins in a row: <b>R, −, G, B</b>.</p>', '<p>Tři LED sdílejí jednu mléčnou baňku: <b>červená, zelená, modrá</b>. Sdílejí i jednu nožičku, tu nejdelší: <b>společnou katodu (−)</b>.</p><p>Vývody v řadě: <b>R, −, G, B</b>.</p>'),
};
const VF_CARD: KnowledgeCard = {
  title: t('Different colours, different volts', 'Jiná barva, jiné napětí'), wiki: 'Light-emitting_diode#Colors_and_materials',
  html: t('<p>Red needs about <b>2 V</b>, green about <b>2.9 V</b>, blue about <b>3.1 V</b>.</p><p>Share one resistor and red, the easiest path, takes almost all the current. Give <b>each colour its own resistor</b>:</p><p class="formula">R = (9 V − V<sub>LED</sub>) / I</p>', '<p>Červená potřebuje asi <b>2 V</b>, zelená asi <b>2.9 V</b>, modrá asi <b>3.1 V</b>.</p><p>Když sdílejí jeden rezistor, červená jako nejsnazší cesta si vezme skoro všechen proud. Dej <b>každé barvě vlastní rezistor</b>:</p><p class="formula">R = (9 V − V<sub>LED</sub>) / I</p>'),
};

function rgbHint(ctx: GoalCtx): Hint | null {
  if (ctx.sim.short || ctx.circuit.parts.some((p) => p.burnt) || ctx.sim.newlyBurnt.length) return circuitHint(ctx);
  const st = rgbState(ctx);
  if (!st) return { level: 'info', text: t('Drag the RGB LED onto the board. Its four pins go into one row: R, −, G, B.', 'Přetáhni RGB LED na desku. Její čtyři vývody patří do jedné řady: R, −, G, B.') };
  const hot = COLORS.find(([c]) => st[c].state === 'hot');
  if (hot) {
    return { level: 'warn', text: t(`${hot[0][0].toUpperCase()}${hot[0].slice(1)} is over 20 mA (${formatAmps(st[hot[0]].i)}): use a bigger resistor for it.`, `${capital(colourName(hot[0]))} má přes 20 mA (${formatAmps(st[hot[0]].i)}): dej jí větší rezistor.`) };
  }
  // Colour pins tied together share one resistor: red (lowest voltage) takes it all.
  const pins = rgbPins(rgbs(ctx.circuit)[0].legs);
  const net = (i: number): string | null => (pins ? ctx.sim.netlist.netOfHole(pins[i]) : null);
  const shared = pins !== null && (net(0) === net(2) || net(0) === net(3) || net(2) === net(3));
  if (shared && COLORS.some(([c]) => colourSafe(ctx, c)) && COLORS.some(([c]) => colourDark(ctx, c))) {
    return { level: 'info', text: t('Two colour pins are connected together, so they share a resistor: the colour with the lowest voltage (red 2 V, then green, then blue) takes all the current. Give each colour its own resistor.', 'Dva barevné vývody jsou spojené dohromady, takže sdílejí rezistor: barva s nejnižším napětím (červená 2 V, pak zelená, pak modrá) si vezme všechen proud. Dej každé barvě vlastní rezistor.') };
  }
  if (COLORS.every(([c]) => colourDark(ctx, c))) {
    return { level: 'info', text: t('Nothing glows yet. The − pin (second) goes to the − rail; each colour pin gets a resistor to the + rail.', 'Zatím nic nesvítí. Vývod − (druhý) patří na lištu −; každý barevný vývod dostane rezistor k liště +.') };
  }
  return null;
}

export const RGB_WHITE: ChallengeDef = {
  id: 'rgb-white',
  title: t('White light', 'Bílé světlo'),
  brief: t('Light all three colours of the RGB LED, each safely within 20 mA: together they mix to white.', 'Rozsviť všechny tři barvy RGB LED, každou bezpečně do 20 mA: dohromady se smíchají v bílou.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: 'RGB LED',
    body: t('One LED, four legs, millions of colours. Inside are three tiny LEDs, red, green and blue, and mixing their light makes every other colour.', 'Jedna LED, čtyři nožičky, miliony barev. Uvnitř jsou tři malinké LED, červená, zelená a modrá, a smícháním jejich světla vznikne jakákoli jiná barva.'),
    tools: [t('RGB LED (common cathode)', 'RGB LED (společná katoda)')],
    knowledge: [t('RGB pinout', 'Zapojení vývodů RGB LED'), t('Forward voltage per colour', 'Napětí v propustném směru podle barvy'), t('Additive colour mixing', 'Aditivní míchání barev')],
  },
  success: t('Red, green and blue light add up to white. Each colour has its own forward voltage, so each gets its own resistor.', 'Červené, zelené a modré světlo se sečtou v bílé. Každá barva má jiný úbytek napětí v propustném směru, a proto každá dostane vlastní rezistor.'),
  battery: BATTERY,
  toolbox: [{ kind: 'rgb' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'red', label: t('Red glows (1–20 mA)', 'Svítí červená (1–20 mA)'), met: (ctx) => colourSafe(ctx, 'red') },
    { id: 'green', label: t('Green glows (1–20 mA)', 'Svítí zelená (1–20 mA)'), met: (ctx) => colourSafe(ctx, 'green') },
    { id: 'blue', label: t('Blue glows (1–20 mA)', 'Svítí modrá (1–20 mA)'), met: (ctx) => colourSafe(ctx, 'blue') },
    noBurnt,
  ],
  knowledge: [RGB_CARD, VF_CARD, { title: t('Adding light', 'Sčítání světla'), wiki: 'Additive_color', html: t('<p>Light mixes by <b>adding</b>: red + green = yellow, red + blue = purple, green + blue = cyan, all three = white.</p><p>Your screen makes every colour this way.</p>', '<p>Světlo se míchá <b>sčítáním</b>: červená + zelená = žlutá, červená + modrá = fialová, zelená + modrá = azurová, všechny tři = bílá.</p><p>Takhle vytváří každou barvu i tvoje obrazovka.</p>') }],
  hint(ctx) {
    const h = rgbHint(ctx);
    if (h) return h;
    const st = rgbState(ctx)!;
    const missing = COLORS.filter(([c]) => st[c].state !== 'lit').map(([c]) => c);
    if (missing.length === 0) return { level: 'good', text: t(`White! Red ${formatAmps(st.red.i)}, green ${formatAmps(st.green.i)}, blue ${formatAmps(st.blue.i)}.`, `Bílá! Červená ${formatAmps(st.red.i)}, zelená ${formatAmps(st.green.i)}, modrá ${formatAmps(st.blue.i)}.`) };
    return { level: 'info', text: t(`Still dark: ${missing.join(', ')}. Each colour pin needs its own path to + through a resistor.`, `Ještě nesvítí: ${missing.map((c) => colourName(c)).join(', ')}. Každý barevný vývod potřebuje vlastní cestu k + přes rezistor.`) };
  },
};

export const RGB_MIX: ChallengeDef = {
  id: 'rgb-mix',
  title: t('Yellow and purple', 'Žlutá a fialová'),
  brief: t('Mix two colours: first yellow (red + green, no blue), then purple (red + blue, no green). Rewire between them, or use switches.', 'Namíchej dvě barvy: nejdřív žlutou (červená + zelená, bez modré), pak fialovou (červená + modrá, bez zelené). Mezi nimi to přepoj, nebo použij spínače.'),
  success: t('Additive mixing: yellow from red and green, purple from red and blue. Switch colours on and off fast enough and you get every shade in between: that is PWM, later.', 'Aditivní míchání: žlutá z červené a zelené, fialová z červené a modré. Když budeš barvy zapínat a vypínat dost rychle, dostaneš i všechny odstíny mezi nimi: to je PWM, přijde později.'),
  battery: BATTERY,
  toolbox: [{ kind: 'rgb' }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 470 }, { kind: 'switch' }],
  goals: [
    { id: 'yellow', label: t('Yellow: red and green on, blue off', 'Žlutá: červená a zelená svítí, modrá ne'), latch: true, met: (ctx) => colourSafe(ctx, 'red') && colourSafe(ctx, 'green') && colourDark(ctx, 'blue') },
    { id: 'purple', label: t('Purple: red and blue on, green off', 'Fialová: červená a modrá svítí, zelená ne'), latch: true, met: (ctx) => colourSafe(ctx, 'red') && colourSafe(ctx, 'blue') && colourDark(ctx, 'green') },
    noBurnt,
  ],
  knowledge: [
    { title: t('Adding light', 'Sčítání světla'), wiki: 'Additive_color', html: t('<p>Red + green = <b>yellow</b>. Red + blue = <b>purple</b> (magenta). Green + blue = <b>cyan</b>.</p>', '<p>Červená + zelená = <b>žlutá</b>. Červená + modrá = <b>fialová</b> (purpurová). Zelená + modrá = <b>azurová</b>.</p>') },
    { title: t('Switch the colours', 'Přepínej barvy'), wiki: 'Switch', html: t('<p>A slide switch in a colour’s path turns that colour on and off without rewiring. Tap it to flip it.</p>', '<p>Posuvný spínač v cestě barvy ji zapíná a vypíná bez přepojování. Klepnutím ho přepneš.</p>') }, // i18n-ignore
    VF_CARD,
    RGB_CARD,
  ],
  hint(ctx) {
    const h = rgbHint(ctx);
    if (h) return h;
    const y = colourSafe(ctx, 'red') && colourSafe(ctx, 'green') && colourDark(ctx, 'blue');
    const p = colourSafe(ctx, 'red') && colourSafe(ctx, 'blue') && colourDark(ctx, 'green');
    if (y) return { level: 'good', text: t('Yellow! Now purple: red and blue on, green off.', 'Žlutá! Teď fialová: červená a modrá svítí, zelená ne.') };
    if (p) return { level: 'good', text: t('Purple! Now yellow: red and green on, blue off.', 'Fialová! Teď žlutá: červená a zelená svítí, modrá ne.') };
    return { level: 'info', text: t('Light exactly two colours: red with green for yellow, red with blue for purple.', 'Rozsviť přesně dvě barvy: červenou se zelenou pro žlutou, červenou s modrou pro fialovou.') };
  },
};

// ====================================================================== Side hex: LED Colours

const USB_5V: Battery = { volts: 5, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
const ledsOf = (c: Circuit, color: LedColor): Part[] => leds(c).filter((p) => (p.ledColor ?? 'red') === color);
/** Current of the brightest LED of a colour (0 when there is none). */
const colorCurrent = (ctx: GoalCtx, color: LedColor): number => Math.max(0, ...ledsOf(ctx.circuit, color).map((p) => ctx.sim.current.get(p.id) ?? 0));
const inRange = (ctx: GoalCtx, color: LedColor, lo: number, hi: number): boolean => {
  const i = colorCurrent(ctx, color);
  return i >= lo && i <= hi;
};

const VF_TABLE_CARD: KnowledgeCard = {
  title: t('Forward voltage by colour', 'Napětí v propustném směru podle barvy'),
  wiki: 'Light-emitting_diode#Colors_and_materials',
  html: t('<p>The colour comes from the semiconductor, and so does the voltage the LED takes:</p><p class="code-table"><span><i style="background:#E0402E"></i>red 2.0 V</span><span><i style="background:#F2C21B"></i>yellow 2.1 V</span><span><i style="background:#3FBF55"></i>green 2.9 V</span><span><i style="background:#3D7BEA"></i>blue 3.1 V</span></p>', '<p>Barva je daná polovodičem, a stejně tak napětí, které si LED vezme:</p><p class="code-table"><span><i style="background:#E0402E"></i>červená 2.0 V</span><span><i style="background:#F2C21B"></i>žlutá 2.1 V</span><span><i style="background:#3FBF55"></i>zelená 2.9 V</span><span><i style="background:#3D7BEA"></i>modrá 3.1 V</span></p>'),
};
const LOW_VOLTAGE_CARD: KnowledgeCard = {
  title: t('Why 5 V makes it matter', 'Proč na tom při 5 V záleží'),
  wiki: 'USB#Power',
  html: t('<p>From 9 V, 2 V or 3 V of LED hardly changes what is left for the resistor. From <b>5 V</b> (a USB port) it does:</p><p class="formula">red: (5 − 2.0) / R &nbsp; blue: (5 − 3.1) / R</p><p>Same resistor, very different currents.</p>', '<p>Z 9 V skoro nezmění, jestli si LED vezme 2 V nebo 3 V, kolik zbude na rezistor. Z <b>5 V</b> (USB port) ano:</p><p class="formula">červená: (5 − 2.0) / R &nbsp; modrá: (5 − 3.1) / R</p><p>Stejný rezistor, velmi rozdílné proudy.</p>'),
};

function colourHint(ctx: GoalCtx, want: [LedColor, number, number][]): Hint {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  for (const [color, lo, hi] of want) {
    const list = ledsOf(ctx.circuit, color);
    if (list.length === 0) return { level: 'info', text: t(`Add the ${color} LED, with its own resistor from the + rail.`, `Přidej ${colourName(color, true)} LED s vlastním rezistorem od lišty +.`) };
    const i = colorCurrent(ctx, color);
    if (i < LED_MODEL.dimA) continue;
    if (i < lo) return { level: 'info', text: t(`The ${color} LED gets only ${formatAmps(i)}. It needs a smaller resistor.`, `${capital(colourName(color))} LED dostává jen ${formatAmps(i)}. Potřebuje menší rezistor.`) };
    if (i > hi) return { level: 'warn', text: t(`The ${color} LED gets ${formatAmps(i)}: too much. Use a bigger resistor for it.`, `${capital(colourName(color))} LED dostává ${formatAmps(i)}: to je moc. Dej jí větší rezistor.`) };
  }
  const dark = want.find(([c]) => colorCurrent(ctx, c) < LED_MODEL.dimA);
  if (dark) return circuitHint({ ...ctx, circuit: { ...ctx.circuit, parts: ctx.circuit.parts.filter((p) => p.kind !== 'led' || (p.ledColor ?? 'red') === dark[0]) } });
  return { level: 'good', text: want.map(([c]) => `${colourName(c)} ${formatAmps(colorCurrent(ctx, c))}`).join(', ') + '.' };
}

export const LC_RAINBOW: ChallengeDef = {
  id: 'lc-rainbow',
  title: t('Three colours from USB', 'Tři barvy z USB'),
  brief: t('A 5 V USB supply this time. Light a red, a green and a blue LED, each with its own resistor, each between 12 and 18 mA.', 'Tentokrát napájení 5 V z USB. Rozsviť červenou, zelenou a modrou LED, každou s vlastním rezistorem a každou mezi 12 a 18 mA.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('LED Colours', 'Barvy LED'),
    body: t('Different colours are made from different materials, and each takes a different voltage. On a 9 V battery you barely notice. On the 5 V of a USB port you must pick a resistor for each colour.', 'Různé barvy vznikají z různých materiálů a každá si vezme jiné napětí. Na 9V baterii to skoro nepoznáš. Na 5 V z USB portu musíš vybrat rezistor pro každou barvu zvlášť.'),
    tools: [t('Red, yellow, green and blue LEDs', 'Červené, žluté, zelené a modré LED'), t('5 V supply', 'Napájení 5 V')],
    knowledge: [t('Forward voltage by colour', 'Napětí v propustném směru podle barvy'), t('One resistor per LED', 'Jeden rezistor na každou LED')],
  },
  success: t('Red needs a bigger resistor than green and blue, because it leaves more of the 5 V for the resistor: R = (5 V − V_LED) / I.', 'Červená potřebuje větší rezistor než zelená a modrá, protože z 5 V nechá rezistoru víc: R = (5 V − V_LED) / I.'),
  battery: USB_5V,
  toolbox: [
    { kind: 'led', ledColor: 'red' },
    { kind: 'led', ledColor: 'green' },
    { kind: 'led', ledColor: 'blue' },
    { kind: 'resistor', ohms: 100 },
    { kind: 'resistor', ohms: 150 },
    { kind: 'resistor', ohms: 220 },
    { kind: 'resistor', ohms: 330 },
  ],
  goals: [
    { id: 'red', label: t('Red LED 12–18 mA', 'Červená LED 12–18 mA'), met: (ctx) => inRange(ctx, 'red', 0.012, 0.018) },
    { id: 'green', label: t('Green LED 12–18 mA', 'Zelená LED 12–18 mA'), met: (ctx) => inRange(ctx, 'green', 0.012, 0.018) },
    { id: 'blue', label: t('Blue LED 12–18 mA', 'Modrá LED 12–18 mA'), met: (ctx) => inRange(ctx, 'blue', 0.012, 0.018) },
    noBurnt,
  ],
  knowledge: [VF_TABLE_CARD, LOW_VOLTAGE_CARD, { title: t("Ohm's law", 'Ohmův zákon'), wiki: 'Ohm%27s_law', html: t('<p class="formula">R = (V<sub>supply</sub> − V<sub>LED</sub>) / I</p><p>Green at 15 mA: (5 − 2.9) / 0.015 = 140 Ω, so the nearest value is 150 Ω.</p>', '<p class="formula">R = (V<sub>zdroj</sub> − V<sub>LED</sub>) / I</p><p>Zelená při 15 mA: (5 − 2.9) / 0.015 = 140 Ω, nejbližší hodnota je tedy 150 Ω.</p>') }],
  hint: (ctx) => colourHint(ctx, [['red', 0.012, 0.018], ['green', 0.012, 0.018], ['blue', 0.012, 0.018]]),
};

/** Spread between the brightest and the dimmest of the given colours. */
const spread = (ctx: GoalCtx, colors: LedColor[]): number => {
  const cur = colors.map((c) => colorCurrent(ctx, c));
  return Math.max(...cur) - Math.min(...cur);
};

export const LC_TRAFFIC: ChallengeDef = {
  id: 'lc-traffic',
  title: t('Even traffic light', 'Vyrovnaný semafor'),
  brief: t('Red, yellow and green on 5 V, each 10–20 mA, and evenly bright: no two currents more than 2 mA apart.', 'Červená, žlutá a zelená na 5 V, každá 10–20 mA a stejně jasné: žádné dva proudy se neliší o víc než 2 mA.'),
  success: t('Red and yellow share a resistor value, green needs a smaller one. Matching the currents makes the colours look equally strong.', 'Červená a žlutá vystačí se stejnou hodnotou rezistoru, zelená potřebuje menší. Se stejnými proudy vypadají barvy stejně silné.'),
  battery: USB_5V,
  toolbox: [
    { kind: 'led', ledColor: 'red' },
    { kind: 'led', ledColor: 'yellow' },
    { kind: 'led', ledColor: 'green' },
    { kind: 'resistor', ohms: 100 },
    { kind: 'resistor', ohms: 150 },
    { kind: 'resistor', ohms: 220 },
    { kind: 'resistor', ohms: 330 },
  ],
  goals: [
    { id: 'lit', label: t('Red, yellow and green all 10–20 mA', 'Červená, žlutá i zelená, všechny 10–20 mA'), met: (ctx) => (['red', 'yellow', 'green'] as const).every((c) => inRange(ctx, c, 0.01, 0.02)) },
    { id: 'even', label: t('Evenly bright: within 2 mA of each other', 'Stejně jasné: liší se nejvýš o 2 mA'), met: (ctx) => (['red', 'yellow', 'green'] as const).every((c) => inRange(ctx, c, 0.01, 0.02)) && spread(ctx, ['red', 'yellow', 'green']) <= 0.002 },
    noBurnt,
  ],
  knowledge: [VF_TABLE_CARD, LOW_VOLTAGE_CARD],
  hint(ctx) {
    const h = colourHint(ctx, [['red', 0.01, 0.02], ['yellow', 0.01, 0.02], ['green', 0.01, 0.02]]);
    if (h.level !== 'good') return h;
    const d = spread(ctx, ['red', 'yellow', 'green']);
    if (d > 0.002) return { level: 'info', text: t(`All lit, but ${formatAmps(d)} apart. Which colour is off? Its voltage is different, so it needs a different resistor.`, `Všechny svítí, ale liší se o ${formatAmps(d)}. Která barva vybočuje? Má jiné napětí, a proto potřebuje jiný rezistor.`) };
    return { level: 'good', text: t(`Even: ${h.text}`, `Vyrovnané: ${h.text}`) };
  },
};

// ====================================================================== Side hex: Relays

const relaysOn = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'relay' && !p.burnt);
const buttonsHeld = (c: Circuit): boolean => c.parts.some((p) => p.kind === 'button' && p.closed);
/** Whether a lit LED gets its current through a relay contact. */
const relayClosed = (ctx: GoalCtx, r: Part): boolean => ctx.sim.relays.get(r.id) ?? false;
const throughContact = (ctx: GoalCtx): boolean => relaysOn(ctx.circuit).some((r) => relayClosed(ctx, r) && Math.abs(ctx.sim.current.get(r.id) ?? 0) > LED_MODEL.litA * 0.9);

const RELAY_CARD: KnowledgeCard = {
  title: t('How a relay works', 'Jak funguje relé'),
  wiki: 'Relay', // i18n-ignore
  html: t('<p>Current through the <b>coil</b> makes an electromagnet; it pulls a lever that closes the contact between <b>COM</b> and <b>NO</b> (normally open). Click!</p><p>Coil and contact are not connected to each other: a small circuit switches a separate one.</p>', '<p>Proud <b>cívkou</b> vytvoří elektromagnet; ten přitáhne páčku, která sepne kontakt mezi <b>COM</b> a <b>NO</b> (normally open, v klidu rozepnutý). Cvak!</p><p>Cívka a kontakt spolu nejsou propojené: malý obvod spíná jiný, oddělený obvod.</p>'),
};
const RELAY_PINS_CARD: KnowledgeCard = {
  title: t('This relay', 'Tohle relé'),
  wiki: 'Relay#Pole_and_throw',
  html: t('<p>Pins in a row: <b>coil, coil, COM, NO</b>. The 9 V coil is 400 Ω, so it draws about 22 mA: it pulls in above 15 mA and lets go below 5 mA.</p>', '<p>Vývody v řadě: <b>cívka, cívka, COM, NO</b>. Cívka na 9 V má 400 Ω, takže odebírá asi 22 mA: přitáhne nad 15 mA a pustí pod 5 mA.</p>'),
};

function relayHint(ctx: GoalCtx): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  if (relaysOn(ctx.circuit).length === 0) return { level: 'info', text: t('Put the relay on the board. Its pins: coil, coil, COM, NO.', 'Dej relé na desku. Jeho vývody: cívka, cívka, COM, NO.') };
  if (ledLit(ctx) && !throughContact(ctx)) {
    return { level: 'warn', text: t('The LED is lit, but not through the relay contact. Its current must flow from COM to NO.', 'LED svítí, ale ne přes kontakt relé. Její proud musí téct z COM do NO.') };
  }
  return null;
}

export const RL_CLICK: ChallengeDef = {
  id: 'rl-click',
  title: t('Click!', 'Cvak!'),
  brief: t('Use a push button to drive the relay coil, and the relay contact (COM to NO) to switch the LED. The LED should glow only while the button is held.', 'Tlačítkem ovládej cívku relé a kontaktem relé (COM do NO) spínej LED. LED má svítit, jen dokud držíš tlačítko.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Relays', 'Relé'),
    body: t('A relay is a switch flipped by an electromagnet. A tiny button, or later a microcontroller pin, energises the coil, and the coil closes a separate, stronger contact.', 'Relé je spínač přepínaný elektromagnetem. Malé tlačítko, nebo později vývod mikrokontroléru, nabudí cívku a cívka sepne samostatný, silnější kontakt.'),
    tools: [t('9 V relay (coil, coil, COM, NO)', 'Relé 9 V (cívka, cívka, COM, NO)')],
    knowledge: [t('Coil and contact', 'Cívka a kontakt'), t('Pull-in and drop-out', 'Přítah a odpad')],
  },
  success: t('Button → coil → magnet → contact → LED. Two separate circuits, linked only by magnetism.', 'Tlačítko → cívka → magnet → kontakt → LED. Dva oddělené obvody, propojené jen magnetismem.'),
  battery: BATTERY,
  toolbox: [{ kind: 'relay' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'through', label: t('The LED’s current flows through the relay contact', 'Proud LED teče přes kontakt relé'), latch: true, met: (ctx) => ledSafe(ctx) && throughContact(ctx) },
    { id: 'control', label: t('LED lit only while the button is held', 'LED svítí jen při stisknutém tlačítku'), met: (ctx) => controls(ctx.circuit).some((p) => p.kind === 'button') && relaysOn(ctx.circuit).length > 0 && obeys(ctx, (s) => s.every(Boolean)) },
    noBurnt,
  ],
  knowledge: [RELAY_CARD, RELAY_PINS_CARD, BUTTON_CARD],
  hint(ctx) {
    const h = relayHint(ctx);
    if (h) return h;
    const relay = relaysOn(ctx.circuit)[0];
    if (relayClosed(ctx, relay) && ledSafe(ctx)) return { level: 'good', text: t('Click! The relay pulled in and its contact lights the LED.', 'Cvak! Relé přitáhlo a jeho kontakt rozsvítil LED.') };
    if (relayClosed(ctx, relay)) return { level: 'info', text: t('The relay pulled in (click), but the LED is dark: wire + → COM, NO → resistor → LED → −.', 'Relé přitáhlo (cvak), ale LED nesvítí: zapoj + → COM, NO → rezistor → LED → −.') };
    if (buttonsHeld(ctx.circuit)) {
      const coil = Math.abs(ctx.sim.current.get(`${relay.id}:coil`) ?? 0);
      return { level: 'info', text: t(`Button held, but the coil gets only ${formatAmps(coil)}. Wire + → button → coil → coil → −.`, `Tlačítko je stisknuté, ale cívka dostává jen ${formatAmps(coil)}. Zapoj + → tlačítko → cívka → cívka → −.`) };
    }
    return { level: 'info', text: t('Hold the button to test. The coil needs + through the button on one coil pin, − on the other.', 'Vyzkoušej to podržením tlačítka. Cívka potřebuje na jednom vývodu + přes tlačítko a na druhém −.') };
  },
};

/** Common ways to miswire the latch, spotted from the netlist and currents. */
function latchWiringHint(ctx: GoalCtx, relay: Part): Hint | null {
  const pins = rgbPins(relay.legs);
  if (!pins) return null;
  const net = (i: number): string => ctx.sim.netlist.netOfHole(pins[i]);
  const [coilA, coilB, com, no] = [net(0), net(1), net(2), net(3)];
  if (com === coilA || com === coilB) {
    return {
      level: 'warn',
      text: t('COM is wired straight to a coil pin, so the contact sits in the coil’s own path. COM should get + from the STOP switch; NO then feeds the coil top (beside the START button) and the LED.', 'COM je zapojený přímo na vývod cívky, takže kontakt leží v cestě samotné cívky. COM má dostávat + ze spínače STOP; NO pak napájí horní konec cívky (vedle tlačítka START) a LED.'),
    };
  }
  if (no !== coilA && no !== coilB) {
    return { level: 'info', text: t('The contact does not feed the coil yet: connect NO to the coil pin the START button drives. That is the holding contact.', 'Kontakt ještě nenapájí cívku: spoj NO s tím vývodem cívky, který ovládá tlačítko START. To je přídržný kontakt.') };
  }
  // An LED in the coil's path shares the coil's current: it glows dimly and keeps the relay in.
  const coil = Math.abs(ctx.sim.current.get(`${relay.id}:coil`) ?? 0);
  const inSeries = leds(ctx.circuit).some((d) => {
    const i = ctx.sim.current.get(d.id) ?? 0;
    return i > LED_MODEL.dimA && Math.abs(i - coil) < 0.0005;
  });
  if (inSeries) {
    return { level: 'warn', text: t('The LED is in series with the coil: they share one current. Hang the LED and its resistor from NO to the − rail, beside the coil, not in its path.', 'LED je v sérii s cívkou: sdílejí jeden proud. Zapoj LED s jejím rezistorem z NO na lištu −, vedle cívky, ne do její cesty.') };
  }
  return null;
}

export const RL_LATCH: ChallengeDef = {
  id: 'rl-latch',
  title: t('Self-holding', 'Samodržný obvod'),
  brief: t('Build a latch, like a machine’s START button: press START and the LED stays on after you let go, because the relay keeps its own coil powered. A slide switch in the supply is the STOP.', 'Postav samodržný obvod, jako je tlačítko START u stroje: stiskneš START a LED svítí i po puštění, protože relé si samo drží napájení své cívky. Posuvný spínač v napájení slouží jako STOP.'),
  success: t('The relay’s contact feeds its own coil: once pulled in, it holds itself. Only cutting the power (STOP) releases it. Machines and motor starters work like this.', 'Kontakt relé napájí jeho vlastní cívku: jakmile přitáhne, drží se samo. Uvolní ho jen přerušení napájení (STOP). Takhle fungují stroje a stykače motorů.'),
  battery: BATTERY,
  toolbox: [{ kind: 'relay' }, { kind: 'button' }, { kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'start', label: t('Press START: the LED lights', 'Stiskni START: LED se rozsvítí'), latch: true, met: (ctx) => ledSafe(ctx) && buttonsHeld(ctx.circuit) && throughContact(ctx) },
    {
      id: 'hold',
      label: t('Let go: it stays on', 'Pusť: svítí dál'),
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('start')) && ledSafe(ctx) && !buttonsHeld(ctx.circuit) && throughContact(ctx),
    },
    {
      id: 'stop',
      label: t('Switch STOP off: it goes out', 'Vypni STOP: zhasne'),
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('hold')) && !ledLit(ctx) && ctx.circuit.parts.some((p) => p.kind === 'switch' && !p.closed),
    },
    {
      id: 'stays',
      label: t('Switch back on: it stays off until START', 'Zase zapni: zůstane zhasnutá až do START'),
      latch: true,
      met: (ctx) =>
        Boolean(ctx.latched?.has('stop')) &&
        !ledLit(ctx) &&
        !buttonsHeld(ctx.circuit) &&
        ctx.circuit.parts.some((p) => p.kind === 'switch') &&
        ctx.circuit.parts.filter((p) => p.kind === 'switch').every((p) => p.closed),
    },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('Holding contact', 'Přídržný kontakt'),
      wiki: 'Latching_relay',
      html: t('<p>Put the relay’s contact <b>in parallel with the START button</b>, feeding the coil. Once pulled in, the contact keeps the coil powered: the relay holds itself.</p><p>+ → STOP switch → COM and button; NO and the button’s other side → coil → −; the LED hangs on NO too.</p>', '<p>Zapoj kontakt relé <b>paralelně k tlačítku START</b>, aby napájel cívku. Jakmile relé přitáhne, kontakt drží cívku pod napětím: relé se drží samo.</p><p>+ → spínač STOP → COM a tlačítko; NO a druhá strana tlačítka → cívka → −; na NO visí i LED.</p>'),
    },
    RELAY_CARD,
    RELAY_PINS_CARD,
  ],
  hint(ctx) {
    const h = relayHint(ctx);
    if (h) return h;
    const relay = relaysOn(ctx.circuit)[0];
    const l = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'switch')) return { level: 'info', text: t('Add the slide switch as STOP: everything gets its + through it.', 'Přidej posuvný spínač jako STOP: všechno dostává + přes něj.') };
    const wiring = latchWiringHint(ctx, relay);
    if (wiring) return wiring;
    if (l.has('stop') && !l.has('stays')) return { level: 'info', text: t('Now switch STOP back on: the LED must stay off until START is pressed again.', 'Teď zase zapni STOP: LED musí zůstat zhasnutá, dokud znovu nestiskneš START.') };
    if (l.has('hold') && !l.has('stop')) return { level: 'good', text: t('It holds itself! Now flip the STOP switch off.', 'Drží se samo! Teď vypni spínač STOP.') };
    if (l.has('start') && !l.has('hold')) {
      return relayClosed(ctx, relay) && !buttonsHeld(ctx.circuit)
        ? { level: 'info', text: t('Held, but the LED is dark: hang the LED (with its resistor) on NO.', 'Drží, ale LED nesvítí: připoj LED (s jejím rezistorem) na NO.') }
        : { level: 'info', text: t('It drops out when you let go. Connect the contact (COM → NO) in parallel with the button, so it feeds the coil itself.', 'Po puštění relé odpadne. Zapoj kontakt (COM → NO) paralelně k tlačítku, aby cívku napájel sám.') };
    }
    if (l.has('stays')) return { level: 'good', text: t('A proper latch: START sets it, STOP resets it.', 'Pořádný samodržný obvod: START ho zapne, STOP vypne.') };
    if (buttonsHeld(ctx.circuit) && !relayClosed(ctx, relay)) return { level: 'info', text: t('START is held but the relay does not pull in: the button must feed the coil (other coil pin to −).', 'START je stisknutý, ale relé nepřitáhne: tlačítko musí napájet cívku (druhý vývod cívky na −).') };
    return { level: 'info', text: t('Make sure STOP is on, then press START (hold the button).', 'Ujisti se, že je STOP zapnutý, a pak stiskni START (podrž tlačítko).') };
  },
};

// ====================================================================== Meter in place of a jumper

/**
 * Whether the meter, on a current range, stands in for a jumper taken out of the circuit:
 * its probes touch the two strips the jumper joined, and current flows through it.
 */
function meterReplaces(ctx: GoalCtx, holes: readonly [HoleId, HoleId], minA = 1e-6): boolean {
  const r = ctx.reading;
  if (!r || ctx.meter?.mode !== 'mA' || r.status !== 'ok' || !r.redNet || !r.blackNet) return false;
  const nl = ctx.sim.netlist;
  const a = nl.netOfHole(holes[0]);
  const b = nl.netOfHole(holes[1]);
  return a !== b && ((r.redNet === a && r.blackNet === b) || (r.redNet === b && r.blackNet === a)) && Math.abs(r.value ?? 0) >= minA;
}

/** The challenge's own circuit, untouched, simulated once: reference values for hints. */
const designedCache = new Map<string, SimResult>();
function designed(def: ChallengeDef): SimResult {
  let sim = designedCache.get(def.id);
  if (!sim) {
    sim = simulate({ battery: def.battery, parts: (def.initial ?? []).map((p) => ({ ...p })) });
    designedCache.set(def.id, sim);
  }
  return sim;
}

/** Hint for "take this jumper out and measure through the meter" tasks. */
function jumperMeterHint(ctx: GoalCtx, spots: { id: string; holes: readonly [HoleId, HoleId]; name: string; goal: string }[]): Hint | null {
  const trouble = meterTrouble(ctx);
  if (trouble) return trouble;
  const r = ctx.reading!;
  const here = spots.find((s) => meterReplaces(ctx, s.holes));
  if (here) {
    if ((r.value ?? 0) < 0) return { level: 'warn', text: t(`${r.text} ${r.unit} through the meter in place of ${here.name}: a minus sign means the current enters at black. Swap the probes for a positive reading.`, `${r.text} ${r.unit} přes multimetr místo ${here.name}: znaménko minus znamená, že proud vtéká černým hrotem. Prohoď hroty a dostaneš kladnou hodnotu.`) };
    return { level: 'good', text: t(`${here.name}: ${r.text} ${r.unit}. Put the jumper back (or move on) and measure the next one.`, `${here.name}: ${r.text} ${r.unit}. Vrať propojku zpátky (nebo pokračuj) a změř další.`) };
  }
  const missing = spots.filter((s) => !ctx.circuit.parts.some((p) => p.id === s.id));
  if (missing.length > 1) return { level: 'warn', text: t(`Take out one jumper at a time, so only one gap needs the meter. Put ${missing.slice(1).map((s) => s.name).join(', ')} back (or press Reset).`, `Vyndávej vždy jen jednu propojku, ať multimetr přemosťuje jen jednu mezeru. Vrať ${missing.slice(1).map((s) => s.name).join(', ')} zpátky (nebo stiskni Obnovit).`) };
  if (missing.length === 1) {
    const s = missing[0];
    if (ctx.meter?.mode !== 'mA') return { level: 'info', text: t(`${s.name} is out. Set the dial to mA and close its gap with the probes.`, `${s.name} je venku. Nastav přepínač na mA a uzavři mezeru hroty.`) };
    return { level: 'info', text: t(`${s.name} is out. Put the probes in its two strips (red on the side towards +), so the current flows through the meter instead.`, `${s.name} je venku. Dej hroty do jejích dvou pruhů (červený na stranu k +), aby proud tekl místo ní přes multimetr.`) };
  }
  if (ctx.meter?.mode === 'mA' && r.redNet && r.blackNet && r.redNet === r.blackNet) {
    return { level: 'info', text: t('Both probes are in one strip, so nothing flows through the meter. Take a jumper out first (select it, then Delete) and let the meter bridge its gap.', 'Oba hroty jsou v jednom pruhu, takže multimetrem nic neteče. Nejdřív vyndej propojku (vyber ji a stiskni Delete) a nech multimetr přemostit mezeru.') };
  }
  const todo = spots.filter((s) => !ctx.latched?.has(s.goal));
  if (todo.length) return { level: 'info', text: t(`To count the current in ${todo[0].name}, take it out (select it, then Delete), set the dial to mA and let the meter close the gap.`, `Chceš-li změřit proud ve ${todo[0].name}, vyndej ji (vyber ji a stiskni Delete), nastav přepínač na mA a nech mezeru uzavřít multimetr.`) };
  return null;
}

// ====================================================================== Side hex: Kirchhoff

const KCL_CARD: KnowledgeCard = {
  title: t('Current law (KCL)', 'Zákon o proudu (1. Kirchhoffův zákon)'),
  wiki: 'Kirchhoff%27s_circuit_laws#Kirchhoff%27s_current_law',
  html: t('<p>Charge does not pile up in a wire. Whatever flows <b>into</b> a node flows <b>out</b> again:</p><p class="formula">I<sub>in</sub> = I<sub>A</sub> + I<sub>B</sub></p><p>Like water at a fork in a pipe: the branches share the flow.</p>', '<p>Náboj se v drátu nehromadí. Co do uzlu <b>přiteče</b>, to z něj zase <b>odteče</b>:</p><p class="formula">I<sub>vstup</sub> = I<sub>A</sub> + I<sub>B</sub></p><p>Jako voda na rozdvojce potrubí: větve si průtok rozdělí.</p>'),
};
const KVL_CARD: KnowledgeCard = {
  title: t('Voltage law (KVL)', 'Zákon o napětí (2. Kirchhoffův zákon)'),
  wiki: 'Kirchhoff%27s_circuit_laws#Kirchhoff%27s_voltage_law',
  html: t('<p>Walk round any closed loop and add up the voltages: the battery lifts you up, each part takes you down, and you end where you started.</p><p class="formula">V<sub>battery</sub> = V<sub>1</sub> + V<sub>2</sub> + V<sub>3</sub> + …</p>', '<p>Obejdi libovolnou uzavřenou smyčku a sečti napětí: baterie tě vyzvedne nahoru, každá součástka tě sníží a skončíš tam, kde jsi začal.</p><p class="formula">V<sub>baterie</sub> = V<sub>1</sub> + V<sub>2</sub> + V<sub>3</sub> + …</p>'),
};
const JUMPER_METER_CARD: KnowledgeCard = {
  title: t('Measuring a branch', 'Měření větve'),
  wiki: 'Ammeter', // i18n-ignore
  html: t('<p>To count the current in one wire, take that jumper out and let the meter (on mA) close the gap. The circuit works as before, now through the meter.</p><p>Red probe on the side the current comes from, black where it goes.</p>', '<p>Chceš-li změřit proud v jednom drátu, vyndej tu propojku a nech mezeru uzavřít multimetr (na mA). Obvod funguje jako předtím, jen teď přes multimetr.</p><p>Červený hrot na stranu, odkud proud přichází, černý tam, kam odchází.</p>'),
};

const KC_NODE_WIRES = {
  main: ['bp5', 'j5'] as const,
  a: ['j10', 'bn10'] as const,
  b: ['j12', 'bn12'] as const,
};

export const KC_NODE: ChallengeDef = {
  id: 'kc-node',
  title: t('Into the node', 'Do uzlu'),
  brief: t('One wire (W1) feeds two LED branches. Measure the current in W1, then in each branch’s return wire (W2 and W3). How do they relate?', 'Jeden drát (W1) napájí dvě větve s LED. Změř proud ve W1 a pak ve zpětném drátu každé větve (W2 a W3). Jak spolu souvisejí?'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: 'Kirchhoff', // i18n-ignore
    body: t('Gustav Kirchhoff wrote down two rules in 1845 that every circuit obeys: what flows into a junction flows out, and the voltages round any loop add up to zero. With them you can work out any circuit on paper.', 'Gustav Kirchhoff v roce 1845 sepsal dvě pravidla, která platí pro každý obvod: co do uzlu přiteče, to z něj odteče, a napětí kolem libovolné smyčky dávají dohromady nulu. S nimi spočítáš na papíře jakýkoli obvod.'),
    tools: [t('Pocket multimeter', 'Kapesní multimetr')],
    knowledge: [t('Current law (KCL)', 'Zákon o proudu (1. Kirchhoffův zákon)'), t('Voltage law (KVL)', 'Zákon o napětí (2. Kirchhoffův zákon)')],
  },
  success: t('The two branch currents add up to the current in the main wire. Current splits at a node, but none of it is lost: that is Kirchhoff’s current law.', 'Proudy obou větví dají dohromady proud v hlavním drátu. V uzlu se proud rozdělí, ale nic se z něj neztratí: to je 1. Kirchhoffův zákon.'),
  battery: BATTERY,
  meter: true,
  initial: [
    { id: 'w1', kind: 'wire', label: 'W1', legs: [...KC_NODE_WIRES.main], color: '#C9281C' },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h9'], ohms: 470 },
    { id: 'd1', kind: 'led', label: 'D1', legs: ['f9', 'f10'] },
    { id: 'w2', kind: 'wire', label: 'W2', legs: [...KC_NODE_WIRES.a], color: '#1F1F1F' },
    { id: 'r2', kind: 'resistor', label: 'R2', legs: ['i5', 'i11'], ohms: 1000 },
    { id: 'd2', kind: 'led', label: 'D2', legs: ['f11', 'f12'], ledColor: 'yellow' },
    { id: 'w3', kind: 'wire', label: 'W3', legs: [...KC_NODE_WIRES.b], color: '#1F1F1F' },
  ],
  toolbox: [],
  goals: [
    { id: 'main', label: t('Current in W1, into the node', 'Proud ve W1, do uzlu'), latch: true, met: (ctx) => meterReplaces(ctx, KC_NODE_WIRES.main, 0.005) },
    { id: 'a', label: t('Current in branch A (W2, red LED)', 'Proud ve větvi A (W2, červená LED)'), latch: true, met: (ctx) => meterReplaces(ctx, KC_NODE_WIRES.a, 0.005) },
    { id: 'b', label: t('Current in branch B (W3, yellow LED)', 'Proud ve větvi B (W3, žlutá LED)'), latch: true, met: (ctx) => meterReplaces(ctx, KC_NODE_WIRES.b, 0.002) },
  ],
  knowledge: [KCL_CARD, JUMPER_METER_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const h = jumperMeterHint(ctx, [
      { id: 'w1', holes: KC_NODE_WIRES.main, name: t('W1 (main)', 'W1 (hlavní)'), goal: 'main' },
      { id: 'w2', holes: KC_NODE_WIRES.a, name: t('W2 (branch A)', 'W2 (větev A)'), goal: 'a' },
      { id: 'w3', holes: KC_NODE_WIRES.b, name: t('W3 (branch B)', 'W3 (větev B)'), goal: 'b' },
    ]);
    const l = ctx.latched ?? new Set<string>();
    if (['main', 'a', 'b'].every((g) => l.has(g)) && (!h || h.level !== 'good')) {
      const ref = designed(KC_NODE);
      const ia = ref.current.get('r1') ?? 0;
      const ib = ref.current.get('r2') ?? 0;
      return { level: 'good', text: t(`A ${formatAmps(ia)} + B ${formatAmps(ib)} = ${formatAmps(ia + ib)}, the current in W1. Into the node = out of it.`, `A ${formatAmps(ia)} + B ${formatAmps(ib)} = ${formatAmps(ia + ib)}, proud ve W1. Do uzlu = z uzlu.`) };
    }
    return h ?? { level: 'info', text: t('Measure W1, W2 and W3 one after another.', 'Změř postupně W1, W2 a W3.') };
  },
};

const KC_LOOP_PARTS = ['r1', 'd1', 'r2', 'd2'] as const;

export const KC_LOOP: ChallengeDef = {
  id: 'kc-loop',
  title: t('Round the loop', 'Kolem smyčky'),
  brief: t('Two resistors and two LEDs in one loop. Measure the voltage across each of the four parts, then across the battery. Add up the four drops.', 'Dva rezistory a dvě LED v jedné smyčce. Změř napětí na každé ze čtyř součástek a pak na baterii. Sečti čtyři úbytky.'),
  success: t('The four drops add up to the battery voltage: up by 9 V in the battery, down by 9 V through the parts. That is Kirchhoff’s voltage law.', 'Čtyři úbytky dají dohromady napětí baterie: v baterii nahoru o 9 V, přes součástky dolů o 9 V. To je 2. Kirchhoffův zákon.'),
  battery: BATTERY,
  meter: true,
  initial: [
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h9'], ohms: 220 },
    { id: 'd1', kind: 'led', label: 'D1', legs: ['f9', 'f10'] },
    { id: 'r2', kind: 'resistor', label: 'R2', legs: ['h10', 'h14'], ohms: 330 },
    { id: 'd2', kind: 'led', label: 'D2', legs: ['f14', 'f15'], ledColor: 'green' },
    { id: 'w2', kind: 'wire', label: 'W2', legs: ['j15', 'bn15'], color: '#1F1F1F' },
  ],
  toolbox: [],
  goals: [
    ...KC_LOOP_PARTS.map(
      (id): Goal => ({
        id,
        label: t(`Voltage across ${id.toUpperCase()}`, `Napětí na ${id.toUpperCase()}`),
        latch: true,
        met: (ctx) => ctx.meter?.mode === 'V' && probesAcross(ctx, ctx.circuit.parts.find((p) => p.id === id)) && Math.abs(ctx.reading?.value ?? 0) > 0.5,
      }),
    ),
    {
      id: 'battery',
      label: t('Voltage across the battery (+ rail to − rail)', 'Napětí na baterii (lišta + proti liště −)'),
      latch: true,
      met: (ctx) =>
        ctx.meter?.mode === 'V' &&
        ((ctx.reading?.redNet === ctx.sim.netlist.plus && ctx.reading?.blackNet === ctx.sim.netlist.minus) ||
          (ctx.reading?.redNet === ctx.sim.netlist.minus && ctx.reading?.blackNet === ctx.sim.netlist.plus)),
    },
  ],
  knowledge: [KVL_CARD, { title: t('Measuring across a part', 'Měření na součástce'), wiki: 'Voltmeter', html: t('<p>One probe on each side of the part: any hole in the same strip as a leg will do. In V⎓ mode the meter only listens, so nothing changes.</p>', '<p>Jeden hrot na každou stranu součástky: stačí jakýkoli otvor ve stejném pruhu jako nožička. V režimu V⎓ multimetr jen poslouchá, takže se nic nezmění.</p>') }, MULTIMETER_CARD], // i18n-ignore
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    if (!ledLit(ctx)) return { level: 'warn', text: t('The loop is broken. Press Reset to rebuild it.', 'Smyčka je přerušená. Stiskni Obnovit a postaví se znovu.') };
    if (ctx.meter?.mode !== 'V') return { level: 'info', text: t('Set the dial to V⎓ to measure voltages.', 'Pro měření napětí nastav přepínač na V⎓.') };
    const l = ctx.latched ?? new Set<string>();
    const ref = designed(KC_LOOP);
    const drop = (id: string): number => {
      const p = KC_LOOP.initial!.find((x) => x.id === id)!;
      const nl = ref.netlist;
      return Math.abs((ref.netVolts.get(nl.netOfHole(p.legs[0])) ?? 0) - (ref.netVolts.get(nl.netOfHole(p.legs[1])) ?? 0));
    };
    const done = KC_LOOP_PARTS.filter((id) => l.has(id));
    const r = ctx.reading!;
    const across = KC_LOOP_PARTS.find((id) => probesAcross(ctx, ctx.circuit.parts.find((p) => p.id === id)));
    const sum = done.map((id) => `${drop(id).toFixed(2)} V`).join(' + ');
    const total = done.reduce((s, id) => s + drop(id), 0);
    if (done.length === 4) {
      return { level: 'good', text: `${sum} = ${total.toFixed(2)} V. ${l.has('battery') ? t('The same as the battery!', 'Stejně jako baterie!') : t('Now measure the battery itself.', 'Teď změř samotnou baterii.')}` };
    }
    if (across) return { level: 'good', text: t(`${across.toUpperCase()}: ${Math.abs(r.value ?? 0).toFixed(2)} V. So far ${sum || '0'} = ${total.toFixed(2)} V of the battery’s 9 V.`, `${across.toUpperCase()}: ${Math.abs(r.value ?? 0).toFixed(2)} V. Zatím ${sum || '0'} = ${total.toFixed(2)} V z 9 V baterie.`) };
    return { level: 'info', text: done.length ? t(`So far ${sum} = ${total.toFixed(2)} V. Measure the rest of the parts.`, `Zatím ${sum} = ${total.toFixed(2)} V. Změř zbývající součástky.`) : t('Put a probe in the strip of each leg of R1 (columns 5 and 9).', 'Dej po hrotu do pruhu každé nožičky R1 (sloupce 5 a 9).') };
  },
};

// ====================================================================== Transistors

const transistors = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'npn' && !p.burnt);
const tState = (ctx: GoalCtx, p: Part | undefined): TransistorState | undefined => (p ? ctx.sim.transistors.get(p.id) : undefined);
/** A transistor that carries a lit LED's current through its collector. */
const ledThroughTransistor = (ctx: GoalCtx): boolean =>
  ledSafe(ctx) && transistors(ctx.circuit).some((q) => (tState(ctx, q)?.ic ?? 0) >= LED_MODEL.litA * 0.9);

/** Whether pressing every button at once would short the battery. */
function shortWhenPressed(ctx: GoalCtx): boolean {
  const parts = ctx.circuit.parts.map((p) => (p.kind === 'button' ? { ...p, closed: true } : p));
  return simulate({ ...ctx.circuit, parts }).short;
}

const NPN_CARD: KnowledgeCard = {
  title: t('The NPN transistor', 'Tranzistor NPN'),
  wiki: 'Bipolar_junction_transistor',
  html: t('<p>Three pins: <b>collector</b>, <b>base</b>, <b>emitter</b>. A small current into the base lets a current about <b>150 times</b> bigger flow from collector to emitter.</p><p class="formula">I<sub>C</sub> ≈ β · I<sub>B</sub></p><p>No base current: no collector current. The transistor is a valve worked by a trickle.</p>', '<p>Tři vývody: <b>kolektor</b>, <b>báze</b>, <b>emitor</b>. Malý proud do báze pustí z kolektoru do emitoru proud zhruba <b>150krát</b> větší.</p><p class="formula">I<sub>C</sub> ≈ β · I<sub>B</sub></p><p>Žádný proud báze: žádný proud kolektoru. Tranzistor je ventil ovládaný pramínkem.</p>'),
};
const NPN_PINS_CARD: KnowledgeCard = {
  title: t('Which pin is which', 'Který vývod je který'),
  wiki: 'TO-92',
  html: t('<p>This one is a 2N3904 in a TO-92 case. With the <b>flat face towards you</b>, the pins are <b>E B C</b>, left to right.</p><p>The load (LED and its resistor) goes between + and the <b>collector</b>; the <b>emitter</b> goes to −. Turned around, it barely works: select it and press <b>Flip</b>.</p>', '<p>Tohle je 2N3904 v pouzdře TO-92. Když je <b>plochou stranou k tobě</b>, má zleva doprava vývody <b>E B C</b>.</p><p>Zátěž (LED a její rezistor) patří mezi + a <b>kolektor</b>; <b>emitor</b> jde na −. Otočený skoro nefunguje: vyber ho a stiskni <b>Otočit</b>.</p>'),
};
const BASE_R_CARD: KnowledgeCard = {
  title: t('Always a base resistor', 'Vždycky rezistor v bázi'),
  wiki: 'Bipolar_junction_transistor#Saturation',
  html: t('<p>Base to emitter is a diode: about <b>0.7 V</b>, then the current shoots up. A resistor sets the base current:</p><p class="formula">I<sub>B</sub> = (9 V − 0.7 V) / R<sub>B</sub></p><p>10 kΩ gives 0.83 mA: plenty to switch 15 mA. Straight on the battery, the transistor burns out.</p>', '<p>Mezi bází a emitorem je dioda: asi <b>0.7 V</b>, pak proud prudce vyletí nahoru. Proud báze nastaví rezistor:</p><p class="formula">I<sub>B</sub> = (9 V − 0.7 V) / R<sub>B</sub></p><p>10 kΩ dá 0.83 mA: bohatě na sepnutí 15 mA. Přímo na baterii se tranzistor spálí.</p>'),
};
const SATURATION_CARD: KnowledgeCard = {
  title: t('Switch or amplifier', 'Spínač, nebo zesilovač'),
  wiki: 'Bipolar_junction_transistor#Regions_of_operation',
  html: t('<p><b>Active</b>: I<sub>C</sub> = β · I<sub>B</sub>, a bit more base current gives more collector current. That is an amplifier.</p><p><b>Saturated</b>: so much base current that the load gets all it can; C to E is nearly a wire (under 0.3 V). That is a switch, fully on.</p>', '<p><b>Aktivní režim</b>: I<sub>C</sub> = β · I<sub>B</sub>, o trochu větší proud báze dá větší proud kolektoru. To je zesilovač.</p><p><b>Saturace</b>: proudu báze je tolik, že zátěž dostane všechno, co může; mezi C a E je skoro drát (pod 0.3 V). To je spínač, úplně sepnutý.</p>'),
};

/** Shared transistor feedback: burnt, missing, backwards, LED lit some other way. */
function npnHint(ctx: GoalCtx): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  const q = transistors(ctx.circuit)[0];
  if (!q) return { level: 'info', text: t('Put the transistor on the board. With the flat face towards you its pins are E, B, C.', 'Polož tranzistor na desku. Plochou stranou k tobě má vývody E, B, C.') };
  const ts = tState(ctx, q);
  if (!npnPins(q.legs)) return null;
  if (ts?.region === 'reversed') return { level: 'warn', text: t(`${q.label} is in backwards: emitter and collector are swapped, and it works only feebly that way. Select it and press Flip.`, `${q.label} je zapojený obráceně: emitor a kolektor jsou prohozené a takhle funguje jen chabě. Vyber ho a stiskni Otočit.`) };
  if (ledLit(ctx) && (ts?.ic ?? 0) < LED_MODEL.litA * 0.9) {
    return { level: 'warn', text: t('The LED is lit, but its current does not go through the transistor. Wire + → resistor → LED → collector (C); emitter (E) → −.', 'LED svítí, ale její proud neteče tranzistorem. Zapoj + → rezistor → LED → kolektor (C); emitor (E) → −.') };
  }
  return null;
}

export const TR_SWITCH: ChallengeDef = {
  id: 'tr-switch',
  title: t('A tiny current', 'Nepatrný proud'),
  brief: t('Let the transistor switch the LED. The LED’s current flows from + through its resistor into the collector, out of the emitter to −. The push button feeds the base through 10 kΩ: a trickle under 1 mA.', 'Nech tranzistor spínat LED. Proud LED teče z + přes její rezistor do kolektoru a z emitoru ven na −. Tlačítko napájí bázi přes 10 kΩ: pramínek pod 1 mA.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Transistors', 'Tranzistory'),
    body: t('The transistor is the invention behind every chip: a valve for current, opened by a much smaller current. Here it lets a feeble push-button signal switch a whole LED, and later a motor, a relay or a speaker.', 'Tranzistor je vynález, na kterém stojí každý čip: ventil pro proud, který otevírá mnohem menší proud. Tady dovolí slabému signálu z tlačítka spínat celou LED, později motor, relé nebo reproduktor.'),
    tools: [t('NPN transistor (2N3904)', 'Tranzistor NPN (2N3904)'), t('Resistors: 100 Ω to 1 MΩ', 'Rezistory: 100 Ω až 1 MΩ')],
    knowledge: [t('Collector, base, emitter', 'Kolektor, báze, emitor'), t('Current gain β', 'Proudové zesílení β'), t('Base resistor', 'Rezistor v bázi'), t('Switch or amplifier', 'Spínač, nebo zesilovač')],
  },
  success: t('Under a milliamp into the base switches over ten into the collector. A microcontroller pin can give only a little current: this is how it drives anything bigger.', 'Necelý miliampér do báze sepne přes deset do kolektoru. Pin mikrokontroléru dá jen malý proud: takhle s ním ovládá cokoli většího.'),
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'through', label: t('The LED’s current flows through the transistor', 'Proud LED teče tranzistorem'), latch: true, met: ledThroughTransistor },
    {
      id: 'tiny',
      label: t('Under 1 mA into the base switches over 10 mA', 'Pod 1 mA do báze sepne přes 10 mA'),
      latch: true,
      met: (ctx) => ledSafe(ctx) && transistors(ctx.circuit).some((q) => { const ts = tState(ctx, q); return Boolean(ts && ts.ib > 1e-6 && ts.ib < 0.001 && ts.ic > 0.01); }),
    },
    {
      id: 'control',
      label: t('LED lit only while the button is held', 'LED svítí, jen dokud držíš tlačítko'),
      met: (ctx) => transistors(ctx.circuit).length > 0 && controls(ctx.circuit).every((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean)),
    },
    noBurnt,
  ],
  knowledge: [NPN_CARD, NPN_PINS_CARD, BASE_R_CARD, BUTTON_CARD],
  hint(ctx) {
    const h = npnHint(ctx);
    if (h) return h;
    const q = transistors(ctx.circuit)[0];
    const ts = tState(ctx, q)!;
    if (buttonsHeld(ctx.circuit)) {
      if (ts.ib < 1e-6) return { level: 'info', text: t('The button is held, but no current reaches the base. Wire + → button → 10 kΩ → base (B, the middle pin).', 'Tlačítko držíš, ale do báze neteče žádný proud. Zapoj + → tlačítko → 10 kΩ → báze (B, prostřední vývod).') };
      if (ts.ib >= 0.001) return { level: 'warn', text: t(`${formatAmps(ts.ib)} into the base: more than needed. Use the 10 kΩ for the base, the 470 Ω for the LED.`, `${formatAmps(ts.ib)} do báze: víc, než je potřeba. Do báze dej 10 kΩ, k LED 470 Ω.`) };
      if (ledSafe(ctx)) return { level: 'good', text: t(`${formatAmps(ts.ib)} into the base switches ${formatAmps(ts.ic)} through the LED: ${Math.round(ts.ic / ts.ib)} times as much.`, `${formatAmps(ts.ib)} do báze spíná ${formatAmps(ts.ic)} přes LED: ${Math.round(ts.ic / ts.ib)}krát víc.`) };
      if (ts.ic < LED_MODEL.litA) return { level: 'info', text: t('Base current flows, but the collector has nothing to pull: + → 470 Ω → LED (+ leg first) → collector (C), emitter (E) → −.', 'Proud báze teče, ale kolektor nemá co táhnout: + → 470 Ω → LED (nožičkou + napřed) → kolektor (C), emitor (E) → −.') };
      return circuitHint(ctx);
    }
    if (ledThroughTransistor(ctx)) return { level: 'warn', text: t('The LED is on without the button: the base gets current some other way. Only the button should feed it.', 'LED svítí i bez tlačítka: báze dostává proud jinudy. Napájet ji má jen tlačítko.') };
    return { level: 'info', text: t('Build + → 470 Ω → LED → C and E → −, then + → button → 10 kΩ → B. Hold the button to test.', 'Postav + → 470 Ω → LED → C a E → −, pak + → tlačítko → 10 kΩ → B. Na zkoušku podrž tlačítko.') };
  },
};

const TR_BASE_FIXED: Part[] = [
  { id: 'q1', kind: 'npn', label: 'Q1', legs: ['f10', 'f12'] },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j10', 'bn10'], color: '#1F1F1F' },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['g14', 'g12'] },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h14', 'h18'], ohms: 470 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['bp18', 'j18'], color: '#C9281C' },
];

export const TR_BASE: ChallengeDef = {
  id: 'tr-base',
  title: t('Mind the base', 'Pozor na bázi'),
  brief: t('The LED side is built: + → R1 → D1 → collector, emitter → −. Feed the base (column 11) from + through one of the resistors so the transistor is fully on, saturated, without burning it.', 'Strana s LED je hotová: + → R1 → D1 → kolektor, emitor → −. Napájej bázi (sloupec 11) z + přes jeden z rezistorů tak, aby byl tranzistor úplně sepnutý, v saturaci, a přitom se nespálil.'),
  success: t('10 kΩ: about 0.8 mA into the base, far more than the 0.1 mA the LED strictly needs. The extra makes sure the transistor is fully on, and C–E drops under 0.3 V.', '10 kΩ: asi 0.8 mA do báze, mnohem víc než 0.1 mA, které LED nezbytně potřebuje. Rezerva zajistí, že je tranzistor úplně sepnutý a na C–E zbude méně než 0.3 V.'),
  battery: BATTERY,
  initial: TR_BASE_FIXED,
  toolbox: [{ kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 100000 }, { kind: 'resistor', ohms: 1000000 }],
  goals: [
    { id: 'full', label: t('Fully on: saturated, under 0.3 V from C to E', 'Úplně sepnutý: v saturaci, pod 0.3 V mezi C a E'), met: (ctx) => ledSafe(ctx) && transistors(ctx.circuit).some((q) => tState(ctx, q)?.region === 'saturated') },
    { id: 'base', label: t('Base current under 5 mA', 'Proud báze pod 5 mA'), met: (ctx) => transistors(ctx.circuit).some((q) => { const ts = tState(ctx, q); return Boolean(ts && ts.ib > 1e-6 && ts.ib < 0.005); }) },
    { id: 'noburn', label: t('Nothing burned out in this attempt', 'V tomto pokusu se nic nespálilo'), met: (ctx) => ctx.burntCount === 0 },
  ],
  knowledge: [BASE_R_CARD, SATURATION_CARD, NPN_CARD],
  hint(ctx) {
    if (ctx.burntCount > 0 && !ctx.sim.newlyBurnt.length) return { level: 'warn', text: t('The transistor burned out in this attempt. Press Reset for a fresh one, and work out the base current first: (9 − 0.7) V / R.', 'Tranzistor se v tomto pokusu spálil. Stiskni Obnovit pro nový a nejdřív si spočítej proud báze: (9 − 0.7) V / R.') };
    const h = npnHint(ctx);
    if (h) return h;
    const ts = tState(ctx, transistors(ctx.circuit)[0])!;
    if (ts.ib < 1e-6) return { level: 'info', text: t('No base current yet. Put a resistor from the + rail to column 11 (the base), or wire + to a strip and the resistor from there.', 'Zatím žádný proud báze. Dej rezistor z lišty + do sloupce 11 (báze), nebo přiveď + drátem na pruh a rezistor dej odtamtud.') };
    const vce = ts.vce.toFixed(2);
    if (ts.region === 'saturated') return { level: 'good', text: t(`${formatAmps(ts.ib)} into the base: saturated, only ${vce} V from C to E. Fully on.`, `${formatAmps(ts.ib)} do báze: saturace, mezi C a E jen ${vce} V. Úplně sepnutý.`) };
    if (ts.ic < 0.005) return { level: 'info', text: t(`Only ${formatAmps(ts.ib)} into the base, × 150 = ${formatAmps(ts.ic)}: the LED barely glows. Use a much smaller base resistor.`, `Jen ${formatAmps(ts.ib)} do báze, × 150 = ${formatAmps(ts.ic)}: LED sotva svítí. Dej do báze mnohem menší rezistor.`) };
    return {
      level: 'info',
      text: t(`${formatAmps(ts.ib)} into the base gives ${formatAmps(ts.ic)}, but C–E still takes ${vce} V: the transistor is amplifying, not fully on. A bit more base current.`, `${formatAmps(ts.ib)} do báze dává ${formatAmps(ts.ic)}, ale na C–E pořád zůstává ${vce} V: tranzistor zesiluje, není úplně sepnutý. Trochu víc proudu do báze.`),
    };
  },
};

/**
 * The gain bench: every transistor lead has its own jumper, so each current can be counted where it
 * enters or leaves the transistor. Q1: E 10, B 11, C 12. LED: anode 16, cathode 14.
 */
const TR_GAIN_WIRES = {
  emitter: ['j10', 'bn10'] as const,
  coll: ['j12', 'j14'] as const,
  base: ['bp5', 'j5'] as const,
  supply: ['bp20', 'j20'] as const,
};

export const TR_GAIN: ChallengeDef = {
  id: 'tr-gain',
  title: t('Measure the gain', 'Změř zesílení'),
  brief:
    t('The base gets its current through 220 kΩ: little enough that the transistor is not saturated. Measure the base current (in W3) and the collector current (in W2, the jumper into the collector). How many times bigger is it? Then check the emitter (W1): what comes out there?', 'Báze dostává proud přes 220 kΩ: dost málo na to, aby tranzistor nebyl v saturaci. Změř proud báze (ve W3) a proud kolektoru (ve W2, propojce do kolektoru). Kolikrát je větší? Pak se podívej na emitor (W1): co vychází tam?'),
  success:
    t('Ic ÷ Ib ≈ 150: the transistor’s current gain, β (h_FE on a datasheet; every 2N3904 differs a little). And the emitter carries both: Ie = Ic + Ib. Kirchhoff’s current law holds inside a transistor too.', 'Ic ÷ Ib ≈ 150: proudové zesílení tranzistoru, β (v katalogovém listu h_FE; každý 2N3904 se trochu liší). A emitorem teče obojí: Ie = Ic + Ib. Kirchhoffův proudový zákon platí i uvnitř tranzistoru.'),
  battery: BATTERY,
  meter: true,
  hideCurrents: true,
  initial: [
    { id: 'q1', kind: 'npn', label: 'Q1', legs: ['f10', 'f12'] },
    { id: 'w1', kind: 'wire', label: 'W1', legs: [...TR_GAIN_WIRES.emitter], color: '#1F1F1F' },
    { id: 'w2', kind: 'wire', label: 'W2', legs: [...TR_GAIN_WIRES.coll], color: '#2E8B3A' },
    { id: 'd1', kind: 'led', label: 'D1', legs: ['g16', 'g14'] },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h16', 'h20'], ohms: 470 },
    { id: 'w4', kind: 'wire', label: 'W4', legs: [...TR_GAIN_WIRES.supply], color: '#C9281C' },
    { id: 'w3', kind: 'wire', label: 'W3', legs: [...TR_GAIN_WIRES.base], color: '#C9281C' },
    { id: 'r2', kind: 'resistor', label: 'R2', legs: ['h5', 'h11'], ohms: 220000 },
  ],
  toolbox: [],
  goals: [
    { id: 'ib', label: t('Base current, in W3', 'Proud báze, ve W3'), latch: true, met: (ctx) => meterReplaces(ctx, TR_GAIN_WIRES.base, 1e-6) },
    { id: 'ic', label: t('Collector current, in W2', 'Proud kolektoru, ve W2'), latch: true, met: (ctx) => meterReplaces(ctx, TR_GAIN_WIRES.coll, 0.001) },
    { id: 'ie', label: t('Emitter current, in W1', 'Proud emitoru, ve W1'), latch: true, met: (ctx) => meterReplaces(ctx, TR_GAIN_WIRES.emitter, 0.001) },
  ],
  knowledge: [NPN_CARD, JUMPER_METER_CARD, NPN_PINS_CARD, SATURATION_CARD],
  hint(ctx) {
    const ts = designed(TR_GAIN).transistors.get('q1')!;
    const l = ctx.latched ?? new Set<string>();
    if (!l.has('ic') && meterReplaces(ctx, TR_GAIN_WIRES.supply, 0.001)) {
      return {
        level: 'info',
        text: t(`${ctx.reading!.text} ${ctx.reading!.unit} in W4: right, it is the same current, since + → R1 → LED → collector is one series loop. But measure it where it enters the transistor: put W4 back and take out W2.`, `${ctx.reading!.text} ${ctx.reading!.unit} ve W4: správně, je to tentýž proud, protože + → R1 → LED → kolektor je jedna sériová smyčka. Ale změř ho tam, kde vstupuje do tranzistoru: vrať W4 a vyndej W2.`),
      };
    }
    const h = jumperMeterHint(ctx, [
      { id: 'w3', holes: TR_GAIN_WIRES.base, name: t('W3 (base)', 'W3 (báze)'), goal: 'ib' },
      { id: 'w2', holes: TR_GAIN_WIRES.coll, name: t('W2 (collector)', 'W2 (kolektor)'), goal: 'ic' },
      { id: 'w1', holes: TR_GAIN_WIRES.emitter, name: t('W1 (emitter)', 'W1 (emitor)'), goal: 'ie' },
      { id: 'w4', holes: TR_GAIN_WIRES.supply, name: t('W4 (supply)', 'W4 (napájení)'), goal: 'ic' },
    ]);
    if (h && h.level === 'good' && meterReplaces(ctx, TR_GAIN_WIRES.emitter, 0.001)) {
      return { level: 'good', text: t(`W1 (emitter): ${ctx.reading!.text} ${ctx.reading!.unit}, a touch more than the collector: the base current comes out here too.`, `W1 (emitor): ${ctx.reading!.text} ${ctx.reading!.unit}, o chlup víc než kolektor: vychází tudy i proud báze.`) };
    }
    if (l.has('ib') && l.has('ic') && (!h || h.level !== 'good')) {
      // Spell out the units: the two readings are in µA and mA.
      const gain = t(`${formatAmps(ts.ic)} ÷ ${formatAmps(ts.ib)} = ${(ts.ic * 1e6).toFixed(0)} µA ÷ ${(ts.ib * 1e6).toFixed(1)} µA ≈ ${Math.round(ts.ic / ts.ib)}: the gain β.`, `${formatAmps(ts.ic)} ÷ ${formatAmps(ts.ib)} = ${(ts.ic * 1e6).toFixed(0)} µA ÷ ${(ts.ib * 1e6).toFixed(1)} µA ≈ ${Math.round(ts.ic / ts.ib)}: zesílení β.`);
      if (!l.has('ie')) return { level: 'good', text: t(`${gain} Last one: the emitter wire W1.`, `${gain} Poslední: emitorový drát W1.`) };
      return { level: 'good', text: t(`${gain} The emitter carries ${formatAmps(ts.ic + ts.ib)}: Ic + Ib.`, `${gain} Emitorem teče ${formatAmps(ts.ic + ts.ib)}: Ic + Ib.`) };
    }
    return h ?? { level: 'info', text: t('Measure W3 (base), W2 (collector) and W1 (emitter), one at a time.', 'Změř W3 (báze), W2 (kolektor) a W1 (emitor), jeden po druhém.') };
  },
};

export const TR_NOT: ChallengeDef = {
  id: 'tr-not',
  title: t('Upside down', 'Naopak'),
  brief: t('Make the LED shine while the button is up, and go out while it is pressed. The transistor still switches the LED. Hint: the button can steal the base current.', 'Udělej, aby LED svítila, dokud tlačítko není stisknuté, a zhasla, když ho stiskneš. LED pořád spíná tranzistor. Nápověda: tlačítko může proud báze ukrást.'),
  success: t('Pressing the button pulls the base to −, so the transistor turns off. Out is the opposite of in: a NOT gate, the simplest piece of logic.', 'Stisk tlačítka stáhne bázi na −, takže se tranzistor rozepne. Výstup je opakem vstupu: hradlo NOT, nejjednodušší kousek logiky.'),
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'through', label: t('The LED’s current flows through the transistor', 'Proud LED teče tranzistorem'), latch: true, met: ledThroughTransistor },
    {
      id: 'not',
      label: t('LED on while the button is up, off while pressed', 'LED svítí, když tlačítko není stisknuté, a nesvítí, když je'),
      met: (ctx) => transistors(ctx.circuit).length > 0 && controls(ctx.circuit).length === 1 && controls(ctx.circuit)[0].kind === 'button' && obeys(ctx, (s) => !s[0]),
    },
    { id: 'noshort', label: t('No short circuit when pressed', 'Po stisku žádný zkrat'), met: (ctx) => controls(ctx.circuit).length > 0 && !shortWhenPressed(ctx) },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('Stealing the base current', 'Krádež proudu báze'),
      wiki: 'Inverter_(logic_gate)',
      html: t('<p>Feed the base from + through 10 kΩ: the transistor is on. Put the button from the <b>base to −</b>: pressed, it gives the base current an easier way out, and the transistor turns off.</p><p>The 10 kΩ keeps the button from shorting + to −.</p>', '<p>Napájej bázi z + přes 10 kΩ: tranzistor je sepnutý. Dej tlačítko z <b>báze na −</b>: stisknuté nabídne proudu báze snazší cestu ven a tranzistor se rozepne.</p><p>Díky 10 kΩ tlačítko nezkratuje + s −.</p>'),
    },
    NPN_CARD,
    BASE_R_CARD,
  ],
  hint(ctx) {
    const h = npnHint(ctx);
    if (h) return h;
    if (controls(ctx.circuit).length > 0 && shortWhenPressed(ctx)) return { level: 'warn', text: t('Pressing the button would short + to −. Keep the 10 kΩ between + and the base, and the button between the base and −.', 'Stisk tlačítka by zkratoval + s −. Nech 10 kΩ mezi + a bází a tlačítko mezi bází a −.') };
    const ts = tState(ctx, transistors(ctx.circuit)[0])!;
    if (buttonsHeld(ctx.circuit)) {
      if (ledLit(ctx)) return { level: 'info', text: t('Pressed, and the LED is still on. Pressing must pull the base to −: put the button between the base and the − rail.', 'Stisknuto, a LED pořád svítí. Stisk musí stáhnout bázi na −: dej tlačítko mezi bázi a lištu −.') };
      return { level: 'good', text: t('Pressed: the base current goes through the button instead, so the LED is off. Let go to check that it comes back.', 'Stisknuto: proud báze teče místo toho tlačítkem, takže LED nesvítí. Pusť ho a ověř, že se zase rozsvítí.') };
    }
    if (ledThroughTransistor(ctx)) return { level: 'good', text: t(`Button up: ${formatAmps(ts.ib)} into the base, LED on. Now press the button.`, `Tlačítko puštěné: ${formatAmps(ts.ib)} do báze, LED svítí. Teď tlačítko stiskni.`) };
    if (ts.ib < 1e-6) return { level: 'info', text: t('With the button up, the base needs current: + → 10 kΩ → B. And the LED: + → 470 Ω → LED → C, E → −.', 'S puštěným tlačítkem potřebuje báze proud: + → 10 kΩ → B. A LED: + → 470 Ω → LED → C, E → −.') };
    return circuitHint(ctx);
  },
};

// ====================================================================== Logic Gates

/** One row of a gate's truth table: which inputs were on, whether the LED lit, the most any input carried. */
interface GateRow {
  inputs: boolean[];
  lit: boolean;
  inputA: number;
}

/** The two slide switches A and B, in the order they went onto the board. */
const gateInputs = (c: Circuit): Part[] => controls(c).filter((p) => p.kind === 'switch');

/** Every on/off combination of the inputs, simulated. */
function gateTable(ctx: GoalCtx): GateRow[] {
  const ins = gateInputs(ctx.circuit);
  const rows: GateRow[] = [];
  for (let mask = 0; mask < 1 << ins.length; mask++) {
    const inputs = ins.map((_, i) => Boolean(mask & (1 << i)));
    const parts = ctx.circuit.parts.map((p) => {
      const k = ins.indexOf(p);
      return k >= 0 ? { ...p, closed: inputs[k] } : p;
    });
    const sim = simulate({ ...ctx.circuit, parts });
    rows.push({
      inputs,
      lit: leds(ctx.circuit).some((p) => !sim.newlyBurnt.includes(p.id) && ['lit', 'hot'].includes(sim.led.get(p.id) ?? '')),
      inputA: Math.max(0, ...ins.map((p) => Math.abs(sim.current.get(p.id) ?? 0))),
    });
  }
  return rows;
}

/** A switch carrying more than this is switching the LED itself, not just feeding a base. */
const SIGNAL_MAX_A = 0.002;

/** Two transistors and two input switches, and in every combination the switches carry only signal. */
const gateBuilt = (ctx: GoalCtx): boolean => transistors(ctx.circuit).length >= 2 && gateInputs(ctx.circuit).length === 2 && controls(ctx.circuit).length === 2;

function gateMet(ctx: GoalCtx, rule: (a: boolean, b: boolean) => boolean): boolean {
  if (!gateBuilt(ctx)) return false;
  return gateTable(ctx).every((r) => r.lit === rule(r.inputs[0], r.inputs[1]) && r.inputA < SIGNAL_MAX_A) && transistorsSwitch(ctx, rule);
}

/**
 * At least two transistors do the work: without any one of them the table goes wrong. A dim LED on
 * a big resistor keeps even switches that carry its current under SIGNAL_MAX_A, so the current alone
 * would let a gate of bare switches pass, with the transistors idle beside it.
 */
function transistorsSwitch(ctx: GoalCtx, rule: (a: boolean, b: boolean) => boolean): boolean {
  const needed = transistors(ctx.circuit).filter((q) => {
    const without = { ...ctx, circuit: { ...ctx.circuit, parts: ctx.circuit.parts.filter((p) => p !== q) } };
    return gateTable(without).some((r) => r.lit !== rule(r.inputs[0], r.inputs[1]));
  });
  return needed.length >= 2;
}

const bit = (x: boolean): string => (x ? '1' : '0');

/** Shared feedback: parts missing, a switch doing the transistors' job, then the first wrong row of the table. */
function gateHint(ctx: GoalCtx, name: string, rule: (a: boolean, b: boolean) => boolean, recipe: string): Hint {
  const h = troubleHint(ctx);
  if (h) return h;
  const nq = transistors(ctx.circuit).length;
  const ins = gateInputs(ctx.circuit);
  if (nq < 2) return { level: 'info', text: `${nq ? t('One transistor so far: a gate with two inputs needs two.', 'Zatím jeden tranzistor: hradlo se dvěma vstupy potřebuje dva.') : t('Put two transistors on the board, one per input.', 'Dej na desku dva tranzistory, jeden na každý vstup.')} ${recipe}` };
  if (ins.length !== 2 || controls(ctx.circuit).length !== 2) return { level: 'info', text: t('Use exactly two slide switches as the inputs: A is the first, B the second. Each feeds one base from + through 10 kΩ.', 'Jako vstupy použij přesně dva posuvné spínače: A je první, B druhý. Každý napájí jednu bázi z + přes 10 kΩ.') };
  if (!leds(ctx.circuit).length) return { level: 'info', text: t(`Now the LED, the gate’s output. ${recipe}`, `Teď LED, výstup hradla. ${recipe}`) };
  const table = gateTable(ctx);
  const [a, b] = ins.map((p) => p.label);
  const heavy = table.find((r) => r.inputA >= SIGNAL_MAX_A);
  if (heavy) return { level: 'warn', text: t(`A switch carries ${formatAmps(heavy.inputA)}: it is switching the LED itself. The inputs may only feed the bases, through 10 kΩ; the transistors do the switching.`, `Spínačem teče ${formatAmps(heavy.inputA)}: spíná LED sám. Vstupy smějí jen napájet báze přes 10 kΩ; spínají tranzistory.`) };
  const shown = table.map((r) => `${bit(r.inputs[0])}${bit(r.inputs[1])}→${bit(r.lit)}`).join('  ');
  const wrong = table.find((r) => r.lit !== rule(r.inputs[0], r.inputs[1]));
  if (!wrong && !transistorsSwitch(ctx, rule)) return { level: 'warn', text: t(`The table is right, but not both transistors are at work: take one out and the LED still does the same. The switches may only feed the bases; the transistors must switch the LED. ${recipe}`, `Tabulka sedí, ale nepracují oba tranzistory: jeden vytáhneš a LED se chová pořád stejně. Spínače smějí jen napájet báze; LED musí spínat tranzistory. ${recipe}`) };
  if (!wrong) return { level: 'good', text: t(`${name}, every row right: ${shown} (${a} ${b} → LED).`, `${name}, všechny řádky správně: ${shown} (${a} ${b} → LED).`) };
  const state = (on: boolean): string => (on ? t('on', 'zapnutý') : t('off', 'vypnutý'));
  return {
    level: 'info',
    text: t(`${a} ${state(wrong.inputs[0])}, ${b} ${state(wrong.inputs[1])}: the LED is ${wrong.lit ? 'lit' : 'dark'}, but ${name} wants it ${wrong.lit ? 'dark' : 'lit'}. Your table: ${shown}. ${recipe}`, `${a} ${state(wrong.inputs[0])}, ${b} ${state(wrong.inputs[1])}: LED ${wrong.lit ? 'svítí' : 'nesvítí'}, ale ${name} chce, aby ${wrong.lit ? 'nesvítila' : 'svítila'}. Tvoje tabulka: ${shown}. ${recipe}`),
  };
}

const GATE_TOOLS: ToolItem[] = [{ kind: 'npn' }, { kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }];

const TRUTH_TABLE_CARD: KnowledgeCard = {
  title: t('Truth table', 'Pravdivostní tabulka'),
  wiki: 'Truth_table',
  html: t('<p>A gate is described completely by what it does for <b>every</b> combination of its inputs. 1 means on (switch closed, LED lit), 0 off. Two inputs: four rows.</p><p class="formula">A B → out</p><p>The hint shows your circuit’s table, tested row by row.</p>', '<p>Hradlo je úplně popsané tím, co dělá pro <b>každou</b> kombinaci svých vstupů. 1 znamená zapnuto (spínač sepnutý, LED svítí), 0 vypnuto. Dva vstupy: čtyři řádky.</p><p class="formula">A B → výstup</p><p>Nápověda ukazuje tabulku tvého obvodu, otestovanou řádek po řádku.</p>'),
};
const RTL_CARD: KnowledgeCard = {
  title: t('Transistors as logic', 'Tranzistory jako logika'),
  wiki: 'Resistor–transistor_logic',
  html: t('<p>Each input feeds one transistor’s base through <b>10 kΩ</b>: a switch that is on turns its transistor on. The inputs carry only a trickle; the transistors switch the LED.</p><p>Early computers were built from exactly this: <b>resistor–transistor logic</b> (RTL).</p>', '<p>Každý vstup napájí bázi jednoho tranzistoru přes <b>10 kΩ</b>: zapnutý spínač sepne svůj tranzistor. Vstupy vedou jen pramínek; LED spínají tranzistory.</p><p>Přesně z tohohle se stavěly rané počítače: <b>rezistorově-tranzistorová logika</b> (RTL).</p>'),
};
const GATE_AND_CARD: KnowledgeCard = {
  title: t('AND: one after the other', 'AND: jeden za druhým'),
  wiki: 'AND_gate',
  html: t('<p>Stack the two transistors: the LED’s current goes into Q2’s collector, out of its emitter into Q1’s collector, and out of Q1’s emitter to −. It can pass only when <b>both</b> are on.</p><p class="formula">out = A · B</p>', '<p>Postav tranzistory nad sebe: proud LED jde do kolektoru Q2, z jeho emitoru do kolektoru Q1 a z emitoru Q1 na −. Projde jen tehdy, když jsou sepnuté <b>oba</b>.</p><p class="formula">výstup = A · B</p>'),
};
const GATE_OR_CARD: KnowledgeCard = {
  title: t('OR: side by side', 'OR: vedle sebe'),
  wiki: 'OR_gate',
  html: t('<p>Both transistors between the same two strips: collectors together (under the LED), emitters together (to −). Either one can carry the LED’s current.</p><p class="formula">out = A + B</p>', '<p>Oba tranzistory mezi stejnými dvěma pruhy: kolektory spolu (pod LED), emitory spolu (na −). Proud LED zvládne vést kterýkoli z nich.</p><p class="formula">výstup = A + B</p>'),
};
const NAND_CARD: KnowledgeCard = {
  title: t('Inverting: NAND and NOR', 'Negace: NAND a NOR'),
  wiki: 'NAND_gate',
  html: t('<p>Feed the LED from + through 470 Ω, LED to −. The point between the resistor and the LED is the <b>output</b>. Transistors from the output to − steal the LED’s current when they turn on, as in the NOT gate.</p><p>Stacked (AND) they give <b>NAND</b>: dark only when both are on. Side by side (OR) they give <b>NOR</b>.</p>', '<p>Napájej LED z + přes 470 Ω, LED na −. Bod mezi rezistorem a LED je <b>výstup</b>. Tranzistory z výstupu na − po sepnutí ukradnou proud LED, stejně jako u hradla NOT.</p><p>Nad sebou (AND) dávají <b>NAND</b>: tma, jen když jsou sepnuté oba. Vedle sebe (OR) dávají <b>NOR</b>.</p>'),
};
const UNIVERSAL_CARD: KnowledgeCard = {
  title: t('Universal gates', 'Univerzální hradla'),
  wiki: 'Functional_completeness',
  html: t('<p>NAND alone can build every other gate: NOT is a NAND with its inputs joined, AND is NAND then NOT, and so on. The same holds for NOR.</p><p>That is why chips are often made of nothing but NAND gates.</p>', '<p>Ze samotných NAND se dá postavit každé jiné hradlo: NOT je NAND se spojenými vstupy, AND je NAND a za ním NOT a tak dál. Totéž platí pro NOR.</p><p>Proto se čipy často skládají jen z hradel NAND.</p>'),
};

const AND_RECIPE = t('For AND: + → 470 Ω → LED → Q2’s collector; Q2’s emitter → Q1’s collector; Q1’s emitter → −. A feeds Q1’s base, B feeds Q2’s, each from + through a switch and 10 kΩ.', 'Pro AND: + → 470 Ω → LED → kolektor Q2; emitor Q2 → kolektor Q1; emitor Q1 → −. A napájí bázi Q1, B bázi Q2, každý z + přes spínač a 10 kΩ.');
const OR_RECIPE = t('For OR: + → 470 Ω → LED → both collectors; both emitters → −. A feeds one base, B the other, each from + through a switch and 10 kΩ.', 'Pro OR: + → 470 Ω → LED → oba kolektory; oba emitory → −. A napájí jednu bázi, B druhou, každý z + přes spínač a 10 kΩ.');
const NAND_RECIPE = t('For NAND: + → 470 Ω → output strip → LED → −. From the output strip: Q2’s collector; Q2’s emitter → Q1’s collector; Q1’s emitter → −. Each switch feeds a base through 10 kΩ.', 'Pro NAND: + → 470 Ω → výstupní pruh → LED → −. Z výstupního pruhu: kolektor Q2; emitor Q2 → kolektor Q1; emitor Q1 → −. Každý spínač napájí jednu bázi přes 10 kΩ.');
const NOR_RECIPE = t('For NOR: + → 470 Ω → output strip → LED → −. Both collectors on the output strip, both emitters on −. Each switch feeds a base through 10 kΩ.', 'Pro NOR: + → 470 Ω → výstupní pruh → LED → −. Oba kolektory na výstupní pruh, oba emitory na −. Každý spínač napájí jednu bázi přes 10 kΩ.');

const andRule = (a: boolean, b: boolean): boolean => a && b;
const orRule = (a: boolean, b: boolean): boolean => a || b;
const nandRule = (a: boolean, b: boolean): boolean => !(a && b);
const norRule = (a: boolean, b: boolean): boolean => !(a || b);

/** A gate challenge's goals: the parts, the whole truth table, nothing burnt. */
function gateGoals(name: string, rule: (a: boolean, b: boolean) => boolean): Goal[] {
  return [
    { id: 'parts', label: t('Two transistors, two switches (A and B), an LED', 'Dva tranzistory, dva spínače (A a B), LED'), met: (ctx) => gateBuilt(ctx) && leds(ctx.circuit).length > 0 },
    { id: 'table', label: t(`The LED follows A ${name} B in all four combinations; the switches only feed the bases`, `LED se řídí A ${name} B ve všech čtyřech kombinacích; spínače jen napájejí báze`), met: (ctx) => gateMet(ctx, rule) },
    noBurnt,
  ];
}

// ---------------------------------------------------------------------- Main hex: Switch Logic

/**
 * Logic from switches alone: the switches carry the LED's current, and here that is the point.
 * Inverting gates take the LED's current away by shorting it past the LED.
 */
type SlRule = (inputs: boolean[]) => boolean;

/** Orders of n inputs: the goal accepts any switch as A, B or C. */
function orders(n: number): number[][] {
  if (n <= 1) return [[0]];
  return orders(n - 1).flatMap((o) => Array.from({ length: n }, (_, k) => [...o.slice(0, k), n - 1, ...o.slice(k)]));
}

/** Slide switches by their label number (S1 first), so A, B, C read as S1, S2, S3. */
const slInputs = (c: Circuit): Part[] => [...gateInputs(c)].sort((a, b) => Number(a.label.slice(1)) - Number(b.label.slice(1)));

function slTable(ctx: GoalCtx): GateRow[] {
  const ins = slInputs(ctx.circuit);
  // gateTable follows the board's order; map it onto S1, S2, S3.
  const board = gateInputs(ctx.circuit);
  return gateTable(ctx).map((r) => ({ ...r, inputs: ins.map((p) => r.inputs[board.indexOf(p)]) }));
}

const slBuilt = (ctx: GoalCtx, n: number): boolean => slInputs(ctx.circuit).length === n && controls(ctx.circuit).length === n && leds(ctx.circuit).length > 0;

function slMet(ctx: GoalCtx, n: number, rule: SlRule): boolean {
  if (!slBuilt(ctx, n)) return false;
  const table = slTable(ctx);
  return orders(n).some((o) => table.every((r) => r.lit === rule(o.map((k) => r.inputs[k]))));
}

function slHint(ctx: GoalCtx, n: number, name: string, rule: SlRule, recipe: string): Hint {
  const h = troubleHint(ctx);
  if (h) return h;
  const ins = slInputs(ctx.circuit);
  const want = n === 1 ? t('one slide switch', 'jeden posuvný spínač') : t(`${n} slide switches`, `${n} posuvné spínače`);
  if (ins.length !== n || controls(ctx.circuit).length !== n) return { level: 'info', text: `${t(`Use exactly ${want} as the input${n > 1 ? 's' : ''}`, `Jako ${n > 1 ? 'vstupy' : 'vstup'} použij přesně ${want}`)}${n > 1 ? t(`: ${ins.length} on the board now`, `: teď jich je na desce ${ins.length}`) : ''}. ${recipe}` };
  if (!leds(ctx.circuit).length) return { level: 'info', text: t(`Now the LED, the output. ${recipe}`, `Teď LED, výstup. ${recipe}`) };
  const table = slTable(ctx);
  const shown = table.map((r) => `${r.inputs.map(bit).join('')}→${bit(r.lit)}`).join('  ');
  const names = ins.map((p) => p.label).join(' ');
  if (slMet(ctx, n, rule)) return { level: 'good', text: t(`${name}, every row right: ${shown} (${names} → LED).`, `${name}, všechny řádky správně: ${shown} (${names} → LED).`) };
  const wrong = table.find((r) => r.lit !== rule(r.inputs)) ?? table[0];
  const state = wrong.inputs.map((on, i) => `${ins[i].label} ${on ? t('on', 'zapnutý') : t('off', 'vypnutý')}`).join(', ');
  return { level: 'info', text: t(`${state}: the LED is ${wrong.lit ? 'lit' : 'dark'}, but ${name} wants it ${wrong.lit ? 'dark' : 'lit'}. Your table (${names} → LED): ${shown}. ${recipe}`, `${state}: LED ${wrong.lit ? 'svítí' : 'nesvítí'}, ale ${name} chce, aby ${wrong.lit ? 'nesvítila' : 'svítila'}. Tvoje tabulka (${names} → LED): ${shown}. ${recipe}`) };
}

function slGoals(n: number, label: string, rule: SlRule): Goal[] {
  return [
    { id: 'parts', label: ['', t('One slide switch and an LED', 'Jeden posuvný spínač a LED'), t('Two slide switches and an LED', 'Dva posuvné spínače a LED'), t('Three slide switches and an LED', 'Tři posuvné spínače a LED')][n], met: (ctx) => slBuilt(ctx, n) },
    { id: 'table', label, met: (ctx) => slMet(ctx, n, rule) },
    noBurnt,
  ];
}

const SL_TOOLS: ToolItem[] = [{ kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }];

const SL_NOT_CARD: KnowledgeCard = {
  title: t('NOT: take the current away', 'NOT: odveď proud jinam'),
  wiki: 'Inverter_(logic_gate)',
  html: t('<p>+ → 470 Ω → LED → −. A switch from the point between the resistor and the LED straight to − offers the current an easier road: closed, it carries everything past the LED, and the LED goes dark.</p><p>The resistor still limits the current, so nothing is shorted. Switch on, light off: <b>out = NOT A</b>.</p>', '<p>+ → 470 Ω → LED → −. Spínač z bodu mezi rezistorem a LED rovnou na − nabídne proudu snazší cestu: sepnutý vede všechno kolem LED a LED zhasne.</p><p>Proud pořád omezuje rezistor, takže nic není ve zkratu. Spínač zapnutý, světlo zhasnuté: <b>výstup = NOT A</b>.</p>'),
};
const SL_SERIES_CARD: KnowledgeCard = {
  title: t('Series is AND, parallel is OR', 'Sériově je AND, paralelně OR'),
  wiki: 'Boolean_algebra',
  html: t('<p>Two switches in a row (series) conduct only when <b>both</b> are closed: AND. Side by side (parallel), <b>either</b> one will do: OR.</p><p>Put such a pair across the LED instead of in its path, and the answer turns upside down: series gives NAND, parallel gives NOR.</p>', '<p>Dva spínače za sebou (sériově) vedou, jen když jsou sepnuté <b>oba</b>: AND. Vedle sebe (paralelně) stačí <b>kterýkoli</b>: OR.</p><p>Dej takovou dvojici paralelně k LED místo do její cesty a odpověď se obrátí: sériově dá NAND, paralelně NOR.</p>'),
};
const SL_COMBO_CARD: KnowledgeCard = {
  title: t('Building bigger logic', 'Větší logika'),
  wiki: 'Logic_gate',
  html: t('<p>Any logic sentence can be wired: “A and (B or C)” is switch A in series with a parallel pair B, C.</p><p>Relay control cabinets ran whole machines this way, and the same sentences become ladder diagrams in a PLC.</p>', '<p>Zapojit se dá každá logická věta: „A a (B nebo C)“ je spínač A v sérii s paralelní dvojicí B, C.</p><p>Takhle řídily celé stroje reléové rozvaděče a tytéž věty se v PLC stávají žebříčkovými diagramy.</p>'),
};

const SL_NOT_RECIPE = t('The LED from + through 470 Ω to −; the switch from the strip between the resistor and the LED to −.', 'LED z + přes 470 Ω na −; spínač z pruhu mezi rezistorem a LED na −.');
const SL_NAND_RECIPE = t('The LED from + through 470 Ω to −; from the strip between the resistor and the LED, S1 then S2 in series to −.', 'LED z + přes 470 Ω na −; z pruhu mezi rezistorem a LED S1 a za ním S2 v sérii na −.');
const SL_COMBO_RECIPE = t('S1 (the key) in series with S2 and S3 side by side: + → S1 → a strip; from it S2 and S3 both to a second strip; then 470 Ω → LED → −.', 'S1 (klíček) v sérii s S2 a S3 vedle sebe: + → S1 → pruh; z něj S2 i S3 na druhý pruh; pak 470 Ω → LED → −.');

export const SL_NOT: ChallengeDef = {
  id: 'sl-not',
  title: t('Switch on, light off', 'Spínač zapnutý, světlo zhasnuté'),
  brief: t('A NOT gate from one slide switch: the LED is lit while the switch is off, and dark while it is on. The switch must not sit in the LED’s path: give the current a way around the LED.', 'Hradlo NOT z jednoho posuvného spínače: LED svítí, když je spínač vypnutý, a nesvítí, když je zapnutý. Spínač nesmí být v cestě proudu LED: dej proudu cestu kolem LED.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Switch Logic', 'Logika ze spínačů'),
    body: t('Switches in series made AND, side by side OR. Now turn logic upside down: a switch that takes the LED’s current away makes NOT, and from AND, OR and NOT you can build any logic there is.', 'Spínače v sérii daly AND, vedle sebe OR. Teď logiku obrať: spínač, který LED odebere proud, dělá NOT, a z AND, OR a NOT se dá postavit jakákoli logika.'),
    tools: [t('Slide switches as the inputs', 'Posuvné spínače jako vstupy'), t('One LED as the output', 'Jedna LED jako výstup'), '470 Ω'],
    knowledge: [t('NOT: the current takes the easy road', 'NOT: proud jde snazší cestou'), t('NAND from switches', 'NAND ze spínačů'), t('Combining gates', 'Skládání hradel')],
  },
  success: t('Closed, the switch carries the current past the LED: switch on, light off. Logic engineers call it an inverter.', 'Sepnutý spínač vede proud kolem LED: spínač zapnutý, světlo zhasnuté. Logici tomu říkají invertor.'),
  battery: BATTERY,
  toolbox: SL_TOOLS,
  goals: slGoals(1, t('LED lit when the switch is off, dark when it is on', 'LED svítí, když je spínač vypnutý, a nesvítí, když je zapnutý'), (x) => !x[0]),
  knowledge: [SL_NOT_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => slHint(ctx, 1, 'NOT', (x) => !x[0], SL_NOT_RECIPE),
};

export const SL_NAND: ChallengeDef = {
  id: 'sl-nand',
  title: t('Two keys to darkness', 'Dva klíče ke tmě'),
  brief: t('A NAND gate from two slide switches: the LED stays lit, and goes dark only when S1 and S2 are both on.', 'Hradlo NAND ze dvou posuvných spínačů: LED svítí a zhasne, jen když jsou zapnuté S1 i S2.'),
  success: t('Two switches in series across the LED: AND, turned upside down by stealing the current. NAND alone can build every other gate.', 'Dva spínače v sérii paralelně k LED: AND, obrácené krádeží proudu. Ze samotných NAND se dá postavit každé jiné hradlo.'),
  battery: BATTERY,
  toolbox: SL_TOOLS,
  goals: slGoals(2, t('Dark only when both switches are on, lit in the other three combinations', 'Tma, jen když jsou zapnuté oba spínače; ve zbylých třech kombinacích svítí'), (x) => !(x[0] && x[1])),
  knowledge: [SL_SERIES_CARD, SL_NOT_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => slHint(ctx, 2, 'NAND', (x) => !(x[0] && x[1]), SL_NAND_RECIPE),
};

export const SL_COMBO: ChallengeDef = {
  id: 'sl-combo',
  title: t('Key and a button', 'Klíček a tlačítko'),
  brief: t('A machine starts only with its key turned (S1) and either of two start switches on (S2 or S3): the LED lights for S1 AND (S2 OR S3), in all eight combinations.', 'Stroj se rozběhne, jen když je otočený klíček (S1) a zapnutý jeden ze dvou startovacích spínačů (S2 nebo S3): LED svítí pro S1 AND (S2 OR S3), ve všech osmi kombinacích.'),
  success: t('A in series with B and C side by side: your first logic sentence in copper. Every control panel is built of such sentences.', 'A v sérii s B a C vedle sebe: tvoje první logická věta v mědi. Z takových vět se skládá každý ovládací panel.'),
  battery: BATTERY,
  toolbox: SL_TOOLS,
  goals: slGoals(3, t('The LED follows S1 AND (S2 OR S3) in all eight combinations', 'LED se řídí S1 AND (S2 OR S3) ve všech osmi kombinacích'), (x) => x[0] && (x[1] || x[2])),
  knowledge: [SL_COMBO_CARD, SL_SERIES_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => slHint(ctx, 3, 'S1 AND (S2 OR S3)', (x) => x[0] && (x[1] || x[2]), SL_COMBO_RECIPE), // i18n-ignore: a logic expression, the same in every language
};

export const LG_AND: ChallengeDef = {
  id: 'lg-and',
  title: t('Both at once', 'Oba naráz'),
  brief: t('Two slide switches are the inputs, A and B. Build an AND gate from two transistors: the LED lights only when A and B are both on. The switches may only feed the bases (through 10 kΩ); the LED’s current must flow through the transistors.', 'Vstupy A a B jsou dva posuvné spínače. Postav ze dvou tranzistorů hradlo AND: LED svítí, jen když jsou zapnuté A i B. Spínače smějí jen napájet báze (přes 10 kΩ); proud LED musí téct tranzistory.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Logic Gates', 'Logická hradla'),
    body: t('Switches in series and in parallel already made AND and OR. But in a computer, the output of one gate must drive the inputs of the next, with no hand on a switch. Transistors make that possible: a trickle in, a full current out.', 'Spínače v sérii a paralelně už daly AND a OR. Jenže v počítači musí výstup jednoho hradla ovládat vstupy dalšího, bez ruky na spínači. Umožňují to tranzistory: dovnitř pramínek, ven plný proud.'),
    tools: [t('Two slide switches as inputs A and B', 'Dva posuvné spínače jako vstupy A a B'), t('NPN transistors (2N3904)', 'Tranzistory NPN (2N3904)'), t('Resistors 470 Ω and 10 kΩ', 'Rezistory 470 Ω a 10 kΩ')],
    knowledge: [t('Truth tables', 'Pravdivostní tabulky'), t('AND and OR from transistors', 'AND a OR z tranzistorů'), t('NAND and NOR', 'NAND a NOR'), t('Universal gates', 'Univerzální hradla')],
  },
  success: t('Two transistors stacked: the LED’s current must pass both, so both bases must be fed. A gate whose inputs take a trickle and whose output drives a load: that is what lets gates drive gates.', 'Dva tranzistory nad sebou: proud LED musí projít oběma, takže proud musí dostat obě báze. Hradlo, jehož vstupy berou pramínek a výstup ovládá zátěž: díky tomu můžou hradla ovládat další hradla.'),
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('AND', andRule),
  knowledge: [GATE_AND_CARD, RTL_CARD, TRUTH_TABLE_CARD, NPN_PINS_CARD],
  hint: (ctx) => gateHint(ctx, 'AND', andRule, AND_RECIPE),
};

export const LG_OR: ChallengeDef = {
  id: 'lg-or',
  title: t('Either one', 'Kterýkoli'),
  brief: t('Now an OR gate: the LED lights when A or B (or both) is on. Again two transistors do the switching; the switches only feed the bases.', 'Teď hradlo OR: LED svítí, když je zapnutý A nebo B (nebo oba). Spínají zase dva tranzistory; spínače jen napájejí báze.'),
  success: t('Side by side, each transistor is a road of its own for the LED’s current. One on is enough.', 'Vedle sebe je každý tranzistor samostatnou cestou pro proud LED. Stačí jeden sepnutý.'),
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('OR', orRule),
  knowledge: [GATE_OR_CARD, RTL_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => gateHint(ctx, 'OR', orRule, OR_RECIPE),
};

export const LG_NAND: ChallengeDef = {
  id: 'lg-nand',
  title: t('Not both', 'Ne oba'),
  brief: t('A NAND gate (NOT AND): the LED is lit, and goes dark only when A and B are both on. Hint: the transistors can steal the LED’s current, as in the NOT gate.', 'Hradlo NAND (NOT AND): LED svítí a zhasne, jen když jsou zapnuté A i B. Nápověda: tranzistory můžou proud LED ukrást, jako u hradla NOT.'),
  success: t('Stacked transistors pull the output to − only when both are on: AND, turned upside down. NAND is the workhorse of digital chips.', 'Tranzistory nad sebou stáhnou výstup na −, jen když jsou sepnuté oba: AND, obrácené. NAND je tahoun digitálních čipů.'),
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('NAND', nandRule),
  knowledge: [NAND_CARD, UNIVERSAL_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => gateHint(ctx, 'NAND', nandRule, NAND_RECIPE),
};

export const LG_NOR: ChallengeDef = {
  id: 'lg-nor',
  title: t('Neither', 'Ani jeden'),
  brief: t('Last one, on your own: a NOR gate. The LED lights only when neither A nor B is on.', 'Poslední, a sám: hradlo NOR. LED svítí, jen když není zapnutý ani A, ani B.'),
  success: t('Either transistor alone pulls the output down: OR, upside down. With NOR alone you could build a whole computer; the Apollo guidance computer was made of nothing but NOR gates.', 'Výstup stáhne dolů kterýkoli tranzistor sám: OR, obrácené. Jen z NOR by se dal postavit celý počítač; řídicí počítač Apolla byl složený jen z hradel NOR.'),
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('NOR', norRule),
  knowledge: [NAND_CARD, UNIVERSAL_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => gateHint(ctx, 'NOR', norRule, NOR_RECIPE),
};

// ---------------------------------------------------------------------- Side hex: Flip-Flops

/**
 * A cross-coupled latch, prebuilt. Q1 (E 6, B 7, C 8) and Q2 turned round (E 16, B 15, C 14) on the
 * bottom half, each with its LED and 470 Ω from +: D1 on Q1 is Q, D2 on Q2 is Q̄. The ring runs over
 * the top half: C8 → jumper up → R3 10 kΩ → jumper down → B15, and C14 → R4 10 kΩ → B7.
 */
const FF_PARTS: Part[] = [
  { id: 'q1', kind: 'npn', label: 'Q1', legs: ['f6', 'f8'] },
  { id: 'we1', kind: 'wire', label: 'W1', legs: ['j6', 'bn6'], color: '#1F1F1F' },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['h5', 'h8'] },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['i5', 'i1'], ohms: 470 },
  { id: 'wp1', kind: 'wire', label: 'W2', legs: ['bp1', 'j1'], color: '#C9281C' },
  { id: 'q2', kind: 'npn', label: 'Q2', legs: ['f16', 'f14'] },
  { id: 'we2', kind: 'wire', label: 'W3', legs: ['j16', 'bn16'], color: '#1F1F1F' },
  { id: 'd2', kind: 'led', label: 'D2', legs: ['h17', 'h14'] },
  { id: 'r2', kind: 'resistor', label: 'R2', legs: ['i17', 'i21'], ohms: 470 },
  { id: 'wp2', kind: 'wire', label: 'W4', legs: ['bp21', 'j21'], color: '#C9281C' },
  { id: 'wa', kind: 'wire', label: 'W5', legs: ['g8', 'd8'], color: '#2E8B3A' },
  { id: 'r3', kind: 'resistor', label: 'R3', legs: ['c8', 'c15'], ohms: 10000 },
  { id: 'wb', kind: 'wire', label: 'W6', legs: ['d15', 'g15'], color: '#2E8B3A' },
  { id: 'wc', kind: 'wire', label: 'W7', legs: ['g14', 'e14'], color: '#E0B000' },
  { id: 'r4', kind: 'resistor', label: 'R4', legs: ['a14', 'a7'], ohms: 10000 },
  { id: 'wd', kind: 'wire', label: 'W8', legs: ['e7', 'g7'], color: '#E0B000' },
];

const lit = (ctx: GoalCtx, id: string): boolean => {
  const p = ctx.circuit.parts.find((x) => x.id === id);
  return Boolean(p && isLit(ctx, p));
};
/** Q is set: D1 lit, D2 not (and the other way round for reset). */
const ffSet = (ctx: GoalCtx): boolean => lit(ctx, 'd1') && !lit(ctx, 'd2');
const ffReset = (ctx: GoalCtx): boolean => lit(ctx, 'd2') && !lit(ctx, 'd1');
const anyButtonHeld = (ctx: GoalCtx): boolean => buttonsHeld(ctx.circuit);
const was = (ctx: GoalCtx, id: string): boolean => Boolean(ctx.latched?.has(id));

const LATCH_CARD: KnowledgeCard = {
  title: t('Two inverters in a ring', 'Dva invertory v kruhu'),
  wiki: 'Flip-flop_(electronics)#Set-reset_latches',
  html: t('<p>Each transistor is a NOT gate, and each one’s output (its collector) feeds the other’s input (its base) through 10 kΩ. If Q1 is on, its collector is low, so Q2 gets nothing and stays off; Q2’s collector is high and keeps Q1 on. The other way round is just as stable.</p><p>Two stable states: <b>one bit</b> of memory.</p>', '<p>Každý tranzistor je hradlo NOT a výstup každého z nich (kolektor) napájí vstup druhého (bázi) přes 10 kΩ. Když je Q1 sepnutý, jeho kolektor je na nízké úrovni, takže Q2 nedostane nic a zůstane rozepnutý; kolektor Q2 je na vysoké úrovni a drží Q1 sepnutý. Opačný stav je stejně stabilní.</p><p>Dva stabilní stavy: <b>jeden bit</b> paměti.</p>'),
};
const SR_CARD: KnowledgeCard = {
  title: t('SET and RESET', 'SET a RESET'),
  wiki: 'Flip-flop_(electronics)',
  html: t('<p>To flip it, steal one base’s current for a moment: a button from that base to −. <b>SET</b> pulls Q2’s base down, so Q2 turns off and Q1 on: Q (D1) lights. <b>RESET</b> pulls Q1’s base down: Q̄ (D2) lights.</p><p>Let go, and the ring holds the new state.</p>', '<p>K překlopení stačí na chvilku ukrást proud jedné báze: tlačítko z té báze na −. <b>SET</b> stáhne dolů bázi Q2, takže se Q2 rozepne a Q1 sepne: rozsvítí se Q (D1). <b>RESET</b> stáhne dolů bázi Q1: rozsvítí se Q̄ (D2).</p><p>Pusť tlačítko a kruh nový stav podrží.</p>'),
};
const SRAM_CARD: KnowledgeCard = {
  title: t('Your computer’s memory', 'Paměť tvého počítače'),
  wiki: 'Static_random-access_memory',
  html: t('<p>The cache memory inside every processor (SRAM) stores each bit in exactly this: two cross-coupled inverters, six transistors per bit, billions of them.</p><p>Cut the power and the bit is gone: it is <b>volatile</b> memory.</p>', '<p>Vyrovnávací paměť (cache) v každém procesoru (SRAM) ukládá každý bit přesně takhle: dva křížem propojené invertory, šest tranzistorů na bit, miliardy kusů.</p><p>Vypni napájení a bit je pryč: je to <b>nestálá</b> (volatilní) paměť.</p>'),
};

export const FF_LATCH: ChallengeDef = {
  id: 'ff-latch',
  title: t('One bit of memory', 'Jeden bit paměti'),
  brief: t('Q1 and Q2 are wired in a ring: each collector feeds the other’s base through 10 kΩ (R3 and R4, over the top half). D1 shows Q, D2 shows Q̄. Add a SET button from Q2’s base (column 15) to −, and a RESET button from Q1’s base (column 7) to −. Then show that it remembers.', 'Q1 a Q2 jsou zapojené do kruhu: každý kolektor napájí bázi druhého přes 10 kΩ (R3 a R4, přes horní polovinu). D1 ukazuje Q, D2 ukazuje Q̄. Přidej tlačítko SET z báze Q2 (sloupec 15) na − a tlačítko RESET z báze Q1 (sloupec 7) na −. Pak ukaž, že si pamatuje.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Flip-Flops', 'Klopné obvody'),
    body: t('Every gate so far forgets: take the input away and the output follows. Feed two inverters into each other and the circuit remembers what you last told it. That is the first bit of memory.', 'Každé dosavadní hradlo zapomíná: vezmi vstup pryč a výstup ho následuje. Zapoj dva invertory do sebe a obvod si pamatuje, co jsi mu řekl naposled. To je první bit paměti.'),
    tools: [t('A prebuilt latch: two NPN transistors in a ring', 'Předpřipravená západka: dva tranzistory NPN v kruhu'), t('Push buttons for SET and RESET', 'Tlačítka pro SET a RESET')],
    knowledge: [t('Two stable states', 'Dva stabilní stavy'), t('SET and RESET', 'SET a RESET'), t('Volatile memory', 'Nestálá paměť')],
  },
  success: t('Pressed once, remembered until told otherwise. This is an SR latch, the simplest flip-flop: the cell behind processor caches and registers.', 'Jednou stisknuto, zapamatováno, dokud neřekneš jinak. Tohle je SR západka, nejjednodušší klopný obvod: buňka, na které stojí cache a registry procesorů.'),
  battery: BATTERY,
  initial: FF_PARTS,
  toolbox: [{ kind: 'button' }],
  goals: [
    { id: 'set', label: t('Press SET: D1 (Q) lights, D2 goes dark', 'Stiskni SET: D1 (Q) se rozsvítí, D2 zhasne'), latch: true, met: (ctx) => anyButtonHeld(ctx) && ffSet(ctx) },
    { id: 'keep', label: t('Let go: D1 stays lit', 'Pusť: D1 svítí dál'), latch: true, met: (ctx) => was(ctx, 'set') && !anyButtonHeld(ctx) && ffSet(ctx) },
    { id: 'reset', label: t('Press RESET: D2 (Q̄) lights, D1 goes dark', 'Stiskni RESET: D2 (Q̄) se rozsvítí, D1 zhasne'), latch: true, met: (ctx) => was(ctx, 'keep') && anyButtonHeld(ctx) && ffReset(ctx) },
    { id: 'keep2', label: t('Let go: D2 stays lit', 'Pusť: D2 svítí dál'), latch: true, met: (ctx) => was(ctx, 'reset') && !anyButtonHeld(ctx) && ffReset(ctx) },
    noBurnt,
  ],
  knowledge: [LATCH_CARD, SR_CARD, SRAM_CARD],
  hint(ctx) {
    const h = troubleHint(ctx);
    if (h) return h;
    const buttons = ctx.circuit.parts.filter((p) => p.kind === 'button');
    if (lit(ctx, 'd1') && lit(ctx, 'd2'))
      return { level: 'info', text: t('Both LEDs half on: the ring is balanced on a knife’s edge and has not decided yet (a real one would tip at random). Press SET or RESET to make up its mind.', 'Obě LED svítí napůl: kruh balancuje na ostří nože a ještě se nerozhodl (skutečný by se náhodně překlopil). Stiskni SET nebo RESET, ať se rozhodne.') };
    if (buttons.length < 2) return { level: 'info', text: `${buttons.length ? t('Now the second button', 'Teď druhé tlačítko') : t('Add two buttons', 'Přidej dvě tlačítka')}${t(': SET from column 15 (Q2’s base) to −, RESET from column 7 (Q1’s base) to −. A button’s other leg needs a wire to the − rail.', ': SET ze sloupce 15 (báze Q2) na −, RESET ze sloupce 7 (báze Q1) na −. Druhá nožička tlačítka potřebuje drát na lištu −.')}` };
    if (!was(ctx, 'set')) return { level: 'info', text: ffSet(ctx) && !anyButtonHeld(ctx) ? t('Q is already 1 (D1 lit). Press RESET first and let go, then SET to see it switch.', 'Q už je 1 (D1 svítí). Nejdřív stiskni a pusť RESET, pak SET, ať vidíš, jak se překlopí.') : t('Press SET (the button on Q2’s base): Q2 loses its base current, so Q1 turns on and D1 lights.', 'Stiskni SET (tlačítko na bázi Q2): Q2 přijde o proud báze, takže Q1 sepne a D1 se rozsvítí.') };
    if (!was(ctx, 'keep')) return { level: anyButtonHeld(ctx) ? 'good' : 'info', text: anyButtonHeld(ctx) ? t('D1 is on. Now let go.', 'D1 svítí. Teď pusť.') : t('Hold SET until D1 lights, then let go.', 'Drž SET, dokud se D1 nerozsvítí, pak pusť.') };
    if (!was(ctx, 'reset')) return { level: 'good', text: t('Let go, and D1 stays on: the ring remembers. Now press RESET (the button on Q1’s base).', 'Puštěno, a D1 svítí dál: kruh si pamatuje. Teď stiskni RESET (tlačítko na bázi Q1).') };
    if (!was(ctx, 'keep2')) return { level: 'good', text: t('Flipped: D2 is on. Let go, and see it stay.', 'Překlopeno: D2 svítí. Pusť a uvidíš, že zůstane.') };
    return { level: 'good', text: t('It remembers both ways: one bit of memory.', 'Pamatuje si oba stavy: jeden bit paměti.') };
  },
};

export const FF_ALARM: ChallengeDef = {
  id: 'ff-alarm',
  title: t('Burglar alarm', 'Poplašné zařízení'),
  brief: t('Build your own latch from scratch as an alarm: a DOOR button trips it, and the ALARM LED stays on after the door closes, until someone presses RESET. Show it quiet, tripped, still on after the door closed, and quiet again after RESET.', 'Postav si vlastní západku od nuly jako alarm: tlačítko DVEŘE ho spustí a LED ALARM svítí i po zavření dveří, dokud někdo nestiskne RESET. Ukaž klid, spuštění, svícení i po zavření dveří a znovu klid po RESETu.'),
  success: t('The door was open for an instant, the alarm remembers it for good. A latch catches a moment: alarms, “key was pressed” flags, error lights that wait to be acknowledged.', 'Dveře byly otevřené jen na okamžik, alarm si to pamatuje napořád. Západka zachytí okamžik: alarmy, příznaky „klávesa byla stisknuta“, chybová světla, která čekají na potvrzení.'),
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    {
      id: 'quiet',
      label: t('Quiet: nothing pressed, the alarm LED dark', 'Klid: nic nestisknuto, LED alarmu nesvítí'),
      latch: true,
      met: (ctx) => transistors(ctx.circuit).length >= 2 && ctx.circuit.parts.filter((p) => p.kind === 'button').length >= 2 && leds(ctx.circuit).length > 0 && !anyButtonHeld(ctx) && !ledLit(ctx),
    },
    { id: 'trip', label: t('Press DOOR: the alarm lights', 'Stiskni DVEŘE: alarm se rozsvítí'), latch: true, met: (ctx) => was(ctx, 'quiet') && anyButtonHeld(ctx) && ledLit(ctx) },
    { id: 'stays', label: t('Let go: it stays on', 'Pusť: svítí dál'), latch: true, met: (ctx) => was(ctx, 'trip') && !anyButtonHeld(ctx) && ledLit(ctx) },
    { id: 'rearm', label: t('Press RESET and let go: quiet again', 'Stiskni a pusť RESET: zase klid'), latch: true, met: (ctx) => was(ctx, 'stays') && !anyButtonHeld(ctx) && !ledLit(ctx) },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('One LED is enough', 'Stačí jedna LED'),
      wiki: 'Flip-flop_(electronics)#Set-reset_latches',
      html: t('<p>The latch needs a load on both collectors, but only one needs to be an LED: the other can be a plain 1 kΩ. Put the ALARM LED (with 470 Ω) on the transistor that turns <b>on</b> when the door is pressed.</p><p>DOOR pulls the <b>other</b> transistor’s base to −; RESET pulls the ALARM transistor’s base to −.</p>', '<p>Západka potřebuje zátěž na obou kolektorech, ale LED stačí jen na jednom: druhou zátěží může být obyčejný 1 kΩ. Dej LED ALARM (s 470 Ω) na tranzistor, který po stisku DVEŘÍ <b>sepne</b>.</p><p>DVEŘE stahují na − bázi <b>druhého</b> tranzistoru; RESET stahuje na − bázi tranzistoru s ALARMEM.</p>'),
    },
    LATCH_CARD,
    SR_CARD,
  ],
  hint(ctx) {
    const h = troubleHint(ctx);
    if (h) return h;
    const nq = transistors(ctx.circuit).length;
    const nb = ctx.circuit.parts.filter((p) => p.kind === 'button').length;
    if (nq < 2) return { level: 'info', text: t('A latch is two transistors in a ring: each collector feeds the other’s base through 10 kΩ, each collector has its load from +, both emitters to −.', 'Západka jsou dva tranzistory v kruhu: každý kolektor napájí bázi druhého přes 10 kΩ, každý kolektor má svou zátěž z +, oba emitory na −.') };
    if (!leds(ctx.circuit).length) return { level: 'info', text: t('Loads: + → 470 Ω → ALARM LED → collector of Q1; + → 1 kΩ → collector of Q2. Then cross 10 kΩ from each collector to the other base.', 'Zátěže: + → 470 Ω → LED ALARM → kolektor Q1; + → 1 kΩ → kolektor Q2. Pak křížem 10 kΩ z každého kolektoru na druhou bázi.') };
    if (nb < 2) return { level: 'info', text: t('Two buttons: DOOR from Q2’s base to − (Q2 off, so Q1 and the alarm turn on) and RESET from Q1’s base to −.', 'Dvě tlačítka: DVEŘE z báze Q2 na − (Q2 se rozepne, takže sepne Q1 a alarm se rozsvítí) a RESET z báze Q1 na −.') };
    if (!was(ctx, 'quiet')) return { level: 'info', text: ledLit(ctx) ? (anyButtonHeld(ctx) ? t('Let go of the buttons first.', 'Nejdřív pusť tlačítka.') : t('The alarm is on. Press RESET and let go: it should go quiet.', 'Alarm svítí. Stiskni a pusť RESET: měl by se uklidnit.')) : t('Let go of everything: the alarm should be dark.', 'Pusť všechno: alarm má být zhasnutý.') };
    if (!was(ctx, 'trip')) return { level: 'info', text: anyButtonHeld(ctx) ? t('A button is held but the alarm stays dark. DOOR must pull the base of the transistor WITHOUT the LED to −.', 'Tlačítko je stisknuté, ale alarm nesvítí. DVEŘE musí stáhnout na − bázi tranzistoru BEZ LED.') : t('Quiet. Now press DOOR.', 'Klid. Teď stiskni DVEŘE.') };
    if (!was(ctx, 'stays')) return { level: ledLit(ctx) ? 'good' : 'info', text: ledLit(ctx) ? (anyButtonHeld(ctx) ? t('Tripped! Let go of DOOR.', 'Spuštěno! Pusť DVEŘE.') : t('Still on after you let go.', 'Svítí i po puštění.')) : t('It went dark when you let go: there is no memory yet. Is each collector feeding the OTHER base through 10 kΩ?', 'Po puštění zhasl: paměť zatím chybí. Napájí každý kolektor DRUHOU bázi přes 10 kΩ?') };
    if (!was(ctx, 'rearm')) return { level: 'good', text: t('Still on after the door closed. Press RESET and let go.', 'Svítí i po zavření dveří. Stiskni a pusť RESET.') };
    return { level: 'good', text: t('Quiet again, until the next intruder.', 'Zase klid, až do dalšího vetřelce.') };
  },
};

// ---------------------------------------------------------------------- Side hex: 555 Timer

const chips = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'timer');
/** The first 555 that is powered, if any. */
const runningChip = (ctx: GoalCtx): Part | undefined => chips(ctx.circuit).find((p) => !p.burnt && p.timer && p.timer !== 'off');
/** Voltage on a pin of a 555, from its pin 1 (GND). */
function chipPinV(ctx: GoalCtx, p: Part, pin: number): number {
  const pins = timerPins(p.legs);
  if (!pins) return 0;
  const v = (k: number): number => ctx.sim.netVolts.get(ctx.sim.netlist.netOfHole(pins[k - 1])) ?? 0;
  return v(pin) - v(1);
}
/** Whether two pins of a 555 are joined (one net). */
function chipJoined(ctx: GoalCtx, p: Part, a: number, b: number): boolean {
  const pins = timerPins(p.legs);
  return Boolean(pins && ctx.sim.netlist.netOfHole(pins[a - 1]) === ctx.sim.netlist.netOfHole(pins[b - 1]));
}
/** A 555 that has changed its output a few times: high and low both timed. */
const oscillating = (p: Part | undefined): boolean => Boolean(p && (p.flips ?? 0) >= 3 && p.lastHighS !== undefined && p.lastLowS !== undefined);
const periodS = (p: Part): number => (p.lastHighS ?? 0) + (p.lastLowS ?? 0);
const s1 = (x: number): string => `${x.toFixed(x < 10 ? 2 : 1)} s`;

/** What is wrong with the chip's own wiring: power, RESET. Null when it runs. */
function chipTrouble(ctx: GoalCtx): Hint | null {
  const all = chips(ctx.circuit);
  if (!all.length) return { level: 'info', text: t('Drag the 555 from the parts bin: it sits across the middle gap, notch on the left, so pin 1 is bottom left. Press R while dragging to turn it round.', 'Přetáhni 555 ze zásobníku součástek: sedí přes prostřední mezeru, výřezem doleva, takže pin 1 je vlevo dole. Během tažení ho klávesou R otočíš.') };
  const p = all[0];
  if (p.burnt) return { level: 'bad', text: t(`${p.label} is burnt: its output was shorted or its supply reversed. Delete it and place a fresh one.`, `${p.label} je spálený: výstup byl ve zkratu nebo napájení obráceně. Smaž ho a polož nový.`) };
  const vcc = chipPinV(ctx, p, 8);
  if (vcc < -0.5) return { level: 'bad', text: t('The 555 sees its supply the wrong way round: pin 8 (top left) to +, pin 1 (bottom left) to −.', '555 má napájení obráceně: pin 8 (vlevo nahoře) na +, pin 1 (vlevo dole) na −.') };
  if (vcc < 4.5) return { level: 'info', text: t(`The 555 has no power (${vcc.toFixed(1)} V across it). Pin 8 (top left, above pin 1) goes to +, pin 1 (bottom left, next to the notch) to −.`, `555 nemá napájení (je na něm ${vcc.toFixed(1)} V). Pin 8 (vlevo nahoře, nad pinem 1) patří na +, pin 1 (vlevo dole, u výřezu) na −.`) };
  if (chipPinV(ctx, p, 4) < 0.7) return { level: 'warn', text: t('Pin 4 (RESET, bottom right) is low, which holds the output off. Tie it to + with a jumper; it is meant for an emergency stop.', 'Pin 4 (RESET, vpravo dole) je na nízké úrovni, a to drží výstup vypnutý. Připoj ho propojkou na +; slouží pro nouzové zastavení.') };
  return null;
}

const NE555_CARD: KnowledgeCard = {
  title: t('Inside the 555', 'Uvnitř 555'),
  wiki: '555_timer_IC',
  html: t('<p>Three equal resistors split the supply into thirds (that is where the name is said to come from). Two comparators watch two pins:</p><ul><li><b>TRIG</b> (2) below ⅓ of the supply: output <b>high</b>.</li><li><b>THR</b> (6) above ⅔: output <b>low</b>, and <b>DIS</b> (7) shorts to −.</li></ul><p>In between, a flip-flop inside remembers which one happened last, exactly like your latch.</p>', '<p>Tři stejné rezistory dělí napájení na třetiny (odtud prý pochází jméno). Dva komparátory hlídají dva piny:</p><ul><li><b>TRIG</b> (2) pod ⅓ napájení: výstup na <b>vysoké</b> úrovni.</li><li><b>THR</b> (6) nad ⅔: výstup na <b>nízké</b> úrovni a <b>DIS</b> (7) se zkratuje na −.</li></ul><p>Mezi tím si klopný obvod uvnitř pamatuje, co se stalo naposled, přesně jako tvoje západka.</p>'),
};
const DIP_CARD: KnowledgeCard = {
  title: t('Reading a chip’s pins', 'Jak číst piny čipu'),
  wiki: 'Dual_in-line_package',
  html: t('<p>A chip straddles the gap so that each pin gets its own strip. Hold it notch left: <b>pin 1</b> is bottom left (often marked with a dot), and the numbers run <b>anticlockwise</b>: 1–4 along the bottom, 5–8 back along the top. On the 555, pin 8 (VCC) sits right above pin 1 (GND).</p>', '<p>Čip sedí přes mezeru tak, aby měl každý pin vlastní pruh. Drž ho výřezem doleva: <b>pin 1</b> je vlevo dole (často ho značí tečka) a čísla běží <b>proti směru hodinových ručiček</b>: 1–4 podél spodku, 5–8 zpátky podél vršku. U 555 sedí pin 8 (VCC) přímo nad pinem 1 (GND).</p>'),
};
const ASTABLE_CARD: KnowledgeCard = {
  title: t('Astable: it blinks by itself', 'Astabilní: bliká sám'),
  wiki: '555_timer_IC#Astable',
  html: t('<p>Join THR (6) and TRIG (2) on the capacitor. R1 runs from + to DIS (7), R2 from DIS to the capacitor. The capacitor charges through R1 + R2 until ⅔ of the supply, then DIS empties it through R2 alone down to ⅓, and over again.</p><p class="formula">t<sub>high</sub> = 0.693 · (R1 + R2) · C<br>t<sub>low</sub> = 0.693 · R2 · C</p><p>With 1 kΩ, 10 kΩ and 100 µF: about 0.76 s on, 0.69 s off.</p>', '<p>Spoj THR (6) a TRIG (2) na kondenzátoru. R1 vede z + na DIS (7), R2 z DIS na kondenzátor. Kondenzátor se nabíjí přes R1 + R2 až na ⅔ napájení, pak ho DIS vybije přes samotný R2 dolů na ⅓, a pořád dokola.</p><p class="formula">t<sub>high</sub> = 0.693 · (R1 + R2) · C<br>t<sub>low</sub> = 0.693 · R2 · C</p><p>S 1 kΩ, 10 kΩ a 100 µF: asi 0.76 s svítí, 0.69 s nesvítí.</p>'),
};
const MONO_CARD: KnowledgeCard = {
  title: t('Monostable: one pulse', 'Monostabilní: jeden impulz'),
  wiki: '555_timer_IC#Monostable',
  html: t('<p>TRIG (2) is held high by a pull-up (10 kΩ to +); a button pulls it low for a moment. The output goes high and DIS lets go of the capacitor, which charges through R from + until THR (6, joined to DIS 7) reaches ⅔: the output drops and DIS empties the capacitor, ready for the next press.</p><p class="formula">T = 1.1 · R · C</p>', '<p>TRIG (2) drží na vysoké úrovni pull-up (10 kΩ na +); tlačítko ho na okamžik stáhne dolů. Výstup přejde na vysokou úroveň a DIS pustí kondenzátor, který se nabíjí přes R z +, dokud THR (6, spojený s DIS 7) nedosáhne ⅔: výstup spadne a DIS kondenzátor vybije, připravený na další stisk.</p><p class="formula">T = 1.1 · R · C</p>'),
};
const TIMING_CARD: KnowledgeCard = {
  title: t('Why the supply does not matter', 'Proč na napájení nezáleží'),
  wiki: 'RC_time_constant',
  html: t('<p>Both thresholds are fractions of the same supply, and the capacitor charges towards that supply too. Lower the battery and it charges slower, but the finish line moves down with it: the timing depends only on <b>R</b> and <b>C</b>.</p>', '<p>Obě prahové úrovně jsou zlomky téhož napájení a kondenzátor se nabíjí také k němu. Sniž napětí baterie a nabíjí se pomaleji, ale cílová čára se posune dolů s ním: časování závisí jen na <b>R</b> a <b>C</b>.</p>'),
};

export const NT_BLINK: ChallengeDef = {
  id: 'nt-blink',
  title: t('Blinky', 'Blikátko'),
  brief: t('Make an LED blink by itself, about once a second (a whole period of 0.8–2 s), with a 555 in astable mode: THR and TRIG on the capacitor, R1 from + to DIS, R2 from DIS to the capacitor, the LED with its 470 Ω on OUT (pin 3).', 'Rozblikej LED samu od sebe, zhruba jednou za sekundu (celá perioda 0.8–2 s), pomocí 555 v astabilním režimu: THR a TRIG na kondenzátoru, R1 z + na DIS, R2 z DIS na kondenzátor, LED s jejím 470 Ω na OUT (pin 3).'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('The 555 Timer', 'Časovač 555'),
    body: t('Inside this little chip sit two comparators and a flip-flop like the one you just built. Add a resistor and a capacitor and it keeps time: it blinks, beeps, waits. Billions have been made since 1972.', 'V tomhle malém čipu sedí dva komparátory a klopný obvod, jako ten, který jsi právě postavil. Přidej rezistor a kondenzátor a odměřuje čas: bliká, pípá, čeká. Od roku 1972 se jich vyrobily miliardy.'),
    tools: [t('NE555 timer in an 8-pin DIP', 'Časovač NE555 v 8pinovém pouzdře DIP'), t('Resistors and capacitors to set the time', 'Rezistory a kondenzátory na nastavení času')],
    knowledge: [t('Pin 1 next to the notch', 'Pin 1 u výřezu'), t('Charge to ⅔, empty to ⅓', 'Nabít na ⅔, vybít na ⅓'), 't = 0.693 · R · C'],
  },
  success: t('A clock from three parts. The same circuit, a thousand times faster, beeps a buzzer or drives a stepper; the time only depends on R and C.', 'Hodiny ze tří součástek. Tentýž obvod, tisíckrát rychlejší, pípá bzučákem nebo řídí krokový motor; čas závisí jen na R a C.'),
  battery: BATTERY,
  toolbox: [{ kind: 'timer' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 47000 }, { kind: 'capacitor', uf: 10 }, { kind: 'capacitor', uf: 100 }],
  goals: [
    { id: 'power', label: t('The 555 is powered: pin 8 to +, pin 1 to −, RESET (4) high', '555 má napájení: pin 8 na +, pin 1 na −, RESET (4) na vysoké úrovni'), latch: true, met: (ctx) => Boolean(runningChip(ctx)) && chipTrouble(ctx) === null },
    { id: 'osc', label: t('Its output flips by itself', 'Jeho výstup se sám překlápí'), latch: true, met: (ctx) => oscillating(runningChip(ctx)) },
    { id: 'on', label: t('An LED lights…', 'LED se rozsvítí…'), latch: true, met: (ctx) => oscillating(runningChip(ctx)) && ledLit(ctx) },
    { id: 'off', label: t('…and goes dark again, by itself', '…a zase sama zhasne'), latch: true, met: (ctx) => was(ctx, 'on') && oscillating(runningChip(ctx)) && !ledLit(ctx) && !anyButtonHeld(ctx) },
    {
      id: 'rate',
      label: t('About once a second: a period of 0.8–2 s', 'Zhruba jednou za sekundu: perioda 0.8–2 s'),
      met: (ctx) => {
        const p = runningChip(ctx);
        return Boolean(p && oscillating(p) && periodS(p) >= 0.8 && periodS(p) <= 2);
      },
    },
    noBurnt,
  ],
  knowledge: [ASTABLE_CARD, NE555_CARD, DIP_CARD, TIMING_CARD],
  hint(ctx) {
    const h = troubleHint(ctx) ?? chipTrouble(ctx);
    if (h) return h;
    const p = runningChip(ctx) ?? chips(ctx.circuit)[0];
    if (!oscillating(p)) {
      if (!chipJoined(ctx, p, 2, 6)) return { level: 'info', text: t('Join THR (6, top, third from the left) and TRIG (2, bottom, second from the left) with a jumper, and put the capacitor from them to −.', 'Spoj propojkou THR (6, nahoře, třetí zleva) a TRIG (2, dole, druhý zleva) a z nich dej kondenzátor na −.') };
      if (p.timer === 'high') return { level: 'info', text: t(`The output is high and the capacitor is charging (THR at ${chipPinV(ctx, p, 6).toFixed(1)} V, it flips at ${(chipPinV(ctx, p, 5)).toFixed(1)} V). Nothing reaches it? R1 from + to DIS (7), R2 from DIS to pins 2 and 6.`, `Výstup je na vysoké úrovni a kondenzátor se nabíjí (THR má ${chipPinV(ctx, p, 6).toFixed(1)} V, překlopí se při ${(chipPinV(ctx, p, 5)).toFixed(1)} V). Nic do něj neteče? R1 z + na DIS (7), R2 z DIS na piny 2 a 6.`) };
      return { level: 'info', text: t('The output stays low: DIS (7) holds the capacitor empty, so it never charges. R1 goes from + to DIS, R2 from DIS to the capacitor; DIS itself must not touch the capacitor directly.', 'Výstup zůstává na nízké úrovni: DIS (7) drží kondenzátor vybitý, takže se nikdy nenabije. R1 patří z + na DIS, R2 z DIS na kondenzátor; samotný DIS se kondenzátoru přímo dotýkat nesmí.') };
    }
    const period = periodS(p);
    const timing = t(`High ${s1(p.lastHighS!)}, low ${s1(p.lastLowS!)}: one blink every ${s1(period)}.`, `Vysoká úroveň ${s1(p.lastHighS!)}, nízká ${s1(p.lastLowS!)}: jedno bliknutí každých ${s1(period)}.`);
    if (!was(ctx, 'on')) return { level: 'info', text: t(`It ticks (${timing}) but no LED lights. Put the LED with 470 Ω from OUT (pin 3, bottom, third from the left) to −.`, `Tiká (${timing}), ale žádná LED nesvítí. Dej LED s 470 Ω z OUT (pin 3, dole, třetí zleva) na −.`) };
    if (period < 0.8) return { level: 'info', text: t(`${timing} Too fast: t = 0.693 · R · C, so a bigger capacitor or resistor slows it down.`, `${timing} Moc rychle: t = 0.693 · R · C, takže větší kondenzátor nebo rezistor ho zpomalí.`) };
    if (period > 2) return { level: 'info', text: t(`${timing} Too slow: use a smaller R2 or capacitor.`, `${timing} Moc pomalu: použij menší R2 nebo kondenzátor.`) };
    return { level: 'good', text: t(`${timing} Your own clock.`, `${timing} Tvoje vlastní hodiny.`) };
  },
};

export const NT_ONESHOT: ChallengeDef = {
  id: 'nt-oneshot',
  title: t('Stairwell light', 'Světlo na schodišti'),
  brief: t('A stairwell light: one press, and the LED stays on for about 5 s (4–7 s), then goes off by itself. A 555 in monostable mode: a 10 kΩ pull-up and the button on TRIG (2), THR (6) and DIS (7) joined on the capacitor, R from + to them. T = 1.1 · R · C.', 'Světlo na schodišti: jeden stisk a LED svítí asi 5 s (4–7 s), pak sama zhasne. 555 v monostabilním režimu: pull-up 10 kΩ a tlačítko na TRIG (2), THR (6) a DIS (7) spojené na kondenzátoru, R z + na ně. T = 1.1 · R · C.'),
  success: t('One press, one measured pulse. Monostables debounce buttons, stretch short blips into visible flashes, and time out stairwell lights to this day.', 'Jeden stisk, jeden odměřený impulz. Monostabilní obvody ošetřují zákmity tlačítek, natahují krátké špičky na viditelné záblesky a dodnes zhasínají světla na schodištích.'),
  battery: BATTERY,
  toolbox: [{ kind: 'timer' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 47000 }, { kind: 'resistor', ohms: 100000 }, { kind: 'capacitor', uf: 10 }, { kind: 'capacitor', uf: 100 }],
  goals: [
    {
      id: 'idle',
      label: t('Waiting: the 555 powered, the LED dark, nothing pressed', 'Čeká se: 555 napájený, LED nesvítí, nic nestisknuto'),
      latch: true,
      met: (ctx) => Boolean(runningChip(ctx)) && chipTrouble(ctx) === null && leds(ctx.circuit).length > 0 && !anyButtonHeld(ctx) && !ledLit(ctx),
    },
    { id: 'press', label: t('Press the button: the LED lights', 'Stiskni tlačítko: LED se rozsvítí'), latch: true, met: (ctx) => was(ctx, 'idle') && anyButtonHeld(ctx) && ledLit(ctx) },
    {
      id: 'time',
      label: t('It goes off by itself after 4–7 s', 'Po 4–7 s sama zhasne'),
      latch: true,
      met: (ctx) => {
        const p = runningChip(ctx);
        const t = p?.lastHighS ?? 0;
        return was(ctx, 'press') && p?.timer === 'low' && t >= 4 && t <= 7 && !anyButtonHeld(ctx) && !ledLit(ctx);
      },
    },
    noBurnt,
  ],
  knowledge: [MONO_CARD, NE555_CARD, DIP_CARD, TIMING_CARD],
  hint(ctx) {
    const h = troubleHint(ctx) ?? chipTrouble(ctx);
    if (h) return h;
    const p = runningChip(ctx) ?? chips(ctx.circuit)[0];
    const pulse = p.lastHighS;
    const lastPulse = pulse !== undefined ? t(` The last pulse lasted ${s1(pulse)}.`, ` Poslední impulz trval ${s1(pulse)}.`) : '';
    if (!leds(ctx.circuit).length) return { level: 'info', text: t('Put the LED with 470 Ω from OUT (pin 3, bottom, third from the left) to −.', 'Dej LED s 470 Ω z OUT (pin 3, dole, třetí zleva) na −.') };
    if (!ctx.circuit.parts.some((x) => x.kind === 'button')) return { level: 'info', text: t('TRIG (2) needs a 10 kΩ pull-up to +, and a button from TRIG to −: a press pulls it low and starts the pulse.', 'TRIG (2) potřebuje pull-up 10 kΩ na + a tlačítko z TRIG na −: stisk ho stáhne dolů a spustí impulz.') };
    if (p.timer === 'high' && !anyButtonHeld(ctx)) {
      if (!chipJoined(ctx, p, 6, 7)) return { level: 'info', text: t('Lit and not stopping? Join THR (6) and DIS (7) on the capacitor, with R from + to them, so the capacitor charges and ends the pulse.', 'Svítí a nepřestává? Spoj THR (6) a DIS (7) na kondenzátoru a R z + na ně, aby se kondenzátor nabil a ukončil impulz.') };
      if (chipPinV(ctx, p, 2) < chipPinV(ctx, p, 5) / 2) return { level: 'info', text: t('TRIG (2) sits low even without a press, so it keeps restarting. Give it a 10 kΩ pull-up to +.', 'TRIG (2) je dole i bez stisku, takže se pořád znovu spouští. Dej mu pull-up 10 kΩ na +.') };
      return { level: 'info', text: t(`On, timing: the capacitor is at ${chipPinV(ctx, p, 6).toFixed(1)} V and the pulse ends at ${chipPinV(ctx, p, 5).toFixed(1)} V.${lastPulse}`, `Svítí, odměřuje: kondenzátor má ${chipPinV(ctx, p, 6).toFixed(1)} V a impulz skončí při ${chipPinV(ctx, p, 5).toFixed(1)} V.${lastPulse}`) };
    }
    if (!was(ctx, 'press')) return { level: 'info', text: anyButtonHeld(ctx) ? t('Pressed, but the LED stays dark. The button must pull TRIG (2) to −, and the LED hang on OUT (3).', 'Stisknuto, ale LED nesvítí. Tlačítko musí stahovat TRIG (2) na − a LED musí viset na OUT (3).') : t(`Ready. Press the button.${lastPulse}`, `Připraveno. Stiskni tlačítko.${lastPulse}`) };
    if (pulse !== undefined && (pulse < 4 || pulse > 7)) return { level: 'info', text: t(`${lastPulse.trim()} T = 1.1 · R · C: ${pulse < 4 ? 'make R or C bigger' : 'make R or C smaller'}, and press again.`, `${lastPulse.trim()} T = 1.1 · R · C: ${pulse < 4 ? 'zvětši R nebo C' : 'zmenši R nebo C'} a stiskni znovu.`) };
    if (was(ctx, 'time')) return { level: 'good', text: t(`${lastPulse.trim()} Time enough to climb the stairs.`, `${lastPulse.trim()} Dost času na to vyjít schody.`) };
    return { level: 'info', text: t(`Let go and wait for it to go off.${lastPulse}`, `Pusť a počkej, až zhasne.${lastPulse}`) };
  },
};

// ====================================================================== Side hex: Power

const POWER_CARD: KnowledgeCard = {
  title: t('Power: volts times amps', 'Výkon: volty krát ampéry'),
  wiki: 'Electric_power',
  html: t('<p>A part with a voltage across it and a current through it turns energy into heat (or light) at a rate of</p><p class="formula">P = V · I</p><p>For a resistor, with Ohm’s law, also <b>P = I² · R = V² / R</b>. Measured in <b>watts</b>: 1 W = 1000 mW.</p>', '<p>Součástka, na které je napětí a kterou teče proud, mění energii na teplo (nebo světlo) rychlostí</p><p class="formula">P = V · I</p><p>Pro rezistor podle Ohmova zákona také <b>P = I² · R = V² / R</b>. Měří se ve <b>wattech</b>: 1 W = 1000 mW.</p>'),
};
const RATING_CARD: KnowledgeCard = {
  title: t('Power rating', 'Jmenovitý výkon'),
  wiki: 'Resistor#Power_dissipation',
  html: t('<p>A small through-hole resistor is rated <b>¼ W</b>. Above that it gets hot; far above, it chars and fails open.</p><p>Resistors for more power (½ W, 1 W, 5 W) are physically bigger, so they can get rid of the heat.</p>', '<p>Malý vývodový rezistor snese <b>¼ W</b>. Nad tím se zahřívá; hodně nad tím zuhelnatí a přeruší se.</p><p>Rezistory na větší výkon (½ W, 1 W, 5 W) jsou fyzicky větší, aby se tepla dokázaly zbavit.</p>'),
};
const SHARE_CARD: KnowledgeCard = {
  title: t('Sharing the heat', 'Dělba tepla'),
  wiki: 'Series_and_parallel_circuits',
  html: t('<p>Equal resistors in <b>series</b> share the voltage; in <b>parallel</b> they share the current. Either way, each one turns only part of the total power into heat.</p><p>Series doubles the resistance, parallel halves it.</p>', '<p>Stejné rezistory v <b>sérii</b> si dělí napětí; <b>paralelně</b> si dělí proud. Tak či tak každý mění na teplo jen část celkového výkonu.</p><p>Sériově se odpor zdvojnásobí, paralelně se zpoloviční.</p>'),
};

const hottest = (ctx: GoalCtx): { part: Part; w: number } | null =>
  resistors(ctx.circuit)
    .filter((p) => !p.burnt)
    .map((part) => ({ part, w: ctx.sim.resistorPower.get(part.id) ?? 0 }))
    .sort((a, b) => b.w - a.w)[0] ?? null;
const noneHot = (ctx: GoalCtx): boolean => resistors(ctx.circuit).length > 0 && !resistors(ctx.circuit).some((p) => ctx.sim.hotResistors.has(p.id));
const healthy = (ctx: GoalCtx): boolean => !ctx.sim.short && !ctx.circuit.parts.some((p) => p.burnt);

const PW_HEAT_WIRES = { feed: ['bp8', 'j8'] as const, ret: ['j12', 'bn12'] as const };
/**
 * "R1" is whichever 100 Ω resistor is on the board, not only the original part: one taken out
 * and replaced by a fresh 100 Ω from the bin is still the resistor to measure. With several,
 * the one carrying the most current.
 */
const heatR1s = (ctx: GoalCtx): Part[] =>
  resistors(ctx.circuit)
    .filter((p) => p.ohms === 100 && !p.burnt)
    .sort((a, b) => Math.abs(ctx.sim.current.get(b.id) ?? 0) - Math.abs(ctx.sim.current.get(a.id) ?? 0));
const heatR1 = (ctx: GoalCtx): Part | undefined => heatR1s(ctx)[0];
/** The resistor the probes are across (V), or that the meter is in series with (mA, at least 10 mA). */
const measuredAcross = (ctx: GoalCtx): Part | undefined => resistors(ctx.circuit).find((r) => !r.burnt && probesAcross(ctx, r));
const measuredInSeries = (ctx: GoalCtx): Part | undefined => resistors(ctx.circuit).find((r) => !r.burnt && meterInSeriesWith(ctx, r, 0.01));

/**
 * Whether the meter, on mA, carries the same current as the part: it sits in series with it,
 * wherever in the loop (before or after it, either jumper's gap).
 */
function meterInSeriesWith(ctx: GoalCtx, part: Part | undefined, minA = 0.001): boolean {
  const r = ctx.reading;
  if (!part || !r || ctx.meter?.mode !== 'mA' || r.status !== 'ok' || !r.redNet || r.redNet === r.blackNet) return false;
  const i = Math.abs(ctx.sim.current.get(part.id) ?? 0);
  const m = Math.abs(r.value ?? 0);
  return i >= minA && Math.abs(m - i) / i < 0.02;
}

export const PW_HEAT: ChallengeDef = {
  id: 'pw-heat',
  title: t('Too hot to touch', 'Pálí na dotek'),
  brief:
    t('R1 (100 Ω) sits straight across the 9 V battery, and it is getting hot. Measure the voltage across it and the current through it (meter in series: in place of W1 or W2), and work out its power: P = V × I. Then replace it with resistors that stay under ¼ W but still let at least 25 mA through.', 'R1 (100 Ω) je přímo na baterii 9 V a hřeje se. Změř napětí na něm a proud, který jím teče (multimetr v sérii: místo W1 nebo W2), a spočítej jeho výkon: P = V × I. Pak ho nahraď rezistory, které zůstanou pod ¼ W, ale pořád pustí aspoň 25 mA.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Power', 'Výkon'),
    body: t('Every part that carries a current with a voltage across it turns energy into heat. How much? Volts times amps. Each resistor can shed only so much heat before it cooks.', 'Každá součástka, kterou teče proud a je na ní napětí, mění energii na teplo. Kolik? Volty krát ampéry. Každý rezistor dokáže odvést jen omezené množství tepla, než se upeče.'),
    tools: [t('Pocket multimeter', 'Kapesní multimetr'), t('Resistors: 100 Ω to 470 Ω', 'Rezistory: 100 Ω až 470 Ω')],
    knowledge: ['P = V × I', t('Power rating: ¼ W', 'Jmenovitý výkon: ¼ W')],
  },
  success: t('9 V × 90 mA ≈ 0.8 W: three times what R1 can take. 330 Ω gives 27 mA and 0.245 W, just under the limit; two 150 Ω in series split the heat too.', '9 V × 90 mA ≈ 0.8 W: třikrát víc, než R1 snese. 330 Ω dá 27 mA a 0.245 W, těsně pod limitem; teplo si rozdělí i dva 150 Ω v sérii.'),
  battery: BATTERY,
  meter: true,
  initial: [
    { id: 'w1', kind: 'wire', label: 'W1', legs: [...PW_HEAT_WIRES.feed], color: '#C9281C' },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h8', 'h12'], ohms: 100 },
    { id: 'w2', kind: 'wire', label: 'W2', legs: [...PW_HEAT_WIRES.ret], color: '#1F1F1F' },
  ],
  toolbox: [100, 150, 220, 330, 470].map((ohms) => ({ kind: 'resistor', ohms })),
  goals: [
    {
      id: 'v',
      label: t('Voltage across the resistor (about 9 V)', 'Napětí na rezistoru (asi 9 V)'),
      latch: true,
      // Any resistor will do, in any order: across the battery it reads about 9 V whatever its value.
      met: (ctx) => ctx.meter?.mode === 'V' && measuredAcross(ctx) !== undefined && Math.abs(ctx.reading?.value ?? 0) >= 8.5,
    },
    { id: 'i', label: t('Current through the resistor (meter in series)', 'Proud rezistorem (multimetr v sérii)'), latch: true, met: (ctx) => measuredInSeries(ctx) !== undefined },
    {
      id: 'cool',
      label: t('No resistor over ¼ W, at least 25 mA flowing', 'Žádný rezistor nad ¼ W, teče aspoň 25 mA'),
      met: (ctx) => healthy(ctx) && noneHot(ctx) && ctx.sim.batteryCurrent >= 0.025,
    },
  ],
  knowledge: [POWER_CARD, RATING_CARD, MULTIMETER_CARD, JUMPER_METER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    if (ctx.sim.short || ctx.sim.newlyBurnt.length || ctx.circuit.parts.some((p) => p.burnt)) return circuitHint(ctx);
    const l = ctx.latched ?? new Set<string>();
    const r1 = heatR1(ctx);
    const reading = ctx.reading ? `${ctx.reading.text} ${ctx.reading.unit}` : '';
    // Measurements first, in whichever order the player makes them.
    const across = ctx.meter?.mode === 'V' ? measuredAcross(ctx) : undefined;
    if (across) {
      if (Math.abs(ctx.reading?.value ?? 0) < 8.5) return { level: 'info', text: t(`${reading} across ${across.label}: not the full battery voltage. Measure a resistor that sits straight across the battery, from + to −.`, `${reading} na ${across.label}: to není plné napětí baterie. Změř rezistor, který je přímo na baterii, z + na −.`) };
      return { level: 'good', text: `${t(`${reading} across ${across.label}.`, `${reading} na ${across.label}.`)}${l.has('i') ? '' : t(' Now the current: take W1 or W2 out and let the meter, on mA, close the gap.', ' Teď proud: vyndej W1 nebo W2 a nech mezeru uzavřít multimetr na rozsahu mA.')}` };
    }
    const inSeries = measuredInSeries(ctx);
    if (inSeries) {
      const sign = (ctx.reading?.value ?? 0) < 0 ? t(' (the minus sign: current enters at black; swap the probes for a positive reading)', ' (znaménko minus: proud vstupuje černým hrotem; pro kladný údaj hroty prohoď)') : '';
      return { level: 'good', text: `${t(`${reading} through ${inSeries.label}`, `${reading} přes ${inSeries.label}`)}${sign}.${l.has('v') ? '' : t(' Now the voltage: dial to V, probes on both ends of the resistor.', ' Teď napětí: přepínač na V, hroty na oba konce rezistoru.')}` };
    }
    if (resistors(ctx.circuit).length > 0 && !(l.has('v') && l.has('i'))) {
      const gap = [PW_HEAT_WIRES.feed, PW_HEAT_WIRES.ret].some((w) => !ctx.circuit.parts.some((p) => p.kind === 'wire' && p.legs[0] === w[0] && p.legs[1] === w[1]));
      if (gap && ctx.meter?.mode !== 'mA') return { level: 'info', text: t('A jumper is out: set the dial to mA and close its gap with the probes, so the resistor’s current flows through the meter.', 'Jedna propojka chybí: přepni na mA a uzavři její mezeru hroty, aby proud rezistoru tekl multimetrem.') };
      if (gap) return { level: 'info', text: t('Put the probes in the two strips the missing jumper joined, so the resistor’s current flows through the meter.', 'Dej hroty do dvou pruhů, které spojovala chybějící propojka, aby proud rezistoru tekl multimetrem.') };
      if (!l.has('v')) return { level: 'info', text: t('Measure the voltage across the resistor (dial to V, probes on both of its ends) and the current through it (take W1 or W2 out, meter on mA in the gap).', 'Změř napětí na rezistoru (přepínač na V, hroty na oba jeho konce) a proud, který jím teče (vyndej W1 nebo W2, multimetr na mA do mezery).') };
      return { level: 'info', text: t('Now the current: take W1 or W2 out (select it, then Delete) and let the meter, on mA, close the gap.', 'Teď proud: vyndej W1 nebo W2 (vyber ho a stiskni Delete) a nech mezeru uzavřít multimetr na mA.') };
    }
    const top = hottest(ctx);
    const amps = ctx.sim.batteryCurrent;
    if (r1 && (ctx.sim.resistorPower.get(r1.id) ?? 0) > 0.6) {
      const d = designed(PW_HEAT);
      const p = d.resistorPower.get('r1') ?? 0;
      const i = d.current.get('r1') ?? 0;
      return {
        level: 'warn',
        text: t(`P = ${(p / i).toFixed(2)} V × ${formatAmps(i)} ≈ ${formatWatts(p)}: over three times R1’s ¼ W. Take R1 out and find a cooler way to pass at least 25 mA.`, `P = ${(p / i).toFixed(2)} V × ${formatAmps(i)} ≈ ${formatWatts(p)}: přes trojnásobek ¼ W, které R1 snese. Vyndej R1 a najdi chladnější způsob, jak pustit aspoň 25 mA.`),
      };
    }
    if (!top) return { level: 'info', text: t('R1 is out. Put a resistor (or a few) between column 8 and column 12, where R1 was.', 'R1 je venku. Dej rezistor (nebo několik) mezi sloupec 8 a sloupec 12, kde byl R1.') };
    if (amps < 0.025) return { level: 'info', text: t(`Only ${formatAmps(amps)} flows: cool, but under 25 mA. Less resistance.`, `Teče jen ${formatAmps(amps)}: chladné, ale pod 25 mA. Menší odpor.`) };
    if (ctx.sim.hotResistors.has(top.part.id)) return { level: 'warn', text: t(`${formatAmps(amps)}, but ${top.part.label} takes ${formatWatts(top.w)}: over ¼ W. Check with P = V² / R before you place it.`, `${formatAmps(amps)}, ale ${top.part.label} bere ${formatWatts(top.w)}: přes ¼ W. Než ho položíš, ověř si to přes P = V² / R.`) };
    return { level: 'good', text: t(`${formatAmps(amps)}, and the hottest resistor, ${top.part.label}, takes ${formatWatts(top.w)}: under ¼ W.`, `${formatAmps(amps)} a nejteplejší rezistor, ${top.part.label}, bere ${formatWatts(top.w)}: pod ¼ W.`) };
  },
};

export const PW_SHARE: ChallengeDef = {
  id: 'pw-share',
  title: t('Share the heat', 'Rozděl teplo'),
  brief:
    t('A little heater should draw 85–95 mA from the 9 V battery: what 100 Ω does, turning 0.8 W into heat. The drawer has only ¼ W, 100 Ω resistors. Build it so that none of them gets hot.', 'Malé topení má brát z baterie 9 V 85–95 mA: tolik co 100 Ω, a měnit tak 0.8 W na teplo. V šuplíku jsou jen rezistory 100 Ω na ¼ W. Postav ho tak, aby se žádný z nich nepřehřál.'),
  success: t('Two pairs of 100 Ω in series, side by side: the square is 100 Ω again, but each resistor carries half the current at half the voltage, a quarter of the power: 0.2 W each.', 'Dvě dvojice 100 Ω v sérii, vedle sebe: čtverec má zase 100 Ω, ale každým rezistorem teče poloviční proud při polovičním napětí, čtvrtinový výkon: 0.2 W na každý.'),
  battery: BATTERY,
  toolbox: [{ kind: 'resistor', ohms: 100 }],
  goals: [
    { id: 'draw', label: t('Battery current 85–95 mA', 'Proud z baterie 85–95 mA'), met: (ctx) => healthy(ctx) && ctx.sim.batteryCurrent >= 0.085 && ctx.sim.batteryCurrent <= 0.095 },
    { id: 'cool', label: t('Every resistor under ¼ W', 'Každý rezistor pod ¼ W'), met: (ctx) => noneHot(ctx) && ctx.sim.batteryCurrent > 0.001 },
    noBurnt,
  ],
  knowledge: [SHARE_CARD, POWER_CARD, RATING_CARD],
  hint(ctx) {
    if (ctx.sim.short || ctx.sim.newlyBurnt.length || ctx.circuit.parts.some((p) => p.burnt)) return circuitHint(ctx);
    const top = hottest(ctx);
    const amps = ctx.sim.batteryCurrent;
    if (!top) return { level: 'info', text: t('Start with one 100 Ω from + to −: right current, but watch how hot it gets.', 'Začni jedním 100 Ω z + na −: správný proud, ale sleduj, jak se zahřeje.') };
    if (amps < 0.001) return { level: 'info', text: t('No current flows yet: close the loop from + through your resistors to −.', 'Zatím neteče žádný proud: uzavři smyčku z + přes své rezistory na −.') };
    const hot = ctx.sim.hotResistors.has(top.part.id);
    const where = amps < 0.085 ? t('too little: less resistance', 'málo: menší odpor') : amps > 0.095 ? t('too much: more resistance', 'moc: větší odpor') : t('just right', 'tak akorát');
    const heat = hot ? t(`but ${top.part.label} takes ${formatWatts(top.w)}, over ¼ W`, `ale ${top.part.label} bere ${formatWatts(top.w)}, přes ¼ W`) : t(`and the hottest takes ${formatWatts(top.w)}`, `a nejteplejší bere ${formatWatts(top.w)}`);
    return { level: !hot && amps >= 0.085 && amps <= 0.095 ? 'good' : hot ? 'warn' : 'info', text: `${formatAmps(amps)} (${where}), ${heat}.` };
  },
};

// ====================================================================== Side hex: E-Series

const E_SERIES_CARD: KnowledgeCard = {
  title: t('E-series', 'Řady E'),
  wiki: 'E_series_of_preferred_numbers',
  html: t('<p>Resistors come in a fixed set of values per decade. <b>E6</b> (±20 %): 10, 15, 22, 33, 47, 68. <b>E12</b> (±10 %) adds 12, 18, 27, 39, 56, 82. <b>E24</b> (±5 %) has 24.</p><p>Each step is about × 1.21 in E12 (the 12th root of 10), so neighbouring values with their tolerance just touch.</p>', '<p>Rezistory se vyrábějí v pevné sadě hodnot na dekádu. <b>E6</b> (±20 %): 10, 15, 22, 33, 47, 68. <b>E12</b> (±10 %) přidává 12, 18, 27, 39, 56, 82. <b>E24</b> (±5 %) jich má 24.</p><p>V E12 je každý krok zhruba × 1.21 (12. odmocnina z 10), takže se sousední hodnoty i se svou tolerancí právě dotýkají.</p>'),
};
const TOLERANCE_CARD: KnowledgeCard = {
  title: t('Close enough', 'Dost blízko'),
  wiki: 'Engineering_tolerance',
  html: t('<p>A 560 Ω ±5 % resistor can be anything from 532 to 588 Ω. Usually the nearest standard value is fine. When it is not, combine two:</p><p class="formula">series: R = R₁ + R₂ &nbsp; parallel: R = R₁·R₂ / (R₁ + R₂)</p>', '<p>Rezistor 560 Ω ±5 % může mít cokoli od 532 do 588 Ω. Obvykle stačí nejbližší normalizovaná hodnota. Když ne, zkombinuj dvě:</p><p class="formula">sériově: R = R₁ + R₂ &nbsp; paralelně: R = R₁·R₂ / (R₁ + R₂)</p>'),
};

const ES_STRIPS = ['a6', 'a16'] as const;
const inRange400 = (ohms: number | null | undefined): boolean => ohms != null && ohms >= 392 && ohms <= 408;

/** The meter on Ω reads 392–408 Ω, wherever its probes are. */
const es400 = (ctx: GoalCtx): boolean => ctx.meter?.mode === 'ohm' && ctx.reading?.status === 'ok' && inRange400(ctx.reading.value);

/** Resistors that make up what the meter measures: taking one away changes the reading. */
function measuredResistors(ctx: GoalCtx): Part[] {
  if (!ctx.meter || ctx.reading?.status !== 'ok') return [];
  const base = ctx.reading.value ?? 0;
  return resistors(ctx.circuit).filter((r) => {
    const m = simulate({ ...ctx.circuit, parts: ctx.circuit.parts.filter((p) => p !== r) }, ctx.meter).meter;
    return m?.status !== 'ok' || Math.abs((m.value ?? 0) - base) > 0.05;
  });
}

export const ES_BUILD: ChallengeDef = {
  id: 'es-build',
  title: t('400 Ω from the drawer', '400 Ω ze šuplíku'),
  brief:
    t('The design calls for 400 Ω, but no series makes that value, and the drawer holds only E6 values. Build 400 Ω ±2 % out of at most three resistors and measure it. The meter starts clipped on strips 6 and 16 of the top half; build there, or move the probes to your network.', 'Návrh chce 400 Ω, ale tuhle hodnotu nemá žádná řada a v šuplíku jsou jen hodnoty E6. Postav 400 Ω ±2 % nejvýš ze tří rezistorů a změř to. Multimetr je na začátku připnutý na pruhy 6 a 16 horní poloviny; stav tam, nebo přesuň hroty ke svému zapojení.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('E-Series', 'Řady E'),
    body: t('Why 47 Ω and not 50? Resistor values follow a series: each step a fixed ratio bigger than the last. Learn the series, and how to build any value in between.', 'Proč 47 Ω, a ne 50? Hodnoty rezistorů tvoří řadu: každý krok je o pevný poměr větší než předchozí. Nauč se řady a jak postavit libovolnou hodnotu mezi nimi.'),
    tools: [t('Resistors: the E6 series, 100 Ω to 1 kΩ', 'Rezistory: řada E6, 100 Ω až 1 kΩ'), t('Pocket multimeter on Ω', 'Kapesní multimetr na Ω')],
    knowledge: ['E6, E12, E24', t('Tolerance', 'Tolerance'), t('Combining resistors', 'Kombinování rezistorů')],
  },
  success: t('100 + 150 + 150 = 400 Ω exactly; 680 Ω ∥ 1 kΩ ≈ 405 Ω; 330 Ω + (100 Ω ∥ 220 Ω) ≈ 399 Ω. Any value is a few standard parts away.', '100 + 150 + 150 = 400 Ω přesně; 680 Ω ∥ 1 kΩ ≈ 405 Ω; 330 Ω + (100 Ω ∥ 220 Ω) ≈ 399 Ω. Každá hodnota je jen pár normalizovaných součástek daleko.'),
  battery: BATTERY,
  meter: true,
  meterStart: { mode: 'ohm', red: { hole: ES_STRIPS[0] }, black: { hole: ES_STRIPS[1] } },
  toolbox: [100, 150, 220, 330, 470, 680, 1000].map((ohms) => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'value', label: t('The meter reads 392–408 Ω', 'Multimetr ukazuje 392–408 Ω'), latch: true, met: es400 },
    { id: 'few', label: t('… measured across at most three resistors', '… naměřeno nejvýš na třech rezistorech'), latch: true, met: (ctx) => es400(ctx) && measuredResistors(ctx).length <= 3 },
  ],
  knowledge: [E_SERIES_CARD, TOLERANCE_CARD, SERIES_CARD, PARALLEL_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble.level === 'bad' ? trouble : { level: 'warn', text: t('Err: there is a voltage between the probes. This job needs no battery: keep your resistors away from the + and − rails.', 'Err: mezi hroty je napětí. Tahle úloha baterii nepotřebuje: drž rezistory dál od lišt + a −.') };
    if (ctx.meter?.mode !== 'ohm') return { level: 'info', text: t('Turn the dial to Ω to measure resistance.', 'Na měření odporu otoč přepínač na Ω.') };
    const r = ctx.reading;
    const n = resistors(ctx.circuit).length;
    if (!r || r.status !== 'ok') {
      if (!r?.redNet || !r?.blackNet) return { level: 'info', text: t('Put both probe tips into holes at the two ends of your network.', 'Zapíchni oba hroty do otvorů na obou koncích svého zapojení.') };
      return { level: 'info', text: n ? t('OL: nothing joins the two probes’ strips yet. One resistor cannot reach from 6 to 16: chain them, or bridge with a wire.', 'OL: pruhy obou hrotů zatím nic nespojuje. Jeden rezistor z 6 na 16 nedosáhne: zřeť je za sebou, nebo přemosti drátem.') : t('Place resistors so that they join strip 6 (red probe) to strip 16 (black probe).', 'Polož rezistory tak, aby spojily pruh 6 (červený hrot) s pruhem 16 (černý hrot).') };
    }
    const ohms = Math.round(r.value ?? 0);
    if (inRange400(r.value)) {
      const used = measuredResistors(ctx).length;
      return used <= 3 ? { level: 'good', text: t(`${ohms} Ω: within 2 % of 400 Ω, with ${used} resistor${used === 1 ? '' : 's'}.`, `${ohms} Ω: do 2 % od 400 Ω, s ${used} ${csPlural(used, 'rezistorem', 'rezistory', 'rezistory')}.`) } : { level: 'info', text: t(`${ohms} Ω, but made of ${used} resistors. Can you do it with three?`, `${ohms} Ω, ale z ${used} rezistorů. Zvládneš to se třemi?`) };
    }
    return { level: 'info', text: t(`${ohms} Ω between the probes: ${ohms < 400 ? 'too little' : 'too much'}. Aim for 392–408 Ω.`, `${ohms} Ω mezi hroty: ${ohms < 400 ? 'málo' : 'moc'}. Miř na 392–408 Ω.`) };
  },
};

export const ES_LED: ChallengeDef = {
  id: 'es-led',
  title: t('Exactly 12 mA', 'Přesně 12 mA'),
  brief:
    t('A panel needs its red LED at 12 mA, ±0.2 mA, from 9 V. Work out the resistor: (9 V − 2 V) / 12 mA ≈ 583 Ω. That is not a standard value. Get within range by combining the E12 values you have.', 'Panel potřebuje svou červenou LED na 12 mA, ±0.2 mA, z 9 V. Spočítej rezistor: (9 V − 2 V) / 12 mA ≈ 583 Ω. To není normalizovaná hodnota. Dostaň se do rozsahu kombinací hodnot E12, které máš.'),
  success: t('560 Ω alone gives 12.5 mA: close, but out. 560 + 22 = 582 Ω lands on 12.0 mA. Precise values cost an extra part; usually the nearest standard one is good enough.', 'Samotný 560 Ω dá 12.5 mA: blízko, ale mimo. 560 + 22 = 582 Ω přistane na 12.0 mA. Přesné hodnoty stojí součástku navíc; obvykle stačí nejbližší normalizovaná.'),
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, ...[22, 47, 100, 470, 560, 680].map((ohms): ToolItem => ({ kind: 'resistor', ohms }))],
  goals: [
    {
      id: 'exact',
      label: t('LED current 11.8–12.2 mA', 'Proud LED 11.8–12.2 mA'),
      met: (ctx) => leds(ctx.circuit).some((p) => { const i = ledCurrent(ctx, p); return i >= 0.0118 && i <= 0.0122; }),
    },
    { id: 'one', label: t('Only one LED on the board', 'Na desce jen jedna LED'), met: (ctx) => leds(ctx.circuit).length === 1 },
    noBurnt,
  ],
  knowledge: [TOLERANCE_CARD, E_SERIES_CARD, SERIES_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const d = leds(ctx.circuit).find((p) => isLit(ctx, p));
    if (!d) return circuitHint(ctx);
    const i = ledCurrent(ctx, d);
    const ma = (i * 1000).toFixed(2);
    if (i > 0.0122) return { level: 'info', text: t(`${d.label}: ${ma} mA, a bit too much. Add a little resistance.`, `${d.label}: ${ma} mA, trochu moc. Přidej trochu odporu.`) };
    if (i < 0.0118) return { level: 'info', text: t(`${d.label}: ${ma} mA, a bit too little. Take some resistance away.`, `${d.label}: ${ma} mA, trochu málo. Uber trochu odporu.`) };
    return { level: 'good', text: t(`${d.label}: ${ma} mA. Spot on.`, `${d.label}: ${ma} mA. Přesně.`) };
  },
};

// ====================================================================== Side hex: Change-over

const SPDT_CARD: KnowledgeCard = {
  title: t('Change-over switch', 'Přepínač'),
  wiki: 'Switch#Contact_terminology',
  html: t('<p>Three pins: the middle one, <b>COM</b>, is joined either to <b>A</b> or to <b>B</b>, never both. Engineers call it <b>SPDT</b>: single pole, double throw.</p><p>Tap it (or select it and press Space) to flip.</p>', '<p>Tři vývody: prostřední, <b>COM</b>, je spojený buď s <b>A</b>, nebo s <b>B</b>, nikdy s oběma. Inženýři mu říkají <b>SPDT</b>: jeden pól, dvě polohy.</p><p>Ťukni na něj (nebo ho vyber a stiskni mezerník) a přepne se.</p>'),
};
const STAIRS_CARD: KnowledgeCard = {
  title: t('Two-way switching', 'Schodišťové zapojení'),
  wiki: 'Multiway_switching',
  html: t('<p>A light on the stairs, a switch at the bottom and one at the top: either flips it. Two wires, the <b>travellers</b>, run between the switches: A to A, B to B.</p><p>Battery + goes into one switch’s COM; the lamp hangs off the other’s.</p>', '<p>Světlo na schodech, vypínač dole a druhý nahoře: kterýkoli ho přepne. Mezi vypínači vedou dva dráty, <b>korespondenční vodiče</b>: A na A, B na B.</p><p>Plus baterie jde do COM jednoho přepínače; žárovka visí na COM druhého.</p>'),
};

const spdts = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'spdt' && !p.burnt);
/** Colours of the LEDs lit safely (and none hot) with the given switches on B. */
function litColoursWith(ctx: GoalCtx, closed: ReadonlySet<string>): { colours: Set<LedColor>; hot: boolean } {
  const parts = ctx.circuit.parts.map((p) => (p.kind === 'spdt' || p.kind === 'switch' || p.kind === 'button' ? { ...p, closed: closed.has(p.id) } : p));
  const sim = simulate({ ...ctx.circuit, parts });
  const lit = leds(ctx.circuit).filter((p) => !sim.newlyBurnt.includes(p.id) && ['lit', 'hot'].includes(sim.led.get(p.id) ?? ''));
  return { colours: new Set(lit.map((p) => p.ledColor ?? 'red')), hot: leds(ctx.circuit).some((p) => sim.led.get(p.id) === 'hot' || sim.newlyBurnt.includes(p.id)) };
}

function redOrGreen(ctx: GoalCtx): boolean {
  const cs = controls(ctx.circuit);
  if (cs.length !== 1 || cs[0].kind !== 'spdt') return false;
  const a = litColoursWith(ctx, new Set());
  const b = litColoursWith(ctx, new Set([cs[0].id]));
  const only = (s: Set<LedColor>, c: LedColor): boolean => s.size === 1 && s.has(c);
  return !a.hot && !b.hot && ((only(a.colours, 'red') && only(b.colours, 'green')) || (only(a.colours, 'green') && only(b.colours, 'red')));
}

/** Whether, on the board as it is now, exactly the LEDs of this colour glow safely. */
function onlyLit(ctx: GoalCtx, colour: LedColor): boolean {
  const lit = leds(ctx.circuit).filter((p) => isLit(ctx, p));
  return lit.length > 0 && !anyHot(ctx) && lit.every((p) => (p.ledColor ?? 'red') === colour);
}

export const CO_CHOOSE: ChallengeDef = {
  id: 'co-choose',
  title: t('Red or green', 'Červená, nebo zelená'),
  brief: t('One change-over switch, two LEDs: in one position only the red LED is lit, in the other only the green one. Never both, never neither.', 'Jeden přepínač, dvě LED: v jedné poloze svítí jen červená LED, ve druhé jen zelená. Nikdy obě, nikdy žádná.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Change-over', 'Přepínač'),
    body: t('A switch with three legs does not just break a circuit: it chooses between two. Railway points for current.', 'Spínač se třemi nožičkami obvod jen nerozpojuje: vybírá mezi dvěma. Výhybka pro proud.'),
    tools: [t('Change-over switch (A, COM, B)', 'Přepínač (A, COM, B)'), t('Red and green LEDs', 'Červené a zelené LED')],
    knowledge: [t('COM, A and B', 'COM, A a B'), t('Choosing between two circuits', 'Volba mezi dvěma obvody'), t('Two-way switching', 'Schodišťové zapojení')],
  },
  success: t('Battery + into COM: A feeds one LED, B the other. Exactly one path is ever closed, so exactly one LED glows.', 'Plus baterie do COM: A napájí jednu LED, B druhou. Vždy je uzavřená právě jedna cesta, takže svítí právě jedna LED.'),
  battery: BATTERY,
  toolbox: [{ kind: 'spdt' }, { kind: 'led' }, { kind: 'led', ledColor: 'green' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'choose', label: t('One position: only red. The other: only green', 'Jedna poloha: jen červená. Druhá: jen zelená'), met: redOrGreen },
    // Latched: the player must really flip the switch and see each LED, not just wire it.
    { id: 'saw-red', label: t('Flip it to light only the red LED', 'Přepni tak, aby svítila jen červená LED'), latch: true, met: (ctx) => redOrGreen(ctx) && onlyLit(ctx, 'red') },
    { id: 'saw-green', label: t('Flip it to light only the green LED', 'Přepni tak, aby svítila jen zelená LED'), latch: true, met: (ctx) => redOrGreen(ctx) && onlyLit(ctx, 'green') },
    noBurnt,
  ],
  knowledge: [SPDT_CARD, SWITCH_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const cs = controls(ctx.circuit);
    const sw = spdts(ctx.circuit)[0];
    if (!sw) return { level: 'info', text: t('Put the change-over switch on the board. Its middle pin is COM; tap the switch to flip whether COM joins A or B.', 'Polož přepínač na desku. Jeho prostřední vývod je COM; ťuknutím přepneš, jestli je COM spojený s A, nebo s B.') };
    if (cs.length > 1) return { level: 'info', text: t('One change-over switch is enough: remove the others.', 'Stačí jeden přepínač: ostatní odstraň.') };
    if (redOrGreen(ctx)) {
      const l = ctx.latched ?? new Set<string>();
      const todo = !l.has('saw-red') ? 'red' : !l.has('saw-green') ? 'green' : null;
      if (todo) return { level: 'good', text: t(`Wired right. Now flip the switch (tap it) until the ${todo} LED glows.`, `Zapojeno správně. Teď přepínej (ťukni na přepínač), dokud nebude svítit ${todo === 'red' ? 'červená' : 'zelená'} LED.`) };
      return { level: 'good', text: t(`COM is on ${sw.closed ? 'B' : 'A'}. Flip it and watch the other LED take over.`, `COM je na ${sw.closed ? 'B' : 'A'}. Přepni a sleduj, jak to převezme druhá LED.`) };
    }
    const a = litColoursWith(ctx, new Set());
    const b = litColoursWith(ctx, new Set([sw.id]));
    if (a.colours.size === 2 || b.colours.size === 2) return { level: 'info', text: t('Both LEDs light in one position: they share a path. Give each LED its own throw: one on A, one on B.', 'V jedné poloze svítí obě LED: sdílejí cestu. Dej každé LED vlastní kontakt: jednu na A, druhou na B.') };
    if (a.colours.size === 0 && b.colours.size === 0) return { level: 'info', text: t('Neither position lights anything yet. Battery + → COM (the middle pin); A → resistor → one LED → −; B → resistor → the other LED → −.', 'Zatím nesvítí nic v žádné poloze. Plus baterie → COM (prostřední vývod); A → rezistor → jedna LED → −; B → rezistor → druhá LED → −.') };
    if (a.colours.size === 0 || b.colours.size === 0) return { level: 'info', text: t(`Only one position lights an LED (COM on ${a.colours.size ? 'A' : 'B'}). Wire the other throw to the other LED.`, `LED svítí jen v jedné poloze (COM na ${a.colours.size ? 'A' : 'B'}). Druhý kontakt zapoj k druhé LED.`) };
    return circuitHint(ctx);
  },
};

/** Whether flipping either of two change-over switches always toggles the light. */
function twoWay(ctx: GoalCtx): boolean {
  const cs = controls(ctx.circuit);
  if (cs.length !== 2 || cs.some((p) => p.kind !== 'spdt')) return false;
  return obeys(ctx, (s) => s[0] === s[1]) || obeys(ctx, (s) => s[0] !== s[1]);
}

export const CO_STAIRS: ChallengeDef = {
  id: 'co-stairs',
  title: t('Staircase light', 'Schodišťový vypínač'),
  brief: t('Two change-over switches, one at each end of the board, one LED: flipping either switch must turn the light on if it is off, and off if it is on.', 'Dva přepínače, jeden na každém konci desky, jedna LED: přepnutí kteréhokoli z nich musí světlo rozsvítit, když nesvítí, a zhasnout, když svítí.'),
  success: t('Two travellers between the switches: the light is on when both point the same way. Flip either, and they disagree. Every staircase and long corridor is wired like this.', 'Dva korespondenční vodiče mezi přepínači: světlo svítí, když oba ukazují stejným směrem. Přepni kterýkoli a přestanou se shodovat. Takhle je zapojené každé schodiště a dlouhá chodba.'),
  battery: BATTERY,
  toolbox: [{ kind: 'spdt' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'twoway', label: t('Either switch turns the light on or off', 'Kterýkoli přepínač světlo rozsvítí nebo zhasne'), met: twoWay },
    // Latched: the player must really flip the switches and see the light go on and off.
    { id: 'on', label: t('Switch the light on (safely)', 'Rozsviť světlo (bezpečně)'), latch: true, met: (ctx) => twoWay(ctx) && ledSafe(ctx) },
    { id: 'off', label: t('Switch it off again', 'Zase ho zhasni'), latch: true, met: (ctx) => twoWay(ctx) && !ledLit(ctx) },
    noBurnt,
  ],
  knowledge: [STAIRS_CARD, SPDT_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const cs = controls(ctx.circuit);
    const n = spdts(ctx.circuit).length;
    if (n < 2) return { level: 'info', text: n ? t('One switch placed: the stairs need a second one at the other end.', 'Jeden přepínač je na místě: schodiště potřebuje druhý na opačném konci.') : t('Place two change-over switches, one at each end of the board.', 'Polož dva přepínače, jeden na každý konec desky.') };
    if (cs.length > 2) return { level: 'info', text: t('Exactly two change-over switches: remove the extra ones.', 'Přesně dva přepínače: ty navíc odstraň.') };
    if (twoWay(ctx)) {
      const l = ctx.latched ?? new Set<string>();
      const todo = !l.has('on') ? 'on' : !l.has('off') ? 'off' : null;
      if (todo) return { level: 'good', text: t(`Wired right: either switch flips the light. Now flip one to switch it ${todo}.`, `Zapojeno správně: kterýkoli přepínač světlo přepne. Teď jedním přepni, abys ho ${todo === 'on' ? 'rozsvítil' : 'zhasnul'}.`) };
      return { level: 'good', text: t('Either switch flips the light: try them both, like at each end of the stairs.', 'Kterýkoli přepínač světlo přepne: vyzkoušej oba, jako na obou koncích schodiště.') };
    }
    const lit = [0, 1, 2, 3].map((m) => litWith(ctx, new Set(cs.filter((_, i) => m & (1 << i)).map((p) => p.id))));
    if (lit.every((x) => !x)) return { level: 'info', text: t('No position lights the LED yet. + → COM of S1; A to A, B to B between the switches; COM of S2 → resistor → LED → −.', 'Zatím LED nerozsvítí žádná poloha. + → COM přepínače S1; mezi přepínači A na A, B na B; COM S2 → rezistor → LED → −.') };
    if (lit.every(Boolean)) return { level: 'info', text: t('The LED is on whatever the switches do: something bypasses them. All current must go COM → traveller → COM.', 'LED svítí, ať přepínače dělají cokoli: něco je obchází. Všechen proud musí jít COM → korespondenční vodič → COM.') };
    return { level: 'info', text: t('Some flips do nothing. Join the switches with two travellers, A to A and B to B, and use each switch’s COM for the ends.', 'Některá přepnutí nic nedělají. Spoj přepínače dvěma korespondenčními vodiči, A na A a B na B, a COM každého přepínače použij pro konce.') };
  },
};

// ====================================================================== Diodes

/** A voltage with a real minus sign. */
const signed = (v: number, digits: number): string => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
const diodes = (c: Circuit, kind: 'diode' | 'zener' = 'diode'): Part[] => c.parts.filter((p) => p.kind === kind && !p.burnt);
const dState = (ctx: GoalCtx, p: Part): { i: number; v: number; power: number } => ctx.sim.diodes.get(p.id) ?? { i: 0, v: 0, power: 0 };
const flipped = (p: Part): Part => ({ ...p, legs: [p.legs[1], p.legs[0]] });
export const AC_9V: Battery = { ...BATTERY, ac: { hz: 50 } };
/** The scope's trace, when its probes sit across `part`. */
const traceAcross = (ctx: GoalCtx, part: Part | undefined): number[] | null => (part && probesAcross(ctx, part) ? ctx.sim.scope : null);
const traceAcrossAnyResistor = (ctx: GoalCtx): number[] | null => {
  for (const r of resistors(ctx.circuit)) {
    const t = !r.burnt ? traceAcross(ctx, r) : null;
    if (t) return t;
  }
  return null;
};
const isSwing = (t: number[] | null): boolean => Boolean(t && Math.min(...t) < -7 && Math.max(...t) > 7);

function diodeHint(ctx: GoalCtx): Hint | null {
  const { sim, circuit: c } = ctx;
  if (sim.short) return { level: 'bad', text: t('Short circuit! Something joins + and − with nothing to limit the current. Remove the part or wire causing it.', 'Zkrat! Něco spojuje + a − a nic přitom neomezuje proud. Odstraň součástku nebo drát, který ho způsobuje.') };
  const burnt = sim.newlyBurnt.map((id) => c.parts.find((p) => p.id === id)).find((p) => p && (p.kind === 'diode' || p.kind === 'zener'));
  if (burnt) {
    return {
      level: 'bad',
      text:
        burnt.kind === 'zener'
          ? t(`Pop! ${burnt.label} burned out. A zener needs a resistor in series to limit its current; straight on the battery (or forward across it) it takes amps.`, `Puf! ${burnt.label} se spálila. Zenerova dioda potřebuje do série rezistor, který omezí její proud; přímo na baterii (nebo v propustném směru přes ni) by tekly ampéry.`)
          : t(`Pop! ${burnt.label} burned out: forward, a diode is almost a wire, and straight across a source it takes amps. Something must limit the current.`, `Puf! ${burnt.label} se spálila: v propustném směru je dioda skoro jako drát a přímo na zdroji jí tečou ampéry. Proud musí něco omezit.`),
    };
  }
  return null;
}

const DIODE_CARD: KnowledgeCard = {
  title: t('A one-way valve', 'Jednosměrný ventil'),
  wiki: 'Diode', // i18n-ignore
  html: t('<p>A diode lets current through in one direction only: from the <b>anode</b> to the <b>cathode</b>, which is marked by the <b>band</b> on the body. Turned around, it blocks.</p><p>Ours is a 1N4001: a rectifier diode good for 1 A and 50 V the wrong way round.</p>', '<p>Dioda pouští proud jen jedním směrem: od <b>anody</b> ke <b>katodě</b>, kterou značí <b>proužek</b> na pouzdře. Otočená obráceně proud blokuje.</p><p>Naše je 1N4001: usměrňovací dioda, která snese 1 A a 50 V v závěrném směru.</p>'),
};
const DROP_CARD: KnowledgeCard = {
  title: t('The 0.7 V toll', 'Mýtné 0.7 V'),
  wiki: 'P–n_junction',
  html: t('<p>A silicon diode that conducts always takes about <b>0.6–0.7 V</b> for itself, whatever the current (it rises slowly, to about 0.9 V at 1 A).</p><p>So the rest of the circuit gets 0.7 V less: 9 V battery, 8.3 V left for the resistor.</p>', '<p>Křemíková dioda, která vede, si vždy nechá asi <b>0.6–0.7 V</b>, ať teče jakýkoli proud (s proudem roste jen pomalu, při 1 A asi na 0.9 V).</p><p>Zbytek obvodu tedy dostane o 0.7 V méně: baterie 9 V, na rezistor zbude 8.3 V.</p>'),
};
const SCOPE_CARD: KnowledgeCard = {
  title: t('The oscilloscope', 'Osciloskop'),
  wiki: 'Oscilloscope', // i18n-ignore
  html: t('<p>A multimeter shows one number. An <b>oscilloscope</b> draws the voltage over time: up is +, the middle line is 0 V, time runs to the right.</p><p>CH1 (red) is what you look at, GND (black) is the reference. Ours runs on batteries and floats, so GND may go anywhere. Real bench scopes have GND tied to the mains earth.</p>', '<p>Multimetr ukáže jedno číslo. <b>Osciloskop</b> kreslí napětí v čase: nahoru je +, prostřední čára je 0 V, čas běží doprava.</p><p>CH1 (červená) je to, co sleduješ, GND (černá) je reference. Náš běží na baterie a „plave“, takže GND můžeš připojit kamkoli. Skutečné laboratorní osciloskopy mají GND spojenou s ochranným uzemněním sítě.</p>'),
};
const AC_CARD: KnowledgeCard = {
  title: t('Alternating current', 'Střídavý proud'),
  wiki: 'Alternating_current',
  html: t('<p>The grey box is a small transformer: <b>AC</b>, 9 V peak, 50 times a second. For half of each cycle the top rail is +, for the other half it is −.</p><p>A DC meter on AC shows the average, close to 0 V: the scope shows what is really going on.</p>', '<p>Šedá krabička je malý transformátor: <b>střídavé napětí</b>, špička 9 V, 50krát za sekundu. Polovinu každé periody je horní lišta +, druhou polovinu −.</p><p>Stejnosměrný voltmetr na střídavém napětí ukáže průměr, blízko 0 V: osciloskop ukáže, co se doopravdy děje.</p>'),
};

export const DI_ONEWAY: ChallengeDef = {
  id: 'di-oneway',
  title: t('One way only', 'Jen jedním směrem'),
  brief: t('Light the LED through a 1N4001 diode in series. Then turn the diode around (select it, Flip) and watch it block.', 'Rozsviť LED přes diodu 1N4001 zapojenou do série. Pak diodu otoč (vyber ji, Otočit) a sleduj, jak proud zablokuje.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Diodes', 'Diody'),
    body: t('A diode is a one-way valve for current. The LED is one too: that is the D in its name. A plain diode just does not glow, so it can do the valve’s job in any circuit, and it takes much more current and reverse voltage.', 'Dioda je pro proud jednosměrný ventil. LED je taky dioda: to je to D v jejím názvu. Obyčejná dioda jen nesvítí, takže může dělat ventil v jakémkoli obvodu, a snese mnohem větší proud i závěrné napětí.'),
    tools: [t('Diode 1N4001 (band = cathode)', 'Dioda 1N4001 (proužek = katoda)'), t('Oscilloscope (later in this hex)', 'Osciloskop (později v tomto hexu)')],
    knowledge: [t('Anode, cathode and the band', 'Anoda, katoda a proužek'), t('Forward drop', 'Úbytek v propustném směru'), t('Steering current', 'Směrování proudu'), t('AC and rectifying', 'Střídavý proud a usměrňování')],
  },
  success: t('Band towards −: the diode conducts and the LED glows. Turned around, the diode blocks and the whole battery voltage sits across it, but nothing flows.', 'Proužek k −: dioda vede a LED svítí. Otočená dioda blokuje, je na ní celé napětí baterie, ale neteče nic.'),
  battery: BATTERY,
  toolbox: [{ kind: 'diode' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    {
      id: 'through',
      label: t('The LED glows, its current flowing through the diode', 'LED svítí a její proud teče přes diodu'),
      latch: true,
      met: (ctx) => ledSafe(ctx) && diodes(ctx.circuit).some((d) => leds(ctx.circuit).some((l) => isLit(ctx, l) && Math.abs(dState(ctx, d).i - ledCurrent(ctx, l)) < 0.0005)),
    },
    {
      id: 'blocked',
      label: t('Turn the diode around: the LED goes dark', 'Otoč diodu: LED zhasne'),
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('through')) && !ledLit(ctx) && diodes(ctx.circuit).some((d) => blocksTheLed(ctx, d)),
    },
    noBurnt,
  ],
  knowledge: [DIODE_CARD, DROP_CARD],
  hint(ctx) {
    const d = diodeHint(ctx);
    if (d) return d;
    const ds = diodes(ctx.circuit);
    if (ds.length === 0) return { level: 'info', text: t('Build + → resistor → LED → −, with the diode somewhere in the loop. The band on the diode is its cathode: it points towards −.', 'Postav + → rezistor → LED → − a diodu dej někam do smyčky. Proužek na diodě je katoda: míří k −.') };
    if (ds.some((x) => blocksTheLed(ctx, x))) {
      return ctx.latched?.has('through')
        ? { level: 'good', text: t('Blocked: the diode is the wrong way round, so the loop is open. That is what diodes are for.', 'Zablokováno: dioda je otočená obráceně, takže smyčka je rozpojená. Přesně na to diody jsou.') }
        : { level: 'info', text: t('The diode is in backwards (its band must face −), so it blocks. Select it and press Flip.', 'Dioda je zapojená obráceně (proužek musí mířit k −), takže blokuje. Vyber ji a stiskni Otočit.') };
    }
    if (ledSafe(ctx) && ds.every((x) => Math.abs(dState(ctx, x).i) < 1e-4)) return { level: 'info', text: t('The LED glows, but not through the diode. Put the diode in series: in the same loop, one after another.', 'LED svítí, ale ne přes diodu. Zapoj diodu do série: do stejné smyčky, jednu součástku za druhou.') };
    if (ledSafe(ctx)) return { level: 'good', text: t(`Lit through the diode, which takes ${dState(ctx, ds[0]).v.toFixed(2)} V for itself. Now Flip the diode.`, `Svítí přes diodu, která si nechá ${dState(ctx, ds[0]).v.toFixed(2)} V. Teď diodu otoč (Otočit).`) };
    return circuitHint(ctx);
  },
};

/** Whether the LED is dark now, but turning this diode around would light it: the diode blocks. */
function blocksTheLed(ctx: GoalCtx, d: Part): boolean {
  if (ledLit(ctx) || Math.abs(dState(ctx, d).i) > 1e-5) return false;
  const sim = simulate({ ...ctx.circuit, parts: ctx.circuit.parts.map((p) => (p === d ? flipped(p) : p)) });
  return leds(ctx.circuit).some((l) => sim.led.get(l.id) === 'lit' || sim.led.get(l.id) === 'hot');
}

const DI_DROP_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'd1', kind: 'diode', label: 'D1', legs: ['g5', 'g9'] },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h9', 'h14'], ohms: 1000 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j14', 'bn14'], color: '#1F1F1F' },
];
const vMode = (ctx: GoalCtx): boolean => ctx.meter?.mode === 'V' && ctx.reading?.status === 'ok';
const readV = (ctx: GoalCtx): number => Math.abs(ctx.reading?.value ?? 0);

export const DI_DROP: ChallengeDef = {
  id: 'di-drop',
  title: t('The 0.7 V toll', 'Mýtné 0.7 V'),
  brief: t('D1 (a 1N4001) and R1 share the 9 V. Measure the voltage across the diode, then across the resistor. Then flip D1 and measure it again.', 'D1 (1N4001) a R1 si dělí 9 V. Změř napětí na diodě, pak na rezistoru. Potom D1 otoč a změř ji znovu.'),
  success: t('Forward, the diode keeps about 0.7 V and the resistor gets the rest. Backwards, nothing flows, so the resistor drops nothing and the whole 9 V sits across the diode.', 'V propustném směru si dioda nechá asi 0.7 V a zbytek dostane rezistor. V závěrném směru neteče nic, takže na rezistoru není žádný úbytek a celých 9 V je na diodě.'),
  battery: BATTERY,
  initial: DI_DROP_PARTS,
  meter: true,
  toolbox: [],
  goals: [
    {
      id: 'diode',
      label: t('Measure across the conducting diode: about 0.7 V', 'Změř napětí na vodivé diodě: asi 0.7 V'),
      latch: true,
      met: (ctx) => vMode(ctx) && diodes(ctx.circuit).some((d) => dState(ctx, d).i > 1e-3 && probesAcross(ctx, d)) && readV(ctx) > 0.55 && readV(ctx) < 0.85,
    },
    {
      id: 'resistor',
      label: t('Measure across R1: the rest of the 9 V', 'Změř napětí na R1: zbytek z 9 V'),
      latch: true,
      met: (ctx) => vMode(ctx) && resistors(ctx.circuit).some((r) => probesAcross(ctx, r)) && readV(ctx) > 7.9 && readV(ctx) < 8.7,
    },
    {
      id: 'reverse',
      label: t('Flip D1 and measure it again: the whole battery', 'Otoč D1 a změř ji znovu: celá baterie'),
      latch: true,
      met: (ctx) => vMode(ctx) && diodes(ctx.circuit).some((d) => Math.abs(dState(ctx, d).i) < 1e-5 && probesAcross(ctx, d)) && readV(ctx) > 8.5,
    },
  ],
  knowledge: [DROP_CARD, DIODE_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx) ?? diodeHint(ctx);
    if (trouble) return trouble;
    const l = ctx.latched ?? new Set<string>();
    const d1 = diodes(ctx.circuit)[0];
    if (!ctx.meter || ctx.meter.mode !== 'V') return { level: 'info', text: t('Turn the dial to V, then put the probes on both sides of what you measure.', 'Otoč přepínač na V a pak přilož hroty na obě strany toho, co měříš.') };
    if (d1 && probesAcross(ctx, d1)) {
      if (Math.abs(dState(ctx, d1).i) < 1e-5) return { level: 'good', text: t(`${readV(ctx).toFixed(2)} V across the blocking diode: nothing flows, so R1 drops nothing and the diode gets the whole battery.`, `${readV(ctx).toFixed(2)} V na blokující diodě: neteče nic, takže na R1 není žádný úbytek a dioda dostane celou baterii.`) };
      return { level: 'good', text: `${t(`${readV(ctx).toFixed(2)} V across the diode.`, `${readV(ctx).toFixed(2)} V na diodě.`)} ${l.has('resistor') ? t('Now flip D1 (select it, Flip) and measure again.', 'Teď D1 otoč (vyber ji, Otočit) a změř znovu.') : t('Now measure across R1.', 'Teď změř napětí na R1.')}` };
    }
    if (resistors(ctx.circuit).some((r) => probesAcross(ctx, r))) return { level: 'good', text: t(`${readV(ctx).toFixed(2)} V across R1. Add it to the diode’s drop: the battery’s 9 V.`, `${readV(ctx).toFixed(2)} V na R1. Přičti úbytek na diodě: dostaneš 9 V baterie.`) };
    if (!l.has('diode')) return { level: 'info', text: t('Red probe on the diode’s anode side (column 5), black on its band side (column 9).', 'Červený hrot na stranu anody (sloupec 5), černý na stranu s proužkem (sloupec 9).') };
    if (!l.has('resistor')) return { level: 'info', text: t('Now R1: probes on columns 9 and 14.', 'Teď R1: hroty do sloupců 9 a 14.') };
    return { level: 'info', text: t('Select D1 and press Flip, then measure across it again.', 'Vyber D1, stiskni Otočit a pak na ní změř napětí znovu.') };
  },
};

const STEER_CARD: KnowledgeCard = {
  title: t('Steering with diodes', 'Směrování diodami'),
  wiki: 'Diode_logic',
  html: t('<p>Join two buttons’ outputs with a wire and each one feeds the other’s LED too. Join them with <b>two diodes</b> instead: current can flow from each button into the shared LED, but never back out into the other button’s side.</p><p>That is an OR gate made of diodes, and how alarm panels light a common ALARM lamp.</p>', '<p>Spoj výstupy dvou tlačítek drátem a každé napájí i LED toho druhého. Spoj je místo toho <b>dvěma diodami</b>: proud může téct z každého tlačítka do společné LED, ale nikdy zpět na stranu druhého tlačítka.</p><p>To je hradlo OR z diod, a právě tak poplachové panely rozsvěcují společnou kontrolku ALARM.</p>'),
};

/** Lit LED colours (and whether any is too bright) with the given controls closed. */
function steerState(ctx: GoalCtx, closed: ReadonlySet<string>): { colours: Set<LedColor>; hot: boolean; diodesOn: Set<string> } {
  const parts = ctx.circuit.parts.map((p) => (p.kind === 'switch' || p.kind === 'button' ? { ...p, closed: closed.has(p.id) } : p));
  const sim = simulate({ ...ctx.circuit, parts });
  const lit = leds(ctx.circuit).filter((p) => !sim.newlyBurnt.includes(p.id) && ['lit', 'hot'].includes(sim.led.get(p.id) ?? ''));
  return {
    colours: new Set(lit.map((p) => p.ledColor ?? 'red')),
    hot: lit.some((p) => sim.led.get(p.id) === 'hot') || sim.newlyBurnt.length > 0,
    diodesOn: new Set(diodes(ctx.circuit).filter((d) => (sim.diodes.get(d.id)?.i ?? 0) > 1e-3).map((d) => d.id)),
  };
}

/** DOOR lights yellow, WINDOW lights green, either lights the one red ALARM LED, each through its own diode. */
function steering(ctx: GoalCtx): { table: boolean; viaDiodes: boolean } {
  const bs = controls(ctx.circuit);
  if (bs.length !== 2 || bs.some((p) => p.kind !== 'button') || leds(ctx.circuit).filter((p) => (p.ledColor ?? 'red') === 'red').length !== 1) return { table: false, viaDiodes: false };
  const none = steerState(ctx, new Set());
  const a = steerState(ctx, new Set([bs[0].id]));
  const b = steerState(ctx, new Set([bs[1].id]));
  const both = steerState(ctx, new Set([bs[0].id, bs[1].id]));
  const is = (s: Set<LedColor>, want: LedColor[]): boolean => s.size === want.length && want.every((c) => s.has(c));
  const fits = (x: typeof a, y: typeof a): boolean => is(x.colours, ['yellow', 'red']) && is(y.colours, ['green', 'red']);
  const table = none.colours.size === 0 && !a.hot && !b.hot && !both.hot && is(both.colours, ['yellow', 'green', 'red']) && (fits(a, b) || fits(b, a));
  const viaDiodes = table && [...a.diodesOn].some((id) => !b.diodesOn.has(id)) && [...b.diodesOn].some((id) => !a.diodesOn.has(id));
  return { table, viaDiodes };
}

/** One button held right now, on a correctly steered board, lighting its own LED (this colour) and the ALARM. */
function pressedShows(ctx: GoalCtx, colour: LedColor): boolean {
  const held = controls(ctx.circuit).filter((p) => p.kind === 'button' && p.closed);
  if (held.length !== 1 || !steering(ctx).viaDiodes || anyHot(ctx)) return false;
  const lit = new Set(leds(ctx.circuit).filter((p) => isLit(ctx, p)).map((p) => p.ledColor ?? 'red'));
  return lit.size === 2 && lit.has(colour) && lit.has('red');
}

export const DI_STEERING: ChallengeDef = {
  id: 'di-steering',
  title: t('Alarm panel', 'Poplachový panel'),
  brief: t('Two buttons, DOOR and WINDOW. DOOR lights the yellow LED, WINDOW the green one, and either of them also lights the one red ALARM LED. Diodes keep the two buttons apart.', 'Dvě tlačítka, DVEŘE a OKNO. DVEŘE rozsvítí žlutou LED, OKNO zelenou a kterékoli z nich navíc i jedinou červenou LED ALARM. Diody drží obě tlačítka od sebe.'),
  success: t('Each button feeds its own LED directly and the ALARM LED through its own diode. The diodes let current into the shared LED, but never across to the other button’s LED.', 'Každé tlačítko napájí svou LED přímo a LED ALARM přes vlastní diodu. Diody pustí proud do společné LED, ale nikdy ne do LED druhého tlačítka.'),
  battery: BATTERY,
  toolbox: [{ kind: 'button' }, { kind: 'diode' }, { kind: 'led', ledColor: 'yellow' }, { kind: 'led', ledColor: 'green' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'table', label: t('DOOR: yellow + red. WINDOW: green + red. Neither: dark', 'DVEŘE: žlutá + červená. OKNO: zelená + červená. Žádné: tma'), met: (ctx) => steering(ctx).table },
    { id: 'diodes', label: t('Each button reaches the red LED through its own diode', 'Každé tlačítko vede k červené LED přes vlastní diodu'), met: (ctx) => steering(ctx).viaDiodes },
    // Latched: wiring it right is not enough, the player must press each button and watch.
    { id: 'door', label: t('Press DOOR: yellow and ALARM light up', 'Stiskni DVEŘE: rozsvítí se žlutá a ALARM'), latch: true, met: (ctx) => pressedShows(ctx, 'yellow') },
    { id: 'window', label: t('Press WINDOW: green and ALARM light up', 'Stiskni OKNO: rozsvítí se zelená a ALARM'), latch: true, met: (ctx) => pressedShows(ctx, 'green') },
    noBurnt,
  ],
  knowledge: [STEER_CARD, DIODE_CARD, BUTTON_CARD],
  hint(ctx) {
    const d = diodeHint(ctx) ?? troubleHint(ctx);
    if (d) return d;
    const bs = controls(ctx.circuit);
    if (bs.length < 2) return { level: 'info', text: t('Place two push buttons, DOOR and WINDOW, each fed from the + rail.', 'Umísti dvě tlačítka, DVEŘE a OKNO, každé napájené z lišty +.') };
    if (bs.length > 2 || bs.some((p) => p.kind !== 'button')) return { level: 'info', text: t('Use exactly two push buttons and no other switches.', 'Použij přesně dvě tlačítka a žádné jiné spínače.') };
    if (leds(ctx.circuit).filter((p) => (p.ledColor ?? 'red') === 'red').length !== 1) return { level: 'info', text: t('One red ALARM LED, shared by both buttons.', 'Jedna červená LED ALARM, společná pro obě tlačítka.') };
    const s = steering(ctx);
    if (s.viaDiodes) {
      const l = ctx.latched ?? new Set<string>();
      const todo = !l.has('door') ? t('DOOR (the yellow one)', 'DVEŘE (to se žlutou)') : !l.has('window') ? t('WINDOW (the green one)', 'OKNO (to se zelenou)') : null;
      return { level: 'good', text: todo ? t(`Wired right. Now hold ${todo} and watch the ALARM light up with it.`, `Zapojeno správně. Teď podrž ${todo} a sleduj, jak se s ním rozsvítí ALARM.`) : t('The alarm lamp follows both buttons; yellow and green stay apart.', 'Kontrolka alarmu reaguje na obě tlačítka; žlutá a zelená zůstávají oddělené.') };
    }
    if (s.table) return { level: 'info', text: t('It works, but not through diodes. Feed the red LED from each button through a diode, band towards the red LED.', 'Funguje to, ale ne přes diody. Napájej červenou LED z každého tlačítka přes diodu, proužkem k červené LED.') };
    const a = steerState(ctx, new Set([bs[0].id]));
    if (a.colours.has('yellow') && a.colours.has('green')) {
      return { level: 'warn', text: t('One button lights both yellow and green: the two button outputs are joined. Replace that joining wire with a diode from each button to the red LED.', 'Jedno tlačítko rozsvítí žlutou i zelenou: výstupy obou tlačítek jsou spojené. Nahraď spojovací drát diodou z každého tlačítka k červené LED.') };
    }
    return { level: 'info', text: t('Button → resistor → own LED → −. From each button’s output also a diode (band towards the red LED) to the red LED’s resistor.', 'Tlačítko → rezistor → vlastní LED → −. Z výstupu každého tlačítka navíc dioda (proužkem k červené LED) k rezistoru červené LED.') };
  },
};

const RECTIFIER_CARD: KnowledgeCard = {
  title: t('Half-wave rectifier', 'Jednocestný usměrňovač'),
  wiki: 'Rectifier', // i18n-ignore
  html: t('<p>Put one diode in series with the load and only one half of each cycle gets through: the load sees bumps, never a negative voltage. That is <b>rectifying</b>: AC in, (lumpy) DC out.</p><p>Each bump peaks about 0.7 V lower than the source: the diode’s toll.</p>', '<p>Dej jednu diodu do série se zátěží a projde jen jedna polovina každé periody: zátěž vidí „hrbolky“, nikdy záporné napětí. To je <b>usměrňování</b>: dovnitř střídavé, ven (hrbolaté) stejnosměrné.</p><p>Každý hrbolek má vrchol asi o 0.7 V níž než zdroj: mýtné diody.</p>'),
};
const DI_HALF_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['g5', 'g9'], color: '#2856C4' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h9', 'h14'], ohms: 1000 },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j14', 'bn14'], color: '#1F1F1F' },
];

export const RE_HALFWAVE: ChallengeDef = {
  id: 're-halfwave',
  title: t('Half a wave', 'Půl vlny'),
  brief: t('The source is now AC from a small transformer. Put the scope’s probes across R1 and look at the AC, then replace jumper W2 with a diode and watch half of every wave disappear. Then turn the diode around.', 'Zdrojem je teď střídavé napětí z malého transformátoru. Připoj sondy osciloskopu na R1 a podívej se na střídavý průběh, pak nahraď propojku W2 diodou a sleduj, jak z každé vlny polovina zmizí. Potom diodu otoč.'),
  intro: {
    kicker: t('New hex · new tool', 'Nový hex · nový nástroj'),
    headline: t('Rectifiers', 'Usměrňovače'),
    body: t('Mains is AC, but electronics wants DC. Diodes do the sorting, a capacitor fills the gaps. To see any of it you need a new instrument: the oscilloscope. A meter gives you one number; a scope draws the voltage as it changes, many times a second.', 'V síti je střídavé napětí, ale elektronika chce stejnosměrné. Diody proud roztřídí, kondenzátor vyplní mezery. Abys z toho cokoli viděl, potřebuješ nový přístroj: osciloskop. Multimetr ti dá jedno číslo; osciloskop kreslí napětí, jak se mění, mnohokrát za sekundu.'),
    tools: [t('Oscilloscope: CH1 (red) and GND (black)', 'Osciloskop: CH1 (červená) a GND (černá)'), t('AC source, 9 V peak, 50 Hz', 'Střídavý zdroj, špička 9 V, 50 Hz')],
    knowledge: [t('Reading the screen: V/div, time/div', 'Čtení obrazovky: V/dílek, čas/dílek'), t('AC: + and − in turn', 'Střídavé napětí: + a − na střídačku'), t('Half-wave rectifier', 'Jednocestný usměrňovač')],
  },
  success: t('One diode passes only the halves that push the right way. The load gets bumps of DC, each about 0.7 V short of the peak. Turned around, it passes only the negative halves.', 'Jedna dioda propustí jen ty půlvlny, které tlačí správným směrem. Zátěž dostane stejnosměrné hrbolky, každý asi o 0.7 V nižší než špička. Otočená dioda propustí jen záporné půlvlny.'),
  battery: AC_9V,
  initial: DI_HALF_PARTS,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'diode' }],
  goals: [
    { id: 'ac', label: t('See the AC across R1: up to +9 V, down to −9 V', 'Podívej se na střídavé napětí na R1: až +9 V, až −9 V'), latch: true, met: (ctx) => isSwing(traceAcrossAnyResistor(ctx)) },
    {
      id: 'half',
      label: t('A diode in place of W2: only the positive halves are left', 'Dioda místo W2: zbudou jen kladné půlvlny'),
      latch: true,
      met: (ctx) => {
        const t = traceAcrossAnyResistor(ctx);
        return Boolean(t && diodes(ctx.circuit).length > 0 && Math.min(...t) > -0.3 && Math.max(...t) > 7);
      },
    },
    {
      id: 'negative',
      label: t('Turn the diode around: only the negative halves', 'Otoč diodu: jen záporné půlvlny'),
      latch: true,
      met: (ctx) => {
        const t = traceAcrossAnyResistor(ctx);
        return Boolean(t && diodes(ctx.circuit).length > 0 && Math.max(...t) < 0.3 && Math.min(...t) < -7);
      },
    },
    noBurnt,
  ],
  knowledge: [SCOPE_CARD, AC_CARD, RECTIFIER_CARD, DIODE_CARD],
  hint(ctx) {
    const d = diodeHint(ctx);
    if (d) return d;
    const tr = traceAcrossAnyResistor(ctx);
    const l = ctx.latched ?? new Set<string>();
    if (!tr) return { level: 'info', text: t('Put the scope probes on both ends of R1: red on column 9, black on column 14.', 'Připoj sondy osciloskopu na oba konce R1: červenou do sloupce 9, černou do sloupce 14.') };
    const lo = Math.min(...tr);
    const hi = Math.max(...tr);
    if (isSwing(tr)) return { level: l.has('half') ? 'info' : 'good', text: t(`A full sine, ${signed(hi, 1)} V to ${signed(lo, 1)} V. Now remove W2 (select it, Remove) and put a diode in its place.`, `Celá sinusovka, od ${signed(hi, 1)} V do ${signed(lo, 1)} V. Teď odstraň W2 (vyber ji, Odstranit) a dej na její místo diodu.`) };
    if (lo > -0.3 && hi > 7) return { level: 'good', text: `${t(`Only bumps up to ${signed(hi, 1)} V: the diode blocks every negative half.`, `Jen hrbolky až do ${signed(hi, 1)} V: dioda blokuje každou zápornou půlvlnu.`)} ${l.has('negative') ? '' : t('Now Flip the diode.', 'Teď diodu otoč (Otočit).')}` };
    if (hi < 0.3 && lo < -7) return { level: 'good', text: `${t(`Now only the negative halves, down to ${signed(lo, 1)} V.`, `Teď jen záporné půlvlny, až do ${signed(lo, 1)} V.`)}${l.has('half') ? '' : t(' Flip it back to see the positive ones.', ' Otoč ji zpátky a uvidíš kladné.')}` };
    return { level: 'info', text: t('R1 gets nothing: is the loop closed? Source + rail → W1 → (W2 or a diode) → R1 → W3 → − rail.', 'Na R1 nic není: je smyčka uzavřená? Lišta + zdroje → W1 → (W2 nebo dioda) → R1 → W3 → lišta −.') };
  },
};

// ====================================================================== Zener

const zeners = (c: Circuit): Part[] => diodes(c, 'zener');
const ZENER_CARD: KnowledgeCard = {
  title: t('Zener diode', 'Zenerova dioda'),
  wiki: 'Zener_diode',
  html: t('<p>Forward, a zener is an ordinary diode (0.7 V). Backwards it blocks, until the voltage reaches its <b>zener voltage</b>: then it conducts, and holds that voltage almost exactly, whatever the current.</p><p>Ours is a BZX55C5V1: 5.1 V, at most 0.5 W.</p>', '<p>V propustném směru je Zenerova dioda obyčejná dioda (0.7 V). V závěrném směru blokuje, dokud napětí nedosáhne jejího <b>Zenerova napětí</b>: pak začne vést a drží to napětí téměř přesně, ať teče jakýkoli proud.</p><p>Naše je BZX55C5V1: 5.1 V, nejvýš 0.5 W.</p>'),
};
const ZENER_R_CARD: KnowledgeCard = {
  title: t('The series resistor', 'Sériový rezistor'),
  wiki: 'Zener_diode#Voltage_shifter',
  html: t('<p>A zener straight on a battery would try to pull the battery down to 5.1 V and burn. A <b>resistor</b> in series takes the difference: (9 − 5.1) V across it, so the current is 3.9 V ÷ R.</p><p>Band (cathode) towards +: the zener works backwards on purpose.</p>', '<p>Zenerova dioda přímo na baterii by se snažila stáhnout baterii na 5.1 V a spálila by se. <b>Rezistor</b> v sérii vezme rozdíl: je na něm (9 − 5.1) V, takže proud je 3.9 V ÷ R.</p><p>Proužek (katoda) k +: Zenerova dioda pracuje v závěrném směru záměrně.</p>'),
};

export const ZN_REG: ChallengeDef = {
  id: 'zn-reg',
  title: t('Steady 5 V', 'Stálých 5 V'),
  brief: t('Make a 5.1 V supply from the 9 V battery: a resistor and the BZX55C5V1 zener, band towards +. Measure the zener’s voltage. Then flip it, and measure again.', 'Udělej z 9V baterie zdroj 5.1 V: rezistor a Zenerova dioda BZX55C5V1, proužkem k +. Změř napětí na Zenerově diodě. Pak ji otoč a změř znovu.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Zener', 'Zenerova dioda'),
    body: t('Most diodes must never break down. A zener is made to: backwards, it conducts at one precise voltage and holds it there. One zener and one resistor make a simple voltage regulator.', 'Většina diod se nikdy nesmí dostat do průrazu. Zenerova dioda je k tomu stavěná: v závěrném směru začne vést při jednom přesném napětí a drží ho. Jedna Zenerova dioda a jeden rezistor tvoří jednoduchý stabilizátor napětí.'),
    tools: [t('Zener diode BZX55C5V1 (5.1 V)', 'Zenerova dioda BZX55C5V1 (5.1 V)'), t('Multimeter', 'Multimetr')],
    knowledge: [t('Breakdown on purpose', 'Průraz záměrně'), t('The series resistor', 'Sériový rezistor'), t('Regulating under load', 'Stabilizace pod zátěží')],
  },
  success: t('Backwards, the zener holds 5.1 V and the resistor drops the other 3.9 V. Forwards it is just a diode: 0.7 V.', 'V závěrném směru drží Zenerova dioda 5.1 V a na rezistoru je zbylých 3.9 V. V propustném směru je to jen dioda: 0.7 V.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'zener' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    {
      id: 'reg',
      label: t('The zener (band to +, through a resistor): the meter across it reads about 5.1 V', 'Zenerova dioda (proužkem k +, přes rezistor): multimetr na ní ukazuje asi 5.1 V'),
      latch: true,
      met: (ctx) => vMode(ctx) && zeners(ctx.circuit).some((z) => dState(ctx, z).i < -1e-3 && probesAcross(ctx, z)) && readV(ctx) > 4.9 && readV(ctx) < 5.3,
    },
    {
      id: 'fwd',
      label: t('Flip the zener and measure: just 0.7 V forward', 'Otoč Zenerovu diodu a změř: v propustném směru jen 0.7 V'),
      latch: true,
      met: (ctx) => vMode(ctx) && zeners(ctx.circuit).some((z) => dState(ctx, z).i > 1e-3 && probesAcross(ctx, z)) && readV(ctx) > 0.55 && readV(ctx) < 0.95,
    },
    noBurnt,
  ],
  knowledge: [ZENER_CARD, ZENER_R_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx) ?? diodeHint(ctx);
    if (trouble) return trouble;
    const z = zeners(ctx.circuit)[0];
    if (!z) return { level: 'info', text: t('Build + rail → resistor → zener → − rail, with the zener’s band (cathode) on the resistor’s side.', 'Postav lišta + → rezistor → Zenerova dioda → lišta −, s proužkem (katodou) diody na straně rezistoru.') };
    const s = dState(ctx, z);
    const hot = resistors(ctx.circuit).find((r) => ctx.sim.hotResistors.has(r.id));
    if (hot) return { level: 'warn', text: t(`${hot.label} is getting hot: pick a bigger resistor.`, `${hot.label} se zahřívá: vyber větší rezistor.`) };
    if (s.i < -1e-3) {
      if (probesAcross(ctx, z) && vMode(ctx)) return { level: 'good', text: t(`${readV(ctx).toFixed(2)} V across the zener, ${formatAmps(-s.i)} through it. Now Flip it and measure again.`, `${readV(ctx).toFixed(2)} V na Zenerově diodě, teče jí ${formatAmps(-s.i)}. Teď ji otoč (Otočit) a změř znovu.`) };
      return { level: 'info', text: t(`The zener holds ${(-s.v).toFixed(2)} V. Measure it: dial to V, probes on both of its legs.`, `Zenerova dioda drží ${(-s.v).toFixed(2)} V. Změř to: přepínač na V, hroty na obě její nožičky.`) };
    }
    if (s.i > 1e-3) {
      if (probesAcross(ctx, z) && vMode(ctx)) return { level: 'good', text: t(`${readV(ctx).toFixed(2)} V: forward, a zener is just a diode.`, `${readV(ctx).toFixed(2)} V: v propustném směru je Zenerova dioda jen obyčejná dioda.`) };
      return { level: 'info', text: t('The zener is forward (band towards −): measure across it, then flip it.', 'Zenerova dioda je v propustném směru (proužkem k −): změř napětí na ní a pak ji otoč.') };
    }
    return { level: 'info', text: t('Nothing flows through the zener yet. + rail → resistor → zener → − rail.', 'Zenerovou diodou zatím nic neteče. Lišta + → rezistor → Zenerova dioda → lišta −.') };
  },
};

const ZN_LOAD_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h10'], ohms: 1000 },
  { id: 'z1', kind: 'zener', label: 'D1', legs: ['g13', 'g10'] },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j13', 'bn13'], color: '#1F1F1F' },
];
const LOAD_CARD: KnowledgeCard = {
  title: t('Sharing the current', 'Dělení proudu'),
  wiki: 'Voltage_regulator#Zener_regulator',
  html: t('<p>The series resistor lets through (9 − 5.1) V ÷ R. The <b>load</b> takes what it needs; the zener takes the rest. If the load wants more than the resistor passes, the zener gets nothing, stops regulating, and the voltage sags.</p><p>So: pick R small enough for the load, but keep the zener under its 0.5 W.</p>', '<p>Sériový rezistor propustí (9 − 5.1) V ÷ R. <b>Zátěž</b> si vezme, co potřebuje; zbytek vezme Zenerova dioda. Když zátěž chce víc, než rezistor propustí, na diodu nezbude nic, přestane stabilizovat a napětí poklesne.</p><p>Takže: zvol R dost malý pro zátěž, ale drž Zenerovu diodu pod jejími 0.5 W.</p>'),
};
/** The zener's node is fed only through one resistor from +, and that resistor carries everything the battery gives. */
function zenerFeeds(ctx: GoalCtx, z: Part): boolean {
  const nl = ctx.sim.netlist;
  const node = nl.netOfHole(z.legs[1]);
  const feed = resistors(ctx.circuit).filter((r) => !r.burnt && [nl.netOfHole(r.legs[0]), nl.netOfHole(r.legs[1])].sort().join() === [nl.plus, node].sort().join());
  return feed.length === 1 && Math.abs(ctx.sim.current.get(feed[0].id) ?? 0) >= Math.abs(ctx.sim.batteryCurrent) * 0.97;
}
const zenerHolds = (ctx: GoalCtx): Part | undefined =>
  zeners(ctx.circuit).find((z) => dState(ctx, z).i < -1e-3 && -dState(ctx, z).v > 4.9 && -dState(ctx, z).v < 5.3 && zenerFeeds(ctx, z));

export const ZN_LOAD: ChallengeDef = {
  id: 'zn-load',
  title: t('Under load', 'Pod zátěží'),
  brief: t('R1 and the zener make 5.1 V at column 10. Power an LED (with its own resistor) from that 5.1 V, and keep the zener regulating: at least 1 mA must still go through it.', 'R1 a Zenerova dioda dávají 5.1 V ve sloupci 10. Napájej z těch 5.1 V LED (s vlastním rezistorem) a nech Zenerovu diodu stabilizovat: pořád jí musí téct aspoň 1 mA.'),
  success: t('The series resistor feeds both: the LED takes its share, the zener the rest, and as long as the zener gets something, the voltage stays at 5.1 V.', 'Sériový rezistor napájí obě: LED si vezme svůj díl, Zenerova dioda zbytek, a dokud dioda něco dostává, napětí zůstává na 5.1 V.'),
  battery: BATTERY,
  initial: ZN_LOAD_PARTS,
  meter: true,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'lit', label: t('An LED glows, fed from the zener’s 5.1 V', 'LED svítí, napájená z 5.1 V Zenerovy diody'), met: (ctx) => ledSafe(ctx) && Boolean(zeners(ctx.circuit).find((z) => zenerFeeds(ctx, z))) },
    { id: 'reg', label: t('The zener still regulates: 1 mA or more through it', 'Zenerova dioda pořád stabilizuje: teče jí 1 mA nebo víc'), met: (ctx) => ledSafe(ctx) && Boolean(zenerHolds(ctx)) },
    {
      id: 'measured',
      label: t('With the LED on, the meter across the zener reads 5.1 V', 'Se svítící LED ukazuje multimetr na Zenerově diodě 5.1 V'),
      latch: true,
      met: (ctx) => {
        const z = zenerHolds(ctx);
        return Boolean(z && ledSafe(ctx) && vMode(ctx) && probesAcross(ctx, z) && readV(ctx) > 4.9 && readV(ctx) < 5.3);
      },
    },
    noBurnt,
  ],
  knowledge: [LOAD_CARD, ZENER_R_CARD, ZENER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx) ?? diodeHint(ctx) ?? troubleHint(ctx);
    if (trouble) return trouble;
    const z = zeners(ctx.circuit)[0];
    if (!z) return { level: 'info', text: t('The zener is gone: put one back, band (cathode) on column 10.', 'Zenerova dioda zmizela: vrať ji zpátky, proužkem (katodou) do sloupce 10.') };
    const s = dState(ctx, z);
    if (!ledSafe(ctx)) return { level: 'info', text: t('Hang the LED on the 5.1 V node: column 10 → resistor → LED → − rail.', 'Připoj LED na uzel 5.1 V: sloupec 10 → rezistor → LED → lišta −.') };
    if (!zenerFeeds(ctx, z)) return { level: 'info', text: t('The LED must take its current from the zener’s node (column 10), all of it coming through one resistor from +.', 'LED musí brát proud z uzlu Zenerovy diody (sloupec 10) a ten celý musí přicházet jedním rezistorem z +.') };
    if (s.i > -1e-3) {
      const r1 = resistors(ctx.circuit).find((r) => r.legs.includes('h5' as HoleId));
      const passes = r1 ? t(`${ohmsText(r1)} passes only ${formatAmps(3.9 / (r1.ohms ?? 1000))}, and`, `${ohmsText(r1)} propustí jen ${formatAmps(3.9 / (r1.ohms ?? 1000))} a`) : '';
      return {
        level: 'warn',
        text: t(`The zener gets ${formatAmps(Math.max(0, -s.i))} and the node sags to ${(-s.v).toFixed(2)} V: ${passes} the LED wants more. Use a smaller series resistor.`, `Zenerova dioda dostává ${formatAmps(Math.max(0, -s.i))} a napětí uzlu klesne na ${(-s.v).toFixed(2)} V: ${passes} LED chce víc. Použij menší sériový rezistor.`),
      };
    }
    return { level: 'good', text: t(`5.1 V holds: the LED takes ${formatAmps(ledCurrent(ctx, leds(ctx.circuit).find((l) => isLit(ctx, l))!))}, the zener ${formatAmps(-s.i)}. Check it with the meter.`, `5.1 V drží: LED bere ${formatAmps(ledCurrent(ctx, leds(ctx.circuit).find((l) => isLit(ctx, l))!))}, Zenerova dioda ${formatAmps(-s.i)}. Ověř to multimetrem.`) };
  },
};

// ====================================================================== Bridge

const BRIDGE_CARD: KnowledgeCard = {
  title: t('The bridge', 'Můstek'),
  wiki: 'Diode_bridge',
  html: t('<p>Four diodes in a ring. The AC goes into the two corners where a band meets a plain end; the load hangs between the corner with two bands (+) and the one with none (−).</p><p>Whichever way the source pushes, two diodes steer the current through the load the same way. Cost: two diode drops, about 1.4 V.</p>', '<p>Čtyři diody v kruhu. Střídavé napětí jde do dvou rohů, kde se potká proužek s koncem bez proužku; zátěž visí mezi rohem se dvěma proužky (+) a rohem bez proužku (−).</p><p>Ať zdroj tlačí kterýmkoli směrem, dvě diody pošlou proud zátěží vždy stejně. Cena: dva úbytky na diodách, asi 1.4 V.</p>'),
};
const fullWave = (t: number[] | null): boolean => Boolean(t && Math.min(...t) > -0.3 && Math.max(...t) > 6.5 && t.filter((v) => v > 1).length >= t.length * 0.7);
const acrossSource = (ctx: GoalCtx): boolean => {
  const r = ctx.reading;
  const nl = ctx.sim.netlist;
  return Boolean(r?.redNet && r.blackNet && [r.redNet, r.blackNet].sort().join() === [nl.plus, nl.minus].sort().join());
};

export const BR_FULL: ChallengeDef = {
  id: 'br-full',
  title: t('Full wave', 'Celá vlna'),
  brief: t('Look at the AC source on the scope. Then build a bridge of four 1N4001 diodes that feeds R1 with both halves of the wave, always the same way round.', 'Podívej se osciloskopem na střídavý zdroj. Pak postav můstek ze čtyř diod 1N4001, který napájí R1 oběma půlvlnami, vždy ve stejném směru.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Bridge', 'Můstek'),
    body: t('One diode throws half of the AC away. Four of them, in a ring called a bridge, flip the negative half over, so the load gets twice as many bumps. Every mains adapter has one.', 'Jedna dioda půlku střídavého napětí zahodí. Čtyři diody v kruhu, kterému se říká můstek, zápornou půlvlnu překlopí, takže zátěž dostane dvakrát víc hrbolků. Má ho každý síťový adaptér.'),
    tools: [t('Four 1N4001 diodes', 'Čtyři diody 1N4001'), t('Oscilloscope', 'Osciloskop')],
    knowledge: [t('The diode bridge', 'Diodový můstek'), t('Two drops: 1.4 V', 'Dva úbytky: 1.4 V'), t('Reversed batteries', 'Obráceně vložené baterie')],
  },
  success: t('Two diodes conduct on each half: the load gets every bump, all positive, each about 1.4 V short of the source’s peak.', 'V každé půlvlně vedou dvě diody: zátěž dostane každý hrbolek, všechny kladné, každý asi o 1.4 V nižší než špička zdroje.'),
  battery: AC_9V,
  initial: [{ id: 'r1', kind: 'resistor', label: 'R1', legs: ['c20', 'c25'], ohms: 1000 }],
  meter: true,
  instrument: 'scope',
  meterStart: { mode: 'V', red: { hole: 'bp10' }, black: { hole: 'bn10' } },
  toolbox: [{ kind: 'diode' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'source', label: t('Look at the source: probes on the two rails', 'Podívej se na zdroj: sondy na obou lištách'), latch: true, met: (ctx) => acrossSource(ctx) && isSwing(ctx.sim.scope) },
    { id: 'full', label: t('Across R1: every half-wave, all of them positive', 'Na R1: každá půlvlna, všechny kladné'), latch: true, met: (ctx) => fullWave(traceAcrossAnyResistor(ctx)) },
    noBurnt,
  ],
  knowledge: [BRIDGE_CARD, SCOPE_CARD, AC_CARD],
  hint(ctx) {
    const d = diodeHint(ctx);
    if (d) return d;
    const l = ctx.latched ?? new Set<string>();
    if (!l.has('source')) return { level: 'info', text: t('The probes are on the two rails: that is the AC source itself, swinging + and −.', 'Sondy jsou na obou lištách: to je samotný střídavý zdroj, kmitá mezi + a −.') };
    const tr = traceAcrossAnyResistor(ctx);
    if (!tr) return { level: 'info', text: t('Build the bridge, then put the probes across R1: red on its + corner side, black on the − side.', 'Postav můstek a pak připoj sondy na R1: červenou na stranu rohu +, černou na stranu −.') };
    const lo = Math.min(...tr);
    const hi = Math.max(...tr);
    if (fullWave(tr)) return { level: 'good', text: t(`Every bump, up to ${signed(hi, 1)} V: two drops (about 1.4 V) below the source’s 9 V.`, `Každý hrbolek, až do ${signed(hi, 1)} V: o dva úbytky (asi 1.4 V) pod 9 V zdroje.`) };
    if (hi < 0.3 && lo < -6.5 && tr.filter((v) => v < -1).length >= tr.length * 0.7) return { level: 'info', text: t('Full wave, but upside down: swap the probes, or the load’s + and − corners.', 'Celá vlna, ale vzhůru nohama: prohoď sondy, nebo rohy + a − u zátěže.') };
    if (lo > -0.3 && hi > 6.5) return { level: 'info', text: t('Only every other bump: one half of the bridge works. Check the other pair of diodes: each AC corner needs one diode going to + and one coming from −.', 'Jen každý druhý hrbolek: funguje jen polovina můstku. Zkontroluj druhý pár diod: z každého střídavého rohu musí vést jedna dioda k + a jedna do něj přicházet od −.') };
    if (isSwing(tr)) return { level: 'info', text: t('R1 still sees raw AC: it hangs straight on the source. Between the AC and R1 there must be the bridge.', 'R1 pořád vidí čisté střídavé napětí: visí přímo na zdroji. Mezi střídavým zdrojem a R1 musí být můstek.') };
    return { level: 'info', text: t('Each rail feeds a corner: one diode from it to the + corner (band towards +), one from the − corner to it (band towards the rail).', 'Každá lišta napájí jeden roh: z něj jedna dioda k rohu + (proužkem k +) a jedna z rohu − do něj (proužkem k liště).') };
  },
};

const swapped = (b: Battery): Battery => ({ ...b, plus: b.minus, minus: b.plus });
const isReversed = (ctx: GoalCtx): boolean => ctx.circuit.battery.plus !== BATTERY.plus;
/** An LED that glows safely whichever way round the battery is connected. */
function litBothWays(ctx: GoalCtx): boolean {
  if (diodes(ctx.circuit).length < 2) return false;
  const other = simulate({ ...ctx.circuit, battery: swapped(ctx.circuit.battery) });
  return leds(ctx.circuit).some((l) => ctx.sim.led.get(l.id) === 'lit' && other.led.get(l.id) === 'lit');
}

export const BR_POLARITY: ChallengeDef = {
  id: 'br-polarity',
  title: t('Either way round', 'Jakkoli otočená'),
  brief: t('Put a diode bridge in front of the LED, so it lights whichever way round the battery is connected. Use “Swap battery” above the board to try both ways.', 'Předřaď LED diodový můstek, aby svítila, ať je baterie připojená jakkoli. Tlačítkem „Prohodit baterii“ nad deskou vyzkoušej obě možnosti.'),
  success: t('The bridge sorts the polarity out: whatever comes in, + always reaches the LED’s anode. Many devices protect themselves from a backwards battery like this, at the cost of 1.4 V.', 'Můstek polaritu srovná: ať přijde cokoli, + vždy dorazí na anodu LED. Spousta přístrojů se takhle chrání před obráceně vloženou baterií, za cenu 1.4 V.'),
  battery: BATTERY,
  reversible: true,
  toolbox: [{ kind: 'diode' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'both', label: t('The same LED glows with the battery either way round', 'Stejná LED svítí při obou zapojeních baterie'), met: litBothWays },
    { id: 'fwd', label: t('See it glow the normal way', 'Podívej se, jak svítí při normálním zapojení'), latch: true, met: (ctx) => litBothWays(ctx) && !isReversed(ctx) },
    { id: 'rev', label: t('Swap the battery: still glowing', 'Prohoď baterii: pořád svítí'), latch: true, met: (ctx) => litBothWays(ctx) && isReversed(ctx) },
    noBurnt,
  ],
  knowledge: [BRIDGE_CARD, DIODE_CARD],
  hint(ctx) {
    const d = diodeHint(ctx) ?? troubleHint(ctx);
    if (d) return d;
    if (litBothWays(ctx)) return { level: 'good', text: `${t('Lit either way.', 'Svítí při obou zapojeních.')} ${isReversed(ctx) ? t('Battery reversed: the other two diodes conduct now.', 'Baterie je obráceně: teď vedou druhé dvě diody.') : t('Press “Swap battery” and watch.', 'Stiskni „Prohodit baterii“ a sleduj.')}` };
    if (ledSafe(ctx)) return { level: 'info', text: t('It glows this way round. Press “Swap battery”: does it still? The bridge needs all four diodes.', 'Takhle svítí. Stiskni „Prohodit baterii“: svítí pořád? Můstek potřebuje všechny čtyři diody.') };
    if (diodes(ctx.circuit).length < 4) return { level: 'info', text: t('Build a bridge of four diodes: the rails go to the two AC corners, the LED and its resistor between the + corner (two bands) and the − corner.', 'Postav můstek ze čtyř diod: lišty vedou do dvou střídavých rohů, LED s rezistorem mezi roh + (dva proužky) a roh −.') };
    return circuitHint(ctx);
  },
};

// ====================================================================== Flyback

const FLYBACK_CARD: KnowledgeCard = {
  title: t('The coil’s kick', 'Kopanec cívky'),
  wiki: 'Inductive_kickback',
  html: t('<p>A coil stores energy in its magnetic field and fights any change of its current. Cut the current off and, for a split second, the coil keeps pushing it: through anything, at any voltage. Hundreds of volts arc across the opening contact.</p><p>That spark eats button contacts and kills transistors.</p>', '<p>Cívka ukládá energii do svého magnetického pole a brání se jakékoli změně svého proudu. Přeruš proud a cívka ho ještě zlomek sekundy tlačí dál: čímkoli, při jakémkoli napětí. Na rozpínajícím kontaktu přeskočí jiskra o stovkách voltů.</p><p>Ta jiskra užírá kontakty tlačítek a zabíjí tranzistory.</p>'),
};
const FLYBACK_DIODE_CARD: KnowledgeCard = {
  title: t('The flyback diode', 'Nulová (ochranná) dioda'),
  wiki: 'Flyback_diode',
  html: t('<p>A diode across the coil, <b>band towards +</b>. While the coil is powered, it is reversed and does nothing. When the supply is cut, the coil’s current simply circles through it and dies away at under a volt.</p><p>Backwards, it shorts the supply the moment you press the button.</p>', '<p>Dioda paralelně k cívce, <b>proužkem k +</b>. Dokud je cívka napájená, je dioda v závěrném směru a nic nedělá. Když se napájení přeruší, proud cívky jí prostě krouží dokola a vyhasne při napětí pod jeden volt.</p><p>Obráceně zapojená zkratuje napájení ve chvíli, kdy stiskneš tlačítko.</p>'),
};
const FB_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'b1', kind: 'button', label: 'PB1', legs: ['g5', 'g8'], closed: false },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['h8', 'h10'], color: '#2856C4' },
  { id: 'k1', kind: 'relay', label: 'K1', legs: ['f10', 'f13'] },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j11', 'bn11'], color: '#1F1F1F' },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['j12', 'bp12'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h13', 'h18'], ohms: 470 },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['g18', 'g19'] },
  { id: 'w5', kind: 'wire', label: 'W5', legs: ['j19', 'bn19'], color: '#1F1F1F' },
];
/** A working diode across the relay's coil, band on the + side (pin 1, fed by the button). */
function flybackFitted(ctx: GoalCtx): boolean {
  const relay = relaysOn(ctx.circuit)[0];
  const pins = relay && rgbPins(relay.legs);
  if (!pins) return false;
  const nl = ctx.sim.netlist;
  return diodes(ctx.circuit).some((d) => nl.netOfHole(d.legs[1]) === nl.netOfHole(pins[0]) && nl.netOfHole(d.legs[0]) === nl.netOfHole(pins[1]));
}

export const FB_KICK: ChallengeDef = {
  id: 'fb-kick',
  title: t('Catch the kick', 'Chyť kopanec'),
  brief: t('The scope watches the relay coil and waits for one event. Press PB1 and let go: catch the coil’s kick. Then fit a 1N4001 across the coil, band towards +, and catch the release again. The relay must still click in.', 'Osciloskop hlídá cívku relé a čeká na jednu událost. Stiskni PB1 a pusť: zachyť kopanec cívky. Pak dej paralelně k cívce diodu 1N4001, proužkem k +, a zachyť puštění znovu. Relé musí pořád sepnout.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Flyback', 'Ochranná dioda'),
    body: t('Coils hate sudden change. Switch a relay off and its coil kicks back with hundreds of volts for a split second. Fast enough to miss with a meter, but a scope in single-shot mode catches it.', 'Cívky nesnášejí náhlé změny. Vypni relé a jeho cívka na zlomek sekundy kopne zpátky stovkami voltů. Tak rychle, že to multimetr přehlédne, ale osciloskop v režimu jednorázového záznamu to zachytí.'),
    tools: [t('Scope in single-shot mode', 'Osciloskop v režimu jednorázového záznamu'), t('Diode 1N4001', 'Dioda 1N4001')],
    knowledge: [t('Why coils kick', 'Proč cívky kopou'), t('The flyback diode', 'Nulová (ochranná) dioda'), t('Single-shot capture', 'Jednorázový záznam')],
  },
  success: t('Without the diode, the coil’s current had nowhere to go and the voltage shot up until the contact arced. With it, the current circles through the diode and fades away in a fraction of a millisecond, at under a volt. Every relay driver has one.', 'Bez diody neměl proud cívky kam téct a napětí vyletělo, až na kontaktu přeskočila jiskra. S diodou proud krouží přes ni a vyhasne za zlomek milisekundy, při napětí pod jeden volt. Má ji každý budič relé.'),
  battery: BATTERY,
  initial: FB_PARTS,
  meter: true,
  instrument: 'scope',
  scopeSingle: true,
  meterStart: { mode: 'V', red: { hole: 'i10' }, black: { hole: 'i11' } },
  toolbox: [{ kind: 'diode' }],
  goals: [
    { id: 'kick', label: t('Press and release PB1: the scope catches a kick of hundreds of volts', 'Stiskni a pusť PB1: osciloskop zachytí kopanec o stovkách voltů'), latch: true, met: (ctx) => Math.abs(ctx.capture?.kick ?? 0) > 50 },
    {
      id: 'tamed',
      label: t('With a flyback diode: the next release kicks less than 2 V', 'S ochrannou diodou: další puštění kopne méně než 2 V'),
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('kick') && ctx.capture && Math.abs(ctx.capture.kick) < 2 && flybackFitted(ctx)),
    },
    {
      id: 'clicks',
      label: t('With the diode fitted, the relay still pulls in', 'S osazenou diodou relé pořád sepne'),
      latch: true,
      met: (ctx) => flybackFitted(ctx) && buttonsHeld(ctx.circuit) && relaysOn(ctx.circuit).some((r) => relayClosed(ctx, r)),
    },
  ],
  knowledge: [FLYBACK_CARD, FLYBACK_DIODE_CARD, SCOPE_CARD],
  hint(ctx) {
    const d = diodeHint(ctx);
    if (d) {
      return ctx.sim.newlyBurnt.some((id) => ctx.circuit.parts.find((p) => p.id === id)?.kind === 'diode')
        ? { level: 'bad', text: t('Pop! The diode was in backwards: band towards −, it shorted the coil’s supply the moment the button closed. Remove it and fit a fresh one, band to the button’s side.', 'Puf! Dioda byla zapojená obráceně: proužkem k − zkratovala napájení cívky ve chvíli, kdy tlačítko sepnulo. Odstraň ji a dej novou, proužkem na stranu tlačítka.') }
        : d;
    }
    const burnt = ctx.circuit.parts.find((p) => p.burnt);
    if (burnt) return { level: 'warn', text: t(`${burnt.label} is burnt out. Remove it (select it, Delete) and fit a fresh one.`, `${burnt.label} je spálená. Odstraň ji (vyber ji, Smazat) a dej novou.`) };
    const c = ctx.capture;
    const l = ctx.latched ?? new Set<string>();
    if (!c) return { level: 'info', text: t('Hold PB1 (the relay clicks in), then let go and look at the scope.', 'Podrž PB1 (relé cvakne), pak pusť a podívej se na osciloskop.') };
    if (Math.abs(c.kick) > 50) {
      return l.has('tamed')
        ? { level: 'info', text: t(`${signed(c.kick, 0)} V again: the diode is missing.`, `Zase ${signed(c.kick, 0)} V: chybí dioda.`) }
        : { level: 'good', text: t(`Caught: ${signed(c.kick, 0)} V, from a 9 V circuit! Now fit a diode across the coil (columns 8 to 11 work): band on the button’s side.`, `Chyceno: ${signed(c.kick, 0)} V, a to z 9V obvodu! Teď dej paralelně k cívce diodu (fungují sloupce 8 až 11): proužkem na stranu tlačítka.`) };
    }
    if (flybackFitted(ctx)) return { level: 'good', text: t(`Kick tamed: ${signed(c.kick, 2)} V. The coil’s current fades through the diode in about ${c.tauMs.toFixed(2)} ms.`, `Kopanec zkrocen: ${signed(c.kick, 2)} V. Proud cívky vyhasne přes diodu asi za ${c.tauMs.toFixed(2)} ms.`) };
    return { level: 'info', text: t('Press and release PB1 to catch another.', 'Stiskni a pusť PB1 a zachyť další.') };
  },
};


// ====================================================================== Transistors: motor driver

const motors = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'motor' && !p.burnt);
const motorAmps = (sim: SimResult, m: Part): number => Math.abs(sim.current.get(m.id) ?? 0);
/** A motor running at full speed with its current going through a transistor's collector. */
function drivenMotor(sim: SimResult, c: Circuit): { m: Part; q: Part; ts: TransistorState } | null {
  for (const m of motors(c)) {
    const i = motorAmps(sim, m);
    if (motorSpeed(i) < 0.9) continue;
    for (const q of transistors(c)) {
      const ts = sim.transistors.get(q.id);
      if (ts && ts.ic >= i * 0.9) return { m, q, ts };
    }
  }
  return null;
}
/** The circuit simulated with every push button held (true) or released (false). */
function withButtons(ctx: GoalCtx, closed: boolean): { sim: SimResult; circuit: Circuit } {
  const circuit = { ...ctx.circuit, parts: ctx.circuit.parts.map((p) => (p.kind === 'button' ? { ...p, closed } : p)) };
  return { sim: simulate(circuit), circuit };
}
/** Held, a button makes the transistor run the motor; released, the motor stands still. */
function motorObeys(ctx: GoalCtx): boolean {
  if (!ctx.circuit.parts.some((p) => p.kind === 'button')) return false;
  const held = withButtons(ctx, true);
  if (!drivenMotor(held.sim, held.circuit)) return false;
  const free = withButtons(ctx, false);
  return motors(ctx.circuit).every((m) => motorSpeed(free.sim.current.get(m.id) ?? 0) === 0);
}
/** A working diode across a motor, band on its + lead (legs[0], the side fed from +). */
function flybackOnMotor(ctx: GoalCtx): boolean {
  const nl = ctx.sim.netlist;
  return motors(ctx.circuit).some((m) => diodes(ctx.circuit).some((d) => nl.netOfHole(d.legs[1]) === nl.netOfHole(m.legs[0]) && nl.netOfHole(d.legs[0]) === nl.netOfHole(m.legs[1])));
}

const MOTOR_CARD: KnowledgeCard = {
  title: t('The DC motor', 'Stejnosměrný motor'),
  wiki: 'Brushed_DC_electric_motor',
  html: t('<p>Inside the can: magnets, and a coil on the shaft. Current through the coil pushes against the magnets and the shaft turns. Swap its leads and it turns the other way.</p><p>This one takes about <b>150 mA</b> at 9 V: ten LEDs’ worth, and far more than a microcontroller pin (about 20 mA) can give. The red dot marks the lead that goes to +.</p>', '<p>Uvnitř plechovky jsou magnety a cívka na hřídeli. Proud cívkou se opírá o magnety a hřídel se točí. Prohoď vývody a točí se opačně.</p><p>Tenhle si vezme asi <b>150 mA</b> při 9 V: jako deset LED a mnohem víc, než dá pin mikrokontroléru (asi 20 mA). Červená tečka značí vývod, který patří k +.</p>'),
};
const MOTOR_BASE_CARD: KnowledgeCard = {
  title: t('How much base current', 'Kolik proudu do báze'),
  wiki: 'Bipolar_junction_transistor#Saturation',
  html: t('<p>The transistor passes at most β times its base current. For 150 mA, with β ≈ 150, that is at least <b>1 mA</b>. To be sure it is fully on, give it five to ten times as much:</p><p class="formula">R<sub>B</sub> = (9 V − 0.7 V) / I<sub>B</sub></p><p>Too little and it stays half on: the motor crawls and the transistor heats up. Far too much (over 50 mA) and the base burns out.</p>', '<p>Tranzistor pustí nanejvýš β‑násobek proudu báze. Pro 150 mA při β ≈ 150 je to aspoň <b>1 mA</b>. Aby byl jistě úplně sepnutý, dej mu pět až desetkrát víc:</p><p class="formula">R<sub>B</sub> = (9 V − 0.7 V) / I<sub>B</sub></p><p>Málo a zůstane napůl otevřený: motor se ploužá a tranzistor se hřeje. Příliš moc (přes 50 mA) a báze se spálí.</p>'),
};
const MOTOR_KICK_CARD: KnowledgeCard = {
  title: t('A motor is a coil too', 'Motor je taky cívka'),
  wiki: 'Inductive_kickback',
  html: t('<p>The motor’s winding stores energy like any coil. When the transistor switches off, that current suddenly has nowhere to go, and the collector shoots up to hundreds of volts.</p><p>A 2N3904 stands only <b>40 V</b> from collector to emitter. Every switch-off would punch through it: this is how unprotected motor drivers die.</p>', '<p>Vinutí motoru ukládá energii jako každá cívka. Když tranzistor vypne, ten proud najednou nemá kam téct a kolektor vyletí na stovky voltů.</p><p>2N3904 snese mezi kolektorem a emitorem jen <b>40 V</b>. Každé vypnutí by ho prorazilo: takhle umírají budiče motorů bez ochrany.</p>'),
};

/** Shared motor feedback: smoke first, then missing parts. */
function motorHint(ctx: GoalCtx): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  if (!motors(ctx.circuit).length) return { level: 'info', text: t('Put the motor on the board. Its red dot marks the lead that goes to +.', 'Polož motor na desku. Červená tečka značí vývod, který patří k +.') };
  const q = transistors(ctx.circuit)[0];
  if (!q) return { level: 'info', text: t('Put the transistor on the board. With the flat face towards you its pins are E, B, C.', 'Polož tranzistor na desku. Plochou stranou k tobě má vývody E, B, C.') };
  if (tState(ctx, q)?.region === 'reversed') return { level: 'warn', text: t(`${q.label} is in backwards: emitter and collector are swapped. Select it and press Flip.`, `${q.label} je zapojený obráceně: emitor a kolektor jsou prohozené. Vyber ho a stiskni Otočit.`) };
  // The motor between the emitter and −: an emitter follower, which can never switch fully on.
  const pins = npnPins(q.legs);
  const nl = ctx.sim.netlist;
  if (pins && nl.netOfHole(pins[0]) !== nl.minus && motors(ctx.circuit).some((m) => m.legs.some((h) => nl.netOfHole(h) === nl.netOfHole(pins[0])))) {
    return { level: 'warn', text: t(`The motor hangs on ${q.label}’s emitter, on the + side. That way the emitter always stays 0.7 V below the base, so the transistor can never switch fully on. An NPN goes on the − side: + → motor → collector (C), emitter (E) straight to −.`, `Motor visí na emitoru ${q.label}, na straně +. Takhle zůstane emitor vždy o 0.7 V pod bází, takže tranzistor nikdy úplně nesepne. NPN patří na stranu −: + → motor → kolektor (C), emitor (E) rovnou na −.`) };
  }
  return null;
}

export const MD_DRIVE: ChallengeDef = {
  id: 'md-drive',
  title: t('Too hungry for a button', 'Moc hladový na tlačítko'),
  brief: t('Let a transistor run the motor: + → motor → collector, emitter → −. The push button only feeds the base, through a resistor. Pick the resistor so the transistor is fully on, and the motor runs at full speed only while the button is held.', 'Nech motor spínat tranzistorem: + → motor → kolektor, emitor → −. Tlačítko jen napájí bázi, přes rezistor. Vyber rezistor tak, aby byl tranzistor úplně sepnutý a motor běžel naplno, jen dokud držíš tlačítko.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Motor Driver', 'Budič motoru'),
    body: t('An LED sips 15 mA; a small motor gulps ten times as much, more than a button signal or a chip’s pin should ever carry. A transistor takes the load, and the signal only feeds its base. But the motor has a nasty trick, too.', 'LED usrkává 15 mA; malý motor hltá desetkrát víc, víc, než by měl kdy nést signál z tlačítka nebo pin čipu. Zátěž převezme tranzistor a signál jen napájí jeho bázi. Jenže motor má v rukávu i ošklivý trik.'),
    tools: [t('DC motor 9 V', 'Motor 9 V'), t('NPN transistor (2N3904)', 'Tranzistor NPN (2N3904)'), t('Resistors: 100 Ω to 100 kΩ', 'Rezistory: 100 Ω až 100 kΩ'), t('Diode 1N4001', 'Dioda 1N4001')],
    knowledge: [t('The DC motor', 'Stejnosměrný motor'), t('How much base current', 'Kolik proudu do báze'), t('A motor is a coil too', 'Motor je taky cívka'), t('The flyback diode', 'Nulová (ochranná) dioda')],
  },
  success: t('About 8 mA through the button switches 150 mA through the motor, and the transistor is fully on, so it barely warms. The 10 kΩ that was plenty for an LED leaves it half on here: the load decides how much base current is enough.', 'Asi 8 mA přes tlačítko spíná 150 mA přes motor a tranzistor je úplně sepnutý, takže se skoro nehřeje. 10 kΩ, které na LED bohatě stačilo, ho tady nechá napůl otevřený: kolik proudu do báze stačí, rozhoduje zátěž.'),
  battery: BATTERY,
  toolbox: [{ kind: 'motor' }, { kind: 'npn' }, { kind: 'button' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 100000 }],
  goals: [
    { id: 'runs', label: t('Hold the button: the motor runs at full speed, its current through the transistor', 'Drž tlačítko: motor běží naplno a jeho proud teče tranzistorem'), latch: true, met: (ctx) => buttonsHeld(ctx.circuit) && Boolean(drivenMotor(ctx.sim, ctx.circuit)) },
    {
      id: 'full',
      label: t('The transistor fully on (saturated) while the motor runs', 'Tranzistor úplně sepnutý (v saturaci), když motor běží'),
      met: (ctx) => {
        const held = withButtons(ctx, true);
        return drivenMotor(held.sim, held.circuit)?.ts.region === 'saturated';
      },
    },
    {
      id: 'trickle',
      label: t('The button carries under 10 mA, only the base current', 'Tlačítkem teče pod 10 mA, jen proud báze'),
      met: (ctx) => {
        const held = withButtons(ctx, true);
        const d = drivenMotor(held.sim, held.circuit);
        return Boolean(d && d.ts.ib < 0.01 && held.circuit.parts.every((p) => p.kind !== 'button' || Math.abs(held.sim.current.get(p.id) ?? 0) < 0.01));
      },
    },
    { id: 'stops', label: t('Let go: the motor stops', 'Pusť: motor se zastaví'), met: motorObeys },
    noBurnt,
  ],
  knowledge: [MOTOR_CARD, MOTOR_BASE_CARD, SATURATION_CARD, NPN_PINS_CARD],
  hint(ctx) {
    const h = motorHint(ctx);
    if (h) return h;
    const m = motors(ctx.circuit)[0];
    const q = transistors(ctx.circuit)[0];
    const ts = tState(ctx, q)!;
    const i = motorAmps(ctx.sim, m);
    const viaQ = ts.ic >= i * 0.9;
    if (motorSpeed(i) > 0 && !viaQ) {
      return { level: 'warn', text: t(`The motor runs, but its ${formatAmps(i)} does not go through the transistor. Wire + → motor → collector (C), emitter (E) → −, and let the button feed only the base.`, `Motor běží, ale jeho ${formatAmps(i)} neteče tranzistorem. Zapoj + → motor → kolektor (C), emitor (E) → − a tlačítkem napájej jen bázi.`) };
    }
    if (!buttonsHeld(ctx.circuit)) {
      if (motorSpeed(i) > 0) return { level: 'warn', text: t('The motor runs without the button: the base gets current some other way. Only the button should feed it.', 'Motor běží i bez tlačítka: báze dostává proud jinudy. Napájet ji má jen tlačítko.') };
      return { level: 'info', text: t('Build + → motor (red dot to +) → C and E → −, then + → button → resistor → B. Hold the button to test.', 'Postav + → motor (červenou tečkou k +) → C a E → −, pak + → tlačítko → rezistor → B. Na zkoušku podrž tlačítko.') };
    }
    if (ts.ib < 1e-6) return { level: 'info', text: t('The button is held, but no current reaches the base. Wire + → button → resistor → base (B, the middle pin).', 'Tlačítko držíš, ale do báze neteče žádný proud. Zapoj + → tlačítko → rezistor → báze (B, prostřední vývod).') };
    if (ts.ib >= 0.01) return { level: 'warn', text: t(`${formatAmps(ts.ib)} into the base, all of it through the button: more than needed. A bigger base resistor.`, `${formatAmps(ts.ib)} do báze, a všechno přes tlačítko: víc, než je potřeba. Větší rezistor v bázi.`) };
    if (ts.ic < MOTOR.startA) return { level: 'info', text: t(`Base current flows, but the motor stands: ${formatAmps(ts.ic)} is too little to turn it. Is the motor between + and the collector? Or the base resistor is far too big.`, `Proud báze teče, ale motor stojí: ${formatAmps(ts.ic)} je na roztočení málo. Je motor mezi + a kolektorem? Nebo je rezistor v bázi příliš velký.`) };
    if (ts.region === 'saturated') return { level: 'good', text: t(`${formatAmps(ts.ib)} into the base runs the motor at ${formatAmps(ts.ic)}; C–E only ${ts.vce.toFixed(2)} V. Fully on.`, `${formatAmps(ts.ib)} do báze roztočí motor na ${formatAmps(ts.ic)}; na C–E jen ${ts.vce.toFixed(2)} V. Úplně sepnutý.`) };
    return {
      level: 'warn',
      text: t(`${formatAmps(ts.ib)} into the base × 150 = ${formatAmps(ts.ic)}, but the motor wants 150 mA. The transistor stays half on: ${ts.vce.toFixed(1)} V across it, ${formatWatts(ts.power)} of heat. More base current: a smaller resistor.`, `${formatAmps(ts.ib)} do báze × 150 = ${formatAmps(ts.ic)}, ale motor chce 150 mA. Tranzistor zůstane napůl otevřený: ${ts.vce.toFixed(1)} V na něm, ${formatWatts(ts.power)} tepla. Víc proudu do báze: menší rezistor.`),
    };
  },
};

/** The motor driver from MD_DRIVE, built: PB1 → 1 kΩ → base; + → motor M1 → collector; emitter → −. */
const MD_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'b1', kind: 'button', label: 'PB1', legs: ['g5', 'g8'], closed: false },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h8', 'h12'], ohms: 1000 },
  { id: 'q1', kind: 'npn', label: 'Q1', legs: ['f11', 'f13'] },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j11', 'bn11'], color: '#1F1F1F' },
  { id: 'm1', kind: 'motor', label: 'M1', legs: ['g16', 'g13'] },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j16', 'bp16'], color: '#C9281C' },
];

export const MD_KICK: ChallengeDef = {
  id: 'md-kick',
  title: t('Save the transistor', 'Zachraň tranzistor'),
  brief: t('The motor driver is built, and the scope watches the transistor: red probe on the collector, black on the emitter, waiting for one event. Hold PB1, let go, and catch what the motor does to the transistor. Then fit a 1N4001 across the motor, band towards +, and catch the switch-off again. The motor must still run.', 'Budič motoru je postavený a osciloskop hlídá tranzistor: červená sonda na kolektoru, černá na emitoru, čeká na jednu událost. Podrž PB1, pusť a zachyť, co motor provede tranzistoru. Pak dej paralelně k motoru diodu 1N4001, proužkem k +, a zachyť vypnutí znovu. Motor musí pořád běžet.'),
  success: t('Without the diode, the motor’s winding drove the collector to hundreds of volts, far past the 40 V a 2N3904 stands. With it, the current circles through the diode and the motor, and the collector stays under 10 V. Every motor, relay and solenoid driver has this diode.', 'Bez diody vyhnalo vinutí motoru kolektor na stovky voltů, daleko přes 40 V, které 2N3904 snese. S diodou proud krouží přes diodu a motor a kolektor zůstane pod 10 V. Tuhle diodu má každý budič motoru, relé i elektromagnetu.'),
  battery: BATTERY,
  initial: MD_PARTS,
  meter: true,
  instrument: 'scope',
  scopeSingle: true,
  meterStart: { mode: 'V', red: { hole: 'j13' }, black: { hole: 'i11' } },
  toolbox: [{ kind: 'diode' }],
  goals: [
    { id: 'kick', label: t('Hold and release PB1: the scope catches the collector leaping to hundreds of volts', 'Podrž a pusť PB1: osciloskop zachytí, jak kolektor vyskočí na stovky voltů'), latch: true, met: (ctx) => Math.abs(ctx.capture?.kick ?? 0) > 50 },
    {
      id: 'tamed',
      label: t('With a flyback diode across the motor: the next switch-off stays under 12 V', 'S ochrannou diodou na motoru: další vypnutí zůstane pod 12 V'),
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('kick') && ctx.capture && Math.abs(ctx.capture.kick) < 12 && flybackOnMotor(ctx)),
    },
    { id: 'runs', label: t('With the diode fitted, the motor still runs at full speed', 'S osazenou diodou motor pořád běží naplno'), latch: true, met: (ctx) => flybackOnMotor(ctx) && buttonsHeld(ctx.circuit) && Boolean(drivenMotor(ctx.sim, ctx.circuit)) },
  ],
  knowledge: [MOTOR_KICK_CARD, FLYBACK_DIODE_CARD, SCOPE_CARD],
  hint(ctx) {
    const q = ctx.circuit.parts.find((p) => p.kind === 'npn' && p.burnt);
    if (q) {
      return {
        level: ctx.sim.newlyBurnt.includes(q.id) ? 'bad' : 'warn',
        text: t(`Pop! ${q.label} burned out: a diode with its band on the collector side shorts the motor, and when ${q.label} switched on it took the whole battery current. Press Reset for a fresh one, and fit the diode band towards +.`, `Puk! ${q.label} se spálil: dioda s proužkem na straně kolektoru zkratuje motor, a když ${q.label} sepnul, vzal na sebe celý proud z baterie. Stiskni Obnovit pro nový a diodu dej proužkem k +.`),
      };
    }
    const d = diodeHint(ctx);
    if (d) return d;
    const h = motorHint(ctx);
    if (h) return h;
    const c = ctx.capture;
    const l = ctx.latched ?? new Set<string>();
    if (!c) return { level: 'info', text: t('Hold PB1 (the motor spins up), then let go and look at the scope.', 'Podrž PB1 (motor se roztočí), pak pusť a podívej se na osciloskop.') };
    if (Math.abs(c.kick) > 50) {
      return l.has('tamed')
        ? { level: 'info', text: t(`${signed(c.kick, 0)} V again: the diode is missing.`, `Zase ${signed(c.kick, 0)} V: chybí dioda.`) }
        : { level: 'good', text: t(`Caught: the collector leapt to ${signed(c.kick, 0)} V from a 9 V battery. A real 2N3904 would be dead (40 V at most). Fit a diode across the motor (columns 13 and 16): band on the + side.`, `Chyceno: kolektor vyskočil na ${signed(c.kick, 0)} V z 9V baterie. Skutečný 2N3904 by byl mrtvý (nanejvýš 40 V). Dej paralelně k motoru diodu (sloupce 13 a 16): proužkem na stranu +.`) };
    }
    if (flybackOnMotor(ctx)) return { level: 'good', text: t(`Kick tamed: the collector only reaches ${signed(c.kick, 1)} V, a diode drop above the battery. The motor’s current fades through the diode in about ${c.tauMs.toFixed(2)} ms.`, `Kopanec zkrocen: kolektor dosáhne jen ${signed(c.kick, 1)} V, o úbytek na diodě nad baterií. Proud motoru vyhasne přes diodu asi za ${c.tauMs.toFixed(2)} ms.`) };
    return { level: 'info', text: t('Hold and release PB1 to catch another.', 'Podrž a pusť PB1 a zachyť další.') };
  },
};

// ====================================================================== PNP transistors

const pnps = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'pnp' && !p.burnt);
/** A transistor's pins (emitter, base, collector) as nets, or null when it is not on the board properly. */
function bjtNets(ctx: GoalCtx, q: Part): { e: string; b: string; c: string } | null {
  const pins = npnPins(q.legs);
  if (!pins) return null;
  const nl = ctx.sim.netlist;
  return { e: nl.netOfHole(pins[0]), b: nl.netOfHole(pins[1]), c: nl.netOfHole(pins[2]) };
}
/** A PNP that carries a lit LED's current out of its collector. */
const ledThroughPnp = (ctx: GoalCtx): boolean => ledSafe(ctx) && pnps(ctx.circuit).some((q) => (tState(ctx, q)?.ic ?? 0) >= LED_MODEL.litA * 0.9);
/** The probes on these two nets: red on the first, black on the second. */
function probesOnNets(ctx: GoalCtx, red: string, black: string): boolean {
  const r = ctx.reading;
  return Boolean(r && r.redNet === red && r.blackNet === black && red !== black);
}
/** The circuit simulated with every push button held (true) or released (false), any kind of transistor. */
const simButtons = (ctx: GoalCtx, closed: boolean): { sim: SimResult; circuit: Circuit } => withButtons(ctx, closed);

const PNP_CARD: KnowledgeCard = {
  title: t('The PNP transistor', 'Tranzistor PNP'),
  wiki: 'Bipolar_junction_transistor#PNP',
  html: t('<p>The NPN’s mirror image. Its <b>emitter</b> goes to <b>+</b>, and it switches on when current flows <b>out of</b> its base: pull the base about 0.7 V <b>below</b> the emitter.</p><p>Then a current β times bigger flows from the emitter out of the <b>collector</b>, into the load and on to −. In the symbol the emitter’s arrow points <b>in</b>.</p>', '<p>Zrcadlový obraz NPN. Jeho <b>emitor</b> jde na <b>+</b> a sepne, když proud teče <b>ven z</b> báze: stáhni bázi asi o 0.7 V <b>pod</b> emitor.</p><p>Pak z emitoru přes <b>kolektor</b> teče β‑krát větší proud do zátěže a dál na −. Ve značce šipka emitoru míří <b>dovnitř</b>.</p>'),
};
const PNP_PINS_CARD: KnowledgeCard = {
  title: t('Same case, same pins', 'Stejné pouzdro, stejné vývody'),
  wiki: 'TO-92',
  html: t('<p>This one is a 2N3906, the 2N3904’s complementary twin. Same TO-92 case, same pins: with the flat face towards you, <b>E B C</b>, left to right.</p><p>Only the type printed on its face tells them apart, so read it before you plug one in.</p>', '<p>Tohle je 2N3906, komplementární dvojče 2N3904. Stejné pouzdro TO-92, stejné vývody: plochou stranou k tobě <b>E B C</b>, zleva doprava.</p><p>Rozezná je jen typ natištěný na čele, tak si ho přečti, než ho zastrčíš.</p>'),
};
const PNP_SIGNS_CARD: KnowledgeCard = {
  title: t('Every voltage turned round', 'Všechna napětí obráceně'),
  wiki: 'Bipolar_junction_transistor#Voltage,_current,_and_charge_control',
  html: t('<p>Red probe on the pin, black on the emitter:</p><p><b>NPN</b> on: base +0.7 V, collector a little above 0 V.<br><b>PNP</b> on: base −0.7 V, collector a little below 0 V.</p><p>Same transistor physics, every sign flipped. A datasheet writes V<sub>EB</sub> and V<sub>EC</sub> for a PNP so the numbers come out positive.</p>', '<p>Červený hrot na vývod, černý na emitor:</p><p><b>NPN</b> sepnutý: báze +0.7 V, kolektor kousek nad 0 V.<br><b>PNP</b> sepnutý: báze −0.7 V, kolektor kousek pod 0 V.</p><p>Stejná fyzika tranzistoru, všechna znaménka obráceně. Katalogový list u PNP píše V<sub>EB</sub> a V<sub>EC</sub>, aby čísla vyšla kladná.</p>'),
};
const PULLUP_CARD: KnowledgeCard = {
  title: t('Hold the base at the emitter', 'Drž bázi u emitoru'),
  wiki: 'Pull-up_resistor',
  html: t('<p>When nothing pulls a PNP’s base down, it should sit at the emitter’s voltage, firmly off. Left floating, stray leakage and noise can switch it half on.</p><p>A <b>pull-up</b> resistor from base to emitter (10 kΩ is common) holds it there; whatever drives the base easily overpowers it.</p>', '<p>Když bázi PNP nic nestahuje dolů, má sedět na napětí emitoru, spolehlivě zavřená. Plovoucí bázi může svodový proud nebo rušení napůl otevřít.</p><p>Rezistor <b>pull-up</b> z báze na emitor (běžně 10 kΩ) ji tam drží; cokoli bázi budí, ho snadno přetlačí.</p>'),
};
const HIGH_SIDE_CARD: KnowledgeCard = {
  title: t('Low side or high side', 'Spínání mínusu, nebo plusu'),
  wiki: 'High-side_switch',
  html: t('<p><b>Low side</b>: the switch sits between the load and −. Easy with an NPN, but the load loses its ground while it is off.</p><p><b>High side</b>: the switch sits between + and the load, which keeps its ground. Cars, sensors and anything sharing a ground with other gear wants it.</p><p>An NPN up there is an <b>emitter follower</b>: its emitter stays 0.7 V under its base, so it never switches fully on. A PNP, emitter on +, does.</p>', '<p><b>Spínání mínusu</b>: spínač je mezi zátěží a −. S NPN snadné, ale zátěž přijde, když je vypnutá, o svou zem.</p><p><b>Spínání plusu</b>: spínač je mezi + a zátěží, která si nechá zem. Chtějí ho auta, snímače a všechno, co sdílí zem s dalšími přístroji.</p><p>NPN nahoře je <b>emitorový sledovač</b>: emitor mu zůstane 0.7 V pod bází, takže nikdy úplně nesepne. PNP s emitorem na + ano.</p>'),
};
const PUSH_PULL_CARD: KnowledgeCard = {
  title: t('Push-pull', 'Dvojčinný stupeň'),
  wiki: 'Push–pull_output',
  html: t('<p>An NPN from + and a PNP from −, emitters joined: that is the output. Bases joined too: that is the input.</p><p>Input high: the NPN <b>pushes</b> the output up. Input low: the PNP <b>pulls</b> it down. Only one conducts at a time, and either can drive a hefty current, both ways. Audio amplifiers and motor drivers end in one.</p>', '<p>NPN od + a PNP od −, emitory spojené: to je výstup. Báze taky spojené: to je vstup.</p><p>Vstup nahoře: NPN výstup <b>vytlačí</b> nahoru. Vstup dole: PNP ho <b>stáhne</b> dolů. Vede vždy jen jeden a každý utáhne pořádný proud, oběma směry. Končí jím audiozesilovače i budiče motorů.</p>'),
};
const MIRROR_CARD: KnowledgeCard = {
  title: t('The current mirror', 'Proudové zrcadlo'),
  wiki: 'Current_mirror',
  html: t('<p>Q1 has its base tied to its collector: it sets its own base voltage to whatever lets the reference current through. Q2 shares that base voltage, and an identical transistor at the same voltage passes the <b>same current</b>.</p><p class="formula">I<sub>ref</sub> ≈ (9 V − 0.7 V) / R1</p><p>Q2 copies it into any load, as long as the load leaves Q2 some voltage to work with.</p>', '<p>Q1 má bázi spojenou s kolektorem: nastaví si napětí báze přesně tak, aby propustil referenční proud. Q2 sdílí stejné napětí báze, a stejný tranzistor při stejném napětí pustí <b>stejný proud</b>.</p><p class="formula">I<sub>ref</sub> ≈ (9 V − 0.7 V) / R1</p><p>Q2 ho zkopíruje do libovolné zátěže, pokud mu zátěž nechá nějaké napětí k práci.</p>'),
};

/** Shared PNP feedback: smoke, missing, backwards, the LED lit some other way. */
function pnpHint(ctx: GoalCtx): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  const q = pnps(ctx.circuit)[0];
  if (!q) return { level: 'info', text: t('Put the PNP transistor on the board. With the flat face towards you its pins are E, B, C.', 'Polož tranzistor PNP na desku. Plochou stranou k tobě má vývody E, B, C.') };
  const ts = tState(ctx, q);
  if (ts?.region === 'reversed') return { level: 'warn', text: t(`${q.label} is in backwards: emitter and collector are swapped. Select it and press Flip.`, `${q.label} je zapojený obráceně: emitor a kolektor jsou prohozené. Vyber ho a stiskni Otočit.`) };
  const n = bjtNets(ctx, q);
  if (n && n.c === ctx.sim.netlist.plus) return { level: 'warn', text: t(`${q.label}’s collector is on +. A PNP is the other way up: its emitter (E) goes to +, the load hangs from its collector (C) down to −.`, `Kolektor ${q.label} je na +. PNP je obráceně: emitor (E) patří na +, zátěž visí z kolektoru (C) dolů na −.`) };
  return null;
}

export const PNP_SWITCH: ChallengeDef = {
  id: 'pnp-switch',
  title: t('Upside down', 'Vzhůru nohama'),
  brief: t('Let a PNP switch the LED from the + side: emitter to +, collector → 470 Ω → LED → −. The button pulls the base down to − through 10 kΩ: a trickle flows out of the base, and the LED lights.', 'Nech PNP spínat LED ze strany +: emitor na +, kolektor → 470 Ω → LED → −. Tlačítko stahuje bázi přes 10 kΩ k −: z báze vyteče pramínek a LED se rozsvítí.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('PNP Transistors', 'Tranzistory PNP'),
    body: t('Every NPN has a twin with everything turned round: the PNP. It sits on the + side, and it switches on when its base is pulled down, not up. Together the two make push-pull outputs, high-side switches and current mirrors.', 'Každý NPN má dvojče, které má všechno obráceně: PNP. Sedí na straně + a sepne, když mu bázi stáhneš dolů, ne nahoru. Spolu tvoří dvojčinné výstupy, spínače plusu a proudová zrcadla.'),
    tools: [t('PNP transistor (2N3906)', 'Tranzistor PNP (2N3906)'), t('NPN transistor (2N3904)', 'Tranzistor NPN (2N3904)'), t('Multimeter', 'Multimetr')],
    knowledge: [t('The PNP transistor', 'Tranzistor PNP'), t('Same case, same pins', 'Stejné pouzdro, stejné vývody'), t('Every voltage turned round', 'Všechna napětí obráceně'), t('Hold the base at the emitter', 'Drž bázi u emitoru')],
  },
  success: t('A trickle out of the base switches the LED’s whole current, just like the NPN, only every direction is reversed: the emitter on +, the base pulled down, the load below the collector.', 'Pramínek z báze spíná celý proud LED, stejně jako u NPN, jen každý směr je obráceně: emitor na +, báze stažená dolů, zátěž pod kolektorem.'),
  battery: BATTERY,
  toolbox: [{ kind: 'pnp' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'through', label: t('The LED’s current flows out of the PNP’s collector', 'Proud LED vytéká z kolektoru PNP'), latch: true, met: ledThroughPnp },
    {
      id: 'tiny',
      label: t('Under 1 mA out of the base switches over 10 mA', 'Pod 1 mA z báze sepne přes 10 mA'),
      latch: true,
      met: (ctx) => ledSafe(ctx) && pnps(ctx.circuit).some((q) => { const ts = tState(ctx, q); return Boolean(ts && ts.ib > 1e-6 && ts.ib < 0.001 && ts.ic > 0.01); }),
    },
    {
      id: 'control',
      label: t('LED lit only while the button is held', 'LED svítí, jen dokud držíš tlačítko'),
      met: (ctx) => pnps(ctx.circuit).length > 0 && controls(ctx.circuit).every((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean)),
    },
    noBurnt,
  ],
  knowledge: [PNP_CARD, PNP_PINS_CARD, BASE_R_CARD],
  hint(ctx) {
    const h = pnpHint(ctx);
    if (h) return h;
    const q = pnps(ctx.circuit)[0];
    const ts = tState(ctx, q)!;
    if (buttonsHeld(ctx.circuit)) {
      if (ts.ib < 1e-6) return { level: 'info', text: t('The button is held, but nothing flows out of the base. Wire base (B, the middle pin) → 10 kΩ → button → −.', 'Tlačítko držíš, ale z báze nic neteče. Zapoj bázi (B, prostřední vývod) → 10 kΩ → tlačítko → −.') };
      if (ts.ib >= 0.001) return { level: 'warn', text: t(`${formatAmps(ts.ib)} out of the base: more than needed. Use the 10 kΩ for the base, the 470 Ω for the LED.`, `${formatAmps(ts.ib)} z báze: víc, než je potřeba. K bázi dej 10 kΩ, k LED 470 Ω.`) };
      if (ledSafe(ctx)) return { level: 'good', text: t(`${formatAmps(ts.ib)} out of the base switches ${formatAmps(ts.ic)} into the LED: ${Math.round(ts.ic / ts.ib)} times as much.`, `${formatAmps(ts.ib)} z báze spíná ${formatAmps(ts.ic)} do LED: ${Math.round(ts.ic / ts.ib)}krát víc.`) };
      if (ts.ic < LED_MODEL.litA) return { level: 'info', text: t('The base current flows, but the collector has nowhere to send its current: collector (C) → 470 Ω → LED (+ leg first) → −.', 'Proud báze teče, ale kolektor nemá kam poslat svůj proud: kolektor (C) → 470 Ω → LED (nožičkou + napřed) → −.') };
      return circuitHint(ctx);
    }
    if (ledThroughPnp(ctx)) return { level: 'warn', text: t('The LED is on without the button: the base is pulled down some other way. Only the button should do it.', 'LED svítí i bez tlačítka: bázi stahuje dolů něco jiného. Má to dělat jen tlačítko.') };
    return { level: 'info', text: t('Build + → E, C → 470 Ω → LED → −, then B → 10 kΩ → button → −. Hold the button to test.', 'Postav + → E, C → 470 Ω → LED → −, pak B → 10 kΩ → tlačítko → −. Na zkoušku podrž tlačítko.') };
  },
};

/** A PNP LED switch, on: Q1 E 20, B 21, C 22; base → 10 kΩ → S1 (on) → −; collector → 470 Ω → D1 → −. */
const PNP_VOLTS_PARTS: Part[] = [
  { id: 'q1', kind: 'pnp', label: 'Q1', legs: ['f20', 'f22'] },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j20', 'bp20'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h21', 'h17'], ohms: 10000 },
  { id: 's1', kind: 'switch', label: 'S1', legs: ['g17', 'g15'], closed: true },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j15', 'bn15'], color: '#1F1F1F' },
  { id: 'r2', kind: 'resistor', label: 'R2', legs: ['h22', 'h26'], ohms: 470 },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['g26', 'g27'] },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j27', 'bn27'], color: '#1F1F1F' },
];
/** The probes on a PNP's pin (red) and its emitter (black), the PNP on: the reading. */
function pnpPinReading(ctx: GoalCtx, pin: 'b' | 'c'): number | null {
  if (!vMode(ctx)) return null;
  for (const q of pnps(ctx.circuit)) {
    const n = bjtNets(ctx, q);
    const ts = tState(ctx, q);
    if (n && ts && ts.ic > 0.005 && probesOnNets(ctx, n[pin], n.e)) return ctx.reading?.value ?? null;
  }
  return null;
}

export const PNP_VOLTS: ChallengeDef = {
  id: 'pnp-volts',
  title: t('Every sign flipped', 'Všechna znaménka obráceně'),
  brief: t('Q1 switches D1 on. Measure it the way you would an NPN, black probe on the emitter (E): first red on the base (B), then red on the collector (C). Then measure where the base sits above −.', 'Q1 spíná D1. Změř ho, jako bys měřil NPN, černý hrot na emitoru (E): nejdřív červený na bázi (B), pak červený na kolektor (C). Pak změř, jak vysoko nad − báze sedí.'),
  success: t('Base −0.7 V, collector a hair below 0 V: the NPN’s numbers with every sign flipped. And the base sits at about 8.3 V, not 0.7 V: a PNP is switched relative to + (its emitter), not relative to −.', 'Báze −0.7 V, kolektor kousek pod 0 V: čísla NPN se všemi znaménky obráceně. A báze sedí asi na 8.3 V, ne na 0.7 V: PNP se spíná vůči + (svému emitoru), ne vůči −.'),
  battery: BATTERY,
  initial: PNP_VOLTS_PARTS,
  meter: true,
  toolbox: [],
  goals: [
    { id: 'vbe', label: t('Red on B, black on E: about −0.7 V', 'Červený na B, černý na E: asi −0.7 V'), latch: true, met: (ctx) => { const v = pnpPinReading(ctx, 'b'); return v !== null && v < -0.55 && v > -0.9; } },
    { id: 'vce', label: t('Red on C, black on E: just under 0 V (saturated)', 'Červený na C, černý na E: těsně pod 0 V (saturace)'), latch: true, met: (ctx) => { const v = pnpPinReading(ctx, 'c'); return v !== null && v < 0 && v > -0.3; } },
    {
      id: 'vbase',
      label: t('Red on B, black on −: where the base really sits', 'Červený na B, černý na −: kde báze doopravdy sedí'),
      latch: true,
      met: (ctx) => vMode(ctx) && pnps(ctx.circuit).some((q) => { const n = bjtNets(ctx, q); return Boolean(n && (tState(ctx, q)?.ic ?? 0) > 0.005 && probesOnNets(ctx, n.b, ctx.sim.netlist.minus)); }),
    },
  ],
  knowledge: [PNP_SIGNS_CARD, PNP_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx) ?? troubleHint(ctx);
    if (trouble) return trouble;
    const q = pnps(ctx.circuit)[0];
    if (!q || (tState(ctx, q)?.ic ?? 0) < 0.005) return { level: 'info', text: t('Keep S1 on: Q1 must be switched on for these measurements.', 'Nech S1 zapnutý: Q1 musí být při měření sepnutý.') };
    if (ctx.meter?.mode !== 'V') return { level: 'info', text: t('Turn the dial to V.', 'Otoč přepínač na V.') };
    const n = bjtNets(ctx, q)!;
    const v = ctx.reading?.value ?? 0;
    const r = ctx.reading;
    if (r?.redNet === n.b && r.blackNet === n.e) return { level: 'good', text: t(`${signed(v, 2)} V: the base sits 0.7 V below the emitter. An NPN’s would be +0.7 V.`, `${signed(v, 2)} V: báze sedí 0.7 V pod emitorem. U NPN by to bylo +0.7 V.`) };
    if (r?.redNet === n.c && r.blackNet === n.e) return { level: 'good', text: t(`${signed(v, 2)} V: emitter and collector almost joined, fully on. An NPN reads the same number, positive.`, `${signed(v, 2)} V: emitor a kolektor skoro spojené, úplně sepnutý. NPN ukáže stejné číslo, kladné.`) };
    if (r?.redNet === n.b && r.blackNet === ctx.sim.netlist.minus) return { level: 'good', text: t(`${signed(v, 2)} V above −: the base is pulled down only to 0.7 V below +. That is all a PNP needs.`, `${signed(v, 2)} V nad −: báze je stažená jen na 0.7 V pod +. Víc PNP nepotřebuje.`) };
    if (r?.blackNet === n.e) return { level: 'info', text: t('Black is on the emitter. Now red on the base (column 21) or the collector (column 22).', 'Černý je na emitoru. Teď červený na bázi (sloupec 21), nebo kolektor (sloupec 22).') };
    return { level: 'info', text: t('Black probe on Q1’s emitter: column 20, or the + rail it is wired to.', 'Černý hrot na emitor Q1: sloupec 20, nebo lišta +, na kterou je připojený.') };
  },
};

/** The NPN–PNP pair: an NPN that carries the PNP's base current, a PNP that feeds a lit LED whose − leg is on −. */
function pairState(sim: SimResult, ctx: GoalCtx): boolean {
  const nl = sim.netlist;
  return pnps(ctx.circuit).some((p) => {
    const ps = sim.transistors.get(p.id);
    const pn = bjtNets(ctx, p);
    if (!ps || !pn || ps.ic < LED_MODEL.litA * 0.9) return false;
    const npnPulls = transistors(ctx.circuit).some((q) => { const qn = bjtNets(ctx, q); const qs = sim.transistors.get(q.id); return Boolean(qn && qs && qs.ic > ps.ib * 0.8 && qn.e === nl.minus); });
    return npnPulls && leds(ctx.circuit).some((l) => sim.led.get(l.id) === 'lit' && nl.netOfHole(l.legs[1]) === nl.minus);
  });
}
const pullUpFitted = (ctx: GoalCtx): boolean =>
  pnps(ctx.circuit).some((p) => {
    const n = bjtNets(ctx, p);
    const nl = ctx.sim.netlist;
    return Boolean(n && resistors(ctx.circuit).some((r) => { const a = nl.netOfHole(r.legs[0]); const b = nl.netOfHole(r.legs[1]); return (a === n.b && b === n.e) || (a === n.e && b === n.b); }));
  });

export const PNP_PAIR: ChallengeDef = {
  id: 'pnp-pair',
  title: t('NPN pulls, PNP pushes', 'NPN táhne, PNP tlačí'),
  brief: t('A button signal must switch an LED from the + side, the LED’s − leg straight on −. The button drives an NPN; the NPN’s collector pulls the PNP’s base down through 10 kΩ; the PNP feeds the LED. Hold the PNP’s base at its emitter with a 10 kΩ pull-up.', 'Signál z tlačítka má spínat LED ze strany +, s nožičkou − LED přímo na −. Tlačítko budí NPN; kolektor NPN stahuje přes 10 kΩ bázi PNP; PNP napájí LED. Bázi PNP drž u emitoru rezistorem pull-up 10 kΩ.'),
  success: t('The NPN does what it is good at, pulling down to −; the PNP does the rest, pushing from +. The LED keeps its ground, and the signal only feeds a trickle. A small chip driving a lamp or a heater from the + side is wired just like this.', 'NPN dělá, co umí, stahuje k −; PNP dodělá zbytek a tlačí od +. LED si nechá zem a signál napájí jen pramínek. Malý čip, který ze strany + spíná žárovku nebo topení, je zapojený přesně takhle.'),
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'pnp' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'on', label: t('Hold the button: the NPN pulls, the PNP lights the LED', 'Drž tlačítko: NPN táhne, PNP rozsvítí LED'), latch: true, met: (ctx) => buttonsHeld(ctx.circuit) && pairState(ctx.sim, ctx) },
    {
      id: 'control',
      label: t('Let go: the LED goes out', 'Pusť: LED zhasne'),
      met: (ctx) => { const held = simButtons(ctx, true); const free = simButtons(ctx, false); return pairState(held.sim, ctx) && !leds(ctx.circuit).some((l) => ['lit', 'hot'].includes(free.sim.led.get(l.id) ?? '')); },
    },
    { id: 'ground', label: t('The LED’s − leg straight on the − rail', 'Nožička − LED přímo na liště −'), met: (ctx) => leds(ctx.circuit).some((l) => ctx.sim.netlist.netOfHole(l.legs[1]) === ctx.sim.netlist.minus) },
    { id: 'pullup', label: t('A 10 kΩ pull-up from the PNP’s base to its emitter', 'Pull-up 10 kΩ z báze PNP na jeho emitor'), met: pullUpFitted },
    noBurnt,
  ],
  knowledge: [PULLUP_CARD, PNP_CARD, NPN_PINS_CARD],
  hint(ctx) {
    const h = pnpHint(ctx);
    if (h) return h;
    if (!transistors(ctx.circuit).length) return { level: 'info', text: t('The PNP needs a helper: an NPN, emitter on −, whose collector pulls the PNP’s base down through 10 kΩ.', 'PNP potřebuje pomocníka: NPN s emitorem na −, jehož kolektor stahuje přes 10 kΩ bázi PNP.') };
    const held = simButtons(ctx, true);
    if (!pairState(held.sim, ctx)) {
      const p = pnps(ctx.circuit)[0];
      const ps = held.sim.transistors.get(p.id);
      const q = transistors(ctx.circuit)[0];
      const qs = held.sim.transistors.get(q.id);
      if (!qs || qs.ib < 1e-6) return { level: 'info', text: t('With the button held, the NPN gets no base current. Wire + → button → 10 kΩ → NPN base; NPN emitter → −.', 'Při drženém tlačítku nedostává NPN žádný proud do báze. Zapoj + → tlačítko → 10 kΩ → báze NPN; emitor NPN → −.') };
      if (!ps || ps.ib < 1e-6) return { level: 'info', text: t('The NPN conducts, but nothing flows out of the PNP’s base. Wire PNP base → 10 kΩ → NPN collector.', 'NPN vede, ale z báze PNP nic neteče. Zapoj bázi PNP → 10 kΩ → kolektor NPN.') };
      return { level: 'info', text: t('The PNP is on, but the LED does not light through it: PNP collector → 470 Ω → LED → −, its − leg on the rail.', 'PNP je sepnutý, ale LED přes něj nesvítí: kolektor PNP → 470 Ω → LED → −, nožičkou − na lištu.') };
    }
    if (!pullUpFitted(ctx)) return { level: 'info', text: t('It works. Now the pull-up: 10 kΩ from the PNP’s base straight to its emitter (or the + rail), so it stays firmly off when the NPN lets go.', 'Funguje. Teď pull-up: 10 kΩ z báze PNP přímo na jeho emitor (nebo lištu +), aby zůstal spolehlivě zavřený, když NPN povolí.') };
    return { level: 'good', text: t('Hold and release the button: the NPN pulls, the PNP pushes, the LED keeps its ground.', 'Drž a pouštěj tlačítko: NPN táhne, PNP tlačí, LED si nechá zem.') };
  },
};

// ---------------------------------------------------------------- PNP-1 High-Side Switch

/** The motor, its − lead fixed on the − rail: the load keeps its ground. */
const HS_PARTS: Part[] = [
  { id: 'm1', kind: 'motor', label: 'M1', legs: ['g17', 'g20'] },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j20', 'bn20'], color: '#1F1F1F' },
];
/** Which transistor feeds the motor's + lead, how fast it turns, and how that transistor is doing. */
function highSide(sim: SimResult, ctx: GoalCtx): { q: Part; ts: TransistorState; speed: number } | null {
  const nl = sim.netlist;
  for (const m of motors(ctx.circuit)) {
    if (nl.netOfHole(m.legs[1]) !== nl.minus) continue;
    const top = nl.netOfHole(m.legs[0]);
    const speed = motorSpeed(sim.current.get(m.id) ?? 0);
    for (const q of [...pnps(ctx.circuit), ...transistors(ctx.circuit)]) {
      const pins = npnPins(q.legs);
      const ts = sim.transistors.get(q.id);
      if (!pins || !ts) continue;
      const out = nl.netOfHole(pins[q.kind === 'pnp' ? 2 : 0]);
      if (out === top && ts.ic > 0.001) return { q, ts, speed };
    }
  }
  return null;
}

export const HS_MOTOR: ChallengeDef = {
  id: 'hs-motor',
  title: t('Keep the ground', 'Nech mu zem'),
  brief: t('The motor’s − lead is wired to − for good: switch its + lead from +. First try an NPN up there, collector on +, emitter to the motor, the button feeding its base through 1 kΩ. Then do it with a PNP: emitter on +, collector to the motor, the button pulling its base down through 1 kΩ.', 'Vývod − motoru je natrvalo na −: spínej jeho vývod + od +. Nejdřív zkus nahoru NPN, kolektor na +, emitor k motoru, tlačítko napájí bázi přes 1 kΩ. Pak to udělej s PNP: emitor na +, kolektor k motoru, tlačítko stahuje bázi přes 1 kΩ dolů.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('High-Side Switch', 'Spínání plusu'),
    body: t('Lots of loads must keep their ground: a car’s lamps are bolted to the body, a sensor shares its ground with the controller. Then the switch has to go on the + side. An NPN looks like it fits there. It does not quite.', 'Spousta zátěží si musí nechat zem: žárovky v autě jsou přišroubované ke karoserii, snímač sdílí zem s řídicí jednotkou. Pak musí spínač na stranu +. NPN vypadá, že se tam hodí. Úplně ne.'),
    tools: [t('NPN and PNP transistors', 'Tranzistory NPN a PNP'), t('DC motor 9 V', 'Motor 9 V')],
    knowledge: [t('Low side or high side', 'Spínání mínusu, nebo plusu'), t('The PNP transistor', 'Tranzistor PNP')],
  },
  success: t('The NPN on top could only follow its base, 0.7 V behind, and was never fully on: the motor got less and the transistor got hot. The PNP, emitter on +, saturates and gives the motor nearly all 9 V. High side: PNP (or P-channel MOSFET). Low side: NPN.', 'NPN nahoře mohl jen sledovat bázi o 0.7 V níž a nikdy úplně nesepnul: motor dostal míň a tranzistor se hřál. PNP s emitorem na + se saturuje a dá motoru skoro celých 9 V. Spínání plusu: PNP (nebo MOSFET s kanálem P). Spínání mínusu: NPN.'),
  battery: BATTERY,
  initial: HS_PARTS,
  toolbox: [{ kind: 'npn' }, { kind: 'pnp' }, { kind: 'button' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    {
      id: 'npn',
      label: t('NPN on top: hold the button, the motor runs, but the NPN is never fully on', 'NPN nahoře: drž tlačítko, motor běží, ale NPN nikdy úplně nesepne'),
      latch: true,
      met: (ctx) => { const hs = buttonsHeld(ctx.circuit) ? highSide(ctx.sim, ctx) : null; return Boolean(hs && hs.q.kind === 'npn' && hs.speed > 0 && hs.ts.region === 'active'); },
    },
    {
      id: 'pnp',
      label: t('PNP on top: hold the button, full speed, the PNP saturated', 'PNP nahoře: drž tlačítko, plné otáčky, PNP v saturaci'),
      latch: true,
      met: (ctx) => { const hs = buttonsHeld(ctx.circuit) ? highSide(ctx.sim, ctx) : null; return Boolean(hs && hs.q.kind === 'pnp' && hs.speed >= 0.9 && hs.ts.region === 'saturated'); },
    },
    {
      id: 'stops',
      label: t('Let go: the motor stops', 'Pusť: motor se zastaví'),
      met: (ctx) => { const held = simButtons(ctx, true); const free = simButtons(ctx, false); return Boolean(highSide(held.sim, ctx)) && motors(ctx.circuit).every((m) => motorSpeed(free.sim.current.get(m.id) ?? 0) === 0); },
    },
    noBurnt,
  ],
  knowledge: [HIGH_SIDE_CARD, PNP_CARD, MOTOR_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const l = ctx.latched ?? new Set<string>();
    const hs = highSide(ctx.sim, ctx);
    if (!buttonsHeld(ctx.circuit) || !hs) {
      if (!l.has('npn')) return { level: 'info', text: t('First the NPN: collector (C) on +, emitter (E) to the motor’s + lead (column 17), and + → button → 1 kΩ → base. Hold the button.', 'Nejdřív NPN: kolektor (C) na +, emitor (E) k vývodu + motoru (sloupec 17) a + → tlačítko → 1 kΩ → báze. Podrž tlačítko.') };
      return { level: 'info', text: t('Now the PNP instead: emitter (E) on +, collector (C) to column 17, and base → 1 kΩ → button → −. Hold the button.', 'Teď místo něj PNP: emitor (E) na +, kolektor (C) do sloupce 17 a báze → 1 kΩ → tlačítko → −. Podrž tlačítko.') };
    }
    const { q, ts, speed } = hs;
    if (q.kind === 'npn') {
      return { level: 'good', text: t(`It runs at ${Math.round(speed * 100)} %, but ${q.label} keeps ${ts.vce.toFixed(1)} V for itself and heats with ${formatWatts(ts.power)}: its emitter can only follow the base, 0.7 V below. Now swap it for the PNP.`, `Běží na ${Math.round(speed * 100)} %, ale ${q.label} si nechá ${ts.vce.toFixed(1)} V a hřeje se ${formatWatts(ts.power)}: jeho emitor může jen sledovat bázi, o 0.7 V níž. Teď ho vyměň za PNP.`) };
    }
    if (ts.region === 'saturated') return { level: 'good', text: t(`Full speed: ${q.label} keeps only ${ts.vce.toFixed(2)} V, the motor gets the rest.`, `Plné otáčky: ${q.label} si nechá jen ${ts.vce.toFixed(2)} V, motor dostane zbytek.`) };
    return { level: 'info', text: t(`${q.label} is only half on: ${formatAmps(ts.ib)} out of its base. Pull the base down through 1 kΩ, not more.`, `${q.label} je sepnutý jen napůl: z báze teče ${formatAmps(ts.ib)}. Stahuj bázi přes 1 kΩ, ne víc.`) };
  },
};

// ---------------------------------------------------------------- PNP-2 Push-Pull

/** NPN and PNP with emitters joined (the output) and bases joined (the input); collectors on + and −. */
function pushPullPair(ctx: GoalCtx): { n: Part; p: Part } | null {
  const nl = ctx.sim.netlist;
  for (const n of transistors(ctx.circuit)) {
    const nn = bjtNets(ctx, n);
    if (!nn || nn.c !== nl.plus) continue;
    for (const p of pnps(ctx.circuit)) {
      const pn = bjtNets(ctx, p);
      if (pn && pn.c === nl.minus && pn.e === nn.e && pn.b === nn.b) return { n, p };
    }
  }
  return null;
}
/** With the change-over switch on A (false) or B (true): which transistor drives a lit LED. */
function pushPullDrives(ctx: GoalCtx, closed: boolean | null): 'push' | 'pull' | null {
  const pair = pushPullPair(ctx);
  if (!pair) return null;
  const circuit = closed === null ? ctx.circuit : { ...ctx.circuit, parts: ctx.circuit.parts.map((p) => (p.kind === 'spdt' ? { ...p, closed } : p)) };
  const sim = closed === null ? ctx.sim : simulate(circuit);
  const lit = leds(ctx.circuit).filter((l) => sim.led.get(l.id) === 'lit');
  if (lit.length !== 1) return null;
  const n = sim.transistors.get(pair.n.id);
  const p = sim.transistors.get(pair.p.id);
  if ((n?.ic ?? 0) >= LED_MODEL.litA * 0.9 && (p?.ic ?? 0) < 1e-4) return 'push';
  if ((p?.ic ?? 0) >= LED_MODEL.litA * 0.9 && (n?.ic ?? 0) < 1e-4) return 'pull';
  return null;
}

export const PP_SWING: ChallengeDef = {
  id: 'pp-swing',
  title: t('Push and pull', 'Tlač a táhni'),
  brief: t('Build a push-pull stage: NPN collector on +, PNP collector on −, their emitters joined (the output), their bases joined. The change-over switch feeds the bases through 1 kΩ from + or from −. On the output: a red LED (with 470 Ω) down to −, a green LED (with 470 Ω) up from +. Flip the switch: one lights, then the other.', 'Postav dvojčinný stupeň: kolektor NPN na +, kolektor PNP na −, jejich emitory spojené (výstup), báze spojené. Přepínač napájí báze přes 1 kΩ z +, nebo z −. Na výstup: červenou LED (se 470 Ω) dolů na −, zelenou LED (se 470 Ω) nahoru z +. Přepni: rozsvítí se jedna, pak druhá.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Push-Pull', 'Dvojčinný stupeň'),
    body: t('An NPN can push current out, a PNP can pull it in. Put them back to back and the output is driven hard both ways: up to light one LED, down to light the other. The last stage of an audio amplifier works like this.', 'NPN umí proud vytlačit ven, PNP ho umí vtáhnout dovnitř. Postav je proti sobě a výstup je silně buzený oběma směry: nahoru rozsvítí jednu LED, dolů druhou. Takhle funguje koncový stupeň audiozesilovače.'),
    tools: [t('NPN and PNP transistors', 'Tranzistory NPN a PNP'), t('Change-over switch', 'Přepínač')],
    knowledge: [t('Push-pull', 'Dvojčinný stupeň')],
  },
  success: t('Input high: the NPN pushes the output up and the red LED takes current from it. Input low: the PNP pulls it down and the green one sends current into it. Each transistor does one direction, and only one conducts at a time.', 'Vstup nahoře: NPN vytlačí výstup nahoru a červená LED z něj bere proud. Vstup dole: PNP ho stáhne dolů a zelená do něj proud posílá. Každý tranzistor dělá jeden směr a vede vždy jen jeden.'),
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'pnp' }, { kind: 'spdt' }, { kind: 'led', ledColor: 'red' }, { kind: 'led', ledColor: 'green' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'push', label: t('Bases fed from +: the NPN pushes, one LED lights', 'Báze z +: NPN tlačí, svítí jedna LED'), latch: true, met: (ctx) => pushPullDrives(ctx, null) === 'push' },
    { id: 'pull', label: t('Bases fed from −: the PNP pulls, the other LED lights', 'Báze z −: PNP táhne, svítí druhá LED'), latch: true, met: (ctx) => pushPullDrives(ctx, null) === 'pull' },
    {
      id: 'both',
      label: t('One switch does both', 'Jeden přepínač udělá obojí'),
      met: (ctx) => spdts(ctx.circuit).length === 1 && new Set([pushPullDrives(ctx, false), pushPullDrives(ctx, true)]).size === 2 && pushPullDrives(ctx, false) !== null && pushPullDrives(ctx, true) !== null,
    },
    noBurnt,
  ],
  knowledge: [PUSH_PULL_CARD, PNP_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const pair = pushPullPair(ctx);
    if (!pair) {
      if (!transistors(ctx.circuit).length || !pnps(ctx.circuit).length) return { level: 'info', text: t('Put both on the board: the NPN on top (collector to +), the PNP below (collector to −).', 'Polož oba na desku: NPN nahoře (kolektor na +), PNP dole (kolektor na −).') };
      return { level: 'info', text: t('Join the two emitters (that is the output) and the two bases (the input). NPN collector on +, PNP collector on −.', 'Spoj oba emitory (to je výstup) a obě báze (vstup). Kolektor NPN na +, kolektor PNP na −.') };
    }
    if (!spdts(ctx.circuit).length) return { level: 'info', text: t('Now the input: change-over switch with A on +, B on −, its COM → 1 kΩ → the joined bases.', 'Teď vstup: přepínač s A na +, B na −, jeho COM → 1 kΩ → spojené báze.') };
    const now = pushPullDrives(ctx, null);
    const lit = leds(ctx.circuit).filter((l) => ctx.sim.led.get(l.id) === 'lit').length;
    if (now === 'push') return { level: 'good', text: t(`The NPN pushes: the output sits near +, and ${formatAmps(ctx.sim.transistors.get(pair.n.id)?.ic ?? 0)} flows out into the LED below it. Flip the switch.`, `NPN tlačí: výstup sedí blízko +, a do LED pod ním vytéká ${formatAmps(ctx.sim.transistors.get(pair.n.id)?.ic ?? 0)}. Přepni.`) };
    if (now === 'pull') return { level: 'good', text: t(`The PNP pulls: the output sits near −, and ${formatAmps(ctx.sim.transistors.get(pair.p.id)?.ic ?? 0)} flows in from the LED above it. Flip the switch.`, `PNP táhne: výstup sedí blízko −, a z LED nad ním do něj teče ${formatAmps(ctx.sim.transistors.get(pair.p.id)?.ic ?? 0)}. Přepni.`) };
    if (lit > 1) return { level: 'info', text: t('Both LEDs light: they are not on the output. Red: output → 470 Ω → red → −. Green: + → 470 Ω → green → output.', 'Svítí obě LED: nejsou na výstupu. Červená: výstup → 470 Ω → červená → −. Zelená: + → 470 Ω → zelená → výstup.') };
    return { level: 'info', text: t('Hang the LEDs on the output: red (with 470 Ω) from the output down to −, green (with 470 Ω) from + down to the output, + legs up.', 'Pověs LED na výstup: červenou (se 470 Ω) z výstupu dolů na −, zelenou (se 470 Ω) z + dolů na výstup, nožičkami + nahoru.') };
  },
};

// ---------------------------------------------------------------- PNP-3 Current Mirror

/** Q1 wired as the mirror's reference: emitter on +, base strapped to collector, R1 (1 kΩ) to −. */
const CM_PARTS: Part[] = [
  { id: 'q1', kind: 'pnp', label: 'Q1', legs: ['f10', 'f12'] },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j10', 'bp10'], color: '#C9281C' },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['i11', 'i12'], color: '#2856C4' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h12', 'h16'], ohms: 1000 },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j16', 'bn16'], color: '#1F1F1F' },
];
/** The mirror's output: a second PNP on Q1's base and on +, its collector current, R1's current, and the load's resistor. */
function mirrorOut(ctx: GoalCtx): { q: Part; out: number; ref: number; load: Part | null } | null {
  const q1 = ctx.circuit.parts.find((p) => p.id === 'q1');
  const n1 = q1 && bjtNets(ctx, q1);
  if (!n1) return null;
  const ref = Math.abs(ctx.sim.current.get('r1') ?? 0);
  for (const q of pnps(ctx.circuit)) {
    if (q.id === 'q1') continue;
    const n = bjtNets(ctx, q);
    if (!n || n.b !== n1.b || n.e !== n1.e || n.c === n1.c) continue;
    const out = ctx.sim.transistors.get(q.id)?.ic ?? 0;
    const load = resistors(ctx.circuit).find((r) => r.id !== 'r1' && Math.abs(Math.abs(ctx.sim.current.get(r.id) ?? 0) - out) < out * 0.02) ?? null;
    return { q, out, ref, load };
  }
  return null;
}
/** The output copies the reference within 5 %, into a lit LED in series with the given load resistor. */
function mirrors(ctx: GoalCtx, ohms?: number): boolean {
  const m = mirrorOut(ctx);
  if (!m || m.ref < 0.001 || Math.abs(m.out - m.ref) > m.ref * 0.05) return false;
  if (!leds(ctx.circuit).some((l) => ctx.sim.led.get(l.id) === 'lit' && Math.abs((ctx.sim.current.get(l.id) ?? 0) - m.out) < m.out * 0.02)) return false;
  return ohms === undefined || m.load?.ohms === ohms;
}

export const CM_COPY: ChallengeDef = {
  id: 'cm-copy',
  title: t('Copy a current', 'Zkopíruj proud'),
  brief: t('Q1 is the reference: R1 lets about 8 mA through it. Add Q2, a second PNP: emitter on +, base on Q1’s base (column 11). Its collector feeds an LED through a resistor, down to −. The LED gets the same current as R1, whatever the resistor: try 220 Ω, then 470 Ω.', 'Q1 je reference: R1 přes něj pustí asi 8 mA. Přidej Q2, druhý PNP: emitor na +, báze na bázi Q1 (sloupec 11). Jeho kolektor napájí přes rezistor LED dolů na −. LED dostane stejný proud jako R1, ať je rezistor jakýkoli: zkus 220 Ω, pak 470 Ω.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Current Mirror', 'Proudové zrcadlo'),
    body: t('Two identical transistors with the same voltage on their bases carry the same current. Wire one so it measures a current, and the other copies it into anything you like. Every chip that needs a steady current is full of these.', 'Dva stejné tranzistory se stejným napětím na bázích vedou stejný proud. Zapoj jeden tak, aby proud změřil, a druhý ho zkopíruje do čehokoli. Každý čip, který potřebuje stálý proud, je jich plný.'),
    tools: [t('Two PNP transistors', 'Dva tranzistory PNP')],
    knowledge: [t('The current mirror', 'Proudové zrcadlo')],
  },
  success: t('With 220 Ω or 470 Ω, the LED got the same current: Q2 simply takes up whatever voltage the load leaves. Only when the load wants more than 9 V for that current (try 1 kΩ) does the copy fail. Inside chips, mirrors set the currents of nearly everything.', 'S 220 Ω i 470 Ω dostala LED stejný proud: Q2 si prostě vezme napětí, které zátěž nechá. Kopie selže, až když by zátěž pro ten proud chtěla víc než 9 V (zkus 1 kΩ). Uvnitř čipů nastavují zrcadla proudy skoro všemu.'),
  battery: BATTERY,
  initial: CM_PARTS,
  toolbox: [{ kind: 'pnp' }, { kind: 'led' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'copy', label: t('The LED’s current matches R1’s within 5 %', 'Proud LED se shoduje s proudem R1 do 5 %'), latch: true, met: (ctx) => mirrors(ctx) },
    { id: 'small', label: t('Copied with 220 Ω in the load', 'Zkopírováno s 220 Ω v zátěži'), latch: true, met: (ctx) => mirrors(ctx, 220) },
    { id: 'big', label: t('Copied with 470 Ω in the load', 'Zkopírováno se 470 Ω v zátěži'), latch: true, met: (ctx) => mirrors(ctx, 470) },
    noBurnt,
  ],
  knowledge: [MIRROR_CARD, PNP_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const m = mirrorOut(ctx);
    if (!m) return { level: 'info', text: t('Add Q2: emitter (E) on +, base (B) wired to column 11, Q1’s base. Its collector (C) is the output.', 'Přidej Q2: emitor (E) na +, bázi (B) propoj se sloupcem 11, bází Q1. Jeho kolektor (C) je výstup.') };
    if (m.out < 0.001) return { level: 'info', text: t(`R1 carries ${formatAmps(m.ref)}. Give Q2’s collector a path: C → resistor → LED → −.`, `R1 vede ${formatAmps(m.ref)}. Dej kolektoru Q2 cestu: C → rezistor → LED → −.`) };
    if (Math.abs(m.out - m.ref) > m.ref * 0.05) {
      const ts = ctx.sim.transistors.get(m.q.id);
      if (ts?.region === 'saturated') return { level: 'warn', text: t(`Only ${formatAmps(m.out)} of R1’s ${formatAmps(m.ref)}: the load wants more voltage than there is, and ${m.q.label} has nothing left to work with. A smaller load resistor.`, `Jen ${formatAmps(m.out)} z ${formatAmps(m.ref)} R1: zátěž chce víc napětí, než je k dispozici, a ${m.q.label} nemá s čím pracovat. Menší rezistor v zátěži.`) };
      return { level: 'info', text: t(`${formatAmps(m.out)} out, ${formatAmps(m.ref)} in R1: not a copy yet. Is the LED on Q2’s collector?`, `${formatAmps(m.out)} na výstupu, ${formatAmps(m.ref)} v R1: zatím to není kopie. Je LED na kolektoru Q2?`) };
    }
    const l = ctx.latched ?? new Set<string>();
    const next = !l.has('small') ? '220 Ω' : !l.has('big') ? '470 Ω' : null;
    return { level: 'good', text: `${t(`Copied: ${formatAmps(m.out)} out, ${formatAmps(m.ref)} in R1.`, `Zkopírováno: ${formatAmps(m.out)} na výstupu, ${formatAmps(m.ref)} v R1.`)}${next ? ` ${t(`Now the load with ${next}.`, `Teď zátěž s ${next}.`)}` : ''}` };
  },
};

// ====================================================================== Unipolar transistors (FETs)

const fets = (c: Circuit, model?: FetModel): Part[] => c.parts.filter((p) => p.kind === 'fet' && !p.burnt && (!model || fetModel(p) === model));
/** A FET's pins as nets (drain, gate, source), or null when it is not on the board properly. */
function fetNets(sim: SimResult, q: Part): { d: string; g: string; s: string } | null {
  const r = fetRoles(q);
  if (!r) return null;
  const nl = sim.netlist;
  return { d: nl.netOfHole(r.d), g: nl.netOfHole(r.g), s: nl.netOfHole(r.s) };
}
/**
 * Every push button held, then let go: what the circuit does in each. After letting go the MOSFET
 * gates keep what the held moment left on them (see rememberGates), and a moment passes.
 */
function holdThenRelease(ctx: GoalCtx): { held: SimResult; free: SimResult } {
  const parts = ctx.circuit.parts.map((p) => (p.kind === 'button' ? { ...p, closed: true } : { ...p }));
  const circuit = { ...ctx.circuit, parts };
  const held = simulate(circuit);
  rememberGates(parts, held);
  for (const p of parts) if (p.kind === 'button') p.closed = false;
  let free = simulate(circuit, null, undefined, held);
  rememberGates(parts, free);
  free = simulate(circuit, null, undefined, free);
  return { held, free };
}
/** A FET whose channel carries a lit LED's current, in that simulation. */
function ledThroughFet(sim: SimResult, c: Circuit): Part | null {
  if (!leds(c).some((l) => sim.led.get(l.id) === 'lit')) return null;
  return fets(c).find((q) => Math.abs(sim.fets.get(q.id)?.id ?? 0) >= LED_MODEL.litA * 0.9) ?? null;
}
const anyLit = (sim: SimResult, c: Circuit): boolean => leds(c).some((l) => ['lit', 'hot'].includes(sim.led.get(l.id) ?? ''));
/** Whether a resistor joins these two nets. */
const resistorBetween = (ctx: GoalCtx, a: string, b: string): boolean =>
  resistors(ctx.circuit).some((r) => {
    const x = ctx.sim.netlist.netOfHole(r.legs[0]);
    const y = ctx.sim.netlist.netOfHole(r.legs[1]);
    return a !== b && ((x === a && y === b) || (x === b && y === a));
  });
const volts = (v: number): string => `${signed(v, 2)} V`;
/** The pins of a FET, as the hint reads them out. */
const fetPinsText = (m: FetModel): string => FET_MODELS[m].pins.join(' ');

const MOSFET_CARD: KnowledgeCard = {
  title: t('The MOSFET', 'MOSFET'),
  wiki: 'MOSFET',
  html: t('<p>Three pins: <b>gate</b>, <b>drain</b>, <b>source</b>. The gate is a metal plate on a film of glass, insulated from everything: <b>no current</b> flows into it.</p><p>Raise the gate a few volts above the source and its field opens a <b>channel</b> from drain to source. Fully open, the channel is just a small resistance, R<sub>DS(on)</sub>: about 1.5 Ω for a 2N7000, a hundredth of an ohm for a power MOSFET.</p><p>A bipolar transistor is worked by a current; a field-effect transistor by a <b>voltage</b>.</p>', '<p>Tři vývody: <b>gate</b>, <b>drain</b>, <b>source</b>. Gate je kovová destička na vrstvičce skla, izolovaná ode všeho: <b>nepoteče</b> do ní žádný proud.</p><p>Zvedni gate o pár voltů nad source a její pole otevře <b>kanál</b> z drainu do source. Úplně otevřený kanál je jen malý odpor, R<sub>DS(on)</sub>: asi 1.5 Ω u 2N7000, setina ohmu u výkonového MOSFETu.</p><p>Bipolární tranzistor ovládá proud; tranzistor řízený polem <b>napětí</b>.</p>'),
};
const FET_PINS_CARD: KnowledgeCard = {
  title: t('2N7000: S G D', '2N7000: S G D'),
  wiki: 'TO-92',
  html: t('<p>The 2N7000 comes in the same TO-92 case as the 2N3904, but its pins are not E B C. Flat face towards you: <b>S G D</b>, source, gate, drain.</p><p>Low-side switch: the load between + and the <b>drain</b>, the <b>source</b> on −, the signal on the <b>gate</b>. Every FET has its own order: read the datasheet.</p>', '<p>2N7000 je ve stejném pouzdře TO-92 jako 2N3904, ale vývody nemá E B C. Plochou stranou k tobě: <b>S G D</b>, source, gate, drain.</p><p>Spínání mínusu: zátěž mezi + a <b>drainem</b>, <b>source</b> na −, signál na <b>gate</b>. Každý FET má své pořadí: čti katalogový list.</p>'),
};
const GATE_CHARGE_CARD: KnowledgeCard = {
  title: t('A pull-down for the gate', 'Pull-down pro gate'),
  wiki: 'Pull-up_resistor',
  html: t('<p>The insulated gate is a small <b>capacitor</b>. Charge it and let go: the charge has nowhere to leave, so the MOSFET <b>stays on</b>. A gate left floating picks up whatever is near: your finger, the next wire.</p><p>A <b>pull-down</b> from gate to source (10–100 kΩ) drains it whenever nothing drives it. A MOSFET gate must never be left to float.</p>', '<p>Izolovaná gate je malý <b>kondenzátor</b>. Nabij ho a pusť: náboj nemá kudy odtéct, takže MOSFET <b>zůstane sepnutý</b>. Plovoucí gate chytí, co je poblíž: tvůj prst, vedlejší drát.</p><p><b>Pull-down</b> z gate na source (10–100 kΩ) ji vybije, kdykoli ji nic nebudí. Gate MOSFETu se nikdy nesmí nechat plavat.</p>'),
};
const THRESHOLD_CARD: KnowledgeCard = {
  title: t('Gate threshold', 'Prahové napětí gate'),
  wiki: 'Threshold_voltage',
  html: t('<p>Below V<sub>GS(th)</sub>, the <b>threshold</b>, the channel is shut. Around it the MOSFET wakes up, a few milliamps at first. Only a few volts higher is it fully on.</p><p>The datasheet’s V<sub>GS(th)</sub> is where a mere 1 mA flows (2N7000: 0.8–3 V). To switch a real load, look at the line R<sub>DS(on)</sub> and the gate voltage it is given for.</p>', '<p>Pod V<sub>GS(th)</sub>, <b>prahem</b>, je kanál zavřený. Kolem něj se MOSFET probouzí, nejdřív pár miliampér. Úplně otevřený je až o pár voltů výš.</p><p>V<sub>GS(th)</sub> v katalogovém listu je tam, kde teče pouhý 1 mA (2N7000: 0.8–3 V). Pro spínání skutečné zátěže se dívej na řádek R<sub>DS(on)</sub> a napětí gate, pro které platí.</p>'),
};
const FET_REGIONS_CARD: KnowledgeCard = {
  title: t('Ohmic or saturated', 'Odporová oblast, nebo saturace'),
  wiki: 'MOSFET#Modes_of_operation',
  html: t('<p><b>Ohmic</b> (also linear): the gate well above the threshold, little voltage across drain–source. The channel behaves as a small resistor: this is a switch that is <b>on</b>.</p><p><b>Saturation</b>: the gate only just above the threshold. The channel pinches off near the drain and the MOSFET sets the current itself, whatever the voltage across it, and turns the rest into heat.</p><p>Careful: a bipolar transistor’s “saturated” means fully on. A MOSFET’s means the opposite.</p>', '<p><b>Odporová</b> (také lineární) oblast: gate dobře nad prahem, mezi drainem a source malé napětí. Kanál se chová jako malý rezistor: to je spínač, který je <b>sepnutý</b>.</p><p><b>Saturace</b>: gate jen kousek nad prahem. Kanál se u drainu zaškrtí a MOSFET si proud nastaví sám, ať je na něm jakékoli napětí, a zbytek promění v teplo.</p><p>Pozor: u bipolárního tranzistoru „saturovaný“ znamená úplně sepnutý. U MOSFETu je to naopak.</p>'),
};
const PMOS_CARD: KnowledgeCard = {
  title: t('The P-channel MOSFET', 'MOSFET s kanálem P'),
  wiki: 'Power_MOSFET',
  html: t('<p>The N-channel’s mirror image, as the PNP is the NPN’s. Its <b>source</b> goes to <b>+</b>, and it switches on when the gate is pulled a few volts <b>below</b> the source.</p><p>So it is the high-side switch: the load between its drain and −, keeping its ground. A <b>pull-up</b> from gate to source keeps it off when nothing pulls the gate down. The IRF9540N: TO-220, pins <b>G D S</b>; in the symbol its arrow points <b>out</b>.</p>', '<p>Zrcadlový obraz kanálu N, jako je PNP zrcadlem NPN. Jeho <b>source</b> jde na <b>+</b> a sepne, když gate stáhneš o pár voltů <b>pod</b> source.</p><p>Proto spíná plus: zátěž mezi jeho drainem a −, která si nechá zem. <b>Pull-up</b> z gate na source ho drží zavřený, když gate nic nestahuje. IRF9540N: TO-220, vývody <b>G D S</b>; ve značce šipka míří <b>ven</b>.</p>'),
};
const LOGIC_LEVEL_CARD: KnowledgeCard = {
  title: t('Logic-level MOSFETs', 'MOSFETy pro logickou úroveň'),
  wiki: 'Logic_level',
  html: t('<p>A <b>standard</b> power MOSFET (IRFZ44N) is specified fully on at V<sub>GS</sub> = 10 V; its threshold may be up to 4 V. From a 3.3 V pin it may not even start.</p><p>A <b>logic-level</b> one (IRLZ44N, the L gives it away) is specified at 4–5 V, threshold 1–2 V. Before you drive a MOSFET from a microcontroller, find R<sub>DS(on)</sub> at <b>your</b> gate voltage in its datasheet.</p>', '<p><b>Standardní</b> výkonový MOSFET (IRFZ44N) je zaručeně sepnutý při V<sub>GS</sub> = 10 V; práh může mít až 4 V. Z pinu s 3.3 V se nemusí ani pohnout.</p><p>MOSFET pro <b>logickou úroveň</b> (IRLZ44N, prozradí ho to L) má údaje pro 4–5 V a práh 1–2 V. Než MOSFET připojíš k mikrokontroléru, najdi v katalogovém listu R<sub>DS(on)</sub> pro <b>své</b> napětí gate.</p>'),
};
const GATE_DIVIDER_CARD: KnowledgeCard = {
  title: t('A gate takes nothing', 'Gate nic neodebírá'),
  wiki: 'Voltage_divider',
  html: t('<p>The “3.3 V pin” here is just a divider, 18 kΩ over 10 kΩ: 9 V × 10 / 28 ≈ 3.2 V. A divider sags under any load, but a MOSFET gate is no load at all, so it keeps its 3.2 V.</p><p>Try that with a transistor’s base and the divider collapses.</p>', '<p>„Pin s 3.3 V“ je tady jen dělič, 18 kΩ nad 10 kΩ: 9 V × 10 / 28 ≈ 3.2 V. Dělič se pod každou zátěží prohne, ale gate MOSFETu není vůbec žádná zátěž, takže si svých 3.2 V udrží.</p><p>Zkus to s bází tranzistoru a dělič se zhroutí.</p>'),
};
const HBRIDGE_CARD: KnowledgeCard = {
  title: t('The H-bridge', 'H-můstek'),
  wiki: 'H-bridge',
  html: t('<p>Four switches round a motor, drawn they make an <b>H</b>. Each side is a <b>half-bridge</b>: a P-channel from +, an N-channel from −, drains joined (the output), gates joined (the input). Input low: the P conducts, the output goes to +. Input high: the N conducts, it goes to −.</p><p>Outputs different: current flows through the motor one way or the other. Outputs alike: it stops (and brakes, its ends joined).</p>', '<p>Čtyři spínače kolem motoru, nakreslené tvoří <b>H</b>. Každá strana je <b>polomůstek</b>: kanál P od +, kanál N od −, drainy spojené (výstup), gate spojené (vstup). Vstup dole: vede P, výstup jde na +. Vstup nahoře: vede N, jde na −.</p><p>Výstupy různé: motorem teče proud jedním, nebo druhým směrem. Výstupy stejné: zastaví se (a brzdí, konce má spojené).</p>'),
};
const SHOOT_CARD: KnowledgeCard = {
  title: t('Shoot-through', 'Průstřel'),
  wiki: 'H-bridge#Operation',
  html: t('<p>Never let both transistors of one side conduct together: they make a dead short from + to −, and something burns. Real drivers wait a moment, the <b>dead time</b>, between turning one off and the other on.</p><p>Each MOSFET also hides a <b>body diode</b> from source to drain. When the motor’s current is cut, those diodes catch its kick: the bridge needs no extra flyback diodes.</p>', '<p>Nikdy nenech vést oba tranzistory jedné strany naráz: udělají přímý zkrat z + do − a něco shoří. Skutečné budiče čekají chvilku, <b>mrtvou dobu</b>, mezi vypnutím jednoho a zapnutím druhého.</p><p>Každý MOSFET navíc skrývá <b>vnitřní diodu</b> ze source do drainu. Když se proud motoru přeruší, tyhle diody zachytí jeho kopanec: můstek nepotřebuje další ochranné diody.</p>'),
};
const JFET_CARD: KnowledgeCard = {
  title: t('The JFET', 'JFET'),
  wiki: 'JFET',
  html: t('<p>The junction FET is the older field-effect transistor. Its channel is <b>open</b> to begin with: gate on source, the full current flows (I<sub>DSS</sub>, about 3 mA for a 2N5457).</p><p>Its gate is a diode junction, used backwards: pull the gate <b>below</b> the source and the junction widens, squeezing the channel, until at the <b>pinch-off</b> voltage (here about −1.5 V) it is shut. The 2N5457 in TO-92: pins <b>D S G</b>.</p>', '<p>Tranzistor řízený polem s přechodem je starší FET. Jeho kanál je od začátku <b>otevřený</b>: gate na source a teče plný proud (I<sub>DSS</sub>, u 2N5457 asi 3 mA).</p><p>Gate je přechod diody zapojený obráceně: stáhni gate <b>pod</b> source a přechod se rozšíří, zúží kanál, až se při napětí <b>zaškrcení</b> (tady asi −1.5 V) zavře. 2N5457 v TO-92: vývody <b>D S G</b>.</p>'),
};
const CCS_CARD: KnowledgeCard = {
  title: t('A JFET current source', 'Zdroj proudu s JFETem'),
  wiki: 'Current_source',
  html: t('<p>Gate on −, a resistor from source to −. More current lifts the source, which pulls the gate further below it, which lets less current through: it settles on <b>one current</b>, set by the resistor.</p><p>As long as the JFET keeps a volt or two across it (saturation), that current hardly changes, whatever the load or the supply. Two parts make a steady LED driver.</p>', '<p>Gate na −, rezistor ze source na −. Větší proud zvedne source, ten stáhne gate hlouběji pod něj a ta pustí méně proudu: ustálí se na <b>jednom proudu</b>, který nastaví rezistor.</p><p>Dokud si JFET nechá volt nebo dva (saturace), ten proud se skoro nezmění, ať je zátěž nebo napájení jakékoli. Dvě součástky dají stálý budič LED.</p>'),
};

/** Shared FET feedback: smoke, missing, in backwards. */
function fetHint(ctx: GoalCtx, model: FetModel): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  const q = fets(ctx.circuit, model)[0];
  if (!q) return { level: 'info', text: t(`Put the ${model} on the board. Its pins, left to right as drawn: ${fetPinsText(model)}.`, `Polož ${model} na desku. Jeho vývody zleva doprava, jak je nakreslený: ${fetPinsText(model)}.`) };
  const f = ctx.sim.fets.get(q.id);
  if (f?.region === 'reversed') {
    return { level: 'warn', text: t(`${q.label} is in backwards: current flows from its source to its drain through the diode hidden inside, and the gate has no say. Select it and press Flip.`, `${q.label} je zapojený obráceně: proud teče ze source do drainu přes diodu ukrytou uvnitř a gate do toho nemá co mluvit. Vyber ho a stiskni Otočit.`) };
  }
  return null;
}

// ---------------------------------------------------------------- FET-0-1 Switched by a voltage

export const FET_SWITCH: ChallengeDef = {
  id: 'fet-switch',
  title: t('Switched by a voltage', 'Spíná ho napětí'),
  brief: t('Switch the LED with a 2N7000 MOSFET, pins S G D: source (S) to −, and + → 470 Ω → LED → drain (D). The button joins the gate (G) to + through 10 kΩ. Hold it, then let go and watch the LED. Then fit 100 kΩ from gate to source, and try again.', 'Spínej LED MOSFETem 2N7000 s vývody S G D: source (S) na − a + → 470 Ω → LED → drain (D). Tlačítko připojí gate (G) přes 10 kΩ na +. Podrž ho, pak pusť a sleduj LED. Pak dej 100 kΩ z gate na source a zkus to znovu.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Unipolar Transistors', 'Unipolární tranzistory'),
    body: t('A bipolar transistor is worked by a current into its base. A field-effect transistor is worked by a voltage on its gate, and the gate is insulated: it takes no current at all. That makes MOSFETs the switches of choice for microcontrollers and power, and it brings one surprise.', 'Bipolární tranzistor ovládá proud do báze. Tranzistor řízený polem ovládá napětí na gate, a gate je izolovaná: neodebírá vůbec žádný proud. Proto jsou MOSFETy oblíbené spínače pro mikrokontroléry i výkon, a přinášejí jedno překvapení.'),
    tools: [t('N-channel MOSFET (2N7000)', 'MOSFET s kanálem N (2N7000)'), t('Push button', 'Tlačítko')],
    knowledge: [t('The MOSFET', 'MOSFET'), t('2N7000: S G D', '2N7000: S G D'), t('A pull-down for the gate', 'Pull-down pro gate')],
  },
  success: t('The gate took no current at all, only a voltage: 10 kΩ or 1 MΩ, it would not care. But an insulated gate is a tiny capacitor: once charged it stays charged, and the MOSFET stayed on with nothing connected. The pull-down drains it the moment the button lets go. Every MOSFET gate needs one, or something that always drives it.', 'Gate nebrala žádný proud, jen napětí: 10 kΩ nebo 1 MΩ, bylo by jí to jedno. Jenže izolovaná gate je malinký kondenzátor: jednou nabitá zůstane nabitá, a MOSFET zůstal sepnutý, i když k němu nic nevedlo. Pull-down ji vybije, jakmile tlačítko pustí. Každá gate MOSFETu ho potřebuje, nebo něco, co ji pořád budí.'),
  battery: BATTERY,
  toolbox: [{ kind: 'fet', fet: '2N7000' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 100000 }],
  goals: [
    { id: 'on', label: t('Hold the button: the LED lights through the MOSFET', 'Drž tlačítko: LED svítí přes MOSFET'), latch: true, met: (ctx) => buttonsHeld(ctx.circuit) && ledSafe(ctx) && Boolean(ledThroughFet(ctx.sim, ctx.circuit)) },
    {
      id: 'stays',
      label: t('Let go, nothing else on the gate: the LED stays on', 'Pusť, na gate nic dalšího: LED svítí dál'),
      latch: true,
      met: (ctx) => !buttonsHeld(ctx.circuit) && ctx.circuit.parts.some((p) => p.kind === 'button') && fets(ctx.circuit).some((q) => { const f = ctx.sim.fets.get(q.id); return Boolean(f?.floating && Math.abs(f.id) >= LED_MODEL.litA * 0.9); }) && ledLit(ctx),
    },
    {
      id: 'pulldown',
      label: t('With a pull-down: let go, and the LED goes out', 'S pull-downem: pusť a LED zhasne'),
      met: (ctx) => {
        if (!fets(ctx.circuit).length || !ctx.circuit.parts.some((p) => p.kind === 'button')) return false;
        const { held, free } = holdThenRelease(ctx);
        return Boolean(ledThroughFet(held, ctx.circuit)) && !anyLit(free, ctx.circuit) && fets(ctx.circuit).every((q) => !free.fets.get(q.id)?.floating);
      },
    },
    noBurnt,
  ],
  knowledge: [MOSFET_CARD, FET_PINS_CARD, GATE_CHARGE_CARD],
  hint(ctx) {
    const h = fetHint(ctx, '2N7000');
    if (h) return h;
    const q = fets(ctx.circuit)[0];
    const f = ctx.sim.fets.get(q.id)!;
    const l = ctx.latched ?? new Set<string>();
    if (buttonsHeld(ctx.circuit)) {
      if (f.vgs < FET_MODELS['2N7000'].vth) return { level: 'info', text: t(`The button is held, but the gate sees only ${volts(f.vgs)}. Wire the gate (G, the middle pin) → 10 kΩ → button → +.`, `Tlačítko držíš, ale gate vidí jen ${volts(f.vgs)}. Zapoj gate (G, prostřední vývod) → 10 kΩ → tlačítko → +.`) };
      if (ledThroughFet(ctx.sim, ctx.circuit) && ledSafe(ctx)) {
        return { level: 'good', text: t(`The gate sits at ${volts(f.vgs)} and takes no current at all. ${q.label} passes ${formatAmps(Math.abs(f.id))} with only ${volts(f.vds)} across it. Now let go.`, `Gate sedí na ${volts(f.vgs)} a neodebírá vůbec žádný proud. ${q.label} pustí ${formatAmps(Math.abs(f.id))} a nechá si jen ${volts(f.vds)}. Teď pusť.`) };
      }
      return { level: 'info', text: t('The MOSFET is on, but the LED has no path through it: + → 470 Ω → LED (+ leg first) → drain (D); source (S) → −.', 'MOSFET je sepnutý, ale LED přes něj nemá cestu: + → 470 Ω → LED (nožičkou + napřed) → drain (D); source (S) → −.') };
    }
    if (f.floating && ledThroughFet(ctx.sim, ctx.circuit)) {
      return { level: 'good', text: t(`Still on, and nothing is connected to the gate! It keeps ${volts(f.vgs)} of charge, like a tiny capacitor. Now fit 100 kΩ from the gate to the source (or −), and hold and release the button again.`, `Pořád svítí, a přitom k gate nic nevede! Drží si náboj ${volts(f.vgs)}, jako malinký kondenzátor. Teď dej 100 kΩ z gate na source (nebo na −) a znovu podrž a pusť tlačítko.`) };
    }
    if (l.has('stays') && !f.floating) return { level: 'good', text: t('The pull-down holds the gate at the source: let go, and it is off at once. Hold and release to see it.', 'Pull-down drží gate na source: pustíš a je hned zavřený. Podrž a pusť, ať to vidíš.') };
    return { level: 'info', text: t('Build + → 470 Ω → LED → drain, source → −, and gate → 10 kΩ → button → +. Then hold the button.', 'Postav + → 470 Ω → LED → drain, source → − a gate → 10 kΩ → tlačítko → +. Pak podrž tlačítko.') };
  },
};

// ---------------------------------------------------------------- FET-0-2 Where it wakes up

/** 2N7000 (S G D at f20 f21 f22) with its LED on the drain; a 10 kΩ pot from + to − drives the gate, turned nearly down. */
const FET_THRESHOLD_PARTS: Part[] = [
  { id: 'q1', kind: 'fet', label: 'Q1', legs: ['f20', 'f22'], fet: '2N7000' },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j20', 'bn20'], color: '#1F1F1F' },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['g24', 'g22'] },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h24', 'h28'], ohms: 470 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j28', 'bp28'], color: '#C9281C' },
  { id: 'rv1', kind: 'pot', label: 'RV1', legs: ['f10', 'f12'], ohms: 10000, pos: 0.9 },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j10', 'bp10'], color: '#C9281C' },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['j12', 'bn12'], color: '#1F1F1F' },
  { id: 'w5', kind: 'wire', label: 'W5', legs: ['i11', 'i21'], color: '#2856C4' },
];
/** The probes on a FET's gate (red) and source (black): the reading, and the FET. */
function gateReading(ctx: GoalCtx): { v: number; q: Part; f: FetState } | null {
  if (!vMode(ctx)) return null;
  for (const q of fets(ctx.circuit)) {
    const n = fetNets(ctx.sim, q);
    const f = ctx.sim.fets.get(q.id);
    if (n && f && probesOnNets(ctx, n.g, n.s)) return { v: ctx.reading?.value ?? 0, q, f };
  }
  return null;
}
const d1Amps = (ctx: GoalCtx): number => ctx.sim.current.get('d1') ?? 0;

export const FET_THRESHOLD: ChallengeDef = {
  id: 'fet-threshold',
  title: t('Where it wakes up', 'Kde se probudí'),
  brief: t('RV1 sets Q1’s gate voltage. Measure it, red probe on the gate (column 21), black on the source (column 20), and turn RV1 slowly up: first a gate voltage that does nothing, then the moment the LED starts to glow, then fully on.', 'RV1 nastavuje napětí gate Q1. Měř ho, červený hrot na gate (sloupec 21), černý na source (sloupec 20), a pomalu otáčej RV1 nahoru: nejdřív napětí gate, které nic neudělá, pak okamžik, kdy LED začne svítit, pak úplně sepnutý.'),
  success: t('Up to about 2 V nothing; then within a few tenths of a volt the LED went from dark to full brightness, and from 4 V on Q1 was a switch with almost nothing across it. That knee is the gate threshold, and every MOSFET has its own: always drive the gate well past it.', 'Asi do 2 V nic; pak během pár desetin voltu přešla LED ze tmy do plného jasu, a od 4 V byl Q1 spínač, na kterém skoro nic nezbylo. To koleno je prahové napětí gate a každý MOSFET má svoje: vždycky budi gate pořádně nad něj.'),
  battery: BATTERY,
  initial: FET_THRESHOLD_PARTS,
  meter: true,
  toolbox: [],
  goals: [
    { id: 'below', label: t('1–2 V on the gate: a voltage, yet the LED stays dark', '1–2 V na gate: napětí tam je, a LED přesto tmavá'), latch: true, met: (ctx) => { const g = gateReading(ctx); return Boolean(g && g.v >= 1 && g.v <= 2 && d1Amps(ctx) < LED_MODEL.dimA); } },
    { id: 'edge', label: t('Measure the gate as the LED just glows (1–5 mA)', 'Změř gate, když LED právě začne svítit (1–5 mA)'), latch: true, met: (ctx) => { const g = gateReading(ctx); const i = d1Amps(ctx); return Boolean(g && i >= 0.001 && i <= 0.005); } },
    { id: 'full', label: t('Over 4 V on the gate: fully on, under 0.1 V left across drain–source', 'Přes 4 V na gate: úplně sepnutý, mezi drainem a source pod 0.1 V'), latch: true, met: (ctx) => { const g = gateReading(ctx); return Boolean(g && g.v > 4 && g.f.region === 'ohmic' && g.f.vds < 0.1); } },
  ],
  knowledge: [THRESHOLD_CARD, FET_REGIONS_CARD, MOSFET_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx) ?? troubleHint(ctx);
    if (trouble) return trouble;
    if (ctx.meter?.mode !== 'V') return { level: 'info', text: t('Turn the dial to V.', 'Otoč přepínač na V.') };
    const g = gateReading(ctx);
    if (!g) return { level: 'info', text: t('Red probe on Q1’s gate (column 21, or anywhere on the blue wire), black on its source (column 20, or the − rail).', 'Červený hrot na gate Q1 (sloupec 21, nebo kamkoli na modrý drát), černý na jeho source (sloupec 20, nebo lištu −).') };
    const i = d1Amps(ctx);
    const l = ctx.latched ?? new Set<string>();
    const now = t(`Gate ${volts(g.v)}, LED ${formatAmps(i)}.`, `Gate ${volts(g.v)}, LED ${formatAmps(i)}.`);
    if (g.v < 1) return { level: 'info', text: `${now} ${t('Turn RV1 up a little (its slider), to between 1 and 2 V.', 'Otoč RV1 trochu nahoru (jeho jezdcem), mezi 1 a 2 V.')}` };
    if (i < LED_MODEL.dimA) return { level: 'good', text: `${now} ${t('A voltage on the gate, and still nothing flows: the channel is shut below the threshold. Keep turning, slowly.', 'Na gate je napětí, a pořád nic neteče: pod prahem je kanál zavřený. Otáčej dál, pomalu.')}` };
    if (i < 0.001) return { level: 'info', text: `${now} ${t('A faint glow: it is waking up. A touch more.', 'Slabé světélko: probouzí se. Ještě kousek.')}` };
    if (i <= 0.005) return { level: 'good', text: `${now} ${t('There: the threshold, give or take. A few tenths of a volt more and it is fully on.', 'Tady je práh, plus minus. O pár desetin voltu víc a je úplně sepnutý.')}` };
    if (g.f.region === 'saturation') return { level: 'info', text: `${now} ${t(`Bright, but ${g.q.label} still keeps ${volts(g.f.vds)}: it is setting the current itself (saturation). Keep going, past 4 V.`, `Svítí, ale ${g.q.label} si pořád nechává ${volts(g.f.vds)}: proud si nastavuje sám (saturace). Pokračuj, přes 4 V.`)}` };
    if (!l.has('full') && g.v <= 4) return { level: 'info', text: `${now} ${t('Nearly fully on. Past 4 V.', 'Skoro úplně sepnutý. Přes 4 V.')}` };
    return { level: 'good', text: `${now} ${t(`Fully on: only ${volts(g.f.vds)} across drain–source, about ${formatOhms(g.f.rds)}. Turning further changes almost nothing.`, `Úplně sepnutý: mezi drainem a source jen ${volts(g.f.vds)}, asi ${formatOhms(g.f.rds)}. Další otáčení skoro nic nezmění.`)}` };
  },
};

// ---------------------------------------------------------------- FET-0-3 P-channel on top

/** The P-channel MOSFET (any) feeding the motor's + lead from its drain, and how fast it runs. */
function pHighSide(sim: SimResult, ctx: GoalCtx): { q: Part; f: FetState; speed: number } | null {
  const nl = sim.netlist;
  for (const m of motors(ctx.circuit)) {
    if (nl.netOfHole(m.legs[1]) !== nl.minus) continue;
    const top = nl.netOfHole(m.legs[0]);
    for (const q of fets(ctx.circuit, 'IRF9540N')) {
      const n = fetNets(sim, q);
      const f = sim.fets.get(q.id);
      if (n && f && n.d === top && n.s === nl.plus) return { q, f, speed: motorSpeed(sim.current.get(m.id) ?? 0) };
    }
  }
  return null;
}

export const FET_HIGH: ChallengeDef = {
  id: 'fet-high',
  title: t('P-channel on top', 'Kanál P nahoře'),
  brief: t('The motor’s − lead is wired to − for good: switch its + lead with an IRF9540N P-channel MOSFET, pins G D S. Source (S) on +, drain (D) to the motor (column 17). A 10 kΩ pull-up from gate to source keeps it off; the button pulls the gate to −.', 'Vývod − motoru je natrvalo na −: jeho vývod + spínej MOSFETem IRF9540N s kanálem P, vývody G D S. Source (S) na +, drain (D) k motoru (sloupec 17). Pull-up 10 kΩ z gate na source ho drží zavřený; tlačítko stahuje gate na −.'),
  success: t('Gate 9 V below its source: fully on, the motor at full speed, and the MOSFET barely warm (a few hundredths of an ohm). Like the PNP on the high side, only no base current: the pull-up and the button carry under a milliamp, just to move a voltage.', 'Gate 9 V pod source: úplně sepnutý, motor na plné otáčky a MOSFET skoro studený (pár setin ohmu). Jako PNP na straně plusu, jen bez proudu báze: pull-up a tlačítko vedou pod miliampér, jen aby posunuly napětí.'),
  battery: BATTERY,
  initial: HS_PARTS,
  toolbox: [{ kind: 'fet', fet: 'IRF9540N' }, { kind: 'button' }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'run', label: t('Hold the button: full speed, the MOSFET fully on', 'Drž tlačítko: plné otáčky, MOSFET úplně sepnutý'), latch: true, met: (ctx) => { const hs = buttonsHeld(ctx.circuit) ? pHighSide(ctx.sim, ctx) : null; return Boolean(hs && hs.speed >= 0.9 && hs.f.region === 'ohmic'); } },
    {
      id: 'stops',
      label: t('Let go: the motor stops', 'Pusť: motor se zastaví'),
      met: (ctx) => {
        if (!ctx.circuit.parts.some((p) => p.kind === 'button')) return false;
        const { held, free } = holdThenRelease(ctx);
        return (pHighSide(held, ctx)?.speed ?? 0) >= 0.9 && motors(ctx.circuit).every((m) => motorSpeed(free.current.get(m.id) ?? 0) === 0);
      },
    },
    { id: 'pullup', label: t('A 10 kΩ pull-up from gate to source', 'Pull-up 10 kΩ z gate na source'), met: (ctx) => fets(ctx.circuit, 'IRF9540N').some((q) => { const n = fetNets(ctx.sim, q); return Boolean(n && resistorBetween(ctx, n.g, n.s)); }) },
    noBurnt,
  ],
  knowledge: [PMOS_CARD, HIGH_SIDE_CARD, GATE_CHARGE_CARD],
  hint(ctx) {
    const h = fetHint(ctx, 'IRF9540N');
    if (h) return h;
    const q = fets(ctx.circuit, 'IRF9540N')[0];
    const n = fetNets(ctx.sim, q);
    const nl = ctx.sim.netlist;
    if (n && n.s !== nl.plus) return { level: 'info', text: t(`${q.label}’s source (S, the right pin) goes straight to +, its drain (D, the middle) to the motor’s + lead in column 17.`, `Source ${q.label} (S, pravý vývod) jde přímo na +, jeho drain (D, prostřední) k vývodu + motoru ve sloupci 17.`) };
    const hs = pHighSide(ctx.sim, ctx);
    if (!hs) return { level: 'info', text: t(`Join ${q.label}’s drain (D, the middle pin) to column 17, the motor’s + lead.`, `Spoj drain ${q.label} (D, prostřední vývod) se sloupcem 17, vývodem + motoru.`) };
    if (buttonsHeld(ctx.circuit)) {
      if (hs.f.vgs < FET_MODELS.IRF9540N.vth) return { level: 'info', text: t(`The button is held, but the gate is only ${volts(hs.f.vgs)} below the source. Wire the gate (G, the left pin) → button → −.`, `Tlačítko držíš, ale gate je jen ${volts(hs.f.vgs)} pod source. Zapoj gate (G, levý vývod) → tlačítko → −.`) };
      return { level: 'good', text: t(`The gate is ${volts(hs.f.vgs)} below the source: fully on, ${formatAmps(Math.abs(hs.f.id))} to the motor with only ${volts(hs.f.vds)} lost. Now let go.`, `Gate je ${volts(hs.f.vgs)} pod source: úplně sepnutý, ${formatAmps(Math.abs(hs.f.id))} do motoru a ztratí se jen ${volts(hs.f.vds)}. Teď pusť.`) };
    }
    if (hs.speed > 0 && hs.f.floating) return { level: 'warn', text: t('It keeps running with the button released: the gate floats and keeps its charge. Fit the 10 kΩ pull-up from the gate to the source (+).', 'Běží dál i s puštěným tlačítkem: gate plave a drží si náboj. Dej pull-up 10 kΩ z gate na source (+).') };
    return { level: 'info', text: t('Hold the button to run the motor, then let go.', 'Podrž tlačítko, ať motor běží, pak pusť.') };
  },
};

// ---------------------------------------------------------------- FET-1 Logic-Level

/**
 * A "3.3 V pin": a divider 18 kΩ over 10 kΩ (column 7, about 3.2 V) wired to column 14. The
 * motor's + lead is on +, its − lead wired to column 15; column 16 goes to −. A TO-220 MOSFET in
 * f14–f16 (G D S) completes it.
 */
const LV_PARTS: Part[] = [
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['g3', 'g7'], ohms: 18000 },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j3', 'bp3'], color: '#C9281C' },
  { id: 'r2', kind: 'resistor', label: 'R2', legs: ['h7', 'h11'], ohms: 10000 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j11', 'bn11'], color: '#1F1F1F' },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['i7', 'i14'], color: '#2856C4' },
  { id: 'm1', kind: 'motor', label: 'M1', legs: ['g22', 'g19'] },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['j22', 'bp22'], color: '#C9281C' },
  { id: 'w5', kind: 'wire', label: 'W5', legs: ['h19', 'h15'], color: '#E0A020' },
  { id: 'w6', kind: 'wire', label: 'W6', legs: ['j16', 'bn16'], color: '#1F1F1F' },
];
/** A MOSFET of that model carrying the motor's current from its drain: where its gate is, how fast the motor runs. */
function lvDrive(ctx: GoalCtx, model: FetModel): { q: Part; f: FetState; gate: 'pin' | 'plus' | 'other'; speed: number } | null {
  const nl = ctx.sim.netlist;
  const m = motors(ctx.circuit)[0];
  if (!m) return null;
  const pin = nl.netOfHole('h7');
  const low = nl.netOfHole(m.legs[1]);
  for (const q of fets(ctx.circuit, model)) {
    const n = fetNets(ctx.sim, q);
    const f = ctx.sim.fets.get(q.id);
    if (!n || !f || n.d !== low || n.s !== nl.minus) continue;
    return { q, f, gate: n.g === pin ? 'pin' : n.g === nl.plus ? 'plus' : 'other', speed: motorSpeed(ctx.sim.current.get(m.id) ?? 0) };
  }
  return null;
}

export const LV_PIN: ChallengeDef = {
  id: 'lv-pin',
  title: t('From a 3.3 V pin', 'Z pinu s 3.3 V'),
  brief: t('The divider R1/R2 stands in for a 3.3 V microcontroller pin, already wired to column 14. Plug a MOSFET into f14–f16 (G D S) to run the motor: first the IRFZ44N, then the IRLZ44N. Then put the IRFZ44N back with its gate on 9 V: move the blue wire’s end from column 7 to the + rail.', 'Dělič R1/R2 zastupuje pin mikrokontroléru s 3.3 V, už vedený do sloupce 14. Zastrč MOSFET do f14–f16 (G D S), ať motor běží: nejdřív IRFZ44N, pak IRLZ44N. Pak vrať IRFZ44N s gate na 9 V: přesuň konec modrého drátu ze sloupce 7 na lištu +.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Logic-Level', 'Logická úroveň'),
    body: t('Two power MOSFETs, the same case, the same pins, the same 50 A rating; the names differ by one letter. Drive them both from a microcontroller pin and only one of them does anything. The datasheet says why, if you know which line to read.', 'Dva výkonové MOSFETy, stejné pouzdro, stejné vývody, stejných 50 A; názvy se liší jedním písmenem. Budi je oba z pinu mikrokontroléru a něco udělá jen jeden z nich. Katalogový list říká proč, když víš, který řádek číst.'),
    tools: [t('IRFZ44N and IRLZ44N', 'IRFZ44N a IRLZ44N'), t('DC motor 9 V', 'Motor 9 V')],
    knowledge: [t('Logic-level MOSFETs', 'MOSFETy pro logickou úroveň'), t('A gate takes nothing', 'Gate nic neodebírá')],
  },
  success: t('The IRFZ44N’s threshold sits above 3.2 V: from the pin it never woke up, from 9 V it was fully on. The IRLZ44N was fully on from the pin. Driving a MOSFET straight from a 3.3 V or 5 V microcontroller: pick a logic-level one, and check R DS(on) at your gate voltage.', 'Práh IRFZ44N leží nad 3.2 V: z pinu se vůbec neprobudil, z 9 V byl úplně sepnutý. IRLZ44N byl úplně sepnutý už z pinu. Budíš-li MOSFET přímo z mikrokontroléru s 3.3 V nebo 5 V: vyber typ pro logickou úroveň a zkontroluj R DS(on) pro své napětí gate.'),
  battery: BATTERY,
  initial: LV_PARTS,
  toolbox: [{ kind: 'fet', fet: 'IRFZ44N' }, { kind: 'fet', fet: 'IRLZ44N' }],
  goals: [
    { id: 'std', label: t('IRFZ44N, gate on the pin: the motor does not even start', 'IRFZ44N, gate na pinu: motor se ani nerozběhne'), latch: true, met: (ctx) => { const d = lvDrive(ctx, 'IRFZ44N'); return Boolean(d && d.gate === 'pin' && d.speed === 0 && d.f.region === 'off'); } },
    { id: 'logic', label: t('IRLZ44N, gate on the same pin: full speed', 'IRLZ44N, gate na stejném pinu: plné otáčky'), latch: true, met: (ctx) => { const d = lvDrive(ctx, 'IRLZ44N'); return Boolean(d && d.gate === 'pin' && d.speed >= 0.9 && d.f.region === 'ohmic'); } },
    { id: 'tenv', label: t('IRFZ44N, gate on 9 V: full speed too', 'IRFZ44N, gate na 9 V: taky plné otáčky'), latch: true, met: (ctx) => { const d = lvDrive(ctx, 'IRFZ44N'); return Boolean(d && d.gate === 'plus' && d.speed >= 0.9 && d.f.region === 'ohmic'); } },
    noBurnt,
  ],
  knowledge: [LOGIC_LEVEL_CARD, GATE_DIVIDER_CARD, THRESHOLD_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const l = ctx.latched ?? new Set<string>();
    const d = lvDrive(ctx, 'IRLZ44N') ?? lvDrive(ctx, 'IRFZ44N');
    if (!d) {
      const q = fets(ctx.circuit)[0];
      if (q && ctx.sim.fets.get(q.id)?.region === 'reversed') return { level: 'warn', text: t(`${q.label} is turned round: its source ended up on the motor. Select it and press Flip.`, `${q.label} je otočený: jeho source skončil u motoru. Vyber ho a stiskni Otočit.`) };
      const next = !l.has('std') ? 'IRFZ44N' : !l.has('logic') ? 'IRLZ44N' : 'IRFZ44N';
      return { level: 'info', text: t(`Plug the ${next} into f14, f15, f16: gate on column 14, drain on 15 (the motor), source on 16 (−).`, `Zastrč ${next} do f14, f15, f16: gate do sloupce 14, drain do 15 (motor), source do 16 (−).`) };
    }
    const name = fetModel(d.q);
    const now = t(`${name}: gate ${volts(d.f.vgs)}, motor ${Math.round(d.speed * 100)} %.`, `${name}: gate ${volts(d.f.vgs)}, motor ${Math.round(d.speed * 100)} %.`);
    if (d.gate === 'other') return { level: 'info', text: `${now} ${t('Its gate should be on the pin (column 7, the blue wire) or, for the last step, on +.', 'Jeho gate má být na pinu (sloupec 7, modrý drát), nebo v posledním kroku na +.')}` };
    if (name === 'IRFZ44N' && d.gate === 'pin') return { level: 'good', text: `${now} ${t('Dead: 3.2 V does not reach its threshold (up to 4 V). Swap it for the IRLZ44N.', 'Mrtvo: 3.2 V nedosáhne jeho prahu (až 4 V). Vyměň ho za IRLZ44N.')}` };
    if (name === 'IRLZ44N') {
      const then = l.has('tenv') ? '' : ` ${t('Now the IRFZ44N again, its gate on + (move the blue wire’s end from column 7 to the + rail).', 'Teď zase IRFZ44N, s gate na + (přesuň konec modrého drátu ze sloupce 7 na lištu +).')}`;
      return { level: 'good', text: `${now} ${t(`Fully on from the very same pin, ${volts(d.f.vds)} lost.`, `Úplně sepnutý z úplně stejného pinu, ztratí se ${volts(d.f.vds)}.`)}${then}` };
    }
    return { level: 'good', text: `${now} ${t('With 9 V on its gate the IRFZ44N is fully on too: it was only ever a question of gate voltage.', 'S 9 V na gate je úplně sepnutý i IRFZ44N: celé to byla jen otázka napětí gate.')}` };
  },
};

// ---------------------------------------------------------------- FET-2 H-Bridge

/**
 * The left half-bridge, ready: Q1 IRF9540N (G D S at f2–f4, source on +), Q2 IRLZ44N (f6–f8, source
 * on −), drains joined (output A, wired up to the motor's red lead in column 14), gates joined and
 * fed by S1's COM (A to +, B to −). The motor's other lead (column 17) waits for output B.
 */
const HB_PARTS: Part[] = [
  { id: 'q1', kind: 'fet', label: 'Q1', legs: ['f2', 'f4'], fet: 'IRF9540N' },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j4', 'bp4'], color: '#C9281C' },
  { id: 'q2', kind: 'fet', label: 'Q2', legs: ['f6', 'f8'], fet: 'IRLZ44N' },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j8', 'bn8'], color: '#1F1F1F' },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['h3', 'h7'], color: '#E0A020' },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['i2', 'i6'], color: '#2856C4' },
  { id: 's1', kind: 'spdt', label: 'S1', legs: ['f10', 'f12'] },
  { id: 'w5', kind: 'wire', label: 'W5', legs: ['j10', 'bp10'], color: '#C9281C' },
  { id: 'w6', kind: 'wire', label: 'W6', legs: ['j12', 'bn12'], color: '#1F1F1F' },
  { id: 'w7', kind: 'wire', label: 'W7', legs: ['g11', 'g6'], color: '#2856C4' },
  { id: 'm1', kind: 'motor', label: 'M1', legs: ['b14', 'b17'] },
  { id: 'w8', kind: 'wire', label: 'W8', legs: ['e14', 'g7'], color: '#E0A020' },
];
/** The bridge with its two change-over switches set: the motor's current (legs[0] → legs[1]) and the battery's. */
function bridgeWith(ctx: GoalCtx, a: boolean | null, b: boolean | null): { motor: number; battery: number } | null {
  const sw = spdts(ctx.circuit);
  const m = motors(ctx.circuit)[0];
  if (sw.length !== 2 || !m || fets(ctx.circuit).length < 4) return null;
  const set = [a, b];
  const sim = a === null ? ctx.sim : simulate({ ...ctx.circuit, parts: ctx.circuit.parts.map((p) => { const k = sw.indexOf(p); return k >= 0 ? { ...p, closed: set[k] ?? false } : p; }) });
  return { motor: sim.current.get(m.id) ?? 0, battery: sim.batteryCurrent };
}
/** The motor runs at full speed one way (1) or the other (−1), all the battery's current through it; 0 otherwise. */
function bridgeSpin(r: { motor: number; battery: number } | null): -1 | 0 | 1 {
  if (!r || motorSpeed(r.motor) < 0.9 || Math.abs(r.battery - Math.abs(r.motor)) > Math.abs(r.motor) * 0.05) return 0;
  return r.motor > 0 ? 1 : -1;
}

export const HB_SPIN: ChallengeDef = {
  id: 'hb-spin',
  title: t('Either way round', 'Na obě strany'),
  brief: t('The left half of the bridge is built: Q1 (P-channel) from +, Q2 (N-channel) from −, drains joined to the motor’s red lead, gates joined and set by S1. Build the right half the same way, its output on the motor’s other lead (column 17, upper half), its own switch S2. Then make the motor spin one way, the other way, and stop.', 'Levá polovina můstku je hotová: Q1 (kanál P) od +, Q2 (kanál N) od −, drainy spojené s červeným vývodem motoru, gate spojené a nastavované S1. Postav pravou polovinu stejně, její výstup na druhý vývod motoru (sloupec 17, horní polovina), s vlastním přepínačem S2. Pak roztoč motor na jednu stranu, na druhou a zastav ho.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('H-Bridge', 'H-můstek'),
    body: t('One transistor switches a motor on and off. To reverse it you must swap its leads, and four switches round the motor can do that: an H-bridge. Every robot wheel, every electric window and every drill’s reverse switch has one.', 'Jeden tranzistor motor zapne a vypne. Abys ho obrátil, musíš mu prohodit vývody, a to zvládnou čtyři spínače kolem motoru: H-můstek. Má ho každé kolo robota, každé elektrické okénko a přepínač směru u každé vrtačky.'),
    tools: [t('IRF9540N P-channel and IRLZ44N N-channel MOSFETs', 'MOSFETy IRF9540N s kanálem P a IRLZ44N s kanálem N'), t('Two change-over switches', 'Dva přepínače')],
    knowledge: [t('The H-bridge', 'H-můstek'), t('Shoot-through', 'Průstřel')],
  },
  success: t('Each half-bridge ties its output to + or to −, never both: one P-channel or one N-channel conducts. Outputs different: the motor runs, either way round. Outputs alike: it stops, and the battery gives nothing. A motor driver chip is exactly this, with a dead time so the two of one side never conduct at once.', 'Každý polomůstek připojí svůj výstup na +, nebo na −, nikdy na obojí: vede jeden kanál P, nebo jeden kanál N. Výstupy různé: motor běží, tak či onak. Výstupy stejné: stojí a baterie nedává nic. Čip budiče motoru je přesně tohle, s mrtvou dobou, aby oba jedné strany nikdy nevedly naráz.'),
  battery: BATTERY,
  initial: HB_PARTS,
  toolbox: [{ kind: 'fet', fet: 'IRF9540N' }, { kind: 'fet', fet: 'IRLZ44N' }, { kind: 'spdt' }],
  goals: [
    { id: 'fwd', label: t('The motor spins one way, at full speed', 'Motor se točí na jednu stranu, na plné otáčky'), latch: true, met: (ctx) => bridgeSpin(bridgeWith(ctx, null, null)) === 1 },
    { id: 'rev', label: t('Flip a switch: it spins the other way', 'Přepni: točí se na druhou stranu'), latch: true, met: (ctx) => bridgeSpin(bridgeWith(ctx, null, null)) === -1 },
    {
      id: 'stop',
      label: t('Both switches alike: it stops, the battery gives nothing', 'Oba přepínače stejně: stojí, baterie nedává nic'),
      met: (ctx) => [false, true].every((k) => { const r = bridgeWith(ctx, k, k); return Boolean(r && motorSpeed(r.motor) === 0 && r.battery < 0.001); }) && bridgeSpin(bridgeWith(ctx, true, false)) !== 0,
    },
    noBurnt,
  ],
  knowledge: [HBRIDGE_CARD, SHOOT_CARD, PMOS_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const sw = spdts(ctx.circuit);
    if (fets(ctx.circuit).length < 4) return { level: 'info', text: t('The right half: an IRF9540N with its source (S, right pin) on +, an IRLZ44N with its source (S, right pin) on −. Join their drains (D, middle pins), then join their drains to column 17 in the upper half, the motor’s other lead.', 'Pravá polovina: IRF9540N se source (S, pravý vývod) na +, IRLZ44N se source (S, pravý vývod) na −. Spoj jejich drainy (D, prostřední vývody) a pak drainy se sloupcem 17 v horní polovině, druhým vývodem motoru.') };
    if (sw.length < 2) return { level: 'info', text: t('Now its switch: a change-over switch with A on +, B on −, and COM to both new gates (G, left pins), joined.', 'Teď jeho přepínač: přepínač s A na +, B na − a COM na obě nové gate (G, levé vývody), spojené.') };
    const fl = fets(ctx.circuit).find((q) => ctx.sim.fets.get(q.id)?.floating);
    if (fl) return { level: 'warn', text: t(`${fl.label}’s gate is connected to nothing: it keeps whatever charge it had. Wire it to its switch’s COM, together with its partner’s gate.`, `Gate ${fl.label} není nikam připojená: drží si náboj, jaký měla. Připoj ji ke COM svého přepínače, spolu s gate jeho partnera.`) };
    const now = bridgeWith(ctx, null, null);
    if (now && now.battery > 0.3) return { level: 'warn', text: t(`The battery gives ${formatAmps(now.battery)}, far more than the motor takes: both transistors of one side conduct, a short through them. Each side’s two gates must be joined, so only one can be on.`, `Baterie dává ${formatAmps(now.battery)}, mnohem víc, než bere motor: vedou oba tranzistory jedné strany, zkrat přes ně. Obě gate každé strany musí být spojené, aby mohl vést jen jeden.`) };
    const spin = bridgeSpin(now);
    const l = ctx.latched ?? new Set<string>();
    if (spin === 0) {
      if (now && motorSpeed(now.motor) === 0) return { level: 'info', text: t('Both outputs sit at the same voltage now, so the motor stands. Flip one switch.', 'Oba výstupy teď sedí na stejném napětí, takže motor stojí. Přepni jeden přepínač.') };
      return { level: 'info', text: t('The motor turns, but not at full speed through the bridge. Check that each output reaches the motor straight from the joined drains.', 'Motor se točí, ale ne na plné otáčky přes můstek. Zkontroluj, že každý výstup vede k motoru přímo ze spojených drainů.') };
    }
    const other = spin === 1 ? !l.has('rev') : !l.has('fwd');
    return { level: 'good', text: other ? t(`Spinning, ${formatAmps(Math.abs(now!.motor))} through the motor. Flip one switch to reverse it.`, `Točí se, motorem teče ${formatAmps(Math.abs(now!.motor))}. Přepni jeden přepínač a obrať ho.`) : t('Both ways done. Now set both switches alike: it stops, and the battery’s current drops to nothing.', 'Oba směry hotové. Teď dej oba přepínače stejně: zastaví se a proud z baterie klesne na nulu.') };
  },
};

// ---------------------------------------------------------------- FET-3 JFET

/** The JFET with a lit LED on its drain, and its nets. */
function jfetLed(ctx: GoalCtx): { q: Part; f: FetState; n: { d: string; g: string; s: string } } | null {
  for (const q of fets(ctx.circuit, '2N5457')) {
    const n = fetNets(ctx.sim, q);
    const f = ctx.sim.fets.get(q.id);
    if (n && f && f.id > 0) return { q, f, n };
  }
  return null;
}

export const JF_ON: ChallengeDef = {
  id: 'jf-on',
  title: t('Normally on', 'Normálně otevřený'),
  brief: t('Wire + → 470 Ω → LED → the 2N5457’s drain (D). Its pins: D S G. Source (S) to −, gate (G) to − as well: nothing drives the gate, and the LED lights anyway. Then lift the source off −: 10 kΩ from source to −, the gate staying on −.', 'Zapoj + → 470 Ω → LED → drain (D) 2N5457. Jeho vývody: D S G. Source (S) na −, gate (G) taky na −: gate nic nebudí, a LED stejně svítí. Pak zvedni source z −: 10 kΩ ze source na −, gate zůstane na −.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: 'JFET',
    body: t('The MOSFET is off until its gate opens a channel. The junction FET is the other way round: its channel is open from the start, and its gate can only squeeze it shut. That makes it the simplest current source there is.', 'MOSFET je zavřený, dokud mu gate neotevře kanál. Tranzistor JFET je to obráceně: kanál má otevřený od začátku a gate ho umí jen zaškrtit. Proto je to nejjednodušší zdroj proudu, jaký existuje.'),
    tools: [t('N-channel JFET (2N5457)', 'JFET s kanálem N (2N5457)')],
    knowledge: [t('The JFET', 'JFET'), t('A JFET current source', 'Zdroj proudu s JFETem')],
  },
  success: t('Gate on source: about 3 mA, the full I DSS, with no drive at all. With 10 kΩ under the source, the current lifts the source about 1.2 V above the gate, and the channel is pinched nearly shut: a tenth of a milliamp. The gate never conducts; it only ever sits below the source.', 'Gate na source: asi 3 mA, plný I DSS, bez jakéhokoli buzení. S 10 kΩ pod source proud zvedne source asi 1.2 V nad gate a kanál je skoro zaškrcený: desetina miliampéru. Gate nikdy nevede; vždycky jen sedí pod source.'),
  battery: BATTERY,
  toolbox: [{ kind: 'fet', fet: '2N5457' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'on', label: t('Gate and source both on −: the LED lights, nothing driving it', 'Gate i source na −: LED svítí, nic ji nebudí'), latch: true, met: (ctx) => { const j = jfetLed(ctx); return Boolean(j && j.n.g === j.n.s && j.n.s === ctx.sim.netlist.minus && j.f.id >= LED_MODEL.litA && ledLit(ctx)); } },
    { id: 'pinch', label: t('10 kΩ under the source: the gate 1 V or more below it, the LED nearly dark', '10 kΩ pod source: gate 1 V a víc pod ní, LED skoro tmavá'), latch: true, met: (ctx) => { const j = jfetLed(ctx); return Boolean(j && j.n.g === ctx.sim.netlist.minus && j.n.s !== j.n.g && j.f.vgs < -1 && j.f.id < 3e-4); } },
    noBurnt,
  ],
  knowledge: [JFET_CARD, FET_REGIONS_CARD],
  hint(ctx) {
    const h = fetHint(ctx, '2N5457');
    if (h) return h;
    const q = fets(ctx.circuit, '2N5457')[0];
    const f = ctx.sim.fets.get(q.id)!;
    const n = fetNets(ctx.sim, q);
    const nl = ctx.sim.netlist;
    const l = ctx.latched ?? new Set<string>();
    if (!n || f.id < 1e-5) return { level: 'info', text: t('Give the drain a path from +: + → 470 Ω → LED (+ leg first) → drain (D, the left pin). Source (S, middle) and gate (G, right) to −.', 'Dej drainu cestu z +: + → 470 Ω → LED (nožičkou + napřed) → drain (D, levý vývod). Source (S, prostřední) a gate (G, pravý) na −.') };
    if (n.g !== nl.minus) return { level: 'info', text: t(`${formatAmps(f.id)} flows. Wire the gate (G, the right pin) to −.`, `Teče ${formatAmps(f.id)}. Připoj gate (G, pravý vývod) na −.`) };
    if (n.s === nl.minus) {
      const then = l.has('pinch') ? '' : ` ${t('Now 10 kΩ from source to −, instead of the wire.', 'Teď 10 kΩ ze source na −, místo drátu.')}`;
      return { level: 'good', text: `${t(`${formatAmps(f.id)} with the gate on the source: the channel is wide open by itself.`, `${formatAmps(f.id)} s gate na source: kanál je sám od sebe dokořán.`)}${then}` };
    }
    return { level: 'good', text: t(`The source sits ${volts(-f.vgs)} above the gate, and only ${formatAmps(f.id)} gets through: the gate pinches the channel. More resistor, less current.`, `Source sedí ${volts(-f.vgs)} nad gate a projde jen ${formatAmps(f.id)}: gate zaškrcuje kanál. Víc odporu, méně proudu.`) };
  },
};

/** JFET D S G at f10–f12: gate on −, 220 Ω from source to −, an LED on the drain (cathode in column 10, anode in column 8). A resistor from + (column 3) to column 8 completes it. */
const JF_STEADY_PARTS: Part[] = [
  { id: 'q1', kind: 'fet', label: 'Q1', legs: ['f10', 'f12'], fet: '2N5457' },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j12', 'bn12'], color: '#1F1F1F' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h11', 'h15'], ohms: 220 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j15', 'bn15'], color: '#1F1F1F' },
  { id: 'd1', kind: 'led', label: 'D1', legs: ['g8', 'g10'] },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j3', 'bp3'], color: '#C9281C' },
];
/** The load resistor (any but R1) carrying the LED's current, the current, and the JFET's state. */
function steadyLoad(ctx: GoalCtx): { r: Part; i: number; f: FetState } | null {
  const q = fets(ctx.circuit, '2N5457')[0];
  const f = q && ctx.sim.fets.get(q.id);
  const i = ctx.sim.current.get('d1') ?? 0;
  if (!f || i < LED_MODEL.litA) return null;
  const r = resistors(ctx.circuit).find((x) => x.id !== 'r1' && Math.abs(Math.abs(ctx.sim.current.get(x.id) ?? 0) - i) < i * 0.02);
  return r ? { r, i, f } : null;
}
/** What the JFET would pass with no load resistor at all (its own current, set by R1 alone). */
function steadyIdeal(ctx: GoalCtx, load: Part): number {
  const parts = ctx.circuit.parts.map((p) => (p.id === load.id ? { ...p, kind: 'wire' as const } : p));
  return simulate({ ...ctx.circuit, parts }).current.get('d1') ?? 0;
}
const steadyWith = (ctx: GoalCtx, ohms: number): boolean => {
  const s = steadyLoad(ctx);
  return Boolean(s && s.r.ohms === ohms && s.f.region === 'saturation' && Math.abs(s.i - steadyIdeal(ctx, s.r)) < s.i * 0.05);
};

export const JF_STEADY: ChallengeDef = {
  id: 'jf-steady',
  title: t('A steady current', 'Stálý proud'),
  brief: t('Q1’s gate is on −, R1 (220 Ω) sits under its source: it lets about 1.7 mA through. Put a resistor from column 3 (+) to column 8, the LED’s + leg: first 470 Ω, then 2.2 kΩ. The LED’s current hardly changes. Then try 4.7 kΩ.', 'Gate Q1 je na −, pod jeho source sedí R1 (220 Ω): pustí asi 1.7 mA. Dej rezistor ze sloupce 3 (+) do sloupce 8, k nožičce + LED: nejdřív 470 Ω, pak 2.2 kΩ. Proud LED se skoro nezmění. Pak zkus 4.7 kΩ.'),
  success: t('470 Ω or 2.2 kΩ, the LED got the same 1.7 mA: the JFET took up whatever voltage the load left. With 4.7 kΩ the load wanted more than 9 V for that current; the JFET ran out of room (ohmic) and the current fell. Two parts, a steady current: LED strings, chargers and test gear use exactly this.', '470 Ω nebo 2.2 kΩ, LED dostala stejných 1.7 mA: JFET si vzal napětí, které zátěž nechala. Se 4.7 kΩ by zátěž pro ten proud chtěla víc než 9 V; JFETu došlo místo (odporová oblast) a proud klesl. Dvě součástky, stálý proud: přesně tohle používají řetězce LED, nabíječky i měřicí přístroje.'),
  battery: BATTERY,
  initial: JF_STEADY_PARTS,
  toolbox: [{ kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 2200 }, { kind: 'resistor', ohms: 4700 }],
  goals: [
    { id: 'small', label: t('470 Ω in the load: the JFET sets the current', '470 Ω v zátěži: proud nastaví JFET'), latch: true, met: (ctx) => steadyWith(ctx, 470) },
    { id: 'big', label: t('2.2 kΩ in the load: still the same current', '2.2 kΩ v zátěži: pořád stejný proud'), latch: true, met: (ctx) => steadyWith(ctx, 2200) },
    { id: 'limit', label: t('4.7 kΩ: too much load, the current gives way', '4.7 kΩ: zátěže je moc, proud povolí'), latch: true, met: (ctx) => { const s = steadyLoad(ctx); return Boolean(s && s.r.ohms === 4700 && s.f.region === 'ohmic'); } },
    noBurnt,
  ],
  knowledge: [CCS_CARD, JFET_CARD, FET_REGIONS_CARD],
  hint(ctx) {
    const h = fetHint(ctx, '2N5457');
    if (h) return h;
    const s = steadyLoad(ctx);
    const l = ctx.latched ?? new Set<string>();
    const next = !l.has('small') ? '470 Ω' : !l.has('big') ? '2.2 kΩ' : '4.7 kΩ';
    if (!s) return { level: 'info', text: t(`Put the ${next} resistor from column 3 to column 8.`, `Dej rezistor ${next} ze sloupce 3 do sloupce 8.`) };
    const now = t(`${formatOhms(s.r.ohms ?? 0)}: the LED gets ${formatAmps(s.i)}, Q1 keeps ${volts(s.f.vds)}.`, `${formatOhms(s.r.ohms ?? 0)}: LED dostane ${formatAmps(s.i)}, Q1 si nechá ${volts(s.f.vds)}.`);
    if (s.f.region === 'ohmic') return { level: 'good', text: `${now} ${t('Too little left for Q1: it is fully open and can no longer hold the current. That is the current source’s limit.', 'Na Q1 zbylo příliš málo: je úplně otevřený a proud už neudrží. To je mez zdroje proudu.')}` };
    const then = l.has('limit') ? '' : ` ${t(`Next: ${next}.`, `Další: ${next}.`)}`;
    return { level: 'good', text: `${now} ${t('Q1 takes whatever the load leaves and keeps the current.', 'Q1 si vezme, co zátěž nechá, a proud udrží.')}${then}` };
  },
};

// ====================================================================== Diodes: stack of drops

/** Three or more diodes conducting the same current (in series), and the probes across all of them: their total drop and current. */
function measuredStack(ctx: GoalCtx): { v: number; i: number } | null {
  if (!vMode(ctx)) return null;
  const on = diodes(ctx.circuit).filter((d) => dState(ctx, d).i > 5e-4);
  for (const d of on) {
    const i = dState(ctx, d).i;
    const chain = on.filter((x) => Math.abs(dState(ctx, x).i - i) < i * 0.02);
    if (chain.length < 3) continue;
    const v = chain.reduce((sum, x) => sum + dState(ctx, x).v, 0);
    if (Math.abs(readV(ctx) - v) < 0.05 && v > 1.6 && v < 2.5) return { v, i };
  }
  return null;
}

const STACK_CARD: KnowledgeCard = {
  title: t('Drops that hardly move', 'Úbytky, které se skoro nehnou'),
  wiki: 'Diode#Voltage_reference',
  html: t('<p>A conducting diode’s drop changes only about 0.06 V for <b>ten times</b> the current. Three in series make a rough voltage reference: about 2 V, almost whatever the resistor.</p><p>A resistor would do the opposite: ten times the current, ten times the voltage.</p>', '<p>Úbytek na vodivé diodě se při <b>desetkrát</b> větším proudu změní jen asi o 0.06 V. Tři diody v sérii tvoří hrubou napěťovou referenci: asi 2 V, skoro bez ohledu na rezistor.</p><p>Rezistor by se choval opačně: desetkrát větší proud, desetkrát větší napětí.</p>'),
};

export const DI_STACK: ChallengeDef = {
  id: 'di-stack',
  title: t('Stack of drops', 'Sloupec úbytků'),
  brief: t('Build + → resistor → three 1N4001 diodes in series → −, and measure across all three diodes: about 2 V. Then change the resistor so ten times less current flows, and measure again.', 'Postav + → rezistor → tři diody 1N4001 v sérii → − a změř napětí na všech třech diodách: asi 2 V. Pak vyměň rezistor, aby tekl desetkrát menší proud, a změř znovu.'),
  success: t('Ten times less current, yet the stack’s voltage dropped by only a couple of tenths of a volt. That is why diodes (and LEDs) need a resistor to set their current, and why a string of them makes a cheap voltage reference.', 'Desetkrát menší proud, a napětí na sloupci kleslo jen o pár desetin voltu. Proto diody (i LED) potřebují rezistor, který nastaví jejich proud, a proto řada diod dělá levnou napěťovou referenci.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'diode' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 4700 }],
  goals: [
    { id: 'big', label: t('With 470 Ω feeding it (about 15 mA): measure across the stack', 'Při napájení přes 470 Ω (asi 15 mA): změř napětí na sloupci'), latch: true, met: (ctx) => (measuredStack(ctx)?.i ?? 0) > 0.01 },
    { id: 'small', label: t('With 4.7 kΩ (about 1.5 mA): measure it again', 'Se 4.7 kΩ (asi 1.5 mA): změř znovu'), latch: true, met: (ctx) => { const m = measuredStack(ctx); return Boolean(m && m.i < 0.003); } },
    noBurnt,
  ],
  knowledge: [STACK_CARD, DROP_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx) ?? diodeHint(ctx);
    if (trouble) return trouble;
    const m = measuredStack(ctx);
    if (m) return { level: 'good', text: `${t(`${m.v.toFixed(2)} V across the stack at ${formatAmps(m.i)}.`, `${m.v.toFixed(2)} V na sloupci při ${formatAmps(m.i)}.`)} ${ctx.latched?.has('big') && ctx.latched?.has('small') ? '' : t('Now swap the resistor and measure again.', 'Teď vyměň rezistor a změř znovu.')}` };
    const on = diodes(ctx.circuit).filter((d) => dState(ctx, d).i > 5e-4);
    if (on.length >= 3) return { level: 'info', text: t('The diodes conduct. Dial to V, red probe on the first diode’s anode, black on the last one’s band side.', 'Diody vedou. Přepínač na V, červený hrot na anodu první diody, černý na stranu s proužkem u poslední.') };
    if (diodes(ctx.circuit).some((d) => blocking(ctx, d))) return { level: 'info', text: t('A diode is in backwards and blocks the chain: every band must point towards −.', 'Jedna dioda je obráceně a blokuje řetězec: každý proužek musí mířit k −.') };
    return { level: 'info', text: t('Chain them band to plain end: + → resistor → D → D → D → −, every band towards −.', 'Řaď je proužkem ke konci bez proužku: + → rezistor → D → D → D → −, každý proužek k −.') };
  },
};

const blocking = (ctx: GoalCtx, d: Part): boolean => Math.abs(dState(ctx, d).i) < 1e-5 && dState(ctx, d).v < -0.5;

// ====================================================================== Diode Logic

const AND_CARD: KnowledgeCard = {
  title: t('A diode AND gate', 'Diodové hradlo AND'),
  wiki: 'Diode_logic#AND_logic_gate',
  html: t('<p>A resistor pulls the output up to +. Each input hangs on it through a diode, band towards the input. Any input at − pulls the output down to 0.7 V, through its diode. Only when <b>every</b> input is at +, the diodes block and the output stays high: AND.</p><p>The change-over switches are the inputs: COM goes to the diode, A and B to − and +.</p>', '<p>Rezistor vytahuje výstup nahoru k +. Každý vstup je k němu připojený přes diodu, proužkem ke vstupu. Kterýkoli vstup na − stáhne výstup přes svou diodu dolů na 0.7 V. Jen když je <b>každý</b> vstup na +, diody blokují a výstup zůstane nahoře: AND.</p><p>Vstupy jsou přepínače: COM vede k diodě, A a B k − a +.</p>'),
};

/** Two change-over switches, the LED lit in exactly one of the four positions, each other position pulled down through a diode. */
function diodeAnd(ctx: GoalCtx): boolean {
  const cs = controls(ctx.circuit);
  if (cs.length !== 2 || cs.some((p) => p.kind !== 'spdt')) return false;
  let litCount = 0;
  for (let mask = 0; mask < 4; mask++) {
    const closed = new Set(cs.filter((_, i) => mask & (1 << i)).map((p) => p.id));
    const parts = ctx.circuit.parts.map((p) => (p.kind === 'spdt' ? { ...p, closed: closed.has(p.id) } : p));
    const sim = simulate({ ...ctx.circuit, parts });
    const lit = leds(ctx.circuit).some((l) => ['lit', 'hot'].includes(sim.led.get(l.id) ?? ''));
    if (lit) litCount++;
    else if (!diodes(ctx.circuit).some((d) => (sim.diodes.get(d.id)?.i ?? 0) > 5e-4)) return false;
  }
  return litCount === 1;
}

export const DL_AND: ChallengeDef = {
  id: 'dl-and',
  title: t('AND from diodes', 'AND z diod'),
  brief: t('Two change-over switches are the inputs, one LED the output. Make the LED light only in one combination of the two switches (both “on”), with two diodes and a pull-up resistor, not by putting the switches in series.', 'Dva přepínače jsou vstupy, jedna LED výstup. Zařiď, aby LED svítila jen při jedné kombinaci obou přepínačů (oba „zapnuto“), pomocí dvou diod a pull-up rezistoru, ne zapojením přepínačů do série.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Diode Logic', 'Diodová logika'),
    body: t('Before transistors were cheap, computers did their logic with diodes and resistors. The alarm panel was already an OR gate; now build an AND.', 'Dokud tranzistory nebyly levné, počítače dělaly logiku z diod a rezistorů. Poplachový panel už byl hradlo OR; teď postav AND.'),
    tools: [t('Change-over switches as inputs', 'Přepínače jako vstupy'), t('Diode 1N4001', 'Dioda 1N4001')],
    knowledge: [t('Pull-up resistor', 'Pull-up rezistor'), t('Diode AND', 'Diodové AND'), t('Diode OR', 'Diodové OR')],
  },
  success: t('Any input at − pulls the output down through its diode; only with both at + do the diodes block and the pull-up lights the LED. One resistor and a diode per input: an AND gate.', 'Kterýkoli vstup na − stáhne výstup přes svou diodu dolů; jen když jsou oba na +, diody blokují a pull-up rozsvítí LED. Jeden rezistor a jedna dioda na vstup: hradlo AND.'),
  battery: BATTERY,
  toolbox: [{ kind: 'spdt' }, { kind: 'diode' }, { kind: 'led' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'and', label: t('The LED lights in only one of the four switch positions, the others pulled down through a diode', 'LED svítí jen v jedné ze čtyř poloh přepínačů, ostatní stáhne dolů dioda'), met: diodeAnd },
    { id: 'on', label: t('Flip the switches: see the LED on', 'Přepni přepínače: LED svítí'), latch: true, met: (ctx) => diodeAnd(ctx) && ledSafe(ctx) },
    { id: 'off', label: t('Flip one back: the LED goes off', 'Jeden přepni zpět: LED zhasne'), latch: true, met: (ctx) => Boolean(ctx.latched?.has('on')) && diodeAnd(ctx) && !ledLit(ctx) },
    noBurnt,
  ],
  knowledge: [AND_CARD, STEER_CARD, SPDT_CARD],
  hint(ctx) {
    const d = diodeHint(ctx) ?? troubleHint(ctx);
    if (d) return d;
    const cs = controls(ctx.circuit);
    if (cs.length < 2) return { level: 'info', text: t('Place two change-over switches: COM (middle) is the input’s output, A to the − rail, B to the + rail.', 'Umísti dva přepínače: COM (prostřední vývod) je výstup tohoto vstupu, A k liště −, B k liště +.') };
    if (cs.length > 2 || cs.some((p) => p.kind !== 'spdt')) return { level: 'info', text: t('Exactly two change-over switches, no other switches or buttons.', 'Přesně dva přepínače, žádné jiné spínače ani tlačítka.') };
    if (diodeAnd(ctx)) {
      const l = ctx.latched ?? new Set<string>();
      if (!l.has('on')) return { level: 'good', text: t('Wired as an AND. Flip both switches to their “on” side and watch the LED.', 'Zapojeno jako AND. Přepni oba přepínače do polohy „zapnuto“ a sleduj LED.') };
      if (!l.has('off')) return { level: 'good', text: t('On! Now flip one switch back.', 'Svítí! Teď jeden přepínač přepni zpět.') };
      return { level: 'good', text: t('An AND gate from two diodes and a resistor.', 'Hradlo AND ze dvou diod a rezistoru.') };
    }
    return { level: 'info', text: t('+ rail → 1 kΩ → output node → LED → −. From the output node, a diode to each switch’s COM, band towards COM.', 'Lišta + → 1 kΩ → výstupní uzel → LED → −. Z výstupního uzlu dioda ke COM každého přepínače, proužkem ke COM.') };
  },
};

// ====================================================================== Rectifiers: capacitors

const caps = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'capacitor' && !p.burnt);
const rippleOf = (t: number[]): number => Math.max(...t) - Math.min(...t);
const SMOOTH_CARD: KnowledgeCard = {
  title: t('A reservoir', 'Zásobník'),
  wiki: 'Rectifier#Rectifier_output_smoothing',
  html: t('<p>A capacitor across the load fills up at every peak and, while the diode blocks, feeds the load from what it stored. The bumps become a nearly flat DC with a small saw-tooth on top: the <b>ripple</b>.</p>', '<p>Kondenzátor paralelně k zátěži se při každé špičce nabije a zatímco dioda blokuje, napájí zátěž z toho, co si uložil. Z hrbolků se stane skoro rovné stejnosměrné napětí s malou pilou navrchu: <b>zvlnění</b>.</p>'),
};
const CAP_CARD: KnowledgeCard = {
  title: t('Electrolytic capacitors', 'Elektrolytické kondenzátory'),
  wiki: 'Electrolytic_capacitor',
  html: t('<p>Big values (µF and more) in a small can, but <b>polarised</b>: the stripe marks the <b>−</b> leg. Backwards, the thin oxide layer breaks down, the can heats up and pops.</p><p>Ours are rated 25 V.</p>', '<p>Velké kapacity (µF a víc) v malém pouzdře, ale <b>polarizované</b>: pruh označuje vývod <b>−</b>. Obráceně zapojenému se prorazí tenká vrstva oxidu, pouzdro se zahřeje a bouchne.</p><p>Naše jsou na 25 V.</p>'),
};
const RIPPLE_CARD: KnowledgeCard = {
  title: t('How big a capacitor?', 'Jak velký kondenzátor?'),
  wiki: 'Ripple_(electrical)',
  html: t('<p>Between peaks the capacitor alone feeds the load: ripple ≈ <b>I ÷ (f × C)</b>. A half-wave rectifier on 50 Hz refills 50 times a second: 10 mA from 100 µF sags 10 mA ÷ (50 × 100 µF) = 2 V. Twice the current, twice the ripple; twice the capacitance, half.</p>', '<p>Mezi špičkami napájí zátěž jen kondenzátor: zvlnění ≈ <b>I ÷ (f × C)</b>. Jednocestný usměrňovač na 50 Hz dobíjí 50krát za sekundu: 10 mA ze 100 µF poklesne o 10 mA ÷ (50 × 100 µF) = 2 V. Dvojnásobný proud, dvojnásobné zvlnění; dvojnásobná kapacita, poloviční.</p>'),
};
const capHint = (ctx: GoalCtx): Hint | null => {
  const popped = ctx.sim.newlyBurnt.map((id) => ctx.circuit.parts.find((p) => p.id === id)).find((p) => p?.kind === 'capacitor');
  if (popped) return { level: 'bad', text: t(`Bang! ${popped.label} went in backwards and popped. The stripe marks −: it goes to the − rail side, the other leg to the diode’s band side.`, `Bum! ${popped.label} byl zapojený obráceně a bouchl. Pruh označuje −: patří na stranu lišty −, druhý vývod na stranu diody s proužkem.`) };
  const dead = ctx.circuit.parts.find((p) => p.kind === 'capacitor' && p.burnt);
  if (dead) return { level: 'warn', text: t(`${dead.label} is ruined. Remove it (select it, Delete) and fit a fresh one, stripe to −.`, `${dead.label} je zničený. Odstraň ho (vyber ho, Smazat) a dej nový, pruhem k −.`) };
  return null;
};
const RE_HALF_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'd1', kind: 'diode', label: 'D1', legs: ['g5', 'g9'] },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h9', 'h14'], ohms: 1000 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j14', 'bn14'], color: '#1F1F1F' },
];

export const RE_SMOOTH: ChallengeDef = {
  id: 're-smooth',
  title: t('Fill the gaps', 'Vyplň mezery'),
  brief: t('A half-wave rectifier feeds R1. Look at its bumps on the scope, then add a capacitor across R1 (stripe to −) so the ripple drops under 0.5 V.', 'Jednocestný usměrňovač napájí R1. Podívej se osciloskopem na jeho hrbolky, pak přidej paralelně k R1 kondenzátor (pruhem k −), aby zvlnění kleslo pod 0.5 V.'),
  success: t('The capacitor tops up at every peak and carries R1 through the gaps: nearly flat DC, just a small saw-tooth left.', 'Kondenzátor se při každé špičce dobije a převede R1 přes mezery: skoro rovné stejnosměrné napětí, zbyde jen malá pila.'),
  battery: AC_9V,
  initial: RE_HALF_PARTS,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'capacitor', uf: 10 }, { kind: 'capacitor', uf: 100 }, { kind: 'capacitor', uf: 470 }],
  goals: [
    {
      id: 'bumps',
      label: t('Look at R1 without a capacitor: bumps', 'Podívej se na R1 bez kondenzátoru: hrbolky'),
      latch: true,
      met: (ctx) => {
        const t = traceAcrossAnyResistor(ctx);
        return Boolean(t && Math.min(...t) > -0.3 && Math.min(...t) < 1 && Math.max(...t) > 7);
      },
    },
    {
      id: 'smooth',
      label: t('With a capacitor: ripple under 0.5 V', 'S kondenzátorem: zvlnění pod 0.5 V'),
      latch: true,
      met: (ctx) => {
        const t = traceAcrossAnyResistor(ctx);
        return Boolean(t && caps(ctx.circuit).length > 0 && Math.min(...t) > 6 && rippleOf(t) < 0.5);
      },
    },
    noBurnt,
  ],
  knowledge: [SMOOTH_CARD, CAP_CARD, RIPPLE_CARD, SCOPE_CARD],
  hint(ctx) {
    const h = capHint(ctx) ?? diodeHint(ctx);
    if (h) return h;
    const tr = traceAcrossAnyResistor(ctx);
    if (!tr) return { level: 'info', text: t('Put the scope probes across R1: red on column 9, black on column 14.', 'Připoj sondy osciloskopu na R1: červenou do sloupce 9, černou do sloupce 14.') };
    const r = rippleOf(tr);
    if (caps(ctx.circuit).length === 0) return { level: 'info', text: t(`Bumps from 0 to ${signed(Math.max(...tr), 1)} V. Add a capacitor: + leg on column 9, − leg (stripe) to the − rail.`, `Hrbolky od 0 do ${signed(Math.max(...tr), 1)} V. Přidej kondenzátor: vývod + do sloupce 9, vývod − (pruh) na lištu −.`) };
    if (r < 0.5) return { level: 'good', text: t(`Ripple ${r.toFixed(2)} V on ${signed(Math.max(...tr), 1)} V: smooth enough.`, `Zvlnění ${r.toFixed(2)} V při ${signed(Math.max(...tr), 1)} V: dost hladké.`) };
    return { level: 'info', text: t(`Ripple ${r.toFixed(2)} V: the capacitor empties too far between peaks. Try a bigger one.`, `Zvlnění ${r.toFixed(2)} V: kondenzátor se mezi špičkami vybije příliš. Zkus větší.`) };
  },
};

export const RE_LOAD: ChallengeDef = {
  id: 're-load',
  title: t('Heavy load', 'Velká zátěž'),
  brief: t('R1 is now 220 Ω: it takes four times the current, and the 100 µF capacitor cannot keep up. Get the ripple across R1 under 1 V, without changing R1.', 'R1 má teď 220 Ω: bere čtyřikrát větší proud a kondenzátor 100 µF nestíhá. Sniž zvlnění na R1 pod 1 V, aniž bys R1 měnil.'),
  success: t('More current drains the capacitor faster between peaks: the ripple grows with the load. A bigger reservoir (or several in parallel) brings it back down.', 'Větší proud vybije kondenzátor mezi špičkami rychleji: zvlnění roste se zátěží. Větší zásobník (nebo několik paralelně) ho zase srazí dolů.'),
  battery: AC_9V,
  initial: [
    ...RE_HALF_PARTS.map((p) => (p.id === 'r1' ? { ...p, ohms: 220 } : p)),
    { id: 'c1', kind: 'capacitor', label: 'C1', legs: ['f9', 'f11'], uf: 100 },
    { id: 'w3', kind: 'wire', label: 'W3', legs: ['j11', 'bn11'], color: '#1F1F1F' },
  ],
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'capacitor', uf: 100 }, { kind: 'capacitor', uf: 470 }, { kind: 'capacitor', uf: 1000 }],
  goals: [
    {
      id: 'sag',
      label: t('See the big ripple with 100 µF', 'Podívej se na velké zvlnění se 100 µF'),
      latch: true,
      met: (ctx) => {
        const t = traceAcrossLoad(ctx);
        return Boolean(t && rippleOf(t) > 2);
      },
    },
    {
      id: 'fixed',
      label: t('Ripple across the 220 Ω under 1 V', 'Zvlnění na 220 Ω pod 1 V'),
      latch: true,
      met: (ctx) => {
        const t = traceAcrossLoad(ctx);
        return Boolean(t && Math.min(...t) > 5 && rippleOf(t) < 1);
      },
    },
    noBurnt,
  ],
  knowledge: [RIPPLE_CARD, SMOOTH_CARD, CAP_CARD],
  hint(ctx) {
    const h = capHint(ctx) ?? diodeHint(ctx);
    if (h) return h;
    const tr = traceAcrossLoad(ctx);
    if (!tr) return { level: 'info', text: t('Put the scope probes across the 220 Ω R1: columns 9 and 14.', 'Připoj sondy osciloskopu na R1 220 Ω: sloupce 9 a 14.') };
    const r = rippleOf(tr);
    if (Math.min(...tr) > 5 && r < 1) return { level: 'good', text: t(`Ripple ${r.toFixed(2)} V: the bigger reservoir holds up under the load.`, `Zvlnění ${r.toFixed(2)} V: větší zásobník zátěž ustojí.`) };
    const total = caps(ctx.circuit).reduce((sum, c) => sum + (c.uf ?? 0), 0);
    return { level: 'info', text: t(`Ripple ${r.toFixed(2)} V with ${total} µF. Ripple ≈ I ÷ (f × C): about 37 mA ÷ 50 Hz ÷ 1 V says you need around 750 µF. Capacitors in parallel add up.`, `Zvlnění ${r.toFixed(2)} V při ${total} µF. Zvlnění ≈ I ÷ (f × C): asi 37 mA ÷ 50 Hz ÷ 1 V říká, že potřebuješ kolem 750 µF. Kondenzátory paralelně se sčítají.`) };
  },
};
/** The scope across the 220 Ω load. */
const traceAcrossLoad = (ctx: GoalCtx): number[] | null => {
  const r = resistors(ctx.circuit).find((x) => !x.burnt && x.ohms === 220 && probesAcross(ctx, x));
  return r ? ctx.sim.scope : null;
};

// ====================================================================== Bench Supply

/** The scope across a zener that is regulating. */
const traceAcrossZener = (ctx: GoalCtx): number[] | null => {
  const z = zeners(ctx.circuit).find((x) => probesAcross(ctx, x));
  return z ? ctx.sim.scope : null;
};
const steady5 = (t: number[] | null): boolean => {
  if (!t) return false;
  const a = t.map(Math.abs);
  return Math.min(...a) > 4.9 && Math.max(...a) < 5.35 && rippleOf(t) < 0.15;
};

export const BS_FIVE: ChallengeDef = {
  id: 'bs-five',
  title: t('Steady 5 V from AC', 'Stálých 5 V ze střídavého'),
  brief: t('Build a little bench supply from the AC: a bridge of four diodes, a capacitor across its output, then a resistor and the BZX55C5V1 zener. The scope across the zener must show a flat 5.1 V: ripple under 0.15 V.', 'Postav ze střídavého napětí malý laboratorní zdroj: můstek ze čtyř diod, kondenzátor na jeho výstup, pak rezistor a Zenerovu diodu BZX55C5V1. Osciloskop na Zenerově diodě musí ukázat rovných 5.1 V: zvlnění pod 0.15 V.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Bench Supply', 'Laboratorní zdroj'),
    body: t('Everything from the last few hexes in one circuit: the bridge rectifies, the capacitor smooths, the zener irons out what ripple is left. This is how simple power supplies were built for decades.', 'Všechno z posledních pár hexů v jednom obvodu: můstek usměrní, kondenzátor vyhladí, Zenerova dioda vyžehlí zbylé zvlnění. Takhle se po desetiletí stavěly jednoduché napájecí zdroje.'),
    tools: [t('Diodes 1N4001', 'Diody 1N4001'), t('Electrolytic capacitors', 'Elektrolytické kondenzátory'), t('Zener BZX55C5V1', 'Zenerova dioda BZX55C5V1')],
    knowledge: [t('Rectify, smooth, regulate', 'Usměrnit, vyhladit, stabilizovat'), t('Ripple through a zener', 'Zvlnění za Zenerovou diodou')],
  },
  success: t('Rectified, smoothed, regulated: the capacitor turns the bumps into DC with a little ripple, and the zener holds 5.1 V while the ripple lands on the series resistor.', 'Usměrněno, vyhlazeno, stabilizováno: kondenzátor udělá z hrbolků stejnosměrné napětí s trochou zvlnění a Zenerova dioda drží 5.1 V, zatímco zvlnění skončí na sériovém rezistoru.'),
  battery: AC_9V,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'diode' }, { kind: 'capacitor', uf: 470 }, { kind: 'capacitor', uf: 1000 }, { kind: 'resistor', ohms: 220 }, { kind: 'zener' }],
  goals: [
    { id: 'steady', label: t('A flat 5.1 V across the zener: ripple under 0.15 V', 'Rovných 5.1 V na Zenerově diodě: zvlnění pod 0.15 V'), latch: true, met: (ctx) => caps(ctx.circuit).length > 0 && diodes(ctx.circuit).length >= 4 && steady5(traceAcrossZener(ctx)) },
    noBurnt,
  ],
  knowledge: [
    {
      title: t('Rectify, smooth, regulate', 'Usměrnit, vyhladit, stabilizovat'),
      wiki: 'Power_supply#Linear_power_supply',
      html: t('<p><b>Bridge</b>: AC in, bumps out. <b>Capacitor</b> across the bridge’s + and −: bumps to DC with ripple. <b>Resistor + zener</b> (band to +): the zener holds 5.1 V, the resistor takes the rest, ripple included.</p>', '<p><b>Můstek</b>: dovnitř střídavé, ven hrbolky. <b>Kondenzátor</b> mezi + a − můstku: z hrbolků stejnosměrné se zvlněním. <b>Rezistor + Zenerova dioda</b> (proužkem k +): dioda drží 5.1 V, rezistor vezme zbytek, včetně zvlnění.</p>'),
    },
    BRIDGE_CARD,
    RIPPLE_CARD,
    ZENER_R_CARD,
  ],
  hint(ctx) {
    const h = capHint(ctx) ?? diodeHint(ctx);
    if (h) return h;
    const tr = traceAcrossZener(ctx);
    if (diodes(ctx.circuit).length < 4) return { level: 'info', text: t('Start with the bridge: four diodes, the rails into the two AC corners.', 'Začni můstkem: čtyři diody, lišty do dvou střídavých rohů.') };
    if (caps(ctx.circuit).length === 0) return { level: 'info', text: t('Now the capacitor, across the bridge’s + corner (two bands) and − corner, stripe to −.', 'Teď kondenzátor, mezi roh + můstku (dva proužky) a roh −, pruhem k −.') };
    if (zeners(ctx.circuit).length === 0) return { level: 'info', text: t('Last stage: + corner → 220 Ω → zener (band towards the resistor) → − corner.', 'Poslední stupeň: roh + → 220 Ω → Zenerova dioda (proužkem k rezistoru) → roh −.') };
    if (!tr) return { level: 'info', text: t('Put the scope across the zener.', 'Připoj osciloskop na Zenerovu diodu.') };
    if (steady5(tr)) return { level: 'good', text: t(`${signed(Math.min(...tr.map(Math.abs)), 2)}–${signed(Math.max(...tr.map(Math.abs)), 2)} V: rock steady.`, `${signed(Math.min(...tr.map(Math.abs)), 2)}–${signed(Math.max(...tr.map(Math.abs)), 2)} V: pevné jako skála.`) };
    return { level: 'info', text: t(`The zener sees ${signed(Math.min(...tr), 2)} to ${signed(Math.max(...tr), 2)} V. It must be backwards (band to +) and fed through the resistor from the capacitor.`, `Zenerova dioda vidí ${signed(Math.min(...tr), 2)} až ${signed(Math.max(...tr), 2)} V. Musí být v závěrném směru (proužkem k +) a napájená přes rezistor z kondenzátoru.`) };
  },
};

// ====================================================================== RLC Passives

/** Capacitors that hold their charge from moment to moment: every challenge here runs on the bench clock. */
const RLC_CAP_CARD: KnowledgeCard = {
  title: t('A capacitor stores charge', 'Kondenzátor uchovává náboj'),
  wiki: 'Capacitor', // i18n-ignore
  html: t('<p>Two plates with an insulator between: push current in and charge piles up, the voltage across it rises. Cut it off and the charge stays: a <b>capacitor holds its voltage</b> until something drains it.</p><p>How much: <b>Q = C × V</b>. 1000 µF at 9 V holds 9 mC.</p>', '<p>Dvě desky a mezi nimi izolant: pusť do něj proud a náboj se hromadí, napětí na něm roste. Přeruš proud a náboj zůstane: <b>kondenzátor drží své napětí</b>, dokud ho něco nevybije.</p><p>Kolik: <b>Q = C × V</b>. 1000 µF při 9 V pojme 9 mC.</p>'),
};
const TAU_CARD: KnowledgeCard = {
  title: t('The time constant τ = R × C', 'Časová konstanta τ = R × C'),
  wiki: 'RC_time_constant',
  html: t('<p>Through a resistor a capacitor fills fast at first, then slower and slower. After <b>τ = R × C</b> it has <b>63 %</b>, after 3τ 95 %, after 5τ it is as good as full.</p><p>1 kΩ × 1000 µF = 1 s. 10 kΩ × 470 µF = 4.7 s. Emptying through a resistor follows the same curve downwards.</p>', '<p>Přes rezistor se kondenzátor nabíjí nejdřív rychle, pak čím dál pomaleji. Po <b>τ = R × C</b> má <b>63 %</b>, po 3τ 95 %, po 5τ je prakticky plný.</p><p>1 kΩ × 1000 µF = 1 s. 10 kΩ × 470 µF = 4.7 s. Vybíjení přes rezistor jde po stejné křivce dolů.</p>'),
};
const INRUSH_CARD: KnowledgeCard = {
  title: t('Inrush', 'Nárazový proud'),
  wiki: 'Inrush_current',
  html: t('<p>An empty capacitor is, for a moment, a short circuit: straight across a battery it gulps amps. A resistor in front of it keeps the charging current sane, and sets how fast it fills.</p>', '<p>Prázdný kondenzátor je na okamžik zkrat: přímo na baterii zhltne ampéry. Rezistor před ním udrží nabíjecí proud v rozumných mezích a určí, jak rychle se nabije.</p>'),
};
const DISCHARGE_CARD: KnowledgeCard = {
  title: t('Running on the reservoir', 'Provoz ze zásobníku'),
  wiki: 'RC_circuit',
  html: t('<p>With the battery gone, the capacitor alone feeds the LED. It sags as it empties, and the LED dims and goes out once it falls under about 2.5 V.</p><p>Longer glow: more capacitance (two in parallel add up), or more resistance (less current, slower drain, dimmer light).</p>', '<p>Bez baterie napájí LED jen kondenzátor. Jak se vybíjí, jeho napětí klesá, LED slábne a zhasne, jakmile napětí spadne asi pod 2.5 V.</p><p>Delší svit: větší kapacita (dva paralelně se sčítají), nebo větší odpor (menší proud, pomalejší vybíjení, slabší světlo).</p>'),
};

const isCap = (p: Part): boolean => p.kind === 'capacitor' && !p.burnt;
const capVolts = (p: Part): number => p.vC ?? 0;
const batteryIdle = (ctx: GoalCtx): boolean => Math.abs(ctx.sim.batteryCurrent) < 1e-4;
const inductors = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'inductor' && !p.burnt);

/** A capacitor that popped: backwards, or over its voltage rating. */
const rlcCapHint = (ctx: GoalCtx): Hint | null => {
  const popped = ctx.sim.newlyBurnt.map((id) => ctx.circuit.parts.find((p) => p.id === id)).find((p) => p?.kind === 'capacitor');
  if (popped) {
    const v = ctx.sim.caps.get(popped.id) ?? 0;
    return v < 0
      ? { level: 'bad', text: t(`Bang! ${popped.label} was in backwards. The stripe marks −: towards the − rail.`, `Bum! ${popped.label} byl zapojený obráceně. Pruh označuje −: k liště −.`) }
      : { level: 'bad', text: t(`Bang! ${popped.label} is rated ${popped.ratedV ?? 25} V and got ${v.toFixed(1)} V.`, `Bum! ${popped.label} je na ${popped.ratedV ?? 25} V a dostal ${v.toFixed(1)} V.`) };
  }
  const dead = ctx.circuit.parts.find((p) => p.kind === 'capacitor' && p.burnt);
  if (dead) return { level: 'warn', text: t(`${dead.label} is ruined. Remove it (select it, Delete) and fit a fresh one.`, `${dead.label} je zničený. Odstraň ho (vyber ho, Smazat) a dej nový.`) };
  if (ctx.sim.short && ctx.circuit.parts.some(isCap)) return { level: 'warn', text: t('An empty capacitor straight across the battery gulps amps for a moment. Charge it through a resistor.', 'Prázdný kondenzátor přímo na baterii na okamžik zhltne ampéry. Nabíjej ho přes rezistor.') };
  return null;
};

/**
 * A capacitor with neither leg on the − rail sits in series with something: it fills, then blocks,
 * and once its feed is cut it has no way to empty through the rest of the circuit.
 */
function seriesCapHint(ctx: GoalCtx): Hint | null {
  const nl = ctx.sim.netlist;
  const cap = ctx.circuit.parts.find((p) => isCap(p) && p.legs.every((h) => nl.netOfHole(h) !== nl.minus));
  if (!cap) return null;
  return {
    level: 'warn',
    text: t(`${cap.label} is in series: current only flows while it fills, then it blocks, and with the button released it has no way to empty. Put its stripe (−) on the − rail and its + leg on the node after the button; the resistor and LED go from that same node to −.`, `${cap.label} je v sérii: proud teče jen, dokud se nabíjí, pak blokuje, a po puštění tlačítka se nemá kudy vybít. Dej jeho pruh (−) na lištu − a vývod + na uzel za tlačítkem; rezistor a LED vedou ze stejného uzlu k −.`),
  };
}

/**
 * The RC that charges a capacitor: a resistor from its + leg to the battery's + (directly or through a
 * switch), its − leg on the − rail. Capacitors side by side add up. τ in seconds, or null.
 */
function rcTau(ctx: GoalCtx): { tau: number; cap: Part; ohms: number; uf: number } | null {
  const nl = ctx.sim.netlist;
  const plus = nl.plus;
  // Nets a switch or button can join to +.
  const nearPlus = new Set([plus]);
  for (const p of ctx.circuit.parts) {
    if (p.kind !== 'switch' && p.kind !== 'button') continue;
    const [a, b] = p.legs.map((h) => nl.netOfHole(h));
    if (a === plus) nearPlus.add(b);
    if (b === plus) nearPlus.add(a);
  }
  for (const cap of ctx.circuit.parts.filter(isCap)) {
    const top = nl.netOfHole(cap.legs[0]);
    if (nl.netOfHole(cap.legs[1]) !== nl.minus || top === nl.minus) continue;
    const uf = ctx.circuit.parts.filter((c) => isCap(c) && nl.netOfHole(c.legs[0]) === top && nl.netOfHole(c.legs[1]) === nl.minus).reduce((sum, c) => sum + (c.uf ?? 0), 0);
    const feeds = resistors(ctx.circuit).filter((r) => {
      const [a, b] = r.legs.map((h) => nl.netOfHole(h));
      return (a === top && nearPlus.has(b)) || (b === top && nearPlus.has(a));
    });
    if (feeds.length !== 1) continue;
    const ohms = feeds[0].ohms ?? 0;
    return { tau: ohms * uf * 1e-6, cap, ohms, uf };
  }
  return null;
}

export const RLC_STORE: ChallengeDef = {
  id: 'rlc-store',
  title: t('Charge and hold', 'Nabij a podrž'),
  brief: t('Charge the 1000 µF capacitor from the battery through the 1 kΩ resistor and a switch, with the meter across it. Then switch off: does it keep its charge?', 'Nabij kondenzátor 1000 µF z baterie přes rezistor 1 kΩ a spínač, s multimetrem připojeným na něj. Pak vypni: udrží si náboj?'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('RLC Passives', 'Pasivní součástky RLC'),
    body: t('Resistors you know. Capacitors store charge and inductors fight change: things that fill up and drain away over time. On this bench the clock runs, so you can watch it happen.', 'Rezistory už znáš. Kondenzátory uchovávají náboj a cívky se brání změnám: věci, které se v čase plní a zase vyprazdňují. Na tomhle stole běží čas, takže to můžeš sledovat.'),
    tools: [t('Electrolytic capacitor 1000 µF (stripe = −)', 'Elektrolytický kondenzátor 1000 µF (proužek = −)'), t('The meter, to watch it fill', 'Multimetr, abys viděl, jak se plní')],
    knowledge: [t('Charge piles up: the voltage rises', 'Náboj se hromadí: napětí roste'), t('A capacitor holds its voltage', 'Kondenzátor si drží napětí'), t('Why a resistor in front', 'Proč před ním rezistor')],
  },
  success: t('It climbed quickly, then more and more slowly towards 9 V, and with the battery cut off it simply kept it: a capacitor holds its charge until something drains it.', 'Napětí stoupalo nejdřív rychle, pak čím dál pomaleji k 9 V, a po odpojení baterie si ho kondenzátor prostě nechal: drží náboj, dokud ho něco nevybije.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'switch' }, { kind: 'resistor', ohms: 1000 }, { kind: 'capacitor', uf: 1000 }],
  goals: [
    {
      id: 'charged',
      label: t('Charge it: the meter across the capacitor reads over 8.5 V', 'Nabij ho: multimetr na kondenzátoru ukazuje přes 8.5 V'),
      latch: true,
      met: (ctx) => ctx.circuit.parts.some((c) => isCap(c) && probesAcross(ctx, c) && ctx.meter?.mode === 'V' && Math.abs(ctx.reading?.value ?? 0) >= 8.5),
    },
    {
      id: 'held',
      label: t('Switch off: it still holds over 8 V, 3 s later', 'Vypni: ještě 3 s potom drží přes 8 V'),
      holdS: 3,
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('charged')) && batteryIdle(ctx) && ctx.circuit.parts.some((c) => isCap(c) && capVolts(c) >= 8),
    },
    noBurnt,
  ],
  knowledge: [RLC_CAP_CARD, TAU_CARD, INRUSH_CARD, CAP_CARD],
  hint(ctx) {
    const h = rlcCapHint(ctx) ?? meterTrouble(ctx) ?? troubleHint(ctx);
    if (h) return h;
    const cap = ctx.circuit.parts.find(isCap);
    if (cap && !ctx.latched?.has('charged') && cap.legs.every((x) => ctx.sim.netlist.netOfHole(x) !== ctx.sim.netlist.minus))
      return { level: 'info', text: t(`${cap.label}’s stripe (−) goes on the − rail; its + leg gets the charge through the 1 kΩ.`, `Proužek (−) kondenzátoru ${cap.label} patří na lištu −; jeho vývod + dostává náboj přes 1 kΩ.`) };
    if (!cap) return { level: 'info', text: t('+ rail → switch → 1 kΩ → capacitor (+ leg) → stripe (−) to the − rail.', 'Lišta + → spínač → 1 kΩ → kondenzátor (vývod +) → proužek (−) na lištu −.') };
    const v = capVolts(cap);
    if (!ctx.latched?.has('charged')) {
      if (ctx.meter?.mode !== 'V' || !probesAcross(ctx, cap)) return { level: 'info', text: t(`Set the meter to V and put the probes on ${cap.label}’s legs (red on +, black on the stripe side).`, `Přepni multimetr na V a dej hroty na vývody ${cap.label} (červený na +, černý na stranu s proužkem).`) };
      if (v < 0.05) return { level: 'info', text: t('Empty. Close the switch and watch the meter climb.', 'Prázdný. Sepni spínač a sleduj, jak údaj roste.') };
      return { level: 'info', text: t(`${v.toFixed(2)} V and rising, slower and slower: τ = 1 kΩ × 1000 µF = 1 s.`, `${v.toFixed(2)} V a roste, čím dál pomaleji: τ = 1 kΩ × 1000 µF = 1 s.`) };
    }
    if (!batteryIdle(ctx)) return { level: 'good', text: t(`Charged to ${v.toFixed(2)} V. Now switch off (or pull the resistor out).`, `Nabito na ${v.toFixed(2)} V. Teď vypni (nebo vytáhni rezistor).`) };
    return { level: 'good', text: t(`The battery is cut off, ${cap.label} still holds ${v.toFixed(2)} V.`, `Baterie je odpojená, ${cap.label} pořád drží ${v.toFixed(2)} V.`) };
  },
};

export const RLC_FADE: ChallengeDef = {
  id: 'rlc-fade',
  title: t('Slow goodbye', 'Pomalé loučení'),
  brief: t('A press of the button lights the LED. Make it stay lit for at least 1.5 s after you let go, on the energy a capacitor stored.', 'Stisk tlačítka rozsvítí LED. Zařiď, aby svítila ještě aspoň 1.5 s po puštění, z energie uložené v kondenzátoru.'),
  success: t('While the button is down the battery lights the LED and fills the capacitor; let go and the capacitor takes over, sagging slowly. Bigger C or more R: a longer goodbye.', 'Dokud držíš tlačítko, baterie rozsvěcuje LED a plní kondenzátor; pustíš ho a kondenzátor to převezme a pomalu slábne. Větší C nebo větší R: delší loučení.'),
  battery: BATTERY,
  toolbox: [
    { kind: 'button' },
    { kind: 'resistor', ohms: 100 },
    { kind: 'resistor', ohms: 470 },
    { kind: 'resistor', ohms: 1000 },
    { kind: 'capacitor', uf: 100 },
    { kind: 'capacitor', uf: 470 },
    { kind: 'capacitor', uf: 1000 },
    { kind: 'led' },
  ],
  goals: [
    { id: 'on', label: t('Hold the button: the LED lights', 'Drž tlačítko: LED svítí'), latch: true, met: (ctx) => ledLit(ctx) && !batteryIdle(ctx) },
    { id: 'glow', label: t('Let go: it stays lit 1.5 s on the capacitor alone', 'Pusť ho: LED svítí 1.5 s jen z kondenzátoru'), holdS: 1.5, latch: true, met: (ctx) => ledLit(ctx) && batteryIdle(ctx) },
    noBurnt,
  ],
  knowledge: [DISCHARGE_CARD, TAU_CARD, INRUSH_CARD],
  hint(ctx) {
    const h = rlcCapHint(ctx) ?? troubleHint(ctx) ?? seriesCapHint(ctx);
    if (h) return h;
    const cap = ctx.circuit.parts.find(isCap);
    if (!cap) return { level: 'info', text: t('Button from +, then 100 Ω to a node. From that node: the capacitor to − (stripe down), and a resistor + LED to −.', 'Tlačítko z +, pak 100 Ω do uzlu. Z toho uzlu: kondenzátor na − (proužkem dolů) a rezistor + LED na −.') };
    if (ledLit(ctx) && batteryIdle(ctx)) return { level: 'good', text: t(`Glowing on ${cap.label}: ${capVolts(cap).toFixed(2)} V left…`, `Svítí z ${cap.label}: zbývá ${capVolts(cap).toFixed(2)} V…`) };
    if (ctx.latched?.has('on') && !ledLit(ctx) && batteryIdle(ctx) && capVolts(cap) > 0.5)
      return { level: 'info', text: t(`It went dark with ${capVolts(cap).toFixed(1)} V left: the LED needs about 2.5 V. More capacitance, or a bigger resistor in front of the LED, stretches the goodbye.`, `Zhasla, když zbývalo ${capVolts(cap).toFixed(1)} V: LED potřebuje asi 2.5 V. Větší kapacita nebo větší rezistor před LED loučení prodlouží.`) };
    if (!ctx.latched?.has('on')) return { level: 'info', text: t('Press and hold the button: the LED should light and the capacitor fill.', 'Stiskni a drž tlačítko: LED by se měla rozsvítit a kondenzátor nabít.') };
    return { level: 'info', text: t('Let go of the button and count. τ = R × C: 470 Ω × 1000 µF is about half a second.', 'Pusť tlačítko a počítej. τ = R × C: 470 Ω × 1000 µF je asi půl sekundy.') };
  },
};

export const RLC_TAU: ChallengeDef = {
  id: 'rlc-tau',
  title: t('One time constant', 'Jedna časová konstanta'),
  brief: t('Pick a resistor and a capacitor so the capacitor takes 4.7 s to reach 63 % (τ = R × C = 4.7 s). Watch it climb on the scope, from empty past 5.7 V.', 'Vyber rezistor a kondenzátor tak, aby se kondenzátor nabil na 63 % za 4.7 s (τ = R × C = 4.7 s). Sleduj na osciloskopu, jak stoupá od nuly přes 5.7 V.'),
  success: t('R × C = 4.7 s, and the curve proves it: 63 % at one time constant, the rest coming ever more slowly.', 'R × C = 4.7 s a křivka to potvrzuje: 63 % po jedné časové konstantě, zbytek přibývá čím dál pomaleji.'),
  battery: BATTERY,
  meter: true,
  instrument: 'scope',
  toolbox: [
    { kind: 'switch' },
    { kind: 'resistor', ohms: 1000 },
    { kind: 'resistor', ohms: 4700 },
    { kind: 'resistor', ohms: 10000 },
    { kind: 'resistor', ohms: 47000 },
    { kind: 'capacitor', uf: 100 },
    { kind: 'capacitor', uf: 470 },
    { kind: 'capacitor', uf: 1000 },
  ],
  goals: [
    {
      id: 'tau',
      label: t('An RC with R × C = 4.7 s (within 10 %)', 'Článek RC s R × C = 4.7 s (s přesností 10 %)'),
      met: (ctx) => {
        const rc = rcTau(ctx);
        return Boolean(rc && rc.tau >= 4.23 && rc.tau <= 5.17);
      },
    },
    {
      id: 'empty',
      label: t('Scope across that capacitor while it is empty', 'Osciloskop na tom kondenzátoru, dokud je prázdný'),
      latch: true,
      met: (ctx) => {
        const rc = rcTau(ctx);
        return Boolean(rc && rc.tau >= 4.23 && rc.tau <= 5.17 && probesAcross(ctx, rc.cap) && Math.abs(ctx.reading?.value ?? 9) < 0.5);
      },
    },
    {
      id: 'curve',
      label: t('Charge it: watch it pass 63 % (5.7 V)', 'Nabij ho: sleduj, jak přejde 63 % (5.7 V)'),
      latch: true,
      met: (ctx) => {
        const rc = rcTau(ctx);
        return Boolean(ctx.latched?.has('empty') && rc && probesAcross(ctx, rc.cap) && (ctx.reading?.value ?? 0) >= 5.7);
      },
    },
    noBurnt,
  ],
  knowledge: [TAU_CARD, RLC_CAP_CARD, SCOPE_CARD],
  hint(ctx) {
    const h = rlcCapHint(ctx) ?? troubleHint(ctx);
    if (h) return h;
    const rc = rcTau(ctx);
    if (!rc) return { level: 'info', text: t('+ rail → switch → resistor → capacitor (+ leg) → stripe to −. One resistor feeding it; capacitors side by side add up.', 'Lišta + → spínač → rezistor → kondenzátor (vývod +) → proužek na −. Napájí ho jeden rezistor; kondenzátory vedle sebe se sčítají.') };
    const tau = `${formatOhms(rc.ohms)} × ${rc.uf} µF = ${rc.tau < 10 ? rc.tau.toFixed(2) : rc.tau.toFixed(0)} s`;
    if (rc.tau < 4.23 || rc.tau > 5.17) return { level: 'info', text: t(`${tau}: ${rc.tau < 4.7 ? 'too quick' : 'too slow'}. Aim for 4.7 s.`, `${tau}: ${rc.tau < 4.7 ? 'moc rychle' : 'moc pomalu'}. Miř na 4.7 s.`) };
    if (!probesAcross(ctx, rc.cap)) return { level: 'info', text: t(`${tau}: right. Now the scope: red probe on ${rc.cap.label}’s + leg, black on the − rail.`, `${tau}: správně. Teď osciloskop: červenou sondu na vývod + kondenzátoru ${rc.cap.label}, černou na lištu −.`) };
    if (!ctx.latched?.has('empty')) return { level: 'info', text: t(`${rc.cap.label} already holds ${capVolts(rc.cap).toFixed(1)} V. Empty it: a wire across it for a moment (then take the wire out).`, `${rc.cap.label} už drží ${capVolts(rc.cap).toFixed(1)} V. Vybij ho: na chvilku přes něj dej drát (a pak ho zase vytáhni).`) };
    if (!ctx.latched?.has('curve')) return { level: 'good', text: t(`${tau}. Close the switch and watch the curve: 5.7 V after about 4.7 s.`, `${tau}. Sepni spínač a sleduj křivku: 5.7 V asi po 4.7 s.`) };
    return { level: 'good', text: t(`${tau}, and the scope shows it.`, `${tau} a osciloskop to ukazuje.`) };
  },
};

// ---------------------------------------------------------------------- Cap Types

const RATING_V_CARD: KnowledgeCard = {
  title: t('Voltage rating', 'Jmenovité napětí'),
  wiki: 'Electrolytic_capacitor',
  html: t('<p>Every capacitor has a rated voltage printed on it. The oxide layer of an electrolytic is thinner for low ratings, which is how big values fit small cans, and above the rating it breaks down. Rule of thumb: pick a rating well above what it will see.</p>', '<p>Na každém kondenzátoru je natištěné jmenovité napětí. Oxidová vrstva elektrolytu je pro nízká napětí tenčí, proto se velké kapacity vejdou do malých pouzder, a nad jmenovitým napětím se prorazí. Pravidlo: vyber jmenovité napětí s dobrou rezervou nad tím, co na něm bude.</p>'),
};
const ENERGY_CARD: KnowledgeCard = {
  title: t('Energy in a capacitor', 'Energie v kondenzátoru'),
  wiki: 'Capacitor', // i18n-ignore
  html: t('<p><b>E = ½ × C × V²</b>. The voltage counts squared: 1000 µF at 9 V holds 40.5 mJ, at 4.5 V only a quarter of that.</p>', '<p><b>E = ½ × C × V²</b>. Napětí se počítá na druhou: 1000 µF na 9 V drží 40.5 mJ, na 4.5 V jen čtvrtinu.</p>'),
};
const CAP_SERIES_CARD: KnowledgeCard = {
  title: t('Capacitors in series and parallel', 'Kondenzátory sériově a paralelně'),
  wiki: 'Series_and_parallel_circuits',
  html: t('<p>Side by side (parallel), capacitances <b>add</b>; the voltage on each is the same. In series it goes the other way: two equal ones give <b>half</b> the capacitance, but each sees only half the voltage, so the pair stands twice the rating.</p>', '<p>Vedle sebe (paralelně) se kapacity <b>sčítají</b>; napětí je na každém stejné. V sérii je to naopak: dva stejné dají <b>poloviční</b> kapacitu, ale na každém je jen polovina napětí, takže dvojice vydrží dvojnásobek jmenovitého napětí.</p>'),
};
const CAP_KINDS_CARD: KnowledgeCard = {
  title: t('Ceramic, film, electrolytic', 'Keramický, fóliový, elektrolytický'),
  wiki: 'Capacitor_types',
  html: t('<p><b>Ceramic</b>: tiny, pF to a few µF, no polarity, for decoupling and fast signals. <b>Film</b>: stable and precise, nF to µF, no polarity. <b>Electrolytic</b>: µF to farads in a small can, but polarised and with a modest voltage rating.</p>', '<p><b>Keramický</b>: drobný, od pF do několika µF, bez polarity, na blokování napájení a rychlé signály. <b>Fóliový</b>: stabilní a přesný, od nF do µF, bez polarity. <b>Elektrolytický</b>: µF až farady v malém pouzdře, ale s polaritou a se skromným jmenovitým napětím.</p>'),
};

/** Energy stored in all capacitors on the board, in joules. */
const storedJ = (c: Circuit): number => c.parts.filter(isCap).reduce((sum, p) => sum + 0.5 * (p.uf ?? 0) * 1e-6 * capVolts(p) ** 2, 0);

export const CT_RATING: ChallengeDef = {
  id: 'ct-rating',
  title: t('Mind the rating', 'Pozor na jmenovité napětí'),
  brief: t('Store at least 40 mJ in capacitors charged from the 9 V battery. The big cans are only rated 6.3 V; the 470 µF ones take 16 V. Nothing may pop.', 'Ulož aspoň 40 mJ do kondenzátorů nabitých z 9V baterie. Velké kusy mají jmenovité napětí jen 6.3 V; ty 470 µF snesou 16 V. Nic nesmí bouchnout.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Cap Types', 'Typy kondenzátorů'),
    body: t('Capacitors come in many kinds, and every one has limits printed on it: the capacitance, and the voltage it stands. Electrolytics also care which way round they go.', 'Kondenzátorů je spousta druhů a na každém jsou natištěné jeho meze: kapacita a napětí, které vydrží. Elektrolytickým navíc záleží na tom, jak jsou otočené.'),
    tools: [t('Electrolytics 2200 µF and 1000 µF, rated 6.3 V', 'Elektrolytické 2200 µF a 1000 µF, na 6.3 V'), t('Electrolytic 470 µF, rated 16 V', 'Elektrolytický 470 µF, na 16 V')],
    knowledge: [t('Voltage rating', 'Jmenovité napětí'), t('E = ½ C V²', 'E = ½ C V²'), t('Capacitors in series and parallel', 'Kondenzátory sériově a paralelně')],
  },
  success: t('Either several 16 V cans side by side, or two 6.3 V ones in series sharing the 9 V. The rating is a hard limit; series is how you get around it.', 'Buď několik kusů na 16 V vedle sebe, nebo dva na 6.3 V v sérii, které si 9 V rozdělí. Jmenovité napětí je tvrdá mez; sériové zapojení je způsob, jak ji obejít.'),
  battery: BATTERY,
  toolbox: [{ kind: 'capacitor', uf: 2200, ratedV: 6.3 }, { kind: 'capacitor', uf: 1000, ratedV: 6.3 }, { kind: 'capacitor', uf: 470, ratedV: 16 }, { kind: 'resistor', ohms: 100 }],
  goals: [
    { id: 'store', label: t('At least 40 mJ stored, all capacitors together', 'Uloženo aspoň 40 mJ, všechny kondenzátory dohromady'), latch: true, met: (ctx) => storedJ(ctx.circuit) >= 0.04 && !ctx.circuit.parts.some((p) => p.burnt) },
    noBurnt,
  ],
  knowledge: [RATING_V_CARD, ENERGY_CARD, CAP_SERIES_CARD, CAP_KINDS_CARD],
  hint(ctx) {
    const h = rlcCapHint(ctx) ?? troubleHint(ctx);
    if (h) return h;
    const mj = storedJ(ctx.circuit) * 1000;
    if (!ctx.circuit.parts.some(isCap)) return { level: 'info', text: t('Charge capacitors from the 9 V through the 100 Ω. ½ × C × V²: 1000 µF at 9 V would be 40.5 mJ, but would it survive 9 V?', 'Nabíjej kondenzátory z 9 V přes 100 Ω. ½ × C × V²: 1000 µF na 9 V by bylo 40.5 mJ, ale přežije 9 V?') };
    if (mj >= 40) return { level: 'good', text: t(`${mj.toFixed(1)} mJ stored, nothing popped.`, `Uloženo ${mj.toFixed(1)} mJ, nic nebouchlo.`) };
    return { level: 'info', text: t(`${mj.toFixed(1)} mJ stored so far. Not enough: more capacitance, or more volts on what you have.`, `Zatím uloženo ${mj.toFixed(1)} mJ. Málo: větší kapacita, nebo víc voltů na tom, co máš.`) };
  },
};

// ---------------------------------------------------------------------- SMD Codes

const SMD_CARD: KnowledgeCard = {
  title: t('Three-digit codes', 'Třímístné kódy'),
  wiki: 'Surface-mount_technology',
  html: t('<p>Surface-mount resistors are too small for colour bands: they carry a number. Three digits: two digits, then how many zeros. <b>471</b> = 47 and one zero = 470 Ω. <b>102</b> = 1000 Ω. <b>100</b> = 10 Ω, not 100!</p>', '<p>Rezistory pro povrchovou montáž jsou na barevné proužky moc malé: nesou číslo. Tři číslice: dvě číslice a pak počet nul. <b>471</b> = 47 a jedna nula = 470 Ω. <b>102</b> = 1000 Ω. <b>100</b> = 10 Ω, ne 100!</p>'),
};
const SMD4_CARD: KnowledgeCard = {
  title: t('Four digits, and R', 'Čtyři číslice a R'),
  wiki: 'Surface-mount_technology',
  html: t('<p>Precision (1 %) parts use four digits: three digits, then the zeros. <b>4701</b> = 4700 Ω, <b>2200</b> = 220 Ω (no zeros added). An <b>R</b> marks the decimal point: <b>4R7</b> = 4.7 Ω, <b>68R0</b> = 68.0 Ω.</p>', '<p>Přesné součástky (1 %) mají čtyři číslice: tři číslice a pak nuly. <b>4701</b> = 4700 Ω, <b>2200</b> = 220 Ω (žádná nula navíc). <b>R</b> označuje desetinnou čárku: <b>4R7</b> = 4.7 Ω, <b>68R0</b> = 68.0 Ω.</p>'),
};
const smdTools = (codes: [string, number][]): ToolItem[] => codes.map(([code, ohms]) => ({ kind: 'resistor', ohms, unmarked: code, smd: true }));
/** Current of the brightest LED, in mA. */
const ledMa = (ctx: GoalCtx): number => Math.max(0, ...leds(ctx.circuit).filter((p) => !p.burnt).map((p) => ledCurrent(ctx, p) * 1000));
const smdHint = (ctx: GoalCtx, aim: string): Hint => {
  const h = troubleHint(ctx);
  if (h) return h;
  if (!leds(ctx.circuit).length) return { level: 'info', text: t('+ rail → SMD resistor → LED → − rail. Read the code to know what you are putting in.', 'Lišta + → SMD rezistor → LED → lišta −. Přečti kód, ať víš, co tam dáváš.') };
  const ma = ledMa(ctx);
  return { level: 'info', text: ma < 0.05 ? t(`The LED is dark. ${aim}`, `LED nesvítí. ${aim}`) : t(`LED at ${ma.toFixed(1)} mA. ${aim}`, `LED na ${ma.toFixed(1)} mA. ${aim}`) };
};

export const SMD_THREE: ChallengeDef = {
  id: 'smd-three',
  title: t('Three digits', 'Tři číslice'),
  brief: t('Four surface-mount resistors, known only by their printed codes. Light the LED at 10–20 mA, then dim it to 1–2.5 mA, choosing by the code.', 'Čtyři rezistory pro povrchovou montáž, poznáš je jen podle natištěného kódu. Rozsviť LED na 10–20 mA, pak ji ztlum na 1–2.5 mA, podle kódu.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('SMD Codes', 'Kódy SMD'),
    body: t('Most resistors in real products are surface-mount chips the size of a grain of sand. No room for colour bands: they wear a printed number instead. Ours sit on little carrier boards so they fit the breadboard.', 'Většina rezistorů ve skutečných výrobcích jsou čipy pro povrchovou montáž velké jako zrnko písku. Na barevné proužky není místo: místo nich nesou natištěné číslo. Naše sedí na malých destičkách, aby šly zapojit do nepájivého pole.'),
    tools: [t('SMD resistors marked 101, 471, 102 and 472', 'SMD rezistory s kódy 101, 471, 102 a 472')],
    knowledge: [t('Three-digit codes: two digits and the zeros', 'Třímístné kódy: dvě číslice a nuly'), t('Four digits, and R for the decimal point', 'Čtyři číslice a R jako desetinná čárka')],
  },
  success: t('471 is 470 Ω: bright and safe. 472 is 4.7 kΩ: a dim glow. Two digits and a number of zeros, every time.', '471 je 470 Ω: jasně a bezpečně. 472 je 4.7 kΩ: slabá záře. Pokaždé dvě číslice a počet nul.'),
  battery: BATTERY,
  toolbox: [...smdTools([['101', 100], ['471', 470], ['102', 1000], ['472', 4700]]), { kind: 'led' }],
  goals: [
    { id: 'bright', label: t('LED at 10–20 mA', 'LED na 10–20 mA'), latch: true, met: (ctx) => ledMa(ctx) >= 10 && ledMa(ctx) <= 20 },
    { id: 'dim', label: t('LED at 1–2.5 mA', 'LED na 1–2.5 mA'), latch: true, met: (ctx) => ledMa(ctx) >= 1 && ledMa(ctx) <= 2.5 },
    noBurnt,
  ],
  knowledge: [SMD_CARD, SMD4_CARD],
  hint: (ctx) => smdHint(ctx, ctx.latched?.has('bright') ? t('Now 1–2.5 mA: about (9 − 2) V ÷ 1.5 mA ≈ 4.7 kΩ. Which code is that?', 'Teď 1–2.5 mA: asi (9 − 2) V ÷ 1.5 mA ≈ 4.7 kΩ. Jaký je to kód?') : t('For 10–20 mA: (9 − 2) V ÷ 15 mA ≈ 470 Ω. Which code is that?', 'Pro 10–20 mA: (9 − 2) V ÷ 15 mA ≈ 470 Ω. Jaký je to kód?')),
};

export const SMD_FOUR: ChallengeDef = {
  id: 'smd-four',
  title: t('Four digits and R', 'Čtyři číslice a R'),
  brief: t('Precision resistors with four-digit codes. Set the LED to 3–4 mA, then to 12–14 mA (one resistor is not enough for that).', 'Přesné rezistory se čtyřmístnými kódy. Nastav LED na 3–4 mA, pak na 12–14 mA (na to jeden rezistor nestačí).'),
  success: t('2201 = 2.2 kΩ for 3.2 mA; 4700 + 68R0 = 538 Ω for 13 mA. Three digits, then the zeros; an R is the decimal point.', '2201 = 2.2 kΩ pro 3.2 mA; 4700 + 68R0 = 538 Ω pro 13 mA. Tři číslice, pak nuly; R je desetinná čárka.'),
  battery: BATTERY,
  toolbox: [...smdTools([['68R0', 68], ['4700', 470], ['1001', 1000], ['2201', 2200]]), { kind: 'led' }],
  goals: [
    { id: 'three', label: t('LED at 3–4 mA', 'LED na 3–4 mA'), latch: true, met: (ctx) => ledMa(ctx) >= 3 && ledMa(ctx) <= 4 },
    { id: 'thirteen', label: t('LED at 12–14 mA', 'LED na 12–14 mA'), latch: true, met: (ctx) => ledMa(ctx) >= 12 && ledMa(ctx) <= 14 },
    noBurnt,
  ],
  knowledge: [SMD4_CARD, SMD_CARD, SERIES_CARD],
  hint: (ctx) =>
    smdHint(ctx, ctx.latched?.has('three') ? t('Now 12–14 mA: about 7 V ÷ 13 mA ≈ 540 Ω. No single code is that; two in series add up.', 'Teď 12–14 mA: asi 7 V ÷ 13 mA ≈ 540 Ω. Žádný kód to sám není; dva v sérii se sečtou.') : t('For 3–4 mA: 7 V ÷ 3.2 mA ≈ 2.2 kΩ. Which code is that?', 'Pro 3–4 mA: 7 V ÷ 3.2 mA ≈ 2.2 kΩ. Jaký je to kód?')),
};

// ---------------------------------------------------------------------- Coils

const CELL: Battery = { volts: 1.5, rInternal: 0.3, plus: 'bp2', minus: 'bn3' };
const INDUCTOR_CARD: KnowledgeCard = {
  title: t('An inductor', 'Cívka'),
  wiki: 'Inductor', // i18n-ignore
  html: t('<p>A coil of copper wire, here around a ferrite drum. On steady DC it is just its copper: our 100 mH coil has 25 Ω. But its magnetic field <b>fights any change of current</b>: it delays the current when you switch on, and keeps it flowing when you switch off.</p>', '<p>Vinutí z měděného drátu, tady na feritovém jádře. Pro ustálený stejnosměrný proud je to jen měď: naše cívka 100 mH má 25 Ω. Její magnetické pole se ale <b>brání každé změně proudu</b>: při zapnutí proud zdrží a při vypnutí ho udržuje v toku.</p>'),
};
const COIL_KICK_CARD: KnowledgeCard = {
  title: t('Energy in the field', 'Energie v poli'),
  wiki: 'Inductance', // i18n-ignore
  html: t('<p>A coil carrying current stores energy in its field: <b>E = ½ × L × I²</b>. Open the switch and that energy has to go somewhere: the coil drives its current on through whatever path there is, at whatever voltage it takes.</p>', '<p>Cívka, kterou teče proud, uchovává energii ve svém poli: <b>E = ½ × L × I²</b>. Rozepni spínač a ta energie musí někam jít: cívka žene svůj proud dál jakoukoli cestou, která existuje, a s takovým napětím, jaké je potřeba.</p>'),
};
const BOOST_CARD: KnowledgeCard = {
  title: t('More volts than the battery', 'Víc voltů, než má baterie'),
  wiki: 'Joule_thief',
  html: t('<p>A blue LED needs about 3 V; one cell gives 1.5. But a coil’s kick is not limited by the cell: it rises until the current finds a way, here through the LED. Do it thousands of times a second and the LED looks lit: that is how a <b>boost converter</b> (or a “joule thief”) works.</p>', '<p>Modrá LED potřebuje asi 3 V; jeden článek dá 1.5. Napěťový ráz cívky ale článek neomezuje: roste, dokud si proud nenajde cestu, tady přes LED. Udělej to tisíckrát za sekundu a LED vypadá, že svítí: tak funguje <b>zvyšující měnič</b> (nebo „joule thief“).</p>'),
};

export const CL_DC: ChallengeDef = {
  id: 'cl-dc',
  title: t('Just a wire?', 'Jen drát?'),
  brief: t('Measure the inductor with the Ω range, then light the LED through the coil and the 470 Ω resistor. On steady DC, what is a coil?', 'Změř cívku na rozsahu Ω, pak rozsviť LED přes cívku a rezistor 470 Ω. Co je cívka pro ustálený stejnosměrný proud?'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Coils', 'Cívky'),
    body: t('An inductor is wire wound into a coil. Its magnetic field fights every change of current, but once the current is steady, it is only copper.', 'Cívka je drát navinutý do závitů. Její magnetické pole se brání každé změně proudu, ale jakmile se proud ustálí, je to jen měď.'),
    tools: [t('Inductor 100 mH (25 Ω of copper)', 'Cívka 100 mH (25 Ω mědi)')],
    knowledge: [t('On DC, a coil is its copper', 'Pro stejnosměrný proud je cívka jen měď'), t('It fights changes of current', 'Brání se změnám proudu'), t('E = ½ L I²', 'E = ½ L I²')],
  },
  success: t('About 25 Ω: just the copper. Steady DC goes straight through. What makes a coil special only shows when the current changes.', 'Asi 25 Ω: jen měď. Ustálený stejnosměrný proud projde rovnou. Co dělá cívku zvláštní, se ukáže, až když se proud mění.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'inductor' }, { kind: 'resistor', ohms: 470 }, { kind: 'led' }],
  goals: [
    {
      id: 'ohms',
      label: t('Measure the inductor alone with Ω', 'Změř samotnou cívku na Ω'),
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'ohm' && ctx.reading?.status === 'ok' && inductors(ctx.circuit).some((l) => probesAcross(ctx, l)) && (ctx.reading.value ?? 99) < 30,
    },
    { id: 'dc', label: t('Light the LED with the coil in its path', 'Rozsviť LED s cívkou v cestě proudu'), latch: true, met: (ctx) => ledLit(ctx) && inductors(ctx.circuit).some((l) => Math.abs(ctx.sim.current.get(l.id) ?? 0) >= 1e-3) },
    noBurnt,
  ],
  knowledge: [INDUCTOR_CARD, COIL_KICK_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const h = meterTrouble(ctx) ?? troubleHint(ctx);
    if (h) return h;
    if (!inductors(ctx.circuit).length) return { level: 'info', text: t('Put the inductor on the board, away from the rails, and measure it with the Ω range.', 'Dej cívku na desku, mimo lišty, a změř ji na rozsahu Ω.') };
    if (!ctx.latched?.has('ohms')) {
      if (ctx.meter?.mode !== 'ohm') return { level: 'info', text: t('Turn the dial to Ω, probes on the inductor’s two legs.', 'Otoč přepínač na Ω, hroty na oba vývody cívky.') };
      return { level: 'info', text: t('Probes on the inductor’s two legs, and nothing else joining them.', 'Hroty na oba vývody cívky a nic dalšího je nesmí spojovat.') };
    }
    return { level: 'info', text: t('+ rail → inductor → 470 Ω → LED → − rail.', 'Lišta + → cívka → 470 Ω → LED → lišta −.') };
  },
};

export const CL_BOOST: ChallengeDef = {
  id: 'cl-boost',
  title: t('More than the battery', 'Víc než baterie'),
  brief: t('A single 1.5 V cell cannot light a blue LED (it needs about 3 V). Run the cell’s current through the coil with a button, and put the LED where the coil’s kick can push through it when you let go.', 'Jeden článek 1.5 V modrou LED nerozsvítí (potřebuje asi 3 V). Pusť proud z článku tlačítkem přes cívku a dej LED tam, kudy ji napěťový ráz cívky protlačí, až tlačítko pustíš.'),
  success: t('Let go and the coil keeps its current flowing, through the LED, at whatever voltage that takes: a flash from a cell too weak to light it. Repeat it fast and you have a boost converter.', 'Pustíš tlačítko a cívka udrží svůj proud dál, přes LED, s takovým napětím, jaké je potřeba: záblesk z článku, který by ji sám nerozsvítil. Opakuj to rychle a máš zvyšující měnič.'),
  battery: CELL,
  toolbox: [{ kind: 'button' }, { kind: 'inductor' }, { kind: 'led', ledColor: 'blue' }],
  goals: [
    { id: 'charge', label: t('Hold the button: current builds up in the coil', 'Drž tlačítko: v cívce narůstá proud'), latch: true, met: (ctx) => inductors(ctx.circuit).some((l) => Math.abs(ctx.sim.current.get(l.id) ?? 0) >= 0.02) },
    { id: 'flash', label: t('Let go: the coil’s kick flashes the blue LED', 'Pusť ho: ráz cívky bleskne modrou LED'), latch: true, met: (ctx) => [...ctx.sim.kicks.values()].some((k) => k.flash.length > 0) },
    noBurnt,
  ],
  knowledge: [BOOST_CARD, COIL_KICK_CARD, INDUCTOR_CARD],
  hint(ctx) {
    const h = troubleHint(ctx);
    if (h) return h;
    const l = inductors(ctx.circuit)[0];
    if (!l) return { level: 'info', text: t('+ rail → button → inductor → − rail. Then the LED across the inductor.', 'Lišta + → tlačítko → cívka → lišta −. Pak LED paralelně k cívce.') };
    const kick = [...ctx.sim.kicks.values()][0];
    if (kick && !kick.flash.length) return { level: 'warn', text: t(`Kick of ${Math.abs(kick.volts).toFixed(0)} V, but no path through the LED. When the button opens, the coil pushes its current out of its − end: the LED’s + leg goes there.`, `Ráz ${Math.abs(kick.volts).toFixed(0)} V, ale žádná cesta přes LED. Když se tlačítko rozepne, cívka tlačí proud ven svým koncem −: tam patří vývod + LED.`) };
    if (ctx.latched?.has('flash')) return { level: 'good', text: t('A flash from 1.5 V.', 'Záblesk z 1.5 V.') };
    if (Math.abs(ctx.sim.current.get(l.id) ?? 0) >= 0.02) return { level: 'info', text: t(`${(Math.abs(ctx.sim.current.get(l.id) ?? 0) * 1000).toFixed(0)} mA through the coil. Now let go.`, `Cívkou teče ${(Math.abs(ctx.sim.current.get(l.id) ?? 0) * 1000).toFixed(0)} mA. Teď pusť.`) };
    return { level: 'info', text: t('Press the button to push current through the coil.', 'Stiskni tlačítko, ať cívkou poteče proud.') };
  },
};

// ====================================================================== Oscilloscope

/** Completing this challenge puts the bench scope on every bench (and in the sandbox). */
export const BENCH_SCOPE_FROM = 'osc-knobs';

/** The probes on the source's two nets, either way round. */
function probesOnSource(ctx: GoalCtx): boolean {
  const r = ctx.reading;
  const nl = ctx.sim.netlist;
  if (!r?.redNet || !r.blackNet) return false;
  return (r.redNet === nl.plus && r.blackNet === nl.minus) || (r.redNet === nl.minus && r.blackNet === nl.plus);
}
/** Both probe tips sit in holes. */
const probesIn = (ctx: GoalCtx): boolean => Boolean(ctx.reading?.redNet && ctx.reading.blackNet);
/** What the bench scope's screen shows now. */
const benchView = (ctx: GoalCtx): ScopeView | null => (ctx.scope ? scopeView(ctx.scope, ctx.sim.scope, ctx.circuit.battery.ac?.hz) : null);
/** The probes see a wave (not a flat line). */
const seesWave = (ctx: GoalCtx): boolean => {
  const t = ctx.sim.scope;
  return Boolean(t && probesIn(ctx) && t.length > 1 && Math.max(...t) - Math.min(...t) > 1);
};
const sourceHz = (ctx: GoalCtx): number => ctx.circuit.battery.ac?.hz ?? 0;
const peakToPeak = (ctx: GoalCtx): number => {
  const t = ctx.sim.scope;
  return t ? Math.max(...t) - Math.min(...t) : 0;
};

const SCREEN_CARD: KnowledgeCard = {
  title: t('Reading the screen', 'Čtení obrazovky'),
  wiki: 'Oscilloscope', // i18n-ignore
  html: t('<p>The screen is a grid of <b>divisions</b>. Up and down is voltage: the label says how many volts one division is worth (<b>V/div</b>). Left to right is time: <b>time/div</b>.</p><p>Count divisions and multiply: 3 divisions at 2 V/div is 6 V. The little scope picks its own V/div, so always read the label before the picture.</p>', '<p>Obrazovka je mřížka <b>dílků</b>. Nahoru a dolů je napětí: popisek říká, kolik voltů má jeden dílek (<b>V/dílek</b>). Zleva doprava je čas: <b>time/dílek</b>.</p><p>Spočítej dílky a vynásob: 3 dílky při 2 V/dílek jsou 6 V. Malý osciloskop si V/dílek volí sám, takže vždycky nejdřív přečti popisek, pak obrázek.</p>'),
};
const INVERT_CARD: KnowledgeCard = {
  title: t('Red minus black', 'Červená minus černá'),
  wiki: 'Voltage', // i18n-ignore
  html: t('<p>A scope draws the voltage of the red probe <b>measured from</b> the black one. Swap them and every value changes sign: the picture turns upside down.</p><p>On a bench scope the black clip is usually tied to earth, so it goes on the circuit’s 0 V and stays there.</p>', '<p>Osciloskop kreslí napětí červené sondy <b>měřené vůči</b> černé. Prohoď je a každá hodnota změní znaménko: obrázek se otočí vzhůru nohama.</p><p>U stolního osciloskopu bývá černá krokosvorka spojená s ochranným zemněním, takže patří na 0 V obvodu a zůstává tam.</p>'),
};
const VDIV_CARD: KnowledgeCard = {
  title: t('Volts per division', 'Volty na dílek'),
  wiki: 'Oscilloscope', // i18n-ignore
  html: t('<p>Too few volts per division and the wave runs off the top and bottom: the scope shows <b>CLIP</b> and you cannot see the peaks. Too many and the wave is a flat wiggle you cannot read.</p><p>Aim for a wave that fills most of the 8 divisions: a 6 V peak at 2 V/div reaches 3 divisions above the middle line.</p>', '<p>Při příliš málo voltech na dílek vlna uteče nahoře i dole z obrazovky: osciloskop ukáže <b>CLIP</b> a vrcholy nevidíš. Při příliš mnoha je z vlny plochá vlnovka, která se nedá přečíst.</p><p>Snaž se, aby vlna vyplnila většinu z 8 dílků: vrchol 6 V při 2 V/dílek sahá 3 dílky nad střední čáru.</p>'),
};
const TIMEBASE_CARD: KnowledgeCard = {
  title: t('Time per division', 'Čas na dílek'),
  wiki: 'Time_base_generator',
  html: t('<p>The <b>timebase</b> sets how fast the dot sweeps across the 10 divisions. Mains is 50 Hz: one period lasts 20 ms.</p><p class="formula">10 div × 2 ms/div = 20 ms</p><p>That is exactly one period on screen; 5 ms/div shows two and a half. At 0.5 ms/div you see only a sliver of one wave.</p>', '<p><b>Časová základna</b> určuje, jak rychle bod přejede přes 10 dílků. Síť má 50 Hz: jedna perioda trvá 20 ms.</p><p class="formula">10 div × 2 ms/dílek = 20 ms</p><p>To je na obrazovce přesně jedna perioda; 5 ms/dílek ukáže dvě a půl. Při 0.5 ms/dílek vidíš jen kousek jedné vlny.</p>'),
};
const TRIGGER_CARD: KnowledgeCard = {
  title: t('The trigger', 'Spouštění'),
  wiki: 'Oscilloscope', // i18n-ignore
  html: t('<p>The scope draws the wave again and again, many times a second. The <b>trigger</b> makes every sweep start at the same point of the wave: where it crosses the trigger level going up. Then each picture lands on the last one and it stands still.</p><p>With the level above or below the whole wave, nothing ever crosses it: each sweep starts anywhere and the picture runs.</p>', '<p>Osciloskop kreslí vlnu znovu a znovu, mnohokrát za sekundu. <b>Spouštění</b> (trigger) zařídí, že každý průběh začne ve stejném bodě vlny: tam, kde vlna stoupá přes úroveň spouštění. Pak každý obrázek padne přesně na předchozí a stojí.</p><p>Když je úroveň nad celou vlnou nebo pod ní, nic ji nikdy nepřekročí: každý průběh začne kdekoli a obrázek ujíždí.</p>'),
};
const PERIOD_CARD: KnowledgeCard = {
  title: t('Period and frequency', 'Perioda a kmitočet'),
  wiki: 'Frequency', // i18n-ignore
  html: t('<p>The <b>period</b> T is the time one whole wave takes, from one rising crossing to the next. The <b>frequency</b> is how many periods fit in a second:</p><p class="formula">f = 1 / T</p><p>20 ms gives 50 Hz; 2 ms gives 500 Hz. Two <b>time cursors</b> one period apart give T, and the scope works out 1/T for you.</p>', '<p><b>Perioda</b> T je doba jedné celé vlny, od jednoho průchodu nahoru k dalšímu. <b>Kmitočet</b> říká, kolik period se vejde do sekundy:</p><p class="formula">f = 1 / T</p><p>20 ms dává 50 Hz; 2 ms dává 500 Hz. Dva <b>časové kurzory</b> jednu periodu od sebe dají T a osciloskop ti spočítá 1/T.</p>'),
};
const PEAK_CARD: KnowledgeCard = {
  title: t('Peak, peak to peak, RMS', 'Vrchol, špička-špička, efektivní hodnota'),
  wiki: 'Root_mean_square',
  html: t('<p><b>Peak</b>: from 0 V to the top. <b>Peak to peak</b>: from the bottom to the top, twice the peak for a sine.</p><p>Mains is quoted as <b>RMS</b>, the DC voltage that would heat a resistor just as much: for a sine, peak ÷ √2. The 230 V in a socket peaks at about 325 V.</p>', '<p><b>Vrchol</b> (amplituda): od 0 V nahoru na špičku. <b>Špička-špička</b>: ode dna po vrchol, u sinusovky dvojnásobek vrcholu.</p><p>Síťové napětí se udává jako <b>efektivní hodnota</b> (RMS), tedy stejnosměrné napětí, které by rezistor ohřálo stejně: u sinusovky vrchol ÷ √2. 230 V v zásuvce má vrchol asi 325 V.</p>'),
};
const BENCH_CARD: KnowledgeCard = {
  title: t('The bench scope', 'Stolní osciloskop'),
  wiki: 'Oscilloscope', // i18n-ignore
  html: t('<p>Knobs on the right: <b>VOLTS/DIV</b>, <b>TIME/DIV</b> and the <b>TRIGGER</b> level, each with − and +. <b>AUTO</b> sets all three to fit the signal; turning any knob takes over by hand again.</p><p><b>CURS</b> switches the cursors: time (t), voltage (V), off. Drag them on the screen; the readout shows the difference.</p>', '<p>Ovladače vpravo: <b>V/DÍLEK</b>, <b>ČAS/DÍLEK</b> a úroveň <b>SPOUŠTĚNÍ</b>, každý s − a +. <b>AUTO</b> nastaví všechny tři podle signálu; otočením kteréhokoli ovladače převezmeš řízení zase ručně.</p><p><b>CURS</b> přepíná kurzory: čas (t), napětí (V), vypnuto. Táhni je po obrazovce; údaj ukazuje rozdíl.</p>'),
};

/** R1 and R2, 1 kΩ each, in series across the source: R2 gets half. */
const OSC_SERIES_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h10'], ohms: 1000 },
  { id: 'r2', kind: 'resistor', label: 'R2', legs: ['g10', 'g15'], ohms: 1000 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j15', 'bn15'], color: '#1F1F1F' },
];
/** One resistor across the source. */
const OSC_LOAD_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h12'], ohms: 1000 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j12', 'bn12'], color: '#1F1F1F' },
];

export const OSC_FIRST: ChallengeDef = {
  id: 'osc-first',
  title: t('A picture of AC', 'Obrázek střídavého proudu'),
  brief: t('The source is AC from a small transformer, feeding R1 and R2 in series. Look at the whole source on the scope, then at R2 alone. Then swap the probes.', 'Zdroj je střídavý z malého transformátoru a napájí R1 a R2 v sérii. Podívej se osciloskopem na celý zdroj, pak na samotný R2. Pak prohoď sondy.'),
  intro: {
    kicker: t('New hex · new tool', 'Nový hex · nový nástroj'),
    headline: t('Oscilloscope', 'Osciloskop'),
    body: t('A multimeter gives you one number. An oscilloscope draws the voltage as it changes, many times a second: up is +, the middle line is 0 V, time runs to the right. You start with a simple one that sets itself; a proper bench scope with knobs comes next.', 'Multimetr ti dá jedno číslo. Osciloskop kreslí napětí, jak se mění, mnohokrát za sekundu: nahoře je +, prostřední čára je 0 V, čas běží doprava. Začneš s jednoduchým, který se nastavuje sám; pořádný stolní osciloskop s ovladači přijde potom.'),
    tools: [t('Oscilloscope: CH1 (red) and GND (black)', 'Osciloskop: CH1 (červená) a GND (černá)'), t('AC source, 9 V peak, 50 Hz', 'Střídavý zdroj, vrchol 9 V, 50 Hz')],
    knowledge: [t('Reading the screen: V/div, time/div', 'Čtení obrazovky: V/dílek, time/dílek'), t('AC: + and − in turn', 'Střídavé: střídavě + a −'), t('Red minus black', 'Červená minus černá')],
  },
  success: t('AC swings to +9 V and down to −9 V, 50 times a second. R2 gets half of it, and the little scope quietly changed its V/div to show it big. Swapping the probes turns the picture upside down: the scope draws red measured from black.', 'Střídavé napětí kmitá na +9 V a dolů na −9 V, 50krát za sekundu. R2 dostane polovinu a malý osciloskop potichu změnil V/dílek, aby ji ukázal velkou. Prohození sond otočí obrázek vzhůru nohama: osciloskop kreslí červenou měřenou vůči černé.'),
  battery: AC_9V,
  initial: OSC_SERIES_PARTS,
  meter: true,
  instrument: 'scope',
  toolbox: [],
  goals: [
    { id: 'whole', label: t('Probes across the whole source: the wave swings from +9 V to −9 V', 'Sondy na celém zdroji: vlna kmitá od +9 V do −9 V'), latch: true, met: (ctx) => probesOnSource(ctx) && isSwing(ctx.sim.scope) },
    {
      id: 'half',
      label: t('Across R2 alone: the same wave, half as tall', 'Na samotném R2: stejná vlna, poloviční výšky'),
      latch: true,
      met: (ctx) => {
        const t = traceAcross(ctx, ctx.circuit.parts.find((p) => p.id === 'r2'));
        return Boolean(t && Math.max(...t.map(Math.abs)) > 4 && Math.max(...t.map(Math.abs)) < 5);
      },
    },
    {
      id: 'flip',
      label: t('Swap red and black: the wave turns upside down', 'Prohoď červenou a černou: vlna se otočí vzhůru nohama'),
      latch: true,
      met: (ctx) => {
        const t = ctx.sim.scope;
        return Boolean(t && t.length > 1 && seesWave(ctx) && t[AC_SAMPLES / 8] < -1);
      },
    },
  ],
  knowledge: [SCOPE_CARD, SCREEN_CARD, AC_CARD, INVERT_CARD],
  hint(ctx) {
    const tr = ctx.sim.scope;
    const l = ctx.latched ?? new Set<string>();
    if (!tr || !probesIn(ctx)) return { level: 'info', text: t('Drag both probe tips into holes: red on the + side of what you look at, black on its − side.', 'Zapíchni hroty obou sond do otvorů: červenou na stranu + toho, co sleduješ, černou na jeho stranu −.') };
    if (!seesWave(ctx)) return { level: 'info', text: t('A flat line at 0 V: both probes touch the same strip. Put them on two different points of the circuit.', 'Rovná čára na 0 V: obě sondy jsou na stejném pruhu. Dej je na dva různé body obvodu.') };
    const hi = Math.max(...tr);
    const lo = Math.min(...tr);
    const flipped = tr[AC_SAMPLES / 8] < -1;
    const what = probesOnSource(ctx) ? t('the whole source', 'celém zdroji') : traceAcross(ctx, ctx.circuit.parts.find((p) => p.id === 'r2')) ? 'R2' : t('that', 'tom');
    const shape = t(`${signed(hi, 1)} V to ${signed(lo, 1)} V across ${what}`, `${signed(hi, 1)} V až ${signed(lo, 1)} V na ${what}`);
    if (!l.has('whole')) return { level: 'info', text: t(`${shape}. Now the whole source: red on column 5 (or the + rail), black on the − rail.`, `${shape}. Teď celý zdroj: červenou na sloupec 5 (nebo lištu +), černou na lištu −.`) };
    if (!l.has('half')) return { level: 'info', text: t(`${shape}. Now R2 alone: its legs are in columns 10 and 15. Watch the V/div label.`, `${shape}. Teď samotný R2: jeho vývody jsou ve sloupcích 10 a 15. Sleduj popisek V/dílek.`) };
    if (!l.has('flip')) return { level: flipped ? 'good' : 'info', text: flipped ? t(`${shape}, upside down.`, `${shape}, vzhůru nohama.`) : t(`${shape}. Now swap them: red where black is, black where red is.`, `${shape}. Teď je prohoď: červenou tam, kde je černá, černou tam, kde je červená.`) };
    return { level: 'good', text: t(`${shape}${flipped ? ', upside down' : ''}.`, `${shape}${flipped ? ', vzhůru nohama' : ''}.`) };
  },
};

export const OSC_KNOBS: ChallengeDef = {
  id: 'osc-knobs',
  title: t('Turn the knobs', 'Otáčej ovladači'),
  brief: t('The bench scope is already on R1, but set all wrong: the wave is clipped, a sliver of it fills the screen and it will not stand still. Set it up by hand: volts per division, time per division, then the trigger.', 'Stolní osciloskop už je na R1, ale nastavený úplně špatně: vlna je oříznutá, obrazovku vyplňuje jen její kousek a nechce stát. Nastav ho ručně: volty na dílek, čas na dílek a pak spouštění.'),
  intro: {
    kicker: t('New tool', 'Nový nástroj'),
    headline: t('The bench scope', 'Stolní osciloskop'),
    body: t('A real bench scope does not guess: you set its scale with knobs. Learn the three that matter and it shows you anything. Finish this level and it stays on your bench: every level with a scope, and the sandbox, gets it instead of the little one.', 'Skutečný stolní osciloskop nehádá: měřítko mu nastavíš ovladači. Nauč se ty tři důležité a ukáže ti cokoli. Dokonči tuhle úroveň a zůstane ti na stole: každá úroveň s osciloskopem i sandbox dostanou místo malého právě tenhle.'),
    tools: [t('Bench scope: VOLTS/DIV, TIME/DIV, TRIGGER, AUTO, cursors', 'Stolní osciloskop: V/DÍLEK, ČAS/DÍLEK, SPOUŠTĚNÍ, AUTO, kurzory'), t('AC source, 6 V peak, 50 Hz', 'Střídavý zdroj, vrchol 6 V, 50 Hz')],
    knowledge: [t('Volts per division and clipping', 'Volty na dílek a ořezání'), t('Timebase: periods on screen', 'Časová základna: periody na obrazovce'), t('The trigger', 'Spouštění')],
  },
  success: t('2 V/div puts the 6 V peak three divisions up. At 2 or 5 ms/div one or two and a half periods fit, and with the trigger level inside the wave every sweep starts at the same place. From now on the bench scope is yours, on every bench.', 'Při 2 V/dílek je vrchol 6 V tři dílky nahoře. Při 2 nebo 5 ms/dílek se vejde jedna nebo dvě a půl periody, a s úrovní spouštění uvnitř vlny začíná každý průběh na stejném místě. Od teď je stolní osciloskop tvůj, na každém stole.'),
  battery: { ...BATTERY, volts: 6, ac: { hz: 50 } },
  initial: OSC_LOAD_PARTS,
  meter: true,
  meterStart: { red: { hole: 'g5' }, black: { hole: 'g12' } },
  instrument: 'scope',
  benchScope: true,
  scopeStart: { auto: false, vdiv: 0.5, tdiv: 5e-4, trig: 7.5 },
  toolbox: [],
  goals: [
    {
      id: 'vdiv',
      label: t('Volts/div: the wave fills at least half the height, and nothing is clipped', 'Volty/dílek: vlna vyplní aspoň půlku výšky a nic není oříznuté'),
      met: (ctx) => {
        const v = benchView(ctx);
        return Boolean(ctx.scope && !ctx.scope.auto && v?.kind === 'wave' && seesWave(ctx) && !v.clipped && Math.max(v.hi, -v.lo) / ctx.scope.vdiv >= 2);
      },
    },
    {
      id: 'tdiv',
      label: t('Time/div: one to three whole periods across the screen', 'Čas/dílek: jedna až tři celé periody přes obrazovku'),
      met: (ctx) => {
        const v = benchView(ctx);
        return Boolean(ctx.scope && !ctx.scope.auto && v?.kind === 'wave' && seesWave(ctx) && v.periods >= 0.999 && v.periods <= 3.001);
      },
    },
    {
      id: 'trig',
      label: t('Trigger: the picture stands still', 'Spouštění: obrázek stojí'),
      met: (ctx) => {
        const v = benchView(ctx);
        return Boolean(ctx.scope && !ctx.scope.auto && v?.kind === 'wave' && seesWave(ctx) && v.triggered);
      },
    },
  ],
  knowledge: [BENCH_CARD, VDIV_CARD, TIMEBASE_CARD, TRIGGER_CARD],
  hint(ctx) {
    const v = benchView(ctx);
    const st = ctx.scope;
    if (!st || !v || v.kind === 'none' || !probesIn(ctx)) return { level: 'info', text: t('Put the probes back across R1: red on column 5, black on column 12.', 'Vrať sondy na R1: červenou na sloupec 5, černou na sloupec 12.') };
    if (!seesWave(ctx)) return { level: 'info', text: t('A flat line: both probes on the same strip. Red on column 5, black on column 12.', 'Rovná čára: obě sondy na stejném pruhu. Červenou na sloupec 5, černou na sloupec 12.') };
    if (st.auto) return { level: 'info', text: t('AUTO set it all for you. Nice, but this time do it by hand: turn any knob to take over.', 'AUTO všechno nastavilo za tebe. Pěkné, ale tentokrát to udělej ručně: otoč kterýmkoli ovladačem a převezmi řízení.') };
    const peakDivs = Math.max(v.hi, -v.lo) / st.vdiv;
    if (v.clipped) return { level: 'info', text: t(`The wave runs off the screen (CLIP): at ${voltText(st.vdiv)}/div the 6 V peak would need ${peakDivs.toFixed(0)} divisions, and there are only 4 above the middle. Press + under VOLTS/DIV.`, `Vlna utíká z obrazovky (CLIP): při ${voltText(st.vdiv)}/div by vrchol 6 V potřeboval ${peakDivs.toFixed(0)} dílků a nad středem jsou jen 4. Stiskni + pod VOLTS/DIV.`) };
    if (peakDivs < 2) return { level: 'info', text: t(`A small wiggle: the peak reaches only ${peakDivs.toFixed(1)} divisions. Press − under VOLTS/DIV to make it taller.`, `Malá vlnovka: vrchol sahá jen do ${peakDivs.toFixed(1)} dílku. Stiskni − pod V/DÍLEK, ať je vyšší.`) };
    if (v.periods < 0.999) return { level: 'info', text: t(`Only ${(v.periods * 100).toFixed(0)} % of one period fits: ${timeText(st.tdiv)}/div × 10 = ${timeText(st.tdiv * 10)}, a period is 20 ms. Press + under TIME/DIV.`, `Vejde se jen ${(v.periods * 100).toFixed(0)} % jedné periody: ${timeText(st.tdiv)}/div × 10 = ${timeText(st.tdiv * 10)}, perioda je 20 ms. Stiskni + pod TIME/DIV.`) };
    if (v.periods > 3.001) return { level: 'info', text: t(`${v.periods.toFixed(1)} periods squeezed in. Press − under TIME/DIV until one to three fit.`, `Natlačeno ${v.periods.toFixed(1)} period. Mačkej − pod ČAS/DÍLEK, dokud se nevejde jedna až tři.`) };
    if (!v.triggered) return { level: 'info', text: t(`The picture runs: the trigger level (${voltText(st.trig)}, the arrow on the right) is ${st.trig >= v.hi ? 'above' : 'below'} the whole wave, so nothing triggers a sweep. Move it into the wave with ${st.trig >= v.hi ? '−' : '+'} under TRIGGER.`, `Obrázek ujíždí: úroveň spouštění (${voltText(st.trig)}, šipka vpravo) je ${st.trig >= v.hi ? 'nad' : 'pod'} celou vlnou, takže průběh nic nespustí. Posuň ji do vlny tlačítkem ${st.trig >= v.hi ? '−' : '+'} pod TRIGGER.`) };
    return { level: 'good', text: t(`Clear and steady: ${voltText(st.vdiv)}/div, ${timeText(st.tdiv)}/div, triggered at ${voltText(st.trig)} going up.`, `Čisté a stabilní: ${voltText(st.vdiv)}/div, ${timeText(st.tdiv)}/div, spouštění na ${voltText(st.trig)} při stoupání.`) };
  },
};

export const OSC_MEASURE: ChallengeDef = {
  id: 'osc-measure',
  title: t('Mystery signal', 'Záhadný signál'),
  brief: t('The label on this source is worn off. Find out what it gives: probes across R1, then the time cursors on one whole period (the scope works out the frequency), and the voltage cursors from the bottom of the wave to the top.', 'Štítek na tomhle zdroji je setřený. Zjisti, co dává: sondy na R1, pak časové kurzory na jednu celou periodu (osciloskop spočítá kmitočet) a napěťové kurzory ode dna vlny po vrchol.'),
  success: t('One period is 4 ms, so f = 1 / 4 ms = 250 Hz. The wave runs from −4 V to +4 V: 8 V peak to peak, 4 V peak, about 2.8 V RMS. A scope and two pairs of cursors tell you what a label can.', 'Jedna perioda je 4 ms, takže f = 1 / 4 ms = 250 Hz. Vlna jde od −4 V do +4 V: 8 V špička-špička, vrchol 4 V, efektivně asi 2.8 V. Osciloskop a dva páry kurzorů ti řeknou totéž co štítek.'),
  battery: { ...BATTERY, volts: 4, ac: { hz: 250 }, mystery: true },
  initial: OSC_LOAD_PARTS,
  meter: true,
  instrument: 'scope',
  benchScope: true,
  toolbox: [],
  goals: [
    { id: 'look', label: t('Probes across R1: the mystery wave on screen', 'Sondy na R1: záhadná vlna na obrazovce'), latch: true, met: (ctx) => Boolean(ctx.scope) && seesWave(ctx) },
    {
      id: 'period',
      label: t('Time cursors exactly one period apart: read the frequency', 'Časové kurzory přesně jednu periodu od sebe: odečti kmitočet'),
      latch: true,
      met: (ctx) => {
        const hz = sourceHz(ctx);
        return Boolean(ctx.scope?.cursors === 'time' && seesWave(ctx) && hz && Math.abs(cursorReadout(ctx.scope).dt * hz - 1) <= 0.03);
      },
    },
    {
      id: 'pp',
      label: t('Voltage cursors on the bottom and the top of the wave: peak to peak', 'Napěťové kurzory na dno a vrchol vlny: špička-špička'),
      latch: true,
      met: (ctx) => {
        const pp = peakToPeak(ctx);
        return Boolean(ctx.scope?.cursors === 'volts' && seesWave(ctx) && Math.abs(cursorReadout(ctx.scope).dv - pp) <= pp * 0.04);
      },
    },
  ],
  knowledge: [PERIOD_CARD, PEAK_CARD, BENCH_CARD, TIMEBASE_CARD],
  hint(ctx) {
    const st = ctx.scope;
    const l = ctx.latched ?? new Set<string>();
    if (!st || !ctx.sim.scope || !probesIn(ctx)) return { level: 'info', text: t('Put the probes across R1: red on column 5, black on column 12.', 'Dej sondy na R1: červenou na sloupec 5, černou na sloupec 12.') };
    if (!seesWave(ctx)) return { level: 'info', text: t('A flat line: both probes on the same strip. Red on column 5, black on column 12.', 'Rovná čára: obě sondy na stejném pruhu. Červenou na sloupec 5, černou na sloupec 12.') };
    const r = cursorReadout(st);
    const hz = sourceHz(ctx);
    const T = 1 / hz;
    if (!l.has('period')) {
      if (st.cursors !== 'time') return { level: 'info', text: t('Press CURS until it says CURS t: two upright cursor lines appear. Drag them onto the screen.', 'Mačkej CURS, dokud neukáže CURS t: objeví se dvě svislé čáry kurzorů. Přetáhni je na obrazovku.') };
      const ratio = r.dt / T;
      if (Math.abs(ratio - Math.round(ratio)) <= 0.03 && Math.round(ratio) > 1) return { level: 'info', text: t(`Δt ${timeText(r.dt)}: that is ${Math.round(ratio)} periods. Bring the cursors closer: from one rising crossing of the middle line to the very next.`, `Δt ${timeText(r.dt)}: celkem ${Math.round(ratio)} ${csPlural(Math.round(ratio), 'perioda', 'periody', 'period')}. Přibliž kurzory k sobě: od jednoho průchodu střední čárou nahoru k hned následujícímu.`) };
      return { level: 'info', text: t(`Δt ${timeText(r.dt)}. Put cursor 1 where the wave crosses the middle line going up, cursor 2 where it next does the same. A slower time/div gives more room; the middle of the screen is the trigger point.`, `Δt ${timeText(r.dt)}. Dej kurzor 1 tam, kde vlna stoupá přes střední čáru, kurzor 2 tam, kde to udělá příště. Pomalejší time/div dá víc místa; střed obrazovky je bod spouštění.`) };
    }
    if (!l.has('pp')) {
      if (st.cursors !== 'volts') return { level: 'info', text: t(`Period found: ${timeText(T)}, so ${hzText(hz)}. Now press CURS again for CURS V: two level cursors.`, `Perioda nalezena: ${timeText(T)}, tedy ${hzText(hz)}. Teď stiskni znovu CURS pro CURS V: dva vodorovné kurzory.`) };
      return { level: 'info', text: t(`ΔV ${voltText(r.dv)}. Put one cursor on the lowest point of the wave and the other on the highest.`, `ΔV ${voltText(r.dv)}. Dej jeden kurzor na nejnižší bod vlny a druhý na nejvyšší.`) + (st.auto ? '' : t(' If the tops are clipped, turn VOLTS/DIV up first.', ' Jestli jsou vrcholy oříznuté, nejdřív zvyš V/DÍLEK.')) };
    }
    return { level: 'good', text: t(`${hzText(hz)}, ${voltText(peakToPeak(ctx))} peak to peak.`, `${hzText(hz)}, ${voltText(peakToPeak(ctx))} špička-špička.`) };
  },
};

// ====================================================================== Voltage Divider

/** A two-legged stretch of resistance between two nets: a resistor, an LDR, or one half of a pot. */
interface Link {
  part: Part;
  a: string;
  b: string;
}

function resistiveLinks(ctx: GoalCtx, kinds: readonly Part['kind'][] = ['resistor', 'ldr', 'pot']): Link[] {
  const nl = ctx.sim.netlist;
  const out: Link[] = [];
  for (const p of ctx.circuit.parts) {
    if (p.burnt || !kinds.includes(p.kind)) continue;
    if (p.kind === 'pot') {
      const pins = potPins(p.legs);
      if (!pins) continue;
      const [n1, w, n3] = pins.map((h) => nl.netOfHole(h));
      out.push({ part: p, a: n1, b: w }, { part: p, a: w, b: n3 });
    } else out.push({ part: p, a: nl.netOfHole(p.legs[0]), b: nl.netOfHole(p.legs[1]) });
  }
  return out;
}

const joins = (l: Link, x: string, y: string): boolean => (l.a === x && l.b === y) || (l.a === y && l.b === x);

/** Middle strips of dividers: a net that is not a rail, joined by something resistive to + and by something else to −. */
function dividerTaps(ctx: GoalCtx, kinds?: readonly Part['kind'][]): string[] {
  const nl = ctx.sim.netlist;
  const links = resistiveLinks(ctx, kinds);
  const nets = new Set(links.flatMap((l) => [l.a, l.b]).filter((n) => n !== nl.plus && n !== nl.minus));
  return [...nets].filter((n) => links.some((l) => joins(l, nl.plus, n)) && links.some((l) => joins(l, n, nl.minus)));
}

const netV = (ctx: GoalCtx, net: string): number => ctx.sim.netVolts.get(net) ?? 0;
const inside = (v: number, lo: number, hi: number): boolean => v >= lo && v <= hi;

/** The meter on V⎓, black on −, red on one of these nets: the reading (null otherwise). */
function readingOn(ctx: GoalCtx, nets: readonly string[]): number | null {
  const r = ctx.reading;
  if (!vMode(ctx) || !r || r.blackNet !== ctx.sim.netlist.minus || !r.redNet || !nets.includes(r.redNet)) return null;
  return r.value ?? 0;
}

/** Where the probes are, in words, when they are not where the job wants them. */
function probeAdvice(ctx: GoalCtx, what: string): string {
  const r = ctx.reading;
  if (ctx.meter?.mode !== 'V') return t(`Set the dial to V⎓, then measure ${what}: red probe there, black on the − rail.`, `Otoč přepínač na V⎓ a změř ${what}: červený hrot tam, černý na lištu −.`);
  if (!r?.redNet || !r?.blackNet) return t(`Put the probes in: red on ${what}, black on the − rail.`, `Zapoj hroty: červený na ${what}, černý na lištu −.`);
  if (r.blackNet !== ctx.sim.netlist.minus) return t('Measure against −: the black probe goes on the − rail.', 'Měř proti −: černý hrot patří na lištu −.');
  return t(`The red probe is not on ${what} yet.`, `Červený hrot ještě nemíří na ${what}.`);
}

const DIVIDER_CARD: KnowledgeCard = {
  title: t('The voltage divider', 'Dělič napětí'),
  wiki: 'Voltage_divider',
  html: t('<p>Two resistors in series share the voltage in proportion to their resistance. Tap the strip between them:</p><p class="formula">V<sub>out</sub> = V<sub>in</sub> · R<sub>2</sub> / (R<sub>1</sub> + R<sub>2</sub>)</p><p>R<sub>1</sub> goes to +, R<sub>2</sub> to −. Equal resistors give half; a bigger R<sub>2</sub> gives more.</p>', '<p>Dva rezistory v sérii si napětí rozdělí v poměru svých odporů. Odeber ho z pruhu mezi nimi:</p><p class="formula">V<sub>out</sub> = V<sub>in</sub> · R<sub>2</sub> / (R<sub>1</sub> + R<sub>2</sub>)</p><p>R<sub>1</sub> vede na +, R<sub>2</sub> na −. Stejné rezistory dají polovinu; větší R<sub>2</sub> dá víc.</p>'),
};
const RATIO_CARD: KnowledgeCard = {
  title: t('Only the ratio counts', 'Záleží jen na poměru'),
  wiki: 'Ratio', // i18n-ignore
  html: t('<p>1 kΩ and 1 kΩ give half, and so do 10 kΩ and 10 kΩ: the divider cares about R<sub>2</sub> : R<sub>1</sub>, not the size.</p><p>The size decides the current: 9 V across 2 kΩ is 4.5 mA, across 20 kΩ only 0.45 mA. Bigger values waste less.</p>', '<p>1 kΩ a 1 kΩ dají polovinu a stejně tak 10 kΩ a 10 kΩ: děliči záleží na R<sub>2</sub> : R<sub>1</sub>, ne na velikosti.</p><p>Velikost rozhoduje o proudu: 9 V na 2 kΩ je 4.5 mA, na 20 kΩ jen 0.45 mA. Větší hodnoty plýtvají méně.</p>'),
};
const POT_CARD: KnowledgeCard = {
  title: t('Potentiometer', 'Potenciometr'),
  wiki: 'Potentiometer', // i18n-ignore
  html: t('<p>A pot is a divider you can turn: a resistive track between pins 1 and 3, and a <b>wiper</b> (the middle pin) that slides along it. Ends on + and −, and the wiper gives anything from 0 V to the full supply.</p><p>Select the pot and use its slider, or <b>[</b> and <b>]</b> (Shift for big steps).</p>', '<p>Potenciometr je dělič, kterým můžeš otáčet: odporová dráha mezi vývody 1 a 3 a <b>jezdec</b> (prostřední vývod), který po ní klouže. Konce na + a −, a jezdec dá cokoli od 0 V po plné napájení.</p><p>Vyber potenciometr a použij jeho posuvník, nebo <b>[</b> a <b>]</b> (se Shiftem po velkých krocích).</p>'),
};
const RHEOSTAT_CARD: KnowledgeCard = {
  title: t('A pot as a variable resistor', 'Potenciometr jako proměnný rezistor'),
  wiki: 'Potentiometer#Rheostat',
  html: t('<p>Use just one end and the wiper, and a pot is a resistor you can set: anything from 0 to its full value. Old-fashioned name: a <b>rheostat</b>.</p>', '<p>Použij jen jeden konec a jezdec a z potenciometru je rezistor, který můžeš nastavit: cokoli od 0 po jeho plnou hodnotu. Staromódně se mu říká <b>reostat</b>.</p>'),
};

/** The two resistors of the simplest divider on the board, if there is one, for hints. */
function dividerPair(ctx: GoalCtx, tap: string): [Part, Part] | null {
  const nl = ctx.sim.netlist;
  const links = resistiveLinks(ctx, ['resistor']);
  const top = links.find((l) => joins(l, nl.plus, tap));
  const bottom = links.find((l) => joins(l, tap, nl.minus));
  return top && bottom ? [top.part, bottom.part] : null;
}

/** Hint for the fixed-resistor dividers: build it, then measure the tap. */
function dividerHint(ctx: GoalCtx, lo: number, hi: number, target: string): Hint {
  const tr = meterTrouble(ctx) ?? troubleHint(ctx);
  if (tr) return tr;
  const taps = dividerTaps(ctx, ['resistor']);
  if (taps.length === 0) {
    if (resistors(ctx.circuit).length < 2) return { level: 'info', text: t('Two resistors in series from the + rail to the − rail, sharing a middle strip: + → R1 → middle → R2 → −.', 'Dva rezistory v sérii z lišty + na lištu −, se společným prostředním pruhem: + → R1 → střed → R2 → −.') };
    return { level: 'info', text: t('Not a divider yet: one resistor from the + rail to a middle strip, the other from that same strip to the − rail.', 'Ještě to není dělič: jeden rezistor z lišty + na prostřední pruh, druhý z téhož pruhu na lištu −.') };
  }
  const good = taps.find((n) => inside(netV(ctx, n), lo, hi));
  if (!good) {
    const n = taps[0];
    const pair = dividerPair(ctx, n);
    const v = netV(ctx, n);
    const formula = pair ? ` = 9 V × ${formatOhms(pair[1].ohms ?? 0)} / (${formatOhms(pair[0].ohms ?? 0)} + ${formatOhms(pair[1].ohms ?? 0)})` : '';
    const fix = v > hi ? t('Too high: make the lower resistor smaller, or the upper one bigger.', 'Moc vysoko: zmenši dolní rezistor, nebo zvětši horní.') : t('Too low: make the lower resistor bigger, or the upper one smaller.', 'Moc nízko: zvětši dolní rezistor, nebo zmenši horní.');
    return { level: 'info', text: t(`The middle sits at ${v.toFixed(2)} V${formula}. ${fix}`, `Střed je na ${v.toFixed(2)} V${formula}. ${fix}`) };
  }
  const m = readingOn(ctx, [good]);
  if (m === null) return { level: 'info', text: t(`The middle should be at ${target}. Check it: `, `Střed by měl být na ${target}. Ověř to: `) + probeAdvice(ctx, t('the middle strip', 'prostřední pruh')) };
  return { level: 'good', text: t(`${m.toFixed(2)} V in the middle, measured.`, `${m.toFixed(2)} V uprostřed, změřeno.`) };
}

export const VD_HALF: ChallengeDef = {
  id: 'vd-half',
  title: t('Halfway', 'Napůl'),
  brief: t('A part needs 4.5 V, but you only have a 9 V battery. Put two resistors in series from + to −: the strip between them sits somewhere in between. Make it 4.5 V (±0.1 V) and measure it.', 'Součástka potřebuje 4.5 V, ale máš jen 9V baterii. Dej dva rezistory do série z + na −: pruh mezi nimi bude někde mezi. Udělej z něj 4.5 V (±0.1 V) a změř to.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Voltage Divider', 'Dělič napětí'),
    body: t('Two resistors in series share the battery’s voltage, and the strip between them carries a voltage of its own. Pick the pair and you can make any voltage below the supply. Then the same trick with a knob: the potentiometer.', 'Dva rezistory v sérii si rozdělí napětí baterie a pruh mezi nimi má své vlastní napětí. Vyber dvojici a uděláš jakékoli napětí nižší než napájení. Pak stejný trik s knoflíkem: potenciometr.'),
    tools: [t('Resistors 1 kΩ to 10 kΩ', 'Rezistory 1 kΩ až 10 kΩ'), t('A 10 kΩ potentiometer', 'Potenciometr 10 kΩ'), t('Pocket multimeter', 'Kapesní multimetr')],
    knowledge: [t('The divider formula', 'Vzorec děliče'), t('Only the ratio counts', 'Záleží jen na poměru'), t('Potentiometers', 'Potenciometry')],
  },
  success: t('Equal resistors share equally: the middle sits at half the supply, whatever their value. That is a voltage divider.', 'Stejné rezistory se dělí rovným dílem: střed je na polovině napájení, ať mají jakoukoli hodnotu. To je dělič napětí.'),
  battery: BATTERY,
  meter: true,
  toolbox: [1000, 2200, 4700, 10000].map((ohms): ToolItem => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'divider', label: t('+ → resistor → middle strip → resistor → −', '+ → rezistor → prostřední pruh → rezistor → −'), met: (ctx) => dividerTaps(ctx, ['resistor']).length > 0 },
    { id: 'half', label: t('The middle sits at 4.4–4.6 V', 'Střed je na 4.4–4.6 V'), met: (ctx) => dividerTaps(ctx, ['resistor']).some((n) => inside(netV(ctx, n), 4.4, 4.6)) },
    {
      id: 'measured',
      label: t('Measured: red on the middle, black on −', 'Změřeno: červený na středu, černý na −'),
      latch: true,
      met: (ctx) => inside(readingOn(ctx, dividerTaps(ctx, ['resistor']).filter((n) => inside(netV(ctx, n), 4.4, 4.6))) ?? -1, 4.4, 4.6),
    },
    noBurnt,
  ],
  knowledge: [DIVIDER_CARD, RATIO_CARD, MULTIMETER_CARD],
  hint: (ctx) => dividerHint(ctx, 4.4, 4.6, '4.5 V'),
};

export const VD_FIVE: ChallengeDef = {
  id: 'vd-five',
  title: t('Five from nine', 'Pět z devíti'),
  brief: t('A sensor wants 5 V (±0.15 V) from the 9 V battery. Equal resistors will not do: work out a pair from the drawer with the divider formula, build it and measure the middle.', 'Senzor chce 5 V (±0.15 V) z 9V baterie. Stejné rezistory nestačí: vzorcem děliče vyber dvojici ze šuplíku, postav ji a změř střed.'),
  success: t('R2 / (R1 + R2) = 5 / 9 ≈ 0.56, so R2 a little bigger than R1: 1.2 kΩ over 1.5 kΩ gives exactly 5.0 V, 1 kΩ over 1.2 kΩ 4.9 V.', 'R2 / (R1 + R2) = 5 / 9 ≈ 0.56, takže R2 o trochu větší než R1: 1.2 kΩ nad 1.5 kΩ dá přesně 5.0 V, 1 kΩ nad 1.2 kΩ 4.9 V.'),
  battery: BATTERY,
  meter: true,
  toolbox: [1000, 1200, 1500, 2200, 3300, 4700].map((ohms): ToolItem => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'five', label: t('A divider’s middle at 4.85–5.15 V', 'Střed děliče na 4.85–5.15 V'), met: (ctx) => dividerTaps(ctx, ['resistor']).some((n) => inside(netV(ctx, n), 4.85, 5.15)) },
    {
      id: 'measured',
      label: t('Measured with the meter', 'Změřeno multimetrem'),
      latch: true,
      met: (ctx) => inside(readingOn(ctx, dividerTaps(ctx, ['resistor']).filter((n) => inside(netV(ctx, n), 4.85, 5.15))) ?? -1, 4.85, 5.15),
    },
    noBurnt,
  ],
  knowledge: [DIVIDER_CARD, RATIO_CARD, E_SERIES_CARD],
  hint: (ctx) => dividerHint(ctx, 4.85, 5.15, '5 V'),
};

/** The pot with its ends across the battery, and its wiper's net. */
function potAcross(ctx: GoalCtx): { pot: Part; wiper: string } | null {
  const nl = ctx.sim.netlist;
  for (const p of ctx.circuit.parts) {
    if (p.kind !== 'pot' || p.burnt) continue;
    const pins = potPins(p.legs);
    if (!pins) continue;
    const [a, w, b] = pins.map((h) => nl.netOfHole(h));
    if ([a, b].sort().join() === [nl.plus, nl.minus].sort().join() && w !== nl.plus && w !== nl.minus) return { pot: p, wiper: w };
  }
  return null;
}
const wiperReads = (ctx: GoalCtx, lo: number, hi: number): boolean => {
  const at = potAcross(ctx);
  return Boolean(at && inside(readingOn(ctx, [at.wiper]) ?? -1, lo, hi));
};

export const VD_POT: ChallengeDef = {
  id: 'vd-pot',
  title: t('Turn the knob', 'Otoč knoflíkem'),
  brief: t('A potentiometer is a divider with a knob. Put its two outer pins on + and −, then turn the wiper (the middle pin) to 1.5 V and measure it, then to 7.5 V and measure again (±0.1 V each).', 'Potenciometr je dělič s knoflíkem. Dej jeho dva krajní vývody na + a −, pak otoč jezdec (prostřední vývod) na 1.5 V a změř to, pak na 7.5 V a změř znovu (pokaždé ±0.1 V).'),
  success: t('One part, any voltage from 0 to 9 V. Pots set the volume, the brightness, the speed: anything a knob adjusts.', 'Jedna součástka, jakékoli napětí od 0 do 9 V. Potenciometry nastavují hlasitost, jas, rychlost: cokoli, co se řídí knoflíkem.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'pot', ohms: 10000 }],
  goals: [
    { id: 'ends', label: t('Pins 1 and 3 on + and −, the wiper on a strip of its own', 'Vývody 1 a 3 na + a −, jezdec na vlastním pruhu'), met: (ctx) => Boolean(potAcross(ctx)) },
    { id: 'low', label: t('Wiper measured at 1.4–1.6 V', 'Jezdec změřen na 1.4–1.6 V'), latch: true, met: (ctx) => wiperReads(ctx, 1.4, 1.6) },
    { id: 'high', label: t('Wiper measured at 7.4–7.6 V', 'Jezdec změřen na 7.4–7.6 V'), latch: true, met: (ctx) => wiperReads(ctx, 7.4, 7.6) },
    noBurnt,
  ],
  knowledge: [POT_CARD, DIVIDER_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const tr = meterTrouble(ctx) ?? troubleHint(ctx);
    if (tr) return tr;
    const pot = ctx.circuit.parts.find((p) => p.kind === 'pot');
    if (!pot) return { level: 'info', text: t('Drag the pot onto the board: its three pins go in three neighbouring holes of one row.', 'Přetáhni potenciometr na desku: jeho tři vývody patří do tří sousedních otvorů jedné řady.') };
    if (pot.burnt) return { level: 'warn', text: t(`${pot.label} burned out. Remove it and place a fresh one.`, `${pot.label} se spálil. Odstraň ho a dej nový.`) };
    const at = potAcross(ctx);
    if (!at) return { level: 'info', text: t(`Wire ${pot.label}’s outer pins to the + and − rails, and keep the middle pin (the wiper) on a strip of its own.`, `Zapoj krajní vývody ${pot.label} na lišty + a − a prostřední vývod (jezdec) nech na vlastním pruhu.`) };
    const v = netV(ctx, at.wiper);
    const m = readingOn(ctx, [at.wiper]);
    const done = ctx.latched ?? new Set<string>();
    if (done.has('low') && done.has('high')) return { level: 'good', text: t(`Both measured: the wiper gives anything from 0 to 9 V. Now ${v.toFixed(2)} V.`, `Obojí změřeno: jezdec dá cokoli od 0 do 9 V. Teď ${v.toFixed(2)} V.`) };
    const goal = done.has('low') ? 7.5 : done.has('high') ? 1.5 : Math.abs(v - 7.5) < Math.abs(v - 1.5) ? 7.5 : 1.5;
    if (m === null) return { level: 'info', text: t(`The wiper is at ${v.toFixed(2)} V. `, `Jezdec je na ${v.toFixed(2)} V. `) + probeAdvice(ctx, t('the wiper’s strip', 'pruh jezdce')) };
    if (Math.abs(m - goal) <= 0.1) return { level: 'good', text: t(`${m.toFixed(2)} V on the wiper. Now turn it ${goal === 1.5 ? 'up to 7.5 V' : 'down to 1.5 V'}.`, `${m.toFixed(2)} V na jezdci. Teď ho otoč ${goal === 1.5 ? 'nahoru na 7.5 V' : 'dolů na 1.5 V'}.`) };
    const dir = m < goal ? t('towards the pin on +', 'k vývodu na +') : t('towards the pin on −', 'k vývodu na −');
    return { level: 'info', text: t(`${m.toFixed(2)} V on the wiper. Select ${pot.label} and turn it ${dir} for ${goal} V.`, `${m.toFixed(2)} V na jezdci. Vyber ${pot.label} a otoč ho ${dir}, ať máš ${goal} V.`) };
  },
};

// ====================================================================== Side hex: Light Sensor

const LDR_CARD: KnowledgeCard = {
  title: t('Light-dependent resistor', 'Fotorezistor'),
  wiki: 'Photoresistor', // i18n-ignore
  html: t(`<p>A photocell’s resistance falls as light falls on it: about ${formatOhms(LDR_OHMS.dark)} in the dark, ${formatOhms(LDR_OHMS.dusk)} at dusk, ${formatOhms(LDR_OHMS.room)} in a lit room, ${formatOhms(LDR_OHMS.torch)} under a torch.</p><p>Select it and pick the light (or press <b>L</b>).</p>`, `<p>Odpor fotorezistoru klesá, když na něj dopadá světlo: asi ${formatOhms(LDR_OHMS.dark)} ve tmě, ${formatOhms(LDR_OHMS.dusk)} za šera, ${formatOhms(LDR_OHMS.room)} v osvětlené místnosti, ${formatOhms(LDR_OHMS.torch)} pod baterkou.</p><p>Vyber ho a zvol světlo (nebo stiskni <b>L</b>).</p>`),
};
const SENSOR_DIVIDER_CARD: KnowledgeCard = {
  title: t('Resistance into voltage', 'Z odporu napětí'),
  wiki: 'Voltage_divider#Resistive_divider',
  html: t('<p>Most circuits read voltages, not resistances. Put the sensor in a divider with a fixed resistor and the middle voltage follows the light.</p><p>Sensor at the <b>bottom</b>: more resistance, higher voltage (high in the dark). At the <b>top</b>: the other way round. The fixed resistor works best near the sensor’s resistance in the middle of its range.</p>', '<p>Většina obvodů čte napětí, ne odpor. Dej senzor do děliče s pevným rezistorem a napětí uprostřed bude sledovat světlo.</p><p>Senzor <b>dole</b>: větší odpor, vyšší napětí (ve tmě vysoko). <b>Nahoře</b>: naopak. Pevný rezistor funguje nejlépe, když se blíží odporu senzoru uprostřed jeho rozsahu.</p>'),
};

/** The LDR, if its one leg is on a rail and the other on a strip of its own: that strip. */
function ldrTap(ctx: GoalCtx): { ldr: Part; tap: string } | null {
  const nl = ctx.sim.netlist;
  const ldr = ctx.circuit.parts.find((p) => p.kind === 'ldr' && !p.burnt);
  if (!ldr) return null;
  const [a, b] = ldr.legs.map((h) => nl.netOfHole(h));
  const rail = (n: string): boolean => n === nl.plus || n === nl.minus;
  if (rail(a) === rail(b)) return null;
  return { ldr, tap: rail(a) ? b : a };
}

/** The voltage on the LDR's strip with every LDR in this light. */
function tapIn(ctx: GoalCtx, light: LightLevel): number | null {
  const at = ldrTap(ctx);
  if (!at) return null;
  const parts = ctx.circuit.parts.map((p) => (p.kind === 'ldr' ? { ...p, light } : p));
  const sim = simulate({ ...ctx.circuit, parts });
  return sim.netVolts.get(at.tap) ?? 0;
}

/** The LDR's rail leg is on −: it is the lower half of the divider. */
const ldrOnMinus = (ctx: GoalCtx): boolean => {
  const at = ldrTap(ctx);
  return Boolean(at && at.ldr.legs.some((h) => ctx.sim.netlist.netOfHole(h) === ctx.sim.netlist.minus));
};

const lightNow = (ctx: GoalCtx): LightLevel => ldrTap(ctx)?.ldr.light ?? 'room';

export const LS_DARK: ChallengeDef = {
  id: 'ls-dark',
  title: t('Dark means high', 'Tma znamená vysoko'),
  brief: t('A night light needs a signal that is high in the dark: above 6 V with the LDR covered, below 3 V under a torch. Build a divider from the LDR and one resistor, then cover the LDR and measure.', 'Noční světýlko potřebuje signál, který je ve tmě vysoko: nad 6 V se zakrytým fotorezistorem, pod 3 V pod baterkou. Postav dělič z fotorezistoru a jednoho rezistoru, pak fotorezistor zakryj a změř.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Light Sensor', 'Senzor světla'),
    body: t('A light-dependent resistor (LDR) changes its resistance with the light. Put it in a divider and the light becomes a voltage: the first sensor of many.', 'Fotorezistor (LDR) mění odpor podle světla. Dej ho do děliče a ze světla je napětí: první z mnoha senzorů.'),
    tools: [t('LDR, with the light you choose', 'Fotorezistor se světlem, jaké si zvolíš'), t('Resistors', 'Rezistory'), t('A 100 kΩ potentiometer', 'Potenciometr 100 kΩ'), t('Pocket multimeter', 'Kapesní multimetr')],
    knowledge: [t('Photoresistors', 'Fotorezistory'), t('A sensor in a divider', 'Senzor v děliči'), t('Setting the threshold', 'Nastavení prahu')],
  },
  success: t('LDR at the bottom, 10 kΩ on top: the dark pushes the middle up to almost 9 V, a torch drags it below 0.5 V. 100 Ω is far too small and 1 MΩ far too big for the LDR’s range.', 'Fotorezistor dole, 10 kΩ nahoře: tma vytlačí střed skoro na 9 V, baterka ho stáhne pod 0.5 V. 100 Ω je pro rozsah fotorezistoru moc málo a 1 MΩ moc.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'ldr' }, ...[100, 10000, 1000000].map((ohms): ToolItem => ({ kind: 'resistor', ohms }))],
  goals: [
    { id: 'dark', label: t('Covered (dark): the middle above 6 V', 'Zakrytý (tma): střed nad 6 V'), met: (ctx) => (tapIn(ctx, 'dark') ?? 0) > 6 },
    { id: 'torch', label: t('Under a torch: the middle below 3 V', 'Pod baterkou: střed pod 3 V'), met: (ctx) => (tapIn(ctx, 'dark') ?? 0) > 6 && (tapIn(ctx, 'torch') ?? 9) < 3 },
    {
      id: 'measured',
      label: t('The LDR covered, measured above 6 V', 'Fotorezistor zakrytý, změřeno nad 6 V'),
      latch: true,
      met: (ctx) => {
        const at = ldrTap(ctx);
        return Boolean(at && lightNow(ctx) === 'dark' && (tapIn(ctx, 'torch') ?? 9) < 3 && (readingOn(ctx, [at.tap]) ?? 0) > 6);
      },
    },
    noBurnt,
  ],
  knowledge: [LDR_CARD, SENSOR_DIVIDER_CARD, DIVIDER_CARD],
  hint(ctx) {
    const tr = meterTrouble(ctx) ?? troubleHint(ctx);
    if (tr) return tr;
    const ldr = ctx.circuit.parts.find((p) => p.kind === 'ldr');
    if (!ldr) return { level: 'info', text: t('Put the LDR on the board, from a middle strip to one of the rails.', 'Dej fotorezistor na desku, z prostředního pruhu na jednu z lišt.') };
    const at = ldrTap(ctx);
    if (!at) return { level: 'info', text: t(`${ldr.label} needs one leg on a rail and the other on a strip of its own: that strip is the divider’s middle.`, `${ldr.label} potřebuje jeden vývod na liště a druhý na vlastním pruhu: ten pruh je střed děliče.`) };
    const dark = tapIn(ctx, 'dark') ?? 0;
    const torch = tapIn(ctx, 'torch') ?? 0;
    const both = t(`In the dark the middle would be at ${dark.toFixed(2)} V, under a torch at ${torch.toFixed(2)} V.`, `Ve tmě by střed byl na ${dark.toFixed(2)} V, pod baterkou na ${torch.toFixed(2)} V.`);
    if (dark < torch) return { level: 'info', text: t(`${both} Backwards: the LDR is on top. Move it to the bottom (to the − rail), the resistor on top.`, `${both} Obráceně: fotorezistor je nahoře. Přesuň ho dolů (na lištu −), rezistor nahoru.`) };
    if (Math.abs(dark - torch) < 0.5) {
      const why = resistors(ctx.circuit).length ? t('the fixed resistor is far from the LDR’s values, or missing from the divider', 'pevný rezistor je daleko od hodnot fotorezistoru, nebo v děliči chybí') : t('add a fixed resistor from the other rail to the LDR’s strip', 'přidej pevný rezistor z druhé lišty na pruh fotorezistoru');
      return { level: 'info', text: t(`${both} The middle hardly moves: ${why}.`, `${both} Střed se skoro nehne: ${why}.`) };
    }
    if (dark <= 6 || torch >= 3) return { level: 'info', text: t(`${both} Not enough swing: pick a resistor nearer the LDR’s room-light value.`, `${both} Málo velký rozkmit: vyber rezistor blíž hodnotě fotorezistoru při pokojovém světle.`) };
    if (lightNow(ctx) !== 'dark') return { level: 'info', text: t(`${both} Now cover the LDR: select it and pick Dark (or press L).`, `${both} Teď fotorezistor zakryj: vyber ho a zvol Tma (nebo stiskni L).`) };
    const m = readingOn(ctx, [at.tap]);
    if (m === null) return { level: 'info', text: t('Covered. ', 'Zakryto. ') + probeAdvice(ctx, t('the LDR’s middle strip', 'prostřední pruh fotorezistoru')) };
    return { level: 'good', text: t(`${m.toFixed(2)} V in the dark: the night light would switch on.`, `${m.toFixed(2)} V ve tmě: noční světýlko by se rozsvítilo.`) };
  },
};

/** The pot is part of the divider: without it, the LDR's strip loses its feed. */
function potInDivider(ctx: GoalCtx): boolean {
  const at = ldrTap(ctx);
  const pot = ctx.circuit.parts.find((p) => p.kind === 'pot' && !p.burnt);
  if (!at || !pot) return false;
  const without = simulate({ ...ctx.circuit, parts: ctx.circuit.parts.filter((p) => p !== pot) });
  return Math.abs((without.netVolts.get(at.tap) ?? 0) - netV(ctx, at.tap)) > 0.5;
}

export const LS_DUSK: ChallengeDef = {
  id: 'ls-dusk',
  title: t('Pick the moment', 'Vyber okamžik'),
  brief: t('A street lamp should come on at dusk, when its controller sees 6 V (±0.3 V) from the sensor. Build the divider with the LDR at the bottom and the 100 kΩ pot on top as a variable resistor, set the light to Dusk, and turn the pot until the middle reads 6 V. In room light it must stay below 3 V.', 'Pouliční lampa se má rozsvítit za šera, když její řídicí obvod vidí ze senzoru 6 V (±0.3 V). Postav dělič s fotorezistorem dole a potenciometrem 100 kΩ nahoře jako proměnným rezistorem, nastav světlo na Šero a otáčej potenciometrem, dokud střed neukáže 6 V. Při pokojovém světle musí zůstat pod 3 V.'),
  success: t('About 25 kΩ on top: 9 V × 50 kΩ / 75 kΩ = 6 V at dusk, 2.6 V in a lit room. The pot sets the moment, the way the little screw on a real dusk sensor does.', 'Asi 25 kΩ nahoře: 9 V × 50 kΩ / 75 kΩ = 6 V za šera, 2.6 V v osvětlené místnosti. Potenciometr nastaví okamžik, stejně jako šroubek na skutečném soumrakovém spínači.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'ldr' }, { kind: 'pot', ohms: 100000 }],
  goals: [
    { id: 'pot', label: t('The pot on top, the LDR at the bottom', 'Potenciometr nahoře, fotorezistor dole'), met: (ctx) => potInDivider(ctx) && ldrOnMinus(ctx) },
    { id: 'dusk', label: t('At dusk the middle is at 5.7–6.3 V', 'Za šera je střed na 5.7–6.3 V'), met: (ctx) => potInDivider(ctx) && inside(tapIn(ctx, 'dusk') ?? 0, 5.7, 6.3) },
    { id: 'room', label: t('In room light it is below 3 V', 'Při pokojovém světle je pod 3 V'), met: (ctx) => potInDivider(ctx) && inside(tapIn(ctx, 'dusk') ?? 0, 5.7, 6.3) && (tapIn(ctx, 'room') ?? 9) < 3 },
    {
      id: 'measured',
      label: t('Measured at dusk: 5.7–6.3 V', 'Změřeno za šera: 5.7–6.3 V'),
      latch: true,
      met: (ctx) => {
        const at = ldrTap(ctx);
        return Boolean(at && potInDivider(ctx) && lightNow(ctx) === 'dusk' && inside(readingOn(ctx, [at.tap]) ?? 0, 5.7, 6.3));
      },
    },
    noBurnt,
  ],
  knowledge: [RHEOSTAT_CARD, SENSOR_DIVIDER_CARD, LDR_CARD, POT_CARD],
  hint(ctx) {
    const tr = meterTrouble(ctx) ?? troubleHint(ctx);
    if (tr) return tr;
    const ldr = ctx.circuit.parts.find((p) => p.kind === 'ldr');
    const pot = ctx.circuit.parts.find((p) => p.kind === 'pot');
    if (!ldr || !pot) return { level: 'info', text: t('You need both: the LDR from a middle strip to the − rail, the pot from the + rail to that same strip.', 'Potřebuješ obojí: fotorezistor z prostředního pruhu na lištu −, potenciometr z lišty + na tentýž pruh.') };
    const at = ldrTap(ctx);
    if (!at) return { level: 'info', text: t(`${ldr.label}: one leg on the − rail, the other on a middle strip.`, `${ldr.label}: jeden vývod na lištu −, druhý na prostřední pruh.`) };
    if (!potInDivider(ctx)) return { level: 'info', text: t(`${pot.label} must feed the LDR’s strip from +: one end pin on the + rail, the wiper on the LDR’s strip (the third pin may stay free).`, `${pot.label} musí napájet pruh fotorezistoru z +: jeden krajní vývod na lištu +, jezdec na pruh fotorezistoru (třetí vývod může zůstat volný).`) };
    const dark = tapIn(ctx, 'dark') ?? 0;
    const torch = tapIn(ctx, 'torch') ?? 0;
    if (!ldrOnMinus(ctx) || dark < torch) return { level: 'info', text: t('Backwards: the LDR must be at the bottom (to −), the pot on top.', 'Obráceně: fotorezistor musí být dole (na −), potenciometr nahoře.') };
    const dusk = tapIn(ctx, 'dusk') ?? 0;
    if (!inside(dusk, 5.7, 6.3)) {
      const fix = dusk < 6 ? t('Too low: less resistance on top', 'Moc nízko: méně odporu nahoře') : t('Too high: more resistance on top', 'Moc vysoko: víc odporu nahoře');
      return { level: 'info', text: t(`At dusk the middle would be at ${dusk.toFixed(2)} V. ${fix}. Turn ${pot.label} (select it, then the slider or [ and ]).`, `Za šera by střed byl na ${dusk.toFixed(2)} V. ${fix}. Otoč ${pot.label} (vyber ho, pak posuvník nebo [ a ]).`) };
    }
    if ((tapIn(ctx, 'room') ?? 9) >= 3) return { level: 'info', text: t('At dusk it is right, but in room light it stays too high. Check that nothing else feeds the middle strip.', 'Za šera to sedí, ale při pokojovém světle zůstává moc vysoko. Zkontroluj, že prostřední pruh nenapájí nic dalšího.') };
    if (lightNow(ctx) !== 'dusk') return { level: 'info', text: t(`Set: ${dusk.toFixed(2)} V at dusk. Now make it dusk: select ${ldr.label} and pick Dusk, then measure.`, `Nastaveno: ${dusk.toFixed(2)} V za šera. Teď udělej šero: vyber ${ldr.label}, zvol Šero a změř.`) };
    const m = readingOn(ctx, [at.tap]);
    if (m === null) return { level: 'info', text: t('Dusk. ', 'Šero. ') + probeAdvice(ctx, t('the LDR’s middle strip', 'prostřední pruh fotorezistoru')) };
    return { level: 'good', text: t(`${m.toFixed(2)} V at dusk: the lamp comes on right now.`, `${m.toFixed(2)} V za šera: lampa se rozsvítí právě teď.`) };
  },
};

// ====================================================================== Side hex: Loading

const LOADING_CARD: KnowledgeCard = {
  title: t('Loading a divider', 'Zatížení děliče'),
  wiki: 'Voltage_divider#Loading_effect',
  html: t('<p>Hang a load on the middle and it sits <b>in parallel</b> with the lower resistor: together they are less than R<sub>2</sub>, so the middle drops.</p><p class="formula">R<sub>2</sub> ∥ R<sub>L</sub> = R<sub>2</sub>·R<sub>L</sub> / (R<sub>2</sub> + R<sub>L</sub>)</p><p>A load much bigger than R<sub>2</sub> barely changes anything; one about the same size, or smaller, pulls the voltage down.</p>', '<p>Připoj zátěž na střed a bude <b>paralelně</b> s dolním rezistorem: dohromady mají menší odpor než R<sub>2</sub>, takže napětí na středu klesne.</p><p class="formula">R<sub>2</sub> ∥ R<sub>L</sub> = R<sub>2</sub>·R<sub>L</sub> / (R<sub>2</sub> + R<sub>L</sub>)</p><p>Zátěž mnohem větší než R<sub>2</sub> skoro nic nezmění; zhruba stejně velká nebo menší napětí stáhne dolů.</p>'),
};
const STIFF_CARD: KnowledgeCard = {
  title: t('A stiff divider', 'Tuhý dělič'),
  wiki: 'Voltage_divider#Loading_effect',
  html: t('<p>Rule of thumb: let at least <b>ten times</b> the load’s current run down the divider. Then the load is a small change and the voltage holds.</p><p>The price: that current runs all the time, load or not, and turns into heat. To feed real loads, circuits use a regulator instead.</p>', '<p>Pravidlo palce: nech děličem protékat aspoň <b>desetkrát</b> větší proud, než bere zátěž. Pak je zátěž jen malá změna a napětí drží.</p><p>Cena za to: ten proud teče pořád, se zátěží i bez ní, a mění se v teplo. Skutečné zátěže proto obvody napájejí raději stabilizátorem.</p>'),
};

const LD_SAG_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h12'], ohms: 10000 },
  { id: 'r2', kind: 'resistor', label: 'R2', legs: ['g12', 'g19'], ohms: 10000 },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j19', 'bn19'], color: '#1F1F1F' },
];
const SAG_TAP = 'f12' as HoleId;

/** Resistors from the divider's middle to −, other than R2: the loads. */
function sagLoads(ctx: GoalCtx): Part[] {
  const nl = ctx.sim.netlist;
  const tap = nl.netOfHole(SAG_TAP);
  return resistiveLinks(ctx, ['resistor']).filter((l) => l.part.id !== 'r2' && joins(l, tap, nl.minus)).map((l) => l.part);
}
const sagIntact = (ctx: GoalCtx): boolean => dividerTaps(ctx, ['resistor']).includes(ctx.sim.netlist.netOfHole(SAG_TAP));
const sagReading = (ctx: GoalCtx): number | null => (sagIntact(ctx) ? readingOn(ctx, [ctx.sim.netlist.netOfHole(SAG_TAP)]) : null);
const onlyLoad = (ctx: GoalCtx, ohms: number): boolean => {
  const l = sagLoads(ctx);
  return l.length === 1 && l[0].ohms === ohms;
};

export const LD_SAG: ChallengeDef = {
  id: 'ld-sag',
  title: t('The sag', 'Pokles'),
  brief: t('R1 and R2 (10 kΩ each) make 4.5 V in column 12. Measure it. Then hang a 1 kΩ load from column 12 to the − rail and measure again. Swap it for 100 kΩ and measure once more.', 'R1 a R2 (každý 10 kΩ) dávají ve sloupci 12 napětí 4.5 V. Změř ho. Pak připoj zátěž 1 kΩ ze sloupce 12 na lištu − a změř znovu. Vyměň ji za 100 kΩ a změř ještě jednou.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Loading', 'Zatížení'),
    body: t('A divider gives the right voltage only while nothing takes current from its middle. Connect a load and the voltage sags. How much depends on the load: see it, then build a divider that holds.', 'Dělič dává správné napětí jen do chvíle, kdy z jeho středu nic neodebírá proud. Připoj zátěž a napětí poklesne. O kolik, to záleží na zátěži: uvidíš to a pak postavíš dělič, který napětí udrží.'),
    tools: [t('A prebuilt 10 kΩ divider', 'Předem postavený dělič 10 kΩ'), t('Loads from 1 kΩ to 100 kΩ', 'Zátěže od 1 kΩ do 100 kΩ'), t('Pocket multimeter', 'Kapesní multimetr')],
    knowledge: [t('The loading effect', 'Vliv zátěže'), t('Resistors in parallel', 'Rezistory paralelně'), t('A stiff divider', 'Tuhý dělič')],
  },
  success: t('4.5 V unloaded; 1 kΩ in parallel with R2 is only 909 Ω, so the middle falls to 0.75 V; 100 kΩ barely matters (4.29 V). A divider is only as good as its load is light.', '4.5 V bez zátěže; 1 kΩ paralelně s R2 dává jen 909 Ω, takže střed spadne na 0.75 V; 100 kΩ skoro nevadí (4.29 V). Dělič je jen tak dobrý, jak lehkou má zátěž.'),
  battery: BATTERY,
  initial: LD_SAG_PARTS,
  meter: true,
  meterStart: { mode: 'V', black: { hole: 'bn14' } },
  toolbox: [{ kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 100000 }],
  goals: [
    { id: 'bare', label: t('No load: 4.4–4.6 V measured in column 12', 'Bez zátěže: ve sloupci 12 naměřeno 4.4–4.6 V'), latch: true, met: (ctx) => sagLoads(ctx).length === 0 && inside(sagReading(ctx) ?? -1, 4.4, 4.6) },
    { id: 'heavy', label: t('1 kΩ load: measured below 1 V', 'Zátěž 1 kΩ: naměřeno pod 1 V'), latch: true, met: (ctx) => onlyLoad(ctx, 1000) && inside(sagReading(ctx) ?? -1, 0.5, 1) },
    { id: 'light', label: t('100 kΩ load instead: measured 4.2–4.4 V', 'Místo ní zátěž 100 kΩ: naměřeno 4.2–4.4 V'), latch: true, met: (ctx) => onlyLoad(ctx, 100000) && inside(sagReading(ctx) ?? -1, 4.2, 4.4) },
    noBurnt,
  ],
  knowledge: [LOADING_CARD, PARALLEL_CARD, DIVIDER_CARD],
  hint(ctx) {
    const trb = meterTrouble(ctx) ?? troubleHint(ctx);
    if (trb) return trb;
    if (!sagIntact(ctx)) return { level: 'warn', text: t('The divider is broken: R1 from + to column 12, R2 from column 12 to −. Press Reset to rebuild it.', 'Dělič je rozbitý: R1 vede z + do sloupce 12, R2 ze sloupce 12 na −. Stiskni Obnovit a postaví se znovu.') };
    const loads = sagLoads(ctx);
    const m = sagReading(ctx);
    const where = probeAdvice(ctx, t('column 12', 'sloupec 12'));
    const done = ctx.latched ?? new Set<string>();
    if (loads.length > 1) return { level: 'info', text: t('One load at a time: take the extra one away.', 'Vždy jen jedna zátěž: tu navíc odeber.') };
    if (loads.length === 0) {
      if (!done.has('bare')) return m === null ? { level: 'info', text: t(`First, unloaded. ${where}`, `Nejdřív bez zátěže. ${where}`) } : { level: 'good', text: t(`${m.toFixed(2)} V with nothing attached. Now hang the 1 kΩ load from column 12 to −.`, `${m.toFixed(2)} V, když není nic připojeno. Teď připoj zátěž 1 kΩ ze sloupce 12 na −.`) };
      return { level: 'info', text: t(`Hang the ${done.has('heavy') ? '100 kΩ' : '1 kΩ'} load from column 12 (a free hole in rows f–j) to the − rail.`, `Připoj zátěž ${done.has('heavy') ? '100 kΩ' : '1 kΩ'} ze sloupce 12 (volný otvor v řadách f–j) na lištu −.`) };
    }
    const load = loads[0];
    if (m === null) return { level: 'info', text: t(`${formatOhms(load.ohms ?? 0)} attached. ${where}`, `Připojeno ${formatOhms(load.ohms ?? 0)}. ${where}`) };
    if (load.ohms === 1000) return { level: 'good', text: t(`${m.toFixed(2)} V: the load in parallel with R2 makes 909 Ω, and the middle collapses.`, `${m.toFixed(2)} V: zátěž paralelně s R2 dává 909 Ω a napětí na středu se zhroutí.`) + (done.has('light') ? '' : t(' Now swap it for 100 kΩ.', ' Teď ji vyměň za 100 kΩ.')) };
    return { level: 'good', text: t(`${m.toFixed(2)} V: 100 kΩ hardly changes R2.`, `${m.toFixed(2)} V: 100 kΩ na R2 skoro nic nezmění.`) + (done.has('heavy') ? '' : t(' Now try the 1 kΩ load.', ' Teď zkus zátěž 1 kΩ.')) };
  },
};

const LD_STIFF_PARTS: Part[] = [
  { id: 'rl', kind: 'resistor', label: 'RL', legs: ['h20', 'h25'], ohms: 1000 },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['j25', 'bn25'], color: '#1F1F1F' },
];
const STIFF_TAP = 'f20' as HoleId;
const STIFF_LO = 4.2;
const STIFF_HI = 4.8;

/** The voltage the gadget's strip would have with the gadget unplugged. */
function stiffUnloaded(ctx: GoalCtx): number {
  const sim = simulate({ ...ctx.circuit, parts: ctx.circuit.parts.filter((p) => p.id !== 'rl') });
  return sim.netVolts.get(sim.netlist.netOfHole(STIFF_TAP)) ?? 0;
}
const stiffLoaded = (ctx: GoalCtx): number => netV(ctx, ctx.sim.netlist.netOfHole(STIFF_TAP));
const gadgetFed = (ctx: GoalCtx): boolean => {
  const rl = ctx.circuit.parts.find((p) => p.id === 'rl');
  return Boolean(rl && !rl.burnt && dividerTaps(ctx, ['resistor']).includes(ctx.sim.netlist.netOfHole(STIFF_TAP)));
};

export const LD_STIFF: ChallengeDef = {
  id: 'ld-stiff',
  title: t('Hold it steady', 'Ať to drží'),
  brief: t('RL (1 kΩ, from column 20 to −) stands for a gadget that needs 4.5 V (±0.3 V), plugged in or not. Feed column 20 from a divider that holds the voltage either way, without any resistor running hot (¼ W).', 'RL (1 kΩ, ze sloupce 20 na −) představuje přístroj, který potřebuje 4.5 V (±0.3 V), ať je připojený, nebo ne. Napájej sloupec 20 z děliče, který napětí udrží v obou případech, aniž by se některý rezistor přehříval (¼ W).'),
  success: t('100 Ω over 100 Ω: 4.5 V unplugged, 4.29 V with the gadget. It works, but over 40 mA runs down the divider all the time to feed a gadget that takes 4 mA. That waste is why real circuits use a regulator.', '100 Ω nad 100 Ω: 4.5 V bez přístroje, 4.29 V s ním. Funguje to, ale děličem pořád teče přes 40 mA, jen aby napájel přístroj, který bere 4 mA. Právě kvůli tomuhle plýtvání skutečné obvody používají stabilizátor.'),
  battery: BATTERY,
  initial: LD_STIFF_PARTS,
  meter: true,
  toolbox: [47, 100, 220, 470, 1000, 10000].map((ohms): ToolItem => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'loaded', label: t('With RL: 4.2–4.8 V on column 20', 'S RL: 4.2–4.8 V na sloupci 20'), met: (ctx) => gadgetFed(ctx) && inside(stiffLoaded(ctx), STIFF_LO, STIFF_HI) },
    { id: 'unloaded', label: t('Without RL it would still be 4.2–4.8 V', 'Bez RL by to bylo také 4.2–4.8 V'), met: (ctx) => gadgetFed(ctx) && inside(stiffUnloaded(ctx), STIFF_LO, STIFF_HI) },
    { id: 'cool', label: t('No resistor over ¼ W', 'Žádný rezistor přes ¼ W'), met: (ctx) => gadgetFed(ctx) && ctx.sim.hotResistors.size === 0 },
    noBurnt,
  ],
  knowledge: [STIFF_CARD, LOADING_CARD, DIVIDER_CARD],
  hint(ctx) {
    const hot = [...ctx.sim.hotResistors].map((id) => ctx.circuit.parts.find((p) => p.id === id)).find(Boolean);
    if (hot && gadgetFed(ctx)) return { level: 'warn', text: t(`${hot.label} runs hot (${formatWatts(ctx.sim.resistorPower.get(hot.id) ?? 0)}): too much current down the divider. Go one step bigger.`, `${hot.label} se přehřívá (${formatWatts(ctx.sim.resistorPower.get(hot.id) ?? 0)}): děličem teče moc proudu. Vezmi o stupeň větší.`) };
    const trb = troubleHint(ctx);
    if (trb) return trb;
    if (!ctx.circuit.parts.some((p) => p.id === 'rl')) return { level: 'warn', text: t('RL is gone: press Reset to put the gadget back.', 'RL zmizel: stiskni Obnovit a přístroj se vrátí.') };
    if (!gadgetFed(ctx)) return { level: 'info', text: t('Build a divider whose middle is column 20: + → resistor → column 20 → resistor → −. RL already hangs there.', 'Postav dělič se středem ve sloupci 20: + → rezistor → sloupec 20 → rezistor → −. RL už tam visí.') };
    const on = stiffLoaded(ctx);
    const off = stiffUnloaded(ctx);
    const both = t(`Plugged in: ${on.toFixed(2)} V; unplugged: ${off.toFixed(2)} V.`, `Připojeno: ${on.toFixed(2)} V; odpojeno: ${off.toFixed(2)} V.`);
    if (!inside(off, STIFF_LO, STIFF_HI)) return { level: 'info', text: t(`${both} Unplugged it must be about 4.5 V too: two equal resistors.`, `${both} I bez přístroje musí být kolem 4.5 V: dva stejné rezistory.`) };
    if (!inside(on, STIFF_LO, STIFF_HI)) return { level: 'info', text: t(`${both} RL pulls it down: the divider is too weak for a 1 kΩ load. Use smaller resistors, so much more current flows down the divider than into RL.`, `${both} RL napětí stahuje dolů: dělič je na zátěž 1 kΩ moc slabý. Použij menší rezistory, aby děličem teklo mnohem víc proudu než do RL.`) };
    return { level: 'good', text: t(`${both} Steady either way.`, `${both} Drží v obou případech.`) };
  },
};

// ====================================================================== V-A Curves

const TRACER_CARD: KnowledgeCard = {
  title: t('The curve tracer', 'Charakterograf'),
  wiki: 'Semiconductor_curve_tracer',
  html: t('<p>Clip red (+) and black (COM) on either side of a part. The tracer sweeps its own voltage from − to + and draws the current that flows at each step: <b>across</b> the voltage on the part, <b>up</b> the current into it. One picture shows how the part behaves at every voltage.</p><p><b>HOLD</b> keeps the curve on the screen (dashed) while you trace another; <b>CLR</b> wipes it. The sweep is a short pulse: nothing burns on the tracer.</p>', '<p>Připni červenou (+) a černou (COM) svorku na obě strany součástky. Charakterograf rozmítá vlastní napětí od − do + a v každém kroku zakreslí proud, který teče: <b>vodorovně</b> napětí na součástce, <b>svisle</b> proud do ní. Jeden obrázek ukáže, jak se součástka chová při každém napětí.</p><p><b>HOLD</b> podrží křivku na obrazovce (čárkovaně), zatímco měříš další; <b>CLR</b> ji smaže. Rozmítání je krátký impulz: na charakterografu se nic nespálí.</p>'),
};
const VA_LINE_CARD: KnowledgeCard = {
  title: t('A resistor is a straight line', 'Rezistor je přímka'),
  wiki: 'Current%E2%80%93voltage_characteristic',
  html: t('<p>Ohm’s law, I = V / R, says the current grows in step with the voltage: double the volts, double the current. Drawn, that is a straight line through zero, the same both ways.</p><p>The <b>slope</b> is the resistance turned upside down: a steep line is a small resistance, a flat one a big resistance. Read any point on it: R = V / I.</p>', '<p>Ohmův zákon, I = V / R, říká, že proud roste stejným tempem jako napětí: dvojnásobné napětí, dvojnásobný proud. Nakresleno je to přímka procházející nulou, stejná na obě strany.</p><p><b>Sklon</b> je převrácený odpor: strmá přímka znamená malý odpor, plochá velký odpor. Odečti libovolný bod na ní: R = V / I.</p>'),
};
const VA_PARALLEL_CARD: KnowledgeCard = {
  title: t('Side by side, currents add', 'Vedle sebe se sčítají proudy'),
  wiki: 'Series_and_parallel_circuits',
  html: t('<p>Two parts side by side get the same voltage, and each takes its own current: at every voltage, add the two currents. Two equal resistors make a line twice as steep: half the resistance.</p>', '<p>Dvě součástky vedle sebe mají stejné napětí a každá si bere vlastní proud: při každém napětí oba proudy sečti. Dva stejné rezistory dají dvakrát strmější přímku: poloviční odpor.</p>'),
};
const KNEE_CARD: KnowledgeCard = {
  title: t('The diode’s knee', 'Koleno diody'),
  wiki: 'Diode#Current%E2%80%93voltage_characteristic',
  html: t('<p>A diode’s curve is not a line. Backwards: nothing, a flat line along zero. Forwards: almost nothing until the <b>knee</b>, then the current shoots up while the voltage hardly moves. A silicon diode such as the 1N4001 bends at about 0.6–0.7 V.</p><p>That is why a diode “drops about 0.7 V”: whatever the current, its voltage stays near the knee.</p>', '<p>Křivka diody není přímka. V závěrném směru nic, plochá čára podél nuly. V propustném směru skoro nic až do <b>kolena</b>, pak proud prudce vyletí nahoru, zatímco napětí se skoro nehne. Křemíková dioda jako 1N4001 se láme zhruba při 0.6–0.7 V.</p><p>Proto se říká, že „na diodě je úbytek asi 0.7 V“: ať teče jakýkoli proud, její napětí zůstává blízko kolena.</p>'),
};
const LED_KNEE_CARD: KnowledgeCard = {
  title: t('Every LED colour has its knee', 'Každá barva LED má své koleno'),
  wiki: 'Light-emitting_diode#Colors_and_materials',
  html: t('<p>An LED is a diode too, made of other materials: its knee sits higher, and the colour decides where. Red about 1.8–2.0 V, yellow 2.1 V, green and blue (InGaN) 2.9–3.1 V.</p><p>The knee is the LED’s <b>forward voltage</b>, the number in every datasheet and every resistor calculation.</p>', '<p>LED je taky dioda, jen z jiných materiálů: její koleno leží výš a kde přesně, rozhoduje barva. Červená asi 1.8–2.0 V, žlutá 2.1 V, zelená a modrá (InGaN) 2.9–3.1 V.</p><p>Koleno je <b>napětí v propustném směru</b> LED, číslo z každého katalogového listu a každého výpočtu rezistoru.</p>'),
};
const SERIES_CURVES_CARD: KnowledgeCard = {
  title: t('In a row, volts add', 'Za sebou se sčítají napětí'),
  wiki: 'Series_and_parallel_circuits',
  html: t('<p>Parts in a row carry the same current, and their voltages add. To draw the pair, take each current and add up the voltage each part needs for it.</p><p>An LED with a resistor: the LED’s knee, leaning over. At 5 mA a 100 Ω resistor adds 0.5 V; at 15 mA, 1.5 V.</p>', '<p>Součástkami zapojenými za sebou teče stejný proud a jejich napětí se sčítají. Chceš-li dvojici nakreslit, vezmi každý proud a sečti napětí, které při něm potřebuje každá součástka.</p><p>LED s rezistorem: koleno LED, nakloněné. Při 5 mA přidá rezistor 100 Ω 0.5 V; při 15 mA 1.5 V.</p>'),
};

/** Whether the tracer's live curve passes cross k. */
const passes = (ctx: GoalCtx, k: number): boolean => Boolean(ctx.tracer && through(ctx.tracer.live, ctx.tracer.targets[k], ctx.tracer.range));
/** Whether the held curve passes cross k. */
const heldPasses = (ctx: GoalCtx, k: number): boolean => Boolean(ctx.tracer && through(ctx.tracer.held, ctx.tracer.targets[k], ctx.tracer.range));
const liveStraight = (ctx: GoalCtx): boolean => Boolean(ctx.tracer && straight(ctx.tracer.live, ctx.tracer.range));
const mA = (a: number): string => `${(a * 1000).toFixed(a < 0.01 ? 1 : 0)} mA`;
const crossName = (ctx: GoalCtx, k: number): string => {
  const tg = ctx.tracer!.targets[k];
  return t(`cross ${k + 1} (${Number(tg.v.toFixed(2))} V, ${mA(tg.i)})`, `křížek ${k + 1} (${Number(tg.v.toFixed(2))} V, ${mA(tg.i)})`);
};

/** The resistance a straight live curve stands for: V / I at its far end on screen. */
function liveOhms(ctx: GoalCtx): number | null {
  const t = ctx.tracer;
  if (!t?.live || !straight(t.live, t.range)) return null;
  const pts = t.live.filter((p) => Math.abs(p.v) <= t.range.v && Math.abs(p.i) <= t.range.i);
  const far = pts.reduce((a, b) => (Math.hypot(b.v / t.range.v, b.i / t.range.i) > Math.hypot(a.v / t.range.v, a.i / t.range.i) ? b : a));
  return Math.abs(far.i) < 1e-9 ? null : far.v / far.i;
}

/** Problems with the tracer and its clips, before anything else. */
function tracerTrouble(ctx: GoalCtx): Hint | null {
  const tr = ctx.tracer;
  if (!tr) return null;
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  if (!tr.live) return { level: 'info', text: t('Clip the tracer on: drag red (+) into a hole on the strip of one leg, black (COM) onto the strip of the other leg.', 'Připoj charakterograf: přetáhni červenou svorku (+) do otvoru na pruhu jedné nožičky, černou (COM) na pruh druhé nožičky.') };
  const onScreen = tr.live.filter((p) => Math.abs(p.v) <= tr.range.v && Math.abs(p.i) <= tr.range.i);
  if (tr.live.every((p) => Math.abs(p.v) < tr.range.v * 0.01)) return { level: 'warn', text: t('A vertical line: the clips are joined straight by a wire, so current flows at 0 V (a short). Put a part between the two strips instead.', 'Svislá čára: svorky jsou propojené přímo drátem, takže proud teče při 0 V (zkrat). Dej mezi ty dva pruhy místo toho součástku.') };
  if (onScreen.every((p) => Math.abs(p.i) < tr.range.i * 0.01)) return { level: 'info', text: t('A flat line along zero: no current flows between the clips at any voltage. Is a part bridging the two strips the clips are on?', 'Plochá čára podél nuly: mezi svorkami neteče proud při žádném napětí. Spojuje nějaká součástka ty dva pruhy, na kterých svorky jsou?') };
  return null;
}

/** "your curve passes 4 V at 2.3 mA" for cross k. */
function missText(ctx: GoalCtx, k: number): string {
  const tr = ctx.tracer!;
  const target = tr.targets[k];
  const i = currentAt(tr.live, target.v);
  return i === null ? t(`It never reaches ${target.v} V on screen.`, `Na obrazovce nikdy nedosáhne ${target.v} V.`) : t(`At ${target.v} V it passes ${mA(i)}, ${crossName(ctx, k)} wants ${mA(target.i)}.`, `Při ${target.v} V ukazuje ${mA(i)}, ${crossName(ctx, k)} chce ${mA(target.i)}.`);
}

export const VA_LINE: ChallengeDef = {
  id: 'va-line',
  title: t('A straight line', 'Přímka'),
  brief: t('Meet the curve tracer. Trace a resistor through cross 1 on its screen, then make a line twice as steep through cross 2.', 'Seznam se s charakterografem. Změř rezistor tak, aby jeho přímka prošla křížkem 1 na obrazovce, pak udělej dvakrát strmější přímku přes křížek 2.'),
  intro: {
    kicker: t('New hex · new tool', 'Nový hex · nový nástroj'),
    headline: t('V-A Curves', 'V-A charakteristiky'),
    body: t('A multimeter gives one voltage and one current. A curve tracer asks a part a hundred questions at once: it sweeps the voltage from − to + and draws the current at every step. A resistor turns out to be a straight line; a diode, an LED and a lamp do not.', 'Multimetr ti dá jedno napětí a jeden proud. Charakterograf položí součástce sto otázek najednou: rozmítá napětí od − do + a v každém kroku zakreslí proud. Rezistor vyjde jako přímka; dioda, LED a žárovka ne.'),
    tools: [t('Curve tracer: + (red) and COM (black)', 'Charakterograf: + (červená) a COM (černá)'), t('Resistors 100 Ω to 10 kΩ', 'Rezistory 100 Ω až 10 kΩ')],
    knowledge: [t('Reading a V-A curve', 'Čtení V-A charakteristiky'), t('Slope and resistance', 'Sklon a odpor'), t('Parallel parts', 'Paralelní součástky')],
  },
  success: t('Straight lines through zero, the same both ways: that is Ohm’s law drawn. 1 kΩ gives 4 mA at 4 V; two of them side by side take twice the current: 500 Ω, twice as steep.', 'Přímky procházející nulou, stejné na obě strany: to je nakreslený Ohmův zákon. 1 kΩ dává 4 mA při 4 V; dva vedle sebe vezmou dvojnásobný proud: 500 Ω, dvakrát strmější.'),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.02 }, targets: [{ v: 4, i: 0.004 }, { v: 5, i: 0.01 }] },
  toolbox: [{ kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 2200 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'one', label: t('A straight line through cross 1 (4 V, 4 mA)', 'Přímka přes křížek 1 (4 V, 4 mA)'), latch: true, met: (ctx) => passes(ctx, 0) && liveStraight(ctx) },
    { id: 'two', label: t('Twice as steep: through cross 2 (5 V, 10 mA)', 'Dvakrát strmější: přes křížek 2 (5 V, 10 mA)'), latch: true, met: (ctx) => passes(ctx, 1) && liveStraight(ctx) },
  ],
  knowledge: [TRACER_CARD, VA_LINE_CARD, VA_PARALLEL_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'resistor')) return { level: 'info', text: t('Put a resistor on the board, then clip the tracer’s red and black on its two strips.', 'Dej na desku rezistor a pak připni červenou a černou svorku charakterografu na jeho dva pruhy.') };
    const trb = tracerTrouble(ctx);
    if (trb) return trb;
    const r = liveOhms(ctx);
    if (r === null) return { level: 'info', text: t('Clip the tracer across one resistor (or a group of them) and nothing else.', 'Připni charakterograf na jeden rezistor (nebo jejich skupinu) a na nic jiného.') };
    const k = done.has('one') ? 1 : 0;
    if (done.has('one') && done.has('two')) return { level: 'good', text: t(`Both crosses met. This line is ${formatOhms(Math.abs(r))}: R = V / I anywhere along it.`, `Oba křížky splněny. Tahle přímka je ${formatOhms(Math.abs(r))}: R = V / I kdekoli na ní.`) };
    if (passes(ctx, k)) return { level: 'good', text: t(`${formatOhms(Math.abs(r))}: through ${crossName(ctx, k)}.`, `${formatOhms(Math.abs(r))}: přes ${crossName(ctx, k)}.`) };
    const want = ctx.tracer!.targets[k].v / ctx.tracer!.targets[k].i;
    const steeper = Math.abs(r) > want;
    const more = k === 1 && steeper ? t(' No resistor in the bin is that small, but two side by side share the current: their curves add up.', ' Tak malý rezistor v zásobníku není, ale dva vedle sebe si proud rozdělí: jejich křivky se sečtou.') : '';
    return { level: 'info', text: t(`A straight line: ${formatOhms(Math.abs(r))}. ${missText(ctx, k)} `, `Přímka: ${formatOhms(Math.abs(r))}. ${missText(ctx, k)} `) + (steeper ? t('It needs to be steeper: less resistance.', 'Musí být strmější: menší odpor.') : t('It needs to be flatter: more resistance.', 'Musí být plošší: větší odpor.')) + more };
  },
};

export const VA_KNEE: ChallengeDef = {
  id: 'va-knee',
  title: t('The knee', 'Koleno'),
  brief: t('Trace the 1N4001 diode through cross 1. HOLD its curve and trace a red LED through cross 2 beside it. Then find the LED whose knee goes through cross 3.', 'Změř diodu 1N4001 přes křížek 1. Podrž její křivku (HOLD) a vedle ní změř červenou LED přes křížek 2. Pak najdi LED, jejíž koleno prochází křížkem 3.'),
  success: t('Backwards nothing, forwards nothing until the knee, then the current shoots up. The 1N4001 bends at 0.7 V, a red LED at 2 V, green at 2.9 V: the forward voltage is where the knee sits.', 'V závěrném směru nic, v propustném nic až do kolena, pak proud prudce vyletí. 1N4001 se láme při 0.7 V, červená LED při 2 V, zelená při 2.9 V: napětí v propustném směru je tam, kde leží koleno.'),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 5, i: 0.02 }, targets: [{ v: 0.7, i: 0.01 }, { v: 2, i: 0.015 }, { v: 2.9, i: 0.015 }] },
  toolbox: [{ kind: 'diode' }, { kind: 'led', ledColor: 'red' }, { kind: 'led', ledColor: 'green' }, { kind: 'led', ledColor: 'blue' }],
  goals: [
    { id: 'diode', label: t('The diode’s knee through cross 1 (0.7 V, 10 mA)', 'Koleno diody přes křížek 1 (0.7 V, 10 mA)'), latch: true, met: (ctx) => passes(ctx, 0) },
    { id: 'red', label: t('Diode on HOLD, a red LED through cross 2 (2 V, 15 mA)', 'Dioda na HOLD, červená LED přes křížek 2 (2 V, 15 mA)'), latch: true, met: (ctx) => heldPasses(ctx, 0) && passes(ctx, 1) },
    { id: 'green', label: t('The LED whose knee crosses 3 (2.9 V, 15 mA)', 'LED, jejíž koleno prochází křížkem 3 (2.9 V, 15 mA)'), latch: true, met: (ctx) => passes(ctx, 2) },
  ],
  knowledge: [KNEE_CARD, LED_KNEE_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'diode' || p.kind === 'led')) return { level: 'info', text: t('Put the diode on the board, then clip red on its anode’s strip and black on the cathode’s (the band).', 'Dej diodu na desku, pak připni červenou svorku na pruh její anody a černou na pruh katody (s proužkem).') };
    const trb = tracerTrouble(ctx);
    if (trb) return trb;
    const tr = ctx.tracer!;
    const live = tr.live!;
    const forward = live.some((p) => p.v > 0 && p.v <= tr.range.v && p.i > tr.range.i * 0.05);
    const backward = live.some((p) => p.v < 0 && p.v >= -tr.range.v && p.i < -tr.range.i * 0.05);
    if (!forward && backward) return { level: 'info', text: t('The current only flows at negative voltage: the part sits backwards between the clips. Swap red and black (or turn the part round).', 'Proud teče jen při záporném napětí: součástka je mezi svorkami obráceně. Prohoď červenou a černou (nebo součástku otoč).') };
    const knee = voltsAt(live, 0.01);
    if (done.has('diode') && done.has('red') && done.has('green')) return { level: 'good', text: t('Three knees: 0.7 V for silicon, 2 V for red, 2.9 V for green.', 'Tři kolena: 0.7 V pro křemík, 2 V pro červenou, 2.9 V pro zelenou.') };
    if (!done.has('diode')) {
      if (passes(ctx, 0)) return { level: 'good', text: t('The diode’s knee.', 'Koleno diody.') };
      return { level: 'info', text: knee === null ? t('Trace the 1N4001 diode: red on the anode, black on the band.', 'Změř diodu 1N4001: červenou na anodu, černou na proužek.') : t(`This knee passes 10 mA at ${knee.toFixed(2)} V. Cross 1 is for the plain 1N4001 diode, at 0.7 V.`, `Tohle koleno dosáhne 10 mA při ${knee.toFixed(2)} V. Křížek 1 patří obyčejné diodě 1N4001, při 0.7 V.`) };
    }
    if (!done.has('red')) {
      if (!heldPasses(ctx, 0)) return { level: 'info', text: t('Trace the diode again and press HOLD on the tracer: its curve stays on the screen, dashed. Then clip onto a red LED.', 'Změř diodu znovu a stiskni na charakterografu HOLD: její křivka zůstane na obrazovce, čárkovaně. Pak se připni na červenou LED.') };
      return { level: 'info', text: knee === null ? t('Now clip onto a red LED (red on its long leg, the anode).', 'Teď se připni na červenou LED (červenou svorku na její delší nožičku, anodu).') : t(`This one passes 10 mA at ${knee.toFixed(2)} V. Cross 2 wants the red LED.`, `Tahle dosáhne 10 mA při ${knee.toFixed(2)} V. Křížek 2 chce červenou LED.`) };
    }
    if (passes(ctx, 2)) return { level: 'good', text: t('That is the knee through cross 3.', 'To je koleno přes křížek 3.') };
    const at = voltsAt(live, 0.015);
    return { level: 'info', text: at === null ? t('Which LED reaches 15 mA at 2.9 V? Trace them one by one.', 'Která LED dosáhne 15 mA při 2.9 V? Změř je jednu po druhé.') : t(`This knee passes 15 mA at ${at.toFixed(2)} V; cross 3 is at 2.9 V. `, `Tohle koleno dosáhne 15 mA při ${at.toFixed(2)} V; křížek 3 je na 2.9 V. `) + (at < 2.9 ? t('Try an LED with a higher knee.', 'Zkus LED s vyšším kolenem.') : t('Try one with a lower knee.', 'Zkus LED s nižším kolenem.')) };
  },
};

export const VA_ADD: ChallengeDef = {
  id: 'va-add',
  title: t('Curves add up', 'Křivky se sčítají'),
  brief: t('Build one curve through crosses 1 and 2 with a red LED and a resistor in a row. Then a straight line through cross 3 from resistors side by side.', 'Postav jednu křivku přes křížky 1 a 2 z červené LED a rezistoru za sebou. Pak přímku přes křížek 3 z rezistorů vedle sebe.'),
  success: t('In a row, the same current flows through both, so the volts add: the LED’s knee leans over by the resistor’s share. Side by side, both get the same voltage and the currents add: two 220 Ω make 110 Ω.', 'Za sebou teče oběma stejný proud, takže se sčítají napětí: koleno LED se nakloní o podíl rezistoru. Vedle sebe mají oba stejné napětí a sčítají se proudy: dva 220 Ω dají 110 Ω.'),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 5, i: 0.02 }, targets: [{ v: 3.5, i: 0.015 }, { v: 2.45, i: 0.005 }, { v: 1.65, i: 0.015 }] },
  toolbox: [{ kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 47 }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 220 }],
  goals: [
    { id: 'series', label: t('LED and resistor in a row: through crosses 1 and 2', 'LED a rezistor za sebou: přes křížky 1 a 2'), latch: true, met: (ctx) => passes(ctx, 0) && passes(ctx, 1) },
    { id: 'parallel', label: t('Resistors side by side: a straight line through cross 3', 'Rezistory vedle sebe: přímka přes křížek 3'), latch: true, met: (ctx) => passes(ctx, 2) && liveStraight(ctx) },
  ],
  knowledge: [SERIES_CURVES_CARD, VA_PARALLEL_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const trb = tracerTrouble(ctx);
    if (trb) return trb;
    if (done.has('series') && done.has('parallel')) return { level: 'good', text: t('Both done: volts add in a row, currents add side by side.', 'Obojí hotovo: za sebou se sčítají napětí, vedle sebe proudy.') };
    const tr = ctx.tracer!;
    if (!done.has('series')) {
      if (passes(ctx, 0) || passes(ctx, 1)) return { level: 'info', text: t(`Through one cross, not both. ${passes(ctx, 0) ? missText(ctx, 1) : missText(ctx, 0)}`, `Přes jeden křížek, ne přes oba. ${passes(ctx, 0) ? missText(ctx, 1) : missText(ctx, 0)}`) };
      const at = voltsAt(tr.live, 0.015);
      if (liveStraight(ctx)) return { level: 'info', text: t('A straight line: only resistors. Crosses 1 and 2 need the LED’s knee, leaned over by a resistor in a row with it.', 'Přímka: jen rezistory. Křížky 1 a 2 potřebují koleno LED, nakloněné rezistorem zapojeným za ní.') };
      if (at !== null && at < 2.2) return { level: 'info', text: t(`The bare knee: 15 mA at ${at.toFixed(2)} V. Cross 1 needs 3.5 V at 15 mA: a resistor in a row adds 1.5 V at that current. Which value is that?`, `Holé koleno: 15 mA při ${at.toFixed(2)} V. Křížek 1 potřebuje 3.5 V při 15 mA: rezistor za sebou při tomhle proudu přidá 1.5 V. Jaká je to hodnota?`) };
      return { level: 'info', text: at === null ? t('Put the red LED and a resistor in a row and clip the tracer across both ends.', 'Zapoj červenou LED a rezistor za sebou a připni charakterograf na oba konce.') : t(`This pair passes 15 mA at ${at.toFixed(2)} V; cross 1 wants 3.5 V. `, `Tahle dvojice dosáhne 15 mA při ${at.toFixed(2)} V; křížek 1 chce 3.5 V. `) + (at < 3.5 ? t('More resistance in the row.', 'Víc odporu v řadě.') : t('Less resistance in the row.', 'Méně odporu v řadě.')) };
    }
    const r = liveOhms(ctx);
    if (r === null) return { level: 'info', text: t('Now only resistors between the clips: cross 3 wants a straight line, 1.65 V at 15 mA. That is 110 Ω.', 'Teď mezi svorkami jen rezistory: křížek 3 chce přímku, 1.65 V při 15 mA. To je 110 Ω.') };
    return { level: 'info', text: t(`A straight line: ${formatOhms(Math.abs(r))}. Cross 3 wants 110 Ω. Two equal resistors side by side halve the resistance.`, `Přímka: ${formatOhms(Math.abs(r))}. Křížek 3 chce 110 Ω. Dva stejné rezistory vedle sebe odpor rozpůlí.`) };
  },
};

// ====================================================================== Side hex: Lamp Curve

const LAMP_CARD: KnowledgeCard = {
  title: t('A filament lamp', 'Žárovka s vláknem'),
  wiki: 'Incandescent_light_bulb',
  html: t(`<p>A thin tungsten wire glowing white-hot. Tungsten’s resistance rises as it heats: this ${LAMP.volts} V ${LAMP.amps * 1000} mA bulb measures about ${LAMP.coldOhms} Ω cold but ${LAMP.hotOhms} Ω glowing at ${LAMP.volts} V.</p><p>So its curve starts steep (little resistance, cold) and bends over (more and more resistance as it heats). Read R = V / I at any point: it is different at every point.</p>`, `<p>Tenký wolframový drátek rozžhavený doběla. Odpor wolframu s teplotou roste: tahle žárovka ${LAMP.volts} V ${LAMP.amps * 1000} mA má za studena asi ${LAMP.coldOhms} Ω, ale rozžhavená při ${LAMP.volts} V ${LAMP.hotOhms} Ω.</p><p>Její křivka proto začíná strmě (malý odpor, studená) a ohýbá se (čím teplejší, tím větší odpor). Odečti R = V / I v libovolném bodě: v každém bodě vyjde jinak.</p>`),
};
const LAMP_SURGE_CARD: KnowledgeCard = {
  title: t('Switch-on surge', 'Proudový náraz při zapnutí'),
  wiki: 'Inrush_current',
  html: t('<p>Switched on cold, a bulb takes ten times its running current for a few milliseconds, until the filament heats up. That surge is why old bulbs usually failed at the moment they were switched on.</p>', '<p>Studená žárovka po zapnutí bere na pár milisekund desetinásobek svého provozního proudu, dokud se vlákno neohřeje. Kvůli tomuhle nárazu staré žárovky většinou praskly právě ve chvíli zapnutí.</p>'),
};

export const LP_CURVE: ChallengeDef = {
  id: 'lp-curve',
  title: t('A bending line', 'Ohnutá čára'),
  brief: t('Trace the lamp through crosses 1 and 2. HOLD its curve, then find the resistor whose straight line meets it at cross 1.', 'Změř žárovku přes křížky 1 a 2. Podrž její křivku (HOLD) a pak najdi rezistor, jehož přímka se s ní potká v křížku 1.'),
  intro: {
    kicker: t('Side hex · new part', 'Vedlejší hex · nová součástka'),
    headline: t('Lamp Curve', 'Křivka žárovky'),
    body: t('A light bulb is a resistor that heats up, and hot tungsten resists more. Its curve on the tracer starts steep and bends over: at every voltage it is a different resistance.', 'Žárovka je rezistor, který se zahřívá, a horký wolfram má větší odpor. Její křivka na charakterografu začíná strmě a ohýbá se: při každém napětí má jiný odpor.'),
    tools: [t('Lamp 6 V 50 mA', 'Žárovka 6 V 50 mA'), t('Resistors 47 Ω to 470 Ω', 'Rezistory 47 Ω až 470 Ω'), t('Curve tracer', 'Charakterograf')],
    knowledge: [t('Hot filaments resist more', 'Horké vlákno má větší odpor'), t('Switch-on surge', 'Proudový náraz při zapnutí')],
  },
  success: t(`At ${LAMP.volts} V the lamp is ${LAMP.hotOhms} Ω, the same as the resistor: their curves meet. But at 1 V it passes 20 mA where 120 Ω would pass 8: cold, the filament is only about ${LAMP.coldOhms} Ω.`, `Při ${LAMP.volts} V má žárovka ${LAMP.hotOhms} Ω, stejně jako rezistor: jejich křivky se potkají. Ale při 1 V jí teče 20 mA, kdežto přes 120 Ω by teklo 8: za studena má vlákno jen asi ${LAMP.coldOhms} Ω.`),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.08 }, targets: [{ v: 6, i: 0.05 }, { v: 1, i: 0.0204 }] },
  toolbox: [{ kind: 'lamp' }, { kind: 'resistor', ohms: 47 }, { kind: 'resistor', ohms: 120 }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'lamp', label: t('The lamp through crosses 1 and 2 (6 V, 50 mA and 1 V, 20 mA)', 'Žárovka přes křížky 1 a 2 (6 V, 50 mA a 1 V, 20 mA)'), latch: true, met: (ctx) => passes(ctx, 0) && passes(ctx, 1) },
    { id: 'match', label: t('Lamp on HOLD, a resistor’s straight line through cross 1', 'Žárovka na HOLD, přímka rezistoru přes křížek 1'), latch: true, met: (ctx) => heldPasses(ctx, 0) && heldPasses(ctx, 1) && passes(ctx, 0) && liveStraight(ctx) },
  ],
  knowledge: [LAMP_CARD, LAMP_SURGE_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'lamp')) return { level: 'info', text: t('Put the lamp on the board and clip the tracer across its two legs.', 'Dej žárovku na desku a připni charakterograf na její dvě nožičky.') };
    const trb = tracerTrouble(ctx);
    if (trb) return trb;
    if (done.has('lamp') && done.has('match')) return { level: 'good', text: t('Same at 6 V, very different below: the lamp is not one resistance but many.', 'Při 6 V stejné, níž úplně jiné: žárovka nemá jeden odpor, ale mnoho.') };
    if (!done.has('lamp')) {
      if (liveStraight(ctx)) return { level: 'info', text: t('A straight line: that is a resistor. Clip onto the lamp first.', 'Přímka: to je rezistor. Nejdřív se připni na žárovku.') };
      return { level: 'info', text: t('Clip onto the lamp alone: crosses 1 and 2 are points on its curve.', 'Připni se jen na žárovku: křížky 1 a 2 jsou body na její křivce.') };
    }
    if (!heldPasses(ctx, 0) || !heldPasses(ctx, 1)) return { level: 'info', text: t('Trace the lamp and press HOLD: its curve stays on the screen. Then clip onto a resistor.', 'Změř žárovku a stiskni HOLD: její křivka zůstane na obrazovce. Pak se připni na rezistor.') };
    const r = liveOhms(ctx);
    if (r === null) return { level: 'info', text: t('The lamp is on HOLD. Now clip onto a resistor alone: which straight line meets the lamp at 6 V, 50 mA?', 'Žárovka je na HOLD. Teď se připni jen na rezistor: která přímka se potká se žárovkou v bodě 6 V, 50 mA?') };
    return { level: 'info', text: t(`${formatOhms(Math.abs(r))}. ${missText(ctx, 0)} R = V / I at cross 1: 6 V / 50 mA.`, `${formatOhms(Math.abs(r))}. ${missText(ctx, 0)} R = V / I v křížku 1: 6 V / 50 mA.`) };
  },
};

export const LP_PAIR: ChallengeDef = {
  id: 'lp-pair',
  title: t('Two in a row', 'Dvě za sebou'),
  brief: t('Trace two lamps in a row through crosses 1 and 2. HOLD that curve, then trace one lamp alone through cross 3.', 'Změř dvě žárovky za sebou přes křížky 1 a 2. Podrž tu křivku (HOLD) a pak změř jednu žárovku samotnou přes křížek 3.'),
  success: t('Two 120 Ω resistors in a row would pass 25 mA at 6 V. The two lamps pass 36 mA: each gets only 3 V, runs cooler and resists less. Half the voltage is far more than half the current.', 'Dvěma rezistory 120 Ω za sebou by při 6 V teklo 25 mA. Dvěma žárovkám teče 36 mA: každá dostane jen 3 V, je chladnější a má menší odpor. Poloviční napětí dá mnohem víc než poloviční proud.'),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.08 }, targets: [{ v: 6, i: 0.036 }, { v: 2, i: 0.0205 }, { v: 6, i: 0.05 }] },
  toolbox: [{ kind: 'lamp' }, { kind: 'resistor', ohms: 120 }],
  goals: [
    { id: 'pair', label: t('Two lamps in a row through crosses 1 and 2 (6 V, 36 mA and 2 V, 20 mA)', 'Dvě žárovky za sebou přes křížky 1 a 2 (6 V, 36 mA a 2 V, 20 mA)'), latch: true, met: (ctx) => passes(ctx, 0) && passes(ctx, 1) },
    { id: 'one', label: t('The pair on HOLD, one lamp alone through cross 3 (6 V, 50 mA)', 'Dvojice na HOLD, jedna žárovka samotná přes křížek 3 (6 V, 50 mA)'), latch: true, met: (ctx) => heldPasses(ctx, 0) && heldPasses(ctx, 1) && passes(ctx, 2) },
  ],
  knowledge: [LAMP_CARD, SERIES_CURVES_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const lamps = ctx.circuit.parts.filter((p) => p.kind === 'lamp');
    if (lamps.length < 2 && !done.has('pair')) return { level: 'info', text: t('Two lamps in a row: one strip shared between them, the tracer across the far ends.', 'Dvě žárovky za sebou: jeden pruh mají společný, charakterograf připni na vnější konce.') };
    const trb = tracerTrouble(ctx);
    if (trb) return trb;
    if (done.has('pair') && done.has('one')) return { level: 'good', text: t('At 6 V one lamp takes 50 mA, two in a row 36 mA: not half.', 'Při 6 V bere jedna žárovka 50 mA, dvě za sebou 36 mA: ne polovinu.') };
    if (!done.has('pair')) {
      if (passes(ctx, 2)) return { level: 'info', text: t('That is one lamp alone (cross 3). Crosses 1 and 2 want two lamps in a row, the clips across both.', 'To je jedna žárovka samotná (křížek 3). Křížky 1 a 2 chtějí dvě žárovky za sebou, svorky přes obě.') };
      if (liveStraight(ctx)) return { level: 'info', text: t('A straight line: a resistor. Crosses 1 and 2 are for two lamps in a row.', 'Přímka: rezistor. Křížky 1 a 2 jsou pro dvě žárovky za sebou.') };
      return { level: 'info', text: t(`${missText(ctx, 0)} Two lamps in a row, nothing else between the clips.`, `${missText(ctx, 0)} Dvě žárovky za sebou, nic jiného mezi svorkami.`) };
    }
    if (!heldPasses(ctx, 0) || !heldPasses(ctx, 1)) return { level: 'info', text: t('Trace the pair again and press HOLD. Then clip across one lamp alone.', 'Změř dvojici znovu a stiskni HOLD. Pak se připni jen na jednu žárovku.') };
    return { level: 'info', text: t(`The pair is on HOLD. ${missText(ctx, 2)} Clip across a single lamp.`, `Dvojice je na HOLD. ${missText(ctx, 2)} Připni se na jedinou žárovku.`) };
  },
};

// ====================================================================== Side hex: Load Line

const LOAD_LINE_CARD: KnowledgeCard = {
  title: t('The load line', 'Zatěžovací přímka'),
  wiki: 'Load_line_(electronics)',
  html: t('<p>A battery with a resistor in front of it has a straight-line curve of its own: open, it gives the full voltage and no current; shorted, the most current (V / R) at 0 V. Everything it can feed lies on the line between those two ends.</p><p>The part it feeds has its own curve. Only one point lies on both: the <b>operating point</b> (Q), where the circuit will sit.</p>', '<p>Baterie s rezistorem před sebou má vlastní křivku, přímku: naprázdno dává plné napětí a žádný proud; nakrátko největší proud (V / R) při 0 V. Všechno, co může napájet, leží na přímce mezi těmito dvěma konci.</p><p>Součástka, kterou napájí, má vlastní křivku. Jen jeden bod leží na obou: <b>pracovní bod</b> (Q), kde se obvod ustálí.</p>'),
};
const MINUS_I_CARD: KnowledgeCard = {
  title: t('−I: tracing a supply', '−I: měření zdroje'),
  wiki: 'Th%C3%A9venin%27s_theorem',
  html: t('<p>A part takes current in; a supply pushes it out. Traced as it is, a supply’s line runs below zero. <b>−I</b> turns the current over, so the supply’s line and the part’s curve share the same corner of the screen and cross.</p>', '<p>Součástka proud přijímá; zdroj ho vytlačuje ven. Když zdroj změříš tak, jak je, vede jeho přímka pod nulou. <b>−I</b> proud otočí, takže přímka zdroje a křivka součástky leží ve stejném rohu obrazovky a protnou se.</p>'),
};

/** The LED-like held curve: dark below 1.5 V, about 15 mA at 2 V. */
function heldIsLed(ctx: GoalCtx): boolean {
  const t = ctx.tracer;
  if (!t?.held) return false;
  return through(t.held, { v: 2, i: 0.015 }, t.range, 0.03) && Math.abs(currentAt(t.held, 1.5) ?? 1) < 0.0005;
}

/** Red LEDs with the anode on `net` and the cathode on the − rail: their current. */
function ledInGap(ctx: GoalCtx, net: string | null): number | null {
  const nl = ctx.sim.netlist;
  const led = leds(ctx.circuit).find((p) => !p.burnt && (net === null || nl.netOfHole(p.legs[0]) === net) && nl.netOfHole(p.legs[1]) === nl.minus);
  return led ? ledCurrent(ctx, led) : null;
}

export const LL_MEET: ChallengeDef = {
  id: 'll-meet',
  title: t('Where they meet', 'Kde se potkají'),
  brief: t('R1 hangs from + with its far end free. Trace the red LED and HOLD it. Then clip across the gap (red on R1’s free end, black on −) with −I on: the circuit’s own line. Where they cross, the LED will sit: plug it in and see.', 'R1 visí z + a jeho druhý konec je volný. Změř červenou LED a podrž ji (HOLD). Pak se se zapnutým −I připni přes mezeru (červenou na volný konec R1, černou na −): vlastní přímka obvodu. Kde se protnou, tam bude LED pracovat: zapoj ji a přesvědč se.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: t('Load Line', 'Zatěžovací přímka'),
    body: t('A part does not choose its own current: the circuit feeding it has a curve too, a straight line. Draw both on one screen and the operating point is where they cross. Engineers did this with a ruler and a datasheet long before simulators.', 'Součástka si svůj proud nevybírá: obvod, který ji napájí, má také křivku, přímku. Nakresli obě na jednu obrazovku a pracovní bod je tam, kde se protnou. Inženýři to dělali s pravítkem a katalogovým listem dávno před simulátory.'),
    tools: [t('Red LED', 'Červená LED'), t('Curve tracer with −I', 'Charakterograf s −I')],
    knowledge: [t('The load line', 'Zatěžovací přímka'), t('−I: tracing a supply', '−I: měření zdroje')],
  },
  success: t('The circuit’s line runs from 9 V (nothing connected) to 19 mA (the gap shorted). The LED’s curve crosses it at about 2 V and 15 mA, and that is just what it runs at once plugged in.', 'Přímka obvodu vede od 9 V (nic nepřipojeno) k 19 mA (mezera zkratovaná). Křivka LED ji protíná zhruba ve 2 V a 15 mA, a přesně tak LED po zapojení pracuje.'),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.02 } },
  initial: [
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp10', 'j10'], color: '#C9281C' },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h10', 'h15'], ohms: 470 },
  ],
  toolbox: [{ kind: 'led', ledColor: 'red' }],
  goals: [
    { id: 'held', label: t('The red LED’s curve on HOLD', 'Křivka červené LED na HOLD'), latch: true, met: heldIsLed },
    {
      id: 'line',
      label: t('The circuit’s line (−I on) across the gap, crossing the LED’s curve', 'Přímka obvodu (−I zapnuto) přes mezeru, protíná křivku LED'),
      latch: true,
      met: (ctx) => {
        const t = ctx.tracer;
        return Boolean(t && t.flip && heldIsLed(ctx) && through(t.live, { v: 0, i: 9 / 470.5 }, t.range) && through(t.live, { v: 9, i: 0 }, t.range) && crossing(t.held, t.live, t.range));
      },
    },
    { id: 'lit', label: t('The LED in the gap, lit at the crossing (14–16 mA)', 'LED v mezeře svítí v průsečíku (14–16 mA)'), met: (ctx) => { const i = ledInGap(ctx, ctx.sim.netlist.netOfHole('h15')); return i !== null && i >= 0.014 && i <= 0.016; } },
  ],
  knowledge: [LOAD_LINE_CARD, MINUS_I_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const tr = ctx.tracer!;
    const i = ledInGap(ctx, ctx.sim.netlist.netOfHole('h15'));
    if (done.has('held') && done.has('line')) {
      if (i !== null && i >= 0.014 && i <= 0.016) return { level: 'good', text: t(`${mA(i)} through the LED: the operating point the two curves predicted.`, `${mA(i)} skrz LED: pracovní bod, který obě křivky předpověděly.`) };
      return { level: 'info', text: t('Now plug the LED into the gap: anode (long leg) on R1’s free strip, cathode to the − rail.', 'Teď zapoj LED do mezery: anodu (delší nožičku) na volný pruh R1, katodu na lištu −.') };
    }
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    if (!done.has('held')) {
      if (!ctx.circuit.parts.some((p) => p.kind === 'led')) return { level: 'info', text: t('Put the red LED on the board away from R1, clip the tracer across it (red on the long leg) and press HOLD.', 'Dej červenou LED na desku stranou od R1, připni na ni charakterograf (červenou na delší nožičku) a stiskni HOLD.') };
      if (!tr.live) return { level: 'info', text: t('Clip the tracer across the LED: red on the anode’s strip, black on the cathode’s.', 'Připni charakterograf na LED: červenou na pruh anody, černou na pruh katody.') };
      if (tr.flip) return { level: 'info', text: t('−I is on: the LED’s curve is drawn upside down. Turn −I off for the LED, then HOLD.', '−I je zapnuté: křivka LED se kreslí vzhůru nohama. Pro LED −I vypni, pak HOLD.') };
      return { level: 'info', text: t('When the LED’s knee is on the screen, press HOLD.', 'Až bude koleno LED na obrazovce, stiskni HOLD.') };
    }
    if (!tr.live) return { level: 'info', text: t('Now clip across the gap: red on R1’s free strip (column 15), black on the − rail.', 'Teď se připni přes mezeru: červenou na volný pruh R1 (sloupec 15), černou na lištu −.') };
    if (!tr.flip) return { level: 'info', text: t('That line runs below zero: the circuit pushes current out of red. Press −I to turn it over.', 'Ta přímka vede pod nulou: obvod tlačí proud ven z červené svorky. Stiskni −I a otoč ji.') };
    return { level: 'info', text: t('Clip red on R1’s free end and black on the − rail, nothing else between them.', 'Připni červenou na volný konec R1 a černou na lištu −, nic jiného mezi nimi.') };
  },
};

export const LL_PICK: ChallengeDef = {
  id: 'll-pick',
  title: t('Pick the line', 'Vyber přímku'),
  brief: t('This time you choose the resistor. Hold the red LED’s curve, then find the resistor (from + to the gap) whose line crosses it on cross 1: 2 V, 10 mA. Then plug the LED in.', 'Tentokrát rezistor vybíráš ty. Podrž křivku červené LED a pak najdi rezistor (z + do mezery), jehož přímka ji protne v křížku 1: 2 V, 10 mA. Pak LED zapoj.'),
  success: t('The line runs from 9 V down to 9 V / R at 0 V: a bigger resistor makes it flatter, and the crossing slides down the LED’s knee. 680 Ω puts it at 10 mA. Without the tracer: (9 − 2) V / 10 mA = 700 Ω, and 680 Ω is the nearest standard value.', 'Přímka vede od 9 V dolů k 9 V / R při 0 V: větší rezistor ji udělá plošší a průsečík sklouzne po koleni LED dolů. 680 Ω ho posune na 10 mA. Bez charakterografu: (9 − 2) V / 10 mA = 700 Ω a 680 Ω je nejbližší řadová hodnota.'),
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.02 }, targets: [{ v: 2, i: 0.01 }] },
  initial: [{ id: 'w1', kind: 'wire', label: 'W1', legs: ['bp10', 'j10'], color: '#C9281C' }],
  toolbox: [{ kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 680 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    {
      id: 'q',
      label: t('The LED’s curve and the circuit’s line meet on cross 1 (2 V, 10 mA)', 'Křivka LED a přímka obvodu se potkají v křížku 1 (2 V, 10 mA)'),
      latch: true,
      met: (ctx) => {
        const t = ctx.tracer;
        const q = t && crossing(t.held, t.live, t.range);
        return Boolean(q && t && heldIsLed(ctx) && Math.hypot((q.v - 2) / t.range.v, (q.i - 0.01) / t.range.i) < TARGET_TOL);
      },
    },
    { id: 'lit', label: t('Built: the LED from the gap to −, lit at 9.5–11 mA', 'Postaveno: LED z mezery na −, svítí při 9.5–11 mA'), met: (ctx) => { const i = ledInGap(ctx, null); return i !== null && i >= 0.0095 && i <= 0.011; } },
  ],
  knowledge: [LOAD_LINE_CARD, MINUS_I_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const tr = ctx.tracer!;
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    if (done.has('q')) {
      const i = ledInGap(ctx, null);
      if (i !== null && i >= 0.0095 && i <= 0.011) return { level: 'good', text: t(`${mA(i)}: right on the crossing.`, `${mA(i)}: přesně v průsečíku.`) };
      return { level: 'info', text: i === null ? t('Plug the LED in: anode on the resistor’s free strip, cathode to the − rail.', 'Zapoj LED: anodu na volný pruh rezistoru, katodu na lištu −.') : t(`The LED runs at ${mA(i)}. Use the resistor whose line crossed at 10 mA.`, `LED teče ${mA(i)}. Použij rezistor, jehož přímka ji protnula v 10 mA.`) };
    }
    if (!heldIsLed(ctx)) return { level: 'info', text: t('First the LED alone: clip across it (red on the long leg), −I off, and press HOLD.', 'Nejdřív samotnou LED: připni se na ni (červenou na delší nožičku), −I vypnuté, a stiskni HOLD.') };
    const q = crossing(tr.held, tr.live, tr.range);
    if (!tr.live) return { level: 'info', text: t('Put a resistor from the end of W1 (column 10) to a free strip, then clip across the gap: red on its free end, black on −. −I on.', 'Dej rezistor z konce W1 (sloupec 10) na volný pruh, pak se připni přes mezeru: červenou na jeho volný konec, černou na −. −I zapnuté.') };
    if (!tr.flip) return { level: 'info', text: t('Press −I to turn the supply’s line over, so it crosses the LED’s curve.', 'Stiskni −I, aby se přímka zdroje otočila a protnula křivku LED.') };
    if (!q) return { level: 'info', text: t('No crossing yet: clip red on the resistor’s free end, black on the − rail.', 'Zatím žádný průsečík: připni červenou na volný konec rezistoru, černou na lištu −.') };
    return { level: 'info', text: t(`They cross at ${q.v.toFixed(2)} V, ${mA(q.i)}. `, `Protínají se v ${q.v.toFixed(2)} V, ${mA(q.i)}. `) + (q.i > 0.01 ? t('Too much current: a bigger resistor makes the line flatter.', 'Moc proudu: větší rezistor udělá přímku plošší.') : t('Too little: a smaller resistor makes the line steeper.', 'Málo proudu: menší rezistor udělá přímku strmější.')) };
  },
};

// ====================================================================== Regulators

const BATTERY_12: Battery = { ...BATTERY, volts: 12 };
const AC_12V: Battery = { ...BATTERY, volts: 12, ac: { hz: 50 } };

const REGULATOR_CARD: KnowledgeCard = {
  title: t('The linear regulator', 'Lineární stabilizátor'),
  wiki: 'Linear_regulator',
  html: t('<p>Three legs: <b>IN</b>, <b>GND</b>, <b>OUT</b>. Inside, a transistor between IN and OUT is turned up or down a thousand times a second so that OUT stays at exactly 5 V above GND, whatever the input does and whatever the load takes.</p><p>The LM7805 (pins IN, GND, OUT, looking at its printed face) is the classic: any input from about 7 V up, 5 V out.</p>', '<p>Tři nožičky: <b>IN</b>, <b>GND</b>, <b>OUT</b>. Uvnitř je mezi IN a OUT tranzistor, který se tisíckrát za sekundu přivírá a otevírá tak, aby OUT zůstával přesně 5 V nad GND, ať vstup dělá cokoli a zátěž bere cokoli.</p><p>LM7805 (vývody IN, GND, OUT při pohledu na potištěnou stranu) je klasika: jakýkoli vstup zhruba od 7 V výš, na výstupu 5 V.</p>'),
};
const DROPOUT_CARD: KnowledgeCard = {
  title: t('Headroom and dropout', 'Rezerva a dropout'),
  wiki: 'Low-dropout_regulator',
  html: t('<p>The transistor inside can only take voltage away, never add it, and it needs some across itself to work: about <b>2 V</b> for the LM7805. Below 7 V in, the output just follows the input 2 V lower: <b>dropout</b>.</p><p>Low-dropout (LDO) regulators get by with a few tenths of a volt.</p>', '<p>Tranzistor uvnitř umí napětí jen ubrat, nikdy přidat, a ke své práci potřebuje nějaké napětí sám na sobě: u LM7805 asi <b>2 V</b>. Pod 7 V na vstupu výstup jen sleduje vstup o 2 V níž: <b>dropout</b>.</p><p>Stabilizátory s nízkým úbytkem (LDO, low-dropout) si vystačí s několika desetinami voltu.</p>'),
};
const REG_SUPPLY_CARD: KnowledgeCard = {
  title: t('Rectify, smooth, regulate', 'Usměrnit, vyhladit, stabilizovat'),
  wiki: 'Power_supply#Linear_power_supply',
  html: t('<p>The bridge turns AC into bumps, the capacitor fills the gaps (leaving a little ripple), the regulator irons out the rest. As long as the bottom of the ripple stays above 7 V, the LM7805 gives a flat 5 V.</p><p>This is what was inside every mains adapter for decades.</p>', '<p>Můstek udělá ze střídavého napětí hrby, kondenzátor vyplní mezery (zůstane jen malé zvlnění), stabilizátor vyžehlí zbytek. Dokud dno zvlnění zůstává nad 7 V, dává LM7805 rovných 5 V.</p><p>Přesně tohle bylo desítky let uvnitř každého síťového adaptéru.</p>'),
};

/** Regulators of one model on the board, not burnt. */
const regsOf = (c: Circuit, model: RegModel): Part[] => c.parts.filter((p) => p.kind === 'reg' && !p.burnt && (p.model ?? 'LM7805') === model);

/** A regulator's nets by role. */
function regNetsOf(ctx: GoalCtx, p: Part): { input: string; ref: string; output: string } | null {
  const r = regRoles(p);
  const nl = ctx.sim.netlist;
  return r ? { input: nl.netOfHole(r.input), ref: nl.netOfHole(r.ref), output: nl.netOfHole(r.output) } : null;
}

/** The first regulator of this model whose reference (GND or ADJ) and output make sense: output on a strip of its own. */
function regAt(ctx: GoalCtx, model: RegModel = 'LM7805'): { reg: Part; nets: { input: string; ref: string; output: string } } | null {
  const nl = ctx.sim.netlist;
  for (const reg of regsOf(ctx.circuit, model)) {
    const nets = regNetsOf(ctx, reg);
    if (!nets) continue;
    if (nets.output === nl.plus || nets.output === nl.minus || nets.output === nets.input || nets.output === nets.ref) continue;
    return { reg, nets };
  }
  return null;
}

/** An LM7805 straight on the battery: IN on +, GND on −, OUT on its own strip. */
function reg5Wired(ctx: GoalCtx): ReturnType<typeof regAt> {
  const at = regAt(ctx);
  const nl = ctx.sim.netlist;
  return at && at.nets.input === nl.plus && at.nets.ref === nl.minus ? at : null;
}

const regOut = (ctx: GoalCtx, reg: Part): number => ctx.sim.current.get(reg.id) ?? 0;

/** Problems with regulators that come before anything else. */
function regTrouble(ctx: GoalCtx): Hint | null {
  const trb = meterTrouble(ctx) ?? troubleHint(ctx);
  if (trb) return trb;
  for (const p of ctx.circuit.parts) {
    if (p.kind !== 'reg') continue;
    const st = ctx.sim.regs.get(p.id);
    if (st?.mode === 'shutdown') return { level: 'warn', text: t(`${p.label} would have to turn too many watts into heat, so it shut itself down: its output is off. Less load, less input voltage, or a heatsink.`, `${p.label} by musel přeměnit v teplo příliš mnoho wattů, a tak se sám vypnul: jeho výstup nedává nic. Menší zátěž, nižší vstupní napětí, nebo chladič.`) };
    const nets = regNetsOf(ctx, p);
    if (nets && nets.output === ctx.sim.netlist.plus) return { level: 'warn', text: t(`${p.label}’s OUT is on the + rail: the pins are ${REG_MODELS[p.model ?? 'LM7805'].pins.join(', ')}, from the left with the printed face towards you.`, `OUT součástky ${p.label} je na liště +: vývody jsou ${REG_MODELS[p.model ?? 'LM7805'].pins.join(', ')}, zleva, potištěnou stranou k tobě.`) };
  }
  return null;
}

export const RG_FIVE: ChallengeDef = {
  id: 'rg-five',
  title: t('Five volts, steady', 'Pět voltů, stabilně'),
  brief: t('Wire the LM7805: IN on +, GND on −, OUT on a strip of its own. Measure OUT, then hang a load on it (an LED with a resistor) and measure again: still 5 V (4.9–5.1 V).', 'Zapoj LM7805: IN na +, GND na −, OUT na vlastní pruh. Změř OUT, pak na něj připoj zátěž (LED s rezistorem) a změř znovu: pořád 5 V (4.9–5.1 V).'),
  intro: {
    kicker: t('New hex · new part', 'Nový hex · nová součástka'),
    headline: t('Regulators', 'Stabilizátory'),
    body: t('A divider sags under a load, a zener wastes current all the time. A regulator chip does the job properly: whatever comes in (above about 7 V) and whatever the load takes, its output stays at 5 V. Then: what it needs to work, and what it costs.', 'Dělič pod zátěží poklesne, Zenerova dioda pořád plýtvá proudem. Čip stabilizátoru to udělá pořádně: ať na vstup přijde cokoli (nad zhruba 7 V) a zátěž bere cokoli, jeho výstup zůstane na 5 V. Pak uvidíš, co potřebuje ke své práci a co to stojí.'),
    tools: [t('LM7805 regulator (IN, GND, OUT)', 'Stabilizátor LM7805 (IN, GND, OUT)'), t('Red LED, resistors', 'Červená LED, rezistory'), t('Multimeter', 'Multimetr')],
    knowledge: [t('The linear regulator', 'Lineární stabilizátor'), t('Headroom and dropout', 'Rezerva a dropout'), t('Rectify, smooth, regulate', 'Usměrnit, vyhladit, stabilizovat')],
  },
  success: t('9 V in, 5.00 V out, with or without the load. The chip turns its inner transistor up and down so that OUT never moves; the 4 V it takes away it turns into a little heat.', '9 V dovnitř, 5.00 V ven, se zátěží i bez ní. Čip přivírá a otevírá svůj vnitřní tranzistor tak, aby se OUT nikdy nepohnul; ty 4 V, které ubere, promění v trochu tepla.'),
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'reg', model: 'LM7805' }, { kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'wired', label: t('LM7805: IN on +, GND on −, OUT on a strip of its own', 'LM7805: IN na +, GND na −, OUT na vlastním pruhu'), met: (ctx) => Boolean(reg5Wired(ctx)) },
    { id: 'measured', label: t('OUT measured at 4.9–5.1 V', 'OUT naměřen na 4.9–5.1 V'), latch: true, met: (ctx) => { const at = reg5Wired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m !== null && m !== undefined && inside(m, 4.9, 5.1); } },
    { id: 'loaded', label: t('Still 4.9–5.1 V measured with a load taking at least 5 mA', 'Pořád naměřeno 4.9–5.1 V se zátěží, která bere aspoň 5 mA'), latch: true, met: (ctx) => { const at = reg5Wired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return Boolean(at && m !== null && m !== undefined && inside(m, 4.9, 5.1) && regOut(ctx, at.reg) >= 0.005); } },
    noBurnt,
  ],
  knowledge: [REGULATOR_CARD, DROPOUT_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trb = regTrouble(ctx);
    if (trb) return trb;
    const reg = regsOf(ctx.circuit, 'LM7805')[0];
    if (!reg) return { level: 'info', text: t('Put the LM7805 on the board: its three legs go into three neighbouring holes of one row. Left to right: IN, GND, OUT.', 'Dej LM7805 na desku: jeho tři nožičky jdou do tří sousedních otvorů jedné řady. Zleva doprava: IN, GND, OUT.') };
    const at = reg5Wired(ctx);
    if (!at) return { level: 'info', text: t(`Wire ${reg.label}: IN (left leg) to the + rail, GND (middle) to the − rail, OUT (right) stays on a strip of its own.`, `Zapoj ${reg.label}: IN (levou nožičku) na lištu +, GND (prostřední) na lištu −, OUT (pravá) zůstane na vlastním pruhu.`) };
    const v = netV(ctx, at.nets.output);
    const m = readingOn(ctx, [at.nets.output]);
    const done = ctx.latched ?? new Set<string>();
    if (m === null) return { level: 'info', text: t(`OUT is at ${v.toFixed(2)} V. `, `OUT je na ${v.toFixed(2)} V. `) + probeAdvice(ctx, t('the OUT strip', 'pruh OUT')) };
    if (done.has('loaded')) return { level: 'good', text: t(`${m.toFixed(2)} V with ${mA(regOut(ctx, at.reg))} going out: steady.`, `${m.toFixed(2)} V při odběru ${mA(regOut(ctx, at.reg))}: stabilně.`) };
    if (regOut(ctx, at.reg) < 0.005) return { level: 'info', text: t(`${m.toFixed(2)} V, but nothing takes current from it yet. Add a load from OUT to −: an LED with a resistor in a row.`, `${m.toFixed(2)} V, ale zatím z něj nic neodebírá proud. Přidej zátěž z OUT na −: LED s rezistorem za sebou.`) };
    return { level: 'info', text: t(`${m.toFixed(2)} V with ${mA(regOut(ctx, at.reg))} out.`, `${m.toFixed(2)} V, odběr ${mA(regOut(ctx, at.reg))}.`) };
  },
};

export const RG_DROPOUT: ChallengeDef = {
  id: 'rg-dropout',
  title: t('Headroom', 'Rezerva'),
  brief: t('This LM7805 is fed through R1 (100 Ω), like a long thin cable: the more the load takes, the less reaches IN. Find a load (resistor from OUT to −) that still gets 5 V (4.9–5.1 V) at 9 mA or more, then one that makes OUT sag below 4.8 V, and measure IN while it sags.', 'Tenhle LM7805 je napájený přes R1 (100 Ω), jako dlouhým tenkým kabelem: čím víc zátěž bere, tím méně dorazí na IN. Najdi zátěž (rezistor z OUT na −), která pořád dostane 5 V (4.9–5.1 V) při 9 mA nebo víc, pak takovou, při které OUT poklesne pod 4.8 V, a během poklesu změř IN.'),
  success: t('With 470 Ω the input sits at 7.5 V: just enough. With 220 Ω the cable drops more, IN falls to 6.6 V, and the regulator has no room left: OUT follows IN, 2 V lower. Keep the input 2 V above the output, always.', 'S 470 Ω je vstup na 7.5 V: tak akorát. S 220 Ω kabel ubere víc, IN klesne na 6.6 V a stabilizátor už nemá rezervu: OUT sleduje IN o 2 V níž. Vstup drž vždycky 2 V nad výstupem.'),
  battery: BATTERY,
  meter: true,
  initial: [
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
    { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h10'], ohms: 100 },
    { id: 'u1', kind: 'reg', label: 'U1', legs: ['g10', 'g12'], model: 'LM7805' },
    { id: 'w2', kind: 'wire', label: 'W2', legs: ['j11', 'bn11'], color: '#1F1F1F' },
  ],
  toolbox: [{ kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'ok', label: t('OUT measured at 4.9–5.1 V with at least 9 mA out', 'OUT naměřen na 4.9–5.1 V při odběru aspoň 9 mA'), latch: true, met: (ctx) => { const at = regAt(ctx); const m = at && readingOn(ctx, [at.nets.output]); return Boolean(at && m != null && inside(m, 4.9, 5.1) && regOut(ctx, at.reg) >= 0.009); } },
    { id: 'sag', label: t('A heavier load: OUT measured below 4.8 V', 'Těžší zátěž: OUT naměřen pod 4.8 V'), latch: true, met: (ctx) => { const at = regAt(ctx); const m = at && readingOn(ctx, [at.nets.output]); return Boolean(at && m != null && m < 4.8 && m > 1 && regOut(ctx, at.reg) > 0.009); } },
    { id: 'head', label: t('While it sags: IN measured below 7 V', 'Během poklesu: IN naměřen pod 7 V'), latch: true, met: (ctx) => { const at = regAt(ctx); const m = at && readingOn(ctx, [at.nets.input]); return Boolean(at && m != null && m < 7 && ctx.sim.regs.get(at.reg.id)?.mode === 'drop'); } },
  ],
  knowledge: [DROPOUT_CARD, REGULATOR_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trb = regTrouble(ctx);
    if (trb) return trb;
    const at = regAt(ctx);
    if (!at) return { level: 'info', text: t('U1’s OUT is the strip at column 12: put a resistor from there to the − rail.', 'OUT součástky U1 je pruh ve sloupci 12: dej odtud rezistor na lištu −.') };
    const i = regOut(ctx, at.reg);
    const vin = netV(ctx, at.nets.input);
    const vout = netV(ctx, at.nets.output);
    const done = ctx.latched ?? new Set<string>();
    const mode = ctx.sim.regs.get(at.reg.id)?.mode;
    if (i < 0.002) return { level: 'info', text: t(`IN ${vin.toFixed(2)} V, OUT ${vout.toFixed(2)} V, and no load. Put a resistor from OUT (column 12) to −, then measure.`, `IN ${vin.toFixed(2)} V, OUT ${vout.toFixed(2)} V a žádná zátěž. Dej rezistor z OUT (sloupec 12) na − a pak měř.`) };
    const state = mode === 'drop' ? t(`In dropout: IN is only ${vin.toFixed(2)} V, OUT follows 2 V below.`, `V dropoutu: IN je jen ${vin.toFixed(2)} V, OUT ho sleduje o 2 V níž.`) : t(`${(vin - vout).toFixed(2)} V of headroom.`, `Rezerva ${(vin - vout).toFixed(2)} V.`);
    if (!done.has('ok')) return { level: 'info', text: t(`${mA(i)} out. ${state} `, `Odběr ${mA(i)}. ${state} `) + (i < 0.009 ? t('The goal wants at least 9 mA and still 5 V.', 'Cíl chce aspoň 9 mA a pořád 5 V.') : probeAdvice(ctx, 'OUT')) };
    if (!done.has('sag')) return { level: 'info', text: t(`${mA(i)} out. ${state} Now a heavier load: smaller resistance, more current, more drop in R1.`, `Odběr ${mA(i)}. ${state} Teď těžší zátěž: menší odpor, víc proudu, větší úbytek na R1.`) };
    if (!done.has('head')) return { level: 'info', text: t(`${state} Measure IN (column 10) now.`, `${state} Teď změř IN (sloupec 10).`) };
    return { level: 'good', text: state };
  },
};

/** The scope across a regulator's OUT and its GND: the trace (null otherwise). */
function traceOnOut(ctx: GoalCtx): { at: NonNullable<ReturnType<typeof regAt>>; trace: number[] } | null {
  const at = regAt(ctx);
  const r = ctx.reading;
  if (!at || !r || r.redNet !== at.nets.output || r.blackNet !== at.nets.ref || !ctx.sim.scope) return null;
  return { at, trace: ctx.sim.scope };
}

export const RG_MAINS: ChallengeDef = {
  id: 'rg-mains',
  title: t('From the wall', 'Ze zásuvky'),
  brief: t('A 12 V transformer, a bridge and 1000 µF are ready: DC with ripple between columns 20 (+) and 21 (−). Add the LM7805 (IN on 20, GND on 21) and a load on OUT, then put the scope across OUT and GND: a flat 4.9–5.1 V at every moment.', 'Transformátor 12 V, můstek a 1000 µF jsou připravené: stejnosměrné napětí se zvlněním mezi sloupci 20 (+) a 21 (−). Přidej LM7805 (IN na 20, GND na 21) a zátěž na OUT, pak připoj osciloskop na OUT a GND: rovných 4.9–5.1 V v každém okamžiku.'),
  success: t('The capacitor’s voltage still ripples, but it never dips below 7 V, so the LM7805 has room all the time and its output is dead flat. Transformer, bridge, capacitor, regulator: a mains power supply.', 'Napětí na kondenzátoru se pořád vlní, ale nikdy neklesne pod 7 V, takže LM7805 má celou dobu rezervu a jeho výstup je dokonale rovný. Transformátor, můstek, kondenzátor, stabilizátor: síťový zdroj.'),
  battery: AC_12V,
  meter: true,
  instrument: 'scope',
  initial: [
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
    { id: 'w2', kind: 'wire', label: 'W2', legs: ['j9', 'bn9'], color: '#1F1F1F' },
    { id: 'd1', kind: 'diode', label: 'D1', legs: ['f5', 'f11'] },
    { id: 'd2', kind: 'diode', label: 'D2', legs: ['g9', 'g11'] },
    { id: 'd3', kind: 'diode', label: 'D3', legs: ['h7', 'h5'] },
    { id: 'd4', kind: 'diode', label: 'D4', legs: ['i7', 'i9'] },
    { id: 'w3', kind: 'wire', label: 'W3', legs: ['h11', 'c20'], color: '#C9281C' },
    { id: 'w4', kind: 'wire', label: 'W4', legs: ['j7', 'c21'], color: '#1F1F1F' },
    { id: 'c1', kind: 'capacitor', label: 'C1', legs: ['a20', 'a21'], uf: 1000 },
  ],
  toolbox: [{ kind: 'reg', model: 'LM7805' }, { kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'flat', label: t('Scope across OUT and GND: 4.9–5.1 V at every moment', 'Osciloskop na OUT a GND: 4.9–5.1 V v každém okamžiku'), latch: true, met: (ctx) => { const t = traceOnOut(ctx); return Boolean(t && t.trace.every((v) => inside(v, 4.9, 5.1))); } },
    { id: 'loaded', label: t('A load on OUT taking at least 5 mA', 'Zátěž na OUT, která bere aspoň 5 mA'), met: (ctx) => { const at = regAt(ctx); return Boolean(at && regOut(ctx, at.reg) >= 0.005); } },
    noBurnt,
  ],
  knowledge: [REG_SUPPLY_CARD, RIPPLE_CARD, DROPOUT_CARD],
  hint(ctx) {
    const trb = regTrouble(ctx);
    if (trb) return trb;
    const reg = regsOf(ctx.circuit, 'LM7805')[0];
    if (!reg) return { level: 'info', text: t('Put the LM7805 with IN on column 20 (the capacitor’s +), GND on 21 (its −); OUT lands on 22.', 'Dej LM7805 tak, aby IN byl na sloupci 20 (+ kondenzátoru) a GND na 21 (jeho −); OUT vyjde na 22.') };
    const at = regAt(ctx);
    if (!at) return { level: 'info', text: t(`${reg.label}: IN on column 20, GND on 21, OUT on a strip of its own.`, `${reg.label}: IN na sloupec 20, GND na 21, OUT na vlastní pruh.`) };
    if (regOut(ctx, at.reg) < 0.005) return { level: 'info', text: t('Now a load from OUT to GND (column 21, not the − rail: that is one of the AC wires): an LED with a resistor.', 'Teď zátěž z OUT na GND (sloupec 21, ne na lištu −: to je jeden ze střídavých přívodů): LED s rezistorem.') };
    const tr = traceOnOut(ctx);
    if (!tr) return { level: 'info', text: t('Put the scope across OUT: red on the OUT strip, black on GND (column 21).', 'Připoj osciloskop na OUT: červenou sondu na pruh OUT, černou na GND (sloupec 21).') };
    const lo = Math.min(...tr.trace);
    const hi = Math.max(...tr.trace);
    if (lo >= 4.9 && hi <= 5.1) return { level: 'good', text: t(`${lo.toFixed(2)}–${hi.toFixed(2)} V: flat. Move red to column 20 to see the ripple the regulator irons out.`, `${lo.toFixed(2)}–${hi.toFixed(2)} V: rovné. Přesuň červenou na sloupec 20 a uvidíš zvlnění, které stabilizátor vyžehlí.`) };
    return { level: 'info', text: t(`OUT swings ${lo.toFixed(2)}–${hi.toFixed(2)} V.`, `OUT kolísá v rozmezí ${lo.toFixed(2)}–${hi.toFixed(2)} V.`) };
  },
};

// ====================================================================== Side hex: LM317

const LM317_CARD: KnowledgeCard = {
  title: t('The adjustable LM317', 'Nastavitelný LM317'),
  wiki: 'Voltage_regulator',
  html: t('<p>The LM317 holds OUT exactly <b>1.25 V above its ADJ pin</b>. Put a divider from OUT to −, ADJ on its middle: R1 (OUT to ADJ) carries 1.25 V, and the same current flows on through R2.</p><p class="formula">V<sub>out</sub> = 1.25 V · (1 + R2 / R1)</p><p>Pins, printed face towards you: ADJ, OUT, IN.</p>', '<p>LM317 drží OUT přesně <b>1.25 V nad svým vývodem ADJ</b>. Dej z OUT na − dělič a ADJ na jeho střed: na R1 (z OUT na ADJ) je 1.25 V a stejný proud teče dál přes R2.</p><p class="formula">V<sub>out</sub> = 1.25 V · (1 + R2 / R1)</p><p>Vývody, potištěnou stranou k tobě: ADJ, OUT, IN.</p>'),
};

/** An LM317 with IN on +, ADJ on a strip of its own (the divider's tap). */
function adjWired(ctx: GoalCtx): ReturnType<typeof regAt> {
  const at = regAt(ctx, 'LM317');
  const nl = ctx.sim.netlist;
  if (!at || at.nets.input !== nl.plus) return null;
  const ref = at.nets.ref;
  return ref !== nl.plus && ref !== nl.minus && ref !== at.nets.output ? at : null;
}

function adjHint(ctx: GoalCtx, goal: number): Hint {
  const reg = regsOf(ctx.circuit, 'LM317')[0];
  if (!reg) return { level: 'info', text: t('Put the LM317 on the board. Left to right: ADJ, OUT, IN.', 'Dej LM317 na desku. Zleva doprava: ADJ, OUT, IN.') };
  const at = adjWired(ctx);
  if (!at) return { level: 'info', text: t(`${reg.label}: IN (right leg) to the + rail; OUT (middle) on its own strip with a resistor down to ADJ’s strip (left leg); from ADJ another resistor to −.`, `${reg.label}: IN (pravou nožičku) na lištu +; OUT (prostřední) na vlastní pruh s rezistorem dolů na pruh ADJ (levá nožička); z ADJ další rezistor na −.`) };
  const v = netV(ctx, at.nets.output);
  const m = readingOn(ctx, [at.nets.output]);
  if (m === null) return { level: 'info', text: t(`OUT is at ${v.toFixed(2)} V. ${probeAdvice(ctx, 'OUT')}`, `OUT je na ${v.toFixed(2)} V. ${probeAdvice(ctx, 'OUT')}`) };
  if (Math.abs(m - goal) <= 0.1) return { level: 'good', text: `${m.toFixed(2)} V.` };
  return { level: 'info', text: t(`${m.toFixed(2)} V; ${goal} V wanted. `, `${m.toFixed(2)} V; chceš ${goal} V. `) + (m < goal ? t('More R2 (ADJ to −) or less R1 (OUT to ADJ).', 'Větší R2 (z ADJ na −) nebo menší R1 (z OUT na ADJ).') : t('Less R2 or more R1.', 'Menší R2 nebo větší R1.')) + ' 1.25 V · (1 + R2 / R1).' };
}

export const ADJ_SET: ChallengeDef = {
  id: 'adj-set',
  title: t('Two resistors set it', 'Nastaví ho dva rezistory'),
  brief: t('Make 3.3 V (3.15–3.45 V) from 12 V with the LM317: R1 from OUT to ADJ, R2 from ADJ to −. Pick the pair, then measure OUT.', 'Udělej z 12 V pomocí LM317 napětí 3.3 V (3.15–3.45 V): R1 z OUT na ADJ, R2 z ADJ na −. Vyber dvojici a pak změř OUT.'),
  intro: {
    kicker: t('Side hex', 'Vedlejší hex'),
    headline: 'LM317',
    body: t('The LM7805 gives 5 V and nothing else. Its adjustable cousin, the LM317, gives whatever two resistors tell it: 1.25 V up to almost the input. The same divider formula, turned around.', 'LM7805 dává 5 V a nic jiného. Jeho nastavitelný bratranec LM317 dává cokoli, co mu řeknou dva rezistory: od 1.25 V skoro až po vstupní napětí. Stejný vzorec jako u děliče, jen obrácený.'),
    tools: ['LM317 (ADJ, OUT, IN)', t('Resistors, a 10 kΩ pot', 'Rezistory, potenciometr 10 kΩ'), t('12 V battery', 'Baterie 12 V')], // i18n-ignore: part and pin names
    knowledge: [t('1.25 V above ADJ', '1.25 V nad ADJ')],
  },
  success: t('330 Ω and 560 Ω: 1.25 V · (1 + 560 / 330) = 3.37 V. The 3.3 V that most microcontrollers run on, from any battery.', '330 Ω a 560 Ω: 1.25 V · (1 + 560 / 330) = 3.37 V. Napětí 3.3 V, na kterém běží většina mikrokontrolérů, z jakékoli baterie.'),
  battery: BATTERY_12,
  meter: true,
  toolbox: [{ kind: 'reg', model: 'LM317' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 560 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'adj', label: t('LM317: IN on +, ADJ on the tap between R1 and R2', 'LM317: IN na +, ADJ na odbočce mezi R1 a R2'), met: (ctx) => Boolean(adjWired(ctx)) },
    { id: 'v33', label: t('OUT measured at 3.15–3.45 V', 'OUT naměřen na 3.15–3.45 V'), latch: true, met: (ctx) => { const at = adjWired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m != null && inside(m, 3.15, 3.45); } },
    noBurnt,
  ],
  knowledge: [LM317_CARD, REGULATOR_CARD, MULTIMETER_CARD],
  hint(ctx) {
    return regTrouble(ctx) ?? adjHint(ctx, 3.3);
  },
};

export const ADJ_KNOB: ChallengeDef = {
  id: 'adj-knob',
  title: t('Any voltage', 'Jakékoli napětí'),
  brief: t('A bench supply with a knob: 1 kΩ as R1, the 10 kΩ pot as R2 (wiper and one end). Turn it to 3.0 V and measure, then to 9.0 V and measure (±0.1 V each).', 'Laboratorní zdroj s knoflíkem: 1 kΩ jako R1, potenciometr 10 kΩ jako R2 (jezdec a jeden konec). Otoč ho na 3.0 V a změř, pak na 9.0 V a změř (pokaždé ±0.1 V).'),
  success: t('One knob, 1.25 V to 10 V. That is a lab power supply: an LM317, two resistors and a pot.', 'Jeden knoflík, 1.25 V až 10 V. Tohle je laboratorní zdroj: LM317, dva rezistory a potenciometr.'),
  battery: BATTERY_12,
  meter: true,
  toolbox: [{ kind: 'reg', model: 'LM317' }, { kind: 'resistor', ohms: 1000 }, { kind: 'pot', ohms: 10000 }],
  goals: [
    { id: 'low', label: t('OUT measured at 2.9–3.1 V', 'OUT naměřen na 2.9–3.1 V'), latch: true, met: (ctx) => { const at = adjWired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m != null && inside(m, 2.9, 3.1); } },
    { id: 'high', label: t('OUT measured at 8.9–9.1 V', 'OUT naměřen na 8.9–9.1 V'), latch: true, met: (ctx) => { const at = adjWired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m != null && inside(m, 8.9, 9.1); } },
    noBurnt,
  ],
  knowledge: [LM317_CARD, POT_CARD, RHEOSTAT_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    return regTrouble(ctx) ?? adjHint(ctx, done.has('low') ? 9 : 3);
  },
};

// ====================================================================== Side hex: Heat

const REG_HEAT_CARD: KnowledgeCard = {
  title: t('Where the volts go', 'Kam se ztratí volty'),
  wiki: 'Linear_regulator#Efficiency_and_heat_dissipation',
  html: t('<p>A linear regulator gets rid of the extra voltage by burning it: <b>P = (V<sub>in</sub> − V<sub>out</sub>) × I</b>. 12 V to 5 V at 200 mA is 1.4 W, the heat of a small torch bulb, in a chip the size of a fingernail.</p><p>A bare TO-220 sheds about 1.5 W; then the LM7805 protects itself and <b>shuts down</b>.</p>', '<p>Lineární stabilizátor se přebytečného napětí zbavuje tak, že ho spálí: <b>P = (V<sub>in</sub> − V<sub>out</sub>) × I</b>. Z 12 V na 5 V při 200 mA je to 1.4 W, teplo malé žárovičky z baterky, v čipu velikosti nehtu.</p><p>Holé pouzdro TO-220 odvede asi 1.5 W; pak se LM7805 ochrání a <b>vypne se</b>.</p>'),
};
const HEATSINK_CARD: KnowledgeCard = {
  title: t('Heatsinks', 'Chladiče'),
  wiki: 'Heat_sink',
  html: t('<p>The metal tab is there to be screwed to something: an aluminium heatsink with fins spreads the heat into the air, here five times as much. Select the regulator and press <b>Heatsink on</b>.</p>', '<p>Kovová ploška pouzdra je tam od toho, aby se k něčemu přišroubovala: hliníkový chladič s žebry rozvádí teplo do vzduchu, tady pětkrát víc. Vyber stabilizátor a stiskni <b>Nasadit chladič</b>.</p>'),
};
const EFFICIENCY_CARD: KnowledgeCard = {
  title: t('Efficiency', 'Účinnost'),
  wiki: 'Electrical_efficiency',
  html: t('<p>The current into IN is the current out of OUT (plus a few mA the chip uses itself): a linear regulator is a valve, not a transformer. So power out / power in = V<sub>out</sub> / V<sub>in</sub>: 5 V from 12 V is only 42 % efficient.</p><p><b>Switching regulators</b> chop the input instead and reach 90 %: that is in every phone charger.</p>', '<p>Proud do IN je stejný jako proud z OUT (plus pár mA, které čip spotřebuje sám): lineární stabilizátor je ventil, ne transformátor. Proto výkon na výstupu / výkon na vstupu = V<sub>out</sub> / V<sub>in</sub>: 5 V z 12 V má účinnost jen 42 %.</p><p><b>Spínané stabilizátory</b> místo toho vstup rozsekají a dosáhnou 90 %: takový je v každé nabíječce telefonu.</p>'),
};

/** Lamps from a regulator's OUT to −, and how many of them glow. */
function lampsOn(ctx: GoalCtx, out: string): { n: number; lit: number } {
  const nl = ctx.sim.netlist;
  const on = ctx.circuit.parts.filter((p) => p.kind === 'lamp' && !p.burnt && ((nl.netOfHole(p.legs[0]) === out && nl.netOfHole(p.legs[1]) === nl.minus) || (nl.netOfHole(p.legs[1]) === out && nl.netOfHole(p.legs[0]) === nl.minus)));
  return { n: on.length, lit: on.filter((p) => (ctx.sim.lamps.get(p.id)?.power ?? 0) >= LAMP.glowW).length };
}

export const HEAT_SINK: ChallengeDef = {
  id: 'heat-sink',
  title: t('Too hot to touch', 'Nesahat, pálí!'),
  brief: t('From 12 V, light lamps on the LM7805’s 5 V, each lamp from OUT to the − rail. Add them one by one until the chip gives up and shuts down. Then screw on a heatsink and get five lamps glowing.', 'Z 12 V rozsviť žárovky na 5 V z LM7805, každou z OUT na lištu −. Přidávej je jednu po druhé, dokud to čip nevzdá a nevypne se. Pak přišroubuj chladič a rozsviť pět žárovek.'),
  success: t('Five lamps take 240 mA. 7 V × 240 mA = 1.7 W: too much for a bare TO-220, which shut itself down. With the heatsink the same heat goes into the fins and the air.', 'Pět žárovek bere 240 mA. 7 V × 240 mA = 1.7 W: na holé pouzdro TO-220 příliš, a tak se vypnulo. S chladičem jde stejné teplo do žeber a do vzduchu.'),
  battery: BATTERY_12,
  meter: false,
  heatsink: true,
  toolbox: [{ kind: 'reg', model: 'LM7805' }, { kind: 'lamp' }],
  goals: [
    { id: 'shut', label: t('Lamps on OUT until the bare chip shuts down', 'Žárovky na OUT, dokud se holý čip nevypne'), latch: true, met: (ctx) => regsOf(ctx.circuit, 'LM7805').some((p) => !p.heatsink && ctx.sim.regs.get(p.id)?.mode === 'shutdown') },
    { id: 'lit', label: t('Five lamps glowing on OUT', 'Pět žárovek svítí na OUT'), met: (ctx) => { const at = reg5Wired(ctx); return Boolean(at && lampsOn(ctx, at.nets.output).lit >= 5); } },
    noBurnt,
  ],
  knowledge: [REG_HEAT_CARD, HEATSINK_CARD, LAMP_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const reg = regsOf(ctx.circuit, 'LM7805')[0];
    if (!reg) return { level: 'info', text: t('Put the LM7805 on the board: IN to +, GND to −, OUT on its own strip.', 'Dej LM7805 na desku: IN na +, GND na −, OUT na vlastní pruh.') };
    const at = reg5Wired(ctx);
    if (!at) return { level: 'info', text: t(`Wire ${reg.label}: IN (left) to the + rail, GND (middle) to the − rail.`, `Zapoj ${reg.label}: IN (levou) na lištu +, GND (prostřední) na lištu −.`) };
    const st = ctx.sim.regs.get(at.reg.id);
    const { n, lit } = lampsOn(ctx, at.nets.output);
    if (st?.mode === 'shutdown') return { level: 'warn', text: t(`${n} lamps would need ${formatWatts(7 * (n * 0.047 + 0.005))} of heat in ${reg.label}: it shut down. `, `Pro ${n} ${csPlural(n, 'žárovku', 'žárovky', 'žárovek')} by ${reg.label} musel vyzářit ${formatWatts(7 * (n * 0.047 + 0.005))} tepla: vypnul se. `) + (at.reg.heatsink ? t('Even the heatsink cannot take that.', 'Tolik nezvládne ani s chladičem.') : t('Select it and press Heatsink on.', 'Vyber ho a stiskni Nasadit chladič.')) };
    if (done.has('shut') && lit >= 5) return { level: 'good', text: t(`${lit} lamps, ${formatWatts(st?.power ?? 0)} into the heatsink.`, `${lit} ${csPlural(lit, 'žárovka', 'žárovky', 'žárovek')}, ${formatWatts(st?.power ?? 0)} do chladiče.`) };
    return { level: 'info', text: t(`${lit} lamp${lit === 1 ? '' : 's'} glowing, ${formatWatts(st?.power ?? 0)} of heat in ${reg.label}${st?.hot ? ': hot' : ''}. `, `Svítí ${lit} ${csPlural(lit, 'žárovka', 'žárovky', 'žárovek')}, v ${reg.label} se mění v teplo ${formatWatts(st?.power ?? 0)}${st?.hot ? ': je horký' : ''}. `) + (done.has('shut') ? t('Five lamps, with the heatsink on.', 'Pět žárovek, s nasazeným chladičem.') : t('Add more lamps from OUT to the − rail.', 'Přidej další žárovky z OUT na lištu −.')) };
  },
};

/** The meter on mA with a probe on this net: the reading (null otherwise). */
function ampsOn(ctx: GoalCtx, net: string): number | null {
  const r = ctx.reading;
  if (!r || r.mode !== 'mA' || r.status !== 'ok' || (r.redNet !== net && r.blackNet !== net)) return null;
  return Math.abs(r.value ?? 0);
}

export const HEAT_WATTS: ChallengeDef = {
  id: 'heat-watts',
  title: t('Where the watts go', 'Kam se ztratí watty'),
  brief: t('Two gaps to bridge: from the + rail to IN (column 10), and from OUT (column 12) to the lamps (column 14). Measure the current through each gap with the meter on mA, a wire in the other.', 'Dvě mezery k přemostění: z lišty + na IN (sloupec 10) a z OUT (sloupec 12) k žárovkám (sloupec 14). Změř proud každou mezerou multimetrem na rozsahu mA, v té druhé bude drát.'),
  success: t('About 99 mA in and 94 mA out: the same current, less the 5 mA the chip runs on. 12 V × 99 mA = 1.2 W goes in, 5 V × 94 mA = 0.47 W comes out: 40 %. The rest warms the chip.', 'Asi 99 mA dovnitř a 94 mA ven: stejný proud, jen bez těch 5 mA, na kterých čip běží. 12 V × 99 mA = 1.2 W jde dovnitř, 5 V × 94 mA = 0.47 W vychází ven: 40 %. Zbytek ohřívá čip.'),
  battery: BATTERY_12,
  meter: true,
  initial: [
    { id: 'u1', kind: 'reg', label: 'U1', legs: ['g10', 'g12'], model: 'LM7805' },
    { id: 'w1', kind: 'wire', label: 'W1', legs: ['j11', 'bn11'], color: '#1F1F1F' },
    { id: 'la1', kind: 'lamp', label: 'LA1', legs: ['h14', 'h16'] },
    { id: 'la2', kind: 'lamp', label: 'LA2', legs: ['g14', 'g16'] },
    { id: 'w2', kind: 'wire', label: 'W2', legs: ['j16', 'bn16'], color: '#1F1F1F' },
  ],
  toolbox: [],
  goals: [
    { id: 'in', label: t('Current into IN measured (90–110 mA)', 'Změřen proud do IN (90–110 mA)'), latch: true, met: (ctx) => { const at = regAt(ctx); const a = at && ampsOn(ctx, at.nets.input); return a != null && inside(a, 0.09, 0.11); } },
    { id: 'out', label: t('Current out of OUT measured (85–105 mA)', 'Změřen proud z OUT (85–105 mA)'), latch: true, met: (ctx) => { const at = regAt(ctx); const a = at && ampsOn(ctx, at.nets.output); return a != null && inside(a, 0.085, 0.105); } },
  ],
  knowledge: [EFFICIENCY_CARD, REG_HEAT_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trb = regTrouble(ctx);
    if (trb) return trb;
    const at = regAt(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (!at) return { level: 'info', text: t('U1 must stay where it is: IN column 10, GND 11, OUT 12.', 'U1 musí zůstat, kde je: IN sloupec 10, GND 11, OUT 12.') };
    if (ctx.meter?.mode !== 'mA') return { level: 'info', text: t('Turn the dial to mA: the meter goes into a gap, in series, so the current flows through it.', 'Otoč přepínač na mA: měřák se zapojí do mezery, do série, aby přes něj tekl proud.') };
    if (done.has('in') && done.has('out')) return { level: 'good', text: t('Both measured: the same current in and out.', 'Obojí změřeno: dovnitř i ven teče stejný proud.') };
    const i = regOut(ctx, at.reg);
    if (i < 0.01) return { level: 'info', text: done.has('in') ? t('Nothing flows yet. Bridge the + rail to column 10 with a wire, and put the probes across the OUT gap (columns 12 and 14).', 'Zatím nic neteče. Propoj drátem lištu + se sloupcem 10 a hroty dej přes mezeru u OUT (sloupce 12 a 14).') : t('Nothing flows yet. Bridge the OUT gap (column 12 to 14) with a wire, and put the probes from the + rail to column 10.', 'Zatím nic neteče. Propoj drátem mezeru u OUT (sloupec 12 až 14) a hroty dej z lišty + na sloupec 10.') };
    return { level: 'info', text: done.has('in') ? t('Now swap: a wire from + to column 10, the meter between columns 12 and 14.', 'Teď prohoď: drát z + na sloupec 10, měřák mezi sloupce 12 a 14.') : t('Probes from the + rail to column 10: the current into IN.', 'Hroty z lišty + na sloupec 10: proud do IN.') };
  },
};

// ====================================================================== Filters

/** The function generator: a 5 V peak sine; the player sets its frequency. */
const GEN_5V: Battery = { ...BATTERY, volts: 5, ac: { hz: 100, tunable: true } };
const isRes = (p: Part): boolean => p.kind === 'resistor';
const isInd = (p: Part): boolean => p.kind === 'inductor';
const film = (uf: number): ToolItem => ({ kind: 'capacitor', uf, film: true });

interface Stage {
  /** From the generator's live side to the output. */
  series: Part;
  /** From the output to −. */
  shunt: Part;
  out: string;
}
/** A two-part filter: `series` from the generator's + terminal to an output, `shunt` from there to −. */
function filterStage(ctx: GoalCtx, series: (p: Part) => boolean, shunt: (p: Part) => boolean): Stage | null {
  const nl = ctx.sim.netlist;
  const nets = (p: Part): [string, string] => [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])];
  for (const a of ctx.circuit.parts.filter((p) => !p.burnt && series(p))) {
    const [x, y] = nets(a);
    const out = x === nl.plus ? y : y === nl.plus ? x : null;
    if (!out || out === nl.minus || out === nl.plus) continue;
    for (const b of ctx.circuit.parts.filter((p) => p !== a && !p.burnt && shunt(p))) {
      const [u, v] = nets(b);
      if ((u === out && v === nl.minus) || (v === out && u === nl.minus)) return { series: a, shunt: b, out };
    }
  }
  return null;
}
/** The stage, with the probes across its output (the shunt part). */
function measuredStage(ctx: GoalCtx, series: (p: Part) => boolean, shunt: (p: Part) => boolean): Stage | null {
  const st = filterStage(ctx, series, shunt);
  return st && probesAcross(ctx, st.shunt) && ctx.sim.scope && ctx.sim.scope.length > 1 ? st : null;
}
/** How much of the generator's sine reaches the probes now: 0–1. */
const gainNow = (ctx: GoalCtx): number => bodeGain(ctx.circuit, ctx.sim) ?? 0;
const pct = (g: number): string => `${Math.round(g * 100)} %`;
/** "At 1.6 kHz, 3.5 V of the 5 V peak gets through: 71 %." */
const passText = (ctx: GoalCtx): string => {
  const g = gainNow(ctx);
  const v = ctx.circuit.battery.volts;
  return t(`At ${hzText(sourceHz(ctx))}, ${(g * v).toFixed(2)} V of the ${v} V peak gets through: ${pct(g)}.`, `Při ${hzText(sourceHz(ctx))} projde ${(g * v).toFixed(2)} V z vrcholu ${v} V: ${pct(g)}.`);
};
/** The −3 dB point: 67–75 % gets through. */
const atCorner = (g: number): boolean => g >= 0.67 && g <= 0.75;
const rcCorner = (r: number, uf: number): number => 1 / (2 * Math.PI * r * uf * 1e-6);

/** Shared filter feedback: smoke, the stage not built yet, the probes elsewhere. */
function filterHint(ctx: GoalCtx, st: Stage | null, build: string, outName: string): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  if (!st) return { level: 'info', text: build };
  if (!probesAcross(ctx, st.shunt)) return { level: 'info', text: t(`Built. Now watch the output: probes across ${st.shunt.label} (${outName}), red on the output, black on −.`, `Postaveno. Teď sleduj výstup: sondy na ${st.shunt.label} (${outName}), červenou na výstup, černou na −.`) };
  return null;
}
const turnHint = (to: 'up' | 'down'): string =>
  to === 'up'
    ? t('Turn the generator up: › one step, » ten times higher.', 'Zvyš kmitočet generátoru: › o krok, » desetkrát výš.')
    : t('Turn the generator down: ‹ one step, « ten times lower.', 'Sniž kmitočet generátoru: ‹ o krok, « desetkrát níž.');

const GENERATOR_CARD: KnowledgeCard = {
  title: t('The function generator', 'Funkční generátor'),
  wiki: 'Function_generator',
  html: t('<p>A source of a clean sine whose <b>frequency you choose</b>: here 10 Hz to 10 kHz, always 5 V peak.</p><p><b>‹ ›</b> step through the usual values (10, 11, 12, 13, 15, 16, 18…); <b>« »</b> jump ten times lower or higher.</p>', '<p>Zdroj čistého sinu, jehož <b>kmitočet si zvolíš</b>: tady 10 Hz až 10 kHz, vždy s vrcholem 5 V.</p><p><b>‹ ›</b> krokují běžnými hodnotami (10, 11, 12, 13, 15, 16, 18…); <b>« »</b> skočí desetkrát níž nebo výš.</p>'),
};
const REACTANCE_CARD: KnowledgeCard = {
  title: t('Reactance', 'Reaktance'),
  wiki: 'Electrical_reactance',
  html: t('<p>On AC a capacitor does not block: it charges and discharges every half period. The faster the sine, the easier that goes, so it resists less:</p><p class="formula">X<sub>C</sub> = 1 / (2π f C)</p><p>100 nF: 16 kΩ at 100 Hz, 1.6 kΩ at 1 kHz, 160 Ω at 10 kHz. A coil is the other way round, X<sub>L</sub> = 2π f L: it resists more the faster the current tries to change.</p>', '<p>Na střídavém kondenzátor neblokuje: každou půlperiodu se nabije a vybije. Čím rychlejší sinus, tím snáz to jde, takže klade menší odpor:</p><p class="formula">X<sub>C</sub> = 1 / (2π f C)</p><p>100 nF: 16 kΩ při 100 Hz, 1.6 kΩ při 1 kHz, 160 Ω při 10 kHz. Cívka je to obráceně, X<sub>L</sub> = 2π f L: brání se tím víc, čím rychleji se proud snaží měnit.</p>'),
};
const LOWPASS_CARD: KnowledgeCard = {
  title: t('The RC low-pass', 'Dolní propust RC'),
  wiki: 'Low-pass_filter',
  html: t('<p>A resistor in series, then a capacitor down to −: a voltage divider whose lower leg is the capacitor.</p><p>Slow sines: the capacitor resists a lot, almost everything stays across it, the output follows the input. Fast sines: its reactance falls, it shorts the output, little is left. Low notes pass, high ones do not: a <b>low-pass</b>.</p>', '<p>Rezistor do série, pak kondenzátor dolů na −: dělič napětí, jehož spodní větví je kondenzátor.</p><p>Pomalé sinusy: kondenzátor klade velký odpor, skoro všechno zůstane na něm, výstup sleduje vstup. Rychlé sinusy: jeho reaktance klesne, výstup zkratuje, zbude málo. Hluboké tóny projdou, vysoké ne: <b>dolní propust</b>.</p>'),
};
const CUTOFF_CARD: KnowledgeCard = {
  title: t('The cut-off frequency', 'Mezní kmitočet'),
  wiki: 'Cutoff_frequency',
  html: t('<p>The frequency where the capacitor’s reactance equals the resistor:</p><p class="formula">f<sub>c</sub> = 1 / (2π R C)</p><p>There <b>71 %</b> of the input gets through (1/√2, also called <b>−3 dB</b>), and half the power. Below it the filter passes, above it the output keeps falling: ten times the frequency, a tenth of the voltage.</p>', '<p>Kmitočet, na kterém se reaktance kondenzátoru rovná rezistoru:</p><p class="formula">f<sub>c</sub> = 1 / (2π R C)</p><p>Tam projde <b>71 %</b> vstupu (1/√2, říká se tomu taky <b>−3 dB</b>) a polovina výkonu. Pod ním filtr propouští, nad ním výstup dál klesá: desetkrát vyšší kmitočet, desetina napětí.</p>'),
};
const HIGHPASS_CARD: KnowledgeCard = {
  title: t('The RC high-pass', 'Horní propust RC'),
  wiki: 'High-pass_filter',
  html: t('<p>Swap the two parts: capacitor in series, resistor down to −. Now slow sines meet the capacitor’s big reactance and stay on it; fast ones pass through it to the resistor. A <b>high-pass</b>, with the same f<sub>c</sub> = 1 / (2π R C).</p><p>It also blocks DC completely, which is why amplifier stages are joined by a capacitor.</p>', '<p>Prohoď obě součástky: kondenzátor do série, rezistor dolů na −. Teď pomalé sinusy narazí na velkou reaktanci kondenzátoru a zůstanou na něm; rychlé jím projdou k rezistoru. <b>Horní propust</b>, se stejným f<sub>c</sub> = 1 / (2π R C).</p><p>Stejnosměrné napětí navíc nepropustí vůbec, proto se stupně zesilovače spojují přes kondenzátor.</p>'),
};
const RL_CARD: KnowledgeCard = {
  title: t('The RL low-pass', 'Dolní propust RL'),
  wiki: 'RL_circuit',
  html: t('<p>A coil in series, a resistor down to −. Slow sines pass the coil easily; fast ones meet its growing reactance X<sub>L</sub> = 2π f L and stay on it. Another low-pass:</p><p class="formula">f<sub>c</sub> = R / (2π L)</p><p>Count the coil’s own copper into R: 1 kΩ + 25 Ω with 100 mH gives about 1.6 kHz. Coils are big and heavy, so small filters use capacitors; power circuits, where a resistor would waste energy, use coils.</p>', '<p>Cívka do série, rezistor dolů na −. Pomalé sinusy cívkou projdou snadno; rychlé narazí na její rostoucí reaktanci X<sub>L</sub> = 2π f L a zůstanou na ní. Další dolní propust:</p><p class="formula">f<sub>c</sub> = R / (2π L)</p><p>Do R započítej i měď cívky: 1 kΩ + 25 Ω se 100 mH dá asi 1.6 kHz. Cívky jsou velké a těžké, proto malé filtry používají kondenzátory; výkonové obvody, kde by rezistor plýtval energií, cívky.</p>'),
};
const FILM_CARD: KnowledgeCard = {
  title: t('Film capacitors', 'Fóliové kondenzátory'),
  wiki: 'Film_capacitor',
  html: t('<p>The yellow block is a <b>film capacitor</b>: metal film and plastic foil rolled up. No polarity, so it does not mind AC, and it stays accurate. Values are small, nanofarads: 100 nF = 0.1 µF.</p><p>An electrolytic would pop on the first backwards half-wave.</p>', '<p>Žlutý kvádr je <b>fóliový kondenzátor</b>: navinutá kovová vrstva a plastová fólie. Nemá polaritu, takže mu střídavé napětí nevadí, a drží přesnou hodnotu. Hodnoty jsou malé, nanofarady: 100 nF = 0.1 µF.</p><p>Elektrolytický by bouchl při první obrácené půlvlně.</p>'),
};
const DB_CARD: KnowledgeCard = {
  title: t('Decibels', 'Decibely'),
  wiki: 'Decibel', // i18n-ignore
  html: t('<p>Gain on a log scale, so tiny and huge ratios fit one axis:</p><p class="formula">dB = 20 · log<sub>10</sub>(V<sub>out</sub> / V<sub>in</sub>)</p><p>0 dB: all of it. −3 dB: 71 %. −20 dB: a tenth. −40 dB: a hundredth.</p>', '<p>Zesílení v logaritmickém měřítku, aby se malé i obrovské poměry vešly na jednu osu:</p><p class="formula">dB = 20 · log<sub>10</sub>(U<sub>výst</sub> / U<sub>vst</sub>)</p><p>0 dB: všechno. −3 dB: 71 %. −20 dB: desetina. −40 dB: setina.</p>'),
};
const BODE_CARD: KnowledgeCard = {
  title: t('The Bode plot', 'Bodeho diagram'),
  wiki: 'Bode_plot',
  html: t('<p>Gain in dB against frequency on a log axis: a filter’s whole character in one picture. An RC low-pass is two straight lines: flat at 0 dB up to f<sub>c</sub>, then falling <b>20 dB per decade</b> (a tenth of the voltage for every ten times the frequency). At the bend itself it is 3 dB down.</p>', '<p>Zesílení v dB proti kmitočtu na logaritmické ose: celá povaha filtru v jednom obrázku. Dolní propust RC jsou dvě přímky: rovně na 0 dB až do f<sub>c</sub>, pak pokles <b>20 dB na dekádu</b> (desetina napětí na každý desetkrát vyšší kmitočet). V samotném zlomu je o 3 dB níž.</p>'),
};
const RESONANCE_CARD: KnowledgeCard = {
  title: t('Resonance', 'Rezonance'),
  wiki: 'RLC_circuit',
  html: t('<p>A coil and a capacitor in series: the coil resists more as the frequency rises, the capacitor less, and their reactances push in opposite directions. At one frequency they are equal and <b>cancel</b>:</p><p class="formula">f<sub>0</sub> = 1 / (2π √(L C))</p><p>There only the resistance is left and the current peaks; on either side it falls fast. Radios pick one station out of all of them this way.</p>', '<p>Cívka a kondenzátor v sérii: cívka se s rostoucím kmitočtem brání víc, kondenzátor méně, a jejich reaktance působí proti sobě. Na jednom kmitočtu se vyrovnají a <b>vyruší</b>:</p><p class="formula">f<sub>0</sub> = 1 / (2π √(L C))</p><p>Tam zbude jen odpor a proud vyletí na maximum; na obě strany rychle klesá. Takhle si rádio vybere jednu stanici ze všech.</p>'),
};

const RC_BUILD = t('Build it: + rail → R1 (1 kΩ) → an empty column, the output; from the output the 100 nF film capacitor to the − rail.', 'Postav ho: lišta + → R1 (1 kΩ) → prázdný sloupec, výstup; z výstupu fóliový kondenzátor 100 nF na lištu −.');

export const FI_LOWPASS: ChallengeDef = {
  id: 'fi-lowpass',
  title: t('Low notes only', 'Jen hluboké tóny'),
  brief: t('A function generator instead of the battery: a 5 V sine of any frequency you like. Build a low-pass: + rail → 1 kΩ → output, output → 100 nF → − rail. Watch the output across the capacitor while you turn the frequency up.', 'Místo baterie funkční generátor: sinus 5 V s jakýmkoli kmitočtem. Postav dolní propust: lišta + → 1 kΩ → výstup, výstup → 100 nF → lišta −. Sleduj výstup na kondenzátoru, zatímco zvyšuješ kmitočet.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Filters', 'Filtry'),
    body: t('A capacitor’s resistance to AC depends on the frequency. Put one in a voltage divider and the divider sorts sines by frequency: low ones pass, high ones are cut, or the other way round. That is a filter, in every amplifier, radio and power supply.', 'Odpor kondenzátoru vůči střídavému proudu závisí na kmitočtu. Dej ho do děliče napětí a dělič začne třídit sinusy podle kmitočtu: nízké projdou, vysoké se oříznou, nebo naopak. To je filtr, v každém zesilovači, rádiu a zdroji.'),
    tools: [t('Function generator, 5 V peak, 10 Hz – 10 kHz', 'Funkční generátor, vrchol 5 V, 10 Hz – 10 kHz'), t('Film capacitor 100 nF', 'Fóliový kondenzátor 100 nF'), t('Oscilloscope', 'Osciloskop')],
    knowledge: [t('The function generator', 'Funkční generátor'), t('Reactance', 'Reaktance'), t('The RC low-pass', 'Dolní propust RC'), t('Film capacitors', 'Fóliové kondenzátory')],
  },
  success: t('At 100 Hz the capacitor resists with 16 kΩ against the resistor’s 1 kΩ, so nearly all of the sine stays on it. At 5 kHz it is down to 320 Ω and shorts most of the sine away. The same two parts, sorting sines by frequency.', 'Při 100 Hz klade kondenzátor odpor 16 kΩ proti 1 kΩ rezistoru, takže skoro celý sinus zůstane na něm. Při 5 kHz už má jen 320 Ω a většinu sinusu svede pryč. Tytéž dvě součástky třídí sinusy podle kmitočtu.'),
  battery: GEN_5V,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'resistor', ohms: 1000 }, film(0.1)],
  goals: [
    { id: 'built', label: t('R from the generator to the output, C from the output to −, probes across C', 'R od generátoru k výstupu, C z výstupu na −, sondy na C'), met: (ctx) => Boolean(measuredStage(ctx, isRes, isCap)) },
    { id: 'pass', label: t('At 200 Hz or lower, at least 90 % gets through', 'Při 200 Hz nebo níž projde aspoň 90 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isRes, isCap)) && sourceHz(ctx) <= 200 && gainNow(ctx) >= 0.9 },
    { id: 'cut', label: t('At 5 kHz or higher, under 35 % gets through', 'Při 5 kHz nebo výš projde pod 35 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isRes, isCap)) && sourceHz(ctx) >= 5000 && gainNow(ctx) <= 0.35 },
  ],
  knowledge: [GENERATOR_CARD, REACTANCE_CARD, LOWPASS_CARD, FILM_CARD],
  hint(ctx) {
    const st = filterStage(ctx, isRes, isCap);
    const h = filterHint(ctx, st, filterStage(ctx, isCap, isRes) ? t('That is the other way round: the capacitor is in series. For a low-pass the resistor goes in series, the capacitor from the output down to −.', 'To je obráceně: kondenzátor je v sérii. U dolní propusti jde do série rezistor a kondenzátor z výstupu dolů na −.') : RC_BUILD, t('the capacitor', 'kondenzátor'));
    if (h) return h;
    const l = ctx.latched ?? new Set<string>();
    const hz = sourceHz(ctx);
    if (!l.has('pass')) return { level: 'info', text: `${passText(ctx)} ${hz > 200 ? turnHint('down') + t(' Low frequencies first.', ' Nejdřív nízké kmitočty.') : ''}` };
    if (!l.has('cut')) return { level: 'info', text: `${passText(ctx)} ${hz < 5000 ? turnHint('up') : ''}` };
    return { level: 'good', text: passText(ctx) };
  },
};

/** A built RC low-pass: + rail → R1 1 kΩ (cols 5–10) → C1 100 nF (10–13) → − rail. */
const RC_LOW_PARTS = (uf: number): Part[] => [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h10'], ohms: 1000 },
  { id: 'c1', kind: 'capacitor', label: 'C1', legs: ['g10', 'g13'], uf, film: true },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j13', 'bn13'], color: '#1F1F1F' },
];
const lowStage = (ctx: GoalCtx): Stage | null => measuredStage(ctx, isRes, isCap);

export const FI_CUTOFF: ChallengeDef = {
  id: 'fi-cutoff',
  title: t('Find the corner', 'Najdi zlom'),
  brief: t('Every low-pass has one frequency where it stops passing and starts cutting: where 71 % of the input gets through. Find it for this 1 kΩ and 100 nF. Then swap R1 for 2.2 kΩ and find it again.', 'Každá dolní propust má jeden kmitočet, kde přestává propouštět a začíná ořezávat: kde projde 71 % vstupu. Najdi ho pro tenhle 1 kΩ a 100 nF. Pak vyměň R1 za 2.2 kΩ a najdi ho znovu.'),
  success: t('fc = 1 / (2π R C): 1 kΩ and 100 nF give 1.59 kHz, 2.2 kΩ gives 723 Hz. More resistance or more capacitance, a lower corner: you can put the corner wherever you need it.', 'fc = 1 / (2π R C): 1 kΩ a 100 nF dají 1.59 kHz, 2.2 kΩ dá 723 Hz. Větší odpor nebo větší kapacita, nižší zlom: zlom můžeš dát, kam potřebuješ.'),
  battery: { ...GEN_5V, ac: { hz: 100, tunable: true } },
  initial: RC_LOW_PARTS(0.1),
  meter: true,
  meterStart: { red: { hole: 'i10' }, black: { hole: 'i13' } },
  instrument: 'scope',
  toolbox: [{ kind: 'resistor', ohms: 2200 }],
  goals: [
    { id: 'corner1', label: t('With 1 kΩ: the frequency where 67–75 % gets through', 'S 1 kΩ: kmitočet, kde projde 67–75 %'), latch: true, met: (ctx) => lowStage(ctx)?.series.ohms === 1000 && atCorner(gainNow(ctx)) },
    { id: 'corner2', label: t('With 2.2 kΩ: the new corner', 'S 2.2 kΩ: nový zlom'), latch: true, met: (ctx) => lowStage(ctx)?.series.ohms === 2200 && atCorner(gainNow(ctx)) },
    noBurnt,
  ],
  knowledge: [CUTOFF_CARD, LOWPASS_CARD, REACTANCE_CARD, GENERATOR_CARD],
  hint(ctx) {
    const st = filterStage(ctx, isRes, isCap);
    const h = filterHint(ctx, st, t('Put it back: + rail → a resistor → output, output → C1 → − rail.', 'Vrať ho: lišta + → rezistor → výstup, výstup → C1 → lišta −.'), t('the capacitor', 'kondenzátor'));
    if (h) return h;
    const l = ctx.latched ?? new Set<string>();
    const g = gainNow(ctx);
    const r = st!.series.ohms ?? 0;
    const fc = rcCorner(r, st!.shunt.uf ?? 0);
    const want = r === 1000 ? !l.has('corner1') : r === 2200 ? !l.has('corner2') : false;
    if (!want) {
      if (!l.has('corner2')) return { level: 'info', text: t(`Corner found: ${hzText(fc)} with ${formatOhms(r)}. Now swap R1 for the 2.2 kΩ (delete R1, put the new one in the same holes) and find the new corner.`, `Zlom nalezen: ${hzText(fc)} s ${formatOhms(r)}. Teď vyměň R1 za 2.2 kΩ (R1 smaž, nový dej do stejných děr) a najdi nový zlom.`) };
      return { level: 'good', text: passText(ctx) };
    }
    if (atCorner(g)) return { level: 'good', text: passText(ctx) };
    return { level: 'info', text: `${passText(ctx)} ${g > 0.75 ? turnHint('up') : turnHint('down')}` };
  },
};

export const FI_HIGHPASS: ChallengeDef = {
  id: 'fi-highpass',
  title: t('Treble only', 'Jen výšky'),
  brief: t('Same two parts, swapped: + rail → 100 nF → output, output → 1 kΩ → − rail. Watch the output across the resistor. Which sines get through now?', 'Stejné dvě součástky, prohozené: lišta + → 100 nF → výstup, výstup → 1 kΩ → lišta −. Sleduj výstup na rezistoru. Které sinusy teď projdou?'),
  success: t('Low frequencies stay on the capacitor’s big reactance; high ones pass straight through it to the resistor. A high-pass, with the same corner, 1.59 kHz. A tweeter in a loudspeaker gets its signal through one.', 'Nízké kmitočty zůstanou na velké reaktanci kondenzátoru; vysoké jím projdou rovnou k rezistoru. Horní propust se stejným zlomem 1.59 kHz. Výškový reproduktor dostává signál přes takovou.'),
  battery: GEN_5V,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'resistor', ohms: 1000 }, film(0.1)],
  goals: [
    { id: 'built', label: t('C from the generator to the output, R from the output to −, probes across R', 'C od generátoru k výstupu, R z výstupu na −, sondy na R'), met: (ctx) => Boolean(measuredStage(ctx, isCap, isRes)) },
    { id: 'block', label: t('At 200 Hz or lower, under 15 % gets through', 'Při 200 Hz nebo níž projde pod 15 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isCap, isRes)) && sourceHz(ctx) <= 200 && gainNow(ctx) <= 0.15 },
    { id: 'pass', label: t('At 5 kHz or higher, over 90 % gets through', 'Při 5 kHz nebo výš projde přes 90 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isCap, isRes)) && sourceHz(ctx) >= 5000 && gainNow(ctx) >= 0.9 },
  ],
  knowledge: [HIGHPASS_CARD, REACTANCE_CARD, CUTOFF_CARD],
  hint(ctx) {
    const st = filterStage(ctx, isCap, isRes);
    const h = filterHint(ctx, st, filterStage(ctx, isRes, isCap) ? t('That is the low-pass again. Swap them: the capacitor in series from the + rail, the resistor from the output down to −.', 'To je zase dolní propust. Prohoď je: kondenzátor do série od lišty +, rezistor z výstupu dolů na −.') : t('Build it: + rail → the 100 nF film capacitor → an empty column, the output; from the output 1 kΩ to the − rail.', 'Postav ji: lišta + → fóliový kondenzátor 100 nF → prázdný sloupec, výstup; z výstupu 1 kΩ na lištu −.'), t('the resistor', 'rezistor'));
    if (h) return h;
    const l = ctx.latched ?? new Set<string>();
    const hz = sourceHz(ctx);
    if (!l.has('block')) return { level: 'info', text: `${passText(ctx)} ${hz > 200 ? turnHint('down') : ''}` };
    if (!l.has('pass')) return { level: 'info', text: `${passText(ctx)} ${hz < 5000 ? turnHint('up') : ''}` };
    return { level: 'good', text: passText(ctx) };
  },
};

export const FI_RL: ChallengeDef = {
  id: 'fi-rl',
  title: t('A coil instead', 'Místo kondenzátoru cívka'),
  brief: t('A low-pass needs no capacitor: + rail → the 100 mH coil → output, output → 1 kΩ → − rail, probes across the resistor. Show it passes the low notes, find its corner, and show it cuts the high ones.', 'Dolní propust se obejde bez kondenzátoru: lišta + → cívka 100 mH → výstup, výstup → 1 kΩ → lišta −, sondy na rezistor. Ukaž, že propouští hluboké tóny, najdi její zlom a ukaž, že vysoké ořízne.'),
  success: t('The coil’s reactance 2π f L grows with frequency, so it holds back the fast sines. fc = R / (2π L) = 1025 Ω / (2π × 0.1 H) ≈ 1.6 kHz, counting the coil’s own 25 Ω.', 'Reaktance cívky 2π f L roste s kmitočtem, takže rychlé sinusy zadrží. fc = R / (2π L) = 1025 Ω / (2π × 0.1 H) ≈ 1.6 kHz, i s vlastními 25 Ω cívky.'),
  battery: GEN_5V,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'inductor' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'pass', label: t('At 200 Hz or lower, over 90 % gets through', 'Při 200 Hz nebo níž projde přes 90 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isInd, isRes)) && sourceHz(ctx) <= 200 && gainNow(ctx) >= 0.9 },
    { id: 'corner', label: t('The corner: 67–75 % gets through', 'Zlom: projde 67–75 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isInd, isRes)) && atCorner(gainNow(ctx)) },
    { id: 'cut', label: t('At 5 kHz or higher, under 35 % gets through', 'Při 5 kHz nebo výš projde pod 35 %'), latch: true, met: (ctx) => Boolean(measuredStage(ctx, isInd, isRes)) && sourceHz(ctx) >= 5000 && gainNow(ctx) <= 0.35 },
  ],
  knowledge: [RL_CARD, REACTANCE_CARD, CUTOFF_CARD],
  hint(ctx) {
    const st = filterStage(ctx, isInd, isRes);
    const h = filterHint(ctx, st, filterStage(ctx, isRes, isInd) ? t('The coil is at the bottom: that makes a high-pass. Swap them: the coil in series from the + rail, the resistor from the output down to −.', 'Cívka je dole: to dělá horní propust. Prohoď je: cívka do série od lišty +, rezistor z výstupu dolů na −.') : t('Build it: + rail → the coil → an empty column, the output; from the output 1 kΩ to the − rail.', 'Postav ji: lišta + → cívka → prázdný sloupec, výstup; z výstupu 1 kΩ na lištu −.'), t('the resistor', 'rezistor'));
    if (h) return h;
    const l = ctx.latched ?? new Set<string>();
    const g = gainNow(ctx);
    const hz = sourceHz(ctx);
    if (!l.has('pass')) return { level: 'info', text: `${passText(ctx)} ${hz > 200 ? turnHint('down') : ''}` };
    if (!l.has('corner')) return { level: 'info', text: `${passText(ctx)} ${atCorner(g) ? '' : g > 0.75 ? turnHint('up') : turnHint('down')}` };
    if (!l.has('cut')) return { level: 'info', text: `${passText(ctx)} ${hz < 5000 ? turnHint('up') : ''}` };
    return { level: 'good', text: passText(ctx) };
  },
};

// ---------------------------------------------------------------------- FI-1 Bode Plot

const bodePoints = (ctx: GoalCtx): [number, number][] => (lowStage(ctx) && ctx.bode ? [...ctx.bode] : []);

export const BD_SWEEP: ChallengeDef = {
  id: 'bd-sweep',
  title: t('Draw the curve', 'Nakresli křivku'),
  brief: t('The scope on the desk is a Bode plotter: for every frequency you set, it marks how much of the sine reaches its probes, in decibels. Sweep this low-pass (1 kΩ, 1 µF) from 10 Hz to 10 kHz and draw its whole curve.', 'Osciloskop na stole je Bodeho plotr: pro každý kmitočet, který nastavíš, vyznačí v decibelech, kolik sinusu dorazí k sondám. Projeď tuhle dolní propust (1 kΩ, 1 µF) od 10 Hz do 10 kHz a nakresli celou její křivku.'),
  intro: {
    kicker: t('New tool', 'Nový nástroj'),
    headline: t('The Bode plotter', 'Bodeho plotr'),
    body: t('Testing a filter one frequency at a time works, but engineers want the whole picture at once: gain against frequency, both on log scales. That picture is a Bode plot, and every filter has its own shape.', 'Zkoušet filtr kmitočet po kmitočtu jde, ale inženýři chtějí celý obrázek naráz: zesílení proti kmitočtu, obojí v logaritmickém měřítku. Ten obrázek je Bodeho diagram a každý filtr má svůj tvar.'),
    tools: [t('Bode plotter', 'Bodeho plotr'), t('Function generator', 'Funkční generátor')],
    knowledge: [t('Decibels', 'Decibely'), t('The Bode plot', 'Bodeho diagram')],
  },
  success: t('Flat at 0 dB, 3 dB down at 160 Hz (1 / (2π × 1 kΩ × 1 µF)), then a straight line down: 1 kHz at −16 dB, 10 kHz at −36 dB, 20 dB for every decade. Two straight lines and a bend: the shape of every simple low-pass.', 'Rovně na 0 dB, o 3 dB níž při 160 Hz (1 / (2π × 1 kΩ × 1 µF)), pak přímka dolů: 1 kHz na −16 dB, 10 kHz na −36 dB, 20 dB na každou dekádu. Dvě přímky a zlom: tvar každé jednoduché dolní propusti.'),
  battery: { ...GEN_5V, ac: { hz: 10, tunable: true } },
  initial: RC_LOW_PARTS(1),
  meter: true,
  meterStart: { red: { hole: 'i10' }, black: { hole: 'i13' } },
  instrument: 'scope',
  bode: true,
  toolbox: [],
  goals: [
    { id: 'flat', label: t('A point at 30 Hz or lower, within 1 dB of 0', 'Bod při 30 Hz nebo níž, do 1 dB od nuly'), met: (ctx) => bodePoints(ctx).some(([f, g]) => f <= 30 && toDb(g) >= -1) },
    { id: 'corner', label: t('A point on the corner: −2 to −4 dB', 'Bod ve zlomu: −2 až −4 dB'), met: (ctx) => bodePoints(ctx).some(([, g]) => toDb(g) <= -2 && toDb(g) >= -4) },
    { id: 'slope', label: t('Two points a decade apart above 500 Hz: the slope', 'Dva body o dekádu od sebe nad 500 Hz: sklon'), met: (ctx) => { const pts = new Map(bodePoints(ctx)); return [...pts.keys()].some((f) => f >= 500 && pts.has(f * 10)); } },
  ],
  knowledge: [BODE_CARD, DB_CARD, CUTOFF_CARD, GENERATOR_CARD],
  hint(ctx) {
    const st = filterStage(ctx, isRes, isCap);
    const h = filterHint(ctx, st, t('Put it back: + rail → R1 → output, output → C1 → − rail.', 'Vrať ho: lišta + → R1 → výstup, výstup → C1 → lišta −.'), t('the capacitor', 'kondenzátor'));
    if (h) return h;
    const pts = new Map(bodePoints(ctx));
    const g = gainNow(ctx);
    const db = toDb(g) >= -0.05 ? '0.0' : `−${(-toDb(g)).toFixed(1)}`;
    const here = t(`${hzText(sourceHz(ctx))}: ${db} dB (${pct(g)}).`, `${hzText(sourceHz(ctx))}: ${db} dB (${pct(g)}).`);
    if (![...pts].some(([f, k]) => f <= 30 && toDb(k) >= -1)) return { level: 'info', text: `${here} ${t('Start low, at 30 Hz or under, where it passes everything.', 'Začni nízko, na 30 Hz nebo pod, kde projde všechno.')}` };
    if (![...pts.values()].some((k) => toDb(k) <= -2 && toDb(k) >= -4)) return { level: 'info', text: `${here} ${t('Step up with › and find the bend, where the dot drops to the dashed −3 dB line.', 'Krokuj nahoru tlačítkem › a najdi zlom, kde tečka klesne na čárkovanou čáru −3 dB.')}` };
    if (![...pts.keys()].some((f) => f >= 500 && pts.has(f * 10))) return { level: 'info', text: `${here} ${t('Now the slope: a point above 500 Hz, then » for ten times higher, and compare the two.', 'Teď sklon: bod nad 500 Hz, pak » na desetkrát vyšší, a porovnej je.')}` };
    return { level: 'good', text: here };
  },
};

// ---------------------------------------------------------------------- FI-2 Resonance

/** A series L-C chain from + to R, R down to −; the probes across R. */
function resonator(ctx: GoalCtx): { l: Part; c: Part; r: Part } | null {
  const nl = ctx.sim.netlist;
  const nets = (p: Part): [string, string] => [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])];
  const other = (p: Part, n: string): string | null => { const [a, b] = nets(p); return a === n ? b : b === n ? a : null; };
  const parts = ctx.circuit.parts.filter((p) => !p.burnt);
  for (const r of parts.filter(isRes)) {
    const top = other(r, nl.minus);
    if (!top || top === nl.plus || top === nl.minus) continue;
    for (const a of parts.filter((p) => isInd(p) || isCap(p))) {
      const mid = other(a, nl.plus);
      if (!mid || mid === nl.plus || mid === nl.minus || mid === top) continue;
      const b = parts.find((p) => p !== a && (isInd(a) ? isCap(p) : isInd(p)) && other(p, mid) === top);
      if (b) return { l: isInd(a) ? a : b, c: isCap(a) ? a : b, r };
    }
  }
  return null;
}
const ringing = (ctx: GoalCtx): boolean => { const z = resonator(ctx); return Boolean(z && probesAcross(ctx, z.r) && ctx.sim.scope && ctx.sim.scope.length > 1); };

export const RS_PEAK: ChallengeDef = {
  id: 'rs-peak',
  title: t('One frequency only', 'Jen jeden kmitočet'),
  brief: t('A coil and a capacitor in series, then 100 Ω down to −: + rail → 100 mH → 100 nF → 100 Ω → − rail. Probes across the resistor. Somewhere between 10 Hz and 10 kHz the current suddenly peaks: find it.', 'Cívka a kondenzátor v sérii, pak 100 Ω dolů na −: lišta + → 100 mH → 100 nF → 100 Ω → lišta −. Sondy na rezistor. Někde mezi 10 Hz a 10 kHz proud náhle vyletí: najdi to místo.'),
  success: t('f₀ = 1 / (2π √(0.1 H × 100 nF)) ≈ 1.59 kHz. There the coil’s and the capacitor’s reactances (1 kΩ each) cancel, and only 125 Ω is left: 100 Ω of the resistor, 25 Ω of the coil, so 80 % of the sine reaches the resistor. Half or double the frequency, and barely 7 % does.', 'f₀ = 1 / (2π √(0.1 H × 100 nF)) ≈ 1.59 kHz. Tam se reaktance cívky a kondenzátoru (každá 1 kΩ) vyruší a zbude jen 125 Ω: 100 Ω rezistoru, 25 Ω cívky, takže k rezistoru dorazí 80 % sinusu. Při polovičním nebo dvojnásobném kmitočtu sotva 7 %.'),
  battery: GEN_5V,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'inductor' }, film(0.1), { kind: 'resistor', ohms: 100 }],
  goals: [
    { id: 'peak', label: t('The peak: over 70 % reaches the resistor', 'Vrchol: k rezistoru dorazí přes 70 %'), latch: true, met: (ctx) => ringing(ctx) && gainNow(ctx) >= 0.7 },
    { id: 'below', label: t('At 800 Hz or lower: under 25 %', 'Při 800 Hz nebo níž: pod 25 %'), latch: true, met: (ctx) => ringing(ctx) && sourceHz(ctx) <= 800 && gainNow(ctx) <= 0.25 },
    { id: 'above', label: t('At 3.2 kHz or higher: under 25 %', 'Při 3.2 kHz nebo výš: pod 25 %'), latch: true, met: (ctx) => ringing(ctx) && sourceHz(ctx) >= 3200 && gainNow(ctx) <= 0.25 },
  ],
  knowledge: [RESONANCE_CARD, REACTANCE_CARD, GENERATOR_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const z = resonator(ctx);
    if (!z) return { level: 'info', text: t('Build the chain: + rail → coil → capacitor → 100 Ω → − rail, each part sharing a column with the next.', 'Postav řetěz: lišta + → cívka → kondenzátor → 100 Ω → lišta −, každá součástka sdílí sloupec s další.') };
    if (!probesAcross(ctx, z.r)) return { level: 'info', text: t(`Built. Probes across ${z.r.label}: the voltage on the resistor shows the current through the whole chain.`, `Postaveno. Sondy na ${z.r.label}: napětí na rezistoru ukazuje proud celým řetězem.`) };
    const l = ctx.latched ?? new Set<string>();
    if (!l.has('peak')) return { level: 'info', text: `${passText(ctx)} ${t('Sweep with › and «»: somewhere it shoots up. Near the top, step one at a time.', 'Projeď to tlačítky › a «»: někde to vyletí nahoru. U vrcholu krokuj po jednom.')}` };
    if (!l.has('below')) return { level: 'info', text: `${passText(ctx)} ${t('Peak found. Now go well below it, to 800 Hz or under.', 'Vrchol nalezen. Teď jdi hluboko pod něj, na 800 Hz nebo níž.')}` };
    if (!l.has('above')) return { level: 'info', text: `${passText(ctx)} ${t('And well above it, 3.2 kHz or more.', 'A vysoko nad něj, 3.2 kHz nebo víc.')}` };
    return { level: 'good', text: passText(ctx) };
  },
};

// ====================================================================== Transformers

const transformers = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'transformer' && !p.burnt);
const xformer = (turns: number): ToolItem => ({ kind: 'transformer', turns });
/** A transformer's four pins as nets, or null when it is not seated across the gap. */
function xfNets(ctx: GoalCtx, x: Part): { p1: string; p2: string; s1: string; s2: string } | null {
  const pins = transformerPins(x.legs);
  if (!pins) return null;
  const nl = ctx.sim.netlist;
  const [p1, p2, s1, s2] = pins.map((h) => nl.netOfHole(h));
  return { p1, p2, s1, s2 };
}
const sameNets = (a: [string, string], b: [string, string]): boolean => a[0] !== a[1] && ((a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]));
/** Its primary straight across the source. */
const primaryOnSource = (ctx: GoalCtx, x: Part): boolean => {
  const n = xfNets(ctx, x);
  return Boolean(n && sameNets([n.p1, n.p2], [ctx.sim.netlist.plus, ctx.sim.netlist.minus]));
};
/** A resistor across its secondary. */
const loadedBy = (ctx: GoalCtx, x: Part): Part | undefined => {
  const n = xfNets(ctx, x);
  const nl = ctx.sim.netlist;
  return n ? resistors(ctx.circuit).find((r) => !r.burnt && sameNets([nl.netOfHole(r.legs[0]), nl.netOfHole(r.legs[1])], [n.s1, n.s2])) : undefined;
};
/** The probes across its primary or its secondary, the scope drawing a wave. */
const probesOnWinding = (ctx: GoalCtx, x: Part, side: 'p' | 's'): boolean => {
  const n = xfNets(ctx, x);
  const r = ctx.reading;
  const t = ctx.sim.scope;
  return Boolean(n && r?.redNet && r.blackNet && t && t.length > 1 && sameNets([r.redNet, r.blackNet], side === 'p' ? [n.p1, n.p2] : [n.s1, n.s2]));
};
/** The wave's peak on the scope. */
const wavePeak = (ctx: GoalCtx): number => (ctx.sim.scope ? Math.max(...ctx.sim.scope.map(Math.abs)) : 0);
/** The first transformer whose secondary the probes are across. */
const watchedSecondary = (ctx: GoalCtx): Part | undefined => transformers(ctx.circuit).find((x) => primaryOnSource(ctx, x) && probesOnWinding(ctx, x, 's'));

const XF_CARD: KnowledgeCard = {
  title: t('The transformer', 'Transformátor'),
  wiki: 'Transformer', // i18n-ignore
  html: t('<p>Two coils of wire, the <b>primary</b> and the <b>secondary</b>, wound on one iron core. No wire joins them.</p><p>AC in the primary makes a magnetic field in the core that keeps reversing; that changing field pushes a voltage into every turn of the secondary. Energy crosses over through magnetism alone.</p>', '<p>Dvě cívky drátu, <b>primár</b> a <b>sekundár</b>, navinuté na jednom železném jádru. Žádný drát je nespojuje.</p><p>Střídavý proud v primáru vytvoří v jádru magnetické pole, které se pořád obrací; to měnící se pole vtlačí napětí do každého závitu sekundáru. Energie přejde jen přes magnetismus.</p>'),
};
const TURNS_CARD: KnowledgeCard = {
  title: t('The turns ratio', 'Převod'),
  wiki: 'Transformer#Ideal_transformer',
  html: t('<p>Every turn of wire on the core gets the same share of voltage, so the voltages follow the turns:</p><p class="formula">V<sub>s</sub> / V<sub>p</sub> = N<sub>s</sub> / N<sub>p</sub></p><p><b>2:1</b> (half the turns on the secondary) halves the voltage, <b>1:2</b> doubles it. Power in ≈ power out, so twice the voltage comes with half the current.</p>', '<p>Každý závit na jádru dostane stejný díl napětí, takže napětí jdou podle závitů:</p><p class="formula">U<sub>s</sub> / U<sub>p</sub> = N<sub>s</sub> / N<sub>p</sub></p><p><b>2:1</b> (na sekundáru polovina závitů) napětí rozpůlí, <b>1:2</b> ho zdvojnásobí. Výkon dovnitř ≈ výkon ven, takže dvojnásobné napětí přijde s polovičním proudem.</p>'),
};
const DOTS_CARD: KnowledgeCard = {
  title: t('The dots', 'Tečky'),
  wiki: 'Polarity_(transformer)',
  html: t('<p>A dot marks one end of each winding: the dotted ends rise and fall <b>together</b>. Here they are P1 and S1, the two pins in the first column.</p><p>Swap the ends of either winding and the output turns upside down. It matters when two windings work together, or when the output drives something that cares about the sign.</p>', '<p>Tečka označuje jeden konec každého vinutí: konce s tečkou stoupají a klesají <b>spolu</b>. Tady jsou to P1 a S1, dva vývody v prvním sloupci.</p><p>Prohoď konce kteréhokoli vinutí a výstup se obrátí vzhůru nohama. Záleží na tom, když spolupracují dvě vinutí nebo když výstup budí něco, čemu na znaménku záleží.</p>'),
};
const DC_XF_CARD: KnowledgeCard = {
  title: t('Only on AC', 'Jen na střídavé'),
  wiki: 'Transformer#Basic_principles',
  html: t('<p>A transformer works by <b>change</b>: only a changing field pushes a voltage into the secondary. Steady DC makes a steady field, and nothing comes out.</p><p>Worse, the primary then is just its copper, a few ohms: a big current flows and the winding cooks. Never put a transformer’s primary on DC.</p>', '<p>Transformátor pracuje díky <b>změně</b>: napětí do sekundáru vtlačí jen měnící se pole. Stálé stejnosměrné napětí udělá stálé pole a ven nevyjde nic.</p><p>A co hůř, primár je pak jen jeho měď, pár ohmů: teče velký proud a vinutí se upeče. Primár transformátoru nikdy nedávej na stejnosměrné napětí.</p>'),
};
const CHAIN_CARD: KnowledgeCard = {
  title: t('Ratios multiply', 'Převody se násobí'),
  wiki: 'Transformer', // i18n-ignore
  html: t('<p>The secondary of one transformer can feed the primary of the next. The ratios multiply: 2:1 then 2:1 is 4:1.</p><p>Each one adds its own copper and losses, so a single transformer wound for the right ratio is better; but a chain works when that is what you have.</p>', '<p>Sekundár jednoho transformátoru může napájet primár dalšího. Převody se násobí: 2:1 a pak 2:1 je 4:1.</p><p>Každý přidá svou měď a ztráty, takže lepší je jeden transformátor navinutý na správný převod; ale řetěz funguje, když nic jiného nemáš.</p>'),
};
const ISOLATION_CARD: KnowledgeCard = {
  title: t('Isolation', 'Galvanické oddělení'),
  wiki: 'Isolation_transformer',
  html: t('<p>Between the primary and the secondary there is no copper at all: the ohmmeter reads <b>OL</b>. Only the magnetic field crosses over.</p><p>That gap is why a phone charger is safe: the mains stays on the primary side, and the low-voltage side does not touch it anywhere. Touch one secondary wire and nothing flows through you to the mains.</p>', '<p>Mezi primárem a sekundárem není vůbec žádná měď: ohmmetr ukáže <b>OL</b>. Přejde jen magnetické pole.</p><p>Díky té mezeře je nabíječka telefonu bezpečná: síť zůstane na straně primáru a strana nízkého napětí se jí nikde nedotýká. Sáhni na jeden drát sekundáru a nic tebou do sítě neteče.</p>'),
};

/** Shared transformer feedback: smoke, no transformer, primary not on the source, nothing on the secondary. */
function xfHint(ctx: GoalCtx): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  const xs = transformers(ctx.circuit);
  if (!xs.length) return { level: 'info', text: t('Put the transformer across the centre gap: primary pins P1, P2 on the lower half, secondary S1, S2 on the upper.', 'Polož transformátor přes prostřední mezeru: vývody primáru P1, P2 na spodní polovinu, sekundáru S1, S2 na horní.') };
  const x = xs.find((p) => primaryOnSource(ctx, p));
  if (!x) return { level: 'info', text: t(`Feed the primary: one wire from the + rail to P1’s column, one from the − rail to P2’s (the lower half, three columns apart).`, `Napájej primár: jeden drát z lišty + do sloupce P1, jeden z lišty − do sloupce P2 (spodní polovina, tři sloupce od sebe).`) };
  if (!loadedBy(ctx, x)) return { level: 'info', text: t('Now give the secondary something to drive: a resistor from S1’s column to S2’s (the upper half).', 'Teď dej sekundáru co napájet: rezistor ze sloupce S1 do sloupce S2 (horní polovina).') };
  if (!probesOnWinding(ctx, x, 's') && !probesOnWinding(ctx, x, 'p')) return { level: 'info', text: t('Probes across the load resistor: that is the secondary voltage.', 'Sondy na zatěžovací rezistor: to je napětí sekundáru.') };
  return null;
}
const secText = (ctx: GoalCtx): string => t(`The secondary gives ${wavePeak(ctx).toFixed(1)} V peak from the source’s ${ctx.circuit.battery.volts} V.`, `Sekundár dává vrchol ${wavePeak(ctx).toFixed(1)} V ze zdroje ${ctx.circuit.battery.volts} V.`);

export const TF_DOWN: ChallengeDef = {
  id: 'tf-down',
  title: t('Fewer volts', 'Méně voltů'),
  brief: t('A 2:1 transformer: half as many turns on the secondary. Feed its primary from the 9 V AC source, put 1 kΩ across its secondary and look at the secondary with the scope.', 'Transformátor 2:1: na sekundáru poloviční počet závitů. Napájej jeho primár ze zdroje 9 V AC, na sekundár dej 1 kΩ a podívej se na sekundár osciloskopem.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Transformers', 'Transformátory'),
    body: t('Two coils on one iron core and not a single wire between them, yet AC put into one comes out of the other, with as many volts as you wound it for. Every mains adaptor, every power station and every guitar amp has one.', 'Dvě cívky na jednom železném jádru a mezi nimi ani drát, a přesto střídavé napětí, které pustíš do jedné, vyjde z druhé, s tolika volty, na kolik ji navineš. Má ho každý síťový adaptér, každá elektrárna i každé kytarové kombo.'),
    tools: [t('Transformer 2:1', 'Transformátor 2:1'), t('AC source, 9 V peak, 50 Hz', 'Střídavý zdroj, vrchol 9 V, 50 Hz'), t('Oscilloscope', 'Osciloskop')],
    knowledge: [t('The transformer', 'Transformátor'), t('The turns ratio', 'Převod')],
  },
  success: t('Half the turns, half the voltage: 9 V peak in, about 4.5 V peak out, a little less because of the copper in the windings. And not one electron crossed from the primary to the secondary.', 'Poloviční závity, poloviční napětí: dovnitř vrchol 9 V, ven asi 4.5 V, o kousek méně kvůli mědi ve vinutí. A z primáru do sekundáru nepřešel ani jeden elektron.'),
  battery: AC_9V,
  meter: true,
  instrument: 'scope',
  toolbox: [xformer(0.5), { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'primary', label: t('The primary straight across the source', 'Primár přímo na zdroji'), met: (ctx) => transformers(ctx.circuit).some((x) => primaryOnSource(ctx, x)) },
    { id: 'load', label: t('1 kΩ across the secondary', '1 kΩ na sekundáru'), met: (ctx) => transformers(ctx.circuit).some((x) => primaryOnSource(ctx, x) && loadedBy(ctx, x)) },
    {
      id: 'half',
      label: t('The scope on the secondary: about 4.5 V peak', 'Osciloskop na sekundáru: vrchol asi 4.5 V'),
      latch: true,
      met: (ctx) => { const x = watchedSecondary(ctx); return Boolean(x && loadedBy(ctx, x) && wavePeak(ctx) >= 4 && wavePeak(ctx) <= 4.6); },
    },
  ],
  knowledge: [XF_CARD, TURNS_CARD],
  hint(ctx) {
    const h = xfHint(ctx);
    if (h) return h;
    if (watchedSecondary(ctx)) return { level: 'good', text: `${secText(ctx)} ${t('Half the turns, half the volts.', 'Poloviční závity, poloviční volty.')}` };
    return { level: 'info', text: t(`On the primary: ${wavePeak(ctx).toFixed(1)} V peak, the source itself. Now move the probes to the secondary, across the load.`, `Na primáru: vrchol ${wavePeak(ctx).toFixed(1)} V, přímo zdroj. Teď přesuň sondy na sekundár, na zátěž.`) };
  },
};

export const TF_UP: ChallengeDef = {
  id: 'tf-up',
  title: t('More volts', 'Více voltů'),
  brief: t('Now a 1:2 transformer: twice the turns on the secondary. Wire it up with 1 kΩ on the secondary, then measure both sides with the scope: the primary first, then the secondary.', 'Teď transformátor 1:2: na sekundáru dvojnásobek závitů. Zapoj ho s 1 kΩ na sekundáru, pak osciloskopem změř obě strany: nejdřív primár, pak sekundár.'),
  success: t('9 V in, about 16.6 V out: nearly twice as much (the windings’ copper eats the rest). More volts out of nothing? No: power in ≈ power out, so the primary draws about twice the current the secondary gives.', 'Dovnitř 9 V, ven asi 16.6 V: skoro dvojnásobek (zbytek sní měď vinutí). Víc voltů z ničeho? Ne: výkon dovnitř ≈ výkon ven, takže primár odebírá asi dvojnásobek proudu, který sekundár dává.'),
  battery: AC_9V,
  meter: true,
  instrument: 'scope',
  toolbox: [xformer(2), { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'in', label: t('The scope on the primary: 9 V peak', 'Osciloskop na primáru: vrchol 9 V'), latch: true, met: (ctx) => transformers(ctx.circuit).some((x) => primaryOnSource(ctx, x) && loadedBy(ctx, x) && probesOnWinding(ctx, x, 'p')) && wavePeak(ctx) >= 8.5 },
    { id: 'out', label: t('The scope on the secondary: over 15 V peak', 'Osciloskop na sekundáru: vrchol přes 15 V'), latch: true, met: (ctx) => { const x = watchedSecondary(ctx); return Boolean(x && loadedBy(ctx, x) && wavePeak(ctx) >= 15); } },
  ],
  knowledge: [TURNS_CARD, XF_CARD],
  hint(ctx) {
    const h = xfHint(ctx);
    if (h) return h;
    const l = ctx.latched ?? new Set<string>();
    if (watchedSecondary(ctx)) return { level: l.has('in') ? 'good' : 'info', text: `${secText(ctx)} ${l.has('in') ? '' : t('Now the primary too, for comparison.', 'Teď pro srovnání i primár.')}` };
    return { level: 'info', text: `${t(`On the primary: ${wavePeak(ctx).toFixed(1)} V peak.`, `Na primáru: vrchol ${wavePeak(ctx).toFixed(1)} V.`)} ${l.has('out') ? '' : t('Now the secondary.', 'Teď sekundár.')}` };
  },
};

/** A 1:1 transformer fed from the source, its secondary wired crossed to R1 (cols 16–20). */
const TF_PHASE_PARTS: Part[] = [
  { id: 't1', kind: 'transformer', label: 'T1', legs: ['f8', 'e8'], turns: 1 },
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp8', 'j8'], color: '#C9281C' },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['bn11', 'j11'], color: '#1F1F1F' },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['c8', 'c20'], color: '#2856C4' },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['b11', 'b16'], color: '#E8B20E' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['a16', 'a20'], ohms: 1000 },
];
/** The probes where they started: red on R1's left column, black on its right. */
const phaseProbes = (ctx: GoalCtx): boolean => {
  const m = ctx.meter;
  const red = m && probeHole(m.red);
  const black = m && probeHole(m.black);
  return Boolean(red && black && stripOf(red) === stripOf('d16') && stripOf(black) === stripOf('d20') && ctx.sim.scope && ctx.sim.scope.length > 1);
};
/** The secondary's wave at the moment the source peaks: + in phase, − upside down. */
const atSourcePeak = (ctx: GoalCtx): number => ctx.sim.scope?.[AC_SAMPLES / 8] ?? 0;

export const TF_PHASE: ChallengeDef = {
  id: 'tf-phase',
  title: t('Follow the dots', 'Sleduj tečky'),
  brief: t('The scope on R1 shows the secondary upside down: when the source goes up, it goes down. Without moving the probes, make it follow the source. The dots on the transformer mark P1 and S1, the ends that rise together.', 'Osciloskop na R1 ukazuje sekundár vzhůru nohama: když zdroj stoupá, on klesá. Bez přesouvání sond ho přiměj sledovat zdroj. Tečky na transformátoru označují P1 a S1, konce, které stoupají spolu.'),
  success: t('Swap the ends of either winding and the output turns over. With P1 on + and S1 towards the red probe, the dotted ends rise together and the wave follows the source.', 'Prohoď konce kteréhokoli vinutí a výstup se obrátí. S P1 na + a S1 k červené sondě stoupají konce s tečkou spolu a vlna sleduje zdroj.'),
  battery: AC_9V,
  initial: TF_PHASE_PARTS,
  meter: true,
  meterStart: { red: { hole: 'd16' }, black: { hole: 'd20' } },
  instrument: 'scope',
  toolbox: [],
  goals: [
    { id: 'flipped', label: t('See it upside down: down when the source is up', 'Uvidět ho vzhůru nohama: dole, když je zdroj nahoře'), latch: true, met: (ctx) => phaseProbes(ctx) && atSourcePeak(ctx) < -1 },
    { id: 'follow', label: t('Rewire it to follow the source, probes left where they are', 'Přepoj ho, ať sleduje zdroj, sondy nech, kde jsou'), latch: true, met: (ctx) => Boolean(ctx.latched?.has('flipped')) && phaseProbes(ctx) && atSourcePeak(ctx) > 1 },
  ],
  knowledge: [DOTS_CARD, XF_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    if (!phaseProbes(ctx)) return { level: 'info', text: t('Put the probes back: red on R1’s left column (16), black on its right (20).', 'Vrať sondy: červenou na levý sloupec R1 (16), černou na pravý (20).') };
    const v = atSourcePeak(ctx);
    if (Math.abs(v) < 1) return { level: 'info', text: t('Nothing on R1: the secondary must reach both ends of R1, and the primary the source.', 'Na R1 nic: sekundár musí dosáhnout na oba konce R1 a primár na zdroj.') };
    if (v < 0) return { level: 'info', text: t(`Upside down: ${signed(v, 1)} V while the source is at +9 V. S1 (dotted, column 8) goes to the black probe’s side. Swap the two secondary wires (W3, W4), or the two primary wires.`, `Vzhůru nohama: ${signed(v, 1)} V, zatímco zdroj je na +9 V. S1 (s tečkou, sloupec 8) vede na stranu černé sondy. Prohoď dva dráty sekundáru (W3, W4), nebo dva dráty primáru.`) };
    return { level: 'good', text: t(`In step: +${v.toFixed(1)} V when the source is at +9 V.`, `V kroku: +${v.toFixed(1)} V, když je zdroj na +9 V.`) };
  },
};

/** The same transformer and load on the DC battery: the primary is not connected yet. */
const TF_DC_PARTS: Part[] = [
  { id: 't1', kind: 'transformer', label: 'T1', legs: ['f8', 'e8'], turns: 1 },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['c8', 'c16'], color: '#2856C4' },
  { id: 'w4', kind: 'wire', label: 'W4', legs: ['b11', 'b20'], color: '#E8B20E' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['a16', 'a20'], ohms: 1000 },
];
const dcPrimaryAmps = (ctx: GoalCtx): number => Math.max(0, ...transformers(ctx.circuit).map((x) => Math.abs(ctx.sim.current.get(x.id) ?? 0)));

export const TF_DC: ChallengeDef = {
  id: 'tf-dc',
  title: t('Not on DC', 'Ne na stejnosměrné'),
  brief: t('The same transformer, but the source is a 9 V battery. Wire the primary to it (+ rail to column 8, − rail to column 11, lower half) and read the meter on R1. Then take it off again, quickly.', 'Stejný transformátor, ale zdrojem je baterie 9 V. Zapoj na ni primár (lišta + do sloupce 8, lišta − do sloupce 11, spodní polovina) a odečti multimetr na R1. Pak ho zase rychle odpoj.'),
  success: t('Nothing came out: a steady current makes a steady field, and only a changing one pushes a voltage into the secondary. Meanwhile the primary, just 10 Ω of copper on DC, drew 0.86 A and started to cook. Transformers are for AC only.', 'Ven nevyšlo nic: stálý proud udělá stálé pole a napětí do sekundáru vtlačí jen měnící se pole. Primár, na stejnosměrném jen 10 Ω mědi, mezitím táhl 0.86 A a začal se péct. Transformátory jsou jen pro střídavé.'),
  battery: BATTERY,
  initial: TF_DC_PARTS,
  meter: true,
  meterStart: { mode: 'V', red: { hole: 'd16' }, black: { hole: 'd20' } },
  toolbox: [],
  goals: [
    { id: 'tried', label: t('Primary on the battery: the meter on R1 reads 0 V', 'Primár na baterii: multimetr na R1 ukazuje 0 V'), latch: true, met: (ctx) => transformers(ctx.circuit).some((x) => primaryOnSource(ctx, x)) && vMode(ctx) && probesAcross(ctx, ctx.circuit.parts.find((p) => p.id === 'r1')) && Math.abs(ctx.reading?.value ?? 1) < 0.05 },
    { id: 'unplug', label: t('Then take the primary off the battery', 'Pak primár od baterie odpoj'), latch: true, met: (ctx) => Boolean(ctx.latched?.has('tried')) && dcPrimaryAmps(ctx) < 0.01 },
  ],
  knowledge: [DC_XF_CARD, XF_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const l = ctx.latched ?? new Set<string>();
    const amps = dcPrimaryAmps(ctx);
    if (!l.has('tried')) {
      if (!transformers(ctx.circuit).some((x) => primaryOnSource(ctx, x))) return { level: 'info', text: t('Wire the primary to the battery: + rail → column 8, − rail → column 11, both in the lower half (rows f–j).', 'Zapoj primár na baterii: lišta + → sloupec 8, lišta − → sloupec 11, obojí na spodní polovině (řady f–j).') };
      return { level: 'info', text: t('Primary connected. Read the meter on R1: red on column 16, black on column 20, dial on V.', 'Primár zapojený. Odečti multimetr na R1: červený na sloupec 16, černý na sloupec 20, volič na V.') };
    }
    if (amps >= 0.01) return { level: 'warn', text: t(`0 V on the secondary, and ${formatAmps(amps)} through the primary: only its copper limits it. It is heating up. Take a primary wire off!`, `Na sekundáru 0 V a primárem teče ${formatAmps(amps)}: omezuje ho jen jeho měď. Hřeje se. Odpoj drát primáru!`) };
    return { level: 'good', text: t('Off again. Transformers want AC.', 'Zase odpojený. Transformátory chtějí střídavé.') };
  },
};

// ---------------------------------------------------------------------- TF-1 Turns Ratio

const loadPeak = (ctx: GoalCtx): number => (resistors(ctx.circuit).some((r) => !r.burnt && probesAcross(ctx, r)) ? wavePeak(ctx) : 0);

export const TN_PICK: ChallengeDef = {
  id: 'tn-pick',
  title: t('Pick the windings', 'Vyber vinutí'),
  brief: t('The source gives 12 V peak; a small circuit wants 3 V peak. Four transformers in the bin: pick the right one, feed it from the source and show 3 V on a 1 kΩ load.', 'Zdroj dává vrchol 12 V; malý obvod chce vrchol 3 V. V přihrádce jsou čtyři transformátory: vyber ten správný, napájej ho ze zdroje a ukaž 3 V na zátěži 1 kΩ.'),
  success: t('12 V to 3 V is a quarter, so a quarter of the turns: 4:1. Picking a transformer is picking a ratio: V out = V in × N<sub>s</sub> / N<sub>p</sub>.', '12 V na 3 V je čtvrtina, takže čtvrtina závitů: 4:1. Vybrat transformátor znamená vybrat převod: U ven = U dovnitř × N<sub>s</sub> / N<sub>p</sub>.').replace(/<\/?sub>/g, ''),
  battery: AC_12V,
  meter: true,
  instrument: 'scope',
  toolbox: [xformer(2), xformer(1), xformer(0.5), xformer(0.25), { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'three', label: t('3 V peak (2.7–3.1 V) across the 1 kΩ load', 'Vrchol 3 V (2.7–3.1 V) na zátěži 1 kΩ'), latch: true, met: (ctx) => { const x = watchedSecondary(ctx); return Boolean(x && loadedBy(ctx, x) && wavePeak(ctx) >= 2.7 && wavePeak(ctx) <= 3.1); } },
    noBurnt,
  ],
  knowledge: [TURNS_CARD, XF_CARD],
  hint(ctx) {
    const h = xfHint(ctx);
    if (h) return h;
    const x = watchedSecondary(ctx);
    if (!x) return { level: 'info', text: t('Probes across the load on the secondary.', 'Sondy na zátěž na sekundáru.') };
    const v = wavePeak(ctx);
    if (v >= 2.7 && v <= 3.1) return { level: 'good', text: secText(ctx) };
    return { level: 'info', text: t(`${secText(ctx)} That one is ${formatTurns(x.turns ?? 1)}. 12 V → 3 V is a quarter: which ratio gives a quarter?`, `${secText(ctx)} Tenhle je ${formatTurns(x.turns ?? 1)}. 12 V → 3 V je čtvrtina: který převod dá čtvrtinu?`) };
  },
};

export const TN_CHAIN: ChallengeDef = {
  id: 'tn-chain',
  title: t('Two in a row', 'Dva za sebou'),
  brief: t('3 V peak from 12 V again, but this time the bin only has 2:1 transformers. Chain two: the first one’s secondary feeds the second one’s primary.', 'Zase vrchol 3 V z 12 V, ale tentokrát má přihrádka jen transformátory 2:1. Zapoj dva za sebou: sekundár prvního napájí primár druhého.'),
  success: t('12 V → 6 V → 3 V: 2:1 twice is 4:1. Ratios multiply, and so do the losses, which is why a single transformer with the right ratio is the better buy.', '12 V → 6 V → 3 V: dvakrát 2:1 je 4:1. Převody se násobí, a ztráty taky, proto je lepší koupit jeden transformátor se správným převodem.'),
  battery: AC_12V,
  meter: true,
  instrument: 'scope',
  toolbox: [xformer(0.5), { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'chain', label: t('Two transformers in a row: the second fed from the first’s secondary', 'Dva transformátory za sebou: druhý napájený ze sekundáru prvního'), met: (ctx) => chained(ctx) !== null },
    { id: 'three', label: t('3 V peak (2.7–3.1 V) across the 1 kΩ load', 'Vrchol 3 V (2.7–3.1 V) na zátěži 1 kΩ'), latch: true, met: (ctx) => { const c = chained(ctx); return Boolean(c && loadedBy(ctx, c[1]) && probesOnWinding(ctx, c[1], 's') && loadPeak(ctx) >= 2.7 && loadPeak(ctx) <= 3.1); } },
  ],
  knowledge: [CHAIN_CARD, TURNS_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const xs = transformers(ctx.circuit);
    const first = xs.find((x) => primaryOnSource(ctx, x));
    if (!first) return xfHint(ctx) ?? { level: 'info', text: t('Feed the first transformer’s primary from the source.', 'Napájej primár prvního transformátoru ze zdroje.') };
    const c = chained(ctx);
    if (!c) return { level: 'info', text: t(`${first.label} is fed. Now a second transformer, further along the board: wires from ${first.label}’s S1 and S2 (upper half) to the second one’s P1 and P2 (lower half).`, `${first.label} je napájený. Teď druhý transformátor, dál na desce: dráty z S1 a S2 ${first.label} (horní polovina) na P1 a P2 druhého (spodní polovina).`) };
    if (!loadedBy(ctx, c[1])) return { level: 'info', text: t(`Chained. Now 1 kΩ across ${c[1].label}’s secondary.`, `Zapojeno za sebou. Teď 1 kΩ na sekundár ${c[1].label}.`) };
    if (!probesOnWinding(ctx, c[1], 's')) return { level: 'info', text: t('Probes across the load.', 'Sondy na zátěž.') };
    return { level: 'good', text: secText(ctx) };
  },
};
/** Two transformers: the first's primary on the source, the second's primary across the first's secondary. */
function chained(ctx: GoalCtx): [Part, Part] | null {
  const xs = transformers(ctx.circuit);
  for (const a of xs.filter((x) => primaryOnSource(ctx, x))) {
    const na = xfNets(ctx, a)!;
    const b = xs.find((x) => x !== a && (() => { const nb = xfNets(ctx, x); return Boolean(nb && sameNets([nb.p1, nb.p2], [na.s1, na.s2])); })());
    if (b) return [a, b];
  }
  return null;
}

// ---------------------------------------------------------------------- TF-2 Isolation

/** The ohmmeter, probes on these two pins' strips (either way round), and what it shows. */
function ohmsBetween(ctx: GoalCtx, pinA: number, pinB: number): MeterReading | null {
  const x = transformers(ctx.circuit)[0];
  const pins = x && transformerPins(x.legs);
  if (!pins || !ohmMode(ctx) || !probesOnStrips(ctx, pins[pinA], pins[pinB])) return null;
  return ctx.reading;
}

export const IS_OHMS: ChallengeDef = {
  id: 'is-ohms',
  title: t('No wire between', 'Mezi nimi žádný drát'),
  brief: t('A transformer alone on the board. With the ohmmeter, measure the primary winding (P1 to P2), the secondary winding (S1 to S2), and then from the primary to the secondary (P1 to S1).', 'Na desce samotný transformátor. Ohmmetrem změř vinutí primáru (P1 až P2), vinutí sekundáru (S1 až S2) a pak z primáru do sekundáru (P1 až S1).'),
  success: t('Each winding is a few ohms of copper; between them, OL: no connection at all. Energy crosses only as a magnetic field. That gap keeps the mains on one side and you on the other: it is why a phone charger is safe to hold.', 'Každé vinutí je pár ohmů mědi; mezi nimi OL: žádné spojení. Energie přejde jen jako magnetické pole. Ta mezera drží síť na jedné straně a tebe na druhé: proto je bezpečné držet nabíječku telefonu.'),
  battery: BATTERY,
  initial: [{ id: 't1', kind: 'transformer', label: 'T1', legs: ['f14', 'e14'], turns: 0.5 }],
  meter: true,
  meterStart: { mode: 'ohm', red: { hole: 'i14' }, black: { hole: 'i17' } },
  toolbox: [],
  goals: [
    { id: 'pri', label: t('The primary, P1 to P2: a few ohms', 'Primár, P1 až P2: pár ohmů'), latch: true, met: (ctx) => { const r = ohmsBetween(ctx, 0, 1); return r?.status === 'ok' && (r.value ?? 99) < 30; } },
    { id: 'sec', label: t('The secondary, S1 to S2: a few ohms', 'Sekundár, S1 až S2: pár ohmů'), latch: true, met: (ctx) => { const r = ohmsBetween(ctx, 2, 3); return r?.status === 'ok' && (r.value ?? 99) < 30; } },
    { id: 'gap', label: t('Primary to secondary: OL, no connection', 'Z primáru do sekundáru: OL, žádné spojení'), latch: true, met: (ctx) => [[0, 2], [0, 3], [1, 2], [1, 3]].some(([a, b]) => ohmsBetween(ctx, a, b)?.status === 'OL') },
  ],
  knowledge: [ISOLATION_CARD, XF_CARD],
  hint(ctx) {
    const l = ctx.latched ?? new Set<string>();
    if (!ohmMode(ctx)) return { level: 'info', text: t('Turn the dial to Ω.', 'Otoč volič na Ω.') };
    const r = ctx.reading;
    const now = r ? (r.status === 'ok' ? `${r.text} ${r.unit}` : r.text) : '';
    if (!l.has('pri')) return { level: 'info', text: t(`${now}. The primary: probes on columns 14 and 17 of the lower half (P1, P2).`, `${now}. Primár: sondy na sloupce 14 a 17 spodní poloviny (P1, P2).`) };
    if (!l.has('sec')) return { level: 'info', text: t(`${now}. The secondary: columns 14 and 17 of the upper half (S1, S2).`, `${now}. Sekundár: sloupce 14 a 17 horní poloviny (S1, S2).`) };
    if (!l.has('gap')) return { level: 'info', text: t(`${now}. Now across the gap: one probe on the primary (lower half), the other on the secondary (upper half).`, `${now}. Teď přes mezeru: jedna sonda na primár (spodní polovina), druhá na sekundár (horní polovina).`) };
    return { level: 'good', text: t('Two windings, no copper between them.', 'Dvě vinutí, mezi nimi žádná měď.') };
  },
};

// ===================================================================== Lab Supply (PSU)

const SUPPLY_CARD: KnowledgeCard = {
  title: t('The lab supply', 'Laboratorní zdroj'),
  wiki: 'Power_supply#Bench_power_supply',
  html: t(
    '<p>A battery gives what it gives. A <b>lab supply</b> gives what you set: any voltage from 0 to 30 V, and never more current than its <b>limit</b>.</p><p>Left display: the volts at its terminals. Right display: the amps flowing out. Under them, what you set. <b>« »</b> move the voltage by 1 V, <b>‹ ›</b> by 0.1 V; the <b>‹ ›</b> under the amps move the limit. <b>OUT</b> switches the output on and off.</p>',
    '<p>Baterie dá, co dá. <b>Laboratorní zdroj</b> dá, co nastavíš: jakékoli napětí od 0 do 30 V a nikdy víc proudu, než je jeho <b>limit</b>.</p><p>Levý displej: volty na jeho svorkách. Pravý displej: ampéry, které z něj tečou. Pod nimi to, co jsi nastavil. <b>« »</b> posunou napětí o 1 V, <b>‹ ›</b> o 0.1 V; <b>‹ ›</b> pod ampéry posunou limit. <b>OUT</b> zapíná a vypíná výstup.</p>',
  ),
};
const CV_CC_CARD: KnowledgeCard = {
  title: t('CV or CC', 'CV, nebo CC'),
  wiki: 'Current_limiting',
  html: t(
    '<p>The supply always does one of two things. <b>CV</b> (constant voltage, green): it holds the volts you set, and the load takes whatever current it wants.</p><p>If the load wants more than the limit, the supply switches to <b>CC</b> (constant current, red): it holds the current at the limit and lets the voltage drop as far as it must. A short circuit just gives the limit at 0 V; nothing burns.</p>',
    '<p>Zdroj vždycky dělá jednu ze dvou věcí. <b>CV</b> (konstantní napětí, zelená): drží nastavené volty a zátěž si vezme, kolik proudu chce.</p><p>Když zátěž chce víc, než je limit, přepne zdroj na <b>CC</b> (konstantní proud, červená): drží proud na limitu a nechá napětí klesnout, kam až musí. Zkrat dá prostě limit při 0 V; nic neshoří.</p>',
  ),
};
const SET_FIRST_CARD: KnowledgeCard = {
  title: t('Set first, then switch on', 'Nejdřív nastav, pak zapni'),
  wiki: 'Power_supply#Bench_power_supply',
  html: t(
    '<p>With OUT off, the displays show what you set, and nothing reaches the board. Set the voltage and the limit first, then press OUT.</p><p>A good habit: limit just above what the circuit should take. If something is wired wrong, the supply goes CC instead of burning a part.</p>',
    '<p>Když je OUT vypnutý, displeje ukazují, co jsi nastavil, a do desky nejde nic. Nejdřív nastav napětí a limit, pak stiskni OUT.</p><p>Dobrý zvyk: limit jen o kousek nad tím, co má obvod brát. Když je něco zapojené špatně, zdroj přejde do CC místo toho, aby spálil součástku.</p>',
  ),
};
const LED_CC_CARD: KnowledgeCard = {
  title: t('An LED on a current limit', 'LED na proudovém limitu'),
  wiki: 'LED_circuit',
  html: t(
    '<p>An LED needs a current, not a voltage: a few tenths of a volt above its knee and the current is far too big. On a battery, a resistor sets the current.</p><p>A supply in CC sets the current itself: limit 15 mA, and the voltage settles wherever the LED takes 15 mA. Fine on the bench; a finished circuit still gets its resistor.</p>',
    '<p>LED potřebuje proud, ne napětí: pár desetin voltu nad kolenem a proud je příliš velký. Na baterii nastaví proud rezistor.</p><p>Zdroj v CC nastaví proud sám: limit 15 mA a napětí se usadí tam, kde LED bere 15 mA. Na stole fajn; hotový obvod svůj rezistor stejně dostane.</p>',
  ),
};
const LAMP_CC_CARD: KnowledgeCard = {
  title: t('A load that wants more', 'Zátěž, která chce víc'),
  wiki: 'Incandescent_light_bulb',
  html: t(
    '<p>A 6 V 50 mA bulb takes 50 mA at 6 V. Limit it to 20 mA and the supply cannot give 6 V: it holds 20 mA and the voltage falls to whatever the bulb needs for 20 mA, barely a volt. The bulb stays dark and the CC light tells you why.</p><p>Raise the limit past what the load takes, and the supply goes back to CV.</p>',
    '<p>Žárovka 6 V 50 mA bere při 6 V 50 mA. Omez ji na 20 mA a zdroj 6 V dát nemůže: drží 20 mA a napětí spadne na to, co žárovka na 20 mA potřebuje, sotva volt. Žárovka zůstane tmavá a kontrolka CC ti řekne proč.</p><p>Zvedni limit nad to, co zátěž bere, a zdroj se vrátí do CV.</p>',
  ),
};

/** The lab supply's state now (a supply challenge always has one). */
const psu = (ctx: GoalCtx): { mode: 'cv' | 'cc' | 'off'; v: number; i: number } => ctx.sim.supply ?? { mode: 'off', v: 0, i: 0 };
const psuSet = (ctx: GoalCtx): { v: number; limitA: number; on: boolean } => ({ v: ctx.circuit.battery.volts, limitA: ctx.circuit.battery.supply?.limitA ?? 0, on: Boolean(ctx.circuit.battery.supply?.on) });
const mAText = (a: number): string => `${Number((a * 1000).toFixed(1))} mA`;
const vText = (v: number): string => `${v.toFixed(2)} V`;
/** An LED of this colour lit at min–max amps. */
const ledAt = (ctx: GoalCtx, color: LedColor, min: number, max: number): boolean =>
  ledsOf(ctx.circuit, color).some((p) => !p.burnt && ['lit', 'hot'].includes(ctx.sim.led.get(p.id) ?? '') && (ctx.sim.current.get(p.id) ?? 0) >= min && (ctx.sim.current.get(p.id) ?? 0) <= max);
const bulbs = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'lamp' && !p.burnt);
/** Whether the probes sit on the supply's + and − rails (V mode). */
const probesOnRails = (ctx: GoalCtx): boolean => {
  const r = ctx.reading;
  const nl = ctx.sim.netlist;
  return Boolean(r && ctx.meter?.mode === 'V' && r.redNet === nl.netOfHole(ctx.circuit.battery.plus) && r.blackNet === nl.netOfHole(ctx.circuit.battery.minus));
};

/** "OUT is off" and burns, before anything else. */
function psuTrouble(ctx: GoalCtx): Hint | null {
  const burnt = ctx.sim.newlyBurnt.length ? ctx.circuit.parts.find((p) => p.id === ctx.sim.newlyBurnt[0]) : ctx.circuit.parts.find((p) => p.burnt);
  if (burnt) {
    const now = ctx.sim.newlyBurnt.length > 0;
    return {
      level: now ? 'bad' : 'warn',
      text: (now ? t('Pop! ', 'Puk! ') : '') + t(
        `${burnt.label} burned out: the supply’s limit (${limitText(psuSet(ctx).limitA)}) let far more current through than it can take. Remove it, turn the limit down with the ‹ under the amps, and take a fresh one.`,
        `${burnt.label} se spálila: limit zdroje (${limitText(psuSet(ctx).limitA)}) pustil mnohem víc proudu, než snese. Odstraň ji, stáhni limit tlačítkem ‹ pod ampéry a vezmi novou.`,
      ),
    };
  }
  return null;
}

export const PSU_SET: ChallengeDef = {
  id: 'psu-set',
  title: t('Five volts, please', 'Pět voltů, prosím'),
  brief: t('Meet the lab supply. Set it to 5.00 V with the buttons under the volts, switch the output on with OUT, and check with the multimeter that the rails really get 5 V.', 'Seznam se s laboratorním zdrojem. Tlačítky pod volty nastav 5.00 V, tlačítkem OUT zapni výstup a multimetrem ověř, že lišty opravdu dostávají 5 V.'),
  intro: {
    kicker: t('New hex · new tool', 'Nový hex · nový nástroj'),
    headline: t('Lab Supply', 'Laboratorní zdroj'),
    body: t('From here on the board gets its power from a lab supply instead of a battery. You choose the voltage, and you choose how much current it may give at most: the limit that saves parts when something is wired wrong.', 'Odteď dostává deska napájení z laboratorního zdroje místo z baterie. Napětí si zvolíš sám a zvolíš i to, kolik proudu smí nejvýš dát: limit, který zachrání součástky, když je něco zapojené špatně.'),
    tools: [t('Lab supply: 0–30 V, current limit up to 3 A', 'Laboratorní zdroj: 0–30 V, proudový limit až 3 A'), t('Multimeter', 'Multimetr')],
    knowledge: [t('The lab supply', 'Laboratorní zdroj'), t('Set first, then switch on', 'Nejdřív nastav, pak zapni'), t('CV or CC', 'CV, nebo CC')],
  },
  success: t('Five volts out, and the meter agrees with the display. The supply holds this voltage whatever you connect, up to its limit.', 'Pět voltů na výstupu a multimetr souhlasí s displejem. Zdroj drží tohle napětí, ať připojíš cokoli, až do svého limitu.'),
  battery: labSupply(0, 0.1),
  meter: true,
  toolbox: [],
  goals: [
    { id: 'set', label: t('Set the supply to 5.00 V', 'Nastav zdroj na 5.00 V'), latch: true, met: (ctx) => Math.abs(psuSet(ctx).v - 5) < 0.005 },
    { id: 'on', label: t('Output on: 5.00 V on the display', 'Výstup zapnutý: 5.00 V na displeji'), latch: true, met: (ctx) => psu(ctx).mode === 'cv' && Math.abs(psu(ctx).v - 5) < 0.01 },
    { id: 'measured', label: t('The multimeter reads 5 V across the rails', 'Multimetr ukazuje 5 V mezi lištami'), latch: true, met: (ctx) => probesOnRails(ctx) && Math.abs((ctx.reading?.value ?? 0) - 5) < 0.05 },
  ],
  knowledge: [SUPPLY_CARD, SET_FIRST_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble;
    const set = psuSet(ctx);
    const st = psu(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (Math.abs(set.v - 5) >= 0.005) {
      const d = 5 - set.v;
      const how = Math.abs(d) >= 1 ? (d > 0 ? t('» adds a volt at a time.', '» přidává po voltu.') : t('« takes a volt at a time.', '« ubírá po voltu.')) : d > 0 ? t('› adds a tenth of a volt.', '› přidá desetinu voltu.') : t('‹ takes a tenth of a volt.', '‹ ubere desetinu voltu.');
      return { level: 'info', text: t(`The supply is set to ${vText(set.v)}. `, `Zdroj je nastavený na ${vText(set.v)}. `) + how };
    }
    if (!set.on) return { level: 'info', text: t('Set to 5.00 V, but the output is off: the display shows what you set, and nothing reaches the board. Press OUT.', 'Nastaveno 5.00 V, ale výstup je vypnutý: displej ukazuje nastavenou hodnotu a do desky nejde nic. Stiskni OUT.') };
    if (st.mode === 'cc') return { level: 'warn', text: t('CC is lit: something on the board takes more than the limit. Is there a wire straight across the rails?', 'Svítí CC: něco na desce bere víc, než je limit. Nevede drát přímo z lišty na lištu?') };
    if (ctx.meter?.mode !== 'V') return { level: 'info', text: t('5.00 V on the display. Now check it: set the multimeter’s dial to V⎓.', 'Na displeji 5.00 V. Teď to ověř: nastav přepínač multimetru na V⎓.') };
    if (!probesOnRails(ctx)) {
      const v = ctx.reading?.value ?? 0;
      if (ctx.reading?.status === 'ok' && v < -0.5) return { level: 'warn', text: t('A minus sign: the probes are the wrong way round. Red goes on the + rail, black on the − rail.', 'Znaménko minus: hroty jsou obráceně. Červený patří na lištu +, černý na lištu −.') };
      return { level: 'info', text: t('Red probe into the + rail (the red line), black probe into the − rail.', 'Červený hrot do lišty + (červená čára), černý hrot do lišty −.') };
    }
    if (done.has('measured')) return { level: 'good', text: t(`The meter reads ${ctx.reading?.text} V: the supply gives what its display says.`, `Multimetr ukazuje ${ctx.reading?.text} V: zdroj dává, co ukazuje jeho displej.`) };
    return { level: 'info', text: t(`The meter reads ${ctx.reading?.text} V.`, `Multimetr ukazuje ${ctx.reading?.text} V.`) };
  },
};

export const PSU_LIMIT: ChallengeDef = {
  id: 'psu-limit',
  title: t('The limit is a fuse', 'Limit je pojistka'),
  brief: t('No resistors today, just a red LED. Set the supply’s current limit to 10–20 mA before you press OUT, and the supply itself keeps the LED safe: it goes CC.', 'Dnes žádné rezistory, jen červená LED. Než stiskneš OUT, nastav proudový limit zdroje na 10–20 mA a LED ochrání sám zdroj: přejde do CC.'),
  success: t('No resistor, and the LED glows at exactly the limit. 5 V would burn it in an instant on a battery; the supply in CC dropped its voltage to about 2 V, all the LED needs for that current.', 'Žádný rezistor a LED svítí přesně s proudem limitu. Z baterie by ji 5 V spálilo v mžiku; zdroj v CC stáhl napětí asi na 2 V, přesně kolik LED na ten proud potřebuje.'),
  battery: labSupply(5, 1),
  toolbox: [{ kind: 'led', ledColor: 'red' }],
  goals: [
    { id: 'limit', label: t('Current limit 10–20 mA', 'Proudový limit 10–20 mA'), latch: true, met: (ctx) => psuSet(ctx).limitA >= 0.01 - 1e-9 && psuSet(ctx).limitA <= 0.02 + 1e-9 },
    { id: 'lit', label: t('The LED lit straight off the supply, the supply in CC', 'LED svítí přímo ze zdroje, zdroj v CC'), latch: true, met: (ctx) => psu(ctx).mode === 'cc' && ledAt(ctx, 'red', 0.0095, 0.0205) && !resistors(ctx.circuit).length },
  ],
  knowledge: [CV_CC_CARD, LED_CC_CARD, SUPPLY_CARD],
  hint(ctx) {
    const trouble = psuTrouble(ctx);
    if (trouble) return trouble;
    const set = psuSet(ctx);
    const st = psu(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (!leds(ctx.circuit).length) return { level: 'info', text: t('Put the red LED on the board, its + leg (the longer one) on a strip joined to the + rail, the other leg to the − rail. No resistor.', 'Dej červenou LED na desku, nožičku + (delší) na pruh spojený s lištou +, druhou nožičku na lištu −. Bez rezistoru.') };
    if (set.limitA > 0.02 + 1e-9) return { level: set.on ? 'warn' : 'info', text: set.on ? t(`The limit is ${limitText(set.limitA)}: far more than an LED can take. Switch OUT off and turn the limit down to 10–20 mA with the ‹ under the amps.`, `Limit je ${limitText(set.limitA)}: mnohem víc, než LED snese. Vypni OUT a stáhni limit na 10–20 mA tlačítkem ‹ pod ampéry.`) : t(`The limit is ${limitText(set.limitA)}: far more than an LED can take. Turn it down to 10–20 mA with the ‹ under the amps before you press OUT.`, `Limit je ${limitText(set.limitA)}: mnohem víc, než LED snese. Než stiskneš OUT, stáhni ho na 10–20 mA tlačítkem ‹ pod ampéry.`) };
    if (set.limitA < 0.01 - 1e-9) return { level: 'info', text: t(`Limit ${limitText(set.limitA)}: safe, but dim. Raise it to 10–20 mA.`, `Limit ${limitText(set.limitA)}: bezpečné, ale slabé. Zvedni ho na 10–20 mA.`) };
    if (!set.on) return { level: 'info', text: t(`Limit ${limitText(set.limitA)}, 5 V set. Now press OUT.`, `Limit ${limitText(set.limitA)}, nastaveno 5 V. Teď stiskni OUT.`) };
    if (done.has('lit')) return { level: 'good', text: t(`CC: the supply holds ${mAText(st.i)} and gives only ${vText(st.v)} of its 5 V.`, `CC: zdroj drží ${mAText(st.i)} a z nastavených 5 V dává jen ${vText(st.v)}.`) };
    if (st.mode === 'cv') return { level: 'info', text: t(`CV, ${mAText(st.i)}: nothing takes the current yet. Is the LED’s + leg towards the + rail, and are both legs joined to the rails?`, `CV, ${mAText(st.i)}: zatím nic proud nebere. Je nožička + LED směrem k liště + a jsou obě nožičky spojené s lištami?`) };
    return { level: 'info', text: t(`CC at ${mAText(st.i)}, ${vText(st.v)}. Is something else on the board besides the LED?`, `CC při ${mAText(st.i)}, ${vText(st.v)}. Není na desce kromě LED ještě něco?`) };
  },
};

export const PSU_SHORT: ChallengeDef = {
  id: 'psu-short',
  title: t('Short it on purpose', 'Zkrat schválně'),
  brief: t('The LED glows from 9 V through 470 Ω, limit 100 mA. Now do what you must never do to a battery: a wire straight from the + rail to the − rail. Watch the displays. Then take the wire away again.', 'LED svítí z 9 V přes 470 Ω, limit 100 mA. Teď udělej, co se baterii nikdy dělat nesmí: drát přímo z lišty + na lištu −. Sleduj displeje. Pak drát zase vyndej.'),
  success: t('Shorted, the supply gave its 100 mA at 0 V and waited, in CC. A battery would have pushed amps through that wire and got hot. Wire away, and it is back at 9 V in CV as if nothing happened.', 'Při zkratu dal zdroj svých 100 mA při 0 V a čekal, v CC. Baterie by tím drátem tlačila ampéry a hřála se. Drát pryč a je zpátky na 9 V v CV, jako by se nic nestalo.'),
  battery: labSupply(9, 0.1, true),
  initial: ledLoop(true),
  toolbox: [],
  goals: [
    { id: 'short', label: t('A wire across the rails: CC, 0 V, the LED dark', 'Drát mezi lištami: CC, 0 V, LED zhasne'), latch: true, met: (ctx) => psu(ctx).mode === 'cc' && psu(ctx).v < 0.05 && !ledLit(ctx) },
    { id: 'back', label: t('Wire away: back in CV at 9 V, the LED lit', 'Drát pryč: zpátky v CV na 9 V, LED svítí'), latch: true, met: (ctx) => Boolean(ctx.latched?.has('short')) && psu(ctx).mode === 'cv' && Math.abs(psu(ctx).v - 9) < 0.05 && ledLit(ctx) },
  ],
  knowledge: [CV_CC_CARD, SUPPLY_CARD],
  hint(ctx) {
    const trouble = psuTrouble(ctx);
    if (trouble) return trouble;
    const set = psuSet(ctx);
    const st = psu(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (!set.on) return { level: 'info', text: t('The output is off. Press OUT.', 'Výstup je vypnutý. Stiskni OUT.') };
    if (Math.abs(set.v - 9) >= 0.005) return { level: 'info', text: t(`Set the supply back to 9.00 V (now ${vText(set.v)}).`, `Nastav zdroj zpátky na 9.00 V (teď ${vText(set.v)}).`) };
    if (done.has('back')) return { level: 'good', text: t(`CV at ${vText(st.v)}, ${mAText(st.i)}: the LED’s share again.`, `CV na ${vText(st.v)}, ${mAText(st.i)}: zase jen podíl LED.`) };
    if (st.mode === 'cc') {
      if (st.v < 0.05) return { level: 'good', text: t(`CC: ${mAText(st.i)} at ${vText(st.v)}. All the current takes the wire, none is left for the LED, and nothing gets hot. Now take the wire away.`, `CC: ${mAText(st.i)} při ${vText(st.v)}. Všechen proud jde drátem, na LED nezbude nic a nic se nehřeje. Teď drát vyndej.`) };
      return { level: 'info', text: t(`CC at ${vText(st.v)}: something takes more than ${limitText(set.limitA)}, but it is not a dead short.`, `CC při ${vText(st.v)}: něco bere víc než ${limitText(set.limitA)}, ale není to úplný zkrat.`) };
    }
    if (done.has('short')) return { level: 'info', text: t('Now take the shorting wire away (select it, then Delete).', 'Teď zkratovací drát vyndej (vyber ho a stiskni Delete).') };
    return { level: 'info', text: t(`CV at ${vText(st.v)}, ${mAText(st.i)} into the LED. Draw a wire from a hole in the + rail straight to a hole in the − rail.`, `CV na ${vText(st.v)}, ${mAText(st.i)} do LED. Natáhni drát z otvoru v liště + přímo do otvoru v liště −.`) };
  },
};

export const PSU_KNEE: ChallengeDef = {
  id: 'psu-knee',
  title: t('Find the knee by hand', 'Najdi koleno ručně'),
  brief: t('Limit 30 mA, output on at 0 V. Put an LED straight on the rails and turn the voltage up a tenth at a time until it glows at 5–20 mA while the supply is still in CV. Do it for the red LED and for the green one: where does each start?', 'Limit 30 mA, výstup zapnutý na 0 V. Dej LED přímo na lišty a zvyšuj napětí po desetinách, dokud nesvítí s 5–20 mA a zdroj je přitom pořád v CV. Udělej to pro červenou a pro zelenou LED: kde která začíná?'),
  success: t('Red wakes at about 2 V, green at about 2.9 V, and a tenth of a volt takes each from a glimmer to too much. That is the knee, found by hand: a point at a time, the way the curve tracer draws it in one sweep.', 'Červená se probudí asi při 2 V, zelená asi při 2.9 V a desetina voltu vezme každou od záblesku po příliš mnoho. To je koleno nalezené ručně: bod po bodu, tak jak ho charakterograf nakreslí jedním přejetím.'),
  battery: labSupply(0, 0.03, true),
  toolbox: [{ kind: 'led', ledColor: 'red' }, { kind: 'led', ledColor: 'green' }],
  goals: [
    { id: 'red', label: t('The red LED at 5–20 mA, the supply in CV', 'Červená LED při 5–20 mA, zdroj v CV'), latch: true, met: (ctx) => psu(ctx).mode === 'cv' && ledAt(ctx, 'red', 0.005, 0.02) && !resistors(ctx.circuit).length },
    { id: 'green', label: t('The green LED at 5–20 mA, the supply in CV', 'Zelená LED při 5–20 mA, zdroj v CV'), latch: true, met: (ctx) => psu(ctx).mode === 'cv' && ledAt(ctx, 'green', 0.005, 0.02) && !resistors(ctx.circuit).length },
  ],
  knowledge: [LED_KNEE_CARD, CV_CC_CARD, SUPPLY_CARD],
  hint(ctx) {
    const trouble = psuTrouble(ctx);
    if (trouble) return trouble;
    const set = psuSet(ctx);
    const st = psu(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (done.has('red') && done.has('green')) return { level: 'good', text: t('Both knees found.', 'Obě kolena nalezena.') };
    if (!leds(ctx.circuit).length) return { level: 'info', text: t(`Put the ${done.has('red') ? 'green' : 'red'} LED straight on the rails: + leg (the longer one) to +, the other to −.`, `Dej ${done.has('red') ? 'zelenou' : 'červenou'} LED přímo na lišty: nožičku + (delší) na +, druhou na −.`) };
    if (!set.on) return { level: 'info', text: t('The output is off. Press OUT.', 'Výstup je vypnutý. Stiskni OUT.') };
    if (set.limitA > 0.03 + 1e-9) return { level: 'warn', text: t(`Limit ${limitText(set.limitA)}: too much for an LED if you overshoot. Keep it at 30 mA or less.`, `Limit ${limitText(set.limitA)}: moc na LED, kdybys to přetáhl. Nech ho na 30 mA nebo méně.`) };
    if (st.mode === 'cc') return { level: 'info', text: t(`CC: the LED wants more than the limit at ${vText(set.v)}, so the supply holds ${mAText(st.i)} and gives only ${vText(st.v)}. One tenth back down with ‹.`, `CC: LED chce při ${vText(set.v)} víc než limit, takže zdroj drží ${mAText(st.i)} a dává jen ${vText(st.v)}. O desetinu zpátky tlačítkem ‹.`) };
    if (st.i < 0.005) return { level: 'info', text: `${vText(st.v)}: ${mAText(st.i)}. ` + (st.v < 1.5 ? t('Below the knee nothing flows. Turn it up: » a volt, › a tenth.', 'Pod kolenem neteče nic. Přidej: » o volt, › o desetinu.') : t('Almost there: › a tenth at a time.', 'Skoro tam: › po desetinách.')) };
    if (st.i > 0.02) return { level: 'info', text: t(`${vText(st.v)}: ${mAText(st.i)}, a little too much. One tenth down.`, `${vText(st.v)}: ${mAText(st.i)}, trochu moc. O desetinu dolů.`) };
    return { level: 'good', text: `${vText(st.v)}: ${mAText(st.i)}. ` + (!done.has('red') ? t('Is it the red one?', 'Je to ta červená?') : t('Now swap it for the green one and start low again.', 'Teď ji vyměň za zelenou a začni zase odspodu.')) };
  },
};

export const PSU_LAMP: ChallengeDef = {
  id: 'psu-lamp',
  title: t('Not enough to light', 'Na rozsvícení málo'),
  brief: t('A 6 V 50 mA bulb, the supply at 6 V with a 20 mA limit. Connect the bulb and read the displays: why does it stay dark? Then raise the limit until the bulb gets its full 6 V, but keep the limit at 100 mA or less.', 'Žárovka 6 V 50 mA, zdroj na 6 V s limitem 20 mA. Připoj žárovku a přečti displeje: proč zůstane tmavá? Pak zvyšuj limit, dokud žárovka nedostane plných 6 V, ale limit nech nejvýš na 100 mA.'),
  success: t('At 20 mA the supply could not give 6 V: CC, barely a volt. Past 50 mA it gives everything the bulb wants and goes back to CV. A limit just above what the circuit needs: full power, and still a safety net.', 'Při 20 mA nemohl zdroj dát 6 V: CC, sotva volt. Nad 50 mA dá všechno, co žárovka chce, a vrátí se do CV. Limit kousek nad tím, co obvod potřebuje: plný výkon, a přitom pořád záchranná síť.'),
  battery: labSupply(6, 0.02, true),
  toolbox: [{ kind: 'lamp' }],
  goals: [
    { id: 'held', label: t('The bulb on 20 mA: CC, the voltage drops', 'Žárovka na 20 mA: CC, napětí spadne'), latch: true, met: (ctx) => bulbs(ctx.circuit).length > 0 && psu(ctx).mode === 'cc' && psu(ctx).v < 5 && psu(ctx).v > 0.3 },
    { id: 'full', label: t('The bulb at 6 V in CV, limit 100 mA at most', 'Žárovka na 6 V v CV, limit nejvýš 100 mA'), latch: true, met: (ctx) => bulbs(ctx.circuit).some((p) => (ctx.sim.lamps.get(p.id)?.i ?? 0) > 0.045) && psu(ctx).mode === 'cv' && Math.abs(psu(ctx).v - 6) < 0.05 && psuSet(ctx).limitA <= 0.1 + 1e-9 },
  ],
  knowledge: [LAMP_CC_CARD, CV_CC_CARD, SUPPLY_CARD],
  hint(ctx) {
    const trouble = psuTrouble(ctx);
    if (trouble) return trouble;
    const set = psuSet(ctx);
    const st = psu(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (!bulbs(ctx.circuit).length) return { level: 'info', text: t('Put the bulb on the board, one leg on a strip joined to the + rail, the other to the − rail.', 'Dej žárovku na desku, jednu nožičku na pruh spojený s lištou +, druhou s lištou −.') };
    if (!set.on) return { level: 'info', text: t('The output is off. Press OUT.', 'Výstup je vypnutý. Stiskni OUT.') };
    if (Math.abs(set.v - 6) >= 0.005) return { level: 'info', text: t(`Keep the supply set to 6.00 V (now ${vText(set.v)}).`, `Nech zdroj nastavený na 6.00 V (teď ${vText(set.v)}).`) };
    if (done.has('full')) return { level: 'good', text: t(`CV at ${vText(st.v)}, the bulb takes ${mAText(st.i)} of the ${limitText(set.limitA)} allowed.`, `CV na ${vText(st.v)}, žárovka bere ${mAText(st.i)} z povolených ${limitText(set.limitA)}.`) };
    if (st.mode === 'cc') return { level: 'info', text: t(`CC: the supply holds ${mAText(st.i)}, and for that the bulb needs only ${vText(st.v)}. `, `CC: zdroj drží ${mAText(st.i)} a na to žárovce stačí jen ${vText(st.v)}. `) + (done.has('held') ? t('Raise the limit with the › under the amps.', 'Zvedni limit tlačítkem › pod ampéry.') : '') };
    if (set.limitA > 0.1 + 1e-9) return { level: 'warn', text: t(`Bright, but the limit is ${limitText(set.limitA)}: no safety net left. Bring it down to 100 mA or less; the bulb only needs 50 mA.`, `Svítí, ale limit je ${limitText(set.limitA)}: žádná záchranná síť. Stáhni ho na 100 mA nebo méně; žárovka potřebuje jen 50 mA.`) };
    if (!done.has('held')) return { level: 'info', text: t('Lit already: first see it held back. Turn the limit down to 20 mA and watch the volts.', 'Už svítí: nejdřív ji uviď přidušenou. Stáhni limit na 20 mA a sleduj volty.') };
    return { level: 'info', text: t(`CV at ${vText(st.v)}, ${mAText(st.i)}.`, `CV na ${vText(st.v)}, ${mAText(st.i)}.`) };
  },
};

export const CHALLENGES: Record<string, ChallengeDef> = Object.fromEntries(
  [
    PSU_SET,
    PSU_LIMIT,
    PSU_SHORT,
    PSU_KNEE,
    PSU_LAMP,
    VA_LINE,
    VA_KNEE,
    VA_ADD,
    LP_CURVE,
    LP_PAIR,
    LL_MEET,
    LL_PICK,
    RG_FIVE,
    RG_DROPOUT,
    RG_MAINS,
    ADJ_SET,
    ADJ_KNOB,
    HEAT_SINK,
    HEAT_WATTS,
    FIRST_LIGHT,
    MEASURE_BATTERY,
    VD_HALF,
    VD_FIVE,
    VD_POT,
    LS_DARK,
    LS_DUSK,
    LD_SAG,
    LD_STIFF,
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
    CT_BROKEN_WIRE,
    CT_HIDDEN_SHORT,
    RGB_WHITE,
    RGB_MIX,
    LC_RAINBOW,
    LC_TRAFFIC,
    RL_CLICK,
    RL_LATCH,
    KC_NODE,
    KC_LOOP,
    TR_SWITCH,
    TR_BASE,
    TR_GAIN,
    TR_NOT,
    SL_NOT,
    SL_NAND,
    SL_COMBO,
    LG_AND,
    LG_OR,
    LG_NAND,
    LG_NOR,
    FF_LATCH,
    FF_ALARM,
    NT_BLINK,
    NT_ONESHOT,
    PW_HEAT,
    PW_SHARE,
    ES_BUILD,
    ES_LED,
    CO_CHOOSE,
    CO_STAIRS,
    DI_ONEWAY,
    DI_DROP,
    DI_STEERING,
    DI_STACK,
    DL_AND,
    RE_HALFWAVE,
    RE_SMOOTH,
    RE_LOAD,
    BS_FIVE,
    ZN_REG,
    ZN_LOAD,
    BR_FULL,
    BR_POLARITY,
    FB_KICK,
    MD_DRIVE,
    MD_KICK,
    PNP_SWITCH,
    PNP_VOLTS,
    PNP_PAIR,
    HS_MOTOR,
    PP_SWING,
    CM_COPY,
    FET_SWITCH,
    FET_THRESHOLD,
    FET_HIGH,
    LV_PIN,
    HB_SPIN,
    JF_ON,
    JF_STEADY,
    RLC_STORE,
    RLC_FADE,
    RLC_TAU,
    CT_RATING,
    SMD_THREE,
    SMD_FOUR,
    CL_DC,
    CL_BOOST,
    OSC_FIRST,
    OSC_KNOBS,
    OSC_MEASURE,
    FI_LOWPASS,
    FI_CUTOFF,
    FI_HIGHPASS,
    FI_RL,
    BD_SWEEP,
    RS_PEAK,
    TF_DOWN,
    TF_UP,
    TF_PHASE,
    TF_DC,
    TN_PICK,
    TN_CHAIN,
    IS_OHMS,
    ...MCU_LEVELS,
  ].map((c) => [c.id, c]),
);
