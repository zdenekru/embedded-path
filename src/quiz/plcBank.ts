/** Test questions of the three PLC hexes: PLC Basics, Ladder Logic 1 and Ladder Logic 2. */

import { t } from '../i18n';
import { choice, pick, type QuestionGen } from './quiz';

/** PLC Basics: wiring, inputs and outputs, the scan, finding faults. */
export const PLC_QUESTIONS: QuestionGen[] = [
  {
    id: 'plc-sink',
    make: (rng) => choice(
      rng,
      t('The outputs of the Patron S107 are NPN and switch to DOGND. Where does the coil of a 24 V relay go?', 'Výstupy Patron S107 jsou NPN a spínají k DOGND. Kam patří cívka relé na 24 V?'),
      t('Between +24 V and DO1', 'Mezi +24 V a DO1'),
      [t('Between DO1 and 0 V', 'Mezi DO1 a 0 V'), t('Between DI1 and DO1', 'Mezi DI1 a DO1'), t('Between +24 V and 0 V, beside the PLC', 'Mezi +24 V a 0 V, vedle PLC')],
      t('A switched-on NPN output joins DO1 to 0 V. One end of the coil sits on +24 V all the time, the other gets its 0 V from the output.', 'Sepnutý výstup NPN spojí DO1 s 0 V. Jeden konec cívky je pořád na +24 V, druhý dostane 0 V z výstupu.'),
    ),
  },
  {
    id: 'plc-dignd',
    make: (rng) => choice(
      rng,
      t('A button sends +24 V to DI1, the PLC runs, but the input never comes on. What was forgotten?', 'Tlačítko posílá +24 V na DI1, PLC běží, ale vstup se nikdy nezapne. Na co se zapomnělo?'),
      t('DIGND is not joined to 0 V', 'DIGND není spojené s 0 V'),
      [t('FBD is not joined to 0 V', 'FBD není spojené s 0 V'), t('The input needs 230 V', 'Vstup potřebuje 230 V'), t('A resistor in front of DI1', 'Rezistor před DI1')],
      t('An input measures between its terminal and DIGND. The inputs are isolated from the supply inside, so DIGND needs a wire of its own to 0 V.', 'Vstup měří mezi svou svorkou a DIGND. Vstupy jsou uvnitř od napájení oddělené, takže DIGND potřebuje vlastní vodič na 0 V.'),
    ),
  },
  {
    id: 'plc-fbd',
    make: (rng) => choice(
      rng,
      t('What is the terminal FBD on the Patron S107 for?', 'K čemu je na Patron S107 svorka FBD?'),
      t('Flyback diodes: joined to +24 V, they catch the kick of a coil', 'Ochranné diody: spojená s +24 V zachytí ráz cívky'),
      [t('A fifth output', 'Pátý výstup'), t('The ground of the inputs', 'Zem vstupů'), t('The program is loaded through it', 'Nahrává se přes ni program')],
      t('Each output has a diode inside, their common end is FBD. A coil switched off drives its current through it back to +24 V instead of through the transistor.', 'Každý výstup má uvnitř diodu, jejich společný konec je FBD. Vypnutá cívka přes ni požene proud zpátky na +24 V místo přes tranzistor.'),
    ),
  },
  {
    id: 'plc-rest',
    make: (rng) => choice(
      rng,
      t('A STOP button (NC) is wired to DI2 and nobody touches it. What does DI2 show?', 'Tlačítko STOP (NC) je zapojené na DI2 a nikdo na něj nesahá. Co ukazuje DI2?'),
      t('1', '1'),
      [t('0', '0'), t('It flickers', 'Bliká'), t('Nothing until the program runs', 'Nic, dokud neběží program')],
      t('A break contact is closed at rest and sends 24 V, so the input is on. It goes to 0 when pressed, or when its wire breaks.', 'Rozpínací kontakt je v klidu sepnutý a posílá 24 V, vstup je tedy zapnutý. Na 0 spadne po stisku, nebo když se přeruší vodič.'),
    ),
  },
  {
    id: 'plc-stop-why',
    make: (rng) => choice(
      rng,
      t('Why is a STOP button wired NC and not NO?', 'Proč se tlačítko STOP zapojuje jako NC, a ne NO?'),
      t('A broken wire then stops the machine instead of going unnoticed', 'Přerušený vodič pak stroj zastaví, místo aby si ho nikdo nevšiml'),
      [t('NC contacts carry more current', 'Kontakty NC snesou větší proud'), t('The PLC has only NC inputs', 'PLC má jen vstupy NC'), t('It saves electricity', 'Šetří to elektřinu')],
      t('Fail-safe: whatever goes wrong with the wire looks to the PLC like a pressed STOP.', 'Fail-safe: ať se s vodičem stane cokoli, PLC to vidí jako stisknutý STOP.'),
    ),
  },
  {
    id: 'plc-steps',
    make: (rng) => choice(
      rng,
      t('A PLC output should run a 230 V pump. What goes between them?', 'Výstup PLC má spouštět čerpadlo na 230 V. Co patří mezi ně?'),
      t('An interface relay, and a contactor behind it', 'Vazební relé a za ním stykač'),
      [t('Nothing: the output switches the pump itself', 'Nic: výstup sepne čerpadlo sám'), t('A bigger breaker', 'Větší jistič'), t('A resistor in series', 'Rezistor v sérii')],
      t('The transistor switches 24 V DC and at most 0.75 A. It drives the relay coil, the relay the contactor coil, the contactor the pump.', 'Tranzistor spíná 24 V DC a nejvýš 0.75 A. Ovládá cívku relé, relé cívku stykače a stykač čerpadlo.'),
    ),
  },
  {
    id: 'plc-directswitch',
    make: (rng) => choice(
      rng,
      t('What does DirectSwitch on the Patron do?', 'Co dělá na Patronu DirectSwitch?'),
      t('An output follows the input of the same number, with no program', 'Výstup kopíruje vstup se stejným číslem, bez programu'),
      [t('It switches the whole PLC off', 'Vypne celé PLC'), t('It loads the program from the inputs', 'Nahraje program přes vstupy'), t('It joins all the outputs in parallel', 'Spojí všechny výstupy paralelně')],
      t('It is a setting of the controller, handy for testing the wiring before there is any program.', 'Je to nastavení automatu a hodí se na vyzkoušení zapojení, dokud ještě žádný program není.'),
    ),
  },
  {
    id: 'plc-scan-order',
    make: (rng) => choice(
      rng,
      t('In what order does a PLC work?', 'V jakém pořadí PLC pracuje?'),
      t('Read inputs, rungs from the top down, write outputs, again', 'Načíst vstupy, příčky odshora dolů, zapsat výstupy, a znovu'),
      [t('All rungs at the same moment, like relays', 'Všechny příčky v tentýž okamžik, jako relé'), t('Only the rungs whose inputs have changed', 'Jen příčky, jejichž vstupy se změnily'), t('Write outputs, read inputs, rungs from the bottom up', 'Zapsat výstupy, načíst vstupy, příčky odspodu nahoru')],
      t('That round is the scan. It takes a few milliseconds, so it looks as if everything happened at once, until the order of two rungs matters.', 'Tomu kolečku se říká cyklus. Trvá pár milisekund, takže to vypadá, jako by se všechno dělo naráz, dokud nezáleží na pořadí dvou příček.'),
    ),
  },
  {
    id: 'plc-scan-twice',
    make: (rng) => choice(
      rng,
      t('Rung 1: DI1 → coil DO1. Rung 2: DI2 → coil DO1. DI1 is 1, DI2 is 0. What does DO1 do?', 'Příčka 1: DI1 → cívka DO1. Příčka 2: DI2 → cívka DO1. DI1 je 1, DI2 je 0. Co udělá DO1?'),
      t('Stays off: the last rung wins', 'Zůstane vypnutý: vyhraje poslední příčka'),
      [t('Is on: one of them is enough', 'Je zapnutý: stačí jedna z nich'), t('Clicks on and off all the time', 'Pořád zapíná a vypíná'), t('The PLC refuses the program', 'PLC program odmítne')],
      t('Outputs are switched only after the whole scan, and by then rung 2 has overwritten the 1 with a 0. For “or”, put both contacts in parallel in one rung.', 'Výstupy se přepnou až po celém cyklu, a to už příčka 2 přepsala 1 nulou. Pro „nebo“ dej oba kontakty paralelně do jedné příčky.'),
    ),
  },
  {
    id: 'plc-find-first',
    make: (rng) => choice(
      rng,
      t('A light does not react to its button. The input’s green LED on the PLC comes on when you press it. Where is the fault?', 'Světlo nereaguje na tlačítko. Zelená LED vstupu na PLC se po stisku rozsvítí. Kde je chyba?'),
      t('After the input: in the program, or on the output side', 'Až za vstupem: v programu, nebo na straně výstupu'),
      [t('In the button', 'V tlačítku'), t('In the wire from the button to the PLC', 'Ve vodiči od tlačítka k PLC'), t('DIGND is not connected', 'Není připojené DIGND')],
      t('The LED proves that the button, its wire and DIGND are fine. The next look goes to the live path in the program, then to the output LED.', 'LED dokazuje, že tlačítko, jeho vodič i DIGND jsou v pořádku. Dál se podívej na živou cestu v programu a pak na LED výstupu.'),
    ),
  },
  {
    id: 'plc-languages',
    make: (rng) => choice(
      rng,
      t('What does the standard IEC 61131-3 describe?', 'Co popisuje norma IEC 61131-3?'),
      t('The programming languages of PLCs, ladder among them', 'Programovací jazyky PLC, mezi nimi i žebříček'),
      [t('Wire colours in a cabinet', 'Barvy vodičů v rozvaděči'), t('Trip curves of breakers', 'Vypínací charakteristiky jističů'), t('The width of a DIN rail', 'Šířku DIN lišty')],
      t('Ladder Diagram, Function Block Diagram, Structured Text and two more, with the same timers and counters in all of them.', 'Ladder Diagram, Function Block Diagram, Structured Text a dva další, ve všech se stejnými časovači a čítači.'),
    ),
  },
];

