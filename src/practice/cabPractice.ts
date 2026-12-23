/**
 * Cabinet sandbox challenges (SBX-CAB-01 …): small control circuits to wire again, for practice.
 * Each opens once every part of its bin has been met in a cabinet challenge (see practice.ts).
 */

import { t } from '../i18n';
import { builder, type CabinetState } from '../cabinet/model';
import { breakers, feed, has, lit, press, tryOut } from '../cabinet/sim';
import { BASIC_BIN, FEED_1, K_BREAKER, K_CABINET, K_COLOURS, K_HOLD, K_RELAY, allLocked, coilOn, feed1, wiresOk, type CabinetChallengeDef } from '../cabinet/rlyChallenges';
import { K_RAIL, K_TERMINALS, lnpe } from '../cabinet/trmChallenges';

export const cabId = (n: number): string => `sbx-cab-${String(n).padStart(2, '0')}`;

/** How many of the lights of this type are lit. */
const litCount = (st: CabinetState, type: 'lamp' | 'lampRed'): number => st.devs.filter((d) => d.type === type && d.st.lit).length;
const sch = (code: string, title: string) => t(`=A1 ${title} · ${code}`, `=A1 ${title} · ${code}`);

const c1: CabinetChallengeDef = {
  id: cabId(1),
  title: t('Two pilot lights', 'Dvě signálky'),
  brief: t('X1 brings 230 V. Feed two green pilot lights H1 and H2 through one B6 breaker F1: both light while F1 is on. Lock the parts and switch the feed on.', 'X1 přivádí 230 V. Napájej dvě zelené signálky H1 a H2 přes jeden jistič B6 F1: obě svítí, když je F1 zapnutý. Zamkni přístroje a zapni přívod.'),
  success: t('Two lights in parallel behind one breaker: each between L and N.', 'Dvě signálky paralelně za jedním jističem: každá mezi L a N.'),
  knowledge: [K_CABINET, K_COLOURS, K_BREAKER],
  setup: { rails: 1, fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'lamp', ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-01', t('two lights', 'dvě signálky')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 470, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 150 }], lamp: [{ x: 60, y: 330 }, { x: 160, y: 330 }] },
    loads: {},
  },
  goals: [
    { label: t('F1 on: H1 and H2 both light.', 'F1 zapnutý: H1 i H2 svítí.'), met: (st) => has(st, 'mcb1') && litCount(tryOut(st, []).st, 'lamp') === 2 },
    { label: t('F1 off: both go dark.', 'F1 vypnutý: obě zhasnou.'), met: (st) => has(st, 'mcb1') && litCount(tryOut(st, []).st, 'lamp') === 2 && litCount(tryOut(st, [breakers('mcb1', false)]).st, 'lamp') === 0 },
    wiresOk,
    allLocked,
    { label: t('Switch the feed on: both light.', 'Zapni přívod: obě svítí.'), met: (st) => st.feed && !st.fuse && litCount(st, 'lamp') === 2 },
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const h1 = b.put('lamp', 0, 60);
    const h2 = b.put('lamp', 0, 90);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${h1.id}.X1`, 'red', 1);
    b.wire(`${h1.id}.X1`, `${h2.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${h2.id}.X2`, `${h1.id}.X2`, 'lblue', 0.75);
    st.feed = true;
  },
};

const c2: CabinetChallengeDef = {
  id: cabId(2),
  title: t('Push for light', 'Stiskni a svítí'),
  brief: t('A push-button S1 and a pilot light H1 behind F1 (B6): H1 lights only while S1 is held.', 'Tlačítko S1 a signálka H1 za F1 (B6): H1 svítí, jen dokud držíš S1.'),
  success: t('S1’s 13-14 is a make contact: closed only while pressed.', 'Kontakt 13-14 tlačítka S1 je spínací: sepnutý, jen dokud je stisknuté.'),
  knowledge: [K_RELAY, K_COLOURS, K_BREAKER],
  setup: { rails: 1, fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'start', 'lamp', ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-02', t('push for light', 'stiskni a svítí')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 490, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 130 }], sw: [{ x: 60, y: 240 }], lamp: [{ x: 60, y: 380 }] },
    loads: {},
  },
  goals: [
    { label: t('Hold S1: H1 lights.', 'Drž S1: H1 svítí.'), met: (st) => has(st, 'start') && lit(tryOut(st, [press('start', true)]).st, 'lamp') },
    { label: t('Let go: H1 goes dark.', 'Pusť: H1 zhasne.'), met: (st) => has(st, 'start') && lit(tryOut(st, [press('start', true)]).st, 'lamp') && !lit(tryOut(st, [press('start', true), press('start', false)]).st, 'lamp') },
    { label: t('Fed through F1 (B6).', 'Napájené přes F1 (B6).'), met: (st) => has(st, 'mcb1') && lit(tryOut(st, [press('start', true)]).st, 'lamp') && !lit(tryOut(st, [breakers('mcb1', false), press('start', true)]).st, 'lamp') },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const s1 = b.put('start', 0, 60);
    const h = b.put('lamp', 0, 100);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${s1.id}.13`, 'red', 1);
    b.wire(`${s1.id}.14`, `${h.id}.X1`, 'red', 0.75);
    b.wire(`${h.id}.X2`, 'X1N.b', 'lblue', 0.75);
  },
};

