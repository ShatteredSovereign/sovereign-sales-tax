/** Additive-safe parse/serialize for sovereign.entity-profile.v1. */
import { fail } from '../core/errors.ts';
import {
  ENTITY_PROFILE_SCHEMA,
  type AccountingBasis,
  type EntityProfile,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function asBasis(value: unknown): AccountingBasis {
  if (value === 'cash' || value === 'accrual') return value;
  if (value === undefined) return 'accrual';
  fail('INVALID_INPUT', 'accountingBasis must be cash or accrual.');
}

function asStringMap(value: unknown, label: string): Record<string, string> {
  if (value === undefined) return {};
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
  const companyId = asString(raw['companyId'], '').trim();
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
  profile.legalName = asString(raw['legalName'], '');
  profile.entityType = asString(raw['entityType'], '');
  profile.ein = asString(raw['ein'], '');
  profile.address = raw['address'] ?? '';
  profile.state = asString(raw['state'], '').trim().toUpperCase();
  profile.fiscalYearStart = asString(raw['fiscalYearStart'], '01-01');
  profile.accountingBasis = asBasis(raw['accountingBasis']);
  profile.stateTaxIds = asStringMap(raw['stateTaxIds'], 'stateTaxIds');
  profile.payrollAccountIds = asStringMap(raw['payrollAccountIds'], 'payrollAccountIds');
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
