/** The PLC level of Modbus TCP (MBT-0-5): a program whose machine hangs on the network. The other levels: src/cabinet/modChallenges.ts. */

import type { KnowledgeCard } from '../challenge/challenges';
import { t } from '../i18n';
import { atSpeed } from '../net/devices';
import type { ElType } from './ladder';
import { quietChamber, vacuumChamber } from './netPlants';
import type { PlcChallengeDef } from './plcChallenges';
import type { Rig } from './rig';

const K_TABLE: KnowledgeCard = {
  title: t('The PLC’s table', 'Tabulka PLC'),
  html: t(
    '<p>A program works with <b>variables</b>, a device has only <b>registers</b>. Between them lies a table, one line for each variable: which device, which register, which bit. The PLC goes through it again and again, here ten times a second: it <b>reads</b> (function 03), runs the program, and <b>writes</b> (function 06).</p><p>In the program a line of the table is then just a name, <b>AtSpeed</b> or <b>Pump</b>, in ladder, in Structured Text and in function blocks alike.</p><p>If a device falls silent, its variables <b>keep the last value</b>. And the device keeps the last order.</p>',
    '<p>Program pracuje s <b>proměnnými</b>, zařízení má jen <b>registry</b>. Mezi nimi leží tabulka, jeden řádek pro každou proměnnou: které zařízení, který registr, který bit. PLC ji prochází pořád dokola, tady desetkrát za sekundu: <b>přečte</b> (funkce 03), provede program a <b>zapíše</b> (funkce 06).</p><p>V programu je pak z řádku tabulky obyčejné jméno, <b>AtSpeed</b> nebo <b>Pump</b>, stejně v žebříčku, ve strukturovaném textu i ve funkčních blocích.</p><p>Když zařízení zmlkne, jeho proměnné si <b>nechají poslední hodnotu</b>. A zařízení si nechá poslední povel.</p>',
  ),
  wiki: 'Polling_(computer_science)',
};
const K_BITS: KnowledgeCard = {
  title: t('Sixteen answers in one register', 'Šestnáct odpovědí v jednom registru'),
  html: t(
    '<p>Yes-or-no answers are packed together: a <b>status register</b> carries up to 16 of them, one in each <b>bit</b>. Bits count from 0, from the right.</p><table><tr><td>bit</td><td>3</td><td>2</td><td>1</td><td>0</td></tr><tr><td>worth</td><td>8</td><td>4</td><td>2</td><td>1</td></tr></table><p>A pump that says <b>3</b> has bits 0 and 1 set: 2 + 1. A pump that says <b>11</b> has bits 0, 1 and 3: 8 + 2 + 1.</p>',
    '<p>Odpovědi ano–ne se balí dohromady: jeden <b>stavový registr</b> jich unese až 16, v každém <b>bitu</b> jednu. Bity se počítají od 0, zprava.</p><table><tr><td>bit</td><td>3</td><td>2</td><td>1</td><td>0</td></tr><tr><td>váha</td><td>8</td><td>4</td><td>2</td><td>1</td></tr></table><p>Vývěva, která hlásí <b>3</b>, má nastavené bity 0 a 1: 2 + 1. Vývěva, která hlásí <b>11</b>, má bity 0, 1 a 3: 8 + 2 + 1.</p>',
  ),
  wiki: 'Status_register',
};
const K_PUMP: KnowledgeCard = {
  title: t('Manual: vacuum pump P1', 'Návod: vývěva P1'),
  html: t(
    '<p>IP address <b>192.168.1.41</b>. Reads with function 03, writes with 06. <b>Registers in this manual count from 1.</b></p><table><tr><td>1</td><td>control: 0 stop, 1 run</td><td>read, write</td></tr><tr><td>2</td><td>status: bit 0 running, bit 1 at full speed, bit 2 fault, bit 3 pressure below the limit</td><td>read</td></tr><tr><td>3</td><td>limit, 0.1 mbar (factory 100)</td><td>read, write</td></tr><tr><td>4</td><td>pressure in the chamber, 0.1 mbar</td><td>read</td></tr><tr><td>5</td><td>speed, rpm</td><td>read</td></tr></table><p class="muted">This pump exists only in the game. Real manuals look much the same.</p>',
    '<p>IP adresa <b>192.168.1.41</b>. Čte se funkcí 03, zapisuje funkcí 06. <b>Registry se v tomhle návodu počítají od 1.</b></p><table><tr><td>1</td><td>řízení: 0 stát, 1 běžet</td><td>čtení, zápis</td></tr><tr><td>2</td><td>stav: bit 0 běží, bit 1 plné otáčky, bit 2 porucha, bit 3 tlak pod mezí</td><td>čtení</td></tr><tr><td>3</td><td>mez, 0,1 mbar (z výroby 100)</td><td>čtení, zápis</td></tr><tr><td>4</td><td>tlak v komoře, 0,1 mbar</td><td>čtení</td></tr><tr><td>5</td><td>otáčky za minutu</td><td>čtení</td></tr></table><p class="muted">Tahle vývěva existuje jen ve hře. Skutečné návody vypadají hodně podobně.</p>',
  ),
  wiki: 'Vacuum_pump',
};
export const K_VALVE: KnowledgeCard = {
  title: t('Manual: valve Y1', 'Návod: ventil Y1'),
  html: t(
    '<p>IP address <b>192.168.1.40</b>. Reads with function 03, writes with 06. Registers count from 0. From closed to open it takes 4 s.</p><table><tr><td>0</td><td>setpoint, 0.1 % (0 to 1000)</td><td>read, write</td></tr><tr><td>1</td><td>position now, 0.1 %</td><td>read</td></tr><tr><td>2</td><td>who gives the orders: 0 the knob on the valve (after switching on), 1 the network</td><td>read, write</td></tr><tr><td>3</td><td>status: bit 0 closed, bit 1 fully open, bit 2 moving</td><td>read</td></tr></table><p>While register 2 is 0, a new setpoint is stored, but the valve follows its knob.</p><p class="muted">This valve exists only in the game. Real manuals look much the same.</p>',
    '<p>IP adresa <b>192.168.1.40</b>. Čte se funkcí 03, zapisuje funkcí 06. Registry se počítají od 0. Ze zavřené polohy do otevřené mu to trvá 4 s.</p><table><tr><td>0</td><td>žádaná poloha, 0,1 % (0 až 1000)</td><td>čtení, zápis</td></tr><tr><td>1</td><td>poloha teď, 0,1 %</td><td>čtení</td></tr><tr><td>2</td><td>kdo dává povely: 0 knoflík na ventilu (po zapnutí), 1 síť</td><td>čtení, zápis</td></tr><tr><td>3</td><td>stav: bit 0 zavřený, bit 1 úplně otevřený, bit 2 v pohybu</td><td>čtení</td></tr></table><p>Dokud je v registru 2 nula, nová žádaná poloha se uloží, ale ventil poslouchá svůj knoflík.</p><p class="muted">Tenhle ventil existuje jen ve hře. Skutečné návody vypadají hodně podobně.</p>',
  ),
  wiki: 'Control_valve',
};
const K_NO_ESTOP: KnowledgeCard = {
  title: t('Never the emergency stop', 'Nouzové zastavení nikdy'),
  html: t(
    '<p>A network cable gets pulled out, a switch loses power, a message comes late. For a pressure on a screen that does not matter. For a hand in a machine it does.</p><p>So an <b>emergency stop</b> and a guard never go over Modbus. They have wires of their own to a safety relay that cuts the power, whatever the network does. STOP in this level is an <b>ordinary</b> stop: it ends the work in the right order.</p>',
    '<p>Síťový kabel někdo vytáhne, switch přijde o napájení, zpráva dorazí pozdě. U tlaku na obrazovce to nevadí. U ruky ve stroji ano.</p><p>Proto <b>nouzové zastavení</b> ani kryt nikdy nejdou přes Modbus. Mají vlastní vodiče do bezpečnostního relé, které odpojí napájení, ať síť dělá cokoli. STOP v téhle úrovni je <b>obyčejné</b> zastavení: ukončí práci ve správném pořadí.</p>',
  ),
  wiki: 'Kill_switch',
};
const K_WATCHDOG: KnowledgeCard = {
  title: t('Watchdog', 'Watchdog, hlídací pes'),
  html: t(
    '<p>A device does the last thing it was told, for hours if need be. When the network falls silent, nobody is left to tell it to stop.</p><p>So many devices have a <b>watchdog</b>: a register with a time in seconds. Every message starts the time again; when it runs out, the device goes to its <b>safe state</b> by itself. From the factory it is mostly <b>0: off</b>, and nobody notices until the first cut cable.</p><table><tr><td>Y1, register <b>4</b> (counts from 0)</td><td>seconds of silence, then it shuts</td></tr><tr><td>P1, register <b>6</b> (its manual counts from 1)</td><td>seconds of silence, then it stops</td></tr></table><p>Mind the order: the valve must be shut before the pump stands still. So the valve waits a shorter time.</p>',
    '<p>Zařízení dělá to poslední, co mu kdo řekl, třeba celé hodiny. Když síť zmlkne, není nikdo, kdo by mu řekl, ať přestane.</p><p>Hodně zařízení má proto <b>watchdog</b>: registr s časem v sekundách. Každá zpráva spustí čas znovu; když vyprší, zařízení samo přejde do <b>bezpečného stavu</b>. Z výroby v něm bývá <b>0: vypnuto</b>, a nikdo si toho nevšimne, dokud někdo nepřeřízne kabel.</p><table><tr><td>Y1, registr <b>4</b> (počítá se od 0)</td><td>sekundy ticha, pak se zavře</td></tr><tr><td>P1, registr <b>6</b> (jeho návod počítá od 1)</td><td>sekundy ticha, pak se zastaví</td></tr></table><p>Pozor na pořadí: ventil musí být zavřený dřív, než se vývěva zastaví. Ventil proto čeká kratší dobu.</p>',
  ),
  wiki: 'Watchdog_timer',
};
const K_STALE: KnowledgeCard = {
  title: t('An old value looks like a new one', 'Stará hodnota vypadá jako nová'),
  html: t(
    '<p>When P1 stops answering, <b>AtSpeed</b> and <b>Vacuum</b> keep the value they had. The program sees a pump at full speed, though it may be standing in smoke.</p><p>But the PLC knows whether it got an answer. That knowledge is a variable too, here <b>Online</b>: 1 while P1 answers. The rule: <b>no value from the network counts without it</b>.</p><p><b>Online AND AtSpeed</b> opens the valve, <b>Online AND Vacuum</b> lights the lamp. And when Online is 0, somebody should be told.</p>',
    '<p>Když P1 přestane odpovídat, <b>AtSpeed</b> i <b>Vacuum</b> si nechají hodnotu, kterou měly. Program vidí vývěvu na plných otáčkách, i kdyby stála a kouřilo se z ní.</p><p>PLC ale ví, jestli dostalo odpověď. I to je proměnná, tady <b>Online</b>: 1, dokud P1 odpovídá. Pravidlo zní: <b>bez ní žádná hodnota ze sítě neplatí</b>.</p><p><b>Online AND AtSpeed</b> otevře ventil, <b>Online AND Vacuum</b> rozsvítí signálku. A když je Online 0, někdo by se to měl dozvědět.</p>',
  ),
  wiki: 'Fault_tolerance',
};
export const NET_CARDS = { K_VALVE, K_TABLE, K_BITS, K_PUMP, K_NO_ESTOP };

