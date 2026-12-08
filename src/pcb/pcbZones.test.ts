import { describe, expect, it } from 'vitest';
import { allPads, type Board, type Layer, type Pt, type Zone } from './model';
import { pcbCtx, startBoard, STI_BOTH, STI_ISLAND, stitchingVias, THR_SOLID, THR_STARVED, ZON_BELOW, ZON_POUR, ZON_SLOT, type PcbChallengeDef } from './pcbChallenges';

const padAt = (b: Board, id: string): Pt => allPads(b).find((q) => q.id === id)!.at;
function route(b: Board, layer: Layer, ...pts: (Pt | string)[]): void {
  const at = pts.map((p) => (typeof p === 'string' ? padAt(b, p) : p));
  for (let i = 1; i < at.length; i++) b.tracks.push({ id: `s${b.tracks.length + 1}`, layer, a: at[i - 1], b: at[i], width: 0.25 });
}
const P = (x: number, y: number): Pt => ({ x, y });
const via = (b: Board, x: number, y: number): void => void b.vias.push({ id: `v${b.vias.length + 1}`, at: P(x, y), size: 0.6, drill: 0.3 });
const whole = (b: Board, id: string, layer: Layer): Zone => ({
  id,
  layer,
  net: 'GND',
  outline: [P(0.635, 0.635), P(b.w - 0.635, 0.635), P(b.w - 0.635, b.h - 0.635), P(0.635, b.h - 0.635)],
  connect: 'thermal',
});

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

describe('Zones', () => {
  it('zon-pour: one GND zone over the board', () => {
    const b = startBoard(ZON_POUR);
    expect(pcbCtx(ZON_POUR, b).report.unrouted.map((l) => l.net)).toEqual(['GND']);
    expect(ZON_POUR.hint(pcbCtx(ZON_POUR, b)).text).toMatch(/Zone \(Z\)/);
    b.zones!.push(whole(b, 'z1', 'F'));
    check(ZON_POUR, b);
    // A GND track as well: the pour is not what joins it any more.
    route(b, 'F', 'D1.1', P(7.62, 13.97), 'J1.2');
    expect(unmet(ZON_POUR, b)).toEqual(['pour']);
  });

  it('zon-below: a bottom plane, the SMD cathode through a via', () => {
    const b = startBoard(ZON_BELOW);
    b.zones!.push(whole(b, 'z1', 'B'));
    expect(pcbCtx(ZON_BELOW, b).report.unrouted.map((l) => l.net)).toEqual(['GND']);
    expect(ZON_BELOW.hint(pcbCtx(ZON_BELOW, b)).text).toMatch(/SMD pad/);
    route(b, 'F', 'D1.1', P(15.24, 8.89));
    via(b, 15.24, 8.89);
    check(ZON_BELOW, b);
  });

  it('zon-slot: the bottom LED track splits the plane until it moves to the top', () => {
    const b = startBoard(ZON_SLOT);
    const r = pcbCtx(ZON_SLOT, b).report;
    expect(r.errors).toEqual([]);
    expect(r.unrouted.map((l) => l.net)).toEqual(['GND']);
    expect(ZON_SLOT.hint(pcbCtx(ZON_SLOT, b)).text).toMatch(/splits the plane/);
    b.tracks = b.tracks.filter((t) => t.layer !== 'B');
    route(b, 'F', 'R1.2', 'D1.2');
    check(ZON_SLOT, b);
  });

  it('thr-solid: switch the pour to thermal reliefs', () => {
    const b = startBoard(THR_SOLID);
    expect(pcbCtx(THR_SOLID, b).report.errors).toEqual([]);
    expect(unmet(THR_SOLID, b)).toEqual(['thermal']);
    b.zones![0].connect = 'thermal';
    check(THR_SOLID, b);
  });

  it('thr-starved: one spoke, until a track moves away', () => {
    const b = startBoard(THR_STARVED);
    const r = pcbCtx(THR_STARVED, b).report;
    expect(r.unrouted).toEqual([]);
    expect(r.errors.map((e) => e.kind)).toEqual(['starved']);
    expect(r.conn.thermals.find((th) => th.padId === 'D1.1')?.spokes).toBe(1);
    // +9V the long way round, clear of the cathode.
    b.tracks = b.tracks.filter((t) => !t.id.startsWith('p'));
    route(b, 'F', 'R1.1', P(19.05, 6.35), P(19.05, 13.97), P(6.35, 13.97), P(6.35, 8.89), 'J1.1');
    check(THR_STARVED, b);
  });

  it('sti-island: the island under R1 comes back with a stitching via', () => {
    const b = startBoard(STI_ISLAND);
    const r = pcbCtx(STI_ISLAND, b).report;
    expect(r.errors).toEqual([]);
    expect(r.unrouted).toEqual([]);
    expect(unmet(STI_ISLAND, b)).toEqual(['island']);
    via(b, 15.24, 6.35);
    check(STI_ISLAND, b);
  });

  it('sti-both: two pours and three stitching vias', () => {
    const b = startBoard(STI_BOTH);
    b.zones!.push(whole(b, 'z1', 'F'));
    expect(unmet(STI_BOTH, b)).toEqual(['both', 'stitched']);
    b.zones!.push(whole(b, 'z2', 'B'));
    via(b, 7.62, 8.89);
    via(b, 17.78, 8.89);
    expect(stitchingVias(pcbCtx(STI_BOTH, b), 'GND')).toBe(2);
    expect(STI_BOTH.hint(pcbCtx(STI_BOTH, b)).text).toMatch(/2 stitching vias/);
    via(b, 17.78, 1.27);
    check(STI_BOTH, b);
  });
});
