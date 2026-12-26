/**
 * Offline economic nexus thresholds for 45 sales-tax states + DC.
 * Dollar amounts are integer cents. Transaction counts are integers.
 */
import { TABLE_VERSION } from '../version.ts';

export type NexusCombinator = 'sales-only' | 'either' | 'both' | 'none';

export interface NexusThresholdRecord {
  readonly state: string;
  readonly salesThresholdCents: number | null;
  readonly transactionThreshold: number | null;
  readonly combinator: NexusCombinator;
  readonly measurement: 'rolling-12' | 'calendar-year' | 'either-year';
  readonly effectiveDate: string;
  readonly source: string;
  readonly tableVersion: string;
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
    ...(seed.notes === undefined ? {} : { notes: seed.notes }),
  };
}

const H = 10_000_000; // $100,000
const Q = 25_000_000; // $250,000
const F = 50_000_000; // $500,000

/** Nexus table. NOMAD states have combinator none. */
export const NEXUS_THRESHOLDS: readonly NexusThresholdRecord[] = [
  t({ state: 'AL', salesThresholdCents: Q, transactionThreshold: null, combinator: 'sales-only', measurement: 'calendar-year', notes: 'Simplified Sellers Use Tax remote-seller threshold.' }),
  t({ state: 'AK', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year', notes: 'No statewide sales tax. Some localities participate in ARSSTC; confirm local remote-seller rules separately.' }),
  t({ state: 'AZ', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'AR', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'CA', salesThresholdCents: F, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'CO', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'CT', salesThresholdCents: H, transactionThreshold: 200, combinator: 'both', measurement: 'rolling-12', notes: 'Both tests required; 12-month period ending September 30.' }),
  t({ state: 'DE', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'DC', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'FL', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'calendar-year' }),
  t({ state: 'GA', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'HI', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'ID', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'IL', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12', notes: '200-transaction test eliminated 2026-01-01.' }),
  t({ state: 'IN', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'IA', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'KS', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'KY', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', notes: '200-transaction test eliminated 2026-08-01.' }),
  t({ state: 'LA', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', notes: 'Louisiana $100,000 only; 200-transaction test eliminated 2023-08-01.' }),
  t({ state: 'ME', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'MD', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'MA', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'MI', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'calendar-year' }),
  t({ state: 'MN', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'rolling-12' }),
  t({ state: 'MS', salesThresholdCents: Q, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12', notes: 'More than $250,000.' }),
  t({ state: 'MO', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'MT', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'NE', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'NV', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'NH', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'NJ', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'NM', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'calendar-year' }),
  t({ state: 'NY', salesThresholdCents: F, transactionThreshold: 100, combinator: 'both', measurement: 'rolling-12' }),
  t({ state: 'NC', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'ND', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'OH', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'OK', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'OR', salesThresholdCents: null, transactionThreshold: null, combinator: 'none', measurement: 'calendar-year' }),
  t({ state: 'PA', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'RI', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'calendar-year' }),
  t({ state: 'SC', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'SD', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'TN', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'TX', salesThresholdCents: F, transactionThreshold: null, combinator: 'sales-only', measurement: 'rolling-12' }),
  t({ state: 'UT', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year', notes: '200-transaction test eliminated 2025-07-01.' }),
  t({ state: 'VT', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'rolling-12' }),
  t({ state: 'VA', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'WA', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'WV', salesThresholdCents: H, transactionThreshold: 200, combinator: 'either', measurement: 'either-year' }),
  t({ state: 'WI', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
  t({ state: 'WY', salesThresholdCents: H, transactionThreshold: null, combinator: 'sales-only', measurement: 'either-year' }),
];
