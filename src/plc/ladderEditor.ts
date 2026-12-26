/** The ladder half of the PLC screen: palette, inspector and the drawing the player builds. */

import { t } from '../i18n';
import { iconButton } from '../ui/chrome';
import { fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playClick } from '../ui/sound';
import type { EditorHost, ProgramEditor } from './editor';
import { MAX_MS, MAX_PV, MEMORY, SCAN_MS, elements, findEl, insert, isBlock, isCoilEl, isContact, isCounter, isTimer, lint, newEl, newRung, parse, remove, rungOf, toText, type El, type ElType, type Program } from './ladder';
import { drawLadder, elIcon, liveText, type LadderDraw } from './plcDraw';

const EL_NAMES: Record<ElType, [string, string]> = {
  no: [t('Contact NO', 'Kontakt spínací'), t('lets power through while its bit is 1', 'pouští proud, když je jeho bit 1')],
  nc: [t('Contact NC', 'Kontakt rozpínací'), t('lets power through while its bit is 0', 'pouští proud, když je jeho bit 0')],
  p: [t('Rising edge', 'Náběžná hrana'), t('one scan, as its bit goes 0 → 1', 'jeden cyklus, když se jeho bit změní 0 → 1')],
  n: [t('Falling edge', 'Sestupná hrana'), t('one scan, as its bit goes 1 → 0', 'jeden cyklus, když se jeho bit změní 1 → 0')],
  coil: [t('Coil', 'Cívka'), t('its bit is 1 while power arrives', 'její bit je 1, dokud přichází proud')],
  set: [t('Set', 'Set'), t('switches its bit on and leaves it on', 'zapne svůj bit a nechá ho zapnutý')],
  reset: [t('Reset', 'Reset'), t('switches its bit off and leaves it off', 'vypne svůj bit a nechá ho vypnutý')],
  ton: ['TON', t('on-delay timer', 'zpožděné zapnutí')],
  tof: ['TOF', t('off-delay timer', 'zpožděné vypnutí')],
  ctu: ['CTU', t('counts up', 'počítá nahoru')],
  ctud: ['CTUD', t('counts up and down', 'počítá nahoru i dolů')],
};

