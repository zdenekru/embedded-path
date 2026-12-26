import { describe, expect, it } from 'vitest';
import { AirRig, joinHose, portsOf, readAir, type AirState } from './air';
import { AIR_LEVELS, airScene, freshAir, type AirChallengeDef } from './airChallenges';
import { drawAir, hosePoints } from './airDraw';

const met = (d: AirChallengeDef, st: AirState): boolean[] => d.goals.map((g) => g.met(() => airScene(d, st), new AirRig(d.parts, st, d.block)));
const solved = (d: AirChallengeDef): AirState => { const st = freshAir(d); d.solve(st); return st; };
const level = (id: string): AirChallengeDef => AIR_LEVELS.find((d) => d.id === id)!;

describe('Air levels', () => {
  for (const d of AIR_LEVELS) {
    it(`${d.id}: the solution meets every goal but the one to play; the start, or a hose less, does not`, () => {
      expect(met(d, solved(d))).toEqual(d.goals.map((_, i) => i < d.goals.length - 1));
      expect(met(d, freshAir(d)).slice(0, -1)).toContain(false);
      for (const q of solved(d).hoses) {
        const cut = solved(d);
        cut.hoses = cut.hoses.filter((x) => x.a !== q.a || x.b !== q.b);
        expect(met(d, cut).slice(0, -1), `without ${q.a} – ${q.b}`).toContain(false);
      }
    });
    it(`${d.id}: out and back by hand meets the last goal`, () => {
      const st = solved(d);
      const rig = new AirRig(d.parts, st, d.block);
      rig.air = true;
      rig.wait(2000);
      const key = d.id === 'pnu-power-cut' ? '1V1.14' : '1V1';
      rig.set(key, true).wait(4000).set(key, false).wait(4000);
      expect(d.goals.at(-1)!.met(() => airScene(d, st), rig)).toBe(true);
    });
  }

  it('takes nothing but the right hoses for the first two levels', () => {
    for (const d of [level('pnu-first-air'), level('pnu-double')]) {
      const keys = d.parts.flatMap(portsOf).map((p) => p.key);
      const n = solved(d).hoses.length;
      const good = new Set<string>();
      const seen = new Set<string>();
      const name = (st: AirState): string => st.hoses.map((q) => [q.a, q.b].sort().join('–')).sort().join(' ');
      const go = (st: AirState, left: number): void => {
        if (!left) {
          const k = name(st);
          if (seen.has(k)) return;
          seen.add(k);
          if (met(d, st).slice(0, -1).every(Boolean)) good.add(k);
          return;
        }
        for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
          if (st.hoses.some((q) => [q.a, q.b].some((x) => x === keys[i] || x === keys[j]))) continue;
          go({ ...st, hoses: [...st.hoses, { a: keys[i], b: keys[j] }] }, left - 1);
        }
      };
      // The supply hose first: without it nothing can move.
      const st = freshAir(d);
      joinHose(st, '0Z1.2', '1V1.1');
      go(st, n - 1);
      expect([...good]).toEqual([name(solved(d))]);
    }
  });
});

describe('The air itself', () => {
  const d = level('pnu-double');
  it('pushes and pulls with the forces of the data sheet', () => {
    const rig = airScene(level('pnu-force'), { ...solved(level('pnu-force')), set: { bar: 6 } });
    expect(rig.set('1V1', true).wait(2500).cyl['1A1'].push).toBeCloseTo(294.5, 0);
  });
  it('needs its pilot pressure', () => {
    const p = level('pnu-power-cut');
    const st = solved(p);
    st.set.bar = 1.4;
    expect(airScene(p, st).set('1V1.14', true).wait(500).pos['1V1']).toBe(false);
    st.set.bar = 1.6;
    expect(airScene(p, st).set('1V1.14', true).wait(500).pos['1V1']).toBe(true);
  });
  it('a screw turned in makes it slower, and the other direction hardly notices', () => {
    const s = level('pnu-speed');
    const run = (v2: number, v3: number): number[] => {
      const st = solved(s);
      Object.assign(st.set, { '1V2': v2, '1V3': v3 });
      const r = airScene(s, st);
      const out = r.set('1V1', true).time((x) => x.out(), 9000);
      r.wait(2500);
      return [out, r.set('1V1', false).time((x) => x.in(), 9000)];
    };
    const [a, b, c] = [run(10, 10), run(10, 5), run(5, 10)];
    expect(b[0]).toBeGreaterThan(a[0] * 1.5);
    expect(c[1]).toBeGreaterThan(a[1] * 1.5);
    expect(Math.abs(c[0] - a[0])).toBeLessThan(a[0] * 0.25);
  });
  it('finds where it blows out', () => {
    const st = freshAir(d);
    const rig = new AirRig(d.parts, st);
    expect(rig.leak()).toBeNull();
    rig.air = true;
    expect(rig.leak()).toBeNull(); // the coupling of the service unit closes itself
    joinHose(st, '0Z1.2', '1V1.1');
    expect(rig.leak()).toBe('1V1.2');
    d.solve(st);
    expect(rig.leak()).toBeNull();
  });
  it('one hose per port; a saved bench is made to fit', () => {
    const st = freshAir(d);
    joinHose(st, '0Z1.2', '1V1.1');
    joinHose(st, '0Z1.2', '1V1.3');
    expect(st.hoses).toEqual([{ a: '0Z1.2', b: '1V1.3' }]);
    expect(joinHose(st, '0Z1.2', '0Z1.2')).toBe(false);
    expect(readAir({ hoses: [{ a: '0Z1.2', b: '9X9.1' }, { a: '1V1.4', b: '1A1.A' }], set: { bar: 99, x: 1 } }, d.parts, d.start)).toEqual({ hoses: [{ a: '1V1.4', b: '1A1.A' }], set: { bar: 8 } });
    expect(readAir('?', d.parts, d.start)).toBeNull();
  });
  it('is drawn without a hitch, any hose anywhere', () => {
    for (const x of AIR_LEVELS) {
      const ports = x.parts.flatMap(portsOf);
      for (const a of ports) for (const b of ports) if (a !== b) for (const [px, py] of hosePoints(a, b, 1)) expect(Number.isFinite(px + py)).toBe(true);
      const rig = new AirRig(x.parts, solved(x), x.block);
      rig.air = true;
      for (const style of ['real', 'plan'] as const) for (const on of [true, false]) {
        const svg = drawAir(rig.set('1V1', on).set('1V1.14', on).wait(400), style, { from: '1V1.1', to: { x: 3, y: 4 }, sel: rig.st.hoses[0], scale: true });
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
});
