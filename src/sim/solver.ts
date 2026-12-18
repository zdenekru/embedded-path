/**
 * DC operating-point solver: modified nodal analysis with Newton–Raphson
 * iteration for diodes. Node -1 is ground (0 V); nodes 0..n-1 are unknowns.
 */

export type Elem =
  /** Conductance g (siemens) between nodes a and b. */
  | { kind: 'G'; a: number; b: number; g: number }
  /** Current source pushing i amps into node a, drawn out of node b. */
  | { kind: 'I'; a: number; b: number; i: number }
  /**
   * Shockley diode, anode a, cathode b: I = is·(exp(V/nvt) − 1). With `bz` it is a zener: in
   * reverse it breaks down, conducting ibz·exp((−V − bz.v)/bz.nvt) back from cathode to anode.
   */
  | { kind: 'D'; a: number; b: number; is: number; nvt: number; bz?: Breakdown }
  /**
   * Bipolar transistor (Ebers–Moll transport model): collector c, base b, emitter e. NPN, or with
   * `pnp` its mirror image: every junction voltage and every current the other way round.
   */
  | { kind: 'Q'; c: number; b: number; e: number; is: number; bf: number; br: number; nvt: number; pnp?: boolean }
  /**
   * A voltage-controlled current source: i = gm·(V(cp) − V(cn)) + i0 flows out of node a, through
   * the device, into node b (a regulator's pass transistor).
   */
  | { kind: 'K'; a: number; b: number; cp: number; cn: number; gm: number; i0: number }
  /** A filament lamp between a and b: its resistance rises with the voltage on it (see lampCurrent). */
  | { kind: 'T'; a: number; b: number; lamp: LampModel }
  /**
   * Field-effect transistor, drain d, gate g, source s (see fetCurrent): an enhancement MOSFET
   * (vth > 0), or a JFET as its depletion twin (vth = the pinch-off voltage, below 0). With `p`, its
   * P-channel mirror image. The gate takes no current here: its diodes or its charge are separate elements.
   */
  | ({ kind: 'M'; d: number; g: number; s: number; p?: boolean } & FetLaw);

/**
 * A FET's square law: drain current k/2 · (vgs − vth)² once the channel is pinched (vds above
 * vgs − vth), k · ((vgs − vth) · vds − vds²/2) below that (ohmic, like a resistor), times 1 + λ·vds.
 */
export interface FetLaw {
  vth: number;
  k: number;
  lambda: number;
}

/** How softly a FET turns on around its threshold, in volts (the knee of a softplus). */
const FET_KNEE = 0.05;

/**
 * Drain current (into the drain, out of the source) of an N-channel FET, and its slopes by vgs (gm)
 * and vds (gds). Symmetric: with vds below 0 drain and source swap roles. The overdrive vgs − vth
 * is smoothed (a softplus) so the current fades out below the threshold instead of stopping dead.
 */
export function fetCurrent(vgs: number, vds: number, m: FetLaw): { id: number; gm: number; gds: number } {
  if (vds < 0) {
    // Drain and source swap: id(vgs, vds) = −f(vgd, −vds).
    const r = fetCurrent(vgs - vds, -vds, m);
    return { id: -r.id, gm: -r.gm, gds: r.gm + r.gds };
  }
  const x = (vgs - m.vth) / FET_KNEE;
  const vov = x > 30 ? vgs - m.vth : FET_KNEE * Math.log1p(Math.exp(x));
  const dvov = x > 30 ? 1 : 1 / (1 + Math.exp(-x));
  const cl = 1 + m.lambda * vds;
  if (vds < vov) {
    const f = m.k * (vov * vds - (vds * vds) / 2);
    return { id: f * cl, gm: m.k * vds * dvov * cl, gds: m.k * (vov - vds) * cl + f * m.lambda };
  }
  const f = (m.k / 2) * vov * vov;
  return { id: f * cl, gm: m.k * vov * dvov * cl, gds: f * m.lambda };
}

/** A tungsten filament: R(V) = cold + (hot − cold)·(|V| / volts)^p. */
export interface LampModel {
  volts: number;
  coldOhms: number;
  hotOhms: number;
  p: number;
}

