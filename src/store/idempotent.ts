/** Deterministic sales/purchase import fingerprints for idempotent re-runs. */
import { sha256Canonical } from '../core/canonical.ts';
import type { PurchaseRecord, SaleRecord } from './types.ts';

/** Counts from an idempotent intake merge. */
export interface MergeCounts {
  readonly imported: number;
  readonly skipped: number;
}

function saleIdentity(sale: SaleRecord): Record<string, unknown> {
  return {
    saleId: sale.saleId,
    date: sale.date,
    destinationState: sale.destinationState,
    parish: sale.parish,
    domicileCode: sale.domicileCode,
    amountCents: sale.amountCents,
    customerId: sale.customerId,
    certificateId: sale.certificateId,
    exemptionReason: sale.exemptionReason,
    exemptSalesCents: sale.exemptSalesCents,
    purchasePurpose: sale.purchasePurpose,
  };
}

function purchaseIdentity(purchase: PurchaseRecord): Record<string, unknown> {
  return {
    purchaseId: purchase.purchaseId,
    date: purchase.date,
    destinationState: purchase.destinationState,
    parish: purchase.parish,
    domicileCode: purchase.domicileCode,
    amountCents: purchase.amountCents,
    taxPaidCents: purchase.taxPaidCents,
  };
}

/** SHA-256 content hash of a canonical sale row. */
export function saleContentHash(sale: SaleRecord): string {
  return sha256Canonical(saleIdentity(sale));
}

/** SHA-256 content hash of a canonical purchase row. */
export function purchaseContentHash(purchase: PurchaseRecord): string {
  return sha256Canonical(purchaseIdentity(purchase));
}

function mergeByHash<T>(
  existing: readonly T[],
  incoming: readonly T[],
  hashOf: (row: T) => string,
): { rows: T[]; counts: MergeCounts } {
  const seen = new Set(existing.map((row) => hashOf(row)));
  const rows = [...existing];
  let imported = 0;
  let skipped = 0;
  for (const row of incoming) {
    const hash = hashOf(row);
    if (seen.has(hash)) {
      skipped += 1;
      continue;
    }
    seen.add(hash);
    rows.push(row);
    imported += 1;
  }
  return { rows, counts: { imported, skipped } };
}

/** Appends sales that are not already present by content hash. */
export function mergeSalesIdempotent(
  existing: readonly SaleRecord[],
  incoming: readonly SaleRecord[],
): { rows: SaleRecord[]; counts: MergeCounts } {
  return mergeByHash(existing, incoming, saleContentHash);
}

/** Appends purchases that are not already present by content hash. */
export function mergePurchasesIdempotent(
  existing: readonly PurchaseRecord[],
  incoming: readonly PurchaseRecord[],
): { rows: PurchaseRecord[]; counts: MergeCounts } {
  return mergeByHash(existing, incoming, purchaseContentHash);
}

/** Reads a stored fingerprint list, ignoring malformed values. */
export function fingerprintList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((row): row is string => typeof row === 'string' && row.length > 0);
}
