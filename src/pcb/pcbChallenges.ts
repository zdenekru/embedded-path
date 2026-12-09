import type { Hint, KnowledgeCard } from '../challenge/challenges';
import { allPads, courtyard, drc, ipcWidth, LAYER_NAMES, netOfPad, netsOfItem, thinTracks, widePath, type Board, type DrcReport, type Footprint, type Layer, type Netlist, type Track, type Via, type Zone } from './model';
import { pourAt } from './zones';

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
  board: { w: number; h: number };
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
  return {
    w: def.board.w,
    h: def.board.h,
    footprints: def.footprints.map((f) => ({ ...f })),
    tracks: copy(def.start?.tracks ?? []),
    vias: copy(def.start?.vias ?? []),
    zones: copy(def.start?.zones ?? []),
  };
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
  label: 'Every part on the board, none on top of another',
  met: (ctx) => onBoard(ctx) && !ctx.report.errors.some((e) => e.kind === 'courtyard'),
};
const ROUTED: PcbGoal = { id: 'routed', label: 'Every connection routed: no ratsnest lines left', met: (ctx) => ctx.report.unrouted.length === 0 };
const CLEAN: PcbGoal = { id: 'drc', label: 'DRC clean: no shorts, gaps of at least 0.2 mm, copper off the edge', met: (ctx) => ctx.report.unrouted.length === 0 && ctx.report.errors.length === 0 };

/** Feedback every PCB challenge shares: parts off the board, the first DRC error, what is left to route. */
export function pcbHint(ctx: PcbCtx, tools: PcbTools): Hint {
  const { report } = ctx;
  if (tools.move && !onBoard(ctx)) {
    const off = ctx.board.footprints.filter((f) => report.errors.some((e) => e.kind === 'edge' && e.text.startsWith(f.ref))).map((f) => f.ref);
    return { level: 'info', text: `Place the parts first: drag ${off.join(', ')} onto the board (inside the light outline). R turns the part you are holding or have selected. Keep the ratsnest lines short and uncrossed.` };
  }
  const starved = report.errors.find((e) => e.kind === 'starved');
  if (starved) return { level: 'warn', text: `${starved.text}. Copper of other nets close round the pad blocks its spokes: move a track that hugs it, so at least two spokes reach the pour.` };
  const short = report.errors.find((e) => e.kind === 'short');
  if (short) return { level: 'bad', text: `${short.text}. Copper of two nets touches: select the offending track (it is marked) and delete it, then route around.` };
  const court = report.errors.find((e) => e.kind === 'courtyard');
  if (court) return { level: 'warn', text: `${court.text}: move one of them so their courtyards (the thin magenta frames) do not overlap.` };
  const other = report.errors.find((e) => e.kind !== 'short');
  if (other) return { level: 'warn', text: `DRC: ${other.text}.` };
  const n = report.unrouted.length;
  if (n) {
    const l = report.unrouted[0];
    return { level: 'info', text: `${n} connection${n === 1 ? '' : 's'} left (the thin lines). Next: ${l.from} → ${l.to}, net ${l.net}. Pick Route (X), tap ${l.from}, tap where the track should bend, and finish on ${l.to}.` };
  }
  return { level: 'good', text: 'Routed and DRC clean: this board would work the moment it is soldered.' };
}

// ------------------------------------------------------------------ knowledge

