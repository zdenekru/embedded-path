import './analytics';
import { CHALLENGES } from './challenge/challenges';
import { encounteredChallenges, loadSandbox, sandboxKit, saveSandbox } from './challenge/sandbox';
import type { Circuit } from './circuit/types';
import { store } from './state/store';
import { challengeScreen, type Screen } from './challenge/challengeScreen';
import { HEXES } from './map/hexes';
import { mapScreen } from './map/mapScreen';
import './styles.css';
import { quizScreen } from './quiz/quizScreen';
import { PCB_CHALLENGES } from './pcb/pcbChallenges';
import { pcbScreen } from './pcb/pcbScreen';
import { makerFromBreadboard } from './pcb/fromBreadboard';
import { PCB_MAKER_GATE, loadMaker, makerKit, saveMaker } from './pcb/pcbMaker';
import { pcbMakerScreen } from './pcb/pcbMakerScreen';
import { menuScreen } from './ui/menuScreen';
import { AIR_CHALLENGES } from './air/airChallenges';
import { airScreen } from './air/airScreen';
import { cabinetScreen } from './cabinet/cabinetScreen';
import { cabinetSandbox, cabinetSandboxBin } from './cabinet/sandbox';
import { CAB_CHALLENGES } from './cabinet/cabChallenges';
import { BARE, PLC_SANDBOX_ID, freePlants, kitLangs, plcKit, sandboxSlot, type PlcLang } from './plc/plcChallenges';
import { loadProgram, saveProgram } from './plc/save';
import { applyTheme } from './ui/theme';
import { practiceById, unlockedPractice, type SandboxKind } from './practice/practice';
import { lang } from './i18n';

document.documentElement.lang = lang();

const root = document.getElementById('app')!;
let current: Screen | null = null;

function show(screen: Screen): void {
  current?.destroy();
  current = screen;
  root.replaceChildren(screen.el);
}

function toMenu(): void {
  show(menuScreen({ play: () => toMap() }));
}

function toMap(justMastered?: string, focusHex?: string): void {
  show(mapScreen({ toMenu, play: toChallenge, quiz: toQuiz, sandbox: toSandbox, pcbMaker: toPcbMaker, cabinet: toCabinet, refresh: toMap }, justMastered, focusHex));
}

/** The way out of a sandbox or a sandbox challenge: the map, the list, a challenge. */
const sandboxNav = { toMenu, toMap: () => toMap(), toChallenge, toPractice };

/** A sandbox challenge, or with no id its sandbox's free build. */
function toPractice(kind: SandboxKind, id?: string): void {
  if (!id) {
    if (kind === 'bb') toSandbox();
    else if (kind === 'pcb') toPcbMaker();
    else toCabinet();
    return;
  }
  const x = practiceById(id);
  if (!x || !unlockedPractice(store).has(id)) return;
  if (x.kind === 'bb') show(challengeScreen(x.def, null, sandboxNav, undefined, true));
  else if (x.kind === 'pcb') show(pcbScreen(x.def, null, sandboxNav));
  else show(cabinetScreen(x.def, null, sandboxNav, true));
}

function toChallenge(hexId: string, challengeId: string): void {
  const hex = HEXES.find((x) => x.id === hexId);
  const board = PCB_CHALLENGES[challengeId];
  if (hex && board) {
    show(pcbScreen(board, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
    return;
  }
  const air = AIR_CHALLENGES[challengeId];
  if (hex && air) {
    show(airScreen(air, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
    return;
  }
  const cab = CAB_CHALLENGES[challengeId];
  if (hex && cab) {
    show(cabinetScreen(cab, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
    return;
  }
  const def = CHALLENGES[challengeId];
  if (!def || !hex) return;
  // Back to the map lands on this hex.
  show(challengeScreen(def, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
}

/** The free bench: every part and instrument met so far. */
function toSandbox(): void {
  const kit = sandboxKit(encounteredChallenges(store.isCompleted, store.isMastered));
  // Once the PCB Maker is open, the sandbox can send its circuit there.
  const pcbMaker = store.isMastered(PCB_MAKER_GATE)
    ? {
        inUse: () => Boolean(loadMaker()?.sch.symbols.length),
        move: (circuit: Circuit) => {
          saveMaker(makerFromBreadboard(circuit));
          toPcbMaker();
        },
      }
    : undefined;
  show(challengeScreen(CHALLENGES['first-light-led'], null, sandboxNav, {
        kit,
        saved: loadSandbox(),
        pcbMaker,
        load: (save) => {
          saveSandbox(save);
          toSandbox();
        },
      }));
}

/** The free cabinet (Rozvodnice): every cabinet part met so far, and for its PLC the languages, elements and machines met so far (the last ones kept). */
function toCabinet(): void {
  const bin = cabinetSandboxBin(store.isCompleted);
  if (!bin.length) return;
  const kit = plcKit(store.isCompleted);
  const langs = kitLangs(kit);
  const machines = freePlants(kit);
  const picked = `${PLC_SANDBOX_ID}-machine`;
  const spoken = `${PLC_SANDBOX_ID}-lang`;
  const last = loadProgram(spoken) as PlcLang | 'none' | null;
  const lang = last === 'none' || (last && langs.includes(last)) ? last : null;
  const machine = machines.find((p) => p.id === loadProgram(picked)) ?? null;
  show(cabinetScreen(cabinetSandbox(bin, machine), null, sandboxNav, false, {
    kit,
    langs,
    lang,
    machine,
    machines,
    open: (next) => {
      if (next.machine) saveProgram(picked, next.machine);
      if (next.lang) saveProgram(spoken, next.lang);
      if (next.program !== undefined && next.lang && next.lang !== 'none') {
        const m = machines.find((p) => p.id === (next.machine ?? machine?.id));
        saveProgram(sandboxSlot((m ?? BARE).id, next.lang), next.program);
      }
      toCabinet();
    },
  }));
}

/** The free board editor: every circuit and PCB tool met so far. */
function toPcbMaker(): void {
  const kit = makerKit(store.isCompleted, store.isMastered);
  if (!kit.library.length) return;
  show(pcbMakerScreen(kit, loadMaker(), { toMenu, toMap: () => toMap(), reopen: toPcbMaker, toPractice }));
}

function toQuiz(hexId: string): void {
  const hex = HEXES.find((x) => x.id === hexId);
  if (!hex?.quiz) return;
  show(quizScreen(hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId) }));
}

applyTheme();
toMenu();
