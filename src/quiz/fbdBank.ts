/** Test questions of the three Function Block hexes. */

import { t } from '../i18n';
import { choice, pick, type QuestionGen } from './quiz';

/** Function Blocks 1: blocks and lines, gates, lines that run back, flip-flops, edges. */
export const FB_1_QUESTIONS: QuestionGen[] = [
  {
    id: 'fba-pins',
    make: (rng) => choice(
      rng,
      t('Which of these is not allowed on the sheet?', 'Co z toho na listu nejde?'),
      t('Two lines into one input', 'Dvě čáry do jednoho vstupu'),
      [t('Two lines out of one output', 'Dvě čáry z jednoho výstupu'), t('A line back into an earlier block', 'Čára zpátky do dřívějšího bloku'), t('Two blocks that read DI1', 'Dva bloky, které čtou DI1')],
      t('An input would not know which value to take. To join two signals you need a gate: OR or AND.', 'Vstup by nevěděl, kterou hodnotu vzít. Dva signály spojí až hradlo: OR nebo AND.'),
    ),
  },
  {
    id: 'fba-gate',
    make: (rng) => {
      const [name, a, b] = pick(rng, [['AND', 1, 0], ['AND', 1, 1], ['OR', 0, 1], ['OR', 0, 0], ['XOR', 1, 1], ['XOR', 1, 0]] as const);
      const v = name === 'AND' ? a & b : name === 'OR' ? a | b : a ^ b;
      return choice(
        rng,
        t(`${name} with the inputs ${a} and ${b}, and a bubble on the pin its output leads to. What does that pin get?`, `${name} se vstupy ${a} a ${b} a kolečko na vývodu, kam vede jeho výstup. Co ten vývod dostane?`),
        String(1 - v),
        [String(v), t('Neither: it flickers', 'Ani jedno: bliká')],
        t(`${name} gives ${v}, and the bubble makes ${1 - v} of it.`, `${name} dá ${v} a kolečko z toho udělá ${1 - v}.`),
      );
    },
  },
  {
    id: 'fba-ladder',
    make: (rng) => {
      const and = rng() < 0.5;
      return choice(
        rng,
        and ? t('In a ladder two contacts stand in series. Which block is that?', 'V žebříčku jsou dva kontakty v sérii. Který blok je to?') : t('In a ladder two contacts stand side by side, in parallel. Which block is that?', 'V žebříčku jsou dva kontakty vedle sebe, paralelně. Který blok je to?'),
        and ? 'AND' : 'OR',
        [and ? 'OR' : 'AND', 'XOR', 'SR'],
        t('In series both must let the power through: AND. In parallel one is enough: OR.', 'V sérii musí pustit oba: AND. Paralelně stačí jeden: OR.'),
      );
    },
  },
  {
    id: 'fba-decoder',
    make: (rng) => {
      const n = pick(rng, [2, 3, 4, 5]);
      return {
        kind: 'number',
        prompt: t(`How many different positions can ${n} switches have together?`, `Kolik různých poloh mají dohromady ${n} ${n < 5 ? 'přepínače' : 'přepínačů'}?`),
        unit: '',
        answer: 2 ** n,
        explain: t(`Every switch doubles the number: 2 to the power of ${n} is ${2 ** n}. A decoder has an AND for each.`, `Každý přepínač počet zdvojnásobí: 2 na ${n}. je ${2 ** n}. Dekodér má pro každou jeden AND.`),
      };
    },
  },
  {
    id: 'fba-dashed',
    make: (rng) => choice(
      rng,
      t('A line runs back into an earlier block and is drawn dashed. Which value does it bring?', 'Čára vede zpátky do dřívějšího bloku a je čárkovaná. Jakou hodnotu přináší?'),
      t('The one from the last scan', 'Tu z minulého cyklu'),
      [t('The one from this scan', 'Tu z tohoto cyklu'), t('Always 0', 'Vždycky 0'), t('The one from the next scan', 'Tu z příštího cyklu')],
      t('The earlier block has its turn first, so the new value is not there yet. The old one is 10 ms old.', 'Dřívější blok přijde na řadu první, takže nová hodnota ještě není. Ta stará je stará 10 ms.'),
    ),
  },
  {
    id: 'fba-priority',
    make: (rng) => {
      const sr = rng() < 0.5;
      return choice(
        rng,
        t(`${sr ? 'SR' : 'RS'}: Set and Reset are both 1. What is Q1?`, `${sr ? 'SR' : 'RS'}: Set i Reset jsou 1. Co je Q1?`),
        sr ? '1' : '0',
        [sr ? '0' : '1', t('What it was before', 'To, co bylo předtím'), t('It flickers', 'Bliká')],
        t('The pin with the number 1 wins: S1 in SR, R1 in RS.', 'Vyhraje vývod s číslem 1: v SR je to S1, v RS R1.'),
      );
    },
  },
  {
    id: 'fba-motor',
    make: (rng) => choice(
      rng,
      t('Which flip-flop suits a motor with START and STOP?', 'Který klopný obvod patří k motoru se START a STOP?'),
      t('RS: with both pressed STOP wins', 'RS: při obou stisknutých vyhraje STOP'),
      [t('SR: with both pressed START wins', 'SR: při obou stisknutých vyhraje START'), t('R_TRIG: it forgets by itself', 'R_TRIG: zapomene sám'), t('Either, it makes no difference', 'Kterýkoli, je to jedno')],
      t('Stopping must always be stronger. SR is for alarms, where the fault must win over the acknowledgement.', 'Zastavení musí být vždycky silnější. SR patří k alarmům, kde má porucha vyhrát nad potvrzením.'),
    ),
  },
  {
    id: 'fba-nc',
    make: (rng) => choice(
      rng,
      t('STOP is a break contact (NC). How does its input go to R1 of an RS?', 'STOP je rozpínací kontakt (NC). Jak vede jeho vstup na R1 bloku RS?'),
      t('With a bubble', 'S kolečkem'),
      [t('Straight, without a bubble', 'Rovnou, bez kolečka'), t('Through R_TRIG', 'Přes R_TRIG'), t('It cannot go there', 'Tam vést nemůže')],
      t('At rest the input is 1, and a 1 on R1 would switch off for ever. The bubble makes “pressed or cut” into the 1.', 'V klidu je vstup 1 a 1 na R1 by vypínala pořád. Díky kolečku je 1 „stisknuté nebo přestřižené“.'),
    ),
  },
  {
    id: 'fba-toggle',
    make: (rng) => choice(
      rng,
      t('A button leads straight into an XOR together with DO1, without R_TRIG, and the XOR writes DO1. You hold it for a second. What does the light do?', 'Tlačítko vede rovnou do XOR spolu s DO1, bez R_TRIG, a XOR zapisuje DO1. Držíš ho sekundu. Co dělá světlo?'),
      t('It changes a hundred times', 'Stokrát se změní'),
      [t('It changes once', 'Změní se jednou'), t('Nothing', 'Nic'), t('It is lit while you hold', 'Svítí, dokud držíš')],
      t('One change per scan, a scan every 10 ms. R_TRIG makes a single 1 out of the whole press.', 'Jedna změna za cyklus, cyklus každých 10 ms. R_TRIG udělá z celého stisku jedinou 1.'),
    ),
  },
  {
    id: 'fba-search',
    make: (rng) => choice(
      rng,
      t('An output on somebody else’s sheet does the wrong thing. Where do you start looking?', 'Výstup na cizím listu dělá něco špatně. Kde začneš hledat?'),
      t('At the output, and back along its line', 'U výstupu a po jeho čáře zpátky'),
      [t('At the block with the number 1', 'U bloku s číslem 1'), t('At the top left', 'Vlevo nahoře'), t('Delete everything and start afresh', 'Všechno smazat a začít znovu')],
      t('Only what leads to that output can be to blame. At each block compare the inputs with what they should be.', 'Vinu může mít jen to, co k tomu výstupu vede. U každého bloku porovnej vstupy s tím, co mají být.'),
    ),
  },
];

