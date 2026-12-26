/** Work on the text of a Structured Text program: its colours, and where new declarations and statements go. */

import { FUNCTIONS, KEYWORDS, TYPES, tokens } from './st';

const esc = (x: string): string => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const IO = /^(d[io][1-4]|a[io]1)$/i;

/** The text in colours, one piece per line. */
export function colours(text: string): string[] {
  let out = '';
  let at = 0;
  for (const k of tokens(text)) {
    out += esc(text.slice(at, k.at));
    at = k.at + k.s.length;
    const w = k.s.toLowerCase();
    const cls = k.k === 'note' ? 'c' : k.k === 'bad' ? 'b' : k.k === 'op' ? '' : k.k !== 'id' ? 'n' : KEYWORDS.has(w) ? 'k' : TYPES.has(w) ? 't' : FUNCTIONS.has(w) ? 'f' : IO.test(w) ? 'i' : '';
    out += cls ? k.s.split('\n').map((x) => `<span class="st-${cls}">${esc(x)}</span>`).join('\n') : esc(k.s);
  }
  return (out + esc(text.slice(at))).split('\n');
}

/** Puts `name : type;` under the VAR of whatever the caret stands in; tells where the caret ends up. */
export function declare(text: string, caret: number, prefix: string, type: string): { text: string; caret: number; name: string } {
  const toks = tokens(text).filter((k) => k.k !== 'note');
  const names = new Set(toks.map((k) => k.s.toLowerCase()));
  let n = 1;
  while (names.has(`${prefix}${n}`.toLowerCase())) n++;
  const name = `${prefix}${n}`;
  // The piece of the program the caret is in: one of the player's own blocks, or the program itself.
  let from = 0;
  let to = toks.length;
  let own = false;
  toks.forEach((k, i) => {
    if (!/^end_function(_block)?$/i.test(k.s)) return;
    if (k.at + k.s.length <= caret) from = i + 1;
    else if (to === toks.length) [to, own] = [i, true];
  });
  const here = toks.slice(from, to);
  const v = here.findIndex((k) => k.s.toLowerCase() === 'var');
  const end = v < 0 ? undefined : here.slice(v).find((k) => k.s.toLowerCase() === 'end_var');
  let at: number;
  let put: string;
  if (end) {
    at = text.lastIndexOf('\n', end.at - 1) + 1;
    // END_VAR on the same line as something else: right in front of it.
    if (text.slice(at, end.at).trim()) at = end.at;
    put = `  ${name} : ${type};\n`;
  } else {
    const heads = here.filter((k) => k.s.toLowerCase() === 'end_var');
    const after = heads[heads.length - 1];
    const line = (i: number): number => (text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i) + 1);
    at = after ? line(after.at) : own ? line(here[0]?.at ?? 0) : from ? line(toks[from - 1].at) : 0;
    put = `${at && text[at - 1] !== '\n' ? '\n' : ''}VAR\n  ${name} : ${type};\nEND_VAR\n${text.slice(at).startsWith('\n') ? '' : '\n'}`;
  }
  return { text: text.slice(0, at) + put + text.slice(at), caret: caret >= at ? caret + put.length : caret, name };
}

/** The first place a statement may stand: after the last END_VAR of the piece the caret is in. */
export function bodyFrom(text: string, caret: number): number {
  let floor = 0;
  let open = false;
  for (const k of tokens(text)) {
    const w = k.s.toLowerCase();
    if (k.k !== 'id') continue;
    if (/^var(_input|_output)?$/.test(w) || /^function(_block)?$/.test(w)) open = true;
    else if (w === 'end_var') {
      if (k.at + 7 > caret || open) floor = k.at + 7;
      open = false;
      if (k.at > caret) break;
    }
  }
  return floor;
}
