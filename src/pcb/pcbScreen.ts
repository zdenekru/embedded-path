import { track } from '../analytics';
import { knowledgeCarousel, type ChallengeNav, type Screen } from '../challenge/challengeScreen';
import { DEV_MODE } from '../devMode';
import { challengeCode, nextChallenge, type HexDef } from '../map/hexes';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { iconButton, modal, topbar, type ModalAction, addNextButton } from '../ui/chrome';
import { linkPartNumbers } from '../ui/datasheet';
import { fragment, h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playChime } from '../ui/sound';
import type { Board } from './model';
import { pcbCtx, startBoard, type PcbChallengeDef } from './pcbChallenges';
import { PcbView } from './pcbView';
import { t } from '../i18n';
import { SANDBOX_NAMES, practiceCode, practiceKicker } from '../practice/practice';
import { challengesButton, practiceBefore, practiceDone, unlockNote } from '../practice/practiceUi';

/**
 * A PCB challenge: the board editor, with the brief, knowledge and goals underneath. Without a hex
 * it is one of the PCB Maker's sandbox challenges.
 */
export function pcbScreen(def: PcbChallengeDef, hex: HexDef | null, nav: ChallengeNav): Screen {
  const fresh = (): Board => startBoard(def);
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

  const view = new PcbView(fresh(), { tools: def.tools, netlist: def.netlist, currents: def.currents, onChange: () => update(), toast });
  view.stage.append(toastEl, hintEl);

  const restartBtn = iconButton(ICONS.reset, t('Start the board again (every track goes)', 'Začít desku znovu (všechny spoje zmizí)'), () => {
    view.setBoard(fresh());
    requestAnimationFrame(() => view.fit());
  }, { text: t('Clear', 'Vymazat'), cls: 'small' });
  const panel = h(
    'section',
    { class: 'panel pcb-panel', 'aria-label': t('PCB editor', 'Editor DPS') },
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, t('PCB', 'DPS')),
      h('span', { class: 'panel-sub' }, `${def.board.w} × ${def.board.h} mm, ${def.tools.layers.length === 2 ? t('two layers', 'dvě vrstvy') : t('top copper', 'měď nahoře')}`),
      h('div', { class: 'spacer' }),
      restartBtn,
    ),
    view.el,
  );

  const index = hex ? hex.challenges.indexOf(def.id) : 0;
  const total = hex ? hex.challenges.length : 0;
  const goalsList = h('ul', { class: 'goals' });
  const footer = h(
    'footer',
    { class: 'challenge-info' },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, hex ? `${total > 1 ? t(`Challenge ${index + 1} of ${total}`, `Výzva ${index + 1} z ${total}`) : t('Challenge', 'Výzva')} · ${challengeCode(hex, def.id)}` : practiceKicker(def.id)),
      h('h2', {}, def.title),
      linkPartNumbers(h('p', {}, def.brief)),
    ),
    knowledgeCarousel(def),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Goals', 'Cíle')), goalsList),
  );

  const mapBtn = iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') });
  const topExtra = [mapBtn, calculatorButton()];
  if (DEV_MODE) topExtra.unshift(iconButton(ICONS.check, t('Dev mode: mark this challenge complete', 'Vývojářský režim: označit výzvu jako splněnou'), () => finish(), { text: t('Dev: finish', 'Dev: dokončit'), cls: 'dev' }));
  const el = h(
    'div',
    { class: 'screen challenge-screen pcb-screen' },
    topbar({
      crumbs: hex ? [`${hex.code} · ${hex.title}`, `${challengeCode(hex, def.id)} · ${def.title}`] : [SANDBOX_NAMES.pcb, `${practiceCode(def.id)} · ${def.title}`],
      lead: !hex && nav.toPractice ? [challengesButton('pcb', nav.toPractice, def.id)] : [],
      onHome: nav.toMenu,
      extra: topExtra,
      devRestart: {
        title: t('Dev mode: start this challenge again as if never played (the rest of the game stays)', 'Vývojářský režim: začít výzvu znovu, jako by nikdy nebyla hraná (zbytek hry zůstane)'),
        run: () => {
          store.forget(def.id);
          if (hex) nav.toChallenge(hex.id, def.id);
          else nav.toPractice?.('pcb', def.id);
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
    if (!hex) {
      if (nav.toPractice) practiceDone('pcb', def.id, def.title, def.success, nav.toPractice, (next) => next && addNextButton(mapBtn, next));
      return;
    }
    playChime();
    const before = practiceBefore();
    const wasMastered = store.isMastered(hex.id);
    store.complete(def.id);
    track(`challenge-complete/${def.id}`);
    const hexDone = hex.challenges.every((c) => store.isCompleted(c));
    if (hexDone) store.master(hex.id);
    const next = hex.challenges[index + 1] ?? (hexDone ? null : nextChallenge(hex, store.isCompleted));
    const justMastered = hexDone && !wasMastered;
    window.setTimeout(() => {
      const body: HTMLElement[] = [h('div', { class: 'modal-kicker' }, justMastered ? t('Hex mastered', 'Hex zvládnut') : t('Level completed', 'Úroveň dokončena')), h('h2', {}, justMastered ? hex.title : def.title), h('p', {}, def.success)];
      if (justMastered) body.push(h('p', {}, t('New hexes have appeared on the map.', 'Na mapě se objevily nové hexy.')));
      const note = unlockNote(before);
      if (note) body.push(note);
      const keep = (): void => {
        if (next && !justMastered) addNextButton(mapBtn, () => nav.toChallenge(hex.id, next));
      };
      const buttons: ModalAction[] = [{ label: t('Keep tinkering', 'Ještě si hrát'), onClick: keep }];
      if (next && !justMastered) {
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), onClick: () => nav.toMap() }, { label: t('Next challenge', 'Další výzva'), primary: true, onClick: () => nav.toChallenge(hex.id, next) });
      } else {
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      }
      modal(body, buttons, { onDismiss: keep });
    }, 700);
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, .calculator')) return;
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
            h('div', {}, h('h3', {}, t('New tools', 'Nové nástroje')), h('ul', {}, ...intro.tools.map((x) => h('li', {}, x)))),
            h('div', {}, h('h3', {}, t('New knowledge', 'Nové znalosti')), h('ul', {}, ...intro.knowledge.map((x) => h('li', {}, x)))),
          ),
          h('p', { class: 'muted' }, t('Route (X): tap a pad, tap where the track turns, finish on the other pad. Scroll or pinch to zoom, drag empty space to pan.', 'Spoj (X): ťukni na plošku, ťukni tam, kde spoj zatáčí, a skonči na druhé plošce. Kolečkem nebo sevřením prstů přibližuješ, tažením prázdného místa posouváš.')),
        ],
        [{ label: t('Start', 'Začít'), primary: true, onClick: () => store.markIntroSeen(def.id) }],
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
