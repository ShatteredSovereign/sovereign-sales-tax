/** Timely-filing vendor compensation. Integer ppm math with statutory caps. */
import { applyRatePpm, assertSafeCents } from '../core/money.ts';

/** Vendor-compensation rate and monthly cap for one jurisdiction. */
export interface VendorCompRule {
  readonly jurisdiction: string;
  readonly ratePpm: number;
  readonly monthlyCapCents: number;
  readonly source: string;
}

/** State tax due for one calendar month. */
export interface MonthlyTaxBucket {
  readonly month: string;
  readonly taxDueCents: number;
}

/** Louisiana state vendor compensation: effective 0.84% of state tax, $750 monthly cap. */
export const LA_STATE_VENDOR_COMP: VendorCompRule = {
  jurisdiction: 'LA-STATE',
  ratePpm: 8_400,
  monthlyCapCents: 75_000,
  source: 'La. R.S. 47:306(A)(3); RIB 25-006; $750 monthly cap effective 2025-01-01',
};

function monthCompensation(taxDueCents: number, rule: VendorCompRule): number {
  const base = taxDueCents > 0 ? taxDueCents : 0;
  const raw = applyRatePpm(base, rule.ratePpm, 'half-up');
  return raw > rule.monthlyCapCents ? rule.monthlyCapCents : raw;
}

/** Computes vendor compensation for a filing period. Untimely returns receive zero. */
export function computeVendorCompensation(input: {
  readonly taxDueCents: number;
  readonly timely: boolean;
  readonly monthsInPeriod: number;
  readonly rule: VendorCompRule;
}): number {
  if (!input.timely) return 0;
  if (input.monthsInPeriod < 1) return 0;
  const taxDueCents = assertSafeCents(input.taxDueCents, 'taxDueCents');
  return monthCompensation(taxDueCents, input.rule);
}

/**
 * Caps vendor compensation per calendar month.
 * A quarterly or annual return never multiplies the $750 monthly cap.
 */
export function computeVendorCompensationByMonth(input: {
  readonly monthly: readonly MonthlyTaxBucket[];
  readonly timely: boolean;
  readonly rule: VendorCompRule;
}): number {
  if (!input.timely) return 0;
  let total = 0;
  for (const row of input.monthly) {
    total += monthCompensation(assertSafeCents(row.taxDueCents, 'taxDueCents'), input.rule);
  }
  return total;
}

/** Months covered by a filing frequency. */
export function monthsForFrequency(frequency: 'monthly' | 'quarterly' | 'annual'): number {
  if (frequency === 'monthly') return 1;
  if (frequency === 'quarterly') return 3;
  return 12;
}
