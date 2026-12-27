/** Optional state/parish/domicile defaults for sales and purchase intake. */
import type { EntityProfile } from '../profile/types.ts';

/** Fallback geography applied when a CSV/JSON row omits those columns. */
export interface IntakeDefaults {
  readonly state?: string;
  readonly parish?: string;
  readonly domicile?: string;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function parishFromProfile(profile: EntityProfile | null): string | undefined {
  if (profile === null) return undefined;
  const salesTax = profile['salesTax'];
  if (typeof salesTax !== 'object' || salesTax === null || Array.isArray(salesTax)) return undefined;
  return textOf((salesTax as Record<string, unknown>)['parish']);
}

function domicileFromProfile(profile: EntityProfile | null): string | undefined {
  if (profile === null) return undefined;
  const salesTax = profile['salesTax'];
  if (typeof salesTax !== 'object' || salesTax === null || Array.isArray(salesTax)) return undefined;
  const rec = salesTax as Record<string, unknown>;
  return textOf(rec['domicile']) ?? textOf(rec['domicileCode']);
}

/** Merges CLI/UI geography with client-profile defaults. Explicit values win. */
export function mergeIntakeDefaults(
  explicit: IntakeDefaults,
  profile: EntityProfile | null,
): IntakeDefaults {
  const state = textOf(explicit.state) ?? textOf(profile?.state);
  const parish = textOf(explicit.parish) ?? parishFromProfile(profile);
  const domicile = textOf(explicit.domicile) ?? domicileFromProfile(profile);
  return {
    ...(state === undefined ? {} : { state }),
    ...(parish === undefined ? {} : { parish }),
    ...(domicile === undefined ? {} : { domicile }),
  };
}
