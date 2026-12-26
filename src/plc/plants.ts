/**
 * The machines a PLC program controls: what its inputs see (buttons, switches, sensors), what its
 * outputs move, how it behaves in time, and its picture. Four inputs and four outputs, as many as
 * the Unipi Patron S107 has.
 */

import { t } from '../i18n';
import type { NetVar } from '../net/net';

/** A machine's state: plain numbers (0 / 1 for what is on or off). */
export type PlantState = Record<string, number>;

export interface Io {
  /** 1–4: DI1… or DO1…. */
  n: number;
  /** What it is called on the drawing: S1, K1, H1. */
  sym: string;
  name: string;
}

/** Something the player works by hand on the picture. */
export interface Control {
  key: string;
  label: string;
  /** Held down (a push-button), tapped over (a switch), or a step up or down of a knob. */
  kind: 'hold' | 'tap' | 'step';
  /** For a step: which number it moves (0–10), and by how much. */
  of?: string;
  by?: number;
}

/** An analog terminal (AI1 or AO1): 0–10 V, and what the volts stand for. */
export interface Analog {
  sym: string;
  name: string;
}

export interface PlantNet {
  /** What a program knows of them, with the line of the PLC's table that is right for each. */
  vars: NetVar[];
  /** Lines of the table that no program sees: written all the time (watchdogs). */
  sets?: NetVar[];
  /** What each node is (net.ts, NetModel). */
  models: Record<string, string>;
  /** A device's registers now, by its node's id. */
  regs(s: PlantState, node: string): Map<number, number>;
  /** An order arrives that the device takes (checked before: net.ts, refuses). */
  write(s: PlantState, node: string, addr: number, value: number): void;
  /** Its cable, or the PLC's, is out. */
  silent?(s: PlantState, node: string): boolean;
  /** The PLC has just spoken to it. */
  hear?(s: PlantState, node: string): void;
}
/** Every line of the PLC's table. */
export const tableRows = (n: PlantNet): NetVar[] => [...n.vars, ...(n.sets ?? [])];

export interface Plant {
  id: string;
  title: string;
  inputs: Io[];
  outputs: Io[];
  ain?: Analog;
  aout?: Analog;
  controls: Control[];
  /** Devices of the machine that are worked over the network. */
  net?: PlantNet;
  fresh(): PlantState;
  /** What the PLC's inputs see: true = 24 V on the terminal. */
  read(s: PlantState): boolean[];
  /** Volts on AI1. */
  ai?(s: PlantState): number;
  /** Move the machine on by dt ms with these outputs (`ao`: volts on AO1). */
  step(s: PlantState, out: readonly boolean[], dt: number, ao?: number): void;
  /** The output (1–4) that rings a bell. */
  bell?: number;
  /** What went wrong with the machine, if anything did. */
  fault?(s: PlantState): string | null;
  /** The picture, in a 400 × 250 box. Controls carry data-ctl. */
  draw(s: PlantState, out: readonly boolean[], ao?: number): string;
}

export const VIEW = { w: 400, h: 250 };

/* ------------------------------------------------------------------ drawing helpers */

