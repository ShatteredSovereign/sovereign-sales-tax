/** Jurisdiction and rate-table types. Rates are integer parts-per-million. */
import type { RoundingMode } from '../core/money.ts';

export interface RateTableMeta {
  readonly tableVersion: string;
  readonly effectiveDate: string;
  readonly source: string;
}

export interface RateVersion {
  readonly ratePpm: number;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
}

export interface StateRateRecord extends RateTableMeta {
  readonly state: string;
  readonly name: string;
  readonly stateRatePpm: number;
  readonly hasStatewideSalesTax: boolean;
  readonly rounding: RoundingMode;
  readonly notes?: string;
  readonly versions: readonly RateVersion[];
}

export interface LouisianaDomicileRecord {
  readonly domicileCode: string;
  readonly name: string;
  readonly localRatePpm: number;
  readonly kind: 'parish' | 'municipal' | 'special-district';
  readonly versions: readonly RateVersion[];
}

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

export interface RateOverride {
  readonly domicileCode: string;
  readonly localRatePpm: number;
  readonly name?: string;
}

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

export interface LineTaxResult {
  readonly amountCents: number;
  readonly stateTaxCents: number;
  readonly localTaxCents: number;
  readonly totalTaxCents: number;
  readonly rate: ResolvedRate;
}