const c3: CabinetChallengeDef = {
  id: cabId(3),
  title: t('Green when idle', 'Zelená v klidu'),
  brief: t('S1 drives relay K1’s coil. While K1 is off, its 11-12 lights the green H1 (all is calm); while S1 is held, 11-14 lights the red H2. Everything through F1 (B6).', 'S1 ovládá cívku relé K1. Když je K1 vypnuté, jeho 11-12 rozsvítí zelenou H1 (vše v klidu); když držíš S1, 11-14 rozsvítí červenou H2. Všechno přes F1 (B6).'),
  success: t('The same change-over contact as before, the lights the other way round.', 'Stejný přepínací kontakt jako předtím, jen signálky obráceně.'),
  knowledge: [K_RELAY, K_COLOURS],
  setup: { fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'start', 'relay', 'lamp', 'lampRed', ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-03', t('green when idle', 'zelená v klidu')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 490, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 130 }], sw: [{ x: 60, y: 230 }], 'relay:coil': [{ x: 60, y: 360 }], 'relay:con': [{ x: 200, y: 230 }], lamp: [{ x: 160, y: 360 }, { x: 240, y: 360 }] },
    loads: {},
  },
  goals: [
    {
      label: t('Released: K1 off, the green H1 lit, the red H2 dark.', 'Puštěné: K1 vypnuté, zelená H1 svítí, červená H2 ne.'),
      met: (st) => {
        const r = tryOut(st, []).st;
        return has(st, 'relay') && !coilOn(r, 'relay') && lit(r, 'lamp') && !lit(r, 'lampRed');
      },
    },
    {
      label: t('Hold S1: K1 pulls in, the red H2 lights, the green H1 goes dark.', 'Drž S1: K1 přitáhne, červená H2 svítí, zelená H1 zhasne.'),
      met: (st) => {
        const r = tryOut(st, [press('start', true)]).st;
        return coilOn(r, 'relay') && lit(r, 'lampRed') && !lit(r, 'lamp');
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const s1 = b.put('start', 1, 10);
    const k = b.put('relay', 1, 40);
    const h1 = b.put('lamp', 2, 10);
    const h2 = b.put('lampRed', 2, 40);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${s1.id}.13`, 'red', 1);
    b.wire(`${s1.id}.14`, `${k.id}.A1`, 'red', 0.75);
    b.wire(`${k.id}.A2`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${f.id}.2`, `${k.id}.11`, 'red', 1);
    b.wire(`${k.id}.12`, `${h1.id}.X1`, 'red', 0.75);
    b.wire(`${k.id}.14`, `${h2.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, `${k.id}.A2`, 'lblue', 0.75);
    b.wire(`${h2.id}.X2`, `${h1.id}.X2`, 'lblue', 0.75);
  },
};

const c4: CabinetChallengeDef = {
  id: cabId(4),
  title: t('A breaker each', 'Každá svůj jistič'),
  brief: t('The green H1 behind F1, the red H2 behind F2 (both B6): switching one breaker off darkens only its own light.', 'Zelená H1 za F1, červená H2 za F2 (oba B6): vypnutí jednoho jističe zhasne jen jeho signálku.'),
  success: t('A fault, or work, on one circuit leaves the other running.', 'Porucha nebo práce na jednom obvodu nechá druhý běžet.'),
  knowledge: [K_BREAKER, K_COLOURS],
  setup: { fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'lamp', 'lampRed', ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-04', t('a breaker each', 'každá svůj jistič')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 490, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 150 }, { x: 200, y: 150 }], lamp: [{ x: 60, y: 360 }, { x: 200, y: 360 }] },
    loads: {},
  },
  goals: [
    { label: t('Both breakers on: both lights lit.', 'Oba jističe zapnuté: obě signálky svítí.'), met: (st) => st.devs.filter((d) => d.type === 'mcb1').length === 2 && ((r) => lit(r, 'lamp') && lit(r, 'lampRed'))(tryOut(st, []).st) },
    {
      label: t('Each breaker off on its own: only its light goes dark.', 'Každý jistič vypnutý zvlášť: zhasne jen jeho signálka.'),
      met: (st) => {
        const fs = st.devs.filter((d) => d.type === 'mcb1');
        if (fs.length !== 2) return false;
        const off = (id: string) => tryOut(st, [(s) => void s.devs.forEach((d) => d.id === id && (d.st.on = false))]).st;
        const a = off(fs[0].id);
        const b = off(fs[1].id);
        return lit(a, 'lamp') !== lit(a, 'lampRed') && lit(b, 'lamp') !== lit(b, 'lampRed') && lit(a, 'lamp') !== lit(b, 'lamp');
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f1 = b.put('mcb1', 0, 30);
    const f2 = b.put('mcb1', 0, 50);
    const h1 = b.put('lamp', 1, 10);
    const h2 = b.put('lampRed', 1, 40);
    b.wire('X1L.b', `${f1.id}.1`, 'black', 2.5);
    b.wire(`${f1.id}.1`, `${f2.id}.1`, 'black', 2.5);
    b.wire(`${f1.id}.2`, `${h1.id}.X1`, 'red', 1);
    b.wire(`${f2.id}.2`, `${h2.id}.X1`, 'red', 1);
    b.wire(`${h1.id}.X2`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${h2.id}.X2`, `${h1.id}.X2`, 'lblue', 0.75);
  },
};

const c5: CabinetChallengeDef = {
  id: cabId(5),
  title: t('Pump and its light', 'Čerpadlo a jeho signálka'),
  brief: t('Pump M1 hangs on X2 on the lower rail. Feed it through Q1 (C10); a pilot light H1 shows Q1 is on. H1 hangs straight on Q1’s output, in the power circuit: its wires are black and as thick as Q1 asks. PE needs no wire: the steel plate joins the rails.', 'Čerpadlo M1 visí na X2 na dolní liště. Napájej ho přes Q1 (C10); signálka H1 ukazuje, že je Q1 zapnutý. H1 visí přímo na výstupu Q1, v silovém obvodu: její vodiče jsou černé a tak silné, jak žádá Q1. PE vodič nepotřebuje: ocelová deska spojuje lišty.'),
  success: t('Power to the pump, a light to show it, PE through the rails.', 'Napájení čerpadla, signálka, která to ukazuje, a PE přes lišty.'),
  knowledge: [K_TERMINALS, K_RAIL, K_COLOURS],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), lnpe('X2', 1, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t('pump 230 V · 0.55 kW', 'čerpadlo 230 V · 0.55 kW'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1c', 'lamp', ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-05', t('pump and light', 'čerpadlo a signálka')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 110, y: 50, dir: 1 }, X1PE: { x: 160, y: 50, dir: 1 }, X2L: { x: 60, y: 350, dir: -1 }, X2N: { x: 110, y: 350, dir: -1 }, X2PE: { x: 160, y: 350, dir: -1 } },
    slots: { mcb1c: [{ x: 60, y: 160 }], lamp: [{ x: 240, y: 300 }] },
    loads: { M1: { box: { x: 40, y: 380, w: 150, h: 50 }, lines: [[[60, 350], [60, 380]], [[110, 350], [110, 380]], [[160, 350], [160, 380]]] } },
  },
  goals: [
    { label: t('Q1 on: M1 runs and H1 lights. Off: both stop.', 'Q1 zapnutý: M1 běží a H1 svítí. Vypnutý: obojí stojí.'), met: (st) => has(st, 'mcb1c') && ((r) => r.out.M1 === 'on' && lit(r, 'lamp'))(tryOut(st, []).st) && ((r) => r.out.M1 === 'off' && !lit(r, 'lamp'))(tryOut(st, [breakers('mcb1c', false)]).st) },
    wiresOk,
    allLocked,
    { label: t('Switch the feed on: M1 pumps.', 'Zapni přívod: M1 čerpá.'), met: (st) => st.feed && !st.fuse && st.out.M1 === 'on' },
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 50);
    const h = b.put('lamp', 0, 90);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X1N.b', 'X2N.t', 'lblue', 1);
    b.wire(`${q.id}.2`, `${h.id}.X1`, 'black', 1);
    b.wire(`${h.id}.X2`, 'X2N.t', 'lblue', 1);
    st.feed = true;
  },
};

