import { FOOTPRINTS, type FootprintDef, type PadDef } from './footprints';
import { dist, gap, pointBox, type Box, type Pt, type Shape } from './geom';
import { fillZones, islandTouches, ZONE_RULES, type Thermal, type ZoneFill } from './zones';
import { csPlural, t } from '../i18n';

export type { Box, Pt } from './geom';

/**
 * A two-layer printed circuit board, KiCad style, in millimetres: the board's outline (Edge.Cuts)
 * from (0, 0) to (w, h), footprints with their pads, copper tracks on the top (F.Cu) or bottom
 * (B.Cu), and vias joining the two. Everything here is pure: the editor and the tests share it.
 */

export type Layer = 'F' | 'B';
export const LAYER_NAMES: Record<Layer, string> = { F: 'F.Cu', B: 'B.Cu' };


export interface Footprint {
  /** Reference designator: R1, D1, J1. */
  ref: string;
  fp: string;
  /** What it is: "470 Ω", "red LED", "9 V". */
  value: string;
  x: number;
  y: number;
  /** Degrees, a multiple of 90. */
  rot: number;
}

export interface Track {
  id: string;
  layer: Layer;
  a: Pt;
  b: Pt;
  width: number;
}

export interface Via {
  id: string;
  at: Pt;
  /** Outer diameter of the copper ring. */
  size: number;
  drill: number;
}

/**
 * A copper zone (pour): an outline on one layer, filled with copper of one net wherever the rules
 * allow. Zones earlier in the list have the higher priority: they fill first.
 */
export interface Zone {
  id: string;
  layer: Layer;
  net: string;
  outline: Pt[];
  /** How pads of the zone's net join it: a thermal relief (gap and spokes) or solid copper. */
  connect: 'thermal' | 'solid';
}

export interface Board {
  w: number;
  h: number;
  footprints: Footprint[];
  tracks: Track[];
  vias: Via[];
  zones?: Zone[];
  /** Board Setup → Constraints: how far copper keeps from the board edge, mm (RULES.edgeClearance when not set). */
  edgeClearance?: number;
  /**
   * Zones refilled by hand (B), as in KiCad: the board as it was at the last refill. The pours keep
   * the shape they had then until the next refill, even where new copper now runs through them.
   * Not set: zones refill by themselves after every change.
   */
  fill?: Omit<Board, 'fill'>;
}

/** How far copper must keep from the board's edge, mm. */
export function edgeOf(board: Board): number {
  return board.edgeClearance ?? RULES.edgeClearance;
}

/** The board without its fill record: what a refill pours against. */
export function fillSnapshot(board: Board): Omit<Board, 'fill'> {
  const { fill: _fill, ...rest } = board;
  return JSON.parse(JSON.stringify(rest)) as Omit<Board, 'fill'>;
}

/** Zones refilled by hand, and something changed since the last refill (B). */
export function zonesStale(board: Board): boolean {
  return !!board.fill && (board.zones?.length || board.fill.zones?.length ? JSON.stringify(board.fill) !== JSON.stringify(fillSnapshot(board)) : false);
}

/** The board as if its zones refilled by themselves (for checks that change the board and look again). */
export function liveFill(board: Board): Board {
  const { fill: _fill, ...rest } = board;
  return rest;
}

/** Net name → the pads on it, as "R1.1". */
export type Netlist = Record<string, string[]>;

/** KiCad's defaults for a new board (netclass Default). */
export const RULES = { trackWidth: 0.25, clearance: 0.2, viaSize: 0.6, viaDrill: 0.3, edgeClearance: 0.3, grid: 1.27 } as const;

/** Pre-defined track widths (KiCad's Board Setup → Tracks), in mm; W steps through them. */
export const TRACK_WIDTHS = [0.25, 0.5, 0.8, 1.0, 1.5, 2.0] as const;

/**
 * IPC-2221: the narrowest outer-layer track that carries `amps` warming up by at most `rise` °C,
 * in copper `oz` ounces per square foot thick (1 oz = 35 µm). I = 0.048 · ΔT^0.44 · A^0.725 with
 * the cross-section A in square mils; width = A / thickness.
 */
