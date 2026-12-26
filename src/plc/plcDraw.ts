/**
 * Draws the ladder diagram (with the places a new element can go) and the front of the Unipi
 * Patron S107. The diagram is drawn once per change; while the PLC runs, the screen only switches
 * classes on the parts marked data-f (power in / out of a node), data-c (a contact that lets
 * power through) and data-live (a timer's or counter's value).
 */

import { t } from '../i18n';
import { isBlock, isContact, isCounter, isTimer, targets, type El, type ElType, type Node, type Program, type Ser, type Target } from './ladder';

const CW = 84; // a contact
const BW = 132; // a timer or counter
const OUT_W = 104;
const PAD = 26; // a parallel's own lines, each side
const LEFT = 52;

interface Box {
  w: number;
  up: number;
  dn: number;
}

const blockRows = (t: ElType): number => (isTimer(t) ? 1 : t === 'ctu' ? 2 : 3);

function measure(n: Node): Box {
  if (n.k === 'el') return isBlock(n.t) ? { w: BW, up: 34, dn: 26 + blockRows(n.t) * 14 } : { w: CW, up: 34, dn: 32 };
  if (n.k === 'ser') {
    const b = n.items.map(measure);
    return { w: Math.max(44, b.reduce((s, x) => s + x.w, 0)), up: Math.max(34, ...b.map((x) => x.up)), dn: Math.max(32, ...b.map((x) => x.dn)) };
  }
  const b = n.items.map(measure);
  const h = b.reduce((s, x) => s + x.up + x.dn, 0);
  return { w: Math.max(...b.map((x) => x.w)) + 2 * PAD, up: b[0].up, dn: h - b[0].up };
}

export const secs = (ms: number): string => `${(ms / 1000).toFixed(ms % 100 ? 2 : 1)} s`;

/** How each element looks between its two bars. */
export function glyph(t: ElType, cx: number, y: number): string {
  if (isContact(t)) {
    return `<path d="M${cx - 8} ${y - 10}v20M${cx + 8} ${y - 10}v20"/>` + (t === 'nc' ? `<path d="M${cx - 10} ${y + 9}L${cx + 10} ${y - 9}"/>` : t === 'p' || t === 'n' ? `<text x="${cx}" y="${y + 4}" text-anchor="middle" class="ld-g">${t === 'p' ? 'P' : 'N'}</text>` : '');
  }
  const x = t === 'set' ? 'S' : t === 'reset' ? 'R' : '';
  return `<path d="M${cx - 8} ${y - 11}q-7 11 0 22M${cx + 8} ${y - 11}q7 11 0 22"/>` + (x ? `<text x="${cx}" y="${y + 4}" text-anchor="middle" class="ld-g">${x}</text>` : '');
}

/** The palette's little picture of an element. */
export function elIcon(t: ElType): string {
  const line = (a: number, b: number): string => `<path d="M${a} 16H${b}"/>`;
  if (isBlock(t)) return `<svg viewBox="0 0 48 32" class="ld-ico" aria-hidden="true">${line(0, 7)}${line(41, 48)}<rect x="7" y="4" width="34" height="24" rx="2"/><text x="24" y="20" text-anchor="middle" class="ld-g small">${t.toUpperCase()}</text></svg>`;
  return `<svg viewBox="0 0 48 32" class="ld-ico" aria-hidden="true">${line(0, 14)}${line(34, 48)}${glyph(t, 24, 16)}</svg>`;
}

export interface LadderDraw {
  svg: string;
  w: number;
  h: number;
  /** Where an armed element can go, in the picture's coordinates. */
  spots: { x: number; y: number; to: Target }[];
}