/** Function Blocks 2: timers, chains and rings of them, counters. */
export const FB_2_QUESTIONS: QuestionGen[] = [
  {
    id: 'fbb-which',
    make: (rng) => {
      const [right, en, cs] = pick(rng, [
        ['TON', 'comes on only after its input has been on for the set time', 'se zapne, až když je vstup zapnutý nastavenou dobu'], // i18n-ignore (both languages are here)
        ['TOF', 'comes on at once and goes off later than its input', 'se zapne hned a vypne se později než vstup'], // i18n-ignore (both languages are here)
        ['TP', 'gives a pulse of the same length however long you press', 'dá stejně dlouhý impulz, ať mačkáš jakkoli dlouho'], // i18n-ignore (both languages are here)
      ] as const);
      return choice(rng, t(`Which block ${en}?`, `Který blok ${cs}?`), right, ['TON', 'TOF', 'TP', 'R_TRIG'].filter((x) => x !== right), t('TON: late on. TOF: late off. TP: one pulse.', 'TON: později zapnout. TOF: později vypnout. TP: jeden impulz.'));
    },
  },
  {
    id: 'fbb-chain',
    make: (rng) => {
      const a = pick(rng, [2, 3, 4]);
      const b = pick(rng, [5, 6, 8]);
      const on = pick(rng, [10, 12, 15]);
      return {
        kind: 'number',
        prompt: t(`TON ${a} s leads into TOF ${b} s. The input is on for ${on} s. For how long is the last output on?`, `TON ${a} s vede do TOF ${b} s. Vstup je zapnutý ${on} s. Jak dlouho je zapnutý poslední výstup?`),
        unit: 's',
        answer: on - a + b,
        explain: t(`It starts ${a} s late and stops ${b} s late: ${on} − ${a} + ${b} = ${on - a + b} s.`, `Zapne se o ${a} s později a vypne o ${b} s později: ${on} − ${a} + ${b} = ${on - a + b} s.`),
      };
    },
  },
  {
    id: 'fbb-short',
    make: (rng) => {
      const pt = pick(rng, [3, 4, 5]);
      return choice(
        rng,
        t(`TON has PT = ${pt} s. Its input is on for ${pt - 1} s, off for a moment, then on for ${pt - 1} s. What does Q do?`, `TON má PT = ${pt} s. Vstup je zapnutý ${pt - 1} s, na chvilku vypnutý a pak zapnutý ${pt - 1} s. Co udělá Q?`),
        t('It never comes on', 'Nezapne se ani jednou'),
        [t('It comes on in the second part', 'Zapne se ve druhé části'), t('It comes on twice', 'Zapne se dvakrát'), t('It comes on at the end', 'Zapne se na konci')],
        t('When the input goes off, the time goes back to zero. To add up time you need a ticking TON and a counter.', 'Když se vstup vypne, čas se vrátí na nulu. Na sčítání času je potřeba tikající TON a čítač.'),
      );
    },
  },
  {
    id: 'fbb-ring',
    make: (rng) => {
      const ms = pick(rng, [250, 400, 500, 1000]);
      return {
        kind: 'number',
        prompt: t(`Two TON of ${ms} ms chase each other in a ring. How long is one whole blink, on and off?`, `Dva TON po ${ms} ms se honí v kruhu. Jak dlouhé je jedno celé bliknutí, svit i tma?`),
        unit: 'ms',
        answer: 2 * ms,
        explain: t(`${ms} ms off and ${ms} ms on: ${2 * ms} ms, give or take a scan.`, `${ms} ms tma a ${ms} ms svit: ${2 * ms} ms, plus minus cyklus.`),
        tolerance: 0.03,
      };
    },
  },
  {
    id: 'fbb-tick',
    make: (rng) => {
      const pt = pick(rng, [1, 2, 5]);
      const pv = pick(rng, [10, 20, 30]);
      return {
        kind: 'number',
        prompt: t(`A TON of ${pt} s restarts itself, and a CTU with PV ${pv} counts its ticks. After how many seconds of running is the counter’s Q on?`, `TON na ${pt} s se sám spouští znovu a CTU s PV ${pv} počítá jeho tiky. Po kolika sekundách chodu se zapne Q čítače?`),
        unit: 's',
        answer: pt * pv,
        explain: t(`${pv} ticks, one every ${pt} s: ${pt * pv} s. Stopping in between loses at most the tick just begun.`, `${pv} tiků, každých ${pt} s jeden: ${pt * pv} s. Přestávka stojí nanejvýš ten rozběhnutý tik.`),
      };
    },
  },
  {
    id: 'fbb-count',
    make: (rng) => {
      const up = pick(rng, [6, 7, 8]);
      const down = pick(rng, [2, 3, 4]);
      return {
        kind: 'number',
        prompt: t(`A CTUD at zero gets ${up} pulses on CU, then ${down} on CD. What is CV?`, `CTUD na nule dostane ${up} impulzů na CU a pak ${down} na CD. Kolik je CV?`),
        unit: '',
        answer: up - down,
        explain: t(`${up} up and ${down} down: ${up - down}.`, `${up} nahoru a ${down} dolů: ${up - down}.`),
      };
    },
  },
  {
    id: 'fbb-qd',
    make: (rng) => choice(
      rng,
      t('What does QD of a CTUD say?', 'Co říká QD bloku CTUD?'),
      t('The count is zero', 'Počet je nula'),
      [t('The count has reached PV', 'Počet dosáhl PV'), t('A pulse has just come on CD', 'Právě přišel impulz na CD'), t('The counter was reset', 'Čítač byl vynulován')],
      t('QU: full, PV has been reached. QD: empty. Between a full and an empty table neither is on.', 'QU: plno, je dosaženo PV. QD: prázdno. Mezi plným a prázdným stolem není zapnuté ani jedno.'),
    ),
  },
  {
    id: 'fbb-held',
    make: (rng) => choice(
      rng,
      t('A part stops in front of the light barrier for 5 seconds. How many does the CTU count?', 'Díl zůstane 5 sekund stát před světelnou závorou. Kolik dílů CTU napočítá?'),
      t('One', 'Jeden'),
      ['5', '500', t('None', 'Žádný')],
      t('A counter counts how often CU goes from 0 to 1, not how long it stays there.', 'Čítač počítá, kolikrát se CU změní z 0 na 1, ne jak dlouho tam zůstane.'),
    ),
  },
  {
    id: 'fbb-belts',
    make: (rng) => choice(
      rng,
      t('Belt A feeds belt B, and B feeds C. In what order do you switch them on?', 'Pás A sype na B a B na C. V jakém pořadí je zapneš?'),
      'C, B, A',
      ['A, B, C', t('All at once', 'Všechny naráz'), 'B, A, C'],
      t('A belt may run only when the one it feeds already runs. For stopping turn it round: A, B, C.', 'Pás smí běžet, až když už běží ten, na který sype. Zastavuje se obráceně: A, B, C.'),
    ),
  },
];

