/**
 * Tests ("diamonds"): every main hex has one. Each try draws a few questions from the hex's bank;
 * calculation questions roll fresh numbers every time, so answers cannot be memorised.
 */

/** A source of random numbers in [0, 1); Math.random in the game, seeded in tests. */
export type Rng = () => number;

export type Question =
  | {
      kind: 'choice';
      prompt: string;
      options: string[];
      /** Index of the right option. */
      answer: number;
      /** Shown after checking: why the answer is what it is. */
      explain: string;
    }
  | {
      kind: 'number';
      prompt: string;
      /** Unit printed after the input box, e.g. "Ω" or "mA". */
      unit: string;
      answer: number;
      /** Relative tolerance; default 2 %, so sensible rounding passes. */
      tolerance?: number;
      explain: string;
    };

/** One question in a bank: `make` builds a fresh instance (new numbers, shuffled options). */
export interface QuestionGen {
  id: string;
  make(rng: Rng): Question;
}

export interface QuizBank {
  /** The main hex this test belongs to. */
  hexId: string;
  /** How many questions one try asks: 3 to 5. */
  ask: number;
  /** The whole bank; one try asks `ask` of them, picked at random. */
  questions: QuestionGen[];
}

/** A small seeded generator (mulberry32), for repeatable tests. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A multiple-choice question with the options in random order. */
export function choice(rng: Rng, prompt: string, right: string, wrong: string[], explain: string): Question {
  const options = shuffle(rng, [right, ...wrong]);
  return { kind: 'choice', prompt, options, answer: options.indexOf(right), explain };
}

/** Draw one try: `bank.ask` different questions, in random order, each freshly made. */
export function drawQuiz(bank: QuizBank, rng: Rng = Math.random): { id: string; q: Question }[] {
  return shuffle(rng, bank.questions)
    .slice(0, bank.ask)
    .map((g) => ({ id: g.id, q: g.make(rng) }));
}

/** Read a typed number: comma or dot decimals, spaces ignored. NaN when it is not a number. */
export function parseAnswer(text: string): number {
  const t = text.trim().replace(/\s+/g, '').replace(',', '.');
  if (t === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;
  return Number(t);
}

/** Whether an answer is right. Choice: the option index; number: the typed text. */
export function isRight(q: Question, given: number | string | null): boolean {
  if (given === null) return false;
  if (q.kind === 'choice') return given === q.answer;
  const x = parseAnswer(String(given));
  if (Number.isNaN(x)) return false;
  const tol = Math.max((q.tolerance ?? 0.02) * Math.abs(q.answer), 1e-9);
  return Math.abs(x - q.answer) <= tol;
}

/** A number as a person would write the answer: up to 3 significant digits, no trailing zeros. */
export function nice(x: number): string {
  if (x === 0) return '0';
  const digits = Math.max(0, 2 - Math.floor(Math.log10(Math.abs(x))));
  return String(Number(x.toFixed(Math.min(digits, 6))));
}
