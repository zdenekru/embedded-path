import type { HoleId } from '../circuit/breadboard';
import {
  METER_FUSE_A,
  METER_OL_OHMS,
  METER_SHUNT_OHMS,
  METER_TEST_A,
  METER_V_OHMS,
  probeHole,
  type MeterMode,
  type MeterState,
} from '../circuit/meter';
import { buildNetlist, type Netlist } from '../circuit/netlist';
import { fetPins, npnPins, potPins, regPins, rgbPins, spdtPins, timerPins, transformerPins } from '../circuit/rules';
import { PINS, UNO_SPEC, type McuBoard, type McuState } from '../mcu/uno';
import { MCU_ID } from '../circuit/types';
import { burntMcu, mcuClamps, mcuElems, nextMcuMode, readMcu } from './mcu';
import type { Battery, Circuit, FetModel, LedColor, LightLevel, Part, RegModel, TimerState } from '../circuit/types';
import { t } from '../i18n';
import { bjtCurrents, diodeCurrent, fetCurrent, lampCurrent, nodeVoltage, solveDC, type Elem, type FetLaw, type LampModel } from './solver';

/**
 * NE555 timer, a behavioural model. Inside: three 5 kΩ from VCC to GND (CTRL, pin 5, at 2/3 of the
 * supply), two comparators and a flip-flop. TRIG (2) below half of CTRL sets it (output high);
 * THR (6) above CTRL resets it (output low, DIS pin 7 shorted to GND); trigger wins if both.
 * RESET (4) below 0.7 V forces it low. The output sits 1.7 V under VCC when high, with 10 Ω behind it.
 */
export const TIMER = { supplyOhms: 1500, dividerOhms: 5000, outOhms: 10, outDropV: 1.7, disOhms: 10, minSupplyV: 4.5, resetV: 0.7, burnA: 0.3, reverseV: 0.5 } as const;

/**
 * The 555's next state from its pin voltages (pin 1 first): what its comparators and flip-flop make
 * of them. Unpowered: off. Powered and nothing to set or reset it: it keeps its state.
 */
export function timerNext(state: TimerState, v: readonly number[]): TimerState {
  const at = (pin: number): number => v[pin - 1] - v[0];
  if (at(8) < TIMER.minSupplyV) return 'off';
  const ctrl = at(5);
  if (at(4) < TIMER.resetV) return 'low';
  if (at(2) < ctrl / 2) return 'high';
  if (at(6) > ctrl) return 'low';
  return state === 'off' ? 'low' : state;
}

/**
 * Store each 555's new state on its part, and time its output: how many times it changed, how long
 * the last high and the last low lasted (on the bench clock). Returns whether any output moved.
 */
export function rememberTimers(parts: Part[], timers: ReadonlyMap<string, TimerState>, clock: number): boolean {
  let moved = false;
  for (const p of parts) {
    const next = timers.get(p.id);
    if (p.kind !== 'timer' || next === undefined) continue;
    const before = p.timer ?? 'off';
    if (next === before) continue;
    if (next === 'off') {
      p.flips = 0;
      p.flipAt = undefined;
      p.lastHighS = undefined;
      p.lastLowS = undefined;
    } else {
      if (before !== 'off') {
        p.flips = (p.flips ?? 0) + 1;
        if (p.flipAt !== undefined) {
          if (before === 'high') p.lastHighS = clock - p.flipAt;
          else p.lastLowS = clock - p.flipAt;
        }
      }
      p.flipAt = clock;
    }
    p.timer = next;
    moved = true;
  }
  return moved;
}

/** Red 5 mm LED: about 2.0 V at 15 mA. */
export const LED_MODEL = {
  is: 2.4e-19,
  nvt: 0.0517,
  /** Below this it is visibly dark. */
  dimA: 5e-5,
  /** From this on it counts as properly lit. */
  litA: 1e-3,
  /** Recommended maximum continuous current. */
  maxA: 0.02,
  /** Above this it burns out. */
  burnA: 0.03,
} as const;

/**
 * Diode models per LED colour, all with the same slope: red about 2.0 V, yellow 2.1 V, green 2.9 V
 * and blue 3.1 V at 15 mA (green and blue are InGaN LEDs).
 */
export const LED_COLORS: Record<LedColor, { is: number; name: string }> = {
  red: { is: LED_MODEL.is, name: 'red' },
  yellow: { is: 0.015 / Math.exp(2.1 / LED_MODEL.nvt), name: 'yellow' },
  green: { is: 0.015 / Math.exp(2.9 / LED_MODEL.nvt), name: 'green' },
  blue: { is: 0.015 / Math.exp(3.1 / LED_MODEL.nvt), name: 'blue' },
};

/**
 * One light-emitting junction: an LED, or one colour of an RGB LED.
 * Its results are keyed by `id` (the part id for an LED, "<part id>:r|g|b" for an RGB LED).
 */
export interface LedChannel {
  id: string;
  part: Part;
  anode: HoleId;
  cathode: HoleId;
  color: LedColor;
}

export function ledChannels(circuit: Circuit): LedChannel[] {
  const out: LedChannel[] = [];
  for (const p of circuit.parts) {
    if (p.kind === 'led') out.push({ id: p.id, part: p, anode: p.legs[0], cathode: p.legs[1], color: p.ledColor ?? 'red' });
    if (p.kind === 'rgb') {
      const pins = rgbPins(p.legs);
      if (!pins) continue;
      const [r, k, g, b] = pins;
      out.push(
        { id: `${p.id}:r`, part: p, anode: r, cathode: k, color: 'red' },
        { id: `${p.id}:g`, part: p, anode: g, cathode: k, color: 'green' },
        { id: `${p.id}:b`, part: p, anode: b, cathode: k, color: 'blue' },
      );
    }
  }
  return out;
}

/**
 * A small 9 V signal relay: 400 Ω coil, pulls in at 15 mA, lets go below 5 mA. Its coil is also an
 * inductor (henries): cut its current off and it kicks back (see `kicks`).
 */
export const RELAY = { coilOhms: 400, pullInA: 0.015, dropOutA: 0.005, henries: 0.1 } as const;

/**
 * A 100 mH inductor (a drum-core choke): 25 Ω of copper. On steady DC it is just that resistance;
 * cut its current off and it kicks like the relay's coil.
 */
export const INDUCTOR = { henries: 0.1, ohms: 25 } as const;

/**
 * A small 9 V DC hobby motor: 60 Ω of winding (150 mA at 9 V), 20 mH. It starts to turn at about
 * 40 mA and runs at full speed at 150 mA. Its winding is a coil too: cut the current and it kicks.
 * (Running, a real motor also makes a back voltage; here it is folded into the winding's resistance.)
 */
export const MOTOR = { henries: 0.02, ohms: 60, startA: 0.04, ratedA: 0.15 } as const;
/** How fast a motor turns, 0–1, from its current (either way round: it just spins backwards). */
export const motorSpeed = (amps: number): number => (Math.abs(amps) < MOTOR.startA ? 0 : Math.min(1.3, Math.abs(amps) / MOTOR.ratedA));

/**
 * A light-dependent resistor (a cadmium-sulphide photocell): the more light, the lower its
 * resistance. About 10 kΩ in a lit room, a megohm in the dark, a few hundred ohms under a torch.
 */
export const LDR_OHMS: Record<LightLevel, number> = { dark: 1e6, dusk: 50e3, room: 10e3, torch: 500 };
export const LIGHT_LEVELS: LightLevel[] = ['dark', 'dusk', 'room', 'torch'];
export const LIGHT_NAMES: Record<LightLevel, string> = { dark: t('dark', 'tma'), dusk: t('dusk', 'šero'), room: t('room light', 'pokojové světlo'), torch: t('torch', 'baterka') };
export const ldrOhms = (p: Pick<Part, 'light'>): number => LDR_OHMS[p.light ?? 'room'];

/** A pot's two halves: pin 1 to the wiper, the wiper to pin 3. Never quite zero: the wiper's own contact. */
export const POT = { defaultOhms: 10000, endOhms: 1 } as const;
export function potHalves(p: Pick<Part, 'ohms' | 'pos'>): [number, number] {
  const r = p.ohms ?? POT.defaultOhms;
  const k = Math.min(1, Math.max(0, p.pos ?? 0.5));
  return [Math.max(POT.endOhms, r * k), Math.max(POT.endOhms, r * (1 - k))];
}

/**
 * A miniature filament bulb, 6 V 50 mA (0.3 W). Cold, its tungsten filament has a tenth of its hot
 * resistance: 12 Ω at first, 120 Ω glowing at 6 V. It starts to glow at about 20 mW and burns out above 1 W.
 */
export const LAMP: LampModel & { amps: number; glowW: number; burnW: number } = { volts: 6, amps: 0.05, coldOhms: 12, hotOhms: 120, p: 0.6, glowW: 0.02, burnW: 1 };

/**
 * Linear regulators in a TO-220 case. The LM7805 holds OUT 5 V above GND; the LM317 holds OUT
 * 1.25 V above ADJ (and 50 µA flows out of ADJ). Both need their input about 2 V (LM7805) or
 * 1.7 V (LM317) above the output (dropout), can only push current out, never take it in, and
 * limit it at 1.5 A. Everything above the output is burned as heat: past 1 W the chip is too hot
 * to touch, past 1.5 W it shuts itself down; a heatsink takes five times as much.
 */
export const REG_MODELS: Record<RegModel, { vref: number; dropout: number; pins: [string, string, string] }> = {
  LM7805: { vref: 5, dropout: 2, pins: ['IN', 'GND', 'OUT'] },
  LM317: { vref: 1.25, dropout: 1.7, pins: ['ADJ', 'OUT', 'IN'] },
};
export const REG = { gm: 100, quiescentOhms: 2000, adjA: 50e-6, maxA: 1.5, hotW: 1, shutdownW: 1.5, heatsink: 5 } as const;

/** What a regulator is doing: regulating, in dropout, at its current limit, off (nothing to push), or shut down by heat. */
export type RegMode = 'reg' | 'drop' | 'limit' | 'off' | 'shutdown';
export interface RegState {
  mode: RegMode;
  /** Output current, IN → OUT, and the heat in the chip. */
  i: number;
  power: number;
  /** Volts from IN to OUT. */
  headroom: number;
  hot: boolean;
}

/** A regulator's pins by role: input, reference (GND or ADJ) and output. Null if it does not fit. */
export function regRoles(p: Pick<Part, 'legs' | 'model'>): { input: HoleId; ref: HoleId; output: HoleId } | null {
  const pins = regPins(p.legs);
  if (!pins) return null;
  return (p.model ?? 'LM7805') === 'LM317' ? { ref: pins[0], output: pins[1], input: pins[2] } : { input: pins[0], ref: pins[1], output: pins[2] };
}

