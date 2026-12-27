import type { Screen } from '../challenge/challengeScreen';
import { PCB_CHALLENGES } from '../pcb/pcbChallenges';
import { AIR_CHALLENGES } from '../air/airChallenges';
import { CAB_CHALLENGES } from '../cabinet/cabChallenges';
import { CHALLENGES } from '../challenge/challenges';
import { QUIZ_BANKS } from '../quiz/banks';
import { DEV_MODE, devViewAll, setDevViewAll } from '../devMode';
import { store } from '../state/store';
import { iconButton, topbar } from '../ui/chrome';
import { communityLinks } from '../ui/community';
import { clear, fragment, h, s } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { PanZoom } from '../views/panzoom';
import { encounteredChallenges } from '../challenge/sandbox';
import { PCB_MAKER_GATE } from '../pcb/pcbMaker';
import { cabinetSandboxBin } from '../cabinet/sandbox';
import { addLine, anchorCenter, layoutProblems, lineKey, problemsIfMoved, type LayoutProblems, discardEdits, editing, finishEditing, hasChanges, lineProblem, moveMain, moveOffshoot, removeLine, restoreDraft, saveDraft, snapMain, snapOffshoot, startEditing } from './mapEdit';
import { csPlural, t } from '../i18n';
import { HEXES, HEX_SIZE, REALMS, cellCenter, challengeCode, realmCenter, realmOf, realmRadius, type RealmDef, completion, diamondPoints, hasContent, isCrowned, playableChildren, hexCenter, hexPoints, hexRadius, hexStatus, nextChallenge, type HexDef, type HexStatus } from './hexes';

export interface MapNav {
  toMenu(): void;
  play(hexId: string, challengeId: string): void;
  /** Open a test diamond. */
  quiz(hexId: string): void;
  /** Open the sandbox. */
  sandbox(): void;
  /** Open the PCB Maker (once First Lines is mastered). */
  pcbMaker(): void;
  /** Open the Cabinet sandbox. */
  cabinet(): void;
  /** Rebuild the map, e.g. after a dev-mode shortcut changed progress. */
  refresh(justMastered?: string, focusHex?: string): void;
}

/**
 * The progress map: a circuit board of hexes, revealed as the player masters them.
 * Tap a hex to focus it; tap the focused hex again to play.
 */
