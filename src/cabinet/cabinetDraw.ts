/**
 * Draws the cabinet: mounting plate, DIN rails, wire ducts, the parts, wires with ferrules and
 * numbered heat-shrink markers, and the cables that come in and go out through cable glands.
 * Markup strings, put into the cabinet's <svg> by the screen.
 */

import { t } from '../i18n';
import { COLOR, PARTS, clampRange, isJumper, isQuad, size, termLabel, type PartType } from './parts';
import { earthedRails, runs } from './sim';
import { RAIL_MM, TERM_W, contactShut, devName, devW, type CabinetState, type Core, type Device, type LoadDef, type StripDef, type Wire } from './model';

export const SC = 2.6; // px per mm
export const RX0 = 82;
const RAIL_Y = [175, 375, 575];
const DUCT_Y = [72, 275, 475, 672];
const DH = 50;
const SIDE_X = 42;
const TY = 40;
/** A 4-conductor block's clamps: how far from the rail (outer, inner) and off its middle line. */
const QUAD_OUT = 50;
const QUAD_IN = 36;
const QUAD_DX = 4.2;
export const WALL_TOP = 12;
/** The rails and ducts of the cabinet on screen (one, two or three rows: see useRails). */
export let RAILS = RAIL_Y;
export let DUCTS = DUCT_Y;
/** Bottom of the mounting plate. */
export let WALL_BOT = 720;
/** World rectangle to fit the view to. */
export let BOUNDS = { x: -10, y: -90, w: 700, h: 960 };

/** Sizes the cabinet for n rails: a first challenge gets a small one-row cabinet. */
export function useRails(n: number, machine = false, more = 0): void {
  RAILS = RAIL_Y.slice(0, n);
  DUCTS = DUCT_Y.slice(0, n + 1);
  WALL_BOT = DUCTS[n] + 48;
  BOUNDS = { x: -10, y: -90, w: 700, h: WALL_BOT + (machine ? 376 : 240 + more) };
}
const lastDuct = (): number => DUCTS[DUCTS.length - 1];

export interface Pt {
  x: number;
  y: number;
}

export interface Term {
  d: Device;
  term: string;
  key: string;
  /** -1 on top of the part, 1 underneath. */
  side: -1 | 1;
  x: number;
  y: number;
}

/** A part being dragged: drawn at the pointer instead of on its rail. */
export interface Floating {
  id: string;
  x: number;
  y: number;
}

export function geom(d: Device, float?: Floating | null): { x0: number; y: number; w: number } {
  const w = devW(d) * SC;
  if (float && float.id === d.id) return { x0: float.x - w / 2, y: float.y, w };
  return { x0: RX0 + d.x * SC, y: RAILS[d.rail], w };
}

export function termsOf(d: Device, float?: Floating | null): Term[] {
  const p = PARTS[d.type];
  const g = geom(d, float);
  // Four clamps on a narrow block: at each end one further out, one further in, a little apart so both wires show.
  if (isQuad(d.type)) {
    const cx = g.x0 + g.w / 2;
    const at = (term: string, side: -1 | 1, inner: boolean): Term => ({ d, term, key: `${d.id}.${term}`, side, x: cx + (inner ? QUAD_DX : -QUAD_DX), y: g.y + side * (inner ? QUAD_IN : QUAD_OUT) });
    return [at('t', -1, false), at('t2', -1, true), at('b', 1, false), at('b2', 1, true)];
  }
  // Two rows at each end: the first half of the list further out, the second further in, half a step apart.
  if (p.rows) {
    const row = (list: string[], side: -1 | 1): Term[] => list.map((term, i) => {
      const n = list.length / 2;
      const inner = i >= n;
      return { d, term, key: `${d.id}.${term}`, side, x: g.x0 + (g.w * ((i % n) + (inner ? 0.72 : 0.28))) / n, y: g.y + side * (inner ? 30 : 50) };
    });
    return [...row(p.top, -1), ...row(p.bot, 1)];
  }
  return [
    ...p.top.map((term, i) => ({ d, term, key: `${d.id}.${term}`, side: -1 as const, x: g.x0 + (g.w * (i + 0.5)) / p.top.length, y: g.y - TY })),
    ...p.bot.map((term, i) => ({ d, term, key: `${d.id}.${term}`, side: 1 as const, x: g.x0 + (g.w * (i + 0.5)) / p.bot.length, y: g.y + TY })),
  ];
}

export function termMap(st: CabinetState, float?: Floating | null): Record<string, Term> {
  const m: Record<string, Term> = {};
  for (const d of st.devs) for (const tm of termsOf(d, float)) m[tm.key] = tm;
  return m;
}

const isExt = (tm: Term): boolean => (tm.d.ext === 'top' && tm.side < 0) || (tm.d.ext === 'bot' && tm.side > 0);

function ductOf(tm: { y: number; side: number }): number {
  if (tm.side < 0) {
    for (let i = DUCTS.length - 1; i >= 0; i--) if (DUCTS[i] < tm.y) return i;
    return 0;
  }
  for (let i = 0; i < DUCTS.length; i++) if (DUCTS[i] > tm.y) return i;
  return DUCTS.length - 1;
}

const lane = (num: number): number => ((num % 7) - 3) * 5;

/** A wire's way through the ducts: up or down into the nearest duct, along it, via the riser if needed. */
export function route(a: Term, b: Term, num: number): Pt[] {
  const off = lane(num);
  const da = ductOf(a);
  const db = ductOf(b);
  const ya = DUCTS[da] + off;
  const yb = DUCTS[db] + off;
  if (da === db) return [a, { x: a.x, y: ya }, { x: b.x, y: ya }, b];
  const sx = SIDE_X + off;
  return [a, { x: a.x, y: ya }, { x: sx, y: ya }, { x: sx, y: yb }, { x: b.x, y: yb }, b];
}

/** A polyline with bent corners, the way a real wire bends (radius grows with the cross-section). */
export function bentPath(pts: Pt[], radius: number): string {
  const f = (n: number): string => n.toFixed(1);
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1];
    const c = pts[i];
    const n = pts[i + 1];
    const l1 = Math.hypot(c.x - p.x, c.y - p.y);
    const l2 = Math.hypot(n.x - c.x, n.y - c.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    if (r < 0.5) {
      d += ` L${f(c.x)} ${f(c.y)}`;
      continue;
    }
    const a = { x: c.x - ((c.x - p.x) / l1) * r, y: c.y - ((c.y - p.y) / l1) * r };
    const b = { x: c.x + ((n.x - c.x) / l2) * r, y: c.y + ((n.y - c.y) / l2) * r };
    d += ` L${f(a.x)} ${f(a.y)} Q${f(c.x)} ${f(c.y)} ${f(b.x)} ${f(b.y)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${f(last.x)} ${f(last.y)}`;
}

export const wireW = (mm: number): number => 1.6 + Math.sqrt(mm) * 1.4;
const bend = (mm: number): number => 7 + mm * 2.2;
export const pad = (n: number): string => String(n).padStart(2, '0');

/* ------------------------------------------------------------- plate */

function plate(metal: boolean, earthed: boolean[]): string {
  let s = `<defs>
    <linearGradient id="cab-plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4d7d9"/><stop offset="1" stop-color="#bfc3c6"/></linearGradient>
    <linearGradient id="cab-rail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef0f1"/><stop offset=".5" stop-color="#b9bec2"/><stop offset="1" stop-color="#e3e6e8"/></linearGradient>
    <linearGradient id="cab-gland" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a3d40"/><stop offset=".45" stop-color="#6b7075"/><stop offset="1" stop-color="#2c2f32"/></linearGradient>
    <pattern id="cab-gy" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#2e9e3e"/><rect width="4" height="8" fill="#f2d21b"/></pattern>
    <filter id="cab-glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="4"/></filter>
    <radialGradient id="cab-knob" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#5b6066"/><stop offset=".55" stop-color="#2a2d30"/><stop offset="1" stop-color="#141617"/></radialGradient>
  </defs>`;
  // Metal: a steel enclosure and mounting plate. Plastic: a light grey moulded box, nothing joining the rails.
  s += `<rect x="-2" y="0" width="684" height="${WALL_BOT + 12}" rx="${metal ? 10 : 16}" fill="${metal ? '#6a6f74' : '#b9b8b2'}"/>`;
  s += `<rect x="12" y="${WALL_TOP}" width="656" height="${WALL_BOT - WALL_TOP}" rx="4" fill="${metal ? 'url(#cab-plate)' : '#e6e4de'}"/>`;
  s += `<text x="676" y="-8" font-size="10" text-anchor="end" fill="#cfd3d6">${metal ? t('Metal cabinet: every rail is PE through the mounting plate', 'Kovový rozvaděč: každá lišta je přes montážní desku PE') : t('Plastic enclosure: each rail on its own', 'Plastová rozvodnice: každá lišta sama za sebe')}</text>`;
  for (const [x, y] of [[24, 24], [656, 24], [24, WALL_BOT - 12], [656, WALL_BOT - 12]]) s += `<circle cx="${x}" cy="${y}" r="4" fill="#8d9296"/>`;
  for (const y of RAILS) {
    s += `<rect x="${RX0 - 8}" y="${y - 18}" width="${RAIL_MM * SC + 16}" height="36" fill="url(#cab-rail)" stroke="#8f959a" stroke-width=".8"/>`;
    for (let x = RX0; x < RX0 + RAIL_MM * SC; x += 26) s += `<rect x="${x}" y="${y - 3}" width="14" height="6" rx="3" fill="#8f959a"/>`;
  }
  // An earthed rail: a green-yellow end cap.
  RAILS.forEach((y, i) => {
    if (!earthed[i]) return;
    s += `<g><title>${t('This rail carries PE: a green-yellow block on it brings it, and it joins every PE block on it', 'Tato lišta vede PE: přivádí ho zelenožlutá svorka na ní a lišta spojí všechny svorky PE na ní')}</title><rect x="${RX0 - 8}" y="${y - 18}" width="7" height="36" fill="url(#cab-gy)" stroke="#5d6266" stroke-width=".6"/></g>`;
  });
  for (const y of DUCTS) s += `<rect x="20" y="${y - DH / 2}" width="642" height="${DH}" fill="#9fa5aa"/><rect x="22" y="${y - DH / 2 + 3}" width="638" height="${DH - 6}" fill="#8a9095"/>`;
  const top = DUCTS[0] - DH / 2;
  const hgt = lastDuct() - DUCTS[0] + DH;
  s += `<rect x="20" y="${top}" width="44" height="${hgt}" fill="#9fa5aa"/><rect x="23" y="${top}" width="38" height="${hgt}" fill="#8a9095"/>`;
  return s;
}

