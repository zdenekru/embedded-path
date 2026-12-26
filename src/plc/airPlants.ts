/** Pneumatic machines for the PLC: cylinders worked by solenoid valves, with reed sensors at their ends. */

import { t } from '../i18n';
import { R, T, button, horn, knob, type Control, type Plant, type PlantState } from './plants';

const AIR = '#2f8bff';
const near = (x: number): boolean => x < 0.03;
const far = (x: number): boolean => x > 0.97;
const move = (x: number, out: boolean, dt: number, there: number, back: number, stop = 1): number => (out ? Math.max(x, Math.min(stop, x + dt / there)) : Math.max(0, x - dt / back));

/** A cylinder lying down, its rod to the right; `turn` stands it up (90: the rod points down). */
function cyl(x: number, y: number, len: number, travel: number, pos: number, out: boolean, turn = 0): string {
  const p = x + 8 + (len - 24) * pos;
  const tip = x + len + 8 + travel * pos;
  const g = R(p + 8, y - 4, tip - p - 8, 8, '#cfd6db', 'stroke="#6a7177"') + R(x, y - 16, len, 32, '#e4e9ec', 'rx="3" stroke="#767f86"')
    + (out ? R(x + 3, y - 13, Math.max(0, p - x - 3), 26, AIR, 'opacity=".55"') : R(p + 8, y - 13, Math.max(0, x + len - p - 11), 26, AIR, 'opacity=".55"'))
    + R(p, y - 13, 8, 26, '#3a4046') + R(p + 8, y - 4, Math.max(0, x + len - p - 8), 8, '#cfd6db') + R(x - 4, y - 18, 12, 36, '#aab3b9', 'rx="2" stroke="#767f86"') + R(x + len - 8, y - 18, 12, 36, '#aab3b9', 'rx="2" stroke="#767f86"');
  return turn ? `<g transform="rotate(${turn} ${x} ${y})">${g}</g>` : g;
}
/** A reed sensor on the barrel: its LED is lit while the magnet in the piston is under it. */
const reed = (x: number, y: number, on: boolean, name: string, tx = x, ty = y + 19): string => (on ? `<circle cx="${x}" cy="${y}" r="9" fill="#ffb020" opacity=".45"/>` : '') + R(x - 9, y - 5, 18, 10, '#24272a', 'rx="2"') + `<circle cx="${x}" cy="${y}" r="3" fill="${on ? '#ffc53a' : '#6b5a20'}"/>` + T(tx, ty, name, 'pl-s');
/** A valve with its coils. */
function valve(x: number, y: number, name: string, coils: [string, boolean][], over: boolean): string {
  const coil = (cx: number, [n, on]: [string, boolean]): string => (on ? R(cx - 3, y - 3, 34, 26, '#ffcf33', 'rx="5" opacity=".5"') : '') + R(cx, y, 28, 20, '#24272a', 'rx="3"') + `<text x="${cx + 14}" y="${y + 14}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${n}</text>`;
  return R(x, y - 3, 62, 26, '#c3cbd0', 'rx="3" stroke="#767f86"') + R(x + (over ? 34 : 6), y + 3, 22, 14, AIR, 'rx="2" opacity=".6"') + coil(x - 30, coils[0]) + (coils[1] ? coil(x + 64, coils[1]) : R(x + 62, y + 2, 10, 16, '#454c52', 'rx="2"')) + T(x + 31, y + 37, name, 'pl-s');
}
const pipe = (d: string, on: boolean): string => `<path d="${d}" fill="none" stroke="${on ? AIR : '#8b949b'}" stroke-width="3.5" stroke-linejoin="round"/>`;

/* ------------------------------------------------------------------ one cylinder */

export interface PressKind {
  /** What starts it: a button START, a switch, or two buttons (out, in) for a valve with two coils. */
  by: 'button' | 'switch' | 'two';
  /** An alarm light H1 and a button to acknowledge it; the player can jam the press. */
  alarm?: boolean;
}

