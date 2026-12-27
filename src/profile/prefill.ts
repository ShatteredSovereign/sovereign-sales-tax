/** Prefill sales-tax workspace fields from a shared entity profile. */
import type { ClientRegistration, ClientStore } from '../store/types.ts';
import { maskEin } from './mask.ts';
import type { EntityProfile, MaskedEntityProfile } from './types.ts';

function parishFromKey(key: string): string | undefined {
  const trimmed = key.trim();
  const split = trimmed.includes(':') ? trimmed.split(':') : trimmed.split('-');
  if (split.length < 2) return undefined;
  const parish = split.slice(1).join('-').trim().toLowerCase();
  return parish.length === 0 ? undefined : parish;
}

function stateFromKey(key: string): string {
  const trimmed = key.trim();
  const head = trimmed.includes(':') ? trimmed.split(':')[0] : trimmed.split('-')[0];
  return (head ?? trimmed).trim().toUpperCase();
}

/** Converts stateTaxIds into client registrations. */
export function registrationsFromProfile(profile: EntityProfile): ClientRegistration[] {
  return Object.entries(profile.stateTaxIds).map(([key, accountNumber]) => {
    const parish = parishFromKey(key);
    return parish === undefined
      ? { state: stateFromKey(key), accountNumber }
      : { state: stateFromKey(key), accountNumber, parish };
  });
}

/** Applies profile legal name, state, and tax IDs onto a client store. */
export function applyProfileToStore(store: ClientStore, profile: EntityProfile): ClientStore {
  if (profile.legalName.trim().length > 0) store.clientName = profile.legalName;
  store['entityState'] = profile.state;
  store['einMasked'] = maskEin(profile.ein);
  store.registrations = mergeRegistrations(store.registrations, registrationsFromProfile(profile));
  return store;
}

function mergeRegistrations(
  existing: readonly ClientRegistration[],
  incoming: readonly ClientRegistration[],
): ClientRegistration[] {
  const keyOf = (row: ClientRegistration): string => `${row.state}:${row.parish ?? ''}`;
  const map = new Map(existing.map((row) => [keyOf(row), row]));
  for (const row of incoming) map.set(keyOf(row), { ...map.get(keyOf(row)), ...row });
  return [...map.values()];
}

/** Returns a UI-safe profile with a masked EIN. */
export function maskProfileForUi(profile: EntityProfile): MaskedEntityProfile {
  return {
    ...profile,
    ein: maskEin(profile.ein),
    einMasked: maskEin(profile.ein),
    einPresent: profile.ein.trim().length > 0,
  };
}
