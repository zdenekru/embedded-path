/** The PLC levels of Motor Control (MTR-0-4) and Machine Safety (SAF-0-4). Those without a PLC: src/cabinet/mtrChallenges.ts, safChallenges.ts. */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { cell, starter } from './drivePlants';
import type { ElType } from './ladder';
import type { PlcChallengeDef } from './plcChallenges';
import type { Rig } from './rig';

export const K_ANSWER: KnowledgeCard = {
  title: t('Said is not done', 'Říct není udělat'),
  html: t(
    '<p>DO1 = 1 means only that the PLC <b>said</b> “run”. The relay may be loose, the coil burnt, a fuse out. So one contact of the contactor, its <b>13-14</b>, comes back to an input: the <b>feedback</b>. It says what really happened.</p><ul><li>Lights and further steps follow the feedback, not the command.</li><li>Command and feedback that disagree for longer than a moment are a fault.</li></ul><p>The overload relay stays wired into KM1’s coil circuit: it must stop the motor even if the program hangs. The PLC is told about it as well, so that it knows why.</p>',
    '<p>DO1 = 1 znamená jen, že PLC <b>řeklo</b> „běž“. Relé může být uvolněné, cívka spálená, pojistka pryč. Proto se jeden kontakt stykače, jeho <b>13-14</b>, vrací na vstup: <b>zpětné hlášení</b>. Říká, co se opravdu stalo.</p><ul><li>Signálky a další kroky se řídí hlášením, ne povelem.</li><li>Když se povel a hlášení neshodnou déle než okamžik, je to porucha.</li></ul><p>Nadproudové relé zůstává zapojené v obvodu cívky KM1: motor musí zastavit, i kdyby program zamrzl. PLC se to dozví taky, aby vědělo proč.</p>',
  ),
  wiki: 'Feedback', // i18n-ignore
};
export const K_NOT_SAFE: KnowledgeCard = {
  title: t('A PLC is not a safety relay', 'PLC není bezpečnostní relé'),
  html: t(
    '<p>An ordinary PLC has one processor, one program and outputs whose transistors can fail <b>shorted</b>, that is on. So people are never protected by its program alone. The guard and the emergency stop go to a <b>safety relay</b>, whose contacts cut the power of the drive directly, whatever the PLC says.</p><p>The PLC gets one more contact, to <b>know</b> about it. Its job then is to behave well:</p><ul><li>drop its own command, so nothing starts when the guard shuts</li><li>say what happened and wait for a person to acknowledge it</li></ul><p>(There are safety PLCs too, with two processors checking each other.)</p>',
    '<p>Obyčejné PLC má jeden procesor, jeden program a výstupy, jejichž tranzistory se můžou porouchat <b>do zkratu</b>, tedy zůstat sepnuté. Lidi proto nikdy nechrání jen jeho program. Kryt i nouzové zastavení vedou do <b>bezpečnostního relé</b>, jehož kontakty pohonu berou proud přímo, ať PLC říká cokoli.</p><p>PLC dostane jeden kontakt navíc, aby o tom <b>vědělo</b>. Jeho úkol je pak chovat se slušně:</p><ul><li>shodit vlastní povel, aby se po zavření krytu nic nerozjelo</li><li>říct, co se stalo, a počkat, až to člověk potvrdí</li></ul><p>(Existují i bezpečnostní PLC se dvěma procesory, které se navzájem kontrolují.)</p>',
  ),
  wiki: 'Safety_integrity_level',
};
export const DRIVE_CARDS = { K_ANSWER, K_NOT_SAFE };

const go = (rig: () => Rig): Rig => rig().wait(200).tap('s1').wait(300);

