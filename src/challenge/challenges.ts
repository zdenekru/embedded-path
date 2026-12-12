import { csPlural, t } from '../i18n';
// csPlural and t: used once the texts below are translated.
export { csPlural as _csPluralForTranslation, t as _tForTranslation };
import { stripOf, type HoleId } from '../circuit/breadboard';
import type { ScopeCapture } from '../views/meterDraw';
import { cursorReadout, hzText, scopeView, timeText, voltText, type ScopeSettings, type ScopeView } from '../sim/scope';
import { probeHole, type MeterState } from '../circuit/meter';
import { npnPins, potPins, rgbPins, timerPins } from '../circuit/rules';
import type { Battery, Circuit, LedColor, LightLevel, Part, RegModel } from '../circuit/types';
import { AC_SAMPLES, LAMP, LDR_OHMS, LED_MODEL, REG_MODELS, regRoles, simulate, type MeterReading, type SimResult, type TransistorState } from '../sim/analyze';
import { formatAmps, formatOhms, formatWatts } from '../ui/format';
import { TARGET_TOL, crossing, currentAt, straight, through, voltsAt, type TracerRange, type TracerTarget, type TracerView } from '../sim/tracer';

export type ToolItem =
  | { kind: 'resistor'; ohms: number; unmarked?: string; smd?: boolean }
  | { kind: 'led'; ledColor?: LedColor }
  | { kind: 'rgb' }
  | { kind: 'relay' }
  | { kind: 'npn' }
  | { kind: 'timer' }
  | { kind: 'switch' }
  | { kind: 'spdt' }
  | { kind: 'button' }
  | { kind: 'diode' }
  | { kind: 'zener' }
  | { kind: 'capacitor'; uf: number; ratedV?: number }
  | { kind: 'inductor' }
  | { kind: 'pot'; ohms: number }
  | { kind: 'ldr' }
  | { kind: 'lamp' }
  | { kind: 'reg'; model: RegModel };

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
  /** The bench scope (knobs, trigger, cursors) even before it is earned (see BENCH_SCOPE_FROM). */
  benchScope?: boolean;
  /** How the bench scope's knobs start. */
  scopeStart?: Partial<ScopeSettings>;
  /** A heatsink is at hand: a selected regulator gets a button to screw it on or off. */
  heatsink?: boolean;
  /** The player may swap the source's leads (a button in the top bar of the board). */
  reversible?: boolean;
  toolbox: ToolItem[];
  goals: Goal[];
  knowledge: KnowledgeCard[];
  hint(ctx: GoalCtx): Hint;
}

export const BATTERY: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };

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
function circuitHint(ctx: GoalCtx): Hint {
  const { sim, circuit: c } = ctx;
  const all = leds(c);
  if (sim.short) {
    return { level: 'bad', text: t('Short circuit! Current runs from + to − with nothing to limit it, and the battery is heating up. Remove the part or wire causing it.', 'Zkrat! Proud teče z + do − a nic ho neomezuje, baterie se zahřívá. Odstraň součástku nebo drát, který ho způsobuje.') };
  }
  if (sim.newlyBurnt.length > 0) {
    const part = c.parts.find((p) => p.id === sim.newlyBurnt[0]);
    if (part?.kind === 'resistor') return { level: 'bad', text: t(`Pfff! ${part.label} burned out: far more than its ¼ W went through it. Remove it.`, `Pfff! ${part.label} se spálil: prošlo jím mnohem víc než jeho ¼ W. Odstraň ho.`) };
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
    if (!led || !res || !ledLit(ctx)) return { level: 'warn', text: t('The LED circuit is not working any more. Press Reset to rebuild it.', 'Obvod s LED už nefunguje. Stiskni Reset a postaví se znovu.') };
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
      return { level: 'warn', text: t('Something burned out in this attempt. Press Reset to start fresh, and measure before you build.', 'V tomto pokusu se něco spálilo. Stiskni Reset, začni znovu a před stavěním měř.') };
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
function troubleHint(ctx: GoalCtx): Hint | null {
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
      return { level: 'warn', text: t('The broken wire is gone before the meter found it. Press Reset and find it by measuring: across the broken wire the meter shows OL.', 'Přerušený drát zmizel dřív, než ho multimetr našel. Stiskni Reset a najdi ho měřením: na přerušeném drátu ukáže multimetr OL.') };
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
      return { level: 'warn', text: t('That wire was innocent. Press Reset and remove only the wire that causes the short.', 'Ten drát byl nevinný. Stiskni Reset a odstraň jen drát, který způsobuje zkrat.') };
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
  if (missing.length > 1) return { level: 'warn', text: t(`Take out one jumper at a time, so only one gap needs the meter. Put ${missing.slice(1).map((s) => s.name).join(', ')} back (or press Reset).`, `Vyndávej vždy jen jednu propojku, ať multimetr přemosťuje jen jednu mezeru. Vrať ${missing.slice(1).map((s) => s.name).join(', ')} zpátky (nebo stiskni Reset).`) };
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
    if (!ledLit(ctx)) return { level: 'warn', text: t('The loop is broken. Press Reset to rebuild it.', 'Smyčka je přerušená. Stiskni Reset a postaví se znovu.') };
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
  title: 'The NPN transistor',
  wiki: 'Bipolar_junction_transistor',
  html: '<p>Three pins: <b>collector</b>, <b>base</b>, <b>emitter</b>. A small current into the base lets a current about <b>150 times</b> bigger flow from collector to emitter.</p><p class="formula">I<sub>C</sub> ≈ β · I<sub>B</sub></p><p>No base current: no collector current. The transistor is a valve worked by a trickle.</p>',
};
const NPN_PINS_CARD: KnowledgeCard = {
  title: 'Which pin is which',
  wiki: 'TO-92',
  html: '<p>This one is a 2N3904 in a TO-92 case. With the <b>flat face towards you</b>, the pins are <b>E B C</b>, left to right.</p><p>The load (LED and its resistor) goes between + and the <b>collector</b>; the <b>emitter</b> goes to −. Turned around, it barely works: select it and press <b>Flip</b>.</p>',
};
const BASE_R_CARD: KnowledgeCard = {
  title: 'Always a base resistor',
  wiki: 'Bipolar_junction_transistor#Saturation',
  html: '<p>Base to emitter is a diode: about <b>0.7 V</b>, then the current shoots up. A resistor sets the base current:</p><p class="formula">I<sub>B</sub> = (9 V − 0.7 V) / R<sub>B</sub></p><p>10 kΩ gives 0.83 mA: plenty to switch 15 mA. Straight on the battery, the transistor burns out.</p>',
};
const SATURATION_CARD: KnowledgeCard = {
  title: 'Switch or amplifier',
  wiki: 'Bipolar_junction_transistor#Regions_of_operation',
  html: '<p><b>Active</b>: I<sub>C</sub> = β · I<sub>B</sub>, a bit more base current gives more collector current. That is an amplifier.</p><p><b>Saturated</b>: so much base current that the load gets all it can; C to E is nearly a wire (under 0.3 V). That is a switch, fully on.</p>',
};

/** Shared transistor feedback: burnt, missing, backwards, LED lit some other way. */
function npnHint(ctx: GoalCtx): Hint | null {
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  const q = transistors(ctx.circuit)[0];
  if (!q) return { level: 'info', text: 'Put the transistor on the board. With the flat face towards you its pins are E, B, C.' };
  const t = tState(ctx, q);
  if (!npnPins(q.legs)) return null;
  if (t?.region === 'reversed') return { level: 'warn', text: `${q.label} is in backwards: emitter and collector are swapped, and it works only feebly that way. Select it and press Flip.` };
  if (ledLit(ctx) && (t?.ic ?? 0) < LED_MODEL.litA * 0.9) {
    return { level: 'warn', text: 'The LED is lit, but its current does not go through the transistor. Wire + → resistor → LED → collector (C); emitter (E) → −.' };
  }
  return null;
}

export const TR_SWITCH: ChallengeDef = {
  id: 'tr-switch',
  title: 'A tiny current',
  brief: 'Let the transistor switch the LED. The LED’s current flows from + through its resistor into the collector, out of the emitter to −. The push button feeds the base through 10 kΩ: a trickle under 1 mA.',
  intro: {
    kicker: 'New hex',
    headline: 'Transistors',
    body: 'The transistor is the invention behind every chip: a valve for current, opened by a much smaller current. Here it lets a feeble push-button signal switch a whole LED, and later a motor, a relay or a speaker.',
    tools: ['NPN transistor (2N3904)', 'Resistors: 100 Ω to 1 MΩ'],
    knowledge: ['Collector, base, emitter', 'Current gain β', 'Base resistor', 'Switch or amplifier'],
  },
  success: 'Under a milliamp into the base switches over ten into the collector. A microcontroller pin can give only a little current: this is how it drives anything bigger.',
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'through', label: 'The LED’s current flows through the transistor', latch: true, met: ledThroughTransistor },
    {
      id: 'tiny',
      label: 'Under 1 mA into the base switches over 10 mA',
      latch: true,
      met: (ctx) => ledSafe(ctx) && transistors(ctx.circuit).some((q) => { const t = tState(ctx, q); return Boolean(t && t.ib > 1e-6 && t.ib < 0.001 && t.ic > 0.01); }),
    },
    {
      id: 'control',
      label: 'LED lit only while the button is held',
      met: (ctx) => transistors(ctx.circuit).length > 0 && controls(ctx.circuit).every((p) => p.kind === 'button') && obeys(ctx, (s) => s.every(Boolean)),
    },
    noBurnt,
  ],
  knowledge: [NPN_CARD, NPN_PINS_CARD, BASE_R_CARD, BUTTON_CARD],
  hint(ctx) {
    const h = npnHint(ctx);
    if (h) return h;
    const q = transistors(ctx.circuit)[0];
    const t = tState(ctx, q)!;
    if (buttonsHeld(ctx.circuit)) {
      if (t.ib < 1e-6) return { level: 'info', text: 'The button is held, but no current reaches the base. Wire + → button → 10 kΩ → base (B, the middle pin).' };
      if (t.ib >= 0.001) return { level: 'warn', text: `${formatAmps(t.ib)} into the base: more than needed. Use the 10 kΩ for the base, the 470 Ω for the LED.` };
      if (ledSafe(ctx)) return { level: 'good', text: `${formatAmps(t.ib)} into the base switches ${formatAmps(t.ic)} through the LED: ${Math.round(t.ic / t.ib)} times as much.` };
      if (t.ic < LED_MODEL.litA) return { level: 'info', text: 'Base current flows, but the collector has nothing to pull: + → 470 Ω → LED (+ leg first) → collector (C), emitter (E) → −.' };
      return circuitHint(ctx);
    }
    if (ledThroughTransistor(ctx)) return { level: 'warn', text: 'The LED is on without the button: the base gets current some other way. Only the button should feed it.' };
    return { level: 'info', text: 'Build + → 470 Ω → LED → C and E → −, then + → button → 10 kΩ → B. Hold the button to test.' };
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
  title: 'Mind the base',
  brief: 'The LED side is built: + → R1 → D1 → collector, emitter → −. Feed the base (column 11) from + through one of the resistors so the transistor is fully on, saturated, without burning it.',
  success: '10 kΩ: about 0.8 mA into the base, far more than the 0.1 mA the LED strictly needs. The extra makes sure the transistor is fully on, and C–E drops under 0.3 V.',
  battery: BATTERY,
  initial: TR_BASE_FIXED,
  toolbox: [{ kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 100000 }, { kind: 'resistor', ohms: 1000000 }],
  goals: [
    { id: 'full', label: 'Fully on: saturated, under 0.3 V from C to E', met: (ctx) => ledSafe(ctx) && transistors(ctx.circuit).some((q) => tState(ctx, q)?.region === 'saturated') },
    { id: 'base', label: 'Base current under 5 mA', met: (ctx) => transistors(ctx.circuit).some((q) => { const t = tState(ctx, q); return Boolean(t && t.ib > 1e-6 && t.ib < 0.005); }) },
    { id: 'noburn', label: 'Nothing burned out in this attempt', met: (ctx) => ctx.burntCount === 0 },
  ],
  knowledge: [BASE_R_CARD, SATURATION_CARD, NPN_CARD],
  hint(ctx) {
    if (ctx.burntCount > 0 && !ctx.sim.newlyBurnt.length) return { level: 'warn', text: 'The transistor burned out in this attempt. Press Reset for a fresh one, and work out the base current first: (9 − 0.7) V / R.' };
    const h = npnHint(ctx);
    if (h) return h;
    const t = tState(ctx, transistors(ctx.circuit)[0])!;
    if (t.ib < 1e-6) return { level: 'info', text: 'No base current yet. Put a resistor from the + rail to column 11 (the base), or wire + to a strip and the resistor from there.' };
    const vce = t.vce.toFixed(2);
    if (t.region === 'saturated') return { level: 'good', text: `${formatAmps(t.ib)} into the base: saturated, only ${vce} V from C to E. Fully on.` };
    if (t.ic < 0.005) return { level: 'info', text: `Only ${formatAmps(t.ib)} into the base, × 150 = ${formatAmps(t.ic)}: the LED barely glows. Use a much smaller base resistor.` };
    return {
      level: 'info',
      text: `${formatAmps(t.ib)} into the base gives ${formatAmps(t.ic)}, but C–E still takes ${vce} V: the transistor is amplifying, not fully on. A bit more base current.`,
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
  title: 'Measure the gain',
  brief:
    'The base gets its current through 220 kΩ: little enough that the transistor is not saturated. Measure the base current (in W3) and the collector current (in W2, the jumper into the collector). How many times bigger is it? Then check the emitter (W1): what comes out there?',
  success:
    'Ic ÷ Ib ≈ 150: the transistor’s current gain, β (h_FE on a datasheet; every 2N3904 differs a little). And the emitter carries both: Ie = Ic + Ib. Kirchhoff’s current law holds inside a transistor too.',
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
    { id: 'ib', label: 'Base current, in W3', latch: true, met: (ctx) => meterReplaces(ctx, TR_GAIN_WIRES.base, 1e-6) },
    { id: 'ic', label: 'Collector current, in W2', latch: true, met: (ctx) => meterReplaces(ctx, TR_GAIN_WIRES.coll, 0.001) },
    { id: 'ie', label: 'Emitter current, in W1', latch: true, met: (ctx) => meterReplaces(ctx, TR_GAIN_WIRES.emitter, 0.001) },
  ],
  knowledge: [NPN_CARD, JUMPER_METER_CARD, NPN_PINS_CARD, SATURATION_CARD],
  hint(ctx) {
    const t = designed(TR_GAIN).transistors.get('q1')!;
    const l = ctx.latched ?? new Set<string>();
    if (!l.has('ic') && meterReplaces(ctx, TR_GAIN_WIRES.supply, 0.001)) {
      return {
        level: 'info',
        text: `${ctx.reading!.text} ${ctx.reading!.unit} in W4: right, it is the same current, since + → R1 → LED → collector is one series loop. But measure it where it enters the transistor: put W4 back and take out W2.`,
      };
    }
    const h = jumperMeterHint(ctx, [
      { id: 'w3', holes: TR_GAIN_WIRES.base, name: 'W3 (base)', goal: 'ib' },
      { id: 'w2', holes: TR_GAIN_WIRES.coll, name: 'W2 (collector)', goal: 'ic' },
      { id: 'w1', holes: TR_GAIN_WIRES.emitter, name: 'W1 (emitter)', goal: 'ie' },
      { id: 'w4', holes: TR_GAIN_WIRES.supply, name: 'W4 (supply)', goal: 'ic' },
    ]);
    if (h && h.level === 'good' && meterReplaces(ctx, TR_GAIN_WIRES.emitter, 0.001)) {
      return { level: 'good', text: `W1 (emitter): ${ctx.reading!.text} ${ctx.reading!.unit}, a touch more than the collector: the base current comes out here too.` };
    }
    if (l.has('ib') && l.has('ic') && (!h || h.level !== 'good')) {
      // Spell out the units: the two readings are in µA and mA.
      const gain = `${formatAmps(t.ic)} ÷ ${formatAmps(t.ib)} = ${(t.ic * 1e6).toFixed(0)} µA ÷ ${(t.ib * 1e6).toFixed(1)} µA ≈ ${Math.round(t.ic / t.ib)}: the gain β.`;
      if (!l.has('ie')) return { level: 'good', text: `${gain} Last one: the emitter wire W1.` };
      return { level: 'good', text: `${gain} The emitter carries ${formatAmps(t.ic + t.ib)}: Ic + Ib.` };
    }
    return h ?? { level: 'info', text: 'Measure W3 (base), W2 (collector) and W1 (emitter), one at a time.' };
  },
};

export const TR_NOT: ChallengeDef = {
  id: 'tr-not',
  title: 'Upside down',
  brief: 'Make the LED shine while the button is up, and go out while it is pressed. The transistor still switches the LED. Hint: the button can steal the base current.',
  success: 'Pressing the button pulls the base to −, so the transistor turns off. Out is the opposite of in: a NOT gate, the simplest piece of logic.',
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'through', label: 'The LED’s current flows through the transistor', latch: true, met: ledThroughTransistor },
    {
      id: 'not',
      label: 'LED on while the button is up, off while pressed',
      met: (ctx) => transistors(ctx.circuit).length > 0 && controls(ctx.circuit).length === 1 && controls(ctx.circuit)[0].kind === 'button' && obeys(ctx, (s) => !s[0]),
    },
    { id: 'noshort', label: 'No short circuit when pressed', met: (ctx) => controls(ctx.circuit).length > 0 && !shortWhenPressed(ctx) },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'Stealing the base current',
      wiki: 'Inverter_(logic_gate)',
      html: '<p>Feed the base from + through 10 kΩ: the transistor is on. Put the button from the <b>base to −</b>: pressed, it gives the base current an easier way out, and the transistor turns off.</p><p>The 10 kΩ keeps the button from shorting + to −.</p>',
    },
    NPN_CARD,
    BASE_R_CARD,
  ],
  hint(ctx) {
    const h = npnHint(ctx);
    if (h) return h;
    if (controls(ctx.circuit).length > 0 && shortWhenPressed(ctx)) return { level: 'warn', text: 'Pressing the button would short + to −. Keep the 10 kΩ between + and the base, and the button between the base and −.' };
    const t = tState(ctx, transistors(ctx.circuit)[0])!;
    if (buttonsHeld(ctx.circuit)) {
      if (ledLit(ctx)) return { level: 'info', text: 'Pressed, and the LED is still on. Pressing must pull the base to −: put the button between the base and the − rail.' };
      return { level: 'good', text: 'Pressed: the base current goes through the button instead, so the LED is off. Let go to check that it comes back.' };
    }
    if (ledThroughTransistor(ctx)) return { level: 'good', text: `Button up: ${formatAmps(t.ib)} into the base, LED on. Now press the button.` };
    if (t.ib < 1e-6) return { level: 'info', text: 'With the button up, the base needs current: + → 10 kΩ → B. And the LED: + → 470 Ω → LED → C, E → −.' };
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
  return gateTable(ctx).every((r) => r.lit === rule(r.inputs[0], r.inputs[1]) && r.inputA < SIGNAL_MAX_A);
}

const bit = (x: boolean): string => (x ? '1' : '0');

/** Shared feedback: parts missing, a switch doing the transistors' job, then the first wrong row of the table. */
function gateHint(ctx: GoalCtx, name: string, rule: (a: boolean, b: boolean) => boolean, recipe: string): Hint {
  const h = troubleHint(ctx);
  if (h) return h;
  const nq = transistors(ctx.circuit).length;
  const ins = gateInputs(ctx.circuit);
  if (nq < 2) return { level: 'info', text: `${nq ? 'One transistor so far: a gate with two inputs needs two.' : 'Put two transistors on the board, one per input.'} ${recipe}` };
  if (ins.length !== 2 || controls(ctx.circuit).length !== 2) return { level: 'info', text: 'Use exactly two slide switches as the inputs: A is the first, B the second. Each feeds one base from + through 10 kΩ.' };
  if (!leds(ctx.circuit).length) return { level: 'info', text: `Now the LED, the gate’s output. ${recipe}` };
  const table = gateTable(ctx);
  const [a, b] = ins.map((p) => p.label);
  const heavy = table.find((r) => r.inputA >= SIGNAL_MAX_A);
  if (heavy) return { level: 'warn', text: `A switch carries ${formatAmps(heavy.inputA)}: it is switching the LED itself. The inputs may only feed the bases, through 10 kΩ; the transistors do the switching.` };
  const shown = table.map((r) => `${bit(r.inputs[0])}${bit(r.inputs[1])}→${bit(r.lit)}`).join('  ');
  const wrong = table.find((r) => r.lit !== rule(r.inputs[0], r.inputs[1]));
  if (!wrong) return { level: 'good', text: `${name}, every row right: ${shown} (${a} ${b} → LED).` };
  const state = (on: boolean): string => (on ? 'on' : 'off');
  return {
    level: 'info',
    text: `${a} ${state(wrong.inputs[0])}, ${b} ${state(wrong.inputs[1])}: the LED is ${wrong.lit ? 'lit' : 'dark'}, but ${name} wants it ${wrong.lit ? 'dark' : 'lit'}. Your table: ${shown}. ${recipe}`,
  };
}

const GATE_TOOLS: ToolItem[] = [{ kind: 'npn' }, { kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }];

const TRUTH_TABLE_CARD: KnowledgeCard = {
  title: 'Truth table',
  wiki: 'Truth_table',
  html: '<p>A gate is described completely by what it does for <b>every</b> combination of its inputs. 1 means on (switch closed, LED lit), 0 off. Two inputs: four rows.</p><p class="formula">A B → out</p><p>The hint shows your circuit’s table, tested row by row.</p>',
};
const RTL_CARD: KnowledgeCard = {
  title: 'Transistors as logic',
  wiki: 'Resistor–transistor_logic',
  html: '<p>Each input feeds one transistor’s base through <b>10 kΩ</b>: a switch that is on turns its transistor on. The inputs carry only a trickle; the transistors switch the LED.</p><p>Early computers were built from exactly this: <b>resistor–transistor logic</b> (RTL).</p>',
};
const GATE_AND_CARD: KnowledgeCard = {
  title: 'AND: one after the other',
  wiki: 'AND_gate',
  html: '<p>Stack the two transistors: the LED’s current goes into Q2’s collector, out of its emitter into Q1’s collector, and out of Q1’s emitter to −. It can pass only when <b>both</b> are on.</p><p class="formula">out = A · B</p>',
};
const GATE_OR_CARD: KnowledgeCard = {
  title: 'OR: side by side',
  wiki: 'OR_gate',
  html: '<p>Both transistors between the same two strips: collectors together (under the LED), emitters together (to −). Either one can carry the LED’s current.</p><p class="formula">out = A + B</p>',
};
const NAND_CARD: KnowledgeCard = {
  title: 'Inverting: NAND and NOR',
  wiki: 'NAND_gate',
  html: '<p>Feed the LED from + through 470 Ω, LED to −. The point between the resistor and the LED is the <b>output</b>. Transistors from the output to − steal the LED’s current when they turn on, as in the NOT gate.</p><p>Stacked (AND) they give <b>NAND</b>: dark only when both are on. Side by side (OR) they give <b>NOR</b>.</p>',
};
const UNIVERSAL_CARD: KnowledgeCard = {
  title: 'Universal gates',
  wiki: 'Functional_completeness',
  html: '<p>NAND alone can build every other gate: NOT is a NAND with its inputs joined, AND is NAND then NOT, and so on. The same holds for NOR.</p><p>That is why chips are often made of nothing but NAND gates.</p>',
};

const AND_RECIPE = 'For AND: + → 470 Ω → LED → Q2’s collector; Q2’s emitter → Q1’s collector; Q1’s emitter → −. A feeds Q1’s base, B feeds Q2’s, each from + through a switch and 10 kΩ.';
const OR_RECIPE = 'For OR: + → 470 Ω → LED → both collectors; both emitters → −. A feeds one base, B the other, each from + through a switch and 10 kΩ.';
const NAND_RECIPE = 'For NAND: + → 470 Ω → output strip → LED → −. From the output strip: Q2’s collector; Q2’s emitter → Q1’s collector; Q1’s emitter → −. Each switch feeds a base through 10 kΩ.';
const NOR_RECIPE = 'For NOR: + → 470 Ω → output strip → LED → −. Both collectors on the output strip, both emitters on −. Each switch feeds a base through 10 kΩ.';

const andRule = (a: boolean, b: boolean): boolean => a && b;
const orRule = (a: boolean, b: boolean): boolean => a || b;
const nandRule = (a: boolean, b: boolean): boolean => !(a && b);
const norRule = (a: boolean, b: boolean): boolean => !(a || b);

