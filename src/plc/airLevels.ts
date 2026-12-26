/** The levels of the Pneumatics hexes with a PLC in front of the valves. Those about the air itself: src/air/airChallenges.ts. */

import { AIR_CARDS } from '../air/airChallenges';
import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { MOVES, inside, outside, pair, press } from './airPlants';
import type { ElType } from './ladder';
import type { PlcChallengeDef } from './plcChallenges';
import type { Rig } from './rig';

export const K_REED: KnowledgeCard = {
  title: t('Is the rod really there?', 'Je tam pístnice doopravdy?'),
  html: t(
    '<p>A valve that has switched does not mean a rod that has arrived: the air may be off, a part may be jammed. So a cylinder gets a <b>reed sensor</b> at each end, clipped to the barrel. The piston carries a <b>magnet</b>; when it is under the sensor, the contact closes and its LED lights: <b>1</b> on the input.</p><p>A program for a machine waits for <b>sensors</b>, not for time: B1 says “in”, B2 says “out”, and between them neither does. A real one: SME-8M-DS-24V-K-2,5-OE.</p>',
    '<p>Když ventil přepnul, neznamená to, že pístnice dojela: vzduch může být zavřený, díl se mohl vzpříčit. Válec proto dostane na každý konec <b>jazýčkový snímač</b>, připnutý na plášť. Píst nese <b>magnet</b>; když je pod snímačem, kontakt sepne a rozsvítí se jeho LED: na vstupu je <b>1</b>.</p><p>Program stroje čeká na <b>snímače</b>, ne na čas: B1 říká „uvnitř“, B2 „venku“ a mezi nimi ani jeden. Skutečný: SME-8M-DS-24V-K-2,5-OE.</p>',
  ),
  wiki: 'Reed_switch',
};
export const K_TWO_COILS: KnowledgeCard = {
  title: t('Two coils: a valve that remembers', 'Dvě cívky: ventil, který si pamatuje'),
  html: t(
    '<p>A valve with one coil (VUVS-LK20-M52-AD-G18-1C1-S) goes home when the 24 V goes. One with <b>two coils</b> (VUVS-LK20-B52-D-G18-1C1-S) has no home: a short pulse on Y1 sends it over, a pulse on Y2 brings it back, and in between it <b>stays where it is</b>, even without power.</p><p>It is an SR flip-flop made of metal. Two rules: <b>never both coils at once</b>, and do not leave a coil on longer than needed.</p>',
    '<p>Ventil s jednou cívkou (VUVS-LK20-M52-AD-G18-1C1-S) jde domů, jakmile zmizí 24 V. Ten se <b>dvěma cívkami</b> (VUVS-LK20-B52-D-G18-1C1-S) domov nemá: krátký impulz na Y1 ho přestaví, impulz na Y2 ho vrátí a mezi tím <b>zůstane, kde je</b>, i bez proudu.</p><p>Je to klopný obvod SR z kovu. Dvě pravidla: <b>nikdy obě cívky naráz</b> a nenechávat cívku zapnutou déle, než je potřeba.</p>',
  ),
  wiki: 'Solenoid_valve',
};
export const K_MOVES: KnowledgeCard = {
  title: 'A+ B+ B− A−', // i18n-ignore (notation)
  html: t(
    '<p>Machines with several cylinders are written down like this: a letter for each cylinder, <b>+</b> for out and <b>−</b> for in. <b>A+ B+ B− A−</b>: clamp, drill down, drill up, unclamp. A0 is the sensor that says A is in, A1 the one that says it is out.</p><p>The trouble with this one: between B+ and B− the sensors look the <b>same</b> as before. Clamp closed, drill up: is the hole still to come or already there? Only a <b>memory bit</b> knows.</p>',
    '<p>Stroje s několika válci se zapisují takhle: každý válec má písmeno, <b>+</b> znamená ven a <b>−</b> dovnitř. <b>A+ B+ B− A−</b>: upnout, vrták dolů, vrták nahoru, povolit. A0 je snímač, který hlásí A uvnitř, A1 ten, který hlásí A venku.</p><p>Tahle posloupnost má háček: před B+ a po B− vypadají snímače <b>stejně</b>. Upnuto, vrták nahoře: díra teprve bude, nebo už je? To ví jen <b>bit paměti</b>.</p>',
  ),
  wiki: 'Sequential_function_chart',
};
export const PLC_AIR_CARDS = { K_REED, K_TWO_COILS, K_MOVES };

const first = (rig: () => Rig): Rig => rig().wait(300).tap('s1');

