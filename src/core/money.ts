/**
 * Integer-cent money primitives. Every monetary amount is an integer number of US cents.
 * Rates are integer parts-per-million (1_000_000 ppm = 100%).
 */
import { fail } from './errors.ts';

/** Parts-per-million rate scale: 1_000_000 = 100.000%. */
export const RATE_SCALE_PPM = 1_000_000;
const PPM_PER_PERCENT = 10_000;
const CENTS_PER_DOLLAR = 100;
const CENTS_PAD_WIDTH = 2;
const HALF_DIVISOR = 2n;
const DANGEROUS_CSV_START = /^[\s]*[=+\-@\t\r]/;

export type RoundingMode = 'half-up' | 'half-even';

/** Validates that a value is a safe integer cent amount. */
export function assertSafeCents(value: number, label: string): number {
  if (!Number.isSafeInteger(value)) {
    fail('INVALID_AMOUNT', `${label} must be a safe integer cent amount.`);
  }
  return value;
}

/** Validates that a cent amount is a non-negative safe integer. */
export function assertNonNegativeCents(value: number, label: string): number {
  assertSafeCents(value, label);
  if (value < 0) fail('INVALID_AMOUNT', `${label} must be non-negative.`);
  return value;
}

/** Validates a signed integer-cent amount used by credit memos and returns. */
export function assertSignedCents(value: number, label: string): number {
  if (!Number.isSafeInteger(value)) {
    fail('INVALID_AMOUNT', `${label} must be a signed safe integer cent amount.`);
  }
  return value;
}

/** Validates a parts-per-million rate (0 to 1_000_000). */
export function assertRatePpm(ratePpm: number, label: string): number {
  if (!Number.isSafeInteger(ratePpm) || ratePpm < 0 || ratePpm > RATE_SCALE_PPM) {
    fail('INVALID_INPUT', `${label} must be an integer rate in [0, 1000000] ppm.`);
  }
  return ratePpm;
}

function absBig(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function roundHalfUpPositive(product: bigint, scale: bigint): bigint {
  return (product + scale / HALF_DIVISOR) / scale;
}

function roundHalfEvenPositive(product: bigint, scale: bigint): bigint {
  const quotient = product / scale;
  const remainder = product % scale;
  const half = scale / HALF_DIVISOR;
  if (remainder > half) return quotient + 1n;
  if (remainder < half) return quotient;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

/** Half-up / half-away-from-zero for signed products. */
function roundHalfAwayFromZero(product: bigint, scale: bigint): bigint {
  const sign = product < 0n ? -1n : 1n;
  return sign * roundHalfUpPositive(absBig(product), scale);
}

function roundHalfEvenSigned(product: bigint, scale: bigint): bigint {
  const sign = product < 0n ? -1n : 1n;
  return sign * roundHalfEvenPositive(absBig(product), scale);
}

/** Computes tax cents from amount and ppm rate using statutory rounding. */
export function applyRatePpm(cents: number, ratePpm: number, rounding: RoundingMode = 'half-up'): number {
  assertSignedCents(cents, 'cents');
  assertRatePpm(ratePpm, 'ratePpm');
  const product = BigInt(cents) * BigInt(ratePpm);
  const scale = BigInt(RATE_SCALE_PPM);
  const rounded = rounding === 'half-even' ? roundHalfEvenSigned(product, scale) : roundHalfAwayFromZero(product, scale);
  return assertSafeCents(Number(rounded), 'rate result');
}

/** Sums an array of safe integer cent values. */
export function sumCents(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    assertSafeCents(v, 'sum element');
    total += v;
    assertSafeCents(total, 'running sum');
  }
  return total;
}

/** Formats integer cents as a fixed 2-decimal dollar string (e.g. 12345 -> "123.45"). */
export function formatCents(cents: number): string {
  assertSafeCents(cents, 'formatCents');
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / CENTS_PER_DOLLAR);
  const rem = String(abs % CENTS_PER_DOLLAR).padStart(CENTS_PAD_WIDTH, '0');
  return `${sign}${dollars}.${rem}`;
}

/** Neutralizes spreadsheet formula-injection prefixes and escapes RFC-4180 CSV fields. */
export function escapeCsvCell(raw: string): string {
  const safe = DANGEROUS_CSV_START.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Encodes rows into a CRLF-delimited RFC-4180 CSV string with trailing newline. */
export function encodeCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
}

/** Converts a percent string such as "5.00" or "6.875" into integer ppm without floats. */
export function percentToPpm(percent: string): number {
  const m = /^(\d+)(?:\.(\d{1,4}))?$/.exec(percent.trim());
  if (!m) fail('INVALID_INPUT', `Invalid percent: ${percent}`);
  const whole = Number(m[1]);
  const frac = (m[2] ?? '').padEnd(4, '0');
  const ppm = whole * PPM_PER_PERCENT + Number(frac);
  return assertRatePpm(ppm, 'percent');
}

/** Formats integer ppm as a percent string (50000 -> "5.00%", 107500 -> "10.75%"). */
export function ppmToPercent(ratePpm: number): string {
  assertRatePpm(ratePpm, 'ratePpm');
  const whole = Math.floor(ratePpm / PPM_PER_PERCENT);
  let frac = String(ratePpm % PPM_PER_PERCENT).padStart(4, '0');
  while (frac.length > 2 && frac.endsWith('0')) frac = frac.slice(0, -1);
  return `${String(whole)}.${frac}%`;
}