const PCB_CARD: KnowledgeCard = {
  title: 'From breadboard to board',
  wiki: 'Printed_circuit_board',
  html: '<p>A <b>printed circuit board</b> replaces the breadboard’s strips and jumpers with copper <b>tracks</b> on a stiff board. Every part’s legs go into <b>pads</b>; the tracks join the pads the way the schematic joins the parts.</p><p>Unlike jumpers, tracks on one layer can never cross: two tracks that touch are one wire.</p>',
};
const RATSNEST_CARD: KnowledgeCard = {
  title: 'The ratsnest',
  wiki: 'Ratsnest',
  html: '<p>The thin lines are the <b>ratsnest</b>: every connection the schematic asks for that is not copper yet. Route a track along one, and it disappears.</p><p>When none are left and the design rule check (<b>DRC</b>) finds nothing, the board matches the schematic.</p>',
};
const ROUTING_CARD: KnowledgeCard = {
  title: 'Routing a track',
  wiki: 'Routing_(electronic_design_automation)',
  html: '<p><b>Route</b> (X): tap a pad, then tap each place the track should turn; it bends at 45°, never at right angles in one go. Finish on the other pad. <b>Backspace</b> takes back the last piece, <b>Esc</b> stops. <b>/</b> swaps which comes first, straight or diagonal.</p><p>Select a track and press <b>Delete</b> to remove it.</p>',
};
const PLACEMENT_CARD: KnowledgeCard = {
  title: 'Placement first',
  wiki: 'Placement_(electronic_design_automation)',
  html: '<p>Good routing starts with good placement. Put parts that connect next to each other and turn them (R) so the ratsnest lines get short and stop crossing; then the tracks almost draw themselves.</p><p>The magenta frame round each part is its <b>courtyard</b>: the room it needs. Courtyards must not overlap.</p>',
};
const THT_SMD_CARD: KnowledgeCard = {
  title: 'Through-hole or surface mount',
  wiki: 'Surface-mount_technology',
  html: '<p><b>Through-hole</b> (THT) parts push their legs through drilled holes; the pad is copper on both sides of the board, so a track on either layer reaches it.</p><p><b>Surface-mount</b> (SMD) parts sit on pads on the surface, soldered from the same side. Their pads are on the top layer only. In exchange they are tiny, need no holes, and machines place thousands an hour.</p>',
};
const SIZE_CARD: KnowledgeCard = {
  title: 'What 0805 means',
  wiki: 'Surface-mount_technology#Packages',
  html: '<p>SMD resistors and LEDs come in standard sizes named by length and width in hundredths of an inch: <b>0805</b> is 0.08 × 0.05 in, about 2.0 × 1.25 mm (its metric name: 2012). Smaller: 0603, 0402, 0201. Bigger: 1206.</p><p>0805 is still easy to solder by hand.</p>',
};
const WHY_SMD_CARD: KnowledgeCard = {
  title: 'Why nearly everything is SMD now',
  wiki: 'Through-hole_technology',
  html: '<p>No holes to drill, parts on both sides, much smaller boards, and machines do the placing: your phone holds hardly a single through-hole part.</p><p>Through-hole lives on where strength matters (connectors, big capacitors) and on hobby and learning boards like this one.</p>',
};
const LAYERS_CARD: KnowledgeCard = {
  title: 'Two layers and a via',
  wiki: 'Via_(electronics)',
  html: '<p>A two-layer board has copper on top (<b>F.Cu</b>, red) and on the bottom (<b>B.Cu</b>, blue). Tracks on different layers may cross freely.</p><p>A <b>via</b> is a small plated hole that joins the two layers. While routing, press <b>V</b> (or tap Via) and the track drops through to the other side.</p>',
};
const GROUND_CARD: KnowledgeCard = {
  title: 'Ground underneath',
  wiki: 'Ground_plane',
  html: '<p>Designers like to keep ground on the bottom layer, often as a whole sheet of copper (a <b>ground plane</b>): every part finds ground a via away, and the top stays free for the other signals.</p><p>A THT pad is on both layers already; an SMD pad needs a via next to it.</p>',
};

// ------------------------------------------------------------------ First Lines

