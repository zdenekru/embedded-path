import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import type { Part } from '../circuit/types';
import { readSandboxProject, sandboxProject, type SandboxKit, type SandboxSave } from '../challenge/sandbox';
import { makerFromBreadboard } from '../pcb/fromBreadboard';
import { makerProject, readMakerProject } from '../pcb/pcbMaker';
import { setLangForTests } from '../i18n';
import { PROJECT_FORMAT, PROJECT_VERSION, projectJson, readProject } from './projectFile';

let n = 0;
const part = (kind: Part['kind'], label: string, a: string, b: string, extra: Partial<Part> = {}): Part => ({ id: `p${++n}`, kind, label, legs: [a as HoleId, b as HoleId], ...extra });

const KIT: SandboxKit = { toolbox: [], instruments: ['none', 'meter'], ac: false, from: 1 };

function build(): SandboxSave {
  n = 0;
  return {
    battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' },
    instrument: 'meter',
    boards: 2,
    parts: [
      part('wire', 'W1', 'bp5', 'j5', { color: '#C9281C' }),
      part('resistor', 'R1', 'h5', 'h9', { ohms: 470 }),
      part('led', 'D1', 'g9', 'g10', { ledColor: 'green' }),
      part('capacitor', 'C1', 'f12', 'f14', { uf: 100, ratedV: 16, vC: 4.2 }),
      part('pot', 'RV1', 'a20', 'a22', { ohms: 10000, pos: 0.3 }),
      part('reg', 'U1', 'a40', 'a42', { model: 'LM317', heatsink: true }),
      part('ldr', 'LDR1', 'f50', 'f52', { light: 'dusk' }),
      part('switch', 'S1', 'c25', 'c27', { closed: true }),
    ],
  };
}

/** Save then open, as the buttons do. */
function roundTrip(save: SandboxSave): ReturnType<typeof readSandboxProject> {
  const file = readProject(projectJson('sandbox', sandboxProject(save)));
  if (!file.ok) throw new Error('unreadable');
  return readSandboxProject(file.data, KIT);
}

