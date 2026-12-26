/**
 * Terminals & Wires (TRM), the first hex of Automation, built in the electrical cabinet:
 * TRM-0-1 terminal strips, TRM-0-2 cross-sections, TRM-0-3 B or C,
 * TRM-0-4 the colours of 24 V DC.
 * Joining and branching wires has its own hex, Junctions (jctChallenges.ts).
 * Each brings its terminal strips and cables, the loads outside, the parts bin, the schematic
 * layout, its goals and a panel builder's answer.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { RAIL_MM, TERM_W, builder, type CabinetState, type StripDef, type StripTermDef } from './model';
import { breakers, has, lit, nets, tryOut, wireChecks, type WireKind } from './sim';
import {
  BASIC_BIN, FEED_1, FEED_3, K_BREAKER, K_CABINET, K_COLOURS, N_FOUR, allLocked, feed1, samePE, wiresOk,
  type CabinetChallengeDef,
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

/* ------------------------------------------------------------------ knowledge */

export const K_TERMINALS: KnowledgeCard = {
  title: t('Terminal blocks', 'Řadové svorky'),
  html: t(
    '<p>Nothing from outside goes straight to a breaker or a contactor: every cable lands on a <b>terminal strip</b> first (X1, X2…). The strip is the cabinet’s border: you can test there, disconnect a motor, swap a cable, and the inside stays as it was.</p><ul><li><b>grey</b>: phases and signals</li><li><b>blue</b>: the neutral N</li><li><b>green-yellow</b>: PE; its foot also clamps onto the rail and earths it</li></ul><p>WAGO’s 2004 blocks are <b>push-in</b>: a solid wire or one with a ferrule just goes in; to pull it out, press the orange lever. <b>One wire per clamp</b>: where a potential needs more, there are longer blocks with four clamps joined inside. (A device’s own clamp may take two wires in a <b>twin ferrule</b>.)</p>',
    '<p>Nic zvenku nevede rovnou do jističe nebo stykače: každý kabel nejdřív končí na <b>svorkovnici</b> (X1, X2…). Svorkovnice je hranice rozvaděče: dá se na ní měřit, odpojit motor, vyměnit kabel a uvnitř zůstane všechno, jak bylo.</p><ul><li><b>šedá</b>: fáze a signály</li><li><b>modrá</b>: střední vodič N</li><li><b>zelenožlutá</b>: PE; její patka se navíc sevře na lištu a uzemní ji</li></ul><p>Svorky WAGO 2004 jsou <b>push-in</b>: plný vodič nebo vodič s dutinkou se prostě zasune; ven ho dostaneš stiskem oranžové páčky. <b>Do každého vývodu jeden vodič</b>: kde jich potenciál potřebuje víc, jsou delší svorky se čtyřmi vývody uvnitř spojenými. (Vývod samotného přístroje snese dva vodiče ve <b>dvojité dutince</b>.)</p>',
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

const K_DC: KnowledgeCard = {
  title: t('Plus and minus: which colour?', 'Plus a minus: jaká barva?'),
  html: t(
    '<p>There is no single answer. You will meet all of these:</p><ul><li><b>Machine cabinets</b>: IEC 60204-1 recommends <b>blue</b> for DC control circuits. It says <i>which circuit</i>, not which pole: plus and minus may both be blue. Workshops take <b>dark</b> blue, because light blue is N.</li><li><b>IEC 60445</b>, for DC conductors: <b>red</b> is plus, <b>white</b> is minus.</li><li><b>Electronics, batteries, cars</b>: <b>red</b> plus, <b>black</b> minus.</li><li><b>Sensor cables</b>: <b>brown</b> plus, <b>blue</b> minus, black the signal.</li></ul><p>In this game the plus may be <b>red</b> or <b>dark blue</b>, the minus <b>black</b> or <b>dark blue</b>.</p>',
    '<p>Jediná správná odpověď neexistuje. Potkáš všechny tyhle:</p><ul><li><b>Rozvaděče strojů</b>: IEC 60204-1 doporučuje pro ovládací obvody DC <b>modrou</b>. Říká, <i>který je to obvod</i>, ne který pól: plus i minus můžou být modré. Dílny berou <b>tmavě</b> modrou, protože světle modrá je N.</li><li><b>IEC 60445</b> pro stejnosměrné vodiče: <b>červená</b> je plus, <b>bílá</b> minus.</li><li><b>Elektronika, baterie, auta</b>: <b>červená</b> plus, <b>černá</b> minus.</li><li><b>Kabely snímačů</b>: <b>hnědá</b> plus, <b>modrá</b> minus, černá signál.</li></ul><p>V téhle hře smí být plus <b>červený</b> nebo <b>tmavě modrý</b>, minus <b>černý</b> nebo <b>tmavě modrý</b>.</p>',
  ),
  wiki: 'Electrical_wiring',
};
const K_ONE_SYSTEM: KnowledgeCard = {
  title: t('One cabinet, one system', 'Jeden rozvaděč, jeden systém'),
  html: t(
    '<p>The colours matter less than keeping to them. Choose one pair, use it in the whole cabinet and write it on the drawing. In somebody else’s cabinet follow theirs.</p><p><b>Red is not always 24 V.</b> In the same cabinet red also marks AC control circuits: a red wire to a contactor’s coil carries 230 V, the red wire from G1’s + carries 24 V. Black too: from F1 to G1 it is a power circuit at 230 V, from G1’s − it is 0 V. A colour is a hint: read the marker, look at the schematic and <b>measure</b> before you touch.</p><p>Swapped poles: an LED light only stays dark, but electronics without protection against it can be destroyed.</p>',
    '<p>Na barvách záleží míň než na tom, aby ses jich držel. Vyber jednu dvojici, použij ji v celém rozvaděči a napiš ji do výkresu. V cizím rozvaděči se drž té jejich.</p><p><b>Červená není vždycky 24 V.</b> Ve stejném rozvaděči značí i ovládací obvody AC: červený vodič k cívce stykače nese 230 V, červený z + zdroje G1 nese 24 V. S černou je to stejné: z F1 do G1 je to silový obvod na 230 V, z − zdroje G1 je to 0 V. Barva je jen nápověda: přečti bužírku, podívej se do schématu a než sáhneš, <b>změř to</b>.</p><p>Prohozené póly: LED světlo jen nesvítí, ale elektroniku bez ochrany proti přepólování to může zničit.</p>',
  ),
  wiki: 'Electrical_polarity',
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

const thickEnough: CabinetChallengeDef = {
  id: 'trm-thick-enough',
  title: t('Thick enough', 'Dost silný'),
  brief: t('A 25 A fuse guards the feed X1 (3/N/PE). Heater E1 on X2 runs through a 3-pole Q1 (C16), pump M1 on X3 through Q2 (C10). Wire both, and give every power wire exactly the cross-section its protection asks for: before the breakers the fuse decides, after them the breaker. PE needs no wire: the cabinet is steel, its rails carry it to both loads.', 'Přívod X1 (3/N/PE) jistí pojistka 25 A. Topení E1 na X2 jede přes 3pólový Q1 (C16), čerpadlo M1 na X3 přes Q2 (C10). Zapoj obojí a dej každému silovému vodiči přesně ten průřez, který žádá jeho ochrana: před jističi rozhoduje pojistka, za nimi jistič. PE žádný vodič nepotřebuje: rozvaděč je ocelový a jeho lišty ho dovedou k oběma spotřebičům.'),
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
  bin: ['mcb3', 'mcb1c', ...BASIC_BIN],
  sch: {
    title: t('=A1 heater and pump · TRM-0-2', '=A1 topení a čerpadlo · TRM-0-2'),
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
  },
};

/* ------------------------------------------------------------------ TRM-0-3 */

const bOrC: CabinetChallengeDef = {
  id: 'trm-b-or-c',
  title: t('B or C?', 'B, nebo C?'),
  brief: t('Two breakers in the bin: F1, a B6, and Q1, a C10. Pump M1 on X2 (0.55 kW, about 4 A) and the pilot light H1, which shows the cabinet has power, each need one. Try the pump on the B6 first and watch what happens when it starts; then give each load the curve that suits it.', 'V zásobníku jsou dva jističe: F1, tedy B6, a Q1, tedy C10. Čerpadlo M1 na X2 (0.55 kW, asi 4 A) a signálka H1, která ukazuje, že je rozvaděč pod napětím, potřebují každé jeden. Nejdřív zkus čerpadlo na B6 a sleduj, co udělá jeho rozběh; pak dej každému spotřebiči charakteristiku, která mu sedí.') + N_FOUR,
  success: t('C for the motor, which pulls hard when it starts; B for the light, which never does. In Circuit Breakers you meet D, and protection in depth.', 'C pro motor, který se při rozběhu pořádně napije; B pro světlo, které to nikdy nedělá. V hexu Jističe poznáš D a ochrany podrobně.'),
  knowledge: [K_CURVES, K_BREAKER, K_SECTION],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(['N']), lnpe('X2', 1, 1.5)],
    loads: [{ id: 'M1', name: 'M1', desc: t('pump 230 V · 0.55 kW', 'čerpadlo 230 V · 0.55 kW'), kind: 'pump1', pins: ['X2L.b', 'X2N.b'] }],
  },
  bin: ['mcb1', 'mcb1c', 'lamp', ...BASIC_BIN],
  sch: {
    title: t('=A1 pump and light · TRM-0-3', '=A1 čerpadlo a signálka · TRM-0-3'),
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
    b.wire(`${f.id}.2`, `${h.id}.X1`, 'red', 0.75);
    b.wire(`${h.id}.X2`, 'X1N.b2', 'lblue', 0.75);
  },
};

/* ------------------------------------------------------------------ TRM-0-4 */

/** +, − out to a 24 V light: grey blocks for both, the cable's cores brown and blue. */
const plusMinus = (name: string, x: number): StripDef => outStrip(name, 1, { type: '2×0.75', gland: 'M16', dia: '4.5–10' }, [
  { id: `${name}P`, label: '+', type: 'term', core: core('term', 0.75) },
  { id: `${name}M`, label: '−', type: 'term', core: core('term', 0.75, 'lblue') },
], x);

/** Every plus wire in one colour, every minus wire in another. */
const polesApart = (st: CabinetState): boolean => {
  const c = wireChecks(st);
  const colours = (pole: '+' | '-') => new Set(st.wires.filter((w) => c[w.id].pole === pole).map((w) => w.color));
  const plus = colours('+');
  const minus = colours('-');
  return plus.size === 1 && minus.size === 1 && [...plus][0] !== [...minus][0];
};

const LIGHTS = ['P1', 'E1'];
const dcColours: CabinetChallengeDef = {
  id: 'trm-dc-colours',
  title: t('Plus and minus', 'Plus a mínus'),
  brief: t('Power supply G1 turns 230 V into 24 V DC. Feed it through F1 (B6): L in black (what feeds a power supply is a power circuit), N in light blue. Then take its + and − to two 24 V lights: beacon P1 on X2 and work light E1 on X3. Pick one colour for every plus wire and another for every minus wire, so that anyone can tell them apart: plus in red or dark blue, minus in black or dark blue. Two wires may share a clamp of G1.', 'Zdroj G1 dělá z 230 V stejnosměrných 24 V. Napájej ho přes F1 (B6): L černě (napájení zdroje je silový obvod), N světle modře. Pak veď jeho + a − ke dvěma světlům na 24 V: k majáku P1 na X2 a k pracovnímu světlu E1 na X3. Vyber jednu barvu pro všechny vodiče plus a jinou pro všechny vodiče minus, aby je každý rozeznal: plus červeně nebo tmavě modře, minus černě nebo tmavě modře. Do jedné svorky G1 smí dva vodiče.'),
  success: t('Both lights shine, and one look tells plus from minus. The next person to open this cabinet will thank you, and still measure first.', 'Obě světla svítí a stačí jeden pohled, aby bylo jasné, co je plus a co minus. Kdo rozvaděč otevře po tobě, poděkuje ti, a stejně si to nejdřív změří.'),
  intro: {
    kicker: t('Terminals & Wires · 24 V DC', 'Svorky a vodiče · 24 V DC'),
    headline: t('Which colour is plus?', 'Jakou barvu má plus?'),
    body: t('Sensors, PLCs and small relays run on 24 V DC, and DC has a plus and a minus that must not be swapped. Ask three electricians which colours they use and you may hear three answers: dark blue for both, red and black, red and white. Each has a reason. Here you meet them, choose your own pair and keep to it.', 'Snímače, PLC a malá relé běží na 24 V DC a stejnosměrné napětí má plus a minus, které se nesmí prohodit. Zeptej se tří elektrikářů na barvy a možná uslyšíš tři odpovědi: tmavě modrá na obojí, červená a černá, červená a bílá. Každá má svůj důvod. Tady je poznáš, vybereš si vlastní dvojici a budeš se jí držet.'),
    tools: [t('Power supply: 230 V AC in, 24 V DC out', 'Napájecí zdroj: 230 V AC dovnitř, 24 V DC ven'), t('Two 24 V LED lights: they shine only the right way round', 'Dvě LED světla na 24 V: svítí jen při správné polaritě')],
    knowledge: [t('What the standards say about DC colours', 'Co o barvách DC říkají normy'), t('What you meet in workshops, electronics and sensor cables', 'Co potkáš v dílnách, v elektronice a v kabelech snímačů'), t('Why red alone does not tell you the voltage', 'Proč ti samotná červená neřekne, jaké je tam napětí')],
  },
  knowledge: [K_DC, K_ONE_SYSTEM, K_COLOURS],
  setup: {
    rails: 2,
    fuseA: 16,
    feedText: FEED_1,
    strips: [feed1(), plusMinus('X2', 60), plusMinus('X3', 150)],
    loads: [
      { id: 'P1', name: 'P1', desc: t('LED beacon 24 V', 'LED maják 24 V'), kind: 'led24', pins: ['X2P.b', 'X2M.b'] },
      { id: 'E1', name: 'E1', desc: t('LED light 24 V', 'LED světlo 24 V'), kind: 'led24', pins: ['X3P.b', 'X3M.b'] },
    ],
  },
  bin: ['mcb1', 'psu', ...BASIC_BIN],
  sch: {
    title: t('=A1 24 V lights · TRM-0-4', '=A1 světla 24 V · TRM-0-4'),
    fixed: {
      X1L: { x: 60, y: 50, dir: 1 }, X1PE: { x: 110, y: 50, dir: 1 }, X1N: { x: 260, y: 50, dir: 1 },
      // The minus terminals sit lower, so the plus and minus lines run apart.
      X2P: { x: 90, y: 330, dir: -1 }, X2M: { x: 150, y: 370, dir: -1 }, X3P: { x: 270, y: 330, dir: -1 }, X3M: { x: 330, y: 370, dir: -1 },
    },
    slots: { mcb1: [{ x: 60, y: 130 }], psu: [{ x: 200, y: 220 }] },
    loads: {
      P1: { box: { x: 55, y: 400, w: 130, h: 50 }, lines: [[[90, 330], [90, 400]], [[150, 370], [150, 400]]] },
      E1: { box: { x: 235, y: 400, w: 130, h: 50 }, lines: [[[270, 330], [270, 400]], [[330, 370], [330, 400]]] },
    },
  },
  goals: [
    {
      label: t('P1 and E1 get 24 V the right way round: + to +, − to −.', 'P1 i E1 mají 24 V se správnou polaritou: + na +, − na −.'),
      met: (st) => ((r) => !r.bad && LIGHTS.every((l) => r.st.out[l] === 'on'))(tryOut(st, [])),
    },
    {
      label: t('G1 is fed through F1 (B6): F1 off, both lights dark.', 'G1 je napájený přes F1 (B6): F1 vypnutý, obě světla zhasnou.'),
      met: (st) => has(st, 'mcb1') && LIGHTS.every((l) => tryOut(st, []).st.out[l] === 'on' && tryOut(st, [breakers('mcb1', false)]).st.out[l] === 'off'),
    },
    {
      label: t('Plus and minus told apart: all plus wires in one colour, all minus wires in another.', 'Plus a minus se dají rozeznat: všechny vodiče plus jednou barvou, všechny minus jinou.'),
      met: polesApart,
    },
    wiresOk,
    allLocked,
    { label: t('Switch the feed on: both lights shine.', 'Zapni přívod: obě světla svítí.'), met: (st) => st.feed && !st.fuse && LIGHTS.every((l) => st.out[l] === 'on') },
  ],
  solve(st) {
    const b = builder(st);
    const f = b.put('mcb1', 0, 40);
    const g = b.put('psu', 0, 80);
    b.wire('X1L.b', `${f.id}.1`, 'black', 2.5);
    b.wire(`${f.id}.2`, `${g.id}.L`, 'black', 0.75);
    b.wire(`${g.id}.N`, 'X1N.b', 'lblue', 0.75);
    for (const x of ['X2', 'X3']) {
      b.wire(`${g.id}.+`, `${x}P.t`, 'red', 0.75);
      b.wire(`${g.id}.-`, `${x}M.t`, 'dblue', 0.75);
    }
    st.feed = true;
  },
};

export const TRM_CHALLENGES: CabinetChallengeDef[] = [terminalStrip, thickEnough, bOrC, dcColours];
