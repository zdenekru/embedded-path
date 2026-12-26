/**
 * A cabinet challenge (Automation): parts bin on the left, the cabinet with its DIN rails in the
 * middle, the schematic on the right; the brief, knowledge and goals underneath.
 */

import { track } from '../analytics';
import { knowledgeCarousel, type ChallengeNav, type Screen } from '../challenge/challengeScreen';
import { DEV_MODE } from '../devMode';
import { t } from '../i18n';
import { challengeCode, nextChallenge, type HexDef } from '../map/hexes';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { fragment, h, s } from '../ui/dom';
import { iconButton, modal, topbar, type ModalAction, addNextButton } from '../ui/chrome';
import { ICONS } from '../ui/icons';
import { playChime, playClick, playFuse, setMotorHum } from '../ui/sound';
import { PanZoom } from '../views/panzoom';
import { COLOR, COLORS, JUMPER_POLES, PARTS, SIZES, hasLever, isBreaker, isJumper, isQuad, isTerminal, jumperPn, mm2, size, termLabel, type PartType, type WireColor } from './parts';
import {
  RAIL_COUNT, addDevice, addWire, bridgeOver, bridged, clampFull, devName, devW, freeSpot, freshCabinet, jumperSpot, refitStrips, removeDevice, settleParts, splitKey,
  type CabinetState, type Device,
} from './model';
import { kindName, simulate, wireChecks, type SimResult } from './sim';
import { BOUNDS, RAILS, RX0, SC, drawCabinet, geom, pad, railAt, useRails, type Floating } from './cabinetDraw';
import { SHEET, SNAP, drawSchematic, type SchDraw } from './schematicDraw';
import type { CabinetChallengeDef } from './rlyChallenges';
import { cabinetProject, readCabinetProject } from './project';
import { projectButtons } from '../ui/projectButtons';
import { SANDBOX_NAMES, practiceCode, practiceKicker } from '../practice/practice';
import { challengesButton, practiceBefore, practiceDone, unlockNote } from '../practice/practiceUi';

/** The cabinet as the player left it, one per challenge (the setup comes from the def). */
const saveKey = (id: string): string => `embedded-path/cabinet/${id}`;
function loadCabinet(def: CabinetChallengeDef): CabinetState | null {
  try {
    const raw = localStorage.getItem(saveKey(def.id));
    if (!raw) return null;
    const st = JSON.parse(raw) as CabinetState;
    if (!Array.isArray(st.devs) || !Array.isArray(st.wires)) return null;
    // A cabinet kept from before the challenge changed: what no longer fits goes.
    const rails = def.setup.rails ?? RAIL_COUNT;
    const ids = new Set(def.setup.strips.flatMap((x) => x.terms.map((y) => y.id)));
    const devs = st.devs.filter((d) => d.rail < rails && (!d.fixed || ids.has(d.id)) && d.type in PARTS);
    const keep = new Set(devs.map((d) => d.id));
    const wires = st.wires.filter((w) => keep.has(w.a.split('.')[0]) && keep.has(w.b.split('.')[0]));
    if (def.setup.strips.some((x) => x.terms.some((y) => !keep.has(y.id)))) return null;
    const kept: CabinetState = { ...st, devs, wires, schRot: st.schRot ?? {}, setup: def.setup, feed: false, fuse: false, dcFault: false, inputs: {}, alarms: [] };
    refitStrips(kept);
    return kept;
  } catch {
    return null;
  }
}
function saveCabinet(def: CabinetChallengeDef, st: CabinetState): void {
  try {
    const { setup: _setup, ...rest } = st;
    localStorage.setItem(saveKey(def.id), JSON.stringify(rest));
  } catch {
    /* storage full or off: the cabinet just is not kept */
  }
}
export function forgetCabinet(id: string): void {
  try {
    localStorage.removeItem(saveKey(id));
  } catch {
    /* nothing kept */
  }
}

type Drag =
  | { kind: 'wire'; from: string; x: number; y: number }
  | { kind: 'press'; d: Device }
  | { kind: 'dev'; d: Device; dx: number; dy: number; sx: number; sy: number; moved: boolean }
  | { kind: 'new'; type: PartType; sx: number; sy: number; moved: boolean; at: Floating | null }
  | { kind: 'piece'; key: string; sx: number; sy: number; fx: number; fy: number; moved: boolean }
  | { kind: 'seg'; wire: string; dir: 'h' | 'v'; moved: boolean; sx: number; sy: number };

type Sel = { kind: 'dev' | 'wire'; id: string } | null;

/** What a press in the cabinet can hit; anything else is empty space (pan, or a tap that clears the selection). */
const CAB_HITS = '[data-term], [data-act], [data-lock], [data-wire], [data-dev], [data-input], [data-rtest]';

/**
 * A cabinet challenge of a hex; with no hex the Cabinet sandbox (no goals, nothing to finish), or
 * with `practice` one of the Cabinet's sandbox challenges (goals, but no hex).
 */
