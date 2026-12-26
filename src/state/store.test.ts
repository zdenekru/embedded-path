import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function loadWith(save: object) {
  vi.resetModules();
  const data = new Map([['embedded-path/save', JSON.stringify({ v: 1, ...save })]]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  return (await import('./store')).store;
}

it('TRM gave two levels to JCT: whoever had done the other three has mastered it', async () => {
  const done = await loadWith({ completed: ['trm-terminal-strip', 'trm-comb-bridge', 'trm-thick-enough', 'trm-b-or-c'] });
  expect(done.isMastered('terminals')).toBe(true);
  expect(done.isMastered('junctions')).toBe(false);
  // Today three of the four levels are not the whole hex.
  const three = await loadWith({ completed: ['trm-terminal-strip', 'trm-thick-enough', 'trm-b-or-c'] });
  expect(three.isMastered('terminals')).toBe(false);
  const partly = await loadWith({ completed: ['trm-terminal-strip', 'trm-comb-bridge', 'trm-plastic-case'] });
  expect(partly.isMastered('terminals')).toBe(false);
  expect(partly.isCompleted('trm-comb-bridge')).toBe(true);
});
