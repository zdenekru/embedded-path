/**
 * The levels of three Function Block hexes: Function Blocks 1 (FBA: gates, lines that run back,
 * flip-flops), 2 (FBB: time and counting) and 3 (FBC: numbers, volts and controllers), with their
 * off-shoots. Which level is where: src/map/hexes.ts. About half of them are levels known from
 * ladder logic or Structured Text once more, on the same machine and with the same goals, so that
 * a player sees one task solved in different ways.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import type { FbType } from './fbd';
import { oven, panel, tank } from './plants';
import type { PlcChallengeDef } from './plcChallenges';
import type { Rig } from './rig';

/* ------------------------------------------------------------------ blocks, level by level */

const G1: FbType[] = ['in', 'out', 'not'];
const G2: FbType[] = [...G1, 'and', 'or', 'xor'];
const G3: FbType[] = [...G2, 'sr', 'rs'];
const G4: FbType[] = [...G3, 'r_trig', 'f_trig'];
const T1: FbType[] = [...G4, 'ton'];
const T2: FbType[] = [...T1, 'tof'];
const T3: FbType[] = [...T2, 'tp'];
const C1: FbType[] = [...T3, 'ctu'];
const C2: FbType[] = [...C1, 'ctud'];
const N1: FbType[] = ['in', 'out', 'num', ...C2.slice(2), 'gt', 'ge', 'lt'];
const N2: FbType[] = [...N1, 'sel', 'limit'];
const N3: FbType[] = [...N2, 'add', 'sub', 'mul'];
export const FB_KITS = { G2, G3, G4, T1, T2, T3, C1, C2, N1, N2, N3 };

/* ------------------------------------------------------------------ knowledge */

