/**
 * The off-shoots of Modbus TCP. MBT-1 When It Goes Quiet: gauges that lie politely (its second level,
 * the cable that comes out, has a program: src/plc/netLevels.ts). MBT-2 TCP or UDP: a compressor that
 * speaks UDP only, a line that loses messages, an order carried out twice, two masters on one machine.
 */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { compWorld, gauges, linkUp, noteOk, parseIp, readKey, type NetNode, type NetState } from '../net/net';
import { BIN, K_FRAME, K_NO_LOCK, K_WRITE, Y1, near, note, noted, setup, sheet, write } from './modChallenges';
import type { CabinetState } from './model';
import type { CabinetChallengeDef, CabinetGoal } from './rlyChallenges';

/* ------------------------------------------------------------------ knowledge */

const K_STATUS: KnowledgeCard = {
  title: t('Manual: pressure gauge', 'Návod: snímač tlaku'),
  html: t(
    '<p>B1, B2, B3: addresses <b>192.168.1.61</b> to <b>.63</b>. Reads with function 03, registers count from 0.</p><table><tr><td>0</td><td>pressure, 0.01 bar</td></tr><tr><td>1</td><td>status: <b>bit 0 reading not valid</b>, bit 1 above the range, bit 2 powered</td></tr><tr><td>2</td><td>seconds since it was switched on</td></tr></table><p>While a reading is not valid, register 0 keeps the last good one.</p><p>Bit 0 is worth 1, bit 1 is worth 2, bit 2 is worth 4.</p><p class="muted">This gauge exists only in the game. Real manuals look much the same.</p>',
    '<p>B1, B2, B3: adresy <b>192.168.1.61</b> až <b>.63</b>. Čte se funkcí 03, registry se počítají od 0.</p><table><tr><td>0</td><td>tlak, 0,01 bar</td></tr><tr><td>1</td><td>stav: <b>bit 0 měření neplatí</b>, bit 1 nad rozsahem, bit 2 pod napětím</td></tr><tr><td>2</td><td>sekundy od zapnutí</td></tr></table><p>Dokud měření neplatí, zůstává v registru 0 poslední dobrá hodnota.</p><p>Bit 0 má váhu 1, bit 1 váhu 2, bit 2 váhu 4.</p><p class="muted">Tenhle snímač existuje jen ve hře. Skutečné návody vypadají hodně podobně.</p>',
  ),
  wiki: 'Pressure_measurement',
};
const K_HEARTBEAT: KnowledgeCard = {
  title: t('Heartbeat', 'Tlukot srdce'),
  html: t(
    '<p>An answer proves that the network part of a device is alive. The part that measures may have stopped long ago, and the last number stays in the register for ever.</p><p>Three questions to ask of each number:</p><ol><li>Did an answer come <b>at all</b>?</li><li>What does the <b>status register</b> say about it?</li><li>Does something <b>move</b>? A counter that grows every second is called a <b>heartbeat</b>. Read it twice: the same number means that the device inside stands still.</li></ol><p>A pressure that has not changed in the last digit for an hour is suspicious by itself.</p>',
    '<p>Odpověď dokazuje jen to, že žije síťová část zařízení. Ta, která měří, se mohla dávno zastavit, a poslední číslo zůstane v registru navždy.</p><p>U každého čísla se zeptej na tři věci:</p><ol><li>Přišla <b>vůbec</b> odpověď?</li><li>Co o něm říká <b>stavový registr</b>?</li><li>Hýbe se <b>něco</b>? Počítadlu, které každou sekundu povyroste, se říká <b>heartbeat</b>, tlukot srdce. Přečti ho dvakrát: stejné číslo znamená, že zařízení uvnitř stojí.</li></ol><p>Tlak, který se hodinu nezměnil ani na posledním místě, je podezřelý sám o sobě.</p>',
  ),
  wiki: 'Heartbeat_(computing)',
};
export const K_UDP: KnowledgeCard = {
  title: t('TCP and UDP', 'TCP a UDP'),
  html: t(
    '<p>The same Modbus message can travel in two ways.</p><table><tr><th>TCP</th><th>UDP</th></tr><tr><td>like a phone call: first <b>three packets</b> to connect</td><td>like a postcard: the question goes out at once</td></tr><tr><td>numbers everything, sends again what got lost</td><td>nobody looks after it</td></tr><tr><td>nobody listens: <b>refused</b>, you know at once</td><td>nobody listens: <b>silence</b></td></tr></table><p>Why UDP then? It is quick and small, and a new pressure comes in a moment anyway: an old one is not worth sending again. The bytes of the message stay the same.</p><p>The Modbus standard describes only TCP. UDP is an extra of some makers, so look in the <b>manual</b> which of them the device speaks. The port is mostly 502 too.</p>',
    '<p>Stejná zpráva Modbusu může cestovat dvěma způsoby.</p><table><tr><th>TCP</th><th>UDP</th></tr><tr><td>jako telefon: nejdřív <b>tři pakety</b> na spojení</td><td>jako pohlednice: dotaz jde rovnou</td></tr><tr><td>všechno čísluje, a co se ztratí, pošle znovu</td><td>nikdo se o ni nestará</td></tr><tr><td>nikdo neposlouchá: <b>odmítnuto</b>, víš to hned</td><td>nikdo neposlouchá: <b>ticho</b></td></tr></table><p>Tak proč UDP? Je rychlé a malé a nový tlak stejně za chvíli přijde: starý nemá cenu posílat znovu. Bajty zprávy zůstávají stejné.</p><p>Norma Modbusu popisuje jen TCP. UDP přidávají někteří výrobci, takže se podívej do <b>návodu</b>, čím zařízení mluví. Port bývá taky 502.</p>',
  ),
  wiki: 'User_Datagram_Protocol',
};
export const K_COMP: KnowledgeCard = {
  title: t('Manual: compressor C2', 'Návod: kompresor C2'),
  html: t(
    '<p>IP address <b>192.168.1.45</b>, Modbus over <b>UDP only</b>, port 502. Reads with function 03, writes with 06. Registers count from 0.</p><table><tr><td>0</td><td>pressure, 0.01 bar</td><td>read</td></tr><tr><td>1</td><td>oil temperature, 0.1 °C</td><td>read</td></tr><tr><td>2</td><td>hours until service</td><td>read</td></tr><tr><td>3</td><td>status bits</td><td>read</td></tr><tr><td>4</td><td>pressure to keep, 0.1 bar (40 to 100)</td><td>read, write</td></tr><tr><td>5</td><td>raise the pressure to keep by, 0.1 bar (1 to 20)</td><td>write</td></tr><tr><td>6</td><td>who gave the last order: last number of the IP address</td><td>read</td></tr><tr><td>7</td><td>takes orders only from this address (last number; 0 = from anyone)</td><td>read, write</td></tr></table><p class="muted">This compressor exists only in the game. Real manuals look much the same.</p>',
    '<p>IP adresa <b>192.168.1.45</b>, Modbus <b>jen přes UDP</b>, port 502. Čte se funkcí 03, zapisuje funkcí 06. Registry se počítají od 0.</p><table><tr><td>0</td><td>tlak, 0,01 bar</td><td>čtení</td></tr><tr><td>1</td><td>teplota oleje, 0,1 °C</td><td>čtení</td></tr><tr><td>2</td><td>hodin do servisu</td><td>čtení</td></tr><tr><td>3</td><td>stavové bity</td><td>čtení</td></tr><tr><td>4</td><td>tlak, který má držet, 0,1 bar (40 až 100)</td><td>čtení, zápis</td></tr><tr><td>5</td><td>zvýšit držený tlak o, 0,1 bar (1 až 20)</td><td>zápis</td></tr><tr><td>6</td><td>kdo dal poslední povel: poslední číslo IP adresy</td><td>čtení</td></tr><tr><td>7</td><td>povely bere jen z téhle adresy (poslední číslo; 0 = od kohokoli)</td><td>čtení, zápis</td></tr></table><p class="muted">Tenhle kompresor existuje jen ve hře. Skutečné návody vypadají hodně podobně.</p>',
  ),
  wiki: 'Air_compressor',
};
const K_RETRY: KnowledgeCard = {
  title: t('Lost and late', 'Ztracené a opožděné'),
  html: t(
    '<p>Over UDP the one who asks has to look after three things:</p><ol><li>A <b>timeout</b>: how long to wait. Our tool waits 500 ms.</li><li>A <b>repeat</b>: when nothing came, ask again, two or three times. Only then say “the device is silent”.</li><li>The <b>transaction number</b>: an answer can come after you gave it up. Whoever does not look at the number takes it for the answer to the <b>next</b> question, and from then on may be one behind all the time.</li></ol><p>The number is the first two bytes of every message, and the device sends it back unchanged. That is what it is there for.</p>',
    '<p>Přes UDP se ten, kdo se ptá, musí postarat o tři věci:</p><ol><li><b>Časový limit</b>: jak dlouho čekat. Náš nástroj čeká 500 ms.</li><li><b>Opakování</b>: když nic nepřišlo, zeptat se znovu, dvakrát nebo třikrát. Teprve pak říct „zařízení mlčí“.</li><li><b>Číslo transakce</b>: odpověď může přijít, až když už ji nikdo nečeká. Kdo se na číslo nedívá, vezme ji jako odpověď na <b>další</b> dotaz a od té chvíle může být pořád o jednu pozadu.</li></ol><p>Číslo jsou první dva bajty každé zprávy a zařízení ho pošle zpátky beze změny. Přesně na tohle tam je.</p>',
  ),
  wiki: 'Retransmission_(data_networks)',
};
const K_TWICE: KnowledgeCard = {
  title: t('What may be said twice', 'Co se smí říct dvakrát'),
  html: t(
    '<p>No answer came. Was the <b>order</b> lost, or only the <b>answer</b>? You cannot tell. If you repeat the order and the first one had arrived, it is carried out <b>twice</b>.</p><table><tr><th>Say it twice</th><th></th></tr><tr><td>“keep <b>6.5 bar</b>”</td><td>✓ still 6.5 bar</td></tr><tr><td>“raise it <b>by 0.5 bar</b>”</td><td>✗ raised by 1.0 bar</td></tr><tr><td>“valve <b>open</b>”</td><td>✓ still open</td></tr><tr><td>“<b>change over</b> the valve”</td><td>✗ back where it was</td></tr></table><p>An order that may be repeated without harm says <b>where to</b>, not <b>by how much</b>. The word for it is <b>idempotent</b>. If a device offers both, take the first kind; if it has only the second, read before you repeat.</p>',
    '<p>Odpověď nepřišla. Ztratil se <b>povel</b>, nebo jen <b>odpověď</b>? To nepoznáš. Když povel zopakuješ a ten první dorazil, provede se <b>dvakrát</b>.</p><table><tr><th>Řekni to dvakrát</th><th></th></tr><tr><td>„drž <b>6,5 bar</b>“</td><td>✓ pořád 6,5 bar</td></tr><tr><td>„přidej <b>0,5 bar</b>“</td><td>✗ přidá 1,0 bar</td></tr><tr><td>„ventil <b>otevřít</b>“</td><td>✓ pořád otevřený</td></tr><tr><td>„ventil <b>přepnout</b>“</td><td>✗ je zpátky, kde byl</td></tr></table><p>Povel, který jde bez škody zopakovat, říká <b>kam</b>, ne <b>o kolik</b>. Říká se mu <b>idempotentní</b>. Když zařízení nabízí obojí, vezmi ten první; když umí jen druhý, před opakováním si přečti, jak to je.</p>',
  ),
  wiki: 'Idempotence', // i18n-ignore (article name)
};
const K_MASTERS: KnowledgeCard = {
  title: t('One machine, one master', 'Jeden stroj, jeden pán'),
  html: t(
    '<p>Anybody on the network can write to a Modbus device, and <b>the last one wins</b>. If two programs each repeat their own order, the value jumps back and forth, and neither of them reports a fault: each one got its echo.</p><p>So it has to be settled <b>who gives orders</b>. All the others only read. Some devices help:</p><ul><li>they say <b>who</b> ordered last,</li><li>they take orders from <b>one address</b> only,</li><li>or they have a switch “local / network”, like valve Y1.</li></ul><p>This is order, not security: an address is easily faked. Against strangers a separate network and a firewall help.</p>',
    '<p>Do zařízení s Modbusem může zapisovat každý v síti a <b>platí to poslední</b>. Když dva programy opakují každý svůj povel, hodnota skáče sem a tam a ani jeden nehlásí chybu: každý dostal svou ozvěnu.</p><p>Musí se tedy určit, <b>kdo dává povely</b>. Všichni ostatní jen čtou. Některá zařízení pomůžou:</p><ul><li>řeknou, <b>kdo</b> dal povel naposled,</li><li>berou povely jen z <b>jedné adresy</b>,</li><li>nebo mají přepínač „místně / ze sítě“ jako ventil Y1.</li></ul><p>To je pořádek, ne bezpečnost: adresu jde snadno podvrhnout. Proti cizím pomáhá oddělená síť a firewall.</p>',
  ),
  wiki: 'Race_condition',
};

