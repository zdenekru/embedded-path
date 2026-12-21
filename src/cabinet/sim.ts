/**
 * The cabinet's simulation, on the level of switches: which terminals are joined (wires, terminal
 * blocks, closed contacts), which of L1 L2 L3 N PE (and a 24 V DC signal) each net carries, and
 * what that does to coils, lights, breakers and the loads outside. Plus the panel builder's checks
 * on every wire.
 */

import { t } from '../i18n';
import { COLOR, PARTS, clampRange, isBreaker, isCoil, isLamp, size, sizeFor, type WireColor } from './parts';
import { devName, splitKey, type CabinetState, type Device, type Src } from './model';

export interface UnionFind {
  f(k: string): string;
  u(a: string, b: string): void;
}

function unionFind(): UnionFind {
  const p = new Map<string, string>();
  const f = (k: string): string => {
    if (!p.has(k)) p.set(k, k);
    let r = k;
    while (p.get(r) !== r) r = p.get(r)!;
    let c = k;
    while (p.get(c) !== r) {
      const n = p.get(c)!;
      p.set(c, r);
      c = n;
    }
    return r;
  };
  return { f, u: (a, b) => void p.set(f(a), f(b)) };
}

/**
 * Terminal pairs a part joins. 'prot' closes every contact and opens every breaker: what is left
 * joined to a breaker's output is what that breaker protects.
 */
function links(d: Device, mode: 'state' | 'prot'): [string, string][] {
  const st = d.st;
  const all = mode === 'prot';
  switch (d.type) {
    case 'term':
    case 'termN':
    case 'termPE':
      return [['t', 'b']];
    case 'mcb3':
      return !all && st.on ? [['1', '2'], ['3', '4'], ['5', '6']] : [];
    case 'mcb1':
    case 'mcb1c':
      return !all && st.on ? [['1', '2']] : [];
    case 'km':
      if (all) return [['1', '2'], ['3', '4'], ['5', '6'], ['13', '14'], ['21', '22']];
      return st.coil ? [['1', '2'], ['3', '4'], ['5', '6'], ['13', '14']] : [['21', '22']];
    case 'relay':
    case 'relay24':
      return all ? [['11', '12'], ['11', '14']] : st.coil ? [['11', '14']] : [['11', '12']];
    case 'sel':
      return all || st.on ? [['13', '14']] : [];
    case 'start':
      return all || st.pressed ? [['13', '14']] : [];
    case 'stop':
      return all || !st.pressed ? [['11', '12']] : [];
    default:
      return [];
  }
}

export function nets(st: CabinetState, mode: 'state' | 'prot' = 'state'): UnionFind {
  const uf = unionFind();
  for (const d of st.devs) for (const [a, b] of links(d, mode)) uf.u(`${d.id}.${a}`, `${d.id}.${b}`);
  for (const w of st.wires) uf.u(w.a, w.b);
  // A float switch outside is a contact between its two terminals: closed while the water is up.
  for (const l of st.setup.loads) if (l.kind === 'float' && (mode === 'prot' || (l.input && st.inputs[l.input]))) uf.u(l.pins[0], l.pins[1]);
  return uf;
}

type Sources = Map<string, Set<Src>>;
const AC: Src[] = ['L1', 'L2', 'L3', 'N', 'PE'];
const PH: Src[] = ['L1', 'L2', 'L3'];

