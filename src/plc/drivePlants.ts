/** Machines with contactors in front of the PLC's outputs: a motor starter that answers back, a trolley between two limit switches, a guarded cell behind a safety relay. */

import { t } from '../i18n';
import { R, T, button, horn, lamp, motor, type Control, type Plant } from './plants';

/** A small button that breaks or mends something. */
const tryIt = (key: string, x: number, y: number, w: number, on: boolean, off: string, onTxt: string): string => `<g data-ctl="${key}" class="pl-ctl">${R(x, y, w, 20, on ? '#c0392b' : '#5d666d', 'rx="5"')}<text x="${x + w / 2}" y="${y + 14}" font-size="10" font-weight="600" fill="#fff" text-anchor="middle">${on ? onTxt : off}</text></g>`;
const panelBox = R(14, 10, 372, 230, '#dfe2e4', 'rx="8" stroke="#8d9296"');

/* ------------------------------------------------------------------ the starter */

/**
 * KM1 with an overload relay whose 95-96 sits in its coil circuit and also on an input, and KM1's 13-14 coming back.
 * The player can break its coil, weld it, jam the motor and cut STOP's wire.
 */
export function starter(id: string): Plant {
  const controls: Control[] = [
    { key: 's1', label: 'S1 START', kind: 'hold' }, { key: 's2', label: 'S2 STOP', kind: 'hold' }, { key: 'rst', label: t('FT1 RESET', 'FT1 RESET'), kind: 'hold' },
    { key: 'jam', label: t('jam the motor', 'zablokovat motor'), kind: 'tap' }, { key: 'broken', label: t('break KM1’s coil', 'přerušit cívku KM1'), kind: 'tap' },
    { key: 'weld', label: t('weld KM1', 'svařit KM1'), kind: 'tap' }, { key: 'cut', label: t('cut the wire of S2', 'přestřihnout vodič k S2'), kind: 'tap' },
  ];
  return {
    id,
    title: t('Motor with a contactor', 'Motor se stykačem'),
    inputs: [
      { n: 1, sym: 'S1', name: t('button START (NO)', 'tlačítko START (spínací)') },
      { n: 2, sym: 'S2', name: t('button STOP (NC)', 'tlačítko STOP (rozpínací)') },
      { n: 3, sym: 'FT1', name: t('overload relay 95-96 (NC): 0 after a trip', 'nadproudové relé 95-96 (rozpínací): po vypnutí 0') },
      { n: 4, sym: 'KM1', name: t('contactor’s 13-14: 1 while it is really in', 'kontakt 13-14 stykače: 1, když opravdu sepnul') },
    ],
    outputs: [{ n: 1, sym: 'K1', name: t('relay for KM1', 'relé pro KM1') }, { n: 2, sym: 'H1', name: t('green: running', 'zelená: běží') }, { n: 3, sym: 'H2', name: t('red: fault', 'červená: porucha') }],
    controls,
    // km: the contactor; pull: how long its coil has said otherwise; hot: how long the motor has been jammed; trip: the overload relay.
    fresh: () => ({ km: 0, pull: 0, hot: 0, trip: 0, v: 0, a: 0 }),
    read: (s) => [Boolean(s.s1), !s.s2 && !s.cut, !s.trip, Boolean(s.km)],
    step(s, out, dt) {
      const want = s.weld && s.km ? 1 : Number(out[0] && !s.trip && !s.broken);
      // Its armature needs a moment either way.
      if (want === s.km) s.pull = 0;
      else if ((s.pull += dt) >= 40) {
        s.km = want;
        s.pull = 0;
      }
      if (s.km && s.jam) s.hot += dt;
      else s.hot = Math.max(0, s.hot - dt / 2);
      if (s.hot > 1500) s.trip = 1;
      if (s.rst && !s.hot) s.trip = 0;
      s.v = s.km && !s.jam ? Math.min(1, s.v + dt / 400) : Math.max(0, s.v - dt / 500);
      s.a = (s.a + s.v * dt * 0.7) % 360;
    },
    draw(s, out) {
      let g = panelBox;
      // Contactor, overload relay, motor, one under the other's wire.
      g += `<path d="M52 24V34M52 86V96M52 132V140" stroke="#333" stroke-width="3" fill="none"/>` + R(28, 34, 48, 52, '#eceded', 'rx="3" stroke="#6d7378"') + R(38, 46 + (s.km ? 4 : 0), 28, 20, s.km ? '#8d9aa5' : '#c9cdd0', 'stroke="#59616a"') + T(52, 60 + (s.km ? 4 : 0), s.km ? 'I' : 'O', 'pl-n') + T(52, 80, 'KM1', 'pl-s')
        + (s.broken ? T(92, 64, '✂', 'pl-t') : '') + (s.weld && s.km ? T(96, 64, '⚠', 'pl-t') : '')
        + R(28, 96, 48, 36, '#4b4f53', 'rx="3"') + `<text x="52" y="112" font-size="10" font-weight="700" fill="#fff" text-anchor="middle">FT1</text><text x="52" y="125" font-size="8.5" font-weight="700" fill="${s.trip ? '#ff8a80' : '#9dff9d'}" text-anchor="middle">${s.trip ? t('TRIP', 'VYPADL') : 'OK'}</text>`
        + motor(52, 164, s.a, Boolean(s.km), 'M1', s.jam ? t('jammed', 'zablokovaný') : '');
      g += lamp(150, 52, 'green', out[1], 'H1', t('running', 'běží')) + lamp(220, 52, 'red', out[2], 'H2', t('fault', 'porucha'))
        + `<circle cx="292" cy="52" r="9" fill="${out[0] ? '#ffc53a' : '#7d868d'}" stroke="#333"/>` + T(292, 81, 'K1', 'pl-s') + T(292, 92, out[0] ? t('says: run', 'říká: běž') : t('says: stop', 'říká: stůj'));
      g += button('s1', 150, 134, 'green', Boolean(s.s1), 'S1', 'START') + button('s2', 220, 134, 'red', Boolean(s.s2), 'S2', 'STOP (NC)') + button('rst', 292, 134, 'blue', Boolean(s.rst), 'FT1', 'RESET'); // i18n-ignore (as printed)
      return g + tryIt('jam', 110, 190, 130, Boolean(s.jam), t('⚙ jam the motor', '⚙ zablokovat motor'), t('⚙ free the motor', '⚙ uvolnit motor')) + tryIt('broken', 246, 190, 130, Boolean(s.broken), t('✂ break KM1’s coil', '✂ přerušit cívku KM1'), t('✂ mend the coil', '✂ opravit cívku'))
        + tryIt('cut', 110, 214, 130, Boolean(s.cut), t('✂ cut STOP’s wire', '✂ přestřihnout STOP'), t('✂ mend STOP’s wire', '✂ opravit STOP')) + tryIt('weld', 246, 214, 130, Boolean(s.weld), t('⚠ weld KM1', '⚠ svařit KM1'), t('⚠ new KM1', '⚠ nový KM1'));
    },
  };
}

