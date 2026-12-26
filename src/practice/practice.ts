/**
 * Sandbox challenges: exercises for practice by repetition in the four sandboxes (Breadboard
 * Sandbox, PCB Maker, Cabinet, PLC Workshop). They live apart from the hexes: none is needed to progress, and
 * each opens by itself once its sandbox holds everything it needs, so they open slowly as the
 * hexes hand out new parts and tools. Codes: SBX-BB-01, SBX-PCB-01, SBX-CAB-01, SBX-PLC-01.
 */

import { t } from '../i18n';
import type { ChallengeDef } from '../challenge/challenges';
import { encounteredChallenges, sandboxKit, toolKey, type SandboxInstrument } from '../challenge/sandbox';
import { PCB_MAKER_GATE, makerKit } from '../pcb/pcbMaker';
import type { PcbChallengeDef } from '../pcb/pcbChallenges';
import { cabinetSandboxBin } from '../cabinet/sandbox';
import type { CabinetChallengeDef } from '../cabinet/rlyChallenges';
import { BB_NEEDS, BB_PRACTICE } from './bbPractice';
import { PCB_PRACTICE } from './pcbPractice';
import { CAB_PRACTICE } from './cabPractice';
import { PLC_PRACTICE, type PlcPracticeDef } from './plcPractice';

export type SandboxKind = 'bb' | 'pcb' | 'cab' | 'plc';
export const SANDBOX_KINDS: SandboxKind[] = ['bb', 'pcb', 'cab', 'plc'];

export const SANDBOX_NAMES: Record<SandboxKind, string> = {
  bb: t('Breadboard Sandbox', 'Sandbox s nepájivým polem'),
  pcb: t('PCB Maker', 'Návrhář DPS'),
  cab: t('Cabinet', 'Rozvodnice'),
  plc: t('PLC Workshop', 'Dílna PLC'),
};

export type PracticeDef =
  | { kind: 'bb'; def: ChallengeDef }
  | { kind: 'pcb'; def: PcbChallengeDef }
  | { kind: 'cab'; def: CabinetChallengeDef }
  | { kind: 'plc'; def: PlcPracticeDef };

export const PRACTICE: Record<SandboxKind, PracticeDef[]> = {
  bb: BB_PRACTICE.map((def) => ({ kind: 'bb', def })),
  pcb: PCB_PRACTICE.map((def) => ({ kind: 'pcb', def })),
  cab: CAB_PRACTICE.map((def) => ({ kind: 'cab', def })),
  plc: PLC_PRACTICE.map((def) => ({ kind: 'plc', def })),
};

const ALL: PracticeDef[] = SANDBOX_KINDS.flatMap((k) => PRACTICE[k]);
export const practiceById = (id: string): PracticeDef | undefined => ALL.find((p) => p.def.id === id);

/** SBX-BB-07 from sbx-bb-07. */
export const practiceCode = (id: string): string => id.toUpperCase();

/** Progress, as the store keeps it. */
export interface Progress {
  isCompleted(id: string): boolean;
  isMastered(hexId: string): boolean;
}

/** The instrument a breadboard challenge puts on the desk, as the sandbox kit names it. */
function instrumentOf(def: ChallengeDef): SandboxInstrument {
  if (!def.meter) return 'none';
  if (def.instrument === 'scope') return def.scopeSingle ? 'single' : 'scope';
  return def.instrument === 'tracer' ? 'tracer' : 'meter';
}

/** Ids of the sandbox challenges open now: their sandbox is open and holds all they need. */
export function unlockedPractice(p: Progress): Set<string> {
  const open = new Set<string>();
  // Breadboard Sandbox: the lessons it repeats met; every part, the instrument and the source in the kit.
  const met = encounteredChallenges(p.isCompleted, p.isMastered);
  if (met.length) {
    const kit = sandboxKit(met);
    const tools = new Set(kit.toolbox.map(toolKey));
    const seen = new Set(met);
    for (const { def } of PRACTICE.bb) {
      const d = def as ChallengeDef;
      const ok = (BB_NEEDS[d.id] ?? []).every((c) => seen.has(c)) && d.toolbox.every((x) => tools.has(toolKey(x))) && kit.instruments.includes(instrumentOf(d)) && (!d.battery.ac || kit.ac) && (!d.battery.supply || Boolean(kit.supply)) && (!d.battery.ac?.tunable || kit.gen) && (!d.heatsink || kit.heatsink);
      if (ok) open.add(d.id);
    }
  }
  // PCB Maker: every footprint in the library, every tool open.
  if (p.isMastered(PCB_MAKER_GATE)) {
    const kit = makerKit(p.isCompleted, p.isMastered);
    const fps = new Set(kit.library.map((l) => l.fp));
    for (const { def } of PRACTICE.pcb) {
      const d = def as PcbChallengeDef;
      const tl = d.tools;
      const ok =
        d.footprints.every((f) => fps.has(f.fp)) &&
        tl.layers.every((l) => kit.tools.layers.includes(l)) &&
        (!tl.vias || kit.tools.vias) &&
        (!tl.zones || kit.tools.zones) &&
        (!tl.thermal || kit.tools.thermal) &&
        (!tl.widths || kit.tools.widths) &&
        (!tl.grids || kit.tools.grids) &&
        (!tl.boardSetup || kit.tools.boardSetup);
      if (ok) open.add(d.id);
    }
  }
  // Cabinet: every part of its bin met in a cabinet challenge.
  const bin = new Set(cabinetSandboxBin(p.isCompleted));
  if (bin.size) for (const { def } of PRACTICE.cab) if ((def as CabinetChallengeDef).bin.every((x) => bin.has(x))) open.add(def.id);
  // PLC Workshop: the levels it leans on finished.
  for (const { def } of PRACTICE.plc) if ((def as PlcPracticeDef).after.every((c) => p.isCompleted(c))) open.add(def.id);
  return open;
}

/** Sandbox challenges open now that were not in `before`, in list order. */
export function newlyUnlocked(before: ReadonlySet<string>, p: Progress): PracticeDef[] {
  const now = unlockedPractice(p);
  return ALL.filter((x) => now.has(x.def.id) && !before.has(x.def.id));
}

/** The next open sandbox challenge after this one that is not done yet (wrapping round), or null. */
export function nextPractice(id: string, p: Progress): PracticeDef | null {
  const x = practiceById(id);
  if (!x) return null;
  const list = PRACTICE[x.kind];
  const open = unlockedPractice(p);
  const at = list.findIndex((y) => y.def.id === id);
  for (let k = 1; k < list.length; k++) {
    const y = list[(at + k) % list.length];
    if (open.has(y.def.id) && !p.isCompleted(y.def.id)) return y;
  }
  return null;
}

/** Number and code shown on the challenge card: "Challenge 7 of 50 · SBX-BB-07". */
export function practiceKicker(id: string): string {
  const x = practiceById(id);
  const list = x ? PRACTICE[x.kind] : [];
  const n = list.findIndex((y) => y.def.id === id) + 1;
  return `${t(`Sandbox challenge ${n} of ${list.length}`, `Výzva sandboxu ${n} z ${list.length}`)} · ${practiceCode(id)}`;
}

