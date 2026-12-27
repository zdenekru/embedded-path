/**
 * The levels of the Microcontroller hex (MCU). Each goes the same way: power from the battery on the
 * breadboard's rails, the USB-C cable, then the program. This file may not import anything but types
 * from challenge/challenges.ts, which imports it.
 */

import type { ChallengeDef, KnowledgeCard } from '../challenge/challenges';
import type { Battery, Part } from '../circuit/types';
import { t } from '../i18n';
import { POWER, WHOLE, buttonsOf, fromVin, inputs, ledsOn, litLeds, log, mcuHint, outputs, pinLit, pinOf, pressed, repeats, spans } from './checks';
import { UNO_SPEC } from './uno';
import { BLINK } from './words';

const NINE: Battery = { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' };
/** The board's power already wired, as the player has done it twice. */
const POWERED: Part[] = [
  { id: 'w1', kind: 'wire', label: 'W1', legs: ['bp5', 'u:VIN'], color: '#C9281C' },
  { id: 'w2', kind: 'wire', label: 'W2', legs: ['bn5', 'u:GND2'], color: '#1F1F1F' },
];
const L = 'D13';

/* ---------------------------------------------------------------- knowledge */

const MCU_CARD: KnowledgeCard = {
  title: t('Microcontroller', 'Mikrokontrolér'), wiki: 'Microcontroller',  // i18n-ignore (Wikipedia article)
  html: t('<p>A whole small computer in one chip: a processor, memory and <b>pins</b> it can set to 0 V or 5 V and read. What the pins do is not wired, it is <b>written</b>.</p><p>The board around the chip gives it steady power, a USB socket and sockets for wires. This one is an <b>UNO R4 WiFi</b>.</p>', '<p>Celý malý počítač v jednom čipu: procesor, paměť a <b>piny</b>, na které umí dát 0 V nebo 5 V a číst je. Co piny dělají, není zadrátované, je to <b>napsané</b>.</p><p>Deska kolem čipu mu dává stálé napájení, konektor USB a zdířky na dráty. Tahle je <b>UNO R4 WiFi</b>.</p>'),
};
const VIN_CARD: KnowledgeCard = {
  title: t('Where the power goes in', 'Kudy dovnitř s napájením'), wiki: 'Buck_converter',
  html: t('<p><b>VIN</b> takes 6 to 24 V: a converter on the board makes a steady 5 V of it. Its other end is any <b>GND</b>.</p><p>The sockets <b>5V</b> and <b>3.3V</b> come after the converter: they are there to feed your parts. Put 9 V on them and the board is gone.</p><p>The <b>USB-C</b> cable feeds the board too. Without it, VIN has to do.</p>', '<p><b>VIN</b> snese 6 až 24 V: měnič na desce z nich udělá stálých 5 V. Druhý konec je kterákoli <b>GND</b>.</p><p>Zdířky <b>5V</b> a <b>3.3V</b> jsou až za měničem: slouží k napájení tvých součástek. Dej na ně 9 V a je po desce.</p><p>Desku napájí i kabel <b>USB-C</b>. Bez něj musí stačit VIN.</p>'),
};
const FLASH_CARD: KnowledgeCard = {
  title: t('The program stays', 'Program zůstane'), wiki: 'Flash_memory',
  html: t('<p><b>Upload</b> writes the program into the chip’s flash memory. It stays there without power, for years.</p><p>So the laptop is needed only to change it. Whenever power comes back, the board starts the program from its first line.</p>', '<p><b>Nahrát</b> zapíše program do paměti flash v čipu. Zůstane tam i bez napájení, celé roky.</p><p>Počítač je tedy potřeba jen ke změně. Kdykoli se napájení vrátí, deska spustí program od prvního řádku.</p>'),
};
const LOOP_CARD: KnowledgeCard = {
  title: t('Once, and round and round', 'Jednou a pořád dokola'), wiki: 'Infinite_loop',
  html: t('<p>The board does one line after another, very fast.</p><p>In <b>C++</b>, what is in <code>setup()</code> runs once at the start and <code>loop()</code> again and again. In <b>Python</b>, the lines at the top run once and those under <code>while True:</code> again and again.</p><p>Without a wait between on and off you would see no blinking, only a dimmer light.</p>', '<p>Deska dělá jeden řádek za druhým, velmi rychle.</p><p>V <b>C++</b> proběhne to, co je v <code>setup()</code>, jednou na začátku a <code>loop()</code> pořád znovu. V <b>Pythonu</b> proběhnou řádky nahoře jednou a ty pod <code>while True:</code> pořád znovu.</p><p>Bez čekání mezi zapnutím a vypnutím bys neviděl blikání, jen slabší světlo.</p>'),
};
const LANG_CARD: KnowledgeCard = {
  title: t('Two languages', 'Dva jazyky'), wiki: 'MicroPython',
  html: t('<p><b>Arduino C++</b> is what this board is made for: the laptop translates it for the chip, and only then sends it.</p><p><b>MicroPython</b> puts an interpreter in the chip, which reads your text line by line. Many boards run it, but for this very one there is <b>no official version</b>: the game pretends there is, so that you can try both. With a real UNO R4 WiFi take C++.</p>', '<p><b>Arduino C++</b> je jazyk, pro který je tahle deska dělaná: počítač ho přeloží pro čip a teprve pak pošle.</p><p><b>MicroPython</b> dá do čipu interpret, který čte tvůj text řádek po řádku. Běží na mnoha deskách, ale právě pro tuhle <b>oficiální verze není</b>: hra dělá, že je, aby sis mohl zkusit oba. Se skutečnou UNO R4 WiFi sáhni po C++.</p>'),
};
const MS_CARD: KnowledgeCard = {
  title: t('Milliseconds', 'Milisekundy'), wiki: 'Millisecond',  // i18n-ignore (Wikipedia article)
  html: t('<p>Programs count time in thousandths of a second:</p><p class="formula">1 s = 1000 ms</p><p>A fifth of a second is 200. While it waits in <code>delay</code> or <code>sleep_ms</code>, the board does nothing else.</p>', '<p>Programy počítají čas v tisícinách sekundy:</p><p class="formula">1 s = 1000 ms</p><p>Pětina sekundy je 200. Dokud čeká v <code>delay</code> nebo <code>sleep_ms</code>, nedělá deska nic jiného.</p>'),
};
const PIN_CARD: KnowledgeCard = {
  title: t('A pin is a small source', 'Pin je malý zdroj'), wiki: 'General-purpose_input/output',
  html: t('<p>An output set high gives 5 V, set low 0 V. But it is a weak source: this board allows <b>8 mA</b> for each pin.</p><p class="formula">(5 V − 2 V) / 8 mA = 375 Ω</p><p>So the smallest resistor for a red LED is the next one up, 470 Ω. Older UNO boards allowed 20 mA: a 220 Ω from their instructions is too small here.</p>', '<p>Výstup nastavený vysoko dává 5 V, nízko 0 V. Je to ale slabý zdroj: tahle deska dovolí <b>8 mA</b> na každý pin.</p><p class="formula">(5 V − 2 V) / 8 mA = 375 Ω</p><p>Nejmenší rezistor pro červenou LED je tedy nejbližší vyšší, 470 Ω. Starší desky UNO dovolily 20 mA: 220 Ω z jejich návodů je tu málo.</p>'),
};
const GND_CARD: KnowledgeCard = {
  title: t('One common GND', 'Jedna společná GND'), wiki: 'Ground_(electricity)',
  html: t('<p>A pin’s 5 V are measured from the board’s GND. The current that leaves the pin must be able to come back there.</p><p>With GND wired to the − rail, the whole − rail is GND: any LED may end there.</p>', '<p>Pět voltů na pinu se měří od GND desky. Proud, který z pinu vyteče, se tam musí mít kudy vrátit.</p><p>Když je GND spojená s lištou −, je celá lišta − GND: může na ní končit kterákoli LED.</p>'),
};
const PULLUP_CARD: KnowledgeCard = {
  title: t('A pin that hangs in the air', 'Pin, který visí ve vzduchu'), wiki: 'Pull-up_resistor',
  html: t('<p>An input with nothing on it is not 0: it picks up whatever hums around and reads 1 and 0 at random.</p><p>A <b>pull-up</b> holds it at 5 V through a big resistor, tens of kΩ, which is already in the chip. A button to GND then easily pulls it down.</p><p>So the reading is <b>upside down</b>: released is 1 (HIGH), pressed is 0 (LOW).</p>', '<p>Vstup, na kterém nic není, není 0: chytá, co kolem bručí, a čte 1 a 0 náhodně.</p><p><b>Pull-up</b> ho drží na 5 V přes velký rezistor, desítky kΩ, který už je v čipu. Tlačítko na GND ho pak snadno stáhne dolů.</p><p>Čte se to tedy <b>obráceně</b>: puštěné je 1 (HIGH), stisknuté 0 (LOW).</p>'),
};
const IF_CARD: KnowledgeCard = {
  title: t('The program decides', 'Program se rozhoduje'), wiki: 'Conditional_(computer_programming)',
  html: t('<p><b>if</b> asks a question and does the lines under it only when the answer is yes; <b>else</b> takes care of the no.</p><p>Asking is done with <b>two</b> signs, <code>==</code>. A single <code>=</code> stores a value.</p><p>The question has to be asked again and again, so it belongs in the loop.</p>', '<p><b>if</b> položí otázku a řádky pod ním udělá, jen když je odpověď ano; <b>else</b> se postará o ne.</p><p>Ptáme se <b>dvěma</b> znaky, <code>==</code>. Jedno <code>=</code> hodnotu ukládá.</p><p>Ptát se je potřeba pořád znovu, takže otázka patří do smyčky.</p>'),
};
const NAME_CARD: KnowledgeCard = {
  title: t('Names instead of numbers', 'Jména místo čísel'), wiki: 'Constant_(computer_programming)',
  html: t('<p>With three pins, <code>10</code> says nothing and <code>RED</code> everything. Give each pin a name at the top and use only the name below.</p><p>If you move a wire to another pin, you change one number, not ten.</p>', '<p>Se třemi piny neříká <code>10</code> nic a <code>RED</code> všechno. Dej každému pinu nahoře jméno a dál piš už jen to.</p><p>Když drát přesuneš na jiný pin, změníš jedno číslo, ne deset.</p>'),
};
const STEPS_CARD: KnowledgeCard = {
  title: t('Step by step', 'Krok za krokem'), wiki: 'Traffic_light',
  html: t('<p>A sequence is written as it happens: set the outputs, wait, set them again, wait.</p><p>The usual mistake is to switch the next light on and to forget to switch the last one off.</p>', '<p>Posloupnost se píše tak, jak se děje: nastav výstupy, počkej, nastav je znovu, počkej.</p><p>Obvyklá chyba: další světlo rozsvítíš, ale to předchozí zapomeneš zhasnout.</p>'),
};

/* ---------------------------------------------------------------- MCU-0-1 */

const wakeGoals: ChallengeDef['goals'] = [
  { id: 'power', label: t('Green ON light: + to VIN, − to GND', 'Kontrolka ON: + na VIN, − na GND'), latch: true, met: fromVin },
  { id: 'usb', label: t('The USB-C cable plugged in', 'Zapojený kabel USB-C'), latch: true, met: (ctx) => Boolean(ctx.mcu?.board.usb) },
  { id: 'upload', label: t('Program uploaded: the light L blinks', 'Nahraný program: světýlko L bliká'), latch: true, met: (ctx) => spans(log(ctx), [L]).length >= 2 },
  { id: 'alone', label: t('Cable out again: L blinks on', 'Kabel zase venku: L bliká dál'), latch: true, holdS: 2.5, met: (ctx) => Boolean(ctx.latched?.has('upload')) && !ctx.mcu?.board.usb && fromVin(ctx) && spans(log(ctx), [L]).length >= 2 },
];

const MCU_WAKE: ChallengeDef = {
  id: 'mcu-wake',
  title: t('Wake it up', 'Probuď ji'),
  brief: t('Beside the breadboard lies a microcontroller board. Give it power from the battery, plug in the USB-C cable and upload the program that is ready in the Code window. Then pull the cable out again.', 'Vedle nepájivého pole leží deska s mikrokontrolérem. Napájej ji z baterie, zapoj kabel USB-C a nahraj program, který je připravený v okně Kód. Pak kabel zase vytáhni.'),
  intro: {
    kicker: t('New hex', 'Nový hex'),
    headline: t('Microcontroller', 'Mikrokontrolér'),
    body: t('So far, what a circuit did was given by its wires. Now a part comes in whose behaviour you write. It still needs the same things as every other circuit: a source, a way there and a way back.', 'Co obvod dělal, bylo zatím dané dráty. Teď přichází součástka, jejíž chování napíšeš. Pořád ale potřebuje totéž co každý jiný obvod: zdroj, cestu tam a cestu zpátky.'),
    tools: [t('The board UNO R4 WiFi: wires go into its sockets', 'Deska UNO R4 WiFi: do jejích zdířek patří dráty'), t('A USB-C cable: tap its plug', 'Kabel USB-C: klepni na jeho konektor'), t('The Code window: Arduino C++ or MicroPython', 'Okno Kód: Arduino C++, nebo MicroPython')],
    knowledge: [t('VIN, 5V, 3.3V and GND', 'VIN, 5V, 3.3V a GND'), t('A program lives in the chip', 'Program žije v čipu')],
  },
  success: t('The program lives in the chip’s memory, not in the laptop. As long as VIN has its 6 to 24 V, the board does without the cable.', 'Program žije v paměti čipu, ne v počítači. Dokud má VIN svých 6 až 24 V, obejde se deska bez kabelu.'),
  battery: NINE,
  toolbox: [],
  mcu: { start: BLINK, words: ['high', 'low', 'wait'] },
  goals: wakeGoals,
  knowledge: [MCU_CARD, VIN_CARD, FLASH_CARD, LANG_CARD],
  hint: mcuHint(wakeGoals, (ctx, open) => {
    if (open === 'usb') return t('Power is there. Now tap the USB-C plug beside the board.', 'Napájení je. Teď klepni na konektor USB-C vedle desky.');
    if (open === 'upload') return ctx.mcu?.machine ? t('The program runs. Watch the small light L.', 'Program běží. Sleduj světýlko L.') : null;
    return ctx.mcu?.board.usb ? t('Now tap the plug again to pull the cable out. What will L do?', 'Teď na konektor klepni znovu a kabel vytáhni. Co udělá L?') : t('The cable is out, the battery carries on. Watch L.', 'Kabel je venku, baterie jede dál. Sleduj L.');
  }),
};

/* ---------------------------------------------------------------- MCU-0-2 */

const blinkGoals: ChallengeDef['goals'] = [
  POWER,
  { id: 'rhythm', label: t('L: 200 ms on, 800 ms off, twice in a row', 'L: 200 ms svítí, 800 ms nesvítí, dvakrát po sobě'), met: (ctx) => repeats(spans(log(ctx), [L]), [{ on: L, ms: 200 }, { on: '', ms: 800 }]) },
];

const MCU_BLINK: ChallengeDef = {
  id: 'mcu-blink',
  title: t('Your own rhythm', 'Tvůj vlastní rytmus'),
  brief: t('A light that is on half the time looks like a fault. Rewrite the program so that L only flashes: 200 ms on, then 800 ms of dark, over and over. Do not forget the power first.', 'Světlo, které polovinu času svítí, vypadá jako porucha. Přepiš program tak, aby L jen blikla: 200 ms svítí, pak 800 ms tma, pořád dokola. Nejdřív nezapomeň na napájení.'),
  success: t('Same wires, another behaviour: two numbers in the text were enough. That is what a microcontroller is for.', 'Stejné dráty, jiné chování: stačila dvě čísla v textu. Přesně k tomu mikrokontrolér je.'),
  battery: NINE,
  toolbox: [],
  mcu: { start: BLINK, words: ['high', 'low', 'wait'] },
  goals: blinkGoals,
  knowledge: [LOOP_CARD, MS_CARD, FLASH_CARD, LANG_CARD],
  hint: mcuHint(blinkGoals, (ctx) => {
    const s = spans(log(ctx), [L]);
    const last = (on: string): number | undefined => [...s].reverse().find((x) => x.on === on)?.ms;
    const [on, off] = [last(L), last('')];
    if (on === undefined || off === undefined) return t('Change the text, then press Upload: only then does the board know about it.', 'Změň text a stiskni Nahrát: teprve pak o tom deska ví.');
    return t(`Now it is ${Math.round(on)} ms on and ${Math.round(off)} ms off. After every change press Upload.`, `Teď ${Math.round(on)} ms svítí a ${Math.round(off)} ms nesvítí. Po každé změně stiskni Nahrát.`);
  }),
};

/* ---------------------------------------------------------------- MCU-0-3 */

const ledGoals: ChallengeDef['goals'] = [
  POWER,
  {
    id: 'lit',
    label: t('A pin lights your LED, with 8 mA at most', 'Pin rozsvítí tvou LED, nejvýš 8 mA'),
    latch: true,
    met: (ctx) => outputs(ctx).some((pin) => {
      const i = ctx.mcu!.state.pins[pin].i;
      return i > 1e-3 && i <= UNO_SPEC.pinA && ledsOn(ctx, pin).some((p) => litLeds(ctx).includes(p));
    }),
  },
  { id: 'blink', label: t('The LED blinks, on and off at least twice', 'LED bliká, aspoň dvakrát se rozsvítí a zhasne'), met: (ctx) => outputs(ctx).some((pin) => spans(log(ctx), [pin]).length >= 4 && ledsOn(ctx, pin).length > 0) },
  WHOLE,
];

const MCU_LED: ChallengeDef = {
  id: 'mcu-led',
  title: t('Out on a pin', 'Ven na pin'),
  brief: t('Now an LED of your own: from pin 8 through a resistor and the LED to the − rail, and in the program 8 instead of the light L. A pin gives 5 V, but only 8 mA: choose the resistor.', 'Teď vlastní LED: z pinu 8 přes rezistor a LED do lišty − a v programu 8 místo světýlka L. Pin dává 5 V, ale jen 8 mA: vyber rezistor.'),
  success: t('(5 V − 2 V) / 470 Ω is about 6 mA: under the pin’s 8 mA, and the LED is bright enough. From pin to GND it is the old First Light circuit; the battery is now a line of text.', '(5 V − 2 V) / 470 Ω je asi 6 mA: pod 8 mA pinu a LED svítí dost. Od pinu ke GND je to starý obvod z Prvního světla, jen místo baterie je řádek textu.'),
  battery: NINE,
  initial: POWERED,
  toolbox: [{ kind: 'led' }, { kind: 'resistor', ohms: 100 }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }],
  mcu: { start: BLINK, words: ['out', 'high', 'low', 'wait', 'const'] },
  goals: ledGoals,
  knowledge: [PIN_CARD, GND_CARD, LOOP_CARD],
  hint: mcuHint(ledGoals, (ctx) => {
    if (!ctx.circuit.parts.some((p) => p.kind === 'led')) return t('Put an LED and a resistor on the breadboard, one after the other, and a wire from the socket 8 to them.', 'Dej na nepájivé pole LED a rezistor za sebe a ze zdířky 8 k nim natáhni drát.');
    const outs = outputs(ctx);
    if (outs.length && !outs.some((p) => ledsOn(ctx, p).length)) return t(`The program drives ${outs.join(', ')}; your LED does not hang there. Do the wire and the number in the program agree, and does the LED end on the − rail?`, `Program ovládá ${outs.join(', ')}, ale tam tvoje LED nevisí. Sedí drát s číslem v programu a končí LED v liště −?`);
    return null;
  }),
};

