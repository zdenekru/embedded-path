import { describe, expect, it } from 'vitest';
import { drc, padsOf, posture, ratsnest, type Board, type Netlist, type Track } from './model';

const t = (id: string, layer: 'F' | 'B', ax: number, ay: number, bx: number, by: number): Track => ({ id, layer, a: { x: ax, y: ay }, b: { x: bx, y: by }, width: 0.25 });

/** J1 at the left, R1 (THT) top right, D1 (THT) bottom right: + → R1 → D1 → −. */
function board(): Board {
  return {
    w: 30,
    h: 20,
    footprints: [
      { ref: 'J1', fp: 'BAT_2P', value: '9 V', x: 5.08, y: 10.16, rot: 0 },
      { ref: 'R1', fp: 'R_THT', value: '470 Ω', x: 16.51, y: 6.35, rot: 0 },
      { ref: 'D1', fp: 'LED_THT', value: 'red', x: 16.51, y: 13.97, rot: 0 },
    ],
    tracks: [],
    vias: [],
  };
}
const NETS: Netlist = { '+9V': ['J1.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['D1.1', 'J1.2'] };

describe('PCB model', () => {
  it('places and turns pads with their footprint', () => {
    const [p1, p2] = padsOf({ ref: 'R1', fp: 'R_THT', value: '', x: 10, y: 10, rot: 90 });
    expect(p1.at.x).toBeCloseTo(10);
    expect(p1.at.y).toBeCloseTo(4.92);
    expect(p2.at.y).toBeCloseTo(15.08);
  });

  it('shows every connection as a ratsnest line until it is routed', () => {
    const b = board();
    expect(ratsnest(b, NETS)).toHaveLength(3);
    // J1.1 (5.08, 8.89) → R1.1 (11.43, 6.35)
    b.tracks.push(t('t1', 'F', 5.08, 8.89, 7.62, 6.35), t('t2', 'F', 7.62, 6.35, 11.43, 6.35));
    const r = drc(b, NETS);
    expect(r.unrouted.map((l) => l.net).sort()).toEqual(['GND', 'LED']);
    expect(r.errors).toEqual([]);
  });

  it('reaches a THT pad from the bottom, an SMD pad only from the top', () => {
    const b = board();
    b.tracks.push(t('t1', 'B', 5.08, 8.89, 7.62, 6.35), t('t2', 'B', 7.62, 6.35, 11.43, 6.35));
    expect(drc(b, NETS).unrouted.some((l) => l.net === '+9V')).toBe(false);
    const smd: Board = { ...board(), footprints: [board().footprints[0], { ref: 'R1', fp: 'R_0805', value: '', x: 12, y: 6.35, rot: 0 }, board().footprints[2]] };
    // R1.1 sits at (11.0875, 6.35), on the top only.
    smd.tracks.push(t('t1', 'B', 5.08, 8.89, 7.62, 6.35), t('t2', 'B', 7.62, 6.35, 11.0875, 6.35));
    expect(drc(smd, NETS).unrouted.some((l) => l.net === '+9V')).toBe(true);
    // Through a via, then the last bit on top: joined.
    smd.tracks[1] = t('t2', 'B', 7.62, 6.35, 8.89, 6.35);
    smd.vias.push({ id: 'v1', at: { x: 8.89, y: 6.35 }, size: 0.6, drill: 0.3 });
    smd.tracks.push(t('t3', 'F', 8.89, 6.35, 11.0875, 6.35));
    const r = drc(smd, NETS);
    expect(r.unrouted.some((l) => l.net === '+9V')).toBe(false);
    expect(r.errors).toEqual([]);
  });

  it('finds shorts and too-small gaps, only on one layer', () => {
    const b = board();
    // A track from J1.1 (+9V) straight down into J1.2 (GND).
    b.tracks.push(t('t1', 'F', 5.08, 8.89, 5.08, 11.43));
    expect(drc(b, NETS).errors.map((e) => e.kind)).toContain('short');
    // The same on the bottom, crossing a top track: no problem.
    const c = board();
    c.tracks.push(t('t1', 'F', 2, 5, 12, 5), t('t2', 'B', 7, 2, 7, 8));
    expect(drc(c, NETS).errors).toEqual([]);
    // Two top tracks 0.1 mm apart (edge to edge).
    const d = board();
    d.tracks.push(t('t1', 'F', 2, 3, 12, 3), t('t2', 'F', 2, 3.35, 12, 3.35));
    expect(drc(d, NETS).errors.map((e) => e.kind)).toEqual(['clearance']);
  });

  it('wants parts on the board and apart, copper off the edge', () => {
    const b = board();
    b.footprints[1].x = 16.51;
    b.footprints[1].y = 12; // R1 onto D1
    b.footprints[0].x = -3; // J1 off the board
    b.tracks.push(t('t1', 'F', 0.1, 5, 0.1, 9));
    const kinds = drc(b, NETS).errors.map((e) => e.kind);
    expect(kinds).toContain('courtyard');
    expect(kinds.filter((k) => k === 'edge')).toHaveLength(2);
  });

  it('routes like KiCad: straight, then 45°', () => {
    expect(posture({ x: 0, y: 0 }, { x: 5, y: 2 })).toEqual([{ x: 3, y: 0 }, { x: 5, y: 2 }]);
    expect(posture({ x: 0, y: 0 }, { x: 5, y: 2 }, true)).toEqual([{ x: 2, y: 2 }, { x: 5, y: 2 }]);
    expect(posture({ x: 0, y: 0 }, { x: 0, y: 4 })).toEqual([{ x: 0, y: 4 }]);
  });
});

describe('PCB zones', () => {
  const rect = (x0: number, y0: number, x1: number, y1: number) => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  /** The first-lines board with + and LED routed on the top. */
  function routed(): Board {
    const b = board();
    b.tracks.push(t('t1', 'F', 5.08, 8.89, 7.62, 6.35), t('t2', 'F', 7.62, 6.35, 11.43, 6.35));
    b.tracks.push(t('t3', 'F', 21.59, 6.35, 21.59, 10.16), t('t4', 'F', 21.59, 10.16, 17.78, 13.97));
    return b;
  }

  it('a GND pour joins the GND pads and keeps its clearance', async () => {
    const { pourAt } = await import('./zones');
    const b = routed();
    expect(drc(b, NETS).unrouted.map((l) => l.net)).toEqual(['GND']);
    b.zones = [{ id: 'z1', layer: 'F', net: 'GND', outline: rect(0, 0, 30, 20), connect: 'thermal' }];
    const t0 = performance.now();
    const r = drc(b, NETS);
    const ms = performance.now() - t0;
    expect(r.unrouted).toEqual([]);
    expect(r.errors).toEqual([]);
    expect(ms).toBeLessThan(400);
    const fills = r.conn.fills;
    expect(pourAt(fills, 'F', { x: 25, y: 17 })).toBe(true);
    // 0.5 mm round the + track (half width 0.125): nothing at 0.5, copper at 0.75.
    expect(pourAt(fills, 'F', { x: 9.5, y: 6.35 + 0.5 })).toBe(false);
    expect(pourAt(fills, 'F', { x: 9.5, y: 6.35 + 0.75 })).toBe(true);
    // Not on the bottom, and not round the board edge.
    expect(pourAt(fills, 'B', { x: 25, y: 17 })).toBe(false);
    expect(pourAt(fills, 'F', { x: 0.1, y: 17 })).toBe(false);
    // Both GND pads by thermal reliefs with spokes to spare.
    expect(r.conn.thermals.map((th) => th.padId).sort()).toEqual(['D1.1', 'J1.2']);
    for (const th of r.conn.thermals) expect(th.spokes).toBeGreaterThanOrEqual(2);
  });

  it('removes islands joined to nothing, and a stitching via brings them back', async () => {
    const { pourAt } = await import('./zones');
    const b = routed();
    // A closed ring of LED track on the top: the pour inside it is cut off.
    b.tracks.push(t('r1', 'F', 22.86, 2, 27, 2), t('r2', 'F', 27, 2, 27, 6), t('r3', 'F', 27, 6, 22.86, 6), t('r4', 'F', 22.86, 6, 22.86, 2), t('r5', 'F', 21.59, 6.35, 22.86, 6));
    b.zones = [
      { id: 'z1', layer: 'F', net: 'GND', outline: rect(0, 0, 30, 20), connect: 'thermal' },
      { id: 'z2', layer: 'B', net: 'GND', outline: rect(0, 0, 30, 20), connect: 'thermal' },
    ];
    let r = drc(b, NETS);
    expect(r.errors).toEqual([]);
    expect(pourAt(r.conn.fills, 'F', { x: 25, y: 4 })).toBe(false);
    expect(pourAt(r.conn.fills, 'B', { x: 25, y: 4 })).toBe(true);
    b.vias.push({ id: 'v1', at: { x: 25, y: 4 }, size: 0.6, drill: 0.3 });
    r = drc(b, NETS);
    expect(pourAt(r.conn.fills, 'F', { x: 24, y: 3 })).toBe(true);
    expect(r.errors).toEqual([]);
  });

  it('flags a pad held by a single spoke', () => {
    const b = routed();
    b.zones = [{ id: 'z1', layer: 'F', net: 'GND', outline: rect(0, 0, 30, 20), connect: 'thermal' }];
    // LED tracks pass right above and below D1's cathode (15.24, 13.97): only the left spoke is left.
    b.tracks.push(t('a1', 'F', 13, 12.7, 17.78, 12.7), t('a2', 'F', 17.78, 12.7, 17.78, 13.97), t('a3', 'F', 13, 15.24, 17, 15.24), t('a4', 'F', 17, 15.24, 17.78, 13.97));
    const r = drc(b, NETS);
    expect(r.conn.thermals.find((th) => th.padId === 'D1.1')?.spokes).toBe(1);
    expect(r.errors.map((e) => e.kind)).toEqual(['starved']);
    // Solid pads have no spokes to starve.
    b.zones[0].connect = 'solid';
    expect(drc(b, NETS).errors).toEqual([]);
  });
});
