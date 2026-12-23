import type { Hint, KnowledgeCard } from '../challenge/challenges';
import { allPads, courtyard, drc, edgeOf, fillSnapshot, ipcWidth, LAYER_NAMES, liveFill, netOfPad, notOnBoard, netsOfItem, thinTracks, widePath, zonesStale, type Board, type DrcReport, type Footprint, type Layer, type Netlist, type Track, type Via, type Zone } from './model';
import { pourAt } from './zones';
import { csPlural, t } from '../i18n';

/**
 * PCB challenges: lay out and route a board in a small KiCad-like editor. Each challenge says which
 * tools are open; more open up as the player goes on (moving parts, the bottom layer, vias).
 */

export interface PcbTools {
  /** Copper layers the player may route on. */
  layers: Layer[];
  vias: boolean;
  /** May move and turn footprints (otherwise they are fixed where the challenge put them). */
  move: boolean;
  /** May draw copper zones (pours). */
  zones?: boolean;
  /** May choose how pads join a zone (thermal reliefs or solid); otherwise always thermal. */
  thermal?: boolean;
  /** May pick the track width (W) from the pre-defined widths; otherwise always 0.25 mm. */
  widths?: boolean;
  /** May change the grid (N, Shift+N); otherwise always 1.27 mm. */
  grids?: boolean;
  /** Zones refill only when asked (B), as in KiCad; otherwise they refill after every change. */
  refill?: boolean;
  /** May open Board Setup and change the copper-to-edge clearance. */
  boardSetup?: boolean;
}

export interface PcbCtx {
  board: Board;
  netlist: Netlist;
  report: DrcReport;
}

export interface PcbGoal {
  id: string;
  label: string;
  met(ctx: PcbCtx): boolean;
}

export interface PcbChallengeDef {
  id: string;
  title: string;
  brief: string;
  intro?: { kicker: string; headline: string; body: string; tools: string[]; knowledge: string[] };
  success: string;
  /** Size, and the copper-to-edge rule when it is not the default. */
  board: { w: number; h: number; edgeClearance?: number };
  footprints: Footprint[];
  /** Copper already on the board when the challenge starts. */
  start?: { tracks?: Track[]; vias?: Via[]; zones?: Zone[] };
  netlist: Netlist;
  /** Currents some nets carry, in amps, shown while routing them. */
  currents?: Record<string, number>;
  tools: PcbTools;
  goals: PcbGoal[];
  knowledge: KnowledgeCard[];
  hint(ctx: PcbCtx): Hint;
}

/** The board as the challenge starts: its parts, and any copper it comes with. */
export function startBoard(def: PcbChallengeDef): Board {
  const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const board: Board = {
    w: def.board.w,
    h: def.board.h,
    footprints: def.footprints.map((f) => ({ ...f })),
    tracks: copy(def.start?.tracks ?? []),
    vias: copy(def.start?.vias ?? []),
    zones: copy(def.start?.zones ?? []),
  };
  if (def.board.edgeClearance !== undefined) board.edgeClearance = def.board.edgeClearance;
  // Zones refilled by hand start freshly filled.
  if (def.tools.refill) board.fill = fillSnapshot(board);
  return board;
}

export function pcbCtx(def: PcbChallengeDef, board: Board): PcbCtx {
  return { board, netlist: def.netlist, report: drc(board, def.netlist) };
}

// ------------------------------------------------------------------ shared goals and hints

const onBoard = (ctx: PcbCtx): boolean =>
  ctx.board.footprints.every((f) => {
    const c = courtyard(f);
    return c.c.x - c.hw >= -1e-6 && c.c.y - c.hh >= -1e-6 && c.c.x + c.hw <= ctx.board.w + 1e-6 && c.c.y + c.hh <= ctx.board.h + 1e-6;
  });

const PLACED: PcbGoal = {
  id: 'placed',
  label: t('Every part on the board, none on top of another', 'Všechny součástky na desce, žádná přes jinou'),
  met: (ctx) => onBoard(ctx) && !ctx.report.errors.some((e) => e.kind === 'courtyard'),
};
const ROUTED: PcbGoal = { id: 'routed', label: t('Every connection routed: no ratsnest lines left', 'Všechna spojení natažená: nezbyla žádná vzdušná spojnice'), met: (ctx) => ctx.report.unrouted.length === 0 };
const CLEAN: PcbGoal = { id: 'drc', label: t('DRC clean: no shorts, gaps of at least 0.2 mm, copper off the edge', 'DRC bez chyb: žádné zkraty, mezery aspoň 0.2 mm, měď mimo okraj'), met: (ctx) => ctx.report.unrouted.length === 0 && ctx.report.errors.length === 0 };

/** Feedback every PCB challenge shares: parts off the board, the first DRC error, what is left to route. */
export function pcbHint(ctx: PcbCtx, tools: PcbTools): Hint {
  const { report } = ctx;
  if (tools.move && !onBoard(ctx)) {
    const off = ctx.board.footprints.filter((f) => report.errors.some((e) => e.kind === 'edge' && e.text.startsWith(f.ref))).map((f) => f.ref);
    return { level: 'info', text: t(`Place the parts first: drag ${off.join(', ')} onto the board (inside the light outline). R turns the part you are holding or have selected. Keep the ratsnest lines short and uncrossed.`, `Nejdřív rozmísti součástky: přetáhni ${off.join(', ')} na desku (dovnitř světlého obrysu). R otočí součástku, kterou držíš nebo máš vybranou. Vzdušné spojnice ať jsou krátké a nekříží se.`) };
  }
  if (zonesStale(ctx.board)) {
    const short = report.errors.some((e) => e.kind === 'short');
    return { level: 'warn', text: t('The zones are out of date: the pours still have the shape they got at the last refill', 'Zóny jsou zastaralé: rozlitá měď má pořád tvar z posledního přelití') + (short ? t(', and the old copper now touches copper of another net (the short DRC finds)', ' a stará měď se teď dotýká mědi jiné sítě (to je ten zkrat, který hlásí DRC)') : '') + t('. Press B (or Refill) to pour them again.', '. Stiskni B (nebo Přelít) a zóny se rozlijí znovu.') };
  }
  const starved = report.errors.find((e) => e.kind === 'starved');
  if (starved) return { level: 'warn', text: t(`${starved.text}. Copper of other nets close round the pad blocks its spokes: move a track that hugs it, so at least two spokes reach the pour.`, `${starved.text}. Měď jiných sítí těsně kolem plošky blokuje její můstky: odsuň spoj, který se k ní tiskne, aby do rozlité mědi dosáhly aspoň dva můstky.`) };
  const short = report.errors.find((e) => e.kind === 'short');
  if (short) return { level: 'bad', text: t(`${short.text}. Copper of two nets touches: select the offending track (it is marked) and delete it, then route around.`, `${short.text}. Dotýká se měď dvou sítí: vyber vinný spoj (je označený), smaž ho a veď spoj jinudy.`) };
  const court = report.errors.find((e) => e.kind === 'courtyard');
  if (court) return { level: 'warn', text: t(`${court.text}: move one of them so their courtyards (the thin magenta frames) do not overlap.`, `${court.text}: posuň jednu z nich, aby se jejich courtyardy (tenké purpurové rámečky) nepřekrývaly.`) };
  const other = report.errors.find((e) => e.kind !== 'short');
  if (other) return { level: 'warn', text: `DRC: ${other.text}.` };
  const n = report.unrouted.length;
  if (n) {
    const l = report.unrouted[0];
    return { level: 'info', text: t(`${n} connection${n === 1 ? '' : 's'} left (the thin lines). Next: ${l.from} → ${l.to}, net ${l.net}. Pick Route (X), tap ${l.from}, tap where the track should bend, and finish on ${l.to}.`, `${csPlural(n, 'Zbývá', 'Zbývají', 'Zbývá')} ${n} spojení (tenké čáry). Další: ${l.from} → ${l.to}, síť ${l.net}. Vezmi Spoj (X), ťukni na ${l.from}, ťukni tam, kde se má spoj ohnout, a skonči na ${l.to}.`) };
  }
  return { level: 'good', text: t('Routed and DRC clean: this board would work the moment it is soldered.', 'Propojeno a DRC bez chyb: tahle deska by fungovala hned po zapájení.') };
}

// ------------------------------------------------------------------ knowledge

const PCB_CARD: KnowledgeCard = {
  title: t('From breadboard to board', 'Z nepájivého pole na desku'),
  wiki: 'Printed_circuit_board',
  html: t('<p>A <b>printed circuit board</b> replaces the breadboard’s strips and jumpers with copper <b>tracks</b> on a stiff board. Every part’s legs go into <b>pads</b>; the tracks join the pads the way the schematic joins the parts.</p><p>Unlike jumpers, tracks on one layer can never cross: two tracks that touch are one wire.</p>', '<p><b>Deska plošných spojů</b> nahrazuje pruhy a propojky nepájivého pole měděnými <b>spoji</b> na tuhé desce. Vývody každé součástky vedou do <b>plošek</b>; spoje propojují plošky tak, jak schéma propojuje součástky.</p><p>Na rozdíl od propojek se spoje v jedné vrstvě nikdy nesmí křížit: dva spoje, které se dotýkají, jsou jeden vodič.</p>'),
};
const RATSNEST_CARD: KnowledgeCard = {
  title: t('The ratsnest', 'Vzdušné spoje (ratsnest)'),
  wiki: 'Ratsnest', // i18n-ignore
  html: t('<p>The thin lines are the <b>ratsnest</b>: every connection the schematic asks for that is not copper yet. Route a track along one, and it disappears.</p><p>When none are left and the design rule check (<b>DRC</b>) finds nothing, the board matches the schematic.</p>', '<p>Tenké čáry jsou <b>vzdušné spoje</b> (ratsnest): každé spojení, které schéma žádá a které ještě není z mědi. Veď podél jedné z nich spoj a čára zmizí.</p><p>Když žádná nezbude a kontrola návrhových pravidel (<b>DRC</b>) nic nenajde, deska odpovídá schématu.</p>'),
};
const ROUTING_CARD: KnowledgeCard = {
  title: t('Routing a track', 'Vedení spoje'),
  wiki: 'Routing_(electronic_design_automation)',
  html: t('<p><b>Route</b> (X): tap a pad, then tap each place the track should turn; it bends at 45°, never at right angles in one go. Finish on the other pad. <b>Backspace</b> takes back the last piece, <b>Esc</b> stops. <b>/</b> swaps which comes first, straight or diagonal.</p><p>Select a track and press <b>Delete</b> to remove it.</p>', '<p><b>Spoj</b> (X): ťukni na plošku a pak na každé místo, kde má spoj zatočit; láme se pod 45°, nikdy rovnou do pravého úhlu. Skonči na druhé plošce. <b>Backspace</b> vrátí poslední úsek, <b>Esc</b> vedení ukončí. <b>/</b> prohodí, co je první, rovný úsek, nebo šikmý.</p><p>Spoj odstraníš tak, že ho vybereš a stiskneš <b>Delete</b>.</p>'),
};
const PLACEMENT_CARD: KnowledgeCard = {
  title: t('Placement first', 'Nejdřív rozmístění'),
  wiki: 'Placement_(electronic_design_automation)',
  html: t('<p>Good routing starts with good placement. Put parts that connect next to each other and turn them (R) so the ratsnest lines get short and stop crossing; then the tracks almost draw themselves.</p><p>The magenta frame round each part is its <b>courtyard</b>: the room it needs. Courtyards must not overlap.</p>', '<p>Dobré vedení spojů začíná dobrým rozmístěním. Součástky, které jsou propojené, dej vedle sebe a otoč je (R) tak, aby vzdušné spojnice byly krátké a přestaly se křížit; pak se spoje skoro nakreslí samy.</p><p>Purpurový rámeček kolem každé součástky je její <b>courtyard</b>: místo, které potřebuje. Courtyardy se nesmí překrývat.</p>'),
};
const THT_SMD_CARD: KnowledgeCard = {
  title: t('Through-hole or surface mount', 'Vývodové, nebo povrchová montáž'),
  wiki: 'Surface-mount_technology',
  html: t('<p><b>Through-hole</b> (THT) parts push their legs through drilled holes; the pad is copper on both sides of the board, so a track on either layer reaches it.</p><p><b>Surface-mount</b> (SMD) parts sit on pads on the surface, soldered from the same side. Their pads are on the top layer only. In exchange they are tiny, need no holes, and machines place thousands an hour.</p>', '<p><b>Vývodové</b> součástky (THT) prostrčí vývody vyvrtanými otvory; ploška je měď na obou stranách desky, takže k ní dosáhne spoj z kterékoli vrstvy.</p><p>Součástky pro <b>povrchovou montáž</b> (SMD) sedí na ploškách na povrchu a pájí se ze stejné strany. Jejich plošky jsou jen v horní vrstvě. Zato jsou drobné, nepotřebují otvory a stroje jich osadí tisíce za hodinu.</p>'),
};
const SIZE_CARD: KnowledgeCard = {
  title: t('What 0805 means', 'Co znamená 0805'),
  wiki: 'Surface-mount_technology#Packages',
  html: t('<p>SMD resistors and LEDs come in standard sizes named by length and width in hundredths of an inch: <b>0805</b> is 0.08 × 0.05 in, about 2.0 × 1.25 mm (its metric name: 2012). Smaller: 0603, 0402, 0201. Bigger: 1206.</p><p>0805 is still easy to solder by hand.</p>', '<p>SMD rezistory a LED se vyrábějí ve standardních velikostech pojmenovaných podle délky a šířky v setinách palce: <b>0805</b> je 0.08 × 0.05 palce, asi 2.0 × 1.25 mm (metricky: 2012). Menší: 0603, 0402, 0201. Větší: 1206.</p><p>0805 se dá pořád snadno pájet ručně.</p>'),
};
const WHY_SMD_CARD: KnowledgeCard = {
  title: t('Why nearly everything is SMD now', 'Proč je dnes skoro všechno SMD'),
  wiki: 'Through-hole_technology',
  html: t('<p>No holes to drill, parts on both sides, much smaller boards, and machines do the placing: your phone holds hardly a single through-hole part.</p><p>Through-hole lives on where strength matters (connectors, big capacitors) and on hobby and learning boards like this one.</p>', '<p>Žádné otvory k vrtání, součástky z obou stran, mnohem menší desky a osazování obstarají stroje: ve tvém telefonu nenajdeš skoro ani jednu vývodovou součástku.</p><p>Vývodové součástky přežívají tam, kde záleží na pevnosti (konektory, velké kondenzátory), a na hobby a výukových deskách, jako je tahle.</p>'),
};
const LAYERS_CARD: KnowledgeCard = {
  title: t('Two layers and a via', 'Dvě vrstvy a prokov'),
  wiki: 'Via_(electronics)',
  html: t('<p>A two-layer board has copper on top (<b>F.Cu</b>, red) and on the bottom (<b>B.Cu</b>, blue). Tracks on different layers may cross freely.</p><p>A <b>via</b> is a small plated hole that joins the two layers. While routing, press <b>V</b> (or tap Via) and the track drops through to the other side.</p>', '<p>Dvouvrstvá deska má měď nahoře (<b>F.Cu</b>, červená) i dole (<b>B.Cu</b>, modrá). Spoje v různých vrstvách se smí volně křížit.</p><p><b>Prokov</b> je malý pokovený otvor, který spojí obě vrstvy. Během vedení spoje stiskni <b>V</b> (nebo ťukni na Prokov) a spoj projde na druhou stranu.</p>'),
};
const GROUND_CARD: KnowledgeCard = {
  title: t('Ground underneath', 'Zem vespod'),
  wiki: 'Ground_plane',
  html: t('<p>Designers like to keep ground on the bottom layer, often as a whole sheet of copper (a <b>ground plane</b>): every part finds ground a via away, and the top stays free for the other signals.</p><p>A THT pad is on both layers already; an SMD pad needs a via next to it.</p>', '<p>Návrháři rádi dávají zem do spodní vrstvy, často jako celou plochu mědi (<b>zemní plochu</b>): každá součástka má zem jen o prokov dál a horní strana zůstane volná pro ostatní signály.</p><p>THT ploška je v obou vrstvách sama od sebe; SMD ploška potřebuje vedle sebe prokov.</p>'),
};

