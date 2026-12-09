import type { Screen } from '../challenge/challengeScreen';
import { clearSandbox } from '../challenge/sandbox';
import { clearMaker } from '../pcb/pcbMaker';
import { store } from '../state/store';
import { fullscreenButton, modal, nightButton, soundButton } from './chrome';
import { h, s } from './dom';
import { VERSION } from '../version';

export interface MenuNav {
  play(): void;
}

export function menuScreen(nav: MenuNav): Screen {
  const hasProgress = store.hasProgress();
  const play = h('button', { class: 'btn primary big', type: 'button' }, hasProgress ? 'Continue' : 'Start');
  play.addEventListener('click', nav.play);

  const reset = h('button', { class: 'btn ghost', type: 'button', hidden: !hasProgress }, 'Reset progress');
  reset.addEventListener('click', () => {
    modal([h('h2', {}, 'Reset all progress?'), h('p', {}, 'Mastered hexes and the sandbox board will be forgotten. Your night mode setting stays.')], [
      { label: 'Cancel', onClick: () => undefined },
      {
        label: 'Reset',
        primary: true,
        onClick: () => {
          store.reset();
          clearSandbox();
          clearMaker();
          reset.hidden = true;
          play.textContent = 'Start';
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
      menuArt(),
      h('h1', {}, 'Embedded Path'),
      h('p', { class: 'tagline' }, 'Learn electronics by building it: from your first LED to programming microcontrollers.'),
      h('div', { class: 'menu-actions' }, play),
      h('div', { class: 'menu-settings' }, h('span', { class: 'muted' }, 'Sound'), soundButton(), h('span', { class: 'muted' }, 'Night mode'), nightButton(), h('span', { class: 'muted' }, 'Fullscreen'), fullscreenButton()),
      reset,
      h('div', { class: 'menu-version muted' }, `Version ${VERSION}`),
    ),
  );
  return { el, destroy: () => undefined };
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
