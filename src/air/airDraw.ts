/**
 * The pictures of the air bench: the parts as they look, and the pneumatic plan with the symbols of
 * ISO 1219. Both have every port at the same place, so the player finds in one what they see in the other.
 */

import { t } from '../i18n';
import { isCylinder, isExhaust, isValve, portsOf, PRODUCTS, type AirPart, type AirPort, type AirRig, type Hose } from './air';

export type AirStyle = 'real' | 'plan';
export const AIR_BOX = { x: 6, y: 14, w: 634, h: 398 };

export interface AirDraw {
  /** The port a hose is being drawn from, and where its other end is now. */
  from?: string;
  to?: { x: number; y: number };
  sel?: Hose | null;
  /** What stands in the way of the rod: a scale, or nothing. */
  scale?: boolean;
}

const T = (x: number, y: number, txt: string, cls = 'air-t', anchor = 'middle'): string => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${txt}</text>`;
const esc = (x: string): string => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** How far the rod travels on the picture. */
const TRAVEL = { single: 60, double: 130 };
const BODY = { single: 150, double: 230 };
/** How pressed the air looks, 0–1. */
const dense = (bar: number): string => Math.min(0.85, Math.max(0, bar) / 7).toFixed(2);

/* ------------------------------------------------------------------ hoses */

/** The way of a hose, square as in a plan. `lane` keeps two that run side by side apart. */
export function hosePoints(a: AirPort, b: AirPort, lane = 0): [number, number][] {
  const S = 16;
  const off = (lane % 3) * 11 - 11;
  if (a.dir === 'right' || b.dir === 'right') {
    const [u, v] = a.dir === 'right' ? [a, b] : [b, a];
    if (v.dir === 'right') return [[u.x, u.y], [v.x, v.y]];
    if (v.dir === 'down' && u.y > v.y + 6) return [[u.x, u.y], [v.x, u.y], [v.x, v.y]];
    const x = u.x + S + 6 + (lane % 3) * 8;
    const y = v.y + (v.dir === 'up' ? -S : S) + off / 2;
    return [[u.x, u.y], [x, u.y], [x, y], [v.x, y], [v.x, v.y]];
  }
  if (a.dir === b.dir) {
    const y = a.dir === 'up' ? Math.min(a.y, b.y) - S - 6 + off / 2 : Math.max(a.y, b.y) + S + 6 + off / 2;
    return [[a.x, a.y], [a.x, y], [b.x, y], [b.x, b.y]];
  }
  const [up, down] = a.dir === 'up' ? [a, b] : [b, a];
  // From the top of one part to the bottom of one above it.
  if (up.y - down.y > 2 * S) {
    const y = (up.y + down.y) / 2 + (up.x === down.x ? 0 : off);
    return [[up.x, up.y], [up.x, y], [down.x, y], [down.x, down.y]];
  }
  const x = (up.x + down.x) / 2 + off;
  return [[up.x, up.y], [up.x, up.y - S], [x, up.y - S], [x, down.y + S], [down.x, down.y + S], [down.x, down.y]];
}
function hosePath(pts: [number, number][], round: boolean): string {
  const f = (n: number): string => n.toFixed(1);
  if (!round) return `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, r] = [pts[i - 1], pts[i], pts[i + 1]];
    const lp = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const lr = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
    const k = Math.min(18, lp / 2, lr / 2);
    d += `L${f(q[0] - ((q[0] - p[0]) / lp) * k)} ${f(q[1] - ((q[1] - p[1]) / lp) * k)}Q${f(q[0])} ${f(q[1])} ${f(q[0] + ((r[0] - q[0]) / lr) * k)} ${f(q[1] + ((r[1] - q[1]) / lr) * k)}`;
  }
  const e = pts[pts.length - 1];
  return `${d}L${f(e[0])} ${f(e[1])}`;
}

/* ------------------------------------------------------------------ the parts, as in a plan */

