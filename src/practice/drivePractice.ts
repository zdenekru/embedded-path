/** The Cabinet's challenges with contactors behind the PLC (SBX-PLC-36 …). They are part of PLC_PRACTICE. */

import { t } from '../i18n';
import { DRIVE_CARDS as D } from '../plc/driveLevels';
import { cell, starter, trolley } from '../plc/drivePlants';
import { CARDS, TIMED } from '../plc/plcChallenges';
import type { PlcPracticeDef } from './plcPractice';

const { K_TON, K_SR, K_LOCK, K_SEQ } = CARDS;

export const DRIVE_PRACTICE: PlcPracticeDef[] = [
  {
    id: 'sbx-plc-36',
    after: ['mtr-plc-feedback', 'plc-start-warning', 'plc-alarm'],
    title: t('No answer', 'Bez odpovědi'),
    brief: t('KM1 obeys the PLC, and now the PLC checks it. START S1 (DI1), STOP S2 (DI2, NC), FT1 (DI3, NC), KM1’s 13-14 (DI4). If KM1 is not in 1 s after K1 (DO1) came on, K1 drops and the red H2 (DO3) lights. If KM1 is still in 1 s after K1 went off, it has welded: H2 as well. H2 stays until STOP, and while it is lit START does nothing. The green H1 (DO2) follows KM1.', 'KM1 poslouchá PLC a PLC ho teď kontroluje. START S1 (DI1), STOP S2 (DI2, rozpínací), FT1 (DI3, rozpínací), kontakt 13-14 KM1 (DI4). Když KM1 není 1 s po sepnutí K1 (DO1) přitažený, K1 odpadne a rozsvítí se červená H2 (DO3). Když je KM1 1 s po vypnutí K1 pořád přitažený, svařil se: H2 taky. H2 svítí až do STOP a dokud svítí, START nic nedělá. Zelená H1 (DO2) se řídí KM1.'),
    success: t('Every serious machine watches its contactors like this, with one contact and one timer each.', 'Takhle si své stykače hlídá každý pořádný stroj: na každý jeden kontakt a jeden časovač.'),
    knowledge: [D.K_ANSWER, K_TON, K_SR],
    plant: starter('starter'),
    pal: TIMED,
    mem: true,
    goals: [
      { label: t('A good contactor: START, STOP, H1, and never H2.', 'Zdravý stykač: START, STOP, H1 a nikdy H2.'), met: (rig) => { const r = rig().wait(200).tap('s1'); return r.always((x) => x.on(1) && !x.on(3), 3000) && r.on(2) && !r.tap('s2').wait(200).on(1) && r.always((x) => !x.on(3) && !x.on(2), 2500); } },
      { label: t('Coil broken: 1 s later K1 is off and H2 on, and it stays.', 'Přerušená cívka: po 1 s je K1 vypnuté a H2 svítí dál.'), met: (rig) => { const r = rig().set('broken', 1).wait(200).set('s1', 1).wait(50); return r.on(1) && r.set('s1', 0).always((x) => x.on(1) && !x.on(3), 800) && r.wait(350).on(3) && !r.on(1) && r.always((x) => x.on(3) && !x.on(1), 3000); } },
      { label: t('Welded: H2 comes on 1 s after STOP lets go.', 'Svařený: H2 se rozsvítí do 1 s po STOP.'), met: (rig) => { const r = rig().wait(200).tap('s1').wait(500); return r.m.km === 1 && !r.set('weld', 1).tap('s2').on(3) && r.wait(1400).on(3) && r.on(2) && !r.on(1); } },
      { label: t('While H2 is lit START does nothing; after STOP it works again.', 'Dokud H2 svítí, START nic nedělá; po STOP zase funguje.'), met: (rig) => { const r = rig().set('broken', 1).wait(200).tap('s1').wait(1500).set('broken', 0); return r.on(3) && !r.tap('s1').wait(200).on(1) && !r.tap('s2').wait(200).on(3) && r.tap('s1').wait(1500).on(1) && !r.on(3); } },
    ],
    solve: '!DI2 = R:M1\n(DI1 | DO1) DI2 DI3 !M1 = DO1\nDO1 !DI4 TON:T1:1000 = S:M1\n!DO1 DI4 TON:T2:1000 = S:M1\nM1 = DO3\nDI4 = DO2',
  },
  {
    id: 'sbx-plc-37',
    after: ['mtr-never-both', 'sns-limit', 'plc-start-warning', 'plc-alarm'],
    title: t('There, load, and back', 'Tam, naložit a zpátky'),
    brief: t('A trolley waits at the left end. START S1 (DI1): it drives right with K1 (DO1) until limit switch B2 (DI4, NC, 0 at the end), waits 2 seconds to be loaded, and comes back with K2 (DO2) to B1 (DI3, NC). STOP S2 (DI2, NC) halts it anywhere, and it stands until START; then, if it is not at the left end, it goes home to the left. Never both contactors at once.', 'Vozík čeká na levém konci. START S1 (DI1): jede doprava s K1 (DO1) až ke koncovému spínači B2 (DI4, rozpínací, na konci 0), 2 sekundy čeká na naložení a vrátí se s K2 (DO2) k B1 (DI3, rozpínací). STOP S2 (DI2, rozpínací) ho zastaví kdekoli a vozík stojí až do START; pak, když není na levém konci, jede domů doleva. Nikdy oba stykače naráz.'),
    success: t('Reversing, limit switches and a timer: half of all transport is made of these three.', 'Reverzace, koncové spínače a časovač: z těchhle tří věcí je polovina veškeré dopravy.'),
    knowledge: [K_LOCK, K_TON, K_SEQ],
    plant: trolley('trolley'),
    pal: TIMED,
    mem: true,
    goals: [
      { label: t('START: right to B2, and it stops there.', 'START: doprava k B2 a tam zastaví.'), met: (rig) => { const r = rig().wait(300); return !r.on(1) && !r.on(2) && r.tap('s1').until((x) => x.m.right === 1, 4000) && r.wait(100).on(1) === false && !r.fault; } },
      { label: t('2 s of loading, then back to B1. One press, one trip.', '2 s nakládka, pak zpátky k B1. Jeden stisk, jedna jízda.'), met: (rig) => { const r = rig().wait(300).tap('s1'); return r.until((x) => x.m.right === 1, 4000) && r.always((x) => !x.on(2), 1850) && r.wait(350).on(2) && r.until((x) => x.m.home === 1, 4000) && r.wait(6000).m.right === 1 && !r.on(1) && !r.on(2) && !r.fault; } },
      { label: t('STOP anywhere, also while loading: it stands, and START brings it home.', 'STOP kdekoli, i při nakládce: stojí a START ho přivede domů.'), met: (rig) => [1000, 3200, 5500].every((ms) => { const r = rig().wait(300).tap('s1').wait(ms).tap('s2'); const x = r.m.x; return x > 0.1 && r.always((y) => !y.on(1) && !y.on(2), 4000) && Math.abs(r.m.x - x) < 0.01 && r.tap('s1').until((y) => y.m.x <= 0.02, 4000) && r.wait(3000).on(1) === false && !r.on(2) && !r.fault; }) },
      { label: t('Never both contactors, and never into the buffer.', 'Nikdy oba stykače a nikdy do nárazníku.'), met: (rig) => { const r = rig().wait(300).set('s1', 1).wait(9000).set('s1', 0).wait(6000); return r.m.right > 0 && r.m.home > 0 && !r.fault; } },
    ],
    solve: '(DI1 !DI3 | DO1) DI2 DI4 !DO2 = DO1\nDO1 = S:M1\nM1 !DI4 TON:T1:2000 =\n(T1.Q | DI1 DI3 !M1 | DO2) DI2 DI3 !DO1 = DO2\n(DO2 | !DI2) = R:M1',
  },
  {
    id: 'sbx-plc-38',
    after: ['saf-plc-watch', 'plc-start-warning'],
    title: t('Clear the cell', 'Všichni ven'),
    brief: t('Before the robot moves, everybody should hear it. START S1 (DI1), one short press: the horn P1 (DO2) sounds for 3 s, then the robot K1 (DO1) runs until STOP S2 (DI2, NC). Opening the guard (DI4 goes to 0) cancels both, the horn or the run; the red H2 (DO3) stays until the guard is shut and S3 (DI3) pressed, and only then may START work again.', 'Než se robot pohne, měli by ho všichni slyšet. START S1 (DI1), jeden krátký stisk: 3 s houká houkačka P1 (DO2), pak robot K1 (DO1) běží až do STOP S2 (DI2, rozpínací). Otevření krytu (DI4 spadne na 0) zruší obojí, houkání i chod; červená H2 (DO3) svítí, dokud není kryt zavřený a někdo nestiskne S3 (DI3), a teprve potom smí START zase fungovat.'),
    success: t('The horn is a courtesy, the safety relay is the law. A good machine has both.', 'Houkačka je slušnost, bezpečnostní relé zákon. Dobrý stroj má obojí.'),
    knowledge: [D.K_NOT_SAFE, K_TON, K_SR],
    plant: cell('cell-horn', true),
    pal: TIMED,
    mem: true,
    goals: [
      { label: t('A short START: 3 s of horn, then the robot runs and the horn is quiet.', 'Krátký START: 3 s houkání, pak robot běží a houkačka mlčí.'), met: (rig) => { const r = rig().wait(300); return !r.on(1) && !r.on(2) && r.tap('s1').always((x) => x.on(2) && !x.on(1), 2600) && r.wait(350).on(1) && r.always((x) => x.on(1) && !x.on(2), 3000); } },
      { label: t('STOP ends the horn as well as the run.', 'STOP ukončí houkání i chod.'), met: (rig) => [1000, 5000].every((ms) => { const r = rig().wait(300).tap('s1').wait(ms); return (r.on(1) || r.on(2)) && r.tap('s2').always((x) => !x.on(1) && !x.on(2), 5000); }) },
      { label: t('Guard opened, in the warning or in the run: all off, H2 on.', 'Otevřený kryt, při houkání i za chodu: všechno vypnuto, H2 svítí.'), met: (rig) => [1000, 5000].every((ms) => { const r = rig().wait(300).tap('s1').wait(ms); return (r.on(1) || r.on(2)) && !r.on(3) && r.set('door', 1).wait(200).always((x) => !x.on(1) && !x.on(2) && x.on(3), 500) && r.set('door', 0).always((x) => !x.on(1) && !x.on(2) && x.on(3), 4000) && !r.fault; }) },
      { label: t('START works again only after S3 with the guard shut.', 'START zase funguje až po S3 se zavřeným krytem.'), met: (rig) => { const r = rig().wait(300).tap('s1').wait(4000).set('door', 1).wait(300).tap('s3').wait(200); return r.on(3) && !r.set('door', 0).tap('s1').wait(4000).on(1) && !r.tap('s3').wait(200).on(3) && r.tap('s1').wait(3500).on(1); } },
    ],
    solve: 'DI3 DI4 = R:DO3\n!DI4 = S:DO3\n(DI1 | M1) DI2 DI4 !DO3 = M1\nM1 TON:T1:3000 = DO1\nM1 !DO1 = DO2',
  },
];