const fp = (ref: string, kind: string, value: string, x: number, y: number, rot = 0): Footprint => ({ ref, fp: kind, value, x, y, rot });
const LED_NETS: Netlist = { '+9V': ['J1.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['D1.1', 'J1.2'] };

export const FLN_FIRST: PcbChallengeDef = {
  id: 'fln-first',
  title: 'First lines',
  brief: 'The LED circuit as a board: battery connector J1, resistor R1 and LED D1 are already placed. Route the three connections on the top copper (F.Cu): the thin ratsnest lines show which pads to join.',
  intro: {
    kicker: 'New world',
    headline: 'PCB: First Lines',
    body: 'The breadboard was for trying things out. A circuit that works gets a printed circuit board: copper tracks instead of jumpers, every part in its own holes. This is a small board editor in the style of KiCad, the free tool engineers use; it gives you more tools as you go.',
    tools: ['Route tracks on the top copper (F.Cu)', 'Ratsnest and a live design rule check (DRC)'],
    knowledge: ['Pads, tracks and the ratsnest', 'Tracks on one layer never cross', 'Routing at 45°'],
  },
  success: 'Your first board: three tracks, and the circuit you built on the breadboard is now copper. Send the files to a board house and it comes back in a week.',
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
  title: 'Your own layout',
  brief: 'Two LEDs, each with its own 470 Ω, from one battery connector. The parts wait beside the board, the way KiCad drops them after reading the schematic: drag them onto the board, turn them (R) so the ratsnest stays short, then route everything on the top.',
  success: 'Placed and routed by you, from scratch. Most of a layout’s quality is decided before the first track: in where the parts go.',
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
  title: 'Surface mount',
  brief: 'The same LED circuit, with a surface-mount resistor and LED (size 0805): no holes, just pads on the top. Route it on F.Cu. Zoom in: the pads are tiny.',
  success: 'A board a quarter the size of the first. Surface-mount parts sit on the copper, not through it: smaller, cheaper, and what nearly every board is made of today.',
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
  title: 'Ground below',
  brief: 'The bottom layer (B.Cu) and vias are yours now. Route + and the LED on the top, and take GND underneath: from the SMD LED’s cathode a short top track to a via, then along the bottom to J1’s − pin (a THT pad, on both layers).',
  success: 'Two layers and a via: from now on tracks can cross, one above, one below. Real boards keep whole layers of ground this way.',
  board: { w: 20, h: 12 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 3.81, 6.35), fp('R1', 'R_0805', '470 Ω', 12.7, 3.81), fp('D1', 'LED_0805', 'red', 12.7, 8.89, 180)],
  netlist: LED_NETS,
  tools: { layers: ['F', 'B'], vias: true, move: false },
  goals: [ROUTED, { id: 'below', label: `GND runs on the bottom (${LAYER_NAMES.B}), through a via`, met: groundBelow }, CLEAN],
  knowledge: [LAYERS_CARD, GROUND_CARD, THT_SMD_CARD],
  hint(ctx) {
    const h = pcbHint(ctx, FLN_SIDES.tools);
    if (h.level !== 'good' && h.level !== 'info') return h;
    if (ctx.report.unrouted.length === 0 && !groundBelow(ctx))
      return { level: 'info', text: 'All joined, but GND is not underneath yet. Delete the GND track, then: Route from D1’s cathode (pad 1), a short way on top, press V for a via, and carry on along the bottom (blue) to J1 pin 2.' };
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
  !ctx.report.unrouted.some((l) => l.net === net) && poured(ctx, net) && drc({ ...ctx.board, zones: [] }, ctx.netlist).unrouted.some((l) => l.net === net);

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

const POUR_GND: PcbGoal = { id: 'pour', label: 'GND joined by a copper pour (a zone), not by a GND track', met: pourJoins('GND') };

const POUR_CARD: KnowledgeCard = {
  title: 'Copper pour',
  wiki: 'Copper_pour',
  html: '<p>Instead of drawing a ground track, designers <b>pour</b> ground: a <b>zone</b> is an outline you give a net, and the editor fills it with copper wherever it may, keeping clear of every other net.</p><p><b>Zone</b> (Z): tap the corners, close the outline on the first corner, pick the net. Select a zone and press <b>E</b> to change it, Delete to remove it.</p>',
};
const ZONE_CLEARANCE_CARD: KnowledgeCard = {
  title: 'The pour keeps its distance',
  wiki: 'Design_rule_checking',
  html: '<p>A pour stays <b>0.5 mm</b> from copper of other nets (KiCad’s default zone clearance, more than the 0.2 mm between tracks) and off the board edge. Route a track through a pour and the pour simply opens round it.</p><p>KiCad refills zones when you press <b>B</b>; here they refill by themselves after every change.</p>',
};
const PLANE_CARD: KnowledgeCard = {
  title: 'A ground plane',
  wiki: 'Ground_plane',
  html: '<p>A whole layer of ground copper is a <b>ground plane</b>. Every part finds ground right underneath it, the return currents flow close under their tracks, and the plane shields the signals above it.</p><p>On two-layer boards the bottom is usually the plane and the top carries the tracks.</p>',
};
const SLOT_CARD: KnowledgeCard = {
  title: 'Do not cut the plane',
  wiki: 'Ground_plane',
  html: '<p>Every track on the plane’s layer cuts a slot in it. A long one splits the plane in two halves that are no longer joined: ground on one side is not ground on the other.</p><p>Keep the plane’s layer for the plane; when a track must cross it, keep it short or take it to the other layer.</p>',
};
const THERMAL_CARD: KnowledgeCard = {
  title: 'Thermal reliefs',
  wiki: 'Thermal_relief',
  html: '<p>A pad sunk solidly into a big pour is hard to solder: the copper round it pulls the heat away faster than the iron brings it, and the solder will not flow.</p><p>A <b>thermal relief</b> joins the pad to the pour by a few narrow <b>spokes</b> across a gap: plenty of copper for the current, little for the heat. KiCad gives pads thermals by default.</p>',
};
const SPOKES_CARD: KnowledgeCard = {
  title: 'Starved thermals',
  wiki: 'Thermal_relief',
  html: '<p>Each spoke must cross the gap into the pour. Tracks and pads of other nets right next to the pad push the pour back, and their spokes have nothing to reach.</p><p>A pad hanging on a <b>single spoke</b> is “starved”: KiCad wants at least two. Give the pad some room.</p>',
};
const DEAD_CARD: KnowledgeCard = {
  title: 'Islands and dead copper',
  wiki: 'Copper_pour',
  html: '<p>Where other nets ring a patch of the pour, the patch is an <b>island</b>. If nothing joins it to a pad of its net, it is <b>dead copper</b>: an antenna, not ground. KiCad removes it.</p><p>A <b>stitching via</b> dropped in the island joins it to the pour on the other layer, and the island comes back.</p>',
};
const STITCH_CARD: KnowledgeCard = {
  title: 'Stitching vias',
  wiki: 'Via_(electronics)',
  html: '<p>With ground poured on both layers, rows of vias <b>stitch</b> the two pours into one: the return current can always take the short way, and no part of either pour is left hanging.</p><p><b>Via</b> (V) with no track running places single vias. A via in a zone with no track of its own joins the zone’s net.</p>',
};

const ZONE_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true };

/** Hints for pours on top of the usual ones. */
function zoneHint(ctx: PcbCtx, tools: PcbTools, net = 'GND'): Hint {
  const base = pcbHint(ctx, tools);
  if (base.level === 'bad' || base.level === 'warn') return base;
  if (!poured(ctx, net)) return { level: 'info', text: `Pour ${net}: pick Zone (Z), tap the corners of the board just inside the outline, tap the first corner again, choose ${net}.` };
  const rest = ctx.report.unrouted.filter((l) => l.net === net);
  if (rest.length) return { level: 'info', text: `The ${net} pour does not join ${rest[0].from} and ${rest[0].to} yet (the thin line). Look for what cuts it in two, or a pad it cannot reach on this layer.` };
  if (!drc({ ...ctx.board, zones: [] }, ctx.netlist).unrouted.some((l) => l.net === net))
    return { level: 'info', text: `A track still joins ${net} on its own: delete the ${net} track and let the pour do it.` };
  return base;
}

/** The LED circuit of First Lines, with + and the LED already routed on the top. */
const FIRST_PARTS = (): Footprint[] => [fp('J1', 'BAT_2P', '9 V', 5.08, 10.16), fp('R1', 'R_THT', '470 Ω', 16.51, 6.35), fp('D1', 'LED_THT', 'red', 16.51, 13.97)];
const FIRST_TRACKS = (): Track[] => [...run('p', 'F', [5.08, 8.89], [7.62, 6.35], [11.43, 6.35]), ...run('l', 'F', [21.59, 6.35], [21.59, 10.16], [17.78, 13.97])];

export const ZON_POUR: PcbChallengeDef = {
  id: 'zon-pour',
  title: 'Pour the ground',
  brief: '+9V and the LED are routed. Ground gets no track: draw a zone over the whole board (Z), give it the net GND, and the copper flows round the other tracks and joins both GND pads.',
  intro: {
    kicker: 'New hex',
    headline: 'Zones',
    body: 'Real boards are mostly copper: big areas of it, poured into zones, carry ground and power. You draw an outline and name a net; the editor fills it, keeps clear of every other net, and joins its own pads with little spokes.',
    tools: ['Zone (Z): draw an outline, pick its net', 'Zone properties (E), delete a zone'],
    knowledge: ['Copper pours and ground planes', 'Zone clearance', 'Islands and dead copper'],
  },
  success: 'One outline, and ground reaches everywhere it is needed. A pour also keeps the etching bath from dissolving most of the board’s copper, so board houses like them too.',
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
  title: 'Ground plane',
  brief: 'Make the bottom layer (B.Cu) a ground plane: one GND zone over the whole board. J1’s − pin is a through-hole pad and reaches it by itself; the SMD LED’s cathode is on the top only: give it a short track to a via (V while routing) that drops into the plane.',
  success: 'A real ground plane: the whole bottom is ground, and every part is one via away from it.',
  board: { w: 20, h: 12 },
  footprints: SMD_PARTS(),
  start: { tracks: SMD_TRACKS() },
  netlist: LED_NETS,
  tools: BELOW_TOOLS,
  goals: [{ id: 'plane', label: `A GND zone on the bottom (${LAYER_NAMES.B})`, met: (ctx) => poured(ctx, 'GND', 'B') }, POUR_GND, ROUTED, CLEAN],
  knowledge: [PLANE_CARD, THT_SMD_CARD, LAYERS_CARD],
  hint(ctx) {
    if (poured(ctx, 'GND', 'F') && !poured(ctx, 'GND', 'B')) return { level: 'info', text: 'That pour is on the top. The plane goes on the bottom: select the zone, press E and set the layer to B.Cu (or switch layers with L before drawing).' };
    if (poured(ctx, 'GND', 'B') && ctx.report.unrouted.some((l) => l.net === 'GND'))
      return { level: 'info', text: 'D1’s cathode is an SMD pad: the bottom pour cannot touch it. Route (X) from D1 pad 1 a little way, press V: the via lands in the plane and joins it.' };
    return zoneHint(ctx, BELOW_TOOLS);
  },
};

export const ZON_SLOT: PcbChallengeDef = {
  id: 'zon-slot',
  title: 'Don’t cut the plane',
  brief: 'The bottom GND plane is there, but the LED track runs across it on the bottom from top to bottom and cuts it in two: J1’s − and the LED’s cathode end up on different halves. Move the LED track to the top and let the plane heal.',
  success: 'One plane again. A track across the plane is a wall: currents must go the long way round, or cannot get round at all.',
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
      return { level: 'info', text: 'The blue LED track splits the plane: select it (switch to B.Cu with L if the top is in the way), Delete, then route R1 pad 2 → D1 pad 2 on the top (F.Cu).' };
    return zoneHint(ctx, BELOW_TOOLS);
  },
};

// Thermal Relief (ZON-1)

const THERMAL_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, zones: true, thermal: true };

