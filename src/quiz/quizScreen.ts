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
import { csPlural, t } from '../i18n';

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
  const checkBtn = h('button', { class: 'btn primary', type: 'button' }, t('Check answers', 'Zkontrolovat odpovědi'));
  const retryBtn = h('button', { class: 'btn', type: 'button', hidden: true }, t('New questions', 'Nové otázky'));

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
      status.textContent = answeredText(answered);
    }
  }

  function answeredText(answered: number): string {
    return t(`${answered} of ${questions.length} answered. Every answer must be right to win the diamond.`, `Zodpovězeno ${answered} z ${questions.length}. Aby byl diamant tvůj, musí být správně všechny odpovědi.`);
  }

  function questionCard(q: Question, i: number): HTMLElement {
    const right = checked && isRight(q, answers[i]);
    const card = h('li', { class: `card quiz-q${checked ? (right ? ' right' : ' wrong') : ''}` });
    card.append(
      h('div', { class: 'card-kicker' }, `${t(`Question ${i + 1} of ${questions.length}`, `Otázka ${i + 1} z ${questions.length}`)}${q.kind === 'number' ? t(' · calculate', ' · výpočet') : ''}`),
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
        'aria-label': t(`Answer in ${q.unit}`, `Odpověď v ${q.unit}`),
        value: (answers[i] as string | null) ?? '',
        disabled: checked,
      });
      input.addEventListener('input', () => {
        answers[i] = input.value;
        const answered = answers.filter((a) => a !== null && a !== '').length;
        checkBtn.disabled = answered < questions.length;
        status.textContent = answeredText(answered);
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
          h('span', {}, right ? q.explain : t(`The answer: ${answerText}. ${q.explain}`, `Správná odpověď: ${answerText}. ${q.explain}`)),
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
    status.textContent = all
      ? t(`${score} of ${score}: all right!`, `${score} z ${score}: všechno správně!`)
      : t(`${score} of ${questions.length} right. You need all of them: look at the explanations, then try new questions.`, `Správně ${score} z ${questions.length}. Potřebuješ všechny: projdi si vysvětlení a pak zkus nové otázky.`);
    track(`quiz-${all ? 'pass' : 'fail'}/${hex.id}`);
    if (all) win();
  }

  function win(): void {
    const first = !store.isMastered(hex.id);
    store.master(hex.id);
    playChime();
    window.setTimeout(() => {
      modal(
        [h('div', { class: 'modal-kicker' }, first ? t('Diamond won', 'Diamant získán') : t('Test passed', 'Test splněn')), h('h2', {}, `${parent.title}: ${hex.code}`), h('p', {}, t(`Every answer right. You know your way around ${parent.title}.`, `Všechny odpovědi správně. V hexu ${parent.title} se vyznáš.`))],
        [
          { label: t('Keep looking', 'Ještě se podívat'), onClick: () => undefined },
          { label: t('Back to the map', 'Zpět na mapu'), primary: true, onClick: () => nav.toMap() },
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
    title: t('Dev mode: take this test again as if never passed (the rest of the game stays)', 'Vývojářský režim: absolvovat test znovu, jako by nikdy nebyl splněn (zbytek hry zůstane)'),
    run: (): void => {
      store.forget(hex.id);
      status.className = 'quiz-status';
      status.textContent = '';
      newTry();
    },
  };
  const mapBtn = iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') });
  const extra = [mapBtn, calculatorButton()];
  // Dev mode only: pass the test without answering.
  if (DEV_MODE) extra.unshift(iconButton(ICONS.check, t('Dev mode: pass this test', 'Vývojářský režim: splnit tento test'), () => win(), { text: t('Dev: finish', 'Dev: dokončit'), cls: 'dev' }));

  const el = h(
    'div',
    { class: 'screen quiz-screen' },
    topbar({ crumbs: [`${parent.code} · ${parent.title}`, t(`${hex.code} · Test`, `${hex.code} · Test`)], onHome: nav.toMenu, extra, devRestart }),
    h(
      'main',
      { class: 'quiz-body' },
      h(
        'div',
        { class: 'quiz-head' },
        h('div', { class: 'card-kicker' }, t(`Test diamond · ${hex.code}`, `Testovací diamant · ${hex.code}`)),
        h('h1', {}, t(`${parent.title}: the test`, `${parent.title}: test`)),
        h('p', { class: 'muted' }, t(
            `${bank.ask} questions, drawn from ${bank.questions.length}; the numbers change every try. Use the calculator (top bar) if you like. Numbers: a dot or a comma for decimals; rounding to 3 digits is fine.`,
            `${bank.ask} ${csPlural(bank.ask, 'otázka', 'otázky', 'otázek')} ze sady ${bank.questions.length}; čísla se při každém pokusu mění. Klidně použij kalkulačku (horní lišta). Čísla: desetinná čárka i tečka platí; zaokrouhlení na 3 platné číslice stačí.`,
          )),
      ),
      list,
      h('div', { class: 'quiz-actions' }, status, checkBtn, retryBtn),
    ),
  );

  newTry();
  return { el, destroy: () => undefined };
}
