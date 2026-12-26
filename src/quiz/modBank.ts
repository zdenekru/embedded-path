/** Test questions of Modbus TCP. */

import { t } from '../i18n';
import { choice, nice, pick, type QuestionGen } from './quiz';

const hex4 = (x: number): string => x.toString(16).toUpperCase().padStart(4, '0').replace(/(..)(..)/, '$1 $2');

export const MODBUS_QUESTIONS: QuestionGen[] = [
  {
    id: 'mod-scale',
    make(rng) {
      const v = pick(rng, [187, 204, 219, 226, 238, 251, 263]);
      return {
        kind: 'number',
        prompt: t(`A manual says: register 49, temperature, Int*10. You read ${v}. How warm is it?`, `V návodu stojí: registr 49, teplota, Int*10. Přečteš ${v}. Jak je teplo?`),
        unit: '°C',
        answer: v / 10,
        tolerance: 0.001,
        explain: t(`The register holds ten times the value: ${v} / 10 = ${nice(v / 10)} °C.`, `V registru je desetinásobek hodnoty: ${v} / 10 = ${nice(v / 10)} °C.`),
      };
    },
  },
  {
    id: 'mod-negative',
    make(rng) {
      const v = pick(rng, [5, 12, 27, 38, 64, 105]);
      const raw = 65536 - v;
      return {
        kind: 'number',
        prompt: t(`An outdoor sensor gives the temperature as Int*10 with a sign. Shown without a sign, the register reads ${raw}. How many degrees below zero is it outside?`, `Venkovní snímač dává teplotu jako Int*10 se znaménkem. Bez znaménka je v registru ${raw}. Kolik stupňů pod nulou je venku?`),
        unit: '°C',
        answer: v / 10,
        tolerance: 0.001,
        explain: t(`Above 32767 the number is negative: ${raw} − 65536 = −${v}, divided by ten −${nice(v / 10)} °C, so ${nice(v / 10)} below zero.`, `Nad 32767 je číslo záporné: ${raw} − 65536 = −${v}, děleno deseti −${nice(v / 10)} °C, tedy ${nice(v / 10)} pod nulou.`),
      };
    },
  },
  {
    id: 'mod-base',
    make(rng) {
      const v = pick(rng, [50, 101, 257, 1001, 4150]);
      return {
        kind: 'number',
        prompt: t(`Your tool counts registers from 1. You type ${v}. Which address goes over the wire?`, `Tvůj nástroj počítá registry od 1. Napíšeš ${v}. Která adresa jde po drátě?`),
        unit: '',
        answer: v - 1,
        tolerance: 0,
        explain: t(`On the wire counting starts at 0, so the tool takes one away: ${v - 1}.`, `Na drátě se počítá od 0, takže nástroj jedničku ubere: ${v - 1}.`),
      };
    },
  },
  {
    id: 'mod-hex',
    make(rng) {
      const v = pick(rng, [49, 50, 100, 256, 300, 512]);
      return {
        kind: 'number',
        prompt: t(`In a question you see the start address ${hex4(v)} (hexadecimal). Which register is it, counted from 0?`, `V dotazu vidíš počáteční adresu ${hex4(v)} (šestnáctkově). Který je to registr, počítáno od 0?`),
        unit: '',
        answer: v,
        tolerance: 0,
        explain: t(`High byte times 256 plus low byte: ${v >> 8} · 256 + ${v & 255} = ${v}.`, `Horní bajt krát 256 plus dolní bajt: ${v >> 8} · 256 + ${v & 255} = ${v}.`),
      };
    },
  },
  {
    id: 'mod-bytes',
    make(rng) {
      const n = pick(rng, [1, 2, 3, 4, 6, 10]);
      return {
        kind: 'number',
        prompt: t(`How many registers do you ask for, if the answer carries ${n * 2} bytes of data?`, `O kolik registrů šlo v dotazu, když odpověď nese ${n * 2} ${n * 2 < 5 ? 'bajty' : 'bajtů'} dat?`),
        unit: '',
        answer: n,
        tolerance: 0,
        explain: t('A register has 16 bits, that is two bytes.', 'Registr má 16 bitů, to jsou dva bajty.'),
      };
    },
  },
  {
    id: 'mod-subnet',
    make(rng) {
      const k = pick(rng, [1, 5, 20]);
      const d = pick(rng, [50, 120, 213]);
      return choice(rng,
        t(`A device has the address 192.168.${k}.${d}, mask 255.255.255.0. Which address do you give your laptop?`, `Zařízení má adresu 192.168.${k}.${d}, masku 255.255.255.0. Jakou adresu dáš notebooku?`),
        `192.168.${k}.10`,
        [`192.168.${k}.${d}`, `192.168.${k + 1}.10`, '10.0.0.10'],
        t('The first three numbers must match, the last one must not: every device needs an address of its own.', 'První tři čísla se musí shodovat, poslední nesmí: každé zařízení potřebuje vlastní adresu.'));
    },
  },
  {
    id: 'mod-exception',
    make: (rng) => choice(rng,
      t('The device answers with exception 02. What do you know?', 'Zařízení odpoví výjimkou 02. Co z toho víš?'),
      t('Cable and IP address are right; the register does not exist', 'Kabel i IP adresa jsou správně; takový registr neexistuje'),
      [t('The cable is broken', 'Kabel je přerušený'), t('The laptop is in another network', 'Notebook je v jiné síti'), t('The device has no power', 'Zařízení nemá napájení')],
      t('It could only refuse because the question reached it.', 'Odmítnout mohlo jen proto, že k němu dotaz došel.')),
  },
  {
    id: 'mod-order',
    make: (rng) => choice(rng,
      t('Two registers hold a pressure as a float. In a chamber full of air you read 2.456e-41 mbar. What is wrong?', 'Ve dvou registrech je tlak jako float. V komoře plné vzduchu čteš 2.456e-41 mbar. Co je špatně?'),
      t('The two halves are swapped', 'Půlky jsou prohozené'),
      [t('The pump is too strong', 'Vývěva je moc silná'), t('The IP address is wrong', 'IP adresa je špatně'), t('The value must be divided by ten', 'Hodnota se musí vydělit deseti')],
      t('Modbus does not say which of two registers comes first. Try the other order; air must give about 1000 mbar.', 'Modbus neříká, který ze dvou registrů je první. Zkus druhé pořadí; vzduch musí dát asi 1000 mbar.')),
  },
  {
    id: 'mod-poe',
    make: (rng) => choice(rng,
      t('A sensor powered by PoE hangs on socket 5 of the switch, a socket without PoE. What happens?', 'Snímač napájený přes PoE visí na zásuvce 5 switche, která PoE nemá. Co se stane?'),
      t('It stays off: that socket carries only messages', 'Zůstane vypnutý: ta zásuvka přenáší jen zprávy'),
      [t('It works, but more slowly', 'Funguje, jen pomaleji'), t('It burns out', 'Shoří'), t('It works, but only for reading', 'Funguje, ale jen na čtení')],
      t('No power, no link light, no answer.', 'Bez napájení nesvítí spojení a nikdo neodpoví.')),
  },
  {
    id: 'mod-internet',
    make: (rng) => choice(rng,
      t('You want to look at the compressor from home. What is right?', 'Chceš se na kompresor podívat z domova. Co je správně?'),
      t('Come in through a VPN', 'Připojit se přes VPN'),
      [t('Open port 502 to the internet', 'Otevřít port 502 do internetu'), t('Open port 502, but keep the address secret', 'Otevřít port 502, ale adresu tajit'), t('Set a Modbus password', 'Nastavit v Modbusu heslo')],
      t('Modbus has no password: whoever reaches the device can use it. So nobody from outside may reach it.', 'Modbus žádné heslo nemá: kdo se k zařízení dostane, může ho používat. Zvenku se k němu proto nesmí dostat nikdo.')),
  },
  {
    id: 'mod-setpoint',
    make(rng) {
      const v = pick(rng, [15, 25, 35, 45, 70, 85]);
      return {
        kind: 'number',
        prompt: t(`A valve takes its setpoint in tenths of a percent. You want it ${v} % open. Which number do you write?`, `Ventil bere žádanou polohu v desetinách procenta. Chceš ho otevřít na ${v} %. Jaké číslo zapíšeš?`),
        unit: '',
        answer: v * 10,
        tolerance: 0,
        explain: t(`${v} % is ${v * 10} tenths of a percent.`, `${v} % je ${v * 10} desetin procenta.`),
      };
    },
  },
  {
    id: 'mod-status-bits',
    make(rng) {
      const set = pick(rng, [[0, 1], [0, 3], [1, 2], [0, 1, 3], [0, 2, 3], [1, 4]]);
      const sum = set.reduce((a, b) => a + (1 << b), 0);
      return {
        kind: 'number',
        prompt: t(`In a status register these bits are 1 and all others 0: ${set.join(', ')}. Bits count from 0. Which number do you read?`, `Ve stavovém registru jsou v jedničce tyto bity a ostatní v nule: ${set.join(', ')}. Bity se počítají od 0. Jaké číslo přečteš?`),
        unit: '',
        answer: sum,
        tolerance: 0,
        explain: t(`Bit 0 is worth 1, each next one twice as much: ${set.map((b) => 1 << b).join(' + ')} = ${sum}.`, `Bit 0 má váhu 1, každý další dvakrát větší: ${set.map((b) => 1 << b).join(' + ')} = ${sum}.`),
      };
    },
  },
  {
    id: 'mod-echo',
    make: (rng) => choice(rng,
      t('You write a setpoint with function 06 and the valve sends the same message back. What do you know for sure?', 'Funkcí 06 zapíšeš žádanou polohu a ventil pošle zpátky stejnou zprávu. Co víš jistě?'),
      t('The order has arrived', 'Povel dorazil'),
      [t('The valve has reached the position', 'Ventil dojel na polohu'), t('The valve is moving', 'Ventil se pohybuje'), t('The order was refused', 'Povel byl odmítnut')],
      t('The echo only confirms the write. Read the position back to see what the valve did.', 'Ozvěna jen potvrzuje zápis. Co ventil udělal, poznáš, až si přečteš polohu.')),
  },
  {
    id: 'mod-estop',
    make: (rng) => choice(rng,
      t('Which signal must never depend on Modbus?', 'Který signál nesmí nikdy záviset na Modbusu?'),
      t('The emergency stop', 'Nouzové zastavení'),
      [t('The operating hours', 'Provozní hodiny'), t('The setpoint of a valve', 'Žádaná poloha ventilu'), t('The pressure in a chamber', 'Tlak v komoře')],
      t('A cable can be pulled out and a message can get lost. The emergency stop has wires of its own to a safety relay.', 'Kabel jde vytáhnout a zpráva se může ztratit. Nouzové zastavení má vlastní vodiče do bezpečnostního relé.')),
  },
];
