import { track, trackOnce } from '../analytics';
import type { HoleId } from '../circuit/breadboard';
import { newMeter, type MeterState } from '../circuit/meter';
import { findFreeSpot } from '../circuit/rules';
import { COLS, MAX_BOARDS, parseHole } from '../circuit/breadboard';
import type { Circuit, LightLevel, Part } from '../circuit/types';
import { challengeCode, nextChallenge, type HexDef } from '../map/hexes';
import { FET_MODELS, LDR_OHMS, LIGHT_LEVELS, LIGHT_NAMES, POT, REG_MODELS, coilKey, fetModel, fetSpec, fetToolName, isCoil, ldrOhms, motorSpeed, rememberGates, pressSupply, rememberTimers, simulate } from '../sim/analyze';
import { newTracer, tracerView, type TracerView } from '../sim/tracer';
import { CURSOR_SNAP, SCREEN_DIVS, TRIG_STEP, T_DIVS, V_DIVS, autoset, effectiveScope, newScope, stepGen, stepIn, type ScopeSettings } from '../sim/scope';
import { bodeGain, newBodeLog, recordBode } from '../sim/bode';
import { PART_NUMBERS } from '../circuit/datasheets';
import { DEV_MODE } from '../devMode';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { datasheetLink, linkPartNumbers } from '../ui/datasheet';
import { iconButton, modal, topbar, type ModalAction, addNextButton } from '../ui/chrome';
import { fragment, h, s } from '../ui/dom';
import { formatFarads, formatOhms, formatTurns, formatWatts, resistorBands } from '../ui/format';
import { ICONS } from '../ui/icons';
import { playBeep, playBurn, playChime, playClick, playFuse } from '../ui/sound';
import { BreadboardView } from '../views/breadboardView';
import type { ScopeCapture } from '../views/meterDraw';
import { DSO_PARK } from '../views/dsoDraw';
import { SchematicView } from '../views/schematicView';
import { basicsTour } from './basicsTour';
import { startTour, type Tour } from './tour';
import type { BenchActions, BenchState } from './bench';
import { BATTERY, BENCH_SCOPE_FROM, LAB_SUPPLY, type ChallengeDef, type GoalCtx, type ToolItem } from './challenges';
import { csPlural, t } from '../i18n';
import { projectButtons } from '../ui/projectButtons';
import { SANDBOX_NAMES, practiceCode, practiceKicker } from '../practice/practice';
import { challengesButton, practiceBefore, practiceDone, unlockNote, type OpenPractice } from '../practice/practiceUi';
import { codeWindow, keepProgram, type CodeWindow } from '../mcu/codeWindow';
import { McuDesk } from '../mcu/desk';
import { freshBoard, isSocket } from '../mcu/uno';
import { ALL_WORDS, BLINK } from '../mcu/words';
import { INSTRUMENT_NAMES, keptBoard, readSandboxProject, sandboxDef, sandboxProject, saveSandbox, type SandboxInstrument, type SandboxKit, type SandboxSave } from './sandbox';

export interface ChallengeNav {
  toMenu(): void;
  toMap(justMastered?: string): void;
  toChallenge(hexId: string, challengeId: string): void;
  /** A sandbox challenge, or the free sandbox (no id). */
  toPractice?: OpenPractice;
}

export interface Screen {
  el: HTMLElement;
  destroy(): void;
}

/** A change the player makes takes no time: the step is this short (seconds). */
const INSTANT_S = 1e-4;
/** A rolling scope keeps this many seconds (the bench scope at 1 s/div shows them all). */
const ROLL_S = 10;

const WIRE_COLORS = ['#2856C4', '#E3B81E', '#2E8B3A', '#E8761C', '#7A3FA8', '#E9E9E9'];

/** Opens the screen as the sandbox: no goals, a choice of instrument and source, the build kept. */
export interface SandboxSetup {
  kit: SandboxKit;
  saved: SandboxSave | null;
  /** Open this build instead (from a project file): it replaces the saved one. */
  load(save: SandboxSave): void;
  /** Once the PCB Maker is open: send this circuit there as a schematic. */
  pcbMaker?: {
    /** The maker already holds a design, which the move replaces. */
    inUse(): boolean;
    move(circuit: Circuit): void;
  };
}

