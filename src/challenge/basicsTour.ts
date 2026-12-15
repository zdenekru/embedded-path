import { BOARD, COLS, ROW_Y, holeId, holePos, parseHole, type HoleId, type Point } from '../circuit/breadboard';
import { findFreeSpot, legsValid, occupiedHoles } from '../circuit/rules';
import type { Circuit, Part, PartKind } from '../circuit/types';
import { t } from '../i18n';
import type { BreadboardView } from '../views/breadboardView';
import type { ScreenPoint, TourStep } from './tour';

/**
 * The First Light tour: every part of the bench screen, and the hands-on moves (put a part on the
 * board, move it, draw a wire, move a wire's end), each shown by a hand before the player does it.
 */

export interface BasicsTourCtx {
  circuit(): Circuit;
  bb(): BreadboardView;
  topbar: HTMLElement;
  brief: HTMLElement;
  knowledge: HTMLElement;
  goals: HTMLElement;
  toolbox(): HTMLElement;
  /** The parts bin's button for this kind (and value). */
  toolButton(kind: PartKind, ohms?: number): HTMLElement | null;
  stage: HTMLElement;
  selectionBar: HTMLElement;
  zoom: HTMLElement;
  hint: HTMLElement;
  schPanel: HTMLElement;
  reset: HTMLElement;
  /** Narrow screens show one panel at a time. */
  showView(v: 'bb' | 'sch'): void;
  select(id: string | null): void;
}

/** The value the hand picks from the bin: safe, and the knowledge card's own example. */
const DEMO_OHMS = 1000;

