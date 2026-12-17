import { holePos, type Point } from '../circuit/breadboard';
import { METER_MODES, type MeterState, type ProbePos } from '../circuit/meter';
import type { MeterReading } from '../sim/analyze';
import { BODE_RANGE, toDb } from '../sim/bode';
import { hzText, timeText } from '../sim/scope';
import { t } from '../i18n';
import { s } from '../ui/dom';

/** The pocket meter's place on the desk, below the board and right of the battery (world units). */
export const METER_BOX = { x: 440, y: 440, w: 150, h: 184 };

const DIAL = { x: METER_BOX.x + 75, y: METER_BOX.y + 116 };
const DIAL_ANGLE: Record<string, number> = { off: 180, V: 240, ohm: 300, mA: 0 };
const JACKS = {
  black: { x: METER_BOX.x + 52, y: METER_BOX.y + 164 },
  red: { x: METER_BOX.x + 98, y: METER_BOX.y + 164 },
};
/** Where an instrument sits on the desk and where its two leads plug in. */
export interface InstrumentFrame {
  box: { x: number; y: number; w: number; h: number };
  jacks: { black: Point; red: Point };
}
export const METER_FRAME: InstrumentFrame = { box: METER_BOX, jacks: JACKS };

/** Probes lie diagonally, tip up-left, handle down-right towards the meter. */
const DIR = normalize({ x: 0.75, y: 1 });

export function probeTip(p: ProbePos): Point {
  return 'hole' in p ? holePos(p.hole) : p.park;
}

/** Meter body, display and dial (under the probes). */
export function drawMeterBody(meter: MeterState, reading: MeterReading | null): SVGGElement {
  const { x, y, w, h } = METER_BOX;
  const g = s('g', { class: 'meter' });
  g.append(
    s('rect', { class: 'meter-bumper', x, y, width: w, height: h, rx: 18, filter: 'url(#bb-shadow)' }),
    s('rect', { class: 'meter-face', x: x + 8, y: y + 8, width: w - 16, height: h - 16, rx: 12 }),
  );

  // Display.
  const on = meter.mode !== 'off';
  const lcd = s('g', { class: `meter-lcd${on ? ' on' : ''}` });
  lcd.append(s('rect', { x: x + 18, y: y + 18, width: w - 36, height: 52, rx: 4 }));
  if (on && reading) {
    lcd.append(
      s('text', { class: 'lcd-tag', x: x + 24, y: y + 29 }, meter.mode === 'ohm' ? 'AUTO' : 'DC AUTO'),
      s('text', { class: 'lcd-digits', x: x + 104, y: y + 62, 'text-anchor': 'end' }, reading.text),
      s('text', { class: 'lcd-unit', x: x + 107, y: y + 62 }, reading.unit),
    );
    // Continuity: the speaker symbol shows while it beeps.
    if (reading.beep) lcd.append(s('text', { class: 'lcd-beep', x: x + 24, y: y + 46 }, '•)))'));
  }
  g.append(lcd);

  // Dial: click a label to turn the knob there.
  const angle = DIAL_ANGLE[meter.mode];
  g.append(
    s('circle', { class: 'meter-knob', cx: DIAL.x, cy: DIAL.y, r: 22 }),
    s('line', {
      class: 'meter-pointer',
      x1: DIAL.x,
      y1: DIAL.y,
      x2: DIAL.x + Math.cos(rad(angle)) * 18,
      y2: DIAL.y + Math.sin(rad(angle)) * 18,
    }),
  );
  for (const m of METER_MODES) {
    const a = rad(DIAL_ANGLE[m.mode]);
    const lx = DIAL.x + Math.cos(a) * 42;
    const ly = DIAL.y + Math.sin(a) * 40;
    g.append(
      s(
        'g',
        {
          class: `dial-pos${meter.mode === m.mode ? ' active' : ''}`,
          'data-dial': m.mode,
          role: 'button',
          tabindex: 0,
          'aria-label': t(`Dial: ${m.name}`, `Volič: ${m.name}`),
          'aria-pressed': String(meter.mode === m.mode),
        },
        s('circle', { class: 'dial-hit', cx: lx, cy: ly, r: 15 }),
        s('text', { x: lx, y: ly + 4, 'text-anchor': 'middle' }, m.label),
      ),
    );
  }

  // Jacks.
  g.append(
    s('text', { class: 'jack-label', x: JACKS.black.x, y: JACKS.black.y - 12, 'text-anchor': 'middle' }, 'COM'),
    s('text', { class: 'jack-label', x: JACKS.red.x, y: JACKS.red.y - 12, 'text-anchor': 'middle' }, 'VΩmA'),
    s('circle', { class: 'jack black', cx: JACKS.black.x, cy: JACKS.black.y, r: 6.5 }),
    s('circle', { class: 'jack red', cx: JACKS.red.x, cy: JACKS.red.y, r: 6.5 }),
  );
  if (meter.fuseBlown) g.append(s('text', { class: 'fuse-mark', x: x + w / 2, y: y + h - 4, 'text-anchor': 'middle' }, t('fuse blown', 'pojistka spálená')));
  return g;
}

