import { describe, expect, it } from 'vitest';
import { allPads, type Board, type Footprint, type Layer, type Pt } from './model';
import { FLN_FIRST, FLN_PLACE, FLN_SIDES, FLN_SMD, pcbCtx, type PcbChallengeDef } from './pcbChallenges';

/** A fresh board for a challenge, with its footprints as the challenge places them. */
function start(def: PcbChallengeDef): Board {
  return { w: def.board.w, h: def.board.h, footprints: def.footprints.map((f) => ({ ...f })), tracks: [], vias: [] };
}

const padAt = (b: Board, id: string): Pt => {
  const p = allPads(b).find((q) => q.id === id);
  if (!p) throw new Error(`no pad ${id}`);
  return p.at;
};

/** Lays a track through the given points; a string is a pad id. */
function route(b: Board, layer: Layer, ...pts: (Pt | string)[]): void {
  const at = pts.map((p) => (typeof p === 'string' ? padAt(b, p) : p));
  for (let i = 1; i < at.length; i++) b.tracks.push({ id: `t${b.tracks.length + 1}`, layer, a: at[i - 1], b: at[i], width: 0.25 });
}
const P = (x: number, y: number): Pt => ({ x, y });

function check(def: PcbChallengeDef, b: Board) {
  const ctx = pcbCtx(def, b);
  expect(ctx.report.errors).toEqual([]);
  expect(ctx.report.unrouted).toEqual([]);
  for (const g of def.goals) expect(g.met(ctx), g.label).toBe(true);
  expect(def.hint(ctx).level).toBe('good');
}

describe('First Lines', () => {
  it('fln-first: three tracks on the top', () => {
    const b = start(FLN_FIRST);
    expect(FLN_FIRST.goals.some((g) => g.met(pcbCtx(FLN_FIRST, b)))).toBe(false);
    route(b, 'F', 'J1.1', P(7.62, 6.35), 'R1.1');
    route(b, 'F', 'R1.2', P(21.59, 10.16), 'D1.2');
    route(b, 'F', 'D1.1', P(7.62, 13.97), 'J1.2');
    check(FLN_FIRST, b);
  });

  it('fln-place: wants the parts placed first', () => {
    const b = start(FLN_PLACE);
    const ctx = pcbCtx(FLN_PLACE, b);
    expect(FLN_PLACE.goals[0].met(ctx)).toBe(false);
    expect(FLN_PLACE.hint(ctx).text).toMatch(/drag J1, R1, R2, D1, D2/);
    const put = (ref: string, x: number, y: number) => Object.assign(b.footprints.find((f) => f.ref === ref) as Footprint, { x, y });
    put('J1', 3.81, 10.16);
    put('R1', 15.24, 5.08);
    put('R2', 15.24, 10.16);
    put('D1', 22.86, 17.78);
    put('D2', 15.24, 17.78);
    route(b, 'F', 'J1.1', P(7.62, 5.08), 'R1.1');
    route(b, 'F', 'R2.1', P(7.62, 10.16), P(7.62, 5.08));
    route(b, 'F', 'R1.2', P(26.67, 5.08), P(26.67, 15.24), 'D1.2');
    route(b, 'F', 'R2.2', P(20.32, 13.97), 'D2.2');
    route(b, 'F', 'J1.2', P(3.81, 17.78), 'D2.1', P(13.97, 20.32), P(21.59, 20.32), 'D1.1');
    check(FLN_PLACE, b);
  });

  it('fln-smd: tiny pads, top only', () => {
    const b = start(FLN_SMD);
    route(b, 'F', 'J1.1', P(5.08, 2.54), 'R1.1');
    route(b, 'F', 'R1.2', P(13.97, 2.54), P(13.97, 7.62), 'D1.2');
    route(b, 'F', 'D1.1', P(5.08, 7.62), 'J1.2');
    check(FLN_SMD, b);
  });

  it('fln-sides: ground on the bottom, through a via', () => {
    const b = start(FLN_SIDES);
    route(b, 'F', 'J1.1', P(5.08, 3.81), 'R1.1');
    route(b, 'F', 'R1.2', P(15.24, 3.81), P(15.24, 6.35), P(11.7625, 6.35), 'D1.2');
    // GND on top all the way: routed, but not below.
    const top = start(FLN_SIDES);
    top.tracks = b.tracks.map((t) => ({ ...t }));
    route(top, 'F', 'D1.1', P(13.6375, 10.16), P(5.08, 10.16), 'J1.2');
    const ctx = pcbCtx(FLN_SIDES, top);
    expect(ctx.report.unrouted).toEqual([]);
    expect(FLN_SIDES.goals[1].met(ctx)).toBe(false);
    expect(FLN_SIDES.hint(ctx).text).toMatch(/not underneath/);

    route(b, 'F', 'D1.1', P(15.24, 8.89));
    b.vias.push({ id: 'v1', at: P(15.24, 8.89), size: 0.6, drill: 0.3 });
    route(b, 'B', P(15.24, 8.89), P(13.97, 10.16), P(6.35, 10.16), 'J1.2');
    check(FLN_SIDES, b);
  });
});