/* ------------------------------------------------------------------ the trolley */

/** A trolley on a track, a contactor for each direction, NC limit switches at both ends. */
export function trolley(id: string): Plant {
  return {
    id,
    title: t('Trolley', 'Vozík'),
    inputs: [
      { n: 1, sym: 'S1', name: t('button START (NO)', 'tlačítko START (spínací)') }, { n: 2, sym: 'S2', name: t('button STOP (NC)', 'tlačítko STOP (rozpínací)') },
      { n: 3, sym: 'B1', name: t('left limit switch (NC): 0 at the left end', 'levý koncový spínač (rozpínací): na levém konci 0') }, { n: 4, sym: 'B2', name: t('right limit switch (NC): 0 at the right end', 'pravý koncový spínač (rozpínací): na pravém konci 0') },
    ],
    outputs: [{ n: 1, sym: 'K1', name: t('drive to the right', 'jízda doprava') }, { n: 2, sym: 'K2', name: t('drive to the left', 'jízda doleva') }],
    controls: [{ key: 's1', label: 'S1 START', kind: 'hold' }, { key: 's2', label: 'S2 STOP', kind: 'hold' }],
    // x: 0 left … 1 right; right: arrivals at the right end; home: arrivals back; both: both contactors at once; over: ran past an end.
    fresh: () => ({ x: 0, right: 0, home: 0, was: 0, both: 0, over: 0, turn: 0 }),
    read: (s) => [Boolean(s.s1), !s.s2, s.x > 0.02, s.x < 0.98],
    step(s, out, dt) {
      if (out[0] && out[1]) s.both = 1;
      const v = out[0] === out[1] ? 0 : out[0] ? 1 : -1;
      s.x += (v * dt) / 2500;
      if (s.x < -0.03 || s.x > 1.03) s.over = 1;
      s.x = Math.max(-0.03, Math.min(1.03, s.x));
      s.turn = (s.turn + v * dt * 0.3) % 360;
      if (s.x >= 0.98 && s.was !== 2) { s.was = 2; s.right++; }
      if (s.x <= 0.02 && s.was === 2) { s.was = 1; s.home++; }
    },
    fault: (s) => (s.both ? t('Both contactors were in at once: two phases met, a short circuit.', 'Oba stykače byly sepnuté naráz: potkaly se dvě fáze, zkrat.') : s.over ? t('The trolley ran past its limit switch into the buffer.', 'Vozík přejel koncový spínač a narazil do nárazníku.') : null),
    draw(s, out) {
      const x = 62 + 236 * s.x;
      const sw = (sx: number, on: boolean, name: string): string => R(sx - 7, 128, 14, 18, '#2f5f9e', 'rx="2"') + `<line x1="${sx}" y1="128" x2="${sx + (on ? 6 : 0)}" y2="${on ? 116 : 112}" stroke="#444" stroke-width="3"/><circle cx="${sx + (on ? 6 : 0)}" cy="${on ? 115 : 111}" r="4" fill="${on ? '#ffc53a' : '#eee'}" stroke="#333"/>` + T(sx, 158, name, 'pl-s');
      const wheel = (wx: number): string => `<circle cx="${wx}" cy="100" r="8" fill="#3a4046"/><line x1="${wx}" y1="100" x2="${wx + 6 * Math.cos((s.turn * Math.PI) / 180)}" y2="${100 + 6 * Math.sin((s.turn * Math.PI) / 180)}" stroke="#fff" stroke-width="1.5"/>`;
      return panelBox + R(30, 108, 340, 5, '#59616a') + R(24, 82, 10, 28, '#c0392b') + R(366, 82, 10, 28, '#c0392b')
        + `<g transform="translate(${x.toFixed(1)} 0)">${R(-26, 74, 64, 20, '#e0a030', 'rx="3" stroke="#7c4a18"')}${s.was === 2 || s.right > s.home ? R(-14, 52, 40, 22, '#b98a4a', 'stroke="#5c4321"') : ''}${wheel(-12)}${wheel(24)}</g>`
        + sw(62, s.x <= 0.02, 'B1') + sw(312, s.x >= 0.98, 'B2') + T(320, 40, t('loading', 'nakládka')) + T(70, 40, t('unloading', 'vykládka'))
        + button('s1', 70, 192, 'green', Boolean(s.s1), 'S1', 'START') + button('s2', 140, 192, 'red', Boolean(s.s2), 'S2', 'STOP (NC)') // i18n-ignore (as printed)
        + [['K1', '→', out[0], 220], ['K2', '←', out[1], 275]].map(([n, a, on, cx]) => `<circle cx="${cx}" cy="190" r="15" fill="${on ? '#ffc53a' : '#7d868d'}" stroke="#333"/><text x="${cx}" y="196" font-size="17" font-weight="700" text-anchor="middle" fill="#222">${a}</text>` + T(Number(cx), 221, String(n), 'pl-s')).join('') + T(340, 196, `${s.home}×`, 'pl-t') + T(340, 209, t('there and back', 'tam a zpět'));
    },
  };
}

