/** Resolve masked tracker values from current and previously saved registration formats. */
import { listLouisianaParishes, listStateRates } from '../rates/lookup.ts';
import type { EntityProfile } from '../profile/types.ts';
import type { ClientRegistration } from '../store/types.ts';

interface Location {
  readonly state: string;
  readonly parish: string;
}

const clean = (value: string): string => value.trim().toLowerCase();
const slug = (value: string): string => clean(value).replace(/[\s_]+/g, '-');

function parishSlug(value: string): string {
  const s = slug(value);
  const parishes = listLouisianaParishes();
  const found = parishes.find((p) => slug(p.slug) === s)
    ?? parishes.find((p) => slug(p.name) === s || slug(p.slug) + '-parish' === s);
  return found ? slug(found.slug) : s;
}

function stateCode(value: string): string | undefined {
  const s = clean(value);
  return listStateRates().find((r) => clean(r.state) === s || clean(r.name) === s)?.state;
}

function suffixLocation(state: string, suffix: string): Location {
  const s = slug(suffix);
  if (s === 'state-tax' || s === 'sales-tax') return { state, parish: '' };
  return { state, parish: state === 'LA' ? parishSlug(s) : s };
}

function bareParish(value: string): Location | undefined {
  const s = parishSlug(value);
  return listLouisianaParishes().some((p) => slug(p.slug) === s) ? { state: 'LA', parish: s } : undefined;
}

function parseKey(raw: string): Location | undefined {
  const whole = stateCode(raw);
  if (whole !== undefined) return { state: whole, parish: '' };
  const match = /^([^:_-]+)[:_-](.+)$/.exec(raw.trim());
  const state = match ? stateCode(match[1] ?? '') : undefined;
  if (match && state !== undefined) return suffixLocation(state, match[2] ?? '');
  return bareParish(raw);
}

const locationKey = (l: Location): string => l.state + ':' + l.parish;

function add(index: Map<string, string>, location: Location | undefined, value: string | undefined): void {
  if (location === undefined || value === undefined || value.trim() === '') return;
  const k = locationKey(location);
  if (!index.has(k)) index.set(k, value);
}

function registrationLocation(state: string, parish: unknown, accountType: unknown): Location | undefined {
  if (accountType === 'payroll' || typeof parish !== 'string' && parish !== undefined) return undefined;
  const code = stateCode(state);
  if (code === undefined) return parseKey(state);
  return parish ? suffixLocation(code, parish) : { state: code, parish: '' };
}

/** Values already stored under another jurisdiction must never be moved into a state row by a fallback. */
function otherJurisdictionValues(entries: readonly [string, string][], location: Location | undefined, value: string): boolean {
  return entries.some(([key, v]) => {
    const l = parseKey(key);
    return v === value && l !== undefined && location !== undefined
      && l.state === location.state && l.parish !== location.parish;
  });
}

function addStored(index: Map<string, string>, profile: EntityProfile, registrations: readonly ClientRegistration[]): void {
  const entries = Object.entries(profile.stateTaxIds);
  const rows: { state: string; parish: unknown; type: unknown; value: string | undefined }[] =
    registrations.map((r) => ({ state: r.state, parish: r.parish, type: r['accountType'], value: r.accountNumber }));
  for (const r of profile.stateRegistrations ?? []) {
    rows.push({ state: r.state, parish: r['parish'], type: r.accountType, value: r.accountNumber });
  }
  for (const r of rows) {
    const location = registrationLocation(r.state, r.parish, r.type);
    if (r.value !== undefined && !otherJurisdictionValues(entries, location, r.value)) add(index, location, r.value);
  }
}

/** Build an index without changing the stored profile. Explicit table entries take precedence. */
export function nexusTaxIds(profile: EntityProfile, registrations: readonly ClientRegistration[]): {
  state(code: string): string;
  parish(name: string): string;
} {
  const index = new Map<string, string>();
  const entries = Object.entries(profile.stateTaxIds);
  for (const [key, value] of entries) {
    if (stateCode(key) === key || /^LA:/.test(key)) add(index, parseKey(key), value);
  }
  for (const [key, value] of entries) add(index, parseKey(key), value);
  addStored(index, profile, registrations);
  return {
    state: (code) => index.get(code + ':') ?? '',
    parish: (name) => index.get('LA:' + parishSlug(name)) ?? '',
  };
}
