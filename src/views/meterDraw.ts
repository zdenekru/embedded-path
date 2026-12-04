import { holePos, type Point } from '../circuit/breadboard';
import { METER_MODES, type MeterState, type ProbePos } from '../circuit/meter';
import type { MeterReading } from '../sim/analyze';
import { s } from '../ui/dom';

/** The pocket meter's place on the desk, below the board and right of the battery (world units). */
export const METER_BOX = { x: 440, y: 440, w: 150, h: 184 };

const DIAL = { x: METER_BOX.x + 75, y: METER_BOX.y + 116 };
const DIAL_ANGLE: Record<string, number> = { off: 180, V: 240, ohm: 300, mA: 0 };
const JACKS = {
  black: { x: METER_BOX.x + 52, y: METER_BOX.y + 164 },
  red: { x: METER_BOX.x + 98, y: METER_BOX.y + 164 },
};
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
          'aria-label': `Dial: ${m.name}`,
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
  if (meter.fuseBlown) g.append(s('text', { class: 'fuse-mark', x: x + w / 2, y: y + h - 4, 'text-anchor': 'middle' }, 'fuse blown'));
  return g;
}

/** A probe's lead, from its handle to the meter's jack (drawn under the meter). */
export function drawLead(which: 'red' | 'black', pos: ProbePos): SVGGElement {
  const back = add(probeTip(pos), DIR, 58);
  const jack = JACKS[which];
  const c1 = add(back, DIR, 50);
  const c2 = { x: jack.x, y: jack.y + 90 };
  return s(
    'g',
    { class: `probe ${which}`, 'pointer-events': 'none' },
    s('path', { class: 'probe-lead', d: `M${back.x} ${back.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${jack.x} ${jack.y}` }),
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
