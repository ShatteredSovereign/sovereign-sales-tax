/** Map flexible buyer rows onto canonical sale and purchase records. */
import { fail, requireStateCode } from '../core/errors.ts';
import {
  CENTS_ALIASES,
  DATE_ALIASES,
  DOLLAR_ALIASES,
  DOMICILE_ALIASES,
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
import type { IntakeDefaults } from './intake-defaults.ts';
import { centsAmount, dollarsToCents, transactionCountOf } from './money-intake.ts';
import { saleAmountsOf } from './sale-amounts.ts';
import { attachExemptionFields } from './sale-fields.ts';
import type { PurchaseRecord, SaleRecord } from './types.ts';

export const SALE_EXPECTED =
  'state|state_code|destinationState|jurisdiction, parish|county, date, and amountCents|taxable_sales|gross_sales|sales_amount|amount';
const TAX_COLLECTED_CENTS = ['taxCollectedCents', 'tax_collected_cents'] as const;
const TAX_COLLECTED_DOLLARS = ['tax_collected', 'taxCollected'] as const;

function looksLikeState(value: string): boolean {
  return /^[A-Za-z]{2}$/.test(value.trim());
}

function namedParish(row: IntakeRow): string {
  const parish = fieldText(row, PARISH_ALIASES);
  if (parish !== '') return parish;
  const juris = fieldText(row, JURISDICTION_ALIASES);
  return juris !== '' && !looksLikeState(juris) ? juris : '';
}

function domicileOf(row: IntakeRow, defaults?: IntakeDefaults): string {
  const direct = fieldText(row, DOMICILE_ALIASES);
  if (direct !== '') return direct;
  return defaults?.domicile?.trim() ?? '';
}

function parishOf(row: IntakeRow, defaults?: IntakeDefaults): string {
  const named = namedParish(row);
  if (named !== '') return named;
  const fallback = defaults?.parish?.trim() ?? '';
  if (fallback !== '') return fallback;
  const domicile = domicileOf(row, defaults);
  return domicile !== '' && !/^\d{4}$/.test(domicile) ? domicile : '';
}

function stateFromRow(row: IntakeRow): string {
  const direct = fieldText(row, STATE_ALIASES);
  if (direct !== '') return direct;
  const juris = fieldText(row, JURISDICTION_ALIASES);
  return looksLikeState(juris) ? juris : '';
}

function stateOf(row: IntakeRow, label: string, defaults?: IntakeDefaults): string {
  const direct = stateFromRow(row);
  if (direct !== '') return requireStateCode(direct, label);
  if (namedParish(row) !== '') return 'LA';
  const fallback = defaults?.state?.trim() ?? '';
  if (fallback !== '') return requireStateCode(fallback, label);
  if (parishOf(row, defaults) !== '') return 'LA';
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

function withDomicile(code: string): { domicileCode?: string } {
  return code === '' ? {} : { domicileCode: code };
}

function attachSaleExtras(sale: SaleRecord, row: IntakeRow, exemptCents: number | undefined): SaleRecord {
  const tx = fieldValue(row, TX_ALIASES);
  const taxCollected = optionalTaxCents(row);
  const withMoney: SaleRecord = {
    ...sale,
    ...(tx === undefined ? {} : { transactionCount: transactionCountOf(tx) }),
    ...(taxCollected === undefined ? {} : { taxCollectedCents: taxCollected }),
    ...(exemptCents === undefined ? {} : { exemptSalesCents: exemptCents }),
  };
  return attachExemptionFields(withMoney, row);
}

function requireLaParish(sale: SaleRecord): void {
  if (sale.destinationState === 'LA' && sale.parish === undefined) {
    fail('INVALID_INPUT', 'Louisiana sales require a parish or county column.');
  }
}

/** Maps one buyer sales row onto a canonical SaleRecord. */
export function saleFromIntake(row: IntakeRow, index: number, defaults?: IntakeDefaults): SaleRecord {
  const amounts = saleAmountsOf(row, SALE_EXPECTED);
  const sale: SaleRecord = {
    saleId: saleIdOf(row, index),
    date: requireDate(row, 'Sale'),
    destinationState: stateOf(row, 'Sale state', defaults),
    amountCents: amounts.grossCents,
    ...withParish(parishOf(row, defaults)),
    ...withDomicile(domicileOf(row, defaults)),
  };
  requireLaParish(sale);
  return attachSaleExtras(sale, row, amounts.exemptCents);
}

function taxPaidOf(row: IntakeRow): number {
  const cents = fieldValue(row, TAX_PAID_CENTS_ALIASES);
  if (cents !== undefined) return centsAmount(cents, 'taxPaidCents');
  const dollars = fieldValue(row, TAX_PAID_DOLLAR_ALIASES);
  if (dollars !== undefined) return dollarsToCents(dollars, 'tax_paid');
  return 0;
}

/** Maps one buyer purchase row onto a canonical PurchaseRecord. */
export function purchaseFromIntake(row: IntakeRow, index: number, defaults?: IntakeDefaults): PurchaseRecord {
  const id = fieldText(row, PURCHASE_ID_ALIASES);
  return {
    purchaseId: id === '' ? `PURCHASE-${String(index + 1)}` : id,
    date: requireDate(row, 'Purchase'),
    destinationState: stateOf(row, 'Purchase state', defaults),
    amountCents: amountCentsOf(row, 'Purchase'),
    taxPaidCents: taxPaidOf(row),
    ...withParish(parishOf(row, defaults)),
    ...withDomicile(domicileOf(row, defaults)),
  };
}
