import { describe, expect, it } from 'vitest';
import { findFreeSpot } from './rules';
import type { Circuit } from './types';

describe('findFreeSpot', () => {
  it('does not drop a part on top of another part’s body', () => {
    const c: Circuit = { battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts: [] };
    const r = findFreeSpot(c, 'resistor')!;
    c.parts.push({ id: 'r', kind: 'resistor', label: 'R1', ohms: 470, legs: r });
    const led = findFreeSpot(c, 'led')!;
    const col = (h: string) => Number(h.replace(/^\D+/, ''));
    const sameRow = led[0].replace(/\d+$/, '') === r[0].replace(/\d+$/, '');
    if (sameRow) {
      const [lo, hi] = [Math.min(col(r[0]), col(r[1])), Math.max(col(r[0]), col(r[1]))];
      for (const h of led) expect(col(h) < lo - 1 || col(h) > hi + 1).toBe(true);
    }
  });
});