/** Current through a lamp at `v` volts, and its slope dI/dV. */
export function lampCurrent(v: number, m: LampModel): { i: number; g: number } {
  const x = Math.pow(Math.abs(v) / m.volts, m.p);
  const k = m.hotOhms - m.coldOhms;
  const r = m.coldOhms + k * x;
  // d(v / R)/dv = (R − v·dR/dv) / R², and v·dR/dv = p·k·x.
  return { i: v / r, g: (m.coldOhms + k * x * (1 - m.p)) / (r * r) };
}

/** Zener breakdown: `i` amps flow in reverse at `v` volts, rising e-fold every `nvt` volts more. */
export interface Breakdown {
  v: number;
  i: number;
  nvt: number;
}

/** Collector and base currents (flowing into the transistor) for given junction voltages. */
export function bjtCurrents(vbe: number, vbc: number, q: { is: number; bf: number; br: number; nvt: number }): { ic: number; ib: number } {
  const f = q.is * (Math.exp(Math.min(vbe / q.nvt, 700)) - 1);
  const r = q.is * (Math.exp(Math.min(vbc / q.nvt, 700)) - 1);
  return { ic: f - r * (1 + 1 / q.br), ib: f / q.bf + r / q.br };
}

export interface SolveResult {
  /** Node voltages; index with nodeVoltage() to include ground. */
  v: Float64Array;
  converged: boolean;
  iterations: number;
}

/** Tiny conductance from every node to ground, so floating nodes stay solvable. */
const GMIN = 1e-9;
const MAX_ITER = 300;
const V_TOL = 1e-7;

export function nodeVoltage(v: Float64Array, node: number): number {
  return node < 0 ? 0 : v[node];
}

export function diodeCurrent(vd: number, is: number, nvt: number, bz?: Breakdown): number {
  const forward = is * (Math.exp(Math.min(vd / nvt, 700)) - 1);
  return bz ? forward - bz.i * Math.exp(Math.min((-vd - bz.v) / bz.nvt, 700)) : forward;
}

/**
 * `start`: node voltages to begin the iteration from (the previous moment's). A circuit with more
 * than one stable state, such as a flip-flop, then settles in the state it was in.
 */