/** A gate challenge's goals: the parts, the whole truth table, nothing burnt. */
function gateGoals(name: string, rule: (a: boolean, b: boolean) => boolean): Goal[] {
  return [
    { id: 'parts', label: 'Two transistors, two switches (A and B), an LED', met: (ctx) => gateBuilt(ctx) && leds(ctx.circuit).length > 0 },
    { id: 'table', label: `The LED follows A ${name} B in all four combinations; the switches only feed the bases`, met: (ctx) => gateMet(ctx, rule) },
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
  const want = n === 1 ? 'one slide switch' : `${n} slide switches`;
  if (ins.length !== n || controls(ctx.circuit).length !== n) return { level: 'info', text: `Use exactly ${want} as the input${n > 1 ? 's' : ''}${n > 1 ? `: ${ins.length} on the board now` : ''}. ${recipe}` };
  if (!leds(ctx.circuit).length) return { level: 'info', text: `Now the LED, the output. ${recipe}` };
  const table = slTable(ctx);
  const shown = table.map((r) => `${r.inputs.map(bit).join('')}→${bit(r.lit)}`).join('  ');
  const names = ins.map((p) => p.label).join(' ');
  if (slMet(ctx, n, rule)) return { level: 'good', text: `${name}, every row right: ${shown} (${names} → LED).` };
  const wrong = table.find((r) => r.lit !== rule(r.inputs)) ?? table[0];
  const state = wrong.inputs.map((on, i) => `${ins[i].label} ${on ? 'on' : 'off'}`).join(', ');
  return { level: 'info', text: `${state}: the LED is ${wrong.lit ? 'lit' : 'dark'}, but ${name} wants it ${wrong.lit ? 'dark' : 'lit'}. Your table (${names} → LED): ${shown}. ${recipe}` };
}

function slGoals(n: number, label: string, rule: SlRule): Goal[] {
  return [
    { id: 'parts', label: `${['', 'One slide switch', 'Two slide switches', 'Three slide switches'][n]} and an LED`, met: (ctx) => slBuilt(ctx, n) },
    { id: 'table', label, met: (ctx) => slMet(ctx, n, rule) },
    noBurnt,
  ];
}

const SL_TOOLS: ToolItem[] = [{ kind: 'switch' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }];

const SL_NOT_CARD: KnowledgeCard = {
  title: 'NOT: take the current away',
  wiki: 'Inverter_(logic_gate)',
  html: '<p>+ → 470 Ω → LED → −. A switch from the point between the resistor and the LED straight to − offers the current an easier road: closed, it carries everything past the LED, and the LED goes dark.</p><p>The resistor still limits the current, so nothing is shorted. Switch on, light off: <b>out = NOT A</b>.</p>',
};
const SL_SERIES_CARD: KnowledgeCard = {
  title: 'Series is AND, parallel is OR',
  wiki: 'Boolean_algebra',
  html: '<p>Two switches in a row (series) conduct only when <b>both</b> are closed: AND. Side by side (parallel), <b>either</b> one will do: OR.</p><p>Put such a pair across the LED instead of in its path, and the answer turns upside down: series gives NAND, parallel gives NOR.</p>',
};
const SL_COMBO_CARD: KnowledgeCard = {
  title: 'Building bigger logic',
  wiki: 'Logic_gate',
  html: '<p>Any logic sentence can be wired: “A and (B or C)” is switch A in series with a parallel pair B, C.</p><p>Relay control cabinets ran whole machines this way, and the same sentences become ladder diagrams in a PLC.</p>',
};

const SL_NOT_RECIPE = 'The LED from + through 470 Ω to −; the switch from the strip between the resistor and the LED to −.';
const SL_NAND_RECIPE = 'The LED from + through 470 Ω to −; from the strip between the resistor and the LED, S1 then S2 in series to −.';
const SL_COMBO_RECIPE = 'S1 (the key) in series with S2 and S3 side by side: + → S1 → a strip; from it S2 and S3 both to a second strip; then 470 Ω → LED → −.';

export const SL_NOT: ChallengeDef = {
  id: 'sl-not',
  title: 'Switch on, light off',
  brief: 'A NOT gate from one slide switch: the LED is lit while the switch is off, and dark while it is on. The switch must not sit in the LED’s path: give the current a way around the LED.',
  intro: {
    kicker: 'New hex',
    headline: 'Switch Logic',
    body: 'Switches in series made AND, side by side OR. Now turn logic upside down: a switch that takes the LED’s current away makes NOT, and from AND, OR and NOT you can build any logic there is.',
    tools: ['Slide switches as the inputs', 'One LED as the output', '470 Ω'],
    knowledge: ['NOT: the current takes the easy road', 'NAND from switches', 'Combining gates'],
  },
  success: 'Closed, the switch carries the current past the LED: switch on, light off. Logic engineers call it an inverter.',
  battery: BATTERY,
  toolbox: SL_TOOLS,
  goals: slGoals(1, 'LED lit when the switch is off, dark when it is on', (x) => !x[0]),
  knowledge: [SL_NOT_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => slHint(ctx, 1, 'NOT', (x) => !x[0], SL_NOT_RECIPE),
};

export const SL_NAND: ChallengeDef = {
  id: 'sl-nand',
  title: 'Two keys to darkness',
  brief: 'A NAND gate from two slide switches: the LED stays lit, and goes dark only when S1 and S2 are both on.',
  success: 'Two switches in series across the LED: AND, turned upside down by stealing the current. NAND alone can build every other gate.',
  battery: BATTERY,
  toolbox: SL_TOOLS,
  goals: slGoals(2, 'Dark only when both switches are on, lit in the other three combinations', (x) => !(x[0] && x[1])),
  knowledge: [SL_SERIES_CARD, SL_NOT_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => slHint(ctx, 2, 'NAND', (x) => !(x[0] && x[1]), SL_NAND_RECIPE),
};

export const SL_COMBO: ChallengeDef = {
  id: 'sl-combo',
  title: 'Key and a button',
  brief: 'A machine starts only with its key turned (S1) and either of two start switches on (S2 or S3): the LED lights for S1 AND (S2 OR S3), in all eight combinations.',
  success: 'A in series with B and C side by side: your first logic sentence in copper. Every control panel is built of such sentences.',
  battery: BATTERY,
  toolbox: SL_TOOLS,
  goals: slGoals(3, 'The LED follows S1 AND (S2 OR S3) in all eight combinations', (x) => x[0] && (x[1] || x[2])),
  knowledge: [SL_COMBO_CARD, SL_SERIES_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => slHint(ctx, 3, 'S1 AND (S2 OR S3)', (x) => x[0] && (x[1] || x[2]), SL_COMBO_RECIPE),
};

export const LG_AND: ChallengeDef = {
  id: 'lg-and',
  title: 'Both at once',
  brief: 'Two slide switches are the inputs, A and B. Build an AND gate from two transistors: the LED lights only when A and B are both on. The switches may only feed the bases (through 10 kΩ); the LED’s current must flow through the transistors.',
  intro: {
    kicker: 'New hex',
    headline: 'Logic Gates',
    body: 'Switches in series and in parallel already made AND and OR. But in a computer, the output of one gate must drive the inputs of the next, with no hand on a switch. Transistors make that possible: a trickle in, a full current out.',
    tools: ['Two slide switches as inputs A and B', 'NPN transistors (2N3904)', 'Resistors 470 Ω and 10 kΩ'],
    knowledge: ['Truth tables', 'AND and OR from transistors', 'NAND and NOR', 'Universal gates'],
  },
  success: 'Two transistors stacked: the LED’s current must pass both, so both bases must be fed. A gate whose inputs take a trickle and whose output drives a load: that is what lets gates drive gates.',
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('AND', andRule),
  knowledge: [GATE_AND_CARD, RTL_CARD, TRUTH_TABLE_CARD, NPN_PINS_CARD],
  hint: (ctx) => gateHint(ctx, 'AND', andRule, AND_RECIPE),
};

export const LG_OR: ChallengeDef = {
  id: 'lg-or',
  title: 'Either one',
  brief: 'Now an OR gate: the LED lights when A or B (or both) is on. Again two transistors do the switching; the switches only feed the bases.',
  success: 'Side by side, each transistor is a road of its own for the LED’s current. One on is enough.',
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('OR', orRule),
  knowledge: [GATE_OR_CARD, RTL_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => gateHint(ctx, 'OR', orRule, OR_RECIPE),
};

export const LG_NAND: ChallengeDef = {
  id: 'lg-nand',
  title: 'Not both',
  brief: 'A NAND gate (NOT AND): the LED is lit, and goes dark only when A and B are both on. Hint: the transistors can steal the LED’s current, as in the NOT gate.',
  success: 'Stacked transistors pull the output to − only when both are on: AND, turned upside down. NAND is the workhorse of digital chips.',
  battery: BATTERY,
  toolbox: GATE_TOOLS,
  goals: gateGoals('NAND', nandRule),
  knowledge: [NAND_CARD, UNIVERSAL_CARD, TRUTH_TABLE_CARD],
  hint: (ctx) => gateHint(ctx, 'NAND', nandRule, NAND_RECIPE),
};

export const LG_NOR: ChallengeDef = {
  id: 'lg-nor',
  title: 'Neither',
  brief: 'Last one, on your own: a NOR gate. The LED lights only when neither A nor B is on.',
  success: 'Either transistor alone pulls the output down: OR, upside down. With NOR alone you could build a whole computer; the Apollo guidance computer was made of nothing but NOR gates.',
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
  title: 'Two inverters in a ring',
  wiki: 'Flip-flop_(electronics)#Set-reset_latches',
  html: '<p>Each transistor is a NOT gate, and each one’s output (its collector) feeds the other’s input (its base) through 10 kΩ. If Q1 is on, its collector is low, so Q2 gets nothing and stays off; Q2’s collector is high and keeps Q1 on. The other way round is just as stable.</p><p>Two stable states: <b>one bit</b> of memory.</p>',
};
const SR_CARD: KnowledgeCard = {
  title: 'SET and RESET',
  wiki: 'Flip-flop_(electronics)',
  html: '<p>To flip it, steal one base’s current for a moment: a button from that base to −. <b>SET</b> pulls Q2’s base down, so Q2 turns off and Q1 on: Q (D1) lights. <b>RESET</b> pulls Q1’s base down: Q̄ (D2) lights.</p><p>Let go, and the ring holds the new state.</p>',
};
const SRAM_CARD: KnowledgeCard = {
  title: 'Your computer’s memory',
  wiki: 'Static_random-access_memory',
  html: '<p>The cache memory inside every processor (SRAM) stores each bit in exactly this: two cross-coupled inverters, six transistors per bit, billions of them.</p><p>Cut the power and the bit is gone: it is <b>volatile</b> memory.</p>',
};

export const FF_LATCH: ChallengeDef = {
  id: 'ff-latch',
  title: 'One bit of memory',
  brief: 'Q1 and Q2 are wired in a ring: each collector feeds the other’s base through 10 kΩ (R3 and R4, over the top half). D1 shows Q, D2 shows Q̄. Add a SET button from Q2’s base (column 15) to −, and a RESET button from Q1’s base (column 7) to −. Then show that it remembers.',
  intro: {
    kicker: 'Side hex',
    headline: 'Flip-Flops',
    body: 'Every gate so far forgets: take the input away and the output follows. Feed two inverters into each other and the circuit remembers what you last told it. That is the first bit of memory.',
    tools: ['A prebuilt latch: two NPN transistors in a ring', 'Push buttons for SET and RESET'],
    knowledge: ['Two stable states', 'SET and RESET', 'Volatile memory'],
  },
  success: 'Pressed once, remembered until told otherwise. This is an SR latch, the simplest flip-flop: the cell behind processor caches and registers.',
  battery: BATTERY,
  initial: FF_PARTS,
  toolbox: [{ kind: 'button' }],
  goals: [
    { id: 'set', label: 'Press SET: D1 (Q) lights, D2 goes dark', latch: true, met: (ctx) => anyButtonHeld(ctx) && ffSet(ctx) },
    { id: 'keep', label: 'Let go: D1 stays lit', latch: true, met: (ctx) => was(ctx, 'set') && !anyButtonHeld(ctx) && ffSet(ctx) },
    { id: 'reset', label: 'Press RESET: D2 (Q̄) lights, D1 goes dark', latch: true, met: (ctx) => was(ctx, 'keep') && anyButtonHeld(ctx) && ffReset(ctx) },
    { id: 'keep2', label: 'Let go: D2 stays lit', latch: true, met: (ctx) => was(ctx, 'reset') && !anyButtonHeld(ctx) && ffReset(ctx) },
    noBurnt,
  ],
  knowledge: [LATCH_CARD, SR_CARD, SRAM_CARD],
  hint(ctx) {
    const h = troubleHint(ctx);
    if (h) return h;
    const buttons = ctx.circuit.parts.filter((p) => p.kind === 'button');
    if (lit(ctx, 'd1') && lit(ctx, 'd2'))
      return { level: 'info', text: 'Both LEDs half on: the ring is balanced on a knife’s edge and has not decided yet (a real one would tip at random). Press SET or RESET to make up its mind.' };
    if (buttons.length < 2) return { level: 'info', text: `${buttons.length ? 'Now the second button' : 'Add two buttons'}: SET from column 15 (Q2’s base) to −, RESET from column 7 (Q1’s base) to −. A button’s other leg needs a wire to the − rail.` };
    if (!was(ctx, 'set')) return { level: 'info', text: ffSet(ctx) && !anyButtonHeld(ctx) ? 'Q is already 1 (D1 lit). Press RESET first and let go, then SET to see it switch.' : 'Press SET (the button on Q2’s base): Q2 loses its base current, so Q1 turns on and D1 lights.' };
    if (!was(ctx, 'keep')) return { level: anyButtonHeld(ctx) ? 'good' : 'info', text: anyButtonHeld(ctx) ? 'D1 is on. Now let go.' : 'Hold SET until D1 lights, then let go.' };
    if (!was(ctx, 'reset')) return { level: 'good', text: 'Let go, and D1 stays on: the ring remembers. Now press RESET (the button on Q1’s base).' };
    if (!was(ctx, 'keep2')) return { level: 'good', text: 'Flipped: D2 is on. Let go, and see it stay.' };
    return { level: 'good', text: 'It remembers both ways: one bit of memory.' };
  },
};

export const FF_ALARM: ChallengeDef = {
  id: 'ff-alarm',
  title: 'Burglar alarm',
  brief: 'Build your own latch from scratch as an alarm: a DOOR button trips it, and the ALARM LED stays on after the door closes, until someone presses RESET. Show it quiet, tripped, still on after the door closed, and quiet again after RESET.',
  success: 'The door was open for an instant, the alarm remembers it for good. A latch catches a moment: alarms, “key was pressed” flags, error lights that wait to be acknowledged.',
  battery: BATTERY,
  toolbox: [{ kind: 'npn' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    {
      id: 'quiet',
      label: 'Quiet: nothing pressed, the alarm LED dark',
      latch: true,
      met: (ctx) => transistors(ctx.circuit).length >= 2 && ctx.circuit.parts.filter((p) => p.kind === 'button').length >= 2 && leds(ctx.circuit).length > 0 && !anyButtonHeld(ctx) && !ledLit(ctx),
    },
    { id: 'trip', label: 'Press DOOR: the alarm lights', latch: true, met: (ctx) => was(ctx, 'quiet') && anyButtonHeld(ctx) && ledLit(ctx) },
    { id: 'stays', label: 'Let go: it stays on', latch: true, met: (ctx) => was(ctx, 'trip') && !anyButtonHeld(ctx) && ledLit(ctx) },
    { id: 'rearm', label: 'Press RESET and let go: quiet again', latch: true, met: (ctx) => was(ctx, 'stays') && !anyButtonHeld(ctx) && !ledLit(ctx) },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'One LED is enough',
      wiki: 'Flip-flop_(electronics)#Set-reset_latches',
      html: '<p>The latch needs a load on both collectors, but only one needs to be an LED: the other can be a plain 1 kΩ. Put the ALARM LED (with 470 Ω) on the transistor that turns <b>on</b> when the door is pressed.</p><p>DOOR pulls the <b>other</b> transistor’s base to −; RESET pulls the ALARM transistor’s base to −.</p>',
    },
    LATCH_CARD,
    SR_CARD,
  ],
  hint(ctx) {
    const h = troubleHint(ctx);
    if (h) return h;
    const nq = transistors(ctx.circuit).length;
    const nb = ctx.circuit.parts.filter((p) => p.kind === 'button').length;
    if (nq < 2) return { level: 'info', text: 'A latch is two transistors in a ring: each collector feeds the other’s base through 10 kΩ, each collector has its load from +, both emitters to −.' };
    if (!leds(ctx.circuit).length) return { level: 'info', text: 'Loads: + → 470 Ω → ALARM LED → collector of Q1; + → 1 kΩ → collector of Q2. Then cross 10 kΩ from each collector to the other base.' };
    if (nb < 2) return { level: 'info', text: 'Two buttons: DOOR from Q2’s base to − (Q2 off, so Q1 and the alarm turn on) and RESET from Q1’s base to −.' };
    if (!was(ctx, 'quiet')) return { level: 'info', text: ledLit(ctx) ? (anyButtonHeld(ctx) ? 'Let go of the buttons first.' : 'The alarm is on. Press RESET and let go: it should go quiet.') : 'Let go of everything: the alarm should be dark.' };
    if (!was(ctx, 'trip')) return { level: 'info', text: anyButtonHeld(ctx) ? 'A button is held but the alarm stays dark. DOOR must pull the base of the transistor WITHOUT the LED to −.' : 'Quiet. Now press DOOR.' };
    if (!was(ctx, 'stays')) return { level: ledLit(ctx) ? 'good' : 'info', text: ledLit(ctx) ? (anyButtonHeld(ctx) ? 'Tripped! Let go of DOOR.' : 'Still on after you let go.') : 'It went dark when you let go: there is no memory yet. Is each collector feeding the OTHER base through 10 kΩ?' };
    if (!was(ctx, 'rearm')) return { level: 'good', text: 'Still on after the door closed. Press RESET and let go.' };
    return { level: 'good', text: 'Quiet again, until the next intruder.' };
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
  if (!all.length) return { level: 'info', text: 'Drag the 555 from the parts bin: it sits across the middle gap, notch on the left, so pin 1 is bottom left. Press R while dragging to turn it round.' };
  const p = all[0];
  if (p.burnt) return { level: 'bad', text: `${p.label} is burnt: its output was shorted or its supply reversed. Delete it and place a fresh one.` };
  const vcc = chipPinV(ctx, p, 8);
  if (vcc < -0.5) return { level: 'bad', text: 'The 555 sees its supply the wrong way round: pin 8 (top left) to +, pin 1 (bottom left) to −.' };
  if (vcc < 4.5) return { level: 'info', text: `The 555 has no power (${vcc.toFixed(1)} V across it). Pin 8 (top left, above pin 1) goes to +, pin 1 (bottom left, next to the notch) to −.` };
  if (chipPinV(ctx, p, 4) < 0.7) return { level: 'warn', text: 'Pin 4 (RESET, bottom right) is low, which holds the output off. Tie it to + with a jumper; it is meant for an emergency stop.' };
  return null;
}

const NE555_CARD: KnowledgeCard = {
  title: 'Inside the 555',
  wiki: '555_timer_IC',
  html: '<p>Three equal resistors split the supply into thirds (that is where the name is said to come from). Two comparators watch two pins:</p><ul><li><b>TRIG</b> (2) below ⅓ of the supply: output <b>high</b>.</li><li><b>THR</b> (6) above ⅔: output <b>low</b>, and <b>DIS</b> (7) shorts to −.</li></ul><p>In between, a flip-flop inside remembers which one happened last, exactly like your latch.</p>',
};
const DIP_CARD: KnowledgeCard = {
  title: 'Reading a chip’s pins',
  wiki: 'Dual_in-line_package',
  html: '<p>A chip straddles the gap so that each pin gets its own strip. Hold it notch left: <b>pin 1</b> is bottom left (often marked with a dot), and the numbers run <b>anticlockwise</b>: 1–4 along the bottom, 5–8 back along the top. On the 555, pin 8 (VCC) sits right above pin 1 (GND).</p>',
};
const ASTABLE_CARD: KnowledgeCard = {
  title: 'Astable: it blinks by itself',
  wiki: '555_timer_IC#Astable',
  html: '<p>Join THR (6) and TRIG (2) on the capacitor. R1 runs from + to DIS (7), R2 from DIS to the capacitor. The capacitor charges through R1 + R2 until ⅔ of the supply, then DIS empties it through R2 alone down to ⅓, and over again.</p><p class="formula">t<sub>high</sub> = 0.693 · (R1 + R2) · C<br>t<sub>low</sub> = 0.693 · R2 · C</p><p>With 1 kΩ, 10 kΩ and 100 µF: about 0.76 s on, 0.69 s off.</p>',
};
const MONO_CARD: KnowledgeCard = {
  title: 'Monostable: one pulse',
  wiki: '555_timer_IC#Monostable',
  html: '<p>TRIG (2) is held high by a pull-up (10 kΩ to +); a button pulls it low for a moment. The output goes high and DIS lets go of the capacitor, which charges through R from + until THR (6, joined to DIS 7) reaches ⅔: the output drops and DIS empties the capacitor, ready for the next press.</p><p class="formula">T = 1.1 · R · C</p>',
};
const TIMING_CARD: KnowledgeCard = {
  title: 'Why the supply does not matter',
  wiki: 'RC_time_constant',
  html: '<p>Both thresholds are fractions of the same supply, and the capacitor charges towards that supply too. Lower the battery and it charges slower, but the finish line moves down with it: the timing depends only on <b>R</b> and <b>C</b>.</p>',
};

export const NT_BLINK: ChallengeDef = {
  id: 'nt-blink',
  title: 'Blinky',
  brief: 'Make an LED blink by itself, about once a second (a whole period of 0.8–2 s), with a 555 in astable mode: THR and TRIG on the capacitor, R1 from + to DIS, R2 from DIS to the capacitor, the LED with its 470 Ω on OUT (pin 3).',
  intro: {
    kicker: 'Side hex',
    headline: 'The 555 Timer',
    body: 'Inside this little chip sit two comparators and a flip-flop like the one you just built. Add a resistor and a capacitor and it keeps time: it blinks, beeps, waits. Billions have been made since 1972.',
    tools: ['NE555 timer in an 8-pin DIP', 'Resistors and capacitors to set the time'],
    knowledge: ['Pin 1 next to the notch', 'Charge to ⅔, empty to ⅓', 't = 0.693 · R · C'],
  },
  success: 'A clock from three parts. The same circuit, a thousand times faster, beeps a buzzer or drives a stepper; the time only depends on R and C.',
  battery: BATTERY,
  toolbox: [{ kind: 'timer' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 47000 }, { kind: 'capacitor', uf: 10 }, { kind: 'capacitor', uf: 100 }],
  goals: [
    { id: 'power', label: 'The 555 is powered: pin 8 to +, pin 1 to −, RESET (4) high', latch: true, met: (ctx) => Boolean(runningChip(ctx)) && chipTrouble(ctx) === null },
    { id: 'osc', label: 'Its output flips by itself', latch: true, met: (ctx) => oscillating(runningChip(ctx)) },
    { id: 'on', label: 'An LED lights…', latch: true, met: (ctx) => oscillating(runningChip(ctx)) && ledLit(ctx) },
    { id: 'off', label: '…and goes dark again, by itself', latch: true, met: (ctx) => was(ctx, 'on') && oscillating(runningChip(ctx)) && !ledLit(ctx) && !anyButtonHeld(ctx) },
    {
      id: 'rate',
      label: 'About once a second: a period of 0.8–2 s',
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
      if (!chipJoined(ctx, p, 2, 6)) return { level: 'info', text: 'Join THR (6, top, third from the left) and TRIG (2, bottom, second from the left) with a jumper, and put the capacitor from them to −.' };
      if (p.timer === 'high') return { level: 'info', text: `The output is high and the capacitor is charging (THR at ${chipPinV(ctx, p, 6).toFixed(1)} V, it flips at ${(chipPinV(ctx, p, 5)).toFixed(1)} V). Nothing reaches it? R1 from + to DIS (7), R2 from DIS to pins 2 and 6.` };
      return { level: 'info', text: 'The output stays low: DIS (7) holds the capacitor empty, so it never charges. R1 goes from + to DIS, R2 from DIS to the capacitor; DIS itself must not touch the capacitor directly.' };
    }
    const period = periodS(p);
    const timing = `High ${s1(p.lastHighS!)}, low ${s1(p.lastLowS!)}: one blink every ${s1(period)}.`;
    if (!was(ctx, 'on')) return { level: 'info', text: `It ticks (${timing}) but no LED lights. Put the LED with 470 Ω from OUT (pin 3, bottom, third from the left) to −.` };
    if (period < 0.8) return { level: 'info', text: `${timing} Too fast: t = 0.693 · R · C, so a bigger capacitor or resistor slows it down.` };
    if (period > 2) return { level: 'info', text: `${timing} Too slow: use a smaller R2 or capacitor.` };
    return { level: 'good', text: `${timing} Your own clock.` };
  },
};

export const NT_ONESHOT: ChallengeDef = {
  id: 'nt-oneshot',
  title: 'Stairwell light',
  brief: 'A stairwell light: one press, and the LED stays on for about 5 s (4–7 s), then goes off by itself. A 555 in monostable mode: a 10 kΩ pull-up and the button on TRIG (2), THR (6) and DIS (7) joined on the capacitor, R from + to them. T = 1.1 · R · C.',
  success: 'One press, one measured pulse. Monostables debounce buttons, stretch short blips into visible flashes, and time out stairwell lights to this day.',
  battery: BATTERY,
  toolbox: [{ kind: 'timer' }, { kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 10000 }, { kind: 'resistor', ohms: 47000 }, { kind: 'resistor', ohms: 100000 }, { kind: 'capacitor', uf: 10 }, { kind: 'capacitor', uf: 100 }],
  goals: [
    {
      id: 'idle',
      label: 'Waiting: the 555 powered, the LED dark, nothing pressed',
      latch: true,
      met: (ctx) => Boolean(runningChip(ctx)) && chipTrouble(ctx) === null && leds(ctx.circuit).length > 0 && !anyButtonHeld(ctx) && !ledLit(ctx),
    },
    { id: 'press', label: 'Press the button: the LED lights', latch: true, met: (ctx) => was(ctx, 'idle') && anyButtonHeld(ctx) && ledLit(ctx) },
    {
      id: 'time',
      label: 'It goes off by itself after 4–7 s',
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
    const t = p.lastHighS;
    const lastPulse = t !== undefined ? ` The last pulse lasted ${s1(t)}.` : '';
    if (!leds(ctx.circuit).length) return { level: 'info', text: 'Put the LED with 470 Ω from OUT (pin 3, bottom, third from the left) to −.' };
    if (!ctx.circuit.parts.some((x) => x.kind === 'button')) return { level: 'info', text: 'TRIG (2) needs a 10 kΩ pull-up to +, and a button from TRIG to −: a press pulls it low and starts the pulse.' };
    if (p.timer === 'high' && !anyButtonHeld(ctx)) {
      if (!chipJoined(ctx, p, 6, 7)) return { level: 'info', text: 'Lit and not stopping? Join THR (6) and DIS (7) on the capacitor, with R from + to them, so the capacitor charges and ends the pulse.' };
      if (chipPinV(ctx, p, 2) < chipPinV(ctx, p, 5) / 2) return { level: 'info', text: 'TRIG (2) sits low even without a press, so it keeps restarting. Give it a 10 kΩ pull-up to +.' };
      return { level: 'info', text: `On, timing: the capacitor is at ${chipPinV(ctx, p, 6).toFixed(1)} V and the pulse ends at ${chipPinV(ctx, p, 5).toFixed(1)} V.${lastPulse}` };
    }
    if (!was(ctx, 'press')) return { level: 'info', text: anyButtonHeld(ctx) ? 'Pressed, but the LED stays dark. The button must pull TRIG (2) to −, and the LED hang on OUT (3).' : `Ready. Press the button.${lastPulse}` };
    if (t !== undefined && (t < 4 || t > 7)) return { level: 'info', text: `${lastPulse.trim()} T = 1.1 · R · C: ${t < 4 ? 'make R or C bigger' : 'make R or C smaller'}, and press again.` };
    if (was(ctx, 'time')) return { level: 'good', text: `${lastPulse.trim()} Time enough to climb the stairs.` };
    return { level: 'info', text: `Let go and wait for it to go off.${lastPulse}` };
  },
};

// ====================================================================== Side hex: Power

const POWER_CARD: KnowledgeCard = {
  title: 'Power: volts times amps',
  wiki: 'Electric_power',
  html: '<p>A part with a voltage across it and a current through it turns energy into heat (or light) at a rate of</p><p class="formula">P = V · I</p><p>For a resistor, with Ohm’s law, also <b>P = I² · R = V² / R</b>. Measured in <b>watts</b>: 1 W = 1000 mW.</p>',
};
const RATING_CARD: KnowledgeCard = {
  title: 'Power rating',
  wiki: 'Resistor#Power_dissipation',
  html: '<p>A small through-hole resistor is rated <b>¼ W</b>. Above that it gets hot; far above, it chars and fails open.</p><p>Resistors for more power (½ W, 1 W, 5 W) are physically bigger, so they can get rid of the heat.</p>',
};
const SHARE_CARD: KnowledgeCard = {
  title: 'Sharing the heat',
  wiki: 'Series_and_parallel_circuits',
  html: '<p>Equal resistors in <b>series</b> share the voltage; in <b>parallel</b> they share the current. Either way, each one turns only part of the total power into heat.</p><p>Series doubles the resistance, parallel halves it.</p>',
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
  title: 'Too hot to touch',
  brief:
    'R1 (100 Ω) sits straight across the 9 V battery, and it is getting hot. Measure the voltage across it and the current through it (meter in series: in place of W1 or W2), and work out its power: P = V × I. Then replace it with resistors that stay under ¼ W but still let at least 25 mA through.',
  intro: {
    kicker: 'Side hex',
    headline: 'Power',
    body: 'Every part that carries a current with a voltage across it turns energy into heat. How much? Volts times amps. Each resistor can shed only so much heat before it cooks.',
    tools: ['Pocket multimeter', 'Resistors: 100 Ω to 470 Ω'],
    knowledge: ['P = V × I', 'Power rating: ¼ W'],
  },
  success: '9 V × 90 mA ≈ 0.8 W: three times what R1 can take. 330 Ω gives 27 mA and 0.245 W, just under the limit; two 150 Ω in series split the heat too.',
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
      label: 'Voltage across the resistor (about 9 V)',
      latch: true,
      // Any resistor will do, in any order: across the battery it reads about 9 V whatever its value.
      met: (ctx) => ctx.meter?.mode === 'V' && measuredAcross(ctx) !== undefined && Math.abs(ctx.reading?.value ?? 0) >= 8.5,
    },
    { id: 'i', label: 'Current through the resistor (meter in series)', latch: true, met: (ctx) => measuredInSeries(ctx) !== undefined },
    {
      id: 'cool',
      label: 'No resistor over ¼ W, at least 25 mA flowing',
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
      if (Math.abs(ctx.reading?.value ?? 0) < 8.5) return { level: 'info', text: `${reading} across ${across.label}: not the full battery voltage. Measure a resistor that sits straight across the battery, from + to −.` };
      return { level: 'good', text: `${reading} across ${across.label}.${l.has('i') ? '' : ' Now the current: take W1 or W2 out and let the meter, on mA, close the gap.'}` };
    }
    const inSeries = measuredInSeries(ctx);
    if (inSeries) {
      const sign = (ctx.reading?.value ?? 0) < 0 ? ' (the minus sign: current enters at black; swap the probes for a positive reading)' : '';
      return { level: 'good', text: `${reading} through ${inSeries.label}${sign}.${l.has('v') ? '' : ' Now the voltage: dial to V, probes on both ends of the resistor.'}` };
    }
    if (resistors(ctx.circuit).length > 0 && !(l.has('v') && l.has('i'))) {
      const gap = [PW_HEAT_WIRES.feed, PW_HEAT_WIRES.ret].some((w) => !ctx.circuit.parts.some((p) => p.kind === 'wire' && p.legs[0] === w[0] && p.legs[1] === w[1]));
      if (gap && ctx.meter?.mode !== 'mA') return { level: 'info', text: 'A jumper is out: set the dial to mA and close its gap with the probes, so the resistor’s current flows through the meter.' };
      if (gap) return { level: 'info', text: 'Put the probes in the two strips the missing jumper joined, so the resistor’s current flows through the meter.' };
      if (!l.has('v')) return { level: 'info', text: 'Measure the voltage across the resistor (dial to V, probes on both of its ends) and the current through it (take W1 or W2 out, meter on mA in the gap).' };
      return { level: 'info', text: 'Now the current: take W1 or W2 out (select it, then Delete) and let the meter, on mA, close the gap.' };
    }
    const top = hottest(ctx);
    const amps = ctx.sim.batteryCurrent;
    if (r1 && (ctx.sim.resistorPower.get(r1.id) ?? 0) > 0.6) {
      const d = designed(PW_HEAT);
      const p = d.resistorPower.get('r1') ?? 0;
      const i = d.current.get('r1') ?? 0;
      return {
        level: 'warn',
        text: `P = ${(p / i).toFixed(2)} V × ${formatAmps(i)} ≈ ${formatWatts(p)}: over three times R1’s ¼ W. Take R1 out and find a cooler way to pass at least 25 mA.`,
      };
    }
    if (!top) return { level: 'info', text: 'R1 is out. Put a resistor (or a few) between column 8 and column 12, where R1 was.' };
    if (amps < 0.025) return { level: 'info', text: `Only ${formatAmps(amps)} flows: cool, but under 25 mA. Less resistance.` };
    if (ctx.sim.hotResistors.has(top.part.id)) return { level: 'warn', text: `${formatAmps(amps)}, but ${top.part.label} takes ${formatWatts(top.w)}: over ¼ W. Check with P = V² / R before you place it.` };
    return { level: 'good', text: `${formatAmps(amps)}, and the hottest resistor, ${top.part.label}, takes ${formatWatts(top.w)}: under ¼ W.` };
  },
};

export const PW_SHARE: ChallengeDef = {
  id: 'pw-share',
  title: 'Share the heat',
  brief:
    'A little heater should draw 85–95 mA from the 9 V battery: what 100 Ω does, turning 0.8 W into heat. The drawer has only ¼ W, 100 Ω resistors. Build it so that none of them gets hot.',
  success: 'Two pairs of 100 Ω in series, side by side: the square is 100 Ω again, but each resistor carries half the current at half the voltage, a quarter of the power: 0.2 W each.',
  battery: BATTERY,
  toolbox: [{ kind: 'resistor', ohms: 100 }],
  goals: [
    { id: 'draw', label: 'Battery current 85–95 mA', met: (ctx) => healthy(ctx) && ctx.sim.batteryCurrent >= 0.085 && ctx.sim.batteryCurrent <= 0.095 },
    { id: 'cool', label: 'Every resistor under ¼ W', met: (ctx) => noneHot(ctx) && ctx.sim.batteryCurrent > 0.001 },
    noBurnt,
  ],
  knowledge: [SHARE_CARD, POWER_CARD, RATING_CARD],
  hint(ctx) {
    if (ctx.sim.short || ctx.sim.newlyBurnt.length || ctx.circuit.parts.some((p) => p.burnt)) return circuitHint(ctx);
    const top = hottest(ctx);
    const amps = ctx.sim.batteryCurrent;
    if (!top) return { level: 'info', text: 'Start with one 100 Ω from + to −: right current, but watch how hot it gets.' };
    if (amps < 0.001) return { level: 'info', text: 'No current flows yet: close the loop from + through your resistors to −.' };
    const hot = ctx.sim.hotResistors.has(top.part.id);
    const where = amps < 0.085 ? 'too little: less resistance' : amps > 0.095 ? 'too much: more resistance' : 'just right';
    const heat = hot ? `but ${top.part.label} takes ${formatWatts(top.w)}, over ¼ W` : `and the hottest takes ${formatWatts(top.w)}`;
    return { level: !hot && where === 'just right' ? 'good' : hot ? 'warn' : 'info', text: `${formatAmps(amps)} (${where}), ${heat}.` };
  },
};

// ====================================================================== Side hex: E-Series

const E_SERIES_CARD: KnowledgeCard = {
  title: 'E-series',
  wiki: 'E_series_of_preferred_numbers',
  html: '<p>Resistors come in a fixed set of values per decade. <b>E6</b> (±20 %): 10, 15, 22, 33, 47, 68. <b>E12</b> (±10 %) adds 12, 18, 27, 39, 56, 82. <b>E24</b> (±5 %) has 24.</p><p>Each step is about × 1.21 in E12 (the 12th root of 10), so neighbouring values with their tolerance just touch.</p>',
};
const TOLERANCE_CARD: KnowledgeCard = {
  title: 'Close enough',
  wiki: 'Engineering_tolerance',
  html: '<p>A 560 Ω ±5 % resistor can be anything from 532 to 588 Ω. Usually the nearest standard value is fine. When it is not, combine two:</p><p class="formula">series: R = R₁ + R₂ &nbsp; parallel: R = R₁·R₂ / (R₁ + R₂)</p>',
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
  title: '400 Ω from the drawer',
  brief:
    'The design calls for 400 Ω, but no series makes that value, and the drawer holds only E6 values. Build 400 Ω ±2 % out of at most three resistors and measure it. The meter starts clipped on strips 6 and 16 of the top half; build there, or move the probes to your network.',
  intro: {
    kicker: 'Side hex',
    headline: 'E-Series',
    body: 'Why 47 Ω and not 50? Resistor values follow a series: each step a fixed ratio bigger than the last. Learn the series, and how to build any value in between.',
    tools: ['Resistors: the E6 series, 100 Ω to 1 kΩ', 'Pocket multimeter on Ω'],
    knowledge: ['E6, E12, E24', 'Tolerance', 'Combining resistors'],
  },
  success: '100 + 150 + 150 = 400 Ω exactly; 680 Ω ∥ 1 kΩ ≈ 405 Ω; 330 Ω + (100 Ω ∥ 220 Ω) ≈ 399 Ω. Any value is a few standard parts away.',
  battery: BATTERY,
  meter: true,
  meterStart: { mode: 'ohm', red: { hole: ES_STRIPS[0] }, black: { hole: ES_STRIPS[1] } },
  toolbox: [100, 150, 220, 330, 470, 680, 1000].map((ohms) => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'value', label: 'The meter reads 392–408 Ω', latch: true, met: es400 },
    { id: 'few', label: '… measured across at most three resistors', latch: true, met: (ctx) => es400(ctx) && measuredResistors(ctx).length <= 3 },
  ],
  knowledge: [E_SERIES_CARD, TOLERANCE_CARD, SERIES_CARD, PARALLEL_CARD],
  hint(ctx) {
    const trouble = meterTrouble(ctx);
    if (trouble) return trouble.level === 'bad' ? trouble : { level: 'warn', text: 'Err: there is a voltage between the probes. This job needs no battery: keep your resistors away from the + and − rails.' };
    if (ctx.meter?.mode !== 'ohm') return { level: 'info', text: 'Turn the dial to Ω to measure resistance.' };
    const r = ctx.reading;
    const n = resistors(ctx.circuit).length;
    if (!r || r.status !== 'ok') {
      if (!r?.redNet || !r?.blackNet) return { level: 'info', text: 'Put both probe tips into holes at the two ends of your network.' };
      return { level: 'info', text: n ? 'OL: nothing joins the two probes’ strips yet. One resistor cannot reach from 6 to 16: chain them, or bridge with a wire.' : 'Place resistors so that they join strip 6 (red probe) to strip 16 (black probe).' };
    }
    const ohms = Math.round(r.value ?? 0);
    if (inRange400(r.value)) {
      const used = measuredResistors(ctx).length;
      return used <= 3 ? { level: 'good', text: `${ohms} Ω: within 2 % of 400 Ω, with ${used} resistor${used === 1 ? '' : 's'}.` } : { level: 'info', text: `${ohms} Ω, but made of ${used} resistors. Can you do it with three?` };
    }
    return { level: 'info', text: `${ohms} Ω between the probes: ${ohms < 400 ? 'too little' : 'too much'}. Aim for 392–408 Ω.` };
  },
};

export const ES_LED: ChallengeDef = {
  id: 'es-led',
  title: 'Exactly 12 mA',
  brief:
    'A panel needs its red LED at 12 mA, ±0.2 mA, from 9 V. Work out the resistor: (9 V − 2 V) / 12 mA ≈ 583 Ω. That is not a standard value. Get within range by combining the E12 values you have.',
  success: '560 Ω alone gives 12.5 mA: close, but out. 560 + 22 = 582 Ω lands on 12.0 mA. Precise values cost an extra part; usually the nearest standard one is good enough.',
  battery: BATTERY,
  toolbox: [{ kind: 'led' }, ...[22, 47, 100, 470, 560, 680].map((ohms): ToolItem => ({ kind: 'resistor', ohms }))],
  goals: [
    {
      id: 'exact',
      label: 'LED current 11.8–12.2 mA',
      met: (ctx) => leds(ctx.circuit).some((p) => { const i = ledCurrent(ctx, p); return i >= 0.0118 && i <= 0.0122; }),
    },
    { id: 'one', label: 'Only one LED on the board', met: (ctx) => leds(ctx.circuit).length === 1 },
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
    if (i > 0.0122) return { level: 'info', text: `${d.label}: ${ma} mA, a bit too much. Add a little resistance.` };
    if (i < 0.0118) return { level: 'info', text: `${d.label}: ${ma} mA, a bit too little. Take some resistance away.` };
    return { level: 'good', text: `${d.label}: ${ma} mA. Spot on.` };
  },
};

// ====================================================================== Side hex: Change-over

const SPDT_CARD: KnowledgeCard = {
  title: 'Change-over switch',
  wiki: 'Switch#Contact_terminology',
  html: '<p>Three pins: the middle one, <b>COM</b>, is joined either to <b>A</b> or to <b>B</b>, never both. Engineers call it <b>SPDT</b>: single pole, double throw.</p><p>Tap it (or select it and press Space) to flip.</p>',
};
const STAIRS_CARD: KnowledgeCard = {
  title: 'Two-way switching',
  wiki: 'Multiway_switching',
  html: '<p>A light on the stairs, a switch at the bottom and one at the top: either flips it. Two wires, the <b>travellers</b>, run between the switches: A to A, B to B.</p><p>Battery + goes into one switch’s COM; the lamp hangs off the other’s.</p>',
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
  title: 'Red or green',
  brief: 'One change-over switch, two LEDs: in one position only the red LED is lit, in the other only the green one. Never both, never neither.',
  intro: {
    kicker: 'Side hex',
    headline: 'Change-over',
    body: 'A switch with three legs does not just break a circuit: it chooses between two. Railway points for current.',
    tools: ['Change-over switch (A, COM, B)', 'Red and green LEDs'],
    knowledge: ['COM, A and B', 'Choosing between two circuits', 'Two-way switching'],
  },
  success: 'Battery + into COM: A feeds one LED, B the other. Exactly one path is ever closed, so exactly one LED glows.',
  battery: BATTERY,
  toolbox: [{ kind: 'spdt' }, { kind: 'led' }, { kind: 'led', ledColor: 'green' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'choose', label: 'One position: only red. The other: only green', met: redOrGreen },
    // Latched: the player must really flip the switch and see each LED, not just wire it.
    { id: 'saw-red', label: 'Flip it to light only the red LED', latch: true, met: (ctx) => redOrGreen(ctx) && onlyLit(ctx, 'red') },
    { id: 'saw-green', label: 'Flip it to light only the green LED', latch: true, met: (ctx) => redOrGreen(ctx) && onlyLit(ctx, 'green') },
    noBurnt,
  ],
  knowledge: [SPDT_CARD, SWITCH_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const cs = controls(ctx.circuit);
    const sw = spdts(ctx.circuit)[0];
    if (!sw) return { level: 'info', text: 'Put the change-over switch on the board. Its middle pin is COM; tap the switch to flip whether COM joins A or B.' };
    if (cs.length > 1) return { level: 'info', text: 'One change-over switch is enough: remove the others.' };
    if (redOrGreen(ctx)) {
      const l = ctx.latched ?? new Set<string>();
      const todo = !l.has('saw-red') ? 'red' : !l.has('saw-green') ? 'green' : null;
      if (todo) return { level: 'good', text: `Wired right. Now flip the switch (tap it) until the ${todo} LED glows.` };
      return { level: 'good', text: `COM is on ${sw.closed ? 'B' : 'A'}. Flip it and watch the other LED take over.` };
    }
    const a = litColoursWith(ctx, new Set());
    const b = litColoursWith(ctx, new Set([sw.id]));
    if (a.colours.size === 2 || b.colours.size === 2) return { level: 'info', text: 'Both LEDs light in one position: they share a path. Give each LED its own throw: one on A, one on B.' };
    if (a.colours.size === 0 && b.colours.size === 0) return { level: 'info', text: 'Neither position lights anything yet. Battery + → COM (the middle pin); A → resistor → one LED → −; B → resistor → the other LED → −.' };
    if (a.colours.size === 0 || b.colours.size === 0) return { level: 'info', text: `Only one position lights an LED (COM on ${a.colours.size ? 'A' : 'B'}). Wire the other throw to the other LED.` };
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
  title: 'Staircase light',
  brief: 'Two change-over switches, one at each end of the board, one LED: flipping either switch must turn the light on if it is off, and off if it is on.',
  success: 'Two travellers between the switches: the light is on when both point the same way. Flip either, and they disagree. Every staircase and long corridor is wired like this.',
  battery: BATTERY,
  toolbox: [{ kind: 'spdt' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'twoway', label: 'Either switch turns the light on or off', met: twoWay },
    // Latched: the player must really flip the switches and see the light go on and off.
    { id: 'on', label: 'Switch the light on (safely)', latch: true, met: (ctx) => twoWay(ctx) && ledSafe(ctx) },
    { id: 'off', label: 'Switch it off again', latch: true, met: (ctx) => twoWay(ctx) && !ledLit(ctx) },
    noBurnt,
  ],
  knowledge: [STAIRS_CARD, SPDT_CARD],
  hint(ctx) {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const cs = controls(ctx.circuit);
    const n = spdts(ctx.circuit).length;
    if (n < 2) return { level: 'info', text: n ? 'One switch placed: the stairs need a second one at the other end.' : 'Place two change-over switches, one at each end of the board.' };
    if (cs.length > 2) return { level: 'info', text: 'Exactly two change-over switches: remove the extra ones.' };
    if (twoWay(ctx)) {
      const l = ctx.latched ?? new Set<string>();
      const todo = !l.has('on') ? 'on' : !l.has('off') ? 'off' : null;
      if (todo) return { level: 'good', text: `Wired right: either switch flips the light. Now flip one to switch it ${todo}.` };
      return { level: 'good', text: 'Either switch flips the light: try them both, like at each end of the stairs.' };
    }
    const lit = [0, 1, 2, 3].map((m) => litWith(ctx, new Set(cs.filter((_, i) => m & (1 << i)).map((p) => p.id))));
    if (lit.every((x) => !x)) return { level: 'info', text: 'No position lights the LED yet. + → COM of S1; A to A, B to B between the switches; COM of S2 → resistor → LED → −.' };
    if (lit.every(Boolean)) return { level: 'info', text: 'The LED is on whatever the switches do: something bypasses them. All current must go COM → traveller → COM.' };
    return { level: 'info', text: 'Some flips do nothing. Join the switches with two travellers, A to A and B to B, and use each switch’s COM for the ends.' };
  },
};

// ====================================================================== Diodes

/** A voltage with a real minus sign. */
const signed = (v: number, digits: number): string => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
const diodes = (c: Circuit, kind: 'diode' | 'zener' = 'diode'): Part[] => c.parts.filter((p) => p.kind === kind && !p.burnt);
const dState = (ctx: GoalCtx, p: Part): { i: number; v: number; power: number } => ctx.sim.diodes.get(p.id) ?? { i: 0, v: 0, power: 0 };
const flipped = (p: Part): Part => ({ ...p, legs: [p.legs[1], p.legs[0]] });
const AC_9V: Battery = { ...BATTERY, ac: { hz: 50 } };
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
  if (sim.short) return { level: 'bad', text: 'Short circuit! Something joins + and − with nothing to limit the current. Remove the part or wire causing it.' };
  const burnt = sim.newlyBurnt.map((id) => c.parts.find((p) => p.id === id)).find((p) => p && (p.kind === 'diode' || p.kind === 'zener'));
  if (burnt) {
    return {
      level: 'bad',
      text:
        burnt.kind === 'zener'
          ? `Pop! ${burnt.label} burned out. A zener needs a resistor in series to limit its current; straight on the battery (or forward across it) it takes amps.`
          : `Pop! ${burnt.label} burned out: forward, a diode is almost a wire, and straight across a source it takes amps. Something must limit the current.`,
    };
  }
  return null;
}

const DIODE_CARD: KnowledgeCard = {
  title: 'A one-way valve',
  wiki: 'Diode',
  html: '<p>A diode lets current through in one direction only: from the <b>anode</b> to the <b>cathode</b>, which is marked by the <b>band</b> on the body. Turned around, it blocks.</p><p>Ours is a 1N4001: a rectifier diode good for 1 A and 50 V the wrong way round.</p>',
};
const DROP_CARD: KnowledgeCard = {
  title: 'The 0.7 V toll',
  wiki: 'P–n_junction',
  html: '<p>A silicon diode that conducts always takes about <b>0.6–0.7 V</b> for itself, whatever the current (it rises slowly, to about 0.9 V at 1 A).</p><p>So the rest of the circuit gets 0.7 V less: 9 V battery, 8.3 V left for the resistor.</p>',
};
const SCOPE_CARD: KnowledgeCard = {
  title: 'The oscilloscope',
  wiki: 'Oscilloscope',
  html: '<p>A multimeter shows one number. An <b>oscilloscope</b> draws the voltage over time: up is +, the middle line is 0 V, time runs to the right.</p><p>CH1 (red) is what you look at, GND (black) is the reference. Ours runs on batteries and floats, so GND may go anywhere. Real bench scopes have GND tied to the mains earth.</p>',
};
const AC_CARD: KnowledgeCard = {
  title: 'Alternating current',
  wiki: 'Alternating_current',
  html: '<p>The grey box is a small transformer: <b>AC</b>, 9 V peak, 50 times a second. For half of each cycle the top rail is +, for the other half it is −.</p><p>A DC meter on AC shows the average, close to 0 V: the scope shows what is really going on.</p>',
};

export const DI_ONEWAY: ChallengeDef = {
  id: 'di-oneway',
  title: 'One way only',
  brief: 'Light the LED through a 1N4001 diode in series. Then turn the diode around (select it, Flip) and watch it block.',
  intro: {
    kicker: 'New hex',
    headline: 'Diodes',
    body: 'A diode is a one-way valve for current. The LED is one too: that is the D in its name. A plain diode just does not glow, so it can do the valve’s job in any circuit, and it takes much more current and reverse voltage.',
    tools: ['Diode 1N4001 (band = cathode)', 'Oscilloscope (later in this hex)'],
    knowledge: ['Anode, cathode and the band', 'Forward drop', 'Steering current', 'AC and rectifying'],
  },
  success: 'Band towards −: the diode conducts and the LED glows. Turned around, the diode blocks and the whole battery voltage sits across it, but nothing flows.',
  battery: BATTERY,
  toolbox: [{ kind: 'diode' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    {
      id: 'through',
      label: 'The LED glows, its current flowing through the diode',
      latch: true,
      met: (ctx) => ledSafe(ctx) && diodes(ctx.circuit).some((d) => leds(ctx.circuit).some((l) => isLit(ctx, l) && Math.abs(dState(ctx, d).i - ledCurrent(ctx, l)) < 0.0005)),
    },
    {
      id: 'blocked',
      label: 'Turn the diode around: the LED goes dark',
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
    if (ds.length === 0) return { level: 'info', text: 'Build + → resistor → LED → −, with the diode somewhere in the loop. The band on the diode is its cathode: it points towards −.' };
    if (ds.some((x) => blocksTheLed(ctx, x))) {
      return ctx.latched?.has('through')
        ? { level: 'good', text: 'Blocked: the diode is the wrong way round, so the loop is open. That is what diodes are for.' }
        : { level: 'info', text: 'The diode is in backwards (its band must face −), so it blocks. Select it and press Flip.' };
    }
    if (ledSafe(ctx) && ds.every((x) => Math.abs(dState(ctx, x).i) < 1e-4)) return { level: 'info', text: 'The LED glows, but not through the diode. Put the diode in series: in the same loop, one after another.' };
    if (ledSafe(ctx)) return { level: 'good', text: `Lit through the diode, which takes ${dState(ctx, ds[0]).v.toFixed(2)} V for itself. Now Flip the diode.` };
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
  title: 'The 0.7 V toll',
  brief: 'D1 (a 1N4001) and R1 share the 9 V. Measure the voltage across the diode, then across the resistor. Then flip D1 and measure it again.',
  success: 'Forward, the diode keeps about 0.7 V and the resistor gets the rest. Backwards, nothing flows, so the resistor drops nothing and the whole 9 V sits across the diode.',
  battery: BATTERY,
  initial: DI_DROP_PARTS,
  meter: true,
  toolbox: [],
  goals: [
    {
      id: 'diode',
      label: 'Measure across the conducting diode: about 0.7 V',
      latch: true,
      met: (ctx) => vMode(ctx) && diodes(ctx.circuit).some((d) => dState(ctx, d).i > 1e-3 && probesAcross(ctx, d)) && readV(ctx) > 0.55 && readV(ctx) < 0.85,
    },
    {
      id: 'resistor',
      label: 'Measure across R1: the rest of the 9 V',
      latch: true,
      met: (ctx) => vMode(ctx) && resistors(ctx.circuit).some((r) => probesAcross(ctx, r)) && readV(ctx) > 7.9 && readV(ctx) < 8.7,
    },
    {
      id: 'reverse',
      label: 'Flip D1 and measure it again: the whole battery',
      latch: true,
      met: (ctx) => vMode(ctx) && diodes(ctx.circuit).some((d) => Math.abs(dState(ctx, d).i) < 1e-5 && probesAcross(ctx, d)) && readV(ctx) > 8.5,
    },
  ],
  knowledge: [DROP_CARD, DIODE_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = meterTrouble(ctx) ?? diodeHint(ctx);
    if (t) return t;
    const l = ctx.latched ?? new Set<string>();
    const d1 = diodes(ctx.circuit)[0];
    if (!ctx.meter || ctx.meter.mode !== 'V') return { level: 'info', text: 'Turn the dial to V, then put the probes on both sides of what you measure.' };
    if (d1 && probesAcross(ctx, d1)) {
      if (Math.abs(dState(ctx, d1).i) < 1e-5) return { level: 'good', text: `${readV(ctx).toFixed(2)} V across the blocking diode: nothing flows, so R1 drops nothing and the diode gets the whole battery.` };
      return { level: 'good', text: `${readV(ctx).toFixed(2)} V across the diode. ${l.has('resistor') ? 'Now flip D1 (select it, Flip) and measure again.' : 'Now measure across R1.'}` };
    }
    if (resistors(ctx.circuit).some((r) => probesAcross(ctx, r))) return { level: 'good', text: `${readV(ctx).toFixed(2)} V across R1. Add it to the diode’s drop: the battery’s 9 V.` };
    if (!l.has('diode')) return { level: 'info', text: 'Red probe on the diode’s anode side (column 5), black on its band side (column 9).' };
    if (!l.has('resistor')) return { level: 'info', text: 'Now R1: probes on columns 9 and 14.' };
    return { level: 'info', text: 'Select D1 and press Flip, then measure across it again.' };
  },
};

const STEER_CARD: KnowledgeCard = {
  title: 'Steering with diodes',
  wiki: 'Diode_logic',
  html: '<p>Join two buttons’ outputs with a wire and each one feeds the other’s LED too. Join them with <b>two diodes</b> instead: current can flow from each button into the shared LED, but never back out into the other button’s side.</p><p>That is an OR gate made of diodes, and how alarm panels light a common ALARM lamp.</p>',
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
  title: 'Alarm panel',
  brief: 'Two buttons, DOOR and WINDOW. DOOR lights the yellow LED, WINDOW the green one, and either of them also lights the one red ALARM LED. Diodes keep the two buttons apart.',
  success: 'Each button feeds its own LED directly and the ALARM LED through its own diode. The diodes let current into the shared LED, but never across to the other button’s LED.',
  battery: BATTERY,
  toolbox: [{ kind: 'button' }, { kind: 'diode' }, { kind: 'led', ledColor: 'yellow' }, { kind: 'led', ledColor: 'green' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'table', label: 'DOOR: yellow + red. WINDOW: green + red. Neither: dark', met: (ctx) => steering(ctx).table },
    { id: 'diodes', label: 'Each button reaches the red LED through its own diode', met: (ctx) => steering(ctx).viaDiodes },
    // Latched: wiring it right is not enough, the player must press each button and watch.
    { id: 'door', label: 'Press DOOR: yellow and ALARM light up', latch: true, met: (ctx) => pressedShows(ctx, 'yellow') },
    { id: 'window', label: 'Press WINDOW: green and ALARM light up', latch: true, met: (ctx) => pressedShows(ctx, 'green') },
    noBurnt,
  ],
  knowledge: [STEER_CARD, DIODE_CARD, BUTTON_CARD],
  hint(ctx) {
    const d = diodeHint(ctx) ?? troubleHint(ctx);
    if (d) return d;
    const bs = controls(ctx.circuit);
    if (bs.length < 2) return { level: 'info', text: 'Place two push buttons, DOOR and WINDOW, each fed from the + rail.' };
    if (bs.length > 2 || bs.some((p) => p.kind !== 'button')) return { level: 'info', text: 'Use exactly two push buttons and no other switches.' };
    if (leds(ctx.circuit).filter((p) => (p.ledColor ?? 'red') === 'red').length !== 1) return { level: 'info', text: 'One red ALARM LED, shared by both buttons.' };
    const s = steering(ctx);
    if (s.viaDiodes) {
      const l = ctx.latched ?? new Set<string>();
      const todo = !l.has('door') ? 'DOOR (the yellow one)' : !l.has('window') ? 'WINDOW (the green one)' : null;
      return { level: 'good', text: todo ? `Wired right. Now hold ${todo} and watch the ALARM light up with it.` : 'The alarm lamp follows both buttons; yellow and green stay apart.' };
    }
    if (s.table) return { level: 'info', text: 'It works, but not through diodes. Feed the red LED from each button through a diode, band towards the red LED.' };
    const a = steerState(ctx, new Set([bs[0].id]));
    if (a.colours.has('yellow') && a.colours.has('green')) {
      return { level: 'warn', text: 'One button lights both yellow and green: the two button outputs are joined. Replace that joining wire with a diode from each button to the red LED.' };
    }
    return { level: 'info', text: 'Button → resistor → own LED → −. From each button’s output also a diode (band towards the red LED) to the red LED’s resistor.' };
  },
};

const RECTIFIER_CARD: KnowledgeCard = {
  title: 'Half-wave rectifier',
  wiki: 'Rectifier',
  html: '<p>Put one diode in series with the load and only one half of each cycle gets through: the load sees bumps, never a negative voltage. That is <b>rectifying</b>: AC in, (lumpy) DC out.</p><p>Each bump peaks about 0.7 V lower than the source: the diode’s toll.</p>',
};
const DI_HALF_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['g5', 'g9'], color: '#2856C4' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h9', 'h14'], ohms: 1000 },
  { id: 'w3', kind: 'wire', label: 'W3', legs: ['j14', 'bn14'], color: '#1F1F1F' },
];

export const RE_HALFWAVE: ChallengeDef = {
  id: 're-halfwave',
  title: 'Half a wave',
  brief: 'The source is now AC from a small transformer. Put the scope’s probes across R1 and look at the AC, then replace jumper W2 with a diode and watch half of every wave disappear. Then turn the diode around.',
  intro: {
    kicker: 'New hex · new tool',
    headline: 'Rectifiers',
    body: 'Mains is AC, but electronics wants DC. Diodes do the sorting, a capacitor fills the gaps. To see any of it you need a new instrument: the oscilloscope. A meter gives you one number; a scope draws the voltage as it changes, many times a second.',
    tools: ['Oscilloscope: CH1 (red) and GND (black)', 'AC source, 9 V peak, 50 Hz'],
    knowledge: ['Reading the screen: V/div, time/div', 'AC: + and − in turn', 'Half-wave rectifier'],
  },
  success: 'One diode passes only the halves that push the right way. The load gets bumps of DC, each about 0.7 V short of the peak. Turned around, it passes only the negative halves.',
  battery: AC_9V,
  initial: DI_HALF_PARTS,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'diode' }],
  goals: [
    { id: 'ac', label: 'See the AC across R1: up to +9 V, down to −9 V', latch: true, met: (ctx) => isSwing(traceAcrossAnyResistor(ctx)) },
    {
      id: 'half',
      label: 'A diode in place of W2: only the positive halves are left',
      latch: true,
      met: (ctx) => {
        const t = traceAcrossAnyResistor(ctx);
        return Boolean(t && diodes(ctx.circuit).length > 0 && Math.min(...t) > -0.3 && Math.max(...t) > 7);
      },
    },
    {
      id: 'negative',
      label: 'Turn the diode around: only the negative halves',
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
    const t = traceAcrossAnyResistor(ctx);
    const l = ctx.latched ?? new Set<string>();
    if (!t) return { level: 'info', text: 'Put the scope probes on both ends of R1: red on column 9, black on column 14.' };
    const lo = Math.min(...t);
    const hi = Math.max(...t);
    if (isSwing(t)) return { level: l.has('half') ? 'info' : 'good', text: `A full sine, ${signed(hi, 1)} V to ${signed(lo, 1)} V. Now remove W2 (select it, Remove) and put a diode in its place.` };
    if (lo > -0.3 && hi > 7) return { level: 'good', text: `Only bumps up to ${signed(hi, 1)} V: the diode blocks every negative half. ${l.has('negative') ? '' : 'Now Flip the diode.'}` };
    if (hi < 0.3 && lo < -7) return { level: 'good', text: `Now only the negative halves, down to ${signed(lo, 1)} V.${l.has('half') ? '' : ' Flip it back to see the positive ones.'}` };
    return { level: 'info', text: 'R1 gets nothing: is the loop closed? Source + rail → W1 → (W2 or a diode) → R1 → W3 → − rail.' };
  },
};

// ====================================================================== Zener

const zeners = (c: Circuit): Part[] => diodes(c, 'zener');
const ZENER_CARD: KnowledgeCard = {
  title: 'Zener diode',
  wiki: 'Zener_diode',
  html: '<p>Forward, a zener is an ordinary diode (0.7 V). Backwards it blocks, until the voltage reaches its <b>zener voltage</b>: then it conducts, and holds that voltage almost exactly, whatever the current.</p><p>Ours is a BZX55C5V1: 5.1 V, at most 0.5 W.</p>',
};
const ZENER_R_CARD: KnowledgeCard = {
  title: 'The series resistor',
  wiki: 'Zener_diode#Voltage_shifter',
  html: '<p>A zener straight on a battery would try to pull the battery down to 5.1 V and burn. A <b>resistor</b> in series takes the difference: (9 − 5.1) V across it, so the current is 3.9 V ÷ R.</p><p>Band (cathode) towards +: the zener works backwards on purpose.</p>',
};

export const ZN_REG: ChallengeDef = {
  id: 'zn-reg',
  title: 'Steady 5 V',
  brief: 'Make a 5.1 V supply from the 9 V battery: a resistor and the BZX55C5V1 zener, band towards +. Measure the zener’s voltage. Then flip it, and measure again.',
  intro: {
    kicker: 'Side hex',
    headline: 'Zener',
    body: 'Most diodes must never break down. A zener is made to: backwards, it conducts at one precise voltage and holds it there. One zener and one resistor make a simple voltage regulator.',
    tools: ['Zener diode BZX55C5V1 (5.1 V)', 'Multimeter'],
    knowledge: ['Breakdown on purpose', 'The series resistor', 'Regulating under load'],
  },
  success: 'Backwards, the zener holds 5.1 V and the resistor drops the other 3.9 V. Forwards it is just a diode: 0.7 V.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'zener' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    {
      id: 'reg',
      label: 'The zener (band to +, through a resistor): the meter across it reads about 5.1 V',
      latch: true,
      met: (ctx) => vMode(ctx) && zeners(ctx.circuit).some((z) => dState(ctx, z).i < -1e-3 && probesAcross(ctx, z)) && readV(ctx) > 4.9 && readV(ctx) < 5.3,
    },
    {
      id: 'fwd',
      label: 'Flip the zener and measure: just 0.7 V forward',
      latch: true,
      met: (ctx) => vMode(ctx) && zeners(ctx.circuit).some((z) => dState(ctx, z).i > 1e-3 && probesAcross(ctx, z)) && readV(ctx) > 0.55 && readV(ctx) < 0.95,
    },
    noBurnt,
  ],
  knowledge: [ZENER_CARD, ZENER_R_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = meterTrouble(ctx) ?? diodeHint(ctx);
    if (t) return t;
    const z = zeners(ctx.circuit)[0];
    if (!z) return { level: 'info', text: 'Build + rail → resistor → zener → − rail, with the zener’s band (cathode) on the resistor’s side.' };
    const s = dState(ctx, z);
    const hot = resistors(ctx.circuit).find((r) => ctx.sim.hotResistors.has(r.id));
    if (hot) return { level: 'warn', text: `${hot.label} is getting hot: pick a bigger resistor.` };
    if (s.i < -1e-3) {
      if (probesAcross(ctx, z) && vMode(ctx)) return { level: 'good', text: `${readV(ctx).toFixed(2)} V across the zener, ${formatAmps(-s.i)} through it. Now Flip it and measure again.` };
      return { level: 'info', text: `The zener holds ${(-s.v).toFixed(2)} V. Measure it: dial to V, probes on both of its legs.` };
    }
    if (s.i > 1e-3) {
      if (probesAcross(ctx, z) && vMode(ctx)) return { level: 'good', text: `${readV(ctx).toFixed(2)} V: forward, a zener is just a diode.` };
      return { level: 'info', text: 'The zener is forward (band towards −): measure across it, then flip it.' };
    }
    return { level: 'info', text: 'Nothing flows through the zener yet. + rail → resistor → zener → − rail.' };
  },
};

const ZN_LOAD_PARTS: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'j5'], color: '#C9281C' },
  { id: 'r1', kind: 'resistor', label: 'R1', legs: ['h5', 'h10'], ohms: 1000 },
  { id: 'z1', kind: 'zener', label: 'D1', legs: ['g13', 'g10'] },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['j13', 'bn13'], color: '#1F1F1F' },
];
const LOAD_CARD: KnowledgeCard = {
  title: 'Sharing the current',
  wiki: 'Voltage_regulator#Zener_regulator',
  html: '<p>The series resistor lets through (9 − 5.1) V ÷ R. The <b>load</b> takes what it needs; the zener takes the rest. If the load wants more than the resistor passes, the zener gets nothing, stops regulating, and the voltage sags.</p><p>So: pick R small enough for the load, but keep the zener under its 0.5 W.</p>',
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
  title: 'Under load',
  brief: 'R1 and the zener make 5.1 V at column 10. Power an LED (with its own resistor) from that 5.1 V, and keep the zener regulating: at least 1 mA must still go through it.',
  success: 'The series resistor feeds both: the LED takes its share, the zener the rest, and as long as the zener gets something, the voltage stays at 5.1 V.',
  battery: BATTERY,
  initial: ZN_LOAD_PARTS,
  meter: true,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'lit', label: 'An LED glows, fed from the zener’s 5.1 V', met: (ctx) => ledSafe(ctx) && Boolean(zeners(ctx.circuit).find((z) => zenerFeeds(ctx, z))) },
    { id: 'reg', label: 'The zener still regulates: 1 mA or more through it', met: (ctx) => ledSafe(ctx) && Boolean(zenerHolds(ctx)) },
    {
      id: 'measured',
      label: 'With the LED on, the meter across the zener reads 5.1 V',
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
    const t = meterTrouble(ctx) ?? diodeHint(ctx) ?? troubleHint(ctx);
    if (t) return t;
    const z = zeners(ctx.circuit)[0];
    if (!z) return { level: 'info', text: 'The zener is gone: put one back, band (cathode) on column 10.' };
    const s = dState(ctx, z);
    if (!ledSafe(ctx)) return { level: 'info', text: 'Hang the LED on the 5.1 V node: column 10 → resistor → LED → − rail.' };
    if (!zenerFeeds(ctx, z)) return { level: 'info', text: 'The LED must take its current from the zener’s node (column 10), all of it coming through one resistor from +.' };
    if (s.i > -1e-3) {
      const r1 = resistors(ctx.circuit).find((r) => r.legs.includes('h5' as HoleId));
      return {
        level: 'warn',
        text: `The zener gets ${formatAmps(Math.max(0, -s.i))} and the node sags to ${(-s.v).toFixed(2)} V: ${r1 ? `${ohmsText(r1)} passes only ${formatAmps(3.9 / (r1.ohms ?? 1000))}, and` : ''} the LED wants more. Use a smaller series resistor.`,
      };
    }
    return { level: 'good', text: `5.1 V holds: the LED takes ${formatAmps(ledCurrent(ctx, leds(ctx.circuit).find((l) => isLit(ctx, l))!))}, the zener ${formatAmps(-s.i)}. Check it with the meter.` };
  },
};

