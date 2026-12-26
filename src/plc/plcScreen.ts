import { track } from '../analytics';
import { knowledgeCarousel, type ChallengeNav, type Screen } from '../challenge/challengeScreen';
import { DEV_MODE } from '../devMode';
import { t } from '../i18n';
import { challengeCode, nextChallenge, type HexDef } from '../map/hexes';
import { SANDBOX_NAMES, practiceCode, practiceKicker } from '../practice/practice';
import { challengesButton, practiceBefore, practiceDone, unlockNote } from '../practice/practiceUi';
import { Skipped } from '../state/projectFile';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { addNextButton, iconButton, modal, topbar, type ModalAction } from '../ui/chrome';
import { linkPartNumbers } from '../ui/datasheet';
import { fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { projectButtons } from '../ui/projectButtons';
import { playChime, playClick } from '../ui/sound';
import { MAX_MS, MAX_PV, MEMORY, SCAN_MS, elements, findEl, insert, isBlock, isCoilEl, isContact, isCounter, isTimer, lint, newEl, newRung, parse, remove, rungOf, toText, type El, type ElType, type Program } from './ladder';
import { FREE_PLANTS, PLC_SANDBOX_ID, type PlcChallengeDef } from './plcChallenges';
import { PATRON_VIEW, drawLadder, drawPatron, elIcon, liveText, type LadderDraw } from './plcDraw';
import { VIEW } from './plants';
import { Rig } from './rig';
import { loadProgram, saveProgram } from './save';

const EL_NAMES: Record<ElType, [string, string]> = {
  no: [t('Contact NO', 'Kontakt spínací'), t('lets power through while its bit is 1', 'pouští proud, když je jeho bit 1')],
  nc: [t('Contact NC', 'Kontakt rozpínací'), t('lets power through while its bit is 0', 'pouští proud, když je jeho bit 0')],
  p: [t('Rising edge', 'Náběžná hrana'), t('one scan, as its bit goes 0 → 1', 'jeden cyklus, když se jeho bit změní 0 → 1')],
  n: [t('Falling edge', 'Sestupná hrana'), t('one scan, as its bit goes 1 → 0', 'jeden cyklus, když se jeho bit změní 1 → 0')],
  coil: [t('Coil', 'Cívka'), t('its bit is 1 while power arrives', 'její bit je 1, dokud přichází proud')],
  set: [t('Set', 'Set'), t('switches its bit on and leaves it on', 'zapne svůj bit a nechá ho zapnutý')],
  reset: [t('Reset', 'Reset'), t('switches its bit off and leaves it off', 'vypne svůj bit a nechá ho vypnutý')],
  ton: ['TON', t('on-delay timer', 'zpožděné zapnutí')],
  tof: ['TOF', t('off-delay timer', 'zpožděné vypnutí')],
  ctu: ['CTU', t('counts up', 'počítá nahoru')],
  ctud: ['CTUD', t('counts up and down', 'počítá nahoru i dolů')],
};

/** What the workshop needs besides the challenge: which machine, and opening another program. */
export interface PlcFree {
  /** Reopen with another machine, or another program. */
  open(plantId: string, program?: string): void;
}

/**
 * The ladder editor and the machine it controls. With a hex it is one of its levels, with `free`
 * the open workshop, otherwise one of the workshop's challenges.
 */
export function plcScreen(def: PlcChallengeDef, hex: HexDef | null, nav: ChallengeNav, free?: PlcFree): Screen {
  const saveId = free ? `${PLC_SANDBOX_ID}/${def.plant.id}` : def.id;
  const read = (text: string): Program => {
    const { prog: p } = parse(text);
    return p.length ? p : [newRung()];
  };
  let prog: Program = read(loadProgram(saveId) ?? def.start ?? '');
  const rig = new Rig(def.plant, prog);
  rig.run = false;
  let sel: string | null = null;
  /** An element in hand: a new one of this kind, or one on the move. */
  let arm: { t: ElType; move?: string } | null = null;
  let undo: string[] = [];
  let met: boolean[] = [];
  /** Since the PLC went to RUN: the player has worked the machine, and an output has come on after that (or by itself, a while in). */
  let used = false;
  let runFrom = 0;
  let seen = false;
  let done = false;

  const syms: Record<string, string> = {};
  for (const x of def.plant.inputs) syms[`DI${x.n}`] = x.sym;
  for (const x of def.plant.outputs) syms[`DO${x.n}`] = x.sym;
  const bySym = (list: { n: number; sym: string }[]): Record<number, string> => Object.fromEntries(list.map((x) => [x.n, x.sym]));

  /* ---------------------------------------------------------------- pieces of the screen */

  const hintEl = h('div', { class: 'hint plc-hint', role: 'status', 'aria-live': 'polite' });
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });
  let toastTimer = 0;
  const toast = (text: string): void => {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  };

  const ladder = s('svg', { class: 'ld-svg' });
  const scroll = h('div', { class: 'plc-scroll' }, ladder);
  const stage = h('div', { class: 'plc-stage' }, scroll, toastEl);
  const palette = h('div', { class: 'plc-palette', role: 'toolbar', 'aria-label': t('Ladder elements', 'Prvky žebříčku') });
  const inspector = h('div', { class: 'plc-inspector' });

  const runBtn = h('button', { type: 'button', class: 'plc-mode run' }, 'RUN');
  const stopBtn = h('button', { type: 'button', class: 'plc-mode stop' }, 'STOP');
  runBtn.addEventListener('click', () => setRun(true));
  stopBtn.addEventListener('click', () => setRun(false));
  const undoBtn = iconButton(ICONS.undo, t('Undo (Ctrl+Z)', 'Zpět (Ctrl+Z)'), () => goBack(), { cls: 'small' });
  const clearBtn = def.start ? iconButton(ICONS.reset, t('Bring back the program that was here at first', 'Vrátit program, který tu byl na začátku'), () => {
    change(() => (prog = read(def.start!)));
    toast(t('The first program is back. Undo returns yours.', 'Původní program je zpátky. Tlačítko Zpět vrátí tvůj.'));
  }, { cls: 'small' }) : iconButton(ICONS.trash, t('Delete the whole program', 'Smazat celý program'), () => {
    if (!elements(prog).length && prog.length < 2) return;
    change(() => (prog = [newRung()]));
    toast(t('Program deleted. Undo brings it back.', 'Program smazán. Tlačítko Zpět ho vrátí.'));
  }, { cls: 'small' });

  const patron = s('svg', { class: 'plc-patron', viewBox: `0 0 ${PATRON_VIEW.w} ${PATRON_VIEW.h}` });
  const machine = s('svg', { class: 'plc-machine', viewBox: `0 0 ${VIEW.w} ${VIEW.h}` });
  const resetBtn = iconButton(ICONS.reset, t('Put the machine back as it was at the start', 'Vrátit stroj do výchozího stavu'), () => {
    rig.m = rig.plant.fresh();
    paint(true);
  }, { text: t('Reset machine', 'Stroj znovu'), cls: 'small' });
  const ioList = h('table', { class: 'plc-io' });
  ioList.innerHTML = [...def.plant.inputs.map((x) => ({ ...x, v: `DI${x.n}` })), ...def.plant.outputs.map((x) => ({ ...x, v: `DO${x.n}` }))].map((x) => `<tr data-io="${x.v}"><td class="v">${x.v}</td><td class="s">${x.sym}</td><td>${x.name}</td></tr>`).join('');

  const pick = h('select', { class: 'plc-pick', 'aria-label': t('Machine', 'Stroj') }, ...FREE_PLANTS.map((p) => h('option', { value: p.id, selected: p.id === def.plant.id }, p.title)));
  pick.addEventListener('change', () => free?.open(pick.value));

  const tabs = (['prog', 'machine'] as const).map((view) => {
    const b = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(view === 'prog') }, view === 'prog' ? t('Program', 'Program') : t('Machine', 'Stroj'));
    b.addEventListener('click', () => setView(view));
    return b;
  });
  function setView(view: 'prog' | 'machine'): void {
    bench.dataset.view = view;
    tabs.forEach((b, i) => b.setAttribute('aria-selected', String((i === 0) === (view === 'prog'))));
  }

  const side = h('section', { class: 'panel plc-side', 'aria-label': t('Elements', 'Prvky') }, h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Elements', 'Prvky'))), palette, inspector);
  const progPanel = h(
    'section',
    { class: 'panel plc-prog', 'aria-label': t('Ladder program', 'Žebříčkový program') },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Program', 'Program')), h('div', { class: 'plc-modes', role: 'group', 'aria-label': t('PLC mode', 'Režim PLC') }, stopBtn, runBtn), h('div', { class: 'spacer' }), undoBtn, clearBtn),
    stage,
    hintEl,
  );
  const machinePanel = h(
    'section',
    { class: 'panel plc-right', 'aria-label': t('PLC and machine', 'PLC a stroj') },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, free ? pick : def.plant.title), h('div', { class: 'spacer' }), resetBtn),
    h('div', { class: 'plc-world' }, patron, machine, ioList),
  );
  const bench = h('div', { class: 'plc-bench', 'data-view': 'prog' }, side, progPanel, machinePanel);

  const goalsList = h('ul', { class: 'goals' });
  const index = hex ? hex.challenges.indexOf(def.id) : 0;
  const total = hex ? hex.challenges.length : 0;
  const footer = h(
    'footer',
    { class: `challenge-info${free ? ' no-goals' : ''}` },
    h(
      'div',
      { class: 'card brief' },
      h('div', { class: 'card-kicker' }, free ? t('Free build', 'Volná stavba') : hex ? `${total > 1 ? t(`Level ${index + 1} of ${total}`, `Úroveň ${index + 1} z ${total}`) : t('Level', 'Úroveň')} · ${challengeCode(hex, def.id)}` : practiceKicker(def.id)),
      h('h2', {}, def.title),
      linkPartNumbers(h('p', {}, def.brief)),
    ),
    knowledgeCarousel(def),
    free ? null : h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Goals', 'Cíle')), goalsList),
  );

  const mapBtn = iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') });
  const extra: HTMLElement[] = [mapBtn, calculatorButton()];
  if (free) {
    extra.unshift(...projectButtons({
      kind: 'plc',
      data: () => ({ plant: def.plant.id, ladder: toText(prog) }),
      isEmpty: () => !elements(prog).length,
      toast,
      read(data) {
        const d = data as { plant?: unknown; ladder?: unknown };
        if (typeof d?.ladder !== 'string') throw new Error('no program');
        const plant = FREE_PLANTS.find((p) => p.id === d.plant) ?? def.plant;
        const got = parse(d.ladder);
        const skipped = new Skipped();
        for (let i = 0; i < got.skipped; i++) skipped.add('element');
        return { apply: () => free.open(plant.id, toText(got.prog)), skipped };
      },
    }));
  }
  if (DEV_MODE && !free) {
    extra.unshift(
      iconButton(ICONS.eye, t('Dev mode: load a right program', 'Vývojářský režim: nahrát správný program'), () => change(() => (prog = read(def.solve))), { text: t('Dev: Solution', 'Dev: Řešení'), cls: 'dev' }),
      iconButton(ICONS.check, t('Dev mode: mark this level complete', 'Vývojářský režim: označit úroveň jako splněnou'), () => finish(), { text: t('Dev: finish', 'Dev: dokončit'), cls: 'dev' }),
    );
  }
  const el = h(
    'div',
    { class: 'screen challenge-screen plc-screen' },
    topbar({
      crumbs: hex ? [`${hex.code} · ${hex.title}`, `${challengeCode(hex, def.id)} · ${def.title}`] : free ? [SANDBOX_NAMES.plc, def.plant.title] : [SANDBOX_NAMES.plc, `${practiceCode(def.id)} · ${def.title}`],
      lead: !hex && nav.toPractice ? [challengesButton('plc', nav.toPractice, free ? undefined : def.id)] : [],
      onHome: nav.toMenu,
      extra,
      devRestart: {
        title: t('Dev mode: start again here as if never played (the rest of the game stays)', 'Vývojářský režim: začít tady znovu, jako by to nikdy nebylo hrané (zbytek hry zůstane)'),
        run: () => {
          saveProgram(saveId, '');
          if (!free) store.forget(def.id);
          if (hex) nav.toChallenge(hex.id, def.id);
          else nav.toPractice?.('plc', free ? undefined : def.id);
        },
      },
    }),
    h('div', { class: 'view-tabs plc-tabs', role: 'tablist' }, ...tabs),
    bench,
    footer,
  );

  /* ---------------------------------------------------------------- the program */

  function change(f: () => void): void {
    undo.push(toText(prog));
    if (undo.length > 60) undo.shift();
    f();
    after();
  }
  function goBack(): void {
    const text = undo.pop();
    if (text === undefined) return;
    prog = read(text);
    after();
  }
  function after(): void {
    if (!prog.length) prog.push(newRung());
    rig.prog = prog;
    if (sel && !rungOf(prog, sel)) sel = null;
    saveProgram(saveId, elements(prog).length ? toText(prog) : '');
    met = def.goals.map((g) => g.met(() => Rig.scene(def.plant, prog)));
    seen = false;
    draw();
    renderInspector();
    check();
  }

  let pic: LadderDraw = { svg: '', w: 0, h: 0, spots: [] };
  /** The parts of the picture that change while the PLC runs. */
  let live: { flow: [Element, string, number][]; con: [Element, El][]; val: [Element, El][] } = { flow: [], con: [], val: [] };
  function draw(): void {
    pic = drawLadder(prog, { sel, arm: arm?.t ?? null, sym: syms });
    ladder.setAttribute('viewBox', `0 0 ${pic.w} ${pic.h}`);
    ladder.setAttribute('width', String(pic.w));
    ladder.setAttribute('height', String(pic.h));
    ladder.innerHTML = pic.svg;
    live = {
      flow: [...ladder.querySelectorAll('[data-f]')].map((x) => { const [id, side] = x.getAttribute('data-f')!.split(':'); return [x, id, Number(side)]; }),
      con: [...ladder.querySelectorAll('[data-c]')].map((x) => [x, findEl(prog, x.getAttribute('data-c')!)!]),
      val: [...ladder.querySelectorAll('[data-live]')].map((x) => [x, findEl(prog, x.getAttribute('data-live')!)!]),
    };
    palette.querySelectorAll('[data-pal]').forEach((b) => b.classList.toggle('on', Boolean(arm && !arm.move && b.getAttribute('data-pal') === arm.t)));
    stage.classList.toggle('armed', Boolean(arm));
    undoBtn.disabled = !undo.length;
    paint(true);
  }

  function setArm(next: typeof arm): void {
    arm = next;
    if (arm && !arm.move) sel = null;
    draw();
    renderInspector();
    check();
  }

  function drop(i: number): void {
    const spot = pic.spots[i];
    if (!spot || !arm) return;
    const a = arm;
    arm = null;
    change(() => {
      const old = a.move ? findEl(prog, a.move) : undefined;
      const e: El = old ? { ...old, id: newEl(old.t).id } : newEl(a.t, prog);
      if (!insert(prog, e, spot.to)) return;
      if (old) remove(prog, old.id);
      sel = e.id;
    });
    playClick();
  }

  /* ---------------------------------------------------------------- palette and inspector */

  for (const x of def.pal) {
    const [name, what] = EL_NAMES[x];
    const b = h('button', { type: 'button', class: 'plc-pal', 'data-pal': x, title: `${name}: ${what}` }, fragment(elIcon(x)), h('span', {}, h('b', {}, name), h('small', {}, what)));
    palette.append(b);
    b.addEventListener('click', (e) => {
      // A mouse has armed it on the way down already (see startDrag); keyboards and fingers do it here.
      if ((e as PointerEvent).pointerType === 'mouse') return;
      setArm(arm && !arm.move && arm.t === x ? null : { t: x });
    });
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) startDrag(e, { t: x }, arm !== null && !arm.move && arm.t === x);
    });
  }

  const chip = (v: string, on: boolean, attr: string): string => `<button type="button" class="plc-chip${on ? ' on' : ''}" ${attr}="${v}"><b>${v || '–'}</b>${syms[v] ? `<small>${syms[v]}</small>` : ''}</button>`;
  /** Bits a contact, or a counter's R and CD, can look at. */
  function readable(): string[] {
    const blocks = elements(prog).filter((e) => isBlock(e.t));
    const mem = def.mem ? Array.from({ length: MEMORY }, (_, i) => `M${i + 1}`) : [];
    return [
      ...def.plant.inputs.map((x) => `DI${x.n}`), ...def.plant.outputs.map((x) => `DO${x.n}`),
      ...[...new Set(blocks.flatMap((b) => (b.t === 'ctud' ? [`${b.v}.Q`, `${b.v}.QD`] : [`${b.v}.Q`])))].sort(), ...mem,
    ];
  }

  function renderInspector(): void {
    const e = sel ? findEl(prog, sel) : undefined;
    const r = sel ? rungOf(prog, sel) : undefined;
    inspector.classList.toggle('empty', !r);
    if (arm) {
      inspector.innerHTML = `<p class="muted small">${t('Tap a <b>+</b> in the program: on the line for <b>and</b>, under an element for <b>or</b>.', 'Klepni v programu na <b>+</b>: na čáře pro <b>a zároveň</b>, pod prvkem pro <b>nebo</b>.')}</p><div class="plc-btns"><button type="button" class="btn small" data-act="cancel">${t('Cancel', 'Zrušit')}</button></div>`;
      return;
    }
    if (!r) {
      inspector.innerHTML = `<p class="muted small">${t('Pick an element, then tap a + in the program. Tap an element in the program to set it up; drag it or use Move to put it elsewhere.', 'Vyber prvek a klepni v programu na +. Klepnutím na prvek v programu ho nastavíš; tažením nebo tlačítkem Přesunout ho dáš jinam.')}</p>`;
      return;
    }
    const n = prog.indexOf(r);
    const rungBtns = `<button type="button" class="btn small" data-act="up"${n ? '' : ' disabled'} title="${t('Move the rung up', 'Posunout příčku nahoru')}">↑</button><button type="button" class="btn small" data-act="down"${n < prog.length - 1 ? '' : ' disabled'} title="${t('Move the rung down', 'Posunout příčku dolů')}">↓</button>`;
    if (!e) {
      inspector.innerHTML = `<h4>${t(`Rung ${n + 1}`, `Příčka ${n + 1}`)}</h4><p class="muted small">${t('Rungs are worked through from the top down.', 'Příčky se zpracují odshora dolů.')}</p><div class="plc-btns">${rungBtns}<button type="button" class="btn small" data-act="add">${t('New rung below', 'Nová příčka pod')}</button><button type="button" class="btn small danger" data-act="del-rung">${t('Delete rung', 'Smazat příčku')}</button></div>`;
      return;
    }
    const [name, what] = EL_NAMES[e.t];
    const like = def.pal.filter((x) => x !== e.t && ((isContact(x) && isContact(e.t)) || (isCoilEl(x) && isCoilEl(e.t)) || (isTimer(x) && isTimer(e.t)) || (isCounter(x) && isCounter(e.t))));
    let out = `<h4>${name}${e.v ? ` · ${e.v}` : ''}</h4><p class="muted small">${what}</p>`;
    if (like.length) out += `<div class="plc-kinds">${[e.t, ...like].sort((a, b) => def.pal.indexOf(a) - def.pal.indexOf(b)).map((x) => `<button type="button" class="plc-kind${x === e.t ? ' on' : ''}" data-kind="${x}" title="${EL_NAMES[x][0]}">${elIcon(x)}</button>`).join('')}</div>`;
    if (isBlock(e.t)) {
      const p = isTimer(e.t) ? 'T' : 'C';
      out += `<div class="cab-lbl">${t('Name', 'Jméno')}</div><div class="plc-chips">${[1, 2, 3, 4].map((i) => chip(`${p}${i}`, e.v === `${p}${i}`, 'data-v')).join('')}</div>`;
      const num = (label: string, attr: string, val: number, step: number, unit: string): string => `<div class="cab-lbl">${label}</div><div class="plc-num"><button type="button" class="btn small" data-step="-${step}" aria-label="${t('less', 'méně')}">−</button><input type="number" inputmode="decimal" min="0" step="${step}" value="${val}" data-num="${attr}" aria-label="${label}"><span>${unit}</span><button type="button" class="btn small" data-step="${step}" aria-label="${t('more', 'více')}">+</button></div>`;
      if (isTimer(e.t)) out += num(t('Preset time PT', 'Nastavený čas PT'), 'ms', (e.ms ?? 0) / 1000, 0.5, 's');
      else {
        out += num(t('Preset value PV', 'Předvolba PV'), 'pv', e.pv ?? 0, 1, '');
        const opts = (cur: string | undefined): string => ['', ...readable()].map((v) => `<option value="${v}"${v === (cur ?? '') ? ' selected' : ''}>${v ? `${v}${syms[v] ? ` · ${syms[v]}` : ''}` : t('nothing', 'nic')}</option>`).join('');
        out += `<label class="plc-sel">${t('R resets it to 0', 'R ho vynuluje')}<select data-sel="r">${opts(e.r)}</select></label>`;
        if (e.t === 'ctud') out += `<label class="plc-sel">${t('CD counts down', 'CD počítá dolů')}<select data-sel="cd">${opts(e.cd)}</select></label>`;
      }
    } else {
      const vars = isCoilEl(e.t) ? [...def.plant.outputs.map((x) => `DO${x.n}`), ...(def.mem ? Array.from({ length: MEMORY }, (_, i) => `M${i + 1}`) : [])] : readable();
      out += `<div class="cab-lbl">${isCoilEl(e.t) ? t('Writes to', 'Zapisuje do') : t('Looks at', 'Dívá se na')}</div><div class="plc-chips">${vars.map((v) => chip(v, e.v === v, 'data-v')).join('')}</div>`;
    }
    inspector.innerHTML = `${out}<div class="plc-btns"><button type="button" class="btn small" data-act="move">${t('Move', 'Přesunout')}</button><button type="button" class="btn small danger" data-act="del">${t('Delete', 'Smazat')}</button></div>`;
  }

  inspector.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (!b) return;
    const e = sel ? findEl(prog, sel) : undefined;
    const r = sel ? rungOf(prog, sel) : undefined;
    const act = b.dataset.act;
    if (act === 'cancel') setArm(null);
    else if (e && b.dataset.v !== undefined) change(() => (e.v = b.dataset.v!));
    else if (e && b.dataset.kind) {
      change(() => {
        e.t = b.dataset.kind as ElType;
        if (e.t === 'ctud') e.cd ??= '';
      });
    } else if (e && b.dataset.step) change(() => setNum(e, (isTimer(e.t) ? (e.ms ?? 0) / 1000 : e.pv ?? 0) + Number(b.dataset.step)));
    else if (e && act === 'move') setArm({ t: e.t, move: e.id });
    else if (act === 'del') delSel();
    else if (r && (act === 'up' || act === 'down')) {
      change(() => {
        const i = prog.indexOf(r);
        prog.splice(i, 1);
        prog.splice(i + (act === 'up' ? -1 : 1), 0, r);
      });
    } else if (r && act === 'add') {
      change(() => {
        const x = newRung();
        prog.splice(prog.indexOf(r) + 1, 0, x);
        sel = x.id;
      });
    } else if (r && act === 'del-rung') delSel();
  });
  inspector.addEventListener('change', (ev) => {
    const e = sel ? findEl(prog, sel) : undefined;
    const x = ev.target as HTMLInputElement | HTMLSelectElement;
    if (!e) return;
    if (x.dataset.num) change(() => setNum(e, Number(x.value)));
    else if (x.dataset.sel === 'r' || x.dataset.sel === 'cd') {
      const k = x.dataset.sel;
      change(() => (e[k] = x.value));
    }
  });
  function setNum(e: El, v: number): void {
    const x = Number.isFinite(v) ? Math.max(0, v) : 0;
    if (isTimer(e.t)) e.ms = Math.min(MAX_MS, Math.round((x * 1000) / SCAN_MS) * SCAN_MS);
    else e.pv = Math.min(MAX_PV, Math.round(x));
  }
  function delSel(): void {
    const id = sel;
    if (!id) return;
    change(() => {
      if (prog.some((r) => r.id === id)) prog = prog.filter((r) => r.id !== id);
      else remove(prog, id);
      sel = null;
    });
  }

  /* ---------------------------------------------------------------- pointer: tap, and drag with a mouse */

  let ghost: HTMLElement | null = null;
  let stopDrag: (() => void) | null = null;
  /** The mouse went down on something that can be dragged: it arms as it moves, and drops on the nearest +. */
  function startDrag(e: PointerEvent, a: { t: ElType; move?: string }, wasOn = false): void {
    e.preventDefault();
    let moved = false;
    const [x0, y0] = [e.clientX, e.clientY];
    let near = -1;
    const move = (ev: PointerEvent): void => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!moved) {
        moved = true;
        setArm(a);
        ghost = h('div', { class: 'plc-ghost' }, fragment(elIcon(a.t)));
        document.body.append(ghost);
      }
      ghost!.style.transform = `translate(${ev.clientX + 6}px, ${ev.clientY + 6}px)`;
      const box = ladder.getBoundingClientRect();
      const k = pic.w / (box.width || 1);
      const p = { x: (ev.clientX - box.left) * k, y: (ev.clientY - box.top) * k };
      near = -1;
      let best = 46;
      pic.spots.forEach((q, i) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best) [best, near] = [d, i];
      });
      ladder.querySelectorAll('.ld-drop').forEach((m) => m.classList.toggle('near', Number(m.getAttribute('data-spot')) === near));
    };
    const end = (ok: boolean): void => {
      stopDrag?.();
      if (!moved) {
        if (!ok) return;
        if (a.move) select(a.move);
        else setArm(wasOn ? null : a);
      } else if (ok && near >= 0) drop(near);
      else setArm(null);
    };
    const up = (): void => end(true);
    const cancel = (): void => end(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    stopDrag = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      ghost?.remove();
      ghost = null;
      stopDrag = null;
    };
  }
  function select(id: string | null): void {
    sel = id;
    draw();
    renderInspector();
  }

  stage.addEventListener('pointerdown', (e) => {
    const id = (e.target as Element).closest('[data-el]')?.getAttribute('data-el');
    const x = id && !arm ? findEl(prog, id) : undefined;
    if (x && e.pointerType === 'mouse' && e.button === 0) startDrag(e, { t: x.t, move: x.id });
  });
  stage.addEventListener('click', (e) => {
    const tg = e.target as Element;
    const spot = tg.closest('[data-spot]');
    if (spot) return drop(Number(spot.getAttribute('data-spot')));
    if (arm) return setArm(null);
    const id = tg.closest('[data-el]')?.getAttribute('data-el') ?? tg.closest('[data-rung]')?.getAttribute('data-rung') ?? null;
    if (id !== sel) select(id);
  });

  /* ---------------------------------------------------------------- the machine */

  let held: string | null = null;
  const ctl = (key: string): { kind: 'hold' | 'tap' } | undefined => rig.plant.controls.find((c) => c.key === key);
  function press(key: string): void {
    const c = ctl(key);
    if (!c) return;
    playClick();
    used ||= rig.run;
    if (c.kind === 'tap') rig.m[key] = rig.m[key] ? 0 : 1;
    else {
      release();
      held = key;
      rig.m[key] = 1;
    }
    paint(true);
  }
  function release(): void {
    if (held) rig.m[held] = 0;
    held = null;
  }
  machine.addEventListener('pointerdown', (e) => {
    const key = (e.target as Element).closest('[data-ctl]')?.getAttribute('data-ctl');
    if (!key) return;
    e.preventDefault();
    machine.setPointerCapture(e.pointerId);
    press(key);
  });
  for (const x of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) machine.addEventListener(x, release);
  // Holding a button on a phone must not open the browser's menu.
  machine.addEventListener('contextmenu', (e) => e.preventDefault());

  function setRun(on: boolean): void {
    if (on === rig.run) return;
    rig.setRun(on);
    seen = used = false;
    runFrom = rig.now;
    playClick();
    paint(true);
    check();
  }

  let lastPatron = '';
  let lastMachine = '';
  function paint(force = false): void {
    const run = rig.run;
    if (force) {
      runBtn.classList.toggle('on', run);
      stopBtn.classList.toggle('on', !run);
      runBtn.setAttribute('aria-pressed', String(run));
      stopBtn.setAttribute('aria-pressed', String(!run));
      bench.classList.toggle('running', run);
    }
    const { flow, bits, timers, counters } = rig.plc;
    for (const [x, id, side] of live.flow) x.classList.toggle('on', run && Boolean(flow[id]?.[side as 0 | 1]));
    for (const [x, e] of live.con) x.classList.toggle('on', run && Boolean(e.v) && (isCoilEl(e.t) ? Boolean(bits[e.v]) : e.t === 'no' ? Boolean(bits[e.v]) : e.t === 'nc' ? !bits[e.v] : Boolean(flow[e.id]?.[1])));
    for (const [x, e] of live.val) {
      const txt = run ? liveText(e, isTimer(e.t) ? timers[e.v] ?? {} : counters[e.v] ?? {}) : isTimer(e.t) ? '' : 'CV 0';
      if (x.textContent !== txt) x.textContent = txt;
    }
    const di = rig.di;
    const out = rig.out;
    const pat = drawPatron({ di, out, run, blink: Math.floor(rig.now / 500) % 2 === 0, ins: bySym(def.plant.inputs), outs: bySym(def.plant.outputs) });
    if (pat !== lastPatron) patron.innerHTML = lastPatron = pat;
    const mac = def.plant.draw(rig.m, out);
    if (mac !== lastMachine) machine.innerHTML = lastMachine = mac;
    ioList.querySelectorAll('[data-io]').forEach((row) => {
      const v = row.getAttribute('data-io')!;
      row.classList.toggle('on', (v[1] === 'I' ? di : out)[Number(v[2]) - 1]);
    });
  }

  let frame = 0;
  let last = 0;
  let acc = 0;
  let fault: string | null = null;
  const loop = (now: number): void => {
    frame = requestAnimationFrame(loop);
    acc += Math.min(100, last ? now - last : 0);
    last = now;
    let n = 0;
    for (; acc >= SCAN_MS; acc -= SCAN_MS, n++) rig.tick();
    if (!n) return;
    paint();
    const f = rig.fault;
    const tried = !seen && rig.out.some(Boolean) && (used || rig.now - runFrom > 6000);
    if (f !== fault || tried) {
      fault = f;
      seen ||= tried;
      check();
    }
  };

  /* ---------------------------------------------------------------- goals and hints */

  function hint(): { level: 'info' | 'good' | 'warn'; text: string } {
    if (fault) return { level: 'warn', text: fault + ' ' + t('“Reset machine” puts it right.', 'Tlačítko „Stroj znovu“ to napraví.') };
    if (arm) return { level: 'info', text: t('Tap a + where it should go.', 'Klepni na +, kam má přijít.') };
    const l = lint(prog);
    switch (l?.kind) {
      case 'empty': return { level: 'info', text: t('The program is empty. Pick an element and tap a + in the first rung.', 'Program je prázdný. Vyber prvek a klepni na + v první příčce.') };
      case 'unset': return { level: 'warn', text: t('There is a ? in the program: tap that element and choose its bit.', 'V programu je ?: klepni na ten prvek a vyber mu bit.') };
      case 'open': return { level: 'warn', text: t(`Rung ${l.rung} has no coil: its power goes nowhere.`, `Příčka ${l.rung} nemá cívku: její proud nikam nevede.`) };
      case 'always': return { level: 'warn', text: t(`Rung ${l.rung} has no contact: its coil is on all the time.`, `Příčka ${l.rung} nemá kontakt: její cívka je zapnutá pořád.`) };
      case 'twice': return { level: 'warn', text: t(`${l.v} has a coil in rungs ${l.rungs.join(' and ')}: the last one wins. Join them into one rung.`, `${l.v} má cívku v příčkách ${l.rungs.join(' a ')}: vyhraje ta poslední. Spoj je do jedné příčky.`) };
      case 'mixed': return { level: 'warn', text: t(`${l.v} has a plain coil and Set or Reset as well: the coil overwrites it every scan. Use one or the other.`, `${l.v} má obyčejnou cívku a k tomu Set nebo Reset: cívka ho každý cyklus přepíše. Použij jedno, nebo druhé.`) };
      case 'instance': return { level: 'warn', text: t(`${l.v} is used by two blocks: give each its own name.`, `${l.v} používají dva bloky: dej každému vlastní jméno.`) };
    }
    if (!rig.run) return { level: 'info', text: t('Switch the PLC to RUN and work the machine.', 'Přepni PLC do RUN a vyzkoušej stroj.') };
    if (def.goals.length && met.every(Boolean)) return { level: 'good', text: seen ? t('It does all it should.', 'Dělá všechno, co má.') : t('The program is right. Now try it on the machine.', 'Program je správně. Teď ho zkus na stroji.') };
    return { level: 'info', text: t('Running. The live path is lit: follow it to see what stops it.', 'Běží. Živá cesta svítí: jdi po ní a uvidíš, kde se zastaví.') };
  }

  const TRY = t('In RUN: try it on the machine until an output comes on.', 'V RUN: vyzkoušej to na stroji, dokud nesepne výstup.');
  let lastGoals = '';
  function check(): void {
    const all = [...met, met.every(Boolean) && rig.run && seen];
    const key = JSON.stringify(all);
    if (!free && key !== lastGoals) {
      lastGoals = key;
      goalsList.replaceChildren(...[...def.goals.map((g) => g.label), TRY].map((label, i) => h('li', { class: all[i] ? 'met' : '' }, fragment(all[i] ? ICONS.check : ICONS.circle), h('span', {}, label))));
    }
    const x = hint();
    hintEl.className = `hint plc-hint ${x.level}`;
    hintEl.replaceChildren(fragment(x.level === 'good' ? ICONS.check : x.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, x.text));
    if (!free && !done && all.every(Boolean)) finish();
  }

  function finish(): void {
    if (done || free) return;
    done = true;
    if (!hex) {
      if (nav.toPractice) practiceDone('plc', def.id, def.title, def.success, nav.toPractice, (next) => next && addNextButton(mapBtn, next, 'challenge'));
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
      if (next && !justMastered) buttons.push({ label: t('Back to the map', 'Zpět na mapu'), onClick: () => nav.toMap() }, { label: t('Next Level', 'Další úroveň'), primary: true, onClick: () => nav.toChallenge(hex.id, next) });
      else buttons.push({ label: t('Back to the map', 'Zpět na mapu'), primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      modal(body, buttons, { onDismiss: keep });
    }, 1200);
  }

  /* ---------------------------------------------------------------- keys */

  const busy = (e: KeyboardEvent): boolean => Boolean(document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, textarea, select, .calculator'));
  const onKey = (e: KeyboardEvent): void => {
    if (busy(e)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') goBack();
    else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) delSel();
    else if (e.key === 'Escape' && arm) setArm(null);
    else if (/^[1-4]$/.test(e.key)) {
      const c = rig.plant.controls[Number(e.key) - 1];
      if (!c || e.repeat) return;
      press(c.key);
    } else return;
    e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (/^[1-4]$/.test(e.key)) release();
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', release);

  track(free ? 'plc-sandbox' : `challenge-start/${def.id}`);
  after();
  frame = requestAnimationFrame(loop);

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
        ],
        [{ label: t('Start', 'Začít'), primary: true, onClick: () => store.markIntroSeen(def.id) }],
        { dismissable: false },
      );
    }, 150);
  }

  return {
    el,
    destroy() {
      cancelAnimationFrame(frame);
      stopDrag?.();
      window.clearTimeout(toastTimer);
      window.removeEventListener('blur', release);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
    },
  };
}
