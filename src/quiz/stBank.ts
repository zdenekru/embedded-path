/** Test questions of the three Structured Text hexes. */

import { t } from '../i18n';
import { choice, nice, pick, type QuestionGen } from './quiz';

/** Structured Text 1: statements, logic, IF, variables, edges. */
export const ST_1_QUESTIONS: QuestionGen[] = [
  {
    id: 'sta-assign',
    make: (rng) => choice(
      rng,
      t('Which line switches DO1 on while DI1 is on?', 'Který řádek zapne DO1, dokud je zapnuté DI1?'),
      'DO1 := DI1;',
      ['DO1 = DI1;', 'DI1 := DO1;', 'DO1 := DI1'],
      t(':= writes the right side into the left one. A plain = only compares, an input cannot be written, and every statement needs its semicolon.', ':= zapíše pravou stranu do levé. Samotné = jen porovnává, do vstupu se zapisovat nedá a každý příkaz potřebuje středník.'),
    ),
  },
  {
    id: 'sta-priority',
    make: (rng) => choice(
      rng,
      t('DO1 := DI1 OR DI2 AND DI3; Only DI1 is TRUE. What is DO1?', 'DO1 := DI1 OR DI2 AND DI3; TRUE je jen DI1. Co je DO1?'),
      'TRUE',
      ['FALSE', t('A mistake: brackets are missing', 'Chyba: chybí závorky'), t('It flickers', 'Bliká')],
      t('AND goes first: DI1 OR (DI2 AND DI3). DI1 alone is enough.', 'AND má přednost: DI1 OR (DI2 AND DI3). Stačí samotné DI1.'),
    ),
  },
  {
    id: 'sta-remember',
    make: (rng) => choice(
      rng,
      t('The whole program is IF DI1 THEN DO1 := TRUE; END_IF; You press DI1 and let go. What does DO1 do?', 'Celý program je IF DI1 THEN DO1 := TRUE; END_IF; Stiskneš DI1 a pustíš. Co udělá DO1?'),
      t('It comes on and stays on', 'Zapne se a zůstane zapnuté'),
      [t('It is on only while you press', 'Je zapnuté, jen dokud mačkáš'), t('It stays off', 'Zůstane vypnuté'), t('It comes on when you let go', 'Zapne se, když pustíš')],
      t('When the condition is FALSE the line is skipped. Nothing writes FALSE, so the TRUE stays.', 'Když podmínka neplatí, řádek se přeskočí. FALSE nikdo nezapíše, takže TRUE zůstane.'),
    ),
  },
  {
    id: 'sta-elsif',
    make: (rng) => choice(
      rng,
      t('In IF … ELSIF … ELSE two conditions are TRUE at once. What is done?', 'V IF … ELSIF … ELSE platí dvě podmínky najednou. Co se provede?'),
      t('Only the part of the upper one', 'Jen část u té horní'),
      [t('Both parts, one after the other', 'Obě části po sobě'), t('Only the part of the lower one', 'Jen část u té dolní'), t('The ELSE part', 'Část ELSE')],
      t('It goes from the top and takes the first that holds. The rest is skipped: the order is the priority.', 'Jde se odshora a vezme se první, která platí. Zbytek se přeskočí: pořadí je přednost.'),
    ),
  },
  {
    id: 'sta-twice',
    make: (rng) => choice(
      rng,
      t('Line 1: DO1 := DI1; line 2: DO1 := DI2; When is DO1 on?', 'Řádek 1: DO1 := DI1; řádek 2: DO1 := DI2; Kdy je DO1 zapnuté?'),
      t('While DI2 is on', 'Dokud je zapnuté DI2'),
      [t('While DI1 is on', 'Dokud je zapnuté DI1'), t('While either of them is on', 'Dokud je zapnuté kterékoli z nich'), t('While both are on', 'Dokud jsou zapnuté obě')],
      t('The last write wins, and only then are the outputs switched. “Either” is DO1 := DI1 OR DI2;', 'Vyhraje poslední zápis a výstupy se sepnou až potom. „Kterékoli“ je DO1 := DI1 OR DI2;'),
    ),
  },
  {
    id: 'sta-nc',
    make: (rng) => choice(
      rng,
      t('STOP is a break contact (NC) on DI2. How do you write “STOP is pressed”?', 'STOP je rozpínací kontakt (NC) na DI2. Jak napíšeš „STOP je stisknutý“?'),
      'NOT DI2', // i18n-ignore (program text)
      ['DI2', 'DI2 := FALSE', 'DI2 OR TRUE'],
      t('At rest it sends 24 V, so DI2 is TRUE. Pressed, or with a broken wire, it is FALSE.', 'V klidu posílá 24 V, takže DI2 je TRUE. Stisknutý, nebo s přerušeným vodičem, je FALSE.'),
    ),
  },
  {
    id: 'sta-edge-in-if',
    make: (rng) => choice(
      rng,
      t('Where does the call press(CLK := DI1); of an R_TRIG belong?', 'Kam patří volání press(CLK := DI1); bloku R_TRIG?'),
      t('Where it is done in every scan', 'Tam, kde se provede v každém cyklu'),
      [t('Inside IF DI1 THEN', 'Dovnitř IF DI1 THEN'), t('Between VAR and END_VAR', 'Mezi VAR a END_VAR'), t('It need not be called, declaring it is enough', 'Volat se nemusí, stačí ho založit')],
      t('It compares now with the last time it was called. Called only while DI1 is on, it never sees DI1 go off.', 'Porovnává teď s tím, co viděl při minulém volání. Když ho voláš jen při zapnutém DI1, nikdy neuvidí, že se DI1 vypnulo.'),
    ),
  },
  {
    id: 'sta-toggles',
    make(rng) {
      const n = pick(rng, [5, 7, 8, 12]);
      return choice(
        rng,
        t(`IF press.Q THEN DO1 := NOT DO1; END_IF; DO1 starts at FALSE and the button is pressed ${n} times. What is DO1?`, `IF press.Q THEN DO1 := NOT DO1; END_IF; DO1 začíná na FALSE a tlačítko někdo stiskne ${n}krát. Co je DO1?`),
        n % 2 ? 'TRUE' : 'FALSE',
        [n % 2 ? 'FALSE' : 'TRUE', t('It depends on how long each press was', 'Záleží, jak dlouhé stisky byly')],
        t(`Each press turns it over once. After an ${n % 2 ? 'odd' : 'even'} number it is ${n % 2 ? 'TRUE' : 'FALSE'}.`, `Každý stisk ho jednou obrátí. Po ${n % 2 ? 'lichém' : 'sudém'} počtu je ${n % 2 ? 'TRUE' : 'FALSE'}.`),
      );
    },
  },
];

