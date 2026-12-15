/**
 * The PCB Maker: KiCad in small, opened by mastering First Lines. A schematic on the left (place
 * symbols from a library of every part met in the PCB challenges so far, wire them, add power
 * symbols) and the board on the right, which follows it: each symbol's footprint waits beside the
 * board, the wires become its ratsnest. It grows with the PCB world: each PCB challenge finished
 * adds its parts, each hex its tools. Nothing is graded.
 */

import { HEXES } from '../map/hexes';
import { FOOTPRINTS } from './footprints';
import { RULES, type Board, type Footprint, type Layer, type Pt, type Track, type Via, type Zone } from './model';
import { emptySchematic, POWER_NETS, SYMBOLS, type Schematic, type SchPower, type SchSymbol, type SchWire } from './schematic';
import { isObj, list, num, oneOf, Skipped, str } from '../state/projectFile';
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
    zones: done('zon-pour'),
    thermal: done('thr-solid'),
    widths: done('lay-wide'),
    grids: done('lay-blink'),
    boardSetup: done('az-edge'),
  };
  return { library, tools };
}

export function emptyBoard(w = 40, h = 30): Board {
  return { w, h, footprints: [], tracks: [], vias: [], zones: [] };
}

/** The maker's board as saved between visits. */
export interface MakerSave {
  sch: Schematic;
  board: Board;
}

export function emptyMaker(): MakerSave {
  return { sch: emptySchematic(), board: emptyBoard() };
}

const KEY = 'embedded-path/pcb-maker3';
/** Earlier PCB Makers kept their boards here (without a schematic); they are simply forgotten. */
const OLD_KEYS = ['embedded-path/pcb-maker', 'embedded-path/pcb-maker2'];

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
    for (const k of [KEY, ...OLD_KEYS]) localStorage.removeItem(k);
  } catch {
    // Nothing to do.
  }
}

/** Board sizes the maker allows, mm. */
export const MAKER_SIZE = { min: 10, max: 100, step: 5 } as const;

// ---------------------------------------------------------------- project files

const LAYERS: readonly Layer[] = ['F', 'B'];

/** The design as it goes into a project file. */
export function makerProject(save: MakerSave): MakerSave {
  return JSON.parse(JSON.stringify(save)) as MakerSave;
}

/**
 * A PCB Maker design from a project file's data, every value checked. Footprints this version does
 * not know (from a later version of the game, say), and anything else it cannot read, are left out
 * and counted in `skipped`.
 */
export function readMakerProject(data: unknown): { save: MakerSave; skipped: Skipped } {
  const skipped = new Skipped();
  const d = isObj(data) ? data : {};
  const known = (fp: unknown): fp is string => typeof fp === 'string' && Object.hasOwn(FOOTPRINTS, fp) && Object.hasOwn(SYMBOLS, fp);
  const pt = (v: unknown): Pt | undefined => (isObj(v) && num(v.x) !== undefined && num(v.y) !== undefined ? { x: num(v.x)!, y: num(v.y)! } : undefined);
  const rot = (v: unknown): number => (((Math.round((num(v) ?? 0) / 90) * 90) % 360) + 360) % 360;
  const ids = new Set<string>();
  /** Ids must be unique: a clash gets a fresh one. */
  const id = (v: unknown, prefix: string): string => {
    let out = str(v) ?? '';
    for (let n = ids.size + 1; !out || ids.has(out); n++) out = `${prefix}${n}`;
    ids.add(out);
    return out;
  };

  const sch = isObj(d.sch) ? d.sch : {};
  const refs = new Set<string>();
  const symbols: SchSymbol[] = [];
  for (const raw of list(sch.symbols)) {
    if (!isObj(raw)) continue;
    const ref = str(raw.ref);
    if (!known(raw.fp)) {
      skipped.add('footprint', str(raw.fp));
      continue;
    }
    if (!ref || refs.has(ref) || num(raw.x) === undefined || num(raw.y) === undefined) {
      skipped.add('symbol', ref);
      continue;
    }
    refs.add(ref);
    symbols.push({ ref, fp: raw.fp, value: str(raw.value) ?? '', x: num(raw.x)!, y: num(raw.y)!, rot: rot(raw.rot) });
  }
  const wires: SchWire[] = [];
  for (const raw of list(sch.wires)) {
    const a = isObj(raw) ? pt(raw.a) : undefined;
    const b = isObj(raw) ? pt(raw.b) : undefined;
    if (a && b) wires.push({ id: id((raw as Record<string, unknown>).id, 'w'), a, b });
    else skipped.add('drawing');
  }
  const power: SchPower[] = [];
  for (const raw of list(sch.power)) {
    if (!isObj(raw)) continue;
    const net = oneOf(raw.net, POWER_NETS);
    if (!net || num(raw.x) === undefined || num(raw.y) === undefined) {
      skipped.add('power', str(raw.net));
      continue;
    }
    power.push({ id: id(raw.id, 'pw'), net, x: num(raw.x)!, y: num(raw.y)! });
  }

  const board = readBoard(isObj(d.board) ? d.board : {}, refs, skipped, pt, rot, id, true);
  return { save: { sch: { symbols, wires, power }, board }, skipped };
}

