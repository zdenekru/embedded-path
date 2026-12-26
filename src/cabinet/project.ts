/**
 * Cabinet project files: the Cabinet sandbox's build saved to the player's disk and opened again,
 * in any language and any later version (see src/state/projectFile.ts for the rules).
 *
 * The data holds what the player built, never the setup: the feed, the terminal strips and the
 * things outside come from the sandbox (`setup` names which one, for when there are several).
 * Part types, wire colours and terminal names are the game's own words and never change meaning;
 * a new part type only adds to PART_TYPES. Positions are checked again on reading, so a part that
 * has grown wider since a file was saved slides aside instead of overlapping (settleParts).
 */

import { parse, toText } from '../plc/ladder';
import type { Plant } from '../plc/plants';
import { fbdText, parseFbd } from '../plc/fbd';
import type { PlcLang } from '../plc/plcChallenges';
import { isObj, list, num, oneOf, Skipped, str } from '../state/projectFile';
import { refitStrips, settleParts, type CabinetState, type Device, type Wire, type WireBend } from './model';
import { COLORS, PARTS, SIZES, isJumper, type PartType, type WireColor } from './parts';

/** Every part type there is: a new PartType fails to compile until it is listed here. */
const PART_TYPES: Record<PartType, true> = {
  olr: true,
  tmr: true,
  srel: true,
  term: true,
  termN: true,
  termPE: true,
  term4: true,
  termN4: true,
  termPE4: true,
  jumper: true,
  mcb3: true,
  mcb1: true,
  mcb1c: true,
  mcb3n: true,
  mcb1d: true,
  rcd: true,
  mpcb: true,
  km: true,
  relay: true,
  relay24: true,
  sel: true,
  start: true,
  stop: true,
  lamp: true,
  lampRed: true,
  psu: true,
  patron: true,
  esw: true,
};
const WIRE_COLORS: readonly WireColor[] = COLORS.map((c) => c.id);

export interface CabinetProject {
  /** Which sandbox setup it was built in. */
  setup: string;
  /** poles: a comb bridge's; set: a motor breaker's dial. */
  parts: { id: string; type: PartType; name: string; rail: number; x: number; locked: boolean; poles?: number; set?: number }[];
  wires: { num: number; a: string; b: string; color: WireColor; cs: number; sch?: WireBend }[];
  /** The next wire marker number. */
  next: number;
  schPos: Record<string, { x: number; y: number }>;
  schRot: Record<string, number>;
  /** The PLC's machine outside (its id), where one stands there in place of the heater, pump and float. */
  machine?: string;
  /** The PLC's language and its program as text. */
  plc?: { lang: string; program: string };
}

/** The PLC side of a project file: the machine and the language only if the player knows them; a ladder is read element by element. */
export function projectPlc(data: unknown, machines: readonly Plant[], langs: readonly PlcLang[]): { machine: Plant | null; lang: PlcLang | null; program?: string; skipped: number } {
  const d = isObj(data) ? data : {};
  const machine = machines.find((p) => p.id === d.machine) ?? null;
  const plc = isObj(d.plc) ? d.plc : {};
  const lang = langs.find((l) => l === plc.lang) ?? null;
  const text = str(plc.program);
  if (!lang || text === undefined) return { machine, lang, skipped: 0 };
  if (lang === 'st') return { machine, lang, program: text, skipped: 0 };
  if (lang === 'fbd') {
    const got = parseFbd(text);
    return { machine, lang, program: fbdText(got.blocks), skipped: got.skipped };
  }
  const got = parse(text);
  return { machine, lang, program: toText(got.prog), skipped: got.skipped };
}

/** The build as it goes into a project file: parts, wires and the schematic, nothing the simulation remembers. */
export function cabinetProject(setupId: string, st: CabinetState): CabinetProject {
  return {
    setup: setupId,
    parts: st.devs.filter((d) => !d.fixed).map((d) => ({ id: d.id, type: d.type, name: d.name, rail: d.rail, x: d.x, locked: d.locked, ...(d.poles ? { poles: d.poles } : {}), ...(d.set !== undefined ? { set: d.set } : {}) })),
    wires: st.wires.map((w) => ({ num: w.num, a: w.a, b: w.b, color: w.color, cs: w.cs, ...(w.sch ? { sch: { ...w.sch } } : {}) })),
    next: st.next,
    schPos: structuredClone(st.schPos),
    schRot: { ...(st.schRot ?? {}) },
  };
}

/**
 * Read a project file's data into a cabinet built from `fresh` (the sandbox's empty cabinet), every
 * value checked. Unknown part types, parts not met yet (not in `bin`), wires to terminals that do
 * not exist and parts with no room left are left out and counted in `skipped`.
 */
