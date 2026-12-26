/**
 * The Structured Text levels of three hexes: Structured Text 1 (STA: words instead of rungs),
 * 2 (STB: numbers, time and steps) and 3 (STC: volts, arrays and blocks of one's own), with their
 * off-shoots. Which level is where: src/map/hexes.ts. Every level opens a few words of the language
 * (`fresh`); what a player has met stays available in every later level and in the free cabinet.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { belt, carPark, gate, levelTank, motorValve, oven, panel, trafficLight } from './plants';
import type { PlcChallengeDef } from './plcChallenges';
import type { Rig } from './rig';
import { compile, tokens, type Word } from './st';

/* ------------------------------------------------------------------ words, level by level */

const W1: Word[] = ['assign', 'not'];
const W2: Word[] = [...W1, 'and', 'or', 'xor'];
const W3: Word[] = [...W2, 'if'];
const W4: Word[] = [...W3, 'elsif'];
const W5: Word[] = [...W4, 'var'];
const WEDGE: Word[] = [...W5, 'r_trig', 'f_trig'];
const N1: Word[] = [...W5, 'r_trig', 'int', 'math', 'cmp'];
const N2: Word[] = [...N1, 'ton'];
const N3: Word[] = [...N2, 'case'];
const NCNT: Word[] = [...N3, 'ctu', 'ctud'];
const NPULSE: Word[] = [...N3, 'tof', 'tp'];
const A1: Word[] = [...N3, 'real', 'ai', 'conv'];
const A2: Word[] = [...A1, 'ao', 'limit'];
const A4: Word[] = [...A2, 'array', 'for', 'while'];
const A5: Word[] = [...A4, 'function_block'];

/* ------------------------------------------------------------------ knowledge */

