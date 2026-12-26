/**
 * Junctions (JCT), the hex after Terminals & Wires: how one potential reaches many wires.
 * JCT-0-1 the comb bridge, JCT-0-2 a 4-conductor block (WAGO 2004-14xx) as a junction, JCT-0-3 two
 * of them bridged for more ways, JCT-0-4 PE shared by the rail of a plastic box.
 * The first and the last moved here from TRM (2026-12-26) and keep their trm- ids, which saves use.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { RAIL_MM, TERM_W, bridgeOver, builder, type CabinetState, type StripDef, type StripTermDef } from './model';
import { isTerminal, type PartType } from './parts';
import { BASIC_BIN, FEED_1, allLocked, feed1, wiresOk, type CabinetChallengeDef, type CabinetGoal } from './rlyChallenges';
import { breakers, has, tryOut, wireChecks } from './sim';
import { K_RAIL, K_SECTION, K_TERMINALS, core, joined, outStrip } from './trmChallenges';

const FOUR_BIN: PartType[] = ['term4', 'termN4', 'termPE4'];

/* ------------------------------------------------------------------ shared pieces */

const oneWireEach = (st: CabinetState): boolean => st.wires.length > 0 && Object.values(wireChecks(st)).every((c) => !c.twin);

const noTwins: CabinetGoal = {
  label: t('One wire per clamp: neighbours joined by comb bridges, not by wire loops.', 'Jeden vodič na svorku: sousedy spojují hřebenové můstky, ne smyčky z drátu.'),
  met: (st) => has(st, 'jumper') && oneWireEach(st),
};

const oneWire: CabinetGoal = {
  label: t('One wire per clamp: no twin ferrules.', 'Jeden vodič do každého vývodu: žádné dvojité dutinky.'),
  met: oneWireEach,
};

/** The terminal blocks the player put on this potential. */
const blocksOn = (st: CabinetState, key: string) => st.devs.filter((d) => isTerminal(d.type) && !d.fixed && joined(st, `${d.id}.t`, key));

/** L branches on grey 4-conductor blocks and N on blue ones, exactly `n` of each and no other block between. */
const branched = (st: CabinetState, n: number): boolean =>
  ([['X21.t', 'term4'], ['X2N1.t', 'termN4']] as const).every(([key, type]) => {
    const on = blocksOn(st, key);
    return on.length === n && on.every((d) => d.type === type);
  }) && !joined(st, 'X21.t', 'X2N1.t');

/** Every load runs through Q1. */
const allRun = (names: string[]) => (st: CabinetState): boolean => {
  const on = tryOut(st, []);
  const off = tryOut(st, [breakers('mcb1c', false)]).st;
  return has(st, 'mcb1c') && !on.bad && names.every((m) => on.st.out[m] === 'on' && off.out[m] === 'off');
};

/** The blocks on this potential sit side by side under one comb bridge. */
const bridgedPair = (st: CabinetState, key: string): boolean => {
  const over = blocksOn(st, key).map((d) => bridgeOver(st, d));
  return over.length > 0 && over[0] !== null && over.every((j) => j === over[0]);
};

/* ------------------------------------------------------------------ knowledge */

