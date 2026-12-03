import { track, trackOnce } from '../analytics';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import { findFreeSpot } from '../circuit/rules';
import type { Circuit, Part } from '../circuit/types';
import { nextChallenge, type HexDef } from '../map/hexes';
import { simulate } from '../sim/analyze';
import { store } from '../state/store';
import { iconButton, modal, topbar, type ModalAction } from '../ui/chrome';
import { fragment, h, s } from '../ui/dom';
import { formatOhms, resistorBands } from '../ui/format';
import { ICONS } from '../ui/icons';
import { playBurn, playClick, playFuse } from '../ui/sound';
import { BreadboardView } from '../views/breadboardView';
import { SchematicView } from '../views/schematicView';
import type { BenchActions, BenchState } from './bench';
import type { ChallengeDef, GoalCtx, ToolItem } from './challenges';

export interface ChallengeNav {
  toMenu(): void;
  toMap(justMastered?: string): void;
  toChallenge(hexId: string, challengeId: string): void;
}

export interface Screen {
  el: HTMLElement;
  destroy(): void;
}

const WIRE_COLORS = ['#2856C4', '#E3B81E', '#2E8B3A', '#E8761C', '#7A3FA8', '#E9E9E9'];

export function challengeScreen(def: ChallengeDef, hex: HexDef, nav: ChallengeNav): Screen {
  const circuit: Circuit = { battery: { ...def.battery }, parts: [] };
  const counters = { R: 0, D: 0, W: 0 };
  let nextId = 1;
  let selectedId: string | null = null;
  let hoverId: string | null = null;
  let meter: MeterState | null = null;
  let burntCount = 0;
  const latched = new Set<string>();
  let completedShown = false;

  /** Put the board (and meter) back to how the challenge starts. */
  function restart(): void {
    circuit.parts = (def.initial ?? []).map((p) => ({ ...p, legs: [...p.legs] as [HoleId, HoleId] }));
    counters.R = circuit.parts.filter((p) => p.kind === 'resistor').length;
    counters.D = circuit.parts.filter((p) => p.kind === 'led').length;
    counters.W = circuit.parts.filter((p) => p.kind === 'wire').length;
    meter = def.meter ? newMeter() : null;
    burntCount = 0;
    latched.clear();
    selectedId = null;
  }
  restart();
  let sim = simulate(circuit, meter);

  const state = (): BenchState => ({ circuit, sim, selectedId, hoverId, meter });
  const goalCtx = (): GoalCtx => ({ sim, circuit, meter, reading: sim.meter, burntCount });

  const actions: BenchActions = {
    addPart(kind, legs, ohms, unmarked) {
      const label = kind === 'led' ? `D${++counters.D}` : `R${++counters.R}`;
      const part: Part = { id: `p${nextId++}`, kind, label, legs };
      if (kind === 'resistor') {
        part.ohms = ohms;
        if (unmarked) part.unmarked = unmarked;
      }
      circuit.parts.push(part);
      selectedId = part.id;
      update();
    },
    addWire(a, b) {
      circuit.parts.push({ id: `p${nextId++}`, kind: 'wire', label: `W${++counters.W}`, legs: [a, b], color: wireColor(a, b) });
      update();
    },
    moveLegs(id, legs) {
      const part = circuit.parts.find((p) => p.id === id);
      if (!part) return;
      part.legs = legs;
      update();
    },
    select(id) {
      selectedId = id;
      render();
    },
    hover(id) {
      if (hoverId === id) return;
      hoverId = id;
      render();
    },
    setMeterMode(mode) {
      if (!meter || meter.mode === mode) return;
      meter.mode = mode;
      playClick();
      if (mode === 'off' && meter.fuseBlown) {
        meter.fuseBlown = false;
        toast('Spare fuse fitted. The meter is ready again.');
      }
      update();
    },
    moveProbe(which, pos) {
      if (!meter) return;
      meter[which] = pos;
      update();
    },
    notify(text) {
      toast(text);
    },
  };

  function wireColor(a: HoleId, b: HoleId): string {
    const rails = [a, b].map((x) => x.slice(0, 2));
    if (rails.includes('tp') || rails.includes('bp')) return '#C9281C';
    if (rails.includes('tn') || rails.includes('bn')) return '#1F1F1F';
    return WIRE_COLORS[(counters.W - 1 + WIRE_COLORS.length) % WIRE_COLORS.length];
  }

  // ---------------------------------------------------------------- views

  const bb = new BreadboardView(actions, { meter: Boolean(def.meter) });
  const sch = new SchematicView(actions);

  const selectionBar = h('div', { class: 'selection-bar' });
  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });

  const bbStage = h('div', { class: 'stage bb-stage' }, bb.el, zoomControls(bb), toastEl, hintEl);
  const toolbox = buildToolbox(
    def,
    (item, e, btn) => {
      if (item.kind === 'led') bb.beginNewPart('led', undefined, undefined, e, btn);
      else bb.beginNewPart('resistor', item.ohms, item.unmarked, e, btn);
    },
    (item) => {
      // Keyboard activation: drop the part in the first free spot.
      const legs = findFreeSpot(circuit, item.kind);
      if (!legs) return;
      if (item.kind === 'led') actions.addPart('led', legs);
      else actions.addPart('resistor', legs, item.ohms, item.unmarked);
    },
  );
  // With a prebuilt board or a meter, the button restarts the whole attempt, not just the board.
  const prebuilt = (def.initial ?? []).length > 0 || Boolean(def.meter);
  const resetBtn = iconButton(
    ICONS.reset,
    prebuilt ? 'Reset this challenge' : 'Clear the breadboard',
    () => {
      modal(
        [
          h('h2', {}, prebuilt ? 'Reset this challenge?' : 'Clear the breadboard?'),
          h('p', {}, prebuilt ? 'The board, the meter and your progress on this attempt go back to the start.' : 'All parts and wires will be removed. The battery stays.'),
        ],
        [
          { label: 'Cancel', onClick: () => undefined },
          {
            label: prebuilt ? 'Reset' : 'Clear',
            primary: true,
            onClick: () => {
              restart();
              update();
            },
          },
        ],
      );
    },
    { text: prebuilt ? 'Reset' : 'Clear', cls: 'small' },
  );

  const bbPanel = h(
    'section',
    { class: 'panel bb-panel', 'aria-label': 'Breadboard' },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, 'Breadboard'), selectionBar, h('div', { class: 'spacer' }), resetBtn),
    h('div', { class: 'bb-body' }, toolbox, bbStage),
  );
  const schPanel = h(
    'section',
    { class: 'panel sch-panel', 'aria-label': 'Schematic' },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, 'Schematic'), h('span', { class: 'panel-sub' }, 'live mirror of the breadboard')),
    h('div', { class: 'stage sch-stage' }, sch.el, zoomControls(sch)),
  );

  const tabBb = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, 'Breadboard');
  const tabSch = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, 'Schematic');
  const workbench = h('main', { class: 'workbench', 'data-view': 'bb' }, bbPanel, schPanel);
  const showView = (v: 'bb' | 'sch'): void => {
    workbench.dataset.view = v;
    tabBb.setAttribute('aria-selected', String(v === 'bb'));
    tabSch.setAttribute('aria-selected', String(v === 'sch'));
  };
  tabBb.addEventListener('click', () => showView('bb'));
  tabSch.addEventListener('click', () => showView('sch'));

  // ---------------------------------------------------------------- footer

  const index = hex.challenges.indexOf(def.id);
  const total = hex.challenges.length;
  const goalsList = h('ul', { class: 'goals' });
  const footer = h(
    'footer',
    { class: 'challenge-info' },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, total > 1 ? `Challenge ${index + 1} of ${total}` : 'Challenge'),
      h('h2', {}, def.title),
      h('p', {}, def.brief),
    ),
    knowledgeCarousel(def),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, 'Goals'), goalsList),
  );

  const mapBtn = iconButton(ICONS.map, 'Back to the map', () => nav.toMap(), { text: 'Map' });
  const el = h(
    'div',
    { class: 'screen challenge-screen' },
    topbar({ crumbs: [hex.title, def.title], onHome: nav.toMenu, extra: [mapBtn] }),
    h('div', { class: 'view-tabs', role: 'tablist' }, tabBb, tabSch),
    workbench,
    footer,
  );

  // ---------------------------------------------------------------- behaviour

  function update(): void {
    sim = simulate(circuit, meter);
    for (const id of sim.newlyBurnt) {
      const part = circuit.parts.find((p) => p.id === id);
      if (part) {
        part.burnt = true;
        track(`burnt/${part.kind}/${def.id}`);
      }
    }
    burntCount += sim.newlyBurnt.length;
    if (meter && sim.meter?.fuseJustBlew) {
      meter.fuseBlown = true;
      playFuse();
      track(`fuse-blown/${def.id}`);
    }
    render();
    if (sim.newlyBurnt.length) playBurn();
    for (const id of sim.newlyBurnt) bb.puffSmoke(id);
    if (sim.short) trackOnce(`short-circuit/${def.id}`);
    checkComplete();
  }

  function goalStates(): boolean[] {
    const ctx = goalCtx();
    return def.goals.map((g) => {
      if (latched.has(g.id)) return true;
      const met = g.met(ctx);
      if (met && g.latch) latched.add(g.id);
      return met;
    });
  }

  function render(): void {
    const st = state();
    bb.render(st);
    sch.render(st);
    renderSelection();
    const met = goalStates();
    goalsList.replaceChildren(
      ...def.goals.map((g, i) => h('li', { class: met[i] ? 'met' : '' }, fragment(met[i] ? ICONS.check : ICONS.circle), h('span', {}, g.label))),
    );
    const hint = def.hint(goalCtx());
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.text));
  }

  function renderSelection(): void {
    const part = circuit.parts.find((p) => p.id === selectedId);
    if (!part) {
      selectionBar.replaceChildren();
      return;
    }
    const burnt = part.burnt ? ' (burnt)' : '';
    const name =
      part.kind === 'resistor'
        ? `${part.label} · ${part.unmarked ? `unmarked ${part.unmarked}` : formatOhms(part.ohms ?? 0)}${burnt}`
        : part.kind === 'led'
          ? `${part.label} · red LED${burnt}`
          : 'Wire';
    const items: HTMLElement[] = [h('span', { class: 'sel-name' }, name)];
    if (part.kind === 'led') items.push(iconButton(ICONS.flip, 'Flip the LED around (F)', flipSelected, { text: 'Flip', cls: 'small' }));
    items.push(iconButton(ICONS.trash, 'Remove (Delete)', deleteSelected, { text: 'Remove', cls: 'small danger' }));
    selectionBar.replaceChildren(...items);
  }

  function deleteSelected(): void {
    if (!selectedId) return;
    circuit.parts = circuit.parts.filter((p) => p.id !== selectedId);
    selectedId = null;
    hoverId = null;
    update();
  }

  function flipSelected(): void {
    const part = circuit.parts.find((p) => p.id === selectedId);
    if (!part || part.kind !== 'led') return;
    part.legs = [part.legs[1], part.legs[0]];
    update();
  }

  let toastTimer = 0;
  function toast(text: string): void {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  }

  function checkComplete(): void {
    if (completedShown || !goalStates().every(Boolean)) return;
    completedShown = true;
    const wasMastered = store.isMastered(hex.id);
    store.complete(def.id);
    track(`challenge-complete/${def.id}`);
    const hexDone = hex.challenges.every((c) => store.isCompleted(c));
    if (hexDone) store.master(hex.id);
    const next = hex.challenges[index + 1] ?? (hexDone ? null : nextChallenge(hex, store.isCompleted));
    const justMastered = hexDone && !wasMastered;

    window.setTimeout(() => {
      const body = [
        h('div', { class: 'modal-kicker' }, justMastered ? 'Hex mastered' : 'Challenge complete'),
        h('h2', {}, justMastered ? hex.title : def.title),
        h('p', {}, def.success),
      ];
      if (justMastered) body.push(h('p', {}, 'New hexes have appeared on the map.'));
      const buttons: ModalAction[] = [{ label: 'Keep tinkering', onClick: () => undefined }];
      if (next && !justMastered) {
        buttons.push(
          { label: 'Back to the map', onClick: () => nav.toMap() },
          { label: 'Next challenge', primary: true, onClick: () => nav.toChallenge(hex.id, next) },
        );
      } else {
        buttons.push({ label: 'Back to the map', primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      }
      modal(body, buttons);
    }, 900);
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
      e.preventDefault();
      deleteSelected();
    } else if ((e.key === 'f' || e.key === 'F') && selectedId) {
      flipSelected();
    } else if (e.key === 'Escape') {
      actions.select(null);
    }
  };
  document.addEventListener('keydown', onKey);

  track(`challenge-start/${def.id}`);
  render();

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
            h('div', {}, h('h3', {}, 'New tools'), h('ul', {}, ...intro.tools.map((t) => h('li', {}, t)))),
            h('div', {}, h('h3', {}, 'New knowledge'), h('ul', {}, ...intro.knowledge.map((t) => h('li', {}, t)))),
          ),
          h('p', { class: 'muted' }, 'Desktop: drag parts, scroll to zoom, drag empty space to pan. Touch: drag parts, pinch to zoom, two fingers to pan.'),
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
    },
  };
}