/** `practice`: a Breadboard Sandbox challenge, played like a hex's but opened from the sandbox's list. */
export function challengeScreen(def: ChallengeDef, hex: HexDef | null, nav: ChallengeNav, sandbox?: SandboxSetup, practice = false): Screen {
  let instrument: SandboxInstrument = sandbox ? (sandbox.saved && sandbox.kit.instruments.includes(sandbox.saved.instrument) ? sandbox.saved.instrument : 'none') : 'none';
  if (sandbox) def = sandboxDef(sandbox.kit, instrument);
  const circuit: Circuit = { battery: { ...def.battery }, parts: [] };
  const counters = { R: 0, D: 0, W: 0, S: 0, PB: 0, K: 0, Q: 0, C: 0, L: 0, U: 0, RV: 0, LDR: 0, LA: 0, M: 0, T: 0 };
  let nextId = 1;
  let selectedId: string | null = null;
  let hoverId: string | null = null;
  let meter: MeterState | null = null;
  let burntCount = 0;
  const latched = new Set<string>();
  let completedShown = false;
  /** The guided tour, while it runs. */
  let tour: Tour | null = null;
  let beeping = false;
  let capture: ScopeCapture | null = null;
  let scopeSet: ScopeSettings = { ...newScope(), ...def.scopeStart };
  let tracerSet = newTracer();
  /** The curve tracer's screen, swept again whenever the circuit, the clips or its buttons change. */
  let trace: TracerView | null = null;
  const tracerOn = (): boolean => def.instrument === 'tracer' && Boolean(def.tracer);
  function sweep(): void {
    trace = tracerOn() ? tracerView(circuit, meter, tracerSet, def.tracer!.range, def.tracer!.targets) : null;
  }
  /** The bench scope instead of the simple one: in its own hex, and everywhere once it is earned. */
  function benchScope(): boolean {
    return def.instrument === 'scope' && !def.scopeSingle && !def.bode && (Boolean(def.benchScope) || store.isCompleted(BENCH_SCOPE_FROM));
  }
  // Live time (DC with capacitors, goals held for a while, a rolling scope): seconds on the bench clock.
  let clock = 0;
  const heldSince = new Map<string, number>();
  let roll: { t: number; v: number }[] = [];
  let capsChanging = false;
  let frame = 0;
  let lastFrame = 0;
  let lastSave = 0;
  // The microcontroller board: its program runs on the bench clock, and the Code window writes it.
  const mcuSetup = def.mcu ?? (sandbox?.kit.mcu ? { start: BLINK, words: ALL_WORDS } : undefined);
  let desk = null as McuDesk | null;
  let code: CodeWindow | null = null;
  let deadBefore = 0;
  /** Lay the board on the desk (the circuit's `mcu`), or take it away. */
  function setDesk(): void {
    desk = circuit.mcu ? new McuDesk(circuit, () => settle(INSTANT_S)) : null;
    deadBefore = circuit.mcu?.dead.length ?? 0;
  }

  /** Put the board (and meter) back to how the challenge starts. */
  function restart(): void {
    circuit.parts = (def.initial ?? []).map((p) => ({ ...p, legs: [...p.legs] as [HoleId, HoleId] }));
    recount();
    // The sandbox keeps the UNO and its program too.
    if (def.mcu) circuit.mcu = freshBoard();
    else if (circuit.mcu) circuit.mcu = keptBoard(circuit.mcu);
    setDesk();
    meter = freshMeter();
    // The sandbox keeps its source (DC or AC, either way round) when the board is cleared.
    circuit.battery = sandbox ? { ...circuit.battery } : { ...def.battery };
    capture = null;
    scopeSet = { ...newScope(), ...def.scopeStart };
    tracerSet = newTracer();
    burntCount = 0;
    latched.clear();
    heldSince.clear();
    roll = [];
    selectedId = null;
  }
  /** New parts get the next free number after the highest label of their kind. */
  function recount(): void {
    for (const key of Object.keys(counters) as (keyof typeof counters)[]) counters[key] = 0;
    for (const p of circuit.parts) {
      const m = /^([A-Z]+)(\d+)$/.exec(p.label);
      if (m && m[1] in counters) counters[m[1] as keyof typeof counters] = Math.max(counters[m[1] as keyof typeof counters], Number(m[2]));
      const n = /^p(\d+)$/.exec(p.id);
      if (n) nextId = Math.max(nextId, Number(n[1]) + 1);
    }
  }
  function freshMeter(): MeterState | null {
    if (!def.meter) return null;
    const parked = benchScope() || tracerOn() ? { red: { park: { ...DSO_PARK.red } }, black: { park: { ...DSO_PARK.black } } } : {};
    return { ...newMeter(), ...parked, ...(def.instrument === 'scope' ? { mode: 'V' as const } : {}), ...def.meterStart };
  }
  restart();
  if (sandbox?.saved) {
    circuit.battery = { ...sandbox.saved.battery };
    circuit.parts = sandbox.saved.parts.map((p) => ({ ...p, legs: [...p.legs] as [HoleId, HoleId] }));
    circuit.boards = Math.min(MAX_BOARDS, Math.max(1, sandbox.saved.boards ?? 1));
    // The saved board may have an AC source the player can no longer pick (after a progress reset).
    if (!sandbox.kit.ac) circuit.battery.ac = undefined;
    if (!sandbox.kit.supply && circuit.battery.supply) circuit.battery = { ...BATTERY, plus: circuit.battery.plus, minus: circuit.battery.minus };
    if (sandbox.kit.mcu && sandbox.saved.mcu) circuit.mcu = keptBoard(sandbox.saved.mcu);
    circuit.parts = circuit.parts.filter((p) => circuit.mcu || !p.legs.some(isSocket));
    setDesk();
    recount();
  }
  let sim = simulate(circuit, meter, INSTANT_S);
  desk?.after(sim);
  sweep();

  const rolling = (): boolean => def.instrument === 'scope' && !def.scopeSingle && !circuit.battery.ac && meter?.mode === 'V';
  /** The scope as it acts now: AUTO follows the signal. */
  const scopeNow = (): ScopeSettings | null => (benchScope() ? effectiveScope(scopeSet, sim.scope, circuit.battery.ac?.hz, rolling() ? roll.filter((r) => r.t >= clock - scopeSet.tdiv * SCREEN_DIVS.x).map((r) => r.v) : undefined) : null);
  const bodeLog = newBodeLog();
  const bodeNow = (): BenchState['bode'] => (def.bode ? { points: bodeLog.points, hz: circuit.battery.ac?.hz ?? 0, gain: bodeGain(circuit, sim) } : null);
  const state = (): BenchState => ({ circuit, sim, selectedId, hoverId, meter, hideCurrents: def.hideCurrents, capture, roll: rolling() ? { now: clock, points: roll } : null, scope: scopeNow(), tracer: trace, scopeOnDesk: def.instrument === 'scope', bode: bodeNow() });
  const goalCtx = (): GoalCtx => ({ sim, circuit, meter, reading: sim.meter, burntCount, latched, capture, scope: scopeNow(), tracer: trace, bode: def.bode ? bodeLog.points : null, mcu: desk?.view() ?? null });
  /** Knobs, buttons and cursors changed: the circuit did not, but goals may look at the settings. */
  function scopeChanged(): void {
    render();
    checkComplete();
  }

  const actions: BenchActions = {
    addPart(spec, legs) {
      const { kind } = spec;
      const prefix = ({ led: 'D', rgb: 'D', resistor: 'R', switch: 'S', spdt: 'S', button: 'PB', relay: 'K', npn: 'Q', pnp: 'Q', diode: 'D', zener: 'D', capacitor: 'C', inductor: 'L', timer: 'U', pot: 'RV', ldr: 'LDR', lamp: 'LA', reg: 'U', motor: 'M', transformer: 'T', fet: 'Q' } as const)[kind];
      const label = `${prefix}${++counters[prefix]}`;
      const part: Part = { id: `p${nextId++}`, kind, label, legs };
      if (kind === 'reg') part.model = spec.model ?? 'LM7805';
      if (kind === 'fet') part.fet = spec.fet ?? '2N7000';
      if (kind === 'pot') {
        part.ohms = spec.ohms ?? POT.defaultOhms;
        part.pos = 0.5;
      }
      if (kind === 'resistor') {
        part.ohms = spec.ohms;
        if (spec.unmarked) part.unmarked = spec.unmarked;
        if (spec.smd) part.smd = true;
      }
      if (kind === 'transformer') part.turns = spec.turns ?? 1;
      if (kind === 'capacitor') {
        part.uf = spec.uf;
        if (spec.ratedV) part.ratedV = spec.ratedV;
        if (spec.film) part.film = true;
      }
      if (kind === 'led' && spec.ledColor && spec.ledColor !== 'red') part.ledColor = spec.ledColor;
      if (kind === 'switch' || kind === 'spdt' || kind === 'button') part.closed = false;
      circuit.parts.push(part);
      selectedId = part.id;
      update();
    },
    addWire(a, b) {
      circuit.parts.push({ id: `p${nextId++}`, kind: 'wire', label: `W${++counters.W}`, legs: [a, b], color: wireColor(a, b) });
      update();
    },
    toggleSwitch(id) {
      const part = circuit.parts.find((p) => p.id === id);
      if (!part || (part.kind !== 'switch' && part.kind !== 'spdt')) return;
      part.closed = !part.closed;
      playClick();
      update();
    },
    pressButton(id, down) {
      const part = circuit.parts.find((p) => p.id === id);
      if (!part || part.kind !== 'button' || Boolean(part.closed) === down) return;
      part.closed = down;
      if (down) playClick();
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
        toast(t('Spare fuse fitted. The meter is ready again.', 'Náhradní pojistka je vyměněná. Multimetr je zase připravený.'));
      }
      update();
    },
    moveProbe(which, pos) {
      if (!meter) return;
      meter[which] = pos;
      update();
    },
    scopeCommand(cmd) {
      if (cmd.startsWith('gen:')) {
        const ac = circuit.battery.ac;
        if (!ac?.tunable) return;
        const hz = stepGen(ac.hz, Number(cmd.slice(4)) as 1 | -1 | 10 | -10);
        if (hz === ac.hz) return;
        circuit.battery.ac = { ...ac, hz };
        playClick();
        update();
        return;
      }
      if (cmd.startsWith('psu:')) {
        if (!circuit.battery.supply) return;
        circuit.battery = pressSupply(circuit.battery, cmd);
        playClick();
        update();
        return;
      }
      if (cmd.startsWith('tracer:')) {
        if (!tracerOn()) return;
        if (cmd === 'tracer:hold') tracerSet = { ...tracerSet, held: trace?.live ? trace.live.map((p) => ({ ...p })) : null };
        else if (cmd === 'tracer:clear') tracerSet = { ...tracerSet, held: null };
        else if (cmd === 'tracer:flip') tracerSet = { ...tracerSet, flip: !tracerSet.flip };
        playClick();
        sweep();
        scopeChanged();
        return;
      }
      const now = scopeNow();
      if (!now) return;
      const [knob, dir] = cmd.split(':') as [string, string | undefined];
      const d = dir === '+1' ? 1 : -1;
      if (knob === 'vdiv') scopeSet = { ...now, auto: false, vdiv: stepIn(V_DIVS, now.vdiv, d) };
      else if (knob === 'tdiv') scopeSet = { ...now, auto: false, tdiv: stepIn(T_DIVS, now.tdiv, d) };
      else if (knob === 'trig') scopeSet = { ...now, auto: false, trig: Math.round((now.trig + d * TRIG_STEP) / TRIG_STEP) * TRIG_STEP };
      else if (knob === 'auto') scopeSet = autoset(scopeSet, sim.scope, circuit.battery.ac?.hz);
      else if (knob === 'cursors') scopeSet = { ...scopeSet, cursors: scopeSet.cursors === 'off' ? 'time' : scopeSet.cursors === 'time' ? 'volts' : 'off' };
      playClick();
      scopeChanged();
    },
    moveCursor(id, at) {
      const half = SCREEN_DIVS.y / 2;
      const v = Math.round(at / CURSOR_SNAP) * CURSOR_SNAP;
      const clamped = id[0] === 'x' ? Math.max(0, Math.min(SCREEN_DIVS.x, v)) : Math.max(-half, Math.min(half, v));
      if (Math.abs(scopeSet[id] - clamped) < 1e-9) return;
      scopeSet = { ...scopeSet, [id]: Number(clamped.toFixed(2)) };
      scopeChanged();
    },
    mcu(cmd) {
      if (!circuit.mcu) return;
      playClick();
      if (cmd === 'reset') {
        desk?.start();
        update();
        return;
      }
      circuit.mcu.usb = !circuit.mcu.usb;
      update();
      // The cable opens the Code window; pulled out, there is only the board to watch.
      if (circuit.mcu.usb) showView('code');
      else if (workbench.dataset.view === 'code') showView('bb');
      if (circuit.mcu.usb && matchMedia('(pointer: fine)').matches) code?.focus();
    },
    notify(text) {
      toast(text);
    },
  };

  function wireColor(a: HoleId, b: HoleId): string {
    const rails = [a, b].map((x) => x.slice(0, 2));
    if (rails.includes('tp') || rails.includes('bp')) return '#C9281C';
    if (rails.includes('tn') || rails.includes('bn')) return '#1F1F1F';
    if ([a, b].some((x) => x === 'u:VIN' || x === 'u:5V' || x === 'u:3V3')) return '#C9281C';
    if ([a, b].some((x) => x.startsWith('u:GND'))) return '#1F1F1F';
    return WIRE_COLORS[(counters.W - 1 + WIRE_COLORS.length) % WIRE_COLORS.length];
  }

  // ---------------------------------------------------------------- views

  const newBreadboard = (): BreadboardView =>
    new BreadboardView(actions, { meter: Boolean(def.meter), scope: def.instrument === 'scope' ? { single: Boolean(def.scopeSingle), bench: benchScope() } : undefined, tracer: tracerOn() });
  let bb = newBreadboard();
  const sch = new SchematicView(actions);
  sch.setFlow(store.get().settings.flow);

  const selectionBar = h('div', { class: 'selection-bar' });
  const hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const toastEl = h('div', { class: 'toast', role: 'status', hidden: true });

  const bbZoom = zoomControls({ zoom: (f) => bb.zoom(f), fit: () => bb.fit() });
  const bbStage = h('div', { class: 'stage bb-stage' }, bb.el, bbZoom, toastEl, hintEl);
  // Sandbox: which value lists in the parts bin are unrolled (kept when the bin is rebuilt).
  const openGroups = new Set<string>();
  const makeToolbox = (): HTMLElement =>
    buildToolbox(
      def,
      (item, e, btn) => bb.beginNewPart(item, e, btn),
      (item) => {
        // Keyboard activation: drop the part in the first free spot.
        const legs = findFreeSpot(circuit, item.kind);
        if (legs) actions.addPart(item, legs);
      },
      benchScope(),
      sandbox ? { openGroups, instruments: instrumentButtons() } : undefined,
    );
  let toolbox = makeToolbox();
  // With a prebuilt board or a meter, the button restarts the whole attempt, not just the board.
  const prebuilt = !sandbox && ((def.initial ?? []).length > 0 || Boolean(def.meter) || Boolean(def.mcu));
  const resetBtn = iconButton(
    ICONS.reset,
    prebuilt ? (practice ? t('Reset this challenge', 'Obnovit tuto výzvu') : t('Reset this level', 'Obnovit tuto úroveň')) : t('Clear the breadboard', 'Vyčistit nepájivé pole'),
    () => {
      modal(
        [
          h('h2', {}, prebuilt ? (practice ? t('Reset this challenge?', 'Obnovit tuto výzvu?') : t('Reset this level?', 'Obnovit tuto úroveň?')) : t('Clear the breadboard?', 'Vyčistit nepájivé pole?')),
          h('p', {}, def.mcu ? t('The wiring, the board and your progress on this attempt go back to the start. Your program stays in the Code window.', 'Zapojení, deska i tvůj postup v tomto pokusu se vrátí na začátek. Tvůj program v okně Kód zůstane.') : prebuilt ? t('The board, the meter and your progress on this attempt go back to the start.', 'Deska, multimetr i tvůj postup v tomto pokusu se vrátí na začátek.') : sandbox ? t('All parts and wires will be removed. The source and the instrument stay.', 'Všechny součástky a dráty zmizí. Zdroj a přístroj zůstanou.') : t('All parts and wires will be removed. The battery stays.', 'Všechny součástky a dráty zmizí. Baterie zůstane.')),
        ],
        [
          { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
          {
            label: prebuilt ? t('Reset', 'Obnovit') : t('Clear', 'Vyčistit'),
            primary: true,
            onClick: () => {
              restart();
              sch.resetLayout();
              update();
            },
          },
        ],
      );
    },
    { text: prebuilt ? t('Reset', 'Obnovit') : t('Clear', 'Vyčistit'), cls: 'small' },
  );

  // Turn the source around: its leads swap rails.
  const swapBtn = iconButton(
    ICONS.flip,
    t('Swap the battery leads', 'Prohodit vývody baterie'),
    () => {
      const b = circuit.battery;
      [b.plus, b.minus] = [b.minus, b.plus];
      playClick();
      update();
    },
    { text: t('Swap battery', 'Prohodit baterii'), cls: 'small' },
  );

  // Sandbox: more breadboards side by side.
  const addBoardBtn = iconButton(ICONS.plus, t('Put another breadboard to the right', 'Přidat vpravo další nepájivé pole'), () => setBoards((circuit.boards ?? 1) + 1), { text: t('Add breadboard', 'Přidat pole'), cls: 'small' });
  const removeBoardBtn = iconButton(ICONS.minus, t('Take the rightmost breadboard away (it must be empty)', 'Odstranit nepájivé pole úplně vpravo (musí být prázdné)'), () => setBoards((circuit.boards ?? 1) - 1), { text: t('Remove', 'Odstranit'), cls: 'small' });
  // Sandbox: the microcontroller board, once it has been met; anywhere: a new one for a burnt one.
  const unoBtn = iconButton(ICONS.plus, t('Put the UNO R4 WiFi beside the breadboard, or take it away', 'Položit UNO R4 WiFi vedle nepájivého pole, nebo ji odnést'), () => {
    if (circuit.mcu) {
      const onIt = (x: HoleId): boolean => isSocket(x);
      const probes = meter ? (['red', 'black'] as const).some((w) => { const pos = meter![w]; return 'hole' in pos && onIt(pos.hole); }) : false;
      if (circuit.parts.some((p) => p.legs.some(onIt)) || probes) {
        toast(t('Take all wires out of the board first.', 'Nejdřív z desky vytáhni všechny dráty.'));
        return;
      }
      delete circuit.mcu;
    } else circuit.mcu = freshBoard();
    setDesk();
    if (!circuit.mcu && workbench.dataset.side === 'code') showView('sch');
    paintBoardBtns();
    playClick();
    update();
  }, { text: 'UNO', cls: 'small' });
  const newUnoBtn = iconButton(ICONS.reset, t('Put a new UNO in place of the burnt one', 'Dát místo spálené desky UNO novou'), () => {
    desk?.replace();
    deadBefore = 0;
    playClick();
    update();
  }, { text: t('New board', 'Nová deska'), cls: 'small' });
  newUnoBtn.hidden = true;
  const paintBoardBtns = (): void => {
    unoBtn.setAttribute('aria-pressed', String(Boolean(circuit.mcu)));
    unoBtn.replaceChildren(fragment(circuit.mcu ? ICONS.minus : ICONS.plus), h('span', {}, 'UNO'));
    const n = circuit.boards ?? 1;
    addBoardBtn.hidden = n >= MAX_BOARDS;
    removeBoardBtn.hidden = n <= 1;
  };
  paintBoardBtns();

  const bbPanel = h(
    'section',
    { class: 'panel bb-panel', 'aria-label': t('Breadboard', 'Nepájivé pole') },
    h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, t('Breadboard', 'Nepájivé pole')), selectionBar, h('div', { class: 'spacer' }), newUnoBtn, ...(sandbox?.kit.mcu ? [unoBtn] : []), ...(sandbox ? [addBoardBtn, removeBoardBtn] : []), ...(def.reversible || sandbox ? [swapBtn] : []), resetBtn),
    h('div', { class: 'bb-body' }, toolbox, bbStage),
  );
  // Parts dragged around the schematic go back to where the automatic layout puts them.
  const autoLayoutBtn = iconButton(ICONS.reset, t('Put every part back in its automatic place', 'Vrátit všechny součástky na jejich automatické místo'), () => sch.resetLayout(), { text: t('Auto layout', 'Automaticky rozmístit'), cls: 'small' });
  // Turn the selected part's symbol in the schematic (the breadboard is not touched).
  const rotateBtn = iconButton(ICONS.rotate, t('Turn the selected part in the schematic (R)', 'Otočit vybranou součástku ve schématu (R)'), () => rotateSelected(), { text: t('Rotate', 'Otočit'), cls: 'small' });
  rotateBtn.disabled = true;
  // Current flow: dots moving along the schematic's wires. On by default; the choice is remembered.
  const flowBtn = iconButton(ICONS.flow, t('Show the current flowing: dots move from + to −, faster for more current', 'Ukázat tekoucí proud: tečky se pohybují od + k −, čím větší proud, tím rychleji'), () => {
    const on = !store.get().settings.flow;
    store.setFlow(on);
    paintFlowBtn();
    sch.setFlow(on);
  }, { text: t('Current flow', 'Tok proudu'), cls: 'small flow-toggle' });
  function paintFlowBtn(): void {
    flowBtn.setAttribute('aria-pressed', String(store.get().settings.flow));
  }
  paintFlowBtn();
  function rotateSelected(): void {
    if (selectedId && sch.canRotate(selectedId)) sch.rotate(selectedId);
  }
  /** With a microcontroller the right side is shared: the schematic, or the Code window. */
  function sideTabs(now: 'sch' | 'code'): HTMLElement {
    return h('div', { class: 'side-tabs', role: 'group', 'aria-label': t('What this side shows', 'Co je na této straně') }, ...(['sch', 'code'] as const).map((v) => {
      const b = h('button', { class: 'side-tab', type: 'button', 'aria-pressed': String(v === now) }, v === 'sch' ? t('Schematic', 'Schéma') : t('Code', 'Kód'));
      b.addEventListener('click', () => showView(v));
      return b;
    }));
  }
  const schPanel = h(
    'section',
    { class: 'panel sch-panel', 'aria-label': t('Schematic', 'Schéma') },
    h('div', { class: 'panel-head' }, ...(mcuSetup ? [sideTabs('sch')] : []), h('span', { class: 'panel-title' }, t('Schematic', 'Schéma')), h('span', { class: 'panel-sub' }, t('live mirror of the breadboard', 'živý obraz nepájivého pole')), h('div', { class: 'spacer' }), flowBtn, rotateBtn, autoLayoutBtn),
    h('div', { class: 'stage sch-stage' }, sch.el, zoomControls(sch)),
  );

  const tabBb = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, t('Breadboard', 'Nepájivé pole'));
  const tabSch = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, t('Schematic', 'Schéma'));
  const tabCode = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, t('Code', 'Kód'));
  if (mcuSetup) {
    code = codeWindow({
      id: def.id,
      setup: mcuSetup,
      desk: () => desk,
      changed: () => update(),
      plug: () => actions.mcu('usb'),
      toast: (text) => toast(text),
    });
  }
  const codePanel = code && h(
    'section',
    { class: 'panel code-panel', 'aria-label': t('Code', 'Kód') },
    h('div', { class: 'panel-head' }, sideTabs('code'), h('div', { class: 'spacer' }), code.tools),
    code.el,
  );
  const workbench = h('main', { class: `workbench${codePanel ? ' has-code' : ''}`, 'data-view': 'bb', 'data-side': 'sch' }, bbPanel, schPanel, ...(codePanel ? [codePanel] : []));
  /** On a phone one of the three is seen; on a desktop the breadboard and one of the other two. */
  const showView = (v: 'bb' | 'sch' | 'code'): void => {
    if (v === 'code' && !circuit.mcu) {
      toast(t('Put the UNO beside the breadboard first.', 'Nejdřív polož vedle nepájivého pole UNO.'));
      return;
    }
    workbench.dataset.view = v;
    if (v !== 'bb') workbench.dataset.side = v;
    tabBb.setAttribute('aria-selected', String(v === 'bb'));
    tabSch.setAttribute('aria-selected', String(v === 'sch'));
    tabCode.setAttribute('aria-selected', String(v === 'code'));
  };
  tabCode.addEventListener('click', () => showView('code'));
  tabBb.addEventListener('click', () => showView('bb'));
  tabSch.addEventListener('click', () => showView('sch'));

  // ---------------------------------------------------------------- footer

  const index = hex ? hex.challenges.indexOf(def.id) : 0;
  const total = hex ? hex.challenges.length : 0;
  const goalsList = h('ul', { class: 'goals' });
  const briefCard = h('div', { class: 'card brief' });
  // The sandbox has no lessons (the carousel needs at least one card).
  const knowledgeCard = sandbox || def.knowledge.length === 0 ? h('div', { class: 'card', hidden: true }) : knowledgeCarousel(def);
  const goalsCard = h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Goals', 'Cíle')), goalsList);
  const footer = sandbox
    ? h(
        'footer',
        { class: 'challenge-info sandbox-info' },
        h(
          'div',
          { class: 'card brief' },
          h('div', { class: 'card-kicker' }, t('Free build', 'Volná stavba')),
          h('h2', {}, def.title),
          h('p', {}, def.brief),
          h('p', { class: 'muted' }, t(
            `${sandbox.kit.toolbox.length} parts from ${sandbox.kit.from} level${sandbox.kit.from === 1 ? '' : 's'}. Every level you finish can add more.`,
            `${sandbox.kit.toolbox.length} ${csPlural(sandbox.kit.toolbox.length, 'součástka', 'součástky', 'součástek')} z ${sandbox.kit.from} ${sandbox.kit.from === 1 ? 'úrovně' : 'úrovní'}. Každá další splněná úroveň může přidat další.`,
          )),
        ),
        ...(sandbox.kit.ac || sandbox.kit.supply ? [deskCard()] : []),
      )
    : h(
        'footer',
        { class: 'challenge-info' },
        fillBrief(),
        knowledgeCard,
        goalsCard,
      );
  function fillBrief(): HTMLElement {
    briefCard.append(
      h('div', { class: 'card-kicker' }, practice ? practiceKicker(def.id) : `${total > 1 ? t(`Level ${index + 1} of ${total}`, `Úroveň ${index + 1} z ${total}`) : t('Level', 'Úroveň')} · ${challengeCode(hex!, def.id)}`),
      h('h2', {}, def.title),
      linkPartNumbers(h('p', {}, def.brief)),
    );
    return briefCard;
  }

  /** Sandbox: which instrument is on the desk and what powers the board. */
  function deskCard(): HTMLElement {
    const kit = sandbox!.kit;
    const group = <T extends string>(name: string, options: [T, string][], current: () => T, pick: (v: T) => void): HTMLElement => {
      const row = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
      const paint = (): void => {
        for (const b of row.children) b.setAttribute('aria-checked', String(b.getAttribute('data-value') === current()));
      };
      for (const [value, label] of options) {
        const b = h('button', { class: 'seg-btn', type: 'button', role: 'radio', 'data-value': value }, label);
        b.addEventListener('click', () => {
          pick(value);
          paint();
        });
        row.append(b);
      }
      paint();
      return h('div', { class: 'desk-row' }, h('div', { class: 'desk-label' }, name), row);
    };
    const rows: HTMLElement[] = [];
    if (kit.ac || kit.supply) {
      type Source = 'dc' | 'psu' | 'ac' | 'gen';
      const options: [Source, string][] = [['dc', t('9 V battery', 'Baterie 9 V')]];
      if (kit.supply) options.push(['psu', t('Lab supply', 'Laboratorní zdroj')]);
      if (kit.ac) options.push(['ac', t('9 V AC, 50 Hz', '9 V střídavé, 50 Hz')]);
      if (kit.gen) options.push(['gen', t('Function generator', 'Funkční generátor')]);
      rows.push(
        group<Source>(
          t('Source', 'Zdroj'),
          options,
          () => (circuit.battery.supply ? 'psu' : circuit.battery.ac?.tunable ? 'gen' : circuit.battery.ac ? 'ac' : 'dc'),
          (v) => {
          const { plus, minus } = circuit.battery;
          circuit.battery =
            v === 'psu' ? { ...LAB_SUPPLY, plus, minus } : { ...BATTERY, plus, minus, ...(v === 'ac' ? { ac: { hz: 50 } } : v === 'gen' ? { ac: { hz: 1000, tunable: true } } : {}) };
          capture = null;
          playClick();
          update();
        }),
      );
    }
    return h('div', { class: 'card desk' }, h('div', { class: 'card-kicker' }, t('On the desk', 'Na stole')), ...rows);
  }

  /** Sandbox: the instruments section of the parts bin; a press opens one, a second press puts it away. */
  function instrumentButtons(): HTMLElement | undefined {
    const kit = sandbox!.kit;
    const list = kit.instruments.filter((i) => i !== 'none');
    if (!list.length) return undefined;
    return h(
      'div',
      { class: 'toolbox-instruments' },
      h('div', { class: 'toolbox-title' }, t('Instruments', 'Přístroje')),
      ...list.map((i) => {
        const on = instrument === i;
        const b = h('button', { class: 'tool instrument', type: 'button', 'aria-pressed': String(on), title: on ? t(`Put the ${INSTRUMENT_NAMES[i].toLowerCase()} away`, `${INSTRUMENT_NAMES[i]}: uklidit ze stolu`) : t(`Put the ${INSTRUMENT_NAMES[i].toLowerCase()} on the desk`, `${INSTRUMENT_NAMES[i]}: postavit na stůl`) });
        b.append(instrumentIcon(i), h('span', {}, INSTRUMENT_NAMES[i]));
        b.addEventListener('click', () => setInstrument(on ? 'none' : i));
        return b;
      }),
    );
  }

  /** Sandbox: add or take away the rightmost breadboard. */
  function setBoards(n: number): void {
    const now = circuit.boards ?? 1;
    if (n < 1 || n > MAX_BOARDS || n === now) return;
    if (n < now) {
      const lastCol = COLS * n;
      const onIt = (hole: string): boolean => (parseHole(hole)?.col ?? 0) > lastCol;
      const probes = meter ? (['red', 'black'] as const).some((w) => { const pos = meter![w]; return 'hole' in pos && onIt(pos.hole); }) : false;
      if (circuit.parts.some((p) => p.legs.some(onIt)) || probes) {
        toast(t(`Take everything off breadboard ${now} first.`, `Nejdřív z nepájivého pole ${now} všechno sundej.`));
        return;
      }
    }
    circuit.boards = n;
    paintBoardBtns();
    playClick();
    update();
  }

  /** Sandbox: put another instrument on the desk (the board stays as it is). */
  function setInstrument(next: SandboxInstrument): void {
    if (!sandbox || next === instrument) return;
    instrument = next;
    def = sandboxDef(sandbox.kit, instrument);
    meter = freshMeter();
    capture = null;
    tracerSet = newTracer();
    sweep();
    const old = bb;
    bb = newBreadboard();
    old.el.replaceWith(bb.el);
    old.destroy();
    const oldToolbox = toolbox;
    toolbox = makeToolbox();
    oldToolbox.replaceWith(toolbox);
    toolbox.scrollTop = oldToolbox.scrollTop;
    playClick();
    update();
    requestAnimationFrame(() => bb.fit());
  }

  /** Dev mode: start just this challenge again, as if never played (intro included); the sandbox: an empty board. */
  function devRestartHere(): { title: string; run(): void } {
    if (practice) {
      return {
        title: t('Dev mode: start this sandbox challenge again as if never played', 'Vývojářský režim: začít tuto výzvu sandboxu znovu, jako by nikdy nebyla hraná'),
        run: () => {
          store.forget(def.id);
          nav.toPractice?.('bb', def.id);
        },
      };
    }
    if (sandbox || !hex) {
      return {
        title: t('Dev mode: empty the sandbox board (the rest of the game stays)', 'Vývojářský režim: vyprázdnit desku sandboxu (zbytek hry zůstane)'),
        run: () => {
          restart();
          sch.resetLayout();
          update();
        },
      };
    }
    return {
      title: t('Dev mode: start this level again as if never played (the rest of the game stays)', 'Vývojářský režim: začít tuto úroveň znovu, jako by nikdy nebyla hraná (zbytek hry zůstane)'),
      run: () => {
        store.forget(def.id);
        nav.toChallenge(hex.id, def.id);
      },
    };
  }

  const mapBtn = iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') });
  const topExtra = [mapBtn, calculatorButton()];
  // The guided tour of the screen (First Light): replay it any time.
  if (def.tour && !sandbox) topExtra.unshift(iconButton(ICONS.info, t('Show me around this screen again', 'Provést mě znovu touto obrazovkou'), () => openTour(), { text: t('Tour', 'Prohlídka') }));
  if (sandbox?.pcbMaker) topExtra.unshift(moveToMakerButton(sandbox.pcbMaker));
  // Sandbox: save the build to a file, open one.
  if (sandbox) {
    topExtra.unshift(
      ...projectButtons({
        kind: 'sandbox',
        data: () => sandboxProject({ battery: circuit.battery, parts: circuit.parts, instrument, boards: circuit.boards ?? 1, mcu: circuit.mcu }),
        isEmpty: () => circuit.parts.length === 0 && !circuit.mcu,
        read: (data) => {
          const r = readSandboxProject(data, sandbox.kit);
          return { skipped: r.skipped, apply: () => {
            if (r.save.mcu?.flash) keepProgram('sandbox', r.save.mcu.flash.lang, r.save.mcu.flash.text);
            sandbox.load(r.save);
          } };
        },
        toast,
      }),
    );
  }
  // Dev mode only (npm run dev): finish the challenge without building anything.
  if (DEV_MODE && !sandbox) topExtra.unshift(iconButton(ICONS.check, t('Dev mode: mark this level complete', 'Vývojářský režim: označit úroveň jako splněnou'), () => finish(), { text: t('Dev: finish', 'Dev: dokončit'), cls: 'dev' }));
  const crumbs = hex ? [`${hex.code} · ${hex.title}`, `${challengeCode(hex, def.id)} · ${def.title}`] : practice ? [SANDBOX_NAMES.bb, `${practiceCode(def.id)} · ${def.title}`] : [t('Map', 'Mapa'), SANDBOX_NAMES.bb];
  const lead = (sandbox || practice) && nav.toPractice ? [challengesButton('bb', nav.toPractice, practice ? def.id : undefined)] : [];
  const topbarEl = topbar({ crumbs, lead, onHome: nav.toMenu, extra: topExtra, devRestart: devRestartHere() });
  const el = h(
    'div',
    { class: 'screen challenge-screen' },
    topbarEl,
    h('div', { class: 'view-tabs', role: 'tablist' }, tabBb, tabSch, ...(code ? [tabCode] : [])),
    workbench,
    footer,
  );

  // ---------------------------------------------------------------- behaviour

  /** Solve the circuit and show it to the microcontroller board, whose program may ask in the middle of its work. */
  function settle(dt: number): void {
    sim = simulate(circuit, meter, dt, sim);
    desk?.after(sim);
  }

  /**
   * Simulate the next moment, `dt` seconds on. A change the player makes is an instant (a tiny step);
   * the live clock (tick) steps by the time that really passed.
   */
  function update(dt = INSTANT_S): void {
    const scopeBefore = sim?.scope?.[0] ?? 0;
    settle(dt);
    if (def.bode) recordBode(bodeLog, circuit, sim);
    if (dt === INSTANT_S || !trace) sweep();
    // Capacitors keep their charge from one moment to the next.
    capsChanging = false;
    for (const p of circuit.parts) {
      if (p.kind !== 'capacitor') continue;
      const v = p.burnt ? 0 : (sim.caps.get(p.id) ?? 0);
      // Still moving faster than a millivolt a second: keep the clock running.
      if (Math.abs(v - (p.vC ?? 0)) / dt > 1e-3) capsChanging = true;
      p.vC = v;
    }
    if (rolling()) {
      roll.push({ t: clock, v: sim.meter?.value ?? 0 });
      roll = roll.filter((r) => r.t >= clock - ROLL_S - 0.2);
    }
    // Coils remember their current, so the next change can tell whether it was cut off.
    for (const p of circuit.parts) if (isCoil(p)) p.coilA = sim.current.get(coilKey(p)) ?? 0;
    // MOSFET gates keep their charge.
    rememberGates(circuit.parts, sim);
    for (const kick of sim.kicks.values()) {
      for (const id of kick.flash) bb.flashLed(id.split(':')[0]);
      if (kick.probe === null) continue;
      capture = { before: scopeBefore, kick: kick.probe, after: sim.scope?.[0] ?? 0, tauMs: kick.tauMs };
      track(`scope-capture/${def.id}`);
    }
    for (const id of sim.newlyBurnt) {
      const part = circuit.parts.find((p) => p.id === id);
      if (part) {
        part.burnt = true;
        track(`burnt/${part.kind}/${def.id}`);
      }
    }
    burntCount += sim.newlyBurnt.length;
    // Relays remember their contact state between simulations; a moving armature clicks.
    let relayMoved = false;
    for (const [id, closed] of sim.relays) {
      const part = circuit.parts.find((p) => p.id === id);
      if (part && Boolean(part.closed) !== closed) {
        part.closed = closed;
        relayMoved = true;
      }
    }
    if (relayMoved) playClick();
    // 555 timers keep their flip-flop's state; the bench clock times their output.
    rememberTimers(circuit.parts, sim.timers, clock);
    if (meter && sim.meter?.fuseJustBlew) {
      meter.fuseBlown = true;
      playFuse();
      track(`fuse-blown/${def.id}`);
    }
    render();
    // The continuity beep sounds when the probes find a connection.
    const beep = Boolean(sim.meter?.beep);
    if (beep && !beeping) playBeep();
    beeping = beep;
    const dead = circuit.mcu?.dead ?? [];
    if (sim.newlyBurnt.length || dead.length > deadBefore) playBurn();
    for (const x of dead.slice(deadBefore)) {
      bb.puffMcu(x);
      track(`burnt/uno-${x === 'board' ? 'board' : 'pin'}/${def.id}`);
    }
    deadBefore = dead.length;
    for (const id of sim.newlyBurnt) bb.puffSmoke(id);
    if (sim.short) trackOnce(`short-circuit/${def.id}`);
    // While the clock runs, save about once a second.
    if (sandbox && (dt === INSTANT_S || clock - lastSave > 1)) {
      lastSave = clock;
      saveSandbox({ battery: circuit.battery, parts: circuit.parts, instrument, boards: circuit.boards ?? 1, mcu: circuit.mcu });
    }
    checkComplete();
    schedule();
  }

  /** Whether the bench clock has to run: something is still changing, or waiting to be held, or a scope rolls. */
  function live(): boolean {
    return stirring() || Boolean(desk?.machine?.running);
  }
  /** Something in the circuit itself changes in time (not only a program that waits). */
  function stirring(): boolean {
    const holding = def.goals.some((g) => g.holdS && heldSince.has(g.id) && !latched.has(g.id));
    return capsChanging || holding || rolling();
  }

  function schedule(): void {
    if (frame || !live()) return;
    lastFrame = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function tick(now: number): void {
    frame = 0;
    const elapsed = (now - lastFrame) / 1000;
    // About 30 updates a second is plenty, and keeps the redraws cheap.
    if (elapsed < 1 / 32) {
      frame = requestAnimationFrame(tick);
      return;
    }
    lastFrame = now;
    const dt = Math.min(0.1, elapsed);
    clock += dt;
    const moved = desk?.advance(dt * 1000);
    if (desk && !moved && !stirring()) {
      // The program waits: nothing in the circuit has changed since the last picture.
      code?.paint();
      schedule();
      return;
    }
    update(dt);
  }

  function goalStates(): boolean[] {
    const ctx = goalCtx();
    return def.goals.map((g) => {
      if (latched.has(g.id)) return true;
      let met = g.met(ctx);
      if (g.holdS) {
        // Held long enough? The clock runs while we wait (see live()).
        if (!met) heldSince.delete(g.id);
        else {
          if (!heldSince.has(g.id)) heldSince.set(g.id, clock);
          met = clock - heldSince.get(g.id)! >= g.holdS - 1e-6;
        }
      }
      if (met && g.latch) latched.add(g.id);
      return met;
    });
  }

  function render(): void {
    const st = state();
    bb.render(st);
    sch.render(st);
    rotateBtn.disabled = !(selectedId && sch.canRotate(selectedId));
    renderSelection();
    const met = goalStates();
    goalsList.replaceChildren(
      ...def.goals.map((g, i) => h('li', { class: met[i] ? 'met' : '' }, fragment(met[i] ? ICONS.check : ICONS.circle), h('span', {}, g.label))),
    );
    code?.paint();
    newUnoBtn.hidden = !circuit.mcu?.dead.length;
    tour?.check();
    const hint = def.hint(goalCtx());
    hintEl.className = `hint ${hint.level}`;
    hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.text));
  }

  /**
   * What the selection bar's buttons were built for. While the bench clock runs it redraws ~30 times a
   * second: rebuilding the buttons each time would swallow clicks (the pressed button is gone before
   * the click lands), so they are rebuilt only when this changes; the name is just updated.
   */
  let selectionKey = '';
  function renderSelection(): void {
    const part = circuit.parts.find((p) => p.id === selectedId);
    if (!part) {
      selectionKey = '';
      selectionBar.replaceChildren();
      return;
    }
    const burnt = part.burnt ? t(' (burnt)', ' (spáleno)') : '';
    const name =
      part.kind === 'resistor'
        ? `${part.label} · ${part.smd ? t(`SMD resistor “${part.unmarked}”`, `SMD rezistor „${part.unmarked}“`) : part.unmarked ? t(`unmarked ${part.unmarked}`, `neoznačený ${part.unmarked}`) : formatOhms(part.ohms ?? 0)}${burnt}`
        : part.kind === 'led'
          ? `${part.label} · ${LED_COLOR_NAMES[part.ledColor ?? 'red']} LED${burnt}`
          : part.kind === 'rgb'
            ? `${part.label} · RGB LED${burnt}`
            : part.kind === 'relay'
              ? `${part.label} · ${part.closed ? t('9 V relay, contact closed', 'relé 9 V, kontakt sepnutý') : t('9 V relay, contact open', 'relé 9 V, kontakt rozepnutý')}${burnt}`
            : part.kind === 'npn'
              ? `${part.label} · ${t('NPN transistor (E B C)', 'tranzistor NPN (E B C)')}${burnt}`
            : part.kind === 'pnp'
              ? `${part.label} · ${t('PNP transistor (E B C)', 'tranzistor PNP (E B C)')}${burnt}`
            : part.kind === 'fet'
              ? `${part.label} · ${fetName(part)}${burnt}`
            : part.kind === 'timer'
              ? `${part.label} · ${part.timer === 'high' ? t('NE555 timer, output high', 'časovač NE555, výstup ve vysoké úrovni') : part.timer === 'low' ? t('NE555 timer, output low', 'časovač NE555, výstup v nízké úrovni') : t('NE555 timer, output off (no supply)', 'časovač NE555, výstup vypnutý (bez napájení)')}${burnt}`
            : part.kind === 'diode'
              ? `${part.label} · ${t('1N4001 diode (band = cathode)', 'dioda 1N4001 (proužek = katoda)')}${burnt}`
            : part.kind === 'capacitor' && part.film
              ? `${part.label} · ${t(`${formatFarads(part.uf ?? 0)} film capacitor, no polarity`, `${formatFarads(part.uf ?? 0)} fóliový kondenzátor, bez polarity`)}${burnt}`
            : part.kind === 'capacitor'
              ? `${part.label} · ${t(`${part.uf} µF ${part.ratedV ?? 25} V electrolytic (stripe = −), holds ${(part.vC ?? 0).toFixed(2)} V`, `${part.uf} µF ${part.ratedV ?? 25} V elektrolytický (pruh = −), drží ${(part.vC ?? 0).toFixed(2)} V`)}${burnt}`
            : part.kind === 'inductor'
              ? `${part.label} · ${t('100 mH inductor, 25 Ω winding', 'cívka 100 mH, vinutí 25 Ω')}${burnt}`
            : part.kind === 'transformer'
              ? `${part.label} · ${t(`transformer ${formatTurns(part.turns ?? 1)}: primary P1 P2, secondary S1 S2 across the gap (dots = in phase)`, `transformátor ${formatTurns(part.turns ?? 1)}: primár P1 P2, sekundár S1 S2 přes mezeru (tečky = ve fázi)`)}${burnt}`
            : part.kind === 'motor'
              ? `${part.label} · ${t('9 V DC motor, 60 Ω winding', 'stejnosměrný motor 9 V, vinutí 60 Ω')}${motorNow(part)}${burnt}`
            : part.kind === 'zener'
              ? `${part.label} · ${t('5.1 V zener BZX55C5V1 (band = cathode)', 'Zenerova dioda 5.1 V BZX55C5V1 (proužek = katoda)')}${burnt}`
          : part.kind === 'pot'
            ? `${part.label} · ${t(`${formatOhms(part.ohms ?? POT.defaultOhms)} pot, ${Math.round((part.pos ?? 0.5) * 100)} %`, `potenciometr ${formatOhms(part.ohms ?? POT.defaultOhms)}, ${Math.round((part.pos ?? 0.5) * 100)} %`)}${burnt}`
          : part.kind === 'ldr'
            ? `${part.label} · ${t('LDR', 'fotorezistor')}, ${LIGHT_NAMES[part.light ?? 'room']}: ${formatOhms(ldrOhms(part))}${burnt}`
          : part.kind === 'reg'
            ? `${part.label} · ${regName(part)}${burnt}`
          : part.kind === 'lamp'
            ? `${part.label} · ${t('6 V 50 mA lamp', 'žárovka 6 V 50 mA')}${lampNow(part)}${burnt}`
          : part.kind === 'spdt'
            ? `${part.label} · ${t('change-over switch, COM to', 'přepínač, COM na')} ${part.closed ? 'B' : 'A'}`
          : part.kind === 'switch'
            ? `${part.label} · ${part.closed ? t('slide switch, on', 'posuvný spínač, zapnuto') : t('slide switch, off', 'posuvný spínač, vypnuto')}`
            : part.kind === 'button'
              ? `${part.label} · ${t('push button', 'tlačítko')}`
              : t('Wire', 'Drát');
    function motorNow(p: Part): string {
      const k = motorSpeed(sim.current.get(p.id) ?? 0);
      return k === 0 ? t(', standing still', ', stojí') : t(`, running at ${Math.round(k * 100)} %`, `, běží na ${Math.round(k * 100)} %`);
    }
    function fetName(p: Part): string {
      const m = fetSpec(p);
      const pins = m.pins.join(' ');
      const what = m.jfet
        ? t(`N-channel JFET (${pins})`, `JFET s kanálem N (${pins})`)
        : m.channel === 'p'
          ? t(`P-channel MOSFET (${pins})`, `MOSFET s kanálem P (${pins})`)
          : t(`N-channel MOSFET (${pins})`, `MOSFET s kanálem N (${pins})`);
      const f = sim.fets.get(p.id);
      const gate = f && !m.jfet && f.floating ? t(', gate floating', ', gate plave') : '';
      return `${fetModel(p)} ${what}${gate}`;
    }
    function regName(p: Part): string {
      const model = p.model ?? 'LM7805';
      const pins = REG_MODELS[model].pins.join(' ');
      const r = sim.regs.get(p.id);
      const limit = r?.mode === 'drop' ? t(', dropout', ', pod minimálním úbytkem (dropout)') : r?.mode === 'limit' ? t(', current limit', ', proudové omezení') : '';
      const state = !r ? '' : r.mode === 'shutdown' ? t(', shut down: too hot', ', vypnuto: přehřátí') : `${t(`, ${formatWatts(r.power)} of heat`, `, ${formatWatts(r.power)} tepla`)}${limit}`;
      return `${model} (${pins})${p.heatsink ? t(' + heatsink', ' + chladič') : ''}${state}`;
    }
    function lampNow(p: Part): string {
      const l = sim.lamps.get(p.id);
      if (!l || p.burnt || Math.abs(l.i) < 1e-4) return '';
      return t(`: ${Math.abs(l.v).toFixed(2)} V, ${formatOhms(Math.abs(l.v / l.i))} now`, `: ${Math.abs(l.v).toFixed(2)} V, teď ${formatOhms(Math.abs(l.v / l.i))}`);
    }
    const key = `${part.id}|${part.kind}|${Boolean(part.closed)}|${Boolean(part.burnt)}|${part.light ?? ''}|${Boolean(part.heatsink)}`;
    const nameEl = selectionBar.querySelector('.sel-name');
    if (key === selectionKey && nameEl) {
      if (nameEl.textContent !== name) {
        nameEl.textContent = name;
        nameEl.setAttribute('title', name);
      }
      // The slider may be held: only move it when the pot was turned some other way.
      const slider = selectionBar.querySelector<HTMLInputElement>('.pot-slider');
      const pct = String(Math.round((part.pos ?? 0.5) * 100));
      if (slider && slider.value !== pct && document.activeElement !== slider) slider.value = pct;
      return;
    }
    selectionKey = key;
    const items: HTMLElement[] = [h('span', { class: 'sel-name', title: name }, name)];
    if (part.kind === 'led') items.push(iconButton(ICONS.flip, t('Flip the LED around (F)', 'Otočit LED (F)'), flipSelected, { text: t('Flip', 'Otočit'), cls: 'small' }));
    const partNumber = part.kind === 'fet' ? fetModel(part) : PART_NUMBERS[part.kind as keyof typeof PART_NUMBERS];
    if (partNumber) items.push(datasheetLink(partNumber, t(`${partNumber} datasheet`, `Katalogový list ${partNumber}`)));
    if (part.kind === 'capacitor' && !part.film) items.push(iconButton(ICONS.flip, t('Turn it around: swap + and − (F)', 'Otočit: prohodit + a − (F)'), flipSelected, { text: t('Flip', 'Otočit'), cls: 'small' }));
    if (part.kind === 'diode' || part.kind === 'zener') items.push(iconButton(ICONS.flip, t('Turn it around: swap anode and cathode (F)', 'Otočit: prohodit anodu a katodu (F)'), flipSelected, { text: t('Flip', 'Otočit'), cls: 'small' }));
    if (part.kind === 'npn' || part.kind === 'pnp') items.push(iconButton(ICONS.flip, t('Turn it around: swap emitter and collector (F)', 'Otočit: prohodit emitor a kolektor (F)'), flipSelected, { text: t('Flip', 'Otočit'), cls: 'small' }));
    if (part.kind === 'fet') items.push(iconButton(ICONS.flip, t('Turn it around: its pins in the other order (F)', 'Otočit: vývody v opačném pořadí (F)'), flipSelected, { text: t('Flip', 'Otočit'), cls: 'small' }));
    if (part.kind === 'switch') items.push(iconButton(ICONS.power, t('Flip the switch (Space)', 'Přepnout spínač (mezerník)'), () => actions.toggleSwitch(part.id), { text: part.closed ? t('Turn off', 'Vypnout') : t('Turn on', 'Zapnout'), cls: 'small' }));
    if (part.kind === 'pot') {
      const pct = Math.round((part.pos ?? 0.5) * 100);
      const slider = h('input', { class: 'pot-slider', type: 'range', min: '0', max: '100', step: '1', value: String(pct), 'aria-label': t(`${part.label} wiper position, % of the way from pin 1 to pin 3`, `${part.label}: poloha jezdce v % cesty od vývodu 1 k vývodu 3`) }) as HTMLInputElement;
      slider.addEventListener('input', () => turnPot(part.id, Number(slider.value) / 100));
      items.push(
        iconButton(ICONS.minus, t('Turn towards pin 1 ([, Shift for 10 %)', 'Otočit k vývodu 1 ([, se Shiftem o 10 %)'), () => turnPot(part.id, (circuit.parts.find((p) => p.id === part.id)?.pos ?? 0.5) - 0.01), { cls: 'small' }),
        slider,
        iconButton(ICONS.plus, t('Turn towards pin 3 (], Shift for 10 %)', 'Otočit k vývodu 3 (], se Shiftem o 10 %)'), () => turnPot(part.id, (circuit.parts.find((p) => p.id === part.id)?.pos ?? 0.5) + 0.01), { cls: 'small' }),
      );
    }
    if (part.kind === 'ldr') {
      const seg = h('div', { class: 'seg light-seg', role: 'group', 'aria-label': t('Light on the LDR (L)', 'Světlo na fotorezistoru (L)') });
      for (const lv of LIGHT_LEVELS) {
        const b = h('button', { class: `seg-btn${(part.light ?? 'room') === lv ? ' on' : ''}`, type: 'button', 'aria-pressed': String((part.light ?? 'room') === lv), title: t(`${LIGHT_NAMES[lv]}: about ${formatOhms(LDR_OHMS[lv])}`, `${LIGHT_NAMES[lv]}: asi ${formatOhms(LDR_OHMS[lv])}`) }, LIGHT_LABELS[lv]);
        b.addEventListener('click', () => setLight(part.id, lv));
        seg.append(b);
      }
      items.push(seg);
    }
    if (part.kind === 'reg' && def.heatsink) {
      items.push(iconButton(ICONS.check, part.heatsink ? t('Unscrew the heatsink from the tab', 'Odšroubovat chladič z chladicí plošky') : t('Screw a heatsink onto the tab: it sheds five times the heat', 'Přišroubovat chladič na chladicí plošku: odvede pětkrát víc tepla'), () => setHeatsink(part.id, !part.heatsink), { text: part.heatsink ? t('Heatsink off', 'Sundat chladič') : t('Heatsink on', 'Nasadit chladič'), cls: 'small' }));
    }
    if (part.kind === 'spdt') items.push(iconButton(ICONS.power, t('Flip the switch (Space)', 'Přepnout spínač (mezerník)'), () => actions.toggleSwitch(part.id), { text: part.closed ? t('Flip to A', 'Přepnout na A') : t('Flip to B', 'Přepnout na B'), cls: 'small' }));
    if (part.kind !== 'wire') items.push(iconButton(ICONS.rotate, t('Turn it 90° on the breadboard (or press R while dragging it)', 'Otočit ji na nepájivém poli o 90° (nebo při tažení stiskni R)'), turnSelectedOnBoard, { text: t('Rotate', 'Otočit'), cls: 'small' }));
    items.push(iconButton(ICONS.trash, t('Remove (Delete)', 'Odstranit (Delete)'), deleteSelected, { text: t('Remove', 'Odstranit'), cls: 'small danger' }));
    selectionBar.replaceChildren(...items);
  }

  /** Turn a pot's wiper to `pos` (0–1, in whole percent). */
  function turnPot(id: string, pos: number): void {
    const part = circuit.parts.find((p) => p.id === id);
    if (!part || part.kind !== 'pot') return;
    const next = Math.round(Math.min(1, Math.max(0, pos)) * 100) / 100;
    if (next === (part.pos ?? 0.5)) return;
    part.pos = next;
    update();
  }

  function setHeatsink(id: string, on: boolean): void {
    const part = circuit.parts.find((p) => p.id === id);
    if (!part || part.kind !== 'reg') return;
    if (on) part.heatsink = true;
    else delete part.heatsink;
    playClick();
    update();
  }

  function setLight(id: string, light: LightLevel): void {
    const part = circuit.parts.find((p) => p.id === id);
    if (!part || part.kind !== 'ldr' || (part.light ?? 'room') === light) return;
    part.light = light;
    playClick();
    update();
  }

  function deleteSelected(): void {
    if (!selectedId) return;
    circuit.parts = circuit.parts.filter((p) => p.id !== selectedId);
    selectedId = null;
    hoverId = null;
    update();
  }

  /** Turn the selected part on the breadboard: the touch way to do what R does while dragging. */
  function turnSelectedOnBoard(): void {
    if (!selectedId) return;
    const legs = bb.turnedLegs(selectedId);
    if (legs) actions.moveLegs(selectedId, legs);
    else actions.notify(t('No room to turn it here: move it somewhere freer first.', 'Tady se nemá kam otočit: nejdřív ji přesuň tam, kde je víc místa.'));
  }

  function flipSelected(): void {
    const part = circuit.parts.find((p) => p.id === selectedId);
    if (!part || !['led', 'npn', 'pnp', 'fet', 'diode', 'zener', 'capacitor'].includes(part.kind)) return;
    part.legs = [part.legs[1], part.legs[0]];
    update();
  }

  let toastTimer = 0;
  /** Sandbox: the breadboard's circuit, drawn as a schematic in the PCB Maker, ready for a board. */
  function moveToMakerButton(maker: NonNullable<SandboxSetup['pcbMaker']>): HTMLButtonElement {
    const go = (): void => {
      saveSandbox({ battery: circuit.battery, parts: circuit.parts, instrument, boards: circuit.boards ?? 1, mcu: circuit.mcu });
      maker.move(circuit);
    };
    return iconButton(
      ICONS.route,
      t('Draw this circuit as a schematic in the PCB Maker, its parts waiting beside a new board', 'Nakreslit tento obvod jako schéma v Návrháři DPS, součástky počkají vedle nové desky'),
      () => {
        if (!circuit.parts.some((p) => p.kind !== 'wire')) {
          toast(t('Put some parts on the breadboard first: the PCB Maker draws them as a schematic.', 'Nejdřív dej na nepájivé pole nějaké součástky: Návrhář DPS je nakreslí jako schéma.'));
          return;
        }
        const stays = circuit.mcu ? [h('p', {}, t('The UNO stays on the desk: the PCB Maker has no symbol for it yet. Whatever was wired to it moves with a loose end.', 'UNO zůstane na stole: Návrhář DPS pro něj ještě nemá značku. Co k němu bylo připojené, se přesune s volným koncem.'))] : [];
        if (!maker.inUse()) {
          if (!stays.length) return go();
          modal([h('h2', {}, t('Move without the UNO?', 'Přesunout bez UNO?')), ...stays], [
            { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
            { label: t('Move', 'Přesunout'), primary: true, onClick: go },
          ]);
          return;
        }
        modal(
          [h('h2', {}, t('Replace the PCB Maker design?', 'Nahradit návrh v Návrháři DPS?')), ...stays, h('p', {}, t('The PCB Maker already holds a schematic and a board. Moving this circuit there replaces them. The breadboard stays as it is.', 'V Návrháři DPS už je schéma a deska. Přesunutím tohoto obvodu je nahradíš. Nepájivé pole zůstane, jak je.'))],
          [
            { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
            { label: t('Replace', 'Nahradit'), primary: true, onClick: go },
          ],
        );
      },
      { text: t('Move to PCB Maker', 'Přesunout do Návrháře DPS') },
    );
  }

  function toast(text: string): void {
    toastEl.textContent = text;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 2600);
  }

  function checkComplete(): void {
    if (!completedShown && !sandbox && goalStates().every(Boolean)) finish();
  }

  /** Record the challenge as done and show the success dialog. */
  function finish(): void {
    if (completedShown) return;
    if (practice && nav.toPractice) {
      completedShown = true;
      const open = nav.toPractice;
      practiceDone('bb', def.id, def.title, def.success, open, (next) => next && addNextButton(mapBtn, next, 'challenge'));
      return;
    }
    if (!hex) return;
    completedShown = true;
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
      const body: HTMLElement[] = [
        h('div', { class: 'modal-kicker' }, justMastered ? t('Hex mastered', 'Hex zvládnut') : t('Level completed', 'Úroveň dokončena')),
        h('h2', {}, justMastered ? hex.title : def.title),
        h('p', {}, def.success),
      ];
      if (justMastered) body.push(h('p', {}, t('New hexes have appeared on the map.', 'Na mapě se objevily nové hexy.')));
      const note = unlockNote(before);
      if (note) body.push(note);
      const keep = (): void => {
        if (next && !justMastered) addNextButton(mapBtn, () => nav.toChallenge(hex.id, next));
      };
      const buttons: ModalAction[] = [{ label: t('Keep tinkering', 'Ještě si hrát'), onClick: keep }];
      if (next && !justMastered) {
        buttons.push(
          { label: t('Back to the map', 'Zpět na mapu'), onClick: () => nav.toMap() },
          { label: t('Next Level', 'Další úroveň'), primary: true, onClick: () => nav.toChallenge(hex.id, next) },
        );
      } else {
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      }
      modal(body, buttons, { onDismiss: keep });
    }, 900);
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]')) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, .calculator')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
      e.preventDefault();
      deleteSelected();
    } else if ((e.key === 'f' || e.key === 'F') && selectedId) {
      flipSelected();
    } else if ((e.key === 'r' || e.key === 'R') && selectedId && !e.ctrlKey && !e.metaKey) {
      rotateSelected();
    } else if (e.key === ' ' && (selected()?.kind === 'switch' || selected()?.kind === 'spdt') && !t.closest('button, [role=button]')) {
      e.preventDefault();
      if (!e.repeat) actions.toggleSwitch(selectedId!);
    } else if (e.key === ' ' && selected()?.kind === 'button' && !t.closest('button, [role=button]')) {
      // Space holds the selected push button down.
      e.preventDefault();
      actions.pressButton(selectedId!, true);
    } else if ((e.key === '[' || e.key === ']' || e.key === '{' || e.key === '}') && selected()?.kind === 'pot') {
      e.preventDefault();
      const step = (e.shiftKey ? 0.1 : 0.01) * (e.key === '[' || e.key === '{' ? -1 : 1);
      turnPot(selectedId!, (selected()!.pos ?? 0.5) + step);
    } else if ((e.key === 'l' || e.key === 'L') && selected()?.kind === 'ldr' && !e.ctrlKey && !e.metaKey) {
      const k = LIGHT_LEVELS.indexOf(selected()!.light ?? 'room');
      setLight(selectedId!, LIGHT_LEVELS[(k + 1) % LIGHT_LEVELS.length]);
    } else if (e.key === 'Escape') {
      actions.select(null);
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === ' ' && selected()?.kind === 'button') actions.pressButton(selectedId!, false);
  };
  const selected = (): Part | undefined => circuit.parts.find((p) => p.id === selectedId);
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);

  track(`challenge-start/${def.id}`);
  render();
  // Capacitors may start charging, a rolling scope starts rolling.
  capsChanging = circuit.parts.some((p) => p.kind === 'capacitor');
  schedule();

  function openTour(): void {
    tour?.destroy();
    track(`tour-start/${def.id}`);
    tour = startTour(
      basicsTour({
        circuit: () => circuit,
        bb: () => bb,
        topbar: topbarEl,
        brief: briefCard,
        knowledge: knowledgeCard,
        goals: goalsCard,
        toolbox: () => toolbox,
        toolButton: (kind, ohms) => {
          const i = def.toolbox.findIndex((item) => item.kind === kind && (ohms === undefined || ('ohms' in item && item.ohms === ohms)));
          return i < 0 ? null : (toolbox.querySelectorAll<HTMLElement>('.tool')[i] ?? null);
        },
        stage: bbStage,
        selectionBar,
        zoom: bbZoom,
        hint: hintEl,
        schPanel,
        reset: resetBtn,
        showView,
        select: (id) => actions.select(id),
      }),
      () => {
        tour = null;
        track(`tour-end/${def.id}`);
      },
    );
  }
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
            h('div', {}, h('h3', {}, t('New tools', 'Nové nástroje')), linkPartNumbers(h('ul', {}, ...intro.tools.map((item) => h('li', {}, item))))),
            h('div', {}, h('h3', {}, t('New knowledge', 'Nové znalosti')), h('ul', {}, ...intro.knowledge.map((item) => h('li', {}, item)))),
          ),
          h('p', { class: 'muted' }, t('Desktop: drag parts, scroll to zoom, drag empty space to pan. Touch: drag parts, pinch to zoom, two fingers to pan.', 'Počítač: součástky přetahuj myší, kolečkem přibližuj, tažením prázdného místa posouvej. Dotyk: součástky přetahuj prstem, sevřením dvou prstů přibližuj, dvěma prsty posouvej.')),
        ],
        [
          {
            label: def.tour ? t('Show me around', 'Provést mě') : t('Start', 'Začít'),
            primary: true,
            onClick: () => {
              store.markIntroSeen(def.id);
              if (def.tour) window.setTimeout(openTour, 200);
            },
          },
        ],
        { dismissable: false },
      );
    }, 150);
  }

  return {
    el,
    destroy() {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
      window.clearTimeout(toastTimer);
      cancelAnimationFrame(frame);
      tour?.destroy();
      code?.destroy();
      bb.destroy();
    },
  };
}

