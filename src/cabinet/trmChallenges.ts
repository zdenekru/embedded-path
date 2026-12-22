/**
 * Terminals & Wires (TRM), the first hex of Automation, built in the electrical cabinet:
 * TRM-0-1 terminal strips, TRM-0-2 the comb bridge, TRM-0-3 cross-sections, TRM-0-4 B or C.
 * Each brings its terminal strips and cables, the loads outside, the parts bin, the schematic
 * layout, its goals and a panel builder's answer.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { RAIL_MM, TERM_W, builder, type CabinetState, type StripDef, type StripTermDef } from './model';
import { breakers, has, lit, nets, tryOut, wireChecks, type WireKind } from './sim';
import {
  BASIC_BIN, FEED_1, FEED_3, K_BREAKER, K_CABINET, K_COLOURS, allLocked, feed1, samePE, wiresOk,
  type CabinetChallengeDef, type CabinetGoal,
} from './rlyChallenges';

/* ------------------------------------------------------------------ shared pieces */

/** Two terminals joined with every contact closed: wired through, whatever is switched. */
export function joined(st: CabinetState, a: string, b: string): boolean {
  const uf = nets(st, 'prot');
  return uf.f(a) === uf.f(b);
}

/** An outgoing strip at the right end of a rail, its cable through one gland. */
export const outStrip = (name: string, rail: number, cable: StripDef['cable'], terms: StripTermDef[], x = RAIL_MM - terms.length * TERM_W): StripDef => ({
  name, rail, x, ext: 'bot', cable, terms,
});
export const core = (type: StripTermDef['type'], cs: number, color: StripTermDef['core']['color'] = 'brown'): StripTermDef['core'] => ({ color: type === 'termN' ? 'lblue' : type === 'termPE' ? 'gy' : color, cs });

/** L, N, PE out to a single-phase load. */
export const lnpe = (name: string, rail: number, cs: number, x?: number): StripDef => outStrip(name, rail, { type: `3G${cs}`, gland: 'M20', dia: '6–13' }, [
  { id: `${name}L`, label: 'L', type: 'term', power: true, core: core('term', cs) },
  { id: `${name}N`, label: 'N', type: 'termN', core: core('termN', cs) },
  { id: `${name}PE`, label: 'PE', type: 'termPE', core: core('termPE', cs) },
], x);

/** No wire of these kinds thicker than its protection asks. */
const exact = (st: CabinetState, kinds: WireKind[]): boolean => {
  const c = wireChecks(st);
  const ws = st.wires.filter((w) => kinds.includes(c[w.id].kind));
  return ws.length > 0 && ws.every((w) => c[w.id].ok && w.cs === c[w.id].need);
};

const noTwins: CabinetGoal = {
  label: t('One wire per clamp: neighbours joined by comb bridges, not by wire loops.', 'Jeden vodič na svorku: sousedy spojují hřebenové můstky, ne smyčky z drátu.'),
  met: (st) => has(st, 'jumper') && st.wires.length > 0 && Object.values(wireChecks(st)).every((c) => !c.twin),
};

/* ------------------------------------------------------------------ knowledge */

