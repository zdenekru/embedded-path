/** Mending somebody else's cabinet: replacing a wire, a part or a load, and seeing whether it works again. */

import { t } from '../i18n';
import { breakIt, callNow, type CabinetState } from './model';
import { hasLever } from './parts';
import { simulate } from './sim';

export type Target = { wire: string } | { dev: string } | { load: string };

export const broken = (st: CabinetState): boolean => Boolean(st.dead?.length) || st.wires.some((w) => w.bad) || st.devs.some((d) => d.bad);

/** A new one in place of the old. True: the old one was the fault. */
export function replace(st: CabinetState, x: Target): boolean {
  let hit = false;
  if ('wire' in x) {
    const w = st.wires.find((q) => q.id === x.wire);
    hit = Boolean(w?.bad);
    delete w?.bad;
  } else if ('dev' in x) {
    const d = st.devs.find((q) => q.id === x.dev);
    hit = Boolean(d?.bad);
    if (d) {
      delete d.bad;
      d.st = hasLever(d.type) ? { on: true } : {};
    }
  } else {
    hit = Boolean(st.dead?.includes(x.load));
    st.dead = (st.dead ?? []).filter((l) => l !== x.load);
  }
  if (!hit && st.mend) st.mend.waste++;
  return hit;
}

/** Whether what the call was about runs now, with nothing broken left. Remembered: true the moment it happens. */
export function checkMended(st: CabinetState): boolean {
  const c = callNow(st);
  if (!c || !st.mend || st.mend.done > st.mend.at || broken(st) || !st.feed) return false;
  if (!c.works.every((n) => ['on', 'rev', 'star'].includes(st.out[n]) || st.devs.some((d) => d.name === n && d.st.lit))) return false;
  st.mend.done = st.mend.at + 1;
  return true;
}

/** The next call, if there is one: the feed goes off and something else fails. */
export function nextCall(st: CabinetState): boolean {
  if (!st.mend || st.mend.done <= st.mend.at || st.mend.done >= st.mend.order.length) return false;
  st.mend.at = st.mend.done;
  st.feed = false;
  breakIt(st);
  return true;
}

/** What to do next, for the hint under the cabinet. `reads`: both probes are on something. */
export function mendHint(st: CabinetState, reads: boolean): string {
  const c = callNow(st);
  if (!c || !st.mend) return '';
  if (st.mend.done > st.mend.at) return t('Mended. Take the next call when you are ready.', 'Opraveno. Až budeš chtít, vezmi další výjezd.');
  if (!broken(st)) return st.feed ? t('The new part is in. Operate the machine and see whether it does what it should.', 'Nový díl je na místě. Ovládej stroj a podívej se, jestli dělá, co má.') : t('The new part is in. Switch the feed on and see.', 'Nový díl je na místě. Zapni přívod a uvidíš.');
  if (!st.mend.tests && !st.feed) return t('Switch the feed on first and look at what works and what does not.', 'Nejdřív zapni přívod a podívej se, co funguje a co ne.');
  if (!reads) return t('Start at the load that does not work: one probe on each of its two terminals.', 'Začni u spotřebiče, který nefunguje: na každou z jeho dvou svorek jeden hrot.');
  return t('Look for the last point that has voltage and the first that has none. What lies between them is the fault: feed off, tap it, replace it.', 'Hledej poslední místo, kde napětí je, a první, kde není. Co leží mezi nimi, je porucha: vypni přívod, klepni na to a vyměň to.');
}

/** Every fault found at once (tests, Dev: Solution). `work`: what has to be operated before anything runs. */
export function mendAll(st: CabinetState, work: (st: CabinetState) => void = () => {}): void {
  for (let i = 0; i < (st.mend?.order.length ?? 0); i++) {
    const w = st.wires.find((x) => x.bad);
    const d = st.devs.find((x) => x.bad);
    if (w) replace(st, { wire: w.id });
    else if (d) replace(st, { dev: d.id });
    else if (st.dead?.length) replace(st, { load: st.dead[0] });
    st.mend!.tests++;
    st.feed = true;
    simulate(st);
    work(st);
    checkMended(st);
    nextCall(st);
  }
}