// ------------------------------------------------------------------ First Lines

const fp = (ref: string, kind: string, value: string, x: number, y: number, rot = 0): Footprint => ({ ref, fp: kind, value, x, y, rot });
const LED_NETS: Netlist = { '+9V': ['J1.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['D1.1', 'J1.2'] };

export const FLN_FIRST: PcbChallengeDef = {
  id: 'fln-first',
  title: t('First lines', 'První spoje'),
  brief: t('The LED circuit as a board: battery connector J1, resistor R1 and LED D1 are already placed. Route the three connections on the top copper (F.Cu): the thin ratsnest lines show which pads to join.', 'Obvod s LED jako deska: konektor baterie J1, rezistor R1 a LED D1 už jsou rozmístěné. Veď tři spoje v horní mědi (F.Cu): tenké vzdušné spojnice ukazují, které plošky propojit.'),
  intro: {
    kicker: t('New world', 'Nový svět'),
    headline: t('PCB: First Lines', 'DPS: První spoje'),
    body: t('The breadboard was for trying things out. A circuit that works gets a printed circuit board: copper tracks instead of jumpers, every part in its own holes. This is a small board editor in the style of KiCad, the free tool engineers use; it gives you more tools as you go.', 'Nepájivé pole bylo na zkoušení. Obvod, který funguje, dostane desku plošných spojů: měděné spoje místo propojek, každá součástka ve vlastních otvorech. Tohle je malý editor desek ve stylu KiCadu, volně dostupného nástroje, který používají inženýři; postupně ti dá další nástroje.'),
    tools: [t('Route tracks on the top copper (F.Cu)', 'Vedení spojů v horní mědi (F.Cu)'), t('Ratsnest and a live design rule check (DRC)', 'Vzdušné spoje a průběžná kontrola návrhových pravidel (DRC)')],
    knowledge: [t('Pads, tracks and the ratsnest', 'Plošky, spoje a vzdušné spoje'), t('Tracks on one layer never cross', 'Spoje v jedné vrstvě se nikdy nekříží'), t('Routing at 45°', 'Vedení pod 45°')],
  },
  success: t('Your first board: three tracks, and the circuit you built on the breadboard is now copper. Send the files to a board house and it comes back in a week.', 'Tvoje první deska: tři spoje a obvod, který jsi postavil na nepájivém poli, je teď z mědi. Pošli soubory výrobci desek a za týden je máš zpátky.'),
  board: { w: 30, h: 20 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 5.08, 10.16), fp('R1', 'R_THT', '470 Ω', 16.51, 6.35), fp('D1', 'LED_THT', 'red', 16.51, 13.97)],
  netlist: LED_NETS,
  tools: { layers: ['F'], vias: false, move: false },
  goals: [ROUTED, CLEAN],
  knowledge: [PCB_CARD, RATSNEST_CARD, ROUTING_CARD],
  hint: (ctx) => pcbHint(ctx, FLN_FIRST.tools),
};

export const FLN_PLACE: PcbChallengeDef = {
  id: 'fln-place',
  title: t('Your own layout', 'Vlastní rozvržení'),
  brief: t('Two LEDs, each with its own 470 Ω, from one battery connector. The parts wait beside the board, the way KiCad drops them after reading the schematic: drag them onto the board, turn them (R) so the ratsnest stays short, then route everything on the top.', 'Dvě LED, každá s vlastním 470 Ω, z jednoho konektoru baterie. Součástky čekají vedle desky, tak jak je tam KiCad vysype po načtení schématu: přetáhni je na desku, otoč je (R), aby vzdušné spoje zůstaly krátké, a pak všechno propoj nahoře.'),
  success: t('Placed and routed by you, from scratch. Most of a layout’s quality is decided before the first track: in where the parts go.', 'Rozmístěno a propojeno tebou, od nuly. O kvalitě návrhu se většinou rozhodne ještě před prvním spojem: tím, kam přijdou součástky.'),
  board: { w: 30, h: 22 },
  footprints: [
    fp('J1', 'BAT_2P', '9 V', -6.35, 3.81),
    fp('R1', 'R_THT', '470 Ω', -10.16, 10.16),
    fp('R2', 'R_THT', '470 Ω', -10.16, 13.97),
    fp('D1', 'LED_THT', 'red', -6.35, 19.05),
    fp('D2', 'LED_THT', 'green', -13.97, 19.05),
  ],
  netlist: { '+9V': ['J1.1', 'R1.1', 'R2.1'], LED1: ['R1.2', 'D1.2'], LED2: ['R2.2', 'D2.2'], GND: ['J1.2', 'D1.1', 'D2.1'] },
  tools: { layers: ['F'], vias: false, move: true },
  goals: [PLACED, ROUTED, CLEAN],
  knowledge: [PLACEMENT_CARD, ROUTING_CARD, RATSNEST_CARD],
  hint: (ctx) => pcbHint(ctx, FLN_PLACE.tools),
};

export const FLN_SMD: PcbChallengeDef = {
  id: 'fln-smd',
  title: t('Surface mount', 'Povrchová montáž'),
  brief: t('The same LED circuit, with a surface-mount resistor and LED (size 0805): no holes, just pads on the top. Route it on F.Cu. Zoom in: the pads are tiny.', 'Stejný obvod s LED, tentokrát s rezistorem a LED pro povrchovou montáž (velikost 0805): žádné otvory, jen plošky nahoře. Propoj ho na F.Cu. Přibliž si to: plošky jsou maličké.'),
  success: t('A board a quarter the size of the first. Surface-mount parts sit on the copper, not through it: smaller, cheaper, and what nearly every board is made of today.', 'Deska o čtvrtinové velikosti oproti té první. Součástky pro povrchovou montáž sedí na mědi, ne skrz ni: jsou menší, levnější a dnes se z nich skládá skoro každá deska.'),
  board: { w: 16, h: 11 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 5.08), fp('R1', 'R_0805', '470 Ω', 10.16, 2.54), fp('D1', 'LED_0805', 'red', 10.16, 7.62)],
  netlist: LED_NETS,
  tools: { layers: ['F'], vias: false, move: false },
  goals: [ROUTED, CLEAN],
  knowledge: [THT_SMD_CARD, SIZE_CARD, WHY_SMD_CARD],
  hint: (ctx) => pcbHint(ctx, FLN_SMD.tools),
};

/** Whether the GND net runs on the bottom layer and drops to it through a via. */
const groundBelow = (ctx: PcbCtx): boolean =>
  ctx.board.tracks.some((t) => t.layer === 'B' && netsOfItem(ctx.report, 'track', t.id).includes('GND')) && ctx.board.vias.some((v) => netsOfItem(ctx.report, 'via', v.id).includes('GND'));

export const FLN_SIDES: PcbChallengeDef = {
  id: 'fln-sides',
  title: t('Ground below', 'Zem dole'),
  brief: t('The bottom layer (B.Cu) and vias are yours now. Route + and the LED on the top, and take GND underneath: from the SMD LED’s cathode a short top track to a via, then along the bottom to J1’s − pin (a THT pad, on both layers).', 'Spodní vrstva (B.Cu) a prokovy jsou teď tvoje. Veď + a LED nahoře a GND vezmi spodem: z katody SMD LED krátký horní spoj k prokovu, pak po spodní straně k pinu − konektoru J1 (THT ploška, je v obou vrstvách).'),
  success: t('Two layers and a via: from now on tracks can cross, one above, one below. Real boards keep whole layers of ground this way.', 'Dvě vrstvy a prokov: od teď se spoje můžou křížit, jeden nahoře, druhý dole. Skutečné desky takhle mají celé vrstvy země.'),
  board: { w: 20, h: 12 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 6.35), fp('R1', 'R_0805', '470 Ω', 12.7, 3.81), fp('D1', 'LED_0805', 'red', 12.7, 8.89, 180)],
  netlist: LED_NETS,
  tools: { layers: ['F', 'B'], vias: true, move: false },
  goals: [ROUTED, { id: 'below', label: t(`GND runs on the bottom (${LAYER_NAMES.B}), through a via`, `GND vede dole (${LAYER_NAMES.B}), přes prokov`), met: groundBelow }, CLEAN],
  knowledge: [LAYERS_CARD, GROUND_CARD, THT_SMD_CARD],
  hint(ctx) {
    const h = pcbHint(ctx, FLN_SIDES.tools);
    if (h.level !== 'good' && h.level !== 'info') return h;
    if (ctx.report.unrouted.length === 0 && !groundBelow(ctx))
      return { level: 'info', text: t('All joined, but GND is not underneath yet. Delete the GND track, then: Route from D1’s cathode (pad 1), a short way on top, press V for a via, and carry on along the bottom (blue) to J1 pin 2.', 'Všechno je propojené, ale GND ještě nevede spodem. Smaž spoj GND a pak: Spoj od katody D1 (ploška 1), kousek nahoře, stiskni V pro prokov a pokračuj po spodní straně (modrá) k pinu 2 konektoru J1.') };
    return h;
  },
};

// ------------------------------------------------------------------ Zones

/** A track through the given points. */
const run = (id: string, layer: Layer, ...pts: [number, number][]): Track[] =>
  pts.slice(1).map(([x, y], k) => ({ id: `${id}${k + 1}`, layer, a: { x: pts[k][0], y: pts[k][1] }, b: { x, y }, width: 0.25 }));