export const THR_SOLID: PcbChallengeDef = {
  id: 'thr-solid',
  title: 'Easy to solder',
  brief: 'This GND pour joins its pads solidly: the pour round J1’s − pin and the LED’s cathode would drink the iron’s heat. Select the zone, open its properties (E) and give the pads thermal reliefs.',
  success: 'Spokes instead of solid copper: the joint heats up in a second and the solder flows. The current hardly notices.',
  board: { w: 30, h: 20 },
  footprints: FIRST_PARTS(),
  start: { tracks: FIRST_TRACKS(), zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 29.365, 19.365, 'solid')] },
  netlist: LED_NETS,
  tools: THERMAL_TOOLS,
  goals: [{ id: 'thermal', label: 'GND pads joined by thermal reliefs', met: (ctx) => (ctx.board.zones ?? []).some((z) => z.net === 'GND') && (ctx.board.zones ?? []).every((z) => z.net !== 'GND' || z.connect === 'thermal') }, POUR_GND, ROUTED, CLEAN],
  knowledge: [THERMAL_CARD, SPOKES_CARD, POUR_CARD],
  hint(ctx) {
    if ((ctx.board.zones ?? []).some((z) => z.net === 'GND' && z.connect === 'solid')) return { level: 'info', text: 'Tap the pour away from any track to select the zone, then Properties (E): Pad connections → Thermal reliefs.' };
    return zoneHint(ctx, THERMAL_TOOLS);
  },
};

