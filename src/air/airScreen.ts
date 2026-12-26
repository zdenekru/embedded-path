/**
 * An air level (Pneumatics): the bench and its plan side by side (tabs on a phone), the things to
 * turn and press under them, the brief, knowledge and goals at the bottom.
 */

import { track } from '../analytics';
import { knowledgeCarousel, type ChallengeNav, type Screen } from '../challenge/challengeScreen';
import { DEV_MODE } from '../devMode';
import { t } from '../i18n';
import { challengeCode, nextChallenge, type HexDef } from '../map/hexes';
import { practiceBefore, unlockNote } from '../practice/practiceUi';
import { store } from '../state/store';
import { calculatorButton } from '../ui/calculator';
import { addNextButton, iconButton, modal, topbar, type ModalAction } from '../ui/chrome';
import { fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playAir, playChime, playClick } from '../ui/sound';
import { PanZoom } from '../views/panzoom';
import { AirRig, HOSE_PRODUCT, MUFFLER_PRODUCT, PRODUCTS, isExhaust, isValve, joinHose, portsOf, sameHose, type Hose } from './air';
import { airScene, freshAir, type AirChallengeDef } from './airChallenges';
import { forget, load, save } from './airSave';
import { AIR_BOX, drawAir, type AirStyle } from './airDraw';

