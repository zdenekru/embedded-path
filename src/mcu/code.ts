/** A program's text in either language: compiled, coloured. */

import { CPP_CONSTS, CPP_FNS, CPP_KEYWORDS, CPP_TYPES, cppTokens, parseCpp } from './cpp';
import { CodeError, type Program } from './machine';
import { PY_CONSTS, PY_KEYWORDS, parsePy, pyTokens } from './py';
import type { CodeLang } from './uno';

export const LANG_NAMES: Record<CodeLang, string> = { cpp: 'Arduino C++', py: 'MicroPython' };

export interface CodeMistake {
  line: number;
  msg: string;
}

export function compileCode(lang: CodeLang, text: string): { prog: Program | null; error: CodeMistake | null } {
  try {
    return { prog: lang === 'cpp' ? parseCpp(text) : parsePy(text), error: null };
  } catch (e) {
    if (!(e instanceof CodeError)) throw e;
    return { prog: null, error: { line: e.line, msg: e.msg } };
  }
}

const esc = (x: string): string => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PY_KNOWN = new Set(['Pin', 'machine', 'time', 'sleep', 'sleep_ms', 'ticks_ms', 'ticks_diff', 'range']);  // i18n-ignore (program word)

/** The text in colours, one piece per line (the classes are those of the Structured Text editor). */
export function codeColours(lang: CodeLang, text: string): string[] {
  let out = '';
  let at = 0;
  for (const k of lang === 'cpp' ? cppTokens(text) : pyTokens(text)) {
    out += esc(text.slice(at, k.at));
    at = k.at + k.s.length;
    const word = lang === 'cpp'
      ? CPP_KEYWORDS.has(k.s) ? 'k' : CPP_TYPES.has(k.s) ? 't' : Object.hasOwn(CPP_FNS, k.s) ? 'f' : Object.hasOwn(CPP_CONSTS, k.s) ? 'i' : ''
      : PY_KEYWORDS.has(k.s) ? 'k' : PY_CONSTS.has(k.s) ? 'i' : PY_KNOWN.has(k.s) ? 'f' : '';
    const cls = k.k === 'note' ? 'c' : k.k === 'bad' ? 'b' : k.k === 'num' || k.k === 'str' ? 'n' : k.k === 'id' ? word : '';
    out += cls ? k.s.split('\n').map((x) => `<span class="st-${cls}">${esc(x)}</span>`).join('\n') : esc(k.s);
  }
  return (out + esc(text.slice(at))).split('\n');
}
