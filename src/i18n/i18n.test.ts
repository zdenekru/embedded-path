import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { csPlural, lang, setLangForTests, t } from './index';
import { findUntranslated, looksLikeText } from './scan';
import { SKIP } from './skip';

const root = new URL('..', import.meta.url).pathname;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return p.endsWith('.ts') && !p.endsWith('.test.ts') && !SKIP.some((s) => p.endsWith(s)) ? [p] : [];
  });
}

describe('languages', () => {
  it('speaks English by default, Czech on request', () => {
    expect(lang()).toBe('en');
    expect(t('Start', 'Začít')).toBe('Start');
    setLangForTests('cs');
    expect(t('Start', 'Začít')).toBe('Začít');
    setLangForTests('en');
  });

  it('counts Czech plurals', () => {
    expect([0, 1, 2, 4, 5, 21].map((n) => csPlural(n, 'výzva', 'výzvy', 'výzev'))).toEqual(['výzev', 'výzva', 'výzvy', 'výzvy', 'výzev', 'výzev']);
  });

  it('tells text from code', () => {
    expect(looksLikeText('Reset progress')).toBe(true);
    expect(looksLikeText('Build your first circuit')).toBe(true);
    expect(looksLikeText('<b>Ohm’s law</b> says the current is…')).toBe(true);
    expect(looksLikeText('btn icon dev')).toBe(false);
    expect(looksLikeText('first-light')).toBe(false);
    expect(looksLikeText('Enter')).toBe(false);
  });

  it('finds text outside t(), and none inside', () => {
    const src = [
      "const a = t('Reset progress', 'Obnovit postup');",
      "const b = 'Reset progress';",
      'const c = t(`${n} of the hexes`, `${n} hexů`);',
      'const d = `${n} of the hexes`;',
      "throw new Error('The file is not there');",
      "const e = 'Not this one'; // i18n-ignore",
      "const f = t(x ? 'Yes it is' : 'No it is not', x ? 'Ano' : 'Ne');",
    ].join('\n');
    expect(findUntranslated(src).map((u) => u.line)).toEqual([2, 4]);
  });

  it('has every text the player can read in both languages', () => {
    const missing = sources(root).flatMap((f) => findUntranslated(readFileSync(f, 'utf8')).map((u) => `${f.slice(root.length)}:${u.line}  ${u.text}`));
    expect(missing, `${missing.length} texts without a translation (node scripts/untranslated.ts lists them)`).toEqual([]);
  });
});
