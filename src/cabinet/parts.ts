/**
 * The electrical cabinet (Automation world): DIN-rail parts, wire colours and cross-sections,
 * with the rules a panel builder follows (IEC 60204-1, IEC 60445, DIN 46228-4).
 */

import { t } from '../i18n';

export type PartType = 'term' | 'termN' | 'termPE' | 'mcb3' | 'mcb1' | 'mcb1c' | 'km' | 'relay' | 'relay24' | 'sel' | 'start' | 'stop' | 'lamp' | 'lampRed' | 'psu';

export interface PartDef {
  /** Width on the rail, mm (one module = 18 mm). */
  w: number;
  /** Device letter (IEC 81346): Q breaker, F control breaker, KM contactor, K relay, S switch, H light, G power supply, X terminal. */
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
  /** The real product it is: maker, type as printed, order code, datasheet (PDF). */
  maker: string;
  pn: string;
  code: string;
  datasheet: string;
}

const DS_SCHRACK = 'https://image.schrackcdn.com/datenblaetter/h_ik600002--_cs.pdf';
const DS_LTE = 'https://www.oez.cz/zbozi-prilohy/150926_LTE-MI01-2024-CZ.pdf';
const DS_OEZ_SW = 'https://www.oez.cz/zbozi-prilohy/150952_MSP_MSK_MST_MTX_MT2-MI01-2024-CZ.pdf';
const DS_MKA = 'https://www.oez.cz/zbozi-prilohy/150932_MKA-MI01-2024-CZ.pdf';
const DS_FINDER = 'https://cdn.findernet.com/app/uploads/S48EN.pdf';

/**
 * Every part is a real product, sold in Czech shops; widths and clamp ranges come from its
 * datasheet. Terminal numbers follow IEC 60947 (13-14, 21-22…) even where the maker prints
 * others (OEZ marks its push-buttons 1-2).
 */
