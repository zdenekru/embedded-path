import { describe, expect, it } from 'vitest';
import { MOD_CHALLENGES } from '../cabinet/modChallenges';
import { freshCabinet } from '../cabinet/model';
import { simulate } from '../cabinet/sim';
import { PUMP_MS, alive, ask, decode, floatRegs, freshNet, linkMask, noteOk, parseIp, parseMask, plug, pressure, reach, regsFloat, unplug, world, type Exchange, type NetSetup, type NetState } from './net';

const comet: NetSetup = { nodes: [{ id: 'B1', name: 'B1', desc: '', model: 'comet', ip: '192.168.1.213', mask: '255.255.255.0' }], cables: [['B1:lan', 'sw:1'], ['pc:lan', 'sw:5']], tool: { ip: '192.168.1.213', addr: 49 } };
const vacuu: NetSetup = { nodes: [{ id: 'B2', name: 'B2', desc: '', model: 'vacuu', ip: '192.168.1.50', mask: '255.255.255.0' }], cables: [['B2:lan', 'sw:1'], ['pc:lan', 'sw:5']], tool: { ip: '192.168.1.50', addr: 40912, count: 3 } };
const ok = (r: ReturnType<typeof ask>): Exchange => {
  if ('fail' in r) throw new Error(r.fail);
  return r;
};
const raw = (f: Exchange['req']): number[] => f.flatMap((x) => x.bytes);
const read = (net: NetState, setup: NetSetup, o: Partial<NetState['tool']> = {}, now = 0): Exchange => {
  Object.assign(net.tool, o);
  return ok(ask(net, setup, true, now, 1));
};

describe('addresses', () => {
  it('reads addresses and masks', () => {
    expect(parseIp('192.168.1.10')).toBe(0xc0a8010a);
    for (const bad of ['', '1.2.3', '1.2.3.256', '1.2.3.4.5', 'a.b.c.d']) expect(parseIp(bad), bad).toBeNull();
    expect(parseMask('255.255.255.0')).toBe(0xffffff00);
    expect(parseMask('255.0.255.0')).toBeNull();
  });
  it('hears only what is plugged in, powered and in the same network', () => {
    const net = freshNet(comet, 1);
    const at = (power = true): boolean => 'node' in reach(net, comet, power, '192.168.1.213');
    expect(at()).toBe(true);
    expect(at(false)).toBe(false);
    for (const ip of ['10.0.0.25', '192.168.2.10', '192.168.1.213', 'x']) {
      net.pc.ip = ip;
      expect(at(), ip).toBe(false);
    }
    net.pc.ip = '192.168.1.10';
    // The laptop thinks B1 is near, B1 does not think so of the laptop.
    Object.assign(net.pc, { ip: '192.168.7.10', mask: '255.255.0.0' });
    expect(at()).toBe(false);
    Object.assign(net.pc, { ip: '192.168.1.10' });
    expect(at()).toBe(true);
    unplug(net, 'pc:lan');
    expect(at()).toBe(false);
  });
  it('powers the sensor from ports 1 to 4 only; the vacuum controller has its own lead', () => {
    const net = freshNet(comet, 1);
    const b1 = comet.nodes[0];
    expect(alive(net, b1, true)).toBe(true);
    expect(linkMask(net, comet, true)).toBe(0b10001);
    plug(net, 'B1:lan', 'sw:5');
    expect(net.cables).toHaveLength(1);
    expect(alive(net, b1, true)).toBe(false);
    plug(net, 'B1:lan', 'pc:lan');
    expect(alive(net, b1, true)).toBe(false);
    expect(plug(net, 'sw:1', 'sw:2')).toBe(false);
    const v = freshNet(vacuu, 1);
    plug(v, 'pc:lan', 'B2:lan');
    expect('node' in reach(v, vacuu, false, '192.168.1.50')).toBe(true);
  });
});

