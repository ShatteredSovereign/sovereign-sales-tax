/** Return prep, GL remittance, and JSON/CSV export handlers. */
import { exportGlRemittance, exportGlSalesInvoice, exportGlUseTaxAccrual } from '../bridge/gl.ts';
import { safeUpper } from '../core/errors.ts';
import { withDefaultDomicile } from '../rates/domicile.ts';
import { periodBounds, prepareReturn, toParishEfileWorksheet, worksheetToCsv } from '../returns/index.ts';
import { mergeIntakeDefaults } from '../store/intake-defaults.ts';
import { canonicalizeSales, parsePurchasesIntake, parseSalesIntake } from '../store/intake.ts';
import type { FilingFrequency } from '../store/types.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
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

function mergeIntake(dir: string, body: UiRequestBody): void {
  const ctx = ensureUiStore(dir);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  const salesText = asString(body['salesText'], '');
  const purchasesText = asString(body['purchasesText'], '');
  const defaults = mergeIntakeDefaults({
    state: asString(body['state'], ''),
    parish: asString(body['parish'], ''),
    domicile: asString(body['domicile'], ''),
  }, ctx.profile);
  store.sales = canonicalizeSales(store.sales).map((sale) => withDefaultDomicile(sale));
  if (salesText !== '') store.sales = parseSalesIntake(salesText, defaults).map((sale) => withDefaultDomicile(sale));
  if (purchasesText !== '') store.purchases = parsePurchasesIntake(purchasesText, defaults).map((row) => withDefaultDomicile(row));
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
    state: safeUpper(asString(body['state'], ctx.profile.state || 'LA')) || 'LA',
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