// ------------------------------------------------------------------ pieces

function zoomControls(view: { zoom(f: number): void; fit(): void }): HTMLElement {
  return h(
    'div',
    { class: 'zoom-controls' },
    zoomBtn('+', 'Zoom in', () => view.zoom(1.3)),
    zoomBtn('−', 'Zoom out', () => view.zoom(1 / 1.3)),
    zoomBtn('⤢', 'Fit to view', () => view.fit()),
  );
}

function zoomBtn(text: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', { class: 'zoom-btn', type: 'button', 'aria-label': label, title: label }, text);
  b.addEventListener('click', onClick);
  return b;
}

function buildToolbox(
  def: ChallengeDef,
  onDrag: (item: ToolItem, e: PointerEvent, btn: HTMLElement) => void,
  onKeyboard: (item: ToolItem) => void,
): HTMLElement {
  const list = h('div', { class: 'toolbox-items' });
  for (const item of def.toolbox) {
    const label = item.kind === 'led' ? 'Red LED' : item.unmarked ? `Resistor ${item.unmarked}` : formatOhms(item.ohms);
    const btn = h('button', { class: 'tool', type: 'button', title: `${label}: drag onto the breadboard, or tap to drop it in a free spot` });
    btn.append(item.kind === 'led' ? ledIcon() : resistorIcon(item.ohms, item.unmarked), h('span', {}, label));
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      onDrag(item, e, btn);
    });
    btn.addEventListener('click', (e) => {
      if (e.detail === 0) onKeyboard(item);
    });
    list.append(btn);
  }
  const tips: HTMLElement[] = [];
  if (def.toolbox.length > 0) tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, 'Wires:'), ' drag from one hole to another.'));
  if (def.meter) tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, 'Meter:'), ' click the dial, drag the probe tips into holes.'));
  return h(
    'aside',
    { class: `toolbox${def.toolbox.length === 0 ? ' empty' : ''}`, 'aria-label': 'Parts bin' },
    h('div', { class: 'toolbox-title' }, 'Parts bin'),
    def.toolbox.length > 0 ? list : h('div', { class: 'toolbox-tip' }, 'No parts needed this time.'),
    ...tips,
  );
}