export function airScreen(def: AirChallengeDef, hex: HexDef, nav: ChallengeNav): Screen {
  const st = load(def) ?? freshAir(def);
  const rig = new AirRig(def.parts, st, def.block);
  const ports = def.parts.flatMap(portsOf);
  const index = hex.challenges.indexOf(def.id);
  const total = hex.challenges.length;

  /* ---- the two pictures ---- */
  let from: string | null = null;
  let to: { x: number; y: number } | null = null;
  let sel: Hose | null = null;
  /** A drag that began on this port; a mere tap leaves the port chosen for a second tap. */
  let drag: { id: number; x: number; y: number; moved: boolean; was: string | null } | null = null;
  let held: string | null = null;

  const views = (['real', 'plan'] as AirStyle[]).map((style) => {
    const svg = s('svg', { class: style === 'real' ? 'bb-svg air-svg' : 'sch-svg air-svg plan', role: 'img', 'aria-label': style === 'real' ? t('Air bench', 'Vzduchový stůl') : t('Pneumatic plan', 'Pneumatické schéma') });
    const pz: PanZoom = new PanZoom(svg, AIR_BOX, {
      minWidth: 200,
      maxWidth: 1400,
      canStartPan: (e) => !(e.target as Element).closest('[data-ctl], [data-hose]') && !portAt(pz.toWorld(e.clientX, e.clientY)),
      onPinchStart: () => {
        drag = null;
        from = to = null;
        release();
      },
      onTap: (el, e) => {
        if (portAt(pz.toWorld(e.clientX, e.clientY)) || el.closest('[data-ctl]')) return;
        const i = el.closest('[data-hose]')?.getAttribute('data-hose');
        const hose = i ? st.hoses[Number(i)] : null;
        sel = hose && !(sel && sameHose(sel, hose.a, hose.b)) ? hose : null;
        from = null;
        paint();
      },
    });
    return { style, svg, pz, was: '' };
  });
  function portAt(p: { x: number; y: number }): string | null {
    let best: string | null = null;
    let d = 20;
    for (const q of ports) {
      const k = Math.hypot(q.x - p.x, q.y - p.y);
      if (k < d) {
        d = k;
        best = q.key;
      }
    }
    return best;
  }

  for (const v of views) {
    v.svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || v.pz.isGesturing()) return;
      const port = portAt(v.pz.toWorld(e.clientX, e.clientY));
      const ctl = (e.target as Element).closest('[data-ctl]')?.getAttribute('data-ctl');
      if (port) {
        if (airOnMsg()) return;
        v.svg.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, was: from };
        if (!from) from = port;
        else if (from !== port) {
          // The second tap: this is where the hose goes.
          join(from, port);
          drag = null;
        }
        sel = null;
        paint();
      } else if (ctl) {
        v.svg.setPointerCapture(e.pointerId);
        work(ctl);
      }
    });
    v.svg.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId || !from) return;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
      if (drag.moved) to = v.pz.toWorld(e.clientX, e.clientY);
    });
    const up = (e: PointerEvent): void => {
      release();
      if (!drag || drag.id !== e.pointerId) return;
      const d = drag;
      drag = null;
      to = null;
      if (d.moved) {
        const port = e.type === 'pointerup' ? portAt(v.pz.toWorld(e.clientX, e.clientY)) : null;
        if (port && from && port !== from) join(from, port);
        from = null;
      } else if (d.was) from = null; // tapped again: never mind
      paint();
    };
    v.svg.addEventListener('pointerup', up);
    v.svg.addEventListener('pointercancel', up);
  }

  function airOnMsg(): boolean {
    if (!rig.air) return false;
    toast(t('Turn the air off first: a loose hose under pressure whips around.', 'Nejdřív zavři vzduch: volná hadička pod tlakem kolem sebe šlehá.'));
    return true;
  }
  function join(a: string, b: string): void {
    from = null;
    if (!joinHose(st, a, b)) return;
    playClick();
    changed();
  }
  function pull(): void {
    if (!sel || airOnMsg()) return;
    const q = sel;
    st.hoses = st.hoses.filter((x) => !sameHose(x, q.a, q.b));
    sel = null;
    playClick();
    changed();
  }

  /* ---- what is turned and pressed ---- */
  function work(key: string): void {
    if (key === 'air') {
      rig.air = !rig.air;
      from = null;
      if (rig.air) playClick();
      else playAir();
      check();
    } else if (def.parts.find((p) => p.id === key)?.type === 'button') {
      held = key;
      rig.set(key, true);
      playClick();
    } else {
      rig.set(key, !rig.on[key]);
      playClick();
    }
    paint();
  }
  function release(): void {
    if (!held) return;
    rig.set(held, false);
    held = null;
    paint();
  }

  const strip = h('div', { class: 'air-strip' });
  const switches: { el: HTMLButtonElement; key: string }[] = [];
  const sw = (key: string, label: string): void => {
    const b = h('button', { class: 'btn small cab-switch', type: 'button', role: 'switch' }, h('span', {}, label), h('span', { class: 'knob' }));
    b.addEventListener('click', () => work(key));
    switches.push({ el: b, key });
    strip.append(b);
  };
  const slider = (key: string, label: string, max: number, step: number, unit: string): void => {
    const val = h('b', {});
    const input = h('input', { type: 'range', min: 0, max, step, value: st.set[key], 'aria-label': label });
    const show = (): void => void (val.textContent = `${st.set[key].toFixed(1)} ${unit}`);
    show();
    let timer = 0;
    input.addEventListener('input', () => {
      st.set[key] = Number(input.value);
      show();
      paint();
      clearTimeout(timer);
      timer = window.setTimeout(() => changed(), 180);
    });
    strip.append(h('label', { class: 'air-slide' }, h('span', {}, label), input, val));
  };
  sw('air', t('Air', 'Vzduch'));
  for (const p of def.parts) {
    if (p.type === 'button') {
      const b = h('button', { class: 'btn small air-hold', type: 'button' }, `${p.id}: ${t('hold', 'podrž')}`);
      b.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        b.setPointerCapture(e.pointerId);
        work(p.id);
      });
      for (const n of ['pointerup', 'pointercancel', 'blur']) b.addEventListener(n, release);
      b.addEventListener('keydown', (e) => {
        if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
        e.preventDefault();
        work(p.id);
      });
      b.addEventListener('keyup', release);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      strip.append(b);
    }
    if (p.type === 'lever') sw(p.id, `${p.id}: ${t('lever', 'páka')}`);
    if (p.type === 'sol') sw(`${p.id}.14`, 'Y1: 24 V');
  }
  slider('bar', t('Regulator', 'Regulátor'), 8, 0.1, 'bar');
  for (const p of def.parts) if (p.type === 'flow') slider(p.id, p.id, 10, 0.5, t('turns', 'ot.'));

  /* ---- the screen ---- */
  let toastTimer = 0;
  const toastEl = h('div', { class: 'toast', hidden: true, role: 'status' });
  function toast(text: string): void {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), 3200);
  }
  const hintEl = h('div', { class: 'hint info row', role: 'status' });
  const goalsList = h('ul', { class: 'goals' });
  const pullBtn = iconButton(ICONS.trash, t('Pull out the chosen hose (Delete)', 'Vytáhnout vybranou hadičku (Delete)'), pull, { text: t('Pull out', 'Vytáhnout'), cls: 'small danger' });
  const pullBtn2 = iconButton(ICONS.trash, pullBtn.title, pull, { text: t('Pull out', 'Vytáhnout'), cls: 'small danger' });
  const clearBtn = iconButton(ICONS.reset, t('Put the bench back as it was at the start', 'Vrátit stůl do stavu jako na začátku'), () => {
    if (airOnMsg()) return;
    Object.assign(st, freshAir(def));
    forget(def.id);
    nav.toChallenge(hex.id, def.id);
  });
  const panel = (cls: string, title: string, svg: SVGSVGElement, ...btns: HTMLElement[]): HTMLElement =>
    h('section', { class: `panel ${cls}` }, h('div', { class: 'panel-head' }, h('span', { class: 'panel-title' }, title), h('span', { class: 'spacer' }), ...btns), h('div', { class: 'stage' }, svg));
  const bench = h('main', { class: 'workbench air-bench', 'data-view': 'bb' },
    panel('bb-panel', t('Bench', 'Stůl'), views[0].svg, pullBtn, clearBtn),
    panel('sch-panel', t('Plan (ISO 1219)', 'Schéma (ISO 1219)'), views[1].svg, pullBtn2),
    toastEl);
  const tabs = ([['bb', t('Bench', 'Stůl')], ['sch', t('Plan', 'Schéma')]] as const).map(([v, label]) => {
    const b = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(v === 'bb') }, label);
    b.addEventListener('click', () => {
      bench.dataset.view = v;
      tabs.forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    });
    return b;
  });

  const link = (i: { pn: string; ds: string }): HTMLElement => h('a', { class: 'datasheet-link', href: i.ds, target: '_blank', rel: 'noopener', title: t('Datasheet (PDF, opens a new tab)', 'Katalogový list (PDF, otevře se v nové kartě)') }, i.pn);
  const kinds = [...new Set(def.parts.map((p) => p.type))];
  const partRow = (name: string, items: { pn: string; ds: string }[]): HTMLElement => h('li', {}, `${name}: `, ...items.flatMap((i, k) => (k ? [' + ', link(i)] : [link(i)])));
  const partsList = h('details', { class: 'air-parts' }, h('summary', {}, t('Parts and their datasheets', 'Součásti a jejich katalogové listy')),
    h('ul', {},
      ...kinds.map((k) => partRow(`${def.parts.filter((p) => p.type === k).map((p) => p.id).join(', ')} ${PRODUCTS[k].name}, ${PRODUCTS[k].what}`, PRODUCTS[k].items)),
      partRow(t('Silencer in ports 3 and 5', 'Tlumič hluku v přípojkách 3 a 5'), [MUFFLER_PRODUCT]),
      partRow(t('Hose, 6 mm outside, 4 mm inside', 'Hadička, zvenku 6 mm, uvnitř 4 mm'), [HOSE_PRODUCT])));

  const mapBtn = iconButton(ICONS.map, t('Back to the map', 'Zpět na mapu'), () => nav.toMap(), { text: t('Map', 'Mapa') });
  const extra = [mapBtn, calculatorButton()];
  if (DEV_MODE) {
    extra.unshift(
      iconButton(ICONS.play, t('Dev mode: put in the solution', 'Vývojářský režim: vložit řešení'), () => {
        def.solve(st);
        changed();
      }, { text: t('Dev: Solution', 'Dev: řešení'), cls: 'dev' }),
      iconButton(ICONS.check, t('Dev mode: mark this level complete', 'Vývojářský režim: označit úroveň jako splněnou'), () => finish(), { text: t('Dev: finish', 'Dev: dokončit'), cls: 'dev' }),
    );
  }
  const el = h('div', { class: 'screen challenge-screen air-screen' },
    topbar({
      crumbs: [`${hex.code} · ${hex.title}`, `${challengeCode(hex, def.id)} · ${def.title}`],
      onHome: nav.toMenu,
      extra,
      devRestart: {
        title: t('Dev mode: start again here as if never played (the rest of the game stays)', 'Vývojářský režim: začít tady znovu, jako by to nikdy nebylo hrané (zbytek hry zůstane)'),
        run: () => {
          forget(def.id);
          store.forget(def.id);
          nav.toChallenge(hex.id, def.id);
        },
      },
    }),
    h('div', { class: 'view-tabs', role: 'tablist' }, ...tabs),
    bench,
    strip,
    hintEl,
    h('footer', { class: 'challenge-info' },
      h('div', { class: 'card brief' }, h('div', { class: 'card-kicker' }, `${t(`Level ${index + 1} of ${total}`, `Úroveň ${index + 1} z ${total}`)} · ${challengeCode(hex, def.id)}`), h('h2', {}, def.title), h('p', {}, def.brief), partsList),
      knowledgeCarousel(def),
      h('div', { class: 'card' }, h('div', { class: 'card-kicker' }, t('Goals', 'Cíle')), goalsList)));

  /* ---- keeping up ---- */
  /** The goals about the hoses and settings; the one for the player's own try is looked at all the time. */
  let bench0: boolean[] = [];
  let met: boolean[] = [];
  let done = false;
  let shown = '';
  function changed(): void {
    rig.seen = { out: false, back: false };
    save(def, st);
    bench0 = [];
    check();
    paint();
  }
  function check(): void {
    if (!bench0.length) bench0 = def.goals.map((g) => g.met(() => airScene(def, st), new AirRig(def.parts, st, def.block)));
    met = def.goals.map((g, i) => bench0[i] || (i === def.goals.length - 1 && g.met(() => airScene(def, st), rig)));
    const hint = hintNow();
    const key = JSON.stringify([met, hint]);
    if (key !== shown) {
      shown = key;
      goalsList.replaceChildren(...def.goals.map((g, i) => h('li', { class: met[i] ? 'met' : '' }, fragment(met[i] ? ICONS.check : ICONS.circle), h('span', {}, g.label))));
      hintEl.className = `hint ${hint.level} row`;
      hintEl.replaceChildren(fragment(hint.level === 'good' ? ICONS.check : hint.level === 'info' ? ICONS.info : ICONS.warning), h('span', {}, hint.text));
    }
    if (met.every(Boolean)) finish();
  }
  function hintNow(): { level: 'good' | 'info' | 'warn'; text: string } {
    if (met.every(Boolean)) return { level: 'good', text: def.success };
    const leak = rig.leak();
    if (leak) {
      const p = ports.find((x) => x.key === leak)!;
      const where = `${p.part.id}, ${t('port', 'přípojka')} ${p.name}`;
      return { level: 'warn', text: isExhaust(p.part, p.name) ? t(`Air rushes straight out through the silencer: ${where}. Port 1 is the only way in for it.`, `Vzduch letí rovnou ven tlumičem: ${where}. Dovnitř smí jen jedničkou.`) : t(`Air blows out of an open port: ${where}.`, `Vzduch fouká z otevřené přípojky: ${where}.`) };
    }
    const hosed = new Set(st.hoses.flatMap((q) => [q.a, q.b]));
    const open = ports.filter((p) => !hosed.has(p.key) && !isExhaust(p.part, p.name));
    if (open.length) return { level: 'info', text: st.hoses.length ? t(`Still without a hose: ${open.map((p) => `${p.part.id}.${p.name}`).join(', ')}`, `Ještě bez hadičky: ${open.map((p) => `${p.part.id}.${p.name}`).join(', ')}`) : t('Drag from port to port, or tap one and then the other. The air is off while you do it.', 'Táhni z přípojky na přípojku, nebo klepni na jednu a pak na druhou. Vzduch je přitom zavřený.') };
    const v = def.parts.find((p) => isValve(p.type))!;
    const pilot = PRODUCTS[v.type].pilot ?? 0;
    if (rig.air && st.set.bar < pilot) return { level: 'warn', text: t(`${v.id} needs at least ${pilot} bar to move.`, `${v.id} potřebuje k pohybu aspoň ${pilot} bar.`) };
    if (met.slice(0, -1).every(Boolean)) return { level: 'info', text: rig.air ? t('It is right. Now work it yourself: out and back.', 'Je to správně. Teď si to vyzkoušej: ven a zpátky.') : t('It is right. Turn the air on and try it.', 'Je to správně. Pusť vzduch a vyzkoušej to.') };
    return { level: 'info', text: def.tip };
  }

  function paint(): void {
    for (const v of views) {
      const html = drawAir(rig, v.style, { from: from ?? undefined, to: to ?? undefined, sel, scale: Boolean(def.block) });
      if (html !== v.was) v.svg.innerHTML = v.was = html;
    }
    for (const x of switches) {
      const on = x.key === 'air' ? rig.air : Boolean(rig.on[x.key]);
      x.el.setAttribute('aria-checked', String(on));
      x.el.classList.toggle('live', on);
    }
    pullBtn.hidden = pullBtn2.hidden = !sel;
  }

  let raf = 0;
  let last = performance.now();
  let spools = JSON.stringify(rig.pos);
  const tick = (now: number): void => {
    const dt = Math.min(50, Math.round(now - last));
    if (dt >= 1) {
      last = now;
      rig.wait(dt);
      const pos = JSON.stringify(rig.pos);
      if (pos !== spools) {
        spools = pos;
        if (rig.air) playAir();
      }
      paint();
      check();
    }
    raf = requestAnimationFrame(tick);
  };

  function finish(): void {
    if (done) return;
    done = true;
    playChime();
    const before = practiceBefore();
    const wasMastered = store.isMastered(hex.id);
    store.complete(def.id);
    track(`challenge-complete/${def.id}`);
    const hexDone = hex.challenges.every((c) => store.isCompleted(c));
    if (hexDone) store.master(hex.id);
    const next = hex.challenges[index + 1] ?? (hexDone ? null : nextChallenge(hex, store.isCompleted));
    const justMastered = hexDone && !wasMastered;
    window.setTimeout(() => {
      const body: HTMLElement[] = [h('div', { class: 'modal-kicker' }, justMastered ? t('Hex mastered', 'Hex zvládnut') : t('Level completed', 'Úroveň dokončena')), h('h2', {}, justMastered ? hex.title : def.title), h('p', {}, def.success)];
      if (justMastered) body.push(h('p', {}, t('New hexes have appeared on the map.', 'Na mapě se objevily nové hexy.')));
      const note = unlockNote(before);
      if (note) body.push(note);
      const keep = (): void => {
        if (next && !justMastered) addNextButton(mapBtn, () => nav.toChallenge(hex.id, next));
      };
      const buttons: ModalAction[] = [{ label: t('Keep tinkering', 'Ještě si hrát'), onClick: keep }];
      if (next && !justMastered) {
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), onClick: () => nav.toMap() }, { label: t('Next Level', 'Další úroveň'), primary: true, onClick: () => nav.toChallenge(hex.id, next) });
      } else {
        buttons.push({ label: t('Back to the map', 'Zpět na mapu'), primary: true, onClick: () => nav.toMap(justMastered ? hex.id : undefined) });
      }
      modal(body, buttons, { onDismiss: keep });
    }, 700);
  }

  const onKey = (e: KeyboardEvent): void => {
    if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, textarea, .calculator')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
      e.preventDefault();
      pull();
    } else if (e.key === 'Escape') {
      from = to = sel = drag = null;
      paint();
    }
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('blur', release);

  track(`challenge-start/${def.id}`);
  check();
  paint();
  raf = requestAnimationFrame(tick);

  const intro = def.intro;
  if (intro && !store.get().seenIntro.includes(def.id)) {
    window.setTimeout(() => {
      modal(
        [
          h('div', { class: 'modal-kicker' }, intro.kicker),
          h('h2', {}, intro.headline),
          h('p', {}, intro.body),
          h('div', { class: 'intro-cols' },
            h('div', {}, h('h3', {}, t('New tools', 'Nové nástroje')), h('ul', {}, ...intro.tools.map((x) => h('li', {}, x)))),
            h('div', {}, h('h3', {}, t('New knowledge', 'Nové znalosti')), h('ul', {}, ...intro.knowledge.map((x) => h('li', {}, x))))),
          h('p', { class: 'muted' }, t('Hoses go in and out only with the air off. Tap a hose to choose it, then pull it out.', 'Hadičky se připojují a vytahují jen se zavřeným vzduchem. Klepnutím hadičku vybereš, pak ji můžeš vytáhnout.')),
        ],
        [{ label: t('Start', 'Začít'), primary: true, onClick: () => store.markIntroSeen(def.id) }],
        { dismissable: false },
      );
    }, 150);
  }

  return {
    el,
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(toastTimer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', release);
    },
  };
}
