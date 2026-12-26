/**
 * Project files: the sandbox's breadboard, the PCB Maker's design, the Cabinet sandbox's build or the PLC Workshop's program, saved to the player's own disk
 * and opened again later, in any language and in any later version of the game.
 *
 * The file is JSON: a small envelope (what it is, which format version) around the project's data.
 * The data holds no translated text: part kinds, values and names are the game's own English words
 * and plain numbers, so a file saved in Czech opens in English and the other way round.
 *
 * Keeping old files working:
 *  - Only add to the data. A new field must be optional, with the old behaviour when it is missing.
 *  - Never rename or reuse a part kind, a footprint id or an enum value; add new ones instead.
 *  - If the shape of the data ever has to change, raise PROJECT_VERSION and add a step to
 *    MIGRATIONS that turns the previous version's data into the new one.
 *  - Readers check every value and skip what they do not know (a part from a newer version of the
 *    game, say), telling the player, rather than refusing the whole file.
 */

import { VERSION } from '../version';

export const PROJECT_FORMAT = 'embedded-path-project';
/** The data format written now. */
export const PROJECT_VERSION = 1;

export type ProjectKind = 'sandbox' | 'pcb-maker' | 'cabinet' | 'plc';
/** Every kind a file may be: adding a ProjectKind fails to compile until it is listed here. */
const KINDS: Record<ProjectKind, true> = { sandbox: true, 'pcb-maker': true, cabinet: true, plc: true };

interface Envelope {
  format: typeof PROJECT_FORMAT;
  version: number;
  kind: ProjectKind;
  /** The game version that wrote it (for the curious; readers go by `version`). */
  app: string;
  /** ISO time of saving. */
  saved: string;
  data: unknown;
}

/**
 * Upgrades, one per format version: MIGRATIONS[n] turns version n data of the given kind into
 * version n + 1. Version 1 is the first, so there are none yet.
 */
const MIGRATIONS: Record<number, (kind: ProjectKind, data: unknown) => unknown> = {};

export function projectJson(kind: ProjectKind, data: unknown, now = new Date()): string {
  const env: Envelope = { format: PROJECT_FORMAT, version: PROJECT_VERSION, kind, app: VERSION, saved: now.toISOString(), data };
  return JSON.stringify(env, null, 1);
}

export type ProjectRead =
  | { ok: true; kind: ProjectKind; data: unknown; /** Written by a newer game: some of it may be skipped. */ newer: boolean }
  | { ok: false; error: 'not-json' | 'not-project' | 'unknown-kind' };

/** Unwrap a project file's text and bring its data up to the current format. */
export function readProject(text: string): ProjectRead {
  let env: Partial<Envelope>;
  try {
    env = JSON.parse(text) as Partial<Envelope>;
  } catch {
    return { ok: false, error: 'not-json' };
  }
  if (!isObj(env) || env.format !== PROJECT_FORMAT || typeof env.version !== 'number' || !isObj(env.data)) return { ok: false, error: 'not-project' };
  if (typeof env.kind !== 'string' || !Object.hasOwn(KINDS, env.kind)) return { ok: false, error: 'unknown-kind' };
  let data: unknown = env.data;
  for (let v = Math.max(1, Math.floor(env.version)); v < PROJECT_VERSION; v++) data = MIGRATIONS[v]?.(env.kind, data) ?? data;
  return { ok: true, kind: env.kind as ProjectKind, data, newer: env.version > PROJECT_VERSION };
}

/** A file name such as "sandbox-2026-12-15-1430.json". */
export function projectFileName(kind: ProjectKind, now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${kind}-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

interface SavePickerWindow {
  showSaveFilePicker?: (opts: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<{
    createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
  }>;
}

/**
 * Save to the player's disk: a Save As dialog where the browser has one, a download elsewhere.
 * Resolves false when the player cancelled.
 */
export async function saveProjectFile(kind: ProjectKind, data: unknown, description: string): Promise<boolean> {
  const json = projectJson(kind, data);
  const name = projectFileName(kind);
  const w = window as unknown as SavePickerWindow;
  if (w.showSaveFilePicker) {
    try {
      const handle = await w.showSaveFilePicker({ suggestedName: name, types: [{ description, accept: { 'application/json': ['.json'] } }] });
      const out = await handle.createWritable();
      await out.write(json);
      await out.close();
      return true;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return false;
      // Not allowed here (an iframe, say): fall back to a download.
    }
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Let the player pick a project file; resolves its name and text, or null when nothing was picked. */
export function pickProjectFile(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(
        (text) => resolve({ name: file.name, text }),
        () => resolve(null),
      );
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

// ---------------------------------------------------------------- helpers for the readers

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

export function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** What a reader had to leave out, counted by what it was, for one message to the player. */
export class Skipped {
  private readonly counts = new Map<string, { n: number; examples: Set<string> }>();
  add(what: string, example?: string): void {
    const c = this.counts.get(what) ?? { n: 0, examples: new Set<string>() };
    c.n++;
    if (example) c.examples.add(example);
    this.counts.set(what, c);
  }
  get empty(): boolean {
    return this.counts.size === 0;
  }
  entries(): { what: string; n: number; examples: string[] }[] {
    return [...this.counts].map(([what, c]) => ({ what, n: c.n, examples: [...c.examples].slice(0, 3) }));
  }
}
