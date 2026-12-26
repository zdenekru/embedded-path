import { clearSandbox } from '../challenge/sandbox';
import { clearMaker } from '../pcb/pcbMaker';
import { clearAir } from '../air/airSave';
import { clearCabinets } from '../cabinet/model';
import { clearPrograms } from '../plc/save';
import { DEV_MODE } from '../devMode';
import { t } from '../i18n';
import { VERSION } from '../version';
import { store } from '../state/store';
import { fragment, h } from './dom';
import { setMotorHum } from './sound';
import { ICONS } from './icons';
import { fullscreen, toggleNight } from './theme';

export interface TopbarOptions {
  crumbs: string[];
  onHome(): void;
  extra?: HTMLElement[];
  /** Buttons on the left, right after the title (the sandboxes' Challenges). */
  lead?: HTMLElement[];
  /**
   * Dev mode: what Dev: Restart does on this screen. Inside a challenge, a test or the sandbox it
   * starts just that again; without it (menu, map) it wipes the whole game.
   */
  devRestart?: { title: string; run(): void };
}

/** The bar on top of the map and challenge screens. */
export function topbar(opts: TopbarOptions): HTMLElement {
  const home = h('button', { class: 'brand', type: 'button', title: t(`Main menu (version ${VERSION})`, `Hlavní nabídka (verze ${VERSION})`) }, 'Embedded Path', h('span', { class: 'brand-version' }, `v${VERSION}`));
  home.addEventListener('click', opts.onHome);
  const crumbs = h('div', { class: 'crumbs' }, opts.crumbs.join('  ›  '));
  const dev = DEV_MODE ? [devRestartButton(opts.devRestart)] : [];
  return h('header', { class: 'topbar' }, home, ...(opts.lead ?? []), crumbs, h('div', { class: 'spacer' }), ...dev, ...(opts.extra ?? []), soundButton(), nightButton(), fullscreenButton());
}

/**
 * Dev mode only: forget all progress and the sandbox board at once (settings stay) and start the
 * game again from the main menu, without the menu's confirmation.
 */
function devRestartButton(scoped?: TopbarOptions['devRestart']): HTMLButtonElement {
  if (scoped) return iconButton(ICONS.reset, scoped.title, scoped.run, { text: t('Dev: Restart', 'Dev: Znovu'), cls: 'dev' });
  return iconButton(
    ICONS.reset,
    t('Dev mode: wipe all progress and the sandbox, and start again', 'Dev režim: smazat celý postup i sandbox a začít znovu'),
    () => {
      store.reset();
      clearSandbox();
      clearMaker();
      clearCabinets();
      clearPrograms();
      clearAir();
      location.reload();
    },
    { text: t('Dev: Restart', 'Dev: Znovu'), cls: 'dev' },
  );
}

/**
 * After "Keep tinkering": a Next Level button (in a sandbox: Next challenge) beside the Map button in the top bar, so the
 * way on stays one tap away. Adding it twice does nothing.
 */
export function addNextButton(mapBtn: HTMLElement, go: () => void, what: 'level' | 'challenge' = 'level'): void {
  if (mapBtn.parentElement?.querySelector('.next-challenge')) return;
  const [title, text] = what === 'level'
    ? [t('Go on to the next level', 'Pokračovat další úrovní'), t('Next Level', 'Další úroveň')]
    : [t('Go on to the next challenge', 'Pokračovat další výzvou'), t('Next challenge', 'Další výzva')];
  mapBtn.after(iconButton(ICONS.chevronRight, title, go, { text, cls: 'primary next-challenge' }));
}

export function iconButton(icon: string, label: string, onClick: () => void, opts: { text?: string; cls?: string } = {}): HTMLButtonElement {
  const b = h('button', { class: `btn icon ${opts.cls ?? ''}`, type: 'button', 'aria-label': opts.text ? null : label, title: label });
  b.append(fragment(icon));
  if (opts.text) b.append(h('span', {}, opts.text));
  b.addEventListener('click', onClick);
  return b;
}

export function soundButton(): HTMLButtonElement {
  const b = h('button', { class: 'btn icon', type: 'button' });
  const paint = (): void => {
    const on = store.get().settings.sound;
    b.replaceChildren(fragment(on ? ICONS.soundOn : ICONS.soundOff));
    b.title = on ? t('Mute sounds', 'Vypnout zvuky') : t('Turn sounds on', 'Zapnout zvuky');
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(on));
  };
  paint();
  b.addEventListener('click', () => {
    store.setSound(!store.get().settings.sound);
    if (!store.get().settings.sound) setMotorHum(0); // a running motor falls silent too
    paint();
  });
  return b;
}

export function nightButton(): HTMLButtonElement {
  const b = h('button', { class: 'btn icon', type: 'button' });
  const paint = (): void => {
    const night = store.get().settings.night;
    b.replaceChildren(fragment(night ? ICONS.sun : ICONS.moon));
    b.title = night ? t('Day mode', 'Denní režim') : t('Night mode', 'Noční režim');
    b.setAttribute('aria-label', b.title);
  };
  paint();
  b.addEventListener('click', () => {
    toggleNight();
    paint();
  });
  return b;
}

export function fullscreenButton(): HTMLButtonElement | null {
  if (!fullscreen.supported()) return null;
  const b = h('button', { class: 'btn icon', type: 'button' });
  const paint = (): void => {
    const on = fullscreen.active();
    b.replaceChildren(fragment(on ? ICONS.exitFullscreen : ICONS.fullscreen));
    b.title = on ? t('Exit fullscreen', 'Ukončit celou obrazovku') : t('Fullscreen', 'Celá obrazovka');
    b.setAttribute('aria-label', b.title);
  };
  paint();
  b.addEventListener('click', () => void fullscreen.toggle());
  document.addEventListener('fullscreenchange', paint);
  return b;
}

export interface ModalAction {
  label: string;
  primary?: boolean;
  onClick(): void;
}

/** A simple dialog. Returns a function that closes it. */
export function modal(content: Node[], actions: ModalAction[], opts: { dismissable?: boolean; onDismiss?: () => void } = {}): () => void {
  const dialog = h('dialog', { class: 'modal' });
  const close = (): void => {
    dialog.close();
    dialog.remove();
  };
  const bar = h('div', { class: 'modal-actions' });
  for (const a of actions) {
    const b = h('button', { class: a.primary ? 'btn primary' : 'btn', type: 'button' }, a.label);
    b.addEventListener('click', () => {
      close();
      a.onClick();
    });
    bar.append(b);
  }
  dialog.append(h('div', { class: 'modal-body' }, ...content), bar);
  dialog.addEventListener('cancel', (e) => {
    if (opts.dismissable === false) e.preventDefault();
    else {
      close();
      opts.onDismiss?.();
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  return close;
}
