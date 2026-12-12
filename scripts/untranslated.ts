/**
 * Lists text not yet translated (not inside t('English', 'Čeština')).
 * Usage: node scripts/untranslated.ts [file or folder…]   (default: src)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { findUntranslated } from '../src/i18n/scan.ts';
import { SKIP } from '../src/i18n/skip.ts';

function files(p: string): string[] {
  if (statSync(p).isDirectory()) return readdirSync(p).flatMap((f) => files(join(p, f)));
  return p.endsWith('.ts') && !p.endsWith('.test.ts') && !SKIP.some((s) => p.endsWith(s)) ? [p] : [];
}

const args = process.argv.slice(2);
let total = 0;
for (const f of (args.length ? args : ['src']).flatMap(files)) {
  const found = findUntranslated(readFileSync(f, 'utf8'));
  total += found.length;
  for (const u of found) console.log(`${f}:${u.line}  ${u.text}`);
}
console.log(`${total} untranslated`);
