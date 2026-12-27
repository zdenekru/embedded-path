import { BATTERY_ID, MCU_ID, type LedColor, type Part } from '../circuit/types';
import { SOCKETS } from '../mcu/uno';
import type { BenchActions, BenchState } from '../challenge/bench';
import { npnPins, potPins, rgbPins, spdtPins, timerPins, transformerPins } from '../circuit/rules';
import { REG_MODELS, fetModel, fetRoles, fetSpec, regRoles } from '../sim/analyze';
import { LAMP, LED_MODEL, LIGHT_NAMES, RELAY, ledChannels, motorSpeed } from '../sim/analyze';
import { t } from '../i18n';
import { clear, h, s } from '../ui/dom';
import { formatAmps, formatFarads, formatOhms, formatTurns, formatVolts } from '../ui/format';
import { hzText } from '../sim/scope';
import { PanZoom, type Rect } from './panzoom';

/**
 * Live schematic, laid out as a "ladder": every net is a horizontal line,
 * ordered top to bottom by voltage (battery + on top, − at the bottom),
 * and every part stands vertically between the nets its legs touch.
 * This is always correct for any circuit and shows where the voltage drops.
 *
 * The player may drag parts to tidy it up: sideways anywhere, and up or down along their own leads
 * (a part always spans the nets it connects). Net lines can be dragged up and down; the parts'
 * leads stretch to follow. Nothing here changes the circuit: that is the breadboard's job.
 */

const LEVEL_GAP = 130;
const COL_GAP = 140;
const X0 = 110;
const Y0 = 70;
/** How far left of a transistor its base lead runs before turning to the base net. */
const NPN_BASE_DX = 52;
/** Half a standing symbol's length, from its middle to where its lead leaves it. */
const LEAD_MIN = 34;
/** How far beside a symbol a lead runs when the symbol is dragged past its own net. */
const JOG_DX = 30;
const SNAP = 10;

/** Where the player put an item: its column, and how far its symbol sits below the middle of its span. */
interface Placement {
  x: number;
  dy: number;
}

interface Item {
  id: string;
  kind: 'battery' | 'resistor' | 'led' | 'switch' | 'button' | 'coil' | 'npn' | 'diode' | 'zener' | 'capacitor' | 'inductor' | 'timer' | 'xpri' | 'xsec' | 'pot' | 'ldr' | 'lamp' | 'reg' | 'meter' | 'motor' | 'fet' | 'mcu';
  label: string;
  value: string;
  /** Nets of terminal 0 and terminal 1 (for an LED: anode, cathode; for the battery: +, −). */
  nets: [string, string];
  x: number;
  part?: Part;
  /** Key into the simulation results (an RGB LED is three items sharing a part). */
  simId: string;
  color?: LedColor;
  /** Overrides the part's own `closed` (each half of a change-over switch). */
  closed?: boolean;
  /** Transistors: a PNP (the arrow points in). */
  pnp?: boolean;
  /** Transistors: the base's net (nets holds collector, emitter). Pots: the wiper's (nets holds pin 1, pin 3). */
  baseNet?: string;
  /** A 555 or a microcontroller board: its side pins and their nets (nets holds the supply), with the current out of each when it is known. */
  pins?: { name: string; net: string; out?: number }[];
}

/** What a burnt part's value reads. */
const BURNT = t('burnt out', 'spáleno');
/** LED colours as the schematic names them (a LED is feminine in Czech). */
const COLOR_NAMES: Record<LedColor, string> = { red: t('red', 'červená'), yellow: t('yellow', 'žlutá'), green: t('green', 'zelená'), blue: t('blue', 'modrá') };

/** The 555's side pins, top to bottom down the right edge of its box: pin number and name. */
const TIMER_SIDE: [number, string][] = [
  [3, 'OUT'],
  [7, 'DIS'],
  [6, 'THR'],
  [2, 'TRIG'],
  [4, 'RST'],
  [5, 'CV'],
];
const TIMER_PIN_GAP = 18;

/** The multimeter's id in the schematic (it is not a part on the board). */
const METER_ID = 'meter';
/** What the multimeter is called in the schematic, by dial position, and the letter in its circle. */
const METER_SYMBOL: Record<'V' | 'ohm' | 'mA', { name: string; letter: string }> = {
  V: { name: t('voltmeter', 'voltmetr'), letter: 'V' },
  ohm: { name: t('ohmmeter', 'ohmmetr'), letter: 'Ω' },
  mA: { name: t('ammeter', 'ampérmetr'), letter: 'A' },
};
const TIMER_LEAD_DX = 20;

export class SchematicView {
  readonly el: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly content: SVGGElement;
  private readonly pz: PanZoom;
  private lastLayoutKey = '';
  private bounds: Rect = { x: 0, y: 0, w: 600, h: 400 };
  private state: BenchState | null = null;
  /** Items the player moved, by itemKey. */
  private readonly placed = new Map<string, Placement>();
  /** Nets the player moved: their y. */
  private readonly netY = new Map<string, number>();
  private levelY = new Map<string, number>();
  /**
   * The automatic top-to-bottom order of the nets, and which nets it was made for. It is sorted by
   * voltage only when the nets change (a part or wire added or removed), so flipping a switch, a
   * relay or a 555 moves voltages but never the lines.
   */
  private netOrder: string[] = [];
  /** Items the player turned: 1 lying with its upper net's end on the left, 2 on the right. */
  private readonly turned = new Map<string, 1 | 2>();
  /** Item keys drawn in the last render, by part id. */
  private keysOf = new Map<string, Item[]>();
  private netOrderKey = '';
  /** Where each item was drawn in the last render: its column and the span of its leads. */
  private geom = new Map<string, { x: number; dy: number }>();
  /** Current flow: dots moving along the wires, + → −, faster for more current. */
  private flowOn = true;
  /** The dotted paths drawn in the last render, each with its speed (world units per second). */
  private flowPaths: { el: SVGPathElement; speed: number }[] = [];
  private flowFrame = 0;
  private drag:
    | { what: 'item'; pointerId: number; key: string; start: { x: number; y: number }; from: Placement; moved: boolean }
    | { what: 'net'; pointerId: number; net: string; start: { x: number; y: number }; fromY: number; moved: boolean }
    | null = null;

  constructor(private readonly actions: BenchActions) {
    this.content = s('g');
    this.svg = s(
      'svg',
      { class: 'sch-svg', role: 'img', 'aria-label': t('Schematic of the circuit on the breadboard', 'Schéma obvodu na nepájivém poli') },
      s('defs', {}, s('pattern', { id: 'sch-grid', width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, s('path', { class: 'sch-grid', d: 'M20 0H0V20' }))),
      s('rect', { class: 'sch-paper', x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#sch-grid)' }),
      this.content,
    );
    this.el = h('div', { class: 'sch-view' }, this.svg);
    this.svg.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as Element).closest('[data-part-id]');
      this.actions.hover(el?.getAttribute('data-part-id') ?? null);
    });
    this.svg.addEventListener('pointerleave', () => this.actions.hover(null));
    this.svg.addEventListener('pointerdown', this.onDragStart);
    this.svg.addEventListener('pointermove', this.onDragMove);
    this.svg.addEventListener('pointerup', this.endDrag);
    this.svg.addEventListener('pointercancel', this.endDrag);
    this.pz = new PanZoom(this.svg, this.bounds, {
      // A part under the pointer is dragged instead; empty paper pans.
      canStartPan: (e) => !(e.target as Element).closest('[data-item], [data-net]'),
      onPinchStart: () => this.endDrag(),
      onTap: (target) => {
        const id = target.closest('[data-part-id]')?.getAttribute('data-part-id') ?? null;
        this.actions.select(id === BATTERY_ID || id === METER_ID || id === MCU_ID ? null : id);
      },
      minWidth: 150,
      maxWidth: 3000,
    });
  }

  /** Whether a part has a symbol here that can be turned (two-terminal parts). */
  canRotate(partId: string): boolean {
    return (this.keysOf.get(partId) ?? []).some(rotatable);
  }

