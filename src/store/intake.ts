/** Canonical sales/purchase intake from flexible CSV or JSON buyer files. */
import { fail, requireStateCode } from '../core/errors.ts';
import { readRegularFileUtf8 } from './atomic.ts';
import {
  CENTS_ALIASES,
  DATE_ALIASES,
  DOLLAR_ALIASES,
  DOMICILE_ALIASES,
  hasAnyAlias,
  JURISDICTION_ALIASES,
  PARISH_ALIASES,
  recordKeys,
  STATE_ALIASES,
} from './columns.ts';
import { parseRecords } from './csv.ts';
import type { IntakeDefaults } from './intake-defaults.ts';
import { purchaseFromIntake, SALE_EXPECTED, saleFromIntake } from './intake-map.ts';
import { attachExemptionFields } from './sale-fields.ts';
import type { IntakeRow } from './columns.ts';
import type { PurchaseRecord, SaleRecord } from './types.ts';

const PURCHASE_EXPECTED =
  'state|state_code|destinationState, date, and amountCents|amount|gross_sales';

function hasDefaultState(defaults?: IntakeDefaults): boolean {
  return defaults?.state !== undefined && defaults.state.trim() !== '';
}

function hasSaleGeography(keys: readonly string[], defaults?: IntakeDefaults): boolean {
  if (hasDefaultState(defaults)) return true;
  if (hasAnyAlias(keys, STATE_ALIASES) || hasAnyAlias(keys, JURISDICTION_ALIASES)) return true;
  return hasAnyAlias(keys, PARISH_ALIASES) || hasAnyAlias(keys, DOMICILE_ALIASES);
}

function missingSaleColumns(keys: readonly string[], defaults?: IntakeDefaults): string[] {
  const missing: string[] = [];
  if (!hasSaleGeography(keys, defaults)) {
    missing.push('state|state_code|destinationState|jurisdiction');
  }
  if (!hasAnyAlias(keys, CENTS_ALIASES) && !hasAnyAlias(keys, DOLLAR_ALIASES)) {
    missing.push('amountCents|taxable_sales|gross_sales|sales_amount|amount');
  }
  if (!hasAnyAlias(keys, DATE_ALIASES)) missing.push('date|sale_date|invoice_date');
  return missing;
}

function missingPurchaseColumns(keys: readonly string[], defaults?: IntakeDefaults): string[] {
  const missing: string[] = [];
  if (!hasAnyAlias(keys, STATE_ALIASES) && !hasAnyAlias(keys, JURISDICTION_ALIASES) && !hasDefaultState(defaults)) {
    missing.push('state|state_code|destinationState');
  }
  if (!hasAnyAlias(keys, CENTS_ALIASES) && !hasAnyAlias(keys, DOLLAR_ALIASES)) {
    missing.push('amountCents|amount');
  }
  if (!hasAnyAlias(keys, DATE_ALIASES)) missing.push('date');
  return missing;
}

function assertColumns(keys: readonly string[], missing: readonly string[], expected: string, kind: string): void {
  if (missing.length === 0) return;
  fail(
    'INVALID_INPUT',
    `${kind} file is missing required columns: ${missing.join(', ')}. Expected: ${expected}. Found: ${keys.join(', ') || '(none)'}.`,
  );
}

function assertRows(count: number, kind: string): void {
  if (count === 0) fail('INVALID_INPUT', `${kind} file contained zero valid rows.`);
}

/** Parses and validates sales records from CSV or JSON text. */
export function parseSalesIntake(text: string, defaults?: IntakeDefaults): SaleRecord[] {
  const rows = parseRecords(text);
  assertRows(rows.length, 'Sales');
  assertColumns(recordKeys(rows), missingSaleColumns(recordKeys(rows), defaults), SALE_EXPECTED, 'Sales');
  return rows.map((row, index) => saleFromIntake(row, index, defaults));
}

/** Parses and validates purchase records from CSV or JSON text. */
export function parsePurchasesIntake(text: string, defaults?: IntakeDefaults): PurchaseRecord[] {
  const rows = parseRecords(text);
  assertRows(rows.length, 'Purchases');
  assertColumns(recordKeys(rows), missingPurchaseColumns(recordKeys(rows), defaults), PURCHASE_EXPECTED, 'Purchases');
  return rows.map((row, index) => purchaseFromIntake(row, index, defaults));
}

/** Reads a sales CSV or JSON file into canonical sale records. */
export function readSalesFile(path: string, defaults?: IntakeDefaults): SaleRecord[] {
  return parseSalesIntake(readRegularFileUtf8(path), defaults);
}

/** Reads a purchases CSV or JSON file into canonical purchase records. */
export function readPurchasesFile(path: string, defaults?: IntakeDefaults): PurchaseRecord[] {
  return parsePurchasesIntake(readRegularFileUtf8(path), defaults);
}

function asRecord(row: unknown): IntakeRow {
  if (typeof row === 'object' && row !== null && !Array.isArray(row)) return row as IntakeRow;
  fail('INVALID_INPUT', 'Each sales row must be an object.');
}

function isCanonicalSale(rec: IntakeRow): boolean {
  return typeof rec['destinationState'] === 'string' && typeof rec['amountCents'] === 'number' && typeof rec['date'] === 'string';
}

/** Normalizes a stored sale, accepting alias columns from older imports. */
export function canonicalizeSale(row: unknown, index: number): SaleRecord {
  const rec = asRecord(row);
  if (!isCanonicalSale(rec)) return saleFromIntake(rec, index);
  const sale = { ...(rec as SaleRecord), destinationState: requireStateCode(rec['destinationState'], 'destinationState') };
  return attachExemptionFields(sale, rec);
}

/** Canonicalizes every sale on a client file. */
export function canonicalizeSales(rows: readonly unknown[]): SaleRecord[] {
  return rows.map((row, index) => canonicalizeSale(row, index));
}

export { purchaseFromIntake, saleFromIntake } from './intake-map.ts';
