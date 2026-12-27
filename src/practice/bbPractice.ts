/**
 * Breadboard Sandbox challenges (SBX-BB-01 … 59): short exercises for practice by repetition.
 * Each one opens by itself once the sandbox holds every part and instrument it needs (see
 * practice.ts); nothing new is taught here that a hex has not taught first.
 */

import type { Part } from '../circuit/types';
import { t } from '../i18n';
import { simulate, motorSpeed, type SimResult } from '../sim/analyze';
import { formatAmps } from '../ui/format';
import { POWER, WHOLE, inputs, ledsOn, litLeds, log, mcuHint, outputs, pinLit, pressed, repeats, spans } from '../mcu/checks';
import { ALL_WORDS, BLINK } from '../mcu/words';
import { AC_9V, BATTERY, CHALLENGES, labSupply, circuitHint, troubleHint, type ChallengeDef, type Goal, type GoalCtx, type Hint, type KnowledgeCard, type ToolItem } from '../challenge/challenges';

// ---------------------------------------------------------------- goal helpers

const isLit = (sim: SimResult, id: string): boolean => ['lit', 'hot'].includes(sim.led.get(id) ?? '');
const ledsOf = (ctx: GoalCtx, color?: string): Part[] => ctx.circuit.parts.filter((p) => p.kind === 'led' && !p.burnt && (!color || (p.ledColor ?? 'red') === color));
const amps = (ctx: GoalCtx, p: Part): number => ctx.sim.current.get(p.id) ?? 0;
const anyHot = (sim: SimResult): boolean => [...sim.led.values()].includes('hot');
const calm = (ctx: GoalCtx): boolean => !ctx.sim.short && !anyHot(ctx.sim) && ctx.sim.hotResistors.size === 0;
const ofKind = (ctx: GoalCtx, kind: Part['kind']): Part[] => ctx.circuit.parts.filter((p) => p.kind === kind && !p.burnt);
const CONTROLS: Part['kind'][] = ['switch', 'button', 'spdt'];
const controls = (parts: Part[]): Part[] => parts.filter((p) => CONTROLS.includes(p.kind) && !p.burnt);

/** Lit LED channels (an RGB LED has three) with the controls set as given and relays released to start with. */
function litWith(ctx: GoalCtx, closed: ReadonlySet<string>, change?: (p: Part) => Part): string[] {
  const parts = ctx.circuit.parts.map((p) => {
    const q = CONTROLS.includes(p.kind) ? { ...p, closed: closed.has(p.id) } : p.kind === 'relay' ? { ...p, closed: false } : { ...p };
    return change ? change(q) : q;
  });
  const sim = simulate({ ...ctx.circuit, parts });
  return [...sim.led.keys()].filter((id) => isLit(sim, id) && !sim.newlyBurnt.includes(id.split(':')[0]));
}

const noBurnt: Goal = { id: 'noburnt', label: t('Nothing burnt on the board', 'Na desce nic spáleného'), met: (ctx) => !ctx.circuit.parts.some((p) => p.burnt) };

/** At least `n` LEDs (of a colour) lit, and none over 20 mA. */
const litSafe = (n: number, label: string, color?: string): Goal => ({
  id: `lit${n}${color ?? ''}`,
  label,
  met: (ctx) => calm(ctx) && ledsOf(ctx, color).filter((p) => ctx.sim.led.get(p.id) === 'lit').length >= n,
});

/** Some LED (of a colour) lit with its current between the two limits, nothing too hot. */
const ledRange = (minA: number, maxA: number, label: string, color?: string): Goal => ({
  id: `range${color ?? ''}`,
  label,
  met: (ctx) => calm(ctx) && ledsOf(ctx, color).some((p) => isLit(ctx.sim, p.id) && amps(ctx, p) >= minA && amps(ctx, p) <= maxA),
});

/** The meter on a range, reading between the limits; once seen it stays ticked. */
const meterReads = (id: string, mode: 'V' | 'mA' | 'ohm', min: number, max: number, label: string, ok: (ctx: GoalCtx) => boolean = () => true): Goal => ({
  id,
  label,
  latch: true,
  met: (ctx) => ctx.meter?.mode === mode && ctx.reading?.status === 'ok' && (ctx.reading.value ?? NaN) >= min && (ctx.reading.value ?? NaN) <= max && ok(ctx),
});

/** The probes on the two nets of a part of this kind. */
const across = (kind: Part['kind']) => (ctx: GoalCtx): boolean => {
  const r = ctx.reading;
  if (!r?.redNet || !r.blackNet) return false;
  const nl = ctx.sim.netlist;
  return ofKind(ctx, kind).some((p) => {
    const a = nl.netOfHole(p.legs[0]);
    const b = nl.netOfHole(p.legs[1]);
    return a !== b && ((r.redNet === a && r.blackNet === b) || (r.redNet === b && r.blackNet === a));
  });
};
/** Black probe on −, red one somewhere other than + (the middle of a divider, a regulator's output). */
const fromMinus = (ctx: GoalCtx): boolean => ctx.reading?.blackNet === ctx.sim.netlist.minus && Boolean(ctx.reading?.redNet) && ctx.reading?.redNet !== ctx.sim.netlist.plus;

/**
 * The board's switches and buttons, exactly so many of each kind, and for every combination of
 * them the number of lit LEDs `rule` asks for.
 */
const logic = (id: string, label: string, need: Partial<Record<'switch' | 'button' | 'spdt', number>>, rule: (closed: boolean[]) => number, extra?: (ctx: GoalCtx) => boolean): Goal => ({
  id,
  label,
  met: (ctx) => {
    const cs = controls(ctx.circuit.parts);
    for (const k of ['switch', 'button', 'spdt'] as const) if (cs.filter((p) => p.kind === k).length !== (need[k] ?? 0)) return false;
    if (cs.length === 0 || (extra && !extra(ctx))) return false;
    for (let mask = 0; mask < 1 << cs.length; mask++) {
      const state = cs.map((_, i) => Boolean(mask & (1 << i)));
      if (litWith(ctx, new Set(cs.filter((_, i) => state[i]).map((p) => p.id))).length !== rule(state)) return false;
    }
    return true;
  },
});
const any = (s: boolean[]): boolean => s.some(Boolean);
const all = (s: boolean[]): boolean => s.every(Boolean);

/** Something actually switched on now: a closed control and a safely lit LED. */
const tryIt = (label: string): Goal => ({
  id: 'try',
  label,
  latch: true,
  met: (ctx) => calm(ctx) && controls(ctx.circuit.parts).some((p) => p.closed) && ledsOf(ctx).some((p) => ctx.sim.led.get(p.id) === 'lit'),
});

/** While the controls are held closed: the current through each control stays under `maxA`. */
const lightTouch = (maxA: number, label: string): Goal => ({
  id: 'touch',
  label,
  met: (ctx) => {
    const cs = controls(ctx.circuit.parts);
    if (!cs.length) return false;
    const parts = ctx.circuit.parts.map((p) => (cs.includes(p) ? { ...p, closed: true } : { ...p }));
    const sim = simulate({ ...ctx.circuit, parts });
    return [...sim.led.keys()].some((id) => isLit(sim, id)) && cs.every((p) => Math.abs(sim.current.get(p.id) ?? 0) < maxA);
  },
});

// ---------------------------------------------------------------- the challenge shape

/** Knowledge cards of the hex challenges the exercise repeats, each once. */
function knowledgeFrom(ids: string[]): KnowledgeCard[] {
  const seen = new Set<string>();
  const cards: KnowledgeCard[] = [];
  for (const id of ids) {
    for (const k of CHALLENGES[id]?.knowledge ?? []) {
      if (seen.has(k.title) || cards.length >= 4) continue;
      seen.add(k.title);
      cards.push(k);
    }
  }
  return cards;
}

interface Spec {
  title: string;
  brief: string;
  success: string;
  tools: ToolItem[];
  goals: Goal[];
  /** The hex challenges it repeats: their knowledge cards come along, and it opens once they are met. */
  know: string[];
  volts?: number;
  ac?: boolean;
  /** The lab supply instead of the battery, as it starts: set volts, limit, OUT off. */
  supply?: { volts: number; limitA: number };
  meter?: boolean;
  /** The microcontroller board beside the breadboard, Blink in the Code window. */
  mcu?: boolean;
  /** What to try when nothing is wrong yet. */
  tip?: string;
}

/** A practice hint: trouble first (shorts, smoke, an LED backwards), then the tip, then the next goal. */
function practiceHint(goals: Goal[], tip?: string) {
  return (ctx: GoalCtx): Hint => {
    const trouble = troubleHint(ctx);
    if (trouble) return trouble;
    if (ctx.reading?.status === 'FUSE') return { level: 'bad', text: t('The meter’s fuse blew: in mA it is almost a wire, so it goes in series, never across. Turn the dial to OFF to fit a new one.', 'V multimetru se přepálila pojistka: na mA je skoro drát, takže patří do série, nikdy paralelně. Otoč přepínač na OFF a vyměň ji.') };
    const states = [...ctx.sim.led.values()];
    if (states.includes('reversed') || states.includes('shorted')) return circuitHint(ctx);
    const next = goals.find((g) => !(g.latch && ctx.latched?.has(g.id)) && !g.met(ctx));
    if (!next) return { level: 'good', text: t('Every goal met. Well done!', 'Všechny cíle splněné. Výborně!') };
    const lit = ledsOf(ctx).find((p) => isLit(ctx.sim, p.id));
    const now = lit ? t(` (${lit.label}: ${formatAmps(amps(ctx, lit))})`, ` (${lit.label}: ${formatAmps(amps(ctx, lit))})`) : '';
    return { level: 'info', text: (tip ? `${tip} ` : '') + t(`Next: ${next.label}`, `Další: ${next.label}`) + now };
  };
}