// ====================================================================== Bridge

const BRIDGE_CARD: KnowledgeCard = {
  title: 'The bridge',
  wiki: 'Diode_bridge',
  html: '<p>Four diodes in a ring. The AC goes into the two corners where a band meets a plain end; the load hangs between the corner with two bands (+) and the one with none (−).</p><p>Whichever way the source pushes, two diodes steer the current through the load the same way. Cost: two diode drops, about 1.4 V.</p>',
};
const fullWave = (t: number[] | null): boolean => Boolean(t && Math.min(...t) > -0.3 && Math.max(...t) > 6.5 && t.filter((v) => v > 1).length >= t.length * 0.7);
const acrossSource = (ctx: GoalCtx): boolean => {
  const r = ctx.reading;
  const nl = ctx.sim.netlist;
  return Boolean(r?.redNet && r.blackNet && [r.redNet, r.blackNet].sort().join() === [nl.plus, nl.minus].sort().join());
};

export const BR_FULL: ChallengeDef = {
  id: 'br-full',
  title: 'Full wave',
  brief: 'Look at the AC source on the scope. Then build a bridge of four 1N4001 diodes that feeds R1 with both halves of the wave, always the same way round.',
  intro: {
    kicker: 'Side hex',
    headline: 'Bridge',
    body: 'One diode throws half of the AC away. Four of them, in a ring called a bridge, flip the negative half over, so the load gets twice as many bumps. Every mains adapter has one.',
    tools: ['Four 1N4001 diodes', 'Oscilloscope'],
    knowledge: ['The diode bridge', 'Two drops: 1.4 V', 'Reversed batteries'],
  },
  success: 'Two diodes conduct on each half: the load gets every bump, all positive, each about 1.4 V short of the source’s peak.',
  battery: AC_9V,
  initial: [{ id: 'r1', kind: 'resistor', label: 'R1', legs: ['c20', 'c25'], ohms: 1000 }],
  meter: true,
  instrument: 'scope',
  meterStart: { mode: 'V', red: { hole: 'bp10' }, black: { hole: 'bn10' } },
  toolbox: [{ kind: 'diode' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'source', label: 'Look at the source: probes on the two rails', latch: true, met: (ctx) => acrossSource(ctx) && isSwing(ctx.sim.scope) },
    { id: 'full', label: 'Across R1: every half-wave, all of them positive', latch: true, met: (ctx) => fullWave(traceAcrossAnyResistor(ctx)) },
    noBurnt,
  ],
  knowledge: [BRIDGE_CARD, SCOPE_CARD, AC_CARD],
  hint(ctx) {
    const d = diodeHint(ctx);
    if (d) return d;
    const l = ctx.latched ?? new Set<string>();
    if (!l.has('source')) return { level: 'info', text: 'The probes are on the two rails: that is the AC source itself, swinging + and −.' };
    const t = traceAcrossAnyResistor(ctx);
    if (!t) return { level: 'info', text: 'Build the bridge, then put the probes across R1: red on its + corner side, black on the − side.' };
    const lo = Math.min(...t);
    const hi = Math.max(...t);
    if (fullWave(t)) return { level: 'good', text: `Every bump, up to ${signed(hi, 1)} V: two drops (about 1.4 V) below the source’s 9 V.` };
    if (hi < 0.3 && lo < -6.5 && t.filter((v) => v < -1).length >= t.length * 0.7) return { level: 'info', text: 'Full wave, but upside down: swap the probes, or the load’s + and − corners.' };
    if (lo > -0.3 && hi > 6.5) return { level: 'info', text: 'Only every other bump: one half of the bridge works. Check the other pair of diodes: each AC corner needs one diode going to + and one coming from −.' };
    if (isSwing(t)) return { level: 'info', text: 'R1 still sees raw AC: it hangs straight on the source. Between the AC and R1 there must be the bridge.' };
    return { level: 'info', text: 'Each rail feeds a corner: one diode from it to the + corner (band towards +), one from the − corner to it (band towards the rail).' };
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
  title: 'Either way round',
  brief: 'Put a diode bridge in front of the LED, so it lights whichever way round the battery is connected. Use “Swap battery” above the board to try both ways.',
  success: 'The bridge sorts the polarity out: whatever comes in, + always reaches the LED’s anode. Many devices protect themselves from a backwards battery like this, at the cost of 1.4 V.',
  battery: BATTERY,
  reversible: true,
  toolbox: [{ kind: 'diode' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'both', label: 'The same LED glows with the battery either way round', met: litBothWays },
    { id: 'fwd', label: 'See it glow the normal way', latch: true, met: (ctx) => litBothWays(ctx) && !isReversed(ctx) },
    { id: 'rev', label: 'Swap the battery: still glowing', latch: true, met: (ctx) => litBothWays(ctx) && isReversed(ctx) },
    noBurnt,
  ],
  knowledge: [BRIDGE_CARD, DIODE_CARD],
  hint(ctx) {
    const d = diodeHint(ctx) ?? troubleHint(ctx);
    if (d) return d;
    if (litBothWays(ctx)) return { level: 'good', text: `Lit either way. ${isReversed(ctx) ? 'Battery reversed: the other two diodes conduct now.' : 'Press “Swap battery” and watch.'}` };
    if (ledSafe(ctx)) return { level: 'info', text: 'It glows this way round. Press “Swap battery”: does it still? The bridge needs all four diodes.' };
    if (diodes(ctx.circuit).length < 4) return { level: 'info', text: 'Build a bridge of four diodes: the rails go to the two AC corners, the LED and its resistor between the + corner (two bands) and the − corner.' };
    return circuitHint(ctx);
  },
};

// ====================================================================== Flyback

const FLYBACK_CARD: KnowledgeCard = {
  title: 'The coil’s kick',
  wiki: 'Inductive_kickback',
  html: '<p>A coil stores energy in its magnetic field and fights any change of its current. Cut the current off and, for a split second, the coil keeps pushing it: through anything, at any voltage. Hundreds of volts arc across the opening contact.</p><p>That spark eats button contacts and kills transistors.</p>',
};
const FLYBACK_DIODE_CARD: KnowledgeCard = {
  title: 'The flyback diode',
  wiki: 'Flyback_diode',
  html: '<p>A diode across the coil, <b>band towards +</b>. While the coil is powered, it is reversed and does nothing. When the supply is cut, the coil’s current simply circles through it and dies away at under a volt.</p><p>Backwards, it shorts the supply the moment you press the button.</p>',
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
  title: 'Catch the kick',
  brief: 'The scope watches the relay coil and waits for one event. Press PB1 and let go: catch the coil’s kick. Then fit a 1N4001 across the coil, band towards +, and catch the release again. The relay must still click in.',
  intro: {
    kicker: 'Side hex',
    headline: 'Flyback',
    body: 'Coils hate sudden change. Switch a relay off and its coil kicks back with hundreds of volts for a split second. Fast enough to miss with a meter, but a scope in single-shot mode catches it.',
    tools: ['Scope in single-shot mode', 'Diode 1N4001'],
    knowledge: ['Why coils kick', 'The flyback diode', 'Single-shot capture'],
  },
  success: 'Without the diode, the coil’s current had nowhere to go and the voltage shot up until the contact arced. With it, the current circles through the diode and fades away in a fraction of a millisecond, at under a volt. Every relay driver has one.',
  battery: BATTERY,
  initial: FB_PARTS,
  meter: true,
  instrument: 'scope',
  scopeSingle: true,
  meterStart: { mode: 'V', red: { hole: 'i10' }, black: { hole: 'i11' } },
  toolbox: [{ kind: 'diode' }],
  goals: [
    { id: 'kick', label: 'Press and release PB1: the scope catches a kick of hundreds of volts', latch: true, met: (ctx) => Math.abs(ctx.capture?.kick ?? 0) > 50 },
    {
      id: 'tamed',
      label: 'With a flyback diode: the next release kicks less than 2 V',
      latch: true,
      met: (ctx) => Boolean(ctx.latched?.has('kick') && ctx.capture && Math.abs(ctx.capture.kick) < 2 && flybackFitted(ctx)),
    },
    {
      id: 'clicks',
      label: 'With the diode fitted, the relay still pulls in',
      latch: true,
      met: (ctx) => flybackFitted(ctx) && buttonsHeld(ctx.circuit) && relaysOn(ctx.circuit).some((r) => relayClosed(ctx, r)),
    },
  ],
  knowledge: [FLYBACK_CARD, FLYBACK_DIODE_CARD, SCOPE_CARD],
  hint(ctx) {
    const d = diodeHint(ctx);
    if (d) {
      return ctx.sim.newlyBurnt.some((id) => ctx.circuit.parts.find((p) => p.id === id)?.kind === 'diode')
        ? { level: 'bad', text: 'Pop! The diode was in backwards: band towards −, it shorted the coil’s supply the moment the button closed. Remove it and fit a fresh one, band to the button’s side.' }
        : d;
    }
    const burnt = ctx.circuit.parts.find((p) => p.burnt);
    if (burnt) return { level: 'warn', text: `${burnt.label} is burnt out. Remove it (select it, Delete) and fit a fresh one.` };
    const c = ctx.capture;
    const l = ctx.latched ?? new Set<string>();
    if (!c) return { level: 'info', text: 'Hold PB1 (the relay clicks in), then let go and look at the scope.' };
    if (Math.abs(c.kick) > 50) {
      return l.has('tamed')
        ? { level: 'info', text: `${signed(c.kick, 0)} V again: the diode is missing.` }
        : { level: 'good', text: `Caught: ${signed(c.kick, 0)} V, from a 9 V circuit! Now fit a diode across the coil (columns 8 to 11 work): band on the button’s side.` };
    }
    if (flybackFitted(ctx)) return { level: 'good', text: `Kick tamed: ${signed(c.kick, 2)} V. The coil’s current fades through the diode in about ${c.tauMs.toFixed(2)} ms.` };
    return { level: 'info', text: 'Press and release PB1 to catch another.' };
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
  title: 'Drops that hardly move',
  wiki: 'Diode#Voltage_reference',
  html: '<p>A conducting diode’s drop changes only about 0.06 V for <b>ten times</b> the current. Three in series make a rough voltage reference: about 2 V, almost whatever the resistor.</p><p>A resistor would do the opposite: ten times the current, ten times the voltage.</p>',
};

export const DI_STACK: ChallengeDef = {
  id: 'di-stack',
  title: 'Stack of drops',
  brief: 'Build + → resistor → three 1N4001 diodes in series → −, and measure across all three diodes: about 2 V. Then change the resistor so ten times less current flows, and measure again.',
  success: 'Ten times less current, yet the stack’s voltage dropped by only a couple of tenths of a volt. That is why diodes (and LEDs) need a resistor to set their current, and why a string of them makes a cheap voltage reference.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'diode' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 4700 }],
  goals: [
    { id: 'big', label: 'With 470 Ω feeding it (about 15 mA): measure across the stack', latch: true, met: (ctx) => (measuredStack(ctx)?.i ?? 0) > 0.01 },
    { id: 'small', label: 'With 4.7 kΩ (about 1.5 mA): measure it again', latch: true, met: (ctx) => { const m = measuredStack(ctx); return Boolean(m && m.i < 0.003); } },
    noBurnt,
  ],
  knowledge: [STACK_CARD, DROP_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = meterTrouble(ctx) ?? diodeHint(ctx);
    if (t) return t;
    const m = measuredStack(ctx);
    if (m) return { level: 'good', text: `${m.v.toFixed(2)} V across the stack at ${formatAmps(m.i)}. ${ctx.latched?.has('big') && ctx.latched?.has('small') ? '' : 'Now swap the resistor and measure again.'}` };
    const on = diodes(ctx.circuit).filter((d) => dState(ctx, d).i > 5e-4);
    if (on.length >= 3) return { level: 'info', text: 'The diodes conduct. Dial to V, red probe on the first diode’s anode, black on the last one’s band side.' };
    if (diodes(ctx.circuit).some((d) => blocking(ctx, d))) return { level: 'info', text: 'A diode is in backwards and blocks the chain: every band must point towards −.' };
    return { level: 'info', text: 'Chain them band to plain end: + → resistor → D → D → D → −, every band towards −.' };
  },
};

const blocking = (ctx: GoalCtx, d: Part): boolean => Math.abs(dState(ctx, d).i) < 1e-5 && dState(ctx, d).v < -0.5;

// ====================================================================== Diode Logic

const AND_CARD: KnowledgeCard = {
  title: 'A diode AND gate',
  wiki: 'Diode_logic#AND_logic_gate',
  html: '<p>A resistor pulls the output up to +. Each input hangs on it through a diode, band towards the input. Any input at − pulls the output down to 0.7 V, through its diode. Only when <b>every</b> input is at +, the diodes block and the output stays high: AND.</p><p>The change-over switches are the inputs: COM goes to the diode, A and B to − and +.</p>',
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
  title: 'AND from diodes',
  brief: 'Two change-over switches are the inputs, one LED the output. Make the LED light only in one combination of the two switches (both “on”), with two diodes and a pull-up resistor, not by putting the switches in series.',
  intro: {
    kicker: 'Side hex',
    headline: 'Diode Logic',
    body: 'Before transistors were cheap, computers did their logic with diodes and resistors. The alarm panel was already an OR gate; now build an AND.',
    tools: ['Change-over switches as inputs', 'Diode 1N4001'],
    knowledge: ['Pull-up resistor', 'Diode AND', 'Diode OR'],
  },
  success: 'Any input at − pulls the output down through its diode; only with both at + do the diodes block and the pull-up lights the LED. One resistor and a diode per input: an AND gate.',
  battery: BATTERY,
  toolbox: [{ kind: 'spdt' }, { kind: 'diode' }, { kind: 'led' }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'and', label: 'The LED lights in only one of the four switch positions, the others pulled down through a diode', met: diodeAnd },
    { id: 'on', label: 'Flip the switches: see the LED on', latch: true, met: (ctx) => diodeAnd(ctx) && ledSafe(ctx) },
    { id: 'off', label: 'Flip one back: the LED goes off', latch: true, met: (ctx) => Boolean(ctx.latched?.has('on')) && diodeAnd(ctx) && !ledLit(ctx) },
    noBurnt,
  ],
  knowledge: [AND_CARD, STEER_CARD, SPDT_CARD],
  hint(ctx) {
    const d = diodeHint(ctx) ?? troubleHint(ctx);
    if (d) return d;
    const cs = controls(ctx.circuit);
    if (cs.length < 2) return { level: 'info', text: 'Place two change-over switches: COM (middle) is the input’s output, A to the − rail, B to the + rail.' };
    if (cs.length > 2 || cs.some((p) => p.kind !== 'spdt')) return { level: 'info', text: 'Exactly two change-over switches, no other switches or buttons.' };
    if (diodeAnd(ctx)) {
      const l = ctx.latched ?? new Set<string>();
      if (!l.has('on')) return { level: 'good', text: 'Wired as an AND. Flip both switches to their “on” side and watch the LED.' };
      if (!l.has('off')) return { level: 'good', text: 'On! Now flip one switch back.' };
      return { level: 'good', text: 'An AND gate from two diodes and a resistor.' };
    }
    return { level: 'info', text: '+ rail → 1 kΩ → output node → LED → −. From the output node, a diode to each switch’s COM, band towards COM.' };
  },
};

// ====================================================================== Rectifiers: capacitors

const caps = (c: Circuit): Part[] => c.parts.filter((p) => p.kind === 'capacitor' && !p.burnt);
const rippleOf = (t: number[]): number => Math.max(...t) - Math.min(...t);
const SMOOTH_CARD: KnowledgeCard = {
  title: 'A reservoir',
  wiki: 'Rectifier#Rectifier_output_smoothing',
  html: '<p>A capacitor across the load fills up at every peak and, while the diode blocks, feeds the load from what it stored. The bumps become a nearly flat DC with a small saw-tooth on top: the <b>ripple</b>.</p>',
};
const CAP_CARD: KnowledgeCard = {
  title: 'Electrolytic capacitors',
  wiki: 'Electrolytic_capacitor',
  html: '<p>Big values (µF and more) in a small can, but <b>polarised</b>: the stripe marks the <b>−</b> leg. Backwards, the thin oxide layer breaks down, the can heats up and pops.</p><p>Ours are rated 25 V.</p>',
};
const RIPPLE_CARD: KnowledgeCard = {
  title: 'How big a capacitor?',
  wiki: 'Ripple_(electrical)',
  html: '<p>Between peaks the capacitor alone feeds the load: ripple ≈ <b>I ÷ (f × C)</b>. A half-wave rectifier on 50 Hz refills 50 times a second: 10 mA from 100 µF sags 10 mA ÷ (50 × 100 µF) = 2 V. Twice the current, twice the ripple; twice the capacitance, half.</p>',
};
const capHint = (ctx: GoalCtx): Hint | null => {
  const popped = ctx.sim.newlyBurnt.map((id) => ctx.circuit.parts.find((p) => p.id === id)).find((p) => p?.kind === 'capacitor');
  if (popped) return { level: 'bad', text: `Bang! ${popped.label} went in backwards and popped. The stripe marks −: it goes to the − rail side, the other leg to the diode’s band side.` };
  const dead = ctx.circuit.parts.find((p) => p.kind === 'capacitor' && p.burnt);
  if (dead) return { level: 'warn', text: `${dead.label} is ruined. Remove it (select it, Delete) and fit a fresh one, stripe to −.` };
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
  title: 'Fill the gaps',
  brief: 'A half-wave rectifier feeds R1. Look at its bumps on the scope, then add a capacitor across R1 (stripe to −) so the ripple drops under 0.5 V.',
  success: 'The capacitor tops up at every peak and carries R1 through the gaps: nearly flat DC, just a small saw-tooth left.',
  battery: AC_9V,
  initial: RE_HALF_PARTS,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'capacitor', uf: 10 }, { kind: 'capacitor', uf: 100 }, { kind: 'capacitor', uf: 470 }],
  goals: [
    {
      id: 'bumps',
      label: 'Look at R1 without a capacitor: bumps',
      latch: true,
      met: (ctx) => {
        const t = traceAcrossAnyResistor(ctx);
        return Boolean(t && Math.min(...t) > -0.3 && Math.min(...t) < 1 && Math.max(...t) > 7);
      },
    },
    {
      id: 'smooth',
      label: 'With a capacitor: ripple under 0.5 V',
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
    const t = traceAcrossAnyResistor(ctx);
    if (!t) return { level: 'info', text: 'Put the scope probes across R1: red on column 9, black on column 14.' };
    const r = rippleOf(t);
    if (caps(ctx.circuit).length === 0) return { level: 'info', text: `Bumps from 0 to ${signed(Math.max(...t), 1)} V. Add a capacitor: + leg on column 9, − leg (stripe) to the − rail.` };
    if (r < 0.5) return { level: 'good', text: `Ripple ${r.toFixed(2)} V on ${signed(Math.max(...t), 1)} V: smooth enough.` };
    return { level: 'info', text: `Ripple ${r.toFixed(2)} V: the capacitor empties too far between peaks. Try a bigger one.` };
  },
};

