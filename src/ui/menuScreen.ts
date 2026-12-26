import { track } from '../analytics';
import type { Screen } from '../challenge/challengeScreen';
import { clearSandbox } from '../challenge/sandbox';
import { clearMaker } from '../pcb/pcbMaker';
import { clearAir } from '../air/airSave';
import { clearPrograms } from '../plc/save';
import { store } from '../state/store';
import { fullscreenButton, modal, nightButton, soundButton } from './chrome';
import { h, s } from './dom';
import { refreshButton } from './refresh';
import { VERSION } from '../version';
import { LANGS, chooseLang, lang, t } from '../i18n';

export interface MenuNav {
  play(): void;
}

export function menuScreen(nav: MenuNav): Screen {
  const hasProgress = store.hasProgress();
  const play = h('button', { class: 'btn primary big', type: 'button' }, hasProgress ? t('Continue', 'Pokračovat') : t('Start', 'Začít'));
  play.addEventListener('click', nav.play);

  const reset = h('button', { class: 'btn ghost', type: 'button', hidden: !hasProgress }, t('Reset progress', 'Smazat postup'));
  reset.addEventListener('click', () => {
    modal([h('h2', {}, t('Reset all progress?', 'Smazat celý postup?')), h('p', {}, t('Mastered hexes and the sandbox board will be forgotten. Your night mode setting stays.', 'Zvládnuté hexy i deska v sandboxu budou zapomenuty. Nastavení nočního režimu zůstane.'))], [
      { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
      {
        label: t('Reset', 'Smazat'),
        primary: true,
        onClick: () => {
          store.reset();
          clearSandbox();
          clearMaker();
          clearPrograms();
          clearAir();
          reset.hidden = true;
          play.textContent = t('Start', 'Začít');
        },
      },
    ]);
  });

  const el = h(
    'div',
    { class: 'screen menu-screen' },
    h(
      'div',
      { class: 'menu-card' },
      languagePicker(),
      menuArt(),
      h('h1', {}, 'Embedded Path'),
      h('p', { class: 'tagline' }, t('Learn electronics by building it: from your first LED to programming microcontrollers.', 'Nauč se elektroniku tak, že ji postavíš: od první LED až po programování mikrokontrolérů.')),
      h('div', { class: 'menu-actions' }, play),
      h('div', { class: 'menu-settings' }, h('span', { class: 'muted' }, t('Sound', 'Zvuk')), soundButton(), h('span', { class: 'muted' }, t('Night mode', 'Noční režim')), nightButton(), h('span', { class: 'muted' }, t('Fullscreen', 'Celá obrazovka')), fullscreenButton()),
      reset,
      coffeeButton(),
      h(
        'p',
        { class: 'menu-disclaimer muted' },
        t('For entertainment and education only: real circuits behave differently and can be dangerous. You build anything real at your own risk. ', 'Jen pro zábavu a vzdělávání: skutečné obvody se chovají jinak a mohou být nebezpečné. Cokoli skutečného stavíš na vlastní riziko. '),
        h('a', { href: 'https://github.com/zdenekru/embedded-path/blob/main/DISCLAIMER.md', target: '_blank', rel: 'noopener' }, t('Disclaimer', 'Prohlášení')),
      ),
      h('div', { class: 'menu-version muted' }, t(`Version ${VERSION}`, `Verze ${VERSION}`)),
      refreshButton(),
    ),
  );
  return { el, destroy: () => undefined };
}

/**
 * Support the author: Buy Me a Coffee's button, drawn here as a plain link (their script writes it
 * with document.write, which would wipe this page, and it would load their code on every visit).
 */
function coffeeButton(): HTMLAnchorElement {
  const a = h(
    'a',
    { class: 'bmc-button', href: 'https://www.buymeacoffee.com/zdenekru', target: '_blank', rel: 'noopener', title: t('Enjoying the game? Support its author', 'Baví tě hra? Podpoř jejího autora') },
    s(
      'svg',
      { class: 'bmc-cup', width: 22, height: 30, viewBox: '0 0 22 30', 'aria-hidden': 'true' },
      s('path', { d: 'M2 6h18l-1 3H3z', fill: '#fff', stroke: '#000', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M3.5 9h15l-2.4 18.5a2 2 0 0 1-2 1.5H7.9a2 2 0 0 1-2-1.5z', fill: '#fff', stroke: '#000', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M5.2 14h11.6l-.9 7H6.1z', fill: '#FFDD00', stroke: '#000', 'stroke-width': 1 }),
      s('path', { d: 'M4 3.5h14', stroke: '#000', 'stroke-width': 1.2, 'stroke-linecap': 'round' }),
    ),
    h('span', {}, t('Buy me a coffee', 'Kup mi kafe')),
  ) as HTMLAnchorElement;
  a.addEventListener('click', () => track('support/buymeacoffee'));
  return a;
}

/** The language of the whole game: choosing another reloads it in that language. */
function languagePicker(): HTMLElement {
  const bar = h('div', { class: 'menu-langs', role: 'group', 'aria-label': t('Language', 'Jazyk') });
  for (const l of LANGS) {
    const on = l.id === lang();
    const b = h('button', { class: `btn small${on ? ' primary' : ''}`, type: 'button', lang: l.id, 'aria-pressed': String(on) }, h('span', { class: 'flag', 'aria-hidden': 'true' }, l.flag), l.name);
    b.addEventListener('click', () => chooseLang(l.id));
    bar.append(b);
  }
  return bar;
}

/** A small hex badge with a glowing LED. */
function menuArt(): SVGSVGElement {
  return s(
    'svg',
    { class: 'menu-art', width: 120, height: 120, viewBox: '-60 -60 120 120', 'aria-hidden': 'true' },
    s('defs', {}, s('radialGradient', { id: 'menu-glow' }, s('stop', { offset: '0', class: 'glow-in' }), s('stop', { offset: '1', class: 'glow-out' }))),
    s('circle', { r: 58, fill: 'url(#menu-glow)' }),
    s('polygon', { class: 'menu-hex', points: '0,-46 39.8,-23 39.8,23 0,46 -39.8,23 -39.8,-23' }),
    s('path', { class: 'menu-led-rim', d: 'M 11 -8.66 A 14 14 0 1 0 11 8.66 Z' }),
    s('circle', { r: 11, class: 'menu-led' }),
    s('ellipse', { cx: -4, cy: -4, rx: 3.5, ry: 2.5, fill: '#fff', opacity: 0.6 }),
  );
}
