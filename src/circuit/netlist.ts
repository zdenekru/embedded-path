import { SOCKETS } from '../mcu/uno';
import { ALL_HOLES, stripOf, type HoleId } from './breadboard';
import type { Circuit } from './types';

/**
 * Which holes are electrically the same point ("net"): breadboard strips,
 * joined together by wires (treated as ideal conductors).
 */
export interface Netlist {
  netOfHole(hole: HoleId): string;
  /** Every hole on the same net as the given one. */
  holesOnNet(net: string): HoleId[];
  plus: string;
  minus: string;
}

/**
 * `asDesigned` treats broken wires as intact: it is what the board is meant to connect,
 * which is what the hole highlighter shows (a hidden fault stays hidden).
 */
export function buildNetlist(circuit: Circuit, asDesigned = false): Netlist {
  const parent = new Map<string, string>();

  const find = (s: string): string => {
    const p = parent.get(s);
    if (p === undefined || p === s) return s;
    const root = find(p);
    parent.set(s, root);
    return root;
  };

  const union = (a: string, b: string): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    // Smaller name becomes the root so net names are stable.
    if (ra < rb) parent.set(rb, ra);
    else parent.set(ra, rb);
  };

  for (const part of circuit.parts) {
    if (part.kind === 'wire' && (asDesigned || !part.broken)) union(stripOf(part.legs[0]), stripOf(part.legs[1]));
  }

  const netOfHole = (hole: HoleId): string => find(stripOf(hole));

  return {
    netOfHole,
    holesOnNet: (net) => [...ALL_HOLES, ...(circuit.mcu ? SOCKETS.map((x) => x.id) : [])].filter((h) => netOfHole(h) === net),
    plus: netOfHole(circuit.battery.plus),
    minus: netOfHole(circuit.battery.minus),
  };
}