export function mapScreen(nav: MapNav, justMastered?: string, focusHex?: string): Screen {
  const mastered = (id: string): boolean => store.isMastered(id);
  // Dev mode's map editor: drag hexes around, add and remove opening lines. It shows everything.
  const edit = DEV_MODE && editing();
  if (edit) {
    restoreDraft();
    justMastered = undefined;
  }
  const viewAll = devViewAll() || edit;
  const statusOf = (hex: HexDef): HexStatus => hexStatus(hex, mastered, viewAll);
  // Hexes that were not visible before the last mastery get a reveal animation.
  const before = (id: string): boolean => id !== justMastered && store.isMastered(id);
  const shown = (st: HexStatus): boolean => st === 'available' || st === 'soon' || st === 'locked';
  const fresh = new Set(justMastered ? HEXES.filter((x) => shown(statusOf(x)) && !shown(hexStatus(x, before, viewAll))).map((x) => x.id) : []);
  // Newly found "?" hexes pop up only after the named ones have appeared.
  const freshFog = new Set(
    justMastered ? HEXES.filter((x) => statusOf(x) === 'fog' && hexStatus(x, before, viewAll) === 'hidden').map((x) => x.id) : [],
  );

  let selected: HexDef | null =
    HEXES.find((x) => x.id === focusHex && statusOf(x) !== 'hidden') ??
    (edit ? null : (HEXES.find((x) => statusOf(x) === 'available') ?? HEXES[0]));

  // The hex the player last tapped: tapping it again plays. The panel's default selection does not count.
  let focused: string | null = focusHex ?? null;
  /** A world's title tapped: the panel describes the world instead of a hex. */
  let selectedRealm: RealmDef | null = null;
  /** Map editor: the next tapped hex becomes an opener of `hex` (from) or is opened by it (to). */
  let linking: { hex: HexDef; dir: 'from' | 'to' } | null = null;
  /** Map editor: why the last action could not be done. */
  let editNote = '';

  const content = s('g');
  const svg = s(
    'svg',
    { class: `map-svg${edit ? ' editing' : ''}`, role: 'group', 'aria-label': t('Progress map', 'Mapa postupu') },
    mapDefs(),
    s('rect', { class: 'map-bg', x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#pcb-dots)' }),
    content,
  );
  const detail = h('aside', { class: 'hex-detail', 'aria-live': 'polite' });
  const stage = h('div', { class: 'map-stage' }, svg, h('div', { class: 'map-corner' }, progressBadge(), sandboxButton(nav.sandbox), ...(store.isMastered(PCB_MAKER_GATE) ? [pcbMakerButton(nav.pcbMaker)] : []), cabinetButton(nav.cabinet)), legend(), detail);
  const el = h('div', { class: 'screen map-screen' }, topbar({ crumbs: [t('Map', 'Mapa')], onHome: nav.toMenu, extra: [...(DEV_MODE ? [editButton(), viewAllButton()] : []), communityLinks(true)] }), stage);

  const visible = HEXES.filter((x) => statusOf(x) !== 'hidden');
  const xs = visible.map((x) => hexCenter(x).x);
  const ys = visible.map((x) => hexCenter(x).y);
  const pad = HEX_SIZE * 1.6;
  const bounds = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
  const pz = new PanZoom(svg, bounds, {
    // In the map editor a hex pressed is dragged, not the map.
    canStartPan: (e) => !(edit && (e.target as Element).closest('[data-hex]')),
    onPinchStart: () => cancelDrag(),
    onTap: (target) => {
      const id = target.closest('[data-hex]')?.getAttribute('data-hex');
      const hex = HEXES.find((x) => x.id === id);
      if (hex) {
        if (edit && linking) link(hex);
        else pick(hex);
        return;
      }
      if (edit && linking) {
        linking = null;
        render();
        return;
      }
      const realm = REALMS.find((r) => r.id === target.closest('[data-realm]')?.getAttribute('data-realm'));
      if (realm) pickRealm(realm);
    },
    minWidth: 300,
    maxWidth: 9000,
  });

  const playable = (hex: HexDef): boolean => hasContent(hex) && ['available', 'mastered'].includes(statusOf(hex));

  /** First tap focuses; a tap on the focused hex plays it. */
  function pick(hex: HexDef): void {
    if (edit) {
      // The editor only selects; the map stays where it is.
      selected = hex;
      selectedRealm = null;
      editNote = '';
      render();
      return;
    }
    if (focused === hex.id && playable(hex)) {
      play(hex);
      return;
    }
    focused = hex.id;
    selected = hex;
    selectedRealm = null;
    const c = hexCenter(hex);
    pz.centerOn(c.x, c.y);
    render();
  }

  /**
   * Dev mode only: the map editor. On: hexes can be dragged and opening lines edited. Off again:
   * the layout is written into src/map/hexes.ts and stays there.
   */
  function editButton(): HTMLButtonElement {
    const b = iconButton(ICONS.move, edit ? t('Dev mode: fix the hexes where they are (writes src/map/hexes.ts)', 'Vývojářský režim: upevnit hexy tam, kde jsou (zapíše src/map/hexes.ts)') : t('Dev mode: move hexes and edit their opening lines', 'Vývojářský režim: přesouvat hexy a upravovat jejich otevírací čáry'), () => {
      if (!edit) {
        startEditing();
        nav.refresh(undefined, selected?.id);
        return;
      }
      b.disabled = true;
      finishEditing().then(
        // When hexes.ts changed, the dev server reloads the page by itself.
        () => nav.refresh(undefined, selected?.id),
        (e: unknown) => {
          b.disabled = false;
          editNote = t(`Could not save the layout: ${e instanceof Error ? e.message : String(e)}`, `Rozložení se nepodařilo uložit: ${e instanceof Error ? e.message : String(e)}`);
          renderDetail();
        },
      );
    }, { text: t('Dev: Edit', 'Dev: Upravit'), cls: 'dev' });
    b.setAttribute('aria-pressed', String(edit));
    return b;
  }

  /** Map editor: the layout's problems as last drawn. */
  let problems: LayoutProblems | null = null;
  /** Map editor, while dragging: the snapped target last judged, and whether dropping there helps. */
  let judged: { key: string; cls: string } | null = null;

  /** Map editor: the hex being dragged, and the tiles moving with it (its off-shoots too). */
  let drag: { hex: HexDef; id: number; from: { x: number; y: number }; client: { x: number; y: number }; moving: boolean; tiles: { el: Element; c: { x: number; y: number } }[] } | null = null;
  const ghost = s('g', { class: 'map-ghost' });

  function onDragDown(e: PointerEvent): void {
    if (!edit || drag || e.button !== 0) return;
    const id = (e.target as Element).closest('[data-hex]')?.getAttribute('data-hex');
    const hex = HEXES.find((x) => x.id === id);
    if (!hex) return;
    const family = hex.parent ? [hex] : HEXES.filter((x) => x === hex || x.parent === hex.id);
    const tiles = family.map((x) => ({ el: content.querySelector(`[data-hex="${x.id}"]`)!, c: hexCenter(x) })).filter((t) => t.el);
    drag = { hex, id: e.pointerId, from: pz.toWorld(e.clientX, e.clientY), client: { x: e.clientX, y: e.clientY }, moving: false, tiles };
    svg.setPointerCapture(e.pointerId);
  }

  function onDragMove(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moving && Math.hypot(e.clientX - drag.client.x, e.clientY - drag.client.y) <= 6) return;
    drag.moving = true;
    const p = pz.toWorld(e.clientX, e.clientY);
    const dx = p.x - drag.from.x;
    const dy = p.y - drag.from.y;
    for (const t of drag.tiles) {
      t.el.setAttribute('transform', `translate(${t.c.x + dx} ${t.c.y + dy})`);
      t.el.classList.add('dragging');
    }
    // Where it would land.
    const hex = drag.hex;
    const at = { x: drag.tiles[0].c.x + dx, y: drag.tiles[0].c.y + dy };
    const snap = hex.parent ? { k: snapOffshoot(hex, at) } : snapMain(hex, at);
    const target = 'k' in snap ? anchorCenter(hex, snap.k) : cellCenter(snap.realm, snap.q, snap.r);
    // Red: dropping here makes the layout worse; green: it fixes something.
    const key = 'k' in snap ? `k${snap.k}` : `${snap.realm.id}:${snap.q},${snap.r}`;
    if (judged?.key !== key) {
      const now = problems?.notes.length ?? 0;
      const then = problemsIfMoved(hex, snap);
      judged = { key, cls: then > now ? 'worse' : then < now ? 'better' : '' };
    }
    const shape = hex.quiz ? diamondPoints : hexPoints;
    ghost.replaceChildren(s('polygon', { class: judged.cls, points: shape(hexRadius(hex)), transform: `translate(${target.x} ${target.y})` }));
  }

  function onDragUp(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    judged = null;
    ghost.replaceChildren();
    if (!d.moving) return; // a tap: PanZoom's onTap selects the hex
    const p = pz.toWorld(e.clientX, e.clientY);
    const at = { x: d.tiles[0].c.x + p.x - d.from.x, y: d.tiles[0].c.y + p.y - d.from.y };
    if (d.hex.parent) moveOffshoot(d.hex, snapOffshoot(d.hex, at));
    else {
      const { realm, q, r } = snapMain(d.hex, at);
      moveMain(d.hex, realm, q, r);
    }
    saveDraft();
    selected = d.hex;
    selectedRealm = null;
    editNote = '';
    render();
  }

  function cancelDrag(): void {
    if (!drag) return;
    drag = null;
    ghost.replaceChildren();
    render();
  }

  if (edit) {
    svg.addEventListener('pointerdown', onDragDown);
    svg.addEventListener('pointermove', onDragMove);
    svg.addEventListener('pointerup', onDragUp);
    svg.addEventListener('pointercancel', cancelDrag);
  }

  /** Map editor: the hex tapped while choosing the other end of a new opening line. */
  function link(other: HexDef): void {
    const { hex, dir } = linking!;
    const [from, to] = dir === 'from' ? [other, hex] : [hex, other];
    const problem = lineProblem(from, to);
    if (problem) {
      editNote = problem;
      renderDetail();
      return;
    }
    addLine(from, to);
    saveDraft();
    linking = null;
    editNote = '';
    render();
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && linking) {
      linking = null;
      render();
    }
  };
  if (edit) document.addEventListener('keydown', onKey);

  /** Dev mode only: show every hex on the map, or again only what has been unlocked. */
  function viewAllButton(): HTMLButtonElement {
    const b = iconButton(ICONS.eye, viewAll ? t('Dev mode: hide what is not unlocked yet', 'Vývojářský režim: skrýt, co ještě není odemčené') : t('Dev mode: show every world and hex on the map', 'Vývojářský režim: ukázat na mapě všechny světy a hexy'), () => {
      setDevViewAll(!viewAll);
      nav.refresh(undefined, selected?.id);
    }, { text: t('Dev: View All', 'Dev: Ukázat vše'), cls: 'dev' });
    b.setAttribute('aria-pressed', String(viewAll));
    return b;
  }

  function pickRealm(realm: RealmDef): void {
    selectedRealm = realm;
    selected = null;
    focused = null;
    render();
  }

  function play(hex: HexDef, challengeId?: string): void {
    if (hex.quiz) {
      nav.quiz(hex.id);
      return;
    }
    const id = challengeId ?? nextChallenge(hex, store.isCompleted);
    if (id) nav.play(hex.id, id);
  }

  function render(): void {
    // Map editor: what the map tests would reject, drawn in red.
    problems = edit ? layoutProblems() : null;
    clear(content);
    const realms = s('g', { class: 'map-realms' });
    const traces = s('g', { class: 'map-traces' });
    const tiles = s('g');
    content.append(realms, traces, tiles, ghost);

    for (const realm of REALMS) realms.append(drawRealm(realm, selectedRealm === realm));

    for (const hex of HEXES) {
      const st = statusOf(hex);
      if (st === 'hidden' || st === 'fog') continue;
      if (hex.parent) {
        // A thin trace ties a side hex to its parent.
        const a = hexCenter(HEXES.find((x) => x.id === hex.parent)!);
        const b = hexCenter(hex);
        traces.append(s('line', { class: `trace side${fresh.has(hex.id) ? ' fresh' : ''}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
      }
      for (const req of hex.requires) {
        const from = HEXES.find((x) => x.id === req)!;
        const a = hexCenter(from);
        const b = hexCenter(hex);
        const bad = problems?.lines.has(lineKey(from.id, hex.id)) ? ' problem' : '';
        traces.append(s('line', { class: `trace${fresh.has(hex.id) ? ' fresh' : ''}${bad}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
      }
    }

    for (const hex of HEXES) {
      const st = statusOf(hex);
      if (st === 'hidden') continue;
      const reveal = fresh.has(hex.id) ? 'fresh' : freshFog.has(hex.id) ? 'fresh-fog' : '';
      const tile = drawHex(hex, st, selected?.id === hex.id, reveal, progress(hex), isCrowned(hex, mastered), () => pick(hex));
      if (problems?.hexes.has(hex.id)) tile.classList.add('problem');
      tiles.append(tile);
    }
    renderDetail();
  }

  function progress(hex: HexDef): [number, number] {
    if (hex.quiz) return [store.isMastered(hex.id) ? 1 : 0, 1];
    return [hex.challenges.filter((c) => store.isCompleted(c)).length, hex.challenges.length];
  }

  function renderDetail(): void {
    if (edit) {
      renderEditDetail();
      return;
    }
    if (selectedRealm) {
      renderRealmDetail(selectedRealm);
      return;
    }
    const hex = selected;
    if (!hex) {
      detail.hidden = true;
      return;
    }
    detail.hidden = false;
    const st = statusOf(hex);
    const parts: Node[] = [];
    if (st === 'fog') {
      parts.push(h('div', { class: 'card-kicker' }, t('Unexplored', 'Neprozkoumáno')), h('h2', {}, '???'), h('p', {}, t('Master the hexes next to it to find out what lies here.', 'Zvládni sousední hexy a zjistíš, co tu leží.')));
    } else {
      const [done, total] = progress(hex);
      const parentTitle = HEXES.find((x) => x.id === hex.parent)?.title ?? '';
      const kicker = { mastered: t('Mastered', 'Zvládnuto'), available: done > 0 ? t(`In progress · ${done} of ${total}`, `Rozehráno · ${done} z ${total}`) : t('Ready to play', 'Připraveno ke hraní'), locked: t('Locked', 'Zamčeno'), soon: hex.parent ? t('Coming soon', 'Již brzy') : t(`Coming in phase ${hex.phase}`, `Přijde ve fázi ${hex.phase}`), fog: '', hidden: '' }[st];
      parts.push(
        h('div', { class: `card-kicker ${st}` }, hex.quiz ? t(`Test diamond · ${kicker}`, `Testovací diamant · ${kicker}`) : hex.parent ? t(`Side hex · ${kicker}`, `Vedlejší hex · ${kicker}`) : kicker),
        h('h2', {}, h('span', { class: 'code-chip', title: t('Hex code', 'Kód hexu') }, hex.code), hex.title),
        h('p', {}, hex.blurb),
      );
      if (!hex.parent && hasContent(hex)) {
        // How far to the crown: the hex itself, its playable off-shoots and its test.
        const kids = playableChildren(hex);
        const all = [hex, ...kids];
        const have = all.filter((x) => mastered(x.id)).length;
        const sides = kids.filter((x) => !x.quiz).length;
        parts.push(
          isCrowned(hex, mastered)
            ? h('p', { class: 'crown-note done' }, fragment(CROWN_ICON), t('Crowned: the hex, every off-shoot and the test are done.', 'Korunováno: hex, všechny odbočky i test jsou hotové.'))
            : h('p', { class: 'crown-note' }, fragment(CROWN_ICON), t(`Crown: ${have} of ${all.length} done (this hex, ${sides} off-shoot${sides === 1 ? '' : 's'} and the test).`, `Koruna: hotovo ${have} z ${all.length} (tento hex, ${sides} ${csPlural(sides, 'odbočka', 'odbočky', 'odboček')} a test).`)),
        );
      }
      if (hex.parent) {
        const parent = HEXES.find((x) => x.id === hex.parent)!;
        parts.push(h('p', { class: 'muted small' }, t(`Optional, branching off ${parent.title}: not needed to progress, but worth bonus XP.`, `Nepovinný, odbočuje z hexu ${parent.title}: k postupu ho nepotřebuješ, ale dostaneš za něj bonusové XP.`)));
      }
      if (hex.quiz && playable(hex)) {
        const bank = QUIZ_BANKS[hex.parent!];
        const label = st === 'mastered' ? t('Take it again', 'Zkusit znovu') : t('Start the test', 'Spustit test');
        parts.push(
          h('p', { class: 'small' }, t(`${bank.ask} questions from a bank of ${bank.questions.length}, with fresh numbers every try. All must be right.`, `${bank.ask} ${csPlural(bank.ask, 'otázka', 'otázky', 'otázek')} ze sady ${bank.questions.length} otázek, při každém pokusu s novými čísly. Všechny musí být správně.`)),
          iconButton(ICONS.play, label, () => play(hex), { text: label, cls: 'primary' }),
          h('p', { class: 'muted small' }, t('Tip: tap the focused diamond again to start.', 'Tip: dalším klepnutím na vybraný diamant test spustíš.')),
        );
      } else if (playable(hex)) {
        const list = h('ol', { class: 'challenge-list' });
        hex.challenges.forEach((id) => {
          const def = CHALLENGES[id] ?? PCB_CHALLENGES[id] ?? CAB_CHALLENGES[id] ?? AIR_CHALLENGES[id];
          const doneIt = store.isCompleted(id);
          const b = h('button', { class: `challenge-item${doneIt ? ' done' : ''}`, type: 'button' }, fragment(doneIt ? ICONS.check : ICONS.circle), h('span', { class: 'challenge-code' }, challengeCode(hex, id)), h('span', {}, def?.title ?? id));
          b.addEventListener('click', () => play(hex, id));
          list.append(h('li', {}, b));
        });
        const label = st === 'mastered' ? t('Play again', 'Hrát znovu') : done > 0 ? t('Continue', 'Pokračovat') : t('Start', 'Začít');
        parts.push(list, iconButton(ICONS.play, label, () => play(hex), { text: label, cls: 'primary' }));
        parts.push(h('p', { class: 'muted small' }, t('Tip: tap the focused hex again to play.', 'Tip: dalším klepnutím na vybraný hex začneš hrát.')));
      } else if (st === 'locked') {
        parts.push(h('p', { class: 'muted' }, t(`Master ${parentTitle} first to unlock it.`, `Nejdřív zvládni hex ${parentTitle}, tím se odemkne.`)));
      } else if (st === 'soon') {
        parts.push(h('p', { class: 'muted' }, hex.parent ? t('Its levels are not built yet.', 'Jeho úrovně ještě nejsou hotové.') : t('This hex is revealed, but its levels are not built yet.', 'Tento hex je odkrytý, ale jeho úrovně ještě nejsou hotové.')));
      }
    }
    if (DEV_MODE && hasContent(hex) && st !== 'fog' && st !== 'mastered') {
      // Dev mode only: complete every challenge of this hex at once.
      parts.push(
        iconButton(ICONS.check, t('Dev mode: complete all levels of this hex', 'Vývojářský režim: splnit všechny úrovně tohoto hexu'), () => {
          for (const id of hex.challenges) store.complete(id);
          store.master(hex.id);
          nav.refresh(hex.id, hex.id);
        }, { text: t('Dev: master hex', 'Dev: zvládnout hex'), cls: 'dev' }),
      );
    }
    const close = iconButton(ICONS.close, t('Close', 'Zavřít'), () => {
      selected = null;
      focused = null;
      render();
    }, { cls: 'small close' });
    detail.replaceChildren(close, ...parts);
  }

  /** Map editor: what the selected hex is joined to, and how to change it. */
  function renderEditDetail(): void {
    detail.hidden = false;
    svg.classList.toggle('linking', Boolean(linking));
    const hex = selected;
    const parts: Node[] = [h('div', { class: 'card-kicker dev-kicker' }, t(`Map editor${hasChanges() ? ' · unsaved changes' : ''}`, `Editor mapy${hasChanges() ? ' · neuložené změny' : ''}`))];
    const chip = (x: HexDef): HTMLElement => h('span', { class: 'code-chip' }, x.code);
    if (!hex) {
      parts.push(
        h('h2', {}, t('Rearrange the map', 'Přeuspořádej mapu')),
        h('p', { class: 'small' }, t('Drag a hex to another place: whatever is there makes way. Its off-shoots and test come along. Drag a side hex to another gap around its parent, a test diamond to another edge.', 'Přetáhni hex na jiné místo: co tam je, uhne. Jeho odbočky a test jdou s ním. Vedlejší hex přetáhni do jiné mezery kolem rodiče, testovací diamant k jiné hraně.')),
        h('p', { class: 'small' }, t('Tap a main hex to add or remove its opening lines.', 'Klepni na hlavní hex a přidej nebo odeber jeho otevírací čáry.')),
        h('p', { class: 'muted small' }, t('Press Dev: Edit again to fix the hexes where they are: the layout is written into src/map/hexes.ts.', 'Dalším stiskem Dev: Upravit hexy zůstanou, kde jsou: rozložení se zapíše do src/map/hexes.ts.')),
      );
    } else {
      parts.push(h('h2', {}, chip(hex), hex.title));
      if (hex.parent) {
        const parent = HEXES.find((x) => x.id === hex.parent)!;
        parts.push(
          h('p', { class: 'small' }, hex.quiz ? t(`Test diamond on edge ${hex.edge} of ${parent.code} · ${parent.title}.`, `Testovací diamant na hraně ${hex.edge} hexu ${parent.code} · ${parent.title}.`) : t(`Side hex in gap ${hex.slot} of ${parent.code} · ${parent.title}.`, `Vedlejší hex v mezeře ${hex.slot} hexu ${parent.code} · ${parent.title}.`)),
          h('p', { class: 'muted small' }, t(`Its line to ${parent.code} stays; drag it to another ${hex.quiz ? 'edge' : 'gap'} around its parent.`, `Jeho čára k ${parent.code} zůstává; přetáhni ho ${hex.quiz ? 'k jiné hraně' : 'do jiné mezery'} kolem rodiče.`)),
        );
      } else {
        const world = REALMS.find((r) => r.id === (hex.realm ?? 'basic'))!;
        parts.push(h('p', { class: 'muted small' }, t(`${world.title}, cell q ${hex.q}, r ${hex.r}.`, `${world.title}, buňka q ${hex.q}, r ${hex.r}.`)));
        const row = (from: HexDef, to: HexDef, other: HexDef): HTMLElement =>
          h('li', { class: 'edit-line' }, chip(other), h('span', {}, other.title), iconButton(ICONS.close, t(`Remove the line ${from.code} → ${to.code}`, `Odebrat čáru ${from.code} → ${to.code}`), () => {
            removeLine(from, to);
            saveDraft();
            editNote = '';
            render();
          }, { cls: 'small' }));
        const openers = hex.requires.map((id) => HEXES.find((x) => x.id === id)!);
        const opened = HEXES.filter((x) => x.requires.includes(hex.id));
        const addButton = (dir: 'from' | 'to', text: string): HTMLButtonElement =>
          iconButton(ICONS.plus, text, () => {
            linking = { hex, dir };
            editNote = '';
            renderDetail();
          }, { text, cls: 'dev' });
        parts.push(
          h('h3', { class: 'edit-head' }, t('Opened by', 'Otevírá ho')),
          openers.length ? h('ul', { class: 'edit-lines' }, ...openers.map((o) => row(o, hex, o))) : h('p', { class: 'muted small' }, t('Nothing: open from the start.', 'Nic: otevřený od začátku.')),
          addButton('from', t('Opened by…', 'Otevírá ho…')),
          h('h3', { class: 'edit-head' }, t('Opens', 'Otevírá')),
          opened.length ? h('ul', { class: 'edit-lines' }, ...opened.map((o) => row(hex, o, o))) : h('p', { class: 'muted small' }, t('Nothing.', 'Nic.')),
          addButton('to', t('Opens…', 'Otevírá…')),
        );
      }
    }
    if (linking) {
      parts.push(
        h('p', { class: 'edit-note' }, linking.dir === 'from' ? t(`Tap the hex that opens ${linking.hex.code}.`, `Klepni na hex, který otevírá ${linking.hex.code}.`) : t(`Tap the hex ${linking.hex.code} opens.`, `Klepni na hex, který ${linking.hex.code} otevírá.`)),
        iconButton(ICONS.close, t('Cancel', 'Zrušit'), () => {
          linking = null;
          renderDetail();
        }, { text: t('Cancel (Esc)', 'Zrušit (Esc)'), cls: 'small' }),
      );
    }
    if (editNote) parts.push(h('p', { class: 'edit-note warn' }, editNote));
    if (problems?.notes.length) {
      parts.push(
        h('h3', { class: 'edit-head problem' }, t(`Layout problems (${problems.notes.length})`, `Problémy rozložení (${problems.notes.length})`)),
        h('ul', { class: 'edit-problems' }, ...problems.notes.map((n) => h('li', {}, n))),
        h('p', { class: 'muted small' }, t('Drawn in red on the map. The map tests reject these, so the game would not deploy.', 'Na mapě jsou vyznačené červeně. Testy mapy je odmítnou, takže by se hra nenasadila.')),
      );
    } else if (problems) {
      parts.push(h('p', { class: 'small edit-ok' }, t('No layout problems.', 'Rozložení je bez problémů.')));
    }
    if (hasChanges()) {
      parts.push(
        iconButton(ICONS.undo, t('Dev mode: throw away every change since editing began', 'Vývojářský režim: zahodit všechny změny od začátku úprav'), () => {
          discardEdits();
          startEditing();
          linking = null;
          editNote = '';
          nav.refresh(undefined, selected?.id);
        }, { text: t('Discard changes', 'Zahodit změny'), cls: 'dev' }),
      );
    }
    const close = iconButton(ICONS.close, t('Close', 'Zavřít'), () => {
      selected = null;
      linking = null;
      render();
    }, { cls: 'small close' });
    detail.replaceChildren(close, ...parts);
  }

  function renderRealmDetail(realm: RealmDef): void {
    detail.hidden = false;
    const mains = HEXES.filter((x) => !x.parent && realmOf(x) === realm);
    const built = mains.filter(hasContent);
    const parts: Node[] = [
      h('div', { class: 'card-kicker available' }, t('World · Open', 'Svět · Otevřený')),
      h('h2', {}, h('span', { class: 'code-chip', title: t('World code', 'Kód světa') }, realm.code), realm.title),
      h('p', {}, realm.blurb),
    ];
    if (built.length) {
      const { done, total, pct } = percentDone(realm);
      parts.push(h('p', { class: 'small' }, t(`${pct} % complete: ${done} of ${total} levels and tests.`, `Hotovo ${pct} %: ${done} z ${total} úrovní a testů.`)));
      parts.push(h('p', { class: 'small' }, t(`${built.filter((x) => mastered(x.id)).length} of ${built.length} hexes mastered.`, `Zvládnuto ${built.filter((x) => mastered(x.id)).length} z ${built.length} ${built.length === 1 ? 'hexu' : 'hexů'}.`)));
    } else {
      parts.push(h('p', { class: 'muted' }, t('Its hexes are not built yet.', 'Jeho hexy ještě nejsou hotové.')));
    }
    parts.push(h('p', { class: 'muted small' }, `${t('Hexes', 'Hexy')}: ${mains.map((x) => x.title).join(', ')}${realm.id === 'basic' ? '' : t(' (for now)', ' (zatím)')}.`));
    const close = iconButton(ICONS.close, t('Close', 'Zavřít'), () => {
      selectedRealm = null;
      render();
    }, { cls: 'small close' });
    detail.replaceChildren(close, ...parts);
  }

  render();
  // Size is known only once attached.
  requestAnimationFrame(() => {
    pz.fit(bounds, 0);
    if (focusHex && selected) {
      const c = hexCenter(selected);
      pz.centerOn(c.x, c.y, 0);
    }
  });

  return { el, destroy: () => document.removeEventListener('keydown', onKey) };
}

/** A world's big hex, under its hexes, with its title on its top edge. */
function drawRealm(realm: RealmDef, selected: boolean): SVGGElement {
  const c = realmCenter(realm);
  const R = realmRadius();
  const g = s('g', { class: `realm realm-${realm.id} open${selected ? ' selected' : ''}`, transform: `translate(${c.x} ${c.y})` });
  g.append(s('polygon', { class: 'realm-tile', points: hexPoints(R) }), s('polygon', { class: 'realm-inner', points: hexPoints(R - 16) }));
  // The title sits just under the top corner; a tap on it opens the world's card.
  const y = -R + 160;
  const { pct } = percentDone(realm);
  const label = s('g', { class: 'realm-label', 'data-realm': realm.id, role: 'button', tabindex: 0, 'aria-label': t(`World ${realm.code} ${realm.title}, ${pct} percent complete`, `Svět ${realm.code} ${realm.title}, hotovo ${pct} procent`) });
  label.append(
    s('rect', { class: 'realm-hit', x: -280, y: y - 64, width: 560, height: 142, rx: 16 }),
    s('text', { class: 'realm-code', y: y - 28, 'text-anchor': 'middle' }, realm.code),
    s('text', { class: 'realm-title', y: y + 22, 'text-anchor': 'middle' }, realm.title),
    s('text', { class: 'realm-pct', y: y + 62, 'text-anchor': 'middle' }, t(`${pct} % complete`, `hotovo ${pct} %`)),
  );
  g.append(label);
  return g;
}

function drawHex(hex: HexDef, st: HexStatus, selected: boolean, reveal: string, progress: [number, number], crowned: boolean, onPick: () => void): SVGGElement {
  const c = hexCenter(hex);
  const side = Boolean(hex.parent);
  const radius = hexRadius(hex);
  const shape = hex.quiz ? diamondPoints : hexPoints;
  const kind = hex.quiz ? t('Test diamond ', 'Testovací diamant ') : side ? t('Side hex ', 'Vedlejší hex ') : '';
  const state = crowned
    ? t('crowned, everything done', 'korunovaný, vše hotovo')
    : st === 'mastered'
      ? t('mastered', 'zvládnutý')
      : st === 'available'
        ? t(`${progress[0]} of ${progress[1]} levels done`, `hotovo ${progress[0]} z ${progress[1]} ${progress[1] === 1 ? 'úrovně' : 'úrovní'}`)
        : st === 'locked'
          ? t('locked', 'zamčený')
          : t('coming soon', 'již brzy');
  const label = st === 'fog' ? t('Unexplored hex', 'Neprozkoumaný hex') : `${kind}${hex.code} ${hex.title}: ${state}`;
  let g = s('g', {
    class: `hex ${st}${side ? ' side' : ''}${hex.quiz ? ' quiz' : ''}${selected ? ' selected' : ''}${reveal ? ` ${reveal}` : ''}`,
    transform: `translate(${c.x} ${c.y})`,
    role: 'button',
    tabindex: 0,
    'aria-label': label,
    'data-hex': hex.id,
  });
  // The outer group carries the position; the inner one can be scaled by the reveal animation.
  const outer = g;
  g = s('g', { class: 'hex-body' });
  outer.append(g);
  g.append(
    s('polygon', { class: 'hex-shadow', points: shape(radius), transform: side ? 'translate(2 3)' : 'translate(3 5)' }),
    s('polygon', { class: 'hex-tile', points: shape(radius) }),
    s('polygon', { class: 'hex-inner', points: shape(radius - (hex.quiz ? 5 : side ? 6 : 10)) }),
  );
  if (st === 'fog') {
    g.append(s('text', { class: 'hex-q', y: 12, 'text-anchor': 'middle' }, '?'));
  } else {
    // Small side hexes may also break a long word after its hyphen ("Change-" / "over").
    const words = side && hex.title.length > 9 && !hex.title.includes(' ') ? hex.title.split(/(?<=-)/) : hex.title.split(' ');
    // A number stays with the word before it: "Function / Blocks 1".
    const cut = /^\d+$/.test(words[words.length - 1]) ? Math.max(1, words.length - 2) : Math.ceil(words.length / 2);
    const lines =
      words.length > 1 && hex.title.length > (side ? 6 : 10)
        ? [words.slice(0, cut).join(words[0].endsWith('-') ? '' : ' '), words.slice(cut).join(' ')]
        : [hex.title];
    const lineH = side ? 12 : 17;
    const titleTop = (-(lines.length - 1) / 2) * lineH + (side ? 3 : 4);
    g.append(s('text', { class: 'hex-title hex-code', y: titleTop - (side ? 13 : 19), 'text-anchor': 'middle' }, hex.code));
    lines.forEach((line, i) => g.append(s('text', { class: 'hex-title', y: (i - (lines.length - 1) / 2) * lineH + (side ? 3 : 4), 'text-anchor': 'middle' }, line)));
    const badgeY = side ? radius - 12 : HEX_SIZE - 30;
    // Everything around this hex done: a small golden crown on its top corner.
    if (crowned) g.append(crown(-radius - 6));
    if (st === 'mastered') g.append(s('g', { class: 'hex-badge', transform: side ? `translate(-7 ${badgeY - 9}) scale(0.7)` : `translate(-10 ${badgeY - 10})` }, fragment(ICONS.check)));
    if (st === 'soon' && !side) g.append(s('text', { class: 'hex-sub', y: badgeY + 2, 'text-anchor': 'middle' }, t('soon', 'brzy')));
    if (st === 'locked') g.append(s('g', { class: 'hex-lock', transform: `translate(-6 ${badgeY - 8}) scale(0.6)` }, fragment(ICONS.lock)));
    if (st === 'available') {
      const [done, total] = progress;
      if (total > 1) {
        // One pip per challenge, filled when completed.
        for (let i = 0; i < total; i++) {
          g.append(s('circle', { class: `hex-pip${i < done ? ' done' : ''}`, cx: (i - (total - 1) / 2) * 12, cy: badgeY - 2, r: 4 }));
        }
      } else {
        g.append(s('circle', { class: 'hex-pulse', r: 5, cy: badgeY - 2 }));
      }
    }
  }
  outer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPick();
    }
  });
  return outer;
}

