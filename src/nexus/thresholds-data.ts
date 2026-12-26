/**
 * Offline economic nexus thresholds for 45 sales-tax states + DC.
 * Dollar amounts are integer cents. Transaction counts are integers.
 */
import { TABLE_VERSION } from '../version.ts';

export type NexusCombinator = 'sales-only' | 'either' | 'both' | 'none';

/** Statutory economic-nexus threshold and inclusion defaults for one state. */
export interface NexusThresholdRecord {
  readonly state: string;
  readonly salesThresholdCents: number | null;
  readonly transactionThreshold: number | null;
  readonly combinator: NexusCombinator;
  readonly measurement: 'rolling-12' | 'calendar-year' | 'either-year';
  readonly effectiveDate: string;
  readonly source: string;
  readonly tableVersion: string;
  readonly includeMarketplace: boolean;
  readonly includeResale: boolean;
  readonly includeExempt: boolean;
  readonly notes?: string;
}

const SRC = 'Sales Tax Institute economic nexus chart as of 2026-08-01; state DOR guidance';

interface ThresholdSeed {
  readonly state: string;
  readonly salesThresholdCents: number | null;
  readonly transactionThreshold: number | null;
  readonly combinator: NexusCombinator;
  readonly measurement: NexusThresholdRecord['measurement'];
  readonly notes?: string;
  readonly includeMarketplace?: boolean;
  readonly includeResale?: boolean;
  readonly includeExempt?: boolean;
}

function defaultMarketplace(seed: ThresholdSeed): boolean {
  if (seed.combinator === 'none') return false;
  return seed.state === 'LA' || seed.state === 'TX';
}

function defaultTaxableBase(seed: ThresholdSeed): boolean {
  if (seed.combinator === 'none') return false;
  return seed.state !== 'CO';
}

function t(seed: ThresholdSeed): NexusThresholdRecord {
  return {
    state: seed.state,
    salesThresholdCents: seed.salesThresholdCents,
    transactionThreshold: seed.transactionThreshold,
    combinator: seed.combinator,
    measurement: seed.measurement,
    effectiveDate: '2018-06-21',
    source: SRC,
    tableVersion: TABLE_VERSION,
    includeMarketplace: seed.includeMarketplace ?? defaultMarketplace(seed),
    includeResale: seed.includeResale ?? defaultTaxableBase(seed),
    includeExempt: seed.includeExempt ?? defaultTaxableBase(seed),
    ...(seed.notes === undefined ? {} : { notes: seed.notes }),
  };
}

/** $100,000 remote-seller threshold in integer cents. */
const HUNDRED_THOUSAND_DOLLARS_CENTS = 10_000_000;
/** $250,000 remote-seller threshold in integer cents. */
const TWO_HUNDRED_FIFTY_THOUSAND_DOLLARS_CENTS = 25_000_000;
/** $500,000 remote-seller threshold in integer cents. */
const FIVE_HUNDRED_THOUSAND_DOLLARS_CENTS = 50_000_000;

/** Nexus table. NOMAD states have combinator none. */
export const NEXUS_THRESHOLDS: readonly NexusThresholdRecord[] = [
  t({ state: 'AL', salesThresholdCents: TWO_HUNDRED_FIFTY_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'calendar-year', notes: 'Simplified Sellers Use Tax remote-seller threshold.' }),
  t({ state: 'AK', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year', notes: 'No statewide sales tax. Some localities participate in ARSSTC; confirm local remote-seller rules separately.' }),
  t({ state: 'AZ', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'AR', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'CA', salesThresholdCents: FIVE_HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'CO', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', includeMarketplace: false, includeResale: false, includeExempt: false, notes: 'Colorado excludes marketplace-facilitated and wholesale/exempt receipts from the economic-nexus base.' }),
  t({ state: 'CT', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'both', measurement: 'rolling-12', notes: 'Both tests required; 12-month period ending September 30.' }),
  t({ state: 'DE', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'DC', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'FL', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'calendar-year' }),
  t({ state: 'GA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'HI', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'ID', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'IL', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12', notes: '200-transaction test eliminated 2026-01-01.' }),
  t({ state: 'IN', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'IA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'KS', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'KY', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', notes: '200-transaction test eliminated 2026-08-01.' }),
  t({ state: 'LA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', includeMarketplace: true, includeResale: true, includeExempt: true, notes: 'Louisiana $100,000 only; 200-transaction test eliminated 2023-08-01. Marketplace-facilitated sales count toward the remote-seller threshold (La. R.S. 47:301(4)(m)).' }),
  t({ state: 'ME', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'MD', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'MA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'MI', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'calendar-year' }),
  t({ state: 'MN', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'rolling-12' }),
  t({ state: 'MS', salesThresholdCents: TWO_HUNDRED_FIFTY_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12', notes: 'More than $250,000.' }),
  t({ state: 'MO', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'MT', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'NE', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'NV', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'NH', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'NJ', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'NM', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'calendar-year' }),
  t({ state: 'NY', salesThresholdCents: FIVE_HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 100, combinator: 'both', measurement: 'rolling-12' }),
  t({ state: 'NC', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'ND', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'OH', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'OK', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'OR', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'PA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'RI', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'calendar-year' }),
  t({ state: 'SC', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'SD', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'TN', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'TX', salesThresholdCents: FIVE_HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12', includeMarketplace: true, includeResale: true, includeExempt: true, notes: 'Texas counts marketplace receipts in the remote-seller safe-harbor base used by this engine.' }),
  t({ state: 'UT', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', notes: '200-transaction test eliminated 2025-07-01.' }),
  t({ state: 'VT', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'rolling-12' }),
  t({ state: 'VA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'WA', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'WV', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'WI', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'WY', salesThresholdCents: HUNDRED_THOUSAND_DOLLARS_CENTS, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
];