function ductFingers(): string {
  let s = '';
  for (const y of DUCTS) for (let x = 66; x < 660; x += 11) s += `<rect x="${x}" y="${y - DH / 2}" width="6" height="7" fill="#b3b8bc"/><rect x="${x}" y="${y + DH / 2 - 7}" width="6" height="7" fill="#b3b8bc"/>`;
  for (let y = DUCTS[0] - DH / 2; y < lastDuct() + DH / 2; y += 11) s += `<rect x="57" y="${y}" width="7" height="6" fill="#b3b8bc"/>`;
  return s;
}

/* ------------------------------------------------------------- parts */

function lockIcon(d: Device, g: { x0: number; y: number; w: number }): string {
  const x = g.x0 + g.w / 2;
  const y = g.y + 21;
  const c = d.locked ? '#2a2622' : '#9a9a9a';
  const shackle = d.locked ? `M${x - 3} ${y - 1}v-3a3 3 0 0 1 6 0v3` : `M${x - 3} ${y - 1}v-3a3 3 0 0 1 6 0v-1`;
  const title = d.locked ? t('Locked on the rail: tap to unlock', 'Zamčeno na liště: klepnutím odemkneš') : t('Loose: tap to lock it on the rail', 'Volně: klepnutím zamkneš na liště');
  return `<g data-lock="${d.id}"><title>${title}</title><rect x="${x - 7}" y="${y - 9}" width="14" height="15" fill="transparent"/><path d="${shackle}" fill="none" stroke="${c}" stroke-width="1.4"/><rect x="${x - 4.5}" y="${y - 1}" width="9" height="6" rx="1" fill="${c}"/></g>`;
}

function termNumbers(type: PartType, x0: number, y: number, w: number, fill: string, top = y - 27, bot = y + 33): string {
  const p = PARTS[type];
  return p.top.map((n, i) => `<text x="${x0 + (w * (i + 0.5)) / p.top.length}" y="${top}" font-size="6.5" text-anchor="middle" fill="${fill}">${termLabel(type, n)}</text>`).join('')
    + p.bot.map((n, i) => `<text x="${x0 + (w * (i + 0.5)) / p.bot.length}" y="${bot}" font-size="6.5" text-anchor="middle" fill="${fill}">${termLabel(type, n)}</text>`).join('');
}

/** Each rotary knob's last position, so a turn animates even though the whole cabinet is redrawn. */
const knobTurns = new Map<string, { on: boolean; from: number; t0: number }>();
const KNOB_MS = 300;

/**
 * Style of a knob turned to 0 (−45°) or I (+45°). Right after a turn it animates from where it was;
 * a redraw mid-turn picks the animation up where it is (a negative delay), so it never restarts.
 */
function knobStyle(id: string, on: boolean, cx: number, cy: number): string {
  const to = on ? 45 : -45;
  const now = typeof performance === 'undefined' ? 0 : performance.now();
  const k = knobTurns.get(id);
  if (!k) knobTurns.set(id, { on, from: to, t0: -Infinity });
  else if (k.on !== on) Object.assign(k, { on, from: -to, t0: now });
  const since = now - (knobTurns.get(id)!.t0);
  const origin = `transform-origin:${cx}px ${cy}px;`;
  if (since < KNOB_MS) return `${origin}--knob-from:${-to}deg;--knob-to:${to}deg;animation:cab-knob ${KNOB_MS}ms cubic-bezier(.3,1.5,.55,1) ${-since.toFixed(0)}ms both`;
  return `${origin}transform:rotate(${to}deg)`;
}

