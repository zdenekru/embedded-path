import { trackOnce } from '../analytics';
import { CalcError, evaluate, formatResult } from '../calc/expr';
import { t } from '../i18n';
import { fragment, h } from './dom';
import { ICONS } from './icons';

/**
 * The pocket calculator: a floating panel that opens in the middle of the screen,
 * can be dragged around by its body and closed with its ×.
 * One instance for the whole game, so its contents survive moving between challenges.
 */

const KEYS = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '='] as const;
type Key = (typeof KEYS)[number];

/** Keyboard keys the calculator understands. */
const KEYBOARD: Record<string, Key> = {
  '/': '÷',
  '*': '×',
  x: '×',
  '-': '−',
  '+': '+',
  '(': '(',
  ')': ')',
  '.': '.',
  ',': '.',
  Enter: '=',
  '=': '=',
  Backspace: '⌫',
  Delete: 'C',
  c: 'C',
  C: 'C',
};
for (let d = 0; d <= 9; d++) KEYBOARD[String(d)] = String(d) as Key;

const OPERATORS = new Set(['÷', '×', '−', '+']);

class Calculator {
  readonly el: HTMLElement;
  private readonly line: HTMLElement;
  private readonly big: HTMLElement;
  private input = '';
  /** The finished calculation shown above the result, after "=". */
  private done: { expr: string; result: string } | null = null;
  private error = false;
  private readonly listeners = new Set<(open: boolean) => void>();
  private pos = { x: 0, y: 0 };

