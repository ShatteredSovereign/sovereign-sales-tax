/** Public return-preparation API. */
export { prepareReturn } from './prepare.ts';
export type { PrepareReturnInput } from './prepare.ts';
export { listSavedReturns, saveDraftReturn } from './save.ts';
export type { SavedReturnSummary } from './save.ts';
export { toParishEfileWorksheet, worksheetToCsv, worksheetToMarkdown } from './worksheets.ts';
export {
  computeVendorCompensation,
  computeVendorCompensationByMonth,
  LA_STATE_VENDOR_COMP,
  monthsForFrequency,
} from './vendor-comp.ts';
export { allocateUseTaxCredit, useTaxForPurchase } from './use-tax.ts';
export {
  computeDelinquentPenaltyCents,
  computeReturnPenaltyCents,
  computeTexasPenaltyCents,
  daysLateForFiling,
  paymentIsTimely,
  penaltyPeriods,
  resolveDaysLate,
} from './penalty.ts';
export { periodBounds } from './period.ts';
export type { ReturnWorksheet } from './types.ts';