/* ---------------------------------------------------------------- MCU-0-4 */

const buttonGoals: ChallengeDef['goals'] = [
  POWER,
  { id: 'held', label: t('With the button released, its pin is held, not left in the air', 'Při puštěném tlačítku je jeho pin držený, nevisí ve vzduchu'), latch: true, met: (ctx) => !pressed(ctx) && inputs(ctx).some((p) => ctx.mcu!.state.pins[p].high !== null) },
  { id: 'on', label: t('Press it and hold: the program lights the LED', 'Stiskni ho a drž: program LED rozsvítí'), latch: true, holdS: 0.4, met: (ctx) => Boolean(ctx.latched?.has('held')) && pressed(ctx) && pinLit(ctx) },
  { id: 'off', label: t('Let go: the LED goes out', 'Pusť ho: LED zhasne'), latch: true, holdS: 0.4, met: (ctx) => Boolean(ctx.latched?.has('on')) && !pressed(ctx) && Boolean(ctx.mcu?.machine?.running) && outputs(ctx).length > 0 && !litLeds(ctx).length },
  WHOLE,
];

const BUTTON_START = {
  cpp: `const int LED = 8;
const int BUTTON = 2;

void setup() {
  pinMode(LED, OUTPUT);
  // ${t('and the button?', 'a co tlačítko?')}
}

void loop() {
  // ${t('pressed: LED on, released: LED off', 'stisknuté: LED svítí, puštěné: nesvítí')}
}
`,
  py: /* i18n-ignore (program text) */ `from machine import Pin
from time import sleep_ms

led = Pin("D8", Pin.OUT)
# ${t('and the button, on D2?', 'a co tlačítko, na D2?')}

while True:
    # ${t('pressed: LED on, released: LED off', 'stisknuté: LED svítí, puštěné: nesvítí')}
    sleep_ms(10)
`,
};

