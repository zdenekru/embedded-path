import { describe, expect, it } from 'vitest';
import { CHALLENGES, type ChallengeDef } from '../challenge/challenges';
import { Bench, wire } from '../challenge/testBench';
import { legsValid } from '../circuit/rules';
import type { Part } from '../circuit/types';
import { repeats, spans } from './checks';
import { compileCode } from './code';
import { MCU_LEVELS } from './levels';
import { Machine, type Edge } from './machine';
import { SOLUTIONS, buttonD2, pinLed, powerWires } from './solutions';
import { freshBoard, type CodeLang } from './uno';
import { readSandboxProject, sandboxKit, sandboxProject, type SandboxSave } from '../challenge/sandbox';
import { BLINK, WORDS } from './words';

const def = (id: string): ChallengeDef => MCU_LEVELS.find((c) => c.id === id)!;
const LANGS: CodeLang[] = ['cpp', 'py'];

function run(lang: CodeLang, text: string, ms: number, read: (pin: string) => boolean = () => false): Machine {
  const { prog, error } = compileCode(lang, text);
  if (!prog) throw new Error(`${error?.line}: ${error?.msg}`);
  const m = new Machine(prog, { set: () => {}, read });
  for (let i = 0; i < ms; i += 10) m.advance(10);
  return m;
}
const pinSpans = (log: Edge[], ...pins: string[]) => spans(log, pins).map((s) => [s.on, Math.round(s.ms)]);

describe('programs', () => {
  it.each(LANGS)('the ready Blink works (%s)', (lang) => {
    expect(pinSpans(run(lang, BLINK[lang], 4500).log, 'D13').slice(-4)).toEqual([['D13', 1000], ['', 1000], ['D13', 1000], ['', 1000]]);
  });
  it.each(LANGS)('every start program compiles (%s)', (lang) => {
    for (const c of MCU_LEVELS) expect(compileCode(lang, c.mcu!.start[lang]).error, c.id).toBeFalsy();
  });
  it('counts, decides and calls functions in C++', () => {
    const m = run('cpp', `int n = 0;
void flash(int times) { for (int i = 0; i < times; i++) { digitalWrite(8, HIGH); delay(100); digitalWrite(8, LOW); delay(100); } }
void setup() { pinMode(8, OUTPUT); }
void loop() { n += 1; if (n == 1 || n >= 3 && !(n > 3)) { flash(n); } delay(500); }`, 3000);
    expect(m.crash).toBeFalsy();
    expect(m.log.filter((e) => e.high)).toHaveLength(4);
  });
  it('counts, decides and calls functions in Python', () => {
    const m = run('py', `from machine import Pin
import time
led = Pin(8, Pin.OUT)
def flash(times):
    for i in range(times):
        led.value(1)
        time.sleep(0.1)
        led.value(0)
        time.sleep_ms(100)
n = 0
while True:
    n += 1
    if n == 1 or n == 3:
        flash(n)
    elif n == 2:
        pass
    time.sleep_ms(500)
`, 3000);
    expect(m.crash).toBeFalsy();
    expect(m.log.filter((e) => e.high)).toHaveLength(4);
  });
  it('an endless loop without a wait does not hang the game', () => {
    expect(run('cpp', 'void setup() { while (true) {} }\nvoid loop() {}', 100).running).toBe(true);
    expect(run('py', 'while True:\n    pass\n', 100).running).toBe(true);
  });
  it.each([
    ['cpp', 'void setup() {\n  pinMode(8, OUTPUT)\n}\nvoid loop() {}', 2],
    ['cpp', 'void setup() {}\nvoid loop() {\n  digitalwrite(8, HIGH);\n}', 3],
    ['cpp', 'void setup() {\n', undefined],
    ['cpp', 'void setup() {}', undefined],
    ['py', 'while True\n    pass\n', 1],
    ['py', 'if 1:\npass\n', 2],
    ['py', 'from machine import Pin\nled = Pin(8, Pin.OUT\n', 2],
  ] as [CodeLang, string, number | undefined][])('a mistake is found on its line (%s, %#)', (lang, text, line) => {
    const { error } = compileCode(lang, text);
    expect(error).toBeTruthy();
    if (line) expect(error!.line).toBe(line);
  });
  it('every word of the palette is known to its language', () => {
    for (const lang of LANGS) for (const w of Object.values(WORDS[lang])) {
      const code = w.text.replace('|', w.text.includes('range') || /NAME|n\||\)\||3\|/.test(w.text) ? '' : '8');
      const body = lang === 'cpp' ? (/^(const|int)/.test(code) ? `${code}\nvoid setup() {}\nvoid loop() {}` : `void setup() {}\nvoid loop() {\n${w.inline ? `if (${code}) {}` : code}\n}`) : `from machine import Pin\nfrom time import sleep_ms, ticks_ms\nled = Pin(8, Pin.OUT)\nbutton = Pin(2, Pin.IN)\n${code.replace('8led', 'led')}\n`;
      expect(compileCode(lang, body).error, `${lang} ${w.label}`).toBeFalsy();
    }
  });
});

