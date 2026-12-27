/** The UNO R4 WiFi beside the breadboard, its USB-C cable and the laptop at the other end. */

import { t } from '../i18n';
import { SOCKETS, UNO, UNO_SPEC, isOn, type McuBoard, type McuState } from '../mcu/uno';
import { s } from '../ui/dom';

/** The room the board, its cable and the laptop take to the left of the breadboard's world. */
export const UNO_ROOM = 568;
const { x: X, y: Y, w: W, h: H } = UNO;
const USB_Y = Y + 92;
const LAPTOP = { x: -372, y: 456, w: 190, h: 104 } as const;
const LOOSE = { x: -474, y: 498 } as const;

const rect = (cls: string, x: number, y: number, w: number, h: number, rx = 2): SVGRectElement => s('rect', { class: cls, x, y, width: w, height: h, rx });

/** The plug with its metal tip; the tip points to the right, its base is at (0, 0). */
const plug = (x: number, y: number): SVGGElement => s('g', { transform: `translate(${x} ${y})` }, rect('usb-tip', 30, -6, 16, 12, 5), rect('usb-shell', 0, -10, 32, 20, 5));

export function drawUno(b: McuBoard, st: McuState | undefined): SVGGElement {
  const dead = b.dead.includes('board');
  const on = isOn(st?.mode) && !dead;
  const lightL = on && (st?.pins.D13.v ?? 0) > 2.5;
  const g = s('g', { class: `uno${dead ? ' dead' : ''}` });
  g.append(
    // The board: the corner by the last pin is cut, as on the real one.
    s('path', { class: 'uno-pcb', d: `M${X + 8} ${Y} H${X + W - 26} L${X + W - 10} ${Y + 16} V${Y + H - 90} L${X + W} ${Y + H - 78} V${Y + H - 8} Q${X + W} ${Y + H} ${X + W - 8} ${Y + H} H${X + 8} Q${X} ${Y + H} ${X} ${Y + H - 8} V${Y + 8} Q${X} ${Y} ${X + 8} ${Y} Z`, filter: 'url(#bb-shadow)' }),
    ...([[X + 100, Y + 16], [X + 92, Y + H - 18], [X + W - 24, Y + 108], [X + W - 24, Y + H - 108]] as const).map(([cx, cy]) => s('circle', { class: 'uno-drill', cx, cy, r: 8 })),
    // USB-C socket and the round power jack on the left edge.
    rect('uno-metal', X - 6, USB_Y - 17, 52, 34, 4),
    rect('uno-jack', X - 10, Y + H - 104, 92, 62, 3),
    // The radio module, the microcontroller and the converter.
    rect('uno-radio', X + 82, Y + 118, 88, 62, 2),
    s('text', { class: 'uno-chip-text', x: X + 126, y: Y + 153, 'text-anchor': 'middle' }, 'WiFi'),
    s('rect', { class: 'uno-chip', x: X + 212, y: Y + 210, width: 62, height: 62, rx: 3, transform: `rotate(45 ${X + 243} ${Y + 241})` }),
    s('text', { class: 'uno-chip-text', x: X + 243, y: Y + 245, 'text-anchor': 'middle' }, 'RA4M1'),
    rect('uno-chip', X + 112, Y + 232, 30, 22),
  );
  // The 12 × 8 lights of the R4 WiFi: dark, no level uses them yet.
  for (let r = 0; r < 8; r++) for (let c = 0; c < 12; c++) g.append(rect('uno-dot', X + 316 + c * 11, Y + 150 + r * 11, 5, 5, 1));
  g.append(s('text', { class: 'uno-name', x: X + 192, y: Y + 110 }, 'UNO R4 WiFi'));

  // Sockets: black strips, a hole for each pin, its name beside it.
  const strip = (from: string, to: string): SVGRectElement => {
    const [a, z] = [from, to].map((id) => SOCKETS.find((q) => q.id === `u:${id}`)!);
    return rect('uno-header', a.x - 9, a.y - 9, z.x - a.x + 18, 18, 2);
  };
  g.append(strip('GND3', 'D8'), strip('D7', 'D0'), strip('3V3', 'VIN'), strip('A0', 'A5'));
  for (const q of SOCKETS) {
    const gone = b.dead.includes(q.id.slice(2));
    const over = Math.abs(st?.pins[q.id.slice(2)]?.i ?? 0) > UNO_SPEC.pinA + 1e-5;
    g.append(
      rect(`uno-hole${gone ? ' gone' : ''}`, q.x - 3.5, q.y - 3.5, 7, 7, 1),
      s('text', { class: `uno-pin${over || gone ? ' over' : ''}${q.label === 'VIN' || q.label === 'GND' ? ' power' : ''}${/^\d+$/.test(q.label) ? ' num' : ''}`, x: q.x, y: q.y < Y + H / 2 ? q.y + 20 : q.y - 14, 'text-anchor': 'middle' }, q.label),
    );
  }

  // Lights and the RESET button.
  const light = (cls: string, x: number, y: number, lit: boolean, name: string): SVGElement[] => [
    ...(lit ? [s('circle', { class: `uno-glow ${cls}`, cx: x + 5, cy: y + 3.5, r: 20 })] : []),
    rect(`uno-light ${cls}${lit ? ' lit' : ''}`, x, y, 11, 7, 1.5),
    s('text', { class: 'uno-mark', x: x + 17, y: y + 8 }, name),
  ];
  g.append(...light('l', X + 152, Y + 56, lightL, 'L'), ...light('on', X + W - 74, Y + 56, on, 'ON'));
  g.append(
    s('g', { class: 'uno-reset', 'data-mcu': 'reset', role: 'button', tabindex: '0', 'aria-label': 'RESET' },
      rect('uno-metal', X + 28, Y + 14, 36, 36, 4),
      s('circle', { class: 'uno-knob', cx: X + 46, cy: Y + 32, r: 9 }),
      s('title', {}, t('RESET: the program starts again from its first line', 'RESET: program začne znovu od prvního řádku'))),
    s('text', { class: 'uno-mark', x: X + 28, y: Y + 64 }, 'RESET'),
  );
  if (dead) g.append(s('path', { class: 'uno-char', d: `M${X + 190} ${Y + 200} q50 -34 100 6 q26 50 -20 86 q-60 22 -88 -22 q-16 -40 8 -70 Z` }));
  return g;
}

