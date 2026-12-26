import { describe, expect, it } from 'vitest';
import { DRIVE_CAB_PRACTICE } from '../practice/driveCabPractice';
import { CAB_CHALLENGES } from './cabChallenges';
import { FAULT_CHALLENGES, METER_LEVEL } from './faultChallenges';
import { broken, checkMended, mendAll, nextCall, replace } from './mend';
import { measure, noteReading, type MeterMode } from './meter';
import { breakIt, callNow, freshCabinet, type CabinetState } from './model';
import { press, simulate } from './sim';

const C = CAB_CHALLENGES;
const live = (id: string, feed = true): CabinetState => {
  const st = freshCabinet(C[id].setup);
  st.feed = feed;
  simulate(st);
  return st;
};
const v = (st: CabinetState, a: string, b: string, m: MeterMode = 'vac'): number | null => measure(st, a, b, m).v;

describe('the multimeter', () => {
  it('reads a healthy cabinet', () => {
    const st = live('trm-meter');
    expect(v(st, 'X1L.b', 'X1N.b')).toBeCloseTo(230);
    expect(v(st, 'X1L.b', 'X1PE.b')).toBeCloseTo(230);
    expect(v(st, 'X1N.b', 'X1PE.b')).toBe(0);
    expect(v(st, 'G1.+', 'G1.-', 'vdc')).toBeCloseTo(24);
    expect(v(st, 'G1.-', 'G1.+', 'vdc')).toBeCloseTo(-24);
    expect(v(st, 'X1L.b', 'X1N.b', 'vdc')).toBe(0);
    expect(v(st, 'X2L.b', 'X2N.b')).toBeCloseTo(230);
    const t3 = live('trf-call-outs');
    expect(v(t3, 'X1L1.b', 'X1L2.b')).toBeCloseTo(398, 0);
  });
  it('measures resistance only on a dead circuit', () => {
    expect(measure(live('trm-meter'), 'X2L.b', 'X2N.b', 'ohm').live).toBe(true);
    const st = live('trm-meter', false);
    expect(v(st, 'X2L.b', 'X2N.b', 'ohm')).toBeGreaterThan(24);
    expect(v(st, 'X2L.b', 'X2N.b', 'ohm')).toBeLessThan(29);
    expect(measure(st, 'F1.1', 'F1.2', 'beep').beep).toBe(true);
    st.devs.find((d) => d.id === 'F1')!.st.on = false;
    expect(measure(st, 'F1.1', 'F1.2', 'beep').text).toBe('OL');
  });
  it('the meter level can be done with real readings alone', () => {
    const st = live('trm-meter');
    const see = (a: string, b: string, m: MeterMode): void => noteReading(st, a, b, m, measure(st, a, b, m));
    see('X1L.b', 'X1N.b', 'vac');
    see('X1PE.b', 'X1L.b', 'vac');
    see('X1N.b', 'X1PE.b', 'vac');
    see('G1.+', 'G1.-', 'vdc');
    st.feed = false;
    simulate(st);
    see('X1N.b', 'X1L.b', 'vac');
    see('F1.2', 'F1.1', 'beep');
    see('X2L.b', 'X2N.b', 'ohm');
    expect(METER_LEVEL.goals.filter((g) => !g.met(st)).map((g) => g.label)).toEqual([]);
  });
  it('a broken wire: voltage before it, none after it, all of it across it', () => {
    const st = live('trf-dead-end');
    expect(st.out.E1).toBe('off');
    expect(v(st, 'Q1.2', 'X1N.b')).toBeCloseTo(230);
    expect(v(st, 'X2L.t', 'X1N.b')).toBe(0);
    expect(v(st, 'Q1.2', 'X2L.t')).toBeCloseTo(230);
  });
  it('a broken neutral: 230 V on the blue terminal', () => {
    const st = live('trf-neutral');
    expect(v(st, 'X2L.b', 'X2N.b')).toBeCloseTo(0);
    expect(v(st, 'X2N.b', 'X1PE.b')).toBeCloseTo(230);
  });
  it('a dead heater: full voltage across it, OL with the feed off', () => {
    expect(v(live('trf-load'), 'X2L.b', 'X2N.b')).toBeCloseTo(230);
    expect(measure(live('trf-load', false), 'X2L.b', 'X2N.b', 'ohm').text).toBe('OL');
  });
  it('a missing phase: 115 V comes back through the load', () => {
    const st = live('trf-phase');
    expect(v(st, 'Q1.4', 'X1N.b')).toBeCloseTo(115, 0);
    expect(v(st, 'Q1.3', 'Q1.4')).toBeGreaterThan(300);
    expect(v(st, 'Q1.2', 'X1N.b')).toBeCloseTo(230);
  });
});

describe('mending', () => {
  const defs = [...FAULT_CHALLENGES.filter((d) => d.setup.mend), ...DRIVE_CAB_PRACTICE.filter((d) => d.setup.mend)];
  const start = (st: CabinetState): void => {
    for (const on of [true, false]) {
      press('start', on)(st);
      simulate(st);
    }
  };
  for (const def of defs) for (const [i, call] of def.setup.mend!.calls.entries()) {
    it(`${def.id} call ${i + 1}: it stands, the right part mends it, a wrong one is wasted`, () => {
      const st = freshCabinet(def.setup);
      for (const w of st.wires) delete w.bad;
      for (const d of st.devs) delete d.bad;
      st.dead = [];
      st.mend = { ...st.mend!, order: [i], at: 0 };
      breakIt(st);
      expect(broken(st)).toBe(true);
      st.feed = true;
      simulate(st);
      start(st);
      const runs = (): boolean => call.works.every((n) => ['on', 'rev'].includes(st.out[n]));
      expect(runs()).toBe(false);
      const healthy = st.wires.find((w) => !w.bad)!;
      expect(replace(st, { wire: healthy.id })).toBe(false);
      expect(st.mend!.waste).toBe(1);
      expect(checkMended(st)).toBe(false);
      const bad = st.wires.find((w) => w.bad);
      expect(replace(st, bad ? { wire: bad.id } : call.part ? { dev: call.part[0] } : { load: call.load! })).toBe(true);
      simulate(st);
      start(st);
      expect(runs()).toBe(true);
      expect(checkMended(st)).toBe(true);
    });
  }
  it('three calls one after another, never the same twice; kept in a save', () => {
    const st = freshCabinet(C['trf-call-outs'].setup);
    expect(new Set(st.mend!.order).size).toBe(3);
    expect(nextCall(st)).toBe(false);
    const again = JSON.parse(JSON.stringify(st)) as CabinetState;
    again.setup = st.setup;
    expect(callNow(again)).toEqual(callNow(st));
    mendAll(again);
    expect(again.mend!.done).toBe(3);
  });
});
