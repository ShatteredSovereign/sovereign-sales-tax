/** Return worksheet types. All money fields are integer cents. */
import type { FilingFrequency } from '../store/types.ts';

/** Exempt sales total for one reason code. */
export interface ExemptBucket {
  readonly reasonCode: string;
  readonly amountCents: number;
}

/** One Louisiana parish schedule line on a return. */
export interface ParishScheduleLine {
  readonly parish: string;
  readonly domicileCode: string;
  readonly grossSalesCents: number;
  readonly exemptSalesCents: number;
  readonly taxableSalesCents: number;
  readonly localTaxCents: number;
}

/** Certificate diagnostic attached to a blocked exempt sale. */
export interface CertificateDiagnostic {
  readonly saleId: string;
  readonly code: string;
}

/** Prepared return totals in integer cents. */
export interface ReturnWorksheet {
  readonly form: 'LA-R-1029' | 'LA-PARISH-EFILE' | 'GENERIC-STATE-LOCAL';
  readonly clientId: string;
  readonly taxYear: number;
  readonly periodKey: string;
  readonly frequency: FilingFrequency;
  readonly state: string;
  readonly grossSalesCents: number;
  readonly exemptSalesCents: number;
  readonly taxableSalesCents: number;
  readonly taxCollectedCents: number;
  readonly stateTaxCents: number;
  readonly localTaxCents: number;
  readonly useTaxCents: number;
  readonly stateUseTaxCents: number;
  readonly localUseTaxCents: number;
  readonly vendorCompensationCents: number;
  readonly penaltyCents: number;
  readonly daysLate: number;
  readonly netDueCents: number;
  readonly localNetDueCents: number;
  readonly exemptByReason: readonly ExemptBucket[];
  readonly parishSchedule: readonly ParishScheduleLine[];
  readonly blockedExemptSaleIds: readonly string[];
  readonly certificateDiagnostics: readonly CertificateDiagnostic[];
}
