// Anonymous play statistics via GoatCounter (https://www.goatcounter.com).
// No cookies and no personal data, so no consent banner is needed.
//
// One GoatCounter site (https://zdenekru.goatcounter.com) collects stats for
// all zdenekru.github.io projects, so every event starts with PROJECT/ and
// page views are counted under this project's path (/embedded-path/).
// While the code is empty, nothing is sent.
//
// Only the live site is counted: localhost and ?debug=1 are ignored.
//
// Events show up in the GoatCounter dashboard as paths:
//   embedded-path/challenge-start/<challenge>     a challenge was opened
//   embedded-path/challenge-complete/<challenge>  all its goals were met (first time only)
//   embedded-path/burnt/<led|resistor>/<challenge> a part burned out
//   embedded-path/fuse-blown/<challenge>          the multimeter's fuse blew
//   embedded-path/short-circuit/<challenge>       the battery was shorted
//   embedded-path/night-mode/<on|off>             night mode was toggled
//   embedded-path/device/<touch|mouse|pen>        which input the player used (once per visit)
// Page views (with browser, screen size and country) are counted automatically.

const GOATCOUNTER_CODE = 'zdenekru';
const PROJECT = 'embedded-path';

interface GoatCounter {
  path?: () => string;
  count?: (opts: { path: string; title: string; event: boolean }) => void;
}

declare global {
  interface Window {
    goatcounter?: GoatCounter;
  }
}

const params = new URLSearchParams(location.search);
const enabled = Boolean(GOATCOUNTER_CODE) && /\.github\.io$/.test(location.hostname) && !params.has('debug');

const queue: string[] = [];

if (enabled) {
  // window.goatcounter must exist before count.js loads to pass settings.
  // Count the page without its ?query, so the stats are not split by it.
  window.goatcounter = { path: () => location.pathname };
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = `https://${GOATCOUNTER_CODE}.goatcounter.com/count`;
  s.onload = flush;
  document.head.append(s);

  window.addEventListener(
    'pointerdown',
    (e) => trackOnce(`device/${e.pointerType || 'mouse'}`),
    { capture: true, passive: true },
  );
}

function flush(): void {
  const gc = window.goatcounter;
  if (!gc || typeof gc.count !== 'function') return;
  while (queue.length) {
    const path = `${PROJECT}/${queue.shift()}`;
    try {
      gc.count({ path, title: path, event: true });
    } catch {
      // ignore
    }
  }
}

export function track(path: string): void {
  if (!enabled) return;
  queue.push(path);
  flush();
}

const sent = new Set<string>();
export function trackOnce(path: string): void {
  if (sent.has(path)) return;
  sent.add(path);
  track(path);
}