const c6: CabinetChallengeDef = {
  id: cabId(6),
  title: t('Start, stop, hold, again', 'Start, stop, držet, znovu'),
  brief: t('A fan M1 on X2 runs from contactor KM1 behind Q1 (C10). START keeps it running (KM1’s 13-14 holds the coil), STOP stops it, and after a power cut it stays off. Control through F1 (B6).', 'Ventilátor M1 na X2 běží přes stykač KM1 za Q1 (C10). START ho rozběhne natrvalo (kontakt 13-14 KM1 drží cívku), STOP ho zastaví a po výpadku proudu zůstane stát. Ovládání přes F1 (B6).'),
  success: t('Self-holding, wired from memory.', 'Samodržný obvod, zapojený zpaměti.'),
  knowledge: [K_HOLD, K_RELAY, K_BREAKER],
  setup: {
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), lnpe('X2', 2, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t('fan 230 V', 'ventilátor 230 V'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1c', 'mcb1', 'km', 'start', 'stop', ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-06', t('fan start-stop', 'ventilátor start-stop')),
    fixed: { X1L: { x: 50, y: 45, dir: 1 }, X1N: { x: 200, y: 45, dir: 1 }, X1PE: { x: 175, y: 45, dir: 1 }, X2L: { x: 50, y: 350, dir: -1 }, X2N: { x: 90, y: 350, dir: -1 }, X2PE: { x: 175, y: 350, dir: -1 } },
    slots: { mcb1c: [{ x: 50, y: 115 }], mcb1: [{ x: 260, y: 190 }], 'km:main': [{ x: 50, y: 235 }], 'km:coil': [{ x: 260, y: 410 }], 'km:aux': [{ x: 310, y: 310 }], 'km:aux2': [{ x: 380, y: 310 }], stop: [{ x: 260, y: 250 }], sw: [{ x: 260, y: 310 }] },
    loads: { M1: { box: { x: 30, y: 380, w: 165, h: 50 }, lines: [[[50, 350], [50, 380]], [[90, 350], [90, 380]], [[175, 350], [175, 380]]] } },
  },
  goals: [
    { label: t('Press START and let go: M1 keeps running.', 'Stiskni START a pusť: M1 běží dál.'), met: (st) => tryOut(st, [press('start', true), press('start', false)]).st.out.M1 === 'on' },
    {
      label: t('Press STOP: M1 stops and stays stopped.', 'Stiskni STOP: M1 se zastaví a stojí.'),
      met: (st) => tryOut(st, [press('start', true), press('start', false)]).st.out.M1 === 'on' && tryOut(st, [press('start', true), press('start', false), press('stop', true), press('stop', false)]).st.out.M1 === 'off',
    },
    {
      label: t('After a power cut M1 stays off.', 'Po výpadku proudu M1 stojí.'),
      met: (st) => tryOut(st, [press('start', true), press('start', false)]).st.out.M1 === 'on' && tryOut(st, [press('start', true), press('start', false), feed(false), feed(true)]).st.out.M1 === 'off',
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 30);
    const f = b.put('mcb1', 0, 50);
    const km = b.put('km', 1, 20);
    const stop = b.put('stop', 2, 10);
    const start = b.put('start', 2, 30);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, `${km.id}.1`, 'black', 1);
    b.wire(`${km.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X2N.t', 'X1N.b', 'lblue', 1);
    b.wire(`${q.id}.2`, `${f.id}.1`, 'black', 1);
    b.wire(`${f.id}.2`, `${stop.id}.11`, 'red', 1);
    b.wire(`${stop.id}.12`, `${start.id}.13`, 'red', 1);
    b.wire(`${start.id}.14`, `${km.id}.A1`, 'red', 1);
    b.wire(`${stop.id}.12`, `${km.id}.13`, 'red', 1);
    b.wire(`${km.id}.14`, `${km.id}.A1`, 'red', 1);
    b.wire(`${km.id}.A2`, 'X1N.b', 'lblue', 1);
  },
};

export const CAB_PRACTICE: CabinetChallengeDef[] = [c1, c2, c3, c4, c5, c6];
