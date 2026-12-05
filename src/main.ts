import './analytics';
import { CHALLENGES } from './challenge/challenges';
import { challengeScreen, type Screen } from './challenge/challengeScreen';
import { HEXES } from './map/hexes';
import { mapScreen } from './map/mapScreen';
import './styles.css';
import { menuScreen } from './ui/menuScreen';
import { applyTheme } from './ui/theme';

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
  show(mapScreen({ toMenu, play: toChallenge, refresh: toMap }, justMastered, focusHex));
}

function toChallenge(hexId: string, challengeId: string): void {
  const def = CHALLENGES[challengeId];
  const hex = HEXES.find((x) => x.id === hexId);
  if (!def || !hex) return;
  // Back to the map lands on this hex.
  show(challengeScreen(def, hex, { toMenu, toMap: (justMastered) => toMap(justMastered, hexId), toChallenge }));
}

applyTheme();
toMenu();