const CROWN_PATH = 'M-11 5 L-12 -5 L-5.5 0 L0 -8 L5.5 0 L12 -5 L11 5 Z';
const CROWN_ICON = `<svg class="crown-icon" viewBox="-14 -11 28 20" width="18" height="13" aria-hidden="true"><path d="${CROWN_PATH}"/></svg>`;

/** A small golden crown, centred at y. */
function crown(y: number): SVGGElement {
  return s(
    'g',
    { class: 'hex-crown', transform: `translate(0 ${y}) scale(1.35)` },
    s('path', { class: 'crown-body', d: CROWN_PATH }),
    s('rect', { class: 'crown-band', x: -11, y: 2.5, width: 22, height: 3, rx: 1 }),
    ...[-12, 0, 12].map((x) => s('circle', { class: 'crown-jewel', cx: x, cy: x === 0 ? -8 : -5, r: 1.8 })),
  );
}

/** How much is done, in the whole game or in one world. */
function percentDone(realm?: RealmDef): { done: number; total: number; pct: number } {
  const { done, total } = completion((id) => store.isMastered(id), (id) => store.isCompleted(id), realm);
  return { done, total, pct: total ? Math.floor((done / total) * 100) : 0 };
}

/** Top left: how much of the whole game is done. */
function progressBadge(): HTMLElement {
  const { done, total, pct } = percentDone();
  return h(
    'div',
    { class: 'map-progress', title: t(`${done} of ${total} levels and tests done`, `Hotovo ${done} z ${total} úrovní a testů`), 'aria-label': t(`${pct} percent complete: ${done} of ${total} levels and tests`, `Hotovo ${pct} procent: ${done} z ${total} úrovní a testů`) },
    h('div', { class: 'map-progress-num' }, `${pct}`, h('span', {}, ' %')),
    h('div', { class: 'map-progress-label' }, t('complete', 'hotovo')),
    h('div', { class: 'map-progress-bar' }, h('div', { class: 'map-progress-fill', style: `width:${(done / Math.max(total, 1)) * 100}%` })),
  );
}

