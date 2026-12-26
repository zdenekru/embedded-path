/** Player progress and settings, kept in localStorage. */

export interface SaveData {
  v: 1;
  /** Hexes whose challenges are all completed. */
  mastered: string[];
  /** Completed challenge ids. */
  completed: string[];
  seenIntro: string[];
  settings: { night: boolean; sound: boolean; /** Current flow dots on the schematic. */ flow: boolean };
}

const KEY = 'embedded-path/save';

function defaults(): SaveData {
  return { v: 1, mastered: [], completed: [], seenIntro: [], settings: { night: true, sound: true, flow: true } };
}

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (data.v !== 1) return defaults();
    const merged: SaveData = {
      ...defaults(),
      ...data,
      settings: { ...defaults().settings, ...data.settings },
    };
    // Saves from before hexes had several challenges: First Light had exactly one.
    if (merged.mastered.includes('first-light') && !merged.completed.includes('first-light-led')) {
      merged.completed = [...merged.completed, 'first-light-led'];
    }
    // Terminals & Wires gave two of its levels to the new hex Junctions (2026-12-26): whoever had done the rest has mastered it.
    // The comb bridge tells such an old save apart: today it opens only once Terminals & Wires (four levels) is mastered.
    if (!merged.mastered.includes('terminals') && ['trm-terminal-strip', 'trm-comb-bridge', 'trm-thick-enough', 'trm-b-or-c'].every((c) => merged.completed.includes(c))) {
      merged.mastered = [...merged.mastered, 'terminals'];
    }
    return merged;
  } catch {
    return defaults();
  }
}

let data = load();
const listeners = new Set<() => void>();

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode); progress then lasts for the session only.
  }
  listeners.forEach((fn) => fn());
}

export const store = {
  get: (): Readonly<SaveData> => data,
  isMastered: (hexId: string): boolean => data.mastered.includes(hexId),
  isCompleted: (challengeId: string): boolean => data.completed.includes(challengeId),
  hasProgress: (): boolean => data.mastered.length > 0 || data.completed.length > 0 || data.seenIntro.length > 0,
  complete(challengeId: string): void {
    if (!data.completed.includes(challengeId)) {
      data = { ...data, completed: [...data.completed, challengeId] };
      persist();
    }
  },
  master(hexId: string): void {
    if (!data.mastered.includes(hexId)) {
      data = { ...data, mastered: [...data.mastered, hexId] };
      persist();
    }
  },
  markIntroSeen(id: string): void {
    if (!data.seenIntro.includes(id)) {
      data = { ...data, seenIntro: [...data.seenIntro, id] };
      persist();
    }
  },
  /** Dev mode: as if this challenge (or test diamond) had never been played; the rest of the game stays. */
  forget(id: string): void {
    data = {
      ...data,
      completed: data.completed.filter((c) => c !== id),
      mastered: data.mastered.filter((c) => c !== id),
      seenIntro: data.seenIntro.filter((c) => c !== id),
    };
    persist();
  },
  setNight(night: boolean): void {
    data = { ...data, settings: { ...data.settings, night } };
    persist();
  },
  setSound(sound: boolean): void {
    data = { ...data, settings: { ...data.settings, sound } };
    persist();
  },
  setFlow(flow: boolean): void {
    data = { ...data, settings: { ...data.settings, flow } };
    persist();
  },
  reset(): void {
    data = { ...defaults(), settings: data.settings };
    persist();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
