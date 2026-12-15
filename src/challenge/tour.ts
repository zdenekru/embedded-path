import { t } from '../i18n';
import { h, s } from '../ui/dom';

/**
 * A guided tour over a screen: the rest of the screen dims, one part of it is lit, and a bubble
 * says what it is. Action steps wait until the player has done the thing (a hand shows how, drag
 * by drag) and then move on by themselves. The shade lets every click through, so the player
 * works the real screen the whole time.
 */

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface TourStep {
  title: string;
  text: string;
  /** What to light up (a box in screen pixels, or an element); none: the bubble sits in the middle. */
  target?: () => DOMRect | Element | null;
  /** Runs when the step opens (switch a tab, select a part, remember the board as it is). */
  enter?: () => void;
  /** An action step: done once this turns true (checked whenever the screen redraws). */
  done?: () => boolean;
  /** A hand that drags from one point to another, again and again, to show how. */
  demo?: () => { from: ScreenPoint; to: ScreenPoint } | null;
}

export interface Tour {
  /** Look again whether the current action step is done (call after every change). */
  check(): void;
  destroy(): void;
}

const PAD = 8;
const BUBBLE_W = 340;
/** One go of the hand: press, drag, let go, pause (ms). */
const DEMO_MS = 2600;

export function startTour(steps: TourStep[], onEnd: () => void): Tour {
  let index = -1;
  let frame = 0;
  let stepStart = 0;
  let advancing = 0;

  const spot = h('div', { class: 'tour-spot' });
  const trail = s('path', { class: 'tour-trail' });
  const trailSvg = s('svg', { class: 'tour-trail-svg', 'aria-hidden': 'true' }, trail);
  const hand = h('div', { class: 'tour-hand', 'aria-hidden': 'true' });
  hand.innerHTML =
    '<svg viewBox="0 0 32 40" width="34" height="42"><path d="M11 3.5c0-1.6 1.2-2.8 2.7-2.8s2.8 1.2 2.8 2.8v13l1.3-.2V13c0-1.5 1.2-2.6 2.6-2.6s2.6 1.1 2.6 2.6v3.7l1.2.1v-2.3c0-1.4 1.2-2.5 2.5-2.5s2.5 1.1 2.5 2.5v11.6c0 6.5-4.6 12.2-11 12.2h-1.6c-3.4 0-6.3-1.7-8.3-4.6L2.4 24.9c-.9-1.4-.6-3.2.7-4.1 1.3-.9 3-.6 3.9.6L11 26z" fill="#fff" stroke="#1d1d1d" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  const ring = h('div', { class: 'tour-press', 'aria-hidden': 'true' });

  const count = h('div', { class: 'tour-count' });
  const title = h('h3', { class: 'tour-title' });
  const text = h('p', { class: 'tour-text' });
  const waiting = h('div', { class: 'tour-waiting' }, t('Your turn: do it on the board and the tour goes on by itself.', 'Teď ty: udělej to na desce a prohlídka sama pokračuje.'));
  const backBtn = h('button', { class: 'btn small', type: 'button' }, t('Back', 'Zpět'));
  const nextBtn = h('button', { class: 'btn small primary', type: 'button' }, t('Next', 'Další'));
  const skipStepBtn = h('button', { class: 'btn small', type: 'button' }, t('Skip this step', 'Přeskočit krok'));
  const endBtn = h('button', { class: 'tour-end', type: 'button', title: t('End the tour', 'Ukončit prohlídku') }, t('End tour', 'Ukončit'));
  const bubble = h(
    'div',
    { class: 'tour-bubble', role: 'dialog', 'aria-live': 'polite', 'aria-label': t('Guided tour', 'Prohlídka s průvodcem') },
    h('div', { class: 'tour-head' }, count, endBtn),
    title,
    text,
    waiting,
    h('div', { class: 'tour-actions' }, backBtn, h('div', { class: 'spacer' }), skipStepBtn, nextBtn),
  );
  const root = h('div', { class: 'tour' }, spot, trailSvg, ring, hand, bubble);
  document.body.append(root);

  backBtn.addEventListener('click', () => go(index - 1));
  nextBtn.addEventListener('click', () => go(index + 1));
  skipStepBtn.addEventListener('click', () => go(index + 1));
  endBtn.addEventListener('click', () => end());

  function go(i: number): void {
    window.clearTimeout(advancing);
    advancing = 0;
    if (i >= steps.length) return end();
    index = Math.max(0, i);
    const step = steps[index];
    step.enter?.();
    stepStart = performance.now();
    count.textContent = t(`Tour · ${index + 1} of ${steps.length}`, `Prohlídka · ${index + 1} z ${steps.length}`);
    title.textContent = step.title;
    text.innerHTML = step.text;
    const action = Boolean(step.done);
    bubble.classList.toggle('action', action);
    bubble.classList.remove('done');
    waiting.hidden = !action;
    nextBtn.hidden = action;
    skipStepBtn.hidden = !action;
    backBtn.hidden = index === 0;
    nextBtn.textContent = index === steps.length - 1 ? t('Let’s build', 'Pustit se do toho') : t('Next', 'Další');
    // Already done (the player was quicker than the tour): say so, then go on.
    check();
    if (!action) nextBtn.focus({ preventScroll: true });
  }

  function check(): void {
    const step = steps[index];
    if (!step?.done || advancing || !step.done()) return;
    bubble.classList.add('done');
    waiting.textContent = t('Well done!', 'Výborně!');
    advancing = window.setTimeout(() => {
      advancing = 0;
      waiting.textContent = t('Your turn: do it on the board and the tour goes on by itself.', 'Teď ty: udělej to na desce a prohlídka sama pokračuje.');
      go(index + 1);
    }, 900);
  }

  function end(): void {
    destroy();
    onEnd();
  }

  function destroy(): void {
    cancelAnimationFrame(frame);
    window.clearTimeout(advancing);
    root.remove();
  }

  /** Each frame: follow the target (the layout may move, the board may zoom) and play the hand. */
  function paint(now: number): void {
    frame = requestAnimationFrame(paint);
    const step = steps[index];
    if (!step) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const got = step.target?.() ?? null;
    const r = got instanceof Element ? got.getBoundingClientRect() : got;
    const lit = r && r.width > 0 && r.height > 0 ? clip(r, vw, vh) : null;
    if (lit) {
      Object.assign(spot.style, { left: `${lit.x - PAD}px`, top: `${lit.y - PAD}px`, width: `${lit.w + 2 * PAD}px`, height: `${lit.h + 2 * PAD}px` });
      spot.classList.remove('none');
    } else {
      Object.assign(spot.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: '0px', height: '0px' });
      spot.classList.add('none');
    }
    const demo = step.demo?.() ?? null;
    placeBubble(lit, vw, vh, demo ? [demo.from, demo.to] : []);

    if (!demo || bubble.classList.contains('done')) {
      hand.hidden = true;
      ring.hidden = true;
      trailSvg.style.display = 'none';
      return;
    }
    // Press for a moment, drag with an easing, let go, rest.
    const k = ((now - stepStart) % DEMO_MS) / DEMO_MS;
    const move = k < 0.18 ? 0 : k < 0.68 ? ease((k - 0.18) / 0.5) : 1;
    const pressed = k > 0.1 && k < 0.74;
    const x = demo.from.x + (demo.to.x - demo.from.x) * move;
    const y = demo.from.y + (demo.to.y - demo.from.y) * move;
    hand.hidden = k > 0.88;
    hand.style.transform = `translate(${x - 14}px, ${y - 1}px) scale(${pressed ? 0.9 : 1})`;
    ring.hidden = !pressed;
    ring.style.transform = `translate(${x}px, ${y}px)`;
    trailSvg.style.display = '';
    trailSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    trail.setAttribute('d', `M${demo.from.x} ${demo.from.y} L${demo.to.x} ${demo.to.y}`);
  }

  /**
   * Below the lit box if it fits, else above, beside, or over its bottom edge; never over the
   * points the hand drags between (the player has to reach them).
   */
  function placeBubble(lit: { x: number; y: number; w: number; h: number } | null, vw: number, vh: number, avoid: ScreenPoint[]): void {
    const w = Math.min(BUBBLE_W, vw - 24);
    bubble.style.width = `${w}px`;
    const bh = bubble.offsetHeight;
    let x: number;
    let y: number;
    const gap = PAD + 12;
    if (!lit) {
      x = (vw - w) / 2;
      y = (vh - bh) / 2;
    } else if (lit.y + lit.h + gap + bh < vh - 8) {
      x = lit.x + lit.w / 2 - w / 2;
      y = lit.y + lit.h + gap;
    } else if (lit.y - gap - bh > 8) {
      x = lit.x + lit.w / 2 - w / 2;
      y = lit.y - gap - bh;
    } else if (lit.x + lit.w + gap + w < vw - 8) {
      x = lit.x + lit.w + gap;
      y = lit.y + lit.h / 2 - bh / 2;
    } else if (lit.x - gap - w > 8) {
      x = lit.x - gap - w;
      y = lit.y + lit.h / 2 - bh / 2;
    } else {
      // The lit part fills the screen: sit inside it, at the bottom.
      x = lit.x + lit.w / 2 - w / 2;
      y = Math.min(lit.y + lit.h, vh) - bh - 16;
    }
    const fit = (cx: number, cy: number): [number, number] => [Math.max(12, Math.min(vw - w - 12, cx)), Math.max(12, Math.min(vh - bh - 12, cy))];
    const covers = ([bx, by]: [number, number]): boolean => avoid.some((p) => p.x > bx - 30 && p.x < bx + w + 30 && p.y > by - 30 && p.y < by + bh + 30);
    const tries: [number, number][] = [fit(x, y), fit(x, 12), fit(x, vh), fit(12, y), fit(vw, y), fit(12, 12), fit(vw, 12), fit(12, vh), fit(vw, vh)];
    const [bx, by] = tries.find((c) => !covers(c)) ?? tries[0];
    bubble.style.left = `${Math.round(bx)}px`;
    bubble.style.top = `${Math.round(by)}px`;
  }

  go(0);
  frame = requestAnimationFrame(paint);
  return { check, destroy };
}

function clip(r: DOMRect, vw: number, vh: number): { x: number; y: number; w: number; h: number } | null {
  const x = Math.max(0, r.left);
  const y = Math.max(0, r.top);
  const w = Math.min(vw, r.right) - x;
  const h = Math.min(vh, r.bottom) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function ease(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
}
