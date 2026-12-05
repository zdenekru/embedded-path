/**
 * Dev mode: testing shortcuts (finish a challenge or master a hex with one button).
 * On only under the Vite dev server (`npm run dev`); `import.meta.env.DEV` is false in
 * `npm run build`, so the shortcuts are compiled out of the game players get.
 */
export const DEV_MODE: boolean = import.meta.env.DEV;