/** The id of the n-th breadboard exercise. */
export const bbId = (n: number): string => `sbx-bb-${String(n).padStart(2, '0')}`;

/**
 * The hex challenges each exercise repeats: it opens only once the player has met them all (and
 * the sandbox holds its parts), so an exercise never comes before its lesson.
 */
export const BB_NEEDS: Record<string, string[]> = {};

function bb(n: number, s: Spec): ChallengeDef {
  BB_NEEDS[bbId(n)] = s.know;
  const battery = s.supply ? labSupply(s.supply.volts, s.supply.limitA) : s.ac ? { ...AC_9V } : { ...BATTERY, volts: s.volts ?? BATTERY.volts };
  return {
    id: bbId(n),
    title: s.title,
    brief: s.brief,
    success: s.success,
    battery,
    meter: Boolean(s.meter),
    reversible: true,
    toolbox: s.tools,
    goals: s.goals,
    knowledge: knowledgeFrom(s.know),
    ...(s.mcu ? { mcu: { start: BLINK, words: ALL_WORDS } } : {}),
    hint: s.mcu ? mcuHint(s.goals, () => s.tip ?? null) : practiceHint(s.goals, s.tip),
  };
}

const R = (ohms: number): ToolItem => ({ kind: 'resistor', ohms });

/** The lab supply: what it does now (off when there is none), and what is set on it. */
const psuNow = (ctx: GoalCtx) => ctx.sim.supply ?? { mode: 'off' as const, v: 0, i: 0 };
const psuLimit = (ctx: GoalCtx): number => ctx.circuit.battery.supply?.limitA ?? Infinity;
/** The supply in this mode, its output within ±0.05 V of `v` (any voltage when v is undefined). */
const psuIs = (mode: 'cv' | 'cc', v?: number) => (ctx: GoalCtx): boolean => psuNow(ctx).mode === mode && (v === undefined || Math.abs(psuNow(ctx).v - v) < 0.05);
const bulbLit = (ctx: GoalCtx, minA: number): boolean => ofKind(ctx, 'lamp').some((p) => (ctx.sim.lamps.get(p.id)?.i ?? 0) >= minA);
/** The probes on the + and − rails. */
const onRails = (ctx: GoalCtx): boolean => ctx.reading?.redNet === ctx.sim.netlist.plus && ctx.reading?.blackNet === ctx.sim.netlist.minus;
const LED = (ledColor: 'red' | 'yellow' | 'green' | 'blue' = 'red'): ToolItem => ({ kind: 'led', ledColor });

// ---------------------------------------------------------------- the exercises