/** Function Blocks 3: number lines, choosing and limiting, sums, controllers. */
export const FB_3_QUESTIONS: QuestionGen[] = [
  {
    id: 'fbc-compare',
    make: (rng) => {
      const pct = pick(rng, [25, 35, 45, 65]);
      return {
        kind: 'number',
        prompt: t(`A level sensor gives 0–10 V for 0–100 %. With which number do you compare AI1 to act at ${pct} %?`, `Snímač hladiny dává 0–10 V pro 0–100 %. S jakým číslem porovnáš AI1, když má program zareagovat při ${pct} %?`),
        unit: 'V',
        answer: pct / 10,
        explain: t(`10 V stand for 100 %, so 1 % is 0.1 V: ${pct} % is ${pct / 10} V.`, `10 V znamená 100 %, takže 1 % je 0.1 V: ${pct} % je ${pct / 10} V.`),
      };
    },
  },
  {
    id: 'fbc-kinds',
    make: (rng) => choice(
      rng,
      t('Why will the line from AI1 not go into an AND?', 'Proč čára z AI1 nejde do AND?'),
      t('It carries a number, and AND wants yes or no', 'Nese číslo a AND chce ano, nebo ne'),
      [t('AI1 may be used only once', 'AI1 se smí použít jen jednou'), t('AND has no free input', 'AND nemá volný vstup'), t('Analog lines must go to AO1', 'Analogové čáry musí vést do AO1')],
      t('A comparison stands between them: “more than 3 V?” is a yes or no.', 'Mezi ně patří porovnání: „víc než 3 V?“ už je ano, nebo ne.'),
    ),
  },
  {
    id: 'fbc-limit',
    make: (rng) => {
      const v = pick(rng, [0.5, 1.2, 9, 11]);
      const out = Math.min(8, Math.max(2, v));
      return {
        kind: 'number',
        prompt: t(`LIMIT has MN = 2, MX = 8 and IN = ${v}. What comes out?`, `LIMIT má MN = 2, MX = 8 a IN = ${v}. Co vyjde ven?`),
        unit: '',
        answer: out,
        explain: t(`${v} is ${v < 2 ? 'below the lowest value' : 'above the highest value'}, so it stops at ${out}.`, `${v} je ${v < 2 ? 'pod nejnižší hodnotou' : 'nad nejvyšší hodnotou'}, takže zůstane na ${out}.`), // i18n-ignore (both languages are here)
      };
    },
  },
  {
    id: 'fbc-sel',
    make: (rng) => {
      const g = pick(rng, [0, 1]);
      const [a, b] = pick(rng, [[10, 4], [2, 8], [3, 6]]);
      return {
        kind: 'number',
        prompt: t(`SEL has IN0 = ${a}, IN1 = ${b} and G is ${g}. What comes out?`, `SEL má IN0 = ${a}, IN1 = ${b} a G je ${g}. Co vyjde ven?`),
        unit: '',
        answer: g ? b : a,
        explain: t(`G says the number of the input: ${g} means IN${g}.`, `G říká číslo vstupu: ${g} znamená IN${g}.`),
      };
    },
  },
  {
    id: 'fbc-free',
    make: (rng) => {
      const n = pick(rng, [3, 4, 6, 7]);
      return {
        kind: 'number',
        prompt: t(`A counter holds ${n} taken places of 10. SUB takes the count from 10, and the result goes to AO1. How many volts are there?`, `Čítač drží ${n} obsazených míst z 10. SUB odečte počet od 10 a výsledek jde na AO1. Kolik je tam voltů?`),
        unit: 'V',
        answer: 10 - n,
        explain: t(`10 − ${n} = ${10 - n} free places, 1 V each.`, `10 − ${n} = ${10 - n} volných míst, každé 1 V.`),
      };
    },
  },
  {
    id: 'fbc-p',
    make: (rng) => {
      const k = pick(rng, [5, 10, 20]);
      const err = pick(rng, [0.1, 0.2, 0.4]);
      const out = Number((k * err).toFixed(3));
      return {
        kind: 'number',
        prompt: t(`A P controller: the oven should be at 5 V, AI1 gives ${5 - err} V, the factor is ${k}. How many volts does the heater get?`, `P regulátor: pec má být na 5 V, AI1 dává ${5 - err} V, násobí se ${k}. Kolik voltů dostane topení?`),
        unit: 'V',
        answer: out,
        explain: t(`Error 5 − ${5 - err} = ${err} V, times ${k} is ${out} V.`, `Odchylka 5 − ${5 - err} = ${err} V, krát ${k} je ${out} V.`),
      };
    },
  },
  {
    id: 'fbc-sum',
    make: (rng) => {
      const step = pick(rng, [0.01, 0.02, 0.05]);
      const s = pick(rng, [2, 3]);
      const out = Number((step * 100 * s).toFixed(2));
      return {
        kind: 'number',
        prompt: t(`The output of a + leads back to one of its inputs, on the other is ${step}. It starts at 0, a scan takes 10 ms. What is there after ${s} s?`, `Výstup + vede zpátky na jeho vstup, na druhém je ${step}. Začíná na 0, cyklus trvá 10 ms. Kolik je tam po ${s} s?`),
        unit: '',
        answer: out,
        explain: t(`${s} s are ${s * 100} scans, and each adds ${step}: ${out}.`, `${s} s je ${s * 100} cyklů a každý přičte ${step}: ${out}.`),
      };
    },
  },
  {
    id: 'fbc-filter',
    make: (rng) => choice(
      rng,
      t('Each scan the output moves by 0.02 of the difference towards AI1. You change 0.02 to 0.005. What happens to the needle?', 'V každém cyklu se výstup posune o 0.02 rozdílu směrem k AI1. Změníš 0.02 na 0.005. Co udělá ručička?'),
      t('It is calmer, but slower to follow', 'Bude klidnější, ale pomalejší'),
      [t('It is faster, but trembles more', 'Bude rychlejší, ale víc se bude třást'), t('It shows a quarter of the value', 'Ukáže čtvrtinu hodnoty'), t('Nothing changes', 'Nezmění se nic')],
      t('A smaller part of the way per scan is like a bigger capacitor in an RC filter.', 'Menší kus cesty za cyklus je jako větší kondenzátor v RC filtru.'),
    ),
  },
  {
    id: 'fbc-integral',
    make: (rng) => choice(
      rng,
      t('What does the I path add to a P controller?', 'Co přidá k P regulátoru cesta I?'),
      t('It takes away the error that P leaves', 'Odstraní odchylku, kterou P nechá'),
      [t('It makes the first reaction faster', 'Zrychlí první reakci'), t('It protects the heater from too much current', 'Chrání topení před velkým proudem'), t('It filters noise out of the sensor', 'Odfiltruje šum snímače')],
      t('It keeps adding as long as there is an error, and rests only at exactly zero.', 'Přičítá, dokud nějaká odchylka je, a klid má až přesně na nule.'),
    ),
  },
  {
    id: 'fbc-windup',
    make: (rng) => choice(
      rng,
      t('Why does the LIMIT belong inside the loop of an adder, not behind it?', 'Proč LIMIT patří dovnitř smyčky sčítačky, a ne za ni?'),
      t('Otherwise the sum goes on growing unseen and takes long to come back', 'Jinak součet potají roste dál a dlouho se vrací'),
      [t('Outside the loop LIMIT does not work', 'Mimo smyčku LIMIT nefunguje'), t('The PLC would be too slow', 'PLC by bylo moc pomalé'), t('AO1 takes only one line', 'AO1 unese jen jednu čáru')],
      t('AO1 would stay at 10 V while the sum is at 30, and every volt above 10 must first come down again.', 'AO1 by zůstal na 10 V, zatímco součet je 30, a každý volt nad 10 se musí nejdřív zase odečíst.'),
    ),
  },
  {
    id: 'fbc-band',
    make: (rng) => {
      const mid = pick(rng, [3, 5, 7]);
      const half = pick(rng, [0.2, 0.3, 0.5]);
      return {
        kind: 'number',
        prompt: t(`A valve is driven to ${mid} V with a dead band of ± ${half} V. Below which voltage does the motor open it?`, `Ventil se řídí na ${mid} V s pásmem necitlivosti ± ${half} V. Pod jakým napětím ho motor otevírá?`),
        unit: 'V',
        answer: Number((mid - half).toFixed(2)),
        explain: t(`${mid} − ${half} = ${(mid - half).toFixed(1)} V. Between the two limits it is left alone.`, `${mid} − ${half} = ${(mid - half).toFixed(1)} V. Mezi oběma mezemi se nechá být.`),
      };
    },
  },
];