export function ipcWidth(amps: number, rise = 10, oz = 1): number {
  const area = (amps / (0.048 * rise ** 0.44)) ** (1 / 0.725);
  const mils = area / (1.378 * oz);
  return mils * 0.0254;
}

// ------------------------------------------------------------------ geometry


/** Turn a point by a multiple of 90° (screen y points down, so +90 is clockwise). */
export function rotatePt(p: Pt, deg: number): Pt {
  const k = (((Math.round(deg / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  return [p, { x: -p.y, y: p.x }, { x: -p.x, y: -p.y }, { x: p.y, y: -p.x }][k];
}

export interface PlacedPad {
  /** "R1.1" */
  id: string;
  ref: string;
  def: PadDef;
  at: Pt;
  /** Half width and half height after rotation. */
  hw: number;
  hh: number;
  layers: Layer[];
}

export function fpDef(f: Footprint): FootprintDef {
  return FOOTPRINTS[f.fp];
}

export function padsOf(f: Footprint): PlacedPad[] {
  const def = fpDef(f);
  const turned = Math.round(f.rot / 90) % 2 !== 0;
  return def.pads.map((p) => {
    const o = rotatePt(p, f.rot);
    return {
      id: `${f.ref}.${p.num}`,
      ref: f.ref,
      def: p,
      at: { x: f.x + o.x, y: f.y + o.y },
      hw: (turned ? p.h : p.w) / 2,
      hh: (turned ? p.w : p.h) / 2,
      layers: p.tht ? ['F', 'B'] : ['F'],
    };
  });
}

export function allPads(board: Board): PlacedPad[] {
  return board.footprints.flatMap(padsOf);
}

/** A footprint's courtyard as a box: middle and half sizes. */
export function courtyard(f: Footprint): Box {
  const c = fpDef(f).court;
  const turned = Math.round(f.rot / 90) % 2 !== 0;
  return { c: { x: f.x, y: f.y }, hw: turned ? c.hh : c.hw, hh: turned ? c.hw : c.hh };
}

// ------------------------------------------------------------------ copper and connectivity

/** One piece of copper on one layer. */
export interface CopperItem {
  /** A zone item is one island of a zone's fill (id "Z1#0"). */
  kind: 'pad' | 'track' | 'via' | 'zone';
  id: string;
  layer: Layer;
  shape: Shape;
  /** Pads: their net from the netlist (or none). */
  net?: string;
  /** Where to put a marker about it. */
  at: Pt;
}

export function netOfPad(netlist: Netlist, padId: string): string | undefined {
  for (const [net, pads] of Object.entries(netlist)) if (pads.includes(padId)) return net;
  return undefined;
}

function padShape(p: PlacedPad): Shape {
  if (p.def.shape === 'circle') return { kind: 'cap', s: { a: p.at, b: p.at, r: p.hw } };
  return { kind: 'box', s: { c: p.at, hw: p.hw, hh: p.hh } };
}

export function copperItems(board: Board, netlist: Netlist): CopperItem[] {
  const items: CopperItem[] = [];
  for (const p of allPads(board)) {
    for (const layer of p.layers) items.push({ kind: 'pad', id: p.id, layer, shape: padShape(p), net: netOfPad(netlist, p.id), at: p.at });
  }
  for (const t of board.tracks) {
    items.push({ kind: 'track', id: t.id, layer: t.layer, shape: { kind: 'cap', s: { a: t.a, b: t.b, r: t.width / 2 } }, at: { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 } });
  }
  for (const v of board.vias) {
    for (const layer of ['F', 'B'] as Layer[]) items.push({ kind: 'via', id: v.id, layer, shape: { kind: 'cap', s: { a: v.at, b: v.at, r: v.size / 2 } }, at: v.at });
  }
  return items;
}

/** Copper that touches on the same layer, joined into islands. A via and a THT pad join their two layers. */
export interface Connectivity {
  items: CopperItem[];
  /** Island number of each item (same order as items). */
  island: number[];
  /** Nets of the pads in each island. */
  netsOf: Map<number, Set<string>>;
  /** Pairs of items that touch, as indexes. */
  touching: [number, number][];
  /** Zone fills, their dead islands marked (kept: false). */
  fills: ZoneFill[];
  /** Pads joined to a zone by a thermal relief, with their spoke counts. */
  thermals: Thermal[];
}

/** Union-find over items: the same pad or via on both layers is one piece of metal, plus the given links. */
function unite(items: CopperItem[], links: [number, number][]): { island: number[]; netsOf: Map<number, Set<string>> } {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number): void => {
    parent[find(i)] = find(j);
  };
  const byId = new Map<string, number>();
  items.forEach((it, i) => {
    const k = `${it.kind}:${it.id}`;
    if (byId.has(k)) union(i, byId.get(k)!);
    else byId.set(k, i);
  });
  for (const [i, j] of links) union(i, j);
  const island = items.map((_, i) => find(i));
  const netsOf = new Map<number, Set<string>>();
  items.forEach((it, i) => {
    if (!netsOf.has(island[i])) netsOf.set(island[i], new Set());
    if (it.net) netsOf.get(island[i])!.add(it.net);
  });
  return { island, netsOf };
}

function touchingPairs(items: CopperItem[]): [number, number][] {
  const touching: [number, number][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const p = items[i];
      const q = items[j];
      if (p.layer !== q.layer || (p.kind === q.kind && p.id === q.id)) continue;
      if (gap(p.shape, q.shape) <= 1e-6) touching.push([i, j]);
    }
  }
  return touching;
}

export function connectivity(board: Board, netlist: Netlist): Connectivity {
  if (board.fill && zonesStale(board)) return staleConnectivity(board, netlist);
  const items = copperItems(board, netlist);
  const touching = touchingPairs(items);
  const base = unite(items, touching);
  if (!board.zones?.length) return { items, ...base, touching, fills: [], thermals: [] };

  // Zones fill around copper whose net is known without them, then join what they touch.
  const netOf = (i: number): string | null => {
    const s = base.netsOf.get(base.island[i]);
    return !s || s.size === 0 ? null : s.size > 1 ? '*' : [...s][0];
  };
  const { fills, thermals } = fillZones(board, items, netOf);
  const zoneItems: { item: CopperItem; fill: ZoneFill; k: number }[] = [];
  for (const f of fills) {
    f.islands.forEach((isl, k) => {
      const c = isl.cells[0];
      const at = { x: ((c % f.cols) + 0.5) * f.res, y: (Math.floor(c / f.cols) + 0.5) * f.res };
      zoneItems.push({ item: { kind: 'zone', id: `${f.zone.id}#${k}`, layer: f.zone.layer, shape: { kind: 'cells' }, net: f.zone.net, at }, fill: f, k });
    });
  }
  const linksOf = (list: typeof zoneItems): [number, number][] =>
    list.flatMap((z, n) => z.fill.islands[z.k].touches.map((t): [number, number] => [items.length + n, t]));

  // An island not joined (through anything, vias and other zones included) to a pad of its net is dead copper.
  const all = [...items, ...zoneItems.map((z) => z.item)];
  const first = unite(all, [...touching, ...linksOf(zoneItems)]);
  const padNets = new Map<number, Set<string>>();
  items.forEach((it, i) => {
    if (it.kind !== 'pad' || !it.net) return;
    const r = first.island[i];
    if (!padNets.has(r)) padNets.set(r, new Set());
    padNets.get(r)!.add(it.net);
  });
  zoneItems.forEach((z, n) => {
    z.fill.islands[z.k].kept = padNets.get(first.island[items.length + n])?.has(z.fill.zone.net) ?? false;
  });

  const kept = zoneItems.filter((z) => z.fill.islands[z.k].kept);
  const finalItems = [...items, ...kept.map((z) => z.item)];
  const links = linksOf(kept);
  const final = unite(finalItems, [...touching, ...links]);
  const keptPads = thermals.filter((th) => fills.some((f) => f.zone.id === th.zoneId && f.islands.some((isl) => isl.kept && isl.touches.includes(th.item))));
  return { items: finalItems, ...final, touching: [...touching, ...links], fills, thermals: keptPads };
}

/**
 * Zones not refilled since the board changed: the fill keeps the shape it got at the last refill
 * (its dead islands stay removed, its net stays the old one), and joins whatever copper now lies
 * on it, of any net. A track routed through an old pour shorts to it until the next refill.
 */
function staleConnectivity(board: Board, netlist: Netlist): Connectivity {
  const old = connectivity({ ...board.fill!, footprints: board.fill!.footprints }, netlist);
  const items = copperItems(board, netlist);
  const touching = touchingPairs(items);
  const fills: ZoneFill[] = old.fills.map((f) => {
    const t = islandTouches(f, items);
    return { ...f, islands: f.islands.map((isl, k) => ({ ...isl, touches: t[k] })) };
  });
  const zoneItems: CopperItem[] = [];
  const links: [number, number][] = [];
  for (const f of fills) {
    f.islands.forEach((isl, k) => {
      if (!isl.kept) return;
      const c = isl.cells[0];
      const at = { x: ((c % f.cols) + 0.5) * f.res, y: (Math.floor(c / f.cols) + 0.5) * f.res };
      const n = items.length + zoneItems.length;
      zoneItems.push({ kind: 'zone', id: `${f.zone.id}#${k}`, layer: f.zone.layer, shape: { kind: 'cells' }, net: f.zone.net, at });
      for (const i of isl.touches) links.push([n, i]);
    });
  }
  const all = [...items, ...zoneItems];
  return { items: all, ...unite(all, [...touching, ...links]), touching: [...touching, ...links], fills, thermals: [] };
}

// ------------------------------------------------------------------ ratsnest

/** A connection still to be made: a thin line between two pads of one net on different islands. */
export interface RatLine {
  net: string;
  a: Pt;
  b: Pt;
  from: string;
  to: string;
}

export function ratsnest(board: Board, netlist: Netlist, conn = connectivity(board, netlist)): RatLine[] {
  const lines: RatLine[] = [];
  const pads = allPads(board);
  for (const [net, ids] of Object.entries(netlist)) {
    // Pads of this net, grouped by island; then join the groups with the shortest lines (Prim).
    const groups = new Map<number, PlacedPad[]>();
    for (const id of ids) {
      const pad = pads.find((p) => p.id === id);
      if (!pad) continue;
      const i = conn.items.findIndex((it) => it.kind === 'pad' && it.id === id);
      const isl = conn.island[i];
      groups.set(isl, [...(groups.get(isl) ?? []), pad]);
    }
    const gs = [...groups.values()];
    if (gs.length < 2) continue;
    const inTree = [gs[0]];
    const rest = gs.slice(1);
    while (rest.length) {
      let best = { d: Infinity, k: 0, a: gs[0][0], b: gs[0][0] };
      rest.forEach((g, k) => {
        for (const t of inTree) for (const a of t) for (const b of g) if (dist(a.at, b.at) < best.d) best = { d: dist(a.at, b.at), k, a, b };
      });
      lines.push({ net, a: best.a.at, b: best.b.at, from: best.a.id, to: best.b.id });
      inTree.push(rest.splice(best.k, 1)[0]);
    }
  }
  return lines;
}

// ------------------------------------------------------------------ design rule check

export type DrcKind = 'short' | 'clearance' | 'courtyard' | 'edge' | 'starved' | 'refill';

export interface DrcError {
  kind: DrcKind;
  at: Pt;
  text: string;
}

export interface DrcReport {
  errors: DrcError[];
  unrouted: RatLine[];
  conn: Connectivity;
}

const itemName = (it: CopperItem): string => (it.kind === 'pad' ? t(`pad ${it.id}`, `ploška ${it.id}`) : it.kind === 'via' ? t('a via', 'prokov') : t(`a ${LAYER_NAMES[it.layer]} track`, `spoj na ${LAYER_NAMES[it.layer]}`));

/** The DRC text of a part left off the board (the editors look for it, so it is built in one place). */
export const notOnBoard = (ref: string): string => t(`${ref} is not on the board`, `${ref} není na desce`);

export function drc(board: Board, netlist: Netlist): DrcReport {
  const conn = connectivity(board, netlist);
  const errors: DrcError[] = [];
  const { items, island, netsOf } = conn;

  // KiCad's DRC warns first of all when the zone fills are out of date.
  if (zonesStale(board)) {
    const z = board.zones?.[0] ?? board.fill?.zones?.[0];
    errors.push({ kind: 'refill', at: z ? z.outline[0] : { x: 0, y: 0 }, text: t('Zone fills are out of date: the pours still have the shape of the last refill (B)', 'Výplně zón jsou zastaralé: rozlitá měď má pořád tvar z posledního přelití (B)') });
  }

  // Shorts: one island holding two nets. Marked where the newest piece of copper touches it.
  const shorted = new Set<number>();
  for (const [isl, nets] of netsOf) if (nets.size > 1) shorted.add(isl);
  for (const isl of shorted) {
    const nets = [...netsOf.get(isl)!];
    const members = items.map((it, i) => ({ it, i })).filter((m) => island[m.i] === isl && m.it.kind !== 'pad');
    const newest = members.sort((p, q) => q.it.id.localeCompare(p.it.id, undefined, { numeric: true }))[0];
    errors.push({ kind: 'short', at: newest?.it.at ?? items[[...island.keys()].find((i) => island[i] === isl)!].at, text: t(`Short circuit: ${nets.join(' and ')} are joined`, `Zkrat: ${nets.join(' a ')} jsou spojené`) });
  }

  // Clearance: copper of two different islands on one layer, closer than the rule allows.
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const p = items[i];
      const q = items[j];
      if (p.layer !== q.layer || island[i] === island[j]) continue;
      // Two pads of one footprint are the library's business, not the player's.
      if (p.kind === 'pad' && q.kind === 'pad') continue;
      const g = gap(p.shape, q.shape);
      if (g >= RULES.clearance - 1e-6) continue;
      const key = [p.kind + p.id, q.kind + q.id].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      errors.push({ kind: 'clearance', at: { x: (p.at.x + q.at.x) / 2, y: (p.at.y + q.at.y) / 2 }, text: t(`Clearance: ${itemName(p)} and ${itemName(q)} are ${g.toFixed(2)} mm apart (at least ${RULES.clearance} mm)`, `Izolační vzdálenost: ${itemName(p)} a ${itemName(q)} jsou od sebe ${g.toFixed(2)} mm (nejméně ${RULES.clearance} mm)`) });
    }
  }

  // Courtyards: two parts may not sit on top of each other.
  const fps = board.footprints;
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const a = courtyard(fps[i]);
      const b = courtyard(fps[j]);
      if (Math.abs(a.c.x - b.c.x) < a.hw + b.hw - 1e-6 && Math.abs(a.c.y - b.c.y) < a.hh + b.hh - 1e-6) {
        errors.push({ kind: 'courtyard', at: { x: (a.c.x + b.c.x) / 2, y: (a.c.y + b.c.y) / 2 }, text: t(`Courtyards overlap: ${fps[i].ref} and ${fps[j].ref} are too close`, `Překryv courtyardů: ${fps[i].ref} a ${fps[j].ref} jsou příliš blízko`) });
      }
    }
  }

  // Board edge: parts must sit on the board, copper must keep away from the edge.
  for (const f of fps) {
    const c = courtyard(f);
    if (c.c.x - c.hw < -1e-6 || c.c.y - c.hh < -1e-6 || c.c.x + c.hw > board.w + 1e-6 || c.c.y + c.hh > board.h + 1e-6) {
      errors.push({ kind: 'edge', at: c.c, text: notOnBoard(f.ref) });
    }
  }
  const edge = edgeOf(board);
  for (const tr of board.tracks) {
    const r = tr.width / 2 + edge;
    const xs = [tr.a.x, tr.b.x];
    const ys = [tr.a.y, tr.b.y];
    if (Math.min(...xs) < r || Math.min(...ys) < r || Math.max(...xs) > board.w - r || Math.max(...ys) > board.h - r) {
      errors.push({ kind: 'edge', at: { x: (tr.a.x + tr.b.x) / 2, y: (tr.a.y + tr.b.y) / 2 }, text: t(`A ${LAYER_NAMES[tr.layer]} track runs too close to the board edge (or off it)`, `Spoj na ${LAYER_NAMES[tr.layer]} vede příliš blízko okraje desky (nebo mimo ni)`) });
    }
  }
  for (const v of board.vias) {
    const r = v.size / 2 + edge;
    if (v.at.x < r || v.at.y < r || v.at.x > board.w - r || v.at.y > board.h - r) errors.push({ kind: 'edge', at: v.at, text: t('A via sits too close to the board edge', 'Prokov je příliš blízko okraje desky') });
  }

  // Thermal reliefs: a pad held by a single spoke is "starved" (KiCad wants at least two).
  for (const th of conn.thermals) {
    if (th.spokes > 0 && th.spokes < ZONE_RULES.minSpokes) {
      errors.push({ kind: 'starved', at: th.at, text: t(`Starved thermal: pad ${th.padId} reaches the zone by ${th.spokes} spoke (at least ${ZONE_RULES.minSpokes})`, `Hladová tepelná propojka: ploška ${th.padId} dosahuje do zóny ${th.spokes} ${csPlural(th.spokes, 'můstkem', 'můstky', 'můstky')} (nejméně ${ZONE_RULES.minSpokes})`) });
    }
  }

  return { errors, unrouted: ratsnest(board, netlist, conn), conn };
}

