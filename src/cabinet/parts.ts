/**
 * The electrical cabinet (Automation world): DIN-rail parts, wire colours and cross-sections,
 * with the rules a panel builder follows (IEC 60204-1, IEC 60445, DIN 46228-4).
 */

import { t } from '../i18n';

export type PartType = 'term' | 'termN' | 'termPE' | 'term4' | 'termN4' | 'termPE4' | 'jumper' | 'mcb3' | 'mcb3n' | 'mcb1' | 'mcb1c' | 'mcb1d' | 'rcd' | 'mpcb' | 'km' | 'relay' | 'relay24' | 'sel' | 'start' | 'stop' | 'lamp' | 'lampRed' | 'psu' | 'patron' | 'olr' | 'tmr' | 'srel' | 'esw';

export interface PartDef {
  /** Width on the rail, mm (one module = 18 mm); a comb bridge: per pole. */
  w: number;
  /** Device letter (IEC 81346): Q breaker, F control breaker, KM contactor, K relay (KT timer, KS safety relay, FT overload relay), S switch, H light, G power supply, X terminal. */
  prefix: string;
  name: string;
  spec: string;
  top: string[];
  bot: string[];
  /** Clamp range of the terminals, mm² (from the datasheet). */
  range: [number, number];
  /** A contactor's coil and auxiliary terminals are smaller than its main ones. */
  rangeCoil?: [number, number];
  /** Breakers: rated current (A) and trip curve. */
  rating?: number;
  curve?: string;
  /** Breakers: the short-circuit current it can still break, kA (Icn, EN 60898; Icu for a motor breaker). */
  icn?: number;
  /** A motor breaker or an overload relay: the range its thermal trip can be set to, A. */
  adjust?: [number, number];
  /** A motor breaker: its fixed magnetic trip, A (datasheet). */
  magnetic?: number;
  /** A residual-current device: its trip current, mA. */
  ma?: number;
  /** Eight terminals at each end, in two rows: the first half of `top` and `bot` sits further out. */
  rows?: boolean;
  /** What a terminal is printed as, where that differs from its key (an RCD's N poles). */
  labels?: Record<string, string>;
  /** The real product it is: maker, type as printed, order code, datasheet (PDF). */
  maker: string;
  pn: string;
  code: string;
  datasheet: string;
}

const DS_LTE = 'https://www.oez.cz/zbozi-prilohy/150926_LTE-MI01-2024-CZ.pdf';
const DS_OEZ_SW = 'https://www.oez.cz/zbozi-prilohy/150952_MSP_MSK_MST_MTX_MT2-MI01-2024-CZ.pdf';
const DS_MKA = 'https://www.oez.cz/zbozi-prilohy/150932_MKA-MI01-2024-CZ.pdf';
const DS_LTN = 'https://www.oez.cz/zbozi-prilohy/123599_LTN-MI01-2022_CZ_SK.pdf';
const DS_TOPJOB = 'https://hvssystem.com/documentations/Wago/TopJobs.pdf';
export const DS_PATRON = 'https://kb.unipi.technology/_media/en:files:products:unipi-patron-s107-product-datasheet-rev03-2021-en.pdf';
export const DS_ESW = 'https://www.planet.com.tw/storage/products/49510/EM-IGS-504HPT%28v3%29_IGS-614HPT%28v2%29_v3.2.pdf';
const DS_FINDER = 'https://cdn.findernet.com/app/uploads/S48EN.pdf';

/**
 * Every part is a real product, sold in Czech shops; widths and clamp ranges come from its
 * datasheet. Terminal numbers follow IEC 60947 (13-14, 21-22…) even where the maker prints
 * others (OEZ marks its push-buttons 1-2).
 */
