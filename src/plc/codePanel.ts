/**
 * The Code window of the cabinet: the program editor (ladder, Structured Text or function blocks), RUN and STOP, the
 * controller's front and the machine it controls. The program talks to the machine only through the
 * wires of the cabinet: `host.wire` says what arrives at the other end.
 */

import { t } from '../i18n';
import { iconButton } from '../ui/chrome';
import { h, s, fragment } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playClick, setBell } from '../ui/sound';
import { store } from '../state/store';
import type { Hint } from './editor';
import { readFbd } from './fbd';
import { fbdEditor } from './fbdEditor';
import { SCAN_MS } from './ladder';
import { ladderEditor } from './ladderEditor';
import type { PlcChallengeDef } from './plcChallenges';
import { PATRON_VIEW, drawPatron } from './plcDraw';
import { VIEW, type Control, type PlantState } from './plants';
import { Rig, type Link } from './rig';
import { loadProgram, saveProgram } from './save';
import { compile } from './st';
import { stWords } from './stChallenges';
import { stEditor } from './stEditor';

export interface CodeHost {
  toast(text: string): void;
  /** The machine's contacts, or the program's outputs (bit 0 = DO1), are different now: what comes through the wires. */
  wire(contacts: boolean[], outs: number, run: boolean): Link;
  /** Phase 2 may stand differently: show it. */
  goals(): void;
  /** What stands in the way outside the program (no PLC power…), if anything. */
  blocked(): string | null;
  /** The machine moved: draw it wherever else it is shown. */
  drawn(machine: string): void;
  /** Whether the machine is on the screen in another window. */
  machineShown(): boolean;
  /** Extra things for the window's bar (the sandbox: language and machine). */
  bar?: HTMLElement[];
}

export interface CodePanel {
  el: HTMLElement;
  /** Each goal of the program, and last that it was tried on the machine. */
  met(): boolean[];
  /** The machine as it is now. */
  machine(): PlantState;
  /** The analog voltages now: from the machine, and from the PLC. */
  volts(): { ai: number; ao: number };
  /** The wiring changed: look again at what comes through. */
  rewire(): void;
  hasControl(key: string): boolean;
  press(key: string): void;
  release(): void;
  load(text: string): void;
  text(): string;
  key(e: KeyboardEvent): boolean;
  keyUp(e: KeyboardEvent): void;
  start(): void;
  destroy(): void;
}

/** The last goal of every program. */
export const TRY = t('Feed on, PLC in RUN: work the machine until one of its loads runs.', 'Přívod zapnutý, PLC v RUN: vyzkoušej stroj, dokud se nerozběhne některá jeho zátěž.');