const L = (d: string, ex = ''): string => `<path d="${d}" class="air-l" ${ex}/>`;
const arrow = (x1: number, y1: number, x2: number, y2: number): string => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = (k: number): string => `${(x2 - 11 * Math.cos(a + k)).toFixed(1)} ${(y2 - 11 * Math.sin(a + k)).toFixed(1)}`;
  return L(`M${x1} ${y1}L${x2} ${y2}`) + `<path d="M${x2} ${y2}L${h(0.4)}L${h(-0.4)}z" class="air-f"/>`;
};
const spring = (x: number, y: number, w: number, h: number, n = 4): string => {
  let d = `M${x.toFixed(1)} ${y}`;
  for (let i = 1; i <= n * 2; i++) d += `L${(x + (w * i) / (n * 2)).toFixed(1)} ${i % 2 ? y - h : y + h}`;
  return L(d);
};
/** A port that leads nowhere in this position. */
const stop = (x: number, y: number, up: boolean): string => L(`M${x} ${y}v${up ? 12 : -12}m-7 0h14`);

function planValve(p: AirPart, rig: AirRig): string {
  const { x, y } = p;
  const over = rig.pos[p.id];
  const three = p.type === 'button';
  const W = 90;
  const rest = x + 45 + (over ? W : 0);
  const act = rest - W;
  const box = (bx: number, on: boolean): string => `<rect x="${bx}" y="${y}" width="${W}" height="60" class="air-box${on ? ' on' : ''}"/>`;
  // Where the ports would be in the square at bx.
  const q = (bx: number, n: number): number => bx + n - 45;
  let g = box(act, over) + box(rest, !over);
  if (three) {
    g += arrow(q(rest, 68), y, q(rest, 112), y + 60) + stop(q(rest, 68), y + 60, false) + arrow(q(act, 68), y + 60, q(act, 68), y) + stop(q(act, 112), y + 60, false);
  } else {
    g += arrow(q(rest, 90), y + 60, q(rest, 112), y) + arrow(q(rest, 68), y, q(rest, 54), y + 60) + stop(q(rest, 126), y + 60, false)
      + arrow(q(act, 90), y + 60, q(act, 68), y) + arrow(q(act, 112), y, q(act, 126), y + 60) + stop(q(act, 54), y + 60, false);
  }
  const l = act;
  const r = rest + W;
  const pilot = (px: number, dir: number): string => `<path d="M${px} ${y + 24}l${dir * 9} 7l${-dir * 9} 7z" class="air-f"/>`;
  if (p.type === 'button') g += L(`M${l} ${y + 30}h-16m0 -13v26`) + L(`M${l - 16} ${y + 17}a13 13 0 0 0 0 26`);
  if (p.type === 'lever') g += L(`M${l} ${y + 30}h-14m0 0l-12 -22`) + `<circle cx="${l - 26}" cy="${y + 8}" r="4" class="air-f"/>` + L(`M${r} ${y + 38}h8v-8h8v8h8`);
  if (p.type === 'sol') g += `<rect x="${l - 30}" y="${y + 17}" width="30" height="28" class="air-box${rig.on[`${p.id}.14`] ? ' hot' : ''}"/>` + L(`M${l - 30} ${y + 45}l18 -28`) + pilot(l - 11, 1) + T(l - 16, y + 12, 'Y1', 'air-n');
  if (p.type !== 'lever') g += spring(r, y + 30, 26, 8);
  return g + T(r + (p.type === 'lever' ? 30 : 32), y + 35, p.id, 'air-id', 'start');
}

