declare const __APP_VERSION__: string;

/** The game's version, 0.1.N where N counts the commits (set at build time, see vite.config.ts). */
export const VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
