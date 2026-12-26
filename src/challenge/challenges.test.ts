import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import type { Circuit, Part } from '../circuit/types';
import { simulate } from '../sim/analyze';
import { CHALLENGES, type ChallengeDef, type GoalCtx } from './challenges';

const BATTERY = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const led = (anode: HoleId, cathode: HoleId): Part => ({ id: `d${++n}`, kind: 'led', label: 'D', legs: [anode, cathode] });
const sw = (a: HoleId, b: HoleId, closed = false): Part => ({ id: `s${++n}`, kind: 'switch', label: 'S', legs: [a, b], closed });
const btn = (a: HoleId, b: HoleId, closed = false): Part => ({ id: `b${++n}`, kind: 'button', label: 'PB', legs: [a, b], closed });

function goals(def: ChallengeDef, parts: Part[], meter: MeterState | null = null): Record<string, boolean> {
  const circuit: Circuit = { battery: def.battery, parts };
  const sim = simulate(circuit, meter);
  for (const id of sim.newlyBurnt) parts.find((p) => p.id === id)!.burnt = true;
  const ctx: GoalCtx = { sim, circuit, meter, reading: sim.meter, burntCount: sim.newlyBurnt.length };
  return Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
}
const allMet = (r: Record<string, boolean>): boolean => Object.values(r).every(Boolean);

describe('Series & Parallel', () => {
  it('two 220 Ω in series light the LED safely; one burns it', () => {
    const ok = [wire('bp5', 'j5'), res(220, 'h5', 'h9'), res(220, 'g9', 'g13'), led('f13', 'f14'), wire('j14', 'bn14')];
    expect(allMet(goals(CHALLENGES['sp-series'], ok))).toBe(true);
    const one = [wire('bp5', 'j5'), res(220, 'h5', 'h9'), led('f9', 'f10'), wire('j10', 'bn10')];
    expect(allMet(goals(CHALLENGES['sp-series'], one))).toBe(false);
  });

  it('two 1 kΩ in parallel are bright enough; one is too dim', () => {
    const one = [wire('bp5', 'j5'), res(1000, 'h5', 'h9'), led('f9', 'f10'), wire('j10', 'bn10')];
    expect(goals(CHALLENGES['sp-parallel'], one).bright).toBe(false);
    const two = [wire('bp5', 'j5'), res(1000, 'h5', 'h9'), res(1000, 'g5', 'g9'), led('f9', 'f10'), wire('j10', 'bn10')];
    expect(allMet(goals(CHALLENGES['sp-parallel'], two))).toBe(true);
  });

  it('two LEDs in series on one 330 Ω', () => {
    const parts = [wire('bp5', 'j5'), res(330, 'h5', 'h9'), led('f9', 'f10'), led('g10', 'g11'), wire('j11', 'bn11')];
    expect(allMet(goals(CHALLENGES['sp-led-chain'], parts))).toBe(true);
  });

  it('three LEDs: 1 kΩ branches fit the budget, 470 Ω branches do not', () => {
    const branches = (ohms: number): Part[] =>
      [5, 12, 19].flatMap((c) => [wire(`bp${c}` as HoleId, `j${c}` as HoleId), res(ohms, `h${c}`, `h${c + 4}`), led(`f${c + 4}`, `f${c + 5}`), wire(`j${c + 5}`, `bn${c + 5}`)]);
    expect(allMet(goals(CHALLENGES['sp-three-leds'], branches(1000)))).toBe(true);
    const r = goals(CHALLENGES['sp-three-leds'], branches(470));
    expect(r.three && r.safe && !r.budget).toBe(true);
  });
});

describe('Switches', () => {
  const loop = (control: Part[], end: string = 'f13'): Part[] => [
    wire('bp5', 'j5'),
    res(470, 'h5', 'h9'),
    led('f9', 'f10'),
    ...control,
    wire(`j${end.slice(1)}` as HoleId, `bn${end.slice(1)}` as HoleId),
  ];

  it('a closed switch conducts, an open one does not', () => {
    const on = simulate({ battery: BATTERY, parts: loop([sw('g10', 'g12', true)], 'f12') });
    const off = simulate({ battery: BATTERY, parts: loop([sw('g10', 'g12', false)], 'f12') });
    expect(on.batteryCurrent).toBeGreaterThan(0.01);
    expect(Math.abs(off.batteryCurrent)).toBeLessThan(1e-6);
  });

  it('light switch in series works; switch beside the loop does not', () => {
    expect(allMet(goals(CHALLENGES['sw-light'], loop([sw('g10', 'g12', true)], 'f12')))).toBe(true);
    // Switch parked elsewhere, LED wired straight to −: lit regardless of the switch.
    const bypass = [wire('bp5', 'j5'), res(470, 'h5', 'h9'), led('f9', 'f10'), wire('j10', 'bn10'), sw('c20', 'c22', true)];
    expect(goals(CHALLENGES['sw-light'], bypass).control).toBe(false);
  });

  it('doorbell: lit only while held', () => {
    const r = goals(CHALLENGES['sw-doorbell'], loop([btn('g10', 'g12', true)], 'f12'));
    expect(r.control && r.press).toBe(true);
  });

  it('two buttons in parallel make OR, in series AND', () => {
    const parallel = loop([btn('g10', 'g12'), btn('h10', 'h12', true)], 'f12');
    expect(allMet(goals(CHALLENGES['sw-either'], parallel))).toBe(true);
    const series = loop([btn('g10', 'g12'), btn('h12', 'h14')], 'f14');
    expect(goals(CHALLENGES['sw-either'], series).or).toBe(false);
  });

  it('switch and button in series make AND', () => {
    const parts = loop([sw('g10', 'g12', true), btn('h12', 'h14', true)], 'f14');
    expect(allMet(goals(CHALLENGES['sw-armed'], parts))).toBe(true);
    const parallel = loop([sw('g10', 'g12', true), btn('h10', 'h12')], 'f12');
    expect(goals(CHALLENGES['sw-armed'], parallel).and).toBe(false);
  });
});

