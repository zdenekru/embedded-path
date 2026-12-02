import type { Screen } from '../challenge/challengeScreen';
import { store } from '../state/store';
import { iconButton, topbar } from '../ui/chrome';
import { clear, fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { PanZoom } from '../views/panzoom';
import { HEXES, HEX_SIZE, hexCenter, hexPoints, hexStatus, type HexDef, type HexStatus } from './hexes';

export interface MapNav {
  toMenu(): void;
  play(hexId: string): void;
}

/** The progress map: a circuit board of hexes, revealed as the player masters them. */
export function mapScreen(nav: MapNav, justMastered?: string): Screen {
  const mastered = (id: string): boolean => store.isMastered(id);
  // Hexes that were not visible before the last mastery get a reveal animation.
  const before = (id: string): boolean => id !== justMastered && store.isMastered(id);
  const fresh = new Set(
    justMastered
      ? HEXES.filter((x) => ['available', 'soon'].includes(hexStatus(x, mastered)) && !['available', 'soon'].includes(hexStatus(x, before))).map((x) => x.id)
      : [],
  );

  let selected: HexDef | null = HEXES.find((x) => hexStatus(x, mastered) === 'available') ?? HEXES[0];

  const content = s('g');
  const svg = s('svg', { class: 'map-svg', role: 'group', 'aria-label': 'Progress map' }, mapDefs(), s('rect', { class: 'map-bg', x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#pcb-dots)' }), content);
  const detail = h('aside', { class: 'hex-detail', 'aria-live': 'polite' });
  const stage = h('div', { class: 'map-stage' }, svg, legend(), detail);
  const el = h('div', { class: 'screen map-screen' }, topbar({ crumbs: ['Map'], onHome: nav.toMenu }), stage);

  const visible = HEXES.filter((x) => hexStatus(x, mastered) !== 'hidden');
  const xs = visible.map((x) => hexCenter(x).x);
  const ys = visible.map((x) => hexCenter(x).y);
  const pad = HEX_SIZE * 1.6;
  const bounds = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
  const pz = new PanZoom(svg, bounds, { canStartPan: () => true, minWidth: 300, maxWidth: 3000 });

  function render(): void {
    clear(content);
    const traces = s('g', { class: 'map-traces' });
    const tiles = s('g');
    content.append(traces, tiles);

    for (const hex of HEXES) {
      const st = hexStatus(hex, mastered);
      if (st === 'hidden' || st === 'fog') continue;
      for (const req of hex.requires) {
        const from = HEXES.find((x) => x.id === req)!;
        const a = hexCenter(from);
        const b = hexCenter(hex);
        traces.append(s('line', { class: `trace${fresh.has(hex.id) ? ' fresh' : ''}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
      }
    }

    for (const hex of HEXES) {
      const st = hexStatus(hex, mastered);
      if (st === 'hidden') continue;
      tiles.append(drawHex(hex, st, selected?.id === hex.id, fresh.has(hex.id), () => {
        selected = hex;
        render();
      }));
    }
    renderDetail();
  }

  function renderDetail(): void {
    const hex = selected;
    if (!hex) {
      detail.hidden = true;
      return;
    }
    detail.hidden = false;
    const st = hexStatus(hex, mastered);
    const parts: (Node | null)[] = [];
    if (st === 'fog') {
      parts.push(h('div', { class: 'card-kicker' }, 'Unexplored'), h('h2', {}, '???'), h('p', {}, 'Master the hexes next to it to find out what lies here.'));
    } else {
      const kicker = { mastered: 'Mastered', available: 'Ready to play', soon: `Coming in phase ${hex.phase}`, fog: '', hidden: '' }[st];
      parts.push(h('div', { class: `card-kicker ${st}` }, kicker), h('h2', {}, hex.title), h('p', {}, hex.blurb));
      if (st === 'available' || (st === 'mastered' && hex.playable)) {
        const play = iconButton(ICONS.play, st === 'mastered' ? 'Play again' : 'Start', () => nav.play(hex.id), {
          text: st === 'mastered' ? 'Play again' : 'Start',
          cls: 'primary',
        });
        parts.push(play);
      } else if (st === 'soon') {
        parts.push(h('p', { class: 'muted' }, 'This hex is revealed, but its challenges are not built yet.'));
      }
    }
    const close = iconButton(ICONS.close, 'Close', () => {
      selected = null;
      render();
    }, { cls: 'small close' });
    detail.replaceChildren(close, ...parts.filter((p): p is Node => p !== null));
  }

  render();
  // Size is known only once attached.
  requestAnimationFrame(() => pz.fit(bounds, 0));

  return { el, destroy: () => undefined };
}

function drawHex(hex: HexDef, st: HexStatus, selected: boolean, fresh: boolean, onPick: () => void): SVGGElement {
  const c = hexCenter(hex);
  const label = st === 'fog' ? 'Unexplored hex' : `${hex.title}: ${st === 'mastered' ? 'mastered' : st === 'available' ? 'ready to play' : 'coming soon'}`;
  const g = s('g', {
    class: `hex ${st}${selected ? ' selected' : ''}${fresh ? ' fresh' : ''}`,
    transform: `translate(${c.x} ${c.y})`,
    role: 'button',
    tabindex: 0,
    'aria-label': label,
  });
  g.append(
    s('polygon', { class: 'hex-shadow', points: hexPoints(HEX_SIZE - 9), transform: 'translate(3 5)' }),
    s('polygon', { class: 'hex-tile', points: hexPoints(HEX_SIZE - 9) }),
    s('polygon', { class: 'hex-inner', points: hexPoints(HEX_SIZE - 19) }),
  );
  if (st === 'fog') {
    g.append(s('text', { class: 'hex-q', y: 12, 'text-anchor': 'middle' }, '?'));
  } else {
    const words = hex.title.split(' ');
    const lines = words.length > 1 && hex.title.length > 10 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [hex.title];
    lines.forEach((line, i) => g.append(s('text', { class: 'hex-title', y: (i - (lines.length - 1) / 2) * 17 + 4, 'text-anchor': 'middle' }, line)));
    const badgeY = HEX_SIZE - 30;
    if (st === 'mastered') g.append(s('g', { class: 'hex-badge', transform: `translate(-10 ${badgeY - 10})` }, fragment(ICONS.check)));
    if (st === 'soon') g.append(s('text', { class: 'hex-sub', y: badgeY + 2, 'text-anchor': 'middle' }, 'soon'));
    if (st === 'available') g.append(s('circle', { class: 'hex-pulse', r: 5, cy: badgeY - 2 }));
  }
  g.addEventListener('click', onPick);
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPick();
    }
  });
  return g;
}

function mapDefs(): SVGDefsElement {
  return s(
    'defs',
    {},
    s('pattern', { id: 'pcb-dots', width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, s('circle', { class: 'pcb-dot', cx: 12, cy: 12, r: 1.6 })),
  );
}

function legend(): HTMLElement {
  const item = (cls: string, text: string): HTMLElement => h('li', {}, h('span', { class: `swatch ${cls}` }), text);
  return h(
    'ul',
    { class: 'map-legend', 'aria-label': 'Legend' },
    item('mastered', 'Mastered'),
    item('available', 'Ready'),
    item('soon', 'Coming soon'),
    item('fog', 'Unexplored'),
  );
}
