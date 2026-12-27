/** Flexible CSV/JSON column aliases for sales, purchases, and nexus intake. */
import { canonKey, hasText } from '../core/errors.ts';

/** Buyer CSV/JSON row keyed by the original column names. */
export interface IntakeRow {
  readonly [column: string]: unknown;
}

/** Canonical sale/purchase field names accepted from buyer files. */
export const STATE_ALIASES = ['destinationState', 'state', 'state_code', 'stateCode'] as const;
export const PARISH_ALIASES = ['parish', 'county', 'parish_name', 'parishName'] as const;
export const DOMICILE_ALIASES = ['domicile', 'domicileCode', 'domicile_code', 'domicile_name', 'domicileName'] as const;
export const JURISDICTION_ALIASES = ['jurisdiction'] as const;
export const DATE_ALIASES = ['date', 'sale_date', 'saleDate', 'invoice_date', 'invoiceDate', 'transaction_date', 'transactionDate'] as const;
export const CENTS_ALIASES = ['amountCents', 'amount_cents'] as const;
export const DOLLAR_ALIASES = [
  'taxable_sales', 'taxableSales', 'taxable', 'gross_sales', 'grossSales', 'gross',
  'sales_amount', 'salesAmount', 'amount',
] as const;
export const TX_ALIASES = ['transactions', 'tx_count', 'txCount', 'transactionCount', 'transaction_count'] as const;
export const GROSS_DOLLAR_ALIASES = ['gross_sales', 'grossSales', 'gross'] as const;
export const TAXABLE_DOLLAR_ALIASES = ['taxable_sales', 'taxableSales', 'taxable'] as const;
export const GENERIC_DOLLAR_ALIASES = ['sales_amount', 'salesAmount', 'amount'] as const;
export const EXEMPT_DOLLAR_ALIASES = ['exempt_sales', 'exemptSales', 'exempt'] as const;
export const EXEMPT_CENTS_ALIASES = ['exemptSalesCents', 'exempt_sales_cents'] as const;
export const TAX_COLLECTED_ALIASES = ['tax_collected', 'taxCollected', 'taxCollectedCents'] as const;
export const SALE_ID_ALIASES = ['saleId', 'sale_id', 'id'] as const;
export const CERTIFICATE_ID_ALIASES = ['certificateId', 'certificate_id', 'cert_id', 'certId'] as const;
export const CUSTOMER_ID_ALIASES = ['customerId', 'customer_id', 'customer'] as const;
export const EXEMPTION_REASON_ALIASES = ['exemptionReason', 'exemption_reason', 'reasonCode', 'reason_code'] as const;
export const PURCHASE_PURPOSE_ALIASES = ['purchasePurpose', 'purchase_purpose'] as const;
export const PURCHASE_ID_ALIASES = ['purchaseId', 'purchase_id', 'id'] as const;
export const TAX_PAID_CENTS_ALIASES = ['taxPaidCents', 'tax_paid_cents'] as const;
export const TAX_PAID_DOLLAR_ALIASES = ['tax_paid', 'taxPaid'] as const;

function indexRow(row: IntakeRow): Map<string, unknown> {
  const map = new Map<string, unknown>();
  for (const [key, value] of Object.entries(row)) map.set(canonKey(key), value);
  return map;
}

/** Returns the first present alias value from a record. */
export function fieldValue(row: IntakeRow, aliases: readonly string[]): unknown {
  const map = indexRow(row);
  for (const alias of aliases) {
    const hit = map.get(canonKey(alias));
    if (hit !== undefined && hit !== '') return hit;
  }
  return undefined;
}

/** Returns the first present alias as trimmed text. */
export function fieldText(row: IntakeRow, aliases: readonly string[]): string {
  const value = fieldValue(row, aliases);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return hasText(value) ? value.trim() : '';
}

/** True when any alias is present on the record or header list. */
export function hasAnyAlias(keys: readonly string[], aliases: readonly string[]): boolean {
  const present = new Set(keys.map((key) => canonKey(key)));
  return aliases.some((alias) => present.has(canonKey(alias)));
}

/** Collects unique keys from a list of records. */
export function recordKeys(rows: readonly IntakeRow[]): string[] {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) keys.add(key);
  }
  return [...keys];
}
