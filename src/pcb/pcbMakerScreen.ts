import { track } from '../analytics';
import type { Screen } from '../challenge/challengeScreen';
import { calculatorButton } from '../ui/calculator';
import { iconButton, modal, topbar } from '../ui/chrome';
import { fragment, h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { drc, LAYER_NAMES, type Board } from './model';
import { pcbHint } from './pcbChallenges';
import { clearMaker, heapBoard, MAKER_SIZE, saveMaker, type MakerCircuit, type MakerKit, type MakerSave } from './pcbMaker';
import { PcbView } from './pcbView';

export interface MakerNav {
  toMenu(): void;
  toMap(): void;
}

/** The PCB Maker: lay out any circuit met so far on a board of your size, with every tool unlocked. */
export function pcbMakerScreen(kit: MakerKit, saved: MakerSave | null, nav: MakerNav): Screen {
  let circuit: MakerCircuit = kit.circuits.find((c) => c.id === saved?.circuit) ?? kit.circuits[0];
  const startBoard = saved && saved.circuit === circuit.id ? saved.board : heapBoard(circuit);

  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  let toastTimer = 0;
  const toast = (text: string): void => {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  };

  let view = makeView(startBoard);
  const viewSlot = h('div', { class: 'pcb-maker-slot' }, view.el);

  function makeView(board: Board): PcbView {
    const v = new PcbView(board, { tools: kit.tools, netlist: circuit.netlist, currents: circuit.currents, onChange: () => update(), toast });
    v.stage.append(toastEl, hintEl);
    return v;
  }

  /** A new circuit means a new netlist: the editor starts afresh. */
  function load(next: MakerCircuit, board: Board): void {
    circuit = next;
    view.destroy();
    view = makeView(board);
    viewSlot.replaceChildren(view.el);
    update();
    requestAnimationFrame(() => view.fit());
  }

  const sizeEl = h('span', { class: 'panel-sub' });
  const resize = (dw: number, dh: number): void => {
    const b = view.board;
    const w = Math.min(MAKER_SIZE.max, Math.max(MAKER_SIZE.min, b.w + dw));
    const hh = Math.min(MAKER_SIZE.max, Math.max(MAKER_SIZE.min, b.h + dh));
    if (w === b.w && hh === b.h) return;
    view.setBoard({ ...(JSON.parse(JSON.stringify(b)) as Board), w, h: hh });
    requestAnimationFrame(() => view.fit());
  };
  const step = MAKER_SIZE.step;
  const sizeBtn = (text: string, title: string, run: () => void): HTMLButtonElement => {
    const b = h('button', { class: 'btn small maker-size', type: 'button', title, 'aria-label': title }, text);
    b.addEventListener('click', run);
    return b;
  };

  const clearBtn = iconButton(
    ICONS.reset,
    'Start this circuit again: every part back beside the board, every track gone',
    () => {
      modal([h('h2', {}, 'Start the board again?'), h('p', {}, 'Every track, via and zone goes, and the parts go back beside the board. The board size stays.')], [
        { label: 'Cancel', onClick: () => undefined },
        { label: 'Start again', primary: true, onClick: () => load(circuit, heapBoard(circuit, view.board.w, view.board.h)) },
      ]);
    },
    { text: 'Clear', cls: 'small' },
  );

  const panel = h(
    'section',
    { class: 'panel pcb-panel', 'aria-label': 'PCB Maker' },
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, 'PCB Maker'),
      sizeEl,
      h('div', { class: 'spacer' }),
      h('span', { class: 'muted small' }, 'Width'),
      sizeBtn('−', `Board ${step} mm narrower`, () => resize(-step, 0)),
      sizeBtn('+', `Board ${step} mm wider`, () => resize(step, 0)),
      h('span', { class: 'muted small' }, 'Height'),
      sizeBtn('−', `Board ${step} mm lower`, () => resize(0, -step)),
      sizeBtn('+', `Board ${step} mm taller`, () => resize(0, step)),
      clearBtn,
    ),
    viewSlot,
  );

  // The circuit picker: every circuit laid out in a PCB challenge so far.
  const picker = h('select', { class: 'maker-picker', 'aria-label': 'Circuit' }) as HTMLSelectElement;
  for (const c of kit.circuits) picker.append(h('option', { value: c.id }, `${c.title} (${c.footprints.length} parts)`));
  picker.value = circuit.id;
  picker.addEventListener('change', () => {
    const next = kit.circuits.find((c) => c.id === picker.value)!;
    const go = (): void => load(next, heapBoard(next));
    if (view.board.tracks.length || view.board.vias.length || view.board.zones?.length) {
      modal([h('h2', {}, `Lay out ${next.title}?`), h('p', {}, 'The board you are working on is replaced by the new circuit’s parts.')], [
        { label: 'Cancel', onClick: () => (picker.value = circuit.id) },
        { label: 'Replace', primary: true, onClick: go },
      ]);
    } else go();
  });

  const t = kit.tools;
  const toolNames = [
    `Route tracks on ${t.layers.map((l) => LAYER_NAMES[l]).join(' and ')}`,
    'Move and turn parts',
    ...(t.vias ? ['Vias'] : []),
    ...(t.zones ? ['Copper zones (pours)'] : []),
    ...(t.thermal ? ['Thermal reliefs or solid pads'] : []),
    ...(t.widths ? ['Track widths (W)'] : []),
  ];
  const checkList = h('ul', { class: 'goals' });
  const footer = h(
    'footer',
    { class: 'challenge-info' },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, 'PCB Maker'),
      h('h2', {}, 'Lay out your own board'),
      h('p', {}, 'Pick a circuit you have met, size the board as you like, and lay it out your way. Nothing is graded; the board is kept for next time.'),
      h('div', { class: 'desk-row' }, h('span', { class: 'desk-label' }, 'Circuit'), picker),
      h('p', { class: 'muted' }, `${kit.circuits.length} circuit${kit.circuits.length === 1 ? '' : 's'} so far. Every PCB challenge you finish adds its circuit, every PCB hex its tools.`),
    ),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, 'Your tools'), h('ul', { class: 'maker-tools' }, ...toolNames.map((x) => h('li', {}, x)))),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, 'Board check'), checkList),
  );

  const el = h(
    'div',
    { class: 'screen challenge-screen pcb-screen' },
    topbar({
      crumbs: ['Map', 'PCB Maker'],
      onHome: nav.toMenu,
      extra: [iconButton(ICONS.map, 'Back to the map', () => nav.toMap(), { text: 'Map' }), calculatorButton()],
      devRestart: {
        title: 'Dev mode: empty the PCB Maker (the rest of the game stays)',
        run: () => {
          clearMaker();
          load(kit.circuits[0], heapBoard(kit.circuits[0]));
          picker.value = kit.circuits[0].id;
        },
      },
    }),
    h('main', { class: 'workbench pcb-workbench' }, panel),
    footer,
  );

  function update(): void {
    const board = view.board;
    sizeEl.textContent = `${board.w} × ${board.h} mm, ${t.layers.length === 2 ? 'two layers' : 'top copper'}`;
    const report = drc(board, circuit.netlist);
    const ctx = { board, netlist: circuit.netlist, report };
    const placed = board.footprints.every((f) => !report.errors.some((e) => e.kind === 'edge' && e.text === `${f.ref} is not on the board`));
    const errs = report.errors.filter((e) => !(e.kind === 'edge' && / is not on the board$/.test(e.text))).length;
    const rows: [boolean, string][] = [
      [placed, placed ? 'Every part on the board' : 'Parts still waiting beside the board'],
      [report.unrouted.length === 0, report.unrouted.length ? `${report.unrouted.length} connection${report.unrouted.length === 1 ? '' : 's'} to route` : 'Every connection routed'],
      [errs === 0, errs ? `${errs} DRC problem${errs === 1 ? '' : 's'}` : 'DRC clean'],
    ];
    checkList.replaceChildren(...rows.map(([ok, text]) => h('li', { class: ok ? 'met' : '' }, fragment(ok ? ICONS.check : ICONS.circle), h('span', {}, text))));
    const hint = pcbHint(ctx, t);
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.level === 'good' ? 'Placed, routed and DRC clean: ready to send to a board house.' : hint.text));
    saveMaker({ circuit: circuit.id, board });
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, .calculator')) return;
    if (view.key(e)) e.preventDefault();
  };
  document.addEventListener('keydown', onKey);

  track('pcb-maker-open');
  update();
  requestAnimationFrame(() => view.fit());

  return {
    el,
    destroy() {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(toastTimer);
      view.destroy();
    },
  };
}
