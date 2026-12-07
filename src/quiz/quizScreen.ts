import { track } from '../analytics';
import type { Screen } from '../challenge/challengeScreen';
import { DEV_MODE } from '../devMode';
import { HEXES, type HexDef } from '../map/hexes';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { iconButton, modal, topbar } from '../ui/chrome';
import { linkPartNumbers } from '../ui/datasheet';
import { playChime } from '../ui/sound';
import { fragment, h } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { QUIZ_BANKS } from './banks';
import { drawQuiz, isRight, nice, type Question } from './quiz';

export interface QuizNav {
  toMenu(): void;
  toMap(justMastered?: string): void;
}

/**
 * A test diamond: a few questions on the parent hex's theme, fresh numbers every try.
 * Every answer must be right to master it; otherwise the player sees what was wrong and tries again.
 */
export function quizScreen(hex: HexDef, nav: QuizNav): Screen {
  const parent = HEXES.find((x) => x.id === hex.parent)!;
  const bank = QUIZ_BANKS[parent.id];

  const list = h('ol', { class: 'quiz-list' });
  const status = h('div', { class: 'quiz-status', role: 'status', 'aria-live': 'polite' });
  const checkBtn = h('button', { class: 'btn primary', type: 'button' }, 'Check answers');
  const retryBtn = h('button', { class: 'btn', type: 'button', hidden: true }, 'New questions');

  let questions: { id: string; q: Question }[] = [];
  let answers: (number | string | null)[] = [];
  let checked = false;

  function newTry(): void {
    questions = drawQuiz(bank);
    answers = questions.map(() => null);
    checked = false;
    render();
    track(`quiz-start/${hex.id}`);
  }

  function render(): void {
    list.replaceChildren(...questions.map(({ q }, i) => questionCard(q, i)));
    const answered = answers.filter((a) => a !== null && a !== '').length;
    checkBtn.hidden = checked;
    retryBtn.hidden = !checked;
    checkBtn.disabled = answered < questions.length;
    if (!checked) {
      status.className = 'quiz-status';
      status.textContent = `${answered} of ${questions.length} answered. Every answer must be right to win the diamond.`;
    }
  }

  function questionCard(q: Question, i: number): HTMLElement {
    const right = checked && isRight(q, answers[i]);
    const card = h('li', { class: `card quiz-q${checked ? (right ? ' right' : ' wrong') : ''}` });
    card.append(
      h('div', { class: 'card-kicker' }, `Question ${i + 1} of ${questions.length}${q.kind === 'number' ? ' · calculate' : ''}`),
      linkPartNumbers(h('p', { class: 'quiz-prompt' }, q.prompt)),
    );
    if (q.kind === 'choice') {
      const opts = h('div', { class: 'quiz-options', role: 'radiogroup' });
      q.options.forEach((text, k) => {
        const chosen = answers[i] === k;
        const cls = ['quiz-option', chosen && 'chosen', checked && k === q.answer && 'correct', checked && chosen && k !== q.answer && 'incorrect'].filter(Boolean).join(' ');
        const b = h('button', { class: cls, type: 'button', role: 'radio', 'aria-checked': String(chosen), disabled: checked }, text);
        b.addEventListener('click', () => {
          answers[i] = k;
          render();
        });
        opts.append(b);
      });
      card.append(opts);
    } else {
      const input = h('input', {
        class: 'quiz-input',
        type: 'text',
        inputmode: 'decimal',
        autocomplete: 'off',
        'aria-label': `Answer in ${q.unit}`,
        value: (answers[i] as string | null) ?? '',
        disabled: checked,
      });
      input.addEventListener('input', () => {
        answers[i] = input.value;
        const answered = answers.filter((a) => a !== null && a !== '').length;
        checkBtn.disabled = answered < questions.length;
        status.textContent = `${answered} of ${questions.length} answered. Every answer must be right to win the diamond.`;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !checkBtn.disabled && !checked) check();
      });
      card.append(h('label', { class: 'quiz-number' }, input, h('span', { class: 'quiz-unit' }, q.unit)));
    }
    if (checked) {
      const answerText = q.kind === 'choice' ? q.options[q.answer] : `${nice(q.answer)} ${q.unit}`;
      card.append(
        h(
          'div',
          { class: `quiz-feedback ${right ? 'good' : 'bad'}` },
          fragment(right ? ICONS.check : ICONS.close),
          h('span', {}, right ? q.explain : `The answer: ${answerText}. ${q.explain}`),
        ),
      );
    }
    return card;
  }

  function check(): void {
    checked = true;
    const score = questions.filter(({ q }, i) => isRight(q, answers[i])).length;
    render();
    const all = score === questions.length;
    status.className = `quiz-status ${all ? 'good' : 'bad'}`;
    status.textContent = all ? `${score} of ${score}: all right!` : `${score} of ${questions.length} right. You need all of them: look at the explanations, then try new questions.`;
    track(`quiz-${all ? 'pass' : 'fail'}/${hex.id}`);
    if (all) win();
  }

  function win(): void {
    const first = !store.isMastered(hex.id);
    store.master(hex.id);
    playChime();
    window.setTimeout(() => {
      modal(
        [h('div', { class: 'modal-kicker' }, first ? 'Diamond won' : 'Test passed'), h('h2', {}, `${parent.title}: ${hex.code}`), h('p', {}, `Every answer right. You know your way around ${parent.title}.`)],
        [
          { label: 'Keep looking', onClick: () => undefined },
          { label: 'Back to the map', primary: true, onClick: () => nav.toMap() },
        ],
      );
    }, 600);
  }

  checkBtn.addEventListener('click', check);
  retryBtn.addEventListener('click', () => {
    newTry();
    el.querySelector('.quiz-body')?.scrollTo({ top: 0 });
  });

  /** Dev mode: take this test again as if never passed; the rest of the game stays. */
  const devRestart = {
    title: 'Dev mode: take this test again as if never passed (the rest of the game stays)',
    run: (): void => {
      store.forget(hex.id);
      status.className = 'quiz-status';
      status.textContent = '';
      newTry();
    },
  };
  const mapBtn = iconButton(ICONS.map, 'Back to the map', () => nav.toMap(), { text: 'Map' });
  const extra = [mapBtn, calculatorButton()];
  // Dev mode only: pass the test without answering.
  if (DEV_MODE) extra.unshift(iconButton(ICONS.check, 'Dev mode: pass this test', () => win(), { text: 'Dev: finish', cls: 'dev' }));

  const el = h(
    'div',
    { class: 'screen quiz-screen' },
    topbar({ crumbs: [`${parent.code} · ${parent.title}`, `${hex.code} · Test`], onHome: nav.toMenu, extra, devRestart }),
    h(
      'main',
      { class: 'quiz-body' },
      h(
        'div',
        { class: 'quiz-head' },
        h('div', { class: 'card-kicker' }, `Test diamond · ${hex.code}`),
        h('h1', {}, `${parent.title}: the test`),
        h('p', { class: 'muted' }, `${bank.ask} questions, drawn from ${bank.questions.length}; the numbers change every try. Use the calculator (top bar) if you like. Numbers: a dot or a comma for decimals; rounding to 3 digits is fine.`),
      ),
      list,
      h('div', { class: 'quiz-actions' }, status, checkBtn, retryBtn),
    ),
  );

  newTry();
  return { el, destroy: () => undefined };
}
