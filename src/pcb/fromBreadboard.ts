/**
 * Breadboard to PCB Maker: the sandbox's circuit drawn as a schematic, ready for a real board.
 * Each part becomes a symbol (and so a footprint) with the pads its legs stand for; each
 * breadboard net (strips joined by jumper wires) becomes wires on the sheet. The layout is a
 * ladder: the parts in a row, and under them one horizontal wire per net that every pin on the
 * net drops down to. The battery's − is named GND, its + "+9V" (when the voltage has a power
 * symbol), as a designer would. Pure: the sandbox and the tests share it.
 */

import { buildNetlist } from '../circuit/netlist';
import { pinsOf } from '../circuit/rules';
import { PART_NUMBERS } from '../circuit/datasheets';
import type { Circuit, Part } from '../circuit/types';
import { fetModel, fetSpec } from '../sim/analyze';
import { formatFarads, formatOhms, formatTurns } from '../ui/format';
import { refPrefix } from './footprints';
import { courtyard, followParts, type Board } from './model';
import { MAKER_SIZE, emptyBoard, type MakerSave } from './pcbMaker';
import { POWER_NETS, SCH_GRID, SYMBOLS, nextRef, type SchPower, type SchSymbol, type SchWire, type Schematic } from './schematic';

const G = SCH_GRID;

/** One part to draw: its footprint, value, the label it had and the net of each pad. */
interface Item {
  fp: string;
  value: string;
  label: string;
  /** Pad number → breadboard net. */
  nets: Map<string, string>;
}

