/** Additive-safe parse/serialize for sovereign.entity-profile.v1. */
import { fail } from '../core/errors.ts';
import {
  ENTITY_PROFILE_SCHEMA,
  type AccountingBasis,
  type EntityProfile,
} from './types.ts';

const EIN_DIGITS = /^\d{9}$/;
const EIN_HYPHENATED = /^\d{2}-\d{7}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requirePresent(raw: Record<string, unknown>, key: string): unknown {
  if (!(key in raw) || raw[key] === undefined) fail('INVALID_INPUT', `${key} is required.`);
  if (raw[key] === null) fail('INVALID_INPUT', `${key} must not be null.`);
  return raw[key];
}

function requireString(raw: Record<string, unknown>, key: string): string {
  const value = requirePresent(raw, key);
  if (typeof value !== 'string') fail('INVALID_INPUT', `${key} must be a string.`);
  return value;
}

function requireEin(raw: Record<string, unknown>): string {
  const ein = requireString(raw, 'ein').trim();
  if (ein.length === 0) return '';
  if (EIN_DIGITS.test(ein) || EIN_HYPHENATED.test(ein)) return ein;
  fail('INVALID_INPUT', 'ein must be 9 digits or NN-NNNNNNN.');
}

function asBasis(raw: Record<string, unknown>): AccountingBasis {
  const value = requirePresent(raw, 'accountingBasis');
  if (value === 'cash' || value === 'accrual') return value;
  fail('INVALID_INPUT', 'accountingBasis must be cash or accrual.');
}

function asStringMap(raw: Record<string, unknown>, label: string): Record<string, string> {
  const value = requirePresent(raw, label);
  if (!isRecord(value)) fail('INVALID_INPUT', `${label} must be an object.`);
  const blocked = new Set(['__proto__', 'constructor', 'prototype']);
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, item] of Object.entries(value)) {
    if (blocked.has(key)) fail('INVALID_INPUT', `${label} contains a reserved key.`);
    if (typeof item !== 'string') fail('INVALID_INPUT', `${label}.${key} must be a string.`);
    out[key] = item;
  }
  return out;
}

function requireCompanyId(raw: Record<string, unknown>): string {
  const companyId = requireString(raw, 'companyId').trim();
  if (companyId.length === 0) fail('INVALID_INPUT', 'companyId is required.');
  return companyId;
}

/** Parses an entity profile, preserving unknown fields. */
export function parseEntityProfile(raw: unknown): EntityProfile {
  if (!isRecord(raw)) fail('INVALID_INPUT', 'entity-profile.json must be a JSON object.');
  if (raw['schemaVersion'] !== ENTITY_PROFILE_SCHEMA) {
    fail('SCHEMA_UNSUPPORTED', 'Only sovereign.entity-profile.v1 is supported.');
  }
  const profile = { ...raw } as EntityProfile;
  profile.schemaVersion = ENTITY_PROFILE_SCHEMA;
  profile.companyId = requireCompanyId(raw);
  profile.legalName = requireString(raw, 'legalName');
  profile.entityType = requireString(raw, 'entityType');
  profile.ein = requireEin(raw);
  profile.address = requirePresent(raw, 'address');
  profile.state = requireString(raw, 'state').trim().toUpperCase();
  profile.fiscalYearStart = requireString(raw, 'fiscalYearStart');
  profile.accountingBasis = asBasis(raw);
  profile.stateTaxIds = asStringMap(raw, 'stateTaxIds');
  profile.payrollAccountIds = asStringMap(raw, 'payrollAccountIds');
  return profile;
}

/** Creates an empty v1 profile for a company workspace. */
export function emptyEntityProfile(input: {
  readonly companyId: string;
  readonly legalName: string;
  readonly state?: string;
}): EntityProfile {
  return {
    schemaVersion: ENTITY_PROFILE_SCHEMA,
    companyId: input.companyId,
    legalName: input.legalName,
    entityType: '',
    ein: '',
    address: '',
    state: (input.state ?? '').trim().toUpperCase(),
    fiscalYearStart: '01-01',
    accountingBasis: 'accrual',
    stateTaxIds: {},
    payrollAccountIds: {},
  };
}
