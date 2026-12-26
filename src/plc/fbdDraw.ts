/** The picture of a Function Block Diagram: blocks, their pins, and lines that find their way around them. */

import { geom, isCounterFb, isTimerFb, pinsIn, pinsOut, type Block, type FbType, type FbdProgram, type Src } from './fbd';

export const FB_LABEL: Record<FbType, string> = {
  in: 'IN', num: '1.0', out: 'OUT', not: 'NOT', and: 'AND', or: 'OR', xor: 'XOR', sr: 'SR', rs: 'RS', r_trig: 'R_TRIG', f_trig: 'F_TRIG',
  ton: 'TON', tof: 'TOF', tp: 'TP', ctu: 'CTU', ctud: 'CTUD', gt: '>', ge: '≥', lt: '<', sel: 'SEL', limit: 'LIMIT', add: '+', sub: '−', mul: '×',
};

const esc = (x: string): string => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export interface Pt {
  x: number;
  y: number;
}
export const outAt = (x: Block, o: number): Pt => ({ x: x.x + geom(x).w, y: x.y + geom(x).outs[o] });
export const inAt = (x: Block, i: number): Pt => ({ x: x.x, y: x.y + geom(x).ins[i] });

/* ------------------------------------------------------------------ lines */

interface Seg {
  net: string;
  /** Horizontal: y = at, from a to z along x. Upright: x = at, along y. */
  flat: boolean;
  at: number;
  a: number;
  z: number;
}
export interface Line {
  /** The input it ends at: `block/pin`. */
  key: string;
  from: Src;
  pts: Pt[];
}

const segs = (net: string, pts: Pt[]): Seg[] => pts.slice(1).flatMap((p, i) => {
  const q = pts[i];
  if (p.x === q.x && p.y === q.y) return [];
  const flat = p.y === q.y;
  return [{ net, flat, at: flat ? p.y : p.x, a: Math.min(flat ? q.x : q.y, flat ? p.x : p.y), z: Math.max(flat ? q.x : q.y, flat ? p.x : p.y) }];
});

/** A way for every line: right-angled, past the blocks, and not on top of a line that carries something else. */
export function routes(blocks: readonly Block[]): Line[] {
  const boxes = blocks.map((x) => ({ x0: x.x, y0: x.y, x1: x.x + geom(x).w, y1: x.y + geom(x).h }));
  const done: Seg[] = [];
  const cost = (net: string, pts: Pt[]): number => {
    let c = pts.length * 6;
    for (const s of segs(net, pts)) {
      c += (s.z - s.a) / 10;
      for (const b of boxes) {
        const [lo, hi, near, far] = s.flat ? [b.y0, b.y1, b.x0, b.x1] : [b.x0, b.x1, b.y0, b.y1];
        if (s.at > lo - 4 && s.at < hi + 4 && s.z > near + 1 && s.a < far - 1) c += 1000;
        // Along the very edge of a block the line would look like part of it.
        else if (!s.flat && s.at >= lo - 6 && s.at <= hi + 6 && s.z > near && s.a < far) c += 60;
      }
      for (const d of done) {
        if (d.flat === s.flat) {
          if (Math.abs(d.at - s.at) < 6 && s.z > d.a - 4 && s.a < d.z + 4) c += d.net === net ? (d.at === s.at ? -4 : 30) : 200;
        } else if (d.net !== net && s.at > d.a && s.at < d.z && d.at > s.a && d.at < s.z) c += 12;
      }
    }
    return c;
  };
  const jobs = blocks.flatMap((z) => z.ins.flatMap((p, i) => {
    const a = p.from && blocks.find((x) => x.id === p.from!.id);
    return a ? [{ key: `${z.id}/${i}`, from: p.from!, p: outAt(a, p.from!.o), q: inAt(z, i) }] : [];
  }));
  // Short ones first: they have the least choice.
  jobs.sort((s, u) => Math.abs(s.q.x - s.p.x) + Math.abs(s.q.y - s.p.y) - Math.abs(u.q.x - u.p.x) - Math.abs(u.q.y - u.p.y));
  const levels = [...new Set(boxes.flatMap((b) => [b.y0 - 10, b.y0 - 16, b.y1 + 10, b.y1 + 16]))].filter((y) => y > 2);
  return jobs.map(({ key, from, p, q }) => {
    const net = `${from.id}.${from.o}`;
    let best: Pt[] = [];
    let low = Infinity;
    const attempt = (pts: Pt[]): void => {
      const c = cost(net, pts);
      if (c < low) [low, best] = [c, pts];
    };
    if (p.y === q.y && q.x > p.x) attempt([p, q]);
    for (let x = p.x + 10; x <= q.x - 10; x += 5) attempt([p, { x, y: p.y }, { x, y: q.y }, q]);
    if (low >= 60) {
      for (const xa of [10, 16, 22, 28]) {
        for (const xb of [10, 16, 22, 28]) {
          for (const y of levels) attempt([p, { x: p.x + xa, y: p.y }, { x: p.x + xa, y }, { x: q.x - xb, y }, { x: q.x - xb, y: q.y }, q]);
        }
      }
    }
    done.push(...segs(net, best));
    return { key, from, pts: best };
  });
}