export const K_JUMPER: KnowledgeCard = {
  title: t('The comb bridge', 'Hřebenový můstek'),
  html: t(
    '<p>Three fans, three N terminals, one N wire: instead of wire loops from terminal to terminal, a <b>comb bridge</b> (WAGO 2004-402 … 2004-410) pushes into the jumper slots in the middle of neighbouring blocks and joins them. Every clamp keeps room for its own wire.</p><p>It comes with 2 to 10 poles (tap it, then − and +) and carries 32 A. Bridge only what belongs together: the same phase, N with N, PE with PE.</p>',
    '<p>Tři ventilátory, tři svorky N, jeden vodič N: místo smyček z drátu ze svorky na svorku se do otvorů uprostřed sousedních svorek zasune <b>hřebenový můstek</b> (WAGO 2004-402 … 2004-410) a spojí je. Každá svorka si nechá místo pro svůj vlastní vodič.</p><p>Vyrábí se se 2 až 10 póly (klepni na něj, pak − a +) a snese 32 A. Spojuj jen to, co k sobě patří: stejnou fázi, N s N, PE s PE.</p>',
  ),
  wiki: 'Busbar', // i18n-ignore
};
export const K_FOUR: KnowledgeCard = {
  title: t('The 4-conductor block', 'Čtyřvodičová svorka'),
  html: t(
    '<p>A through block has one clamp at each end. Its longer sibling, the <b>4-conductor block</b>, has two at each end, and inside one copper bar joins all four: <b>four clamps, one potential</b>. One wire in, three out: a junction on the rail.</p><ul><li><b>2004-1401</b> grey: a phase or a signal</li><li><b>2004-1404</b> blue: N</li><li><b>2004-1407</b> green-yellow: PE, and its foot earths the rail</li></ul><p>All the current of the branches comes in through one clamp, 32 A at most. It is as wide as the other 2004 blocks (6.2 mm), so the same comb bridges fit.</p>',
    '<p>Průchozí svorka má na každém konci jeden vývod. Její delší sestra, <b>čtyřvodičová svorka</b>, má na každém konci dva a uvnitř všechny čtyři spojuje jeden měděný pásek: <b>čtyři vývody, jeden potenciál</b>. Jeden vodič dovnitř, tři ven: rozbočka na liště.</p><ul><li><b>2004-1401</b> šedá: fáze nebo signál</li><li><b>2004-1404</b> modrá: N</li><li><b>2004-1407</b> zelenožlutá: PE a její patka uzemní lištu</li></ul><p>Všechen proud větví přichází jedním vývodem, nejvýš 32 A. Je stejně široká jako ostatní svorky 2004 (6.2 mm), takže do ní pasují stejné hřebenové můstky.</p>',
  ),
  wiki: 'Terminal_block',
};
export const K_WAYS: KnowledgeCard = {
  title: t('Counting the clamps', 'Počítání vývodů'),
  html: t(
    '<p>A junction needs one clamp for the wire that feeds it and one for every branch. Three branches: 1 + 3 = 4, one 4-conductor block. Five branches: 1 + 5 = 6, so two blocks (8 clamps) joined by a 2-pole <b>comb bridge</b>.</p><p>Joining the blocks with a wire works too, but it eats a clamp in each. The bridge sits in slots of its own and leaves every clamp free, two of them here as a <b>reserve</b> for the next load.</p>',
    '<p>Rozbočka potřebuje jeden vývod pro vodič, který ji napájí, a jeden pro každou větev. Tři větve: 1 + 3 = 4, jedna čtyřvodičová svorka. Pět větví: 1 + 5 = 6, tedy dvě svorky (8 vývodů) spojené 2pólovým <b>hřebenovým můstkem</b>.</p><p>Spojit svorky jde i vodičem, jenže ten v každé zabere jeden vývod. Můstek má vlastní otvory a nechá všechny vývody volné, tady dva jako <b>rezervu</b> pro další spotřebič.</p>',
  ),
  wiki: 'Electrical_junction', // i18n-ignore
};

/* ------------------------------------------------------------------ JCT-0-1 */

const FANS = RAIL_MM - 9 * TERM_W;
const fanStrip = (): StripDef => outStrip('X2', 1, { type: '3 × 3G1', gland: '3 × M16', dia: '4.5–10' }, [
  ...[1, 2, 3].map((i): StripTermDef => ({ id: `X2${i}`, label: String(i), type: 'term', power: true, core: core('term', 1) })),
  ...[1, 2, 3].map((i): StripTermDef => ({ id: `X2N${i}`, label: `N${i}`, type: 'termN', core: core('termN', 1) })),
  ...[1, 2, 3].map((i): StripTermDef => ({ id: `X2PE${i}`, label: `PE${i}`, type: 'termPE', core: core('termPE', 1) })),
], FANS);

