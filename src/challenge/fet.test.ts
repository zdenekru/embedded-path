import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import type { FetModel, Part } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { BATTERY, CHALLENGES } from './challenges';
import { Bench } from './testBench';

let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const led = (anode: HoleId, cathode: HoleId): Part => ({ id: `d${++n}`, kind: 'led', label: 'D', legs: [anode, cathode] });
const btn = (a: HoleId, b: HoleId): Part => ({ id: `b${++n}`, kind: 'button', label: 'PB', legs: [a, b], closed: false });
const fet = (model: FetModel, a: HoleId, b: HoleId): Part => ({ id: `q${++n}`, kind: 'fet', label: 'Q', legs: [a, b], fet: model });
const clone = (parts: Part[]): Part[] => parts.map((p) => ({ ...p }));
const probes = (red: HoleId, black: HoleId): MeterState => ({ ...newMeter(), mode: 'V', red: { hole: red }, black: { hole: black } });

describe('FET models', () => {
  it('2N7000: off below its threshold, fully on from a few volts, no gate current', () => {
    const at = (vg: number) => {
      // Gate from a divider; drain ← LED ← 470 Ω ← +; source on −.
      const r2 = (10000 * vg) / 9;
      const parts = [fet('2N7000', 'f10', 'f12'), wire('j10', 'bn10'), res(470, 'h14', 'h18'), wire('j18', 'bp18'), led('g14', 'g12'), res(10000 - r2 + 1, 'bp11', 'j11'), res(r2, 'i11', 'bn11')];
      const sim = simulate({ battery: BATTERY, parts });
      return { f: sim.fets.get(parts[0].id)!, ig: sim.current.get(`${parts[0].id}:g`) };
    };
    expect(at(1.5).f.region).toBe('off');
    expect(Math.abs(at(1.5).f.id)).toBeLessThan(1e-5);
    expect(at(9).f.region).toBe('ohmic');
    expect(at(9).f.vds).toBeLessThan(0.05);
    expect(at(9).ig).toBe(0);
  });

  it('turned round, the body diode conducts and the gate has no say', () => {
    const parts = [fet('2N7000', 'f12', 'f10'), wire('j10', 'bn10'), res(470, 'h14', 'h18'), wire('j18', 'bp18'), led('g14', 'g12')];
    const sim = simulate({ battery: BATTERY, parts });
    expect(sim.fets.get(parts[0].id)!.region).toBe('reversed');
    expect(sim.led.get(parts[4].id)).toBe('lit');
  });

  it('a P-channel MOSFET switches on with its gate below its source', () => {
    // IRF9540N G D S: source on +, drain → 470 Ω → LED → −, gate → 10 kΩ → −.
    const parts = [fet('IRF9540N', 'f10', 'f12'), wire('j12', 'bp12'), res(470, 'h11', 'h15'), led('g15', 'g16'), wire('j16', 'bn16'), res(10000, 'i10', 'bn9')];
    const sim = simulate({ battery: BATTERY, parts });
    const f = sim.fets.get(parts[0].id)!;
    expect(f.region).toBe('ohmic');
    expect(f.vgs).toBeGreaterThan(8);
    expect(sim.led.get(parts[3].id)).toBe('lit');
  });

  it('a JFET is on with its gate on its source, pinched with its gate below', () => {
    const run = (rs: number) => {
      const parts = [fet('2N5457', 'f10', 'f12'), res(470, 'h16', 'h13'), wire('j16', 'bp16'), led('g13', 'g10'), wire('j12', 'bn12'), rs ? res(rs, 'j11', 'bn14') : wire('j11', 'bn11')];
      return simulate({ battery: BATTERY, parts }).fets.get(parts[0].id)!;
    };
    expect(run(0).id).toBeGreaterThan(0.0025);
    expect(run(0).id).toBeLessThan(0.0035);
    expect(run(10000).id).toBeLessThan(3e-4);
    expect(run(10000).vgs).toBeLessThan(-1);
  });
});