/** Which potentials each net carries. The feed needs the isolator on; signals from outside come on their own. */
function sources(st: CabinetState, uf: UnionFind, always = false): Sources {
  const m: Sources = new Map();
  for (const d of st.devs) {
    if (!d.src) continue;
    if (!always) {
      if (AC.includes(d.src) && (!st.feed || st.fuse)) continue;
      if (!AC.includes(d.src) && st.dcFault) continue;
      if (d.gate && !st.inputs[d.gate]) continue;
    }
    const r = uf.f(`${d.id}.t`);
    if (!m.has(r)) m.set(r, new Set());
    m.get(r)!.add(d.src);
  }
  // A 24 V power supply gives +24 V and 0 V while 230 V reaches its L and N.
  const add = (k: string, s: Src): void => {
    const r = uf.f(k);
    if (!m.has(r)) m.set(r, new Set());
    m.get(r)!.add(s);
  };
  for (const d of st.devs) {
    if (d.type !== 'psu') continue;
    if (!always && (st.dcFault || d.st.burnt)) continue;
    if (!always) {
      const x = volts(m, uf, `${d.id}.L`, `${d.id}.N`);
      if (x.dc || x.v < 150 || x.v > 300) continue;
    }
    add(`${d.id}.+`, 'P24');
    add(`${d.id}.-`, 'M0');
  }
  return m;
}

/** Two things that must never meet: two phases, a phase and N/PE/0 V, +24 V and anything else. */
function isShort(s: Set<Src>): boolean {
  const hot = [...PH, 'P24' as Src].filter((p) => s.has(p));
  return hot.length > 1 || (hot.length === 1 && (s.has('N') || s.has('PE') || s.has('M0')));
}

function potential(srcs: Sources, uf: UnionFind, key: string): Src | null {
  const s = srcs.get(uf.f(key));
  if (!s) return null;
  return PH.find((p) => s.has(p)) ?? (s.has('P24') ? 'P24' : s.has('M0') ? 'M0' : s.has('N') ? 'N' : s.has('PE') ? 'PE' : null);
}

/** Voltage between two terminals: 400 phase to phase, 230 phase to N, PE or the DC side, 24 V DC. */
export function volts(srcs: Sources, uf: UnionFind, a: string, b: string): { v: number; dc: boolean } {
  const pa = potential(srcs, uf, a);
  const pb = potential(srcs, uf, b);
  if (!pa || !pb || pa === pb) return { v: 0, dc: false };
  const phA = PH.includes(pa);
  const phB = PH.includes(pb);
  if (phA && phB) return { v: 400, dc: false };
  if (phA || phB) return { v: 230, dc: false };
  const dc = new Set([pa, pb]);
  if (dc.has('P24') && (dc.has('M0') || dc.has('PE') || dc.has('N'))) return { v: 24, dc: true };
  return { v: 0, dc: false };
}

export interface SimResult {
  /** What happened: trips, burns (already translated). */
  events: string[];
  uf: UnionFind;
  /** Net roots that carry a phase or +24 V. */
  live: Set<string>;
}

/** Whether a coil pulls in at this voltage, and whether it burns. */
function coilAt(d: Device, x: { v: number; dc: boolean }): { on: boolean; burn: boolean } {
  if (d.type === 'relay24') return { on: x.dc && x.v > 18 && x.v < 30, burn: !x.dc && x.v > 100 };
  return { on: !x.dc && x.v > 150 && x.v < 300, burn: x.v > 300 };
}