// ------------------------------------------------------------------ pieces

function zoomControls(view: { zoom(f: number): void; fit(): void }): HTMLElement {
  return h(
    'div',
    { class: 'zoom-controls' },
    zoomBtn('+', t('Zoom in', 'Přiblížit'), () => view.zoom(1.3)),
    zoomBtn('−', t('Zoom out', 'Oddálit'), () => view.zoom(1 / 1.3)),
    zoomBtn('⤢', t('Fit to view', 'Zobrazit vše'), () => view.fit()),
  );
}

function zoomBtn(text: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', { class: 'zoom-btn', type: 'button', 'aria-label': label, title: label }, text);
  b.addEventListener('click', onClick);
  return b;
}

/** Sandbox extras for the parts bin. */
interface ToolboxExtras {
  /** Resistors and capacitors become one entry each that unrolls its values; these kinds are unrolled. */
  openGroups: Set<string>;
  /** The instruments section. */
  instruments?: HTMLElement;
}

const GROUP_NAMES: Partial<Record<ToolItem['kind'], string>> = { resistor: t('Resistors', 'Rezistory'), capacitor: t('Capacitors', 'Kondenzátory') };

function buildToolbox(
  def: ChallengeDef,
  onDrag: (item: ToolItem, e: PointerEvent, btn: HTMLElement) => void,
  onKeyboard: (item: ToolItem) => void,
  bench: boolean,
  extras?: ToolboxExtras,
): HTMLElement {
  const list = h('div', { class: 'toolbox-items' });
  const groups = new Map<string, HTMLElement>();
  for (const item of def.toolbox) {
    const groupName = extras ? GROUP_NAMES[item.kind] : undefined;
    let target: HTMLElement = list;
    if (groupName && def.toolbox.filter((t) => t.kind === item.kind).length > 1) {
      let sub = groups.get(item.kind);
      if (!sub) {
        // One entry for the kind; a press unrolls the values under it.
        const open = extras!.openGroups.has(item.kind);
        sub = h('div', { class: 'tool-group-items', hidden: !open });
        const head = h('button', { class: 'tool tool-group', type: 'button', 'aria-expanded': String(open), title: t(`${groupName}: show the values`, `${groupName}: ukázat hodnoty`) });
        head.append(toolIcon(item), h('span', {}, groupName, h('span', { class: 'caret', 'aria-hidden': 'true' }, open ? ' ▴' : ' ▾')));
        const subEl = sub;
        head.addEventListener('click', () => {
          const nowOpen = subEl.hidden;
          subEl.hidden = !nowOpen;
          head.setAttribute('aria-expanded', String(nowOpen));
          head.querySelector('.caret')!.textContent = nowOpen ? ' ▴' : ' ▾';
          if (nowOpen) extras!.openGroups.add(item.kind);
          else extras!.openGroups.delete(item.kind);
        });
        list.append(head, sub);
        groups.set(item.kind, sub);
      }
      target = sub;
    }
    const label =
      item.kind === 'led'
        ? `${capitalize(LED_COLOR_NAMES[item.ledColor ?? 'red'])} LED`
        : item.kind === 'rgb'
          ? 'RGB LED'
          : item.kind === 'relay'
            ? t('9 V relay', 'Relé 9 V')
          : item.kind === 'npn'
            ? t('NPN transistor', 'Tranzistor NPN')
          : item.kind === 'pnp'
            ? t('PNP transistor', 'Tranzistor PNP')
          : item.kind === 'fet'
            ? fetToolName(item.fet)
          : item.kind === 'timer'
            ? t('555 timer', 'Časovač 555')
          : item.kind === 'diode'
            ? t('Diode 1N4001', 'Dioda 1N4001')
          : item.kind === 'zener'
            ? t('Zener 5.1 V', 'Zenerova dioda 5.1 V')
          : item.kind === 'capacitor' && item.film
            ? t(`${formatFarads(item.uf)} film`, `${formatFarads(item.uf)} fóliový`)
          : item.kind === 'capacitor'
            ? `${item.uf} µF${item.ratedV ? ` ${item.ratedV} V` : ''}`
          : item.kind === 'inductor'
            ? t('Inductor 100 mH', 'Cívka 100 mH')
          : item.kind === 'transformer'
            ? t(`Transformer ${formatTurns(item.turns)}`, `Transformátor ${formatTurns(item.turns)}`)
          : item.kind === 'pot'
            ? t(`Pot ${formatOhms(item.ohms)}`, `Potenciometr ${formatOhms(item.ohms)}`)
          : item.kind === 'ldr'
            ? t('LDR (light sensor)', 'Fotorezistor (LDR)')
          : item.kind === 'lamp'
            ? t('Lamp 6 V 50 mA', 'Žárovka 6 V 50 mA')
          : item.kind === 'motor'
            ? t('DC motor 9 V', 'Motor 9 V')
          : item.kind === 'reg'
            ? t(`${item.model} regulator`, `Stabilizátor ${item.model}`)
          : item.kind === 'spdt' ? t('Change-over switch', 'Přepínač') : item.kind === 'switch' ? t('Slide switch', 'Posuvný spínač') : item.kind === 'button' ? t('Push button', 'Tlačítko') : item.smd ? t(`SMD “${item.unmarked}”`, `SMD „${item.unmarked}“`) : item.unmarked ? t(`Resistor ${item.unmarked}`, `Rezistor ${item.unmarked}`) : formatOhms(item.ohms);
    const btn = h('button', { class: 'tool', type: 'button', title: t(`${label}: drag onto the breadboard, or tap to drop it in a free spot`, `${label}: přetáhni na nepájivé pole, nebo klepni a položí se na volné místo`) });
    btn.append(toolIcon(item), h('span', {}, label));
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      onDrag(item, e, btn);
    });
    btn.addEventListener('click', (e) => {
      if (e.detail === 0) onKeyboard(item);
    });
    if (target !== list) btn.classList.add('sub');
    target.append(btn);
  }
  const tips: HTMLElement[] = [];
  if (def.toolbox.length > 0) tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, t('Wires:', 'Dráty:')), t(' drag from one hole to another.', ' táhni z jednoho otvoru do druhého.')));
  if (def.instrument === 'scope') tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, t('Scope:', 'Osciloskop:')), t(' drag CH1 (red) to what you want to see, GND (black) to the − rail.', ' CH1 (červenou) přetáhni tam, co chceš vidět, GND (černou) na lištu −.')));
  if (def.instrument === 'tracer') tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, t('Tracer:', 'Charakterograf:')), t(' clip red and black on either side of a part: it sweeps the voltage and draws the current. HOLD keeps a curve, −I turns the current over.', ' připni červenou a černou svorku na obě strany součástky: projede napětí a vykreslí proud. HOLD podrží křivku, −I obrátí proud.')));
  else if (bench) tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, t('Knobs:', 'Knoflíky:')), t(' − and + set volts and time per division and the trigger level; AUTO fits the signal. CURS adds two cursors: drag them on the screen.', ' − a + nastavují volty a čas na dílek a úroveň spouštění; AUTO se přizpůsobí signálu. CURS přidá dva kurzory: posouvej je po obrazovce.')));
  else if (def.meter) tips.push(h('div', { class: 'toolbox-tip' }, h('b', {}, t('Meter:', 'Multimetr:')), t(' click the dial, drag the probe tips into holes.', ' klikni na otočný přepínač, hroty přetáhni do otvorů.')));
  return h(
    'aside',
    { class: `toolbox${def.toolbox.length === 0 ? ' empty' : ''}`, 'aria-label': t('Parts bin', 'Zásobník součástek') },
    ...(extras?.instruments ? [extras.instruments] : []),
    h('div', { class: 'toolbox-title' }, t('Parts bin', 'Zásobník součástek')),
    def.toolbox.length > 0 ? list : h('div', { class: 'toolbox-tip' }, extras ? t('Finish levels to fill the bin.', 'Plň úrovně a zásobník se naplní.') : t('No parts needed this time.', 'Tentokrát žádné součástky nepotřebuješ.')),
    ...tips,
  );
}