export const PARTS: Record<PartType, PartDef> = {
  // Schrack AVK: 0.5–6 mm² solid; a crimped ferrule makes the flexible end clamp like a solid one.
  term: { w: 6, prefix: 'X', name: t('Terminal block, grey', 'Svorka, šedá'), spec: t('4 mm² · clamps 0.5–6 mm²', '4 mm² · svírá 0.5–6 mm²'), top: ['t'], bot: ['b'], range: [0.5, 6], maker: 'Schrack', pn: 'AVK 4', code: 'IK600004', datasheet: DS_SCHRACK }, // i18n-ignore (brand names)
  termN: { w: 6, prefix: 'X', name: t('Terminal block, blue (N)', 'Svorka, modrá (N)'), spec: t('4 mm² · clamps 0.5–6 mm²', '4 mm² · svírá 0.5–6 mm²'), top: ['t'], bot: ['b'], range: [0.5, 6], maker: 'Schrack', pn: 'AVK 4', code: 'IK601004', datasheet: DS_SCHRACK }, // i18n-ignore (brand names)
  termPE: { w: 6, prefix: 'X', name: t('PE terminal, green-yellow', 'Svorka PE, zelenožlutá'), spec: t('earths the rail · 0.5–6 mm²', 'uzemňuje lištu · 0.5–6 mm²'), top: ['t'], bot: ['b'], range: [0.5, 6], maker: 'Schrack', pn: 'AVK 2,5/4 T', code: 'IK622002', datasheet: DS_SCHRACK }, // i18n-ignore (brand names)
  mcb3: { w: 52.5, prefix: 'Q', name: t('Circuit breaker, 3-pole', 'Jistič, 3pólový'), spec: t('C16 · 6 kA · clamps 0.75–25 mm²', 'C16 · 6 kA · svírá 0.75–25 mm²'), top: ['1', '3', '5'], bot: ['2', '4', '6'], range: [0.75, 25], rating: 16, curve: 'C', maker: 'OEZ', pn: 'LTE-16C-3', code: 'OEZ:41945', datasheet: DS_LTE },
  mcb1: { w: 17.5, prefix: 'F', name: t('Circuit breaker, 1-pole', 'Jistič, 1pólový'), spec: t('B6 · guards the control circuit · 0.75–25 mm²', 'B6 · jistí ovládací obvod · 0.75–25 mm²'), top: ['1'], bot: ['2'], range: [0.75, 25], rating: 6, curve: 'B', maker: 'OEZ', pn: 'LTE-6B-1', code: 'OEZ:41876', datasheet: DS_LTE },
  mcb1c: { w: 17.5, prefix: 'Q', name: t('Circuit breaker 1-pole, motor', 'Jistič 1pólový, pro motor'), spec: t('C10 · guards a motor circuit · 0.75–25 mm²', 'C10 · jistí obvod motoru · 0.75–25 mm²'), top: ['1'], bot: ['2'], range: [0.75, 25], rating: 10, curve: 'C', maker: 'OEZ', pn: 'LTE-10C-1', code: 'OEZ:41891', datasheet: DS_LTE },
  km: { w: 45, prefix: 'KM', name: t('Contactor', 'Stykač'), spec: t('coil 230 V AC · AC-1 25 A · 3 NO + 13-14 NO + 21-22 NC · clamps 1–4 mm²', 'cívka 230 V AC · AC-1 25 A · 3 spínací + 13-14 spínací + 21-22 rozpínací · svírá 1–4 mm²'), top: ['A1', '1', '3', '5', '13', '21'], bot: ['A2', '2', '4', '6', '14', '22'], range: [1, 4], maker: 'Schneider Electric', pn: 'LC1D09P7', code: 'LC1D09P7', datasheet: 'https://download.se.com/files?p_enDocType=Product+Data+Sheet&p_Doc_Ref=LC1D09P7_DATASHEET_WW_en-GB&p_File_Name=LC1D09P7_DATASHEET_WW_en-GB.pdf' }, // i18n-ignore (brand names)
  relay: { w: 15.8, prefix: 'K', name: t('Interface relay 230 V AC', 'Vazební relé 230 V AC'), spec: t('coil 230 V AC · 1 change-over, 10 A · 0.5–4 mm²', 'cívka 230 V AC · 1 přepínací, 10 A · 0.5–4 mm²'), top: ['A1', '11'], bot: ['A2', '12', '14'], range: [0.5, 4], maker: 'Finder', pn: '48.31.8.230.0060', code: '48.31.8.230.0060', datasheet: DS_FINDER }, // i18n-ignore (brand names)
  relay24: { w: 15.8, prefix: 'K', name: t('Interface relay 24 V DC', 'Vazební relé 24 V DC'), spec: t('coil 24 V DC · 1 change-over, 10 A, 230 V · 0.5–4 mm²', 'cívka 24 V DC · 1 přepínací, 10 A, 230 V · 0.5–4 mm²'), top: ['A1', '11'], bot: ['A2', '12', '14'], range: [0.5, 4], maker: 'Finder', pn: '48.31.7.024.0050', code: '48.31.7.024.0050', datasheet: DS_FINDER }, // i18n-ignore (brand names)
  sel: { w: 52, prefix: 'S', name: t('Rotary switch 0–I', 'Otočný vypínač 0–I'), spec: t('cam switch, 1 pole (13-14) · 20 A · turn 0 → I · 0.75–2.5 mm²', 'vačkový spínač, 1 pól (13-14) · 20 A · otoč 0 → I · 0.75–2.5 mm²'), top: ['13'], bot: ['14'], range: [0.75, 2.5], maker: 'Schrack', pn: 'M10HSMAA1+', code: 'IN085120', datasheet: 'https://image.schrackcdn.com/katalogseiten/k_radovazastavba10-37_cs.pdf' }, // i18n-ignore (brand names)
  start: { w: 17.5, prefix: 'S', name: t('Push-button, green', 'Tlačítko, zelené'), spec: t('1 NO (13-14) · springs back · 0.75–6 mm²', '1 spínací (13-14) · bez aretace · 0.75–6 mm²'), top: ['13'], bot: ['14'], range: [0.75, 6], maker: 'OEZ', pn: 'MTX-10-TE', code: 'OEZ:37270', datasheet: DS_OEZ_SW },
  stop: { w: 17.5, prefix: 'S', name: t('Push-button, red', 'Tlačítko, červené'), spec: t('1 NC (11-12) · springs back · 0.75–6 mm²', '1 rozpínací (11-12) · bez aretace · 0.75–6 mm²'), top: ['11'], bot: ['12'], range: [0.75, 6], maker: 'OEZ', pn: 'MTX-01-TC', code: 'OEZ:37266', datasheet: DS_OEZ_SW },
  lamp: { w: 17.5, prefix: 'H', name: t('Pilot light, green', 'Signálka, zelená'), spec: t('230 V AC LED · 0.75–6 mm²', '230 V AC LED · 0.75–6 mm²'), top: ['X1'], bot: ['X2'], range: [0.75, 6], maker: 'OEZ', pn: 'MKA-SE-A230', code: 'OEZ:37278', datasheet: DS_MKA },
  psu: { w: 52.5, prefix: 'G', name: t('Power supply 24 V DC', 'Napájecí zdroj 24 V DC'), spec: t('in 230 V AC (L, N) · out 24 V DC 2.5 A (+, −) · 0.5–2.5 mm²', 'vstup 230 V AC (L, N) · výstup 24 V DC 2.5 A (+, −) · 0.5–2.5 mm²'), top: ['L', 'N'], bot: ['+', '-'], range: [0.5, 2.5], maker: 'Mean Well', pn: 'HDR-60-24', code: 'HDR-60-24', datasheet: 'https://www.meanwell.com/Upload/PDF/HDR-60/HDR-60-SPEC.PDF' }, // i18n-ignore (brand names)
  lampRed: { w: 17.5, prefix: 'H', name: t('Pilot light, red', 'Signálka, červená'), spec: t('230 V AC LED · 0.75–6 mm²', '230 V AC LED · 0.75–6 mm²'), top: ['X1'], bot: ['X2'], range: [0.75, 6], maker: 'OEZ', pn: 'MKA-SC-A230', code: 'OEZ:37276', datasheet: DS_MKA },
};