export const T = (x: number, y: number, txt: string, cls = 'pl-t', anchor = 'middle'): string => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${txt}</text>`;
export const R = (x: number, y: number, w: number, h: number, fill: string, ex = ''): string => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${h}" fill="${fill}" ${ex}/>`;
const glow = (x: number, y: number, r: number, c: string): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".35"/>`;

export type Tint = 'green' | 'red' | 'white' | 'yellow' | 'blue' | 'black';
const TINT: Record<Tint, [on: string, off: string]> = {
  green: ['#4cff6a', '#2c6b38'], red: ['#ff5145', '#7d2822'], white: ['#ffffff', '#9a9c9e'], yellow: ['#ffcf33', '#80681c'], blue: ['#5bb0ff', '#28527c'], black: ['#3a3d40', '#202224'],
};
const FACE: Record<Tint, string> = { green: '#2e9e3e', red: '#d32f2f', white: '#e8e8e6', yellow: '#e0b020', blue: '#2f73b8', black: '#2b2e31' };

export function button(key: string, x: number, y: number, c: Tint, down: boolean, sym: string, name: string): string {
  return `<g data-ctl="${key}" class="pl-ctl"><title>${sym} ${name}: ${t('hold to press', 'podrž pro stisk')}</title><rect x="${x - 26}" y="${y - 22}" width="52" height="62" fill="transparent"/>`
    + `<circle cx="${x}" cy="${y}" r="17" fill="#c9cdd0" stroke="#6d7378"/><circle cx="${x}" cy="${y + (down ? 1 : 0)}" r="${down ? 11.5 : 13}" fill="${FACE[c]}" stroke="${down ? '#000' : '#fff'}" stroke-opacity=".5" stroke-width="1.5"/>`
    + T(x, y + 29, sym, 'pl-s') + T(x, y + 40, name) + '</g>';
}

export function knob(key: string, x: number, y: number, on: boolean, sym: string, name: string): string {
  return `<g data-ctl="${key}" class="pl-ctl"><title>${sym} ${name}: ${t('tap to turn', 'klepnutím otočíš')}</title><rect x="${x - 26}" y="${y - 22}" width="52" height="62" fill="transparent"/>`
    + `<circle cx="${x}" cy="${y}" r="17" fill="#c9cdd0" stroke="#6d7378"/><circle cx="${x}" cy="${y}" r="13" fill="#24272a"/>`
    + `<g transform="rotate(${on ? 45 : -45} ${x} ${y})"><rect x="${x - 3.5}" y="${y - 13}" width="7" height="26" rx="3" fill="#4a4f54"/><rect x="${x - 1}" y="${y - 12}" width="2" height="9" fill="#fff"/></g>`
    + T(x - 17, y - 14, '0', 'pl-n') + T(x + 17, y - 14, 'I', 'pl-n') + T(x, y + 29, sym, 'pl-s') + T(x, y + 40, name) + '</g>';
}

export function lamp(x: number, y: number, c: Tint, on: boolean, sym: string, name: string): string {
  return (on ? glow(x, y, 27, TINT[c][0]) : '') + `<circle cx="${x}" cy="${y}" r="16" fill="#c9cdd0" stroke="#6d7378"/><circle cx="${x}" cy="${y}" r="12.5" fill="${TINT[c][on ? 0 : 1]}" stroke="#111" stroke-opacity=".4"/>`
    + (on ? `<ellipse cx="${x - 4}" cy="${y - 5}" rx="4" ry="2.5" fill="#fff" opacity=".7"/>` : '') + T(x, y + 29, sym, 'pl-s') + T(x, y + 40, name);
}

export function motor(x: number, y: number, turn: number, on: boolean, sym: string, name: string, fan = false): string {
  const a = (turn % 360).toFixed(0);
  return `<circle cx="${x}" cy="${y}" r="19" fill="${on ? '#4f86b8' : '#7d868d'}" stroke="#333"/>`
    + `<g transform="rotate(${a} ${x} ${y})">${(fan ? [0, 120, 240] : [0, 90, 180, 270]).map((k) => (fan ? `<ellipse cx="${x}" cy="${y - 9}" rx="4.5" ry="8" fill="#e8ecef" transform="rotate(${k} ${x} ${y})"/>` : `<rect x="${x - 1.5}" y="${y - 15}" width="3" height="9" fill="#e8ecef" transform="rotate(${k} ${x} ${y})"/>`)).join('')}<circle cx="${x}" cy="${y}" r="3.5" fill="#222"/></g>`
    + T(x, y + 32, sym, 'pl-s') + T(x, y + 43, name);
}

export function horn(x: number, y: number, on: boolean, sym: string, name: string): string {
  return `<path d="M${x - 14} ${y - 5}h9l12 -9v28l-12 -9h-9z" fill="${on ? '#ffcf33' : '#7d868d'}" stroke="#333"/>`
    + (on ? [6, 11, 16].map((r) => `<path d="M${x + 7 + r * 0.6} ${y - r}a${r * 1.4} ${r * 1.4} 0 0 1 0 ${2 * r}" fill="none" stroke="#e0a020" stroke-width="2"/>`).join('') : '')
    + T(x, y + 32, sym, 'pl-s') + T(x, y + 43, name);
}

/** A knob from 0 to 10 V, with − and + to turn it. */
function dial(key: string, x: number, y: number, v: number, sym: string, name: string): string {
  const step = (k: string, dx: number, c: string): string => `<g data-ctl="${key}${k}" class="pl-ctl"><title>${sym} ${name}: ${k}1 V</title><rect x="${x + dx - 14}" y="${y - 18}" width="28" height="36" fill="transparent"/><circle cx="${x + dx}" cy="${y}" r="10" fill="#fff" stroke="#6d7378"/><text x="${x + dx}" y="${y + 5}" font-size="15" text-anchor="middle" fill="#222">${c}</text></g>`;
  return `<circle cx="${x}" cy="${y}" r="15" fill="#24272a" stroke="#6d7378" stroke-width="2"/><line x1="${x}" y1="${y}" x2="${x}" y2="${y - 13}" stroke="#fff" stroke-width="2.5" transform="rotate(${(v * 27 - 135).toFixed(0)} ${x} ${y})"/>`
    + step('-', -30, '−') + step('+', 30, '+') + T(x, y - 21, `${v.toFixed(1)} V`, 'pl-n') + T(x, y + 29, sym, 'pl-s') + T(x, y + 40, name);
}
const dialSteps = (key: string, sym: string): Control[] => [{ key: `${key}-`, label: `${sym} −`, kind: 'step', of: key, by: -1 }, { key: `${key}+`, label: `${sym} +`, kind: 'step', of: key, by: 1 }];

/** A round meter, 0–10. */
function gauge(x: number, y: number, v: number, sym: string, name: string): string {
  let g = `<circle cx="${x}" cy="${y}" r="21" fill="#fff" stroke="#333" stroke-width="2"/>`;
  for (let i = 0; i <= 10; i += 2) g += `<line x1="${x}" y1="${y - 19}" x2="${x}" y2="${y - 14}" stroke="#333" transform="rotate(${i * 24 - 120} ${x} ${y})"/>`;
  return g + `<line x1="${x}" y1="${y + 4}" x2="${x}" y2="${y - 16}" stroke="#c62828" stroke-width="2" transform="rotate(${(v * 24 - 120).toFixed(1)} ${x} ${y})"/><circle cx="${x}" cy="${y}" r="2.5" fill="#222"/>` + T(x, y + 16, v.toFixed(1), 'pl-n') + T(x, y + 32, sym, 'pl-s') + T(x, y + 43, name);
}

/* ------------------------------------------------------------------ the operator panel */

export interface PanelIn {
  sym: string;
  name: string;
  kind: 'button' | 'switch';
  /** A break contact: 24 V until it is pressed. */
  nc?: boolean;
  tint?: Tint;
  /** Also offer to cut its wire. */
  cut?: boolean;
}
export interface PanelOut {
  sym: string;
  name: string;
  kind: 'lamp' | 'motor' | 'fan' | 'horn';
  /** It is a bell: it can be heard. */
  bell?: boolean;
  tint?: Tint;
}

/** What a panel can have on the analog terminals. */
export interface PanelAnalog {
  /** A knob on AI1. */
  knob?: Analog;
  /** A fan, or a meter, on AO1. */
  out?: Analog & { kind: 'fan' | 'gauge' };
}

/** Buttons and switches on DI1…, lights, motors and horns on DO1…: a control panel. */
export function panel(id: string, title: string, ins: PanelIn[], outs: PanelOut[], an: PanelAnalog = {}): Plant {
  const xs = (n: number): number[] => Array.from({ length: n }, (_, i) => 200 + (i - (n - 1) / 2) * 88);
  const cut = ins.findIndex((x) => x.cut);
  return {
    id,
    title,
    inputs: ins.map((x, i) => ({ n: i + 1, sym: x.sym, name: `${x.name} (${x.kind === 'switch' ? (x.nc ? t('contact, NC: 0 at I', 'kontakt, rozpínací: v poloze I je 0') : t('switch', 'přepínač')) : x.nc ? t('button, NC', 'tlačítko, rozpínací') : t('button, NO', 'tlačítko, spínací')})` })),
    outputs: outs.map((x, i) => ({ n: i + 1, sym: x.sym, name: x.name })),
    controls: [...ins.map((x, i): Control => ({ key: `i${i + 1}`, label: `${x.sym} ${x.name}`, kind: x.kind === 'switch' ? 'tap' : 'hold' })), ...(cut >= 0 ? [{ key: 'cut', label: t(`Cut the wire of ${ins[cut].sym}`, `Přestřihnout vodič k ${ins[cut].sym}`), kind: 'tap' } as Control] : []), ...(an.knob ? dialSteps('pot', an.knob.sym) : [])],
    ...(outs.some((x) => x.bell) && { bell: outs.findIndex((x) => x.bell) + 1 }),
    ain: an.knob,
    aout: an.out,
    fresh: (): PlantState => (an.knob ? { pot: 0 } : {}),
    ...(an.knob && { ai: (s: PlantState) => s.pot }),
    read: (s) => ins.map((x, i) => (i === cut && s.cut ? false : Boolean(s[`i${i + 1}`]) !== Boolean(x.nc))),
    step(s, out, dt, ao = 0) {
      if (an.out?.kind === 'fan') s.fan = ((s.fan ?? 0) + ao * dt * 0.09) % 360;
      outs.forEach((x, i) => {
        if (x.kind !== 'motor' && x.kind !== 'fan') return;
        // A motor runs up and coasts down.
        const v = s[`v${i}`] ?? 0;
        s[`v${i}`] = out[i] ? Math.min(1, v + dt / 400) : Math.max(0, v - dt / 700);
        s[`a${i}`] = ((s[`a${i}`] ?? 0) + s[`v${i}`] * dt * 0.7) % 360;
      });
    },
    draw(s, out, ao = 0) {
      const yo = 62;
      const yi = 168;
      let g = R(14, 10, 372, 230, '#dfe2e4', 'rx="8" stroke="#8d9296"') + `<line x1="30" y1="124" x2="370" y2="124" stroke="#b4b9bd"/>`;
      xs(outs.length + (an.out ? 1 : 0)).forEach((x, i) => {
        const o = outs[i];
        if (!o) {
          g += an.out!.kind === 'fan' ? motor(x, yo, s.fan ?? 0, ao > 0, an.out!.sym, `${an.out!.name} ${ao.toFixed(1)} V`, true) : gauge(x, yo, ao, an.out!.sym, an.out!.name);
          return;
        }
        g += o.kind === 'lamp' ? lamp(x, yo, o.tint ?? 'green', Boolean(out[i]), o.sym, o.name)
          : o.kind === 'horn' ? horn(x, yo, Boolean(out[i]), o.sym, o.name)
            : motor(x, yo, s[`a${i}`] ?? 0, Boolean(out[i]), o.sym, o.name, o.kind === 'fan');
      });
      xs(ins.length + (an.knob ? 1 : 0)).forEach((x, i) => {
        const b = ins[i];
        if (!b) {
          g += dial('pot', x, yi, s.pot, an.knob!.sym, an.knob!.name);
          return;
        }
        const on = Boolean(s[`i${i + 1}`]);
        g += b.kind === 'switch' ? knob(`i${i + 1}`, x, yi, on, b.sym, b.name) : button(`i${i + 1}`, x, yi, b.tint ?? (b.nc ? 'red' : 'green'), on, b.sym, b.name + (b.nc ? ' (NC)' : ''));
        if (i === cut) {
          g += `<g data-ctl="cut" class="pl-ctl"><title>${s.cut ? t('Mend the wire', 'Opravit vodič') : t(`Cut the wire of ${b.sym}`, `Přestřihnout vodič k ${b.sym}`)}</title>${R(x - 40, yi + 48, 80, 17, s.cut ? '#c62828' : '#fff', 'rx="4" stroke="#8d9296"')}`
            + `<text x="${x}" y="${yi + 60}" text-anchor="middle" font-size="9" fill="${s.cut ? '#fff' : '#333'}">${s.cut ? t('✂ wire cut', '✂ přestřiženo') : t('✂ cut the wire', '✂ přestřihnout')}</text></g>`;
        }
      });
      return g;
    },
  };
}

/* ------------------------------------------------------------------ the gate */

/** A roller gate: a motor that lifts and one direction that lowers, a limit switch at each end (NC). */
export function gate(id: string, auto = false): Plant {
  const TRAVEL = 4000;
  const S1 = auto ? t('open', 'otevřít') : t('UP', 'NAHORU');
  return {
    id,
    title: t('Roller gate', 'Rolovací vrata'),
    inputs: [
      { n: 1, sym: 'S1', name: auto ? t('button OPEN (NO)', 'tlačítko OTEVŘÍT (spínací)') : t('button UP (NO)', 'tlačítko NAHORU (spínací)') },
      auto ? { n: 2, sym: 'B1', name: t('light barrier: on while something stands in the gate', 'světelná závora: sepnutá, když ve vratech něco stojí') } : { n: 2, sym: 'S2', name: t('button DOWN (NO)', 'tlačítko DOLŮ (spínací)') },
      { n: 3, sym: 'S3', name: t('top limit switch (NC: off when the gate is up)', 'horní koncový spínač (rozpínací: vypne, když jsou vrata nahoře)') },
      { n: 4, sym: 'S4', name: t('bottom limit switch (NC: off when the gate is down)', 'dolní koncový spínač (rozpínací: vypne, když jsou vrata dole)') },
    ],
    outputs: [{ n: 1, sym: 'K1', name: t('motor up', 'motor nahoru') }, { n: 2, sym: 'K2', name: t('motor down', 'motor dolů') }],
    controls: [{ key: 's1', label: `S1 ${S1}`, kind: 'hold' }, auto ? { key: 's2', label: t('B1 stand in the gate', 'B1 postavit se do vrat'), kind: 'tap' } : { key: 's2', label: t('S2 DOWN', 'S2 DOLŮ'), kind: 'hold' }],
    // pos: 0 = down, 1 = up. jam: driven past an end; both: both directions at once.
    fresh: () => ({ pos: 0 }),
    read: (s) => [Boolean(s.s1), Boolean(s.s2), s.pos < 1, s.pos > 0],
    step(s, out, dt) {
      if (out[0] && out[1]) s.both = 1;
      const d = out[0] && out[1] ? 0 : out[0] ? 1 : out[1] ? -1 : 0;
      const p = s.pos + (d * dt) / TRAVEL;
      // A moment of push at the end is the scan and the contactor; longer is a motor fighting the stop.
      s.push = (d > 0 && p > 1) || (d < 0 && p < 0) ? (s.push ?? 0) + dt : 0;
      if (s.push > 300) s.jam = 1;
      s.pos = Math.min(1, Math.max(0, p));
      if (d < 0 && s.s2 && auto && s.pos < 0.75 && s.pos > 0) s.hit = (s.hit ?? 0) + dt;
    },
    fault: (s) => (s.both
      ? t('K1 and K2 were on together: two phases shorted. Lock them out against each other.', 'K1 a K2 byly zapnuté současně: zkrat mezi fázemi. Zablokuj je navzájem.')
      : s.jam ? t('The motor pushed on past the end: its limit switch did not stop it.', 'Motor tlačil dál i na konci: koncový spínač ho nezastavil.')
        : (s.hit ?? 0) > 100 ? t('The gate came down on whoever stood in it.', 'Vrata sjela na toho, kdo v nich stál.') : null),
    draw(s, out) {
      const top = 44;
      const H = 150;
      const h = H * (1 - s.pos);
      let g = R(0, 0, 400, 250, '#b9c4cc') + R(0, 194, 400, 56, '#8b8f86') + R(96, 22, 208, 172, '#a89a86') + R(116, top, 168, H, '#39424a');
      if (auto && s.s2) g += `<circle cx="200" cy="138" r="9" fill="#f0c9a0"/>${R(189, 148, 22, 30, '#2f73b8', 'rx="6"')}${R(191, 176, 7, 18, '#333')}${R(202, 176, 7, 18, '#333')}`;
      g += R(116, top, 168, Number(h.toFixed(1)), '#d8dcdf', 'stroke="#7d8388"');
      for (let y = 12; y < h; y += 12) g += `<line x1="116" y1="${(top + h - y).toFixed(1)}" x2="284" y2="${(top + h - y).toFixed(1)}" stroke="#9aa1a6"/>`;
      g += R(108, 24, 184, 20, '#6b7278', 'rx="4"') + T(200, 38, out[0] && !out[1] ? '▲ K1' : out[1] && !out[0] ? '▼ K2' : out[0] ? '⚡' : 'M', 'pl-w');
      const lim = (y: number, on: boolean, sym: string): string => R(286, y, 14, 12, on ? '#4cff6a' : '#6a6f73', 'stroke="#333"') + T(318, y + 10, sym, 'pl-s');
      g += lim(46, s.pos < 1, 'S3') + lim(180, s.pos > 0, 'S4');
      if (auto) g += `<circle cx="112" cy="168" r="4" fill="#333"/><line x1="112" y1="168" x2="${s.s2 ? 189 : 288}" y2="168" stroke="#ff5145" stroke-dasharray="4 3"/>` + T(94, 172, 'B1', 'pl-s', 'end');
      g += button('s1', 48, 80, auto ? 'green' : 'white', Boolean(s.s1), 'S1', S1);
      g += auto
        ? `<g data-ctl="s2" class="pl-ctl"><title>${t('Step into the gate, or out of it', 'Vstup do vrat, nebo z nich odejdi')}</title>${R(12, 140, 72, 34, s.s2 ? '#2f73b8' : '#fff', 'rx="5" stroke="#6d7378"')}<text x="48" y="155" font-size="9.5" text-anchor="middle" fill="${s.s2 ? '#fff' : '#222'}">${s.s2 ? t('Step out', 'Odejít') : t('Stand in', 'Postavit se')}</text><text x="48" y="167" font-size="9.5" text-anchor="middle" fill="${s.s2 ? '#fff' : '#222'}">${s.s2 ? t('of the gate', 'z vrat') : t('the gate', 'do vrat')}</text></g>`
        : button('s2', 48, 156, 'black', Boolean(s.s2), 'S2', t('DOWN', 'DOLŮ'));
      return g;
    },
  };
}

/* ------------------------------------------------------------------ the tank */

/** A tank someone keeps drawing water from: a pump fills it, two floats say how full it is. */
export function tank(id: string): Plant {
  const LOW = 0.3;
  const HIGH = 0.8;
  return {
    id,
    title: t('Water tank', 'Nádrž s vodou'),
    inputs: [
      { n: 1, sym: 'B1', name: t('lower float: on while the water is above it', 'dolní plovák: sepnutý, když je voda nad ním') },
      { n: 2, sym: 'B2', name: t('upper float: on while the water is above it', 'horní plovák: sepnutý, když je voda nad ním') },
    ],
    outputs: [{ n: 1, sym: 'M1', name: t('pump that fills the tank', 'čerpadlo, které nádrž plní') }],
    controls: [{ key: 'tap', label: t('Tap open / closed', 'Kohout otevřený / zavřený'), kind: 'tap' }],
    fresh: () => ({ level: 0.1, tap: 1, starts: 0, on: 0, min: 0.1, max: 0.1 }),
    read: (s) => [s.level > LOW, s.level > HIGH],
    step(s, out, dt) {
      if (out[0] && !s.on) s.starts++;
      s.on = out[0] ? 1 : 0;
      s.level = Math.max(0, Math.min(1, s.level + (out[0] ? dt / 6000 : 0) - (s.tap ? dt / 16000 : 0)));
      if (s.level >= 1) s.over = 1;
      s.a = ((s.a ?? 0) + (out[0] ? dt * 0.7 : 0)) % 360;
    },
    fault: (s) => (s.over ? t('The tank ran over.', 'Nádrž přetekla.') : null),
    draw(s, out) {
      const [x, y, w, h] = [130, 30, 170, 170];
      const wy = y + h * (1 - s.level);
      const fl = (lv: number, sym: string, on: boolean): string => {
        const fy = y + h * (1 - lv);
        return `<line x1="${x + w}" y1="${fy}" x2="${x + w - 30}" y2="${fy + (on ? -6 : 9)}" stroke="#333" stroke-width="2"/><ellipse cx="${x + w - 36}" cy="${fy + (on ? -8 : 12)}" rx="10" ry="6" fill="${on ? '#ffcf33' : '#c9a227'}" stroke="#333"/><circle cx="${x + w + 8}" cy="${fy}" r="4.5" fill="${on ? '#4cff6a' : '#6a6f73'}" stroke="#333"/>` + T(x + w + 24, fy + 4, sym, 'pl-s');
      };
      return R(0, 0, 400, 250, '#e3e8ea') + R(x, y, w, h, '#f6f9fa') + R(x, wy, w, Number((y + h - wy).toFixed(1)), '#5aaee0')
        + `<path d="M${x} ${y - 4}V${y + h}H${x + w}V${y - 4}" fill="none" stroke="#4a5055" stroke-width="4"/>`
        + `<path d="M60 176V20H${x + 26}V${y + 4}" fill="none" stroke="#7d868d" stroke-width="7"/>` + (out[0] ? R(x + 23, y + 4, 6, Math.max(0, wy - y - 4), '#5aaee0') : '')
        + motor(60, 186, s.a ?? 0, Boolean(out[0]), 'M1', t('pump', 'čerpadlo')) + fl(LOW, 'B1', s.level > LOW) + fl(HIGH, 'B2', s.level > HIGH)
        + `<path d="M${x + w} ${y + h - 10}h34" stroke="#7d868d" stroke-width="7"/>` + (s.tap ? R(x + w + 31, y + h - 6, 5, 40, '#5aaee0') : '')
        + `<g data-ctl="tap" class="pl-ctl"><title>${t('Open or close the tap', 'Otevřít nebo zavřít kohout')}</title><rect x="${x + w + 4}" y="${y + h - 34}" width="44" height="44" fill="transparent"/><circle cx="${x + w + 22}" cy="${y + h - 10}" r="7" fill="#c62828"/><rect x="${x + w + (s.tap ? 11 : 20)}" y="${y + h - (s.tap ? 12.5 : 22)}" width="${s.tap ? 22 : 5}" height="${s.tap ? 5 : 22}" fill="#8d1f1f"/></g>` + T(x + w + 66, y + h + 2, t('tap', 'kohout'));
    },
  };
}

/* ------------------------------------------------------------------ the belt */

/** Parts ride on a belt, fall past a light barrier and land in a box. */
export function belt(id: string, auto = false): Plant {
  const GAP = 62; // px between parts
  const END = 262;
  const V = 60 / 1000; // px per ms
  return {
    id,
    title: t('Belt and boxes', 'Pás a krabice'),
    inputs: auto
      ? [{ n: 1, sym: 'S1', name: t('switch: belt on', 'přepínač: pás zapnutý') }, { n: 3, sym: 'B1', name: t('light barrier: on while a part falls past', 'světelná závora: sepnutá, když kolem padá díl') }]
      : [
        { n: 1, sym: 'S1', name: t('button START (NO)', 'tlačítko START (spínací)') },
        { n: 2, sym: 'S2', name: t('button STOP (NC)', 'tlačítko STOP (rozpínací)') },
        { n: 3, sym: 'B1', name: t('light barrier: on while a part falls past', 'světelná závora: sepnutá, když kolem padá díl') },
        { n: 4, sym: 'S4', name: t('button NEW BOX (NO)', 'tlačítko NOVÁ KRABICE (spínací)') },
      ],
    outputs: [{ n: 1, sym: 'M1', name: t('belt motor', 'motor pásu') }, { n: 2, sym: auto ? 'Y1' : 'H1', name: auto ? t('box changer: pushes the full box away', 'výměník: odsune plnou krabici') : t('light BOX FULL', 'světlo PLNÁ KRABICE') }],
    controls: auto ? [{ key: 's1', label: t('S1 belt', 'S1 pás'), kind: 'tap' }] : [{ key: 's1', label: 'S1 START', kind: 'hold' }, { key: 's2', label: 'S2 STOP', kind: 'hold' }, { key: 's4', label: t('S4 NEW BOX', 'S4 NOVÁ KRABICE'), kind: 'hold' }],
    // off: how far the belt has run since the last part fell; fall: ms the part has been falling (0 = none); box: parts in the box; last: parts in the box taken away last.
    fresh: () => ({ off: 0, fall: 0, box: 0, boxes: 0, last: 0, min: 0, max: 0 }),
    read: (s) => {
      const beam = s.fall > 80 && s.fall < 200;
      return auto ? [Boolean(s.s1), false, beam, false] : [Boolean(s.s1), !s.s2, beam, Boolean(s.s4)];
    },
    step(s, out, dt) {
      if (s.fall) {
        s.fall += dt;
        if (s.fall > 350) {
          s.fall = 0;
          // Nobody holds a box under a changer that is moving.
          if (auto && out[1] && (s.held ?? 0) > 500) s.spill = 1;
          else s.box++;
        }
      }
      if (out[0]) {
        s.off += V * dt;
        if (s.off >= GAP) {
          s.off -= GAP;
          s.fall = 1;
        }
      }
      const change = auto ? out[1] : Boolean(s.s4);
      if (change && !s.chg) s.held = 0;
      if (change) s.held = (s.held ?? 0) + dt;
      // By hand at once; the changer needs a second for its stroke.
      if (change && !s.done && (s.held ?? 0) >= (auto ? 1000 : 0)) {
        s.done = 1;
        if (s.box) {
          s.last = s.box;
          s.min = s.boxes ? Math.min(s.min, s.box) : s.box;
          s.max = Math.max(s.max, s.box);
          s.boxes++;
          s.box = 0;
        }
      }
      if (!change) s.done = 0;
      s.chg = change ? 1 : 0;
    },
    fault: (s) => (s.spill ? t('A part fell while the box was being changed.', 'Díl spadl, zrovna když se měnila krabice.') : null),
    draw(s, out) {
      const y = 84;
      const part = (x: number, yy: number, r = 0): string => `<rect x="${(x - 9).toFixed(1)}" y="${(yy - 9).toFixed(1)}" width="18" height="18" rx="2" fill="#d98a3d" stroke="#7c4a18" transform="rotate(${r.toFixed(0)} ${x.toFixed(1)} ${yy.toFixed(1)})"/>`;
      let g = R(0, 0, 400, 250, '#e3e6e4') + R(0, 212, 400, 38, '#a7aca6');
      for (let x = END - GAP + s.off; x > 0; x -= GAP) g += part(x, y - 14);
      g += R(0, y - 5, END + 6, 6, '#33383c') + R(0, y + 9, END + 6, 5, '#33383c');
      for (let x = 14; x < END; x += 40) g += `<circle cx="${x}" cy="${y + 5}" r="6" fill="#9aa1a6" stroke="#333"/><line x1="${x}" y1="${y + 5}" x2="${(x + 5 * Math.cos(s.off / 6)).toFixed(1)}" y2="${(y + 5 + 5 * Math.sin(s.off / 6)).toFixed(1)}" stroke="#333"/>`;
      if (s.fall) g += part(END + 16 + s.fall * 0.04, y - 14 + (s.fall / 350) ** 1.6 * 96, s.fall * 0.25);
      const beam = s.fall > 80 && s.fall < 200;
      g += `<circle cx="${END + 4}" cy="120" r="4" fill="#333"/><circle cx="330" cy="120" r="5" fill="${beam ? '#4cff6a' : '#6a6f73'}" stroke="#333"/><line x1="${END + 8}" y1="120" x2="325" y2="120" stroke="#ff5145" stroke-dasharray="4 3"/>` + T(344, 124, 'B1', 'pl-s', 'start');
      const shift = auto && out[1] ? Math.min(1, (s.held ?? 0) / 1000) * 80 : 0;
      const bx = 254 + shift;
      g += `<path d="M${bx} 162v50h68v-50" fill="#c9a06a" stroke="#7c5a2a" stroke-width="2"/>` + `<text x="${bx + 34}" y="194" class="pl-c" text-anchor="middle">${s.box}</text>`;
      g += T(364, 226, t(`boxes: ${s.boxes}`, `krabice: ${s.boxes}`)) + (s.boxes ? T(364, 240, t(`last: ${s.last}`, `poslední: ${s.last}`)) : '');
      g += T(120, 38, `M1 ${out[0] ? '▶' : '■'}`, 'pl-s');
      if (auto) g += knob('s1', 50, 156, Boolean(s.s1), 'S1', t('belt', 'pás')) + T(210, 192, out[1] ? 'Y1 ▶' : 'Y1', 'pl-s');
      else g += button('s1', 38, 156, 'green', Boolean(s.s1), 'S1', 'START') + button('s2', 98, 156, 'red', Boolean(s.s2), 'S2', 'STOP (NC)') + button('s4', 172, 156, 'white', Boolean(s.s4), 'S4', t('NEW BOX', 'NOVÁ KR.')) + lamp(360, 40, 'red', Boolean(out[1]), 'H1', t('BOX FULL', 'PLNÁ'));
      return g;
    },
  };
}

/* ------------------------------------------------------------------ the car park */

/** A small car park: a loop in the road at the way in and at the way out, and lights at the way in. */
export function carPark(id: string): Plant {
  const DRIVE = 1500;
  const on = (ms: number): boolean => ms > 400 && ms < 900;
  return {
    id,
    title: t('Car park', 'Parkoviště'),
    inputs: [
      { n: 1, sym: 'B1', name: t('loop at the way in: on while a car crosses it', 'smyčka na vjezdu: sepnutá, když přes ni jede auto') },
      { n: 2, sym: 'B2', name: t('loop at the way out: on while a car crosses it', 'smyčka na výjezdu: sepnutá, když přes ni jede auto') },
      { n: 3, sym: 'S3', name: t('key switch RESET (empty car park)', 'klíčový spínač RESET (prázdné parkoviště)') },
    ],
    outputs: [{ n: 1, sym: 'H1', name: t('red light FULL', 'červená PLNO') }, { n: 2, sym: 'H2', name: t('green light FREE', 'zelená VOLNO') }],
    controls: [{ key: 'in', label: t('A car arrives', 'Přijede auto'), kind: 'tap' }, { key: 'out', label: t('A car leaves', 'Odjede auto'), kind: 'tap' }, { key: 's3', label: 'S3 RESET', kind: 'hold' }],
    // in / out: a car is asked for; inT / outT: ms it has been driving; cars: how many are inside.
    fresh: () => ({ cars: 0, inT: 0, outT: 0 }),
    read: (s) => [on(s.inT), on(s.outT), Boolean(s.s3), false],
    step(s, out, dt) {
      // A driver waits while the light is red; one that is already on its way drives on.
      if (s.in && !s.inT && !out[0] && s.cars < 6) s.inT = 1;
      if (s.out && !s.outT && s.cars > 0) s.outT = 1;
      if (s.out && !s.cars && !s.outT) s.out = 0;
      if (s.inT) {
        s.inT += dt;
        if (s.inT >= DRIVE) Object.assign(s, { inT: 0, in: 0, cars: s.cars + 1 });
      }
      if (s.outT) {
        s.outT += dt;
        if (s.outT >= DRIVE) Object.assign(s, { outT: 0, out: 0, cars: s.cars - 1 });
      }
      if (s.cars > 4) s.over = 1;
    },
    fault: (s) => (s.over ? t('A fifth car drove in: there are only 4 places.', 'Dovnitř vjelo páté auto: míst je jen 4.') : null),
    draw(s, out) {
      const car = (x: number, y: number, c: string, up = false): string => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})${up ? ' rotate(-90)' : ''}">${R(-17, -9, 34, 18, c, 'rx="5" stroke="#222"')}${R(-4, -7, 11, 14, '#cfe6f5', 'rx="2"')}</g>`;
      const C = ['#c0392b', '#2f73b8', '#e0b020', '#3f8f4f', '#7d5ba6', '#888'];
      let g = R(0, 0, 400, 250, '#8fae7c') + R(120, 20, 180, 210, '#6a6f73') + R(0, 60, 124, 36, '#6a6f73') + R(0, 160, 124, 36, '#6a6f73');
      for (let i = 0; i < 4; i++) g += R(236, 28 + i * 50, 58, 42, 'none', 'stroke="#fff" stroke-width="1.5"');
      const inside = s.cars - (s.outT ? 1 : 0);
      for (let i = 0; i < inside; i++) g += i < 4 ? car(264, 49 + i * 50, C[i]) : car(180, 100 + (i - 4) * 40, C[i], true);
      const loop = (y: number, o: boolean, sym: string): string => R(66, y, 26, 30, 'none', `stroke="${o ? '#4cff6a' : '#e8e8e6'}" stroke-width="2.5" rx="2"`) + T(79, y - 6, sym, 'pl-s');
      g += loop(63, on(s.inT), 'B1') + loop(163, on(s.outT), 'B2');
      if (s.inT) g += car(16 + (s.inT / DRIVE) * 150, 78, C[Math.min(5, s.cars)]);
      else if (s.in) g += car(20, 78, C[Math.min(5, s.cars)]);
      if (s.outT) g += car(170 - (s.outT / DRIVE) * 180, 178, C[Math.max(0, Math.min(5, s.cars - 1))]);
      g += R(100, 8, 18, 40, '#24272a', 'rx="4"') + (out[0] ? glow(109, 18, 13, '#ff5145') : '') + `<circle cx="109" cy="18" r="6.5" fill="${TINT.red[out[0] ? 0 : 1]}"/>` + (out[1] ? glow(109, 37, 13, '#4cff6a') : '') + `<circle cx="109" cy="37" r="6.5" fill="${TINT.green[out[1] ? 0 : 1]}"/>`;
      const btn = (key: string, y: number, label: string, busy: boolean): string => `<g data-ctl="${key}" class="pl-ctl">${R(308, y, 86, 30, busy ? '#cfd4d8' : '#fff', 'rx="5" stroke="#6d7378"')}<text x="351" y="${y + 19}" font-size="10.5" text-anchor="middle" fill="#222">${label}</text></g>`;
      g += btn('in', 24, t('Car arrives', 'Přijede auto'), Boolean(s.in)) + btn('out', 62, t('Car leaves', 'Odjede auto'), Boolean(s.out));
      return g + button('s3', 351, 130, 'blue', Boolean(s.s3), 'S3', 'RESET') + T(351, 210, t(`inside: ${s.cars}`, `uvnitř: ${s.cars}`), 'pl-c');
    },
  };
}