function partArt(d: Device, g: { x0: number; y: number; w: number }): string {
  const { x0, y, w } = g;
  const cx = x0 + w / 2;
  const st = d.st;
  const body = (fill: string, stroke = '#6d7378'): string => `<rect class="cab-outline" x="${x0 + 0.6}" y="${y - 52}" width="${w - 1.2}" height="104" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`;
  const tag = (txt: string, yy: number): string => `<rect x="${cx - Math.min(w / 2 - 3, 16)}" y="${yy - 7}" width="${Math.min(w - 6, 32)}" height="11" rx="1.5" fill="#fff" stroke="#bbb" stroke-width=".5"/><text x="${cx}" y="${yy + 1.5}" font-size="8" text-anchor="middle" class="cab-mono" fill="#222">${txt}</text>`;
  switch (d.type) {
    case 'jumper': {
      // WAGO 2004-4xx: a light-grey insulated comb, one leg pushed into each terminal block's jumper slot.
      const n = d.poles ?? 2;
      const pw = w / n;
      let s = `<rect class="cab-outline" x="${x0 + 1.5}" y="${y - 30}" width="${w - 3}" height="11" rx="2" fill="#dfe2e4" stroke="#7d8388" stroke-width=".9"/>`;
      for (let i = 0; i < n; i++) s += `<rect x="${x0 + pw * i + pw / 2 - 2.2}" y="${y - 27}" width="4.4" height="5" rx="1" fill="#9aa0a5"/>`;
      return s + `<rect x="${x0 + 3}" y="${y - 29}" width="${w - 6}" height="2" rx="1" fill="#fff" opacity=".7"/>`;
    }
    case 'term':
    case 'termN':
    case 'termPE':
    case 'term4':
    case 'termN4':
    case 'termPE4': {
      const fill = d.type.startsWith('termPE') ? 'url(#cab-gy)' : d.type.startsWith('termN') ? '#3f7fc4' : '#a9adb1';
      // The 4-conductor blocks are longer (79 mm).
      const half = isQuad(d.type) ? 62 : 52;
      return `<rect class="cab-outline" x="${x0 + 0.6}" y="${y - half}" width="${w - 1.2}" height="${half * 2}" rx="2.5" fill="${fill}" stroke="#5d6266" stroke-width="1"/>` + `<rect x="${x0 + 3}" y="${y - 14}" width="${w - 6}" height="26" rx="1" fill="#fff" stroke="#999" stroke-width=".4"/>`
        + `<text x="${cx}" y="${y - 1}" font-size="6.5" text-anchor="middle" font-weight="700" fill="#222" transform="rotate(-90 ${cx} ${y - 1})" dominant-baseline="middle">${d.label ?? ''}</text>`;
    }
    case 'mcb3':
    case 'mcb3n':
    case 'mcb1':
    case 'mcb1c':
    case 'mcb1d': {
      const on = Boolean(st.on);
      const p = PARTS[d.type];
      const lw = p.top.length === 3 ? w - 22 : 14;
      return body('#f3f2ee', '#8f8f8a') + `<rect x="${x0 + 4}" y="${y - 30}" width="${w - 8}" height="52" rx="2" fill="#e7e6e1"/>`
        + termNumbers(d.type, x0, y, w, '#333') + tag(d.name, y - 40)
        + `<text x="${x0 + 6}" y="${y + 18}" font-size="8" font-weight="700" fill="#333">${p.curve}${p.rating}</text>`
        + `<g data-act="${d.id}"><title>${on ? t('Switch off', 'Vypnout') : t('Switch on', 'Zapnout')}</title><rect x="${cx - lw / 2}" y="${y - 20}" width="${lw}" height="30" rx="2" fill="#cfcfca"/>`
        + `<rect x="${cx - lw / 2 + 1}" y="${on ? y - 19 : y - 5}" width="${lw - 2}" height="14" rx="2" fill="#2f3337"/>`
        + `<text x="${cx}" y="${on ? y - 9 : y + 5}" font-size="8" text-anchor="middle" fill="#fff">${on ? 'I' : 'O'}</text></g>`
        + `<rect x="${x0 + w - 12}" y="${y + 12}" width="7" height="7" fill="${on ? '#d32f2f' : '#2e9e3e'}"/>`
        // Its breaking capacity, boxed as makers print it (6000, 10000 A).
        + `<rect x="${cx - 9.5}" y="${y - 30}" width="19" height="8" fill="#f3f2ee" stroke="#333" stroke-width=".6"/><text x="${cx}" y="${y - 23.7}" font-size="5.5" text-anchor="middle" fill="#333">${(p.icn ?? 0) * 1000}</text>`
        + (st.burnt || st.tripped ? `<text x="${cx}" y="${y + 31}" font-size="7" text-anchor="middle" fill="#c62828" font-weight="700">${st.burnt ? t('BURST', 'ROZTRŽENÝ') : t('TRIP', 'VYPADL')}</text>` : '');
    }
    case 'rcd': {
      // OEZ LFN: a breaker-like body, the lever, 30 mA, and the yellow T test button.
      const on = Boolean(st.on);
      return body('#f3f2ee', '#8f8f8a') + `<rect x="${x0 + 4}" y="${y - 30}" width="${w - 8}" height="52" rx="2" fill="#e7e6e1"/>`
        + termNumbers('rcd', x0, y, w, '#333') + tag(d.name, y - 40)
        + `<text x="${x0 + 6}" y="${y + 18}" font-size="7.5" font-weight="700" fill="#333">30 mA</text>`
        + `<g data-act="${d.id}"><title>${on ? t('Switch off', 'Vypnout') : t('Switch on', 'Zapnout')}</title><rect x="${cx - 7}" y="${y - 20}" width="14" height="30" rx="2" fill="#cfcfca"/>`
        + `<rect x="${cx - 6}" y="${on ? y - 19 : y - 5}" width="12" height="14" rx="2" fill="#2f3337"/>`
        + `<text x="${cx}" y="${on ? y - 9 : y + 5}" font-size="8" text-anchor="middle" fill="#fff">${on ? 'I' : 'O'}</text></g>`
        + `<g data-rtest="${d.id}"><title>${t('Test button T: leaks a little current past N, as a fault would. A working RCD trips.', 'Zkušební tlačítko T: pustí kousek proudu mimo N, jako by to udělala porucha. Funkční chránič vypadne.')}</title>`
        + `<circle cx="${x0 + w - 13}" cy="${y - 10}" r="6" fill="#f2c200" stroke="#8a6d00" stroke-width=".8"/><text x="${x0 + w - 13}" y="${y - 7.3}" font-size="7.5" font-weight="700" text-anchor="middle" fill="#333">T</text></g>`
        + `<rect x="${x0 + w - 12}" y="${y + 12}" width="7" height="7" fill="${on ? '#d32f2f' : '#2e9e3e'}"/>`
        + (st.tripped ? `<text x="${cx}" y="${y + 31}" font-size="7" text-anchor="middle" fill="#c62828" font-weight="700">${t('TRIP', 'VYPADL')}</text>` : '');
    }
    case 'mpcb': {
      // Schneider GV2ME: a black rotary handle (O / I) and the setting dial beside it.
      const on = Boolean(st.on);
      const p = PARTS.mpcb;
      const kx = x0 + 34;
      const ky = y - 6;
      const [lo, hi] = p.adjust!;
      const set = d.set ?? hi;
      const ang = -120 + ((set - lo) / (hi - lo)) * 240;
      const dx = x0 + w - 24;
      const dy = y - 10;
      return body('#e3e4e5', '#7a7f84') + termNumbers('mpcb', x0, y, w, '#333')
        + `<rect x="${x0 + 4}" y="${y - 30}" width="${w - 8}" height="52" rx="2" fill="#d4d6d8"/>`
        + `<g data-act="${d.id}" class="cab-knob"><title>${on ? t('Turn to O', 'Otočit na O') : t('Turn to I', 'Otočit na I')}</title><circle cx="${kx}" cy="${ky}" r="17" fill="transparent"/>`
        + `<text x="${kx - 19}" y="${ky - 12}" font-size="7" font-weight="700" fill="#333">O</text><text x="${kx + 15}" y="${ky - 12}" font-size="7" font-weight="700" fill="#333">I</text>`
        + `<g style="${knobStyle(d.id, on, kx, ky)}"><circle cx="${kx}" cy="${ky}" r="11" fill="url(#cab-knob)" stroke="#0d0e0f" stroke-width=".8"/><rect x="${kx - 3.6}" y="${ky - 15}" width="7.2" height="30" rx="3.6" fill="#24272a"/><line x1="${kx}" y1="${ky - 13}" x2="${kx}" y2="${ky - 6}" stroke="#f2f2f2" stroke-width="1.6" stroke-linecap="round"/></g></g>`
        + `<g><title>${t(`Thermal trip set to ${set} A: tap the part, then − and +`, `Tepelná spoušť nastavená na ${set} A: klepni na přístroj, pak − a +`)}</title><circle cx="${dx}" cy="${dy}" r="11" fill="#f4f4f2" stroke="#555" stroke-width=".8"/>`
        + `<line x1="${dx}" y1="${dy}" x2="${dx + 8 * Math.sin((ang * Math.PI) / 180)}" y2="${dy - 8 * Math.cos((ang * Math.PI) / 180)}" stroke="#c62828" stroke-width="2" stroke-linecap="round"/><circle cx="${dx}" cy="${dy}" r="2.4" fill="#333"/>`
        + `<text x="${dx}" y="${dy + 19}" font-size="7.5" font-weight="700" text-anchor="middle" fill="#222">${set} A</text></g>`
        + tag(d.name, y + 30) + (st.tripped ? `<text x="${kx}" y="${y + 20}" font-size="7" text-anchor="middle" fill="#c62828" font-weight="700">${t('TRIP', 'VYPADL')}</text>` : '');
    }
    case 'km': {
      const on = Boolean(st.coil);
      return body('#e1e2e3', '#7a7f84') + `<rect x="${x0 + 2}" y="${y - 50}" width="${w - 4}" height="18" fill="#4b4f53"/><rect x="${x0 + 2}" y="${y + 32}" width="${w - 4}" height="18" fill="#4b4f53"/>`
        + termNumbers('km', x0, y, w, '#333', y - 25, y + 30)
        + `<rect x="${cx - 14}" y="${y - 14}" width="28" height="18" rx="2" fill="#2f3337"/><rect x="${cx - 9}" y="${y - 10}" width="18" height="10" fill="${on ? '#f6c344' : '#f2f2f2'}"/>`
        + `<text x="${cx}" y="${y - 2.5}" font-size="7" text-anchor="middle" font-weight="700" fill="#333">${on || st.weld ? 'I' : 'O'}</text>`
        + tag(d.name, y + 12) + (st.burnt || st.weld ? `<text x="${cx}" y="${y - 18}" font-size="8" text-anchor="middle" fill="#c62828" font-weight="700">${st.burnt ? t('BURNT', 'SHOŘEL') : t('WELDED', 'SVAŘENÝ')}</text>` : '');
    }
    case 'olr': {
      // Schneider LRD: the setting dial, the blue RESET and the TEST tongue; a flag shows a trip.
      const p = PARTS.olr;
      const [lo, hi] = p.adjust!;
      const set = d.set ?? hi;
      const ang = -120 + ((set - lo) / (hi - lo)) * 240;
      const dx = x0 + 28;
      const dy = y - 5;
      return body('#e3e4e5', '#7a7f84') + termNumbers('olr', x0, y, w, '#333') + `<rect x="${x0 + 4}" y="${y - 24}" width="${w - 8}" height="42" rx="2" fill="#4b4f53"/>`
        + `<g><title>${t(`Set to ${set} A: tap the part, then − and +`, `Nastaveno na ${set} A: klepni na přístroj, pak − a +`)}</title><circle cx="${dx}" cy="${dy}" r="12" fill="#f4f4f2" stroke="#222" stroke-width=".8"/><line x1="${dx}" y1="${dy}" x2="${dx + 9 * Math.sin((ang * Math.PI) / 180)}" y2="${dy - 9 * Math.cos((ang * Math.PI) / 180)}" stroke="#c62828" stroke-width="2" stroke-linecap="round"/><text x="${dx}" y="${dy + 20}" font-size="7.5" font-weight="700" text-anchor="middle" fill="#fff">${set} A</text></g>`
        + `<g data-act="${d.id}"><title>${st.tripped ? t('RESET', 'RESET') : t('TEST: trips it by hand', 'TEST: vypne ho ručně')}</title><rect x="${x0 + w - 60}" y="${y - 18}" width="50" height="22" rx="3" fill="${st.tripped ? '#2f6fd0' : '#6b7278'}" stroke="#111"/><text x="${x0 + w - 35}" y="${y - 3.5}" font-size="9" font-weight="700" text-anchor="middle" fill="#fff">${st.tripped ? 'RESET' : 'TEST'}</text></g>` // i18n-ignore (as printed on the part)
        + tag(d.name, y + 30) + (st.tripped ? `<text x="${x0 + w - 35}" y="${y + 14}" font-size="7.5" text-anchor="middle" fill="#ff8a80" font-weight="700">${t('TRIP', 'VYPADL')}</text>` : '');
    }
    case 'tmr': {
      const step = st.step ?? 0;
      return body('#e9eaeb', '#8d9296') + termNumbers('tmr', x0, y, w, '#333') + `<rect x="${x0 + 4}" y="${y - 22}" width="${w - 8}" height="38" rx="2" fill="#d4d6d8"/>`
        + `<circle cx="${cx}" cy="${y - 11}" r="7" fill="#2f73b8" stroke="#222" stroke-width=".6"/><line x1="${cx}" y1="${y - 11}" x2="${cx + 4}" y2="${y - 15}" stroke="#fff" stroke-width="1.6"/>`
        + `<text x="${cx}" y="${y + 5}" font-size="7.5" text-anchor="middle" fill="#222">5 s</text><text x="${cx - 7}" y="${y + 14.5}" font-size="10" text-anchor="middle" font-weight="700" fill="${step === 1 ? '#d32f2f' : '#999'}">Y</text><text x="${cx + 7}" y="${y + 14.5}" font-size="10" text-anchor="middle" font-weight="700" fill="${step === 3 ? '#d32f2f' : '#999'}">Δ</text>`
        + `<text x="${cx}" y="${y + 24.5}" font-size="7.5" text-anchor="middle" class="cab-mono" fill="#222">${d.name}</text>`;
    }
    case 'srel': {
      // Harmony XPSUAF: yellow band of a safety part, lights for the supply, each channel and the outputs.
      const led = (i: number, on: boolean, c: string, name: string): string => `<circle cx="${x0 + 10}" cy="${y - 13 + i * 7}" r="2.4" fill="${on ? c : '#4a4f54'}"/><text x="${x0 + 16}" y="${y - 10.8 + i * 7}" font-size="6" fill="#fff">${name}</text>`;
      const p = PARTS.srel;
      const n = p.top.length / 2;
      const lab = (list: string[], out: number, inn: number): string => list.map((k, i) => `<text x="${x0 + (w * ((i % n) + (i >= n ? 0.72 : 0.28))) / n}" y="${i >= n ? inn : out}" font-size="5" text-anchor="middle" fill="#222">${k}</text>`).join('');
      return `<rect class="cab-outline" x="${x0 + 0.6}" y="${y - 60}" width="${w - 1.2}" height="120" rx="2.5" fill="#e9eaeb" stroke="#8d9296"/>` + lab(p.top, y - 41, y - 21) + lab(p.bot, y + 45.5, y + 25)
        + `<rect x="${x0 + 3}" y="${y - 18}" width="${w - 6}" height="37" rx="2" fill="#2f353a"/><rect x="${x0 + w - 9}" y="${y - 18}" width="6" height="37" fill="#f2c200"/>`
        + led(0, Boolean(st.lit), '#5dff5d', 'PWR') + led(1, Boolean(st.coil), '#5dff5d', 'OUT') + led(2, Boolean(st.fault || st.burnt), '#ff5a4a', 'ERR') // i18n-ignore (as printed)
        + `<text x="${cx - 2}" y="${y + 16}" font-size="8" text-anchor="middle" class="cab-mono" fill="#fff">${d.name}</text>`;
    }
    case 'relay': {
      const on = Boolean(st.coil);
      return body('#2f3337', '#1b1e20') + `<rect x="${x0 + 3}" y="${y - 22}" width="${w - 6}" height="38" rx="2" fill="#bcd6e6" opacity=".9"/>`
        + termNumbers('relay', x0, y, w, '#ddd') + `<circle cx="${cx}" cy="${y - 14}" r="3" fill="${on ? '#ff3b30' : '#5a2a2a'}"/>`
        + (on ? `<circle cx="${cx}" cy="${y - 14}" r="6" fill="#ff3b30" opacity=".5" filter="url(#cab-glow)"/>` : '')
        + `<text x="${cx}" y="${y + 6}" font-size="7.5" text-anchor="middle" class="cab-mono" fill="#123">${d.name}</text>`;
    }
    case 'sel': {
      // Schrack M10 cam switch: a square plate marked 0 and I, a black lever knob turned a quarter.
      const on = Boolean(st.on);
      const ky = y - 4;
      const mark = (deg: number, txt: string): string => {
        const r = (Math.PI / 180) * (deg - 90);
        return `<line x1="${cx + 12 * Math.cos(r)}" y1="${ky + 12 * Math.sin(r)}" x2="${cx + 15 * Math.cos(r)}" y2="${ky + 15 * Math.sin(r)}" stroke="#333" stroke-width="1"/>`
          + `<text x="${cx + 21 * Math.cos(r)}" y="${ky + 21 * Math.sin(r) + 2.5}" font-size="7" font-weight="700" text-anchor="middle" fill="#222">${txt}</text>`;
      };
      return body('#ecebe6', '#8f8f8a') + termNumbers('sel', x0, y, w, '#333')
        + `<rect x="${cx - 21}" y="${ky - 19}" width="42" height="36" rx="3" fill="#dcdbd5" stroke="#b5b4ae" stroke-width=".8"/>`
        + mark(-45, '0') + mark(45, 'I')
        + `<g data-act="${d.id}" class="cab-knob"><title>${on ? t('Turn to 0', 'Otočit na 0') : t('Turn to I', 'Otočit na I')}</title><circle cx="${cx}" cy="${ky}" r="17" fill="transparent"/>`
        + `<circle cx="${cx}" cy="${ky + 1}" r="11" fill="#000" opacity=".18"/>`
        + `<g style="${knobStyle(d.id, on, cx, ky)}"><circle cx="${cx}" cy="${ky}" r="10" fill="url(#cab-knob)" stroke="#0d0e0f" stroke-width=".8"/>`
        + `<rect x="${cx - 3.6}" y="${ky - 15}" width="7.2" height="30" rx="3.6" fill="#24272a" stroke="#0d0e0f" stroke-width=".8"/>`
        + `<rect x="${cx - 2.4}" y="${ky - 13.5}" width="4.8" height="9" rx="2.4" fill="#3a3e42"/><line x1="${cx}" y1="${ky - 13}" x2="${cx}" y2="${ky - 6}" stroke="#f2f2f2" stroke-width="1.6" stroke-linecap="round"/></g></g>`
        // The name sits left: the lock takes the middle under the plate.
        + `<rect x="${x0 + 3}" y="${y + 16}" width="16" height="11" rx="1.5" fill="#fff" stroke="#bbb" stroke-width=".5"/><text x="${x0 + 11}" y="${y + 24.5}" font-size="8" text-anchor="middle" class="cab-mono" fill="#222">${d.name}</text>`;
    }
    case 'psu': {
      const ok = Boolean(st.lit);
      return body('#e4e4df', '#8f8f8a') + termNumbers('psu', x0, y, w, '#333')
        + `<rect x="${x0 + 4}" y="${y - 22}" width="${w - 8}" height="40" rx="2" fill="#d6d6d0"/>`
        + `<text x="${cx}" y="${y - 8}" font-size="9" text-anchor="middle" font-weight="700" fill="#333">24 V DC</text>`
        + `<circle cx="${x0 + 12}" cy="${y + 6}" r="3" fill="${ok ? '#4cff4c' : '#2d4a2d'}"/>` + (ok ? `<circle cx="${x0 + 12}" cy="${y + 6}" r="6" fill="#4cff4c" opacity=".5" filter="url(#cab-glow)"/>` : '')
        + `<text x="${x0 + 18}" y="${y + 9}" font-size="6.5" fill="#333">DC OK</text>` + tag(d.name, y + 30)
        + (st.burnt ? `<text x="${cx}" y="${y - 30}" font-size="8" text-anchor="middle" fill="#c62828" font-weight="700">${t('BURNT', 'SHOŘEL')}</text>` : '');
    }
    case 'esw': {
      // PLANET IGS-504HPT: a tall metal box, its sockets in a column: 1-4 with PoE, 5 without.
      const jack = (i: number): string => {
        const jx = x0 + 46 + (i % 2) * 32;
        const jy = y - 26 + Math.floor(i / 2) * 24;
        const on = Boolean((st.din ?? 0) & (1 << i));
        return `<rect x="${jx}" y="${jy}" width="21" height="17" rx="1.5" fill="#15181a" stroke="#7b8287" stroke-width=".8"/><path d="M${jx + 4} ${jy + 4}h13v9h-3v2h-7v-2h-3z" fill="${on ? '#2f7fd0' : '#3a3f43'}"/>`
          + `<circle cx="${jx + 25}" cy="${jy + 4}" r="2" fill="${on ? '#5dff5d' : '#3d4a3f'}"/><text x="${jx + 25}" y="${jy + 15}" font-size="7" text-anchor="middle" fill="#dfe4e8">${i + 1}</text>`;
      };
      return `<rect class="cab-outline" x="${x0 + 0.6}" y="${y - 52}" width="${w - 1.2}" height="112" rx="2.5" fill="#34506b" stroke="#22384c"/>`
        + PARTS.esw.top.map((k, i) => `<text x="${x0 + (w * (i + 0.5)) / 4}" y="${y - 29}" font-size="6.5" text-anchor="middle" fill="#fff">${k.replace('-', '−')}</text>`).join('')
        + `<text x="${x0 + 7}" y="${y - 12}" font-size="7.5" font-weight="700" fill="#fff">PLANET</text>` // i18n-ignore (brand name)
        + `<circle cx="${x0 + 11}" cy="${y}" r="2.6" fill="${st.lit ? '#5dff5d' : '#3d4a3f'}"/><text x="${x0 + 17}" y="${y + 2.5}" font-size="6.5" fill="#dfe4e8">PWR</text>` // i18n-ignore (as printed)
        + `<text x="${x0 + 7}" y="${y + 16}" font-size="6.5" fill="#dfe4e8">PoE 1–4</text>` // i18n-ignore (as printed)
        + [0, 1, 2, 3, 4].map(jack).join('') + `<rect x="${x0 + 6}" y="${y + 26}" width="24" height="11" rx="1.5" fill="#fff" stroke="#bbb" stroke-width=".5"/><text x="${x0 + 18}" y="${y + 34.5}" font-size="8" text-anchor="middle" class="cab-mono" fill="#222">${d.name}</text>`
        + (st.burnt ? `<text x="${cx}" y="${y + 55}" font-size="8" text-anchor="middle" fill="#ff8a80" font-weight="700">${t('BURNT', 'SHOŘEL')}</text>` : '');
    }
    case 'patron': {
      // The front of the Unipi Patron S107: LEDs of the inputs above, of the outputs below.
      const led = (lx: number, ly: number, on: boolean, c: string, name: string): string => (on ? `<circle cx="${lx}" cy="${ly}" r="5" fill="${c}" opacity=".5" filter="url(#cab-glow)"/>` : '')
        + `<circle cx="${lx}" cy="${ly}" r="2.4" fill="${on ? c : '#4a4f54'}" stroke="#222" stroke-width=".4"/><text x="${lx}" y="${ly + 9}" font-size="5.5" text-anchor="middle" fill="#cfd4d8">${name}</text>`;
      const row = (ly: number, m: number | undefined): string => [0, 1, 2, 3].map((i) => led(x0 + w - 62 + i * 15, ly, Boolean((m ?? 0) & (1 << i)), '#5dff5d', String(i + 1))).join('');
      return body('#e9eaeb', '#8d9296') + termNumbers('patron', x0, y, w, '#333').replace(/font-size="6.5"/g, 'font-size="6"')
        + `<rect x="${x0 + 4}" y="${y - 23}" width="${w - 8}" height="46" rx="2" fill="#2f353a"/>`
        + `<text x="${x0 + 10}" y="${y - 8}" font-size="11" font-weight="700" fill="#fff">unipi</text><text x="${x0 + 10}" y="${y + 2}" font-size="7" fill="#cfd4d8">Patron S107</text>` // i18n-ignore (brand names)
        + led(x0 + 14, y + 10, Boolean(st.lit), '#ff5a4a', 'PWR') + led(x0 + 34, y + 10, Boolean(st.lit) && !st.stop, '#5dff5d', 'RUN')
        + `<text x="${x0 + w - 70}" y="${y - 11}" font-size="5.5" text-anchor="end" fill="#cfd4d8">DI</text><text x="${x0 + w - 70}" y="${y + 9}" font-size="5.5" text-anchor="end" fill="#cfd4d8">DO</text>`
        + row(y - 14, st.din) + row(y + 7, st.dout)
        + `<rect x="${x0 + w - 29}" y="${y + 38}" width="22" height="10" rx="1.5" fill="#fff" stroke="#bbb" stroke-width=".5"/><text x="${x0 + w - 18}" y="${y + 45.6}" font-size="7.5" text-anchor="middle" class="cab-mono" fill="#222">${d.name}</text>`
        + (st.burnt ? `<text x="${cx}" y="${y - 30}" font-size="8" text-anchor="middle" fill="#c62828" font-weight="700">${t('BURNT', 'SHOŘEL')}</text>` : '');
    }
    default: {
      let face = '';
      if (d.type === 'start' || d.type === 'stop') {
        const c = d.type === 'start' ? '#2e9e3e' : '#d32f2f';
        const p = st.pressed;
        face = `<g data-act="${d.id}"><title>${t('Hold to press', 'Podrž pro stisk')}</title><circle cx="${cx}" cy="${y - 4}" r="13" fill="#1f2224"/><circle cx="${cx}" cy="${y - 4}" r="${p ? 9 : 10.5}" fill="${c}" stroke="${p ? '#000' : '#fff'}" stroke-opacity=".35"/><text x="${cx}" y="${y - 1}" font-size="8" text-anchor="middle" fill="#fff" font-weight="700">${d.type === 'start' ? 'I' : 'O'}</text></g>`;
      }
      if (d.type === 'lamp' || d.type === 'lampRed') {
        const [glow, on, off] = d.type === 'lamp' ? ['#7dff7d', '#9dff9d', '#2d6a35'] : ['#ff5a4a', '#ff9a8a', '#7a2a24'];
        // Square lens: a round one is too easily taken for a push-button.
        face = (st.lit ? `<rect x="${cx - 14}" y="${y - 18}" width="28" height="28" rx="3" fill="${glow}" opacity=".65" filter="url(#cab-glow)"/>` : '')
          + `<rect x="${cx - 11.5}" y="${y - 15.5}" width="23" height="23" rx="1.5" fill="#1f2224"/>`
          + `<rect x="${cx - 9}" y="${y - 13}" width="18" height="18" rx="1" fill="${st.lit ? on : st.burnt ? '#333' : off}" stroke="#111" stroke-width=".8"/>`
          + (st.lit ? `<rect x="${cx - 7}" y="${y - 11}" width="6" height="4" rx="1" fill="#fff" opacity=".45"/>` : '');
      }
      return body('#3a3d40', '#222') + termNumbers(d.type, x0, y, w, '#ddd') + face
        + `<text x="${cx}" y="${y + 15}" font-size="7.5" text-anchor="middle" class="cab-mono" fill="#eee">${d.name}</text>`;
    }
  }
}

