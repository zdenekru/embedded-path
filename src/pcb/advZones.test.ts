import { describe, expect, it } from 'vitest';
import { allPads, drc, fillSnapshot, zonesStale, type Board, type Layer, type Pt, type Zone } from './model';
import { AZ_BOTH, AZ_EDGE, AZ_PLANES, AZ_REFILL, pcbCtx, startBoard, type PcbChallengeDef } from './pcbChallenges';
import { pourAt } from './zones';

const padAt = (b: Board, id: string): Pt => allPads(b).find((q) => q.id === id)!.at;
function route(b: Board, layer: Layer, ...pts: (Pt | string)[]): void {
  const at = pts.map((p) => (typeof p === 'string' ? padAt(b, p) : p));
  for (let i = 1; i < at.length; i++) b.tracks.push({ id: `s${b.tracks.length + 1}`, layer, a: at[i - 1], b: at[i], width: 0.25 });
}
const P = (x: number, y: number): Pt => ({ x, y });
const via = (b: Board, x: number, y: number): void => void b.vias.push({ id: `v${b.vias.length + 10}`, at: P(x, y), size: 0.6, drill: 0.3 });
const rect = (id: string, layer: Layer, net: string, x0: number, y0: number, x1: number, y1: number): Zone => ({
  id,
  layer,
  net,
  outline: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)],
  connect: 'thermal',
});
/** What B does. */
const refill = (b: Board): void => void (b.fill = fillSnapshot(b));

function check(def: PcbChallengeDef, b: Board) {
  const ctx = pcbCtx(def, b);
  expect(ctx.report.errors).toEqual([]);
  expect(ctx.report.unrouted).toEqual([]);
  for (const g of def.goals) expect(g.met(ctx), g.label).toBe(true);
  expect(def.hint(ctx).level).toBe('good');
}
const unmet = (def: PcbChallengeDef, b: Board): string[] => {
  const ctx = pcbCtx(def, b);
  return def.goals.filter((g) => !g.met(ctx)).map((g) => g.id);
};

describe('zones refilled by hand', () => {
  it('keep their old shape until B, and an old pour shorts a new track', () => {
    const b = startBoard(AZ_REFILL);
    expect(zonesStale(b)).toBe(false);
    expect(drc(b, AZ_REFILL.netlist).errors).toEqual([]);
    route(b, 'F', 'J1.1', P(7.62, 6.35), 'R1.1');
    expect(zonesStale(b)).toBe(true);
    const r = drc(b, AZ_REFILL.netlist);
    expect(r.errors.map((e) => e.kind).sort()).toEqual(['refill', 'short']);
    expect(r.errors.find((e) => e.kind === 'short')!.text).toMatch(/\+9V and GND|GND and \+9V/);
    // The old fill still covers where the track now runs.
    expect(pourAt(r.conn.fills, 'F', P(9.5, 6.35))).toBe(true);
    refill(b);
    expect(zonesStale(b)).toBe(false);
    const after = drc(b, AZ_REFILL.netlist);
    expect(after.errors).toEqual([]);
    expect(pourAt(after.conn.fills, 'F', P(9.5, 6.35))).toBe(false);
  });

  it('undo back to the filled board is up to date again', () => {
    const b = startBoard(AZ_REFILL);
    const before = JSON.stringify(b);
    route(b, 'F', 'J1.1', P(7.62, 6.35), 'R1.1');
    expect(zonesStale(b)).toBe(true);
    expect(zonesStale(JSON.parse(before) as Board)).toBe(false);
  });

  it('a board without a fill record refills by itself, as before', () => {
    const b = startBoard(AZ_REFILL);
    delete b.fill;
    route(b, 'F', 'J1.1', P(7.62, 6.35), 'R1.1');
    expect(zonesStale(b)).toBe(false);
    expect(drc(b, AZ_REFILL.netlist).errors).toEqual([]);
  });
});

