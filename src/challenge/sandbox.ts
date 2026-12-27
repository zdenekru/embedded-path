/**
 * The sandbox: a free breadboard with every part and instrument the player has met so far.
 * Nothing is graded; the build is kept between visits.
 */

import { MAX_BOARDS, COLS, isHole, parseHole } from '../circuit/breadboard';
import type { Battery, LedColor, Part, PartKind } from '../circuit/types';
import { HEXES } from '../map/hexes';
import { FET_MODELS, LIGHT_LEVELS, REG_MODELS, SUPPLY, stepSupplyLimit, stepSupplyVolts } from '../sim/analyze';
import { isObj, list, num, oneOf, Skipped, str } from '../state/projectFile';
import { t } from '../i18n';
import { PINS, freshBoard, isSocket, type McuBoard } from '../mcu/uno';
import { BATTERY, CHALLENGES, type ChallengeDef, type GoalCtx, type Hint, type ToolItem } from './challenges';

export type SandboxInstrument = 'none' | 'meter' | 'scope' | 'single' | 'tracer';

/** What the player has unlocked for the sandbox. */
export interface SandboxKit {
  toolbox: ToolItem[];
  /** Instruments met so far; 'none' is always there. */
  instruments: SandboxInstrument[];
  /** The AC source has been met (Rectifiers). */
  ac: boolean;
  /** A function generator too (a challenge had one). */
  gen?: boolean;
  /** The lab supply has been met (Lab Supply). */
  supply?: boolean;
  /** A heatsink for regulators has been met (Regulators: Heat). */
  heatsink?: boolean;
  /** The microcontroller board has been met (Microcontroller). */
  mcu?: boolean;
  /** How many challenges the kit was gathered from. */
  from: number;
}

/** The sandbox build as saved between visits. */
export interface SandboxSave {
  battery: Battery;
  parts: Part[];
  instrument: SandboxInstrument;
  /** Breadboards side by side; 1 when missing. */
  boards?: number;
  /** The microcontroller board beside them, with the program in its memory. */
  mcu?: McuBoard;
}

/** Challenges the player has met: completed ones, and every challenge of a mastered hex. */
export function encounteredChallenges(isCompleted: (id: string) => boolean, isMastered: (hexId: string) => boolean): string[] {
  const ids = new Set<string>();
  for (const hex of HEXES) for (const id of hex.challenges) if (isCompleted(id) || isMastered(hex.id)) ids.add(id);
  return [...ids].filter((id) => CHALLENGES[id]);
}

const KIND_ORDER: ToolItem['kind'][] = ['resistor', 'led', 'rgb', 'diode', 'zener', 'capacitor', 'inductor', 'pot', 'ldr', 'lamp', 'motor', 'transformer', 'reg', 'switch', 'spdt', 'button', 'relay', 'npn', 'pnp', 'fet', 'timer'];
const LED_ORDER = ['red', 'yellow', 'green', 'blue'];
const FET_ORDER = ['2N7000', 'IRLZ44N', 'IRFZ44N', 'IRF9540N', '2N5457'];

export function toolKey(t: ToolItem): string {
  if (t.kind === 'resistor') return `resistor:${t.ohms}`;
  if (t.kind === 'pot') return `pot:${t.ohms}`;
  if (t.kind === 'reg') return `reg:${t.model}`;
  if (t.kind === 'transformer') return `transformer:${t.turns}`;
  if (t.kind === 'fet') return `fet:${t.fet}`;
  if (t.kind === 'led') return `led:${t.ledColor ?? 'red'}`;
  if (t.kind === 'capacitor') return `capacitor:${t.uf}:${t.ratedV ?? 25}${t.film ? ':film' : ''}`;
  return t.kind;
}

/** A part found on a prebuilt board, as a parts-bin item (unless it is a wire or a mystery). */
function asTool(p: Part): ToolItem | null {
  if (p.unmarked || p.broken) return null;
  switch (p.kind) {
    case 'resistor':
      return p.ohms ? { kind: 'resistor', ohms: p.ohms } : null;
    case 'led':
      return { kind: 'led', ledColor: p.ledColor ?? 'red' };
    case 'pot':
      return { kind: 'pot', ohms: p.ohms ?? 10000 };
    case 'reg':
      return { kind: 'reg', model: p.model ?? 'LM7805' };
    case 'capacitor':
      return p.uf ? { kind: 'capacitor', uf: p.uf, ...(p.ratedV ? { ratedV: p.ratedV } : {}), ...(p.film ? { film: true } : {}) } : null;
    case 'transformer':
      return { kind: 'transformer', turns: p.turns ?? 1 };
    case 'fet':
      return { kind: 'fet', fet: p.fet ?? '2N7000' };
    case 'wire':
      return null;
    default:
      return { kind: p.kind } as ToolItem;
  }
}

