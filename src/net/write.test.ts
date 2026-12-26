import { describe, expect, it } from 'vitest';
import { MOD_CHALLENGES } from '../cabinet/modChallenges';
import { freshCabinet } from '../cabinet/model';
import { plcCabinetDef } from '../cabinet/plcSetup';
import { lintFbd, parseFbd, readFbd } from '../plc/fbd';
import { parse } from '../plc/ladder';
import { PLC_CHALLENGES, inLang, langsOf } from '../plc/plcChallenges';
import { Rig, type AnyProgram } from '../plc/rig';
import { compile } from '../plc/st';
import { VALVE_MS } from './devices';
import { ask, freshNet, plug, proofs, rowOk, rowState, rowsLive, unplug, type Exchange, type Live, type NetState, type PollTool } from './net';

const valve = MOD_CHALLENGES.find((d) => d.id === 'mod-open-valve')!;
const setup = valve.setup.net!;
const down = PLC_CHALLENGES['mod-pump-down'];
const say = (net: NetState, now: number, o: Partial<PollTool>): Exchange => {
  Object.assign(net.tool, o);
  const r = ask(net, setup, true, now, 7);
  if ('fail' in r) throw new Error(r.fail);
  net.did.push(...proofs(net, r));
  return r;
};

describe('writing a register', () => {
  it('sends function 06 and gets the same message back', () => {
    const x = say(freshNet(setup, 1), 0, { fn: 6, addr: 0, value: 600 });
    expect(x.req.flatMap((f) => f.bytes)).toEqual([0, 7, 0, 0, 0, 6, 1, 6, 0, 0, 2, 0x58]);
    expect(x.res).toEqual(x.req);
  });

  it('moves the valve only once the network is in control, and takes its time', () => {
    const net = freshNet(setup, 1);
    const at = (now: number): number => say(net, now, { fn: 3, addr: 1, count: 1 }).regs![0];
    say(net, 0, { fn: 6, addr: 0, value: 600 });
    expect(at(60000)).toBe(0);
    expect(net.did).not.toContain('Y1 at 600');
    say(net, 60000, { fn: 6, addr: 2, value: 1 });
    expect(at(60000 + VALVE_MS * 0.3)).toBe(300);
    expect(net.did).not.toContain('Y1 at 600');
    expect(at(60000 + VALVE_MS)).toBe(600);
    expect(net.did).toContain('Y1 at 600');
    // Turned round halfway it starts from where it is.
    say(net, 70000, { fn: 6, addr: 0, value: 0 });
    say(net, 70000 + VALVE_MS * 0.3, { fn: 6, addr: 0, value: 1000 });
    expect(at(70000 + VALVE_MS * 0.3)).toBe(300);
  });

  it('refuses a number out of range, a register to read only, one that is not there, and changes nothing', () => {
    const net = freshNet(setup, 1);
    for (const [addr, value, ex] of [[0, 1200, 3], [1, 5, 2], [9, 5, 2], [2, 2, 3]]) expect(say(net, 0, { fn: 6, addr, value }).ex, `${addr}`).toBe(ex);
    expect(net.valves).toBeUndefined();
    expect(net.did).toContain('Y1 no 0 ex3');
    Object.assign(net.tool, { fn: 6, addr: 0, value: 70000 });
    expect(ask(net, setup, true, 0, 1)).toHaveProperty('fail');
  });

  it('level 4 can be done with the tool alone', () => {
    const st = freshCabinet(valve.setup);
    const net = st.net!;
    st.feed = true;
    expect(valve.goals.some((g) => g.met(st))).toBe(false);
    say(net, 0, { fn: 6, addr: 0, value: 600 });
    say(net, 0, { fn: 6, addr: 2, value: 1 });
    say(net, 9000, { fn: 3, addr: 0, count: 4 });
    say(net, 9000, { fn: 6, addr: 0, value: 1200 });
    net.notes.refused = '3';
    expect(valve.goals.map((g) => g.met(st))).not.toContain(false);
  });
});

const program = (lang: string, text: string): AnyProgram => (lang === 'st' ? compile(text, new Set(down.words), down.plant.net!.vars).prog! : lang === 'fbd' ? readFbd(text) : parse(text).prog);
const met = (lang: string, text: string): boolean[] => {
  const p = program(lang, text);
  return down.goals.map((g) => g.met(() => Rig.scene(down.plant, p), text));
};

