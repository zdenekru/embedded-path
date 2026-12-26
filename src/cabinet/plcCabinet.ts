/** PLC-0-1: wiring the controller, a Unipi Patron S107, before anyone programs it. */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { K_PLC, K_SINK } from '../plc/plcChallenges';
import { builder } from './model';
import { BASIC_BIN, FEED_1, K_SIGNAL, N_FOUR, allLocked, coilOn, feed1, wiresOk, type CabinetChallengeDef } from './rlyChallenges';
import { breakers, burnt, has, lit, nets, press, tryOut } from './sim';

const K_INPUT: KnowledgeCard = {
  title: t('Inputs that see 24 V', 'Vstupy, které vidí 24 V'),
  html: t(
    '<p>An input is on when there are <b>7 V or more</b> between its terminal and <b>DIGND</b>, and off below 3 V. So +24 V goes through the button to DI1, and DIGND must be joined to 0 V. The inputs are isolated from the rest of the controller by light: forget DIGND and they see nothing.</p><p><b>DirectSwitch</b> is a setting of the Patron: an output follows the input of the same number with no program at all. Good for testing the wiring, and that is what this level uses.</p>',
    '<p>Vstup je zapnutý, když je mezi jeho svorkou a <b>DIGND</b> aspoň <b>7 V</b>, a vypnutý pod 3 V. +24 V tedy vede přes tlačítko na DI1 a DIGND musí být spojené s 0 V. Vstupy jsou od zbytku automatu oddělené světlem: zapomeň na DIGND a nevidí nic.</p><p><b>DirectSwitch</b> je nastavení Patronu: výstup kopíruje vstup se stejným číslem úplně bez programu. Hodí se na vyzkoušení zapojení, a přesně to dělá tahle úroveň.</p>',
  ),
  wiki: 'Opto-isolator', // i18n-ignore (article name)
};

