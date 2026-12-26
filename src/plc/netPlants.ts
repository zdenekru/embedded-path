/** Machines whose devices are worked over the network (Modbus TCP): the vacuum chamber with pump P1 and valve Y1. */

import { t } from '../i18n';
import { atSpeed, pumpRegs, toward, valveGoal, valveRegs, type Pump } from '../net/devices';
import type { NetVar } from '../net/net';
import { R, T, button, lamp, type PlantState, type Plant } from './plants';

export const AIR = 1013;
const pump = (s: PlantState): Pump => ({ run: s.run, speed: s.speed, trip: s.trip, lim: s.lim, p: s.p });

const vars: NetVar[] = [
  { v: 'AtSpeed', dir: 'in', what: t('P1 turns at full speed', 'P1 běží na plné otáčky'), node: 'P1', addr: 1, bit: 1, on: 1 }, // i18n-ignore (program text)
  { v: 'Vacuum', dir: 'in', what: t('pressure in the chamber is below the limit', 'tlak v komoře je pod mezí'), node: 'P1', addr: 1, bit: 3, on: 1 }, // i18n-ignore (program text)
  { v: 'Closed', dir: 'in', what: t('Y1 is fully closed', 'Y1 je úplně zavřený'), node: 'Y1', addr: 3, bit: 0, on: 1 }, // i18n-ignore (program text)
  { v: 'Pump', dir: 'out', what: t('run P1', 'zapnout P1'), node: 'P1', addr: 0, bit: 0, on: 1 }, // i18n-ignore (program text)
  { v: 'Valve', dir: 'out', what: t('open Y1 fully', 'úplně otevřít Y1'), node: 'Y1', addr: 0, bit: 0, on: 1000 }, // i18n-ignore (program text)
];

const small = (key: string, x: number, y: number, w: number, on: boolean, text: string): string => `<g data-ctl="${key}" class="pl-ctl">${R(x, y, w, 22, on ? '#c0392b' : '#5d666d', 'rx="5"')}<text x="${x + w / 2}" y="${y + 15}" font-size="10" font-weight="600" fill="#fff" text-anchor="middle">${text}</text></g>`;

/**
 * P1 pumps chamber C1 down through Y1. The pump needs a moment to get to speed; if it stands while the
 * valve is still open to a chamber under vacuum, its oil is drawn back in.
 */
