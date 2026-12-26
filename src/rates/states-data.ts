/**
 * Offline 50-state + DC baseline state sales-tax rates.
 * Rates are integer ppm. Sources: state revenue departments and Tax Foundation state rates as of 2026.
 */
import { TABLE_VERSION } from '../version.ts';
import type { RateVersion, StateRateRecord } from './types.ts';
import { openVersion } from './versions.ts';

const SRC = 'State revenue department published general sales-tax rate; Tax Foundation 2026 state rate table';

interface StateSeed {
  readonly state: string;
  readonly name: string;
  readonly stateRatePpm: number;
  readonly effectiveDate: string;
  readonly notes?: string;
  readonly versions?: readonly RateVersion[];
}

function row(seed: StateSeed): StateRateRecord {
  return {
    state: seed.state,
    name: seed.name,
    stateRatePpm: seed.stateRatePpm,
    hasStatewideSalesTax: seed.stateRatePpm > 0,
    rounding: 'half-up',
    tableVersion: TABLE_VERSION,
    effectiveDate: seed.effectiveDate,
    source: SRC,
    versions: seed.versions ?? [openVersion(seed.stateRatePpm, seed.effectiveDate)],
    ...(seed.notes === undefined ? {} : { notes: seed.notes }),
  };
}

const LA_VERSIONS: readonly RateVersion[] = [
  { ratePpm: 44_500, effectiveFrom: '2018-07-01', effectiveTo: '2024-12-31' },
  { ratePpm: 50_000, effectiveFrom: '2025-01-01', effectiveTo: '2029-12-31' },
  { ratePpm: 47_500, effectiveFrom: '2030-01-01', effectiveTo: null },
];