/* ------------------------------------------------------------------ shared pieces */

const LAN = '255.255.255.0';
export const C2: NetNode = { id: 'C2', name: 'C2', desc: t('compressor', 'kompresor'), model: 'comp', ip: '192.168.1.45', mask: LAN };
const OP1: NetNode = { id: 'OP1', name: 'OP1', desc: t('control room', 'velín'), model: 'station', ip: '192.168.1.20', mask: LAN };
const GAUGES: NetNode[] = [1, 2, 3].map((i) => ({ id: `B${i}`, name: `B${i}`, desc: t('gauge', 'snímač'), model: 'gauge', ip: `192.168.1.6${i}`, mask: LAN }));

const found = (label: string, ...keys: string[]): CabinetGoal => ({ label, met: (st) => keys.every((k) => st.net!.did.includes(k)) });
/** Some read that began at or before this register and reached it. */
const readOf = (net: NetState, node: string, addr: number): boolean => net.did.some((k) => {
  const m = /^(\S+) (\d+)\+(\d+) b/.exec(k);
  return Boolean(m) && m![1] === node && Number(m![2]) <= addr && addr < Number(m![2]) + Number(m![3]);
});
const lastNumber = (st: CabinetState): number => (parseIp(st.net!.pc.ip) ?? 0) & 255;

