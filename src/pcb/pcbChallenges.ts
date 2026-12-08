import type { Hint, KnowledgeCard } from '../challenge/challenges';
import { courtyard, drc, LAYER_NAMES, netsOfItem, type Board, type DrcReport, type Footprint, type Layer, type Netlist } from './model';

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
  netlist: Netlist;
  tools: PcbTools;
  goals: PcbGoal[];
  knowledge: KnowledgeCard[];
  hint(ctx: PcbCtx): Hint;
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
function pcbHint(ctx: PcbCtx, tools: PcbTools): Hint {
  const { report } = ctx;
  if (tools.move && !onBoard(ctx)) {
    const off = ctx.board.footprints.filter((f) => report.errors.some((e) => e.kind === 'edge' && e.text.startsWith(f.ref))).map((f) => f.ref);
    return { level: 'info', text: `Place the parts first: drag ${off.join(', ')} onto the board (inside the light outline). R turns the part you are holding or have selected. Keep the ratsnest lines short and uncrossed.` };
  }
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

export const PCB_CHALLENGES: Record<string, PcbChallengeDef> = Object.fromEntries([FLN_FIRST, FLN_PLACE, FLN_SMD, FLN_SIDES].map((d) => [d.id, d]));
