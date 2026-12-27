/** Map flexible buyer rows onto canonical sale and purchase records. */
import { fail, requireStateCode } from '../core/errors.ts';
import {
  CENTS_ALIASES,
  DATE_ALIASES,
  DOLLAR_ALIASES,
  EXEMPT_DOLLAR_ALIASES,
  fieldText,
  fieldValue,
  JURISDICTION_ALIASES,
  PARISH_ALIASES,
  PURCHASE_ID_ALIASES,
  SALE_ID_ALIASES,
  STATE_ALIASES,
  TAX_COLLECTED_ALIASES,
  TAX_PAID_CENTS_ALIASES,
  TAX_PAID_DOLLAR_ALIASES,
  TX_ALIASES,
  type IntakeRow,
} from './columns.ts';
import { centsAmount, dollarsToCents, transactionCountOf } from './money-intake.ts';
import type { PurchaseRecord, SaleRecord } from './types.ts';

export const SALE_EXPECTED =
  'state|state_code|destinationState|jurisdiction, parish|county, date, and amountCents|taxable_sales|gross_sales|sales_amount|amount';
const TAX_COLLECTED_CENTS = ['taxCollectedCents', 'tax_collected_cents'] as const;
const TAX_COLLECTED_DOLLARS = ['tax_collected', 'taxCollected'] as const;

function looksLikeState(value: string): boolean {
  return /^[A-Za-z]{2}$/.test(value.trim());
}

function parishOf(row: IntakeRow): string {
  const parish = fieldText(row, PARISH_ALIASES);
  if (parish !== '') return parish;
  const juris = fieldText(row, JURISDICTION_ALIASES);
  return juris !== '' && !looksLikeState(juris) ? juris : '';
}

function stateOf(row: IntakeRow, label: string): string {
  const direct = fieldText(row, STATE_ALIASES);
  if (direct !== '') return requireStateCode(direct, label);
  const juris = fieldText(row, JURISDICTION_ALIASES);
  if (looksLikeState(juris)) return requireStateCode(juris, label);
  if (parishOf(row) !== '') return 'LA';
  fail('INVALID_INPUT', `${label} is required. Expected columns: ${SALE_EXPECTED}.`);
}

function requireDate(row: IntakeRow, label: string): string {
  const date = fieldText(row, DATE_ALIASES);
  if (date === '') fail('INVALID_INPUT', `${label} date is required.`);
  return date;
}

function amountCentsOf(row: IntakeRow, label: string): number {
  const cents = fieldValue(row, CENTS_ALIASES);
  if (cents !== undefined) return centsAmount(cents, `${label} amountCents`);
  const dollars = fieldValue(row, DOLLAR_ALIASES);
  if (dollars !== undefined) return dollarsToCents(dollars, `${label} amount`);
  fail('INVALID_INPUT', `${label} amount is required. Expected columns: ${SALE_EXPECTED}.`);
}

function optionalTaxCents(row: IntakeRow): number | undefined {
  if (fieldValue(row, TAX_COLLECTED_ALIASES) === undefined) return undefined;
  const cents = fieldValue(row, TAX_COLLECTED_CENTS);
  if (cents !== undefined) return centsAmount(cents, 'taxCollectedCents');
  const dollars = fieldValue(row, TAX_COLLECTED_DOLLARS);
  if (dollars !== undefined) return dollarsToCents(dollars, 'tax_collected');
  return undefined;
}

function saleIdOf(row: IntakeRow, index: number): string {
  const id = fieldText(row, SALE_ID_ALIASES);
  return id === '' ? `SALE-${String(index + 1)}` : id;
}

function withParish(parish: string): { parish?: string } {
  return parish === '' ? {} : { parish };
}

function attachSaleExtras(sale: SaleRecord, row: IntakeRow): SaleRecord {
  const tx = fieldValue(row, TX_ALIASES);
  const taxCollected = optionalTaxCents(row);
  const exempt = fieldValue(row, EXEMPT_DOLLAR_ALIASES);
  return {
    ...sale,
    ...(tx === undefined ? {} : { transactionCount: transactionCountOf(tx) }),
    ...(taxCollected === undefined ? {} : { taxCollectedCents: taxCollected }),
    ...(exempt === undefined ? {} : { exemptSalesCents: dollarsToCents(exempt, 'exempt_sales') }),
  };
}

function requireLaParish(sale: SaleRecord): void {
  if (sale.destinationState === 'LA' && sale.parish === undefined) {
    fail('INVALID_INPUT', 'Louisiana sales require a parish or county column.');
  }
}

/** Maps one buyer sales row onto a canonical SaleRecord. */
export function saleFromIntake(row: IntakeRow, index: number): SaleRecord {
  const sale: SaleRecord = {
    saleId: saleIdOf(row, index),
    date: requireDate(row, 'Sale'),
    destinationState: stateOf(row, 'Sale state'),
    amountCents: amountCentsOf(row, 'Sale'),
    ...withParish(parishOf(row)),
  };
  requireLaParish(sale);
  return attachSaleExtras(sale, row);
}

function taxPaidOf(row: IntakeRow): number {
  const cents = fieldValue(row, TAX_PAID_CENTS_ALIASES);
  if (cents !== undefined) return centsAmount(cents, 'taxPaidCents');
  const dollars = fieldValue(row, TAX_PAID_DOLLAR_ALIASES);
  if (dollars !== undefined) return dollarsToCents(dollars, 'tax_paid');
  return 0;
}

/** Maps one buyer purchase row onto a canonical PurchaseRecord. */
export function purchaseFromIntake(row: IntakeRow, index: number): PurchaseRecord {
  const id = fieldText(row, PURCHASE_ID_ALIASES);
  return {
    purchaseId: id === '' ? `PURCHASE-${String(index + 1)}` : id,
    date: requireDate(row, 'Purchase'),
    destinationState: stateOf(row, 'Purchase state'),
    amountCents: amountCentsOf(row, 'Purchase'),
    taxPaidCents: taxPaidOf(row),
    ...withParish(parishOf(row)),
  };
}
