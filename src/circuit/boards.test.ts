import { describe, expect, it } from 'vitest';
import { BOARD_STEP, colX, holePos, nearestHole, shiftHole, stripHoles, stripOf } from './breadboard';
import { legsValid } from './rules';
import type { Circuit, Part } from './types';
import { simulate } from '../sim/analyze';

const BATTERY = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };

describe('several breadboards', () => {
  it('numbers the second board 31–60, with its own rails', () => {
    expect(colX(31) - colX(1)).toBe(BOARD_STEP);
    expect(stripOf('bp35')).toBe('BP2');
    expect(stripOf('bp5')).toBe('BP');
    expect(stripOf('f45')).toBe('B45');
    expect(stripHoles('TN2')).toHaveLength(30);
    expect(stripHoles('TN2')[0]).toBe('tn31');
  });

  it('snaps only to boards that are there', () => {
    const p = holePos('f40');
    expect(nearestHole(p.x, p.y)).toBeNull();
    expect(nearestHole(p.x, p.y, 12, 2)).toBe('f40');
    expect(nearestHole(holePos('f30').x, p.y, 12, 2)).toBe('f30');
  });

  it('keeps default spans on one board', () => {
    expect(shiftHole('f30', 1)).toBeNull();
    expect(shiftHole('f31', 2)).toBe('f33');
  });

  it('places parts on board 2 only once it is there', () => {
    const one: Circuit = { battery: BATTERY, parts: [] };
    expect(legsValid(one, 'resistor', ['f40', 'f44'])).toBe(false);
    expect(legsValid({ ...one, boards: 2 }, 'resistor', ['f40', 'f44'])).toBe(true);
    // A wire bridges the boards.
    expect(legsValid({ ...one, boards: 2 }, 'wire', ['bp10', 'bp40'])).toBe(true);
  });

  it('lights an LED on board 2 fed from board 1 by jumpers', () => {
    const w = (id: string, a: string, b: string): Part => ({ id, kind: 'wire', label: id, legs: [a, b] });
    const parts: Part[] = [
      w('w1', 'bp10', 'bp40'),
      w('w2', 'bn10', 'bn40'),
      w('w3', 'bp42', 'j42'),
      { id: 'r1', kind: 'resistor', label: 'R1', legs: ['i42', 'i46'], ohms: 470 },
      { id: 'd1', kind: 'led', label: 'D1', legs: ['f46', 'f47'] },
      w('w4', 'j47', 'bn47'),
    ];
    const sim = simulate({ battery: BATTERY, parts, boards: 2 });
    expect(sim.led.get('d1')).toBe('lit');
    // Without the jumpers, board 2's rails are dead.
    expect(simulate({ battery: BATTERY, parts: parts.slice(2), boards: 2 }).led.get('d1')).toBe('off');
  });
});
