import { describe, expect, it } from 'vitest';
import { NET_CHALLENGES } from '../cabinet/netChallenges';
import { freshCabinet, type CabinetState } from '../cabinet/model';
import { plcCabinetDef } from '../cabinet/plcSetup';
import { readFbd, lintFbd, parseFbd } from '../plc/fbd';
import { parse } from '../plc/ladder';
import { PLC_CHALLENGES, inLang, langsOf } from '../plc/plcChallenges';
import { tableRows } from '../plc/plants';
import { Rig, type AnyProgram } from '../plc/rig';
import { compile } from '../plc/st';
import { ask, gauges, plug, proofs, rowsLive, series, seriesProofs, unplug, type Exchange, type Failed, type PollTool } from './net';

const level = (id: string) => NET_CHALLENGES.find((d) => d.id === id)!;
function play(id: string, seed = 11): { st: CabinetState; say(now: number, o?: Partial<PollTool>): Exchange | Failed; met(): boolean[]; many(): { right: number; mixed: number; lost: number } } {
  const def = level(id);
  const st = freshCabinet(def.setup);
  st.net!.seed = seed;
  st.feed = true;
  let n = 0;
  return {
    st,
    say(now, o = {}) {
      Object.assign(st.net!.tool, o);
      const r = ask(st.net!, st.setup.net!, true, now, ++n);
      if (!('fail' in r)) st.net!.did.push(...proofs(st.net!, r, now));
      return r;
    },
    many() {
      const { sum } = series(st.net!, st.setup.net!, true, 0, n + 1);
      n += 20;
      st.net!.did.push(...seriesProofs(st.net!, sum));
      return sum;
    },
    met: () => def.goals.map((g) => g.met(st)),
  };
}
const regs = (r: Exchange | Failed): number[] => ('fail' in r ? [] : r.regs ?? []);

describe('old numbers', () => {
  it('one gauge says that it is not valid, one stands still, one is right, wherever they sit', () => {
    for (let seed = 0; seed < 12; seed++) {
      const g = play('mod-old-numbers', seed);
      const w = gauges(g.st.net!);
      const read = (now: number): number[][] => [1, 2, 3].map((i) => regs(g.say(now, { ip: `192.168.1.6${i}`, addr: 0, count: 3 })));
      const [a, b] = [read(5000), read(9000)];
      expect(a.map((r) => r[1] & 1).indexOf(1) + 1).toBe(w.invalid);
      expect(a.findIndex((r, i) => r[2] === b[i][2]) + 1).toBe(w.frozen);
      expect(Math.abs(a[w.good - 1][0] / 100 - w.bar)).toBeLessThan(0.03);
      Object.assign(g.st.net!.notes, { invalid: `${w.invalid}`, frozen: `${w.frozen}`, bar: `${a[w.good - 1][0] / 100}` });
      expect(g.met()).not.toContain(false);
    }
  });
});

