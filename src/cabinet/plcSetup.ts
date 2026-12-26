/**
 * A PLC level or challenge as a cabinet: its machine stands outside on the strip X2, the 24 V supply
 * is mounted, the controller and every wire to it are the player's. Two phases: the wiring (the goals
 * made here), then the program (the goals of the PLC def). Every ladder and Structured Text level and
 * every SBX-PLC challenge goes through here.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import type { PlcChallengeDef } from '../plc/plcChallenges';
import { tableRows, type Plant } from '../plc/plants';
import { linkUp, plug, rowOk, type NetSetup } from '../net/net';
import { RAIL_MM, TERM_W, builder, contactKey, outKey, type CabinetSetup, type CabinetState, type LoadDef, type StripDef, type StripTermDef } from './model';
import { FEED_1, allLocked, feed1, wiresOk, type CabinetChallengeDef, type CabinetGoal } from './rlyChallenges';
import type { SchLayout, SchPin } from './schematicDraw';
import { breakers, has, input, nets, program, tryOut } from './sim';

export const MACHINE = 'PLANT';

/** The strip X2 on this rail for a machine, and the machine as a load on it. */
export function plantStrip(plant: Plant, rail: number, x?: number): { strip: StripDef; load: LoadDef } {
  const analog = Boolean(plant.ain || plant.aout);
  const term = (id: string, label: string): StripTermDef => ({ id: `X2${id}`, label, type: 'term', core: { color: 'grey', cs: 0.75 } });
  const terms = [
    term('P', '+'),
    ...(analog ? [term('M', '0V')] : []),
    ...plant.inputs.map((i) => term(`I${i.n}`, i.sym)),
    ...plant.outputs.map((o) => term(`O${o.n}`, o.sym)),
    ...(plant.ain ? [term('AI', plant.ain.sym)] : []),
    ...(plant.aout ? [term('AO', plant.aout.sym)] : []),
  ];
  const n = terms.length;
  return {
    strip: { name: 'X2', rail, x: x ?? RAIL_MM - n * TERM_W, ext: 'bot', cable: { type: `${n}×0.75`, gland: 'M20', dia: '6–13' }, terms },
    load: {
      id: MACHINE, name: plant.title, desc: t('24 V machine', 'stroj na 24 V'), kind: 'plant', pins: terms.map((k) => `${k.id}.b`),
      io: {
        plus: 'X2P.b', ...(analog ? { zero: 'X2M.b' } : {}),
        di: plant.inputs.map((i) => ({ n: i.n, sym: i.sym, pin: `X2I${i.n}.b` })),
        out: plant.outputs.map((o) => ({ n: o.n, sym: o.sym, pin: `X2O${o.n}.b` })),
        ...(plant.ain ? { ai: { sym: plant.ain.sym, pin: 'X2AI.b' } } : {}),
        ...(plant.aout ? { ao: { sym: plant.aout.sym, pin: 'X2AO.b' } } : {}),
      },
    },
  };
}

/** Where the strip's terminals and the machine go in the schematic: each terminal straight above the pin of the PLC it belongs to. */
export function plantSheet(plant: Plant, at: { in: number; out: number; ana: number; plus: number; zero: number; y: number; top: number }): { fixed: Record<string, SchPin>; load: SchLayout['loads'][string] } {
  const pin = (x: number): SchPin => ({ x, y: at.y, dir: 1 });
  const fixed: Record<string, SchPin> = { X2P: pin(at.plus) };
  for (const i of plant.inputs) fixed[`X2I${i.n}`] = pin(at.in + (i.n - 1) * 26);
  for (const o of plant.outputs) fixed[`X2O${o.n}`] = pin(at.out + o.n * 26);
  if (plant.ain || plant.aout) fixed.X2M = pin(at.zero);
  if (plant.ain) fixed.X2AI = pin(at.ana);
  if (plant.aout) fixed.X2AO = pin(at.ana + 26);
  const xs = Object.values(fixed).map((p) => p.x);
  const x = Math.min(...xs) - 16;
  const box = { x, y: at.top, w: Math.max(...xs) + 26 - x, h: at.y - at.top - 22 };
  return { fixed, load: { box, lines: xs.map((px) => [[px, box.y + box.h], [px, at.y - 3.4]]) } };
}