/** `cards`, `base`, `more`: those of the ladder levels. */
export function airLevels(cards: Record<'K_HOLD' | 'K_LOCK' | 'K_SR' | 'K_ANDOR', KnowledgeCard>, base: ElType[], more: ElType[]): PlcChallengeDef[] {
  return [
    {
      id: 'pnu-plc',
      title: t('Out, and back by itself', 'Ven a sám zpátky'),
      brief: t('Now a PLC works the valve. A press on START S1 (DI1) sends the rod of the press out: coil Y1 (DO1). When it arrives at B2 (DI3) it goes back by itself. It may start only from the inside, when B1 (DI2) sees it, so a press on its way back changes nothing.', 'Ventil teď ovládá PLC. Stisk START S1 (DI1) pošle pístnici lisu ven: cívka Y1 (DO1). Jakmile dojede k B2 (DI3), sama se vrátí. Vyjet smí jen zevnitř, když ji vidí B1 (DI2), takže stisk cestou zpátky nic nezmění.'),
      success: t('The sensor ends the stroke, not a guess about how long it takes.', 'Zdvih ukončí snímač, ne odhad, jak dlouho asi trvá.'),
      knowledge: [K_REED, cards.K_HOLD, AIR_CARDS.K_PILOT, cards.K_ANDOR],
      plant: press('press', { by: 'button' }),
      pal: base,
      goals: [
        { label: t('Nothing pressed: the rod stays in.', 'Nic nestiskneš: pístnice zůstane uvnitř.'), met: (rig) => rig().always((r) => !r.on(1) && inside(r.m), 1500) && first(rig).on(1) },
        { label: t('A short press: all the way out to B2, then back in.', 'Krátký stisk: až na konec k B2 a pak zpátky dovnitř.'), met: (rig) => { const r = first(rig); return r.until((x) => outside(x.m), 1500) && r.until((x) => inside(x.m), 1500) && !r.m.short; } },
        { label: t('One press, one stroke.', 'Jeden stisk, jeden zdvih.'), met: (rig) => { const r = first(rig).wait(5000); return r.m.out === 1 && inside(r.m) && r.tap('s1').wait(3000).m.out === 2; } },
        { label: t('A press on the way back does not turn it round.', 'Stisk cestou zpátky ho neotočí.'), met: (rig) => { const r = first(rig); return r.until((x) => outside(x.m), 1500) && r.until((x) => x.m.x < 0.7, 1500) && r.tap('s1').wait(2000).m.out === 1 && inside(r.m) && !r.m.short; } },
      ],
      solve: '(DI1 DI2 | DO1) !DI3 = DO1',
    },
    {
      id: 'pnu-bistable',
      title: t('A pulse is enough', 'Stačí impulz'),
      brief: t('This valve has two coils and stays where it was sent. S1 (DI1) sends the rod out through Y1 (DO1), S2 (DI2) brings it back through Y2 (DO2). Never give both coils 24 V at once, and switch a coil off once the rod has arrived: B1 (DI3) in, B2 (DI4) out.', 'Tenhle ventil má dvě cívky a zůstane, kam ho pošleš. S1 (DI1) pošle pístnici ven přes Y1 (DO1), S2 (DI2) ji vrátí přes Y2 (DO2). Nikdy nedávej 24 V oběma cívkám naráz a cívku vypni, jakmile pístnice dojede: B1 (DI3) uvnitř, B2 (DI4) venku.'),
      success: t('No holding in the program: the valve itself remembers.', 'V programu se nic nedrží: pamatuje si to sám ventil.'),
      knowledge: [K_TWO_COILS, cards.K_LOCK, K_REED],
      plant: press('press-two', { by: 'two' }),
      pal: base,
      goals: [
        { label: t('A short press on S1: out, and it stays out.', 'Krátký stisk S1: ven a zůstane venku.'), met: (rig) => { const r = first(rig); return r.wait(3000).m.out === 1 && outside(r.m); } },
        { label: t('A short press on S2: in, and it stays in.', 'Krátký stisk S2: dovnitř a zůstane uvnitř.'), met: (rig) => { const r = first(rig).wait(2000).tap('s2').wait(3000); return r.m.out === 1 && inside(r.m); } },
        { label: t('Both held together, whichever comes first: never both coils.', 'Obě naráz, ať přijde první kterékoli: nikdy obě cívky.'), met: (rig) => [['s1', 's2'], ['s2', 's1']].every(([a, b]) => [0, 1].every((out) => { const r = rig().wait(100); if (out) r.tap('s1').wait(2000); r.set(a, 1).wait(200).set(b, 1).wait(1500).set(a, 0).wait(500); return !r.m.both; })) && first(rig).wait(2000).m.out === 1 },
        { label: t('A button kept down: the coil goes off when the rod is there.', 'Tlačítko držíš dál: cívka se vypne, když je pístnice na místě.'), met: (rig) => { const r = rig().wait(100).set('s1', 1).wait(2000); return outside(r.m) && !r.on(1) && inside(r.set('s1', 0).set('s2', 1).wait(2000).m) && !r.on(2); } },
      ],
      solve: 'DI1 !DI2 !DI4 = DO1\nDI2 !DI1 !DI3 = DO2',
    },
    {
      id: 'pnu-shuttle',
      title: t('Back and forth', 'Sem a tam'),
      brief: t('A cylinder rocks a tub of paint. While the switch S1 (DI1) is at I, the rod runs from end to end without a break: at B1 (DI2) it turns out, at B2 (DI3) it turns back. Turned to 0, it finishes the stroke and stops inside. The valve has one coil, Y1 (DO1).', 'Válec kolébá vanu s barvou. Dokud je přepínač S1 (DI1) v poloze I, jezdí pístnice bez přestávky od konce ke konci: u B1 (DI2) se otočí ven, u B2 (DI3) zpátky. Po přepnutí na 0 zdvih dokončí a zastaví uvnitř. Ventil má jednu cívku, Y1 (DO1).'),
      success: t('One end sets, the other resets. In between the memory knows which way it goes.', 'Jeden konec nastaví, druhý nuluje. Mezi nimi si paměť pamatuje, kterým směrem se jede.'),
      knowledge: [K_REED, cards.K_SR, cards.K_HOLD],
      plant: press('press-shuttle', { by: 'switch' }),
      pal: more,
      goals: [
        { label: t('At I: stroke after stroke, more than five in 10 s.', 'V poloze I: zdvih za zdvihem, za 10 s víc než pět.'), met: (rig) => rig().set('s1', 1).wait(10000).m.out > 5 },
        { label: t('It turns only at the ends.', 'Otáčí se jen na koncích.'), met: (rig) => { const r = rig().set('s1', 1).wait(10000); return r.m.out > 2 && !r.m.short; } },
        { label: t('Back to 0 at any moment: it finishes and rests inside.', 'Zpátky na 0 v kteroukoli chvíli: dokončí zdvih a stojí uvnitř.'), met: (rig) => [300, 1000, 1700, 2100].every((ms) => { const r = rig().set('s1', 1).wait(ms).set('s1', 0).wait(2500); const n = r.m.out; return n > 0 && !r.m.short && r.always((x) => inside(x.m), 1500) && r.m.out === n; }) },
      ],
      solve: 'DI1 DI2 = S:DO1\nDI3 = R:DO1',
    },
    {
      id: 'pnu-clamp-drill',
      title: 'A+ B+ B− A−', // i18n-ignore (notation)
      brief: t('Two cylinders, one after the other. START S1 (DI1): A clamps with Y1 (DO1) until A1 (DI2) sees it. Then B with the drill goes down with Y2 (DO2) to B1 (DI4) and up again to B0 (DI3). Only then may A let go. One press makes one piece.', 'Dva válce, jeden po druhém. START S1 (DI1): A upne cívkou Y1 (DO1), dokud ho neuvidí A1 (DI2). Pak B s vrtákem sjede cívkou Y2 (DO2) dolů k B1 (DI4) a zase nahoru k B0 (DI3). Teprve potom smí A povolit. Jeden stisk udělá jeden kus.'),
      success: t('Four steps and one bit that knows whether the hole is there. Bigger machines have only more steps.', 'Čtyři kroky a jeden bit, který ví, jestli už je díra hotová. Větší stroje mají jen víc kroků.'),
      knowledge: [K_MOVES, cards.K_SR, K_REED, AIR_CARDS.K_REST],
      plant: pair('clamp-drill', 'drill'),
      pal: more,
      mem: true,
      goals: [
        { label: t('START: clamp, down, up, let go, in that order.', 'START: upnout, dolů, nahoru, povolit, v tomhle pořadí.'), met: (rig) => { const r = first(rig).wait(6000); return r.m.seq === MOVES.drill && r.m.done === 1; } },
        { label: t('The clamp holds all the time the drill is down.', 'Upínač drží po celou dobu, co je vrták dole.'), met: (rig) => { const r = first(rig).wait(6000); return r.m.done > 0 && !r.m.bad; } },
        { label: t('One press, one piece; the next press makes the next one.', 'Jeden stisk, jeden kus; další stisk udělá další.'), met: (rig) => { const r = first(rig).wait(12000); return r.m.done === 1 && r.tap('s1').wait(6000).m.done === 2 && !r.m.bad; } },
        { label: t('A press in the middle disturbs nothing.', 'Stisk uprostřed ničemu nevadí.'), met: (rig) => [900, 1500, 1900].every((ms) => { const r = first(rig).wait(ms).tap('s1').wait(7000); return r.m.done === 1 && r.m.seq === MOVES.drill && !r.m.bad; }) },
      ],
      solve: 'DI1 DI3 !M1 = S:DO1\nDO1 DI2 !M1 = S:DO2\nDI4 = S:M1 R:DO2\nM1 DI3 = R:DO1\n!DO1 !DI2 = R:M1',
    },
  ];
}