const rectZone = (id: string, layer: Layer, net: string, x0: number, y0: number, x1: number, y1: number, connect: Zone['connect'] = 'thermal'): Zone => ({
  id,
  layer,
  net,
  outline: [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ],
  connect,
});

/** Whether some zone of the net has copper left on the layer (any layer when not given). */
const poured = (ctx: PcbCtx, net: string, layer?: Layer): boolean =>
  ctx.report.conn.fills.some((f) => f.zone.net === net && (!layer || f.zone.layer === layer) && f.islands.some((isl) => isl.kept));

/** The net is joined, and it is the pour that joins it: without the zones it would not be. */
const pourJoins = (net: string) => (ctx: PcbCtx): boolean =>
  !ctx.report.unrouted.some((l) => l.net === net) && poured(ctx, net) && drc({ ...liveFill(ctx.board), zones: [] }, ctx.netlist).unrouted.some((l) => l.net === net);

/** Vias that join the net's pours on both layers. */
export function stitchingVias(ctx: PcbCtx, net: string): number {
  const { items, fills } = ctx.report.conn;
  const on: Record<Layer, Set<string>> = { F: new Set(), B: new Set() };
  for (const f of fills) {
    if (f.zone.net !== net) continue;
    for (const isl of f.islands) if (isl.kept) for (const i of isl.touches) if (items[i].kind === 'via') on[f.zone.layer].add(items[i].id);
  }
  return [...on.F].filter((id) => on.B.has(id)).length;
}

const POUR_GND: PcbGoal = { id: 'pour', label: t('GND joined by a copper pour (a zone), not by a GND track', 'GND propojená rozlitou mědí (zónou), ne spojem GND'), met: pourJoins('GND') };

const POUR_CARD: KnowledgeCard = {
  title: t('Copper pour', 'Rozlitá měď'),
  wiki: 'Copper_pour',
  html: t('<p>Instead of drawing a ground track, designers <b>pour</b> ground: a <b>zone</b> is an outline you give a net, and the editor fills it with copper wherever it may, keeping clear of every other net.</p><p><b>Zone</b> (Z): tap the corners, close the outline on the first corner, pick the net. Select a zone and press <b>E</b> to change it, Delete to remove it.</p>', '<p>Místo kreslení zemního spoje návrháři zem <b>rozlijí</b>: <b>zóna</b> je obrys, kterému přidělíš síť, a editor ho vyplní mědí všude, kde smí, a drží si odstup od každé jiné sítě.</p><p><b>Zóna</b> (Z): ťukej na rohy, obrys uzavři na prvním rohu, vyber síť. Vyber zónu a stiskni <b>E</b>, chceš-li ji změnit, Delete ji odstraní.</p>'),
};
const ZONE_CLEARANCE_CARD: KnowledgeCard = {
  title: t('The pour keeps its distance', 'Rozlitá měď drží odstup'),
  wiki: 'Design_rule_checking',
  html: t('<p>A pour stays <b>0.5 mm</b> from copper of other nets (KiCad’s default zone clearance, more than the 0.2 mm between tracks) and off the board edge. Route a track through a pour and the pour simply opens round it.</p><p>KiCad refills zones when you press <b>B</b>; here they refill by themselves after every change.</p>', '<p>Rozlitá měď drží odstup <b>0.5 mm</b> od mědi jiných sítí (výchozí izolační vzdálenost zóny v KiCadu, víc než 0.2 mm mezi spoji) a nesahá na okraj desky. Veď spoj skrz rozlitou měď a ta se kolem něj prostě rozestoupí.</p><p>KiCad zóny přelije, když stiskneš <b>B</b>; tady se přelévají samy po každé změně.</p>'),
};
const PLANE_CARD: KnowledgeCard = {
  title: t('A ground plane', 'Zemní plocha'),
  wiki: 'Ground_plane',
  html: t('<p>A whole layer of ground copper is a <b>ground plane</b>. Every part finds ground right underneath it, the return currents flow close under their tracks, and the plane shields the signals above it.</p><p>On two-layer boards the bottom is usually the plane and the top carries the tracks.</p>', '<p>Celá vrstva zemní mědi je <b>zemní plocha</b>. Každá součástka má zem hned pod sebou, zpětné proudy tečou těsně pod svými spoji a plocha stíní signály nad sebou.</p><p>Na dvouvrstvých deskách bývá plochou spodní strana a horní nese spoje.</p>'),
};
const SLOT_CARD: KnowledgeCard = {
  title: t('Do not cut the plane', 'Nerozřízni plochu'),
  wiki: 'Ground_plane',
  html: t('<p>Every track on the plane’s layer cuts a slot in it. A long one splits the plane in two halves that are no longer joined: ground on one side is not ground on the other.</p><p>Keep the plane’s layer for the plane; when a track must cross it, keep it short or take it to the other layer.</p>', '<p>Každý spoj ve vrstvě plochy do ní vyřízne štěrbinu. Dlouhý spoj rozdělí plochu na dvě poloviny, které už nejsou spojené: zem na jedné straně není zemí na druhé.</p><p>Vrstvu plochy nech ploše; když ji spoj musí překřížit, ať je krátký, nebo ho převeď do druhé vrstvy.</p>'),
};
const THERMAL_CARD: KnowledgeCard = {
  title: t('Thermal reliefs', 'Tepelné propojky'),
  wiki: 'Thermal_relief',
  html: t('<p>A pad sunk solidly into a big pour is hard to solder: the copper round it pulls the heat away faster than the iron brings it, and the solder will not flow.</p><p>A <b>thermal relief</b> joins the pad to the pour by a few narrow <b>spokes</b> across a gap: plenty of copper for the current, little for the heat. KiCad gives pads thermals by default.</p>', '<p>Ploška napevno zapuštěná do velké rozlité mědi se špatně pájí: měď kolem odvádí teplo rychleji, než ho páječka dodá, a pájka se nerozteče.</p><p><b>Tepelná propojka</b> (thermal relief) připojí plošku k rozlité mědi několika úzkými <b>můstky</b> přes mezeru: dost mědi pro proud, málo pro teplo. KiCad dává ploškám tepelné propojky automaticky.</p>'),
};
const SPOKES_CARD: KnowledgeCard = {
  title: t('Starved thermals', 'Hladové tepelné propojky'),
  wiki: 'Thermal_relief',
  html: t('<p>Each spoke must cross the gap into the pour. Tracks and pads of other nets right next to the pad push the pour back, and their spokes have nothing to reach.</p><p>A pad hanging on a <b>single spoke</b> is “starved”: KiCad wants at least two. Give the pad some room.</p>', '<p>Každý můstek musí překonat mezeru až do rozlité mědi. Spoje a plošky jiných sítí hned vedle plošky rozlitou měď odtlačí a můstky pak nemají kam dosáhnout.</p><p>Ploška visící na <b>jediném můstku</b> je „hladová“ (starved): KiCad chce aspoň dva. Dopřej plošce trochu místa.</p>'),
};
const DEAD_CARD: KnowledgeCard = {
  title: t('Islands and dead copper', 'Ostrůvky a mrtvá měď'),
  wiki: 'Copper_pour',
  html: t('<p>Where other nets ring a patch of the pour, the patch is an <b>island</b>. If nothing joins it to a pad of its net, it is <b>dead copper</b>: an antenna, not ground. KiCad removes it.</p><p>A <b>stitching via</b> dropped in the island joins it to the pour on the other layer, and the island comes back.</p>', '<p>Kde jiné sítě obklíčí kus rozlité mědi, je z něj <b>ostrůvek</b>. Pokud ho nic nespojuje s ploškou jeho sítě, je to <b>mrtvá měď</b>: anténa, ne zem. KiCad ji odstraní.</p><p><b>Sešívací prokov</b> umístěný do ostrůvku ho spojí s rozlitou mědí ve druhé vrstvě a ostrůvek se vrátí.</p>'),
};
const STITCH_CARD: KnowledgeCard = {
  title: t('Stitching vias', 'Sešívací prokovy'),
  wiki: 'Via_(electronics)',
  html: t('<p>With ground poured on both layers, rows of vias <b>stitch</b> the two pours into one: the return current can always take the short way, and no part of either pour is left hanging.</p><p><b>Via</b> (V) with no track running places single vias. A via in a zone with no track of its own joins the zone’s net.</p>', '<p>Když je zem rozlitá v obou vrstvách, řady prokovů obě plochy <b>sešijí</b> v jednu: zpětný proud může jít vždycky nejkratší cestou a žádná část ani jedné plochy nezůstane viset.</p><p><b>Prokov</b> (V), když zrovna nevedeš spoj, umisťuje samostatné prokovy. Prokov v zóně bez vlastního spoje se připojí k síti zóny.</p>'),
};

const ZONE_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true };

/** Hints for pours on top of the usual ones. */
function zoneHint(ctx: PcbCtx, tools: PcbTools, net = 'GND'): Hint {
  const base = pcbHint(ctx, tools);
  if (base.level === 'bad' || base.level === 'warn') return base;
  if (!poured(ctx, net)) return { level: 'info', text: t(`Pour ${net}: pick Zone (Z), tap the corners of the board just inside the outline, tap the first corner again, choose ${net}.`, `Rozlij ${net}: vezmi Zónu (Z), ťukej na rohy desky kousek uvnitř obrysu, znovu ťukni na první roh a vyber ${net}.`) };
  const rest = ctx.report.unrouted.filter((l) => l.net === net);
  if (rest.length) return { level: 'info', text: t(`The ${net} pour does not join ${rest[0].from} and ${rest[0].to} yet (the thin line). Look for what cuts it in two, or a pad it cannot reach on this layer.`, `Rozlitá měď ${net} ještě nespojuje ${rest[0].from} a ${rest[0].to} (tenká čára). Hledej, co ji rozděluje vedví, nebo plošku, ke které v téhle vrstvě nedosáhne.`) };
  if (!drc({ ...liveFill(ctx.board), zones: [] }, ctx.netlist).unrouted.some((l) => l.net === net))
    return { level: 'info', text: t(`A track still joins ${net} on its own: delete the ${net} track and let the pour do it.`, `${net} pořád propojuje samotný spoj: smaž spoj ${net} a nech to na rozlité mědi.`) };
  return base;
}

/** The LED circuit of First Lines, with + and the LED already routed on the top. */
const FIRST_PARTS = (): Footprint[] => [fp('J1', 'BAT_2P', '9 V', 5.08, 10.16), fp('R1', 'R_THT', '470 Ω', 16.51, 6.35), fp('D1', 'LED_THT', 'red', 16.51, 13.97)];
const FIRST_TRACKS = (): Track[] => [...run('p', 'F', [5.08, 8.89], [7.62, 6.35], [11.43, 6.35]), ...run('l', 'F', [21.59, 6.35], [21.59, 10.16], [17.78, 13.97])];

export const ZON_POUR: PcbChallengeDef = {
  id: 'zon-pour',
  title: t('Pour the ground', 'Rozlij zem'),
  brief: t('+9V and the LED are routed. Ground gets no track: draw a zone over the whole board (Z), give it the net GND, and the copper flows round the other tracks and joins both GND pads.', '+9V a LED jsou propojené. Zem nedostane žádný spoj: nakresli zónu přes celou desku (Z), přiděl jí síť GND a měď oteče ostatní spoje a spojí obě plošky GND.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Zones', 'Zóny'),
    body: t('Real boards are mostly copper: big areas of it, poured into zones, carry ground and power. You draw an outline and name a net; the editor fills it, keeps clear of every other net, and joins its own pads with little spokes.', 'Skutečné desky jsou hlavně měď: velké plochy rozlité do zón vedou zem a napájení. Nakreslíš obrys a pojmenuješ síť; editor ho vyplní, drží odstup od každé jiné sítě a vlastní plošky připojí malými můstky.'),
    tools: [t('Zone (Z): draw an outline, pick its net', 'Zóna (Z): nakresli obrys, vyber jeho síť'), t('Zone properties (E), delete a zone', 'Vlastnosti zóny (E), smazání zóny')],
    knowledge: [t('Copper pours and ground planes', 'Rozlitá měď a zemní plochy'), t('Zone clearance', 'Izolační vzdálenost zóny'), t('Islands and dead copper', 'Ostrůvky a mrtvá měď')],
  },
  success: t('One outline, and ground reaches everywhere it is needed. A pour also keeps the etching bath from dissolving most of the board’s copper, so board houses like them too.', 'Jeden obrys a zem dosáhne všude, kde je potřeba. Rozlitá měď navíc ušetří leptací lázeň, aby nemusela rozpustit většinu mědi z desky, takže ji mají rádi i výrobci desek.'),
  board: { w: 30, h: 20 },
  footprints: FIRST_PARTS(),
  start: { tracks: FIRST_TRACKS() },
  netlist: LED_NETS,
  tools: ZONE_TOOLS,
  goals: [POUR_GND, ROUTED, CLEAN],
  knowledge: [POUR_CARD, ZONE_CLEARANCE_CARD, PLANE_CARD],
  hint: (ctx) => zoneHint(ctx, ZONE_TOOLS),
};

