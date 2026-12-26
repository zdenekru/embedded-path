/**
 * A small Ethernet network with Modbus TCP on it: a laptop, the cabinet's switch and the devices
 * outside, each a table of registers. Cables, addresses and PoE decide who hears whom; a question that
 * gets through is turned into the very bytes that would be on the wire, and so is its answer.
 */

import { t } from '../i18n';
import { WRITABLE, freshValve, valveAt, valveRegs, type Valve } from './devices';

/** `valve` and `pump` are made up (devices.ts); `patron` is the PLC in the cabinet, which only asks. */
export type NetModel = 'comet' | 'vacuu' | 'valve' | 'pump' | 'patron';

/** A device outside the cabinet with a network socket. */
export interface NetNode {
  id: string;
  /** B1… */
  name: string;
  /** What it is (translated). */
  desc: string;
  model: NetModel;
  ip: string;
  mask: string;
}

/** What a level gives: plain data, it is copied with the cabinet's setup. */
export interface NetSetup {
  nodes: NetNode[];
  /** Cables plugged in from the start: port keys, `pc:lan`, `sw:1`…`sw:5`, `B1:lan`. */
  cables?: [string, string][];
  pc?: { ip: string; mask: string };
  tool?: Partial<PollTool>;
}

/** What has power in the cabinet: the switch, and the PLC. */
export type Power = boolean | { sw: boolean; plc: boolean };
const swOn = (p: Power): boolean => (typeof p === 'boolean' ? p : p.sw);
const plcOn = (p: Power): boolean => (typeof p === 'boolean' ? p : p.plc);

/** How the tool shows registers: a 16-bit number with or without a sign, hex, or two registers as one float (which half comes first). */
export type Fmt = 's16' | 'u16' | 'hex' | 'floatHL' | 'floatLH';
export const FMTS: Fmt[] = ['s16', 'u16', 'hex', 'floatHL', 'floatLH'];

/** 3 and 4 read registers, 6 writes one. */
export type Fn = 3 | 4 | 6;

export interface PollTool {
  ip: string;
  unit: number;
  fn: Fn;
  /** As typed: with `base` 1 the wire carries one less. */
  addr: number;
  count: number;
  /** For function 6: what to write. */
  value: number;
  base: 0 | 1;
  fmt: Fmt;
}

export interface NetState {
  /** Draws what the devices measure in this cabinet. */
  seed: number;
  cables: { a: string; b: string }[];
  pc: { ip: string; mask: string };
  tool: PollTool;
  /** The notebook: what the player wrote down, by the note's id. */
  notes: Record<string, string>;
  /** Reads that got an answer: see `readKey`. */
  did: string[];
  /** When the vacuum pump was started (ms), 0 while it stands. */
  pump: number;
  /** The valves, by their node's id. */
  valves?: Record<string, Valve>;
  /** The PLC's table: where each of its network variables lives. */
  map?: Record<string, MapRow>;
}

/** One line of the PLC's table. A variable it reads is one bit of a register; one it writes sends 0, or `on`. */
export interface MapRow {
  node: string;
  addr: number;
  bit: number;
  on: number;
}
/** A network variable of a PLC program, and the line that is right for it. */
export interface NetVar extends MapRow {
  v: string;
  what: string;
  dir: 'in' | 'out';
}
/** The devices as they are now: the net's own, or those of a machine that a program is working. */
export interface Live {
  regs(n: NetNode): Map<number, number>;
  write(n: NetNode, addr: number, value: number): void;
}

/** Ports 1 to 4 of the switch feed a device over its cable (PoE), port 5 does not. */
export const SW_PORTS = 5;
const POE_PORTS = 4;
/** Devices that live from PoE only here; the others have a mains lead of their own. */
export const wantsPoe = (n: NetNode): boolean => n.model === 'comet';

