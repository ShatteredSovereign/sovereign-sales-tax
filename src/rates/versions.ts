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

/** Historical local-rate window aligned with Louisiana state versions. */
export const LOCAL_RATE_BASELINE = '2018-07-01';

function previousIsoDate(iso: string): string {
  const utc = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) - 86_400_000;
  const dt = new Date(utc);
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${String(dt.getUTCFullYear())}-${month}-${day}`;
}

/**
 * Builds local versions for a published schedule date.
 * Levy-start dates stay fail-closed before the levy. Schedule dates keep a prior window.
 */
export function localRateVersions(
  ppm: number,
  scheduleFrom: string,
  levyStart: boolean,
  priorPpm: number = ppm,
): readonly RateVersion[] {
  if (levyStart || scheduleFrom <= LOCAL_RATE_BASELINE) return [openVersion(ppm, scheduleFrom)];
  if (priorPpm === ppm) return [openVersion(ppm, LOCAL_RATE_BASELINE)];
  return [
    { ratePpm: priorPpm, effectiveFrom: LOCAL_RATE_BASELINE, effectiveTo: previousIsoDate(scheduleFrom) },
    openVersion(ppm, scheduleFrom),
  ];
}
