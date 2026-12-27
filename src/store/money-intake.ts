/** Dollar and cent parsers for buyer CSV/JSON intake. */
import { fail } from '../core/errors.ts';

const DOLLAR = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

function cleanedMoney(raw: string): string {
  return raw.trim().replaceAll(/[$,\s]/g, '');
}

function centsFromParts(sign: string, whole: string, frac: string | undefined): number {
  const cents = Number(whole) * 100 + Number((frac ?? '').padEnd(2, '0'));
  return sign === '-' ? -cents : cents;
}

/** Parses a dollar amount into integer cents. */
export function dollarsToCents(raw: unknown, label: string): number {
  if (typeof raw === 'number') return dollarsToCents(String(raw), label);
  if (typeof raw !== 'string' || raw.trim() === '') fail('INVALID_AMOUNT', `${label} is required.`);
  const match = DOLLAR.exec(cleanedMoney(raw));
  if (!match) fail('INVALID_AMOUNT', `${label} must be a dollar amount.`);
  return centsFromParts(match[1] ?? '', match[2] ?? '0', match[3]);
}

/** Parses an integer-cent amount. */
export function centsAmount(raw: unknown, label: string): number {
  if (typeof raw === 'number' && Number.isSafeInteger(raw)) return raw;
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) return Number(raw.trim());
  fail('INVALID_AMOUNT', `${label} must be an integer cent amount.`);
}

/** Parses a positive transaction count. */
export function transactionCountOf(raw: unknown): number {
  if (raw === undefined || raw === '') return 1;
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : Number.NaN;
  if (!Number.isInteger(value) || value < 1) fail('INVALID_INPUT', 'transactions must be a positive integer.');
  return value;
}
