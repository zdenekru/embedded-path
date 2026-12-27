/** What the levels with a microcontroller look at: power, rhythm, which LED hangs on which pin; and their common hints. */

import type { Goal, GoalCtx, Hint } from '../challenge/challenges';
import type { Circuit, Part } from '../circuit/types';
import { t } from '../i18n';
import { simulate } from '../sim/analyze';
import { formatAmps, formatVolts } from '../ui/format';
import type { Edge } from './machine';
import { UNO_SPEC, isOn } from './uno';

/* ---------------------------------------------------------------- rhythm */

export interface Span {
  /** The pins that were high, sorted: "D10", "D8+D9", or "" for none. */
  on: string;
  ms: number;
}

/** Two outputs changed one after the other in the same breath count as together. */
const SAME_MS = 5;

/** What these pins did, one state after another; the last, unfinished one left out. */
export function spans(log: readonly Edge[], pins: readonly string[]): Span[] {
  const high = new Set<string>();
  const out: (Span & { from: number })[] = [];
  for (const e of log) {
    if (!pins.includes(e.pin)) continue;
    if (e.high) high.add(e.pin);
    else high.delete(e.pin);
    const on = [...high].sort().join('+');
    const last = out[out.length - 1];
    if (last && e.at - last.from < SAME_MS) last.on = on;
    else {
      if (last) last.ms = e.at - last.from;
      out.push({ on, ms: 0, from: e.at });
    }
    // A blink of an in-between state may leave two equal ones side by side.
    const n = out.length;
    if (n > 1 && out[n - 1].on === out[n - 2].on) {
      out.pop();
      out[n - 2].ms = 0;
    }
  }
  return out.slice(0, -1).map(({ on, ms }) => ({ on, ms }));
}

const near = (ms: number, want: number, tol = 0.15): boolean => Math.abs(ms - want) <= want * tol;

/** The end of `list` is this pattern, `times` times over (each state's pins and milliseconds), starting anywhere in it. */
export function repeats(list: readonly Span[], pattern: readonly { on: string; ms: number }[], times = 2): boolean {
  const n = pattern.length * times;
  if (list.length < n) return false;
  const tail = list.slice(-n);
  return pattern.some((_, shift) => tail.every((x, i) => {
    const p = pattern[(i + shift) % pattern.length];
    return x.on === p.on && near(x.ms, p.ms);
  }));
}

export const log = (ctx: GoalCtx): readonly Edge[] => ctx.mcu?.machine?.log ?? [];

/* ---------------------------------------------------------------- wiring */

/** The board runs from the battery (or the lab supply) through VIN. */
export const fromVin = (ctx: GoalCtx): boolean => ctx.mcu?.state.mode === 'vin';
export const outputs = (ctx: GoalCtx): string[] => Object.entries(ctx.mcu?.board.pins ?? {}).filter(([, p]) => p.mode === 'out').map(([name]) => name);

/** The circuit with these pins high and the program's other outputs low. */
function withHigh(ctx: GoalCtx, high: readonly string[]): Circuit {
  const board = ctx.mcu!.board;
  const pins = Object.fromEntries(Object.entries(board.pins).map(([k, p]) => [k, p.mode === 'out' ? { ...p, high: high.includes(k) } : p]));
  return { ...ctx.circuit, mcu: { ...board, pins } };
}

/** What the last look found, kept until the wiring or the outputs change: goals ask ~30 times a second. */
let seen: { key: string; dark: Set<string>; by: Map<string, string[]> } = { key: '', dark: new Set(), by: new Map() };

/** LEDs on the breadboard that this pin alone lights (and that are dark without it). */
export function ledsOn(ctx: GoalCtx, pin: string): Part[] {
  if (!ctx.mcu || !isOn(ctx.mcu.state.mode)) return [];
  const lit = (c: Circuit): Set<string> => new Set([...simulate(c).led].filter(([, st]) => st === 'lit' || st === 'hot').map(([id]) => id));
  const { board, state } = ctx.mcu;
  const { battery, parts } = ctx.circuit;
  const key = JSON.stringify([battery, state.mode, board.dead, Object.entries(board.pins).map(([k, p]) => [k, p.mode]), parts.map((p) => [p.id, p.kind, p.legs, p.ohms, p.ledColor, p.closed, p.burnt, p.pos, p.light, p.fet])]);
  if (key !== seen.key) seen = { key, dark: lit(withHigh(ctx, [])), by: new Map() };
  if (!seen.by.has(pin)) seen.by.set(pin, [...lit(withHigh(ctx, [pin]))].filter((id) => !seen.dark.has(id)));
  const ids = seen.by.get(pin)!;
  return parts.filter((p) => p.kind === 'led' && !p.burnt && ids.includes(p.id));
}
/** The output that lights an LED of this colour, and no other LED. */
export const pinOf = (ctx: GoalCtx, color: string): string | undefined => outputs(ctx).find((pin) => {
  const x = ledsOn(ctx, pin);
  return x.length === 1 && (x[0].ledColor ?? 'red') === color;
});