/** The order of the parts bin (a challenge offers some of them). */
export const BIN_ORDER: PartType[] = ['mcb3', 'mcb1c', 'mcb1', 'km', 'relay', 'relay24', 'psu', 'sel', 'start', 'stop', 'lamp', 'lampRed', 'term', 'termN', 'termPE'];

export const isTerminal = (type: PartType): boolean => type === 'term' || type === 'termN' || type === 'termPE';
export const isBreaker = (type: PartType): boolean => type === 'mcb3' || type === 'mcb1' || type === 'mcb1c';
export const isCoil = (type: PartType): boolean => type === 'km' || type === 'relay' || type === 'relay24';
export const isLamp = (type: PartType): boolean => type === 'lamp' || type === 'lampRed';

export function clampRange(type: PartType, term: string): [number, number] {
  const p = PARTS[type];
  if (p.rangeCoil && ['A1', 'A2', '13', '14', '21', '22'].includes(term)) return p.rangeCoil;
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
    id: 'black', hex: '#1d1d1d', name: t('Black', 'Černá'), use: t('power circuits, AC and DC', 'silové obvody, AC i DC'),
    why: t('IEC 60204-1 §13.2.4: black is the colour of the main circuits that feed the loads. Everything that is not black is something else: control, neutral, earth.', 'IEC 60204-1 čl. 13.2.4: černá je barva hlavních obvodů, které napájejí spotřebiče. Co není černé, je něco jiného: ovládání, nulák, ochrana.'),
  },
  {
    id: 'red', hex: '#c62828', name: t('Red', 'Červená'), use: t('AC control circuits', 'ovládací obvody AC'),
    why: t('IEC 60204-1 §13.2.4: control circuits on AC. The wires are thin, but they still carry 230 V: red warns whoever opens the cabinet that the control circuit can kill too.', 'IEC 60204-1 čl. 13.2.4: ovládací obvody na střídavé napětí. Vodiče jsou tenké, ale je na nich pořád 230 V: červená varuje každého, kdo rozvaděč otevře, že i ovládání může zabít.'),
  },
  {
    id: 'dblue', hex: '#1f3b94', name: t('Dark blue', 'Tmavě modrá'), use: t('DC control circuits (24 V)', 'ovládací obvody DC (24 V)'),
    why: t('IEC 60204-1 §13.2.4: control circuits on DC, mostly 24 V for sensors, PLC inputs and relay coils. Dark blue, so it is never mistaken for the light-blue neutral.', 'IEC 60204-1 čl. 13.2.4: ovládací obvody na stejnosměrné napětí, většinou 24 V pro snímače, vstupy PLC a cívky relé. Tmavě modrá, aby se nikdy nepletla se světle modrým nulákem.'),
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

