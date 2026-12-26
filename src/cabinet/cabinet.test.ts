import { describe, expect, it } from 'vitest';
import { addDevice, addWire, bridgeOver, bridged, builder, clampFull, devName, freeSpot, freshCabinet, jumperSpot, refitStrips, settleParts, type CabinetState } from './model';
import { breakers, burnt, earthedRails, lit, nets, simulate, tryOut, wireChecks, input, press, selector } from './sim';
import { termsOf, bentPath } from './cabinetDraw';
import { drawSchematic, pieces, schRoute, sheetRef, turnPin } from './schematicDraw';
import { drawCabinet } from './cabinetDraw';
import { CAB_CHALLENGES, type CabinetChallengeDef } from './cabChallenges';
import { PARTS } from './parts';
import { wiresOk } from './rlyChallenges';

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
      // Comb bridges sit in terminal blocks, over them: each over a run of its own.
      for (const j of st.devs.filter((d) => d.type === 'jumper')) {
        expect(bridged(st, j).length, devName(j)).toBe(j.poles);
        for (const k of st.devs) if (k !== j && k.type === 'jumper') expect(bridged(st, k).some((d) => bridged(st, j).includes(d))).toBe(false);
      }
      for (const a of st.devs) for (const b of st.devs) {
        if (a === b || a.rail !== b.rail || a.type === 'jumper' || b.type === 'jumper') continue;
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
    // 24 V DC: plus red or dark blue, minus black or dark blue; the signal behind the float still counts as plus.
    const ok = (find: (x: (typeof st.wires)[number]) => boolean) => {
      const w = st.wires.find(find)!;
      return (['red', 'black', 'dblue', 'lblue', 'orange'] as const).filter((c) => ((w.color = c), wireChecks(st)[w.id].ok));
    };
    expect(ok((x) => x.a.endsWith('.+'))).toEqual(['red', 'dblue']);
    expect(ok((x) => x.a === 'X2B.t')).toEqual(['red', 'dblue']);
    expect(ok((x) => x.b.endsWith('.-'))).toEqual(['black', 'dblue']);
  });

  it('the 230 V into a power supply is a power circuit: black, while the contact it shares F1 with stays red', () => {
    const st = solved(C['rly-signal-in']);
    const toPsu = st.wires.find((w) => w.b.endsWith('.L'))!;
    const toContact = st.wires.find((w) => w.b.endsWith('.11'))!;
    expect(wireChecks(st)[toPsu.id]).toMatchObject({ kind: 'power', color: 'black', ok: true });
    expect(wireChecks(st)[toContact.id]).toMatchObject({ kind: 'control', color: 'red', ok: true });
    toPsu.color = 'red';
    expect(wireChecks(st)[toPsu.id].ok).toBe(false);
    // Through a terminal block: black all the way.
    const t4 = solved(C['trm-dc-colours']);
    const w = t4.wires.find((x) => x.b.endsWith('.L'))!;
    const x = addDevice(t4, 'term', 0, 180);
    const psu = w.b;
    w.b = `${x.id}.t`;
    const on = addWire(t4, `${x.id}.b`, psu, 'black', 0.75);
    expect([w, on].map((y) => wireChecks(t4)[y.id].ok)).toEqual([true, true]);
  });

  it('TRM-0-4: 24 V lights need the right polarity, and plus and minus their own colours', () => {
    const def = C['trm-dc-colours'];
    const st = solved(def);
    const met = () => def.goals.map((g) => g.met(st));
    expect(met().every(Boolean)).toBe(true);
    const plus = st.wires.filter((w) => w.a.endsWith('.+'));
    const minus = st.wires.filter((w) => w.a.endsWith('.-'));
    const paint = (p: 'red' | 'dblue', m: 'black' | 'dblue') => {
      for (const w of plus) w.color = p;
      for (const w of minus) w.color = m;
    };
    paint('red', 'black');
    expect(met().every(Boolean)).toBe(true);
    paint('dblue', 'black');
    expect(met().every(Boolean)).toBe(true);
    // Both dark blue: allowed by the rules, but not told apart.
    paint('dblue', 'dblue');
    expect(met()).toEqual([true, true, false, true, true, true]);
    // Two systems mixed: plus once red, once dark blue.
    paint('red', 'black');
    plus[0].color = 'dblue';
    expect(met()[2]).toBe(false);
    // Swapped at X2: P1 stays dark, nothing trips.
    paint('red', 'black');
    [plus[0].b, minus[0].b] = [minus[0].b, plus[0].b];
    const r = tryOut(st, []);
    expect([r.bad, r.st.out.P1, r.st.out.E1]).toEqual([false, 'rev', 'on']);
    expect(met()[0]).toBe(false);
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
    expect(sheetRef(-20, 0)).toBe('A1');
    expect(sheetRef(540, 540)).toBe('J8');
  });
});

