/**
 * Cabinet sandbox challenges (SBX-CAB-01 …): small control circuits to wire again, for practice.
 * Each opens once every part of its bin has been met in a cabinet challenge (see practice.ts).
 */

import { t } from '../i18n';
import { RAIL_MM, TERM_W, builder, type CabinetState } from '../cabinet/model';
import { breakers, burnt, feed, has, lit, press, selector, tryOut, wireChecks } from '../cabinet/sim';
import { BASIC_BIN, FEED_1, K_BREAKER, K_CABINET, K_COLOURS, K_HOLD, K_RELAY, K_SIGNAL, N_FOUR, allLocked, coilOn, feed1, wiresOk, type CabinetChallengeDef } from '../cabinet/rlyChallenges';
import { K_RAIL, K_TERMINALS, core, joined, lnpe, outStrip } from '../cabinet/trmChallenges';
import { FOUR_BIN, K_FOUR, K_JUMPER, K_WAYS, allRun, branched, bridgedPair, mixedSheet, mixedStrip } from '../cabinet/jctChallenges';
import { DRIVE_CAB_PRACTICE } from './driveCabPractice';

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
  brief: t('Pump M1 hangs on X2 on the lower rail. Feed it through Q1 (C10); a pilot light H1 shows Q1 is on. H1 hangs straight on Q1’s output, in the power circuit: its wires are black and as thick as Q1 asks. PE needs no wire: the steel plate joins the rails.', 'Čerpadlo M1 visí na X2 na dolní liště. Napájej ho přes Q1 (C10); signálka H1 ukazuje, že je Q1 zapnutý. H1 visí přímo na výstupu Q1, v silovém obvodu: její vodiče jsou černé a tak silné, jak žádá Q1. PE vodič nepotřebuje: ocelová deska spojuje lišty.') + N_FOUR,
  success: t('Power to the pump, a light to show it, PE through the rails.', 'Napájení čerpadla, signálka, která to ukazuje, a PE přes lišty.'),
  knowledge: [K_TERMINALS, K_RAIL, K_COLOURS],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(['N']), lnpe('X2', 1, 1.5)],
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
    b.wire(`${h.id}.X2`, 'X1N.b2', 'lblue', 1);
    st.feed = true;
  },
};

