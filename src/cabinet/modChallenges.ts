/**
 * Modbus TCP (MBT), built in the electrical cabinet with its Network window: MBT-0-1 cables and
 * addresses, MBT-0-2 the register that is one too high, MBT-0-3 a pressure in three registers,
 * MBT-0-4 writing to a valve.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { alive, linkUp, noteOk, plug, reach, readKey, world, type NetNode, type NetSetup, type NetState, type Note } from '../net/net';
import { K_VALVE } from '../plc/netLevels';
import { builder, type CabinetSetup, type CabinetState } from './model';
import type { PartType } from './parts';
import { BASIC_BIN, FEED_1, feed1, type CabinetChallengeDef, type CabinetGoal } from './rlyChallenges';
import type { SchLayout } from './schematicDraw';
import { TIDY, pre, type PrePart, type PreWire } from './shared';
import { tryOut } from './sim';

/* ------------------------------------------------------------------ knowledge */

export const K_ADDRESS: KnowledgeCard = {
  title: t('In the same network', 'Ve stejné síti'),
  html: t(
    '<p>Every device on a network has an <b>IP address</b> of its own: four numbers, such as 192.168.1.213. The <b>mask</b> says how much of it names the network. With 255.255.255.0 it is the first three numbers; the last one names the device.</p><table><tr><td>192.168.1.<b>10</b></td><td>same network</td></tr><tr><td>192.168.1.<b>213</b></td><td>same network</td></tr><tr><td>10.0.0.<b>25</b></td><td>another one: they do not hear each other</td></tr></table><p>A new device comes with a <b>factory address</b>, printed in its manual. You go to it, not it to you: give your laptop a free address in its network, never the very same one.</p>',
    '<p>Každé zařízení v síti má vlastní <b>IP adresu</b>: čtyři čísla, třeba 192.168.1.213. <b>Maska</b> říká, jak velký kus z ní pojmenovává síť. U 255.255.255.0 jsou to první tři čísla; poslední pojmenovává zařízení.</p><table><tr><td>192.168.1.<b>10</b></td><td>stejná síť</td></tr><tr><td>192.168.1.<b>213</b></td><td>stejná síť</td></tr><tr><td>10.0.0.<b>25</b></td><td>jiná síť: navzájem se neslyší</td></tr></table><p>Nové zařízení přijde s <b>tovární adresou</b>, najdeš ji v návodu. Jdeš ty za ním, ne ono za tebou: dej notebooku volnou adresu v jeho síti, nikdy ne úplně stejnou.</p>',
  ),
  wiki: 'Subnet', // i18n-ignore (article name)
};
export const K_POE: KnowledgeCard = {
  title: t('Switch and PoE', 'Switch a PoE'),
  html: t(
    '<p>A <b>switch</b> joins the network cables of everything in a cabinet and passes each message to the socket where its addressee lives. A light at the socket means a <b>link</b>: something awake is at the other end.</p><p>Our PLANET IGS-504HPT also sends <b>power</b> down the cable (PoE, IEEE 802.3af): a small sensor then needs no other wire. Only sockets <b>1 to 4</b> do that. Socket 5 carries messages only, for a laptop or the way to the rest of the plant.</p><p>From 24 V it makes the roughly 50 V that PoE needs by itself.</p>',
    '<p><b>Switch</b> spojuje síťové kabely od všeho v rozvaděči a každou zprávu pošle do té zásuvky, kde bydlí její adresát. Světýlko u zásuvky znamená <b>spojení</b>: na druhém konci je něco živého.</p><p>Náš PLANET IGS-504HPT posílá po kabelu i <b>napájení</b> (PoE, IEEE 802.3af): malý snímač pak nepotřebuje žádný další drát. Umí to jen zásuvky <b>1 až 4</b>. Zásuvka 5 přenáší jen zprávy, je pro notebook nebo na cestu do zbytku závodu.</p><p>Zhruba 50 V, které PoE potřebuje, si z 24 V vyrobí sám.</p>',
  ),
  wiki: 'Power_over_Ethernet',
};
export const K_MODBUS: KnowledgeCard = {
  title: t('Modbus: ask, and you get numbers', 'Modbus: zeptej se a dostaneš čísla'),
  html: t(
    '<p><b>Modbus</b> is from 1979 and it is everywhere: sensors, pumps, valves, compressors. One side asks, the other only answers. Inside each device is a table of numbered <b>registers</b>, each holding one 16-bit number, 0 to 65535.</p><p>A question says: <b>function</b> 03 (read), <b>from which register</b>, <b>how many</b>. That is all. What the number means is only in the <b>manual</b>. From the one of Web Sensor T3610:</p><table><tr><th>Register</th><th>Value</th><th>Type</th></tr><tr><td>49</td><td>temperature</td><td>Int*10</td></tr><tr><td>50</td><td>relative humidity</td><td>Int*10</td></tr><tr><td>53</td><td>dew point</td><td>Int*10</td></tr></table><p><b>Int*10</b>: a whole number, ten times too big. 215 is 21.5.</p>',
    '<p><b>Modbus</b> je z roku 1979 a je všude: snímače, vývěvy, ventily, kompresory. Jedna strana se ptá, druhá jen odpovídá. Uvnitř zařízení je tabulka očíslovaných <b>registrů</b> a v každém je jedno 16bitové číslo, 0 až 65535.</p><p>Dotaz říká: <b>funkce</b> 03 (číst), <b>od kterého registru</b>, <b>kolik</b>. Nic víc. Co to číslo znamená, je jen v <b>návodu</b>. Z návodu ke snímači Web Sensor T3610:</p><table><tr><th>Registr</th><th>Hodnota</th><th>Typ</th></tr><tr><td>49</td><td>teplota</td><td>Int*10</td></tr><tr><td>50</td><td>relativní vlhkost</td><td>Int*10</td></tr><tr><td>53</td><td>rosný bod</td><td>Int*10</td></tr></table><p><b>Int*10</b>: celé číslo, desetkrát větší. 215 je 21.5.</p>',
  ),
  wiki: 'Modbus', // i18n-ignore (article name)
};
export const K_ONE_OFF: KnowledgeCard = {
  title: t('Counted from 0 or from 1', 'Počítáno od 0, nebo od 1'),
  html: t(
    '<p>On the wire registers are counted <b>from 0</b>. Some manuals and tools do the same. Others count from 1, as people do, and quietly take one away before they send:</p><table><tr><th>You type</th><th>Tool from 0 sends</th><th>Tool from 1 sends</th></tr><tr><td>50</td><td>50</td><td>49</td></tr><tr><td>51</td><td>51</td><td>50</td></tr></table><p>The manual of T3610 warns of it in one sentence: the address “could be by 1 higher” depending on your library. Nothing reports the mistake: the neighbour has a number too, and it looks <b>quite believable</b>.</p><p>Two cures: read a value you can <b>check</b> some other way, and when in doubt look at the <b>bytes</b>.</p>',
    '<p>Na drátě se registry počítají <b>od 0</b>. Některé návody a nástroje to dělají taky tak. Jiné počítají od 1, jako lidi, a před odesláním potichu jedničku uberou:</p><table><tr><th>Napíšeš</th><th>Nástroj od 0 pošle</th><th>Nástroj od 1 pošle</th></tr><tr><td>50</td><td>50</td><td>49</td></tr><tr><td>51</td><td>51</td><td>50</td></tr></table><p>Návod k T3610 na to upozorňuje jednou větou: adresa může být podle knihovny o 1 vyšší. Chybu nic neohlásí: soused má taky nějaké číslo a vypadá <b>docela věrohodně</b>.</p><p>Dva léky: přečti hodnotu, kterou můžeš <b>ověřit</b> i jinak, a když si nejsi jistý, podívej se na <b>bajty</b>.</p>',
  ),
  wiki: 'Off-by-one_error',
};
export const K_FRAME: KnowledgeCard = {
  title: t('Twelve bytes', 'Dvanáct bajtů'),
  html: t(
    '<p>The whole question is 12 bytes, written in hexadecimal:</p><table><tr><td><code>00 01</code></td><td>transaction: a number, the answer repeats it</td></tr><tr><td><code>00 00</code></td><td>protocol, 0 = Modbus</td></tr><tr><td><code>00 06</code></td><td>length: 6 more bytes</td></tr><tr><td><code>01</code></td><td>unit</td></tr><tr><td><code>03</code></td><td>function: read</td></tr><tr><td><code>00 32</code></td><td>start address: 0x32 = 3 · 16 + 2 = <b>50</b></td></tr><tr><td><code>00 01</code></td><td>how many registers</td></tr></table><p>The device refuses by setting the top bit of the function (<code>83</code>) and adding a reason: <b>02</b> means “no such register”. A refusal is good news: the cable, the address and the device are all right.</p>',
    '<p>Celý dotaz má 12 bajtů, psaných šestnáctkově:</p><table><tr><td><code>00 01</code></td><td>transakce: číslo, odpověď ho zopakuje</td></tr><tr><td><code>00 00</code></td><td>protokol, 0 = Modbus</td></tr><tr><td><code>00 06</code></td><td>délka: ještě 6 bajtů</td></tr><tr><td><code>01</code></td><td>jednotka</td></tr><tr><td><code>03</code></td><td>funkce: číst</td></tr><tr><td><code>00 32</code></td><td>počáteční adresa: 0x32 = 3 · 16 + 2 = <b>50</b></td></tr><tr><td><code>00 01</code></td><td>kolik registrů</td></tr></table><p>Zařízení odmítne tak, že nastaví horní bit funkce (<code>83</code>) a přidá důvod: <b>02</b> znamená „takový registr tu není“. Odmítnutí je dobrá zpráva: kabel, adresa i zařízení jsou v pořádku.</p>',
  ),
  wiki: 'Hexadecimal', // i18n-ignore (article name)
};
export const K_NO_LOCK: KnowledgeCard = {
  title: t('No lock on the door', 'Dveře bez zámku'),
  html: t(
    '<p>Modbus asks for <b>no password</b> and hides nothing: whoever reaches the device may read it, and if it allows writing, may run it. It comes from a time when the only way in was a cable in a locked cabinet.</p><ul><li>Never let a Modbus device be reached <b>from the internet</b>. Port 502 is searched for day and night.</li><li>Keep machines in a <b>network of their own</b>, apart from the office, with a firewall between.</li><li>From elsewhere come in through a <b>VPN</b>.</li></ul>',
    '<p>Modbus nechce <b>žádné heslo</b> a nic neskrývá: kdo se k zařízení dostane, může z něj číst, a když dovolí zápis, může ho i ovládat. Pochází z doby, kdy dovnitř vedl jen kabel v zamčeném rozvaděči.</p><ul><li>Zařízení s Modbusem nesmí být dostupné <b>z internetu</b>. Port 502 někdo hledá ve dne v noci.</li><li>Stroje patří do <b>vlastní sítě</b>, oddělené od kanceláří firewallem.</li><li>Odjinud se připojuj přes <b>VPN</b>.</li></ul>',
  ),
  wiki: 'Industrial_control_system',
};
const K_FLOAT: KnowledgeCard = {
  title: t('A number too big for one register', 'Číslo, které se do registru nevejde'),
  html: t(
    '<p>A vacuum controller measures from 1000 mbar down to a thousandth of one. No “times ten” covers that, so it sends a <b>float32</b>: 32 bits, a number with a movable point, like 9.92 · 10² on a calculator. That takes <b>two registers</b>.</p><p>A device gives out a value of several registers in one piece only if you ask in <b>one question</b>. Read the halves one after the other and the pressure may have moved in between: half of the old number, half of the new.</p><p>From the manual of VACUU·SELECT: register <b>40912</b>, length <b>3</b>, actual pressure. Set to floating point, the first two registers carry the value and the third stays unused.</p>',
    '<p>Regulátor vakua měří od 1000 mbar až po tisícinu jednoho. Na to žádné „krát deset“ nestačí, a tak posílá <b>float32</b>: 32 bitů, číslo s pohyblivou čárkou, jako 9.92 · 10² na kalkulačce. To zabere <b>dva registry</b>.</p><p>Hodnotu z několika registrů dostaneš vcelku, jen když si o ni řekneš <b>jedním dotazem</b>. Když čteš půlky po sobě, tlak se mezitím mohl pohnout: půlka starého čísla, půlka nového.</p><p>Z návodu k VACUU·SELECT: registr <b>40912</b>, délka <b>3</b>, aktuální tlak. Při nastavení na pohyblivou čárku nesou hodnotu první dva registry a třetí zůstává nevyužitý.</p>',
  ),
  wiki: 'Single-precision_floating-point_format',
};
const K_ENDIAN: KnowledgeCard = {
  title: t('Which half comes first', 'Která půlka je první'),
  html: t(
    '<p>Modbus fixes the order of the two bytes in a register, but nobody fixed the order of <b>two registers</b>. Some makers send the high half first, some the low one. The example in the manual of VACUU·SELECT answers</p><p><code>00 00 &nbsp; 44 78 &nbsp; 80 00</code></p><p>and the value is 0x<b>4478 0000</b>: the low half came <b>first</b>. The other way round it would be 0x0000 4478, next to nothing.</p><p>How do you tell? Take a value you know. A chamber full of air must show about <b>1000 mbar</b>. If you get 2.456e-41, swap the halves. Beware of a number that is only slightly off: that is not the order, that is the wrong register.</p>',
    '<p>Modbus určuje pořadí dvou bajtů v registru, ale pořadí <b>dvou registrů</b> neurčil nikdo. Někteří výrobci posílají první horní půlku, jiní dolní. Příklad v návodu k VACUU·SELECT odpovídá</p><p><code>00 00 &nbsp; 44 78 &nbsp; 80 00</code></p><p>a hodnota je 0x<b>4478 0000</b>: dolní půlka přišla <b>první</b>. Obráceně by to bylo 0x0000 4478, skoro nic.</p><p>Jak to poznáš? Vezmi hodnotu, kterou znáš. Komora plná vzduchu musí ukázat asi <b>1000 mbar</b>. Když ti vyjde 2.456e-41, půlky prohoď. Pozor na číslo, které je jen trochu vedle: to není pořadím, to je špatný registr.</p>',
  ),
  wiki: 'Endianness', // i18n-ignore (article name)
};