describe('terminals and wires', () => {
  it('a comb bridge joins the terminal blocks it sits in, and only those', () => {
    const def = C['trm-comb-bridge'];
    const st = freshCabinet(def.setup);
    const x0 = st.devs.find((d) => d.id === 'X21')!.x;
    const j = builder(st).bridge(1, x0, 3);
    expect(bridged(st, j).map((d) => d.id)).toEqual(['X21', 'X22', 'X23']);
    expect(bridgeOver(st, st.devs.find((d) => d.id === 'X22')!)).toBe(j);
    const uf = nets(st);
    expect(uf.f('X21.t')).toBe(uf.f('X23.b'));
    expect(uf.f('X21.t')).not.toBe(uf.f('X2N1.t'));
  });

  it('a comb bridge goes only over free terminal blocks side by side', () => {
    const st = freshCabinet(C['trm-comb-bridge'].setup);
    const x0 = st.devs.find((d) => d.id === 'X21')!.x;
    expect(jumperSpot(st, 1, 3, x0)).toBeCloseTo(x0);
    expect(jumperSpot(st, 1, 10, x0)).toBeNull(); // nine blocks only
    expect(jumperSpot(st, 0, 4, 0)).toBeNull(); // X1 has three
    builder(st).bridge(1, x0, 3);
    expect(jumperSpot(st, 1, 2, x0)).toBeCloseTo(x0 + 3 * PARTS.term.w); // the next free run
    // Another part slides past bridges: they take no rail of their own.
    expect(freeSpot(st, 1, 17.5, 0)).toBe(0);
  });

  it('settles a bridge that lost its blocks: to the nearest run, else off', () => {
    const st = freshCabinet(C['trm-comb-bridge'].setup);
    const x0 = st.devs.find((d) => d.id === 'X21')!.x;
    const j = builder(st).bridge(1, x0 + 1, 3); // off by a millimetre
    const k = builder(st).bridge(1, x0, 11); // too many poles
    const r = settleParts(st, 2);
    expect(j.x).toBeCloseTo(x0);
    expect(r.moved).toContain(devName(j));
    expect(r.removed).toContain(devName(k));
    expect(st.devs).not.toContain(k);
  });

  it('JCT-0-1: wire loops instead of bridges run the fans, but put two wires in one clamp', () => {
    const def = C['trm-comb-bridge'];
    const st = solved(def);
    for (const j of st.devs.filter((d) => d.type === 'jumper')) st.devs.splice(st.devs.indexOf(j), 1);
    for (const g of ['', 'N']) {
      addWire(st, `X2${g}1.t`, `X2${g}2.t`, g === 'N' ? 'lblue' : 'black', 1);
      addWire(st, `X2${g}2.t`, `X2${g}3.t`, g === 'N' ? 'lblue' : 'black', 1);
    }
    expect(tryOut(st, []).st.out.M3).toBe('on');
    expect(unmet(def, st)).toEqual([def.goals.find((g) => /One wire per clamp/.test(g.label))!.label, wiresOk.label]);
  });

  it('a terminal-block clamp takes one wire, a device’s two; the outside core counts', () => {
    const st = freshCabinet(C['trm-b-or-c'].setup);
    const b = builder(st);
    const q = b.put('mcb1c', 0, 40);
    const h = b.put('lamp', 1, 20);
    expect(clampFull(st, 'X1L.t')).toBe(true); // the feed's own core
    expect(clampFull(st, 'X1L.b')).toBe(false);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    expect(clampFull(st, 'X1L.b')).toBe(true);
    expect(clampFull(st, `${q.id}.1`)).toBe(false);
    const w = addWire(st, 'X1L.b', `${h.id}.X1`, 'black', 2.5);
    expect(wireChecks(st)[w.id].problems.join()).toMatch(/one wire per clamp/);
    addWire(st, `${q.id}.1`, `${h.id}.X1`, 'black', 2.5);
    expect(clampFull(st, `${q.id}.1`)).toBe(true);
  });

  it('a cabinet kept from before the 4-conductor feed blocks: the second N wire moves to a free clamp', () => {
    const def = C['trm-b-or-c'];
    const st = solved(def);
    dev(st, 'termN4').type = 'termN';
    for (const w of st.wires) {
      if (w.a === 'X1N.b2') w.a = 'X1N.b';
      if (w.b === 'X1N.b2') w.b = 'X1N.b';
    }
    refitStrips(st);
    expect(unmet(def, st)).toEqual([]);
    expect(new Set(st.wires.flatMap((w) => [w.a, w.b]).filter((k) => k.startsWith('X1N.'))).size).toBe(2);
  });

  it("a motor's start trips a B6 but not a C10", () => {
    const def = C['trm-b-or-c'];
    const st = freshCabinet(def.setup);
    const b = builder(st);
    const f = b.put('mcb1', 0, 40);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X2N.t', 'X1N.b', 'lblue', 1);
    st.feed = true;
    const r = simulate(st);
    expect(r.events.join()).toMatch(/F1 \(B6\)/);
    expect(f.st.tripped).toBe(true);
    expect(st.out.M1).toBe('off');
    expect(def.goals[0].met(st)).toBe(false);
    // The same pump on a C10 starts.
    const st2 = solved(def);
    st2.feed = true;
    expect(simulate(st2).events).toEqual([]);
    expect(st2.out.M1).toBe('on');
  });

  it("a load's N is as thick as its phase", () => {
    const st = solved(C['trm-thick-enough']);
    const n = st.wires.find((w) => w.b === 'X3N.t')!;
    expect(wireChecks(st)[n.id].need).toBe(1); // after the C10
    n.cs = 0.75;
    expect(wireChecks(st)[n.id].ok).toBe(false);
  });

  it('TRM-0-2: a thicker wire than needed misses "no copper wasted" but passes the checks', () => {
    const def = C['trm-thick-enough'];
    const st = solved(def);
    st.wires.find((w) => w.b === 'X3L.t')!.cs = 2.5;
    expect(Object.values(wireChecks(st)).every((c) => c.ok)).toBe(true);
    expect(unmet(def, st)).toEqual([def.goals[2].label]);
  });
});