export function vacuumChamber(id: string): Plant {
  return {
    id,
    title: t('Vacuum chamber', 'Vakuová komora'),
    inputs: [{ n: 1, sym: 'S1', name: t('button START (NO)', 'tlačítko START (spínací)') }, { n: 2, sym: 'S2', name: t('button STOP (NC)', 'tlačítko STOP (rozpínací)') }],
    outputs: [{ n: 1, sym: 'H1', name: t('green: under vacuum', 'zelená: vakuum') }],
    controls: [
      { key: 's1', label: 'S1 START', kind: 'hold' }, { key: 's2', label: 'S2 STOP', kind: 'hold' },
      { key: 'vent', label: t('let air into the chamber', 'napustit do komory vzduch'), kind: 'hold' }, { key: 'trip', label: t('break the pump down', 'porucha vývěvy'), kind: 'tap' },
    ],
    net: {
      vars,
      models: { P1: 'pump', Y1: 'valve' },
      regs: (s, node) => (node === 'P1' ? pumpRegs(pump(s)) : node === 'Y1' ? valveRegs(s.sp, s.at, s.ctl) : new Map()),
      write(s, node, addr, value) {
        if (node === 'P1') s[addr === 0 ? 'run' : 'lim'] = value;
        else if (node === 'Y1') s[addr === 0 ? 'sp' : 'ctl'] = value;
      },
    },
    // run, sp, ctl, lim: what was written to the devices; at: where the valve is, 0.1 %; p: pressure, mbar.
    fresh: () => ({ run: 0, speed: 0, trip: 0, lim: 100, sp: 0, ctl: 1, at: 0, p: AIR, turn: 0, bad: 0 }),
    read: (s) => [Boolean(s.s1), !s.s2],
    step(s, _out, dt) {
      s.speed = s.run && !s.trip ? Math.min(1, s.speed + dt / 3000) : Math.max(0, s.speed - dt / 8000);
      s.turn = (s.turn + s.speed * dt * 0.7) % 360;
      s.at = toward(s.at, valveGoal({ sp: s.sp, ctl: s.ctl }), dt);
      if (s.vent) s.p += (AIR - s.p) * (dt / 400);
      s.p = Math.max(1, s.p * (1 - (s.at / 1000) * s.speed * (dt / 1200)));
      if (s.speed < 0.3 && s.at > 50 && s.p < 500) s.bad = 1;
    },
    fault: (s) => (s.bad ? t('The pump stood while the valve was still open: the vacuum drew its oil into the chamber.', 'Vývěva stála a ventil byl ještě otevřený: vakuum nasálo její olej do komory.') : null),
    draw(s, out) {
      const under = s.p * 10 < s.lim;
      const hollow = Math.max(0, 1 - Math.log10(s.p) / Math.log10(AIR));
      const shade = `rgb(${Math.round(207 - 170 * hollow)},${Math.round(227 - 165 * hollow)},${Math.round(239 - 130 * hollow)})`;
      const leaf = (s.at / 1000) * 90;
      let g = R(14, 10, 372, 230, '#dfe2e4', 'rx="8" stroke="#8d9296"');
      // Pump – valve – chamber on one pipe.
      g += R(96, 60, 150, 16, '#aeb6bc', 'stroke="#59616a"');
      g += R(34, 40, 66, 56, s.trip ? '#a33b32' : s.run ? '#4f86b8' : '#7d868d', 'rx="6" stroke="#333"') + R(44, 96, 46, 7, '#4b4f53')
        + `<circle cx="67" cy="68" r="17" fill="#dfe6eb" stroke="#333"/><g transform="rotate(${s.turn.toFixed(0)} 67 68)"><rect x="65" y="54" width="4" height="28" fill="#333"/><rect x="53" y="66" width="28" height="4" fill="#333"/></g>`
        + T(67, 34, `P1 · ${Math.round(s.speed * 100)} %`, 'pl-s') + T(67, 116, s.trip ? t('broken down', 'porucha') : atSpeed({ speed: s.speed }) ? t('at speed', 'plné otáčky') : s.run ? t('running up', 'rozbíhá se') : s.speed > 0 ? t('running down', 'dobíhá') : t('stands', 'stojí'));
      g += R(152, 48, 34, 40, '#eceded', 'rx="4" stroke="#59616a"') + `<circle cx="169" cy="68" r="13" fill="${shade}" stroke="#59616a"/><rect x="167" y="55" width="4" height="26" fill="#2f73b8" transform="rotate(${leaf.toFixed(0)} 169 68)"/>`
        + T(169, 34, `Y1 · ${(s.at / 10).toFixed(0)} %`, 'pl-s') + T(169, 116, s.at <= 0 ? t('closed', 'zavřený') : s.at >= 1000 ? t('open', 'otevřený') : t('moving', 'v pohybu'));
      g += R(244, 24, 124, 78, shade, 'rx="16" stroke="#333" stroke-width="3"') + R(262, 50, 88, 24, '#14212c', 'rx="3"')
        + `<text x="306" y="67" font-size="14" font-weight="700" fill="${s.bad ? '#ff8a80' : '#8df0a0'}" text-anchor="middle">${s.p >= 100 ? s.p.toFixed(0) : s.p.toFixed(1)} mbar</text>` + T(306, 116, s.bad ? t('oil in the chamber!', 'v komoře je olej!') : under ? t('C1 · vacuum', 'C1 · vakuum') : t('C1 · chamber', 'C1 · komora'));
      g += '<line x1="30" y1="128" x2="370" y2="128" stroke="#b4b9bd"/>';
      g += button('s1', 64, 164, 'green', Boolean(s.s1), 'S1', 'START') + button('s2', 134, 164, 'red', Boolean(s.s2), 'S2', 'STOP (NC)') + lamp(204, 164, 'green', out[0], 'H1', t('vacuum', 'vakuum')); // i18n-ignore (as printed)
      g += small('vent', 252, 144, 118, Boolean(s.vent), t('let air in', 'napustit vzduch')) + small('trip', 252, 176, 118, Boolean(s.trip), s.trip ? t('mend P1', 'opravit P1') : t('break P1 down', 'porucha P1'));
      return g;
    },
  };
}