const K_FBD: KnowledgeCard = {
  title: t('Boxes and lines', 'Krabičky a čáry'),
  html: t(
    '<p><b>Function Block Diagram</b> draws a program the way electronics draws a circuit. Every block has <b>inputs on the left</b> and <b>outputs on the right</b>, and a line carries a value from an output to an input. One output may feed many inputs, but an input takes only one line.</p><p>The arrow-shaped blocks are the terminals: <b>DI1</b> reads, <b>DO1</b> writes. A small circle on a pin, a <b>bubble</b>, turns the value over: 1 becomes 0.</p>',
    '<p><b>Function Block Diagram</b> kreslí program tak, jak elektronika kreslí obvod. Každý blok má <b>vstupy vlevo</b> a <b>výstupy vpravo</b> a čára nese hodnotu z výstupu na vstup. Jeden výstup může krmit mnoho vstupů, ale vstup unese jen jednu čáru.</p><p>Bloky ve tvaru šipky jsou svorky: <b>DI1</b> čte, <b>DO1</b> zapisuje. Malé kolečko na vývodu hodnotu obrátí: z 1 je 0.</p>',
  ),
  wiki: 'Function_block_diagram',
};
const K_HAND: KnowledgeCard = {
  title: t('Drawing on the sheet', 'Kreslení na list'),
  html: t(
    '<ul><li><b>Block</b>: pick it in the list, tap the sheet. Drag it to move it.</li><li><b>Line</b>: drag from pin to pin, or tap one pin and then the other.</li><li><b>Bubble</b>: tap the line or the block, then the button for it.</li><li><b>Tidy up</b> (with nothing selected) puts the blocks in columns.</li></ul><p>The small number under a block says when it has its turn.</p>',
    '<ul><li><b>Blok</b>: vyber ho v nabídce a klepni na list. Tažením ho posuneš.</li><li><b>Čára</b>: táhni z vývodu na vývod, nebo klepni na jeden a pak na druhý.</li><li><b>Kolečko</b>: klepni na čáru nebo na blok a pak na tlačítko.</li><li><b>Uspořádat</b> (když není nic vybrané) srovná bloky do sloupců.</li></ul><p>Malé číslo pod blokem říká, kdy na něj přijde řada.</p>',
  ),
  wiki: 'Function_block_diagram',
};
const K_GATES: KnowledgeCard = {
  title: t('Gates again', 'Zase hradla'),
  html: t(
    '<p><b>AND</b>: all inputs. <b>OR</b>: at least one. <b>XOR</b>: exactly one of the two. The same gates as in a logic chip, only here a new one costs nothing.</p><p>In a ladder AND is contacts in series and OR is contacts in parallel, and XOR takes four contacts. Here each is one box. An AND or OR takes up to four lines: select it and add an input.</p>',
    '<p><b>AND</b>: všechny vstupy. <b>OR</b>: aspoň jeden. <b>XOR</b>: právě jeden ze dvou. Stejná hradla jako v logickém čipu, jen tady další nic nestojí.</p><p>V žebříčku je AND kontakty v sérii, OR kontakty vedle sebe a XOR chce čtyři kontakty. Tady je každé jedna krabička. AND a OR unesou až čtyři čáry: vyber blok a přidej vstup.</p>',
  ),
  wiki: 'Logic_gate',
};
const K_DECODE: KnowledgeCard = {
  title: t('Two bits, four cases', 'Dva bity, čtyři možnosti'),
  html: t(
    '<p>Two switches have four positions together: 00, 01, 10 and 11. An AND with a <b>bubble</b> on every input that should be 0 picks out exactly one of them. Four such ANDs make a <b>decoder</b>.</p><p>With three switches it would be eight cases, with eight switches 256: that is how a few wires choose among many things.</p>',
    '<p>Dva přepínače mají dohromady čtyři polohy: 00, 01, 10 a 11. AND s <b>kolečkem</b> na každém vstupu, který má být 0, vybere právě jednu z nich. Čtyři takové AND jsou <b>dekodér</b>.</p><p>Se třemi přepínači by bylo možností osm, s osmi 256: takhle se pár vodiči vybírá z mnoha věcí.</p>',
  ),
  wiki: 'Binary_decoder',
};
const K_LOOP: KnowledgeCard = {
  title: t('A line that runs back', 'Čára, která vede zpátky'),
  html: t(
    '<p>A line may run from right to left, back into a block before it. The PLC works through the blocks one after another, so such a line cannot bring a value that is not worked out yet: it brings the one from the <b>last scan</b>, 10 ms old. It is drawn <b>dashed</b>.</p><p>That is how a gate remembers: OR → AND → back into the OR is the <b>self-holding</b> circuit. A block that reads <b>DO1</b> does the same, without the long line.</p>',
    '<p>Čára může vést i zprava doleva, zpátky do dřívějšího bloku. PLC bere bloky jeden po druhém, takže taková čára nemůže přinést hodnotu, která ještě není spočítaná: přinese tu z <b>minulého cyklu</b>, starou 10 ms. Kreslí se <b>čárkovaně</b>.</p><p>Takhle si hradla pamatují: OR → AND → zpátky do OR je <b>samodržný obvod</b>. Blok, který čte <b>DO1</b>, udělá totéž bez dlouhé čáry.</p>',
  ),
  wiki: 'Feedback', // i18n-ignore (article name)
};
const K_NCB: KnowledgeCard = {
  title: t('STOP needs no bubble here', 'STOP tady kolečko nechce'),
  html: t(
    '<p>A STOP button is a break contact (NC): at rest its input is <b>1</b>, pressed it is 0. Into an <b>AND</b> it goes as it is: 1 means “you may run”.</p><p>Into the <b>R1</b> of a flip-flop it needs a <b>bubble</b>: there 1 means “switch off”. A cut wire looks like a pressed STOP in both, and the machine stops.</p>',
    '<p>Tlačítko STOP je rozpínací kontakt (NC): v klidu je jeho vstup <b>1</b>, po stisku 0. Do <b>AND</b> vede tak, jak je: 1 znamená „smíš běžet“.</p><p>Na <b>R1</b> klopného obvodu potřebuje <b>kolečko</b>: tam 1 znamená „vypni“. Přestřižený vodič vypadá v obou případech jako stisknutý STOP a stroj se zastaví.</p>',
  ),
  wiki: 'Fail-safe', // i18n-ignore (article name)
};
const K_FLIP: KnowledgeCard = {
  title: t('SR and RS', 'SR a RS'),
  html: t(
    '<p>A <b>flip-flop</b> is one bit of memory in one block. A 1 on Set switches it on, a 1 on Reset switches it off, and in between it stays as it is.</p><p>When both are 1 the pin with the number <b>1</b> wins: <b>SR</b> has S1, so Set wins, right for an alarm whose fault is still there. <b>RS</b> has R1, so Reset wins, right for a motor and its STOP. In a ladder the order of two rungs decides this; here the block says so.</p>',
    '<p><b>Klopný obvod</b> je jeden bit paměti v jednom bloku. 1 na Set ho zapne, 1 na Reset vypne a mezi tím zůstává, jak je.</p><p>Když jsou 1 obě, vyhraje vývod s číslem <b>1</b>: <b>SR</b> má S1, takže vyhraje Set, správně pro alarm, jehož porucha trvá. <b>RS</b> má R1, takže vyhraje Reset, správně pro motor a jeho STOP. V žebříčku o tom rozhoduje pořadí dvou příček, tady to říká sám blok.</p>',
  ),
  wiki: 'Flip-flop_(electronics)',
};
const K_TWOFLOATS: KnowledgeCard = {
  title: t('Two floats, one memory', 'Dva plováky, jedna paměť'),
  html: t(
    '<p>One float alone would switch the pump on and off with every wave. Two leave a gap: below the lower one <b>on</b>, above the upper one <b>off</b>, and between them the pump goes on doing what it did. That gap is <b>hysteresis</b>.</p><p>“Goes on doing what it did” is a memory, so it is a job for a flip-flop.</p>',
    '<p>Jediný plovák by čerpadlo spínal při každé vlnce. Dva nechají mezeru: pod dolním <b>zapnout</b>, nad horním <b>vypnout</b> a mezi nimi čerpadlo dělá dál to, co dělalo. Té mezeře se říká <b>hystereze</b>.</p><p>„Dělá dál to, co dělalo“ je paměť, takže práce pro klopný obvod.</p>',
  ),
  wiki: 'Hysteresis', // i18n-ignore (article name)
};
const K_EDGEB: KnowledgeCard = {
  title: t('R_TRIG and F_TRIG', 'R_TRIG a F_TRIG'),
  html: t(
    '<p>A button held for half a second is 1 for fifty scans. <b>R_TRIG</b> gives a 1 for a <b>single scan</b> as CLK goes on, <b>F_TRIG</b> as it goes off. That turns a press into an event.</p><p>To turn a light over: <b>XOR</b> of the event and the light itself. With 0 the light stays, with 1 it changes.</p>',
    '<p>Tlačítko podržené půl sekundy je 1 padesát cyklů. <b>R_TRIG</b> dá 1 na <b>jediný cyklus</b>, když se CLK zapne, <b>F_TRIG</b>, když se vypne. Ze stisku je tak událost.</p><p>Jak obrátit světlo: <b>XOR</b> události a světla samotného. Při 0 světlo zůstane, při 1 se změní.</p>',
  ),
  wiki: 'Signal_edge',
};
const K_READB: KnowledgeCard = {
  title: t('Reading someone else’s sheet', 'Jak číst cizí list'),
  html: t(
    '<p>Start at the <b>right</b>, at the output that does the wrong thing, and go back along its line. In RUN green lines carry a 1. At every block ask: do the inputs explain the output? Are they what they should be?</p><p>The usual suspects: a <b>bubble</b> too few or too many, <b>AND</b> where OR belongs, two pins changed over. Change one thing, then try again.</p>',
    '<p>Začni <b>vpravo</b>, u výstupu, který dělá něco špatně, a jdi po jeho čáře zpátky. V RUN nesou zelené čáry 1. U každého bloku se ptej: vysvětlují vstupy výstup? Jsou takové, jaké být mají?</p><p>Obvyklí podezřelí: <b>kolečko</b> chybí nebo přebývá, <b>AND</b> místo OR, prohozené vývody. Změň jednu věc a zkus to znovu.</p>',
  ),
  wiki: 'Debugging', // i18n-ignore (article name)
};
const K_TIMEB: KnowledgeCard = {
  title: t('TON, TOF and TP', 'TON, TOF a TP'),
  html: t(
    '<p><b>TON</b> comes on late: Q only when IN has been on for PT. <b>TOF</b> goes off late: Q at once, and PT longer than IN. <b>TP</b> gives one pulse of exactly PT, however long IN is on.</p><p>PT is set in the block, <b>ET</b> shows how long it has been running. A short IN never gets through a TON; a TOF makes it longer.</p>',
    '<p><b>TON</b> se zapíná později: Q až po PT nepřetržitého IN. <b>TOF</b> se později vypíná: Q hned, a o PT déle než IN. <b>TP</b> dá jeden impulz dlouhý přesně PT, ať je IN zapnuté jakkoli dlouho.</p><p>PT se nastavuje v bloku, <b>ET</b> ukazuje, jak dlouho už běží. Krátké IN se přes TON nedostane, TOF ho prodlouží.</p>',
  ),
  wiki: 'IEC_61131-3',
};
const K_CHAIN: KnowledgeCard = {
  title: t('Blocks in a row', 'Bloky za sebou'),
  html: t(
    '<p>The Q of one block is the IN of the next. TON → TOF: starts late <b>and</b> stops late. TP → TOF: a pulse, and something that runs on after it.</p><p>In a ladder this takes a rung per timer. On a sheet you see it at a glance: time flows from left to right.</p>',
    '<p>Q jednoho bloku je IN dalšího. TON → TOF: zapne se později <b>a</b> vypne se později. TP → TOF: impulz a něco, co po něm ještě dobíhá.</p><p>V žebříčku je na každý časovač jedna příčka. Na listu to vidíš na první pohled: čas teče zleva doprava.</p>',
  ),
  wiki: 'Function_block_diagram',
};
const K_COUNTB: KnowledgeCard = {
  title: t('CTU and CTUD', 'CTU a CTUD'),
  html: t(
    '<p><b>CTU</b> adds one each time CU <b>goes</b> to 1. Q is on from PV up, <b>R</b> sets it back to 0. The edge detection is inside.</p><p><b>CTUD</b> also takes one away with <b>CD</b>. <b>QU</b>: the count has reached PV. <b>QD</b>: it is zero. <b>CV</b> is the count itself, a number, not a yes or no: its line is drawn thicker, and it needs blocks that understand numbers.</p>',
    '<p><b>CTU</b> přičte jedničku pokaždé, když se CU <b>změní</b> na 1. Q je zapnuté od PV výš, <b>R</b> počet vynuluje. Hrany si hlídá sám.</p><p><b>CTUD</b> navíc s <b>CD</b> jedničku ubere. <b>QU</b>: počet dosáhl PV. <b>QD</b>: je nula. <b>CV</b> je samotný počet, tedy číslo, ne ano nebo ne: jeho čára je silnější a potřebuje bloky, které číslům rozumějí.</p>',
  ),
  wiki: 'Counter_(digital)',
};
const K_BUFFER: KnowledgeCard = {
  title: t('A buffer between two machines', 'Zásobník mezi dvěma stroji'),
  html: t(
    '<p>One machine makes parts, the next one uses them, never quite at the same pace. A <b>buffer</b> between them evens it out. Two rules keep it healthy: the first machine waits while it is <b>full</b>, the second while it is <b>empty</b>.</p><p>One counter knows both: QU and QD.</p>',
    '<p>Jeden stroj díly vyrábí, druhý spotřebovává, a nikdy ne úplně stejně rychle. <b>Zásobník</b> mezi nimi to vyrovná. Hlídají ho dvě pravidla: první stroj čeká, když je <b>plný</b>, druhý, když je <b>prázdný</b>.</p><p>Obojí ví jeden čítač: QU a QD.</p>',
  ),
  wiki: 'Producer–consumer_problem',
};
const K_RING: KnowledgeCard = {
  title: t('Timers in a ring', 'Časovače v kruhu'),
  html: t(
    '<p>T1 starts T2, and T2 through a <b>bubble</b> stops T1. When T1 stops, T2 stops as well, and it all begins again. The dashed line is what keeps it going.</p><p>A single TON whose own Q runs back through a bubble gives a <b>tick</b>: one scan of 1 every PT. A counter behind it measures time.</p>',
    '<p>T1 spustí T2 a T2 přes <b>kolečko</b> zastaví T1. Když se zastaví T1, zastaví se i T2 a jede se znovu. Čárkovaná čára je to, co to celé pohání.</p><p>Jediný TON, jehož vlastní Q vede přes kolečko zpátky, dává <b>tik</b>: jeden cyklus 1 každých PT. Čítač za ním měří čas.</p>',
  ),
  wiki: 'Ring_oscillator',
};
const K_CASCADE: KnowledgeCard = {
  title: t('Belts one after another', 'Pásy jeden po druhém'),
  html: t(
    '<p>Three belts feed each other. Start all at once and the last one gets a heap; stop all at once and parts lie on every belt. So the <b>last</b> belt starts first, the first one last, and they stop the other way round, once each has run empty.</p><p>Late on is TON, late off is TOF. A belt in the middle needs both.</p>',
    '<p>Tři pásy krmí jeden druhý. Když je spustíš naráz, na posledním vznikne hromada; když je zastavíš naráz, zůstanou díly ležet na všech. <b>Poslední</b> pás se proto rozjede první, první až nakonec a zastavují se obráceně, až se každý vyprázdní.</p><p>Později zapnout je TON, později vypnout TOF. Prostřední pás potřebuje obojí.</p>',
  ),
  wiki: 'Conveyor_system',
};
const K_ONEBTN: KnowledgeCard = {
  title: t('One button, two jobs', 'Jedno tlačítko, dvě práce'),
  html: t(
    '<p>A single output may feed as many blocks as you like, and each makes something else of it. A <b>counter</b> sees the press as an edge, a <b>TON</b> sees how long it lasts. So a tap and a long hold can mean two different things.</p><p>Every kitchen timer and bicycle computer with one button works like that.</p>',
    '<p>Jeden výstup může krmit kolik bloků chceš a každý si z něj vezme něco jiného. <b>Čítač</b> vidí stisk jako hranu, <b>TON</b> vidí, jak dlouho trvá. Klepnutí a dlouhé podržení tak můžou znamenat dvě různé věci.</p><p>Takhle funguje každá kuchyňská minutka i cyklopočítač s jedním tlačítkem.</p>',
  ),
  wiki: 'Push-button', // i18n-ignore (article name)
};
const K_NUMB: KnowledgeCard = {
  title: t('Lines that carry numbers', 'Čáry, které nesou čísla'),
  html: t(
    '<p>The analog input <b>AI1</b> gives volts, 0.00 to 10.00, and its line is a number line, drawn thicker. It fits only pins that take a number. <b>&gt;</b>, <b>≥</b> and <b>&lt;</b> compare the upper with the lower one and answer with yes or no. That is how you get from numbers back to gates.</p><p>In a real tool whole numbers (INT) and decimal ones (REAL) are two kinds of line, with converting blocks between them. Here one kind does for both.</p>',
    '<p>Analogový vstup <b>AI1</b> dává volty, 0.00 až 10.00, a jeho čára nese číslo, proto je silnější. Hodí se jen na vývody, které číslo berou. <b>&gt;</b>, <b>≥</b> a <b>&lt;</b> porovnají horní číslo s dolním a odpoví ano nebo ne. Tudy vede cesta od čísel zpátky k hradlům.</p><p>Ve skutečném nástroji jsou celá čísla (INT) a desetinná (REAL) dva druhy čar a mezi nimi převodní bloky. Tady stačí jeden druh na obojí.</p>',
  ),
  wiki: 'Digital_comparator',
};
const K_SEL: KnowledgeCard = {
  title: t('SEL and LIMIT', 'SEL a LIMIT'),
  html: t(
    '<p><b>SEL</b> is a switch for numbers: while G is 0 it passes IN0 on, while G is 1 it passes IN1. <b>LIMIT</b> keeps IN between the lowest value <b>MN</b> and the highest <b>MX</b>.</p><p>The limits are inputs like any other. They need not be fixed numbers: a SEL can give one of them.</p><p><b>AO1</b> puts the result out as 0 to 10 V, for a drive, a valve or a meter.</p>',
    '<p><b>SEL</b> je přepínač pro čísla: dokud je G 0, pustí dál IN0, dokud je 1, pustí IN1. <b>LIMIT</b> udrží IN mezi nejnižší hodnotou <b>MN</b> a nejvyšší <b>MX</b>.</p><p>Meze jsou vstupy jako každé jiné. Nemusí to být pevná čísla: jednu z nich může dávat SEL.</p><p><b>AO1</b> pošle výsledek ven jako 0 až 10 V, do měniče, ventilu nebo ukazatele.</p>',
  ),
  wiki: 'Multiplexer', // i18n-ignore (article name)
};
const K_CV: KnowledgeCard = {
  title: t('A count you can see', 'Počet, který je vidět'),
  html: t(
    '<p>A counter’s <b>CV</b> is a number like any other: subtract it, multiply it, send it to AO1. What does the reader want to know, though? A driver does not care how many cars are inside but how many places are <b>free</b>: 10 minus the count.</p>',
    '<p><b>CV</b> čítače je číslo jako každé jiné: odečti ho, vynásob ho, pošli ho na AO1. Co ale chce vědět ten, kdo se dívá? Řidiče nezajímá, kolik aut je uvnitř, ale kolik míst je <b>volných</b>: 10 minus počet.</p>',
  ),
  wiki: 'Digital-to-analog_converter',
};
const K_PB: KnowledgeCard = {
  title: t('A controller you can see', 'Regulátor, který je vidět'),
  html: t(
    '<p>What you want minus what you have is the <b>error</b>. Times a factor, and kept within 0 to 10 V, it is the heater’s power: − → × → LIMIT. That is a <b>P controller</b>: far off it heats hard, close by gently.</p><p>Control engineers have drawn it like this for a hundred years, long before there was a PLC. In this language the drawing is the program.</p>',
    '<p>Co chceš mínus co máš je <b>odchylka</b>. Vynásobená číslem a udržená mezi 0 a 10 V je to výkon topení: − → × → LIMIT. To je <b>P regulátor</b>: daleko od cíle topí naplno, blízko zlehka.</p><p>Regulační technika to takhle kreslí už sto let, dávno předtím, než bylo nějaké PLC. V tomhle jazyce je ten výkres rovnou program.</p>',
  ),
  wiki: 'Proportional_control',
};
const K_FILTER: KnowledgeCard = {
  title: t('A lazy follower', 'Líný následovník'),
  html: t(
    '<p>Take the difference between the new value and your own output, take <b>a fiftieth</b> of it, and add that to the output. Each scan it goes a small part of the way. A quick wave is over before it gets anywhere; a slow change it follows.</p><p>It is the <b>RC low-pass filter</b> in three blocks: the smaller the factor, the bigger the capacitor. In Structured Text the same tank took an average of 40 readings and a loop.</p>',
    '<p>Vezmi rozdíl mezi novou hodnotou a vlastním výstupem, z něj <b>jednu padesátinu</b> a tu k výstupu přičti. V každém cyklu tak ujde malý kus cesty. Rychlá vlna je pryč, než se někam dostane, pomalou změnu sleduje.</p><p>Je to <b>dolní propust RC</b> ve třech blocích: čím menší číslo, tím větší kondenzátor. Ve strukturovaném textu chtěla stejná nádrž průměr ze 40 měření a smyčku.</p>',
  ),
  wiki: 'Low-pass_filter',
};
const K_SUM: KnowledgeCard = {
  title: t('An adder that feeds itself', 'Sčítačka, která krmí sama sebe'),
  html: t(
    '<p>Lead the output of a <b>+</b> back to its own input: every scan it grows by what comes in on the other one. With 0 it holds its value, with 0.02 it climbs by 2 a second, since there are a hundred scans in one.</p><p>Always put a <b>LIMIT inside the loop</b>, not after it. Otherwise the sum climbs on unseen, and has to come all the way back first.</p>',
    '<p>Veď výstup <b>+</b> zpátky na jeho vlastní vstup: v každém cyklu vyroste o to, co přichází na druhém. S 0 svou hodnotu drží, s 0.02 stoupá o 2 za sekundu, protože cyklů je za sekundu sto.</p><p><b>LIMIT dej vždycky dovnitř smyčky</b>, ne za ni. Jinak součet potají roste dál a pak se musí celou cestu vracet.</p>',
  ),
  wiki: 'Integrator', // i18n-ignore (article name)
};
const K_BAND: KnowledgeCard = {
  title: t('A band instead of a point', 'Pásmo místo bodu'),
  html: t(
    '<p>A motor runs on a little after it is switched off. If it had to stop at exactly 8.00 V it would go back and forth for ever. So give it a <b>dead band</b>: open below target − 0.3, close above target + 0.3, and in between leave it alone.</p><p>One − and one + make the two limits from one target.</p>',
    '<p>Motor po vypnutí kousek doběhne. Kdyby se měl zastavit přesně na 8.00 V, jezdil by tam a zpátky donekonečna. Dej mu proto <b>pásmo necitlivosti</b>: otevírat pod cílem − 0.3, zavírat nad cílem + 0.3 a mezi tím ho nechat být.</p><p>Jedno − a jedno + udělají z jednoho cíle obě meze.</p>',
  ),
  wiki: 'Deadband', // i18n-ignore (article name)
};
const K_PI: KnowledgeCard = {
  title: t('The I in PID', 'I jako v PID'),
  html: t(
    '<p>A P controller stays a little short: with no error there would be no heating. The cure is a second path that <b>adds up</b> the error, scan by scan. As long as anything is missing it grows, and it stops growing only when the error is <b>exactly zero</b>. That is the <b>I</b>, the integral.</p><p>P reacts now, I takes care of the rest: add the two. Keep I small, or it swings, and put its LIMIT <b>inside the loop</b>, or it winds up while the oven is still cold.</p>',
    '<p>P regulátor vždycky kousek chybí: bez odchylky by netopil. Pomůže druhá cesta, která odchylku cyklus za cyklem <b>sčítá</b>. Dokud něco chybí, roste, a přestane, až když je odchylka <b>přesně nula</b>. To je <b>I</b>, integrál.</p><p>P reaguje hned, I dorovná zbytek: obojí sečti. I nech malé, jinak se to rozkývá, a jeho LIMIT dej <b>dovnitř smyčky</b>, jinak se nasčítá, dokud je pec ještě studená.</p>',
  ),
  wiki: 'Proportional–integral–derivative_controller',
};
const K_WAYS: KnowledgeCard = {
  title: t('Which language when?', 'Který jazyk kdy?'),
  html: t(
    '<p>All of them can do everything. <b>Ladder</b> is at home where an electrician looks for a fault at night: contacts and coils. <b>Function blocks</b> suit signals that flow: gates, timers, controllers. <b>Structured Text</b> suits sums, tables and long sequences.</p><p>Big projects mix them: a controller in FBD, a recipe in text, the interlocks in ladder. Unipi’s own <b>Mervis</b> offers FBD and ST.</p>',
    '<p>Každý z nich umí všechno. <b>Žebříček</b> je doma tam, kde elektrikář v noci hledá poruchu: kontakty a cívky. <b>Funkční bloky</b> sedí signálům, které někam tečou: hradla, časovače, regulátory. <b>Strukturovaný text</b> sedí výpočtům, tabulkám a dlouhým posloupnostem.</p><p>Velké projekty je míchají: regulátor ve FBD, receptura v textu, blokování v žebříčku. <b>Mervis</b> přímo od Unipi nabízí FBD a ST.</p>',
  ),
  wiki: 'IEC_61131-3',
};

