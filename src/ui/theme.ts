import { track } from '../analytics';
import { store } from '../state/store';

export function applyTheme(): void {
  const night = store.get().settings.night;
  document.documentElement.dataset.theme = night ? 'night' : 'day';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#100D0B' : '#2A2622');
}

export function toggleNight(): void {
  store.setNight(!store.get().settings.night);
  applyTheme();
  track(`night-mode/${store.get().settings.night ? 'on' : 'off'}`);
}

export const fullscreen = {
  supported(): boolean {
    return Boolean(document.fullscreenEnabled);
  },
  active(): boolean {
    return Boolean(document.fullscreenElement);
  },
  async toggle(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // The browser refused (e.g. not triggered by a user gesture); nothing to do.
    }
  },
};
