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

function toMap(justMastered?: string): void {
  show(mapScreen({ toMenu, play: toChallenge }, justMastered));
}

function toChallenge(hexId: string): void {
  const def = CHALLENGES[hexId];
  const hex = HEXES.find((x) => x.id === hexId);
  if (!def || !hex) return;
  show(challengeScreen(def, hex.title, { toMenu, toMap }));
}

applyTheme();
toMenu();