const BELOW_TOOLS: PcbTools = { layers: ['F', 'B'], vias: true, move: false, zones: true };
const SMD_PARTS = (): Footprint[] => [fp('J1', 'BAT_2P', '9 V', 3.81, 6.35), fp('R1', 'R_0805', '470 Ω', 12.7, 3.81), fp('D1', 'LED_0805', 'red', 12.7, 8.89, 180)];
const SMD_TRACKS = (): Track[] => [...run('p', 'F', [3.81, 5.08], [5.08, 3.81], [11.7875, 3.81]), ...run('l', 'F', [13.6125, 3.81], [15.24, 3.81], [15.24, 6.35], [11.7625, 6.35], [11.7625, 8.89])];

export const ZON_BELOW: PcbChallengeDef = {
  id: 'zon-below',
  title: t('Ground plane', 'Zemní plocha'),
  brief: t('Make the bottom layer (B.Cu) a ground plane: one GND zone over the whole board. J1’s − pin is a through-hole pad and reaches it by itself; the SMD LED’s cathode is on the top only: give it a short track to a via (V while routing) that drops into the plane.', 'Udělej ze spodní vrstvy (B.Cu) zemní plochu: jedna zóna GND přes celou desku. Pin − konektoru J1 je vývodová ploška a dosáhne na ni sám; katoda SMD LED je jen nahoře: dej jí krátký spoj k prokovu (V během vedení spoje), který propadne do plochy.'),
  success: t('A real ground plane: the whole bottom is ground, and every part is one via away from it.', 'Opravdová zemní plocha: celá spodní strana je zem a každá součástka je od ní jen jeden prokov.'),
  board: { w: 20, h: 12 },
  footprints: SMD_PARTS(),
  start: { tracks: SMD_TRACKS() },
  netlist: LED_NETS,
  tools: BELOW_TOOLS,
  goals: [{ id: 'plane', label: t(`A GND zone on the bottom (${LAYER_NAMES.B})`, `Zóna GND dole (${LAYER_NAMES.B})`), met: (ctx) => poured(ctx, 'GND', 'B') }, POUR_GND, ROUTED, CLEAN],
  knowledge: [PLANE_CARD, THT_SMD_CARD, LAYERS_CARD],
  hint(ctx) {
    if (poured(ctx, 'GND', 'F') && !poured(ctx, 'GND', 'B')) return { level: 'info', text: t('That pour is on the top. The plane goes on the bottom: select the zone, press E and set the layer to B.Cu (or switch layers with L before drawing).', 'Tahle rozlitá měď je nahoře. Plocha patří dolů: vyber zónu, stiskni E a nastav vrstvu na B.Cu (nebo před kreslením přepni vrstvu klávesou L).') };
    if (poured(ctx, 'GND', 'B') && ctx.report.unrouted.some((l) => l.net === 'GND'))
      return { level: 'info', text: t('D1’s cathode is an SMD pad: the bottom pour cannot touch it. Route (X) from D1 pad 1 a little way, press V: the via lands in the plane and joins it.', 'Katoda D1 je SMD ploška: spodní rozlitá měď se jí nedotkne. Spoj (X) z plošky 1 diody D1 kousek dál, stiskni V: prokov dopadne do plochy a spojí ji.') };
    return zoneHint(ctx, BELOW_TOOLS);
  },
};

export const ZON_SLOT: PcbChallengeDef = {
  id: 'zon-slot',
  title: t('Don’t cut the plane', 'Nerozřízni plochu'),
  brief: t('The bottom GND plane is there, but the LED track runs across it on the bottom from top to bottom and cuts it in two: J1’s − and the LED’s cathode end up on different halves. Move the LED track to the top and let the plane heal.', 'Spodní zemní plocha GND tu je, ale spoj LED přes ni vede dole odshora dolů a rozřízne ji vedví: − konektoru J1 a katoda LED skončí na různých polovinách. Přesuň spoj LED nahoru a nech plochu zacelit.'),
  success: t('One plane again. A track across the plane is a wall: currents must go the long way round, or cannot get round at all.', 'Zase jedna plocha. Spoj přes plochu je zeď: proudy ji musí dlouze obcházet, nebo ji neobejdou vůbec.'),
  board: { w: 30, h: 20 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 10.16), fp('R1', 'R_THT', '470 Ω', 10.16, 2.54), fp('D1', 'LED_THT', 'red', 16.51, 16.51, 180)],
  start: {
    tracks: [...run('p', 'F', [3.81, 8.89], [3.81, 3.81], [5.08, 2.54]), ...run('l', 'B', [15.24, 2.54], [15.24, 16.51])],
    zones: [rectZone('z1', 'B', 'GND', 1.27, 2.54, 28.73, 17.78)],
  },
  netlist: LED_NETS,
  tools: BELOW_TOOLS,
  goals: [POUR_GND, ROUTED, CLEAN],
  knowledge: [SLOT_CARD, PLANE_CARD, POUR_CARD],
  hint(ctx) {
    const cut = ctx.board.tracks.some((tr) => tr.layer === 'B' && netsOfItem(ctx.report, 'track', tr.id).includes('LED'));
    if (cut && ctx.report.unrouted.some((l) => l.net === 'GND'))
      return { level: 'info', text: t('The blue LED track splits the plane: select it (switch to B.Cu with L if the top is in the way), Delete, then route R1 pad 2 → D1 pad 2 on the top (F.Cu).', 'Modrý spoj LED rozděluje plochu: vyber ho (když překáží horní strana, přepni klávesou L na B.Cu), Delete, a pak veď spoj R1 ploška 2 → D1 ploška 2 nahoře (F.Cu).') };
    return zoneHint(ctx, BELOW_TOOLS);
  },
};

// Thermal Relief (ZON-1)

const THERMAL_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true, thermal: true };

export const THR_SOLID: PcbChallengeDef = {
  id: 'thr-solid',
  title: t('Easy to solder', 'Snadné pájení'),
  brief: t('This GND pour joins its pads solidly: the pour round J1’s − pin and the LED’s cathode would drink the iron’s heat. Select the zone, open its properties (E) and give the pads thermal reliefs.', 'Tahle rozlitá GND připojuje své plošky napevno: měď kolem pinu − konektoru J1 a kolem katody LED by vypila teplo páječky. Vyber zónu, otevři její vlastnosti (E) a dej ploškám tepelné propojky.'),
  success: t('Spokes instead of solid copper: the joint heats up in a second and the solder flows. The current hardly notices.', 'Můstky místo plné mědi: spoj se prohřeje za vteřinu a pájka se rozteče. Proud si toho skoro nevšimne.'),
  board: { w: 30, h: 20 },
  footprints: FIRST_PARTS(),
  start: { tracks: FIRST_TRACKS(), zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 29.365, 19.365, 'solid')] },
  netlist: LED_NETS,
  tools: THERMAL_TOOLS,
  goals: [{ id: 'thermal', label: t('GND pads joined by thermal reliefs', 'Plošky GND připojené tepelnými propojkami'), met: (ctx) => (ctx.board.zones ?? []).some((z) => z.net === 'GND') && (ctx.board.zones ?? []).every((z) => z.net !== 'GND' || z.connect === 'thermal') }, POUR_GND, ROUTED, CLEAN],
  knowledge: [THERMAL_CARD, SPOKES_CARD, POUR_CARD],
  hint(ctx) {
    if ((ctx.board.zones ?? []).some((z) => z.net === 'GND' && z.connect === 'solid')) return { level: 'info', text: t('Tap the pour away from any track to select the zone, then Properties (E): Pad connections → Thermal reliefs.', 'Ťukni na rozlitou měď mimo spoje, tím vybereš zónu, pak Vlastnosti (E): Připojení plošek → Tepelné propojky.') };
    return zoneHint(ctx, THERMAL_TOOLS);
  },
};

export const THR_STARVED: PcbChallengeDef = {
  id: 'thr-starved',
  title: t('Starved thermal', 'Hladová propojka'),
  brief: t('The LED’s cathode joins the GND pour by a single spoke: +9V runs down its right side, the LED track down its left, its own anode sits below. DRC calls that a starved thermal. Reroute one of the two tracks away from the pad so at least two spokes reach the pour.', 'Katoda LED se k rozlité GND připojuje jediným můstkem: po její pravé straně vede +9V, po levé spoj LED a pod ní sedí její vlastní anoda. DRC tomu říká hladová tepelná propojka. Převeď jeden z těch dvou spojů dál od plošky, aby do rozlité mědi dosáhly aspoň dva můstky.'),
  success: t('Two spokes or more: the joint is still easy to solder, and the pad no longer hangs on one thin neck of copper.', 'Dva můstky nebo víc: spoj se pořád snadno pájí a ploška už nevisí na jednom tenkém krčku mědi.'),
  board: { w: 30, h: 20 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 10.16), fp('R1', 'R_THT', '470 Ω', 21.59, 3.81), fp('D1', 'LED_THT', 'red', 15.24, 10.16, 90)],
  start: {
    tracks: [
      ...run('p', 'F', [16.51, 3.81], [16.51, 13.97], [6.35, 13.97], [6.35, 8.89], [3.81, 8.89]),
      ...run('l', 'F', [26.67, 3.81], [26.67, 1.27], [13.97, 1.27], [13.97, 11.43], [15.24, 11.43]),
    ],
    zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 29.365, 19.365)],
  },
  netlist: LED_NETS,
  tools: THERMAL_TOOLS,
  goals: [
    { id: 'spokes', label: t('Every GND pad held by at least two spokes', 'Každá ploška GND drží aspoň na dvou můstcích'), met: (ctx) => ctx.report.conn.thermals.length > 0 && ctx.report.conn.thermals.every((th) => th.spokes >= 2) },
    POUR_GND,
    ROUTED,
    CLEAN,
  ],
  knowledge: [SPOKES_CARD, THERMAL_CARD, ZONE_CLEARANCE_CARD],
  hint: (ctx) => zoneHint(ctx, THERMAL_TOOLS),
};

// Stitching Vias (ZON-2)

const STITCH_TOOLS: PcbTools = { layers: ['F', 'B'], vias: true, move: false, zones: true };

export const STI_ISLAND: PcbChallengeDef = {
  id: 'sti-island',
  title: t('Dead copper', 'Mrtvá měď'),
  brief: t('GND is poured on both layers. Under R1 the top pour is ringed by + and the LED track: that island joins nothing, so it was removed (dead copper). Bring it back with a stitching via: Via (V), tap inside the empty patch under R1.', 'GND je rozlitá v obou vrstvách. Pod R1 horní rozlitou měď obklíčil spoj + a spoj LED: ten ostrůvek není s ničím spojený, a tak byl odstraněn (mrtvá měď). Vrať ho sešívacím prokovem: Prokov (V), ťukni dovnitř prázdného místa pod R1.'),
  success: t('The island is ground again, joined through the via to the plane below. A board with no dead copper is quieter, and etches more evenly too.', 'Ostrůvek je zase zem, přes prokov spojený s plochou dole. Deska bez mrtvé mědi je tišší a také se rovnoměrněji leptá.'),
  board: { w: 30, h: 16 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 26.67, 6.35), fp('R1', 'R_THT', '470 Ω', 15.24, 6.35), fp('D1', 'LED_THT', 'red', 6.35, 11.43)],
  start: {
    tracks: [...run('p', 'F', [10.16, 6.35], [11.43, 5.08], [26.67, 5.08]), ...run('l', 'F', [20.32, 6.35], [19.05, 7.62], [8.89, 7.62], [7.62, 8.89], [7.62, 11.43])],
    zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 29.365, 15.365), rectZone('z2', 'B', 'GND', 0.635, 0.635, 29.365, 15.365)],
  },
  netlist: LED_NETS,
  tools: STITCH_TOOLS,
  goals: [
    { id: 'island', label: t('The top pour under R1 is back', 'Horní rozlitá měď pod R1 je zpátky'), met: (ctx) => pourAt(ctx.report.conn.fills, 'F', { x: 12.7, y: 6.35 }) && pourAt(ctx.report.conn.fills, 'F', { x: 17.78, y: 6.35 }) },
    ROUTED,
    CLEAN,
  ],
  knowledge: [DEAD_CARD, STITCH_CARD, POUR_CARD],
  hint(ctx) {
    const base = pcbHint(ctx, STITCH_TOOLS);
    if (base.level === 'bad' || base.level === 'warn') return base;
    if (!pourAt(ctx.report.conn.fills, 'F', { x: 12.7, y: 6.35 })) return { level: 'info', text: t('Pick Via (V) and tap the middle of R1’s body, between its two pads: the via joins the bottom plane, and the top island with it.', 'Vezmi Prokov (V) a ťukni doprostřed těla R1, mezi jeho dvě plošky: prokov se připojí ke spodní ploše a s ním i horní ostrůvek.') };
    return base;
  },
};