function sortValue(t: ToolItem): number {
  if (t.kind === 'resistor' || t.kind === 'pot') return t.ohms;
  if (t.kind === 'capacitor') return t.uf + (t.ratedV ?? 25) / 1000;
  if (t.kind === 'led') return LED_ORDER.indexOf(t.ledColor ?? 'red');
  if (t.kind === 'reg') return t.model === 'LM317' ? 1 : 0;
  if (t.kind === 'transformer') return t.turns;
  if (t.kind === 'fet') return FET_ORDER.indexOf(t.fet);
  return 0;
}

/** Every part and instrument from the given challenges, each once, in a tidy order. */
export function sandboxKit(challengeIds: string[]): SandboxKit {
  const tools = new Map<string, ToolItem>();
  const instruments = new Set<SandboxInstrument>(['none']);
  let ac = false;
  let gen = false;
  let supply = false;
  let heatsink = false;
  let mcu = false;
  const defs = challengeIds.map((id) => CHALLENGES[id]).filter(Boolean);
  for (const def of defs) {
    const items = [...def.toolbox, ...(def.initial ?? []).map(asTool)];
    for (const t of items) {
      // Mystery resistors stay in their challenge.
      if (!t || (t.kind === 'resistor' && t.unmarked)) continue;
      const tool: ToolItem = t.kind === 'led' ? { kind: 'led', ledColor: t.ledColor ?? 'red' } : t;
      tools.set(toolKey(tool), tool);
    }
    if (def.meter) instruments.add(def.instrument === 'scope' ? (def.scopeSingle ? 'single' : 'scope') : def.instrument === 'tracer' ? 'tracer' : 'meter');
    if (def.battery.ac) ac = true;
    if (def.battery.ac?.tunable) gen = true;
    if (def.battery.supply) supply = true;
    if (def.heatsink) heatsink = true;
    if (def.mcu) mcu = true;
  }
  const toolbox = [...tools.values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || sortValue(a) - sortValue(b));
  const order: SandboxInstrument[] = ['none', 'meter', 'scope', 'single', 'tracer'];
  return { toolbox, instruments: order.filter((i) => instruments.has(i)), ac, gen, supply, heatsink, mcu, from: defs.length };
}

export const INSTRUMENT_NAMES: Record<SandboxInstrument, string> = {
  none: t('Nothing', 'Nic'),
  meter: t('Multimeter', 'Multimetr'),
  scope: t('Oscilloscope', 'Osciloskop'),
  single: t('Scope, single shot', 'Osciloskop, jeden záznam'),
  tracer: t('Curve tracer', 'Charakterograf'),
};

/** The sandbox's curve tracer: ±10 V across, ±50 mA up and down. */
export const SANDBOX_TRACER = { v: 10, i: 0.05 } as const;

function sandboxHint(ctx: GoalCtx): Hint {
  const { sim, circuit } = ctx;
  if (circuit.mcu?.dead.length) return { level: 'bad', text: t('The microcontroller board is burnt. Correct the wiring, then press New board.', 'Deska s mikrokontrolérem je spálená. Oprav zapojení a stiskni Nová deska.') };
  if (sim.short) return { level: 'bad', text: t('Short circuit: the source is wired straight across. Take that wire out.', 'Zkrat: zdroj je propojený napřímo. Ten drát vyndej.') };
  if (circuit.parts.some((p) => p.burnt)) return { level: 'warn', text: t('Burnt parts stay burnt. Select one and press Delete, then fit a new one.', 'Spálená součástka už zůstane spálená. Vyber ji, stiskni Delete a dej tam novou.') };
  if ([...sim.led.values()].includes('hot') || sim.hotResistors.size > 0) return { level: 'warn', text: t('Something is running too hot. More resistance will save it.', 'Něco se moc hřeje. Zachrání to větší odpor.') };
  if (circuit.parts.length === 0) return { level: 'info', text: t('Every part and tool you have met so far. Build anything: nothing here is graded.', 'Všechny součástky a nástroje, které už znáš. Postav cokoli: nic se tu nehodnotí.') };
  return { level: 'info', text: t('Nothing here is graded. Your build is kept for your next visit.', 'Nic se tu nehodnotí. Tvoje zapojení tu zůstane na příště.') };
}

