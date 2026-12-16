import { describe, expect, it } from 'vitest';
import type { HoleId } from '../circuit/breadboard';
import type { MeterState } from '../circuit/meter';
import type { Circuit, Part } from '../circuit/types';
import { MOTOR, motorSpeed, simulate } from '../sim/analyze';
import type { ScopeCapture } from '../views/meterDraw';
import { CHALLENGES, type ChallengeDef, type GoalCtx } from './challenges';

let n = 0;
const wire = (a: HoleId, b: HoleId): Part => ({ id: `w${++n}`, kind: 'wire', label: 'W', legs: [a, b] });
const res = (ohms: number, a: HoleId, b: HoleId): Part => ({ id: `r${++n}`, kind: 'resistor', label: 'R', legs: [a, b], ohms });
const dio = (anode: HoleId, cathode: HoleId): Part => ({ id: `d${++n}`, kind: 'diode', label: 'D', legs: [anode, cathode] });
const clone = (parts: Part[]): Part[] => parts.map((p) => ({ ...p }));

function goals(def: ChallengeDef, parts: Part[], meter: MeterState | null = null, extra: Partial<GoalCtx> = {}): Record<string, boolean> {
  const circuit: Circuit = { battery: def.battery, parts };
  const sim = simulate(circuit, meter);
  for (const id of sim.newlyBurnt) parts.find((p) => p.id === id)!.burnt = true;
  const ctx: GoalCtx = { sim, circuit, meter, reading: sim.meter, burntCount: sim.newlyBurnt.length, ...extra };
  return Object.fromEntries(def.goals.map((g) => [g.id, g.met(ctx)]));
}

/** PB1 → base resistor → Q1 (E 11, B 12, C 13); + → motor (+ lead at 16) → collector; emitter → −. */
function driver(baseOhms: number, held: boolean): Part[] {
  return [
    wire('bp5', 'j5'),
    { id: 'pb', kind: 'button', label: 'PB1', legs: ['g5', 'g8'], closed: held },
    res(baseOhms, 'h8', 'h12'),
    { id: 'q', kind: 'npn', label: 'Q1', legs: ['f11', 'f13'] },
    wire('j11', 'bn11'),
    { id: 'm', kind: 'motor', label: 'M1', legs: ['g16', 'g13'] },
    wire('j16', 'bp16'),
  ];
}

describe('Motor', () => {
  it('takes 150 mA at 9 V and turns either way round', () => {
    const fwd = simulate({ battery: CHALLENGES['md-drive'].battery, parts: [wire('bp5', 'j5'), { id: 'm', kind: 'motor', label: 'M1', legs: ['h5', 'h8'] }, wire('j8', 'bn8')] });
    const i = fwd.current.get('m')!;
    expect(i).toBeGreaterThan(0.13);
    expect(i).toBeLessThan(MOTOR.ratedA * 1.05);
    expect(motorSpeed(i)).toBeGreaterThan(0.9);
    const back = simulate({ battery: CHALLENGES['md-drive'].battery, parts: [wire('bp5', 'j5'), { id: 'm', kind: 'motor', label: 'M1', legs: ['h8', 'h5'] }, wire('j8', 'bn8')] });
    expect(back.current.get('m')!).toBeCloseTo(-i, 4);
    expect(motorSpeed(0.01)).toBe(0);
  });
});

