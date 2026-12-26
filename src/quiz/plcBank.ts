/** Test questions of the PLC hex: the controller's wiring, reading ladder logic, timers and counters. */

import { t } from '../i18n';
import { choice, pick, type QuestionGen } from './quiz';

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