describe('pump down: a program on the network', () => {
  it('has a right program in every language', () => {
    expect(langsOf(down)).toEqual(['ladder', 'st', 'fbd']);
    for (const l of langsOf(down)) expect(met(l, inLang(down, l).solve), l).toEqual(down.goals.map(() => true));
    const { blocks, skipped } = parseFbd(down.also!.fbd!);
    expect([skipped, lintFbd(blocks)]).toEqual([0, null]);
    for (const b of blocks) expect(down.fbs).toContain(b.t);
  });

  const LATCH = '(DI1 | M1) DI2 = M1\n';
  const WRONG: [string, string][] = [
    ['the valve opens with the pump', `${LATCH}M1 = Valve\n(M1 | Pump !Closed) = Pump\nVacuum = DO1`],
    ['the pump stops with the valve', `${LATCH}M1 AtSpeed = Valve\nM1 = Pump\nVacuum = DO1`],
    ['the pump never stops', `${LATCH}M1 AtSpeed = Valve\n(M1 | Pump) = Pump\nVacuum = DO1`],
    ['the lamp says open, not vacuum', `${LATCH}M1 AtSpeed = Valve\n(M1 | Pump !Closed) = Pump\nValve = DO1`],
    ['the valve stays open without the pump', `${LATCH}M1 (AtSpeed | Valve) = Valve\n(M1 | Pump !Closed) = Pump\nVacuum = DO1`],
  ];
  for (const [why, text] of WRONG) it(`${why}: not accepted`, () => expect(met('ladder', text)).toContain(false));

  it('Structured Text knows the network variables: what comes in cannot be written, none is declared again', () => {
    const { vars } = down.plant.net!;
    expect(compile('Pump := AtSpeed;', undefined, vars).error).toBeNull();
    expect(compile('AtSpeed := TRUE;', undefined, vars).error?.line).toBe(1);
    expect(compile('VAR\n Pump : BOOL;\nEND_VAR\nPump := TRUE;', undefined, vars).error?.line).toBe(2);
    expect(compile('Pump := TRUE;').error).not.toBeNull();
  });

  it('a line of the table that leads nowhere leaves its variable as it was; a pump without orders runs on', () => {
    const r = Rig.scene(down.plant, program('ladder', down.solve));
    const rows = Object.fromEntries(down.plant.net!.vars.map((v) => [v.v, v]));
    const link = { on: true, di: [true, true, false, false], out: [], ai: false, ao: false };
    r.link = { ...link, net: { Pump: rows.Pump } };
    r.wait(6000);
    expect([r.m.run, r.bit('AtSpeed'), r.m.sp]).toEqual([1, false, 0]);
    // The cable comes out, then STOP: the program says stop, nobody hears it.
    r.link = { ...link, di: [false, false, false, false], net: {} };
    r.wait(6000);
    expect([r.bit('Pump'), r.m.run]).toEqual([false, 1]);
  });
});

describe('the PLC’s table', () => {
  const d = plcCabinetDef(down);
  const net0 = d.setup.net!;
  const { vars } = down.plant.net!;
  const m = down.plant.fresh();
  const live: Live = { regs: (n) => down.plant.net!.regs(m, n.id), write: (n, a, v) => down.plant.net!.write(m, n.id, a, v) };
  const all = { sw: true, plc: true };
  const row = (v: string) => vars.find((x) => x.v === v)!;

  it('counts from 0, the pump’s manual from 1: straight from the manual it does not work', () => {
    const net = freshNet(net0, 1);
    plug(net, 'A1:lan', 'sw:1');
    net.map = { Pump: { node: 'P1', addr: 1, bit: 0, on: 1 }, AtSpeed: { node: 'P1', addr: 2, bit: 1, on: 1 } };
    expect(rowState(net, net0, all, live, row('Pump')).ok).toBe(false);
    expect([rowOk(net, row('Pump')), rowOk(net, row('AtSpeed'))]).toEqual([false, false]);
    net.map.Pump.addr = 0;
    expect([rowState(net, net0, all, live, row('Pump')).ok, rowOk(net, row('Pump'))]).toEqual([true, true]);
  });

  it('works only with cable, switch and PLC', () => {
    const st = freshCabinet(d.setup);
    d.solve(st);
    const net = st.net!;
    const n = (p = all): number => Object.keys(rowsLive(net, net0, p, vars)).length;
    expect(n()).toBe(vars.length);
    expect(n({ sw: false, plc: true })).toBe(0);
    expect(n({ sw: true, plc: false })).toBe(0);
    unplug(net, 'Y1:lan');
    expect(n()).toBe(3);
    unplug(net, 'A1:lan');
    expect(n()).toBe(0);
  });

  it('the laptop sees and works the same machine', () => {
    const net = freshNet(net0, 1);
    Object.assign(net.tool, { fn: 6, ip: '192.168.1.41', addr: 0, value: 1 });
    expect(ask(net, net0, all, 0, 1, live)).toHaveProperty('wrote');
    expect(m.run).toBe(1);
    net.tool.ip = '192.168.1.50';
    plug(net, 'A1:lan', 'sw:1');
    expect(ask(net, net0, all, 0, 1, live)).toHaveProperty('fail');
  });
});