/** Footprint, value and pad numbers (in the order of `pinsOf`) of a breadboard part. */
function partInfo(p: Part): { fp: string; value: string; pads: string[] } | null {
  switch (p.kind) {
    case 'resistor':
      return { fp: p.smd ? 'R_0805' : 'R_THT', value: p.ohms !== undefined ? formatOhms(p.ohms) : (p.unmarked ?? 'R'), pads: ['1', '2'] };
    // legs[0] is the anode: pad 2 (A); legs[1] the cathode: pad 1 (K).
    case 'led':
      return { fp: 'LED_THT', value: p.ledColor ?? 'red', pads: ['2', '1'] };
    case 'diode':
      return { fp: 'D_DO41', value: PART_NUMBERS.diode ?? 'diode', pads: ['2', '1'] };
    case 'zener':
      return { fp: 'D_DO35', value: PART_NUMBERS.zener ?? 'zener', pads: ['2', '1'] };
    // Electrolytics: legs[0] is +, pad 1. Film capacitors have no polarity: a plain two-pad C.
    case 'capacitor':
      if (p.film) return { fp: 'C_DISC', value: formatFarads(p.uf ?? 0.1), pads: ['1', '2'] };
      return { fp: 'CP_RADIAL', value: `${p.uf ?? 100} µF`, pads: ['1', '2'] };
    case 'inductor':
      return { fp: 'L_AXIAL', value: '100 mH', pads: ['1', '2'] };
    // Pin 1, wiper, pin 3.
    case 'pot':
      return { fp: 'R_POT', value: formatOhms(p.ohms ?? 10000), pads: ['1', '2', '3'] };
    case 'ldr':
      return { fp: 'R_LDR', value: 'LDR', pads: ['1', '2'] };
    case 'reg':
      return (p.model ?? 'LM7805') === 'LM317' ? { fp: 'U_317', value: 'LM317', pads: ['1', '2', '3'] } : { fp: 'U_7805', value: 'LM7805', pads: ['1', '2', '3'] };
    case 'lamp':
      return { fp: 'LAMP', value: '6V 50mA', pads: ['1', '2'] };
    // legs[0] is the + lead (the red dot): pad 1.
    case 'motor':
      return { fp: 'MOTOR', value: 'DC 9V', pads: ['1', '2'] };
    case 'switch':
      return { fp: 'SW_SPST', value: 'switch', pads: ['1', '2'] };
    case 'button':
      return { fp: 'SW_PUSH', value: 'button', pads: ['1', '2'] };
    // A, COM, B.
    case 'spdt':
      return { fp: 'SW_SPDT', value: 'SPDT', pads: ['1', '2', '3'] };
    // Emitter, base, collector.
    case 'npn':
      return { fp: 'TO92', value: PART_NUMBERS.npn ?? 'NPN', pads: ['1', '2', '3'] };
    case 'pnp':
      return { fp: 'TO92_PNP', value: PART_NUMBERS.pnp ?? 'PNP', pads: ['1', '2', '3'] };
    // Pads in the order of its pins in the row (see FET_MODELS).
    case 'fet': {
      const m = fetSpec(p);
      const fp = m.to220 ? (m.channel === 'p' ? 'TO220_PMOS' : 'TO220') : m.jfet ? 'TO92_JFET' : 'TO92_NMOS';
      return { fp, value: fetModel(p), pads: ['1', '2', '3'] };
    }
    // R, common cathode, G, B.
    case 'rgb':
      return { fp: 'LED_RGB', value: 'RGB', pads: ['1', '2', '3', '4'] };
    // Coil, coil, COM, NO.
    case 'relay':
      return { fp: 'RELAY_4P', value: 'relay', pads: ['1', '2', '3', '4'] };
    // P1, P2, S1, S2.
    case 'transformer':
      return { fp: 'XFMR', value: formatTurns(p.turns ?? 1), pads: ['1', '2', '3', '4'] };
    case 'timer':
      return { fp: 'DIP8', value: PART_NUMBERS.timer ?? 'NE555', pads: ['1', '2', '3', '4', '5', '6', '7', '8'] };
    default:
      return null;
  }
}

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** The breadboard circuit as a PCB Maker schematic. */
export function breadboardToSchematic(circuit: Circuit): Schematic {
  const net = buildNetlist(circuit, true);
  const b = circuit.battery;
  const dc = !b.ac;

  const items: Item[] = [
    { fp: dc ? 'BAT_2P' : 'TERM_2P', value: dc ? `${b.volts} V` : `${b.volts} V AC`, label: '', nets: new Map([['1', net.netOfHole(b.plus)], ['2', net.netOfHole(b.minus)]]) },
  ];
  for (const p of circuit.parts) {
    const info = partInfo(p);
    if (!info) continue;
    const holes = pinsOf(p);
    // A part whose pins miss the holes has only its two legs: the rest are left unconnected.
    const nets = new Map(info.pads.map((pad, i) => [pad, holes.length === info.pads.length ? net.netOfHole(holes[i]) : i === 0 ? net.netOfHole(p.legs[0]) : i === info.pads.length - 1 ? net.netOfHole(p.legs[1]) : `nc:${p.id}:${pad}`]));
    items.push({ fp: info.fp, value: info.value, label: p.label, nets });
  }

  // References: the breadboard's labels where they fit KiCad's letters, the next free number otherwise.
  const refs: string[] = items.map(() => '');
  const taken = new Set<string>();
  items.forEach((it, i) => {
    if (new RegExp(`^${refPrefix(it.fp)}\\d+$`).test(it.label) && !taken.has(it.label)) {
      refs[i] = it.label;
      taken.add(it.label);
    }
  });
  items.forEach((it, i) => {
    if (refs[i]) return;
    refs[i] = nextRef(refPrefix(it.fp), taken);
    taken.add(refs[i]);
  });

  // Nets worth a wire: two pins or more.
  const count = new Map<string, number>();
  for (const it of items) for (const n of it.nets.values()) count.set(n, (count.get(n) ?? 0) + 1);
  const wired = (n: string): boolean => (count.get(n) ?? 0) > 1;

  const symbols: SchSymbol[] = [];
  const wires: SchWire[] = [];
  /** Where each net's pins come down: x of the drop, and the wire end to finish at the bus. */
  const drops = new Map<string, { x: number; from: { x: number; y: number } }[]>();
  let cursor = 0;
  let bottom = 0;
  let wid = 0;
  const wire = (a: { x: number; y: number }, c: { x: number; y: number }): void => {
    if (Math.abs(a.x - c.x) < 1e-6 && Math.abs(a.y - c.y) < 1e-6) return;
    wires.push({ id: `w${++wid}`, a: { x: r4(a.x), y: r4(a.y) }, b: { x: r4(c.x), y: r4(c.y) } });
  };

  type Side = 'left' | 'right' | 'up' | 'down';
  const side = (p: { x: number; y: number }): Side => (Math.abs(p.x) >= Math.abs(p.y) ? (p.x < 0 ? 'left' : 'right') : p.y < 0 ? 'up' : 'down');
  const pinsOfItem = items.map((it) => SYMBOLS[it.fp].pins.map((p) => ({ ...p, net: it.nets.get(p.num)!, side: side(p) })).filter((p) => wired(p.net)));

  // Neighbours joined straight across: a two-pin net from the right of one part to the left of the
  // next, at the same height, with no other wire of theirs in the way. The rest go down to a bus.
  const direct = new Set<string>();
  for (let i = 0; i + 1 < items.length; i++) {
    const a = pinsOfItem[i];
    const c = pinsOfItem[i + 1];
    if (c.some((q) => q.side === 'up')) continue;
    for (const p of a.filter((x) => x.side === 'right')) {
      const q = c.find((x) => x.side === 'left' && x.net === p.net && x.y === p.y);
      if (!q || count.get(p.net) !== 2) continue;
      if (a.some((x) => x.side === 'right' && x.y < p.y) || c.some((x) => x.side === 'left' && x.y < q.y)) continue;
      direct.add(`${i}:${p.num}`).add(`${i + 1}:${q.num}`);
    }
  }
  /** Direct wires waiting for the next part to be placed: from where, at what height. */
  let pending: { x: number; y: number }[] = [];

  items.forEach((it, i) => {
    const def = SYMBOLS[it.fp];
    const all = def.pins;
    const minX = Math.min(...all.map((p) => p.x));
    const maxX = Math.max(...all.map((p) => p.x));
    const minY = Math.min(...all.map((p) => p.y));
    const maxY = Math.max(...all.map((p) => p.y));
    const live = pinsOfItem[i].filter((p) => !direct.has(`${i}:${p.num}`));
    // Lowest pins take the nearest lanes, so no pin's wire crosses another's; wires from the top go round the outside.
    const byLow = (a: { y: number }, c: { y: number }): number => c.y - a.y;
    const left = live.filter((p) => p.side === 'left').sort(byLow);
    const right = live.filter((p) => p.side === 'right').sort(byLow);
    const up = live.filter((p) => p.side === 'up');
    const down = live.filter((p) => p.side === 'down');
    const leftLanes = left.length + up.length;
    // Room for the reference and value written beside the body.
    const textRight = Math.max(def.refAt[0], def.valueAt[0]) + (def.refAt[0] > 0 ? Math.max(it.value.length, refs[i].length) * 0.9 : (it.value.length * 0.9) / 2);
    const extLeft = Math.min(minX - leftLanes * G, -((it.value.length * 0.9) / 2));
    const extRight = Math.max(maxX + right.length * G, textRight);
    const sx = r4(Math.ceil((cursor - extLeft) / G) * G);
    const sy = 0;
    symbols.push({ ref: refs[i], fp: it.fp, value: it.value, x: sx, y: sy, rot: 0 });
    cursor = sx + extRight + 2 * G;
    bottom = Math.max(bottom, sy + maxY);
    for (const w of pending) {
      const q = pinsOfItem[i].find((x) => x.side === 'left' && direct.has(`${i}:${x.num}`) && x.y === w.y - sy)!;
      wire(w, { x: sx + q.x, y: sy + q.y });
    }
    pending = pinsOfItem[i].filter((x) => x.side === 'right' && direct.has(`${i}:${x.num}`)).map((x) => ({ x: sx + x.x, y: sy + x.y }));

    const drop = (n: string, x: number, from: { x: number; y: number }): void => {
      drops.set(n, [...(drops.get(n) ?? []), { x: r4(x), from }]);
    };
    left.forEach((p, k) => {
      const lane = sx + minX - (k + 1) * G;
      wire({ x: sx + p.x, y: sy + p.y }, { x: lane, y: sy + p.y });
      drop(p.net, lane, { x: lane, y: sy + p.y });
    });
    right.forEach((p, k) => {
      const lane = sx + maxX + (k + 1) * G;
      wire({ x: sx + p.x, y: sy + p.y }, { x: lane, y: sy + p.y });
      drop(p.net, lane, { x: lane, y: sy + p.y });
    });
    up.forEach((p, k) => {
      const lane = sx + minX - (left.length + k + 1) * G;
      const top = sy + minY - (k + 1) * G;
      wire({ x: sx + p.x, y: sy + p.y }, { x: sx + p.x, y: top });
      wire({ x: sx + p.x, y: top }, { x: lane, y: top });
      drop(p.net, lane, { x: lane, y: top });
    });
    for (const p of down) drop(p.net, sx + p.x, { x: sx + p.x, y: sy + p.y });
  });

  // The buses: the battery's + on top, its − at the bottom, the rest between in the order they start.
  const plus = net.netOfHole(b.plus);
  const minus = net.netOfHole(b.minus);
  const nets = [...drops.keys()].sort((a, c) => {
    const rank = (n: string): number => (n === plus ? 0 : n === minus ? 2 : 1);
    return rank(a) - rank(c) || Math.min(...drops.get(a)!.map((d) => d.x)) - Math.min(...drops.get(c)!.map((d) => d.x));
  });
  const x0 = Math.min(0, ...[...drops.values()].flat().map((d) => d.x)) - 2 * G;
  const vName = `+${b.volts}V`;
  const named = (n: string): string | null => (n === minus && n !== plus ? 'GND' : dc && n === plus && n !== minus && (POWER_NETS as readonly string[]).includes(vName) ? vName : null);
  const power: SchPower[] = [];
  nets.forEach((n, k) => {
    const y = r4(Math.ceil((bottom + 2 * G) / G) * G + k * 2 * G);
    const ds = drops.get(n)!;
    for (const d of ds) wire(d.from, { x: d.x, y });
    const xs = ds.map((d) => d.x);
    const name = named(n);
    const from = name ? x0 : Math.min(...xs);
    wire({ x: from, y }, { x: Math.max(...xs), y });
    if (name) power.push({ id: `p${power.length + 1}`, net: name, x: r4(x0), y });
  });
  // A battery net with a single pin still gets its name.
  for (const n of [plus, minus]) {
    if (drops.has(n)) continue;
    const name = named(n);
    const pin = items[0].nets.get('1') === n ? '1' : '2';
    if (!name) continue;
    const p = SYMBOLS[items[0].fp].pins.find((q) => q.num === pin)!;
    power.push({ id: `p${power.length + 1}`, net: name, x: r4(symbols[0].x + p.x), y: r4(symbols[0].y + p.y) });
  }

  return { symbols, wires, power };
}

/** A board about the size the parts need, on the maker's steps. */
function boardFor(symbols: SchSymbol[]): Board {
  const area = symbols.reduce((s, x) => {
    const c = courtyard({ ref: x.ref, fp: x.fp, value: x.value, x: 0, y: 0, rot: 0 });
    return s + 4 * c.hw * c.hh;
  }, 0);
  const side = Math.min(MAKER_SIZE.max, Math.max(MAKER_SIZE.min * 3, Math.ceil(Math.sqrt(area * 3) / MAKER_SIZE.step) * MAKER_SIZE.step));
  return emptyBoard(side, Math.max(MAKER_SIZE.min * 2, Math.round((side * 0.75) / MAKER_SIZE.step) * MAKER_SIZE.step));
}

/** What the PCB Maker opens with after "Move to PCB Maker": the schematic, its footprints waiting beside the board. */
export function makerFromBreadboard(circuit: Circuit): MakerSave {
  const sch = breadboardToSchematic(circuit);
  const board = boardFor(sch.symbols);
  board.footprints = followParts([], sch.symbols) ?? [];
  return { sch, board };
}