export const THR_STARVED: PcbChallengeDef = {
  id: 'thr-starved',
  title: 'Starved thermal',
  brief: 'The LED’s cathode joins the GND pour by a single spoke: +9V runs down its right side, the LED track down its left, its own anode sits below. DRC calls that a starved thermal. Reroute one of the two tracks away from the pad so at least two spokes reach the pour.',
  success: 'Two spokes or more: the joint is still easy to solder, and the pad no longer hangs on one thin neck of copper.',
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
    { id: 'spokes', label: 'Every GND pad held by at least two spokes', met: (ctx) => ctx.report.conn.thermals.length > 0 && ctx.report.conn.thermals.every((th) => th.spokes >= 2) },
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
  title: 'Dead copper',
  brief: 'GND is poured on both layers. Under R1 the top pour is ringed by + and the LED track: that island joins nothing, so it was removed (dead copper). Bring it back with a stitching via: Via (V), tap inside the empty patch under R1.',
  success: 'The island is ground again, joined through the via to the plane below. A board with no dead copper is quieter, and etches more evenly too.',
  board: { w: 30, h: 16 },
  footprints: [fp('J1', 'BAT_2P', '9 V', 26.67, 6.35), fp('R1', 'R_THT', '470 Ω', 15.24, 6.35), fp('D1', 'LED_THT', 'red', 6.35, 11.43)],
  start: {
    tracks: [...run('p', 'F', [10.16, 6.35], [11.43, 5.08], [26.67, 5.08]), ...run('l', 'F', [20.32, 6.35], [19.05, 7.62], [8.89, 7.62], [7.62, 8.89], [7.62, 11.43])],
    zones: [rectZone('z1', 'F', 'GND', 0.635, 0.635, 29.365, 15.365), rectZone('z2', 'B', 'GND', 0.635, 0.635, 29.365, 15.365)],
  },
  netlist: LED_NETS,
  tools: STITCH_TOOLS,
  goals: [
    { id: 'island', label: 'The top pour under R1 is back', met: (ctx) => pourAt(ctx.report.conn.fills, 'F', { x: 12.7, y: 6.35 }) && pourAt(ctx.report.conn.fills, 'F', { x: 17.78, y: 6.35 }) },
    ROUTED,
    CLEAN,
  ],
  knowledge: [DEAD_CARD, STITCH_CARD, POUR_CARD],
  hint(ctx) {
    const base = pcbHint(ctx, STITCH_TOOLS);
    if (base.level === 'bad' || base.level === 'warn') return base;
    if (!pourAt(ctx.report.conn.fills, 'F', { x: 12.7, y: 6.35 })) return { level: 'info', text: 'Pick Via (V) and tap the middle of R1’s body, between its two pads: the via joins the bottom plane, and the top island with it.' };
    return base;
  },
};

