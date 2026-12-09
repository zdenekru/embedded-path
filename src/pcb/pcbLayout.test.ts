import { describe, expect, it } from 'vitest';
import { allPads, ipcWidth, trackRun, type Board, type Footprint, type Layer, type Pt, type Zone } from './model';
import { LAY_BLINK, LAY_FAN, LAY_WIDE, pcbCtx, startBoard, type PcbChallengeDef } from './pcbChallenges';

const padAt = (b: Board, id: string): Pt => {
  const p = allPads(b).find((q) => q.id === id);
  if (!p) throw new Error(`no pad ${id}`);
  return p.at;
};
/** Lays a track through the given points; a string is a pad id. */
function route(b: Board, layer: Layer, width: number, ...pts: (Pt | string)[]): void {
  const at = pts.map((p) => (typeof p === 'string' ? padAt(b, p) : p));
  for (let i = 1; i < at.length; i++) b.tracks.push({ id: `t${b.tracks.length + 1}`, layer, a: at[i - 1], b: at[i], width });
}
const P = (x: number, y: number): Pt => ({ x, y });
const put = (b: Board, ref: string, x: number, y: number, rot = 0): void => void Object.assign(b.footprints.find((f) => f.ref === ref) as Footprint, { x, y, rot });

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

describe('IPC-2221', () => {
  it('gives the usual widths for 1 oz outer copper, 10 °C', () => {
    expect(ipcWidth(1)).toBeCloseTo(0.3, 2);
    expect(ipcWidth(2)).toBeCloseTo(0.78, 2);
    expect(ipcWidth(3)).toBeCloseTo(1.37, 2);
    expect(ipcWidth(2, 10, 2)).toBeLessThan(ipcWidth(2) / 1.9);
  });
});

