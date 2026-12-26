import { describe, expect, it } from 'vitest';
import { PLC_PRACTICE } from '../practice/plcPractice';
import { compile } from '../plc/st';
import { readFbd } from '../plc/fbd';
import { parse } from '../plc/ladder';
import { ANALOG_PLANTS, FREE_PLANTS, PLC_CHALLENGES } from '../plc/plcChallenges';
import { Rig, type Link } from '../plc/rig';
import { CAB_CHALLENGES } from './cabChallenges';
import { drawCabinet } from './cabinetDraw';
import { addWire, builder, contactKey, freshCabinet, outKey, type CabinetState } from './model';
import { BIN_ORDER } from './parts';
import { MACHINE, plcCabinetDef } from './plcSetup';
import { projectPlc } from './project';
import type { CabinetChallengeDef } from './rlyChallenges';
import { cabinetSandbox } from './sandbox';
import { drawSchematic } from './schematicDraw';
import { nets, simulate, wireChecks } from './sim';

const DEFS = [...Object.values(PLC_CHALLENGES), ...PLC_PRACTICE];
const solved = (d: CabinetChallengeDef): CabinetState => {
  const st = freshCabinet(d.setup);
  d.solve(st);
  simulate(st);
  return st;
};
const met = (d: CabinetChallengeDef, st: CabinetState): boolean[] => d.goals.map((g) => g.met(st));
const plcOf = (st: CabinetState) => st.devs.find((d) => d.type === 'patron')!;

/** The cabinet between a program and its machine, as the screen wires them. */
function live(d: CabinetChallengeDef, st: CabinetState): Rig {
  const p = d.plc!;
  const rig = new Rig(p.plant, p.lang === 'st' ? compile(p.solve, new Set(p.words)).prog! : p.lang === 'fbd' ? readFbd(p.solve) : parse(p.solve).prog);
  const load = st.setup.loads[0];
  const bits = (m = 0): boolean[] => [0, 1, 2, 3].map((i) => Boolean(m & (1 << i)));
  const tick = rig.tick.bind(rig);
  const wire = (): Link => {
    p.plant.read(rig.m).forEach((on, i) => (st.inputs[contactKey(i + 1)] = on));
    plcOf(st).st.po = rig.out.reduce((m, on, i) => m | (on ? 1 << i : 0), 0);
    simulate(st);
    const a = plcOf(st).st;
    return { on: Boolean(a.lit), di: bits(a.din), out: [1, 2, 3, 4].map((n) => st.out[outKey(load, n)] === 'on'), ai: st.out[outKey(load, 'ai')] === 'on', ao: st.out[outKey(load, 'ao')] === 'on' };
  };
  rig.link = wire();
  rig.tick = () => {
    tick();
    rig.link = wire();
  };
  return rig;
}

