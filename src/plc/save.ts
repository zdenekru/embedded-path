/** Programs the player left, one per level (and one per machine and language in the free cabinet), as text. */

const KEY = 'embedded-path/plc/';

export function loadProgram(id: string): string | null {
  try {
    return localStorage.getItem(KEY + id);
  } catch {
    return null;
  }
}

export function saveProgram(id: string, text: string): void {
  try {
    if (text) localStorage.setItem(KEY + id, text);
    else localStorage.removeItem(KEY + id);
  } catch {
    // Storage full or blocked: the program just is not kept.
  }
}

export function clearPrograms(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) localStorage.removeItem(k);
  } catch {
    // Nothing to do.
  }
}
