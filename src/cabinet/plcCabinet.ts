/**
 * PLC Basics in the cabinet, on a Unipi Patron S107 with no program yet (DirectSwitch):
 * PLC-0-1 supply, one input, one output; PLC-0-2 what NO and NC inputs say at rest; PLC-2-1 from a
 * transistor output to a pump.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { K_PLC, K_SINK, PLC_CHALLENGES } from '../plc/plcChallenges';
import { plcCabinetDef } from './plcSetup';
import { builder, type CabinetState } from './model';
import { BASIC_BIN, FEED_1, K_SIGNAL, N_FOUR, allLocked, coilOn, feed1, pumpOut, wiresOk, type CabinetChallengeDef } from './rlyChallenges';
import { breakers, burnt, has, lit, nets, press, tryOut, type Step } from './sim';

const K_INPUT: KnowledgeCard = {
  title: t('Inputs that see 24 V', 'Vstupy, které vidí 24 V'),
  html: t(
    '<p>An input is on when there are <b>7 V or more</b> between its terminal and <b>DIGND</b>, and off below 3 V. So +24 V goes through the button to DI1, and DIGND must be joined to 0 V. The inputs are isolated from the rest of the controller by light: forget DIGND and they see nothing.</p><p><b>DirectSwitch</b> is a setting of the Patron: an output follows the input of the same number with no program at all. Good for testing the wiring, and that is what this level uses.</p>',
    '<p>Vstup je zapnutý, když je mezi jeho svorkou a <b>DIGND</b> aspoň <b>7 V</b>, a vypnutý pod 3 V. +24 V tedy vede přes tlačítko na DI1 a DIGND musí být spojené s 0 V. Vstupy jsou od zbytku automatu oddělené světlem: zapomeň na DIGND a nevidí nic.</p><p><b>DirectSwitch</b> je nastavení Patronu: výstup kopíruje vstup se stejným číslem úplně bez programu. Hodí se na vyzkoušení zapojení, a přesně to dělá tahle úroveň.</p>',
  ),
  wiki: 'Opto-isolator', // i18n-ignore (article name)
};

const K_REST: KnowledgeCard = {
  title: t('What an input says at rest', 'Co vstup říká v klidu'),
  html: t(
    '<p>A <b>make contact (NO)</b> sends 24 V only while pressed: its input is <b>0 at rest</b>. A <b>break contact (NC)</b> sends it all the time and stops when pressed: <b>1 at rest</b>. The PLC sees only the voltage, never the button.</p><p>So STOP buttons are NC. A cut wire, a loose clamp and a pressed STOP all look the same from inside, 0, and the machine stops. The green lights over the terminals show each input as it is: the first place to look when something does not work.</p>',
    '<p><b>Spínací kontakt (NO)</b> posílá 24 V, jen dokud ho držíš: jeho vstup je <b>v klidu 0</b>. <b>Rozpínací (NC)</b> je posílá pořád a po stisku přestane: <b>v klidu 1</b>. PLC vidí jen napětí, tlačítko nikdy.</p><p>Proto jsou tlačítka STOP rozpínací. Přerušený vodič, uvolněná svorka i stisknutý STOP vypadají zevnitř stejně, jako 0, a stroj se zastaví. Zelená světýlka u svorek ukazují každý vstup tak, jak je: tam se podívej nejdřív, když něco nefunguje.</p>',
  ),
  wiki: 'Fail-safe', // i18n-ignore (article name)
};

const K_LADDER_UP: KnowledgeCard = {
  title: t('Small switches big, in steps', 'Malé spíná velké, po stupních'),
  html: t(
    '<p>An output of the Patron is a transistor for 24 V DC and at most <b>0.75 A</b>. It cannot switch 230 V at all. So it switches the coil of an <b>interface relay</b>, a few milliamps at 24 V. The relay’s contact switches 230 V to the <b>contactor’s</b> coil, and the contactor switches the pump, inrush and all.</p><p>Each step also keeps two worlds apart: the coil’s side and the contact’s side share no wire, so 230 V never comes near the controller.</p>',
    '<p>Výstup Patronu je tranzistor na 24 V DC a nejvýš <b>0.75 A</b>. 230 V nesepne vůbec. Spíná proto cívku <b>vazebního relé</b>, pár miliampérů na 24 V. Kontakt relé pustí 230 V na cívku <b>stykače</b> a stykač spíná čerpadlo i s jeho záběrovým proudem.</p><p>Každý stupeň zároveň odděluje dva světy: strana cívky a strana kontaktu nemají společný jediný vodič, takže se 230 V k automatu nikdy nedostane.</p>',
  ),
  wiki: 'Contactor', // i18n-ignore (article name)
};

const patronIo = (st: CabinetState): string => st.devs.filter((d) => d.type === 'patron').map((d) => `${d.st.din ?? 0}/${d.st.dout ?? 0}`).join();
/** Every wire on the STOP button comes off. */
const looseStop: Step = (st) => {
  const ids = st.devs.filter((d) => d.type === 'stop').map((d) => `${d.id}.`);
  st.wires = st.wires.filter((w) => !ids.some((id) => w.a.startsWith(id) || w.b.startsWith(id)));
};
const fbdOnPlus = (st: CabinetState): boolean => {
  const uf = nets(st);
  const a = st.devs.find((d) => d.type === 'patron');
  const g = st.devs.find((d) => d.type === 'psu');
  return Boolean(a && g) && uf.f(`${a!.id}.FBD`) === uf.f(`${g!.id}.+`);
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
    b.wire(`${f.id}.2`, `${g.id}.L`, 'black', 0.75);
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

/* ------------------------------------------------------------------ PLC-0-2 */

const twoIo: CabinetChallengeDef = {
  id: 'plc-two-io',
  title: t('What the inputs say at rest', 'Co říkají vstupy v klidu'),
  brief: t(
    'Now two of each. The green button S1 (NO) goes to DI1, the red S2 (NC) to DI2, both from +24 V. DO1 pulls relay K1, which lights the green H1; DO2 pulls K2, which lights the red H2. Supply and commons as before: DIGND and DOGND to 0 V, FBD to +24 V. DirectSwitch still copies inputs to outputs. Look at H2 before you touch anything.',
    'Teď od každého dvě. Zelené tlačítko S1 (spínací) patří na DI1, červené S2 (rozpínací) na DI2, obě z +24 V. DO1 přitáhne relé K1 a to rozsvítí zelenou H1, DO2 přitáhne K2 a to rozsvítí červenou H2. Napájení a společné svorky jako minule: DIGND a DOGND na 0 V, FBD na +24 V. DirectSwitch pořád kopíruje vstupy na výstupy. Než na něco sáhneš, podívej se na H2.',
  ) + N_FOUR,
  success: t('One input is 0 at rest, the other 1, and only the button decides which. Remember it when you write the program.', 'Jeden vstup je v klidu 0, druhý 1, a rozhoduje o tom jen druh tlačítka. Vzpomeň si na to, až budeš psát program.'),
  knowledge: [K_REST, K_INPUT, K_SINK, K_SIGNAL],
  setup: { rails: 3, fuseA: 16, feedText: FEED_1, strips: [feed1(['N'])], loads: [] },
  bin: ['mcb1', 'psu', 'patron', 'start', 'stop', 'relay24', 'lamp', 'lampRed', 'term4', ...BASIC_BIN],
  sch: {
    title: t('=A1 two inputs, two outputs · PLC-0-2', '=A1 dva vstupy, dva výstupy · PLC-0-2'),
    fixed: { X1L: { x: 50, y: 50, dir: 1 }, X1PE: { x: 100, y: 50, dir: 1 }, X1N: { x: 172, y: 480, dir: -1 } },
    slots: {
      mcb1: [{ x: 50, y: 110 }], 'relay:con': [{ x: 50, y: 260 }, { x: 125, y: 260 }], lamp: [{ x: 58, y: 390 }, { x: 133, y: 390 }], psu: [{ x: 232, y: 190 }],
      'patron:pwr': [{ x: 228, y: 340 }], sw: [{ x: 290, y: 240 }], stop: [{ x: 355, y: 240 }], 'patron:in': [{ x: 290, y: 340 }], 'relay:coil': [{ x: 440, y: 240 }, { x: 515, y: 240 }], 'patron:out': [{ x: 420, y: 340 }], term4: [{ x: 290, y: 150 }, { x: 355, y: 150 }],
    },
    loads: {},
  },
  goals: [
    {
      label: t('Hands off: DI1 is 0 and DI2 is 1, so H2 is lit and H1 is not.', 'Nikdo na nic nesahá: DI1 je 0 a DI2 je 1, takže H2 svítí a H1 ne.'),
      met: (st) => ((r) => !r.bad && patronIo(r.st) === '2/2' && lit(r.st, 'lampRed') && !lit(r.st, 'lamp'))(tryOut(st, [])),
    },
    {
      label: t('Hold S1: H1 lights as well. Hold S2: H2 goes dark.', 'Drž S1: rozsvítí se i H1. Drž S2: H2 zhasne.'),
      met: (st) => {
        const a = tryOut(st, [press('start', true)]);
        const b = tryOut(st, [press('stop', true)]);
        return !a.bad && !b.bad && patronIo(a.st) === '3/3' && lit(a.st, 'lamp') && lit(a.st, 'lampRed') && patronIo(b.st) === '0/0' && !lit(b.st, 'lampRed') && !burnt(a.st);
      },
    },
    {
      label: t('If the wires of S2 came off, DI2 would go to 0, like a pressed STOP; S1 would not notice.', 'Kdyby upadly vodiče od S2, spadl by DI2 na 0, jako při stisku STOP; S1 by nic nepoznalo.'),
      met: (st) => has(st, 'stop') && patronIo(tryOut(st, []).st) === '2/2' && patronIo(tryOut(st, [looseStop, press('start', true)]).st) === '1/1',
    },
    { label: t('FBD on +24 V: the diodes catch the kick of both coils.', 'FBD na +24 V: diody zachytí ráz obou cívek.'), met: fbdOnPlus },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 30);
    const g = b.put('psu', 0, 70);
    const a = b.put('patron', 1, 34);
    const s1 = b.put('start', 1, 4);
    const s2 = b.put('stop', 1, 112);
    const k1 = b.put('relay24', 2, 10);
    const k2 = b.put('relay24', 2, 34);
    const h1 = b.put('lamp', 2, 70);
    const h2 = b.put('lampRed', 2, 96);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${g.id}.L`, 'black', 0.75);
    b.wire(`${g.id}.N`, 'X1N.b', 'lblue', 0.75);
    b.wire(`${g.id}.+`, `${a.id}.P24`, 'dblue', 0.75);
    b.wire(`${g.id}.-`, `${a.id}.GND`, 'dblue', 0.75);
    b.wire(`${g.id}.+`, `${s1.id}.13`, 'dblue', 0.75);
    b.wire(`${s1.id}.13`, `${s2.id}.11`, 'dblue', 0.75);
    b.wire(`${s1.id}.14`, `${a.id}.DI1`, 'dblue', 0.75);
    b.wire(`${s2.id}.12`, `${a.id}.DI2`, 'dblue', 0.75);
    b.wire(`${g.id}.-`, `${a.id}.DIGND`, 'dblue', 0.75);
    b.wire(`${a.id}.GND`, `${a.id}.DOGND`, 'dblue', 0.75);
    b.wire(`${a.id}.P24`, `${a.id}.FBD`, 'dblue', 0.75);
    b.wire(`${a.id}.FBD`, `${k1.id}.A1`, 'dblue', 0.75);
    b.wire(`${k1.id}.A1`, `${k2.id}.A1`, 'dblue', 0.75);
    b.wire(`${k1.id}.A2`, `${a.id}.DO1`, 'dblue', 0.75);
    b.wire(`${k2.id}.A2`, `${a.id}.DO2`, 'dblue', 0.75);
    b.wire(`${f.id}.2`, `${k1.id}.11`, 'red', 0.75);
    b.wire(`${k1.id}.11`, `${k2.id}.11`, 'red', 0.75);
    b.wire(`${k1.id}.14`, `${h1.id}.X1`, 'red', 0.75);
    b.wire(`${k2.id}.14`, `${h2.id}.X1`, 'red', 0.75);
    b.wire(`${h1.id}.X2`, 'X1N.b2', 'lblue', 0.75);
    b.wire(`${h2.id}.X2`, `${h1.id}.X2`, 'lblue', 0.75);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ PLC-2-1 */

const bigLoad: CabinetChallengeDef = {
  id: 'plc-big-load',
  title: t('From 24 V to the pump', 'Od 24 V k čerpadlu'),
  brief: t(
    'The PLC should run the pump M1 on X2: 230 V and a hard inrush, far too much for a transistor. Go in steps: S1 (NO) to DI1; DO1 pulls the relay K1 at 24 V; K1’s 11-14 switches 230 V from F1 (B6) to the coil of the contactor KM1; KM1 switches the pump behind Q1 (C10). DirectSwitch: DO1 follows DI1. Nothing at 230 V may touch A1.',
    'PLC má spouštět čerpadlo M1 na X2: 230 V a prudký záběr, na tranzistor příliš. Jdi po stupních: S1 (spínací) na DI1; DO1 přitáhne relé K1 na 24 V; jeho kontakt 11-14 pustí 230 V z F1 (B6) na cívku stykače KM1; KM1 spíná čerpadlo za Q1 (C10). DirectSwitch: DO1 kopíruje DI1. Nic na 230 V se nesmí dotknout A1.',
  ) + N_FOUR,
  success: t('Milliamps switch a relay, the relay a contactor, the contactor a pump. The program will never notice how big the machine is.', 'Miliampéry spínají relé, relé stykač, stykač čerpadlo. Program se nikdy nedozví, jak je stroj velký.'),
  knowledge: [K_LADDER_UP, K_SINK, K_INPUT],
  setup: {
    rails: 3, fuseA: 16, feedText: FEED_1,
    strips: [feed1(['N']), pumpOut([{ id: 'X2L', label: 'L', type: 'term', power: true }, { id: 'X2N', label: 'N', type: 'termN' }, { id: 'X2PE', label: 'PE', type: 'termPE' }], '3G1.5')],
    loads: [{ id: 'M1', name: 'M1', desc: t('pump 230 V', 'čerpadlo 230 V'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1c', 'mcb1', 'psu', 'patron', 'start', 'relay24', 'km', 'term4', ...BASIC_BIN],
  sch: {
    title: t('=A1 PLC and pump · PLC-2-1', '=A1 PLC a čerpadlo · PLC-2-1'),
    fixed: { X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 150, y: 45, dir: 1 }, X1N: { x: 182, y: 480, dir: -1 }, X2L: { x: 50, y: 350, dir: -1 }, X2N: { x: 90, y: 350, dir: -1 }, X2PE: { x: 150, y: 350, dir: -1 } },
    slots: {
      mcb1c: [{ x: 50, y: 115 }], mcb1: [{ x: 228, y: 95 }], 'km:main': [{ x: 50, y: 235 }], psu: [{ x: 240, y: 215 }], 'patron:pwr': [{ x: 228, y: 330 }], sw: [{ x: 320, y: 215 }], 'patron:in': [{ x: 290, y: 330 }],
      'relay:coil': [{ x: 446, y: 240 }], 'patron:out': [{ x: 420, y: 330 }], 'relay:con': [{ x: 380, y: 95 }], 'km:coil': [{ x: 388, y: 160 }], 'km:aux': [{ x: 400, y: 440 }], 'km:aux2': [{ x: 470, y: 440 }], term4: [{ x: 440, y: 90 }, { x: 500, y: 90 }],
    },
    loads: { M1: { box: { x: 30, y: 380, w: 138, h: 50 }, lines: [[[50, 350], [50, 380]], [[90, 350], [90, 380]], [[150, 350], [150, 380]]] } },
  },
  goals: [
    {
      label: t('Hold S1: DO1 pulls K1, K1 pulls KM1, M1 runs. Let go: it stops.', 'Drž S1: DO1 přitáhne K1, K1 přitáhne KM1, M1 běží. Pusť: zastaví se.'),
      met: (st) => {
        const on = tryOut(st, [press('start', true)]);
        const off = tryOut(st, [press('start', true), press('start', false)]);
        return !on.bad && !off.bad && patronIo(on.st) === '1/1' && coilOn(on.st, 'relay24') && coilOn(on.st, 'km') && on.st.out.M1 === 'on' && off.st.out.M1 === 'off' && !burnt(on.st);
      },
    },
    {
      label: t('The pump through Q1 (C10), PLC and coils through F1 (B6).', 'Čerpadlo přes Q1 (C10), PLC a cívky přes F1 (B6).'),
      met: (st) => {
        const noF = tryOut(st, [breakers('mcb1', false), press('start', true)]).st;
        const noQ = tryOut(st, [breakers('mcb1c', false), press('start', true)]).st;
        return has(st, 'mcb1c') && has(st, 'mcb1') && tryOut(st, [press('start', true)]).st.out.M1 === 'on' && noF.out.M1 === 'off' && !noF.devs.some((d) => d.type === 'patron' && d.st.lit) && noQ.out.M1 === 'off';
      },
    },
    { label: t('FBD on +24 V: the diodes catch K1’s kick.', 'FBD na +24 V: diody zachytí ráz K1.'), met: fbdOnPlus },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 30);
    const f = b.put('mcb1', 0, 50);
    const g = b.put('psu', 0, 80);
    const s1 = b.put('start', 1, 4);
    const a = b.put('patron', 1, 34);
    const k = b.put('relay24', 1, 116);
    const km = b.put('km', 2, 20);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, `${km.id}.1`, 'black', 1);
    b.wire(`${km.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X2N.t', 'X1N.b', 'lblue', 1);
    b.wire(`${q.id}.2`, `${f.id}.1`, 'black', 1);
    b.wire(`${f.id}.2`, `${g.id}.L`, 'black', 0.75);
    b.wire(`${g.id}.N`, 'X1N.b2', 'lblue', 0.75);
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
    b.wire(`${k.id}.14`, `${km.id}.A1`, 'red', 1);
    b.wire(`${km.id}.A2`, `${g.id}.N`, 'lblue', 1);
  },
};

/** The levels that end with the wiring, and every ladder, Structured Text and Function Block level: wiring first, then its program. */
export const PLC_CABINET: CabinetChallengeDef[] = [wire, twoIo, bigLoad, ...Object.values(PLC_CHALLENGES).map(plcCabinetDef)];