export const RE_LOAD: ChallengeDef = {
  id: 're-load',
  title: 'Heavy load',
  brief: 'R1 is now 220 Ω: it takes four times the current, and the 100 µF capacitor cannot keep up. Get the ripple across R1 under 1 V, without changing R1.',
  success: 'More current drains the capacitor faster between peaks: the ripple grows with the load. A bigger reservoir (or several in parallel) brings it back down.',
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
      label: 'See the big ripple with 100 µF',
      latch: true,
      met: (ctx) => {
        const t = traceAcrossLoad(ctx);
        return Boolean(t && rippleOf(t) > 2);
      },
    },
    {
      id: 'fixed',
      label: 'Ripple across the 220 Ω under 1 V',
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
    const t = traceAcrossLoad(ctx);
    if (!t) return { level: 'info', text: 'Put the scope probes across the 220 Ω R1: columns 9 and 14.' };
    const r = rippleOf(t);
    if (Math.min(...t) > 5 && r < 1) return { level: 'good', text: `Ripple ${r.toFixed(2)} V: the bigger reservoir holds up under the load.` };
    const total = caps(ctx.circuit).reduce((sum, c) => sum + (c.uf ?? 0), 0);
    return { level: 'info', text: `Ripple ${r.toFixed(2)} V with ${total} µF. Ripple ≈ I ÷ (f × C): about 37 mA ÷ 50 Hz ÷ 1 V says you need around 750 µF. Capacitors in parallel add up.` };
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
  title: 'Steady 5 V from AC',
  brief: 'Build a little bench supply from the AC: a bridge of four diodes, a capacitor across its output, then a resistor and the BZX55C5V1 zener. The scope across the zener must show a flat 5.1 V: ripple under 0.15 V.',
  intro: {
    kicker: 'Side hex',
    headline: 'Bench Supply',
    body: 'Everything from the last few hexes in one circuit: the bridge rectifies, the capacitor smooths, the zener irons out what ripple is left. This is how simple power supplies were built for decades.',
    tools: ['Diodes 1N4001', 'Electrolytic capacitors', 'Zener BZX55C5V1'],
    knowledge: ['Rectify, smooth, regulate', 'Ripple through a zener'],
  },
  success: 'Rectified, smoothed, regulated: the capacitor turns the bumps into DC with a little ripple, and the zener holds 5.1 V while the ripple lands on the series resistor.',
  battery: AC_9V,
  meter: true,
  instrument: 'scope',
  toolbox: [{ kind: 'diode' }, { kind: 'capacitor', uf: 470 }, { kind: 'capacitor', uf: 1000 }, { kind: 'resistor', ohms: 220 }, { kind: 'zener' }],
  goals: [
    { id: 'steady', label: 'A flat 5.1 V across the zener: ripple under 0.15 V', latch: true, met: (ctx) => caps(ctx.circuit).length > 0 && diodes(ctx.circuit).length >= 4 && steady5(traceAcrossZener(ctx)) },
    noBurnt,
  ],
  knowledge: [
    {
      title: 'Rectify, smooth, regulate',
      wiki: 'Power_supply#Linear_power_supply',
      html: '<p><b>Bridge</b>: AC in, bumps out. <b>Capacitor</b> across the bridge’s + and −: bumps to DC with ripple. <b>Resistor + zener</b> (band to +): the zener holds 5.1 V, the resistor takes the rest, ripple included.</p>',
    },
    BRIDGE_CARD,
    RIPPLE_CARD,
    ZENER_R_CARD,
  ],
  hint(ctx) {
    const h = capHint(ctx) ?? diodeHint(ctx);
    if (h) return h;
    const t = traceAcrossZener(ctx);
    if (diodes(ctx.circuit).length < 4) return { level: 'info', text: 'Start with the bridge: four diodes, the rails into the two AC corners.' };
    if (caps(ctx.circuit).length === 0) return { level: 'info', text: 'Now the capacitor, across the bridge’s + corner (two bands) and − corner, stripe to −.' };
    if (zeners(ctx.circuit).length === 0) return { level: 'info', text: 'Last stage: + corner → 220 Ω → zener (band towards the resistor) → − corner.' };
    if (!t) return { level: 'info', text: 'Put the scope across the zener.' };
    if (steady5(t)) return { level: 'good', text: `${signed(Math.min(...t.map(Math.abs)), 2)}–${signed(Math.max(...t.map(Math.abs)), 2)} V: rock steady.` };
    return { level: 'info', text: `The zener sees ${signed(Math.min(...t), 2)} to ${signed(Math.max(...t), 2)} V. It must be backwards (band to +) and fed through the resistor from the capacitor.` };
  },
};

