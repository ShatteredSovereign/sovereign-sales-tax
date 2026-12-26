/** Period return preparation: taxable/exempt split, use tax, vendor compensation. */
import { fail } from '../core/errors.ts';
import { calendarMonthKey } from '../core/dates.ts';
import type { ClientStore, FilingFrequency } from '../store/types.ts';
import { accumulateSale, emptyAcc, type Accumulators } from './accumulate.ts';
import { computeDelinquentPenaltyCents, paymentIsTimely, resolveDaysLate } from './penalty.ts';
import type { ExemptBucket, ReturnWorksheet } from './types.ts';
import { useTaxForPurchase } from './use-tax.ts';
import { computeVendorCompensationByMonth, LA_STATE_VENDOR_COMP } from './vendor-comp.ts';

/** Inputs required to prepare a period return worksheet. */
export interface PrepareReturnInput {
  readonly store: ClientStore;
  readonly periodKey: string;
  readonly frequency: FilingFrequency;
  readonly state: string;
  readonly timely: boolean;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly dueDate?: string;
  readonly filedDate?: string;
  readonly paidDate?: string;
  readonly daysLate?: number;
}

interface UseTaxTotals {
  stateUseTax: number;
  localUseTax: number;
}

function inPeriod(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

function collectUseTax(store: ClientStore, input: PrepareReturnInput, monthly: Map<string, number>): UseTaxTotals {
  let stateUseTax = 0;
  let localUseTax = 0;
  for (const purchase of store.purchases) {
    if (purchase.destinationState !== input.state || !inPeriod(purchase.date, input.periodStart, input.periodEnd)) continue;
    const split = useTaxForPurchase(purchase);
    stateUseTax += split.stateUseTaxCents;
    localUseTax += split.localUseTaxCents;
    const key = calendarMonthKey(purchase.date);
    monthly.set(key, (monthly.get(key) ?? 0) + split.stateUseTaxCents);
  }
  return { stateUseTax, localUseTax };
}

function monthlyBuckets(map: Map<string, number>): { month: string; taxDueCents: number }[] {
  return [...map.entries()].map(([month, taxDueCents]) => ({ month, taxDueCents }));
}

function filingIsTimely(input: PrepareReturnInput, daysLate: number): boolean {
  if (!input.timely) return false;
  if (input.paidDate === undefined) return daysLate === 0;
  if (input.dueDate === undefined || input.filedDate === undefined) return daysLate === 0;
  return input.filedDate <= input.dueDate;
}

function laVendor(input: PrepareReturnInput, monthly: Map<string, number>, daysLate: number): number {
  if (input.state !== 'LA') return 0;
  const timely = filingIsTimely(input, daysLate) && paymentIsTimely(input);
  return computeVendorCompensationByMonth({
    monthly: monthlyBuckets(monthly),
    timely,
    rule: LA_STATE_VENDOR_COMP,
  });
}

function settleLa(
  acc: Accumulators,
  use: UseTaxTotals,
  vendor: number,
  penalty: number,
): { netDueCents: number; localNetDueCents: number } {
  return {
    netDueCents: acc.stateTax + use.stateUseTax - vendor + penalty,
    localNetDueCents: acc.localTax + use.localUseTax,
  };
}

function settleGeneric(
  acc: Accumulators,
  use: UseTaxTotals,
  vendor: number,
  penalty: number,
): { netDueCents: number; localNetDueCents: number } {
  const localNetDueCents = acc.localTax + use.localUseTax;
  return {
    netDueCents: acc.stateTax + acc.localTax + use.stateUseTax + use.localUseTax - vendor + penalty,
    localNetDueCents,
  };
}

function collectSales(input: PrepareReturnInput): Accumulators {
  const acc = emptyAcc();
  for (const sale of input.store.sales) {
    if (sale.destinationState !== input.state || !inPeriod(sale.date, input.periodStart, input.periodEnd)) continue;
    accumulateSale(input.store, sale, acc);
  }
  return acc;
}

/** Prepares a filing worksheet from the client store. */
export function prepareReturn(input: PrepareReturnInput): ReturnWorksheet {
  if (input.store.returns[input.periodKey]?.immutable) {
    fail('PERIOD_LOCKED', `Period ${input.periodKey} is filed and immutable.`);
  }
  const acc = collectSales(input);
  const use = collectUseTax(input.store, input, acc.monthlyStateTax);
  const daysLate = resolveDaysLate(input);
  const vendor = laVendor(input, acc.monthlyStateTax, daysLate);
  const unpaidState = acc.stateTax + use.stateUseTax;
  const penalty = input.state === 'LA' ? computeDelinquentPenaltyCents(unpaidState, daysLate) : 0;
  const settled = input.state === 'LA' ? settleLa(acc, use, vendor, penalty) : settleGeneric(acc, use, vendor, penalty);
  const exemptByReason: ExemptBucket[] = [...acc.reasons.entries()].map(([reasonCode, amountCents]) => ({ reasonCode, amountCents }));
  const form = input.state === 'LA' ? 'LA-R-1029' : 'GENERIC-STATE-LOCAL';
  return {
    form,
    clientId: input.store.clientId,
    taxYear: input.store.taxYear,
    periodKey: input.periodKey,
    frequency: input.frequency,
    state: input.state,
    grossSalesCents: acc.gross,
    exemptSalesCents: acc.exempt,
    taxableSalesCents: acc.taxable,
    taxCollectedCents: acc.stateTax + acc.localTax,
    stateTaxCents: acc.stateTax,
    localTaxCents: acc.localTax,
    useTaxCents: use.stateUseTax + use.localUseTax,
    stateUseTaxCents: use.stateUseTax,
    localUseTaxCents: use.localUseTax,
    vendorCompensationCents: vendor,
    penaltyCents: penalty,
    daysLate,
    netDueCents: settled.netDueCents,
    localNetDueCents: settled.localNetDueCents,
    exemptByReason,
    parishSchedule: [...acc.parishes.values()],
    blockedExemptSaleIds: acc.blocked,
    certificateDiagnostics: acc.diagnostics,
  };
}
