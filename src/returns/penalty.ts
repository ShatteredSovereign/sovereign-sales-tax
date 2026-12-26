/** Louisiana delinquent penalty: 5% per 30-day period, max 25% (La. R.S. 47:1602). */
import { daysBetween } from '../core/dates.ts';
import { applyRatePpm, assertSafeCents } from '../core/money.ts';

const PERIOD_DAYS = 30;
const MAX_PERIODS = 5;
const RATE_PPM_PER_PERIOD = 50_000;

export interface DelinquencyInput {
  readonly dueDate?: string;
  readonly filedDate?: string;
  readonly daysLate?: number;
}

/** Resolves days late from an explicit count or due/filed dates. */
export function resolveDaysLate(input: DelinquencyInput): number {
  if (input.daysLate !== undefined) return input.daysLate > 0 ? input.daysLate : 0;
  if (input.dueDate === undefined || input.filedDate === undefined) return 0;
  const days = daysBetween(input.dueDate, input.filedDate);
  return days > 0 ? days : 0;
}

/** Number of 30-day penalty periods, capped at 5. */
export function penaltyPeriods(daysLate: number): number {
  if (daysLate <= 0) return 0;
  const periods = Math.ceil(daysLate / PERIOD_DAYS);
  return periods > MAX_PERIODS ? MAX_PERIODS : periods;
}

/** Penalty cents on unpaid tax. Zero when timely. */
export function computeDelinquentPenaltyCents(unpaidTaxCents: number, daysLate: number): number {
  const periods = penaltyPeriods(daysLate);
  if (periods === 0) return 0;
  const base = unpaidTaxCents > 0 ? unpaidTaxCents : 0;
  return applyRatePpm(assertSafeCents(base, 'unpaidTaxCents'), periods * RATE_PPM_PER_PERIOD, 'half-up');
}