describe('rhythm', () => {
  it('finds a pattern from any point in it', () => {
    const list = [{ on: 'a', ms: 10 }, { on: '', ms: 800 }, { on: 'a', ms: 205 }, { on: '', ms: 790 }, { on: 'a', ms: 200 }];
    expect(repeats(list, [{ on: 'a', ms: 200 }, { on: '', ms: 800 }])).toBe(true);
    expect(repeats(list, [{ on: 'a', ms: 400 }, { on: '', ms: 800 }])).toBe(false);
  });
});

describe('the board', () => {
  const bench = (parts: Part[], id = 'mcu-led'): Bench => new Bench(def(id), parts);
  const mode = (b: Bench): string => b.sim.mcu!.mode;
  it('runs from VIN and takes a likely current', () => {
    const b = bench(powerWires());
    b.run(0.2);
    expect(mode(b)).toBe('vin');
    expect(b.sim.mcu!.v5).toBeCloseTo(5, 1);
    expect(b.sim.mcu!.v3).toBeCloseTo(3.3, 1);
    expect(b.sim.batteryCurrent).toBeGreaterThan(0.03);
    expect(b.sim.batteryCurrent).toBeLessThan(0.08);
  });
  it('needs both wires, survives swapped ones, dies of 9 V on 5V', () => {
    expect(mode(bench([powerWires()[0]]))).toBe('off');
    const swapped = bench([wire('a', 'bn5', 'u:VIN'), wire('b', 'bp5', 'u:GND1')]).run(0.2);
    expect(mode(swapped)).toBe('off');
    expect(swapped.circuit.mcu!.dead).toEqual([]);
    const dead = bench([wire('a', 'bp5', 'u:5V'), wire('b', 'bn5', 'u:GND1')]).run(0.2);
    expect(dead.circuit.mcu!.dead).toContain('board');
  });
  it('the converter gives up when 5V is shorted, and comes back', () => {
    const b = bench([...powerWires(), wire('s', 'u:5V', 'u:GND1')]).run(0.2);
    expect(mode(b)).toBe('short');
    b.act(() => void b.circuit.parts.pop());
    b.run(0.2);
    expect(mode(b)).toBe('vin');
  });
  it('USB alone feeds it', () => {
    const b = bench([]);
    b.act(() => void (b.circuit.mcu!.usb = true));
    expect(mode(b)).toBe('usb');
    expect(b.sim.mcu!.v5).toBeCloseTo(4.7, 1);
  });
  it.each([[100, true], [220, true], [470, false], [1000, false]])('an LED with %d Ω: too much for the pin? %s', (ohms, over) => {
    const b = bench([...powerWires(), ...pinLed('D8', 8, 'red', ohms)]);
    b.desk!.upload('cpp', 'void setup() { pinMode(8, OUTPUT); digitalWrite(8, HIGH); }\nvoid loop() {}');
    b.run(0.3);
    expect(b.sim.led.get('D_D8')).toMatch(/lit|hot/);
    expect(b.sim.mcu!.pins.D8.i > 0.008).toBe(over);
    expect(b.goals().whole).toBe(!over);
  });
  it('a high pin straight to GND burns', () => {
    const b = bench([...powerWires(), wire('x', 'u:D8', 'u:GND1')]);
    b.desk!.upload('cpp', 'void setup() { pinMode(8, OUTPUT); digitalWrite(8, HIGH); }\nvoid loop() {}');
    b.run(0.3);
    expect(b.circuit.mcu!.dead).toContain('D8');
  });
  it('reads a floating pin at random, a pulled-up one for sure', () => {
    const count = (mode: string): number => {
      const b = bench(powerWires());
      b.desk!.upload('cpp', `void setup() { pinMode(2, ${mode}); pinMode(8, OUTPUT); }\nvoid loop() { digitalWrite(8, digitalRead(2)); delay(10); }`);
      return b.run(2).desk!.machine!.log.filter((e) => e.pin === 'D8').length;
    };
    expect(count('INPUT')).toBeGreaterThan(10);
    expect(count('INPUT_PULLUP')).toBeLessThan(3);
  });
  it('tells the bench about every change, also when the program reads a pin right after it', () => {
    const b = bench([...powerWires(), ...buttonD2()], 'mcu-button');
    b.desk!.upload('cpp', 'void setup() { pinMode(8, OUTPUT); pinMode(2, INPUT_PULLUP); }\nvoid loop() { digitalWrite(8, digitalRead(2)); delay(10); }');
    expect(b.desk!.advance(50)).toBe(true);
    b.step(1e-4);
    // The same value written again is no change: nothing to draw.
    expect(b.desk!.advance(50)).toBe(false);
    b.act(() => void (b.part('S1').closed = true));
    expect(b.desk!.advance(50)).toBe(true);
  });
  it('only wires go into its sockets, and only when it lies there', () => {
    const b = bench([]);
    expect(legsValid(b.circuit, 'wire', ['u:D8', 'a3'])).toBe(true);
    expect(legsValid(b.circuit, 'resistor', ['u:D8', 'a3'])).toBe(false);
    expect(legsValid({ ...b.circuit, mcu: undefined }, 'wire', ['u:D8', 'a3'])).toBe(false);
  });
});