function partSvg(d: Device, float: Floating | null, ghost = false, selected = false): string {
  const g = geom(d, float);
  const dragging = Boolean(float && float.id === d.id);
  let s = `<g class="cab-dev${d.locked ? ' locked' : ''}${selected ? ' selected' : ''}" data-dev="${d.id}"${ghost || dragging ? ' opacity=".7"' : ''}>`;
  const jumper = isJumper(d.type);
  if (d.locked && !dragging && !jumper) for (const x of [g.x0 - 3, g.x0 + g.w]) s += `<rect x="${x}" y="${g.y - 22}" width="3" height="44" fill="#4b4f53"/>`;
  s += `<g class="cab-body">${partArt(d, g)}</g>`;
  if (!ghost && !d.fixed && !jumper) s += lockIcon(d, g);
  return `${s}</g>`;
}

function terminalSvg(tm: Term): string {
  if (isExt(tm)) return `<circle cx="${tm.x}" cy="${tm.y}" r="4.2" fill="#cfd3d6" stroke="#555" stroke-width=".8"/>`;
  const [lo, hi] = clampRange(tm.d.type, tm.term);
  return `<g data-term="${tm.key}"><title>${devName(tm.d)} · ${termLabel(tm.d.type, tm.term)} · ${t(`clamps ${lo}–${hi} mm²`, `svírá ${lo}–${hi} mm²`)}</title><circle cx="${tm.x}" cy="${tm.y}" r="7" fill="transparent"/><circle class="cab-screw" cx="${tm.x}" cy="${tm.y}" r="4.6" fill="#d8dcdf" stroke="#555" stroke-width=".9"/><path d="M${tm.x - 2.6} ${tm.y + 1.2}L${tm.x + 2.6} ${tm.y - 1.2}" stroke="#555" stroke-width="1"/></g>`;
}

