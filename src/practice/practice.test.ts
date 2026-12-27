import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterMode, type MeterState } from '../circuit/meter';
import type { Battery, FetModel, LedColor, Part, RegModel } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { Bench } from '../challenge/testBench';
import { buttonD2, pinLed, powerWires } from '../mcu/solutions';
import { CHALLENGES, labSupply, type ChallengeDef, type GoalCtx } from '../challenge/challenges';
import { HEXES } from '../map/hexes';
import { CAB_CHALLENGES } from '../cabinet/cabChallenges';
import { PLC_CHALLENGES } from '../plc/plcChallenges';
import { PCB_CHALLENGES, pcbCtx, startBoard } from '../pcb/pcbChallenges';
import { allPads, type Board, type Layer, type Pt } from '../pcb/model';
import { freshCabinet } from '../cabinet/model';
import { simulate as simCabinet, wireChecks } from '../cabinet/sim';
import { BB_NEEDS, BB_PRACTICE, bbId } from './bbPractice';
import { PCB_PRACTICE, pcbId } from './pcbPractice';
import { CAB_PRACTICE, cabId } from './cabPractice';
import { PLC_PRACTICE, plcId } from './plcPractice';
import { PRACTICE, SANDBOX_KINDS, newlyUnlocked, nextPractice, practiceCode, unlockedPractice } from './practice';

// ---------------------------------------------------------------- breadboard parts

let n = 0;
const id = (p: string): string => `${p}${++n}`;
const H = (s: string): HoleId => s as HoleId;
const w = (a: string, b: string): Part => ({ id: id('w'), kind: 'wire', label: 'W', legs: [H(a), H(b)] });
const r = (ohms: number, a: string, b: string): Part => ({ id: id('r'), kind: 'resistor', label: 'R', legs: [H(a), H(b)], ohms });
const led = (a: string, k: string, ledColor: LedColor = 'red'): Part => ({ id: id('d'), kind: 'led', label: 'D', legs: [H(a), H(k)], ledColor });
const sw = (a: string, b: string, closed = false): Part => ({ id: id('s'), kind: 'switch', label: 'S', legs: [H(a), H(b)], closed });
const btn = (a: string, b: string, closed = false): Part => ({ id: id('b'), kind: 'button', label: 'PB', legs: [H(a), H(b)], closed });
const dio = (a: string, k: string): Part => ({ id: id('x'), kind: 'diode', label: 'D', legs: [H(a), H(k)] });
const npn = (e: string, c: string): Part => ({ id: id('q'), kind: 'npn', label: 'Q', legs: [H(e), H(c)] });
const pnp = (e: string, c: string): Part => ({ id: id('q'), kind: 'pnp', label: 'Q', legs: [H(e), H(c)] });
const fet = (fetModel: FetModel, a: string, b: string): Part => ({ id: id('q'), kind: 'fet', label: 'Q', legs: [H(a), H(b)], fet: fetModel });
const reg = (a: string, b: string, model: RegModel = 'LM7805'): Part => ({ id: id('u'), kind: 'reg', label: 'U', legs: [H(a), H(b)], model });
const pot = (a: string, b: string, ohms: number, pos: number): Part => ({ id: id('rv'), kind: 'pot', label: 'RV', legs: [H(a), H(b)], ohms, pos });
const ldr = (a: string, b: string): Part => ({ id: id('l'), kind: 'ldr', label: 'LDR', legs: [H(a), H(b)] });
const rgb = (a: string, b: string): Part => ({ id: id('rgb'), kind: 'rgb', label: 'D', legs: [H(a), H(b)] });
const relay = (a: string, b: string): Part => ({ id: id('k'), kind: 'relay', label: 'K', legs: [H(a), H(b)] });
const spdt = (a: string, b: string, closed = false): Part => ({ id: id('s'), kind: 'spdt', label: 'S', legs: [H(a), H(b)], closed });
const lamp = (a: string, b: string): Part => ({ id: id('la'), kind: 'lamp', label: 'LA', legs: [H(a), H(b)] });
const motor = (a: string, b: string): Part => ({ id: id('m'), kind: 'motor', label: 'M', legs: [H(a), H(b)] });
const meter = (mode: MeterMode, red: string, black: string): MeterState => ({ ...newMeter(), mode, red: { hole: H(red) }, black: { hole: H(black) } });

