/** Economic nexus evaluation against rolling 12-month and calendar-year destination sales. */
import { calendarYearStart, dateInRange, rollingTwelveMonthStart } from '../core/dates.ts';
import { fail } from '../core/errors.ts';
import { NEXUS_THRESHOLDS, type NexusThresholdRecord } from './thresholds-data.ts';

export interface NexusInclusionRule {
  readonly state: string;
  readonly includeMarketplaceSales: boolean;
  readonly includeExemptResale: boolean;
}

const DEFAULT_INCLUSION: Omit<NexusInclusionRule, 'state'> = {
  includeMarketplaceSales: true,
  includeExemptResale: true,
};

/** Colorado excludes marketplace-facilitated and wholesale/exempt-resale receipts from the economic-nexus base. */
const INCLUSION_BY_STATE = new Map<string, NexusInclusionRule>([
  ['CO', { state: 'CO', includeMarketplaceSales: false, includeExemptResale: false }],
  ['LA', { state: 'LA', includeMarketplaceSales: true, includeExemptResale: true }],
  ['TX', { state: 'TX', includeMarketplaceSales: true, includeExemptResale: true }],
]);

/** Returns inclusion flags for a destination state. */
export function inclusionFor(state: string): NexusInclusionRule {
  return INCLUSION_BY_STATE.get(state) ?? { state, ...DEFAULT_INCLUSION };
}

function saleIncluded(sale: NexusSale, rule: NexusInclusionRule): boolean {
  if (sale.isMarketplaceFacilitator === true && !rule.includeMarketplaceSales) return false;
  if (sale.isExemptResale === true && !rule.includeExemptResale) return false;
  return true;
}

export type NexusStatus = 'SAFE' | 'APPROACHING_NEXUS' | 'NEXUS_TRIGGERED' | 'NO_STATE_SALES_TAX';
export type LegacyNexusStatus = 'APPROACHING' | 'TRIGGERED' | 'NO_SALES_TAX';
export type NexusWindow = 'rolling-12' | 'calendar-year';

export const NEXUS_STATUS_ALIASES: Readonly<Record<LegacyNexusStatus, NexusStatus>> = {
  APPROACHING: 'APPROACHING_NEXUS',
  TRIGGERED: 'NEXUS_TRIGGERED',
  NO_SALES_TAX: 'NO_STATE_SALES_TAX',
};

export interface NexusSale {
  readonly date: string;
  readonly destinationState: string;
  readonly amountCents: number;
  readonly isMarketplaceFacilitator?: boolean;
  readonly isExemptResale?: boolean;
}

export interface NexusEvaluation {
  readonly state: string;
  readonly window: NexusWindow;
  readonly asOf: string;
  readonly salesCents: number;
  readonly transactionCount: number;
  readonly salesThresholdCents: number | null;
  readonly transactionThreshold: number | null;
  readonly salesRatioBps: number | null;
  readonly transactionRatioBps: number | null;
  readonly status: NexusStatus;
  readonly warnings: readonly string[];
}

const BY_STATE = new Map(NEXUS_THRESHOLDS.map((row) => [row.state, row]));
const APPROACHING_BPS = 8_000;
const AK_ARSSTC_CENTS = 10_000_000;

/** Returns the nexus threshold row for a state. */
export function getNexusThreshold(state: string): NexusThresholdRecord {
  const row = BY_STATE.get(state.trim().toUpperCase());
  if (!row) fail('UNSUPPORTED_STATE', `Unknown state or DC code: ${state}`);
  return row;
}

function windowBounds(asOf: string, window: NexusWindow): { start: string; end: string } {
  if (window === 'calendar-year') return { start: calendarYearStart(asOf), end: asOf };
  return { start: rollingTwelveMonthStart(asOf), end: asOf };
}

function ratioBps(actual: number, threshold: number | null): number | null {
  if (threshold === null || threshold <= 0) return null;
  return Number((BigInt(actual) * 10_000n) / BigInt(threshold));
}

function triggered(threshold: NexusThresholdRecord, salesCents: number, tx: number): boolean {
  if (threshold.combinator === 'none') return false;
  const salesHit = threshold.salesThresholdCents !== null && salesCents >= threshold.salesThresholdCents;
  const txHit = threshold.transactionThreshold !== null && tx >= threshold.transactionThreshold;
  if (threshold.combinator === 'sales-only') return salesHit;
  if (threshold.combinator === 'both') return salesHit && txHit;
  return salesHit || txHit;
}

function approaching(threshold: NexusThresholdRecord, salesBps: number | null, txBps: number | null): boolean {
  const salesNear = salesBps !== null && salesBps >= APPROACHING_BPS;
  const txNear = txBps !== null && txBps >= APPROACHING_BPS;
  if (threshold.combinator === 'sales-only') return salesNear;
  if (threshold.combinator === 'both') return salesNear && txNear;
  if (threshold.combinator === 'either') return salesNear || txNear;
  return false;
}

function statusOf(
  threshold: NexusThresholdRecord,
  totals: { readonly salesCents: number; readonly tx: number; readonly salesBps: number | null; readonly txBps: number | null },
): NexusStatus {
  if (threshold.combinator === 'none') return 'NO_STATE_SALES_TAX';
  if (triggered(threshold, totals.salesCents, totals.tx)) return 'NEXUS_TRIGGERED';
  if (approaching(threshold, totals.salesBps, totals.txBps)) return 'APPROACHING_NEXUS';
  return 'SAFE';
}

function warningsFor(state: string, salesCents: number): string[] {
  if (state === 'AK' && salesCents >= AK_ARSSTC_CENTS) return ['local_arsstc_warning'];
  return [];
}

/** Evaluates one destination state for a measurement window. */
export function evaluateNexusState(
  sales: readonly NexusSale[],
  state: string,
  asOf: string,
  window: NexusWindow,
): NexusEvaluation {
  const threshold = getNexusThreshold(state);
  const inclusion = inclusionFor(threshold.state);
  const { start, end } = windowBounds(asOf, window);
  let salesCents = 0;
  let grossCents = 0;
  let transactionCount = 0;
  for (const sale of sales) {
    if (sale.destinationState.toUpperCase() !== threshold.state) continue;
    if (!dateInRange(sale.date, start, end)) continue;
    grossCents += sale.amountCents;
    if (!saleIncluded(sale, inclusion)) continue;
    salesCents += sale.amountCents;
    transactionCount += 1;
  }
  const salesRatioBps = ratioBps(salesCents, threshold.salesThresholdCents);
  const transactionRatioBps = ratioBps(transactionCount, threshold.transactionThreshold);
  return {
    state: threshold.state,
    window,
    asOf,
    salesCents,
    transactionCount,
    salesThresholdCents: threshold.salesThresholdCents,
    transactionThreshold: threshold.transactionThreshold,
    salesRatioBps,
    transactionRatioBps,
    status: statusOf(threshold, {
      salesCents,
      tx: transactionCount,
      salesBps: salesRatioBps,
      txBps: transactionRatioBps,
    }),
    warnings: warningsFor(threshold.state, threshold.state === 'AK' ? grossCents : salesCents),
  };
}

/** Evaluates every sales-tax jurisdiction for the requested window. */
export function evaluateNexus(
  sales: readonly NexusSale[],
  asOf: string,
  window: NexusWindow,
): readonly NexusEvaluation[] {
  return NEXUS_THRESHOLDS.map((row) => evaluateNexusState(sales, row.state, asOf, window));
}
