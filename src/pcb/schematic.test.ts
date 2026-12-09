import { describe, expect, it } from 'vitest';
import { courtyard, drc, followParts, type Footprint } from './model';
import { readNets, symbolPins, type Schematic } from './schematic';

const P = (x: number, y: number) => ({ x, y });

/** The LED circuit: battery J1, R1, LED D1 turned upright, GND by two power symbols. */
function ledCircuit(): Schematic {
  return {
    symbols: [
      { ref: 'J1', fp: 'BAT_2P', value: '9 V', x: 0, y: 0, rot: 0 },
      { ref: 'R1', fp: 'R_THT', value: '470 Ω', x: 10.16, y: -5.08, rot: 0 },
      { ref: 'D1', fp: 'LED_THT', value: 'red', x: 20.32, y: 0, rot: 90 },
    ],
    wires: [
      { id: 'w1', a: P(0, -5.08), b: P(5.08, -5.08) },
      { id: 'w2', a: P(15.24, -5.08), b: P(20.32, -5.08) },
    ],
    power: [
      { id: 'p1', net: 'GND', x: 0, y: 5.08 },
      { id: 'p2', net: 'GND', x: 20.32, y: 5.08 },
    ],
  };
}

describe('Schematic', () => {
  it('turns symbols with their pins', () => {
    const d1 = ledCircuit().symbols[2];
    expect(symbolPins(d1).map((p) => [p.id, p.at])).toEqual([
      ['D1.2', P(20.32, -5.08)],
      ['D1.1', P(20.32, 5.08)],
    ]);
  });

  it('reads the netlist: wires join pins, power symbols of one name are one net', () => {
    const n = readNets(ledCircuit());
    expect(n.netlist).toEqual({ 'Net-(J1-Pad1)': ['J1.1', 'R1.1'], 'Net-(D1-Pad2)': ['D1.2', 'R1.2'], GND: ['D1.1', 'J1.2'] });
    expect(n.unconnected).toEqual([]);
    expect(n.clashes).toEqual([]);
  });

  it('wires that cross do not join; a wire ending on another does, with a dot', () => {
    const s: Schematic = {
      symbols: [
        { ref: 'R1', fp: 'R_THT', value: '1 kΩ', x: 0, y: 0, rot: 0 },
        { ref: 'R2', fp: 'R_THT', value: '1 kΩ', x: 0, y: 10.16, rot: 0 },
      ],
      wires: [
        // R1.2 down to R2.2, and a wire across it that ends nowhere.
        { id: 'w1', a: P(5.08, 0), b: P(5.08, 10.16) },
        { id: 'w2', a: P(2.54, 5.08), b: P(10.16, 5.08) },
      ],
      power: [],
    };
    let n = readNets(s);
    expect(n.netlist['Net-(R1-Pad2)']).toEqual(['R1.2', 'R2.2']);
    expect(n.junctions).toEqual([]);
    expect(n.unconnected).toEqual(['R1.1', 'R2.1']);
    // R1.1 down to the crossing wire's middle: a T, so R1.1 joins nothing new but the stub.
    s.wires.push({ id: 'w3', a: P(-5.08, 0), b: P(-5.08, 5.08) }, { id: 'w4', a: P(-5.08, 5.08), b: P(5.08, 5.08) });
    n = readNets(s);
    expect(n.netlist['Net-(R1-Pad1)']).toEqual(['R1.1', 'R1.2', 'R2.2']);
    expect(n.junctions).toContainEqual(P(5.08, 5.08));
  });

  it('flags two power nets wired together', () => {
    const s = ledCircuit();
    s.power.push({ id: 'p3', net: '+9V', x: 0, y: -5.08 }, { id: 'p4', net: 'GND', x: 5.08, y: -5.08 });
    expect(readNets(s).clashes).toEqual([['+9V', 'GND']]);
  });
});

describe('The board follows the schematic', () => {
  it('new parts wait left of the board without overlapping; deleted ones go; values follow', () => {
    const parts = ledCircuit().symbols;
    const fps = followParts([], parts)!;
    expect(fps.map((f) => f.ref)).toEqual(['J1', 'R1', 'D1']);
    for (const f of fps) expect(courtyard(f).c.x + courtyard(f).hw).toBeLessThanOrEqual(-1.27 + 1e-6);
    const board = { w: 30, h: 20, footprints: fps, tracks: [], vias: [] };
    expect(drc(board, readNets(ledCircuit()).netlist).errors.filter((e) => e.kind === 'courtyard')).toEqual([]);
    expect(followParts(fps, parts)).toBeNull();

    // R1 moved onto the board; then the schematic loses D1 and R1 changes value.
    const moved: Footprint[] = fps.map((f) => (f.ref === 'R1' ? { ...f, x: 15, y: 10 } : f));
    const next = followParts(moved, [parts[0], { ...parts[1], value: '1 kΩ' }])!;
    expect(next.map((f) => [f.ref, f.value, f.x])).toEqual([
      ['J1', '9 V', fps[0].x],
      ['R1', '1 kΩ', 15],
    ]);
  });
});