/* ------------------------------------------------------------------ the guarded cell */

/** A robot cell: the safety relay KS1 cuts the drive by itself whatever the PLC says, and tells it on an input. `warn`: a horn instead of the white light. */
export function cell(id: string, warn = false): Plant {
  return {
    id,
    title: t('Guarded cell', 'Buňka za krytem'),
    inputs: [
      { n: 1, sym: 'S1', name: t('button START (NO)', 'tlačítko START (spínací)') }, { n: 2, sym: 'S2', name: t('button STOP (NC)', 'tlačítko STOP (rozpínací)') },
      { n: 3, sym: 'S3', name: t('button ACKNOWLEDGE (NO)', 'tlačítko POTVRDIT (spínací)') }, { n: 4, sym: 'KS1', name: t('safety relay: 1 while the guard is shut', 'bezpečnostní relé: 1, dokud je kryt zavřený') },
    ],
    outputs: [{ n: 1, sym: 'K1', name: t('robot runs', 'robot běží') }, warn ? { n: 2, sym: 'P1', name: t('horn', 'houkačka') } : { n: 2, sym: 'H1', name: t('white: ready', 'bílá: připraveno') }, { n: 3, sym: 'H2', name: t('red: guard was open', 'červená: kryt byl otevřený') }],
    controls: [{ key: 's1', label: 'S1 START', kind: 'hold' }, { key: 's2', label: 'S2 STOP', kind: 'hold' }, { key: 's3', label: t('S3 acknowledge', 'S3 potvrdit'), kind: 'hold' }, { key: 'door', label: t('open the guard', 'otevřít kryt'), kind: 'tap' }],
    // a: the robot's arm; v: its speed; bad: it set off because the guard was shut, with nobody pressing START.
    fresh: () => ({ a: 0, v: 0, was: 1, bad: 0, run: 0 }),
    read: (s) => [Boolean(s.s1), !s.s2, Boolean(s.s3), !s.door],
    step(s, out, dt) {
      const ok = s.door ? 0 : 1;
      if (ok && !s.was && out[0]) s.bad = 1;
      s.was = ok;
      s.run = Number(out[0] && ok);
      s.v = s.run ? Math.min(1, s.v + dt / 400) : Math.max(0, s.v - dt / 200);
      s.a = (s.a + s.v * dt * 0.12) % 360;
    },
    fault: (s) => (s.bad ? t('The guard was shut and the robot set off by itself, with someone still inside.', 'Kryt se zavřel a robot se rozjel sám, i když uvnitř ještě někdo byl.') : null),
    draw(s, out) {
      const w = 34 * Math.sin((s.a * Math.PI) / 180);
      const door = s.door ? 6 : 78;
      let g = panelBox + R(28, 30, 170, 118, '#c7ccd0', 'stroke="#59616a" stroke-width="3"') + R(70, 120, 40, 24, '#59616a', 'rx="3"')
        + `<path d="M90 122L${(90 + w).toFixed(1)} 84L${(90 + w * 1.9).toFixed(1)} 98" fill="none" stroke="#ef7d00" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="90" cy="122" r="7" fill="#333"/><circle cx="${(90 + w).toFixed(1)}" cy="84" r="5" fill="#333"/>`;
      g += `<g data-ctl="door" class="pl-ctl"><title>${s.door ? t('Shut the guard', 'Zavřít kryt') : t('Open the guard', 'Otevřít kryt')}</title>${R(118, 42, 78, 106, 'transparent')}${R(118, 42, door, 104, '#8fc7e8', 'opacity=".6" stroke="#59616a" stroke-width="2"')}${R(188, 86, 9, 18, '#d32f2f', 'rx="1.5"')}</g>` + T(157, 162, s.door ? t('open: tap to shut', 'otevřeno: klepni a zavři') : t('guard: tap to open', 'kryt: klepni a otevři'));
      g += R(222, 34, 26, 56, '#2f353a', 'rx="2"') + R(243, 34, 5, 56, '#f2c200') + `<circle cx="231" cy="48" r="3.5" fill="${s.door ? '#4a4f54' : '#5dff5d'}"/>` + T(235, 104, 'KS1', 'pl-s') + lamp(292, 52, 'red', out[2], 'H2', t('was open', 'bylo otevřeno')) + (warn ? horn(350, 52, out[1], 'P1', t('horn', 'houkačka')) : lamp(350, 52, 'white', out[1], 'H1', t('ready', 'připraveno')));
      return g + button('s1', 232, 158, 'green', Boolean(s.s1), 'S1', 'START') + button('s2', 292, 158, 'red', Boolean(s.s2), 'S2', 'STOP (NC)') + button('s3', 350, 158, 'blue', Boolean(s.s3), 'S3', t('acknowledge', 'potvrdit')) // i18n-ignore (as printed)
        + `<circle cx="60" cy="196" r="8" fill="${out[0] ? '#ffc53a' : '#7d868d'}" stroke="#333"/>` + T(110, 193, out[0] ? t('PLC says: run', 'PLC říká: běž') : t('PLC says: stop', 'PLC říká: stůj')) + T(110, 207, s.run ? t('robot runs', 'robot běží') : t('robot stands', 'robot stojí'), 'pl-s');
    },
  };
}