function readBoard(
  b: Record<string, unknown>,
  refs: Set<string>,
  skipped: Skipped,
  pt: (v: unknown) => Pt | undefined,
  rot: (v: unknown) => number,
  id: (v: unknown, prefix: string) => string,
  top: boolean,
): Board {
  const size = (v: unknown, fallback: number): number => {
    const n = num(v);
    if (n === undefined) return fallback;
    return Math.min(MAKER_SIZE.max, Math.max(MAKER_SIZE.min, Math.round(n / MAKER_SIZE.step) * MAKER_SIZE.step));
  };
  const footprints: Footprint[] = [];
  for (const raw of list(b.footprints)) {
    if (!isObj(raw)) continue;
    const ref = str(raw.ref);
    // A footprint follows its symbol: one whose symbol was left out goes too (already counted).
    if (typeof raw.fp !== 'string' || !Object.hasOwn(FOOTPRINTS, raw.fp) || !ref || !refs.has(ref) || footprints.some((f) => f.ref === ref)) continue;
    const at = pt(raw);
    if (!at) continue;
    footprints.push({ ref, fp: raw.fp, value: str(raw.value) ?? '', x: at.x, y: at.y, rot: rot(raw.rot) });
  }
  const width = (v: unknown, fallback: number): number => (num(v) !== undefined && num(v)! > 0 ? num(v)! : fallback);
  const tracks: Track[] = [];
  for (const raw of list(b.tracks)) {
    const r = isObj(raw) ? raw : {};
    const layer = oneOf(r.layer, LAYERS);
    const a = pt(r.a);
    const e = pt(r.b);
    if (layer && a && e) tracks.push({ id: id(r.id, 't'), layer, a, b: e, width: width(r.width, RULES.trackWidth) });
    else if (top) skipped.add('copper');
  }
  const vias: Via[] = [];
  for (const raw of list(b.vias)) {
    const r = isObj(raw) ? raw : {};
    const at = pt(r.at);
    if (at) vias.push({ id: id(r.id, 'v'), at, size: width(r.size, RULES.viaSize), drill: width(r.drill, RULES.viaDrill) });
    else if (top) skipped.add('copper');
  }
  const zones: Zone[] = [];
  for (const raw of list(b.zones)) {
    const r = isObj(raw) ? raw : {};
    const layer = oneOf(r.layer, LAYERS);
    const outline = list(r.outline).map(pt);
    const net = str(r.net);
    if (layer && net && outline.length >= 3 && outline.every(Boolean)) zones.push({ id: id(r.id, 'z'), layer, net, outline: outline as Pt[], connect: oneOf(r.connect, ['thermal', 'solid'] as const) ?? 'thermal' });
    else if (top) skipped.add('copper');
  }
  const board: Board = { w: size(b.w, 40), h: size(b.h, 30), footprints, tracks, vias, zones };
  const edge = num(b.edgeClearance);
  if (edge !== undefined && edge >= 0) board.edgeClearance = edge;
  // Zones refilled by hand keep the board as it was at the last refill.
  if (top && isObj(b.fill)) {
    const { fill: _fill, ...snapshot } = readBoard(b.fill, refs, skipped, pt, rot, (v, p) => str(v) ?? `${p}0`, false);
    board.fill = snapshot;
  }
  return board;
}
