/** Exemption identity fields preserved from buyer sales CSV/JSON rows. */
import { fail } from '../core/errors.ts';
import type { PurchasePurpose, SaleRecord } from './types.ts';
import {
  CERTIFICATE_ID_ALIASES,
  CUSTOMER_ID_ALIASES,
  EXEMPTION_REASON_ALIASES,
  fieldText,
  PURCHASE_PURPOSE_ALIASES,
  type IntakeRow,
} from './columns.ts';

const PURPOSES = new Set<PurchasePurpose>([
  'resale', 'manufacturing', 'agriculture', 'nonprofit', 'government', 'internal-use', 'general',
]);

const REASON_PURPOSE: Readonly<Record<string, PurchasePurpose>> = {
  RESALE: 'resale',
  WHOLESALE: 'resale',
  MFG: 'manufacturing',
  MANUFACTURING: 'manufacturing',
  AG: 'agriculture',
  AGRICULTURE: 'agriculture',
  NONPROFIT: 'nonprofit',
  GOV: 'government',
  GOVERNMENT: 'government',
};

function optionalText(row: IntakeRow, aliases: readonly string[]): string | undefined {
  const text = fieldText(row, aliases);
  return text === '' ? undefined : text;
}

/** Maps a free-text exemption reason or purpose onto a purchase-purpose token. */
export function purposeFromReason(raw: string | undefined): PurchasePurpose | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const upper = trimmed.toUpperCase();
  const mapped = REASON_PURPOSE[upper];
  if (mapped !== undefined) return mapped;
  const lower = trimmed.toLowerCase() as PurchasePurpose;
  return PURPOSES.has(lower) ? lower : undefined;
}

function parsePurpose(raw: string | undefined): PurchasePurpose | undefined {
  if (raw === undefined) return undefined;
  const mapped = purposeFromReason(raw);
  if (mapped !== undefined) return mapped;
  fail('INVALID_INPUT', `purchasePurpose must be one of ${[...PURPOSES].join(', ')}.`);
}

function withText<K extends string>(key: K, value: string | undefined): { [P in K]?: string } {
  return value === undefined ? {} : { [key]: value } as { [P in K]?: string };
}

/** Copies certificate, customer, reason, and purpose fields onto a sale. */
export function attachExemptionFields(sale: SaleRecord, row: IntakeRow): SaleRecord {
  const certificateId = optionalText(row, CERTIFICATE_ID_ALIASES);
  const customerId = optionalText(row, CUSTOMER_ID_ALIASES);
  const exemptionReason = optionalText(row, EXEMPTION_REASON_ALIASES);
  const listedPurpose = optionalText(row, PURCHASE_PURPOSE_ALIASES);
  const purchasePurpose = listedPurpose === undefined
    ? purposeFromReason(exemptionReason)
    : parsePurpose(listedPurpose);
  const resale = purchasePurpose === 'resale' || purposeFromReason(exemptionReason) === 'resale';
  return {
    ...sale,
    ...withText('certificateId', certificateId),
    ...withText('customerId', customerId),
    ...withText('exemptionReason', exemptionReason),
    ...(purchasePurpose === undefined ? {} : { purchasePurpose }),
    ...(resale ? { isExemptResale: true } : {}),
  };
}

function nonBlank(value: string | undefined): boolean {
  return (value?.trim() ?? '') !== '';
}

/** True when imported exemption identity is complete enough to honor without a vault miss. */
export function hasValidExemptionFields(sale: SaleRecord): boolean {
  if (!nonBlank(sale.exemptionReason)) return false;
  return nonBlank(sale.certificateId) || nonBlank(sale.customerId);
}