describe('Motor Driver', () => {
  it('1 kΩ saturates the transistor and runs the motor only while held', () => {
    const def = CHALLENGES['md-drive'];
    const r = goals(def, driver(1000, true));
    expect(r).toEqual({ runs: true, full: true, trickle: true, stops: true, noburnt: true });
    // Released: nothing runs, but the circuit is still right.
    const free = goals(def, driver(1000, false));
    expect(free.runs).toBe(false);
    expect(free.stops && free.full).toBe(true);
  });

  it('10 kΩ, plenty for an LED, leaves the transistor half on', () => {
    const r = goals(CHALLENGES['md-drive'], driver(10000, true));
    expect(r.full).toBe(false);
    expect(r.runs).toBe(false);
  });

  it('the motor on the emitter (+ side) never saturates, and the hint says why', () => {
    const def = CHALLENGES['md-drive'];
    const parts: Part[] = [
      wire('bp5', 'j5'),
      { id: 'pb', kind: 'button', label: 'PB1', legs: ['g5', 'g8'], closed: true },
      res(1000, 'h8', 'h12'),
      { id: 'q', kind: 'npn', label: 'Q1', legs: ['f11', 'f13'] },
      // Collector to +, the motor from the emitter to −.
      wire('j13', 'bp13'),
      { id: 'm', kind: 'motor', label: 'M1', legs: ['h11', 'h16'] },
      wire('j16', 'bn16'),
    ];
    const circuit: Circuit = { battery: def.battery, parts };
    const sim = simulate(circuit);
    expect(sim.transistors.get('q')!.region).toBe('active');
    expect(goals(def, clone(parts)).full).toBe(false);
    const hint = def.hint({ sim, circuit, meter: null, reading: null, burntCount: 0 });
    expect(hint.text).toMatch(/emitter/);
  });

  it('100 Ω burns the base out', () => {
    const parts = driver(100, true);
    const r = goals(CHALLENGES['md-drive'], parts);
    expect(r.noburnt).toBe(false);
  });

  it('the motor straight on the button does not count', () => {
    const parts = [wire('bp5', 'j5'), { id: 'pb', kind: 'button', label: 'PB1', legs: ['g5', 'g8'], closed: true } as Part, { id: 'm', kind: 'motor', label: 'M1', legs: ['h8', 'h11'] } as Part, wire('j11', 'bn11'), { id: 'q', kind: 'npn', label: 'Q1', legs: ['f20', 'f22'] } as Part];
    const r = goals(CHALLENGES['md-drive'], parts);
    expect(r.runs || r.trickle || r.stops).toBe(false);
  });

  it('kick: hundreds of volts on the collector, tamed by a diode across the motor', () => {
    const def = CHALLENGES['md-kick'];
    const scope = def.meterStart as MeterState;
    const parts = clone(def.initial!);
    const button = parts.find((p) => p.kind === 'button')!;
    const motor = parts.find((p) => p.kind === 'motor')!;
    button.closed = true;
    const held = simulate({ battery: def.battery, parts }, scope);
    expect(motorSpeed(held.current.get(motor.id)!)).toBeGreaterThan(0.9);
    motor.coilA = held.current.get(motor.id);
    button.closed = false;
    const kick = simulate({ battery: def.battery, parts }, scope).kicks.get(motor.id)!;
    expect(kick.probe!).toBeGreaterThan(50);
    const cap = (k: typeof kick): ScopeCapture => ({ before: 0.1, kick: k.probe!, after: 9, tauMs: k.tauMs });
    expect(goals(def, parts, scope, { capture: cap(kick) }).kick).toBe(true);

    parts.push(dio('i13', 'i16'));
    const tamed = simulate({ battery: def.battery, parts }, scope).kicks.get(motor.id)!;
    expect(tamed.probe!).toBeLessThan(12);
    expect(tamed.probe!).toBeGreaterThan(9);
    expect(goals(def, parts, scope, { latched: new Set(['kick']), capture: cap(tamed) }).tamed).toBe(true);
    button.closed = true;
    expect(goals(def, parts, scope).runs).toBe(true);

    // Backwards, the diode shorts the motor: it stands still.
    const wrong = [...clone(def.initial!), dio('i16', 'i13')];
    wrong.find((p) => p.kind === 'button')!.closed = true;
    const w = simulate({ battery: def.battery, parts: wrong });
    expect(motorSpeed(w.current.get('m1') ?? 0)).toBe(0);
  });
});