export function solveDC(n: number, elems: readonly Elem[], start?: Float64Array): SolveResult {
  let v: Float64Array = start && start.length === n ? Float64Array.from(start) : new Float64Array(n);
  const A = new Float64Array(n * n);
  const rhs = new Float64Array(n);
  const diodes = elems.filter((e): e is Extract<Elem, { kind: 'D' }> => e.kind === 'D');
  const vdUsed = new Float64Array(diodes.length);
  const bjts = elems.filter((e): e is Extract<Elem, { kind: 'Q' }> => e.kind === 'Q');
  /** Junction voltages used for each transistor: [vbe, vbc]. */
  const vqUsed = new Float64Array(bjts.length * 2);

  const addG = (a: number, b: number, g: number): void => {
    if (a >= 0) A[a * n + a] += g;
    if (b >= 0) A[b * n + b] += g;
    if (a >= 0 && b >= 0) {
      A[a * n + b] -= g;
      A[b * n + a] -= g;
    }
  };
  const inject = (node: number, i: number): void => {
    if (node >= 0) rhs[node] += i;
  };
  /** Adds ∂I(row)/∂v(col) to the matrix, where I(row) is the current leaving node `row` into a device. */
  const stamp = (row: number, col: number, g: number): void => {
    if (row >= 0 && col >= 0) A[row * n + col] += g;
  };

  for (let iter = 0; iter < MAX_ITER; iter++) {
    A.fill(0);
    rhs.fill(0);
    for (let k = 0; k < n; k++) A[k * n + k] += GMIN;

    let d = 0;
    let q = 0;
    for (const e of elems) {
      if (e.kind === 'G') {
        addG(e.a, e.b, e.g);
      } else if (e.kind === 'K') {
        for (const [row, sign] of [[e.a, 1], [e.b, -1]] as const) {
          if (row < 0) continue;
          stamp(row, e.cp, sign * e.gm);
          stamp(row, e.cn, -sign * e.gm);
          rhs[row] -= sign * e.i0;
        }
      } else if (e.kind === 'T') {
        const vt = nodeVoltage(v, e.a) - nodeVoltage(v, e.b);
        // The chord (I / V) rather than the tangent: a hot filament's current grows slower than √V,
        // and plain Newton steps on such a curve overshoot further each time.
        const { i, g: tangent } = lampCurrent(vt, e.lamp);
        const g = Math.abs(vt) > 1e-9 ? i / vt : tangent;
        addG(e.a, e.b, g);
        inject(e.a, -(i - g * vt));
        inject(e.b, i - g * vt);
      } else if (e.kind === 'I') {
        inject(e.a, e.i);
        inject(e.b, -e.i);
      } else if (e.kind === 'M') {
        // A P-channel FET is an N-channel one with every voltage and current negated (as for a PNP).
        const s = e.p ? -1 : 1;
        const vs = nodeVoltage(v, e.s);
        const vgs = s * (nodeVoltage(v, e.g) - vs);
        const vds = s * (nodeVoltage(v, e.d) - vs);
        const { id, gm, gds: g0 } = fetCurrent(vgs, vds, e);
        const gds = g0 + GMIN;
        // Current into the drain, linearised: s·id0 + gm·(vg − vs) + gds·(vd − vs) − s·(gm·vgs0 + gds·vds0).
        const i0 = s * id - s * (gm * vgs + gds * vds);
        for (const [node, sign] of [[e.d, 1], [e.s, -1]] as const) {
          if (node < 0) continue;
          stamp(node, e.g, sign * gm);
          stamp(node, e.s, -sign * (gm + gds));
          stamp(node, e.d, sign * gds);
          inject(node, -sign * i0);
        }
      } else if (e.kind === 'Q') {
        const vcrit = e.nvt * Math.log(e.nvt / (Math.SQRT2 * e.is));
        // A PNP is an NPN with every voltage and current negated: s flips them, and the Jacobian
        // (s · s = 1) comes out the same.
        const s = e.pnp ? -1 : 1;
        const vb = nodeVoltage(v, e.b);
        const rawBe = s * (vb - nodeVoltage(v, e.e));
        const rawBc = s * (vb - nodeVoltage(v, e.c));
        const vbe = iter === 0 ? Math.min(rawBe, vcrit) : limitJunction(rawBe, vqUsed[2 * q], e.nvt, vcrit);
        const vbc = iter === 0 ? Math.min(rawBc, vcrit) : limitJunction(rawBc, vqUsed[2 * q + 1], e.nvt, vcrit);
        vqUsed[2 * q] = vbe;
        vqUsed[2 * q + 1] = vbc;
        const { ic, ib } = bjtCurrents(vbe, vbc, e);
        const gf = (e.is * Math.exp(Math.min(vbe / e.nvt, 700))) / e.nvt + GMIN;
        const gr = (e.is * Math.exp(Math.min(vbc / e.nvt, 700))) / e.nvt + GMIN;
        // Partial derivatives with respect to vbe and vbc.
        const icBe = gf;
        const icBc = -gr * (1 + 1 / e.br);
        const ibBe = gf / e.bf;
        const ibBc = gr / e.br;
        // vbe = vb − ve, vbc = vb − vc. Currents into C, B and E (E takes −(ic + ib)).
        const rows: [number, number, number, number][] = [
          [e.c, s * ic, icBe, icBc],
          [e.b, s * ib, ibBe, ibBc],
          [e.e, -s * (ic + ib), -(icBe + ibBe), -(icBc + ibBc)],
        ];
        for (const [node, i0, dBe, dBc] of rows) {
          if (node < 0) continue;
          stamp(node, e.b, dBe + dBc);
          stamp(node, e.e, -dBe);
          stamp(node, e.c, -dBc);
          inject(node, -(i0 - s * (dBe * vbe + dBc * vbc)));
        }
        q++;
      } else {
        const vcrit = e.nvt * Math.log(e.nvt / (Math.SQRT2 * e.is));
        const vdRaw = nodeVoltage(v, e.a) - nodeVoltage(v, e.b);
        let vd: number;
        if (e.bz && vdRaw < 0) {
          // Reverse: limit the step into breakdown the same way, on the mirrored junction.
          const z = e.bz;
          const zcrit = z.nvt * Math.log(z.nvt / (Math.SQRT2 * z.i));
          const xRaw = -vdRaw - z.v;
          const xOld = -vdUsed[d] - z.v;
          const x = iter === 0 ? Math.min(xRaw, zcrit) : limitJunction(xRaw, xOld, z.nvt, zcrit);
          vd = -(x + z.v);
        } else {
          vd = iter === 0 ? Math.min(vdRaw, vcrit) : limitJunction(vdRaw, vdUsed[d], e.nvt, vcrit);
        }
        vdUsed[d] = vd;
        const ex = Math.exp(Math.min(vd / e.nvt, 700));
        let id = e.is * (ex - 1);
        let gd = (e.is * ex) / e.nvt + GMIN;
        if (e.bz) {
          const ez = e.bz.i * Math.exp(Math.min((-vd - e.bz.v) / e.bz.nvt, 700));
          id -= ez;
          gd += ez / e.bz.nvt;
        }
        const ieq = id - gd * vd;
        addG(e.a, e.b, gd);
        inject(e.a, -ieq);
        inject(e.b, ieq);
        d++;
      }
    }

    const next = gaussSolve(A, rhs, n);
    if (!next) return { v, converged: false, iterations: iter + 1 };

    let maxDelta = 0;
    for (let k = 0; k < n; k++) maxDelta = Math.max(maxDelta, Math.abs(next[k] - v[k]));
    v = next;

    let diodesSettled = true;
    d = 0;
    for (const e of diodes) {
      const vd = nodeVoltage(v, e.a) - nodeVoltage(v, e.b);
      if (Math.abs(vd - vdUsed[d]) > 1e-6) diodesSettled = false;
      d++;
    }
    q = 0;
    for (const e of bjts) {
      const s = e.pnp ? -1 : 1;
      const vb = nodeVoltage(v, e.b);
      if (Math.abs(s * (vb - nodeVoltage(v, e.e)) - vqUsed[2 * q]) > 1e-6 || Math.abs(s * (vb - nodeVoltage(v, e.c)) - vqUsed[2 * q + 1]) > 1e-6) diodesSettled = false;
      q++;
    }
    if (iter > 0 && maxDelta < V_TOL && diodesSettled) {
      return { v, converged: true, iterations: iter + 1 };
    }
  }
  return { v, converged: false, iterations: MAX_ITER };
}

