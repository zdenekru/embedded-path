import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { HEXES, REALMS, hexCenter, hexRadius } from './hexes';
import { applyLayoutToSource } from './layoutSource';
import { addLine, applyLayout, layoutProblems, lineKey, lineProblem, moveMain, moveOffshoot, problemsIfMoved, removeLine, snapshotLayout } from './mapEdit';
import { invalidateLayout } from './hexes';

const original = snapshotLayout();
afterEach(() => applyLayout(original));

const hex = (id: string) => HEXES.find((x) => x.id === id)!;
const realm = (id: string) => REALMS.find((r) => r.id === id)!;

function expectNothingOnTop(): void {
  for (let i = 0; i < HEXES.length; i++) {
    for (let j = i + 1; j < HEXES.length; j++) {
      const a = hexCenter(HEXES[i]);
      const b = hexCenter(HEXES[j]);
      expect(Math.hypot(a.x - b.x, a.y - b.y), `${HEXES[i].id} vs ${HEXES[j].id}`).toBeGreaterThan((hexRadius(HEXES[i]) + hexRadius(HEXES[j])) * 0.97);
    }
  }
}

describe('dev mode: map editor', () => {
  it('moves a main hex onto a taken cell: the one there makes way, off-shoots follow', () => {
    const fl = hex('first-light');
    const me = hex('measuring');
    const before = hexCenter(hex('led-colours'));
    const shift = { x: hexCenter(me).x - hexCenter(fl).x, y: hexCenter(me).y - hexCenter(fl).y };
    const cell = [me.q, me.r];
    moveMain(fl, realm('basic'), me.q, me.r);
    expect([fl.q, fl.r]).toEqual(cell);
    expect([me.q, me.r]).not.toEqual(cell);
    // The side hex rode along with its parent (unless it had to make way itself).
    const after = hexCenter(hex('led-colours'));
    if (hex('led-colours').slot === 1) expect(after).toEqual({ x: before.x + shift.x, y: before.y + shift.y });
    expectNothingOnTop();
  });

  it('moves a main hex into another world', () => {
    const sw = hex('switches');
    moveMain(sw, realm('pcb'), 2, -2);
    expect(sw.realm).toBe('pcb');
    expectNothingOnTop();
  });

  it('moves an off-shoot to a taken gap: the one there makes way', () => {
    moveOffshoot(hex('led-colours'), 2);
    expect(hex('led-colours').slot).toBe(2);
    expect(hex('rgb-led').slot).not.toBe(2);
    expectNothingOnTop();
  });

  it('adds and removes opening lines, but never a loop', () => {
    const fl = hex('first-light');
    const sp = hex('series-parallel');
    expect(lineProblem(sp, fl)).toMatch(/loop/);
    expect(lineProblem(fl, fl)).toBeTruthy();
    expect(lineProblem(fl, hex('led-colours'))).toBeTruthy();
    expect(lineProblem(hex('switches'), sp)).toBeNull();
    addLine(hex('switches'), sp);
    expect(sp.requires).toContain('switches');
    removeLine(hex('switches'), sp);
    expect(sp.requires).not.toContain('switches');
  });
});

describe('dev mode: layout problems in the editor', () => {
  it('finds a line over a hex and hexes on top of each other', () => {
    const [a, b, c] = ['first-light', 'switches', 'series-parallel'].map(hex);
    Object.assign(a, { q: 0, r: 0 });
    Object.assign(b, { q: 2, r: 0, requires: ['first-light'] });
    Object.assign(c, { q: 1, r: 0 });
    invalidateLayout();
    const p = layoutProblems();
    expect(p.lines.has(lineKey('first-light', 'switches'))).toBe(true);
    expect(p.hexes.has('series-parallel')).toBe(true);
    Object.assign(c, { q: 2, r: 0 });
    invalidateLayout();
    expect(layoutProblems().hexes.has('switches')).toBe(true);
  });

  it('judges a drop without moving anything', () => {
    const before = snapshotLayout();
    problemsIfMoved(hex('first-light'), { realm: realm('basic'), q: 5, r: -3 });
    expect(snapshotLayout()).toEqual(before);
  });
});

describe('dev mode: writing the layout into hexes.ts', () => {
  const src = readFileSync(new URL('./hexes.ts', import.meta.url), 'utf8');

  it('leaves the file as it is when nothing changed', () => {
    expect(applyLayoutToSource(src, original)).toBe(src);
  });

  it('writes positions, worlds, opening lines, gaps and edges', () => {
    const layout = snapshotLayout();
    const fl = layout.main.find((m) => m.id === 'first-light')!;
    Object.assign(fl, { q: 5, r: -2, realm: 'iot', requires: ['logic'] });
    const fln = layout.main.find((m) => m.id === 'first-lines')!;
    Object.assign(fln, { realm: 'basic' });
    layout.offshoots.find((o) => o.id === 'rgb-led')!.slot = 4;
    layout.offshoots.find((o) => o.id === 'first-light-test')!.edge = 0;
    const out = applyLayoutToSource(src, layout);
    expect(out).toMatch(/id: 'first-light',\s+code: 'FL', realm: 'iot',\s+q: 5,\s+r: -2,[\s\S]*?requires: \['logic'\]/);
    expect(out).toMatch(/\{ id: 'first-lines', code: 'FLN', q: -4, r: 2,/);
    expect(out).toContain("['first-light', 4, 'rgb-led', 'FL-2',");
    expect(out).toContain("['first-light', 0],");
    // Nothing else changed: only those lines differ.
    const a = src.split('\n');
    const b = out.split('\n');
    expect(b.length).toBe(a.length);
    expect(a.filter((line, i) => line !== b[i]).length).toBe(7);
  });
});
