/** Sale accumulation for period worksheets. */
import { calendarMonthKey } from '../core/dates.ts';
import { fail } from '../core/errors.ts';
import { evaluateExemption } from '../certificates/evaluate.ts';
import { computeLineTaxCents } from '../rates/compute.ts';
import { isStatutorilyExempt } from '../rates/taxability.ts';
import { assertExemptRange } from '../store/sale-amounts.ts';
import { hasValidExemptionFields, purposeFromReason } from '../store/sale-fields.ts';
import type { ClientStore, SaleRecord } from '../store/types.ts';
import type { CertificateDiagnostic, ParishScheduleLine } from './types.ts';

/** Exempt or taxable classification of one sale. */
export interface SaleSplit {
  readonly exempt: boolean;
  readonly blocked: boolean;
  readonly reason: string;
  readonly code: string;
}

/** Mutable period totals used while preparing a return. */
export interface Accumulators {
  gross: number;
  exempt: number;
  taxable: number;
  stateTax: number;
  localTax: number;
  reasons: Map<string, number>;
  parishes: Map<string, ParishScheduleLine>;
  blocked: string[];
  diagnostics: CertificateDiagnostic[];
  monthlyStateTax: Map<string, number>;
}

/** Creates zeroed period accumulators. */
export function emptyAcc(): Accumulators {
  return {
    gross: 0, exempt: 0, taxable: 0, stateTax: 0, localTax: 0,
    reasons: new Map(), parishes: new Map(), blocked: [], diagnostics: [],
    monthlyStateTax: new Map(),
  };
}

function claimedExempt(sale: SaleRecord): boolean {
  return sale.certificateId !== undefined || sale.exemptionReason !== undefined || sale.customerId !== undefined;
}

function statutoryExempt(sale: SaleRecord): boolean {
  return isStatutorilyExempt({
    state: sale.destinationState,
    date: sale.date,
    ...(sale.productCategory === undefined ? {} : { productCategory: sale.productCategory }),
    ...(sale.taxability === undefined ? {} : { taxability: sale.taxability }),
  });
}

function exemptionInput(store: ClientStore, sale: SaleRecord) {
  const purpose = sale.purchasePurpose ?? purposeFromReason(sale.exemptionReason);
  return {
    certificates: store.certificates,
    issuingState: sale.destinationState,
    transactionDate: sale.date,
    ...(sale.certificateId === undefined ? {} : { certificateId: sale.certificateId }),
    ...(sale.customerId === undefined ? {} : { customerId: sale.customerId }),
    ...(purpose === undefined ? {} : { purchasePurpose: purpose }),
  };
}

function allowedExempt(sale: SaleRecord, reasonCode: string | undefined): SaleSplit {
  return {
    exempt: true,
    blocked: false,
    reason: reasonCode ?? sale.exemptionReason ?? 'exempt',
    code: 'CERT_OK',
  };
}

function honorImportedExemption(sale: SaleRecord, code: string): SaleSplit | undefined {
  if (code !== 'CERT_MISSING' || !hasValidExemptionFields(sale)) return undefined;
  return allowedExempt(sale, sale.exemptionReason);
}

/** Classifies a sale as exempt, blocked, or taxable. */
export function saleExempt(store: ClientStore, sale: SaleRecord): SaleSplit {
  if (statutoryExempt(sale)) {
    return { exempt: true, blocked: false, reason: sale.taxability ?? sale.productCategory ?? 'exempt-service', code: 'STATUTORY_EXEMPT' };
  }
  if (!claimedExempt(sale)) return { exempt: false, blocked: false, reason: '', code: '' };
  const decision = evaluateExemption(exemptionInput(store, sale));
  if (decision.allowed) return allowedExempt(sale, decision.certificate?.reasonCode);
  const honored = honorImportedExemption(sale, decision.code);
  if (honored !== undefined) return honored;
  return { exempt: false, blocked: true, reason: decision.code, code: decision.code };
}

function listedExemptCents(sale: SaleRecord): number {
  const raw = sale.exemptSalesCents;
  if (raw === undefined) return 0;
  if (!Number.isSafeInteger(raw)) fail('INVALID_AMOUNT', 'exemptSalesCents must be a safe integer cent amount.');
  assertExemptRange(sale.amountCents, raw);
  return raw;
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

function taxSale(sale: SaleRecord, amountCents: number): { stateTax: number; localTax: number } {
  const tax = computeLineTaxCents({
    amountCents,
    state: sale.destinationState,
    date: sale.date,
    ...(sale.parish === undefined ? {} : { parish: sale.parish }),
    ...(sale.domicileCode === undefined ? {} : { domicileCode: sale.domicileCode }),
    ...(sale.productCategory === undefined ? {} : { productCategory: sale.productCategory }),
    ...(sale.taxability === undefined ? {} : { taxability: sale.taxability }),
  });
  return { stateTax: tax.stateTaxCents, localTax: tax.localTaxCents };
}

function addExempt(acc: Accumulators, amountCents: number, reason: string): void {
  acc.exempt += amountCents;
  acc.reasons.set(reason, (acc.reasons.get(reason) ?? 0) + amountCents);
}

function addTaxable(acc: Accumulators, sale: SaleRecord, taxableCents: number, exemptCents: number): void {
  acc.taxable += taxableCents;
  const tax = taxableCents === 0 ? { stateTax: 0, localTax: 0 } : taxSale(sale, taxableCents);
  acc.stateTax += tax.stateTax;
  acc.localTax += tax.localTax;
  if (tax.stateTax !== 0) addMonth(acc.monthlyStateTax, sale.date, tax.stateTax);
  addParish(acc.parishes, sale, { taxable: taxableCents, exempt: exemptCents, localTax: tax.localTax });
}

function addMonth(map: Map<string, number>, date: string, stateTax: number): void {
  const key = calendarMonthKey(date);
  map.set(key, (map.get(key) ?? 0) + stateTax);
}

/** Adds one in-period sale to the worksheet accumulators. */
export function accumulateSale(store: ClientStore, sale: SaleRecord, acc: Accumulators): void {
  acc.gross += sale.amountCents;
  const split = saleExempt(store, sale);
  if (split.blocked) {
    acc.blocked.push(sale.saleId);
    acc.diagnostics.push({ saleId: sale.saleId, code: split.code });
  }
  if (split.exempt) {
    addExempt(acc, sale.amountCents, split.reason);
    addParish(acc.parishes, sale, { taxable: 0, exempt: sale.amountCents, localTax: 0 });
    return;
  }
  const exemptCents = listedExemptCents(sale);
  if (exemptCents !== 0) addExempt(acc, exemptCents, sale.exemptionReason ?? 'exempt_sales');
  addTaxable(acc, sale, sale.amountCents - exemptCents, exemptCents);
}