  /**
   * Turn a part's symbols a quarter: standing → lying (upper end left) → lying (upper end right) →
   * standing. Its ends stay on their nets; only how it is drawn changes.
   */
  rotate(partId: string): void {
    for (const it of this.keysOf.get(partId) ?? []) {
      if (!rotatable(it)) continue;
      const key = itemKey(it);
      const next = ((this.turned.get(key) ?? 0) + 1) % 3;
      if (next === 0) this.turned.delete(key);
      else this.turned.set(key, next as 1 | 2);
    }
    if (this.state) this.render(this.state);
  }

  /** Forget every part the player moved: back to the automatic layout. */
  resetLayout(): void {
    this.placed.clear();
    this.netY.clear();
    this.turned.clear();
    this.netOrderKey = '';
    this.lastLayoutKey = '';
    if (this.state) this.render(this.state);
  }

  private readonly onDragStart = (e: PointerEvent): void => {
    if (e.button !== 0 || this.drag || this.pz.isGesturing()) return;
    const start = this.pz.toWorld(e.clientX, e.clientY);
    const netEl = (e.target as Element).closest('[data-net]');
    const net = netEl?.getAttribute('data-net');
    if (net && this.levelY.has(net)) {
      this.drag = { what: 'net', pointerId: e.pointerId, net, start, fromY: this.levelY.get(net)!, moved: false };
      this.svg.setPointerCapture(e.pointerId);
      return;
    }
    const el = (e.target as Element).closest('[data-item]');
    const key = el?.getAttribute('data-item');
    const g = key ? this.geom.get(key) : undefined;
    if (!key || !g) return;
    this.drag = { what: 'item', pointerId: e.pointerId, key, start, from: { x: g.x, dy: g.dy }, moved: false };
    this.svg.setPointerCapture(e.pointerId);
  };

