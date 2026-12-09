import { describe, expect, it } from 'vitest';
import { courtyard, drc } from './model';
import { heapBoard, makerKit } from './pcbMaker';

const none = (): boolean => false;

describe('PCB Maker', () => {
  it('grows with the PCB world: circuits from finished challenges, tools from the hexes', () => {
    const fln = makerKit(none, (h) => h === 'first-lines');
    // Ground below (fln-sides) is the SMD circuit again, so it is not offered twice.
    expect(fln.circuits.map((c) => c.id)).toEqual(['fln-first', 'fln-place', 'fln-smd']);
    expect(fln.tools).toMatchObject({ layers: ['F', 'B'], vias: true, move: true, zones: false, thermal: false, widths: false });

    const more = makerKit((id) => id === 'lay-wide' || id === 'thr-solid', (h) => h === 'first-lines' || h === 'zones');
    expect(more.tools).toMatchObject({ zones: true, thermal: true, widths: true });
    expect(more.circuits.map((c) => c.id)).toContain('lay-wide');
    // Zones reuse First Lines' boards: the same circuit on the same parts is offered once.
    expect(more.circuits.map((c) => c.id)).not.toContain('zon-pour');
  });

  it('puts every footprint beside the board, none on another', () => {
    const all = makerKit(() => true, () => true);
    for (const c of all.circuits) {
      const b = heapBoard(c);
      for (const f of b.footprints) {
        const k = courtyard(f);
        expect(k.c.x + k.hw, `${c.id} ${f.ref}`).toBeLessThanOrEqual(0);
      }
      expect(drc(b, c.netlist).errors.filter((e) => e.kind === 'courtyard'), c.id).toEqual([]);
    }
  });
});