const K_ST: KnowledgeCard = {
  title: t('A program in words', 'Program ve slovech'),
  html: t(
    '<p><b>Structured Text</b> says the same as a rung, in one line: <code>DO1 := DI1;</code> reads “DO1 becomes DI1”. The right side is worked out, the left side gets the result. Every statement ends with a <b>semicolon</b>.</p><p><code>NOT DI2</code> is the opposite of DI2, the ┤/├ of a ladder. Capitals do not matter. What stands after <code>//</code> is a note for people.</p><p>The PLC goes through the lines from the top down, then switches the outputs, and again every 10 ms.</p>',
    '<p><b>Strukturovaný text</b> řekne totéž co příčka, na jednom řádku: <code>DO1 := DI1;</code> čti „DO1 bude DI1“. Pravá strana se vypočítá, levá dostane výsledek. Každý příkaz končí <b>středníkem</b>.</p><p><code>NOT DI2</code> je opak DI2, tedy ┤/├ v žebříčku. Na velikosti písmen nezáleží. Co stojí za <code>//</code>, je poznámka pro lidi.</p><p>PLC projde řádky odshora dolů, pak sepne výstupy, a znovu každých 10 ms.</p>',
  ),
  wiki: 'Structured_text',
};
const K_WRITE: KnowledgeCard = {
  title: t(':= writes, = asks', ':= zapisuje, = se ptá'),
  html: t(
    '<p><code>:=</code> puts a value somewhere. <code>=</code> only asks whether two things are equal, and the answer is TRUE or FALSE. Mixing them up is the most common mistake in the language, for beginners and for people coming from C.</p><p>The PLC reports a mistake with its <b>line number</b>. Often the real cause is one line higher: a forgotten semicolon is noticed only when the next word comes.</p>',
    '<p><code>:=</code> někam uloží hodnotu. <code>=</code> se jen ptá, jestli se dvě věci rovnají, a odpověď je TRUE nebo FALSE. Je to nejčastější chyba v tomhle jazyce, u začátečníků i u lidí, kteří přicházejí od C.</p><p>PLC hlásí chybu s <b>číslem řádku</b>. Skutečná příčina bývá o řádek výš: zapomenutého středníku si všimne, až když přijde další slovo.</p>',
  ),
  wiki: 'Assignment_(computer_science)',
};
const K_LOGIC: KnowledgeCard = {
  title: t('AND before OR', 'AND má přednost před OR'),
  html: t(
    '<p><b>AND</b>: both. <b>OR</b>: at least one. <b>XOR</b>: exactly one. The PLC works out NOT first, then AND, then XOR, then OR, as sums do × before +.</p><p>So <code>DI1 OR DI2 AND DI3</code> means DI1, or else both of the others. When you mean it differently, say so with <b>brackets</b>: <code>(DI1 OR DI2) AND DI3</code>.</p>',
    '<p><b>AND</b>: obojí. <b>OR</b>: aspoň jedno. <b>XOR</b>: právě jedno. PLC nejdřív vypočítá NOT, pak AND, pak XOR a nakonec OR, stejně jako má při počítání × přednost před +.</p><p><code>DI1 OR DI2 AND DI3</code> tedy znamená DI1, nebo obě zbývající. Když to myslíš jinak, řekni to <b>závorkami</b>: <code>(DI1 OR DI2) AND DI3</code>.</p>',
  ),
  wiki: 'Order_of_operations',
};
const K_IF: KnowledgeCard = {
  title: t('IF leaves the rest alone', 'IF nechá zbytek na pokoji'),
  html: t(
    '<p>The lines between <b>THEN</b> and <b>END_IF</b> are done only when the condition is TRUE. Otherwise they are skipped, and whatever they would have written <b>stays as it was</b>. That is how a bit remembers: the same as Set and Reset in a ladder.</p><p>If two IFs write the same output in one scan, the <b>lower one wins</b>. Put stopping last.</p>',
    '<p>Řádky mezi <b>THEN</b> a <b>END_IF</b> se provedou, jen když podmínka platí (TRUE). Jinak se přeskočí a to, co by zapsaly, <b>zůstane, jak bylo</b>. Takhle si bit pamatuje: stejně jako Set a Reset v žebříčku.</p><p>Když dva IF zapisují v jednom cyklu stejný výstup, <b>vyhraje ten nižší</b>. Zastavení dej na konec.</p>',
  ),
  wiki: 'Conditional_(computer_programming)',
};
const K_NCST: KnowledgeCard = {
  title: t('A STOP that sends 24 V', 'STOP, který posílá 24 V'),
  html: t(
    '<p>STOP is a break contact (NC): at rest its input is <b>TRUE</b>, pressed it is FALSE. “STOP is pressed” is therefore written <code>NOT DI2</code>. A broken wire looks the same as a pressed button, and the machine stops.</p>',
    '<p>STOP je rozpínací kontakt (NC): v klidu je jeho vstup <b>TRUE</b>, stisknutý FALSE. „STOP je stisknutý“ se proto píše <code>NOT DI2</code>. Přerušený vodič vypadá stejně jako stisknuté tlačítko a stroj se zastaví.</p>',
  ),
  wiki: 'Fail-safe', // i18n-ignore (article name)
};
const K_ELSE: KnowledgeCard = {
  title: t('One of several', 'Jedno z několika'),
  html: t(
    '<p><b>IF … ELSIF … ELSE … END_IF</b> goes from the top and does the first part whose condition holds, and <b>only that one</b>. ELSE is for when none did.</p><p>So the order is the priority, and two parts can never happen in the same scan. When every part writes every output, nothing is left over from before.</p>',
    '<p><b>IF … ELSIF … ELSE … END_IF</b> jde odshora a provede první část, jejíž podmínka platí, a <b>jen tu jednu</b>. ELSE je pro případ, že neplatila žádná.</p><p>Pořadí je tedy zároveň přednost a dvě části se nikdy nestanou ve stejném cyklu. Když každá část zapíše každý výstup, nezůstane nic z dřívějška.</p>',
  ),
  wiki: 'Conditional_(computer_programming)',
};
const K_VAR: KnowledgeCard = {
  title: t('Variables of your own', 'Vlastní proměnné'),
  html: t(
    '<p>Between <b>VAR</b> and <b>END_VAR</b>, at the top, you name what the program should remember: <code>quiet : BOOL;</code>. A <b>BOOL</b> is TRUE or FALSE, and starts as FALSE. It keeps its value from scan to scan.</p><p>Unlike M1 in a ladder it has a <b>name that says what it means</b>. Whoever opens the program in five years will thank you.</p>',
    '<p>Mezi <b>VAR</b> a <b>END_VAR</b> nahoře pojmenuješ, co si má program pamatovat: <code>ticho : BOOL;</code>. <b>BOOL</b> je TRUE, nebo FALSE a začíná na FALSE. Hodnotu si drží z cyklu na cyklus.</p><p>Na rozdíl od M1 v žebříčku má <b>jméno, které říká, co znamená</b>. Kdo program otevře za pět let, ten ti poděkuje.</p>',
  ),
  wiki: 'Variable_(computer_science)',
};
const K_TRIG: KnowledgeCard = {
  title: t('R_TRIG and F_TRIG', 'R_TRIG a F_TRIG'),
  html: t(
    '<p>A button held for half a second is TRUE for fifty scans. <b>R_TRIG</b> is a block that notices the moment: call it with <code>press(CLK := DI1);</code> and <code>press.Q</code> is TRUE for one scan as DI1 goes on. <b>F_TRIG</b> does it as DI1 goes off.</p><p>A block has a memory, so each one is declared under VAR with a name of its own, and has to be called in <b>every scan</b>: not inside an IF.</p>',
    '<p>Tlačítko podržené půl sekundy je TRUE padesát cyklů. <b>R_TRIG</b> je blok, který si všimne toho okamžiku: zavolej ho <code>stisk(CLK := DI1);</code> a <code>stisk.Q</code> je TRUE na jeden cyklus, když se DI1 zapne. <b>F_TRIG</b> totéž, když se DI1 vypne.</p><p>Blok má paměť, proto se každý zakládá ve VAR pod vlastním jménem a musí se volat <b>v každém cyklu</b>: ne uvnitř IF.</p>',
  ),
  wiki: 'Signal_edge',
};
const K_INT: KnowledgeCard = {
  title: t('Whole numbers', 'Celá čísla'),
  html: t(
    '<p>An <b>INT</b> holds a whole number from −32768 to 32767. <code>n := n + 1;</code> looks odd as an equation, but it is an order: take n, add one, put it back.</p><p>In every scan, that is a hundred times a second. To count <b>events</b>, add only on an edge.</p><p>Comparing gives TRUE or FALSE: <code>DO2 := n &gt;= 5;</code></p>',
    '<p><b>INT</b> je celé číslo od −32768 do 32767. <code>n := n + 1;</code> vypadá jako rovnice divně, ale je to příkaz: vezmi n, přičti jedničku a ulož zpátky.</p><p>A to v každém cyklu, stokrát za sekundu. Když chceš počítat <b>události</b>, přičítej jen při hraně.</p><p>Porovnání dá TRUE, nebo FALSE: <code>DO2 := n &gt;= 5;</code></p>',
  ),
  wiki: 'Integer_(computer_science)',
};
const K_TONST: KnowledgeCard = {
  title: t('Timers in text', 'Časovače v textu'),
  html: t(
    '<p>The same TON as in a ladder. Declare it, <code>T1 : TON;</code>, call it every scan, <code>T1(IN := DI1, PT := T#4s);</code>, and read <b>T1.Q</b> (time is up) and <b>T1.ET</b> (time so far).</p><p>Times are written <code>T#4s</code>, <code>T#500ms</code>, <code>T#1m30s</code>. The program never waits: it runs on, and asks the timer each time round.</p>',
    '<p>Stejný TON jako v žebříčku. Založ ho, <code>T1 : TON;</code>, v každém cyklu ho zavolej, <code>T1(IN := DI1, PT := T#4s);</code>, a čti <b>T1.Q</b> (čas uplynul) a <b>T1.ET</b> (kolik už uplynulo).</p><p>Časy se píšou <code>T#4s</code>, <code>T#500ms</code>, <code>T#1m30s</code>. Program nikdy nečeká: běží dál a časovače se v každém kole zeptá.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_CASE: KnowledgeCard = {
  title: t('Steps with CASE', 'Kroky s CASE'),
  html: t(
    '<p>Many machines do one thing after another. Keep the number of the step in an INT, and let <b>CASE step OF</b> pick what to watch for: <code>1: IF T1.Q THEN step := 2; END_IF;</code></p><p>Only the part of the current step is done. The outputs come last, from the step: <code>DO1 := step = 1;</code>. That is a <b>state machine</b>, the most useful pattern in all of PLC programming.</p><p>A timer that runs in one step only: <code>T1(IN := step = 1, PT := T#4s);</code></p>',
    '<p>Mnoho strojů dělá jednu věc po druhé. Drž číslo kroku v INT a nech <b>CASE krok OF</b> vybrat, na co se čeká: <code>1: IF T1.Q THEN krok := 2; END_IF;</code></p><p>Provede se jen část aktuálního kroku. Výstupy přijdou nakonec, podle kroku: <code>DO1 := krok = 1;</code>. Tomu se říká <b>stavový automat</b> a je to nejužitečnější vzor v celém programování PLC.</p><p>Časovač, který běží jen v jednom kroku: <code>T1(IN := krok = 1, PT := T#4s);</code></p>',
  ),
  wiki: 'Finite-state_machine',
};
const K_CTUST: KnowledgeCard = {
  title: t('Counters in text', 'Čítače v textu'),
  html: t(
    '<p><b>CTU</b> counts the edges of CU up to PV: <code>C1(CU := DI3, R := DI4, PV := 5);</code>, then read C1.Q and C1.CV. The edge detection is inside.</p><p><b>CTUD</b> also counts down with CD. Its outputs are <b>QU</b> (CV has reached PV) and <b>QD</b> (CV is zero).</p>',
    '<p><b>CTU</b> počítá hrany CU až do PV: <code>C1(CU := DI3, R := DI4, PV := 5);</code> a pak čti C1.Q a C1.CV. Hlídání hrany má v sobě.</p><p><b>CTUD</b> umí i dolů, přes CD. Jeho výstupy jsou <b>QU</b> (CV dosáhlo PV) a <b>QD</b> (CV je nula).</p>',
  ),
  wiki: 'Counter_(digital)',
};
const K_TP: KnowledgeCard = {
  title: t('TP and TOF', 'TP a TOF'),
  html: t(
    '<p><b>TP</b> gives one pulse of exactly PT, however short or long IN is on. A new pulse needs a new edge, after the old one has ended.</p><p><b>TOF</b> is on with IN and stays for PT after it. Chain them: the Q of one is the IN of the next.</p>',
    '<p><b>TP</b> dá jeden impulz dlouhý přesně PT, ať je IN zapnuté krátce nebo dlouho. Další impulz potřebuje novou hranu, až ten starý skončí.</p><p><b>TOF</b> je zapnutý spolu s IN a ještě PT po něm. Řetěz je: Q jednoho je IN dalšího.</p>',
  ),
  wiki: 'Monostable', // i18n-ignore (article name)
};
const K_MOD: KnowledgeCard = {
  title: t('Dividing whole numbers', 'Dělení celých čísel'),
  html: t(
    '<p>INT divides without the rest: <code>7 / 3</code> is 2. What is left over comes from <b>MOD</b>: <code>7 MOD 3</code> is 1.</p><p><code>n MOD 3 = 0</code> is TRUE for 3, 6, 9… and also for <b>0</b>. Every third, every tenth, odd and even: all MOD.</p>',
    '<p>INT dělí beze zbytku: <code>7 / 3</code> jsou 2. Zbytek dá <b>MOD</b>: <code>7 MOD 3</code> je 1.</p><p><code>n MOD 3 = 0</code> platí pro 3, 6, 9… a taky pro <b>0</b>. Každý třetí, každý desátý, lichý a sudý: to všechno je MOD.</p>',
  ),
  wiki: 'Modulo', // i18n-ignore (article name)
};
const K_TIME: KnowledgeCard = {
  title: t('Sums with time', 'Počítání s časem'),
  html: t(
    '<p>A variable of type <b>TIME</b> holds a time. Times can be added, taken away, compared, and multiplied by a number: <code>paid := paid + T#2s;</code></p><p>The PT of a timer may be such a variable, and may change while the timer runs: ET goes on, only the finish moves.</p>',
    '<p>Proměnná typu <b>TIME</b> drží čas. Časy jde sčítat, odčítat, porovnávat a násobit číslem: <code>zaplaceno := zaplaceno + T#2s;</code></p><p>PT časovače může být taková proměnná a může se měnit, i když časovač běží: ET pokračuje, posune se jen cíl.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_AI: KnowledgeCard = {
  title: t('An input with a value', 'Vstup, který má hodnotu'),
  html: t(
    '<p>A digital input knows yes and no. The <b>analog input AI1</b> of the Patron S107 measures 0 to 10 V in 4096 steps (<b>12 bits</b>), so one step is about 2.4 mV. The sensor’s other wire goes to <b>AGND</b>.</p><p>The program gets it as a <b>REAL</b>, a number with a decimal point: 6.25. First turn volts into something that means something: a sensor with 10 V at 100 % gives <code>level := AI1 * 10.0;</code></p>',
    '<p>Digitální vstup zná ano a ne. <b>Analogový vstup AI1</b> na Patron S107 měří 0 až 10 V ve 4096 krocích (<b>12 bitů</b>), jeden krok je tedy asi 2.4 mV. Druhý vodič snímače patří na <b>AGND</b>.</p><p>Program ho dostane jako <b>REAL</b>, číslo s desetinnou tečkou: 6.25. Nejdřív z voltů udělej něco, co má význam: snímač, který má 10 V při 100 %, dá <code>hladina := AI1 * 10.0;</code></p>',
  ),
  wiki: 'Analog-to-digital_converter',
};
const K_HYST: KnowledgeCard = {
  title: t('Two limits, not one', 'Dvě meze, ne jedna'),
  html: t(
    '<p>A pump that starts below 50 % and stops above 50 % would click on and off all day. Give it <b>two limits</b>: on below 30, off above 80, and in between it stays as it is. That gap is <b>hysteresis</b>, and two IFs without ELSE make it by themselves.</p>',
    '<p>Čerpadlo, které se pod 50 % zapne a nad 50 % vypne, by cvakalo celý den. Dej mu <b>dvě meze</b>: pod 30 zapnout, nad 80 vypnout a mezi nimi nechat, jak je. Té mezeře se říká <b>hystereze</b> a dva IF bez ELSE ji udělají samy.</p>',
  ),
  wiki: 'Hysteresis', // i18n-ignore (article name)
};
const K_CONV: KnowledgeCard = {
  title: t('INT and REAL', 'INT a REAL'),
  html: t(
    '<p>A whole number fits into a REAL without a loss, so the PLC does that by itself. The other way something gets lost, so you have to say it: <b>REAL_TO_INT</b>(2.7) rounds to 3. <b>INT_TO_REAL</b> goes the other way.</p><p>Do not ask whether a measured REAL is <b>equal</b> to something: it is 5.0012 or 4.9988. Ask for more, less, or near enough.</p>',
    '<p>Celé číslo se do REAL vejde beze ztráty, takže to PLC udělá samo. Opačně se něco ztratí, takže to musíš říct: <b>REAL_TO_INT</b>(2.7) zaokrouhlí na 3. <b>INT_TO_REAL</b> jde opačným směrem.</p><p>Neptej se, jestli se naměřený REAL něčemu <b>rovná</b>: je to 5.0012 nebo 4.9988. Ptej se na víc, míň, nebo dost blízko.</p>',
  ),
  wiki: 'Floating-point_arithmetic',
};
const K_AO: KnowledgeCard = {
  title: t('An output with a value', 'Výstup, který má hodnotu'),
  html: t(
    '<p><b>AO1</b> gives 0 to 10 V, as finely as AI1 measures. It is a <b>message</b>, not power: a drive, a dimmer or a valve reads it and does the heavy work.</p><p><b>LIMIT(lowest, value, highest)</b> keeps a value within bounds. A fan’s motor may stall below 30 %, and a formula may ask for 140 %: LIMIT has the last word.</p>',
    '<p><b>AO1</b> dává 0 až 10 V, stejně jemně, jako AI1 měří. Je to <b>zpráva</b>, ne výkon: přečte si ji měnič, stmívač nebo ventil a tu těžkou práci udělá on.</p><p><b>LIMIT(nejméně, hodnota, nejvíc)</b> drží hodnotu v mezích. Motor ventilátoru se pod 30 % může zastavit a vzorec si může říct o 140 %: poslední slovo má LIMIT.</p>',
  ),
  wiki: 'Digital-to-analog_converter',
};
const K_P: KnowledgeCard = {
  title: t('The further off, the harder', 'Čím dál od cíle, tím víc'),
  html: t(
    '<p>On and off always swings: the heater is still hot when it is switched off. Better to look at the <b>error</b>, how far you are from where you want to be, and heat in proportion: <code>AO1 := LIMIT(0.0, (50.0 - temp) * 2.0, 10.0);</code></p><p>This is the P of a <b>PID</b> controller. It settles a little below the target, because with no error there would be no heating. A bigger factor makes the gap smaller, until it begins to swing. The I and D parts deal with the rest.</p>',
    '<p>Zapnuto a vypnuto vždycky kolísá: topení je po vypnutí ještě horké. Lepší je dívat se na <b>odchylku</b>, tedy jak daleko jsi od cíle, a topit úměrně: <code>AO1 := LIMIT(0.0, (50.0 - teplota) * 2.0, 10.0);</code></p><p>To je P z regulátoru <b>PID</b>. Ustálí se kousek pod cílem, protože bez odchylky by se netopilo. Větší činitel mezeru zmenší, dokud se to nezačne rozkmitávat. Se zbytkem si poradí části I a D.</p>',
  ),
  wiki: 'Proportional_control',
};
const K_ARRAY: KnowledgeCard = {
  title: t('Forty values, one name', 'Čtyřicet hodnot, jedno jméno'),
  html: t(
    '<p><code>a : ARRAY[1..40] OF REAL;</code> is a row of forty drawers. <code>a[i]</code> is the one with the number i. Reach outside, to a[41], and the PLC stops with a fault.</p><p><b>FOR k := 1 TO 40 DO … END_FOR</b> goes through them all, <b>within one scan</b>. It is not a way to wait.</p><p>Keep a finger i that moves on by one drawer each scan and starts over at the end: the array then always holds the last forty readings.</p>',
    '<p><code>a : ARRAY[1..40] OF REAL;</code> je řada čtyřiceti šuplíků. <code>a[i]</code> je ten s číslem i. Sáhni mimo, na a[41], a PLC se zastaví s poruchou.</p><p><b>FOR k := 1 TO 40 DO … END_FOR</b> je projde všechny, a to <b>v jediném cyklu</b>. Čekat se tím nedá.</p><p>Měj ukazatel i, který se každý cyklus posune o šuplík dál a na konci začne znovu: v poli pak je vždycky posledních čtyřicet měření.</p>',
  ),
  wiki: 'Moving_average',
};
const K_WATCHDOG: KnowledgeCard = {
  title: t('The watchdog', 'Watchdog'),
  html: t(
    '<p><b>WHILE</b> repeats as long as its condition holds. If that is for ever, the scan never ends and no output is looked after. A PLC guards itself: a <b>watchdog</b> notices that the scan takes too long, stops the program and switches the outputs off.</p><p>Never wait for an input inside a loop: inputs are read only between scans, so it cannot change.</p>',
    '<p><b>WHILE</b> opakuje, dokud jeho podmínka platí. Když platí navždy, cyklus nikdy neskončí a o výstupy se nikdo nestará. PLC se proti tomu hlídá: <b>watchdog</b> si všimne, že cyklus trvá moc dlouho, program zastaví a výstupy vypne.</p><p>Nikdy ve smyčce nečekej na vstup: vstupy se čtou jen mezi cykly, takže se změnit nemůže.</p>',
  ),
  wiki: 'Watchdog_timer',
};
const K_FB: KnowledgeCard = {
  title: t('A block of your own', 'Vlastní blok'),
  html: t(
    '<p>Two motors, the same program twice: change one and you will forget the other. Write it once as a <b>FUNCTION_BLOCK</b>, above the program, with <b>VAR_INPUT</b> for what goes in and <b>VAR_OUTPUT</b> for what comes out.</p><p>Then declare as many as you need, <code>M1, M2 : Motor;</code>, and call each like a timer: <code>M1(start := DI1, stop := DI2);</code>. Each has a memory of its own.</p>',
    '<p>Dva motory, dvakrát stejný program: jeden změníš a na druhý zapomeneš. Napiš ho jednou jako <b>FUNCTION_BLOCK</b>, nad programem, s <b>VAR_INPUT</b> pro to, co vstupuje, a <b>VAR_OUTPUT</b> pro to, co vystupuje.</p><p>Pak si jich založ, kolik potřebuješ, <code>M1, M2 : Motor;</code>, a každý volej jako časovač: <code>M1(start := DI1, stop := DI2);</code>. Každý má svou vlastní paměť.</p>',
  ),
  wiki: 'Function_block_diagram',
};
const K_FUN: KnowledgeCard = {
  title: t('FUNCTION: a sum with a name', 'FUNCTION: výpočet, který má jméno'),
  html: t(
    '<p>A <b>FUNCTION</b> takes values, works something out and gives <b>one value</b> back. It remembers nothing: the same inputs always give the same result.</p><p>The result is written into the function’s own name: <code>Scale := lo + v / 10.0 * (hi - lo);</code>, and it is used inside an expression: <code>AO1 := Scale(AI1, 2.0, 5.0);</code></p><p>Needs a memory? Then it is a FUNCTION_BLOCK.</p>',
    '<p><b>FUNCTION</b> vezme hodnoty, něco vypočítá a vrátí <b>jednu hodnotu</b>. Nic si nepamatuje: ze stejných vstupů vyjde vždycky totéž.</p><p>Výsledek se zapíše do vlastního jména funkce: <code>Rozsah := dole + v / 10.0 * (nahore - dole);</code> a použije se uvnitř výrazu: <code>AO1 := Rozsah(AI1, 2.0, 5.0);</code></p><p>Potřebuje paměť? Pak je to FUNCTION_BLOCK.</p>',
  ),
  wiki: 'Pure_function',
};
const K_RAMP: KnowledgeCard = {
  title: t('A ramp', 'Rampa'),
  html: t(
    '<p>A fan that jumps from 0 to 8 V jerks its belt and draws a big current. A <b>ramp</b> moves the output a small step towards the target each scan: 2 V a second is 0.02 V every 10 ms.</p><p>One line does it both ways: <code>out := LIMIT(out - 0.02, target, out + 0.02);</code></p>',
    '<p>Ventilátor, který skočí z 0 na 8 V, škubne řemenem a vezme si velký proud. <b>Rampa</b> posune výstup v každém cyklu o malý krok k cíli: 2 V za sekundu je 0.02 V každých 10 ms.</p><p>Oběma směry to zvládne jeden řádek: <code>out := LIMIT(out - 0.02, cil, out + 0.02);</code></p>',
  ),
  wiki: 'Soft_start',
};
const K_MAX: KnowledgeCard = {
  title: t('MIN and MAX', 'MIN a MAX'),
  html: t(
    '<p><b>MAX(a, b)</b> gives the bigger of two, <b>MIN(a, b)</b> the smaller. With a variable that keeps its value they remember a record: <code>top := MAX(top, AI1);</code></p><p>Wind gusts, the hottest hour of the day, the lowest pressure: all one line each.</p>',
    '<p><b>MAX(a, b)</b> dá větší ze dvou, <b>MIN(a, b)</b> menší. Spolu s proměnnou, která si drží hodnotu, si pamatují rekord: <code>nejvic := MAX(nejvic, AI1);</code></p><p>Nárazy větru, nejteplejší hodina dne, nejnižší tlak: na každé stačí jeden řádek.</p>',
  ),
  wiki: 'Maximum_and_minimum',
};
const K_DEAD: KnowledgeCard = {
  title: t('Near enough', 'Dost blízko'),
  html: t(
    '<p><b>ABS(x)</b> is how big a number is, without its sign: how far you are from the target, whichever side you are on.</p><p>A motor runs on a little after it is switched off. If it had to hit the target exactly, it would go back and forth for ever. Leave it alone while <code>ABS(target - AI1) &lt; 0.3</code>: that is the <b>dead band</b>.</p>',
    '<p><b>ABS(x)</b> říká, jak velké číslo je, bez znaménka: jak daleko jsi od cíle, ať jsi na kterékoli straně.</p><p>Motor po vypnutí ještě kousek doběhne. Kdyby měl trefit cíl přesně, jezdil by tam a zpátky pořád. Nech ho být, dokud platí <code>ABS(cil - AI1) &lt; 0.3</code>: tomu se říká <b>pásmo necitlivosti</b>.</p>',
  ),
  wiki: 'Deadband', // i18n-ignore (article name)
};

export const ST_CARDS = { K_ST, K_WRITE, K_LOGIC, K_IF, K_NCST, K_ELSE, K_VAR, K_TRIG, K_INT, K_TONST, K_CASE, K_CTUST, K_TP, K_MOD, K_TIME, K_AI, K_HYST, K_CONV, K_AO, K_P, K_ARRAY, K_WATCHDOG, K_FB, K_FUN, K_RAMP, K_MAX, K_DEAD };
export const ST_WORDS = { W2, N3, A1, A2 };

/* ------------------------------------------------------------------ helpers for goals */

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;

/** How many blocks of one kind of the player's own the program holds. */
function ownBlocks(text: string): number {
  const made = new Set(tokens(text).filter((_, i, all) => all[i - 1]?.s.toLowerCase() === 'function_block').map((k) => k.s.toLowerCase()));
  const count: Record<string, number> = {};
  for (const v of compile(text).prog?.vars ?? []) if (v.type.k === 'FB' && made.has(v.type.fb.name.toLowerCase())) count[v.type.fb.name] = (count[v.type.fb.name] ?? 0) + 1;
  return Math.max(0, ...Object.values(count));
}
/** How often the player's own FUNCTION is called. */
function ownCalls(text: string): number {
  const all = tokens(text).filter((k) => k.k !== 'note').map((k) => k.s.toLowerCase());
  const made = all.filter((_, i) => all[i - 1] === 'function');
  return Math.max(0, ...made.map((n) => all.filter((x, i) => x === n && all[i + 1] === '(').length));
}

/* ------------------------------------------------------------------ the levels */

const START = { sym: 'S1', name: 'START', kind: 'button' } as const; // i18n-ignore (what stands on the button)
const STOP = { sym: 'S2', name: 'STOP', kind: 'button', nc: true } as const; // i18n-ignore (what stands on the button)
const PANEL = t('Control panel', 'Ovládací panel');

const ST1: PlcChallengeDef[] = [
  {
    id: 'st-first',
    lang: 'st',
    title: t('One line, one wire', 'Jeden řádek, jeden drát'),
    brief: t('The first line is written: the light H1 (DO1) follows the button S1 (DI1). Add a second one: H2 (DO2) should be lit while the switch S2 (DI2) is at 0, and go out at I.', 'První řádek je napsaný: světlo H1 (DO1) kopíruje tlačítko S1 (DI1). Přidej druhý: H2 (DO2) má svítit, dokud je přepínač S2 (DI2) v poloze 0, a v poloze I zhasnout.'),
    success: t('Two lines instead of two rungs. Watch the numbers on the left turn green: each line runs a hundred times a second.', 'Dva řádky místo dvou příček. Podívej se, jak čísla vlevo zezelenají: každý řádek se provede stokrát za sekundu.'),
    intro: {
      kicker: t('A new language', 'Nový jazyk'),
      headline: t('Structured Text', 'Strukturovaný text'),
      body: t('The same Patron, the same machines, but you write the program instead of drawing it. Type it, or tap the words in the list and have them written for you. Every level adds a few words, and you keep them.', 'Stejný Patron, stejné stroje, jen program píšeš, místo abys ho kreslil. Piš na klávesnici, nebo klepej na slova v nabídce a napíšou se sama. Každá úroveň přidá pár slov a ta ti zůstanou.'),
      tools: [t('A text editor with a word palette', 'Textový editor s nabídkou slov'), t('Values behind the lines while it runs', 'Hodnoty za řádky, když program běží')],
      knowledge: [t('Statements, := and the semicolon', 'Příkazy, := a středník'), t('NOT', 'NOT')],
    },
    knowledge: [K_ST, K_WRITE],
    plant: panel('st-first', PANEL, [{ sym: 'S1', name: t('button', 'tlačítko'), kind: 'button' }, { sym: 'S2', name: t('switch', 'přepínač'), kind: 'switch' }], [{ sym: 'H1', name: t('green', 'zelená'), kind: 'lamp' }, { sym: 'H2', name: t('red', 'červená'), kind: 'lamp', tint: 'red' }]),
    words: W1,
    fresh: W1,
    pal: [],
    start: 'DO1 := DI1;\n',
    goals: [
      { label: t('H1 is lit while S1 is held, and only then.', 'H1 svítí, dokud držíš S1, a jen tehdy.'), met: (rig) => { const r = rig(); return !r.on(1) && r.set('i1', 1).wait(50).on(1) && !r.set('i1', 0).wait(50).on(1); } },
      { label: t('H2 is lit while S2 is at 0, dark at I.', 'H2 svítí, dokud je S2 v poloze 0, v poloze I nesvítí.'), met: (rig) => { const r = rig(); return r.on(2) && !r.set('i2', 1).wait(50).on(2) && r.set('i2', 0).wait(50).on(2); } },
    ],
    solve: 'DO1 := DI1;\nDO2 := NOT DI2;', // i18n-ignore (program text)
  },
  {
    id: 'st-and-or',
    lang: 'st',
    title: t('Brackets matter', 'Na závorkách záleží'),
    brief: t('The press K1 (DO1) can be worked by the button S1 (DI1) or the pedal S2 (DI2), but in both cases only while the guard is closed: S3 (DI3) at I. The light H2 (DO2) is lit while the guard is open.', 'Lis K1 (DO1) se ovládá tlačítkem S1 (DI1) nebo pedálem S2 (DI2), v obou případech ale jen se zavřeným krytem: S3 (DI3) v poloze I. Světlo H2 (DO2) svítí, dokud je kryt otevřený.'),
    success: t('Without the brackets the button would have worked with the guard open: AND goes first.', 'Bez závorek by tlačítko fungovalo i s otevřeným krytem: AND má přednost.'),
    knowledge: [K_LOGIC, K_ST],
    plant: panel('st-and-or', t('Press', 'Lis'), [{ sym: 'S1', name: t('button', 'tlačítko'), kind: 'button' }, { sym: 'S2', name: t('pedal', 'pedál'), kind: 'button', tint: 'black' }, { sym: 'S3', name: t('guard closed', 'kryt zavřený'), kind: 'switch' }], [{ sym: 'K1', name: t('press', 'lis'), kind: 'motor' }, { sym: 'H2', name: t('guard open', 'kryt otevřený'), kind: 'lamp', tint: 'red' }]),
    words: W2,
    fresh: ['and', 'or', 'xor'],
    pal: [],
    goals: [
      { label: t('Guard closed: the button works the press, and so does the pedal.', 'Kryt zavřený: lis ovládá tlačítko i pedál.'), met: (rig) => ['i1', 'i2'].every((k) => { const r = rig().set('i3', 1).wait(50); return !r.on(1) && r.set(k, 1).wait(50).on(1) && !r.set(k, 0).wait(50).on(1); }) },
      { label: t('Guard open: neither of them does, not even together.', 'Kryt otevřený: ani jedno, ani obojí naráz.'), met: (rig) => ['i1', 'i2'].every((k) => !rig().set(k, 1).wait(50).on(1)) && !rig().set('i1', 1).set('i2', 1).wait(50).on(1) && rig().set('i3', 1).set('i1', 1).wait(50).on(1) },
      { label: t('H2 is lit while the guard is open.', 'H2 svítí, dokud je kryt otevřený.'), met: (rig) => rig().on(2) && !rig().set('i3', 1).wait(50).on(2) },
    ],
    solve: 'DO1 := (DI1 OR DI2) AND DI3;\nDO2 := NOT DI3;', // i18n-ignore (program text)
  },
  {
    id: 'st-if',
    lang: 'st',
    title: t('If this, then that', 'Když tohle, tak tamto'),
    brief: t('START S1 (DI1) switches the motor K1 (DO1) on and it stays on. STOP S2 (DI2) switches it off, and wins if both are pressed. STOP is a break contact: its input is TRUE at rest.', 'START S1 (DI1) zapne motor K1 (DO1) a ten zůstane zapnutý. STOP S2 (DI2) ho vypne a při stisku obou vyhraje. STOP je rozpínací kontakt: v klidu je jeho vstup TRUE.'),
    success: t('No holding contact, no Set and Reset: what no line writes simply stays.', 'Žádný samodržný kontakt, žádný Set a Reset: co žádný řádek nezapíše, to prostě zůstane.'),
    knowledge: [K_IF, K_NCST],
    plant: panel('st-if', PANEL, [START, { ...STOP, cut: true }], [{ sym: 'K1', name: t('motor', 'motor'), kind: 'motor' }]),
    words: W3,
    fresh: ['if'],
    pal: [],
    goals: [
      { label: t('A tap on START: the motor runs and keeps running.', 'Ťuknutí na START: motor běží a běží dál.'), met: (rig) => { const r = rig(); return !r.on(1) && r.tap('i1').always((x) => x.on(1), 1000); } },
      { label: t('STOP stops it, and wins over START.', 'STOP ho zastaví a vyhraje nad STARTem.'), met: (rig) => rig().tap('i1').on(1) && !rig().tap('i1').tap('i2').on(1) && !rig().set('i1', 1).set('i2', 1).wait(100).on(1) },
      { label: t('A cut STOP wire stops it too.', 'Přestřižený vodič STOPu ho zastaví taky.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && !r.set('cut', 1).wait(50).on(1) && !r.tap('i1').on(1); } },
    ],
    solve: 'IF DI1 THEN\n  DO1 := TRUE;\nEND_IF;\nIF NOT DI2 THEN\n  DO1 := FALSE;\nEND_IF;', // i18n-ignore (program text)
  },
  {
    id: 'st-elsif',
    lang: 'st',
    title: t('Up, down, or neither', 'Nahoru, dolů, nebo nic'),
    brief: t('The gate moves only while a button is held: S1 (DI1) up with K1 (DO1), S2 (DI2) down with K2 (DO2). With both held, up wins. The limit switches S3 (DI3, top) and S4 (DI4, bottom) are TRUE until the gate gets there. K1 and K2 must never be on together.', 'Vrata se hýbou, jen dokud držíš tlačítko: S1 (DI1) nahoru přes K1 (DO1), S2 (DI2) dolů přes K2 (DO2). Při stisku obou vyhraje nahoru. Koncové spínače S3 (DI3, nahoře) a S4 (DI4, dole) jsou TRUE, dokud tam vrata nedojedou. K1 a K2 nesmí být nikdy zapnuté naráz.'),
    success: t('Only one part of an IF runs, so the two directions cannot meet. The interlock is in the shape of the program.', 'Z celého IF se provede jen jedna část, takže se oba směry nemůžou potkat. Blokování je přímo ve stavbě programu.'),
    knowledge: [K_ELSE, K_IF],
    plant: gate('st-elsif'),
    words: W4,
    fresh: ['elsif'],
    pal: [],
    goals: [
      { label: t('S1 held: up. Let go: it stops where it is.', 'S1 držíš: nahoru. Pustíš: zastaví se, kde je.'), met: (rig) => { const r = rig().set('s1', 1).wait(1500); if (!r.on(1) || r.on(2)) return false; const p = r.set('s1', 0).wait(50).m.pos; return p > 0.2 && !r.out.some(Boolean) && r.wait(500).m.pos === p; } },
      { label: t('S2 held: down. Let go: it stops.', 'S2 držíš: dolů. Pustíš: zastaví se.'), met: (rig) => { const r = rig().set('s1', 1).wait(2500).set('s1', 0).wait(50).set('s2', 1).wait(1000); return r.on(2) && !r.on(1) && !r.set('s2', 0).wait(50).out.some(Boolean); } },
      { label: t('It stops by itself at the top and at the bottom.', 'Nahoře i dole se zastaví samo.'), met: (rig) => { const r = rig().set('s1', 1).wait(5000); if (r.fault || r.m.pos < 1 || r.on(1)) return false; r.set('s1', 0).set('s2', 1).wait(5000); return !r.fault && r.m.pos === 0 && !r.on(2); } },
      { label: t('Both held: up, and never both outputs.', 'Držíš obě: nahoru, a nikdy oba výstupy.'), met: (rig) => { const r = rig().set('s1', 1).set('s2', 1); return r.wait(500).on(1) && r.always((x) => x.on(1) && !x.on(2), 1500) && !r.fault; } },
    ],
    solve: 'IF DI1 AND DI3 THEN\n  DO1 := TRUE;\n  DO2 := FALSE;\nELSIF DI2 AND DI4 AND NOT DI1 THEN\n  DO1 := FALSE;\n  DO2 := TRUE;\nELSE\n  DO1 := FALSE;\n  DO2 := FALSE;\nEND_IF;', // i18n-ignore (program text)
  },
  {
    id: 'st-var',
    lang: 'st',
    title: t('Yes, I heard you', 'Ano, slyším'),
    brief: t('While the fault switch S1 (DI1) is at I, the light H1 (DO1) is lit and the horn P2 (DO2) sounds. The button S2 (DI2) silences the horn, but the light stays until the fault is gone. The next fault sounds the horn again.', 'Dokud je spínač poruchy S1 (DI1) v poloze I, svítí světlo H1 (DO1) a houká houkačka P2 (DO2). Tlačítko S2 (DI2) houkačku umlčí, ale světlo zůstane, dokud porucha nezmizí. Další porucha ji rozhouká znovu.'),
    success: t('A fault, acknowledged. One BOOL with a good name, and the program reads like a sentence.', 'Porucha potvrzená. Jeden BOOL s dobrým jménem a program se čte jako věta.'),
    knowledge: [K_VAR, K_IF],
    plant: panel('st-var', t('Fault panel', 'Poruchový panel'), [{ sym: 'S1', name: t('fault', 'porucha'), kind: 'switch' }, { sym: 'S2', name: t('silence', 'umlčet'), kind: 'button', tint: 'blue' }], [{ sym: 'H1', name: t('fault', 'porucha'), kind: 'lamp', tint: 'red' }, { sym: 'P2', name: t('horn', 'houkačka'), kind: 'horn' }]),
    words: W5,
    fresh: ['var'],
    pal: [],
    goals: [
      { label: t('A fault: light and horn.', 'Porucha: světlo i houkačka.'), met: (rig) => { const r = rig(); return !r.on(1) && !r.on(2) && r.set('i1', 1).wait(50).always((x) => x.on(1) && x.on(2), 1000); } },
      { label: t('S2: the horn stays quiet, the light stays on.', 'S2: houkačka už mlčí, světlo svítí dál.'), met: (rig) => rig().set('i1', 1).wait(100).tap('i2').always((x) => x.on(1) && !x.on(2), 1000) },
      { label: t('Fault gone: all off. The next one sounds again.', 'Porucha zmizí: nic nesvítí. Další zase houká.'), met: (rig) => { const r = rig().set('i1', 1).wait(100).tap('i2').set('i1', 0).wait(50); return !r.on(1) && !r.on(2) && r.set('i1', 1).wait(50).on(1) && r.on(2); } },
    ],
    solve: 'VAR\n  quiet : BOOL;\nEND_VAR\n\nIF NOT DI1 THEN\n  quiet := FALSE;\nELSIF DI2 THEN\n  quiet := TRUE;\nEND_IF;\nDO1 := DI1;\nDO2 := DI1 AND NOT quiet;', // i18n-ignore (program text)
  },
  {
    id: 'st-toggle',
    lang: 'st',
    title: t('One button, on and off', 'Jedno tlačítko, zapnout i vypnout'),
    brief: t('Each press of S1 (DI1) turns the light H1 (DO1) over: on, off, on. However long you hold it, one press is one change.', 'Každý stisk S1 (DI1) obrátí světlo H1 (DO1): svítí, nesvítí, svítí. Ať tlačítko držíš jakkoli dlouho, jeden stisk je jedna změna.'),
    success: t('Without the edge it would flicker a hundred times a second, and where it stopped would be luck.', 'Bez hrany by blikalo stokrát za sekundu a kde by se zastavilo, by byla náhoda.'),
    knowledge: [K_TRIG, K_VAR],
    plant: panel('st-toggle', PANEL, [{ sym: 'S1', name: t('light', 'světlo'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('light', 'světlo'), kind: 'lamp', tint: 'yellow' }]),
    words: WEDGE,
    fresh: ['r_trig'],
    pal: [],
    goals: [
      { label: t('Press by press: on, off, on, off.', 'Stisk po stisku: svítí, nesvítí, svítí, nesvítí.'), met: (rig) => { const r = rig(); return !r.on(1) && [170, 200, 350, 90].every((ms, i) => r.tap('i1', ms).on(1) === (i % 2 === 0)); } },
      { label: t('Held for 2 s: still one change.', 'Držíš 2 s: pořád jen jedna změna.'), met: (rig) => { const r = rig().set('i1', 1).wait(50); return r.on(1) && r.always((x) => x.on(1), 2000) && r.set('i1', 0).always((x) => x.on(1), 500); } },
    ],
    solve: 'VAR\n  press : R_TRIG;\nEND_VAR\n\npress(CLK := DI1);\nIF press.Q THEN\n  DO1 := NOT DO1;\nEND_IF;', // i18n-ignore (program text)
  },
  {
    id: 'st-release',
    lang: 'st',
    title: t('Hands off first', 'Nejdřív ruce pryč'),
    brief: t('You press S1 (DI1) with the hand that has just put the part in. So the press K1 (DO1) starts only when you let S1 go, and keeps running until STOP S2 (DI2, NC).', 'S1 (DI1) mačkáš rukou, která právě vložila díl. Lis K1 (DO1) se proto rozběhne, až když S1 pustíš, a běží až do STOPu S2 (DI2, NC).'),
    success: t('A falling edge: F_TRIG sees the moment you let go.', 'Sestupná hrana: F_TRIG vidí okamžik, kdy tlačítko pustíš.'),
    knowledge: [K_TRIG, K_NCST],
    plant: panel('st-release', t('Press', 'Lis'), [{ ...START, tint: 'green' }, STOP], [{ sym: 'K1', name: t('press', 'lis'), kind: 'motor' }]),
    words: WEDGE,
    fresh: ['f_trig'],
    pal: [],
    goals: [
      { label: t('S1 held: nothing moves yet.', 'S1 držíš: zatím se nic nehýbe.'), met: (rig) => { const r = rig(); return !r.on(1) && r.set('i1', 1).always((x) => !x.on(1), 1500) && r.set('i1', 0).wait(50).on(1); } },
      { label: t('S1 let go: it runs, and keeps running.', 'S1 pustíš: běží a běží dál.'), met: (rig) => rig().tap('i1').always((x) => x.on(1), 1500) },
      { label: t('STOP stops it, and it stays off.', 'STOP ho zastaví a zůstane stát.'), met: (rig) => { const r = rig().tap('i1'); return r.on(1) && r.tap('i2').always((x) => !x.on(1), 800); } },
    ],
    solve: 'VAR\n  release : F_TRIG;\nEND_VAR\n\nrelease(CLK := DI1);\nIF release.Q THEN\n  DO1 := TRUE;\nEND_IF;\nIF NOT DI2 THEN\n  DO1 := FALSE;\nEND_IF;', // i18n-ignore (program text)
  },
  {
    id: 'st-fix-syntax',
    lang: 'st',
    title: t('It will not even load', 'Ani se nenahraje'),
    brief: t('A colleague wrote this in a hurry: the fan K1 (DO1) starts with S1 (DI1), stops with S2 (DI2, NC), and H2 (DO2) is lit while the fan stands. The idea is right, but the PLC refuses it. Read the message, go to the line, mend it, read the next one.', 'Tohle psal kolega ve spěchu: ventilátor K1 (DO1) se spustí S1 (DI1), zastaví S2 (DI2, NC) a H2 (DO2) svítí, dokud ventilátor stojí. Myšlenka je správná, ale PLC program odmítá. Přečti hlášení, najdi řádek, oprav ho a přečti další.'),
    success: t('Four slips, four messages. Nobody writes without them; the skill is in reading what the PLC says.', 'Čtyři překlepy, čtyři hlášení. Bez nich nepíše nikdo; umění je přečíst si, co PLC říká.'),
    knowledge: [K_WRITE, K_IF],
    plant: panel('st-fix-syntax', PANEL, [START, STOP], [{ sym: 'K1', name: t('fan', 'ventilátor'), kind: 'fan' }, { sym: 'H2', name: t('stands', 'stojí'), kind: 'lamp', tint: 'red' }]),
    words: W3,
    pal: [],
    start: t('// Fan: on with S1, off with S2 (NC).', '// Ventilátor: zapne S1, vypne S2 (NC).') + '\nIF DI1 THEN\n  DO1 = TRUE;\nEND_IF;\nIF NOT DI2 THEN\n  DO1 := FALSE\n\n' + t('// Lit while the fan stands.', '// Svítí, dokud ventilátor stojí.') + '\nDO2 := NOT D01;', // i18n-ignore (program text)
    goals: [
      { label: t('START: the fan runs on. STOP: it stops.', 'START: ventilátor běží dál. STOP: zastaví se.'), met: (rig) => { const r = rig(); return !r.on(1) && r.tap('i1').always((x) => x.on(1), 800) && !r.tap('i2').on(1); } },
      { label: t('H2 is lit exactly while the fan stands.', 'H2 svítí přesně tehdy, když ventilátor stojí.'), met: (rig) => { const r = rig(); return r.on(2) && !r.tap('i1').on(2) && r.tap('i2').on(2); } },
    ],
    solve: 'IF DI1 THEN\n  DO1 := TRUE;\nEND_IF;\nIF NOT DI2 THEN\n  DO1 := FALSE;\nEND_IF;\nDO2 := NOT DO1;', // i18n-ignore (program text)
  },
  {
    id: 'st-fix-order',
    lang: 'st',
    title: t('Overruled', 'Přehlasovaný'),
    brief: t('The bell P1 (DO1) should ring while either of two buttons is held: S1 (DI1) at the gate or S2 (DI2) at the door. Only the door works. The program loads without a complaint, so the mistake is in what it says. Switch to RUN, hold S1 and read the values behind the lines.', 'Zvonek P1 (DO1) má zvonit, dokud někdo drží kterékoli z tlačítek: S1 (DI1) u branky nebo S2 (DI2) u dveří. Fungují jen dveře. Program se nahraje bez výhrad, chyba je tedy v tom, co říká. Přepni do RUN, drž S1 a čti hodnoty za řádky.'),
    success: t('The second IF always wrote the last word. One output, one place that decides it.', 'Druhý IF měl vždycky poslední slovo. Jeden výstup, jedno místo, které o něm rozhoduje.'),
    knowledge: [K_ELSE, K_LOGIC],
    plant: panel('st-fix-order', t('Bell', 'Zvonek'), [{ sym: 'S1', name: t('gate', 'branka'), kind: 'button' }, { sym: 'S2', name: t('door', 'dveře'), kind: 'button', tint: 'white' }], [{ sym: 'P1', name: t('bell', 'zvonek'), kind: 'horn', bell: true }]),
    words: W4,
    pal: [],
    start: 'IF DI1 THEN\n  DO1 := TRUE;\nELSE\n  DO1 := FALSE;\nEND_IF;\nIF DI2 THEN\n  DO1 := TRUE;\nELSE\n  DO1 := FALSE;\nEND_IF;',
    goals: [
      { label: t('Either button rings the bell, and so do both.', 'Zvoní kterékoli tlačítko, i obě naráz.'), met: (rig) => ['i1', 'i2'].every((k) => rig().set(k, 1).wait(50).always((x) => x.on(1), 300)) && rig().set('i1', 1).set('i2', 1).wait(50).on(1) },
      { label: t('Nobody at the buttons: silence.', 'U tlačítek nikdo: ticho.'), met: (rig) => { const r = rig(); return !r.on(1) && r.set('i1', 1).wait(50).on(1) && !r.set('i1', 0).wait(50).on(1); } },
    ],
    solve: 'DO1 := DI1 OR DI2;',
  },
];

/** The lights the traffic light shows, one after another, with how long each lasted (ms). */
function phases(r: Rig, ms: number): [string, number][] {
  const out: [string, number][] = [];
  for (let k = 0; k < ms; k += 10) {
    r.wait(10);
    const now = [1, 2, 3].map((n) => (r.on(n) ? n : '')).join('');
    if (out.length && out[out.length - 1][0] === now) out[out.length - 1][1] += 10;
    else out.push([now, 10]);
  }
  return out;
}
const drive = (r: Rig, way: 'in' | 'out' = 'in'): Rig => r.set(way, 1).wait(2000);

const ST2: PlcChallengeDef[] = [
  {
    id: 'st-count',
    lang: 'st',
    title: t('Five in a box', 'Pět do krabice'),
    brief: t('Starting and stopping is written, and the belt stops as soon as H1 (DO2) is on. Add the counting: every part that passes the light barrier B1 (DI3) makes n one bigger, at five H1 comes on. S4 NEW BOX (DI4) starts from zero.', 'Start a stop jsou napsané a pás se zastaví, jakmile se rozsvítí H1 (DO2). Doplň počítání: každý díl, který projde světelnou závorou B1 (DI3), zvětší n o jedničku, při pěti se rozsvítí H1. S4 NOVÁ KRABICE (DI4) začne od nuly.'),
    success: t('A counter made by hand: an edge, a sum and a comparison. Now you know what is inside a CTU.', 'Ručně vyrobený čítač: hrana, součet a porovnání. Teď víš, co je uvnitř CTU.'),
    knowledge: [K_INT, K_TRIG, K_VAR],
    plant: belt('st-count'),
    words: N1,
    fresh: ['r_trig', 'int', 'math', 'cmp'],
    pal: [],
    start: 'IF DI1 THEN\n  DO1 := TRUE;\nEND_IF;\nIF NOT DI2 OR DO2 THEN\n  DO1 := FALSE;\nEND_IF;\n\n' + t('// Count the parts here.', '// Sem patří počítání dílů.') + '\n', // i18n-ignore (program text)
    goals: [
      { label: t('START runs the belt, STOP stops it.', 'START pás rozjede, STOP ho zastaví.'), met: (rig) => { const r = rig().tap('s1'); return r.on(1) && !r.tap('s2').on(1); } },
      { label: t('At five parts H1 comes on and the belt stops.', 'Při pěti dílech se rozsvítí H1 a pás se zastaví.'), met: (rig) => { const r = rig().tap('s1'); return r.until((x) => x.m.box >= 4, 9000) && !r.on(2) && r.until((x) => x.m.box >= 5, 3000) && r.on(2) && !r.on(1) && r.wait(2500).m.box === 5; } },
      { label: t('NEW BOX: H1 goes out, and five more fit in.', 'NOVÁ KRABICE: H1 zhasne a vejde se dalších pět.'), met: (rig) => { const r = rig().tap('s1'); if (!r.until((x) => x.on(2), 9000)) return false; r.wait(500).tap('s4'); return !r.on(2) && r.m.box === 0 && r.tap('s1').until((x) => x.on(2), 9000) && r.wait(1500).m.box === 5; } },
    ],
    solve: 'VAR\n  part : R_TRIG;\n  n : INT;\nEND_VAR\n\npart(CLK := DI3);\nIF part.Q THEN\n  n := n + 1;\nEND_IF;\nIF DI4 THEN\n  n := 0;\nEND_IF;\nDO2 := n >= 5;\n\nIF DI1 THEN\n  DO1 := TRUE;\nEND_IF;\nIF NOT DI2 OR DO2 THEN\n  DO1 := FALSE;\nEND_IF;', // i18n-ignore (program text)
  },
  {
    id: 'st-ton',
    lang: 'st',
    title: t('Air first', 'Nejdřív vzduch'),
    brief: t('A hot-air blower: S1 (DI1) at I starts the fan M1 (DO1) at once. The heater E2 (DO2) follows 4 seconds later, when air is moving. At 0 both go off at once.', 'Horkovzdušný foukač: S1 (DI1) v poloze I hned spustí ventilátor M1 (DO1). Topení E2 (DO2) se přidá až za 4 sekundy, kdy už proudí vzduch. V poloze 0 se obojí hned vypne.'),
    success: t('Look at T1 among your variables while it runs: ET climbs, and at 4 s Q turns TRUE.', 'Podívej se za běhu na T1 mezi svými proměnnými: ET stoupá a ve 4 s se Q změní na TRUE.'),
    knowledge: [K_TONST, K_VAR],
    plant: panel('st-ton', t('Hot-air blower', 'Horkovzdušný foukač'), [{ sym: 'S1', name: t('on', 'zapnout'), kind: 'switch' }], [{ sym: 'M1', name: t('fan', 'ventilátor'), kind: 'fan' }, { sym: 'E2', name: t('heater', 'topení'), kind: 'lamp', tint: 'red' }]),
    words: N2,
    fresh: ['ton'],
    pal: [],
    goals: [
      { label: t('S1 at I: the fan at once, the heater not yet.', 'S1 v poloze I: ventilátor hned, topení ještě ne.'), met: (rig) => { const r = rig(); return !r.on(1) && r.set('i1', 1).wait(50).on(1) && r.always((x) => x.on(1) && !x.on(2), 3800); } },
      { label: t('After 4 s the heater joins in.', 'Po 4 s se přidá topení.'), met: (rig) => { const r = rig().set('i1', 1).wait(4150); return r.on(1) && r.on(2) && r.always((x) => x.on(1) && x.on(2), 3000); } },
      { label: t('S1 at 0: both off, and the 4 s begin anew.', 'S1 v poloze 0: obojí vypnuto a 4 s začnou znovu.'), met: (rig) => { const r = rig().set('i1', 1).wait(4500).set('i1', 0).wait(50); return !r.on(1) && !r.on(2) && r.set('i1', 1).always((x) => !x.on(2), 3800) && r.wait(400).on(2); } },
    ],
    solve: 'VAR\n  T1 : TON;\nEND_VAR\n\nT1(IN := DI1, PT := T#4s);\nDO1 := DI1;\nDO2 := T1.Q;',
  },
  {
    id: 'st-case',
    lang: 'st',
    title: t('Step by step', 'Krok za krokem'),
    brief: t('A traffic light: red H1 (DO1) for 4 s, red and amber H2 (DO2) for 1 s, green H3 (DO3) for 4 s, amber for 1 s, and round again. S1 (DI1) at 0: all dark, and the next start begins with red. Keep the step in an INT.', 'Semafor: červená H1 (DO1) 4 s, červená s oranžovou H2 (DO2) 1 s, zelená H3 (DO3) 4 s, oranžová 1 s, a znovu dokola. S1 (DI1) v poloze 0: nic nesvítí a další start začne červenou. Krok drž v INT.'),
    success: t('A state machine. Lifts, washing machines and packing lines are the same thing with more steps.', 'Stavový automat. Výtahy, pračky a balicí linky jsou totéž, jen s víc kroky.'),
    knowledge: [K_CASE, K_TONST, K_INT],
    plant: trafficLight('st-case'),
    words: N3,
    fresh: ['case'],
    pal: [],
    goals: [
      { label: t('Red 4 s, then red and amber 1 s.', 'Červená 4 s, pak červená s oranžovou 1 s.'), met: (rig) => { const p = phases(rig().set('s1', 1), 6000).filter(([x, ms]) => x || ms > 30); return p[0]?.[0] === '1' && near(p[0][1], 4000, 150) && p[1]?.[0] === '12' && near(p[1][1], 1000, 100); } },
      { label: t('Green 4 s, amber 1 s, and red again.', 'Zelená 4 s, oranžová 1 s a zase červená.'), met: (rig) => { const p = phases(rig().set('s1', 1), 21000).filter(([x, ms]) => x || ms > 30); return ['1', '12', '3', '2', '1', '12', '3', '2'].every((x, i) => p[i]?.[0] === x) && near(p[2][1], 4000, 150) && near(p[3][1], 1000, 100); } },
      { label: t('S1 at 0: dark. The next start begins with red.', 'S1 v poloze 0: tma. Další start začne červenou.'), met: (rig) => { const r = rig().set('s1', 1).wait(7000); return r.on(3) && r.set('s1', 0).wait(50).always((x) => !x.out.some(Boolean), 2000) && r.set('s1', 1).wait(100).on(1) && !r.on(2) && !r.on(3); } },
    ],
    solve: 'VAR\n  step : INT;\n  T1, T2, T3, T4 : TON;\nEND_VAR\n\nT1(IN := step = 1, PT := T#4s);\nT2(IN := step = 2, PT := T#1s);\nT3(IN := step = 3, PT := T#4s);\nT4(IN := step = 4, PT := T#1s);\n\nCASE step OF\n  0: IF DI1 THEN step := 1; END_IF;\n  1: IF T1.Q THEN step := 2; END_IF;\n  2: IF T2.Q THEN step := 3; END_IF;\n  3: IF T3.Q THEN step := 4; END_IF;\n  4: IF T4.Q THEN step := 1; END_IF;\nEND_CASE;\nIF NOT DI1 THEN\n  step := 0;\nEND_IF;\n\nDO1 := step = 1 OR step = 2;\nDO2 := step = 2 OR step = 4;\nDO3 := step = 3;', // i18n-ignore (program text)
  },
  {
    id: 'st-boxer',
    lang: 'st',
    title: t('Nobody at the belt', 'U pásu nikdo není'),
    brief: t('While S1 (DI1) is at I the belt M1 (DO1) fills boxes by itself: three parts past B1 (DI3), then it stops, the box changer Y1 (DO2) pushes for 2 seconds, and on it goes. No part may fall while a box is being changed.', 'Dokud je S1 (DI1) v poloze I, plní pás M1 (DO1) krabice sám: tři díly kolem B1 (DI3), pak se zastaví, výměník Y1 (DO2) 2 sekundy tlačí a jede se dál. Při výměně krabice nesmí spadnout žádný díl.'),
    success: t('Two steps, one number, one timer, and the machine works through the night.', 'Dva kroky, jedno číslo, jeden časovač a stroj pracuje celou noc.'),
    knowledge: [K_CASE, K_INT, K_TRIG],
    plant: belt('st-boxer', true),
    words: N3,
    pal: [],
    goals: [
      { label: t('Exactly three parts in every box.', 'V každé krabici přesně tři díly.'), met: (rig) => { const r = rig().set('s1', 1).wait(26000); return r.m.boxes >= 3 && r.m.min === 3 && r.m.max === 3; } },
      { label: t('The belt stands for the 2 s of the change, and no part goes astray.', 'Při dvousekundové výměně pás stojí a žádný díl se neztratí.'), met: (rig) => { const r = rig().set('s1', 1); if (!r.until((x) => x.on(2), 9000)) return false; const from = r.now; return !r.wait(20).on(1) && r.until((x) => !x.on(2), 3000) && near(r.now - from, 2000, 150) && !r.wait(9000).fault; } },
      { label: t('S1 at 0: the belt stops.', 'S1 v poloze 0: pás se zastaví.'), met: (rig) => { const r = rig().set('s1', 1).wait(500); return r.on(1) && r.set('s1', 0).wait(50).always((x) => !x.on(1), 3000); } },
    ],
    solve: 'VAR\n  part : R_TRIG;\n  T1 : TON;\n  step, n : INT;\nEND_VAR\n\npart(CLK := DI3);\nT1(IN := step = 1, PT := T#2s);\n\nCASE step OF\n  0:\n    IF part.Q THEN\n      n := n + 1;\n    END_IF;\n    IF n >= 3 THEN\n      step := 1;\n    END_IF;\n  1:\n    IF T1.Q THEN\n      n := 0;\n      step := 0;\n    END_IF;\nEND_CASE;\n\nDO1 := DI1 AND step = 0;\nDO2 := step = 1;', // i18n-ignore (program text)
  },
  {
    id: 'st-car-park',
    lang: 'st',
    title: t('Four places', 'Čtyři místa'),
    brief: t('A car park with 4 places. The loops B1 (DI1, in) and B2 (DI2, out) report the cars, S3 (DI3) resets the count. Full: red H1 (DO1). Otherwise green H2 (DO2).', 'Parkoviště se 4 místy. Smyčky B1 (DI1, vjezd) a B2 (DI2, výjezd) hlásí auta, S3 (DI3) počet vynuluje. Plno: červená H1 (DO1). Jinak zelená H2 (DO2).'),
    success: t('One call with five inputs: CTUD does edges, sums and limits by itself.', 'Jedno volání s pár vstupy: hrany, sčítání i meze si CTUD obstará sám.'),
    knowledge: [K_CTUST, K_INT],
    plant: carPark('st-car-park'),
    words: NCNT,
    fresh: ['ctu', 'ctud'],
    pal: [],
    goals: [
      { label: t('Empty: green. After the fourth car: red.', 'Prázdno: zelená. Po čtvrtém autě: červená.'), met: (rig) => { const r = rig(); if (r.on(1) || !r.on(2)) return false; for (let i = 0; i < 3; i++) drive(r); return !r.on(1) && r.on(2) && drive(r).on(1) && !r.on(2); } },
      { label: t('One leaves: green, and one more fits in.', 'Jedno odjede: zelená a vejde se další.'), met: (rig) => { const r = rig(); for (let i = 0; i < 4; i++) drive(r); return drive(r, 'out').on(2) && !r.on(1) && drive(r).on(1) && r.m.cars === 4 && !r.fault; } },
      { label: t('S3 sets the count to zero.', 'S3 nastaví počet na nulu.'), met: (rig) => { const r = rig(); for (let i = 0; i < 4; i++) drive(r); return r.on(1) && r.tap('s3').on(2) && !r.on(1); } },
    ],
    solve: 'VAR\n  C1 : CTUD;\nEND_VAR\n\nC1(CU := DI1, CD := DI2, R := DI3, PV := 4);\nDO1 := C1.QU;\nDO2 := NOT C1.QU;', // i18n-ignore (program text)
  },
  {
    id: 'st-pulse',
    lang: 'st',
    title: t('The same dose every time', 'Pokaždé stejná dávka'),
    brief: t('A press of S1 (DI1) opens the glue valve Y1 (DO1) for exactly 2 seconds, whether you tap it or lean on it. The exhaust fan M2 (DO2) runs along and for 3 seconds longer.', 'Stisk S1 (DI1) otevře ventil lepidla Y1 (DO1) přesně na 2 sekundy, ať na tlačítko jen ťukneš, nebo se o něj opřeš. Odsávání M2 (DO2) běží s ním a ještě o 3 sekundy déle.'),
    success: t('TP for the dose, TOF for the fan: two blocks, and the operator cannot get it wrong.', 'TP na dávku, TOF na ventilátor: dva bloky a obsluha to nemůže pokazit.'),
    knowledge: [K_TP, K_TONST],
    plant: panel('st-pulse', t('Glue station', 'Lepicí stanice'), [{ sym: 'S1', name: t('dose', 'dávka'), kind: 'button' }], [{ sym: 'Y1', name: t('glue valve', 'ventil lepidla'), kind: 'lamp', tint: 'yellow' }, { sym: 'M2', name: t('exhaust fan', 'odsávání'), kind: 'fan' }]),
    words: NPULSE,
    fresh: ['tof', 'tp'],
    pal: [],
    goals: [
      { label: t('A tap: the valve is open for 2 s.', 'Ťuknutí: ventil je otevřený 2 s.'), met: (rig) => { const r = rig().set('i1', 1).wait(50).set('i1', 0); return r.on(1) && r.always((x) => x.on(1), 1850) && !r.wait(250).on(1); } },
      { label: t('Held for 5 s: still 2 s, and only once.', 'Držíš 5 s: pořád 2 s, a jen jednou.'), met: (rig) => { const r = rig().set('i1', 1).wait(50); return r.on(1) && !r.wait(2100).on(1) && r.always((x) => !x.on(1), 3000) && r.set('i1', 0).always((x) => !x.on(1), 1000); } },
      { label: t('The fan starts with it and runs 3 s longer.', 'Odsávání začne s ním a běží o 3 s déle.'), met: (rig) => { const r = rig().set('i1', 1).wait(50).set('i1', 0); return r.on(2) && r.always((x) => x.on(2), 4800) && !r.wait(350).on(2); } },
    ],
    solve: 'VAR\n  T1 : TP;\n  T2 : TOF;\nEND_VAR\n\nT1(IN := DI1, PT := T#2s);\nT2(IN := T1.Q, PT := T#3s);\nDO1 := T1.Q;\nDO2 := T2.Q;',
  },
  {
    id: 'st-mod',
    lang: 'st',
    title: t('Every third one', 'Každý třetí'),
    brief: t('Each part presses the switch B1 (DI1). Every third one is to be checked: H1 (DO1) comes on with the third, the sixth, the ninth…, and goes out with the next part. Before the first part it is dark.', 'Každý díl stiskne spínač B1 (DI1). Každý třetí se má zkontrolovat: H1 (DO1) se rozsvítí se třetím, šestým, devátým… a zhasne s dalším dílem. Před prvním dílem nesvítí.'),
    success: t('MOD turns an endless count into a rhythm. And zero is divisible by three as well: good that you thought of it.', 'MOD udělá z nekonečného počítání rytmus. A nula je taky dělitelná třemi: dobře, že tě to napadlo.'),
    knowledge: [K_MOD, K_INT, K_TRIG],
    plant: panel('st-mod', t('Spot check', 'Namátková kontrola'), [{ sym: 'B1', name: t('part', 'díl'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('check it', 'zkontrolovat'), kind: 'lamp', tint: 'yellow' }]),
    words: [...N3, 'mod'],
    fresh: ['mod'],
    pal: [],
    goals: [
      { label: t('Dark at the start, and for parts one and two.', 'Na začátku nesvítí, ani při prvním a druhém dílu.'), met: (rig) => { const r = rig(); return !r.on(1) && !r.tap('i1').on(1) && !r.tap('i1').on(1) && r.tap('i1').on(1); } },
      { label: t('Lit with every third part, twelve parts long.', 'Svítí s každým třetím, dvanáct dílů po sobě.'), met: (rig) => { const r = rig(); for (let n = 1; n <= 12; n++) if (r.tap('i1').on(1) !== (n % 3 === 0)) return false; return true; } },
    ],
    solve: 'VAR\n  part : R_TRIG;\n  n : INT;\nEND_VAR\n\npart(CLK := DI1);\nIF part.Q THEN\n  n := n + 1;\nEND_IF;\nDO1 := n > 0 AND n MOD 3 = 0;', // i18n-ignore (program text)
  },
  {
    id: 'st-paid',
    lang: 'st',
    title: t('Pay as you go', 'Předplacený čas'),
    brief: t('A vacuum cleaner at a petrol station: every coin in S1 (DI1) buys 2 more seconds of the motor M1 (DO1). Three coins at once are 6 seconds, and a coin put in on the way is added to what is left.', 'Vysavač u benzinky: každá mince v S1 (DI1) koupí 2 další sekundy motoru M1 (DO1). Tři mince najednou jsou 6 sekund a mince vhozená za běhu se přičte k tomu, co zbývá.'),
    success: t('Time as a number you can add to. Real ones only want more than 2 seconds’ worth.', 'Čas jako číslo, ke kterému jde přičítat. Skutečné automaty jen chtějí víc než mince za 2 sekundy.'),
    knowledge: [K_TIME, K_TONST],
    plant: panel('st-paid', t('Vacuum cleaner', 'Vysavač'), [{ sym: 'S1', name: t('coin', 'mince'), kind: 'button', tint: 'yellow' }], [{ sym: 'M1', name: t('vacuum', 'vysavač'), kind: 'motor' }]),
    words: [...N3, 'time'],
    fresh: ['time'],
    pal: [],
    goals: [
      { label: t('One coin: 2 s, then it stops.', 'Jedna mince: 2 s, pak se zastaví.'), met: (rig) => { const r = rig(); if (r.on(1)) return false; r.tap('i1', 100); return r.on(1) && r.always((x) => x.on(1), 1700) && !r.wait(350).on(1) && r.always((x) => !x.on(1), 3000); } },
      { label: t('Three coins: 6 s.', 'Tři mince: 6 s.'), met: (rig) => { const r = rig(); for (let i = 0; i < 3; i++) r.tap('i1', 50); return r.always((x) => x.on(1), 5550) && !r.wait(400).on(1); } },
      { label: t('A second coin after 1 s: 4 s in all. And later a new one: 2 s.', 'Druhá mince po 1 s: celkem 4 s. A později další: 2 s.'), met: (rig) => { const r = rig().tap('i1', 50).wait(900).tap('i1', 50); return r.always((x) => x.on(1), 2750) && !r.wait(400).on(1) && r.wait(1000).tap('i1', 50).on(1) && r.wait(1700).on(1) && !r.wait(350).on(1); } },
    ],
    solve: 'VAR\n  coin : R_TRIG;\n  paid : TIME;\n  T1 : TON;\nEND_VAR\n\ncoin(CLK := DI1);\nIF coin.Q THEN\n  paid := paid + T#2s;\nEND_IF;\nT1(IN := paid > T#0s, PT := paid);\nIF T1.Q THEN\n  paid := T#0s;\nEND_IF;\nDO1 := paid > T#0s;',
  },
];

const KNOB = { sym: 'R1', name: t('knob', 'potenciometr') };
const FAN = { sym: 'M1', name: t('fan', 'ventilátor'), kind: 'fan' } as const;

const ST3: PlcChallengeDef[] = [
  {
    id: 'st-level',
    lang: 'st',
    title: t('How full is it?', 'Jak je plná?'),
    brief: t('No floats in this tank: B1 (AI1) gives 0 V when it is empty and 10 V when it is full. Start the pump M1 (DO1) below 30 % and stop it above 80 %. The red light H2 (DO2) is lit below 15 %.', 'V téhle nádrži nejsou plováky: B1 (AI1) dává 0 V, když je prázdná, a 10 V, když je plná. Čerpadlo M1 (DO1) spusť pod 30 % a zastav nad 80 %. Červené světlo H2 (DO2) svítí pod 15 %.'),
    success: t('One sensor and one wire, and every limit is a number you can change without a ladder and a spanner.', 'Jeden snímač a jeden vodič a každá mez je číslo, které změníš bez žebříku a klíče.'),
    intro: {
      kicker: t('More than on and off', 'Víc než zapnuto a vypnuto'),
      headline: t('Analog signals', 'Analogové signály'),
      body: t('Until now the PLC knew yes and no. Its terminals AI1 and AO1 know how much: 0 to 10 volts. That is where text leaves the ladder behind, because now there is something to work out.', 'Zatím PLC znalo jen ano a ne. Jeho svorky AI1 a AO1 znají kolik: 0 až 10 voltů. Tady nechává text žebříček za sebou, protože teď je co počítat.'),
      tools: [t('AI1, the analog input', 'AI1, analogový vstup'), t('REAL: numbers with a decimal point', 'REAL: čísla s desetinnou tečkou')],
      knowledge: [t('From volts to per cent', 'Z voltů na procenta'), t('Hysteresis', 'Hystereze')],
    },
    knowledge: [K_AI, K_HYST, K_CONV],
    plant: levelTank('st-level'),
    words: A1,
    fresh: ['real', 'ai', 'conv'],
    pal: [],
    goals: [
      { label: t('The pump fills the tank to 80 % and stops.', 'Čerpadlo nádrž naplní na 80 % a zastaví se.'), met: (rig) => { const r = rig(); return r.on(1) && r.until((x) => !x.on(1), 12000) && near(r.m.level, 0.8, 0.02); } },
      { label: t('It then waits until 30 %, and starts again.', 'Pak počká do 30 % a zase se spustí.'), met: (rig) => { const r = rig(); return r.until((x) => !x.on(1), 12000) && r.m.level > 0.7 && r.until((x) => x.on(1), 12000) && near(r.m.level, 0.3, 0.02) && r.wait(30000).m.starts <= 4 && !r.fault; } },
      { label: t('H2 is lit below 15 % only.', 'H2 svítí jen pod 15 %.'), met: (rig) => { const r = rig(); if (!r.on(2)) return false; r.m.level = 0.17; return !r.wait(50).on(2) && r.always((x) => !x.on(2), 4000); } },
    ],
    solve: 'VAR\n  level : REAL;\nEND_VAR\n\nlevel := AI1 * 10.0;\nIF level < 30.0 THEN\n  DO1 := TRUE;\nEND_IF;\nIF level > 80.0 THEN\n  DO1 := FALSE;\nEND_IF;\nDO2 := level < 15.0;',
  },
  {
    id: 'st-fan',
    lang: 'st',
    title: t('Not too slow, not too fast', 'Ne moc pomalu, ne moc rychle'),
    brief: t('With S1 (DI1) at I the fan M1 (AO1) follows the knob R1 (AI1), but never below 3 V, where its motor would stall, and never above 8 V, where it howls. With S1 at 0 it gets 0 V.', 'Když je S1 (DI1) v poloze I, řídí se ventilátor M1 (AO1) potenciometrem R1 (AI1), ale nikdy ne pod 3 V, kde by se motor zastavil, a nikdy ne nad 8 V, kde hučí. S S1 v poloze 0 dostane 0 V.'),
    success: t('The first output that is neither on nor off.', 'První výstup, který není ani zapnutý, ani vypnutý.'),
    knowledge: [K_AO, K_AI],
    plant: panel('st-fan', t('Fan', 'Ventilátor'), [{ sym: 'S1', name: t('on', 'zapnout'), kind: 'switch' }], [], { knob: KNOB, out: FAN }),
    words: A2,
    fresh: ['ao', 'limit'],
    pal: [],
    goals: [
      { label: t('S1 at I: between 3 V and 8 V the fan follows the knob.', 'S1 v poloze I: mezi 3 a 8 V ventilátor kopíruje potenciometr.'), met: (rig) => { const r = rig().set('i1', 1); return [4, 5, 7].every((v) => near(r.set('pot', v).wait(50).ao, v, 0.02)); } },
      { label: t('Never below 3 V, never above 8 V.', 'Nikdy pod 3 V, nikdy nad 8 V.'), met: (rig) => { const r = rig().set('i1', 1); return [0, 1, 2].every((v) => near(r.set('pot', v).wait(50).ao, 3, 0.02)) && [9, 10].every((v) => near(r.set('pot', v).wait(50).ao, 8, 0.02)); } },
      { label: t('S1 at 0: 0 V, wherever the knob stands.', 'S1 v poloze 0: 0 V, ať je potenciometr kdekoli.'), met: (rig) => { const r = rig().set('pot', 6).set('i1', 1).wait(50); return r.ao > 5 && r.set('i1', 0).wait(50).ao === 0; } },
    ],
    solve: 'IF DI1 THEN\n  AO1 := LIMIT(3.0, AI1, 8.0);\nELSE\n  AO1 := 0.0;\nEND_IF;',
  },
  {
    id: 'st-oven',
    lang: 'st',
    title: t('Fifty degrees, steady', 'Padesát stupňů, v klidu'),
    brief: t('With S1 (DI1) at I the oven should hold 50 °C. B1 (AI1) gives 0–10 V for 0–100 °C, AO1 sets the heater’s power, 0–10 V. The heater stays hot for a while, so on and off alone overshoots: heat hard when it is cold, gently when it is nearly there.', 'S S1 (DI1) v poloze I má pec držet 50 °C. B1 (AI1) dává 0–10 V pro 0–100 °C, AO1 nastavuje výkon topení, 0–10 V. Topení zůstává chvíli horké, takže jen zapnuto a vypnuto by přestřelilo: když je zima, top naplno, když už jsi skoro tam, jen zlehka.'),
    success: t('A controller in one line. Open the door and watch it work harder by itself.', 'Regulátor na jednom řádku. Otevři dvířka a sleduj, jak sám přidá.'),
    knowledge: [K_P, K_AO],
    plant: oven('st-oven'),
    words: A2,
    pal: [],
    goals: [
      { label: t('It gets to 45–55 °C within 20 s and stays there.', 'Do 20 s je na 45–55 °C a tam zůstane.'), met: (rig) => { const r = rig().set('s1', 1); return r.until((x) => x.m.temp >= 45, 20000) && r.always((x) => x.m.temp >= 45 && x.m.temp <= 55, 30000); } },
      { label: t('Once settled the heater works steadily, not on and off.', 'Po ustálení topí rovnoměrně, ne zapnuto a vypnuto.'), met: (rig) => { const r = rig().set('s1', 1).wait(30000); const v = r.ao; return v > 1 && v < 9 && r.always((x) => near(x.ao, v, 1), 5000); } },
      { label: t('Door open: it still holds more than 40 °C.', 'Dvířka otevřená: pořád drží přes 40 °C.'), met: (rig) => { const r = rig().set('s1', 1).wait(25000).set('door', 1); return r.always((x) => x.m.temp > 40, 25000); } },
      { label: t('S1 at 0: no heating.', 'S1 v poloze 0: netopí se.'), met: (rig) => { const r = rig(); if (r.ao > 0) return false; return r.set('s1', 1).wait(100).ao > 1 && r.set('s1', 0).wait(50).ao === 0; } },
    ],
    solve: 'VAR\n  temp : REAL;\nEND_VAR\n\ntemp := AI1 * 10.0;\nIF DI1 THEN\n  AO1 := LIMIT(0.0, (50.0 - temp) * 2.0, 10.0);\nELSE\n  AO1 := 0.0;\nEND_IF;',
  },
  {
    id: 'st-waves',
    lang: 'st',
    title: t('Calm the waves', 'Uklidni vlny'),
    brief: t('The water in this tank is rough: a wave passes the sensor B1 (AI1) every 400 ms, and the meter P1 (AO1) in the control room trembles with it. Make it show the true level: the average of the last 400 ms, which is 40 scans.', 'Voda v téhle nádrži je neklidná: každých 400 ms projde kolem snímače B1 (AI1) vlna a ukazatel P1 (AO1) ve velínu se s ní třese. Ať ukazuje skutečnou hladinu: průměr za posledních 400 ms, což je 40 cyklů.'),
    success: t('A moving average, over exactly one wave: what goes up comes down, and the sum is calm.', 'Klouzavý průměr přesně přes jednu vlnu: co jde nahoru, jde i dolů a součet je v klidu.'),
    knowledge: [K_ARRAY, K_WATCHDOG, K_AO],
    plant: levelTank('st-waves', true),
    words: A4,
    fresh: ['array', 'for', 'while'],
    pal: [],
    goals: [
      { label: t('The meter shows the true level, within 0.3 V.', 'Ukazatel ukazuje skutečnou hladinu, s přesností 0.3 V.'), met: (rig) => { const r = rig().wait(3000); return r.always((x) => near(x.ao, x.m.level * 10, 0.3), 4000); } },
      { label: t('It does not tremble: less than 0.3 V from wave to wave.', 'Netřese se: mezi vlnami méně než 0.3 V.'), met: (rig) => { const r = rig().wait(3000); let [lo, hi] = [99, 0]; r.always((x) => { lo = Math.min(lo, x.ao); hi = Math.max(hi, x.ao); return true; }, 400); return hi > 1 && hi - lo < 0.3; } },
      { label: t('It follows when the tap is opened.', 'Když otevřeš kohout, jde s hladinou.'), met: (rig) => { const r = rig().wait(3000).set('tap', 1).wait(500); return r.always((x) => near(x.ao, x.m.level * 10, 0.5), 5000) && r.m.level < 0.3; } },
    ],
    solve: 'VAR\n  a : ARRAY[1..40] OF REAL;\n  i, k : INT;\n  sum : REAL;\nEND_VAR\n\ni := i + 1;\nIF i > 40 THEN\n  i := 1;\nEND_IF;\na[i] := AI1;\n\nsum := 0.0;\nFOR k := 1 TO 40 DO\n  sum := sum + a[k];\nEND_FOR;\nAO1 := sum / 40.0;', // i18n-ignore (program text)
  },
  {
    id: 'st-motors',
    lang: 'st',
    title: t('Write it once', 'Napiš to jednou'),
    brief: t('Two motors, each with its own START and STOP (NC): S1 and S2 (DI1, DI2) for K1 (DO1), S3 and S4 (DI3, DI4) for K2 (DO2). Write the start–stop logic once, as a FUNCTION_BLOCK, and use it twice.', 'Dva motory, každý má svůj START a STOP (NC): S1 a S2 (DI1, DI2) pro K1 (DO1), S3 a S4 (DI3, DI4) pro K2 (DO2). Napiš logiku start–stop jen jednou, jako FUNCTION_BLOCK, a použij ji dvakrát.'),
    success: t('Your own block, beside TON and CTU. A plant with sixty motors needs sixty calls, and one place to mend.', 'Tvůj vlastní blok, hned vedle TON a CTU. Provoz se šedesáti motory potřebuje šedesát volání a jediné místo k opravě.'),
    knowledge: [K_FB, K_IF, K_NCST],
    plant: panel('st-motors', t('Two motors', 'Dva motory'), [START, STOP, { sym: 'S3', name: 'START', kind: 'button' }, { sym: 'S4', name: 'STOP', kind: 'button', nc: true }], [{ sym: 'K1', name: t('motor 1', 'motor 1'), kind: 'motor' }, { sym: 'K2', name: t('motor 2', 'motor 2'), kind: 'motor' }]), // i18n-ignore (START, STOP)
    words: A5,
    fresh: ['function_block'],
    pal: [],
    goals: [
      { label: t('S1 and S2 start and stop motor 1 alone.', 'S1 a S2 spouštějí a zastavují jen motor 1.'), met: (rig) => { const r = rig(); return !r.on(1) && r.tap('i1').always((x) => x.on(1) && !x.on(2), 500) && !r.tap('i2').on(1); } },
      { label: t('S3 and S4 start and stop motor 2 alone.', 'S3 a S4 spouštějí a zastavují jen motor 2.'), met: (rig) => { const r = rig().tap('i1').tap('i3'); return r.on(1) && r.on(2) && !r.tap('i4').on(2) && r.on(1); } },
      { label: t('One FUNCTION_BLOCK of your own, used for both.', 'Jeden tvůj FUNCTION_BLOCK, použitý pro oba.'), met: (_rig, text) => ownBlocks(text) >= 2 },
    ],
    solve: 'FUNCTION_BLOCK Motor\nVAR_INPUT\n  start, stop : BOOL;\nEND_VAR\nVAR_OUTPUT\n  out : BOOL;\nEND_VAR\n\nIF start THEN\n  out := TRUE;\nEND_IF;\nIF NOT stop THEN\n  out := FALSE;\nEND_IF;\nEND_FUNCTION_BLOCK\n\nVAR\n  M1, M2 : Motor;\nEND_VAR\n\nM1(start := DI1, stop := DI2);\nM2(start := DI3, stop := DI4);\nDO1 := M1.out;\nDO2 := M2.out;', // i18n-ignore (program text)
  },
  {
    id: 'st-function',
    lang: 'st',
    title: t('Two ranges, one formula', 'Dva rozsahy, jeden vzorec'),
    brief: t('The knob R1 (AI1) should cover the whole range of the fan M1 (AO1). S1 (DI1) at 0: from 2 V to 5 V. S1 at I: from 5 V to 10 V. Knob at 0 is the lowest, at 10 the highest. Write a FUNCTION for the conversion and call it for both ranges.', 'Potenciometr R1 (AI1) má pokrýt celý rozsah ventilátoru M1 (AO1). S1 (DI1) v poloze 0: od 2 V do 5 V. S1 v poloze I: od 5 V do 10 V. Potenciometr na 0 je nejméně, na 10 nejvíc. Na přepočet napiš FUNCTION a zavolej ji pro oba rozsahy.'),
    success: t('Scaling: with this one function you can read any sensor and drive any actuator.', 'Přepočet rozsahu: s touhle jedinou funkcí přečteš jakýkoli snímač a ovládneš jakýkoli pohon.'),
    knowledge: [K_FUN, K_AI, K_AO],
    plant: panel('st-function', t('Fan', 'Ventilátor'), [{ sym: 'S1', name: t('fast', 'rychle'), kind: 'switch' }], [], { knob: KNOB, out: FAN }),
    words: [...A2, 'function'],
    fresh: ['function'],
    pal: [],
    goals: [
      { label: t('S1 at 0: 2 V to 5 V.', 'S1 v poloze 0: 2 V až 5 V.'), met: (rig) => { const r = rig(); return [0, 3, 5, 10].every((v) => near(r.set('pot', v).wait(50).ao, 2 + v * 0.3, 0.03)); } },
      { label: t('S1 at I: 5 V to 10 V.', 'S1 v poloze I: 5 V až 10 V.'), met: (rig) => { const r = rig().set('i1', 1); return [0, 4, 5, 10].every((v) => near(r.set('pot', v).wait(50).ao, 5 + v * 0.5, 0.03)); } },
      { label: t('One FUNCTION of your own, called twice.', 'Jedna tvoje FUNCTION, volaná dvakrát.'), met: (_rig, text) => ownCalls(text) >= 2 },
    ],
    solve: 'FUNCTION Scale : REAL\nVAR_INPUT\n  v, lo, hi : REAL;\nEND_VAR\n\nScale := lo + v / 10.0 * (hi - lo);\nEND_FUNCTION\n\nIF DI1 THEN\n  AO1 := Scale(AI1, 5.0, 10.0);\nELSE\n  AO1 := Scale(AI1, 2.0, 5.0);\nEND_IF;',
  },
  {
    id: 'st-ramp',
    lang: 'st',
    title: t('Easy does it', 'Pěkně zlehka'),
    brief: t('S1 (DI1) at I: the fan M1 (AO1) should run at 8 V, at 0 stand still. But it may change its speed by no more than 2 V a second, up and down: from standstill to full takes 4 s. H1 (DO1) is lit once it has reached 8 V.', 'S1 (DI1) v poloze I: ventilátor M1 (AO1) má běžet na 8 V, v poloze 0 stát. Rychlost ale smí měnit nejvýš o 2 V za sekundu, nahoru i dolů: rozběh z klidu trvá 4 s. H1 (DO1) svítí, jakmile dosáhne 8 V.'),
    success: t('A ramp. Every drive has one inside, and now you know what its setting does.', 'Rampa. Má ji v sobě každý měnič a teď víš, co její nastavení dělá.'),
    knowledge: [K_RAMP, K_FB, K_AO],
    plant: panel('st-ramp', t('Fan', 'Ventilátor'), [{ sym: 'S1', name: t('on', 'zapnout'), kind: 'switch' }], [{ sym: 'H1', name: t('at speed', 'plné otáčky'), kind: 'lamp' }], { out: FAN }),
    words: [...A2, 'function_block'],
    fresh: ['function_block'],
    pal: [],
    goals: [
      { label: t('Up to 8 V in 4 s, evenly.', 'Na 8 V za 4 s, rovnoměrně.'), met: (rig) => { const r = rig(); if (r.ao > 0) return false; r.set('i1', 1); return [2, 4, 6, 8].every((v) => near(r.wait(1000).ao, v, 0.2)) && near(r.wait(1500).ao, 8, 0.05); } },
      { label: t('Down just as gently, also from half-way.', 'Dolů stejně zlehka, i z poloviny cesty.'), met: (rig) => { const r = rig().set('i1', 1).wait(2000).set('i1', 0).wait(1000); return near(r.ao, 2, 0.25) && r.wait(1300).ao < 0.05 && near(r.set('i1', 1).wait(1000).ao, 2, 0.25); } },
      { label: t('H1 is lit at 8 V only.', 'H1 svítí jen při 8 V.'), met: (rig) => { const r = rig().set('i1', 1).wait(3700); return !r.on(1) && r.wait(600).on(1) && !r.set('i1', 0).wait(300).on(1); } },
    ],
    solve: 'FUNCTION_BLOCK Ramp\nVAR_INPUT\n  target, rate : REAL;\nEND_VAR\nVAR_OUTPUT\n  out : REAL;\nEND_VAR\n\nout := LIMIT(out - rate, target, out + rate);\nEND_FUNCTION_BLOCK\n\nVAR\n  fan : Ramp;\n  want : REAL;\nEND_VAR\n\nIF DI1 THEN\n  want := 8.0;\nELSE\n  want := 0.0;\nEND_IF;\nfan(target := want, rate := 0.02);\nAO1 := fan.out;\nDO1 := fan.out > 7.95;', // i18n-ignore (program text)
  },
  {
    id: 'st-peak',
    lang: 'st',
    title: t('The strongest gust', 'Nejsilnější náraz'),
    brief: t('The knob R1 (AI1) plays the wind. The meter P1 (AO1) shows the strongest wind so far and stays there when it drops. The button S1 (DI1) starts over from the wind of the moment. H1 (DO1) is lit while the wind itself is above 7 V.', 'Potenciometr R1 (AI1) hraje vítr. Ukazatel P1 (AO1) ukazuje nejsilnější vítr, jaký zatím byl, a zůstane tam, i když zeslábne. Tlačítko S1 (DI1) začne znovu od současného větru. H1 (DO1) svítí, dokud je vítr sám nad 7 V.'),
    success: t('A variable and MAX: a memory for records.', 'Proměnná a MAX: paměť na rekordy.'),
    knowledge: [K_MAX, K_AI],
    plant: panel('st-peak', t('Weather station', 'Meteostanice'), [{ sym: 'S1', name: t('start over', 'znovu'), kind: 'button', tint: 'blue' }], [{ sym: 'H1', name: t('storm', 'bouřka'), kind: 'lamp', tint: 'red' }], { knob: { sym: 'R1', name: t('wind', 'vítr') }, out: { sym: 'P1', name: t('strongest', 'nejsilnější'), kind: 'gauge' } }),
    words: [...A2, 'minmax'],
    fresh: ['minmax'],
    pal: [],
    goals: [
      { label: t('The meter rises with the wind and stays at the highest.', 'Ukazatel stoupá s větrem a zůstane na nejvyšším.'), met: (rig) => { const r = rig(); return ([[3, 3], [6, 6], [2, 6], [5, 6], [8, 8], [0, 8]] as const).every(([v, top]) => near(r.set('pot', v).wait(100).ao, top, 0.03)); } },
      { label: t('S1 starts over from the wind of the moment.', 'S1 začne znovu od současného větru.'), met: (rig) => { const r = rig().set('pot', 9).wait(100).set('pot', 4).wait(100); return near(r.ao, 9, 0.03) && near(r.tap('i1').ao, 4, 0.03) && near(r.set('pot', 5).wait(100).ao, 5, 0.03); } },
      { label: t('H1 follows the wind, not the meter.', 'H1 se řídí větrem, ne ukazatelem.'), met: (rig) => { const r = rig().set('pot', 8).wait(50); return r.on(1) && !r.set('pot', 6).wait(50).on(1); } },
    ],
    solve: 'VAR\n  top : REAL;\nEND_VAR\n\ntop := MAX(top, AI1);\nIF DI1 THEN\n  top := AI1;\nEND_IF;\nAO1 := top;\nDO1 := AI1 > 7.0;',
  },
  {
    id: 'st-valve',
    lang: 'st',
    title: t('Close enough', 'Dost blízko'),
    brief: t('The valve has a motor: K1 (DO1) opens it, K2 (DO2) closes it, and B1 (AI1) says where it is. S1 (DI1) at 0 means 2 V, at I it means 8 V. Drive it there and stop within 0.5 V. The motor runs on a little, and it must not go back and forth.', 'Ventil má motor: K1 (DO1) ho otevírá, K2 (DO2) zavírá a B1 (AI1) říká, kde je. S1 (DI1) v poloze 0 znamená 2 V, v poloze I 8 V. Dojeď tam a zastav s přesností 0.5 V. Motor kousek doběhne a nesmí jezdit tam a zpátky.'),
    success: t('A dead band. Exact would never come to rest.', 'Pásmo necitlivosti. Úplně přesně by se nikdy nezastavil.'),
    knowledge: [K_DEAD, K_ELSE],
    plant: motorValve('st-valve'),
    words: [...A2, 'abs'],
    fresh: ['abs'],
    pal: [],
    goals: [
      { label: t('S1 at 0: it goes to 2 V and stops.', 'S1 v poloze 0: dojede na 2 V a zastaví se.'), met: (rig) => { const r = rig().wait(4000); return near(r.ai, 2, 0.5) && r.always((x) => !x.out.some(Boolean), 1500); } },
      { label: t('S1 at I: to 8 V, and stops.', 'S1 v poloze I: na 8 V a zastaví se.'), met: (rig) => { const r = rig().set('s1', 1).wait(4000); return near(r.ai, 8, 0.5) && r.always((x) => !x.out.some(Boolean), 1500); } },
      { label: t('One go each way: no back and forth, never both outputs.', 'Pokaždé na jeden zátah: žádné tam a zpátky, nikdy oba výstupy.'), met: (rig) => { const r = rig().wait(4000).set('s1', 1).wait(5000).set('s1', 0).wait(5000); return r.m.turns === 3 && !r.fault && near(r.ai, 2, 0.5); } },
    ],
    solve: 'VAR\n  target : REAL;\nEND_VAR\n\nIF DI1 THEN\n  target := 8.0;\nELSE\n  target := 2.0;\nEND_IF;\nDO1 := FALSE;\nDO2 := FALSE;\nIF ABS(target - AI1) > 0.3 THEN\n  DO1 := AI1 < target;\n  DO2 := AI1 > target;\nEND_IF;',
  },
];

export const ST_LEVELS: PlcChallengeDef[] = [...ST1, ...ST2, ...ST3];

/** The words a player has met: every level finished adds its own, for all later levels and the free cabinet. */
export function stWords(completed: (id: string) => boolean): Set<Word> {
  return new Set(ST_LEVELS.filter((d) => completed(d.id)).flatMap((d) => d.words ?? []));
}
