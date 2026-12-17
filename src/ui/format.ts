/** Formatting helpers and the resistor colour code. */

export function formatOhms(ohms: number): string {
  if (ohms >= 1e6) return `${trim(ohms / 1e6)} MΩ`;
  if (ohms >= 1e3) return `${trim(ohms / 1e3)} kΩ`;
  return `${trim(ohms)} Ω`;
}

export function formatAmps(amps: number): string {
  const a = Math.abs(amps);
  if (a >= 1) return `${a.toFixed(2)} A`;
  if (a >= 0.001) return `${(a * 1000).toFixed(1)} mA`;
  if (a >= 1e-6) return `${(a * 1e6).toFixed(0)} µA`;
  return '0 mA';
}

/** A capacitance: 100 µF, 0.47 µF → 470 nF, 0.01 µF → 10 nF. */
export function formatFarads(uf: number): string {
  return uf >= 1 ? `${trim(uf)} µF` : `${trim(uf * 1000)} nF`;
}

/** A transformer's turns ratio, primary : secondary: 0.5 → "2:1", 2 → "1:2". */
export function formatTurns(n: number): string {
  return n < 1 ? `${trim(1 / n)}:1` : `1:${trim(n)}`;
}

export function formatVolts(volts: number): string {
  return `${volts.toFixed(2)} V`;
}

export function formatWatts(watts: number): string {
  return watts >= 1 ? `${watts.toFixed(2)} W` : `${(watts * 1000).toFixed(0)} mW`;
}

function trim(n: number): string {
  return Number(n.toPrecision(3)).toString();
}

export interface Band {
  name: string;
  color: string;
}

const DIGITS: Band[] = [
  { name: 'black', color: '#1B1B1B' },
  { name: 'brown', color: '#6B3A1E' },
  { name: 'red', color: '#C62B1F' },
  { name: 'orange', color: '#E8761C' },
  { name: 'yellow', color: '#E3B81E' },
  { name: 'green', color: '#2E8B3A' },
  { name: 'blue', color: '#2856C4' },
  { name: 'violet', color: '#7A3FA8' },
  { name: 'grey', color: '#8C8C8C' },
  { name: 'white', color: '#F2F2F2' },
];
const GOLD: Band = { name: 'gold', color: '#C9A44A' };

/** Four-band colour code (digit, digit, multiplier, 5 % tolerance). */
export function resistorBands(ohms: number): Band[] {
  const exp = Math.max(0, Math.floor(Math.log10(ohms)) - 1);
  const twoDigits = Math.round(ohms / 10 ** exp);
  const d1 = Math.floor(twoDigits / 10) % 10;
  const d2 = twoDigits % 10;
  return [DIGITS[d1], DIGITS[d2], DIGITS[Math.min(exp, 9)], GOLD];
}