export const PARTS: Record<PartType, PartDef> = {
  // WAGO TOPJOB S 2004: 6.2 mm, 0.5–6 mm² solid or fine-stranded, 0.5–4 mm² with an insulated ferrule.
  term: { w: 6.2, prefix: 'X', name: t('Terminal block, grey', 'Svorka, šedá'), spec: t('4 mm² · push-in · clamps 0.5–6 mm²', '4 mm² · push-in · svírá 0.5–6 mm²'), top: ['t'], bot: ['b'], range: [0.5, 6], maker: 'WAGO', pn: '2004-1201', code: '2004-1201', datasheet: 'https://datasheet.octopart.com/2004-1201-WAGO-datasheet-182466384.pdf' }, // i18n-ignore (brand names)
  termN: { w: 6.2, prefix: 'X', name: t('Terminal block, blue (N)', 'Svorka, modrá (N)'), spec: t('4 mm² · push-in · clamps 0.5–6 mm²', '4 mm² · push-in · svírá 0.5–6 mm²'), top: ['t'], bot: ['b'], range: [0.5, 6], maker: 'WAGO', pn: '2004-1204', code: '2004-1204', datasheet: 'https://datasheet.octopart.com/2004-1204-WAGO-datasheet-182466385.pdf' }, // i18n-ignore (brand names)
  termPE: { w: 6.2, prefix: 'X', name: t('PE terminal, green-yellow', 'Svorka PE, zelenožlutá'), spec: t('earths the rail · 0.5–6 mm²', 'uzemňuje lištu · 0.5–6 mm²'), top: ['t'], bot: ['b'], range: [0.5, 6], maker: 'WAGO', pn: '2004-1207', code: '2004-1207', datasheet: 'https://datasheet.octopart.com/2004-1207-WAGO-datasheet-182466386.pdf' }, // i18n-ignore (brand names)
  // Their 4-conductor siblings, 2004-14xx: the same 6.2 mm and the same jumper slots, but longer, with two clamps at each end. All four are one potential.
  term4: { w: 6.2, prefix: 'X', name: t('4-conductor block, grey', 'Čtyřvodičová svorka, šedá'), spec: t('4 clamps, all joined · 32 A · 0.5–6 mm²', '4 vývody, všechny spojené · 32 A · 0.5–6 mm²'), top: ['t', 't2'], bot: ['b', 'b2'], range: [0.5, 6], maker: 'WAGO', pn: '2004-1401', code: '2004-1401', datasheet: 'https://datasheet.octopart.com/2004-1401-WAGO-datasheet-13067606.pdf' }, // i18n-ignore (brand names)
  termN4: { w: 6.2, prefix: 'X', name: t('4-conductor block, blue (N)', 'Čtyřvodičová svorka, modrá (N)'), spec: t('4 clamps, all joined · 32 A · 0.5–6 mm²', '4 vývody, všechny spojené · 32 A · 0.5–6 mm²'), top: ['t', 't2'], bot: ['b', 'b2'], range: [0.5, 6], maker: 'WAGO', pn: '2004-1404', code: '2004-1404', datasheet: DS_TOPJOB }, // i18n-ignore (brand names)
  termPE4: { w: 6.2, prefix: 'X', name: t('4-conductor PE block', 'Čtyřvodičová svorka PE'), spec: t('4 clamps · earths the rail · 0.5–6 mm²', '4 vývody · uzemňuje lištu · 0.5–6 mm²'), top: ['t', 't2'], bot: ['b', 'b2'], range: [0.5, 6], maker: 'WAGO', pn: '2004-1407', code: '2004-1407', datasheet: DS_TOPJOB }, // i18n-ignore (brand names)
  // WAGO 2004-4xx push-in jumper: sits in the jumper slots of 2 to 10 neighbouring 2004 terminal blocks.
  jumper: { w: 6.2, prefix: '', name: t('Comb bridge', 'Hřebenový můstek'), spec: t('insulated · 32 A · 2 to 10 poles · joins neighbouring terminal blocks', 'izolovaný · 32 A · 2 až 10 pólů · spojí sousední svorky'), top: [], bot: [], range: [0, 0], maker: 'WAGO', pn: '2004-402…410', code: '2004-402…410', datasheet: 'https://datasheet.octopart.com/2004-1201-WAGO-datasheet-182466384.pdf' }, // i18n-ignore (brand names)
  mcb3: { w: 52.5, prefix: 'Q', name: t('Circuit breaker, 3-pole', 'Jistič, 3pólový'), spec: t('C16 · 6 kA · clamps 0.75–25 mm²', 'C16 · 6 kA · svírá 0.75–25 mm²'), top: ['1', '3', '5'], bot: ['2', '4', '6'], range: [0.75, 25], rating: 16, curve: 'C', icn: 6, maker: 'OEZ', pn: 'LTE-16C-3', code: 'OEZ:41945', datasheet: DS_LTE },
  mcb1: { w: 17.5, prefix: 'F', name: t('Circuit breaker, 1-pole', 'Jistič, 1pólový'), spec: t('B6 · guards the control circuit · 0.75–25 mm²', 'B6 · jistí ovládací obvod · 0.75–25 mm²'), top: ['1'], bot: ['2'], range: [0.75, 25], rating: 6, curve: 'B', icn: 6, maker: 'OEZ', pn: 'LTE-6B-1', code: 'OEZ:41876', datasheet: DS_LTE },
  mcb1c: { w: 17.5, prefix: 'Q', name: t('Circuit breaker 1-pole, motor', 'Jistič 1pólový, pro motor'), spec: t('C10 · guards a motor circuit · 0.75–25 mm²', 'C10 · jistí obvod motoru · 0.75–25 mm²'), top: ['1'], bot: ['2'], range: [0.75, 25], rating: 10, curve: 'C', icn: 6, maker: 'OEZ', pn: 'LTE-10C-1', code: 'OEZ:41891', datasheet: DS_LTE },
  // OEZ LTN: the 10 kA range, same widths and clamps as LTE.
  mcb3n: { w: 52.5, prefix: 'Q', name: t('Circuit breaker, 3-pole, 10 kA', 'Jistič, 3pólový, 10 kA'), spec: t('C16 · 10 kA · clamps 0.75–25 mm²', 'C16 · 10 kA · svírá 0.75–25 mm²'), top: ['1', '3', '5'], bot: ['2', '4', '6'], range: [0.75, 25], rating: 16, curve: 'C', icn: 10, maker: 'OEZ', pn: 'LTN-16C-3', code: 'OEZ:41789', datasheet: DS_LTN },
  mcb1d: { w: 17.5, prefix: 'Q', name: t('Circuit breaker 1-pole, D curve', 'Jistič 1pólový, charakteristika D'), spec: t('D10 · 10 kA · for a hard inrush · 0.75–25 mm²', 'D10 · 10 kA · na velký záběrový proud · 0.75–25 mm²'), top: ['1'], bot: ['2'], range: [0.75, 25], rating: 10, curve: 'D', icn: 10, maker: 'OEZ', pn: 'LTN-10D-1', code: 'OEZ:41672', datasheet: DS_LTN },
  // OEZ LFN: a residual-current device (RCCB) with no overcurrent trip of its own; 2 modules.
  rcd: { w: 35, prefix: 'Q', name: t('Residual-current device (RCD)', 'Proudový chránič'), spec: t('25 A · 30 mA · 2-pole, L 1-2, N N-N · no overcurrent trip · 0.75–25 mm²', '25 A · 30 mA · 2pólový, L 1-2, N N-N · nejistí proti nadproudu · 0.75–25 mm²'), top: ['1', '3'], bot: ['2', '4'], labels: { 3: 'N', 4: 'N' }, range: [0.75, 25], rating: 25, ma: 30, maker: 'OEZ', pn: 'LFN-25-2-030AC', code: 'OEZ:42409', datasheet: 'https://www.oez.cz/zbozi-prilohy/141061_LFN_MI01-2022-CZ.pdf' },
  // Schneider TeSys GV2ME10: thermal trip set on a dial, 4–6.3 A; magnetic trip fixed at 91 A.
  mpcb: { w: 45, prefix: 'Q', name: t('Motor circuit breaker', 'Motorový spouštěč'), spec: t('3-pole · thermal trip set 4–6.3 A · magnetic 91 A · 2.2 kW at 400 V · 1–4 mm²', '3pólový · tepelná spoušť nastavitelná 4–6.3 A · zkratová 91 A · 2.2 kW na 400 V · 1–4 mm²'), top: ['1', '3', '5'], bot: ['2', '4', '6'], range: [1, 4], rating: 6.3, icn: 100, adjust: [4, 6.3], magnetic: 91, maker: 'Schneider Electric', pn: 'GV2ME10', code: 'GV2ME10', datasheet: 'https://download.se.com/files?p_enDocType=Product+Data+Sheet&p_Doc_Ref=GV2ME10_DATASHEET_WW_en-GB&p_File_Name=GV2ME10_DATASHEET_WW_en-GB.pdf' }, // i18n-ignore (brand names)
  km: { w: 45, prefix: 'KM', name: t('Contactor', 'Stykač'), spec: t('coil 230 V AC · AC-1 25 A · 3 NO + 13-14 NO + 21-22 NC · clamps 1–4 mm²', 'cívka 230 V AC · AC-1 25 A · 3 spínací + 13-14 spínací + 21-22 rozpínací · svírá 1–4 mm²'), top: ['A1', '1', '3', '5', '13', '21'], bot: ['A2', '2', '4', '6', '14', '22'], range: [1, 4], maker: 'Schneider Electric', pn: 'LC1D09P7', code: 'LC1D09P7', datasheet: 'https://download.se.com/files?p_enDocType=Product+Data+Sheet&p_Doc_Ref=LC1D09P7_DATASHEET_WW_en-GB&p_File_Name=LC1D09P7_DATASHEET_WW_en-GB.pdf' }, // i18n-ignore (brand names)
  relay: { w: 15.8, prefix: 'K', name: t('Interface relay 230 V AC', 'Vazební relé 230 V AC'), spec: t('coil 230 V AC · 1 change-over, 10 A · 0.5–4 mm²', 'cívka 230 V AC · 1 přepínací, 10 A · 0.5–4 mm²'), top: ['A1', '11'], bot: ['A2', '12', '14'], range: [0.5, 4], maker: 'Finder', pn: '48.31.8.230.0060', code: '48.31.8.230.0060', datasheet: DS_FINDER }, // i18n-ignore (brand names)
  relay24: { w: 15.8, prefix: 'K', name: t('Interface relay 24 V DC', 'Vazební relé 24 V DC'), spec: t('coil 24 V DC · 1 change-over, 10 A, 230 V · 0.5–4 mm²', 'cívka 24 V DC · 1 přepínací, 10 A, 230 V · 0.5–4 mm²'), top: ['A1', '11'], bot: ['A2', '12', '14'], range: [0.5, 4], maker: 'Finder', pn: '48.31.7.024.0050', code: '48.31.7.024.0050', datasheet: DS_FINDER }, // i18n-ignore (brand names)
  sel: { w: 52, prefix: 'S', name: t('Rotary switch 0–I', 'Otočný vypínač 0–I'), spec: t('cam switch, 1 pole (13-14) · 20 A · turn 0 → I · 0.75–2.5 mm²', 'vačkový spínač, 1 pól (13-14) · 20 A · otoč 0 → I · 0.75–2.5 mm²'), top: ['13'], bot: ['14'], range: [0.75, 2.5], maker: 'Schrack', pn: 'M10HSMAA1+', code: 'IN085120', datasheet: 'https://image.schrackcdn.com/katalogseiten/k_radovazastavba10-37_cs.pdf' }, // i18n-ignore (brand names)
  start: { w: 17.5, prefix: 'S', name: t('Push-button, green', 'Tlačítko, zelené'), spec: t('1 NO (13-14) · springs back · 0.75–6 mm²', '1 spínací (13-14) · bez aretace · 0.75–6 mm²'), top: ['13'], bot: ['14'], range: [0.75, 6], maker: 'OEZ', pn: 'MTX-10-TE', code: 'OEZ:37270', datasheet: DS_OEZ_SW },
  stop: { w: 17.5, prefix: 'S', name: t('Push-button, red', 'Tlačítko, červené'), spec: t('1 NC (11-12) · springs back · 0.75–6 mm²', '1 rozpínací (11-12) · bez aretace · 0.75–6 mm²'), top: ['11'], bot: ['12'], range: [0.75, 6], maker: 'OEZ', pn: 'MTX-01-TC', code: 'OEZ:37266', datasheet: DS_OEZ_SW },
  lamp: { w: 17.5, prefix: 'H', name: t('Pilot light, green', 'Signálka, zelená'), spec: t('230 V AC LED · 0.75–6 mm²', '230 V AC LED · 0.75–6 mm²'), top: ['X1'], bot: ['X2'], range: [0.75, 6], maker: 'OEZ', pn: 'MKA-SE-A230', code: 'OEZ:37278', datasheet: DS_MKA },
  psu: { w: 52.5, prefix: 'G', name: t('Power supply 24 V DC', 'Napájecí zdroj 24 V DC'), spec: t('in 230 V AC (L, N) · out 24 V DC 2.5 A (+, −) · 0.5–2.5 mm²', 'vstup 230 V AC (L, N) · výstup 24 V DC 2.5 A (+, −) · 0.5–2.5 mm²'), top: ['L', 'N'], bot: ['+', '-'], range: [0.5, 2.5], maker: 'Mean Well', pn: 'HDR-60-24', code: 'HDR-60-24', datasheet: 'https://www.meanwell.com/Upload/PDF/HDR-60/HDR-60-SPEC.PDF' }, // i18n-ignore (brand names)
  // Unipi Patron S107: 70 × 90 × 60 mm, pluggable terminals up to 2.5 mm². Only the terminals used here; its RS485, RS232 and 1-Wire ones stay empty. Top row as on the front: AOR AGND AI, DIGND DI1…DI4.
  patron: { w: 70, prefix: 'A', name: t('PLC Unipi Patron S107', 'PLC Unipi Patron S107'), spec: t('24 V DC · 4 inputs 24 V · 4 transistor outputs (NPN, switch to DOGND) 0.75 A · 1 analog input and output 0–10 V · up to 2.5 mm²', '24 V DC · 4 vstupy 24 V · 4 tranzistorové výstupy (NPN, spínají k DOGND) 0.75 A · 1 analogový vstup a výstup 0–10 V · do 2.5 mm²'), top: ['AO', 'AGND', 'AI', 'DIGND', 'DI1', 'DI2', 'DI3', 'DI4'], bot: ['FBD', 'DO1', 'DO2', 'DO3', 'DO4', 'DOGND', 'GND', 'P24'], labels: { P24: '+24V', AO: 'AOR' }, range: [0.5, 2.5], maker: 'Unipi', pn: 'Patron S107', code: '2020019-1', datasheet: DS_PATRON }, // i18n-ignore (brand names)
  // Schneider TeSys LRD12: hangs under the contactor, or stands beside it on the adapter LAD7B106, as here. It has no contacts in the power circuit: it only opens 95-96.
  olr: { w: 45, prefix: 'FT', name: t('Overload relay', 'Nadproudové relé'), spec: t('thermal, set 5.5–8 A · class 10 A · 95-96 NC opens, 97-98 NO closes on a trip · resets by hand · power 1–4 mm², contacts 1–2.5 mm²', 'tepelné, nastavitelné 5.5–8 A · třída 10 A · při vypnutí 95-96 rozepne, 97-98 sepne · ruční reset · silové svorky 1–4 mm², kontakty 1–2.5 mm²'), top: ['1', '3', '5', '95', '97'], bot: ['2', '4', '6', '96', '98'], range: [1, 4], rangeCoil: [1, 2.5], adjust: [5.5, 8], rating: 8, maker: 'Schneider Electric', pn: 'LRD12', code: 'LRD12 + LAD7B106', datasheet: 'https://cdn.eleczo.com/media/catalog/product/file/Schneider_Electric_LRD12_TeSys_Overload_Relay_Technical_Datasheet_PDF.pdf' }, // i18n-ignore (brand names)
  tmr: { w: 17.5, prefix: 'KT', name: t('Star-delta timer', 'Časové relé hvězda-trojúhelník'), spec: t('24–240 V AC/DC · set to 5 s · 17-18 star, 17-28 delta · short pause between them · 0.5–2.5 mm²', '24–240 V AC/DC · nastavené na 5 s · 17-18 hvězda, 17-28 trojúhelník · mezi nimi krátká pauza · 0.5–2.5 mm²'), top: ['A2', 'A1'], bot: ['17', '18', '28'], range: [0.5, 2.5], maker: 'Finder', pn: '80.82.0.240.0000', code: '80.82.0.240.0000', datasheet: 'https://cdn.findernet.com/app/uploads/S80EN.pdf' }, // i18n-ignore (brand names)
  // Harmony XPSUAF: every one of its 16 terminals, in the two rows it has at each end.
  srel: { w: 22.5, prefix: 'KS', name: t('Safety relay', 'Bezpečnostní relé'), spec: t('24 V · two channels S11-S12, S21-S22 · start on releasing a button at Y1-Y2 · 3 safe contacts 13-14, 23-24, 33-34 · up to PL e · 0.25–2.5 mm²', '24 V · dva kanály S11-S12, S21-S22 · start puštěním tlačítka na Y1-Y2 · 3 bezpečné kontakty 13-14, 23-24, 33-34 · až PL e · 0.25–2.5 mm²'), top: ['A1', '13', '23', '33', 'Y1', 'Y2', 'S11', 'S12'], bot: ['A2', '14', '24', '34', 'B2', 'Z1', 'S21', 'S22'], rows: true, range: [0.25, 2.5], maker: 'Schneider Electric', pn: 'XPSUAF13AP', code: 'XPSUAF13AP', datasheet: 'https://docs.rs-online.com/4b37/A700000007186749.pdf' }, // i18n-ignore (brand names)
  // PLANET IGS-504HPT: 50 mm, 12-54 V DC on a pluggable 6-pin block (V1+ V1-, alarm contact, V2+ V2-; the alarm is left out here), AWG 24-12. Ports 1-4 give PoE (90 W from 24 V), port 5 does not.
  esw: { w: 50, prefix: 'KF', name: t('Ethernet switch with PoE', 'Ethernetový switch s PoE'), spec: t('24 V DC on V1 or V2 · ports 1–4 feed a device over its cable (PoE), port 5 does not · 0.25–2.5 mm²', '24 V DC na V1 nebo V2 · porty 1–4 napájejí zařízení po kabelu (PoE), port 5 ne · 0.25–2.5 mm²'), top: ['V1+', 'V1-', 'V2+', 'V2-'], bot: [], range: [0.25, 2.5], maker: 'PLANET', pn: 'IGS-504HPT', code: 'IGS-504HPT', datasheet: DS_ESW }, // i18n-ignore (brand names)
  lampRed: { w: 17.5, prefix: 'H', name: t('Pilot light, red', 'Signálka, červená'), spec: t('230 V AC LED · 0.75–6 mm²', '230 V AC LED · 0.75–6 mm²'), top: ['X1'], bot: ['X2'], range: [0.75, 6], maker: 'OEZ', pn: 'MKA-SC-A230', code: 'OEZ:37276', datasheet: DS_MKA },
};

