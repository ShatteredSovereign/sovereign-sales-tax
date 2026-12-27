/** Resolve and redact taxpayer identifiers on UI profile views. */
import { isRecord } from './safe.ts';
import type { EntityProfile } from './types.ts';

const SECRET_TIN_KEYS: ReadonlySet<string> = new Set(['ein', 'ssn', 'tin']);
const RESERVED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function filledString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().length === 0 ? undefined : value;
}

function taxIdsField(profile: EntityProfile, key: string): string | undefined {
  const taxIds = profile['taxIds'];
  if (!isRecord(taxIds)) return undefined;
  return filledString(taxIds[key]);
}

/** EIN from taxIds.ein, then top-level ein. */
export function resolvedProfileEin(profile: EntityProfile): string {
  return taxIdsField(profile, 'ein') ?? profile.ein ?? '';
}

/** TIN from taxIds.tin, then top-level tin. */
export function resolvedProfileTin(profile: EntityProfile): string | undefined {
  return taxIdsField(profile, 'tin') ?? filledString(profile.tin);
}

function redactTaxIds(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, item] of Object.entries(value)) {
    if (RESERVED_KEYS.has(key) || SECRET_TIN_KEYS.has(key)) continue;
    out[key] = item;
  }
  return out;
}

/** Drops raw EIN/SSN/TIN fields that must never reach the browser. */
export function omitRawTins(profile: EntityProfile): EntityProfile {
  const copy: EntityProfile = { ...profile };
  delete copy['ssn'];
  delete copy.tin;
  if (copy['taxIds'] !== undefined) copy['taxIds'] = redactTaxIds(copy['taxIds']);
  return copy;
}
