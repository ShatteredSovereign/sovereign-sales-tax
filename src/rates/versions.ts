/** Date-versioned rate selection. Active when effectiveFrom <= date <= effectiveTo. */
import { compareIsoDate } from '../core/dates.ts';
import { fail } from '../core/errors.ts';
import type { RateVersion } from './types.ts';

/** Returns true when date is inside the inclusive version window. */
export function versionActiveOn(version: RateVersion, date: string): boolean {
  if (compareIsoDate(date, version.effectiveFrom) < 0) return false;
  if (version.effectiveTo === null) return true;
  return compareIsoDate(date, version.effectiveTo) <= 0;
}

/** Selects the unique rate version active on the transaction date. */
export function selectRateVersion(versions: readonly RateVersion[], date: string, label: string): RateVersion {
  const hits = versions.filter((row) => versionActiveOn(row, date));
  const hit = hits[0];
  if (!hit) fail('INVALID_DATE', `No ${label} rate version is active on ${date}.`);
  if (hits.length > 1) fail('INVALID_INPUT', `Overlapping ${label} rate versions on ${date}.`);
  return hit;
}

/** Builds a single open-ended version from a baseline rate and start date. */
export function openVersion(ratePpm: number, effectiveFrom: string, effectiveTo: string | null = null): RateVersion {
  return { ratePpm, effectiveFrom, effectiveTo };
}