/** The order of the parts bin (a challenge offers some of them). */
export const BIN_ORDER: PartType[] = ['mcb3', 'mcb3n', 'mcb1c', 'mcb1d', 'mcb1', 'rcd', 'mpcb', 'km', 'olr', 'relay', 'relay24', 'tmr', 'srel', 'psu', 'patron', 'esw', 'sel', 'start', 'stop', 'lamp', 'lampRed', 'term', 'termN', 'termPE', 'term4', 'termN4', 'termPE4', 'jumper'];

/** A terminal block with four clamps, two at each end. */
export const isQuad = (type: PartType): boolean => type === 'term4' || type === 'termN4' || type === 'termPE4';
/** Wires one clamp takes: a terminal block's push-in clamp one, a device's screw or cage clamp two (in a twin ferrule). */
export const clampMax = (type: PartType): number => (isTerminal(type) ? 1 : 2);
export const isTerminal = (type: PartType): boolean => type === 'term' || type === 'termN' || type === 'termPE' || isQuad(type);
/** A green-yellow block: its foot joins it to the rail. */
export const isPE = (type: PartType): boolean => type === 'termPE' || type === 'termPE4';
/** A comb bridge: it clips into terminal blocks, not onto the rail. */
export const isJumper = (type: PartType): boolean => type === 'jumper';
export const JUMPER_POLES: [number, number] = [2, 10];
/** WAGO's order number for an n-pole jumper: 2004-402 … 2004-410. */
export const jumperPn = (poles: number): string => `2004-4${String(poles).padStart(2, '0')}`;
/** Breakers: they trip on overcurrent (a motor breaker too). An RCD is not one: it trips only on current lost to earth. */
export const isBreaker = (type: PartType): boolean => type === 'mcb3' || type === 'mcb3n' || type === 'mcb1' || type === 'mcb1c' || type === 'mcb1d' || type === 'mpcb';
export const isRcd = (type: PartType): boolean => type === 'rcd';
/** Parts with a lever the player switches on and off, and that trip by themselves. */
export const hasLever = (type: PartType): boolean => isBreaker(type) || isRcd(type);
/** How a terminal is printed on its part. */
export const termLabel = (type: PartType, term: string): string => PARTS[type].labels?.[term] ?? term;
export const isCoil = (type: PartType): boolean => type === 'km' || type === 'relay' || type === 'relay24' || type === 'tmr';
export const isLamp = (type: PartType): boolean => type === 'lamp' || type === 'lampRed';

