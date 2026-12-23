import { track } from '../analytics';
import type { Screen } from '../challenge/challengeScreen';
import { calculatorButton } from '../ui/calculator';
import { iconButton, modal, topbar } from '../ui/chrome';
import { linkPartNumbers } from '../ui/datasheet';
import { fragment, h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { FOOTPRINTS } from './footprints';
import { drc, LAYER_NAMES, notOnBoard, type Board } from './model';
import { pcbHint } from './pcbChallenges';
import { projectButtons } from '../ui/projectButtons';
import { clearMaker, emptyMaker, MAKER_SIZE, makerProject, readMakerProject, saveMaker, type LibraryPart, type MakerKit, type MakerSave } from './pcbMaker';
import { PcbView } from './pcbView';
import { readNets, type Schematic } from './schematic';
import { SchEditor } from './schEditor';
import { csPlural, t } from '../i18n';

import { challengesButton, type OpenPractice } from '../practice/practiceUi';

export interface MakerNav {
  toMenu(): void;
  toMap(): void;
  /** Open the maker again from its saved state (after Dev: Restart). */
  reopen(): void;
  /** One of the PCB Maker's sandbox challenges, or the maker itself (no id). */
  toPractice?: OpenPractice;
}

/**
 * The PCB Maker, KiCad style: the schematic on the left, the board on the right. The board follows
 * the schematic: a symbol's footprint waits beside the board, wires become the ratsnest.
 */
/** How far the divider between schematic and board may go, as the schematic's share of the width. */
const SPLIT_MIN = 0.25;
const SPLIT_MAX = 0.75;
const SPLIT_KEY = 'embedded-path/pcb-maker-split';

function loadSplit(): number {
  try {
    const v = Number(localStorage.getItem(SPLIT_KEY));
    return v > 0 && v < 1 ? v : 0.5;
  } catch {
    return 0.5;
  }
}

function saveSplit(v: number): void {
  try {
    if (Math.abs(v - 0.5) < 0.005) localStorage.removeItem(SPLIT_KEY);
    else localStorage.setItem(SPLIT_KEY, String(v));
  } catch {
    // Not kept: no harm.
  }
}

export function pcbMakerScreen(kit: MakerKit, saved: MakerSave | null, nav: MakerNav): Screen {
  const start = saved ?? emptyMaker();
  const tools = kit.tools;

  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  let toastTimer = 0;
  const toast = (text: string): void => {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  };
  const schToast = h('div', { class: 'toast', role: 'status', hidden: true });
  let schToastTimer = 0;
  const toastSch = (text: string): void => {
    schToast.textContent = text;
    schToast.hidden = false;
    window.clearTimeout(schToastTimer);
    schToastTimer = window.setTimeout(() => (schToast.hidden = true), 2600);
  };
  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const schHint = h('div', { class: 'hint info', role: 'status' });

  let ready = false;
  const view = new PcbView(start.board, { tools, netlist: readNets(start.sch).netlist, onChange: () => ready && update(), toast, onSelect: (ref) => sch.selectRef(ref) });
  view.stage.append(toastEl, hintEl);
  const sch: SchEditor = new SchEditor(start.sch, {
    library: () => openLibrary(),
    onChange: (s, nets) => {
      const before = view.board.footprints.length;
      view.syncFootprints(s.symbols);
      // New footprints wait beside the board: bring them into view while the player is drawing.
      if (view.board.footprints.length > before && active === 'sch') requestAnimationFrame(() => view.fit());
      view.setNetlist(nets.netlist);
      update();
    },
    onSelect: (ref) => view.selectRef(ref),
    toast: toastSch,
  });
  sch.stage.append(schToast, schHint);
  view.syncFootprints(start.sch.symbols);
  ready = true;

  /** The last part picked, so the library opens on it again. */
  let lastPick = kit.library[0]?.fp ?? '';

  /** KiCad's symbol chooser, small: a filter, the list, a value; double-click places. */
  function openLibrary(): void {
    if (document.querySelector('dialog[open]')) return;
    let pick: LibraryPart = kit.library.find((p) => p.fp === lastPick) ?? kit.library[0];
    let value = pick.values[0];
    const filter = h('input', { class: 'maker-filter', type: 'search', placeholder: t('Filter: resistor, LED, DIP…', 'Filtr: rezistor, LED, DIP…'), 'aria-label': t('Filter the parts', 'Filtrovat součástky') }) as HTMLInputElement;
    const list = h('ul', { class: 'maker-lib', role: 'listbox', 'aria-label': t('Parts', 'Součástky') });
    const valueSel = h('select', { class: 'maker-picker', 'aria-label': t('Value', 'Hodnota') }) as HTMLSelectElement;
    let close: () => void = () => undefined;
    const place = (): void => {
      close();
      lastPick = pick.fp;
      setActive('sch');
      sch.startSymbol(pick.fp, value);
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
            { class: 'maker-lib-item', role: 'option', 'aria-selected': String(p === pick), tabindex: 0, title: t('Double-click to place', 'Dvojklikem umístíš') },
            h('span', { class: 'maker-lib-title' }, d.title),
            h('span', { class: 'maker-lib-meta' }, t(`Footprint ${d.lib} · ${d.pads.length} pads, ${d.smd ? 'SMD' : 'through-hole'}`, `Pouzdro ${d.lib} · ${d.pads.length} ${csPlural(d.pads.length, 'ploška', 'plošky', 'plošek')}, ${d.smd ? 'SMD' : 'vývodové'}`)),
            linkPartNumbers(h('span', { class: 'maker-lib-meta' }, t(`Met as: ${p.values.join(', ')}`, `Známá jako: ${p.values.join(', ')}`))),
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
        h('div', { class: 'modal-kicker' }, t('Library', 'Knihovna')),
        h('h2', {}, t('Add a symbol', 'Přidat značku')),
        h('p', { class: 'muted small' }, t('Double-click a part, then move it on the schematic and tap to put it down (R or Space turns it). Its footprint appears beside the board. Every PCB challenge you finish adds its parts here.', 'Dvojklikni na součástku, přesuň ji ve schématu a ťuknutím ji polož (R nebo mezerník ji otočí). Její pouzdro se objeví vedle desky. Každá dokončená výzva DPS sem přidá své součástky.')),
        filter,
        list,
        h('div', { class: 'desk-row' }, h('span', { class: 'desk-label' }, t('Value', 'Hodnota')), valueSel),
      ],
      [
        { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
        { label: t('Place', 'Umístit'), primary: true, onClick: () => place() },
      ],
    );
    filter.focus();
  }

  // ---------------------------------------------------------------- panels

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
  const clearCopper = iconButton(
    ICONS.reset,
    t('Take every track, via and zone off the board (the parts stay where they are)', 'Odstranit z desky všechny spoje, prokovy a zóny (součástky zůstanou, kde jsou)'),
    () => {
      modal([h('h2', {}, t('Clear the copper?', 'Smazat měď?')), h('p', {}, t('Every track, via and zone goes. The parts stay where they are, and the schematic is not touched.', 'Zmizí všechny spoje, prokovy a zóny. Součástky zůstanou, kde jsou, a schématu se nic nestane.'))], [
        { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
        { label: t('Clear', 'Smazat'), primary: true, onClick: () => view.setBoard({ ...view.board, tracks: [], vias: [], zones: [] }) },
      ]);
    },
    { text: t('Clear', 'Smazat'), cls: 'small' },
  );
  const pcbPanel = h(
    'section',
    { class: 'panel pcb-panel maker-pcb', 'aria-label': t('Board', 'Deska') },
    h(
      'div',
      { class: 'panel-head' },
      h('span', { class: 'panel-title' }, t('PCB', 'DPS')),
      sizeEl,
      h('div', { class: 'spacer' }),
      h('span', { class: 'maker-size-label' }, t('W', 'Š')),
      sizeBtn('−', t(`Board ${step} mm narrower`, `Deska o ${step} mm užší`), () => resize(-step, 0)),
      sizeBtn('+', t(`Board ${step} mm wider`, `Deska o ${step} mm širší`), () => resize(step, 0)),
      h('span', { class: 'maker-size-label' }, t('H', 'V')),
      sizeBtn('−', t(`Board ${step} mm lower`, `Deska o ${step} mm nižší`), () => resize(0, -step)),
      sizeBtn('+', t(`Board ${step} mm taller`, `Deska o ${step} mm vyšší`), () => resize(0, step)),
      clearCopper,
    ),
    view.el,
  );

  const newBtn = iconButton(
    ICONS.reset,
    t('Start a new design: empty schematic and board', 'Začít nový návrh: prázdné schéma i deska'),
    () => {
      modal([h('h2', {}, t('Start a new design?', 'Začít nový návrh?')), h('p', {}, t('The schematic and the board are both emptied.', 'Schéma i deska se vyprázdní.'))], [
        { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
        {
          label: t('Start new', 'Začít nový'),
          primary: true,
          onClick: () => {
            clearMaker();
            nav.reopen();
          },
        },
      ]);
    },
    { text: t('New', 'Nový'), cls: 'small' },
  );
  const schPanel = h(
    'section',
    { class: 'panel sch-panel maker-sch', 'aria-label': t('Schematic', 'Schéma') },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Schematic', 'Schéma')), h('span', { class: 'panel-sub' }, t('the board follows it', 'deska se řídí jím')), h('div', { class: 'spacer' }), newBtn),
    sch.el,
  );

  /** Keys go to the pane last touched; it wears a frame. */
  let active: 'sch' | 'pcb' = 'sch';
  const setActive = (v: 'sch' | 'pcb'): void => {
    active = v;
    schPanel.classList.toggle('maker-active', v === 'sch');
    pcbPanel.classList.toggle('maker-active', v === 'pcb');
  };
  schPanel.addEventListener('pointerdown', () => setActive('sch'), true);
  pcbPanel.addEventListener('pointerdown', () => setActive('pcb'), true);
  setActive('sch');

  const tabSch = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, t('Schematic', 'Schéma'));
  const tabPcb = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, t('PCB', 'DPS'));
  const split = splitter();
  const workbench = h('main', { class: 'workbench maker-workbench', 'data-view': 'sch' }, schPanel, split.el, pcbPanel);
  split.apply(loadSplit(), false);

  /**
   * The divider between the panes: drag it (or arrow keys on it) to give one side more room; the
   * double-click on it (or Enter) shares the width equally again.
   */
  function splitter(): { el: HTMLElement; apply: (f: number, save?: boolean) => void } {
    const bar = h('div', { class: 'maker-split', role: 'separator', tabindex: 0, 'aria-orientation': 'vertical', 'aria-label': t('Drag to share the width between the schematic and the board', 'Tažením rozdělíš šířku mezi schéma a desku'), 'aria-valuemin': 25, 'aria-valuemax': 75, title: t('Drag to resize; double-click for 50/50', 'Tažením změníš velikost; dvojklikem 50/50') }, h('span', { class: 'maker-split-grip' }));
    const apply = (f: number, save = true): void => {
      const v = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, f));
      workbench.style.setProperty('--split-a', `${v}fr`);
      workbench.style.setProperty('--split-b', `${1 - v}fr`);
      bar.setAttribute('aria-valuenow', String(Math.round(v * 100)));
      if (save) saveSplit(v);
    };
    bar.addEventListener('dblclick', () => apply(0.5));
    let drag: number | null = null;
    const fracAt = (x: number): number => {
      const r = workbench.getBoundingClientRect();
      const cs = getComputedStyle(workbench);
      const left = r.left + parseFloat(cs.paddingLeft);
      const inner = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - bar.offsetWidth;
      return (x - left - bar.offsetWidth / 2) / Math.max(1, inner);
    };
    // The drag is followed on the window, so it keeps going over the panes and their canvases.
    const move = (e: PointerEvent): void => {
      if (drag === e.pointerId) apply(fracAt(e.clientX), false);
    };
    const end = (e: PointerEvent): void => {
      if (drag !== e.pointerId) return;
      drag = null;
      bar.classList.remove('dragging');
      document.body.classList.remove('col-resizing');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      apply(fracAt(e.clientX));
    };
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = e.pointerId;
      bar.classList.add('dragging');
      document.body.classList.add('col-resizing');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      // No text selection while dragging; focus by hand, so the arrow keys work on it afterwards.
      e.preventDefault();
      bar.focus();
    });
    bar.addEventListener('keydown', (e) => {
      const now = Number(bar.getAttribute('aria-valuenow')) / 100;
      const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key];
      if (step) apply(now + step);
      else if (e.key === 'Enter' || e.key === 'Home') apply(0.5);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    return { el: bar, apply };
  }
  const showView = (v: 'sch' | 'pcb'): void => {
    workbench.dataset.view = v;
    tabSch.setAttribute('aria-selected', String(v === 'sch'));
    tabPcb.setAttribute('aria-selected', String(v === 'pcb'));
    setActive(v);
    requestAnimationFrame(() => (v === 'sch' ? sch.fit() : view.fit()));
  };
  tabSch.addEventListener('click', () => showView('sch'));
  tabPcb.addEventListener('click', () => showView('pcb'));

  const toolNames = [
    t('Schematic: symbols (A), power (P), wires (W)', 'Schéma: značky (A), napájení (P), vodiče (W)'),
    t(`Board: route on ${tools.layers.map((l) => LAYER_NAMES[l]).join(' and ')}`, `Deska: spoje na ${tools.layers.map((l) => LAYER_NAMES[l]).join(' a ')}`),
    ...(tools.vias ? [t('Vias', 'Prokovy')] : []),
    ...(tools.zones ? [t(`Copper zones${tools.thermal ? ', thermal or solid' : ''}`, `Měděné zóny${tools.thermal ? ', s tepelnými propojkami nebo plné' : ''}`)] : []),
    ...(tools.widths ? [t('Track widths: pick one, or your own (W)', 'Šířky spojů: vyber jednu, nebo vlastní (W)')] : []),
    ...(tools.grids ? [t('Grids: pick one, or your own (N)', 'Mřížky: vyber jednu, nebo vlastní (N)')] : []),
    ...(tools.boardSetup ? [t('Board Setup: copper to board edge', 'Nastavení desky: měď k okraji desky')] : []),
  ];
  const checkList = h('ul', { class: 'goals' });
  const footer = h(
    'footer',
    { class: 'challenge-info' },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, t('PCB Maker', 'Návrhář DPS')),
      h('h2', {}, t('Your own design', 'Tvůj vlastní návrh')),
      h('p', {}, t('Draw the circuit on the left, lay out the board on the right: each symbol’s footprint waits beside the board, and the wires become its ratsnest. Nothing is graded; both are kept for next time.', 'Vlevo nakresli obvod, vpravo navrhni desku: pouzdro každé značky čeká vedle desky a z vodičů se stanou vzdušné spoje (ratsnest). Nic se nehodnotí; obojí zůstane uložené na příště.')),
      h('p', { class: 'muted' }, t(`${kit.library.length} part${kit.library.length === 1 ? '' : 's'} in the library. Every PCB challenge you finish adds its parts, every PCB hex its tools.`, `${kit.library.length} ${csPlural(kit.library.length, 'součástka', 'součástky', 'součástek')} v knihovně. Každá dokončená výzva DPS přidá své součástky, každý hex DPS své nástroje.`)),
    ),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Your tools', 'Tvoje nástroje')), h('ul', { class: 'maker-tools' }, ...toolNames.map((x) => h('li', {}, x)))),
    h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Design check', 'Kontrola návrhu')), checkList),
  );

  const el = h(
    'div',
    { class: 'screen challenge-screen pcb-screen maker-screen' },
    topbar({
      crumbs: [t('Map', 'Mapa'), t('PCB Maker', 'Návrhář DPS')],
      lead: nav.toPractice ? [challengesButton('pcb', nav.toPractice)] : [],
      onHome: nav.toMenu,
      extra: [
        // Save the design to a file, open one.
        ...projectButtons({
          kind: 'pcb-maker',
          data: () => makerProject({ sch: sch.sch, board: view.board }),
          isEmpty: () => sch.sch.symbols.length === 0 && sch.sch.wires.length === 0 && sch.sch.power.length === 0,
          read: (data) => {
            const r = readMakerProject(data);
            return {
              skipped: r.skipped,
              apply: () => {
                saveMaker(r.save);
                nav.reopen();
              },
            };
          },
          toast,
        }),
        iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') }),
        calculatorButton(),
      ],
      devRestart: {
        title: t('Dev mode: empty the PCB Maker (the rest of the game stays)', 'Vývojářský režim: vyprázdnit Návrhář DPS (zbytek hry zůstane)'),
        run: () => {
          clearMaker();
          nav.reopen();
        },
      },
    }),
    h('div', { class: 'view-tabs', role: 'tablist' }, tabSch, tabPcb),
    workbench,
    footer,
  );

  function update(): void {
    const board = view.board;
    const s: Schematic = sch.sch;
    const nets = sch.nets;
    sizeEl.textContent = `${board.w} × ${board.h} mm`;
    const report = drc(board, nets.netlist);
    const off = board.footprints.filter((f) => report.errors.some((e) => e.kind === 'edge' && e.text === notOnBoard(f.ref))).map((f) => f.ref);
    const errs = report.errors.filter((e) => !(e.kind === 'edge' && e.text.endsWith(notOnBoard('')))).length;
    const n = s.symbols.length;
    const rows: [boolean, string][] = [
      [n > 0 && nets.unconnected.length === 0 && nets.clashes.length === 0, n === 0 ? t('Schematic: no symbols yet', 'Schéma: zatím žádné značky') : nets.clashes.length ? t(`Schematic: ${nets.clashes[0].join(' and ')} wired together`, `Schéma: ${nets.clashes[0].join(' a ')} propojené dohromady`) : nets.unconnected.length ? t(`Schematic: unconnected pins ${nets.unconnected.join(', ')}`, `Schéma: nezapojené piny ${nets.unconnected.join(', ')}`) : t('Schematic: every pin wired', 'Schéma: všechny piny zapojené')],
      [n > 0 && off.length === 0, n === 0 ? t('Board: no parts yet', 'Deska: zatím žádné součástky') : off.length ? t(`Board: ${off.join(', ')} still beside the board`, `Deska: ${off.join(', ')} pořád vedle desky`) : t('Board: every part placed', 'Deska: všechny součástky umístěné')],
      [n > 0 && report.unrouted.length === 0, report.unrouted.length ? t(`Board: ${report.unrouted.length} connection${report.unrouted.length === 1 ? '' : 's'} to route`, `Deska: ${csPlural(report.unrouted.length, 'zbývá', 'zbývají', 'zbývá')} ${report.unrouted.length} spojení k natažení`) : t('Board: every connection routed', 'Deska: všechna spojení natažená')],
      [errs === 0, errs ? t(`Board: ${errs} DRC problem${errs === 1 ? '' : 's'}`, `Deska: ${errs} ${csPlural(errs, 'problém', 'problémy', 'problémů')} DRC`) : t('Board: DRC clean', 'Deska: DRC bez chyb')],
    ];
    checkList.replaceChildren(...rows.map(([ok, text]) => h('li', { class: ok ? 'met' : '' }, fragment(ok ? ICONS.check : ICONS.circle), h('span', {}, text))));

    schHint.style.display = n > 0 ? 'none' : '';
    schHint.replaceChildren(fragment(ICONS.info), h('span', {}, t('Start here: Symbol (A) adds a part, Wire (W) joins pins, Power (P) adds GND or +V. The board on the right follows.', 'Začni tady: Značka (A) přidá součástku, Vodič (W) spojí piny, Napájení (P) přidá GND nebo +V. Deska vpravo se přizpůsobí.')));
    const hint = n === 0 ? { level: 'info', text: t('Parts arrive here from the schematic: add a symbol on the left first.', 'Součástky sem přicházejí ze schématu: nejdřív vlevo přidej značku.') } : pcbHint({ board, netlist: nets.netlist, report }, tools);
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.level === 'good' ? t('Placed, routed and DRC clean: ready to send to a board house.', 'Rozmístěno, propojeno a DRC bez chyb: připraveno k odeslání výrobci desek.') : hint.text));
    saveMaker({ sch: s, board });
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, .calculator')) return;
    if ((active === 'sch' ? sch.key(e) : view.key(e))) e.preventDefault();
  };
  document.addEventListener('keydown', onKey);

  track('pcb-maker-open');
  update();
  requestAnimationFrame(() => {
    sch.fit();
    view.fit();
  });

  return {
    el,
    destroy() {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(toastTimer);
      window.clearTimeout(schToastTimer);
      sch.destroy();
      view.destroy();
    },
  };
}