  constructor() {
    this.line = h('div', { class: 'calc-line' });
    this.big = h('div', { class: 'calc-big', 'aria-live': 'polite' });
    const close = h('button', { class: 'calc-close', type: 'button', title: t('Close the calculator', 'Zavřít kalkulačku'), 'aria-label': t('Close the calculator', 'Zavřít kalkulačku') });
    close.append(fragment(ICONS.close));
    close.addEventListener('click', () => this.close());

    const keys = h('div', { class: 'calc-keys' });
    for (const k of KEYS) {
      const kind = k === '=' ? 'eq' : k === 'C' || k === '⌫' ? 'fn' : OPERATORS.has(k) || k === '(' || k === ')' ? 'op' : 'num';
      const b = h('button', { class: `calc-key ${kind}`, type: 'button', 'data-key': k, 'aria-label': keyName(k) }, k);
      b.addEventListener('click', () => this.press(k));
      keys.append(b);
    }

    this.el = h(
      'div',
      { class: 'calculator', role: 'dialog', 'aria-label': t('Calculator', 'Kalkulačka'), tabindex: -1, hidden: true },
      h('div', { class: 'calc-head' }, h('span', { class: 'calc-brand' }, 'EP-1'), h('span', { class: 'calc-model' }, t('pocket calculator', 'kapesní kalkulačka')), close),
      h('div', { class: 'calc-lcd' }, this.line, this.big),
      keys,
    );
    this.el.addEventListener('keydown', this.onKey);
    this.el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('resize', () => this.place(this.pos.x, this.pos.y));
    this.paint();
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  onChange(fn: (open: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  open(): void {
    if (!this.el.isConnected) document.body.append(this.el);
    this.el.hidden = false;
    // Always opens in the middle of the screen.
    const r = this.el.getBoundingClientRect();
    this.place((window.innerWidth - r.width) / 2, (window.innerHeight - r.height) / 2);
    this.el.focus({ preventScroll: true });
    trackOnce('calculator');
    this.listeners.forEach((fn) => fn(true));
  }

  close(): void {
    this.el.hidden = true;
    this.listeners.forEach((fn) => fn(false));
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  press(k: Key): void {
    if (k === 'C') {
      this.input = '';
      this.done = null;
      this.error = false;
    } else if (k === '⌫') {
      if (this.done || this.error) {
        this.done = null;
        this.error = false;
        this.input = '';
      } else this.input = this.input.slice(0, -1);
    } else if (k === '=') {
      if (!this.input) return;
      try {
        const result = formatResult(evaluate(this.input));
        this.done = { expr: this.input, result };
        this.error = false;
      } catch (e) {
        if (!(e instanceof CalcError)) throw e;
        this.error = true;
      }
    } else {
      if (this.error) {
        this.error = false;
        this.input = '';
      }
      if (this.done) {
        // An operator carries the result on; anything else starts a new calculation.
        this.input = OPERATORS.has(k) ? this.done.result.replace('-', '−') : '';
        this.done = null;
      }
      if (this.input.length < 64) this.input += k;
    }
    this.paint();
  }

  private paint(): void {
    if (this.error) {
      this.line.textContent = this.input;
      this.big.textContent = t('Error', 'Chyba');
    } else if (this.done) {
      this.line.textContent = `${this.done.expr} =`;
      this.big.textContent = this.done.result;
    } else {
      this.line.textContent = '';
      this.big.textContent = this.input || '0';
    }
    this.big.classList.toggle('error', this.error);
    // Long input shows its end, like a real display.
    this.big.scrollLeft = this.big.scrollWidth;
  }

  private place(x: number, y: number): void {
    const r = this.el.getBoundingClientRect();
    const maxX = Math.max(0, window.innerWidth - r.width);
    const maxY = Math.max(0, window.innerHeight - r.height);
    this.pos = { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(0, y), maxY) };
    this.el.style.transform = `translate(${Math.round(this.pos.x)}px, ${Math.round(this.pos.y)}px)`;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.close();
      return;
    }
    const k = KEYBOARD[e.key];
    // Enter and Space on a focused key button are clicks, not typing.
    if (!k || ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest('button'))) {
      if (e.key === 'Backspace' || e.key === 'Delete') e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation(); // keep Delete/Backspace from removing the selected part
    this.press(k);
    const btn = this.el.querySelector<HTMLElement>(`[data-key="${k}"]`);
    btn?.classList.add('pressed');
    window.setTimeout(() => btn?.classList.remove('pressed'), 110);
  };

  /** Drag the calculator by any part that is not a button. */
  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    e.preventDefault();
    this.el.focus({ preventScroll: true });
    const start = { x: e.clientX - this.pos.x, y: e.clientY - this.pos.y };
    this.el.setPointerCapture(e.pointerId);
    this.el.classList.add('dragging');
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId === e.pointerId) this.place(ev.clientX - start.x, ev.clientY - start.y);
    };
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      this.el.classList.remove('dragging');
      this.el.removeEventListener('pointermove', move);
      this.el.removeEventListener('pointerup', up);
      this.el.removeEventListener('pointercancel', up);
    };
    this.el.addEventListener('pointermove', move);
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
  };
}

function keyName(k: Key): string {
  return {
    C: t('Clear', 'Vymazat'),
    '⌫': t('Delete last', 'Smazat poslední'),
    '÷': t('Divide', 'Děleno'),
    '×': t('Multiply', 'Krát'),
    '−': t('Minus', 'Minus'),
    '+': t('Plus', 'Plus'),
    '=': t('Equals', 'Rovná se'),
    '.': t('Decimal point', 'Desetinná tečka'),
    '(': t('Open bracket', 'Levá závorka'),
    ')': t('Close bracket', 'Pravá závorka'),
  }[k as string] ?? k;
}

let instance: Calculator | null = null;
const calculator = (): Calculator => (instance ??= new Calculator());

/** Top-bar button that shows and hides the calculator. */
export function calculatorButton(): HTMLButtonElement {
  const b = h('button', { class: 'btn icon', type: 'button', title: t('Calculator', 'Kalkulačka'), 'aria-label': t('Calculator', 'Kalkulačka') });
  b.append(fragment(ICONS.calculator));
  const paint = (open: boolean): void => {
    b.setAttribute('aria-pressed', String(open));
    b.classList.toggle('active', open);
  };
  paint(calculator().isOpen);
  const off = calculator().onChange((open) => {
    // A button whose screen is gone stops listening.
    if (b.isConnected) paint(open);
    else off();
  });
  b.addEventListener('click', () => calculator().toggle());
  return b;
}
