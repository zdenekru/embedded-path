/**
 * The Code window: the laptop at the other end of the USB-C cable. A text field over its own coloured
 * copy, two languages, Upload and RESET. Without the cable it is locked.
 */

import { t } from '../i18n';
import { loadProgram, saveProgram } from '../plc/save';
import { iconButton } from '../ui/chrome';
import { h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playClick } from '../ui/sound';
import { LANG_NAMES, codeColours, compileCode, type CodeMistake } from './code';
import type { McuDesk } from './desk';
import { isOn, type CodeLang } from './uno';
import { WORDS, type CodeWord, type McuSetup } from './words';

export interface CodeHost {
  /** Programs are kept under this name (a level's id, or the sandbox). */
  id: string;
  setup: McuSetup;
  desk(): McuDesk | null;
  /** The board's program changed: look at the circuit again. */
  changed(): void;
  /** Plug the cable in or pull it out. */
  plug(): void;
  toast(text: string): void;
}

export interface CodeWindow {
  /** Goes into the panel's head. */
  tools: HTMLElement;
  el: HTMLElement;
  /** Show what the board does now: the running line, the status, the lock. */
  paint(): void;
  focus(): void;
  destroy(): void;
}

const LANGS: CodeLang[] = ['cpp', 'py'];
const LANG_KEY = 'mcu/lang';
const textKey = (id: string, lang: CodeLang): string => `mcu/${id}/${lang}`;

/** Keep a program as if it had been typed in this window (a sandbox project from a file). */
export function keepProgram(id: string, lang: CodeLang, text: string): void {
  saveProgram(textKey(id, lang), text);
  saveProgram(LANG_KEY, lang);
}

