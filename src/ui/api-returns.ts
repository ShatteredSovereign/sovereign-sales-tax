/** Return prep, GL remittance, and JSON/CSV export handlers. */
import { exportGlRemittance, exportGlSalesInvoice, exportGlUseTaxAccrual } from '../bridge/gl.ts';
import { getLouisianaParish } from '../rates/lookup.ts';
import { periodBounds, prepareReturn, toParishEfileWorksheet, worksheetToCsv } from '../returns/index.ts';
import type { FilingFrequency, PurchaseRecord, SaleRecord } from '../store/types.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import { parseRecords } from './csv.ts';
import type { UiRequestBody } from './http.ts';
import { ensureUiStore } from './workspace.ts';

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback;
}

function asFrequency(raw: unknown): FilingFrequency {
  if (raw === 'quarterly' || raw === 'annual' || raw === 'monthly') return raw;
  return 'monthly';
}

function asInt(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
  if (typeof raw === 'string' && /^-?\d+$/.test(raw)) return Number(raw);
  return fallback;
}

function asCents(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) ? raw : 0;
}

function parishFields(row: Record<string, unknown>): { parish?: string; domicileCode?: string } {
  if (typeof row['parish'] !== 'string' || row['parish'].trim() === '') return {};
  const parish = row['parish'].trim();
  if (typeof row['domicileCode'] === 'string' && row['domicileCode'].trim() !== '') {
    return { parish, domicileCode: row['domicileCode'].trim() };
  }
  try {
    return { parish, domicileCode: getLouisianaParish(parish).defaultDomicileCode };
  } catch {
    return { parish };
  }
}

function saleFromRow(row: Record<string, unknown>): SaleRecord {
  return {
    saleId: asString(row['saleId'], 'SALE'),
    date: asString(row['date'], '2026-01-01'),
    destinationState: asString(row['destinationState'], 'LA').toUpperCase(),
    amountCents: asCents(row['amountCents']),
    ...parishFields(row),
    ...(row['isMarketplaceFacilitator'] === true ? { isMarketplaceFacilitator: true } : {}),
    ...(row['isExemptResale'] === true ? { isExemptResale: true } : {}),
  };
}

function purchaseFromRow(row: Record<string, unknown>): PurchaseRecord {
  return {
    purchaseId: asString(row['purchaseId'], 'PURCHASE'),
    date: asString(row['date'], '2026-01-01'),
    destinationState: asString(row['destinationState'], 'LA').toUpperCase(),
    amountCents: asCents(row['amountCents']),
    taxPaidCents: asCents(row['taxPaidCents']),
    ...parishFields(row),
  };
}

function mergeIntake(dir: string, body: UiRequestBody): void {
  const ctx = ensureUiStore(dir);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  const salesText = asString(body['salesText'], '');
  const purchasesText = asString(body['purchasesText'], '');
  if (salesText !== '') store.sales = parseRecords(salesText).map(saleFromRow);
  if (purchasesText !== '') store.purchases = parseRecords(purchasesText).map(purchaseFromRow);
  saveClientStore(ctx.storeDir, store);
}

function journalsFor(ctx: ReturnType<typeof ensureUiStore>, worksheet: ReturnType<typeof prepareReturn>, date: string) {
  const purchaseCents = ctx.store.purchases.reduce((sum, row) => sum + row.amountCents, 0);
  return {
    gl: exportGlRemittance(worksheet, date),
    invoice: exportGlSalesInvoice({
      date,
      taxableSalesCents: worksheet.taxableSalesCents,
      stateTaxCents: worksheet.stateTaxCents,
      localTaxCents: worksheet.localTaxCents,
    }),
    useTax: exportGlUseTaxAccrual({
      date,
      purchaseCents,
      stateUseTaxCents: worksheet.stateUseTaxCents,
      localUseTaxCents: worksheet.localUseTaxCents,
    }),
  };
}

/** Prepares a period return, parish e-file, and balanced GL journals. */
export function prepReturnPayload(dir: string, body: UiRequestBody): unknown {
  mergeIntake(dir, body);
  const ctx = ensureUiStore(dir);
  const frequency = asFrequency(body['frequency']);
  const year = asInt(body['year'], ctx.store.taxYear);
  const bounds = periodBounds(year, frequency, asInt(body['period'], 1));
  const worksheet = prepareReturn({
    store: ctx.store,
    periodKey: bounds.periodKey,
    frequency,
    state: asString(body['state'], ctx.profile.state || 'LA'),
    timely: body['timely'] !== false,
    periodStart: bounds.start,
    periodEnd: bounds.end,
  });
  return {
    r1029: worksheet,
    parishEfile: worksheet.state === 'LA' ? toParishEfileWorksheet(worksheet) : null,
    ...journalsFor(ctx, worksheet, bounds.end),
    csv: worksheetToCsv(worksheet),
    json: worksheet,
  };
}