/** + → R → LED → −, starting in column c (columns c … c+5). */
const loop = (c: number, ohms: number, color: LedColor = 'red'): Part[] => [w(`bp${c}`, `j${c}`), r(ohms, `h${c}`, `h${c + 4}`), led(`f${c + 4}`, `f${c + 5}`, color), w(`j${c + 5}`, `bn${c + 5}`)];
/** + → R → LED → LED → −, columns c … c+6. */
const pair = (c: number, ohms: number): Part[] => [w(`bp${c}`, `j${c}`), r(ohms, `h${c}`, `h${c + 4}`), led(`f${c + 4}`, `f${c + 5}`), led(`g${c + 5}`, `g${c + 6}`), w(`j${c + 6}`, `bn${c + 6}`)];
/** NPN at f10–f12 (E B C) with the LED on its collector from + through 470 Ω. */
const npnLed = (): Part[] => [npn('f10', 'f12'), w('j10', 'bn10'), led('g14', 'g12'), r(470, 'h14', 'h18'), w('bp18', 'j18')];
/** 2N7000 at f10–f12 (S G D), gate driven from a switch on + with a 10 kΩ pull-down. */
const nGate = (): Part[] => [fet('2N7000', 'f10', 'f12'), w('j10', 'bn10'), w('bp4', 'j4'), sw('h4', 'h6', true), w('i6', 'i11'), r(10000, 'h11', 'h7'), w('j7', 'bn7')];

interface Proof {
  parts: Part[];
  /** Meter positions tried one after another (latched goals stay met). */
  meters?: MeterState[];
  /** The source as the player has set it (the lab supply's volts, limit and OUT). */
  battery?: Battery;
  /** The program in the microcontroller board, and whether the button is tried. */
  code?: string;
  press?: boolean;
}