export function freshNet(setup: NetSetup, seed = Math.floor(Math.random() * 1e6)): NetState {
  return {
    seed,
    cables: (setup.cables ?? []).map(([a, b]) => ({ a, b })),
    pc: { ...(setup.pc ?? { ip: '192.168.1.10', mask: '255.255.255.0' }) },
    tool: { ip: '', unit: 1, fn: 3, addr: 0, count: 1, value: 0, base: 0, fmt: 's16', ...setup.tool },
    notes: {}, did: [], pump: 0,
  };
}

/* ------------------------------------------------------------------ cables */

export const cableAt = (net: NetState, port: string): { a: string; b: string } | undefined => net.cables.find((c) => c.a === port || c.b === port);
export const otherEnd = (net: NetState, port: string): string | null => {
  const c = cableAt(net, port);
  return c ? (c.a === port ? c.b : c.a) : null;
};
/** Plugs a cable in; one socket holds one plug, so what was there comes out. False: nothing to join. */
export function plug(net: NetState, a: string, b: string): boolean {
  if (a.split(':')[0] === b.split(':')[0]) return false;
  net.cables = net.cables.filter((c) => ![c.a, c.b].some((p) => p === a || p === b));
  net.cables.push({ a, b });
  return true;
}
export function unplug(net: NetState, port: string): boolean {
  const n = net.cables.length;
  net.cables = net.cables.filter((c) => c.a !== port && c.b !== port);
  return net.cables.length < n;
}

/** Whether a device has power: its own lead, or a PoE port of a switch that is on. */
export function alive(net: NetState, n: NetNode, power: Power): boolean {
  if (n.model === 'patron') return plcOn(power);
  if (!wantsPoe(n)) return true;
  const [at, p] = (otherEnd(net, `${n.id}:lan`) ?? '').split(':');
  return swOn(power) && at === 'sw' && Number(p) <= POE_PORTS;
}
/** Whether a port's link light is on: a cable with something awake at both ends. */
export function linkUp(net: NetState, setup: NetSetup, port: string, power: Power): boolean {
  const awake = (p: string): boolean => {
    const id = p.split(':')[0];
    if (id === 'pc') return true;
    if (id === 'sw') return swOn(power);
    const n = setup.nodes.find((x) => x.id === id);
    return Boolean(n) && alive(net, n!, power);
  };
  const o = otherEnd(net, port);
  return Boolean(o) && awake(port) && awake(o!);
}
/** The switch's link lights: bit 0 = port 1. */
export const linkMask = (net: NetState, setup: NetSetup, power: Power): number =>
  Array.from({ length: SW_PORTS }, (_, i) => (linkUp(net, setup, `sw:${i + 1}`, power) ? 1 << i : 0)).reduce((a, b) => a | b, 0);

/* ------------------------------------------------------------------ addresses */

/** Four numbers from 0 to 255, as one 32-bit number; null when it is no address. */
export function parseIp(s: string): number | null {
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.some((x) => x > 255) ? null : p.reduce((a, x) => a * 256 + x, 0);
}
/** A mask is ones from the left, then zeros. */
export function parseMask(s: string): number | null {
  const m = parseIp(s);
  if (!m) return null;
  const inv = (~m) >>> 0;
  return (inv & (inv + 1)) === 0 ? m : null;
}
const netOf = (ip: number, mask: number): number => (ip & mask) >>> 0;
export const sameNet = (a: number, b: number, mask: number): boolean => netOf(a, mask) === netOf(b, mask);

export type Reach = { node: NetNode } | { fail: string };

