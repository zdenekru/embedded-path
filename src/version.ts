declare const __APP_VERSION__: string;

/** The game's version, "0.3.N (C)": N commits since the 0.3 bump, C all commits (set at build time, see vite.config.ts). */
export const VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