export function cabinetScreen(def: CabinetChallengeDef, hex: HexDef | null, nav: ChallengeNav, practice = false): Screen {
  /** Goals to meet: a hex's challenge or a sandbox challenge, not the free cabinet. */
  const graded = Boolean(hex) || practice;
  const railCount = def.setup.rails ?? RAIL_COUNT;
  let st: CabinetState = loadCabinet(def) ?? freshCabinet(def.setup);
  // A part may have grown wider since the cabinet was kept: nothing may overlap.
  const settled = settleParts(st, railCount);
  let completedShown = false;
  useRails(railCount);
  /** The schematic piece last tapped (a contactor has several): what Rotate turns. */
  let selPiece: string | null = null;
  let tool: { color: WireColor; cs: number } = { color: 'black', cs: 1.5 };
  let sel: Sel = null;
  let drag: Drag | null = null;
  let sim: SimResult = simulate(st);
  let sch: SchDraw | null = null;

  /* ------------------------------------------------------------ layout */
  const cabG = s('g');
  const cabSvg = s('svg', { class: 'cab-svg', role: 'img', 'aria-label': t('Electrical cabinet with DIN rails', 'Rozvaděč s DIN lištami') }, cabG);
  const schG = s('g');
  const schSvg = s(
    'svg',
    { class: 'cab-sch-svg', role: 'img', 'aria-label': t('Schematic of the cabinet', 'Schéma rozvaděče') },
    s('rect', { class: 'sch-paper', x: -2000, y: -2000, width: 4000, height: 4000 }),
    schG,
  );
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  const feedEl = h('div', { class: 'cab-feed' });
  const binEl = h('div', { class: 'cab-bin' });
  const toolEl = h('div', { class: 'cab-tool' });
  const infoEl = h('div', { class: 'cab-info' });
  const goalsList = h('ul', { class: 'goals' });
  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });

  const btn = (text: string, title: string, run: () => void, cls = ''): HTMLButtonElement => {
    const b = h('button', { class: `btn small ${cls}`, type: 'button', title }, text);
    b.addEventListener('click', run);
    return b;
  };
  const lockAll = btn(t('🔒 Lock all', '🔒 Zamknout vše'), t('Lock every part on its rail', 'Zamknout všechny přístroje na lištách'), () => {
    for (const d of st.devs) d.locked = true;
    update();
  });
  const solution = btn(t('Solution', 'Řešení'), t('Wire the cabinet the way a panel builder would', 'Zapojit rozvaděč tak, jak by to udělal rozvaděčář'), () => {
    st = freshCabinet(def.setup);
    def.solve(st);
    sel = null;
    update();
  }, 'dev');
  const clearBtn = btn(t('Clear', 'Vyčistit'), t('Take everything off the rails and start again', 'Sundat všechno z lišt a začít znovu'), () => {
    st = freshCabinet(def.setup);
    sel = null;
    update();
  }, 'danger');
  const autoLayout = btn(t('Auto layout', 'Rozložit'), t('Put every symbol and wire back where it started', 'Vrátit všechny značky a vodiče na výchozí místa'), () => {
    st.schPos = {};
    st.schRot = {};
    for (const w of st.wires) delete w.sch;
    update();
  });

  const rotateBtn = btn(t('⟳ Rotate', '⟳ Otočit'), t('Turn the selected symbol a quarter (R)', 'Otočit vybranou značku o čtvrt otáčky (R)'), () => rotate());

  // The divider between the cabinet and the schematic: drag it to give one more room.
  const SPLIT_KEY = 'embedded-path/cabinet-split';
  let split = Number(localStorage.getItem(SPLIT_KEY)) || 0.52;
  const splitEl = h('div', { class: 'cab-split', role: 'separator', 'aria-orientation': 'vertical', title: t('Drag to make the cabinet or the schematic bigger', 'Táhni a zvětši rozvaděč nebo schéma') });
  function applySplit(): void {
    workbench.style.setProperty('--cab-a', `${split}fr`);
    workbench.style.setProperty('--cab-b', `${1 - split}fr`);
  }
  splitEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    splitEl.setPointerCapture(e.pointerId);
    splitEl.classList.add('on');
  });
  splitEl.addEventListener('pointermove', (e) => {
    if (!splitEl.hasPointerCapture(e.pointerId)) return;
    const left = workbench.querySelector('.cab-panel')!.getBoundingClientRect().left;
    const right = workbench.querySelector('.cab-right')!.getBoundingClientRect().right;
    split = Math.max(0.2, Math.min(0.8, (e.clientX - left) / (right - left)));
    applySplit();
  });
  const endSplit = (e: PointerEvent): void => {
    if (!splitEl.hasPointerCapture(e.pointerId)) return;
    splitEl.releasePointerCapture(e.pointerId);
    splitEl.classList.remove('on');
    try {
      localStorage.setItem(SPLIT_KEY, String(split));
    } catch {
      /* not kept */
    }
  };
  splitEl.addEventListener('pointerup', endSplit);
  splitEl.addEventListener('pointercancel', endSplit);

  const cabStage = h('div', { class: 'stage cab-stage' }, cabSvg, toastEl, hintEl);
  const schStage = h('div', { class: 'stage cab-sch-stage' }, schSvg);
  const workbench = h(
    'div',
    { class: 'cab-bench', 'data-view': 'cab' },
    h('section', { class: 'panel cab-side' }, h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Parts', 'Přístroje'))), h('div', { class: 'cab-scroll' }, binEl, toolEl), infoEl),
    h(
      'section',
      { class: 'panel cab-panel' },
      h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Cabinet', 'Rozvaděč')), h('span', { class: 'panel-sub' }, `=A1 · ${st.setup.feedText}`), h('div', { class: 'spacer' }), feedEl, lockAll, ...(DEV_MODE && graded ? [solution] : []), clearBtn),
      cabStage,
      h('div', { class: 'cab-foot' }, t('Drag a part onto a rail, slide it along, 🔒 locks it · drag terminal → terminal to wire · tap a part or wire for its details · Space works the selected switch · Delete removes · drop a part on the bin to take it off', 'Přetáhni přístroj na lištu a posouvej ho, 🔒 ho zamkne · táhni ze svorky na svorku a vznikne vodič · klepnutím na přístroj nebo vodič uvidíš podrobnosti · mezerník ovládá vybraný spínač · Delete maže · přístroj puštěný na zásobník se sundá')),
    ),
    splitEl,
    h(
      'div',
      { class: 'cab-right' },
      h('section', { class: 'panel sch-panel cab-sch-panel' }, h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Schematic', 'Schéma')), h('span', { class: 'panel-sub' }, t('drag symbols and wires · R turns', 'značky a vodiče jdou přetahovat · R otáčí')), h('div', { class: 'spacer' }), rotateBtn, autoLayout), schStage),
    ),
  );
  applySplit();

  // Narrow screens show one of these at a time (see .cab-tabs in styles.css).
  const tabs = ([
    ['cab', t('Cabinet', 'Rozvaděč')],
    ['sch', t('Schematic', 'Schéma')],
    ['info', t('Details', 'Podrobnosti')],
  ] as const).map(([view, text]) => {
    const b = h('button', { class: `tab cab-tab-${view}`, type: 'button', role: 'tab', 'aria-selected': String(view === 'cab') }, text);
    b.addEventListener('click', () => {
      workbench.dataset.view = view;
      for (const x of tabs) x.setAttribute('aria-selected', String(x === b));
    });
    return b;
  });

  const index = hex ? hex.challenges.indexOf(def.id) : 0;
  const total = hex ? hex.challenges.length : 0;
  const kicker = practice ? practiceKicker(def.id) : !hex ? t('Sandbox', 'Sandbox') : `${total > 1 ? t(`Level ${index + 1} of ${total}`, `Úroveň ${index + 1} z ${total}`) : t('Level', 'Úroveň')} · ${challengeCode(hex, def.id)}`;
  const footer = h(
    'footer',
    { class: `challenge-info${graded ? '' : ' no-goals'}` },
    h('div', { class: 'card brief' }, h('div', { class: 'card-kicker' }, kicker), h('h2', {}, def.title), h('p', {}, def.brief)),
    knowledgeCarousel(def),
    ...(graded ? [h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Goals', 'Cíle')), goalsList)] : []),
  );

  const mapBtn = iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') });
  const topExtra = [mapBtn, calculatorButton()];
  if (!graded) {
    // The sandbox: save the build to a file, open one.
    topExtra.unshift(
      ...projectButtons({
        kind: 'cabinet',
        data: () => cabinetProject(def.id, st),
        isEmpty: () => st.devs.every((d) => d.fixed) && st.wires.length === 0,
        read: (data) => {
          const r = readCabinetProject(data, freshCabinet(def.setup), def.bin, railCount);
          return {
            skipped: r.skipped,
            apply: () => {
              st = r.st;
              sel = null;
              selPiece = null;
              update();
              toast(t('Project opened.', 'Projekt je otevřený.'));
            },
          };
        },
        toast,
      }),
    );
  }
  if (DEV_MODE && graded) topExtra.unshift(iconButton(ICONS.check, t('Dev mode: mark this level complete', 'Vývojářský režim: označit úroveň jako splněnou'), () => finish(), { text: t('Dev: finish', 'Dev: dokončit'), cls: 'dev' }));
  const el = h(
    'div',
    { class: 'screen challenge-screen cab-screen' },
    topbar({
      crumbs: hex ? [`${hex.code} · ${hex.title}`, `${challengeCode(hex, def.id)} · ${def.title}`] : practice ? [SANDBOX_NAMES.cab, `${practiceCode(def.id)} · ${def.title}`] : [def.title],
      lead: !hex && nav.toPractice ? [challengesButton('cab', nav.toPractice, practice ? def.id : undefined)] : [],
      onHome: nav.toMenu,
      extra: topExtra,
      devRestart: graded ? {
        title: t('Dev mode: start again here as if never played (the rest of the game stays)', 'Vývojářský režim: začít tady znovu, jako by to nikdy nebylo hrané (zbytek hry zůstane)'),
        run: () => {
          store.forget(def.id);
          forgetCabinet(def.id);
          if (hex) nav.toChallenge(hex.id, def.id);
          else nav.toPractice?.('cab', def.id);
        },
      } : undefined,
    }),
    h('div', { class: 'view-tabs cab-tabs', role: 'tablist' }, ...tabs),
    workbench,
    footer,
  );

  // A tap on empty space (not a pan) clears the selection, like Esc: the wire tool then sets the next wire again.
  const cabPz = new PanZoom(cabSvg, BOUNDS, {
    canStartPan: (e) => !(e.target as Element).closest(CAB_HITS),
    onPinchStart: () => (drag = null),
    onTap: (tg) => void (!tg.closest(CAB_HITS) && clearSel()),
    minWidth: 150,
    maxWidth: 2000,
  });
  const schPz = new PanZoom(schSvg, SHEET, {
    canStartPan: (e) => !(e.target as Element).closest('[data-piece], [data-wire]'),
    onPinchStart: () => (drag = null),
    onTap: (tg) => void (!tg.closest('[data-piece], [data-wire]') && clearSel()),
    minWidth: 120,
    maxWidth: 2000,
  });

  /* ------------------------------------------------------------ helpers */
  /** Nothing selected: the wire tool sets the next wire again, not the last one. */
  function clearSel(): void {
    if (!sel && !selPiece) return;
    sel = null;
    selPiece = null;
    update(false);
  }
  let toastTimer = 0;
  function toast(text: string): void {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 3400);
  }
  const selWire = () => (sel?.kind === 'wire' ? st.wires.find((w) => w.id === sel!.id) ?? null : null);
  const selDev = () => (sel?.kind === 'dev' ? st.devs.find((d) => d.id === sel!.id) ?? null : null);

  function drawCab(): void {
    const float = drag?.kind === 'dev' && drag.moved ? { id: drag.d.id, ...floatAt(drag) } : null;
    let ghost: { d: Device; at: Floating } | null = null;
    if (drag?.kind === 'new' && drag.at) ghost = { d: { id: 'ghost', type: drag.type, name: '', rail: 0, x: 0, locked: false, st: {} }, at: drag.at };
    cabG.innerHTML = drawCabinet(st, {
      float,
      ghost,
      rubber: drag?.kind === 'wire' ? { from: drag.from, x: drag.x, y: drag.y, color: tool.color, cs: tool.cs } : null,
      selWire: sel?.kind === 'wire' ? sel.id : null,
      selDev: sel?.kind === 'dev' ? sel.id : null,
    });
  }
  let dragPt = { x: 0, y: 0 };
  const floatAt = (d: Extract<Drag, { kind: 'dev' }>): { x: number; y: number } => ({ x: dragPt.x - d.dx, y: dragPt.y - d.dy });

  function drawSch(): void {
    sch = drawSchematic(st, def.sch, sim, { wire: sel?.kind === 'wire' ? sel.id : null, dev: sel?.kind === 'dev' ? sel.id : null });
    schG.innerHTML = sch.svg;
  }

  function update(save = true): void {
    sim = simulate(st);
    if (sim.events.length) {
      toast(sim.events.join(' · '));
      playFuse();
    }
    setMotorHum(st.setup.loads.filter((l) => (l.kind === 'pump1' || l.kind === 'motor3') && st.out[l.id] === 'on').length);
    drawCab();
    drawSch();
    renderFeed();
    renderTool();
    renderInfo();
    renderGoals();
    if (save) saveCabinet(def, st);
  }

  /* ------------------------------------------------------------ panels */
  function miniIcon(type: PartType): string {
    if (isJumper(type)) {
      // Three blocks with a comb across them.
      return `<svg width="62" height="34" viewBox="0 0 62 34" aria-hidden="true"><rect x="0" y="15" width="62" height="5" fill="#c9cdd0"/>`
        + [0, 1, 2].map((i) => `<rect x="${20 + i * 7.5}" y="2" width="7" height="30" rx="1" fill="#a9adb1" stroke="#666" stroke-width=".6"/>`).join('')
        + `<rect x="19" y="7" width="24" height="6" rx="1.5" fill="#dfe2e4" stroke="#6d7378" stroke-width=".8"/></svg>`;
    }
    const w = Math.max(PARTS[type].w * 1.1, 8);
    const fill: Partial<Record<PartType, string>> = { term: '#a9adb1', termN: '#3f7fc4', termPE: '#2e9e3e', term4: '#a9adb1', termN4: '#3f7fc4', termPE4: '#2e9e3e', mcb3: '#f3f2ee', mcb3n: '#f3f2ee', mcb1: '#f3f2ee', mcb1c: '#f3f2ee', mcb1d: '#f3f2ee', rcd: '#f3f2ee', mpcb: '#d4d6d8', km: '#e1e2e3', relay: '#2f3337', relay24: '#2f3337', psu: '#e4e4df', patron: '#2f353a', sel: '#ecebe6' };
    const dot: Partial<Record<PartType, string>> = { start: '#2e9e3e', stop: '#d32f2f', lamp: '#2d6a35', lampRed: '#7a2a24' };
    const c = 31 - w / 2;
    return `<svg width="62" height="34" viewBox="0 0 62 34" aria-hidden="true"><rect x="0" y="15" width="62" height="5" fill="#c9cdd0"/><rect x="${c}" y="2" width="${w}" height="30" rx="2" fill="${fill[type] ?? '#3a3d40'}" stroke="#666" stroke-width=".8"/>`
      + (dot[type] ? (type === 'lamp' || type === 'lampRed' ? `<rect x="25.5" y="9.5" width="11" height="11" rx="1" fill="${dot[type]}"/>` : `<circle cx="31" cy="15" r="6" fill="${dot[type]}"/>`) : '')
      + (isQuad(type) ? [6, 11, 23, 28].map((y) => `<circle cx="31" cy="${y}" r="1.9" fill="#e8eaec" stroke="#444" stroke-width=".6"/>`).join('') : '')
      + (type === 'rcd' ? `<circle cx="38" cy="10" r="3.5" fill="#f2c200"/>` : '')
      + (type === 'mpcb' ? `<circle cx="24" cy="15" r="7" fill="#24272a"/><circle cx="40" cy="12" r="5" fill="#f4f4f2" stroke="#555" stroke-width=".6"/>` : '')
      + (hasLever(type) && type !== 'mpcb' ? `<rect x="${31 - Math.min(w - 6, 30) / 2}" y="10" width="${Math.min(w - 6, 30)}" height="8" fill="#2f3337"/>` : '')
      + (type === 'sel' ? `<circle cx="31" cy="15" r="6" fill="#24272a"/><rect x="29" y="7" width="4" height="16" rx="2" fill="#24272a" transform="rotate(-45 31 15)"/>` : '')
      + (type === 'km' ? `<rect x="${c}" y="2" width="${w}" height="6" fill="#4b4f53"/><rect x="${c}" y="26" width="${w}" height="6" fill="#4b4f53"/>` : '') + '</svg>';
  }

  function renderBin(): void {
    binEl.innerHTML = `<div class="cab-h">${t('DIN-rail parts', 'Přístroje na DIN lištu')}</div>`
      + def.bin.map((type) => `<div class="cab-bin-item" data-bin="${type}">${miniIcon(type)}<div><div class="cab-bin-name">${PARTS[type].name}</div><div class="cab-bin-spec">${PARTS[type].spec}</div><div class="cab-bin-pn">${PARTS[type].maker} ${PARTS[type].pn}</div></div></div>`).join('');
  }

  function renderTool(): void {
    const w = selWire();
    const cur = w ?? tool;
    const c = COLOR[cur.color];
    toolEl.innerHTML = `<div class="cab-tool-head"><b>${t('Wire', 'Vodič')}</b><span class="muted">${w ? t('editing', 'upravuješ') : t('next marker', 'další bužírka')}</span><span class="cab-num">${pad(w ? w.num : st.next)}</span>${w ? `<span class="spacer"></span><button class="btn small danger" data-del-wire type="button">${t('Remove', 'Smazat')}</button>` : ''}</div>`
      + `<div class="cab-lbl">${t('Colour', 'Barva')} · <b>${c.name}</b> · ${c.use}</div>`
      + `<div class="cab-row">${COLORS.map((x) => `<button type="button" class="cab-swatch${x.id === cur.color ? ' on' : ''}" data-color="${x.id}" title="${x.name}: ${x.use}" style="background:${x.id === 'gy' ? 'repeating-linear-gradient(45deg,#2e9e3e 0 5px,#f2d21b 5px 10px)' : x.hex}"></button>`).join('')}</div>`
      + `<div class="cab-why">${c.why}</div>`
      + `<div class="cab-lbl">${t('Cross-section', 'Průřez')} · ${t('ferrule', 'dutinka')} ${size(cur.cs).ferName} (DIN 46228-4) · ${t('carries', 'snese')} ${size(cur.cs).amp} A</div>`
      + `<div class="cab-row cab-cs-row"><i class="cab-fer" style="background:${size(cur.cs).fer}" title="${t('ferrule', 'dutinka')} ${size(cur.cs).ferName}"></i>`
      + `<select class="cab-cs-select" data-cs-select aria-label="${t('Cross-section and ferrule', 'Průřez a dutinka')}">${SIZES.map((x) => `<option value="${x.mm}"${x.mm === cur.cs ? ' selected' : ''}>${x.mm} mm² · ${t(`${x.ferName} ferrule`, `dutinka ${x.ferName}`)} · ${x.amp} A</option>`).join('')}</select></div>`;
  }

  function renderInfo(): void {
    const d = selDev();
    const w = selWire();
    if (d && isJumper(d.type)) {
      const p = PARTS.jumper;
      const n = d.poles ?? JUMPER_POLES[0];
      const rows: [string, string][] = [
        [t('Part', 'Přístroj'), p.name],
        [t('Real part', 'Skutečný přístroj'), `${p.maker} ${jumperPn(n)}`],
        [t('Datasheet', 'Katalogový list'), `<a href="${p.datasheet}" target="_blank" rel="noopener">${t('open PDF ↗ (accessories of the 2004 terminal blocks)', 'otevřít PDF ↗ (příslušenství svorek 2004)')}</a>`],
        [t('Rating', 'Parametry'), p.spec],
        [t('Poles', 'Póly'), `<span class="cab-poles"><button type="button" class="btn small" data-poles="-1" title="${t('One pole fewer', 'O pól méně')}"${n <= JUMPER_POLES[0] ? ' disabled' : ''}>−</button><b>${n}</b><button type="button" class="btn small" data-poles="1" title="${t('One pole more', 'O pól víc')}"${n >= JUMPER_POLES[1] ? ' disabled' : ''}>+</button></span>`],
        [t('Joins', 'Spojuje'), bridged(st, d).map(devName).join(' · ')],
      ];
      infoEl.innerHTML = `<h4>${devName(d)}</h4><table>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`
        + `<div class="muted small">${t('Drag it along to other terminal blocks. One pole per block; blocks under a bridge stay put until it comes off.', 'Přetáhni ho na jiné svorky. Jeden pól na svorku; svorky pod můstkem zůstanou na místě, dokud ho nesundáš.')}</div>`
        + `<div class="cab-info-btns"><button type="button" class="btn small danger" data-info-remove>${t('Pull it out', 'Vytáhnout')}</button></div>`;
      return;
    }
    if (d) {
      const p = PARTS[d.type];
      const clamps = p.rangeCoil ? t(`main ${p.range.join('–')} mm², coil and auxiliary ${p.rangeCoil.join('–')} mm²`, `hlavní ${p.range.join('–')} mm², cívka a pomocné ${p.rangeCoil.join('–')} mm²`) : `${p.range.join('–')} mm²`;
      const wires = st.wires.filter((x) => x.a.startsWith(`${d.id}.`) || x.b.startsWith(`${d.id}.`)).map((x) => pad(x.num)).join(', ') || '–';
      const rows: [string, string][] = [
        [t('Part', 'Přístroj'), p.name],
        [t('Real part', 'Skutečný přístroj'), `${p.maker} ${p.pn}${p.code !== p.pn ? ` · ${p.code}` : ''}`],
        [t('Datasheet', 'Katalogový list'), `<a href="${p.datasheet}" target="_blank" rel="noopener">${t('open PDF ↗', 'otevřít PDF ↗')}</a>`],
        [t('Rating', 'Parametry'), p.spec],
        [t('Terminals', 'Svorky'), [...p.top, ...p.bot].map((x) => termLabel(d.type, x)).join(' · ')],
        [t('Clamps', 'Svírá'), clamps],
        [t('On the rail', 'Na liště'), d.fixed ? t('fixed: input or output terminal', 'pevně: vstupní nebo výstupní svorka') : d.locked ? t('locked 🔒', 'zamčený 🔒') : t('loose: slides', 'volně: dá se posouvat')],
        [t('Wires', 'Vodiče'), wires],
      ];
      const now = stateText(d);
      if (now) rows.splice(1, 0, [t('Now', 'Teď'), now]);
      if (p.adjust) {
        const v = d.set ?? p.adjust[1];
        rows.splice(2, 0, [t('Thermal trip', 'Tepelná spoušť'), `<span class="cab-poles"><button type="button" class="btn small" data-set="-1" title="${t('0.1 A lower', 'O 0.1 A níž')}"${v <= p.adjust[0] ? ' disabled' : ''}>−</button><b>${v} A</b><button type="button" class="btn small" data-set="1" title="${t('0.1 A higher', 'O 0.1 A výš')}"${v >= p.adjust[1] ? ' disabled' : ''}>+</button></span>`]);
      }
      const tip = actuable(d) ? `<div class="muted small">${d.type === 'start' || d.type === 'stop' ? t('Hold Space to press it.', 'Podrž mezerník a stiskneš ho.') : t('Space switches it.', 'Mezerník ho přepne.')}</div>` : '';
      const btns = d.fixed ? '' : `<div class="cab-info-btns"><button type="button" class="btn small" data-info-lock>${d.locked ? t('🔓 Unlock', '🔓 Odemknout') : t('🔒 Lock', '🔒 Zamknout')}</button><button type="button" class="btn small danger" data-info-remove>${t('Remove from the rail', 'Sundat z lišty')}</button></div>`;
      infoEl.innerHTML = `<h4>${devName(d)}</h4><table>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>${tip}${btns}`;
      return;
    }
    if (w) {
      const c = wireChecks(st)[w.id];
      const [ia, ta] = splitKey(w.a);
      const [ib, tb] = splitKey(w.b);
      const da = st.devs.find((x) => x.id === ia);
      const db = st.devs.find((x) => x.id === ib);
      const rows: [string, string][] = [
        [t('From → to', 'Odkud → kam'), `${da ? devName(da) : '?'} ${ta} → ${db ? devName(db) : '?'} ${tb}`],
        [t('Wire', 'Vodič'), `${COLOR[w.color].name}, ${mm2(w.cs)}, H07V-K`],
        [t('Ferrules', 'Dutinky'), `${size(w.cs).ferName}${c.twin ? t(' · twin ferrule (two wires in one clamp)', ' · dvojitá dutinka (dva vodiče v jedné svorce)') : ''}`],
        [t('Markers', 'Bužírky'), t(`“${pad(w.num)}” at both ends`, `„${pad(w.num)}“ na obou koncích`)],
        [t('Circuit', 'Obvod'), kindName(c.kind)],
        [t('Protected by', 'Jistí ho'), c.prot ?? '–'],
        [t('Needs', 'Potřebuje'), c.color ? `${COLOR[c.color].name.toLowerCase()}, ≥ ${mm2(c.need)}` : '–'],
      ];
      infoEl.innerHTML = `<h4>${t('Wire', 'Vodič')} ${pad(w.num)}</h4><table>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`
        + `<div class="${c.ok ? 'cab-ok' : 'cab-bad'}">${c.ok ? t('✓ fine', '✓ v pořádku') : c.problems.map((m) => `✗ ${m}`).join('<br>')}</div>`;
      return;
    }
    infoEl.innerHTML = `<div class="muted small">${t('Tap a part or a wire to see its data and checks.', 'Klepni na přístroj nebo vodič a uvidíš jeho údaje a kontroly.')}</div>`;
  }

  /** A terminal block under a comb bridge stays where it is: says so, and true. */
  function bridgedMsg(d: Device): boolean {
    const j = bridgeOver(st, d);
    if (j) toast(t(`${devName(d)} is joined by ${devName(j)}: pull the bridge out first`, `${devName(d)} spojuje ${devName(j)}: nejdřív vytáhni můstek`));
    return Boolean(j);
  }

  /** What a part is doing right now, in words. */
  function stateText(d: Device): string {
    const s = d.st;
    if (s.burnt) return t('burnt out', 'shořelý');
    if (hasLever(d.type)) return s.tripped ? t('tripped', 'vypadl') : s.on ? t('on (I)', 'zapnutý (I)') : t('off (O)', 'vypnutý (O)');
    if (d.type === 'sel') return s.on ? t('position I: 13-14 closed', 'poloha I: 13-14 sepnuto') : t('position 0: 13-14 open', 'poloha 0: 13-14 rozepnuto');
    if (d.type === 'start') return s.pressed ? t('pressed: 13-14 closed', 'stisknuté: 13-14 sepnuto') : t('released: 13-14 open', 'puštěné: 13-14 rozepnuto');
    if (d.type === 'stop') return s.pressed ? t('pressed: 11-12 open', 'stisknuté: 11-12 rozepnuto') : t('released: 11-12 closed', 'puštěné: 11-12 sepnuto');
    if (d.type === 'km' || d.type === 'relay' || d.type === 'relay24') return s.coil ? t('coil on: pulled in', 'cívka pod proudem: přitaženo') : t('coil off: at rest', 'cívka bez proudu: v klidu');
    if (d.type === 'lamp' || d.type === 'lampRed') return s.lit ? t('lit', 'svítí') : t('dark', 'nesvítí');
    if (d.type === 'psu') return s.lit ? t('DC OK: 24 V on + and −', 'DC OK: 24 V na + a −') : t('no 230 V in: output off', 'bez 230 V na vstupu: výstup vypnutý');
    if (d.type === 'patron') {
      const list = (m: number | undefined, p: string): string => [1, 2, 3, 4].filter((i) => (m ?? 0) & (1 << (i - 1))).map((i) => p + i).join(' ') || '–';
      return s.lit ? t(`running, DirectSwitch: DOx follows DIx · on: ${list(s.din, 'DI')} · ${list(s.dout, 'DO')}`, `běží, DirectSwitch: DOx kopíruje DIx · zapnuté: ${list(s.din, 'DI')} · ${list(s.dout, 'DO')}`) : t('no 24 V on +24V and GND: off', 'bez 24 V na +24V a GND: vypnutý');
    }
    return '';
  }

  infoEl.addEventListener('click', (e) => {
    const tg = e.target as Element;
    const d = selDev();
    if (!d || d.fixed) return;
    const setBtn = tg.closest('[data-set]');
    const adj = PARTS[d.type].adjust;
    if (setBtn && adj) {
      const v = Math.round(((d.set ?? adj[1]) + Number(setBtn.getAttribute('data-set')) * 0.1) * 10) / 10;
      if (v < adj[0] - 1e-9 || v > adj[1] + 1e-9) return;
      playClick();
      d.set = v;
      update();
      return;
    }
    const poles = tg.closest('[data-poles]');
    if (poles && isJumper(d.type)) {
      const n = (d.poles ?? JUMPER_POLES[0]) + Number(poles.getAttribute('data-poles'));
      if (n < JUMPER_POLES[0] || n > JUMPER_POLES[1]) return;
      // Grow to the right if it can; else wherever the run nearest to it is.
      const x = jumperSpot(st, d.rail, n, d.x, d.id);
      if (x === null) {
        toast(t(`No ${n} free terminal blocks side by side on this rail`, `Na této liště není ${n} volných svorek vedle sebe`));
        return;
      }
      d.poles = n;
      d.x = x;
      update();
      return;
    }
    if (tg.closest('[data-info-lock]')) {
      d.locked = !d.locked;
      update();
    } else if (tg.closest('[data-info-remove]')) {
      if (bridgedMsg(d)) return;
      const n = removeDevice(st, d);
      toast(n ? t(`${devName(d)} taken off with ${n} wire(s)`, `${devName(d)} sundán i s vodiči (${n})`) : t(`${devName(d)} taken off`, `${devName(d)} sundán`));
      sel = null;
      selPiece = null;
      update();
    }
  });

  function renderFeed(): void {
    if (st.fuse) {
      feedEl.innerHTML = `<span class="cab-blown">${t('Feed fuse blown', 'Pojistka přívodu přepálená')}</span><button class="btn small" type="button" data-fuse>${t('Replace fuse', 'Vyměnit pojistku')}</button>`;
      return;
    }
    feedEl.innerHTML = `<button class="btn small cab-switch${st.feed ? ' live' : ''}" type="button" data-feed role="switch" aria-checked="${st.feed}" title="${t('The isolator in front of the cabinet', 'Vypínač před rozvaděčem')}"><span>${st.feed ? t('Feed ON · live!', 'Přívod ZAP · pod napětím!') : t('Feed OFF', 'Přívod VYP')}</span><span class="knob"></span></button>`;
  }

  function renderGoals(): void {
    const met = def.goals.map((g) => g.met(st));
    goalsList.replaceChildren(...def.goals.map((g, i) => h('li', { class: met[i] ? 'met' : '' }, fragment(met[i] ? ICONS.check : ICONS.circle), h('span', {}, g.label))));
    const hint = hintFor(met);
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.text));
    if (!completedShown && met.every(Boolean)) finish();
  }

  /** What to look at next: a fault first, then a wire that breaks the rules, then the first goal not met. */
  function hintFor(met: boolean[]): { level: 'good' | 'info' | 'warn'; text: string } {
    if (st.fuse) return { level: 'warn', text: t('A short blew the feed fuse. Find the wire that joins two potentials, then replace the fuse.', 'Zkrat přepálil pojistku přívodu. Najdi vodič, který spojuje dva potenciály, a pak pojistku vyměň.') };
    if (st.dcFault) return { level: 'warn', text: t('The 24 V supply is shorted: its + touches − or something else. It comes back once the short is gone.', 'Zdroj 24 V je ve zkratu: jeho + se dotýká − nebo něčeho jiného. Jakmile zkrat zmizí, naběhne znovu.') };
    if (st.devs.some((d) => isBreaker(d.type) && d.st.burnt)) return { level: 'warn', text: t('A breaker burst on a short it could not break. Take it off and fit one that can break the current here (see the feed’s kA).', 'Jistič se roztrhl na zkratu, který nedokázal vypnout. Sundej ho a dej tam takový, který proud v tomhle místě vypne (viz kA u přívodu).') };
    if (st.devs.some((d) => d.st.burnt)) return { level: 'warn', text: t('A coil burnt out: it got the wrong voltage. Take it off and check what feeds it.', 'Cívka shořela: dostala špatné napětí. Sundej ji a zkontroluj, co ji napájí.') };
    if (!graded) {
      const bad = st.wires.find((w) => !wireChecks(st)[w.id].ok);
      if (bad) return { level: 'warn', text: t(`Wire ${pad(bad.num)}: ${wireChecks(st)[bad.id].problems[0]}`, `Vodič ${pad(bad.num)}: ${wireChecks(st)[bad.id].problems[0]}`) };
      return { level: 'info', text: st.devs.every((d) => d.fixed) ? t('Drag the first part from the bin onto a rail.', 'Přetáhni první přístroj ze zásobníku na lištu.') : t('A free cabinet: no goals, just you and the parts.', 'Volná rozvodnice: žádné cíle, jen ty a přístroje.') };
    }
    if (met.every(Boolean)) return { level: 'good', text: def.success };
    const checks = wireChecks(st);
    const bad = st.wires.find((w) => !checks[w.id].ok);
    if (bad) return { level: 'warn', text: t(`Wire ${pad(bad.num)}: ${checks[bad.id].problems[0]}`, `Vodič ${pad(bad.num)}: ${checks[bad.id].problems[0]}`) };
    const i = met.indexOf(false);
    return { level: 'info', text: st.devs.every((d) => d.fixed) ? t('Drag the first part from the bin onto a rail.', 'Přetáhni první přístroj ze zásobníku na lištu.') : def.goals[i].label };
  }

  function finish(): void {
    if (completedShown || !graded) return;
    completedShown = true;
    if (!hex) {
      if (nav.toPractice) practiceDone('cab', def.id, def.title, def.success, nav.toPractice, (next) => next && addNextButton(mapBtn, next, 'challenge'));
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
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), onClick: () => nav.toMap() }, { label: t('Next Level', 'Další úroveň'), primary: true, onClick: () => nav.toChallenge(hex.id, next) });
      } else {
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      }
      modal(body, buttons, { onDismiss: keep });
    }, 700);
  }

  /* ------------------------------------------------------------ cabinet pointer */

  function dropSpot(type: PartType, cx: number, cy: number, ignoreId?: string, poles?: number): { rail: number; x: number } | null {
    const rail = railAt(cy, cx);
    if (rail === null || rail >= railCount) return null;
    const wmm = devW({ type, poles });
    const want = (cx - (wmm * SC) / 2 - RX0) / SC;
    // A comb bridge goes into terminal blocks, not onto bare rail.
    const x = isJumper(type) ? jumperSpot(st, rail, poles ?? JUMPER_POLES[0], want, ignoreId) : freeSpot(st, rail, wmm, want, ignoreId);
    return x === null ? null : { rail, x };
  }

  cabSvg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || cabPz.isGesturing()) return;
    const p = cabPz.toWorld(e.clientX, e.clientY);
    const tg = e.target as Element;
    const term = tg.closest('[data-term]');
    const act = tg.closest('[data-act]');
    const lock = tg.closest('[data-lock]');
    const wire = tg.closest('[data-wire]');
    const dev = tg.closest('[data-dev]');
    const inp = tg.closest('[data-input]');
    const rtest = tg.closest('[data-rtest]');
    if (rtest) {
      const d = st.devs.find((x) => x.id === rtest.getAttribute('data-rtest'));
      if (!d) return;
      playClick();
      // The test current needs the RCD on and live; then it trips, as it should every few months.
      if (d.st.on && sim.live.has(sim.uf.f(`${d.id}.1`))) {
        d.st.on = false;
        d.st.tripped = true;
        toast(t(`${d.name} tripped on its test button: it works`, `${d.name} vypadl na zkušební tlačítko: funguje`));
      } else toast(t(`${d.name}: the test needs it switched on and live`, `${d.name}: zkouška potřebuje chránič zapnutý a pod napětím`));
      update();
      return;
    }
    if (inp) {
      const id = inp.getAttribute('data-input')!;
      st.inputs[id] = !st.inputs[id];
      st.dcFault = false;
      playClick();
      update();
      return;
    }
    if (term) {
      drag = { kind: 'wire', from: term.getAttribute('data-term')!, x: p.x, y: p.y };
      cabSvg.setPointerCapture(e.pointerId);
      return;
    }
    if (act) {
      const d = st.devs.find((x) => x.id === act.getAttribute('data-act'));
      if (!d) return;
      sel = { kind: 'dev', id: d.id };
      if (d.type === 'start' || d.type === 'stop') {
        playClick();
        d.st.pressed = true;
        drag = { kind: 'press', d };
        cabSvg.setPointerCapture(e.pointerId);
        update();
      } else operate(d);
      return;
    }
    if (lock) {
      const d = st.devs.find((x) => x.id === lock.getAttribute('data-lock'));
      if (!d) return;
      d.locked = !d.locked;
      sel = { kind: 'dev', id: d.id };
      update();
      return;
    }
    if (wire) {
      sel = { kind: 'wire', id: wire.getAttribute('data-wire')! };
      update(false);
      return;
    }
    if (dev) {
      const d = st.devs.find((x) => x.id === dev.getAttribute('data-dev'));
      if (!d) return;
      sel = { kind: 'dev', id: d.id };
      if (isJumper(d.type) || (!d.locked && !d.fixed && !bridgeOver(st, d))) {
        const g = geom(d);
        drag = { kind: 'dev', d, dx: p.x - (g.x0 + g.w / 2), dy: p.y - g.y, sx: p.x, sy: p.y, moved: false };
        cabSvg.setPointerCapture(e.pointerId);
      } else if (!d.fixed && !bridgedMsg(d)) toast(t(`${devName(d)} is locked: tap 🔒 to move it`, `${devName(d)} je zamčený: klepni na 🔒 a půjde posunout`));
      update(false);
    }
  });

  cabSvg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = cabPz.toWorld(e.clientX, e.clientY);
    if (drag.kind === 'wire') {
      drag.x = p.x;
      drag.y = p.y;
      drawCab();
    } else if (drag.kind === 'dev') {
      if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 4) return;
      drag.moved = true;
      dragPt = p;
      drawCab();
    }
  });

  cabSvg.addEventListener('pointerup', (e) => {
    const dg = drag;
    if (!dg || dg.kind === 'new' || dg.kind === 'piece' || dg.kind === 'seg') return;
    drag = null;
    if (dg.kind === 'press') {
      dg.d.st.pressed = false;
      update();
      return;
    }
    if (dg.kind === 'wire') {
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-term]');
      const b = target?.getAttribute('data-term');
      const a = dg.from;
      if (b && b !== a) {
        if (st.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) toast(t('Those two are already wired', 'Tyhle dvě svorky už jsou propojené'));
        else if (clampFull(st, a) || clampFull(st, b)) {
          const d = st.devs.find((x) => (clampFull(st, a) ? a : b).startsWith(`${x.id}.`))!;
          toast(isTerminal(d.type)
            ? t(`That clamp of ${devName(d)} is taken: a terminal block takes one wire per clamp`, `Tenhle vývod ${devName(d)} je obsazený: do každého vývodu svorky patří jeden vodič`)
            : t('A device’s clamp takes at most two wires (in a twin ferrule)', 'Do vývodu přístroje se vejdou nejvýš dva vodiče (ve dvojité dutince)'));
        }
        else {
          const w = addWire(st, a, b, tool.color, tool.cs);
          sel = { kind: 'wire', id: w.id };
          if (st.feed && !st.fuse) toast(t('The feed is live! Switch it off before you wire.', 'Přívod je pod napětím! Než začneš zapojovat, vypni ho.'));
        }
      }
      update();
      return;
    }
    // A part let go: onto a rail with room, back where it was, or off into the bin.
    const d = dg.d;
    if (!dg.moved) {
      update(false);
      return;
    }
    if (document.elementFromPoint(e.clientX, e.clientY)?.closest('.cab-bin')) {
      if (bridgedMsg(d)) {
        update(false);
        return;
      }
      const n = removeDevice(st, d);
      toast(n ? t(`${devName(d)} taken off with ${n} wire(s)`, `${devName(d)} sundán i s vodiči (${n})`) : t(`${devName(d)} taken off`, `${devName(d)} sundán`));
      sel = null;
      update();
      return;
    }
    const at = floatAt(dg);
    const spot = dropSpot(d.type, at.x, at.y, d.id, d.poles);
    if (spot) {
      d.rail = spot.rail;
      d.x = spot.x;
    } else toast(isJumper(d.type) ? t(`A ${d.poles}-pole bridge needs ${d.poles} free terminal blocks side by side`, `Můstek s ${d.poles} póly potřebuje ${d.poles} volné svorky vedle sebe`) : t('No room there', 'Tam není místo'));
    update();
  });
  cabSvg.addEventListener('pointercancel', () => {
    drag = null;
    drawCab();
  });

  /* ------------------------------------------------------------ bin: drag a new part */
  binEl.addEventListener('pointerdown', (e) => {
    const it = (e.target as Element).closest('[data-bin]');
    if (!it) return;
    e.preventDefault();
    drag = { kind: 'new', type: it.getAttribute('data-bin') as PartType, sx: e.clientX, sy: e.clientY, moved: false, at: null };
  });
  const onWinMove = (e: PointerEvent): void => {
    if (drag?.kind !== 'new') return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
    drag.moved = true;
    const r = cabSvg.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const p = cabPz.toWorld(e.clientX, e.clientY);
      const spot = dropSpot(drag.type, p.x, p.y);
      drag.at = spot ? { id: 'ghost', x: RX0 + spot.x * SC + (devW({ type: drag.type }) * SC) / 2, y: RAILS[spot.rail] } : { id: 'ghost', x: p.x, y: p.y };
    } else drag.at = null;
    drawCab();
  };
  const onWinUp = (e: PointerEvent): void => {
    if (drag?.kind !== 'new') return;
    const dg = drag;
    drag = null;
    if (!dg.moved) {
      // A tap: the first free spot, top rail first.
      for (let r = 0; r < railCount; r++) {
        const x = isJumper(dg.type) ? jumperSpot(st, r, JUMPER_POLES[0], 0) : freeSpot(st, r, PARTS[dg.type].w, 0);
        if (x !== null) {
          sel = { kind: 'dev', id: addDevice(st, dg.type, r, x).id };
          update();
          return;
        }
      }
      toast(isJumper(dg.type) ? t('No two free terminal blocks side by side for a bridge', 'Žádné dvě volné svorky vedle sebe pro můstek') : t('No room left on the rails', 'Na lištách už není místo'));
      return;
    }
    const r = cabSvg.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const p = cabPz.toWorld(e.clientX, e.clientY);
      const spot = dropSpot(dg.type, p.x, p.y);
      if (spot) sel = { kind: 'dev', id: addDevice(st, dg.type, spot.rail, spot.x).id };
      else toast(isJumper(dg.type) ? t('Drop the bridge onto terminal blocks side by side', 'Pusť můstek na svorky vedle sebe') : t('Drop it onto a rail with room', 'Pusť ho na lištu, kde je místo'));
    }
    update();
  };
  window.addEventListener('pointermove', onWinMove);
  window.addEventListener('pointerup', onWinUp);
  // On a phone a swipe along the parts strip scrolls it: the browser takes the finger over.
  const onWinCancel = (): void => {
    if (drag?.kind !== 'new') return;
    drag = null;
    drawCab();
  };
  window.addEventListener('pointercancel', onWinCancel);

  /* ------------------------------------------------------------ schematic: drag symbols and wires */
  const snap = (v: number): number => Math.round(v / SNAP) * SNAP;
  schSvg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || schPz.isGesturing()) return;
    const p = schPz.toWorld(e.clientX, e.clientY);
    const tg = e.target as Element;
    const wire = tg.closest('[data-wire]');
    const piece = tg.closest('[data-piece]');
    if (wire) {
      const id = wire.getAttribute('data-wire')!;
      sel = { kind: 'wire', id };
      const dir = tg.getAttribute('data-seg') as 'h' | 'v' | null;
      if (dir) {
        drag = { kind: 'seg', wire: id, dir, moved: false, sx: p.x, sy: p.y };
        schSvg.setPointerCapture(e.pointerId);
      }
      update(false);
      return;
    }
    if (piece && sch) {
      const key = piece.getAttribute('data-piece')!;
      const pc = sch.pieces.find((x) => x.key === key);
      if (!pc) return;
      sel = { kind: 'dev', id: pc.dev.id };
      selPiece = key;
      drag = { kind: 'piece', key, sx: p.x, sy: p.y, fx: pc.x, fy: pc.y, moved: false };
      schSvg.setPointerCapture(e.pointerId);
      update(false);
    }
  });
  schSvg.addEventListener('pointermove', (e) => {
    if (drag?.kind !== 'piece' && drag?.kind !== 'seg') return;
    const p = schPz.toWorld(e.clientX, e.clientY);
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 3) return;
    drag.moved = true;
    if (drag.kind === 'piece') st.schPos[drag.key] = { x: snap(drag.fx + p.x - drag.sx), y: snap(drag.fy + p.y - drag.sy) };
    else {
      const w = st.wires.find((x) => x.id === (drag as { wire: string }).wire);
      if (w) w.sch = drag.dir === 'h' ? { by: snap(p.y) } : { bx: snap(p.x) };
    }
    drawSch();
  });
  const endSch = (): void => {
    if (drag?.kind !== 'piece' && drag?.kind !== 'seg') return;
    const moved = drag.moved;
    drag = null;
    if (moved) saveCabinet(def, st);
  };
  schSvg.addEventListener('pointerup', endSch);
  schSvg.addEventListener('pointercancel', endSch);

  // Hovering a part or wire in one view lights it in the other.
  const hover = (e: PointerEvent): void => {
    for (const x of el.querySelectorAll('.cab-hl')) x.classList.remove('cab-hl');
    const tg = (e.target as Element).closest('[data-dev], [data-wire]');
    if (!tg) return;
    const q = tg.hasAttribute('data-dev') ? `[data-dev="${tg.getAttribute('data-dev')}"]` : `[data-wire="${tg.getAttribute('data-wire')}"]`;
    for (const x of el.querySelectorAll(q)) x.classList.add('cab-hl');
  };
  cabSvg.addEventListener('pointerover', hover);
  schSvg.addEventListener('pointerover', hover);

  /* ------------------------------------------------------------ panels' clicks, keys */
  toolEl.addEventListener('click', (e) => {
    const tg = e.target as Element;
    const color = tg.closest('[data-color]')?.getAttribute('data-color') as WireColor | undefined;
    const w = selWire();
    if (!color && !(tg.closest('[data-del-wire]') && w)) return;
    if (color) {
      tool = { ...tool, color };
      if (w) w.color = color;
    }
    if (tg.closest('[data-del-wire]') && w) {
      st.wires = st.wires.filter((x) => x !== w);
      sel = null;
    }
    update();
  });
  // Cross-section (and with it the ferrule) from the dropdown.
  toolEl.addEventListener('change', (e) => {
    const tg = e.target as HTMLSelectElement;
    if (!tg.matches('[data-cs-select]')) return;
    const cs = Number(tg.value);
    if (!SIZES.some((x) => x.mm === cs)) return;
    tool = { ...tool, cs };
    const w = selWire();
    if (w) w.cs = cs;
    update();
  });
  feedEl.addEventListener('click', (e) => {
    const tg = e.target as Element;
    if (tg.closest('[data-fuse]')) {
      st.fuse = false;
      st.feed = false;
    } else if (tg.closest('[data-feed]')) st.feed = !st.feed;
    else return;
    playClick();
    update();
  });
  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    if ((e.target as Element | null)?.closest?.('input, textarea, select, .calculator')) return;
    const d0 = selDev();
    if (e.key === ' ' && d0 && actuable(d0)) {
      // Space works the selected switch: a push-button for as long as Space is held.
      e.preventDefault();
      if (e.repeat) return;
      if (d0.type === 'start' || d0.type === 'stop') {
        playClick();
        d0.st.pressed = true;
        update();
      } else operate(d0);
      return;
    }
    if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (rotate()) e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && sel) {
      sel = null;
      selPiece = null;
      update(false);
      return;
    }
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    const w = selWire();
    const d = selDev();
    if (w) st.wires = st.wires.filter((x) => x !== w);
    else if (d && !d.fixed) {
      if (d.locked && !isJumper(d.type)) {
        toast(t('Unlock it first', 'Nejdřív ho odemkni'));
        return;
      }
      if (bridgedMsg(d)) return;
      removeDevice(st, d);
    } else return;
    sel = null;
    update();
  };
  document.addEventListener('keydown', onKey);
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.key !== ' ') return;
    const d0 = selDev();
    if (d0 && actuable(d0)) e.preventDefault(); // not also a click on a focused button
    const d = st.devs.find((x) => (x.type === 'start' || x.type === 'stop') && x.st.pressed);
    if (!d) return;
    d.st.pressed = false;
    update();
  };
  document.addEventListener('keyup', onKeyUp);

  /** Switches the player can work: breakers, selectors, push-buttons. */
  function actuable(d: Device): boolean {
    return hasLever(d.type) || d.type === 'sel' || d.type === 'start' || d.type === 'stop';
  }
  /** Flips a breaker or a selector switch. */
  function operate(d: Device): void {
    if (!hasLever(d.type) && d.type !== 'sel') return;
    if (d.st.burnt) {
      toast(t(`${d.name} is wrecked: take it off and fit a new one`, `${d.name} je zničený: sundej ho a dej tam nový`));
      return;
    }
    playClick();
    d.st.on = !d.st.on;
    if (hasLever(d.type)) d.st.tripped = false;
    update();
  }
  /** Turns the selected schematic symbol a quarter. */
  function rotate(): boolean {
    const d = selDev();
    if (!d || d.fixed || !sch) {
      toast(t('Tap a symbol in the schematic first, then turn it', 'Nejdřív klepni na značku ve schématu, pak ji otoč'));
      return false;
    }
    const key = selPiece && sch.pieces.some((p) => p.key === selPiece && p.dev.id === d.id) ? selPiece : sch.pieces.find((p) => p.dev.id === d.id)?.key;
    if (!key) return false;
    st.schRot ??= {};
    st.schRot[key] = ((st.schRot[key] ?? 0) + 1) % 4;
    update();
    return true;
  }

  renderBin();
  track(`challenge-start/${def.id}`);
  const fixedUp = settled.moved.length + settled.removed.length > 0;
  update(fixedUp);
  if (fixedUp) {
    const what = [
      ...(settled.moved.length ? [t(`moved aside: ${settled.moved.join(', ')}`, `posunuto: ${settled.moved.join(', ')}`)] : []),
      ...(settled.removed.length ? [t(`taken off, no room: ${settled.removed.join(', ')}`, `sundáno, není místo: ${settled.removed.join(', ')}`)] : []),
    ];
    window.setTimeout(() => toast(t(`Some parts no longer fit where they were (${what.join('; ')}).`, `Některé přístroje se už nevejdou na své místo (${what.join('; ')}).`)), 400);
  }
  requestAnimationFrame(() => {
    cabPz.fit({ ...BOUNDS, h: BOUNDS.h + 110 }, 0.01); // room under the loads for the hint
    schPz.fit(SHEET, 0.02);
  });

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
          h('p', { class: 'muted' }, t('Switch the feed off while you wire. Scroll or pinch to zoom, drag empty space to pan.', 'Při zapojování měj přívod vypnutý. Kolečkem nebo sevřením prstů přibližuješ, tažením prázdného místa posouváš.')),
        ],
        [{ label: t('Start', 'Začít'), primary: true, onClick: () => store.markIntroSeen(def.id) }],
        { dismissable: false },
      );
    }, 150);
  }

  return {
    el,
    destroy() {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinCancel);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
      setMotorHum(0);
      clearTimeout(toastTimer);
    },
  };
}
