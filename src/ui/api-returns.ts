/** Return prep, save, list, GL remittance, and JSON/CSV export handlers. */
import { exportGlRemittance, exportGlSalesInvoice, exportGlUseTaxAccrual } from '../bridge/gl.ts';
import { fail, safeUpper } from '../core/errors.ts';
import { findLouisianaDomicile, getLouisianaParish } from '../rates/lookup.ts';
import { listSavedReturns, periodBounds, prepareReturn, saveDraftReturn, toParishEfileWorksheet, worksheetToCsv } from '../returns/index.ts';
import type { FilingFrequency } from '../store/types.ts';
import { loadClientStore } from '../store/vault.ts';
import type { UiRequestBody } from './http.ts';
import { mergeUiIntake } from './ui-intake.ts';
import { ensureUiStore } from './workspace.ts';

export { importUiIntake, listSalesPayload } from './ui-intake.ts';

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

function prepared(dir: string, body: UiRequestBody) {
  const ctx = ensureUiStore(dir);
  const frequency = asFrequency(body['frequency']);
  const year = asInt(body['year'], ctx.store.taxYear);
  const bounds = periodBounds(year, frequency, asInt(body['period'], 1));
  requirePeriodActivity(ctx.store, bounds.start, bounds.end);
  const worksheet = prepareReturn({
    store: ctx.store,
    periodKey: bounds.periodKey,
    frequency,
    state: safeUpper(asString(body['state'], ctx.profile.state || 'LA')) || 'LA',
    timely: body['timely'] !== false,
    periodStart: bounds.start,
    periodEnd: bounds.end,
  });
  return { ctx, worksheet, bounds };
}

function requirePeriodActivity(store: ReturnType<typeof ensureUiStore>['store'], start: string, end: string): void {
  const sales = store.sales.some((row) => row.date >= start && row.date <= end);
  const purchases = store.purchases.some((row) => row.date >= start && row.date <= end);
  if (!sales && !purchases) {
    fail('INVALID_INPUT', 'Import sales or purchases for this period before preparing a return.');
  }
}

function namedSchedule(worksheet: ReturnType<typeof prepareReturn>) {
  return {
    ...worksheet,
    parishSchedule: worksheet.parishSchedule.map((row) => ({
      ...row,
      domicileName: findLouisianaDomicile(getLouisianaParish(row.parish), row.domicileCode)?.name ?? '',
    })),
  };
}

/** Prepares a period return, parish e-file, and balanced GL journals. */
export function prepReturnPayload(dir: string, body: UiRequestBody): unknown {
  mergeUiIntake(dir, body);
  const { ctx, worksheet, bounds } = prepared(dir, body);
  const named = namedSchedule(worksheet);
  return {
    r1029: named,
    parishEfile: named.state === 'LA' ? toParishEfileWorksheet(named) : null,
    ...journalsFor(ctx, worksheet, bounds.end),
    csv: worksheetToCsv(worksheet),
    json: worksheet,
    savedReturns: listSavedReturns(ctx.store),
  };
}

/** Recomputes the period return and saves it as a draft on the client file. */
export function saveReturnPayload(dir: string, body: UiRequestBody): unknown {
  const payload = prepReturnPayload(dir, body) as { r1029: ReturnType<typeof prepareReturn> };
  const ctx = ensureUiStore(dir);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  const savedAt = typeof body['savedAt'] === 'string' && body['savedAt'].trim() !== ''
    ? body['savedAt']
    : new Date().toISOString();
  const saved = saveDraftReturn({ dir: ctx.storeDir, store, worksheet: payload.r1029, savedAt });
  return { ...payload, saved, savedReturns: listSavedReturns(loadClientStore(ctx.storeDir, ctx.store.clientId)) };
}

/** Lists saved draft and filed returns for the active client. */
export function listReturnsPayload(dir: string): unknown {
  const ctx = ensureUiStore(dir);
  return { savedReturns: listSavedReturns(ctx.store) };
}