describe('Advanced Zones', () => {
  it('az-refill: route through the pour, then refill', () => {
    const b = startBoard(AZ_REFILL);
    expect(AZ_REFILL.hint(pcbCtx(AZ_REFILL, b)).text).toMatch(/Route \(X\) from J1 pin 1/);
    route(b, 'F', 'J1.1', P(7.62, 6.35), 'R1.1');
    expect(unmet(AZ_REFILL, b)).toEqual(expect.arrayContaining(['refilled', 'drc']));
    expect(AZ_REFILL.hint(pcbCtx(AZ_REFILL, b)).text).toMatch(/Press B/);
    refill(b);
    check(AZ_REFILL, b);
  });

  it('az-planes: +12V and GND as two zones on the top', () => {
    const b = startBoard(AZ_PLANES);
    expect(AZ_PLANES.hint(pcbCtx(AZ_PLANES, b)).text).toMatch(/\+12V/);
    b.zones!.push(rect('z1', 'F', '+12V', 0.635, 0.635, 39.365, 12.7));
    b.zones!.push(rect('z2', 'F', 'GND', 0.635, 12.7, 39.365, 24.365));
    expect(unmet(AZ_PLANES, b)).toContain('refilled');
    refill(b);
    check(AZ_PLANES, b);
  });

  it('az-planes: overlapping outlines, the first zone keeps the priority', () => {
    const b = startBoard(AZ_PLANES);
    b.zones!.push(rect('z1', 'F', '+12V', 0.635, 0.635, 39.365, 12.7));
    b.zones!.push(rect('z2', 'F', 'GND', 0.635, 0.635, 39.365, 24.365));
    refill(b);
    check(AZ_PLANES, b);
  });

  it('az-planes: a +12V track instead of a pour does not count', () => {
    const b = startBoard(AZ_PLANES);
    b.zones!.push(rect('z2', 'F', 'GND', 0.635, 12.7, 39.365, 24.365));
    route(b, 'F', 'J1.1', P(5.08, 5.08), 'R1.1', P(34.29, 5.08), 'J2.1');
    refill(b);
    expect(unmet(AZ_PLANES, b)).toEqual(expect.arrayContaining(['pour-v', 'wide']));
  });

  it('az-edge: the pour runs to the edge until Board Setup pulls it back', () => {
    const b = startBoard(AZ_EDGE);
    const fills = pcbCtx(AZ_EDGE, b).report.conn.fills;
    expect(pourAt(fills, 'F', P(0.1, 10))).toBe(true);
    expect(unmet(AZ_EDGE, b)).toEqual(['edge']);
    expect(AZ_EDGE.hint(pcbCtx(AZ_EDGE, b)).text).toMatch(/Setup/);
    b.edgeClearance = 0.5;
    expect(unmet(AZ_EDGE, b)).toEqual(expect.arrayContaining(['refilled']));
    expect(pourAt(pcbCtx(AZ_EDGE, b).report.conn.fills, 'F', P(0.1, 10))).toBe(true); // still the old fill
    refill(b);
    expect(pourAt(pcbCtx(AZ_EDGE, b).report.conn.fills, 'F', P(0.3, 10))).toBe(false);
    check(AZ_EDGE, b);
  });

  it('az-both: bottom zone to GND, +9V as a track, stitched', () => {
    const b = startBoard(AZ_BOTH);
    const ctx0 = pcbCtx(AZ_BOTH, b);
    expect(ctx0.report.errors).toEqual([]);
    expect(ctx0.report.unrouted).toEqual([]);
    expect(unmet(AZ_BOTH, b)).toEqual(['both-gnd', 'stitched']);
    expect(AZ_BOTH.hint(ctx0).text).toMatch(/set its net to GND/);
    b.zones!.find((z) => z.id === 'z2')!.net = 'GND';
    expect(zonesStale(b)).toBe(true);
    refill(b);
    expect(pcbCtx(AZ_BOTH, b).report.unrouted.map((l) => l.net)).toEqual(['+9V']);
    route(b, 'F', 'J1.1', P(5.08, 1.905), P(11.7875, 1.905));
    via(b, 7.62, 10.16);
    via(b, 17.78, 10.16);
    expect(unmet(AZ_BOTH, b)).toEqual(expect.arrayContaining(['refilled']));
    refill(b);
    check(AZ_BOTH, b);
  });
});