const K_WIRE_PLC: KnowledgeCard = {
  title: t('Two phases: wiring, then program', 'Dvě fáze: zapojení, pak program'),
  html: t(
    '<p><b>1. Wiring</b> (Cabinet or Schematic). The 24 V supply is there; clip the PLC onto the lower rail and wire:</p><ul><li><b>+24V</b> and <b>GND</b>: its own supply</li><li><b>DIGND</b> and <b>DOGND</b> to 0 V, <b>FBD</b> to +24 V</li><li><b>X2:+</b> to +24 V: the machine’s contacts and loads take it from there</li><li>every sensor from X2 to its <b>DI</b>, every load from X2 to its <b>DO</b></li></ul><p><b>2. Program</b> (Code). Feed on, PLC to RUN. The program reaches the machine only through your wires. Tap the tabs to have two or three windows open.</p>',
    '<p><b>1. Zapojení</b> (Rozvaděč nebo Schéma). Zdroj 24 V už tam je; nacvakni PLC na spodní lištu a zapoj:</p><ul><li><b>+24V</b> a <b>GND</b>: jeho vlastní napájení</li><li><b>DIGND</b> a <b>DOGND</b> na 0 V, <b>FBD</b> na +24 V</li><li><b>X2:+</b> na +24 V: odtud ho berou kontakty i zátěže stroje</li><li>každý snímač z X2 na jeho <b>DI</b>, každou zátěž z X2 na její <b>DO</b></li></ul><p><b>2. Program</b> (Kód). Zapni přívod, PLC do RUN. Program se ke stroji dostane jen po tvých vodičích. Záložkami si otevřeš dvě nebo tři okna naráz.</p>',
  ),
  wiki: 'Programmable_logic_controller',
};
const K_ANALOG_WIRE: KnowledgeCard = {
  title: t('Wiring 0–10 V', 'Zapojení 0–10 V'),
  html: t(
    '<p>An analog signal is a voltage <b>against something</b>: its 0 V. So the PLC’s <b>AGND</b> and the machine’s <b>X2:0V</b> both go to 0 V, else the number means nothing. The signal itself is one wire: from the sensor to <b>AI</b>, from <b>AOR</b> (the program calls it AO1) to the drive.</p><p>On real machines it runs in a shielded cable, away from motor wires.</p>',
    '<p>Analogový signál je napětí <b>vůči něčemu</b>: vůči své 0 V. Proto patří na 0 V jak <b>AGND</b> automatu, tak <b>X2:0V</b> stroje, jinak to číslo nic neznamená. Samotný signál je jeden vodič: ze snímače na <b>AI</b>, z <b>AOR</b> (v programu se jmenuje AO1) do pohonu.</p><p>Na skutečných strojích vede stíněným kabelem, dál od vodičů k motorům.</p>',
  ),
  wiki: 'Analog_signal',
};

const plc = (st: CabinetState) => st.devs.find((d) => d.type === 'patron');
const list = (xs: { n: number; sym: string }[], term: string): string => xs.map((x) => `X2:${x.sym} → ${term}${x.n}`).join(', ');

/** Phase 1: every wire between the supply, the PLC and the machine. */
export function wiringGoals(plant: Plant, load: LoadDef): CabinetGoal[] {
  const ins = plant.inputs;
  const outs = plant.outputs;
  const din = (r: { st: CabinetState }): number => plc(r.st)?.st.din ?? 0;
  const running = (r: { st: CabinetState }): string => outs.filter((o) => r.st.out[outKey(load, o.n)] === 'on').map((o) => o.n).join();
  const goals: CabinetGoal[] = [
    {
      label: t('A1 is on the rail and gets its 24 V from G1 the right way round: +24V and GND.', 'A1 je na liště a dostává z G1 svých 24 V správně pólovaných: +24V a GND.'),
      met: (st) => {
        if (!has(st, 'patron')) return false;
        const r = tryOut(st, []);
        return !r.bad && Boolean(plc(r.st)?.st.lit) && !plc(tryOut(st, [breakers('mcb1', false)]).st)?.st.lit;
      },
    },
    {
      label: t(`Each contact of the machine reaches its own input: ${list(ins, 'DI')}. X2:+ on +24 V, DIGND on 0 V.`, `Každý kontakt stroje dojde na svůj vstup: ${list(ins, 'DI')}. X2:+ na +24 V, DIGND na 0 V.`),
      met: (st) => has(st, 'patron') && ins.every((i) => {
        const r = tryOut(st, [program(0), input(contactKey(i.n), true)]);
        return !r.bad && din(r) === 1 << (i.n - 1);
      }) && din(tryOut(st, [program(0)])) === 0,
    },
  ];
  if (outs.length) {
    goals.push(
      {
        label: t(`Each output works its own load: ${list(outs, 'DO')}. DOGND on 0 V.`, `Každý výstup spíná svou zátěž: ${list(outs, 'DO')}. DOGND na 0 V.`),
        met: (st) => has(st, 'patron') && outs.every((o) => {
          const r = tryOut(st, [program(1 << (o.n - 1))]);
          return !r.bad && running(r) === String(o.n);
        }) && running(tryOut(st, [program(0)])) === '',
      },
      {
        label: t('FBD on +24 V: its diodes catch the kick of coils.', 'FBD na +24 V: jeho diody zachytí ráz cívek.'),
        met: (st) => {
          const uf = nets(st);
          const a = plc(st);
          const g = st.devs.find((d) => d.type === 'psu');
          return Boolean(a && g) && uf.f(`${a!.id}.FBD`) === uf.f(`${g!.id}.+`);
        },
      },
    );
  }
  if (plant.ain || plant.aout) {
    const names = [...(plant.ain ? [`X2:${plant.ain.sym} → AI`] : []), ...(plant.aout ? [`X2:${plant.aout.sym} → AOR`] : [])].join(', ');
    goals.push({
      label: t(`The 0–10 V: ${names}. AGND and X2:0V on 0 V.`, `Signál 0–10 V: ${names}. AGND a X2:0V na 0 V.`),
      met: (st) => {
        const r = tryOut(st, [program(0)]);
        return !r.bad && (!plant.ain || r.st.out[outKey(load, 'ai')] === 'on') && (!plant.aout || r.st.out[outKey(load, 'ao')] === 'on');
      },
    });
  }
  const withPlc = (g: CabinetGoal): CabinetGoal => ({ label: g.label, met: (st) => has(st, 'patron') && g.met(st) });
  return [...goals, withPlc(wiresOk), withPlc(allLocked)];
}

