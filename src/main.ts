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
import { cabinetScreen } from './cabinet/cabinetScreen';
import { cabinetSandbox, cabinetSandboxBin } from './cabinet/sandbox';
import { CAB_CHALLENGES } from './cabinet/cabChallenges';
import { PLC_CHALLENGES, PLC_SANDBOX_ID, freePlants, kitLangs, plcKit, plcSandbox, sandboxSlot, type PlcLang } from './plc/plcChallenges';
import { plcScreen } from './plc/plcScreen';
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
  show(mapScreen({ toMenu, play: toChallenge, quiz: toQuiz, sandbox: toSandbox, pcbMaker: toPcbMaker, cabinet: toCabinet, plc: toPlc, refresh: toMap }, justMastered, focusHex));
}

/** The way out of a sandbox or a sandbox challenge: the map, the list, a challenge. */
const sandboxNav = { toMenu, toMap: () => toMap(), toChallenge, toPractice };

/** A sandbox challenge, or with no id its sandbox's free build. */
function toPractice(kind: SandboxKind, id?: string): void {
  if (!id) {
    if (kind === 'bb') toSandbox();
    else if (kind === 'pcb') toPcbMaker();
    else if (kind === 'cab') toCabinet();
    else toPlc();
    return;
  }
  const x = practiceById(id);
  if (!x || !unlockedPractice(store).has(id)) return;
  if (x.kind === 'bb') show(challengeScreen(x.def, null, sandboxNav, undefined, true));
  else if (x.kind === 'pcb') show(pcbScreen(x.def, null, sandboxNav));
  else if (x.kind === 'cab') show(cabinetScreen(x.def, null, sandboxNav, true));
  else show(plcScreen(x.def, null, sandboxNav));
}

function toChallenge(hexId: string, challengeId: string): void {
  const hex = HEXES.find((x) => x.id === hexId);
  const board = PCB_CHALLENGES[challengeId];
  if (hex && board) {
    show(pcbScreen(board, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
    return;
  }
  const cab = CAB_CHALLENGES[challengeId];
  if (hex && cab) {
    show(cabinetScreen(cab, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
    return;
  }
  const plc = PLC_CHALLENGES[challengeId];
  if (hex && plc) {
    show(plcScreen(plc, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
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

/** The free cabinet (Rozvodnice): every cabinet part met so far. */
function toCabinet(): void {
  const bin = cabinetSandboxBin(store.isCompleted);
  if (!bin.length) return;
  show(cabinetScreen(cabinetSandbox(bin), null, sandboxNav));
}

/** The PLC Workshop: every ladder element and every word of Structured Text met so far, on a machine of the player's choice (the last one kept). */
function toPlc(): void {
  const kit = plcKit(store.isCompleted);
  const langs = kitLangs(kit);
  if (!langs.length) return;
  const picked = `${PLC_SANDBOX_ID}-machine`;
  const spoken = `${PLC_SANDBOX_ID}-lang`;
  const last = loadProgram(spoken) as PlcLang | null;
  const lang = last && langs.includes(last) ? last : langs[0];
  show(plcScreen(plcSandbox(kit, loadProgram(picked) ?? undefined, lang), null, sandboxNav, {
    langs,
    plants: freePlants(kit, lang),
    open: (next) => {
      if (next.plant) saveProgram(picked, next.plant);
      if (next.lang) saveProgram(spoken, next.lang);
      if (next.program !== undefined) saveProgram(sandboxSlot(next.plant ?? loadProgram(picked) ?? '', next.lang ?? lang), next.program);
      toPlc();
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
