/** Public rate-table API. */
export { computeLineTaxCents } from './compute.ts';
export {
  getLouisianaParish,
  getStateRate,
  listLouisianaParishes,
  listStateRates,
  resolveRate,
} from './lookup.ts';
export type {
  LineTaxInput,
  LineTaxResult,
  LouisianaDomicileRecord,
  LouisianaParishRecord,
  RateOverride,
  ResolvedRate,
  StateRateRecord,
} from './types.ts';