/** Nets a track or via belongs to (through what it touches). */
export function netsOfItem(report: DrcReport, kind: 'track' | 'via', id: string): string[] {
  const { items, island, netsOf } = report.conn;
  const i = items.findIndex((it) => it.kind === kind && it.id === id);
  return i < 0 ? [] : [...(netsOf.get(island[i]) ?? [])];
}

/**
 * Whether two pads are joined by copper at least `minWidth` wide all the way: tracks narrower
 * than that are left out (pads, vias and pours count as wide).
 */
export function widePath(board: Board, netlist: Netlist, a: string, b: string, minWidth: number): boolean {
  const wide = { ...liveFill(board), tracks: board.tracks.filter((t) => t.width >= minWidth - 1e-6) };
  const conn = connectivity(wide, netlist);
  const at = (id: string): number => conn.island[conn.items.findIndex((it) => it.kind === 'pad' && it.id === id)];
  return at(a) === at(b);
}

/** Tracks of a net (through what they touch) narrower than `minWidth`. */
export function thinTracks(report: DrcReport, board: Board, net: string, minWidth: number): Track[] {
  return board.tracks.filter((t) => t.width < minWidth - 1e-6 && netsOfItem(report, 'track', t.id).includes(net));
}

/**
 * The run a track belongs to: it and the tracks of its layer that meet it end to end, up to a pad,
 * a via or a junction of three. What KiCad selects with U, and what W widens at once.
 */
