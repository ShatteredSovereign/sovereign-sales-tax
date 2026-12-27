/** Destination-state sales totals for one nexus measurement window. */
import { calendarYearStart, dateInRange, rollingTwelveMonthStart } from '../core/dates.ts';
import { safeUpper } from '../core/errors.ts';
import type { NexusThresholdRecord } from './thresholds-data.ts';

type NexusWindow = 'rolling-12' | 'calendar-year';

interface AccSale {
  readonly date: string;
  readonly destinationState: string;
  readonly amountCents: number;
  readonly transactionCount?: number;
  readonly isMarketplaceFacilitator?: boolean;
  readonly isExemptResale?: boolean;
  readonly isExempt?: boolean;
}

interface AccInclusion {
  readonly includeMarketplace: boolean;
  readonly includeResale: boolean;
  readonly includeExempt: boolean;
}

function windowBounds(asOf: string, window: NexusWindow): { start: string; end: string } {
  if (window === 'calendar-year') return { start: calendarYearStart(asOf), end: asOf };
  return { start: rollingTwelveMonthStart(asOf), end: asOf };
}

function saleIncluded(sale: AccSale, rule: AccInclusion): boolean {
  if (sale.isMarketplaceFacilitator === true && !rule.includeMarketplace) return false;
  if (sale.isExemptResale === true && !rule.includeResale) return false;
  if (sale.isExempt === true && !rule.includeExempt) return false;
  return true;
}

/** Sums included destination sales and transactions inside the requested window. */
export function accumulateState(input: {
  readonly sales: readonly AccSale[];
  readonly threshold: NexusThresholdRecord;
  readonly asOf: string;
  readonly window: NexusWindow;
  readonly inclusion: AccInclusion;
}): { salesCents: number; grossCents: number; transactionCount: number } {
  const { sales, threshold, asOf, window, inclusion } = input;
  const { start, end } = windowBounds(asOf, window);
  let salesCents = 0;
  let grossCents = 0;
  let transactionCount = 0;
  for (const sale of sales) {
    if (safeUpper(sale.destinationState) !== threshold.state) continue;
    if (!dateInRange(sale.date, start, end)) continue;
    grossCents += sale.amountCents;
    if (!saleIncluded(sale, inclusion)) continue;
    salesCents += sale.amountCents;
    transactionCount += sale.transactionCount ?? 1;
  }
  return { salesCents, grossCents, transactionCount };
}