describe('junctions', () => {
  it('a 4-conductor block joins its four clamps; two join under a comb bridge; the PE one earths its rail', () => {
    const st = freshCabinet(C['trm-plastic-case'].setup);
    const b = builder(st);
    const x = b.put('term4', 1, 30);
    const y = b.put('term4', 1, 30 + PARTS.term.w);
    let uf = nets(st);
    for (const c of ['t2', 'b', 'b2']) expect(uf.f(`${x.id}.${c}`)).toBe(uf.f(`${x.id}.t`));
    expect(uf.f(`${x.id}.t`)).not.toBe(uf.f(`${y.id}.t`));
    b.bridge(1, 30, 2);
    const pe = b.put('termPE4', 1, 60);
    uf = nets(st);
    expect(uf.f(`${x.id}.b2`)).toBe(uf.f(`${y.id}.t2`));
    expect(uf.f(`${pe.id}.b2`)).toBe(uf.f('X2PE1.t'));
    expect(uf.f(`${pe.id}.t`)).not.toBe(uf.f(`${x.id}.t`));
  });

  it('draws the four clamps apart, each one reachable', () => {
    const st = freshCabinet(C['jct-four-clamps'].setup);
    const d = addDevice(st, 'term4', 1, 40);
    const svg = drawCabinet(st, { float: null, ghost: null, rubber: null, selWire: null, selDev: null });
    const ts = termsOf(d);
    for (const x of ts) expect(svg).toContain(`data-term="${x.key}"`);
    for (const p of ts) for (const q of ts) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(14);
  });

  it('JCT-0-2: loops from block to block run the pumps but are no junction; a grey block on N is caught', () => {
    const def = C['jct-four-clamps'];
    const st = freshCabinet(def.setup);
    const b = builder(st);
    const q = b.put('mcb1c', 0, 50);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X21.t', 'black', 1);
    b.wire('X1N.b', 'X2N1.t', 'lblue', 1);
    for (const i of [1, 2]) {
      b.wire(`X2${i}.t`, `X2${i + 1}.t`, 'black', 1);
      b.wire(`X2N${i}.t`, `X2N${i + 1}.t`, 'lblue', 1);
    }
    expect(def.goals[0].met(st)).toBe(true);
    expect(unmet(def, st)).toEqual([def.goals[1].label, wiresOk.label]);
    const wrong = solved(def);
    dev(wrong, 'termN4').type = 'term4';
    expect(unmet(def, wrong)).toEqual([def.goals[1].label]);
  });

  it('JCT-0-3: two blocks joined by a wire instead of the bridge run, but miss the goal', () => {
    const def = C['jct-more-ways'];
    const st = solved(def);
    st.devs = st.devs.filter((d) => d.type !== 'jumper');
    const [a, z] = st.devs.filter((d) => d.type === 'term4');
    const [m, n] = st.devs.filter((d) => d.type === 'termN4');
    addWire(st, `${a.id}.t`, `${z.id}.t`, 'black', 1);
    addWire(st, `${m.id}.t`, `${n.id}.t`, 'lblue', 1);
    expect(def.goals[0].met(st)).toBe(true);
    expect(def.goals[1].met(st)).toBe(false);
  });
});