export function trackRun(board: Board, id: string): Track[] {
  const start = board.tracks.find((t) => t.id === id);
  if (!start) return [];
  const same = (p: Pt, q: Pt): boolean => dist(p, q) < 1e-6;
  const pads = allPads(board);
  const stop = (p: Pt): boolean =>
    board.vias.some((v) => same(v.at, p)) ||
    pads.some((q) => q.layers.includes(start.layer) && pointBox(p, { c: q.at, hw: q.hw, hh: q.hh }) < 1e-6) ||
    board.tracks.filter((t) => t.layer === start.layer && (same(t.a, p) || same(t.b, p))).length > 2;
  const run = new Set([start]);
  const todo = [start];
  while (todo.length) {
    const t = todo.pop()!;
    for (const end of [t.a, t.b]) {
      if (stop(end)) continue;
      for (const o of board.tracks) {
        if (o.layer !== t.layer || run.has(o) || !(same(o.a, end) || same(o.b, end))) continue;
        run.add(o);
        todo.push(o);
      }
    }
  }
  return [...run];
}

// ------------------------------------------------------------------ routing helpers

/**
 * KiCad's two-segment posture from a to b: a straight run along the longer axis, then a 45°
 * diagonal (or the diagonal first). Returns the corner points after a (one or two of them).
 */