/** Settles the circuit: trips breakers on a short, pulls coils in one at a time, lights lamps, runs the loads. */
export function simulate(st: CabinetState): SimResult {
  const events: string[] = [];
  // A 24 V supply in hiccup mode: it comes back by itself once the short is gone.
  const dcWas = st.dcFault;
  st.dcFault = false;
  let uf = nets(st);
  let srcs = sources(st, uf);
  for (let iter = 0; iter < 60; iter++) {
    uf = nets(st);
    srcs = sources(st, uf);
    const short = [...srcs.values()].find(isShort);
    if (short) {
      if (!PH.some((p) => short.has(p))) {
        st.dcFault = true;
        if (!dcWas) events.push(t('The 24 V power supply shut off: short circuit on its output', 'Zdroj 24 V se vypnul: zkrat na výstupu'));
        continue;
      }
      // The smallest closed breaker that clears the short trips; with none, the feed fuse blows.
      const cands = st.devs.filter((b) => isBreaker(b.type) && b.st.on).sort((a, b) => (PARTS[a.type].rating ?? 0) - (PARTS[b.type].rating ?? 0));
      let cleared = false;
      for (const b of cands) {
        b.st.on = false;
        if (![...sources(st, nets(st)).values()].some(isShort)) {
          b.st.tripped = true;
          events.push(t(`${b.name} tripped: short circuit`, `${b.name} vypadl: zkrat`));
          cleared = true;
          break;
        }
        b.st.on = true;
      }
      if (!cleared) {
        st.fuse = true;
        events.push(t(`The ${st.setup.fuseA} A feed fuse blew: a short circuit before any breaker`, `Pojistka ${st.setup.fuseA} A před rozvaděčem se přepálila: zkrat ještě před jističem`));
      }
      continue;
    }
    // One coil at a time, in the order the parts went on: two coils that lock each other out
    // settle the way a real race does, instead of chattering.
    let changed = false;
    for (const d of st.devs) {
      if (!isCoil(d.type)) continue;
      const x = volts(srcs, uf, `${d.id}.A1`, `${d.id}.A2`);
      const c = coilAt(d, x);
      if (c.burn && !d.st.burnt) {
        d.st.burnt = true;
        events.push(d.type === 'relay24'
          ? t(`${d.name}: a 24 V coil on ${x.v} V burnt out`, `${d.name}: cívka na 24 V dostala ${x.v} V a shořela`)
          : t(`${d.name}: a 230 V coil on 400 V burnt out`, `${d.name}: cívka na 230 V dostala 400 V a shořela`));
      }
      const on = !d.st.burnt && c.on;
      if (on !== Boolean(d.st.coil)) {
        d.st.coil = on;
        changed = true;
        break;
      }
    }
    if (!changed) break;
    if (iter === 59) events.push(t('The relays keep chattering', 'Relé pořád cvakají sem a tam'));
  }
  for (const d of st.devs) {
    if (d.type !== 'psu') continue;
    const x = volts(srcs, uf, `${d.id}.L`, `${d.id}.N`);
    if (x.v > 300 && !d.st.burnt) {
      d.st.burnt = true;
      events.push(t(`${d.name}: a 230 V power supply on 400 V burnt out`, `${d.name}: zdroj na 230 V dostal 400 V a shořel`));
    }
    d.st.lit = !d.st.burnt && !st.dcFault && !x.dc && x.v > 150 && x.v < 300;
  }
  for (const d of st.devs) {
    if (!isLamp(d.type)) continue;
    const x = volts(srcs, uf, `${d.id}.X1`, `${d.id}.X2`);
    if (x.v > 300 && !d.st.burnt) {
      d.st.burnt = true;
      events.push(t(`${d.name}: a 230 V light on 400 V burnt out`, `${d.name}: signálka na 230 V dostala 400 V a shořela`));
    }
    d.st.lit = !d.st.burnt && !x.dc && x.v > 150 && x.v < 300;
  }
  for (const l of st.setup.loads) {
    if (l.kind === 'float') continue;
    if (l.kind === 'heater3') {
      const phases = new Set(l.pins.map((k) => potential(srcs, uf, k)).filter((p): p is Src => p !== null && PH.includes(p)));
      st.out[l.id] = phases.size === 3 ? 'on' : phases.size === 2 ? 'part' : 'off';
    } else {
      const x = volts(srcs, uf, l.pins[0], l.pins[1]);
      st.out[l.id] = !x.dc && x.v > 150 && x.v < 300 ? 'on' : 'off';
    }
  }
  const live = new Set([...srcs.entries()].filter(([, s]) => PH.some((p) => s.has(p)) || s.has('P24')).map(([r]) => r));
  return { events, uf, live };
}

/* ------------------------------------------------------------------ wire checks */

export type WireKind = 'PE' | 'N' | 'dc' | 'feed' | 'power' | 'control' | 'open';