export function codePanel(def: PlcChallengeDef, saveId: string, host: CodeHost): CodePanel {
  const st = def.lang === 'st';
  /** No machine of its own (the free cabinet's motors and floats): only the terminals. */
  const bare = !def.plant.draw(def.plant.fresh(), [false, false, false, false], 0);
  const rig = new Rig(def.plant, st ? compile('').prog! : def.lang === 'fbd' ? readFbd('') : []);
  if (st) rig.st!.watch();
  rig.run = false;
  let met: boolean[] = [];
  /** Since the PLC went to RUN: the player has worked the machine, and a load has run after that (or by itself, a while in). */
  let used = false;
  let runFrom = 0;
  let seen = false;

  const syms: Record<string, string> = {};
  for (const x of def.plant.inputs) syms[`DI${x.n}`] = x.sym;
  for (const x of def.plant.outputs) syms[`DO${x.n}`] = x.sym;
  if (def.plant.ain) syms.AI1 = def.plant.ain.sym;
  if (def.plant.aout) syms.AO1 = def.plant.aout.sym;
  const nets = def.plant.net?.vars ?? [];
  for (const x of nets) syms[x.v] = '';
  const bySym = (list: { n: number; sym: string }[]): Record<number, string> => Object.fromEntries(list.map((x) => [x.n, x.sym]));

  /* ---------------------------------------------------------------- the wiring */

  let wired = '';
  const outMask = (): number => rig.out.reduce((m, on, i) => (on ? m | (1 << i) : m), 0);
  /** Ask the cabinet only when a contact, an output or the mode has changed. */
  function rewire(force = false): void {
    // Losing or getting power changes what the program does, which the wires then carry: a few rounds settle it.
    for (let k = 0; k < 4; k++) {
      const contacts = def.plant.read(rig.m);
      const outs = outMask();
      const key = `${contacts.map(Number).join('')}/${outs}/${Number(rig.run)}`;
      if (!force && key === wired) return;
      force = false;
      wired = key;
      const was = rig.link?.on ?? false;
      const link = host.wire(contacts, outs, rig.run);
      rig.link = link;
      if (was !== link.on) {
        // Power back: the program starts from the beginning, like after RUN.
        if (link.on && rig.run) restart();
        paint(true);
      }
    }
  }
  function restart(): void {
    rig.setRun(false);
    rig.setRun(true);
    seen = used = false;
    runFrom = rig.now;
  }

  /* ---------------------------------------------------------------- pieces of the window */

  const hintEl = h('div', { class: 'hint plc-hint', role: 'status', 'aria-live': 'polite' });
  const ed = (st ? stEditor : def.lang === 'fbd' ? fbdEditor : ladderEditor)({
    def, rig, syms, toast: host.toast, check, changed,
    words: new Set([...(def.words ?? []), ...stWords(store.isCompleted)]),
    text: loadProgram(saveId) ?? def.start ?? '',
    paint: () => paint(true),
  });

  const runBtn = h('button', { type: 'button', class: 'plc-mode run' }, 'RUN');
  const stopBtn = h('button', { type: 'button', class: 'plc-mode stop' }, 'STOP');
  runBtn.addEventListener('click', () => setRun(true));
  stopBtn.addEventListener('click', () => setRun(false));
  const clearBtn = def.start ? iconButton(ICONS.reset, t('Bring back the program that was here at first', 'Vrátit program, který tu byl na začátku'), () => {
    ed.load(def.start!);
    host.toast(t('The first program is back. Undo returns yours.', 'Původní program je zpátky. Tlačítko Zpět vrátí tvůj.'));
  }, { cls: 'small' }) : iconButton(ICONS.trash, t('Delete the whole program', 'Smazat celý program'), () => ed.clear(), { cls: 'small' });

  const patron = s('svg', { class: 'plc-patron', viewBox: `0 0 ${PATRON_VIEW.w} ${PATRON_VIEW.h}` });
  const machine = s('svg', { class: 'plc-machine', viewBox: `0 0 ${VIEW.w} ${VIEW.h}` });
  const resetBtn = iconButton(ICONS.reset, t('Put the machine back as it was at the start', 'Vrátit stroj do výchozího stavu'), () => {
    rig.m = rig.plant.fresh();
    rewire();
    paint(true);
  }, { text: t('Reset machine', 'Stroj znovu'), cls: 'small' });
  const ioList = h('table', { class: 'plc-io' });
  ioList.innerHTML = [...def.plant.inputs.map((x) => ({ ...x, v: `DI${x.n}` })), ...def.plant.outputs.map((x) => ({ ...x, v: `DO${x.n}` }))].map((x) => `<tr data-io="${x.v}"><td class="v">${x.v}</td><td class="s">${x.sym}</td><td>${x.name}</td></tr>`).join('')
    + [{ v: 'AI1', a: def.plant.ain }, { v: 'AO1', a: def.plant.aout }].map(({ v, a }) => (a ? `<tr data-io="${v}"><td class="v">${v}</td><td class="s">${a.sym}</td><td>${a.name} <b class="volts"></b></td></tr>` : '')).join('')
    + nets.map((x) => `<tr data-io="${x.v}"><td class="v" colspan="2">${x.v}</td><td>${x.what}</td></tr>`).join('');

  // No room for the program and the machine side by side: these two switch between them.
  const views = (['prog', 'machine'] as const).map((view) => {
    const b = h('button', { class: 'plc-mode', type: 'button', 'aria-pressed': String(view === 'prog') }, view === 'prog' ? t('Program', 'Program') : t('Machine', 'Stroj'));
    b.addEventListener('click', () => setView(view));
    return b;
  });
  const viewsEl = h('div', { class: 'plc-modes plc-views', role: 'group' }, ...views);
  function setView(view: 'prog' | 'machine'): void {
    bench.dataset.view = view;
    views.forEach((b, i) => {
      b.classList.toggle('on', (i === 0) === (view === 'prog'));
      b.setAttribute('aria-pressed', String((i === 0) === (view === 'prog')));
    });
  }

  const side = h('section', { class: 'plc-side', 'aria-label': ed.sideTitle }, ...ed.side);
  const prog = h('section', { class: 'plc-prog', 'aria-label': ed.label }, ed.stage);
  const right = h(
    'section',
    { class: 'plc-right', 'aria-label': t('PLC and machine', 'PLC a stroj') },
    ...(bare ? [] : [h('div', { class: 'plc-right-head' }, h('b', {}, def.plant.title), h('div', { class: 'spacer' }), resetBtn)]),
    h('div', { class: 'plc-world' }, patron, ...(bare ? [] : [machine]), ioList),
  );
  const bench = h('div', { class: `plc-bench${st ? ' st' : ''}`, 'data-view': 'prog' }, side, prog, right);
  const el = h(
    'div',
    { class: 'code-body' },
    h('div', { class: 'code-bar' }, h('div', { class: 'plc-modes', role: 'group', 'aria-label': t('PLC mode', 'Režim PLC') }, stopBtn, runBtn), viewsEl, ...(host.bar ?? []), h('div', { class: 'spacer' }), h('div', { class: 'code-edit' }, ed.undoBtn, clearBtn)),
    bench,
    hintEl,
  );
  setView('prog');

  /* ---------------------------------------------------------------- the program */

  function changed(): void {
    const p = ed.program();
    // A text with a mistake in it stays on the screen; the PLC goes on with the last one it could take.
    if (p) rig.prog = p;
    saveProgram(saveId, ed.text());
    met = def.goals.map((g) => p !== null && g.met(() => Rig.scene(def.plant, p), ed.text()));
    seen = false;
  }

  /* ---------------------------------------------------------------- the machine */

  let held: string | null = null;
  const ctl = (key: string): Control | undefined => rig.plant.controls.find((c) => c.key === key);
  function press(key: string): void {
    const c = ctl(key);
    if (!c) return;
    playClick();
    used ||= rig.live;
    if (c.kind === 'step') rig.m[c.of!] = Math.min(10, Math.max(0, rig.m[c.of!] + c.by!));
    else if (c.kind === 'tap') rig.m[key] = rig.m[key] ? 0 : 1;
    else {
      release();
      held = key;
      rig.m[key] = 1;
    }
    rewire();
    paint(true);
  }
  function release(): void {
    if (!held) return;
    rig.m[held] = 0;
    held = null;
    rewire();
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
      host.toast(t('The program has a mistake: put it right first.', 'V programu je chyba: nejdřív ji oprav.'));
      return;
    }
    if (rig.crash) rig.setRun(false);
    rig.setRun(on);
    seen = used = false;
    runFrom = rig.now;
    playClick();
    rewire();
    // On a narrow window the machine is what there is to see now, unless the cabinet beside shows it.
    if (on && !bare && !host.machineShown() && viewsEl.offsetParent) setView('machine');
    paint(true);
    check();
  }

  let lastPatron = '';
  let lastMachine = '';
  function paint(force = false): void {
    const run = rig.live;
    if (force) {
      runBtn.classList.toggle('on', rig.run);
      stopBtn.classList.toggle('on', !rig.run);
      runBtn.setAttribute('aria-pressed', String(rig.run));
      stopBtn.setAttribute('aria-pressed', String(!rig.run));
      bench.classList.toggle('running', run);
    }
    if (def.plant.bell) setBell(rig.works[def.plant.bell - 1]);
    ed.paint(run);
    const di = rig.di;
    const out = rig.out;
    const pat = drawPatron({ power: rig.link?.on ?? false, di, out, run, blink: Math.floor(rig.now / 500) % 2 === 0, ins: bySym(def.plant.inputs), outs: bySym(def.plant.outputs), ai: rig.ai, ao: rig.ao, ain: def.plant.ain?.sym, aout: def.plant.aout?.sym });
    if (pat !== lastPatron) patron.innerHTML = lastPatron = pat;
    const mac = def.plant.draw(rig.m, rig.works, rig.volts);
    if (mac !== lastMachine) {
      machine.innerHTML = lastMachine = mac;
      host.drawn(mac);
    }
    ioList.querySelectorAll('[data-io]').forEach((row) => {
      const v = row.getAttribute('data-io')!;
      if (v === 'AI1' || v === 'AO1') {
        const cell = row.querySelector('.volts')!;
        const txt = `${(v === 'AI1' ? rig.ai : rig.ao).toFixed(2)} V`;
        if (cell.textContent !== txt) cell.textContent = txt;
        return;
      }
      row.classList.toggle('on', /^D[IO]\d$/.test(v) ? (v[1] === 'I' ? di : out)[Number(v[2]) - 1] : run && rig.bit(v));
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
    for (; acc >= SCAN_MS; acc -= SCAN_MS) {
      // Without power nothing moves; a contact worked by hand is told by press().
      // Devices on the network have a supply of their own and go on by themselves.
      if (!rig.link?.on && !nets.length) continue;
      rig.tick();
      rewire();
      n++;
    }
    if (!n) return;
    paint();
    const f = rig.crash?.msg ?? rig.fault;
    const works = rig.link!.out.some(Boolean) || rig.volts > 0;
    const tried = !seen && rig.live && works && (used || rig.now - runFrom > 6000);
    if (f !== fault || tried) {
      fault = f;
      seen ||= tried;
      check();
    }
  };

  /* ---------------------------------------------------------------- the hint */

  function hint(): Hint {
    if (rig.crash) return { level: 'warn', text: t(`Line ${rig.crash.line}: ${rig.crash.msg} Put it right and switch to RUN again.`, `Řádek ${rig.crash.line}: ${rig.crash.msg} Oprav ho a znovu přepni do RUN.`) };
    if (fault) return { level: 'warn', text: fault + ' ' + t('“Reset machine” puts it right.', 'Tlačítko „Stroj znovu“ to napraví.') };
    const own = ed.hint();
    if (own) return own;
    const stop = host.blocked();
    if (stop) return { level: rig.run ? 'warn' : 'info', text: stop };
    if (!rig.run) return { level: 'info', text: t('Switch the PLC to RUN and work the machine.', 'Přepni PLC do RUN a vyzkoušej stroj.') };
    if (def.goals.length && met.every(Boolean)) return { level: 'good', text: seen ? t('It does all it should.', 'Dělá všechno, co má.') : t('The program is right. Now try it on the machine.', 'Program je správně. Teď ho zkus na stroji.') };
    return { level: 'info', text: ed.running };
  }

  let lastHint = '';
  function check(): void {
    const x = hint();
    if (x.level + x.text !== lastHint) {
      lastHint = x.level + x.text;
      hintEl.className = `hint plc-hint ${x.level}`;
      hintEl.replaceChildren(fragment(x.level === 'good' ? ICONS.check : x.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, x.text));
    }
    host.goals();
  }

  window.addEventListener('blur', release);

  return {
    el,
    met: () => [...met, met.every(Boolean) && rig.live && seen],
    rewire() {
      rewire(true);
      check();
      paint(true);
    },
    machine: () => rig.m,
    volts: () => ({ ai: rig.plant.ai?.(rig.m) ?? 0, ao: rig.ao }),
    hasControl: (key) => Boolean(ctl(key)),
    press,
    release,
    load: (text) => ed.load(text),
    text: () => ed.text(),
    key(e) {
      return ed.key(e);
    },
    keyUp(e) {
      if (/^[1-4]$/.test(e.key)) release();
    },
    start() {
      ed.start();
      rewire(true);
      check();
      paint(true);
      frame = requestAnimationFrame(loop);
    },
    destroy() {
      cancelAnimationFrame(frame);
      setBell(false);
      ed.destroy();
      window.removeEventListener('blur', release);
    },
  };
}