function resistorIcon(ohms: number, unmarked?: string): SVGSVGElement {
  const xs = [14, 20, 26, 35];
  const svg = s(
    'svg',
    { width: 52, height: 18, viewBox: '0 0 52 18', 'aria-hidden': 'true' },
    s('line', { x1: 0, y1: 9, x2: 52, y2: 9, stroke: '#9A9A9A', 'stroke-width': 2 }),
    s('rect', { x: 9, y: 2, width: 34, height: 14, rx: 7, fill: '#D9B77A' }),
  );
  if (unmarked) {
    svg.append(s('text', { x: 26, y: 13, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#5A4630' }, unmarked));
  } else {
    resistorBands(ohms).forEach((b, i) => svg.append(s('rect', { x: xs[i], y: 2, width: 3.5, height: 14, fill: b.color })));
  }
  return svg;
}

function ledIcon(): SVGSVGElement {
  return s(
    'svg',
    { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
    s('line', { x1: 21, y1: 16, x2: 21, y2: 26, stroke: '#9A9A9A', 'stroke-width': 2 }),
    s('line', { x1: 31, y1: 16, x2: 31, y2: 22, stroke: '#9A9A9A', 'stroke-width': 2 }),
    s('rect', { x: 16, y: 14, width: 20, height: 4, rx: 1, fill: '#B8261A' }),
    s('path', { d: 'M18 14 V8 A8 8 0 0 1 34 8 V14 Z', fill: '#E0402E' }),
  );
}

function knowledgeCarousel(def: ChallengeDef): HTMLElement {
  let index = 0;
  const title = h('h3', {});
  const body = h('div', { class: 'knowledge-body' });
  const dots = h('div', { class: 'dots' });
  const show = (i: number): void => {
    index = (i + def.knowledge.length) % def.knowledge.length;
    const card = def.knowledge[index];
    title.textContent = card.title;
    body.replaceChildren(fragment(card.html));
    dots.replaceChildren(...def.knowledge.map((_, k) => h('span', { class: k === index ? 'dot on' : 'dot', 'aria-hidden': 'true' })));
  };
  const prev = iconButton(ICONS.chevronLeft, 'Previous card', () => show(index - 1), { cls: 'small' });
  const next = iconButton(ICONS.chevronRight, 'Next card', () => show(index + 1), { cls: 'small' });
  show(0);
  return h(
    'div',
    { class: 'card knowledge' },
    h('div', { class: 'card-head' }, h('div', { class: 'card-kicker' }, 'Knowledge'), h('div', { class: 'spacer' }), prev, dots, next),
    title,
    body,
  );
}