/** A press: the cylinder 1A1 with a reed sensor at each end. */
export function press(id: string, k: PressKind): Plant {
  const two = k.by === 'two';
  const [b1, b2] = two ? [3, 4] : [2, 3];
  const S1 = k.by === 'switch' ? t('switch: back and forth', 'přepínač: sem a tam') : two ? t('button OUT (NO)', 'tlačítko VEN (spínací)') : t('button START (NO)', 'tlačítko START (spínací)');
  const controls: Control[] = [{ key: 's1', label: k.by === 'switch' ? t('S1 run', 'S1 chod') : two ? t('S1 OUT', 'S1 VEN') : 'S1 START', kind: k.by === 'switch' ? 'tap' : 'hold' }];
  if (two) controls.push({ key: 's2', label: t('S2 IN', 'S2 DOVNITŘ'), kind: 'hold' });
  if (k.alarm) controls.push({ key: 's4', label: t('S4 acknowledge', 'S4 potvrdit'), kind: 'hold' }, { key: 'jam', label: t('jam it', 'vzpříčit díl'), kind: 'tap' });
  return {
    id,
    title: t('Press with a cylinder', 'Lis s válcem'),
    inputs: [
      { n: 1, sym: 'S1', name: S1 },
      ...(two ? [{ n: 2, sym: 'S2', name: t('button IN (NO)', 'tlačítko DOVNITŘ (spínací)') }] : []),
      { n: b1, sym: 'B1', name: t('reed sensor: rod is in', 'jazýčkový snímač: pístnice uvnitř') },
      { n: b2, sym: 'B2', name: t('reed sensor: rod is out', 'jazýčkový snímač: pístnice venku') },
      ...(k.alarm ? [{ n: 4, sym: 'S4', name: t('button ACKNOWLEDGE (NO)', 'tlačítko POTVRDIT (spínací)') }] : []),
    ],
    outputs: [
      { n: 1, sym: 'Y1', name: two ? t('valve coil 14: rod out', 'cívka ventilu 14: pístnice ven') : t('valve coil: rod out', 'cívka ventilu: pístnice ven') },
      ...(two ? [{ n: 2, sym: 'Y2', name: t('valve coil 12: rod in', 'cívka ventilu 12: pístnice dovnitř') }] : []),
      ...(k.alarm ? [{ n: 2, sym: 'P1', name: t('horn: jammed', 'houkačka: vzpříčený díl') }] : []),
    ],
    controls,
    // x: the rod; v: the valve's spool; out: strokes that reached the end; short: turned round on the way; both: both coils at once.
    fresh: () => ({ x: 0, v: 0, out: 0, was: 0, short: 0, both: 0 }),
    read: (s) => {
      const r = [Boolean(s.s1), false, false, false];
      if (two) r[1] = Boolean(s.s2);
      r[b1 - 1] = near(s.x);
      r[b2 - 1] = far(s.x);
      if (k.alarm) r[3] = Boolean(s.s4);
      return r;
    },
    step(s, out, dt) {
      const v = two ? (out[0] === out[1] ? s.v : Number(out[0])) : Number(out[0]);
      if (two && out[0] && out[1]) s.both = 1;
      if (v !== s.v && !near(s.x) && !far(s.x)) s.short = 1;
      s.v = v;
      s.x = move(s.x, Boolean(v), dt, 800, 600, s.jam ? 0.6 : 1);
      if (far(s.x) && !s.was) s.out++;
      s.was = far(s.x) ? 1 : 0;
    },
    fault: (s) => (s.both ? t('Both coils had 24 V at once: the valve cannot tell which way to go.', 'Obě cívky měly 24 V naráz: ventil neví, kam má jít.') : null),
    draw(s, out) {
      const v = Boolean(s.v);
      const sq = far(s.x) ? 6 : 0;
      let g = R(20, 24, 360, 8, '#8d969c') + pipe('M96 120V96H66V76', v) + pipe('M118 120V96H164V76', !v)
        + cyl(52, 58, 126, 120, s.x, v) + reed(66, 82, near(s.x), 'B1', 66, 101) + reed(164, 82, far(s.x), 'B2', 164, 101)
        + valve(76, 122, '1V1', two ? [['Y1', out[0]], ['Y2', out[1]]] : [['Y1', out[0]]], v) + T(115, 21, '1A1', 'pl-s');
      // What is pressed, against a wall.
      g += R(300 + sq, 36, 26 - sq, 46, s.jam ? '#c0392b' : '#d98a3d', 'rx="3" stroke="#7c4a18"') + R(326, 24, 12, 74, '#6d767d') + (s.jam ? R(259, 48, 30, 20, '#7a838a', 'rx="4" stroke="#333"') : '')
        + T(334, 118, `${s.out}×`, 'pl-t') + T(334, 131, t('pressed', 'slisováno'));
      const y = 194;
      if (k.by === 'switch') g += knob('s1', 60, y, Boolean(s.s1), 'S1', t('run', 'chod'));
      else g += button('s1', 60, y, two ? 'white' : 'green', Boolean(s.s1), 'S1', two ? t('OUT', 'VEN') : 'START');
      if (two) g += button('s2', 140, y, 'black', Boolean(s.s2), 'S2', t('IN', 'DOVNITŘ'));
      if (k.alarm) g += button('s4', 140, y, 'blue', Boolean(s.s4), 'S4', t('acknowledge', 'potvrdit')) + horn(222, y, out[1], 'P1', t('alarm', 'alarm')) + `<g data-ctl="jam" class="pl-ctl">${R(280, y - 14, 96, 28, s.jam ? '#c0392b' : '#5d666d', 'rx="6"')}<text x="328" y="${y + 5}" font-size="12" font-weight="600" fill="#fff" text-anchor="middle">${s.jam ? t('clear the jam', 'uvolnit díl') : t('jam a part', 'vzpříčit díl')}</text></g>`;
      return g;
    },
  };
}

