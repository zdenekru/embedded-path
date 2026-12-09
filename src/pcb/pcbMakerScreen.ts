import { track } from '../analytics';
import type { Screen } from '../challenge/challengeScreen';
import { calculatorButton } from '../ui/calculator';
import { iconButton, modal, topbar } from '../ui/chrome';
import { linkPartNumbers } from '../ui/datasheet';
import { fragment, h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { FOOTPRINTS } from './footprints';
import { drc, LAYER_NAMES, type Board } from './model';
import { clearMaker, emptyBoard, MAKER_SIZE, saveMaker, type LibraryPart, type MakerKit, type MakerSave } from './pcbMaker';
import { PcbView } from './pcbView';

export interface MakerNav {
  toMenu(): void;
  toMap(): void;
}

/** The PCB Maker: an empty board, a library of every footprint met so far, and every tool unlocked. */
export function pcbMakerScreen(kit: MakerKit, saved: MakerSave | null, nav: MakerNav): Screen {
  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  let toastTimer = 0;
  const toast = (text: string): void => {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  };

  const t = kit.tools;
  const view = new PcbView(saved?.board ?? emptyBoard(), { tools: t, netlist: {}, onChange: () => update(), toast, library: () => openLibrary() });
  view.stage.append(toastEl, hintEl);

  /** The last part picked, so the library opens on it again. */
  let lastPick = kit.library[0]?.fp ?? '';

  /** KiCad's footprint chooser, small: a filter, the list, a value; double-click places. */
  function openLibrary(): void {
    if (document.querySelector('dialog[open]')) return;
    let pick: LibraryPart = kit.library.find((p) => p.fp === lastPick) ?? kit.library[0];
    let value = pick.values[0];
    const filter = h('input', { class: 'maker-filter', type: 'search', placeholder: 'Filter: resistor, LED, DIP…', 'aria-label': 'Filter the parts' }) as HTMLInputElement;
    const list = h('ul', { class: 'maker-lib', role: 'listbox', 'aria-label': 'Parts' });
    const valueSel = h('select', { class: 'maker-picker', 'aria-label': 'Value' }) as HTMLSelectElement;
    let close: () => void = () => undefined;
    const place = (): void => {
      close();
      lastPick = pick.fp;
      view.startPlacing(pick.fp, value);
    };
    const paintValues = (): void => {
      valueSel.replaceChildren(...pick.values.map((v) => h('option', { value: v }, v)));
      valueSel.value = value;
    };
    valueSel.addEventListener('change', () => (value = valueSel.value));
    const paint = (): void => {
      const q = filter.value.trim().toLowerCase();
      const shown = kit.library.filter((p) => {
        const d = FOOTPRINTS[p.fp];
        return !q || `${d.title} ${d.lib} ${p.values.join(' ')}`.toLowerCase().includes(q);
      });
      list.replaceChildren(
        ...shown.map((p) => {
          const d = FOOTPRINTS[p.fp];
          const li = h(
            'li',
            { class: 'maker-lib-item', role: 'option', 'aria-selected': String(p === pick), tabindex: 0, title: 'Double-click to place' },
            h('span', { class: 'maker-lib-title' }, d.title),
            h('span', { class: 'maker-lib-meta' }, `${d.lib} · ${d.pads.length} pads, ${d.smd ? 'SMD' : 'through-hole'}`),
            linkPartNumbers(h('span', { class: 'maker-lib-meta' }, `Met as: ${p.values.join(', ')}`)),
          );
          const choose = (): void => {
            pick = p;
            value = p.values[0];
            paintValues();
            for (const x of list.children) x.setAttribute('aria-selected', String(x === li));
          };
          li.addEventListener('click', choose);
          li.addEventListener('dblclick', () => {
            choose();
            place();
          });
          li.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              choose();
              place();
            }
          });
          return li;
        }),
      );
    };
    filter.addEventListener('input', paint);
    paint();
    paintValues();
    close = modal(
      [
        h('div', { class: 'modal-kicker' }, 'Library'),
        h('h2', {}, 'Place a part'),
        h('p', { class: 'muted small' }, 'Double-click a part, then move it on the board and tap to put it down. R or Space turns it, Esc puts it back. Every PCB challenge you finish adds its parts here.'),
        filter,
        list,
        h('div', { class: 'desk-row' }, h('span', { class: 'desk-label' }, 'Value'), valueSel),
      ],
      [
        { label: 'Cancel', onClick: () => undefined },
        { label: 'Place', primary: true, onClick: () => place() },
      ],
    );
    filter.focus();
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
    'Empty the board: every part and track goes',
    () => {
      modal([h('h2', {}, 'Empty the board?'), h('p', {}, 'Every part, track and via goes. The board size stays.')], [
        { label: 'Cancel', onClick: () => undefined },
        { label: 'Empty it', primary: true, onClick: () => view.setBoard(emptyBoard(view.board.w, view.board.h)) },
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
    view.el,
  );

  const toolNames = [
    'Place parts from the library (A), turn them (R, Space), delete them',
    `Route tracks on ${t.layers.map((l) => LAYER_NAMES[l]).join(' and ')}`,
    ...(t.vias ? ['Vias'] : []),
    ...(t.widths ? ['Track widths (W)'] : []),
    ...(t.grids ? ['Finer grids (N)'] : []),
  ];
  const checkList = h('ul', { class: 'goals' });
  const footer = h(
    'footer',
    { class: 'challenge-info' },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, 'PCB Maker'),
      h('h2', {}, 'Your own board'),
      h('p', {}, 'Place parts from the library, size the board, and route it your way: copper that touches is one net. Nothing is graded; the board is kept for next time.'),
      h('p', { class: 'muted' }, `${kit.library.length} part${kit.library.length === 1 ? '' : 's'} in the library. Every PCB challenge you finish adds its parts, every PCB hex its tools.`),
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
          view.setBoard(emptyBoard());
          requestAnimationFrame(() => view.fit());
        },
      },
    }),
    h('main', { class: 'workbench pcb-workbench' }, panel),
    footer,
  );

  function update(): void {
    const board = view.board;
    sizeEl.textContent = `${board.w} × ${board.h} mm, ${t.layers.length === 2 ? 'two layers' : 'top copper'}`;
    const report = drc(board, {});
    const off = board.footprints.filter((f) => report.errors.some((e) => e.kind === 'edge' && e.text === `${f.ref} is not on the board`)).map((f) => f.ref);
    const errs = report.errors.length;
    const n = board.footprints.length;
    const rows: [boolean, string][] = [
      [n > 0 && off.length === 0, n === 0 ? 'No parts yet' : off.length ? `Off the board: ${off.join(', ')}` : `${n} part${n === 1 ? '' : 's'} on the board`],
      [errs === 0, errs ? `${errs} DRC problem${errs === 1 ? '' : 's'}` : 'DRC clean'],
    ];
    checkList.replaceChildren(...rows.map(([ok, text]) => h('li', { class: ok ? 'met' : '' }, fragment(ok ? ICONS.check : ICONS.circle), h('span', {}, text))));
    const first = report.errors[0];
    const hint =
      n === 0
        ? { level: 'info', text: 'An empty board. Place part (A) opens the library: double-click a part, move it onto the board and tap. R or Space turns it.' }
        : first
          ? { level: 'warn', text: `DRC: ${first.text}.` }
          : { level: 'good', text: 'DRC clean. Route your tracks (X): copper that touches is one net, so mind the gaps.' };
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.text));
    saveMaker({ board });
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
