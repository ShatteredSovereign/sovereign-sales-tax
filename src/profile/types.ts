/** Shared sovereign.entity-profile.v1 types. Unknown fields are preserved. */

/** JSON object for a profile document or nested block. */
export type ProfileRecord = Record<string, unknown>;

export const ENTITY_PROFILE_SCHEMA = 'sovereign.entity-profile.v1';
export const ENTITY_PROFILE_FILE = 'entity-profile.json';
export const MAX_ENTITY_PROFILE_BYTES = 65_536;
export const DEFAULT_FISCAL_YEAR_END = '12-31';
export const DEFAULT_ACCOUNTING_METHOD = 'accrual' as const;

export type AccountingBasis = 'cash' | 'accrual' | 'hybrid';
export type AccountingMethod = AccountingBasis;

export type EntityProfileEntityType =
  | 'sole_prop' | 'smllc' | 'partnership' | 's_corp' | 'c_corp' | 'llc_multi'
  | 'nonprofit' | 'trust' | 'individual' | 'estate';

/** Postal address block on the shared entity profile. */
export interface EntityProfileAddress {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  [extra: string]: unknown;
}

/** Optional state registration row. */
export interface EntityProfileStateRegistration {
  state: string;
  accountType: string;
  accountNumber: string;
  effectiveDate?: string;
  [extra: string]: unknown;
}

/** Canonical company identity shared across Sovereign Suite modules. */
export interface EntityProfile {
  schemaVersion: typeof ENTITY_PROFILE_SCHEMA;
  schema?: typeof ENTITY_PROFILE_SCHEMA;
  legalName: string;
  dbaName?: string;
  companyId?: string;
  clientId?: string;
  ein?: string;
  tin?: string;
  entityType?: EntityProfileEntityType;
  fiscalYearEnd: string;
  fiscalYearStart?: string;
  accountingMethod: AccountingMethod;
  accountingBasis: AccountingBasis;
  address?: EntityProfileAddress | string;
  state: string;
  stateRegistrations?: EntityProfileStateRegistration[];
  stateTaxIds: Record<string, string>;
  payrollAccountIds: Record<string, string>;
  [extra: string]: unknown;
}

/** UI-safe profile view with TINs and account numbers masked. */
export interface MaskedEntityProfile extends Omit<EntityProfile, 'ein' | 'tin'> {
  ein: string;
  tin?: string;
  einMasked: string;
  einPresent: boolean;
}
