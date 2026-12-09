/// <reference types="node" />
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/**
 * The game's version: major.minor from package.json, then the number of commits, so every
 * commit gets the next patch number (0.1.47, 0.1.48…). The deploy checks out the full history.
 */
function version(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  const [major, minor] = pkg.version.split('.');
  let n = '0';
  try {
    n = execSync('git rev-list --count HEAD', { encoding: 'utf8' }).trim();
  } catch {
    // No git (a source archive): keep 0.
  }
  return `${major}.${minor}.${n}`;
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version()) },
});