const combBridge: CabinetChallengeDef = {
  id: 'trm-comb-bridge',
  title: t('Comb bridge', 'Hřebenový můstek'),
  brief: t('Three cabinet fans M1, M2, M3 hang on X2: their L on X2:1–3, N on X2:N1–N3, PE on X2:PE1–PE3. Feed them all through Q1 (C10), with one wire per clamp: one L wire and one N wire into the strip, and comb bridges to share each along its three terminals. Tap a bridge to give it more poles. PE needs neither wire nor bridge: this is a steel cabinet, its rails sit on a mounting plate bonded to PE, and every green-yellow block clamps onto a rail.', 'Tři ventilátory rozvaděče M1, M2, M3 visí na X2: jejich L na X2:1–3, N na X2:N1–N3, PE na X2:PE1–PE3. Napájej je všechny přes Q1 (C10) a s jedním vodičem na svorku: jeden vodič L a jeden N do svorkovnice a hřebenové můstky je rozvedou po třech svorkách. Klepnutím na můstek mu přidáš póly. PE nepotřebuje vodič ani můstek: tohle je ocelový rozvaděč, jeho lišty sedí na montážní desce pospojené s PE a každá zelenožlutá svorka se svírá na lištu.'),
  success: t('Two bridges instead of four wire loops, and PE for free through the steel: tidy, every clamp free for its own wire, and nothing to come loose.', 'Dva můstky místo čtyř smyček z drátu a PE zadarmo přes ocel: čisté, každá svorka volná pro svůj vodič a nic se neuvolní.'),
  intro: {
    kicker: t('Automation · Junctions', 'Automatizace · Rozbočení'),
    headline: t('The comb bridge', 'Hřebenový můstek'),
    body: t('Many loads, one feed: the same L, N or PE has to reach a whole row of terminals. Wire loops from one block to the next would crowd every clamp with two wires. A comb bridge does it in one push.', 'Hodně spotřebičů, jeden přívod: stejná L, N nebo PE se musí dostat na celou řadu svorek. Smyčky z drátu ze svorky na svorku by do každé svorky nacpaly dva vodiče. Hřebenový můstek to udělá jedním zatlačením.'),
    tools: [t('Comb bridge WAGO 2004-4xx: drop it on terminal blocks side by side', 'Hřebenový můstek WAGO 2004-4xx: pusť ho na svorky vedle sebe'), t('Tap it: − and + set its poles (2 to 10)', 'Klepni na něj: − a + nastaví počet pólů (2 až 10)')],
    knowledge: [t('Bridging terminal blocks', 'Propojování řadových svorek'), t('One wire per clamp', 'Jeden vodič na svorku')],
  },
  knowledge: [K_JUMPER, K_RAIL, K_TERMINALS, K_SECTION],
  setup: {
    rails: 2,
    enclosure: 'metal',
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), fanStrip()],
    loads: [1, 2, 3].map((i) => ({ id: `M${i}`, name: `M${i}`, desc: t('fan 230 V', 'ventilátor 230 V'), kind: 'pump1' as const, pins: [`X2${i}.b`, `X2N${i}.b`], amps: 0.3 })),
  },
  bin: ['mcb1c', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 cabinet fans · JCT-0-1', '=A1 ventilátory rozvaděče · JCT-0-1'),
    fixed: {
      X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 470, y: 50, dir: 1 }, X1PE: { x: 510, y: 50, dir: 1 },
      ...Object.fromEntries([1, 2, 3].flatMap((i) => {
        const x = 60 + (i - 1) * 150;
        return [[`X2${i}`, { x, y: 290, dir: -1 }], [`X2N${i}`, { x: x + 30, y: 310, dir: -1 }], [`X2PE${i}`, { x: x + 60, y: 330, dir: -1 }]];
      })),
    },
    slots: { mcb1c: [{ x: 60, y: 170 }] },
    loads: Object.fromEntries([1, 2, 3].map((i) => {
      const x = 60 + (i - 1) * 150;
      return [`M${i}`, { box: { x: x - 20, y: 370, w: 110, h: 50 }, lines: [[[x, 290], [x, 370]], [[x + 30, 310], [x + 30, 370]], [[x + 60, 330], [x + 60, 370]]] }];
    })),
  },
  goals: [
    {
      label: t('All three fans run while Q1 (C10) is on, none when it is off.', 'Všechny tři ventilátory běží, když je Q1 (C10) zapnutý, žádný, když je vypnutý.'),
      met: (st) => {
        const on = tryOut(st, []);
        const off = tryOut(st, [breakers('mcb1c', false)]).st;
        return has(st, 'mcb1c') && !on.bad && ['M1', 'M2', 'M3'].every((m) => on.st.out[m] === 'on' && off.out[m] === 'off');
      },
    },
    noTwins,
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 50);
    for (let g = 0; g < 2; g++) b.bridge(1, FANS + g * 3 * TERM_W, 3);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X21.t', 'black', 1);
    b.wire('X1N.b', 'X2N1.t', 'lblue', 1);
  },
};