describe('cabinet drawing', () => {
  it('gives every breaker and switch a lever the player can work', () => {
    for (const type of ['mcb3', 'mcb3n', 'mcb1', 'mcb1c', 'mcb1d', 'rcd', 'mpcb', 'sel', 'start', 'stop'] as const) {
      const st = freshCabinet(C['trm-terminal-strip'].setup);
      const d = addDevice(st, type, 0, 100);
      expect(drawCabinet(st, { float: null, ghost: null, rubber: null, selWire: null, selDev: null }), type).toContain(`data-act="${d.id}"`);
    }
  });
});


describe('the rail carries PE', () => {
  it('joins the PE blocks on one rail; a metal cabinet joins every rail, a plastic one none', () => {
    const def = C['trm-plastic-case'];
    const st = freshCabinet(def.setup);
    const uf = () => nets(st, 'prot');
    // On the bottom rail, PE1 and PE2 are joined by the rail alone; the feed's PE on the top rail is not.
    expect(uf().f('X2PE1.t')).toBe(uf().f('X2PE2.t'));
    expect(uf().f('X1PE.t')).not.toBe(uf().f('X2PE1.t'));
    expect(earthedRails(st)).toEqual([true, false]);
    // One PE wire to either block earths the rail and both.
    addWire(st, 'X1PE.b', 'X2PE2.t', 'gy', 1);
    expect(uf().f('X1PE.t')).toBe(uf().f('X2PE1.t'));
    expect(earthedRails(st)).toEqual([true, true]);
    // The same strips in a metal cabinet: joined through the plate with no wire at all.
    const metal = freshCabinet({ ...def.setup, enclosure: 'metal' });
    expect(nets(metal, 'prot').f('X1PE.t')).toBe(nets(metal, 'prot').f('X2PE1.t'));
    // Only green-yellow blocks touch the rail: grey and blue ones are insulated from it.
    expect(nets(metal, 'prot').f('X1N.t')).not.toBe(nets(metal, 'prot').f('X1PE.t'));
  });

  it('a cabinet is metal unless a challenge says plastic: no PE wire needed, none in any answer', () => {
    for (const def of Object.values(C)) {
      if (def.setup.enclosure === 'plastic') continue;
      const st = freshCabinet(def.setup);
      const uf = nets(st, 'prot');
      const pe = st.devs.filter((d) => d.type === 'termPE').map((d) => uf.f(`${d.id}.t`));
      expect(new Set(pe).size, def.id).toBeLessThanOrEqual(1);
      const sol = solved(def);
      const kinds = wireChecks(sol);
      expect(sol.wires.filter((w) => kinds[w.id].kind === 'PE').length, def.id).toBe(0);
    }
  });

  it('JCT-0-4: two PE wires where one does is not the lesson', () => {
    const def = C['trm-plastic-case'];
    const st = solved(def);
    addWire(st, 'X1PE.b', 'X2PE2.t', 'gy', 1);
    expect(unmet(def, st)).toContain(def.goals.find((g) => /One PE wire/.test(g.label))!.label);
  });

  it('JCT-0-1: in the steel cabinet PE reaches every fan with no PE wire', () => {
    const st = solved(C['trm-comb-bridge']);
    expect(st.wires.some((w) => wireChecks(st)[w.id].kind === 'PE')).toBe(false);
    for (const i of [1, 2, 3]) expect(nets(st, 'prot').f('X1PE.t')).toBe(nets(st, 'prot').f(`X2PE${i}.t`));
  });
});