/**
 * A probe's lead, from its handle round the side of the instrument (whichever is nearer) to the
 * case's bottom edge below its jack. Drawn under the instrument; drawPlug finishes it into the jack.
 */
export function drawLead(which: 'red' | 'black', pos: ProbePos, frame: InstrumentFrame = METER_FRAME): SVGGElement {
  const { box } = frame;
  const back = add(probeTip(pos), DIR, 58);
  const jack = frame.jacks[which];
  const bottom = box.y + box.h + 4;
  const left = back.x < box.x + box.w / 2;
  // Beside the case, below it, so the lead never passes behind it.
  const side = { x: left ? box.x - 22 : box.x + box.w + 22, y: bottom + 26 };
  const c1 = add(back, DIR, 50);
  const d =
    `M${back.x} ${back.y} C ${c1.x} ${c1.y}, ${side.x} ${Math.min(c1.y, side.y - 40)}, ${side.x} ${side.y}` +
    ` C ${side.x} ${side.y + 30}, ${jack.x} ${bottom + 40}, ${jack.x} ${bottom}`;
  return s('g', { class: `probe ${which}`, 'pointer-events': 'none' }, s('path', { class: 'probe-lead', d }));
}

/**
 * The end of a lead plugged into its jack, drawn over the instrument: the cable comes up from
 * under the case's bottom edge (where the lead underneath leaves off) into a plug in the jack.
 */
export function drawPlug(which: 'red' | 'black', frame: InstrumentFrame = METER_FRAME): SVGGElement {
  const jack = frame.jacks[which];
  const bottom = frame.box.y + frame.box.h + 4;
  return s(
    'g',
    { class: `probe ${which}`, 'pointer-events': 'none' },
    s('path', { class: 'probe-lead', d: `M${jack.x} ${bottom} V${jack.y}` }),
    s('circle', { class: 'probe-plug', cx: jack.x, cy: jack.y, r: 5 }),
  );
}

/** One probe (without its lead). `dragging` lifts it a little. */
export function drawProbe(which: 'red' | 'black', pos: ProbePos, dragging: boolean): SVGGElement {
  const tip = probeTip(pos);
  const guard = add(tip, DIR, 15);
  const back = add(tip, DIR, 58);
  const g = s('g', { class: `probe ${which}${dragging ? ' dragging' : ''}${'hole' in pos ? ' in-hole' : ''}`, 'data-probe': which });
  g.append(
    s('line', { class: 'probe-needle', x1: tip.x, y1: tip.y, x2: guard.x, y2: guard.y }),
    s('line', { class: 'probe-body', x1: guard.x, y1: guard.y, x2: back.x, y2: back.y }),
    s('line', { class: 'probe-guard', ...perp(guard, 7) }),
    s('line', { class: 'probe-hit', x1: tip.x, y1: tip.y, x2: back.x, y2: back.y }),
  );
  if ('hole' in pos) g.append(s('circle', { class: 'probe-tip', cx: tip.x, cy: tip.y, r: 3.2 }));
  return g;
}

function perp(p: Point, half: number): { x1: number; y1: number; x2: number; y2: number } {
  const n = { x: -DIR.y, y: DIR.x };
  return { x1: p.x - n.x * half, y1: p.y - n.y * half, x2: p.x + n.x * half, y2: p.y + n.y * half };
}

function add(p: Point, d: Point, k: number): Point {
  return { x: p.x + d.x * k, y: p.y + d.y * k };
}

function normalize(p: Point): Point {
  const l = Math.hypot(p.x, p.y);
  return { x: p.x / l, y: p.y / l };
}

function rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** A kick captured by the scope's single-shot trigger: the level before, the spike, where it settles. */
export interface ScopeCapture {
  before: number;
  kick: number;
  after: number;
  tauMs: number;
}

const SCOPE_SCREEN = { x: METER_BOX.x + 12, y: METER_BOX.y + 14, w: METER_BOX.w - 24, h: 100 };
const V_STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100];

/**
 * A very simple one-channel oscilloscope in the meter's place: red probe is the channel, black is
 * ground. `trace` is one value (DC: a flat line) or samples over two AC periods. In single-shot
 * mode it shows the last captured kick instead.
 */