const quietVars: NetVar[] = [
  ...vars,
  { v: 'Online', dir: 'in', link: true, what: t('P1 answers', 'P1 odpovídá'), node: 'P1', addr: 0, bit: 0, on: 1 }, // i18n-ignore (program text)
];
const quietSets: NetVar[] = [
  { v: 'WatchY1', dir: 'set', what: t('Y1 shuts after so many seconds of silence', 'Y1 se zavře po tolika sekundách ticha'), node: 'Y1', addr: 4, bit: 0, on: 3 }, // i18n-ignore (program text)
  { v: 'WatchP1', dir: 'set', what: t('P1 stops after so many seconds of silence', 'P1 se zastaví po tolika sekundách ticha'), node: 'P1', addr: 5, bit: 0, on: 5 }, // i18n-ignore (program text)
];

/** The same chamber with watchdogs in both devices, a lamp for a silent pump, and two cables to pull out. */
export function quietChamber(id: string): Plant {
  const base = vacuumChamber(id);
  const net = base.net!;
  const silent = (s: PlantState, node: string): boolean => Boolean(s.cutA || (node === 'P1' && s.cutP));
  return {
    ...base,
    outputs: [...base.outputs, { n: 2, sym: 'H2', name: t('yellow: P1 is silent', 'žlutá: P1 mlčí') }],
    controls: [...base.controls, { key: 'cutP', label: t('pull out P1’s network cable', 'vytáhnout síťový kabel P1'), kind: 'tap' }, { key: 'cutA', label: t('pull out A1’s network cable', 'vytáhnout síťový kabel A1'), kind: 'tap' }],
    net: {
      ...net,
      vars: quietVars,
      sets: quietSets,
      silent,
      hear(s, node) {
        s[node === 'P1' ? 'quietP' : 'quietY'] = 0;
      },
      regs: (s, node) => (node === 'P1' ? pumpRegs({ ...pump(s), dog: s.dogP }) : node === 'Y1' ? valveRegs(s.sp, s.at, s.ctl, s.dogY) : new Map()),
      write(s, node, addr, value) {
        if (node === 'P1' && addr === 5) s.dogP = value;
        else if (node === 'Y1' && addr === 4) s.dogY = value;
        else net.write(s, node, addr, value);
      },
    },
    fresh: () => ({ ...base.fresh(), cutP: 0, cutA: 0, dogP: 0, dogY: 0, quietP: 0, quietY: 0 }),
    step(s, out, dt, volts) {
      s.quietP += dt;
      s.quietY += dt;
      if (s.dogP && s.quietP > s.dogP * 1000) s.run = 0;
      if (s.dogY && s.quietY > s.dogY * 1000) s.sp = 0;
      base.step(s, out, dt, volts);
    },
    draw(s, out) {
      const plug = (key: string, y: number, off: boolean, name: string): string => small(key, 252, y, 118, off, off ? t(`plug ${name} in again`, `zapojit ${name}`) : t(`pull ${name}’s cable`, `vytáhnout ${name}`));
      return base.draw(s, out).replace(/<g data-ctl="(vent|trip)"/g, '<g data-ctl="$1" transform="translate(0 -11)"')
        + plug('cutP', 189, Boolean(s.cutP), 'P1') + plug('cutA', 213, Boolean(s.cutA), 'A1')
        + `<circle cx="44" cy="226" r="8" fill="${out[1] ? '#ffd23c' : '#6b5a1c'}" stroke="#111"/><text x="58" y="230" class="pl-s">H2 · ${t('P1 is silent', 'P1 mlčí')}</text>`;
    },
  };
}
