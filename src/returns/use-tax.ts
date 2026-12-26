/**
 * Use-tax computation with state-first allocation of tax already paid.
 * Documented rule: apply taxPaidCents to state use tax first; any remainder credits local use tax.
 */
import { computeLineTaxCents } from '../rates/compute.ts';
import type { PurchaseRecord } from '../store/types.ts';

/** State and local use-tax amounts after credit allocation. */
export interface UseTaxSplit {
  readonly stateUseTaxCents: number;
  readonly localUseTaxCents: number;
  readonly totalUseTaxCents: number;
}

function unpaid(due: number, credit: number): { unpaid: number; leftover: number } {
  if (due <= 0) return { unpaid: 0, leftover: credit };
  if (credit >= due) return { unpaid: 0, leftover: credit - due };
  return { unpaid: due - credit, leftover: 0 };
}

/** Splits computed use tax and applies tax-paid credit state first, then local. */
export function allocateUseTaxCredit(
  stateTaxCents: number,
  localTaxCents: number,
  taxPaidCents: number,
): UseTaxSplit {
  const paid = taxPaidCents > 0 ? taxPaidCents : 0;
  const state = unpaid(stateTaxCents, paid);
  const local = unpaid(localTaxCents, state.leftover);
  return {
    stateUseTaxCents: state.unpaid,
    localUseTaxCents: local.unpaid,
    totalUseTaxCents: state.unpaid + local.unpaid,
  };
}

/** Computes state/local use tax for one purchase after the tax-paid credit. */
export function useTaxForPurchase(purchase: PurchaseRecord): UseTaxSplit {
  const computed = computeLineTaxCents({
    amountCents: purchase.amountCents,
    state: purchase.destinationState,
    date: purchase.date,
    ...(purchase.parish === undefined ? {} : { parish: purchase.parish }),
    ...(purchase.domicileCode === undefined ? {} : { domicileCode: purchase.domicileCode }),
    ...(purchase.productCategory === undefined ? {} : { productCategory: purchase.productCategory }),
    ...(purchase.taxability === undefined ? {} : { taxability: purchase.taxability }),
  });
  return allocateUseTaxCredit(computed.stateTaxCents, computed.localTaxCents, purchase.taxPaidCents);
}