/** `sym`: what is wired to each input and output (DI1 → S1). `arm`: show where this kind of element fits. */
export function drawLadder(prog: Program, o: { sel: string | null; arm: ElType | null; sym: Record<string, string> }): LadderDraw {
  let s = '';
  const at = new Map<string, { x: number; y: number }>();
  const key = (to: Target): string => (to.kind === 'rung' ? 'rung' : to.kind === 'out' ? `out:${to.rung}` : `${to.kind}:${to.ser}:${to.at}`);
  const wire = (d: string, id: string, side: 0 | 1): void => void (s += `<path class="ld-w" data-f="${id}:${side}" d="${d}"/>`);
  const name = (v: string, x: number, y: number): string => (v ? `<text x="${x}" y="${y}" text-anchor="middle" class="ld-v">${v}</text>` : `<text x="${x}" y="${y}" text-anchor="middle" class="ld-v unset">?</text>`);

  const elem = (e: El, x: number, y: number): void => {
    const w = isBlock(e.t) ? BW : CW;
    const cx = x + w / 2;
    s += `<g class="ld-el${o.sel === e.id ? ' selected' : ''}" data-el="${e.id}">`;
    if (isBlock(e.t)) {
      const h = 24 + blockRows(e.t) * 14 + 6;
      wire(`M${x} ${y}h12`, e.id, 0);
      wire(`M${x + w - 12} ${y}h12`, e.id, 1);
      const row = (i: number, l: string, r: string, live = false): string => `<text x="${x + 17}" y="${y + 18 + i * 14}" class="ld-p">${l}</text><text x="${x + w - 17}" y="${y + 18 + i * 14}" text-anchor="end" class="ld-p val"${live ? ` data-live="${e.id}"` : ''}>${r}</text>`;
      s += `<rect class="ld-box" x="${x + 12}" y="${y - 15}" width="${w - 24}" height="${h - 5}" rx="2"/>` + name(e.v, cx, y - 20)
        + `<text x="${x + 17}" y="${y + 4}" class="ld-p">${isTimer(e.t) ? 'IN' : 'CU'}</text><text x="${cx}" y="${y - 2}" text-anchor="middle" class="ld-g small">${e.t.toUpperCase()}</text><text x="${x + w - 17}" y="${y + 4}" text-anchor="end" class="ld-p">Q</text>`;
      if (isTimer(e.t)) s += row(0, `PT ${secs(e.ms ?? 0)}`, '', true);
      else {
        s += row(0, `PV ${e.pv ?? 0}`, 'CV 0', true) + row(1, `R ${e.r || '–'}`, '');
        if (e.t === 'ctud') s += row(2, `CD ${e.cd || '–'}`, '');
      }
    } else {
      wire(`M${x} ${y}H${cx - 8}`, e.id, 0);
      wire(`M${cx + 8} ${y}H${x + w}`, e.id, 1);
      s += `<rect class="ld-bg" data-c="${e.id}" x="${cx - 7}" y="${y - 10}" width="14" height="20"/><g class="ld-sym">${glyph(e.t, cx, y)}</g>` + name(e.v, cx, y - 16);
      if (o.sym[e.v]) s += `<text x="${cx}" y="${y + 24}" text-anchor="middle" class="ld-n">${o.sym[e.v]}</text>`;
    }
    s += `<rect class="ld-hit" x="${x + 6}" y="${y - 32}" width="${w - 12}" height="${isBlock(e.t) ? 48 + blockRows(e.t) * 14 : 60}"/></g>`;
  };

  const series = (n: Ser, x: number, y: number, w: number): void => {
    let cx = x;
    n.items.forEach((it, i) => {
      at.set(`ser:${n.id}:${i}`, { x: cx, y });
      const b = measure(it);
      at.set(`par:${n.id}:${i}`, { x: cx + b.w / 2, y: y + b.dn });
      if (it.k === 'el') elem(it, cx, y);
      else if (it.k === 'par') {
        let by = y;
        const inner = b.w - 2 * PAD;
        it.items.forEach((br, k) => {
          const m = measure(br);
          if (k) by += m.up;
          wire(`M${cx + PAD / 2} ${by}h${PAD / 2}`, br.id, 0);
          series(br, cx + PAD, by, inner);
          wire(`M${cx + PAD + inner} ${by}h${PAD / 2}`, br.id, 1);
          if (k < it.items.length - 1) by += m.dn;
        });
        wire(`M${cx} ${y}h${PAD / 2}V${by}`, it.id, 0);
        wire(`M${cx + b.w} ${y}h${-PAD / 2}V${by}`, it.id, 1);
      }
      cx += b.w;
    });
    at.set(`ser:${n.id}:${n.items.length}`, { x: n.items.length ? cx : x + 22, y });
    if (cx < x + w) wire(`M${cx} ${y}H${x + w}`, n.id, 1);
  };

  const logicW = Math.max(CW * 2, ...prog.map((r) => measure(r.logic).w));
  const xo = LEFT + logicW + 14;
  const right = xo + OUT_W + 6;
  let y = 12;
  let rails = '';
  prog.forEach((r, i) => {
    const m = measure(r.logic);
    const ly = y + m.up;
    const armOut = o.arm === 'coil' || o.arm === 'set' || o.arm === 'reset';
    const outs = r.outs.length + (armOut && r.outs.length ? 0.6 : 0);
    const h = Math.max(m.up + m.dn, 34 + Math.max(1, outs) * 62 - 28);
    s += `<g class="ld-rung${o.sel === r.id ? ' selected' : ''}" data-rung="${r.id}"><rect x="2" y="${y}" width="${LEFT - 14}" height="${h}" rx="4"/><text x="20" y="${ly + 4}" text-anchor="middle">${i + 1}</text></g>`;
    wire(`M${LEFT - 8} ${ly}h8`, r.logic.id, 0);
    series(r.logic, LEFT, ly, logicW);
    if (r.outs.length || o.arm) wire(`M${LEFT + logicW} ${ly}H${xo}${r.outs.length > 1 ? `V${ly + (r.outs.length - 1) * 62}` : ''}`, r.logic.id, 1);
    r.outs.forEach((e, k) => {
      const oy = ly + k * 62;
      const cx = xo + OUT_W / 2;
      s += `<g class="ld-el${o.sel === e.id ? ' selected' : ''}" data-el="${e.id}">`;
      wire(`M${xo} ${oy}H${cx - 11}`, e.id, 0);
      wire(`M${cx + 11} ${oy}H${right}`, e.id, 1);
      s += `<ellipse class="ld-bg" data-c="${e.id}" cx="${cx}" cy="${oy}" rx="10" ry="10"/><g class="ld-sym">${glyph(e.t, cx, oy)}</g>` + name(e.v, cx, oy - 16) + (o.sym[e.v] ? `<text x="${cx}" y="${oy + 25}" text-anchor="middle" class="ld-n">${o.sym[e.v]}</text>` : '')
        + `<rect class="ld-hit" x="${xo + 8}" y="${oy - 32}" width="${OUT_W - 14}" height="60"/></g>`;
    });
    at.set(`out:${r.id}`, { x: xo + OUT_W / 2, y: ly + (r.outs.length ? (r.outs.length - 1) * 62 + 42 : 0) });
    y += h + 14;
  });
  at.set('rung', { x: LEFT + 36, y: y + 16 });
  const bottom = y + (o.arm ? 34 : 4);
  rails = `<path class="ld-rail" d="M${LEFT - 8} 6V${bottom}M${right} 6V${bottom}"/>`;
  const spots: LadderDraw['spots'] = [];
  let marks = '';
  if (o.arm) {
    for (const to of targets(prog, o.arm)) {
      const p = at.get(key(to));
      if (!p) continue;
      const i = spots.push({ ...p, to }) - 1;
      marks += `<g class="ld-drop" data-spot="${i}" role="button"><circle class="hit" cx="${p.x}" cy="${p.y}" r="15"/><circle cx="${p.x}" cy="${p.y}" r="9.5"/><path d="M${p.x - 5} ${p.y}h10M${p.x} ${p.y - 5}v10"/></g>`;
      if (to.kind === 'rung') marks += `<text x="${p.x + 18}" y="${p.y + 4}" class="ld-n">${t('new rung', 'nová příčka')}</text>`;
    }
  }
  return { svg: rails + s + marks, w: right + 14, h: bottom + 10, spots };
}