const clone = (parts: Part[]): Part[] => parts.map((p) => ({ ...p, legs: [...p.legs] as [HoleId, HoleId] }));
const ohmMeter = (red: HoleId, black: HoleId): MeterState => ({ ...newMeter(), mode: 'ohm', red: { hole: red }, black: { hole: black } });

describe('Continuity', () => {
  const def = CHALLENGES['ct-broken-wire'];
  const start = (): Part[] => clone(def.initial!);

  it('starts unplugged: beeps across a good wire, OL across the broken one', () => {
    let sim = simulate({ battery: BATTERY, parts: start() }, ohmMeter('g14', 'g18'));
    expect(sim.meter?.beep).toBe(true);
    sim = simulate({ battery: BATTERY, parts: start() }, ohmMeter('g18', 'g22'));
    expect(sim.meter?.status).toBe('OL');
    expect(goals(def, start(), ohmMeter('g18', 'g22')).found).toBe(true);
  });

  it('with power plugged in, the broken wire reads Err', () => {
    const powered = [...start(), wire('bp6', 'j6')];
    expect(simulate({ battery: BATTERY, parts: powered }, ohmMeter('g18', 'g22')).meter?.status).toBe('Err');
  });

  it('is fixed by replacing the broken wire and plugging in', () => {
    const replaced = [...start().filter((p) => p.id !== 'w4'), wire('g18', 'g22')];
    expect(goals(def, replaced).fixed).toBe(false);
    expect(goals(def, [...replaced, wire('bp6', 'j6')]).fixed).toBe(true);
  });

  it('the hidden short beeps across the LED and removing one chain wire fixes it', () => {
    const short = CHALLENGES['ct-hidden-short'];
    expect(goals(short, clone(short.initial!), ohmMeter('g10', 'h11')).beep).toBe(true);
    const fixed = goals(short, clone(short.initial!).filter((p) => p.id !== 's2'));
    expect(fixed.lit && fixed.only).toBe(true);
    expect(goals(short, clone(short.initial!).filter((p) => p.id !== 'x3')).only).toBe(false);
  });
});

describe('RGB LED', () => {
  const rgb = (r: HoleId, b: HoleId): Part => ({ id: `rgb${++n}`, kind: 'rgb', label: 'D', legs: [r, b] });
  // Pins f12 R, f13 −, f14 G, f15 B.
  const own = (): Part[] => [
    rgb('f12', 'f15'),
    wire('j13', 'bn13'),
    res(470, 'g12', 'g8'),
    wire('j8', 'bp8'),
    res(470, 'h14', 'h18'),
    wire('j18', 'bp18'),
    res(470, 'i15', 'i20'),
    wire('j20', 'bp20'),
  ];

  it('lights white with a resistor per colour', () => {
    expect(allMet(goals(CHALLENGES['rgb-white'], own()))).toBe(true);
  });

  it('a shared resistor lets red hog the current', () => {
    const shared = [rgb('f12', 'f15'), wire('j13', 'bn13'), wire('g12', 'g14'), wire('h14', 'h15'), res(470, 'i12', 'i8'), wire('j8', 'bp8')];
    const r = goals(CHALLENGES['rgb-white'], shared);
    expect(r.red).toBe(true);
    expect(r.green || r.blue).toBe(false);
  });

  it('mixes yellow and purple', () => {
    const yellow = own().filter((p) => !(p.kind === 'resistor' && p.legs[0] === 'i15'));
    expect(goals(CHALLENGES['rgb-mix'], yellow).yellow).toBe(true);
    const purple = own().filter((p) => !(p.kind === 'resistor' && p.legs[0] === 'h14'));
    expect(goals(CHALLENGES['rgb-mix'], purple).purple).toBe(true);
  });
});