export const BB_PRACTICE: ChallengeDef[] = [
  // ---- First Light
  bb(1, {
    title: t('Just right', 'Akorát'),
    brief: t('Four resistors, one red LED, 9 V. Light the LED with 10 to 20 mA: bright, and safe.', 'Čtyři rezistory, jedna červená LED, 9 V. Rozsviť LED proudem 10 až 20 mA: jasně a bezpečně.'),
    success: t('(9 − 2) V / 470 Ω ≈ 15 mA. The resistor takes what the LED leaves, and so sets the current.', '(9 − 2) V / 470 Ω ≈ 15 mA. Rezistor si vezme, co LED nechá, a tím určuje proud.'),
    tools: [R(100), R(220), R(470), R(10000), LED()],
    goals: [ledRange(0.01, 0.02, t('The LED lit with 10–20 mA', 'LED svítí proudem 10–20 mA')), noBurnt],
    know: ['first-light-led'],
    tip: t('Current = (9 V − 2 V) / R.', 'Proud = (9 V − 2 V) / R.'),
  }),
  bb(2, {
    title: t('Five volts', 'Pět voltů'),
    brief: t('A 5 V supply this time. Pick the resistor that lights the red LED with 10 to 20 mA.', 'Tentokrát zdroj 5 V. Vyber rezistor, se kterým bude červená LED svítit proudem 10 až 20 mA.'),
    success: t('(5 − 2) V / 220 Ω ≈ 14 mA. A lower supply needs a smaller resistor for the same current.', '(5 − 2) V / 220 Ω ≈ 14 mA. Nižší napětí potřebuje pro stejný proud menší rezistor.'),
    volts: 5,
    tools: [R(100), R(220), R(1000), LED()],
    goals: [ledRange(0.01, 0.02, t('The LED lit with 10–20 mA', 'LED svítí proudem 10–20 mA')), noBurnt],
    know: ['first-light-led'],
    tip: t('Current = (5 V − 2 V) / R.', 'Proud = (5 V − 2 V) / R.'),
  }),
  bb(3, {
    title: t('Two make one', 'Ze dvou jeden'),
    brief: t('Only 220 Ω resistors in the bin, and one alone would burn the LED on 9 V. Light it safely anyway, with 10 to 20 mA.', 'V zásobníku jsou jen rezistory 220 Ω a jeden sám by LED na 9 V spálil. Rozsviť ji přesto bezpečně, proudem 10 až 20 mA.'),
    success: t('Two 220 Ω one after the other make 440 Ω: about 16 mA. In series, resistances add up.', 'Dva 220 Ω za sebou dají 440 Ω: asi 16 mA. V sérii se odpory sčítají.'),
    tools: [R(220), LED()],
    goals: [ledRange(0.01, 0.02, t('The LED lit with 10–20 mA', 'LED svítí proudem 10–20 mA')), noBurnt],
    know: ['sp-series', 'first-light-led'],
  }),
  bb(4, {
    title: t('Gentle glow', 'Jemná záře'),
    brief: t('A 12 V supply. Light the red LED, but gently: no more than 12 mA.', 'Zdroj 12 V. Rozsviť červenou LED, ale jemně: nejvýš 12 mA.'),
    success: t('(12 − 2) V / 1 kΩ = 10 mA. Plenty of light, and the LED lasts for ever.', '(12 − 2) V / 1 kΩ = 10 mA. Světla dost a LED vydrží věčně.'),
    volts: 12,
    tools: [R(330), R(470), R(1000), R(10000), LED()],
    goals: [ledRange(0.001, 0.012, t('The LED lit with at most 12 mA', 'LED svítí proudem nejvýš 12 mA')), noBurnt],
    know: ['first-light-led'],
  }),
  bb(5, {
    title: t('Barely there', 'Sotva svítí'),
    brief: t('A night light for a bedroom: the LED lit, but with less than 2 mA. You have 1 kΩ and 10 kΩ resistors.', 'Noční světýlko do ložnice: LED svítí, ale proudem pod 2 mA. Máš rezistory 1 kΩ a 10 kΩ.'),
    success: t('Two 10 kΩ side by side make 5 kΩ: about 1.4 mA. In parallel, resistance goes down.', 'Dva 10 kΩ vedle sebe dají 5 kΩ: asi 1.4 mA. Paralelně se odpor zmenšuje.'),
    tools: [R(1000), R(10000), LED()],
    goals: [ledRange(0.001, 0.002, t('The LED lit with 1–2 mA', 'LED svítí proudem 1–2 mA')), noBurnt],
    know: ['sp-parallel', 'first-light-led'],
    tip: t('One 10 kΩ is too little light, one 1 kΩ too much.', 'Jeden 10 kΩ dá málo světla, jeden 1 kΩ moc.'),
  }),

  // ---- Measuring
  bb(6, {
    title: t('Check the source', 'Zkontroluj zdroj'),
    brief: t('A 6 V battery today. Measure it: dial on V⎓, red probe on +, black on −.', 'Dnes je tu baterie 6 V. Změř ji: přepínač na V⎓, červený hrot na +, černý na −.'),
    success: t('Six volts. Always check the supply before you build on it.', 'Šest voltů. Napájení vždycky zkontroluj, než na něm začneš stavět.'),
    volts: 6,
    meter: true,
    tools: [],
    goals: [meterReads('v', 'V', 5.7, 6.2, t('The meter reads about 6 V', 'Multimetr ukazuje asi 6 V'))],
    know: ['measure-battery'],
  }),
  bb(7, {
    title: t('Across the resistor', 'Napětí na rezistoru'),
    brief: t('Build the LED circuit with a 470 Ω resistor, then measure the voltage across the resistor.', 'Postav obvod s LED a rezistorem 470 Ω a pak změř napětí na rezistoru.'),
    success: t('About 7 V on the resistor and 2 V on the LED: 9 V together.', 'Asi 7 V na rezistoru a 2 V na LED: dohromady 9 V.'),
    meter: true,
    tools: [R(470), LED()],
    goals: [litSafe(1, t('The LED lit safely', 'LED bezpečně svítí')), meterReads('vr', 'V', 6.4, 7.6, t('Measure about 7 V across the resistor', 'Změř asi 7 V na rezistoru'), across('resistor'))],
    know: ['measure-drops'],
  }),
  bb(8, {
    title: t('Count the milliamps', 'Spočítej miliampéry'),
    brief: t('Light the LED through a 1 kΩ resistor, with the meter on mA in series: let the current flow through the meter.', 'Rozsviť LED přes rezistor 1 kΩ a s multimetrem na mA v sérii: nech proud téct přes multimetr.'),
    success: t('About 7 mA: (9 − 2) V / 1 kΩ. The same current flows everywhere in the loop, through the meter too.', 'Asi 7 mA: (9 − 2) V / 1 kΩ. Stejný proud teče celou smyčkou, i přes multimetr.'),
    meter: true,
    tools: [R(1000), LED()],
    goals: [meterReads('ma', 'mA', 0.0055, 0.0085, t('The meter shows 5.5–8.5 mA with the LED lit', 'Multimetr ukazuje 5.5–8.5 mA a LED svítí'), (ctx) => ledsOf(ctx).some((p) => isLit(ctx.sim, p.id)))],
    know: ['measure-current'],
  }),
  bb(9, {
    title: t('Read the resistors', 'Přečti rezistory'),
    brief: t('Measure two resistors with the Ω range, each on its own, nothing powering them: a 330 Ω and a 10 kΩ.', 'Změř na rozsahu Ω dva rezistory, každý samotný a bez napájení: 330 Ω a 10 kΩ.'),
    success: t('The Ω range pushes its own tiny current through the part and reads the voltage it makes.', 'Rozsah Ω protlačí součástkou vlastní malinký proud a změří napětí, které tím vznikne.'),
    meter: true,
    tools: [R(330), R(10000)],
    goals: [
      meterReads('small', 'ohm', 300, 360, t('Measure the 330 Ω', 'Změř 330 Ω')),
      meterReads('big', 'ohm', 9500, 10500, t('Measure the 10 kΩ', 'Změř 10 kΩ')),
    ],
    know: ['mystery-resistors'],
  }),
  bb(10, {
    title: t('Low battery', 'Slabá baterie'),
    brief: t('A 4.5 V battery. Light the LED with 10 to 20 mA, then measure the voltage across the LED itself.', 'Baterie 4.5 V. Rozsviť LED proudem 10 až 20 mA a pak změř napětí přímo na LED.'),
    success: t('About 2 V across the LED, whatever the supply: the resistor takes the rest.', 'Asi 2 V na LED, ať je zdroj jakýkoli: zbytek si vezme rezistor.'),
    volts: 4.5,
    meter: true,
    tools: [R(100), R(220), R(470), LED()],
    goals: [ledRange(0.01, 0.02, t('The LED lit with 10–20 mA', 'LED svítí proudem 10–20 mA')), meterReads('vled', 'V', 1.7, 2.3, t('Measure about 2 V across the LED', 'Změř asi 2 V na LED'), across('led'))],
    know: ['measure-drops', 'first-light-led'],
  }),

  // ---- Series & Parallel
  bb(11, {
    title: t('Parallel pair', 'Paralelní dvojice'),
    brief: t('Only 1 kΩ resistors, and one gives the LED just 7 mA. Get it between 11 and 18 mA.', 'Jen rezistory 1 kΩ a jeden dá LED pouhých 7 mA. Dostaň proud mezi 11 a 18 mA.'),
    success: t('Two 1 kΩ in parallel make 500 Ω: about 14 mA.', 'Dva 1 kΩ paralelně dají 500 Ω: asi 14 mA.'),
    tools: [R(1000), LED()],
    goals: [ledRange(0.011, 0.018, t('The LED lit with 11–18 mA', 'LED svítí proudem 11–18 mA')), noBurnt],
    know: ['sp-parallel'],
  }),
  bb(12, {
    title: t('Three in a row', 'Tři za sebou'),
    brief: t('Three red LEDs in series, one resistor, 9 V: all three lit safely by the same current.', 'Tři červené LED v sérii, jeden rezistor, 9 V: všechny tři bezpečně svítí stejným proudem.'),
    success: t('Three LEDs take about 6 V, the resistor the last 3 V. One current through all of them.', 'Tři LED si vezmou asi 6 V, rezistor zbylé 3 V. Jeden proud všemi.'),
    tools: [R(100), R(220), LED()],
    goals: [
      litSafe(3, t('Three LEDs lit safely', 'Tři LED bezpečně svítí')),
      { id: 'series', label: t('All in one loop: the battery gives no more than one LED takes', 'Všechny v jedné smyčce: baterie nedává víc, než bere jedna LED'), met: (ctx) => ledsOf(ctx).length >= 3 && ledsOf(ctx).every((p) => isLit(ctx.sim, p.id) && ctx.sim.batteryCurrent <= amps(ctx, p) * 1.05) },
      noBurnt,
    ],
    know: ['sp-led-chain'],
  }),
  bb(13, {
    title: t('Two branches', 'Dvě větve'),
    brief: t('Two LEDs, each with at least 12 mA, from 470 Ω resistors.', 'Dvě LED, každá aspoň s 12 mA, s rezistory 470 Ω.'),
    success: t('Each LED its own branch and its own resistor: each gets its 15 mA, the battery gives both.', 'Každá LED vlastní větev a vlastní rezistor: každá dostane svých 15 mA, baterie dává obojí.'),
    tools: [R(470), LED()],
    goals: [{ id: 'two', label: t('Two LEDs, each lit with 12–20 mA', 'Dvě LED, každá svítí proudem 12–20 mA'), met: (ctx) => calm(ctx) && ledsOf(ctx).filter((p) => amps(ctx, p) >= 0.012 && amps(ctx, p) <= 0.02).length >= 2 }, noBurnt],
    know: ['sp-three-leds'],
    tip: t('In series they would share one current: (9 − 4) V / 470 Ω is only 11 mA.', 'V sérii by sdílely jeden proud: (9 − 4) V / 470 Ω je jen 11 mA.'),
  }),
  bb(14, {
    title: t('Four on a budget', 'Čtyři za málo'),
    brief: t('Four LEDs lit, but the battery may give at most 30 mA in all.', 'Čtyři LED svítí, ale baterie smí dát celkem nejvýš 30 mA.'),
    success: t('Two pairs in series, each pair on its own resistor: four lights for the current of two.', 'Dvě dvojice v sérii, každá na vlastním rezistoru: čtyři světla za proud dvou.'),
    tools: [R(220), R(470), LED()],
    goals: [
      litSafe(4, t('Four LEDs lit safely', 'Čtyři LED bezpečně svítí')),
      { id: 'budget', label: t('The battery gives at most 30 mA', 'Baterie dává nejvýš 30 mA'), met: (ctx) => ledsOf(ctx).length >= 4 && ctx.sim.batteryCurrent <= 0.03 },
      noBurnt,
    ],
    know: ['sp-three-leds', 'sp-led-chain'],
  }),
  bb(15, {
    title: t('Where the volts go', 'Kam jdou volty'),
    brief: t('Two LEDs in series with a 470 Ω resistor. Measure the voltage across one LED and across the resistor.', 'Dvě LED v sérii s rezistorem 470 Ω. Změř napětí na jedné LED a na rezistoru.'),
    success: t('2 V + 2 V + 5 V = 9 V: around a loop the drops always add up to the supply.', '2 V + 2 V + 5 V = 9 V: ve smyčce se úbytky vždycky sečtou na napětí zdroje.'),
    meter: true,
    tools: [R(470), LED()],
    goals: [
      litSafe(2, t('Two LEDs lit in series', 'Dvě LED svítí v sérii')),
      meterReads('vled', 'V', 1.7, 2.3, t('About 2 V across one LED', 'Asi 2 V na jedné LED'), across('led')),
      meterReads('vr', 'V', 4.3, 5.7, t('About 5 V across the resistor', 'Asi 5 V na rezistoru'), across('resistor')),
    ],
    know: ['kc-loop', 'measure-drops'],
  }),

  // ---- Switches
  bb(16, {
    title: t('On and off', 'Zap a vyp'),
    brief: t('A slide switch turns the LED on and off.', 'Posuvný spínač zapíná a vypíná LED.'),
    success: t('The switch in series opens and closes the loop.', 'Spínač v sérii smyčku rozpojuje a spojuje.'),
    tools: [{ kind: 'switch' }, R(470), LED()],
    goals: [logic('logic', t('Switch on: lit. Off: dark.', 'Spínač zapnutý: svítí. Vypnutý: tma.'), { switch: 1 }, (s) => (s[0] ? 1 : 0)), tryIt(t('Switch it on', 'Zapni ho')), noBurnt],
    know: ['sw-light'],
  }),
  bb(17, {
    title: t('One switch, two lights', 'Jeden spínač, dvě světla'),
    brief: t('Two LEDs, one slide switch: both light together and both go dark together.', 'Dvě LED, jeden posuvný spínač: obě se rozsvítí najednou a obě najednou zhasnou.'),
    success: t('The switch sits where both branches share the current: before they split.', 'Spínač je tam, kde obě větve sdílí proud: před rozdělením.'),
    tools: [{ kind: 'switch' }, R(470), LED()],
    goals: [logic('logic', t('On: both lit. Off: both dark.', 'Zapnuto: obě svítí. Vypnuto: obě tma.'), { switch: 1 }, (s) => (s[0] ? 2 : 0)), tryIt(t('Switch them on', 'Rozsviť je')), noBurnt],
    know: ['sw-light', 'sp-three-leds'],
  }),
  bb(18, {
    title: t('Two keys', 'Dva klíče'),
    brief: t('Like a bank vault: the LED lights only when both slide switches are on.', 'Jako trezor v bance: LED svítí, jen když jsou zapnuté oba posuvné spínače.'),
    success: t('Two switches in series: AND.', 'Dva spínače v sérii: AND.'),
    tools: [{ kind: 'switch' }, R(470), LED()],
    goals: [logic('logic', t('Lit only with both switches on', 'Svítí jen s oběma spínači zapnutými'), { switch: 2 }, (s) => (all(s) ? 1 : 0)), tryIt(t('Turn both on', 'Zapni oba')), noBurnt],
    know: ['sw-armed'],
  }),
  bb(19, {
    title: t('Either way', 'Tak či tak'),
    brief: t('A slide switch for steady light and a push button for a quick flash: either one lights the LED.', 'Posuvný spínač pro trvalé světlo a tlačítko pro krátké bliknutí: LED rozsvítí kterýkoli z nich.'),
    success: t('Switch and button side by side: OR.', 'Spínač a tlačítko vedle sebe: OR.'),
    tools: [{ kind: 'switch' }, { kind: 'button' }, R(470), LED()],
    goals: [logic('logic', t('Switch on OR button held: lit', 'Spínač zapnutý NEBO tlačítko stisknuté: svítí'), { switch: 1, button: 1 }, (s) => (any(s) ? 1 : 0)), tryIt(t('Try one of them', 'Vyzkoušej jeden z nich')), noBurnt],
    know: ['sw-either'],
  }),
  bb(20, {
    title: t('Power light and bell', 'Kontrolka a zvonek'),
    brief: t('A red LED shows the power is on, always. A second LED lights only while the button is held.', 'Červená LED pořád ukazuje, že je zapnuto. Druhá LED svítí jen při stisknutém tlačítku.'),
    success: t('Two branches: one always closed, one through the button.', 'Dvě větve: jedna vždy uzavřená, druhá přes tlačítko.'),
    tools: [{ kind: 'button' }, R(470), LED()],
    goals: [logic('logic', t('One LED always lit, the second one too while the button is held', 'Jedna LED svítí pořád, druhá navíc při stisknutém tlačítku'), { button: 1 }, (s) => (s[0] ? 2 : 1)), tryIt(t('Press the button', 'Stiskni tlačítko')), noBurnt],
    know: ['sw-doorbell'],
  }),
  bb(21, {
    title: t('Press to dark', 'Stiskni a zhasni'),
    brief: t('The LED is lit until you press the button: then it goes dark. Nothing may get hot.', 'LED svítí, dokud nestiskneš tlačítko: pak zhasne. Nic se nesmí přehřát.'),
    success: t('The button beside the LED gives the current an easier road round it; the resistor still limits it.', 'Tlačítko vedle LED dá proudu snazší cestu kolem ní; rezistor ho pořád omezuje.'),
    tools: [{ kind: 'button' }, R(470), LED()],
    goals: [logic('logic', t('Lit when released, dark while held', 'Puštěné: svítí. Stisknuté: tma'), { button: 1 }, (s) => (s[0] ? 0 : 1), (ctx) => !simulate({ ...ctx.circuit, parts: ctx.circuit.parts.map((p) => (p.kind === 'button' ? { ...p, closed: true } : p)) }).short), noBurnt],
    know: ['sw-doorbell', 'ct-hidden-short'],
    tip: t('Put the button across the LED, not across the battery.', 'Dej tlačítko paralelně k LED, ne k baterii.'),
  }),
  bb(22, {
    title: t('Three doors', 'Troje dveře'),
    brief: t('Three push buttons, one LED: any of them lights it.', 'Tři tlačítka, jedna LED: rozsvítí ji kterékoli z nich.'),
    success: t('Three roads in parallel: OR for three.', 'Tři cesty paralelně: OR pro tři.'),
    tools: [{ kind: 'button' }, R(470), LED()],
    goals: [logic('logic', t('Any button lights the LED; none, dark', 'Kterékoli tlačítko rozsvítí LED; žádné, tma'), { button: 3 }, (s) => (any(s) ? 1 : 0)), tryIt(t('Press one', 'Jedno stiskni')), noBurnt],
    know: ['sw-either'],
  }),

  // ---- Voltage Divider
  bb(23, {
    title: t('Half of nine', 'Polovina z devíti'),
    brief: t('Make 4.5 V from the 9 V battery with two resistors, and measure it: black probe on −, red one in the middle.', 'Udělej z 9V baterie dvěma rezistory 4.5 V a změř je: černý hrot na −, červený doprostřed.'),
    success: t('Two equal resistors split the voltage in half.', 'Dva stejné rezistory rozdělí napětí napůl.'),
    meter: true,
    tools: [R(1000), R(2200), R(4700)],
    goals: [meterReads('v', 'V', 4.3, 4.7, t('Measure 4.3–4.7 V in the middle of the divider', 'Změř 4.3–4.7 V uprostřed děliče'), fromMinus)],
    know: ['vd-half'],
  }),
  bb(24, {
    title: t('Three volts', 'Tři volty'),
    brief: t('Make about 3 V from 9 V with a divider and measure it from −.', 'Udělej děličem z 9 V asi 3 V a změř je proti −.'),
    success: t('V = 9 V × R2 / (R1 + R2). A third of the voltage needs R2 half of R1.', 'U = 9 V × R2 / (R1 + R2). Třetina napětí chce R2 poloviční než R1.'),
    meter: true,
    tools: [R(1000), R(1200), R(2200), R(3300)],
    goals: [meterReads('v', 'V', 2.7, 3.3, t('Measure 2.7–3.3 V from −', 'Změř 2.7–3.3 V proti −'), fromMinus)],
    know: ['vd-five'],
  }),
  bb(25, {
    title: t('Six from the knob', 'Šest z knoflíku'),
    brief: t('Put the 10 kΩ pot across the battery and turn it until its wiper gives 6 V.', 'Zapoj trimr 10 kΩ na baterii a otáčej jím, dokud jeho jezdec nedá 6 V.'),
    success: t('A pot is a divider you can turn.', 'Potenciometr je dělič, kterým se dá otáčet.'),
    meter: true,
    tools: [{ kind: 'pot', ohms: 10000 }],
    goals: [meterReads('v', 'V', 5.8, 6.2, t('Measure 5.8–6.2 V on the wiper', 'Změř 5.8–6.2 V na jezdci'), fromMinus)],
    know: ['vd-pot'],
  }),
  bb(26, {
    title: t('Five from twelve', 'Pět z dvanácti'),
    brief: t('A 12 V supply. Make 5 V with a divider and measure it.', 'Zdroj 12 V. Udělej děličem 5 V a změř je.'),
    success: t('12 V × 3.3 / (4.7 + 3.3) ≈ 4.95 V.', '12 V × 3.3 / (4.7 + 3.3) ≈ 4.95 V.'),
    volts: 12,
    meter: true,
    tools: [R(1000), R(2200), R(3300), R(4700)],
    goals: [meterReads('v', 'V', 4.8, 5.2, t('Measure 4.8–5.2 V from −', 'Změř 4.8–5.2 V proti −'), fromMinus)],
    know: ['vd-five'],
  }),

  // ---- V-A Curves
  bb(27, {
    title: t('Green light', 'Zelená'),
    brief: t('A green LED needs about 2.9 V. Light it with 15 to 20 mA from 9 V.', 'Zelená LED potřebuje asi 2.9 V. Rozsviť ji z 9 V proudem 15 až 20 mA.'),
    success: t('(9 − 2.9) V / 330 Ω ≈ 18 mA. A different colour, a different voltage.', '(9 − 2.9) V / 330 Ω ≈ 18 mA. Jiná barva, jiné napětí.'),
    tools: [R(220), R(330), R(470), LED('green')],
    goals: [ledRange(0.015, 0.02, t('The green LED lit with 15–20 mA', 'Zelená LED svítí proudem 15–20 mA'), 'green'), noBurnt],
    know: ['va-knee'],
  }),
  bb(28, {
    title: t('Blue on five', 'Modrá na pěti'),
    brief: t('A blue LED (about 3.1 V) on a 5 V supply: lit with 5 to 15 mA.', 'Modrá LED (asi 3.1 V) na zdroji 5 V: svítí proudem 5 až 15 mA.'),
    success: t('Only 1.9 V is left for the resistor: (5 − 3.1) V / 220 Ω ≈ 9 mA.', 'Na rezistor zbývá jen 1.9 V: (5 − 3.1) V / 220 Ω ≈ 9 mA.'),
    volts: 5,
    tools: [R(47), R(220), R(1000), LED('blue')],
    goals: [ledRange(0.005, 0.015, t('The blue LED lit with 5–15 mA', 'Modrá LED svítí proudem 5–15 mA'), 'blue'), noBurnt],
    know: ['va-knee'],
  }),
  bb(29, {
    title: t('Three colours', 'Tři barvy'),
    brief: t('A red, a green and a blue LED, all lit safely at once.', 'Červená, zelená a modrá LED, všechny najednou bezpečně svítí.'),
    success: t('Each colour in its own branch with its own resistor: different voltages do not get in each other’s way.', 'Každá barva ve vlastní větvi s vlastním rezistorem: různá napětí si nepřekážejí.'),
    tools: [R(470), LED('red'), LED('green'), LED('blue')],
    goals: [
      litSafe(1, t('Red lit', 'Červená svítí'), 'red'),
      litSafe(1, t('Green lit', 'Zelená svítí'), 'green'),
      litSafe(1, t('Blue lit', 'Modrá svítí'), 'blue'),
      noBurnt,
    ],
    know: ['va-knee', 'sp-three-leds'],
    tip: t('In parallel straight from one resistor, the red one would take all the current.', 'Paralelně z jednoho rezistoru by si všechen proud vzala červená.'),
  }),
  bb(30, {
    title: t('One-way street', 'Jednosměrka'),
    brief: t('Put a diode in series with the LED as a guard against a battery the wrong way round: the LED still lights.', 'Dej do série s LED diodu jako ochranu proti obráceně připojené baterii: LED pořád svítí.'),
    success: t('The diode costs 0.7 V, but swap the battery (the ⇄ button) and nothing flows at all.', 'Dioda stojí 0.7 V, ale prohoď baterii (tlačítko ⇄) a neteče vůbec nic.'),
    tools: [{ kind: 'diode' }, R(470), LED()],
    goals: [
      litSafe(1, t('The LED lit safely', 'LED bezpečně svítí')),
      { id: 'diode', label: t('Its current flows through the diode too', 'Její proud teče i přes diodu'), met: (ctx) => ofKind(ctx, 'diode').some((d) => (ctx.sim.diodes.get(d.id)?.i ?? 0) > 0.001) && ledsOf(ctx).some((p) => isLit(ctx.sim, p.id)) },
      noBurnt,
    ],
    know: ['va-line', 'di-oneway'],
  }),

  // ---- Diodes
  bb(31, {
    title: t('Yellow', 'Žlutá'),
    brief: t('A yellow LED (about 2.1 V) lit with 12 to 18 mA from 9 V.', 'Žlutá LED (asi 2.1 V) svítí z 9 V proudem 12 až 18 mA.'),
    success: t('(9 − 2.1) V / 470 Ω ≈ 15 mA.', '(9 − 2.1) V / 470 Ω ≈ 15 mA.'),
    tools: [R(330), R(470), R(1000), LED('yellow')],
    goals: [ledRange(0.012, 0.018, t('The yellow LED lit with 12–18 mA', 'Žlutá LED svítí proudem 12–18 mA'), 'yellow'), noBurnt],
    know: ['lc-rainbow', 'first-light-led'],
  }),
  bb(32, {
    title: t('Diode drop', 'Úbytek na diodě'),
    brief: t('Let a few milliamps flow through a diode (with a 1 kΩ resistor) and measure the voltage across it.', 'Nech diodou téct pár miliampér (přes rezistor 1 kΩ) a změř na ní napětí.'),
    success: t('About 0.7 V: a silicon diode’s forward drop.', 'Asi 0.7 V: úbytek křemíkové diody v propustném směru.'),
    meter: true,
    tools: [{ kind: 'diode' }, R(1000)],
    goals: [meterReads('vd', 'V', 0.55, 0.85, t('Measure 0.55–0.85 V across the diode', 'Změř 0.55–0.85 V na diodě'), across('diode'))],
    know: ['di-drop'],
  }),
  bb(33, {
    title: t('One or both', 'Jedna, nebo obě'),
    brief: t('Button A lights LED 1. Button B lights LED 1 and LED 2. Diodes keep A from lighting LED 2.', 'Tlačítko A rozsvítí LED 1. Tlačítko B rozsvítí LED 1 i LED 2. Diody zařídí, aby A nerozsvítilo LED 2.'),
    success: t('A diode lets B’s current reach LED 1, and stops A’s from going back to LED 2: steering.', 'Dioda pustí proud od B k LED 1 a zastaví proud od A cestou zpět k LED 2: řízení směru.'),
    tools: [{ kind: 'button' }, { kind: 'diode' }, R(470), LED()],
    goals: [steering(t('A alone: one LED. B: two LEDs. None: dark.', 'Jen A: jedna LED. B: dvě LED. Nic: tma.')), tryIt(t('Press a button', 'Stiskni tlačítko')), noBurnt],
    know: ['di-steering'],
  }),

  // ---- Rectifiers
  bb(34, {
    title: t('Light from AC', 'Světlo ze střídavého'),
    brief: t('The source is AC now. Light the LED safely, with a diode so the LED never sees the backwards half.', 'Zdroj je teď střídavý. Rozsviť LED bezpečně, s diodou, aby LED nikdy nedostala obrácenou půlvlnu.'),
    success: t('Half-wave: the LED glows on every positive half and rests on the negative.', 'Jednocestně: LED svítí v každé kladné půlvlně a v záporné odpočívá.'),
    ac: true,
    tools: [{ kind: 'diode' }, R(220), R(470), LED()],
    goals: [
      litSafe(1, t('The LED lit on AC', 'LED svítí na střídavém')),
      { id: 'diode', label: t('A diode in its loop', 'V její smyčce je dioda'), met: (ctx) => ofKind(ctx, 'diode').some((d) => Math.abs(ctx.sim.diodes.get(d.id)?.i ?? 0) > 1e-4) },
      noBurnt,
    ],
    know: ['re-halfwave'],
  }),

  // ---- Regulators
  bb(35, {
    title: t('Five steady volts', 'Pět stálých voltů'),
    brief: t('An LM7805 makes 5 V from the 9 V battery: IN, GND, OUT. Wire it and measure its output.', 'LM7805 udělá z 9V baterie 5 V: IN, GND, OUT. Zapoj ho a změř jeho výstup.'),
    success: t('5.00 V, whatever the battery does, as long as it has 2 V to spare.', '5.00 V, ať baterie dělá cokoli, dokud má 2 V navíc.'),
    meter: true,
    tools: [{ kind: 'reg', model: 'LM7805' }, R(1000)],
    goals: [
      { id: 'reg', label: t('The regulator regulates', 'Stabilizátor stabilizuje'), met: (ctx) => [...ctx.sim.regs.values()].some((r) => r.mode === 'reg') },
      meterReads('v', 'V', 4.9, 5.1, t('Measure 4.9–5.1 V at OUT', 'Změř 4.9–5.1 V na OUT'), fromMinus),
    ],
    know: ['rg-five'],
  }),
  bb(36, {
    title: t('LED on five', 'LED na pěti'),
    brief: t('A 12 V battery, an LM7805, and an LED with 10 to 20 mA fed from the regulator’s 5 V.', 'Baterie 12 V, LM7805 a LED s proudem 10 až 20 mA napájená z 5 V stabilizátoru.'),
    success: t('(5 − 2) V / 220 Ω ≈ 14 mA, the same at 12 V or 9 V in.', '(5 − 2) V / 220 Ω ≈ 14 mA, ať je na vstupu 12 V, nebo 9 V.'),
    volts: 12,
    tools: [{ kind: 'reg', model: 'LM7805' }, R(220), R(470), LED()],
    goals: [
      ledRange(0.01, 0.02, t('The LED lit with 10–20 mA', 'LED svítí proudem 10–20 mA')),
      { id: 'fed', label: t('Its current comes from the regulator', 'Její proud jde ze stabilizátoru'), met: (ctx) => [...ctx.sim.regs.values()].some((r) => r.mode === 'reg' && r.i > 0.008) },
      noBurnt,
    ],
    know: ['rg-five', 'first-light-led'],
  }),

  // ---- Transistors
  bb(37, {
    title: t('Small current, big current', 'Malý proud, velký proud'),
    brief: t('The button may carry less than 2 mA, the LED wants 15. Let an NPN transistor switch the LED, the button only feeds its base.', 'Tlačítkem smí téct méně než 2 mA, LED chce 15. Ať LED spíná tranzistor NPN a tlačítko jen napájí jeho bázi.'),
    success: t('A milliamp into the base, fifteen through the collector.', 'Miliampér do báze, patnáct kolektorem.'),
    tools: [{ kind: 'npn' }, { kind: 'button' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Lit only while the button is held', 'Svítí jen při stisknutém tlačítku'), { button: 1 }, (s) => (s[0] ? 1 : 0)), lightTouch(0.002, t('Under 2 mA through the button', 'Tlačítkem teče méně než 2 mA')), noBurnt],
    know: ['tr-switch'],
  }),
  bb(38, {
    title: t('Transistor NOT', 'Tranzistorové NOT'),
    brief: t('The LED is lit until you press the button, using an NPN transistor: the button pulls its base down to −.', 'LED svítí, dokud nestiskneš tlačítko, a to s tranzistorem NPN: tlačítko stáhne jeho bázi k −.'),
    success: t('Base pulled up through 10 kΩ, the button grounds it: an inverter.', 'Báze přitažená přes 10 kΩ, tlačítko ji uzemní: invertor.'),
    tools: [{ kind: 'npn' }, { kind: 'button' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Lit when released, dark while held', 'Puštěné: svítí. Stisknuté: tma'), { button: 1 }, (s) => (s[0] ? 0 : 1), (ctx) => ofKind(ctx, 'npn').length > 0), noBurnt],
    know: ['tr-not'],
  }),
  bb(39, {
    title: t('A whisper of current', 'Šepot proudu'),
    brief: t('Light the LED through an NPN transistor whose base gets less than 50 µA.', 'Rozsviť LED přes tranzistor NPN, do jehož báze teče méně než 50 µA.'),
    success: t('A few microamps in, a few milliamps out: the transistor amplifies about 200 times.', 'Pár mikroampér dovnitř, pár miliampér ven: tranzistor zesiluje asi dvousetkrát.'),
    tools: [{ kind: 'npn' }, R(470), R(100000), R(1000000), LED()],
    goals: [
      {
        id: 'gain',
        label: t('The LED lit through the collector, base current under 50 µA', 'LED svítí přes kolektor, proud báze pod 50 µA'),
        met: (ctx) => calm(ctx) && [...ctx.sim.transistors.values()].some((q) => q.ib > 0 && q.ib < 50e-6 && q.ic > 0.001) && ledsOf(ctx).some((p) => isLit(ctx.sim, p.id)),
      },
      noBurnt,
    ],
    know: ['tr-gain', 'tr-base'],
  }),
  bb(40, {
    title: t('One button, two lights', 'Jedno tlačítko, dvě světla'),
    brief: t('A button and an NPN transistor switch two LEDs at once; the button carries less than 2 mA.', 'Tlačítko a tranzistor NPN spínají dvě LED najednou; tlačítkem teče méně než 2 mA.'),
    success: t('One transistor can carry many loads; it only needs a little more base current.', 'Jeden tranzistor unese víc zátěží; potřebuje jen o trochu víc proudu do báze.'),
    tools: [{ kind: 'npn' }, { kind: 'button' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Held: both lit. Released: both dark.', 'Stisknuté: obě svítí. Puštěné: obě tma.'), { button: 1 }, (s) => (s[0] ? 2 : 0)), lightTouch(0.002, t('Under 2 mA through the button', 'Tlačítkem teče méně než 2 mA')), noBurnt],
    know: ['tr-switch'],
  }),
  bb(41, {
    title: t('Night light', 'Noční světlo'),
    brief: t('An LDR and an NPN transistor: the LED lights in the dark and goes off in room light. Tap the LDR to change its light.', 'Fotorezistor a tranzistor NPN: LED se v tmě rozsvítí a při světle v pokoji zhasne. Klepnutím na fotorezistor změníš světlo.'),
    success: t('220 kΩ and the LDR make a divider for the base: dark, the LDR is high and the base rises.', '220 kΩ a fotorezistor tvoří dělič pro bázi: ve tmě má fotorezistor velký odpor a báze stoupne.'),
    tools: [{ kind: 'ldr' }, { kind: 'npn' }, R(470), R(220000), LED()],
    goals: [
      {
        id: 'night',
        label: t('Dark: lit. Room light: off.', 'Tma: svítí. Světlo v pokoji: nesvítí.'),
        met: (ctx) => ofKind(ctx, 'ldr').length > 0 && litWith(ctx, closedNow(ctx), (p) => (p.kind === 'ldr' ? { ...p, light: 'dark' } : p)).length > 0 && litWith(ctx, closedNow(ctx), (p) => (p.kind === 'ldr' ? { ...p, light: 'room' } : p)).length === 0,
      },
      noBurnt,
    ],
    know: ['ls-dark', 'tr-switch'],
  }),

  // ---- PNP
  bb(42, {
    title: t('High side', 'Na kladné straně'),
    brief: t('A PNP transistor between + and the LED: pressing the button pulls its base down and lights the LED.', 'Tranzistor PNP mezi + a LED: stisk tlačítka stáhne jeho bázi dolů a LED se rozsvítí.'),
    success: t('A PNP switches the + side: its emitter on +, its base pulled below it.', 'PNP spíná kladnou stranu: emitor na +, báze stažená pod něj.'),
    tools: [{ kind: 'pnp' }, { kind: 'button' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Lit only while the button is held', 'Svítí jen při stisknutém tlačítku'), { button: 1 }, (s) => (s[0] ? 1 : 0), (ctx) => ofKind(ctx, 'pnp').length > 0), lightTouch(0.002, t('Under 2 mA through the button', 'Tlačítkem teče méně než 2 mA')), noBurnt],
    know: ['pnp-switch'],
  }),

  // ---- FETs
  bb(43, {
    title: t('MOSFET switch', 'Spínač s MOSFETem'),
    brief: t('A 2N7000 switches the LED; a slide switch drives its gate, and a 10 kΩ pull-down keeps it off when the switch is open.', '2N7000 spíná LED; jeho gate ovládá posuvný spínač a 10 kΩ k zemi ho drží vypnutý, když je spínač rozpojený.'),
    success: t('The gate takes no current at all: only the pull-down’s milliamp flows.', 'Gate nebere vůbec žádný proud: teče jen miliampér přes stahovací rezistor.'),
    tools: [{ kind: 'fet', fet: '2N7000' }, { kind: 'switch' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Switch on: lit. Off: dark.', 'Spínač zapnutý: svítí. Vypnutý: tma.'), { switch: 1 }, (s) => (s[0] ? 1 : 0), (ctx) => ofKind(ctx, 'fet').length > 0), lightTouch(0.002, t('Under 2 mA through the switch', 'Spínačem teče méně než 2 mA')), noBurnt],
    know: ['fet-switch'],
  }),
  bb(44, {
    title: t('Spin the motor', 'Roztoč motor'),
    brief: t('A 2N7000 switches the motor, a slide switch on its gate (with a 10 kΩ pull-down). The motor runs only while the switch is on.', '2N7000 spíná motor, na gate posuvný spínač (s 10 kΩ k zemi). Motor běží, jen když je spínač zapnutý.'),
    success: t('The motor’s 150 mA flows through the MOSFET, not the switch.', 'Proud motoru 150 mA teče přes MOSFET, ne přes spínač.'),
    tools: [{ kind: 'fet', fet: '2N7000' }, { kind: 'motor' }, { kind: 'switch' }, R(10000)],
    goals: [
      {
        id: 'spin',
        label: t('Switch on: the motor spins. Off: it stops.', 'Spínač zapnutý: motor se točí. Vypnutý: stojí.'),
        met: (ctx) => {
          const sw = controls(ctx.circuit.parts);
          const m = ofKind(ctx, 'motor')[0];
          if (sw.length !== 1 || !m || !ofKind(ctx, 'fet').length) return false;
          const run = (on: boolean): number => {
            const sim = simulate({ ...ctx.circuit, parts: ctx.circuit.parts.map((p) => (p === sw[0] ? { ...p, closed: on } : { ...p })) });
            return motorSpeed(sim.current.get(m.id) ?? 0);
          };
          return run(true) > 0.5 && run(false) === 0;
        },
      },
      motorTouch(t('Under 2 mA through the switch', 'Spínačem teče méně než 2 mA')),
      noBurnt,
    ],
    know: ['fet-switch'],
  }),
  bb(45, {
    title: t('P-channel', 'Kanál P'),
    brief: t('An IRF9540N between + and the LED: a 10 kΩ pulls its gate up to + (off), the switch pulls it down to − (on).', 'IRF9540N mezi + a LED: 10 kΩ přitahuje jeho gate k + (vypnuto), spínač ho stáhne k − (zapnuto).'),
    success: t('A P-channel MOSFET turns on when its gate goes below its source.', 'MOSFET s kanálem P sepne, když jeho gate klesne pod source.'),
    tools: [{ kind: 'fet', fet: 'IRF9540N' }, { kind: 'switch' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Switch on: lit. Off: dark.', 'Spínač zapnutý: svítí. Vypnutý: tma.'), { switch: 1 }, (s) => (s[0] ? 1 : 0), (ctx) => ofKind(ctx, 'fet').length > 0), noBurnt],
    know: ['fet-high'],
  }),

  // ---- Logic gates
  bb(46, {
    title: t('Transistor AND', 'Tranzistorové AND'),
    brief: t('Two NPN transistors one above the other, each base fed by its own button through 10 kΩ: the LED lights only with both held.', 'Dva tranzistory NPN nad sebou, každá báze napájená vlastním tlačítkem přes 10 kΩ: LED svítí, jen když držíš obě.'),
    success: t('Transistors in series: AND, with buttons that carry only a milliamp.', 'Tranzistory v sérii: AND a tlačítka nesou jen miliampér.'),
    tools: [{ kind: 'npn' }, { kind: 'button' }, R(470), R(10000), LED()],
    goals: [logic('logic', t('Lit only with both buttons held', 'Svítí jen s oběma tlačítky stisknutými'), { button: 2 }, (s) => (all(s) ? 1 : 0), (ctx) => ofKind(ctx, 'npn').length >= 2), lightTouch(0.002, t('Under 2 mA through each button', 'Každým tlačítkem teče méně než 2 mA')), noBurnt],
    know: ['lg-and'],
  }),
  bb(47, {
    title: t('Set three volts', 'Nastav tři volty'),
    brief: t('An LM317 from 9 V: pick R1 (OUT to ADJ) and R2 (ADJ to −) so the output is about 3.1 V, and measure it.', 'LM317 z 9 V: vyber R1 (OUT na ADJ) a R2 (ADJ na −) tak, aby výstup byl asi 3.1 V, a změř ho.'),
    success: t('1.25 V × (1 + 330 / 220) ≈ 3.1 V.', '1.25 V × (1 + 330 / 220) ≈ 3.1 V.'),
    meter: true,
    tools: [{ kind: 'reg', model: 'LM317' }, R(220), R(330), R(1000)],
    goals: [meterReads('v', 'V', 3.0, 3.3, t('Measure 3.0–3.3 V at OUT', 'Změř 3.0–3.3 V na OUT'), (ctx) => fromMinus(ctx) && [...ctx.sim.regs.values()].some((r) => r.mode === 'reg'))],
    know: ['adj-set'],
  }),

  // ---- Off-shoots: RGB, change-over, relay, zener
  bb(48, {
    title: t('Purple', 'Fialová'),
    brief: t('Make the RGB LED glow purple: red and blue on, green off.', 'Ať RGB LED svítí fialově: červená a modrá zapnutá, zelená vypnutá.'),
    success: t('Red and blue light mixed: purple.', 'Smíchané červené a modré světlo: fialová.'),
    tools: [{ kind: 'rgb' }, R(470)],
    goals: [
      {
        id: 'purple',
        label: t('Red and blue lit, green dark', 'Červená a modrá svítí, zelená ne'),
        met: (ctx) => calm(ctx) && ofKind(ctx, 'rgb').some((p) => isLit(ctx.sim, `${p.id}:r`) && isLit(ctx.sim, `${p.id}:b`) && !isLit(ctx.sim, `${p.id}:g`)),
      },
      noBurnt,
    ],
    know: ['rgb-mix'],
  }),
  bb(49, {
    title: t('Red or green', 'Červená, nebo zelená'),
    brief: t('A change-over switch picks one of two LEDs: always exactly one lit, and flipping the switch swaps them.', 'Přepínač vybírá jednu ze dvou LED: vždy svítí právě jedna a přepnutí je prohodí.'),
    success: t('COM goes either to A or to B: never both, never neither.', 'COM jde buď na A, nebo na B: nikdy na obě, nikdy na žádnou.'),
    tools: [{ kind: 'spdt' }, R(470), LED('red'), LED('green')],
    goals: [
      {
        id: 'pick',
        label: t('Exactly one LED lit in each position, a different one each time', 'V každé poloze svítí právě jedna LED, pokaždé jiná'),
        met: (ctx) => {
          const sw = controls(ctx.circuit.parts).filter((p) => p.kind === 'spdt');
          if (sw.length !== 1 || controls(ctx.circuit.parts).length !== 1) return false;
          const a = litWith(ctx, new Set());
          const b = litWith(ctx, new Set([sw[0].id]));
          return a.length === 1 && b.length === 1 && a[0] !== b[0];
        },
      },
      noBurnt,
    ],
    know: ['co-choose'],
  }),
  bb(50, {
    title: t('Relay click', 'Cvaknutí relé'),
    brief: t('The button drives the relay’s coil; the relay’s contact lights the LED. The LED’s current must not go through the button.', 'Tlačítko ovládá cívku relé; kontakt relé rozsvítí LED. Proud LED nesmí téct přes tlačítko.'),
    success: t('Coil on one side, contact on the other: two circuits, one click.', 'Cívka na jedné straně, kontakt na druhé: dva obvody, jedno cvaknutí.'),
    tools: [{ kind: 'relay' }, { kind: 'button' }, R(470), LED()],
    goals: [
      logic('logic', t('Lit only while the button is held', 'Svítí jen při stisknutém tlačítku'), { button: 1 }, (s) => (s[0] ? 1 : 0), (ctx) => ofKind(ctx, 'relay').length > 0),
      {
        id: 'contact',
        label: t('The LED’s current flows through the relay’s contact', 'Proud LED teče kontaktem relé'),
        met: (ctx) => {
          const k = ofKind(ctx, 'relay');
          if (!k.length) return false;
          // With the contact forced open (the coil cut off by force), the LED must stay dark.
          const parts = ctx.circuit.parts.map((p) => (CONTROLS.includes(p.kind) ? { ...p, closed: true } : { ...p }));
          const on = simulate({ ...ctx.circuit, parts });
          return [...on.led.keys()].some((id) => isLit(on, id)) && k.every((r) => on.relays.get(r.id));
        },
      },
      noBurnt,
    ],
    know: ['rl-click'],
  }),
  // ---- Lab Supply
  bb(51, {
    title: t('Nine on the dial', 'Devět na displeji'),
    brief: t('Set the lab supply to 9.00 V, switch it on, and measure the rails with the multimeter.', 'Nastav laboratorní zdroj na 9.00 V, zapni ho a změř lišty multimetrem.'),
    success: t('Set, switched on, checked: the meter and the display agree.', 'Nastaveno, zapnuto, ověřeno: multimetr i displej se shodují.'),
    supply: { volts: 0, limitA: 0.1 },
    meter: true,
    tools: [],
    goals: [
      { id: 'cv', label: t('The supply on at 9.00 V (CV)', 'Zdroj zapnutý na 9.00 V (CV)'), met: psuIs('cv', 9) },
      meterReads('vr', 'V', 8.95, 9.05, t('The multimeter reads 9 V across the rails', 'Multimetr ukazuje 9 V mezi lištami'), onRails),
    ],
    know: ['psu-set'],
    tip: t('« » move the volts by 1 V, ‹ › by 0.1 V; OUT switches it on.', '« » posunou volty o 1 V, ‹ › o 0.1 V; OUT ho zapne.'),
  }),
  bb(52, {
    title: t('Fifteen volts, one LED', 'Patnáct voltů, jedna LED'),
    brief: t('The supply at 15 V with a 30 mA limit as a safety net. Pick the resistor that lights the red LED with 10–20 mA, and keep the supply in CV.', 'Zdroj na 15 V s limitem 30 mA jako záchrannou sítí. Vyber rezistor, se kterým červená LED svítí proudem 10–20 mA, a nech zdroj v CV.'),
    success: t('(15 − 2) V / 1 kΩ ≈ 13 mA. The limit never had to step in: CV all the way.', '(15 − 2) V / 1 kΩ ≈ 13 mA. Limit nemusel zasáhnout: celou dobu CV.'),
    supply: { volts: 15, limitA: 0.03 },
    tools: [R(220), R(470), R(1000), R(10000), LED()],
    goals: [
      ledRange(0.01, 0.02, t('The LED lit with 10–20 mA', 'LED svítí proudem 10–20 mA')),
      { id: 'cv', label: t('The supply in CV at 15 V, limit 30 mA at most', 'Zdroj v CV na 15 V, limit nejvýš 30 mA'), met: (ctx) => psuIs('cv', 15)(ctx) && psuLimit(ctx) <= 0.03 + 1e-9 },
      noBurnt,
    ],
    know: ['psu-set', 'first-light-led'],
    tip: t('Current = (15 V − 2 V) / R.', 'Proud = (15 V − 2 V) / R.'),
  }),
  bb(53, {
    title: t('Green on a leash', 'Zelená na vodítku'),
    brief: t('A green LED straight on the rails, no resistor. Set the limit so the supply holds it at 10–20 mA in CC, before you press OUT.', 'Zelená LED přímo na lištách, bez rezistoru. Nastav limit tak, aby ji zdroj držel v CC na 10–20 mA, a to dřív, než stiskneš OUT.'),
    success: t('CC: the supply set the current and let the voltage settle at about 3 V, the green LED’s knee.', 'CC: zdroj určil proud a nechal napětí usadit se asi na 3 V, na koleni zelené LED.'),
    supply: { volts: 5, limitA: 0.1 },
    tools: [LED('green')],
    goals: [ledRange(0.01, 0.02, t('The green LED lit with 10–20 mA', 'Zelená LED svítí proudem 10–20 mA'), 'green'), { id: 'cc', label: t('The supply in CC', 'Zdroj v CC'), met: psuIs('cc') }, noBurnt],
    know: ['psu-limit'],
    tip: t('The ‹ under the amps lowers the limit.', '‹ pod ampéry sníží limit.'),
  }),
  bb(54, {
    title: t('Two on one limit', 'Dvě na jednom limitu'),
    brief: t('Two red LEDs in a row, no resistor, 9 V. Let the current limit keep both at 10–20 mA.', 'Dvě červené LED za sebou, bez rezistoru, 9 V. Ať proudový limit udrží obě na 10–20 mA.'),
    success: t('In a row both carry the same current: the limit. The supply gives about 4 V, two knees’ worth.', 'Za sebou teče oběma stejný proud: limit. Zdroj dává asi 4 V, dvě kolena.'),
    supply: { volts: 9, limitA: 0.1 },
    tools: [LED('red')],
    goals: [
      { id: 'two', label: t('Two red LEDs lit, each with 10–20 mA', 'Dvě červené LED svítí, každá proudem 10–20 mA'), met: (ctx) => calm(ctx) && ledsOf(ctx, 'red').filter((p) => isLit(ctx.sim, p.id) && amps(ctx, p) >= 0.01 && amps(ctx, p) <= 0.02).length >= 2 },
      { id: 'cc', label: t('The supply in CC', 'Zdroj v CC'), met: psuIs('cc') },
      noBurnt,
    ],
    know: ['psu-limit', 'sp-led-chain'],
  }),
  bb(55, {
    title: t('Half a bulb', 'Půl žárovky'),
    brief: t('The 6 V bulb at only 3.00 V, in CV, with a limit of 100 mA at most.', 'Žárovka 6 V na pouhých 3.00 V, v CV, s limitem nejvýš 100 mA.'),
    success: t('Half the voltage, but more than half the current: the filament is cooler, so its resistance is lower.', 'Poloviční napětí, ale víc než poloviční proud: vlákno je chladnější, takže má menší odpor.'),
    supply: { volts: 6, limitA: 0.02 },
    tools: [{ kind: 'lamp' }],
    goals: [{ id: 'half', label: t('The bulb at 3.00 V in CV, limit 100 mA at most', 'Žárovka na 3.00 V v CV, limit nejvýš 100 mA'), met: (ctx) => bulbLit(ctx, 0.02) && psuIs('cv', 3)(ctx) && psuLimit(ctx) <= 0.1 + 1e-9 }, noBurnt],
    know: ['psu-lamp'],
  }),
  bb(56, {
    title: t('Just enough limit', 'Akorát limit'),
    brief: t('The 6 V bulb at 6.00 V in CV with the smallest limit that still allows it.', 'Žárovka 6 V na 6.00 V v CV s nejmenším limitem, který to ještě dovolí.'),
    success: t('50 mA: exactly what the bulb takes. One step lower and the supply goes CC.', '50 mA: přesně tolik, kolik žárovka bere. O krok níž a zdroj přejde do CC.'),
    supply: { volts: 6, limitA: 0.5 },
    tools: [{ kind: 'lamp' }],
    goals: [{ id: 'tight', label: t('The bulb at 6.00 V in CV, limit 50 mA', 'Žárovka na 6.00 V v CV, limit 50 mA'), met: (ctx) => bulbLit(ctx, 0.045) && psuIs('cv', 6)(ctx) && psuLimit(ctx) <= 0.05 + 1e-9 }, noBurnt],
    know: ['psu-lamp'],
    tip: t('Step the limit down with the ‹ under the amps until CC lights, then one step back up.', 'Snižuj limit tlačítkem ‹ pod ampéry, dokud se nerozsvítí CC, pak o krok zpět.'),
  }),
  bb(57, {
    title: t('Taking turns', 'Na střídačku'),
    brief: t('Like at a level crossing: two LEDs on two pins, half a second each, never both and never none.', 'Jako na železničním přejezdu: dvě LED na dvou pinech, každá půl sekundy, nikdy obě a nikdy žádná.'),
    success: t('Switch one off and the other on in the same breath, then wait. The wait belongs to the picture, not to the light.', 'Jednu zhasni, druhou hned rozsviť a teprve pak čekej. Čekání patří k celému obrazu, ne k jednomu světlu.'),
    tools: [{ kind: 'led' }, { kind: 'led', ledColor: 'yellow' }, R(220), R(470), R(1000)],
    mcu: true,
    goals: [
      POWER,
      {
        id: 'turns',
        label: t('Two LEDs take turns, 500 ms each', 'Dvě LED se střídají po 500 ms'),
        met: (ctx) => {
          const pins = outputs(ctx).filter((pin) => ledsOn(ctx, pin).length === 1);
          return pins.length === 2 && repeats(spans(log(ctx), pins), pins.map((on) => ({ on, ms: 500 })));
        },
      },
      WHOLE,
    ],
    know: ['mcu-led', 'mcu-traffic'],
    tip: t('Each LED needs a pin and a resistor of its own.', 'Každá LED potřebuje svůj pin a svůj rezistor.'),
  }),
  bb(58, {
    title: t('Out while you hold', 'Zhasni, když držím'),
    brief: t('The LED is lit by itself and goes out for as long as you hold the button. The button only talks to the program: it must not switch the LED’s current.', 'LED svítí sama a zhasne, dokud držíš tlačítko. Tlačítko mluví jen s programem: proud LED spínat nesmí.'),
    success: t('With a pull-up, released reads 1. So here the pin’s reading can go straight to the LED: no turning over needed.', 'S pull-upem se puštěné tlačítko čte jako 1. Tady tedy může přečtená hodnota rovnou na LED: nic se neotáčí.'),
    tools: [{ kind: 'button' }, { kind: 'led' }, R(470), R(1000), R(10000)],
    mcu: true,
    goals: [
      POWER,
      { id: 'lit', label: t('Released: the LED is lit', 'Puštěné: LED svítí'), latch: true, holdS: 0.4, met: (ctx) => inputs(ctx).length > 0 && !pressed(ctx) && pinLit(ctx) },
      { id: 'dark', label: t('Held: the LED is dark', 'Držené: LED nesvítí'), latch: true, holdS: 0.4, met: (ctx) => Boolean(ctx.latched?.has('lit')) && inputs(ctx).length > 0 && pressed(ctx) && !litLeds(ctx).length },
      { id: 'back', label: t('Let go: it is lit again', 'Puštěné: zase svítí'), latch: true, holdS: 0.4, met: (ctx) => Boolean(ctx.latched?.has('dark')) && !pressed(ctx) && pinLit(ctx) },
      WHOLE,
    ],
    know: ['mcu-button'],
    tip: t('Button between a pin and GND, the pin with its pull-up.', 'Tlačítko mezi pin a GND, pin s pull-upem.'),
  }),
  bb(59, {
    title: t('Three and a pause', 'Třikrát a pauza'),
    brief: t('A fault light with a code: three flashes, 150 ms on and 150 ms off, then a second of dark, and again. Try it with for.', 'Kontrolka, která hlásí kód závady: tři bliknutí, 150 ms svítí a 150 ms ne, pak sekunda tmy a znovu. Zkus to pomocí for.'),
    success: t('Machines really talk like this: count the flashes, look them up in the manual. With for, five flashes are one digit away.', 'Stroje takhle opravdu mluví: spočítej bliknutí a najdi si je v návodu. S for je pět bliknutí jen o jednu číslici dál.'),
    tools: [{ kind: 'led' }, R(220), R(470), R(1000)],
    mcu: true,
    goals: [
      POWER,
      {
        id: 'code',
        label: t('Three flashes of 150 ms, then dark for about a second, twice in a row', 'Tři bliknutí po 150 ms, pak asi sekunda tmy, dvakrát po sobě'),
        met: (ctx) => outputs(ctx).some((on) => {
          const s = spans(log(ctx), [on]);
          return ledsOn(ctx, on).length > 0 && [1000, 1150].some((dark) => repeats(s, [150, 150, 150, 150, 150, dark].map((ms, i) => ({ on: i % 2 ? '' : on, ms }))));
        }),
      },
      WHOLE,
    ],
    know: ['mcu-led', 'mcu-blink'],
    tip: t('The pause comes after the loop that flashes, not inside it.', 'Pauza patří až za smyčku, která bliká, ne do ní.'),
  }),
];

/** The switches and buttons as they are now. */
function closedNow(ctx: GoalCtx): Set<string> {
  return new Set(controls(ctx.circuit.parts).filter((p) => p.closed).map((p) => p.id));
}

/** SBX-BB-33: A lights one LED, B lights two (whichever button the player calls A). */
function steering(label: string): Goal {
  return {
    id: 'logic',
    label,
    met: (ctx) => {
      const bs = controls(ctx.circuit.parts);
      if (bs.length !== 2 || bs.some((p) => p.kind !== 'button')) return false;
      const n = (ids: string[]): number => litWith(ctx, new Set(ids)).length;
      const a = n([bs[0].id]);
      const b = n([bs[1].id]);
      return n([]) === 0 && n([bs[0].id, bs[1].id]) === 2 && ((a === 1 && b === 2) || (a === 2 && b === 1));
    },
  };
}

/** SBX-BB-44: the switch carries little while the motor runs (there is no LED to look at). */
function motorTouch(label: string): Goal {
  return {
    id: 'touch',
    label,
    met: (ctx) => {
      const cs = controls(ctx.circuit.parts);
      const m = ofKind(ctx, 'motor')[0];
      if (!cs.length || !m) return false;
      const sim = simulate({ ...ctx.circuit, parts: ctx.circuit.parts.map((p) => (cs.includes(p) ? { ...p, closed: true } : { ...p })) });
      return motorSpeed(sim.current.get(m.id) ?? 0) > 0.5 && cs.every((p) => Math.abs(sim.current.get(p.id) ?? 0) < 0.002);
    },
  };
}
