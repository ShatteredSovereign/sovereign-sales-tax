/** Jurisdiction lookup for state baselines, Louisiana parishes, and custom overrides. */
import { assertIsoDate, compareIsoDate } from '../core/dates.ts';
import { fail } from '../core/errors.ts';
import { LOUISIANA_PARISHES } from './louisiana-data.ts';
import { STATE_RATES } from './states-data.ts';
import type {
  LouisianaDomicileRecord,
  LouisianaParishRecord,
  RateOverride,
  ResolvedRate,
  StateRateRecord,
} from './types.ts';

const STATE_BY_CODE = new Map(STATE_RATES.map((row) => [row.state, row]));
const PARISH_BY_SLUG = new Map(LOUISIANA_PARISHES.map((row) => [row.slug, row]));
const PARISH_BY_CODE = new Map(LOUISIANA_PARISHES.map((row) => [row.parishCode, row]));
const PARISH_BY_NAME = new Map(LOUISIANA_PARISHES.map((row) => [normalizeKey(row.name), row]));

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replaceAll('.', '').replaceAll("'", '').replaceAll(' ', '-');
}

/** Returns the 51-jurisdiction state/DC table. */
export function listStateRates(): readonly StateRateRecord[] {
  return STATE_RATES;
}

/** Returns all 64 Louisiana parishes. */
export function listLouisianaParishes(): readonly LouisianaParishRecord[] {
  return LOUISIANA_PARISHES;
}

/** Looks up a state rate record or fails closed. */
export function getStateRate(state: string): StateRateRecord {
  const row = STATE_BY_CODE.get(state.trim().toUpperCase());
  if (!row) fail('UNSUPPORTED_STATE', `Unknown state or DC code: ${state}`);
  return row;
}

/** Looks up a Louisiana parish by slug, code, or name. */
export function getLouisianaParish(parish: string): LouisianaParishRecord {
  const raw = parish.trim();
  const bySlug = PARISH_BY_SLUG.get(normalizeKey(raw));
  if (bySlug) return bySlug;
  const byCode = PARISH_BY_CODE.get(raw.padStart(2, '0'));
  if (byCode) return byCode;
  const byName = PARISH_BY_NAME.get(normalizeKey(raw.endsWith('Parish') ? raw : `${raw} Parish`));
  if (byName) return byName;
  fail('UNSUPPORTED_PARISH', `Unknown Louisiana parish: ${parish}`);
}

function findDomicile(parish: LouisianaParishRecord, domicileCode: string): LouisianaDomicileRecord | undefined {
  return parish.domiciles.find((row) => row.domicileCode === domicileCode);
}

function applyOverride(
  domicileCode: string,
  overrides: readonly RateOverride[] | undefined,
): LouisianaDomicileRecord | undefined {
  const hit = overrides?.find((row) => row.domicileCode === domicileCode);
  if (!hit) return undefined;
  return {
    domicileCode,
    name: hit.name ?? `Custom override ${domicileCode}`,
    localRatePpm: hit.localRatePpm,
    kind: 'special-district',
  };
}

function resolveLouisiana(
  parishKey: string,
  domicileCode: string | undefined,
  overrides: readonly RateOverride[] | undefined,
  date: string,
): ResolvedRate {
  const parish = getLouisianaParish(parishKey);
  const state = getStateRate('LA');
  const code = domicileCode ?? parish.defaultDomicileCode;
  const domicile = applyOverride(code, overrides) ?? findDomicile(parish, code);
  if (!domicile) fail('UNSUPPORTED_DOMICILE', `Unknown domicile ${code} in ${parish.name}. Supply a custom override.`);
  if (compareIsoDate(date, state.effectiveDate) < 0) {
    fail('INVALID_DATE', `Louisiana 5.00% state rate is effective ${state.effectiveDate}.`);
  }
  return {
    state: 'LA',
    parish: parish.slug,
    domicileCode: domicile.domicileCode,
    domicileName: domicile.name,
    stateRatePpm: state.stateRatePpm,
    localRatePpm: domicile.localRatePpm,
    combinedRatePpm: state.stateRatePpm + domicile.localRatePpm,
    rounding: state.rounding,
    tableVersion: parish.tableVersion,
    effectiveDate: parish.effectiveDate,
    source: parish.source,
  };
}

/** Resolves the applicable state and local rate for a destination. */
export function resolveRate(input: {
  readonly state: string;
  readonly parish?: string;
  readonly domicileCode?: string;
  readonly date: string;
  readonly overrides?: readonly RateOverride[];
}): ResolvedRate {
  const date = assertIsoDate(input.date, 'date');
  const state = getStateRate(input.state);
  if (state.state !== 'LA') {
    return {
      state: state.state,
      stateRatePpm: state.stateRatePpm,
      localRatePpm: 0,
      combinedRatePpm: state.stateRatePpm,
      rounding: state.rounding,
      tableVersion: state.tableVersion,
      effectiveDate: state.effectiveDate,
      source: state.source,
    };
  }
  if (!input.parish) fail('INVALID_INPUT', 'Louisiana rate lookup requires a parish.');
  return resolveLouisiana(input.parish, input.domicileCode, input.overrides, date);
}