/* ------------------------------------------------------------------ the crossing */

/** A traffic light with one switch. */
export function trafficLight(id: string): Plant {
  return {
    id,
    title: t('Traffic light', 'Semafor'),
    inputs: [{ n: 1, sym: 'S1', name: t('switch: lights on', 'přepínač: semafor zapnutý') }],
    outputs: [{ n: 1, sym: 'H1', name: t('red', 'červená') }, { n: 2, sym: 'H2', name: t('amber', 'oranžová') }, { n: 3, sym: 'H3', name: t('green', 'zelená') }],
    controls: [{ key: 's1', label: t('S1 lights on', 'S1 semafor zapnutý'), kind: 'tap' }],
    fresh: () => ({ car: 0 }),
    read: (s) => [Boolean(s.s1), false, false, false],
    step(s, out, dt) {
      // A car waits at the line unless it is green; past the line it drives on.
      if (s.car < 0.55 || s.car > 0.58 || (out[2] && !out[0])) s.car = (s.car + dt / 3500) % 1.1;
    },
    draw(s, out) {
      const one = (y: number, i: number, c: string, off: string): string => (out[i] ? glow(292, y, 27, c) : '') + `<circle cx="292" cy="${y}" r="17" fill="${out[i] ? c : off}" stroke="#111"/>`;
      const x = s.car * 400 - 20;
      return R(0, 0, 400, 250, '#a9c4d6') + R(0, 176, 400, 74, '#5d6266') + R(250, 178, 5, 70, '#fff') + `<line x1="0" y1="213" x2="400" y2="213" stroke="#fff" stroke-dasharray="16 14" stroke-width="2"/>`
        + R(288, 130, 8, 48, '#4a4f54') + R(266, 8, 52, 130, '#24272a', 'rx="8"') + one(32, 0, '#ff3b30', '#4d1916') + one(73, 1, '#ffb300', '#4d3a0c') + one(114, 2, '#34e05a', '#123f1c')
        + T(332, 36, 'H1', 'pl-s', 'start') + T(332, 77, 'H2', 'pl-s', 'start') + T(332, 118, 'H3', 'pl-s', 'start')
        + `<g transform="translate(${x.toFixed(1)} 232)">${R(-30, -16, 60, 15, '#c0392b', 'rx="5"')}<path d="M-17 -15l7 -11h18l9 11z" fill="#cfe6f5" stroke="#8d1f1f"/><circle cx="-17" cy="0" r="6" fill="#222"/><circle cx="17" cy="0" r="6" fill="#222"/></g>`
        + knob('s1', 60, 60, Boolean(s.s1), 'S1', t('lights on', 'zapnout'));
    },
  };
}