const go = (rig: () => Rig): Rig => rig().wait(300).tap('s1');
const down = (rig: () => Rig): Rig | null => {
  const r = go(rig);
  return r.until((x) => x.on(1), 30000) ? r : null;
};

/** `cards`, `base`: those of the ladder levels. */
export function netLevels(cards: Record<'K_PLC' | 'K_HOLD' | 'K_STOPNC', KnowledgeCard>, base: ElType[]): PlcChallengeDef[] {
  return [
    {
      id: 'mod-pump-down',
      title: t('Pump down', 'Odčerpat komoru'),
      brief: t(
        'Nobody will sit here with a laptop: PLC A1 takes over pump P1 and valve Y1. Wire A1 with START S1 (DI1), STOP S2 (DI2, NC) and the green lamp H1 (DO1), plug its network cable in, and fill in its table in the Network window from the two manuals. Then the program, in the language you like. START runs the pump; once it is at full speed, the valve opens. H1 lights while there is vacuum in the chamber. STOP shuts the valve first; the pump runs on until the valve is closed. If the pump loses its speed, the valve shuts too.',
        'Nikdo tu nebude sedět s notebookem: vývěvu P1 a ventil Y1 převezme PLC A1. Zapoj do A1 START S1 (DI1), STOP S2 (DI2, rozpínací) a zelenou signálku H1 (DO1), zapoj jeho síťový kabel a v okně Síť vyplň podle obou návodů jeho tabulku. Pak přijde program, v jazyce, který chceš. START rozběhne vývěvu; až bude na plných otáčkách, otevře se ventil. H1 svítí, když je v komoře vakuum. STOP nejdřív zavře ventil; vývěva běží dál, dokud se ventil nezavře. Když vývěva ztratí otáčky, ventil se zavře taky.',
      ),
      success: t('Three wires and one network cable run the whole chamber. The program knows nothing about registers: that is the table’s work, and only the table changes when somebody buys another pump.', 'Tři vodiče a jeden síťový kabel řídí celou komoru. Program o registrech nic neví: od toho je tabulka, a když někdo koupí jinou vývěvu, změní se jen ona.'),
      knowledge: [K_TABLE, K_BITS, K_PUMP, K_VALVE, K_NO_ESTOP, cards.K_PLC, cards.K_HOLD, cards.K_STOPNC],
      plant: vacuumChamber('vacuum-chamber'),
      pal: base,
      mem: true,
      words: ['assign', 'not', 'and', 'or', 'if', 'elsif', 'var'],
      fbs: ['in', 'out', 'not', 'and', 'or', 'sr', 'rs'],
      goals: [
        {
          label: t('START runs the pump. The valve stays shut until the pump is at full speed, then it opens.', 'START rozběhne vývěvu. Ventil zůstane zavřený, dokud vývěva nemá plné otáčky, pak se otevře.'),
          met: (rig) => {
            const r = rig().wait(300);
            if (r.m.run || r.m.sp) return false;
            r.tap('s1');
            return r.m.run === 1 && r.always((x) => x.m.run === 1 && (atSpeed({ speed: x.m.speed }) || x.m.sp === 0), 5000) && r.m.sp === 1000;
          },
        },
        {
          label: t('H1 lights once there is vacuum in the chamber, and not before.', 'H1 se rozsvítí, až je v komoře vakuum, dřív ne.'),
          met: (rig) => {
            const r = down(rig);
            return Boolean(r) && r!.m.p < 10.2 && r!.always((x) => x.on(1), 1000) && !r!.set('vent', 1).wait(1500).on(1);
          },
        },
        {
          label: t('STOP shuts the valve at once. The pump runs on until the valve is closed, then it stops; START works again.', 'STOP hned zavírá ventil. Vývěva běží, dokud se ventil nezavře, a pak se vypne; START zase funguje.'),
          met: (rig) => {
            const r = down(rig);
            if (!r) return false;
            r.tap('s2');
            if (r.m.sp || !r.m.run) return false;
            if (!r.always((x) => x.m.run === 1 || x.m.at <= 0, 6000) || r.m.run || r.m.bad) return false;
            // Stopped while still running up: the valve never opened, so the pump need not wait.
            const early = go(rig).wait(500).tap('s2').wait(300);
            return !early.m.run && !early.m.sp && r.tap('s1').wait(5000).m.sp === 1000;
          },
        },
        {
          label: t('The pump breaks down: the valve shuts before the pump stands still.', 'Porucha vývěvy: ventil se zavře dřív, než se vývěva zastaví.'),
          met: (rig) => {
            const r = down(rig);
            return Boolean(r) && r!.set('trip', 1).wait(1500).m.sp === 0 && !r!.wait(9000).m.bad;
          },
        },
      ],
      solve: '(DI1 | M1) DI2 = M1\nM1 AtSpeed = Valve\n(M1 | Pump !Closed) = Pump\nVacuum = DO1',
      also: {
        st: 'VAR\n  Run : BOOL;\nEND_VAR\nRun := (DI1 OR Run) AND DI2;\nValve := Run AND AtSpeed;\nPump := Run OR (Pump AND NOT Closed);\nDO1 := Vacuum;', // i18n-ignore (program text)
        fbd: 'b1 DI1 @0,0\nb2 DI2 @0,60\nb3 RS @120,20 b1 !b2\nb4 AtSpeed @120,100\nb5 AND @260,40 b3 b4\n=Valve @400,50 b5\nb7 Pump @0,180\nb8 Closed @0,240\nb9 AND @120,190 b7 !b8\nb10 OR @260,160 b3 b9\n=Pump @400,170 b10\nb12 Vacuum @260,260\n=DO1 @400,260 b12', // i18n-ignore (program text)
      },
    },
    {
      id: 'mod-cable-out',
      title: t('The cable comes out', 'Někdo vytáhne kabel'),
      brief: t(
        'The chamber of Pump down again, with its program in A1. It worked until a fork-lift tore off a network cable: the program still believed the pump was at full speed, and the pump and the valve still did what they had last been told. Teach both sides to notice silence. In the PLC’s table fill in the two watchdogs: Y1 shuts after 3 s, P1 stops after 5 s. In the program use Online, which is 1 while P1 answers: when P1 falls silent, the valve shuts, H1 goes dark, for nobody knows about the vacuum any more, and the yellow lamp H2 (DO2) lights.',
        'Zase komora z úrovně Odčerpat komoru, i s programem v A1. Fungovala, dokud vysokozdvižný vozík neutrhl síťový kabel: program pořád věřil, že vývěva má plné otáčky, a vývěva i ventil dělaly to, co slyšely naposled. Nauč obě strany všimnout si ticha. V tabulce PLC vyplň dva hlídací časy: Y1 se zavře po 3 s, P1 se zastaví po 5 s. V programu použij Online, které je 1, dokud P1 odpovídá: když P1 zmlkne, zavře se ventil, zhasne H1, protože o vakuu už nikdo nic neví, a rozsvítí se žlutá signálka H2 (DO2).',
      ),
      success: t('Now each side looks after itself: the PLC does not believe old numbers, and the devices do not obey an order whose giver is gone. Ask of every machine on a network: what does it do when the cable is out?', 'Teď se každá strana postará sama o sebe: PLC nevěří starým číslům a zařízení neposlouchají povel, jehož pán zmizel. U každého stroje na síti se ptej: co udělá, když kabel nebude?'),
      knowledge: [K_WATCHDOG, K_STALE, K_TABLE, K_PUMP, K_VALVE, K_NO_ESTOP, cards.K_PLC],
      plant: quietChamber('quiet-chamber'),
      pal: base,
      mem: true,
      words: ['assign', 'not', 'and', 'or', 'if', 'elsif', 'var'],
      fbs: ['in', 'out', 'not', 'and', 'or', 'sr', 'rs'],
      start: '(DI1 | M1) DI2 = M1\nM1 AtSpeed = Valve\n(M1 | Pump !Closed) = Pump\nVacuum = DO1',
      alsoStart: {
        st: 'VAR\n  Run : BOOL;\nEND_VAR\nRun := (DI1 OR Run) AND DI2;\nValve := Run AND AtSpeed;\nPump := Run OR (Pump AND NOT Closed);\nDO1 := Vacuum;', // i18n-ignore (program text)
        fbd: 'b1 DI1 @0,0\nb2 DI2 @0,60\nb3 RS @120,20 b1 !b2\nb4 AtSpeed @120,100\nb5 AND @260,40 b3 b4\n=Valve @400,50 b5\nb7 Pump @0,180\nb8 Closed @0,240\nb9 AND @120,190 b7 !b8\nb10 OR @260,160 b3 b9\n=Pump @400,170 b10\nb12 Vacuum @260,260\n=DO1 @400,260 b12', // i18n-ignore (program text)
      },
      goals: [
        {
          label: t('With every cable in, all works as before: START, vacuum with H1 lit, STOP shuts the valve first. H2 stays dark.', 'Když jsou všechny kabely zapojené, vše funguje jako dřív: START, vakuum a svítí H1, STOP nejdřív zavře ventil. H2 nesvítí.'),
          met: (rig) => {
            const r = down(rig);
            if (!r || !r.always((x) => x.on(1) && !x.on(2), 1000)) return false;
            r.tap('s2');
            return !r.m.sp && r.m.run === 1 && r.always((x) => (x.m.run === 1 || x.m.at <= 0) && !x.on(2), 6000) && !r.m.run && !r.m.bad;
          },
        },
        {
          label: t('P1’s cable is out: within a second the valve is shutting, H1 is dark and H2 lights. Even if P1 breaks down unseen, no oil gets into the chamber.', 'Kabel P1 je venku: do sekundy se ventil zavírá, H1 nesvítí a H2 ano. Ani když se P1 nepozorovaně porouchá, do komory se nedostane olej.'),
          met: (rig) => {
            const r = down(rig);
            if (!r) return false;
            r.set('cutP', 1).set('trip', 1).wait(1000);
            return r.m.sp === 0 && !r.on(1) && r.on(2) && r.always((x) => !x.m.bad, 9000);
          },
        },
        {
          label: t('A1’s cable is out: nobody gives orders any more. The valve shuts by itself, then the pump stops by itself.', 'Kabel A1 je venku: povely už nikdo nedává. Ventil se zavře sám a pak se sama zastaví vývěva.'),
          met: (rig) => {
            const r = down(rig);
            if (!r) return false;
            r.set('cutA', 1).wait(2000);
            return r.m.sp > 0 && r.m.run === 1 && r.always((x) => !x.m.bad, 12000) && !r.m.sp && !r.m.run && r.m.at <= 0;
          },
        },
      ],
      solve: '(DI1 | M1) DI2 = M1\nM1 Online AtSpeed = Valve\n(M1 | Pump !Closed) = Pump\nOnline Vacuum = DO1\n!Online = DO2',
      also: {
        st: 'VAR\n  Run : BOOL;\nEND_VAR\nRun := (DI1 OR Run) AND DI2;\nValve := Run AND Online AND AtSpeed;\nPump := Run OR (Pump AND NOT Closed);\nDO1 := Online AND Vacuum;\nDO2 := NOT Online;', // i18n-ignore (program text)
        fbd: 'b1 DI1 @0,0\nb2 DI2 @0,60\nb3 RS @120,20 b1 !b2\nb4 AtSpeed @120,100\nb14 Online @0,120\nb15 AND @240,100 b4 b14\nb5 AND @360,40 b3 b15\n=Valve @500,50 b5\nb7 Pump @0,200\nb8 Closed @0,260\nb9 AND @120,210 b7 !b8\nb10 OR @360,180 b3 b9\n=Pump @500,190 b10\nb12 Vacuum @240,280\nb16 AND @360,280 b12 b14\n=DO1 @500,290 b16\nb17 NOT @360,360 b14\n=DO2 @500,360 b17', // i18n-ignore (program text)
      },
    },
  ];
}
