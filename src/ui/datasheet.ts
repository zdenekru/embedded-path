import { DATASHEETS, PART_NUMBER_RE } from '../circuit/datasheets';
import { t } from '../i18n';
import { h } from './dom';

/** A link to a part's datasheet PDF, opening in a new tab. */
export function datasheetLink(partNumber: string, text = partNumber): HTMLAnchorElement {
  return h(
    'a',
    {
      class: 'datasheet-link',
      href: DATASHEETS[partNumber],
      target: '_blank',
      rel: 'noopener',
      title: t(`${partNumber} datasheet (PDF, opens a new tab)`, `Katalogový list ${partNumber} (PDF, otevře se v nové kartě)`),
    },
    text,
  );
}

/** Turn every known part number in the text under `root` into a datasheet link. Returns `root`. */
export function linkPartNumbers<T extends Node>(root: T): T {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    if (!t.parentElement?.closest('a')) texts.push(t);
  }
  for (const t of texts) {
    const value = t.data;
    const re = new RegExp(PART_NUMBER_RE.source, 'g');
    const out: (string | Node)[] = [];
    let last = 0;
    for (let m = re.exec(value); m; m = re.exec(value)) {
      if (!DATASHEETS[m[0]]) continue;
      out.push(value.slice(last, m.index), datasheetLink(m[0]));
      last = m.index + m[0].length;
    }
    if (last === 0) continue;
    out.push(value.slice(last));
    t.replaceWith(...out.filter((x) => x !== ''));
  }
  return root;
}