export function basicsTour(ctx: BasicsTourCtx): TourStep[] {
  const parts = (kind: PartKind): Part[] => ctx.circuit().parts.filter((p) => p.kind === kind);
  const centre = (p: Part): Point => {
    const a = holePos(p.legs[0]);
    const b = holePos(p.legs[1]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const onScreen = (p: Point | null): ScreenPoint | null => (p ? ctx.bb().clientPoint(p) : null);
  const middleOf = (el: Element | null): ScreenPoint | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  };
  /** From a bin button to where the part would land on the board. */
  const fromBin = (kind: PartKind, ohms?: number) => (): { from: ScreenPoint; to: ScreenPoint } | null => {
    const from = middleOf(ctx.toolButton(kind, ohms));
    const legs = findFreeSpot(ctx.circuit(), kind);
    const to = legs ? onScreen(mid(holePos(legs[0]), holePos(legs[1]))) : null;
    return from && to ? { from, to } : null;
  };
  /** Bring the bin's button into view (the bin scrolls on short screens). */
  const showTool = (kind: PartKind, ohms?: number) => (): void => {
    ctx.showView('bb');
    ctx.toolButton(kind, ohms)?.scrollIntoView({ block: 'nearest' });
  };

  // What the board looked like when an action step opened, to tell when the player has done it.
  let moving: { id: string; legs: string } | null = null;
  let wiresBefore = 0;
  let wireEnd: { id: string; legs: string } | null = null;

  const steps: TourStep[] = [
    {
      title: t('Welcome to the bench', 'Vítej u pracovního stolu'),
      text: t(
        'This is where you build circuits. The tour shows you every part of the screen, then you try the moves yourself: putting parts on the board, moving them, and drawing wires.<br><br>It takes about two minutes. <b>End tour</b> stops it at any time; the <b>Tour</b> button at the top brings it back.',
        'Tady stavíš obvody. Prohlídka ti ukáže každou část obrazovky a pak si sám zkusíš, jak se pracuje: pokládat součástky na desku, posouvat je a kreslit dráty.<br><br>Zabere asi dvě minuty. Tlačítkem <b>Ukončit</b> ji kdykoli zastavíš, tlačítko <b>Prohlídka</b> nahoře ji spustí znovu.',
      ),
    },
    {
      title: t('Top bar', 'Horní lišta'),
      text: t(
        'Where you are: the hex and the challenge. On the right: <b>Map</b> takes you back to the map of hexes, the calculator helps with Ohm’s law, and the last buttons switch sound, night mode and full screen.',
        'Kde právě jsi: hex a výzva. Vpravo: <b>Mapa</b> tě vrátí na mapu hexů, kalkulačka pomůže s Ohmovým zákonem a poslední tlačítka přepínají zvuk, noční režim a celou obrazovku.',
      ),
      target: () => ctx.topbar,
    },
    {
      title: t('Your task', 'Tvůj úkol'),
      text: t('What this challenge asks of you. Read it first: it often holds the numbers you need.', 'Co po tobě tahle výzva chce. Přečti si to jako první: často tu jsou čísla, která budeš potřebovat.'),
      target: () => ctx.brief,
    },
    {
      title: t('Lessons', 'Lekce'),
      text: t('Short cards with what you need to know for this challenge. Use the arrows to page through them; the link opens Wikipedia for more.', 'Krátké karty s tím, co k této výzvě potřebuješ vědět. Šipkami mezi nimi listuješ, odkaz otevře Wikipedii, pokud chceš víc.'),
      target: () => ctx.knowledge,
    },
    {
      title: t('Goals', 'Cíle'),
      text: t('Each goal ticks itself off as soon as your circuit meets it. When all are ticked, the challenge is done.', 'Každý cíl se sám odškrtne, jakmile ho tvůj obvod splní. Když jsou odškrtnuté všechny, výzva je hotová.'),
      target: () => ctx.goals,
    },
    {
      title: t('The breadboard', 'Nepájivé pole'),
      text: t(
        'You build on this board without solder: push a leg into a hole and it is connected. Under each column of five holes, <b>a–e</b>, runs one metal strip, and another under <b>f–j</b>. The long rails along the edges are strips too.<br><br>Hover over a hole, or tap it, to see everything it is connected to.',
        'Na této desce stavíš bez pájení: zastrčíš nožičku do otvoru a je připojená. Pod každým sloupcem pěti otvorů <b>a–e</b> vede jeden kovový pruh a pod <b>f–j</b> další. Dlouhé lišty podél okrajů jsou taky pruhy.<br><br>Najeď myší na otvor nebo na něj klepni a uvidíš všechno, s čím je propojený.',
      ),
      enter: () => ctx.showView('bb'),
      target: () => ctx.stage,
    },
    {
      title: t('The battery', 'Baterie'),
      text: t(
        'The 9 V battery is already plugged into the bottom rails: <b>+</b> into the red one, <b>−</b> into the blue one. Every hole of a rail carries the same voltage, so any of them is the battery’s + or −.',
        'Baterie 9 V už je zapojená do spodních lišt: <b>+</b> do červené, <b>−</b> do modré. Každý otvor lišty má stejné napětí, takže kterýkoli z nich je + nebo − baterie.',
      ),
      target: () => ctx.bb().clientRect({ x: BOARD.x, y: ROW_Y.bn - 16, w: BOARD.w, h: 532 - ROW_Y.bn + 22 }),
    },
    {
      title: t('Parts bin', 'Zásobník součástek'),
      text: t('Every part this challenge gives you. You take them from here and put them on the breadboard.', 'Všechny součástky, které ti tahle výzva dává. Odsud je bereš a pokládáš na nepájivé pole.'),
      enter: () => ctx.showView('bb'),
      target: () => ctx.toolbox(),
    },
    {
      title: t('Put a part on the board', 'Polož součástku na desku'),
      text: t(
        'Press on a resistor in the bin, hold, and <b>drag it onto the breadboard</b>. Let go when its legs light up green over free holes. Try the 1 kΩ, as the hand does.<br><br>On touch, a single tap drops the part in a free spot.',
        '<b>Přetáhni rezistor</b> ze zásobníku na nepájivé pole: stiskni ho, drž a táhni. Pusť ho, až se jeho nožičky nad volnými otvory rozsvítí zeleně. Zkus 1 kΩ, jako to dělá ruka.<br><br>Na dotykové obrazovce stačí klepnout a součástka se položí na volné místo.',
      ),
      enter: showTool('resistor', DEMO_OHMS),
      // The bin and the board both lit: the part travels from one to the other.
      target: () => ctx.toolbox().parentElement,
      demo: fromBin('resistor', DEMO_OHMS),
      done: () => parts('resistor').length > 0,
    },
    {
      title: t('Move it', 'Přesuň ji'),
      text: t(
        'Grab the resistor by its <b>body</b> and drag it to other holes. The whole part moves; while you drag, the <b>R</b> key turns it.',
        'Chyť rezistor za <b>tělo</b> a přetáhni ho do jiných otvorů. Posune se celá součástka; během tažení ji klávesa <b>R</b> otočí.',
      ),
      enter: () => {
        const r = parts('resistor')[0];
        moving = r ? { id: r.id, legs: r.legs.join() } : null;
      },
      target: () => ctx.stage,
      demo: () => {
        const r = moving && ctx.circuit().parts.find((p) => p.id === moving!.id);
        if (!r) return null;
        const to = shifted(ctx.circuit(), r, [4, -4, 6, -6, 8]);
        const from = onScreen(centre(r));
        const dest = to ? onScreen(mid(holePos(to[0]), holePos(to[1]))) : null;
        return from && dest ? { from, to: dest } : null;
      },
      done: () => {
        const r = moving && ctx.circuit().parts.find((p) => p.id === moving!.id);
        // Moved, or taken off and put back some other way: either way the player has got it.
        return !r || r.legs.join() !== moving!.legs;
      },
    },
    {
      title: t('Selected part', 'Vybraná součástka'),
      text: t(
        'Click or tap a part to select it. Its name shows up here, with buttons for what it can do: <b>Rotate</b> turns it 90°, <b>Remove</b> takes it off the board (or press <b>Delete</b>). Click empty space, or press <b>Esc</b>, to let go of it.',
        'Kliknutím nebo klepnutím součástku vybereš. Tady se objeví její název a tlačítka pro to, co umí: <b>Otočit</b> ji pootočí o 90°, <b>Odstranit</b> ji sundá z desky (nebo stiskni <b>Delete</b>). Kliknutím do prázdna nebo klávesou <b>Esc</b> výběr zrušíš.',
      ),
      enter: () => {
        const r = parts('resistor')[0];
        if (r) ctx.select(r.id);
      },
      target: () => (ctx.selectionBar.childElementCount ? ctx.selectionBar : null),
    },
    {
      title: t('Now the LED', 'Teď LED'),
      text: t('Drag the <b>red LED</b> from the bin onto the board, the same way.', 'Stejným způsobem přetáhni ze zásobníku na desku <b>červenou LED</b>.'),
      enter: showTool('led'),
      // The bin and the board both lit: the part travels from one to the other.
      target: () => ctx.toolbox().parentElement,
      demo: fromBin('led'),
      done: () => parts('led').length > 0,
    },
    {
      title: t('LEDs have a direction', 'LED má směr'),
      text: t(
        'Current goes through an LED only one way: in at the <b>+ leg</b> (the anode, marked + on the board), out at the other. Put in backwards, it stays dark. Select it and press <b>Flip</b> (or the <b>F</b> key) to turn it around.',
        'LED pouští proud jen jedním směrem: dovnitř <b>nožičkou +</b> (anoda, na desce označená +), ven tou druhou. Zapojená obráceně zůstane tmavá. Vyber ji a stiskni <b>Otočit</b> (nebo klávesu <b>F</b>) a obrátí se.',
      ),
      enter: () => {
        const d = parts('led')[0];
        if (d) ctx.select(d.id);
      },
      target: () => (ctx.selectionBar.childElementCount ? ctx.selectionBar : null),
    },
    {
      title: t('Draw a wire', 'Natáhni drát'),
      text: t(
        'Wires connect holes that are not on the same strip. Press in a <b>free hole</b> and drag to another one: a wire follows. Here the hand runs one from the battery’s <b>+ rail</b> up to the resistor’s strip.',
        'Dráty propojují otvory, které nejsou na stejném pruhu. Stiskni ve <b>volném otvoru</b> a táhni do jiného: natáhne se drát. Ruka tady vede drát z <b>lišty +</b> baterie nahoru k pruhu rezistoru.',
      ),
      enter: () => {
        ctx.showView('bb');
        ctx.select(null);
        wiresBefore = parts('wire').length;
      },
      target: () => ctx.stage,
      demo: () => {
        const [from, to] = wireDemo(ctx.circuit());
        const a = onScreen(holePos(from));
        const b = onScreen(holePos(to));
        return a && b ? { from: a, to: b } : null;
      },
      done: () => parts('wire').length > wiresBefore,
    },
    {
      title: t('Move a wire’s end', 'Přesuň konec drátu'),
      text: t(
        'Each end of a wire, and each leg of a part, can be dragged on its own to another hole. Grab the <b>end of your wire</b> and move it one hole over.',
        'Každý konec drátu i každou nožičku součástky můžeš přetáhnout zvlášť do jiného otvoru. Chyť <b>konec svého drátu</b> a posuň ho o otvor vedle.',
      ),
      enter: () => {
        const w = parts('wire').at(-1);
        wireEnd = w ? { id: w.id, legs: w.legs.join() } : null;
      },
      target: () => ctx.stage,
      demo: () => {
        const w = wireEnd && ctx.circuit().parts.find((p) => p.id === wireEnd!.id);
        if (!w) return null;
        const to = nextFree(ctx.circuit(), w.legs[0]);
        const a = onScreen(holePos(w.legs[0]));
        const b = to ? onScreen(holePos(to)) : null;
        return a && b ? { from: a, to: b } : null;
      },
      done: () => {
        const w = wireEnd && ctx.circuit().parts.find((p) => p.id === wireEnd!.id);
        return !wireEnd || !w || w.legs.join() !== wireEnd.legs;
      },
    },
    {
      title: t('Zoom and look around', 'Přibližování a posun'),
      text: t(
        '<b>+</b> and <b>−</b> zoom, <b>⤢</b> shows the whole board again. With a mouse, the wheel zooms and dragging empty space moves the view. On touch, pinch to zoom and drag with two fingers.',
        '<b>+</b> a <b>−</b> přibližují a oddalují, <b>⤢</b> zase ukáže celou desku. S myší přibližuje kolečko a tažením prázdného místa posouváš pohled. Na dotykové obrazovce přibližuješ sevřením dvou prstů a posouváš dvěma prsty.',
      ),
      target: () => ctx.zoom,
    },
    {
      title: t('Hints', 'Nápovědy'),
      text: t('This line watches your circuit as you build. When something is wrong, missing or backwards, it tells you here.', 'Tenhle řádek sleduje tvůj obvod, zatímco stavíš. Když je něco špatně, chybí nebo je obráceně, řekne ti to tady.'),
      target: () => ctx.hint,
    },
    {
      title: t('The schematic', 'Schéma'),
      text: t(
        'The same circuit, drawn as an electrician would. It follows every change on the board, with the voltage of each wire and the current through each part. You can drag the symbols to tidy it up; that never changes the circuit itself.',
        'Stejný obvod, nakreslený tak, jak by ho nakreslil elektrotechnik. Sleduje každou změnu na desce a ukazuje napětí na každém vodiči a proud každou součástkou. Symboly můžeš posouvat, aby bylo schéma přehlednější; na samotném obvodu to nic nezmění.',
      ),
      enter: () => ctx.showView('sch'),
      target: () => ctx.schPanel,
    },
    {
      title: t('Start over', 'Začít znovu'),
      text: t('<b>Clear</b> takes every part and wire off the board, if you want a fresh start. The battery stays.', '<b>Vyčistit</b> sundá z desky všechny součástky a dráty, když chceš začít od nuly. Baterie zůstane.'),
      enter: () => ctx.showView('bb'),
      target: () => ctx.reset,
    },
    {
      title: t('Your turn', 'Teď ty'),
      text: t(
        'Now light the LED. Close the loop: <b>+ rail → resistor → LED (+ leg first) → − rail</b>. Pick a resistor that keeps the LED under 20 mA; the lesson cards show how to work it out.',
        'Teď rozsviť LED. Uzavři smyčku: <b>lišta + → rezistor → LED (nožičkou + napřed) → lišta −</b>. Vyber rezistor, se kterým poteče LED méně než 20 mA; v kartách lekcí je, jak to spočítat.',
      ),
    },
  ];
  return steps;
}

function mid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The part's legs moved this many columns over, the first that fits. */
function shifted(circuit: Circuit, part: Part, by: number[]): [HoleId, HoleId] | null {
  const others = { ...circuit, parts: circuit.parts.filter((p) => p.id !== part.id) };
  for (const d of by) {
    const legs = part.legs.map((h) => {
      const p = parseHole(h);
      return p ? holeId(p.row, p.col + d) : null;
    });
    if (legs[0] && legs[1] && legsValid(others, part.kind, [legs[0], legs[1]])) return [legs[0], legs[1]];
  }
  return null;
}

/** A wire for the hand to draw: from the + rail up into the resistor's strip (or just across the board). */
function wireDemo(circuit: Circuit): [HoleId, HoleId] {
  const taken = occupiedHoles(circuit);
  const r = circuit.parts.find((p) => p.kind === 'resistor');
  const leg = r ? parseHole(r.legs[0]) : null;
  const col = leg?.col ?? 6;
  const strip = leg && 'abcde'.includes(leg.row) ? 'abcde' : 'fghij';
  // The free hole of that strip nearest the bottom rail.
  const rows = [...strip].reverse() as ('a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j')[];
  const to = rows.map((row) => holeId(row, col)).find((h) => !taken.has(h)) ?? holeId('j', col);
  const from = [col, col - 1, col + 1, col - 2, col + 2].filter((c) => c >= 1 && c <= COLS).map((c) => holeId('bp', c)).find((h) => !taken.has(h)) ?? holeId('bp', col);
  return [from, to];
}

/** A free hole next to this one, on the same row. */
function nextFree(circuit: Circuit, hole: HoleId): HoleId | null {
  const p = parseHole(hole);
  if (!p) return null;
  const taken = occupiedHoles(circuit);
  for (const d of [1, -1, 2, -2]) {
    const col = p.col + d;
    const h = holeId(p.row, col);
    if (col >= 1 && col <= COLS && !taken.has(h)) return h;
  }
  return null;
}