/* ------------------------------------------------------------------ the controller */

export const PATRON_VIEW = { w: 400, h: 132 };

/** The front of the Patron S107: its terminals with what is wired to them, and its lights. */
export function drawPatron(o: { power: boolean; di: readonly boolean[]; out: readonly boolean[]; run: boolean; blink: boolean; ins: Record<number, string>; outs: Record<number, string>; ai?: number; ao?: number; ain?: string; aout?: string }): string {
  const R = (x: number, y: number, w: number, h: number, f: string, ex = ''): string => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${ex}/>`;
  const led = (x: number, y: number, on: boolean, c: string, name: string): string => (on ? `<circle cx="${x}" cy="${y}" r="8" fill="${c}" opacity=".4"/>` : '') + `<circle cx="${x}" cy="${y}" r="3.6" fill="${on ? c : '#4a4f54'}" stroke="#15181a" stroke-width=".6"/><text x="${x}" y="${y + 14}" text-anchor="middle" class="pl-w s">${name}</text>`;
  const term = (x: number, top: boolean, name: string, live: boolean, sym = ''): string => {
    const y = top ? 16 : 98;
    return R(x - 13, y, 26, 18, '#2f9e6a', 'stroke="#1d6b47" rx="1"') + `<circle cx="${x}" cy="${y + 9}" r="4.5" fill="${live ? '#ffcf33' : '#dfe3e5'}" stroke="#1b1e20" stroke-width=".8"/>`
      + `<text x="${x}" y="${top ? 44 : 93}" text-anchor="middle" class="pl-term">${name}</text>` + (sym ? `<text x="${x}" y="${top ? 11 : 128}" text-anchor="middle" class="pl-s">${sym}</text>` : '');
  };
  let g = R(6, 26, 388, 82, '#e9eaeb', 'rx="4" stroke="#8d9296"') + R(14, 48, 372, 36, '#2f353a', 'rx="3"');
  g += `<text x="24" y="64" class="pl-logo">unipi</text><text x="24" y="77" class="pl-w s" text-anchor="start">Patron S107</text>`; // i18n-ignore (brand names)
  g += led(112, 60, o.power, '#ff5a4a', 'PWR') + led(140, 60, o.run && o.blink, '#5dff5d', 'RUN');
  g += `<text x="184" y="64" class="pl-w s" text-anchor="end">DI</text><text x="288" y="64" class="pl-w s" text-anchor="end">DO</text>`;
  for (let i = 0; i < 4; i++) g += led(198 + i * 20, 60, Boolean(o.di[i]), '#5dff5d', String(i + 1)) + led(302 + i * 20, 60, Boolean(o.out[i]), '#5dff5d', String(i + 1));
  g += term(170, true, 'DIGND', false);
  for (let i = 0; i < 4; i++) g += term(204 + i * 32, true, `DI${i + 1}`, Boolean(o.di[i]), o.ins[i + 1]);
  g += term(382, true, 'AI1', (o.ai ?? 0) > 0.05, o.ain) + term(328, true, 'AO1', (o.ao ?? 0) > 0.05, o.aout) + term(355, true, 'AGND', false);
  g += term(96, false, 'FBD', false);
  for (let i = 0; i < 4; i++) g += term(130 + i * 32, false, `DO${i + 1}`, Boolean(o.out[i]), o.outs[i + 1]);
  g += term(260, false, 'DOGND', false) + term(320, false, 'GND', false) + term(354, false, '+24V', o.power);
  return g;
}

/** What a running timer or counter shows. */
export function liveText(e: El, x: { et?: number; cv?: number }): string {
  return isCounter(e.t) ? `CV ${x.cv ?? 0}` : `${((x.et ?? 0) / 1000).toFixed(1)}`;
}