/** The cable and the laptop: a tap anywhere on them plugs the cable in or pulls it out. */
export function drawUsb(b: McuBoard): SVGGElement {
  const { x, y, w, h } = LAPTOP;
  const from = { x: x + 4, y: y + h + 4 };
  const label = b.usb ? t('Pull the USB-C cable out', 'Vytáhnout kabel USB-C') : t('Plug the USB-C cable in', 'Zapojit kabel USB-C');
  const g = s('g', { class: `usb${b.usb ? ' in' : ''}`, 'data-mcu': 'usb', role: 'button', tabindex: '0', 'aria-label': label, 'aria-pressed': String(b.usb) }, s('title', {}, label));
  const end = b.usb ? { x: X - 44, y: USB_Y } : LOOSE;
  g.append(
    // Room for a finger.
    rect('usb-hit', X - 60, 440, W * 0.65, 156, 12),
    rect('usb-hit', X - 60, USB_Y - 34, 100, 68, 12),
    s('path', { class: 'usb-cable', d: b.usb ? `M${from.x} ${from.y} C ${x - 110} ${from.y + 6}, ${X - 58} ${Y + H + 60}, ${X - 56} ${USB_Y + 120} S ${X - 62} ${USB_Y}, ${end.x + 2} ${end.y}` : `M${from.x} ${from.y} C ${x - 60} ${from.y + 10}, ${end.x - 60} ${end.y + 70}, ${end.x + 2} ${end.y}` }),
    plug(end.x, end.y),
    rect('laptop-lid', x, y, w, h, 7),
    rect(`laptop-screen${b.usb ? ' on' : ''}`, x + 8, y + 8, w - 16, h - 16, 3),
    s('path', { class: 'laptop-base', d: `M${x - 14} ${y + h} H${x + w + 14} L${x + w + 6} ${y + h + 9} H${x - 6} Z` }),
  );
  if (b.usb) for (const [k, len] of [58, 34, 74, 50, 66, 28].entries()) g.append(rect(`laptop-line l${k % 3}`, x + 20 + (k % 3 ? 12 : 0), y + 18 + k * 12, len, 4, 2));
  else g.append(s('text', { class: 'laptop-text', x: x + w / 2, y: y + h / 2 + 5, 'text-anchor': 'middle' }, 'USB-C'));
  if (!b.usb) g.append(s('circle', { class: 'usb-call', cx: LOOSE.x + 24, cy: LOOSE.y, r: 26 }));
  return g;
}