/* ------------------------------------------------------------------ MBT-1-1 */

const INVALID = note('invalid', t('Says itself that its reading is not valid: B', 'Samo hlásí, že měření neplatí: B'), '', (net, v) => v === gauges(net).invalid);
const FROZEN = note('frozen', t('Answers, but has frozen: B', 'Odpovídá, ale zamrzl: B'), '', (net, v) => v === gauges(net).frozen);
const BAR = note('bar', t('The real pressure', 'Skutečný tlak'), 'bar', (net, v) => near(gauges(net).bar, 0.05)(v));

const threeGauges: CabinetChallengeDef = {
  id: 'mod-old-numbers',
  title: t('Three gauges, one truth', 'Tři snímače, jedna pravda'),
  brief: t(
    'Three gauges, B1 to B3, sit on the same compressed-air pipe, so all of them should show the same pressure. They do not. All three answer, none reports an error on the network. Read registers 0 to 2 of each of them, a few times over, and find out which one admits that its reading is not valid, which one has frozen without noticing, and what the pressure really is.',
    'Na jednom potrubí se stlačeným vzduchem sedí tři snímače, B1 až B3, takže by měly ukazovat stejný tlak. Neukazují. Všechny tři odpovídají a žádný na síti nehlásí chybu. Přečti u každého registry 0 až 2, a to několikrát, a zjisti, který přiznává, že jeho měření neplatí, který zamrzl a neví o tom a jaký je tlak doopravdy.',
  ),
  success: t('Two of three numbers were worthless, and all of them looked good. An answer is not a measurement: ask for the status and look for a heartbeat.', 'Dvě čísla ze tří neměla žádnou cenu, a všechna vypadala dobře. Odpověď ještě není měření: ptej se na stav a hledej tlukot srdce.'),
  intro: {
    kicker: t('Modbus TCP · When It Goes Quiet', 'Modbus TCP · Když to ztichne'),
    headline: t('A number is not the truth', 'Číslo ještě není pravda'),
    body: t('A torn signal wire is easy to notice: the voltage is gone. A network hides it better. The register is still there, the last number is still in it, and the screen in the control room shows it in the same green as yesterday. Here you will learn to notice silence.', 'Přetržený signálový vodič se pozná snadno: zmizí napětí. Síť to schová líp. Registr tam pořád je, poslední číslo v něm taky a obrazovka ve velínu ho ukazuje stejně zeleně jako včera. Tady se naučíš všímat si ticha.'),
    tools: [t('Read every second: see whether a number moves', 'Čtení každou sekundu: uvidíš, jestli se číslo hýbe')],
    knowledge: [t('Status bits and heartbeat', 'Stavové bity a tlukot srdce'), t('Watchdog: a device that notices silence', 'Watchdog: zařízení, které si všimne ticha')],
  },
  knowledge: [K_STATUS, K_HEARTBEAT, K_FRAME],
  setup: setup({ nodes: GAUGES, cables: [['B1:lan', 'sw:1'], ['B2:lan', 'sw:2'], ['B3:lan', 'sw:3'], ['pc:lan', 'sw:5']], tool: { ip: GAUGES[0].ip, addr: 0, count: 1, fmt: 'u16' } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [INVALID, FROZEN, BAR], open: ['net'] },
  goals: [
    { label: t('Status and seconds read from all three gauges.', 'Stav i sekundy přečtené ze všech tří snímačů.'), met: (st) => GAUGES.every((g) => readOf(st.net!, g.id, 1) && readOf(st.net!, g.id, 2)) },
    noted(INVALID, t('In the notebook: the gauge whose status says that its reading is not valid.', 'V zápisníku: snímač, jehož stav říká, že měření neplatí.')),
    noted(FROZEN, t('In the notebook: the gauge that has frozen.', 'V zápisníku: snímač, který zamrzl.')),
    noted(BAR, t('In the notebook: the real pressure, in bar.', 'V zápisníku: skutečný tlak v barech.')),
  ],
  solve(st) {
    const net = st.net!;
    const g = gauges(net);
    net.did.push(...GAUGES.map((x) => readKey(x.id, 0, 3, 0)));
    write(st, INVALID, g.invalid);
    write(st, FROZEN, g.frozen);
    write(st, BAR, g.bar);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-2-1 */

export const HOURS = note('hours', t('C2: hours until service', 'C2: hodin do servisu'), 'h', (net, v) => v === compWorld(net).hours);
const HANDS = note('hands', t('Packets on the wire before a TCP question may leave', 'Paketů na drátě, než smí odejít dotaz po TCP'), '', (_net, v) => v === 3);

const udpHello: CabinetChallengeDef = {
  id: 'mod-udp-hello',
  title: t('Without knocking', 'Bez klepání'),
  brief: t(
    'Compressor C2 is on the switch, the laptop is in its network, ping says it is there, and still it refuses every question. Its manual is the first card under Knowledge: find out what it speaks and switch the Poll tool over. Read the hours until its service. Then ask valve Y1 in both ways and compare in Traffic what goes over the wire: one of them needs a few packets before the question may leave at all.',
    'Kompresor C2 je ve switchi, notebook v jeho síti, ping říká, že tam je, a přesto každý dotaz odmítne. Jeho návod je první karta ve Znalostech: zjisti, čím mluví, a přepni nástroj Dotaz. Přečti, kolik hodin zbývá do servisu. Pak se oběma způsoby zeptej ventilu Y1 a v Provozu na síti porovnej, co jde po drátě: jeden z nich potřebuje pár paketů, než dotaz vůbec smí odejít.',
  ),
  success: t('The same twelve bytes in another envelope. And you met the two ways to hear “no”: TCP says it at once, UDP says nothing at all.', 'Stejných dvanáct bajtů v jiné obálce. A znáš dva způsoby, jak zní „ne“: TCP to řekne hned, UDP neřekne vůbec nic.'),
  intro: {
    kicker: t('Modbus TCP · TCP or UDP', 'Modbus TCP · TCP, nebo UDP'),
    headline: t('Phone or postcard', 'Telefon, nebo pohlednice'),
    body: t('Until now every question went over TCP: somebody made the connection, counted the packets and sent again what was lost, and you never knew. Some equipment speaks Modbus over UDP. There nobody does it for you.', 'Dosud šel každý dotaz po TCP: někdo navázal spojení, počítal pakety a posílal znovu, co se ztratilo, a ty o tom nevíš. Některá zařízení ale mluví Modbusem po UDP. Tam to za tebe nikdo neudělá.'),
    tools: [t('Poll tool: TCP or UDP, ask again, check the number', 'Dotaz: TCP, nebo UDP, opakování, hlídání čísla')],
    knowledge: [t('What TCP does for you', 'Co za tebe dělá TCP'), t('Lost and late answers', 'Ztracené a opožděné odpovědi'), t('Which orders may be repeated', 'Které povely se smí opakovat')],
  },
  knowledge: [K_COMP, K_UDP, K_FRAME],
  setup: setup({ nodes: [C2, Y1], cables: [['C2:lan', 'sw:1'], ['Y1:lan', 'sw:2'], ['pc:lan', 'sw:5']], tool: { ip: C2.ip, addr: 0, count: 1, fmt: 'u16', proto: 'tcp' } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [HOURS, HANDS], open: ['net'] },
  goals: [
    found(t('C2 answered a question over UDP.', 'C2 odpověděl na dotaz po UDP.'), 'udp C2'),
    noted(HOURS, t('The hours until its service are in the notebook.', 'Hodiny do servisu jsou v zápisníku.')),
    found(t('Y1 answered a question over TCP.', 'Y1 odpověděl na dotaz po TCP.'), 'tcp Y1'),
    noted(HANDS, t('Found in Traffic: how many packets go over the wire before a TCP question may leave.', 'Nalezeno v Provozu na síti: kolik paketů projde po drátě, než smí odejít dotaz po TCP.')),
  ],
  solve(st) {
    const net = st.net!;
    net.tool.proto = 'udp';
    net.did.push('udp C2', 'tcp Y1'); // i18n-ignore (keys)
    write(st, HOURS, compWorld(net).hours);
    write(st, HANDS, 3);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-2-2 */

const badLine: CabinetChallengeDef = {
  id: 'mod-udp-lost',
  title: t('A bad line', 'Špatná linka'),
  brief: t(
    'The cable to C2 runs beside the motor cables, and every now and then a message gets lost or comes late. Press Read 20× and see what comes back. Look into Traffic at the answers with an exclamation mark: whose number do they carry? Then set the tool so that all twenty come back right: how many times it asks again, and whether it looks at the number. The cable itself is for another day.',
    'Kabel k C2 vede podél motorových kabelů a občas se nějaká zpráva ztratí nebo přijde pozdě. Zmáčkni Číst 20× a podívej se, co se vrátí. V Provozu na síti si prohlédni odpovědi s vykřičníkem: čí číslo nesou? Pak nastav nástroj tak, aby se všech dvacet vrátilo správně: kolikrát se zeptá znovu a jestli hlídá číslo. Samotný kabel počká na jindy.',
  ),
  success: t('A lost answer you notice. A late one looks quite healthy, and it is wrong. Repeats cure the first, the number cures the second, and over TCP you would have needed neither.', 'Ztracené odpovědi si všimneš. Opožděná vypadá úplně zdravě, a je špatně. Na první pomáhá opakování, na druhou číslo, a po TCP by nebylo potřeba ani jedno.'),
  knowledge: [K_RETRY, K_UDP, K_COMP],
  setup: setup({ nodes: [C2], cables: [['C2:lan', 'sw:1'], ['pc:lan', 'sw:5']], line: '..q..l...a..qq..l', tool: { ip: C2.ip, addr: 0, count: 2, fmt: 'u16', proto: 'udp' } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [], open: ['net'] },
  goals: [
    found(t('Seen in a run of 20: questions that got no answer.', 'V sérii 20 dotazů: některé zůstaly bez odpovědi.'), 'series lost'),
    found(t('Seen in a run of 20: an answer that belongs to an older question.', 'V sérii 20 dotazů: odpověď, která patří staršímu dotazu.'), 'series mixed'),
    found(t('A run of 20 over UDP with 20 right answers.', 'Série 20 dotazů po UDP a 20 správných odpovědí.'), 'series right'),
  ],
  solve(st) {
    const net = st.net!;
    Object.assign(net.tool, { again: 3, check: true });
    net.did.push('series lost', 'series mixed', 'series right'); // i18n-ignore (keys)
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-2-3 */

const ROSE = note('rose', t('Ordered once: +0.5 bar. It rose by', 'Povel jednou: +0,5 bar. Zvedlo se to o'), 'bar', (_net, v) => near(1, 0.001)(v));

const twice: CabinetChallengeDef = {
  id: 'mod-udp-twice',
  title: t('Said once, done twice', 'Řečeno jednou, provedeno dvakrát'),
  brief: t(
    'C2 keeps 6.0 bar and should keep 6.5. Its manual offers register 5: raise by. Read register 4 first, then write 5 into register 5: half a bar more. On this line the answer to an order always gets lost the first time, and the tool, set as you learnt it, asks again. Now read register 4. Note down by how much the pressure really rose, find the order that does no harm when it is said twice, and bring C2 to 6.5 bar.',
    'C2 drží 6,0 bar a má držet 6,5. Návod nabízí registr 5: zvýšit o. Nejdřív přečti registr 4, pak zapiš do registru 5 číslo 5: o půl baru víc. Na téhle lince se odpověď na povel napoprvé vždycky ztratí a nástroj, nastavený tak, jak už to znáš, se zeptá znovu. Teď přečti registr 4. Zapiš si, o kolik se tlak doopravdy zvedl, najdi povel, kterému nevadí, když zazní dvakrát, a nastav C2 na 6,5 bar.',
  ),
  success: t('“Keep 6.5” can be said a hundred times, “half a bar more” only once. With such orders a repeat is not help but damage: read first, then decide.', '„Drž 6,5“ se dá říct stokrát, „o půl baru víc“ jen jednou. U takových povelů není opakování pomoc, ale škoda: nejdřív čti, pak se rozhodni.'),
  knowledge: [K_TWICE, K_COMP, K_RETRY, K_WRITE],
  setup: setup({ nodes: [C2], cables: [['C2:lan', 'sw:1'], ['pc:lan', 'sw:5']], echoLost: true, tool: { ip: C2.ip, addr: 4, count: 1, fmt: 'u16', proto: 'udp', again: 1, check: true } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [ROSE], open: ['net'] },
  goals: [
    { label: t('Found out and written down: what became of one order “half a bar more”.', 'Zjištěno a zapsáno: co se stalo z jednoho povelu „o půl baru víc“.'), met: (st) => noteOk(st.net!, ROSE) && st.net!.did.includes('C2 sp 70') }, // i18n-ignore (a key)
    { label: t('C2 is told to keep 6.5 bar.', 'C2 má držet 6,5 bar.'), met: (st) => st.net!.comp?.sp === 65 },
    { label: t('Read back from register 4: 65.', 'Přečteno zpátky z registru 4: 65.'), met: (st) => st.net!.comp?.sp === 65 && st.net!.did.includes('C2 sp 65') }, // i18n-ignore (a key)
  ],
  solve(st) {
    const net = st.net!;
    net.comp = { sp: 65, by: 10, only: 0, t: 0 };
    net.did.push('C2 sp 60', 'C2 sp 70', 'C2 sp 65'); // i18n-ignore (keys)
    write(st, ROSE, 1);
    st.feed = true;
  },
};

/* ------------------------------------------------------------------ MBT-2-4 */

const WHO = note('who', t('The other master’s address: 192.168.1.', 'Adresa druhého pána: 192.168.1.'), '', (_net, v) => v === 20);

const masters: CabinetChallengeDef = {
  id: 'mod-two-masters',
  title: t('Two masters', 'Dva páni'),
  brief: t(
    'The workshop wants 6.5 bar from C2, to save power. You write it, C2 confirms, and a moment later it keeps 8.0 again. Nothing is broken: somebody else gives it orders too. Find out from C2 who it is. The control room must go on seeing the pressure, so its cable stays in. Settle it with C2’s own means: from now on it takes orders from your laptop only. Then set 6.5 bar and make sure that it still holds after a few seconds.',
    'Dílna chce od C2 6,5 bar, aby se šetřilo elektřinou. Zapíšeš to, C2 potvrdí a za chvilku drží zase 8,0. Nic není rozbité: povely mu dává ještě někdo jiný. Zjisti od C2, kdo to je. Velín musí tlak vidět dál, takže jeho kabel zůstane zapojený. Vyřeš to tím, co umí sám C2: odteď bere povely jen od tvého notebooku. Pak nastav 6,5 bar a přesvědč se, že to za pár sekund pořád platí.',
  ),
  success: t('Nobody made a mistake, and still it did not work: two orders, one machine. Before you write to a device for the first time, ask who else does.', 'Nikdo neudělal chybu, a přesto to nefungovalo: dva povely, jeden stroj. Než do zařízení poprvé něco zapíšeš, zeptej se, kdo další to dělá.'),
  knowledge: [K_MASTERS, K_COMP, K_WRITE, K_NO_LOCK],
  setup: setup({ nodes: [C2, OP1], cables: [['C2:lan', 'sw:1'], ['OP1:lan', 'sw:3'], ['pc:lan', 'sw:5']], tool: { ip: C2.ip, addr: 4, count: 1, fmt: 'u16', proto: 'udp', again: 2, check: true } }, true),
  bin: BIN,
  sch: sheet,
  net: { notes: [WHO], open: ['net'] },
  goals: [
    { label: t('Read from C2 and written down: who gives it orders besides you.', 'Přečteno z C2 a zapsáno: kdo mu kromě tebe dává povely.'), met: (st) => noteOk(st.net!, WHO) && st.net!.did.includes('C2 by 20') }, // i18n-ignore (a key)
    { label: t('C2 takes orders from your laptop only, and the control room is still plugged in.', 'C2 bere povely jen od tvého notebooku a velín je pořád zapojený.'), met: (st) => st.net!.comp?.only === lastNumber(st) && lastNumber(st) > 0 && linkUp(st.net!, st.setup.net!, 'OP1:lan', true) },
    { label: t('6.5 bar still holds more than three seconds after the order, read from register 4.', '6,5 bar platí i víc než tři sekundy po povelu, přečteno z registru 4.'), met: (st) => st.net!.comp?.sp === 65 && st.net!.did.includes('C2 keeps 65') }, // i18n-ignore (a key)
  ],
  solve(st) {
    const net = st.net!;
    net.comp = { sp: 65, by: 10, only: 10, t: 0 };
    net.did.push('C2 by 20', 'C2 keeps 65'); // i18n-ignore (keys)
    write(st, WHO, 20);
    st.feed = true;
  },
};

export const NET_CHALLENGES: CabinetChallengeDef[] = [threeGauges, udpHello, badLine, twice, masters];