export const K_TERMINALS: KnowledgeCard = {
  title: t('Terminal blocks', 'Řadové svorky'),
  html: t(
    '<p>Nothing from outside goes straight to a breaker or a contactor: every cable lands on a <b>terminal strip</b> first (X1, X2…). The strip is the cabinet’s border: you can test there, disconnect a motor, swap a cable, and the inside stays as it was.</p><ul><li><b>grey</b>: phases and signals</li><li><b>blue</b>: the neutral N</li><li><b>green-yellow</b>: PE; its foot also clamps onto the rail and earths it</li></ul><p>WAGO’s 2004 blocks are <b>push-in</b>: a solid wire or one with a ferrule just goes in; to pull it out, press the orange lever. One wire per clamp, or two in a <b>twin ferrule</b>.</p>',
    '<p>Nic zvenku nevede rovnou do jističe nebo stykače: každý kabel nejdřív končí na <b>svorkovnici</b> (X1, X2…). Svorkovnice je hranice rozvaděče: dá se na ní měřit, odpojit motor, vyměnit kabel a uvnitř zůstane všechno, jak bylo.</p><ul><li><b>šedá</b>: fáze a signály</li><li><b>modrá</b>: střední vodič N</li><li><b>zelenožlutá</b>: PE; její patka se navíc sevře na lištu a uzemní ji</li></ul><p>Svorky WAGO 2004 jsou <b>push-in</b>: plný vodič nebo vodič s dutinkou se prostě zasune; ven ho dostaneš stiskem oranžové páčky. Jeden vodič na svorku, nebo dva v <b>dvojité dutince</b>.</p>',
  ),
  wiki: 'Terminal_block',
};
export const K_RAIL: KnowledgeCard = {
  title: t('The rail carries PE', 'Lišta vede PE'),
  html: t(
    '<p>The foot of a green-yellow PE block (WAGO 2004-1207) clamps onto the DIN rail and makes contact with it. So the <b>rail is a PE conductor</b>: every PE block on it is joined to every other, and one PE wire to any of them earths the rail and all of them.</p><ul><li><b>Metal cabinet</b>: the rails are screwed onto the steel mounting plate, which is bonded to the enclosure and to PE. The whole cabinet is one PE: the PE blocks on every rail are joined.</li><li><b>Plastic enclosure</b>: nothing joins the rails. Each rail needs its own PE: a wire to one PE block on it.</li></ul><p>A cable from outside still lands its green-yellow core on a PE block of its own: the rail joins the blocks, it does not replace them.</p>',
    '<p>Patka zelenožluté svorky PE (WAGO 2004-1207) se sevře na DIN lištu a udělá s ní kontakt. <b>Lišta je tak ochranný vodič</b>: všechny svorky PE na ní jsou spojené navzájem a jeden vodič PE na kteroukoli z nich uzemní lištu i všechny ostatní.</p><ul><li><b>Kovový rozvaděč</b>: lišty jsou přišroubované na ocelovou montážní desku, pospojenou se skříní a s PE. Celý rozvaděč je jedno PE: svorky PE na všech lištách jsou spojené.</li><li><b>Plastová rozvodnice</b>: lišty nic nespojuje. Každá lišta potřebuje vlastní PE: vodič na jednu svorku PE na ní.</li></ul><p>Kabel zvenku pořád přivede svou zelenožlutou žílu na vlastní svorku PE: lišta svorky spojuje, nenahrazuje je.</p>',
  ),
  wiki: 'Ground_(electricity)',
};
export const K_JUMPER: KnowledgeCard = {
  title: t('The comb bridge', 'Hřebenový můstek'),
  html: t(
    '<p>Three fans, three N terminals, one N wire: instead of wire loops from terminal to terminal, a <b>comb bridge</b> (WAGO 2004-402 … 2004-410) pushes into the jumper slots in the middle of neighbouring blocks and joins them. Every clamp keeps room for its own wire.</p><p>It comes with 2 to 10 poles (tap it, then − and +) and carries 32 A. Bridge only what belongs together: the same phase, N with N, PE with PE.</p>',
    '<p>Tři ventilátory, tři svorky N, jeden vodič N: místo smyček z drátu ze svorky na svorku se do otvorů uprostřed sousedních svorek zasune <b>hřebenový můstek</b> (WAGO 2004-402 … 2004-410) a spojí je. Každá svorka si nechá místo pro svůj vlastní vodič.</p><p>Vyrábí se se 2 až 10 póly (klepni na něj, pak − a +) a snese 32 A. Spojuj jen to, co k sobě patří: stejnou fázi, N s N, PE s PE.</p>',
  ),
  wiki: 'Busbar', // i18n-ignore
};
export const K_SECTION: KnowledgeCard = {
  title: t('Cross-section', 'Průřez vodiče'),
  html: t(
    '<p>Current heats a wire, and a thin one gets hot sooner. What a copper wire in a duct may carry (IEC 60204-1, table 6):</p><table><tr><td>0.75 mm²</td><td>7.6 A</td></tr><tr><td>1 mm²</td><td>10.4 A</td></tr><tr><td>1.5 mm²</td><td>13.5 A</td></tr><tr><td>2.5 mm²</td><td>18.3 A</td></tr><tr><td>4 mm²</td><td>25 A</td></tr><tr><td>6 mm²</td><td>32 A</td></tr></table><p>The <b>protection in front</b> sets the size: a wire must carry whatever its breaker or fuse lets through all day. Thicker is not better: it costs copper, bends badly, takes duct room and may not fit the clamp.</p>',
    '<p>Proud vodič zahřívá a tenký se zahřeje dřív. Co smí měděný vodič ve žlabu nést (IEC 60204-1, tabulka 6):</p><table><tr><td>0.75 mm²</td><td>7.6 A</td></tr><tr><td>1 mm²</td><td>10.4 A</td></tr><tr><td>1.5 mm²</td><td>13.5 A</td></tr><tr><td>2.5 mm²</td><td>18.3 A</td></tr><tr><td>4 mm²</td><td>25 A</td></tr><tr><td>6 mm²</td><td>32 A</td></tr></table><p>Průřez určuje <b>ochrana před ním</b>: vodič musí celý den unést, co jeho jistič nebo pojistka pustí. Silnější není lepší: stojí víc mědi, špatně se ohýbá, zabírá místo ve žlabu a nemusí se vejít do svorky.</p>',
  ),
  wiki: 'Ampacity', // i18n-ignore
};
export const K_CURVES: KnowledgeCard = {
  title: t('B, C or D', 'B, C, nebo D'),
  html: t(
    '<p>A circuit breaker trips two ways: <b>thermally</b>, slowly, on an overload, and <b>magnetically</b>, at once, on a short. The letter says where the instant trip starts:</p><ul><li><b>B</b>: 3–5 × its rating: lights, sockets, long cables</li><li><b>C</b>: 5–10 ×: motors, pumps, fans</li><li><b>D</b>: 10–20 ×: transformers, welders, big inrush</li></ul><p>A motor starting draws 5–8 × its running current for a moment. A 4 A pump on a B6: 7 × 4 = 28 A, more than 3 × 6 = 18 A, and the B6 may trip every time it starts.</p>',
    '<p>Jistič vypíná dvěma způsoby: <b>tepelně</b>, pomalu, při přetížení, a <b>elektromagneticky</b>, okamžitě, při zkratu. Písmeno říká, kde začíná okamžité vypnutí:</p><ul><li><b>B</b>: 3–5× jmenovitý proud: světla, zásuvky, dlouhé kabely</li><li><b>C</b>: 5–10×: motory, čerpadla, ventilátory</li><li><b>D</b>: 10–20×: transformátory, svářečky, velký záběrový proud</li></ul><p>Motor si při rozběhu na okamžik vezme 5–8× svůj provozní proud. Čerpadlo 4 A na B6: 7 × 4 = 28 A, víc než 3 × 6 = 18 A, a B6 může vypadnout při každém rozběhu.</p>',
  ),
  wiki: 'Circuit_breaker',
};

