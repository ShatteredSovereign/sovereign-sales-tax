/** Filing-period date bounds for monthly, quarterly, and annual returns. */
import { fail } from '../core/errors.ts';
import type { FilingFrequency } from '../store/types.ts';

/** Inclusive start and end dates for one filing period. */
export interface PeriodBounds {
  readonly periodKey: string;
  readonly start: string;
  readonly end: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Resolves inclusive period bounds from year, frequency, and period index. */
export function periodBounds(year: number, frequency: FilingFrequency, period: number): PeriodBounds {
  if (frequency === 'annual') {
    const y = String(year);
    return { periodKey: y, start: `${y}-01-01`, end: `${y}-12-31` };
  }
  if (frequency === 'quarterly') {
    if (period < 1 || period > 4) fail('INVALID_INPUT', 'Quarter must be 1-4.');
    const startMonth = (period - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    return {
      periodKey: `${String(year)}-Q${String(period)}`,
      start: `${String(year)}-${pad2(startMonth)}-01`,
      end: `${String(year)}-${pad2(endMonth)}-${pad2(lastDay(year, endMonth))}`,
    };
  }
  if (period < 1 || period > 12) fail('INVALID_INPUT', 'Month must be 1-12.');
  return {
    periodKey: `${String(year)}-${pad2(period)}`,
    start: `${String(year)}-${pad2(period)}-01`,
    end: `${String(year)}-${pad2(period)}-${pad2(lastDay(year, period))}`,
  };
}
