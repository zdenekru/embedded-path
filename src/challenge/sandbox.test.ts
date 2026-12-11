import { describe, expect, it } from 'vitest';
import { HEXES } from '../map/hexes';
import { CHALLENGES } from './challenges';
import { encounteredChallenges, sandboxDef, sandboxKit } from './sandbox';

const all = Object.keys(CHALLENGES);

describe('sandbox kit', () => {
  it('is empty before any challenge', () => {
    const kit = sandboxKit(encounteredChallenges(() => false, () => false));
    expect(kit.toolbox).toEqual([]);
    expect(kit.instruments).toEqual(['none']);
    expect(kit.ac).toBe(false);
  });

  it('gathers the parts of finished challenges only', () => {
    const kit = sandboxKit(encounteredChallenges((id) => id === 'first-light-led', () => false));
    expect(kit.from).toBe(1);
    expect(kit.toolbox.map((t) => t.kind)).toContain('led');
    expect(kit.toolbox.some((t) => t.kind === 'capacitor')).toBe(false);
  });

  it('counts every challenge of a mastered hex', () => {
    const hex = HEXES.find((x) => x.id === 'rectifiers')!;
    const kit = sandboxKit(encounteredChallenges(() => false, (id) => id === hex.id));
    expect(kit.from).toBe(hex.challenges.length);
    expect(kit.ac).toBe(true);
    expect(kit.instruments).toContain('scope');
    expect(kit.toolbox.some((t) => t.kind === 'capacitor')).toBe(true);
  });

  it('lists each part once, never a mystery resistor', () => {
    const kit = sandboxKit(all);
    const keys = kit.toolbox.map((t) => JSON.stringify(t));
    expect(new Set(keys).size).toBe(keys.length);
    expect(kit.toolbox.some((t) => t.kind === 'resistor' && t.unmarked)).toBe(false);
    expect(kit.instruments).toEqual(['none', 'meter', 'scope', 'single', 'tracer']);
    const resistors = kit.toolbox.filter((t) => t.kind === 'resistor').map((t) => (t.kind === 'resistor' ? t.ohms : 0));
    expect(resistors).toEqual([...resistors].sort((a, b) => a - b));
  });

  it('has no goals, so it never finishes', () => {
    const def = sandboxDef(sandboxKit(all), 'scope');
    expect(def.goals).toEqual([]);
    expect(def.meter).toBe(true);
    expect(def.instrument).toBe('scope');
    expect(sandboxDef(sandboxKit(all), 'none').meter).toBe(false);
  });
});
