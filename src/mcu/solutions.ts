/** Test helpers only: a program and a circuit that solve each level of the Microcontroller hex. */

import type { Part } from '../circuit/types';
import type { CodeLang } from './uno';

type Code = Record<CodeLang, string>;
const w = (id: string, a: string, b: string): Part => ({ id, kind: 'wire', label: id, legs: [a, b] as Part['legs'] });
const led = (id: string, a: string, k: string, color: 'red' | 'yellow' | 'green' = 'red'): Part => ({ id, kind: 'led', label: id, legs: [a, k] as Part['legs'], ledColor: color });
const res = (id: string, a: string, b: string, ohms = 470): Part => ({ id, kind: 'resistor', label: id, legs: [a, b] as Part['legs'], ohms });
export const button = (a: string, b: string): Part => ({ id: 'S1', kind: 'button', label: 'S1', legs: [a, b] as Part['legs'], closed: false });

export const powerWires = (): Part[] => [w('pw1', 'bp5', 'u:VIN'), w('pw2', 'bn5', 'u:GND2')];
/** Pin → resistor → LED → the − rail, in columns col, col+4, col+6. */
export const pinLed = (pin: string, col: number, color: 'red' | 'yellow' | 'green' = 'red', ohms = 470): Part[] => [
  w(`w${pin}`, `u:${pin}`, `a${col}`), res(`R${pin}`, `b${col}`, `b${col + 4}`, ohms), led(`D_${pin}`, `c${col + 4}`, `c${col + 6}`, color), w(`g${pin}`, `a${col + 6}`, `bn${col + 6}`),
];
export const buttonD2 = (): Part[] => [button('b20', 'b22'), w('wb', 'u:D2', 'a20'), w('gb', 'a22', 'bn22')];

const blink = (pin: number, on: number, off: number): Code => ({
  cpp: `void setup() { pinMode(${pin}, OUTPUT); }\nvoid loop() {\n digitalWrite(${pin}, HIGH);\n delay(${on});\n digitalWrite(${pin}, LOW);\n delay(${off});\n}\n`,
  py: /* i18n-ignore (program text) */ `from machine import Pin\nfrom time import sleep_ms\nled = Pin("D${pin}", Pin.OUT)\nwhile True:\n    led.on()\n    sleep_ms(${on})\n    led.off()\n    sleep_ms(${off})\n`,
});

export const SOLUTIONS: Record<string, { parts: () => Part[]; code: Code }> = {
  'mcu-blink': { parts: powerWires, code: blink(13, 200, 800) },
  'mcu-led': { parts: () => [...powerWires(), ...pinLed('D8', 8)], code: blink(8, 500, 500) },
  'mcu-button': {
    parts: () => [...powerWires(), ...pinLed('D8', 8), ...buttonD2()],
    code: {
      cpp: `const int LED = 8;\nconst int BUTTON = 2;\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  pinMode(BUTTON, INPUT_PULLUP);\n}\nvoid loop() {\n  if (digitalRead(BUTTON) == LOW) {\n    digitalWrite(LED, HIGH);\n  } else {\n    digitalWrite(LED, LOW);\n  }\n}\n`,
      py: /* i18n-ignore (program text) */ `from machine import Pin\nfrom time import sleep_ms\nled = Pin("D8", Pin.OUT)\nbutton = Pin("D2", Pin.IN, Pin.PULL_UP)\nwhile True:\n    if button.value() == 0:\n        led.on()\n    else:\n        led.off()\n    sleep_ms(10)\n`,
    },
  },
  'mcu-traffic': {
    parts: () => [...powerWires(), ...pinLed('D10', 6, 'red'), ...pinLed('D9', 14, 'yellow'), ...pinLed('D8', 22, 'green')],
    code: {
      cpp: `const int RED = 10;\nconst int YELLOW = 9;\nconst int GREEN = 8;\nvoid setup() {\n  pinMode(RED, OUTPUT);\n  pinMode(YELLOW, OUTPUT);\n  pinMode(GREEN, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(RED, HIGH);\n  delay(3000);\n  digitalWrite(RED, LOW);\n  digitalWrite(GREEN, HIGH);\n  delay(3000);\n  digitalWrite(GREEN, LOW);\n  digitalWrite(YELLOW, HIGH);\n  delay(1000);\n  digitalWrite(YELLOW, LOW);\n}\n`,
      py: /* i18n-ignore (program text) */ `from machine import Pin\nfrom time import sleep_ms\nred = Pin("D10", Pin.OUT)\nyellow = Pin("D9", Pin.OUT)\ngreen = Pin("D8", Pin.OUT)\n\ndef show(led, ms):\n    led.on()\n    sleep_ms(ms)\n    led.off()\n\nwhile True:\n    show(red, 3000)\n    show(green, 3000)\n    show(yellow, 1000)\n`,
    },
  },
};