export function posture(a: Pt, b: Pt, diagonalFirst = false): Pt[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 1e-9 || ay < 1e-9 || Math.abs(ax - ay) < 1e-9) return [b];
  const d = Math.min(ax, ay);
  const diag = { x: Math.sign(dx) * d, y: Math.sign(dy) * d };
  const corner = diagonalFirst ? { x: a.x + diag.x, y: a.y + diag.y } : { x: b.x - diag.x, y: b.y - diag.y };
  return [corner, b];
}

export function snap(v: number, grid: number = RULES.grid): number {
  // Rounded to 0.1 µm, so 13 · 0.635 is 8.255 and not 8.254999….
  return Math.round(Math.round(v / grid) * grid * 1e4) / 1e4;
}

/** KiCad's grids in inch steps (100, 50, 25, 10, 5 mil), in mm; N steps finer, Shift+N coarser. */
export const GRIDS = [2.54, 1.27, 0.635, 0.254, 0.127] as const;

/** Copper of the given layer under a point: a pad, via or track end it would join. */
export function copperAt(board: Board, p: Pt, layer: Layer, reach: number): { at: Pt; kind: 'pad' | 'via' | 'track'; id: string } | null {
  let best: { at: Pt; kind: 'pad' | 'via' | 'track'; id: string; d: number } | null = null;
  const consider = (at: Pt, kind: 'pad' | 'via' | 'track', id: string, d: number): void => {
    if (d <= reach && (!best || d < best.d)) best = { at, kind, id, d };
  };
  for (const pad of allPads(board)) if (pad.layers.includes(layer)) consider(pad.at, 'pad', pad.id, pointBox(p, { c: pad.at, hw: pad.hw, hh: pad.hh }));
  for (const v of board.vias) consider(v.at, 'via', v.id, Math.max(0, dist(p, v.at) - v.size / 2));
  for (const t of board.tracks) {
    if (t.layer !== layer) continue;
    for (const end of [t.a, t.b]) consider(end, 'track', t.id, dist(p, end));
  }
  return best;
}