/** Who answers at this address, as seen from the laptop; or what the laptop says instead. */
export function reach(net: NetState, setup: NetSetup, power: Power, target: string): Reach {
  const pc = parseIp(net.pc.ip);
  const mask = parseMask(net.pc.mask);
  const ip = parseIp(target);
  if (pc === null || mask === null) return { fail: t('The laptop’s own address or mask is not valid.', 'Vlastní adresa nebo maska notebooku není platná.') };
  if (ip === null) return { fail: t('That is not an IP address: it takes four numbers from 0 to 255 with dots between them.', 'To není IP adresa: patří tam čtyři čísla od 0 do 255 oddělená tečkami.') };
  if (!linkUp(net, setup, 'pc:lan', power)) return { fail: t('No link: the laptop’s network socket is dark. Is the cable in, and is what it leads to switched on?', 'Žádné spojení: síťová zásuvka notebooku nesvítí. Je v ní kabel a je to, kam vede, zapnuté?') };
  if (ip === pc) return { fail: t(`${target} is the laptop itself. Every device needs an address of its own.`, `${target} je sám notebook. Každé zařízení potřebuje vlastní adresu.`) };
  if (!sameNet(ip, pc, mask)) return { fail: t(`${target} is not in the laptop’s network, and there is no way out of it: the laptop is ${net.pc.ip}, mask ${net.pc.mask}.`, `${target} není v síti notebooku a žádná cesta z ní nevede: notebook má ${net.pc.ip}, masku ${net.pc.mask}.`) };
  const direct = otherEnd(net, 'pc:lan')!.split(':')[0];
  const node = setup.nodes.find((n) => {
    if (parseIp(n.ip) !== ip || !alive(net, n, power)) return false;
    return direct === n.id || (direct === 'sw' && otherEnd(net, `${n.id}:lan`)?.startsWith('sw:'));
  });
  // The answer has to find its way back too.
  if (!node || !sameNet(ip, pc, parseMask(node.mask)!)) return { fail: t(`Timeout: nobody at ${target} answers.`, `Vypršel čas: na ${target} nikdo neodpovídá.`) };
  return { node };
}

/* ------------------------------------------------------------------ what the devices measure */

