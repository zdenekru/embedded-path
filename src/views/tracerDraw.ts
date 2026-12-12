/**
 * The curve tracer on the desk: the bench scope's case, but its screen plots current (up) against
 * voltage (across), both through zero in the middle. HOLD, CLR and −I on the panel carry
 * `data-scope` like the scope's knobs (see ScopeCommand).
 */

import type { TracePoint } from '../sim/analyze';
import { TRACER_DIVS, crossing, through, type TracerView } from '../sim/tracer';
import { t } from '../i18n';
import { s } from '../ui/dom';
import { DSO_BOX, DSO_FRAME, DSO_SCREEN } from './dsoDraw';

const PANEL = DSO_BOX.x + 262;

/** "20 mA", "1.5 mA", "100 mA". */
export function mAText(amps: number): string {
  const ma = amps * 1000;
  return `${Math.abs(ma) >= 10 ? ma.toFixed(0) : Number(ma.toFixed(1))} mA`;
}

const voltsText = (v: number): string => `${Number(v.toFixed(2))} V`;

export function drawTracerBody(view: TracerView): SVGGElement {
  const { x, y, w, h } = DSO_BOX;
  const sc = DSO_SCREEN;
  const { range } = view;
  const px = (v: number): number => sc.x + sc.w / 2 + (v / range.v) * (sc.w / 2);
  const py = (i: number): number => sc.y + sc.h / 2 - (i / range.i) * (sc.h / 2);
  const g = s('g', { class: 'meter scope dso tracer' });
  g.append(
    s('rect', { class: 'scope-case tracer-case', x, y, width: w, height: h, rx: 10, filter: 'url(#bb-shadow)' }),
    s('rect', { class: 'dso-panel', x: PANEL - 6, y: y + 8, width: w - (PANEL - x) - 2, height: h - 16, rx: 6 }),
    s('rect', { class: 'scope-screen', x: sc.x, y: sc.y, width: sc.w, height: sc.h, rx: 3 }),
    s('clipPath', { id: 'tracer-clip' }, s('rect', { x: sc.x, y: sc.y, width: sc.w, height: sc.h })),
  );
  const divX = sc.w / TRACER_DIVS.x;
  const divY = sc.h / TRACER_DIVS.y;
  for (let i = 1; i < TRACER_DIVS.x; i++) g.append(s('line', { class: `scope-grid${i === TRACER_DIVS.x / 2 ? ' zero' : ''}`, x1: sc.x + i * divX, y1: sc.y, x2: sc.x + i * divX, y2: sc.y + sc.h }));
  for (let i = 1; i < TRACER_DIVS.y; i++) g.append(s('line', { class: `scope-grid${i === TRACER_DIVS.y / 2 ? ' zero' : ''}`, x1: sc.x, y1: sc.y + i * divY, x2: sc.x + sc.w, y2: sc.y + i * divY }));

  const curve = (pts: readonly TracePoint[], cls: string): SVGElement =>
    s('polyline', { class: cls, 'clip-path': 'url(#tracer-clip)', points: pts.map((p) => `${px(p.v).toFixed(1)},${py(p.i).toFixed(1)}`).join(' ') });
  if (view.held) g.append(curve(view.held, 'tracer-held'));
  if (view.live) g.append(curve(view.live, 'scope-trace'));

  // The crosses to pass through, numbered; green once the live curve passes one.
  view.targets.forEach((t, k) => {
    const hit = through(view.live, t, range) || through(view.held, t, range);
    const cx = px(t.v);
    const cy = py(t.i);
    g.append(
      s('g', { class: `tracer-target${hit ? ' hit' : ''}` },
        s('circle', { cx, cy, r: 4.5 }),
        s('path', { d: `M${cx - 7} ${cy} h4 m6 0 h4 M${cx} ${cy - 7} v4 m0 6 v4` }),
        s('text', { x: cx + 6, y: cy - 5 }, String(k + 1)),
      ),
    );
  });

  // Where the held curve and the live one cross: the operating point.
  const q = crossing(view.held, view.live, range);
  const txt = (tx: number, ty: number, text: string, extra: Record<string, string | number> = {}): SVGElement => s('text', { class: 'scope-text', x: tx, y: ty, ...extra }, text);
  if (q) {
    g.append(s('circle', { class: 'tracer-q', cx: px(q.v), cy: py(q.i), r: 3.2 }));
    const label = `Q ${q.v.toFixed(2)} V · ${(q.i * 1000).toFixed(1)} mA`;
    g.append(
      s('rect', { class: 'dso-readout-bg', x: sc.x + sc.w - 6 - label.length * 4.9, y: sc.y + sc.h - 12, width: label.length * 4.9 + 4, height: 10, rx: 1 }),
      txt(sc.x + sc.w - 3, sc.y + sc.h - 4, label, { 'text-anchor': 'end', class: 'scope-text hot' }),
    );
  }

  g.append(
    txt(sc.x + sc.w / 2 + 3, sc.y + 9, view.flip ? '−I' : 'I'),
    txt(sc.x + sc.w - 3, sc.y + sc.h / 2 - 3, 'V', { 'text-anchor': 'end' }),
    txt(sc.x + 3, sc.y + 9, view.live ? t(`${voltsText((range.v * 2) / TRACER_DIVS.x)}/div`, `${voltsText((range.v * 2) / TRACER_DIVS.x)}/dílek`) : t('CLIP ONTO A PART', 'PŘIPOJ SOUČÁSTKU')),
    txt(sc.x + 3, sc.y + 18, view.live ? t(`${mAText((range.i * 2) / TRACER_DIVS.y)}/div`, `${mAText((range.i * 2) / TRACER_DIVS.y)}/dílek`) : ''),
  );
  if (view.held) g.append(txt(sc.x + 3, sc.y + sc.h - 4, 'HOLD', { class: 'scope-text held' }));

  // The panel: the screen's range, then the buttons.
  g.append(
    s('text', { class: 'dso-label', x: PANEL + 44, y: y + 20, 'text-anchor': 'middle' }, t('RANGE', 'ROZSAH')),
    s('text', { class: 'dso-value', x: PANEL + 44, y: y + 34, 'text-anchor': 'middle' }, `±${voltsText(range.v)}`),
    s('text', { class: 'dso-value', x: PANEL + 44, y: y + 47, 'text-anchor': 'middle' }, `±${mAText(range.i)}`),
    button('tracer:hold', PANEL, y + 60, 88, 18, 'HOLD', t('HOLD: keep this curve on the screen', 'HOLD: nech tuhle křivku na obrazovce'), Boolean(view.held)),
    button('tracer:clear', PANEL, y + 84, 88, 18, 'CLR', t('Clear the held curve', 'Smaž podrženou křivku')),
    button('tracer:flip', PANEL, y + 108, 88, 18, '−I', t('−I: turn the current over (to trace a supply)', '−I: obrať proud (pro charakteristiku zdroje)'), view.flip),
  );

  g.append(
    s('text', { class: 'scope-brand', x: sc.x, y: y + h - 12 }, 'CURVE TRACER · CT-1'),
    s('text', { class: 'jack-label', x: DSO_FRAME.jacks.black.x, y: DSO_FRAME.jacks.black.y - 11, 'text-anchor': 'middle' }, 'COM'),
    s('text', { class: 'jack-label', x: DSO_FRAME.jacks.red.x, y: DSO_FRAME.jacks.red.y - 11, 'text-anchor': 'middle' }, '+'),
    s('circle', { class: 'jack black', cx: DSO_FRAME.jacks.black.x, cy: DSO_FRAME.jacks.black.y, r: 6.5 }),
    s('circle', { class: 'jack red', cx: DSO_FRAME.jacks.red.x, cy: DSO_FRAME.jacks.red.y, r: 6.5 }),
  );
  return g;
}

function button(cmd: string, bx: number, by: number, bw: number, bh: number, label: string, name: string, on?: boolean): SVGGElement {
  return s(
    'g',
    { class: `dso-btn${on ? ' on' : ''}`, 'data-scope': cmd, role: 'button', tabindex: 0, 'aria-label': name, ...(on === undefined ? {} : { 'aria-pressed': String(on) }) },
    s('rect', { x: bx, y: by, width: bw, height: bh, rx: 3 }),
    s('text', { x: bx + bw / 2, y: by + bh / 2 + 3.5, 'text-anchor': 'middle' }, label),
  );
}
