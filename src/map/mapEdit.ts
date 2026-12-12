/**
 * Dev mode's map editor: move hexes and their off-shoots around the map and add or remove the
 * opening lines (`requires`) between main hexes. Everything stays on the grid: a main hex snaps to
 * a cell of a world, a side hex to one of the six gaps around its parent, a test diamond to one of
 * its parent's six edges. Nothing may lie on top of anything else: what is in the way moves aside.
 *
 * The edits change HEXES in memory; leaving the editor writes them into src/map/hexes.ts through
 * the dev server (see mapLayoutPlugin in vite.config.ts).
 */
import { DEV_MODE } from '../devMode';
import { t } from '../i18n';
import { HEXES, cellAt, cellCenter, hexCenter, hexNorm, hexRadius, invalidateLayout, realmAt, realmCenter, realmOf, realmRadius, type HexDef, type RealmDef } from './hexes';

/** Where every hex sits and what opens what: all the editor can change. */
export interface MapLayout {
  main: { id: string; q: number; r: number; realm: string; requires: string[] }[];
  /** Side hexes: their gap; test diamonds: their edge. */
  offshoots: { id: string; slot?: number; edge?: number }[];
}

export function snapshotLayout(): MapLayout {
  return {
    main: HEXES.filter((x) => !x.parent).map((x) => ({ id: x.id, q: x.q, r: x.r, realm: x.realm ?? 'basic', requires: [...x.requires] })),
    offshoots: HEXES.filter((x) => x.parent).map((x) => (x.quiz ? { id: x.id, edge: x.edge } : { id: x.id, slot: x.slot })),
  };
}

export function applyLayout(layout: MapLayout): void {
  for (const m of layout.main) {
    const hex = byId(m.id);
    if (!hex || hex.parent) continue;
    hex.q = m.q;
    hex.r = m.r;
    hex.realm = m.realm === 'basic' ? undefined : m.realm;
    hex.requires = m.requires.filter((id) => byId(id));
  }
  for (const o of layout.offshoots) {
    const hex = byId(o.id);
    if (!hex?.parent) continue;
    if (hex.quiz) hex.edge = o.edge;
    else hex.slot = o.slot;
  }
  invalidateLayout();
}

export function sameLayout(a: MapLayout, b: MapLayout): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function byId(id: string): HexDef | undefined {
  return HEXES.find((x) => x.id === id);
}

// ---- Moving ----

/** The cell (and world) a main hex dragged to a point would snap to. */
export function snapMain(hex: HexDef, p: { x: number; y: number }): { realm: RealmDef; q: number; r: number } {
  const realm = realmAt(p) ?? realmOf(hex);
  return { realm, ...cellAt(realm, p) };
}

/** Where an off-shoot would sit in a given gap (side hex) or on a given edge (test). */
export function anchorCenter(hex: HexDef, k: number): { x: number; y: number } {
  return hexCenter({ ...hex, slot: hex.quiz ? undefined : k, edge: hex.quiz ? k : undefined });
}

