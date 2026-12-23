/**
 * The bench oscilloscope on the desk: a bigger screen (10 × 8 divisions) and its own knobs:
 * volts/div, time/div, the trigger level, AUTO and two pairs of cursors. Buttons carry
 * `data-scope` (see ScopeCommand); cursor lines carry `data-cursor`.
 */

import type { Point } from '../circuit/breadboard';
import { SCREEN_DIVS, cursorReadout, hzText, scopeView, timeText, voltText, type ScopeSettings } from '../sim/scope';
import { t } from '../i18n';
import { s } from '../ui/dom';
import type { InstrumentFrame } from './meterDraw';

const X = 262;
const Y = 440;
export const DSO_BOX = { x: X, y: Y, w: 372, h: 184 };
export const DSO_FRAME: InstrumentFrame = {
  box: DSO_BOX,
  jacks: { black: { x: X + 290, y: Y + 166 }, red: { x: X + 338, y: Y + 166 } },
};
/** The screen (world units): 24 per division across, 18 down. */
export const DSO_SCREEN = { x: X + 12, y: Y + 12, w: 240, h: 144 };
/** Where the probes rest when the bench scope is on the desk: left of it, under the battery. */
export const DSO_PARK = { red: { x: 214, y: 582 }, black: { x: 182, y: 600 } };

export type ScopeCommand = 'vdiv:+1' | 'vdiv:-1' | 'tdiv:+1' | 'tdiv:-1' | 'trig:+1' | 'trig:-1' | 'auto' | 'cursors' | 'tracer:hold' | 'tracer:clear' | 'tracer:flip' | 'gen:+1' | 'gen:-1' | 'gen:+10' | 'gen:-10' | 'psu:v:-1' | 'psu:v:-0.1' | 'psu:v:+0.1' | 'psu:v:+1' | 'psu:i:-1' | 'psu:i:+1' | 'psu:out';
export type CursorId = 'x1' | 'x2' | 'y1' | 'y2';

const PANEL = X + 262;
const divX = DSO_SCREEN.w / SCREEN_DIVS.x;
const divY = DSO_SCREEN.h / SCREEN_DIVS.y;
const sx = (x: number): number => DSO_SCREEN.x + x * divX;
/** Screen y of a voltage, held at the screen's edges (a clipped wave goes flat there). */
const sy = (v: number, vdiv: number): number => {
  const d = Math.max(-SCREEN_DIVS.y / 2, Math.min(SCREEN_DIVS.y / 2, v / vdiv));
  return DSO_SCREEN.y + DSO_SCREEN.h / 2 - d * divY;
};

/** A point on the screen as divisions: x from the left (0–10), y above the middle (−4…4). */
export function screenDivs(p: Point): { x: number; y: number } {
  return { x: (p.x - DSO_SCREEN.x) / divX, y: (DSO_SCREEN.y + DSO_SCREEN.h / 2 - p.y) / divY };
}

export function onDsoScreen(p: Point): boolean {
  return p.x >= DSO_SCREEN.x - 4 && p.x <= DSO_SCREEN.x + DSO_SCREEN.w + 4 && p.y >= DSO_SCREEN.y - 4 && p.y <= DSO_SCREEN.y + DSO_SCREEN.h + 4;
}

