/** The air bench as the player left it, one per level. */

import { readAir, type AirState } from './air';
import type { AirChallengeDef } from './airChallenges';

const PREFIX = 'embedded-path/air/';
export function load(def: AirChallengeDef): AirState | null {
  try {
    return readAir(JSON.parse(localStorage.getItem(PREFIX + def.id) ?? 'null'), def.parts, def.start);
  } catch {
    return null;
  }
}
export function save(def: AirChallengeDef, st: AirState): void {
  try {
    localStorage.setItem(PREFIX + def.id, JSON.stringify(st));
  } catch {
    /* storage full or off: the bench just is not kept */
  }
}
export function forget(id: string): void {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    /* nothing kept */
  }
}

/** Every bench as if never touched. */
export function clearAir(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    /* nothing kept */
  }
}
