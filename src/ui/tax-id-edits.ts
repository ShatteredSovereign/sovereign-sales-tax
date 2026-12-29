/** Explicit removal and relocation of existing tax IDs from the company editor. */
import { fail } from '../core/errors.ts';
import { isMaskedAccountPlaceholder } from '../profile/mask.ts';
import { registrationsFromProfile } from '../profile/prefill.ts';
import { listLouisianaParishes, listStateRates } from '../rates/lookup.ts';
import type { EntityProfile } from '../profile/types.ts';
import type { ClientStore } from '../store/types.ts';
import type { UiRequestBody } from './http.ts';

/** Explicit changes made to saved state and parish tax IDs. */
export interface TaxIdChanges {
  readonly removed: readonly string[];
  readonly moved: readonly { readonly from: string; readonly to: string }[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function key(value: unknown): string {
  if (typeof value !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(value)) {
    return fail('INVALID_INPUT', 'Choose a valid state or parish for each tax ID.');
  }
  return value;
}

/** Reads and validates tax ID changes submitted by the editor. */
export function readTaxIdChanges(value: unknown): TaxIdChanges {
  if (value === undefined) return { removed: [], moved: [] };
  if (!record(value) || !Array.isArray(value['removed']) || !Array.isArray(value['moved'])) {
    return fail('INVALID_INPUT', 'The tax ID changes could not be read. Reload this page and try again.');
  }
  return {
    removed: value['removed'].map(key),
    moved: value['moved'].map((item: unknown) => {
      if (!record(item)) return fail('INVALID_INPUT', 'The tax ID changes could not be read. Reload this page and try again.');
      return { from: key(item['from']), to: key(item['to']) };
    }),
  };
}

function jurisdictionState(key: string): string {
  return (key.split(/[:_-]/)[0] ?? '').trim().toUpperCase();
}

function usesRegistration(key: string, value: string, state: string, account: string | undefined): boolean {
  return jurisdictionState(key) === state && value === account;
}

function registrationStillUsed(profile: EntityProfile, state: string, account: string): boolean {
  // Another remaining entry may legitimately use the same account in this state.
  return Object.entries(profile.stateTaxIds).some(([k, v]) => usesRegistration(k, v, state, account));
}

function obsoleteRegistration(profile: EntityProfile, changes: ReadonlyMap<string, string>, stateName: string, account: string | undefined): boolean {
  const state = stateName.trim().toUpperCase();
  return [...changes].some(([oldKey, oldValue]) =>
    usesRegistration(oldKey, oldValue, state, account) && !registrationStillUsed(profile, state, oldValue));
}

/** Snapshot the original values before applying the editor's changes. */
export function changedTaxIds(existing: Record<string, string>, changes: TaxIdChanges, incoming: unknown): Map<string, string> {
  const changed = new Map<string, string>();
  for (const k of [...changes.removed, ...changes.moved.map((m) => m.from)]) {
    if (Object.hasOwn(existing, k)) changed.set(k, existing[k] as string);
  }
  for (const k of changes.removed) {
    if (record(incoming) && Object.hasOwn(incoming, k)) {
      // Removing and re-adding the same jurisdiction in one edit is an update.
      changed.delete(k);
    }
  }
  return changed;
}

function suppliedValue(incoming: unknown, key: string, fallback: unknown): unknown {
  return record(incoming) && Object.hasOwn(incoming, key) ? incoming[key] : fallback;
}

function moveMaskedTaxId(
  merged: Record<string, string>,
  existing: Record<string, string>,
  move: TaxIdChanges['moved'][number],
  supplied: Record<string, unknown>,
): void {
  const value = suppliedValue(supplied, move.to, undefined);
  if (typeof value !== 'string' || !isMaskedAccountPlaceholder(value)) return;
  if (!Object.hasOwn(existing, move.from)) fail('INVALID_INPUT', 'Re-enter the tax ID for the selected state or parish.');
  merged[move.to] = existing[move.from] as string;
}

/** Applies removals and moves while preserving masked tax IDs. */
export function applyTaxIdEdits(
  merged: Record<string, string>,
  existing: Record<string, string>,
  changes: TaxIdChanges,
  incoming: unknown,
): Record<string, string> {
  const supplied = record(incoming) ? incoming : {};
  const obsolete = [...changes.removed, ...changes.moved.map((m) => m.from)].filter((k) => !Object.hasOwn(supplied, k));
  for (const k of obsolete) Reflect.deleteProperty(merged, k);
  for (const move of changes.moved) moveMaskedTaxId(merged, existing, move, supplied);
  return merged;
}

/** Lists states and Louisiana parishes available in the tax ID editor. */
export function taxIdJurisdictions() {
  return {
    states: listStateRates().map((r) => ({ key: r.state, name: r.name })),
    parishes: listLouisianaParishes().map((r) => ({ key: 'LA:' + r.slug, name: r.name, slug: r.slug })),
  };
}

/** Removes profile registrations whose tax IDs were removed or moved. */
export function removeObsoleteRegistrations(profile: EntityProfile, changed: ReadonlyMap<string, string>): void {
  if (changed.size === 0 || profile.stateRegistrations === undefined) return;
  profile.stateRegistrations = profile.stateRegistrations.filter((r) =>
    r.accountType === 'payroll' || !obsoleteRegistration(profile, changed, r.state, r.accountNumber));
}

/** Removes stored registrations that are no longer associated with a tax ID. */
export function removeObsoleteStoreRegistrations(store: ClientStore, profile: EntityProfile, changed: ReadonlyMap<string, string>): void {
  if (changed.size === 0) return;
  const old = new Set(registrationsFromProfile({
    ...profile,
    stateTaxIds: Object.fromEntries(changed),
  }).map((r) => r.state + ':' + (r.parish ?? '')));
  const current = new Map(registrationsFromProfile(profile).map((r) => [r.state + ':' + (r.parish ?? ''), r]));
  store.registrations = store.registrations.filter((r) => {
    const k = r.state + ':' + (r.parish ?? '');
    return !old.has(k) || current.has(k);
  });
}

/** Separates editor instructions from the profile fields to be saved. */
export function withoutTaxIdChanges(body: UiRequestBody): UiRequestBody {
  if (!Object.hasOwn(body, 'taxIdChanges')) return body;
  const out = { ...body };
  delete out['taxIdChanges'];
  return out;
}