/* ------------------------------------------------------------------ analog: the tank with a level sensor */

/** A tank whose sensor gives 0–10 V for 0–100 %. `waves`: the water is rough, and a meter in the control room (AO1) should be calm. */
export function levelTank(id: string, waves = false): Plant {
  const WAVE = 400;
  const seen = (s: PlantState): number => Math.min(1, Math.max(0, s.level + (waves ? 0.09 * Math.sin((2 * Math.PI * (s.t ?? 0)) / WAVE) : 0)));
  return {
    id,
    title: waves ? t('Rough water', 'Rozvlněná nádrž') : t('Tank with a level sensor', 'Nádrž se snímačem hladiny'),
    inputs: waves ? [] : [{ n: 1, sym: 'S1', name: t('button DOSE (NO)', 'tlačítko DÁVKA (spínací)') }],
    outputs: waves ? [] : [{ n: 1, sym: 'M1', name: t('pump that fills the tank', 'čerpadlo, které nádrž plní') }, { n: 2, sym: 'H2', name: t('red light', 'červené světlo') }],
    ain: { sym: 'B1', name: t('level sensor: 0 V empty, 10 V full', 'snímač hladiny: 0 V prázdná, 10 V plná') },
    ...(waves && { aout: { sym: 'P1', name: t('level meter in the control room, 0–10 V', 'ukazatel hladiny ve velínu, 0–10 V') } }),
    controls: [...(waves ? [] : [{ key: 's1', label: t('S1 DOSE', 'S1 DÁVKA'), kind: 'hold' } as Control]), { key: 'tap', label: t('Tap open / closed', 'Kohout otevřený / zavřený'), kind: 'tap' }],
    fresh: () => ({ level: waves ? 0.5 : 0.1, tap: waves ? 0 : 1, starts: 0, on: 0, t: 0 }),
    read: (s) => [Boolean(s.s1), false, false, false],
    ai: (s) => 10 * seen(s),
    step(s, out, dt) {
      s.t = (s.t ?? 0) + dt;
      if (out[0] && !s.on) s.starts++;
      s.on = out[0] ? 1 : 0;
      s.level = Math.max(0, Math.min(1, s.level + (out[0] ? dt / 6000 : 0) - (s.tap ? dt / 16000 : 0)));
      // Rough water comes and goes by itself: somebody else fills this one.
      if (waves && !s.tap && s.level < 0.8) s.level += dt / 40000;
      if (s.level >= 1) s.over = 1;
      s.a = ((s.a ?? 0) + (out[0] ? dt * 0.7 : 0)) % 360;
    },
    fault: (s) => (s.over ? t('The tank ran over.', 'Nádrž přetekla.') : null),
    draw(s, out, ao = 0) {
      const [x, y, w, h] = [130, 24, 150, 170];
      const wy = y + h * (1 - s.level);
      const top = waves ? `M${x} ${y + h}V${wy.toFixed(1)}${[0, 1, 2, 3, 4].map((i) => `q15 ${(-24 * Math.sin((2 * Math.PI * (s.t ?? 0)) / WAVE) * (i % 2 ? -1 : 1)).toFixed(1)} 30 0`).join('')}V${y + h}Z` : `M${x} ${y + h}V${wy.toFixed(1)}h${w}V${y + h}Z`;
      let g = R(0, 0, 400, 250, '#e3e8ea') + R(x, y, w, h, '#f6f9fa') + `<path d="${top}" fill="#5aaee0"/><path d="M${x} ${y - 4}V${y + h}H${x + w}V${y - 4}" fill="none" stroke="#4a5055" stroke-width="4"/>`;
      for (let i = 0; i <= 10; i += 2) g += `<line x1="${x + 3}" y1="${y + h - (h * i) / 10}" x2="${x + 12}" y2="${y + h - (h * i) / 10}" stroke="#333"/>` + T(x + 15, y + h - (h * i) / 10 + 3.5, `${i * 10}`, 'pl-n', 'start');
      g += R(x + w / 2 - 9, y - 16, 18, 16, '#2f353a', 'rx="2"') + `<line x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${wy.toFixed(1)}" stroke="#ff5145" stroke-dasharray="3 3"/>` + T(x + w / 2 + 14, y - 5, `B1 ${(10 * seen(s)).toFixed(1)} V`, 'pl-s', 'start');
      if (waves) g += gauge(346, 66, ao, 'P1', t('level', 'hladina'));
      else {
        g += `<path d="M52 126V14H${x + 22}V${y + 4}" fill="none" stroke="#7d868d" stroke-width="7"/>` + (out[0] ? R(x + 19, y + 4, 6, Math.max(0, wy - y - 4), '#5aaee0') : '')
          + motor(52, 136, s.a ?? 0, Boolean(out[0]), 'M1', t('pump', 'čerpadlo')) + button('s1', 346, 130, 'blue', Boolean(s.s1), 'S1', t('DOSE', 'DÁVKA')) + lamp(346, 46, 'red', Boolean(out[1]), 'H2', '');
      }
      return g + `<path d="M${x + w} ${y + h - 10}h34" stroke="#7d868d" stroke-width="7"/>` + (s.tap ? R(x + w + 31, y + h - 6, 5, 50, '#5aaee0') : '')
        + `<g data-ctl="tap" class="pl-ctl"><title>${t('Open or close the tap', 'Otevřít nebo zavřít kohout')}</title><rect x="${x + w + 2}" y="${y + h - 32}" width="42" height="42" fill="transparent"/><circle cx="${x + w + 20}" cy="${y + h - 10}" r="7" fill="#c62828"/><rect x="${x + w + (s.tap ? 9 : 18)}" y="${y + h - (s.tap ? 12.5 : 22)}" width="${s.tap ? 22 : 5}" height="${s.tap ? 5 : 22}" fill="#8d1f1f"/></g>` + T(x + w + 64, y + h + 8, t('tap', 'kohout'));
    },
  };
}