/* ------------------------------------------------------------- wires */

/** A ferrule and a numbered marker where a wire meets a terminal. */
function wireEnd(x: number, tm: Term, cs: number, num: number, wireId: string | null): string {
  const ww = wireW(cs);
  const dir = tm.side;
  const fy = dir < 0 ? tm.y - 15 : tm.y + 4;
  let s = `<rect x="${x - ww / 2 - 1.3}" y="${fy}" width="${ww + 2.6}" height="11" rx="1" fill="${size(cs).fer}" stroke="#333" stroke-width=".5"/>`
    + `<rect x="${x - ww / 2 - 0.4}" y="${dir < 0 ? tm.y - 6 : tm.y + 1}" width="${ww + 0.8}" height="5" fill="#d9b46a" stroke="#8a6d2e" stroke-width=".4"/>`;
  const my = dir < 0 ? tm.y - 33 : tm.y + 17;
  s += `<g${wireId ? ` data-wire="${wireId}" class="cab-wire"` : ''}><rect x="${x - 6}" y="${my}" width="12" height="16" rx="2" fill="#fbfbf7" stroke="#999" stroke-width=".5"/>`
    + `<text x="${x}" y="${my + 8}" font-size="7.5" text-anchor="middle" dominant-baseline="central" class="cab-mono" font-weight="600" fill="#111" transform="rotate(-90 ${x} ${my + 8})">${pad(num)}</text></g>`;
  return s;
}

function strand(d: string, color: Wire['color'], cs: number, extra = ''): string {
  const ww = wireW(cs);
  let s = `<path d="${d}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="${ww + 1.2}" stroke-linecap="round"/>`;
  s += `<path d="${d}" fill="none" stroke="${COLOR[color].hex}" stroke-width="${ww}" stroke-linecap="round"${extra}/>`;
  if (color === 'gy') s += `<path d="${d}" fill="none" stroke="#f2d21b" stroke-width="${ww}" stroke-dasharray="6 6"/>`;
  return s;
}

/** Two wires in one clamp sit side by side (a twin ferrule). */
function shifts(st: CabinetState): Record<string, number> {
  const by: Record<string, string[]> = {};
  for (const w of st.wires) for (const k of [w.a, w.b]) (by[k] ??= []).push(w.id);
  for (const c of st.cores) (by[c.term] ??= []).push(`core${c.num}`);
  const out: Record<string, number> = {};
  for (const k in by) if (by[k].length > 1) by[k].forEach((id, i) => (out[id + k] = i ? 3.2 : -3.2));
  return out;
}

/** Where a strip's cable gland sits: above or below the middle of the strip. */
export function glandX(strip: StripDef): number {
  return RX0 + (strip.x + (strip.terms.length * TERM_W) / 2) * SC;
}