export const overloaded = (ctx: GoalCtx): [string, number] | null => {
  const e = Object.entries(ctx.mcu?.state.pins ?? {}).find(([, p]) => Math.abs(p.i) > UNO_SPEC.pinA + 1e-5);
  return e ? [e[0], Math.abs(e[1].i)] : null;
};
export const litLeds = (ctx: GoalCtx): Part[] => ctx.circuit.parts.filter((p) => p.kind === 'led' && ctx.sim.led.get(p.id) === 'lit');

export const buttonsOf = (ctx: GoalCtx): Part[] => ctx.circuit.parts.filter((p) => p.kind === 'button');
export const pressed = (ctx: GoalCtx): boolean => buttonsOf(ctx).some((p) => p.closed);
/** The inputs that hang on a button. */
export const inputs = (ctx: GoalCtx): string[] => {
  const nl = ctx.sim.netlist;
  const nets = new Set(buttonsOf(ctx).flatMap((p) => p.legs.map((l) => nl.netOfHole(l))));
  return Object.entries(ctx.mcu?.board.pins ?? {}).filter(([name, p]) => p.mode !== 'out' && nets.has(nl.netOfHole(`u:${name}`))).map(([name]) => name);
};
/** An LED that an output lights is lit now. */
export const pinLit = (ctx: GoalCtx): boolean => outputs(ctx).some((pin) => ctx.mcu!.board.pins[pin].high && ledsOn(ctx, pin).some((p) => litLeds(ctx).includes(p)));

/* ---------------------------------------------------------------- goals every level shares */

export const POWER: Goal = {
  id: 'power',
  label: t('The board runs from the battery: + to VIN, − to GND', 'Deska běží z baterie: + na VIN, − na GND'),
  met: fromVin,
};
export const WHOLE: Goal = {
  id: 'whole',
  label: t('Nothing burnt, no pin over 8 mA', 'Nic spáleného, žádný pin nad 8 mA'),
  met: (ctx) => !ctx.circuit.parts.some((p) => p.burnt) && !ctx.mcu?.board.dead.length && !overloaded(ctx),
};

/* ---------------------------------------------------------------- hints */

const wiredTo = (ctx: GoalCtx, socket: RegExp): boolean => ctx.circuit.parts.some((p) => p.kind === 'wire' && p.legs.some((l) => socket.test(l)));