describe('circuit breakers', () => {
  /** The goal whose label matches. */
  const goal = (def: CabinetChallengeDef, re: RegExp) => def.goals.find((g) => re.test(g.label))!;
  /** Moves a wire's end from one terminal to another. */
  const rewire = (st: CabinetState, from: string, to: string) => {
    for (const w of st.wires) {
      if (w.a === from) w.a = to;
      if (w.b === from) w.b = to;
    }
  };

  it('PRT-0-1: everything on one C10 trips on overload; a heater on a B6 too', () => {
    const def = C['prt-overload'];
    const st = solved(def);
    const [q1, q2] = st.devs.filter((d) => d.type === 'mcb1c');
    rewire(st, `${q2.id}.2`, `${q1.id}.2`); // the pumps onto Q1 as well
    const r = tryOut(st, []);
    expect(r.bad).toBe(true);
    expect(r.st.devs.find((d) => d.id === q1.id)!.st.tripped).toBe(true);
    st.feed = true;
    expect(simulate(st).events.join()).toMatch(/overload.*8\.7|E1 \+ M1 \+ M2 draw 14\.7 A/);
    expect(goal(def, /all run at once/).met(st)).toBe(false);
    // The heater alone on a B6: 8.7 A is more than 1.13 × 6 A.
    const st2 = solved(def);
    const b6 = addDevice(st2, 'mcb1', 0, 70);
    b6.locked = true;
    const q = st2.devs.find((d) => d.type === 'mcb1c')!;
    rewire(st2, `${q.id}.2`, `${b6.id}.2`);
    addWire(st2, `${q.id}.1`, `${b6.id}.1`, 'black', 4);
    expect(tryOut(st2, []).st.devs.find((d) => d.id === b6.id)!.st.tripped).toBe(true);
  });

  it('PRT-0-2: a C10 trips on the transformer’s inrush, a D10 does not', () => {
    const def = C['prt-d-curve'];
    const st = solved(def);
    expect(tryOut(st, []).st.out.T1).toBe('on');
    st.devs.find((d) => d.type === 'mcb1d')!.type = 'mcb1c';
    const r = tryOut(st, []);
    expect(r.bad).toBe(true);
    expect(r.st.out.T1).toBe('off');
    expect(goal(def, /stays on/).met(st)).toBe(false);
  });

  it('PRT-0-3: both pumps on one branch breaker lose selectivity; two alike in a row both trip', () => {
    const def = C['prt-selectivity'];
    const st = solved(def);
    const [q2, q3] = st.devs.filter((d) => d.type === 'mcb1c');
    rewire(st, `${q3.id}.2`, `${q2.id}.2`);
    expect(goal(def, /short in M2/).met(st)).toBe(false);
    // A short with no branch breaker at all: the main C16 trips, and H1 goes dark.
    const st2 = solved(def);
    const [a, b] = st2.devs.filter((d) => d.type === 'mcb1c');
    rewire(st2, `${a.id}.2`, `${a.id}.1`);
    rewire(st2, `${b.id}.2`, `${b.id}.1`);
    st2.devs = st2.devs.filter((d) => d !== a && d !== b);
    st2.wires = st2.wires.filter((w) => w.a.split('.')[0] !== w.b.split('.')[0]);
    const s = tryOut(st2, [input('fault2', true)]).st;
    expect(s.devs.find((d) => d.type === 'mcb3')!.st.tripped).toBe(true);
    expect(s.out.M1).toBe('off');
    // Two C10s in a row both trip on a short behind the second.
    const st3 = freshCabinet(C['trm-terminal-strip'].setup);
    const bb = builder(st3);
    const f = bb.put('mcb1c', 0, 30);
    const g = bb.put('mcb1c', 0, 50);
    bb.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    bb.wire(`${f.id}.2`, `${g.id}.1`, 'black', 1);
    bb.wire(`${g.id}.2`, 'X1N.b', 'black', 1);
    st3.feed = true;
    simulate(st3);
    expect([f.st.tripped, g.st.tripped]).toEqual([true, true]);
  });

  it('PRT-0-4: a 6 kA breaker bursts on a 9 kA short and the fuse blows; a 10 kA one clears it', () => {
    const def = C['prt-breaking-capacity'];
    const ok = tryOut(solved(def), [input('fault', true)]).st;
    expect(ok.fuse).toBe(false);
    expect(ok.devs.find((d) => d.type === 'mcb3n')!.st.tripped).toBe(true);
    const st = solved(def);
    st.devs.find((d) => d.type === 'mcb3n')!.type = 'mcb3';
    const s = tryOut(st, [input('fault', true)]).st;
    expect(s.fuse).toBe(true);
    expect(burnt(s)).toBe(true);
    expect(goal(def, /survives/).met(st)).toBe(false);
  });

  it('PRT-1-1: with no RCD a touch is a shock; N taken past the RCD trips it at once', () => {
    const def = C['prt-rcd-30ma'];
    const st = solved(def);
    const q = st.devs.find((d) => d.type === 'rcd')!;
    // Bypass the RCD: L and N straight through.
    rewire(st, `${q.id}.2`, `${q.id}.1`);
    rewire(st, `${q.id}.4`, `${q.id}.3`);
    st.devs = st.devs.filter((d) => d !== q);
    st.wires = st.wires.filter((w) => w.a.split('.')[0] !== w.b.split('.')[0]);
    const s = tryOut(st, [input('leak', true)]).st;
    expect(s.alarms).toContain('shock:M1');
    expect(s.out.M1).toBe('on');
    // N from X1:N instead of from the RCD.
    const st2 = solved(def);
    const q2 = st2.devs.find((d) => d.type === 'rcd')!;
    rewire(st2, `${q2.id}.4`, 'X1N.b');
    const r = tryOut(st2, []);
    expect(r.bad).toBe(true);
    expect(r.st.devs.find((d) => d.type === 'rcd')!.st.tripped).toBe(true);
    st2.feed = true;
    expect(simulate(st2).events.join()).toMatch(/past it, not through its N/);
  });

  it('PRT-1-2: the light’s N from the RCD trips it; a light in front of the RCD stays on when it trips', () => {
    const def = C['prt-rcd-n'];
    const s = tryOut(solved(def), [input('leak2', true)]).st;
    expect(lit(s, 'lamp')).toBe(true);
    expect(s.out.M1).toBe('off');
    const st = solved(def);
    const h = st.devs.find((d) => d.type === 'lamp')!;
    const q = st.devs.find((d) => d.type === 'rcd')!;
    st.wires.find((w) => w.a === `${h.id}.X2`)!.b = `${q.id}.4`;
    const r = tryOut(st, []);
    expect(r.st.devs.find((d) => d.id === q.id)!.st.tripped).toBe(true);
    expect(goal(def, /nothing trips/).met(st)).toBe(false);
  });

  it('PRT-2-1: the motor breaker at the top of its dial, or a C16, lets a jammed motor cook', () => {
    const def = C['prt-mpcb-nameplate'];
    const jam = goal(def, /jams/);
    const st = solved(def);
    expect(jam.met(st)).toBe(true);
    const q = st.devs.find((d) => d.type === 'mpcb')!;
    q.set = 6.3;
    expect(jam.met(st)).toBe(false);
    expect(tryOut(st, [input('jam', true)]).st.alarms).toContain('hot:M1');
    q.type = 'mcb3';
    delete q.set;
    expect(jam.met(st)).toBe(false);
    // Set below the nameplate, it trips in normal running.
    const st2 = solved(def);
    st2.devs.find((d) => d.type === 'mpcb')!.set = 4.5;
    expect(tryOut(st2, []).bad).toBe(true);
  });

  it('a breaker or an RCD fed from below works the same: on AC it does not care which way', () => {
    /** Swaps every wire end on a part's 1 and 2 (3 and 4, 5 and 6). */
    const flip = (st: CabinetState, type: string) => {
      const swap: Record<string, string> = { 1: '2', 2: '1', 3: '4', 4: '3', 5: '6', 6: '5' };
      for (const d of st.devs.filter((x) => x.type === type)) {
        for (const w of st.wires) for (const end of ['a', 'b'] as const) {
          const [id, term] = w[end].split('.');
          if (id === d.id && swap[term]) w[end] = `${id}.${swap[term]}`;
        }
      }
    };
    for (const [id, types] of [['prt-d-curve', ['mcb1d']], ['prt-rcd-30ma', ['mcb1c', 'rcd']], ['prt-rcd-n', ['rcd', 'mcb1c', 'mcb1']], ['prt-selectivity', ['mcb3', 'mcb1c']], ['prt-mpcb-nameplate', ['mpcb']]] as const) {
      const def = C[id];
      const st = solved(def);
      for (const type of types) flip(st, type);
      expect(Object.values(wireChecks(st)).flatMap((c) => c.problems), id).toEqual([]);
      expect(unmet(def, st), id).toEqual([]);
    }
    // A C10 fed from below still trips on the transformer's switch-on surge.
    const st = solved(C['prt-d-curve']);
    flip(st, 'mcb1d');
    st.devs.find((d) => d.type === 'mcb1d')!.type = 'mcb1c';
    expect(tryOut(st, []).st.out.T1).toBe('off');
  });

  it('a motor breaker comes set to the top of its range', () => {
    const st = freshCabinet(C['prt-mpcb-nameplate'].setup);
    expect(addDevice(st, 'mpcb', 0, 60).set).toBe(6.3);
  });
});

