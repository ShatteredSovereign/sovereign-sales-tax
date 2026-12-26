/** Public rate-table API. */
export { computeLineTaxCents } from './compute.ts';
export {
  getLouisianaParish,
  getStateRate,
  listLouisianaParishes,
  listStateRates,
  resolveRate,
} from './lookup.ts';
export { isStatutorilyExempt } from './taxability.ts';
export type {
  LineTaxInput,
  LineTaxResult,
  LouisianaDomicileRecord,
  LouisianaParishRecord,
  RateOverride,
  RateVersion,
  ResolvedRate,
  StateRateRecord,
} from './types.ts';
