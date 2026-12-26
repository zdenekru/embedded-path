import { track } from '../analytics';
import { csPlural, t } from '../i18n';
import { pickProjectFile, readProject, saveProjectFile, type ProjectKind, type Skipped } from '../state/projectFile';
import { iconButton, modal } from './chrome';
import { h } from './dom';
import { ICONS } from './icons';

/** What the Save and Open buttons need from the screen they sit on. */
export interface ProjectHost {
  kind: ProjectKind;
  /** The project as it goes into the file. */
  data(): unknown;
  /** Nothing would be lost by opening another project. */
  isEmpty(): boolean;
  /** Check a file's data; `apply` then replaces the screen's project with it. */
  read(data: unknown): { apply(): void; skipped: Skipped };
  toast(text: string): void;
}

const NAMES: Record<ProjectKind, string> = {
  sandbox: t('Sandbox', 'Sandbox'),
  'pcb-maker': t('PCB Maker', 'Návrhář DPS'),
  cabinet: t('Cabinet', 'Rozvodnice'),
  plc: t('PLC Workshop', 'Dílna PLC'),
};

/** Save the project to a file, open one: two buttons for the top bar. */
export function projectButtons(host: ProjectHost): HTMLButtonElement[] {
  const name = NAMES[host.kind];
  const save = iconButton(
    ICONS.save,
    t(`Save this ${name} project to a file on your device`, `Uložit tento projekt (${name}) do souboru v zařízení`),
    () => {
      saveProjectFile(host.kind, host.data(), t(`Embedded Path ${name} project`, `Projekt Embedded Path (${name})`)).then(
        (saved) => {
          if (!saved) return;
          track(`project-save/${host.kind}`);
          host.toast(t('Project saved to a file.', 'Projekt je uložený do souboru.'));
        },
        () => host.toast(t('The file could not be saved.', 'Soubor se nepodařilo uložit.')),
      );
    },
    { text: t('Save', 'Uložit') },
  );
  const open = iconButton(
    ICONS.open,
    t(`Open a ${name} project file`, `Otevřít soubor projektu (${name})`),
    () => {
      pickProjectFile().then((file) => {
        if (file) openText(host, file.name, file.text);
      });
    },
    { text: t('Open', 'Otevřít') },
  );
  return [save, open];
}

function openText(host: ProjectHost, fileName: string, text: string): void {
  const got = readProject(text);
  const fail = (why: string): void => {
    modal([h('h2', {}, t('Can’t open this file', 'Tento soubor nejde otevřít')), h('p', {}, why)], [{ label: t('OK', 'OK'), primary: true, onClick: () => undefined }]);
  };
  if (!got.ok) {
    fail(
      got.error === 'unknown-kind'
        ? t(`“${fileName}” is a project of a kind this version of the game does not know yet.`, `„${fileName}“ je projekt druhu, který tato verze hry ještě nezná.`)
        : t(`“${fileName}” is not an Embedded Path project file.`, `„${fileName}“ není soubor projektu Embedded Path.`),
    );
    return;
  }
  if (got.kind !== host.kind) {
    fail(t(`“${fileName}” is a ${NAMES[got.kind]} project: open it in the ${NAMES[got.kind]}.`, `„${fileName}“ je projekt pro ${NAMES[got.kind]}: otevři ho tam.`));
    return;
  }
  let result: ReturnType<ProjectHost['read']>;
  try {
    result = host.read(got.data);
  } catch {
    fail(t(`“${fileName}” is damaged and could not be read.`, `„${fileName}“ je poškozený a nejde přečíst.`));
    return;
  }
  const notes = skippedNotes(result.skipped);
  if (got.newer) notes.unshift(t('The file comes from a newer version of the game. Whatever this version does not know is left out.', 'Soubor pochází z novější verze hry. Co tato verze nezná, je vynechané.'));
  const go = (): void => {
    result.apply();
    track(`project-open/${host.kind}`);
  };
  if (host.isEmpty() && notes.length === 0) return go();
  modal(
    [
      h('h2', {}, t('Open this project?', 'Otevřít tento projekt?')),
      h('p', {}, host.isEmpty() ? t(`“${fileName}”`, `„${fileName}“`) : t(`“${fileName}” replaces what you have now. Save first if you want to keep it.`, `„${fileName}“ nahradí to, co máš teď. Jestli si to chceš nechat, nejdřív to ulož.`)),
      ...(notes.length ? [h('p', {}, t('Left out:', 'Vynecháno:')), h('ul', {}, ...notes.map((n) => h('li', {}, n)))] : []),
    ],
    [
      { label: t('Cancel', 'Zrušit'), onClick: () => undefined },
      { label: t('Open', 'Otevřít'), primary: true, onClick: go },
    ],
  );
}