describe('project files', () => {
  it('a sandbox build comes back as it was, without what the simulation remembers', () => {
    const save = build();
    const { save: back, skipped } = roundTrip(save);
    expect(skipped.empty).toBe(true);
    expect(back.instrument).toBe('meter');
    expect(back.boards).toBe(2);
    expect(back.battery).toEqual(save.battery);
    const strip = (p: Part): Partial<Part> => {
      const { id: _id, vC: _vC, ...rest } = p;
      return rest;
    };
    expect(back.parts.map(strip)).toEqual(save.parts.map(strip));
    expect(back.parts.find((p) => p.label === 'C1')?.vC).toBeUndefined();
  });

  it('holds no translated words: the same file in English and in Czech', () => {
    setLangForTests('en');
    const en = projectJson('sandbox', sandboxProject(build()), new Date(0));
    setLangForTests('cs');
    const cs = projectJson('sandbox', sandboxProject(build()), new Date(0));
    setLangForTests('en');
    expect(cs).toBe(en);
    const maker = makerFromBreadboard({ battery: build().battery, parts: build().parts });
    setLangForTests('cs');
    const csMaker = makerFromBreadboard({ battery: build().battery, parts: build().parts });
    setLangForTests('en');
    expect(JSON.stringify(csMaker)).toBe(JSON.stringify(maker));
  });

  it('parts a later version adds are left out and counted; the rest opens', () => {
    const file = JSON.parse(projectJson('sandbox', sandboxProject(build()))) as { version: number; data: { parts: unknown[] } };
    file.version = PROJECT_VERSION + 3;
    file.data.parts.push({ id: 'p99', kind: 'opamp', label: 'U9', legs: ['a60', 'e60'] });
    file.data.parts.push({ id: 'p98', kind: 'led', label: 'D9', legs: ['c70', 'c71'], ledColor: 'ultraviolet', glow: 'extra' });
    const read = readProject(JSON.stringify(file));
    expect(read.ok && read.newer).toBe(true);
    const { save, skipped } = readSandboxProject(read.ok ? read.data : null, KIT);
    expect(save.parts).toHaveLength(build().parts.length + 1);
    expect(save.parts.at(-1)).toMatchObject({ kind: 'led', label: 'D9' });
    expect(save.parts.at(-1)?.ledColor).toBeUndefined();
    expect(save.boards).toBe(3);
    expect(skipped.entries()).toEqual([
      { what: 'kind', n: 1, examples: ['opamp'] },
      { what: 'setting', n: 1, examples: ['D9.ledColor'] },
    ]);
  });

  it('broken data is left out, never trusted', () => {
    const { save, skipped } = readSandboxProject(
      {
        battery: { volts: 'nine', plus: 'zz9' },
        instrument: 'tracer',
        parts: [null, { kind: 'toString', label: 'X', legs: ['a1', 'a5'] }, { kind: 'resistor', label: 'R1', legs: ['a1'] }, { kind: 'resistor', label: 'R2', legs: ['a1', 'a5'] }, { kind: 'wire', legs: ['a1', 'a1'] }],
      },
      KIT,
    );
    expect(save.battery).toMatchObject({ volts: 9, plus: 'bp2', minus: 'bn3' });
    expect(save.instrument).toBe('none');
    expect(save.parts).toEqual([]);
    expect(skipped.entries().map((e) => e.what).sort()).toEqual(['instrument', 'kind', 'part']);
  });

  it('other files are refused', () => {
    expect(readProject('not json')).toEqual({ ok: false, error: 'not-json' });
    expect(readProject('{"format":"something-else","version":1,"kind":"sandbox","data":{}}')).toEqual({ ok: false, error: 'not-project' });
    expect(readProject(`{"format":"${PROJECT_FORMAT}","version":1,"kind":"rocket","data":{}}`)).toEqual({ ok: false, error: 'unknown-kind' });
  });

  it('a PCB Maker design comes back as it was', () => {
    const design = makerFromBreadboard({ battery: build().battery, parts: build().parts });
    design.board.tracks.push({ id: 't1', layer: 'F', a: { x: 1, y: 1 }, b: { x: 5, y: 1 }, width: 0.5 });
    design.board.vias.push({ id: 'v2', at: { x: 5, y: 1 }, size: 0.6, drill: 0.3 });
    design.board.zones = [{ id: 'z3', layer: 'B', net: 'GND', outline: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], connect: 'solid' }];
    const file = readProject(projectJson('pcb-maker', makerProject(design)));
    expect(file.ok).toBe(true);
    const { save, skipped } = readMakerProject(file.ok ? file.data : null);
    expect(skipped.empty).toBe(true);
    expect(save).toEqual({ ...design, board: { ...design.board, zones: design.board.zones } });
  });

  it('a footprint a later version adds is left out with its symbol and footprint', () => {
    const design = makerFromBreadboard({ battery: build().battery, parts: build().parts });
    const data = JSON.parse(JSON.stringify(makerProject(design))) as { sch: { symbols: unknown[] }; board: { footprints: unknown[] } };
    data.sch.symbols.push({ ref: 'U8', fp: 'constructor', value: '', x: 0, y: 0, rot: 0 });
    data.sch.symbols.push({ ref: 'U9', fp: 'SOIC8', value: 'LM358', x: 0, y: 0, rot: 0 });
    data.board.footprints.push({ ref: 'U9', fp: 'SOIC8', value: 'LM358', x: 0, y: 0, rot: 0 });
    const { save, skipped } = readMakerProject(data);
    expect(save.sch.symbols).toHaveLength(design.sch.symbols.length);
    expect(save.board.footprints).toHaveLength(design.board.footprints.length);
    expect(skipped.entries()).toEqual([{ what: 'footprint', n: 2, examples: ['constructor', 'SOIC8'] }]);
  });
});