  private readonly onDragMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId || !this.state) return;
    const p = this.pz.toWorld(e.clientX, e.clientY);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    this.svg.classList.add('dragging');
    if (d.what === 'net') {
      this.netY.set(d.net, Math.round((d.fromY + dy) / SNAP) * SNAP);
      this.render(this.state);
      return;
    }
    // Anywhere: up, down, past its own nets and over other parts. Its leads follow.
    this.placed.set(d.key, { x: Math.round((d.from.x + dx) / SNAP) * SNAP, dy: Math.round((d.from.dy + dy) / SNAP) * SNAP });
    this.svg.classList.add('dragging');
    this.render(this.state);
  };

  private readonly endDrag = (): void => {
    if (!this.drag) return;
    if (this.svg.hasPointerCapture(this.drag.pointerId)) this.svg.releasePointerCapture(this.drag.pointerId);
    this.drag = null;
    this.svg.classList.remove('dragging');
  };

  fit(): void {
    this.pz.fit(this.bounds, 0.02);
  }

  zoom(factor: number): void {
    this.pz.zoomBy(factor);
  }

  /** Show or hide the current flow (the player's setting). */
  setFlow(on: boolean): void {
    this.flowOn = on;
    if (this.state) this.render(this.state);
  }

  /** Lays the dotted paths over the wires (under the symbols) and starts or stops the animation. */
  private drawFlow(paths: { pts: [number, number][]; i: number }[]): void {
    this.flowPaths = [];
    const layer = s('g', { class: 'sch-flow-layer', 'aria-hidden': 'true' });
    for (const p of paths) {
      const speed = flowSpeed(p.i);
      if (!speed) continue;
      // Always drawn in the direction the current flows, + → − through the parts.
      const pts = p.i < 0 ? [...p.pts].reverse() : p.pts;
      const el = s('path', { class: 'sch-flow', d: pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x} ${y}`).join(' ') }) as SVGPathElement;
      layer.append(el);
      this.flowPaths.push({ el, speed });
    }
    // Over the wires, under the symbols: the dots pass behind each part's body.
    const wires = this.content.querySelector('.sch-wires');
    if (wires) wires.after(layer);
    if (REDUCED_MOTION) {
      for (const { el, speed } of this.flowPaths) el.style.strokeDashoffset = String(-speed % FLOW_SPACING);
      return;
    }
    if (this.flowPaths.length && !this.flowFrame) this.flowFrame = requestAnimationFrame(this.animateFlow);
  }

  /** Moves the dots: each path's dash offset follows the clock, so a re-render picks up where it left off. */
  private readonly animateFlow = (now: number): void => {
    this.flowFrame = 0;
    if (!this.el.isConnected || !this.flowPaths.length) return;
    for (const { el, speed } of this.flowPaths) el.style.strokeDashoffset = String(-((speed * now) / 1000) % FLOW_SPACING);
    this.flowFrame = requestAnimationFrame(this.animateFlow);
  };

  render(state: BenchState): void {
    this.state = state;
    const { circuit, sim } = state;
    const nl = sim.netlist;
    const items: Item[] = [
      {
        id: BATTERY_ID,
        kind: 'battery',
        label: circuit.battery.supply ? 'PSU' : 'B1',
        value: circuit.battery.mystery ? '? V~' : circuit.battery.ac?.tunable ? `~ ${hzText(circuit.battery.ac.hz)}` : circuit.battery.ac ? `${circuit.battery.volts} V~` : `${circuit.battery.volts} V`,
        nets: [nl.plus, nl.minus],
        x: X0,
        simId: BATTERY_ID,
      },
    ];
    const channels = ledChannels(circuit);
    let col = 0;
    if (circuit.mcu) {
      // The board beside the breadboard: a box between VIN and GND, with only the pins something is wired to.
      const used = new Set(circuit.parts.flatMap((p) => (p.kind === 'wire' ? p.legs : [])));
      const pins = SOCKETS.filter((q) => used.has(q.id) && q.label !== 'VIN' && q.label !== 'GND').map((q) => {
        const name = q.id.slice(2);
        return { name: q.label.length < 3 && name.startsWith('D') ? name : q.label, net: nl.netOfHole(q.id), out: sim.mcu?.pins[name]?.i ?? sim.mcu?.out[name] ?? 0 };
      });
      items.push({ id: MCU_ID, simId: MCU_ID, kind: 'mcu', label: 'UNO', value: circuit.mcu.dead.includes('board') ? BURNT : 'R4 WiFi', nets: [nl.netOfHole('u:VIN'), nl.netOfHole('u:GND1')], pins, x: X0 + COL_GAP * ++col });
      col += Math.ceil((boxHalf({ kind: 'mcu' }) + TIMER_LEAD_DX * pins.length - 40) / COL_GAP);
    }
    circuit.parts
      .filter((p) => p.kind !== 'wire')
      .flatMap((p) =>
        p.kind === 'rgb'
          ? channels.filter((ch) => ch.part === p).map((ch) => ({ p, ch }))
          : [{ p, ch: channels.find((c) => c.part === p) }],
      )
      .forEach(({ p, ch }) => {
        if (ch) {
          items.push({
            id: p.id,
            kind: 'led',
            label: p.kind === 'rgb' ? `${p.label}${ch.color[0].toUpperCase()}` : p.label,
            value: p.burnt ? BURNT : p.kind === 'rgb' ? `RGB · ${COLOR_NAMES[ch.color]}` : t(`${ch.color} LED`, `${COLOR_NAMES[ch.color]} LED`),
            nets: [nl.netOfHole(ch.anode), nl.netOfHole(ch.cathode)],
            x: X0 + COL_GAP * ++col,
            part: p,
            simId: ch.id,
            color: ch.color,
          });
          return;
        }
        if (p.kind === 'rgb') return;
        if (p.kind === 'diode' || p.kind === 'zener' || p.kind === 'capacitor' || p.kind === 'inductor') {
          items.push({
            id: p.id,
            simId: p.id,
            kind: p.kind,
            label: p.label,
            value: p.burnt
              ? BURNT
              : p.kind === 'capacitor'
                ? p.film
                  ? formatFarads(p.uf ?? 0)
                  : `${formatFarads(p.uf ?? 0)}${p.ratedV ? ` ${p.ratedV} V` : ''}${Math.abs(p.vC ?? 0) >= 0.05 ? ` · ${(p.vC ?? 0).toFixed(1)} V` : ''}`
                : p.kind === 'inductor'
                  ? '100 mH'
                  : p.kind === 'zener'
                    ? t('5.1 V zener', 'Zenerova 5.1 V')
                    : '1N4001',
            nets: [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])],
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'relay') {
          // A relay is drawn as its coil and its contact, both labelled K1.
          const pins = rgbPins(p.legs);
          if (!pins) return;
          const net = (k: number): string => nl.netOfHole(pins[k]);
          items.push(
            { id: p.id, simId: `${p.id}:coil`, kind: 'coil', label: p.label, value: p.burnt ? BURNT : t('coil 400 Ω', 'cívka 400 Ω'), nets: [net(0), net(1)], x: X0 + COL_GAP * ++col, part: p },
            { id: p.id, simId: p.id, kind: 'switch', label: p.label, value: p.closed ? t('contact closed', 'kontakt sepnutý') : t('contact open', 'kontakt rozpojený'), nets: [net(2), net(3)], x: X0 + COL_GAP * ++col, part: p },
          );
          return;
        }
        if (p.kind === 'transformer') {
          // A transformer is drawn as its two windings side by side, both labelled T1.
          const pins = transformerPins(p.legs);
          if (!pins) return;
          const net = (k: number): string => nl.netOfHole(pins[k]);
          const ratio = formatTurns(p.turns ?? 1);
          items.push(
            { id: p.id, simId: p.id, kind: 'xpri', label: p.label, value: p.burnt ? BURNT : t(`primary ${ratio}`, `primár ${ratio}`), nets: [net(0), net(1)], x: X0 + COL_GAP * ++col, part: p },
            { id: p.id, simId: `${p.id}:s`, kind: 'xsec', label: p.label, value: p.burnt ? BURNT : t('secondary', 'sekundár'), nets: [net(2), net(3)], x: X0 + COL_GAP * ++col, part: p },
          );
          return;
        }
        if (p.kind === 'spdt') {
          // A change-over switch is drawn as its two contacts, COM–A and COM–B, both labelled S1.
          const pins = spdtPins(p.legs);
          if (!pins) return;
          const net = (k: number): string => nl.netOfHole(pins[k]);
          items.push(
            { id: p.id, simId: p.closed ? `${p.id}:open` : p.id, kind: 'switch', label: `${p.label} A`, value: p.closed ? t('open', 'rozpojeno') : t('closed', 'sepnuto'), nets: [net(1), net(0)], x: X0 + COL_GAP * ++col, part: p, closed: !p.closed },
            { id: p.id, simId: p.closed ? p.id : `${p.id}:open`, kind: 'switch', label: `${p.label} B`, value: p.closed ? t('closed', 'sepnuto') : t('open', 'rozpojeno'), nets: [net(1), net(2)], x: X0 + COL_GAP * ++col, part: p, closed: Boolean(p.closed) },
          );
          return;
        }
        if (p.kind === 'timer') {
          // A box between VCC (pin 8) and GND (pin 1); the other pins leave its right side for their nets.
          const pins = timerPins(p.legs);
          if (!pins) return;
          const net = (pin: number): string => nl.netOfHole(pins[pin - 1]);
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'timer',
            label: p.label,
            value: p.burnt ? BURNT : 'NE555',
            nets: [net(8), net(1)],
            pins: TIMER_SIDE.map(([pin, name]) => ({ name, net: net(pin) })),
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          col += 2;
          return;
        }
        if (p.kind === 'pot') {
          // Drawn between its two ends; the wiper reaches across to its own net, its arrow on the track.
          const pins = potPins(p.legs);
          if (!pins) return;
          col++;
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'pot',
            label: p.label,
            value: p.burnt ? BURNT : `${formatOhms(p.ohms ?? 10000)} · ${Math.round((p.pos ?? 0.5) * 100)} %`,
            nets: [nl.netOfHole(pins[0]), nl.netOfHole(pins[2])],
            baseNet: nl.netOfHole(pins[1]),
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'reg') {
          // Drawn between IN and OUT; GND (or ADJ) reaches across to its own net, like a transistor's base.
          const r = regRoles(p);
          if (!r) return;
          col++;
          const st = state.sim.regs.get(p.id);
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'reg',
            label: p.label,
            value: p.burnt ? BURNT : `${p.model ?? 'LM7805'}${st?.mode === 'shutdown' ? t(' · shut down', ' · vypnutý') : st?.mode === 'drop' ? t(' · dropout', ' · mimo regulaci') : ''}`,
            nets: [nl.netOfHole(r.input), nl.netOfHole(r.output)],
            baseNet: nl.netOfHole(r.ref),
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'motor') {
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'motor',
            label: p.label,
            value: p.burnt ? BURNT : t('DC motor', 'motor'),
            nets: [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])],
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'lamp') {
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'lamp',
            label: p.label,
            value: p.burnt ? BURNT : '6 V 50 mA',
            nets: [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])],
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'ldr') {
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'ldr',
            label: p.label,
            value: p.burnt ? BURNT : `LDR · ${LIGHT_NAMES[p.light ?? 'room']}`,
            nets: [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])],
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'fet') {
          // Drawn between drain and source; the gate reaches across to its own net, like a base.
          const r = fetRoles(p);
          if (!r) return;
          col++;
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'fet',
            pnp: fetSpec(p).channel === 'p',
            label: p.label,
            value: p.burnt ? BURNT : fetModel(p),
            nets: [nl.netOfHole(r.d), nl.netOfHole(r.s)],
            baseNet: nl.netOfHole(r.g),
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        if (p.kind === 'npn' || p.kind === 'pnp') {
          // Drawn between collector and emitter; the base reaches across to its own net.
          const pins = npnPins(p.legs);
          if (!pins) return;
          col++;
          items.push({
            id: p.id,
            simId: p.id,
            kind: 'npn',
            pnp: p.kind === 'pnp',
            label: p.label,
            value: p.burnt ? BURNT : p.kind === 'pnp' ? 'PNP' : 'NPN',
            nets: [nl.netOfHole(pins[2]), nl.netOfHole(pins[0])],
            baseNet: nl.netOfHole(pins[1]),
            x: X0 + COL_GAP * ++col,
            part: p,
          });
          return;
        }
        items.push({
          id: p.id,
          simId: p.id,
          kind: p.kind === 'switch' || p.kind === 'button' ? p.kind : 'resistor',
          label: p.label,
          value: p.burnt
            ? BURNT
            : p.kind === 'resistor'
              ? p.smd
                ? `SMD ${p.unmarked}`
                : p.unmarked
                ? `? Ω (${p.unmarked})`
                : formatOhms(p.ohms ?? 0)
              : p.closed
                  ? t('closed', 'sepnuto')
                  : t('open', 'rozpojeno'),
          nets: [nl.netOfHole(p.legs[0]), nl.netOfHole(p.legs[1])],
          x: X0 + COL_GAP * ++col,
          part: p,
        });
      });

    // The multimeter (not a scope, which shares its probes), switched on with both probes in holes: drawn as a meter between the probes' nets
    // (in series when it measures current, across when it measures voltage or resistance).
    const reading = sim.meter;
    const m = state.meter;
    if (m && reading && m.mode !== 'off' && reading.redNet && reading.blackNet && !state.scope && !state.scopeOnDesk && !state.tracer) {
      items.push({
        id: METER_ID,
        simId: METER_ID,
        kind: 'meter',
        label: METER_SYMBOL[m.mode].name,
        value: `${reading.text}${reading.unit ? ` ${reading.unit}` : ''}`,
        nets: [reading.redNet, reading.blackNet],
        x: X0 + COL_GAP * ++col,
      });
    }

    // Parts the player moved keep their column; forget those that left the board.
    const keys = new Set(items.map(itemKey));
    for (const k of [...this.placed.keys()]) if (!keys.has(k)) this.placed.delete(k);
    for (const k of [...this.turned.keys()]) if (!keys.has(k)) this.turned.delete(k);
    this.keysOf = new Map();
    for (const it of items) this.keysOf.set(it.id, [...(this.keysOf.get(it.id) ?? []), it]);
    for (const it of items) it.x = this.placed.get(itemKey(it))?.x ?? it.x;
    const geom = new Map<string, { x: number; dy: number }>();

    // Order nets: battery + first, battery − last, everything else by voltage (when the nets change).
    let nets = [...new Set(items.flatMap((it) => [...it.nets, ...(it.baseNet ? [it.baseNet] : []), ...(it.pins ?? []).map((p) => p.net)]))];
    const volt = (n: string): number => sim.netVolts.get(n) ?? 0;
    const orderKey = [nl.plus, nl.minus, ...[...nets].sort()].join('|');
    if (orderKey === this.netOrderKey) nets = this.netOrder;
    else {
      nets.sort((a, b) => {
        const rank = (n: string): number => (n === nl.plus ? 0 : n === nl.minus ? 2 : 1);
        return rank(a) - rank(b) || volt(b) - volt(a) || a.localeCompare(b);
      });
      this.netOrder = nets;
      this.netOrderKey = orderKey;
    }
    // Nets the player moved keep their height; the rest stay on the automatic ladder.
    for (const n of [...this.netY.keys()]) if (!nets.includes(n)) this.netY.delete(n);
    const levelY = new Map(nets.map((n, i) => [n, this.netY.get(n) ?? Y0 + i * LEVEL_GAP]));
    this.levelY = levelY;

    clear(this.content);
    const wires = s('g', { class: 'sch-wires' });
    const symbols = s('g');
    const labels = s('g', { class: 'sch-netlabels' });
    this.content.append(wires, symbols, labels);

    // Terminal x positions per net, for drawing net lines and junction dots.
    const terminals = new Map<string, number[]>();
    const addTerminal = (net: string, x: number): void => {
      const list = terminals.get(net) ?? [];
      list.push(x);
      terminals.set(net, list);
    };

    // Current flow: where current enters each item from each net, and the paths it takes. A net
    // with a terminal whose current is unknown (a 555's pins) gets no dots at all.
    const flowTerms: { net: string; x: number; i: number | null }[] = [];
    const flowPaths: { pts: [number, number][]; i: number }[] = [];
    const showFlow = this.flowOn && !state.hideCurrents && !state.circuit.battery.ac;

    let maxY = Math.max(Y0, ...levelY.values());
    let minY = Math.min(Y0, ...levelY.values());
    for (const it of items) {
      const [n0, n1] = it.nets;
      const y0 = levelY.get(n0)!;
      const y1 = levelY.get(n1)!;
      const highlighted = it.id !== METER_ID && (state.selectedId === it.id || state.hoverId === it.id);
      const key = itemKey(it);
      const g = s('g', { class: `sch-item${highlighted ? ' highlighted' : ''}`, 'data-part-id': it.id, 'data-item': key });
      const dyPlaced = n0 === n1 ? 0 : (this.placed.get(key)?.dy ?? 0);
      const ym = n0 === n1 ? y0 + 50 : (y0 + y1) / 2 + dyPlaced;
      if (n0 === n1) {
        // Both legs on the same net: draw the part in a loop hanging from the line.
        const top = y0;
        const bottom = y0 + 100;
        g.append(s('path', { class: 'sch-line', d: `M${it.x} ${bottom} H${it.x + 40} V${top}` }));
        drawSymbol(g, it, top, bottom, true, state, (top + bottom) / 2);
        addTerminal(n0, it.x);
        addTerminal(n0, it.x + 40);
        flowTerms.push({ net: n0, x: it.x, i: 0 }, { net: n0, x: it.x + 40, i: 0 });
        maxY = Math.max(maxY, bottom + 40);
        geom.set(key, { x: it.x, dy: 0 });
      } else {
        const firstOnTop = y0 < y1;
        const top = Math.min(y0, y1);
        const bottom = Math.max(y0, y1);
        const turn = rotatable(it) ? this.turned.get(key) : undefined;
        if (turn) {
          // Lying: the symbol across, each end with its own lead up or down to its net.
          drawTurned(g, it, firstOnTop, state, ym, turn);
          const upperX = it.x + (turn === 1 ? -TURNED_HALF : TURNED_HALF);
          const lowerX = it.x + (turn === 1 ? TURNED_HALF : -TURNED_HALF);
          g.append(s('path', { class: 'sch-line', d: `M${upperX} ${ym} V${top} M${lowerX} ${ym} V${bottom}` }));
          addTerminal(firstOnTop ? n0 : n1, upperX);
          addTerminal(firstOnTop ? n1 : n0, lowerX);
          const fl = itemFlow(it, state);
          if (fl) {
            const [x0, x1] = firstOnTop ? [upperX, lowerX] : [lowerX, upperX];
            flowTerms.push({ net: n0, x: x0, i: fl.i0 }, { net: n1, x: x1, i: fl.i1 });
            flowPaths.push({ pts: [[x0, y0], [x0, ym], [x1, ym], [x1, y1]], i: fl.i0 });
          } else flowTerms.push({ net: n0, x: firstOnTop ? upperX : lowerX, i: null }, { net: n1, x: firstOnTop ? lowerX : upperX, i: null });
        } else {
          // Standing. Dragged past one of its nets, the lead to that net leaves the far end of the
          // symbol, steps aside and comes back to the net beside it.
          const x = it.x;
          const half = symbolHalf(it);
          const jx = x + (it.kind === 'battery' ? JOG_DX : -(it.baseNet ? NPN_BASE_DX + JOG_DX : JOG_DX));
          let symTop = top;
          let symBottom = bottom;
          // Each lead from its net to the middle of the symbol, for the current dots.
          let upper: [number, number][] = [[x, top], [x, ym]];
          let lower: [number, number][] = [[x, bottom], [x, ym]];
          if (ym < top) {
            symTop = ym - half;
            const yj = symTop - 12;
            g.append(s('path', { class: 'sch-line', d: `M${x} ${symTop} V${yj} H${jx} V${top}` }));
            upper = [[jx, top], [jx, yj], [x, yj], [x, ym]];
          } else if (ym > bottom) {
            symBottom = ym + half;
            const yj = symBottom + 12;
            g.append(s('path', { class: 'sch-line', d: `M${x} ${symBottom} V${yj} H${jx} V${bottom}` }));
            lower = [[jx, bottom], [jx, yj], [x, yj], [x, ym]];
          }
          drawSymbol(g, it, symTop, symBottom, firstOnTop, state, ym);
          const [lead0, lead1] = firstOnTop ? [upper, lower] : [lower, upper];
          addTerminal(n0, lead0[0][0]);
          addTerminal(n1, lead1[0][0]);
          const fl = itemFlow(it, state);
          flowTerms.push({ net: n0, x: lead0[0][0], i: fl?.i0 ?? null }, { net: n1, x: lead1[0][0], i: fl?.i1 ?? null });
          if (fl && fl.ib === undefined) flowPaths.push({ pts: [...lead0, ...[...lead1].reverse().slice(1)], i: fl.i0 });
          else if (fl) flowPaths.push({ pts: lead0, i: fl.i0 }, { pts: lead1, i: fl.i1 });
        }
        maxY = Math.max(maxY, ym + 60);
        minY = Math.min(minY, ym - 60);
        geom.set(key, { x: it.x, dy: dyPlaced });
      }
      if (it.baseNet) {
        // Base (or wiper) lead: left from the symbol, then up or down to its net.
        const yb = levelY.get(it.baseNet)!;
        const bx = it.x - NPN_BASE_DX;
        const from = it.kind === 'pot' ? it.x - 22 : it.kind === 'reg' ? it.x - 20 : it.x - 14;
        g.append(s('path', { class: 'sch-line', d: `M${from} ${ym} H${bx} V${yb}` }));
        addTerminal(it.baseNet, bx);
        const ib = n0 === n1 ? null : (itemFlow(it, state)?.ib ?? null);
        flowTerms.push({ net: it.baseNet, x: bx, i: ib });
        if (ib !== null) flowPaths.push({ pts: [[bx, yb], [bx, ym], [it.x, ym]], i: ib });
      }
      if (it.pins) {
        // Side pins: right out of the box, each a little further, then up or down to its net.
        it.pins.forEach((pin, k) => {
          const y = sidePinY(ym, k, it.pins!.length);
          const px = it.x + boxHalf(it) + TIMER_LEAD_DX * (k + 1);
          g.append(s('path', { class: 'sch-line', d: `M${it.x + boxHalf(it)} ${y} H${px} V${levelY.get(pin.net)!}` }));
          addTerminal(pin.net, px);
          flowTerms.push({ net: pin.net, x: px, i: pin.out === undefined ? null : -pin.out });
          if (pin.out !== undefined) flowPaths.push({ pts: [[px, levelY.get(pin.net)!], [px, y], [it.x + boxHalf(it), y]], i: -pin.out });
        });
      }
      symbols.append(g);
    }
    // The part being dragged passes over the others.
    const dragging = this.drag?.what === 'item' ? this.drag.key : null;
    if (dragging) for (const el of symbols.querySelectorAll('[data-item]')) if (el.getAttribute('data-item') === dragging) symbols.append(el);

    this.geom = geom;
    let maxX = X0;
    let leftX = X0;
    for (const net of nets) {
      const y = levelY.get(net)!;
      // Count connections, not positions: two parts dragged into one column still join here.
      const connections = (terminals.get(net) ?? []).length;
      const xs = [...new Set(terminals.get(net) ?? [])].sort((a, b) => a - b);
      const minX = xs[0];
      const lastX = xs[xs.length - 1];
      maxX = Math.max(maxX, lastX);
      leftX = Math.min(leftX, xs[0]);
      if (connections === 1) {
        // A net with only one connection is a loose end.
        wires.append(s('line', { class: 'sch-line', x1: minX, y1: y, x2: minX + 22, y2: y }), s('circle', { class: 'sch-open', cx: minX + 26, cy: y, r: 4 }));
      } else {
        wires.append(s('line', { class: 'sch-line', x1: minX, y1: y, x2: lastX, y2: y }));
        // A wide invisible strip to grab the net by.
        wires.append(s('line', { class: 'sch-net-hit', 'data-net': net, x1: minX - 12, y1: y, x2: lastX + 12, y2: y }));
        // A dot wherever three or more ends meet: leads at this x, plus the line going left and right.
        const all = terminals.get(net) ?? [];
        for (const x of xs) {
          const degree = all.filter((v) => v === x).length + (x > minX ? 1 : 0) + (x < lastX ? 1 : 0);
          if (degree >= 3) wires.append(s('circle', { class: 'sch-dot', cx: x, cy: y, r: 4 }));
        }
      }
      // A loose end has no meaningful voltage: label only nets that connect something.
      if (connections === 1 && net !== nl.plus && net !== nl.minus) continue;
      const name = net === nl.minus ? '0 V' : state.circuit.battery.mystery ? '? V' : formatVolts(volt(net));
      labels.append(s('text', { class: 'sch-volt', 'data-net': net, x: minX - 14, y: y + 4, 'text-anchor': 'end' }, name));
    }

    // Along each net line, the current between two terminals is what entered the net to their left
    // (Kirchhoff's current law), flowing right.
    if (showFlow) {
      for (const net of nets) {
        const terms = flowTerms.filter((f) => f.net === net);
        if (terms.length < 2 || terms.some((f) => f.i === null)) continue;
        const xs = [...new Set(terms.map((f) => f.x))].sort((a, b) => a - b);
        const y = levelY.get(net)!;
        let entered = 0;
        for (let k = 0; k < xs.length - 1; k++) {
          for (const f of terms) if (f.x === xs[k]) entered -= f.i!;
          flowPaths.push({ pts: [[xs[k], y], [xs[k + 1], y]], i: entered });
        }
      }
      // Paths into a net whose currents are unknown would end nowhere: drop them too.
      const unknown = new Set(flowTerms.filter((f) => f.i === null).map((f) => f.net));
      const touches = (p: { pts: [number, number][] }): boolean => [p.pts[0], p.pts[p.pts.length - 1]].some(([x, y]) => [...unknown].some((n) => levelY.get(n) === y && flowTerms.some((f) => f.net === n && f.x === x)));
      this.drawFlow(flowPaths.filter((p) => !touches(p)));
    } else this.drawFlow([]);

    // Never zoom in further than a small circuit needs, so a lone battery does not fill the screen.
    const w = Math.max(maxX - leftX + 280, 560);
    const h = Math.max(maxY - minY + 110, 420);
    this.bounds = { x: leftX - 130, y: minY - 50 - (h - (maxY - minY + 110)) / 2, w, h };
    const key = `${nets.length}|${items.length}`;
    if (key !== this.lastLayoutKey) {
      this.lastLayoutKey = key;
      this.fit();
    }
  }
}

/** Gap between the flow's dots, in schematic units (it must match the stroke-dasharray in CSS). */
const FLOW_SPACING = 18;
/** Below this the dots stand still: no visible flow. */
const FLOW_MIN_A = 1e-6;
const REDUCED_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * How fast the dots move for a current: a step faster for every ten times more, so a transistor's
 * microamp base and its hundred-milliamp collector both show. Zero below a microamp.
 */
export function flowSpeed(amps: number): number {
  const a = Math.abs(amps);
  if (a < FLOW_MIN_A) return 0;
  return Math.min(260, 10 * Math.pow(1.8, Math.log10(a / FLOW_MIN_A)));
}

/**
 * Current into an item from each of its nets (nets[0], nets[1], and its base or wiper when it has
 * one), from the simulation. Null when it is not known (a 555's pins).
 */
function itemFlow(it: Item, state: BenchState): { i0: number; i1: number; ib?: number } | null {
  const sim = state.sim;
  const cur = (k: string): number => sim.current.get(k) ?? 0;
  switch (it.kind) {
    case 'battery':
      // Out of +, into −: inside the battery the current runs from − back up to +.
      return { i0: -sim.batteryCurrent, i1: sim.batteryCurrent };
    case 'meter': {
      const r = sim.meter;
      const a = state.meter?.mode === 'mA' && r?.status === 'ok' ? (r.value ?? 0) : 0;
      return { i0: a, i1: -a };
    }
    case 'npn': {
      const ts = sim.transistors.get(it.id);
      if (!ts) return { i0: 0, i1: 0, ib: 0 };
      // A PNP's numbers are mirrored: its currents come out of the collector and the base.
      const sgn = it.pnp ? -1 : 1;
      return { i0: sgn * ts.ic, i1: -sgn * (ts.ic + ts.ib), ib: sgn * ts.ib };
    }
    case 'fet': {
      // Into the drain and the gate; out of the source.
      const d = cur(it.simId);
      const g = cur(`${it.simId}:g`);
      return { i0: d, i1: -(d + g), ib: g };
    }
    case 'pot': {
      const a = cur(it.simId);
      const b = cur(`${it.simId}:b`);
      return { i0: a, i1: -b, ib: b - a };
    }
    case 'reg': {
      const i = cur(it.simId);
      return { i0: i, i1: -i, ib: 0 };
    }
    case 'timer':
      return null;
    case 'mcu':
      return { i0: -(sim.mcu?.out.VIN ?? 0), i1: -(sim.mcu?.out.GND ?? 0), ib: 0 };
    default: {
      const i = cur(it.simId);
      return { i0: i, i1: -i };
    }
  }
}

/** Identifies an item across renders (a relay is a coil and a contact; an RGB LED three channels). */
function itemKey(it: Item): string {
  return `${it.id}|${it.kind}|${it.label}`;
}

/** Two-terminal symbols can lie across; the battery, transistors and chips always stand. */
function rotatable(it: Item): boolean {
  return it.kind !== 'battery' && it.kind !== 'npn' && it.kind !== 'fet' && it.kind !== 'timer' && it.kind !== 'mcu' && it.kind !== 'xpri' && it.kind !== 'xsec' && it.kind !== 'pot' && it.kind !== 'reg' && it.nets[0] !== it.nets[1];
}

/** Half the length of a lying symbol, end to end. */
const TURNED_HALF = 36;

/**
 * A symbol lying across at height ym: drawn standing over a short span, then turned a quarter
 * (turn 1: its upper end to the left; 2: to the right). Its name, value and current stay upright,
 * stacked under it (turn 1) or over it (turn 2), on the side away from LED arrows.
 */
function drawTurned(g: SVGGElement, it: Item, firstOnTop: boolean, state: BenchState, ym: number, turn: 1 | 2): void {
  const x = it.x;
  const angle = turn === 1 ? -90 : 90;
  const inner = s('g', { transform: `rotate(${angle} ${x} ${ym})` });
  drawSymbol(inner, it, ym - TURNED_HALF, ym + TURNED_HALF, firstOnTop, state, ym);
  inner.querySelectorAll('.sch-hit, .sch-sel').forEach((el) => el.remove());
  const info = [...inner.querySelectorAll('.sch-label, .sch-value, .sch-current')] as SVGTextElement[];
  info.forEach((el) => el.remove());
  // Marks drawn on the symbol (the + of a capacitor) turn with it but stay readable.
  inner.querySelectorAll('text').forEach((el) => el.setAttribute('transform', `rotate(${-angle} ${el.getAttribute('x')} ${el.getAttribute('y')})`));
  const below = turn === 1;
  const step = 15;
  const first = below ? ym + 30 : ym - 22 - step * (info.length - 1);
  info.forEach((el, i) => {
    el.setAttribute('x', String(x));
    el.setAttribute('y', String(first + i * step));
    el.setAttribute('text-anchor', 'middle');
    g.append(el);
  });
  const top = below ? ym - 24 : first - 14;
  const bottom = below ? first + step * (info.length - 1) + 8 : ym + 24;
  g.append(
    s('rect', { class: 'sch-hit', x: x - TURNED_HALF - 14, y: top - 4, width: 2 * TURNED_HALF + 28, height: bottom - top + 8 }),
    s('rect', { class: 'sch-sel', x: x - TURNED_HALF - 10, y: top, width: 2 * TURNED_HALF + 20, height: bottom - top, rx: 8 }),
    inner,
  );
}

/** Half the width of a chip's box: the 555's, and the microcontroller board's with its longer names. */
const boxHalf = (it: Pick<Item, 'kind'>): number => (it.kind === 'mcu' ? 58 : 42);

/** Height of a chip's k-th side pin out of `n`. */
function sidePinY(ym: number, k: number, n: number): number {
  return ym + (k - (n - 1) / 2) * TIMER_PIN_GAP;
}
/** Half a chip's box: room for its side pins, and for its name when it has few. */
const chipHalf = (it: Item): number => Math.max(38, sidePinY(0, it.pins!.length - 1, it.pins!.length) + 14);

/** Half a standing symbol's length: the 555's box is taller than the rest. */
function symbolHalf(it: Item): number {
  return it.pins ? chipHalf(it) + 10 : LEAD_MIN;
}

function drawSymbol(g: SVGGElement, it: Item, yTop: number, yBottom: number, firstOnTop: boolean, state: BenchState, ym: number): void {
  const x = it.x;
  const line = (y1: number, y2: number): SVGLineElement => s('line', { class: 'sch-line', x1: x, y1, x2: x, y2 });
  // Generous invisible hit area.
  if (it.kind === 'battery') {
    g.append(s('rect', { class: 'sch-hit', x: x - 90, y: ym - 40, width: 120, height: 80 }));
    g.append(s('rect', { class: 'sch-sel', x: x - 86, y: ym - 36, width: 114, height: 76, rx: 8 }));
  } else {
    const w = it.kind === 'led' ? 132 : 112;
    g.append(s('rect', { class: 'sch-hit', x: x - 30, y: ym - 40, width: w + 8, height: 80 }));
    g.append(s('rect', { class: 'sch-sel', x: x - 26, y: ym - 36, width: w, height: 76, rx: 8 }));
  }

  const textX = x + 26;
  const sim = state.sim;
  if (it.kind === 'battery' && state.circuit.battery.ac) {
    // AC source: a circle with a sine in it; no polarity.
    g.append(
      line(yTop, ym - 18),
      line(ym + 18, yBottom),
      s('circle', { class: 'sch-line', cx: x, cy: ym, r: 18, fill: 'none' }),
      s('path', { class: 'sch-line', fill: 'none', d: `M${x - 10} ${ym} q5 -10 10 0 t10 0` }),
      s('text', { class: 'sch-label', x: x - 34, y: ym + 4, 'text-anchor': 'end' }, it.label),
      s('text', { class: 'sch-value', x: x - 34, y: ym + 20, 'text-anchor': 'end' }, it.value),
    );
    if (sim.short) g.append(s('text', { class: 'sch-warn', x: x - 34, y: ym + 36, 'text-anchor': 'end' }, t('SHORT!', 'ZKRAT!')));
    return;
  }
  if (it.kind === 'battery') {
    // Long plate = +. firstOnTop means + is on top.
    const pLong = firstOnTop ? ym - 6 : ym + 6;
    const pShort = firstOnTop ? ym + 6 : ym - 6;
    g.append(
      line(yTop, Math.min(pLong, pShort)),
      line(Math.max(pLong, pShort), yBottom),
      s('line', { class: 'sch-line', x1: x - 22, y1: pLong, x2: x + 22, y2: pLong }),
      s('line', { class: 'sch-line thick', x1: x - 11, y1: pShort, x2: x + 11, y2: pShort }),
      s('text', { class: 'sch-pol', x: x - 24, y: pLong - 6 }, '+'),
      s('text', { class: 'sch-label', x: x - 34, y: ym + 4, 'text-anchor': 'end' }, it.label),
      s('text', { class: 'sch-value', x: x - 34, y: ym + 20, 'text-anchor': 'end' }, it.value),
    );
    if (sim.short) g.append(s('text', { class: 'sch-warn', x: x - 34, y: ym + 36, 'text-anchor': 'end' }, t('SHORT!', 'ZKRAT!')));
    return;
  }

  if (it.pins) {
    const half = boxHalf(it);
    const top = ym - chipHalf(it);
    const bottom = ym + chipHalf(it);
    const [upper, lower] = it.kind === 'mcu' ? ['VIN', 'GND'] : ['VCC', 'GND'];
    g.append(
      line(yTop, top),
      line(bottom, yBottom),
      s('rect', { class: `sch-body sch-chip${it.part?.timer === 'high' ? ' on' : ''}`, x: x - half, y: top, width: 2 * half, height: bottom - top }),
      s('text', { class: 'sch-chip-pin', x: x, y: top + 11, 'text-anchor': 'middle' }, firstOnTop ? upper : lower),
      s('text', { class: 'sch-chip-pin', x: x, y: bottom - 4, 'text-anchor': 'middle' }, firstOnTop ? lower : upper),
      s('text', { class: 'sch-label', x: x - half + 4, y: ym - 4 }, it.label),
      s('text', { class: 'sch-value', x: x - half + 4, y: ym + 10 }, it.value),
    );
    it.pins.forEach(({ name }, k) => g.append(s('text', { class: 'sch-chip-pin', x: x + half - 3, y: sidePinY(ym, k, it.pins!.length) + 3, 'text-anchor': 'end' }, name)));
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
    return;
  }

  const current = sim.current.get(it.simId) ?? 0;
  if (it.kind === 'resistor') {
    g.append(line(yTop, ym - 24), line(ym + 24, yBottom), s('rect', { class: `sch-body${sim.hotResistors.has(it.id) ? ' hot' : ''}`, x: x - 9, y: ym - 24, width: 18, height: 48 }));
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'pot') {
    // A resistor with the wiper's arrow pressing on it from the left.
    g.append(
      line(yTop, ym - 24),
      line(ym + 24, yBottom),
      s('rect', { class: `sch-body${sim.hotResistors.has(it.id) ? ' hot' : ''}`, x: x - 9, y: ym - 24, width: 18, height: 48 }),
      s('line', { class: 'sch-line', x1: x - 22, y1: ym, x2: x - 16, y2: ym }),
      s('path', { class: 'sch-arrowhead', d: `M${x - 9} ${ym} L${x - 17} ${ym - 4.5} L${x - 17} ${ym + 4.5} Z` }),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'reg') {
    // A box: IN on the side of the input's net, OUT on the other, GND or ADJ on the left.
    const pins = REG_MODELS[it.part?.model ?? 'LM7805'].pins;
    const ref = pins.includes('ADJ') ? 'ADJ' : 'GND';
    const hot = sim.regs.get(it.id)?.hot || sim.regs.get(it.id)?.mode === 'shutdown';
    const inTop = firstOnTop;
    g.append(
      line(yTop, ym - 26),
      line(ym + 26, yBottom),
      s('rect', { class: `sch-body${hot ? ' hot' : ''}`, x: x - 20, y: ym - 26, width: 40, height: 52 }),
      s('text', { class: 'sch-pin-name', x, y: ym - 15, 'text-anchor': 'middle' }, inTop ? 'IN' : 'OUT'),
      s('text', { class: 'sch-pin-name', x, y: ym + 21, 'text-anchor': 'middle' }, inTop ? 'OUT' : 'IN'),
      s('text', { class: 'sch-pin-name', x: x - 17, y: ym + 3.5 }, ref),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'lamp') {
    // A circle with a cross: a filament lamp. It fills with light as it glows.
    const power = sim.lamps.get(it.id)?.power ?? 0;
    g.append(
      line(yTop, ym - 14),
      line(ym + 14, yBottom),
      s('circle', { class: `sch-lamp${power >= LAMP.glowW && !it.part?.burnt ? ' on' : ''}`, cx: x, cy: ym, r: 14 }),
      s('path', { class: 'sch-line', d: `M${x - 9.9} ${ym - 9.9} L${x + 9.9} ${ym + 9.9} M${x + 9.9} ${ym - 9.9} L${x - 9.9} ${ym + 9.9}` }),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'motor') {
    // A circle with an M; + marks the lead with the red dot. Tinted while it turns.
    const dir = firstOnTop ? 1 : -1;
    g.append(
      line(yTop, ym - 16),
      line(ym + 16, yBottom),
      s('circle', { class: `sch-motor${motorSpeed(current) > 0 && !it.part?.burnt ? ' on' : ''}`, cx: x, cy: ym, r: 16 }),
      s('text', { class: 'sch-meter-letter', x, y: ym + 6, 'text-anchor': 'middle' }, 'M'),
      s('text', { class: 'sch-pol', x: x - 22, y: ym - 18 * dir + (dir > 0 ? 0 : 10) }, '+'),
    );
  } else if (it.kind === 'meter') {
    // A circle with the measured quantity's letter; + marks the red probe's end.
    const dir = firstOnTop ? 1 : -1;
    g.append(
      line(yTop, ym - 16),
      line(ym + 16, yBottom),
      s('circle', { class: 'sch-meter', cx: x, cy: ym, r: 16 }),
      s('text', { class: 'sch-meter-letter', x, y: ym + 6, 'text-anchor': 'middle' }, METER_SYMBOL[state.meter?.mode === 'ohm' ? 'ohm' : state.meter?.mode === 'mA' ? 'mA' : 'V'].letter),
      s('text', { class: 'sch-pol', x: x - 22, y: ym - 18 * dir + (dir > 0 ? 0 : 10) }, '+'),
    );
  } else if (it.kind === 'ldr') {
    // A resistor with two arrows of light falling on it.
    g.append(
      line(yTop, ym - 24),
      line(ym + 24, yBottom),
      s('rect', { class: `sch-body${sim.hotResistors.has(it.id) ? ' hot' : ''}`, x: x - 9, y: ym - 24, width: 18, height: 48 }),
      s('path', { class: 'sch-arrows', d: `M${x - 32} ${ym - 22} l14 10 m-6 0 l6 0 l0 -6 M${x - 32} ${ym - 6} l14 10 m-6 0 l6 0 l0 -6` }),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'coil') {
    const on = Math.abs(current) >= RELAY.pullInA * 0.9;
    g.append(
      line(yTop, ym - 22),
      line(ym + 22, yBottom),
      s('rect', { class: `sch-coil${on ? ' on' : ''}`, x: x - 13, y: ym - 22, width: 26, height: 44 }),
      s('line', { class: 'sch-line', x1: x - 13, y1: ym + 22, x2: x + 13, y2: ym - 22 }),
    );
  } else if (it.kind === 'inductor') {
    // Four bumps of winding.
    const r = 6;
    let d = `M${x} ${ym - 4 * r}`;
    for (let k = 0; k < 4; k++) d += ` A${r} ${r} 0 0 1 ${x} ${ym - 4 * r + (k + 1) * 2 * r}`;
    g.append(line(yTop, ym - 4 * r), line(ym + 4 * r, yBottom), s('path', { class: 'sch-line', fill: 'none', d }));
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'xpri' || it.kind === 'xsec') {
    // A transformer winding: four bumps facing the core (two lines on the side towards the other
    // winding), a dot on the in-phase end (P1, S1: the item's first net).
    const r = 6;
    const side = it.kind === 'xpri' ? 1 : -1;
    let d = `M${x} ${ym - 4 * r}`;
    for (let k = 0; k < 4; k++) d += ` A${r} ${r} 0 0 ${side > 0 ? 0 : 1} ${x} ${ym - 4 * r + (k + 1) * 2 * r}`;
    const dotY = firstOnTop ? ym - 4 * r - 4 : ym + 4 * r + 4;
    g.append(
      line(yTop, ym - 4 * r),
      line(ym + 4 * r, yBottom),
      s('path', { class: 'sch-line', fill: 'none', d }),
      s('line', { class: 'sch-line', x1: x + side * 12, y1: ym - 4 * r, x2: x + side * 12, y2: ym + 4 * r }),
      s('line', { class: 'sch-line', x1: x + side * 17, y1: ym - 4 * r, x2: x + side * 17, y2: ym + 4 * r }),
      s('circle', { class: 'sch-dot', cx: x - side * 9, cy: dotY, r: 3 }),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'npn') {
    // Collector on firstOnTop's side; the emitter carries the arrow, pointing out.
    const dir = firstOnTop ? 1 : -1;
    const yc = ym - 12 * dir;
    const ye = ym + 12 * dir;
    const t = sim.transistors.get(it.id);
    const on = Boolean(t && (t.region === 'active' || t.region === 'saturated'));
    const ax = x;
    const ay = ym + 22 * dir;
    // Arrow on the emitter: an NPN's near where it leaves the ring, pointing away from the base;
    // a PNP's near the base, pointing in.
    const inward = it.pnp ? -1 : 1;
    const ux = (inward * 14) / Math.hypot(14, 10 * dir);
    const uy = (inward * 10 * dir) / Math.hypot(14, 10 * dir);
    const k = it.pnp ? 0.15 : 0.85;
    const tipX = x - 14 + 14 * k;
    const tipY = ye + 10 * dir * k;
    g.append(
      s('circle', { class: `sch-npn-ring${on ? ' on' : ''}`, cx: x - 6, cy: ym, r: 24 }),
      line(yTop, ym - 22),
      line(ym + 22, yBottom),
      s('line', { class: 'sch-line thick', x1: x - 14, y1: ym - 14, x2: x - 14, y2: ym + 14 }),
      s('line', { class: 'sch-line', x1: x - 14, y1: yc, x2: x, y2: ym - 22 * dir }),
      s('line', { class: 'sch-line', x1: x - 14, y1: ye, x2: ax, y2: ay }),
      s('path', {
        class: 'sch-arrowhead',
        d: `M${tipX} ${tipY} L${tipX - ux * 10 - uy * 5} ${tipY - uy * 10 + ux * 5} L${tipX - ux * 10 + uy * 5} ${tipY - uy * 10 - ux * 5} Z`,
      }),
    );
    if (t?.region === 'burnt') g.append(s('path', { class: 'sch-burnt', d: `M${x - 20} ${ym - 14} l28 28 M${x + 8} ${ym - 14} l-28 28` }));
    g.append(s('text', { class: 'sch-label', x: textX, y: ym - 6 }, it.label), s('text', { class: 'sch-value', x: textX, y: ym + 10 }, it.value));
    if (t && Math.abs(t.ic) >= 1e-5 && !state.hideCurrents) {
      g.append(
        s('text', { class: 'sch-current', x: textX, y: ym + 26 }, `Ic ${formatAmps(t.ic)}`),
        s('text', { class: 'sch-current', x: textX, y: ym + 40 }, `Ib ${formatAmps(t.ib)}`),
      );
    }
    return;
  } else if (it.kind === 'fet') {
    // Drain on firstOnTop's side, source on the other. A MOSFET: the gate plate apart from a broken
    // channel (enhancement: off until the gate makes it), the arrow on the body pointing in
    // (N-channel) or out (P). A JFET: one solid channel, the arrow on the gate itself.
    const dir = firstOnTop ? 1 : -1;
    const f = sim.fets.get(it.id);
    const jfet = it.part ? fetSpec(it.part).jfet : false;
    const on = Boolean(f && (f.region === 'ohmic' || f.region === 'saturation'));
    const yd = ym - 10 * dir;
    const ys = ym + 10 * dir;
    const cx = x - 8;
    const arrow = (tipX: number, tipY: number, ux: number): SVGPathElement =>
      s('path', { class: 'sch-arrowhead', d: `M${tipX} ${tipY} L${tipX - ux * 9} ${tipY - 4.5} L${tipX - ux * 9} ${tipY + 4.5} Z` });
    g.append(
      s('circle', { class: `sch-npn-ring${on ? ' on' : ''}`, cx: x - 4, cy: ym, r: 24 }),
      line(yTop, yd),
      line(ys, yBottom),
      s('line', { class: 'sch-line', x1: cx, y1: yd, x2: x, y2: yd }),
      s('line', { class: 'sch-line', x1: cx, y1: ys, x2: x, y2: ys }),
    );
    if (jfet) {
      g.append(
        s('line', { class: 'sch-line thick', x1: cx, y1: ym - 15, x2: cx, y2: ym + 15 }),
        s('line', { class: 'sch-line', x1: x - 14, y1: ym, x2: cx, y2: ym }),
        arrow(cx - 1, ym, 1),
      );
    } else {
      g.append(
        s('line', { class: 'sch-line thick', x1: x - 14, y1: ym - 13, x2: x - 14, y2: ym + 13 }),
        ...[-1, 0, 1].map((k) => s('line', { class: 'sch-line thick', x1: cx, y1: ym + k * 10 - 4, x2: cx, y2: ym + k * 10 + 4 })),
        s('line', { class: 'sch-line', x1: cx, y1: ym, x2: x, y2: ym }),
        s('line', { class: 'sch-line', x1: x, y1: ym, x2: x, y2: ys }),
        it.pnp ? arrow(x - 1, ym, 1) : arrow(cx + 1, ym, -1),
      );
    }
    if (f?.region === 'burnt') g.append(s('path', { class: 'sch-burnt', d: `M${x - 20} ${ym - 14} l28 28 M${x + 8} ${ym - 14} l-28 28` }));
    g.append(s('text', { class: 'sch-label', x: textX, y: ym - 6 }, it.label), s('text', { class: 'sch-value', x: textX, y: ym + 10 }, it.value));
    if (f && Math.abs(f.id) >= 1e-5 && !state.hideCurrents) g.append(s('text', { class: 'sch-current', x: textX, y: ym + 26 }, `Id ${formatAmps(Math.abs(f.id))}`));
    if (f?.floating && !it.part?.burnt) g.append(s('text', { class: 'sch-current', x: textX, y: ym + 40 }, t('gate floating', 'gate plave')));
    return;
  } else if (it.kind === 'capacitor' && it.part?.film) {
    // Non-polarised capacitor: two straight plates.
    g.append(
      line(yTop, ym - 5),
      line(ym + 5, yBottom),
      s('line', { class: 'sch-cap-plate', x1: x - 16, y1: ym - 5, x2: x + 16, y2: ym - 5 }),
      s('line', { class: 'sch-cap-plate', x1: x - 16, y1: ym + 5, x2: x + 16, y2: ym + 5 }),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'capacitor') {
    // Polarised capacitor: straight plate +, curved plate −; firstOnTop means + is on top.
    const dir = firstOnTop ? 1 : -1;
    const yPlus = ym - 5 * dir;
    const yMinus = ym + 5 * dir;
    g.append(
      line(yTop, Math.min(yPlus, yMinus)),
      line(Math.max(yPlus, yMinus), yBottom),
      s('line', { class: 'sch-cap-plate', x1: x - 16, y1: yPlus, x2: x + 16, y2: yPlus }),
      s('path', { class: 'sch-cap-plate', d: `M${x - 16} ${yMinus + 5 * dir} Q${x} ${yMinus - 3 * dir} ${x + 16} ${yMinus + 5 * dir}` }),
      s('text', { class: 'sch-pol', x: x - 24, y: yPlus - 4 * dir + (dir > 0 ? 0 : 10) }, '+'),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'diode' || it.kind === 'zener') {
    // Triangle from anode to cathode, bar at the cathode; a zener's bar has bent wings.
    const dir = firstOnTop ? 1 : -1;
    const base = ym - 12 * dir;
    const tip = ym + 12 * dir;
    const conducting = Math.abs(sim.diodes.get(it.id)?.i ?? 0) >= 1e-4;
    g.append(
      line(yTop, Math.min(base, tip)),
      line(Math.max(base, tip), yBottom),
      s('path', { class: `sch-plain-diode${conducting ? ' on' : ''}`, d: `M${x - 13} ${base} H${x + 13} L${x} ${tip} Z` }),
      s('path', {
        class: 'sch-line',
        fill: 'none',
        d: it.kind === 'zener' ? `M${x - 19} ${tip - 6 * dir} L${x - 13} ${tip} H${x + 13} L${x + 19} ${tip + 6 * dir}` : `M${x - 13} ${tip} H${x + 13}`,
      }),
    );
    if (it.part?.burnt) g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  } else if (it.kind === 'switch' || it.kind === 'button') {
    const closed = it.closed ?? Boolean(it.part?.closed);
    const top = ym - 16;
    const bottom = ym + 16;
    g.append(
      line(yTop, top),
      line(bottom, yBottom),
      s('circle', { class: 'sch-contact', cx: x, cy: top, r: 3 }),
      s('circle', { class: 'sch-contact', cx: x, cy: bottom, r: 3 }),
    );
    if (it.kind === 'switch') {
      // Lever hinged at the bottom contact; open, it swings out to the left.
      const end = closed ? { x, y: top } : { x: x - 17, y: top + 6 };
      g.append(s('line', { class: 'sch-line', x1: x, y1: bottom, x2: end.x, y2: end.y }));
    } else {
      // Bridge bar pushed onto both contacts by a plunger.
      const bx = closed ? x : x - 12;
      g.append(
        s('line', { class: 'sch-line', x1: bx, y1: top - 4, x2: bx, y2: bottom + 4 }),
        s('line', { class: 'sch-line', x1: bx - 12, y1: ym, x2: bx, y2: ym }),
        s('line', { class: 'sch-line', x1: bx - 12, y1: ym - 6, x2: bx - 12, y2: ym + 6 }),
      );
    }
  } else {
    // Triangle points from anode to cathode; firstOnTop means the anode is on top.
    const dir = firstOnTop ? 1 : -1;
    const base = ym - 13 * dir;
    const tip = ym + 13 * dir;
    const status = sim.led.get(it.simId);
    const lit = status === 'lit' || status === 'hot' || status === 'dim';
    g.append(
      line(yTop, Math.min(base, tip)),
      line(Math.max(base, tip), yBottom),
      s('path', { class: `sch-diode ${it.color ?? 'red'}${lit ? ' lit' : ''}`, d: `M${x - 15} ${base} H${x + 15} L${x} ${tip} Z` }),
      s('line', { class: 'sch-line', x1: x - 15, y1: tip, x2: x + 15, y2: tip }),
      s('path', { class: `sch-arrows ${it.color ?? 'red'}${lit ? ' lit' : ''}`, d: `M${x + 18} ${ym - 6} l12 -9 m-6 0 l6 0 l0 6 M${x + 20} ${ym + 6} l12 -9 m-6 0 l6 0 l0 6` }),
    );
    if (status === 'burnt') g.append(s('path', { class: 'sch-burnt', d: `M${x - 14} ${ym - 14} l28 28 M${x + 14} ${ym - 14} l-28 28` }));
  }
  const shownX = it.kind === 'led' ? textX + 16 : textX;
  g.append(
    s('text', { class: 'sch-label', x: shownX, y: ym - 6 }, it.label),
    s('text', { class: 'sch-value', x: shownX, y: ym + 10 }, it.value),
  );
  if (Math.abs(current) >= LED_MODEL.dimA && !state.hideCurrents) {
    g.append(s('text', { class: `sch-current${Math.abs(current) > LED_MODEL.maxA && it.kind === 'led' ? ' warn' : ''}`, x: shownX, y: ym + 26 }, formatAmps(current)));
  }
}
