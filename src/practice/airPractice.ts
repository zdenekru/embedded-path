/** The Cabinet's challenges with pneumatic machines (SBX-PLC-32 …). They are part of PLC_PRACTICE. */

import { AIR_CARDS } from '../air/airChallenges';
import { t } from '../i18n';
import { PLC_AIR_CARDS as A } from '../plc/airLevels';
import { MOVES, inside, outside, pair, press } from '../plc/airPlants';
import { FBD_CARDS as F, FB_KITS } from '../plc/fbdChallenges';
import { CARDS, MORE, TIMED } from '../plc/plcChallenges';
import type { Rig } from '../plc/rig';
import type { PlcPracticeDef } from './plcPractice';

const first = (rig: () => Rig): Rig => rig().wait(300).tap('s1');
const { K_TON, K_HOLD, K_SR, K_LOCK } = CARDS;

export const AIR_PRACTICE: PlcPracticeDef[] = [
  {
    id: 'sbx-plc-32',
    after: ['pnu-plc', 'plc-start-warning'],
    title: t('Let the glue take hold', 'Než chytne lepidlo'),
    brief: t('The press glues two plates. START S1 (DI1) sends the rod out with Y1 (DO1). At B2 (DI3) it must press for 2 seconds, counted from the moment it arrives, and only then go back. It may start only from the inside: B1 (DI2).', 'Lis lepí dvě desky. START S1 (DI1) pošle pístnici ven cívkou Y1 (DO1). U B2 (DI3) musí 2 sekundy tlačit, počítáno od chvíle, kdy dojede, a teprve pak se vrátí. Vyjet smí jen zevnitř: B1 (DI2).'),
    success: t('The timer starts with the sensor, not with the button. A slower stroke changes nothing.', 'Časovač spouští snímač, ne tlačítko. Pomalejší zdvih nic nezmění.'),
    knowledge: [K_TON, K_HOLD, A.K_REED],
    plant: press('press', { by: 'button' }),
    pal: TIMED,
    goals: [
      { label: t('START: the rod goes right out.', 'START: pístnice vyjede až na konec.'), met: (rig) => rig().always((r) => inside(r.m), 500) && first(rig).until((r) => outside(r.m), 1500) },
      { label: t('It presses for 2 s, then goes back.', 'Tlačí 2 s a pak se vrátí.'), met: (rig) => { const r = first(rig); return r.until((x) => outside(x.m), 1500) && r.always((x) => outside(x.m), 1850) && r.until((x) => !x.on(1), 350) && r.until((x) => inside(x.m), 1500); } },
      { label: t('One press, one stroke, and the next is just as long.', 'Jeden stisk, jeden zdvih, a další trvá stejně dlouho.'), met: (rig) => { const r = first(rig).wait(8000); if (r.m.out !== 1 || !inside(r.m)) return false; return r.tap('s1').until((x) => outside(x.m), 1500) && r.always((x) => outside(x.m), 1850) && r.until((x) => inside(x.m), 1500) && r.wait(3000).m.out === 2; } },
      { label: t('A press on the way back does not turn it round.', 'Stisk cestou zpátky ho neotočí.'), met: (rig) => { const r = first(rig); return r.until((x) => outside(x.m), 1500) && r.until((x) => x.m.x < 0.7, 3500) && r.tap('s1').wait(4000).m.out === 1 && inside(r.m); } },
    ],
    solve: '(DI1 DI2 | DO1) !T1.Q = DO1\nDI3 TON:T1:2000 =',
  },
  {
    id: 'sbx-plc-33',
    after: ['pnu-clamp-drill'],
    title: t('Up and over', 'Nahoru a pryč'),
    brief: t('Boxes come in at the bottom and leave at the top. START S1 (DI1): the lift A rises with Y1 (DO1) to A1 (DI3), then the pusher B pushes the box off with Y2 (DO2) as far as B1 (DI4). Now the lift goes down first, to A0 (DI2), and only after it the pusher comes back: A+ B+ A− B−.', 'Krabice přijíždějí dole a odjíždějí nahoře. START S1 (DI1): zdvih A vyjede cívkou Y1 (DO1) k A1 (DI3), pak vyhazovač B odsune krabici cívkou Y2 (DO2) až k B1 (DI4). Teď jede nejdřív dolů zdvih, k A0 (DI2), a teprve po něm se vrátí vyhazovač: A+ B+ A− B−.'),
    success: t('Here every step looks different to the sensors, so no memory bit is needed. That is why the order of moves is worth a thought.', 'Tady vypadá každý krok pro snímače jinak, takže bit paměti není potřeba. Proto se vyplatí o pořadí pohybů přemýšlet.'),
    knowledge: [A.K_MOVES, K_SR, K_LOCK],
    plant: pair('lift', 'lift'),
    pal: MORE,
    mem: true,
    goals: [
      { label: t('A+ B+ A− B−, in that order.', 'A+ B+ A− B−, v tomhle pořadí.'), met: (rig) => { const r = first(rig).wait(6000); return r.m.seq === MOVES.lift && r.m.done === 1; } },
      { label: t('No box gets stuck: each waits for the other.', 'Žádná krabice se nezasekne: jeden čeká na druhého.'), met: (rig) => { const r = first(rig).wait(6000); return r.m.done > 0 && !r.m.bad; } },
      { label: t('One press, one box; then the next.', 'Jeden stisk, jedna krabice; pak další.'), met: (rig) => { const r = first(rig).wait(10000); return r.m.done === 1 && r.tap('s1').wait(6000).m.done === 2 && !r.m.bad; } },
    ],
    solve: 'DI1 DI2 !DO2 = S:DO1\nDO1 DI3 = S:DO2\nDI4 = R:DO1\nDI4 DI2 = R:DO2',
  },
  {
    id: 'sbx-plc-34',
    after: ['pnu-shuttle', 'fbd-boxes'],
    lang: 'fbd',
    title: t('Three strokes, please', 'Třikrát, prosím'),
    brief: t('A stamp needs three strokes to come out sharp. One press on START S1 (DI1): the rod goes out and back three times, Y1 (DO1), from B1 (DI2) to B2 (DI3), and then rests inside. In function blocks, with a counter.', 'Aby byl otisk razítka ostrý, potřebuje tři zdvihy. Jeden stisk START S1 (DI1): pístnice třikrát vyjede a vrátí se, Y1 (DO1), od B1 (DI2) k B2 (DI3), a pak stojí uvnitř. Ve funkčních blocích, s čítačem.'),
    success: t('One flip-flop for the job, one for the stroke, and a counter that ends it.', 'Jeden klopný obvod na úkol, jeden na zdvih a čítač, který to ukončí.'),
    knowledge: [F.K_COUNTB, F.K_FLIP, A.K_REED],
    plant: press('press', { by: 'button' }),
    pal: [],
    fbs: FB_KITS.C1,
    goals: [
      { label: t('One press: exactly three strokes, then it rests inside.', 'Jeden stisk: přesně tři zdvihy, pak stojí uvnitř.'), met: (rig) => { const r = first(rig).wait(10000); return r.m.out === 3 && inside(r.m); } },
      { label: t('Every stroke goes from end to end.', 'Každý zdvih je od konce ke konci.'), met: (rig) => { const r = first(rig).wait(10000); return r.m.out > 1 && !r.m.short; } },
      { label: t('The next press makes three again.', 'Další stisk udělá zase tři.'), met: (rig) => { const r = first(rig).wait(8000); return r.m.out === 3 && r.tap('s1').wait(10000).m.out === 6 && inside(r.m); } },
    ],
    solve: 'r RS DI1 e\nc CTU:3 DI3 !r\ne AND c DI2\ns AND r DI2 !c\ny RS s DI3\n=DO1 y', // i18n-ignore (program text)
  },
  {
    id: 'sbx-plc-35',
    after: ['pnu-plc', 'plc-start-warning', 'plc-alarm'],
    title: t('It did not arrive', 'Nedojela'),
    brief: t('Sometimes a part jams under the press. A good stroke takes less than a second. If the rod is not at B2 (DI3) 2 seconds after it set off, it must go back and the horn P1 (DO2) sounds until S4 (DI4) is pressed. Until then START S1 (DI1) does nothing. B1 (DI2) is “in”, Y1 (DO1) the valve.', 'Pod lisem se občas vzpříčí díl. Dobrý zdvih trvá míň než sekundu. Když pístnice není 2 sekundy po rozjezdu u B2 (DI3), musí se vrátit a houkačka P1 (DO2) houká, dokud nestiskneš S4 (DI4). Do té doby START S1 (DI1) nic nedělá. B1 (DI2) je „uvnitř“, Y1 (DO1) ventil.'),
    success: t('A machine that waits for a sensor should also know how long to wait.', 'Stroj, který čeká na snímač, by měl taky vědět, jak dlouho.'),
    knowledge: [K_TON, K_SR, A.K_REED, AIR_CARDS.K_FORCE],
    plant: press('press-jam', { by: 'button', alarm: true }),
    pal: TIMED,
    mem: true,
    goals: [
      { label: t('A good part: one stroke, no horn.', 'Dobrý díl: jeden zdvih, houkačka mlčí.'), met: (rig) => { const r = first(rig); return r.always((x) => !x.on(2), 5000) && r.m.out === 1 && inside(r.m); } },
      { label: t('Jammed: back after 2 s, and the horn sounds.', 'Vzpříčený díl: po 2 s zpátky a houkačka houká.'), met: (rig) => { const r = rig().set('jam', 1).wait(300).set('s1', 1).wait(100).set('s1', 0); return r.always((x) => x.on(1) && !x.on(2), 1700) && r.wait(300).on(2) && !r.on(1) && inside(r.wait(1500).m) && r.always((x) => x.on(2) && !x.on(1), 3000); } },
      { label: t('START does nothing until S4; then it works again.', 'START nedělá nic, dokud nestiskneš S4; pak zase funguje.'), met: (rig) => { const r = rig().set('jam', 1).wait(300).tap('s1').wait(4000).set('jam', 0).tap('s1').wait(300); return inside(r.m) && r.on(2) && !r.on(1) && !r.tap('s4').wait(200).on(2) && r.tap('s1').wait(3000).m.out === 1 && inside(r.m) && !r.on(2); } },
    ],
    solve: '(DI1 DI2 | DO1) !DI3 !M1 = DO1\nDO1 TON:T1:2000 = S:M1\nDI4 = R:M1\nM1 = DO2',
  },
];