const regLimitW = (p: Pick<Part, 'heatsink'>): number => REG.shutdownW * (p.heatsink ? REG.heatsink : 1);
export const regHotW = (p: Pick<Part, 'heatsink'>): number => REG.hotW * (p.heatsink ? REG.heatsink : 1);

/** Rectifier diode, 1N4001: about 0.7 V at 10 mA, 0.93 V at 1 A; 1 A average rating. */
export const DIODE = { is: 8.3e-9, nvt: 0.05, maxA: 1, burnA: 2 } as const;

/** Zener diode, BZX55C5V1: 5.1 V at 5 mA in reverse, 500 mW. Forward it is an ordinary diode. */
export const ZENER = { is: 8.3e-9, nvt: 0.05, bz: { v: 5.1, i: 0.005, nvt: 0.05 }, maxW: 0.5, burnW: 1 } as const;

/** What a coil's kick does, the moment its current is cut off. */
export interface Kick {
  /** Voltage across the coil (pin 1 minus pin 2), limited to what an arcing contact allows. */
  volts: number;
  /** The same moment between the probes, when they are in holes. */
  probe: number | null;
  /** How fast the coil's current dies away, in milliseconds. */
  tauMs: number;
  /** True when something (a diode) gives the current a path: the kick stays small. */
  clamped: boolean;
  /** LEDs (channel ids) the kick's current flows through: they flash for a moment. */
  flash: string[];
}

/** Above this, the contact that opened arcs over: the kick cannot rise further. */
export const ARC_VOLTS = 300;

/** Simulated moments over two periods of an AC source. */
export const AC_SAMPLES = 48;
/** Time steps per AC period when capacitors make the circuit remember (two periods = AC_SAMPLES). */
const STEPS_PER_PERIOD = AC_SAMPLES / 2;
/** At most this many periods to let the capacitors settle before the two recorded ones. */
const MAX_SETTLE_PERIODS = 60;

/** Electrolytic capacitors: rated voltage; backwards beyond a volt and a half they pop. */
export const CAPACITOR = { ratedV: 25, reverseV: 1.5 };
/**
 * A small transformer: 10 Ω of copper on the primary, the secondary's wound to match (10 Ω × turns²,
 * so either side sees the same loss), 2 H of magnetising inductance across the primary. On AC the
 * windings are coupled; on DC nothing crosses over, and the primary is just its copper: a nearly
 * dead short that heats up.
 */
export const TRANSFORMER = { r1: 10, lm: 2, hotA: 0.3 } as const;
/** Its secondary's copper. */
export const secondaryOhms = (p: Part): number => TRANSFORMER.r1 * (p.turns ?? 1) ** 2;

/** Film capacitors: no polarity, rated 100 V either way round. */
export const FILM_CAP = { ratedV: 100 };

/**
 * Capacitors during a time step: each is a conductance g with a current source g · v + j beside
 * it, by part id: backward Euler g = C/dt, j = 0; the trapezoidal rule g = 2C/dt, j = the current
 * of the step before. Without it (DC), a capacitor is an open circuit.
 * An inductor on AC is here too, under its id: a conductance g with the source j (v unused), so
 * its current is g · v − j.
 */
export type CapState = Map<string, { g: number; v: number; j?: number }>;

/**
 * A small NPN transistor like the 2N3904: gain about 150, 200 mA and 625 mW at most.
 * It burns out with far too much base current (a base wired straight to the battery), collector
 * current or heat.
 */
export const NPN = { is: 1e-14, bf: 150, br: 4, nvt: 0.02585, maxIc: 0.2, burnIb: 0.05, burnIc: 0.5, maxW: 0.625, burnW: 1.5 } as const;

/** Its complementary PNP, like the 2N3906: the same numbers, every polarity the other way round. */
export const PNP = NPN;

/** NPN or PNP: the bipolar transistors. Both have pins E, B, C in a row. */
export const isBjt = (p: Pick<Part, 'kind'>): boolean => p.kind === 'npn' || p.kind === 'pnp';

/**
 * Operating point of a transistor. For a PNP every number is mirrored, so the same tests work for
 * both: currents out of its collector and base, volts emitter–collector and emitter–base.
 */
export interface TransistorState {
  /** Into the collector, the base; volts collector–emitter and base–emitter (PNP: mirrored, see above). */
  ic: number;
  ib: number;
  vce: number;
  vbe: number;
  power: number;
  /** off: no base current; active: Ic ≈ β·Ib; saturated: fully on, Vce under 0.3 V. */
  region: 'off' | 'active' | 'saturated' | 'reversed' | 'burnt';
}

/** A FET's pins: drain, gate, source. */
export type FetPin = 'D' | 'G' | 'S';

/**
 * Field-effect transistors. `vth`: an enhancement MOSFET's gate threshold (a P-channel's as a
 * positive number, its gate that far below its source); a JFET's pinch-off voltage, below 0.
 * `k` sets how hard it conducts above that (see FetLaw). Limits: continuous current and power
 * (`maxA`, `maxW`: warm), and where it dies (`burnA`, `burnW`). TO-220 parts here have no heatsink.
 *
 * - 2N7000: small N-channel, TO-92. Threshold about 2.1 V, about 1.3 Ω on at 10 V, 200 mA, 400 mW.
 * - IRLZ44N: logic-level N-channel, TO-220. Threshold about 1.5 V, a few milliohms from 3.3 V on.
 * - IRFZ44N: standard N-channel, TO-220. Threshold up to 4 V (3.6 V here): a 3.3 V pin leaves it off.
 * - IRF9540N: P-channel, TO-220. On with its gate about 3 V or more below its source.
 * - 2N5457: N-channel JFET, TO-92. Normally on, about 3 mA with its gate on its source (IDSS),
 *   pinched off with the gate 1.5 V below it.
 */
export const FET_MODELS: Record<FetModel, FetLaw & { channel: 'n' | 'p'; jfet?: boolean; pins: [FetPin, FetPin, FetPin]; to220: boolean; maxA: number; maxW: number; burnA: number; burnW: number }> = {
  '2N7000': { channel: 'n', pins: ['S', 'G', 'D'], to220: false, vth: 2.1, k: 0.1, lambda: 0.01, maxA: 0.2, maxW: 0.4, burnA: 0.8, burnW: 1.2 },
  IRLZ44N: { channel: 'n', pins: ['G', 'D', 'S'], to220: true, vth: 1.5, k: 25, lambda: 0.005, maxA: 10, maxW: 2, burnA: 50, burnW: 5 },
  IRFZ44N: { channel: 'n', pins: ['G', 'D', 'S'], to220: true, vth: 3.6, k: 20, lambda: 0.005, maxA: 10, maxW: 2, burnA: 50, burnW: 5 },
  IRF9540N: { channel: 'p', pins: ['G', 'D', 'S'], to220: true, vth: 3, k: 8, lambda: 0.005, maxA: 5, maxW: 2, burnA: 25, burnW: 5 },
  '2N5457': { channel: 'n', jfet: true, pins: ['D', 'S', 'G'], to220: false, vth: -1.5, k: (2 * 0.003) / 1.5 ** 2, lambda: 0.005, maxA: 0.01, maxW: 0.31, burnA: 0.05, burnW: 1 },
};
export const fetModel = (p: Pick<Part, 'fet'>): FetModel => p.fet ?? '2N7000';
export const fetSpec = (p: Pick<Part, 'fet'>): (typeof FET_MODELS)[FetModel] => FET_MODELS[fetModel(p)];
/** A MOSFET (not a JFET): its gate is insulated, and it holds its charge. */
export const isMosfet = (p: Pick<Part, 'kind' | 'fet'>): boolean => p.kind === 'fet' && !fetSpec(p).jfet;

/** A FET's name in the parts bin. */
export function fetToolName(m: FetModel): string {
  const spec = FET_MODELS[m];
  if (spec.jfet) return t(`JFET ${m}`, `JFET ${m}`);
  if (m === 'IRLZ44N') return t(`${m} logic-level`, `${m} logická úroveň`);
  return spec.channel === 'p' ? t(`${m} P-MOSFET`, `${m} P-MOSFET`) : t(`${m} N-MOSFET`, `${m} N-MOSFET`);
}

/** Store each MOSFET's gate charge on its part, for the next moment (see GATE_HOLD_S). */
export function rememberGates(parts: Part[], sim: SimResult): void {
  for (const p of parts) {
    const f = p.kind === 'fet' ? sim.fets.get(p.id) : undefined;
    if (f && isMosfet(p)) p.gateV = p.burnt ? 0 : f.gateV;
  }
}

/** A FET's pins by role. Null if it does not fit. */
export function fetRoles(p: Pick<Part, 'legs' | 'fet'>): { d: HoleId; g: HoleId; s: HoleId } | null {
  const pins = fetPins(p.legs);
  if (!pins) return null;
  const at = (r: FetPin): HoleId => pins[fetSpec(p).pins.indexOf(r)];
  return { d: at('D'), g: at('G'), s: at('S') };
}

/**
 * A MOSFET's insulated gate is a small capacitor: it keeps its charge with nothing connected. Here a
 * voltage source of the remembered charge behind a megohm, between gate and source: anything that
 * really drives the gate overpowers it at once; a gate left floating stays where it was.
 */
export const GATE_HOLD_S = 1e-6;
/** Body diode of a MOSFET (source to drain for N-channel), and a JFET's gate junctions. */
const BODY_DIODE = { is: 1e-12, nvt: 0.05 } as const;
const JFET_GATE = { is: 1e-14, nvt: 0.02585 } as const;

/**
 * Operating point of a FET. A P-channel's numbers are mirrored (source–gate, source–drain, current
 * out of its drain) so the same tests read both. `id`: drain current, from drain to source (N).
 */
export interface FetState {
  id: number;
  vgs: number;
  vds: number;
  power: number;
  /**
   * off: the gate below its threshold (a JFET: pinched off); ohmic: fully on, like a small resistor;
   * saturation: on, but the channel pinched at the drain, so it sets the current itself;
   * reversed: current flows backwards, source to drain (through the body diode); burnt.
   */
  region: 'off' | 'ohmic' | 'saturation' | 'reversed' | 'burnt';
  /** Drain–source resistance it shows now (ohms), Infinity when off. */
  rds: number;
  /** Gate minus source, unmirrored: what a MOSFET's gate keeps for the next moment (see Part.gateV). */
  gateV: number;
  /** A MOSFET's gate connected to nothing that could charge or discharge it. */
  floating: boolean;
}

