/**
 * Version-Invariant Exchange writer for sovereign.entity-profile.v1.
 * Emits schemaVersion and preserves unknown keys plus original disk spellings.
 */
import { cloneJson } from './safe.ts';
import { ENTITY_PROFILE_SCHEMA, type EntityProfile, type ProfileRecord } from './types.ts';

const SOURCE_DOCS = new WeakMap<object, Record<string, unknown>>();

const CANONICAL_WRITE_KEYS: ReadonlySet<string> = new Set([
  'schemaVersion', 'legalName', 'dbaName', 'companyId', 'clientId', 'ein', 'tin',
  'entityType', 'fiscalYearEnd', 'fiscalYearStart', 'accountingMethod', 'accountingBasis',
  'address', 'state', 'stateRegistrations', 'stateTaxIds', 'payrollAccountIds',
]);

/** Remember the original on-disk document so writers do not rewrite sibling spellings. */
export function rememberEntityProfileSource(profile: EntityProfile, source: ProfileRecord): void {
  SOURCE_DOCS.set(profile, cloneJson(source));
}

function overlayIfPresent(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) target[key] = value;
}

function overlayTin(target: Record<string, unknown>, source: Record<string, unknown>, profile: EntityProfile): void {
  if (profile.ein === undefined) return;
  if (typeof source['ein'] === 'string' || typeof source['tin'] === 'string') return;
  target['ein'] = profile.ein;
}

function overlayEntityType(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  profile: EntityProfile,
): void {
  if (typeof source['entityType'] === 'string') return;
  if (profile.entityType !== undefined) target['entityType'] = profile.entityType;
}

function overlayFiscal(target: Record<string, unknown>, source: Record<string, unknown>, profile: EntityProfile): void {
  if (typeof source['fiscalYearEnd'] === 'string' || typeof source['fiscalYearStart'] === 'string') return;
  if (profile.fiscalYearEnd !== '12-31') target['fiscalYearEnd'] = profile.fiscalYearEnd;
}

function overlayAccounting(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  profile: EntityProfile,
): void {
  if (typeof source['accountingMethod'] === 'string' || typeof source['accountingBasis'] === 'string') return;
  if (profile.accountingMethod !== 'accrual') target['accountingMethod'] = profile.accountingMethod;
}

function overlayCanonical(target: Record<string, unknown>, profile: EntityProfile, source: Record<string, unknown>): void {
  target['schemaVersion'] = ENTITY_PROFILE_SCHEMA;
  target['legalName'] = profile.legalName;
  overlayIfPresent(target, 'dbaName', profile.dbaName);
  overlayIfPresent(target, 'companyId', profile.companyId);
  overlayIfPresent(target, 'clientId', profile.clientId);
  overlayTin(target, source, profile);
  overlayEntityType(target, source, profile);
  overlayFiscal(target, source, profile);
  overlayAccounting(target, source, profile);
  if (source['address'] === undefined && profile.address !== undefined) {
    target['address'] = cloneJson(profile.address);
  }
}

function fromProfile(profile: EntityProfile): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  out['schemaVersion'] = ENTITY_PROFILE_SCHEMA;
  out['legalName'] = profile.legalName;
  out['fiscalYearEnd'] = profile.fiscalYearEnd;
  out['accountingMethod'] = profile.accountingMethod;
  for (const key of Object.keys(profile)) {
    if (key === 'schema' || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (CANONICAL_WRITE_KEYS.has(key) || out[key] === undefined) out[key] = cloneJson(profile[key]);
  }
  out['schemaVersion'] = ENTITY_PROFILE_SCHEMA;
  return out;
}

/**
 * Serialize a parsed profile for disk. Unknown keys stay verbatim.
 * Original entityType / EIN / fiscal / accounting spellings are kept unless absent.
 */
export function serializeEntityProfile(profile: EntityProfile): Record<string, unknown> {
  const source = SOURCE_DOCS.get(profile);
  if (source === undefined) return fromProfile(profile);
  const out = cloneJson(source);
  overlayCanonical(out, profile, source);
  return out;
}