/* ------------------------------------------------------------------ JCT-0-2, JCT-0-3 */

/** Loads 1…n, each with its own L, N and PE side by side: the same potential is never next door, so no comb bridge reaches it. */
const mixedStrip = (n: number): StripDef => outStrip('X2', 1, { type: `${n} × 3G1`, gland: `${n} × M16`, dia: '4.5–10' },
  Array.from({ length: n }, (_, k) => k + 1).flatMap((i): StripTermDef[] => [
    { id: `X2${i}`, label: String(i), type: 'term', power: true, core: core('term', 1) },
    { id: `X2N${i}`, label: `N${i}`, type: 'termN', core: core('termN', 1) },
    { id: `X2PE${i}`, label: `PE${i}`, type: 'termPE', core: core('termPE', 1) },
  ]));

/** n loads side by side at the bottom of the sheet, `pitch` apart. */
function mixedSheet(n: number, pitch: number, title: string, slots: CabinetChallengeDef['sch']['slots']): CabinetChallengeDef['sch'] {
  const idx = Array.from({ length: n }, (_, k) => k);
  const dx = Math.min(30, (pitch - 14) / 3);
  const x0 = 60;
  return {
    title,
    fixed: {
      X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 420, y: 50, dir: 1 }, X1PE: { x: 500, y: 50, dir: 1 },
      ...Object.fromEntries(idx.flatMap((k) => {
        const x = x0 + k * pitch;
        return [[`X2${k + 1}`, { x, y: 320, dir: -1 as const }], [`X2N${k + 1}`, { x: x + dx, y: 340, dir: -1 as const }], [`X2PE${k + 1}`, { x: x + 2 * dx, y: 360, dir: -1 as const }]];
      })),
    },
    slots,
    loads: Object.fromEntries(idx.map((k) => {
      const x = x0 + k * pitch;
      return [`M${k + 1}`, { box: { x: x - 14, y: 395, w: 2 * dx + 32, h: 50 }, lines: [[[x, 320], [x, 395]], [[x + dx, 340], [x + dx, 395]], [[x + 2 * dx, 360], [x + 2 * dx, 395]]] }];
    })),
  };
}