export interface WireCheck {
  kind: WireKind;
  /** What protects it, e.g. "Q1 C16". */
  prot: string | null;
  color: WireColor | null;
  /** Least cross-section, mm². */
  need: number;
  ok: boolean;
  problems: string[];
  /** Shares a clamp with another wire: a twin ferrule. */
  twin: boolean;
}

export function kindName(k: WireKind): string {
  switch (k) {
    case 'PE': return t('protective earth', 'ochranný vodič');
    case 'N': return t('neutral', 'střední vodič');
    case 'dc': return t('DC control circuit (24 V)', 'ovládací obvod DC (24 V)');
    case 'feed': return t('power, before any breaker', 'silový, ještě před jističem');
    case 'power': return t('power circuit', 'silový obvod');
    case 'control': return t('AC control circuit', 'ovládací obvod AC');
    case 'open': return t('not connected yet', 'zatím nepřipojený');
  }
}

/** A terminal of a power circuit: a power breaker, a contactor's main contact, a load's output terminal. */
function powerTerm(d: Device | undefined, term: string): boolean {
  if (!d) return false;
  if (d.type === 'mcb3' || d.type === 'mcb1c') return true;
  if (d.type === 'km') return ['1', '2', '3', '4', '5', '6'].includes(term);
  return Boolean(d.fixed && d.power);
}

/** What every wire is, what protects it, and whether its colour and size are right. */
export function wireChecks(st: CabinetState): Record<string, WireCheck> {
  const uf = nets(st, 'prot');
  const srcs = sources(st, uf, true);
  const byId = new Map(st.devs.map((d) => [d.id, d]));
  const outs = new Map<string, Device[]>();
  for (const b of st.devs) {
    if (!isBreaker(b.type)) continue;
    for (const term of PARTS[b.type].bot) {
      const r = uf.f(`${b.id}.${term}`);
      outs.set(r, [...(outs.get(r) ?? []), b]);
    }
  }
  const perTerm: Record<string, number> = {};
  for (const w of st.wires) for (const k of [w.a, w.b]) perTerm[k] = (perTerm[k] ?? 0) + 1;
  const res: Record<string, WireCheck> = {};
  const peWires: string[] = [];
  let powerNeed = 1;
  for (const w of st.wires) {
    const r = uf.f(w.a);
    const s = srcs.get(r) ?? new Set<Src>();
    const bs = outs.get(r) ?? [];
    const ends = [w.a, w.b].map((k) => {
      const [id, term] = splitKey(k);
      return { d: byId.get(id), term };
    });
    let kind: WireKind = 'open';
    let prot: string | null = null;
    let color: WireColor | null = null;
    let need = 0;
    if (s.has('PE')) {
      kind = 'PE';
      color = 'gy';
      peWires.push(w.id);
    } else if (s.has('N')) {
      kind = 'N';
      color = 'lblue';
      need = 0.75;
    } else if (s.has('P24') || s.has('M0')) {
      kind = 'dc';
      color = 'dblue';
      need = 0.5;
    } else if (PH.some((p) => s.has(p))) {
      kind = 'feed';
      prot = t(`feed fuse ${st.setup.fuseA} A gG`, `pojistka ${st.setup.fuseA} A gG před rozvaděčem`);
      color = 'black';
      need = sizeFor(st.setup.fuseA);
    } else if (bs.length) {
      const b = bs.reduce((a, c) => ((PARTS[c.type].rating ?? 0) < (PARTS[a.type].rating ?? 0) ? c : a));
      const p = PARTS[b.type];
      kind = ends.some((e) => powerTerm(e.d, e.term)) ? 'power' : 'control';
      prot = `${b.name} ${p.curve}${p.rating}`;
      color = kind === 'control' ? 'red' : 'black';
      need = Math.max(sizeFor(p.rating ?? 0), kind === 'control' ? 0.75 : 0);
      if (kind === 'power') powerNeed = Math.max(powerNeed, need);
    }
    res[w.id] = { kind, prot, color, need, ok: true, problems: [], twin: [w.a, w.b].some((k) => perTerm[k] > 1) };
    for (const e of ends) {
      if (!e.d) continue;
      const [lo, hi] = clampRange(e.d.type, e.term);
      if (w.cs < lo || w.cs > hi) res[w.id].problems.push(t(`${devName(e.d)} ${e.term} clamps ${lo}–${hi} mm² only`, `${devName(e.d)} ${e.term} svírá jen ${lo}–${hi} mm²`));
    }
  }
  // PE as thick as the power wires it guards (at least 1 mm²).
  for (const id of peWires) res[id].need = powerNeed;
  for (const w of st.wires) {
    const c = res[w.id];
    const pre: string[] = [];
    if (c.kind === 'open') pre.push(t('not connected to the feed, a signal or a breaker yet', 'zatím nevede k přívodu, signálu ani jističi'));
    else {
      if (c.color && w.color !== c.color) pre.push(t(`should be ${COLOR[c.color].name.toLowerCase()}: ${kindName(c.kind)}`, `má být ${COLOR[c.color].name.toLowerCase()}: ${kindName(c.kind)}`));
      if (w.cs < c.need) {
        pre.push(c.prot
          ? t(`${w.cs} mm² is too thin: ${c.prot} lets through more than its ${size(w.cs).amp} A; needs ${c.need} mm²`, `${w.cs} mm² je moc tenký: ${c.prot} pustí víc než jeho ${size(w.cs).amp} A; potřeba ${c.need} mm²`)
          : t(`${w.cs} mm² is too thin: needs ${c.need} mm²`, `${w.cs} mm² je moc tenký: potřeba ${c.need} mm²`));
      }
    }
    c.problems = [...pre, ...c.problems];
    c.ok = c.problems.length === 0;
  }
  return res;
}

