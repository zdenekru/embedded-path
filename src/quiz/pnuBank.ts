/** Test questions of the Pneumatics hex. */

import { t } from '../i18n';
import { choice, nice, pick, type QuestionGen } from './quiz';

const area = (d: number): number => (Math.PI * d * d) / 400; // cm² from mm
const push = (d: number, p: number): number => 10 * p * area(d);

export const PNEUMATICS_QUESTIONS: QuestionGen[] = [
  {
    id: 'pnu-force',
    make(rng) {
      const d = pick(rng, [16, 20, 25, 32, 40, 50]);
      const p = pick(rng, [3, 4, 5, 6]);
      return {
        kind: 'number',
        prompt: t(`A piston has a diameter of ${d} mm and ${p} bar behind it. What force does it push out with, friction aside?`, `Píst má průměr ${d} mm a za sebou ${p} bar. Jakou silou tlačí ven, když nepočítáš tření?`),
        unit: 'N',
        answer: push(d, p),
        explain: t(`A = π · d² / 4 = ${nice(area(d))} cm². F = 10 · ${p} · ${nice(area(d))} ≈ ${nice(push(d, p))} N.`, `A = π · d² / 4 = ${nice(area(d))} cm². F = 10 · ${p} · ${nice(area(d))} ≈ ${nice(push(d, p))} N.`),
      };
    },
  },
  {
    id: 'pnu-pressure',
    make(rng) {
      const a = pick(rng, [2, 5, 8, 12, 20]);
      const p = pick(rng, [2, 3, 4, 5, 6]);
      return {
        kind: 'number',
        prompt: t(`A piston with an area of ${a} cm² should push with ${10 * a * p} N. What pressure does it need?`, `Píst s plochou ${a} cm² má tlačit silou ${10 * a * p} N. Jaký tlak potřebuje?`),
        unit: 'bar',
        answer: p,
        explain: t(`p = F / (10 · A) = ${10 * a * p} / ${10 * a} = ${p} bar.`, `p = F / (10 · A) = ${10 * a * p} / ${10 * a} = ${p} bar.`),
      };
    },
  },
  {
    id: 'pnu-double-bore',
    make: (rng) => choice(
      rng,
      t('The same pressure, but a piston of twice the diameter. What happens to the force?', 'Stejný tlak, ale píst s dvojnásobným průměrem. Co udělá síla?'),
      t('Four times as large', 'Bude čtyřnásobná'),
      [t('Twice as large', 'Bude dvojnásobná'), t('It stays the same', 'Zůstane stejná'), t('Eight times as large', 'Bude osminásobná')],
      t('The force goes with the area, and the area with the square of the diameter: 2 × 2 = 4.', 'Síla roste s plochou a plocha s druhou mocninou průměru: 2 × 2 = 4.'),
    ),
  },
  {
    id: 'pnu-ports',
    make: (rng) => {
      const [n, right] = pick(rng, [['1', 0], ['4', 1], ['3', 2]] as const);
      const all = [t('Compressed air comes in', 'Přichází do ní stlačený vzduch'), t('It goes to the cylinder', 'Vede k válci'), t('Used air leaves through a silencer', 'Použitý vzduch odchází přes tlumič hluku')];
      return choice(rng, t(`What is port ${n} of a 5/2 valve for?`, `K čemu je přípojka ${n} na ventilu 5/2?`), all[right], all.filter((_, i) => i !== right), t('1 is the supply, 2 and 4 go to the cylinder, 3 and 5 are exhausts, at every maker.', '1 je přívod, 2 a 4 vedou k válci, 3 a 5 jsou odfuky, a to u všech výrobců.'));
    },
  },
  {
    id: 'pnu-name',
    make: (rng) => {
      const [p, k] = pick(rng, [[3, 2], [5, 2], [5, 3], [4, 2]] as const);
      return choice(rng, t(`What does ${p}/${k} say about a valve?`, `Co o ventilu říká ${p}/${k}?`), t(`${p} ports, ${k} positions`, `Přípojky: ${p}, polohy: ${k}`), [t(`${k} ports, ${p} positions`, `Přípojky: ${k}, polohy: ${p}`), t(`${p} bar in, ${k} bar out`, `Dovnitř ${p} bar, ven ${k} bar`), t(`${p} coils, ${k} springs`, `Cívky: ${p}, pružiny: ${k}`)], t('First the ports, then the positions. In the symbol: hose ends and squares.', 'Nejdřív přípojky, pak polohy. Ve značce: konce hadiček a čtverce.'));
    },
  },
  {
    id: 'pnu-meter-out',
    make: (rng) => {
      const out = rng() < 0.5;
      return choice(
        rng,
        out ? t('A cylinder comes out too fast. Both flow controls throttle the air leaving the cylinder. Which screw do you turn in?', 'Válec vyjíždí moc rychle. Oba škrticí ventily brzdí vzduch, který jde z válce ven. Který šroub utáhneš?') : t('A cylinder goes back in too fast. Both flow controls throttle the air leaving the cylinder. Which screw do you turn in?', 'Válec zajíždí moc rychle. Oba škrticí ventily brzdí vzduch, který jde z válce ven. Který šroub utáhneš?'),
        out ? t('The one at the rod side', 'Ten na straně pístnice') : t('The one at the rear', 'Ten vzadu'),
        [out ? t('The one at the rear', 'Ten vzadu') : t('The one at the rod side', 'Ten na straně pístnice'), t('The regulator of the service unit', 'Regulátor na jednotce na úpravu vzduchu')],
        t('You brake the air in front of the piston, so that it runs between two cushions.', 'Brzdíš vzduch před pístem, aby jel mezi dvěma polštáři.'),
      );
    },
  },
  {
    id: 'pnu-rod-side',
    make: (rng) => choice(
      rng,
      t('A double-acting cylinder at 6 bar: which way is it stronger?', 'Dvojčinný válec při 6 bar: kterým směrem je silnější?'),
      t('Out: the air presses on the whole piston', 'Ven: vzduch tlačí na celý píst'),
      [t('In: the air has less room there', 'Dovnitř: vzduch tam má míň místa'), t('Both the same: the pressure is the same', 'Oběma stejně: tlak je stejný')],
      t('On the rod side the rod takes up part of the area: 294 N out, 247 N in for a 25 mm piston.', 'Na straně pístnice zabírá kus plochy pístnice: 294 N ven, 247 N dovnitř u pístu 25 mm.'),
    ),
  },
  {
    id: 'pnu-power-cut',
    make: (rng) => {
      const two = rng() < 0.5;
      const home = t('It goes back to its rest position', 'Vrátí se do klidové polohy');
      const stay = t('It stays where it is', 'Zůstane, kde je');
      return choice(
        rng,
        two ? t('A 5/2 valve with two coils has just been sent over by Y1. The 24 V fails. What does the valve do?', 'Ventil 5/2 se dvěma cívkami právě přestavila Y1. Vypadne 24 V. Co ventil udělá?') : t('A 5/2 valve with one coil is on. The 24 V fails, the air stays. What does the valve do?', 'Ventil 5/2 s jednou cívkou je zapnutý. Vypadne 24 V, vzduch zůstane. Co ventil udělá?'),
        two ? stay : home,
        [two ? home : stay, t('It closes all its ports', 'Zavře všechny přípojky')],
        t('One coil: a home it returns to. Two coils: a memory. Which one is safer depends on the machine.', 'Jedna cívka: domov, kam se vrací. Dvě cívky: paměť. Co je bezpečnější, záleží na stroji.'),
      );
    },
  },
  {
    id: 'pnu-pilot',
    make: (rng) => choice(
      rng,
      t('The LED on the coil is lit, the valve clicks, but the cylinder does not move and the gauge shows 0 bar. Why does the spool not move either?', 'LED na cívce svítí, ventil cvakne, ale válec se nehýbe a manometr ukazuje 0 bar. Proč se nepohne ani šoupátko?'),
      t('The coil only opens a pinhole: the air itself pushes the spool', 'Cívka jen otevře dírku: šoupátko přesune sám vzduch'),
      [t('24 V is too little for the coil', '24 V je pro cívku málo'), t('The silencers are blocked', 'Tlumiče jsou ucpané')],
      t('A pilot-operated valve needs a minimum pressure, 1.5 bar for ours.', 'Nepřímo řízený ventil potřebuje nejmenší tlak, ten náš 1.5 bar.'),
    ),
  },
  {
    id: 'pnu-reed',
    make: (rng) => choice(
      rng,
      t('A cylinder has the reed sensors B1 (in) and B2 (out). Both give 0. What does the PLC know?', 'Válec má jazýčkové snímače B1 (uvnitř) a B2 (venku). Oba dávají 0. Co ví PLC?'),
      t('The rod is somewhere on the way, or stuck there', 'Pístnice je někde na cestě, nebo tam uvázla'),
      [t('The rod is in', 'Pístnice je uvnitř'), t('The valve has no 24 V', 'Ventil nemá 24 V'), t('The rod is out', 'Pístnice je venku')],
      t('Each sensor sees the piston only at its own end. If both stay 0 for too long, something is jammed.', 'Každý snímač vidí píst jen na svém konci. Když jsou oba v 0 moc dlouho, něco se vzpříčilo.'),
    ),
  },
  {
    id: 'pnu-sequence',
    make: (rng) => {
      const [seq, a, b] = pick(rng, [['A+ B+ B− A−', 'B', 'A'], ['A+ B+ A− B−', 'A', 'B']] as const);
      return choice(rng, t(`A machine runs ${seq}. Which cylinder goes back in first?`, `Stroj jede ${seq}. Který válec zajede první?`), a, [b, t('Both together', 'Oba naráz')], t('+ is out, − is in, read from left to right.', '+ je ven, − je dovnitř, čte se zleva doprava.'));
    },
  },
  {
    id: 'pnu-safe',
    make: (rng) => choice(
      rng,
      t('You want to change a hose on a machine. What comes first?', 'Chceš na stroji vyměnit hadičku. Co uděláš nejdřív?'),
      t('Close the shut-off valve so that it lets the air out, and look at the gauge', 'Zavřu uzavírací ventil, který stroj odvzdušní, a podívám se na manometr'),
      [t('Switch the PLC to STOP', 'Přepnu PLC do STOP'), t('Pull the hose quickly, 6 bar is not much', 'Rychle hadičku vytáhnu, 6 bar není moc'), t('Turn the regulator down to 1 bar', 'Stáhnu regulátor na 1 bar')],
      t('A PLC in STOP leaves the air in the hoses. Under pressure a loose hose whips, and a cylinder may move without warning.', 'PLC ve STOP nechá vzduch v hadičkách. Volná hadička pod tlakem šlehá a válec se může bez varování pohnout.'),
    ),
  },
];