/* ------------------------------------------------------------------ analog: the oven */

/** A drying oven: AO1 sets how hard the heater works, the sensor gives 0–10 V for 0–100 °C. */
export function oven(id: string): Plant {
  return {
    id,
    title: t('Drying oven', 'Sušicí pec'),
    inputs: [{ n: 1, sym: 'S1', name: t('switch', 'přepínač') }],
    outputs: [{ n: 1, sym: 'H1', name: t('green light', 'zelené světlo') }],
    ain: { sym: 'B1', name: t('temperature sensor: 0–10 V for 0–100 °C', 'snímač teploty: 0–10 V pro 0–100 °C') },
    aout: { sym: 'E1', name: t('heater power: 0–10 V for 0–100 %', 'výkon topení: 0–10 V pro 0–100 %') },
    controls: [{ key: 's1', label: 'S1', kind: 'tap' }, { key: 'door', label: t('Open or close the door', 'Otevřít nebo zavřít dvířka'), kind: 'tap' }],
    // temp: the air; coil: the heater itself, which stays hot for a while. top: the hottest it got.
    fresh: () => ({ temp: 20, coil: 0, top: 20 }),
    read: (s) => [Boolean(s.s1), false, false, false],
    ai: (s) => s.temp / 10,
    step(s, _out, dt, ao = 0) {
      s.coil += ((ao / 10 - s.coil) * dt) / 700;
      s.temp += dt * (s.coil * 0.008 - ((s.temp - 20) * (s.door ? 2.4 : 1)) / 10000);
      s.top = Math.max(s.top, s.temp);
    },
    draw(s, out, ao = 0) {
      const hot = Math.min(1, Math.max(0, s.coil));
      let g = R(0, 0, 400, 250, '#e6e4df') + R(90, 24, 200, 176, '#8d9296', 'rx="8" stroke="#4a4f54"') + R(106, 40, 168, 124, `rgb(${Math.round(50 + hot * 130)},${Math.round(44 + hot * 26)},40)`, 'rx="4"');
      g += [0, 1, 2, 3, 4].map((i) => `<path d="M${122 + i * 30} 156q6 -8 0 -16t0 -16" fill="none" stroke="rgb(${Math.round(110 + hot * 145)},${Math.round(90 + hot * 40)},60)" stroke-width="4"/>`).join('');
      g += T(190, 96, `${s.temp.toFixed(1)} °C`, 'pl-temp') + T(190, 186, `E1 ${(ao * 10).toFixed(0)} %`, 'pl-w');
      g += s.door ? `<path d="M106 40L78 56V180L106 164Z" fill="#b9c4cc" stroke="#4a4f54"/>` : R(106, 40, 168, 124, 'none', 'rx="4" stroke="#2f353a" stroke-width="4"');
      g += `<g data-ctl="door" class="pl-ctl"><title>${t('Open or close the door', 'Otevřít nebo zavřít dvířka')}</title>${R(140, 208, 100, 30, '#fff', 'rx="5" stroke="#6d7378"')}<text x="190" y="227" font-size="11" text-anchor="middle" fill="#222">${s.door ? t('Close the door', 'Zavřít dvířka') : t('Open the door', 'Otevřít dvířka')}</text></g>`;
      // The thermometer.
      const y = 170 - s.temp * 1.3;
      g += R(40, 40, 12, 130, '#fff', 'rx="5" stroke="#4a4f54"') + R(43, Math.max(40, y), 6, Number(Math.max(2, 174 - Math.max(40, y)).toFixed(1)), '#c62828') + `<circle cx="46" cy="176" r="9" fill="#c62828" stroke="#4a4f54"/>`;
      for (const k of [0, 50, 100]) g += T(36, 174 - k * 1.3, String(k), 'pl-n', 'end');
      return g + T(46, 204, 'B1', 'pl-s') + lamp(346, 50, 'green', Boolean(out[0]), 'H1', '') + knob('s1', 346, 150, Boolean(s.s1), 'S1', '');
    },
  };
}