/** What the devices measure in this cabinet: fixed by its seed, so what is written down stays true. */
export function world(net: NetState): { temp: number; rh: number; dew: number; air: number; vac: number } {
  const r = (k: number): number => {
    const x = Math.sin(net.seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const temp = Math.round(190 + r(1) * 79) / 10;
  const rh = Math.round(350 + r(2) * 249) / 10;
  // Dew point by the Magnus formula.
  const g = Math.log(rh / 100) + (17.62 * temp) / (243.12 + temp);
  const dew = Math.round(((243.12 * g) / (17.62 - g)) * 10) / 10;
  // Air: a multiple of four, so that its two halves the wrong way round give next to nothing, never a believable number.
  return { temp, rh, dew, air: 984 + 4 * Math.floor(r(3) * 6), vac: Math.round(20 + r(4) * 69) / 10 };
}
/** How long the chamber takes to get down to its lowest pressure, ms. */
export const PUMP_MS = 9000;
/** Pressure in the vacuum chamber now, mbar, to three digits as the controller shows it. */
export function pressure(net: NetState, now: number): number {
  const { air, vac } = world(net);
  if (!net.pump) return air;
  const age = now - net.pump;
  if (age >= PUMP_MS || age < 0) return vac;
  const p = vac + (air - vac) * Math.exp(-age / 1200) * (1 - age / PUMP_MS);
  return Number(p.toPrecision(3));
}

/** A float32 as two registers, high half first. */
export function floatRegs(x: number): [number, number] {
  const v = new DataView(new ArrayBuffer(4));
  v.setFloat32(0, x);
  return [v.getUint16(0), v.getUint16(2)];
}
export function regsFloat(hi: number, lo: number): number {
  const v = new DataView(new ArrayBuffer(4));
  v.setUint16(0, hi);
  v.setUint16(2, lo);
  return v.getFloat32(0);
}
export const signed = (x: number): number => (x > 0x7fff ? x - 0x10000 : x);
const u16 = (x: number): number => x & 0xffff;

/**
 * The registers of each device, from its manual.
 * Comet Web Sensor T3610: IE-SNC-Tx6xx, chapter Modbus TCP: function 03 only, tenths as int16.
 * VACUU·SELECT: 20901392 V1.6: #40912 pressure in three registers. #40812 is set to floating point here:
 * the low half comes first, the third register is unused (the manual's own example answers 0000 4478 8000).
 */
function registers(net: NetState, n: NetNode, now: number): Map<number, number> {
  if (n.model === 'comet') {
    const w = world(net);
    const x = (v: number): number => u16(Math.round(v * 10));
    return new Map([[49, x(w.temp)], [50, x(w.rh)], [51, x(w.dew)], [53, x(w.dew)], [4151, 4175]]);
  }
  if (n.model === 'valve') {
    const v = net.valves?.[n.id] ?? freshValve();
    return valveRegs(v.sp, valveAt(v, now), v.ctl);
  }
  if (n.model !== 'vacuu') return new Map();
  const [hi, lo] = floatRegs(pressure(net, now));
  return new Map([[40812, 1], [40912, lo], [40913, hi], [40914, 0x8000]]);
}

/** The devices that live in the net itself; only its valves can be written to. */
export const netLive = (net: NetState, now: number): Live => ({
  regs: (n) => registers(net, n, now),
  write(n, addr, value) {
    if (n.model !== 'valve') return;
    const v = ((net.valves ??= {})[n.id] ??= freshValve());
    // From here on it heads somewhere else.
    Object.assign(v, { from: valveAt(v, now), t0: now }, addr === 0 ? { sp: value } : { ctl: value });
  },
});
/** How a device takes a write: 0 it does, else the exception's number. */
export function refuses(n: NetNode, regs: Map<number, number>, addr: number, value: number): number {
  const w = WRITABLE[n.model];
  if (!w) return 1;
  if (!regs.has(addr) || !w[addr]) return 2;
  return value < w[addr][0] || value > w[addr][1] ? 3 : 0;
}

/* ------------------------------------------------------------------ Modbus TCP */

/** A stretch of a message: its bytes and what they say. */
export interface Field {
  key: 'tid' | 'pid' | 'len' | 'unit' | 'fn' | 'addr' | 'qty' | 'value' | 'bytes' | 'data' | 'ex';
  name: string;
  bytes: number[];
  text: string;
}
export interface Exchange {
  /** Transaction number. */
  n: number;
  req: Field[];
  res: Field[];
  regs?: number[];
  /** Function 6 went through: what was written where. */
  wrote?: { addr: number; value: number };
  /** Exception code. */
  ex?: number;
  node: string;
}

const w2 = (x: number): number[] => [(x >> 8) & 255, x & 255];
export const hex = (x: number, n = 2): string => x.toString(16).toUpperCase().padStart(n, '0');

export const FN_NAME: Record<Fn, string> = {
  3: t('read holding registers', 'čtení uchovávacích registrů'),
  4: t('read input registers', 'čtení vstupních registrů'),
  6: t('write one register', 'zápis jednoho registru'),
};
export function exText(code: number, fn: Fn = 3): string {
  if (code === 1) return t('illegal function: this device does not know that function code', 'neplatná funkce: tenhle kód funkce zařízení nezná');
  if (code === 2 && fn === 6) return t('illegal data address: there is no such register, or it can only be read', 'neplatná adresa: takový registr tu není, nebo se dá jen číst');
  if (code === 3 && fn === 6) return t('illegal data value: this register does not take such a number', 'neplatná hodnota: takové číslo tenhle registr nevezme');
  if (code === 2) return t('illegal data address: there is no such register', 'neplatná adresa: takový registr tu není');
  return t('illegal data value: the question itself makes no sense (1 to 125 registers at a time)', 'neplatná hodnota: samotný dotaz nedává smysl (najednou jde číst 1 až 125 registrů)');
}

function frame(n: number, unit: number, pdu: Field[]): Field[] {
  const len = 1 + pdu.reduce((a, f) => a + f.bytes.length, 0);
  return [
    { key: 'tid', name: t('Transaction', 'Transakce'), bytes: w2(n), text: t(`No. ${n}: the answer carries the same number, so it finds its question`, `č. ${n}: odpověď nese stejné číslo, a tak najde svůj dotaz`) },
    { key: 'pid', name: t('Protocol', 'Protokol'), bytes: [0, 0], text: t('0 means Modbus', '0 znamená Modbus') },
    { key: 'len', name: t('Length', 'Délka'), bytes: w2(len), text: t(`${len} more bytes follow`, `následuje ještě ${len} bajtů`) },
    { key: 'unit', name: t('Unit', 'Jednotka'), bytes: [unit], text: t(`${unit}: which device behind a gateway; over TCP many devices take any`, `${unit}: které zařízení za převodníkem; po TCP vezme spousta zařízení jakékoli`) },
    ...pdu,
  ];
}

/** The address that goes on the wire for the one typed into the tool. */
export const wireAddr = (tool: PollTool): number => tool.addr - tool.base;
export const readKey = (node: string, addr: number, count: number, base: 0 | 1): string => `${node} ${addr}+${count} b${base}`;

/** The tool asks once. The connection fails before any Modbus is sent, or there is an answer (which may be a refusal). */
export function ask(net: NetState, setup: NetSetup, power: Power, now: number, n: number, live: Live = netLive(net, now)): Exchange | { fail: string } {
  const { tool } = net;
  const addr = wireAddr(tool);
  if (!Number.isInteger(tool.addr) || addr < 0 || addr > 0xffff) {
    return { fail: tool.addr === 0 && tool.base === 1 ? t('Counting from 1 there is no register 0.', 'Když se počítá od 1, registr 0 není.') : t('A register address is a whole number from 0 to 65535.', 'Adresa registru je celé číslo od 0 do 65535.') };
  }
  if (tool.fn === 6 ? !Number.isInteger(tool.value) || tool.value < 0 || tool.value > 0xffff : false) return { fail: t('What to write? A register holds a whole number from 0 to 65535.', 'Co zapsat? Do registru se vejde celé číslo od 0 do 65535.') };
  if (tool.fn !== 6 && (!Number.isInteger(tool.count) || tool.count < 1 || tool.count > 999)) return { fail: t('How many registers? At least one.', 'Kolik registrů? Aspoň jeden.') };
  if (!Number.isInteger(tool.unit) || tool.unit < 0 || tool.unit > 255) return { fail: t('The unit is a number from 0 to 255.', 'Jednotka je číslo od 0 do 255.') };
  const r = reach(net, setup, power, tool.ip);
  if ('fail' in r) return r;
  if (r.node.model === 'patron') return { fail: t(`${r.node.name} is there, but it does not answer Modbus: this PLC only asks.`, `${r.node.name} tam je, ale na Modbus neodpovídá: tohle PLC se jen ptá.`) };
  const { count, fn, unit, value } = tool;
  const fnField: Field = { key: 'fn', name: t('Function', 'Funkce'), bytes: [fn], text: `${hex(fn)}: ${FN_NAME[fn]}` };
  const addrField: Field = { key: 'addr', name: fn === 6 ? t('Address', 'Adresa') : t('Start address', 'Počáteční adresa'), bytes: w2(addr), text: `0x${hex(addr, 4)} = ${addr}` };
  const req = frame(n, unit, [
    fnField,
    addrField,
    fn === 6
      ? { key: 'value', name: t('New value', 'Nová hodnota'), bytes: w2(value), text: `0x${hex(value, 4)} = ${value}` }
      : { key: 'qty', name: t('How many', 'Kolik'), bytes: w2(count), text: t(count === 1 ? '1 register' : `${count} registers`, `registrů: ${count}`) },
  ]);
  const map = live.regs(r.node);
  const want = Array.from({ length: Math.min(count, 126) }, (_, i) => addr + i);
  const ex = fn === 6 ? refuses(r.node, map, addr, value) : fn !== 3 ? 1 : count > 125 ? 3 : want.every((a) => map.has(a)) ? 0 : 2;
  if (ex) {
    return {
      n, req, ex, node: r.node.id,
      res: frame(n, unit, [
        { key: 'fn', name: t('Function', 'Funkce'), bytes: [fn | 0x80], text: t(`${hex(fn)} with the top bit set (+80): an exception`, `${hex(fn)} s nastaveným horním bitem (+80): výjimka`) },
        { key: 'ex', name: t('Exception', 'Výjimka'), bytes: [ex], text: `${hex(ex)}: ${exText(ex, fn)}` },
      ]),
    };
  }
  if (fn === 6) {
    live.write(r.node, addr, value);
    // The answer to a write is the very same message once more.
    return { n, req, res: req, wrote: { addr, value }, node: r.node.id };
  }
  const regs = want.map((a) => map.get(a)!);
  return {
    n, req, regs, node: r.node.id,
    res: frame(n, unit, [
      fnField,
      { key: 'bytes', name: t('Bytes of data', 'Bajtů dat'), bytes: [count * 2], text: t(`${count * 2}: two for each register`, `${count * 2}: dva na každý registr`) },
      ...regs.map((v, i): Field => ({ key: 'data', name: t(`Register ${addr + i}`, `Registr ${addr + i}`), bytes: w2(v), text: `0x${hex(v, 4)} = ${v}${signed(v) !== v ? t(` (with a sign ${signed(v)})`, ` (se znaménkem ${signed(v)})`) : ''}` })),
    ]),
  };
}

/** What an exchange proves, for the goals: a read, a refused write, a valve found standing where it was told to. */
export function proofs(net: NetState, x: Exchange): string[] {
  const addr = wireAddr(net.tool);
  if (x.ex) return net.tool.fn === 6 ? [`${x.node} no ${addr} ex${x.ex}`] : [];
  if (!x.regs) return [];
  const v = net.valves?.[x.node];
  const at = x.regs[1 - addr];
  return [readKey(x.node, addr, x.regs.length, net.tool.base), ...(v?.ctl && addr <= 1 && at === v.sp ? [`${x.node} at ${at}`] : [])];
}

/* ------------------------------------------------------------------ the PLC's table */

/** Why the PLC cannot talk to a device, or null. Its own address and those of the devices are set right. */
export function plcCut(net: NetState, setup: NetSetup, power: Power, node: string): string | null {
  const plc = setup.nodes.find((n) => n.model === 'patron');
  const n = setup.nodes.find((x) => x.id === node);
  if (!plc || !n) return t('no device chosen', 'není vybrané zařízení');
  if (!plcOn(power)) return t('A1 has no power', 'A1 nemá napájení');
  const there = (id: string): boolean => linkUp(net, setup, `${id}:lan`, power) && Boolean(otherEnd(net, `${id}:lan`)?.startsWith('sw:'));
  const direct = otherEnd(net, `${plc.id}:lan`) === `${n.id}:lan`;
  if (direct && alive(net, n, power)) return null;
  if (!there(plc.id)) return t('A1 has no link: is its network cable in?', 'A1 nemá spojení: je v něm síťový kabel?');
  return there(n.id) ? null : t(`timeout: ${n.name} does not answer`, `vypršel čas: ${n.name} neodpovídá`);
}
export const rowDone = (v: NetVar, r: MapRow | undefined): r is MapRow => Boolean(r && r.node) && [r!.addr, v.dir === 'in' ? r!.bit : r!.on].every((x) => Number.isInteger(x) && x >= 0) && r!.addr <= 0xffff && (v.dir === 'in' ? r!.bit < 16 : r!.on <= 0xffff);
/** Whether a line leads where it should. */
export const rowOk = (net: NetState, v: NetVar): boolean => {
  const r = net.map?.[v.v];
  return rowDone(v, r) && r.node === v.node && r.addr === v.addr && (v.dir === 'in' ? r.bit === v.bit : r.on === v.on);
};
/** What a line does right now, as the PLC would report it. */
export function rowState(net: NetState, setup: NetSetup, power: Power, live: Live, v: NetVar): { ok: boolean; text: string } {
  const r = net.map?.[v.v];
  if (!rowDone(v, r)) return { ok: false, text: t('not filled in yet', 'zatím nevyplněno') };
  const cut = plcCut(net, setup, power, r.node);
  if (cut) return { ok: false, text: cut };
  const n = setup.nodes.find((x) => x.id === r.node)!;
  const regs = live.regs(n);
  if (n.model === 'patron') return { ok: false, text: t('A1 cannot ask itself', 'A1 se nemůže ptát samo sebe') };
  if (v.dir === 'in') {
    const x = regs.get(r.addr);
    if (x === undefined) return { ok: false, text: t(`exception 02: ${exText(2)}`, `výjimka 02: ${exText(2)}`) };
    return { ok: true, text: t(`register ${r.addr} = ${x}, bit ${r.bit} = ${(x >> r.bit) & 1}`, `registr ${r.addr} = ${x}, bit ${r.bit} = ${(x >> r.bit) & 1}`) };
  }
  const ex = refuses(n, regs, r.addr, r.on);
  if (ex) return { ok: false, text: t(`exception ${hex(ex)}: ${exText(ex, 6)}`, `výjimka ${hex(ex)}: ${exText(ex, 6)}`) };
  return { ok: true, text: t(`sends 0 or ${r.on} to register ${r.addr}, now ${regs.get(r.addr)}`, `posílá 0 nebo ${r.on} do registru ${r.addr}, teď ${regs.get(r.addr)}`) };
}
/** The lines a program can really use now. */
export function rowsLive(net: NetState, setup: NetSetup, power: Power, vars: readonly NetVar[]): Record<string, MapRow> {
  return Object.fromEntries(vars.flatMap((v) => {
    const r = net.map?.[v.v];
    return rowDone(v, r) && !plcCut(net, setup, power, r.node) ? [[v.v, r]] : [];
  }));
}

/* ------------------------------------------------------------------ showing registers */

/** A float the way a tool prints it: six digits, tiny and huge ones as a power of ten. */
export function floatText(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (x === 0) return '0';
  const a = Math.abs(x);
  return a < 1e-4 || a >= 1e7 ? x.toExponential(3) : String(Number(x.toPrecision(6)));
}
/** One line for each value: how many registers it takes and what it reads. A register left over from a pair: a dash. */
export function decode(regs: number[], fmt: Fmt): { at: number; size: 1 | 2; text: string }[] {
  if (fmt === 's16' || fmt === 'u16' || fmt === 'hex') {
    return regs.map((v, at) => ({ at, size: 1, text: fmt === 'hex' ? `0x${hex(v, 4)}` : String(fmt === 's16' ? signed(v) : v) }));
  }
  const out: { at: number; size: 1 | 2; text: string }[] = [];
  for (let at = 0; at < regs.length; at += 2) {
    if (at + 1 >= regs.length) out.push({ at, size: 1, text: '–' });
    else out.push({ at, size: 2, text: floatText(fmt === 'floatHL' ? regsFloat(regs[at], regs[at + 1]) : regsFloat(regs[at + 1], regs[at])) });
  }
  return out;
}

/* ------------------------------------------------------------------ the notebook */

/** Something to write down: a value the player has to work out from what was read. */
export interface Note {
  id: string;
  label: string;
  unit: string;
  ok(net: NetState, value: number): boolean;
}
export const noteValue = (text: string | undefined): number | null => {
  const s = (text ?? '').trim().replace(',', '.').replace('−', '-');
  return s === '' || !Number.isFinite(Number(s)) ? null : Number(s);
};
export const noteOk = (net: NetState, n: Note): boolean => {
  const v = noteValue(net.notes[n.id]);
  return v !== null && n.ok(net, v);
};