describe('motors, safety and sensors', () => {
  const built = (id: string): CabinetState => { const d = CAB_CHALLENGES[id]; const st = freshCabinet(d.setup); d.solve(st); simulate(st); return st; };
  const failed = (id: string, st: CabinetState): number => CAB_CHALLENGES[id].goals.filter((g) => !g.met(st)).length;
  const recolour = (st: CabinetState, from: string, to: string): void => { for (const w of st.wires) { if (w.a === from) w.a = to; else if (w.b === from) w.b = to; } };

  it('an overload relay set too high lets the winding burn', () => {
    const st = built('mtr-overload');
    expect(failed('mtr-overload', st)).toBe(0);
    st.devs.find((d) => d.type === 'olr')!.set = 8;
    expect(failed('mtr-overload', st)).toBeGreaterThan(0);
  });

  it('a second contactor wired straight does not turn the motor round', () => {
    const st = built('mtr-swap');
    const [a, b] = ['KM2.2', 'KM2.6'].map((k) => st.wires.find((w) => w.a === k || w.b === k)!);
    const other = (w: typeof a): 'a' | 'b' => (w.a.startsWith('KM2') ? 'b' : 'a');
    [a[other(a)], b[other(b)]] = [b[other(b)], a[other(a)]];
    expect(failed('mtr-swap', st)).toBeGreaterThan(0);
  });

  it('a stop on the NO contact of the button at the machine is refused', () => {
    const st = built('saf-broken-wire');
    recolour(st, 'X31.t', 'X33.t');
    recolour(st, 'X32.t', 'X34.t');
    expect(failed('saf-broken-wire', st)).toBeGreaterThan(0);
  });

  it('one contact bridged to both channels of the safety relay is refused', () => {
    const st = built('saf-relay-two');
    st.wires = st.wires.filter((w) => ![w.a, w.b].some((k) => /\.S2[12]$/.test(k)));
    expect(failed('saf-relay-two', st)).toBeGreaterThan(0);
  });

  it('an NPN sensor wired like a PNP one pulls nothing in', () => {
    const st = built('sns-npn-relay');
    recolour(st, 'X4S.t', 'X4M.t');
    expect(failed('sns-npn-relay', st)).toBeGreaterThan(0);
  });
});