describe('levels', () => {
  it('are in the game', () => {
    for (const c of MCU_LEVELS) expect(CHALLENGES[c.id]).toBe(c);
  });
  it('none is solved at the start', () => {
    for (const c of MCU_LEVELS) expect(new Bench(c, structuredClone(c.initial ?? [])).run(8).done(), c.id).toBe(false);
  });
  it.each(LANGS)('Wake it up: power, cable, upload, cable out (%s)', (lang) => {
    const c = def('mcu-wake');
    const b = new Bench(c, []);
    expect(b.goals()).toEqual({ power: false, usb: false, upload: false, alone: false });
    b.act(() => void b.circuit.parts.push(...powerWires())).run(0.2);
    expect(b.goals().power).toBe(true);
    b.act(() => void (b.circuit.mcu!.usb = true));
    expect(b.desk!.upload(lang, BLINK[lang])).toBeNull();
    b.run(4);
    expect(b.goals()).toMatchObject({ usb: true, upload: true, alone: false });
    b.act(() => void (b.circuit.mcu!.usb = false)).run(4);
    expect(b.done()).toBe(true);
    expect(c.hint(b.ctx()).level).toBe('good');
  });
  it('the program survives a power cut', () => {
    const b = new Bench(def('mcu-wake'), powerWires());
    b.desk!.upload('cpp', BLINK.cpp);
    b.run(1);
    const [vin] = b.circuit.parts.splice(0, 1);
    b.run(0.5);
    expect(b.desk!.machine).toBeNull();
    b.act(() => void b.circuit.parts.push(vin)).run(0.5);
    expect(b.desk!.machine!.running).toBe(true);
  });
  for (const lang of LANGS) for (const [id, s] of Object.entries(SOLUTIONS)) {
    it(`${id} can be solved (${lang})`, () => {
      const b = new Bench(def(id), s.parts());
      b.circuit.mcu!.usb = true;
      expect(b.desk!.upload(lang, s.code[lang])).toBeNull();
      b.run(1);
      if (id === 'mcu-button') {
        expect(b.goals()).toMatchObject({ held: true, on: false, off: false });
        b.act(() => void (b.part('S1').closed = true)).run(0.6);
        expect(b.goals()).toMatchObject({ on: true, off: false });
        b.act(() => void (b.part('S1').closed = false)).run(0.6);
      } else b.run(18);
      expect(b.goals()).toEqual(Object.fromEntries(def(id).goals.map((g) => [g.id, true])));
    });
  }
  it('the button read upside down, or left floating, does not pass', () => {
    const b = new Bench(def('mcu-button'), [...powerWires(), ...pinLed('D8', 8), ...buttonD2()]);
    b.desk!.upload('cpp', 'void setup() { pinMode(8, OUTPUT); pinMode(2, INPUT); }\nvoid loop() { digitalWrite(8, !digitalRead(2)); delay(5); }');
    b.run(1);
    expect(b.goals().held).toBe(false);
    b.desk!.upload('cpp', 'void setup() { pinMode(8, OUTPUT); pinMode(2, INPUT_PULLUP); }\nvoid loop() { digitalWrite(8, digitalRead(2)); delay(5); }');
    b.run(1).act(() => void (b.part('S1').closed = true)).run(1);
    expect(b.goals().on).toBe(false);
  });
  it('a traffic light with a gap, or with two lights at once, does not pass', () => {
    const s = SOLUTIONS['mcu-traffic'];
    for (const text of [s.code.cpp.replace('digitalWrite(GREEN, LOW);', ''), s.code.cpp.replace('delay(1000);\n  digitalWrite(YELLOW, LOW);', 'delay(1000);\n  digitalWrite(YELLOW, LOW);\n  delay(500);')]) {
      const b = new Bench(def('mcu-traffic'), s.parts());
      expect(b.desk!.upload('cpp', text)).toBeNull();
      expect(b.run(20).goals().cycle).toBe(false);
    }
  });
  it('hints lead somewhere from the empty desk on', () => {
    for (const c of MCU_LEVELS) expect(c.hint(new Bench(c, structuredClone(c.initial ?? [])).ctx()).text.length, c.id).toBeGreaterThan(20);
  });
});