const MCU_BUTTON: ChallengeDef = {
  id: 'mcu-button',
  title: t('Ask the button', 'Zeptej se tlačítka'),
  brief: t('A pin can listen too. Wire a push button between pin 2 and GND and an LED with its resistor to pin 8. The program lights the LED while the button is held. Nothing joins the button and the LED but the program.', 'Pin umí i poslouchat. Zapoj tlačítko mezi pin 2 a GND a LED s rezistorem na pin 8. Program rozsvítí LED, dokud tlačítko držíš. Tlačítko a LED nespojuje nic než program.'),
  success: t('The button carries next to nothing and lights nothing: it only answers. What the answer means is up to the program; swap the two lines and the LED goes out when you press.', 'Tlačítkem neteče skoro nic a nic nerozsvěcí: jen odpovídá. Co odpověď znamená, určuje program; prohoď ty dva řádky a LED při stisku zhasne.'),
  battery: NINE,
  initial: POWERED,
  toolbox: [{ kind: 'button' }, { kind: 'led' }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }, { kind: 'resistor', ohms: 10000 }],
  mcu: { start: BUTTON_START, words: ['pullup', 'if', 'read', 'high', 'low', 'out', 'wait'] },
  goals: buttonGoals,
  knowledge: [PULLUP_CARD, IF_CARD, PIN_CARD, GND_CARD],
  hint: mcuHint(buttonGoals, (ctx, open) => {
    if (!buttonsOf(ctx).length) return t('Put the button on the breadboard: one leg to pin 2, the other to the − rail.', 'Dej na nepájivé pole tlačítko: jednu nožičku na pin 2, druhou do lišty −.');
    if (open === 'held') {
      if (!inputs(ctx).length) return t('The program has not made the button’s pin an input yet: in C++ pinMode(BUTTON, INPUT_PULLUP), in Python Pin("D2", Pin.IN, Pin.PULL_UP). Then Upload.', 'Program z pinu tlačítka ještě neudělal vstup: v C++ pinMode(BUTTON, INPUT_PULLUP), v Pythonu Pin("D2", Pin.IN, Pin.PULL_UP). Pak Nahrát.');
      return t('With the button released nothing holds its pin: it reads 1 and 0 at random. Use the pull-up.', 'Při puštěném tlačítku pin nic nedrží: čte 1 a 0 náhodně. Použij pull-up.');
    }
    if (open === 'on') return pressed(ctx) ? t('It is pressed, but the LED stays dark. With a pull-up a pressed button reads LOW (0). And is the LED on the pin the program drives?', 'Je stisknuté, ale LED nesvítí. S pull-upem se stisknuté tlačítko čte jako LOW (0). A visí LED na pinu, který program ovládá?') : t('The pin is held high. Now press the button and hold it.', 'Pin je držený nahoře. Teď tlačítko stiskni a drž.');
    if (open === 'off') return pressed(ctx) ? t('It works. Now let go.', 'Funguje to. Teď pusť.') : t('Released, but the LED stays lit: who switches it off? That is what else is for.', 'Puštěné, ale LED svítí dál: kdo ji zhasne? Od toho je else.');
    return null;
  }),
};

