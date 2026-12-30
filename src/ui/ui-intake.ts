/** Merge sales and purchases pasted or uploaded in the local UI. */
import { fail } from '../core/errors.ts';
import { withDefaultDomicile } from '../rates/domicile.ts';
import { mergePurchasesIdempotent, mergeSalesIdempotent } from '../store/idempotent.ts';
import { mergeIntakeDefaults } from '../store/intake-defaults.ts';
import { canonicalizeSales, parsePurchasesIntake, parseSalesIntake } from '../store/intake.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import type { UiRequestBody } from './http.ts';
import { ensureUiStore } from './workspace.ts';

const LIST_CAP = 500;

/** Counts from one UI sales or purchases import. */
export interface UiIntakeResult {
  readonly importedSales: number;
  readonly skippedSales: number;
  readonly importedPurchases: number;
  readonly skippedPurchases: number;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function defaultsOf(dir: string, body: UiRequestBody) {
  const ctx = ensureUiStore(dir);
  return mergeIntakeDefaults({
    state: asString(body['state']),
    parish: asString(body['parish']),
    domicile: asString(body['domicile']),
  }, ctx.profile);
}

function requireImportText(salesText: string, purchasesText: string): void {
  if (salesText === '' && purchasesText === '') {
    fail('INVALID_INPUT', 'Choose a sales or purchases file, or paste the rows, before importing.');
  }
}

/** Canonicalizes stored rows and appends newly imported sales and purchases. */
export function mergeUiIntake(dir: string, body: UiRequestBody): UiIntakeResult {
  const ctx = ensureUiStore(dir);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  const salesText = asString(body['salesText']);
  const purchasesText = asString(body['purchasesText']);
  const defaults = defaultsOf(dir, body);
  store.sales = canonicalizeSales(store.sales).map((sale) => withDefaultDomicile(sale));
  store.purchases = store.purchases.map((row) => withDefaultDomicile(row));
  const sales = salesText === ''
    ? { rows: store.sales, counts: { imported: 0, skipped: 0 } }
    : mergeSalesIdempotent(store.sales, parseSalesIntake(salesText, defaults).map((sale) => withDefaultDomicile(sale)));
  const purchases = purchasesText === ''
    ? { rows: store.purchases, counts: { imported: 0, skipped: 0 } }
    : mergePurchasesIdempotent(
      store.purchases,
      parsePurchasesIntake(purchasesText, defaults).map((row) => withDefaultDomicile(row)),
    );
  store.sales = sales.rows;
  store.purchases = purchases.rows;
  saveClientStore(ctx.storeDir, store);
  return {
    importedSales: sales.counts.imported,
    skippedSales: sales.counts.skipped,
    importedPurchases: purchases.counts.imported,
    skippedPurchases: purchases.counts.skipped,
  };
}

/** Imports sales or purchases and fails closed when both inputs are empty. */
export function importUiIntake(dir: string, body: UiRequestBody): UiIntakeResult {
  requireImportText(asString(body['salesText']), asString(body['purchasesText']));
  return mergeUiIntake(dir, body);
}

function saleView(row: { saleId: string; date: string; destinationState: string; parish?: string; amountCents: number; exemptSalesCents?: number }) {
  return {
    saleId: row.saleId,
    date: row.date,
    state: row.destinationState,
    parish: row.parish ?? '',
    amountCents: row.amountCents,
    exemptSalesCents: row.exemptSalesCents ?? 0,
  };
}

function purchaseView(row: { purchaseId: string; date: string; destinationState: string; parish?: string; amountCents: number; taxPaidCents: number }) {
  return {
    purchaseId: row.purchaseId,
    date: row.date,
    state: row.destinationState,
    parish: row.parish ?? '',
    amountCents: row.amountCents,
    taxPaidCents: row.taxPaidCents,
  };
}

/** Lists stored sales and purchases for the return-prep panel. */
export function listSalesPayload(dir: string): unknown {
  const ctx = ensureUiStore(dir);
  const sales = ctx.store.sales;
  const purchases = ctx.store.purchases;
  return {
    salesCount: sales.length,
    purchasesCount: purchases.length,
    truncated: sales.length > LIST_CAP || purchases.length > LIST_CAP,
    sales: sales.slice(0, LIST_CAP).map(saleView),
    purchases: purchases.slice(0, LIST_CAP).map(purchaseView),
  };
}