/* ------------------------------------------------------------------ the picture */

export interface FbdDrawOptions {
  /** A block's id, or `block/pin` of a line. */
  sel: string | null;
  /** What hangs on each terminal: DI1 → S1. */
  sym: Record<string, string>;
  /** Pins a line in hand could go to: `block/i0`, `block/o1`. */
  open?: ReadonlySet<string>;
  /** The pin a line starts from. */
  from?: string | null;
}
export interface FbdDraw {
  svg: string;
  w: number;
  h: number;
}

export const secs = (ms: number): string => `${Number((ms / 1000).toFixed(2))} s`;

/** T1, T2…, C1…: what the blocks with a memory of time and number are called. */
export function instance(blocks: readonly Block[], x: Block): string {
  const same = isTimerFb(x.t) ? isTimerFb : isCounterFb(x.t) ? isCounterFb : null;
  return same ? `${same === isTimerFb ? 'T' : 'C'}${blocks.filter((y) => same(y.t)).indexOf(x) + 1}` : '';
}

export function drawFbd(prog: FbdProgram, o: FbdDrawOptions): FbdDraw {
  const { blocks } = prog;
  const T = (x: number, y: number, txt: string, cls: string, anchor = 'middle', ex = ''): string => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}" ${ex}>${esc(txt)}</text>`;
  let svg = '';
  const joints: string[] = [];
  const lines = routes(blocks);
  for (const l of lines) {
    const d = `M${l.pts.map((p) => `${p.x} ${p.y}`).join('L')}`;
    svg += `<g class="fb-line${o.sel === l.key ? ' selected' : ''}" data-line="${l.key}"><path class="fb-reach" d="${d}"/><path class="fb-w${prog.back.has(l.key) ? ' back' : ''}${pinsOut(blocks.find((x) => x.id === l.from.id)!)[l.from.o].kind === 'n' ? ' num' : ''}" data-net="${l.from.id}.${l.from.o}" d="${d}"/></g>`;
  }
  // A dot where lines of one output part.
  for (const net of new Set(lines.map((l) => `${l.from.id}.${l.from.o}`))) {
    const mine = lines.filter((l) => `${l.from.id}.${l.from.o}` === net);
    if (mine.length < 2) continue;
    const num = pinsOut(blocks.find((x) => x.id === mine[0].from.id)!)[mine[0].from.o].kind === 'n';
    const all = mine.flatMap((l) => segs(net, l.pts));
    const seen = new Set<string>();
    for (const l of mine) {
      for (const p of l.pts.slice(1, -1)) {
        const k = `${p.x},${p.y}`;
        if (seen.has(k)) continue;
        // Which ways lines leave this corner: three or more make a junction.
        const ways = new Set(all.flatMap((s) => {
          const [c, d] = s.flat ? [p.x, p.y] : [p.y, p.x];
          if (d !== s.at || c < s.a || c > s.z) return [];
          return [...(c > s.a ? [s.flat ? 'l' : 'u'] : []), ...(c < s.z ? [s.flat ? 'r' : 'd'] : [])];
        }));
        if (ways.size < 3) continue;
        seen.add(k);
        joints.push(`<circle class="fb-dot${num ? ' num' : ''}" data-net="${net}" cx="${p.x}" cy="${p.y}" r="3"/>`);
      }
    }
  }
  svg += joints.join('');
  for (const x of blocks) {
    const g = geom(x);
    const at = prog.order.indexOf(x) + 1;
    let s = '';
    if (x.t === 'in' || x.t === 'out') {
      const d = x.t === 'in' ? `M0 0H${g.w - 12}L${g.w} 20L${g.w - 12} 40H0Z` : `M0 0H${g.w}V40H0L12 20Z`;
      const mid = x.t === 'in' ? 25 : 35;
      const sym = o.sym[x.v] ?? '';
      s += `<path class="fb-box io" data-io="${x.id}" d="${d}"/>` + T(mid, sym ? 17 : 24, x.v || '?', `fb-v${x.v ? '' : ' unset'}${x.v.length > 5 ? ' long' : ''}`) + (sym ? T(mid, 31, sym, 'fb-n') : '');
    } else if (x.t === 'num') s += `<rect class="fb-box num" width="${g.w}" height="${g.h}" rx="9"/>` + T(g.w / 2, 14, String(Number(x.k.toFixed(4))), 'fb-v');
    else {
      s += `<rect class="fb-box" width="${g.w}" height="${g.h}" rx="3"/>`;
      const name = instance(blocks, x);
      s += name ? T(8, 14, FB_LABEL[x.t], 'fb-v', 'start') + T(g.w - 8, 14, name, 'fb-n', 'end') : T(g.w / 2, 15, FB_LABEL[x.t], `fb-v${FB_LABEL[x.t].length < 2 ? ' big' : ''}`);
      const ins = pinsIn(x);
      const outs = pinsOut(x);
      s += g.ins.map((y, i) => (ins[i].name ? T(7, y + 4, ins[i].name, 'fb-n', 'start') : '')).join('') + g.outs.map((y, i) => (outs[i].name ? T(g.w - 7, y + 4, outs[i].name, 'fb-n', 'end') : '')).join('');
      if (isTimerFb(x.t)) s += T(7, 51, 'PT', 'fb-n', 'start') + T(g.w - 7, 51, secs(x.k), 'fb-n val', 'end') + T(g.w - 7, 64, '', 'fb-n live', 'end', `data-live="${x.id}"`);
      if (isCounterFb(x.t)) s += T(7, g.h - 7, `PV ${x.k}`, 'fb-n val', 'start');
    }
    g.ins.forEach((y, i) => {
      const p = x.ins[i];
      const id = `${x.id}/i${i}`;
      s += `<g class="fb-pin${p.from ? '' : ' free'}${o.open?.has(id) ? ' open' : ''}${o.from === id ? ' from' : ''}" data-pin="${id}">` + (p.neg ? `<circle class="fb-bubble" cx="-4.5" cy="${y}" r="4.5"/>` : `<circle class="fb-end" cx="0" cy="${y}" r="3.4"/>`) + '</g>';
    });
    g.outs.forEach((y, i) => {
      const id = `${x.id}/o${i}`;
      s += `<g class="fb-pin${o.open?.has(id) ? ' open' : ''}${o.from === id ? ' from' : ''}" data-pin="${id}"><circle class="fb-end" cx="${g.w}" cy="${y}" r="3.4"/></g>`;
      if (pinsOut(x)[i].kind === 'n' && x.t !== 'num') s += T(g.w + 5, y - 5, '', 'fb-n live', 'start', `data-val="${x.id}.${i}"`);
    });
    svg += `<g class="fb-el${o.sel === x.id ? ' selected' : ''}" data-fb="${x.id}" transform="translate(${x.x} ${x.y})">${s}${T(g.w - 1, g.h + 10, String(at), 'fb-at', 'end')}</g>`;
  }
  const w = Math.max(0, ...blocks.map((x) => x.x + geom(x).w), ...lines.flatMap((l) => l.pts.map((p) => p.x)));
  const h = Math.max(0, ...blocks.map((x) => x.y + geom(x).h), ...lines.flatMap((l) => l.pts.map((p) => p.y)));
  return { svg, w: w + 60, h: h + 60 };
}