export function drawDsoBody(trace: number[] | null, hz: number | undefined, st: ScopeSettings, roll: { now: number; points: { t: number; v: number }[] } | null): SVGGElement {
  const { x, y, w, h } = DSO_BOX;
  const sc = DSO_SCREEN;
  const g = s('g', { class: 'meter scope dso' });
  g.append(
    s('rect', { class: 'scope-case', x, y, width: w, height: h, rx: 10, filter: 'url(#bb-shadow)' }),
    s('rect', { class: 'dso-panel', x: PANEL - 6, y: y + 8, width: w - (PANEL - x) - 2, height: h - 16, rx: 6 }),
    s('rect', { class: 'scope-screen', x: sc.x, y: sc.y, width: sc.w, height: sc.h, rx: 3 }),
  );
  for (let i = 1; i < SCREEN_DIVS.x; i++) g.append(s('line', { class: `scope-grid${i === SCREEN_DIVS.x / 2 ? ' zero' : ''}`, x1: sx(i), y1: sc.y, x2: sx(i), y2: sc.y + sc.h }));
  for (let i = 1; i < SCREEN_DIVS.y; i++) g.append(s('line', { class: `scope-grid${i === SCREEN_DIVS.y / 2 ? ' zero' : ''}`, x1: sc.x, y1: sc.y + i * divY, x2: sc.x + sc.w, y2: sc.y + i * divY }));
  // Ticks along the middle lines: fifths of a division.
  for (let i = 1; i < SCREEN_DIVS.x * 5; i++) if (i % 5) g.append(s('line', { class: 'scope-grid', x1: sc.x + (i * divX) / 5, y1: sc.y + sc.h / 2 - 2, x2: sc.x + (i * divX) / 5, y2: sc.y + sc.h / 2 + 2 }));
  for (let i = 1; i < SCREEN_DIVS.y * 5; i++) if (i % 5) g.append(s('line', { class: 'scope-grid', x1: sc.x + sc.w / 2 - 2, y1: sc.y + (i * divY) / 5, x2: sc.x + sc.w / 2 + 2, y2: sc.y + (i * divY) / 5 }));

  const view = scopeView(st, trace, hz, roll);
  const line = (pts: [number, number][], cls = 'scope-trace'): SVGElement =>
    s('polyline', { class: cls, points: pts.map(([px, v]) => `${sx(px).toFixed(1)},${sy(v, st.vdiv).toFixed(1)}`).join(' ') });
  if (view.band) {
    const top = sy(view.band.hi, st.vdiv);
    g.append(s('rect', { class: 'dso-band', x: sc.x, y: top, width: sc.w, height: Math.max(1.5, sy(view.band.lo, st.vdiv) - top) }));
  } else if (view.kind === 'wave' && !view.triggered) {
    // Nothing holds the picture: each sweep starts somewhere else, so it runs and flickers.
    const run = s('g', { class: 'dso-run' });
    for (let k = 0; k < 3; k++) {
      const off = scopeView(st, trace, hz, null, ((k + 1) * 0.37) / (hz ?? 50));
      run.append(line(off.points, `scope-trace run run-${k}`));
    }
    g.append(run);
  } else if (view.points.length) g.append(line(view.points));

  // Trigger: level on the right edge, the trigger moment at the top middle.
  if (view.kind === 'wave') {
    const ty = sy(st.trig, st.vdiv);
    g.append(
      s('path', { class: `dso-trig${view.triggered ? '' : ' off'}`, d: `M${sc.x + sc.w} ${ty} l6 -4 v8 z` }),
      s('path', { class: 'dso-trig', d: `M${sc.x + sc.w / 2} ${sc.y} l-4 -5 h8 z` }),
    );
  }

  // Cursors.
  if (st.cursors === 'time') {
    for (const id of ['x1', 'x2'] as const) {
      const cx = sx(st[id]);
      g.append(
        s('line', { class: 'dso-cursor', x1: cx, y1: sc.y, x2: cx, y2: sc.y + sc.h }),
        s('text', { class: 'dso-cursor-tag', x: cx + 2, y: sc.y + sc.h - 14 }, id === 'x1' ? '1' : '2'),
        s('line', { class: 'dso-cursor-hit', 'data-cursor': id, x1: cx, y1: sc.y, x2: cx, y2: sc.y + sc.h }),
      );
    }
  } else if (st.cursors === 'volts') {
    for (const id of ['y1', 'y2'] as const) {
      const cy = DSO_SCREEN.y + DSO_SCREEN.h / 2 - st[id] * divY;
      g.append(
        s('line', { class: 'dso-cursor', x1: sc.x, y1: cy, x2: sc.x + sc.w, y2: cy }),
        s('text', { class: 'dso-cursor-tag', x: sc.x + 3, y: cy - 2 }, id === 'y1' ? '1' : '2'),
        s('line', { class: 'dso-cursor-hit', 'data-cursor': id, x1: sc.x, y1: cy, x2: sc.x + sc.w, y2: cy }),
      );
    }
  }

  // Screen text.
  const txt = (tx: number, ty: number, text: string, extra: Record<string, string | number> = {}): SVGElement => s('text', { class: 'scope-text', x: tx, y: ty, ...extra }, text);
  g.append(
    txt(sc.x + 3, sc.y + 9, view.kind === 'none' ? t('NO SIGNAL', 'BEZ SIGNÁLU') : t(`CH1 ${voltText(st.vdiv)}/div`, `CH1 ${voltText(st.vdiv)}/dílek`)),
    txt(sc.x + sc.w - 3, sc.y + 9, t(`${timeText(st.tdiv)}/div`, `${timeText(st.tdiv)}/dílek`), { 'text-anchor': 'end' }),
  );
  const status =
    view.kind === 'none' ? '' : view.kind === 'roll' ? 'ROLL' : view.kind === 'dc' ? 'DC' : view.triggered ? `TRIG’D ↑ ${voltText(st.trig)}` : `UNTRIG’D ↑ ${voltText(st.trig)}`;
  if (status) g.append(txt(sc.x + 3, sc.y + sc.h - 4, status, { class: `scope-text${view.kind === 'wave' && !view.triggered ? ' hot' : ''}` }));
  if (st.auto) g.append(txt(sc.x + sc.w / 2 + 8, sc.y + 9, 'AUTO', { class: 'scope-text hot' }));
  if (view.clipped) g.append(txt(sc.x + sc.w / 2 + 8, sc.y + sc.h - 4, 'CLIP', { class: 'scope-text hot' }));
  const r = cursorReadout(st);
  const readout = st.cursors === 'time' ? `Δt ${timeText(r.dt)}  1/Δt ${r.hz ? hzText(r.hz) : '–'}` : st.cursors === 'volts' ? `ΔV ${voltText(r.dv)}` : '';
  if (readout) g.append(s('rect', { class: 'dso-readout-bg', x: sc.x + sc.w - 4 - readout.length * 4.9, y: sc.y + sc.h - 12, width: readout.length * 4.9 + 2, height: 10, rx: 1 }), txt(sc.x + sc.w - 3, sc.y + sc.h - 4, readout, { 'text-anchor': 'end' }));

  // The panel.
  const knob = (label: string, value: string, row: number, cmd: string, name: string): void => {
    const ry = y + 14 + row * 34;
    g.append(s('text', { class: 'dso-label', x: PANEL + 44, y: ry + 6, 'text-anchor': 'middle' }, label));
    g.append(button(`${cmd}:-1`, PANEL, ry + 10, 20, 17, '−', t(`${name} down`, `${name}: méně`)));
    g.append(s('text', { class: 'dso-value', x: PANEL + 44, y: ry + 22, 'text-anchor': 'middle' }, value));
    g.append(button(`${cmd}:+1`, PANEL + 68, ry + 10, 20, 17, '+', t(`${name} up`, `${name}: více`)));
  };
  knob(t('VOLTS/DIV', 'V/DÍLEK'), voltText(st.vdiv), 0, 'vdiv', t('Volts per division', 'Volty na dílek'));
  knob(t('TIME/DIV', 'ČAS/DÍLEK'), timeText(st.tdiv), 1, 'tdiv', t('Time per division', 'Čas na dílek'));
  knob(t('TRIGGER ↑', 'SPOUŠTĚNÍ ↑'), voltText(st.trig), 2, 'trig', t('Trigger level', 'Úroveň spouštění'));
  g.append(
    button('auto', PANEL, y + 118, 40, 17, 'AUTO', t('AUTO: fit the signal', 'AUTO: přizpůsobit signálu'), st.auto),
    button('cursors', PANEL + 46, y + 118, 42, 17, st.cursors === 'off' ? 'CURS' : st.cursors === 'time' ? 'CURS t' : 'CURS V', t('Cursors: off, time, volts', 'Kurzory: vypnuté, čas, napětí'), st.cursors !== 'off'),
  );

  g.append(
    s('text', { class: 'scope-brand', x: sc.x, y: y + h - 12 }, 'BENCH SCOPE · DSO-1'),
    s('text', { class: 'jack-label', x: DSO_FRAME.jacks.black.x, y: DSO_FRAME.jacks.black.y - 11, 'text-anchor': 'middle' }, 'GND'),
    s('text', { class: 'jack-label', x: DSO_FRAME.jacks.red.x, y: DSO_FRAME.jacks.red.y - 11, 'text-anchor': 'middle' }, 'CH1'),
    s('circle', { class: 'jack black', cx: DSO_FRAME.jacks.black.x, cy: DSO_FRAME.jacks.black.y, r: 6.5 }),
    s('circle', { class: 'jack red', cx: DSO_FRAME.jacks.red.x, cy: DSO_FRAME.jacks.red.y, r: 6.5 }),
  );
  return g;
}

export function button(cmd: string, bx: number, by: number, bw: number, bh: number, label: string, name: string, on = false): SVGGElement {
  return s(
    'g',
    { class: `dso-btn${on ? ' on' : ''}`, 'data-scope': cmd, role: 'button', tabindex: 0, 'aria-label': name, ...(cmd === 'auto' || cmd === 'cursors' ? { 'aria-pressed': String(on) } : {}) },
    s('rect', { x: bx, y: by, width: bw, height: bh, rx: 3 }),
    s('text', { x: bx + bw / 2, y: by + bh / 2 + 3.5, 'text-anchor': 'middle' }, label),
  );
}