/** The resistance range beeps below this: continuity. */
export const CONTINUITY_OHMS = 50;

/** A standard ¼ W resistor: gets hot above its rating, burns out at four times it. */
export const RESISTOR_MAX_W = 0.25;
export const RESISTOR_BURN_W = 1;
/** Contact resistance of a closed switch or button. */
export const SWITCH_OHMS = 0.05;
/** Battery current above which we call it a short circuit. */
export const SHORT_A = 1;

/** The lab supply: 0–30 V, current limit 1 mA–3 A, and its output resistance in each mode. */
export const SUPPLY = { maxV: 30, maxA: 3, cvOhms: 0.01, ccOhms: 1e6, offOhms: 1e7 };

/** What the lab supply is doing: holding its voltage (CV), holding its current limit (CC), or output off. */
export type SupplyMode = 'cv' | 'cc' | 'off';

export interface SupplyState {
  mode: SupplyMode;
  /** Volts at its terminals, + to −. */
  v: number;
  /** Amps out of its + terminal. */
  i: number;
}

/** The current limits the supply's ‹ › buttons step through. */
export const SUPPLY_LIMITS = [0.001, 0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.05, 0.1, 0.2, 0.5, 1, 2, 3];

/** The set voltage moved by `d` volts (±0.1 or ±1), kept within 0–30 V. */
export function stepSupplyVolts(v: number, d: number): number {
  return Math.round(Math.min(SUPPLY.maxV, Math.max(0, v + d)) * 100) / 100;
}

/** The next current limit up (+1) or down (−1); 0 snaps to the nearest one at or above. */
export function stepSupplyLimit(a: number, d: 1 | -1 | 0): number {
  const k = SUPPLY_LIMITS.findIndex((x) => x >= a - 1e-9);
  const at = k < 0 ? SUPPLY_LIMITS.length - 1 : k;
  return SUPPLY_LIMITS[Math.min(SUPPLY_LIMITS.length - 1, Math.max(0, at + d))];
}

/** A press on the lab supply's front: OUT, the volts (psu:v:±1, ±0.1) or the limit (psu:i:±1). */
export function pressSupply(b: Battery, cmd: string): Battery {
  const sup = b.supply;
  if (!sup) return b;
  if (cmd === 'psu:out') return { ...b, supply: { ...sup, on: !sup.on } };
  if (cmd.startsWith('psu:v:')) return { ...b, volts: stepSupplyVolts(b.volts, Number(cmd.slice(6))) };
  if (cmd === 'psu:i:+1' || cmd === 'psu:i:-1') return { ...b, supply: { ...sup, limitA: stepSupplyLimit(sup.limitA, cmd === 'psu:i:+1' ? 1 : -1) } };
  return b;
}

/** "15 mA", "1 A". */
export function limitText(a: number): string {
  return a < 1 ? `${Number((a * 1000).toFixed(1))} mA` : `${Number(a.toFixed(2))} A`;
}

/** The lab supply in one mode, as a battery: a stiff source (CV), a current source (CC) or nothing (off). */
function supplySource(b: Battery, mode: SupplyMode): Battery {
  if (mode === 'off') return { ...b, volts: 0, rInternal: SUPPLY.offOhms };
  if (mode === 'cc') return { ...b, volts: (b.supply?.limitA ?? 0) * SUPPLY.ccOhms, rInternal: SUPPLY.ccOhms };
  return { ...b, rInternal: SUPPLY.cvOhms };
}

export type LedState = 'off' | 'dim' | 'lit' | 'hot' | 'burnt' | 'reversed' | 'shorted';

export type MeterStatus = 'off' | 'ok' | 'OL' | 'Err' | 'FUSE'; // i18n-ignore

export interface MeterReading {
  mode: MeterMode;
  status: MeterStatus;
  /** Volts, amps or ohms, depending on mode (null when there is no number to show). */
  value: number | null;
  /** What the display shows, e.g. "9.00", "14.8", "OL". */
  text: string;
  unit: string;
  fuseJustBlew: boolean;
  /** Resistance range, under 50 Ω: the meter beeps. */
  beep: boolean;
  /** Nets the probes touch (null when a probe rests on the desk). */
  redNet: string | null;
  blackNet: string | null;
}

export interface SimResult {
  converged: boolean;
  netlist: Netlist;
  /** Voltage of every net that has something attached, relative to battery −. */
  netVolts: Map<string, number>;
  /** Current through each part from legs[0] to legs[1], in amps; for LEDs keyed by channel (see LedChannel). */
  current: Map<string, number>;
  /** LED state by channel id. */
  led: Map<string, LedState>;
  resistorPower: Map<string, number>;
  hotResistors: Set<string>;
  batteryCurrent: number;
  short: boolean;
  /** The lab supply, when the source is one. */
  supply?: SupplyState;
  /** Parts that burned out in this simulation step (the caller marks them burnt). */
  newlyBurnt: string[];
  /** Whether each relay's contact is closed now (the caller stores it on the part). */
  relays: Map<string, boolean>;
  /** Each 555's output state now (the caller stores it on the part, see rememberTimers). */
  timers: Map<string, TimerState>;
  /** Transistors by part id. Their collector current is also in `current`, the base current under "<id>:b". */
  transistors: Map<string, TransistorState>;
  /** Field-effect transistors by part id. Their drain current is also in `current`, the gate current under "<id>:g". */
  fets: Map<string, FetState>;
  meter: MeterReading | null;
  /** Diodes and zeners by part id: current anode → cathode, voltage, power. */
  diodes: Map<string, { i: number; v: number; power: number }>;
  /** Regulators by part id. */
  regs: Map<string, RegState>;
  /** Lamps by part id: current legs[0] → legs[1], voltage, power. */
  lamps: Map<string, { i: number; v: number; power: number }>;
  /** Relays whose coil current was just cut off: the kick (see Kick). */
  kicks: Map<string, Kick>;
  /**
   * What an oscilloscope on the probes would draw: voltage red − black over time. One value for a
   * DC circuit, AC_SAMPLES values over two periods for an AC source.
   */
  scope: number[] | null;
  /** Capacitors: voltage + to − by part id. */
  caps: Map<string, number>;
  /** The microcontroller board, when there is one. */
  mcu?: McuState;
  /** AC sources: every simulated moment, for goals that look at both half-waves. */
  ac?: { samples: SimResult[]; source: number[] };
}

interface Probes {
  red: HoleId;
  black: HoleId;
}

/**
 * What the meter puts between its probes: a conductance, a test current pushed from red to black,
 * or both (a curve tracer's source: `i` behind the conductance `g`, its Norton equivalent).
 */
type MeterLoad = { g: number; i?: number } | { i: number } | null;

interface Solved extends SimResult {
  /** V(red) − V(black), when both probes are in holes. */
  probeDiff: number;
}

/**
 * Solve the circuit. On AC, capacitors are stepped through whole periods (see runTransient).
 * On DC, `dt` (seconds) makes this one moment of a circuit that changes in time: every capacitor
 * starts from the voltage it holds (`vC`) and the result's `caps` is where it is `dt` later.
 * Without `dt`, a capacitor on DC is an open circuit.
 * `prev`, the moment before: the solver starts from its net voltages, so a circuit with two stable
 * states (a flip-flop) remembers which one it was in.
 */
export function simulate(circuit: Circuit, meter: MeterState | null = null, dt?: number, prev?: SimResult | null): SimResult {
  if (circuit.battery.ac) return simulateAC(circuit, meter);
  const guess = prev?.netVolts;
  if (dt && hasCaps(circuit)) {
    const caps: CapState = new Map(
      circuit.parts.filter((p) => p.kind === 'capacitor' && !p.burnt).map((p) => [p.id, { g: ((p.uf ?? 0) * 1e-6) / dt, v: p.vC ?? 0 }]),
    );
    return simulateDC(circuit, meter, caps, guess);
  }
  return simulateDC(circuit, meter, undefined, guess);
}

/**
 * An AC source: the circuit has no memory (no capacitors yet), so every moment is a DC solution at
 * that moment's source voltage. Averages make the brightness and the meter reading; the scope gets
 * every moment.
 */
function simulateAC(circuit: Circuit, meter: MeterState | null): SimResult {
  const { volts } = circuit.battery;
  const source = Array.from({ length: AC_SAMPLES }, (_, k) => volts * Math.sin((4 * Math.PI * k) / AC_SAMPLES));
  const at = (c: Circuit, v: number, caps?: CapState): SimResult => simulateDC({ ...c, battery: { ...c.battery, volts: v, ac: undefined } }, meter, caps);
  const run = (c: Circuit): SimResult[] => (hasMemory(c) ? runTransient(c, volts, circuit.battery.ac!.hz, at) : source.map((v) => at(c, v)));
  let samples = run(circuit);
  // A part that burns at any moment is burnt for good; the rest of the cycle runs without it.
  const newlyBurnt = [...new Set(samples.flatMap((s) => s.newlyBurnt))];
  if (newlyBurnt.length) samples = run({ ...circuit, parts: circuit.parts.map((p) => (newlyBurnt.includes(p.id) ? { ...p, burnt: true } : p)) });
  const peak = samples[AC_SAMPLES / 8];
  const avg = (get: (s: SimResult) => number): number => samples.reduce((sum, s) => sum + get(s), 0) / samples.length;

  const current = new Map<string, number>();
  for (const key of peak.current.keys()) current.set(key, avg((s) => s.current.get(key) ?? 0));
  const led = new Map<string, LedState>();
  for (const [key, state] of peak.led) {
    const i = current.get(key) ?? 0;
    led.set(key, state === 'burnt' || state === 'shorted' ? state : ledState(i, 0, false, false));
  }
  const resistorPower = new Map<string, number>();
  for (const key of peak.resistorPower.keys()) resistorPower.set(key, avg((s) => s.resistorPower.get(key) ?? 0));
  const diodes = new Map<string, { i: number; v: number; power: number }>();
  for (const [key, d] of peak.diodes) diodes.set(key, { i: current.get(key) ?? 0, v: d.v, power: avg((s) => s.diodes.get(key)?.power ?? 0) });
  const lamps = new Map<string, { i: number; v: number; power: number }>();
  for (const [key, d] of peak.lamps) lamps.set(key, { i: current.get(key) ?? 0, v: d.v, power: avg((s) => s.lamps.get(key)?.power ?? 0) });

  let reading = peak.meter;
  if (reading && meter && reading.status === 'ok' && (meter.mode === 'V' || meter.mode === 'mA')) {
    // A DC meter on AC shows the average.
    const value = avg((s) => s.meter?.value ?? 0);
    reading = meter.mode === 'V' ? { ...reading, value, text: digits(value), unit: 'V' } : { ...reading, value, text: digits(value * 1000), unit: 'mA' };
  }
  return {
    ...peak,
    current,
    led,
    resistorPower,
    hotResistors: new Set([...resistorPower].filter(([, w]) => w > RESISTOR_MAX_W).map(([id]) => id)),
    diodes,
    lamps,
    batteryCurrent: avg((s) => Math.abs(s.batteryCurrent)),
    short: samples.some((s) => s.short),
    newlyBurnt,
    meter: reading,
    kicks: new Map(),
    scope: meter?.mode === 'V' && samples.every((s) => s.meter?.status === 'ok') ? samples.map((s) => s.meter!.value ?? 0) : null,
    ac: { samples, source },
  };
}