// ------------------------------------------------------------------ following a schematic

/**
 * The footprints a board should have for the given parts (from a schematic): deleted ones go,
 * values follow, new ones wait left of the board, each below the last one waiting there.
 * Returns null when nothing changes.
 */
export function followParts(current: Footprint[], parts: { ref: string; fp: string; value: string }[]): Footprint[] | null {
  const want = new Map(parts.map((p) => [p.ref, p]));
  let changed = false;
  const kept = current
    .filter((f) => {
      const ok = want.get(f.ref)?.fp === f.fp;
      if (!ok) changed = true;
      return ok;
    })
    .map((f) => {
      const v = want.get(f.ref)!.value;
      if (v === f.value) return f;
      changed = true;
      return { ...f, value: v };
    });
  for (const p of parts) {
    if (kept.some((f) => f.ref === p.ref)) continue;
    const f: Footprint = { ref: p.ref, fp: p.fp, value: p.value, x: 0, y: 0, rot: 0 };
    const c = courtyard(f);
    const waiting = kept.map(courtyard).filter((q) => q.c.x + q.hw <= 1e-6);
    const bottom = waiting.length ? Math.max(...waiting.map((q) => q.c.y + q.hh)) : -1.27;
    f.x = snap(-2.54 - c.hw);
    while (f.x + c.hw > -1.27) f.x = snap(f.x - RULES.grid);
    f.y = snap(bottom + 1.27 + c.hh);
    while (f.y - c.hh < bottom + 1.27 - 1e-6) f.y = snap(f.y + RULES.grid);
    kept.push(f);
    changed = true;
  }
  return changed ? kept : null;
}