/* ---- a machine on the network: the switch is there and wired, A1's cable and its table are the player's ---- */

const LAN = { mask: '255.255.255.0' };
const plantNet = (): NetSetup => ({
  nodes: [
    { id: 'A1', name: 'A1', desc: 'PLC', model: 'patron', ip: '192.168.1.50', ...LAN }, // i18n-ignore (the same in both)
    { id: 'P1', name: 'P1', desc: t('pump', 'vývěva'), model: 'pump', ip: '192.168.1.41', ...LAN },
    { id: 'Y1', name: 'Y1', desc: t('valve', 'ventil'), model: 'valve', ip: '192.168.1.40', ...LAN },
  ],
  cables: [['P1:lan', 'sw:2'], ['Y1:lan', 'sw:3'], ['pc:lan', 'sw:5']],
  tool: { ip: '192.168.1.41', count: 5, fmt: 'u16' },
});
const powered = (st: CabinetState): { sw: boolean; plc: boolean } => {
  const { devs } = tryOut(st, []).st;
  const lit = (type: string): boolean => devs.some((d) => d.type === type && Boolean(d.st.lit));
  return { sw: lit('esw'), plc: lit('patron') };
};
function netGoals(plant: Plant): CabinetGoal[] {
  const table = tableRows(plant.net!);
  const rows = (dir: 'in' | 'out' | 'set') => (st: CabinetState): boolean => table.every((v) => v.dir !== dir || rowOk(st.net!, v));
  const names = (dir: 'in' | 'out' | 'set'): string => table.filter((v) => v.dir === dir && !v.link).map((v) => v.v).join(', ');
  return [
    {
      label: t('A1, P1 and Y1 are plugged into the switch and all of them have a link.', 'A1, P1 i Y1 jsou zapojené do switche a všechny mají spojení.'),
      met: (st) => {
        const p = powered(st);
        return ['A1', 'P1', 'Y1'].every((id) => linkUp(st.net!, st.setup.net!, `${id}:lan`, p) && st.net!.cables.some((c) => [c.a, c.b].includes(`${id}:lan`) && [c.a, c.b].some((k) => k.startsWith('sw:'))));
      },
    },
    { label: t(`The PLC’s table, what it reads: ${names('in')}.`, `Tabulka PLC, co čte: ${names('in')}.`), met: rows('in') },
    { label: t(`The PLC’s table, what it writes: ${names('out')}.`, `Tabulka PLC, co zapisuje: ${names('out')}.`), met: rows('out') },
    ...(plant.net!.sets ? [{ label: t(`The PLC’s table, the watchdogs: ${names('set')}.`, `Tabulka PLC, hlídací časy: ${names('set')}.`), met: rows('set') }] : []),
  ];
}