export const STI_BOTH: PcbChallengeDef = {
  id: 'sti-both',
  title: t('Both sides', 'Obě strany'),
  brief: t('Pour GND on both layers, top and bottom, over the whole board, and stitch the two pours together with at least three vias (V, tap in free spots of the pour).', 'Rozlij GND v obou vrstvách, nahoře i dole, přes celou desku a sešij obě plochy aspoň třemi prokovy (V, ťukej na volná místa rozlité mědi).'),
  success: t('Two pours sewn into one ground. That is how most two-layer boards are finished: tracks on top, ground everywhere else, vias all over.', 'Dvě rozlité plochy sešité v jednu zem. Takhle se dokončuje většina dvouvrstvých desek: spoje nahoře, všude jinde zem a všude prokovy.'),
  board: { w: 20, h: 12 },
  footprints: SMD_PARTS(),
  start: { tracks: SMD_TRACKS() },
  netlist: LED_NETS,
  tools: STITCH_TOOLS,
  goals: [
    { id: 'both', label: t('GND poured on both layers', 'GND rozlitá v obou vrstvách'), met: (ctx) => poured(ctx, 'GND', 'F') && poured(ctx, 'GND', 'B') },
    { id: 'stitched', label: t('At least three vias stitch the two pours', 'Aspoň tři prokovy sešívají obě plochy'), met: (ctx) => stitchingVias(ctx, 'GND') >= 3 },
    POUR_GND,
    CLEAN,
  ],
  knowledge: [STITCH_CARD, PLANE_CARD, DEAD_CARD],
  hint(ctx) {
    if (poured(ctx, 'GND', 'F') !== poured(ctx, 'GND', 'B')) return { level: 'info', text: t(`Now the other layer: switch to ${poured(ctx, 'GND', 'F') ? 'B.Cu' : 'F.Cu'} (L) and draw a second GND zone over the board.`, `Teď druhá vrstva: přepni na ${poured(ctx, 'GND', 'F') ? 'B.Cu' : 'F.Cu'} (L) a nakresli přes desku druhou zónu GND.`) };
    const n = stitchingVias(ctx, 'GND');
    if (poured(ctx, 'GND', 'F') && n < 3) return { level: 'info', text: t(`${n} stitching via${n === 1 ? '' : 's'} so far. Pick Via (V) and tap free spots of the pour, away from the + and LED tracks.`, `Zatím ${n} ${csPlural(n, 'sešívací prokov', 'sešívací prokovy', 'sešívacích prokovů')}. Vezmi Prokov (V) a ťukej na volná místa rozlité mědi, dál od spojů + a LED.`) };
    return zoneHint(ctx, STITCH_TOOLS);
  },
};

// ------------------------------------------------------------------ PCB Layout

/** Copper joined pad to pad by tracks at least this wide (memoised per board state, since zones refill). */
const wideCache = new WeakMap<PcbCtx, Map<string, boolean>>();
function wideJoined(ctx: PcbCtx, a: string, b: string, minWidth: number): boolean {
  let m = wideCache.get(ctx);
  if (!m) wideCache.set(ctx, (m = new Map()));
  const key = `${a}|${b}|${minWidth}`;
  if (!m.has(key)) m.set(key, widePath(ctx.board, ctx.netlist, a, b, minWidth));
  return m.get(key)!;
}

/** A path a big current takes: from pad to pad, on one net. */
interface PowerPath {
  net: string;
  from: string;
  to: string;
}

/** Every power path joined by copper wide enough for `amps` (IPC-2221, 10 °C rise, 1 oz outer copper). */
const widePaths = (id: string, label: string, paths: PowerPath[], amps: number): PcbGoal => ({
  id,
  label,
  met: (ctx) => paths.every((p) => wideJoined(ctx, p.from, p.to, ipcWidth(amps))),
});

/** The usual hints, then: which power path is still too thin, and how to widen it. */
function layHint(ctx: PcbCtx, tools: PcbTools, paths: PowerPath[], amps: number, tellWidth: boolean): Hint {
  const base = pcbHint(ctx, tools);
  if (base.level !== 'good' && !(base.level === 'info' && ctx.report.unrouted.length === 0)) return base;
  const need = ipcWidth(amps);
  for (const p of paths) {
    if (wideJoined(ctx, p.from, p.to, need)) continue;
    const thin = thinTracks(ctx.report, ctx.board, p.net, need);
    const w = thin.length ? Math.min(...thin.map((t) => t.width)) : null;
    const what = w === null ? t(`${p.from} and ${p.to} are not joined by wide copper`, `${p.from} a ${p.to} nespojuje široká měď`) : t(`a ${w} mm track on ${p.net} is too thin for ${amps} A`, `spoj ${w} mm na ${p.net} je na ${amps} A moc tenký`);
    const how = tellWidth ? t(`IPC-2221 wants at least ${need.toFixed(2)} mm: `, `IPC-2221 chce aspoň ${need.toFixed(2)} mm: `) : t('Work out the width it needs (the IPC-2221 card, and the calculator), then ', 'Spočítej, jakou šířku potřebuje (karta IPC-2221 a kalkulačka), pak ');
    return { level: 'info', text: t(`Between ${p.from} and ${p.to}, ${what}. ${how}select the track and press W until it is wide enough (Shift+W goes back), or pick the width (W) before routing.`, `Mezi ${p.from} a ${p.to}: ${what}. ${how}vyber spoj a mačkej W, dokud nebude dost široký (Shift+W jde zpět), nebo vyber šířku (W) před vedením spoje.`) };
  }
  return base;
}

const CURRENT_CARD: KnowledgeCard = {
  title: t('Wide tracks for big currents', 'Široké spoje pro velké proudy'),
  wiki: 'Ampacity', // i18n-ignore
  html: t('<p>A track is a very thin, flat wire: 35 µm of copper (“1 oz”) on most boards. The more current it carries, the more it warms up, and a thin one carrying amps can glow, lift off the board or burn through.</p><p>So power tracks are <b>wide</b> and signal tracks stay thin: an LED’s 10 mA is happy on 0.25 mm; a motor’s amps need a millimetre or so.</p>', '<p>Spoj je velmi tenký, plochý vodič: na většině desek 35 µm mědi („1 oz“). Čím větší proud vede, tím víc se zahřívá, a tenký spoj, kterým tečou ampéry, může žhnout, odlepit se od desky nebo se přepálit.</p><p>Proto jsou napájecí spoje <b>široké</b> a signálové zůstávají tenké: 10 mA pro LED stačí 0.25 mm; ampéry motoru potřebují zhruba milimetr.</p>'),
};
const WIDTH_TOOL_CARD: KnowledgeCard = {
  title: t('Choosing a track width', 'Volba šířky spoje'),
  wiki: 'Printed_circuit_board',
  html: t('<p>KiCad keeps a list of <b>pre-defined track widths</b>; <b>W</b> steps to the next one, <b>Shift+W</b> back. Pick the width before routing, and every new track takes it.</p><p>Already routed? Select the track and press <b>W</b>: its whole run from pad to pad gets wider. The status bar shows the width, and the current a net carries while you route it.</p>', '<p>KiCad má seznam <b>předdefinovaných šířek spojů</b>; <b>W</b> přejde na další, <b>Shift+W</b> zpět. Vyber šířku před vedením spoje a dostane ji každý nový spoj.</p><p>Už je propojeno? Vyber spoj a stiskni <b>W</b>: celá jeho trasa od plošky k plošce se rozšíří. Stavový řádek ukazuje šířku a při vedení spoje i proud, který síť nese.</p>'),
};
const IPC_CARD: KnowledgeCard = {
  title: t('How wide: IPC-2221', 'Jak široký: IPC-2221'),
  wiki: 'IPC_(electronics)',
  html: t('<p>The standard IPC-2221 gives the current a track carries for a given warming ΔT (°C):</p><p><b>I = 0.048 · ΔT<sup>0.44</sup> · A<sup>0.725</sup></b></p><p>with A the cross-section in square mils (1 mil = 0.0254 mm). Turned round for ΔT = 10 °C: <b>A = (I / 0.1322)<sup>1.379</sup></b>; 1 oz copper is 1.378 mil thick, so <b>width = A / 1.378</b> mil.</p><p>For example 0.5 A needs about 0.12 mm, 2 A about 0.78 mm. Tracks on inner layers cool worse and need about twice as much.</p>', '<p>Norma IPC-2221 udává, jaký proud spoj unese při daném oteplení ΔT (°C):</p><p><b>I = 0.048 · ΔT<sup>0.44</sup> · A<sup>0.725</sup></b></p><p>kde A je průřez ve čtverečních milech (1 mil = 0.0254 mm). Obráceně pro ΔT = 10 °C: <b>A = (I / 0.1322)<sup>1.379</sup></b>; měď 1 oz je tlustá 1.378 milu, takže <b>šířka = A / 1.378</b> milu.</p><p>Například 0.5 A potřebuje asi 0.12 mm, 2 A asi 0.78 mm. Spoje ve vnitřních vrstvách se chladí hůř a potřebují zhruba dvojnásobek.</p>'),
};
const RETURN_CARD: KnowledgeCard = {
  title: t('The current comes back', 'Proud se vrací'),
  wiki: 'Ground_(electricity)',
  html: t('<p>Every amp that goes out on + comes back on ground. The return path carries exactly the same current, so it needs the same width (or a pour, which is wide anyway).</p><p>A thick + track with a thin ground track is as weak as the thin one.</p>', '<p>Každý ampér, který odejde po +, se vrací po zemi. Zpětná cesta nese přesně stejný proud, takže potřebuje stejnou šířku (nebo rozlitou měď, která je široká tak jako tak).</p><p>Tlustý spoj + s tenkým zemním spojem je slabý jako ten tenký.</p>'),
};
const NETLIST_CARD: KnowledgeCard = {
  title: t('From the schematic', 'Ze schématu'),
  wiki: 'Netlist', // i18n-ignore
  html: t('<p>KiCad reads the schematic as a <b>netlist</b>: every part with its <b>footprint</b>, and every net with the pads on it. The footprints arrive in a heap beside the board, joined by the ratsnest; the layout starts there.</p><p>Place the connectors at the edge first, then the parts that carry the big currents, then the rest, close to what they connect to.</p>', '<p>KiCad čte schéma jako <b>netlist</b>: každou součástku s jejím <b>pouzdrem</b> (footprint) a každou síť s ploškami, které na ní jsou. Pouzdra přijdou na hromadě vedle desky, spojená vzdušnými spoji; tam návrh začíná.</p><p>Nejdřív dej konektory k okraji, pak součástky, které vedou velké proudy, a nakonec zbytek, blízko k tomu, s čím jsou spojené.</p>'),
};
const TO220_CARD: KnowledgeCard = {
  title: t('A power MOSFET in TO-220', 'Výkonový MOSFET v TO-220'),
  wiki: 'TO-220',
  html: t('<p>The <b>TO-220</b> package stands upright on three legs with a metal tab for a heatsink. For an N-channel MOSFET they are <b>G</b>ate, <b>D</b>rain, <b>S</b>ource (pads 1, 2, 3).</p><p>Here it switches the fan on its low side: the fan sits between +12 V and the drain; the source goes to ground. The gate gets a resistor in series, and a 10 kΩ to ground keeps the fan off when nothing drives it.</p>', '<p>Pouzdro <b>TO-220</b> stojí rovně na třech vývodech a má kovový chladicí plech pro chladič. U MOSFETu s kanálem N jsou to <b>G</b>ate, <b>D</b>rain, <b>S</b>ource (plošky 1, 2, 3).</p><p>Tady spíná ventilátor na nízké straně: ventilátor je mezi +12 V a drainem; source jde na zem. Gate dostane sériový rezistor a 10 kΩ na zem drží ventilátor vypnutý, když ho nic neřídí.</p>'),
};
const FAN_FLYBACK_CARD: KnowledgeCard = {
  title: t('The diode across the fan', 'Dioda přes ventilátor'),
  wiki: 'Flyback_diode',
  html: t('<p>A fan’s motor is a coil: switched off, it kicks back. The diode across it (cathode to +12 V) catches the kick, as on the relay in Diodes.</p><p>It carries the current only for a moment, so its tracks may stay thin; the fan’s own path, + to fan to drain, source to ground, needs the width.</p>', '<p>Motor ventilátoru je cívka: když ho vypneš, kopne zpátky. Dioda paralelně k němu (katodou na +12 V) ten náraz zachytí, stejně jako u relé v hexu Diody.</p><p>Proud vede jen na okamžik, takže její spoje můžou zůstat tenké; šířku potřebuje cesta samotného ventilátoru: + do ventilátoru do drainu, source na zem.</p>'),
};
const DECOUPLING_CARD: KnowledgeCard = {
  title: t('Decoupling capacitors', 'Blokovací kondenzátory'),
  wiki: 'Decoupling_capacitor',
  html: t('<p>Every chip gets a small ceramic capacitor (100 nF) between its supply pin and ground, <b>as close to the pins as it will go</b>. When the chip switches, it gulps current in nanoseconds; the capacitor delivers it on the spot, so the supply line does not dip and ring.</p><p>Far away, the tracks to it act as coils, and it helps hardly at all.</p>', '<p>Každý čip dostane malý keramický kondenzátor (100 nF) mezi napájecí pin a zem, <b>tak blízko k pinům, jak to jen jde</b>. Když čip přepíná, zhltne proud během nanosekund; kondenzátor ho dodá na místě, takže napájení nepoklesne a nerozkmitá se.</p><p>Když je daleko, spoje k němu se chovají jako cívky a skoro vůbec nepomůže.</p>'),
};
const DIP_CARD: KnowledgeCard = {
  title: t('Counting the pins of a chip', 'Počítání pinů čipu'),
  wiki: 'Dual_in-line_package',
  html: t('<p>A <b>DIP</b> chip has two rows of legs, 2.54 mm apart, the rows 7.62 mm apart. Pin 1 is next to the notch (the square pad); the count runs down one side and back up the other, so on an 8-pin chip pin 8 is opposite pin 1.</p><p>On the 555: 1 GND, 2 trigger, 3 output, 4 reset, 5 control, 6 threshold, 7 discharge, 8 +V.</p>', '<p>Čip <b>DIP</b> má dvě řady vývodů po 2.54 mm, řady jsou od sebe 7.62 mm. Pin 1 je vedle zářezu (čtvercová ploška); číslování jde dolů po jedné straně a zpátky nahoru po druhé, takže u 8pinového čipu je pin 8 naproti pinu 1.</p><p>U 555: 1 GND, 2 spouštění (trigger), 3 výstup, 4 reset, 5 řízení (control), 6 práh (threshold), 7 vybíjení (discharge), 8 +V.</p>'),
};

