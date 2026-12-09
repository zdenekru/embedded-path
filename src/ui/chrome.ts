import { clearSandbox } from '../challenge/sandbox';
import { clearMaker } from '../pcb/pcbMaker';
import { DEV_MODE } from '../devMode';
import { VERSION } from '../version';
import { store } from '../state/store';
import { fragment, h } from './dom';
import { ICONS } from './icons';
import { fullscreen, toggleNight } from './theme';

export interface TopbarOptions {
  crumbs: string[];
  onHome(): void;
  extra?: HTMLElement[];
  /**
   * Dev mode: what Dev: Restart does on this screen. Inside a challenge, a test or the sandbox it
   * starts just that again; without it (menu, map) it wipes the whole game.
   */
  devRestart?: { title: string; run(): void };
}

/** The bar on top of the map and challenge screens. */
export function topbar(opts: TopbarOptions): HTMLElement {
  const home = h('button', { class: 'brand', type: 'button', title: `Main menu (version ${VERSION})` }, 'Embedded Path', h('span', { class: 'brand-version' }, `v${VERSION}`));
  home.addEventListener('click', opts.onHome);
  const crumbs = h('div', { class: 'crumbs' }, opts.crumbs.join('  ›  '));
  const dev = DEV_MODE ? [devRestartButton(opts.devRestart)] : [];
  return h('header', { class: 'topbar' }, home, crumbs, h('div', { class: 'spacer' }), ...dev, ...(opts.extra ?? []), soundButton(), nightButton(), fullscreenButton());
}

/**
 * Dev mode only: forget all progress and the sandbox board at once (settings stay) and start the
 * game again from the main menu, without the menu's confirmation.
 */
function devRestartButton(scoped?: TopbarOptions['devRestart']): HTMLButtonElement {
  if (scoped) return iconButton(ICONS.reset, scoped.title, scoped.run, { text: 'Dev: Restart', cls: 'dev' });
  return iconButton(
    ICONS.reset,
    'Dev mode: wipe all progress and the sandbox, and start again',
    () => {
      store.reset();
      clearSandbox();
      clearMaker();
      location.reload();
    },
    { text: 'Dev: Restart', cls: 'dev' },
  );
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
    b.title = on ? 'Mute sounds' : 'Turn sounds on';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(on));
  };
  paint();
  b.addEventListener('click', () => {
    store.setSound(!store.get().settings.sound);
    paint();
  });
  return b;
}

export function nightButton(): HTMLButtonElement {
  const b = h('button', { class: 'btn icon', type: 'button' });
  const paint = (): void => {
    const night = store.get().settings.night;
    b.replaceChildren(fragment(night ? ICONS.sun : ICONS.moon));
    b.title = night ? 'Day mode' : 'Night mode';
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
    b.title = on ? 'Exit fullscreen' : 'Fullscreen';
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
export function modal(content: Node[], actions: ModalAction[], opts: { dismissable?: boolean } = {}): () => void {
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
    else close();
  });
  document.body.append(dialog);
  dialog.showModal();
  return close;
}