describe('PLC levels: wiring first', () => {
  for (const p of DEFS) {
    const d = plcCabinetDef(p);
    it(`${p.id}: the wiring is right only with every wire in place and none crossed`, () => {
      expect(met(d, freshCabinet(d.setup)).some(Boolean)).toBe(false);
      const st = solved(d);
      expect(met(d, st)).not.toContain(false);
      expect(Object.values(wireChecks(st)).every((c) => c.ok)).toBe(true);
      const own = st.wires.slice(d.setup.pre!.wires.length);
      for (const w of own) {
        const cut = structuredClone(st);
        cut.wires = cut.wires.filter((x) => x.id !== w.id);
        expect(met(d, cut), `without ${w.a} – ${w.b}`).toContain(false);
      }
      // Two terminals of the machine changed over.
      const strip = own.filter((w) => /^X2[IO]/.test(w.a));
      if (strip.length > 1) {
        const crossed = structuredClone(st);
        const [a, b] = strip.map((w) => crossed.wires.find((x) => x.id === w.id)!);
        [a.b, b.b] = [b.b, a.b];
        expect(met(d, crossed), 'crossed').toContain(false);
      }
      const back = structuredClone(st);
      for (const w of back.wires) for (const k of ['a', 'b'] as const) if (w[k] === 'G1.+') w[k] = 'G1.-'; else if (w[k] === 'G1.-') w[k] = 'G1.+';
      expect(met(d, back)[0], 'supply reversed').toBe(false);
    });
  }

  it('the program works the machine only through the wires', () => {
    const d = plcCabinetDef(PLC_CHALLENGES['plc-start-stop']);
    const st = solved(d);
    const r = live(d, st);
    r.wait(50).tap('i1');
    expect(r.works[0]).toBe(true);
    r.wait(300);
    expect(r.m.v0).toBeGreaterThan(0);
    // The output's wire comes off: the program still wants it on, the motor does not run.
    const w = st.wires.find((x) => x.a === 'X2O1.t')!;
    st.wires = st.wires.filter((x) => x !== w);
    r.wait(50);
    expect([r.on(1), r.works[0]]).toEqual([true, false]);
    addWire(st, w.a, w.b, w.color, w.cs);
    r.wait(50);
    expect(r.works[0]).toBe(true);
    // The wire of STOP (NC) comes off: it stops, as if pressed.
    st.wires = st.wires.filter((x) => x.a !== 'X2I2.t');
    r.wait(50);
    expect(r.on(1)).toBe(false);
    st.feed = false;
    r.wait(50);
    expect([r.link!.on, r.live]).toEqual([false, false]);
  });

  it('0–10 V arrives only on its own wire and with a common 0 V', () => {
    const p = PLC_CHALLENGES['st-fan'];
    const d = plcCabinetDef(p);
    const st = solved(d);
    const r = live(d, st);
    r.set('i1', 1).set('pot', 6).wait(200);
    expect(r.ai).toBeCloseTo(6, 1);
    expect(r.volts).toBeGreaterThan(1);
    st.wires = st.wires.filter((w) => w.b !== 'X2M.t');
    r.wait(50);
    expect([r.ai, r.volts]).toEqual([0, 0]);
  });

  it('a wrong wire has its price: 230 V on a terminal burns the PLC, +24 V on an output shorts the supply', () => {
    const d = plcCabinetDef(PLC_CHALLENGES['plc-start-stop']);
    const st = solved(d);
    addWire(st, 'F1.2', `${plcOf(st).id}.DI3`, 'red', 0.75);
    simulate(st);
    expect(plcOf(st).st.burnt).toBe(true);
    const two = solved(d);
    addWire(two, 'G1.+', `${plcOf(two).id}.DO1`, 'red', 0.75);
    plcOf(two).st.po = 1;
    simulate(two);
    expect(two.dcFault).toBe(true);
  });
});

describe('the free cabinet with a machine', () => {
  it('has a terminal and a place in both drawings for everything of every machine', () => {
    for (const p of [...FREE_PLANTS, ...ANALOG_PLANTS]) {
      const d = cabinetSandbox(BIN_ORDER, p);
      const st = freshCabinet(d.setup);
      const a = builder(st).put('patron', 1, 20);
      const sim = simulate(st);
      expect(drawCabinet(st, { float: null, ghost: null, rubber: null, selWire: null, selDev: null })).not.toMatch(/NaN|undefined/);
      const sch = drawSchematic(st, d.sch, sim, { wire: null, dev: null });
      expect(sch.svg).not.toMatch(/NaN|undefined/);
      for (const x of st.devs.filter((k) => k.fixed)) expect(d.sch.fixed[x.id], `${p.id} ${x.id}`).toBeDefined();
      const io = st.setup.loads.find((l) => l.id === MACHINE)!.io!;
      for (const i of io.di) expect(d.sch.fixed[i.pin.split('.')[0]].x).toBe(sch.pieces.find((q) => q.key === `${a.id}:in`)!.x + (i.n - 1) * 26);
      for (const o of io.out) expect(d.sch.fixed[o.pin.split('.')[0]].x).toBe(sch.pieces.find((q) => q.key === `${a.id}:out`)!.x + o.n * 26);
      expect(nets(st).f('X2P.t')).not.toBe(nets(st).f('X2I1.t'));
    }
  });

  it('a project file brings back machine, language and program, and leaves out what is not known', () => {
    const data = { machine: 'tank', plc: { lang: 'ladder', program: '!DI2 = DO1' } };
    expect(projectPlc(data, FREE_PLANTS, ['ladder'])).toEqual({ machine: FREE_PLANTS.find((p) => p.id === 'tank'), lang: 'ladder', program: '!DI2 = DO1', skipped: 0 });
    expect(projectPlc(data, [], [])).toEqual({ machine: null, lang: null, skipped: 0 });
    expect(projectPlc({ machine: 7, plc: 'x' }, FREE_PLANTS, ['ladder', 'st'])).toEqual({ machine: null, lang: null, skipped: 0 });
    expect(projectPlc({ plc: { lang: 'st', program: 'DO1 := DI1;' } }, FREE_PLANTS, ['st']).program).toBe('DO1 := DI1;');
  });

  it('every PLC level is in the cabinet, with its program', () => {
    for (const id of Object.keys(PLC_CHALLENGES)) expect(CAB_CHALLENGES[id].plc?.id).toBe(id);
  });
});
