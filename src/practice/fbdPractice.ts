/** The Cabinet's challenges in Function Blocks (SBX-PLC-24 …). They are part of PLC_PRACTICE. */

import { t } from '../i18n';
import { FBD_CARDS as K, FB_KITS } from '../plc/fbdChallenges';
import { panel } from '../plc/plants';
import type { PlcChallengeDef } from '../plc/plcChallenges';
import type { Rig } from '../plc/rig';
import type { PlcPracticeDef } from './plcPractice';

const lit = (r: Rig): string => r.out.map((on, i) => (on ? i + 1 : '')).join('');

export function fbdPractice(known: PlcChallengeDef[]): PlcPracticeDef[] {
  const same = (id: string): Pick<PlcChallengeDef, 'plant' | 'goals'> => {
    const d = known.find((x) => x.id === id)!;
    return { plant: d.plant, goals: d.goals };
  };
  const base = { lang: 'fbd' as const, pal: [] };
  return [
    {
      ...base,
      ...same('sbx-plc-17'),
      id: 'sbx-plc-24',
      after: ['fbd-airlock'],
      title: t('The vote, drawn', 'Hlasování v krabičkách'),
      brief: t('Three smoke detectors S1–S3 (DI1–DI3) watch one hall. One alone may be wrong, so the siren P1 (DO1) sounds only when at least two of them report smoke. This time in blocks.', 'Halu hlídají tři hlásiče kouře S1–S3 (DI1–DI3). Jeden sám se může mýlit, takže siréna P1 (DO1) houká, až když kouř hlásí aspoň dva z nich. Tentokrát v blocích.'),
      success: t('Three ANDs, one for each pair, into one OR.', 'Tři AND, pro každou dvojici jeden, do jednoho OR.'),
      knowledge: [K.K_GATES, K.K_FBD],
      fbs: FB_KITS.G2,
      solve: 'a AND DI1 DI2\nb AND DI1 DI3\nc AND DI2 DI3\nd OR a b c\n=DO1 d', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'sbx-plc-25',
      after: ['fbd-alarm'],
      title: t('Three speeds, one at a time', 'Tři rychlosti, vždy jen jedna'),
      brief: t('A cooker hood with a button for each speed: S1, S2, S3 (DI1–DI3) choose K1, K2, K3 (DO1–DO3). A press switches its own speed on and the other two off. S4 (DI4) switches everything off.', 'Digestoř s tlačítkem na každou rychlost: S1, S2, S3 (DI1–DI3) volí K1, K2, K3 (DO1–DO3). Stisk zapne svou rychlost a ostatní dvě vypne. S4 (DI4) vypne všechno.'),
      success: t('Every button is the Set of one and the Reset of the others. Old radios did it with springs.', 'Každé tlačítko je Set pro jednu a Reset pro ostatní. Stará rádia to dělala pružinami.'),
      knowledge: [K.K_FLIP, K.K_GATES],
      plant: panel('sbx-25', t('Cooker hood', 'Digestoř'), [...[1, 2, 3].map((n) => ({ sym: `S${n}`, name: t(`speed ${n}`, `rychlost ${n}`), kind: 'button' as const, tint: 'white' as const })), { sym: 'S4', name: t('off', 'vypnout'), kind: 'button', tint: 'black' }], [1, 2, 3].map((n) => ({ sym: `K${n}`, name: t(`speed ${n}`, `rychlost ${n}`), kind: 'fan' as const }))),
      fbs: FB_KITS.G3,
      goals: [
        { label: t('A press starts its speed, and it stays.', 'Stisk zapne svou rychlost a ta zůstane.'), met: (rig) => [1, 2, 3].every((n) => { const r = rig(); return lit(r) === '' && lit(r.tap(`i${n}`).wait(1000)) === String(n); }) },
        { label: t('Another press changes over, in any order.', 'Další stisk přepne, v jakémkoli pořadí.'), met: (rig) => { const r = rig(); return [1, 3, 2, 1, 2, 3, 3, 1].every((n) => lit(r.tap(`i${n}`)) === String(n)); } },
        { label: t('S4 switches any of them off.', 'S4 vypne kteroukoli z nich.'), met: (rig) => { const r = rig(); return [1, 2, 3].every((n) => lit(r.tap(`i${n}`)) === String(n) && lit(r.tap('i4').wait(300)) === ''); } },
      ],
      solve: 'a OR DI2 DI3 DI4\nb RS DI1 a\n=DO1 b\nc OR DI1 DI3 DI4\nd RS DI2 c\n=DO2 d\ne OR DI1 DI2 DI4\nf RS DI3 e\n=DO3 f',
    },
    {
      ...base,
      id: 'sbx-plc-26',
      after: ['fbd-toggle', 'fbd-run-on'],
      title: t('A short press, a long press', 'Krátký stisk, dlouhý stisk'),
      brief: t('One button S1 (DI1) for two lights. A short press, let go within a second, changes the ceiling light H1 (DO1). Held for a full second it changes the bedside light H2 (DO2), and letting go then does nothing more.', 'Jedno tlačítko S1 (DI1) pro dvě světla. Krátký stisk, puštěný do sekundy, změní stropní světlo H1 (DO1). Když ho podržíš celou sekundu, změní se lampička H2 (DO2) a puštění už pak neudělá nic.'),
      success: t('The short press is known only when it ends, the long one while it lasts.', 'Krátký stisk se pozná, až když skončí, dlouhý, ještě když trvá.'),
      knowledge: [K.K_EDGEB, K.K_TIMEB, K.K_CHAIN],
      plant: panel('sbx-26', t('Bedroom', 'Ložnice'), [{ sym: 'S1', name: t('short / long', 'krátce / dlouze'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('ceiling', 'strop'), kind: 'lamp', tint: 'yellow' }, { sym: 'H2', name: t('bedside', 'lampička'), kind: 'lamp', tint: 'yellow' }]),
      fbs: FB_KITS.T2,
      goals: [
        { label: t('Short presses: only H1 changes, each time.', 'Krátké stisky: mění se jen H1, a to pokaždé.'), met: (rig) => { const r = rig(); return ['1', '', '1', ''].every((want, i) => lit(r.tap('i1', 100 + i * 200).wait(300)) === want); } },
        { label: t('Held for a second: H2 changes while you hold.', 'Podržení na sekundu: H2 se změní, ještě když držíš.'), met: (rig) => { const r = rig().set('i1', 1); return r.always((x) => lit(x) === '', 900) && lit(r.wait(200)) === '2' && r.always((x) => lit(x) === '2', 2000); } },
        { label: t('Letting go after a long press changes nothing.', 'Puštění po dlouhém stisku nezmění nic.'), met: (rig) => { const r = rig().tap('i1', 2000); return r.always((x) => lit(x) === '2', 1000) && lit(r.tap('i1').wait(200)) === '12' && lit(r.tap('i1', 1500).wait(200)) === '1'; } },
      ],
      solve: 'a TON:1000 DI1\nb R_TRIG a\nc XOR b DO2\n=DO2 c\nd TOF:100 a\ne F_TRIG DI1\nf AND e !d\ng XOR f DO1\n=DO1 g', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'sbx-plc-27',
      after: ['fbd-pulse', 'fbd-alarm'],
      title: t('Both hands, at once', 'Obě ruce naráz'),
      brief: t('A press that nobody can trick with a brick on one button. K1 (DO1) runs only while S1 (DI1) and S2 (DI2) are both held, and only if the second was pressed within half a second of the first. Let go of either and it stops, until both have been let go and pressed again.', 'Lis, který nikdo neošidí cihlou na jednom tlačítku. K1 (DO1) běží, jen dokud držíš S1 (DI1) i S2 (DI2), a jen když druhé přišlo do půl sekundy po prvním. Pustíš kterékoli a zastaví se, dokud obě nepustíš a nestiskneš znovu.'),
      success: t('This is what a two-hand relay does. On a real press it must be one with a safety certificate, not a program like this.', 'Tohle dělá dvouruční relé. Na skutečném lisu to musí být relé s bezpečnostním certifikátem, ne takovýhle program.'),
      knowledge: [K.K_TIMEB, K.K_FLIP, K.K_GATES],
      plant: panel('sbx-27', t('Press', 'Lis'), [{ sym: 'S1', name: t('left hand', 'levá ruka'), kind: 'button' }, { sym: 'S2', name: t('right hand', 'pravá ruka'), kind: 'button' }], [{ sym: 'K1', name: t('press', 'lis'), kind: 'motor' }]),
      fbs: FB_KITS.T3,
      goals: [
        { label: t('Both within 0.5 s: it runs while both are held.', 'Obě do 0.5 s: běží, dokud držíš obě.'), met: (rig) => [['i1', 'i2'], ['i2', 'i1']].every(([a, b]) => { const r = rig().set(a, 1).wait(350); return !r.on(1) && r.set(b, 1).wait(50).on(1) && r.always((x) => x.on(1), 3000) && !r.set(a, 0).wait(50).on(1); }) },
        { label: t('Second hand too late: nothing.', 'Druhá ruka pozdě: nic.'), met: (rig) => [['i1', 'i2'], ['i2', 'i1']].every(([a, b]) => { const r = rig().set(a, 1).wait(700).set(b, 1); return r.always((x) => !x.on(1), 2000) && r.set(a, 0).set(b, 0).wait(200).set(a, 1).set(b, 1).wait(50).on(1); }) },
        { label: t('One let go and pressed again: nothing, until both were let go.', 'Jedno pustíš a zmáčkneš znovu: nic, dokud nepustíš obě.'), met: (rig) => { const r = rig().set('i1', 1).set('i2', 1).wait(1000); return r.on(1) && r.set('i2', 0).wait(200).set('i2', 1).always((x) => !x.on(1), 1500) && r.set('i1', 0).set('i2', 0).wait(200).set('i1', 1).set('i2', 1).wait(50).on(1); } },
      ],
      solve: 'a OR DI1 DI2\nb TP:500 a\nc AND DI1 DI2\nd AND b c\ne RS d !c\n=DO1 e', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'sbx-plc-28',
      after: ['fbd-belts', 'fbd-start-stop'],
      title: t('Star, then delta', 'Hvězda, pak trojúhelník'),
      brief: t('A big motor starts gently in star and then changes over to delta. START S1 (DI1): the main contactor K1 (DO1) and the star K2 (DO2) pull in. After 4 seconds K2 drops, and 0.3 seconds later the delta K3 (DO3) pulls in. K2 and K3 together would be a short circuit. STOP S2 (DI2, NC) switches all off.', 'Velký motor se rozbíhá zlehka do hvězdy a pak přepne do trojúhelníku. START S1 (DI1): sepnou hlavní stykač K1 (DO1) a hvězda K2 (DO2). Po 4 sekundách K2 odpadne a o 0.3 sekundy později sepne trojúhelník K3 (DO3). K2 a K3 naráz by byl zkrat. STOP S2 (DI2, NC) vypne všechno.'),
      success: t('Two timers in a row: one to run up, one for the pause. In a real cabinet K2 and K3 also lock each other out with their contacts.', 'Dva časovače za sebou: jeden na rozběh, druhý na pauzu. Ve skutečném rozvaděči se K2 a K3 navíc blokují svými kontakty.'),
      knowledge: [K.K_CHAIN, K.K_TIMEB, K.K_LOOP],
      plant: panel('sbx-28', t('Big motor', 'Velký motor'), [{ sym: 'S1', name: 'START', kind: 'button' }, { sym: 'S2', name: 'STOP', kind: 'button', nc: true }], [{ sym: 'K1', name: t('main', 'hlavní'), kind: 'motor' }, { sym: 'K2', name: t('star', 'hvězda'), kind: 'lamp', tint: 'yellow' }, { sym: 'K3', name: t('delta', 'trojúhelník'), kind: 'lamp' }]), // i18n-ignore (START, STOP)
      fbs: FB_KITS.T3,
      goals: [
        { label: t('START: K1 and K2 for 4 s.', 'START: K1 a K2 na 4 s.'), met: (rig) => { const r = rig().wait(50); return lit(r) === '' && lit(r.tap('i1')) === '12' && r.always((x) => lit(x) === '12', 3700); } },
        { label: t('Then a pause of 0.3 s, then K1 and K3.', 'Pak pauza 0.3 s, pak K1 a K3.'), met: (rig) => { const r = rig().tap('i1'); return r.until((x) => !x.on(2), 5000) && r.always((x) => lit(x) === '1', 230) && lit(r.wait(150)) === '13' && r.always((x) => lit(x) === '13', 5000); } },
        { label: t('STOP switches all off at any moment, and START begins with the star again.', 'STOP kdykoli vypne všechno a START začíná zase hvězdou.'), met: (rig) => [1000, 4200, 7000].every((ms) => { const r = rig().tap('i1').wait(ms); return r.on(1) && lit(r.tap('i2')) === '' && r.always((x) => lit(x) === '', 1000) && lit(r.tap('i1')) === '12'; }) },
      ],
      solve: 'a OR DI1 b\nb AND a DI2\n=DO1 b\nc TON:4000 b\nd AND b !c\n=DO2 d\ne TON:300 c\n=DO3 e', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'sbx-plc-29',
      after: ['fbd-boxes', 'fbd-pulse'],
      title: t('Layer upon layer', 'Vrstvu na vrstvu'),
      brief: t('A robot lays boxes on a pallet, B1 (DI1) sees each one. After every 4 boxes a layer is full and the lift Y1 (DO1) lowers the pallet for 1 second. After 3 layers H2 (DO2) says PALLET FULL. S3 (DI2) means a new pallet: all counting starts again.', 'Robot skládá krabice na paletu a B1 (DI1) každou vidí. Po každých 4 krabicích je vrstva plná a zdvih Y1 (DO1) paletu na 1 sekundu spouští. Po 3 vrstvách H2 (DO2) hlásí PLNÁ PALETA. S3 (DI2) znamená novou paletu: počítá se zase od začátku.'),
      success: t('The first counter counts boxes and clears itself, the second counts how often it did.', 'První čítač počítá krabice a sám se nuluje, druhý počítá, kolikrát to udělal.'),
      knowledge: [K.K_COUNTB, K.K_RING, K.K_TIMEB],
      plant: panel('sbx-29', t('Pallet', 'Paleta'), [{ sym: 'B1', name: t('box', 'krabice'), kind: 'button', tint: 'white' }, { sym: 'S3', name: t('new pallet', 'nová paleta'), kind: 'button', tint: 'blue' }], [{ sym: 'Y1', name: t('lift down', 'zdvih dolů'), kind: 'motor' }, { sym: 'H2', name: t('pallet full', 'plná paleta'), kind: 'lamp', tint: 'yellow' }]),
      fbs: FB_KITS.C1,
      goals: [
        { label: t('Every fourth box: the lift runs for 1 s.', 'Každá čtvrtá krabice: zdvih běží 1 s.'), met: (rig) => { const r = rig(); for (let k = 0; k < 2; k++) { for (let i = 0; i < 3; i++) if (r.tap('i1').on(1)) return false; r.set('i1', 1).wait(30); if (!r.on(1) || !r.set('i1', 0).always((x) => x.on(1), 850) || r.wait(250).on(1)) return false; } return true; } },
        { label: t('Twelve boxes: H2, and not one earlier.', 'Dvanáct krabic: H2, a ani o jednu dřív.'), met: (rig) => { const r = rig(); for (let i = 0; i < 11; i++) if (r.tap('i1').wait(300).on(2)) return false; return r.tap('i1').on(2) && r.always((x) => x.on(2), 2000); } },
        { label: t('New pallet: boxes and layers both start from zero.', 'Nová paleta: krabice i vrstvy začínají od nuly.'), met: (rig) => { const r = rig(); for (let i = 0; i < 6; i++) r.tap('i1').wait(300); r.wait(1000).tap('i2').wait(100); for (let i = 0; i < 3; i++) if (r.tap('i1').wait(300).on(1)) return false; if (!r.tap('i1').on(1)) return false; for (let i = 0; i < 7; i++) if (r.tap('i1').wait(300).on(2)) return false; return r.tap('i1').on(2) && !r.wait(1200).tap('i2').on(2); } },
      ],
      solve: 'a OR b DI2\nb CTU:4 DI1 a\nc TP:1000 b\n=DO1 c\nd CTU:3 b DI2\n=DO2 d',
    },
    {
      ...base,
      id: 'sbx-plc-30',
      after: ['fbd-level'],
      title: t('Just right', 'Tak akorát'),
      brief: t('The knob R1 (AI1) plays the pressure in a tyre. Below 4 V H1 (DO1, yellow) is lit: too little. From 4 V to 6 V H2 (DO2, green): just right. Above 6 V H3 (DO3, red): too much. Always exactly one light.', 'Potenciometr R1 (AI1) hraje tlak v pneumatice. Pod 4 V svítí H1 (DO1, žlutá): málo. Od 4 V do 6 V H2 (DO2, zelená): tak akorát. Nad 6 V H3 (DO3, červená): moc. Vždycky svítí právě jedna.'),
      success: t('A window comparator: two comparisons, and “neither of them” in the middle.', 'Okénkový komparátor: dvě porovnání a uprostřed „ani jedno“.'),
      knowledge: [K.K_NUMB, K.K_GATES],
      plant: panel('sbx-30', t('Tyre', 'Pneumatika'), [], [{ sym: 'H1', name: t('too little', 'málo'), kind: 'lamp', tint: 'yellow' }, { sym: 'H2', name: t('just right', 'akorát'), kind: 'lamp' }, { sym: 'H3', name: t('too much', 'moc'), kind: 'lamp', tint: 'red' }], { knob: { sym: 'R1', name: t('pressure', 'tlak') } }),
      fbs: FB_KITS.N1,
      goals: [
        { label: t('Too little and too much: only H1, only H3.', 'Málo a moc: jen H1, jen H3.'), met: (rig) => { const r = rig(); return [[0, '1'], [3.8, '1'], [6.2, '3'], [10, '3']].every(([v, want]) => lit(r.set('pot', v as number).wait(50)) === want); } },
        { label: t('In between: only H2.', 'Mezi tím: jen H2.'), met: (rig) => { const r = rig(); return [4.1, 5, 5.9].every((v) => lit(r.set('pot', v).wait(50)) === '2'); } },
      ],
      solve: 'a LT AI1 #4\n=DO1 a\nb GT AI1 #6\n=DO3 b\nc OR a b\n=DO2 !c',
    },
    {
      ...base,
      ...same('st-ramp'),
      id: 'sbx-plc-31',
      after: ['fbd-dimmer'],
      title: t('Gently does it, in a loop', 'Zlehka a ve smyčce'),
      brief: t('S1 (DI1) at I: the fan M1 (AO1) should run at 8 V, at 0 stand still. But it may change its speed by no more than 2 V a second, up and down: from standstill to full takes 4 s. H1 (DO1) is lit once it has reached 8 V.', 'S1 (DI1) v poloze I: ventilátor M1 (AO1) má běžet na 8 V, v poloze 0 stát. Rychlost ale smí měnit nejvýš o 2 V za sekundu, nahoru i dolů: rozběh z klidu trvá 4 s. H1 (DO1) svítí, jakmile dosáhne 8 V.'),
      success: t('LIMIT with limits that move along with its own output. In text the same thing needed a block of its own.', 'LIMIT s mezemi, které jdou s jeho vlastním výstupem. V textu na to byl potřeba vlastní blok.'),
      knowledge: [K.K_SUM, K.K_SEL, K.K_LOOP],
      fbs: FB_KITS.N3,
      solve: 'a SEL DI1 #0 #8\nb SUB d #0.02\nc ADD d #0.02\nd LIMIT b a c\n=AO1 d\ne GT d #7.95\n=DO1 e',
    },
  ];
}