export function plcCabinetDef(def: PlcChallengeDef): CabinetChallengeDef {
  const { plant } = def;
  const { strip, load } = plantStrip(plant, 1);
  const analog = Boolean(plant.ain || plant.aout);
  const setup: CabinetSetup = {
    rails: 2, fuseA: 16, feedText: FEED_1, strips: [feed1(), strip], loads: [load], ...(plant.net && { net: plantNet() }),
    // The 230 V side is the same in every level and was learnt before: it is there from the start.
    pre: {
      parts: [{ id: 'F1', type: 'mcb1', rail: 0, x: 30 }, { id: 'G1', type: 'psu', rail: 0, x: 70 }, ...(plant.net ? [{ id: 'KF1', type: 'esw' as const, rail: 0, x: 145 }] : [])],
      wires: [
        { a: 'X1L.b', b: 'F1.1', color: 'black', cs: 2.5 },
        { a: 'F1.2', b: 'G1.L', color: 'black', cs: 0.75 },
        { a: 'G1.N', b: 'X1N.b', color: 'lblue', cs: 0.75 },
        ...(plant.net ? [{ a: 'G1.+', b: 'KF1.V1+', color: 'red' as const, cs: 0.75 }, { a: 'G1.-', b: 'KF1.V1-', color: 'dblue' as const, cs: 0.75 }] : []),
      ],
    },
  };
  const sheet = plantSheet(plant, { in: 170, out: 310, ana: 484, plus: 130, zero: 456, y: 225, top: 78 });
  return {
    id: def.id,
    title: def.title,
    brief: def.brief,
    success: def.success,
    intro: def.intro,
    knowledge: [...def.knowledge, ...(analog ? [K_ANALOG_WIRE] : []), K_WIRE_PLC],
    setup,
    bin: ['mcb1', 'psu', 'patron', ...(plant.net ? ['esw' as const] : []), 'term4', 'term', 'termN', 'termPE'],
    sch: {
      title: `=A1 PLC · ${plant.title}`,
      fixed: { X1L: { x: 48, y: 45, dir: 1 }, X1N: { x: 84, y: 45, dir: 1 }, X1PE: { x: 138, y: 45, dir: 1 }, ...sheet.fixed },
      slots: { mcb1: [{ x: 48, y: 110 }], psu: [{ x: 60, y: 225 }], ...(plant.net && { esw: [{ x: 84, y: 450 }] }), 'patron:pwr': [{ x: plant.net ? 112 : 48, y: 365 }], 'patron:in': [{ x: 170, y: 365 }], 'patron:out': [{ x: 310, y: 365 }], 'patron:ana': [{ x: 484, y: 365 }], term4: [0, 1, 2, 3, 4, 5].map((i) => ({ x: 60 + i * 50, y: plant.net ? 520 : 450 })), term: [0, 1, 2, 3, 4, 5].map((i) => ({ x: 60 + i * 50, y: plant.net ? 560 : 490 })) },
      loads: { [MACHINE]: sheet.load },
      dense: 'X2',
    },
    goals: [...wiringGoals(plant, load), ...(plant.net ? netGoals(plant) : [])],
    ...(plant.net && { net: { notes: [], open: ['net', 'cab'] as ('cab' | 'net')[] } }),
    plc: def,
    solve(st) {
      const b = builder(st);
      const a = b.put('patron', 1, 20).id;
      const w = (x: string, y: string, color: 'red' | 'dblue' | 'black' = 'dblue'): void => b.wire(x, y, color, 0.75);
      w('G1.+', `${a}.P24`, 'red');
      w('G1.-', `${a}.GND`);
      // With the network switch G1's clamps are full: its own go on from there.
      w(plant.net ? 'KF1.V1+' : 'G1.+', 'X2P.t', 'red');
      w(plant.net ? 'KF1.V1-' : 'G1.-', `${a}.DIGND`);
      if (plant.outputs.length) {
        w(`${a}.P24`, `${a}.FBD`, 'red');
        w(`${a}.GND`, `${a}.DOGND`);
      }
      if (analog) {
        w(`${a}.DIGND`, `${a}.AGND`);
        w(`${a}.AGND`, 'X2M.t');
      }
      for (const i of plant.inputs) w(`X2I${i.n}.t`, `${a}.DI${i.n}`);
      for (const o of plant.outputs) w(`X2O${o.n}.t`, `${a}.DO${o.n}`);
      if (plant.ain) w('X2AI.t', `${a}.AI`);
      if (plant.aout) w('X2AO.t', `${a}.AO`);
      if (plant.net) {
        plug(st.net!, 'A1:lan', 'sw:1');
        st.net!.map = Object.fromEntries(tableRows(plant.net).filter((v) => !v.link).map(({ v, node, addr, bit, on }) => [v, { node, addr, bit, on }]));
      }
      st.feed = true;
    },
  };
}
