import { t } from '../i18n';
import { iconButton } from './chrome';
import { h } from './dom';
import { ICONS } from './icons';

/**
 * Load the newest version of the game. The server lets browsers keep the page for a while, and
 * phones hide or lack a hard reload, so fetch the page past the browser's cache (which also
 * replaces the cached copy) and then reload; scripts and styles have a new name in every version,
 * so they follow. Without a connection the running game stays open.
 */
async function loadNewest(): Promise<void> {
  const res = await fetch(location.href, { cache: 'reload', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await res.text();
  location.reload();
}

/** The main menu's Refresh button, with a line under it when the server can't be reached. */
export function refreshButton(): HTMLElement {
  const note = h('div', { class: 'menu-refresh-note', role: 'status' });
  const b = iconButton(
    ICONS.rotate,
    t('Reload the game in its newest version; your progress stays', 'Znovu načíst hru v nejnovější verzi; postup zůstane'),
    () => {
      b.disabled = true;
      note.textContent = '';
      loadNewest().catch(() => {
        b.disabled = false;
        note.textContent = t('Could not reach the server. Check your connection and try again.', 'Server neodpovídá. Zkontroluj připojení a zkus to znovu.');
      });
    },
    { text: t('Refresh to newest version', 'Načíst nejnovější verzi'), cls: 'small' },
  );
  return h('div', { class: 'menu-refresh' }, b, note);
}