/** Structured Text 2: whole numbers, timers, counters, steps. */
export const ST_2_QUESTIONS: QuestionGen[] = [
  {
    id: 'stb-divide',
    make(rng) {
      const b = pick(rng, [3, 4, 6]);
      const a = b * pick(rng, [2, 3, 5]) + pick(rng, [1, 2]);
      return {
        kind: 'number',
        prompt: t(`n is an INT. What is n after n := ${a} / ${b}; ?`, `n je INT. Kolik je n po n := ${a} / ${b}; ?`),
        unit: '',
        answer: Math.trunc(a / b),
        explain: t(`Whole numbers divide without the rest: ${a} / ${b} is ${Math.trunc(a / b)}, and ${a} MOD ${b} is ${a % b}.`, `Celá čísla dělí beze zbytku: ${a} / ${b} je ${Math.trunc(a / b)} a ${a} MOD ${b} je ${a % b}.`),
      };
    },
  },
  {
    id: 'stb-mod',
    make(rng) {
      const b = pick(rng, [3, 4, 5, 7]);
      const a = b * pick(rng, [2, 4, 6]) + pick(rng, [1, 2]);
      return {
        kind: 'number',
        prompt: t(`How much is ${a} MOD ${b}?`, `Kolik je ${a} MOD ${b}?`),
        unit: '',
        answer: a % b,
        explain: t(`${b} fits into ${a} ${Math.trunc(a / b)} times, and ${a % b} is left over.`, `${b} se do ${a} vejde ${Math.trunc(a / b)}krát a zbyde ${a % b}.`),
      };
    },
  },
  {
    id: 'stb-runaway',
    make(rng) {
      const s = pick(rng, [2, 3, 5]);
      return {
        kind: 'number',
        prompt: t(`IF DI1 THEN n := n + 1; END_IF; without an edge, one scan every 10 ms. DI1 is held for ${s} s. By how much does n grow?`, `IF DI1 THEN n := n + 1; END_IF; bez hrany, jeden cyklus každých 10 ms. DI1 držíš ${s} s. O kolik n vzroste?`),
        unit: '',
        answer: s * 100,
        explain: t(`Once per scan: ${s} s / 10 ms = ${s * 100}. To count presses, add only when press.Q is TRUE.`, `Jednou za cyklus: ${s} s / 10 ms = ${s * 100}. Když chceš počítat stisky, přičítej, jen když je press.Q TRUE.`),
      };
    },
  },
  {
    id: 'stb-time',
    make: (rng) => choice(
      rng,
      t('How do you write a minute and a half?', 'Jak se zapíše minuta a půl?'),
      'T#1m30s',
      ['1.5', 'T#1:30', '90s'],
      t('A time begins with T# and has its units in it: T#1m30s, or T#90s.', 'Čas začíná T# a má v sobě jednotky: T#1m30s, nebo T#90s.'),
    ),
  },
  {
    id: 'stb-wait',
    make: (rng) => choice(
      rng,
      t('T1(IN := DI1, PT := T#5s); What does the program do during those 5 seconds?', 'T1(IN := DI1, PT := T#5s); Co dělá program během těch 5 sekund?'),
      t('It goes on running, scan after scan', 'Běží dál, cyklus za cyklem'),
      [t('It waits on this line', 'Čeká na tomhle řádku'), t('It skips the lines below', 'Přeskakuje řádky pod ním'), t('It keeps the outputs off', 'Drží výstupy vypnuté')],
      t('A timer only looks at the clock each time it is called. Everything else goes on as usual.', 'Časovač se při každém volání jen podívá na hodiny. Všechno ostatní běží jako obvykle.'),
    ),
  },
  {
    id: 'stb-case',
    make: (rng) => choice(
      rng,
      t('CASE step OF has the parts 0, 1 and 2, no ELSE, and step is 7. What happens?', 'CASE step OF má části 0, 1 a 2, žádné ELSE, a step je 7. Co se stane?'),
      t('None of the parts is done', 'Neprovede se žádná část'),
      [t('The last part is done', 'Provede se poslední část'), t('The PLC stops', 'PLC se zastaví'), t('step goes back to 0', 'step se vrátí na 0')],
      t('And in the next scan again nothing: the machine stands for ever. An ELSE that sets step := 0 gets it out.', 'A v dalším cyklu zase nic: stroj stojí navždy. Pomůže ELSE, které nastaví step := 0.'),
    ),
  },
  {
    id: 'stb-tp',
    make: (rng) => choice(
      rng,
      t('Each press should open a valve for exactly 2 s, however long the button is held. Which block?', 'Každý stisk má otevřít ventil přesně na 2 s, ať tlačítko držíš jakkoli dlouho. Který blok?'),
      'TP',
      ['TON', 'TOF', 'R_TRIG'],
      t('TP gives a pulse of a fixed length. TOF would add 2 s to the time you hold the button.', 'TP dá impulz pevné délky. TOF by k době držení 2 s přidal.'),
    ),
  },
  {
    id: 'stb-ctud',
    make(rng) {
      const a = pick(rng, [7, 9, 12]);
      const b = pick(rng, [2, 3, 5]);
      return {
        kind: 'number',
        prompt: t(`A CTUD starts at 0 and gets ${a} edges on CU and ${b} on CD. What is CV?`, `CTUD začíná na 0 a dostane ${a} hran na CU a ${b} na CD. Kolik je CV?`),
        unit: '',
        answer: a - b,
        explain: t(`${a} up, ${b} down: ${a - b}. QU is TRUE when that is at least PV.`, `${a} nahoru, ${b} dolů: ${a - b}. QU je TRUE, když je to aspoň PV.`),
      };
    },
  },
];

