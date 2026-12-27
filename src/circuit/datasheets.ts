import type { Component } from './types';

/**
 * Every real part number the game names, with a link to its manufacturer's datasheet (PDF).
 * Rule: whenever a text mentions a part number, it must be listed here; a test enforces it,
 * and the UI turns every mention into a datasheet link.
 */
export const DATASHEETS: Record<string, string> = {
  '2N3904': 'https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf',
  '2N3906': 'https://www.onsemi.com/pdf/datasheet/2n3906-d.pdf',
  '1N4001': 'https://www.onsemi.com/pdf/datasheet/1n4001-d.pdf',
  BZX55C5V1: 'https://www.vishay.com/docs/85604/bzx55.pdf',
  NE555: 'https://www.ti.com/lit/ds/symlink/ne555.pdf',
  LM7805: 'https://www.ti.com/lit/ds/symlink/lm7800.pdf',
  LM317: 'https://www.ti.com/lit/ds/symlink/lm317.pdf',
  '2N7000': 'https://www.onsemi.com/pdf/datasheet/nds7002a-d.pdf',
  IRLZ44N: 'https://www.infineon.com/dgdl/irlz44npbf.pdf',
  IRFZ44N: 'https://www.infineon.com/dgdl/irfz44npbf.pdf',
  IRF9540N: 'https://www.infineon.com/dgdl/irf9540npbf.pdf',
  'Patron S107': 'https://kb.unipi.technology/_media/en:files:products:unipi-patron-s107-product-datasheet-rev03-2021-en.pdf',
  'VUVS-LK20-M52-AD-G18-1C1-S': 'https://www.ias-components.com/documentation/8043214.pdf',
  'VUVS-LK20-B52-D-G18-1C1-S': 'https://www.ias-components.com/documentation/8043215.pdf',
  'SME-8M-DS-24V-K-2,5-OE': 'https://www.ias-components.com/documentation/543862.pdf',
  LRD12: 'https://cdn.eleczo.com/media/catalog/product/file/Schneider_Electric_LRD12_TeSys_Overload_Relay_Technical_Datasheet_PDF.pdf',
  LAD9V2: 'https://datasheet.octopart.com/LAD9V2-Schneider-Electric-datasheet-177547377.pdf',
  XALK178F: 'https://datasheet.octopart.com/XALK178F-Schneider-Electric-datasheet-92197018.pdf',
  XCSPA791: 'https://docs.rs-online.com/61a2/0900766b81283280.pdf',
  XCKN2118P20: 'https://downloads.telemecaniquesensors.com/dam/datasheets/en/XCKN2118P20_EN.pdf',
  'IME12-04BPSZC0K': 'https://www.sick.com/media/pdf/2/02/502/dataSheet_IME12-04BPSZC0K_1040763_en.pdf',
  'CM18-08BPP-KC1': 'https://www.sick.com/media/pdf/3/43/243/dataSheet_CM18-08BPP-KC1_6020388_en.pdf',
  'GL6-P1111': 'https://www.sick.com/media/pdf/0/00/800/dataSheet_GL6-P1111_1050708_en.pdf',
  'IGS-504HPT': 'https://www.planet.com.tw/storage/products/49510/EM-IGS-504HPT%28v3%29_IGS-614HPT%28v2%29_v3.2.pdf',
  T3610: 'https://www.cometsystem.com/userfiles/file/manuals-english/transmitters/ie-snc-tx6xx.pdf',
  'VACUU·SELECT': 'https://labfriendcoredataprod.blob.core.windows.net/labfriendcore-data-prod/files/2AN_10000074728_000_01.pdf',
  '2N5457': 'https://www.onsemi.com/pdf/datasheet/2n5457-d.pdf',
  'UNO R4 WiFi': 'https://docs.arduino.cc/resources/datasheets/ABX00087-datasheet.pdf',
};

/** Parts in the bin that are modelled on a real part number. */
export const PART_NUMBERS: Partial<Record<Component, string>> = {
  npn: '2N3904',
  pnp: '2N3906',
  diode: '1N4001',
  zener: 'BZX55C5V1',
  timer: 'NE555',
};

/**
 * What a part number looks like: JEDEC (2N3904, 1N4148), Pro Electron (BC547, BS170),
 * common prefixes for MOSFETs, regulators and logic/analog ICs, the PLC, the pneumatic parts, and those of motors, safety, sensors and networks.
 */
export const PART_NUMBER_RE = /\b(?:Patron S107|UNO R4 WiFi|VUVS-[A-Z0-9-]+|SME-8M-[A-Z0-9,-]+|LRD\d{2}|LAD9V2|XALK\w+|XCSPA\d+|XCKN\w+|IME12-\w{8,}|CM18-[A-Z0-9-]+|GL6-\w+|IGS-504HPT|T3610|VACUU·SELECT|[1-3]N\d{3,4}[A-Z]?|B[CDFSU]\w?\d{2,3}[A-Z]?|BZ[XVT]\d{2}[A-Z]?\d*V?\d*|IR[FL]\w*\d\w*|NE\d{3}|LM\d{3,4}\w*|78\d{2}|79\d{2}|74(?:HC|HCT|LS)\d{2,3}|CD4\d{3}|ATmega\d+\w*)\b/g;

/** Part numbers mentioned in a text, in order, without repeats. */
export function partNumbersIn(text: string): string[] {
  return [...new Set(text.match(PART_NUMBER_RE) ?? [])];
}
