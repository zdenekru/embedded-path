/**
 * The Structured Text half of the PLC screen: a text field over its own coloured copy, with line
 * numbers, the value of every line while the PLC runs, a palette that writes whole constructs
 * (and declares what they need), and chips for terminals and variables, so a phone can do it too.
 */

import { t } from '../i18n';
import { iconButton } from '../ui/chrome';
import { h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playClick } from '../ui/sound';
import type { EditorHost, ProgramEditor } from './editor';
import { WORDS, compile, show, tokens, type StErr, type StProgram, type Word } from './st';
import { bodyFrom, colours, declare } from './stText';

interface WordInfo {
  label: string;
  what: string;
  /** Written into the running line, at the caret. */
  inline?: string;
  /** A statement of its own. `|`: where the caret goes, `$`: the name that was declared. */
  block?: string;
  /** Declared under VAR: [first letters of the name, type]. */
  declare?: [string, string];
  /** Goes to the very top. */
  top?: string;
}

const INFO: Record<Word, WordInfo> = {
  assign: { label: ':=', what: t('writes the value on the right into the name on the left', 'zapíše hodnotu zprava do jména vlevo'), block: '| := ;' },
  not: { label: 'NOT', what: t('the opposite', 'opak'), inline: 'NOT |' },
  and: { label: 'AND', what: t('both', 'obojí zároveň'), inline: ' AND |' },
  or: { label: 'OR', what: t('at least one', 'aspoň jedno'), inline: ' OR |' },
  xor: { label: 'XOR', what: t('exactly one of the two', 'právě jedno ze dvou'), inline: ' XOR |' },
  if: { label: 'IF … THEN', what: t('does the lines inside only when it is so', 'řádky uvnitř provede, jen když to platí'), block: 'IF | THEN\n  \nEND_IF;' }, // i18n-ignore (program text)
  elsif: { label: 'ELSIF … ELSE', what: t('otherwise if…, and otherwise', 'jinak když…, a jinak'), block: 'IF | THEN\n  \nELSIF  THEN\n  \nELSE\n  \nEND_IF;' },
  var: { label: 'VAR … BOOL', what: t('a variable of your own: TRUE or FALSE', 'vlastní proměnná: TRUE, nebo FALSE'), declare: ['flag', 'BOOL'], inline: '$|' },
  r_trig: { label: 'R_TRIG', what: t('Q for one scan as CLK goes on', 'Q na jeden cyklus, když se CLK zapne'), declare: ['press', 'R_TRIG'], block: '$(CLK := |);' },
  f_trig: { label: 'F_TRIG', what: t('Q for one scan as CLK goes off', 'Q na jeden cyklus, když se CLK vypne'), declare: ['release', 'F_TRIG'], block: '$(CLK := |);' },
  int: { label: 'INT', what: t('a variable for whole numbers', 'proměnná na celá čísla'), declare: ['n', 'INT'], inline: '$|' },
  math: { label: '+ − * /', what: t('sums; whole numbers divide without the rest', 'výpočty; celá čísla dělí beze zbytku'), inline: ' + |' },
  cmp: { label: '= <> < >', what: t('compares two values: TRUE or FALSE', 'porovná dvě hodnoty: TRUE, nebo FALSE'), inline: ' >= |' },
  ton: { label: 'TON', what: t('Q once IN has been on for PT', 'Q, jakmile je IN zapnuté po dobu PT'), declare: ['T', 'TON'], block: '$(IN := |, PT := T#3s);' }, // i18n-ignore (program text)
  tof: { label: 'TOF', what: t('Q stays for PT after IN goes off', 'Q zůstane ještě PT po vypnutí IN'), declare: ['T', 'TOF'], block: '$(IN := |, PT := T#3s);' }, // i18n-ignore (program text)
  tp: { label: 'TP', what: t('one pulse, exactly PT long', 'jeden impulz, dlouhý přesně PT'), declare: ['T', 'TP'], block: '$(IN := |, PT := T#3s);' }, // i18n-ignore (program text)
  case: { label: 'CASE … OF', what: t('picks what to do by a number: steps', 'podle čísla vybere, co dělat: kroky'), block: 'CASE | OF\n  0:\n    \n  1:\n    \nEND_CASE;' }, // i18n-ignore (program text)
  ctu: { label: 'CTU', what: t('counts up to PV; R resets', 'počítá nahoru do PV; R nuluje'), declare: ['C', 'CTU'], block: '$(CU := |, R := FALSE, PV := 5);' },
  ctud: { label: 'CTUD', what: t('counts up (CU) and down (CD)', 'počítá nahoru (CU) i dolů (CD)'), declare: ['C', 'CTUD'], block: '$(CU := |, CD := FALSE, R := FALSE, PV := 4);' },
  mod: { label: 'MOD', what: t('what is left after dividing', 'zbytek po dělení'), inline: ' MOD |' },
  time: { label: 'TIME', what: t('a variable for a time: T#2s, T#500ms', 'proměnná na čas: T#2s, T#500ms'), declare: ['span', 'TIME'], inline: '$|' },
  real: { label: 'REAL', what: t('a variable for decimal numbers: 2.5', 'proměnná na desetinná čísla: 2.5'), declare: ['x', 'REAL'], inline: '$|' },
  ai: { label: 'AI1', what: t('the analog input: 0.0 to 10.0 volts', 'analogový vstup: 0.0 až 10.0 voltu'), inline: 'AI1|' },
  ao: { label: 'AO1', what: t('the analog output: 0.0 to 10.0 volts', 'analogový výstup: 0.0 až 10.0 voltu'), block: 'AO1 := |;' },
  limit: { label: 'LIMIT', what: t('keeps a value between lowest and highest', 'udrží hodnotu mezi nejnižší a nejvyšší'), inline: 'LIMIT(0.0, |, 10.0)' },
  minmax: { label: 'MIN, MAX', what: t('the smaller, the bigger of two', 'menší, větší ze dvou'), inline: 'MAX(|, )' },
  abs: { label: 'ABS', what: t('the size of a number, without its sign', 'velikost čísla bez znaménka'), inline: 'ABS(|)' },
  conv: { label: 'INT_TO_REAL', what: t('a whole number as a decimal one; REAL_TO_INT rounds back', 'z celého čísla desetinné; REAL_TO_INT zaokrouhlí zpátky'), inline: 'INT_TO_REAL(|)' },
  array: { label: 'ARRAY', what: t('many values under one name: a[1], a[2]…', 'mnoho hodnot pod jedním jménem: a[1], a[2]…'), declare: ['a', 'ARRAY[1..10] OF REAL'], inline: '$[|]' }, // i18n-ignore (program text)
  for: { label: 'FOR … DO', what: t('repeats the lines, counting', 'opakuje řádky a počítá při tom'), block: 'FOR | := 1 TO 10 DO\n  \nEND_FOR;' }, // i18n-ignore (program text)
  while: { label: 'WHILE … DO', what: t('repeats as long as it is so, all in one scan', 'opakuje, dokud to platí, vše v jednom cyklu'), block: 'WHILE | DO\n  \nEND_WHILE;' },
  function_block: { label: 'FUNCTION_BLOCK', what: t('a block of your own, with a memory', 'vlastní blok, který má paměť'), top: 'FUNCTION_BLOCK MyBlock|\nVAR_INPUT\n  start : BOOL;\nEND_VAR\nVAR_OUTPUT\n  out : BOOL;\nEND_VAR\n\nout := start;\nEND_FUNCTION_BLOCK\n\n' }, // i18n-ignore (program text)
  function: { label: 'FUNCTION', what: t('a sum of your own, with a name', 'vlastní výpočet, který má jméno'), top: 'FUNCTION MyFunction| : REAL\nVAR_INPUT\n  x : REAL;\nEND_VAR\n\nMyFunction := x;\nEND_FUNCTION\n\n' },
};