// ====================================================================== RLC Passives

/** Capacitors that hold their charge from moment to moment: every challenge here runs on the bench clock. */
const RLC_CAP_CARD: KnowledgeCard = {
  title: 'A capacitor stores charge',
  wiki: 'Capacitor',
  html: '<p>Two plates with an insulator between: push current in and charge piles up, the voltage across it rises. Cut it off and the charge stays: a <b>capacitor holds its voltage</b> until something drains it.</p><p>How much: <b>Q = C × V</b>. 1000 µF at 9 V holds 9 mC.</p>',
};
const TAU_CARD: KnowledgeCard = {
  title: 'The time constant τ = R × C',
  wiki: 'RC_time_constant',
  html: '<p>Through a resistor a capacitor fills fast at first, then slower and slower. After <b>τ = R × C</b> it has <b>63 %</b>, after 3τ 95 %, after 5τ it is as good as full.</p><p>1 kΩ × 1000 µF = 1 s. 10 kΩ × 470 µF = 4.7 s. Emptying through a resistor follows the same curve downwards.</p>',
};
const INRUSH_CARD: KnowledgeCard = {
  title: 'Inrush',
  wiki: 'Inrush_current',
  html: '<p>An empty capacitor is, for a moment, a short circuit: straight across a battery it gulps amps. A resistor in front of it keeps the charging current sane, and sets how fast it fills.</p>',
};
const DISCHARGE_CARD: KnowledgeCard = {
  title: 'Running on the reservoir',
  wiki: 'RC_circuit',
  html: '<p>With the battery gone, the capacitor alone feeds the LED. It sags as it empties, and the LED dims and goes out once it falls under about 2.5 V.</p><p>Longer glow: more capacitance (two in parallel add up), or more resistance (less current, slower drain, dimmer light).</p>',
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
      ? { level: 'bad', text: `Bang! ${popped.label} was in backwards. The stripe marks −: towards the − rail.` }
      : { level: 'bad', text: `Bang! ${popped.label} is rated ${popped.ratedV ?? 25} V and got ${v.toFixed(1)} V.` };
  }
  const dead = ctx.circuit.parts.find((p) => p.kind === 'capacitor' && p.burnt);
  if (dead) return { level: 'warn', text: `${dead.label} is ruined. Remove it (select it, Delete) and fit a fresh one.` };
  if (ctx.sim.short && ctx.circuit.parts.some(isCap)) return { level: 'warn', text: 'An empty capacitor straight across the battery gulps amps for a moment. Charge it through a resistor.' };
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
    text: `${cap.label} is in series: current only flows while it fills, then it blocks, and with the button released it has no way to empty. Put its stripe (−) on the − rail and its + leg on the node after the button; the resistor and LED go from that same node to −.`,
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
  title: 'Charge and hold',
  brief: 'Charge the 1000 µF capacitor from the battery through the 1 kΩ resistor and a switch, with the meter across it. Then switch off: does it keep its charge?',
  intro: {
    kicker: 'New hex',
    headline: 'RLC Passives',
    body: 'Resistors you know. Capacitors store charge and inductors fight change: things that fill up and drain away over time. On this bench the clock runs, so you can watch it happen.',
    tools: ['Electrolytic capacitor 1000 µF (stripe = −)', 'The meter, to watch it fill'],
    knowledge: ['Charge piles up: the voltage rises', 'A capacitor holds its voltage', 'Why a resistor in front'],
  },
  success: 'It climbed quickly, then more and more slowly towards 9 V, and with the battery cut off it simply kept it: a capacitor holds its charge until something drains it.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'switch' }, { kind: 'resistor', ohms: 1000 }, { kind: 'capacitor', uf: 1000 }],
  goals: [
    {
      id: 'charged',
      label: 'Charge it: the meter across the capacitor reads over 8.5 V',
      latch: true,
      met: (ctx) => ctx.circuit.parts.some((c) => isCap(c) && probesAcross(ctx, c) && ctx.meter?.mode === 'V' && Math.abs(ctx.reading?.value ?? 0) >= 8.5),
    },
    {
      id: 'held',
      label: 'Switch off: it still holds over 8 V, 3 s later',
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
      return { level: 'info', text: `${cap.label}’s stripe (−) goes on the − rail; its + leg gets the charge through the 1 kΩ.` };
    if (!cap) return { level: 'info', text: '+ rail → switch → 1 kΩ → capacitor (+ leg) → stripe (−) to the − rail.' };
    const v = capVolts(cap);
    if (!ctx.latched?.has('charged')) {
      if (ctx.meter?.mode !== 'V' || !probesAcross(ctx, cap)) return { level: 'info', text: `Set the meter to V and put the probes on ${cap.label}’s legs (red on +, black on the stripe side).` };
      if (v < 0.05) return { level: 'info', text: 'Empty. Close the switch and watch the meter climb.' };
      return { level: 'info', text: `${v.toFixed(2)} V and rising, slower and slower: τ = 1 kΩ × 1000 µF = 1 s.` };
    }
    if (!batteryIdle(ctx)) return { level: 'good', text: `Charged to ${v.toFixed(2)} V. Now switch off (or pull the resistor out).` };
    return { level: 'good', text: `The battery is cut off, ${cap.label} still holds ${v.toFixed(2)} V.` };
  },
};

export const RLC_FADE: ChallengeDef = {
  id: 'rlc-fade',
  title: 'Slow goodbye',
  brief: 'A press of the button lights the LED. Make it stay lit for at least 1.5 s after you let go, on the energy a capacitor stored.',
  success: 'While the button is down the battery lights the LED and fills the capacitor; let go and the capacitor takes over, sagging slowly. Bigger C or more R: a longer goodbye.',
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
    { id: 'on', label: 'Hold the button: the LED lights', latch: true, met: (ctx) => ledLit(ctx) && !batteryIdle(ctx) },
    { id: 'glow', label: 'Let go: it stays lit 1.5 s on the capacitor alone', holdS: 1.5, latch: true, met: (ctx) => ledLit(ctx) && batteryIdle(ctx) },
    noBurnt,
  ],
  knowledge: [DISCHARGE_CARD, TAU_CARD, INRUSH_CARD],
  hint(ctx) {
    const h = rlcCapHint(ctx) ?? troubleHint(ctx) ?? seriesCapHint(ctx);
    if (h) return h;
    const cap = ctx.circuit.parts.find(isCap);
    if (!cap) return { level: 'info', text: 'Button from +, then 100 Ω to a node. From that node: the capacitor to − (stripe down), and a resistor + LED to −.' };
    if (ledLit(ctx) && batteryIdle(ctx)) return { level: 'good', text: `Glowing on ${cap.label}: ${capVolts(cap).toFixed(2)} V left…` };
    if (ctx.latched?.has('on') && !ledLit(ctx) && batteryIdle(ctx) && capVolts(cap) > 0.5)
      return { level: 'info', text: `It went dark with ${capVolts(cap).toFixed(1)} V left: the LED needs about 2.5 V. More capacitance, or a bigger resistor in front of the LED, stretches the goodbye.` };
    if (!ctx.latched?.has('on')) return { level: 'info', text: 'Press and hold the button: the LED should light and the capacitor fill.' };
    return { level: 'info', text: 'Let go of the button and count. τ = R × C: 470 Ω × 1000 µF is about half a second.' };
  },
};

export const RLC_TAU: ChallengeDef = {
  id: 'rlc-tau',
  title: 'One time constant',
  brief: 'Pick a resistor and a capacitor so the capacitor takes 4.7 s to reach 63 % (τ = R × C = 4.7 s). Watch it climb on the scope, from empty past 5.7 V.',
  success: 'R × C = 4.7 s, and the curve proves it: 63 % at one time constant, the rest coming ever more slowly.',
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
      label: 'An RC with R × C = 4.7 s (within 10 %)',
      met: (ctx) => {
        const rc = rcTau(ctx);
        return Boolean(rc && rc.tau >= 4.23 && rc.tau <= 5.17);
      },
    },
    {
      id: 'empty',
      label: 'Scope across that capacitor while it is empty',
      latch: true,
      met: (ctx) => {
        const rc = rcTau(ctx);
        return Boolean(rc && rc.tau >= 4.23 && rc.tau <= 5.17 && probesAcross(ctx, rc.cap) && Math.abs(ctx.reading?.value ?? 9) < 0.5);
      },
    },
    {
      id: 'curve',
      label: 'Charge it: watch it pass 63 % (5.7 V)',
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
    if (!rc) return { level: 'info', text: '+ rail → switch → resistor → capacitor (+ leg) → stripe to −. One resistor feeding it; capacitors side by side add up.' };
    const tau = `${formatOhms(rc.ohms)} × ${rc.uf} µF = ${rc.tau < 10 ? rc.tau.toFixed(2) : rc.tau.toFixed(0)} s`;
    if (rc.tau < 4.23 || rc.tau > 5.17) return { level: 'info', text: `${tau}: ${rc.tau < 4.7 ? 'too quick' : 'too slow'}. Aim for 4.7 s.` };
    if (!probesAcross(ctx, rc.cap)) return { level: 'info', text: `${tau}: right. Now the scope: red probe on ${rc.cap.label}’s + leg, black on the − rail.` };
    if (!ctx.latched?.has('empty')) return { level: 'info', text: `${rc.cap.label} already holds ${capVolts(rc.cap).toFixed(1)} V. Empty it: a wire across it for a moment (then take the wire out).` };
    if (!ctx.latched?.has('curve')) return { level: 'good', text: `${tau}. Close the switch and watch the curve: 5.7 V after about 4.7 s.` };
    return { level: 'good', text: `${tau}, and the scope shows it.` };
  },
};

// ---------------------------------------------------------------------- Cap Types

const RATING_V_CARD: KnowledgeCard = {
  title: 'Voltage rating',
  wiki: 'Electrolytic_capacitor',
  html: '<p>Every capacitor has a rated voltage printed on it. The oxide layer of an electrolytic is thinner for low ratings, which is how big values fit small cans, and above the rating it breaks down. Rule of thumb: pick a rating well above what it will see.</p>',
};
const ENERGY_CARD: KnowledgeCard = {
  title: 'Energy in a capacitor',
  wiki: 'Capacitor',
  html: '<p><b>E = ½ × C × V²</b>. The voltage counts squared: 1000 µF at 9 V holds 40.5 mJ, at 4.5 V only a quarter of that.</p>',
};
const CAP_SERIES_CARD: KnowledgeCard = {
  title: 'Capacitors in series and parallel',
  wiki: 'Series_and_parallel_circuits',
  html: '<p>Side by side (parallel), capacitances <b>add</b>; the voltage on each is the same. In series it goes the other way: two equal ones give <b>half</b> the capacitance, but each sees only half the voltage, so the pair stands twice the rating.</p>',
};
const CAP_KINDS_CARD: KnowledgeCard = {
  title: 'Ceramic, film, electrolytic',
  wiki: 'Capacitor_types',
  html: '<p><b>Ceramic</b>: tiny, pF to a few µF, no polarity, for decoupling and fast signals. <b>Film</b>: stable and precise, nF to µF, no polarity. <b>Electrolytic</b>: µF to farads in a small can, but polarised and with a modest voltage rating.</p>',
};

/** Energy stored in all capacitors on the board, in joules. */
const storedJ = (c: Circuit): number => c.parts.filter(isCap).reduce((sum, p) => sum + 0.5 * (p.uf ?? 0) * 1e-6 * capVolts(p) ** 2, 0);

export const CT_RATING: ChallengeDef = {
  id: 'ct-rating',
  title: 'Mind the rating',
  brief: 'Store at least 40 mJ in capacitors charged from the 9 V battery. The big cans are only rated 6.3 V; the 470 µF ones take 16 V. Nothing may pop.',
  intro: {
    kicker: 'Side hex',
    headline: 'Cap Types',
    body: 'Capacitors come in many kinds, and every one has limits printed on it: the capacitance, and the voltage it stands. Electrolytics also care which way round they go.',
    tools: ['Electrolytics 2200 µF and 1000 µF, rated 6.3 V', 'Electrolytic 470 µF, rated 16 V'],
    knowledge: ['Voltage rating', 'E = ½ C V²', 'Capacitors in series and parallel'],
  },
  success: 'Either several 16 V cans side by side, or two 6.3 V ones in series sharing the 9 V. The rating is a hard limit; series is how you get around it.',
  battery: BATTERY,
  toolbox: [{ kind: 'capacitor', uf: 2200, ratedV: 6.3 }, { kind: 'capacitor', uf: 1000, ratedV: 6.3 }, { kind: 'capacitor', uf: 470, ratedV: 16 }, { kind: 'resistor', ohms: 100 }],
  goals: [
    { id: 'store', label: 'At least 40 mJ stored, all capacitors together', latch: true, met: (ctx) => storedJ(ctx.circuit) >= 0.04 && !ctx.circuit.parts.some((p) => p.burnt) },
    noBurnt,
  ],
  knowledge: [RATING_V_CARD, ENERGY_CARD, CAP_SERIES_CARD, CAP_KINDS_CARD],
  hint(ctx) {
    const h = rlcCapHint(ctx) ?? troubleHint(ctx);
    if (h) return h;
    const mj = storedJ(ctx.circuit) * 1000;
    if (!ctx.circuit.parts.some(isCap)) return { level: 'info', text: 'Charge capacitors from the 9 V through the 100 Ω. ½ × C × V²: 1000 µF at 9 V would be 40.5 mJ, but would it survive 9 V?' };
    if (mj >= 40) return { level: 'good', text: `${mj.toFixed(1)} mJ stored, nothing popped.` };
    return { level: 'info', text: `${mj.toFixed(1)} mJ stored so far. Not enough: more capacitance, or more volts on what you have.` };
  },
};

// ---------------------------------------------------------------------- SMD Codes

const SMD_CARD: KnowledgeCard = {
  title: 'Three-digit codes',
  wiki: 'Surface-mount_technology',
  html: '<p>Surface-mount resistors are too small for colour bands: they carry a number. Three digits: two digits, then how many zeros. <b>471</b> = 47 and one zero = 470 Ω. <b>102</b> = 1000 Ω. <b>100</b> = 10 Ω, not 100!</p>',
};
const SMD4_CARD: KnowledgeCard = {
  title: 'Four digits, and R',
  wiki: 'Surface-mount_technology',
  html: '<p>Precision (1 %) parts use four digits: three digits, then the zeros. <b>4701</b> = 4700 Ω, <b>2200</b> = 220 Ω (no zeros added). An <b>R</b> marks the decimal point: <b>4R7</b> = 4.7 Ω, <b>68R0</b> = 68.0 Ω.</p>',
};
const smdTools = (codes: [string, number][]): ToolItem[] => codes.map(([code, ohms]) => ({ kind: 'resistor', ohms, unmarked: code, smd: true }));
/** Current of the brightest LED, in mA. */
const ledMa = (ctx: GoalCtx): number => Math.max(0, ...leds(ctx.circuit).filter((p) => !p.burnt).map((p) => ledCurrent(ctx, p) * 1000));
const smdHint = (ctx: GoalCtx, aim: string): Hint => {
  const h = troubleHint(ctx);
  if (h) return h;
  if (!leds(ctx.circuit).length) return { level: 'info', text: '+ rail → SMD resistor → LED → − rail. Read the code to know what you are putting in.' };
  const ma = ledMa(ctx);
  return { level: 'info', text: ma < 0.05 ? `The LED is dark. ${aim}` : `LED at ${ma.toFixed(1)} mA. ${aim}` };
};

export const SMD_THREE: ChallengeDef = {
  id: 'smd-three',
  title: 'Three digits',
  brief: 'Four surface-mount resistors, known only by their printed codes. Light the LED at 10–20 mA, then dim it to 1–2.5 mA, choosing by the code.',
  intro: {
    kicker: 'Side hex',
    headline: 'SMD Codes',
    body: 'Most resistors in real products are surface-mount chips the size of a grain of sand. No room for colour bands: they wear a printed number instead. Ours sit on little carrier boards so they fit the breadboard.',
    tools: ['SMD resistors marked 101, 471, 102 and 472'],
    knowledge: ['Three-digit codes: two digits and the zeros', 'Four digits, and R for the decimal point'],
  },
  success: '471 is 470 Ω: bright and safe. 472 is 4.7 kΩ: a dim glow. Two digits and a number of zeros, every time.',
  battery: BATTERY,
  toolbox: [...smdTools([['101', 100], ['471', 470], ['102', 1000], ['472', 4700]]), { kind: 'led' }],
  goals: [
    { id: 'bright', label: 'LED at 10–20 mA', latch: true, met: (ctx) => ledMa(ctx) >= 10 && ledMa(ctx) <= 20 },
    { id: 'dim', label: 'LED at 1–2.5 mA', latch: true, met: (ctx) => ledMa(ctx) >= 1 && ledMa(ctx) <= 2.5 },
    noBurnt,
  ],
  knowledge: [SMD_CARD, SMD4_CARD],
  hint: (ctx) => smdHint(ctx, ctx.latched?.has('bright') ? 'Now 1–2.5 mA: about (9 − 2) V ÷ 1.5 mA ≈ 4.7 kΩ. Which code is that?' : 'For 10–20 mA: (9 − 2) V ÷ 15 mA ≈ 470 Ω. Which code is that?'),
};

export const SMD_FOUR: ChallengeDef = {
  id: 'smd-four',
  title: 'Four digits and R',
  brief: 'Precision resistors with four-digit codes. Set the LED to 3–4 mA, then to 12–14 mA (one resistor is not enough for that).',
  success: '2201 = 2.2 kΩ for 3.2 mA; 4700 + 68R0 = 538 Ω for 13 mA. Three digits, then the zeros; an R is the decimal point.',
  battery: BATTERY,
  toolbox: [...smdTools([['68R0', 68], ['4700', 470], ['1001', 1000], ['2201', 2200]]), { kind: 'led' }],
  goals: [
    { id: 'three', label: 'LED at 3–4 mA', latch: true, met: (ctx) => ledMa(ctx) >= 3 && ledMa(ctx) <= 4 },
    { id: 'thirteen', label: 'LED at 12–14 mA', latch: true, met: (ctx) => ledMa(ctx) >= 12 && ledMa(ctx) <= 14 },
    noBurnt,
  ],
  knowledge: [SMD4_CARD, SMD_CARD, SERIES_CARD],
  hint: (ctx) =>
    smdHint(ctx, ctx.latched?.has('three') ? 'Now 12–14 mA: about 7 V ÷ 13 mA ≈ 540 Ω. No single code is that; two in series add up.' : 'For 3–4 mA: 7 V ÷ 3.2 mA ≈ 2.2 kΩ. Which code is that?'),
};

// ---------------------------------------------------------------------- Coils

const CELL: Battery = { volts: 1.5, rInternal: 0.3, plus: 'bp2', minus: 'bn3' };
const INDUCTOR_CARD: KnowledgeCard = {
  title: 'An inductor',
  wiki: 'Inductor',
  html: '<p>A coil of copper wire, here around a ferrite drum. On steady DC it is just its copper: our 100 mH coil has 25 Ω. But its magnetic field <b>fights any change of current</b>: it delays the current when you switch on, and keeps it flowing when you switch off.</p>',
};
const COIL_KICK_CARD: KnowledgeCard = {
  title: 'Energy in the field',
  wiki: 'Inductance',
  html: '<p>A coil carrying current stores energy in its field: <b>E = ½ × L × I²</b>. Open the switch and that energy has to go somewhere: the coil drives its current on through whatever path there is, at whatever voltage it takes.</p>',
};
const BOOST_CARD: KnowledgeCard = {
  title: 'More volts than the battery',
  wiki: 'Joule_thief',
  html: '<p>A blue LED needs about 3 V; one cell gives 1.5. But a coil’s kick is not limited by the cell: it rises until the current finds a way, here through the LED. Do it thousands of times a second and the LED looks lit: that is how a <b>boost converter</b> (or a “joule thief”) works.</p>',
};

export const CL_DC: ChallengeDef = {
  id: 'cl-dc',
  title: 'Just a wire?',
  brief: 'Measure the inductor with the Ω range, then light the LED through the coil and the 470 Ω resistor. On steady DC, what is a coil?',
  intro: {
    kicker: 'Side hex',
    headline: 'Coils',
    body: 'An inductor is wire wound into a coil. Its magnetic field fights every change of current, but once the current is steady, it is only copper.',
    tools: ['Inductor 100 mH (25 Ω of copper)'],
    knowledge: ['On DC, a coil is its copper', 'It fights changes of current', 'E = ½ L I²'],
  },
  success: 'About 25 Ω: just the copper. Steady DC goes straight through. What makes a coil special only shows when the current changes.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'inductor' }, { kind: 'resistor', ohms: 470 }, { kind: 'led' }],
  goals: [
    {
      id: 'ohms',
      label: 'Measure the inductor alone with Ω',
      latch: true,
      met: (ctx) => ctx.meter?.mode === 'ohm' && ctx.reading?.status === 'ok' && inductors(ctx.circuit).some((l) => probesAcross(ctx, l)) && (ctx.reading.value ?? 99) < 30,
    },
    { id: 'dc', label: 'Light the LED with the coil in its path', latch: true, met: (ctx) => ledLit(ctx) && inductors(ctx.circuit).some((l) => Math.abs(ctx.sim.current.get(l.id) ?? 0) >= 1e-3) },
    noBurnt,
  ],
  knowledge: [INDUCTOR_CARD, COIL_KICK_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const h = meterTrouble(ctx) ?? troubleHint(ctx);
    if (h) return h;
    if (!inductors(ctx.circuit).length) return { level: 'info', text: 'Put the inductor on the board, away from the rails, and measure it with the Ω range.' };
    if (!ctx.latched?.has('ohms')) {
      if (ctx.meter?.mode !== 'ohm') return { level: 'info', text: 'Turn the dial to Ω, probes on the inductor’s two legs.' };
      return { level: 'info', text: 'Probes on the inductor’s two legs, and nothing else joining them.' };
    }
    return { level: 'info', text: '+ rail → inductor → 470 Ω → LED → − rail.' };
  },
};

