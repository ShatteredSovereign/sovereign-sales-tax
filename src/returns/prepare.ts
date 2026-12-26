/** Period return preparation: taxable/exempt split, use tax, vendor compensation. */
import { fail } from '../core/errors.ts';
import { evaluateExemption } from '../certificates/evaluate.ts';
import { computeLineTaxCents } from '../rates/compute.ts';
import type { ClientStore, FilingFrequency, PurchaseRecord, SaleRecord } from '../store/types.ts';
import type { ExemptBucket, ParishScheduleLine, ReturnWorksheet } from './types.ts';
import { computeVendorCompensation, LA_STATE_VENDOR_COMP, monthsForFrequency } from './vendor-comp.ts';

export interface PrepareReturnInput {
  readonly store: ClientStore;
  readonly periodKey: string;
  readonly frequency: FilingFrequency;
  readonly state: string;
  readonly timely: boolean;
  readonly periodStart: string;
  readonly periodEnd: string;
}

interface SaleSplit {
  exempt: boolean;
  blocked: boolean;
  reason: string;
}

interface Accumulators {
  gross: number;
  exempt: number;
  taxable: number;
  stateTax: number;
  localTax: number;
  reasons: Map<string, number>;
  parishes: Map<string, ParishScheduleLine>;
  blocked: string[];
}

function inPeriod(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

function claimedExempt(sale: SaleRecord): boolean {
  return sale.certificateId !== undefined || sale.exemptionReason !== undefined;
}

function saleExempt(store: ClientStore, sale: SaleRecord): SaleSplit {
  if (!claimedExempt(sale)) return { exempt: false, blocked: false, reason: '' };
  const decision = evaluateExemption({
    certificates: store.certificates,
    issuingState: sale.destinationState,
    transactionDate: sale.date,
    ...(sale.certificateId === undefined ? {} : { certificateId: sale.certificateId }),
    ...(sale.customerId === undefined ? {} : { customerId: sale.customerId }),
  });
  if (!decision.allowed) return { exempt: false, blocked: true, reason: decision.reason };
  return { exempt: true, blocked: false, reason: decision.certificate?.reasonCode ?? sale.exemptionReason ?? 'exempt' };
}

function addParish(
  map: Map<string, ParishScheduleLine>,
  sale: SaleRecord,
  split: { readonly taxable: number; readonly exempt: number; readonly localTax: number },
): void {
  if (!sale.parish || !sale.domicileCode) return;
  const key = `${sale.parish}:${sale.domicileCode}`;
  const prev = map.get(key) ?? {
    parish: sale.parish,
    domicileCode: sale.domicileCode,
    grossSalesCents: 0,
    exemptSalesCents: 0,
    taxableSalesCents: 0,
    localTaxCents: 0,
  };
  map.set(key, {
    ...prev,
    grossSalesCents: prev.grossSalesCents + sale.amountCents,
    exemptSalesCents: prev.exemptSalesCents + split.exempt,
    taxableSalesCents: prev.taxableSalesCents + split.taxable,
    localTaxCents: prev.localTaxCents + split.localTax,
  });
}

function taxSale(sale: SaleRecord): { stateTax: number; localTax: number } {
  const tax = computeLineTaxCents({
    amountCents: sale.amountCents,
    state: sale.destinationState,
    date: sale.date,
    ...(sale.parish === undefined ? {} : { parish: sale.parish }),
    ...(sale.domicileCode === undefined ? {} : { domicileCode: sale.domicileCode }),
  });
  return { stateTax: tax.stateTaxCents, localTax: tax.localTaxCents };
}

function accumulateSale(store: ClientStore, sale: SaleRecord, acc: Accumulators): void {
  acc.gross += sale.amountCents;
  const split = saleExempt(store, sale);
  if (split.blocked) acc.blocked.push(sale.saleId);
  if (split.exempt) {
    acc.exempt += sale.amountCents;
    acc.reasons.set(split.reason, (acc.reasons.get(split.reason) ?? 0) + sale.amountCents);
    addParish(acc.parishes, sale, { taxable: 0, exempt: sale.amountCents, localTax: 0 });
    return;
  }
  acc.taxable += sale.amountCents;
  const tax = taxSale(sale);
  acc.stateTax += tax.stateTax;
  acc.localTax += tax.localTax;
  addParish(acc.parishes, sale, { taxable: sale.amountCents, exempt: 0, localTax: tax.localTax });
}

function useTaxForPurchase(purchase: PurchaseRecord): number {
  const computed = computeLineTaxCents({
    amountCents: purchase.amountCents,
    state: purchase.destinationState,
    date: purchase.date,
    ...(purchase.parish === undefined ? {} : { parish: purchase.parish }),
    ...(purchase.domicileCode === undefined ? {} : { domicileCode: purchase.domicileCode }),
  });
  const unpaid = computed.totalTaxCents - purchase.taxPaidCents;
  return unpaid > 0 ? unpaid : 0;
}

function emptyAcc(): Accumulators {
  return {
    gross: 0, exempt: 0, taxable: 0, stateTax: 0, localTax: 0,
    reasons: new Map(), parishes: new Map(), blocked: [],
  };
}

function collectUseTax(store: ClientStore, input: PrepareReturnInput): number {
  let useTax = 0;
  for (const purchase of store.purchases) {
    if (purchase.destinationState !== input.state || !inPeriod(purchase.date, input.periodStart, input.periodEnd)) continue;
    useTax += useTaxForPurchase(purchase);
  }
  return useTax;
}

/** Prepares a filing worksheet from the client store. */
export function prepareReturn(input: PrepareReturnInput): ReturnWorksheet {
  if (input.store.returns[input.periodKey]?.immutable) {
    fail('PERIOD_LOCKED', `Period ${input.periodKey} is filed and immutable.`);
  }
  const acc = emptyAcc();
  for (const sale of input.store.sales) {
    if (sale.destinationState !== input.state || !inPeriod(sale.date, input.periodStart, input.periodEnd)) continue;
    accumulateSale(input.store, sale, acc);
  }
  const useTax = collectUseTax(input.store, input);
  const taxCollected = acc.stateTax + acc.localTax;
  const vendor = input.state === 'LA'
    ? computeVendorCompensation({
      taxDueCents: acc.stateTax,
      timely: input.timely,
      monthsInPeriod: monthsForFrequency(input.frequency),
      rule: LA_STATE_VENDOR_COMP,
    })
    : 0;
  const exemptByReason: ExemptBucket[] = [...acc.reasons.entries()].map(([reasonCode, amountCents]) => ({ reasonCode, amountCents }));
  return {
    form: input.state === 'LA' ? 'LA-R-1029' : 'GENERIC-STATE-LOCAL',
    clientId: input.store.clientId,
    taxYear: input.store.taxYear,
    periodKey: input.periodKey,
    frequency: input.frequency,
    state: input.state,
    grossSalesCents: acc.gross,
    exemptSalesCents: acc.exempt,
    taxableSalesCents: acc.taxable,
    taxCollectedCents: taxCollected,
    stateTaxCents: acc.stateTax,
    localTaxCents: acc.localTax,
    useTaxCents: useTax,
    vendorCompensationCents: vendor,
    netDueCents: taxCollected + useTax - vendor,
    exemptByReason,
    parishSchedule: [...acc.parishes.values()],
    blockedExemptSaleIds: acc.blocked,
  };
}