/* ------------------------------------------------------------------ shared pieces */

export const COMET: NetNode = { id: 'B1', name: 'B1', desc: t('air in the hall', 'vzduch v hale'), model: 'comet', ip: '192.168.1.213', mask: '255.255.255.0' };
const VACUU: NetNode = { id: 'B2', name: 'B2', desc: t('vacuum chamber', 'vakuová komora'), model: 'vacuu', ip: '192.168.1.50', mask: '255.255.255.0' };

const SUPPLY: PrePart[] = [['F1', 'mcb1', 0, 30], ['G1', 'psu', 0, 60]];
const SUPPLY_W: PreWire[] = [['X1L.b', 'F1.1', 'black', 2.5], ['F1.2', 'G1.L', 'black', 1], ['G1.N', 'X1N.b', 'lblue', 1]];
export const setup = (net: NetSetup, ready: boolean): CabinetSetup => ({
  rails: 2, fuseA: 16, feedText: FEED_1, strips: [feed1()], loads: [], net,
  pre: ready
    ? pre([...SUPPLY, ['KF1', 'esw', 1, 40]], [...SUPPLY_W, ['G1.+', 'KF1.V1+', 'red', 1], ['G1.-', 'KF1.V1-', 'black', 1]])
    : pre(SUPPLY, SUPPLY_W),
});
export const BIN: PartType[] = ['mcb1', 'psu', 'esw', ...BASIC_BIN];
export const sheet: SchLayout = {
  title: t('=A1 Network', '=A1 Síť'),
  fixed: { X1L: { x: 80, y: 60, dir: 1 }, X1N: { x: 150, y: 60, dir: 1 }, X1PE: { x: 220, y: 60, dir: 1 } },
  slots: { mcb1: [{ x: 80, y: 140 }], psu: [{ x: 110, y: 255 }], esw: [{ x: 134, y: 360 }] },
  loads: {},
};