export const CL_BOOST: ChallengeDef = {
  id: 'cl-boost',
  title: 'More than the battery',
  brief: 'A single 1.5 V cell cannot light a blue LED (it needs about 3 V). Run the cell’s current through the coil with a button, and put the LED where the coil’s kick can push through it when you let go.',
  success: 'Let go and the coil keeps its current flowing, through the LED, at whatever voltage that takes: a flash from a cell too weak to light it. Repeat it fast and you have a boost converter.',
  battery: CELL,
  toolbox: [{ kind: 'button' }, { kind: 'inductor' }, { kind: 'led', ledColor: 'blue' }],
  goals: [
    { id: 'charge', label: 'Hold the button: current builds up in the coil', latch: true, met: (ctx) => inductors(ctx.circuit).some((l) => Math.abs(ctx.sim.current.get(l.id) ?? 0) >= 0.02) },
    { id: 'flash', label: 'Let go: the coil’s kick flashes the blue LED', latch: true, met: (ctx) => [...ctx.sim.kicks.values()].some((k) => k.flash.length > 0) },
    noBurnt,
  ],
  knowledge: [BOOST_CARD, COIL_KICK_CARD, INDUCTOR_CARD],
  hint(ctx) {
    const h = troubleHint(ctx);
    if (h) return h;
    const l = inductors(ctx.circuit)[0];
    if (!l) return { level: 'info', text: '+ rail → button → inductor → − rail. Then the LED across the inductor.' };
    const kick = [...ctx.sim.kicks.values()][0];
    if (kick && !kick.flash.length) return { level: 'warn', text: `Kick of ${Math.abs(kick.volts).toFixed(0)} V, but no path through the LED. When the button opens, the coil pushes its current out of its − end: the LED’s + leg goes there.` };
    if (ctx.latched?.has('flash')) return { level: 'good', text: 'A flash from 1.5 V.' };
    if (Math.abs(ctx.sim.current.get(l.id) ?? 0) >= 0.02) return { level: 'info', text: `${(Math.abs(ctx.sim.current.get(l.id) ?? 0) * 1000).toFixed(0)} mA through the coil. Now let go.` };
    return { level: 'info', text: 'Press the button to push current through the coil.' };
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
  title: 'Reading the screen',
  wiki: 'Oscilloscope',
  html: '<p>The screen is a grid of <b>divisions</b>. Up and down is voltage: the label says how many volts one division is worth (<b>V/div</b>). Left to right is time: <b>time/div</b>.</p><p>Count divisions and multiply: 3 divisions at 2 V/div is 6 V. The little scope picks its own V/div, so always read the label before the picture.</p>',
};
const INVERT_CARD: KnowledgeCard = {
  title: 'Red minus black',
  wiki: 'Voltage',
  html: '<p>A scope draws the voltage of the red probe <b>measured from</b> the black one. Swap them and every value changes sign: the picture turns upside down.</p><p>On a bench scope the black clip is usually tied to earth, so it goes on the circuit’s 0 V and stays there.</p>',
};
const VDIV_CARD: KnowledgeCard = {
  title: 'Volts per division',
  wiki: 'Oscilloscope',
  html: '<p>Too few volts per division and the wave runs off the top and bottom: the scope shows <b>CLIP</b> and you cannot see the peaks. Too many and the wave is a flat wiggle you cannot read.</p><p>Aim for a wave that fills most of the 8 divisions: a 6 V peak at 2 V/div reaches 3 divisions above the middle line.</p>',
};
const TIMEBASE_CARD: KnowledgeCard = {
  title: 'Time per division',
  wiki: 'Time_base_generator',
  html: '<p>The <b>timebase</b> sets how fast the dot sweeps across the 10 divisions. Mains is 50 Hz: one period lasts 20 ms.</p><p class="formula">10 div × 2 ms/div = 20 ms</p><p>That is exactly one period on screen; 5 ms/div shows two and a half. At 0.5 ms/div you see only a sliver of one wave.</p>',
};
const TRIGGER_CARD: KnowledgeCard = {
  title: 'The trigger',
  wiki: 'Oscilloscope',
  html: '<p>The scope draws the wave again and again, many times a second. The <b>trigger</b> makes every sweep start at the same point of the wave: where it crosses the trigger level going up. Then each picture lands on the last one and it stands still.</p><p>With the level above or below the whole wave, nothing ever crosses it: each sweep starts anywhere and the picture runs.</p>',
};
const PERIOD_CARD: KnowledgeCard = {
  title: 'Period and frequency',
  wiki: 'Frequency',
  html: '<p>The <b>period</b> T is the time one whole wave takes, from one rising crossing to the next. The <b>frequency</b> is how many periods fit in a second:</p><p class="formula">f = 1 / T</p><p>20 ms gives 50 Hz; 2 ms gives 500 Hz. Two <b>time cursors</b> one period apart give T, and the scope works out 1/T for you.</p>',
};
const PEAK_CARD: KnowledgeCard = {
  title: 'Peak, peak to peak, RMS',
  wiki: 'Root_mean_square',
  html: '<p><b>Peak</b>: from 0 V to the top. <b>Peak to peak</b>: from the bottom to the top, twice the peak for a sine.</p><p>Mains is quoted as <b>RMS</b>, the DC voltage that would heat a resistor just as much: for a sine, peak ÷ √2. The 230 V in a socket peaks at about 325 V.</p>',
};
const BENCH_CARD: KnowledgeCard = {
  title: 'The bench scope',
  wiki: 'Oscilloscope',
  html: '<p>Knobs on the right: <b>VOLTS/DIV</b>, <b>TIME/DIV</b> and the <b>TRIGGER</b> level, each with − and +. <b>AUTO</b> sets all three to fit the signal; turning any knob takes over by hand again.</p><p><b>CURS</b> switches the cursors: time (t), voltage (V), off. Drag them on the screen; the readout shows the difference.</p>',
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
  title: 'A picture of AC',
  brief: 'The source is AC from a small transformer, feeding R1 and R2 in series. Look at the whole source on the scope, then at R2 alone. Then swap the probes.',
  intro: {
    kicker: 'New hex · new tool',
    headline: 'Oscilloscope',
    body: 'A multimeter gives you one number. An oscilloscope draws the voltage as it changes, many times a second: up is +, the middle line is 0 V, time runs to the right. You start with a simple one that sets itself; a proper bench scope with knobs comes next.',
    tools: ['Oscilloscope: CH1 (red) and GND (black)', 'AC source, 9 V peak, 50 Hz'],
    knowledge: ['Reading the screen: V/div, time/div', 'AC: + and − in turn', 'Red minus black'],
  },
  success: 'AC swings to +9 V and down to −9 V, 50 times a second. R2 gets half of it, and the little scope quietly changed its V/div to show it big. Swapping the probes turns the picture upside down: the scope draws red measured from black.',
  battery: AC_9V,
  initial: OSC_SERIES_PARTS,
  meter: true,
  instrument: 'scope',
  toolbox: [],
  goals: [
    { id: 'whole', label: 'Probes across the whole source: the wave swings from +9 V to −9 V', latch: true, met: (ctx) => probesOnSource(ctx) && isSwing(ctx.sim.scope) },
    {
      id: 'half',
      label: 'Across R2 alone: the same wave, half as tall',
      latch: true,
      met: (ctx) => {
        const t = traceAcross(ctx, ctx.circuit.parts.find((p) => p.id === 'r2'));
        return Boolean(t && Math.max(...t.map(Math.abs)) > 4 && Math.max(...t.map(Math.abs)) < 5);
      },
    },
    {
      id: 'flip',
      label: 'Swap red and black: the wave turns upside down',
      latch: true,
      met: (ctx) => {
        const t = ctx.sim.scope;
        return Boolean(t && t.length > 1 && seesWave(ctx) && t[AC_SAMPLES / 8] < -1);
      },
    },
  ],
  knowledge: [SCOPE_CARD, SCREEN_CARD, AC_CARD, INVERT_CARD],
  hint(ctx) {
    const t = ctx.sim.scope;
    const l = ctx.latched ?? new Set<string>();
    if (!t || !probesIn(ctx)) return { level: 'info', text: 'Drag both probe tips into holes: red on the + side of what you look at, black on its − side.' };
    if (!seesWave(ctx)) return { level: 'info', text: 'A flat line at 0 V: both probes touch the same strip. Put them on two different points of the circuit.' };
    const hi = Math.max(...t);
    const lo = Math.min(...t);
    const flipped = t[AC_SAMPLES / 8] < -1;
    const what = probesOnSource(ctx) ? 'the whole source' : traceAcross(ctx, ctx.circuit.parts.find((p) => p.id === 'r2')) ? 'R2' : 'that';
    const shape = `${signed(hi, 1)} V to ${signed(lo, 1)} V across ${what}`;
    if (!l.has('whole')) return { level: 'info', text: `${shape}. Now the whole source: red on column 5 (or the + rail), black on the − rail.` };
    if (!l.has('half')) return { level: 'info', text: `${shape}. Now R2 alone: its legs are in columns 10 and 15. Watch the V/div label.` };
    if (!l.has('flip')) return { level: flipped ? 'good' : 'info', text: flipped ? `${shape}, upside down.` : `${shape}. Now swap them: red where black is, black where red is.` };
    return { level: 'good', text: `${shape}${flipped ? ', upside down' : ''}.` };
  },
};

export const OSC_KNOBS: ChallengeDef = {
  id: 'osc-knobs',
  title: 'Turn the knobs',
  brief: 'The bench scope is already on R1, but set all wrong: the wave is clipped, a sliver of it fills the screen and it will not stand still. Set it up by hand: volts per division, time per division, then the trigger.',
  intro: {
    kicker: 'New tool',
    headline: 'The bench scope',
    body: 'A real bench scope does not guess: you set its scale with knobs. Learn the three that matter and it shows you anything. Finish this challenge and it stays on your bench: every challenge with a scope, and the sandbox, gets it instead of the little one.',
    tools: ['Bench scope: VOLTS/DIV, TIME/DIV, TRIGGER, AUTO, cursors', 'AC source, 6 V peak, 50 Hz'],
    knowledge: ['Volts per division and clipping', 'Timebase: periods on screen', 'The trigger'],
  },
  success: '2 V/div puts the 6 V peak three divisions up. At 2 or 5 ms/div one or two and a half periods fit, and with the trigger level inside the wave every sweep starts at the same place. From now on the bench scope is yours, on every bench.',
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
      label: 'Volts/div: the wave fills at least half the height, and nothing is clipped',
      met: (ctx) => {
        const v = benchView(ctx);
        return Boolean(ctx.scope && !ctx.scope.auto && v?.kind === 'wave' && seesWave(ctx) && !v.clipped && Math.max(v.hi, -v.lo) / ctx.scope.vdiv >= 2);
      },
    },
    {
      id: 'tdiv',
      label: 'Time/div: one to three whole periods across the screen',
      met: (ctx) => {
        const v = benchView(ctx);
        return Boolean(ctx.scope && !ctx.scope.auto && v?.kind === 'wave' && seesWave(ctx) && v.periods >= 0.999 && v.periods <= 3.001);
      },
    },
    {
      id: 'trig',
      label: 'Trigger: the picture stands still',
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
    if (!st || !v || v.kind === 'none' || !probesIn(ctx)) return { level: 'info', text: 'Put the probes back across R1: red on column 5, black on column 12.' };
    if (!seesWave(ctx)) return { level: 'info', text: 'A flat line: both probes on the same strip. Red on column 5, black on column 12.' };
    if (st.auto) return { level: 'info', text: 'AUTO set it all for you. Nice, but this time do it by hand: turn any knob to take over.' };
    const peakDivs = Math.max(v.hi, -v.lo) / st.vdiv;
    if (v.clipped) return { level: 'info', text: `The wave runs off the screen (CLIP): at ${voltText(st.vdiv)}/div the 6 V peak would need ${peakDivs.toFixed(0)} divisions, and there are only 4 above the middle. Press + under VOLTS/DIV.` };
    if (peakDivs < 2) return { level: 'info', text: `A small wiggle: the peak reaches only ${peakDivs.toFixed(1)} divisions. Press − under VOLTS/DIV to make it taller.` };
    if (v.periods < 0.999) return { level: 'info', text: `Only ${(v.periods * 100).toFixed(0)} % of one period fits: ${timeText(st.tdiv)}/div × 10 = ${timeText(st.tdiv * 10)}, a period is 20 ms. Press + under TIME/DIV.` };
    if (v.periods > 3.001) return { level: 'info', text: `${v.periods.toFixed(1)} periods squeezed in. Press − under TIME/DIV until one to three fit.` };
    if (!v.triggered) return { level: 'info', text: `The picture runs: the trigger level (${voltText(st.trig)}, the arrow on the right) is ${st.trig >= v.hi ? 'above' : 'below'} the whole wave, so nothing triggers a sweep. Move it into the wave with ${st.trig >= v.hi ? '−' : '+'} under TRIGGER.` };
    return { level: 'good', text: `Clear and steady: ${voltText(st.vdiv)}/div, ${timeText(st.tdiv)}/div, triggered at ${voltText(st.trig)} going up.` };
  },
};

export const OSC_MEASURE: ChallengeDef = {
  id: 'osc-measure',
  title: 'Mystery signal',
  brief: 'The label on this source is worn off. Find out what it gives: probes across R1, then the time cursors on one whole period (the scope works out the frequency), and the voltage cursors from the bottom of the wave to the top.',
  success: 'One period is 4 ms, so f = 1 / 4 ms = 250 Hz. The wave runs from −4 V to +4 V: 8 V peak to peak, 4 V peak, about 2.8 V RMS. A scope and two pairs of cursors tell you what a label can.',
  battery: { ...BATTERY, volts: 4, ac: { hz: 250 }, mystery: true },
  initial: OSC_LOAD_PARTS,
  meter: true,
  instrument: 'scope',
  benchScope: true,
  toolbox: [],
  goals: [
    { id: 'look', label: 'Probes across R1: the mystery wave on screen', latch: true, met: (ctx) => Boolean(ctx.scope) && seesWave(ctx) },
    {
      id: 'period',
      label: 'Time cursors exactly one period apart: read the frequency',
      latch: true,
      met: (ctx) => {
        const hz = sourceHz(ctx);
        return Boolean(ctx.scope?.cursors === 'time' && seesWave(ctx) && hz && Math.abs(cursorReadout(ctx.scope).dt * hz - 1) <= 0.03);
      },
    },
    {
      id: 'pp',
      label: 'Voltage cursors on the bottom and the top of the wave: peak to peak',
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
    if (!st || !ctx.sim.scope || !probesIn(ctx)) return { level: 'info', text: 'Put the probes across R1: red on column 5, black on column 12.' };
    if (!seesWave(ctx)) return { level: 'info', text: 'A flat line: both probes on the same strip. Red on column 5, black on column 12.' };
    const r = cursorReadout(st);
    const hz = sourceHz(ctx);
    const T = 1 / hz;
    if (!l.has('period')) {
      if (st.cursors !== 'time') return { level: 'info', text: 'Press CURS until it says CURS t: two upright cursor lines appear. Drag them onto the screen.' };
      const ratio = r.dt / T;
      if (Math.abs(ratio - Math.round(ratio)) <= 0.03 && Math.round(ratio) > 1) return { level: 'info', text: `Δt ${timeText(r.dt)}: that is ${Math.round(ratio)} periods. Bring the cursors closer: from one rising crossing of the middle line to the very next.` };
      return { level: 'info', text: `Δt ${timeText(r.dt)}. Put cursor 1 where the wave crosses the middle line going up, cursor 2 where it next does the same. A slower time/div gives more room; the middle of the screen is the trigger point.` };
    }
    if (!l.has('pp')) {
      if (st.cursors !== 'volts') return { level: 'info', text: `Period found: ${timeText(T)}, so ${hzText(hz)}. Now press CURS again for CURS V: two level cursors.` };
      return { level: 'info', text: `ΔV ${voltText(r.dv)}. Put one cursor on the lowest point of the wave and the other on the highest.${st.auto ? '' : ' If the tops are clipped, turn VOLTS/DIV up first.'}` };
    }
    return { level: 'good', text: `${hzText(hz)}, ${voltText(peakToPeak(ctx))} peak to peak.` };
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
  if (ctx.meter?.mode !== 'V') return `Set the dial to V⎓, then measure ${what}: red probe there, black on the − rail.`;
  if (!r?.redNet || !r?.blackNet) return `Put the probes in: red on ${what}, black on the − rail.`;
  if (r.blackNet !== ctx.sim.netlist.minus) return 'Measure against −: the black probe goes on the − rail.';
  return `The red probe is not on ${what} yet.`;
}

const DIVIDER_CARD: KnowledgeCard = {
  title: 'The voltage divider',
  wiki: 'Voltage_divider',
  html: '<p>Two resistors in series share the voltage in proportion to their resistance. Tap the strip between them:</p><p class="formula">V<sub>out</sub> = V<sub>in</sub> · R<sub>2</sub> / (R<sub>1</sub> + R<sub>2</sub>)</p><p>R<sub>1</sub> goes to +, R<sub>2</sub> to −. Equal resistors give half; a bigger R<sub>2</sub> gives more.</p>',
};
const RATIO_CARD: KnowledgeCard = {
  title: 'Only the ratio counts',
  wiki: 'Ratio',
  html: '<p>1 kΩ and 1 kΩ give half, and so do 10 kΩ and 10 kΩ: the divider cares about R<sub>2</sub> : R<sub>1</sub>, not the size.</p><p>The size decides the current: 9 V across 2 kΩ is 4.5 mA, across 20 kΩ only 0.45 mA. Bigger values waste less.</p>',
};
const POT_CARD: KnowledgeCard = {
  title: 'Potentiometer',
  wiki: 'Potentiometer',
  html: '<p>A pot is a divider you can turn: a resistive track between pins 1 and 3, and a <b>wiper</b> (the middle pin) that slides along it. Ends on + and −, and the wiper gives anything from 0 V to the full supply.</p><p>Select the pot and use its slider, or <b>[</b> and <b>]</b> (Shift for big steps).</p>',
};
const RHEOSTAT_CARD: KnowledgeCard = {
  title: 'A pot as a variable resistor',
  wiki: 'Potentiometer#Rheostat',
  html: '<p>Use just one end and the wiper, and a pot is a resistor you can set: anything from 0 to its full value. Old-fashioned name: a <b>rheostat</b>.</p>',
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
  const t = meterTrouble(ctx) ?? troubleHint(ctx);
  if (t) return t;
  const taps = dividerTaps(ctx, ['resistor']);
  if (taps.length === 0) {
    if (resistors(ctx.circuit).length < 2) return { level: 'info', text: 'Two resistors in series from the + rail to the − rail, sharing a middle strip: + → R1 → middle → R2 → −.' };
    return { level: 'info', text: 'Not a divider yet: one resistor from the + rail to a middle strip, the other from that same strip to the − rail.' };
  }
  const good = taps.find((n) => inside(netV(ctx, n), lo, hi));
  if (!good) {
    const n = taps[0];
    const pair = dividerPair(ctx, n);
    const v = netV(ctx, n);
    const formula = pair ? ` = 9 V × ${formatOhms(pair[1].ohms ?? 0)} / (${formatOhms(pair[0].ohms ?? 0)} + ${formatOhms(pair[1].ohms ?? 0)})` : '';
    return { level: 'info', text: `The middle sits at ${v.toFixed(2)} V${formula}. ${v > hi ? 'Too high: make the lower resistor smaller, or the upper one bigger.' : 'Too low: make the lower resistor bigger, or the upper one smaller.'}` };
  }
  const m = readingOn(ctx, [good]);
  if (m === null) return { level: 'info', text: `The middle should be at ${target}. Check it: ${probeAdvice(ctx, 'the middle strip')}` };
  return { level: 'good', text: `${m.toFixed(2)} V in the middle, measured.` };
}

export const VD_HALF: ChallengeDef = {
  id: 'vd-half',
  title: 'Halfway',
  brief: 'A part needs 4.5 V, but you only have a 9 V battery. Put two resistors in series from + to −: the strip between them sits somewhere in between. Make it 4.5 V (±0.1 V) and measure it.',
  intro: {
    kicker: 'New hex',
    headline: 'Voltage Divider',
    body: 'Two resistors in series share the battery’s voltage, and the strip between them carries a voltage of its own. Pick the pair and you can make any voltage below the supply. Then the same trick with a knob: the potentiometer.',
    tools: ['Resistors 1 kΩ to 10 kΩ', 'A 10 kΩ potentiometer', 'Pocket multimeter'],
    knowledge: ['The divider formula', 'Only the ratio counts', 'Potentiometers'],
  },
  success: 'Equal resistors share equally: the middle sits at half the supply, whatever their value. That is a voltage divider.',
  battery: BATTERY,
  meter: true,
  toolbox: [1000, 2200, 4700, 10000].map((ohms): ToolItem => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'divider', label: '+ → resistor → middle strip → resistor → −', met: (ctx) => dividerTaps(ctx, ['resistor']).length > 0 },
    { id: 'half', label: 'The middle sits at 4.4–4.6 V', met: (ctx) => dividerTaps(ctx, ['resistor']).some((n) => inside(netV(ctx, n), 4.4, 4.6)) },
    {
      id: 'measured',
      label: 'Measured: red on the middle, black on −',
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
  title: 'Five from nine',
  brief: 'A sensor wants 5 V (±0.15 V) from the 9 V battery. Equal resistors will not do: work out a pair from the drawer with the divider formula, build it and measure the middle.',
  success: 'R2 / (R1 + R2) = 5 / 9 ≈ 0.56, so R2 a little bigger than R1: 1.2 kΩ over 1.5 kΩ gives exactly 5.0 V, 1 kΩ over 1.2 kΩ 4.9 V.',
  battery: BATTERY,
  meter: true,
  toolbox: [1000, 1200, 1500, 2200, 3300, 4700].map((ohms): ToolItem => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'five', label: 'A divider’s middle at 4.85–5.15 V', met: (ctx) => dividerTaps(ctx, ['resistor']).some((n) => inside(netV(ctx, n), 4.85, 5.15)) },
    {
      id: 'measured',
      label: 'Measured with the meter',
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
  title: 'Turn the knob',
  brief: 'A potentiometer is a divider with a knob. Put its two outer pins on + and −, then turn the wiper (the middle pin) to 1.5 V and measure it, then to 7.5 V and measure again (±0.1 V each).',
  success: 'One part, any voltage from 0 to 9 V. Pots set the volume, the brightness, the speed: anything a knob adjusts.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'pot', ohms: 10000 }],
  goals: [
    { id: 'ends', label: 'Pins 1 and 3 on + and −, the wiper on a strip of its own', met: (ctx) => Boolean(potAcross(ctx)) },
    { id: 'low', label: 'Wiper measured at 1.4–1.6 V', latch: true, met: (ctx) => wiperReads(ctx, 1.4, 1.6) },
    { id: 'high', label: 'Wiper measured at 7.4–7.6 V', latch: true, met: (ctx) => wiperReads(ctx, 7.4, 7.6) },
    noBurnt,
  ],
  knowledge: [POT_CARD, DIVIDER_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = meterTrouble(ctx) ?? troubleHint(ctx);
    if (t) return t;
    const pot = ctx.circuit.parts.find((p) => p.kind === 'pot');
    if (!pot) return { level: 'info', text: 'Drag the pot onto the board: its three pins go in three neighbouring holes of one row.' };
    if (pot.burnt) return { level: 'warn', text: `${pot.label} burned out. Remove it and place a fresh one.` };
    const at = potAcross(ctx);
    if (!at) return { level: 'info', text: `Wire ${pot.label}’s outer pins to the + and − rails, and keep the middle pin (the wiper) on a strip of its own.` };
    const v = netV(ctx, at.wiper);
    const m = readingOn(ctx, [at.wiper]);
    const done = ctx.latched ?? new Set<string>();
    if (done.has('low') && done.has('high')) return { level: 'good', text: `Both measured: the wiper gives anything from 0 to 9 V. Now ${v.toFixed(2)} V.` };
    const goal = done.has('low') ? 7.5 : done.has('high') ? 1.5 : Math.abs(v - 7.5) < Math.abs(v - 1.5) ? 7.5 : 1.5;
    if (m === null) return { level: 'info', text: `The wiper is at ${v.toFixed(2)} V. ${probeAdvice(ctx, 'the wiper’s strip')}` };
    if (Math.abs(m - goal) <= 0.1) return { level: 'good', text: `${m.toFixed(2)} V on the wiper. Now turn it ${goal === 1.5 ? 'up to 7.5 V' : 'down to 1.5 V'}.` };
    return { level: 'info', text: `${m.toFixed(2)} V on the wiper. Select ${pot.label} and turn it ${m < goal ? 'towards the pin on +' : 'towards the pin on −'} for ${goal} V.` };
  },
};

// ====================================================================== Side hex: Light Sensor

const LDR_CARD: KnowledgeCard = {
  title: 'Light-dependent resistor',
  wiki: 'Photoresistor',
  html: `<p>A photocell’s resistance falls as light falls on it: about ${formatOhms(LDR_OHMS.dark)} in the dark, ${formatOhms(LDR_OHMS.dusk)} at dusk, ${formatOhms(LDR_OHMS.room)} in a lit room, ${formatOhms(LDR_OHMS.torch)} under a torch.</p><p>Select it and pick the light (or press <b>L</b>).</p>`,
};
const SENSOR_DIVIDER_CARD: KnowledgeCard = {
  title: 'Resistance into voltage',
  wiki: 'Voltage_divider#Resistive_divider',
  html: '<p>Most circuits read voltages, not resistances. Put the sensor in a divider with a fixed resistor and the middle voltage follows the light.</p><p>Sensor at the <b>bottom</b>: more resistance, higher voltage (high in the dark). At the <b>top</b>: the other way round. The fixed resistor works best near the sensor’s resistance in the middle of its range.</p>',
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
  title: 'Dark means high',
  brief: 'A night light needs a signal that is high in the dark: above 6 V with the LDR covered, below 3 V under a torch. Build a divider from the LDR and one resistor, then cover the LDR and measure.',
  intro: {
    kicker: 'Side hex',
    headline: 'Light Sensor',
    body: 'A light-dependent resistor (LDR) changes its resistance with the light. Put it in a divider and the light becomes a voltage: the first sensor of many.',
    tools: ['LDR, with the light you choose', 'Resistors', 'A 100 kΩ potentiometer', 'Pocket multimeter'],
    knowledge: ['Photoresistors', 'A sensor in a divider', 'Setting the threshold'],
  },
  success: 'LDR at the bottom, 10 kΩ on top: the dark pushes the middle up to almost 9 V, a torch drags it below 0.5 V. 100 Ω is far too small and 1 MΩ far too big for the LDR’s range.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'ldr' }, ...[100, 10000, 1000000].map((ohms): ToolItem => ({ kind: 'resistor', ohms }))],
  goals: [
    { id: 'dark', label: 'Covered (dark): the middle above 6 V', met: (ctx) => (tapIn(ctx, 'dark') ?? 0) > 6 },
    { id: 'torch', label: 'Under a torch: the middle below 3 V', met: (ctx) => (tapIn(ctx, 'dark') ?? 0) > 6 && (tapIn(ctx, 'torch') ?? 9) < 3 },
    {
      id: 'measured',
      label: 'The LDR covered, measured above 6 V',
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
    const t = meterTrouble(ctx) ?? troubleHint(ctx);
    if (t) return t;
    const ldr = ctx.circuit.parts.find((p) => p.kind === 'ldr');
    if (!ldr) return { level: 'info', text: 'Put the LDR on the board, from a middle strip to one of the rails.' };
    const at = ldrTap(ctx);
    if (!at) return { level: 'info', text: `${ldr.label} needs one leg on a rail and the other on a strip of its own: that strip is the divider’s middle.` };
    const dark = tapIn(ctx, 'dark') ?? 0;
    const torch = tapIn(ctx, 'torch') ?? 0;
    const both = `In the dark the middle would be at ${dark.toFixed(2)} V, under a torch at ${torch.toFixed(2)} V.`;
    if (dark < torch) return { level: 'info', text: `${both} Backwards: the LDR is on top. Move it to the bottom (to the − rail), the resistor on top.` };
    if (Math.abs(dark - torch) < 0.5) return { level: 'info', text: `${both} The middle hardly moves: ${resistors(ctx.circuit).length ? 'the fixed resistor is far from the LDR’s values, or missing from the divider' : 'add a fixed resistor from the other rail to the LDR’s strip'}.` };
    if (dark <= 6 || torch >= 3) return { level: 'info', text: `${both} Not enough swing: pick a resistor nearer the LDR’s room-light value.` };
    if (lightNow(ctx) !== 'dark') return { level: 'info', text: `${both} Now cover the LDR: select it and pick Dark (or press L).` };
    const m = readingOn(ctx, [at.tap]);
    if (m === null) return { level: 'info', text: `Covered. ${probeAdvice(ctx, 'the LDR’s middle strip')}` };
    return { level: 'good', text: `${m.toFixed(2)} V in the dark: the night light would switch on.` };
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
  title: 'Pick the moment',
  brief: 'A street lamp should come on at dusk, when its controller sees 6 V (±0.3 V) from the sensor. Build the divider with the LDR at the bottom and the 100 kΩ pot on top as a variable resistor, set the light to Dusk, and turn the pot until the middle reads 6 V. In room light it must stay below 3 V.',
  success: 'About 25 kΩ on top: 9 V × 50 kΩ / 75 kΩ = 6 V at dusk, 2.6 V in a lit room. The pot sets the moment, the way the little screw on a real dusk sensor does.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'ldr' }, { kind: 'pot', ohms: 100000 }],
  goals: [
    { id: 'pot', label: 'The pot on top, the LDR at the bottom', met: (ctx) => potInDivider(ctx) && ldrOnMinus(ctx) },
    { id: 'dusk', label: 'At dusk the middle is at 5.7–6.3 V', met: (ctx) => potInDivider(ctx) && inside(tapIn(ctx, 'dusk') ?? 0, 5.7, 6.3) },
    { id: 'room', label: 'In room light it is below 3 V', met: (ctx) => potInDivider(ctx) && inside(tapIn(ctx, 'dusk') ?? 0, 5.7, 6.3) && (tapIn(ctx, 'room') ?? 9) < 3 },
    {
      id: 'measured',
      label: 'Measured at dusk: 5.7–6.3 V',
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
    const t = meterTrouble(ctx) ?? troubleHint(ctx);
    if (t) return t;
    const ldr = ctx.circuit.parts.find((p) => p.kind === 'ldr');
    const pot = ctx.circuit.parts.find((p) => p.kind === 'pot');
    if (!ldr || !pot) return { level: 'info', text: 'You need both: the LDR from a middle strip to the − rail, the pot from the + rail to that same strip.' };
    const at = ldrTap(ctx);
    if (!at) return { level: 'info', text: `${ldr.label}: one leg on the − rail, the other on a middle strip.` };
    if (!potInDivider(ctx)) return { level: 'info', text: `${pot.label} must feed the LDR’s strip from +: one end pin on the + rail, the wiper on the LDR’s strip (the third pin may stay free).` };
    const dark = tapIn(ctx, 'dark') ?? 0;
    const torch = tapIn(ctx, 'torch') ?? 0;
    if (!ldrOnMinus(ctx) || dark < torch) return { level: 'info', text: 'Backwards: the LDR must be at the bottom (to −), the pot on top.' };
    const dusk = tapIn(ctx, 'dusk') ?? 0;
    if (!inside(dusk, 5.7, 6.3)) return { level: 'info', text: `At dusk the middle would be at ${dusk.toFixed(2)} V. ${dusk < 6 ? 'Too low: less resistance on top' : 'Too high: more resistance on top'}. Turn ${pot.label} (select it, then the slider or [ and ]).` };
    if ((tapIn(ctx, 'room') ?? 9) >= 3) return { level: 'info', text: 'At dusk it is right, but in room light it stays too high. Check that nothing else feeds the middle strip.' };
    if (lightNow(ctx) !== 'dusk') return { level: 'info', text: `Set: ${dusk.toFixed(2)} V at dusk. Now make it dusk: select ${ldr.label} and pick Dusk, then measure.` };
    const m = readingOn(ctx, [at.tap]);
    if (m === null) return { level: 'info', text: `Dusk. ${probeAdvice(ctx, 'the LDR’s middle strip')}` };
    return { level: 'good', text: `${m.toFixed(2)} V at dusk: the lamp comes on right now.` };
  },
};

// ====================================================================== Side hex: Loading

const LOADING_CARD: KnowledgeCard = {
  title: 'Loading a divider',
  wiki: 'Voltage_divider#Loading_effect',
  html: '<p>Hang a load on the middle and it sits <b>in parallel</b> with the lower resistor: together they are less than R<sub>2</sub>, so the middle drops.</p><p class="formula">R<sub>2</sub> ∥ R<sub>L</sub> = R<sub>2</sub>·R<sub>L</sub> / (R<sub>2</sub> + R<sub>L</sub>)</p><p>A load much bigger than R<sub>2</sub> barely changes anything; one about the same size, or smaller, pulls the voltage down.</p>',
};
const STIFF_CARD: KnowledgeCard = {
  title: 'A stiff divider',
  wiki: 'Voltage_divider#Loading_effect',
  html: '<p>Rule of thumb: let at least <b>ten times</b> the load’s current run down the divider. Then the load is a small change and the voltage holds.</p><p>The price: that current runs all the time, load or not, and turns into heat. To feed real loads, circuits use a regulator instead.</p>',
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
  title: 'The sag',
  brief: 'R1 and R2 (10 kΩ each) make 4.5 V in column 12. Measure it. Then hang a 1 kΩ load from column 12 to the − rail and measure again. Swap it for 100 kΩ and measure once more.',
  intro: {
    kicker: 'Side hex',
    headline: 'Loading',
    body: 'A divider gives the right voltage only while nothing takes current from its middle. Connect a load and the voltage sags. How much depends on the load: see it, then build a divider that holds.',
    tools: ['A prebuilt 10 kΩ divider', 'Loads from 1 kΩ to 100 kΩ', 'Pocket multimeter'],
    knowledge: ['The loading effect', 'Resistors in parallel', 'A stiff divider'],
  },
  success: '4.5 V unloaded; 1 kΩ in parallel with R2 is only 909 Ω, so the middle falls to 0.75 V; 100 kΩ barely matters (4.29 V). A divider is only as good as its load is light.',
  battery: BATTERY,
  initial: LD_SAG_PARTS,
  meter: true,
  meterStart: { mode: 'V', black: { hole: 'bn14' } },
  toolbox: [{ kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 100000 }],
  goals: [
    { id: 'bare', label: 'No load: 4.4–4.6 V measured in column 12', latch: true, met: (ctx) => sagLoads(ctx).length === 0 && inside(sagReading(ctx) ?? -1, 4.4, 4.6) },
    { id: 'heavy', label: '1 kΩ load: measured below 1 V', latch: true, met: (ctx) => onlyLoad(ctx, 1000) && inside(sagReading(ctx) ?? -1, 0.5, 1) },
    { id: 'light', label: '100 kΩ load instead: measured 4.2–4.4 V', latch: true, met: (ctx) => onlyLoad(ctx, 100000) && inside(sagReading(ctx) ?? -1, 4.2, 4.4) },
    noBurnt,
  ],
  knowledge: [LOADING_CARD, PARALLEL_CARD, DIVIDER_CARD],
  hint(ctx) {
    const t = meterTrouble(ctx) ?? troubleHint(ctx);
    if (t) return t;
    if (!sagIntact(ctx)) return { level: 'warn', text: 'The divider is broken: R1 from + to column 12, R2 from column 12 to −. Press Reset to rebuild it.' };
    const loads = sagLoads(ctx);
    const m = sagReading(ctx);
    const where = probeAdvice(ctx, 'column 12');
    const done = ctx.latched ?? new Set<string>();
    if (loads.length > 1) return { level: 'info', text: 'One load at a time: take the extra one away.' };
    if (loads.length === 0) {
      if (!done.has('bare')) return m === null ? { level: 'info', text: `First, unloaded. ${where}` } : { level: 'good', text: `${m.toFixed(2)} V with nothing attached. Now hang the 1 kΩ load from column 12 to −.` };
      return { level: 'info', text: `Hang ${done.has('heavy') ? 'the 100 kΩ' : 'the 1 kΩ'} load from column 12 (a free hole in rows f–j) to the − rail.` };
    }
    const load = loads[0];
    if (m === null) return { level: 'info', text: `${formatOhms(load.ohms ?? 0)} attached. ${where}` };
    if (load.ohms === 1000) return { level: 'good', text: `${m.toFixed(2)} V: the load in parallel with R2 makes 909 Ω, and the middle collapses.${done.has('light') ? '' : ' Now swap it for 100 kΩ.'}` };
    return { level: 'good', text: `${m.toFixed(2)} V: 100 kΩ hardly changes R2.${done.has('heavy') ? '' : ' Now try the 1 kΩ load.'}` };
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
  title: 'Hold it steady',
  brief: 'RL (1 kΩ, from column 20 to −) stands for a gadget that needs 4.5 V (±0.3 V), plugged in or not. Feed column 20 from a divider that holds the voltage either way, without any resistor running hot (¼ W).',
  success: '100 Ω over 100 Ω: 4.5 V unplugged, 4.29 V with the gadget. It works, but over 40 mA runs down the divider all the time to feed a gadget that takes 4 mA. That waste is why real circuits use a regulator.',
  battery: BATTERY,
  initial: LD_STIFF_PARTS,
  meter: true,
  toolbox: [47, 100, 220, 470, 1000, 10000].map((ohms): ToolItem => ({ kind: 'resistor', ohms })),
  goals: [
    { id: 'loaded', label: 'With RL: 4.2–4.8 V on column 20', met: (ctx) => gadgetFed(ctx) && inside(stiffLoaded(ctx), STIFF_LO, STIFF_HI) },
    { id: 'unloaded', label: 'Without RL it would still be 4.2–4.8 V', met: (ctx) => gadgetFed(ctx) && inside(stiffUnloaded(ctx), STIFF_LO, STIFF_HI) },
    { id: 'cool', label: 'No resistor over ¼ W', met: (ctx) => gadgetFed(ctx) && ctx.sim.hotResistors.size === 0 },
    noBurnt,
  ],
  knowledge: [STIFF_CARD, LOADING_CARD, DIVIDER_CARD],
  hint(ctx) {
    const hot = [...ctx.sim.hotResistors].map((id) => ctx.circuit.parts.find((p) => p.id === id)).find(Boolean);
    if (hot && gadgetFed(ctx)) return { level: 'warn', text: `${hot.label} runs hot (${formatWatts(ctx.sim.resistorPower.get(hot.id) ?? 0)}): too much current down the divider. Go one step bigger.` };
    const t = troubleHint(ctx);
    if (t) return t;
    if (!ctx.circuit.parts.some((p) => p.id === 'rl')) return { level: 'warn', text: 'RL is gone: press Reset to put the gadget back.' };
    if (!gadgetFed(ctx)) return { level: 'info', text: 'Build a divider whose middle is column 20: + → resistor → column 20 → resistor → −. RL already hangs there.' };
    const on = stiffLoaded(ctx);
    const off = stiffUnloaded(ctx);
    const both = `Plugged in: ${on.toFixed(2)} V; unplugged: ${off.toFixed(2)} V.`;
    if (!inside(off, STIFF_LO, STIFF_HI)) return { level: 'info', text: `${both} Unplugged it must be about 4.5 V too: two equal resistors.` };
    if (!inside(on, STIFF_LO, STIFF_HI)) return { level: 'info', text: `${both} RL pulls it down: the divider is too weak for a 1 kΩ load. Use smaller resistors, so much more current flows down the divider than into RL.` };
    return { level: 'good', text: `${both} Steady either way.` };
  },
};

// ====================================================================== V-A Curves

const TRACER_CARD: KnowledgeCard = {
  title: 'The curve tracer',
  wiki: 'Semiconductor_curve_tracer',
  html: '<p>Clip red (+) and black (COM) on either side of a part. The tracer sweeps its own voltage from − to + and draws the current that flows at each step: <b>across</b> the voltage on the part, <b>up</b> the current into it. One picture shows how the part behaves at every voltage.</p><p><b>HOLD</b> keeps the curve on the screen (dashed) while you trace another; <b>CLR</b> wipes it. The sweep is a short pulse: nothing burns on the tracer.</p>',
};
const VA_LINE_CARD: KnowledgeCard = {
  title: 'A resistor is a straight line',
  wiki: 'Current%E2%80%93voltage_characteristic',
  html: '<p>Ohm’s law, I = V / R, says the current grows in step with the voltage: double the volts, double the current. Drawn, that is a straight line through zero, the same both ways.</p><p>The <b>slope</b> is the resistance turned upside down: a steep line is a small resistance, a flat one a big resistance. Read any point on it: R = V / I.</p>',
};
const VA_PARALLEL_CARD: KnowledgeCard = {
  title: 'Side by side, currents add',
  wiki: 'Series_and_parallel_circuits',
  html: '<p>Two parts side by side get the same voltage, and each takes its own current: at every voltage, add the two currents. Two equal resistors make a line twice as steep: half the resistance.</p>',
};
const KNEE_CARD: KnowledgeCard = {
  title: 'The diode’s knee',
  wiki: 'Diode#Current%E2%80%93voltage_characteristic',
  html: '<p>A diode’s curve is not a line. Backwards: nothing, a flat line along zero. Forwards: almost nothing until the <b>knee</b>, then the current shoots up while the voltage hardly moves. A silicon diode such as the 1N4001 bends at about 0.6–0.7 V.</p><p>That is why a diode “drops about 0.7 V”: whatever the current, its voltage stays near the knee.</p>',
};
const LED_KNEE_CARD: KnowledgeCard = {
  title: 'Every LED colour has its knee',
  wiki: 'Light-emitting_diode#Colors_and_materials',
  html: '<p>An LED is a diode too, made of other materials: its knee sits higher, and the colour decides where. Red about 1.8–2.0 V, yellow 2.1 V, green and blue (InGaN) 2.9–3.1 V.</p><p>The knee is the LED’s <b>forward voltage</b>, the number in every datasheet and every resistor calculation.</p>',
};
const SERIES_CURVES_CARD: KnowledgeCard = {
  title: 'In a row, volts add',
  wiki: 'Series_and_parallel_circuits',
  html: '<p>Parts in a row carry the same current, and their voltages add. To draw the pair, take each current and add up the voltage each part needs for it.</p><p>An LED with a resistor: the LED’s knee, leaning over. At 5 mA a 100 Ω resistor adds 0.5 V; at 15 mA, 1.5 V.</p>',
};

/** Whether the tracer's live curve passes cross k. */
const passes = (ctx: GoalCtx, k: number): boolean => Boolean(ctx.tracer && through(ctx.tracer.live, ctx.tracer.targets[k], ctx.tracer.range));
/** Whether the held curve passes cross k. */
const heldPasses = (ctx: GoalCtx, k: number): boolean => Boolean(ctx.tracer && through(ctx.tracer.held, ctx.tracer.targets[k], ctx.tracer.range));
const liveStraight = (ctx: GoalCtx): boolean => Boolean(ctx.tracer && straight(ctx.tracer.live, ctx.tracer.range));
const mA = (a: number): string => `${(a * 1000).toFixed(a < 0.01 ? 1 : 0)} mA`;
const crossName = (ctx: GoalCtx, k: number): string => {
  const t = ctx.tracer!.targets[k];
  return `cross ${k + 1} (${Number(t.v.toFixed(2))} V, ${mA(t.i)})`;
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
  const t = ctx.tracer;
  if (!t) return null;
  const trouble = troubleHint(ctx);
  if (trouble) return trouble;
  if (!t.live) return { level: 'info', text: 'Clip the tracer on: drag red (+) into a hole on the strip of one leg, black (COM) onto the strip of the other leg.' };
  const onScreen = t.live.filter((p) => Math.abs(p.v) <= t.range.v && Math.abs(p.i) <= t.range.i);
  if (t.live.every((p) => Math.abs(p.v) < t.range.v * 0.01)) return { level: 'warn', text: 'A vertical line: the clips are joined straight by a wire, so current flows at 0 V (a short). Put a part between the two strips instead.' };
  if (onScreen.every((p) => Math.abs(p.i) < t.range.i * 0.01)) return { level: 'info', text: 'A flat line along zero: no current flows between the clips at any voltage. Is a part bridging the two strips the clips are on?' };
  return null;
}

/** "your curve passes 4 V at 2.3 mA" for cross k. */
function missText(ctx: GoalCtx, k: number): string {
  const t = ctx.tracer!;
  const target = t.targets[k];
  const i = currentAt(t.live, target.v);
  return i === null ? `It never reaches ${target.v} V on screen.` : `At ${target.v} V it passes ${mA(i)}, ${crossName(ctx, k)} wants ${mA(target.i)}.`;
}

export const VA_LINE: ChallengeDef = {
  id: 'va-line',
  title: 'A straight line',
  brief: 'Meet the curve tracer. Trace a resistor through cross 1 on its screen, then make a line twice as steep through cross 2.',
  intro: {
    kicker: 'New hex · new tool',
    headline: 'V-A Curves',
    body: 'A multimeter gives one voltage and one current. A curve tracer asks a part a hundred questions at once: it sweeps the voltage from − to + and draws the current at every step. A resistor turns out to be a straight line; a diode, an LED and a lamp do not.',
    tools: ['Curve tracer: + (red) and COM (black)', 'Resistors 100 Ω to 10 kΩ'],
    knowledge: ['Reading a V-A curve', 'Slope and resistance', 'Parallel parts'],
  },
  success: 'Straight lines through zero, the same both ways: that is Ohm’s law drawn. 1 kΩ gives 4 mA at 4 V; two of them side by side take twice the current: 500 Ω, twice as steep.',
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.02 }, targets: [{ v: 4, i: 0.004 }, { v: 5, i: 0.01 }] },
  toolbox: [{ kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 2200 }, { kind: 'resistor', ohms: 10000 }],
  goals: [
    { id: 'one', label: 'A straight line through cross 1 (4 V, 4 mA)', latch: true, met: (ctx) => passes(ctx, 0) && liveStraight(ctx) },
    { id: 'two', label: 'Twice as steep: through cross 2 (5 V, 10 mA)', latch: true, met: (ctx) => passes(ctx, 1) && liveStraight(ctx) },
  ],
  knowledge: [TRACER_CARD, VA_LINE_CARD, VA_PARALLEL_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'resistor')) return { level: 'info', text: 'Put a resistor on the board, then clip the tracer’s red and black on its two strips.' };
    const t = tracerTrouble(ctx);
    if (t) return t;
    const r = liveOhms(ctx);
    if (r === null) return { level: 'info', text: 'Clip the tracer across one resistor (or a group of them) and nothing else.' };
    const k = done.has('one') ? 1 : 0;
    if (done.has('one') && done.has('two')) return { level: 'good', text: `Both crosses met. This line is ${formatOhms(Math.abs(r))}: R = V / I anywhere along it.` };
    if (passes(ctx, k)) return { level: 'good', text: `${formatOhms(Math.abs(r))}: through ${crossName(ctx, k)}.` };
    const want = ctx.tracer!.targets[k].v / ctx.tracer!.targets[k].i;
    const steeper = Math.abs(r) > want;
    const more = k === 1 && steeper ? ' No resistor in the bin is that small, but two side by side share the current: their curves add up.' : '';
    return { level: 'info', text: `A straight line: ${formatOhms(Math.abs(r))}. ${missText(ctx, k)} ${steeper ? 'It needs to be steeper: less resistance.' : 'It needs to be flatter: more resistance.'}${more}` };
  },
};

export const VA_KNEE: ChallengeDef = {
  id: 'va-knee',
  title: 'The knee',
  brief: 'Trace the 1N4001 diode through cross 1. HOLD its curve and trace a red LED through cross 2 beside it. Then find the LED whose knee goes through cross 3.',
  success: 'Backwards nothing, forwards nothing until the knee, then the current shoots up. The 1N4001 bends at 0.7 V, a red LED at 2 V, green at 2.9 V: the forward voltage is where the knee sits.',
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 5, i: 0.02 }, targets: [{ v: 0.7, i: 0.01 }, { v: 2, i: 0.015 }, { v: 2.9, i: 0.015 }] },
  toolbox: [{ kind: 'diode' }, { kind: 'led', ledColor: 'red' }, { kind: 'led', ledColor: 'green' }, { kind: 'led', ledColor: 'blue' }],
  goals: [
    { id: 'diode', label: 'The diode’s knee through cross 1 (0.7 V, 10 mA)', latch: true, met: (ctx) => passes(ctx, 0) },
    { id: 'red', label: 'Diode on HOLD, a red LED through cross 2 (2 V, 15 mA)', latch: true, met: (ctx) => heldPasses(ctx, 0) && passes(ctx, 1) },
    { id: 'green', label: 'The LED whose knee crosses 3 (2.9 V, 15 mA)', latch: true, met: (ctx) => passes(ctx, 2) },
  ],
  knowledge: [KNEE_CARD, LED_KNEE_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'diode' || p.kind === 'led')) return { level: 'info', text: 'Put the diode on the board, then clip red on its anode’s strip and black on the cathode’s (the band).' };
    const t = tracerTrouble(ctx);
    if (t) return t;
    const tr = ctx.tracer!;
    const live = tr.live!;
    const forward = live.some((p) => p.v > 0 && p.v <= tr.range.v && p.i > tr.range.i * 0.05);
    const backward = live.some((p) => p.v < 0 && p.v >= -tr.range.v && p.i < -tr.range.i * 0.05);
    if (!forward && backward) return { level: 'info', text: 'The current only flows at negative voltage: the part sits backwards between the clips. Swap red and black (or turn the part round).' };
    const knee = voltsAt(live, 0.01);
    if (done.has('diode') && done.has('red') && done.has('green')) return { level: 'good', text: 'Three knees: 0.7 V for silicon, 2 V for red, 2.9 V for green.' };
    if (!done.has('diode')) {
      if (passes(ctx, 0)) return { level: 'good', text: 'The diode’s knee.' };
      return { level: 'info', text: knee === null ? 'Trace the 1N4001 diode: red on the anode, black on the band.' : `This knee passes 10 mA at ${knee.toFixed(2)} V. Cross 1 is for the plain 1N4001 diode, at 0.7 V.` };
    }
    if (!done.has('red')) {
      if (!heldPasses(ctx, 0)) return { level: 'info', text: 'Trace the diode again and press HOLD on the tracer: its curve stays on the screen, dashed. Then clip onto a red LED.' };
      return { level: 'info', text: knee === null ? 'Now clip onto a red LED (red on its long leg, the anode).' : `This one passes 10 mA at ${knee.toFixed(2)} V. Cross 2 wants the red LED.` };
    }
    if (passes(ctx, 2)) return { level: 'good', text: 'That is the knee through cross 3.' };
    const at = voltsAt(live, 0.015);
    return { level: 'info', text: at === null ? 'Which LED reaches 15 mA at 2.9 V? Trace them one by one.' : `This knee passes 15 mA at ${at.toFixed(2)} V; cross 3 is at 2.9 V. ${at < 2.9 ? 'Try an LED with a higher knee.' : 'Try one with a lower knee.'}` };
  },
};

