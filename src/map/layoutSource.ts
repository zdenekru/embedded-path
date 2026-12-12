/**
 * Dev mode's map editor, server side: write an edited map layout back into the source of
 * src/map/hexes.ts, changing only positions (q, r, realm), opening lines (requires), side hexes'
 * slots and test diamonds' edges, and leaving every other character as it was.
 * Used by the dev server (vite.config.ts); never part of the game.
 */
import type { MapLayout } from './mapEdit';

export function applyLayoutToSource(src: string, layout: MapLayout): string {
  let out = src;
  for (const m of layout.main) {
    const [start, end] = objectSpan(out, m.id);
    let obj = out.slice(start, end);
    obj = setField(obj, 'q', String(m.q));
    obj = setField(obj, 'r', String(m.r));
    obj = setField(obj, 'requires', `[${m.requires.map((id) => `'${id}'`).join(', ')}]`);
    const hasRealm = /\brealm: '[^']*',\s*/.test(obj);
    if (m.realm === 'basic') obj = obj.replace(/\brealm: '[^']*',\s*/, '');
    else if (hasRealm) obj = obj.replace(/\brealm: '[^']*'/, `realm: '${m.realm}'`);
    else obj = obj.replace(/(\bcode: '[^']*',)(\s*)/, `$1 realm: '${m.realm}',$2`);
    out = out.slice(0, start) + obj + out.slice(end);
  }
  const sides = block(out, 'const SIDES');
  const quizzes = block(out, 'const QUIZZES');
  let sidesText = out.slice(...sides);
  let quizText = out.slice(...quizzes);
  for (const o of layout.offshoots) {
    if (o.slot !== undefined) {
      const re = new RegExp(`(\\['[^']*', )-?\\d+(, '${escape(o.id)}',)`);
      if (!re.test(sidesText)) throw new Error(`side hex ${o.id} not found in SIDES`);
      sidesText = sidesText.replace(re, `$1${o.slot}$2`);
    } else if (o.edge !== undefined) {
      const parent = o.id.replace(/-test$/, '');
      const re = new RegExp(`(\\['${escape(parent)}', )-?\\d+(\\])`);
      if (!re.test(quizText)) throw new Error(`test diamond of ${parent} not found in QUIZZES`);
      quizText = quizText.replace(re, `$1${o.edge}$2`);
    }
  }
  // QUIZZES comes before SIDES in the file; splice the later one first.
  const parts = [
    { span: sides, text: sidesText },
    { span: quizzes, text: quizText },
  ].sort((a, b) => b.span[0] - a.span[0]);
  for (const p of parts) out = out.slice(0, p.span[0]) + p.text + out.slice(p.span[1]);
  return out;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replace the value of `name: …,` inside one object literal. */
function setField(obj: string, name: string, value: string): string {
  const re = name === 'requires' ? /\brequires: \[[^\]]*\]/ : new RegExp(`\\b${name}: -?\\d+`);
  if (!re.test(obj)) throw new Error(`field ${name} not found in ${obj.slice(0, 60)}…`);
  return obj.replace(re, `${name}: ${value}`);
}

/** Start and end of the object literal of the main hex with this id. */
function objectSpan(src: string, id: string): [number, number] {
  const at = src.indexOf(`id: '${id}'`);
  if (at < 0) throw new Error(`main hex ${id} not found`);
  const start = src.lastIndexOf('{', at);
  return [start, matchEnd(src, start, '{', '}')];
}

/** The array literal assigned in the statement starting with `head`. */
function block(src: string, head: string): [number, number] {
  const at = src.indexOf(head);
  if (at < 0) throw new Error(`${head} not found`);
  const start = src.indexOf('= [', at) + 2;
  return [start, matchEnd(src, start, '[', ']')];
}

/** Index just past the bracket closing the one at `start`, skipping string literals. */
function matchEnd(src: string, start: number, open: string, close: string): number {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      i = src.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      i++;
      while (i < src.length && src[i] !== c) i += src[i] === '\\' ? 2 : 1;
      continue;
    }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return i + 1;
  }
  throw new Error('unbalanced brackets');
}