/** `cards`, `base`, `more`: those of the ladder levels. */
export function driveLevels(cards: Record<'K_HOLD' | 'K_STOPNC' | 'K_SR' | 'K_TRIP', KnowledgeCard>, base: ElType[], more: ElType[]): PlcChallengeDef[] {
  return [
    {
      id: 'mtr-plc-feedback',
      title: t('Did it really start?', 'Opravdu se rozběhl?'),
      brief: t('The fan’s contactor KM1 now takes its orders from a PLC. START S1 (DI1) and STOP S2 (DI2, NC) work K1 (DO1), which holds itself. The overload relay FT1 (DI3, NC) stops it as well, and a RESET must not start it again. KM1’s 13-14 comes back on DI4: the green H1 (DO2) shows what KM1 really does, not what the PLC ordered. The red H2 (DO3) lights while FT1 is tripped.', 'Stykač ventilátoru KM1 teď poslouchá PLC. START S1 (DI1) a STOP S2 (DI2, rozpínací) ovládají K1 (DO1), které se drží samo. Zastaví ho i nadproudové relé FT1 (DI3, rozpínací) a RESET ho nesmí znovu rozjet. Kontakt 13-14 KM1 se vrací na DI4: zelená H1 (DO2) ukazuje, co KM1 opravdu dělá, ne co PLC poručilo. Červená H2 (DO3) svítí, dokud je FT1 vypnuté.'),
      success: t('Break KM1’s coil and press START: the PLC says run, H1 stays dark. That is the difference between an order and an answer.', 'Přeruš cívku KM1 a stiskni START: PLC říká běž, H1 nesvítí. To je rozdíl mezi rozkazem a odpovědí.'),
      knowledge: [K_ANSWER, cards.K_HOLD, cards.K_STOPNC, cards.K_TRIP],
      plant: starter('starter'),
      pal: base,
      goals: [
        { label: t('START runs the motor and it holds; STOP stops it.', 'START motor rozběhne a drží; STOP ho zastaví.'), met: (rig) => { const r = rig().wait(300); return !r.on(1) && r.tap('s1').wait(2000).on(1) && r.m.km === 1 && !r.tap('s2').wait(500).on(1) && !r.m.km; } },
        { label: t('A torn wire at STOP stops it too.', 'Zastaví ho i přetržený vodič u STOP.'), met: (rig) => { const r = go(rig); return r.m.km === 1 && !r.set('cut', 1).wait(200).on(1) && !r.tap('s1').wait(200).on(1); } },
        { label: t('Overload: K1 drops, H2 lights. After RESET H2 is dark and the motor waits for START.', 'Přetížení: K1 odpadne, H2 svítí. Po RESETu H2 zhasne a motor čeká na START.'), met: (rig) => { const r = go(rig); if (r.on(3) || !r.on(1)) return false; r.set('jam', 1).wait(2500); if (r.on(1) || !r.on(3)) return false; r.set('jam', 0).wait(4000).tap('rst').wait(500); return !r.on(3) && !r.on(1) && r.m.km === 0 && r.tap('s1').wait(500).m.km === 1; } },
        { label: t('H1 follows KM1 itself: with its coil broken H1 stays dark although K1 is on.', 'H1 se řídí samotným KM1: s přerušenou cívkou H1 nesvítí, i když je K1 sepnuté.'), met: (rig) => { const r = go(rig); const b = rig().set('broken', 1).tap('s1').wait(300); return r.on(2) && b.on(1) && !b.on(2); } },
      ],
      solve: '(DI1 | DO1) DI2 DI3 = DO1\nDI4 = DO2\n!DI3 = DO3',
    },
    {
      id: 'saf-plc-watch',
      title: t('What the PLC may do', 'Co smí PLC'),
      brief: t('The guard of a robot cell goes to the safety relay KS1. When it opens, KS1 cuts the drive itself; the PLC only hears of it: DI4 goes to 0. Then K1 (DO1) must drop too, and the red H2 (DO3) comes on and stays until the guard is shut and somebody presses S3 (DI3). Until then START S1 (DI1) does nothing. STOP S2 is DI2 (NC). The white H1 (DO2) says “ready”: standing, and nothing to acknowledge.', 'Kryt buňky s robotem vede do bezpečnostního relé KS1. Když se otevře, KS1 pohonu samo vezme proud; PLC se to jen dozví: DI4 spadne na 0. Pak musí odpadnout i K1 (DO1) a rozsvítí se červená H2 (DO3), která svítí, dokud není kryt zavřený a někdo nestiskne S3 (DI3). Do té doby START S1 (DI1) nic nedělá. STOP S2 je DI2 (rozpínací). Bílá H1 (DO2) říká „připraveno“: robot stojí a není co potvrzovat.'),
      success: t('The relay protects the person. The program sees to it that nobody is surprised afterwards.', 'Člověka chrání relé. Program se postará o to, aby potom nikoho nic nepřekvapilo.'),
      knowledge: [K_NOT_SAFE, cards.K_TRIP, cards.K_SR, cards.K_HOLD],
      plant: cell('cell'),
      pal: more,
      goals: [
        { label: t('Guard shut: START runs the robot, STOP stops it. H1 lights while it stands ready.', 'Zavřený kryt: START robota rozběhne, STOP zastaví. H1 svítí, když stojí připravený.'), met: (rig) => { const r = rig().wait(300); if (r.on(1) || !r.on(2)) return false; r.tap('s1').wait(1000); return r.on(1) && !r.on(2) && !r.tap('s2').wait(300).on(1) && r.on(2); } },
        { label: t('Guard opened: K1 drops, H2 lights, H1 is dark.', 'Otevřený kryt: K1 odpadne, H2 svítí, H1 ne.'), met: (rig) => { const r = go(rig); return r.on(1) && !r.on(3) && !r.set('door', 1).wait(200).on(1) && r.on(3) && !r.on(2); } },
        { label: t('Shut again: nothing starts, and START does nothing until S3.', 'Zase zavřený: nic se nerozjede a START nic nedělá až do S3.'), met: (rig) => { const r = go(rig); if (!r.on(1)) return false; r.set('door', 1).wait(500).set('door', 0).wait(500); return !r.m.bad && r.on(3) && !r.on(1) && !r.tap('s1').wait(300).on(1) && !r.tap('s3').wait(300).on(3) && !r.on(1) && r.on(2) && r.tap('s1').wait(300).on(1); } },
        { label: t('S3 with the guard still open does not clear H2.', 'S3 při otevřeném krytu H2 nezhasne.'), met: (rig) => { const r = go(rig).set('door', 1).wait(300).tap('s3').wait(300); return r.on(3) && r.set('door', 0).wait(300).on(3) && !r.tap('s3').wait(200).on(3); } },
      ],
      solve: 'DI3 DI4 = R:DO3\n!DI4 = S:DO3\n(DI1 | DO1) DI2 DI4 !DO3 = DO1\n!DO1 !DO3 = DO2',
    },
  ];
}