/** The sandbox as a challenge with no goals. */
export function sandboxDef(kit: SandboxKit, instrument: SandboxInstrument): ChallengeDef {
  return {
    id: 'sandbox',
    title: t('Breadboard Sandbox', 'Sandbox s nepájivým polem'),
    brief: t('A free bench with every part and instrument you have met so far. Try your own ideas: nothing is graded, and the board is kept for next time.', 'Volný pracovní stůl se všemi součástkami a přístroji, které už znáš. Zkoušej vlastní nápady: nic se nehodnotí a deska ti zůstane na příště.'),
    success: '',
    battery: { ...BATTERY },
    meter: instrument !== 'none',
    instrument: instrument === 'scope' || instrument === 'single' ? 'scope' : instrument === 'tracer' ? 'tracer' : undefined,
    tracer: instrument === 'tracer' ? { range: { ...SANDBOX_TRACER } } : undefined,
    scopeSingle: instrument === 'single',
    reversible: true,
    heatsink: kit.heatsink,
    toolbox: kit.toolbox,
    goals: [],
    knowledge: [],
    hint: sandboxHint,
  };
}

const KEY = 'embedded-path/sandbox';

export function loadSandbox(): SandboxSave | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SandboxSave;
    return data && Array.isArray(data.parts) && data.battery ? data : null;
  } catch {
    return null;
  }
}

export function saveSandbox(save: SandboxSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage may be unavailable; the build then lasts for this visit only.
  }
}