export const STI_BOTH: PcbChallengeDef = {
  id: 'sti-both',
  title: 'Both sides',
  brief: 'Pour GND on both layers, top and bottom, over the whole board, and stitch the two pours together with at least three vias (V, tap in free spots of the pour).',
  success: 'Two pours sewn into one ground. That is how most two-layer boards are finished: tracks on top, ground everywhere else, vias all over.',
  board: { w: 20, h: 12 },
  footprints: SMD_PARTS(),
  start: { tracks: SMD_TRACKS() },
  netlist: LED_NETS,
  tools: STITCH_TOOLS,
  goals: [
    { id: 'both', label: 'GND poured on both layers', met: (ctx) => poured(ctx, 'GND', 'F') && poured(ctx, 'GND', 'B') },
    { id: 'stitched', label: 'At least three vias stitch the two pours', met: (ctx) => stitchingVias(ctx, 'GND') >= 3 },
    POUR_GND,
    CLEAN,
  ],
  knowledge: [STITCH_CARD, PLANE_CARD, DEAD_CARD],
  hint(ctx) {
    if (poured(ctx, 'GND', 'F') !== poured(ctx, 'GND', 'B')) return { level: 'info', text: `Now the other layer: switch to ${poured(ctx, 'GND', 'F') ? 'B.Cu' : 'F.Cu'} (L) and draw a second GND zone over the board.` };
    const n = stitchingVias(ctx, 'GND');
    if (poured(ctx, 'GND', 'F') && n < 3) return { level: 'info', text: `${n} stitching via${n === 1 ? '' : 's'} so far. Pick Via (V) and tap free spots of the pour, away from the + and LED tracks.` };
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
    const what = w === null ? `${p.from} and ${p.to} are not joined by wide copper` : `a ${w} mm track on ${p.net} is too thin for ${amps} A`;
    const how = tellWidth ? `IPC-2221 wants at least ${need.toFixed(2)} mm: ` : 'Work out the width it needs (the IPC-2221 card, and the calculator), then ';
    return { level: 'info', text: `Between ${p.from} and ${p.to}, ${what}. ${how}select the track and press W until it is wide enough (Shift+W goes back), or pick the width (W) before routing.` };
  }
  return base;
}

