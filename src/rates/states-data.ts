/**
 * Offline 50-state + DC baseline state sales-tax rates.
 * Rates are integer ppm. Sources: state revenue departments and Tax Foundation state rates as of 2026.
 * Table rows are state|name|stateRatePpm|effectiveDate|notes.
 */
import { fail } from '../core/errors.ts';
import { TABLE_VERSION } from '../version.ts';
import type { RateVersion, StateRateRecord } from './types.ts';
import { openVersion } from './versions.ts';

const SRC = 'State revenue department published general sales-tax rate; Tax Foundation 2026 state rate table';

const LA_VERSIONS: readonly RateVersion[] = [
  { ratePpm: 44_500, effectiveFrom: '2018-07-01', effectiveTo: '2024-12-31' },
  { ratePpm: 50_000, effectiveFrom: '2025-01-01', effectiveTo: '2029-12-31' },
  { ratePpm: 47_500, effectiveFrom: '2030-01-01', effectiveTo: null },
];

const STATE_TABLE = `
AL|Alabama|40000|2018-10-01|
AK|Alaska|0|2018-01-01|No statewide sales tax; local ARSSTC rates are out of scope for v0.1.0.
AZ|Arizona|56000|2013-06-01|
AR|Arkansas|65000|2013-07-01|
CA|California|72500|2017-01-01|State rate includes the uniform 1.25% local portion collected with the state rate.
CO|Colorado|29000|2001-01-01|
CT|Connecticut|63500|2011-07-01|
DE|Delaware|0|2018-01-01|
DC|District of Columbia|60000|2018-10-01|
FL|Florida|60000|1988-02-01|
GA|Georgia|40000|1989-04-01|
HI|Hawaii|40000|2007-01-01|General excise tax; county surcharge is local and not in the state baseline.
ID|Idaho|60000|2006-10-01|
IL|Illinois|62500|1990-01-01|
IN|Indiana|70000|2008-04-01|
IA|Iowa|60000|2008-07-01|
KS|Kansas|65000|2015-07-01|
KY|Kentucky|60000|2009-04-01|
LA|Louisiana|50000|2025-01-01|Act 11 of 2024 3rd ES 5.00% (2025-2029); 4.45% through 2024-12-31; 4.75% sunset from 2030-01-01.
ME|Maine|55000|2013-10-01|
MD|Maryland|60000|2008-01-03|
MA|Massachusetts|62500|2009-08-01|
MI|Michigan|60000|1994-05-01|
MN|Minnesota|68750|2009-07-01|
MS|Mississippi|70000|2018-07-01|
MO|Missouri|42250|2018-01-01|
MT|Montana|0|2018-01-01|
NE|Nebraska|55000|2002-10-01|
NV|Nevada|68500|2017-07-01|
NH|New Hampshire|0|2018-01-01|
NJ|New Jersey|66250|2018-01-01|
NM|New Mexico|48750|2023-07-01|Gross receipts tax state rate.
NY|New York|40000|2005-06-01|
NC|North Carolina|47500|2011-07-01|
ND|North Dakota|50000|2017-01-01|
OH|Ohio|57500|2013-09-01|
OK|Oklahoma|45000|1990-01-01|
OR|Oregon|0|2018-01-01|
PA|Pennsylvania|60000|1968-01-01|
RI|Rhode Island|70000|1990-07-01|
SC|South Carolina|60000|2007-06-01|
SD|South Dakota|42000|2023-07-01|
TN|Tennessee|70000|2002-07-15|
TX|Texas|62500|1990-07-01|
UT|Utah|48500|2019-04-01|State portion only; uniform local taxes apply on top.
VT|Vermont|60000|2003-10-01|
VA|Virginia|43000|2013-07-01|State portion only; uniform 1% local tax applies statewide.
WA|Washington|65000|1983-03-01|
WV|West Virginia|60000|2006-01-01|
WI|Wisconsin|50000|1982-05-01|
WY|Wyoming|40000|1993-07-01|
`.trim();

function stateParts(line: string): { readonly parts: string[]; readonly ppm: number } {
  const parts = line.split('|');
  const ppm = Number(parts[2]);
  if (parts.length !== 5 || !Number.isInteger(ppm)) fail('INVALID_INPUT', `Invalid state rate row: ${line}`);
  return { parts, ppm };
}

function parseState(line: string): StateRateRecord {
  const row = stateParts(line);
  const notes = row.parts[4] ?? '';
  const state = row.parts[0] ?? '';
  const effectiveDate = row.parts[3] ?? '';
  return {
    state,
    name: row.parts[1] ?? '',
    stateRatePpm: row.ppm,
    hasStatewideSalesTax: row.ppm > 0,
    rounding: 'half-up',
    tableVersion: TABLE_VERSION,
    effectiveDate,
    source: SRC,
    versions: state === 'LA' ? LA_VERSIONS : [openVersion(row.ppm, effectiveDate)],
    ...(notes.length === 0 ? {} : { notes }),
  };
}

/** All 50 US states plus DC. */
export const STATE_RATES: readonly StateRateRecord[] = STATE_TABLE.split('\n').map(parseState);
