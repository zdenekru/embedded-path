import { describe, expect, it } from 'vitest';
import { addDevice, addWire, freeSpot, freshCabinet, type CabinetState } from './model';
import { breakers, simulate, tryOut, wireChecks, input, press, selector } from './sim';
import { bentPath } from './cabinetDraw';
import { drawSchematic, pieces, schRoute, sheetRef, turnPin } from './schematicDraw';
import { drawCabinet } from './cabinetDraw';
import { CAB_CHALLENGES, type CabinetChallengeDef } from './rlyChallenges';
import { PARTS } from './parts';

const C = CAB_CHALLENGES;
function solved(def: CabinetChallengeDef): CabinetState {
  const st = freshCabinet(def.setup);
  def.solve(st);
  simulate(st);
  return st;
}
const dev = (st: CabinetState, type: string, n = 0) => st.devs.filter((d) => d.type === type)[n];
const unmet = (def: CabinetChallengeDef, st: CabinetState) => def.goals.filter((g) => !g.met(st)).map((g) => g.label);

describe('cabinet challenges', () => {
  for (const def of Object.values(C)) {
    it(`${def.id}: the panel builder's answer meets every goal`, () => {
      const st = solved(def);
      expect(unmet(def, st)).toEqual([]);
      const bad = Object.entries(wireChecks(st)).filter(([, c]) => !c.ok);
      expect(bad).toEqual([]);
    });
    it(`${def.id}: no two parts of the answer overlap on a rail (real widths)`, () => {
      const st = solved(def);
      for (const a of st.devs) for (const b of st.devs) {
        if (a === b || a.rail !== b.rail) continue;
        const apart = a.x + PARTS[a.type].w <= b.x + 1e-6 || b.x + PARTS[b.type].w <= a.x + 1e-6;
        expect(apart, `${a.name} ${a.label ?? ''} / ${b.name} ${b.label ?? ''}`).toBe(true);
      }
    });
    it(`${def.id}: an empty cabinet meets nothing`, () => {
      const st = freshCabinet(def.setup);
      expect(def.goals.filter((g) => g.met(st))).toEqual([]);
    });
    it(`${def.id}: only bin parts, every part has a schematic place`, () => {
      const st = solved(def);
      for (const d of st.devs.filter((x) => !x.fixed)) expect(def.bin, d.type).toContain(d.type);
      const ps = pieces(st, def.sch);
      for (const p of ps) {
        expect(p.x, p.key).toBeGreaterThan(0);
        expect(p.y, p.key).toBeLessThan(560);
      }
      for (const f of Object.keys(def.sch.fixed)) expect(st.devs.some((d) => d.id === f), f).toBe(true);
    });
  }

  it('numbers the cable cores first, then the wires', () => {
    const st = solved(C['rly-three-phases']);
    expect(st.cores.map((c) => c.num)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(st.wires[0].num).toBe(10);
  });

  it('RLY-0-1: the lamp needs the breaker; wrong colour and thickness are caught', () => {
    const def = C['rly-first-rail'];
    const st = solved(def);
    const f = dev(st, 'mcb1');
    const w = st.wires.find((x) => x.a === `${f.id}.2`)!;
    w.cs = 0.5; // a breaker clamps 0.75–25 mm² (OEZ LTE), and 0.5 mm² is too thin for B6
    expect(wireChecks(st)[w.id].problems.length).toBeGreaterThanOrEqual(2);
    w.cs = 1;
    w.color = 'black'; // control after F1 is red
    expect(wireChecks(st)[w.id].problems.join()).toMatch(/red|červ/i);
    const feed = st.wires.find((x) => x.a === 'X1L.b')!;
    feed.cs = 1.5; // before F1 only the 16 A fuse: 2.5 mm²
    expect(wireChecks(st)[feed.id].ok).toBe(false);
    // Bypassing F1 lights the lamp but fails "fed through F1".
    const st2 = freshCabinet(def.setup);
    const h = addDevice(st2, 'lamp', 1, 20);
    addDevice(st2, 'mcb1', 0, 30);
    addWire(st2, 'X1L.b', `${h.id}.X1`, 'red', 2.5);
    addWire(st2, `${h.id}.X2`, 'X1N.b', 'lblue', 0.75);
    expect(def.goals[0].met(st2)).toBe(true);
    expect(def.goals[1].met(st2)).toBe(false);
  });

  it('RLY-0-2: the change-over contact swaps the lamps', () => {
    const st = solved(C['rly-coil-contact']);
    const on = tryOut(st, [press('start', true)]).st;
    expect(dev(on, 'lamp').st.lit).toBe(true);
    expect(dev(on, 'lampRed').st.lit).toBeFalsy();
    const off = tryOut(st, []).st;
    expect(dev(off, 'lampRed').st.lit).toBe(true);
  });

  it('RLY-0-1: wired is not enough, the feed must go on; one rail', () => {
    const def = C['rly-first-rail'];
    const st = solved(def);
    expect(def.goals.every((g) => g.met(st))).toBe(true);
    st.feed = false;
    simulate(st);
    expect(def.goals[def.goals.length - 1].met(st)).toBe(false);
    expect(drawCabinet(st, { float: null, ghost: null, rubber: null, selWire: null, selDev: null })).not.toContain('NaN');
    expect(st.devs.every((d) => d.rail === 0)).toBe(true);
  });

  it('RLY-0-3: the 24 V comes from G1 out through the float and back to the coil; 230 V on the coil burns it', () => {
    const def = C['rly-signal-in'];
    const st = solved(def);
    const up = tryOut(st, [input('float', true)]).st;
    expect(up.out.KM10).toBe('on');
    expect(dev(up, 'psu').st.lit).toBe(true);
    expect(tryOut(st, []).st.out.KM10).toBe('off');
    // No 230 V for G1 (F1 off): no 24 V, the coil stays out even with the float up.
    expect(dev(tryOut(st, [breakers('mcb1', false), input('float', true)]).st, 'relay24').st.coil).toBeFalsy();
    // A short on G1's output shuts it off, and it comes back once the short is gone.
    const g = dev(st, 'psu');
    const sh = addWire(st, `${g.id}.+`, `${g.id}.-`, 'dblue', 0.5);
    const sc = tryOut(st, [input('float', true)]);
    expect(sc.st.dcFault).toBe(true);
    expect(sc.st.out.KM10).toBe('off');
    st.wires = st.wires.filter((w) => w !== sh);
    expect(tryOut(st, [input('float', true)]).st.out.KM10).toBe('on');
    const st2 = freshCabinet(def.setup);
    const f = addDevice(st2, 'mcb1', 0, 30);
    const k = addDevice(st2, 'relay24', 1, 20);
    addWire(st2, 'X1L.b', `${f.id}.1`, 'black', 2.5);
    addWire(st2, `${f.id}.2`, `${k.id}.A1`, 'red', 1);
    addWire(st2, `${k.id}.A2`, 'X1N.b', 'lblue', 0.75);
    for (const d of st2.devs) d.locked = true;
    const r = tryOut(st2, []);
    expect(dev(r.st, 'relay24').st.burnt).toBe(true);
    // A 24 V signal wire must be dark blue.
    const w = st.wires.find((x) => x.a.endsWith('.+'))!;
    w.color = 'red';
    expect(wireChecks(st)[w.id].ok).toBe(false);
  });

  it('RLY-0-4: three phases run the heater; a short trips, a coil between phases burns', () => {
    const def = C['rly-three-phases'];
    const st = solved(def);
    expect(tryOut(st, [selector('S1', true)]).st.out.E1).toBe('on');
    const feed = st.wires.find((x) => x.a === 'X1L1.b')!;
    feed.cs = 2.5; // before Q1 only the 25 A fuse protects it: 4 mm²
    expect(wireChecks(st)[feed.id].need).toBe(4);
    expect(wireChecks(st)[feed.id].ok).toBe(false);

    const st2 = solved(def);
    st2.feed = true;
    for (const d of st2.devs) if (d.type === 'mcb1' || d.type === 'mcb3') d.st.on = true;
    const f = dev(st2, 'mcb1');
    addWire(st2, `${f.id}.2`, 'X1N.b', 'red', 1);
    const r = simulate(st2);
    expect(f.st.on).toBe(false);
    expect(r.events.length).toBe(1);

    const st3 = freshCabinet(def.setup);
    st3.feed = true;
    addWire(st3, 'X1L1.b', 'X1N.b', 'black', 4);
    simulate(st3);
    expect(st3.fuse).toBe(true);

    const st4 = freshCabinet(def.setup);
    st4.feed = true;
    const km = addDevice(st4, 'km', 1, 0);
    addWire(st4, 'X1L1.b', `${km.id}.A1`, 'black', 1);
    addWire(st4, 'X1L2.b', `${km.id}.A2`, 'black', 1);
    simulate(st4);
    expect(km.st.burnt).toBe(true);
  });

  it('RLY-1-1: without the hold contact the pump stops when START is released', () => {
    const def = C['rly-self-holding'];
    const st = solved(def);
    const km = dev(st, 'km');
    st.wires = st.wires.filter((w) => w.a !== `${km.id}.14`);
    expect(tryOut(st, [press('start', true)]).st.out.M1).toBe('on');
    expect(def.goals[0].met(st)).toBe(false);
  });

  it('RLY-2-1: without the interlock both pumps run', () => {
    const def = C['rly-interlock'];
    const st = solved(def);
    const k1 = dev(st, 'km', 0);
    const k2 = dev(st, 'km', 1);
    // Bridge both NC contacts: no more interlock.
    addWire(st, `${k1.id}.21`, `${k1.id}.22`, 'red', 0.75);
    addWire(st, `${k2.id}.21`, `${k2.id}.22`, 'red', 0.75);
    const r = tryOut(st, [selector('S1', true), selector('S2', true)]).st;
    expect(r.out.M1).toBe('on');
    expect(r.out.M2).toBe('on');
    expect(def.goals[2].met(st)).toBe(false);
  });

  it('draws the red pilot light red, the selector at 0 turned left', () => {
    const st = solved(C['rly-coil-contact']);
    st.feed = true;
    simulate(st);
    const svg = drawCabinet(st, { float: null, ghost: null, rubber: null, selWire: null, selDev: null });
    expect(svg).toContain('#ff9a8a'); // H2 lit red at rest
    const st2 = solved(C['rly-three-phases']);
    const o = { float: null, ghost: null, rubber: null, selWire: null, selDev: null };
    expect(drawCabinet(st2, o)).toContain('transform:rotate(-45deg)');
    // Turned to I: the knob animates a quarter turn from 0, then rests at +45°.
    dev(st2, 'sel').st.on = true;
    expect(drawCabinet(st2, o)).toMatch(/--knob-from:-45deg;--knob-to:45deg;animation:cab-knob/);
  });

  it('turns schematic symbols a quarter at a time, and routes their sideways wires', () => {
    expect(turnPin({ x: 10, y: -20, dir: -1 }, 10, 0, 1)).toEqual({ x: 30, y: 0, dir: 1, h: true });
    expect(turnPin({ x: 10, y: -20, dir: -1 }, 10, 0, 2)).toEqual({ x: 10, y: 20, dir: 1 });
    expect(turnPin({ x: 10, y: -20, dir: -1 }, 10, 0, 4)).toEqual({ x: 10, y: -20, dir: -1 });
    const pts = schRoute({ x: 30, y: 0, dir: 1, h: true }, { x: 100, y: 60, dir: -1 });
    expect(pts[0]).toEqual({ x: 30, y: 0, dir: 1, h: true });
    expect(pts.at(-1)).toEqual({ x: 100, y: 60, dir: -1 });
    for (let i = 1; i < pts.length; i++) expect(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y).toBe(true);
    const def = C['rly-coil-contact'];
    const st = solved(def);
    const k = dev(st, 'relay');
    st.schRot = { [`${k.id}:coil`]: 1 };
    const d = drawSchematic(st, def.sch, simulate(st), { wire: null, dev: null });
    expect(d.svg).toContain('rotate(90 ');
    expect(d.svg).not.toContain('NaN');
  });

  it('draws pressed buttons, switched selectors and pulled-in contacts as they are', () => {
    const def = C['rly-self-holding'];
    const st = solved(def);
    const draw = (x: CabinetState) => drawSchematic(x, def.sch, simulate(x), { wire: null, dev: null }).svg;
    st.feed = true;
    for (const d of st.devs) if (d.type === 'mcb1' || d.type === 'mcb1c') d.st.on = false;
    expect(draw(st)).not.toContain('class="moved"');
    for (const d of st.devs) if (d.type === 'mcb1' || d.type === 'mcb1c') d.st.on = true;
    const breakersOn = (draw(st).match(/class="moved"/g) ?? []).length;
    expect(breakersOn).toBe(2);
    dev(st, 'start').st.pressed = true;
    // START closes, KM1 pulls in: its three main contacts, 13-14 close and 21-22 opens.
    expect((draw(st).match(/class="moved"/g) ?? []).length).toBeGreaterThanOrEqual(breakersOn + 2 + 3 + 2);
    dev(st, 'stop').st.pressed = true;
    expect(draw(st)).toMatch(/<path d="M[\d.]+ [\d.]+v10[^"]*" fill="none" class="moved"/);
  });

  it('puts the loads of one strip side by side, inside the drawing', () => {
    const st = solved(C['rly-interlock']);
    const svg = drawCabinet(st, { float: null, ghost: null, rubber: null, selWire: null, selDev: null });
    const xs = [...svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="110" height="56"/g)].map((m) => Number(m[1]));
    expect(xs).toHaveLength(2);
    expect(Math.abs(xs[0] - xs[1])).toBeGreaterThanOrEqual(110);
    for (const x of xs) expect(x + 110).toBeLessThanOrEqual(680);
  });

  it('makes every cabinet part a real product with a datasheet PDF', () => {
    for (const [id, p] of Object.entries(PARTS)) {
      expect(p.maker, id).toBeTruthy();
      expect(p.pn, id).toBeTruthy();
      expect(p.code, id).toBeTruthy();
      expect(p.datasheet, id).toMatch(/^https:\/\/.+\.pdf$/i);
    }
  });

  it('wants 1 mm² at a contactor, as its datasheet clamps 1–4 mm²', () => {
    const st = solved(C['rly-self-holding']);
    const km = dev(st, 'km');
    const w = st.wires.find((x) => x.a === `${km.id}.A2`)!;
    w.cs = 0.75;
    expect(wireChecks(st)[w.id].problems.join()).toMatch(/1–4/);
  });

  it('keeps parts apart on a rail', () => {
    const st = freshCabinet(C['rly-three-phases'].setup);
    // X1 takes 0–5 terminals of rail 0.
    expect(freeSpot(st, 0, 18, 5)).toBe(5 * PARTS.term.w);
    expect(freeSpot(st, 0, 300, 0)).toBeNull();
  });

  it('bends wire corners and routes schematic wires', () => {
    expect(bentPath([{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 50, y: 50 }], 8)).toContain('Q');
    expect(schRoute({ x: 10, y: 10, dir: 1 }, { x: 10, y: 60, dir: -1 })).toHaveLength(2);
    expect(schRoute({ x: 10, y: 10, dir: 1 }, { x: 60, y: 60, dir: -1 }, { by: 30 })).toEqual([{ x: 10, y: 10, dir: 1 }, { x: 10, y: 30 }, { x: 60, y: 30 }, { x: 60, y: 60, dir: -1 }]);
    expect(sheetRef(30, 30)).toBe('A1');
    expect(sheetRef(540, 540)).toBe('J8');
  });
});