const THREE = ['M1', 'M2', 'M3'];
const fourClamps: CabinetChallengeDef = {
  id: 'jct-four-clamps',
  title: t('One in, three out', 'Jeden dovnitř, tři ven'),
  brief: t('Three small pumps hang on X2, each with its own L, N and PE side by side: 1 N1 PE1, 2 N2 PE2, 3 N3 PE3. Neighbours carry different potentials here, so a comb bridge cannot join them. Branch the wires instead: bring L from Q1 (C10) to a grey 4-conductor block and run three wires on to X2:1, 2 and 3; do the same for N with a blue one. One wire per clamp. PE needs no wire: the cabinet is steel.', 'Na X2 visí tři malá čerpadla a každé má svou L, N a PE vedle sebe: 1 N1 PE1, 2 N2 PE2, 3 N3 PE3. Sousední svorky tu nesou různé potenciály, takže je hřebenový můstek spojit nemůže. Rozboč tedy vodiče: přiveď L z Q1 (C10) na šedou čtyřvodičovou svorku a veď z ní tři vodiče na X2:1, 2 a 3; totéž udělej pro N s modrou. Do každého vývodu jeden vodič. PE vodič nepotřebuje: rozvaděč je ocelový.'),
  success: t('One wire in, three out, on a block 6.2 mm wide. Whenever a wire has to split, it splits on a terminal block: you can see it, test it and undo it.', 'Jeden vodič dovnitř, tři ven, na svorce široké 6.2 mm. Kdykoli se má vodič rozdělit, rozdělí se na svorce: je to vidět, dá se to změřit i rozpojit.'),
  intro: {
    kicker: t('Junctions · New part', 'Rozbočení · Nový díl'),
    headline: t('The 4-conductor block', 'Čtyřvodičová svorka'),
    body: t('A comb bridge joins neighbours. When the terminals that belong together are not next to each other, the wire has to branch on its way. In a cabinet it never branches in mid-air: it lands on a terminal block with more clamps, all joined inside.', 'Hřebenový můstek spojí sousedy. Když svorky, které k sobě patří, vedle sebe nejsou, musí se vodič cestou rozbočit. V rozvaděči se nikdy nerozbočuje ve vzduchu: skončí na svorce s více vývody, uvnitř spojenými.'),
    tools: [t('WAGO 2004-1401 (grey), 2004-1404 (blue) and 2004-1407 (PE): four clamps, one potential', 'WAGO 2004-1401 (šedá), 2004-1404 (modrá) a 2004-1407 (PE): čtyři vývody, jeden potenciál'), t('Two clamps at each end, one behind the other: drag from either', 'Dva vývody na každém konci, jeden za druhým: táhni z kteréhokoli')],
    knowledge: [t('Junctions on the rail', 'Rozbočky na liště'), t('Colour by potential: blue only for N', 'Barva podle potenciálu: modrá jen pro N')],
  },
  knowledge: [K_FOUR, K_JUMPER, K_TERMINALS],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), mixedStrip(3)],
    loads: [1, 2, 3].map((i) => ({ id: `M${i}`, name: `M${i}`, desc: t('pump · 1 A', 'čerpadlo · 1 A'), kind: 'pump1' as const, pins: [`X2${i}.b`, `X2N${i}.b`], amps: 1 })),
  },
  bin: ['mcb1c', ...FOUR_BIN, ...BASIC_BIN],
  sch: mixedSheet(3, 150, t('=A1 three pumps · JCT-0-2', '=A1 tři čerpadla · JCT-0-2'), { mcb1c: [{ x: 60, y: 130 }], term4: [{ x: 60, y: 220 }], termN4: [{ x: 420, y: 250 }] }),
  goals: [
    { label: t('All three pumps run while Q1 (C10) is on, none when it is off.', 'Všechna tři čerpadla běží, když je Q1 (C10) zapnutý, žádné, když je vypnutý.'), met: allRun(THREE) },
    { label: t('L branches on one grey 4-conductor block, N on one blue one.', 'L se rozbočuje na jedné šedé čtyřvodičové svorce, N na jedné modré.'), met: (st) => branched(st, 1) },
    oneWire,
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 50);
    const l = b.put('term4', 1, 40);
    const n = b.put('termN4', 1, 40 + TERM_W);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, `${l.id}.t`, 'black', 1);
    b.wire('X1N.b', `${n.id}.t`, 'lblue', 1);
    ['t2', 'b', 'b2'].forEach((c, i) => {
      b.wire(`${l.id}.${c}`, `X2${i + 1}.t`, 'black', 1);
      b.wire(`${n.id}.${c}`, `X2N${i + 1}.t`, 'lblue', 1);
    });
  },
};