export const VA_ADD: ChallengeDef = {
  id: 'va-add',
  title: 'Curves add up',
  brief: 'Build one curve through crosses 1 and 2 with a red LED and a resistor in a row. Then a straight line through cross 3 from resistors side by side.',
  success: 'In a row, the same current flows through both, so the volts add: the LED’s knee leans over by the resistor’s share. Side by side, both get the same voltage and the currents add: two 220 Ω make 110 Ω.',
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 5, i: 0.02 }, targets: [{ v: 3.5, i: 0.015 }, { v: 2.45, i: 0.005 }, { v: 1.65, i: 0.015 }] },
  toolbox: [{ kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 47 }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 220 }],
  goals: [
    { id: 'series', label: 'LED and resistor in a row: through crosses 1 and 2', latch: true, met: (ctx) => passes(ctx, 0) && passes(ctx, 1) },
    { id: 'parallel', label: 'Resistors side by side: a straight line through cross 3', latch: true, met: (ctx) => passes(ctx, 2) && liveStraight(ctx) },
  ],
  knowledge: [SERIES_CURVES_CARD, VA_PARALLEL_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const t = tracerTrouble(ctx);
    if (t) return t;
    if (done.has('series') && done.has('parallel')) return { level: 'good', text: 'Both done: volts add in a row, currents add side by side.' };
    const tr = ctx.tracer!;
    if (!done.has('series')) {
      if (passes(ctx, 0) || passes(ctx, 1)) return { level: 'info', text: `Through one cross, not both. ${passes(ctx, 0) ? missText(ctx, 1) : missText(ctx, 0)}` };
      const at = voltsAt(tr.live, 0.015);
      if (liveStraight(ctx)) return { level: 'info', text: 'A straight line: only resistors. Crosses 1 and 2 need the LED’s knee, leaned over by a resistor in a row with it.' };
      if (at !== null && at < 2.2) return { level: 'info', text: `The bare knee: 15 mA at ${at.toFixed(2)} V. Cross 1 needs 3.5 V at 15 mA: a resistor in a row adds 1.5 V at that current. Which value is that?` };
      return { level: 'info', text: at === null ? 'Put the red LED and a resistor in a row and clip the tracer across both ends.' : `This pair passes 15 mA at ${at.toFixed(2)} V; cross 1 wants 3.5 V. ${at < 3.5 ? 'More resistance in the row.' : 'Less resistance in the row.'}` };
    }
    const r = liveOhms(ctx);
    if (r === null) return { level: 'info', text: 'Now only resistors between the clips: cross 3 wants a straight line, 1.65 V at 15 mA. That is 110 Ω.' };
    return { level: 'info', text: `A straight line: ${formatOhms(Math.abs(r))}. Cross 3 wants 110 Ω. Two equal resistors side by side halve the resistance.` };
  },
};

// ====================================================================== Side hex: Lamp Curve

const LAMP_CARD: KnowledgeCard = {
  title: 'A filament lamp',
  wiki: 'Incandescent_light_bulb',
  html: `<p>A thin tungsten wire glowing white-hot. Tungsten’s resistance rises as it heats: this ${LAMP.volts} V ${LAMP.amps * 1000} mA bulb measures about ${LAMP.coldOhms} Ω cold but ${LAMP.hotOhms} Ω glowing at ${LAMP.volts} V.</p><p>So its curve starts steep (little resistance, cold) and bends over (more and more resistance as it heats). Read R = V / I at any point: it is different at every point.</p>`,
};
const LAMP_SURGE_CARD: KnowledgeCard = {
  title: 'Switch-on surge',
  wiki: 'Inrush_current',
  html: '<p>Switched on cold, a bulb takes ten times its running current for a few milliseconds, until the filament heats up. That surge is why old bulbs usually failed at the moment they were switched on.</p>',
};

export const LP_CURVE: ChallengeDef = {
  id: 'lp-curve',
  title: 'A bending line',
  brief: 'Trace the lamp through crosses 1 and 2. HOLD its curve, then find the resistor whose straight line meets it at cross 1.',
  intro: {
    kicker: 'Side hex · new part',
    headline: 'Lamp Curve',
    body: 'A light bulb is a resistor that heats up, and hot tungsten resists more. Its curve on the tracer starts steep and bends over: at every voltage it is a different resistance.',
    tools: ['Lamp 6 V 50 mA', 'Resistors 47 Ω to 470 Ω', 'Curve tracer'],
    knowledge: ['Hot filaments resist more', 'Switch-on surge'],
  },
  success: `At ${LAMP.volts} V the lamp is ${LAMP.hotOhms} Ω, the same as the resistor: their curves meet. But at 1 V it passes 20 mA where 120 Ω would pass 8: cold, the filament is only about ${LAMP.coldOhms} Ω.`,
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.08 }, targets: [{ v: 6, i: 0.05 }, { v: 1, i: 0.0204 }] },
  toolbox: [{ kind: 'lamp' }, { kind: 'resistor', ohms: 47 }, { kind: 'resistor', ohms: 120 }, { kind: 'resistor', ohms: 470 }],
  goals: [
    { id: 'lamp', label: 'The lamp through crosses 1 and 2 (6 V, 50 mA and 1 V, 20 mA)', latch: true, met: (ctx) => passes(ctx, 0) && passes(ctx, 1) },
    { id: 'match', label: 'Lamp on HOLD, a resistor’s straight line through cross 1', latch: true, met: (ctx) => heldPasses(ctx, 0) && heldPasses(ctx, 1) && passes(ctx, 0) && liveStraight(ctx) },
  ],
  knowledge: [LAMP_CARD, LAMP_SURGE_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    if (!ctx.circuit.parts.some((p) => p.kind === 'lamp')) return { level: 'info', text: 'Put the lamp on the board and clip the tracer across its two legs.' };
    const t = tracerTrouble(ctx);
    if (t) return t;
    if (done.has('lamp') && done.has('match')) return { level: 'good', text: 'Same at 6 V, very different below: the lamp is not one resistance but many.' };
    if (!done.has('lamp')) {
      if (liveStraight(ctx)) return { level: 'info', text: 'A straight line: that is a resistor. Clip onto the lamp first.' };
      return { level: 'info', text: 'Clip onto the lamp alone: crosses 1 and 2 are points on its curve.' };
    }
    if (!heldPasses(ctx, 0) || !heldPasses(ctx, 1)) return { level: 'info', text: 'Trace the lamp and press HOLD: its curve stays on the screen. Then clip onto a resistor.' };
    const r = liveOhms(ctx);
    if (r === null) return { level: 'info', text: 'The lamp is on HOLD. Now clip onto a resistor alone: which straight line meets the lamp at 6 V, 50 mA?' };
    return { level: 'info', text: `${formatOhms(Math.abs(r))}. ${missText(ctx, 0)} R = V / I at cross 1: 6 V / 50 mA.` };
  },
};

export const LP_PAIR: ChallengeDef = {
  id: 'lp-pair',
  title: 'Two in a row',
  brief: 'Trace two lamps in a row through crosses 1 and 2. HOLD that curve, then trace one lamp alone through cross 3.',
  success: 'Two 120 Ω resistors in a row would pass 25 mA at 6 V. The two lamps pass 36 mA: each gets only 3 V, runs cooler and resists less. Half the voltage is far more than half the current.',
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.08 }, targets: [{ v: 6, i: 0.036 }, { v: 2, i: 0.0205 }, { v: 6, i: 0.05 }] },
  toolbox: [{ kind: 'lamp' }, { kind: 'resistor', ohms: 120 }],
  goals: [
    { id: 'pair', label: 'Two lamps in a row through crosses 1 and 2 (6 V, 36 mA and 2 V, 20 mA)', latch: true, met: (ctx) => passes(ctx, 0) && passes(ctx, 1) },
    { id: 'one', label: 'The pair on HOLD, one lamp alone through cross 3 (6 V, 50 mA)', latch: true, met: (ctx) => heldPasses(ctx, 0) && heldPasses(ctx, 1) && passes(ctx, 2) },
  ],
  knowledge: [LAMP_CARD, SERIES_CURVES_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const lamps = ctx.circuit.parts.filter((p) => p.kind === 'lamp');
    if (lamps.length < 2 && !done.has('pair')) return { level: 'info', text: 'Two lamps in a row: one strip shared between them, the tracer across the far ends.' };
    const t = tracerTrouble(ctx);
    if (t) return t;
    if (done.has('pair') && done.has('one')) return { level: 'good', text: 'At 6 V one lamp takes 50 mA, two in a row 36 mA: not half.' };
    if (!done.has('pair')) {
      if (passes(ctx, 2)) return { level: 'info', text: 'That is one lamp alone (cross 3). Crosses 1 and 2 want two lamps in a row, the clips across both.' };
      if (liveStraight(ctx)) return { level: 'info', text: 'A straight line: a resistor. Crosses 1 and 2 are for two lamps in a row.' };
      return { level: 'info', text: `${missText(ctx, 0)} Two lamps in a row, nothing else between the clips.` };
    }
    if (!heldPasses(ctx, 0) || !heldPasses(ctx, 1)) return { level: 'info', text: 'Trace the pair again and press HOLD. Then clip across one lamp alone.' };
    return { level: 'info', text: `The pair is on HOLD. ${missText(ctx, 2)} Clip across a single lamp.` };
  },
};

// ====================================================================== Side hex: Load Line