const wire: CabinetChallengeDef = {
  id: 'plc-wire',
  title: t('Wire the controller', 'Zapoj automat'),
  brief: t(
    'The PLC A1 is a Unipi Patron S107. Give it 24 V from G1 (fed through F1, B6) on +24V and GND. Button S1 sends +24 V to DI1, and DIGND goes to 0 V. The outputs switch to 0 V: put the coil of K1 between +24 V and DO1, DOGND to 0 V and FBD to +24 V. K1’s 11-14 then lights H1 at 230 V. No program yet: DirectSwitch makes DO1 follow DI1.',
    'PLC A1 je Unipi Patron S107. Dej mu 24 V ze zdroje G1 (napájeného přes F1, B6) na +24V a GND. Tlačítko S1 pošle +24 V na DI1, DIGND patří na 0 V. Výstupy spínají k 0 V: cívku K1 zapoj mezi +24 V a DO1, DOGND na 0 V a FBD na +24 V. Kontakt K1 11-14 pak rozsvítí H1 na 230 V. Program zatím žádný: DO1 kopíruje DI1 díky DirectSwitch.',
  ) + N_FOUR,
  success: t('Inputs in, outputs out, 24 V on one side and 230 V on the other. From now on the rest is software.', 'Vstupy dovnitř, výstupy ven, na jedné straně 24 V, na druhé 230 V. Od teď už je zbytek software.'),
  intro: {
    kicker: t('PLC · The hardware', 'PLC · Hardware'),
    headline: t('One box instead of a wall of relays', 'Jedna krabička místo stěny relé'),
    body: t('Every new idea in relay logic costs another relay and a dozen wires. A PLC takes the buttons in on one side, the coils out on the other, and what happens between them is a program. First it has to be wired, once: supply, inputs, outputs.', 'Každý nový nápad stojí v reléové logice další relé a tucet drátů. PLC na jedné straně bere tlačítka, na druhé pouští cívky a co se děje mezi nimi, je program. Nejdřív ho ale musíš zapojit, jednou: napájení, vstupy, výstupy.'),
    tools: [t('The PLC Unipi Patron S107', 'PLC Unipi Patron S107')], // i18n-ignore (brand names)
    knowledge: [t('Digital inputs and their common DIGND', 'Digitální vstupy a jejich společná svorka DIGND'), t('Transistor outputs that switch to 0 V', 'Tranzistorové výstupy, které spínají k 0 V'), t('Flyback diodes on the terminal FBD', 'Ochranné diody na svorce FBD')],
  },
  knowledge: [K_INPUT, K_SINK, K_PLC, K_SIGNAL],
  setup: { rails: 2, fuseA: 16, feedText: FEED_1, strips: [feed1(['N'])], loads: [] },
  bin: ['mcb1', 'psu', 'patron', 'start', 'relay24', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 PLC wiring · PLC-0-1', '=A1 zapojení PLC · PLC-0-1'),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 60, y: 480, dir: -1 } },
    slots: {
      mcb1: [{ x: 60, y: 110 }], 'relay:con': [{ x: 60, y: 260 }], lamp: [{ x: 60, y: 390 }], psu: [{ x: 170, y: 200 }],
      'patron:pwr': [{ x: 220, y: 340 }], sw: [{ x: 290, y: 240 }], 'patron:in': [{ x: 290, y: 340 }], 'relay:coil': [{ x: 446, y: 240 }], 'patron:out': [{ x: 420, y: 340 }],
    },
    loads: {},
  },
  goals: [
    {
      label: t('G1 gives A1 its 24 V, the right way round: PWR lights.', 'G1 dává A1 jeho 24 V, správně pólovaných: PWR svítí.'),
      met: (st) => has(st, 'patron') && ((r) => !r.bad && r.st.devs.some((d) => d.type === 'patron' && d.st.lit))(tryOut(st, [])) && !tryOut(st, [breakers('mcb1', false)]).st.devs.some((d) => d.type === 'patron' && d.st.lit),
    },
    {
      label: t('Hold S1: DI1 comes on, DO1 pulls K1 in, H1 lights. Let go: all off.', 'Drž S1: DI1 se zapne, DO1 přitáhne K1, H1 svítí. Pusť: vše se vypne.'),
      met: (st) => {
        const on = tryOut(st, [press('start', true)]);
        const off = tryOut(st, [press('start', true), press('start', false)]);
        const io = (r: typeof on): string => r.st.devs.filter((d) => d.type === 'patron').map((d) => `${d.st.din ?? 0}/${d.st.dout ?? 0}`).join();
        return !on.bad && !off.bad && io(on) === '1/1' && io(off) === '0/0' && coilOn(on.st, 'relay24') && lit(on.st, 'lamp') && !coilOn(off.st, 'relay24') && !lit(off.st, 'lamp') && !burnt(on.st);
      },
    },
    {
      label: t('FBD on +24 V: the diodes catch the coil’s kick.', 'FBD na +24 V: diody zachytí ráz cívky.'),
      met: (st) => {
        const uf = nets(st);
        const a = st.devs.find((d) => d.type === 'patron');
        const g = st.devs.find((d) => d.type === 'psu');
        return Boolean(a && g) && uf.f(`${a!.id}.FBD`) === uf.f(`${g!.id}.+`);
      },
    },
    wiresOk,
    allLocked,
    { label: t('Switch the feed on: A1 starts up. Then hold S1.', 'Zapni přívod: A1 naběhne. Pak podrž S1.'), met: (st) => st.feed && !st.fuse && st.devs.some((d) => d.type === 'patron' && d.st.lit) },
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const g = b.put('psu', 0, 70);
    const s1 = b.put('start', 1, 4);
    const a = b.put('patron', 1, 34);
    const k = b.put('relay24', 1, 120);
    const h1 = b.put('lamp', 1, 150);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${g.id}.L`, 'red', 0.75);
    b.wire(`${g.id}.N`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${g.id}.+`, `${a.id}.P24`, 'dblue', 0.75);
    b.wire(`${g.id}.-`, `${a.id}.GND`, 'dblue', 0.75);
    b.wire(`${g.id}.+`, `${s1.id}.13`, 'dblue', 0.75);
    b.wire(`${s1.id}.14`, `${a.id}.DI1`, 'dblue', 0.75);
    b.wire(`${g.id}.-`, `${a.id}.DIGND`, 'dblue', 0.75);
    b.wire(`${a.id}.GND`, `${a.id}.DOGND`, 'dblue', 0.75);
    b.wire(`${a.id}.P24`, `${a.id}.FBD`, 'dblue', 0.75);
    b.wire(`${a.id}.FBD`, `${k.id}.A1`, 'dblue', 0.75);
    b.wire(`${k.id}.A2`, `${a.id}.DO1`, 'dblue', 0.75);
    b.wire(`${f.id}.2`, `${k.id}.11`, 'red', 0.75);
    b.wire(`${k.id}.14`, `${h1.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, 'X1N.b2', 'lblue', 0.75);
    st.feed = true;
  },
};

export const PLC_CABINET: CabinetChallengeDef[] = [wire];
