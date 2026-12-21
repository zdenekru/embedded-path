/// <reference types="node" />
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { applyLayoutToSource } from './src/map/layoutSource.ts';
import type { MapLayout } from './src/map/mapEdit.ts';

/**
 * The game's version, e.g. "0.3.1 (108)": major.minor from package.json, then the number of
 * commits since the one that last changed that version (itself counted as 1), so a bump to 0.3.0
 * starts at 0.3.1 and every commit after it gets the next patch number; in brackets the number of
 * all commits so far. The deploy checks out the full history.
 */
function version(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  const [major, minor] = pkg.version.split('.');
  let n = '0';
  let all = '0';
  try {
    const bump = execSync('git log -1 --format=%H -G\'"version"\' -- package.json', { encoding: 'utf8' }).trim();
    n = execSync(bump ? `git rev-list --count ${bump}^..HEAD` : 'git rev-list --count HEAD', { encoding: 'utf8' }).trim();
    all = execSync('git rev-list --count HEAD', { encoding: 'utf8' }).trim();
  } catch {
    // No git (a source archive): keep 0.
  }
  return `${major}.${minor}.${n} (${all})`;
}

/**
 * Dev mode's map editor: POST /__dev/map-layout with the edited layout writes it into
 * src/map/hexes.ts (positions, opening lines, slots, edges); the dev server then reloads the page.
 * Only under `npm run dev`.
 */
function mapLayoutPlugin(): Plugin {
  const file = new URL('./src/map/hexes.ts', import.meta.url);
  return {
    name: 'embedded-path-map-layout',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/map-layout', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('POST only');
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
        req.on('end', () => {
          try {
            const layout = JSON.parse(body) as MapLayout;
            const src = readFileSync(file, 'utf8');
            const next = applyLayoutToSource(src, layout);
            if (next !== src) writeFileSync(file, next);
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end(e instanceof Error ? e.message : String(e));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version()) },
  plugins: [mapLayoutPlugin()],
});