function corePoints(c: Core, strip: StripDef, tm: Term, i: number, n: number): Pt[] {
  const gx = glandX(strip);
  const spread = (i - (n - 1) / 2) * 4;
  const off = lane(c.num + 3);
  if (strip.ext === 'top') {
    const y = DUCTS[0] + off;
    return [{ x: gx + spread, y: 40 }, { x: gx + spread, y }, { x: tm.x, y }, tm];
  }
  const y = lastDuct() + off;
  return [tm, { x: tm.x, y }, { x: gx + spread, y }, { x: gx + spread, y: WALL_BOT - 20 }];
}

/** A cable gland on the enclosure's wall: the body and dome nut outside. */
function gland(x: number, wallY: number, dir: -1 | 1, label: string, title: string): string {
  const nutY = dir < 0 ? wallY - 10 : wallY;
  const domeY = dir < 0 ? wallY - 24 : wallY + 8;
  return `<g><title>${title}</title><rect x="${x - 19}" y="${nutY}" width="38" height="10" rx="1.5" fill="url(#cab-gland)"/>`
    + `<rect x="${x - 14}" y="${domeY}" width="28" height="16" rx="7" fill="url(#cab-gland)"/>`
    + `<text x="${x + 22}" y="${nutY + (dir < 0 ? 0 : 18)}" font-size="9" fill="#ddd" class="cab-mono">${label}</text></g>`;
}

function cables(st: CabinetState, tm: Record<string, Term>, sh: Record<string, number>): string {
  let s = '';
  for (const strip of st.setup.strips) {
    const gx = glandX(strip);
    const cores = st.cores.filter((c) => c.strip === strip.name);
    // The jacket: from outside through the gland into the duct, where the cores fan out.
    s += strip.ext === 'top'
      ? `<path d="M${gx} -90 L${gx} 46" stroke="#55595d" stroke-width="16" stroke-linecap="round"/>`
      : `<path d="M${gx} ${WALL_BOT - 26} L${gx} ${WALL_BOT + 28}" stroke="#55595d" stroke-width="13" stroke-linecap="round"/>`;
    cores.forEach((c, i) => {
      const t0 = tm[c.term];
      if (!t0) return;
      const end = { ...t0, x: t0.x + (sh[`core${c.num}${c.term}`] ?? 0) };
      s += strand(bentPath(corePoints(c, strip, end, i, cores.length), bend(c.cs)), c.color, c.cs);
    });
    const title = t(`Cable gland ${strip.cable.gland} for the ${strip.cable.type} cable (Ø ${strip.cable.dia} mm)`, `Kabelová průchodka ${strip.cable.gland} pro kabel ${strip.cable.type} (Ø ${strip.cable.dia} mm)`);
    s += strip.ext === 'top' ? gland(gx, 0, -1, strip.cable.gland, title) : gland(gx, WALL_BOT + 12, 1, strip.cable.gland, title);
    if (strip.ext === 'top' && strip.terms.some((x) => x.src && x.src !== 'P24' && x.src !== 'M0')) {
      s += `<text x="${gx + 16}" y="-62" font-size="10" fill="#cfd3d6">${t('feed', 'přívod')} ${st.setup.feedText} · ${t('fuse', 'pojistka')} ${st.setup.fuseA} A gG${st.setup.ik ? ` · Ik ${st.setup.ik} kA` : ''} · ${strip.cable.type}</text>`;
    }
  }
  return s;
}

/** Where the PLC's machine stands under the cabinet; the screen draws it there, over and over while it moves. */
export const MACHINE_BOX = { x: 288, w: 384, h: 240, scale: 0.96 };
export const machineAt = (): { x: number; y: number } => ({ x: MACHINE_BOX.x, y: WALL_BOT + 42 });

/** A switch or a sensor outside: tap it to work it. */
function outsideArt(st: CabinetState, l: LoadDef, x: number, y: number): string {
  const hit = Boolean(l.input && st.inputs[l.input]);
  const cx = x + 55;
  const cy = y + 28;
  const led = (lx: number, ly: number, on: boolean, c: string): string => (on ? `<circle cx="${lx}" cy="${ly}" r="6" fill="${c}" opacity=".5" filter="url(#cab-glow)"/>` : '') + `<circle cx="${lx}" cy="${ly}" r="2.6" fill="${on ? c : '#5b6066'}"/>`;
  let s = '';
  let title = t('Hold to press', 'Podrž pro stisk');
  switch (l.look) {
    case 'estop':
      title = hit ? t('Twist to release', 'Otočením odblokovat') : t('Hit the emergency stop', 'Udeřit do nouzového zastavení');
      s = `<rect x="${cx - 24}" y="${cy - 24}" width="48" height="48" rx="5" fill="#f2c200" stroke="#8a6d00"/><circle cx="${cx}" cy="${cy + (hit ? 1 : 0)}" r="${hit ? 15 : 17.5}" fill="#d32f2f" stroke="#7d1b1b" stroke-width="${hit ? 3 : 1.5}"/><path d="M${cx - 8} ${cy - 3}a9 9 0 0 1 15 -2l3 -3v8h-8l3 -3a6 6 0 0 0 -9 1z" fill="#fff" opacity=".85"/>`;
      break;
    case 'door':
      title = hit ? t('Close the guard door', 'Zavřít ochranný kryt') : t('Open the guard door', 'Otevřít ochranný kryt');
      s = `<rect x="${cx - 38}" y="${cy - 22}" width="76" height="44" fill="none" stroke="#c9cdd0" stroke-width="3"/><rect x="${cx - 36}" y="${cy - 20}" width="${hit ? 20 : 60}" height="40" fill="#8fc7e8" opacity=".55" stroke="#c9cdd0"/><rect x="${cx + 25}" y="${cy - 9}" width="12" height="18" rx="1.5" fill="#d32f2f"/><rect x="${hit ? cx - 18 : cx + 20}" y="${cy - 2.5}" width="7" height="5" fill="#e8e8e6"/>`;
      break;
    case 'limit':
      title = hit ? t('Move away from the lever', 'Odjet od páčky') : t('Run into the lever', 'Najet na páčku');
      s = `<rect x="${cx - 12}" y="${cy - 2}" width="24" height="24" rx="2" fill="#2f5f9e" stroke="#111"/><line x1="${cx}" y1="${cy + 2}" x2="${cx + (hit ? 10 : 0)}" y2="${cy - (hit ? 11 : 15)}" stroke="#dfe2e4" stroke-width="3"/><circle cx="${cx + (hit ? 10 : 0)}" cy="${cy - (hit ? 11 : 15)}" r="5" fill="#f2f2f2" stroke="#333"/><rect x="${hit ? cx - 31 : cx - 50}" y="${cy - 22}" width="36" height="20" rx="2" fill="#b98a4a" stroke="#5c4321"/>`;
      break;
    case 'ind':
    case 'cap':
    case 'photo': {
      const out = st.out[l.id] === 'on';
      const powered = out || st.out[l.id] === 'part';
      const seen = hit || (l.sees ?? []).some((k) => st.inputs[k]);
      title = seen ? t('Take it away', 'Odebrat') : t('Put something in front of it', 'Dát něco před snímač');
      if (l.look === 'photo') {
        s = `<rect x="${cx - 48}" y="${cy - 13}" width="16" height="26" rx="2" fill="#2f73b8" stroke="#111"/><rect x="${cx + 38}" y="${cy - 14}" width="7" height="28" fill="#e8b33a" stroke="#6b4e10"/>`
          + (powered ? `<line x1="${cx - 32}" y1="${cy}" x2="${seen ? cx - 12 : cx + 38}" y2="${cy}" stroke="#ff5145" stroke-width="2" stroke-dasharray="4 3"/>` : '') + (seen ? `<rect x="${cx - 12}" y="${cy - 16}" width="30" height="32" rx="2" fill="#b98a4a" stroke="#5c4321"/>` : '')
          + led(cx - 40, cy - 7, powered, '#5dff5d') + led(cx - 40, cy + 6, out, '#ffc53a');
      } else {
        const metal = l.look === 'ind';
        s = `<rect x="${cx - 48}" y="${cy - 9}" width="54" height="18" rx="2" fill="${metal ? '#b9bec2' : '#7f868c'}" stroke="#333"/>${[0, 1, 2, 3, 4, 5].map((i) => `<line x1="${cx - 28 + i * 5}" y1="${cy - 9}" x2="${cx - 28 + i * 5}" y2="${cy + 9}" stroke="#6b7177" stroke-width=".8"/>`).join('')}<rect x="${cx + 6}" y="${cy - 8}" width="5" height="16" fill="${metal ? '#2f73b8' : '#e0b020'}"/>`
          + led(cx - 40, cy, powered && out, '#ffc53a') + (seen ? `<rect x="${cx + 16}" y="${cy - 17}" width="24" height="34" rx="2" fill="${st.inputs.metal || (metal && !l.sees?.length) ? '#aeb6bd' : st.inputs.low || st.inputs.high ? '#2f74b5' : '#e08a3a'}" stroke="#333"/>` : '');
      }
      break;
    }
    default:
      s = `<rect x="${cx - 18}" y="${cy - 22}" width="36" height="44" rx="4" fill="#c9cdd0" stroke="#6d7378"/><circle cx="${cx}" cy="${cy}" r="${hit ? 10 : 12.5}" fill="${l.contacts?.[0].nc ? '#d32f2f' : '#2e9e3e'}" stroke="${hit ? '#000' : '#fff'}" stroke-opacity=".5" stroke-width="1.5"/><text x="${cx}" y="${cy + 3.5}" font-size="10" text-anchor="middle" fill="#fff" font-weight="700">${l.contacts?.[0].nc ? 'O' : 'I'}</text>`;
  }
  return l.input ? `<g data-input="${l.input}"><title>${title}</title><rect x="${x + 2}" y="${y + 2}" width="106" height="52" fill="transparent"/>${s}</g>` : s;
}

