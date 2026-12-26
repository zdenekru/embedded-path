/**
 * The cabinet's schematic, drawn like a sheet in QElectroTech: a frame with lettered columns and
 * numbered rows, EN 60617 symbols, the power circuit on the left and the control circuit's current
 * paths on the right. A contactor shows up in pieces (coil, main contacts, auxiliary contact), each
 * named KM1, and its coil lists where its contacts are on the sheet. Symbols and wires can be
 * dragged; the rest follows.
 */

import { t } from '../i18n';
import { PARTS, isJumper, isPE, isQuad, isTerminal, termLabel } from './parts';
import { bridged, contactKey, contactShut, devName, outKey, type CabinetState, type Device, type LoadDef, type Wire } from './model';
import type { SimResult } from './sim';
import { pad, type Pt } from './cabinetDraw';

/**
 * The drawing sheet with its column and row bands. It reaches past the drawing's left and top
 * (content starts at about x 40, y 40), so the bands never sit under a wire, a label or a
 * cross-reference; right and bottom end where they always did, at 554.
 */
export const SHEET = { x: -46, y: -16, w: 600, h: 570 };
const BAND = 13;
const COLS = 10;
const ROWS = 8;
const COL_W = (SHEET.w - BAND) / COLS;
const ROW_H = (SHEET.h - BAND) / ROWS;
export const SNAP = 5;

/** Sheet reference of a point: column letter, row number (C4). */
export function sheetRef(x: number, y: number): string {
  const c = Math.max(0, Math.min(COLS - 1, Math.floor((x - SHEET.x - BAND) / COL_W)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.floor((y - SHEET.y - BAND) / ROW_H)));
  return `${String.fromCharCode(65 + c)}${r + 1}`;
}

export interface SchPin extends Pt {
  /** -1 the wire leaves upwards (leftwards when h), 1 downwards (rightwards). */
  dir: -1 | 1;
  /** The wire leaves sideways: the symbol was turned a quarter. */
  h?: boolean;
}

/** Turns a pin a number of quarter turns clockwise about (cx, cy). */
export function turnPin(p: SchPin, cx: number, cy: number, quarters: number): SchPin {
  let dx = p.x - cx;
  let dy = p.y - cy;
  let vx = p.h ? p.dir : 0;
  let vy = p.h ? 0 : p.dir;
  for (let i = 0; i < ((quarters % 4) + 4) % 4; i++) {
    [dx, dy] = [-dy, dx];
    [vx, vy] = [-vy, vx];
  }
  const h = vx !== 0;
  return { x: cx + dx, y: cy + dy, dir: (h ? vx : vy) as -1 | 1, ...(h ? { h: true } : {}) };
}

/** A challenge's sheet: where its fixed terminals, the starting slots of new parts and the loads go. */
export interface SchLayout {
  /** Title block text. */
  title: string;
  /** Fixed terminals (by device id). */
  fixed: Record<string, SchPin>;
  /** Slots by piece group (mcb3, mcb1, mcb1c, km:main, km:coil, km:aux, km:aux2, relay:coil, relay:con, sw, stop, lamp), in order of arrival. */
  slots: Record<string, Pt[]>;
  /** Things outside the cabinet: a dashed box, and the lines from the strip terminals into it. */
  loads: Record<string, { box: { x: number; y: number; w: number; h: number }; lines: [number, number][][] }>;
  /** A strip whose terminals sit close together: its name once, on the left, then only the terminals' own. */
  dense?: string;
  /** Coils so close together that the list of their contacts would not fit under them. */
  noRefs?: boolean;
}

export interface Piece {
  key: string;
  dev: Device;
  part: string;
  x: number;
  y: number;
}