export function stEditor(host: EditorHost): ProgramEditor {
  const { def, rig, syms, words, toast } = host;
  let text = host.text;
  let done: { text: string; prog: StProgram | null; error: StErr | null } | null = null;
  const built = (): { prog: StProgram | null; error: StErr | null } => {
    if (done?.text !== text) done = { text, ...compile(text, words, def.plant.net?.vars) };
    return done;
  };
  let undo: { text: string; caret: number }[] = [];
  let redo: typeof undo = [];
  let lastType = 0;
  let timer = 0;

  const field = h('textarea', { class: 'st-field', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': t('Program in Structured Text', 'Program ve strukturovaném textu') }) as HTMLTextAreaElement;
  const colour = h('pre', { class: 'st-colour', 'aria-hidden': 'true' });
  const gutter = h('div', { class: 'st-gutter', 'aria-hidden': 'true' });
  const page = h('div', { class: 'st-page' }, gutter, h('div', { class: 'st-code' }, colour, field));
  const stage = h('div', { class: 'plc-stage st-stage' }, h('div', { class: 'plc-scroll' }, page));
  const palette = h('div', { class: 'plc-palette st-palette', role: 'toolbar', 'aria-label': t('Words of the language', 'Slova jazyka') });
  const inspector = h('div', { class: 'plc-inspector st-names' });
  const undoBtn = iconButton(ICONS.undo, t('Undo (Ctrl+Z)', 'Zpět (Ctrl+Z)'), () => back(undo, redo), { cls: 'small' });

  /* ---- text ---- */

  function set(next: string, caret: number, typed = false): void {
    if (next === text) return;
    const now = performance.now();
    if (!typed || now - lastType > 700 || !undo.length) undo.push({ text, caret: field.selectionStart });
    if (undo.length > 200) undo = undo.slice(-200);
    lastType = typed ? now : 0;
    redo = [];
    put(next, caret);
    later();
  }
  function put(next: string, caret: number): void {
    text = next;
    if (field.value !== next) {
      field.value = next;
      field.setSelectionRange(caret, caret);
    }
    render();
  }
  function back(from: typeof undo, to: typeof undo): void {
    const x = from.pop();
    if (!x) return;
    to.push({ text, caret: field.selectionStart });
    lastType = 0;
    put(x.text, x.caret);
    apply();
  }
  /** Typing is left alone for a moment before the text goes to the PLC (and mistakes are pointed out). */
  function later(): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(apply, 450);
  }
  function apply(): void {
    window.clearTimeout(timer);
    timer = 0;
    host.changed();
    marks();
    names();
    host.paint();
    host.check();
  }

  let lines: { num: HTMLElement; live: HTMLElement; row: HTMLElement }[] = [];
  function render(): void {
    const parts = colours(text);
    colour.innerHTML = parts.map((x) => `<div class="st-line"><span class="st-row">${x}</span><i class="st-live"></i></div>`).join('');
    if (gutter.childElementCount !== parts.length) gutter.innerHTML = parts.map((_, i) => `<span>${i + 1}</span>`).join('');
    const rows = colour.querySelectorAll<HTMLElement>('.st-row');
    const lives = colour.querySelectorAll<HTMLElement>('.st-live');
    lines = [...gutter.children].map((num, i) => ({ num: num as HTMLElement, row: rows[i], live: lives[i] }));
    undoBtn.disabled = !undo.length;
    marks(true);
  }
  /** `typing`: only take marks away, do not scold someone in the middle of a word. */
  function marks(typing = false): void {
    const e = typing && timer ? null : built().error;
    lines.forEach((x, i) => {
      x.num.classList.toggle('bad', e?.line === i + 1);
      x.row.classList.toggle('bad', e?.line === i + 1);
    });
  }

  field.addEventListener('input', () => set(field.value, field.selectionStart, true));
  field.addEventListener('beforeinput', (ev) => {
    const e = ev as InputEvent;
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      if (e.inputType === 'historyUndo') back(undo, redo);
      else back(redo, undo);
    } else if (e.inputType === 'insertLineBreak' && !e.isComposing) {
      // The new line starts under the last one, one step further in after an opening word.
      e.preventDefault();
      const a = field.selectionStart;
      const line = text.slice(text.lastIndexOf('\n', a - 1) + 1, a);
      const deeper = /(\b(then|else|do|of|var|var_input|var_output)|^\s*[\d., ]+:)\s*$/i.test(line);
      insert(`\n${line.match(/^\s*/)![0]}${deeper ? '  ' : ''}`);
    }
  });
  let leave = false;
  field.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') {
      if (e.shiftKey) back(redo, undo);
      else back(undo, redo);
    } else if (mod && k === 'y') back(redo, undo);
    else if (e.key === 'Tab' && !e.shiftKey && !leave && !mod && !e.altKey) insert('  ');
    else {
      // Escape, then Tab, leaves the field: the keyboard is not caught in it.
      leave = e.key === 'Escape';
      return;
    }
    leave = false;
    e.preventDefault();
  });

  function insert(x: string, caret = x.length): void {
    const [a, b] = [field.selectionStart, field.selectionEnd];
    set(text.slice(0, a) + x + text.slice(b), a + caret);
  }

  /** A word from the palette: declared if it needs a name, then written where it can stand. */
  function write(w: Word): void {
    const x = INFO[w];
    const before = text;
    let next = text;
    let caret = field.selectionStart;
    let name = '';
    if (x.top) {
      const at = x.top.indexOf('|');
      set(x.top.replace('|', '') + text, at);
      return;
    }
    if (x.declare) ({ text: next, caret, name } = declare(next, caret, ...x.declare));
    const floor = bodyFrom(next, caret);
    let body = (x.block ?? x.inline!).replace(/\$/g, name);
    if (x.inline) {
      // A variable declared while the caret is still up in VAR: declaring it was all.
      if (caret < floor) {
        if (!x.declare) {
          caret = next.length;
          if (next && !next.endsWith('\n')) body = `\n${body.trimStart()}`;
        } else body = '|';
      } else if (/[\s(]$/.test(next.slice(0, caret)) || !caret) body = body.trimStart();
    } else {
      if (caret < floor) caret = next.length;
      const from = next.lastIndexOf('\n', caret - 1) + 1;
      const to = next.indexOf('\n', caret) < 0 ? next.length : next.indexOf('\n', caret);
      const line = next.slice(from, to);
      const pad = line.match(/^\s*/)![0];
      body = body.split('\n').map((l, i) => (i ? pad + l : l)).join('\n');
      if (line.trim()) {
        caret = to;
        body = `\n${pad}${body}`;
      }
    }
    const at = body.indexOf('|');
    next = next.slice(0, caret) + body.replace('|', '') + next.slice(caret);
    if (next !== before) set(next, caret + at);
  }

  /* ---- palette and names ---- */

  const fresh = def.fresh ?? [];
  const list = WORDS.filter((w) => words.has(w)).sort((a, b) => Number(fresh.includes(b)) - Number(fresh.includes(a)));
  // Buttons leave the caret in the text where it is. With a mouse the typing goes on there at once; a finger does not open the keyboard.
  const press = (b: HTMLElement, f: () => void): void => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => {
      f();
      playClick();
      if ((e as PointerEvent).pointerType === 'mouse') field.focus();
    });
  };
  for (const w of list) {
    const { label, what } = INFO[w];
    const b = h('button', { type: 'button', class: `plc-pal st-pal${fresh.includes(w) ? ' fresh' : ''}`, 'data-word': w, title: `${label}: ${what}` }, h('b', {}, label), ...(fresh.includes(w) ? [h('em', {}, t('new', 'nové'))] : []), h('small', {}, what));
    press(b, () => write(w));
    palette.append(b);
  }

  const chipRow = (xs: [string, string?][]): HTMLElement => h('div', { class: 'plc-chips' }, ...xs.map(([v, sub]) => {
    const b = h('button', { type: 'button', class: 'plc-chip', 'data-ins': v }, h('b', {}, v), ...(sub === undefined ? [] : [h('small', {}, sub)]));
    press(b, () => insert(v));
    return b;
  }));
  const signs = [':=', ';', '(', ')', ...(words.has('math') ? ['+', '-', '*', '/'] : []), ...(words.has('cmp') ? ['=', '<>', '<', '>', '<=', '>='] : []), 'TRUE', 'FALSE'];
  const terminals = Object.entries(syms).filter(([k]) => (k !== 'AI1' || words.has('ai')) && (k !== 'AO1' || words.has('ao')));
  const own = h('div', {});
  let values: { key: string; el: HTMLElement }[] = [];
  let shownVars = '';
  function names(): void {
    const { prog } = built();
    // While there is a mistake the last good list stays.
    if (!prog) return;
    const key = prog.vars.map((v) => `${v.name}:${v.type.k}`).join();
    if (key === shownVars) return;
    shownVars = key;
    values = [];
    own.replaceChildren(...(prog.vars.length ? [h('div', { class: 'cab-lbl' }, t('Your variables', 'Tvoje proměnné')), h('div', { class: 'st-vars' }, ...prog.vars.map((v) => {
      const val = h('small', {}, '');
      values.push({ key: v.key, el: val });
      const b = h('button', { type: 'button', class: 'plc-chip st-var' }, h('b', {}, v.name), val);
      const { type } = v;
      press(b, () => insert(type.k === 'FB' ? `${v.name}.${(Object.keys(type.fb.outs)[0] ?? '').toUpperCase()}` : type.k === 'ARRAY' ? `${v.name}[` : v.name));
      return b;
    }))] : []));
  }
  inspector.append(h('div', { class: 'cab-lbl' }, t('Terminals', 'Svorky')), chipRow(terminals), own, h('div', { class: 'cab-lbl' }, t('Signs', 'Znaky')), chipRow(signs.map((x) => [x])));

  return {
    side: [palette, inspector],
    sideTitle: t('Words', 'Slova'),
    label: t('Program in Structured Text', 'Program ve strukturovaném textu'),
    stage,
    undoBtn,
    program() {
      // Asked for in the middle of typing (RUN pressed at once): what is written counts.
      if (timer) apply();
      return built().prog;
    },
    text: () => (text.trim() ? text : ''),
    load(next) {
      set(next, next.length);
      apply();
    },
    clear() {
      if (!text.trim()) return;
      set('', 0);
      apply();
      toast(t('Program deleted. Undo brings it back.', 'Program smazán. Tlačítko Zpět ho vrátí.'));
    },
    start() {
      field.value = text;
      field.setSelectionRange(text.length, text.length);
      render();
      apply();
    },
    paint(run) {
      const st = rig.st!;
      const live = run && !timer && !built().error;
      const seen = st.seen;
      lines.forEach((x, i) => {
        const v = live ? seen.get(i + 1) : undefined;
        x.num.classList.toggle('ran', v !== undefined);
        const txt = v ? `  ${v}` : '';
        if (x.live.textContent !== txt) x.live.textContent = txt;
      });
      const { vars } = st.program;
      for (const x of values) {
        const v = vars.find((y) => y.key === x.key);
        const txt = v && run ? show(st.frame[x.key], v.type) : '';
        if (x.el.textContent !== txt) x.el.textContent = txt;
      }
    },
    hint() {
      if (timer) return null;
      const { prog, error } = built();
      if (error) return { level: 'warn', text: t(`Line ${error.line}: ${error.msg}`, `Řádek ${error.line}: ${error.msg}`) };
      if (prog && !tokens(text).some((k) => k.k !== 'note')) return { level: 'info', text: t('The program is empty. Write in the field, or tap a word in the list to have it written for you.', 'Program je prázdný. Piš do pole, nebo klepni na slovo v nabídce a napíše se samo.') };
      return null;
    },
    running: t('Running. Lines with a green number ran in this scan; what each came to stands behind it.', 'Běží. Řádky se zeleným číslem se v tomto cyklu provedly; za každým stojí, co vyšlo.'),
    key(e) {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return false;
      if (e.shiftKey) back(redo, undo);
      else back(undo, redo);
      return true;
    },
    destroy() {
      // Leaving right after the last key: keep it.
      if (!timer) return;
      window.clearTimeout(timer);
      timer = 0;
      host.changed();
    },
  };
}
