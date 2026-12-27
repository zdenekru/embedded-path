/** The Code window's word list: what each word writes into the program, in both languages; and the programs levels start with. */

import { t } from '../i18n';
import type { CodeLang } from './uno';

export type CodeWord = 'const' | 'out' | 'pullup' | 'high' | 'low' | 'wait' | 'read' | 'if' | 'var' | 'for' | 'time';
export const ALL_WORDS: readonly CodeWord[] = ['out', 'pullup', 'high', 'low', 'wait', 'read', 'if', 'const', 'var', 'for', 'time'];

/** What a level puts in the Code window. */
export interface McuSetup {
  /** The program that is there at first. */
  start: Record<CodeLang, string>;
  words: readonly CodeWord[];
}

export interface WordInfo {
  label: string;
  what: string;
  /** Written on a line of its own; `|` is where the caret goes. */
  text: string;
  /** Written into the running line instead. */
  inline?: boolean;
}

/* The programs' own words are the same in every language of the game. */
export const WORDS: Record<CodeLang, Record<CodeWord, WordInfo>> = {
  cpp: {
    const: { label: 'const int', what: t('a name for a number that never changes', 'jméno pro číslo, které se nemění'), text: 'const int NAME| = 8;' }, // i18n-ignore (program text)
    out: { label: 'pinMode … OUTPUT', what: t('makes the pin an output (once, in setup)', 'udělá z pinu výstup (jednou, v setup)'), text: 'pinMode(|, OUTPUT);' }, // i18n-ignore (program text)
    pullup: { label: 'INPUT_PULLUP', what: t('an input held high by a resistor inside', 'vstup, který drží nahoře rezistor uvnitř'), text: 'pinMode(|, INPUT_PULLUP);' }, // i18n-ignore (program text)
    high: { label: 'digitalWrite … HIGH', what: t('5 V on the pin', 'na pin dá 5 V'), text: 'digitalWrite(|, HIGH);' }, // i18n-ignore (program text)
    low: { label: 'digitalWrite … LOW', what: t('0 V on the pin', 'na pin dá 0 V'), text: 'digitalWrite(|, LOW);' }, // i18n-ignore (program text)
    wait: { label: 'delay', what: t('waits so many milliseconds', 'počká tolik milisekund'), text: 'delay(|);' },
    read: { label: 'digitalRead', what: t('HIGH or LOW: what is on the pin', 'HIGH, nebo LOW: co je na pinu'), text: 'digitalRead(|)', inline: true },
    if: { label: 'if … else', what: t('does one thing or the other', 'udělá jedno, nebo druhé'), text: 'if (|) {\n  \n} else {\n  \n}' }, // i18n-ignore (program text)
    var: { label: 'int', what: t('a name for a number that changes', 'jméno pro číslo, které se mění'), text: 'int n| = 0;' }, // i18n-ignore (program text)
    for: { label: 'for', what: t('repeats, counting', 'opakuje a počítá při tom'), text: 'for (int i = 0; i < 3|; i++) {\n  \n}' }, // i18n-ignore (program text)
    time: { label: 'millis', what: t('milliseconds since the start', 'milisekundy od startu'), text: 'millis()|', inline: true },
  },
  py: {
    const: { label: 'NAME = 8', what: t('a name for a number', 'jméno pro číslo'), text: 'NAME| = 8' }, // i18n-ignore (program text)
    out: { label: 'Pin … OUT', what: t('a pin as an output, with a name', 'pin jako výstup, se jménem'), text: 'led = Pin("|", Pin.OUT)' }, // i18n-ignore (program text)
    pullup: { label: 'Pin.PULL_UP', what: t('an input held high by a resistor inside', 'vstup, který drží nahoře rezistor uvnitř'), text: 'button = Pin("|", Pin.IN, Pin.PULL_UP)' }, // i18n-ignore (program text)
    high: { label: '.on()', what: t('5 V on the pin', 'na pin dá 5 V'), text: '|led.on()' },
    low: { label: '.off()', what: t('0 V on the pin', 'na pin dá 0 V'), text: '|led.off()' },
    wait: { label: 'sleep_ms', what: t('waits so many milliseconds', 'počká tolik milisekund'), text: 'sleep_ms(|)' },
    read: { label: '.value()', what: t('1 or 0: what is on the pin', '1, nebo 0: co je na pinu'), text: 'button.value()|', inline: true },
    if: { label: 'if … else', what: t('does one thing or the other', 'udělá jedno, nebo druhé'), text: 'if |:\n    pass\nelse:\n    pass' }, // i18n-ignore (program text)
    var: { label: 'n = 0', what: t('a name for a number that changes', 'jméno pro číslo, které se mění'), text: 'n| = 0' }, // i18n-ignore (program text)
    for: { label: 'for … range', what: t('repeats, counting', 'opakuje a počítá při tom'), text: 'for i in range(3|):\n    pass' }, // i18n-ignore (program text)
    time: { label: 'ticks_ms', what: t('milliseconds since the start', 'milisekundy od startu'), text: 'ticks_ms()|', inline: true },
  },
};

/** Turns the small LED marked L on and off, a second each. */
export const BLINK: Record<CodeLang, string> = {
  cpp: `const int LED = LED_BUILTIN;  // ${t('the light L, on pin 13', 'světýlko L, na pinu 13')}

void setup() {
  pinMode(LED, OUTPUT);       // ${t('runs once', 'proběhne jednou')}
}

void loop() {                 // ${t('runs round and round', 'běží pořád dokola')}
  digitalWrite(LED, HIGH);
  delay(1000);                // ${t('milliseconds', 'milisekundy')}
  digitalWrite(LED, LOW);
  delay(1000);
}
`,
  py: /* i18n-ignore (program text) */ `from machine import Pin
from time import sleep_ms

led = Pin("D13", Pin.OUT)  # ${t('the light marked L', 'světýlko s písmenem L')}

while True:                # ${t('round and round', 'pořád dokola')}
    led.on()
    sleep_ms(1000)         # ${t('milliseconds', 'milisekundy')}
    led.off()
    sleep_ms(1000)
`,
};