/* ---------------------------------------------------------------- MCU-0-5 */

const LIGHTS = ['red', 'green', 'yellow'] as const;
const lightPins = (ctx: Parameters<ChallengeDef['hint']>[0]): (string | undefined)[] => LIGHTS.map((c) => pinOf(ctx, c));
const PHASES = [3000, 3000, 1000];

const trafficGoals: ChallengeDef['goals'] = [
  POWER,
  { id: 'three', label: t('Red, yellow and green LED, each on its own pin', 'Červená, žlutá a zelená LED, každá na svém pinu'), met: (ctx) => lightPins(ctx).every(Boolean) },
  {
    id: 'cycle',
    label: t('Red 3 s, green 3 s, yellow 1 s, always one alone, then again', 'Červená 3 s, zelená 3 s, žlutá 1 s, vždycky jen jedna, a znovu'),
    met: (ctx) => {
      if (spans(log(ctx), outputs(ctx)).length < 4) return false;
      const pins = lightPins(ctx);
      if (!pins.every(Boolean)) return false;
      return repeats(spans(log(ctx), pins as string[]), pins.map((p, i) => ({ on: p!, ms: PHASES[i] })), 1);
    },
  },
  WHOLE,
];

const TRAFFIC_START = {
  cpp: `const int RED = 10;
const int YELLOW = 9;
const int GREEN = 8;

void setup() {
  pinMode(RED, OUTPUT);
}

void loop() {
  digitalWrite(RED, HIGH);
  delay(3000);
  digitalWrite(RED, LOW);
}
`,
  py: /* i18n-ignore (program text) */ `from machine import Pin
from time import sleep_ms

red = Pin("D10", Pin.OUT)

while True:
    red.on()
    sleep_ms(3000)
    red.off()
`,
};

