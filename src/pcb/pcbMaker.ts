/**
 * The PCB Maker: a free board editor, opened by mastering First Lines. The board starts empty;
 * Place part (A) opens a library of every footprint met in the PCB challenges so far, and the
 * player lays out whatever they like with every tool unlocked so far. It grows with the PCB world:
 * each PCB challenge finished adds its parts, each hex its tools. Nothing is graded.
 *
 * There is no schematic behind it, so no netlist: copper that touches is one net, and DRC checks
 * the gaps between pieces of copper that do not.
 */

import { HEXES } from '../map/hexes';
import { FOOTPRINTS } from './footprints';
import type { Board } from './model';
import { PCB_CHALLENGES, type PcbTools } from './pcbChallenges';

/** The hex whose mastery opens the PCB Maker. */
export const PCB_MAKER_GATE = 'first-lines';

/** One entry of the parts library: a footprint, with the value it was met with. */
export interface LibraryPart {
  fp: string;
  /** "470 Ω", "red", "NE555": the values it came with, first one used for a new part. */
  values: string[];
}

export interface MakerKit {
  library: LibraryPart[];
  tools: PcbTools;
}

/** What the maker has, from the player's progress: a PCB challenge counts once completed, or when its hex is mastered. */
export function makerKit(isCompleted: (id: string) => boolean, isMastered: (hexId: string) => boolean): MakerKit {
  const done = (id: string): boolean => isCompleted(id) || HEXES.some((h) => h.challenges.includes(id) && isMastered(h.id));
  const parts = new Map<string, string[]>();
  for (const hex of HEXES) {
    for (const id of hex.challenges) {
      const def = PCB_CHALLENGES[id];
      if (!def || !done(id)) continue;
      for (const f of def.footprints) {
        const vs = parts.get(f.fp) ?? [];
        if (!vs.includes(f.value)) vs.push(f.value);
        parts.set(f.fp, vs);
      }
    }
  }
  // In the order the footprints are defined: passives, then connectors and semiconductors.
  const order = Object.keys(FOOTPRINTS);
  const library = [...parts.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([fp, values]) => ({ fp, values }));
  const tools: PcbTools = {
    layers: done('fln-sides') ? ['F', 'B'] : ['F'],
    vias: done('fln-sides'),
    move: true,
    // Zones need a net to pour, and the maker has no schematic to name one yet.
    zones: false,
    widths: done('lay-wide'),
    grids: done('lay-blink'),
  };
  return { library, tools };
}

export function emptyBoard(w = 40, h = 30): Board {
  return { w, h, footprints: [], tracks: [], vias: [], zones: [] };
}

/** The maker's board as saved between visits. */
export interface MakerSave {
  board: Board;
}

const KEY = 'embedded-path/pcb-maker2';
/** The first PCB Maker kept a circuit and its board here; it is simply forgotten. */
const OLD_KEY = 'embedded-path/pcb-maker';

export function loadMaker(): MakerSave | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as MakerSave) : null;
  } catch {
    return null;
  }
}

export function saveMaker(save: MakerSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage full or blocked: the board just is not kept.
  }
}

export function clearMaker(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(OLD_KEY);
  } catch {
    // Nothing to do.
  }
}

/** Board sizes the maker allows, mm. */
export const MAKER_SIZE = { min: 10, max: 100, step: 5 } as const;