export function clampRange(type: PartType, term: string): [number, number] {
  const p = PARTS[type];
  if (p.rangeCoil && ['A1', 'A2', '13', '14', '21', '22', '95', '96', '97', '98'].includes(term)) return p.rangeCoil;
  return p.range;
}

export type WireColor = 'black' | 'red' | 'dblue' | 'lblue' | 'gy' | 'orange' | 'brown' | 'grey';

export interface ColorDef {
  id: WireColor;
  hex: string;
  name: string;
  /** What the colour is for. */
  use: string;
  /** Why: the reason behind the rule. */
  why: string;
}

/** Wire colours inside a machine's cabinet: IEC 60204-1 §13.2 (and IEC 60445 for N and PE). */
export const COLORS: ColorDef[] = [
  {
    id: 'black', hex: '#1d1d1d', name: t('Black', 'Černá'), use: t('power circuits; also 0 V (−) of 24 V DC', 'silové obvody; také 0 V (−) u 24 V DC'),
    why: t('IEC 60204-1 §13.2.4: black is the colour of the main circuits that feed the loads, and of the 230 V into a power supply. On the 24 V DC side black is also the usual minus, as in electronics; the game accepts it there.', 'IEC 60204-1 čl. 13.2.4: černá je barva hlavních obvodů, které napájejí spotřebiče, a taky přívodu 230 V do zdroje. Na straně 24 V DC je černá taky obvyklý minus, jako v elektronice; tam ji hra bere.'),
  },
  {
    id: 'red', hex: '#c62828', name: t('Red', 'Červená'), use: t('AC control circuits; also +24 V DC', 'ovládací obvody AC; také +24 V DC'),
    why: t('IEC 60204-1 §13.2.4: control circuits on AC. The wires are thin, but they still carry 230 V: red warns whoever opens the cabinet that the control circuit can kill too. Red is also the usual plus of 24 V DC and the game accepts it there, so never trust the colour alone: measure.', 'IEC 60204-1 čl. 13.2.4: ovládací obvody na střídavé napětí. Vodiče jsou tenké, ale je na nich pořád 230 V: červená varuje každého, kdo rozvaděč otevře, že i ovládání může zabít. Červená je taky obvyklý plus u 24 V DC a hra ji tam bere, takže nikdy nevěř jen barvě: změř to.'),
  },
  {
    id: 'dblue', hex: '#1f3b94', name: t('Dark blue', 'Tmavě modrá'), use: t('DC control circuits (24 V), plus or minus', 'ovládací obvody DC (24 V), plus i minus'),
    why: t('IEC 60204-1 §13.2.4 recommends blue for control circuits on DC, mostly 24 V for sensors, PLC inputs and relay coils. It marks the circuit, not the polarity. Dark is workshop practice, so it is never mistaken for the light-blue neutral.', 'IEC 60204-1 čl. 13.2.4 doporučuje modrou pro ovládací obvody na stejnosměrné napětí, většinou 24 V pro snímače, vstupy PLC a cívky relé. Značí obvod, ne polaritu. Tmavý odstín je zvyk dílen, aby se nikdy nepletla se světle modrým nulákem.'),
  },
  {
    id: 'lblue', hex: '#4ea6e0', name: t('Light blue', 'Světle modrá'), use: t('neutral N', 'střední vodič N'),
    why: t('IEC 60445 keeps light blue for the neutral: a wire of that colour is always N, so nobody takes it for a phase or uses it for anything else.', 'IEC 60445 vyhrazuje světle modrou pro střední vodič: vodič té barvy je vždy N, takže ho nikdo nepovažuje za fázi ani ho nepoužije na nic jiného.'),
  },
  {
    id: 'gy', hex: '#2e9e3e', name: t('Green-yellow', 'Zelenožlutá'), use: t('protective earth PE', 'ochranný vodič PE'),
    why: t('IEC 60445: green-yellow means protective earth and nothing else, ever. It is the wire that saves a life when a fault puts a phase on a metal case.', 'IEC 60445: zelenožlutá znamená ochranný vodič a nikdy nic jiného. Je to vodič, který zachrání život, když porucha přivede fázi na kovový kryt.'),
  },
  {
    id: 'orange', hex: '#ef7d00', name: t('Orange', 'Oranžová'), use: t('circuits that stay live with the main switch off', 'obvody živé i po vypnutí hlavního vypínače'),
    why: t('IEC 60204-1 §13.2.4: excepted circuits, fed from outside the main switch (an interlock from another machine, the cabinet light). Orange warns that switching the cabinet off does not make these dead.', 'IEC 60204-1 čl. 13.2.4: výjimkové obvody napájené mimo hlavní vypínač (blokování z jiného stroje, osvětlení rozvaděče). Oranžová varuje, že vypnutím rozvaděče tyto obvody bez napětí nejsou.'),
  },
  {
    id: 'brown', hex: '#6d3f1f', name: t('Brown', 'Hnědá'), use: t('L1 core in a cable (IEC 60445)', 'žíla L1 v kabelu (IEC 60445)'),
    why: t('IEC 60445: in cables the phases are brown, black and grey (L1, L2, L3). Inside a machine cabinet the power wires are black instead.', 'IEC 60445: v kabelech jsou fáze hnědá, černá a šedá (L1, L2, L3). Uvnitř rozvaděče stroje jsou silové vodiče místo toho černé.'),
  },
  {
    id: 'grey', hex: '#8c8c8c', name: t('Grey', 'Šedá'), use: t('L3 core in a cable (IEC 60445)', 'žíla L3 v kabelu (IEC 60445)'),
    why: t('IEC 60445: in cables the phases are brown, black and grey (L1, L2, L3). Inside a machine cabinet the power wires are black instead.', 'IEC 60445: v kabelech jsou fáze hnědá, černá a šedá (L1, L2, L3). Uvnitř rozvaděče stroje jsou silové vodiče místo toho černé.'),
  },
];
export const COLOR: Record<WireColor, ColorDef> = Object.fromEntries(COLORS.map((c) => [c.id, c])) as Record<WireColor, ColorDef>;

