/**
 * The Function Block half of the Code window: a sheet with blocks and lines. A block is put down
 * from the palette and dragged about; a line is drawn from pin to pin, by dragging or with a tap on
 * each end (a phone). What is selected is set up under the palette.
 */

import { t } from '../i18n';
import { iconButton } from '../ui/chrome';
import { fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { playClick } from '../ui/sound';
import type { EditorHost, ProgramEditor } from './editor';
import { GRID, MAX_INS, MAX_MS, MAX_NUM, MAX_PV, SPEC, fbdText, fits, geom, isCounterFb, isTimerFb, lintFbd, newBlock, parseFbd, pinsIn, pinsOut, plan, prune, retype, tidy, type Block, type FbType, type FbdProgram, type Src } from './fbd';
import { FB_LABEL, drawFbd, fbIcon, inAt, instance, outAt, secs, type FbdDraw, type Pt } from './fbdDraw';
import { SCAN_MS } from './ladder';

export const FB_NAMES: Record<FbType, [string, string]> = {
  in: [t('Read', 'Čtení'), t('the value of an input, or of an output as the last scan left it', 'hodnota vstupu, nebo výstupu, jak ho nechal minulý cyklus')],
  out: [t('Write', 'Zápis'), t('puts the value on an output', 'pošle hodnotu na výstup')],
  num: [t('Number', 'Číslo'), t('a number that does not change', 'číslo, které se nemění')],
  not: ['NOT', t('the opposite; the same as a bubble on a pin', 'opak; totéž co kolečko na vývodu')],
  and: ['AND', t('1 when all inputs are 1', '1, když jsou 1 všechny vstupy')],
  or: ['OR', t('1 when at least one input is 1', '1, když je 1 aspoň jeden vstup')],
  xor: ['XOR', t('1 when exactly one of the two is 1', '1, když je 1 právě jeden ze dvou')],
  sr: ['SR', t('S1 switches on, R off; with both S1 wins', 'S1 zapne, R vypne; při obou vyhraje S1')],
  rs: ['RS', t('S switches on, R1 off; with both R1 wins', 'S zapne, R1 vypne; při obou vyhraje R1')],
  r_trig: ['R_TRIG', t('one scan of 1 as CLK goes 0 → 1', 'jeden cyklus 1, když se CLK změní 0 → 1')],
  f_trig: ['F_TRIG', t('one scan of 1 as CLK goes 1 → 0', 'jeden cyklus 1, když se CLK změní 1 → 0')],
  ton: ['TON', t('on-delay: Q once IN has been on for PT', 'zpožděné zapnutí: Q, až je IN zapnuté po dobu PT')],
  tof: ['TOF', t('off-delay: Q stays for PT after IN', 'zpožděné vypnutí: Q zůstane ještě PT po IN')],
  tp: ['TP', t('one pulse, exactly PT long', 'jeden impulz, dlouhý přesně PT')],
  ctu: ['CTU', t('counts the edges of CU; Q from PV on', 'počítá hrany CU; Q od PV výš')],
  ctud: ['CTUD', t('counts up (CU) and down (CD)', 'počítá nahoru (CU) i dolů (CD)')],
  gt: [t('Greater', 'Větší'), t('1 when the upper number is greater', '1, když je horní číslo větší')],
  ge: [t('Greater or equal', 'Větší nebo rovno'), t('1 when the upper number is greater or the same', '1, když je horní číslo větší nebo stejné')],
  lt: [t('Less', 'Menší'), t('1 when the upper number is smaller', '1, když je horní číslo menší')],
  sel: ['SEL', t('picks one of two numbers: IN0 while G is 0, IN1 while it is 1', 'vybere jedno ze dvou čísel: IN0, dokud je G 0, IN1, dokud je 1')],
  limit: ['LIMIT', t('keeps IN between MN and MX', 'udrží IN mezi MN a MX')],
  add: [t('Add', 'Součet'), t('all inputs together', 'všechny vstupy dohromady')],
  sub: [t('Subtract', 'Rozdíl'), t('the upper number minus the lower one', 'horní číslo minus dolní')],
  mul: [t('Multiply', 'Součin'), t('the upper number times the lower one', 'horní číslo krát dolní')],
};

/** Blocks that can take each other's place. */
const FAMILIES: FbType[][] = [['and', 'or', 'xor'], ['sr', 'rs'], ['r_trig', 'f_trig'], ['ton', 'tof', 'tp'], ['ctu', 'ctud'], ['gt', 'ge', 'lt'], ['add', 'sub', 'mul']];

export function fbdEditor(host: EditorHost): ProgramEditor {
  const { def, rig, syms, toast, check } = host;
  const kit = def.fbs ?? [];
  let blocks: Block[] = parseFbd(host.text).blocks;
  let prog: FbdProgram = plan(blocks);
  /** A block's id, or `block/pin` of a line. */
  let sel: string | null = null;
  /** A block from the palette in hand. */
  let arm: FbType | null = null;
  /** The pin a line starts from: `block/o0`, `block/i1`. */
  let from: string | null = null;
  const undo: string[] = [];

  const svg = s('svg', { class: 'fb-svg' });
  const scroll = h('div', { class: 'plc-scroll' }, svg);
  const stage = h('div', { class: 'plc-stage' }, scroll);
  const palette = h('div', { class: 'plc-palette', role: 'toolbar', 'aria-label': t('Blocks', 'Bloky') });
  const inspector = h('div', { class: 'plc-inspector' });
  const undoBtn = iconButton(ICONS.undo, t('Undo (Ctrl+Z)', 'Zpět (Ctrl+Z)'), () => goBack(), { cls: 'small' });

  const byId = (id: string | null): Block | undefined => blocks.find((x) => x.id === id);
  const block = (): Block | undefined => byId(sel);
  /** The input the selected line ends at. */
  const line = (): { x: Block; i: number } | null => {
    const [id, i] = sel?.split('/') ?? [];
    const x = i !== undefined ? byId(id) : undefined;
    return x?.ins[Number(i)]?.from ? { x, i: Number(i) } : null;
  };

  /* ---------------------------------------------------------------- changes */

  function change(f: () => void): void {
    const was = fbdText(blocks);
    f();
    prune(blocks);
    if (fbdText(blocks) !== was) {
      undo.push(was);
      if (undo.length > 80) undo.shift();
    }
    after();
  }
  function goBack(): void {
    const text = undo.pop();
    if (text === undefined) return;
    blocks = parseFbd(text).blocks;
    after();
  }
  function after(): void {
    // The PLC gets a copy: what is dragged about here must not change under its hands.
    prog = plan(blocks);
    if (!block() && !line()) sel = null;
    from = null;
    host.changed();
    draw();
    renderInspector();
    check();
  }

  let pic: FbdDraw = { svg: '', w: 0, h: 0 };
  let live: { net: [Element, string, number][]; io: [Element, Block][]; time: [Element, Block][]; val: [Element, string, number][] } = { net: [], io: [], time: [], val: [] };
  function draw(): void {
    const open = new Set<string>();
    if (from) for (const x of blocks) for (const p of [...x.ins.map((_, i) => `${x.id}/i${i}`), ...pinsOut(x).map((_, i) => `${x.id}/o${i}`)]) if (joins(from, p)) open.add(p);
    pic = drawFbd(prog, { sel, sym: syms, open, from });
    // At least the whole window, so that a block can be put anywhere in it.
    const w = Math.max(pic.w, scroll.clientWidth - 4);
    const hh = Math.max(pic.h, scroll.clientHeight - 6);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(hh));
    svg.setAttribute('viewBox', `0 0 ${w} ${hh}`);
    svg.innerHTML = pic.svg;
    const pair = (x: Element, a: string): [string, number] => {
      const [id, o] = x.getAttribute(a)!.split('.');
      return [id, Number(o)];
    };
    live = {
      net: [...svg.querySelectorAll('[data-net]')].map((x) => [x, ...pair(x, 'data-net')]),
      // Volts are neither on nor off: their terminals stay as they are.
      io: [...svg.querySelectorAll('[data-io]')].map((x): [Element, Block] => [x, byId(x.getAttribute('data-io'))!]).filter(([, x]) => !/^A[IO]1$/.test(x.v)),
      time: [...svg.querySelectorAll('[data-live]')].map((x) => [x, byId(x.getAttribute('data-live'))!]),
      val: [...svg.querySelectorAll('[data-val]')].map((x) => [x, ...pair(x, 'data-val')]),
    };
    palette.querySelectorAll('[data-pal]').forEach((b) => b.classList.toggle('on', b.getAttribute('data-pal') === arm));
    stage.classList.toggle('armed', Boolean(arm));
    undoBtn.disabled = !undo.length;
    host.paint();
  }
  function select(id: string | null): void {
    sel = id;
    from = null;
    draw();
    renderInspector();
    check();
  }
  function setArm(x: FbType | null): void {
    arm = x;
    if (arm) sel = from = null;
    draw();
    renderInspector();
    check();
  }

  /** The terminals a reading or a writing block can stand for. */
  function terminals(x: FbType): string[] {
    const outs = def.plant.outputs.map((p) => `DO${p.n}`);
    const num = kit.includes('num');
    const nets = (dir: 'in' | 'out'): string[] => (def.plant.net?.vars ?? []).filter((v) => v.dir === dir).map((v) => v.v);
    return x === 'in'
      ? [...def.plant.inputs.map((p) => `DI${p.n}`), ...(num && def.plant.ain ? ['AI1'] : []), ...nets('in'), ...outs, ...nets('out')]
      : [...outs, ...nets('out'), ...(num && def.plant.aout ? ['AO1'] : [])];
  }

  /** Puts the block in hand down with its middle at p. */
  function put(kind: FbType, p: Pt): void {
    arm = null;
    change(() => {
      const x = newBlock(kind, blocks);
      const g = geom(x);
      x.x = snap(p.x - g.w / 2);
      x.y = snap(p.y - g.h / 2);
      if (kind === 'in' || kind === 'out') x.v = terminals(kind).find((v) => !blocks.some((y) => y.t === kind && y.v === v)) ?? terminals(kind)[0] ?? '';
      blocks.push(x);
      sel = x.id;
    });
    playClick();
  }
  const snap = (v: number): number => Math.max(0, Math.round(v / GRID) * GRID);

  /* ---------------------------------------------------------------- pins and lines */

  const pinOf = (key: string): { id: string; side: string; i: number } => {
    const [id, p] = key.split('/');
    return { id, side: p[0], i: Number(p.slice(1)) };
  };
  /** Whether a line may run between these two pins, whichever is which. */
  function joins(a: string, z: string): boolean {
    const [p, q] = [pinOf(a), pinOf(z)];
    if (p.side === q.side) return false;
    const [o, i] = p.side === 'o' ? [p, q] : [q, p];
    return fits(blocks, { id: o.id, o: o.i }, i.id, i.i);
  }
  function join(a: string, z: string): void {
    const [p, q] = [pinOf(a), pinOf(z)];
    const [o, i] = p.side === 'o' ? [p, q] : [q, p];
    change(() => {
      const pin = byId(i.id)!.ins[i.i];
      pin.from = { id: o.id, o: o.i };
      sel = null;
    });
    playClick();
  }
  /** Why it cannot be joined, for whoever tried. */
  function refuse(a: string, z: string): void {
    const [p, q] = [pinOf(a), pinOf(z)];
    if (a === z || (p.id === q.id && p.side === q.side)) return;
    toast(p.side === q.side
      ? t('A line runs from an output (right) to an input (left).', 'Čára vede z výstupu (vpravo) do vstupu (vlevo).')
      : t('These two do not match: one carries yes or no, the other a number.', 'Tyhle dva k sobě nejdou: jeden nese ano/ne, druhý číslo.'));
  }
  const pinAt = (key: string): Pt => {
    const p = pinOf(key);
    const x = byId(p.id)!;
    return p.side === 'o' ? outAt(x, p.i) : inAt(x, p.i);
  };
  /** The pin nearest to a point, those that fit first. */
  function nearPin(p: Pt, reach: number, to?: string): string | null {
    let best: string | null = null;
    let low = reach;
    for (const x of blocks) {
      for (const key of [...x.ins.map((_, i) => `${x.id}/i${i}`), ...pinsOut(x).map((_, i) => `${x.id}/o${i}`)]) {
        const q = pinAt(key);
        const d = Math.hypot(q.x - p.x, q.y - p.y) + (to && !joins(to, key) ? reach / 2 : 0);
        if (d < low) [low, best] = [d, key];
      }
    }
    return best;
  }

  /* ---------------------------------------------------------------- palette and what is selected */

  for (const x of kit) {
    const [name, what] = FB_NAMES[x];
    const b = h('button', { type: 'button', class: 'plc-pal', 'data-pal': x, title: `${name}: ${what}` }, fragment(fbIcon(x)), h('span', {}, h('b', {}, name), h('small', {}, what)));
    palette.append(b);
    b.addEventListener('click', (e) => {
      // A mouse has it in hand already on the way down.
      if ((e as PointerEvent).pointerType !== 'mouse') setArm(arm === x ? null : x);
    });
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) carry(e, x, arm === x);
    });
  }

  const pinName = (x: Block, i: number): string => {
    const p = pinsIn(x)[i];
    return p.name || (x.ins.length > 1 ? `${t('input', 'vstup')} ${i + 1}` : t('input', 'vstup'));
  };
  const nameOf = (src: Src): string => {
    const x = byId(src.id)!;
    if (x.t === 'in') return x.v || '?';
    if (x.t === 'num') return String(x.k);
    const o = pinsOut(x)[src.o].name;
    return `${instance(blocks, x) || FB_LABEL[x.t]}${o ? `.${o}` : ''}`;
  };
  function renderInspector(): void {
    const x = block();
    const l = line();
    inspector.classList.toggle('empty', !x && !l);
    const btn = (act: string, text: string, cls = ''): string => `<button type="button" class="btn small ${cls}" data-act="${act}">${text}</button>`;
    if (arm) {
      inspector.innerHTML = `<p class="muted small">${t('Tap the sheet where the block should stand.', 'Klepni na list tam, kde má blok stát.')}</p><div class="plc-btns">${btn('cancel', t('Cancel', 'Zrušit'))}</div>`;
      return;
    }
    if (from) {
      inspector.innerHTML = `<p class="muted small">${t('Tap the pin where the line should end: the green ones fit.', 'Klepni na vývod, kde má čára končit: hodí se ty zelené.')}</p><div class="plc-btns">${btn('cancel', t('Cancel', 'Zrušit'))}</div>`;
      return;
    }
    if (l) {
      const p = l.x.ins[l.i];
      const bool = pinsIn(l.x)[l.i].kind === 'b';
      const to = l.x.t === 'out' ? l.x.v || '?' : `${instance(blocks, l.x) || FB_LABEL[l.x.t]} ${pinName(l.x, l.i)}`;
      inspector.innerHTML = `<h4>${t('Line', 'Čára')} ${esc(nameOf(p.from!))} → ${esc(to)}</h4><p class="muted small">${prog.back.has(sel!) ? t('It runs back, so it brings the value of the last scan.', 'Vede zpátky, takže přináší hodnotu z minulého cyklu.') : t('It brings the value from left to right.', 'Přináší hodnotu zleva doprava.')}</p><div class="plc-btns">${bool ? btn('neg', p.neg ? t('Take the bubble off', 'Sundat kolečko') : t('Turn over (bubble)', 'Obrátit (kolečko)')) : ''}${btn('del', t('Delete', 'Smazat'), 'danger')}</div>`;
      return;
    }
    if (!x) {
      inspector.innerHTML = `<p class="muted small">${t('Pick a block, then tap the sheet. Join two pins by dragging from one to the other, or tap one and then the other. Tap a block or a line to set it up.', 'Vyber blok a klepni na list. Dva vývody spojíš tažením, nebo klepni na jeden a pak na druhý. Klepnutím na blok nebo čáru je nastavíš.')}</p>${blocks.length > 1 ? `<div class="plc-btns">${btn('tidy', t('Tidy up', 'Uspořádat'))}</div>` : ''}`;
      return;
    }
    const [name, what] = FB_NAMES[x.t];
    const label = instance(blocks, x) || x.v;
    let out = `<h4>${esc(name)}${label ? ` · ${label}` : ''}</h4><p class="muted small">${what}</p>`;
    const like = FAMILIES.find((f) => f.includes(x.t))?.filter((y) => y === x.t || kit.includes(y)) ?? [];
    if (like.length > 1) out += `<div class="plc-kinds">${like.map((y) => `<button type="button" class="plc-kind${y === x.t ? ' on' : ''}" data-kind="${y}" title="${esc(FB_NAMES[y][0])}">${fbIcon(y)}</button>`).join('')}</div>`;
    if (x.t === 'in' || x.t === 'out') {
      out += `<div class="cab-lbl">${x.t === 'in' ? t('Reads', 'Čte') : t('Writes to', 'Zapisuje do')}</div><div class="plc-chips">${terminals(x.t).map((v) => `<button type="button" class="plc-chip${x.v === v ? ' on' : ''}" data-v="${v}"><b>${v}</b>${syms[v] ? `<small>${syms[v]}</small>` : ''}</button>`).join('')}</div>`;
    }
    const field = (text: string, val: number, step: number, unit: string, min = '0'): string => `<div class="cab-lbl">${text}</div><div class="plc-num"><button type="button" class="btn small" data-step="-${step}" aria-label="${t('less', 'méně')}">−</button><input type="number" inputmode="decimal" ${min ? `min="${min}"` : ''} step="any" value="${val}" data-num aria-label="${text}"><span>${unit}</span><button type="button" class="btn small" data-step="${step}" aria-label="${t('more', 'více')}">+</button></div>`;
    if (isTimerFb(x.t)) out += field(t('Preset time PT', 'Nastavený čas PT'), x.k / 1000, 0.5, 's');
    if (isCounterFb(x.t)) out += field(t('Preset value PV', 'Předvolba PV'), x.k, 1, '');
    if (x.t === 'num') out += field(t('Value', 'Hodnota'), x.k, 1, '', '');
    const bools = x.ins.map((_, i) => i).filter((i) => pinsIn(x)[i].kind === 'b' && x.t !== 'not');
    if (bools.length) out += `<div class="cab-lbl">${t('Turned over (bubble)', 'Obrácené (kolečko)')}</div><div class="plc-chips">${bools.map((i) => `<button type="button" class="plc-chip${x.ins[i].neg ? ' on' : ''}" data-neg="${i}" aria-pressed="${x.ins[i].neg}" title="${t('Turn this input over', 'Obrátit tenhle vstup')}"><b>○ ${pinName(x, i)}</b></button>`).join('')}</div>`;
    const grow = SPEC[x.t].grows ? `${x.ins.length < MAX_INS ? btn('more', t('+ input', '+ vstup')) : ''}${x.ins.length > 2 ? btn('less', t('− input', '− vstup')) : ''}` : '';
    inspector.innerHTML = `${out}<div class="plc-btns">${grow}${btn('del', t('Delete', 'Smazat'), 'danger')}</div>`;
  }
  const esc = (x: string): string => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  inspector.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (!b) return;
    const x = block();
    const l = line();
    const act = b.dataset.act;
    if (act === 'cancel') {
      from = null;
      setArm(null);
    } else if (act === 'tidy') change(() => tidy(blocks));
    else if (act === 'del') delSel();
    else if (act === 'neg' && l) change(() => (l.x.ins[l.i].neg = !l.x.ins[l.i].neg));
    else if (!x) return;
    else if (b.dataset.v) change(() => (x.v = b.dataset.v!));
    else if (b.dataset.kind) change(() => retype(blocks, x, b.dataset.kind as FbType));
    else if (b.dataset.step) change(() => setNum(x, (isTimerFb(x.t) ? x.k / 1000 : x.k) + Number(b.dataset.step)));
    else if (b.dataset.neg) change(() => (x.ins[Number(b.dataset.neg)].neg = !x.ins[Number(b.dataset.neg)].neg));
    else if (act === 'more') change(() => x.ins.push({ from: null, neg: false }));
    else if (act === 'less') {
      change(() => {
        // An open pin goes first, else the lowest.
        const i = x.ins.map((p) => Boolean(p.from)).lastIndexOf(false);
        x.ins.splice(i >= 0 ? i : x.ins.length - 1, 1);
      });
    }
  });
  inspector.addEventListener('change', (ev) => {
    const x = block();
    const f = ev.target as HTMLInputElement;
    if (x && f.dataset.num !== undefined) change(() => setNum(x, Number(f.value.replace(',', '.'))));
  });
  function setNum(x: Block, v: number): void {
    const y = Number.isFinite(v) ? v : 0;
    if (isTimerFb(x.t)) x.k = Math.min(MAX_MS, Math.max(0, Math.round((y * 1000) / SCAN_MS) * SCAN_MS));
    else if (isCounterFb(x.t)) x.k = Math.min(MAX_PV, Math.max(0, Math.round(y)));
    else x.k = Math.min(MAX_NUM, Math.max(-MAX_NUM, Number(y.toFixed(4))));
  }
  function delSel(): void {
    const l = line();
    const id = sel;
    if (!id) return;
    change(() => {
      if (l) l.x.ins[l.i] = { from: null, neg: false };
      else blocks = blocks.filter((x) => x.id !== id);
      sel = null;
    });
  }

  /* ---------------------------------------------------------------- pointer */

  const toSheet = (e: { clientX: number; clientY: number }): Pt => {
    const box = svg.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  let stopDrag: (() => void) | null = null;
  function follow(move: (e: PointerEvent) => void, end: (e: PointerEvent, ok: boolean) => void, clean: () => void = () => {}): void {
    stopDrag?.();
    const up = (e: PointerEvent): void => {
      stopDrag?.();
      end(e, true);
    };
    const cancel = (e: PointerEvent): void => {
      stopDrag?.();
      end(e, false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    stopDrag = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      stopDrag = null;
      clean();
    };
  }

  /** The mouse went down on a block in the palette: a click takes it in hand, a drag puts it where it is let go. */
  function carry(e: PointerEvent, x: FbType, wasOn: boolean): void {
    e.preventDefault();
    let ghost: HTMLElement | null = null;
    const [x0, y0] = [e.clientX, e.clientY];
    follow(
      (ev) => {
        if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        if (!ghost) {
          setArm(x);
          ghost = h('div', { class: 'plc-ghost' }, fragment(fbIcon(x)));
          document.body.append(ghost);
        }
        ghost.style.transform = `translate(${ev.clientX - 26}px, ${ev.clientY - 18}px)`;
      },
      (ev, ok) => {
        if (!ghost) {
          if (ok) setArm(wasOn ? null : x);
          return;
        }
        ghost.remove();
        const box = scroll.getBoundingClientRect();
        if (ok && ev.clientX > box.left && ev.clientX < box.right && ev.clientY > box.top && ev.clientY < box.bottom) put(x, toSheet(ev));
        else setArm(null);
      },
      () => ghost?.remove(),
    );
  }

  /** A line in hand, from a pin to wherever the pointer is. A line already at an input comes off with it. */
  function pull(e: PointerEvent, start: string): void {
    const p = pinOf(start);
    const was = p.side === 'i' ? byId(p.id)!.ins[p.i].from : null;
    const end0 = was ? `${was.id}/o${was.o}` : start;
    const [x0, y0] = [e.clientX, e.clientY];
    let wire: SVGElement | null = null;
    let to: string | null = null;
    follow(
      (ev) => {
        if (!wire && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        if (!wire) {
          from = end0;
          sel = null;
          draw();
          if (was) svg.querySelector(`[data-line="${p.id}/${p.i}"]`)?.classList.add('gone');
          wire = s('path', { class: 'fb-pull' });
          svg.append(wire);
        }
        const q = toSheet(ev);
        to = nearPin(q, 26, end0);
        if (to && !joins(end0, to)) to = null;
        const a = pinAt(end0);
        const z = to ? pinAt(to) : q;
        wire.setAttribute('d', `M${a.x} ${a.y}L${z.x} ${z.y}`);
        wire.classList.toggle('ok', Boolean(to));
      },
      (ev, ok) => {
        if (!wire) {
          if (ok) tapPin(start);
          return;
        }
        from = null;
        if (!ok) return draw();
        if (was && to === start) return draw();
        if (to) {
          if (was) moveEnd(p, was, end0, to);
          else join(end0, to);
          return;
        }
        if (was) {
          change(() => (byId(p.id)!.ins[p.i].from = null));
          return;
        }
        const miss = nearPin(toSheet(ev), 16);
        if (miss) refuse(end0, miss);
        draw();
        renderInspector();
      },
    );
  }
  function moveEnd(p: { id: string; i: number }, was: Src, end0: string, to: string): void {
    const pin = byId(p.id)!.ins[p.i];
    pin.from = was;
    const q = pinOf(to);
    const o = pinOf(end0);
    change(() => {
      pin.from = null;
      byId(q.id)!.ins[q.i].from = { id: o.id, o: o.i };
      sel = null;
    });
    playClick();
  }
  function tapPin(key: string): void {
    if (from && from !== key) {
      if (joins(from, key)) return join(from, key);
      refuse(from, key);
      from = null;
    } else from = from ? null : key;
    sel = null;
    draw();
    renderInspector();
    check();
  }

  /** A block follows the pointer; a tap selects it. */
  function drag(e: PointerEvent, x: Block): void {
    const [x0, y0, bx, by] = [e.clientX, e.clientY, x.x, x.y];
    const before = fbdText(blocks);
    let moved = false;
    follow(
      (ev) => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        moved = true;
        const [nx, ny] = [snap(bx + ev.clientX - x0), snap(by + ev.clientY - y0)];
        if (nx === x.x && ny === x.y) return;
        [x.x, x.y] = [nx, ny];
        sel = x.id;
        prog = plan(blocks);
        draw();
      },
      (_ev, ok) => {
        if (!moved) {
          if (ok) select(x.id);
          return;
        }
        if (!ok) [x.x, x.y] = [bx, by];
        else if (fbdText(blocks) !== before) undo.push(before);
        after();
      },
    );
  }

  const blockAt = (e: Event): Block | undefined => byId((e.target as Element).closest('[data-fb]')?.getAttribute('data-fb') ?? null);
  const reach = (e: PointerEvent | TouchEvent): number => ('pointerType' in e && e.pointerType === 'mouse' ? 9 : 17);
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || arm) return;
    const pin = nearPin(toSheet(e), reach(e), from ?? undefined);
    if (pin) {
      e.preventDefault();
      return pull(e, pin);
    }
    const x = blockAt(e);
    if (!x) return;
    e.preventDefault();
    drag(e, x);
  });
  // A finger on a block or a pin moves it; anywhere else it moves the sheet.
  svg.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1 && !arm && (blockAt(e) || nearPin(toSheet(e.touches[0]), reach(e)))) e.preventDefault();
  }, { passive: false });
  svg.addEventListener('contextmenu', (e) => e.preventDefault());
  svg.addEventListener('click', (e) => {
    if (arm) return put(arm, toSheet(e));
    if (blockAt(e) || nearPin(toSheet(e), 17)) return;
    const key = (e.target as Element).closest('[data-line]')?.getAttribute('data-line') ?? null;
    if (key || sel || from) select(key);
  });
  const watch = new ResizeObserver(() => {
    if (scroll.clientWidth) draw();
  });

  return {
    side: [palette, inspector],
    sideTitle: t('Blocks', 'Bloky'),
    label: t('Function block program', 'Program z funkčních bloků'),
    stage,
    undoBtn,
    program: () => plan(structuredClone(blocks)),
    text: () => fbdText(blocks),
    load: (text) => change(() => (blocks = parseFbd(text).blocks)),
    clear() {
      if (!blocks.length) return;
      change(() => (blocks = []));
      toast(t('Program deleted. Undo brings it back.', 'Program smazán. Tlačítko Zpět ho vrátí.'));
    },
    start() {
      after();
      watch.observe(scroll);
    },
    paint(run) {
      const st = rig.fbd?.st;
      const val = (id: string, o: number): number => (run ? st?.[id]?.v[o] ?? 0 : 0);
      for (const [x, id, o] of live.net) x.classList.toggle('on', Boolean(val(id, o)));
      for (const [x, y] of live.io) {
        const p = y.ins[0];
        const v = y.t === 'in' ? val(y.id, 0) : p.from ? (p.neg ? Number(run && !val(p.from.id, p.from.o)) : val(p.from.id, p.from.o)) : 0;
        x.classList.toggle('on', Boolean(v));
      }
      const put1 = (x: Element, txt: string): void => {
        if (x.textContent !== txt) x.textContent = txt;
      };
      for (const [x, y] of live.time) put1(x, run ? `ET ${secs(st?.[y.id]?.et ?? 0)}` : '');
      for (const [x, id, o] of live.val) {
        const v = val(id, o);
        put1(x, run ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : '');
      }
    },
    hint() {
      if (arm) return { level: 'info', text: t('Tap the sheet where the block should stand.', 'Klepni na list tam, kde má blok stát.') };
      if (from) return { level: 'info', text: t('Tap the pin where the line should end.', 'Klepni na vývod, kde má čára končit.') };
      const l = lintFbd(blocks);
      const x = l && l.kind !== 'empty' ? byId(l.id)! : null;
      const name = x ? `${FB_LABEL[x.t]}${instance(blocks, x) ? ` ${instance(blocks, x)}` : ''}` : '';
      switch (l?.kind) {
        case 'empty': return { level: 'info', text: t('The sheet is empty. Pick a block and tap the sheet, then join the pins.', 'List je prázdný. Vyber blok a klepni na list, pak pospojuj vývody.') };
        case 'unset': return { level: 'warn', text: t('There is a ? on the sheet: tap that block and choose its terminal.', 'Na listu je ?: klepni na ten blok a vyber mu svorku.') };
        case 'twice': return { level: 'warn', text: t(`${l.v} is written twice: the last one wins. Join both into one block, an OR for example.`, `Do ${l.v} se zapisuje dvakrát: vyhraje ten poslední. Spoj obojí v jednom bloku, třeba OR.`) };
        case 'open': return { level: 'warn', text: x!.t === 'out' ? t(`Nothing leads to ${x!.v}: it stays at 0.`, `Do ${x!.v} nic nevede: zůstane na 0.`) : t(`${name} has an open input (${pinName(x!, l.pin)}): it counts as 0.`, `${name} má volný vstup (${pinName(x!, l.pin)}): počítá se jako 0.`) };
        case 'unused': return { level: 'warn', text: t(`Nothing uses ${x!.v || name}: draw a line from its right side, or delete it.`, `${x!.v || name} nikdo nepoužívá: veď čáru z jeho pravé strany, nebo ho smaž.`) };
      }
      return null;
    },
    running: t('Running. A green line carries a 1, a number stands where it comes out. Follow them to see where it stops.', 'Běží. Zelená čára nese 1, číslo stojí tam, kde vychází. Jdi po nich a uvidíš, kde se to zastaví.'),
    key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') goBack();
      else if (e.ctrlKey || e.metaKey || e.altKey) return false;
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) delSel();
      else if (e.key === 'Escape' && (arm || from)) {
        from = null;
        setArm(null);
      } else return false;
      return true;
    },
    destroy() {
      stopDrag?.();
      watch.disconnect();
    },
  };
}