export function codeWindow(host: CodeHost): CodeWindow {
  let lang: CodeLang = loadProgram(LANG_KEY) === 'py' ? 'py' : 'cpp';
  const stored = (l: CodeLang): string => loadProgram(textKey(host.id, l)) ?? host.setup.start[l];
  let text = stored(lang);
  let error: CodeMistake | null = null;
  let timer = 0;

  const field = h('textarea', { class: 'st-field', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off' }) as HTMLTextAreaElement;
  const colour = h('pre', { class: 'st-colour', 'aria-hidden': 'true' });
  const gutter = h('div', { class: 'st-gutter', 'aria-hidden': 'true' });
  const scroll = h('div', { class: 'code-scroll' }, h('div', { class: 'st-page' }, gutter, h('div', { class: 'st-code' }, colour, field)));

  const langSeg = h('div', { class: 'seg code-langs', role: 'radiogroup', 'aria-label': t('Language', 'Jazyk') }, ...LANGS.map((l) => {
    const b = h('button', { class: 'seg-btn', type: 'button', role: 'radio', 'data-lang': l }, LANG_NAMES[l]);
    b.addEventListener('click', () => setLang(l));
    return b;
  }));
  const firstBtn = iconButton(ICONS.reset, t('Bring back the program this started with', 'Vrátit program, který tu byl na začátku'), () => {
    if (text === host.setup.start[lang]) return;
    write(host.setup.start[lang], 0, text.length);
    host.toast(t('The first program is back. Ctrl+Z returns yours.', 'Původní program je zpátky. Ctrl+Z vrátí tvůj.'));
  }, { text: t('First program', 'Původní program'), cls: 'small' });
  const uploadBtn = iconButton(ICONS.play, t('Send the program into the board (Ctrl+Enter)', 'Poslat program do desky (Ctrl+Enter)'), () => upload(), { text: t('Upload', 'Nahrát'), cls: 'primary code-upload' });
  const resetBtn = iconButton(ICONS.power, t('Start the board’s program again from its first line', 'Spustit program desky znovu od prvního řádku'), () => {
    host.desk()?.start();
    playClick();
    host.changed();
  }, { text: 'RESET', cls: 'small' });
  const status = h('div', { class: 'code-status', role: 'status', 'aria-live': 'polite' });
  const palette = h('div', { class: 'code-words', role: 'toolbar', 'aria-label': t('Words of the language', 'Slova jazyka') });

  const lockText = h('p', {});
  const lockBtn = h('button', { class: 'btn primary', type: 'button' }, t('Plug in USB-C', 'Zapojit USB-C'));
  lockBtn.addEventListener('click', () => host.plug());
  const lock = h('div', { class: 'code-lock' }, h('h3', {}, t('The laptop is not connected', 'Počítač není připojený')), lockText, lockBtn);
  const work = h('div', { class: 'code-work' }, h('div', { class: 'code-bar' }, uploadBtn, resetBtn, status), palette, scroll);
  const el = h('div', { class: 'code-body' }, work, lock);

  /* ---- text ---- */

  function render(): void {
    const parts = codeColours(lang, text);
    colour.innerHTML = parts.map((x) => `<div class="st-line"><span class="st-row">${x}</span></div>`).join('');
    if (gutter.childElementCount !== parts.length) gutter.innerHTML = parts.map((_, i) => `<span>${i + 1}</span>`).join('');
    marks();
  }
  function marks(): void {
    const rows = colour.querySelectorAll('.st-row');
    [...gutter.children].forEach((num, i) => {
      num.classList.toggle('bad', error?.line === i + 1);
      rows[i]?.classList.toggle('bad', error?.line === i + 1);
    });
  }
  function typed(): void {
    text = field.value;
    error = null;
    render();
    // Typing is left alone for a moment before mistakes are pointed out.
    window.clearTimeout(timer);
    timer = window.setTimeout(check, 700);
    paint();
  }
  function check(): void {
    window.clearTimeout(timer);
    timer = 0;
    saveProgram(textKey(host.id, lang), text === host.setup.start[lang] ? '' : text);
    error = compileCode(lang, text).error;
    marks();
    paint();
  }
  function setLang(l: CodeLang): void {
    if (l === lang) return;
    check();
    lang = l;
    saveProgram(LANG_KEY, l);
    show();
    playClick();
  }
  /** Put this window's language and its program on screen. */
  function show(): void {
    text = stored(lang);
    field.value = text;
    field.setSelectionRange(text.length, text.length);
    field.setAttribute('aria-label', t(`Program in ${LANG_NAMES[lang]}`, `Program v jazyce ${LANG_NAMES[lang]}`));
    for (const b of langSeg.children) b.setAttribute('aria-checked', String(b.getAttribute('data-lang') === lang));
    fillPalette();
    render();
    check();
  }

  /** Replace a stretch of the text; the browser's own undo still knows about it when the field has the focus. */
  function write(x: string, from = field.selectionStart, to = field.selectionEnd, caret = x.length): void {
    field.setSelectionRange(from, to);
    const own = document.activeElement === field && document.execCommand('insertText', false, x);
    if (!own) field.setRangeText(x, from, to, 'end');
    field.setSelectionRange(from + caret, from + caret);
    typed();
  }
  const step = (): string => (lang === 'py' ? '    ' : '  ');

  field.addEventListener('input', typed);
  field.addEventListener('beforeinput', (ev) => {
    const e = ev as InputEvent;
    if (e.isComposing) return;
    const a = field.selectionStart;
    const line = text.slice(text.lastIndexOf('\n', a - 1) + 1, a);
    if (e.inputType === 'insertLineBreak') {
      e.preventDefault();
      const deeper = /[{:]\s*((\/\/|#).*)?$/.test(line);
      write(`\n${line.match(/^\s*/)![0]}${deeper ? step() : ''}`);
    } else if (e.inputType === 'insertText' && e.data === '}' && lang === 'cpp' && /^\s{2,}$/.test(line) && a === field.selectionEnd) {
      e.preventDefault();
      write('}', a - 2, a);
    }
  });
  let leave = false;
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      upload();
    } else if (e.key === 'Tab' && !e.shiftKey && !leave && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      write(step());
    }
    // Escape, then Tab, leaves the field: the keyboard is not caught in it.
    leave = e.key === 'Escape';
  });

  /* ---- palette ---- */

  function insertWord(w: CodeWord): void {
    const info = WORDS[lang][w];
    let caret = field.selectionStart;
    let body = info.text;
    if (!info.inline) {
      // A line of its own: in the empty line the caret is on, or under the line it is in.
      const from = text.lastIndexOf('\n', caret - 1) + 1;
      const end = text.indexOf('\n', caret);
      const to = end < 0 ? text.length : end;
      const line = text.slice(from, to);
      const pad = line.match(/^\s*/)![0] + (line.trim() && /[{:]\s*((\/\/|#).*)?$/.test(line) ? step() : '');
      body = body.split('\n').map((l, i) => (i ? pad + l : l)).join('\n');
      if (line.trim()) {
        caret = to;
        body = `\n${pad}${body}`;
      }
    }
    write(body.replace('|', ''), caret, info.inline ? field.selectionEnd : caret, body.indexOf('|'));
  }
  function fillPalette(): void {
    palette.replaceChildren(...host.setup.words.map((w) => {
      const { label, what } = WORDS[lang][w];
      const b = h('button', { class: 'code-word', type: 'button', title: what, 'data-word': w }, h('b', {}, label), h('small', {}, what));
      // The caret stays where it is; a finger does not open the keyboard.
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', (e) => {
        if ((e as PointerEvent).pointerType === 'mouse') field.focus();
        insertWord(w);
        playClick();
      });
      return b;
    }));
  }

  /* ---- the board ---- */

  function upload(): void {
    check();
    const desk = host.desk();
    if (!desk) return;
    if (!isOn(desk.board.mode)) {
      host.toast(t('The board has no power: nothing to send the program to.', 'Deska nemá napájení: není kam program poslat.'));
      return;
    }
    playClick();
    const mistake = desk.upload(lang, text);
    if (mistake) {
      error = mistake;
      marks();
      const row = gutter.children[mistake.line - 1];
      row?.scrollIntoView({ block: 'nearest' });
      paint();
      return;
    }
    host.changed();
  }

  let ran = -1;
  function paint(): void {
    const desk = host.desk();
    const board = desk?.board;
    const locked = !board?.usb;
    lock.hidden = !locked;
    work.hidden = locked;
    langSeg.hidden = firstBtn.hidden = locked;
    if (locked) {
      const next = board?.flash
        ? t('The program stays in the board and runs whenever the board has power. To change it, plug the cable in.', 'Program zůstává v desce a běží, kdykoli má deska napájení. Když ho chceš změnit, zapoj kabel.')
        : t('The program is written here, on the laptop, and goes into the board through the USB-C cable.', 'Program se píše tady, na počítači, a do desky se dostane kabelem USB-C.');
      if (lockText.textContent !== next) lockText.textContent = next;
      return;
    }
    const m = desk!.machine;
    const same = board.flash?.lang === lang && board.flash.text === text;
    const line = same && m && !error ? (m.crash?.line ?? (m.running ? m.line : 0)) : 0;
    if (line !== ran || (line > 0 && !gutter.children[line - 1]?.classList.contains('ran'))) {
      ran = line;
      [...gutter.children].forEach((x, i) => x.classList.toggle('ran', i + 1 === line));
    }
    const [cls, say] = error
      ? ['bad', t(`Line ${error.line}: ${error.msg}`, `Řádek ${error.line}: ${error.msg}`)]
      : !same
        ? ['', board.flash ? t('Changed. The board still has the program from before: press Upload.', 'Změněno. V desce je pořád předchozí program: stiskni Nahrát.') : t('Not in the board yet: press Upload.', 'Ještě není v desce: stiskni Nahrát.')]
        : m?.crash
          ? ['bad', t(`Stopped on line ${m.crash.line}: ${m.crash.msg}`, `Zastaveno na řádku ${m.crash.line}: ${m.crash.msg}`)]
          : m?.ended
            ? ['', t('The program has come to its end.', 'Program došel na konec.')]
            : m
              ? ['good', t('Running in the board. The green number is the line it is on.', 'Běží v desce. Zelené číslo je řádek, na kterém právě je.')]
              : ['', t('In the board, but the board has no power.', 'Je v desce, ale deska nemá napájení.')];
    if (status.textContent !== say) status.textContent = say;
    status.className = `code-status ${cls}`;
    resetBtn.disabled = !board.flash;
  }
  show();

  return {
    tools: h('div', { class: 'code-tools' }, langSeg, firstBtn),
    el,
    paint,
    focus: () => field.focus({ preventScroll: true }),
    destroy() {
      // Leaving right after the last key: keep it.
      if (timer) check();
      window.clearTimeout(timer);
    },
  };
}