function planUnit(p: AirPart, rig: AirRig): string {
  const { x, y } = p;
  // The source, the shut-off valve, then filter and regulator with their gauge in one frame.
  return `<rect x="${x - 14}" y="${y - 4}" width="132" height="76" class="air-frame"/>`
    + `<circle cx="${x - 2}" cy="${y + 34}" r="7" class="air-box"/><path d="M${x - 5} ${y + 30}l7 4l-7 4z" class="air-f"/>`
    + `<rect x="${x + 12}" y="${y + 20}" width="28" height="28" class="air-box${rig.air ? ' on' : ''}"/>` + (rig.air ? arrow(x + 12, y + 34, x + 40, y + 34) : L(`M${x + 12} ${y + 34}h8m0 -6v12M${x + 40} ${y + 34}h-8m0 -6v12`))
    + L(`M${x + 5} ${y + 34}h7M${x + 40} ${y + 34}h6M${x + 74} ${y + 34}h6M${x + 108} ${y + 34}h16`)
    + `<path d="M${x + 60} ${y + 20}l14 14l-14 14l-14 -14z" class="air-box"/>` + L(`M${x + 60} ${y + 20}v28`, 'stroke-dasharray="4 3"')
    + `<rect x="${x + 80}" y="${y + 20}" width="28" height="28" class="air-box"/>` + arrow(x + 80, y + 34, x + 108, y + 34) + spring(x + 87, y + 53, 14, 4, 3)
    + `<circle cx="${x + 94}" cy="${y + 8}" r="9" class="air-box"/>` + L(`M${x + 94} ${y + 8}l5 -5M${x + 94} ${y + 17}v3`)
    + T(x + 50, y + 67, p.id, 'air-id');
}

function planFlow(p: AirPart): string {
  const { x, y } = p;
  const c = x + 20;
  // The throttle on the line itself, the check valve in the way round it: shut for air from the cylinder.
  return L(`M${c} ${y}v44`) + L(`M${c - 6} ${y + 11}q7 11 0 22M${c + 6} ${y + 11}q-7 11 0 22`) + `<path d="M${c - 15} ${y + 31}l28 -20" class="air-l"/><path d="M${c + 16} ${y + 9}l-11 3l5 7z" class="air-f"/>`
    + L(`M${c} ${y + 5}h28v10M${c} ${y + 39}h28v-10`) + `<circle cx="${c + 28}" cy="${y + 20}" r="5" class="air-box"/>` + L(`M${c + 20} ${y + 21}l8 8l8 -8`)
    + T(c + 42, y + 27, p.id, 'air-id', 'start');
}