describe('Modbus TCP', () => {
  it('sends the question and the answer of the VACUU·SELECT manual, byte for byte', () => {
    const net = freshNet(vacuu, 1);
    Object.assign(net.tool, { unit: 1 });
    const x = ok(ask(net, vacuu, true, 0, 0));
    expect(raw(x.req)).toEqual([0, 0, 0, 0, 0, 6, 1, 3, 0x9f, 0xd0, 0, 3]);
    expect(raw(x.res).slice(0, 9)).toEqual([0, 0, 0, 0, 0, 9, 1, 3, 6]);
    expect(raw(x.res)).toHaveLength(15);
    // 992.0 mbar is 0x44780000: low half first.
    expect(floatRegs(992)).toEqual([0x4478, 0]);
    expect(x.regs).toEqual([...floatRegs(world(net).air)].reverse().concat(0x8000));
    expect(decode(x.regs!, 'floatLH')[0].text).toBe(String(world(net).air));
    expect(Number(decode(x.regs!, 'floatHL')[0].text)).toBeLessThan(1e-30);
    expect(decode(x.regs!, 'floatLH')[1].text).toBe('–');
  });
  it('reads tenths, and the neighbour when the tool counts from 1', () => {
    const net = freshNet(comet, 7);
    const w = world(net);
    expect(read(net, comet).regs).toEqual([Math.round(w.temp * 10)]);
    expect(read(net, comet, { addr: 50, base: 1 }).regs).toEqual([Math.round(w.temp * 10)]);
    expect(read(net, comet, { addr: 51, base: 1 }).regs).toEqual([Math.round(w.rh * 10)]);
    expect(read(net, comet, { addr: 50, base: 0 }).regs).toEqual([Math.round(w.rh * 10)]);
  });
  it('refuses with an exception', () => {
    const net = freshNet(comet, 7);
    const x = read(net, comet, { addr: 48 });
    expect(x.ex).toBe(2);
    expect(raw(x.res)).toEqual([0, 1, 0, 0, 0, 3, 1, 0x83, 2]);
    expect(read(net, comet, { addr: 49, fn: 4 }).ex).toBe(1);
    expect(read(net, comet, { fn: 3, count: 126 }).ex).toBe(3);
    for (const o of [{ addr: NaN }, { addr: -1 }, { addr: 0, base: 1 as const }]) {
      Object.assign(net.tool, { base: 0, count: 1 }, o);
      expect('fail' in ask(net, comet, true, 0, 1)).toBe(true);
    }
  });
  it('keeps floats and measures sensible numbers whatever the seed', () => {
    for (let s = 0; s < 400; s++) {
      const net = freshNet(vacuu, s);
      const w = world(net);
      expect(w.temp).toBeGreaterThanOrEqual(19);
      expect(w.temp).toBeLessThan(27);
      expect(w.rh).toBeGreaterThanOrEqual(35);
      expect(w.rh).toBeLessThan(60);
      expect(w.dew).toBeLessThan(w.temp);
      // Taken for humidity, the temperature is believable but far off.
      expect(w.rh - w.temp).toBeGreaterThan(5);
      expect(regsFloat(...floatRegs(w.vac))).toBeCloseTo(w.vac, 5);
      expect(pressure(net, 0)).toBe(w.air);
      net.pump = 1000;
      let p = Infinity;
      for (let now = 1000; now <= 1000 + PUMP_MS + 1000; now += 500) {
        const q = pressure(net, now);
        expect(q).toBeLessThanOrEqual(p);
        p = q;
      }
      expect(p).toBe(w.vac);
    }
  });
});

describe('levels', () => {
  it('start unsolved, and only the right numbers count in the notebook', () => {
    for (const def of MOD_CHALLENGES) {
      const st = freshCabinet(def.setup);
      expect(def.goals.some((g) => g.met(st)), def.id).toBe(false);
      def.solve(st);
      simulate(st);
      expect(def.goals.map((g) => g.met(st)), def.id).toEqual(def.goals.map(() => true));
      for (const n of def.net!.notes) {
        const v = st.net!.notes[n.id];
        st.net!.notes[n.id] = ` ${v.replace('.', ',')} `;
        expect(noteOk(st.net!, n)).toBe(true);
        for (const bad of ['', 'x', String(Number(v) * 10), String(Number(v) + 1)]) {
          st.net!.notes[n.id] = bad;
          expect(noteOk(st.net!, n), `${n.id} ${bad}`).toBe(false);
        }
        st.net!.notes[n.id] = v;
      }
    }
  });
  it('really answers what the notebook wants, over the solved network', () => {
    for (const def of MOD_CHALLENGES) {
      const st = freshCabinet(def.setup);
      def.solve(st);
      simulate(st);
      const on = st.devs.some((d) => d.type === 'esw' && d.st.lit);
      expect(on, def.id).toBe(true);
      expect('fail' in ask(st.net!, def.setup.net!, on, 0, 1), def.id).toBe(false);
    }
  });
  it('the switch stays dark the wrong way round, and dies on 230 V', () => {
    const def = MOD_CHALLENGES[1];
    const st = freshCabinet(def.setup);
    st.feed = true;
    const [p, m] = st.wires.slice(-2);
    [p.b, m.b] = [m.b, p.b];
    simulate(st);
    const sw = st.devs.find((d) => d.type === 'esw')!;
    expect(sw.st.lit).toBe(false);
    expect(sw.st.burnt).toBeFalsy();
    p.a = 'F1.2';
    simulate(st);
    expect(sw.st.burnt).toBe(true);
  });
});
