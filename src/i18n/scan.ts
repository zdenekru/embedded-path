/**
 * Finds text in the source that a player could read but that is not inside `t('English', 'Čeština')`.
 * Used by i18n.test.ts and by `node scripts/untranslated.ts [files…]`. A heuristic: a string literal
 * counts as text when it has an English word such as "the", "your", "of" (and at least two words), or
 * when it is a capitalised word or phrase such as 'Start' or 'Reset progress'. Literals passed to
 * t(), to Error(), or on a line marked `i18n-ignore` are fine.
 */

export interface Untranslated {
  line: number;
  text: string;
}

const STOPWORDS = new Set(
  'the and your you of is with an it this for in at what how not from by its are be then that when into out all can will has have was were they them their there here than more less only each every one two three first next back off over under which who'.split(' '),
);

/** Capitalised words that are not text to translate (key names, fonts, the game's name). */
const ALLOWED = new Set(['Enter', 'Escape', 'Delete', 'Backspace', 'Shift', 'Control', 'Tab', 'Home', 'End', 'Space', 'Alt', 'Meta', 'Arial', 'Helvetica', 'Embedded Path']);

export function looksLikeText(s: string): boolean {
  const text = s.replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/g, ' ');
  // Words between spaces (so ids such as first-light are not two words).
  const words = text.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (words.length >= 2 && words.some((w) => STOPWORDS.has(w.replace(/^[^A-Za-z]+|[^A-Za-z’']+$/g, '').toLowerCase()))) return true;
  const trimmed = text.trim();
  if (ALLOWED.has(trimmed)) return false;
  return /^[A-Z][a-z]{2,}(?:[ -][A-Za-z][a-z]*)*[.:!?…]?$/.test(trimmed);
}

interface Frame {
  /** The bracket that opened it: ( [ { or ${ of a template. */
  open: string;
  /** A call of t(): which argument we are in. */
  t?: { arg: number };
  /** A call whose string arguments are never shown (Error, console.*). */
  quiet?: boolean;
}

export function findUntranslated(src: string): Untranslated[] {
  const out: Untranslated[] = [];
  const ignored = new Set<number>();
  src.split('\n').forEach((l, i) => {
    if (l.includes('i18n-ignore')) ignored.add(i + 1);
  });
  const stack: Frame[] = [];
  let line = 1;
  let i = 0;
  /** Code since the last literal or bracket, to see what a literal or bracket follows. */
  let recent = '';

  const covered = (): boolean => {
    const f = stack[stack.length - 1];
    if (!f) return false;
    if (f.t && f.t.arg <= 1) return true;
    // A literal anywhere inside a quiet call (or nested deeper in one) is fine.
    return stack.some((x) => x.quiet);
  };

  const report = (start: number, text: string): void => {
    if (!ignored.has(start) && !covered() && looksLikeText(text)) out.push({ line: start, text: text.length > 80 ? `${text.slice(0, 77)}…` : text });
  };

  /** Read a '…' or "…" literal starting at i (on the quote). */
  const readQuoted = (): void => {
    const q = src[i];
    const start = line;
    let text = '';
    i++;
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') {
        text += src[i + 1];
        i += 2;
        continue;
      }
      if (src[i] === '\n') line++;
      text += src[i];
      i++;
    }
    i++;
    report(start, text);
    recent = '';
  };

  while (i < src.length) {
    const c = src[i];
    const top = stack[stack.length - 1];
    // Inside a template literal's text.
    if (top?.open === '`') {
      const start = line;
      let text = '';
      while (i < src.length && src[i] !== '`' && !(src[i] === '$' && src[i + 1] === '{')) {
        if (src[i] === '\\') {
          text += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === '\n') line++;
        text += src[i];
        i++;
      }
      // The template's text is judged per piece, as if it were a literal in the template's place.
      stack.pop();
      report(start, text);
      stack.push(top);
      if (src[i] === '`') {
        stack.pop();
        i++;
        recent = '';
      } else {
        stack.push({ open: '${' });
        i += 2;
        recent = '';
      }
      continue;
    }
    if (c === '\n') {
      line++;
      i++;
      recent += ' ';
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
      i = stop;
      continue;
    }
    if (c === "'" || c === '"') {
      readQuoted();
      continue;
    }
    if (c === '`') {
      stack.push({ open: '`' });
      i++;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') {
      const frame: Frame = { open: c };
      if (c === '(') {
        if (/(?:^|[^\w$.])t\s*$/.test(recent)) frame.t = { arg: 0 };
        else if (/(?:\bError|\bconsole\.\w+|\bquerySelector(?:All)?|\bgetElementById|\bclosest|\bimport|\brequire|\bmatchMedia)\s*$/.test(recent)) frame.quiet = true;
      }
      stack.push(frame);
      i++;
      recent = '';
      continue;
    }
    if (c === ')' || c === ']' || c === '}') {
      stack.pop();
      i++;
      recent += c;
      continue;
    }
    if (c === ',') {
      const f = stack[stack.length - 1];
      if (f?.t) f.t.arg++;
    }
    recent += c;
    if (recent.length > 60) recent = recent.slice(-60);
    i++;
  }
  return out;
}
