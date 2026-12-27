import { track } from '../analytics';
import { t } from '../i18n';
import { h, s } from './dom';

/** The game's Discord server. Change the invite here only. */
const DISCORD_INVITE = 'https://discord.gg/abVVsjD7ZU';

/**
 * Support the author: Buy Me a Coffee's button, drawn here as a plain link (their script writes it
 * with document.write, which would wipe this page, and it would load their code on every visit).
 */
export function coffeeButton(): HTMLAnchorElement {
  const text = t('Buy me a coffee', 'Kup mi kafe');
  const a = h(
    'a',
    { class: 'bmc-button', href: 'https://www.buymeacoffee.com/zdenekru', target: '_blank', rel: 'noopener', 'aria-label': text, title: t('Enjoying the game? Support its author', 'Baví tě hra? Podpoř jejího autora') },
    s(
      'svg',
      { class: 'bmc-cup', width: 22, height: 30, viewBox: '0 0 22 30', 'aria-hidden': 'true' },
      s('path', { d: 'M2 6h18l-1 3H3z', fill: '#fff', stroke: '#000', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M3.5 9h15l-2.4 18.5a2 2 0 0 1-2 1.5H7.9a2 2 0 0 1-2-1.5z', fill: '#fff', stroke: '#000', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M5.2 14h11.6l-.9 7H6.1z', fill: '#FFDD00', stroke: '#000', 'stroke-width': 1 }),
      s('path', { d: 'M4 3.5h14', stroke: '#000', 'stroke-width': 1.2, 'stroke-linecap': 'round' }),
    ),
    h('span', {}, text),
  );
  a.addEventListener('click', () => track('support/buymeacoffee'));
  return a;
}

/** Join the Discord: the dark badge, with real text so that it can be translated. */
export function discordButton(): HTMLAnchorElement {
  const text = t('Join the Discord', 'Přidej se na Discord');
  const a = h(
    'a',
    { class: 'discord-button', href: DISCORD_INVITE, target: '_blank', rel: 'noopener', 'aria-label': text, title: t('Ask, share your builds and talk with other players', 'Ptej se, ukaž, co stavíš, a popovídej si s ostatními hráči') },
    s(
      'svg',
      { class: 'discord-chip', width: 32, height: 32, viewBox: '10 8 40 40', 'aria-hidden': 'true' },
      s('path', { class: 'dc-pins', d: 'M23 14V10M23 42V46M30 14V10M30 42V46M37 14V10M37 42V46M16 21H12M44 21H48M16 28H12M44 28H48M16 35H12M44 35H48' }),
      s('rect', { class: 'dc-body', x: 16, y: 14, width: 28, height: 28, rx: 4 }),
      s('path', { class: 'dc-trace', d: 'M22.5 35.5H28L32 31.5V24.5L36 20.5H37.5' }),
      s('circle', { class: 'dc-pad', cx: 22.5, cy: 35.5, r: 3 }),
      s('circle', { class: 'dc-pad', cx: 37.5, cy: 20.5, r: 3.2 }),
    ),
    h('span', {}, text),
  );
  a.addEventListener('click', () => track('community/discord'));
  return a;
}

/** Both links side by side: on the main menu, and small in the map's top bar. */
export function communityLinks(small = false): HTMLElement {
  return h('div', { class: `community-links${small ? ' small' : ''}` }, coffeeButton(), discordButton());
}