function mapDefs(): SVGDefsElement {
  return s(
    'defs',
    {},
    s('pattern', { id: 'pcb-dots', width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, s('circle', { class: 'pcb-dot', cx: 12, cy: 12, r: 1.6 })),
  );
}

function legend(): HTMLElement {
  const item = (cls: string, text: string): HTMLElement => h('li', {}, h('span', { class: `swatch ${cls}` }), text);
  return h(
    'ul',
    { class: 'map-legend', 'aria-label': t('Legend', 'Legenda') },
    item('mastered', t('Mastered', 'Zvládnuto')),
    item('available', t('Ready', 'Připraveno')),
    item('soon', t('Coming soon', 'Již brzy')),
    item('fog', t('Unexplored', 'Neprozkoumáno')),
    item('quiz', t('Test', 'Test')),
    h('li', {}, fragment(CROWN_ICON), t('All done', 'Vše hotovo')),
  );
}

/** The PCB Maker: a free board editor, there once First Lines is mastered. */
function pcbMakerButton(open: () => void): HTMLButtonElement {
  const b = h(
    'button',
    { class: 'map-sandbox map-pcb-maker', type: 'button', title: t('A free board editor: lay out any circuit you have met, with every PCB tool you have unlocked', 'Volný editor desek: navrhni jakýkoli obvod, který už znáš, se všemi nástroji pro DPS, které máš odemčené') },
    fragment(ICONS.route),
    h('span', {}, t('PCB Maker', 'Návrhář DPS')),
  );
  b.addEventListener('click', open);
  return b;
}

/** The Cabinet sandbox: open once the player has finished a cabinet challenge. */
function cabinetButton(open: () => void): HTMLButtonElement {
  const unlocked = cabinetSandboxBin(store.isCompleted).length > 0;
  const b = h(
    'button',
    {
      class: 'map-sandbox map-cabinet',
      type: 'button',
      disabled: !unlocked,
      title: unlocked ? t('A free electrical cabinet with every part you have met so far', 'Volná rozvodnice se všemi přístroji, které už znáš') : t('Finish a cabinet level (Automation) to open the Cabinet', 'Splň úroveň s rozvaděčem (Automatizace) a Rozvodnice se otevře'),
    },
    fragment(unlocked ? ICONS.cabinet : ICONS.lock),
    h('span', {}, t('Cabinet', 'Rozvodnice')),
  );
  b.addEventListener('click', open);
  return b;
}

/** The sandbox: open once the player has finished at least one challenge. */
function sandboxButton(open: () => void): HTMLButtonElement {
  const unlocked = encounteredChallenges(store.isCompleted, store.isMastered).length > 0;
  const b = h(
    'button',
    {
      class: 'map-sandbox',
      type: 'button',
      disabled: !unlocked,
      title: unlocked ? t('A free breadboard with every part and tool you have met so far', 'Volné nepájivé pole se všemi součástkami a nástroji, které už znáš') : t('Finish a level to open the Breadboard Sandbox', 'Splň nějakou úroveň a otevře se Sandbox s nepájivým polem'),
    },
    fragment(unlocked ? ICONS.sandbox : ICONS.lock),
    h('span', {}, t('Breadboard Sandbox', 'Sandbox s nepájivým polem')),
  );
  b.addEventListener('click', open);
  return b;
}
