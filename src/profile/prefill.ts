/** Prefill sales-tax workspace fields from a shared entity profile. */
import { safeUpper } from '../core/errors.ts';
import type { ClientRegistration, ClientStore } from '../store/types.ts';
import { maskAccountNumber, maskEin, maskIdMap } from './mask.ts';
import { omitRawTins, resolvedProfileEin, resolvedProfileTin } from './redact.ts';
import type { EntityProfile, EntityProfileStateRegistration, MaskedEntityProfile } from './types.ts';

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
  return safeUpper(head ?? trimmed);
}

function rowsFromMap(map: Record<string, string>): ClientRegistration[] {
  return Object.entries(map).map(([key, accountNumber]) => {
    const parish = parishFromKey(key);
    return parish === undefined
      ? { state: stateFromKey(key), accountNumber }
      : { state: stateFromKey(key), accountNumber, parish };
  });
}

function rowsFromRegs(rows: readonly EntityProfileStateRegistration[] | undefined): ClientRegistration[] {
  if (rows === undefined) return [];
  return rows
    .filter((row) => row.accountType !== 'payroll')
    .map((row) => ({ state: row.state, accountNumber: row.accountNumber }));
}

/** Converts stateTaxIds and stateRegistrations into client registrations. */
export function registrationsFromProfile(profile: EntityProfile): ClientRegistration[] {
  const fromMap = rowsFromMap(profile.stateTaxIds);
  return fromMap.length > 0 ? fromMap : rowsFromRegs(profile.stateRegistrations);
}

/** Applies profile legal name, state, and tax IDs onto a client store. */
export function applyProfileToStore(store: ClientStore, profile: EntityProfile): ClientStore {
  if (profile.legalName.trim().length > 0) store.clientName = profile.legalName;
  store['entityState'] = profile.state;
  store['einMasked'] = maskEin(resolvedProfileEin(profile));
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

function maskRegs(rows: EntityProfile['stateRegistrations']): EntityProfile['stateRegistrations'] {
  if (rows === undefined) return undefined;
  return rows.map((row) => ({ ...row, accountNumber: maskAccountNumber(row.accountNumber) }));
}

/** Returns a UI-safe profile with masked EIN/TIN and account numbers. */
export function maskProfileForUi(profile: EntityProfile): MaskedEntityProfile {
  const ein = resolvedProfileEin(profile);
  const tin = resolvedProfileTin(profile);
  const masked: MaskedEntityProfile = {
    ...omitRawTins(profile),
    ein: maskEin(ein),
    einMasked: maskEin(ein),
    einPresent: ein.trim().length > 0,
    stateTaxIds: maskIdMap(profile.stateTaxIds),
    payrollAccountIds: maskIdMap(profile.payrollAccountIds),
  };
  if (tin !== undefined) masked.tin = maskEin(tin);
  const regs = maskRegs(profile.stateRegistrations);
  if (regs !== undefined) masked.stateRegistrations = regs;
  return masked;
}

/** Masks registration account numbers on a client-store view. */
export function maskRegistrations(rows: readonly ClientRegistration[]): ClientRegistration[] {
  return rows.map((row) => (
    row.accountNumber === undefined ? row : { ...row, accountNumber: maskAccountNumber(row.accountNumber) }
  ));
}