const LAY_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, widths: true };
const MOTOR_PATHS: PowerPath[] = [
  { net: '+12V', from: 'J1.1', to: 'J2.1' },
  { net: 'GND', from: 'J2.2', to: 'J1.2' },
];

export const LAY_WIDE: PcbChallengeDef = {
  id: 'lay-wide',
  title: t('Wide for the current', 'Široký kvůli proudu'),
  brief: t('A 12 V motor on J2 draws 2 A; a green LED on R1 and D1 shows the power is on. The motor’s current flows from J1 + to J2 and back from J2 to J1 −: route those two paths wide enough for 2 A, and the LED thin.', 'Motor 12 V na J2 bere 2 A; zelená LED na R1 a D1 ukazuje, že je zapnuté napájení. Proud motoru teče z J1 + do J2 a zpátky z J2 do J1 −: tyhle dvě cesty veď dost široké pro 2 A a LED tenkým spojem.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('PCB Layout', 'Návrh DPS'),
    body: t('So far every track was 0.25 mm: plenty for LEDs. A motor, a heater or a fan draws amps, and a thin track would cook. Now you choose how wide each track is, then lay out whole circuits from their netlist.', 'Zatím měl každý spoj 0.25 mm: pro LED až dost. Motor, topení nebo ventilátor ale berou ampéry a tenký spoj by se upekl. Teď si sám vybíráš, jak široký který spoj bude, a pak navrhuješ celé obvody z jejich netlistu.'),
    tools: [t('Track width (W, Shift+W): pick it before routing, or widen a routed track', 'Šířka spoje (W, Shift+W): vyber ji před vedením spoje, nebo rozšiř hotový spoj'), t('Screw terminals, power MOSFETs, chips', 'Šroubovací svorkovnice, výkonové MOSFETy, čipy')],
    knowledge: [t('How wide a track must be for its current (IPC-2221)', 'Jak široký musí spoj být pro svůj proud (IPC-2221)'), t('Placement from the netlist', 'Rozmístění podle netlistu'), t('Decoupling capacitors', 'Blokovací kondenzátory')],
  },
  success: t('The motor’s 2 A has its own wide road, and the LED’s 10 mA its thin path. Thin where it may be, wide where it must be: that is most of a power layout.', 'Motor má pro své 2 A vlastní širokou silnici a LED pro 10 mA tenkou cestičku. Tenké, kde smí, široké, kde musí: v tom je většina návrhu výkonové desky.'),
  board: { w: 40, h: 25 },
  footprints: [
    fp('J1', 'TERM_2P', '12 V in', 5.08, 12.7, 90), // i18n-ignore
    fp('J2', 'TERM_2P', 'motor', 34.29, 12.7, 90),
    fp('R1', 'R_THT', '1 kΩ', 19.05, 10.16, 90),
    fp('D1', 'LED_THT', 'green', 19.05, 20.32, 270),
  ],
  netlist: { '+12V': ['J1.1', 'J2.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['J2.2', 'J1.2', 'D1.1'] },
  currents: { '+12V': 2, GND: 2, LED: 0.01 },
  tools: LAY_TOOLS,
  goals: [widePaths('wide', t('The motor’s path (+12V and GND, J1 to J2) at least 0.8 mm wide: 2 A', 'Cesta motoru (+12V a GND, z J1 do J2) široká aspoň 0.8 mm: 2 A'), MOTOR_PATHS, 2), ROUTED, CLEAN],
  knowledge: [CURRENT_CARD, WIDTH_TOOL_CARD, RETURN_CARD],
  hint: (ctx) => layHint(ctx, LAY_TOOLS, MOTOR_PATHS, 2, true),
};

const FAN_TOOLS: PcbTools = { layers: ['F', 'B'], vias: true, move: true, zones: true, widths: true };
const FAN_PATHS: PowerPath[] = [
  { net: '+12V', from: 'J1.1', to: 'J2.1' },
  { net: 'FAN', from: 'J2.2', to: 'Q1.2' },
  { net: 'GND', from: 'Q1.3', to: 'J1.2' },
];

export const LAY_FAN: PcbChallengeDef = {
  id: 'lay-fan',
  title: t('Fan driver', 'Budič ventilátoru'),
  brief: t('A board that switches a 12 V, 1 A fan from a 5 V control signal: power in on J1, the fan on J2, the signal on J3, the MOSFET Q1, gate resistor R1, pull-down R2 and the 1N4001 across the fan. The parts arrive from the schematic beside the board: place them, work out how wide the fan’s 1 A path must be, and route. Both layers are yours.', 'Deska, která spíná ventilátor 12 V, 1 A řídicím signálem 5 V: napájení na J1, ventilátor na J2, signál na J3, MOSFET Q1, rezistor do gate R1, pull-down R2 a 1N4001 paralelně k ventilátoru. Součástky přijdou ze schématu vedle desky: rozmísti je, spočítej, jak široká musí být cesta ventilátoru pro 1 A, a propoj. Obě vrstvy jsou tvoje.'),
  success: t('A real little power board: connectors at the edge, the fan’s current on short wide tracks, the control signals thin. Bolt the MOSFET to a heatsink and it would run for years.', 'Opravdová malá výkonová deska: konektory na okraji, proud ventilátoru po krátkých širokých spojích, řídicí signály tenké. Přišroubuj MOSFET na chladič a běželo by to roky.'),
  board: { w: 40, h: 30 },
  footprints: [
    fp('J1', 'TERM_2P', '12 V in', -8.89, 3.81), // i18n-ignore
    fp('J2', 'TERM_2P', 'fan', -8.89, 13.97),
    fp('Q1', 'TO220', 'N-MOSFET', -8.89, 22.86),
    fp('D2', 'D_DO41', '1N4001', -22.86, 3.81),
    fp('R1', 'R_THT', '100 Ω', -22.86, 10.16),
    fp('R2', 'R_THT', '10 kΩ', -22.86, 15.24),
    fp('J3', 'HDR_2P', 'control', -22.86, 22.86),
  ],
  netlist: {
    '+12V': ['J1.1', 'J2.1', 'D2.1'],
    FAN: ['J2.2', 'Q1.2', 'D2.2'],
    GND: ['J1.2', 'Q1.3', 'R2.2', 'J3.2'],
    CTRL: ['J3.1', 'R1.1'],
    GATE: ['R1.2', 'Q1.1', 'R2.1'],
  },
  currents: { '+12V': 1, FAN: 1, GND: 1, CTRL: 0.005, GATE: 0.005 },
  tools: FAN_TOOLS,
  goals: [PLACED, widePaths('wide', t('The fan’s 1 A path (J1 + → fan → Q1 drain, Q1 source → J1 −) wide enough by IPC-2221', 'Cesta ventilátoru pro 1 A (J1 + → ventilátor → drain Q1, source Q1 → J1 −) dost široká podle IPC-2221'), FAN_PATHS, 1), ROUTED, CLEAN],
  knowledge: [IPC_CARD, NETLIST_CARD, TO220_CARD, FAN_FLYBACK_CARD],
  hint: (ctx) => layHint(ctx, FAN_TOOLS, FAN_PATHS, 1, false),
};

/** How far apart two pads' centres are. */
const padGap = (ctx: PcbCtx, a: string, b: string): number => {
  const pads = allPads(ctx.board);
  const p = pads.find((q) => q.id === a)!.at;
  const q = pads.find((x) => x.id === b)!.at;
  return Math.hypot(p.x - q.x, p.y - q.y);
};

/**
 * Decoupling: C2's +9V pad right by a +9V pin of the chip (pin 8, the supply, or pin 4, tied to
 * it), its GND pad right by pin 1. On the 1.27 mm grid the courtyards keep it 4 mm away at best;
 * a finer grid lets it in to about 3.4 mm.
 */
export const DECOUPLE_MM = 3.5;
function decouplingGaps(ctx: PcbCtx): { vcc: number; vccPin: string; gnd: number } {
  const pad = (net: string): string => ['C2.1', 'C2.2'].find((id) => netOfPad(ctx.netlist, id) === net)!;
  const v8 = padGap(ctx, pad('+9V'), 'U1.8');
  const v4 = padGap(ctx, pad('+9V'), 'U1.4');
  return { vcc: Math.min(v8, v4), vccPin: v8 <= v4 ? '8' : '4', gnd: padGap(ctx, pad('GND'), 'U1.1') };
}
const decoupled = (ctx: PcbCtx): boolean => {
  const g = decouplingGaps(ctx);
  return g.vcc <= DECOUPLE_MM && g.gnd <= DECOUPLE_MM;
};

const GRID_CARD: KnowledgeCard = {
  title: t('A finer grid', 'Jemnější mřížka'),
  wiki: 'Printed_circuit_board',
  html: t('<p>Parts and tracks snap to the <b>grid</b>. 1.27 mm (50 mil) suits through-hole parts, whose legs are 2.54 mm apart; but it moves a part in big steps, and the gap you want may lie between two of them.</p><p><b>N</b> steps to a finer grid (0.635, 0.254, 0.127 mm), <b>Shift+N</b> back. Fine-tune with it, then go back to the coarse grid for routing, so tracks stay tidy.</p>', '<p>Součástky a spoje se přichytávají k <b>mřížce</b>. 1.27 mm (50 mil) se hodí pro vývodové součástky s vývody po 2.54 mm; jenže součástkou posouvá po velkých krocích a mezera, kterou chceš, může ležet mezi dvěma z nich.</p><p><b>N</b> přepne na jemnější mřížku (0.635, 0.254, 0.127 mm), <b>Shift+N</b> zpět. Dolaď s ní polohu a pak se na vedení spojů vrať k hrubé mřížce, ať jsou spoje úhledné.</p>'),
};

const BLINK_TOOLS: PcbTools = { layers: ['F', 'B'], vias: true, move: true, zones: true, widths: true, grids: true };

export const LAY_BLINK: PcbChallengeDef = {
  id: 'lay-blink',
  title: t('Blinker board', 'Deska blikače'),
  brief: t('The NE555 blinker from the 555 Timer hex, as a board of its own: the chip U1, timing parts R1, R2 and C1, the LED on R3 and D1, a 9 V battery on J1, and C2, the 100 nF decoupling capacitor. Lay it out from scratch; C2 goes right by the chip, as close as the courtyards allow: its +9V pad within 3.5 mm of a +9V pin (8, or 4 which is tied to it), its GND pad within 3.5 mm of pin 1. Zoom in: every pad shows its pin and net. The grid (N) is yours to change now.', 'Blikač s NE555 z hexu Časovač 555 jako samostatná deska: čip U1, časovací součástky R1, R2 a C1, LED na R3 a D1, baterie 9 V na J1 a C2, blokovací kondenzátor 100 nF. Navrhni ji od nuly; C2 patří hned k čipu, tak blízko, jak courtyardy dovolí: jeho ploška +9V nejvýš 3.5 mm od pinu +9V (8, nebo 4, který je s ním spojený), jeho ploška GND nejvýš 3.5 mm od pinu 1. Přibliž si to: každá ploška ukazuje svůj pin a síť. Mřížku (N) teď smíš měnit.'),
  success: t('A whole schematic turned into a board by you: placed, decoupled and routed clean. Order it, solder it, and it blinks.', 'Celé schéma jsi sám proměnil v desku: rozmístěno, zablokováno a čistě propojeno. Objednej ji, zapájej a bliká.'),
  board: { w: 40, h: 30 },
  footprints: [
    fp('U1', 'DIP8', 'NE555', -8.89, 6.35),
    fp('J1', 'BAT_2P', '9 V', -8.89, 17.78),
    fp('C1', 'CP_RADIAL', '10 µF', -8.89, 25.4),
    fp('C2', 'C_DISC', '100 nF', -19.05, 25.4),
    fp('R1', 'R_THT', '1 kΩ', -21.59, 3.81),
    fp('R2', 'R_THT', '47 kΩ', -21.59, 8.89),
    fp('R3', 'R_THT', '470 Ω', -21.59, 13.97),
    fp('D1', 'LED_THT', 'red', -19.05, 20.32),
  ],
  netlist: {
    '+9V': ['J1.1', 'U1.8', 'U1.4', 'R1.1', 'C2.1'],
    GND: ['J1.2', 'U1.1', 'C1.2', 'C2.2', 'D1.1'],
    DIS: ['U1.7', 'R1.2', 'R2.1'],
    THR: ['U1.6', 'U1.2', 'R2.2', 'C1.1'],
    OUT: ['U1.3', 'R3.1'],
    LED: ['R3.2', 'D1.2'],
  },
  tools: BLINK_TOOLS,
  goals: [PLACED, { id: 'decoupled', label: t(`C2 hugs U1: +9V pad within ${DECOUPLE_MM} mm of pin 8 or 4, GND pad within ${DECOUPLE_MM} mm of pin 1`, `C2 se tiskne k U1: ploška +9V nejvýš ${DECOUPLE_MM} mm od pinu 8 nebo 4, ploška GND nejvýš ${DECOUPLE_MM} mm od pinu 1`), met: decoupled }, ROUTED, CLEAN],
  knowledge: [DECOUPLING_CARD, GRID_CARD, DIP_CARD, NETLIST_CARD],
  hint(ctx) {
    const base = pcbHint(ctx, BLINK_TOOLS);
    if (base.level === 'bad' || base.level === 'warn') return base;
    // As soon as U1 and C2 are on the board, say how close C2 is.
    const placed = (ref: string): boolean => !ctx.report.errors.some((e) => e.kind === 'edge' && e.text === notOnBoard(ref));
    if (placed('U1') && placed('C2') && !decoupled(ctx)) {
      const g = decouplingGaps(ctx);
      const where = t(`C2’s +9V pad is ${g.vcc.toFixed(2)} mm from U1 pin ${g.vccPin}, its GND pad ${g.gnd.toFixed(2)} mm from pin 1 (${DECOUPLE_MM} mm at most)`, `Ploška +9V kondenzátoru C2 je ${g.vcc.toFixed(2)} mm od pinu ${g.vccPin} čipu U1, jeho ploška GND ${g.gnd.toFixed(2)} mm od pinu 1 (nejvýš ${DECOUPLE_MM} mm)`);
      if (g.vcc > 6 || g.gnd > 6)
        return { level: 'info', text: t(`${where}. Put C2 right beside U1’s pin 1, the square pad: along the notch end (pins 1 and 8) or down the side (pins 1 and 4), turned (R) so its +9V pad faces the +9V pin.`, `${where}. Dej C2 hned vedle pinu 1 čipu U1, čtvercové plošky: podél konce se zářezem (piny 1 a 8) nebo podél boku (piny 1 a 4), otočený (R) tak, aby jeho ploška +9V mířila k pinu +9V.`) };
      return { level: 'info', text: t(`${where}. Nearly: on the 1.27 mm grid the courtyards stop it just short. Press N for a finer grid (or the Grid button) and slide C2 in until its courtyard touches U1’s.`, `${where}. Skoro: na mřížce 1.27 mm ho courtyardy zastaví kousek před cílem. Stiskni N pro jemnější mřížku (nebo tlačítko Mřížka) a přisuň C2, až se jeho courtyard dotkne courtyardu U1.`) };
    }
    return base;
  },
};

// ------------------------------------------------------------------ Advanced Zones

const REFILLED: PcbGoal = { id: 'refilled', label: t('Zones refilled after the last change (B)', 'Zóny přelité po poslední změně (B)'), met: (ctx) => !zonesStale(ctx.board) };

const REFILL_CARD: KnowledgeCard = {
  title: t('Refill the zones', 'Přelij zóny'),
  wiki: 'Copper_pour',
  html: t('<p>In KiCad a pour does not follow your changes by itself: it keeps the shape it got the last time the zones were filled. Route a track through it, and the old copper still lies right across the new track: on the real board that would be a <b>short</b>.</p><p>Press <b>B</b> to refill every zone after changing the board, and always just before making the Gerbers. DRC warns while the fills are out of date. In this hex zones refill only when you ask.</p>', '<p>V KiCadu rozlitá měď sama nesleduje tvoje změny: drží tvar, který dostala při posledním vyplnění zón. Veď skrz ni spoj a stará měď pořád leží přímo přes nový spoj: na skutečné desce by to byl <b>zkrat</b>.</p><p>Po každé změně desky stiskni <b>B</b> a všechny zóny se přelijí; a vždycky těsně před vytvořením Gerberů. DRC varuje, dokud jsou výplně zastaralé. V tomhle hexu se zóny přelévají, jen když o to požádáš.</p>'),
};
const MULTI_ZONE_CARD: KnowledgeCard = {
  title: t('Several zones on one layer', 'Několik zón v jedné vrstvě'),
  wiki: 'Ground_plane',
  html: t('<p>One layer can hold zones of several nets: +12V on one part of the board, GND on another. Between them the editor leaves the zone clearance (0.5 mm here), so they never touch.</p><p>Where two outlines overlap, the zone with the higher <b>priority</b> fills first and the other keeps clear of it. Here the zone drawn first wins.</p>', '<p>Jedna vrstva může nést zóny několika sítí: +12V na jedné části desky, GND na jiné. Mezi nimi editor nechá izolační vzdálenost zóny (tady 0.5 mm), takže se nikdy nedotknou.</p><p>Kde se dva obrysy překrývají, vyplní se nejdřív zóna s vyšší <b>prioritou</b> a druhá se jí vyhne. Tady vyhrává zóna nakreslená jako první.</p>'),
};
const POWER_POUR_CARD: KnowledgeCard = {
  title: t('Zones instead of tracks', 'Zóny místo spojů'),
  wiki: 'Copper_pour',
  html: t('<p>A zone is the widest track there is. Power that has to carry amps is often poured instead of routed: +V in one zone, ground in another, each one far wider than any track would be. That means less warming, less voltage drop, and nothing to work out with IPC-2221.</p><p>The thin signals still get ordinary tracks, and the pours flow round them.</p>', '<p>Zóna je ten nejširší spoj, jaký existuje. Napájení, které musí nést ampéry, se často rozlije místo vedení spoji: +V v jedné zóně, zem v druhé, každá daleko širší, než by byl jakýkoli spoj. To znamená menší oteplení, menší úbytek napětí a nic k počítání podle IPC-2221.</p><p>Tenké signály pořád dostanou obyčejné spoje a rozlitá měď je obteče.</p>'),
};
const EDGE_CARD: KnowledgeCard = {
  title: t('Keep copper off the edge', 'Měď pryč od okraje'),
  wiki: 'Printed_circuit_board_milling',
  html: t('<p>Boards are made many at a time on one big panel, then <b>milled</b> or <b>V-scored</b> and snapped apart. Copper right at the edge gets cut through: it leaves burrs and bare copper that corrodes, and copper smeared across the cut can join the two layers.</p><p>So copper keeps back from the outline: KiCad’s Board Setup has <b>Copper to board edge</b>, 0.5 mm by default, and more for V-scored panels. Draw the zone along the outline and the rule pulls the fill back by itself.</p>', '<p>Desky se vyrábějí po mnoha najednou na jednom velkém panelu, pak se <b>vyfrézují</b> nebo <b>V-drážkují</b> a rozlomí. Měď přímo na okraji se přeřízne: zůstanou otřepy a holá měď, která koroduje, a měď rozmazaná přes řez může spojit obě vrstvy.</p><p>Proto měď drží odstup od obrysu: v Nastavení desky má KiCad <b>Měď k okraji desky</b>, výchozí 0.5 mm, u V-drážkovaných panelů víc. Nakresli zónu podél obrysu a pravidlo výplň stáhne samo.</p>'),
};
const BOTH_GND_CARD: KnowledgeCard = {
  title: t('Ground on both sides', 'Zem na obou stranách'),
  wiki: 'Short_circuit',
  html: t('<p>On a two-layer board the top and bottom copper are only the board’s thickness apart, about 1.6 mm. At the edge, a burr, a scratch from a metal case or a screw, or a splash of solder can join them.</p><p>If both pours are <b>GND</b>, nothing happens. If one is GND and the other +V, that scratch is a dead short across the supply. So pour ground on both layers, stitch them with vias, and route the supply as tracks or a small zone well inside the board.</p>', '<p>Na dvouvrstvé desce dělí horní a spodní měď jen tloušťka desky, asi 1.6 mm. Na okraji je může spojit otřep, škrábnutí od kovové krabičky nebo šroubu nebo kapka pájky.</p><p>Když jsou obě rozlité plochy <b>GND</b>, nic se nestane. Když je jedna GND a druhá +V, je to škrábnutí tvrdý zkrat napájení. Proto rozlij zem v obou vrstvách, sešij je prokovy a napájení veď spoji nebo malou zónou hezky uvnitř desky.</p>'),
};

const AZ_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true, refill: true };

/** Hints for the Advanced Zones hex: the refill comes first, then the usual zone hints. */
function azHint(ctx: PcbCtx, tools: PcbTools, net = 'GND'): Hint {
  if (zonesStale(ctx.board)) return pcbHint(ctx, tools);
  return zoneHint(ctx, tools, net);
}

export const AZ_REFILL: PcbChallengeDef = {
  id: 'az-refill',
  title: t('Pour again', 'Znovu přelít'),
  brief: t('The ground pour is in, but +9V is not routed yet. Route it from J1 pin 1 to R1 pin 1, straight through the pour. Here zones refill only when you ask, as in KiCad: watch what the old pour does to your new track, then press B (or Refill).', 'Rozlitá zem je hotová, ale +9V ještě není propojené. Veď ho z pinu 1 konektoru J1 k pinu 1 rezistoru R1, přímo skrz rozlitou měď. Tady se zóny přelévají, jen když o to požádáš, jako v KiCadu: sleduj, co stará rozlitá měď udělá s tvým novým spojem, a pak stiskni B (nebo Přelít).'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Advanced Zones', 'Pokročilé zóny'),
    body: t('So far the pours followed every change by themselves. KiCad does not: a zone keeps its shape until you refill it, and forgetting is a classic mistake. Here you refill by hand, put several zones on one layer instead of tracks, keep copper off the board edge, and find out why both sides should be ground.', 'Zatím rozlitá měď sama sledovala každou změnu. KiCad to nedělá: zóna drží svůj tvar, dokud ji nepřeliješ, a zapomenout na to je klasická chyba. Tady přeléváš ručně, dáváš do jedné vrstvy několik zón místo spojů, držíš měď dál od okraje desky a zjistíš, proč by obě strany měly být zem.'),
    tools: [t('Refill (B): pour every zone again', 'Přelít (B): znovu rozlít všechny zóny'), t('Several zones on one layer', 'Několik zón v jedné vrstvě'), t('Board Setup: copper to board edge', 'Nastavení desky: měď k okraji desky')],
    knowledge: [t('Out-of-date fills short new tracks', 'Zastaralé výplně zkratují nové spoje'), t('Zones instead of power tracks', 'Zóny místo napájecích spojů'), t('Copper off the edge, ground on both sides', 'Měď pryč od okraje, zem na obou stranách')],
  },
  success: t('Refilled, and the pour opened round the new track. Make B a habit: after every change, and always before the Gerbers go to the board house.', 'Přelito a rozlitá měď se kolem nového spoje rozestoupila. Udělej si z B zvyk: po každé změně a vždycky předtím, než Gerbery odejdou výrobci desek.'),
  board: { w: 30, h: 20 },
  footprints: FIRST_PARTS(),
  start: { tracks: run('l', 'F', [21.59, 6.35], [21.59, 10.16], [17.78, 13.97]), zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 29.365, 19.365)] },
  netlist: LED_NETS,
  tools: AZ_TOOLS,
  goals: [ROUTED, REFILLED, POUR_GND, CLEAN],
  knowledge: [REFILL_CARD, ZONE_CLEARANCE_CARD, POUR_CARD],
  hint(ctx) {
    if (ctx.report.unrouted.some((l) => l.net === '+9V')) return { level: 'info', text: t('Route (X) from J1 pin 1 (the square pad) to R1 pin 1, right across the pour. Do not refill yet: look at the pour first.', 'Spoj (X) z pinu 1 konektoru J1 (čtvercová ploška) k pinu 1 rezistoru R1, přímo přes rozlitou měď. Zatím nepřelévej: nejdřív se na rozlitou měď podívej.') };
    return azHint(ctx, AZ_TOOLS);
  },
};

