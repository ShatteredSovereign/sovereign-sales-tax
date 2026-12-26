/** Jurisdiction and rate-table types. Rates are integer parts-per-million. */
import type { RoundingMode } from '../core/money.ts';

/** Shared version, effective date, and source fields for rate rows. */
export interface RateTableMeta {
  readonly tableVersion: string;
  readonly effectiveDate: string;
  readonly source: string;
}

/** One date-bounded rate in integer parts-per-million. */
export interface RateVersion {
  readonly ratePpm: number;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
}

/** Baseline statewide sales-tax rate for one state or DC. */
export interface StateRateRecord extends RateTableMeta {
  readonly state: string;
  readonly name: string;
  readonly stateRatePpm: number;
  readonly hasStatewideSalesTax: boolean;
  readonly rounding: RoundingMode;
  readonly notes?: string;
  readonly versions: readonly RateVersion[];
}

/** One Louisiana parish, municipal, or special-district local rate. */
export interface LouisianaDomicileRecord {
  readonly domicileCode: string;
  readonly name: string;
  readonly localRatePpm: number;
  readonly kind: 'parish' | 'municipal' | 'special-district';
  readonly versions: readonly RateVersion[];
}

/** One Louisiana parish with its domicile schedule. */
export interface LouisianaParishRecord extends RateTableMeta {
  readonly parishCode: string;
  readonly name: string;
  readonly slug: string;
  readonly defaultDomicileCode: string;
  readonly defaultDomicileName: string;
  readonly localRatePpm: number;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly domiciles: readonly LouisianaDomicileRecord[];
  readonly versions: readonly RateVersion[];
}

/** Caller-supplied local rate override for a domicile code. */
export interface RateOverride {
  readonly domicileCode: string;
  readonly localRatePpm: number;
  readonly name?: string;
  readonly effectiveFrom?: string;
}

/** Resolved state and local rates for one destination and date. */
export interface ResolvedRate {
  readonly state: string;
  readonly parish?: string;
  readonly domicileCode?: string;
  readonly domicileName?: string;
  readonly stateRatePpm: number;
  readonly localRatePpm: number;
  readonly combinedRatePpm: number;
  readonly rounding: RoundingMode;
  readonly tableVersion: string;
  readonly effectiveDate: string;
  readonly source: string;
}

/** Inputs for integer-cent line tax computation. */
export interface LineTaxInput {
  readonly amountCents: number;
  readonly state: string;
  readonly parish?: string;
  readonly domicileCode?: string;
  readonly date: string;
  readonly overrides?: readonly RateOverride[];
  readonly productCategory?: string;
  readonly taxability?: string;
}

/** Computed state, local, and combined tax for one line. */
export interface LineTaxResult {
  readonly amountCents: number;
  readonly stateTaxCents: number;
  readonly localTaxCents: number;
  readonly totalTaxCents: number;
  readonly rate: ResolvedRate;
}