/* ------------------------------------------------------------------ analog: a valve driven to a place */

/** A motor valve that opens and closes; its sensor says how far it is open, 0–10 V. */
export function motorValve(id: string): Plant {
  return {
    id,
    title: t('Motor valve', 'Ventil s motorem'),
    inputs: [{ n: 1, sym: 'S1', name: t('switch: 0 a little, I a lot', 'přepínač: 0 málo, I hodně') }],
    outputs: [{ n: 1, sym: 'K1', name: t('motor opens', 'motor otevírá') }, { n: 2, sym: 'K2', name: t('motor closes', 'motor zavírá') }],
    ain: { sym: 'B1', name: t('position: 0 V closed, 10 V open', 'poloha: 0 V zavřeno, 10 V otevřeno') },
    controls: [{ key: 's1', label: 'S1', kind: 'tap' }],
    fresh: () => ({ pos: 0.5, v: 0, turns: 0, dir: 0 }),
    read: (s) => [Boolean(s.s1), false, false, false],
    ai: (s) => s.pos * 10,
    step(s, out, dt) {
      if (out[0] && out[1]) s.both = 1;
      const d = out[0] && !out[1] ? 1 : out[1] && !out[0] ? -1 : 0;
      if (d && d !== s.dir) s.turns++;
      s.dir = d;
      // The motor runs up and runs on a little.
      s.v += ((d - s.v) * dt) / 80;
      s.pos = Math.min(1, Math.max(0, s.pos + (s.v * dt) / 4000));
    },
    fault: (s) => (s.both ? t('K1 and K2 were on together: two phases shorted. Lock them out against each other.', 'K1 a K2 byly zapnuté současně: zkrat mezi fázemi. Zablokuj je navzájem.') : null),
    draw(s, out) {
      const gap = 56 * s.pos;
      let g = R(0, 0, 400, 250, '#e3e8ea') + R(20, 140, 260, 60, '#7d868d') + R(20, 146, 260, 48, '#5aaee0') + R(138, 60, 24, 84, '#4a5055') + R(118, 24, 64, 40, out[0] || out[1] ? '#4f86b8' : '#7d868d', 'rx="6" stroke="#333"');
      g += T(150, 49, out[0] ? '▲ K1' : out[1] ? '▼ K2' : 'M', 'pl-w') + R(142, 140 - gap, 16, 58, '#c0392b', 'stroke="#7d2822"');
      g += R(244, 30, 14, 100, '#fff', 'stroke="#333"') + R(246, 128 - 96 * s.pos, 10, Number((96 * s.pos).toFixed(1)), '#4cff6a') + T(251, 24, `B1 ${(s.pos * 10).toFixed(1)} V`, 'pl-s');
      return g + knob('s1', 346, 110, Boolean(s.s1), 'S1', '');
    },
  };
}