/** A block in the palette. */
export function fbIcon(t: FbType): string {
  const label = FB_LABEL[t];
  const txt = `<text x="24" y="20" text-anchor="middle" class="ld-g small"${label.length > 4 ? ' style="font-size:8.5px"' : ''}>${esc(label)}</text>`;
  const line = (x1: number, x2: number, y: number): string => `<path d="M${x1} ${y}H${x2}"/>`;
  if (t === 'in') return `<svg viewBox="0 0 48 32" class="ld-ico" aria-hidden="true"><path d="M6 6H34L42 16L34 26H6Z"/>${line(42, 48, 16)}<text x="21" y="20" text-anchor="middle" class="ld-g small">DI</text></svg>`;
  if (t === 'out') return `<svg viewBox="0 0 48 32" class="ld-ico" aria-hidden="true"><path d="M6 6H42V26H6L14 16Z"/>${line(0, 14, 16)}<text x="28" y="20" text-anchor="middle" class="ld-g small">DO</text></svg>`;
  if (t === 'num') return `<svg viewBox="0 0 48 32" class="ld-ico" aria-hidden="true"><rect x="5" y="8" width="37" height="16" rx="8"/>${line(42, 48, 16)}${txt}</svg>`;
  const two = !['not', 'r_trig', 'f_trig', 'ton', 'tof', 'tp'].includes(t);
  return `<svg viewBox="0 0 48 32" class="ld-ico" aria-hidden="true"><rect x="7" y="4" width="34" height="24" rx="2"/>${two ? line(0, 7, 11) + line(0, 7, 22) : line(0, 7, 16)}${line(41, 48, two ? 11 : 16)}${txt}</svg>`;
}