export interface SizeDef {
  mm: number;
  /** Current it carries in a duct (IEC 60204-1 table 6, PVC, method B2), A. */
  amp: number;
  /** Ferrule colour (DIN 46228-4). */
  fer: string;
  ferName: string;
}

export const SIZES: SizeDef[] = [
  { mm: 0.5, amp: 3, fer: '#f4f4f4', ferName: t('white', 'bílá') },
  { mm: 0.75, amp: 7.6, fer: '#9b9b9b', ferName: t('grey', 'šedá') },
  { mm: 1, amp: 10.4, fer: '#d32f2f', ferName: t('red', 'červená') },
  { mm: 1.5, amp: 13.5, fer: '#262626', ferName: t('black', 'černá') },
  { mm: 2.5, amp: 18.3, fer: '#1e63c6', ferName: t('blue', 'modrá') },
  { mm: 4, amp: 25, fer: '#9b9b9b', ferName: t('grey', 'šedá') },
  { mm: 6, amp: 32, fer: '#f2c200', ferName: t('yellow', 'žlutá') },
];

export function size(mm: number): SizeDef {
  return SIZES.find((c) => c.mm === mm) ?? SIZES[0];
}

/** The thinnest wire that carries this current in a duct. */
export function sizeFor(amps: number): number {
  return (SIZES.find((c) => c.amp >= amps) ?? SIZES[SIZES.length - 1]).mm;
}

export const mm2 = (mm: number): string => `${mm} mm²`;

