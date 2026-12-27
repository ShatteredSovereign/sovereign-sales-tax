/** Jurisdiction lookup for state baselines, Louisiana parishes, and custom overrides. */
import { fail, safeLower, safeUpper } from '../core/errors.ts';
import { assertIsoDate } from '../core/dates.ts';
import { LOUISIANA_PARISHES } from './louisiana-data.ts';
import { STATE_RATES } from './states-data.ts';
import type {
  LouisianaDomicileRecord,
  LouisianaParishRecord,
  RateOverride,
  ResolvedRate,
  StateRateRecord,
} from './types.ts';
import { openVersion, selectRateVersion } from './versions.ts';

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
  const code = safeUpper(state);
  if (code === '') fail('INVALID_INPUT', 'State or DC code is required.');
  const row = STATE_BY_CODE.get(code);
  if (!row) fail('UNSUPPORTED_STATE', `Unknown state or DC code: ${state}`);
  return row;
}

function stripPlacePrefix(key: string): string {
  return key.replace(/^city-of-/, '').replace(/^town-of-/, '');
}

function domicileNameKeys(name: string): readonly string[] {
  const key = normalizeKey(name);
  return [key, stripPlacePrefix(key)];
}

function findParishByDomicileName(raw: string): LouisianaParishRecord | undefined {
  const wanted = stripPlacePrefix(normalizeKey(raw));
  for (const parish of LOUISIANA_PARISHES) {
    const hit = parish.domiciles.find((domicile) => domicileNameKeys(domicile.name).includes(wanted) || domicileNameKeys(domicile.name).includes(normalizeKey(raw)));
    if (hit) return parish;
  }
  return undefined;
}

/** Looks up a domicile inside a parish by code or city/district name. */
export function findLouisianaDomicile(parish: LouisianaParishRecord, domicile: string): LouisianaDomicileRecord | undefined {
  const raw = domicile.trim();
  const byCode = parish.domiciles.find((row) => row.domicileCode === raw);
  if (byCode) return byCode;
  const wanted = stripPlacePrefix(normalizeKey(raw));
  return parish.domiciles.find((row) => domicileNameKeys(row.name).includes(wanted) || domicileNameKeys(row.name).includes(normalizeKey(raw)));
}

/** Looks up a Louisiana parish by slug, code, name, or city domicile. */
export function getLouisianaParish(parish: string): LouisianaParishRecord {
  if (safeLower(parish) === '') fail('INVALID_INPUT', 'Louisiana parish is required.');
  const raw = parish.trim();
  const bySlug = PARISH_BY_SLUG.get(normalizeKey(raw));
  if (bySlug) return bySlug;
  const byCode = PARISH_BY_CODE.get(raw.padStart(2, '0'));
  if (byCode) return byCode;
  const byName = PARISH_BY_NAME.get(normalizeKey(raw.endsWith('Parish') ? raw : `${raw} Parish`));
  if (byName) return byName;
  const byCity = findParishByDomicileName(raw);
  if (byCity) return byCity;
  fail('UNSUPPORTED_PARISH', `Unknown Louisiana parish: ${parish}`);
}

function applyOverride(
  domicileCode: string,
  overrides: readonly RateOverride[] | undefined,
  date: string,
): LouisianaDomicileRecord | undefined {
  const hit = overrides?.find((row) => row.domicileCode === domicileCode);
  if (!hit) return undefined;
  return {
    domicileCode,
    name: hit.name ?? `Custom override ${domicileCode}`,
    localRatePpm: hit.localRatePpm,
    kind: 'special-district',
    versions: [openVersion(hit.localRatePpm, hit.effectiveFrom ?? date)],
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
  const named = domicileCode === undefined ? findLouisianaDomicile(parish, parishKey) : undefined;
  const code = domicileCode ?? named?.domicileCode ?? parish.defaultDomicileCode;
  const domicile = applyOverride(code, overrides, date) ?? findLouisianaDomicile(parish, code);
  if (!domicile) fail('UNSUPPORTED_DOMICILE', `Unknown domicile ${code} in ${parish.name}. Supply a custom override.`);
  const stateVersion = selectRateVersion(state.versions, date, 'Louisiana state');
  const localVersion = selectRateVersion(domicile.versions, date, `${parish.name} local`);
  return {
    state: 'LA',
    parish: parish.slug,
    domicileCode: domicile.domicileCode,
    domicileName: domicile.name,
    stateRatePpm: stateVersion.ratePpm,
    localRatePpm: localVersion.ratePpm,
    combinedRatePpm: stateVersion.ratePpm + localVersion.ratePpm,
    rounding: state.rounding,
    tableVersion: parish.tableVersion,
    effectiveDate: stateVersion.effectiveFrom,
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
    const version = selectRateVersion(state.versions, date, `${state.state} state`);
    return {
      state: state.state,
      stateRatePpm: version.ratePpm,
      localRatePpm: 0,
      combinedRatePpm: version.ratePpm,
      rounding: state.rounding,
      tableVersion: state.tableVersion,
      effectiveDate: version.effectiveFrom,
      source: state.source,
    };
  }
  if (!input.parish) fail('INVALID_INPUT', 'Louisiana rate lookup requires a parish.');
  return resolveLouisiana(input.parish, input.domicileCode, input.overrides, date);
}