export function ladderEditor(host: EditorHost): ProgramEditor {
  const { def, rig, syms, toast, check } = host;
  const read = (text: string): Program => {
    const { prog: p } = parse(text);
    return p.length ? p : [newRung()];
  };
  let prog: Program = read(host.text);
  let sel: string | null = null;
  /** An element in hand: a new one of this kind, or one on the move. */
  let arm: { t: ElType; move?: string } | null = null;
  const undo: string[] = [];

  const ladder = s('svg', { class: 'ld-svg' });
  const scroll = h('div', { class: 'plc-scroll' }, ladder);
  const stage = h('div', { class: 'plc-stage' }, scroll);
  const palette = h('div', { class: 'plc-palette', role: 'toolbar', 'aria-label': t('Ladder elements', 'Prvky žebříčku') });
  const inspector = h('div', { class: 'plc-inspector' });
  const undoBtn = iconButton(ICONS.undo, t('Undo (Ctrl+Z)', 'Zpět (Ctrl+Z)'), () => goBack(), { cls: 'small' });

  function change(f: () => void): void {
    undo.push(toText(prog));
    if (undo.length > 60) undo.shift();
    f();
    after();
  }
  function goBack(): void {
    const text = undo.pop();
    if (text === undefined) return;
    prog = read(text);
    after();
  }
  function after(): void {
    if (!prog.length) prog.push(newRung());
    if (sel && !rungOf(prog, sel)) sel = null;
    host.changed();
    draw();
    renderInspector();
    check();
  }

  let pic: LadderDraw = { svg: '', w: 0, h: 0, spots: [] };
  /** The parts of the picture that change while the PLC runs. */
  let live: { flow: [Element, string, number][]; con: [Element, El][]; val: [Element, El][] } = { flow: [], con: [], val: [] };
  function draw(): void {
    pic = drawLadder(prog, { sel, arm: arm?.t ?? null, sym: syms });
    ladder.setAttribute('viewBox', `0 0 ${pic.w} ${pic.h}`);
    ladder.setAttribute('width', String(pic.w));
    ladder.setAttribute('height', String(pic.h));
    ladder.innerHTML = pic.svg;
    live = {
      flow: [...ladder.querySelectorAll('[data-f]')].map((x) => { const [id, side] = x.getAttribute('data-f')!.split(':'); return [x, id, Number(side)]; }),
      con: [...ladder.querySelectorAll('[data-c]')].map((x) => [x, findEl(prog, x.getAttribute('data-c')!)!]),
      val: [...ladder.querySelectorAll('[data-live]')].map((x) => [x, findEl(prog, x.getAttribute('data-live')!)!]),
    };
    palette.querySelectorAll('[data-pal]').forEach((b) => b.classList.toggle('on', Boolean(arm && !arm.move && b.getAttribute('data-pal') === arm.t)));
    stage.classList.toggle('armed', Boolean(arm));
    undoBtn.disabled = !undo.length;
    host.paint();
  }

  function setArm(next: typeof arm): void {
    arm = next;
    if (arm && !arm.move) sel = null;
    draw();
    renderInspector();
    check();
  }

  function drop(i: number): void {
    const spot = pic.spots[i];
    if (!spot || !arm) return;
    const a = arm;
    arm = null;
    change(() => {
      const old = a.move ? findEl(prog, a.move) : undefined;
      const e: El = old ? { ...old, id: newEl(old.t).id } : newEl(a.t, prog);
      if (!insert(prog, e, spot.to)) return;
      if (old) remove(prog, old.id);
      sel = e.id;
    });
    playClick();
  }

  /* ---------------------------------------------------------------- palette and inspector */

  for (const x of def.pal) {
    const [name, what] = EL_NAMES[x];
    const b = h('button', { type: 'button', class: 'plc-pal', 'data-pal': x, title: `${name}: ${what}` }, fragment(elIcon(x)), h('span', {}, h('b', {}, name), h('small', {}, what)));
    palette.append(b);
    b.addEventListener('click', (e) => {
      // A mouse has armed it on the way down already (see startDrag); keyboards and fingers do it here.
      if ((e as PointerEvent).pointerType === 'mouse') return;
      setArm(arm && !arm.move && arm.t === x ? null : { t: x });
    });
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) startDrag(e, { t: x }, arm !== null && !arm.move && arm.t === x);
    });
  }

  const chip = (v: string, on: boolean, attr: string): string => `<button type="button" class="plc-chip${on ? ' on' : ''}" ${attr}="${v}"><b>${v || '–'}</b>${syms[v] ? `<small>${syms[v]}</small>` : ''}</button>`;
  /** Bits a contact, or a counter's R and CD, can look at. */
  function readable(): string[] {
    const blocks = elements(prog).filter((e) => isBlock(e.t));
    const mem = def.mem ? Array.from({ length: MEMORY }, (_, i) => `M${i + 1}`) : [];
    return [
      ...def.plant.inputs.map((x) => `DI${x.n}`), ...def.plant.outputs.map((x) => `DO${x.n}`), ...(def.plant.net?.vars ?? []).map((x) => x.v),
      ...[...new Set(blocks.flatMap((b) => (b.t === 'ctud' ? [`${b.v}.Q`, `${b.v}.QD`] : [`${b.v}.Q`])))].sort(), ...mem,
    ];
  }

  function renderInspector(): void {
    const e = sel ? findEl(prog, sel) : undefined;
    const r = sel ? rungOf(prog, sel) : undefined;
    inspector.classList.toggle('empty', !r);
    if (arm) {
      inspector.innerHTML = `<p class="muted small">${t('Tap a <b>+</b> in the program: on the line for <b>and</b>, under an element for <b>or</b>.', 'Klepni v programu na <b>+</b>: na čáře pro <b>a zároveň</b>, pod prvkem pro <b>nebo</b>.')}</p><div class="plc-btns"><button type="button" class="btn small" data-act="cancel">${t('Cancel', 'Zrušit')}</button></div>`;
      return;
    }
    if (!r) {
      inspector.innerHTML = `<p class="muted small">${t('Pick an element, then tap a + in the program. Tap an element in the program to set it up; drag it or use Move to put it elsewhere.', 'Vyber prvek a klepni v programu na +. Klepnutím na prvek v programu ho nastavíš; tažením nebo tlačítkem Přesunout ho dáš jinam.')}</p>`;
      return;
    }
    const n = prog.indexOf(r);
    const rungBtns = `<button type="button" class="btn small" data-act="up"${n ? '' : ' disabled'} title="${t('Move the rung up', 'Posunout příčku nahoru')}">↑</button><button type="button" class="btn small" data-act="down"${n < prog.length - 1 ? '' : ' disabled'} title="${t('Move the rung down', 'Posunout příčku dolů')}">↓</button>`;
    if (!e) {
      inspector.innerHTML = `<h4>${t(`Rung ${n + 1}`, `Příčka ${n + 1}`)}</h4><p class="muted small">${t('Rungs are worked through from the top down.', 'Příčky se zpracují odshora dolů.')}</p><div class="plc-btns">${rungBtns}<button type="button" class="btn small" data-act="add">${t('New rung below', 'Nová příčka pod')}</button><button type="button" class="btn small danger" data-act="del-rung">${t('Delete rung', 'Smazat příčku')}</button></div>`;
      return;
    }
    const [name, what] = EL_NAMES[e.t];
    const like = def.pal.filter((x) => x !== e.t && ((isContact(x) && isContact(e.t)) || (isCoilEl(x) && isCoilEl(e.t)) || (isTimer(x) && isTimer(e.t)) || (isCounter(x) && isCounter(e.t))));
    let out = `<h4>${name}${e.v ? ` · ${e.v}` : ''}</h4><p class="muted small">${what}</p>`;
    if (like.length) out += `<div class="plc-kinds">${[e.t, ...like].sort((a, b) => def.pal.indexOf(a) - def.pal.indexOf(b)).map((x) => `<button type="button" class="plc-kind${x === e.t ? ' on' : ''}" data-kind="${x}" title="${EL_NAMES[x][0]}">${elIcon(x)}</button>`).join('')}</div>`;
    if (isBlock(e.t)) {
      const p = isTimer(e.t) ? 'T' : 'C';
      out += `<div class="cab-lbl">${t('Name', 'Jméno')}</div><div class="plc-chips">${[1, 2, 3, 4].map((i) => chip(`${p}${i}`, e.v === `${p}${i}`, 'data-v')).join('')}</div>`;
      const num = (label: string, attr: string, val: number, step: number, unit: string): string => `<div class="cab-lbl">${label}</div><div class="plc-num"><button type="button" class="btn small" data-step="-${step}" aria-label="${t('less', 'méně')}">−</button><input type="number" inputmode="decimal" min="0" step="${step}" value="${val}" data-num="${attr}" aria-label="${label}"><span>${unit}</span><button type="button" class="btn small" data-step="${step}" aria-label="${t('more', 'více')}">+</button></div>`;
      if (isTimer(e.t)) out += num(t('Preset time PT', 'Nastavený čas PT'), 'ms', (e.ms ?? 0) / 1000, 0.5, 's');
      else {
        out += num(t('Preset value PV', 'Předvolba PV'), 'pv', e.pv ?? 0, 1, '');
        const opts = (cur: string | undefined): string => ['', ...readable()].map((v) => `<option value="${v}"${v === (cur ?? '') ? ' selected' : ''}>${v ? `${v}${syms[v] ? ` · ${syms[v]}` : ''}` : t('nothing', 'nic')}</option>`).join('');
        out += `<label class="plc-sel">${t('R resets it to 0', 'R ho vynuluje')}<select data-sel="r">${opts(e.r)}</select></label>`;
        if (e.t === 'ctud') out += `<label class="plc-sel">${t('CD counts down', 'CD počítá dolů')}<select data-sel="cd">${opts(e.cd)}</select></label>`;
      }
    } else {
      const vars = isCoilEl(e.t) ? [...def.plant.outputs.map((x) => `DO${x.n}`), ...(def.plant.net?.vars ?? []).filter((x) => x.dir === 'out').map((x) => x.v), ...(def.mem ? Array.from({ length: MEMORY }, (_, i) => `M${i + 1}`) : [])] : readable();
      out += `<div class="cab-lbl">${isCoilEl(e.t) ? t('Writes to', 'Zapisuje do') : t('Looks at', 'Dívá se na')}</div><div class="plc-chips">${vars.map((v) => chip(v, e.v === v, 'data-v')).join('')}</div>`;
    }
    inspector.innerHTML = `${out}<div class="plc-btns"><button type="button" class="btn small" data-act="move">${t('Move', 'Přesunout')}</button><button type="button" class="btn small danger" data-act="del">${t('Delete', 'Smazat')}</button></div>`;
  }

  inspector.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (!b) return;
    const e = sel ? findEl(prog, sel) : undefined;
    const r = sel ? rungOf(prog, sel) : undefined;
    const act = b.dataset.act;
    if (act === 'cancel') setArm(null);
    else if (e && b.dataset.v !== undefined) change(() => (e.v = b.dataset.v!));
    else if (e && b.dataset.kind) {
      change(() => {
        e.t = b.dataset.kind as ElType;
        if (e.t === 'ctud') e.cd ??= '';
      });
    } else if (e && b.dataset.step) change(() => setNum(e, (isTimer(e.t) ? (e.ms ?? 0) / 1000 : e.pv ?? 0) + Number(b.dataset.step)));
    else if (e && act === 'move') setArm({ t: e.t, move: e.id });
    else if (act === 'del') delSel();
    else if (r && (act === 'up' || act === 'down')) {
      change(() => {
        const i = prog.indexOf(r);
        prog.splice(i, 1);
        prog.splice(i + (act === 'up' ? -1 : 1), 0, r);
      });
    } else if (r && act === 'add') {
      change(() => {
        const x = newRung();
        prog.splice(prog.indexOf(r) + 1, 0, x);
        sel = x.id;
      });
    } else if (r && act === 'del-rung') delSel();
  });
  inspector.addEventListener('change', (ev) => {
    const e = sel ? findEl(prog, sel) : undefined;
    const x = ev.target as HTMLInputElement | HTMLSelectElement;
    if (!e) return;
    if (x.dataset.num) change(() => setNum(e, Number(x.value)));
    else if (x.dataset.sel === 'r' || x.dataset.sel === 'cd') {
      const k = x.dataset.sel;
      change(() => (e[k] = x.value));
    }
  });
  function setNum(e: El, v: number): void {
    const x = Number.isFinite(v) ? Math.max(0, v) : 0;
    if (isTimer(e.t)) e.ms = Math.min(MAX_MS, Math.round((x * 1000) / SCAN_MS) * SCAN_MS);
    else e.pv = Math.min(MAX_PV, Math.round(x));
  }
  function delSel(): void {
    const id = sel;
    if (!id) return;
    change(() => {
      if (prog.some((r) => r.id === id)) prog = prog.filter((r) => r.id !== id);
      else remove(prog, id);
      sel = null;
    });
  }

  /* ---------------------------------------------------------------- pointer: tap, and drag with a mouse */

  let ghost: HTMLElement | null = null;
  let stopDrag: (() => void) | null = null;
  /** The mouse went down on something that can be dragged: it arms as it moves, and drops on the nearest +. */
  function startDrag(e: PointerEvent, a: { t: ElType; move?: string }, wasOn = false): void {
    e.preventDefault();
    let moved = false;
    const [x0, y0] = [e.clientX, e.clientY];
    let near = -1;
    const move = (ev: PointerEvent): void => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!moved) {
        moved = true;
        setArm(a);
        ghost = h('div', { class: 'plc-ghost' }, fragment(elIcon(a.t)));
        document.body.append(ghost);
      }
      ghost!.style.transform = `translate(${ev.clientX + 6}px, ${ev.clientY + 6}px)`;
      const box = ladder.getBoundingClientRect();
      const k = pic.w / (box.width || 1);
      const p = { x: (ev.clientX - box.left) * k, y: (ev.clientY - box.top) * k };
      near = -1;
      let best = 46;
      pic.spots.forEach((q, i) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best) [best, near] = [d, i];
      });
      ladder.querySelectorAll('.ld-drop').forEach((m) => m.classList.toggle('near', Number(m.getAttribute('data-spot')) === near));
    };
    const end = (ok: boolean): void => {
      stopDrag?.();
      if (!moved) {
        if (!ok) return;
        if (a.move) select(a.move);
        else setArm(wasOn ? null : a);
      } else if (ok && near >= 0) drop(near);
      else setArm(null);
    };
    const up = (): void => end(true);
    const cancel = (): void => end(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    stopDrag = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      ghost?.remove();
      ghost = null;
      stopDrag = null;
    };
  }
  function select(id: string | null): void {
    sel = id;
    draw();
    renderInspector();
  }

  stage.addEventListener('pointerdown', (e) => {
    const id = (e.target as Element).closest('[data-el]')?.getAttribute('data-el');
    const x = id && !arm ? findEl(prog, id) : undefined;
    if (x && e.pointerType === 'mouse' && e.button === 0) startDrag(e, { t: x.t, move: x.id });
  });
  stage.addEventListener('click', (e) => {
    const tg = e.target as Element;
    const spot = tg.closest('[data-spot]');
    if (spot) return drop(Number(spot.getAttribute('data-spot')));
    if (arm) return setArm(null);
    const id = tg.closest('[data-el]')?.getAttribute('data-el') ?? tg.closest('[data-rung]')?.getAttribute('data-rung') ?? null;
    if (id !== sel) select(id);
  });

  return {
    side: [palette, inspector],
    sideTitle: t('Elements', 'Prvky'),
    label: t('Ladder program', 'Žebříčkový program'),
    stage,
    undoBtn,
    program: () => prog,
    text: () => (elements(prog).length ? toText(prog) : ''),
    load: (text) => change(() => (prog = read(text))),
    clear() {
      if (!elements(prog).length && prog.length < 2) return;
      change(() => (prog = [newRung()]));
      toast(t('Program deleted. Undo brings it back.', 'Program smazán. Tlačítko Zpět ho vrátí.'));
    },
    start: after,
    paint(run) {
      const { flow, bits, timers, counters } = rig.plc;
      for (const [x, id, side] of live.flow) x.classList.toggle('on', run && Boolean(flow[id]?.[side as 0 | 1]));
      for (const [x, e] of live.con) x.classList.toggle('on', run && Boolean(e.v) && (isCoilEl(e.t) ? Boolean(bits[e.v]) : e.t === 'no' ? Boolean(bits[e.v]) : e.t === 'nc' ? !bits[e.v] : Boolean(flow[e.id]?.[1])));
      for (const [x, e] of live.val) {
        const txt = run ? liveText(e, isTimer(e.t) ? timers[e.v] ?? {} : counters[e.v] ?? {}) : isTimer(e.t) ? '' : 'CV 0';
        if (x.textContent !== txt) x.textContent = txt;
      }
    },
    hint() {
      if (arm) return { level: 'info', text: t('Tap a + where it should go.', 'Klepni na +, kam má přijít.') };
      const l = lint(prog);
      switch (l?.kind) {
        case 'empty': return { level: 'info', text: t('The program is empty. Pick an element and tap a + in the first rung.', 'Program je prázdný. Vyber prvek a klepni na + v první příčce.') };
        case 'unset': return { level: 'warn', text: t('There is a ? in the program: tap that element and choose its bit.', 'V programu je ?: klepni na ten prvek a vyber mu bit.') };
        case 'open': return { level: 'warn', text: t(`Rung ${l.rung} has no coil: its power goes nowhere.`, `Příčka ${l.rung} nemá cívku: její proud nikam nevede.`) };
        case 'always': return { level: 'warn', text: t(`Rung ${l.rung} has no contact: its coil is on all the time.`, `Příčka ${l.rung} nemá kontakt: její cívka je zapnutá pořád.`) };
        case 'twice': return { level: 'warn', text: t(`${l.v} has a coil in rungs ${l.rungs.join(' and ')}: the last one wins. Join them into one rung.`, `${l.v} má cívku v příčkách ${l.rungs.join(' a ')}: vyhraje ta poslední. Spoj je do jedné příčky.`) };
        case 'mixed': return { level: 'warn', text: t(`${l.v} has a plain coil and Set or Reset as well: the coil overwrites it every scan. Use one or the other.`, `${l.v} má obyčejnou cívku a k tomu Set nebo Reset: cívka ho každý cyklus přepíše. Použij jedno, nebo druhé.`) };
        case 'instance': return { level: 'warn', text: t(`${l.v} is used by two blocks: give each its own name.`, `${l.v} používají dva bloky: dej každému vlastní jméno.`) };
      }
      return null;
    },
    running: t('Running. The live path is lit: follow it to see what stops it.', 'Běží. Živá cesta svítí: jdi po ní a uvidíš, kde se zastaví.'),
    key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') goBack();
      else if (e.ctrlKey || e.metaKey || e.altKey) return false;
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) delSel();
      else if (e.key === 'Escape' && arm) setArm(null);
      else return false;
      return true;
    },
    destroy: () => stopDrag?.(),
  };
}