describe('PCB Layout', () => {
  it('lay-wide: the motor path must be wide, the LED may stay thin', () => {
    const lay = (w: number): Board => {
      const b = startBoard(LAY_WIDE);
      route(b, 'F', w, 'J1.1', P(10.16, 5.08), P(29.21, 5.08), 'J2.1');
      route(b, 'F', w, 'J1.2', P(11.43, 21.59), P(27.94, 21.59), 'J2.2');
      route(b, 'F', 0.25, 'R1.2', 'D1.2');
      return b;
    };
    const thin = lay(0.25);
    expect(pcbCtx(LAY_WIDE, thin).report.errors).toEqual([]);
    expect(unmet(LAY_WIDE, thin)).toEqual(['wide']);
    expect(LAY_WIDE.hint(pcbCtx(LAY_WIDE, thin)).text).toMatch(/too thin for 2 A.*0\.78 mm.*press W/);
    expect(unmet(LAY_WIDE, lay(0.5))).toEqual(['wide']);
    check(LAY_WIDE, lay(0.8));
  });

  it('W widens a whole run, from pad to pad', () => {
    const b = startBoard(LAY_WIDE);
    route(b, 'F', 0.25, 'J1.1', P(10.16, 5.08), P(29.21, 5.08), 'J2.1');
    route(b, 'F', 0.25, 'R1.2', 'D1.2');
    expect(trackRun(b, 't2').map((t) => t.id).sort()).toEqual(['t1', 't2', 't3']);
    expect(trackRun(b, 't4').map((t) => t.id)).toEqual(['t4']);
  });

  it('lay-fan: placed, the 1 A path at least 0.3 mm, with GND on the bottom', () => {
    const b = startBoard(LAY_FAN);
    expect(LAY_FAN.hint(pcbCtx(LAY_FAN, b)).text).toMatch(/drag J1, J2, Q1, D2, R1, R2, J3/);
    put(b, 'J1', 5.08, 8.89, 90);
    put(b, 'J2', 34.29, 8.89, 90);
    put(b, 'D2', 26.67, 11.43, 90);
    put(b, 'Q1', 29.21, 21.59);
    put(b, 'J3', 5.08, 24.13);
    put(b, 'R1', 13.97, 22.86);
    put(b, 'R2', 21.59, 22.86, 90);
    const W = 0.5;
    route(b, 'F', W, 'J1.1', 'J2.1');
    route(b, 'F', W, 'J2.2', P(34.29, 16.51), P(29.21, 16.51), 'Q1.2');
    route(b, 'F', 0.25, P(29.21, 16.51), 'D2.2');
    route(b, 'F', 0.25, 'J3.1', 'R1.1');
    route(b, 'F', 0.25, 'R1.2', P(20.32, 21.59), 'Q1.1');
    route(b, 'F', 0.25, 'R2.1', P(21.59, 21.59));
    const gnd = (w: number): void => route(b, 'B', w, 'J1.2', P(2.54, 13.97), P(2.54, 27.94), 'R2.2', P(27.94, 27.94), P(31.75, 24.13), 'Q1.3');
    gnd(0.25);
    route(b, 'B', 0.25, 'J3.2', P(5.08, 27.94));
    expect(unmet(LAY_FAN, b)).toEqual(['wide']);
    expect(LAY_FAN.hint(pcbCtx(LAY_FAN, b)).text).toMatch(/Q1\.3 and J1\.2.*Work out the width/);
    b.tracks = b.tracks.filter((t) => t.layer !== 'B' || t.width !== 0.25 || t.a.x === 5.08);
    gnd(W);
    check(LAY_FAN, b);
  });

  it('lay-blink: the 555 from scratch, C2 by the chip, GND poured below', () => {
    const b = startBoard(LAY_BLINK);
    put(b, 'U1', 20.32, 15.24);
    put(b, 'C2', 20.32, 7.62, 180);
    put(b, 'J1', 3.81, 7.62);
    put(b, 'R1', 30.48, 8.89, 90);
    put(b, 'R2', 34.29, 19.05, 90);
    put(b, 'C1', 29.21, 24.13, 90);
    put(b, 'R3', 11.43, 21.59, 90);
    put(b, 'D1', 6.35, 26.67);
    route(b, 'F', 0.25, 'J1.1', P(5.08, 5.08), P(29.21, 5.08), 'R1.1');
    route(b, 'F', 0.25, 'C2.1', P(22.82, 5.08));
    route(b, 'F', 0.25, 'U1.8', P(24.13, 8.93), 'C2.1');
    route(b, 'F', 0.25, 'U1.4', 'U1.8');
    route(b, 'F', 0.25, 'U1.7', 'R2.1');
    route(b, 'B', 0.25, 'U1.2', P(21.59, 13.97), 'U1.6');
    route(b, 'F', 0.25, 'R2.2', P(30.46, 24.13), 'C1.1', P(29.21, 21.59), 'U1.6');
    route(b, 'F', 0.25, 'U1.3', 'R3.1');
    route(b, 'F', 0.25, 'R3.2', 'D1.2');
    const zone: Zone = { id: 'z1', layer: 'B', net: 'GND', outline: [P(0.635, 0.635), P(39.365, 0.635), P(39.365, 29.365), P(0.635, 29.365)], connect: 'thermal' };
    b.zones = [zone];
    check(LAY_BLINK, b);

    // C2 at the far end of the board: not decoupling anything.
    const far = startBoard(LAY_BLINK);
    far.footprints = b.footprints.map((f) => (f.ref === 'C2' ? { ...f, x: 20.32, y: 26.67 } : { ...f }));
    expect(unmet(LAY_BLINK, far)).toContain('decoupled');
    expect(LAY_BLINK.hint(pcbCtx(LAY_BLINK, far)).text).toMatch(/C2 is not by the chip yet.*pin 8/);
  });

  it('lay-blink: C2 fits in more than one spot above the chip, but not beside pin 1 only', () => {
    const at = (x: number, y: number, rot: number): string[] => {
      const b = startBoard(LAY_BLINK);
      put(b, 'U1', 20.32, 15.24);
      put(b, 'C2', x, y, rot);
      return unmet(LAY_BLINK, b);
    };
    for (const x of [19.05, 20.32, 21.59]) expect(at(x, 7.62, 180), `x ${x}`).not.toContain('decoupled');
    // Turned the wrong way, its GND pad faces pin 8.
    expect(at(20.32, 7.62, 0)).toContain('decoupled');
    // Upright left of the chip, by pins 1 to 3 (as a player tried): pin 8 is across the chip.
    expect(at(12.7, 12.7, 90)).toContain('decoupled');
  });
});
