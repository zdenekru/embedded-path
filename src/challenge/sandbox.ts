/**
 * The sandbox: a free breadboard with every part and instrument the player has met so far.
 * Nothing is graded; the build is kept between visits.
 */

import type { Battery, Part } from '../circuit/types';
import { HEXES } from '../map/hexes';
import { t } from '../i18n';
import { BATTERY, CHALLENGES, type ChallengeDef, type GoalCtx, type Hint, type ToolItem } from './challenges';

export type SandboxInstrument = 'none' | 'meter' | 'scope' | 'single' | 'tracer';

/** What the player has unlocked for the sandbox. */
export interface SandboxKit {
  toolbox: ToolItem[];
  /** Instruments met so far; 'none' is always there. */
  instruments: SandboxInstrument[];
  /** The AC source has been met (Rectifiers). */
  ac: boolean;
  /** A heatsink for regulators has been met (Regulators: Heat). */
  heatsink?: boolean;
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
}

/** Challenges the player has met: completed ones, and every challenge of a mastered hex. */
export function encounteredChallenges(isCompleted: (id: string) => boolean, isMastered: (hexId: string) => boolean): string[] {
  const ids = new Set<string>();
  for (const hex of HEXES) for (const id of hex.challenges) if (isCompleted(id) || isMastered(hex.id)) ids.add(id);
  return [...ids].filter((id) => CHALLENGES[id]);
}

const KIND_ORDER: ToolItem['kind'][] = ['resistor', 'led', 'rgb', 'diode', 'zener', 'capacitor', 'inductor', 'pot', 'ldr', 'lamp', 'reg', 'switch', 'spdt', 'button', 'relay', 'npn', 'timer'];
const LED_ORDER = ['red', 'yellow', 'green', 'blue'];

function toolKey(t: ToolItem): string {
  if (t.kind === 'resistor') return `resistor:${t.ohms}`;
  if (t.kind === 'pot') return `pot:${t.ohms}`;
  if (t.kind === 'reg') return `reg:${t.model}`;
  if (t.kind === 'led') return `led:${t.ledColor ?? 'red'}`;
  if (t.kind === 'capacitor') return `capacitor:${t.uf}:${t.ratedV ?? 25}`;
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
      return p.uf ? { kind: 'capacitor', uf: p.uf, ...(p.ratedV ? { ratedV: p.ratedV } : {}) } : null;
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
  return 0;
}

/** Every part and instrument from the given challenges, each once, in a tidy order. */
export function sandboxKit(challengeIds: string[]): SandboxKit {
  const tools = new Map<string, ToolItem>();
  const instruments = new Set<SandboxInstrument>(['none']);
  let ac = false;
  let heatsink = false;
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
    if (def.heatsink) heatsink = true;
  }
  const toolbox = [...tools.values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || sortValue(a) - sortValue(b));
  const order: SandboxInstrument[] = ['none', 'meter', 'scope', 'single', 'tracer'];
  return { toolbox, instruments: order.filter((i) => instruments.has(i)), ac, heatsink, from: defs.length };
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
    title: t('Breadboard Sandbox', 'Pískoviště s nepájivým polem'),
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
