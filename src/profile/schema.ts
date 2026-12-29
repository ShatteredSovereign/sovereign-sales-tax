/** Additive-safe parse/serialize for sovereign.entity-profile.v1. */
import { safeUpper } from '../core/errors.ts';
import { readAccountingMethod, readAddress, readFiscalYear, readState } from './books.ts';
import {
  readDbaName,
  readEinTin,
  readEntityType,
  readLegalName,
  readSchema,
} from './identity.ts';
import { readAccountMaps, readStateRegistrations } from './regs.ts';
import { assertSafeProfileRoot, cloneJson } from './safe.ts';
import { optionalText, put } from './text.ts';
import { rememberEntityProfileSource } from './write.ts';
import {
  ENTITY_PROFILE_SCHEMA,
  type EntityProfile,
} from './types.ts';

function overlayIdentity(profile: EntityProfile, rec: Record<string, unknown>): void {
  profile.schemaVersion = readSchema(rec);
  profile.legalName = readLegalName(rec);
  put(profile, 'dbaName', readDbaName(rec));
  put(profile, 'companyId', optionalText(rec, 'companyId', 'companyId'));
  put(profile, 'clientId', optionalText(rec, 'clientId', 'clientId'));
  const tins = readEinTin(rec);
  if (tins.ein === undefined) delete profile.ein;
  else profile.ein = tins.ein;
  if (tins.tin === undefined) delete profile.tin;
  else profile.tin = tins.tin;
  put(profile, 'entityType', readEntityType(rec));
}

function overlayBooks(profile: EntityProfile, rec: Record<string, unknown>): void {
  const address = readAddress(rec['address']);
  if (address === undefined) delete profile.address;
  else profile.address = address;
  profile.state = readState(rec, address);
  const fiscal = readFiscalYear(rec);
  profile.fiscalYearEnd = fiscal.fiscalYearEnd;
  put(profile, 'fiscalYearStart', fiscal.fiscalYearStart);
  profile.accountingMethod = readAccountingMethod(rec);
  profile.accountingBasis = profile.accountingMethod;
}

function overlayRegs(profile: EntityProfile, rec: Record<string, unknown>): void {
  const maps = readAccountMaps(rec);
  const regs = readStateRegistrations(rec, maps);
  profile.stateTaxIds = regs.stateTaxIds;
  profile.payrollAccountIds = regs.payrollAccountIds;
  if (regs.stateRegistrations.length > 0) profile.stateRegistrations = regs.stateRegistrations;
}

/** Parses an entity profile, preserving unknown fields. */
export function parseEntityProfile(raw: unknown): EntityProfile {
  const rec = assertSafeProfileRoot(raw);
  const profile = cloneJson(rec) as EntityProfile;
  overlayIdentity(profile, rec);
  overlayBooks(profile, rec);
  overlayRegs(profile, rec);
  rememberEntityProfileSource(profile, rec);
  return profile;
}

/** Creates an empty v1 profile for a company workspace. */
export function emptyEntityProfile(input: {
  readonly companyId?: string;
  readonly clientId?: string;
  readonly legalName: string;
  readonly state?: string;
}): EntityProfile {
  const profile: EntityProfile = {
    schemaVersion: ENTITY_PROFILE_SCHEMA,
    legalName: input.legalName,
    ein: '',
    address: '',
    state: safeUpper(input.state ?? ''),
    fiscalYearEnd: '12-31',
    fiscalYearStart: '01-01',
    accountingMethod: 'accrual',
    accountingBasis: 'accrual',
    stateTaxIds: {},
    payrollAccountIds: {},
  };
  if (input.companyId !== undefined) profile.companyId = input.companyId;
  if (input.clientId !== undefined) profile.clientId = input.clientId;
  rememberEntityProfileSource(profile, { ...profile });
  return profile;
}

export { readFiscalYear };