export const FBD_CARDS = { K_FBD, K_HAND, K_GATES, K_DECODE, K_LOOP, K_NCB, K_FLIP, K_TWOFLOATS, K_EDGEB, K_READB, K_TIMEB, K_CHAIN, K_COUNTB, K_BUFFER, K_RING, K_CASCADE, K_ONEBTN, K_NUMB, K_SEL, K_CV, K_PB, K_FILTER, K_SUM, K_BAND, K_PI, K_WAYS };

/* ------------------------------------------------------------------ the levels */

const near = (a: number, z: number, by: number): boolean => Math.abs(a - z) <= by;
/** The outputs that are on, as digits: "13" = DO1 and DO3. */
const lit = (r: Rig): string => r.out.map((on, i) => (on ? i + 1 : '')).join('');

export function fbdLevels(known: PlcChallengeDef[]): PlcChallengeDef[] {
  /** A level known from another language: the same machine, the same goals. */
  const same = (id: string): Pick<PlcChallengeDef, 'plant' | 'goals'> => {
    const d = known.find((x) => x.id === id)!;
    return { plant: d.plant, goals: d.goals };
  };
  const base = { lang: 'fbd' as const, pal: [] };

  return [
    /* ---- FBA: gates and lines ---- */
    {
      ...base,
      ...same('st-first'),
      id: 'fbd-first',
      title: t('From left to right', 'Zleva doprava'),
      brief: t('One line is drawn: the light H1 (DO1) follows the button S1 (DI1). Add a second one: H2 (DO2) should be lit while the switch S2 (DI2) is at 0, and go out at I. A block that reads, a block that writes, a line between them, and a bubble that turns it over.', 'Jedna čára je nakreslená: světlo H1 (DO1) kopíruje tlačítko S1 (DI1). Přidej druhou: H2 (DO2) má svítit, dokud je přepínač S2 (DI2) v poloze 0, a v poloze I zhasnout. Blok, který čte, blok, který zapisuje, čára mezi nimi a kolečko, které to obrátí.'),
      success: t('In a ladder a contact ┤/├, in text the word NOT, here a small circle.', 'V žebříčku kontakt ┤/├, v textu slovo NOT, tady malé kolečko.'),
      intro: {
        kicker: t('A new language', 'Nový jazyk'),
        headline: t('Function Blocks', 'Funkční bloky'),
        body: t('A program as a drawing: boxes that do something, and lines that carry values between them. If you have been through Logic Gates, you can read it already. The machine and the PLC stay the same, and first you wire them, as always.', 'Program jako výkres: krabičky, které něco dělají, a čáry, které mezi nimi nosí hodnoty. Jestli máš za sebou Logická hradla, už to umíš číst. Stroj i PLC zůstávají stejné a nejdřív je zapojíš, jako vždycky.'),
        tools: [t('A sheet for blocks and lines, in the Code window', 'List na bloky a čáry v okně Kód'), t('Green lines and live numbers while it runs', 'Zelené čáry a živá čísla, když program běží')],
        knowledge: [t('Blocks, pins and lines', 'Bloky, vývody a čáry'), t('The bubble', 'Kolečko')],
      },
      knowledge: [K_FBD, K_HAND, K_WAYS],
      fbs: G1,
      start: 'b1 DI1 @40,40\nb2 =DO1 @200,40 b1',
      solve: '=DO1 DI1\n=DO2 !DI2',
    },
    {
      ...base,
      id: 'fbd-airlock',
      title: t('The airlock', 'Přechodová komora'),
      brief: t('A clean room has two doors with a small lock between them. B1 (DI1) and B2 (DI2) are 1 while their door is closed. H1 (DO1, green) is lit when both are closed, H2 (DO2, yellow) when exactly one is open, and H3 (DO3, red) when both are open.', 'Čistý prostor má dvoje dveře a mezi nimi malou komoru. B1 (DI1) a B2 (DI2) jsou 1, dokud jsou jejich dveře zavřené. H1 (DO1, zelená) svítí, když jsou zavřené oboje, H2 (DO2, žlutá), když jsou otevřené právě jedny, a H3 (DO3, červená), když jsou otevřené oboje.'),
      success: t('AND, XOR and an OR turned over. Three boxes, and every case has its light.', 'AND, XOR a obrácený OR. Tři krabičky a každý případ má své světlo.'),
      knowledge: [K_GATES, K_FBD],
      plant: panel('fbd-airlock', t('Airlock', 'Přechodová komora'), [{ sym: 'B1', name: t('outer closed', 'vnější zavřené'), kind: 'switch' }, { sym: 'B2', name: t('inner closed', 'vnitřní zavřené'), kind: 'switch' }], [{ sym: 'H1', name: t('both closed', 'oboje zavřené'), kind: 'lamp' }, { sym: 'H2', name: t('one open', 'jedny otevřené'), kind: 'lamp', tint: 'yellow' }, { sym: 'H3', name: t('both open', 'oboje otevřené'), kind: 'lamp', tint: 'red' }]),
      fbs: G2,
      goals: [
        { label: t('Both doors closed: only H1.', 'Oboje dveře zavřené: jen H1.'), met: (rig) => lit(rig().set('i1', 1).set('i2', 1).wait(50)) === '1' },
        { label: t('One open, either one: only H2.', 'Jedny otevřené, kterékoli: jen H2.'), met: (rig) => ['i1', 'i2'].every((k) => lit(rig().set(k, 1).wait(50)) === '2') },
        { label: t('Both open: only H3.', 'Oboje otevřené: jen H3.'), met: (rig) => lit(rig().wait(50)) === '3' },
      ],
      solve: 'a AND DI1 DI2\n=DO1 a\nb XOR DI1 DI2\n=DO2 b\nc OR DI1 DI2\n=DO3 !c', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'fbd-select',
      title: t('Two switches, four lights', 'Dva přepínače, čtyři světla'),
      brief: t('Two switches choose one of four silos: S1 (DI1) counts for 1, S2 (DI2) for 2. Both at 0 lights H1 (DO1), only S1 lights H2 (DO2), only S2 lights H3 (DO3), both light H4 (DO4). Always exactly one light.', 'Dva přepínače vybírají jedno ze čtyř sil: S1 (DI1) platí za 1, S2 (DI2) za 2. Oba na 0 rozsvítí H1 (DO1), jen S1 rozsvítí H2 (DO2), jen S2 rozsvítí H3 (DO3), oba H4 (DO4). Vždycky svítí právě jedno.'),
      success: t('A decoder. The memory chips in your phone pick one row out of thousands in this way.', 'Dekodér. Stejně si paměť v telefonu vybírá jeden řádek z tisíců.'),
      knowledge: [K_DECODE, K_GATES],
      plant: panel('fbd-select', t('Silo selector', 'Volba sila'), [{ sym: 'S1', name: '1', kind: 'switch' }, { sym: 'S2', name: '2', kind: 'switch' }], [1, 2, 3, 4].map((n) => ({ sym: `H${n}`, name: t(`silo ${n}`, `silo ${n}`), kind: 'lamp' as const, tint: 'yellow' as const }))),
      fbs: G2,
      goals: [
        { label: t('Both at 0: only H1. Both at I: only H4.', 'Oba na 0: jen H1. Oba na I: jen H4.'), met: (rig) => lit(rig().wait(50)) === '1' && lit(rig().set('i1', 1).set('i2', 1).wait(50)) === '4' },
        { label: t('Only S1: only H2.', 'Jen S1: jen H2.'), met: (rig) => lit(rig().set('i1', 1).wait(50)) === '2' },
        { label: t('Only S2: only H3.', 'Jen S2: jen H3.'), met: (rig) => lit(rig().set('i2', 1).wait(50)) === '3' },
      ],
      solve: 'a AND !DI1 !DI2\n=DO1 a\nb AND DI1 !DI2\n=DO2 b\nc AND !DI1 DI2\n=DO3 c\nd AND DI1 DI2\n=DO4 d', // i18n-ignore (program text)
    },
    {
      ...base,
      ...same('plc-start-stop'),
      id: 'fbd-start-stop',
      title: t('Round and round', 'Pořád dokola'),
      brief: t('The oldest circuit of all, in blocks. One press of START S1 (DI1) runs the motor K1 (DO1) until someone presses STOP S2 (DI2). STOP is a break contact: DI2 is 1 at rest and 0 when pressed. A cut wire must stop the motor too. Try it with an OR, an AND and a line that runs back.', 'Nejstarší obvod ze všech, tentokrát v blocích. Jeden stisk START S1 (DI1) rozběhne motor K1 (DO1), dokud někdo nestiskne STOP S2 (DI2). STOP je rozpínací: DI2 je v klidu 1 a po stisku 0. Přestřižený vodič musí motor zastavit taky. Zkus to s OR, AND a čárou, která vede zpátky.'),
      success: t('In the relay cabinet an auxiliary contact, in a ladder a contact of DO1, in text a variable that stays. Here you can see it: the 1 goes round in a circle.', 'V reléové rozvodnici pomocný kontakt, v žebříčku kontakt DO1, v textu proměnná, která zůstane. Tady je to vidět: jednička obíhá v kruhu.'),
      knowledge: [K_LOOP, K_NCB, K_GATES],
      fbs: G2,
      solve: 'a OR DI1 b\nb AND a DI2\n=DO1 b', // i18n-ignore (program text)
    },
    /* ---- FBA-1: flip-flops ---- */
    {
      ...base,
      ...same('plc-alarm'),
      id: 'fbd-alarm',
      title: t('Memory in a box', 'Paměť v krabičce'),
      brief: t('The pressure switch P1 (DI1) goes on when the pressure is too high, sometimes only for a blink. The alarm light H1 (DO1) must stay lit until S2 (DI2) acknowledges it. While the pressure is still too high, S2 must not put it out. Two flip-flops are on offer: which one is right here?', 'Tlakový spínač P1 (DI1) sepne, když je tlak moc vysoký, někdy jen na mžik. Světlo alarmu H1 (DO1) musí svítit, dokud ho nepotvrdí S2 (DI2). Dokud je tlak pořád moc vysoký, nesmí ho S2 zhasnout. V nabídce jsou dva klopné obvody: který se hodí sem?'),
      success: t('In the ladder the order of two rungs decided who wins. Here it is written on the box: S1.', 'V žebříčku o vítězi rozhodlo pořadí dvou příček. Tady to stojí na krabičce: S1.'),
      knowledge: [K_FLIP, K_FBD],
      fbs: G3,
      solve: 'a SR DI1 DI2\n=DO1 a',
    },
    {
      ...base,
      id: 'fbd-tank',
      title: t('Between two floats', 'Mezi dvěma plováky'),
      brief: t('Somebody keeps drawing water from this tank. The pump M1 (DO1) starts when the water has sunk below the lower float B1 (DI1) and runs until it reaches the upper one B2 (DI2). A float is 1 while the water is above it. In between the pump goes on doing what it was doing.', 'Z téhle nádrže pořád někdo bere vodu. Čerpadlo M1 (DO1) se rozběhne, když voda klesne pod dolní plovák B1 (DI1), a běží, dokud nedosáhne horního B2 (DI2). Plovák je 1, dokud je voda nad ním. Mezi nimi čerpadlo dělá dál to, co dělalo.'),
      success: t('One block and one bubble keep the whole tank.', 'Jeden blok a jedno kolečko uhlídají celou nádrž.'),
      knowledge: [K_TWOFLOATS, K_FLIP],
      plant: tank('fbd-tank'),
      fbs: G3,
      goals: [
        { label: t('Low water: the pump fills the tank up to B2, then stops.', 'Málo vody: čerpadlo naplní nádrž až k B2 a zastaví se.'), met: (rig) => { const r = rig(); return r.on(1) && r.until((x) => !x.on(1), 12000) && near(r.m.level, 0.8, 0.02); } },
        { label: t('It then stands still until the water is below B1.', 'Pak stojí, dokud voda není pod B1.'), met: (rig) => { const r = rig(); return r.until((x) => !x.on(1), 12000) && r.m.level > 0.7 && r.until((x) => x.on(1), 12000) && near(r.m.level, 0.3, 0.02); } },
        { label: t('A minute long: few starts, never dry, never over.', 'Celou minutu: málo rozběhů, nikdy sucho, nikdy přes okraj.'), met: (rig) => { const r = rig().wait(4000); return r.always((x) => x.m.level > 0.27 && !x.fault, 56000) && r.m.starts >= 2 && r.m.starts <= 7; } },
      ],
      solve: 'a RS !DI1 DI2\n=DO1 a',
    },
    /* ---- FBA-2: edges, and somebody else's sheet ---- */
    {
      ...base,
      ...same('plc-toggle'),
      id: 'fbd-toggle',
      title: t('On, off, on', 'Zapnout, vypnout, zapnout'),
      brief: t('A single button S1 (DI1) for the light H1 (DO1): the first press switches it on, the next one off, and so on. However long you hold it, one press counts once.', 'Jediné tlačítko S1 (DI1) pro světlo H1 (DO1): první stisk ho zapne, další vypne a tak dál. Ať držíš, jak dlouho chceš, jeden stisk platí jednou.'),
      success: t('Two rungs and a memory bit in the ladder, an IF in text. In blocks: an edge and an XOR.', 'V žebříčku dvě příčky a paměťový bit, v textu jeden IF. V blocích hrana a XOR.'),
      knowledge: [K_EDGEB, K_LOOP],
      fbs: G4,
      solve: 'a R_TRIG DI1\nb XOR a DO1\n=DO1 b',
    },
    {
      ...base,
      id: 'fbd-fix',
      title: t('Three small mistakes', 'Tři malé chyby'),
      brief: t('A centrifuge. START S1 (DI1) runs the motor K1 (DO1), but only with the lid closed (S3, DI3, at I). STOP S2 (DI2, NC) stops it. The lamp H2 (DO2) is lit while the motor stands: then the lid may be opened. A colleague drew this in five minutes, and nothing works. The wiring you do is right; there are three mistakes on the sheet.', 'Odstředivka. START S1 (DI1) rozběhne motor K1 (DO1), ale jen se zavřeným víkem (S3, DI3, v poloze I). STOP S2 (DI2, NC) ho zastaví. Kontrolka H2 (DO2) svítí, dokud motor stojí: tehdy se smí víko otevřít. Kolega to nakreslil za pět minut a nic nefunguje. Zapojení podle cílů je správně; na listu jsou tři chyby.'),
      success: t('A wrong gate and two missing bubbles. Going back along the line from the output finds them all.', 'Jedno špatné hradlo a dvě chybějící kolečka. Cestou po čáře od výstupu zpátky je najdeš všechny.'),
      knowledge: [K_READB, K_NCB, K_FLIP],
      plant: panel('fbd-fix', t('Centrifuge', 'Odstředivka'), [{ sym: 'S1', name: 'START', kind: 'button' }, { sym: 'S2', name: 'STOP', kind: 'button', nc: true }, { sym: 'S3', name: t('lid closed', 'víko zavřené'), kind: 'switch' }], [{ sym: 'K1', name: t('motor', 'motor'), kind: 'motor' }, { sym: 'H2', name: t('lid may open', 'víko smíš otevřít'), kind: 'lamp' }]), // i18n-ignore (START, STOP)
      fbs: G4,
      start: 'b1 DI1 @20,20\nb2 DI3 @20,80\nb3 OR @130,20 b1 b2\nb4 DI2 @130,120\nb5 RS @250,20 b3 b4\nb6 =DO1 @400,30 b5\nb7 =DO2 @400,100 b5',
      goals: [
        { label: t('Lid closed: START runs the motor, and it keeps running.', 'Víko zavřené: START motor rozběhne a ten běží dál.'), met: (rig) => { const r = rig().set('i3', 1).wait(100); return !r.on(1) && r.tap('i1').always((x) => x.on(1), 1000); } },
        { label: t('Lid open: START does nothing.', 'Víko otevřené: START nic neudělá.'), met: (rig) => !rig().tap('i1').on(1) && rig().set('i3', 1).tap('i1').on(1) },
        { label: t('STOP stops it, and it stays off.', 'STOP ho zastaví a zůstane stát.'), met: (rig) => { const r = rig().set('i3', 1).tap('i1'); return r.on(1) && !r.tap('i2').on(1) && r.always((x) => !x.on(1), 500); } },
        { label: t('H2 is lit exactly while the motor stands.', 'H2 svítí přesně, dokud motor stojí.'), met: (rig) => { const r = rig().set('i3', 1).wait(50); return r.on(2) && !r.tap('i1').on(2) && r.on(1) && r.tap('i2').on(2); } },
      ],
      solve: 'a AND DI1 DI3\nb RS a !DI2\n=DO1 b\n=DO2 !b', // i18n-ignore (program text)
    },
    /* ---- FBB: time and counting ---- */
    {
      ...base,
      ...same('plc-start-warning'),
      id: 'fbd-warning',
      title: t('Three seconds of horn', 'Tři sekundy houkání'),
      brief: t('The conveyor K1 (DO1) must not start without a warning. Switch S1 (DI1) to I: the horn H2 (DO2) sounds at once, and after 3 seconds it falls silent and the conveyor starts. S1 at 0 stops everything at once.', 'Dopravník K1 (DO1) se nesmí rozjet bez varování. Přepni S1 (DI1) do I: hned se rozezní houkačka H2 (DO2), po 3 sekundách ztichne a dopravník se rozjede. S1 v poloze 0 hned všechno zastaví.'),
      success: t('One TON, and an AND with a bubble for the time before it.', 'Jeden TON a na dobu před ním AND s kolečkem.'),
      intro: {
        kicker: t('Function Blocks 2 · Time and counting', 'Funkční bloky 2 · Čas a počítání'),
        headline: t('Blocks with a clock inside', 'Bloky s hodinami uvnitř'),
        body: t('This is what the language is best at. A timer is a box with a time in it, a counter a box with a number in it, and what happens after what is simply the order from left to right.', 'Tohle umí tenhle jazyk nejlíp. Časovač je krabička, ve které je čas, čítač krabička, ve které je číslo, a co se děje po čem, je prostě pořadí zleva doprava.'),
        tools: [t('Timers TON, TOF and TP', 'Časovače TON, TOF a TP'), t('Counters CTU and CTUD, a few levels on', 'Čítače CTU a CTUD, o pár úrovní dál')],
        knowledge: [t('Timers in a row, and in a ring', 'Časovače za sebou i v kruhu'), t('Counting up and down', 'Počítání nahoru i dolů')],
      },
      knowledge: [K_TIMEB, K_GATES],
      fbs: T1,
      solve: 'a TON:3000 DI1\n=DO1 a\nb AND DI1 !a\n=DO2 b', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'fbd-run-on',
      title: t('The bathroom fan', 'Ventilátor v koupelně'),
      brief: t('S1 (DI1) switches the light H1 (DO1). The fan M2 (DO2) should not start for someone who only fetches a towel: it starts when the light has been on for 3 seconds. Once running it runs on for 5 seconds after the light goes out.', 'S1 (DI1) spíná světlo H1 (DO1). Ventilátor M2 (DO2) se nemá rozbíhat kvůli někomu, kdo si jde jen pro ručník: rozběhne se, až světlo svítí 3 sekundy. Když už běží, běží po zhasnutí ještě 5 sekund.'),
      success: t('TON into TOF: late on, late off. The real ones in the wall do just this.', 'TON do TOF: později zapnout, později vypnout. Ty skutečné ve zdi dělají přesně tohle.'),
      knowledge: [K_CHAIN, K_TIMEB],
      plant: panel('fbd-run-on', t('Bathroom', 'Koupelna'), [{ sym: 'S1', name: t('light', 'světlo'), kind: 'switch' }], [{ sym: 'H1', name: t('light', 'světlo'), kind: 'lamp', tint: 'yellow' }, { sym: 'M2', name: t('fan', 'ventilátor'), kind: 'fan' }]),
      fbs: T2,
      goals: [
        { label: t('The light follows S1 at once.', 'Světlo poslouchá S1 okamžitě.'), met: (rig) => { const r = rig(); return !r.on(1) && r.set('i1', 1).wait(50).on(1) && !r.set('i1', 0).wait(50).on(1); } },
        { label: t('Light for only 2 s: the fan never starts.', 'Světlo jen na 2 s: ventilátor se vůbec nerozběhne.'), met: (rig) => { const r = rig().set('i1', 1); return r.always((x) => !x.on(2), 2000) && r.set('i1', 0).always((x) => !x.on(2), 6000) && r.set('i1', 1).wait(3300).on(2); } },
        { label: t('Light for longer: the fan starts after 3 s.', 'Světlo déle: ventilátor se rozběhne po 3 s.'), met: (rig) => { const r = rig().set('i1', 1); return r.always((x) => !x.on(2), 2800) && r.wait(400).on(2) && r.always((x) => x.on(2), 3000); } },
        { label: t('It runs on for 5 s after the light, then stops.', 'Po zhasnutí běží ještě 5 s a pak se zastaví.'), met: (rig) => { const r = rig().set('i1', 1).wait(4000).set('i1', 0); return r.always((x) => x.on(2), 4700) && !r.wait(500).on(2) && r.always((x) => !x.on(2), 2000); } },
      ],
      solve: '=DO1 DI1\na TON:3000 DI1\nb TOF:5000 a\n=DO2 b',
    },
    {
      ...base,
      ...same('st-pulse'),
      id: 'fbd-pulse',
      title: t('One dose of glue', 'Jedna dávka lepidla'),
      brief: t('A press of S1 (DI1) opens the glue valve Y1 (DO1) for exactly 2 seconds, whether you tap it or lean on it. The exhaust fan M2 (DO2) runs along and for 3 seconds longer.', 'Stisk S1 (DI1) otevře ventil lepidla Y1 (DO1) přesně na 2 sekundy, ať na něj jen klepneš, nebo se o něj opřeš. Odsávání M2 (DO2) běží s ním a ještě 3 sekundy potom.'),
      success: t('Six lines of text, or two boxes in a row.', 'Šest řádků textu, nebo dvě krabičky za sebou.'),
      knowledge: [K_TIMEB, K_CHAIN],
      fbs: T3,
      solve: 'a TP:2000 DI1\n=DO1 a\nb TOF:3000 a\n=DO2 b',
    },
    {
      ...base,
      ...same('plc-boxes'),
      id: 'fbd-boxes',
      title: t('Five parts, one box', 'Pět dílů, jedna krabice'),
      brief: t('START S1 (DI1) runs the belt M1 (DO1), STOP S2 (DI2, NC) stops it. Every part that falls into the box passes the light barrier B1 (DI3). With the fifth the belt stops by itself and H1 (DO2) says BOX FULL. NEW BOX S4 (DI4) clears the count; START then goes on.', 'START S1 (DI1) rozjede pás M1 (DO1), STOP S2 (DI2, NC) ho zastaví. Každý díl, který padá do krabice, projde světelnou závorou B1 (DI3). S pátým se pás sám zastaví a H1 (DO2) hlásí PLNÁ KRABICE. NOVÁ KRABICE S4 (DI4) vynuluje počet; START pak pokračuje.'),
      success: t('A counter and a flip-flop, and on the sheet you can see how they talk to each other.', 'Čítač a klopný obvod, a na listu je vidět, jak spolu mluví.'),
      knowledge: [K_COUNTB, K_FLIP, K_NCB],
      fbs: C1,
      solve: 'c CTU:5 DI3 DI4\n=DO2 c\no OR !DI2 c\nr RS DI1 o\n=DO1 r',
    },
    {
      ...base,
      id: 'fbd-buffer',
      title: t('Not too full, not empty', 'Ani plno, ani prázdno'),
      brief: t('Between two machines there is a table for 5 parts. The first machine K1 (DO1) puts parts on it, B1 (DI1) sees each one. The second K2 (DO2) takes them off, seen by B2 (DI2). K1 may run while there is room, K2 while there is something to take. S3 (DI3) clears the count after cleaning.', 'Mezi dvěma stroji je stůl na 5 dílů. První stroj K1 (DO1) na něj díly odkládá, každý vidí B1 (DI1). Druhý K2 (DO2) je odebírá, to vidí B2 (DI2). K1 smí běžet, dokud je místo, K2, dokud je co brát. S3 (DI3) po úklidu vynuluje počet.'),
      success: t('One counter runs two machines. Whole factories are chains of this.', 'Jeden čítač řídí dva stroje. Z takových článků se skládají celé továrny.'),
      knowledge: [K_BUFFER, K_COUNTB],
      plant: panel('fbd-buffer', t('Table for 5 parts', 'Stůl na 5 dílů'), [{ sym: 'B1', name: t('part put on', 'díl přibyl'), kind: 'button', tint: 'white' }, { sym: 'B2', name: t('part taken', 'díl ubyl'), kind: 'button', tint: 'white' }, { sym: 'S3', name: t('cleared', 'uklizeno'), kind: 'button', tint: 'blue' }], [{ sym: 'K1', name: t('first machine', 'první stroj'), kind: 'motor' }, { sym: 'K2', name: t('second machine', 'druhý stroj'), kind: 'motor' }]),
      fbs: C2,
      goals: [
        { label: t('Empty table: K1 runs, K2 waits.', 'Prázdný stůl: K1 běží, K2 čeká.'), met: (rig) => lit(rig().wait(50)) === '1' },
        { label: t('One to four parts: both run.', 'Jeden až čtyři díly: běží oba.'), met: (rig) => { const r = rig(); for (let i = 0; i < 4; i++) if (lit(r.tap('i1')) !== '12') return false; return true; } },
        { label: t('Five: K1 waits until one is taken.', 'Pět: K1 čeká, dokud jeden neubyde.'), met: (rig) => { const r = rig(); for (let i = 0; i < 5; i++) r.tap('i1'); return lit(r) === '2' && lit(r.tap('i2')) === '12'; } },
        { label: t('The last one taken: K2 waits. S3 clears the count.', 'Odebraný poslední: K2 čeká. S3 počet vynuluje.'), met: (rig) => { const r = rig().tap('i1').tap('i1').tap('i2'); if (lit(r) !== '12' || lit(r.tap('i2')) !== '1') return false; for (let i = 0; i < 5; i++) r.tap('i1'); return lit(r) === '2' && lit(r.tap('i3')) === '1'; } },
      ],
      solve: 'c CTUD:5 DI1 DI2 DI3\n=DO1 !c\n=DO2 !c.QD',
    },
    /* ---- FBB-1: timers that work together ---- */
    {
      ...base,
      ...same('plc-blink'),
      id: 'fbd-blink',
      title: t('A ring of two', 'Kruh ze dvou'),
      brief: t('While S1 (DI1) is at I, the beacon H1 (DO1) blinks: half a second on, half a second off. At 0 it is dark. Two timers, and a line that runs back.', 'Dokud je S1 (DI1) v poloze I, bliká maják H1 (DO1): půl sekundy svítí, půl sekundy ne. V poloze 0 nesvítí. Dva časovače a čára, která vede zpátky.'),
      success: t('In the ladder you had to imagine how the two timers chase each other. Here you see the ring.', 'V žebříčku je potřeba si představit, jak se dva časovače honí. Tady ten kruh vidíš.'),
      knowledge: [K_RING, K_LOOP, K_TIMEB],
      fbs: T3,
      solve: 'a AND DI1 !d\nc TON:500 a\nd TON:500 c\n=DO1 c', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'fbd-belts',
      title: t('Last belt first', 'Poslední pás první'),
      brief: t('Three belts carry gravel: K3 (DO3) feeds K2 (DO2), K2 feeds K1 (DO1), K1 fills the lorry. S1 (DI1) at I: K1 starts at once, K2 after 2 seconds, K3 after 4. At 0 the other way round: K3 stops at once, K2 after 2 seconds, K1 after 4, so that no gravel is left lying.', 'Tři pásy vozí štěrk: K3 (DO3) sype na K2 (DO2), K2 na K1 (DO1) a K1 do náklaďáku. S1 (DI1) v poloze I: K1 se rozjede hned, K2 po 2 sekundách, K3 po 4. V poloze 0 obráceně: K3 stojí hned, K2 po 2 sekundách, K1 po 4, aby nikde nezůstal ležet štěrk.'),
      success: t('Three rows, one per belt, and the sheet reads like the timetable it is.', 'Tři řady, pro každý pás jedna, a list se čte jako jízdní řád.'),
      knowledge: [K_CASCADE, K_CHAIN, K_TIMEB],
      plant: panel('fbd-belts', t('Gravel belts', 'Pásy na štěrk'), [{ sym: 'S1', name: t('belts', 'pásy'), kind: 'switch' }], [{ sym: 'K1', name: t('to the lorry', 'do náklaďáku'), kind: 'motor' }, { sym: 'K2', name: t('middle', 'prostřední'), kind: 'motor' }, { sym: 'K3', name: t('from the pit', 'z jámy'), kind: 'motor' }]),
      fbs: T3,
      goals: [
        { label: t('S1 to I: K1 at once, K2 after 2 s, K3 after 4 s.', 'S1 do I: K1 hned, K2 po 2 s, K3 po 4 s.'), met: (rig) => { const r = rig().set('i1', 1).wait(50); return lit(r) === '1' && r.always((x) => lit(x) === '1', 1750) && lit(r.wait(400)) === '12' && r.always((x) => lit(x) === '12', 1600) && lit(r.wait(400)) === '123'; } },
        { label: t('S1 to 0: K3 at once, K2 after 2 s, K1 after 4 s.', 'S1 do 0: K3 hned, K2 po 2 s, K1 po 4 s.'), met: (rig) => { const r = rig().set('i1', 1).wait(5000).set('i1', 0).wait(50); return lit(r) === '12' && r.always((x) => lit(x) === '12', 1750) && lit(r.wait(400)) === '1' && r.always((x) => lit(x) === '1', 1600) && lit(r.wait(400)) === '' && r.always((x) => lit(x) === '', 2000); } },
        { label: t('Never does a belt run while the one it feeds stands.', 'Nikdy neběží pás, když stojí ten, na který sype.'), met: (rig) => [500, 1500, 2500, 3500, 6000].every((ms) => { const r = rig().set('i1', 1); const ok = (x: Rig): boolean => ['', '1', '12', '123'].includes(lit(x)); return r.wait(20).on(1) && r.always(ok, ms) && r.set('i1', 0).always(ok, 5000) && lit(r) === ''; }) },
      ],
      solve: 'a TOF:4000 DI1\n=DO1 a\nb TON:2000 DI1\nc TOF:2000 b\n=DO2 c\nd TON:4000 DI1\n=DO3 d',
    },
    /* ---- FBB-2: counting time and presses ---- */
    {
      ...base,
      ...same('plc-service'),
      id: 'fbd-service',
      title: t('When is the service due?', 'Kdy je čas na servis?'),
      brief: t('S1 (DI1) runs the compressor K1 (DO1). After 10 seconds of running, all together and with any breaks in between, H2 (DO2) asks for service. (In a real one it would be 500 hours.) Time standing still does not count. The mechanic’s S3 (DI2) sets it back to zero.', 'S1 (DI1) zapíná kompresor K1 (DO1). Po 10 sekundách chodu, dohromady a s jakýmikoli přestávkami, si H2 (DO2) řekne o servis. (Ve skutečnosti by to bylo 500 hodin.) Čas, kdy stojí, se nepočítá. Technik ho tlačítkem S3 (DI2) vynuluje.'),
      success: t('A ring that ticks, and a counter that listens: the same idea as in the ladder, drawn.', 'Kruh, který tiká, a čítač, který poslouchá: stejný nápad jako v žebříčku, jen nakreslený.'),
      knowledge: [K_RING, K_COUNTB, K_LOOP],
      fbs: C2,
      solve: '=DO1 DI1\na AND DI1 !b\nb TON:1000 a\nc CTU:10 b DI2\n=DO2 c', // i18n-ignore (program text)
    },
    {
      ...base,
      id: 'fbd-one-button',
      title: t('Tap to count, hold to clear', 'Klepni a počítej, podrž a vynuluj'),
      brief: t('A hand counter with one button S1 (DI1). Every press counts. From the fifth on H1 (DO1) is lit. Holding the button for 2 seconds clears the count, and H2 (DO2) lights as long as you go on holding, so you know it worked.', 'Ruční počítadlo s jedním tlačítkem S1 (DI1). Každý stisk se počítá. Od pátého svítí H1 (DO1). Když tlačítko podržíš 2 sekundy, počet se vynuluje, a dokud držíš dál, svítí H2 (DO2), ať víš, že se to povedlo.'),
      success: t('One button, two blocks that listen to it, two meanings.', 'Jedno tlačítko, dva bloky, které ho poslouchají, dva významy.'),
      knowledge: [K_ONEBTN, K_COUNTB],
      plant: panel('fbd-one-button', t('Hand counter', 'Ruční počítadlo'), [{ sym: 'S1', name: t('count', 'počítat'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('five or more', 'pět a víc'), kind: 'lamp' }, { sym: 'H2', name: t('cleared', 'vynulováno'), kind: 'lamp', tint: 'blue' }]),
      fbs: C2,
      goals: [
        { label: t('Four presses: dark. The fifth lights H1, and it stays lit.', 'Čtyři stisky: nic. Pátý rozsvítí H1 a ta svítí dál.'), met: (rig) => { const r = rig(); for (let i = 0; i < 4; i++) if (r.tap('i1').on(1)) return false; return r.tap('i1').on(1) && r.tap('i1').always((x) => x.on(1), 1000); } },
        { label: t('Held for 2 s: H2 lights until you let go, H1 goes out.', 'Podržení 2 s: H2 svítí, dokud nepustíš, H1 zhasne.'), met: (rig) => { const r = rig(); for (let i = 0; i < 6; i++) r.tap('i1'); r.set('i1', 1).wait(50); return r.on(1) && r.always((x) => x.on(1) && !x.on(2), 1700) && lit(r.wait(400)) === '2' && r.always((x) => lit(x) === '2', 1500) && lit(r.set('i1', 0).wait(50)) === ''; } },
        { label: t('After that it takes five presses again.', 'Potom je zase potřeba pět stisků.'), met: (rig) => { const r = rig(); for (let i = 0; i < 3; i++) r.tap('i1'); r.tap('i1', 2500); for (let i = 0; i < 4; i++) if (r.tap('i1').on(1)) return false; return r.tap('i1').on(1); } },
      ],
      solve: 'a TON:2000 DI1\n=DO2 a\nc CTU:5 DI1 a\n=DO1 c',
    },
    /* ---- FBC: numbers and volts ---- */
    {
      ...base,
      ...same('st-level'),
      id: 'fbd-level',
      title: t('Volts and gates', 'Volty a hradla'),
      brief: t('The tank with the level sensor: B1 (AI1) gives 0 V when it is empty and 10 V when it is full. Start the pump M1 (DO1) below 30 % and stop it above 80 %. The red light H2 (DO2) is lit below 15 %. Compare the volts with numbers, then go on as with two floats.', 'Nádrž se snímačem hladiny: B1 (AI1) dává 0 V, když je prázdná, a 10 V, když je plná. Čerpadlo M1 (DO1) zapni pod 30 % a vypni nad 80 %. Červené světlo H2 (DO2) svítí pod 15 %. Porovnej volty s čísly a dál už jako se dvěma plováky.'),
      success: t('Two comparisons stand in for the two floats, and to move them you type a number.', 'Dvě porovnání zastoupila dva plováky, a když je chceš posunout, napíšeš číslo.'),
      intro: {
        kicker: t('Function Blocks 3 · Numbers', 'Funkční bloky 3 · Čísla'),
        headline: t('Lines that carry numbers', 'Čáry, které nesou čísla'),
        body: t('Until now a line was green or it was not. From here on some of them carry volts: they are compared, added, limited, and led back to where they came from. This is how control engineers draw, and why they like this language.', 'Zatím čára byla zelená, nebo nebyla. Odteď některé nesou volty: porovnávají se, sčítají, omezují a vedou zpátky tam, odkud přišly. Takhle kreslí regulační technika, a proto má tenhle jazyk ráda.'),
        tools: [t('AI1, AO1 and blocks for numbers', 'AI1, AO1 a bloky pro čísla'), t('Comparing, choosing, limiting, sums', 'Porovnání, výběr, omezení, výpočty')],
        knowledge: [t('From volts back to yes and no', 'Od voltů zpátky k ano a ne'), t('A controller as a drawing', 'Regulátor jako výkres')],
      },
      knowledge: [K_NUMB, K_TWOFLOATS, K_FLIP],
      fbs: N1,
      solve: 'a LT AI1 #3\nb GT AI1 #8\nc RS a b\n=DO1 c\nd LT AI1 #1.5\n=DO2 d',
    },
    {
      ...base,
      id: 'fbd-night',
      title: t('Quiet at night', 'V noci potichu'),
      brief: t('The fan M1 (AO1) follows the knob R1 (AI1), but never below 2 V, where it would stall. By day, S1 (DI1) at 0, it may go up to 10 V. At night, S1 at I, never above 4 V, so the neighbours can sleep.', 'Ventilátor M1 (AO1) poslouchá potenciometr R1 (AI1), ale nikdy pod 2 V, tam by se zastavil. Ve dne, S1 (DI1) v poloze 0, smí až na 10 V. V noci, S1 v poloze I, nikdy přes 4 V, aby sousedi spali.'),
      success: t('The limit itself came through a switch. Whatever has a pin can be controlled.', 'Samotná mez přišla přes přepínač. Co má vývod, to se dá řídit.'),
      knowledge: [K_SEL, K_NUMB],
      plant: panel('fbd-night', t('Fan', 'Ventilátor'), [{ sym: 'S1', name: t('night', 'noc'), kind: 'switch' }], [], { knob: { sym: 'R1', name: t('knob', 'potenciometr') }, out: { sym: 'M1', name: t('fan', 'ventilátor'), kind: 'fan' } }),
      fbs: N2,
      goals: [
        { label: t('Day: it follows the knob from 2 V to 10 V.', 'Den: poslouchá potenciometr od 2 V do 10 V.'), met: (rig) => { const r = rig(); return [2, 4, 7, 10].every((v) => near(r.set('pot', v).wait(50).ao, v, 0.02)); } },
        { label: t('Night: it follows up to 4 V and no further.', 'Noc: poslouchá do 4 V a dál ne.'), met: (rig) => { const r = rig().set('i1', 1); return [[2, 2], [3, 3], [4, 4], [6, 4], [10, 4]].every(([v, w]) => near(r.set('pot', v).wait(50).ao, w, 0.02)); } },
        { label: t('Never below 2 V, day or night.', 'Nikdy pod 2 V, ve dne ani v noci.'), met: (rig) => [0, 1].every((n) => { const r = rig().set('i1', n); return [0, 1].every((v) => near(r.set('pot', v).wait(50).ao, 2, 0.02)); }) },
      ],
      solve: 'a SEL DI1 #10 #4\nb LIMIT #2 AI1 a\n=AO1 b',
    },
    {
      ...base,
      id: 'fbd-places',
      title: t('How many are free?', 'Kolik je volných?'),
      brief: t('A changing room with 10 lockers. S1 (DI1) sends a pulse when somebody takes one, S2 (DI2) when somebody gives it back. The meter P1 (AO1) shows the free lockers, 1 V for each: 10 V when nobody is there. H1 (DO1) is lit when none is left.', 'Šatna s 10 skříňkami. S1 (DI1) pošle impulz, když si někdo skříňku vezme, S2 (DI2), když ji vrátí. Ukazatel P1 (AO1) ukazuje volné skříňky, za každou 1 V: 10 V, když tam nikdo není. H1 (DO1) svítí, když nezbyla žádná.'),
      success: t('A count became a voltage, and the voltage became a needle.', 'Z počtu je napětí a z napětí ručička.'),
      knowledge: [K_CV, K_COUNTB, K_NUMB],
      plant: panel('fbd-places', t('Changing room', 'Šatna'), [{ sym: 'S1', name: t('taken', 'obsazená'), kind: 'button', tint: 'white' }, { sym: 'S2', name: t('given back', 'vrácená'), kind: 'button', tint: 'white' }], [{ sym: 'H1', name: t('none left', 'žádná nezbyla'), kind: 'lamp', tint: 'red' }], { out: { sym: 'P1', name: t('free', 'volné'), kind: 'gauge' } }),
      fbs: N3,
      goals: [
        { label: t('Nobody there: 10 V. Each one taken: 1 V less.', 'Nikdo tam není: 10 V. Každá obsazená: o 1 V míň.'), met: (rig) => { const r = rig().wait(50); if (!near(r.ao, 10, 0.02)) return false; for (let i = 1; i <= 5; i++) if (!near(r.tap('i1').ao, 10 - i, 0.02)) return false; return true; } },
        { label: t('One given back: 1 V more.', 'Jedna vrácená: o 1 V víc.'), met: (rig) => near(rig().tap('i1').tap('i1').tap('i1').tap('i2').ao, 8, 0.02) },
        { label: t('All ten taken: 0 V and H1. One back: H1 goes out.', 'Všech deset obsazených: 0 V a H1. Jedna zpátky: H1 zhasne.'), met: (rig) => { const r = rig(); for (let i = 0; i < 10; i++) { if (r.on(1)) return false; r.tap('i1'); } return r.on(1) && near(r.ao, 0, 0.02) && !r.tap('i2').on(1) && near(r.ao, 1, 0.02); } },
      ],
      solve: 'a CTUD:10 DI1 DI2 -\n=DO1 a\nb SUB #10 a.CV\n=AO1 b',
    },
    {
      ...base,
      ...same('st-oven'),
      id: 'fbd-oven',
      title: t('The controller, drawn', 'Regulátor jako výkres'),
      brief: t('With S1 (DI1) at I the oven should hold 50 °C. B1 (AI1) gives 0–10 V for 0–100 °C, so 50 °C is 5 V. AO1 sets the heater’s power, 0–10 V. Take the difference, multiply it, keep it within bounds: hard when it is cold, gently when it is nearly there. S1 at 0: no heating.', 'Se S1 (DI1) v poloze I má pec držet 50 °C. B1 (AI1) dává 0–10 V pro 0–100 °C, takže 50 °C je 5 V. AO1 nastavuje výkon topení, 0–10 V. Vezmi rozdíl, vynásob ho a udrž v mezích: když je studená, topí naplno, u cíle zlehka. S1 v poloze 0: netopí.'),
      success: t('One line of text did the same. But this one you can follow with your finger while it heats.', 'Jeden řádek textu dělal totéž. Tohle ale můžeš sledovat prstem, zatímco topí.'),
      knowledge: [K_PB, K_SEL, K_NUMB],
      fbs: N3,
      solve: 'a SUB #5 AI1\nb MUL a #20\nc LIMIT #0 b #10\nd SEL DI1 #0 c\n=AO1 d',
    },
    /* ---- FBC-1: loops that carry numbers ---- */
    {
      ...base,
      ...same('st-waves'),
      id: 'fbd-waves',
      title: t('Calm without a list', 'Klid bez seznamu'),
      brief: t('The water in this tank is rough: a wave passes the sensor B1 (AI1) every 400 ms, and the meter P1 (AO1) in the control room trembles with it. Make it show the true level. There are no arrays here, but there is a line that runs back.', 'Hladina v téhle nádrži je rozvlněná: každých 400 ms projde kolem snímače B1 (AI1) vlna a ukazatel P1 (AO1) ve velínu se třese s ní. Ať ukazuje skutečnou hladinu. Pole tady nejsou, zato je tu čára, která vede zpátky.'),
      success: t('Three blocks and a ring in place of an array of forty and a loop. Both are right, and this one is what most PLCs use.', 'Tři bloky a kruh místo pole o čtyřiceti hodnotách a smyčky. Správně je obojí a tohle používá většina PLC.'),
      knowledge: [K_FILTER, K_SUM, K_LOOP],
      fbs: N3,
      solve: 'a SUB AI1 c\nb MUL a #0.02\nc ADD c b\n=AO1 c',
    },
    {
      ...base,
      id: 'fbd-dimmer',
      title: t('Hold to brighten', 'Podrž a přidej'),
      brief: t('Two buttons for the stage light P1 (AO1). While S1 (DI1) is held it gets brighter by 2 V a second, while S2 (DI2) is held darker by 2 V a second. Let go and it stays where it is. Never below 0 V, never above 10 V.', 'Dvě tlačítka pro jevištní světlo P1 (AO1). Dokud držíš S1 (DI1), přidává 2 V za sekundu, dokud držíš S2 (DI2), 2 V za sekundu ubírá. Pustíš a zůstane tam, kde je. Nikdy pod 0 V, nikdy přes 10 V.'),
      success: t('A sum that feeds itself is a memory for numbers. The volume buttons on a phone are the same thing.', 'Součet, který krmí sám sebe, je paměť na čísla. Tlačítka hlasitosti na telefonu jsou totéž.'),
      knowledge: [K_SUM, K_SEL, K_LOOP],
      plant: panel('fbd-dimmer', t('Stage light', 'Jevištní světlo'), [{ sym: 'S1', name: t('brighter', 'přidat'), kind: 'button', tint: 'yellow' }, { sym: 'S2', name: t('darker', 'ubrat'), kind: 'button', tint: 'black' }], [], { out: { sym: 'P1', name: t('light', 'světlo'), kind: 'gauge' } }),
      fbs: N3,
      goals: [
        { label: t('S1 held for 2 s: 4 V, and it stays there.', 'S1 na 2 s: 4 V a zůstane tam.'), met: (rig) => { const r = rig(); if (r.ao > 0) return false; r.set('i1', 1).wait(2000).set('i1', 0).wait(50); const v = r.ao; return near(v, 4, 0.15) && r.always((x) => near(x.ao, v, 0.01), 3000); } },
        { label: t('S2 held for 1 s: 2 V less.', 'S2 na 1 s: o 2 V míň.'), met: (rig) => { const r = rig().set('i1', 1).wait(3000).set('i1', 0).wait(50); return near(r.ao, 6, 0.2) && near(r.set('i2', 1).wait(1000).set('i2', 0).wait(50).ao, 4, 0.2); } },
        { label: t('At the end it stops, and comes back at once: no waiting at 0 or 10 V.', 'Na konci se zastaví a hned jde zpátky: žádné čekání na 0 ani na 10 V.'), met: (rig) => { const r = rig().set('i1', 1).wait(8000); if (!near(r.ao, 10, 0.01)) return false; r.set('i1', 0).set('i2', 1).wait(1000); if (!near(r.ao, 8, 0.15)) return false; r.wait(7000); return near(r.ao, 0, 0.01) && near(r.set('i2', 0).set('i1', 1).wait(1000).ao, 2, 0.15); } },
      ],
      solve: 'u SEL DI1 #0 #0.02\nd SEL DI2 #0 #0.02\na ADD c u\nb SUB a d\nc LIMIT #0 b #10\n=AO1 c',
    },
    /* ---- FBC-2: closing the loop ---- */
    {
      ...base,
      ...same('st-valve'),
      id: 'fbd-valve',
      title: t('Open, close, leave it', 'Otevřít, zavřít, nechat být'),
      brief: t('The valve has a motor: K1 (DO1) opens it, K2 (DO2) closes it, and B1 (AI1) says where it is. S1 (DI1) at 0 means 2 V, at I it means 8 V. Drive it there and stop within 0.5 V. The motor runs on a little, and it must not go back and forth.', 'Ventil má motor: K1 (DO1) ho otevírá, K2 (DO2) zavírá a B1 (AI1) říká, kde je. S1 (DI1) v poloze 0 znamená 2 V, v poloze I 8 V. Dojeď tam a zastav s přesností 0.5 V. Motor kousek doběhne a nesmí jezdit tam a zpátky.'),
      success: t('In text it was ABS. Here two limits around one target do it, and both ways are in use.', 'V textu to byl ABS. Tady to udělaly dvě meze kolem jednoho cíle a používá se obojí.'),
      knowledge: [K_BAND, K_SEL, K_NUMB],
      fbs: N3,
      solve: 'a SEL DI1 #2 #8\nb SUB a #0.3\nc LT AI1 b\n=DO1 c\nd ADD a #0.3\ne GT AI1 d\n=DO2 e',
    },
    {
      ...base,
      id: 'fbd-exact',
      title: t('Fifty means fifty', 'Padesát je padesát'),
      brief: t('Your P controller stops a few degrees short. This time the oven should come to 50 °C within 1 °C and stay there, with S1 (DI1) at I. B1 (AI1) gives 0–10 V for 0–100 °C, AO1 is the heater. Add a second path that sums up the error. On the way it must not get hotter than 58 °C, and with the door open it should find its way back.', 'Tvůj P regulátor se zastaví pár stupňů před cílem. Tentokrát má pec se S1 (DI1) v poloze I dojít na 50 °C s přesností 1 °C a zůstat tam. B1 (AI1) dává 0–10 V pro 0–100 °C, AO1 je topení. Přidej druhou cestu, která odchylku sčítá. Cestou nesmí být víc než 58 °C a s otevřenými dvířky si má cestu zpátky najít.'),
      success: t('A PI controller, from eight blocks. Libraries sell it as one box called PID; you know what is inside.', 'PI regulátor z osmi bloků. V knihovnách je to jedna krabička jménem PID; ty víš, co je uvnitř.'),
      knowledge: [K_PI, K_PB, K_SUM],
      plant: oven('fbd-exact'),
      fbs: N3,
      goals: [
        { label: t('After 40 s it holds 49–51 °C.', 'Po 40 s drží 49–51 °C.'), met: (rig) => rig().set('s1', 1).wait(40000).always((x) => near(x.m.temp, 50, 1), 20000) },
        { label: t('On the way never above 58 °C.', 'Cestou nikdy přes 58 °C.'), met: (rig) => { const r = rig().set('s1', 1).wait(60000); return r.m.top > 45 && r.m.top <= 58; } },
        { label: t('Door opened: within 40 s it is back at 49–51 °C.', 'Otevřená dvířka: do 40 s je zpátky na 49–51 °C.'), met: (rig) => rig().set('s1', 1).wait(45000).set('door', 1).wait(40000).always((x) => near(x.m.temp, 50, 1), 10000) },
        { label: t('S1 at 0: no heating.', 'S1 v poloze 0: netopí.'), met: (rig) => { const r = rig(); return r.ao === 0 && r.set('s1', 1).wait(100).ao > 1 && r.set('s1', 0).wait(50).ao === 0; } },
      ],
      solve: 'a SUB #5 AI1\np MUL a #15\nk MUL a #0.02\nb ADD i k\ni LIMIT #0 b #10\ns ADD p i\nl LIMIT #0 s #10\no SEL DI1 #0 l\n=AO1 o',
    },
  ];
}