/** The switch has its 24 V once the feed is on. */
const swOn = (st: CabinetState): boolean => tryOut(st, []).st.devs.some((d) => d.type === 'esw' && d.st.lit);
const node = (st: CabinetState): NetNode => st.setup.net!.nodes[0];
export const near = (a: number, tol: number) => (v: number): boolean => Math.abs(v - a) <= tol + 1e-9;
/** Notes: each becomes a goal too. */
export const note = (id: string, label: string, unit: string, ok: (net: NetState, v: number) => boolean): Note => ({ id, label, unit, ok });
export const noted = (n: Note, label: string): CabinetGoal => ({ label, met: (st) => noteOk(st.net!, n) });
export const write = (st: CabinetState, n: Note, v: number): void => void (st.net!.notes[n.id] = String(v));
export const did = (label: string, node: string, addr: number, counts: number[], base: (0 | 1)[]): CabinetGoal => ({
  label, met: (st) => counts.some((c) => base.some((b) => st.net!.did.includes(readKey(node, addr, c, b)))),
});

/* ------------------------------------------------------------------ MBT-0-1 */

export const TEMP = note('temp', t('Temperature in the hall', 'Teplota v hale'), '°C', (net, v) => near(world(net).temp, 0.05)(v));

const hello: CabinetChallengeDef = {
  id: 'mod-hello',
  title: t('Is anybody there?', 'Je tam někdo?'),
  brief: t(
    'Sensor B1 hangs in the hall and measures the air: a Comet Web Sensor T3610 with a network socket and nothing else. Give the Ethernet switch its 24 V from G1. Then open the Network window: join B1 and the laptop to the switch, and give the laptop an address B1 can hear. B1 still has its factory address, 192.168.1.213. Ask it for register 49 and write down the temperature.',
    'V hale visí snímač B1 a měří vzduch: Comet Web Sensor T3610, který má síťovou zásuvku a nic jiného. Přiveď ethernetovému switchi 24 V z G1. Pak otevři okno Síť: připoj ke switchi B1 i notebook a dej notebooku adresu, na kterou B1 uslyší. B1 má pořád tovární adresu 192.168.1.213. Zeptej se ho na registr 49 a zapiš si teplotu.',
  ),
  success: t('Cable, power, address, question: always check them in this order. And 49 means temperature only because the manual says so.', 'Kabel, napájení, adresa, dotaz: kontroluj je vždycky v tomhle pořadí. A že 49 je teplota, víš jen z návodu.'),
  intro: {
    kicker: t('Automation · Modbus TCP', 'Automatizace · Modbus TCP'),
    headline: t('One cable, a hundred values', 'Jeden kabel, sto hodnot'),
    body: t('Until now every signal had a wire of its own. A vacuum pump or a compressor has dozens of values to tell: pressures, hours, faults. They all come over one network cable, as numbered registers. The device knows nothing about you and you know nothing about it; between you lies only its manual.', 'Dosud měl každý signál vlastní vodič. Vývěva nebo kompresor má ale co říct desítkami hodnot: tlaky, hodiny, poruchy. Všechny přijdou jedním síťovým kabelem jako očíslované registry. Zařízení o tobě nic neví a ty nevíš nic o něm; mezi vámi leží jen návod.'),
    tools: [t('The Network window: cables, addresses, the laptop', 'Okno Síť: kabely, adresy, notebook'), t('Poll tool: asks a device for its registers', 'Dotaz: zeptá se zařízení na registry'), t('Traffic: every byte that went over the wire', 'Provoz na síti: každý bajt, který prošel kabelem'), t('An Ethernet switch on the DIN rail', 'Ethernetový switch na DIN lištu')],
    knowledge: [t('Who hears whom on a network', 'Kdo koho v síti slyší'), t('Power over the network cable', 'Napájení po síťovém kabelu'), t('What a register is', 'Co je registr')],
  },
  knowledge: [K_ADDRESS, K_POE, K_MODBUS],
  setup: setup({ nodes: [COMET], pc: { ip: '10.0.0.25', mask: '255.255.255.0' } }, false),
  bin: BIN,
  sch: sheet,
  net: { notes: [TEMP], open: ['net', 'cab'] },
  goals: [
    { label: t('The Ethernet switch has 24 V.', 'Ethernetový switch má 24 V.'), met: swOn },
    { label: t('B1 and the laptop are plugged into the switch, and B1 has power.', 'B1 i notebook jsou zapojené do switche a B1 má napájení.'), met: (st) => swOn(st) && alive(st.net!, node(st), true) && linkUp(st.net!, st.setup.net!, 'pc:lan', true) },
    { label: t('The laptop has an address in B1’s network.', 'Notebook má adresu v síti B1.'), met: (st) => 'node' in reach(st.net!, st.setup.net!, swOn(st), node(st).ip) },
    noted(TEMP, t('The temperature from register 49 is in the notebook, in °C.', 'Teplota z registru 49 je v zápisníku, ve °C.')),
    ...TIDY,
  ],
  solve(st) {
    const b = builder(st);
    const k = b.put('esw', 1, 40);
    b.wire('G1.+', `${k.id}.V1+`, 'red', 1);
    b.wire('G1.-', `${k.id}.V1-`, 'black', 1);
    const net = st.net!;
    plug(net, 'B1:lan', 'sw:1');
    plug(net, 'pc:lan', 'sw:5');
    net.pc.ip = '192.168.1.10';
    Object.assign(net.tool, { ip: COMET.ip, addr: 49, count: 1 });
    write(st, TEMP, world(net).temp);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-0-2 */

const WIRE = note('wire', t('You typed 50. On the wire went', 'V nástroji 50, po drátě šlo'), '', (_net, v) => v === 49);
const RH = note('rh', t('Relative humidity', 'Relativní vlhkost'), '%', (net, v) => near(world(net).rh, 0.05)(v));

const oneTooHigh: CabinetChallengeDef = {
  id: 'mod-one-too-high',
  title: t('One too high', 'O jedničku vedle'),
  brief: t(
    'The paint shop needs 35 to 60 % humidity. A colleague read register 50 of B1, just as its manual says, and reports air as dry as a desert. Ask for 50 yourself and look in Traffic: which address really went over the wire? Then read the humidity properly in both ways: with the tool as the colleague left it, counting from 1, and with one that counts from 0.',
    'Lakovna potřebuje vlhkost 35 až 60 %. Kolega přečetl z B1 registr 50, přesně jak píše návod, a hlásí vzduch suchý jako na poušti. Zeptej se na 50 taky a podívej se do Provozu na síti: která adresa šla po drátě doopravdy? Pak přečti vlhkost správně oběma způsoby: s nástrojem, jak ho kolega nechal, tedy počítajícím od 1, a s takovým, který počítá od 0.',
  ),
  success: t('The device was right, the manual was right, the tool was right. They only counted from different numbers. The bytes do not argue.', 'Zařízení mělo pravdu, návod měl pravdu, nástroj taky. Jen každý počítal od jiného čísla. Bajty se nehádají.'),
  knowledge: [K_ONE_OFF, K_FRAME, K_NO_LOCK, K_MODBUS],
  setup: setup({ nodes: [COMET], cables: [['B1:lan', 'sw:1'], ['pc:lan', 'sw:5']], tool: { ip: COMET.ip, addr: 50, count: 1, base: 1 } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [WIRE, RH], open: ['net'] },
  goals: [
    { label: t('Found in Traffic: the address that went over the wire when you typed 50.', 'Nalezeno v Provozu na síti: adresa, která šla po drátě, když v nástroji stálo 50.'), met: (st) => noteOk(st.net!, WIRE) && st.net!.did.some((k) => k.startsWith('B1 49+') && k.endsWith('b1')) },
    did(t('The humidity read with the tool counting from 1.', 'Vlhkost přečtená nástrojem, který počítá od 1.'), 'B1', 50, [1], [1]),
    did(t('The humidity read with the tool counting from 0.', 'Vlhkost přečtená nástrojem, který počítá od 0.'), 'B1', 50, [1], [0]),
    noted(RH, t('The real humidity is in the notebook, in %.', 'Skutečná vlhkost je v zápisníku, v %.')),
  ],
  solve(st) {
    const net = st.net!;
    write(st, WIRE, 49);
    write(st, RH, world(net).rh);
    net.did.push(readKey('B1', 49, 1, 1), readKey('B1', 50, 1, 1), readKey('B1', 50, 1, 0));
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-0-3 */

const AIR = note('air', t('Pressure with air inside', 'Tlak se vzduchem uvnitř'), 'mbar', (net, v) => near(world(net).air, 0.5)(v));
const VAC = note('vac', t('Pressure once it stops falling', 'Tlak, až přestane klesat'), 'mbar', (net, v) => near(world(net).vac, 0.05)(v));

const threeRegisters: CabinetChallengeDef = {
  id: 'mod-three-registers',
  title: t('Three registers, one pressure', 'Tři registry, jeden tlak'),
  brief: t(
    'In the laboratory next door the controller VACUU·SELECT (B2) looks after a vacuum chamber. Its manual says: actual pressure in mbar, register 40912, length 3, and it is set to floating point. Read all three in one question and find the way to show them that makes sense: there is air in the chamber now, so you know roughly what to expect. Then start the pump, watch the pressure fall and write down where it stops. This tool counts from 0, like the manual.',
    'Ve vedlejší laboratoři hlídá vakuovou komoru regulátor VACUU·SELECT (B2). V návodu stojí: aktuální tlak v mbar, registr 40912, délka 3, a nastavený je na pohyblivou čárku. Přečti všechny tři jedním dotazem a najdi zobrazení, které dává smysl: v komoře je teď vzduch, takže zhruba víš, co čekat. Pak spusť vývěvu, sleduj, jak tlak klesá, a zapiš si, kde se zastavil. Tenhle nástroj počítá od 0, stejně jako návod.',
  ),
  success: t('You put a number together from pieces and knew it was right, because you knew the pressure of plain air. A value to check against is worth more than any manual.', 'Číslo složené z kousků, a přesto jisté, protože víš, jaký tlak má vzduch. Hodnota, podle které se dá výsledek ověřit, má větší cenu než každý návod.'),
  knowledge: [K_FLOAT, K_ENDIAN, K_FRAME],
  setup: setup({ nodes: [VACUU], cables: [['B2:lan', 'sw:1'], ['pc:lan', 'sw:5']], tool: { ip: VACUU.ip, addr: 0, count: 1 } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [AIR, VAC], open: ['net'] },
  goals: [
    did(t('All three registers of the pressure read in one question.', 'Všechny tři registry tlaku přečtené jedním dotazem.'), 'B2', 40912, [3], [0, 1]),
    noted(AIR, t('The pressure with air in the chamber is in the notebook, in mbar.', 'Tlak se vzduchem v komoře je v zápisníku, v mbar.')),
    noted(VAC, t('The lowest pressure the pump reaches is in the notebook, in mbar.', 'Nejnižší tlak, na který se vývěva dostane, je v zápisníku, v mbar.')),
  ],
  solve(st) {
    const net = st.net!;
    Object.assign(net.tool, { addr: 40912, count: 3, fmt: 'floatLH' });
    net.did.push(readKey('B2', 40912, 3, 0));
    write(st, AIR, world(net).air);
    write(st, VAC, world(net).vac);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-0-4 */

export const K_WRITE: KnowledgeCard = {
  title: t('Writing: the echo is not the deed', 'Zápis: ozvěna není čin'),
  html: t(
    '<p>Function <b>06</b> writes one register: its address and the new value. (Function 16 writes several at once.) The device answers with <b>the very same message</b>, byte for byte.</p><p>That echo says only: <i>your order has arrived</i>. Whether the valve moved, the echo does not know. So after each write <b>read back</b> what really happened: the position, not the setpoint.</p>',
    '<p>Funkce <b>06</b> zapíše jeden registr: jeho adresu a novou hodnotu. (Funkce 16 jich zapíše víc najednou.) Zařízení odpoví <b>úplně stejnou zprávou</b>, bajt po bajtu.</p><p>Ta ozvěna říká jen: <i>povel dorazil</i>. Jestli se ventil pohnul, ozvěna neví. Po každém zápisu si proto <b>přečti zpátky</b>, co se opravdu stalo: polohu, ne žádanou polohu.</p>',
  ),
  wiki: 'Modbus', // i18n-ignore (article name)
};
export const Y1: NetNode = { id: 'Y1', name: 'Y1', desc: t('valve', 'ventil'), model: 'valve', ip: '192.168.1.40', mask: '255.255.255.0' };
const REFUSED = note('refused', t('Asked for 120 %, Y1 answers with exception No.', 'Na žádost o 120 % odpoví Y1 výjimkou č.'), '', (_net, v) => v === 3);

const openValve: CabinetChallengeDef = {
  id: 'mod-open-valve',
  title: t('Open the valve', 'Otevři ventil'),
  brief: t(
    'Valve Y1 sits between the vacuum pump and the chamber, and it takes orders over the network. Open it to 60 %: with function 06 write the setpoint into register 0, in tenths of a percent. Then read register 1: is the valve really there? If it is not, its manual, the first card under Knowledge, says why. When it stands at 60 %, try to open it to 120 % and note down what it says to that.',
    'Ventil Y1 sedí mezi vývěvou a komorou a povely bere po síti. Otevři ho na 60 %: funkcí 06 zapiš do registru 0 žádanou polohu v desetinách procenta. Pak přečti registr 1: je tam ventil doopravdy? Jestli ne, jeho návod, první karta ve Znalostech, řekne proč. Až bude stát na 60 %, zkus ho otevřít na 120 % a zapiš si, co na to řekne.',
  ),
  success: t('It said yes, and did nothing: from now on you will always read back. And a number outside its range it refused by itself; not every device is so polite.', 'Řekl ano, a neudělal nic: odteď si polohu vždycky přečteš zpátky. A číslo mimo rozsah sám odmítl; tak slušné není každé zařízení.'),
  knowledge: [K_VALVE, K_WRITE, K_FRAME, K_NO_LOCK],
  setup: setup({ nodes: [Y1], cables: [['Y1:lan', 'sw:1'], ['pc:lan', 'sw:5']], tool: { ip: Y1.ip, addr: 0, count: 1, fmt: 'u16' } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [REFUSED], open: ['net'] },
  goals: [
    { label: t('The setpoint of Y1 is 60.0 %.', 'Žádaná poloha Y1 je 60,0 %.'), met: (st) => st.net!.valves?.Y1?.sp === 600 },
    { label: t('Y1 obeys the network.', 'Y1 poslouchá síť.'), met: (st) => st.net!.valves?.Y1?.ctl === 1 },
    { label: t('Read back from register 1: the valve really stands at 60.0 %.', 'Přečteno zpátky z registru 1: ventil opravdu stojí na 60,0 %.'), met: (st) => st.net!.did.includes('Y1 at 600') }, // i18n-ignore (a key)
    { label: t('Found out and written down: how Y1 refuses 120 %.', 'Zjištěno a zapsáno: jak Y1 odmítne 120 %.'), met: (st) => noteOk(st.net!, REFUSED) && st.net!.did.includes('Y1 no 0 ex3') },
  ],
  solve(st) {
    const net = st.net!;
    net.valves = { Y1: { sp: 600, ctl: 1, from: 600, t0: 0 } };
    net.did.push('Y1 at 600', 'Y1 no 0 ex3'); // i18n-ignore (a key)
    write(st, REFUSED, 3);
    st.feed = true;
  },
};

/** MBT-0-5 has a program: src/plc/netLevels.ts. The off-shoots: netChallenges.ts. */
export const MOD_CHALLENGES: CabinetChallengeDef[] = [hello, oneTooHigh, threeRegisters, openValve];