function cylinder(p: AirPart, rig: AirRig, style: AirStyle, o: AirDraw): string {
  const { x, y } = p;
  const k = p.type as 'single' | 'double';
  const c = rig.cyl[p.id];
  const w = BODY[k];
  const px = x + 34 + TRAVEL[k] * c.x;
  const tip = x + w + 16 + TRAVEL[k] * c.x;
  const end = x + w + 16 + TRAVEL[k] * (rig.block?.at ?? 1);
  const air = (x0: number, x1: number, bar: number): string => `<rect x="${x0.toFixed(1)}" y="${y + 4}" width="${Math.max(0, x1 - x0).toFixed(1)}" height="42" class="air-in" opacity="${dense(bar)}"/>`;
  const inside = air(x + 14, px, c.p[0]) + (k === 'double' ? air(px + 9, x + w - 14, c.p[1]) : '');
  let g = '';
  if (style === 'plan') {
    g += `<rect x="${x + 14}" y="${y}" width="${w - 28}" height="50" class="air-box"/>` + inside + L(`M${x + 24} ${y + 46}v4${k === 'double' ? `M${x + 206} ${y + 46}v4` : ''}`)
      + `<rect x="${px.toFixed(1)}" y="${y + 2}" width="9" height="46" class="air-box"/>` + `<rect x="${(px + 9).toFixed(1)}" y="${y + 20}" width="${(tip - px - 9).toFixed(1)}" height="10" class="air-box"/>`;
    if (k === 'single') g += spring(px + 9, y + 25, x + w - 14 - px - 9, 15, 6);
  } else {
    const steel = 'url(#air-steel)';
    g += `<rect x="${(px + 9).toFixed(1)}" y="${y + 20}" width="${(tip - px - 9).toFixed(1)}" height="10" fill="${steel}" stroke="#6a7177"/><rect x="${(tip - 5).toFixed(1)}" y="${y + 15}" width="10" height="20" rx="2" fill="#5d646a"/>`
      + `<rect x="${x + 14}" y="${y + 2}" width="${w - 28}" height="46" fill="#dfe5e9" stroke="#8b949b"/>` + inside
      + `<rect x="${(px + 9).toFixed(1)}" y="${y + 20}" width="${(x + w - 14 - px - 9).toFixed(1)}" height="10" fill="${steel}"/>`
      + (k === 'single' ? `<g class="air-spring">${spring(px + 9, y + 25, x + w - 14 - px - 9, 15, 6)}</g>` : '')
      + `<rect x="${px.toFixed(1)}" y="${y + 3}" width="9" height="44" rx="2" fill="#3a4046"/>`
      + `<rect x="${x + 14}" y="${y + 6}" width="${w - 28}" height="6" fill="#fff" opacity=".45"/>`
      + `<rect x="${x - 6}" y="${y - 3}" width="40" height="56" rx="5" fill="${steel}" stroke="#7a838a"/><rect x="${x + w - 34}" y="${y - 3}" width="44" height="56" rx="5" fill="${steel}" stroke="#7a838a"/>`;
  }
  g += T(x + 14 + 6, y - 10, p.id, 'air-id', 'start') + T(x + 74, y - 10, `${c.p[0].toFixed(1)} bar`, 'air-n', 'start');
  if (k === 'double') g += T(x + w - 14, y - 10, `${c.p[1].toFixed(1)} bar`, 'air-n', 'end');
  if (o.scale) {
    g += `<rect x="${end + 5}" y="${y - 6}" width="26" height="62" rx="3" class="air-case"/><rect x="${end + 31}" y="${y - 14}" width="12" height="78" class="air-wall"/>`
      + `<rect x="${end - 34}" y="${y + 72}" width="82" height="27" rx="4" class="air-lcd"/>` + T(end + 7, y + 91, `${Math.round(c.push)} N`, 'air-lcd-t');
  }
  return g;
}

/* ------------------------------------------------------------------ the parts, as they look */

function realValve(p: AirPart, rig: AirRig): string {
  const { x, y } = p;
  const over = rig.pos[p.id];
  const id = T(x + 90, y + 35, p.id, 'air-id dark');
  let g = `<rect x="${x + 36}" y="${y + 3}" width="108" height="54" rx="4" fill="url(#air-alu)" stroke="#767f86"/>`;
  if (p.type === 'button') {
    g += `<g data-ctl="${p.id}" class="air-ctl"><title>${t('Hold to press', 'Podrž a stiskneš')}</title><rect x="${x - 12}" y="${y - 6}" width="50" height="72" fill="transparent"/><rect x="${x + 20}" y="${y + 10}" width="16" height="40" fill="#454c52"/><rect x="${x + (over || rig.on[p.id] ? 8 : 0)}" y="${y + 8}" width="${over || rig.on[p.id] ? 12 : 20}" height="44" rx="6" fill="#2e9e3e" stroke="#1c6428"/></g>`
      + `<rect x="${x + 144}" y="${y + 14}" width="14" height="32" rx="3" fill="#454c52"/>`;
  } else if (p.type === 'lever') {
    const a = rig.on[p.id] ? 28 : -28;
    g += `<g data-ctl="${p.id}" class="air-ctl"><title>${t('Tap to move the lever', 'Klepnutím přestavíš páku')}</title><rect x="${x - 22}" y="${y - 30}" width="60" height="86" fill="transparent"/><rect x="${x + 6}" y="${y + 14}" width="30" height="32" rx="4" fill="#454c52"/>`
      + `<g transform="rotate(${a} ${x + 16} ${y + 30})"><rect x="${x + 12}" y="${y - 20}" width="8" height="52" rx="4" fill="#c9ced2" stroke="#59616a"/><circle cx="${x + 16}" cy="${y - 20}" r="9" fill="#1d2124"/></g></g>`
      + `<rect x="${x + 144}" y="${y + 14}" width="10" height="32" rx="3" fill="#454c52"/>`;
  } else {
    const on = rig.on[`${p.id}.14`];
    g += `<g data-ctl="${p.id}.14" class="air-ctl"><title>${t('Y1: tap to switch 24 V', 'Y1: klepnutím přepneš 24 V')}</title><rect x="${x - 20}" y="${y - 12}" width="56" height="74" fill="transparent"/><rect x="${x - 14}" y="${y + 6}" width="50" height="46" rx="5" fill="#262b2f" stroke="#101214"/><rect x="${x - 8}" y="${y + 12}" width="12" height="8" rx="2" fill="${on ? '#ffd23b' : '#6b5a20'}"/>`
      + `<path d="M${x - 14} ${y + 38}h-10q-10 0 -10 -10v-24" fill="none" stroke="#1d2124" stroke-width="6"/><text x="${x + 12}" y="${y + 40}" class="air-y" text-anchor="middle">Y1</text></g>`
      + `<rect x="${x + 144}" y="${y + 10}" width="22" height="40" rx="4" fill="#454c52"/>`;
  }
  return g + id;
}