/** SPICE-style junction voltage limiting: keeps exp() from blowing up between iterations. */
function limitJunction(vnew: number, vold: number, nvt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * nvt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / nvt;
      return arg > 0 ? vold + nvt * Math.log(arg) : vcrit;
    }
    return nvt * Math.log(vnew / nvt);
  }
  return vnew;
}

/** Gaussian elimination with partial pivoting. Returns null for a singular matrix. */
function gaussSolve(Ain: Float64Array, bin: Float64Array, n: number): Float64Array | null {
  const A = Float64Array.from(Ain);
  const b = Float64Array.from(bin);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r * n + col]) > Math.abs(A[pivot * n + col])) pivot = r;
    }
    if (Math.abs(A[pivot * n + col]) < 1e-18) return null;
    if (pivot !== col) {
      for (let c = 0; c < n; c++) {
        const t = A[col * n + c];
        A[col * n + c] = A[pivot * n + c];
        A[pivot * n + c] = t;
      }
      const t = b[col];
      b[col] = b[pivot];
      b[pivot] = t;
    }
    for (let r = col + 1; r < n; r++) {
      const f = A[r * n + col] / A[col * n + col];
      if (f === 0) continue;
      for (let c = col; c < n; c++) A[r * n + c] -= f * A[col * n + c];
      b[r] -= f * b[col];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r * n + c] * x[c];
    x[r] = s / A[r * n + r];
  }
  return x;
}
