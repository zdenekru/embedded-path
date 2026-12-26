/** Test questions of Motor Control, Machine Safety and Sensors. */

import { t } from '../i18n';
import { choice, nice, pick, type QuestionGen } from './quiz';

export const MOTOR_QUESTIONS: QuestionGen[] = [
  {
    id: 'mtr-inrush',
    make(rng) {
      const i = pick(rng, [2, 3.5, 5, 6.5, 8, 11]);
      const k = pick(rng, [5, 6, 7]);
      return {
        kind: 'number',
        prompt: t(`A motor’s nameplate says ${i} A. Started directly, it draws ${k} times that for a moment. How much is it?`, `Na štítku motoru je ${i} A. Při přímém rozběhu si na okamžik vezme ${k}krát tolik. Kolik to je?`),
        unit: 'A',
        answer: i * k,
        explain: t(`${k} × ${i} A = ${nice(i * k)} A. A C breaker lets this pass; it trips at once only at 5 to 10 times its rating.`, `${k} × ${i} A = ${nice(i * k)} A. Jistič C to pustí; hned vypne až při 5 až 10násobku své hodnoty.`),
      };
    },
  },
  {
    id: 'mtr-current',
    make(rng) {
      const p = pick(rng, [1.5, 2.2, 3, 4, 5.5]);
      const c = pick(rng, [0.8, 0.85]);
      const e = pick(rng, [0.8, 0.85]);
      const i = (p * 1000) / (Math.sqrt(3) * 400 * c * e);
      return {
        kind: 'number',
        prompt: t(`A three-phase motor gives ${p} kW at 400 V, with cos φ = ${c} and an efficiency of ${e * 100} %. What current does it draw in each phase?`, `Třífázový motor dává při 400 V výkon ${p} kW, cos φ = ${c} a účinnost ${e * 100} %. Jaký proud teče každou fází?`),
        unit: 'A',
        answer: i,
        explain: t(`I = P / (√3 · U · cos φ · η) = ${p * 1000} / (1.73 · 400 · ${c} · ${e}) ≈ ${nice(i)} A.`, `I = P / (√3 · U · cos φ · η) = ${p * 1000} / (1.73 · 400 · ${c} · ${e}) ≈ ${nice(i)} A.`),
      };
    },
  },
  {
    id: 'mtr-star-third',
    make(rng) {
      const i = pick(rng, [33, 48, 60, 75, 90, 120]);
      return {
        kind: 'number',
        prompt: t(`Started directly in delta, a motor draws ${i} A from the mains. How much does it draw when it starts in star?`, `Při přímém rozběhu v trojúhelníku bere motor ze sítě ${i} A. Kolik bere, když se rozbíhá ve hvězdě?`),
        unit: 'A',
        answer: i / 3,
        explain: t(`In star a third: ${i} / 3 = ${nice(i / 3)} A. The torque is a third too, so it must start without a load.`, `Ve hvězdě třetinu: ${i} / 3 = ${nice(i / 3)} A. Třetinový je i moment, takže se musí rozbíhat bez zátěže.`),
      };
    },
  },
  {
    id: 'mtr-star-volt',
    make: (rng) => choice(
      rng,
      t('A motor 400/690 V on a 400 V mains is switched to star. What voltage does each winding get?', 'Motor 400/690 V na síti 400 V je zapojený do hvězdy. Jaké napětí dostane každé vinutí?'),
      '230 V',
      ['400 V', '690 V', '133 V'],
      t('In star each winding lies between a phase and the common point: 400 V / √3 ≈ 230 V. In delta it gets the full 400 V.', 'Ve hvězdě leží vinutí mezi fází a společným bodem: 400 V / √3 ≈ 230 V. V trojúhelníku dostane plných 400 V.'),
    ),
  },
  {
    id: 'mtr-olr-set',
    make(rng) {
      const i = pick(rng, [5.6, 6.1, 6.5, 7.2]);
      return choice(rng, t(`The motor behind contactor KM1 has ${i} A on its nameplate. Where do you turn the dial of its overload relay?`, `Motor za stykačem KM1 má na štítku ${i} A. Kam nastavíš číselník jeho nadproudového relé?`), `${i} A`, [`${nice(i * 6)} A`, `${nice(i / 2)} A`, `${nice(i * 1.45)} A`], t('To the rated current of the motor. The start-up current does not trip it: it needs time to warm up.', 'Na jmenovitý proud motoru. Rozběhový proud ho nevypne: potřebuje čas, aby se ohřálo.'));
    },
  },
  {
    id: 'mtr-olr-breaks',
    make: (rng) => choice(
      rng,
      t('An overload relay such as the LRD12 trips. What does it open?', 'Nadproudové relé jako LRD12 vypne. Co rozpojí?'),
      t('Its contact 95-96 in the coil circuit; the contactor then cuts the motor', 'Svůj kontakt 95-96 v obvodu cívky; motor pak odpojí stykač'),
      [t('The three phases, inside itself', 'Tři fáze, přímo v sobě'), t('The breaker in front of it', 'Jistič před sebou'), t('Its contact 97-98', 'Svůj kontakt 97-98')],
      t('It cannot break the motor current. Forget 95-96 in the control circuit and it protects nothing. 97-98 closes and lights the lamp.', 'Proud motoru přerušit neumí. Když 95-96 v ovládání vynecháš, nechrání nic. 97-98 sepne a rozsvítí signálku.'),
    ),
  },
  {
    id: 'mtr-stations',
    make: (rng) => {
      const n = pick(rng, [2, 3, 4]);
      const stop = rng() < 0.5;
      const ser = t('All in series', 'Všechna do série');
      const par = t('All in parallel', 'Všechna paralelně');
      return choice(
        rng,
        stop ? t(`One motor, ${n} control stations. How do you connect the STOP buttons (NC)?`, `Jeden motor, ovládacích míst: ${n}. Jak zapojíš tlačítka STOP (rozpínací)?`) : t(`One motor, ${n} control stations. How do you connect the START buttons (NO)?`, `Jeden motor, ovládacích míst: ${n}. Jak zapojíš tlačítka START (spínací)?`),
        stop ? ser : par,
        [stop ? par : ser, t('Each one to a contactor of its own', 'Každé na vlastní stykač')],
        t('Any STOP must be able to break the circuit: series. Any START must be able to close it: parallel.', 'Obvod musí umět přerušit kterékoli STOP: série. Sepnout ho musí umět kterékoli START: paralelně.'),
      );
    },
  },
  {
    id: 'mtr-rotation',
    make: (rng) => {
      const [o, turns] = pick(rng, [['L2 L1 L3', true], ['L3 L2 L1', true], ['L1 L3 L2', true], ['L2 L3 L1', false], ['L3 L1 L2', false]] as const);
      const back = t('To the left', 'Doleva');
      const same = t('Still to the right', 'Pořád doprava');
      return choice(rng, t(`With L1 L2 L3 on U V W a motor turns right. Which way does it turn with ${o}?`, `S L1 L2 L3 na U V W se motor točí doprava. Kam se točí s ${o}?`), turns ? back : same, [turns ? same : back, t('Not at all', 'Vůbec se netočí')], t('Two phases swapped: the other way. All three moved round: the order is the same, so is the direction.', 'Dvě prohozené fáze: opačně. Všechny tři posunuté dokola: pořadí je stejné a směr taky.'));
    },
  },
  {
    id: 'mtr-interlock',
    make: (rng) => choice(
      rng,
      t('In a reversing starter both contactors pull in together. What happens?', 'V reverzačním stykačovém zapojení přitáhnou oba stykače naráz. Co se stane?'),
      t('A short circuit between two phases', 'Zkrat mezi dvěma fázemi'),
      [t('The motor stands still and hums', 'Motor stojí a bručí'), t('It turns at half speed', 'Točí se poloviční rychlostí'), t('Nothing, the first one wins', 'Nic, vyhraje první')],
      t('The swapped phases meet behind the contactors. That is why each coil goes through 21-22 of the other one.', 'Prohozené fáze se potkají za stykači. Proto každá cívka vede přes 21-22 toho druhého.'),
    ),
  },
  {
    id: 'mtr-feedback',
    make: (rng) => choice(
      rng,
      t('The PLC has DO1 = 1 for contactor KM1, but the input from KM1’s 13-14 stays 0. What do you know?', 'PLC má pro stykač KM1 DO1 = 1, ale vstup od kontaktu 13-14 KM1 zůstává 0. Co víš?'),
      t('KM1 was told to pull in, and did not', 'KM1 dostal povel přitáhnout, a nepřitáhl'),
      [t('The motor runs', 'Motor běží'), t('KM1 has welded', 'KM1 se svařil'), t('The program is in STOP', 'Program je ve STOP')],
      t('An output is only an order; the feedback is the answer. A welded contactor looks the other way round: output 0, input 1.', 'Výstup je jen povel, odpověď je zpětné hlášení. Svařený stykač vypadá opačně: výstup 0, vstup 1.'),
    ),
  },
  {
    id: 'mtr-power-cut',
    make: (rng) => {
      const sel = rng() < 0.5;
      const on = t('It starts by itself', 'Rozběhne se sám');
      const off = t('It waits for START', 'Čeká na START');
      return choice(
        rng,
        sel ? t('A motor’s contactor is switched by a selector, turned on. The power fails and comes back. What does the motor do?', 'Stykač motoru spíná zapnutý přepínač. Vypadne proud a zase přijde. Co udělá motor?') : t('A motor’s contactor holds itself in through its 13-14. The power fails and comes back. What does the motor do?', 'Stykač motoru se drží přes vlastní 13-14. Vypadne proud a zase přijde. Co udělá motor?'),
        sel ? on : off,
        [sel ? off : on, t('It turns the other way', 'Točí se opačně')],
        t('Self-holding forgets when the power goes, and that protects people. A selector does not forget.', 'Samodržení při výpadku zapomene, a tím chrání lidi. Přepínač nezapomíná.'),
      );
    },
  },
  {
    id: 'mtr-delta-plate',
    make: (rng) => {
      const [plate, ok] = pick(rng, [['400/690 V', true], ['230/400 V', false]] as const);
      const yes = t('Yes, it runs in delta at 400 V', 'Ano, v trojúhelníku běží na 400 V');
      const no = t('No, in delta its windings would get too much', 'Ne, v trojúhelníku by vinutí dostala moc');
      return choice(rng, t(`The mains is 400 V. May a motor marked Δ/Y ${plate} be started star-delta?`, `Síť má 400 V. Smí se motor se štítkem Δ/Y ${plate} rozbíhat hvězda-trojúhelník?`), ok ? yes : no, [ok ? no : yes, t('Only with a frequency converter', 'Jen s frekvenčním měničem')], t('The first number is the voltage of a winding, so of delta. It must be the voltage of the mains.', 'První číslo je napětí vinutí, tedy trojúhelníku. Musí se rovnat napětí sítě.'));
    },
  },
];