/** What stands in the way, from the power up to the program; null when nothing does. */
export function mcuTrouble(ctx: GoalCtx): Hint | null {
  const { sim, circuit, mcu } = ctx;
  if (!mcu) return null;
  const { board, state, machine } = mcu;
  if (board.dead.includes('board')) return { level: 'bad', text: t('The board is burnt. 9 V belongs to VIN and nowhere else: behind 5V, 3.3V and the pins sit the chips themselves. Correct the wiring, then take a new board.', 'Deska je spálená. 9 V patří na VIN a nikam jinam: za 5V, 3.3V a piny jsou rovnou čipy. Oprav zapojení a pak si vezmi novou desku.') };
  if (sim.short) return { level: 'bad', text: t('Short circuit! Current runs from + to − with nothing to limit it. Take out the wire that causes it.', 'Zkrat! Proud teče z + do − a nic ho neomezuje. Vyndej drát, který ho způsobuje.') };
  if (board.dead.length) return { level: 'bad', text: t(`Pin ${board.dead.join(', ')} is burnt: far more than its 8 mA went through it. An LED always needs its resistor. Correct the wiring, then take a new board.`, `Pin ${board.dead.join(', ')} je spálený: šlo jím mnohem víc než jeho 8 mA. LED vždycky potřebuje rezistor. Oprav zapojení a pak si vezmi novou desku.`) };
  const burnt = circuit.parts.find((p) => p.burnt);
  if (burnt) return { level: 'warn', text: t(`${burnt.label} is burnt out. Remove it (select it, then Delete) and place a fresh one.`, `${burnt.label} je spálená součástka. Odstraň ji (vyber ji a stiskni Delete) a dej tam novou.`) };
  if (state.mode === 'short') return { level: 'bad', text: t('Something shorts the board’s 5 V to GND: its converter has switched off to save itself. Take that wire out.', 'Něco zkratuje 5 V desky na GND: její měnič se vypnul, aby se zachránil. Ten drát vyndej.') };
  if (!fromVin(ctx)) {
    if (state.starved) return { level: 'warn', text: t('The board starts and falls right back: the supply cannot give enough. Raise its current limit to at least 100 mA.', 'Deska se rozběhne a hned spadne: zdroj nedá dost. Zvedni jeho proudový limit aspoň na 100 mA.') };
    const usb = state.mode === 'usb' ? t(' Now it lives only from the USB cable.', ' Teď žije jen z kabelu USB.') : '';
    if (!wiredTo(ctx, /^u:VIN$/)) return { level: 'info', text: t('The board needs power. Pull a wire from the battery’s + rail into the socket VIN.', 'Deska potřebuje napájení. Natáhni drát z lišty + baterie do zdířky VIN.') + usb };
    if (!wiredTo(ctx, /^u:GND/)) return { level: 'info', text: t('Now the way back: a wire from any GND of the board to the − rail.', 'Teď cesta zpátky: drát z kterékoli zdířky GND desky do lišty −.') + usb };
    if (state.vin < -1) return { level: 'warn', text: t('VIN and GND are the wrong way round. A diode saved the board this time: swap the two wires.', 'VIN a GND jsou naopak. Desku tentokrát zachránila dioda: prohoď oba dráty.') };
    return { level: 'warn', text: t(`There is ${formatVolts(state.vin)} between VIN and GND; the board wants at least 6 V. Look where the two wires end.`, `Mezi VIN a GND je ${formatVolts(state.vin)}, deska chce aspoň 6 V. Podívej se, kde oba dráty končí.`) + usb };
  }
  if (!board.flash && !board.usb) return { level: 'info', text: t('The green ON light is lit: the board has power, but no program yet. Plug the USB-C cable into it.', 'Zelená kontrolka ON svítí: deska má napájení, ale zatím žádný program. Zapoj do ní kabel USB-C.') };
  if (!board.flash) return { level: 'info', text: t('The Code window is open. Press Upload to send the program into the board.', 'Okno Kód je otevřené. Tlačítkem Nahrát pošli program do desky.') };
  if (machine?.crash) return { level: 'warn', text: t(`The program stopped on line ${machine.crash.line}: ${machine.crash.msg}`, `Program se zastavil na řádku ${machine.crash.line}: ${machine.crash.msg}`) };
  const over = overloaded(ctx);
  if (over) return { level: 'warn', text: t(`Pin ${over[0]} carries ${formatAmps(over[1])}; it may carry 8 mA. Use a bigger resistor.`, `Pinem ${over[0]} teče ${formatAmps(over[1])}, smí jím téct 8 mA. Dej tam větší rezistor.`) };
  if (machine?.unset.size) {
    const pin = [...machine.unset][0];
    return { level: 'warn', text: t(`The program writes to ${pin}, but has not made it an output: it stays weak or silent.`, `Program zapisuje na ${pin}, ale nenastavil ho jako výstup: pin zůstane slabý, nebo mlčí.`) };
  }
  if ([...sim.led.values()].includes('reversed')) return { level: 'warn', text: t('An LED is the wrong way round: its longer leg belongs towards the pin. Select it and press Flip.', 'Některá LED je obráceně: delší nožička patří k pinu. Vyber ji a stiskni Otočit.') };
  if (machine?.ended) return { level: 'info', text: t('The program has come to its end and does nothing more. Under while True: it would go round and round.', 'Program došel na konec a dál nic nedělá. Pod while True: by běžel pořád dokola.') };
  return null;
}

/** Trouble first, then what this level says, then the first goal still open. */
export const mcuHint = (goals: Goal[], own?: (ctx: GoalCtx, open: string) => string | null) => (ctx: GoalCtx): Hint => {
  const next = goals.find((g) => !(g.latch && ctx.latched?.has(g.id)) && !g.met(ctx));
  // Pulling out the cable or the battery's wire after the work is done is no trouble.
  if (!next) return { level: 'good', text: t('Every goal met. Well done!', 'Všechny cíle splněné. Výborně!') };
  const trouble = mcuTrouble(ctx);
  if (trouble) return trouble;
  const text = own?.(ctx, next.id);
  return { level: 'info', text: text ?? t(`Next: ${next.label}`, `Další: ${next.label}`) };
};
