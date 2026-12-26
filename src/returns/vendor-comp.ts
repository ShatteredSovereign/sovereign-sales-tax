/** Timely-filing vendor compensation. Integer ppm math with statutory caps. */
import { applyRatePpm, assertNonNegativeCents } from '../core/money.ts';

export interface VendorCompRule {
  readonly jurisdiction: string;
  readonly ratePpm: number;
  readonly monthlyCapCents: number;
  readonly source: string;
}

/** Louisiana state vendor compensation: effective 0.84% of state tax, $750 monthly cap. */
export const LA_STATE_VENDOR_COMP: VendorCompRule = {
  jurisdiction: 'LA-STATE',
  ratePpm: 8_400,
  monthlyCapCents: 75_000,
  source: 'La. R.S. 47:306(A)(3); RIB 25-006; $750 monthly cap effective 2025-01-01',
};

/** Computes vendor compensation for a filing period. Untimely returns receive zero. */
export function computeVendorCompensation(input: {
  readonly taxDueCents: number;
  readonly timely: boolean;
  readonly monthsInPeriod: number;
  readonly rule: VendorCompRule;
}): number {
  if (!input.timely) return 0;
  const taxDueCents = assertNonNegativeCents(input.taxDueCents, 'taxDueCents');
  const raw = applyRatePpm(taxDueCents, input.rule.ratePpm, 'half-up');
  const cap = input.rule.monthlyCapCents * input.monthsInPeriod;
  return raw > cap ? cap : raw;
}

/** Months covered by a filing frequency. */
export function monthsForFrequency(frequency: 'monthly' | 'quarterly' | 'annual'): number {
  if (frequency === 'monthly') return 1;
  if (frequency === 'quarterly') return 3;
  return 12;
}