export const SAFETY_QUESTIONS: QuestionGen[] = [
  {
    id: 'saf-nc',
    make: (rng) => {
      const nc = rng() < 0.5;
      const stop = t('The machine stops', 'Stroj se zastaví');
      const on = t('It runs on, and STOP no longer works', 'Běží dál a STOP už nefunguje');
      return choice(
        rng,
        nc ? t('A STOP button with an NC contact stands in the coil circuit. Its wire breaks while the machine runs. What happens?', 'V obvodu cívky je tlačítko STOP s rozpínacím kontaktem. Za chodu se jeho vodič přetrhne. Co se stane?') : t('Somebody built STOP with an NO contact that pulls in a relay to stop the machine. Its wire breaks while the machine runs. What happens?', 'Někdo udělal STOP se spínacím kontaktem, který stroj zastaví přitažením relé. Za chodu se jeho vodič přetrhne. Co se stane?'),
        nc ? stop : on,
        [nc ? on : stop, t('The breaker trips', 'Vypadne jistič')],
        t('NC: a broken wire looks like a press. NO: nobody notices until the day the button is needed.', 'Rozpínací: přetržený vodič vypadá jako stisk. Spínací: nikdo si nevšimne až do dne, kdy je tlačítko potřeba.'),
      );
    },
  },
  {
    id: 'saf-count',
    make(rng) {
      const n = pick(rng, [2, 3, 4, 5]);
      const g = pick(rng, [1, 2, 3]);
      return {
        kind: 'number',
        prompt: t(`Emergency stops: ${n}, guard switches: ${g}, all with two contacts, all on one safety relay with two channels. How many contacts are in series in channel 1?`, `Nouzových zastavení: ${n}, spínačů krytů: ${g}, všechno po dvou kontaktech a na jednom bezpečnostním relé se dvěma kanály. Kolik kontaktů je v sérii v kanálu 1?`),
        unit: t('contacts', 'kontaktů'),
        answer: n + g,
        explain: t(`One contact of each in channel 1, the other in channel 2: ${n} + ${g} = ${n + g}.`, `Z každého jeden kontakt v kanálu 1 a druhý v kanálu 2: ${n} + ${g} = ${n + g}.`),
      };
    },
  },
  {
    id: 'saf-single',
    make: (rng) => choice(
      rng,
      t('The STOP circuit is perfect, yet once a year a machine does not stop. Which single part can do that?', 'Obvod STOP je bezchybný, a přesto se stroj jednou nezastaví. Která jediná součást to dokáže?'),
      t('The contactor: its main contacts have welded', 'Stykač: svařily se mu hlavní kontakty'),
      [t('The green START button: it is stuck open', 'Zelené tlačítko START: zaseklo se rozepnuté'), t('The coil: it has burnt out', 'Cívka: spálila se'), t('The fuse: it has blown', 'Pojistka: přepálila se')],
      t('Everything else on the list stops the machine. That is why a second contactor stands in series.', 'Všechno ostatní ze seznamu stroj zastaví. Proto stojí v sérii druhý stykač.'),
    ),
  },
  {
    id: 'saf-two-km',
    make: (rng) => choice(
      rng,
      t('Two contactors in series feed a motor. Where do their 21-22 contacts belong?', 'Motor napájejí dva stykače v sérii. Kam patří jejich kontakty 21-22?'),
      t('In series in the START path', 'Do série do cesty START'),
      [t('Parallel to START', 'Paralelně k START'), t('In series with the motor', 'Do série s motorem'), t('In series with STOP, for the whole run', 'Do série se STOP, po celou dobu chodu')],
      t('A welded contactor keeps its 21-22 open, so the machine will not start again. While it runs, both are open, so they may stand only in the START path.', 'Svařený stykač nechá 21-22 rozepnutý, takže stroj už se nerozběhne. Za chodu jsou oba rozepnuté, proto smějí být jen v cestě START.'),
    ),
  },
  {
    id: 'saf-reset',
    make: (rng) => {
      const [what, right] = pick(rng, [
        [t('Somebody twists the emergency stop back out. What should the machine do?', 'Někdo otočením uvolní nouzové zastavení. Co má stroj udělat?'), 0],
        [t('Somebody shuts the guard again. What should the machine do?', 'Někdo zase zavře kryt. Co má stroj udělat?'), 0],
      ] as const);
      const all = [t('Stay off until it is reset and started', 'Zůstat stát, dokud ho někdo neodblokuje a nespustí'), t('Carry on where it stopped', 'Pokračovat, kde přestal'), t('Start after 3 seconds', 'Rozjet se po 3 sekundách')];
      return choice(rng, what, all[right], all.filter((_, i) => i !== right), t('Letting go of a stop is not a command to start. The person may still have a hand inside.', 'Uvolnění zastavení není povel ke startu. Člověk může mít ruku ještě uvnitř.'));
    },
  },
  {
    id: 'saf-channels',
    make: (rng) => choice(
      rng,
      t('One of the two contacts of an emergency stop is stuck closed. The button is hit. What does the safety relay do?', 'Jeden ze dvou kontaktů nouzového zastavení zůstal zaseknutý sepnutý. Někdo na tlačítko udeří. Co udělá bezpečnostní relé?'),
      t('It drops out, and refuses the next reset', 'Odpadne a další reset odmítne'),
      [t('Nothing, it waits for both channels', 'Nic, čeká na oba kanály'), t('It drops out and resets as usual', 'Odpadne a odblokuje se jako vždycky'), t('It switches over to the good channel for good', 'Natrvalo přejde na dobrý kanál')],
      t('One channel is enough to stop. But the relay wants to see both open before it lets the machine start again: that finds the fault.', 'K zastavení stačí jeden kanál. Než ale relé stroj znovu pustí, chce vidět rozepnout oba: tak se porucha najde.'),
    ),
  },
  {
    id: 'saf-relay-pins',
    make: (rng) => {
      const [p, right] = pick(rng, [['S11-S12', 0], ['S21-S22', 1], ['Y1-Y2', 2], ['13-14', 3]] as const);
      const all = [t('The first contact of the emergency stop', 'První kontakt nouzového zastavení'), t('The second contact of the emergency stop', 'Druhý kontakt nouzového zastavení'), t('RESET and the 21-22 of the contactors', 'RESET a kontakty 21-22 stykačů'), t('The coil of a contactor', 'Cívka stykače')];
      return choice(rng, t(`What do you connect to ${p} of the safety relay?`, `Co zapojíš na ${p} bezpečnostního relé?`), all[right], all.filter((_, i) => i !== right), t('S11-S12 and S21-S22 are the channels, Y1-Y2 the start loop, 13-14 and its neighbours the safe outputs.', 'S11-S12 a S21-S22 jsou kanály, Y1-Y2 startovací smyčka, 13-14 a jeho sousedé bezpečné výstupy.'));
    },
  },
  {
    id: 'saf-plc',
    make: (rng) => choice(
      rng,
      t('May a guard be wired only to an ordinary PLC input, and the program stop the motor?', 'Smí být kryt zapojený jen na vstup obyčejného PLC a motor zastavovat program?'),
      t('No: an output transistor may fail shorted, or the program may hang', 'Ne: výstupní tranzistor se může porouchat do zkratu nebo program zamrznout'),
      [t('Yes, if the contact is NC', 'Ano, když je kontakt rozpínací'), t('Yes, if the program is short', 'Ano, když je program krátký'), t('No: a PLC cannot read NC contacts', 'Ne: PLC neumí číst rozpínací kontakty')],
      t('A safety relay (or a safety PLC) cuts the power by itself. The ordinary PLC is only told about it.', 'Proud bere bezpečnostní relé (nebo bezpečnostní PLC) samo. Obyčejné PLC se to jen dozví.'),
    ),
  },
  {
    id: 'saf-cheat',
    make: (rng) => choice(
      rng,
      t('Why do guard switches have a coded key or magnet?', 'Proč mají spínače krytů tvarovaný klíč nebo kódovaný magnet?'),
      t('So that nobody can fool them with a screwdriver or a piece of tape', 'Aby je nikdo neošálil šroubovákem nebo kouskem pásky'),
      [t('So that they carry more current', 'Aby snesly větší proud'), t('So that they work without a supply', 'Aby fungovaly bez napájení'), t('So that the door shuts more easily', 'Aby se dvířka lépe zavírala')],
      t('Defeated guards cause a good part of all machine accidents.', 'Obcházené kryty mají na svědomí pořádný kus úrazů u strojů.'),
    ),
  },
  {
    id: 'saf-forced',
    make: (rng) => choice(
      rng,
      t('An emergency stop has “positive opening”, an arrow in a circle. What does it mean?', 'Nouzové zastavení má „nucené rozpínání“, šipku v kroužku. Co to znamená?'),
      t('The button itself pushes the contact apart, even one that stuck', 'Tlačítko kontakt samo mechanicky roztrhne, i když se přilepil'),
      [t('A spring opens it', 'Rozepne ho pružina'), t('It opens when the power fails', 'Rozepne se při výpadku proudu'), t('It opens only once', 'Rozepne se jen jednou')],
      t('A spring may be too weak for a contact that has stuck. A rigid link from your palm to the contact is not.', 'Na přilepený kontakt může být pružina slabá. Pevné táhlo od tvé dlaně až ke kontaktu slabé není.'),
    ),
  },
  {
    id: 'saf-estop-colour',
    make: (rng) => choice(
      rng,
      t('What does an emergency stop look like?', 'Jak vypadá nouzové zastavení?'),
      t('A red mushroom on a yellow background that stays pressed', 'Červený hřib na žlutém podkladu, který zůstane stisknutý'),
      [t('A red mushroom on a grey background that springs back', 'Červený hřib na šedém podkladu, který se vrátí'), t('A yellow button marked STOP', 'Žluté tlačítko s nápisem STOP'), t('A red selector', 'Červený přepínač')],
      t('It latches, and somebody must twist or pull it out on purpose (ISO 13850).', 'Zaaretuje se a někdo ho musí úmyslně otočit nebo vytáhnout (ISO 13850).'),
    ),
  },
];