const hasCaps = (c: Circuit): boolean => c.parts.some((p) => p.kind === 'capacitor' && !p.burnt);
/** On AC, inductors remember their current as capacitors remember their voltage. */
const isInductor = (p: Part): boolean => p.kind === 'inductor' && !p.burnt;
const isTransformer = (p: Part): boolean => p.kind === 'transformer' && !p.burnt;
const hasMemory = (c: Circuit): boolean => hasCaps(c) || c.parts.some(isInductor) || c.parts.some(isTransformer);
/** Parts that conduct one way or switch: with them the trapezoidal rule rings, so backward Euler. */
const NONLINEAR: Part['kind'][] = ['led', 'rgb', 'diode', 'zener', 'npn', 'pnp', 'fet', 'lamp', 'relay', 'timer', 'reg', 'motor'];

/**
 * AC with capacitors or inductors: step through time. The capacitors start where a DC solution at
 * the peak puts them, inductors with no current; whole periods run until they settle, then two
 * periods are recorded (AC_SAMPLES). A circuit of only resistors, capacitors and inductors (a
 * filter) is stepped with the trapezoidal rule, which keeps amplitudes and resonances true; one
 * with diodes or transistors with backward Euler, which stays calm when they switch.
 */
function runTransient(c: Circuit, peakV: number, hz: number, at: (c: Circuit, v: number, caps?: CapState) => SimResult): SimResult[] {
  const dt = 1 / (hz * STEPS_PER_PERIOD);
  const trap = !c.parts.some((p) => NONLINEAR.includes(p.kind));
  const capParts = c.parts.filter((p) => p.kind === 'capacitor' && !p.burnt);
  const coils = c.parts.filter(isInductor);
  const start = at(c, peakV);
  const state: CapState = new Map(capParts.map((p) => [p.id, { g: ((trap ? 2 : 1) * (p.uf ?? 0) * 1e-6) / dt, v: start.caps.get(p.id) ?? 0, j: 0 }]));
  // An inductor with its copper in series: backward Euler i' = (v' + (L/dt)·i) / (R + L/dt);
  // trapezoidal i' = (v' + v + (2L/dt − R)·i) / (R + 2L/dt).
  const lk = (trap ? 2 : 1) * INDUCTOR.henries / dt;
  const coilG = 1 / (INDUCTOR.ohms + lk);
  const coilI = new Map(coils.map((p) => [p.id, 0]));
  const coilSource = (v: number, i: number): number => -coilG * (trap ? v + (lk - INDUCTOR.ohms) * i : lk * i);
  for (const p of coils) state.set(p.id, { g: coilG, v: 0, j: 0 });
  // A transformer's magnetising inductance, across its primary (no copper of its own here).
  const xfs = c.parts.filter(isTransformer);
  const mk = (trap ? 2 : 1) * TRANSFORMER.lm / dt;
  const magI = new Map(xfs.map((p) => [p.id, 0]));
  for (const p of xfs) state.set(p.id, { g: 1 / mk, v: 0, j: 0 });
  const step = (k: number): SimResult => {
    const r = at(c, peakV * Math.sin((2 * Math.PI * k) / STEPS_PER_PERIOD), state);
    for (const p of capParts) {
      const s = state.get(p.id)!;
      const v = r.caps.get(p.id) ?? s.v;
      if (trap) s.j = s.g * (v - s.v) - (s.j ?? 0);
      s.v = v;
    }
    for (const p of coils) {
      const s = state.get(p.id)!;
      const i = r.current.get(p.id) ?? 0;
      coilI.set(p.id, i);
      s.j = coilSource((i + (s.j ?? 0)) / s.g, i);
    }
    for (const p of xfs) {
      const s = state.get(p.id)!;
      const i = r.current.get(`${p.id}:m`) ?? 0;
      magI.set(p.id, i);
      s.j = -s.g * (trap ? (i + (s.j ?? 0)) / s.g + mk * i : mk * i);
    }
    return r;
  };
  for (let period = 0; period < MAX_SETTLE_PERIODS; period++) {
    const before = [...capParts.map((p) => state.get(p.id)!.v), ...coils.map((p) => coilI.get(p.id)! * 100), ...xfs.map((p) => magI.get(p.id)! * 100)];
    let burnt = false;
    for (let k = 0; k < STEPS_PER_PERIOD; k++) burnt = step(k).newlyBurnt.length > 0 || burnt;
    if (burnt) break;
    const after = [...capParts.map((p) => state.get(p.id)!.v), ...coils.map((p) => coilI.get(p.id)! * 100), ...xfs.map((p) => magI.get(p.id)! * 100)];
    if (period > 0 && after.every((v, i) => Math.abs(v - before[i]) < 0.002)) break;
  }
  return Array.from({ length: AC_SAMPLES }, (_, k) => step(k % STEPS_PER_PERIOD));
}

function simulateDC(circuit: Circuit, meter: MeterState | null = null, caps?: CapState, guess?: ReadonlyMap<string, number>): SimResult {
  const burnt = new Set(circuit.parts.filter((p) => p.burnt).map((p) => p.id));
  const newlyBurnt: string[] = [];
  const red = meter ? probeHole(meter.red) : null;
  const black = meter ? probeHole(meter.black) : null;
  const probes: Probes | null = red && black ? { red, black } : null;
  let fuseBlown = meter?.fuseBlown ?? false;
  let fuseJustBlew = false;

  const load = (): MeterLoad => {
    if (!meter || !probes) return null;
    if (meter.mode === 'V') return { g: 1 / METER_V_OHMS };
    if (meter.mode === 'mA' && !fuseBlown) return { g: 1 / METER_SHUNT_OHMS };
    return null;
  };

  // Relays keep their state (hysteresis): they only move when the coil current crosses pull-in or drop-out.
  const relays = new Map(circuit.parts.filter((p) => p.kind === 'relay').map((p) => [p.id, Boolean(p.closed) && !p.burnt]));
  // 555 timers keep their flip-flop's state; their comparators may flip it once the voltages are known.
  const timers = new Map(circuit.parts.filter((p) => p.kind === 'timer').map((p): [string, TimerState] => [p.id, p.burnt ? 'off' : (p.timer ?? 'off')]));
  // Regulators find their mode (regulating, dropout, limit, off, shut down) by trying.
  const regModes = new Map<string, RegMode>(circuit.parts.filter((p) => p.kind === 'reg').map((p) => [p.id, 'reg']));
  // A lab supply starts holding its voltage and drops to its current limit if the load wants more.
  const sup = circuit.battery.supply;
  let supplyMode: SupplyMode = sup && !sup.on ? 'off' : 'cv';
  // The microcontroller board starts as it was a moment ago and finds what feeds it by trying.
  const board: McuBoard | undefined = circuit.mcu && { ...circuit.mcu, dead: [...circuit.mcu.dead], mode: circuit.mcu.mode === 'short' ? 'off' : (circuit.mcu.mode ?? 'off') };
  let starved = false;
  let tripped = false;
  const newlyDead: string[] = [];
  const live = (): Circuit => {
    const c = sup ? { ...circuit, battery: supplySource(circuit.battery, supplyMode) } : circuit;
    return board ? { ...c, mcu: { ...board } } : c;
  };
  const outVolts = (r: Solved): number => r.netVolts.get(r.netlist.netOfHole(circuit.battery.plus)) ?? 0;
  let result = solveOnce(live(), burnt, probes, load(), relays, undefined, caps, guess, timers, regModes);
  // A burnt part, a blown fuse or a relay that moves changes everything else: repeat until stable.
  for (let pass = 0; pass < 16; pass++) {
    // While a regulator is still trying modes the solution is a trial, not something to burn parts on.
    const regMoved = nextRegModes(circuit, result, regModes);
    // Likewise while the lab supply is still finding out whether it holds volts or amps.
    let supplyMoved = false;
    if (sup && supplyMode === 'cv' && result.batteryCurrent > sup.limitA * (1 + 1e-6)) supplyMoved = true;
    else if (sup && supplyMode === 'cc' && outVolts(result) > circuit.battery.volts + 1e-6) supplyMoved = true;
    if (supplyMoved) supplyMode = supplyMode === 'cv' ? 'cc' : 'cv';
    let changed = regMoved || supplyMoved;
    let mcuMoved = false;
    if (board && result.mcu) {
      const st = result.mcu;
      const next = nextMcuMode(board, st, starved, tripped);
      if (board.mode === 'vin' && next !== 'vin' && !supplyMoved) starved = true;
      if (next === 'short') tripped = true;
      if (next !== board.mode) {
        board.mode = next;
        mcuMoved = changed = true;
      }
      // What the converter takes from VIN follows what the 5 V side gives.
      const vinA = board.mode === 'vin' && st.vin > 1 ? (st.v5 * Math.max(0, st.railA)) / (UNO_SPEC.efficiency * st.vin) : 0;
      if (Math.abs(vinA - (board.vinA ?? 0)) > 1e-5) {
        board.vinA = vinA;
        changed = true;
      }
      if (!mcuMoved && !supplyMoved && !regMoved) {
        const died = burntMcu(board, st);
        for (const x of died) {
          board.dead.push(x);
          newlyDead.push(x);
          changed = true;
        }
      }
    }
    for (const [id, closed] of relays) {
      const coil = Math.abs(result.current.get(`${id}:coil`) ?? 0);
      const next = closed ? coil >= RELAY.dropOutA : coil >= RELAY.pullInA;
      if (next !== closed) {
        relays.set(id, next);
        changed = true;
      }
    }
    for (const p of circuit.parts) {
      if (p.kind !== 'timer') continue;
      const pins = timerPins(p.legs);
      const now = timers.get(p.id) ?? 'off';
      const next = burnt.has(p.id) || !pins ? 'off' : timerNext(now, pins.map((h) => result.netVolts.get(result.netlist.netOfHole(h)) ?? 0));
      if (next !== now) {
        timers.set(p.id, next);
        changed = true;
      }
    }
    if (meter?.mode === 'mA' && probes && !fuseBlown && Math.abs(result.probeDiff / METER_SHUNT_OHMS) > METER_FUSE_A) {
      fuseBlown = true;
      fuseJustBlew = true;
      changed = true;
    }
    const over = new Set<string>();
    for (const ch of ledChannels(circuit)) if ((result.current.get(ch.id) ?? 0) > LED_MODEL.burnA) over.add(ch.part.id);
    for (const p of circuit.parts) if ((p.kind === 'resistor' || p.kind === 'ldr' || p.kind === 'pot') && (result.resistorPower.get(p.id) ?? 0) > RESISTOR_BURN_W) over.add(p.id);
    for (const [id, t] of result.transistors) {
      if (Math.abs(t.ib) > NPN.burnIb || Math.abs(t.ic) > NPN.burnIc || t.power > NPN.burnW) over.add(id);
    }
    for (const [id, f] of result.fets) {
      const part = circuit.parts.find((p) => p.id === id);
      const m = part && fetSpec(part);
      const ig = Math.abs(result.current.get(`${id}:g`) ?? 0);
      if (m && (Math.abs(f.id) > m.burnA || f.power > m.burnW || ig > NPN.burnIb)) over.add(id);
    }
    // A 555 with its output shorted, or its supply the wrong way round.
    for (const p of circuit.parts) {
      if (p.kind !== 'timer') continue;
      const pins = timerPins(p.legs);
      if (!pins) continue;
      const v = (k: number): number => result.netVolts.get(result.netlist.netOfHole(pins[k - 1])) ?? 0;
      if (Math.abs(result.current.get(p.id) ?? 0) > TIMER.burnA || v(1) - v(8) > TIMER.reverseV) over.add(p.id);
    }
    for (const p of circuit.parts) {
      const d = result.diodes.get(p.id);
      if (!d) continue;
      if (p.kind === 'diode' && Math.abs(d.i) > DIODE.burnA) over.add(p.id);
      if (p.kind === 'zener' && (d.power > ZENER.burnW || Math.abs(d.i) > DIODE.burnA)) over.add(p.id);
    }
    for (const [id, l] of result.lamps) if (l.power > LAMP.burnW) over.add(id);
    // An electrolytic backwards, or over its rating, pops.
    for (const [id, v] of result.caps) {
      const part = circuit.parts.find((p) => p.id === id);
      if (part?.film ? Math.abs(v) > (part.ratedV ?? FILM_CAP.ratedV) : v < -CAPACITOR.reverseV || v > (part?.ratedV ?? CAPACITOR.ratedV)) over.add(id);
    }
    for (const id of regMoved || supplyMoved || mcuMoved ? [] : over) {
      if (burnt.has(id)) continue;
      burnt.add(id);
      newlyBurnt.push(id);
      changed = true;
    }
    if (!changed) break;
    result = solveOnce(live(), burnt, probes, load(), relays, undefined, caps, result.netVolts, timers, regModes);
  }

  const { probeDiff: _diff, ...rest } = result;
  const out: SimResult = { ...rest, newlyBurnt, relays, timers, kicks: coilKicks(live(), result, burnt, probes, load(), relays) };
  if (out.mcu) out.mcu = { ...out.mcu, starved: starved && out.mcu.vin >= UNO_SPEC.vinMin, newlyDead };
  if (sup) {
    // The limit is the supply's own protection: no short circuit, just CC.
    out.short = false;
    out.supply = { mode: supplyMode, v: supplyMode === 'off' ? 0 : outVolts(result), i: supplyMode === 'off' ? 0 : result.batteryCurrent };
  }
  if (meter) out.meter = readMeter(meter, result, live(), burnt, probes, fuseBlown, fuseJustBlew);
  out.scope = meter?.mode === 'V' && out.meter?.status === 'ok' ? [out.meter.value ?? 0] : null;
  return out;
}

