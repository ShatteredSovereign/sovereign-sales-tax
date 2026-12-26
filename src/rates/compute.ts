/** Integer-cent line tax computation with jurisdiction rounding. */
import { applyRatePpm, assertNonNegativeCents } from '../core/money.ts';
import { resolveRate } from './lookup.ts';
import type { LineTaxInput, LineTaxResult } from './types.ts';

/**
 * Computes state, local, and combined tax in integer cents.
 * Combined tax is the sum of independently rounded state and local components.
 */
export function computeLineTaxCents(input: LineTaxInput): LineTaxResult {
  const amountCents = assertNonNegativeCents(input.amountCents, 'amountCents');
  const rate = resolveRate(input);
  const stateTaxCents = applyRatePpm(amountCents, rate.stateRatePpm, rate.rounding);
  const localTaxCents = applyRatePpm(amountCents, rate.localRatePpm, rate.rounding);
  return {
    amountCents,
    stateTaxCents,
    localTaxCents,
    totalTaxCents: stateTaxCents + localTaxCents,
    rate,
  };
}