/** What it says now, in words. */
function outsideState(st: CabinetState, l: LoadDef): string {
  if (l.kind === 'sensor') {
    const o = st.out[l.id];
    return o === 'on' ? (l.npn ? t('output on: joined to −', 'výstup sepnutý: spojený s −') : t('output on: +24 V', 'výstup sepnutý: +24 V')) : o === 'part' ? t('powered, output off', 'napájený, výstup vypnutý') : o === 'rev' ? t('+ and − swapped: dead', 'prohozené + a −: nefunguje') : t('no supply: dead', 'bez napájení: nefunguje');
  }
  return (l.contacts ?? []).map((c, i) => {
    const shut = contactShut(st, l, i);
    return `${c.n[0]}-${c.n[1]} ${shut ? t('closed', 'sepnuto') : t('open', 'rozepnuto')}`;
  }).join(' · ');
}

function loadArt(st: CabinetState, l: LoadDef, x: number, y: number): string {
  const on = l.kind === 'motor3' || l.kind === 'motor6' ? runs(st, l) : st.out[l.id] === 'on';
  const part = st.out[l.id] === 'part';
  const rev = st.out[l.id] === 'rev';
  let s = `<rect x="${x}" y="${y}" width="110" height="56" rx="6" fill="#44494e" stroke="#222"/>`;
  const cx = x + 55;
  const cy = y + 28;
  if (l.kind === 'heater3') {
    const hot = on ? '#ff6a1a' : part ? '#c25a20' : '#5a5f63';
    if (on || part) s += `<rect x="${x + 6}" y="${y + 6}" width="98" height="44" rx="4" fill="${hot}" opacity=".55" filter="url(#cab-glow)"/>`;
    for (let i = 0; i < 3; i++) s += `<path d="M${x + 22 + i * 30} ${y + 8} ${[0, 1, 2, 3, 4].map((k) => `L${x + (k % 2 ? 34 : 24) + i * 30} ${y + 14 + k * 8}`).join(' ')}" fill="none" stroke="${hot}" stroke-width="3" stroke-linejoin="round"/>`;
  } else if (l.kind === 'heater1') {
    const hot = on ? '#ff6a1a' : '#5a5f63';
    if (on) s += `<rect x="${x + 6}" y="${y + 6}" width="98" height="44" rx="4" fill="${hot}" opacity=".55" filter="url(#cab-glow)"/>`;
    s += `<path d="M${x + 22} ${cy} ${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `L${x + 30 + k * 8} ${cy + (k % 2 ? 10 : -10)}`).join(' ')} L${x + 92} ${cy}" fill="none" stroke="${hot}" stroke-width="3" stroke-linejoin="round"/>`;
  } else if (l.kind === 'xfmr') {
    const c = on ? '#ffd27a' : '#888';
    s += `<rect x="${cx - 26}" y="${cy - 20}" width="52" height="40" rx="3" fill="#2f3337" stroke="#888"/><circle cx="${cx - 7}" cy="${cy}" r="11" fill="none" stroke="${c}" stroke-width="2.5"/><circle cx="${cx + 7}" cy="${cy}" r="11" fill="none" stroke="${c}" stroke-width="2.5"/>`;
  } else if (l.kind === 'contact' || l.kind === 'sensor') {
    s += outsideArt(st, l, x, y);
  } else if (l.kind === 'pump1' || l.kind === 'motor3' || l.kind === 'motor6') {
    s += `<circle cx="${cx}" cy="${cy}" r="20" fill="#2f3337" stroke="#888"/><g class="${on ? `cab-spin${rev ? ' back' : ''}${st.out[l.id] === 'star' ? ' slow' : ''}` : ''}" style="transform-origin:${cx}px ${cy}px">`
      + [0, 120, 240].map((a) => `<path d="M${cx} ${cy} L${cx + 15} ${cy - 5} L${cx + 15} ${cy + 5} Z" fill="${on ? '#7fd1ff' : '#777'}" transform="rotate(${a} ${cx} ${cy})"/>`).join('') + '</g>'
      + `<text x="${cx}" y="${cy + 4}" font-size="10" text-anchor="middle" fill="#fff" font-weight="700">M</text>`
      + (l.kind !== 'pump1' ? `<text x="${cx + 30}" y="${cy + 4}" font-size="9" fill="#ddd" font-weight="700">3~</text>` : '');
  } else if (l.kind === 'coil') {
    s += `<rect x="${cx - 30}" y="${cy - 14}" width="60" height="28" rx="3" fill="#2f3337"/><circle cx="${cx}" cy="${cy}" r="8" fill="${on ? '#9dff9d' : '#2d6a35'}"/>`
      + (on ? `<circle cx="${cx}" cy="${cy}" r="12" fill="#7dff7d" opacity=".55" filter="url(#cab-glow)"/>` : '');
  } else if (l.kind === 'led24') {
    if (on) s += `<rect x="${cx - 36}" y="${cy - 16}" width="72" height="32" rx="8" fill="#ffe9a0" opacity=".7" filter="url(#cab-glow)"/>`;
    s += `<rect x="${cx - 32}" y="${cy - 12}" width="64" height="24" rx="5" fill="#2f3337" stroke="#888"/>`
      + [-21, -7, 7, 21].map((dx) => `<circle cx="${cx + dx}" cy="${cy}" r="4.5" fill="${on ? '#fff3c0' : '#6d6a58'}"/>`).join('');
  } else {
    const up = Boolean(l.input && st.inputs[l.input]);
    s += `<g data-input="${l.input}"><title>${up ? t('Let the water out: the float drops', 'Vypustit vodu: plovák klesne') : t('Fill the tank: the float rises', 'Napustit nádrž: plovák stoupne')}</title>`
      + `<rect x="${x + 10}" y="${y + 6}" width="90" height="44" rx="3" fill="#1d2a33" stroke="#7a8a96"/>`
      + `<rect x="${x + 11}" y="${up ? y + 14 : y + 36}" width="88" height="${up ? 35 : 13}" fill="#2f74b5" opacity=".75"/>`
      + `<line x1="${x + 30}" y1="${y + 6}" x2="${x + 30}" y2="${up ? y + 16 : y + 36}" stroke="#ddd" stroke-width="1.5"/>`
      + `<ellipse cx="${x + 30}" cy="${up ? y + 16 : y + 38}" rx="9" ry="5" fill="#f2c200"/>`
      + `<text x="${x + 68}" y="${y + 30}" font-size="9" text-anchor="middle" fill="#fff" font-weight="700">${up ? t('UP', 'NAHOŘE') : t('DOWN', 'DOLE')}</text></g>`;
  }
  const state = l.kind === 'contact' || l.kind === 'sensor' ? outsideState(st, l) : l.kind === 'motor6' && on ? (st.out[l.id] === 'star' ? t('in star: a third of the current', 've hvězdě: třetina proudu') : rev ? t('in delta, turning backwards', 'v trojúhelníku, točí se obráceně') : t('in delta: full power', 'v trojúhelníku: plný výkon')) : l.dir && on ? (rev ? t('turning left ↺', 'točí se doleva ↺') : t('turning right ↻', 'točí se doprava ↻')) : l.kind === 'float' ? (l.input && st.inputs[l.input] ? t('signal: 24 V', 'signál: 24 V') : t('signal: none', 'signál: žádný')) : l.kind === 'led24' ? (on ? t('shining', 'svítí') : st.out[l.id] === 'rev' ? t('+ and − swapped: dark', 'prohozené + a −: nesvítí') : t('dark', 'nesvítí')) : on ? t('running', 'běží') : part ? (l.kind === 'motor6' ? t('windings joined wrongly: it hums', 'vinutí špatně spojená: jen bručí') : (st.mend ? t('weak', 'slabě') : t('one phase missing: weak', 'chybí fáze: slabě'))) : t('off', 'stojí');
  s += `<text x="${cx}" y="${y + 70}" font-size="10" text-anchor="middle" fill="#eee" font-weight="600">${l.name} · ${l.desc}</text>`;
  s += `<text x="${cx}" y="${y + 83}" font-size="9.5" text-anchor="middle" fill="${on ? '#ffb27a' : '#aaa'}">${state}</text>`;
  // What the player can set off out here: one button per thing, red while it is happening.
  const acts: [string, string, string, string][] = [];
  if (l.fault) acts.push([l.fault, t('⚡ Short in the cable', '⚡ Zkrat v kabelu'), t('⚡ Short! Tap: repaired', '⚡ Zkrat! Klepni: opraveno'), t('Two cores of the cable touch: a short circuit', 'Dvě žíly kabelu se dotknou: zkrat')]);
  if (l.leak) acts.push([l.leak, t('✋ Touch the cracked case', '✋ Sáhnout na prasklý kryt'), t('✋ Touching! Tap: let go', '✋ Dotýká se! Klepni: pustit'), t('A person touches a live part: current flows through them to earth', 'Člověk se dotkne živé části: proud teče přes něj do země')]);
  if (l.jam) acts.push([l.jam, t('⚙ Jam the shaft', '⚙ Zablokovat hřídel'), t('⚙ Jammed! Tap: free it', '⚙ Zablokovaný! Klepni: uvolnit'), t('The load on the shaft is too heavy: the motor draws more than its rated current', 'Zátěž na hřídeli je moc těžká: motor bere víc než svůj jmenovitý proud')]);
  if (l.cut) acts.push([l.cut, t('✂ Break its wire', '✂ Přerušit vodič'), t('✂ Broken! Tap: mended', '✂ Přerušený! Klepni: opravit'), t('A wire to it breaks: a worn cable, a loose screw', 'Vodič k ní se přeruší: prodřený kabel, povolený šroub')]);
  if (l.stuck) acts.push([l.stuck, t('⚠ Channel 1 sticks', '⚠ Kanál 1 se zasekne'), t('⚠ Stuck! Tap: mended', '⚠ Zaseklý! Klepni: opravit'), t('The first contact stays closed whatever happens', 'První kontakt zůstane sepnutý, ať se děje cokoli')]);
  for (const w of l.weld ?? []) acts.push([w.key, t(`⚠ ${w.km} welds`, `⚠ ${w.km} se svaří`), t(`⚠ ${w.km} welded! Tap: new`, `⚠ ${w.km} svařený! Klepni: nový`), t(`The main contacts of ${w.km} weld together while it is in`, `Hlavní kontakty ${w.km} se svaří, když je sepnutý`)]);
  if (l.light) acts.push([l.light, t('L/D switch: D (dark)', 'Přepínač L/D: D (tma)'), t('L/D switch: L (light)', 'Přepínač L/D: L (světlo)'), t('L: the output is on while the light comes back. D: while it does not', 'L: výstup je sepnutý, když se světlo vrací. D: když se nevrací')]);
  if (st.mend) acts.push([`fix:${l.id}`, t(`⟳ Fit a new ${l.name}`, `⟳ Dát nové ${l.name}`), '', t('Replace it with a new one', 'Vyměnit za nové')]);
  for (const k of l.tries ?? []) acts.push([k.key, k.off, k.on, k.title]);
  acts.forEach(([id, off, onTxt, title], i) => {
    const act = Boolean(st.inputs[id]) && id !== l.light;
    const by = y + 90 + i * 17;
    s += `<g data-input="${id}"><title>${title}</title><rect x="${x}" y="${by}" width="110" height="14" rx="3" fill="${act ? '#c62828' : '#3a3f44'}" stroke="${act ? '#ff8a80' : '#777'}"/>`
      + `<text x="${cx}" y="${by + 10}" font-size="8.5" text-anchor="middle" fill="#fff">${st.inputs[id] ? onTxt : off}</text></g>`;
  });
  return s;
}