/* ------------------------------------------------------------------ TRM-0-1 */

const terminalStrip: CabinetChallengeDef = {
  id: 'trm-terminal-strip',
  title: t('Terminal strip', 'Svorkovnice'),
  brief: t('The feed comes in on X1 (L, N, PE), pump M1 goes out on X2 (L, N, PE). Clip a circuit breaker Q1 (C10) onto the rail and run L through it to X2:L; N goes straight through, blue to blue. PE needs no wire: both green-yellow blocks clamp onto the same rail, and the rail joins them. Lock Q1, then switch the feed on.', 'Přívod přichází na X1 (L, N, PE), čerpadlo M1 odchází z X2 (L, N, PE). Nacvakni na lištu jistič Q1 (C10) a veď přes něj L na X2:L; N jde rovnou, modrá na modrou. PE žádný vodič nepotřebuje: obě zelenožluté svorky se svírají na stejnou lištu a lišta je spojí. Zamkni Q1 a pak zapni přívod.'),
  success: t('Cable in on X1, cable out on X2, one breaker between, and PE carried by the rail itself: every cabinet starts like this.', 'Kabel dovnitř na X1, kabel ven z X2, mezi nimi jistič a PE vede sama lišta: tak začíná každý rozvaděč.'),
  intro: {
    kicker: t('Automation · Terminals & Wires', 'Automatizace · Svorky a vodiče'),
    headline: t('Your first cabinet', 'Tvůj první rozvaděč'),
    body: t('No more breadboard: machines are built in a cabinet. Parts clip onto DIN rails, cables from outside land on terminal strips, wires run through ducts, and every wire is checked the way an inspector would: colour, cross-section, ferrule, marker.', 'Konec nepájivého pole: stroje se staví v rozvaděči. Přístroje se nacvakávají na DIN lišty, kabely zvenku končí na svorkovnicích, vodiče vedou žlaby a každý vodič se kontroluje jako při revizi: barva, průřez, dutinka, bužírka.'),
    tools: [t('DIN-rail parts: drag them onto a rail, 🔒 locks them', 'Přístroje na DIN lištu: přetáhni je na lištu, 🔒 je zamkne'), t('Terminal strips: the cables from outside land there', 'Svorkovnice: tam končí kabely zvenku'), t('Wires: drag from terminal to terminal; pick colour and cross-section', 'Vodiče: táhni ze svorky na svorku; vyber barvu a průřez'), t('The feed switch in front of the cabinet: wire with it off, then switch it on', 'Vypínač přívodu před rozvaděčem: zapojuj vypnutý, pak ho zapni')],
    knowledge: [t('Grey, blue and green-yellow terminal blocks', 'Šedé, modré a zelenožluté svorky'), t('Wire colours by IEC 60204-1', 'Barvy vodičů podle IEC 60204-1'), t('Ferrules and numbered markers', 'Dutinky a očíslované bužírky')],
  },
  knowledge: [K_CABINET, K_TERMINALS, K_RAIL, K_COLOURS],
  setup: {
    rails: 1,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), lnpe('X2', 0, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t('pump 230 V · 0.55 kW', 'čerpadlo 230 V · 0.55 kW'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1c', ...BASIC_BIN],
  sch: {
    title: t('=A1 pump feed · TRM-0-1', '=A1 napájení čerpadla · TRM-0-1'),
    fixed: { X1L: { x: 60, y: 50, dir: 1 }, X1N: { x: 110, y: 50, dir: 1 }, X1PE: { x: 160, y: 50, dir: 1 }, X2L: { x: 60, y: 350, dir: -1 }, X2N: { x: 110, y: 350, dir: -1 }, X2PE: { x: 160, y: 350, dir: -1 } },
    slots: { mcb1c: [{ x: 60, y: 180 }] },
    loads: { M1: { box: { x: 40, y: 380, w: 150, h: 50 }, lines: [[[60, 350], [60, 380]], [[110, 350], [110, 380]], [[160, 350], [160, 380]]] } },
  },
  goals: [
    {
      label: t('M1 runs while Q1 (C10) is on and stops when it is off.', 'M1 běží, když je Q1 (C10) zapnutý, a stojí, když je vypnutý.'),
      met: (st) => has(st, 'mcb1c') && tryOut(st, []).st.out.M1 === 'on' && tryOut(st, [breakers('mcb1c', false)]).st.out.M1 === 'off',
    },
    {
      label: t('N goes through from X1:N to X2:N; PE gets from X1:PE to X2:PE through the rail.', 'N vede z X1:N na X2:N; PE se dostane z X1:PE na X2:PE přes lištu.'),
      met: (st) => joined(st, 'X1N.t', 'X2N.t') && samePE(st),
    },
    wiresOk,
    allLocked,
    { label: t('Switch the feed on: M1 pumps.', 'Zapni přívod: M1 čerpá.'), met: (st) => st.feed && !st.fuse && st.out.M1 === 'on' },
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 50);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X1N.b', 'X2N.t', 'lblue', 1);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ TRM-0-2 */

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
    kicker: t('Terminals & Wires · New part', 'Svorky a vodiče · Nový díl'),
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
    title: t('=A1 cabinet fans · TRM-0-2', '=A1 ventilátory rozvaděče · TRM-0-2'),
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

/* ------------------------------------------------------------------ TRM-0-3 */

const thickEnough: CabinetChallengeDef = {
  id: 'trm-thick-enough',
  title: t('Thick enough', 'Dost silný'),
  brief: t('A 25 A fuse guards the feed X1 (3/N/PE). Heater E1 on X2 runs through a 3-pole Q1 (C16), pump M1 on X3 through Q2 (C10). Wire both, and give every power wire exactly the cross-section its protection asks for: before the breakers the fuse decides, after them the breaker. PE goes to both loads; their PE blocks share the lower rail.', 'Přívod X1 (3/N/PE) jistí pojistka 25 A. Topení E1 na X2 jede přes 3pólový Q1 (C16), čerpadlo M1 na X3 přes Q2 (C10). Zapoj obojí a dej každému silovému vodiči přesně ten průřez, který žádá jeho ochrana: před jističi rozhoduje pojistka, za nimi jistič. PE vede k oběma spotřebičům; jejich svorky PE sdílejí dolní lištu.'),
  success: t('4 mm² where only the fuse guards, 2.5 mm² after the C16, 1 mm² after the C10: copper where it is needed, none where it is not.', '4 mm² tam, kde hlídá jen pojistka, 2.5 mm² za C16, 1 mm² za C10: měď tam, kde je potřeba, a nikde navíc.'),
  knowledge: [K_SECTION, K_BREAKER, K_TERMINALS],
  setup: {
    rails: 2,
    fuseA: 25,
    feedText: FEED_3,
    strips: [
      {
        name: 'X1', rail: 0, x: 0, ext: 'top', cable: { type: '5G4', gland: 'M25', dia: '9–17' },
        terms: [
          { id: 'X1L1', label: 'L1', type: 'term', src: 'L1', core: { color: 'brown', cs: 4 } },
          { id: 'X1L2', label: 'L2', type: 'term', src: 'L2', core: { color: 'black', cs: 4 } },
          { id: 'X1L3', label: 'L3', type: 'term', src: 'L3', core: { color: 'grey', cs: 4 } },
          { id: 'X1N', label: 'N', type: 'termN', src: 'N', core: { color: 'lblue', cs: 4 } },
          { id: 'X1PE', label: 'PE', type: 'termPE', src: 'PE', core: { color: 'gy', cs: 4 } },
        ],
      },
      outStrip('X2', 1, { type: '4G2.5', gland: 'M20', dia: '6–13' }, [
        { id: 'X2U', label: 'U', type: 'term', power: true, core: { color: 'brown', cs: 2.5 } },
        { id: 'X2V', label: 'V', type: 'term', power: true, core: { color: 'black', cs: 2.5 } },
        { id: 'X2W', label: 'W', type: 'term', power: true, core: { color: 'grey', cs: 2.5 } },
        { id: 'X2PE', label: 'PE', type: 'termPE', core: { color: 'gy', cs: 2.5 } },
      ], 10),
      lnpe('X3', 1, 1.5),
    ],
    loads: [
      { id: 'E1', name: 'E1', desc: t('heater 3 × 3 kW', 'topení 3 × 3 kW'), kind: 'heater3', pins: ['X2U.b', 'X2V.b', 'X2W.b'] },
      { id: 'M1', name: 'M1', desc: t('pump 230 V · 0.55 kW', 'čerpadlo 230 V · 0.55 kW'), kind: 'pump1', pins: ['X3L.b', 'X3N.b'] },
    ],
  },
  bin: ['mcb3', 'mcb1c', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 heater and pump · TRM-0-3', '=A1 topení a čerpadlo · TRM-0-3'),
    fixed: {
      X1L1: { x: 50, y: 45, dir: 1 }, X1L2: { x: 90, y: 45, dir: 1 }, X1L3: { x: 130, y: 45, dir: 1 }, X1N: { x: 370, y: 45, dir: 1 }, X1PE: { x: 440, y: 45, dir: 1 },
      X2U: { x: 50, y: 340, dir: -1 }, X2V: { x: 90, y: 340, dir: -1 }, X2W: { x: 130, y: 340, dir: -1 }, X2PE: { x: 175, y: 340, dir: -1 },
      X3L: { x: 300, y: 340, dir: -1 }, X3N: { x: 370, y: 340, dir: -1 }, X3PE: { x: 440, y: 340, dir: -1 },
    },
    slots: { mcb3: [{ x: 50, y: 140 }], mcb1c: [{ x: 300, y: 230 }] },
    loads: {
      E1: { box: { x: 30, y: 370, w: 165, h: 50 }, lines: [[[50, 340], [50, 370]], [[90, 340], [90, 370]], [[130, 340], [130, 370]], [[175, 340], [175, 370]]] },
      M1: { box: { x: 280, y: 370, w: 180, h: 50 }, lines: [[[300, 340], [300, 370]], [[370, 340], [370, 370]], [[440, 340], [440, 370]]] },
    },
  },
  goals: [
    {
      label: t('E1 heats on all three phases while Q1 (C16) is on.', 'E1 topí na všech třech fázích, když je Q1 (C16) zapnutý.'),
      met: (st) => {
        const on = tryOut(st, []);
        return has(st, 'mcb3') && !on.bad && on.st.out.E1 === 'on' && tryOut(st, [breakers('mcb3', false)]).st.out.E1 === 'off';
      },
    },
    {
      label: t('M1 pumps through Q2 (C10).', 'M1 čerpá přes Q2 (C10).'),
      met: (st) => has(st, 'mcb1c') && tryOut(st, []).st.out.M1 === 'on' && tryOut(st, [breakers('mcb1c', false)]).st.out.M1 === 'off',
    },
    { label: t('PE from X1 to the heater (X2) and the pump (X3).', 'PE z X1 k topení (X2) i k čerpadlu (X3).'), met: (st) => joined(st, 'X1PE.t', 'X2PE.t') && joined(st, 'X1PE.t', 'X3PE.t') },
    {
      label: t('No copper wasted: every power wire and its N exactly as thick as its protection asks.', 'Žádná měď navíc: každý silový vodič i jeho N přesně tak silný, jak žádá jeho ochrana.'),
      met: (st) => exact(st, ['feed', 'power', 'N']),
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q1 = b.put('mcb3', 0, 60);
    const q2 = b.put('mcb1c', 0, 130);
    b.wire('X1L1.b', `${q1.id}.1`, 'black', 4);
    b.wire('X1L2.b', `${q1.id}.3`, 'black', 4);
    b.wire('X1L3.b', `${q1.id}.5`, 'black', 4);
    b.wire(`${q1.id}.2`, 'X2U.t', 'black', 2.5);
    b.wire(`${q1.id}.4`, 'X2V.t', 'black', 2.5);
    b.wire(`${q1.id}.6`, 'X2W.t', 'black', 2.5);
    b.wire(`${q1.id}.2`, `${q2.id}.1`, 'black', 2.5);
    b.wire(`${q2.id}.2`, 'X3L.t', 'black', 1);
    b.wire('X1N.b', 'X3N.t', 'lblue', 1);
    // One PE wire to rail 2: the rail joins X2:PE and X3:PE.
    b.wire('X1PE.b', 'X2PE.t', 'gy', 2.5);
  },
};

/* ------------------------------------------------------------------ TRM-0-4 */

const bOrC: CabinetChallengeDef = {
  id: 'trm-b-or-c',
  title: t('B or C?', 'B, nebo C?'),
  brief: t('Two breakers in the bin: F1, a B6, and Q1, a C10. Pump M1 on X2 (0.55 kW, about 4 A) and the pilot light H1, which shows the cabinet has power, each need one. Try the pump on the B6 first and watch what happens when it starts; then give each load the curve that suits it.', 'V zásobníku jsou dva jističe: F1, tedy B6, a Q1, tedy C10. Čerpadlo M1 na X2 (0.55 kW, asi 4 A) a signálka H1, která ukazuje, že je rozvaděč pod napětím, potřebují každé jeden. Nejdřív zkus čerpadlo na B6 a sleduj, co udělá jeho rozběh; pak dej každému spotřebiči charakteristiku, která mu sedí.'),
  success: t('C for the motor, which pulls hard when it starts; B for the light, which never does. In the next hex you meet D, and protection in depth.', 'C pro motor, který se při rozběhu pořádně napije; B pro světlo, které to nikdy nedělá. V dalším hexu poznáš D a ochrany podrobně.'),
  knowledge: [K_CURVES, K_BREAKER, K_SECTION],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), lnpe('X2', 1, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t('pump 230 V · 0.55 kW', 'čerpadlo 230 V · 0.55 kW'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1', 'mcb1c', 'lamp', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 pump and light · TRM-0-4', '=A1 čerpadlo a signálka · TRM-0-4'),
    fixed: { X1L: { x: 50, y: 45, dir: 1 }, X1PE: { x: 175, y: 45, dir: 1 }, X1N: { x: 300, y: 495, dir: -1 }, X2L: { x: 50, y: 350, dir: -1 }, X2N: { x: 90, y: 350, dir: -1 }, X2PE: { x: 175, y: 350, dir: -1 } },
    slots: { mcb1c: [{ x: 50, y: 160 }], mcb1: [{ x: 300, y: 190 }], lamp: [{ x: 300, y: 340 }] },
    loads: { M1: { box: { x: 30, y: 380, w: 165, h: 50 }, lines: [[[50, 350], [50, 380]], [[90, 350], [90, 380]], [[175, 350], [175, 380]]] } },
  },
  goals: [
    { label: t('M1 starts and keeps running (the B6 trips on its start-up current).', 'M1 se rozběhne a běží dál (B6 vypadne na jeho záběrový proud).'), met: (st) => ((r) => !r.bad && r.st.out.M1 === 'on')(tryOut(st, [])) },
    {
      label: t('M1 runs through Q1 (C10).', 'M1 běží přes Q1 (C10).'),
      met: (st) => has(st, 'mcb1c') && tryOut(st, []).st.out.M1 === 'on' && tryOut(st, [breakers('mcb1c', false)]).st.out.M1 === 'off',
    },
    {
      label: t('H1 lights through F1 (B6).', 'H1 svítí přes F1 (B6).'),
      met: (st) => has(st, 'mcb1') && lit(tryOut(st, []).st, 'lamp') && !lit(tryOut(st, [breakers('mcb1', false)]).st, 'lamp'),
    },
    wiresOk,
    allLocked,
  ],
  solve(st) {
    const b = builder(st);
    const q = b.put('mcb1c', 0, 40);
    const f = b.put('mcb1', 0, 60);
    const h = b.put('lamp', 1, 20);
    b.wire('X1L.b', `${q.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.1`, `${f.id}.1`, 'black', 2.5);
    b.wire(`${q.id}.2`, 'X2L.t', 'black', 1);
    b.wire('X2N.t', 'X1N.b', 'lblue', 1);
    b.wire('X1PE.b', 'X2PE.t', 'gy', 1.5);
    b.wire(`${f.id}.2`, `${h.id}.X1`, 'red', 0.75);
    b.wire(`${h.id}.X2`, 'X1N.b', 'lblue', 0.75);
  },
};

/* ------------------------------------------------------------------ TRM-0-5 */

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
  bin: ['mcb1c', 'jumper', ...BASIC_BIN],
  sch: {
    title: t('=A1 fans in a plastic box · TRM-0-5', '=A1 ventilátory v plastové rozvodnici · TRM-0-5'),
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

export const TRM_CHALLENGES: CabinetChallengeDef[] = [terminalStrip, combBridge, thickEnough, bOrC, plasticCase];