/** Ladder Logic 1: contacts, holding, interlocks, memory and edges. */
export const LADDER_1_QUESTIONS: QuestionGen[] = [
  {
    id: 'plc-series',
    make(rng) {
      const par = pick(rng, [true, false]);
      return choice(
        rng,
        par ? t('Two NO contacts, DI1 and DI2, are in parallel in front of coil DO1. When is DO1 on?', 'Dva spínací kontakty, DI1 a DI2, jsou paralelně před cívkou DO1. Kdy je DO1 zapnutý?') : t('Two NO contacts, DI1 and DI2, are in series in front of coil DO1. When is DO1 on?', 'Dva spínací kontakty, DI1 a DI2, jsou v sérii před cívkou DO1. Kdy je DO1 zapnutý?'),
        par ? t('When at least one of them is 1', 'Když je aspoň jeden z nich 1') : t('Only when both are 1', 'Jen když jsou oba 1'),
        [par ? t('Only when both are 1', 'Jen když jsou oba 1') : t('When at least one of them is 1', 'Když je aspoň jeden z nich 1'), t('When exactly one of them is 1', 'Když je právě jeden z nich 1'), t('When both are 0', 'Když jsou oba 0')],
        t('Series is AND, parallel is OR: power needs every contact in a row, but only one way round.', 'Sériově je A zároveň, paralelně je NEBO: v řadě musí proud pustit každý kontakt, vedle sebe stačí jedna cesta.'),
      );
    },
  },
  {
    id: 'plc-nc-value',
    make(rng) {
      const v = pick(rng, [0, 1]);
      return choice(
        rng,
        t(`A rung has one NC contact ┤/├ DI3 and coil DO2. DI3 is ${v}. What is DO2?`, `Příčka má jeden rozpínací kontakt ┤/├ DI3 a cívku DO2. DI3 je ${v}. Co je DO2?`),
        v ? '0' : '1',
        [v ? '1' : '0', t('It keeps its last value', 'Drží si poslední hodnotu'), t('It blinks', 'Bliká')],
        t('┤/├ lets power through while its bit is 0. A plain coil writes in every scan what arrived, so it remembers nothing.', '┤/├ pustí proud, když je jeho bit 0. Obyčejná cívka zapíše v každém cyklu, co dorazilo, takže si nic nepamatuje.'),
      );
    },
  },
  {
    id: 'plc-stop-contact',
    make: (rng) => choice(
      rng,
      t('STOP is wired as a break contact (NC) to DI2. Which contact stands for it in the start–stop rung?', 'STOP je zapojený jako rozpínací (NC) na DI2. Který kontakt ho zastupuje v příčce start–stop?'),
      t('NO ┤ ├ DI2: the input is 1 at rest', 'Spínací ┤ ├ DI2: vstup je v klidu 1'),
      [t('NC ┤/├ DI2: the button is NC', 'Rozpínací ┤/├ DI2: tlačítko je NC'), t('A rising edge ┤P├ DI2', 'Náběžná hrana ┤P├ DI2'), t('None: an NC button needs no program', 'Žádný: tlačítko NC program nepotřebuje')],
      t('At rest the closed button sends 24 V, the bit is 1 and ┤ ├ passes. Pressed, or with its wire broken, the bit is 0 and the rung opens.', 'V klidu sepnuté tlačítko posílá 24 V, bit je 1 a ┤ ├ vede. Po stisku, nebo s přerušeným vodičem, je bit 0 a příčka se přeruší.'),
    ),
  },
  {
    id: 'lda-hold',
    make: (rng) => choice(
      rng,
      t('What keeps the motor on after START is let go in the rung (DI1 parallel DO1), then DI2, coil DO1?', 'Co drží motor zapnutý po puštění START v příčce (DI1 paralelně s DO1), pak DI2, cívka DO1?'),
      t('The contact DO1: the output holds itself', 'Kontakt DO1: výstup drží sám sebe'),
      [t('The contact DI2', 'Kontakt DI2'), t('The motor’s momentum', 'Setrvačnost motoru'), t('DI1 stays 1 until the next scan', 'DI1 zůstane 1 do dalšího cyklu')],
      t('In the scan after START is released, power flows through DO1, which was 1 in the scan before.', 'V cyklu po puštění START teče proud přes DO1, který byl v minulém cyklu 1.'),
    ),
  },
  {
    id: 'lda-stations',
    make: (rng) => choice(
      rng,
      t('A machine has three START and three STOP buttons (NC). How do their contacts sit in its rung?', 'Stroj má tři tlačítka START a tři STOP (NC). Jak jsou jejich kontakty v příčce?'),
      t('STARTs in parallel, STOPs in series', 'STARTy paralelně, STOPy v sérii'),
      [t('STARTs in series, STOPs in parallel', 'STARTy v sérii, STOPy paralelně'), t('All six in parallel', 'Všech šest paralelně'), t('All six in series', 'Všech šest v sérii')],
      t('Any START may start it: OR. Every STOP must agree that it runs: AND.', 'Spustit smí kterýkoli START: nebo. S chodem musí souhlasit každý STOP: a zároveň.'),
    ),
  },
  {
    id: 'plc-interlock',
    make: (rng) => choice(
      rng,
      t('K1 (DO1) lifts a gate, K2 (DO2) lowers it. What goes into the rung of DO1 so that both are never on?', 'K1 (DO1) zvedá vrata, K2 (DO2) je spouští. Co patří do příčky DO1, aby nikdy nebyly zapnuté oba?'),
      t('An NC contact of DO2 in series', 'Rozpínací kontakt DO2 v sérii'),
      [t('An NO contact of DO2 in series', 'Spínací kontakt DO2 v sérii'), t('An NC contact of DO2 in parallel', 'Rozpínací kontakt DO2 paralelně'), t('A second coil of DO2', 'Druhá cívka DO2')],
      t('While DO2 is on, its NC contact breaks the rung of DO1. The rung of DO2 gets the same with DO1: an interlock.', 'Dokud je DO2 zapnutý, jeho rozpínací kontakt přeruší příčku DO1. Příčka DO2 dostane totéž s DO1: blokování.'),
    ),
  },
  {
    id: 'plc-power-cut',
    make: (rng) => choice(
      rng,
      t('Power goes out and comes back. A motor was running through a self-holding rung with START and STOP. What does it do?', 'Vypadne proud a zase naskočí. Motor předtím běžel přes samodržnou příčku se START a STOP. Co udělá?'),
      t('It stays off until someone presses START', 'Zůstane stát, dokud někdo nestiskne START'),
      [t('It starts again by itself', 'Sám se zase rozběhne'), t('It starts if STOP is not pressed', 'Rozběhne se, když není stisknutý STOP'), t('It runs backwards', 'Běží pozpátku')],
      t('After a restart DO1 is 0, so its own contact is open and nothing closes the circle. A machine that starts by itself after a power cut can hurt someone.', 'Po restartu je DO1 0, takže jeho vlastní kontakt je rozepnutý a kruh nic neuzavře. Stroj, který se po výpadku sám rozběhne, může někoho zranit.'),
    ),
  },
  {
    id: 'plc-set-reset',
    make(rng) {
      const setLow = pick(rng, [true, false]);
      return choice(
        rng,
        setLow ? t('Reset of DO1 is in rung 1, Set of DO1 in rung 2. Both get power in the same scan. DO1 is:', 'Reset DO1 je v příčce 1, Set DO1 v příčce 2. Obě dostanou proud ve stejném cyklu. DO1 je:') : t('Set of DO1 is in rung 1, Reset of DO1 in rung 2. Both get power in the same scan. DO1 is:', 'Set DO1 je v příčce 1, Reset DO1 v příčce 2. Obě dostanou proud ve stejném cyklu. DO1 je:'),
        setLow ? t('On', 'Zapnutý') : t('Off', 'Vypnutý'),
        [setLow ? t('Off', 'Vypnutý') : t('On', 'Zapnutý'), t('As it was before', 'Jako předtím'), t('On for one scan, off for the next', 'Jeden cyklus zapnutý, další vypnutý')],
        t('The lower rung writes last, and what is written last goes to the terminal.', 'Spodní příčka zapisuje poslední a na svorku jde to, co se zapsalo naposled.'),
      );
    },
  },
  {
    id: 'lda-trip',
    make: (rng) => choice(
      rng,
      t('An overload tripped and has switched back by itself. Why should the motor not start again on its own?', 'Nadproudové relé vypnulo a samo se vrátilo. Proč se motor nemá sám rozběhnout?'),
      t('The cause is still there, and someone may be at the machine', 'Příčina trvá a u stroje může někdo být'),
      [t('The PLC would lose its program', 'PLC by přišlo o program'), t('Motors may start only once a day', 'Motor se smí rozběhnout jen jednou denně'), t('It would be started too quickly for the scan', 'Rozběhl by se moc rychle na cyklus')],
      t('So the fault is kept in a bit with Set, and a person resets it after having looked.', 'Proto se porucha uloží do bitu přes Set a zruší ji člověk, až se byl podívat.'),
    ),
  },
  {
    id: 'plc-edge-scans',
    make(rng) {
      const ms = pick(rng, [200, 300, 500, 800]);
      return {
        kind: 'number',
        prompt: t(`The scan takes 10 ms. A button is held for ${ms} ms. In how many scans, about, does a plain NO contact of it let power through?`, `Cyklus trvá 10 ms. Tlačítko držíš ${ms} ms. V kolika cyklech asi jeho obyčejný spínací kontakt pustí proud?`),
        unit: t('scans', 'cyklů'),
        answer: ms / 10,
        explain: t(`${ms} ms ÷ 10 ms = ${ms / 10} scans. That is why switching something over once per press needs an edge ┤P├: it passes in just one of them.`, `${ms} ms ÷ 10 ms = ${ms / 10} cyklů. Proto potřebuje přepnutí jednou na stisk hranu ┤P├: ta pustí jen v jediném z nich.`),
      };
    },
  },
  {
    id: 'lda-steps',
    make: (rng) => choice(
      rng,
      t('M1 is an edge. Rung 2: M1 and DO1 → Set DO2. Rung 3: M1 and DO2 → Set DO3. DO1 is on. What does one press do?', 'M1 je hrana. Příčka 2: M1 a DO1 → Set DO2. Příčka 3: M1 a DO2 → Set DO3. DO1 je zapnutý. Co udělá jeden stisk?'),
      t('DO2 and DO3 both come on', 'Zapne se DO2 i DO3'),
      [t('Only DO2 comes on', 'Zapne se jen DO2'), t('Only DO3 comes on', 'Zapne se jen DO3'), t('Nothing', 'Nic')],
      t('Rung 3 runs in the same scan and already sees the new DO2. Write the last step first, and one press makes one step.', 'Příčka 3 běží ve stejném cyklu a nové DO2 už vidí. Napiš poslední krok jako první a jeden stisk udělá jeden krok.'),
    ),
  },
];