/**
 * A coil fights any change of its current. When a relay's coil current (remembered on the part as
 * `coilA`) is suddenly cut off, for a moment the coil keeps pushing it: whatever path the circuit
 * offers sets the voltage. A diode across the coil carries it at under a volt; with no path the
 * voltage shoots up until the opened contact arcs over.
 */
function coilKicks(circuit: Circuit, now: Solved, burnt: ReadonlySet<string>, probes: Probes | null, load: MeterLoad, relays: ReadonlyMap<string, boolean>): Map<string, Kick> {
  const kicks = new Map<string, Kick>();
  for (const p of circuit.parts) {
    if (!isCoil(p) || burnt.has(p.id)) continue;
    const coil = p.kind === 'relay' ? { henries: RELAY.henries, ohms: RELAY.coilOhms } : p.kind === 'motor' ? MOTOR : INDUCTOR;
    const before = p.coilA ?? 0;
    const after = now.current.get(coilKey(p)) ?? 0;
    if (Math.abs(before) < 0.001 || Math.abs(after) > Math.abs(before) * 0.1) continue;
    const at = solveOnce(circuit, burnt, probes, load, relays, { id: p.id, amps: before }, undefined, undefined, undefined, modesOf(now));
    const pins = p.kind === 'relay' ? rgbPins(p.legs)! : p.legs;
    const nl = at.netlist;
    const v = (at.netVolts.get(nl.netOfHole(pins[0])) ?? 0) - (at.netVolts.get(nl.netOfHole(pins[1])) ?? 0);
    const clamped = Math.abs(v) < ARC_VOLTS;
    const scale = clamped ? 1 : ARC_VOLTS / Math.abs(v);
    // Resistance the coil's current meets: its own winding plus the path outside it.
    const rPath = coil.ohms + Math.abs(v * scale) / Math.abs(before);
    kicks.set(p.id, {
      volts: v * scale,
      probe: probes ? at.probeDiff * scale : null,
      tauMs: (coil.henries / rPath) * 1000,
      clamped,
      flash: [...at.led].filter(([id]) => (at.current.get(id) ?? 0) >= LED_MODEL.litA).map(([id]) => id),
    });
  }
  return kicks;
}

/** The regulators' modes a solution was found with. */
const modesOf = (s: SimResult): Map<string, RegMode> => new Map([...s.regs].map(([id, r]) => [id, r.mode]));

/**
 * Move each regulator to the mode its last solution calls for; true if any moved. Regulating or in
 * dropout, whichever leaves OUT lower; off when it would have to take current in; at the limit past
 * 1.5 A; shut down (for the rest of this moment) when it heats past what it can shed.
 */
function nextRegModes(circuit: Circuit, s: SimResult, modes: Map<string, RegMode>): boolean {
  let moved = false;
  const nl = s.netlist;
  for (const p of circuit.parts) {
    const now = modes.get(p.id);
    const r = p.kind === 'reg' ? regRoles(p) : null;
    if (!now || !r || now === 'shutdown') continue;
    const st = s.regs.get(p.id);
    const v = (h: HoleId): number => s.netVolts.get(nl.netOfHole(h)) ?? 0;
    const m = REG_MODELS[p.model ?? 'LM7805'];
    const [vi, vr, vo] = [v(r.input), v(r.ref), v(r.output)];
    const target = vr + m.vref;
    const head = vi - m.dropout;
    const best: RegMode = target <= head ? 'reg' : 'drop';
    let next: RegMode = now;
    if (st && st.power > regLimitW(p)) next = 'shutdown';
    else if (now === 'off') next = Math.min(target, head) > vo + 1e-6 ? best : 'off';
    else if (now === 'limit') next = vo > Math.min(target, head) + 1e-6 ? best : 'limit';
    else if ((st?.i ?? 0) < -1e-9) next = 'off';
    else if ((st?.i ?? 0) > REG.maxA) next = 'limit';
    else next = best;
    if (next !== now) {
      modes.set(p.id, next);
      moved = true;
    }
  }
  return moved;
}

/** Parts with a coil that kicks when its current is cut: relays, inductors and motors. */
export const isCoil = (p: Pick<Part, 'kind'>): boolean => p.kind === 'relay' || p.kind === 'inductor' || p.kind === 'motor';

/** Where a coil's current is kept in `current`: a relay's coil under "<id>:coil", an inductor or a motor under its id. */
export const coilKey = (p: Part): string => (p.kind === 'relay' ? `${p.id}:coil` : p.id);

function readMeter(
  meter: MeterState,
  base: Solved,
  circuit: Circuit,
  burnt: ReadonlySet<string>,
  probes: Probes | null,
  fuseBlown: boolean,
  fuseJustBlew: boolean,
): MeterReading {
  const nl = base.netlist;
  const redHole = probeHole(meter.red);
  const blackHole = probeHole(meter.black);
  const common = {
    mode: meter.mode,
    fuseJustBlew,
    beep: false,
    redNet: redHole ? nl.netOfHole(redHole) : null,
    blackNet: blackHole ? nl.netOfHole(blackHole) : null,
  };
  switch (meter.mode) {
    case 'off':
      return { ...common, status: 'off', value: null, text: '', unit: '' };
    case 'V': {
      const v = probes ? base.probeDiff : 0;
      return { ...common, status: 'ok', value: v, text: digits(v), unit: 'V' };
    }
    case 'mA': {
      if (fuseBlown) return { ...common, status: 'FUSE', value: null, text: 'FUSE', unit: '' };
      const a = probes ? base.probeDiff / METER_SHUNT_OHMS : 0;
      // Auto-ranging: tiny currents, such as a transistor's base current, read in µA.
      if (Math.abs(a) < 0.001 && Math.abs(a) >= 1e-7) return { ...common, status: 'ok', value: a, text: digits(a * 1e6), unit: 'µA' };
      return { ...common, status: 'ok', value: a, text: digits(a * 1000), unit: 'mA' };
    }
    case 'ohm': {
      if (!probes) return { ...common, status: 'OL', value: null, text: 'OL', unit: 'MΩ' };
      // A voltage already across the probes makes a resistance reading meaningless.
      if (Math.abs(base.probeDiff) > 0.02) return { ...common, status: 'Err', value: null, text: 'Err', unit: '' }; // i18n-ignore: the meter's own display word, like OL and FUSE
      const test = solveOnce(circuit, burnt, probes, { i: METER_TEST_A }, base.relays, undefined, undefined, undefined, undefined, modesOf(base));
      const r = (test.probeDiff - base.probeDiff) / METER_TEST_A;
      if (!(r < METER_OL_OHMS)) return { ...common, status: 'OL', value: null, text: 'OL', unit: 'MΩ' };
      const ohms = Math.max(0, r);
      if (ohms < 1000) return { ...common, beep: ohms < CONTINUITY_OHMS, status: 'ok', value: ohms, text: ohms.toFixed(1), unit: 'Ω' };
      if (ohms < 1e6) return { ...common, status: 'ok', value: ohms, text: digits(ohms / 1e3), unit: 'kΩ' };
      return { ...common, status: 'ok', value: ohms, text: digits(ohms / 1e6), unit: 'MΩ' };
    }
  }
}

