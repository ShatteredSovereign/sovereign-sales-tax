/** Shared sovereign.entity-profile.v1 types. Unknown fields are preserved. */

export const ENTITY_PROFILE_SCHEMA = 'sovereign.entity-profile.v1';
export const ENTITY_PROFILE_FILE = 'entity-profile.json';

export type AccountingBasis = 'cash' | 'accrual';

/** Canonical company identity shared across Sovereign Suite modules. */
export interface EntityProfile {
  schemaVersion: typeof ENTITY_PROFILE_SCHEMA;
  companyId: string;
  legalName: string;
  entityType: string;
  ein: string;
  address: unknown;
  state: string;
  fiscalYearStart: string;
  accountingBasis: AccountingBasis;
  stateTaxIds: Record<string, string>;
  payrollAccountIds: Record<string, string>;
  [extra: string]: unknown;
}

/** UI-safe profile view with the EIN masked. */
export interface MaskedEntityProfile extends Omit<EntityProfile, 'ein'> {
  readonly ein: string;
  readonly einMasked: string;
  readonly einPresent: boolean;
}