export function clearSandbox(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

// ---------------------------------------------------------------- project files

/** Every part kind there is: adding a kind to PartKind fails to compile until it is listed here. */
const PART_KINDS: Record<PartKind, true> = {
  resistor: true,
  led: true,
  rgb: true,
  relay: true,
  npn: true,
  pnp: true,
  fet: true,
  wire: true,
  switch: true,
  spdt: true,
  button: true,
  diode: true,
  zener: true,
  capacitor: true,
  inductor: true,
  timer: true,
  pot: true,
  ldr: true,
  lamp: true,
  reg: true,
  motor: true,
  transformer: true,
};
const LED_COLORS: readonly LedColor[] = ['red', 'yellow', 'green', 'blue'];
const INSTRUMENTS: readonly SandboxInstrument[] = ['none', 'meter', 'scope', 'single', 'tracer'];

/** What stays of the board between visits: the cable, what is burnt and the program in its memory. */
export const keptBoard = (b: McuBoard): McuBoard => ({ ...freshBoard(), usb: b.usb, dead: [...b.dead], ...(b.flash ? { flash: { ...b.flash } } : {}) });

/** The build as it goes into a project file: the circuit only, without what the simulation remembers. */
export function sandboxProject(save: SandboxSave): SandboxSave {
  return {
    battery: { ...save.battery },
    parts: save.parts.map((p) => {
      const { vC: _vC, gateV: _gateV, coilA: _coilA, timer: _timer, flips: _flips, flipAt: _flipAt, lastHighS: _h, lastLowS: _l, ...rest } = p;
      return rest;
    }),
    instrument: save.instrument,
    boards: save.boards ?? 1,
    ...(save.mcu ? { mcu: keptBoard(save.mcu) } : {}),
  };
}

/**
 * A sandbox build from a project file's data, every value checked. What this version does not know
 * (a part kind from a later version, say) is left out and counted in `skipped`. An instrument or an
 * AC source the player has not met yet is left on the shelf.
 */
export function readSandboxProject(data: unknown, kit: SandboxKit): { save: SandboxSave; skipped: Skipped } {
  const skipped = new Skipped();
  const d = isObj(data) ? data : {};
  const b = isObj(d.battery) ? d.battery : {};
  const hole = (v: unknown, fallback: string): string => (typeof v === 'string' && isHole(v) && !isSocket(v) ? v : fallback);
  const battery: Battery = {
    volts: num(b.volts) !== undefined && num(b.volts)! > 0 ? num(b.volts)! : BATTERY.volts,
    rInternal: num(b.rInternal) !== undefined && num(b.rInternal)! >= 0 ? num(b.rInternal)! : BATTERY.rInternal,
    plus: hole(b.plus, BATTERY.plus),
    minus: hole(b.minus, BATTERY.minus),
  };
  if (battery.plus === battery.minus) {
    battery.plus = BATTERY.plus;
    battery.minus = BATTERY.minus;
  }
  if (isObj(b.supply)) {
    if (kit.supply) {
      const v = num(b.volts);
      battery.volts = v !== undefined && v >= 0 ? stepSupplyVolts(v, 0) : 5;
      battery.rInternal = SUPPLY.cvOhms;
      const lim = num(b.supply.limitA);
      battery.supply = { limitA: lim !== undefined && lim > 0 ? stepSupplyLimit(lim, 0) : 0.1, on: b.supply.on === true };
    } else skipped.add('supply');
  }
  const ac = isObj(b.ac) && !battery.supply ? num(b.ac.hz) : undefined;
  if (ac && ac > 0) {
    if (kit.ac) battery.ac = { hz: ac, ...(isObj(b.ac) && b.ac.tunable === true && kit.gen ? { tunable: true } : {}) };
    else skipped.add('ac');
  }

  // The microcontroller board, when the player has met it; wires into its sockets make sense only with it.
  let mcu: McuBoard | undefined;
  if (isObj(d.mcu)) {
    if (kit.mcu) {
      const m = d.mcu;
      const flash = isObj(m.flash) ? { lang: oneOf(m.flash.lang, ['cpp', 'py'] as const), text: str(m.flash.text) } : {};
      mcu = { ...freshBoard(), usb: m.usb === true, dead: list(m.dead).filter((x): x is string => typeof x === 'string' && (x === 'board' || PINS.includes(x))), ...(flash.lang && flash.text ? { flash: { lang: flash.lang, text: flash.text } } : {}) };
    } else skipped.add('kind', 'UNO R4 WiFi');
  }

  const parts: Part[] = [];
  let maxCol = 0;
  for (const raw of list(d.parts)) {
    if (!isObj(raw)) continue;
    const kind = raw.kind;
    if (typeof kind !== 'string' || !Object.hasOwn(PART_KINDS, kind)) {
      skipped.add('kind', typeof kind === 'string' ? kind : undefined);
      continue;
    }
    const legs = list(raw.legs);
    const fits = (l: unknown): boolean => typeof l === 'string' && isHole(l) && (!isSocket(l) || (kind === 'wire' && Boolean(mcu)));
    if (legs.length !== 2 || !legs.every(fits) || legs[0] === legs[1]) {
      skipped.add('part', str(raw.label));
      continue;
    }
    const part: Part = { id: `p${parts.length + 1}`, kind: kind as PartKind, label: str(raw.label) ?? '?', legs: [legs[0] as string, legs[1] as string] };
    const setting = (key: string, value: unknown): void => {
      if (raw[key] === undefined) return;
      if (value === undefined) skipped.add('setting', `${part.label}.${key}`);
      else (part as unknown as Record<string, unknown>)[key] = value;
    };
    const positive = (v: unknown): number | undefined => (num(v) !== undefined && num(v)! > 0 ? num(v) : undefined);
    setting('ohms', positive(raw.ohms));
    setting('uf', positive(raw.uf));
    setting('turns', positive(raw.turns));
    setting('ratedV', positive(raw.ratedV));
    setting('pos', num(raw.pos) !== undefined ? Math.min(1, Math.max(0, num(raw.pos)!)) : undefined);
    setting('model', oneOf(raw.model, Object.keys(REG_MODELS) as (keyof typeof REG_MODELS)[]));
    setting('fet', oneOf(raw.fet, Object.keys(FET_MODELS) as (keyof typeof FET_MODELS)[]));
    setting('light', oneOf(raw.light, LIGHT_LEVELS));
    setting('ledColor', oneOf(raw.ledColor, LED_COLORS));
    setting('unmarked', str(raw.unmarked));
    setting('color', str(raw.color));
    for (const flag of ['heatsink', 'smd', 'burnt', 'broken', 'closed', 'film'] as const) setting(flag, typeof raw[flag] === 'boolean' ? raw[flag] : undefined);
    // A part that needs a value and has none would not work: leave it out.
    if ((part.kind === 'resistor' && part.ohms === undefined && !part.unmarked) || (part.kind === 'capacitor' && part.uf === undefined)) {
      skipped.add('part', part.label);
      continue;
    }
    parts.push(part);
    for (const l of part.legs) maxCol = Math.max(maxCol, parseHole(l)?.col ?? 0);
  }
  const boards = Math.min(MAX_BOARDS, Math.max(1, Math.round(num(d.boards) ?? 1), Math.ceil(maxCol / COLS)));
  const wanted = oneOf(d.instrument, INSTRUMENTS) ?? 'none';
  const instrument = kit.instruments.includes(wanted) ? wanted : 'none';
  if (wanted !== instrument) skipped.add('instrument', wanted);
  return { save: { battery, parts, instrument, boards, ...(mcu ? { mcu } : {}) }, skipped };
}