describe('the sandbox', () => {
  const kit = sandboxKit(['mcu-led']);
  const save: SandboxSave = { battery: { volts: 9, rInternal: 0.5, plus: 'bp2', minus: 'bn3' }, parts: powerWires(), instrument: 'none', mcu: { ...freshBoard(), usb: true, mode: 'vin', pins: { D13: { mode: 'out', high: true } }, flash: { lang: 'cpp', text: BLINK.cpp } } };
  it('has the board once it has been met', () => {
    expect(kit.mcu).toBe(true);
    expect(sandboxKit(['first-light-led']).mcu).toBe(false);
  });
  it('keeps the board, its wires and its program in a project file', () => {
    const r = readSandboxProject(JSON.parse(JSON.stringify(sandboxProject(save))), kit);
    expect(r.save.mcu).toEqual({ usb: true, pins: {}, dead: [], flash: { lang: 'cpp', text: BLINK.cpp } });
    expect(r.save.parts.map((p) => p.legs)).toEqual(powerWires().map((p) => p.legs));
  });
  it('leaves out the board, and wires into it, for a player who has not met it', () => {
    const r = readSandboxProject(sandboxProject(save), sandboxKit(['first-light-led']));
    expect(r.save.mcu).toBeUndefined();
    expect(r.save.parts).toEqual([]);
  });
  it('a project that puts nonsense into the board does not get in', () => {
    const r = readSandboxProject({ parts: [{ kind: 'resistor', ohms: 100, label: 'R1', legs: ['u:D8', 'a3'] }], battery: { plus: 'u:VIN' }, mcu: { usb: 'yes', dead: ['D8', 'X9'], flash: { lang: 'basic', text: 'x' } } }, kit);
    expect(r.save.parts).toEqual([]);
    expect(r.save.battery.plus).toBe('bp2');
    expect(r.save.mcu).toEqual({ usb: false, pins: {}, dead: ['D8'] });
  });
});
