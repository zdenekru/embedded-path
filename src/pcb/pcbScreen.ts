import { track } from '../analytics';
import { knowledgeCarousel, type ChallengeNav, type Screen } from '../challenge/challengeScreen';
import { DEV_MODE } from '../devMode';
import { challengeCode, nextChallenge, type HexDef } from '../map/hexes';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { iconButton, modal, topbar, type ModalAction } from '../ui/chrome';
import { linkPartNumbers } from '../ui/datasheet';
import { fragment, h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playChime } from '../ui/sound';
import type { Board } from './model';
import { pcbCtx, type PcbChallengeDef } from './pcbChallenges';
import { PcbView } from './pcbView';

/** A PCB challenge: the board editor, with the brief, knowledge and goals underneath. */
export function pcbScreen(def: PcbChallengeDef, hex: HexDef, nav: ChallengeNav): Screen {
  const fresh = (): Board => ({ w: def.board.w, h: def.board.h, footprints: def.footprints.map((f) => ({ ...f })), tracks: [], vias: [] });
  let completedShown = false;

  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  let toastTimer = 0;
  const toast = (text: string): void => {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  };

  const view = new PcbView(fresh(), { tools: def.tools, netlist: def.netlist, onChange: () => update(), toast });
  view.stage.append(toastEl, hintEl);

  const restartBtn = iconButton(ICONS.reset, 'Start the board again (every track goes)', () => {
    view.setBoard(fresh());
    requestAnimationFrame(() => view.fit());
  }, { text: 'Clear', cls: 'small' });
  const panel = h(
    'section',
    { class: 'panel pcb-panel', 'aria-label': 'PCB editor' },
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, 'PCB'),
      h('span', { class: 'panel-sub' }, `${def.board.w} × ${def.board.h} mm, ${def.tools.layers.length === 2 ? 'two layers' : 'top copper'}`),
      h('div', { class: 'spacer' }),
      restartBtn,
    ),
    view.el,
  );

  const index = hex.challenges.indexOf(def.id);
  const total = hex.challenges.length;
  const goalsList = h('ul', { class: 'goals' });
  const footer = h(
    'footer',
    { class: 'challenge-info' },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, `${total > 1 ? `Challenge ${index + 1} of ${total}` : 'Challenge'} · ${challengeCode(hex, def.id)}`),
      h('h2', {}, def.title),
      linkPartNumbers(h('p', {}, def.brief)),
    ),
    knowledgeCarousel(def),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, 'Goals'), goalsList),
  );

  const mapBtn = iconButton(ICONS.map, 'Back to the map', () => nav.toMap(), { text: 'Map' });
  const topExtra = [mapBtn, calculatorButton()];
  if (DEV_MODE) topExtra.unshift(iconButton(ICONS.check, 'Dev mode: mark this challenge complete', () => finish(), { text: 'Dev: finish', cls: 'dev' }));
  const el = h(
    'div',
    { class: 'screen challenge-screen pcb-screen' },
    topbar({
      crumbs: [`${hex.code} · ${hex.title}`, `${challengeCode(hex, def.id)} · ${def.title}`],
      onHome: nav.toMenu,
      extra: topExtra,
      devRestart: {
        title: 'Dev mode: start this challenge again as if never played (the rest of the game stays)',
        run: () => {
          store.forget(def.id);
          nav.toChallenge(hex.id, def.id);
        },
      },
    }),
    h('main', { class: 'workbench pcb-workbench' }, panel),
    footer,
  );

  function update(): void {
    const ctx = pcbCtx(def, view.board);
    const met = def.goals.map((g) => g.met(ctx));
    goalsList.replaceChildren(...def.goals.map((g, i) => h('li', { class: met[i] ? 'met' : '' }, fragment(met[i] ? ICONS.check : ICONS.circle), h('span', {}, g.label))));
    const hint = def.hint(ctx);
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.text));
    if (!completedShown && met.every(Boolean)) finish();
  }

  function finish(): void {
    if (completedShown) return;
    completedShown = true;
    playChime();
    const wasMastered = store.isMastered(hex.id);
    store.complete(def.id);
    track(`challenge-complete/${def.id}`);
    const hexDone = hex.challenges.every((c) => store.isCompleted(c));
    if (hexDone) store.master(hex.id);
    const next = hex.challenges[index + 1] ?? (hexDone ? null : nextChallenge(hex, store.isCompleted));
    const justMastered = hexDone && !wasMastered;
    window.setTimeout(() => {
      const body = [h('div', { class: 'modal-kicker' }, justMastered ? 'Hex mastered' : 'Challenge complete'), h('h2', {}, justMastered ? hex.title : def.title), h('p', {}, def.success)];
      if (justMastered) body.push(h('p', {}, 'New hexes have appeared on the map.'));
      const buttons: ModalAction[] = [{ label: 'Keep tinkering', onClick: () => undefined }];
      if (next && !justMastered) {
        buttons.push({ label: 'Back to the map', onClick: () => nav.toMap() }, { label: 'Next challenge', primary: true, onClick: () => nav.toChallenge(hex.id, next) });
      } else {
        buttons.push({ label: 'Back to the map', primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      }
      modal(body, buttons);
    }, 700);
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, .calculator')) return;
    if (view.key(e)) e.preventDefault();
  };
  document.addEventListener('keydown', onKey);

  track(`challenge-start/${def.id}`);
  update();
  requestAnimationFrame(() => view.fit());

  const intro = def.intro;
  if (intro && !store.get().seenIntro.includes(def.id)) {
    window.setTimeout(() => {
      modal(
        [
          h('div', { class: 'modal-kicker' }, intro.kicker),
          h('h2', {}, intro.headline),
          h('p', {}, intro.body),
          h(
            'div',
            { class: 'intro-cols' },
            h('div', {}, h('h3', {}, 'New tools'), h('ul', {}, ...intro.tools.map((x) => h('li', {}, x)))),
            h('div', {}, h('h3', {}, 'New knowledge'), h('ul', {}, ...intro.knowledge.map((x) => h('li', {}, x)))),
          ),
          h('p', { class: 'muted' }, 'Route (X): tap a pad, tap where the track turns, finish on the other pad. Scroll or pinch to zoom, drag empty space to pan.'),
        ],
        [{ label: 'Start', primary: true, onClick: () => store.markIntroSeen(def.id) }],
        { dismissable: false },
      );
    }, 150);
  }

  return {
    el,
    destroy() {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(toastTimer);
      view.destroy();
    },
  };
}