describe('LED Colours', () => {
  const USB = { volts: 5, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
  const branch = (c: number, ohms: number, color: 'red' | 'yellow' | 'green' | 'blue'): Part[] => [
    wire(`bp${c}` as HoleId, `j${c}` as HoleId),
    res(ohms, `h${c}` as HoleId, `h${c + 4}` as HoleId),
    { ...led(`f${c + 4}` as HoleId, `f${c + 5}` as HoleId), ledColor: color },
    wire(`j${c + 5}` as HoleId, `bn${c + 5}` as HoleId),
  ];
  const run = (id: string, parts: Part[]): Record<string, boolean> => {
    const def = CHALLENGES[id];
    expect(def.battery).toEqual(USB);
    return goals({ ...def, battery: USB }, parts);
  };

  it('three colours need different resistors at 5 V', () => {
    expect(allMet(run('lc-rainbow', [...branch(2, 220, 'red'), ...branch(9, 150, 'green'), ...branch(16, 150, 'blue')]))).toBe(true);
    const same = run('lc-rainbow', [...branch(2, 220, 'red'), ...branch(9, 220, 'green'), ...branch(16, 220, 'blue')]);
    expect(same.red && !same.green && !same.blue).toBe(true);
  });

  it('even traffic light', () => {
    expect(allMet(run('lc-traffic', [...branch(2, 220, 'red'), ...branch(9, 220, 'yellow'), ...branch(16, 150, 'green')]))).toBe(true);
    expect(run('lc-traffic', [...branch(2, 150, 'red'), ...branch(9, 220, 'yellow'), ...branch(16, 150, 'green')]).even).toBe(false);
  });
});

describe('Relays', () => {
  const relay = (a: HoleId, b: HoleId): Part => ({ id: `k${++n}`, kind: 'relay', label: 'K', legs: [a, b] });
  // Relay pins f12 coil, f13 coil, f14 COM, f15 NO; LED on NO.
  const lamp = (): Part[] => [res(470, 'h15', 'h19'), led('f19', 'f20'), wire('j20', 'bn20'), wire('j13', 'bn13')];

  it('a held button pulls the relay in and its contact lights the LED', () => {
    const b = btn('g5', 'g7', true);
    const parts = [relay('f12', 'f15'), wire('bp5', 'j5'), b, wire('h7', 'h12'), wire('j14', 'bp14'), ...lamp()];
    const r = goals(CHALLENGES['rl-click'], parts);
    expect(r.through && r.control).toBe(true);
    // Coil fed straight from +, LED not through the contact: not the task.
    const bypass = [relay('f12', 'f15'), wire('bp5', 'j5'), btn('g5', 'g7', true), wire('h7', 'h19'), res(470, 'i15', 'i19'), led('f19', 'f20'), wire('j20', 'bn20'), wire('j13', 'bn13')];
    expect(goals(CHALLENGES['rl-click'], bypass).through).toBe(false);
  });

  it('the latch holds itself, STOP releases it, and it stays off', () => {
    const def = CHALLENGES['rl-latch'];
    const k = relay('f12', 'f15');
    const stop = sw('g5', 'g7', true);
    const start = btn('h7', 'h9', false);
    const parts = [k, stop, start, wire('bp5', 'j5'), wire('i7', 'i14'), wire('i9', 'i12'), wire('g15', 'g12'), ...lamp()];
    const latched = new Set<string>();
    const step = (): void => {
      const circuit: Circuit = { battery: BATTERY, parts };
      const sim = simulate(circuit);
      for (const [id, closed] of sim.relays) parts.find((p) => p.id === id)!.closed = closed;
      const ctx: GoalCtx = { sim, circuit, meter: null, reading: null, burntCount: 0, latched };
      for (const g of def.goals) if (g.latch && g.met(ctx)) latched.add(g.id);
    };
    step();
    expect(k.closed).toBe(false);
    start.closed = true;
    step();
    expect(k.closed).toBe(true);
    start.closed = false;
    step();
    expect(k.closed).toBe(true); // holds itself
    stop.closed = false;
    step();
    expect(k.closed).toBe(false);
    stop.closed = true;
    step();
    expect(k.closed).toBe(false); // stays off
    expect([...latched].sort()).toEqual(['hold', 'start', 'stays', 'stop']);
  });
});

describe('Self-holding hints', () => {
  const relay = (a: HoleId, b: HoleId): Part => ({ id: `k${++n}`, kind: 'relay', label: 'K', legs: [a, b] });
  const hintFor = (parts: Part[]): string => {
    const circuit: Circuit = { battery: BATTERY, parts };
    const sim = simulate(circuit);
    return CHALLENGES['rl-latch'].hint({ sim, circuit, meter: null, reading: null, burntCount: 0, latched: new Set() }).text;
  };

  it('spots COM wired to the coil (the player-reported wiring)', () => {
    // Relay c15–c18: coil 15, coil 16, COM 17, NO 18. COM joined to a coil pin, LED chain in series with the coil.
    const k = relay('c15', 'c18');
    k.closed = true;
    const parts = [
      k,
      wire('e15', 'e17'),
      wire('e16', 'bn16'),
      wire('e18', 'i18'),
      res(470, 'h18', 'h22'),
      led('f23', 'f22'),
      wire('i23', 'i26'),
      sw('g26', 'g28', true),
      wire('j28', 'bp28'),
      wire('bp5', 'j5'),
      btn('g5', 'g7'),
      wire('h7', 'd15'),
    ];
    expect(hintFor(parts)).toMatch(/COM is wired straight to a coil pin/);
  });
});

describe('Kirchhoff', () => {
  const withMeter = (def: ChallengeDef, without: string, mode: 'mA' | 'V', red: string, black: string): Record<string, boolean> => {
    const parts = def.initial!.filter((p) => p.id !== without).map((p) => ({ ...p }));
    const m = { ...newMeter(), mode, red: { hole: red }, black: { hole: black } } as MeterState;
    return goals(def, parts, m);
  };

  it('counts each branch with the meter in place of its jumper', () => {
    const def = CHALLENGES['kc-node'];
    expect(withMeter(def, 'w1', 'mA', 'bp5', 'j5').main).toBe(true);
    expect(withMeter(def, 'w2', 'mA', 'j10', 'bn10').a).toBe(true);
    expect(withMeter(def, 'w3', 'mA', 'j12', 'bn12').b).toBe(true);
    // With the jumper still in, the meter is shorted out: nothing counts.
    expect(withMeter(def, 'none', 'mA', 'j10', 'bn10').a).toBe(false);
  });

  it('measures the drops round the loop', () => {
    const def = CHALLENGES['kc-loop'];
    expect(withMeter(def, 'none', 'V', 'h5', 'f9').r1).toBe(true);
    expect(withMeter(def, 'none', 'V', 'g14', 'g15').d2).toBe(true);
    expect(withMeter(def, 'none', 'V', 'bp20', 'bn20').battery).toBe(true);
  });
});

describe('Transistors', () => {
  const q = (col: number): Part => ({ id: `q${++n}`, kind: 'npn', label: 'Q', legs: [`f${col}` as HoleId, `f${col + 2}` as HoleId] });
  /** LED side: + → 470 → LED → C (col 12), E (col 10) → −. */
  const ledSide = (): Part[] => [q(10), wire('j10', 'bn10'), led('g14', 'g12'), res(470, 'h14', 'h18'), wire('bp18', 'j18')];

  it('a held button switches the LED through the transistor', () => {
    const held = [...ledSide(), wire('bp3', 'j3'), btn('h3', 'h5', true), res(10000, 'i5', 'i11')];
    expect(allMet(goals(CHALLENGES['tr-switch'], held))).toBe(true);
    // Button in series with the LED, transistor unused: not the task.
    const plain = [q(20), wire('bp5', 'j5'), btn('h5', 'h7', true), res(470, 'i7', 'i11'), led('f11', 'f12'), wire('j12', 'bn12')];
    expect(goals(CHALLENGES['tr-switch'], plain).through).toBe(false);
  });

  it('a transistor in backwards barely conducts', () => {
    const parts = ledSide();
    parts[0].legs = [parts[0].legs[1], parts[0].legs[0]];
    parts.push(wire('bp5', 'j5'), res(10000, 'h5', 'h11'));
    expect(goals(CHALLENGES['tr-switch'], parts).through).toBe(false);
  });

  it('base resistor: 10 kΩ saturates, 100 kΩ only amplifies, 100 Ω burns it', () => {
    const def = CHALLENGES['tr-base'];
    const withRb = (ohms: number): Record<string, boolean> => goals(def, [...def.initial!.map((p) => ({ ...p })), wire('bp5', 'j5'), res(ohms, 'h5', 'h11')]);
    expect(allMet(withRb(10000))).toBe(true);
    expect(withRb(100000).full).toBe(false);
    expect(withRb(100).noburn).toBe(false);
  });

  it('measures base, collector and emitter currents, each in its own jumper', () => {
    const def = CHALLENGES['tr-gain'];
    const m = (red: string, black: string): MeterState => ({ ...newMeter(), mode: 'mA', red: { hole: red }, black: { hole: black } }) as MeterState;
    const without = (id: string): Part[] => def.initial!.filter((p) => p.id !== id).map((p) => ({ ...p }));
    const read = (id: string, red: string, black: string): number => simulate({ battery: def.battery, parts: without(id) }, m(red, black)).meter!.value!;
    expect(goals(def, without('w3'), m('bp5', 'j5')).ib).toBe(true);
    expect(goals(def, without('w2'), m('i14', 'i12')).ic).toBe(true);
    expect(goals(def, without('w1'), m('i10', 'bn10')).ie).toBe(true);
    // The supply wire carries the same current but is not the collector jumper.
    expect(goals(def, without('w4'), m('bp20', 'i20')).ic).toBe(false);
    const ib = read('w3', 'bp5', 'j5');
    const ic = read('w2', 'i14', 'i12');
    const ie = read('w1', 'i10', 'bn10');
    expect(ic / ib).toBeGreaterThan(140);
    expect(ic / ib).toBeLessThan(155);
    expect(Math.abs(ie - (ic + ib)) / ie).toBeLessThan(0.005);
  });

  it('NOT: the button steals the base current', () => {
    const parts = [...ledSide(), wire('bp5', 'j5'), res(10000, 'h5', 'h11'), btn('i11', 'i9'), wire('j9', 'bn9')];
    expect(allMet(goals(CHALLENGES['tr-not'], parts))).toBe(true);
  });
});

describe('Power', () => {
  const m = (mode: 'V' | 'mA', red: string, black: string): MeterState => ({ ...newMeter(), mode, red: { hole: red }, black: { hole: black } }) as MeterState;

  it('measures R1, then a cooler resistor passes', () => {
    const def = CHALLENGES['pw-heat'];
    const base = (): Part[] => def.initial!.map((p) => ({ ...p }));
    expect(goals(def, base(), m('V', 'g8', 'g12')).v).toBe(true);
    // Current counts wherever the meter is in series: after R1 (W2's gap) or before it (W1's gap), either way round.
    expect(goals(def, base().filter((p) => p.id !== 'w2'), m('mA', 'i12', 'bn12')).i).toBe(true);
    expect(goals(def, base().filter((p) => p.id !== 'w1'), m('mA', 'bp8', 'i8')).i).toBe(true);
    expect(goals(def, base().filter((p) => p.id !== 'w1'), m('mA', 'i8', 'bp8')).i).toBe(true);
    expect(goals(def, base(), m('mA', 'bp8', 'bp9')).i).toBe(false); // both probes on one rail
    // R1 swapped out, then a fresh 100 Ω from the bin put back (elsewhere, even): it still counts.
    const fresh = (): Part[] => [...base().filter((p) => p.id !== 'r1'), res(100, 'g8', 'g12')];
    expect(goals(def, fresh(), m('V', 'i8', 'i12')).v).toBe(true);
    expect(goals(def, fresh().filter((p) => p.id !== 'w1'), m('mA', 'bp8', 'i8')).i).toBe(true);
    // Goals in any order: with R1 already swapped for a cool 330 Ω, measuring that still counts.
    const other = [...base().filter((p) => p.id !== 'r1'), res(330, 'g8', 'g12')];
    const later = goals(def, other, m('V', 'i8', 'i12'));
    expect(later.v && later.cool).toBe(true);
    expect(goals(def, other.filter((p) => p.id !== 'w2'), m('mA', 'i12', 'bn12')).i).toBe(true);
    // Only part of the battery voltage (one of two in series) is not "about 9 V".
    const pair = [...base().filter((p) => p.id !== 'r1'), res(150, 'g8', 'g10'), res(150, 'h10', 'h12')];
    expect(goals(def, pair, m('V', 'i8', 'i10')).v).toBe(false);
    expect(goals(def, pair, m('V', 'i8', 'i12')).v).toBe(false); // across both, but not across one resistor
    expect(goals(def, base()).cool).toBe(false); // 0.8 W in R1
    const swap = (ohms: number[]): Part[] => {
      const parts = base().filter((p) => p.id !== 'r1');
      if (ohms.length === 1) parts.push(res(ohms[0], 'h8', 'h12'));
      else parts.push(res(ohms[0], 'h8', 'h10'), res(ohms[1], 'g10', 'g12'));
      return parts;
    };
    expect(goals(def, swap([330])).cool).toBe(true);
    expect(goals(def, swap([470])).cool).toBe(false); // too little current
    expect(goals(def, swap([150])).cool).toBe(false); // hot
  });

  it('a 2 × 2 square of 100 Ω shares the heat; two in parallel do not', () => {
    const def = CHALLENGES['pw-share'];
    // Two series pairs, side by side between + (col 5) and − (col 15).
    const square = [wire('bp5', 'j5'), res(100, 'h5', 'h10'), res(100, 'g10', 'g15'), res(100, 'i5', 'i9'), res(100, 'f9', 'f15'), wire('j15', 'bn15')];
    expect(allMet(goals(def, square))).toBe(true);
    const one = [wire('bp5', 'j5'), res(100, 'h5', 'h10'), wire('j10', 'bn10')];
    const r = goals(def, one);
    expect(r.draw && !r.cool).toBe(true);
  });
});

describe('E-Series', () => {
  it('builds 400 Ω from E6 values and the meter reads it, wherever the probes are', () => {
    const def = CHALLENGES['es-build'];
    const ohm = (red: string, black: string): MeterState => ({ ...newMeter(), mode: 'ohm', red: { hole: red }, black: { hole: black } }) as MeterState;
    const clipped = ohm('a6', 'a16');
    expect(allMet(goals(def, [res(100, 'b6', 'b9'), res(150, 'c9', 'c12'), res(150, 'd12', 'd16')], clipped))).toBe(true);
    // 680 ∥ 1k built elsewhere, probes moved onto it (the player-reported case).
    expect(allMet(goals(def, [res(680, 'g20', 'g26'), res(1000, 'h20', 'h26')], ohm('f20', 'f26')))).toBe(true);
    // A stray resistor lying elsewhere on the board does not count against the three.
    expect(allMet(goals(def, [res(680, 'g20', 'g26'), res(1000, 'h20', 'h26'), res(220, 'b2', 'b6'), res(220, 'c2', 'c6')], ohm('f20', 'f26')))).toBe(true);
    expect(goals(def, [res(330, 'b6', 'b10'), res(100, 'c10', 'c16')], clipped).value).toBe(false); // 430 Ω
    const four = [res(100, 'b6', 'b9'), res(100, 'c9', 'c12'), res(100, 'd12', 'd15'), res(100, 'b15', 'b19'), wire('a19', 'a16')];
    expect(goals(def, four, clipped).value && !goals(def, four, clipped).few).toBe(true);
    // Wired to the battery: the ohmmeter reads Err.
    expect(goals(def, [res(100, 'b6', 'b9'), res(150, 'c9', 'c12'), res(150, 'd12', 'd16'), wire('bp26', 'e6'), wire('bn28', 'e16')], clipped).value).toBe(false);
  });

  it('560 + 22 Ω gives 12 mA; 560 Ω alone is just over', () => {
    const def = CHALLENGES['es-led'];
    const loop = (rs: Part[], end: number): Part[] => [wire('bp5', 'j5'), ...rs, led(`f${end}` as HoleId, `f${end + 1}` as HoleId), wire(`j${end + 1}` as HoleId, `bn${end + 1}` as HoleId)];
    expect(allMet(goals(def, loop([res(560, 'h5', 'h9'), res(22, 'g9', 'g13')], 13)))).toBe(true);
    expect(goals(def, loop([res(560, 'h5', 'h9')], 9)).exact).toBe(false);
  });
});

describe('Change-over', () => {
  /** A change-over switch with A, COM, B in columns col, col+1, col+2 of `row`. */
  const spdt = (row: string, col: number, closed = false): Part => ({ id: `s${++n}`, kind: 'spdt', label: 'S', legs: [`${row}${col}` as HoleId, `${row}${col + 2}` as HoleId], closed });
  const green = (anode: HoleId, cathode: HoleId): Part => ({ ...led(anode, cathode), ledColor: 'green' });

  it('COM joins A or B, never both', () => {
    const parts = (closed: boolean): Part[] => [wire('bp6', 'j6'), spdt('f', 5, closed), res(470, 'g5', 'g1'), led('h1', 'h2'), wire('j2', 'bn2')];
    const a = parts(false);
    const b = parts(true);
    expect(['lit', 'hot']).toContain(simulate({ battery: BATTERY, parts: a }).led.get(a[3].id));
    expect(simulate({ battery: BATTERY, parts: b }).led.get(b[3].id)).toBe('off');
  });

  it('red on A, green on B', () => {
    const def = CHALLENGES['co-choose'];
    const parts = [wire('bp11', 'j11'), spdt('f', 10), res(470, 'g10', 'g6'), led('h6', 'h5'), wire('j5', 'bn5'), res(470, 'g12', 'g16'), green('h16', 'h17'), wire('j17', 'bn17')];
    // Wired right, but never flipped: only the red LED has been seen.
    const onA = goals(def, parts);
    expect(onA.choose && onA['saw-red'] && !onA['saw-green']).toBe(true);
    parts[1].closed = true;
    const onB = goals(def, parts);
    expect(onB['saw-green'] && !onB['saw-red']).toBe(true);
    // Both LEDs on the same throw: they light together.
    const shared = [wire('bp11', 'j11'), spdt('f', 10), res(470, 'g10', 'g6'), led('h6', 'h5'), wire('j5', 'bn5'), res(470, 'i10', 'i16'), green('h16', 'h17'), wire('j17', 'bn17')];
    expect(goals(def, shared).choose).toBe(false);
  });

  it('two travellers make a staircase light; one switch alone does not', () => {
    const def = CHALLENGES['co-stairs'];
    // S1: A 5, COM 6, B 7. S2: A 15, COM 16, B 17. Travellers on the top half: A–A and B–B.
    const stairs = [wire('bp6', 'j6'), spdt('f', 5), spdt('f', 15), wire('a5', 'a15'), wire('b7', 'b17'), wire('g5', 'c5'), wire('g7', 'd7'), wire('g15', 'c15'), wire('g17', 'd17'), res(470, 'h16', 'h22'), led('g22', 'g23'), wire('j23', 'bn23')];
    // Both on A: lit. Flip S2: dark. The latched goals need both moments.
    const lit = goals(def, stairs);
    expect(lit.twoway && lit.on && !lit.off).toBe(true);
    stairs[2].closed = true;
    const dark = goals(def, stairs);
    expect(dark.twoway && dark.off && !dark.on).toBe(true);
    const single = [wire('bp6', 'j6'), spdt('f', 5), res(470, 'g5', 'g10'), led('h10', 'h11'), wire('j11', 'bn11')];
    expect(goals(def, single).twoway).toBe(false);
  });
});

describe('Diodes', () => {
  const dio = (anode: HoleId, cathode: HoleId, kind: 'diode' | 'zener' = 'diode'): Part => ({ id: `x${++n}`, kind, label: 'D', legs: [anode, cathode] });
  const v = (red: HoleId, black: HoleId): MeterState => ({ ...newMeter(), mode: 'V', red: { hole: red }, black: { hole: black } });
  /** Goal results with latched goals and an optional scope capture, like the screen does. */
  function check(def: ChallengeDef, parts: Part[], meter: MeterState | null = null, extra: Partial<GoalCtx> = {}, battery = def.battery): Record<string, boolean> {
    const circuit: Circuit = { battery, parts };
    const sim = simulate(circuit, meter);
    for (const id of sim.newlyBurnt) parts.find((p) => p.id === id)!.burnt = true;
    const ctx: GoalCtx = { sim, circuit, meter, reading: sim.meter, burntCount: sim.newlyBurnt.length, ...extra };
    return Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
  }
  const yellow = (a: HoleId, k: HoleId): Part => ({ ...led(a, k), ledColor: 'yellow' });
  const green = (a: HoleId, k: HoleId): Part => ({ ...led(a, k), ledColor: 'green' });

  it('one way only: lit through the diode, then blocked when flipped', () => {
    const def = CHALLENGES['di-oneway'];
    const d = dio('g9', 'g13');
    const parts = [wire('bp5', 'j5'), res(470, 'h5', 'h9'), d, led('f13', 'f14'), wire('j14', 'bn14')];
    expect(check(def, parts).through).toBe(true);
    d.legs = ['g13', 'g9'];
    const r = check(def, parts, null, { latched: new Set(['through']) });
    expect(r.through).toBe(false);
    expect(r.blocked).toBe(true);
  });

  it('the 0.7 V toll: diode, resistor, then the reversed diode', () => {
    const def = CHALLENGES['di-drop'];
    const parts = clone(def.initial!);
    expect(check(def, parts, v('i5', 'i9')).diode).toBe(true);
    expect(check(def, parts, v('i9', 'i14')).resistor).toBe(true);
    expect(check(def, parts, v('i9', 'i14')).diode).toBe(false);
    parts[1].legs = ['g9', 'g5'];
    expect(check(def, parts, v('i9', 'i5')).reverse).toBe(true);
  });

  it('alarm panel: diodes keep the buttons apart; a plain wire does not', () => {
    const def = CHALLENGES['di-steering'];
    const common = (): Part[] => [
      wire('bp5', 'j5'),
      btn('g5', 'g7'),
      btn('h5', 'h8'),
      res(470, 'i7', 'i12'),
      yellow('f12', 'f13'),
      wire('j13', 'bn13'),
      res(470, 'j8', 'j16'),
      green('f16', 'f17'),
      wire('j17', 'bn17'),
      res(470, 'h10', 'h18'),
      led('f18', 'f19'),
      wire('j19', 'bn19'),
    ];
    const board = [...common(), dio('f7', 'f10'), dio('g8', 'g10')];
    const ok = check(def, board);
    expect(ok.table && ok.diodes && ok.noburnt).toBe(true);
    // Wired right but nothing pressed: not done yet.
    expect(ok.door || ok.window).toBe(false);
    // Hold DOOR (g5–g7, yellow), then WINDOW (h5–h8, green).
    board[1].closed = true;
    const door = check(def, board);
    expect(door.door && !door.window).toBe(true);
    board[1].closed = false;
    board[2].closed = true;
    const win = check(def, board);
    expect(win.window && !win.door).toBe(true);
    const joined = check(def, [...common(), wire('f7', 'f10'), wire('g8', 'g10')]);
    expect(joined.table).toBe(false);
  });

  it('half a wave on the scope: AC, positive halves, negative halves', () => {
    const def = CHALLENGES['re-halfwave'];
    const scope = v('i9', 'i14');
    const parts = clone(def.initial!);
    expect(check(def, parts, scope).ac).toBe(true);
    const d = dio('g5', 'g9');
    const half = [...parts.filter((p) => p.id !== 'w2'), d];
    const r = check(def, half, scope);
    expect(r.half && !r.ac).toBe(true);
    d.legs = ['g9', 'g5'];
    expect(check(def, half, scope).negative).toBe(true);
  });

  it('zener: 5.1 V backwards, 0.7 V forwards', () => {
    const def = CHALLENGES['zn-reg'];
    const z = dio('g13', 'g10', 'zener');
    const parts = [wire('bp5', 'j5'), res(470, 'h5', 'h10'), z, wire('j13', 'bn13')];
    expect(check(def, parts, v('i10', 'i13')).reg).toBe(true);
    z.legs = ['g10', 'g13'];
    const r = check(def, parts, v('i10', 'i13'));
    expect(r.fwd && !r.reg && r.noburnt).toBe(true);
    // No resistor: the zener burns.
    const bare = [wire('bp5', 'j5'), wire('h5', 'h10'), dio('g13', 'g10', 'zener'), wire('j13', 'bn13')];
    expect(check(def, bare).noburnt).toBe(false);
  });

  it('zener under load: 1 kΩ starves it, 220 Ω keeps it regulating', () => {
    const def = CHALLENGES['zn-load'];
    const load = (): Part[] => [res(330, 'i10', 'i15'), led('f15', 'f16'), wire('j16', 'bn16')];
    const weak = check(def, [...clone(def.initial!), ...load()]);
    expect(weak.lit && !weak.reg).toBe(true);
    const strong = [...clone(def.initial!).map((p) => (p.id === 'r1' ? { ...p, ohms: 220 } : p)), ...load()];
    const r = check(def, strong, v('j10', 'i13'));
    expect(r.lit && r.reg && r.measured && r.noburnt).toBe(true);
    // An LED fed straight from + does not count.
    const cheat = [...clone(def.initial!).map((p) => (p.id === 'r1' ? { ...p, ohms: 220 } : p)), wire('bp20', 'j20'), res(470, 'i20', 'i25'), led('f25', 'f26'), wire('j26', 'bn26')];
    expect(check(def, cheat).lit).toBe(false);
  });

  /** A bridge: AC corners at columns 5 and 9 (fed from the rails), + corner 11, − corner 7. */
  const bridge = (): Part[] => [wire('bp5', 'j5'), wire('j9', 'bn9'), dio('f5', 'f11'), dio('g9', 'g11'), dio('h7', 'h5'), dio('i7', 'i9')];

  it('full wave from a bridge', () => {
    const def = CHALLENGES['br-full'];
    expect(check(def, clone(def.initial!), def.meterStart as MeterState).source).toBe(true);
    const parts = [...clone(def.initial!), ...bridge(), wire('h11', 'b20'), wire('j7', 'b25')];
    const r = check(def, parts, v('a20', 'a25'));
    expect(r.full && r.noburnt).toBe(true);
    // Only one diode: half-wave, not full.
    const one = [...clone(def.initial!), wire('bp5', 'j5'), dio('f5', 'f11'), wire('h11', 'b20'), wire('bn25', 'a25')];
    expect(check(def, one, v('a20', 'b25')).full).toBe(false);
  });

  it('either way round: the bridge lights the LED both ways', () => {
    const def = CHALLENGES['br-polarity'];
    const parts = [...bridge(), wire('h11', 'e20'), res(470, 'c20', 'c25'), led('d25', 'd26'), wire('e26', 'j7')];
    const fwd = check(def, parts);
    expect(fwd.both && fwd.fwd && !fwd.rev).toBe(true);
    const b = def.battery;
    const rev = check(def, parts, null, {}, { ...b, plus: b.minus, minus: b.plus });
    expect(rev.both && rev.rev && !rev.fwd).toBe(true);
    // Without the bridge it lights one way only.
    const plain = [wire('bp5', 'j5'), res(470, 'h5', 'h10'), led('f10', 'f11'), wire('j11', 'bn11')];
    expect(check(def, plain).both).toBe(false);
  });

  it('stack of drops: about 2 V at 15 mA and still close to it at 1.5 mA', () => {
    const def = CHALLENGES['di-stack'];
    const feed = res(470, 'h5', 'h10');
    const parts = [wire('bp5', 'j5'), feed, dio('g10', 'g13'), dio('f13', 'f16'), dio('g16', 'g19'), wire('j19', 'bn19')];
    const big = check(def, parts, v('i10', 'i19'));
    expect(big.big && !big.small).toBe(true);
    feed.ohms = 4700;
    expect(check(def, parts, v('i10', 'i19')).small).toBe(true);
    // Measuring only two of the three does not count.
    expect(check(def, parts, v('i10', 'i16')).small).toBe(false);
  });

  it('AND from diodes: lit only with both inputs at +; switches in series do not count', () => {
    const def = CHALLENGES['dl-and'];
    // S1: A 5 (−), COM 6, B 7 (+). S2: A 10 (−), COM 11, B 12 (+). Pull-up 1 kΩ to node 18, LED to −.
    const sp = (col: number, closed = false): Part => ({ id: `s${++n}`, kind: 'spdt', label: 'S', legs: [`f${col}` as HoleId, `f${col + 2}` as HoleId], closed });
    const s1 = sp(5);
    const s2 = sp(10);
    const parts = [
      s1, wire('j5', 'bn5'), wire('j7', 'bp7'),
      s2, wire('j10', 'bn10'), wire('j12', 'bp12'),
      wire('bp14', 'j14'), res(1000, 'i14', 'i18'), led('f18', 'f19'), wire('j19', 'bn19'),
      wire('h6', 'h16'), dio('g18', 'g16'), wire('i11', 'i13'), dio('h18', 'h13'),
    ];
    const off = check(def, parts);
    expect(off.and && !off.on).toBe(true);
    s1.closed = true;
    s2.closed = true;
    expect(check(def, parts).on).toBe(true);
    s2.closed = false;
    expect(check(def, parts, null, { latched: new Set(['on']) }).off).toBe(true);
    // Two switches in series from + to the LED: an AND too, but no diodes.
    const series = [wire('bp6', 'j6'), sp(5), sp(10), wire('g7', 'g11'), res(1000, 'h12', 'h17'), led('f17', 'f18'), wire('j18', 'bn18')];
    expect(check(def, series).and).toBe(false);
  });

  const capP = (uf: number, plus: HoleId, minus: HoleId): Part => ({ id: `c${++n}`, kind: 'capacitor', label: 'C', legs: [plus, minus], uf });

  it('fill the gaps: bumps first, then 470 µF smooths them', () => {
    const def = CHALLENGES['re-smooth'];
    const scope = v('i9', 'i14');
    expect(check(def, clone(def.initial!), scope).bumps).toBe(true);
    const small = check(def, [...clone(def.initial!), capP(100, 'f9', 'f11'), wire('j11', 'bn11')], scope);
    expect(small.smooth).toBe(false);
    const big = check(def, [...clone(def.initial!), capP(470, 'f9', 'f11'), wire('j11', 'bn11')], scope);
    expect(big.smooth && big.noburnt).toBe(true);
    // Backwards it pops.
    expect(check(def, [...clone(def.initial!), capP(470, 'f11', 'f9'), wire('j11', 'bn11')], scope).noburnt).toBe(false);
  });

  it('heavy load: 100 µF sags, 1000 µF holds', () => {
    const def = CHALLENGES['re-load'];
    const scope = v('i9', 'i14');
    expect(check(def, clone(def.initial!), scope).sag).toBe(true);
    const parts = clone(def.initial!).map((p) => (p.kind === 'capacitor' ? { ...p, uf: 1000 } : p));
    expect(check(def, parts, scope).fixed).toBe(true);
  });

  it('bench supply: bridge, capacitor, resistor and zener give a flat 5.1 V', () => {
    const def = CHALLENGES['bs-five'];
    const supply = [
      ...bridge(), wire('h11', 'c20'), wire('j7', 'c22'),
      capP(470, 'a20', 'a22'), res(220, 'b20', 'b25'), dio('d22', 'd25', 'zener'),
    ];
    const r = check(def, supply, v('e25', 'e22'));
    expect(r.steady && r.noburnt).toBe(true);
    // Without the capacitor the zener drops out between the bumps.
    expect(check(def, supply.filter((p) => p.kind !== 'capacitor'), v('e25', 'e22')).steady).toBe(false);
  });

  it('flyback: a big kick, then a diode tames it and the relay still clicks', () => {
    const def = CHALLENGES['fb-kick'];
    const scope = def.meterStart as MeterState;
    const parts = clone(def.initial!);
    const relay = parts.find((p) => p.kind === 'relay')!;
    const button = parts.find((p) => p.kind === 'button')!;
    button.closed = true;
    const held = simulate({ battery: def.battery, parts }, scope);
    relay.coilA = held.current.get('k1:coil');
    button.closed = false;
    const kick = simulate({ battery: def.battery, parts }, scope).kicks.get('k1')!;
    expect(Math.abs(kick.probe!)).toBeGreaterThan(50);
    expect(check(def, parts, scope, { capture: { before: 9, kick: kick.probe!, after: 0, tauMs: kick.tauMs } }).kick).toBe(true);

    parts.push(dio('h11', 'i8'));
    const tamed = simulate({ battery: def.battery, parts }, scope).kicks.get('k1')!;
    expect(Math.abs(tamed.probe!)).toBeLessThan(2);
    const r = check(def, parts, scope, { latched: new Set(['kick']), capture: { before: 9, kick: tamed.probe!, after: 0, tauMs: tamed.tauMs } });
    expect(r.tamed).toBe(true);
    button.closed = true;
    const h2 = simulate({ battery: def.battery, parts }, scope);
    relay.closed = h2.relays.get('k1');
    expect(check(def, parts, scope).clicks).toBe(true);

    // Backwards, the diode shorts the supply when the button closes.
    const wrong = [...clone(def.initial!), dio('i8', 'h11')];
    wrong.find((p) => p.kind === 'button')!.closed = true;
    expect(simulate({ battery: def.battery, parts: wrong }).newlyBurnt.length).toBeGreaterThan(0);
  });
});

describe('Datasheets', () => {
  it('every part number named anywhere in the game has a datasheet link', async () => {
    const { DATASHEETS, PART_NUMBERS, partNumbersIn } = await import('../circuit/datasheets');
    const { HEXES } = await import('../map/hexes');
    const { PCB_CHALLENGES } = await import('../pcb/pcbChallenges');
    const { AIR_CHALLENGES } = await import('../air/airChallenges');
    const { CAB_CHALLENGES } = await import('../cabinet/cabChallenges');
    const { PLC_CHALLENGES } = await import('../plc/plcChallenges');
    const { PLC_PRACTICE } = await import('../practice/plcPractice');
    const { CAB_PRACTICE } = await import('../practice/cabPractice');
    const texts: string[] = [];
    for (const def of [...Object.values(CHALLENGES), ...Object.values(PCB_CHALLENGES), ...Object.values(CAB_CHALLENGES), ...Object.values(PLC_CHALLENGES), ...PLC_PRACTICE, ...CAB_PRACTICE, ...Object.values(AIR_CHALLENGES)]) {
      texts.push(def.title, def.brief, def.success, ...def.knowledge.flatMap((k) => [k.title, k.html]));
      if (def.intro) texts.push(def.intro.headline, def.intro.body, ...def.intro.tools, ...def.intro.knowledge);
    }
    for (const hex of HEXES) texts.push(hex.title, hex.blurb);
    const { QUIZ_BANKS } = await import('../quiz/banks');
    const { seeded } = await import('../quiz/quiz');
    for (const bank of Object.values(QUIZ_BANKS)) {
      for (const gen of bank.questions) {
        const q = gen.make(seeded(1));
        texts.push(q.prompt, q.explain, ...(q.kind === 'choice' ? q.options : []));
      }
    }
    const named = new Set([...texts.flatMap(partNumbersIn), ...Object.values(PART_NUMBERS)]);
    expect(named.has('2N3904')).toBe(true);
    for (const pn of named) expect(DATASHEETS[pn], `${pn} needs a datasheet in DATASHEETS`).toMatch(/^https:\/\/.+\.pdf$/i);
  });

  it('Wikipedia links explain the topic, never a single part (parts get their datasheet)', async () => {
    const { DATASHEETS } = await import('../circuit/datasheets');
    const { PCB_CHALLENGES } = await import('../pcb/pcbChallenges');
    const { AIR_CHALLENGES } = await import('../air/airChallenges');
    const { CAB_CHALLENGES } = await import('../cabinet/cabChallenges');
    const { PLC_CHALLENGES } = await import('../plc/plcChallenges');
    const { PLC_PRACTICE } = await import('../practice/plcPractice');
    const { CAB_PRACTICE } = await import('../practice/cabPractice');
    for (const def of [...Object.values(CHALLENGES), ...Object.values(PCB_CHALLENGES), ...Object.values(CAB_CHALLENGES), ...Object.values(PLC_CHALLENGES), ...PLC_PRACTICE, ...CAB_PRACTICE, ...Object.values(AIR_CHALLENGES)]) {
      for (const card of def.knowledge) {
        const article = decodeURIComponent(card.wiki.split('#')[0]).toUpperCase();
        for (const pn of Object.keys(DATASHEETS)) expect(article.includes(pn.toUpperCase()), `${def.id} “${card.title}” links to ${card.wiki}`).toBe(false);
      }
    }
  });
});