function realUnit(p: AirPart, rig: AirRig): string {
  const { x, y } = p;
  const bar = rig.air ? rig.st.set.bar : 0;
  return `<path d="M${x - 40} ${y + 34}h44" stroke="#4a5157" stroke-width="12"/>`
    + `<g data-ctl="air" class="air-ctl"><title>${t('Shut-off valve: tap to turn', 'Uzavírací ventil: klepnutím otočíš')}</title><rect x="${x - 2}" y="${y + 10}" width="40" height="48" rx="4" fill="url(#air-alu)" stroke="#767f86"/><circle cx="${x + 18}" cy="${y + 30}" r="15" fill="#2f3539"/><rect x="${x + 14}" y="${y + 13}" width="8" height="34" rx="4" fill="${rig.air ? '#3fae52' : '#d1463b'}" transform="rotate(${rig.air ? 90 : 0} ${x + 18} ${y + 30})"/></g>`
    + `<rect x="${x + 42}" y="${y + 6}" width="70" height="38" rx="4" fill="url(#air-alu)" stroke="#767f86"/><rect x="${x + 56}" y="${y - 10}" width="42" height="16" rx="4" fill="#2f73b8" stroke="#1c4f83"/>`
    + `<path d="M${x + 58} ${y + 44}h38v20q0 12 -19 12t-19 -12z" fill="#c9dcea" stroke="#7d93a3" opacity=".9"/>`
    + `<circle cx="${x + 77}" cy="${y + 26}" r="16" fill="#fff" stroke="#2f3539" stroke-width="2"/><path d="M${x + 77} ${y + 26}v-12" stroke="#c62828" stroke-width="2.2" transform="rotate(${(bar * 27 - 135).toFixed(0)} ${x + 77} ${y + 26})"/><circle cx="${x + 77}" cy="${y + 26}" r="2" fill="#222"/>`
    + `<rect x="${x + 110}" y="${y + 26}" width="14" height="16" fill="#8d979e"/>`
    + T(x + 20, y + 76, p.id, 'air-id');
}

function realFlow(p: AirPart, rig: AirRig): string {
  const c = p.x + 20;
  const y = p.y;
  return `<rect x="${c - 12}" y="${y + 2}" width="24" height="24" rx="3" fill="url(#air-alu)" stroke="#767f86"/><rect x="${c - 9}" y="${y + 24}" width="18" height="18" rx="3" fill="#2f73b8" stroke="#1c4f83"/>`
    + `<g transform="rotate(${((rig.st.set[p.id] ?? 10) * 80).toFixed(0)} ${c + 22} ${y + 14})"><circle cx="${c + 22}" cy="${y + 14}" r="9" fill="#c9a64a" stroke="#7a6120"/><path d="M${c + 15} ${y + 14}h14" stroke="#5c4812" stroke-width="2.5"/></g>`
    + T(c + 38, y + 34, p.id, 'air-id', 'start');
}