const CURRENT_CARD: KnowledgeCard = {
  title: 'Wide tracks for big currents',
  wiki: 'Ampacity',
  html: '<p>A track is a very thin, flat wire: 35 µm of copper (“1 oz”) on most boards. The more current it carries, the more it warms up, and a thin one carrying amps can glow, lift off the board or burn through.</p><p>So power tracks are <b>wide</b> and signal tracks stay thin: an LED’s 10 mA is happy on 0.25 mm; a motor’s amps need a millimetre or so.</p>',
};
const WIDTH_TOOL_CARD: KnowledgeCard = {
  title: 'Choosing a track width',
  wiki: 'Printed_circuit_board',
  html: '<p>KiCad keeps a list of <b>pre-defined track widths</b>; <b>W</b> steps to the next one, <b>Shift+W</b> back. Pick the width before routing, and every new track takes it.</p><p>Already routed? Select the track and press <b>W</b>: its whole run from pad to pad gets wider. The status bar shows the width, and the current a net carries while you route it.</p>',
};
const IPC_CARD: KnowledgeCard = {
  title: 'How wide: IPC-2221',
  wiki: 'IPC_(electronics)',
  html: '<p>The standard IPC-2221 gives the current a track carries for a given warming ΔT (°C):</p><p><b>I = 0.048 · ΔT<sup>0.44</sup> · A<sup>0.725</sup></b></p><p>with A the cross-section in square mils (1 mil = 0.0254 mm). Turned round for ΔT = 10 °C: <b>A = (I / 0.1322)<sup>1.379</sup></b>; 1 oz copper is 1.378 mil thick, so <b>width = A / 1.378</b> mil.</p><p>For example 0.5 A needs about 0.12 mm, 2 A about 0.78 mm. Tracks on inner layers cool worse and need about twice as much.</p>',
};
const RETURN_CARD: KnowledgeCard = {
  title: 'The current comes back',
  wiki: 'Ground_(electricity)',
  html: '<p>Every amp that goes out on + comes back on ground. The return path carries exactly the same current, so it needs the same width (or a pour, which is wide anyway).</p><p>A thick + track with a thin ground track is as weak as the thin one.</p>',
};
const NETLIST_CARD: KnowledgeCard = {
  title: 'From the schematic',
  wiki: 'Netlist',
  html: '<p>KiCad reads the schematic as a <b>netlist</b>: every part with its <b>footprint</b>, and every net with the pads on it. The footprints arrive in a heap beside the board, joined by the ratsnest; the layout starts there.</p><p>Place the connectors at the edge first, then the parts that carry the big currents, then the rest, close to what they connect to.</p>',
};
const TO220_CARD: KnowledgeCard = {
  title: 'A power MOSFET in TO-220',
  wiki: 'TO-220',
  html: '<p>The <b>TO-220</b> package stands upright on three legs with a metal tab for a heatsink. For an N-channel MOSFET they are <b>G</b>ate, <b>D</b>rain, <b>S</b>ource (pads 1, 2, 3).</p><p>Here it switches the fan on its low side: the fan sits between +12 V and the drain; the source goes to ground. The gate gets a resistor in series, and a 10 kΩ to ground keeps the fan off when nothing drives it.</p>',
};
const FAN_FLYBACK_CARD: KnowledgeCard = {
  title: 'The diode across the fan',
  wiki: 'Flyback_diode',
  html: '<p>A fan’s motor is a coil: switched off, it kicks back. The diode across it (cathode to +12 V) catches the kick, as on the relay in Diodes.</p><p>It carries the current only for a moment, so its tracks may stay thin; the fan’s own path, + to fan to drain, source to ground, needs the width.</p>',
};
const DECOUPLING_CARD: KnowledgeCard = {
  title: 'Decoupling capacitors',
  wiki: 'Decoupling_capacitor',
  html: '<p>Every chip gets a small ceramic capacitor (100 nF) between its supply pin and ground, <b>as close to the pins as it will go</b>. When the chip switches, it gulps current in nanoseconds; the capacitor delivers it on the spot, so the supply line does not dip and ring.</p><p>Far away, the tracks to it act as coils, and it helps hardly at all.</p>',
};
const DIP_CARD: KnowledgeCard = {
  title: 'Counting the pins of a chip',
  wiki: 'Dual_in-line_package',
  html: '<p>A <b>DIP</b> chip has two rows of legs, 2.54 mm apart, the rows 7.62 mm apart. Pin 1 is next to the notch (the square pad); the count runs down one side and back up the other, so on an 8-pin chip pin 8 is opposite pin 1.</p><p>On the 555: 1 GND, 2 trigger, 3 output, 4 reset, 5 control, 6 threshold, 7 discharge, 8 +V.</p>',
};

const LAY_TOOLS: PcbTools = { layers: ['F'], vias: false, move: false, widths: true };
const MOTOR_PATHS: PowerPath[] = [
  { net: '+12V', from: 'J1.1', to: 'J2.1' },
  { net: 'GND', from: 'J2.2', to: 'J1.2' },
];