const MCU_TRAFFIC: ChallengeDef = {
  id: 'mcu-traffic',
  title: t('Traffic light', 'Semafor'),
  brief: t('Three LEDs, three pins, one program: red for 3 s, green for 3 s, yellow for 1 s and red again. Only one may be lit at a time. Every LED needs its own resistor.', 'Tři LED, tři piny, jeden program: 3 s červená, 3 s zelená, 1 s žlutá a zase červená. Svítit smí vždycky jen jedna. Každá LED potřebuje svůj rezistor.'),
  success: t('A crossing in a dozen lines. With relays or 555 timers it would take a board full of parts, and other times would mean other parts.', 'Křižovatka na tucet řádků. S relé nebo časovači 555 by zabrala desku plnou součástek a jiné časy by znamenaly jiné součástky.'),
  battery: NINE,
  initial: POWERED,
  toolbox: [{ kind: 'led', ledColor: 'red' }, { kind: 'led', ledColor: 'yellow' }, { kind: 'led', ledColor: 'green' }, { kind: 'resistor', ohms: 220 }, { kind: 'resistor', ohms: 470 }, { kind: 'resistor', ohms: 1000 }],
  mcu: { start: TRAFFIC_START, words: ['out', 'high', 'low', 'wait', 'const'] },
  goals: trafficGoals,
  knowledge: [STEPS_CARD, NAME_CARD, MS_CARD, PIN_CARD],
  hint: mcuHint(trafficGoals, (ctx, open) => {
    if (open === 'three') {
      const names: Record<(typeof LIGHTS)[number], string> = { red: t('red', 'červená'), yellow: t('yellow', 'žlutá'), green: t('green', 'zelená') };
      const missing = LIGHTS.filter((c) => !pinOf(ctx, c)).map((c) => names[c]);
      return t(`Not on a working pin yet: ${missing.join(', ')}. Each needs a pin, a resistor and the − rail, and its pin must be an output in the program.`, `Na fungujícím pinu ještě není: ${missing.join(', ')}. Každá potřebuje pin, rezistor a lištu − a její pin musí být v programu výstup.`);
    }
    if (open === 'cycle') {
      const s = spans(log(ctx), outputs(ctx));
      const last = s[s.length - 1];
      if (last?.on.includes('+')) return t('Two lights are on at once: switch the last one off before the next comes on.', 'Svítí dvě světla najednou: předchozí zhasni, než rozsvítíš další.');
      if (last && !last.on && last.ms > 50) return t('Between two lights it is dark for a while: the wait belongs after switching the next one on.', 'Mezi dvěma světly je chvíli tma: čekání patří až za rozsvícení dalšího.');
      return t('Red 3000 ms, green 3000, yellow 1000. The goal is met once a whole round has gone by.', 'Červená 3000 ms, zelená 3000, žlutá 1000. Cíl se splní, až proběhne celé kolo.');
    }
    return null;
  }),
};

export const MCU_LEVELS: ChallengeDef[] = [MCU_WAKE, MCU_BLINK, MCU_LED, MCU_BUTTON, MCU_TRAFFIC];