const PROOFS: Record<number, () => Proof> = {
  1: () => ({ parts: loop(5, 470) }),
  2: () => ({ parts: loop(5, 220) }),
  3: () => ({ parts: [w('bp5', 'j5'), r(220, 'h5', 'h9'), r(220, 'g9', 'g13'), led('f13', 'f14'), w('j14', 'bn14')] }),
  4: () => ({ parts: loop(5, 1000) }),
  5: () => ({ parts: [w('bp5', 'j5'), r(10000, 'h5', 'h9'), r(10000, 'g5', 'g9'), led('f9', 'f10'), w('j10', 'bn10')] }),
  6: () => ({ parts: [], meters: [meter('V', 'bp10', 'bn10')] }),
  7: () => ({ parts: loop(5, 470), meters: [meter('V', 'i5', 'i9')] }),
  8: () => ({ parts: [w('bp5', 'j5'), r(1000, 'h5', 'h9'), led('f9', 'f10')], meters: [meter('mA', 'j10', 'bn10')] }),
  9: () => ({ parts: [r(330, 'a5', 'a9'), r(10000, 'a15', 'a19')], meters: [meter('ohm', 'b5', 'b9'), meter('ohm', 'b15', 'b19')] }),
  10: () => ({ parts: loop(5, 220), meters: [meter('V', 'i9', 'i10')] }),
  11: () => ({ parts: [w('bp5', 'j5'), r(1000, 'h5', 'h9'), r(1000, 'g5', 'g9'), led('f9', 'f10'), w('j10', 'bn10')] }),
  12: () => ({ parts: [w('bp5', 'j5'), r(220, 'h5', 'h9'), led('f9', 'f10'), led('g10', 'g11'), led('h11', 'h12'), w('j12', 'bn12')] }),
  13: () => ({ parts: [...loop(5, 470), ...loop(12, 470)] }),
  14: () => ({ parts: [...pair(5, 470), ...pair(15, 470)] }),
  15: () => ({ parts: pair(5, 470), meters: [meter('V', 'i9', 'i10'), meter('V', 'i5', 'i9')] }),
  16: () => ({ parts: [w('bp5', 'j5'), r(470, 'h5', 'h9'), led('f9', 'f10'), sw('g10', 'g12', true), w('j12', 'bn12')] }),
  17: () => ({ parts: [w('bp5', 'j5'), sw('h5', 'h7', true), r(470, 'i7', 'i11'), led('f11', 'f12'), w('j12', 'bn12'), r(470, 'g7', 'g15'), led('f15', 'f16'), w('j16', 'bn16')] }),
  18: () => ({ parts: [w('bp5', 'j5'), sw('h5', 'h7', true), sw('i7', 'i9', true), r(470, 'h9', 'h13'), led('f13', 'f14'), w('j14', 'bn14')] }),
  19: () => ({ parts: [w('bp5', 'j5'), sw('h5', 'h7', true), btn('i5', 'i7'), r(470, 'g7', 'g11'), led('f11', 'f12'), w('j12', 'bn12')] }),
  20: () => ({ parts: [...loop(5, 470), w('bp12', 'j12'), btn('h12', 'h14', true), r(470, 'i14', 'i18'), led('f18', 'f19'), w('j19', 'bn19')] }),
  21: () => ({ parts: [w('bp5', 'j5'), r(470, 'h5', 'h9'), led('f9', 'f10'), w('j10', 'bn10'), btn('g9', 'g10')] }),
  22: () => ({ parts: [w('bp5', 'j5'), btn('h5', 'h7', true), btn('i5', 'i7'), btn('g5', 'g7'), r(470, 'f7', 'f11'), led('g11', 'g12'), w('j12', 'bn12')] }),
  23: () => ({ parts: [w('bp5', 'j5'), r(1000, 'h5', 'h9'), r(1000, 'g9', 'g13'), w('j13', 'bn13')], meters: [meter('V', 'i9', 'bn20')] }),
  24: () => ({ parts: [w('bp5', 'j5'), r(2200, 'h5', 'h9'), r(1000, 'g9', 'g13'), w('j13', 'bn13')], meters: [meter('V', 'i9', 'bn20')] }),
  25: () => ({ parts: [w('bp5', 'j5'), pot('f5', 'f7', 10000, 1 / 3), w('j7', 'bn7')], meters: [meter('V', 'i6', 'bn20')] }),
  26: () => ({ parts: [w('bp5', 'j5'), r(4700, 'h5', 'h9'), r(3300, 'g9', 'g13'), w('j13', 'bn13')], meters: [meter('V', 'i9', 'bn20')] }),
  27: () => ({ parts: loop(5, 330, 'green') }),
  28: () => ({ parts: loop(5, 220, 'blue') }),
  29: () => ({ parts: [...loop(5, 470, 'red'), ...loop(12, 470, 'green'), ...loop(19, 470, 'blue')] }),
  30: () => ({ parts: [w('bp5', 'j5'), r(470, 'h5', 'h9'), dio('g9', 'g12'), led('f12', 'f13'), w('j13', 'bn13')] }),
  31: () => ({ parts: loop(5, 470, 'yellow') }),
  32: () => ({ parts: [w('bp5', 'j5'), r(1000, 'h5', 'h9'), dio('g9', 'g12'), w('j12', 'bn12')], meters: [meter('V', 'i9', 'i12')] }),
  33: () => ({
    parts: [
      r(470, 'h10', 'h14'), led('f14', 'f15'), w('j15', 'bn15'),
      r(470, 'h20', 'h24'), led('f24', 'f25'), w('j25', 'bn25'),
      dio('g20', 'g16'), w('i16', 'i10'),
      w('bp8', 'j8'), btn('g8', 'g10', true),
      w('bp18', 'j18'), btn('i18', 'i20'),
    ],
  }),
  34: () => ({ parts: [w('bp5', 'j5'), r(220, 'h5', 'h9'), dio('g9', 'g12'), led('f12', 'f13'), w('j13', 'bn13')] }),
  35: () => ({ parts: [w('bp5', 'j5'), reg('f5', 'f7'), w('j6', 'bn6'), r(1000, 'h7', 'h11'), w('j11', 'bn11')], meters: [meter('V', 'i7', 'bn20')] }),
  36: () => ({ parts: [w('bp5', 'j5'), reg('f5', 'f7'), w('j6', 'bn6'), r(220, 'h7', 'h11'), led('f11', 'f12'), w('j12', 'bn12')] }),
  37: () => ({ parts: [...npnLed(), w('bp3', 'j3'), btn('h3', 'h5', true), r(10000, 'i5', 'i11')] }),
  38: () => ({ parts: [...npnLed(), w('bp5', 'j5'), r(10000, 'h5', 'h11'), btn('i11', 'i13'), w('j13', 'bn13')] }),
  39: () => ({ parts: [...npnLed(), w('bp5', 'j5'), r(1000000, 'h5', 'h11')] }),
  40: () => ({ parts: [...npnLed(), led('i16', 'i12'), r(470, 'h16', 'h20'), w('bp20', 'j20'), w('bp3', 'j3'), btn('h3', 'h5', true), r(10000, 'i5', 'i11')] }),
  41: () => ({ parts: [...npnLed(), w('bp5', 'j5'), r(220000, 'h5', 'h11'), ldr('i11', 'i13'), w('j13', 'bn13')] }),
  42: () => ({ parts: [pnp('f10', 'f12'), w('bp10', 'j10'), r(470, 'h12', 'h16'), led('f16', 'f17'), w('j17', 'bn17'), r(10000, 'h11', 'h7'), btn('i7', 'i5', true), w('j5', 'bn5')] }),
  43: () => ({ parts: [...nGate(), led('g14', 'g12'), r(470, 'h14', 'h18'), w('bp18', 'j18')] }),
  44: () => ({ parts: [...nGate(), motor('g12', 'g16'), w('bp16', 'j16')] }),
  45: () => ({ parts: [fet('IRF9540N', 'f10', 'f12'), w('bp12', 'j12'), r(470, 'h11', 'h15'), led('f15', 'f16'), w('j16', 'bn16'), r(10000, 'h10', 'h6'), w('j6', 'bp6'), sw('i10', 'i8', true), w('j8', 'bn8')] }),
  46: () => ({
    parts: [
      npn('f10', 'f12'), w('j10', 'bn10'), npn('f16', 'f18'), w('h12', 'h16'),
      led('g20', 'g18'), r(470, 'h20', 'h24'), w('bp24', 'j24'),
      w('bp3', 'j3'), btn('h3', 'h5', true), r(10000, 'i5', 'i11'),
      w('bp13', 'j13'), btn('h13', 'h15', true), r(10000, 'i15', 'i17'),
    ],
  }),
  47: () => ({ parts: [reg('f10', 'f12', 'LM317'), w('bp12', 'j12'), r(220, 'h11', 'h15'), w('i10', 'i15'), r(330, 'g15', 'g19'), w('j19', 'bn19')], meters: [meter('V', 'i11', 'bn25')] }),
  48: () => ({ parts: [rgb('f12', 'f15'), w('j13', 'bn13'), r(470, 'g12', 'g8'), w('j8', 'bp8'), r(470, 'i15', 'i20'), w('j20', 'bp20')] }),
  49: () => ({ parts: [spdt('f10', 'f12'), w('j11', 'bp11'), r(470, 'h10', 'h6'), led('g6', 'g5'), w('j5', 'bn5'), r(470, 'h12', 'h16'), led('f16', 'f17', 'green'), w('j17', 'bn17')] }),
  50: () => ({ parts: [relay('f12', 'f15'), w('bp5', 'j5'), btn('g5', 'g7', true), w('h7', 'h12'), w('j13', 'bn13'), w('j14', 'bp14'), r(470, 'h15', 'h19'), led('f19', 'f20'), w('j20', 'bn20')] }),
  51: () => ({ parts: [], battery: labSupply(9, 0.1, true), meters: [meter('V', 'bp20', 'bn20')] }),
  52: () => ({ parts: loop(10, 1000), battery: labSupply(15, 0.03, true) }),
  53: () => ({ parts: [w('bp10', 'j10'), led('f10', 'f11', 'green'), w('j11', 'bn11')], battery: labSupply(5, 0.015, true) }),
  54: () => ({ parts: [w('bp10', 'j10'), led('g10', 'g11'), led('f11', 'f12'), w('j12', 'bn12')], battery: labSupply(9, 0.015, true) }),
  55: () => ({ parts: [w('bp10', 'j10'), lamp('f10', 'f14'), w('j14', 'bn14')], battery: labSupply(3, 0.1, true) }),
  56: () => ({ parts: [w('bp10', 'j10'), lamp('f10', 'f14'), w('j14', 'bn14')], battery: labSupply(6, 0.05, true) }),
  57: () => ({
    parts: [...powerWires(), ...pinLed('D8', 8), ...pinLed('D9', 18, 'yellow')],
    code: 'void setup() { pinMode(8, OUTPUT); pinMode(9, OUTPUT); }\nvoid loop() { digitalWrite(9, LOW); digitalWrite(8, HIGH); delay(500); digitalWrite(8, LOW); digitalWrite(9, HIGH); delay(500); }',
  }),
  58: () => ({
    parts: [...powerWires(), ...pinLed('D8', 8), ...buttonD2()],
    code: 'void setup() { pinMode(8, OUTPUT); pinMode(2, INPUT_PULLUP); }\nvoid loop() { digitalWrite(8, digitalRead(2)); delay(5); }',
    press: true,
  }),
  59: () => ({
    parts: [...powerWires(), ...pinLed('D8', 8)],
    code: 'void setup() { pinMode(8, OUTPUT); }\nvoid loop() { for (int i = 0; i < 3; i++) { digitalWrite(8, HIGH); delay(150); digitalWrite(8, LOW); delay(150); } delay(1000); }',
  }),
};