const PLANES_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true, refill: true, widths: true };

export const AZ_PLANES: PcbChallengeDef = {
  id: 'az-planes',
  title: t('Two zones, one layer', 'Dvě zóny, jedna vrstva'),
  brief: t('The motor board from PCB Layout again: J1 brings 12 V, the motor on J2 draws 2 A. This time no power tracks at all: pour +12V over the top half of the board and GND over the bottom half, both on the top layer (F.Cu). The LED track is routed already. Refill (B) when the zones are drawn.', 'Zase deska s motorem z hexu Návrh DPS: J1 přivádí 12 V, motor na J2 bere 2 A. Tentokrát vůbec žádné napájecí spoje: rozlij +12V přes horní polovinu desky a GND přes spodní polovinu, obojí v horní vrstvě (F.Cu). Spoj LED už je hotový. Až budou zóny nakreslené, přelij (B).'),
  success: t('Two zones side by side, a clearance between them, and the motor’s 2 A on copper many millimetres wide. Pours make the best power tracks.', 'Dvě zóny vedle sebe, mezi nimi izolační mezera, a 2 A motoru tečou mědí širokou mnoho milimetrů. Z rozlité mědi jsou ty nejlepší napájecí spoje.'),
  board: { w: 40, h: 25 },
  footprints: [
    fp('J1', 'TERM_2P', '12 V in', 5.08, 12.7, 90), // i18n-ignore
    fp('J2', 'TERM_2P', 'motor', 34.29, 12.7, 90),
    fp('R1', 'R_THT', '1 kΩ', 19.05, 10.16, 90),
    fp('D1', 'LED_THT', 'green', 19.05, 20.32, 270),
  ],
  start: { tracks: run('l', 'F', [19.05, 15.24], [19.05, 19.05]) },
  netlist: { '+12V': ['J1.1', 'J2.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['J2.2', 'J1.2', 'D1.1'] },
  currents: { '+12V': 2, GND: 2, LED: 0.01 },
  tools: PLANES_TOOLS,
  goals: [
    { id: 'pour-v', label: t('+12V joined by a pour, not a track', '+12V propojené rozlitou mědí, ne spojem'), met: pourJoins('+12V') },
    POUR_GND,
    widePaths('wide', t('The motor’s 2 A path (J1 to J2, both nets) on wide copper', 'Cesta motoru pro 2 A (z J1 do J2, obě sítě) po široké mědi'), MOTOR_PATHS, 2),
    REFILLED,
    CLEAN,
  ],
  knowledge: [POWER_POUR_CARD, MULTI_ZONE_CARD, REFILL_CARD],
  hint(ctx) {
    if (zonesStale(ctx.board)) return pcbHint(ctx, PLANES_TOOLS);
    const base = pcbHint(ctx, PLANES_TOOLS);
    if (base.level === 'bad' || base.level === 'warn') return base;
    const has = (net: string): boolean => (ctx.board.zones ?? []).some((z) => z.net === net);
    if (!has('+12V')) return { level: 'info', text: t('Zone (Z): tap the four corners of the top half (J1 +, R1 and J2 + lie in it), close it, choose +12V. Then B fills it.', 'Zóna (Z): ťukni na čtyři rohy horní poloviny (leží v ní J1 +, R1 a J2 +), uzavři ji a vyber +12V. Pak ji B vyplní.') };
    if (!has('GND')) return { level: 'info', text: t('Now a second zone over the bottom half (J1 −, J2 − and the LED’s cathode), net GND. It may overlap the first: the first zone keeps the higher priority.', 'Teď druhou zónu přes spodní polovinu (J1 −, J2 − a katoda LED), síť GND. Smí překrývat tu první: první zóna si nechá vyšší prioritu.') };
    for (const net of ['+12V', 'GND']) {
      if (!pourJoins(net)(ctx)) return zoneHint(ctx, PLANES_TOOLS, net);
    }
    return base;
  },
};

const EDGE_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true, refill: true, boardSetup: true };
const EDGE_MM = 0.5;

export const AZ_EDGE: PcbChallengeDef = {
  id: 'az-edge',
  title: t('Off the edge', 'Pryč od okraje'),
  brief: t(`Someone set this board’s copper-to-edge clearance to 0 mm, so the GND pour runs right out to the outline, where the board will be milled out of its panel. Open Board Setup and give copper at least ${EDGE_MM} mm from the edge, then refill (B).`, `Někdo téhle desce nastavil odstup mědi od okraje na 0 mm, takže rozlitá GND sahá až k obrysu, kde se bude deska frézovat z panelu. Otevři Nastavení desky, dej mědi odstup aspoň ${EDGE_MM} mm od okraje a pak přelij (B).`),
  success: t('The pour stops short of the outline: the cutter only meets bare board, and no copper burr can join anything at the edge.', 'Rozlitá měď končí kousek před obrysem: fréza narazí jen na holou desku a žádný měděný otřep na okraji nic nespojí.'),
  board: { w: 20, h: 12, edgeClearance: 0 },
  footprints: SMD_PARTS(),
  start: { tracks: SMD_TRACKS(), zones: [rectZone('z1', 'F', 'GND', 0, 0, 20, 12)] },
  netlist: LED_NETS,
  tools: EDGE_TOOLS,
  goals: [{ id: 'edge', label: t(`Copper at least ${EDGE_MM} mm from the board edge (Board Setup)`, `Měď aspoň ${EDGE_MM} mm od okraje desky (Nastavení desky)`), met: (ctx) => edgeOf(ctx.board) >= EDGE_MM - 1e-9 }, REFILLED, POUR_GND, CLEAN],
  knowledge: [EDGE_CARD, REFILL_CARD, POUR_CARD],
  hint(ctx) {
    if (edgeOf(ctx.board) < EDGE_MM - 1e-9) return { level: 'info', text: t(`The pour reaches the very edge (copper to edge: ${edgeOf(ctx.board)} mm). Open Setup in the toolbar and choose ${EDGE_MM} mm or more.`, `Rozlitá měď sahá až úplně k okraji (měď k okraji: ${edgeOf(ctx.board)} mm). Otevři v panelu nástrojů Nastavení a vyber ${EDGE_MM} mm nebo víc.`) };
    return azHint(ctx, EDGE_TOOLS);
  },
};

const BOTH_TOOLS: PcbTools = { layers: ['F', 'B'], vias: true, move: false, zones: true, refill: true };

export const AZ_BOTH: PcbChallengeDef = {
  id: 'az-both',
  title: t('Ground on both sides', 'Zem na obou stranách'),
  brief: t('This board pours GND on the top and +9V on the bottom: the two planes face each other across the edge, 1.6 mm apart, and one scratch there shorts the battery. Make the bottom zone GND too (select it, E), route +9V from J1 to R1 as a track on the top, stitch the two ground pours with at least two vias, and refill (B).', 'Tahle deska má nahoře rozlitou GND a dole +9V: obě plochy proti sobě na okraji dělí 1.6 mm a jediné škrábnutí tam zkratuje baterii. Udělej i ze spodní zóny GND (vyber ji, E), veď +9V z J1 do R1 jako spoj nahoře, sešij obě zemní plochy aspoň dvěma prokovy a přelij (B).'),
  success: t('Ground on both sides, stitched together: a scratch at the edge now joins ground to ground, which does nothing at all.', 'Zem na obou stranách, sešitá dohromady: škrábnutí na okraji teď spojí zem se zemí, a to neudělá vůbec nic.'),
  board: { w: 20, h: 12 },
  footprints: SMD_PARTS(),
  start: {
    tracks: [...run('l', 'F', [13.6125, 3.81], [15.24, 3.81], [15.24, 6.35], [11.7625, 6.35], [11.7625, 8.89]), ...run('p', 'F', [11.7875, 3.81], [11.7875, 1.905])],
    vias: [{ id: 'v1', at: { x: 11.7875, y: 1.905 }, size: 0.6, drill: 0.3 }],
    zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 19.365, 11.365), rectZone('z2', 'B', '+9V', 0.635, 0.635, 19.365, 11.365)],
  },
  netlist: LED_NETS,
  tools: BOTH_TOOLS,
  goals: [
    { id: 'both-gnd', label: t('Both layers poured with GND: no +9V plane facing ground', 'Obě vrstvy rozlité GND: žádná plocha +9V proti zemi'), met: (ctx) => poured(ctx, 'GND', 'F') && poured(ctx, 'GND', 'B') && (ctx.board.zones ?? []).every((z) => z.net === 'GND') },
    ROUTED,
    { id: 'stitched', label: t('At least two vias stitch the ground pours', 'Aspoň dva prokovy sešívají zemní plochy'), met: (ctx) => stitchingVias(ctx, 'GND') >= 2 },
    REFILLED,
    CLEAN,
  ],
  knowledge: [BOTH_GND_CARD, STITCH_CARD, REFILL_CARD],
  hint(ctx) {
    if (zonesStale(ctx.board)) return pcbHint(ctx, BOTH_TOOLS);
    if ((ctx.board.zones ?? []).some((z) => z.net !== 'GND'))
      return { level: 'info', text: t('Switch to the bottom (L), tap the blue pour away from any track to select the zone, press E and set its net to GND. Then refill (B).', 'Přepni na spodní stranu (L), ťukni na modrou rozlitou měď mimo spoje, tím vybereš zónu, stiskni E a nastav jí síť GND. Pak přelij (B).') };
    const base = pcbHint(ctx, BOTH_TOOLS);
    if (base.level === 'bad' || base.level === 'warn') return base;
    if (ctx.report.unrouted.some((l) => l.net === '+9V')) return { level: 'info', text: t('+9V lost its plane: route it on the top (F.Cu) from J1 pin 1 to R1 pin 1 (or to the via beside R1), then refill.', '+9V přišlo o svou plochu: veď ho nahoře (F.Cu) z pinu 1 konektoru J1 k pinu 1 rezistoru R1 (nebo k prokovu vedle R1) a pak přelij.') };
    const n = stitchingVias(ctx, 'GND');
    if (n < 2) return { level: 'info', text: t(`${n} stitching via${n === 1 ? '' : 's'} so far: Via (V), tap free spots of the pour, then refill (B) so the pours take them in.`, `Zatím ${n} ${csPlural(n, 'sešívací prokov', 'sešívací prokovy', 'sešívacích prokovů')}: Prokov (V), ťukej na volná místa rozlité mědi a pak přelij (B), aby je rozlitá měď pojala.`) };
    return zoneHint(ctx, BOTH_TOOLS);
  },
};

export const PCB_CHALLENGES: Record<string, PcbChallengeDef> = Object.fromEntries(
  [FLN_FIRST, FLN_PLACE, FLN_SMD, FLN_SIDES, ZON_POUR, ZON_BELOW, ZON_SLOT, THR_SOLID, THR_STARVED, STI_ISLAND, STI_BOTH, LAY_WIDE, LAY_FAN, LAY_BLINK, AZ_REFILL, AZ_PLANES, AZ_EDGE, AZ_BOTH].map((d) => [d.id, d]),
);

// ------------------------------------------------------------------ shared with the PCB Maker's sandbox challenges

export { PLACED, ROUTED, CLEAN, POUR_GND, widePaths, layHint, zoneHint, fp, poured, groundBelow };
export { PCB_CARD, RATSNEST_CARD, ROUTING_CARD, PLACEMENT_CARD, THT_SMD_CARD, SIZE_CARD, LAYERS_CARD, GROUND_CARD, POUR_CARD, ZONE_CLEARANCE_CARD, PLANE_CARD, CURRENT_CARD, WIDTH_TOOL_CARD, RETURN_CARD, IPC_CARD };
export type { PowerPath };