/** The meter's two probes on their terminals, the tips on the screws. */
export function drawProbes(st: CabinetState, at: { red: string | null; black: string | null }): string {
  const tm = termMap(st);
  return (['black', 'red'] as const).map((c) => {
    const p = at[c] && tm[at[c]!];
    if (!p) return '';
    const dx = c === 'red' ? 15 : -15;
    const dy = p.side < 0 ? -34 : 34;
    const [x, y] = [p.x, p.y];
    const fill = c === 'red' ? '#d32f2f' : '#15181a';
    return `<g class="cab-probe" pointer-events="none"><circle cx="${x}" cy="${y}" r="8.5" fill="none" stroke="${c === 'red' ? '#ff5145' : '#fff'}" stroke-width="2.4"/><line x1="${x}" y1="${y}" x2="${x + dx * 0.4}" y2="${y + dy * 0.4}" stroke="#e8eaec" stroke-width="2.6"/><line x1="${x + dx * 0.4}" y1="${y + dy * 0.4}" x2="${x + dx}" y2="${y + dy}" stroke="#fff" stroke-width="9" stroke-linecap="round"/><line x1="${x + dx * 0.4}" y1="${y + dy * 0.4}" x2="${x + dx}" y2="${y + dy}" stroke="${fill}" stroke-width="7" stroke-linecap="round"/></g>`;
  }).join('');
}

function field(st: CabinetState): string {
  const b = WALL_BOT;
  let s = `<text x="16" y="${b + 48}" font-size="10" fill="#aab" letter-spacing=".08em">${t('OUTSIDE THE CABINET', 'MIMO ROZVADĚČ')}</text>`;
  for (const strip of st.setup.strips) {
    if (strip.ext !== 'bot') continue;
    const ids = new Set(strip.terms.map((x) => x.id));
    const loads = st.setup.loads.filter((l) => l.pins.some((k) => ids.has(k.split('.')[0])));
    const gx = glandX(strip);
    // Side by side under their gland; near the cabinet's edge the whole row moves in.
    const span = 136;
    const total = (loads.length - 1) * span + 110;
    const start = Math.max(4, Math.min(676 - total, gx - total / 2));
    loads.forEach((l, i) => {
      const bx = start + i * span;
      s += `<path d="M${gx} ${b + 28} L${gx} ${b + 32} Q${gx} ${b + 38} ${bx + 55} ${b + 38} L${bx + 55} ${b + 42}" fill="none" stroke="#55595d" stroke-width="7"/>`;
      if (l.io) s += `<text x="16" y="${b + 66}" font-size="13" font-weight="700" fill="#e6e9eb">${l.name}</text><rect x="${MACHINE_BOX.x - 4}" y="${b + 38}" width="${MACHINE_BOX.w + 8}" height="${MACHINE_BOX.h + 8}" rx="8" fill="#c9cdd0"/>`;
      else s += loadArt(st, l, bx, b + 42);
    });
  }
  return s;
}

export interface CabinetDrawOpts {
  float: Floating | null;
  /** A part dragged in from the bin. */
  ghost: { d: Device; at: Floating } | null;
  /** The wire being drawn: from a terminal to the pointer. */
  rubber: { from: string; x: number; y: number; color: Wire['color']; cs: number } | null;
  selWire: string | null;
  selDev: string | null;
}

/** Rows of buttons under the loads beyond the one there is room for. */
export const actRows = (loads: LoadDef[]): number => Math.max(0, ...loads.map((l) => [l.fault, l.leak, l.jam, l.cut, l.stuck, l.light].filter(Boolean).length + (l.weld?.length ?? 0) + (l.tries?.length ?? 0) - 1));

export function drawCabinet(st: CabinetState, o: CabinetDrawOpts): string {
  useRails(st.setup.rails ?? RAIL_Y.length, st.setup.loads.some((l) => l.io), actRows(st.setup.loads) * 17);
  const tm = termMap(st, o.float);
  const sh = shifts(st);
  let s = plate(st.setup.enclosure !== 'plastic', earthedRails(st));
  for (const w of st.wires) {
    const a = tm[w.a];
    const b = tm[w.b];
    if (!a || !b) continue;
    const pts = route({ ...a, x: a.x + (sh[w.id + w.a] ?? 0) }, { ...b, x: b.x + (sh[w.id + w.b] ?? 0) }, w.num);
    const d = bentPath(pts, bend(w.cs));
    s += `<g data-wire="${w.id}" class="cab-wire"><path d="${d}" fill="none" stroke="transparent" stroke-width="10"/>`;
    if (o.selWire === w.id) s += `<path d="${d}" fill="none" stroke="#5b9bff" stroke-width="${wireW(w.cs) + 5}" opacity=".8"/>`;
    s += `${strand(d, w.color, w.cs)}</g>`;
  }
  s += ductFingers();
  s += cables(st, tm, sh);
  // Comb bridges over the terminal blocks they sit in.
  const order = [...st.devs.filter((d) => !isJumper(d.type)), ...st.devs.filter((d) => isJumper(d.type))];
  for (const d of order) if (!(o.float && o.float.id === d.id)) s += partSvg(d, o.float, false, o.selDev === d.id);
  for (const w of st.wires) {
    for (const k of [w.a, w.b]) {
      const tmk = tm[k];
      if (tmk) s += wireEnd(tmk.x + (sh[w.id + k] ?? 0), tmk, w.cs, w.num, w.id);
    }
  }
  for (const c of st.cores) {
    const tmk = tm[c.term];
    if (tmk) s += wireEnd(tmk.x + (sh[`core${c.num}${c.term}`] ?? 0), tmk, c.cs, c.num, null);
  }
  for (const d of st.devs) if (!(o.float && o.float.id === d.id)) for (const tmk of termsOf(d, o.float)) s += terminalSvg(tmk);
  const floating = o.float ? st.devs.find((d) => d.id === o.float!.id) : null;
  if (floating) s += partSvg(floating, o.float) + termsOf(floating, o.float).map(terminalSvg).join('');
  if (o.ghost) s += partSvg(o.ghost.d, o.ghost.at, true);
  if (o.rubber) {
    const a = tm[o.rubber.from];
    if (a) s += `<path d="M${a.x} ${a.y}L${o.rubber.x} ${o.rubber.y}" stroke="${COLOR[o.rubber.color].hex}" stroke-width="${wireW(o.rubber.cs)}" stroke-dasharray="5 4" fill="none" pointer-events="none"/>`;
  }
  s += field(st);
  return s;
}

/** Where a part dropped at (cx, cy) would clip on: rail and mm, or null. */
export function railAt(cy: number, cx: number): number | null {
  let rail = -1;
  let dist = Infinity;
  RAILS.forEach((y, i) => {
    if (Math.abs(cy - y) < dist) {
      dist = Math.abs(cy - y);
      rail = i;
    }
  });
  return dist > 95 || cx < 10 || cx > 670 ? null : rail;
}