/* ------------------------------------------------------------------ all of it */

const DEFS = '<defs><linearGradient id="air-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#aab2b8"/><stop offset=".3" stop-color="#f2f5f7"/><stop offset="1" stop-color="#868f96"/></linearGradient><linearGradient id="air-alu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6eaed"/><stop offset="1" stop-color="#aeb6bc"/></linearGradient></defs>';

export function drawAir(rig: AirRig, style: AirStyle, o: AirDraw = {}): string {
  const ports = new Map(rig.parts.flatMap(portsOf).map((p) => [p.key, p]));
  const hosed = new Set(rig.st.hoses.flatMap((h) => [h.a, h.b]));
  const leak = rig.leak();
  let g = style === 'real' ? DEFS : '';
  for (const p of rig.parts) {
    const name = `<title>${p.id}: ${esc(PRODUCTS[p.type].name)}, ${esc(PRODUCTS[p.type].items.map((i) => i.pn).join(' + '))}</title>`;
    let body = '';
    if (p.type === 'unit') body = style === 'plan' ? planUnit(p, rig) : realUnit(p, rig);
    else if (p.type === 'flow') body = style === 'plan' ? planFlow(p) : realFlow(p, rig);
    else if (isCylinder(p.type)) body = cylinder(p, rig, style, o);
    else if (isValve(p.type)) body = style === 'plan' ? planValve(p, rig) : realValve(p, rig);
    g += `<g>${name}${body}</g>`;
  }
  for (const [key, p] of ports) {
    if (isExhaust(p.part, p.name) && !hosed.has(key)) {
      g += style === 'plan' ? `<path d="M${p.x - 7} ${p.y + 5}h14l-7 11z" class="air-box"/>` + L(`M${p.x} ${p.y}v5`) : `<rect x="${p.x - 6}" y="${p.y + 2}" width="12" height="16" rx="3" fill="#b98d3e" stroke="#7a5b20"/>`;
    }
  }
  rig.st.hoses.forEach((h, i) => {
    const a = ports.get(h.a);
    const b = ports.get(h.b);
    if (!a || !b) return;
    const d = hosePath(hosePoints(a, b, i), style === 'real');
    const bar = Math.min(rig.at(h.a), rig.at(h.b));
    const on = o.sel && o.sel.a === h.a && o.sel.b === h.b;
    g += `<g data-hose="${i}" class="air-hose${bar > 0.4 ? ' full' : ''}${on ? ' sel' : ''}"><path d="${d}" class="hit"/><path d="${d}" class="line"/></g>`;
  });
  for (const [key, p] of ports) {
    const free = !hosed.has(key);
    const dy = p.dir === 'up' ? -10 : p.dir === 'down' ? 18 : 5;
    g += `<circle cx="${p.x}" cy="${p.y}" r="${style === 'real' ? 7 : 5}" class="air-port${free ? ' free' : ''}${o.from === key ? ' from' : ''}"/>`
      + (p.part.type === 'unit' ? '' : T(p.x + (p.dir === 'right' ? 12 : 9), p.y + dy, p.name, 'air-p', 'start'));
  }
  if (leak) {
    const p = ports.get(leak);
    if (p) g += `<g class="air-leak"><path d="M${p.x} ${p.y}m-4 ${p.dir === 'up' ? -10 : 12}l-9 ${p.dir === 'up' ? -14 : 14}m13 ${p.dir === 'up' ? 14 : -14}v${p.dir === 'up' ? -18 : 18}m4 ${p.dir === 'up' ? 18 : -18}l9 ${p.dir === 'up' ? -14 : 14}"/></g>`;
  }
  const from = o.from && ports.get(o.from);
  if (from && o.to) g += `<path d="M${from.x} ${from.y}L${o.to.x.toFixed(1)} ${o.to.y.toFixed(1)}" class="air-drag"/>`;
  return g;
}