/** Runs the proof through the challenge's goals, latching as the bench does; returns the goals never met. */
function unmetGoals(def: ChallengeDef, proof: Proof): string[] {
  if (def.mcu) {
    const b = new Bench(def, proof.parts);
    if (proof.code) expect(b.desk!.upload('cpp', proof.code)).toBeNull();
    b.run(1);
    for (const closed of proof.press ? [true, false] : []) b.act(() => void (b.part('S1').closed = closed)).run(0.8);
    if (!proof.press) b.run(5);
    expect(def.hint(b.ctx()).text.length).toBeGreaterThan(0);
    return Object.entries(b.goals()).filter(([, met]) => !met).map(([g]) => g);
  }
  const latched = new Set<string>();
  const parts = proof.parts;
  let last: Record<string, boolean> = {};
  for (const m of proof.meters ?? [null]) {
    const circuit = { battery: proof.battery ?? def.battery, parts };
    const sim = simulate(circuit, m);
    for (const pid of sim.newlyBurnt) parts.find((p) => p.id === pid)!.burnt = true;
    const ctx: GoalCtx = { sim, circuit, meter: m, reading: sim.meter, burntCount: 0, latched };
    last = Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
    for (const g of def.goals) if (g.latch && last[g.id]) latched.add(g.id);
    // The hint never throws, and has something to say.
    expect(def.hint(ctx).text.length).toBeGreaterThan(0);
  }
  return def.goals.filter((g) => !(g.latch ? latched.has(g.id) : last[g.id])).map((g) => g.id);
}