export const LAY_WIDE: PcbChallengeDef = {
  id: 'lay-wide',
  title: 'Wide for the current',
  brief: 'A 12 V motor on J2 draws 2 A; a green LED on R1 and D1 shows the power is on. The motor’s current flows from J1 + to J2 and back from J2 to J1 −: route those two paths wide enough for 2 A, and the LED thin.',
  intro: {
    kicker: 'New hex',
    headline: 'PCB Layout',
    body: 'So far every track was 0.25 mm: plenty for LEDs. A motor, a heater or a fan draws amps, and a thin track would cook. Now you choose how wide each track is, then lay out whole circuits from their netlist.',
    tools: ['Track width (W, Shift+W): pick it before routing, or widen a routed track', 'Screw terminals, power MOSFETs, chips'],
    knowledge: ['How wide a track must be for its current (IPC-2221)', 'Placement from the netlist', 'Decoupling capacitors'],
  },
  success: 'The motor’s 2 A has its own wide road, and the LED’s 10 mA its thin path. Thin where it may be, wide where it must be: that is most of a power layout.',
  board: { w: 40, h: 25 },
  footprints: [
    fp('J1', 'TERM_2P', '12 V in', 5.08, 12.7, 90),
    fp('J2', 'TERM_2P', 'motor', 34.29, 12.7, 90),
    fp('R1', 'R_THT', '1 kΩ', 19.05, 10.16, 90),
    fp('D1', 'LED_THT', 'green', 19.05, 20.32, 270),
  ],
  netlist: { '+12V': ['J1.1', 'J2.1', 'R1.1'], LED: ['R1.2', 'D1.2'], GND: ['J2.2', 'J1.2', 'D1.1'] },
  currents: { '+12V': 2, GND: 2, LED: 0.01 },
  tools: LAY_TOOLS,
  goals: [widePaths('wide', 'The motor’s path (+12V and GND, J1 to J2) at least 0.8 mm wide: 2 A', MOTOR_PATHS, 2), ROUTED, CLEAN],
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
  title: 'Fan driver',
  brief: 'A board that switches a 12 V, 1 A fan from a 5 V control signal: power in on J1, the fan on J2, the signal on J3, the MOSFET Q1, gate resistor R1, pull-down R2 and the 1N4001 across the fan. The parts arrive from the schematic beside the board: place them, work out how wide the fan’s 1 A path must be, and route. Both layers are yours.',
  success: 'A real little power board: connectors at the edge, the fan’s current on short wide tracks, the control signals thin. Bolt the MOSFET to a heatsink and it would run for years.',
  board: { w: 40, h: 30 },
  footprints: [
    fp('J1', 'TERM_2P', '12 V in', -8.89, 3.81),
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
  goals: [PLACED, widePaths('wide', 'The fan’s 1 A path (J1 + → fan → Q1 drain, Q1 source → J1 −) wide enough by IPC-2221', FAN_PATHS, 1), ROUTED, CLEAN],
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
  title: 'A finer grid',
  wiki: 'Printed_circuit_board',
  html: '<p>Parts and tracks snap to the <b>grid</b>. 1.27 mm (50 mil) suits through-hole parts, whose legs are 2.54 mm apart; but it moves a part in big steps, and the gap you want may lie between two of them.</p><p><b>N</b> steps to a finer grid (0.635, 0.254, 0.127 mm), <b>Shift+N</b> back. Fine-tune with it, then go back to the coarse grid for routing, so tracks stay tidy.</p>',
};

const BLINK_TOOLS: PcbTools = { layers: ['F', 'B'], vias: true, move: true, zones: true, widths: true, grids: true };

export const LAY_BLINK: PcbChallengeDef = {
  id: 'lay-blink',
  title: 'Blinker board',
  brief: 'The NE555 blinker from the 555 Timer hex, as a board of its own: the chip U1, timing parts R1, R2 and C1, the LED on R3 and D1, a 9 V battery on J1, and C2, the 100 nF decoupling capacitor. Lay it out from scratch; C2 goes right by the chip, as close as the courtyards allow: its +9V pad within 3.5 mm of a +9V pin (8, or 4 which is tied to it), its GND pad within 3.5 mm of pin 1. Zoom in: every pad shows its pin and net. The grid (N) is yours to change now.',
  success: 'A whole schematic turned into a board by you: placed, decoupled and routed clean. Order it, solder it, and it blinks.',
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
  goals: [PLACED, { id: 'decoupled', label: `C2 hugs U1: +9V pad within ${DECOUPLE_MM} mm of pin 8 or 4, GND pad within ${DECOUPLE_MM} mm of pin 1`, met: decoupled }, ROUTED, CLEAN],
  knowledge: [DECOUPLING_CARD, GRID_CARD, DIP_CARD, NETLIST_CARD],
  hint(ctx) {
    const base = pcbHint(ctx, BLINK_TOOLS);
    if (base.level === 'bad' || base.level === 'warn') return base;
    // As soon as U1 and C2 are on the board, say how close C2 is.
    const placed = (ref: string): boolean => !ctx.report.errors.some((e) => e.kind === 'edge' && e.text === `${ref} is not on the board`);
    if (placed('U1') && placed('C2') && !decoupled(ctx)) {
      const g = decouplingGaps(ctx);
      const where = `C2’s +9V pad is ${g.vcc.toFixed(2)} mm from U1 pin ${g.vccPin}, its GND pad ${g.gnd.toFixed(2)} mm from pin 1 (${DECOUPLE_MM} mm at most)`;
      if (g.vcc > 6 || g.gnd > 6)
        return { level: 'info', text: `${where}. Put C2 right beside U1’s pin 1, the square pad: along the notch end (pins 1 and 8) or down the side (pins 1 and 4), turned (R) so its +9V pad faces the +9V pin.` };
      return { level: 'info', text: `${where}. Nearly: on the 1.27 mm grid the courtyards stop it just short. Press N for a finer grid (or the Grid button) and slide C2 in until its courtyard touches U1’s.` };
    }
    return base;
  },
};

export const PCB_CHALLENGES: Record<string, PcbChallengeDef> = Object.fromEntries([FLN_FIRST, FLN_PLACE, FLN_SMD, FLN_SIDES, ZON_POUR, ZON_BELOW, ZON_SLOT, THR_SOLID, THR_STARVED, STI_ISLAND, STI_BOTH, LAY_WIDE, LAY_FAN, LAY_BLINK].map((d) => [d.id, d]));
