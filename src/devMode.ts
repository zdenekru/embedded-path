/**
 * Dev mode: testing shortcuts (finish a challenge or master a hex with one button).
 * On only under the Vite dev server (`npm run dev`); `import.meta.env.DEV` is false in
 * `npm run build`, so the shortcuts are compiled out of the game players get.
 */
export const DEV_MODE: boolean = import.meta.env.DEV;

const VIEW_ALL_KEY = 'embedded-path/dev-view-all';

/** Dev mode: the map shows every world and hex, unlocked or not (kept for the browser session). */
export function devViewAll(): boolean {
  return DEV_MODE && sessionStorage.getItem(VIEW_ALL_KEY) === '1';
}

export function setDevViewAll(on: boolean): void {
  if (on) sessionStorage.setItem(VIEW_ALL_KEY, '1');
  else sessionStorage.removeItem(VIEW_ALL_KEY);
}