describe('Unipolar Transistors', () => {
  it('FET-0-1: the button switches it, a floating gate keeps it on, a pull-down lets it go', () => {
    const def = CHALLENGES['fet-switch'];
    const b = btn('g7', 'g4');
    const parts = [fet('2N7000', 'f10', 'f12'), wire('j10', 'bn10'), led('g14', 'g12'), res(470, 'h14', 'h18'), wire('j18', 'bp18'), res(10000, 'h11', 'h7'), b, wire('j4', 'bp4')];
    const bench = new Bench(def, parts);
    expect(bench.goals().on).toBe(false);
    bench.act(() => (b.closed = true));
    expect(bench.goals().on).toBe(true);
    bench.act(() => (b.closed = false));
    expect(bench.goals().stays).toBe(true);
    // Without a pull-down, letting go does not turn it off.
    expect(bench.goals().pulldown).toBe(false);
    bench.act(() => parts.push(res(100000, 'j11', 'bn14')));
    expect(bench.sim.led.get(parts[2].id)).toBe('off');
    expect(bench.done()).toBe(true);
  });

  it('FET-0-2: nothing at 1.5 V, the glow at its threshold, fully on past 4 V', () => {
    const def = CHALLENGES['fet-threshold'];
    const parts = clone(def.initial!);
    const bench = new Bench(def, parts, probes('h21', 'h20'));
    const pot = bench.part('rv1');
    bench.act(() => (pot.pos = 1 - 1.5 / 9));
    expect(bench.goals().below).toBe(true);
    expect(bench.goals().edge).toBe(false);
    bench.act(() => (pot.pos = 1 - 2.3 / 9));
    expect(bench.goals().edge).toBe(true);
    expect(bench.sim.meter!.value!).toBeGreaterThan(2);
    expect(bench.sim.meter!.value!).toBeLessThan(2.6);
    bench.act(() => (pot.pos = 1 - 5 / 9));
    expect(bench.done()).toBe(true);
  });

  it('FET-0-3: the P-channel runs the motor from the + side and stops with a pull-up', () => {
    const def = CHALLENGES['fet-high'];
    const b = btn('g10', 'g7');
    const parts = [...clone(def.initial!), fet('IRF9540N', 'f10', 'f12'), wire('j12', 'bp12'), wire('h11', 'h17'), b, wire('j7', 'bn7')];
    const bench = new Bench(def, parts);
    bench.act(() => (b.closed = true));
    expect(bench.goals().run).toBe(true);
    // No pull-up: the gate floats and the motor keeps running.
    expect(bench.goals().stops).toBe(false);
    bench.act(() => parts.push(res(10000, 'i10', 'bp9')));
    bench.act(() => (b.closed = false));
    expect(bench.done()).toBe(true);
  });

  it('FET-1-1: the IRFZ44N sleeps on the 3.3 V pin, the IRLZ44N runs, the IRFZ44N runs from 9 V', () => {
    const def = CHALLENGES['lv-pin'];
    const parts = clone(def.initial!);
    const std = fet('IRFZ44N', 'f14', 'f16');
    const bench = new Bench(def, [...parts, std]);
    expect(bench.goals().std).toBe(true);
    expect(bench.goals().tenv).toBe(false);
    const logic = fet('IRLZ44N', 'f14', 'f16');
    bench.act(() => bench.circuit.parts.splice(bench.circuit.parts.indexOf(std), 1, logic));
    expect(bench.goals().logic).toBe(true);
    bench.act(() => {
      bench.circuit.parts.splice(bench.circuit.parts.indexOf(logic), 1, fet('IRFZ44N', 'f14', 'f16'));
      bench.part('w3').legs = ['i14', 'bp14'];
    });
    expect(bench.done()).toBe(true);
  });

  it('FET-2-1: the finished bridge spins the motor both ways and stops it', () => {
    const def = CHALLENGES['hb-spin'];
    const s2: Part = { id: 's2', kind: 'spdt', label: 'S2', legs: ['f26', 'f28'] };
    const parts = [
      ...clone(def.initial!),
      fet('IRF9540N', 'f18', 'f20'), wire('j20', 'bp20'), fet('IRLZ44N', 'f22', 'f24'), wire('j24', 'bn24'),
      wire('h19', 'h23'), wire('i18', 'i22'), s2, wire('j26', 'bp26'), wire('j28', 'bn28'), wire('g27', 'g22'), wire('e17', 'g19'),
    ];
    const bench = new Bench(def, parts);
    expect(bench.goals().stop).toBe(true);
    bench.act(() => (bench.part('s1').closed = true));
    expect(bench.goals().fwd).toBe(true);
    bench.act(() => {
      bench.part('s1').closed = false;
      bench.part('s2').closed = true;
    });
    expect(bench.done()).toBe(true);
    // One side's gates apart, both on: shoot-through burns them.
    const shoot = [...clone(def.initial!).filter((p) => p.id !== 'w4'), wire('i2', 'bn2'), wire('j6', 'bp6')];
    const sim = simulate({ battery: BATTERY, parts: shoot });
    expect(sim.newlyBurnt.length).toBeGreaterThan(0);
  });

  it('FET-3-1: the JFET lights the LED undriven, then pinches it off', () => {
    const def = CHALLENGES['jf-on'];
    const src = wire('j11', 'bn11');
    const parts = [fet('2N5457', 'f10', 'f12'), res(470, 'h16', 'h13'), wire('j16', 'bp16'), led('g13', 'g10'), wire('j12', 'bn12'), src];
    const bench = new Bench(def, parts);
    expect(bench.goals().on).toBe(true);
    bench.act(() => parts.splice(parts.indexOf(src), 1, res(10000, 'i11', 'bn14')));
    expect(bench.done()).toBe(true);
  });

  it('FET-3-2: the same current with 470 Ω and 2.2 kΩ, and it gives way at 4.7 kΩ', () => {
    const def = CHALLENGES['jf-steady'];
    const parts = clone(def.initial!);
    const load = res(470, 'h3', 'h8');
    const bench = new Bench(def, [...parts, load]);
    expect(bench.goals().small).toBe(true);
    const i470 = bench.sim.current.get('d1')!;
    bench.act(() => (load.ohms = 2200));
    expect(bench.goals().big).toBe(true);
    expect(Math.abs(bench.sim.current.get('d1')! - i470)).toBeLessThan(i470 * 0.05);
    bench.act(() => (load.ohms = 4700));
    expect(bench.done()).toBe(true);
  });
});

describe('Unipolar Transistors hints', () => {
  it('say something on an empty or prebuilt board, and after each step', () => {
    for (const id of ['fet-switch', 'fet-threshold', 'fet-high', 'lv-pin', 'hb-spin', 'jf-on', 'jf-steady']) {
      const def = CHALLENGES[id];
      const bench = new Bench(def, clone(def.initial ?? []), def.meter ? probes('h21', 'h20') : null);
      expect(def.hint(bench.ctx()).text.length, id).toBeGreaterThan(10);
      // A FET of the challenge's own kind dropped somewhere free.
      const tool = def.toolbox.find((t) => t.kind === 'fet');
      if (tool && tool.kind === 'fet') {
        bench.act(() => bench.circuit.parts.push(fet(tool.fet, 'a24', 'a26')));
        expect(def.hint(bench.ctx()).text.length, id).toBeGreaterThan(10);
      }
    }
  });
});