/** Structured Text 3: analog values, arrays, own functions and blocks. */
export const ST_3_QUESTIONS: QuestionGen[] = [
  {
    id: 'stc-scale',
    make(rng) {
      const top = pick(rng, [50, 200, 400]);
      const v = pick(rng, [2.5, 4, 6, 7.5]);
      return {
        kind: 'number',
        prompt: t(`A pressure sensor gives 0–10 V for 0–${top} kPa. AI1 reads ${v} V. How much is that?`, `Snímač tlaku dává 0–10 V pro 0–${top} kPa. AI1 ukazuje ${v} V. Kolik to je?`),
        unit: 'kPa', // i18n-ignore (unit)
        answer: (v / 10) * top,
        explain: t(`${v} V is ${v * 10} % of the range: ${v} / 10 × ${top} = ${nice((v / 10) * top)} kPa.`, `${v} V je ${v * 10} % rozsahu: ${v} / 10 × ${top} = ${nice((v / 10) * top)} kPa.`),
      };
    },
  },
  {
    id: 'stc-bits',
    make: () => ({
      kind: 'number',
      prompt: t('An analog input for 0–10 V has 12 bits. How many millivolts is one step, roughly?', 'Analogový vstup 0–10 V má 12 bitů. Kolik milivoltů je zhruba jeden krok?'),
      unit: 'mV',
      answer: 10000 / 4096,
      tolerance: 0.05,
      explain: t('12 bits are 4096 steps: 10 000 mV / 4096 ≈ 2.4 mV.', '12 bitů je 4096 kroků: 10 000 mV / 4096 ≈ 2.4 mV.'),
    }),
  },
  {
    id: 'stc-limit',
    make(rng) {
      const v = pick(rng, [-4, 1, 9.5, 14]);
      const out = Math.min(8, Math.max(3, v));
      return {
        kind: 'number',
        prompt: t(`How much is LIMIT(3.0, ${v.toFixed(1)}, 8.0)?`, `Kolik je LIMIT(3.0, ${v.toFixed(1)}, 8.0)?`),
        unit: '',
        answer: out,
        explain: t(`The value must stay between 3 and 8, so ${v} becomes ${out}.`, `Hodnota musí zůstat mezi 3 a 8, takže z ${v} bude ${out}.`),
      };
    },
  },
  {
    id: 'stc-hysteresis',
    make: (rng) => choice(
      rng,
      t('IF level < 30.0 THEN DO1 := TRUE; END_IF; IF level > 80.0 THEN DO1 := FALSE; END_IF; The level is 50. Is the pump on?', 'IF level < 30.0 THEN DO1 := TRUE; END_IF; IF level > 80.0 THEN DO1 := FALSE; END_IF; Hladina je 50. Běží čerpadlo?'),
      t('It does whatever it was doing before', 'Dělá to, co dělalo předtím'),
      [t('Yes', 'Ano'), t('No', 'Ne'), t('It clicks on and off', 'Cvaká, zapíná se a vypíná')],
      t('Neither line writes anything in between. That gap is the hysteresis, and it saves the pump.', 'Mezi mezemi nezapíše nic ani jeden řádek. Ta mezera je hystereze a čerpadlo šetří.'),
    ),
  },
  {
    id: 'stc-error',
    make(rng) {
      const temp = pick(rng, [47, 48, 46]);
      const k = pick(rng, [1, 2]);
      return {
        kind: 'number',
        prompt: t(`AO1 := LIMIT(0.0, (50.0 - temp) * ${k}.0, 10.0); temp is ${temp}.0. How many volts?`, `AO1 := LIMIT(0.0, (50.0 - temp) * ${k}.0, 10.0); temp je ${temp}.0. Kolik je to voltů?`),
        unit: 'V',
        answer: (50 - temp) * k,
        explain: t(`The error is ${50 - temp}, times ${k} is ${(50 - temp) * k} V. The closer to 50, the gentler it heats.`, `Odchylka je ${50 - temp}, krát ${k} je ${(50 - temp) * k} V. Čím blíž k 50, tím jemněji topí.`),
      };
    },
  },
  {
    id: 'stc-while',
    make: (rng) => choice(
      rng,
      t('WHILE NOT DI1 DO … END_WHILE; is meant to wait for a button. What happens?', 'WHILE NOT DI1 DO … END_WHILE; má počkat na tlačítko. Co se stane?'),
      t('The scan never ends and the watchdog stops the PLC', 'Cyklus neskončí a watchdog PLC zastaví'),
      [t('It waits until the button is pressed', 'Počká, až se tlačítko stiskne'), t('The loop is done once per scan', 'Smyčka se provede jednou za cyklus'), t('Nothing, it is skipped', 'Nic, přeskočí se')],
      t('Inputs are read between scans. Inside the loop DI1 never changes, however hard you press.', 'Vstupy se čtou mezi cykly. Uvnitř smyčky se DI1 nezmění, ať mačkáš, jak chceš.'),
    ),
  },
  {
    id: 'stc-fn-or-fb',
    make: (rng) => choice(
      rng,
      t('You want to write a delay of your own that remembers when it started. FUNCTION or FUNCTION_BLOCK?', 'Chceš si napsat vlastní zpoždění, které si pamatuje, kdy začalo. FUNCTION, nebo FUNCTION_BLOCK?'),
      t('FUNCTION_BLOCK: it keeps its variables from scan to scan', 'FUNCTION_BLOCK: drží si proměnné z cyklu na cyklus'),
      [t('FUNCTION: it is faster', 'FUNCTION: je rychlejší'), t('Either, they are the same', 'Kterýkoli, je to totéž'), t('Neither, only the maker can add blocks', 'Ani jedno, bloky přidává jen výrobce')],
      t('A FUNCTION starts fresh with every call and only gives back a value. Whatever needs a memory is a FUNCTION_BLOCK.', 'FUNCTION začíná při každém volání nanovo a jen vrátí hodnotu. Co potřebuje paměť, je FUNCTION_BLOCK.'),
    ),
  },
  {
    id: 'stc-array',
    make: (rng) => choice(
      rng,
      t('a : ARRAY[1..10] OF REAL; and the program reads a[11]. What does our PLC do?', 'a : ARRAY[1..10] OF REAL; a program čte a[11]. Co udělá naše PLC?'),
      t('It stops with a fault', 'Zastaví se s poruchou'),
      [t('It gives 0.0', 'Dá 0.0'), t('It gives a[1]', 'Dá a[1]'), t('The array grows by one', 'Pole se o jedno zvětší')],
      t('There is no such place. Check the index first, or let FOR run exactly from 1 to 10.', 'Takové místo neexistuje. Index nejdřív zkontroluj, nebo nech FOR jít přesně od 1 do 10.'),
    ),
  },
];