const L = (x1: number, y1: number, x2: number, y2: number, ex = ''): string => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${ex ? ` ${ex}` : ''}/>`;
const T = (x: number, y: number, txt: string, cls: string): string => `<text x="${x}" y="${y}" class="${cls}">${txt}</text>`;
const DASH = 'stroke-dasharray="2 2"';

/** A moved blade (a contact away from its rest position) is drawn in the live colour. */
const MOVED = 'class="moved"';

function sNO(x: number, y: number, o: { cross?: boolean; km?: boolean; btn?: boolean; sel?: boolean; n?: [string, string]; closed?: boolean } = {}): string {
  // Open: the blade leans away. Closed (pressed, switched, pulled in): it lies on the contact.
  const c = o.closed;
  let s = L(x, y - 20, x, y - 8) + L(x, y + 8, x, y + 20) + (c ? L(x, y + 8, x - 1.5, y - 8, MOVED) : L(x, y + 8, x - 8, y - 9));
  if (o.cross) s += L(x - 3, y - 11, x + 3, y - 5) + L(x - 3, y - 5, x + 3, y - 11);
  if (o.km) s += `<path d="M${x - 3.5} ${y - 8} a3.5 3.5 0 0 0 7 0" fill="none"/>`;
  // The actuator moves with the blade: a pressed button or a turned selector sits 4 further in.
  const a = c ? 4 : 0;
  if (o.btn) s += L(x - 4 + a / 2, y, x - 18 + a, y, DASH) + `<path d="M${x - 18 + a} ${y - 5}v10M${x - 18 + a} ${y - 5}h-4M${x - 18 + a} ${y + 5}h-4" fill="none"${c ? ` ${MOVED}` : ''}/>`;
  if (o.sel) s += L(x - 4 + a / 2, y, x - 18 + a, y, DASH) + `<path d="M${x - 22 + a} ${y - 5}h4v10h-4" fill="none"${c ? ` ${MOVED}` : ''}/>`;
  if (o.n) s += T(x + 4, y - 13, o.n[0], 'tn') + T(x + 4, y + 19, o.n[1], 'tn');
  return s;
}

function sNC(x: number, y: number, n: [string, string], open = false): string {
  // At rest the blade rests on the contact; pressed, it is pushed away and the circuit opens.
  const a = open ? 4 : 0;
  return L(x, y - 20, x, y - 8) + L(x, y - 8, x + 7, y - 8) + L(x, y + 8, x, y + 20) + (open ? L(x, y + 8, x - 6, y - 9, MOVED) : L(x, y + 8, x + 9, y - 11))
    + L(x + 4 - a, y, x - 14 + a, y, DASH) + `<path d="M${x - 14 + a} ${y - 5}v10M${x - 14 + a} ${y - 5}h-4M${x - 14 + a} ${y + 5}h-4" fill="none"${open ? ` ${MOVED}` : ''}/>`
    + T(x + 10, y - 13, n[0], 'tn') + T(x + 4, y + 19, n[1], 'tn');
}

/** A plain NC contact (an auxiliary contact, no button). */
function sNCplain(x: number, y: number, n: [string, string], open = false): string {
  return L(x, y - 20, x, y - 8) + L(x, y - 8, x + 7, y - 8) + L(x, y + 8, x, y + 20) + (open ? L(x, y + 8, x - 6, y - 9, MOVED) : L(x, y + 8, x + 9, y - 11)) + T(x + 10, y - 13, n[0], 'tn') + T(x + 4, y + 19, n[1], 'tn');
}

function sCoil(x: number, y: number, on: boolean): string {
  return L(x, y - 20, x, y - 7) + L(x, y + 7, x, y + 20) + `<rect x="${x - 10}" y="${y - 7}" width="20" height="14" class="${on ? 'on' : ''}"/>`
    + T(x + 4, y - 11, 'A1', 'tn') + T(x + 4, y + 18, 'A2', 'tn');
}

function sLamp(x: number, y: number, lit: boolean): string {
  return L(x, y - 20, x, y - 8) + L(x, y + 8, x, y + 20) + `<circle cx="${x}" cy="${y}" r="8" class="${lit ? 'lit' : ''}"/>`
    + L(x - 5.6, y - 5.6, x + 5.6, y + 5.6) + L(x - 5.6, y + 5.6, x + 5.6, y - 5.6) + T(x + 4, y - 11, 'X1', 'tn') + T(x + 4, y + 18, 'X2', 'tn');
}

const sTerm = (x: number, y: number, label: string): string => `<circle cx="${x}" cy="${y}" r="3.4" class="paper"/>` + L(x - 2.4, y + 2.4, x + 2.4, y - 2.4) + T(x + 5, y + 3, label, 'tl');

/** Every piece of every part, where it is drawn (default slot, or where the player put it). */
export function pieces(st: CabinetState, layout: SchLayout): Piece[] {
  const used: Record<string, number> = {};
  let over = 0;
  const take = (slot: string): Pt => {
    const i = (used[slot] = (used[slot] ?? 0) + 1) - 1;
    const p = layout.slots[slot]?.[i];
    if (p) return p;
    const k = over++;
    return { x: 40 + (k % 7) * 50, y: 520 - Math.floor(k / 7) * 50 };
  };
  const out: Piece[] = [];
  const add = (d: Device, part: string, slot: string | Pt): void => {
    const key = `${d.id}:${part}`;
    const p = st.schPos[key] ?? (typeof slot === 'string' ? take(slot) : slot);
    if (st.schPos[key] && typeof slot === 'string') take(slot);
    out.push({ key, dev: d, part, x: p.x, y: p.y });
  };
  for (const d of st.devs) {
    if (isJumper(d.type)) continue; // drawn as a bridge between its terminals' symbols
    if (d.fixed) add(d, 'sym', layout.fixed[d.id] ?? { x: 500, y: 40 });
    else if (isTerminal(d.type)) add(d, 'sym', layout.slots[d.type] ? d.type : 'overflow');
    else if (d.type === 'km') {
      add(d, 'main', 'km:main');
      add(d, 'coil', 'km:coil');
      add(d, 'aux', 'km:aux');
      add(d, 'aux2', 'km:aux2');
    } else if (d.type === 'relay' || d.type === 'relay24') {
      add(d, 'coil', 'relay:coil');
      add(d, 'con', 'relay:con');
    } else if (d.type === 'olr') {
      add(d, 'main', 'olr:main');
      add(d, 'nc', 'olr:nc');
      add(d, 'no', 'olr:no');
    } else if (d.type === 'tmr') {
      add(d, 'coil', 'tmr:coil');
      add(d, 'con', 'tmr:con');
    } else if (d.type === 'srel') {
      add(d, 'pwr', 'srel:pwr');
      add(d, 'in', 'srel:in');
      add(d, 'c1', 'srel:out');
      add(d, 'c2', 'srel:out');
      add(d, 'c3', 'srel:out');
    } else if (d.type === 'patron') {
      add(d, 'pwr', 'patron:pwr');
      add(d, 'in', 'patron:in');
      add(d, 'out', 'patron:out');
      // Its analog terminals only where there is something for them.
      if (layout.slots['patron:ana'] || st.wires.some((w) => [w.a, w.b].some((k) => /\.(AO|AI|AGND)$/.test(k) && k.startsWith(`${d.id}.`)))) add(d, 'ana', 'patron:ana');
    } else add(d, 'sym', d.type === 'sel' || d.type === 'start' ? 'sw' : d.type === 'lampRed' ? 'lamp' : d.type);
  }
  return out;
}

/** The contact mirror beside a coil, right-aligned so it ends before the coil. */
const xrefs = (x: number, y: number, list: string[]): string => list.map((r, i) => `<text x="${x - 14}" y="${y + 14 + i * 8}" class="xref" text-anchor="end">${r}</text>`).join('');

/** The leftmost terminal of a strip. */
const st0 = (layout: SchLayout, strip: string): string => Object.entries(layout.fixed).filter(([id]) => id.startsWith(strip)).sort((a, b) => a[1].x - b[1].x)[0]?.[0] ?? '';

/** Each piece's symbol, and where its terminals are. */
function drawPiece(pc: Piece, layout: SchLayout, pins: Record<string, SchPin>, refs: Record<string, string[]>): string {
  const { dev: d, x, y } = pc;
  const P = (term: string, px: number, py: number, dir: -1 | 1): void => void (pins[`${d.id}.${term}`] = { x: px, y: py, dir });
  const nm = (nx: number, ny: number): string => T(nx, ny, d.name, 'nm');
  if (pc.part === 'sym' && isTerminal(d.type)) {
    const f = d.fixed ? layout.fixed[d.id] : null;
    const dir = f?.dir ?? 1;
    P('t', x, y, d.fixed ? dir : -1);
    P('b', x, y, dir);
    if (isQuad(d.type)) {
      P('t2', x, y, d.fixed ? dir : -1);
      P('b2', x, y, dir);
    }
    const dense = d.fixed && layout.dense === d.name;
    let s = sTerm(x, y, dense ? d.label ?? '' : devName(d));
    if (dense && d.id === st0(layout, d.name)) s += T(x - 20, y + 3, d.name, 'nm');
    // A PE block clamps onto its rail: the protective earth symbol beside it says so.
    if (isPE(d.type)) s += `<g><title>${t('Joined to the DIN rail it sits on', 'Spojená s DIN lištou, na které sedí')}</title>${L(x - 3.4, y, x - 9, y)}${L(x - 9, y - 4.5, x - 9, y + 4.5)}${L(x - 11.5, y - 3, x - 11.5, y + 3)}${L(x - 14, y - 1.5, x - 14, y + 1.5)}</g>`;
    // The feed comes in from outside: a stub away from where the wires go.
    if (d.fixed && d.ext === 'top' && d.src && d.src !== 'P24' && d.src !== 'M0') {
      s += dir > 0 ? L(x, y - 3.4, x, y - 22) : L(x - 3.4, y, x - 38, y) + T(x - 50, y + 3, d.label ?? '', 'tl');
    }
    return s;
  }
  switch (d.type) {
    case 'mcb3':
    case 'mcb3n':
    case 'mpcb': {
      const p = PARTS[d.type];
      let s = '';
      [0, 40, 80].forEach((dx, i) => {
        s += sNO(x + dx, y, { cross: true, n: [p.top[i], p.bot[i]], closed: Boolean(d.st.on) });
        P(p.top[i], x + dx, y - 20, -1);
        P(p.bot[i], x + dx, y + 20, 1);
      });
      // A motor breaker: its thermal trip (the bent-line box) set on the dial, and its magnetic trip.
      if (p.adjust) {
        return s + L(x - 4, y, x + 76, y, DASH) + nm(x - 40, y + 3) + T(x - 40, y + 13, `${d.set ?? p.rating} A`, 'tn')
          + `<rect x="${x + 88}" y="${y - 7}" width="14" height="14"/><path d="M${x + 90} ${y + 3}h3v-6h4v6h3" fill="none"/>` + L(x + 80, y, x + 88, y, DASH);
      }
      return s + L(x - 4, y, x + 76, y, DASH) + nm(x - 40, y + 3) + T(x - 40, y + 13, `${p.curve}${p.rating}`, 'tn') + T(x - 40, y + 23, `${p.icn} kA`, 'tn');
    }
    case 'rcd': {
      // Two poles, and the summation transformer that compares L with N.
      let s = '';
      [0, 40].forEach((dx, i) => {
        const [a, b] = [['1', '3'][i], ['2', '4'][i]];
        s += sNO(x + dx, y, { n: [termLabel('rcd', a), termLabel('rcd', b)], closed: Boolean(d.st.on) });
        P(a, x + dx, y - 20, -1);
        P(b, x + dx, y + 20, 1);
      });
      return s + `<ellipse cx="${x + 20}" cy="${y + 13}" rx="28" ry="4" fill="none"/>` + L(x - 4, y, x + 36, y, DASH) + L(x + 48, y + 13, x + 58, y + 13) + `<rect x="${x + 58}" y="${y + 6}" width="12" height="14"/>` + T(x + 60, y + 16, 'I∆', 'tn')
        + nm(x - 40, y + 3) + T(x - 40, y + 13, '30 mA', 'tn');
    }
    case 'mcb1':
    case 'mcb1c':
    case 'mcb1d':
      P('1', x, y - 20, -1);
      P('2', x, y + 20, 1);
      return sNO(x, y, { cross: true, n: ['1', '2'], closed: Boolean(d.st.on) }) + nm(x - 36, y + 3) + T(x - 36, y + 13, `${PARTS[d.type].curve}${PARTS[d.type].rating}`, 'tn');
    case 'km': {
      if (pc.part === 'main') {
        let s = '';
        [0, 40, 80].forEach((dx, i) => {
          const [a, b] = [['1', '3', '5'][i], ['2', '4', '6'][i]];
          s += sNO(x + dx, y, { km: true, n: [a, b], closed: Boolean(d.st.coil || d.st.weld) });
          P(a, x + dx, y - 20, -1);
          P(b, x + dx, y + 20, 1);
        });
        return s + L(x - 4, y, x + 76, y, DASH) + nm(x - 40, y + 3);
      }
      if (pc.part === 'aux') {
        P('13', x, y - 20, -1);
        P('14', x, y + 20, 1);
        return sNO(x, y, { n: ['13', '14'], closed: Boolean(d.st.coil) }) + nm(x + 10, y + 3);
      }
      if (pc.part === 'aux2') {
        P('21', x, y - 20, -1);
        P('22', x, y + 20, 1);
        return sNCplain(x, y, ['21', '22'], Boolean(d.st.coil || d.st.weld)) + nm(x + 12, y + 3);
      }
      P('A1', x, y - 20, -1);
      P('A2', x, y + 20, 1);
      // The contact mirror under the coil: where this contactor's contacts are on the sheet.
      const list = refs[d.id] ?? [];
      return sCoil(x, y, Boolean(d.st.coil)) + nm(x - 38, y + 3) + xrefs(x, y, list);
    }
    case 'relay':
    case 'relay24': {
      if (pc.part === 'coil') {
        P('A1', x, y - 20, -1);
        P('A2', x, y + 20, 1);
        return sCoil(x, y, Boolean(d.st.coil)) + nm(x - 36, y + 3) + xrefs(x, y, refs[d.id] ?? []);
      }
      P('11', x, y - 20, -1);
      P('12', x - 8, y + 20, 1);
      P('14', x + 8, y + 20, 1);
      // The change-over blade: on 12 at rest, over on 14 while the coil pulls.
      return L(x, y - 20, x, y - 6) + (d.st.coil ? L(x, y - 6, x + 7, y + 6, MOVED) : L(x, y - 6, x - 7, y + 8)) + L(x - 8, y + 20, x - 8, y + 8) + L(x + 8, y + 20, x + 8, y + 6) + L(x + 8, y + 6, x + 3, y + 6)
        + T(x + 4, y - 13, '11', 'tn') + T(x - 18, y + 19, '12', 'tn') + T(x + 11, y + 19, '14', 'tn') + nm(x - 36, y + 3);
    }
    case 'sel':
    case 'start':
      P('13', x, y - 20, -1);
      P('14', x, y + 20, 1);
      return sNO(x, y, { btn: d.type === 'start', sel: d.type === 'sel', n: ['13', '14'], closed: Boolean(d.type === 'sel' ? d.st.on : d.st.pressed) }) + nm(x - 46, y + 3);
    case 'stop':
      P('11', x, y - 20, -1);
      P('12', x, y + 20, 1);
      return sNC(x, y, ['11', '12'], Boolean(d.st.pressed)) + nm(x - 46, y + 3);
    case 'patron': {
      // A PLC is drawn in pieces, each where its circuit is: supply, inputs, outputs.
      const box = (n: number, title: string): string => `<rect x="${x - 13}" y="${y - 12}" width="${(n - 1) * 26 + 26}" height="24" class="${d.st.lit ? 'on' : ''}"/>` + T(x - 9, y + 9, title, 'tn') + nm(x - 36, y + 3);
      const pin = (term: string, i: number, side: -1 | 1): string => {
        P(term, x + i * 26, y + side * 20, side);
        return L(x + i * 26, y + side * 12, x + i * 26, y + side * 20) + T(x + i * 26 + 2, y + side * 15 + 3, termLabel('patron', term), 'tn');
      };
      if (pc.part === 'pwr') return box(1, '24 V') + pin('P24', 0, -1) + pin('GND', 0, 1);
      if (pc.part === 'in') return box(4, 'DI') + [1, 2, 3, 4].map((i) => pin(`DI${i}`, i - 1, -1)).join('') + pin('DIGND', 0, 1);
      if (pc.part === 'ana') return box(2, '0–10 V') + pin('AI', 0, -1) + pin('AO', 1, -1) + pin('AGND', 0, 1);
      return box(5, 'DO · NPN') + pin('FBD', 0, -1) + [1, 2, 3, 4].map((i) => pin(`DO${i}`, i, -1)).join('') + pin('DOGND', 0, 1);
    }
    case 'olr': {
      if (pc.part === 'nc' || pc.part === 'no') {
        const [a, b] = pc.part === 'nc' ? ['95', '96'] : ['97', '98'];
        P(a, x, y - 20, -1);
        P(b, x, y + 20, 1);
        return (pc.part === 'nc' ? sNCplain(x, y, [a, b], Boolean(d.st.tripped)) : sNO(x, y, { n: [a, b], closed: Boolean(d.st.tripped) })) + nm(x + 14, y + 3);
      }
      // The heaters: three bent lines in one box, always in the circuit.
      let s = `<rect x="${x - 12}" y="${y - 9}" width="104" height="18" class="${d.st.tripped ? 'on' : ''}"/>`;
      [0, 40, 80].forEach((dx, i) => {
        const [a, b] = [['1', '3', '5'][i], ['2', '4', '6'][i]];
        P(a, x + dx, y - 20, -1);
        P(b, x + dx, y + 20, 1);
        s += `<path d="M${x + dx} ${y - 20}v15h6v10h-6v15" fill="none"/>` + T(x + dx + 4, y - 13, a, 'tn') + T(x + dx + 4, y + 19, b, 'tn');
      });
      return s + nm(x - 42, y + 3) + T(x - 42, y + 13, `${d.set ?? PARTS.olr.rating} A`, 'tn');
    }
    case 'tmr': {
      if (pc.part === 'coil') {
        P('A1', x, y - 20, -1);
        P('A2', x, y + 20, 1);
        return sCoil(x, y, Boolean(d.st.coil)) + L(x - 10, y - 7, x + 10, y + 7) + nm(x - 38, y + 3) + T(x - 38, y + 13, '5 s', 'tn');
      }
      P('17', x, y - 20, -1);
      P('18', x - 16, y + 20, 1);
      P('28', x + 16, y + 20, 1);
      const leg = (dx: number, on: boolean): string => L(x, y - 12, x + dx, y - 12) + L(x + dx, y - 12, x + dx, y - 6) + (on ? L(x + dx, y + 8, x + dx - 1, y - 6, MOVED) : L(x + dx, y + 8, x + dx - 7, y - 6)) + L(x + dx, y + 8, x + dx, y + 20);
      return L(x, y - 20, x, y - 12) + leg(-16, d.st.step === 1) + leg(16, d.st.step === 3) + T(x + 4, y - 14, '17', 'tn') + T(x - 30, y + 19, '18 Y', 'tn') + T(x + 19, y + 19, '28 Δ', 'tn') + nm(x - 50, y + 3);
    }
    case 'srel': {
      const pin = (term: string, px: number, side: -1 | 1, h: number): string => {
        P(term, px, y + side * 20, side);
        return L(px, y + side * h, px, y + side * 20) + T(px + 2, y + side * 15 + 3, term, 'tn');
      };
      if (pc.part === 'pwr') return `<rect x="${x - 13}" y="${y - 12}" width="26" height="24" class="${d.st.lit ? 'on' : ''}"/>` + T(x - 9, y + 4, '24 V', 'tn') + nm(x - 36, y + 3) + pin('A1', x, -1, 12) + pin('A2', x, 1, 12);
      if (pc.part === 'in') {
        // Each loop over its own way back: S11 above S12, S21 above S22, the start loop hangs below, from Y1 to Y2.
        return `<rect x="${x - 14}" y="${y - 12}" width="122" height="24" class="${d.st.coil ? 'on' : ''}"/>` + T(x - 10, y + 4, t('channel 1', 'kanál 1'), 'tn') + T(x + 27, y + 4, t('channel 2', 'kanál 2'), 'tn') + T(x + 76, y + 4, 'start', 'tn') + nm(x - 38, y + 3)
          + pin('S11', x, -1, 12) + pin('S12', x, 1, 12) + pin('S21', x + 40, -1, 12) + pin('S22', x + 40, 1, 12) + pin('Y1', x + 68, 1, 12) + pin('Y2', x + 102, 1, 12);
      }
      const k = pc.part.slice(1);
      P(`${k}3`, x, y - 20, -1);
      P(`${k}4`, x, y + 20, 1);
      return sNO(x, y, { n: [`${k}3`, `${k}4`], closed: Boolean(d.st.coil) }) + nm(x + 10, y + 3);
    }
    case 'psu':
      P('L', x - 12, y - 20, -1);
      P('N', x + 12, y - 20, -1);
      P('+', x - 12, y + 20, 1);
      P('-', x + 12, y + 20, 1);
      // EN 60617: a box with a diagonal, AC in on top, DC out below.
      return L(x - 12, y - 20, x - 12, y - 13) + L(x + 12, y - 20, x + 12, y - 13) + L(x - 12, y + 13, x - 12, y + 20) + L(x + 12, y + 13, x + 12, y + 20)
        + `<rect x="${x - 25}" y="${y - 13}" width="50" height="26" class="${d.st.lit ? 'on' : ''}"/>` + L(x - 25, y + 13, x + 25, y - 13)
        + T(x - 20, y - 2, '~', 'tn') + T(x + 10, y + 10, '=', 'tn') + T(x - 22, y - 15, 'L', 'tn') + T(x + 15, y - 15, 'N', 'tn') + T(x - 22, y + 21, '+', 'tn') + T(x + 15, y + 21, '−', 'tn')
        + nm(x - 54, y + 3) + T(x - 54, y + 13, '24 V', 'tn');
    case 'esw':
      // A box with its two supply inputs; the network cables are not part of a circuit diagram.
      return [['V1+', -36], ['V1-', -12], ['V2+', 12], ['V2-', 36]].map(([k, dx]) => {
        const px = x + (dx as number);
        P(k as string, px, y - 20, -1);
        return L(px, y - 20, px, y - 11) + T(px + 2, y - 13, (k as string).replace('-', '−'), 'tn');
      }).join('') + `<rect x="${x - 46}" y="${y - 11}" width="92" height="24" class="${d.st.lit ? 'on' : ''}"/>` + T(x - 46, y + 23, 'Ethernet · PoE', 'tn') + nm(x - 70, y + 3);
    case 'lamp':
    case 'lampRed':
      P('X1', x, y - 20, -1);
      P('X2', x, y + 20, 1);
      return sLamp(x, y, Boolean(d.st.lit)) + nm(x + 12, y + 3);
    default:
      return '';
  }
}

/** A wire's lines on the sheet: straight when it can, else one bend (moved by the player if they did). */
export function schRoute(a: SchPin, b: SchPin, bend?: Wire['sch']): Pt[] {
  let pts: Pt[];
  if (a.h || b.h) {
    // A turned symbol: out of each pin a short stub its own way, then one corner between the stubs.
    const stub = (p: SchPin): Pt => (p.h ? { x: p.x + p.dir * 10, y: p.y } : { x: p.x, y: p.y + p.dir * 10 });
    const sa = stub(a);
    const sb = stub(b);
    let mid: Pt[];
    if (bend?.bx !== undefined) mid = [{ x: bend.bx, y: sa.y }, { x: bend.bx, y: sb.y }];
    else if (bend?.by !== undefined) mid = [{ x: sa.x, y: bend.by }, { x: sb.x, y: bend.by }];
    else mid = a.h ? [{ x: sb.x, y: sa.y }] : [{ x: sa.x, y: sb.y }];
    pts = [a, sa, ...mid, sb, b];
  } else if (bend?.bx !== undefined) {
    const ya = a.y + a.dir * 10;
    const yb = b.y + b.dir * 10;
    pts = [a, { x: a.x, y: ya }, { x: bend.bx, y: ya }, { x: bend.bx, y: yb }, { x: b.x, y: yb }, b];
  } else if (bend?.by !== undefined) pts = [a, { x: a.x, y: bend.by }, { x: b.x, y: bend.by }, b];
  else if (Math.abs(a.x - b.x) < 0.5 || (Math.abs(a.y - b.y) < 0.5 && a.dir !== b.dir)) pts = [a, b];
  else {
    let by: number;
    if (a.dir < 0 && b.dir < 0) by = Math.min(a.y, b.y) - 12;
    else if (a.dir > 0 && b.dir > 0) by = Math.max(a.y, b.y) + 12;
    else {
      const lo = a.dir > 0 ? a : b;
      const hi = a.dir > 0 ? b : a;
      by = hi.y > lo.y ? (lo.y + hi.y) / 2 : lo.y + 12;
    }
    pts = [a, { x: a.x, y: by }, { x: b.x, y: by }, b];
  }
  // Drop points that add nothing (zero-length or straight on).
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const q = out[out.length - 1];
    if (Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01) continue;
    const r = out[out.length - 2];
    if (r && ((Math.abs(r.x - q.x) < 0.01 && Math.abs(q.x - p.x) < 0.01) || (Math.abs(r.y - q.y) < 0.01 && Math.abs(q.y - p.y) < 0.01))) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

const pathD = (pts: Pt[]): string => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

function frame(title: string): string {
  const { x, y, w, h } = SHEET;
  let s = `<rect class="frame" x="${x}" y="${y}" width="${w}" height="${h}"/><line class="frame" x1="${x}" y1="${y + BAND}" x2="${x + w}" y2="${y + BAND}"/><line class="frame" x1="${x + BAND}" y1="${y}" x2="${x + BAND}" y2="${y + h}"/>`;
  for (let i = 0; i < COLS; i++) {
    const cx = x + BAND + COL_W * i;
    s += `<text class="ruler" x="${cx + COL_W / 2}" y="${y + 9.5}" text-anchor="middle">${String.fromCharCode(65 + i)}</text>`;
    if (i) s += `<line class="frame" x1="${cx}" y1="${y}" x2="${cx}" y2="${y + BAND}"/>`;
  }
  for (let i = 0; i < ROWS; i++) {
    const cy = y + BAND + ROW_H * i;
    s += `<text class="ruler" x="${x + BAND / 2}" y="${cy + ROW_H / 2 + 3}" text-anchor="middle">${i + 1}</text>`;
    if (i) s += `<line class="frame" x1="${x}" y1="${cy}" x2="${x + BAND}" y2="${cy}"/>`;
  }
  const tx = x + w - 150;
  const ty = y + h - 34;
  s += `<rect class="frame" x="${tx}" y="${ty}" width="150" height="34"/><text x="${tx + 6}" y="${ty + 13}" class="tb">${title}</text><text x="${tx + 6}" y="${ty + 26}" class="tb">${t('sheet 1/1 · power | control', 'list 1/1 · silová | ovládací část')}</text>`;
  return s;
}

/** A machine for the PLC: its contacts and loads hang on one +24 V line inside its box, each over its own terminal. */
function machineBox(st: CabinetState, l: LoadDef, layout: SchLayout, g: SchLayout['loads'][string]): string {
  const { x, y, w, h } = g.box;
  const io = l.io!;
  const at = (pin: string): number => layout.fixed[pin.split('.')[0]]?.x ?? x;
  const bus = y + 26;
  const end = y + h;
  const cy = (bus + end) / 2 + 2;
  const top = [...io.di, ...io.out].map((k) => at(k.pin));
  let s = `<g class="sch-load">${g.lines.map((pts) => `<path d="${pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join(' ')}"/>`).join('')}`
    + `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="load-box" stroke-dasharray="4 3"/>` + T(x + 6, y + 12, l.name, 'tl') + T(x + 6, y + 21, '+24 V', 'tn')
    + L(at(io.plus), bus, Math.max(at(io.plus), ...top), bus) + L(at(io.plus), bus, at(io.plus), end);
  for (const c of io.di) {
    const cx = at(c.pin);
    s += L(cx, bus, cx, cy - 20) + sNO(cx, cy, { closed: Boolean(st.inputs[contactKey(c.n)]) }) + L(cx, cy + 20, cx, end) + T(cx + 3, bus + 10, c.sym, 'tn');
  }
  for (const o of io.out) {
    const cx = at(o.pin);
    s += L(cx, bus, cx, cy - 7) + `<rect x="${cx - 8}" y="${cy - 7}" width="16" height="14" class="${st.out[outKey(l, o.n)] === 'on' ? 'on' : ''}"/>` + L(cx, cy + 7, cx, end) + T(cx + 3, bus + 10, o.sym, 'tn');
  }
  for (const a of [io.ai, io.ao]) {
    if (!a) continue;
    const cx = at(a.pin);
    s += `<circle cx="${cx}" cy="${cy}" r="9"/>` + T(cx - 4, cy + 3, 'U', 'tl') + L(cx, cy + 9, cx, end) + T(cx - 8, cy - 13, a.sym, 'tn');
  }
  if (io.zero) s += L(at(io.zero), end - 14, at(io.zero), end) + L(at(io.zero) - 7, end - 14, at(io.zero) + 7, end - 14);
  return `${s}</g>`;
}

/** A switch or a sensor outside. A contact stands between its two lines (the first point of lines 2i and 2i + 1), a sensor is a box on three. */
function outside(st: CabinetState, l: LoadDef, g: SchLayout['loads'][string]): string {
  const { x, y, w, h } = g.box;
  const line = (pts: [number, number][]): string => `<path d="${pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join(' ')}"/>`;
  let s = `<g class="sch-load">${g.lines.map(line).join('')}<rect x="${x}" y="${y}" width="${w}" height="${h}" class="load-box ${st.out[l.id] === 'on' ? 'hot' : ''}" stroke-dasharray="4 3"/>`;
  if (l.kind === 'sensor') {
    const xs = g.lines.map((p) => p[p.length - 1][0]);
    const cy = y + h / 2 - 5;
    s += `<rect x="${xs[0] - 8}" y="${cy - 9}" width="${xs[xs.length - 1] - xs[0] + 16}" height="18" class="${st.out[l.id] === 'on' ? 'on' : ''}"/>` + xs.map((px, i) => L(px, y, px, cy - 9) + T(px + 2, y + 9, ['+', '−', l.npn ? 'NPN' : 'PNP'][i], 'tn')).join('')
      + T(xs[0] - 3, cy + 4, l.look === 'ind' ? '◇ Fe' : l.look === 'cap' ? '◇ C' : '⇄', 'tl');
  } else {
    l.contacts?.forEach((c, i) => {
      const [p, q] = [g.lines[2 * i], g.lines[2 * i + 1]].map((pts) => pts[pts.length - 1][0]);
      const worked = Boolean(l.input && st.inputs[l.input]);
      const shut = contactShut(st, l, i);
      const cy = y + h / 2 - 4;
      // Lying down: from the left line across the blade to the right line.
      s += L(p, y, p, cy) + L(p, cy, p + 6, cy) + L(q - 6, cy, q, cy) + L(q, cy, q, y) + (shut ? L(p + 6, cy, q - 6, cy - (c.nc ? 2 : 1), worked === Boolean(c.nc) ? MOVED : '') : L(p + 6, cy, q - 7, cy - 8, worked === Boolean(c.nc) ? MOVED : '')) + (c.nc ? L(q - 6, cy, q - 6, cy - 5) : '')
        + T(p - 2, y - 3, c.n[0], 'tn') + T(q - 2, y - 3, c.n[1], 'tn');
    });
  }
  return `${s}<text x="${x + 4}" y="${y + h - 4}" class="tn">${l.name} · ${l.desc}</text></g>`;
}

/** The loads outside, as dashed boxes with their symbol inside. */
function loads(st: CabinetState, layout: SchLayout): string {
  let s = '';
  for (const l of st.setup.loads) {
    const g = layout.loads[l.id];
    if (!g) continue;
    const { x, y, w, h } = g.box;
    if (l.kind === 'contact' || l.kind === 'sensor') {
      s += outside(st, l, g);
      continue;
    }
    if (l.io) {
      s += machineBox(st, l, layout, g);
      continue;
    }
    const on = l.kind === 'float' ? Boolean(l.input && st.inputs[l.input]) : ['on', 'rev', 'star'].includes(st.out[l.id]) && !(l.kind === 'led24' && st.out[l.id] === 'rev');
    const cls = on ? 'hot' : st.out[l.id] === 'part' ? 'warm' : '';
    s += `<g class="sch-load">${g.lines.map((pts) => `<path d="${pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px} ${py}`).join(' ')}"/>`).join('')}`;
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="load-box ${cls}" stroke-dasharray="4 3"/>`;
    const cx = x + w / 2;
    const cy = y + h / 2 - 4;
    if (l.kind === 'heater3') s += [0, 1, 2].map((i) => `<rect x="${cx - 26 + i * 22}" y="${cy - 9}" width="8" height="18"/>`).join('');
    else if (l.kind === 'heater1') s += `<rect x="${cx - 4}" y="${cy - 9}" width="8" height="18"/>`;
    else if (l.kind === 'xfmr') s += `<circle cx="${cx}" cy="${cy - 6}" r="8"/><circle cx="${cx}" cy="${cy + 6}" r="8"/>`;
    else if (l.kind === 'pump1' || l.kind === 'motor3' || l.kind === 'motor6') s += `<circle cx="${cx}" cy="${cy}" r="9"/>` + T(cx - 4, cy + 3, 'M', 'tl') + T(cx + 11, cy + 3, l.kind === 'pump1' ? '1~' : '3~', 'tn');
    else if (l.kind === 'coil') s += `<rect x="${cx - 9}" y="${cy - 6}" width="18" height="12"/>`;
    else if (l.kind === 'led24') s += `<circle cx="${cx}" cy="${cy}" r="9"/>` + L(cx - 6.4, cy - 6.4, cx + 6.4, cy + 6.4) + L(cx - 6.4, cy + 6.4, cx + 6.4, cy - 6.4);
    else s += on ? L(cx, cy - 20, cx, cy + 20) + L(cx - 3, cy - 8, cx + 3, cy - 8) : sNO(cx, cy, {});
    s += `<text x="${x + 4}" y="${y + h - 4}" class="tn">${l.name} · ${l.desc}</text></g>`;
  }
  return s;
}

export interface SchDraw {
  svg: string;
  pieces: Piece[];
  /** Each wire's points, for dragging its segments. */
  routes: Record<string, Pt[]>;
}

export function drawSchematic(st: CabinetState, layout: SchLayout, sim: SimResult, sel: { wire: string | null; dev: string | null }): SchDraw {
  const pcs = pieces(st, layout);
  // Cross references first: where each contactor's and relay's contacts sit.
  const refs: Record<string, string[]> = {};
  for (const pc of pcs) {
    if (pc.dev.type === 'km' && pc.part === 'main') (refs[pc.dev.id] ??= []).push(`1-2 3-4 5-6 ▸ ${sheetRef(pc.x + 40, pc.y)}`);
    if (pc.dev.type === 'km' && pc.part === 'aux') (refs[pc.dev.id] ??= []).push(`13-14 ▸ ${sheetRef(pc.x, pc.y)}`);
    if (pc.dev.type === 'km' && pc.part === 'aux2') (refs[pc.dev.id] ??= []).push(`21-22 ▸ ${sheetRef(pc.x, pc.y)}`);
    if (pc.dev.type === 'tmr' && pc.part === 'con') (refs[pc.dev.id] ??= []).push(`17-18-28 ▸ ${sheetRef(pc.x, pc.y)}`);
    if ((pc.dev.type === 'relay' || pc.dev.type === 'relay24') && pc.part === 'con') (refs[pc.dev.id] ??= []).push(`11-12-14 ▸ ${sheetRef(pc.x, pc.y)}`);
  }
  const pins: Record<string, SchPin> = {};
  let syms = '';
  for (const pc of pcs) {
    const own: Record<string, SchPin> = {};
    let body = `<rect class="hit" x="${pc.x - 26}" y="${pc.y - 22}" width="${pc.dev.type === 'mcb3' || pc.part === 'main' || (pc.dev.type === 'srel' && pc.part === 'in') || (pc.dev.type === 'patron' && pc.part !== 'pwr') ? 132 : 52}" height="44"/>` + drawPiece(pc, layout, own, layout.noRefs ? {} : refs);
    const q = pc.dev.fixed ? 0 : (((st.schRot?.[pc.key] ?? 0) % 4) + 4) % 4;
    for (const k in own) pins[k] = q ? turnPin(own[k], pc.x, pc.y, q) : own[k];
    if (q) {
      // Turned with the symbol, but every text stays upright where it landed.
      const deg = q * 90;
      body = `<g transform="rotate(${deg} ${pc.x} ${pc.y})">${body.replace(/<text x="([-\d.]+)" y="([-\d.]+)"/g, (_m, tx: string, ty: string) => `<text x="${tx}" y="${ty}" transform="rotate(${-deg} ${tx} ${ty})"`)}</g>`;
    }
    syms += `<g class="sch-piece${sel.dev === pc.dev.id ? ' selected' : ''}" data-piece="${pc.key}" data-dev="${pc.dev.id}">${body}</g>`;
  }
  const routes: Record<string, Pt[]> = {};
  let wires = '';
  for (const w of st.wires) {
    const a = pins[w.a];
    const b = pins[w.b];
    if (!a || !b) continue;
    const pts = schRoute(a, b, w.sch);
    routes[w.id] = pts;
    const live = sim.live.has(sim.uf.f(w.a));
    let segs = '';
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      const dir = Math.abs(p.x - q.x) < 0.01 ? 'v' : 'h';
      segs += `<line class="seg ${dir}" data-seg="${dir}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"/>`;
    }
    let best = 0;
    let bi = 1;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (l > best) {
        best = l;
        bi = i;
      }
    }
    const p = pts[bi - 1];
    const q = pts[bi];
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    const label = Math.abs(p.x - q.x) < 0.01 ? T(mx + 3, my + 3, pad(w.num), 'wn') : T(mx - 5, my - 3, pad(w.num), 'wn');
    wires += `<g class="sch-wire${live ? ' live' : ''}${sel.wire === w.id ? ' selected' : ''}" data-wire="${w.id}"><path class="ln" d="${pathD(pts)}"/>${segs}${label}`
      + [a, b].map((e) => `<circle class="dot" cx="${e.x}" cy="${e.y}" r="1.6"/>`).join('') + '</g>';
  }
  // Comb bridges: a heavy line from terminal to terminal (EN 60617 draws a bridge as a plain connection).
  let bridges = '';
  for (const j of st.devs) {
    if (!isJumper(j.type)) continue;
    const ps = bridged(st, j).map((d) => pins[`${d.id}.t`]).filter(Boolean);
    const live = ps.length > 0 && sim.live.has(sim.uf.f(`${bridged(st, j)[0].id}.t`));
    // Just under the terminal circles, clear of their names: a stub down from each, one line along.
    let d = '';
    for (let i = 1; i < ps.length; i++) {
      const a = ps[i - 1];
      const b = ps[i];
      const y = Math.max(a.y, b.y) + 9;
      d += `M${a.x} ${a.y + 3.4}V${y}H${b.x}V${b.y + 3.4}`;
    }
    if (d) bridges += `<g class="sch-bridge${live ? ' live' : ''}${sel.dev === j.id ? ' selected' : ''}" data-dev="${j.id}"><title>${devName(j)}</title><path d="${d}"/></g>`;
  }
  const head = `<text x="24" y="31" class="tb">${st.setup.feedText}</text>`;
  return { svg: frame(layout.title) + head + loads(st, layout) + wires + bridges + syms, pieces: pcs, routes };
}