const FIVE = ['M1', 'M2', 'M3', 'M4', 'M5'];
const moreWays: CabinetChallengeDef = {
  id: 'jct-more-ways',
  title: t('Running out of clamps', 'Dochází vývody'),
  brief: t('Five pumps now, wired out the same way: L, N and PE of each side by side on X2. One wire in and five out makes six clamps, more than one block has. Put two 4-conductor blocks of the same colour side by side and join them with a 2-pole comb bridge: eight clamps on one potential. Do it for L behind Q1 (C10) and for N.', 'Teď je čerpadel pět a jsou vyvedená stejně: L, N a PE každého vedle sebe na X2. Jeden vodič dovnitř a pět ven je šest vývodů, víc, než má jedna svorka. Dej vedle sebe dvě čtyřvodičové svorky stejné barvy a spoj je 2pólovým hřebenovým můstkem: osm vývodů na jednom potenciálu. Udělej to pro L za Q1 (C10) i pro N.'),
  success: t('Two blocks and one bridge: a junction with as many ways as you need, and two clamps in reserve for the next pump. Cabinets are full of little groups like this for L, N and 24 V.', 'Dvě svorky a jeden můstek: rozbočka s tolika vývody, kolik potřebuješ, a dva vývody v rezervě pro další čerpadlo. Takových skupinek pro L, N a 24 V jsou rozvaděče plné.'),
  knowledge: [K_WAYS, K_FOUR, K_JUMPER],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), mixedStrip(5)],
    loads: [1, 2, 3, 4, 5].map((i) => ({ id: `M${i}`, name: `M${i}`, desc: t('pump · 1 A', 'čerpadlo · 1 A'), kind: 'pump1' as const, pins: [`X2${i}.b`, `X2N${i}.b`], amps: 1 })),
  },
  bin: ['mcb1c', 'jumper', ...FOUR_BIN, ...BASIC_BIN],
  sch: mixedSheet(5, 96, t('=A1 five pumps · JCT-0-3', '=A1 pět čerpadel · JCT-0-3'), { mcb1c: [{ x: 60, y: 120 }], term4: [{ x: 60, y: 200 }, { x: 170, y: 200 }], termN4: [{ x: 350, y: 245 }, { x: 420, y: 245 }] }),
  goals: [
    { label: t('All five pumps run while Q1 (C10) is on, none when it is off.', 'Všech pět čerpadel běží, když je Q1 (C10) zapnutý, žádné, když je vypnutý.'), met: allRun(FIVE) },
    {
      label: t('Two grey 4-conductor blocks share L, two blue ones share N, each pair joined by a comb bridge.', 'Dvě šedé čtyřvodičové svorky rozvádějí L, dvě modré N a každou dvojici spojuje hřebenový můstek.'),
      met: (st) => branched(st, 2) && ['X21.t', 'X2N1.t'].every((k) => bridgedPair(st, k)),
    },
    oneWire,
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
    ([[0, 't2'], [0, 'b'], [0, 'b2'], [1, 'b'], [1, 'b2']] as const).forEach(([k, c], i) => {
      b.wire(`${l[k].id}.${c}`, `X2${i + 1}.t`, 'black', 1);
      b.wire(`${n[k].id}.${c}`, `X2N${i + 1}.t`, 'lblue', 1);
    });
  },
};

/* ------------------------------------------------------------------ JCT-0-4 */

const CASE = RAIL_MM - 6 * TERM_W;
const caseStrip = (): StripDef => outStrip('X2', 1, { type: '2 × 3G1', gland: '2 × M16', dia: '4.5–10' }, [
  ...[1, 2].map((i): StripTermDef => ({ id: `X2${i}`, label: String(i), type: 'term', power: true, core: core('term', 1) })),
  ...[1, 2].map((i): StripTermDef => ({ id: `X2N${i}`, label: `N${i}`, type: 'termN', core: core('termN', 1) })),
  ...[1, 2].map((i): StripTermDef => ({ id: `X2PE${i}`, label: `PE${i}`, type: 'termPE', core: core('termPE', 1) })),
], CASE);