export function drawScopeBody(
  trace: number[] | null,
  opts: { single: boolean; capture: ScopeCapture | null; roll?: { now: number; points: { t: number; v: number }[] } | null; hz?: number },
): SVGGElement {
  const { x, y, w, h } = METER_BOX;
  const sc = SCOPE_SCREEN;
  const g = s('g', { class: 'meter scope' });
  g.append(
    s('rect', { class: 'scope-case', x, y, width: w, height: h, rx: 10, filter: 'url(#bb-shadow)' }),
    s('rect', { class: 'scope-screen', x: sc.x, y: sc.y, width: sc.w, height: sc.h, rx: 3 }),
  );
  // Graticule: 4 × 8 divisions, a brighter zero line.
  const cols = 5;
  const rows = 8;
  for (let i = 1; i < cols; i++) g.append(s('line', { class: 'scope-grid', x1: sc.x + (sc.w * i) / cols, y1: sc.y, x2: sc.x + (sc.w * i) / cols, y2: sc.y + sc.h }));
  for (let i = 1; i < rows; i++) g.append(s('line', { class: `scope-grid${i === rows / 2 ? ' zero' : ''}`, x1: sc.x, y1: sc.y + (sc.h * i) / rows, x2: sc.x + sc.w, y2: sc.y + (sc.h * i) / rows }));

  // What to draw: points (t from 0 to 1, volts).
  let pts: [number, number][] = [];
  let timeLabel = '';
  let status = '';
  if (opts.single) {
    timeLabel = t('0.5 ms/div', '0.5 ms/dílek');
    const c = opts.capture;
    if (c) {
      // The event at 0.5 ms of a 2.5 ms window; the spike decays with the coil's time constant.
      const t0 = 0.2;
      pts.push([0, c.before], [t0, c.before]);
      for (let k = 0; k <= 60; k++) {
        const t = t0 + (k / 60) * (1 - t0);
        const ms = (t - t0) * 2.5;
        pts.push([t, c.after + (c.kick - c.after) * Math.exp(-ms / Math.max(c.tauMs, 0.004))]);
      }
      status = t('CAPTURED', 'ZACHYCENO');
    } else {
      status = t('WAITING', 'ČEKÁM');
      if (trace) pts = [[0, trace[0]], [1, trace[0]]];
    }
  } else if (opts.roll && trace && trace.length === 1) {
    // DC, rolling: the last five seconds, newest on the right.
    timeLabel = t('1 s/div', '1 s/dílek');
    const from = opts.roll.now - 5;
    pts = opts.roll.points.filter((p) => p.t >= from).map((p) => [(p.t - from) / 5, p.v]);
    if (pts.length < 2) pts = [[0, trace[0]], [1, trace[0]]];
  } else if (trace) {
    // Two periods across its five divisions.
    const div = timeText(2 / (opts.hz ?? 50) / 5);
    timeLabel = trace.length > 1 ? t(`${div}/div`, `${div}/dílek`) : 'DC';
    pts = trace.length > 1 ? trace.map((v, k) => [k / (trace.length - 1), v]) : [[0, trace[0]], [1, trace[0]]];
  }
  const peak = Math.max(0.01, ...pts.map(([, v]) => Math.abs(v)));
  const vDiv = V_STEPS.find((d) => peak <= d * (rows / 2) * 0.95) ?? V_STEPS[V_STEPS.length - 1];
  const px = (t: number): number => sc.x + t * sc.w;
  const py = (v: number): number => sc.y + sc.h / 2 - (Math.max(-rows / 2, Math.min(rows / 2, v / vDiv)) * sc.h) / rows;
  if (pts.length) g.append(s('polyline', { class: 'scope-trace', points: pts.map(([t, v]) => `${px(t).toFixed(1)},${py(v).toFixed(1)}`).join(' ') }));

  const vs = pts.map(([, v]) => v);
  const fmt = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v) >= 10 ? Math.abs(v).toFixed(0) : Math.abs(v).toFixed(1)}`;
  g.append(
    s('text', { class: 'scope-text', x: sc.x + 3, y: sc.y + 10 }, pts.length ? t(`${vDiv} V/div`, `${vDiv} V/dílek`) : t('NO SIGNAL', 'BEZ SIGNÁLU')),
    s('text', { class: 'scope-text', x: sc.x + sc.w - 3, y: sc.y + 9, 'text-anchor': 'end' }, timeLabel),
  );
  if (status) g.append(s('text', { class: `scope-text${opts.single && opts.capture ? ' hot' : ''}`, x: sc.x + 3, y: sc.y + sc.h - 4 }, status));
  if (vs.length) g.append(s('text', { class: 'scope-text', x: sc.x + sc.w - 3, y: sc.y + sc.h - 4, 'text-anchor': 'end' }, `${fmt(Math.min(...vs))} … ${fmt(Math.max(...vs))} V`));

  g.append(
    s('text', { class: 'scope-brand', x: x + w / 2, y: y + 134, 'text-anchor': 'middle' }, opts.single ? 'SCOPE · SINGLE' : 'SCOPE · AUTO'),
    s('text', { class: 'jack-label', x: JACKS.black.x, y: JACKS.black.y - 12, 'text-anchor': 'middle' }, 'GND'),
    s('text', { class: 'jack-label', x: JACKS.red.x, y: JACKS.red.y - 12, 'text-anchor': 'middle' }, 'CH1'),
    s('circle', { class: 'jack black', cx: JACKS.black.x, cy: JACKS.black.y, r: 6.5 }),
    s('circle', { class: 'jack red', cx: JACKS.red.x, cy: JACKS.red.y, r: 6.5 }),
  );
  return g;
}

/**
 * The Bode plotter: frequency across (log, 10 Hz to 10 kHz), gain in dB up (0 to −40), a dot for
 * every frequency measured on this circuit, a ring on the one the generator is at now.
 */
const dbText = (db: number): string => `${db >= -0.05 ? '0.0' : `−${(-db).toFixed(1)}`} dB`;

export function drawBodeBody(points: ReadonlyMap<number, number>, hz: number, gain: number | null): SVGGElement {
  const { x, y, w, h } = METER_BOX;
  const sc = SCOPE_SCREEN;
  const R = BODE_RANGE;
  const g = s('g', { class: 'meter scope bode' });
  g.append(
    s('rect', { class: 'scope-case', x, y, width: w, height: h, rx: 10, filter: 'url(#bb-shadow)' }),
    s('rect', { class: 'scope-screen', x: sc.x, y: sc.y, width: sc.w, height: sc.h, rx: 3 }),
  );
  const decades = Math.log10(R.toHz / R.fromHz);
  const px = (f: number): number => sc.x + (Math.log10(f / R.fromHz) / decades) * sc.w;
  const py = (db: number): number => sc.y + ((R.topDb - Math.max(R.bottomDb, Math.min(R.topDb, db))) / (R.topDb - R.bottomDb)) * sc.h;
  // A line every decade across, every 10 dB up; −3 dB dashed.
  for (let d = 1; d < decades; d++) g.append(s('line', { class: 'scope-grid', x1: sc.x + (sc.w * d) / decades, y1: sc.y, x2: sc.x + (sc.w * d) / decades, y2: sc.y + sc.h }));
  for (let db = -10; db > R.bottomDb; db -= 10) g.append(s('line', { class: 'scope-grid', x1: sc.x, y1: py(db), x2: sc.x + sc.w, y2: py(db) }));
  g.append(s('line', { class: 'scope-grid zero bode-3db', x1: sc.x, y1: py(-3), x2: sc.x + sc.w, y2: py(-3) }));
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  if (pts.length > 1) g.append(s('polyline', { class: 'scope-trace bode-line', points: pts.map(([f, k]) => `${px(f).toFixed(1)},${py(toDb(k)).toFixed(1)}`).join(' ') }));
  for (const [f, k] of pts) g.append(s('circle', { class: 'bode-dot', cx: px(f), cy: py(toDb(k)), r: 2.2 }));
  if (gain !== null) g.append(s('circle', { class: 'bode-now', cx: px(hz), cy: py(toDb(gain)), r: 4.5 }));
  g.append(
    s('text', { class: 'scope-text', x: sc.x + sc.w - 3, y: py(-3) - 2, 'text-anchor': 'end' }, '−3 dB'),
    s('text', { class: 'scope-text', x: sc.x + 3, y: sc.y + sc.h - 4 }, '10 Hz'),
    s('text', { class: 'scope-text', x: sc.x + sc.w - 3, y: sc.y + sc.h - 4, 'text-anchor': 'end' }, '10 kHz'),
    // Under the screen: where the generator is and what gets through, in place of the name.
    s('text', { class: 'scope-brand', x: x + w / 2, y: y + 134, 'text-anchor': 'middle' }, gain === null ? t('BODE · NO SIGNAL', 'BODE · BEZ SIGNÁLU') : `${hzText(hz)} · ${dbText(toDb(gain))}`),
    s('text', { class: 'jack-label', x: JACKS.black.x, y: JACKS.black.y - 12, 'text-anchor': 'middle' }, 'GND'),
    s('text', { class: 'jack-label', x: JACKS.red.x, y: JACKS.red.y - 12, 'text-anchor': 'middle' }, 'IN'),
    s('circle', { class: 'jack black', cx: JACKS.black.x, cy: JACKS.black.y, r: 6.5 }),
    s('circle', { class: 'jack red', cx: JACKS.red.x, cy: JACKS.red.y, r: 6.5 }),
  );
  return g;
}
