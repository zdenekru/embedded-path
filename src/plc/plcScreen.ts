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
import type { Hint } from './editor';
import { SCAN_MS, parse, toText } from './ladder';
import { ladderEditor } from './ladderEditor';
import { ANALOG_PLANTS, FREE_PLANTS, sandboxSlot, type PlcChallengeDef, type PlcLang } from './plcChallenges';
import { PATRON_VIEW, drawPatron } from './plcDraw';
import { VIEW, type Control, type Plant } from './plants';
import { Rig } from './rig';
import { loadProgram, saveProgram } from './save';
import { compile } from './st';
import { stWords } from './stChallenges';
import { stEditor } from './stEditor';

/** What the workshop needs besides the challenge: which machine, and opening another program. */
export interface PlcFree {
  /** The languages met so far. */
  langs: PlcLang[];
  /** The machines to choose from. */
  plants: Plant[];
  /** Reopen with another machine, another language, or another program. */
  open(next: { plant?: string; lang?: PlcLang; program?: string }): void;
}

/**
 * The program editor (ladder or Structured Text) and the machine it controls. With a hex it is one of its levels, with `free`
 * the open workshop, otherwise one of the workshop's challenges.
 */
export function plcScreen(def: PlcChallengeDef, hex: HexDef | null, nav: ChallengeNav, free?: PlcFree): Screen {
  const saveId = free ? sandboxSlot(def.plant.id, def.lang ?? 'ladder') : def.id;
  const st = def.lang === 'st';
  const rig = new Rig(def.plant, st ? compile('').prog! : []);
  if (st) rig.st!.watch();
  rig.run = false;
  let met: boolean[] = [];
  /** Since the PLC went to RUN: the player has worked the machine, and an output has come on after that (or by itself, a while in). */
  let used = false;
  let runFrom = 0;
  let seen = false;
  let done = false;

  const syms: Record<string, string> = {};
  for (const x of def.plant.inputs) syms[`DI${x.n}`] = x.sym;
  for (const x of def.plant.outputs) syms[`DO${x.n}`] = x.sym;
  if (def.plant.ain) syms.AI1 = def.plant.ain.sym;
  if (def.plant.aout) syms.AO1 = def.plant.aout.sym;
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

  const ed = (st ? stEditor : ladderEditor)({
    def, rig, syms, toast, check, changed,
    words: new Set([...(def.words ?? []), ...stWords(store.isCompleted)]),
    text: loadProgram(saveId) ?? def.start ?? '',
    paint: () => paint(true),
  });
  ed.stage.append(toastEl);

  const runBtn = h('button', { type: 'button', class: 'plc-mode run' }, 'RUN');
  const stopBtn = h('button', { type: 'button', class: 'plc-mode stop' }, 'STOP');
  runBtn.addEventListener('click', () => setRun(true));
  stopBtn.addEventListener('click', () => setRun(false));
  const clearBtn = def.start ? iconButton(ICONS.reset, t('Bring back the program that was here at first', 'Vrátit program, který tu byl na začátku'), () => {
    ed.load(def.start!);
    toast(t('The first program is back. Undo returns yours.', 'Původní program je zpátky. Tlačítko Zpět vrátí tvůj.'));
  }, { cls: 'small' }) : iconButton(ICONS.trash, t('Delete the whole program', 'Smazat celý program'), () => ed.clear(), { cls: 'small' });

  const patron = s('svg', { class: 'plc-patron', viewBox: `0 0 ${PATRON_VIEW.w} ${PATRON_VIEW.h}` });
  const machine = s('svg', { class: 'plc-machine', viewBox: `0 0 ${VIEW.w} ${VIEW.h}` });
  const resetBtn = iconButton(ICONS.reset, t('Put the machine back as it was at the start', 'Vrátit stroj do výchozího stavu'), () => {
    rig.m = rig.plant.fresh();
    paint(true);
  }, { text: t('Reset machine', 'Stroj znovu'), cls: 'small' });
  const ioList = h('table', { class: 'plc-io' });
  ioList.innerHTML = [...def.plant.inputs.map((x) => ({ ...x, v: `DI${x.n}` })), ...def.plant.outputs.map((x) => ({ ...x, v: `DO${x.n}` }))].map((x) => `<tr data-io="${x.v}"><td class="v">${x.v}</td><td class="s">${x.sym}</td><td>${x.name}</td></tr>`).join('')
    + [{ v: 'AI1', a: def.plant.ain }, { v: 'AO1', a: def.plant.aout }].map(({ v, a }) => (a ? `<tr data-io="${v}"><td class="v">${v}</td><td class="s">${a.sym}</td><td>${a.name} <b class="volts"></b></td></tr>` : '')).join('');

  const pick = h('select', { class: 'plc-pick', 'aria-label': t('Machine', 'Stroj') }, ...(free?.plants ?? []).map((p) => h('option', { value: p.id, selected: p.id === def.plant.id }, p.title)));
  pick.addEventListener('change', () => free?.open({ plant: pick.value }));

  /** The workshop: ladder or text, once both are known. */
  const langPick = free && free.langs.length > 1 ? h('select', { class: 'plc-pick', 'aria-label': t('Language', 'Jazyk') }, h('option', { value: 'ladder', selected: !st }, t('Ladder', 'Žebříček')), h('option', { value: 'st', selected: st }, t('Structured Text', 'Strukturovaný text'))) : null;
  langPick?.addEventListener('change', () => free?.open({ lang: langPick.value as PlcLang }));

  const tabs = (['prog', 'machine'] as const).map((view) => {
    const b = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(view === 'prog') }, view === 'prog' ? t('Program', 'Program') : t('Machine', 'Stroj'));
    b.addEventListener('click', () => setView(view));
    return b;
  });
  function setView(view: 'prog' | 'machine'): void {
    bench.dataset.view = view;
    tabs.forEach((b, i) => b.setAttribute('aria-selected', String((i === 0) === (view === 'prog'))));
  }

  const side = h('section', { class: 'panel plc-side', 'aria-label': ed.sideTitle }, h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, ed.sideTitle)), ...ed.side);
  const progPanel = h(
    'section',
    { class: 'panel plc-prog', 'aria-label': ed.label },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, langPick ?? t('Program', 'Program')), h('div', { class: 'plc-modes', role: 'group', 'aria-label': t('PLC mode', 'Režim PLC') }, stopBtn, runBtn), h('div', { class: 'spacer' }), ed.undoBtn, clearBtn),
    ed.stage,
    hintEl,
  );
  const machinePanel = h(
    'section',
    { class: 'panel plc-right', 'aria-label': t('PLC and machine', 'PLC a stroj') },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, free ? pick : def.plant.title), h('div', { class: 'spacer' }), resetBtn),
    h('div', { class: 'plc-world' }, patron, machine, ioList),
  );
  const bench = h('div', { class: `plc-bench${st ? ' st' : ''}`, 'data-view': 'prog' }, side, progPanel, machinePanel);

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
      data: () => ({ plant: def.plant.id, [st ? 'st' : 'ladder']: ed.text() }),
      isEmpty: () => !ed.text(),
      toast,
      read(data) {
        const d = data as { plant?: unknown; ladder?: unknown; st?: unknown };
        const plant = [...FREE_PLANTS, ...ANALOG_PLANTS].find((p) => p.id === d?.plant) ?? def.plant;
        if (typeof d?.st === 'string') {
          const text = d.st;
          return { apply: () => free.open({ plant: plant.id, lang: 'st', program: text }), skipped: new Skipped() };
        }
        if (typeof d?.ladder !== 'string') throw new Error('no program');
        const got = parse(d.ladder);
        const skipped = new Skipped();
        for (let i = 0; i < got.skipped; i++) skipped.add('element');
        return { apply: () => free.open({ plant: plant.id, lang: 'ladder', program: toText(got.prog) }), skipped };
      },
    }));
  }
  if (DEV_MODE && !free) {
    extra.unshift(
      iconButton(ICONS.eye, t('Dev mode: load a right program', 'Vývojářský režim: nahrát správný program'), () => ed.load(def.solve), { text: t('Dev: Solution', 'Dev: Řešení'), cls: 'dev' }),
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

  function changed(): void {
    const prog = ed.program();
    // A text with a mistake in it stays on the screen; the PLC goes on with the last one it could take.
    if (prog) rig.prog = prog;
    saveProgram(saveId, ed.text());
    met = def.goals.map((g) => prog !== null && g.met(() => Rig.scene(def.plant, prog), ed.text()));
    seen = false;
  }

  /* ---------------------------------------------------------------- the machine */

  let held: string | null = null;
  const ctl = (key: string): Control | undefined => rig.plant.controls.find((c) => c.key === key);
  function press(key: string): void {
    const c = ctl(key);
    if (!c) return;
    playClick();
    used ||= rig.run;
    if (c.kind === 'step') rig.m[c.of!] = Math.min(10, Math.max(0, rig.m[c.of!] + c.by!));
    else if (c.kind === 'tap') rig.m[key] = rig.m[key] ? 0 : 1;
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
    if (on === rig.run && !rig.crash) return;
    if (on && !ed.program()) {
      toast(t('The program has a mistake: put it right first.', 'V programu je chyba: nejdřív ji oprav.'));
      return;
    }
    if (rig.crash) rig.setRun(false);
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
    ed.paint(run);
    const di = rig.di;
    const out = rig.out;
    const pat = drawPatron({ di, out, run, blink: Math.floor(rig.now / 500) % 2 === 0, ins: bySym(def.plant.inputs), outs: bySym(def.plant.outputs), ai: rig.ai, ao: rig.ao, ain: def.plant.ain?.sym, aout: def.plant.aout?.sym });
    if (pat !== lastPatron) patron.innerHTML = lastPatron = pat;
    const mac = def.plant.draw(rig.m, out, rig.ao);
    if (mac !== lastMachine) machine.innerHTML = lastMachine = mac;
    ioList.querySelectorAll('[data-io]').forEach((row) => {
      const v = row.getAttribute('data-io')!;
      if (v[0] === 'A') {
        const cell = row.querySelector('.volts')!;
        const txt = `${(v === 'AI1' ? rig.ai : rig.ao).toFixed(2)} V`;
        if (cell.textContent !== txt) cell.textContent = txt;
        return;
      }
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
    const f = rig.crash?.msg ?? rig.fault;
    const tried = !seen && (rig.out.some(Boolean) || rig.ao > 0) && (used || rig.now - runFrom > 6000);
    if (f !== fault || tried) {
      fault = f;
      seen ||= tried;
      check();
    }
  };

  /* ---------------------------------------------------------------- goals and hints */

  function hint(): Hint {
    if (rig.crash) return { level: 'warn', text: t(`Line ${rig.crash.line}: ${rig.crash.msg} Put it right and switch to RUN again.`, `Řádek ${rig.crash.line}: ${rig.crash.msg} Oprav ho a znovu přepni do RUN.`) };
    if (fault) return { level: 'warn', text: fault + ' ' + t('“Reset machine” puts it right.', 'Tlačítko „Stroj znovu“ to napraví.') };
    const own = ed.hint();
    if (own) return own;
    if (!rig.run) return { level: 'info', text: t('Switch the PLC to RUN and work the machine.', 'Přepni PLC do RUN a vyzkoušej stroj.') };
    if (def.goals.length && met.every(Boolean)) return { level: 'good', text: seen ? t('It does all it should.', 'Dělá všechno, co má.') : t('The program is right. Now try it on the machine.', 'Program je správně. Teď ho zkus na stroji.') };
    return { level: 'info', text: ed.running };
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
    if (ed.key(e)) return e.preventDefault();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-4]$/.test(e.key)) {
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
  ed.start();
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
      ed.destroy();
      window.clearTimeout(toastTimer);
      window.removeEventListener('blur', release);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
    },
  };
}