/** The gap or edge of its parent nearest to a point. */
export function snapOffshoot(hex: HexDef, p: { x: number; y: number }): number {
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < 6; k++) {
    const c = anchorCenter(hex, k);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

/**
 * Put a main hex on a cell. A main hex already there moves to the nearest free cell of its own
 * world; then every off-shoot that now lies on something finds a free place around its parent.
 */
export function moveMain(hex: HexDef, realm: RealmDef, q: number, r: number): void {
  const realmId = realm.id === 'basic' ? undefined : realm.id;
  const occupant = HEXES.find((x) => x !== hex && !x.parent && (x.realm ?? 'basic') === realm.id && x.q === q && x.r === r);
  hex.q = q;
  hex.r = r;
  hex.realm = realmId;
  if (occupant) {
    const cell = nearestFreeCell(occupant, realmOf(occupant), cellCenter(realm, q, r));
    occupant.q = cell.q;
    occupant.r = cell.r;
  }
  invalidateLayout();
  settle(new Set([hex.id, ...HEXES.filter((x) => x.parent === hex.id).map((x) => x.id)]));
}

/** Put an off-shoot in another gap (or on another edge) of its parent; what lies there moves aside. */
export function moveOffshoot(hex: HexDef, k: number): void {
  if (hex.quiz) hex.edge = k;
  else hex.slot = k;
  settle(new Set([hex.id]));
}

function nearestFreeCell(hex: HexDef, realm: RealmDef, near: { x: number; y: number }): { q: number; r: number } {
  const taken = new Set(HEXES.filter((x) => x !== hex && !x.parent && (x.realm ?? 'basic') === realm.id).map((x) => `${x.q},${x.r}`));
  const start = cellAt(realm, near);
  let best = { ...start };
  let bestD = Infinity;
  for (let ring = 1; ring <= 12 && bestD === Infinity; ring++) {
    for (let dq = -ring; dq <= ring; dq++) {
      for (let dr = -ring; dr <= ring; dr++) {
        const q = start.q + dq;
        const r = start.r + dr;
        if (taken.has(`${q},${r}`)) continue;
        const c = cellCenter(realm, q, r);
        const d = Math.hypot(c.x - near.x, c.y - near.y);
        if (d < bestD) {
          bestD = d;
          best = { q, r };
        }
      }
    }
  }
  return best;
}

/** Two hexes lie (partly) on top of each other. */
function overlaps(a: HexDef, b: HexDef): boolean {
  const ca = hexCenter(a);
  const cb = hexCenter(b);
  return Math.hypot(ca.x - cb.x, ca.y - cb.y) < (hexRadius(a) + hexRadius(b)) * 0.97;
}

function segmentDistance(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** An off-shoot sitting on an opening line between two main hexes. */
function onTrace(hex: HexDef): boolean {
  const c = hexCenter(hex);
  for (const m of HEXES) {
    if (m.parent) continue;
    for (const req of m.requires) {
      const from = byId(req);
      if (from && segmentDistance(c, hexCenter(m), hexCenter(from)) <= hexRadius(hex) + 6) return true;
    }
  }
  return false;
}

function blocked(hex: HexDef): boolean {
  return HEXES.some((o) => o !== hex && overlaps(hex, o));
}

/**
 * Off-shoots that lie on another hex move to the free gap (or edge) of their parent nearest to
 * where they were, preferring one off every opening line; those not pinned also leave a line they
 * sit on. Pinned ones (just placed by the dev) move only when they lie on something.
 */
export function settle(pinned: Set<string> = new Set()): void {
  const offshoots = HEXES.filter((x) => x.parent);
  // The ones not just placed make way first.
  const order = [...offshoots.filter((x) => !pinned.has(x.id)), ...offshoots.filter((x) => pinned.has(x.id))];
  for (const hex of order) {
    const free = pinned.has(hex.id) ? !blocked(hex) : !blocked(hex) && !onTrace(hex);
    if (free) continue;
    const here = hexCenter(hex);
    const was = hex.quiz ? hex.edge : hex.slot;
    let best: { k: number; cost: number } | null = null;
    for (let k = 0; k < 6; k++) {
      if (hex.quiz) hex.edge = k;
      else hex.slot = k;
      if (blocked(hex)) continue;
      const c = hexCenter(hex);
      const cost = Math.hypot(c.x - here.x, c.y - here.y) + (onTrace(hex) ? 10000 : 0);
      if (!best || cost < best.cost) best = { k, cost };
    }
    const k = best ? best.k : was;
    if (hex.quiz) hex.edge = k;
    else hex.slot = k;
  }
}

// ---- Layout problems (what the map tests in hexes.test.ts would reject) ----

export interface LayoutProblems {
  /** Hexes in trouble: on a line, on another hex, or outside their world. */
  hexes: Set<string>;
  /** Opening lines in trouble, as `from>to`. */
  lines: Set<string>;
  /** One sentence per problem, for the editor's panel. */
  notes: string[];
}

export function lineKey(from: string, to: string): string {
  return `${from}>${to}`;
}

/**
 * Everything wrong with the layout as it stands: a line that runs over a hex it does not join (or
 * over an off-shoot), two hexes on top of each other, a hex sticking out of its world.
 */
export function layoutProblems(): LayoutProblems {
  const p: LayoutProblems = { hexes: new Set(), lines: new Set(), notes: [] };
  for (const to of HEXES) {
    if (to.parent) continue;
    for (const req of to.requires) {
      const from = byId(req);
      if (!from) continue;
      const a = hexCenter(from);
      const b = hexCenter(to);
      for (const o of HEXES) {
        if (o === from || o === to) continue;
        if (segmentDistance(hexCenter(o), a, b) > hexRadius(o) + 6) continue;
        p.hexes.add(o.id);
        p.lines.add(lineKey(from.id, to.id));
        p.notes.push(t(`The line ${from.code} → ${to.code} runs over ${o.code}.`, `Čára ${from.code} → ${to.code} vede přes ${o.code}.`));
      }
    }
  }
  for (let i = 0; i < HEXES.length; i++) {
    for (let j = i + 1; j < HEXES.length; j++) {
      const a = HEXES[i];
      const b = HEXES[j];
      const ca = hexCenter(a);
      const cb = hexCenter(b);
      if (Math.hypot(ca.x - cb.x, ca.y - cb.y) > hexRadius(a) + hexRadius(b)) continue;
      p.hexes.add(a.id);
      p.hexes.add(b.id);
      p.notes.push(t(`${a.code} and ${b.code} lie on top of each other.`, `${a.code} a ${b.code} leží přes sebe.`));
    }
  }
  const R = realmRadius();
  for (const x of HEXES) {
    const c = realmCenter(realmOf(x));
    const h = hexCenter(x);
    if (hexNorm(h.x - c.x, h.y - c.y) + hexRadius(x) <= R) continue;
    p.hexes.add(x.id);
    p.notes.push(t(`${x.code} sticks out of its world.`, `${x.code} přečnívá ze svého světa.`));
  }
  return p;
}

/** How many problems the layout would have with one hex moved there (the layout itself stays as it is). */
export function problemsIfMoved(hex: HexDef, target: { realm: RealmDef; q: number; r: number } | { k: number }): number {
  const before = snapshotLayout();
  if ('k' in target) moveOffshoot(hex, target.k);
  else moveMain(hex, target.realm, target.q, target.r);
  const n = layoutProblems().notes.length;
  applyLayout(before);
  return n;
}

// ---- Opening lines ----

/** Whether `from` opens `to`, directly or through other hexes. */
function opens(from: HexDef, to: HexDef, seen = new Set<string>()): boolean {
  if (seen.has(to.id)) return false;
  seen.add(to.id);
  return to.requires.some((id) => id === from.id || opens(from, byId(id)!, seen));
}

/** Why a line from `from` to `to` cannot be added, or null when it can. */
export function lineProblem(from: HexDef, to: HexDef): string | null {
  if (from.parent || to.parent) return t('Only main hexes have opening lines.', 'Otevírací čáry mají jen hlavní hexy.');
  if (from === to) return t('A hex cannot open itself.', 'Hex nemůže otevírat sám sebe.');
  if (to.requires.includes(from.id)) return t(`${from.code} already opens ${to.code}.`, `${from.code} už otevírá ${to.code}.`);
  if (opens(to, from)) return t(`${to.code} already leads to ${from.code}: the line would make a loop.`, `${to.code} už vede k ${from.code}: čára by vytvořila smyčku.`);
  return null;
}

/** `from` opens `to`: `to` is revealed once `from` (and its other openers) are mastered. */
export function addLine(from: HexDef, to: HexDef): void {
  if (lineProblem(from, to)) return;
  to.requires = [...to.requires, from.id];
  settle();
}

export function removeLine(from: HexDef, to: HexDef): void {
  to.requires = to.requires.filter((id) => id !== from.id);
}

// ---- The editing session ----

const EDIT_KEY = 'embedded-path/dev-map-edit';

/** Dev mode: the map editor is on; its draft layout survives reloads of the browser tab. */
export function editing(): boolean {
  return DEV_MODE && sessionStorage.getItem(EDIT_KEY) !== null;
}

interface Session {
  /** The layout in hexes.ts when editing began. */
  start: MapLayout;
  draft: MapLayout;
}

function session(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(EDIT_KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

export function startEditing(): void {
  const now = snapshotLayout();
  sessionStorage.setItem(EDIT_KEY, JSON.stringify({ start: now, draft: now } satisfies Session));
}

/** Keep the current layout as the draft. */
export function saveDraft(): void {
  const s = session();
  if (s) sessionStorage.setItem(EDIT_KEY, JSON.stringify({ ...s, draft: snapshotLayout() }));
}

/** After a reload: put the draft back on the map. */
export function restoreDraft(): void {
  const s = session();
  if (s) applyLayout(s.draft);
}

export function hasChanges(): boolean {
  const s = session();
  return Boolean(s && !sameLayout(s.start, snapshotLayout()));
}

/** Throw the edits away: the map as it was when editing began. */
export function discardEdits(): void {
  const s = session();
  if (s) applyLayout(s.start);
  sessionStorage.removeItem(EDIT_KEY);
}

/**
 * Leave the editor: write the layout into src/map/hexes.ts through the dev server. The dev server
 * reloads the page once the file has changed. Throws when the write failed (editing stays on).
 */
export async function finishEditing(): Promise<{ changed: boolean }> {
  if (!hasChanges()) {
    sessionStorage.removeItem(EDIT_KEY);
    return { changed: false };
  }
  const res = await fetch('/__dev/map-layout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(snapshotLayout()) });
  if (!res.ok) throw new Error(await res.text());
  sessionStorage.removeItem(EDIT_KEY);
  return { changed: true };
}