/** All 50 US states plus DC. */
export const STATE_RATES: readonly StateRateRecord[] = [
  row({ state: 'AL', name: 'Alabama', stateRatePpm: 40_000, effectiveDate: '2018-10-01' }),
  row({ state: 'AK', name: 'Alaska', stateRatePpm: 0, effectiveDate: '2018-01-01', notes: 'No statewide sales tax; local ARSSTC rates are out of scope for v0.1.0.' }),
  row({ state: 'AZ', name: 'Arizona', stateRatePpm: 56_000, effectiveDate: '2013-06-01' }),
  row({ state: 'AR', name: 'Arkansas', stateRatePpm: 65_000, effectiveDate: '2013-07-01' }),
  row({ state: 'CA', name: 'California', stateRatePpm: 72_500, effectiveDate: '2017-01-01', notes: 'State rate includes the uniform 1.25% local portion collected with the state rate.' }),
  row({ state: 'CO', name: 'Colorado', stateRatePpm: 29_000, effectiveDate: '2001-01-01' }),
  row({ state: 'CT', name: 'Connecticut', stateRatePpm: 63_500, effectiveDate: '2011-07-01' }),
  row({ state: 'DE', name: 'Delaware', stateRatePpm: 0, effectiveDate: '2018-01-01' }),
  row({ state: 'DC', name: 'District of Columbia', stateRatePpm: 60_000, effectiveDate: '2018-10-01' }),
  row({ state: 'FL', name: 'Florida', stateRatePpm: 60_000, effectiveDate: '1988-02-01' }),
  row({ state: 'GA', name: 'Georgia', stateRatePpm: 40_000, effectiveDate: '1989-04-01' }),
  row({ state: 'HI', name: 'Hawaii', stateRatePpm: 40_000, effectiveDate: '2007-01-01', notes: 'General excise tax; county surcharge is local and not in the state baseline.' }),
  row({ state: 'ID', name: 'Idaho', stateRatePpm: 60_000, effectiveDate: '2006-10-01' }),
  row({ state: 'IL', name: 'Illinois', stateRatePpm: 62_500, effectiveDate: '1990-01-01' }),
  row({ state: 'IN', name: 'Indiana', stateRatePpm: 70_000, effectiveDate: '2008-04-01' }),
  row({ state: 'IA', name: 'Iowa', stateRatePpm: 60_000, effectiveDate: '2008-07-01' }),
  row({ state: 'KS', name: 'Kansas', stateRatePpm: 65_000, effectiveDate: '2015-07-01' }),
  row({ state: 'KY', name: 'Kentucky', stateRatePpm: 60_000, effectiveDate: '2009-04-01' }),
  row({
    state: 'LA',
    name: 'Louisiana',
    stateRatePpm: 50_000,
    effectiveDate: '2025-01-01',
    notes: 'Act 11 of 2024 3rd ES 5.00% (2025-2029); 4.45% through 2024-12-31; 4.75% sunset from 2030-01-01.',
    versions: LA_VERSIONS,
  }),
  row({ state: 'ME', name: 'Maine', stateRatePpm: 55_000, effectiveDate: '2013-10-01' }),
  row({ state: 'MD', name: 'Maryland', stateRatePpm: 60_000, effectiveDate: '2008-01-03' }),
  row({ state: 'MA', name: 'Massachusetts', stateRatePpm: 62_500, effectiveDate: '2009-08-01' }),
  row({ state: 'MI', name: 'Michigan', stateRatePpm: 60_000, effectiveDate: '1994-05-01' }),
  row({ state: 'MN', name: 'Minnesota', stateRatePpm: 68_750, effectiveDate: '2009-07-01' }),
  row({ state: 'MS', name: 'Mississippi', stateRatePpm: 70_000, effectiveDate: '2018-07-01' }),
  row({ state: 'MO', name: 'Missouri', stateRatePpm: 42_250, effectiveDate: '2018-01-01' }),
  row({ state: 'MT', name: 'Montana', stateRatePpm: 0, effectiveDate: '2018-01-01' }),
  row({ state: 'NE', name: 'Nebraska', stateRatePpm: 55_000, effectiveDate: '2002-10-01' }),
  row({ state: 'NV', name: 'Nevada', stateRatePpm: 68_500, effectiveDate: '2017-07-01' }),
  row({ state: 'NH', name: 'New Hampshire', stateRatePpm: 0, effectiveDate: '2018-01-01' }),
  row({ state: 'NJ', name: 'New Jersey', stateRatePpm: 66_250, effectiveDate: '2018-01-01' }),
  row({ state: 'NM', name: 'New Mexico', stateRatePpm: 48_750, effectiveDate: '2023-07-01', notes: 'Gross receipts tax state rate.' }),
  row({ state: 'NY', name: 'New York', stateRatePpm: 40_000, effectiveDate: '2005-06-01' }),
  row({ state: 'NC', name: 'North Carolina', stateRatePpm: 47_500, effectiveDate: '2011-07-01' }),
  row({ state: 'ND', name: 'North Dakota', stateRatePpm: 50_000, effectiveDate: '2017-01-01' }),
  row({ state: 'OH', name: 'Ohio', stateRatePpm: 57_500, effectiveDate: '2013-09-01' }),
  row({ state: 'OK', name: 'Oklahoma', stateRatePpm: 45_000, effectiveDate: '1990-01-01' }),
  row({ state: 'OR', name: 'Oregon', stateRatePpm: 0, effectiveDate: '2018-01-01' }),
  row({ state: 'PA', name: 'Pennsylvania', stateRatePpm: 60_000, effectiveDate: '1968-01-01' }),
  row({ state: 'RI', name: 'Rhode Island', stateRatePpm: 70_000, effectiveDate: '1990-07-01' }),
  row({ state: 'SC', name: 'South Carolina', stateRatePpm: 60_000, effectiveDate: '2007-06-01' }),
  row({ state: 'SD', name: 'South Dakota', stateRatePpm: 42_000, effectiveDate: '2023-07-01' }),
  row({ state: 'TN', name: 'Tennessee', stateRatePpm: 70_000, effectiveDate: '2002-07-15' }),
  row({ state: 'TX', name: 'Texas', stateRatePpm: 62_500, effectiveDate: '1990-07-01' }),
  row({ state: 'UT', name: 'Utah', stateRatePpm: 48_500, effectiveDate: '2019-04-01', notes: 'State portion only; uniform local taxes apply on top.' }),
  row({ state: 'VT', name: 'Vermont', stateRatePpm: 60_000, effectiveDate: '2003-10-01' }),
  row({ state: 'VA', name: 'Virginia', stateRatePpm: 43_000, effectiveDate: '2013-07-01', notes: 'State portion only; uniform 1% local tax applies statewide.' }),
  row({ state: 'WA', name: 'Washington', stateRatePpm: 65_000, effectiveDate: '1983-03-01' }),
  row({ state: 'WV', name: 'West Virginia', stateRatePpm: 60_000, effectiveDate: '2006-01-01' }),
  row({ state: 'WI', name: 'Wisconsin', stateRatePpm: 50_000, effectiveDate: '1982-05-01' }),
  row({ state: 'WY', name: 'Wyoming', stateRatePpm: 40_000, effectiveDate: '1993-07-01' }),
];
