/**
 * The Network window of the cabinet: the laptop, the switch and the devices with their cables, a tool
 * that asks for registers (Poll), what went over the wire byte by byte (Traffic), and a notebook for
 * what the player makes of it.
 */

import { t } from '../i18n';
import { h, s } from '../ui/dom';
import { playClick } from '../ui/sound';
import {
  FMTS, FN_NAME, SW_PORTS, alive, ask, cableAt, decode, exText, hex, linkUp, noteOk, noteValue, otherEnd, plug, reach, readKey, unplug, wireAddr,
  type Exchange, type Field, type Fmt, type NetNode, type NetSetup, type NetState, type Note,
} from './net';

export interface NetHost {
  net(): NetState;
  setup: NetSetup;
  notes: Note[];
  /** The switch in the cabinet: null when there is none, else its name and whether it has power. */
  sw(): { name: string; on: boolean } | null;
  /** Something the goals look at is different: save, look again. */
  changed(): void;
  toast(text: string): void;
}
export interface NetPanel {
  el: HTMLElement;
  /** The cabinet changed (power, the switch): look again. */
  refresh(): void;
  destroy(): void;
}

const FMT_NAME: Record<Fmt, string> = {
  s16: t('number with a sign (int16)', 'číslo se znaménkem (int16)'),
  u16: t('number without a sign (uint16)', 'číslo bez znaménka (uint16)'),
  hex: t('hexadecimal', 'šestnáctkově'),
  floatHL: t('float, high half first', 'float, horní půlka první'),
  floatLH: t('float, low half first', 'float, dolní půlka první'),
};
const KEEP = 25;
const W = 400;
const H = 210;

