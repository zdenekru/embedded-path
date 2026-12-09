import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { buildNetlist } from '../circuit/netlist';
import { pinsOf } from '../circuit/rules';
import type { Circuit, Part } from '../circuit/types';
import { FOOTPRINTS } from './footprints';
import { breadboardToSchematic, makerFromBreadboard } from './fromBreadboard';
import { SYMBOLS, readNets } from './schematic';

let n = 0;
const part = (kind: Part['kind'], label: string, a: string, b: string, extra: Partial<Part> = {}): Part => ({ id: `p${++n}`, kind, label, legs: [a as HoleId, b as HoleId], ...extra });

/** A bit of everything the bin has, wired up loosely: what matters is that the nets survive the move. */
function kitchenSink(): Circuit {
  return {
    battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' },
    boards: 2,
    parts: [
      part('wire', 'W', 'bp5', 'j5'),
      part('resistor', 'R1', 'h5', 'h9', { ohms: 470 }),
      part('led', 'D1', 'g9', 'g10', { ledColor: 'green' }),
      part('wire', 'W', 'j10', 'bn10'),
      part('diode', 'D', 'i5', 'i8'),
      part('zener', 'Z', 'f8', 'f11'),
      part('capacitor', 'C1', 'f12', 'f14', { uf: 100 }),
      part('inductor', 'L', 'a12', 'a15'),
      part('switch', 'S', 'b15', 'b17'),
      part('button', 'PB', 'c17', 'c19'),
      part('spdt', 'S', 'f20', 'f22'),
      part('npn', 'Q', 'a24', 'a26'),
      part('rgb', 'D', 'f27', 'f30'),
      part('relay', 'K', 'a33', 'a36'),
      part('timer', 'U1', 'f40', 'e40'),
      part('wire', 'W', 'j26', 'bn26'),
      part('wire', 'W', 'a40', 'bn40'),
      part('wire', 'W', 'j40', 'bp40'),
      part('resistor', 'R1', 'b43', 'b47', { ohms: 10000 }),
    ],
  };
}

describe('breadboard to PCB Maker', () => {
  it('every footprint has a symbol with the same pads', () => {
    for (const [id, fp] of Object.entries(FOOTPRINTS)) {
      expect(SYMBOLS[id], id).toBeDefined();
      expect(SYMBOLS[id].pins.map((p) => p.num).sort(), id).toEqual(fp.pads.map((p) => p.num).sort());
    }
  });

  it('keeps every net: pins together on the breadboard are together on the sheet, and only those', () => {
    const c = kitchenSink();
    const sch = breadboardToSchematic(c);
    const nets = readNets(sch);
    expect(nets.clashes).toEqual([]);

    // Breadboard side: pad id → net, through the same refs the sheet chose, matched by order.
    const bb = buildNetlist(c, true);
    const parts = c.parts.filter((p) => p.kind !== 'wire');
    expect(sch.symbols).toHaveLength(parts.length + 1);
    const padOrder: Record<string, string[]> = { LED_THT: ['2', '1'], D_DO41: ['2', '1'], D_DO35: ['2', '1'] };
    const bbNet = new Map<string, string>();
    bbNet.set(`${sch.symbols[0].ref}.1`, bb.netOfHole(c.battery.plus));
    bbNet.set(`${sch.symbols[0].ref}.2`, bb.netOfHole(c.battery.minus));
    parts.forEach((p, i) => {
      const s = sch.symbols[i + 1];
      const pads = padOrder[s.fp] ?? SYMBOLS[s.fp].pins.map((q) => q.num).sort((a, b) => Number(a) - Number(b));
      pinsOf(p).forEach((hole, k) => bbNet.set(`${s.ref}.${pads[k]}`, bb.netOfHole(hole)));
    });

    const ids = [...bbNet.keys()];
    const alone = (id: string): boolean => ids.filter((j) => bbNet.get(j) === bbNet.get(id)).length === 1;
    for (const a of ids) {
      if (alone(a)) {
        expect(nets.unconnected, a).toContain(a);
        continue;
      }
      for (const b of ids) {
        if (a >= b) continue;
        expect(nets.netOfPin.get(a) === nets.netOfPin.get(b), `${a} ~ ${b}`).toBe(bbNet.get(a) === bbNet.get(b));
      }
    }
  });

  it('names the battery nets, keeps fitting labels and renumbers the rest', () => {
    const sch = breadboardToSchematic(kitchenSink());
    const nets = readNets(sch);
    expect(nets.netOfPin.get('J1.1')).toBe('+9V');
    expect(nets.netOfPin.get('J1.2')).toBe('GND');
    const refs = sch.symbols.map((s) => s.ref);
    expect(new Set(refs).size).toBe(refs.length);
    expect(refs).toContain('R1');
    expect(refs).toContain('R2');
    expect(refs).toContain('U1');
    expect(refs).toContain('K1');
    expect(refs).toContain('Q1');
    expect(refs.filter((r) => r.startsWith('SW'))).toHaveLength(3);
    expect(sch.symbols.find((s) => s.fp === 'LED_THT')!.value).toBe('green');
    expect(sch.symbols.find((s) => s.fp === 'DIP8')!.value).toBe('NE555');
  });

  it('puts every pin on the 2.54 mm grid and every footprint beside the board', () => {
    const save = makerFromBreadboard(kitchenSink());
    for (const w of save.sch.wires) for (const v of [w.a.x, w.a.y, w.b.x, w.b.y]) expect(Math.abs(v / 2.54 - Math.round(v / 2.54))).toBeLessThan(1e-6);
    expect(save.board.footprints.map((f) => f.ref).sort()).toEqual(save.sch.symbols.map((s) => s.ref).sort());
    for (const f of save.board.footprints) expect(f.x).toBeLessThan(0);
    expect(save.board.w).toBeGreaterThanOrEqual(30);
  });

  it('an AC source becomes a terminal block, with no +V symbol', () => {
    const c: Circuit = { battery: { volts: 9, ac: { hz: 50 }, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts: [part('wire', 'W', 'bp5', 'j5'), part('resistor', 'R', 'h5', 'h9', { ohms: 1000 }), part('wire', 'W', 'j9', 'bn9')] };
    const sch = breadboardToSchematic(c);
    expect(sch.symbols[0].fp).toBe('TERM_2P');
    expect(sch.power.map((p) => p.net)).toEqual(['GND']);
    const nets = readNets(sch);
    expect(nets.netOfPin.get('R1.1')).toBe(nets.netOfPin.get('J1.1'));
    expect(nets.netOfPin.get('R1.2')).toBe('GND');
  });
});