/** One line per kind of thing a reader left out. */
function skippedNotes(skipped: Skipped): string[] {
  return skipped.entries().map(({ what, n, examples }) => {
    const eg = examples.length ? ` (${examples.join(', ')})` : '';
    switch (what) {
      case 'kind':
        return t(`${n} part${n === 1 ? '' : 's'} of a kind this version does not know${eg}`, `${n} ${csPlural(n, 'součástka', 'součástky', 'součástek')} druhu, který tato verze nezná${eg}`);
      case 'element':
        return t(`${n} ladder element${n === 1 ? '' : 's'} this version does not know`, `${n} ${csPlural(n, 'prvek', 'prvky', 'prvků')} žebříčku, které tato verze nezná`);
      case 'footprint':
        return t(`${n} part${n === 1 ? '' : 's'} with a footprint this version does not know${eg}`, `${n} ${csPlural(n, 'součástka', 'součástky', 'součástek')} s pouzdrem, které tato verze nezná${eg}`);
      case 'setting':
        return t(`${n} setting${n === 1 ? '' : 's'} this version does not know; those parts keep their defaults${eg}`, `${n} ${csPlural(n, 'nastavení', 'nastavení', 'nastavení')}, které tato verze nezná; ty součástky mají výchozí hodnoty${eg}`);
      case 'ac':
        return t('The AC source, which you have not met yet: the 9 V battery powers the board instead', 'Střídavý zdroj, který ještě neznáš: desku místo něj napájí baterie 9 V');
      case 'supply':
        return t('The lab supply, which you have not met yet: the 9 V battery powers the board instead', 'Laboratorní zdroj, který ještě neznáš: desku místo něj napájí baterie 9 V');
      case 'instrument':
        return t(`An instrument you have not met yet${eg}`, `Přístroj, který ještě neznáš${eg}`);
      case 'power':
        return t(`${n} power symbol${n === 1 ? '' : 's'} this version does not know${eg}`, `${n} ${csPlural(n, 'značka', 'značky', 'značek')} napájení, které tato verze nezná${eg}`);
      case 'copper':
        return t(`${n} track${n === 1 ? '' : 's'}, via${n === 1 ? '' : 's'} or zone${n === 1 ? '' : 's'} that could not be read`, `${n} ${csPlural(n, 'spoj, prokov nebo zóna', 'spoje, prokovy nebo zóny', 'spojů, prokovů nebo zón')}, které nejde přečíst`);
      case 'unmet':
        return t(`${n} part${n === 1 ? '' : 's'} you have not met yet: finish more cabinet levels${eg}`, `${n} ${csPlural(n, 'přístroj', 'přístroje', 'přístrojů')}, které ještě neznáš: splň další úrovně s rozvaděčem${eg}`);
      case 'room':
        return t(`${n} part${n === 1 ? '' : 's'} with no room left on the rail, with their wires${eg}`, `${n} ${csPlural(n, 'přístroj', 'přístroje', 'přístrojů')}, pro které na liště nezbylo místo, i s vodiči${eg}`);
      case 'moved':
        return t(`${n} part${n === 1 ? '' : 's'} moved aside on the rail: no longer fit where they were (kept, not left out)${eg}`, `${n} ${csPlural(n, 'přístroj posunutý', 'přístroje posunuté', 'přístrojů posunutých')} na liště: na původní místo se už nevejdou (zůstaly, nejsou vynechané)${eg}`);
      case 'wire':
        return t(`${n} wire${n === 1 ? '' : 's'} to a terminal that is not there, or with a colour or size this version does not know${eg}`, `${n} ${csPlural(n, 'vodič', 'vodiče', 'vodičů')} ke svorce, která tu není, nebo s barvou či průřezem, které tato verze nezná${eg}`);
      case 'drawing':
        return t(`${n} schematic wire${n === 1 ? '' : 's'} that could not be read`, `${n} ${csPlural(n, 'vodič', 'vodiče', 'vodičů')} schématu, které nejde přečíst`);
      default:
        return t(`${n} part${n === 1 ? '' : 's'} or symbol${n === 1 ? '' : 's'} that could not be read${eg}`, `${n} ${csPlural(n, 'součástka nebo značka', 'součástky nebo značky', 'součástek nebo značek')}, které nejde přečíst${eg}`);
    }
  });
}