/** Ladder Logic 2: timers, counters and both together. */
export const LADDER_2_QUESTIONS: QuestionGen[] = [
  {
    id: 'ldb-short-press',
    make: (rng) => choice(
      rng,
      t('TON with PT = 5 s. A button in front of it is held for 3 s and let go. What does Q do?', 'TON s PT = 5 s. Tlačítko před ním držíš 3 s a pustíš. Co udělá Q?'),
      t('It never comes on', 'Vůbec se nezapne'),
      [t('It comes on 2 s later', 'Zapne se o 2 s později'), t('It is on for 3 s', 'Je zapnuté 3 s'), t('It comes on at once', 'Zapne se hned')],
      t('TON must have power for the whole time PT. When the power goes, ET falls back to zero.', 'TON musí mít proud po celou dobu PT. Když proud zmizí, ET spadne na nulu.'),
    ),
  },
  {
    id: 'ldb-fan',
    make: (rng) => choice(
      rng,
      t('A fan should run on for a minute after the light is switched off. Which block?', 'Ventilátor má po zhasnutí světla ještě minutu běžet. Který blok?'),
      t('TOF', 'TOF'),
      [t('TON', 'TON'), t('CTU', 'CTU'), t('A rising edge ┤P├', 'Náběžná hrana ┤P├')],
      t('TOF comes on at once and goes off the time PT after its power has gone.', 'TOF se zapne hned a vypne se až čas PT poté, co proud zmizel.'),
    ),
  },
  {
    id: 'ldb-stand',
    make: (rng) => choice(
      rng,
      t('A part stops in the light barrier for a whole minute. By how much does CTU go up?', 'Díl zůstane ve světelné závoře stát celou minutu. O kolik se zvýší CTU?'),
      t('By 1', 'O 1'),
      [t('By 60', 'O 60'), t('By one per scan, some 6000', 'O jedničku za cyklus, asi o 6000'), t('By 0', 'O 0')],
      t('A counter counts edges, the moment when power arrives. How long it then stays makes no difference.', 'Čítač počítá hrany, tedy okamžik, kdy proud dorazí. Jak dlouho pak trvá, je jedno.'),
    ),
  },
  {
    id: 'ldb-reset-held',
    make: (rng) => choice(
      rng,
      t('R of a counter is 1 all the time. Parts go by. What does CV show?', 'R čítače je pořád 1. Kolem jezdí díly. Co ukazuje CV?'),
      t('0', '0'),
      [t('The number of parts', 'Počet dílů'), t('The preset PV', 'Předvolbu PV'), t('It counts down', 'Počítá dolů')],
      t('R does not only clear CV, it holds it at zero for as long as it is 1.', 'R hodnotu CV nejen vynuluje, ale drží ji na nule, dokud je 1.'),
    ),
  },
  {
    id: 'ldb-updown',
    make: (rng) => choice(
      rng,
      t('A car park counts with CTUD. One car leaves and the loop at the way out misses it. What follows?', 'Parkoviště počítá pomocí CTUD. Jedno auto odjede a smyčka na výjezdu ho nezaznamená. Co z toho plyne?'),
      t('The count stays one too high until someone corrects it', 'Číslo zůstane o jedno vyšší, dokud ho někdo neopraví'),
      [t('It corrects itself with the next car', 'Opraví se samo s dalším autem'), t('The counter stops', 'Čítač se zastaví'), t('CV jumps to zero', 'CV skočí na nulu')],
      t('A counter knows only its edges. That is why the car park has a key switch for the reset.', 'Čítač zná jen svoje hrany. Proto má parkoviště klíčový spínač na vynulování.'),
    ),
  },
  {
    id: 'ldb-blink',
    make(rng) {
      const a = pick(rng, [200, 300, 500]);
      const b = pick(rng, [300, 500, 800]);
      return {
        kind: 'number',
        prompt: t(`Two timers chase each other: T1 with ${a} ms, T2 with ${b} ms. How long is one whole blink, on and off together?`, `Dva časovače se honí: T1 má ${a} ms, T2 ${b} ms. Jak dlouhé je jedno celé bliknutí, světlo a tma dohromady?`),
        unit: 'ms',
        answer: a + b,
        explain: t(`T1.Q is off for T1’s time and on for T2’s: ${a} + ${b} = ${a + b} ms.`, `T1.Q je vypnuté po dobu T1 a zapnuté po dobu T2: ${a} + ${b} = ${a + b} ms.`),
      };
    },
  },
  {
    id: 'ldb-ticks',
    make(rng) {
      const s = pick(rng, [5, 10, 30]);
      const n = pick(rng, [12, 20, 60]);
      return {
        kind: 'number',
        prompt: t(`A timer that restarts itself ticks every ${s} s, a counter with PV = ${n} counts the ticks. After how many minutes does its Q come on?`, `Časovač, který se sám restartuje, tikne každých ${s} s a čítač s PV = ${n} tiky počítá. Za kolik minut se zapne jeho Q?`),
        unit: 'min', // i18n-ignore (unit)
        answer: (s * n) / 60,
        explain: t(`${n} ticks × ${s} s = ${s * n} s = ${(s * n) / 60} min.`, `${n} tiků × ${s} s = ${s * n} s = ${(s * n) / 60} min.`),
      };
    },
  },
  {
    id: 'ldb-phase',
    make: (rng) => choice(
      rng,
      t('T1.Q starts T2. When is the rung ┤ ├ T1.Q ┤/├ T2.Q on?', 'T1.Q spouští T2. Kdy vede příčka ┤ ├ T1.Q ┤/├ T2.Q?'),
      t('For T2’s time, after T1 has run out', 'Po dobu T2, poté co doběhl T1'),
      [t('For T1’s time, from the start', 'Po dobu T1, od začátku'), t('All the time', 'Pořád'), t('For one scan only', 'Jen jeden cyklus')],
      t('T1.Q opens the phase, T2.Q closes it. A chain of timers cuts time into phases this way.', 'T1.Q fázi otevře a T2.Q ji zavře. Řetěz časovačů takhle krájí čas na fáze.'),
    ),
  },
];
