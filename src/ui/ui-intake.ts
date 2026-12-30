/** Merge sales and purchases pasted or uploaded in the local UI. */
import { fail, SalesTaxError } from '../core/errors.ts';
import { withChosenDomicile } from '../rates/domicile.ts';
import { findLouisianaDomicile, getLouisianaParish } from '../rates/lookup.ts';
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
  }, ctx.profile);
}

function chosenOf(body: UiRequestBody): { parish?: string; domicile?: string } {
  return {
    ...(asString(body['parish']) === '' ? {} : { parish: asString(body['parish']) }),
    ...(asString(body['domicile']) === '' ? {} : { domicile: asString(body['domicile']) }),
  };
}

function applyChosen<T extends { parish?: string; domicileCode?: string; destinationState?: string }>(
  rows: readonly T[],
  chosen: { parish?: string; domicile?: string },
): T[] {
  return rows.map((row) => withChosenDomicile(row, chosen));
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
  const chosen = chosenOf(body);
  store.sales = applyChosen(canonicalizeSales(store.sales), chosen);
  store.purchases = applyChosen(store.purchases, chosen);
  const sales = salesText === ''
    ? { rows: store.sales, counts: { imported: 0, skipped: 0 } }
    : mergeSalesIdempotent(store.sales, applyChosen(parseSalesIntake(salesText, defaults), chosen));
  const purchases = purchasesText === ''
    ? { rows: store.purchases, counts: { imported: 0, skipped: 0 } }
    : mergePurchasesIdempotent(store.purchases, applyChosen(parsePurchasesIntake(purchasesText, defaults), chosen));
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

function locationName(parish: string | undefined, code: string | undefined): string {
  if (parish === undefined || code === undefined || parish.trim() === '') return '';
  try {
    return findLouisianaDomicile(getLouisianaParish(parish), code)?.name ?? '';
  } catch (err) {
    if (err instanceof SalesTaxError) return '';
    throw err;
  }
}

function saleView(row: { saleId: string; date: string; destinationState: string; parish?: string; domicileCode?: string; amountCents: number; exemptSalesCents?: number }) {
  return {
    saleId: row.saleId,
    date: row.date,
    state: row.destinationState,
    parish: row.parish ?? '',
    domicileCode: row.domicileCode ?? '',
    domicileName: locationName(row.parish, row.domicileCode),
    amountCents: row.amountCents,
    exemptSalesCents: row.exemptSalesCents ?? 0,
  };
}

function purchaseView(row: { purchaseId: string; date: string; destinationState: string; parish?: string; domicileCode?: string; amountCents: number; taxPaidCents: number }) {
  return {
    purchaseId: row.purchaseId,
    date: row.date,
    state: row.destinationState,
    parish: row.parish ?? '',
    domicileCode: row.domicileCode ?? '',
    domicileName: locationName(row.parish, row.domicileCode),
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
