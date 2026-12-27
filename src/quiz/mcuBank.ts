/** Test questions of the Microcontroller hex. Programs are asked about in words, so either language will do. */

import { t } from '../i18n';
import { choice, nice, pick, type QuestionGen } from './quiz';

export const MCU_QUESTIONS: QuestionGen[] = [
  {
    id: 'mcu-ms',
    make(rng) {
      const s = pick(rng, [0.05, 0.25, 0.4, 1.5, 2.5, 4]);
      return {
        kind: 'number',
        prompt: t(`The light should stay on for ${nice(s)} s. How many milliseconds do you write into the wait?`, `Světlo má svítit ${nice(s)} s. Kolik milisekund napíšeš do čekání?`),
        unit: 'ms',
        answer: s * 1000,
        tolerance: 0.001,
        explain: t(`1 s is 1000 ms: ${nice(s)} × 1000 = ${s * 1000}.`, `1 s je 1000 ms: ${nice(s)} × 1000 = ${s * 1000}.`),
      };
    },
  },
  {
    id: 'mcu-rate',
    make(rng) {
      const [on, off] = pick(rng, [[100, 400], [200, 800], [300, 700], [50, 150], [250, 250]]);
      const n = 60000 / (on + off);
      return {
        kind: 'number',
        prompt: t(`A program switches an LED on, waits ${on} ms, switches it off, waits ${off} ms, over and over. How many times does it flash in a minute?`, `Program rozsvítí LED, počká ${on} ms, zhasne ji, počká ${off} ms, a pořád dokola. Kolikrát za minutu blikne?`),
        unit: '',
        answer: n,
        explain: t(`One round takes ${on} + ${off} = ${on + off} ms, a minute has 60 000 ms: ${n} flashes.`, `Jedno kolo trvá ${on} + ${off} = ${on + off} ms, minuta má 60 000 ms: ${n} bliknutí.`),
      };
    },
  },
  {
    id: 'mcu-resistor',
    make(rng) {
      const vf = pick(rng, [1.8, 2, 2.2]);
      const ma = pick(rng, [4, 5, 6, 8]);
      const r = ((5 - vf) / ma) * 1000;
      return {
        kind: 'number',
        prompt: t(`A pin gives 5 V, the LED takes ${nice(vf)} V. Which resistor lets ${ma} mA through?`, `Pin dává 5 V, na LED zůstane ${nice(vf)} V. Který rezistor pustí ${ma} mA?`),
        unit: 'Ω',
        answer: r,
        explain: t(`(5 − ${nice(vf)}) V / ${ma} mA = ${nice(Math.round(r))} Ω.`, `(5 − ${nice(vf)}) V / ${ma} mA = ${nice(Math.round(r))} Ω.`),
      };
    },
  },
  {
    id: 'mcu-limit',
    make: (rng) => choice(rng,
      t('A pin may carry 8 mA. Which part must not hang straight on it?', 'Pin smí dát 8 mA. Co na něj nesmíš připojit přímo?'),
      t('A motor that takes 100 mA', 'Motor, který bere 100 mA'),
      [t('An LED with 1 kΩ', 'LED s rezistorem 1 kΩ'), t('A button to GND', 'Tlačítko na GND'), t('An LED with 470 Ω', 'LED s rezistorem 470 Ω')],
      t('The pin only gives the order. The motor’s current goes through a transistor that the pin switches.', 'Pin dává jen povel. Proud motoru teče tranzistorem, který pin spíná.')),
  },
  {
    id: 'mcu-vin',
    make(rng) {
      const v = pick(rng, [9, 12, 15]);
      return choice(rng,
        t(`You have a ${v} V supply. Which socket of the UNO R4 WiFi does its + go to?`, `Máš zdroj ${v} V. Do které zdířky desky UNO R4 WiFi patří jeho +?`),
        'VIN',
        ['5V', '3.3V', 'GND'],
        t(`Behind VIN a converter makes 5 V of 6 to 24 V. The 5V and 3.3V sockets lead straight to the chips: ${v} V would kill them.`, `Za VIN je měnič, který z 6 až 24 V udělá 5 V. Zdířky 5V a 3.3V vedou rovnou k čipům: ${v} V by je zničilo.`));
    },
  },
  {
    id: 'mcu-flash',
    make: (rng) => choice(rng,
      t('The program is uploaded. You pull out the USB-C cable; the battery stays on VIN. What happens?', 'Program je nahraný. Vytáhneš kabel USB-C, baterie na VIN zůstane. Co se stane?'),
      t('The program goes on running', 'Program běží dál'),
      [t('The program is wiped', 'Program se smaže'), t('The board stops until the cable is back', 'Deska stojí, dokud se kabel nevrátí'), t('The laptop keeps running it for the board', 'Počítač ho za desku počítá dál')],
      t('The program is in the chip’s flash memory. The laptop is needed only to write another one there.', 'Program je v paměti flash v čipu. Počítač je potřeba, jen když tam chceš zapsat jiný.')),
  },
  {
    id: 'mcu-again',
    make: (rng) => choice(rng,
      t('Yesterday you uploaded a program and unplugged everything. Today you connect only the battery. What does the board do?', 'Včera jsi nahrál program a všechno odpojil. Dnes připojíš jen baterii. Co udělá deska?'),
      t('It starts the program from its first line', 'Spustí program od prvního řádku'),
      [t('Nothing: the memory is empty', 'Nic: paměť je prázdná'), t('It goes on where it stopped yesterday', 'Pokračuje tam, kde včera skončila'), t('It waits for Upload', 'Čeká na Nahrát')],
      t('Flash memory keeps the program without power, but not where it had got to: it always begins at the start.', 'Flash si program pamatuje i bez napájení, ale ne to, kam došel: začíná vždycky od začátku.')),
  },
  {
    id: 'mcu-changed',
    make: (rng) => choice(rng,
      t('You change 1000 to 200 in the text, but the LED blinks as before. What is missing?', 'V textu změníš 1000 na 200, ale LED bliká jako předtím. Co chybí?'),
      t('Upload', 'Nahrát program'),
      [t('A bigger battery', 'Větší baterie'), t('A smaller resistor', 'Menší rezistor'), t('A new LED', 'Nová LED')],
      t('The text is on the laptop. The board runs what was last sent to it.', 'Text je v počítači. Deska dělá to, co do ní bylo posláno naposled.')),
  },
  {
    id: 'mcu-pullup',
    make(rng) {
      const held = pick(rng, [true, false]);
      return choice(rng,
        held
          ? t('A button joins a pin to GND, the pin has its pull-up on. What does the program read while you hold the button?', 'Tlačítko spojuje pin s GND, pin má zapnutý pull-up. Co program přečte, když tlačítko držíš?')
          : t('A button joins a pin to GND, the pin has its pull-up on. What does the program read while nobody presses?', 'Tlačítko spojuje pin s GND, pin má zapnutý pull-up. Co program přečte, když ho nikdo nemačká?'),
        held ? 'LOW (0)' : 'HIGH (1)',
        [held ? 'HIGH (1)' : 'LOW (0)', t('Now 0, now 1, at random', 'Jednou 0, jednou 1, náhodně'), t('How hard it is pressed', 'Jak silně je stisknuté')],
        t('The pull-up holds the pin at 5 V; the pressed button pulls it down to GND. So pressed is LOW, released is HIGH.', 'Pull-up drží pin na 5 V, stisknuté tlačítko ho stáhne na GND. Stisknuté je tedy LOW, puštěné HIGH.'));
    },
  },
  {
    id: 'mcu-floating',
    make: (rng) => choice(rng,
      t('An input without a pull-up has a button to GND. Released, the program reads 1 and 0 at random. Why?', 'Vstup bez pull-upu má tlačítko na GND. Puštěné se čte náhodně jako 1 a 0. Proč?'),
      t('Nothing holds the pin at a voltage', 'Nic pin nedrží na žádném napětí'),
      [t('The button is worn out', 'Tlačítko je opotřebované'), t('The program is too slow', 'Program je moc pomalý'), t('The battery is flat', 'Baterie je vybitá')],
      t('A pin in the air picks up what hums around it. A pull-up gives it a clear 1 until the button makes it 0.', 'Pin ve vzduchu chytá, co kolem bručí. Pull-up mu dá jasnou 1, dokud z ní tlačítko neudělá 0.')),
  },
  {
    id: 'mcu-nowait',
    make: (rng) => choice(rng,
      t('A program switches an LED on and off in a loop, without any wait. What do you see?', 'Program ve smyčce zapíná a vypíná LED, bez jakéhokoli čekání. Co uvidíš?'),
      t('A light that seems steady, only dimmer', 'Světlo, které vypadá stálé, jen slabší'),
      [t('Slow blinking', 'Pomalé blikání'), t('Nothing, the LED burns at once', 'Nic, LED hned shoří'), t('One flash a second', 'Jedno bliknutí za sekundu')],
      t('It blinks many thousand times a second. The eye cannot follow and sees the average.', 'Bliká mnohatisíckrát za sekundu. Oko to nestíhá a vidí průměr.')),
  },
  {
    id: 'mcu-output',
    make: (rng) => choice(rng,
      t('The program writes 1 to pin 8, the wiring is right, but the LED stays dark. What was most likely forgotten?', 'Program zapisuje 1 na pin 8, zapojení je v pořádku, ale LED nesvítí. Na co se nejspíš zapomnělo?'),
      t('To make the pin an output', 'Nastavit pin jako výstup'),
      [t('To plug in the USB-C cable', 'Zapojit kabel USB-C'), t('To use a bigger resistor', 'Dát větší rezistor'), t('To wire 5V to VIN', 'Propojit 5V s VIN')],
      t('After a start every pin is an input. Only as an output can it give current.', 'Po startu je každý pin vstup. Proud může dávat teprve jako výstup.')),
  },
];