describe('Breadboard Sandbox challenges', () => {
  it('there are 59, numbered SBX-BB-01 … 59', () => {
    expect(BB_PRACTICE.map((d) => d.id)).toEqual(Array.from({ length: 59 }, (_, i) => bbId(i + 1)));
    expect(practiceCode(bbId(7))).toBe('SBX-BB-07');
  });

  for (const [i, def] of BB_PRACTICE.entries()) {
    it(`${practiceCode(def.id)} ${def.title}: a solution meets every goal, an empty board none`, () => {
      const proof = PROOFS[i + 1];
      expect(proof, 'a proof is written for it').toBeDefined();
      expect(unmetGoals(def, proof())).toEqual([]);
      const empty = unmetGoals(def, { parts: [], meters: [newMeter()] });
      expect(empty.length).toBeGreaterThan(0);
    });
  }

  it('every lesson an exercise repeats is a hex challenge', () => {
    for (const ids of Object.values(BB_NEEDS)) for (const c of ids) expect(CHALLENGES[c], c).toBeDefined();
  });

  it('a proof uses only the parts in the challenge’s bin', () => {
    const key = (p: Part): string => (p.kind === 'resistor' ? `r${p.ohms}` : p.kind === 'led' ? `led${p.ledColor ?? 'red'}` : p.kind === 'fet' ? `fet${p.fet}` : p.kind === 'reg' ? `reg${p.model}` : p.kind === 'pot' ? `pot${p.ohms}` : p.kind);
    const toolKeyOf = (t: ChallengeDef['toolbox'][number]): string => key({ id: '', label: '', legs: ['a1' as HoleId, 'a2' as HoleId], ...(t as object) } as Part);
    for (const [i, def] of BB_PRACTICE.entries()) {
      const bin = new Set(def.toolbox.map(toolKeyOf));
      for (const p of PROOFS[i + 1]().parts) if (p.kind !== 'wire') expect(bin.has(key(p)), `${def.id}: ${key(p)}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- PCB Maker

const padAt = (b: Board, pid: string): Pt => {
  const p = allPads(b).find((q) => q.id === pid);
  if (!p) throw new Error(`no pad ${pid}`);
  return p.at;
};
function route(b: Board, layer: Layer, width: number, ...pts: (Pt | string)[]): void {
  const at = pts.map((p) => (typeof p === 'string' ? padAt(b, p) : p));
  for (let i = 1; i < at.length; i++) b.tracks.push({ id: `t${b.tracks.length + 1}`, layer, a: at[i - 1], b: at[i], width });
}
const P = (x: number, y: number): Pt => ({ x, y });
const whole = (b: Board, zid: string, layer: Layer) => ({ id: zid, layer, net: 'GND', outline: [P(0.5, 0.5), P(b.w - 0.5, 0.5), P(b.w - 0.5, b.h - 0.5), P(0.5, b.h - 0.5)], connect: 'thermal' as const });
const put = (b: Board, ref: string, x: number, y: number, rot = 0): void => void Object.assign(b.footprints.find((f) => f.ref === ref)!, { x, y, rot });

const PCB_PROOFS: Record<number, (b: Board) => void> = {
  1: (b) => {
    route(b, 'F', 0.25, 'J1.1', P(7.62, 5.08), 'R1.1');
    route(b, 'F', 0.25, 'R2.1', P(7.62, 10.16), P(7.62, 5.08));
    route(b, 'F', 0.25, 'R1.2', P(26.67, 5.08), P(26.67, 15.24), 'D1.2');
    route(b, 'F', 0.25, 'R2.2', P(20.32, 13.97), 'D2.2');
    route(b, 'F', 0.25, 'J1.2', P(3.81, 17.78), 'D2.1', P(13.97, 20.32), P(21.59, 20.32), 'D1.1');
  },
  2: (b) => {
    put(b, 'J1', 3.81, 12.7);
    put(b, 'R1', 15.24, 5.08);
    put(b, 'R2', 15.24, 10.16);
    put(b, 'R3', 15.24, 15.24);
    put(b, 'D1', 30.48, 21.59);
    put(b, 'D2', 22.86, 21.59);
    put(b, 'D3', 15.24, 21.59);
    route(b, 'F', 0.25, 'J1.1', P(7.62, 10.16), P(7.62, 5.08), 'R1.1');
    route(b, 'F', 0.25, 'R2.1', P(7.62, 10.16));
    route(b, 'F', 0.25, 'R3.1', P(7.62, 15.24), P(7.62, 10.16));
    route(b, 'F', 0.25, 'R1.2', P(33.02, 5.08), P(33.02, 19.05), 'D1.2');
    route(b, 'F', 0.25, 'R2.2', P(25.4, 10.16), P(25.4, 19.05), 'D2.2');
    route(b, 'F', 0.25, 'R3.2', P(17.78, 19.05), 'D3.2');
    route(b, 'F', 0.25, 'J1.2', P(3.81, 24.13), P(29.21, 24.13), 'D1.1');
    route(b, 'F', 0.25, 'D2.1', P(21.59, 24.13));
    route(b, 'F', 0.25, 'D3.1', P(13.97, 24.13));
  },
  3: (b) => {
    route(b, 'F', 0.25, 'J1.1', P(5.08, 2.54), 'R1.1');
    route(b, 'F', 0.25, 'R1.2', P(13.97, 2.54), P(13.97, 7.62), 'D1.2');
    route(b, 'F', 0.25, 'D1.1', P(5.08, 7.62), 'J1.2');
  },
  4: (b) => {
    route(b, 'F', 0.25, 'J1.1', P(5.08, 3.81), 'R1.1');
    route(b, 'F', 0.25, 'R1.2', P(15.24, 3.81), P(15.24, 6.35), P(11.7625, 6.35), 'D1.2');
    route(b, 'F', 0.25, 'D1.1', P(15.24, 8.89));
    b.vias.push({ id: 'v1', at: P(15.24, 8.89), size: 0.6, drill: 0.3 });
    route(b, 'B', 0.25, P(15.24, 8.89), P(15.24, 10.16), P(5.08, 10.16), 'J1.2');
  },
  5: (b) => {
    route(b, 'F', 0.25, 'J1.1', P(7.62, 6.35), 'R1.1');
    route(b, 'F', 0.25, 'R1.2', P(21.59, 6.35), P(21.59, 10.16), 'D1.2');
    b.zones!.push(whole(b, 'z1', 'F'));
  },
  6: (b) => {
    route(b, 'F', 0.25, 'J1.1', P(5.08, 3.81), 'R1.1');
    route(b, 'F', 0.25, 'R1.2', P(15.24, 3.81), P(15.24, 6.35), P(11.7625, 6.35), 'D1.2');
    route(b, 'F', 0.25, 'D1.1', P(15.24, 8.89));
    b.vias.push({ id: 'v1', at: P(15.24, 8.89), size: 0.6, drill: 0.3 });
    b.zones!.push(whole(b, 'z1', 'B'));
  },
  7: (b) => {
    route(b, 'F', 0.8, 'J1.1', P(10.16, 5.08), P(29.21, 5.08), 'J2.1');
    route(b, 'F', 0.8, 'J1.2', P(11.43, 21.59), P(27.94, 21.59), 'J2.2');
    route(b, 'F', 0.25, 'R1.2', 'D1.2');
  },
};

describe('PCB Maker challenges', () => {
  for (const [i, def] of PCB_PRACTICE.entries()) {
    it(`${practiceCode(def.id)} ${def.title}: a layout meets every goal, the start none`, () => {
      const b = startBoard(def);
      expect(def.goals.every((g) => g.met(pcbCtx(def, b)))).toBe(false);
      PCB_PROOFS[i + 1](b);
      const ctx = pcbCtx(def, b);
      expect(ctx.report.errors.map((e) => e.text)).toEqual([]);
      expect(ctx.report.unrouted).toEqual([]);
      expect(def.goals.filter((g) => !g.met(ctx)).map((g) => g.id)).toEqual([]);
      expect(def.hint(ctx).level).toBe('good');
    });
  }
  it('every footprint pad named in a netlist exists', () => {
    for (const def of PCB_PRACTICE) {
      const pads = new Set(allPads(startBoard(def)).map((p) => p.id));
      for (const list of Object.values(def.netlist)) for (const pad of list) expect(pads.has(pad), `${def.id} ${pad}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- Cabinet

describe('Cabinet challenges', () => {
  for (const def of CAB_PRACTICE) {
    it(`${practiceCode(def.id)} ${def.title}: the panel builder’s answer meets every goal`, () => {
      const st = freshCabinet(def.setup);
      expect(def.goals.every((g) => g.met(st))).toBe(false);
      def.solve(st);
      simCabinet(st);
      expect(def.goals.filter((g) => !g.met(st)).map((g) => g.label)).toEqual([]);
      expect(Object.entries(wireChecks(st)).filter(([, c]) => !c.ok)).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------- unlocking

describe('unlocking', () => {
  const allIds = Object.keys(CHALLENGES).concat(Object.keys(PCB_CHALLENGES), Object.keys(CAB_CHALLENGES), Object.keys(PLC_CHALLENGES));
  const everything = { isCompleted: (x: string) => allIds.includes(x), isMastered: (h: string) => HEXES.some((hx) => hx.id === h) };
  const nothing = { isCompleted: () => false, isMastered: () => false };

  it('nothing is open before any challenge, everything once all are done', () => {
    expect(unlockedPractice(nothing).size).toBe(0);
    const open = unlockedPractice(everything);
    for (const k of SANDBOX_KINDS) for (const x of PRACTICE[k]) expect(open.has(x.def.id), x.def.id).toBe(true);
  });

  it('they open slowly: First Light opens a few, the next hexes more', () => {
    const after = (ids: string[], hexes: string[] = []) => unlockedPractice({ isCompleted: (x) => ids.includes(x), isMastered: (h) => hexes.includes(h) });
    const fl = after(['first-light-led'], ['first-light']);
    expect([...fl].sort()).toEqual([bbId(1), bbId(2), bbId(4)]);
    const me = after(['first-light-led'], ['first-light', 'measuring']);
    expect(me.has(bbId(6)) && me.has(bbId(9)) && me.has(bbId(10))).toBe(true);
    expect(me.has(bbId(3)) || me.has(bbId(5))).toBe(false);
    expect(me.has(bbId(16))).toBe(false);
    expect([51, 52, 53, 54, 55, 56].some((k) => me.has(bbId(k)))).toBe(false);
    const psu = after(['first-light-led'], ['first-light', 'measuring', 'lab-supply']);
    expect([51, 52, 53, 55, 56].every((k) => psu.has(bbId(k))), [...psu].join()).toBe(true);
    expect(psu.has(bbId(54))).toBe(false);
    expect(after(['first-light-led'], ['first-light', 'measuring', 'lab-supply', 'series-parallel']).has(bbId(54))).toBe(true);
    // New ones since before: what the "Level completed" note lists.
    expect(newlyUnlocked(fl, { isCompleted: (x) => x === 'first-light-led', isMastered: (h) => ['first-light', 'measuring'].includes(h) }).map((x) => x.def.id)).toContain(bbId(6));
  });

  it('the Cabinet’s PLC challenges open level by level, each once its elements are known', () => {
    const after = (done: string[]): string[] => [...unlockedPractice({ isCompleted: (x) => done.includes(x), isMastered: () => false })].filter((x) => x.startsWith('sbx-plc'));
    expect(PLC_PRACTICE.map((d) => d.id)).toEqual(PLC_PRACTICE.map((_, i) => plcId(i + 1)));
    expect(after(['plc-wire'])).toEqual([]);
    expect(after(['plc-first-rung'])).toEqual([plcId(1)]);
    expect(after(['plc-first-rung', 'plc-last-wins'])).toEqual([plcId(1), plcId(11)]);
    const levels = Object.values(PLC_CHALLENGES);
    for (const d of PLC_PRACTICE) {
      const met = new Set(levels.filter((l) => d.after.includes(l.id)).flatMap((l) => l.pal));
      expect(d.after.every((x) => levels.some((l) => l.id === x) || x in CAB_CHALLENGES), d.id).toBe(true);
      expect(d.pal.filter((x) => !met.has(x)), d.id).toEqual([]);
      const words = new Set(levels.filter((l) => d.after.includes(l.id)).flatMap((l) => l.words ?? []));
      expect((d.words ?? []).filter((x) => !words.has(x)), d.id).toEqual([]);
    }
  });

  it('the PCB Maker opens with First Lines, the Cabinet with its first challenge', () => {
    const pcb = unlockedPractice({ isCompleted: (x) => x === 'fln-first', isMastered: (h) => h === 'first-lines' });
    expect(pcb.has(pcbId(1)) && pcb.has(pcbId(2))).toBe(true);
    expect(pcb.has(pcbId(3)) && pcb.has(pcbId(4))).toBe(true);
    expect(pcb.has(pcbId(5)) || pcb.has(pcbId(7))).toBe(false);
    const cab = unlockedPractice({ isCompleted: (x) => x === 'rly-first-rail', isMastered: () => false });
    expect([...cab].filter((x) => x.startsWith('sbx-cab'))).toEqual(['sbx-cab-01']);
    // The Junctions hex opens its own: a star, a shared N, four pumps (24 V waits for the power supply, RLY-0-3).
    const jct = ['trm-terminal-strip', 'trm-thick-enough', 'trm-b-or-c', 'trm-comb-bridge', 'jct-four-clamps', 'jct-more-ways', 'trm-plastic-case'];
    const after = (done: string[]) => unlockedPractice({ isCompleted: (x) => done.includes(x), isMastered: () => false });
    const trm = after(jct.slice(0, 3));
    expect([7, 8, 9, 10].some((n) => trm.has(cabId(n)))).toBe(false);
    const open = after(jct);
    expect([7, 8, 9].every((n) => open.has(cabId(n)))).toBe(true);
    expect(open.has(cabId(10))).toBe(false);
  });

  it('next goes to the next open challenge not done yet', () => {
    const done = ['first-light-led', bbId(4)];
    const p = { isCompleted: (x: string) => done.includes(x), isMastered: (h: string) => h === 'first-light' || h === 'measuring' };
    expect(nextPractice(bbId(1), p)?.def.id).toBe(bbId(2));
    expect(nextPractice(bbId(10), p)?.def.id).toBe(bbId(1));
  });

  it('ids and codes never clash with hexes or their challenges', () => {
    const ids = SANDBOX_KINDS.flatMap((k) => PRACTICE[k].map((x) => x.def.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const x of ids) expect(allIds.includes(x), x).toBe(false);
    for (const h of HEXES) expect(h.code.startsWith('SBX'), h.code).toBe(false);
    for (const x of ids) expect(practiceCode(x)).toMatch(/^SBX-(BB|PCB|CAB|PLC)-\d\d$/);
  });
});