const LOAD_LINE_CARD: KnowledgeCard = {
  title: 'The load line',
  wiki: 'Load_line_(electronics)',
  html: '<p>A battery with a resistor in front of it has a straight-line curve of its own: open, it gives the full voltage and no current; shorted, the most current (V / R) at 0 V. Everything it can feed lies on the line between those two ends.</p><p>The part it feeds has its own curve. Only one point lies on both: the <b>operating point</b> (Q), where the circuit will sit.</p>',
};
const MINUS_I_CARD: KnowledgeCard = {
  title: '−I: tracing a supply',
  wiki: 'Th%C3%A9venin%27s_theorem',
  html: '<p>A part takes current in; a supply pushes it out. Traced as it is, a supply’s line runs below zero. <b>−I</b> turns the current over, so the supply’s line and the part’s curve share the same corner of the screen and cross.</p>',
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
  title: 'Where they meet',
  brief: 'R1 hangs from + with its far end free. Trace the red LED and HOLD it. Then clip across the gap (red on R1’s free end, black on −) with −I on: the circuit’s own line. Where they cross, the LED will sit: plug it in and see.',
  intro: {
    kicker: 'Side hex',
    headline: 'Load Line',
    body: 'A part does not choose its own current: the circuit feeding it has a curve too, a straight line. Draw both on one screen and the operating point is where they cross. Engineers did this with a ruler and a datasheet long before simulators.',
    tools: ['Red LED', 'Curve tracer with −I'],
    knowledge: ['The load line', '−I: tracing a supply'],
  },
  success: 'The circuit’s line runs from 9 V (nothing connected) to 19 mA (the gap shorted). The LED’s curve crosses it at about 2 V and 15 mA, and that is just what it runs at once plugged in.',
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
    { id: 'held', label: 'The red LED’s curve on HOLD', latch: true, met: heldIsLed },
    {
      id: 'line',
      label: 'The circuit’s line (−I on) across the gap, crossing the LED’s curve',
      latch: true,
      met: (ctx) => {
        const t = ctx.tracer;
        return Boolean(t && t.flip && heldIsLed(ctx) && through(t.live, { v: 0, i: 9 / 470.5 }, t.range) && through(t.live, { v: 9, i: 0 }, t.range) && crossing(t.held, t.live, t.range));
      },
    },
    { id: 'lit', label: 'The LED in the gap, lit at the crossing (14–16 mA)', met: (ctx) => { const i = ledInGap(ctx, ctx.sim.netlist.netOfHole('h15')); return i !== null && i >= 0.014 && i <= 0.016; } },
  ],
  knowledge: [LOAD_LINE_CARD, MINUS_I_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const t = ctx.tracer!;
    const i = ledInGap(ctx, ctx.sim.netlist.netOfHole('h15'));
    if (done.has('held') && done.has('line')) {
      if (i !== null && i >= 0.014 && i <= 0.016) return { level: 'good', text: `${mA(i)} through the LED: the operating point the two curves predicted.` };
      return { level: 'info', text: 'Now plug the LED into the gap: anode (long leg) on R1’s free strip, cathode to the − rail.' };
    }
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    if (!done.has('held')) {
      if (!ctx.circuit.parts.some((p) => p.kind === 'led')) return { level: 'info', text: 'Put the red LED on the board away from R1, clip the tracer across it (red on the long leg) and press HOLD.' };
      if (!t.live) return { level: 'info', text: 'Clip the tracer across the LED: red on the anode’s strip, black on the cathode’s.' };
      if (t.flip) return { level: 'info', text: '−I is on: the LED’s curve is drawn upside down. Turn −I off for the LED, then HOLD.' };
      return { level: 'info', text: 'When the LED’s knee is on the screen, press HOLD.' };
    }
    if (!t.live) return { level: 'info', text: 'Now clip across the gap: red on R1’s free strip (column 15), black on the − rail.' };
    if (!t.flip) return { level: 'info', text: 'That line runs below zero: the circuit pushes current out of red. Press −I to turn it over.' };
    return { level: 'info', text: 'Clip red on R1’s free end and black on the − rail, nothing else between them.' };
  },
};

export const LL_PICK: ChallengeDef = {
  id: 'll-pick',
  title: 'Pick the line',
  brief: 'This time you choose the resistor. Hold the red LED’s curve, then find the resistor (from + to the gap) whose line crosses it on cross 1: 2 V, 10 mA. Then plug the LED in.',
  success: 'The line runs from 9 V down to 9 V / R at 0 V: a bigger resistor makes it flatter, and the crossing slides down the LED’s knee. 680 Ω puts it at 10 mA. Without the tracer: (9 − 2) V / 10 mA = 700 Ω, and 680 Ω is the nearest standard value.',
  battery: BATTERY,
  meter: true,
  instrument: 'tracer',
  tracer: { range: { v: 10, i: 0.02 }, targets: [{ v: 2, i: 0.01 }] },
  initial: [{ id: 'w1', kind: 'wire', label: 'W1', legs: ['bp10', 'j10'], color: '#C9281C' }],
  toolbox: [{ kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 680 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    {
      id: 'q',
      label: 'The LED’s curve and the circuit’s line meet on cross 1 (2 V, 10 mA)',
      latch: true,
      met: (ctx) => {
        const t = ctx.tracer;
        const q = t && crossing(t.held, t.live, t.range);
        return Boolean(q && t && heldIsLed(ctx) && Math.hypot((q.v - 2) / t.range.v, (q.i - 0.01) / t.range.i) < TARGET_TOL);
      },
    },
    { id: 'lit', label: 'Built: the LED from the gap to −, lit at 9.5–11 mA', met: (ctx) => { const i = ledInGap(ctx, null); return i !== null && i >= 0.0095 && i <= 0.011; } },
  ],
  knowledge: [LOAD_LINE_CARD, MINUS_I_CARD, TRACER_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const t = ctx.tracer!;
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    if (done.has('q')) {
      const i = ledInGap(ctx, null);
      if (i !== null && i >= 0.0095 && i <= 0.011) return { level: 'good', text: `${mA(i)}: right on the crossing.` };
      return { level: 'info', text: i === null ? 'Plug the LED in: anode on the resistor’s free strip, cathode to the − rail.' : `The LED runs at ${mA(i)}. Use the resistor whose line crossed at 10 mA.` };
    }
    if (!heldIsLed(ctx)) return { level: 'info', text: 'First the LED alone: clip across it (red on the long leg), −I off, and press HOLD.' };
    const q = crossing(t.held, t.live, t.range);
    if (!t.live) return { level: 'info', text: 'Put a resistor from the end of W1 (column 10) to a free strip, then clip across the gap: red on its free end, black on −. −I on.' };
    if (!t.flip) return { level: 'info', text: 'Press −I to turn the supply’s line over, so it crosses the LED’s curve.' };
    if (!q) return { level: 'info', text: 'No crossing yet: clip red on the resistor’s free end, black on the − rail.' };
    return { level: 'info', text: `They cross at ${q.v.toFixed(2)} V, ${mA(q.i)}. ${q.i > 0.01 ? 'Too much current: a bigger resistor makes the line flatter.' : 'Too little: a smaller resistor makes the line steeper.'}` };
  },
};

// ====================================================================== Regulators

const BATTERY_12: Battery = { ...BATTERY, volts: 12 };
const AC_12V: Battery = { ...BATTERY, volts: 12, ac: { hz: 50 } };

const REGULATOR_CARD: KnowledgeCard = {
  title: 'The linear regulator',
  wiki: 'Linear_regulator',
  html: '<p>Three legs: <b>IN</b>, <b>GND</b>, <b>OUT</b>. Inside, a transistor between IN and OUT is turned up or down a thousand times a second so that OUT stays at exactly 5 V above GND, whatever the input does and whatever the load takes.</p><p>The LM7805 (pins IN, GND, OUT, looking at its printed face) is the classic: any input from about 7 V up, 5 V out.</p>',
};
const DROPOUT_CARD: KnowledgeCard = {
  title: 'Headroom and dropout',
  wiki: 'Low-dropout_regulator',
  html: '<p>The transistor inside can only take voltage away, never add it, and it needs some across itself to work: about <b>2 V</b> for the LM7805. Below 7 V in, the output just follows the input 2 V lower: <b>dropout</b>.</p><p>Low-dropout (LDO) regulators get by with a few tenths of a volt.</p>',
};
const REG_SUPPLY_CARD: KnowledgeCard = {
  title: 'Rectify, smooth, regulate',
  wiki: 'Power_supply#Linear_power_supply',
  html: '<p>The bridge turns AC into bumps, the capacitor fills the gaps (leaving a little ripple), the regulator irons out the rest. As long as the bottom of the ripple stays above 7 V, the LM7805 gives a flat 5 V.</p><p>This is what was inside every mains adapter for decades.</p>',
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
  const t = meterTrouble(ctx) ?? troubleHint(ctx);
  if (t) return t;
  for (const p of ctx.circuit.parts) {
    if (p.kind !== 'reg') continue;
    const st = ctx.sim.regs.get(p.id);
    if (st?.mode === 'shutdown') return { level: 'warn', text: `${p.label} would have to turn too many watts into heat, so it shut itself down: its output is off. Less load, less input voltage, or a heatsink.` };
    const nets = regNetsOf(ctx, p);
    if (nets && nets.output === ctx.sim.netlist.plus) return { level: 'warn', text: `${p.label}’s OUT is on the + rail: the pins are ${REG_MODELS[p.model ?? 'LM7805'].pins.join(', ')}, from the left with the printed face towards you.` };
  }
  return null;
}

export const RG_FIVE: ChallengeDef = {
  id: 'rg-five',
  title: 'Five volts, steady',
  brief: 'Wire the LM7805: IN on +, GND on −, OUT on a strip of its own. Measure OUT, then hang a load on it (an LED with a resistor) and measure again: still 5 V (4.9–5.1 V).',
  intro: {
    kicker: 'New hex · new part',
    headline: 'Regulators',
    body: 'A divider sags under a load, a zener wastes current all the time. A regulator chip does the job properly: whatever comes in (above about 7 V) and whatever the load takes, its output stays at 5 V. Then: what it needs to work, and what it costs.',
    tools: ['LM7805 regulator (IN, GND, OUT)', 'Red LED, resistors', 'Multimeter'],
    knowledge: ['The linear regulator', 'Headroom and dropout', 'Rectify, smooth, regulate'],
  },
  success: '9 V in, 5.00 V out, with or without the load. The chip turns its inner transistor up and down so that OUT never moves; the 4 V it takes away it turns into a little heat.',
  battery: BATTERY,
  meter: true,
  toolbox: [{ kind: 'reg', model: 'LM7805' }, { kind: 'led', ledColor: 'red' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'wired', label: 'LM7805: IN on +, GND on −, OUT on a strip of its own', met: (ctx) => Boolean(reg5Wired(ctx)) },
    { id: 'measured', label: 'OUT measured at 4.9–5.1 V', latch: true, met: (ctx) => { const at = reg5Wired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m !== null && m !== undefined && inside(m, 4.9, 5.1); } },
    { id: 'loaded', label: 'Still 4.9–5.1 V measured with a load taking at least 5 mA', latch: true, met: (ctx) => { const at = reg5Wired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return Boolean(at && m !== null && m !== undefined && inside(m, 4.9, 5.1) && regOut(ctx, at.reg) >= 0.005); } },
    noBurnt,
  ],
  knowledge: [REGULATOR_CARD, DROPOUT_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = regTrouble(ctx);
    if (t) return t;
    const reg = regsOf(ctx.circuit, 'LM7805')[0];
    if (!reg) return { level: 'info', text: 'Put the LM7805 on the board: its three legs go into three neighbouring holes of one row. Left to right: IN, GND, OUT.' };
    const at = reg5Wired(ctx);
    if (!at) return { level: 'info', text: `Wire ${reg.label}: IN (left leg) to the + rail, GND (middle) to the − rail, OUT (right) stays on a strip of its own.` };
    const v = netV(ctx, at.nets.output);
    const m = readingOn(ctx, [at.nets.output]);
    const done = ctx.latched ?? new Set<string>();
    if (m === null) return { level: 'info', text: `OUT is at ${v.toFixed(2)} V. ${probeAdvice(ctx, 'the OUT strip')}` };
    if (done.has('loaded')) return { level: 'good', text: `${m.toFixed(2)} V with ${mA(regOut(ctx, at.reg))} going out: steady.` };
    if (regOut(ctx, at.reg) < 0.005) return { level: 'info', text: `${m.toFixed(2)} V, but nothing takes current from it yet. Add a load from OUT to −: an LED with a resistor in a row.` };
    return { level: 'info', text: `${m.toFixed(2)} V with ${mA(regOut(ctx, at.reg))} out.` };
  },
};

export const RG_DROPOUT: ChallengeDef = {
  id: 'rg-dropout',
  title: 'Headroom',
  brief: 'This LM7805 is fed through R1 (100 Ω), like a long thin cable: the more the load takes, the less reaches IN. Find a load (resistor from OUT to −) that still gets 5 V (4.9–5.1 V) at 9 mA or more, then one that makes OUT sag below 4.8 V, and measure IN while it sags.',
  success: 'With 470 Ω the input sits at 7.5 V: just enough. With 220 Ω the cable drops more, IN falls to 6.6 V, and the regulator has no room left: OUT follows IN, 2 V lower. Keep the input 2 V above the output, always.',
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
    { id: 'ok', label: 'OUT measured at 4.9–5.1 V with at least 9 mA out', latch: true, met: (ctx) => { const at = regAt(ctx); const m = at && readingOn(ctx, [at.nets.output]); return Boolean(at && m != null && inside(m, 4.9, 5.1) && regOut(ctx, at.reg) >= 0.009); } },
    { id: 'sag', label: 'A heavier load: OUT measured below 4.8 V', latch: true, met: (ctx) => { const at = regAt(ctx); const m = at && readingOn(ctx, [at.nets.output]); return Boolean(at && m != null && m < 4.8 && m > 1 && regOut(ctx, at.reg) > 0.009); } },
    { id: 'head', label: 'While it sags: IN measured below 7 V', latch: true, met: (ctx) => { const at = regAt(ctx); const m = at && readingOn(ctx, [at.nets.input]); return Boolean(at && m != null && m < 7 && ctx.sim.regs.get(at.reg.id)?.mode === 'drop'); } },
  ],
  knowledge: [DROPOUT_CARD, REGULATOR_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = regTrouble(ctx);
    if (t) return t;
    const at = regAt(ctx);
    if (!at) return { level: 'info', text: 'U1’s OUT is the strip at column 12: put a resistor from there to the − rail.' };
    const i = regOut(ctx, at.reg);
    const vin = netV(ctx, at.nets.input);
    const vout = netV(ctx, at.nets.output);
    const done = ctx.latched ?? new Set<string>();
    const mode = ctx.sim.regs.get(at.reg.id)?.mode;
    if (i < 0.002) return { level: 'info', text: `IN ${vin.toFixed(2)} V, OUT ${vout.toFixed(2)} V, and no load. Put a resistor from OUT (column 12) to −, then measure.` };
    const state = mode === 'drop' ? `In dropout: IN is only ${vin.toFixed(2)} V, OUT follows 2 V below.` : `${(vin - vout).toFixed(2)} V of headroom.`;
    if (!done.has('ok')) return { level: 'info', text: `${mA(i)} out. ${state} ${i < 0.009 ? 'The goal wants at least 9 mA and still 5 V.' : probeAdvice(ctx, 'OUT')}` };
    if (!done.has('sag')) return { level: 'info', text: `${mA(i)} out. ${state} Now a heavier load: smaller resistance, more current, more drop in R1.` };
    if (!done.has('head')) return { level: 'info', text: `${state} Measure IN (column 10) now.` };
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
  title: 'From the wall',
  brief: 'A 12 V transformer, a bridge and 1000 µF are ready: DC with ripple between columns 20 (+) and 21 (−). Add the LM7805 (IN on 20, GND on 21) and a load on OUT, then put the scope across OUT and GND: a flat 4.9–5.1 V at every moment.',
  success: 'The capacitor’s voltage still ripples, but it never dips below 7 V, so the LM7805 has room all the time and its output is dead flat. Transformer, bridge, capacitor, regulator: a mains power supply.',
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
    { id: 'flat', label: 'Scope across OUT and GND: 4.9–5.1 V at every moment', latch: true, met: (ctx) => { const t = traceOnOut(ctx); return Boolean(t && t.trace.every((v) => inside(v, 4.9, 5.1))); } },
    { id: 'loaded', label: 'A load on OUT taking at least 5 mA', met: (ctx) => { const at = regAt(ctx); return Boolean(at && regOut(ctx, at.reg) >= 0.005); } },
    noBurnt,
  ],
  knowledge: [REG_SUPPLY_CARD, RIPPLE_CARD, DROPOUT_CARD],
  hint(ctx) {
    const t = regTrouble(ctx);
    if (t) return t;
    const reg = regsOf(ctx.circuit, 'LM7805')[0];
    if (!reg) return { level: 'info', text: 'Put the LM7805 with IN on column 20 (the capacitor’s +), GND on 21 (its −); OUT lands on 22.' };
    const at = regAt(ctx);
    if (!at) return { level: 'info', text: `${reg.label}: IN on column 20, GND on 21, OUT on a strip of its own.` };
    if (regOut(ctx, at.reg) < 0.005) return { level: 'info', text: 'Now a load from OUT to GND (column 21, not the − rail: that is one of the AC wires): an LED with a resistor.' };
    const tr = traceOnOut(ctx);
    if (!tr) return { level: 'info', text: 'Put the scope across OUT: red on the OUT strip, black on GND (column 21).' };
    const lo = Math.min(...tr.trace);
    const hi = Math.max(...tr.trace);
    if (lo >= 4.9 && hi <= 5.1) return { level: 'good', text: `${lo.toFixed(2)}–${hi.toFixed(2)} V: flat. Move red to column 20 to see the ripple the regulator irons out.` };
    return { level: 'info', text: `OUT swings ${lo.toFixed(2)}–${hi.toFixed(2)} V.` };
  },
};

// ====================================================================== Side hex: LM317

const LM317_CARD: KnowledgeCard = {
  title: 'The adjustable LM317',
  wiki: 'Voltage_regulator',
  html: '<p>The LM317 holds OUT exactly <b>1.25 V above its ADJ pin</b>. Put a divider from OUT to −, ADJ on its middle: R1 (OUT to ADJ) carries 1.25 V, and the same current flows on through R2.</p><p class="formula">V<sub>out</sub> = 1.25 V · (1 + R2 / R1)</p><p>Pins, printed face towards you: ADJ, OUT, IN.</p>',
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
  if (!reg) return { level: 'info', text: 'Put the LM317 on the board. Left to right: ADJ, OUT, IN.' };
  const at = adjWired(ctx);
  if (!at) return { level: 'info', text: `${reg.label}: IN (right leg) to the + rail; OUT (middle) on its own strip with a resistor down to ADJ’s strip (left leg); from ADJ another resistor to −.` };
  const v = netV(ctx, at.nets.output);
  const m = readingOn(ctx, [at.nets.output]);
  if (m === null) return { level: 'info', text: `OUT is at ${v.toFixed(2)} V. ${probeAdvice(ctx, 'OUT')}` };
  if (Math.abs(m - goal) <= 0.1) return { level: 'good', text: `${m.toFixed(2)} V.` };
  return { level: 'info', text: `${m.toFixed(2)} V; ${goal} V wanted. ${m < goal ? 'More R2 (ADJ to −) or less R1 (OUT to ADJ).' : 'Less R2 or more R1.'} 1.25 V · (1 + R2 / R1).` };
}

export const ADJ_SET: ChallengeDef = {
  id: 'adj-set',
  title: 'Two resistors set it',
  brief: 'Make 3.3 V (3.15–3.45 V) from 12 V with the LM317: R1 from OUT to ADJ, R2 from ADJ to −. Pick the pair, then measure OUT.',
  intro: {
    kicker: 'Side hex',
    headline: 'LM317',
    body: 'The LM7805 gives 5 V and nothing else. Its adjustable cousin, the LM317, gives whatever two resistors tell it: 1.25 V up to almost the input. The same divider formula, turned around.',
    tools: ['LM317 (ADJ, OUT, IN)', 'Resistors, a 10 kΩ pot', '12 V battery'],
    knowledge: ['1.25 V above ADJ'],
  },
  success: '330 Ω and 560 Ω: 1.25 V · (1 + 560 / 330) = 3.37 V. The 3.3 V that most microcontrollers run on, from any battery.',
  battery: BATTERY_12,
  meter: true,
  toolbox: [{ kind: 'reg', model: 'LM317' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 330 }, { kind: 'resistor', ohms: 560 }, { kind: 'resistor', ohms: 1000 }],
  goals: [
    { id: 'adj', label: 'LM317: IN on +, ADJ on the tap between R1 and R2', met: (ctx) => Boolean(adjWired(ctx)) },
    { id: 'v33', label: 'OUT measured at 3.15–3.45 V', latch: true, met: (ctx) => { const at = adjWired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m != null && inside(m, 3.15, 3.45); } },
    noBurnt,
  ],
  knowledge: [LM317_CARD, REGULATOR_CARD, MULTIMETER_CARD],
  hint(ctx) {
    return regTrouble(ctx) ?? adjHint(ctx, 3.3);
  },
};

export const ADJ_KNOB: ChallengeDef = {
  id: 'adj-knob',
  title: 'Any voltage',
  brief: 'A bench supply with a knob: 1 kΩ as R1, the 10 kΩ pot as R2 (wiper and one end). Turn it to 3.0 V and measure, then to 9.0 V and measure (±0.1 V each).',
  success: 'One knob, 1.25 V to 10 V. That is a lab power supply: an LM317, two resistors and a pot.',
  battery: BATTERY_12,
  meter: true,
  toolbox: [{ kind: 'reg', model: 'LM317' }, { kind: 'resistor', ohms: 1000 }, { kind: 'pot', ohms: 10000 }],
  goals: [
    { id: 'low', label: 'OUT measured at 2.9–3.1 V', latch: true, met: (ctx) => { const at = adjWired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m != null && inside(m, 2.9, 3.1); } },
    { id: 'high', label: 'OUT measured at 8.9–9.1 V', latch: true, met: (ctx) => { const at = adjWired(ctx); const m = at && readingOn(ctx, [at.nets.output]); return m != null && inside(m, 8.9, 9.1); } },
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
  title: 'Where the volts go',
  wiki: 'Linear_regulator#Efficiency_and_heat_dissipation',
  html: '<p>A linear regulator gets rid of the extra voltage by burning it: <b>P = (V<sub>in</sub> − V<sub>out</sub>) × I</b>. 12 V to 5 V at 200 mA is 1.4 W, the heat of a small torch bulb, in a chip the size of a fingernail.</p><p>A bare TO-220 sheds about 1.5 W; then the LM7805 protects itself and <b>shuts down</b>.</p>',
};
const HEATSINK_CARD: KnowledgeCard = {
  title: 'Heatsinks',
  wiki: 'Heat_sink',
  html: '<p>The metal tab is there to be screwed to something: an aluminium heatsink with fins spreads the heat into the air, here five times as much. Select the regulator and press <b>Heatsink on</b>.</p>',
};
const EFFICIENCY_CARD: KnowledgeCard = {
  title: 'Efficiency',
  wiki: 'Electrical_efficiency',
  html: '<p>The current into IN is the current out of OUT (plus a few mA the chip uses itself): a linear regulator is a valve, not a transformer. So power out / power in = V<sub>out</sub> / V<sub>in</sub>: 5 V from 12 V is only 42 % efficient.</p><p><b>Switching regulators</b> chop the input instead and reach 90 %: that is in every phone charger.</p>',
};

/** Lamps from a regulator's OUT to −, and how many of them glow. */
function lampsOn(ctx: GoalCtx, out: string): { n: number; lit: number } {
  const nl = ctx.sim.netlist;
  const on = ctx.circuit.parts.filter((p) => p.kind === 'lamp' && !p.burnt && ((nl.netOfHole(p.legs[0]) === out && nl.netOfHole(p.legs[1]) === nl.minus) || (nl.netOfHole(p.legs[1]) === out && nl.netOfHole(p.legs[0]) === nl.minus)));
  return { n: on.length, lit: on.filter((p) => (ctx.sim.lamps.get(p.id)?.power ?? 0) >= LAMP.glowW).length };
}

export const HEAT_SINK: ChallengeDef = {
  id: 'heat-sink',
  title: 'Too hot to touch',
  brief: 'From 12 V, light lamps on the LM7805’s 5 V, each lamp from OUT to the − rail. Add them one by one until the chip gives up and shuts down. Then screw on a heatsink and get five lamps glowing.',
  success: 'Five lamps take 240 mA. 7 V × 240 mA = 1.7 W: too much for a bare TO-220, which shut itself down. With the heatsink the same heat goes into the fins and the air.',
  battery: BATTERY_12,
  meter: false,
  heatsink: true,
  toolbox: [{ kind: 'reg', model: 'LM7805' }, { kind: 'lamp' }],
  goals: [
    { id: 'shut', label: 'Lamps on OUT until the bare chip shuts down', latch: true, met: (ctx) => regsOf(ctx.circuit, 'LM7805').some((p) => !p.heatsink && ctx.sim.regs.get(p.id)?.mode === 'shutdown') },
    { id: 'lit', label: 'Five lamps glowing on OUT', met: (ctx) => { const at = reg5Wired(ctx); return Boolean(at && lampsOn(ctx, at.nets.output).lit >= 5); } },
    noBurnt,
  ],
  knowledge: [REG_HEAT_CARD, HEATSINK_CARD, LAMP_CARD],
  hint(ctx) {
    const done = ctx.latched ?? new Set<string>();
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    const reg = regsOf(ctx.circuit, 'LM7805')[0];
    if (!reg) return { level: 'info', text: 'Put the LM7805 on the board: IN to +, GND to −, OUT on its own strip.' };
    const at = reg5Wired(ctx);
    if (!at) return { level: 'info', text: `Wire ${reg.label}: IN (left) to the + rail, GND (middle) to the − rail.` };
    const st = ctx.sim.regs.get(at.reg.id);
    const { n, lit } = lampsOn(ctx, at.nets.output);
    if (st?.mode === 'shutdown') return { level: 'warn', text: `${n} lamps would need ${formatWatts(7 * (n * 0.047 + 0.005))} of heat in ${reg.label}: it shut down. ${at.reg.heatsink ? 'Even the heatsink cannot take that.' : 'Select it and press Heatsink on.'}` };
    if (done.has('shut') && lit >= 5) return { level: 'good', text: `${lit} lamps, ${formatWatts(st?.power ?? 0)} into the heatsink.` };
    return { level: 'info', text: `${lit} lamp${lit === 1 ? '' : 's'} glowing, ${formatWatts(st?.power ?? 0)} of heat in ${reg.label}${st?.hot ? ': hot' : ''}. ${done.has('shut') ? 'Five lamps, with the heatsink on.' : 'Add more lamps from OUT to the − rail.'}` };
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
  title: 'Where the watts go',
  brief: 'Two gaps to bridge: from the + rail to IN (column 10), and from OUT (column 12) to the lamps (column 14). Measure the current through each gap with the meter on mA, a wire in the other.',
  success: 'About 99 mA in and 94 mA out: the same current, less the 5 mA the chip runs on. 12 V × 99 mA = 1.2 W goes in, 5 V × 94 mA = 0.47 W comes out: 40 %. The rest warms the chip.',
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
    { id: 'in', label: 'Current into IN measured (90–110 mA)', latch: true, met: (ctx) => { const at = regAt(ctx); const a = at && ampsOn(ctx, at.nets.input); return a != null && inside(a, 0.09, 0.11); } },
    { id: 'out', label: 'Current out of OUT measured (85–105 mA)', latch: true, met: (ctx) => { const at = regAt(ctx); const a = at && ampsOn(ctx, at.nets.output); return a != null && inside(a, 0.085, 0.105); } },
  ],
  knowledge: [EFFICIENCY_CARD, REG_HEAT_CARD, MULTIMETER_CARD],
  hint(ctx) {
    const t = regTrouble(ctx);
    if (t) return t;
    const at = regAt(ctx);
    const done = ctx.latched ?? new Set<string>();
    if (!at) return { level: 'info', text: 'U1 must stay where it is: IN column 10, GND 11, OUT 12.' };
    if (ctx.meter?.mode !== 'mA') return { level: 'info', text: 'Turn the dial to mA: the meter goes into a gap, in series, so the current flows through it.' };
    if (done.has('in') && done.has('out')) return { level: 'good', text: 'Both measured: the same current in and out.' };
    const i = regOut(ctx, at.reg);
    if (i < 0.01) return { level: 'info', text: `Nothing flows yet. Bridge ${done.has('in') ? 'the + rail to column 10 with a wire, and put the probes across the OUT gap (columns 12 and 14)' : 'the OUT gap (column 12 to 14) with a wire, and put the probes from the + rail to column 10'}.` };
    return { level: 'info', text: done.has('in') ? 'Now swap: a wire from + to column 10, the meter between columns 12 and 14.' : 'Probes from the + rail to column 10: the current into IN.' };
  },
};

export const CHALLENGES: Record<string, ChallengeDef> = Object.fromEntries(
  [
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
  ].map((c) => [c.id, c]),
);
