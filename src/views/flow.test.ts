import { describe, expect, it } from 'vitest';
import { flowSpeed } from './schematicView';

describe('Current flow speed', () => {
  it('stands still below a microamp, gets faster with every ten times more, either direction', () => {
    expect(flowSpeed(0)).toBe(0);
    expect(flowSpeed(5e-7)).toBe(0);
    const steps = [1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1].map(flowSpeed);
    for (let k = 1; k < steps.length; k++) expect(steps[k]).toBeGreaterThan(steps[k - 1]);
    expect(flowSpeed(-0.01)).toBe(flowSpeed(0.01));
    // A transistor's base (about 1 mA) and its collector (150 mA) look clearly different.
    expect(flowSpeed(0.15) / flowSpeed(0.001)).toBeGreaterThan(1.8);
    expect(flowSpeed(100)).toBeLessThanOrEqual(260);
  });
});
