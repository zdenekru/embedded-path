/**
 * The PCB Maker: a free board editor, opened by mastering First Lines. The player picks a circuit
 * they have already laid out in a PCB challenge, gets its footprints beside an empty board of the
 * size they like, and lays it out with every tool unlocked so far. It grows with the PCB world:
 * each PCB challenge finished adds its circuit, each hex its tools. Nothing is graded.
 */

import { HEXES } from '../map/hexes';
import { courtyard, RULES, snap, type Board, type Footprint, type Netlist } from './model';
import { PCB_CHALLENGES, type PcbChallengeDef, type PcbTools } from './pcbChallenges';

/** The hex whose mastery opens the PCB Maker. */
export const PCB_MAKER_GATE = 'first-lines';

/** A circuit the maker can lay out: a challenge's netlist and parts, without its goals. */
export interface MakerCircuit {
  /** The challenge it comes from. */
  id: string;
  title: string;
  footprints: Footprint[];
  netlist: Netlist;
  currents?: Record<string, number>;
  /** The board size the challenge used: the maker starts there. */
  board: { w: number; h: number };
}

export interface MakerKit {
  circuits: MakerCircuit[];
  tools: PcbTools;
}

/** What the maker has, from the player's progress: a PCB challenge counts once completed, or when its hex is mastered. */
export function makerKit(isCompleted: (id: string) => boolean, isMastered: (hexId: string) => boolean): MakerKit {
  const done = (id: string): boolean => isCompleted(id) || HEXES.some((h) => h.challenges.includes(id) && isMastered(h.id));
  const seen = new Set<string>();
  const circuits: MakerCircuit[] = [];
  for (const hex of HEXES) {
    for (const id of hex.challenges) {
      const def = PCB_CHALLENGES[id];
      if (!def || !done(id)) continue;
      // The same circuit on the same parts comes up in several challenges: offer it once.
      const key = circuitKey(def);
      if (seen.has(key)) continue;
      seen.add(key);
      circuits.push({ id, title: def.title, footprints: def.footprints.map((f) => ({ ...f })), netlist: def.netlist, currents: def.currents, board: { ...def.board } });
    }
  }
  const tools: PcbTools = {
    layers: done('fln-sides') ? ['F', 'B'] : ['F'],
    vias: done('fln-sides'),
    move: true,
    zones: done('zon-pour'),
    thermal: done('thr-solid'),
    widths: done('lay-wide'),
  };
  return { circuits, tools };
}

function circuitKey(def: PcbChallengeDef): string {
  const parts = def.footprints.map((f) => `${f.ref}:${f.fp}`).sort().join(',');
  const nets = Object.entries(def.netlist)
    .map(([n, pads]) => `${n}=${[...pads].sort().join('+')}`)
    .sort()
    .join(';');
  return `${parts}|${nets}`;
}

/**
 * A fresh board for a circuit: every footprint unturned, in columns to the left of the board,
 * the way KiCad drops them after reading the netlist.
 */
export function heapBoard(c: MakerCircuit, w = c.board.w, h = c.board.h): Board {
  const fps = c.footprints.map((f) => ({ ...f, rot: 0 }));
  const gap = 1.27;
  let colRight = -2.54;
  let colWidth = 0;
  let y = 0;
  for (const f of fps) {
    const c0 = courtyard(f);
    if (y > 0 && y + 2 * c0.hh > Math.max(h, 20)) {
      colRight -= colWidth + gap * 2;
      colWidth = 0;
      y = 0;
    }
    f.x = snap(colRight - c0.hw, RULES.grid);
    f.y = snap(y + c0.hh, RULES.grid);
    // Snapping may pull it back towards the board or the part above: step on until clear.
    while (f.x + c0.hw > colRight + 1e-6) f.x -= RULES.grid;
    while (f.y - c0.hh < y - 1e-6) f.y += RULES.grid;
    colWidth = Math.max(colWidth, colRight - (f.x - c0.hw));
    y = f.y + c0.hh + gap;
  }
  return { w, h, footprints: fps, tracks: [], vias: [], zones: [] };
}

/** The maker's board as saved between visits. */
export interface MakerSave {
  circuit: string;
  board: Board;
}

const KEY = 'embedded-path/pcb-maker';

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
  } catch {
    // Nothing to do.
  }
}

/** Board sizes the maker allows, mm. */
export const MAKER_SIZE = { min: 10, max: 100, step: 5 } as const;
