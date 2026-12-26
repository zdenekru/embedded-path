/**
 * PLC Workshop challenges (SBX-PLC-01 …): small machines to program in ladder logic, for practice.
 * Each opens once the hex levels it leans on are finished (`after`, see practice.ts).
 */

import { t } from '../i18n';
import { belt, gate, panel, tank, trafficLight } from '../plc/plants';
import { BASE, CARDS, COUNTED, MORE, TIMED, blinks, type PlcChallengeDef } from '../plc/plcChallenges';

const { K_LADDER, K_SCAN, K_ANDOR, K_HOLD, K_LOCK, K_SR, K_EDGE, K_TON, K_TOF, K_BLINK, K_CTU } = CARDS;

export const plcId = (n: number): string => `sbx-plc-${String(n).padStart(2, '0')}`;

export interface PlcPracticeDef extends PlcChallengeDef {
  /** Levels to finish first. */
  after: string[];
}

const PANEL = t('Control panel', 'Ovládací panel');

export const PLC_PRACTICE: PlcPracticeDef[] = [
  {
    id: plcId(1),
    after: ['plc-first-rung'],
    title: t('Both hands', 'Obě ruce'),
    brief: t('A press K1 (DO1) that could catch a hand moves only while both buttons S1 (DI1) and S2 (DI2) are held, one for each hand. Let go of either and it stops.', 'Lis K1 (DO1), který by mohl chytit ruku, se hýbe jen dokud držíš obě tlačítka S1 (DI1) a S2 (DI2), každou rukou jedno. Pustíš kterékoli a zastaví se.'),
    success: t('Two contacts in series. On a real press a safety relay also checks that both were pressed at the same moment.', 'Dva kontakty v sérii. Na skutečném lisu navíc bezpečnostní relé hlídá, že byla stisknutá ve stejný okamžik.'),
    knowledge: [K_ANDOR, K_LADDER],
    plant: panel('sbx-1', PANEL, [{ sym: 'S1', name: t('left hand', 'levá ruka'), kind: 'button' }, { sym: 'S2', name: t('right hand', 'pravá ruka'), kind: 'button' }], [{ sym: 'K1', name: t('press', 'lis'), kind: 'motor' }]),
    pal: BASE,
    goals: [
      { label: t('One button alone, either one: nothing moves.', 'Jen jedno tlačítko, kterékoli: nic se nehýbe.'), met: (rig) => ['i1', 'i2'].every((k) => !rig().set(k, 1).wait(100).on(1)) && rig().set('i1', 1).set('i2', 1).wait(100).on(1) },
      { label: t('Both held: the press runs. One let go: it stops.', 'Držíš obě: lis běží. Jedno pustíš: zastaví se.'), met: (rig) => ['i1', 'i2'].every((k) => { const r = rig().set('i1', 1).set('i2', 1).wait(100); return r.on(1) && !r.set(k, 0).wait(50).on(1); }) },
    ],
    solve: 'DI1 DI2 = DO1',
  },
  {
    id: plcId(2),
    after: ['plc-and-or'],
    title: t('Two switches, one light', 'Dva přepínače, jedno světlo'),
    brief: t('The switches S1 (DI1) and S2 (DI2) stand at the two ends of a corridor. Turning either one always changes the light H1 (DO1): it is lit when exactly one of them is at I.', 'Přepínače S1 (DI1) a S2 (DI2) jsou na dvou koncích chodby. Otočení kteréhokoli vždycky změní světlo H1 (DO1): svítí, když je v poloze I právě jeden z nich.'),
    success: t('That is XOR: this one and not that one, or that one and not this one.', 'To je XOR: tenhle a ne tamten, nebo tamten a ne tenhle.'),
    knowledge: [K_ANDOR, K_LADDER],
    plant: panel('sbx-2', t('Corridor', 'Chodba'), [{ sym: 'S1', name: t('one end', 'jeden konec'), kind: 'switch' }, { sym: 'S2', name: t('other end', 'druhý konec'), kind: 'switch' }], [{ sym: 'H1', name: t('light', 'světlo'), kind: 'lamp', tint: 'yellow' }]),
    pal: BASE,
    goals: [
      { label: t('Exactly one at I: lit.', 'Právě jeden v poloze I: svítí.'), met: (rig) => ['i1', 'i2'].every((k) => rig().set(k, 1).wait(50).on(1)) },
      { label: t('Both at 0, or both at I: dark.', 'Oba v poloze 0, nebo oba v I: nesvítí.'), met: (rig) => !rig().wait(50).on(1) && rig().set('i1', 1).wait(50).on(1) && !rig().set('i1', 1).set('i2', 1).wait(50).on(1) },
    ],
    solve: '(DI1 !DI2 | !DI1 DI2) = DO1',
  },
  {
    id: plcId(3),
    after: ['plc-gate'],
    title: t('Who was first?', 'Kdo byl první?'),
    brief: t('A quiz with three teams: buttons S1–S3 (DI1–DI3), lights H1–H3 (DO1–DO3). The first press lights that team’s light and locks the other two out. The host’s S4 (DI4) puts it out for the next question.', 'Kvíz se třemi týmy: tlačítka S1–S3 (DI1–DI3), světla H1–H3 (DO1–DO3). První stisk rozsvítí světlo toho týmu a ostatní dva zablokuje. Moderátor ho tlačítkem S4 (DI4) zhasne pro další otázku.'),
    success: t('Three rungs that hold themselves and lock the others out: an interlock for three.', 'Tři příčky, které se samy drží a ostatní blokují: blokování ve třech.'),
    knowledge: [K_LOCK, K_HOLD, K_SCAN],
    plant: panel('sbx-3', t('Quiz desk', 'Kvízový pult'), [{ sym: 'S1', name: t('team 1', 'tým 1'), kind: 'button', tint: 'red' }, { sym: 'S2', name: t('team 2', 'tým 2'), kind: 'button', tint: 'green' }, { sym: 'S3', name: t('team 3', 'tým 3'), kind: 'button', tint: 'blue' }, { sym: 'S4', name: t('host', 'moderátor'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('team 1', 'tým 1'), kind: 'lamp', tint: 'red' }, { sym: 'H2', name: t('team 2', 'tým 2'), kind: 'lamp', tint: 'green' }, { sym: 'H3', name: t('team 3', 'tým 3'), kind: 'lamp', tint: 'blue' }]),
    pal: BASE,
    goals: [
      { label: t('The first press lights that team’s light, and it stays.', 'První stisk rozsvítí světlo toho týmu a zůstane svítit.'), met: (rig) => [1, 2, 3].every((n) => { const r = rig().tap(`i${n}`).wait(500); return [1, 2, 3].every((k) => r.on(k) === (k === n)); }) },
      { label: t('Presses after that change nothing.', 'Další stisky už nic nezmění.'), met: (rig) => [1, 2, 3].every((n) => { const r = rig().tap(`i${n}`); for (const k of [1, 2, 3]) r.tap(`i${k}`); return [1, 2, 3].every((k) => r.on(k) === (k === n)); }) },
      { label: t('S4 puts the light out, and another team can win.', 'S4 světlo zhasne a vyhrát může jiný tým.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.tap('i4').on(1) && r.tap('i3').on(3) && !r.on(1); } },
      { label: t('Never two lights at once, even if all three press together.', 'Nikdy dvě světla naráz, ani když stisknou všichni tři.'), met: (rig) => { const r = rig().set('i1', 1).set('i2', 1).set('i3', 1); return r.always((x) => x.out.filter(Boolean).length === 1, 300) && r.set('i1', 0).set('i2', 0).always((x) => x.out.filter(Boolean).length === 1, 300); } },
    ],
    solve: '(DI1 | DO1) !DO2 !DO3 !DI4 = DO1\n(DI2 | DO2) !DO1 !DO3 !DI4 = DO2\n(DI3 | DO3) !DO1 !DO2 !DI4 = DO3',
  },
  {
    id: plcId(4),
    after: ['plc-alarm'],
    title: t('Never empty, never over', 'Ani prázdná, ani přes okraj'),
    brief: t('People keep drawing water from the tank. The pump M1 (DO1) starts when the water sinks below the lower float B1 (DI1) and runs until it reaches the upper one B2 (DI2); then it waits until the water is low again. The floats are 1 under water.', 'Z nádrže pořád někdo odebírá vodu. Čerpadlo M1 (DO1) se rozběhne, když hladina klesne pod dolní plovák B1 (DI1), a běží, dokud nedosáhne horního B2 (DI2); pak čeká, až bude vody zase málo. Plováky jsou pod vodou 1.'),
    success: t('Two levels instead of one: the pump starts once per filling instead of chattering at the edge. That gap is called hysteresis.', 'Dvě hladiny místo jedné: čerpadlo se rozběhne jednou na naplnění a necvaká pořád na hraně. Té mezeře se říká hystereze.'),
    knowledge: [K_SR, K_HOLD, K_SCAN],
    plant: tank('tank'),
    pal: ['no', 'nc', 'coil', 'set', 'reset'],
    goals: [
      { label: t('Water below B1: the pump starts.', 'Voda pod B1: čerpadlo se rozběhne.'), met: (rig) => rig().wait(100).on(1) },
      { label: t('It fills up to B2, then stops.', 'Naplní nádrž až k B2 a zastaví se.'), met: (rig) => { const r = rig(); return r.until((x) => !x.on(1), 15000) && r.m.level > 0.79 && r.m.level < 0.85; } },
      { label: t('On the way down it waits until B1 is dry.', 'Cestou dolů čeká, až bude B1 na suchu.'), met: (rig) => { const r = rig(); return r.until((x) => x.on(1), 200) && r.until((x) => !x.on(1), 15000) && r.until((x) => x.on(1), 15000) && r.m.level < 0.31; } },
      { label: t('Two minutes on its own: never empty, never over, no chattering.', 'Dvě minuty bez dozoru: nikdy prázdná, nikdy přes okraj, žádné cvakání.'), met: (rig) => { const r = rig().set('level', 0.5); r.wait(20000); const n = r.m.starts; return r.always((x) => x.m.level > 0.25 && x.m.level < 0.85, 100000) && r.m.starts - n >= 5 && r.m.starts - n <= 12; } },
    ],
    solve: '!DI1 = S:DO1\nDI2 = R:DO1',
  },
  {
    id: plcId(5),
    after: ['plc-toggle'],
    title: t('Two lights and a master off', 'Dvě světla a vypnout vše'),
    brief: t('S1 (DI1) switches H1 (DO1) on and off with one press each, S2 (DI2) does the same for H2 (DO2). S3 (DI3) by the door puts both out.', 'S1 (DI1) zapíná a vypíná H1 (DO1), pokaždé jedním stiskem, S2 (DI2) totéž pro H2 (DO2). S3 (DI3) u dveří zhasne obě.'),
    success: t('The same few rungs twice, each with its own memory bit: programs grow by copying what works.', 'Stejných pár příček dvakrát, každá se svým paměťovým bitem: programy rostou kopírováním toho, co funguje.'),
    knowledge: [K_EDGE, K_ANDOR],
    plant: panel('sbx-5', t('Living room', 'Obývák'), [{ sym: 'S1', name: t('ceiling', 'strop'), kind: 'button', tint: 'white' }, { sym: 'S2', name: t('lamp', 'lampa'), kind: 'button', tint: 'white' }, { sym: 'S3', name: t('all off', 'vypnout vše'), kind: 'button', tint: 'red' }], [{ sym: 'H1', name: t('ceiling', 'strop'), kind: 'lamp', tint: 'yellow' }, { sym: 'H2', name: t('lamp', 'lampa'), kind: 'lamp', tint: 'yellow' }]),
    pal: MORE,
    mem: true,
    goals: [
      { label: t('Each button switches its own light on, then off.', 'Každé tlačítko zapne své světlo a pak ho vypne.'), met: (rig) => [1, 2].every((n) => { const r = rig().tap(`i${n}`); const o = 3 - n; return r.on(n) && !r.on(o) && !r.tap(`i${n}`, 600).on(n); }) },
      { label: t('One light does not disturb the other.', 'Jedno světlo neovlivní druhé.'), met: (rig) => { const r = rig().tap('i1').tap('i2'); return r.on(1) && r.on(2) && !r.tap('i1').on(1) && r.on(2); } },
      { label: t('S3 puts both out, and they stay out.', 'S3 zhasne obě a zůstanou zhasnutá.'), met: (rig) => { const r = rig().tap('i1').tap('i2'); return r.on(1) && r.on(2) && r.tap('i3').always((x) => !x.on(1) && !x.on(2), 500) && r.tap('i1').on(1); } },
    ],
    solve: '^DI1 = M1\n^DI2 = M2\n(M1 !DO1 | !M1 DO1) !DI3 = DO1\n(M2 !DO2 | !M2 DO2) !DI3 = DO2',
  },
  {
    id: plcId(6),
    after: ['plc-stairs'],
    title: t('Fan that runs on', 'Ventilátor s doběhem'),
    brief: t('In the bathroom the switch S1 (DI1) turns on the light H1 (DO1) and the fan M2 (DO2) together. Switched off, the light goes out at once, and the fan runs on for 4 seconds.', 'V koupelně zapíná přepínač S1 (DI1) světlo H1 (DO1) a ventilátor M2 (DO2) společně. Po vypnutí světlo zhasne hned a ventilátor běží ještě 4 sekundy.'),
    success: t('One TOF. In a real bathroom you would only type a longer time.', 'Jeden TOF. Ve skutečné koupelně bys jen napsal delší čas.'),
    knowledge: [K_TOF, K_TON],
    plant: panel('sbx-6', t('Bathroom', 'Koupelna'), [{ sym: 'S1', name: t('light', 'světlo'), kind: 'switch' }], [{ sym: 'H1', name: t('light', 'světlo'), kind: 'lamp', tint: 'yellow' }, { sym: 'M2', name: t('fan', 'ventilátor'), kind: 'fan' }]),
    pal: [...TIMED, 'tof'],
    mem: true,
    goals: [
      { label: t('S1 at I: light and fan on.', 'S1 v poloze I: světlo i ventilátor běží.'), met: (rig) => { const r = rig().wait(50); return !r.on(1) && !r.on(2) && r.set('i1', 1).wait(50).on(1) && r.on(2); } },
      { label: t('S1 at 0: the light goes out at once, the fan 4 s later.', 'S1 v poloze 0: světlo zhasne hned, ventilátor za 4 s.'), met: (rig) => { const r = rig().set('i1', 1).wait(2000).set('i1', 0).wait(50); return !r.on(1) && r.always((x) => x.on(2) && !x.on(1), 3700) && !r.wait(500).on(2); } },
    ],
    solve: 'DI1 = DO1\nDI1 TOF:T1:4000 = DO2',
  },
  {
    id: plcId(7),
    after: ['plc-gate', 'plc-start-warning'],
    title: t('Gate that closes itself', 'Vrata, která se sama zavřou'),
    brief: t('S1 (DI1) opens the gate (K1, DO1). Once up, it waits 3 seconds and closes by itself (K2, DO2). The light barrier B1 (DI2) is on while someone stands in the way: then it must not close, and if it is just closing it must turn back and open. S3 (DI3) and S4 (DI4) are the NC limit switches, top and bottom.', 'S1 (DI1) otevře vrata (K1, DO1). Nahoře počkají 3 sekundy a samy se zavřou (K2, DO2). Světelná závora B1 (DI2) je sepnutá, když někdo stojí v cestě: tehdy se zavírat nesmí, a když se zrovna zavírají, musí se vrátit a otevřít. S3 (DI3) a S4 (DI4) jsou rozpínací koncové spínače, nahoře a dole.'),
    success: t('It opens, waits, looks and closes: that is a garage door.', 'Otevře, počká, podívá se a zavře: a máš garážová vrata.'),
    knowledge: [K_LOCK, K_TON, K_HOLD],
    plant: gate('gate-auto', true),
    pal: TIMED,
    mem: true,
    goals: [
      { label: t('A press of S1 opens the gate all the way.', 'Stisk S1 otevře vrata až nahoru.'), met: (rig) => { const r = rig().tap('s1'); return r.until((x) => x.m.pos >= 1, 6000) && !r.wait(500).on(1) && !r.fault; } },
      { label: t('It waits 3 s at the top, then closes all the way and stops.', 'Nahoře čekají 3 s, pak sjedou až dolů a zastaví se.'), met: (rig) => { const r = rig().tap('s1'); return r.until((x) => x.m.pos >= 1, 6000) && r.always((x) => !x.on(2), 2700) && r.until((x) => x.m.pos <= 0, 6000) && !r.wait(1000).on(2) && r.always((x) => !x.on(1) && !x.on(2), 5000) && !r.fault; } },
      { label: t('Someone in the gate: it stays open, and closes 3 s after they leave.', 'Někdo ve vratech: zůstanou otevřená a zavřou se 3 s poté, co odejde.'), met: (rig) => { const r = rig().tap('s1'); if (!r.until((x) => x.m.pos >= 1, 6000)) return false; r.set('s2', 1); if (!r.always((x) => x.m.pos >= 1, 8000)) return false; r.set('s2', 0); return r.always((x) => !x.on(2), 2700) && r.until((x) => x.m.pos <= 0, 6000); } },
      { label: t('Someone steps in while it closes: it turns back and opens.', 'Někdo vejde, když se zavírají: vrátí se a otevřou.'), met: (rig) => { const r = rig().tap('s1'); if (!r.until((x) => x.m.pos >= 1, 6000) || !r.until((x) => x.m.pos < 0.6, 7000)) return false; r.set('s2', 1); return r.until((x) => x.m.pos >= 1, 3000) && !r.wait(200).fault; } },
    ],
    solve: '(DI1 | DI2 | DO1) DI3 !DO2 = DO1\n!DI3 !DI2 TON:T1:3000 =\n(T1.Q | DO2) DI4 !DI1 !DI2 !DO1 = DO2',
  },
  {
    id: plcId(8),
    after: ['plc-alarm', 'plc-toggle', 'plc-blink'],
    title: t('Alarm that flashes', 'Alarm, který bliká'),
    brief: t('A fault P1 (DI1) makes H1 (DO1) flash, half a second on and off, and it goes on flashing even if the fault is gone, until S2 (DI2) acknowledges it. Acknowledged, H1 is lit steadily while the fault is still there, and dark once it is gone.', 'Porucha P1 (DI1) rozbliká H1 (DO1), půl sekundy svítí a půl ne, a bliká, i když porucha mezitím zmizí, dokud ji S2 (DI2) nepotvrdí. Po potvrzení H1 svítí trvale, dokud porucha trvá, a zhasne, až zmizí.'),
    success: t('Flashing: nobody has seen it yet. Steady: seen, but still broken. Control rooms all over the world work this way.', 'Bliká: ještě to nikdo neviděl. Svítí: už se o tom ví, ale pořád je to rozbité. Takhle to funguje ve velínech po celém světě.'),
    knowledge: [K_BLINK, K_SR, K_EDGE],
    plant: panel('sbx-8', t('Alarm panel', 'Panel alarmu'), [{ sym: 'P1', name: t('fault', 'porucha'), kind: 'switch' }, { sym: 'S2', name: t('acknowledge', 'potvrdit'), kind: 'button', tint: 'blue' }], [{ sym: 'H1', name: t('alarm', 'alarm'), kind: 'lamp', tint: 'red' }]),
    pal: [...TIMED, 'tof'],
    mem: true,
    goals: [
      { label: t('No fault: dark. Fault: H1 flashes 0.5 s on, 0.5 s off.', 'Bez poruchy: nesvítí. Porucha: H1 bliká 0.5 s a 0.5 s.'), met: (rig) => rig().always((x) => !x.on(1), 2000) && blinks(rig().set('i1', 1), 1) },
      { label: t('The fault gone without S2: it still flashes.', 'Porucha zmizela bez S2: pořád bliká.'), met: (rig) => blinks(rig().tap('i1', 300), 1) },
      { label: t('S2 with the fault still there: steady light, dark once it is gone.', 'S2, když porucha trvá: svítí trvale, zhasne, až zmizí.'), met: (rig) => { const r = rig().set('i1', 1).wait(1700).tap('i2'); return r.always((x) => x.on(1), 3000) && r.set('i1', 0).wait(50).always((x) => !x.on(1), 2000); } },
      { label: t('S2 after the fault has gone: dark. The next fault flashes again.', 'S2 po odeznění poruchy: zhasne. Další porucha zase bliká.'), met: (rig) => { const r = rig().tap('i1', 300).wait(1000).tap('i2').wait(50); return r.always((x) => !x.on(1), 2000) && blinks(r.set('i1', 1), 1); } },
    ],
    solve: '^DI1 = S:M1\nDI2 = R:M1\nM1 !T2.Q TON:T1:500 =\nT1.Q TON:T2:500 =\n(M1 T1.Q | !M1 DI1) = DO1',
  },
  {
    id: plcId(9),
    after: ['plc-blink'],
    title: t('Traffic light', 'Semafor'),
    brief: t('While S1 (DI1) is at I: red H1 (DO1) for 4 s, red and amber H2 (DO2) together for 1 s, green H3 (DO3) for 4 s, amber alone for 1 s, and again from red. At 0 everything is dark.', 'Dokud je S1 (DI1) v poloze I: červená H1 (DO1) 4 s, červená s oranžovou H2 (DO2) 1 s, zelená H3 (DO3) 4 s, samotná oranžová 1 s a znovu od červené. V poloze 0 nesvítí nic.'),
    success: t('Four timers in a chain and the last one resets the first: a sequence.', 'Čtyři časovače za sebou a poslední vynuluje první: posloupnost.'),
    knowledge: [K_BLINK, K_TON, K_SCAN],
    plant: trafficLight('traffic-light'),
    pal: [...TIMED, 'tof'],
    mem: true,
    goals: [
      { label: t('It starts with red for 4 s, then red and amber for 1 s.', 'Začne 4 s červenou, pak 1 s červená s oranžovou.'), met: (rig) => { const r = rig().set('s1', 1).wait(200); return r.always((x) => x.on(1) && !x.on(2) && !x.on(3), 3500) && r.wait(800).on(1) && r.on(2) && !r.on(3); } },
      { label: t('Then green for 4 s and amber for 1 s.', 'Pak 4 s zelená a 1 s oranžová.'), met: (rig) => { const r = rig().set('s1', 1).wait(5300); return r.always((x) => !x.on(1) && !x.on(2) && x.on(3), 3400) && r.wait(800).on(2) && !r.on(1) && !r.on(3); } },
      { label: t('It goes round and round, and green never meets red.', 'Jede to pořád dokola a zelená se nikdy nepotká s červenou.'), met: (rig) => { const r = rig().set('s1', 1); let ok = true; for (let i = 0; i < 4; i++) { r.wait(2000); ok &&= r.on(1) && !r.on(2) && !r.on(3); ok &&= r.always((x) => !(x.on(1) && x.on(3)), 5000) && r.on(3); r.wait(3080); } return ok; } },
      { label: t('S1 at 0: all dark.', 'S1 v poloze 0: nic nesvítí.'), met: (rig) => { const r = rig().set('s1', 1).wait(1000); return r.on(1) && r.set('s1', 0).wait(50).always((x) => !x.out.some(Boolean), 6000); } },
    ],
    solve: 'DI1 !T4.Q TON:T1:4000 =\nT1.Q TON:T2:1000 =\nT2.Q TON:T3:4000 =\nT3.Q TON:T4:1000 =\nDI1 !T2.Q = DO1\n(T1.Q !T2.Q | T3.Q) = DO2\nT2.Q !T3.Q = DO3',
  },
  {
    id: plcId(10),
    after: ['plc-boxes', 'plc-start-warning'],
    title: t('Boxes with nobody there', 'Krabice bez obsluhy'),
    brief: t('While S1 (DI1) is at I the belt M1 (DO1) runs. After every 3 parts (B1, DI3) it stops, the changer Y1 (DO2) pushes the full box away for 2 seconds, and the belt goes on into the new one, by itself, all day.', 'Dokud je S1 (DI1) v poloze I, běží pás M1 (DO1). Po každých 3 dílech (B1, DI3) se zastaví, výměník Y1 (DO2) 2 sekundy odsouvá plnou krabici a pás pokračuje do nové, sám, celý den.'),
    success: t('The timer that ends the change also resets the counter. Nobody has to press anything.', 'Časovač, který ukončí výměnu, zároveň vynuluje čítač. Nikdo nemusí nic mačkat.'),
    knowledge: [K_CTU, K_TON, K_SCAN],
    plant: belt('belt-auto', true),
    pal: COUNTED,
    mem: true,
    goals: [
      { label: t('S1 at I: the belt runs. At 0 it stops.', 'S1 v poloze I: pás běží. V poloze 0 stojí.'), met: (rig) => { const r = rig().wait(50); return !r.on(1) && r.set('s1', 1).wait(500).on(1) && !r.set('s1', 0).wait(50).on(1); } },
      { label: t('After 3 parts the belt stops and Y1 works for 2 s.', 'Po 3 dílech se pás zastaví a Y1 pracuje 2 s.'), met: (rig) => { const r = rig().set('s1', 1); if (!r.until((x) => x.on(2), 8000)) return false; const t0 = r.now; return r.wait(20).always((x) => x.on(2) && !x.on(1), 1700) && r.until((x) => !x.on(2), 1000) && r.now - t0 < 2300 && r.wait(100).on(1); } },
      { label: t('Five boxes in a row, 3 parts in each, none on the floor.', 'Pět krabic za sebou, v každé 3 díly, žádný na zemi.'), met: (rig) => { const r = rig().set('s1', 1); return r.until((x) => x.m.boxes >= 5, 40000) && r.m.min === 3 && r.m.max === 3 && !r.fault; } },
    ],
    solve: 'DI3 CTU:C1:3:T1.Q = DO2\nC1.Q TON:T1:2000 =\nDI1 !C1.Q = DO1',
  },
];
