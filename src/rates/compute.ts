/** Integer-cent line tax computation with jurisdiction rounding. */
import { applyRatePpm, assertSignedCents } from '../core/money.ts';
import { resolveRate } from './lookup.ts';
import { isStatutorilyExempt } from './taxability.ts';
import type { LineTaxInput, LineTaxResult } from './types.ts';

function zeroTax(amountCents: number, input: LineTaxInput): LineTaxResult {
  const rate = resolveRate(input);
  return { amountCents, stateTaxCents: 0, localTaxCents: 0, totalTaxCents: 0, rate };
}

/**
 * Computes state, local, and combined tax in integer cents.
 * Combined tax is the sum of independently rounded state and local components.
 * Credit memos use signed amounts and half-away-from-zero rounding.
 */
export function computeLineTaxCents(input: LineTaxInput): LineTaxResult {
  const amountCents = assertSignedCents(input.amountCents, 'amountCents');
  if (isStatutorilyExempt(input)) return zeroTax(amountCents, input);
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
