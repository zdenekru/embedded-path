/**
 * DC operating-point solver: modified nodal analysis with Newton–Raphson
 * iteration for diodes. Node -1 is ground (0 V); nodes 0..n-1 are unknowns.
 */

export type Elem =
  /** Conductance g (siemens) between nodes a and b. */
  | { kind: 'G'; a: number; b: number; g: number }
  /** Current source pushing i amps into node a, drawn out of node b. */
  | { kind: 'I'; a: number; b: number; i: number }
  /** Shockley diode, anode a, cathode b: I = is·(exp(V/nvt) − 1). */
  | { kind: 'D'; a: number; b: number; is: number; nvt: number };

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

export function diodeCurrent(vd: number, is: number, nvt: number): number {
  return is * (Math.exp(Math.min(vd / nvt, 700)) - 1);
}

export function solveDC(n: number, elems: readonly Elem[]): SolveResult {
  let v: Float64Array = new Float64Array(n);
  const A = new Float64Array(n * n);
  const rhs = new Float64Array(n);
  const diodes = elems.filter((e): e is Extract<Elem, { kind: 'D' }> => e.kind === 'D');
  const vdUsed = new Float64Array(diodes.length);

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

  for (let iter = 0; iter < MAX_ITER; iter++) {
    A.fill(0);
    rhs.fill(0);
    for (let k = 0; k < n; k++) A[k * n + k] += GMIN;

    let d = 0;
    for (const e of elems) {
      if (e.kind === 'G') {
        addG(e.a, e.b, e.g);
      } else if (e.kind === 'I') {
        inject(e.a, e.i);
        inject(e.b, -e.i);
      } else {
        const vcrit = e.nvt * Math.log(e.nvt / (Math.SQRT2 * e.is));
        const vdRaw = nodeVoltage(v, e.a) - nodeVoltage(v, e.b);
        const vd = iter === 0 ? Math.min(vdRaw, vcrit) : limitJunction(vdRaw, vdUsed[d], e.nvt, vcrit);
        vdUsed[d] = vd;
        const ex = Math.exp(Math.min(vd / e.nvt, 700));
        const id = e.is * (ex - 1);
        const gd = (e.is * ex) / e.nvt + GMIN;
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
