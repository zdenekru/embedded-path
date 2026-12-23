/**
 * The sandboxes' Challenges: the button on the left of the top bar, the list it opens, the dialog
 * when one is done, and the note on a hex's "Level completed" dialog when new ones open.
 */

import { csPlural, t } from '../i18n';
import { track } from '../analytics';
import { store } from '../state/store';
import { h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { iconButton, modal, type ModalAction } from '../ui/chrome';
import { playChime } from '../ui/sound';
import { PRACTICE, SANDBOX_NAMES, newlyUnlocked, nextPractice, practiceCode, unlockedPractice, type SandboxKind } from './practice';

/** Where a sandbox challenge (or the free sandbox, with no id) is opened. */
export type OpenPractice = (kind: SandboxKind, id?: string) => void;

/** "Challenges" in a sandbox's top bar: open now, done, and how many are still to come. */
export function challengesButton(kind: SandboxKind, open: OpenPractice, current?: string): HTMLButtonElement {
  const unlocked = unlockedPractice(store);
  const list = PRACTICE[kind].filter((x) => unlocked.has(x.def.id));
  const done = list.filter((x) => store.isCompleted(x.def.id)).length;
  const b = iconButton(ICONS.challenges, t(`Challenges in the ${SANDBOX_NAMES[kind]}: ${done} of ${list.length} open ones done`, `Výzvy v sandboxu ${SANDBOX_NAMES[kind]}: splněno ${done} z ${list.length} otevřených`), () => showList(kind, open, current), { text: t('Challenges', 'Výzvy'), cls: 'practice-btn' });
  if (list.length > done) b.append(h('span', { class: 'practice-count' }, String(list.length - done)));
  return b;
}

function showList(kind: SandboxKind, open: OpenPractice, current?: string): void {
  const unlocked = unlockedPractice(store);
  const all = PRACTICE[kind];
  const list = all.filter((x) => unlocked.has(x.def.id));
  const locked = all.length - list.length;
  let close: () => void = () => {};
  const go = (id?: string): void => {
    close();
    open(kind, id);
  };
  const rows = h('div', { class: 'practice-list', role: 'list' });
  const free = h('button', { class: `practice-row free${current ? '' : ' current'}`, type: 'button', role: 'listitem' }, h('span', { class: 'practice-code' }, '—'), h('span', { class: 'practice-title' }, t('Free build: no goals', 'Volná stavba: bez cílů')));
  free.addEventListener('click', () => go());
  rows.append(free);
  for (const x of list) {
    const done = store.isCompleted(x.def.id);
    const row = h(
      'button',
      { class: `practice-row${done ? ' done' : ''}${x.def.id === current ? ' current' : ''}`, type: 'button', role: 'listitem', title: x.def.brief },
      h('span', { class: 'practice-code' }, practiceCode(x.def.id)),
      h('span', { class: 'practice-title' }, x.def.title),
      h('span', { class: 'practice-mark', 'aria-label': done ? t('done', 'splněno') : t('not done yet', 'ještě nesplněno') }, done ? '✓' : ''),
    );
    row.addEventListener('click', () => go(x.def.id));
    rows.append(row);
  }
  const done = list.filter((x) => store.isCompleted(x.def.id)).length;
  close = modal(
    [
      h('div', { class: 'modal-kicker' }, SANDBOX_NAMES[kind]),
      h('h2', {}, t('Challenges', 'Výzvy')),
      h('p', {}, t('Short exercises with the parts and tools you have, for practice: none of them is needed to go on. Done ones stay open to play again.', 'Krátká cvičení se součástkami a nástroji, které máš, na procvičení: žádné z nich není potřeba k postupu. Splněné zůstanou otevřené k opakování.')),
      h('p', { class: 'muted' }, t(`${done} of ${list.length} done.`, `Splněno ${done} z ${list.length}.`) + (locked ? ' ' + t(`${locked} more open as you meet new parts and tools on the map.`, `Dalších ${locked} se otevře, až na mapě poznáš nové součástky a nástroje.`) : '')),
      rows,
    ],
    [{ label: t('Close', 'Zavřít'), onClick: () => {} }],
  );
  rows.querySelector<HTMLElement>('.current')?.scrollIntoView({ block: 'nearest' });
}

/** Record a sandbox challenge as done and say so, with the way on. */
export function practiceDone(kind: SandboxKind, id: string, title: string, success: string, open: OpenPractice, keep: (next: (() => void) | null) => void): void {
  store.complete(id);
  track(`sandbox-challenge-complete/${id}`);
  playChime();
  const next = nextPractice(id, store);
  const toNext = next ? () => open(kind, next.def.id) : null;
  window.setTimeout(() => {
    const buttons: ModalAction[] = [
      { label: t('Keep tinkering', 'Ještě si hrát'), onClick: () => keep(toNext) },
      { label: t('Challenges', 'Výzvy'), primary: !next, onClick: () => showList(kind, open, id) },
    ];
    if (toNext) buttons.push({ label: t('Next challenge', 'Další výzva'), primary: true, onClick: toNext });
    modal([h('div', { class: 'modal-kicker' }, `${t('Challenge complete', 'Výzva splněna')} · ${practiceCode(id)}`), h('h2', {}, title), h('p', {}, success)], buttons, { onDismiss: () => keep(toNext) });
  }, 900);
}

/** Before a hex challenge is recorded: what is open now, to tell what it opened. */
export const practiceBefore = (): Set<string> => unlockedPractice(store);

/** For the "Level completed" dialog: the sandbox challenges this level has just opened, if any. */
export function unlockNote(before: ReadonlySet<string>): HTMLElement | null {
  const fresh = newlyUnlocked(before, store);
  if (!fresh.length) return null;
  const by = new Map<SandboxKind, string[]>();
  for (const x of fresh) by.set(x.kind, [...(by.get(x.kind) ?? []), `${practiceCode(x.def.id)} ${x.def.title}`]);
  const lines = [...by].map(([kind, names]) =>
    h('li', {}, h('b', {}, SANDBOX_NAMES[kind]), ': ', names.length > 3 ? t(`${names.length} new challenges`, `${names.length} ${csPlural(names.length, 'nová výzva', 'nové výzvy', 'nových výzev')}`) + ` (${names.slice(0, 2).join(', ')}, …)` : names.join(', ')),
  );
  return h(
    'div',
    { class: 'unlock-note' },
    h('p', {}, fresh.length === 1 ? t('A new sandbox challenge is open:', 'Otevřela se nová výzva v sandboxu:') : t('New sandbox challenges are open:', 'Otevřely se nové výzvy v sandboxu:')),
    h('ul', {}, ...lines),
    h('p', { class: 'muted' }, t('Find them under Challenges, top left in the sandbox.', 'Najdeš je pod tlačítkem Výzvy vlevo nahoře v sandboxu.')),
  );
}
