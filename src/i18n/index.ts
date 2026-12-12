/**
 * Languages. Every text the player (or the dev) can see is written in all of them at once, where
 * it is used: `t('English', 'Čeština')`. The language is chosen on the main menu; choosing another
 * reloads the page, so text built when the game loads (hex titles, challenges, question banks) is
 * in the right language too. A test (i18n.test.ts) finds text left without a translation.
 */

export type Lang = 'en' | 'cs';

export const LANGS: { id: Lang; name: string; flag: string }[] = [
  { id: 'en', name: 'English', flag: '🇬🇧' },
  { id: 'cs', name: 'Čeština', flag: '🇨🇿' },
];

const KEY = 'embedded-path/lang';

function stored(): Lang {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    return v === 'cs' ? 'cs' : 'en';
  } catch {
    return 'en';
  }
}

let current: Lang = stored();

export function lang(): Lang {
  return current;
}

/** Choose a language: kept for the next visit, and the page reloads in it. */
export function chooseLang(next: Lang): void {
  if (next === current) return;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Private mode: this visit only.
  }
  location.reload();
}

/** Tests only: switch the language of text built from now on, without a reload. */
export function setLangForTests(next: Lang): void {
  current = next;
}

/** The text in the current language. */
export function t(en: string, cs: string): string {
  return current === 'cs' ? cs : en;
}

/**
 * Czech plural of a counted word: 1 výzva, 2–4 výzvy, 0 or 5+ výzev. Use inside t():
 * `t(`${n} challenge${n === 1 ? '' : 's'}`, `${n} ${csPlural(n, 'výzva', 'výzvy', 'výzev')}`)`.
 */
export function csPlural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n);
  if (!Number.isInteger(a)) return few;
  return a === 1 ? one : a >= 2 && a <= 4 ? few : many;
}