/** Four-digit auto-ranging display text. */
function digits(x: number): string {
  const a = Math.abs(x);
  if (a < 10) return x.toFixed(2);
  if (a < 100) return x.toFixed(1);
  return x.toFixed(0);
}

function solveOnce(
  circuit: Circuit,
  burnt: ReadonlySet<string>,
  probes: Probes | null,
  load: MeterLoad,
  relays: ReadonlyMap<string, boolean>,
  /** A coil whose current was just cut off: it keeps pushing `amps` for a moment. */
  kick?: { id: string; amps: number },
  caps?: CapState,
  /** Net voltages to start the solver from. */
  guess?: ReadonlyMap<string, number>,
  /** Each 555's output state for this solve (default: what its part holds). */
  timerStates?: ReadonlyMap<string, TimerState>,
  /** Each regulator's mode for this solve (default: regulating). */
  regModes?: ReadonlyMap<string, RegMode>,
): Solved {
  const netlist = buildNetlist(circuit);
  const { battery } = circuit;
  const ground = netlist.minus;
  const components = circuit.parts.filter((p) => p.kind !== 'wire' && p.kind !== 'led' && p.kind !== 'rgb' && p.kind !== 'relay' && p.kind !== 'npn' && p.kind !== 'pnp' && p.kind !== 'spdt' && p.kind !== 'timer' && p.kind !== 'pot' && p.kind !== 'reg' && p.kind !== 'transformer' && p.kind !== 'fet');
  const xfParts = circuit.parts.filter((p) => p.kind === 'transformer');
  const regParts = circuit.parts.filter((p) => p.kind === 'reg');
  const potParts = circuit.parts.filter((p) => p.kind === 'pot');
  const timerParts = circuit.parts.filter((p) => p.kind === 'timer');
  const relayParts = circuit.parts.filter((p) => p.kind === 'relay');
  const npnParts = circuit.parts.filter(isBjt);
  const fetParts = circuit.parts.filter((p) => p.kind === 'fet');
  const spdtParts = circuit.parts.filter((p) => p.kind === 'spdt');
  const channels = ledChannels(circuit);

  const index = new Map<string, number>();
  const nodeOf = (net: string): number => {
    if (net === ground) return -1;
    let i = index.get(net);
    if (i === undefined) {
      i = index.size;
      index.set(net, i);
    }
    return i;
  };

  const plusNode = nodeOf(netlist.plus);
  // The microcontroller board's nets that its circuits touch.
  const mcu = circuit.mcu;
  const uNode = (net: string): number => nodeOf(netlist.netOfHole(net));
  const uNodes = mcu ? { gnd: uNode('u:GND1'), vin: uNode('u:VIN'), v5: uNode('u:5V'), v3: uNode('u:3V3'), pins: PINS.map((p) => uNode(`u:${p}`)) } : null;
  const legNodes = new Map<string, [number, number]>();
  for (const p of components) {
    legNodes.set(p.id, [nodeOf(netlist.netOfHole(p.legs[0])), nodeOf(netlist.netOfHole(p.legs[1]))]);
  }
  // Relay pins: coil, coil, COM, NO.
  const relayNodes = new Map<string, number[]>();
  for (const p of relayParts) {
    const pins = rgbPins(p.legs);
    if (pins) relayNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // Transistor pins: emitter, base, collector.
  const npnNodes = new Map<string, number[]>();
  for (const p of npnParts) {
    const pins = npnPins(p.legs);
    if (pins) npnNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // FET pins by role: drain, gate, source.
  const fetNodes = new Map<string, { d: number; g: number; s: number }>();
  for (const p of fetParts) {
    const r = fetRoles(p);
    if (r) fetNodes.set(p.id, { d: nodeOf(netlist.netOfHole(r.d)), g: nodeOf(netlist.netOfHole(r.g)), s: nodeOf(netlist.netOfHole(r.s)) });
  }
  // Change-over switch pins: A, COM, B.
  const spdtNodes = new Map<string, number[]>();
  for (const p of spdtParts) {
    const pins = spdtPins(p.legs);
    if (pins) spdtNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // Pot pins: 1, wiper, 3.
  const potNodes = new Map<string, number[]>();
  for (const p of potParts) {
    const pins = potPins(p.legs);
    if (pins) potNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // Regulator pins by role: input, reference (GND or ADJ), output.
  const regNodes = new Map<string, { input: number; ref: number; output: number }>();
  for (const p of regParts) {
    const r = regRoles(p);
    if (r) regNodes.set(p.id, { input: nodeOf(netlist.netOfHole(r.input)), ref: nodeOf(netlist.netOfHole(r.ref)), output: nodeOf(netlist.netOfHole(r.output)) });
  }
  // Transformer pins: P1, P2, S1, S2.
  const xfNodes = new Map<string, number[]>();
  for (const p of xfParts) {
    const pins = transformerPins(p.legs);
    if (pins) xfNodes.set(p.id, pins.map((h) => nodeOf(netlist.netOfHole(h))));
  }
  // 555 pins 1–8, and an inner node of its divider (between 1/3 and 2/3).
  const timerNodes = new Map<string, number[]>();
  for (const p of timerParts) {
    const pins = timerPins(p.legs);
    if (pins) timerNodes.set(p.id, [...pins.map((h) => nodeOf(netlist.netOfHole(h))), nodeOf(`${p.id}:divider`)]);
  }
  const timerState = (p: Part): TimerState => timerStates?.get(p.id) ?? p.timer ?? 'off';
  const chanNodes = new Map(channels.map((ch) => [ch.id, [nodeOf(netlist.netOfHole(ch.anode)), nodeOf(netlist.netOfHole(ch.cathode))] as const]));
  const probeNodes = probes ? [nodeOf(netlist.netOfHole(probes.red)), nodeOf(netlist.netOfHole(probes.black))] : null;

  const elems: Elem[] = [];
  // Battery as its Norton equivalent: V/Rint pushed into +, with Rint across it.
  const gInt = 1 / battery.rInternal;
  elems.push({ kind: 'I', a: plusNode, b: -1, i: battery.volts * gInt });
  elems.push({ kind: 'G', a: plusNode, b: -1, g: gInt });

  for (const p of components) {
    const [a, b] = legNodes.get(p.id)!;
    if (a === b || burnt.has(p.id)) continue;
    if (p.kind === 'resistor') elems.push({ kind: 'G', a, b, g: 1 / (p.ohms ?? 1) });
    else if (p.kind === 'ldr') elems.push({ kind: 'G', a, b, g: 1 / ldrOhms(p) });
    else if (p.kind === 'lamp') elems.push({ kind: 'T', a, b, lamp: LAMP });
    else if (p.kind === 'diode') elems.push({ kind: 'D', a, b, is: DIODE.is, nvt: DIODE.nvt });
    else if (p.kind === 'zener') elems.push({ kind: 'D', a, b, is: ZENER.is, nvt: ZENER.nvt, bz: ZENER.bz });
    else if ((p.kind === 'switch' || p.kind === 'button') && p.closed) elems.push({ kind: 'G', a, b, g: 1 / SWITCH_OHMS });
    else if (p.kind === 'inductor' || p.kind === 'motor') {
      // Its current just cut off: for a moment the coil pushes it on (leg 0 → through it → leg 1), a stray megohm across.
      const st = p.kind === 'inductor' ? caps?.get(p.id) : undefined;
      if (kick?.id === p.id) elems.push({ kind: 'I', a: b, b: a, i: kick.amps }, { kind: 'G', a, b, g: 1e-6 });
      else if (st) elems.push({ kind: 'G', a, b, g: st.g }, { kind: 'I', a, b, i: st.j ?? 0 });
      else elems.push({ kind: 'G', a, b, g: 1 / (p.kind === 'motor' ? MOTOR.ohms : INDUCTOR.ohms) });
    }
    else if (p.kind === 'capacitor') {
      const st = caps?.get(p.id);
      if (st) elems.push({ kind: 'G', a, b, g: st.g }, { kind: 'I', a, b, i: st.g * st.v + (st.j ?? 0) });
    }
  }

  for (const p of relayParts) {
    const n = relayNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    if (kick?.id === p.id) {
      // The coil as a current source (pin 1 → through the coil → pin 2), with a stray megohm across it.
      if (n[0] !== n[1]) elems.push({ kind: 'I', a: n[1], b: n[0], i: kick.amps }, { kind: 'G', a: n[0], b: n[1], g: 1e-6 });
    } else if (n[0] !== n[1]) elems.push({ kind: 'G', a: n[0], b: n[1], g: 1 / RELAY.coilOhms });
    if (relays.get(p.id) && n[2] !== n[3]) elems.push({ kind: 'G', a: n[2], b: n[3], g: 1 / SWITCH_OHMS });
  }

  for (const p of xfParts) {
    const n = xfNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    const [p1, p2, s1, s2] = n;
    const st = caps?.get(p.id);
    if (!st) {
      // DC: two separate windings of copper.
      if (p1 !== p2) elems.push({ kind: 'G', a: p1, b: p2, g: 1 / TRANSFORMER.r1 });
      if (s1 !== s2) elems.push({ kind: 'G', a: s1, b: s2, g: 1 / secondaryOhms(p) });
      continue;
    }
    // AC: an ideal transformer with both windings' copper referred to the primary (i₁ = g·(v₁ − v₂/n),
    // i₂ = −i₁/n), and the magnetising inductance across the primary.
    const turns = p.turns ?? 1;
    const g = 1 / (TRANSFORMER.r1 + secondaryOhms(p) / turns ** 2);
    elems.push(
      { kind: 'G', a: p1, b: p2, g },
      { kind: 'K', a: p2, b: p1, cp: s1, cn: s2, gm: g / turns, i0: 0 },
      { kind: 'G', a: s1, b: s2, g: g / turns ** 2 },
      { kind: 'K', a: s2, b: s1, cp: p1, cn: p2, gm: g / turns, i0: 0 },
      { kind: 'G', a: p1, b: p2, g: st.g },
      { kind: 'I', a: p1, b: p2, i: st.j ?? 0 },
    );
  }

  for (const p of potParts) {
    const n = potNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    const [r1, r2] = potHalves(p);
    if (n[0] !== n[1]) elems.push({ kind: 'G', a: n[0], b: n[1], g: 1 / r1 });
    if (n[1] !== n[2]) elems.push({ kind: 'G', a: n[1], b: n[2], g: 1 / r2 });
  }

  for (const p of regParts) {
    const n = regNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    const m = REG_MODELS[p.model ?? 'LM7805'];
    // Its own supply current: the LM7805's flows to GND; the LM317's 50 µA flows out of ADJ.
    if ((p.model ?? 'LM7805') === 'LM7805') {
      if (n.input !== n.ref) elems.push({ kind: 'G', a: n.input, b: n.ref, g: 1 / REG.quiescentOhms });
    } else elems.push({ kind: 'I', a: n.ref, b: n.input, i: REG.adjA });
    if (n.input === n.output) continue;
    const mode = regModes?.get(p.id) ?? 'reg';
    // The pass transistor: current from IN to OUT, steered to hold OUT where it belongs.
    if (mode === 'reg') elems.push({ kind: 'K', a: n.input, b: n.output, cp: n.ref, cn: n.output, gm: REG.gm, i0: REG.gm * m.vref });
    else if (mode === 'drop') elems.push({ kind: 'K', a: n.input, b: n.output, cp: n.input, cn: n.output, gm: REG.gm, i0: -REG.gm * m.dropout });
    else if (mode === 'limit') elems.push({ kind: 'I', a: n.output, b: n.input, i: REG.maxA });
  }

  for (const p of spdtParts) {
    const n = spdtNodes.get(p.id);
    if (!n) continue;
    const to = p.closed ? n[2] : n[0];
    if (to !== n[1]) elems.push({ kind: 'G', a: n[1], b: to, g: 1 / SWITCH_OHMS });
  }

  for (const p of npnParts) {
    const n = npnNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    elems.push({ kind: 'Q', e: n[0], b: n[1], c: n[2], is: NPN.is, bf: NPN.bf, br: NPN.br, nvt: NPN.nvt, pnp: p.kind === 'pnp' });
  }

  // The gates' remembered charge: kept apart, so it does not count as a connection (see `floating`).
  const holds: Elem[] = [];
  for (const p of fetParts) {
    const n = fetNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    const m = fetSpec(p);
    const pch = m.channel === 'p';
    if (n.d !== n.s) elems.push({ kind: 'M', d: n.d, g: n.g, s: n.s, p: pch, vth: m.vth, k: m.k, lambda: m.lambda });
    if (m.jfet) {
      // The gate is a diode junction to the channel: forward it conducts, reversed it only pinches.
      if (n.g !== n.s) elems.push({ kind: 'D', a: n.g, b: n.s, ...JFET_GATE });
      if (n.g !== n.d) elems.push({ kind: 'D', a: n.g, b: n.d, ...JFET_GATE });
    } else {
      // The body diode, from source to drain (N-channel; the other way for P).
      if (n.d !== n.s) elems.push(pch ? { kind: 'D', a: n.d, b: n.s, ...BODY_DIODE } : { kind: 'D', a: n.s, b: n.d, ...BODY_DIODE });
      if (n.g !== n.s) holds.push({ kind: 'G', a: n.g, b: n.s, g: GATE_HOLD_S }, { kind: 'I', a: n.g, b: n.s, i: GATE_HOLD_S * (p.gateV ?? 0) });
    }
  }

  for (const p of timerParts) {
    const n = timerNodes.get(p.id);
    if (!n || burnt.has(p.id)) continue;
    const [gnd, , out, , ctrl, , dis, vcc, inner] = n;
    elems.push(
      { kind: 'G', a: vcc, b: gnd, g: 1 / TIMER.supplyOhms },
      { kind: 'G', a: vcc, b: ctrl, g: 1 / TIMER.dividerOhms },
      { kind: 'G', a: ctrl, b: inner, g: 1 / TIMER.dividerOhms },
      { kind: 'G', a: inner, b: gnd, g: 1 / TIMER.dividerOhms },
    );
    const st = timerState(p);
    if (st === 'high') {
      // VCC − 1.7 V behind 10 Ω: a conductance from VCC, less the 1.7 V drop as a current back.
      const g = 1 / TIMER.outOhms;
      elems.push({ kind: 'G', a: vcc, b: out, g }, { kind: 'I', a: vcc, b: out, i: TIMER.outDropV * g });
    } else if (st === 'low') {
      elems.push({ kind: 'G', a: out, b: gnd, g: 1 / TIMER.outOhms }, { kind: 'G', a: dis, b: gnd, g: 1 / TIMER.disOhms });
    }
  }

  for (const ch of channels) {
    const [a, b] = chanNodes.get(ch.id)!;
    if (a === b || burnt.has(ch.part.id)) continue;
    elems.push({ kind: 'D', a, b, is: LED_COLORS[ch.color].is, nvt: LED_MODEL.nvt });
  }

  if (probeNodes && load && probeNodes[0] !== probeNodes[1]) {
    const [a, b] = probeNodes;
    if ('g' in load) {
      elems.push({ kind: 'G', a, b, g: load.g });
      if (load.i) elems.push({ kind: 'I', a, b, i: load.i });
    } else elems.push({ kind: 'I', a, b, i: load.i });
  }

  if (mcu && uNodes) mcuElems(mcu, uNodes, elems);

  // Which nodes something connects to − (or +, which the battery joins to it): a gate outside them floats.
  const grounded = connectedToGround(index.size, elems);
  // A microcontroller's pin is held when something joins it to the board's own GND.
  const heldByMcu = uNodes ? connectedToGround(index.size, elems, uNodes.gnd) : [];
  if (mcu && uNodes) holds.push(...mcuClamps(mcu, uNodes));
  elems.push(...holds);
  const start = guess ? Float64Array.from([...index.keys()], (net) => guess.get(net) ?? 0) : undefined;
  const sol = solveDC(index.size, elems, start);
  const volts = (node: number): number => nodeVoltage(sol.v, node);

  const netVolts = new Map<string, number>();
  netVolts.set(ground, 0);
  for (const [net, i] of index) netVolts.set(net, sol.v[i]);

  const current = new Map<string, number>();
  const led = new Map<string, LedState>();
  const resistorPower = new Map<string, number>();
  const hotResistors = new Set<string>();
  const diodes = new Map<string, { i: number; v: number; power: number }>();
  const lamps = new Map<string, { i: number; v: number; power: number }>();
  const capVolts = new Map<string, number>();

  for (const p of components) {
    const [a, b] = legNodes.get(p.id)!;
    const vab = volts(a) - volts(b);
    const isBurnt = burnt.has(p.id);
    if (p.kind === 'resistor') {
      const i = a === b || isBurnt ? 0 : vab / (p.ohms ?? 1);
      const power = i * i * (p.ohms ?? 1);
      current.set(p.id, i);
      resistorPower.set(p.id, power);
      if (power > RESISTOR_MAX_W) hotResistors.add(p.id);
    } else if (p.kind === 'ldr') {
      const r = ldrOhms(p);
      const i = a === b || isBurnt ? 0 : vab / r;
      current.set(p.id, i);
      resistorPower.set(p.id, i * i * r);
      if (i * i * r > RESISTOR_MAX_W) hotResistors.add(p.id);
    } else if (p.kind === 'lamp') {
      const i = a === b || isBurnt ? 0 : lampCurrent(vab, LAMP).i;
      current.set(p.id, i);
      lamps.set(p.id, { i, v: vab, power: Math.abs(i * vab) });
    } else if (p.kind === 'switch' || p.kind === 'button') {
      current.set(p.id, p.closed && a !== b ? vab / SWITCH_OHMS : 0);
    } else if (p.kind === 'inductor' || p.kind === 'motor') {
      const st = p.kind === 'inductor' ? caps?.get(p.id) : undefined;
      current.set(p.id, a === b || isBurnt ? 0 : kick?.id === p.id ? kick.amps : st ? st.g * vab - (st.j ?? 0) : vab / (p.kind === 'motor' ? MOTOR.ohms : INDUCTOR.ohms));
    } else if (p.kind === 'diode' || p.kind === 'zener') {
      const m = p.kind === 'zener' ? ZENER : DIODE;
      const i = a === b || isBurnt ? 0 : diodeCurrent(vab, m.is, m.nvt, p.kind === 'zener' ? ZENER.bz : undefined);
      current.set(p.id, i);
      diodes.set(p.id, { i, v: vab, power: Math.abs(i * vab) });
    } else if (p.kind === 'capacitor') {
      const st = caps?.get(p.id);
      const v = a === b || isBurnt ? 0 : vab;
      capVolts.set(p.id, v);
      current.set(p.id, st && !isBurnt && a !== b ? st.g * (vab - st.v) - (st.j ?? 0) : 0);
    }
  }

  for (const ch of channels) {
    const [a, b] = chanNodes.get(ch.id)!;
    const vab = volts(a) - volts(b);
    const isBurnt = burnt.has(ch.part.id);
    const i = isBurnt || a === b ? 0 : diodeCurrent(vab, LED_COLORS[ch.color].is, LED_MODEL.nvt);
    current.set(ch.id, i);
    led.set(ch.id, ledState(i, vab, isBurnt, a === b));
  }

  for (const p of relayParts) {
    const n = relayNodes.get(p.id);
    if (!n) continue;
    const off = burnt.has(p.id);
    current.set(`${p.id}:coil`, off || n[0] === n[1] ? 0 : (volts(n[0]) - volts(n[1])) / RELAY.coilOhms);
    // The part's own id carries the contact current, COM → NO.
    current.set(p.id, !off && relays.get(p.id) && n[2] !== n[3] ? (volts(n[2]) - volts(n[3])) / SWITCH_OHMS : 0);
  }

  // A pot's id carries the current from pin 1 into the wiper; "<id>:b" from the wiper to pin 3. Its power is both halves'.
  for (const p of potParts) {
    const n = potNodes.get(p.id);
    if (!n) continue;
    const off = burnt.has(p.id);
    const [r1, r2] = potHalves(p);
    const i1 = off || n[0] === n[1] ? 0 : (volts(n[0]) - volts(n[1])) / r1;
    const i2 = off || n[1] === n[2] ? 0 : (volts(n[1]) - volts(n[2])) / r2;
    current.set(p.id, i1);
    current.set(`${p.id}:b`, i2);
    const power = i1 * i1 * r1 + i2 * i2 * r2;
    resistorPower.set(p.id, power);
    if (power > RESISTOR_MAX_W) hotResistors.add(p.id);
  }

  // A transformer's id carries the current into P1 (and out of P2), "<id>:s" into S1, "<id>:m" its
  // magnetising part.
  for (const p of xfParts) {
    const n = xfNodes.get(p.id);
    if (!n || burnt.has(p.id)) {
      current.set(p.id, 0);
      current.set(`${p.id}:s`, 0);
      continue;
    }
    const v1 = volts(n[0]) - volts(n[1]);
    const v2 = volts(n[2]) - volts(n[3]);
    const st = caps?.get(p.id);
    if (!st) {
      current.set(p.id, v1 / TRANSFORMER.r1);
      current.set(`${p.id}:s`, v2 / secondaryOhms(p));
      continue;
    }
    const turns = p.turns ?? 1;
    const g = 1 / (TRANSFORMER.r1 + secondaryOhms(p) / turns ** 2);
    const i1 = g * (v1 - v2 / turns);
    const im = st.g * v1 - (st.j ?? 0);
    current.set(p.id, i1 + im);
    current.set(`${p.id}:s`, -i1 / turns);
    current.set(`${p.id}:m`, im);
  }

  for (const p of spdtParts) {
    // Current from COM into whichever throw it touches.
    const n = spdtNodes.get(p.id);
    const to = n && (p.closed ? n[2] : n[0]);
    current.set(p.id, n && to !== undefined && to !== n[1] ? (volts(n[1]) - volts(to)) / SWITCH_OHMS : 0);
  }

  const transistors = new Map<string, TransistorState>();
  for (const p of npnParts) {
    const n = npnNodes.get(p.id);
    if (!n) continue;
    // A PNP's voltages are mirrored (emitter–base, emitter–collector) so it reads like an NPN.
    const s = p.kind === 'pnp' ? -1 : 1;
    const [ve, vb, vc] = n.map(volts);
    const vbe = s * (vb - ve);
    const vce = s * (vc - ve);
    if (burnt.has(p.id)) {
      transistors.set(p.id, { ic: 0, ib: 0, vce, vbe, power: 0, region: 'burnt' });
    } else {
      const { ic, ib } = bjtCurrents(vbe, s * (vb - vc), NPN);
      const region = ib < 1e-6 ? 'off' : ic < 0 || vce < -0.05 ? 'reversed' : vce < 0.3 ? 'saturated' : 'active';
      transistors.set(p.id, { ic, ib, vce, vbe, power: Math.abs(ic * vce + ib * vbe), region });
    }
    current.set(p.id, transistors.get(p.id)!.ic);
    current.set(`${p.id}:b`, transistors.get(p.id)!.ib);
  }

  const fets = new Map<string, FetState>();
  for (const p of fetParts) {
    const n = fetNodes.get(p.id);
    if (!n) continue;
    const m = fetSpec(p);
    const sg = m.channel === 'p' ? -1 : 1;
    const gateV = volts(n.g) - volts(n.s);
    const vgs = sg * gateV;
    const vds = sg * (volts(n.d) - volts(n.s));
    const floating = !m.jfet && n.g >= 0 && !grounded[n.g];
    if (burnt.has(p.id)) {
      fets.set(p.id, { id: 0, vgs, vds, power: 0, region: 'burnt', rds: Infinity, gateV, floating });
      current.set(p.id, 0);
      current.set(`${p.id}:g`, 0);
      continue;
    }
    const channel = n.d === n.s ? 0 : fetCurrent(vgs, vds, m).id;
    // The body diode (MOSFET) or the gate junctions (JFET) add their share.
    let body = 0;
    let ig = 0;
    if (m.jfet) {
      const igs = diodeCurrent(vgs, JFET_GATE.is, JFET_GATE.nvt);
      const igd = diodeCurrent(vgs - vds, JFET_GATE.is, JFET_GATE.nvt);
      ig = igs + igd;
      body = -igd;
    } else if (n.d !== n.s) body = -diodeCurrent(-vds, BODY_DIODE.is, BODY_DIODE.nvt);
    const id = channel + body;
    const on = vgs > m.vth;
    const region: FetState['region'] = id < -1e-6 && vds < 0 ? 'reversed' : !on ? 'off' : vds < vgs - m.vth ? 'ohmic' : 'saturation';
    const rds = on && Math.abs(id) > 1e-9 ? Math.abs(vds / id) : Infinity;
    fets.set(p.id, { id, vgs, vds, power: Math.abs(id * vds), region, rds, gateV, floating });
    current.set(p.id, sg * id);
    current.set(`${p.id}:g`, sg * ig);
  }

  // A 555's id carries its output current, out of pin 3 (negative: sinking).
  for (const p of timerParts) {
    const n = timerNodes.get(p.id);
    if (!n) continue;
    const st = timerState(p);
    const [gnd, , out, , , , , vcc] = n.map(volts);
    current.set(p.id, burnt.has(p.id) ? 0 : st === 'high' ? (vcc - out - TIMER.outDropV) / TIMER.outOhms : st === 'low' ? -(out - gnd) / TIMER.outOhms : 0);
  }

  const regs = new Map<string, RegState>();
  for (const p of regParts) {
    const n = regNodes.get(p.id);
    if (!n) continue;
    const m = REG_MODELS[p.model ?? 'LM7805'];
    const mode = burnt.has(p.id) ? 'off' : (regModes?.get(p.id) ?? 'reg');
    const [vi, vr, vo] = [volts(n.input), volts(n.ref), volts(n.output)];
    const i = n.input === n.output ? 0 : mode === 'reg' ? REG.gm * (vr + m.vref - vo) : mode === 'drop' ? REG.gm * (vi - m.dropout - vo) : mode === 'limit' ? REG.maxA : 0;
    const power = Math.max(0, i * (vi - vo));
    regs.set(p.id, { mode, i, power, headroom: vi - vo, hot: power > regHotW(p) });
    current.set(p.id, i);
  }

  let mcuState: McuState | undefined;
  if (mcu && uNodes) {
    mcuState = readMcu(mcu, uNodes, volts, heldByMcu);
    for (const [name, p] of Object.entries(mcuState.pins)) current.set(`${MCU_ID}:${name}`, p.i);
  }

  const batteryCurrent = (battery.volts - volts(plusNode)) * gInt;

  return {
    converged: sol.converged,
    netlist,
    netVolts,
    current,
    led,
    resistorPower,
    hotResistors,
    batteryCurrent,
    short: batteryCurrent > SHORT_A,
    newlyBurnt: [],
    relays: new Map(relays),
    timers: new Map(timerParts.map((p) => [p.id, timerState(p)])),
    transistors,
    fets,
    meter: null,
    diodes,
    lamps,
    regs,
    caps: capVolts,
    ...(mcuState ? { mcu: mcuState } : {}),
    kicks: new Map(),
    scope: null,
    probeDiff: probeNodes ? volts(probeNodes[0]) - volts(probeNodes[1]) : 0,
  };
}

/**
 * For every node, whether a path of parts joins it to ground (node −1, or another `root`): conductances, diodes, lamps,
 * transistors and FET channels count, current sources do not (nor does a FET's gate).
 */
function connectedToGround(n: number, elems: readonly Elem[], root = -1): boolean[] {
  const parent = Array.from({ length: n + 1 }, (_, i) => i);
  // Node −1 is slot n.
  const slot = (k: number): number => (k < 0 ? n : k);
  const find = (k: number): number => {
    while (parent[k] !== k) k = parent[k] = parent[parent[k]];
    return k;
  };
  const join = (a: number, b: number): void => {
    parent[find(slot(a))] = find(slot(b));
  };
  for (const e of elems) {
    if (e.kind === 'G' || e.kind === 'D' || e.kind === 'T' || e.kind === 'K') join(e.a, e.b);
    else if (e.kind === 'Q') {
      join(e.b, e.e);
      join(e.c, e.e);
    } else if (e.kind === 'M') join(e.d, e.s);
  }
  const g = find(slot(root));
  return Array.from({ length: n }, (_, k) => find(k) === g);
}

function ledState(i: number, vd: number, burnt: boolean, shorted: boolean): LedState {
  if (burnt) return 'burnt';
  if (shorted) return 'shorted';
  if (i > LED_MODEL.maxA) return 'hot';
  if (i >= LED_MODEL.litA) return 'lit';
  if (i >= LED_MODEL.dimA) return 'dim';
  if (vd < -1) return 'reversed';
  return 'off';
}

/** One point of a V-A curve: volts across the probes (red − black), amps into the red probe. */
export interface TracePoint {
  v: number;
  i: number;
}

/** Steps of one curve-tracer sweep. */
export const TRACE_STEPS = 96;

/**
 * A curve tracer on the probes: its source sweeps from −2·vmax to +2·vmax behind a series resistor
 * of vmax/imax, so every point of the screen (±vmax, ±imax) can be reached. At each step it reads
 * the voltage between the probes and the current it pushes into red. The sweep is a quick pulse:
 * nothing burns, and capacitors are left out (open). An AC source counts as switched off.
 */
export function traceCurve(circuit: Circuit, red: HoleId, black: HoleId, vmax: number, imax: number): TracePoint[] {
  const c: Circuit = circuit.battery.ac ? { ...circuit, battery: { ...circuit.battery, volts: 0, ac: undefined } } : circuit;
  const burnt = new Set(c.parts.filter((p) => p.burnt).map((p) => p.id));
  const relays = new Map(c.parts.filter((p) => p.kind === 'relay').map((p) => [p.id, Boolean(p.closed) && !p.burnt]));
  const rs = vmax / imax;
  const out: TracePoint[] = [];
  let guess: ReadonlyMap<string, number> | undefined;
  for (let k = 0; k <= TRACE_STEPS; k++) {
    const vs = -2 * vmax + (4 * vmax * k) / TRACE_STEPS;
    const modes = new Map<string, RegMode>(c.parts.filter((p) => p.kind === 'reg').map((p) => [p.id, 'reg']));
    let r = solveOnce(c, burnt, { red, black }, { g: 1 / rs, i: vs / rs }, relays, undefined, undefined, guess, undefined, modes);
    for (let pass = 0; pass < 8 && nextRegModes(c, r, modes); pass++) r = solveOnce(c, burnt, { red, black }, { g: 1 / rs, i: vs / rs }, relays, undefined, undefined, r.netVolts, undefined, modes);
    guess = r.netVolts;
    out.push({ v: r.probeDiff, i: (vs - r.probeDiff) / rs });
  }
  return out;
}