/* ------------------------------------------------------------------ two cylinders */

/** Which cylinder went which way, in order, one digit each: A+ 1, B+ 2, B− 3, A− 4. */
export const MOVES = { drill: 1234, lift: 1243 };

/**
 * Two cylinders that take turns, each on a valve with one coil. `drill`: A clamps, B drills
 * (A+ B+ B− A−). `lift`: A lifts a box, B pushes it off (A+ B+ A− B−).
 */
export function pair(id: string, kind: 'drill' | 'lift'): Plant {
  const drill = kind === 'drill';
  const A1 = drill ? t('reed sensor: clamp closed', 'jazýčkový snímač: upnuto') : t('reed sensor: lift up', 'jazýčkový snímač: zdvih nahoře');
  return {
    id,
    title: drill ? t('Clamp and drill', 'Upnout a vrtat') : t('Lift and pusher', 'Zdvih a vyhazovač'),
    inputs: [
      { n: 1, sym: 'S1', name: t('button START (NO)', 'tlačítko START (spínací)') },
      ...(drill
        ? [{ n: 2, sym: 'A1', name: A1 }, { n: 3, sym: 'B0', name: t('reed sensor: drill up', 'jazýčkový snímač: vrták nahoře') }, { n: 4, sym: 'B1', name: t('reed sensor: drill right down', 'jazýčkový snímač: vrták úplně dole') }]
        : [{ n: 2, sym: 'A0', name: t('reed sensor: lift down', 'jazýčkový snímač: zdvih dole') }, { n: 3, sym: 'A1', name: A1 }, { n: 4, sym: 'B1', name: t('reed sensor: pusher right out', 'jazýčkový snímač: vyhazovač úplně venku') }]),
    ],
    outputs: [
      { n: 1, sym: 'Y1', name: drill ? t('valve coil: clamp closes', 'cívka ventilu: upínač svírá') : t('valve coil: lift goes up', 'cívka ventilu: zdvih jede nahoru') },
      { n: 2, sym: 'Y2', name: drill ? t('valve coil: drill goes down', 'cívka ventilu: vrták jede dolů') : t('valve coil: pusher goes out', 'cívka ventilu: vyhazovač jede ven') },
    ],
    controls: [{ key: 's1', label: 'S1 START', kind: 'hold' }],
    // a, b: the rods; va, vb: the spools; seq: the moves so far; done: pieces made; mid: this piece is drilled or pushed off.
    fresh: () => ({ a: 0, b: 0, va: 0, vb: 0, seq: 0, done: 0, mid: 0, bad: 0 }),
    read: (s) => (drill ? [Boolean(s.s1), far(s.a), near(s.b), far(s.b)] : [Boolean(s.s1), near(s.a), far(s.a), far(s.b)]),
    step(s, out, dt) {
      const note = (n: number): void => void (s.seq = (s.seq * 10 + n) % 1e8);
      if (Number(out[0]) !== s.va) note(out[0] ? 1 : 4);
      if (Number(out[1]) !== s.vb) note(out[1] ? 2 : 3);
      s.va = Number(out[0]);
      s.vb = Number(out[1]);
      s.a = move(s.a, out[0], dt, 500, 500);
      s.b = move(s.b, out[1], dt, drill ? 1400 : 700, 600);
      if (drill ? s.b > 0.3 && s.a < 0.9 : (s.b > 0.05 && s.b < 0.9 && out[1] && s.a < 0.9) || (!out[1] && s.b > 0.05 && s.b < 0.95 && s.a > 0.1)) s.bad = 1;
      if (far(s.b)) s.mid = 1;
      if (s.mid && near(s.a) && near(s.b)) {
        s.mid = 0;
        s.done++;
      }
    },
    fault: (s) => (!s.bad ? null : drill ? t('The drill was in the workpiece while the clamp was open.', 'Vrták byl v obrobku a upínač přitom nedržel.') : t('The pusher moved while the lift was not where it should be: a box got stuck.', 'Vyhazovač se pohnul, když zdvih nebyl na svém místě: krabice se zasekla.')),
    draw(s, out) {
      let g = '';
      if (drill) {
        const bx = 236;
        g += R(20, 172, 360, 8, '#8d969c') + cyl(30, 142, 96, 66, s.a, Boolean(s.va)) + reed(112, 118, far(s.a), 'A1', 112, 109) + T(48, 120, 'A', 'pl-s')
          + R(200, 124, 74, 48, '#b9c0c5', 'stroke="#59616a"') + R(274, 112, 14, 60, '#6d767d')
          + (s.mid || s.b > 0.35 ? R(bx - 5, 124, 10, Math.max(4, 40 * (s.mid ? 1 : s.b)), '#3a4046') : '')
          + cyl(bx, 14, 62, 46, s.b, Boolean(s.vb), 90) + R(bx - 5, 80 + 46 * s.b, 10, 24, '#707a81', 'stroke="#333"') + `<path d="M${bx - 5} ${(104 + 46 * s.b).toFixed(1)}l5 9l5 -9z" fill="#707a81" stroke="#333"/>` + T(bx + 28, 24, 'B', 'pl-s')
          + reed(bx - 24, 26, near(s.b), 'B0', bx - 46, 30) + reed(bx - 24, 66, far(s.b), 'B1', bx - 46, 70);
      } else {
        const up = 62 * s.a;
        const gone = s.mid || far(s.b);
        g += R(20, 172, 360, 8, '#8d969c') + R(222, 50, 158, 8, '#59616a') + T(320, 72, t('upper belt', 'horní pás'))
          + cyl(190, 168, 40, 62, s.a, Boolean(s.va), -90) + R(164, 112 - up, 52, 7, '#59616a') + T(222, 160, 'A', 'pl-s')
          + (gone ? R(300, 18, 32, 32, '#d98a3d', 'stroke="#7c4a18"') : R(s.a > 0.9 ? Math.max(174, 108 + 140 * s.b) : 174, 80 - up, 32, 32, '#d98a3d', 'stroke="#7c4a18"'))
          + reed(150, 160, near(s.a), 'A0', 126, 164) + reed(150, 132, far(s.a), 'A1', 126, 136)
          + cyl(24, 34, 76, 140, s.b, Boolean(s.vb)) + reed(90, 58, far(s.b), 'B1', 90, 77) + T(36, 14, 'B', 'pl-s');
      }
      return g + valve(152, 194, '1V1', [['Y1', out[0]]], Boolean(s.va)) + valve(266, 194, '2V1', [['Y2', out[1]]], Boolean(s.vb)) + button('s1', 60, 202, 'green', Boolean(s.s1), 'S1', 'START') + T(362, 206, `${s.done}×`, 'pl-t') + T(362, 219, t('done', 'hotovo'));
    },
  };
}

/** How far the rod of a press is out, for a goal's scene. */
export const inside = (s: PlantState): boolean => near(s.x);
export const outside = (s: PlantState): boolean => far(s.x);