const c6: CabinetChallengeDef = {
  id: cabId(6),
  title: t('Start, stop, hold, again', 'Start, stop, držet, znovu'),
  brief: t('A fan M1 on X2 runs from contactor KM1 behind Q1 (C10). START keeps it running (KM1’s 13-14 holds the coil), STOP stops it, and after a power cut it stays off. Control through F1 (B6).', 'Ventilátor M1 na X2 běží přes stykač KM1 za Q1 (C10). START ho rozběhne natrvalo (kontakt 13-14 KM1 drží cívku), STOP ho zastaví a po výpadku proudu zůstane stát. Ovládání přes F1 (B6).') + N_FOUR,
  success: t('Self-holding, wired from memory.', 'Samodržný obvod, zapojený zpaměti.'),
  knowledge: [K_HOLD, K_RELAY, K_BREAKER],
  setup: {
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(['N']), lnpe('X2', 2, 1.5)],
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
    b.wire(`${km.id}.A2`, 'X1N.b2', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ junctions (JCT) */

const THREE_LAMPS = [60, 160, 260];
const c7: CabinetChallengeDef = {
  id: cabId(7),
  title: t('A star of lights', 'Hvězda ze signálek'),
  brief: t('Three green pilot lights H1, H2 and H3 behind one B6 breaker F1. Give each light two wires of its own: L from a grey 4-conductor block, N from a blue one, and nothing looped from light to light. Pull one wire and only its light goes dark.', 'Tři zelené signálky H1, H2 a H3 za jedním jističem B6 F1. Dej každé signálce dva vlastní vodiče: L ze šedé čtyřvodičové svorky, N z modré, a nic neveď smyčkou od signálky k signálce. Když pak vytáhneš jeden vodič, zhasne jen jeho signálka.'),
  success: t('A star instead of a chain: one loose wire takes out one light, not every light after it.', 'Hvězda místo řetězu: jeden uvolněný vodič zhasne jednu signálku, ne všechny za ní.'),
  knowledge: [K_FOUR, K_TERMINALS, K_COLOURS],
  setup: { rails: 2, fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'lamp', ...FOUR_BIN, ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-07', t('a star of lights', 'hvězda ze signálek')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 360, y: 50, dir: 1 }, X1N: { x: 160, y: 490, dir: -1 } },
    slots: { mcb1: [{ x: 60, y: 130 }], term4: [{ x: 60, y: 220 }], lamp: THREE_LAMPS.map((x) => ({ x, y: 330 })), termN4: [{ x: 160, y: 420 }] },
    loads: {},
  },
  goals: [
    { label: t('F1 on: all three lights lit. Off: all dark.', 'F1 zapnutý: všechny tři svítí. Vypnutý: všechny zhasnou.'), met: (st) => has(st, 'mcb1') && litCount(tryOut(st, []).st, 'lamp') === 3 && litCount(tryOut(st, [breakers('mcb1', false)]).st, 'lamp') === 0 },
    {
      label: t('A star: each light has one wire on X1 and one on X2, straight from a 4-conductor block.', 'Hvězda: každá signálka má na X1 i X2 jeden vodič, rovnou ze čtyřvodičové svorky.'),
      met: (st) => {
        const hs = st.devs.filter((d) => d.type === 'lamp');
        const quad = new Set(st.devs.filter((d) => d.type === 'term4' || d.type === 'termN4').map((d) => d.id));
        return hs.length === 3 && hs.every((d) => ['X1', 'X2'].every((k) => {
          const key = `${d.id}.${k}`;
          const ws = st.wires.filter((w) => w.a === key || w.b === key);
          return ws.length === 1 && quad.has((ws[0].a === key ? ws[0].b : ws[0].a).split('.')[0]);
        }));
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const l = b.put('term4', 0, 60);
    const n = b.put('termN4', 0, 60 + TERM_W);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${l.id}.t`, 'red', 1);
    b.wire('X1N.b', `${n.id}.t`, 'lblue', 0.75);
    ['t2', 'b', 'b2'].forEach((c, i) => {
      const lamp = b.put('lamp', 1, 20 + i * 40);
      b.wire(`${l.id}.${c}`, `${lamp.id}.X1`, 'red', 0.75);
      b.wire(`${n.id}.${c}`, `${lamp.id}.X2`, 'lblue', 0.75);
    });
  },
};

const PUMPS = RAIL_MM - 6 * TERM_W;
const c8: CabinetChallengeDef = {
  id: cabId(8),
  title: t('Two breakers, one N', 'Dva jističe, jedno N'),
  brief: t('Pumps M1 and M2 on X2, each behind a C10 of its own, so their L stay apart: X2:1 and X2:2. Their N is the same one: bring a single N wire to the strip and share it between N1 and N2 with a comb bridge.', 'Čerpadla M1 a M2 na X2, každé za vlastním C10, takže jejich L zůstanou oddělené: X2:1 a X2:2. N mají společné: přiveď na svorkovnici jediný vodič N a mezi N1 a N2 ho rozveď hřebenovým můstkem.'),
  success: t('Bridge what is one potential, and only that: a bridge across 1 and 2 would tie the two breakers together.', 'Můstkem spojuj jen to, co je jeden potenciál: můstek přes 1 a 2 by svázal oba jističe dohromady.'),
  knowledge: [K_JUMPER, K_BREAKER, K_TERMINALS],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), outStrip('X2', 1, { type: '2 × 3G1', gland: '2 × M16', dia: '4.5–10' }, [
      ...[1, 2].map((i) => ({ id: `X2${i}`, label: String(i), type: 'term' as const, power: true, core: core('term', 1) })),
      ...[1, 2].map((i) => ({ id: `X2N${i}`, label: `N${i}`, type: 'termN' as const, core: core('termN', 1) })),
      ...[1, 2].map((i) => ({ id: `X2PE${i}`, label: `PE${i}`, type: 'termPE' as const, core: core('termPE', 1) })),
    ], PUMPS)],
    loads: [1, 2].map((i) => ({ id: `M${i}`, name: `M${i}`, desc: t('pump · 1 A', 'čerpadlo · 1 A'), kind: 'pump1' as const, pins: [`X2${i}.b`, `X2N${i}.b`], amps: 1 })),
  },
  bin: ['mcb1c', 'jumper', ...FOUR_BIN, ...BASIC_BIN],
  sch: mixedSheet(2, 200, sch('SBX-CAB-08', t('two pumps, one N', 'dvě čerpadla, jedno N')), { mcb1c: [{ x: 60, y: 180 }, { x: 260, y: 180 }] }),
  goals: [
    {
      label: t('Each breaker runs one pump: off, only that pump stops.', 'Každý jistič napájí jedno čerpadlo: když ho vypneš, zastaví se jen to jeho.'),
      met: (st) => {
        const qs = st.devs.filter((d) => d.type === 'mcb1c');
        const r = tryOut(st, []);
        if (qs.length !== 2 || r.bad || r.st.out.M1 !== 'on' || r.st.out.M2 !== 'on') return false;
        const left = qs.map((q) => ['M1', 'M2'].filter((m) => tryOut(st, [(s) => void s.devs.forEach((d) => d.id === q.id && (d.st.on = false))]).st.out[m] === 'on').join());
        return left.includes('M1') && left.includes('M2');
      },
    },
    {
      label: t('One N wire into X2; a comb bridge joins N1 and N2.', 'Na X2 jeden vodič N; N1 a N2 spojuje hřebenový můstek.'),
      met: (st) => has(st, 'jumper') && joined(st, 'X2N1.t', 'X1N.b') && joined(st, 'X2N2.t', 'X1N.b') && st.wires.filter((w) => [w.a, w.b].some((k) => /^X2N\d\./.test(k))).length === 1,
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q1 = b.put('mcb1c', 0, 30);
    const q2 = b.put('mcb1c', 0, 50);
    b.bridge(1, PUMPS + 2 * TERM_W, 2);
    b.wire('X1L.b', `${q1.id}.1`, 'black', 2.5);
    b.wire(`${q1.id}.1`, `${q2.id}.1`, 'black', 2.5);
    b.wire(`${q1.id}.2`, 'X21.t', 'black', 1);
    b.wire(`${q2.id}.2`, 'X22.t', 'black', 1);
    b.wire('X1N.b', 'X2N1.t', 'lblue', 1);
  },
};

const FOUR = ['M1', 'M2', 'M3', 'M4'];
const c9: CabinetChallengeDef = {
  id: cabId(9),
  title: t('Four pumps in plastic', 'Čtyři čerpadla v plastu'),
  brief: t('Four pumps on X2, the L, N and PE of each side by side, all behind Q1 (C10). Count the clamps you need for L and for N, build both junctions from 4-conductor blocks and comb bridges, and mind the box: it is plastic, so the bottom rail has no PE until you bring it one.', 'Čtyři čerpadla na X2, L, N a PE každého vedle sebe, všechna za Q1 (C10). Spočítej, kolik vývodů potřebuješ pro L a kolik pro N, postav obě rozbočky ze čtyřvodičových svorek a hřebenových můstků a pozor na skříň: je plastová, takže dolní lišta nemá PE, dokud ho nepřivedeš.'),
  success: t('1 + 4 = 5 clamps, so two bridged blocks each for L and N, and one PE wire for the whole rail.', '1 + 4 = 5 vývodů, tedy dvě spojené svorky pro L a dvě pro N, a jeden vodič PE pro celou lištu.'),
  knowledge: [K_WAYS, K_RAIL, K_FOUR],
  setup: {
    rails: 2,
    enclosure: 'plastic',
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), mixedStrip(4)],
    loads: [1, 2, 3, 4].map((i) => ({ id: `M${i}`, name: `M${i}`, desc: t('pump · 1 A', 'čerpadlo · 1 A'), kind: 'pump1' as const, pins: [`X2${i}.b`, `X2N${i}.b`], amps: 1 })),
  },
  bin: ['mcb1c', 'jumper', ...FOUR_BIN, ...BASIC_BIN],
  sch: mixedSheet(4, 115, sch('SBX-CAB-09', t('four pumps', 'čtyři čerpadla')), { mcb1c: [{ x: 60, y: 120 }], term4: [{ x: 60, y: 200 }, { x: 170, y: 200 }], termN4: [{ x: 350, y: 245 }, { x: 420, y: 245 }] }),
  goals: [
    { label: t('All four pumps run while Q1 (C10) is on, none when it is off.', 'Všechna čtyři čerpadla běží, když je Q1 (C10) zapnutý, žádné, když je vypnutý.'), met: allRun(FOUR) },
    { label: t('Two bridged 4-conductor blocks share L, two share N.', 'Dvě čtyřvodičové svorky s můstkem rozvádějí L, dvě N.'), met: (st) => branched(st, 2) && ['X21.t', 'X2N1.t'].every((k) => bridgedPair(st, k)) },
    {
      label: t('PE reaches all four pumps with a single wire.', 'PE se dostane ke všem čtyřem čerpadlům jediným vodičem.'),
      met: (st) => {
        const c = wireChecks(st);
        return [1, 2, 3, 4].every((i) => joined(st, 'X1PE.t', `X2PE${i}.t`)) && st.wires.filter((w) => c[w.id].kind === 'PE').length === 1;
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 50);
    const at = (i: number): number => 30 + i * TERM_W;
    const l = [b.put('term4', 1, at(0)), b.put('term4', 1, at(1))];
    const n = [b.put('termN4', 1, at(2)), b.put('termN4', 1, at(3))];
    b.bridge(1, at(0), 2);
    b.bridge(1, at(2), 2);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, `${l[0].id}.t`, 'black', 1);
    b.wire('X1N.b', `${n[0].id}.t`, 'lblue', 1);
    b.wire('X1PE.b', 'X2PE1.t', 'gy', 1);
    ([[0, 'b'], [0, 'b2'], [1, 'b'], [1, 'b2']] as const).forEach(([k, c], i) => {
      b.wire(`${l[k].id}.${c}`, `X2${i + 1}.t`, 'black', 1);
      b.wire(`${n[k].id}.${c}`, `X2N${i + 1}.t`, 'lblue', 1);
    });
  },
};

const c10: CabinetChallengeDef = {
  id: cabId(10),
  title: t('Sharing 24 V', 'Rozvod 24 V'),
  brief: t('A power supply G1 behind F1 (B6) feeds two interface relays: selector S1 switches K1, S2 switches K2. Share +24 V to both selectors on one grey 4-conductor block, and the − of both coils on another. Grey for both: blue blocks are for N, and the 24 V minus is not N.', 'Zdroj G1 za F1 (B6) napájí dvě vazební relé: přepínač S1 spíná K1, S2 spíná K2. +24 V rozveď k oběma přepínačům na jedné šedé čtyřvodičové svorce a − obou cívek sveď na druhé. Obě šedé: modré svorky jsou pro N a minus 24 V není N.'),
  success: t('Every bigger cabinet has these two groups, +24 V and 0 V, right beside its power supply.', 'Tyhle dvě skupinky, +24 V a 0 V, má hned vedle zdroje každý větší rozvaděč.'),
  knowledge: [K_FOUR, K_SIGNAL, K_COLOURS],
  setup: { fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [] },
  bin: ['mcb1', 'psu', 'sel', 'relay24', ...FOUR_BIN, ...BASIC_BIN],
  sch: {
    title: sch('SBX-CAB-10', t('24 V shared', 'rozvod 24 V')),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 160, y: 50, dir: 1 } },
    slots: { mcb1: [{ x: 60, y: 130 }], psu: [{ x: 100, y: 250 }], term4: [{ x: 300, y: 130 }, { x: 300, y: 450 }], sw: [{ x: 300, y: 230 }, { x: 420, y: 230 }], 'relay:coil': [{ x: 300, y: 350 }, { x: 420, y: 350 }] },
    loads: {},
  },
  goals: [
    {
      label: t('S1 pulls in one relay, S2 the other, each on its own.', 'S1 přitáhne jedno relé, S2 druhé, každý samostatně.'),
      met: (st) => {
        const on = (...names: string[]): string => {
          const r = tryOut(st, names.map((n) => selector(n, true)));
          return r.bad || burnt(r.st) ? 'bad' : r.st.devs.filter((d) => d.type === 'relay24' && d.st.coil).map((d) => d.name).join();
        };
        const [none, a, b, both] = [on(), on('S1'), on('S2'), on('S1', 'S2')];
        return none === '' && a !== b && [a, b].every((x) => x && x !== 'bad' && !x.includes(',')) && both.includes(',');
      },
    },
    {
      label: t('+24 V and − each shared on a grey 4-conductor block.', '+24 V i − rozvedené každé na šedé čtyřvodičové svorce.'),
      met: (st) => {
        const g = st.devs.find((d) => d.type === 'psu');
        return Boolean(g) && ['+', '-'].every((p) => {
          const on = st.devs.filter((d) => !d.fixed && ['term', 'termN', 'term4', 'termN4'].includes(d.type) && st.wires.some((w) => [w.a, w.b].includes(`${g!.id}.${p}`) && [w.a, w.b].some((k) => k.startsWith(`${d.id}.`))));
          return on.length === 1 && on[0].type === 'term4' && st.wires.filter((w) => [w.a, w.b].some((k) => k.startsWith(`${on[0].id}.`))).length === 3;
        });
      },
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const g = b.put('psu', 0, 60);
    const plus = b.put('term4', 1, 10);
    const minus = b.put('term4', 1, 10 + 2 * TERM_W);
    const k = [b.put('relay24', 1, 50), b.put('relay24', 1, 90)];
    const s = [b.put('sel', 2, 10), b.put('sel', 2, 80)];
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${g.id}.L`, 'black', 1);
    b.wire('X1N.b', `${g.id}.N`, 'lblue', 0.75);
    b.wire(`${g.id}.+`, `${plus.id}.t`, 'dblue', 0.5);
    b.wire(`${g.id}.-`, `${minus.id}.t`, 'dblue', 0.5);
    ['b', 'b2'].forEach((c, i) => {
      b.wire(`${plus.id}.${c}`, `${s[i].id}.13`, 'dblue', 0.75);
      b.wire(`${s[i].id}.14`, `${k[i].id}.A1`, 'dblue', 0.75);
      b.wire(`${k[i].id}.A2`, `${minus.id}.${c}`, 'dblue', 0.5);
    });
  },
};

export const CAB_PRACTICE: CabinetChallengeDef[] = [c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, ...DRIVE_CAB_PRACTICE];
