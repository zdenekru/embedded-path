import { describe, expect, it } from 'vitest';
import { FOOTPRINTS, refPrefix } from './footprints';
import { drc } from './model';
import { emptyBoard, makerKit } from './pcbMaker';

const none = (): boolean => false;

describe('PCB Maker', () => {
  it('grows with the PCB world: parts from finished challenges, tools from the hexes', () => {
    const fln = makerKit(none, (h) => h === 'first-lines');
    expect(fln.library.map((p) => p.fp)).toEqual(['R_THT', 'LED_THT', 'BAT_2P', 'R_0805', 'LED_0805']);
    expect(fln.library.find((p) => p.fp === 'LED_THT')!.values).toEqual(['red', 'green']);
    expect(fln.tools).toMatchObject({ layers: ['F', 'B'], vias: true, move: true, zones: false, thermal: false, widths: false, grids: false });

    const lay = makerKit((id) => id === 'lay-wide' || id === 'lay-blink', (h) => h === 'first-lines');
    expect(lay.library.map((p) => p.fp)).toEqual(expect.arrayContaining(['TERM_2P', 'DIP8', 'C_DISC', 'CP_RADIAL']));
    expect(lay.library.map((p) => p.fp)).not.toContain('TO220');
    expect(lay.tools).toMatchObject({ widths: true, grids: true });
  });

  it('starts empty, and every footprint has a reference letter', () => {
    const b = emptyBoard();
    expect(b.footprints).toEqual([]);
    expect(drc(b, {}).errors).toEqual([]);
    for (const id of Object.keys(FOOTPRINTS)) expect(refPrefix(id)).toMatch(/^(?:R|RV|LA|M|T|D|C|L|SW|K|J|Q|U)$/);
    expect(refPrefix('DIP8')).toBe('U');
    expect(refPrefix('R_POT')).toBe('RV');
    expect(refPrefix('TO220')).toBe('Q');
  });
});