export function readCabinetProject(data: unknown, fresh: CabinetState, bin: readonly PartType[], rails: number): { st: CabinetState; skipped: Skipped } {
  const skipped = new Skipped();
  const d = isObj(data) ? data : {};
  const st = fresh;
  const fixedIds = new Set(st.devs.map((x) => x.id));
  // Ids in the file become fresh ones, so nothing can clash with the setup's terminals.
  const idMap = new Map<string, string>();
  for (const raw of list(d.parts)) {
    if (!isObj(raw)) continue;
    const type = raw.type;
    if (typeof type !== 'string' || !Object.hasOwn(PART_TYPES, type)) {
      skipped.add('kind', typeof type === 'string' ? type : undefined);
      continue;
    }
    const pt = type as PartType;
    const name = str(raw.name) ?? '?';
    if (!bin.includes(pt)) {
      skipped.add('unmet', name);
      continue;
    }
    const rail = num(raw.rail);
    const x = num(raw.x);
    const oldId = str(raw.id);
    if (rail === undefined || x === undefined || !oldId || fixedIds.has(oldId) || idMap.has(oldId)) {
      skipped.add('part', name);
      continue;
    }
    const dev: Device = { id: `d${++st.seq}`, type: pt, name, rail: Math.round(rail), x, locked: raw.locked === true, st: {} };
    // A comb bridge's poles are checked with its place (settleParts): a bad count takes it off.
    if (isJumper(pt)) dev.poles = num(raw.poles) ?? 0;
    // A motor breaker's dial: kept within its range, else back to the top of it.
    const adj = PARTS[pt].adjust;
    if (adj) {
      const v = num(raw.set);
      dev.set = v !== undefined && v >= adj[0] && v <= adj[1] ? Math.round(v * 10) / 10 : adj[1];
    }
    st.devs.push(dev);
    idMap.set(oldId, dev.id);
  }
  const room = settleParts(st, rails);
  for (const n of room.removed) skipped.add('room', n);
  for (const n of room.moved) skipped.add('moved', n);

  const devById = new Map(st.devs.map((x) => [x.id, x]));
  const terminal = (key: unknown): string | null => {
    if (typeof key !== 'string') return null;
    const i = key.indexOf('.');
    if (i < 0) return null;
    const id = fixedIds.has(key.slice(0, i)) ? key.slice(0, i) : idMap.get(key.slice(0, i));
    const dev = id ? devById.get(id) : undefined;
    const term = key.slice(i + 1);
    if (!dev || ![...PARTS[dev.type].top, ...PARTS[dev.type].bot].includes(term)) return null;
    return `${dev.id}.${term}`;
  };
  let maxNum = 0;
  const nums = new Set<number>();
  for (const raw of list(d.wires)) {
    if (!isObj(raw)) continue;
    const a = terminal(raw.a);
    const b = terminal(raw.b);
    const color = oneOf(raw.color, WIRE_COLORS);
    const cs = num(raw.cs);
    const n = num(raw.num);
    if (!a || !b || a === b || !color || cs === undefined || !SIZES.some((s) => s.mm === cs)) {
      skipped.add('wire', n !== undefined ? String(n).padStart(2, '0') : undefined);
      continue;
    }
    const wnum = n !== undefined && Number.isInteger(n) && n > 0 && !nums.has(n) ? n : 0;
    const w: Wire = { id: `w${++st.seq}`, num: wnum, a, b, color, cs };
    if (isObj(raw.sch)) {
      const by = num(raw.sch.by);
      const bx = num(raw.sch.bx);
      if (by !== undefined || bx !== undefined) w.sch = { ...(by !== undefined ? { by } : {}), ...(bx !== undefined ? { bx } : {}) };
    }
    if (wnum) nums.add(wnum);
    maxNum = Math.max(maxNum, wnum);
    st.wires.push(w);
  }
  refitStrips(st);
  // Markers: the cores from outside are numbered first; wires keep their numbers where they can.
  const coreMax = Math.max(0, ...st.cores.map((c) => c.num));
  let next = Math.max(coreMax, maxNum) + 1;
  for (const w of st.wires) if (!w.num || st.cores.some((c) => c.num === w.num)) w.num = next++;
  st.next = Math.max(next, Math.round(num(d.next) ?? 0));

  // The schematic: positions and turns of the symbols that are still there.
  const pieceOk = (key: string): string | null => {
    const i = key.indexOf(':');
    const id = i < 0 ? null : fixedIds.has(key.slice(0, i)) ? key.slice(0, i) : idMap.get(key.slice(0, i));
    return id && devById.has(id) ? `${id}${key.slice(i)}` : null;
  };
  if (isObj(d.schPos)) {
    for (const [k, v] of Object.entries(d.schPos)) {
      const key = pieceOk(k);
      if (key && isObj(v) && num(v.x) !== undefined && num(v.y) !== undefined) st.schPos[key] = { x: num(v.x)!, y: num(v.y)! };
    }
  }
  st.schRot = {};
  if (isObj(d.schRot)) {
    for (const [k, v] of Object.entries(d.schRot)) {
      const key = pieceOk(k);
      const q = num(v);
      if (key && q !== undefined && Number.isInteger(q)) st.schRot[key] = ((q % 4) + 4) % 4;
    }
  }
  return { st, skipped };
}