const plasticCase: CabinetChallengeDef = {
  id: 'trm-plastic-case',
  title: t('Plastic case', 'Plastová rozvodnice'),
  brief: t('This time the box is plastic: nothing joins its two rails. The feed X1 sits on the top rail, fans M1 and M2 hang on X2 on the bottom one, their PE cores on X2:PE1 and PE2. Feed both fans through Q1 (C10) with comb bridges for L and N, and bring PE down to the bottom rail with a single wire: the rail shares it with both PE blocks.', 'Tentokrát je rozvodnice plastová: její dvě lišty nic nespojuje. Přívod X1 je na horní liště, ventilátory M1 a M2 visí na X2 na dolní, jejich žíly PE na X2:PE1 a PE2. Napájej oba ventilátory přes Q1 (C10) s hřebenovými můstky pro L a N a dostaň PE na dolní lištu jediným vodičem: lišta ho rozdělí oběma svorkám PE.'),
  success: t('One green-yellow wire earths the whole bottom rail, and with it every PE block on it. In plastic, each rail needs that wire; in steel, the plate does it for you.', 'Jeden zelenožlutý vodič uzemní celou dolní lištu a s ní každou svorku PE na ní. V plastu potřebuje ten vodič každá lišta; v oceli to za tebe udělá montážní deska.'),
  knowledge: [K_RAIL, K_TERMINALS, K_JUMPER],
  setup: {
    rails: 2,
    enclosure: 'plastic',
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), caseStrip()],
    loads: [1, 2].map((i) => ({ id: `M${i}`, name: `M${i}`, desc: t('fan 230 V', 'ventilátor 230 V'), kind: 'pump1' as const, pins: [`X2${i}.b`, `X2N${i}.b`], amps: 0.3 })),
  },
  bin: ['mcb1c', 'jumper', ...FOUR_BIN, ...BASIC_BIN],
  sch: {
    title: t('=A1 fans in a plastic box · JCT-0-4', '=A1 ventilátory v plastové rozvodnici · JCT-0-4'),
    fixed: {
      X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 420, y: 50, dir: 1 }, X1PE: { x: 470, y: 50, dir: 1 },
      ...Object.fromEntries([1, 2].flatMap((i) => {
        const x = 60 + (i - 1) * 200;
        return [[`X2${i}`, { x, y: 290, dir: -1 }], [`X2N${i}`, { x: x + 40, y: 310, dir: -1 }], [`X2PE${i}`, { x: x + 80, y: 330, dir: -1 }]];
      })),
    },
    slots: { mcb1c: [{ x: 60, y: 170 }] },
    loads: Object.fromEntries([1, 2].map((i) => {
      const x = 60 + (i - 1) * 200;
      return [`M${i}`, { box: { x: x - 20, y: 370, w: 140, h: 50 }, lines: [[[x, 290], [x, 370]], [[x + 40, 310], [x + 40, 370]], [[x + 80, 330], [x + 80, 370]]] }];
    })),
  },
  goals: [
    {
      label: t('Both fans run while Q1 (C10) is on, neither when it is off.', 'Oba ventilátory běží, když je Q1 (C10) zapnutý, žádný, když je vypnutý.'),
      met: (st) => {
        const on = tryOut(st, []);
        const off = tryOut(st, [breakers('mcb1c', false)]).st;
        return has(st, 'mcb1c') && !on.bad && ['M1', 'M2'].every((m) => on.st.out[m] === 'on' && off.out[m] === 'off');
      },
    },
    { label: t('PE reaches both fans: X2:PE1 and PE2.', 'PE se dostane k oběma ventilátorům: X2:PE1 i PE2.'), met: (st) => [1, 2].every((i) => joined(st, 'X1PE.t', `X2PE${i}.t`)) },
    {
      label: t('One PE wire does it: the bottom rail shares it.', 'Stačí jeden vodič PE: dolní lišta ho rozdělí.'),
      met: (st) => {
        const c = wireChecks(st);
        return [1, 2].every((i) => joined(st, 'X1PE.t', `X2PE${i}.t`)) && st.wires.filter((w) => c[w.id].kind === 'PE').length === 1;
      },
    },
    noTwins,
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 30);
    b.bridge(1, CASE, 2);
    b.bridge(1, CASE + 2 * TERM_W, 2);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X21.t', 'black', 1);
    b.wire('X1N.b', 'X2N1.t', 'lblue', 1);
    b.wire('X1PE.b', 'X2PE1.t', 'gy', 1);
  },
};

export const JCT_CHALLENGES: CabinetChallengeDef[] = [combBridge, fourClamps, moreWays, plasticCase];
