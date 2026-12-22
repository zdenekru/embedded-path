import { describe, expect, it } from 'vitest';
import { projectJson, readProject } from '../state/projectFile';
import { RAIL_COUNT, builder, freshCabinet, settleParts, type CabinetState } from './model';
import { BIN_ORDER, PARTS } from './parts';
import { cabinetProject, readCabinetProject } from './project';
import { CAB_CHALLENGES } from './cabChallenges';
import { cabinetSandbox, CABINET_SANDBOX_ID } from './sandbox';

const def = cabinetSandbox(BIN_ORDER);

function noOverlap(st: CabinetState): void {
  for (const a of st.devs) for (const b of st.devs) {
    if (a === b || a.rail !== b.rail || a.type === 'jumper' || b.type === 'jumper') continue;
    expect(a.x + PARTS[a.type].w <= b.x + 1e-6 || b.x + PARTS[b.type].w <= a.x + 1e-6, `${a.name} / ${b.name}`).toBe(true);
  }
}

/** A small build in the sandbox: heater contactor behind a breaker, a switch, a lamp. */
function build(): CabinetState {
  const st = freshCabinet(def.setup);
  const b = builder(st);
  const q = b.put('mcb3', 0, 60);
  const km = b.put('km', 1, 20);
  const s1 = b.put('sel', 1, 100);
  const h1 = b.put('lamp', 1, 160);
  b.wire('X1L1.b', `${q.id}.1`, 'black', 4);
  b.wire(`${q.id}.2`, `${km.id}.1`, 'black', 2.5);
  b.wire(`${km.id}.2`, 'X2U.t', 'black', 2.5);
  b.wire(`${q.id}.2`, `${s1.id}.13`, 'red', 1);
  b.wire(`${s1.id}.14`, `${km.id}.A1`, 'red', 1);
  b.wire(`${km.id}.A1`, `${h1.id}.X1`, 'red', 1);
  st.schRot = { [`${s1.id}:sym`]: 1 };
  st.schPos = { [`${km.id}:coil`]: { x: 300, y: 200 } };
  st.wires[1].sch = { by: 140 };
  return st;
}

const roundTrip = (st: CabinetState, bin = def.bin) => {
  const file = readProject(projectJson('cabinet', JSON.parse(JSON.stringify(cabinetProject(def.id, st)))));
  if (!file.ok) throw new Error('not read');
  expect(file.kind).toBe('cabinet');
  return readCabinetProject(file.data, freshCabinet(def.setup), bin, RAIL_COUNT);
};

describe('Cabinet sandbox project files', () => {
  it('save and open again: the same parts, wires, markers and schematic', () => {
    const st = build();
    const { st: got, skipped } = roundTrip(st);
    expect(skipped.empty).toBe(true);
    const shape = (s: CabinetState) => ({
      parts: s.devs.filter((d) => !d.fixed).map((d) => [d.type, d.name, d.rail, d.x, d.locked]),
      wires: s.wires.map((w) => {
        const name = (k: string) => `${s.devs.find((d) => d.id === k.split('.')[0])!.name}${s.devs.find((d) => d.id === k.split('.')[0])!.label ?? ''}.${k.split('.')[1]}`;
        return [w.num, name(w.a), name(w.b), w.color, w.cs, w.sch?.by];
      }),
      next: s.next,
    });
    expect(shape(got)).toEqual(shape(st));
    const s1 = got.devs.find((d) => d.name === 'S1')!;
    const km = got.devs.find((d) => d.name === 'KM1')!;
    expect(got.schRot).toEqual({ [`${s1.id}:sym`]: 1 });
    expect(got.schPos).toEqual({ [`${km.id}:coil`]: { x: 300, y: 200 } });
    expect(def.id).toBe(CABINET_SANDBOX_ID);
  });

  it('leaves out what it cannot use, and says so', () => {
    const data = cabinetProject(def.id, build());
    data.parts.push({ id: 'd90', type: 'plc' as never, name: 'A1', rail: 2, x: 0, locked: true });
    data.wires.push({ num: 99, a: 'd90.I1', b: 'X1N.b', color: 'red', cs: 1 });
    data.wires.push({ num: 98, a: 'X1N.b', b: 'X3N.t', color: 'ultraviolet' as never, cs: 1 });
    // Not met yet: only breakers and terminals in the bin.
    const { st, skipped } = readCabinetProject(JSON.parse(JSON.stringify(data)), freshCabinet(def.setup), ['mcb3', 'term'], RAIL_COUNT);
    const what = Object.fromEntries(skipped.entries().map((e) => [e.what, e.n]));
    expect(what).toEqual({ kind: 1, unmet: 3, wire: 7 });
    expect(st.devs.filter((d) => !d.fixed).map((d) => d.type)).toEqual(['mcb3']);
    expect(st.wires.map((w) => w.num)).toEqual([15]);
  });

  it('opens a file whose parts overlap now (a part grew wider): they slide aside', () => {
    const data = cabinetProject(def.id, build());
    // Saved when the switch was 17.5 mm: the lamp sat right after it.
    data.parts.find((p) => p.name === 'H1')!.x = 120;
    const { st, skipped } = readCabinetProject(JSON.parse(JSON.stringify(data)), freshCabinet(def.setup), def.bin, RAIL_COUNT);
    noOverlap(st);
    expect(skipped.entries().map((e) => e.what)).toEqual(['moved']);
    expect(st.wires).toHaveLength(6);
  });
});