/* ------------------------------------------------------------------ trying things out */

/** One thing done to a copy of the cabinet: press a button, lift the float, cut the power. */
export type Step = (st: CabinetState) => void;

/** Runs steps on a copy of the cabinet with the feed on and every breaker on; notes any fault. */
export function tryOut(base: CabinetState, steps: Step[]): { st: CabinetState; bad: boolean } {
  const st = structuredClone(base);
  st.feed = true;
  st.fuse = false;
  st.dcFault = false;
  st.inputs = {};
  for (const d of st.devs) d.st = isBreaker(d.type) ? { on: true } : {};
  let bad = Boolean(simulate(st).events.length);
  for (const step of steps) {
    step(st);
    if (simulate(st).events.length) bad = true;
  }
  return { st, bad: bad || st.fuse };
}

export const each = (f: (d: Device) => void): Step => (st) => st.devs.forEach(f);
export const press = (type: 'start' | 'stop', on: boolean): Step => each((d) => void (d.type === type && (d.st.pressed = on)));
export const selector = (name: string, on: boolean): Step => each((d) => void (d.type === 'sel' && d.name === name && (d.st.on = on)));
export const allSelectors = (on: boolean): Step => each((d) => void (d.type === 'sel' && (d.st.on = on)));
export const input = (id: string, on: boolean): Step => (st) => void (st.inputs[id] = on);
export const feed = (on: boolean): Step => (st) => void (st.feed = on);
export const breakers = (type: Device['type'], on: boolean): Step => each((d) => void (d.type === type && (d.st.on = on)));
export const has = (st: CabinetState, type: Device['type']): boolean => st.devs.some((d) => d.type === type);
export const lit = (st: CabinetState, type: 'lamp' | 'lampRed'): boolean => st.devs.some((d) => d.type === type && d.st.lit);
export const burnt = (st: CabinetState): boolean => st.devs.some((d) => d.st.burnt);