export function netPanel(host: NetHost): NetPanel {
  const { setup, notes } = host;
  let from: string | null = null;
  let drag: { id: number; x: number; y: number; moved: boolean; to: { x: number; y: number } | null; was: boolean } | null = null;
  let tid = 0;
  let log: (Exchange & { fail?: undefined } | { n: number; fail: string })[] = [];
  /** The message shown in Traffic; 0: always the newest. */
  let open = 0;
  let view: 'poll' | 'traffic' = 'poll';
  let last: (Exchange & { typed: number; fail?: undefined }) | { fail: string } | { pong: string } | null = null;
  const power = (): boolean => Boolean(host.sw()?.on);

  /* ------------------------------------------------------------ the plan */
  const svg = s('svg', { class: 'net-plan', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('Network: laptop, switch and devices', 'Síť: notebook, switch a zařízení') });
  const nodeX = (i: number): number => 130 + ((W - 138) * (i + 0.5)) / setup.nodes.length;
  /** Every socket, where it is drawn. */
  const ports = (): { key: string; x: number; y: number }[] => [
    { key: 'pc:lan', x: 64, y: 128 },
    ...(host.sw() ? Array.from({ length: SW_PORTS }, (_, i) => ({ key: `sw:${i + 1}`, x: 160 + i * 36, y: 58 })) : []),
    ...setup.nodes.map((n, i) => ({ key: `${n.id}:lan`, x: nodeX(i), y: 128 })),
  ];
  const portName = (key: string): string => {
    const [id, p] = key.split(':');
    return id === 'pc' ? t('the laptop', 'notebook') : id === 'sw' ? t(`port ${p} of ${host.sw()?.name ?? '?'}`, `port ${p} na ${host.sw()?.name ?? '?'}`) : setup.nodes.find((n) => n.id === id)?.name ?? id;
  };

  function jack(key: string, x: number, y: number, up: number): string {
    const net = host.net();
    const used = Boolean(cableAt(net, key));
    const on = linkUp(net, setup, key, power());
    return `<g class="net-port${from === key ? ' from' : ''}" data-port="${key}"><title>${portName(key)}</title><rect x="${x - 17}" y="${y - 17}" width="34" height="34" fill="transparent"/><rect class="net-jack" x="${x - 11}" y="${y - 9}" width="22" height="18" rx="2"/>`
      + (used ? `<rect class="net-plug" x="${x - 7}" y="${y - 6}" width="14" height="12" rx="1.5"/>` : `<path class="net-hole" d="M${x - 6} ${y - 4}h12v8h-3v2h-6v-2h-3z"/>`)
      + `<circle class="net-led${on ? ' on' : ''}" cx="${x + 15}" cy="${y - 6 * up}" r="2.6"/></g>`;
  }
  function deviceArt(n: NetNode, x: number): string {
    const on = alive(host.net(), n, power());
    const pumping = n.model === 'vacuu' && host.net().pump > 0;
    const art = n.model === 'comet'
      ? `<rect x="${x - 26}" y="142" width="52" height="28" rx="4" class="net-box white"/><rect x="${x - 19}" y="147" width="38" height="13" rx="1.5" fill="${on ? '#b9c8a5' : '#8e9688'}"/><path d="M${x - 14} 165h28" stroke="#9aa3a8" stroke-width="1.5" stroke-dasharray="3 2"/>`
      : `<rect x="${x - 42}" y="142" width="38" height="28" rx="3" fill="#23282c" stroke="#5d666d"/><rect x="${x - 38}" y="146" width="30" height="17" fill="${pumping ? '#2d7fd1' : '#3b5a77'}"/><path d="M${x - 4} 156h12" stroke="#8a949b" stroke-width="3"/><rect x="${x + 8}" y="142" width="36" height="28" rx="12" class="net-box white"/><circle cx="${x + 26}" cy="156" r="7" fill="${pumping ? '#14212c' : '#cfe3ef'}" stroke="#7a858c"/>`;
    return art + `<circle class="net-led${on ? ' on' : ''}" cx="${n.model === 'comet' ? x + 20 : x - 36}" cy="${n.model === 'comet' ? 165 : 167}" r="2"/>`
      + `<text class="net-name" x="${x}" y="183" text-anchor="middle">${n.name} · ${n.desc}</text><text class="net-ip" x="${x}" y="195" text-anchor="middle">${n.ip}</text>`
      + (on ? '' : `<text class="net-dead" x="${x}" y="206" text-anchor="middle">${t('no power', 'bez napájení')}</text>`);
  }
  function drawPlan(): void {
    const net = host.net();
    const sw = host.sw();
    const at = new Map(ports().map((p) => [p.key, p]));
    const line = (a: { x: number; y: number }, b: { x: number; y: number }, cls: string): string => {
      const bend = Math.max(26, Math.abs(a.y - b.y) * 0.55);
      const out = (p: { y: number }): number => (p.y < 100 ? p.y + bend : p.y - bend);
      return `<path class="net-cable ${cls}" d="M${a.x} ${a.y}C${a.x} ${out(a)} ${b.x} ${out(b)} ${b.x} ${b.y}"/>`;
    };
    const cables = net.cables.map((c) => {
      const a = at.get(c.a);
      const b = at.get(c.b);
      return a && b ? line(a, b, linkUp(net, setup, c.a, power()) ? 'on' : '') : '';
    }).join('');
    const start = from ? at.get(from) : null;
    svg.innerHTML = (sw
      ? `<rect x="136" y="10" width="194" height="66" rx="5" fill="#34506b" stroke="#22384c"/><text x="146" y="27" class="net-sw">${sw.name} · PLANET IGS-504HPT</text><circle class="net-led${sw.on ? ' on' : ''}" cx="318" cy="23" r="3"/>` // i18n-ignore (brand name)
        + `<path d="M150 39v-4h127v4" fill="none" stroke="#f0b13c" stroke-width="1.4"/><rect x="196" y="31" width="34" height="8" fill="#34506b"/><text x="213" y="38" class="net-poe" text-anchor="middle">PoE</text>` // i18n-ignore (as printed)
        + Array.from({ length: SW_PORTS }, (_, i) => `<text x="${175 + i * 36}" y="65" class="net-num" text-anchor="middle">${i + 1}</text>`).join('')
        + (sw.on ? '' : `<text class="net-dead" x="336" y="27">${t('no power', 'bez proudu')}</text>`)
      : `<rect x="136" y="10" width="194" height="66" rx="5" class="net-gap"/><text x="233" y="40" class="net-note" text-anchor="middle">${t('no Ethernet switch', 'v rozvaděči zatím není')}</text><text x="233" y="54" class="net-note" text-anchor="middle">${t('in the cabinet yet', 'ethernetový switch')}</text>`)
      + `<rect x="30" y="142" width="68" height="34" rx="3" fill="#23282c" stroke="#5d666d"/><rect x="34" y="146" width="60" height="26" fill="#dfe9f2"/><path d="M39 152h26M39 157h38M39 162h18" stroke="#4c7ea8" stroke-width="2"/><path d="M22 180h84l-6-4h-72z" fill="#5d666d"/>`
      + `<text class="net-name" x="64" y="192" text-anchor="middle">${t('laptop', 'notebook')}</text><text class="net-ip" x="64" y="204" text-anchor="middle">${esc(net.pc.ip)}</text>`
      + setup.nodes.map((n, i) => deviceArt(n, nodeX(i))).join('')
      + cables + [...at.values()].map((p) => jack(p.key, p.x, p.y, p.key.startsWith('sw') ? 1 : -1)).join('')
      + (start && drag?.to ? line(start, drag.to, 'loose') : '');
  }
  const toSvg = (e: PointerEvent): { x: number; y: number } => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const portAt = (p: { x: number; y: number }): string | null => {
    const near = ports().map((q) => ({ k: q.key, d: Math.hypot(q.x - p.x, q.y - p.y) })).sort((a, b) => a.d - b.d)[0];
    return near && near.d < 19 ? near.k : null;
  };
  function join(a: string, b: string): void {
    if (a === b) return;
    if (!plug(host.net(), a, b)) {
      host.toast(t('A cable from the switch back into itself makes a loop: messages would run round in it.', 'Kabel ze switche zpátky do něj samého udělá smyčku: zprávy by v ní běhaly dokola.'));
      return;
    }
    playClick();
    host.changed();
  }
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const port = portAt(toSvg(e));
    if (!port) {
      from = null;
      drawPlan();
      return;
    }
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    if (from && from !== port) {
      // The second tap: this is where the cable goes.
      const a = from;
      from = null;
      join(a, port);
    } else {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, to: null, was: from === port };
      from = port;
    }
    drawPlan();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
    if (!drag.moved) return;
    drag.to = toSvg(e);
    drawPlan();
  });
  const up = (e: PointerEvent): void => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (d.moved) {
      const a = from;
      const b = e.type === 'pointerup' ? portAt(toSvg(e)) : null;
      from = null;
      if (a && b) join(a, b);
    } else if (from && cableAt(host.net(), from)) {
      // A tap on a socket in use pulls its cable out.
      const b = otherEnd(host.net(), from)!;
      host.toast(t(`Cable pulled out: ${portName(from)} – ${portName(b)}`, `Kabel vytažený: ${portName(from)} – ${portName(b)}`));
      unplug(host.net(), from);
      from = null;
      playClick();
      host.changed();
    } else if (d.was) from = null;
    drawPlan();
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);

  /* ------------------------------------------------------------ the form */
  const field = (label: string, input: HTMLElement, cls = ''): HTMLElement => h('label', { class: `net-field ${cls}` }, h('span', {}, label), input);
  const text = (get: () => string, set: (v: string) => void, label: string, mode = 'decimal'): HTMLInputElement => {
    const i = h('input', { type: 'text', inputmode: mode, autocomplete: 'off', spellcheck: 'false', 'aria-label': label });
    i.value = get();
    i.addEventListener('input', () => set(i.value));
    syncs.push(() => {
      if (document.activeElement !== i && i.value !== get()) i.value = get();
    });
    return i;
  };
  const syncs: (() => void)[] = [];
  const net = (): NetState => host.net();
  const whole = (v: string): number => (/^\s*\d+\s*$/.test(v) ? Number(v) : NaN);
  const show = (n: number): string => (Number.isNaN(n) ? '' : String(n));
  const pick = <T extends string>(opts: [T, string][], get: () => T, set: (v: T) => void, label: string): HTMLSelectElement => {
    const el = h('select', { 'aria-label': label }, ...opts.map(([v, x]) => h('option', { value: v }, x)));
    el.value = get();
    el.addEventListener('change', () => set(el.value as T));
    syncs.push(() => void (el.value = get()));
    return el;
  };
  const L = {
    pcIp: t('Laptop’s IP address', 'IP adresa notebooku'), mask: t('Mask', 'Maska'),
    ip: t('IP address', 'IP adresa'), unit: t('Unit', 'Jednotka'), fn: t('Function', 'Funkce'), addr: t('Register', 'Registr'), count: t('How many', 'Kolik'), base: t('Registers counted', 'Registry se počítají'), fmt: t('Show as', 'Zobrazit jako'),
  };
  // The laptop's own address counts at once: some goals look at it.
  const pcRow = h('div', { class: 'net-row net-pc' },
    field(L.pcIp, text(() => net().pc.ip, (v) => { net().pc.ip = v.trim(); host.changed(); }, L.pcIp), 'ip'),
    field(L.mask, text(() => net().pc.mask, (v) => { net().pc.mask = v.trim(); host.changed(); }, L.mask), 'ip'),
  );
  const pumps = setup.nodes.filter((n) => n.model === 'vacuu').map((n) => {
    const b = h('button', { class: 'btn small', type: 'button' });
    b.addEventListener('click', () => {
      net().pump = net().pump ? 0 : Date.now();
      playClick();
      host.changed();
    });
    syncs.push(() => void (b.textContent = net().pump ? t(`${n.name}: stop, let air in`, `${n.name}: zastavit a zavzdušnit`) : t(`${n.name}: START the pump`, `${n.name}: START vývěvy`)));
    return b;
  });
  if (pumps.length) pcRow.append(...pumps);

  const tool = (): NetState['tool'] => net().tool;
  const edit = (f: () => void) => (): void => {
    f();
    host.changed();
  };
  const readBtn = h('button', { class: 'btn small primary net-read', type: 'button' }, t('Read', 'Číst'));
  readBtn.addEventListener('click', () => {
    playClick();
    poll();
    result.scrollIntoView({ block: 'nearest' });
  });
  const pingBtn = h('button', { class: 'btn small', type: 'button', title: t('Is anybody at this address?', 'Je na téhle adrese někdo?') }, 'Ping'); // i18n-ignore (a command's name)
  pingBtn.addEventListener('click', () => {
    const ip = tool().ip.trim();
    const r = reach(net(), setup, power(), ip);
    last = 'fail' in r ? { fail: r.fail } : { pong: t(`${ip} answers: ${r.node.name} is there.`, `${ip} odpovídá: ${r.node.name} tam je.`) };
    playClick();
    renderResult();
  });
  let timer = 0;
  const every = h('input', { type: 'checkbox' });
  every.addEventListener('change', () => {
    clearInterval(timer);
    timer = 0;
    if (!every.checked) return;
    poll();
    timer = window.setInterval(() => poll(), 1000);
  });
  const form = h('div', { class: 'net-form net-row' },
    field(L.ip, text(() => tool().ip, (v) => { tool().ip = v.trim(); host.changed(); }, L.ip), 'ip'), pingBtn, field(L.unit, text(() => show(tool().unit), (v) => { tool().unit = whole(v); }, L.unit, 'numeric'), 'num'),
    field(L.fn, pick([['3', `03 · ${FN_NAME[3]}`], ['4', `04 · ${FN_NAME[4]}`]], () => String(tool().fn) as '3' | '4', (v) => edit(() => (tool().fn = Number(v) as 3 | 4))(), L.fn), 'wide'),
    field(L.base, pick([['0', t('from 0', 'od 0')], ['1', t('from 1', 'od 1')]], () => String(tool().base) as '0' | '1', (v) => edit(() => (tool().base = Number(v) as 0 | 1))(), L.base)),
    field(L.addr, text(() => show(tool().addr), (v) => { tool().addr = whole(v); }, L.addr, 'numeric'), 'num'), field(L.count, text(() => show(tool().count), (v) => { tool().count = whole(v); }, L.count, 'numeric'), 'num'), readBtn, h('label', { class: 'net-every' }, every, h('span', {}, t('every second', 'každou sekundu'))),
  );
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as Element).matches('input[type=text]')) poll();
  });

  function poll(): void {
    const { typed, base, count } = { typed: tool().addr, base: tool().base, count: tool().count };
    const r = ask(net(), setup, power(), Date.now(), ++tid & 0xffff);
    if ('fail' in r) {
      last = { fail: r.fail };
      log = [{ n: tid, fail: r.fail }, ...log].slice(0, KEEP);
    } else {
      last = { ...r, typed };
      log = [r, ...log].slice(0, KEEP);
      const key = readKey(r.node, wireAddr(tool()), count, base);
      if (r.regs && !net().did.includes(key)) {
        net().did.push(key);
        host.changed();
      }
    }
    renderResult();
    renderTraffic();
  }

  const result = h('div', { class: 'net-result', 'aria-live': 'polite' });
  function renderResult(): void {
    if (!last) {
      result.replaceChildren(h('p', { class: 'muted small' }, t('Nothing read yet.', 'Zatím nic přečteného.')));
      return;
    }
    if ('pong' in last) return result.replaceChildren(h('p', { class: 'net-msg good' }, last.pong));
    if (last.fail !== undefined) return result.replaceChildren(h('p', { class: 'net-msg bad' }, last.fail));
    const x = last;
    if (x.ex) return result.replaceChildren(h('p', { class: 'net-msg bad' }, t(`The device answered, but refused: exception ${hex(x.ex)}, ${exText(x.ex)}.`, `Zařízení odpovědělo, ale odmítlo: výjimka ${hex(x.ex)}, ${exText(x.ex)}.`)));
    const vals = decode(x.regs!, tool().fmt);
    const fmt = pick(FMTS.map((f) => [f, FMT_NAME[f]]), () => tool().fmt, (v) => { tool().fmt = v; host.changed(); renderResult(); }, L.fmt);
    syncs.pop(); // drawn anew each time
    result.replaceChildren(
      field(L.fmt, fmt, 'wide'),
      h('table', { class: 'net-regs' },
        h('thead', {}, h('tr', {}, h('th', {}, L.addr), h('th', {}, t('Hex', 'Hex')), h('th', {}, t('Value', 'Hodnota')))),
        h('tbody', {}, ...x.regs!.map((r, i) => {
          const v = vals.find((q) => q.at === i);
          return h('tr', {}, h('td', {}, String(x.typed + i)), h('td', { class: 'mono' }, hex(r, 4)), ...(v ? [h('td', { class: 'val', rowspan: v.size }, v.text)] : []));
        }))),
    );
  }

  /* ------------------------------------------------------------ traffic */
  const traffic = h('div', { class: 'net-traffic' });
  let mark: string | null = null;
  function renderTraffic(): void {
    if (view !== 'traffic') return;
    if (!log.length) {
      traffic.replaceChildren(h('p', { class: 'muted small' }, t('Nothing on the wire yet: read something in the Poll tool.', 'Na kabelu zatím nic nebylo: přečti něco v nástroji Dotaz.')));
      return;
    }
    const cur = log.find((x) => x.n === open) ?? log[0];
    const bytes = (fs: Field[], side: string): HTMLElement => h('div', { class: 'net-bytes' }, h('span', { class: 'net-dir' }, side), ...fs.map((f, i) => {
      const id = `${side}${i}`;
      const b = h('button', { type: 'button', class: `net-f ${f.key}${mark === id ? ' on' : ''}`, title: f.name }, f.bytes.map((x) => hex(x)).join(' '));
      b.addEventListener('click', () => {
        mark = mark === id ? null : id;
        renderTraffic();
        traffic.querySelector('.net-what tr.on')?.scrollIntoView({ block: 'nearest' });
      });
      return b;
    }));
    const what = (fs: Field[], side: string): HTMLElement => h('table', { class: 'net-what' }, h('tbody', {}, ...fs.map((f, i) => h('tr', { class: mark === `${side}${i}` ? 'on' : '' }, h('td', {}, h('i', { class: `net-dot ${f.key}` }), f.name), h('td', { class: 'mono' }, f.bytes.map((x) => hex(x)).join(' ')), h('td', {}, f.text)))));
    const detail = cur.fail !== undefined
      ? [h('p', { class: 'net-msg bad' }, cur.fail), h('p', { class: 'muted small' }, t('There was no connection, so no Modbus went over the wire.', 'Spojení nevzniklo, takže po kabelu žádný Modbus nešel.'))]
      : [h('h4', {}, t('Question', 'Dotaz')), bytes(cur.req, '→'), what(cur.req, '→'), h('h4', {}, t('Answer', 'Odpověď')), bytes(cur.res, '←'), what(cur.res, '←')];
    traffic.replaceChildren(
      h('div', { class: 'net-log', role: 'listbox', 'aria-label': t('Messages', 'Zprávy') }, ...log.map((x) => {
        const b = h('button', { type: 'button', role: 'option', 'aria-selected': String(x === cur), class: `net-line${x === cur ? ' on' : ''}${x.fail !== undefined || x.ex ? ' bad' : ''}` }, `${x.n} · ${x.fail !== undefined ? t('no connection', 'bez spojení') : x.ex ? t(`exception ${hex(x.ex)}`, `výjimka ${hex(x.ex)}`) : t(`${x.regs!.length} reg.`, `${x.regs!.length} reg.`)}`);
        b.addEventListener('click', () => {
          open = x === log[0] ? 0 : x.n;
          mark = null;
          renderTraffic();
        });
        return b;
      })),
      h('div', { class: 'net-detail' }, ...detail),
    );
  }

  /* ------------------------------------------------------------ the notebook */
  const noteEls = notes.map((n) => {
    const input = text(() => net().notes[n.id] ?? '', (v) => { net().notes[n.id] = v; host.changed(); }, n.label);
    const mark2 = h('span', { class: 'net-mark', 'aria-live': 'polite' });
    const row = h('label', { class: 'net-noterow' }, h('span', {}, n.label), h('span', { class: 'net-noteval' }, input, h('span', {}, n.unit), mark2));
    syncs.push(() => {
      const ok = noteOk(net(), n);
      const wrong = !ok && noteValue(net().notes[n.id]) !== null;
      row.className = `net-noterow${ok ? ' ok' : wrong ? ' wrong' : ''}`;
      mark2.textContent = ok ? '✓' : wrong ? '✗' : '';
      mark2.title = wrong ? t('that is not it', 'to není ono') : '';
    });
    return row;
  });

  /* ------------------------------------------------------------ all of it */
  const pollBox = h('div', {}, form, result);
  const tabBtns = ([['poll', t('Poll tool', 'Dotaz')], ['traffic', t('Traffic', 'Provoz na síti')]] as const).map(([v, label]) => {
    const b = h('button', { type: 'button', class: `tab net-tab-${v}` }, label);
    b.addEventListener('click', () => {
      view = v;
      layout();
    });
    return { b, v };
  });
  const body = h('div', { class: 'net-body' });
  function layout(): void {
    for (const { b, v } of tabBtns) {
      b.classList.toggle('on', v === view);
      b.setAttribute('aria-pressed', String(v === view));
    }
    body.replaceChildren(view === 'poll' ? pollBox : traffic);
    renderTraffic();
  }
  const el = h('div', { class: 'net-slot' }, h('div', { class: 'net-in' },
    h('div', { class: 'net-top' }, svg, pcRow),
    h('div', { class: 'view-tabs net-tabs', role: 'toolbar', 'aria-label': t('Tools', 'Nástroje') }, ...tabBtns.map((x) => x.b)),
    body,
    ...(notes.length ? [h('div', { class: 'net-notes' }, h('b', {}, t('Notebook', 'Zápisník')), ...noteEls)] : []),
  ));
  function refresh(): void {
    drawPlan();
    for (const f of syncs) f();
  }
  layout();
  renderResult();
  refresh();

  return { el, refresh, destroy: () => clearInterval(timer) };
}

const esc = (x: string): string => x.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