describe('Modbus over UDP', () => {
  it('the compressor refuses TCP at once; the valve is silent on UDP', () => {
    const g = play('mod-udp-hello');
    expect(g.say(0)).toMatchObject({ fail: expect.stringContaining('Refused') });
    const quiet = g.say(0, { ip: '192.168.1.40', proto: 'udp' });
    expect(quiet).toMatchObject({ fail: expect.stringContaining('Timeout') });
    expect((quiet as Failed).req).toBeDefined();
    g.say(0, { proto: 'tcp' });
    const [hours] = regs(g.say(0, { ip: '192.168.1.45', proto: 'udp', addr: 2 }));
    Object.assign(g.st.net!.notes, { hours: `${hours}`, hands: '3' });
    expect(g.met()).not.toContain(false);
  });

  it('a bad line: lost and late answers as it comes, repeats and the number cure both', () => {
    const g = play('mod-udp-lost');
    const raw = g.many();
    expect(raw.lost).toBeGreaterThan(0);
    expect(raw.mixed).toBeGreaterThan(0);
    // Repeats alone still take a late answer for the new one.
    g.st.net!.tool.again = 3;
    expect(g.many().mixed).toBeGreaterThan(0);
    Object.assign(g.st.net!.tool, { again: 0, check: true });
    expect(g.many().mixed).toBe(0);
    expect(g.met()[2]).toBe(false);
    for (const again of [2, 3]) for (let i = 0; i < 20; i++) {
      g.st.net!.tool.again = again;
      expect(g.many(), `${again}`).toEqual({ right: 20, mixed: 0, lost: 0 });
    }
    expect(g.met()).not.toContain(false);
  });

  it('a late answer carries the old number', () => {
    const g = play('mod-udp-lost');
    const all = Array.from({ length: 16 }, () => g.say(0));
    const late = all.find((r) => 'mixed' in r) as Exchange;
    expect(late.mixed).toBe(late.res[0].bytes[1]);
    expect(late.res[0].bytes[1]).toBeLessThan(late.req[0].bytes[1]);
  });

  it('a relative order is carried out twice, an absolute one does no harm', () => {
    const g = play('mod-udp-twice');
    expect(regs(g.say(0, { addr: 4 }))).toEqual([60]);
    g.say(0, { fn: 6, addr: 5, value: 5 });
    expect(regs(g.say(0, { fn: 3, addr: 4 }))).toEqual([70]);
    g.st.net!.notes.rose = '1.0';
    g.say(0, { fn: 6, addr: 4, value: 65 });
    expect(regs(g.say(0, { fn: 3, addr: 4 }))).toEqual([65]);
    expect(g.met()).not.toContain(false);
  });

  it('two masters: the order is gone after a moment, until the compressor obeys one address only', () => {
    const g = play('mod-two-masters');
    const T = 1e6;
    g.say(T, { fn: 6, addr: 4, value: 65 });
    expect(regs(g.say(T + 500, { fn: 3, addr: 4, count: 4 }))).toEqual([65, 0, 10, 0]);
    expect(regs(g.say(T + 4000))).toEqual([80, 0, 20, 0]);
    g.st.net!.notes.who = '20';
    g.say(T + 5000, { fn: 6, addr: 7, value: 10 });
    g.say(T + 6000, { fn: 6, addr: 4, value: 65 });
    expect(g.met()[2]).toBe(false);
    expect(regs(g.say(T + 20000, { fn: 3, addr: 4 }))[0]).toBe(65);
    expect(g.met()).not.toContain(false);
    // Pulling the control room's cable out is no way to settle it.
    unplug(g.st.net!, 'OP1:lan');
    expect(g.met()[1]).toBe(false);
    // From another address the laptop is a stranger too.
    g.st.net!.pc.ip = '192.168.1.11';
    expect(g.say(T + 21000, { fn: 6, addr: 4, value: 70 })).toMatchObject({ ex: 4 });
  });

  it('TCP on the same bad line only takes longer', () => {
    const def = level('mod-udp-twice');
    const st = freshCabinet({ ...def.setup, net: { ...def.setup.net!, line: '.qa', nodes: [{ ...def.setup.net!.nodes[0], model: 'gauge', id: 'B1' }], cables: [['B1:lan', 'sw:1'], ['pc:lan', 'sw:5']] } });
    Object.assign(st.net!.tool, { proto: 'tcp', addr: 0 });
    const all = [1, 2, 3].map((n) => ask(st.net!, st.setup.net!, true, 0, n));
    expect(all.every((r) => 'regs' in r)).toBe(true);
    expect(all[1]).toMatchObject({ tries: 2 });
  });
});

describe('the cable comes out', () => {
  const def = PLC_CHALLENGES['mod-cable-out'];
  const vars = def.plant.net!.vars;
  const program = (l: string, x: string): AnyProgram => (l === 'st' ? compile(x, new Set(def.words), vars).prog! : l === 'fbd' ? readFbd(x) : parse(x).prog);
  const met = (l: string, x: string): boolean[] => {
    const p = program(l, x);
    return def.goals.map((g) => g.met(() => Rig.scene(def.plant, p), x));
  };
  it('has a right program in every language, and one to start from that is not', () => {
    for (const l of langsOf(def)) {
      const d = inLang(def, l);
      expect(met(l, d.solve), l).toEqual([true, true, true]);
      expect(met(l, d.start!), l).toContain(false);
    }
    const { blocks, skipped } = parseFbd(def.also!.fbd!);
    expect([skipped, lintFbd(blocks)]).toEqual([0, null]);
  });
  it('a lamp alone, or a valve alone, is not enough', () => {
    const L = '(DI1 | M1) DI2 = M1\n';
    expect(met('ladder', `${L}M1 AtSpeed = Valve\n(M1 | Pump !Closed) = Pump\nVacuum = DO1\n!Online = DO2`)[1]).toBe(false);
    expect(met('ladder', `${L}M1 Online AtSpeed = Valve\n(M1 | Pump !Closed) = Pump\nVacuum = DO1\n!Online = DO2`)[1]).toBe(false);
    expect(met('ladder', '')).toEqual([false, false, false]);
  });
  it('a cable pulled out in the plan counts just as well', () => {
    const d = plcCabinetDef(def);
    const st = freshCabinet(d.setup);
    d.solve(st);
    const rows = tableRows(def.plant.net!);
    const p = { sw: true, plc: true };
    const live = (): string[] => Object.keys(rowsLive(st.net!, d.setup.net!, p, rows));
    expect(live()).toContain('Online');
    unplug(st.net!, 'P1:lan');
    expect(live().sort()).toEqual(['Closed', 'Valve', 'WatchY1']);
    plug(st.net!, 'P1:lan', 'sw:2');
    const r = Rig.scene(def.plant, program('ladder', def.solve));
    r.link = { on: true, di: [true, true, false, false], out: [], ai: false, ao: false, net: rowsLive(st.net!, d.setup.net!, p, rows) };
    r.wait(9000);
    expect([r.m.run, r.m.sp]).toEqual([1, 1000]);
    r.link = { ...r.link, net: {} };
    r.wait(12000);
    expect([r.m.run, r.m.sp, r.m.bad]).toEqual([0, 0, 0]);
  });
});