describe('cabinets kept in the browser', () => {
  it('settle: a part that no longer fits moves aside, one with no room comes off with its wires', () => {
    const c = CAB_CHALLENGES['rly-three-phases'];
    const st = freshCabinet(c.setup);
    c.solve(st);
    const s1 = st.devs.find((d) => d.type === 'sel')!;
    const h1 = st.devs.find((d) => d.type === 'lamp')!;
    h1.x = s1.x + 24; // where it sat next to the old, narrow switch
    const r = settleParts(st, RAIL_COUNT);
    noOverlap(st);
    expect(r).toEqual({ moved: ['H1'], removed: [] });
    // A full rail: a second power supply on rail 0 next to Q1 and F1 finds room or comes off.
    const crowd = freshCabinet(c.setup);
    const b = builder(crowd);
    for (let i = 0; i < 6; i++) b.put('psu', 1, 0);
    b.wire('X1N.b', `${crowd.devs.at(-1)!.id}.N`, 'lblue', 1);
    const r2 = settleParts(crowd, RAIL_COUNT);
    noOverlap(crowd);
    expect(r2.removed.length).toBe(6 - Math.floor(218 / PARTS.psu.w));
    expect(crowd.wires).toHaveLength(0);
  });

  it('keeps a comb bridge and its poles', () => {
    const c = CAB_CHALLENGES['trm-comb-bridge'];
    const st = freshCabinet(c.setup);
    c.solve(st);
    const data = JSON.parse(JSON.stringify(cabinetProject(c.id, st)));
    expect(data.parts.filter((p: { type: string }) => p.type === 'jumper').map((p: { poles: number }) => p.poles)).toEqual([3, 3, 3]);
    const back = readCabinetProject(data, freshCabinet(c.setup), c.bin, 2);
    expect(back.skipped.empty).toBe(true);
    expect(back.st.devs.filter((d) => d.type === 'jumper').map((d) => [d.x, d.poles])).toEqual(st.devs.filter((d) => d.type === 'jumper').map((d) => [d.x, d.poles]));
    data.parts.find((p: { type: string }) => p.type === 'jumper').poles = 'many';
    expect(readCabinetProject(data, freshCabinet(c.setup), c.bin, 2).st.devs.filter((d) => d.type === 'jumper')).toHaveLength(2);
  });
  it('keeps a motor breaker’s dial; one out of range goes back to the top', () => {
    const c = CAB_CHALLENGES['prt-mpcb-nameplate'];
    const st = freshCabinet(c.setup);
    c.solve(st);
    const data = JSON.parse(JSON.stringify(cabinetProject(c.id, st)));
    expect(readCabinetProject(data, freshCabinet(c.setup), c.bin, 2).st.devs.find((d) => d.type === 'mpcb')!.set).toBe(4.8);
    data.parts.find((p: { type: string }) => p.type === 'mpcb').set = 99;
    expect(readCabinetProject(data, freshCabinet(c.setup), c.bin, 2).st.devs.find((d) => d.type === 'mpcb')!.set).toBe(6.3);
  });
});