export const SENSOR_QUESTIONS: QuestionGen[] = [
  {
    id: 'sns-colours',
    make: (rng) => {
      const [c, right] = pick(rng, [[t('brown', 'hnědý'), 0], [t('blue', 'modrý'), 1], [t('black', 'černý'), 2]] as const);
      const all = ['+24 V', '0 V', t('The output', 'Výstup')];
      return choice(rng, t(`A sensor has a cable with three wires. Where does the ${c} one belong?`, `Snímač má třížilový kabel. Kam patří ${c} vodič?`), all[right], [...all.filter((_, i) => i !== right), 'PE'], t('Brown +24 V, blue 0 V, black the output: the same for every maker (IEC 60947-5-2).', 'Hnědá +24 V, modrá 0 V, černá výstup: stejně u všech výrobců (IEC 60947-5-2).'));
    },
  },
  {
    id: 'sns-pnp-npn',
    make: (rng) => {
      const pnp = rng() < 0.5;
      const src = t('It switches the output to +24 V', 'Spojí výstup s +24 V');
      const snk = t('It switches the output to 0 V', 'Spojí výstup s 0 V');
      return choice(rng, pnp ? t('What does a PNP sensor do when it sees something?', 'Co udělá snímač PNP, když něco vidí?') : t('What does an NPN sensor do when it sees something?', 'Co udělá snímač NPN, když něco vidí?'), pnp ? src : snk, [pnp ? snk : src, t('It opens the 24 V supply', 'Rozpojí napájení 24 V')], t('PNP gives plus, NPN gives minus. The load goes between the output and the other pole.', 'PNP dává plus, NPN dává minus. Zátěž patří mezi výstup a druhý pól.'));
    },
  },
  {
    id: 'sns-npn-load',
    make: (rng) => choice(
      rng,
      t('An NPN sensor is to pull in a 24 V relay. Where does the coil go?', 'Snímač NPN má přitáhnout relé na 24 V. Kam patří cívka?'),
      t('Between +24 V and the black wire', 'Mezi +24 V a černý vodič'),
      [t('Between the black wire and 0 V', 'Mezi černý vodič a 0 V'), t('Between the brown and the blue wire', 'Mezi hnědý a modrý vodič')],
      t('NPN pulls its output down to 0 V, so the coil waits on +24 V.', 'NPN stahuje výstup k 0 V, takže cívka čeká na +24 V.'),
    ),
  },
  {
    id: 'sns-which',
    make: (rng) => {
      const [what, right] = pick(rng, [
        [t('A steel cam passes 3 mm away, in oil and dirt', 'Ocelová vačka projíždí 3 mm daleko, v oleji a špíně'), 0],
        [t('Water behind the wall of a plastic tank', 'Voda za stěnou plastové nádrže'), 1],
        [t('Cartons crossing a belt, 2 m away', 'Krabice přejíždějící pás, 2 m daleko'), 2],
      ] as const);
      const all = [t('Inductive', 'Indukční'), t('Capacitive', 'Kapacitní'), t('Photoelectric', 'Optický')];
      return choice(rng, t(`${what}: which sensor?`, `${what}: který snímač?`), all[right], all.filter((_, i) => i !== right), t('Inductive: metal, close by. Capacitive: nearly anything, close by, even through plastic. Light: metres.', 'Indukční: kov, zblízka. Kapacitní: skoro cokoli, zblízka, i skrz plast. Světlo: metry.'));
    },
  },
  {
    id: 'sns-range',
    make(rng) {
      const s = pick(rng, [2, 4, 8, 10]);
      const [m, k] = pick(rng, [[t('brass', 'mosaz'), 0.5], [t('aluminium', 'hliník'), 0.4], [t('stainless steel', 'nerez'), 0.7]] as const);
      return {
        kind: 'number',
        prompt: t(`An inductive sensor sees steel at ${s} mm. The part is ${m}, reduction factor ${k}. How near must it come?`, `Indukční snímač vidí ocel na ${s} mm. Materiál dílu je ${m}, redukční činitel ${k}. Jak blízko musí být?`),
        unit: 'mm',
        answer: s * k,
        explain: t(`${s} mm × ${k} = ${nice(s * k)} mm. The rated distance holds for steel only.`, `${s} mm × ${k} = ${nice(s * k)} mm. Jmenovitá vzdálenost platí jen pro ocel.`),
      };
    },
  },
  {
    id: 'sns-limit-nc',
    make: (rng) => choice(
      rng,
      t('A limit switch should stop a belt at its end. Which contact goes into the coil circuit?', 'Koncový spínač má na konci zastavit pás. Který kontakt patří do obvodu cívky?'),
      t('NC, 21-22: a broken wire stops the belt too', 'Rozpínací 21-22: pás zastaví i přetržený vodič'),
      [t('NO, 13-14: it closes when the crate arrives', 'Spínací 13-14: sepne, když bedna dojede'), t('Either, it makes no difference', 'Kterýkoli, je to jedno')],
      t('What stops takes current away. NO is for reporting: it lights the lamp.', 'Co zastavuje, bere proud. Spínací je na hlášení: rozsvítí signálku.'),
    ),
  },
  {
    id: 'sns-light-dark',
    make: (rng) => choice(
      rng,
      t('A light barrier guards the way of a door. How should its output work, so that a torn cable stops the door as well?', 'Světelná závora hlídá cestu vrat. Jak má pracovat její výstup, aby vrata zastavil i přetržený kabel?'),
      t('On while the beam arrives; no signal means stop', 'Sepnutý, dokud paprsek dopadá; žádný signál znamená stůj'),
      [t('On while the beam is broken; a signal means stop', 'Sepnutý, když je paprsek přerušený; signál znamená stůj'), t('It does not matter, the lens tells', 'Na tom nezáleží, pozná se to na čočce')],
      t('Then a box, dirt and a torn cable all look the same: no signal.', 'Pak krabice, špína i přetržený kabel vypadají stejně: žádný signál.'),
    ),
  },
  {
    id: 'sns-sorting',
    make: (rng) => {
      const [i, c, right] = pick(rng, [[1, 1, 0], [0, 1, 1], [0, 0, 2]] as const);
      const all = [t('A metal part', 'Kovový díl'), t('A plastic part', 'Plastový díl'), t('No part', 'Žádný díl')];
      return choice(rng, t(`An inductive and a capacitive sensor sit side by side. The inductive one gives ${i}, the capacitive one ${c}. What is in front of them?`, `Vedle sebe sedí indukční a kapacitní snímač. Indukční dává ${i}, kapacitní ${c}. Co je před nimi?`), all[right], all.filter((_, k) => k !== right), t('Inductive sees only metal, capacitive sees both.', 'Indukční vidí jen kov, kapacitní obojí.'));
    },
  },
  {
    id: 'sns-count',
    make(rng) {
      const n = pick(rng, [4, 6, 8, 10, 12]);
      const ma = pick(rng, [10, 15, 20]);
      return {
        kind: 'number',
        prompt: t(`On one 24 V supply hang ${n} sensors, each draws ${ma} mA for itself. How much do they draw together?`, `Na jednom zdroji 24 V visí snímače, je jich ${n} a každý si pro sebe vezme ${ma} mA. Kolik berou dohromady?`),
        unit: 'mA',
        answer: n * ma,
        explain: t(`${n} × ${ma} mA = ${n * ma} mA, and what hangs on their outputs comes on top.`, `${n} × ${ma} mA = ${n * ma} mA a navíc to, co visí na jejich výstupech.`),
      };
    },
  },
  {
    id: 'sns-hysteresis',
    make: (rng) => choice(
      rng,
      t('Why does a tank have two level sensors, low and high, for one pump?', 'Proč má nádrž pro jedno čerpadlo dva snímače hladiny, dolní a horní?'),
      t('So that the pump does not switch on and off at every ripple', 'Aby čerpadlo nespínalo při každém zvlnění hladiny'),
      [t('Because one could be too weak for the pump', 'Protože jeden by byl na čerpadlo slabý'), t('So that it fills twice as fast', 'Aby se plnila dvakrát rychleji'), t('Because PNP sensors work only in pairs', 'Protože snímače PNP fungují jen ve dvojici')],
      t('It starts below the lower one and stops at the upper one. The gap between is called hysteresis.', 'Pod dolním se rozběhne a u horního zastaví. Té mezeře mezi nimi se říká hystereze.'),
    ),
  },
  {
    id: 'sns-plc-input',
    make: (rng) => {
      const pnp = rng() < 0.5;
      const a = t('PNP', 'PNP');
      const b = t('NPN', 'NPN');
      return choice(rng, pnp ? t('A PLC’s inputs have their common on 0 V and wait for +24 V. Which sensor fits straight in?', 'Vstupy PLC mají společnou svorku na 0 V a čekají na +24 V. Který snímač se hodí rovnou?') : t('A PLC’s inputs have their common on +24 V and wait to be pulled to 0 V. Which sensor fits straight in?', 'Vstupy PLC mají společnou svorku na +24 V a čekají, až je něco stáhne k 0 V. Který snímač se hodí rovnou?'), pnp ? a : b, [pnp ? b : a, t('Neither, a relay must come between', 'Žádný, musí mezi ně relé')], t('The sensor must supply the pole the input is waiting for: PNP the plus, NPN the minus.', 'Snímač musí dodat ten pól, na který vstup čeká: PNP plus, NPN minus.'));
    },
  },
];