/** Small pictures of the instruments for the sandbox's parts bin. */
function instrumentIcon(i: SandboxInstrument): SVGSVGElement {
  if (i === 'tracer') {
    // The tracer: a dark screen with a diode's knee on its axes.
    return s(
      'svg',
      { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
      s('rect', { x: 12, y: 1, width: 28, height: 24, rx: 3, fill: '#4a4a5c' }),
      s('rect', { x: 15, y: 4, width: 22, height: 15, rx: 1, fill: '#0d1a12' }),
      s('path', { d: 'M26 4.5 V18.5 M15.5 11.5 H36.5', stroke: '#3b6b5a', 'stroke-width': 0.8 }),
      s('path', { d: 'M16 11.5 H29 Q31 11.5 32 5', fill: 'none', stroke: '#6dff9a', 'stroke-width': 1.2 }),
    );
  }
  const scope = i === 'scope' || i === 'single';
  return s(
    'svg',
    { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
    s('rect', { x: 12, y: 1, width: 28, height: 24, rx: 3, fill: scope ? '#2c3e57' : '#e8a33d' }),
    s('rect', { x: 15, y: 4, width: 22, height: scope ? 13 : 8, rx: 1, fill: scope ? '#0d1a12' : '#2b2e33' }),
    scope
      ? s('path', { d: i === 'single' ? 'M16 13 H24 L25 6 L26 13 H36' : 'M16 10.5 Q19.5 5 23 10.5 T30 10.5 T37 10.5', fill: 'none', stroke: '#6dff9a', 'stroke-width': 1.2 })
      : s('circle', { cx: 26, cy: 18.5, r: 4, fill: '#2b2e33' }),
  );
}

function capitalize(s: string): string {
  return s[0].toUpperCase() + s.slice(1);
}

/** Short names on the LDR's light buttons. */
const LIGHT_LABELS: Record<LightLevel, string> = { dark: t('Dark', 'Tma'), dusk: t('Dusk', 'Šero'), room: t('Room', 'Pokojové světlo'), torch: t('Torch', 'Baterka') };

/** LED colours as the player reads them (bin entries and the selection bar). */
const LED_COLOR_NAMES = { red: t('red', 'červená'), yellow: t('yellow', 'žlutá'), green: t('green', 'zelená'), blue: t('blue', 'modrá') } as const;

const LED_ICON_COLORS = { red: ['#E0402E', '#B8261A'], yellow: ['#F2C21B', '#B58B07'], green: ['#3FBF55', '#23873A'], blue: ['#3D7BEA', '#2353B0'] } as const;

function toolIcon(item: ToolItem): SVGSVGElement {
  switch (item.kind) {
    case 'led':
      return ledIcon(item.ledColor ?? 'red');
    case 'rgb':
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[17, 23, 29, 35].map((x, i) => s('line', { x1: x, y1: 16, x2: x, y2: i === 1 ? 26 : 23, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
        s('rect', { x: 14, y: 14, width: 24, height: 4, rx: 1, fill: '#CFCFCF' }),
        s('path', { d: 'M16 14 V8 A10 8 0 0 1 36 8 V14 Z', fill: '#EDEDED' }),
        s('circle', { cx: 21, cy: 9, r: 2.2, fill: '#E0402E' }),
        s('circle', { cx: 26, cy: 7, r: 2.2, fill: '#3FBF55' }),
        s('circle', { cx: 31, cy: 9, r: 2.2, fill: '#3D7BEA' }),
      );
    case 'resistor':
      if (item.smd)
        // A chip on its carrier board, with its printed code.
        return s(
          'svg',
          { width: 52, height: 22, viewBox: '0 0 52 22', 'aria-hidden': 'true' },
          s('line', { x1: 0, y1: 11, x2: 52, y2: 11, stroke: '#9A9A9A', 'stroke-width': 2 }),
          s('rect', { x: 9, y: 2, width: 34, height: 18, rx: 2, fill: '#2f7a45' }),
          s('rect', { x: 13, y: 5, width: 26, height: 12, rx: 1, fill: '#1e1e1e' }),
          s('text', { x: 26, y: 14, 'text-anchor': 'middle', 'font-size': 8, 'font-weight': 700, fill: '#f2f2f2', 'font-family': 'monospace' }, item.unmarked ?? ''),
        );
      return resistorIcon(item.ohms, item.unmarked);
    case 'relay':
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('rect', { x: 8, y: 2, width: 36, height: 20, rx: 2, fill: '#2F62B8' }),
        s('text', { x: 26, y: 15, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: '#E6EEFF' }, 'RELAY'),
        ...[14, 22, 30, 38].map((x) => s('line', { x1: x, y1: 22, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
      );
    case 'timer':
      // An 8-pin DIP from above: notch on the left, four legs each side.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[15, 22, 30, 37].flatMap((x) => [s('line', { x1: x, y1: 1, x2: x, y2: 5, stroke: '#9A9A9A', 'stroke-width': 1.6 }), s('line', { x1: x, y1: 21, x2: x, y2: 25, stroke: '#9A9A9A', 'stroke-width': 1.6 })]),
        s('rect', { x: 10, y: 4, width: 32, height: 18, rx: 2, fill: '#262626' }),
        s('path', { d: 'M10 10 A3 3 0 0 1 10 16', fill: '#4A4A4A' }),
        s('text', { x: 27, y: 15.5, 'text-anchor': 'middle', 'font-size': 6.5, 'font-weight': 700, fill: '#CFCFCF', 'font-family': 'monospace' }, 'NE555'),
      );
    case 'npn':
    case 'pnp':
      // TO-92 package from the front: flat face, three legs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[18, 26, 34].map((x) => s('line', { x1: x, y1: 14, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
        s('path', { d: 'M15 15 V7 A11 7 0 0 1 37 7 V15 Z', fill: '#262626' }),
        s('text', { x: 26, y: 13, 'text-anchor': 'middle', 'font-size': 5.5, 'font-weight': 700, fill: item.kind === 'pnp' ? '#E9B872' : '#BDBDBD' }, item.kind === 'pnp' ? 'PNP' : 'NPN'),
      );
    case 'fet': {
      const m = FET_MODELS[item.fet];
      const mark = item.fet.replace(/^IR[FL]?/, '').replace(/^2N/, '');
      if (!m.to220) {
        // TO-92, like the small bipolar transistors, its number on the face.
        return s(
          'svg',
          { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
          ...[18, 26, 34].map((x) => s('line', { x1: x, y1: 14, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
          s('path', { d: 'M15 15 V7 A11 7 0 0 1 37 7 V15 Z', fill: '#262626' }),
          s('text', { x: 26, y: 13, 'text-anchor': 'middle', 'font-size': 5.5, 'font-weight': 700, fill: m.jfet ? '#9FD3A0' : '#9EC3E6' }, mark),
        );
      }
      // TO-220 power MOSFET: tab, body with the type, three legs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[19, 26, 33].map((x) => s('line', { x1: x, y1: 18, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
        s('rect', { x: 14, y: 0, width: 24, height: 8, rx: 1, fill: '#C9CCD1' }),
        s('circle', { cx: 26, cy: 4, r: 1.8, fill: '#8A8E95' }),
        s('rect', { x: 13, y: 7, width: 26, height: 12, rx: 1, fill: '#232323' }),
        s('text', { x: 26, y: 15.5, 'text-anchor': 'middle', 'font-size': 5.5, 'font-weight': 700, fill: m.channel === 'p' ? '#E9B872' : '#9EC3E6' }, mark),
      );
    }
    case 'spdt':
      // Three-pin slide switch: the knob joins the middle pin to one side.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[16, 26, 36].map((x) => s('line', { x1: x, y1: 16, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
        s('rect', { x: 8, y: 2, width: 36, height: 16, rx: 3, fill: '#2B2B2B' }),
        s('rect', { x: 12, y: 6, width: 13, height: 8, rx: 1.5, fill: '#D8D8D8' }),
      );
    case 'switch':
      return s(
        'svg',
        { width: 52, height: 22, viewBox: '0 0 52 22', 'aria-hidden': 'true' },
        s('line', { x1: 8, y1: 11, x2: 44, y2: 11, stroke: '#9A9A9A', 'stroke-width': 2 }),
        s('rect', { x: 10, y: 3, width: 32, height: 16, rx: 3, fill: '#2B2B2B' }),
        s('rect', { x: 14, y: 7, width: 11, height: 8, rx: 1.5, fill: '#D8D8D8' }),
      );
    case 'diode':
    case 'zener': {
      const zener = item.kind === 'zener';
      return s(
        'svg',
        { width: 52, height: 18, viewBox: '0 0 52 18', 'aria-hidden': 'true' },
        s('line', { x1: 0, y1: 9, x2: 52, y2: 9, stroke: '#9A9A9A', 'stroke-width': 2 }),
        s('rect', { x: 14, y: zener ? 4 : 3, width: 24, height: zener ? 10 : 12, rx: zener ? 4 : 2, fill: zener ? '#E08A3C' : '#262626', 'fill-opacity': zener ? 0.85 : 1 }),
        s('rect', { x: 31, y: zener ? 4 : 3, width: 4, height: zener ? 10 : 12, fill: zener ? '#1F1F1F' : '#C8C8C8' }),
      );
    }
    case 'capacitor':
      // A boxed film capacitor: a yellow block, its value printed on it.
      if (item.film)
        return s(
          'svg',
          { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
          s('line', { x1: 21, y1: 18, x2: 21, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
          s('line', { x1: 31, y1: 18, x2: 31, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
          s('rect', { x: 14, y: 3, width: 24, height: 16, rx: 2, fill: '#E2B33C' }),
          s('text', { x: 26, y: 14, 'text-anchor': 'middle', 'font-size': 6, 'font-weight': 700, fill: '#5A4510' }, formatFarads(item.uf).replace(' ', '')),
        );
      // Radial electrolytic from the side: blue can, light stripe on the − side.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('line', { x1: 22, y1: 18, x2: 22, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('line', { x1: 30, y1: 18, x2: 30, y2: 24, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('rect', { x: 17, y: 1, width: 18, height: 18, rx: 3, fill: '#2F55A4' }),
        s('rect', { x: 29, y: 1, width: 5, height: 18, fill: '#A9BEE8' }),
      );
    case 'transformer':
      // Iron core, copper winding, the ratio printed on it.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('rect', { x: 12, y: 2, width: 28, height: 22, rx: 2, fill: '#646A72' }),
        s('rect', { x: 16, y: 6, width: 20, height: 14, rx: 2, fill: '#B86A2E' }),
        s('text', { x: 26, y: 16, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: '#FFF4E2' }, formatTurns(item.turns)),
      );
    case 'inductor':
      // Drum-core choke from the side: copper winding between two dark flanges.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('line', { x1: 20, y1: 18, x2: 20, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('line', { x1: 32, y1: 18, x2: 32, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('rect', { x: 14, y: 1, width: 24, height: 3, rx: 1, fill: '#3a3a3a' }),
        s('rect', { x: 16, y: 4, width: 20, height: 12, fill: '#c46a2c' }),
        ...[6, 9, 12].map((y) => s('line', { x1: 16, y1: y, x2: 36, y2: y + 1, stroke: '#8a4518', 'stroke-width': 0.8 })),
        s('rect', { x: 14, y: 16, width: 24, height: 3, rx: 1, fill: '#3a3a3a' }),
      );
    case 'pot':
      // A trimmer: blue body, white rotor with its slot, three legs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[17, 26, 35].map((x) => s('line', { x1: x, y1: 18, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
        s('rect', { x: 12, y: 1, width: 28, height: 19, rx: 2, fill: '#2F62B8' }),
        s('circle', { cx: 26, cy: 10.5, r: 6.5, fill: '#EDEDED' }),
        s('line', { x1: 22, y1: 14.5, x2: 30, y2: 6.5, stroke: '#555', 'stroke-width': 1.6 }),
      );
    case 'ldr':
      // A photocell: an orange disc with its zigzag track, two legs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('line', { x1: 22, y1: 18, x2: 22, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('line', { x1: 30, y1: 18, x2: 30, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('circle', { cx: 26, cy: 10, r: 9, fill: '#E0A15A' }),
        s('path', { d: 'M20 6 H31 V8.5 H21 V11 H31 V13.5 H20', fill: 'none', stroke: '#8A2E1A', 'stroke-width': 1.3 }),
      );
    case 'reg':
      // A TO-220: tab with its hole, black body with the type, three legs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        ...[19, 26, 33].map((x) => s('line', { x1: x, y1: 18, x2: x, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 })),
        s('rect', { x: 14, y: 0, width: 24, height: 8, rx: 1, fill: '#C9CCD1' }),
        s('circle', { cx: 26, cy: 4, r: 1.8, fill: '#8A8E95' }),
        s('rect', { x: 13, y: 7, width: 26, height: 12, rx: 1, fill: '#232323' }),
        s('text', { x: 26, y: 15.5, 'text-anchor': 'middle', 'font-size': 6.5, 'font-weight': 700, fill: '#E6E6E6' }, item.model === 'LM317' ? '317' : '7805'),
      );
    case 'lamp':
      // A wire-ended bulb: a glass globe, the filament on its two posts, two legs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('line', { x1: 22, y1: 17, x2: 22, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('line', { x1: 30, y1: 17, x2: 30, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('circle', { cx: 26, cy: 10, r: 9, fill: '#F4F1E4', stroke: '#B9B4A0', 'stroke-width': 1 }),
        s('path', { d: 'M22 17 V10 L23.5 8 L25 10 L26.5 8 L28 10 L29.5 8 L30 10 V17', fill: 'none', stroke: '#6A5A3A', 'stroke-width': 1 }),
      );
    case 'motor':
      // A can motor from the side: silver can, end cap, the shaft sticking out, two tabs.
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('line', { x1: 20, y1: 18, x2: 20, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('line', { x1: 30, y1: 18, x2: 30, y2: 26, stroke: '#9A9A9A', 'stroke-width': 1.6 }),
        s('rect', { x: 12, y: 2, width: 24, height: 16, rx: 3, fill: '#B8BEC6' }),
        s('rect', { x: 12, y: 2, width: 5, height: 16, rx: 1.5, fill: '#2B2B2B' }),
        s('rect', { x: 36, y: 8.5, width: 8, height: 3, fill: '#8A8E95' }),
        s('circle', { cx: 46, cy: 10, r: 3, fill: '#E5A030' }),
      );
    case 'button':
      return s(
        'svg',
        { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
        s('rect', { x: 14, y: 1, width: 24, height: 24, rx: 2, fill: '#2B2B2B' }),
        s('circle', { cx: 26, cy: 13, r: 7.5, fill: '#C9281C' }),
      );
  }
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

function ledIcon(color: keyof typeof LED_ICON_COLORS): SVGSVGElement {
  const [body, rim] = LED_ICON_COLORS[color];
  return s(
    'svg',
    { width: 52, height: 26, viewBox: '0 0 52 26', 'aria-hidden': 'true' },
    s('line', { x1: 21, y1: 16, x2: 21, y2: 26, stroke: '#9A9A9A', 'stroke-width': 2 }),
    s('line', { x1: 31, y1: 16, x2: 31, y2: 22, stroke: '#9A9A9A', 'stroke-width': 2 }),
    s('rect', { x: 16, y: 14, width: 20, height: 4, rx: 1, fill: rim }),
    s('path', { d: 'M18 14 V8 A8 8 0 0 1 34 8 V14 Z', fill: body }),
  );
}

/** The knowledge cards under a challenge, one at a time (also used by the PCB screen). */
export function knowledgeCarousel(def: Pick<ChallengeDef, 'knowledge'>): HTMLElement {
  let index = 0;
  const title = h('h3', {});
  const body = h('div', { class: 'knowledge-body' });
  const wiki = h('a', { class: 'wiki-link', target: '_blank', rel: 'noopener' });
  const dots = h('div', { class: 'dots' });
  const show = (i: number): void => {
    index = (i + def.knowledge.length) % def.knowledge.length;
    const card = def.knowledge[index];
    title.textContent = card.title;
    body.replaceChildren(linkPartNumbers(fragment(card.html)));
    // "Light-emitting_diode#RGB_systems" → "Light-emitting diode"
    const name = decodeURIComponent(card.wiki.split('#')[0]).replace(/_/g, ' ');
    wiki.href = `https://en.wikipedia.org/wiki/${card.wiki}`;
    wiki.textContent = 'Wikipedia ↗';
    wiki.title = t(`Read more about ${name} on Wikipedia (opens a new tab)`, `Více o tématu ${name} na anglické Wikipedii (otevře se nová karta)`);
    dots.replaceChildren(...def.knowledge.map((_, k) => h('span', { class: k === index ? 'dot on' : 'dot', 'aria-hidden': 'true' })));
  };
  const prev = iconButton(ICONS.chevronLeft, t('Previous card', 'Předchozí karta'), () => show(index - 1), { cls: 'small' });
  const next = iconButton(ICONS.chevronRight, t('Next card', 'Další karta'), () => show(index + 1), { cls: 'small' });
  show(0);
  return h(
    'div',
    { class: 'card knowledge' },
    h('div', { class: 'card-head' }, h('div', { class: 'card-kicker' }, t('Knowledge', 'Znalosti')), h('div', { class: 'spacer' }), prev, dots, next),
    h('div', { class: 'knowledge-title' }, title, wiki),
    body,
  );
}
