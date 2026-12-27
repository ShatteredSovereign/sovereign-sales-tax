/** Trimmed text helpers for entity-profile fields. */
import { fail } from '../core/errors.ts';
import type { ProfileRecord } from './types.ts';

const MAX_TEXT = 200;

/** Optional trimmed string; empty becomes undefined. */
export function optionalText(rec: ProfileRecord, key: string, label: string): string | undefined {
  const value = rec[key];
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') fail('INVALID_INPUT', `${label} must be a string.`);
  const clean = value.trim();
  if (clean.length === 0) return undefined;
  if (clean.length > MAX_TEXT) fail('INVALID_INPUT', `${label} exceeds ${String(MAX_TEXT)} characters.`);
  return clean;
}

/** Reads a canonical field, falling back to a read alias. Conflicting values fail closed. */
export function aliasedText(
  rec: ProfileRecord,
  canonical: string,
  alias: string,
  label: string,
): string | undefined {
  const primary = optionalText(rec, canonical, label);
  const secondary = optionalText(rec, alias, alias);
  if (primary !== undefined && secondary !== undefined && primary !== secondary) {
    fail('INVALID_INPUT', `${label} and ${alias} must match.`);
  }
  return primary ?? secondary;
}

/** Assigns a defined value onto a target object. */
export function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined): void {
  if (value !== undefined) target[key] = value;
}
