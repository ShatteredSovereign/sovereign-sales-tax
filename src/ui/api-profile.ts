/** Company profile load/save handlers for sst ui. */
import { readFiscalYear } from '../profile/books.ts';
import { formatProfileAddress } from '../profile/address-format.ts';
import { isMaskedAccountPlaceholder, isMaskedEinPlaceholder } from '../profile/mask.ts';
import { loadEntityProfileIfPresent, loadRawEntityProfileIfPresent, saveEntityProfile } from '../profile/io.ts';
import { maskProfileForUi, maskRegistrations, applyProfileToStore } from '../profile/prefill.ts';
import { isRecord } from '../profile/safe.ts';
import { emptyEntityProfile, parseEntityProfile } from '../profile/schema.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import type { UiRequestBody } from './http.ts';
import { ensureUiStore } from './workspace.ts';
import { applyTaxIdEdits, changedTaxIds, readTaxIdChanges, removeObsoleteRegistrations, removeObsoleteStoreRegistrations, withoutTaxIdChanges, taxIdJurisdictions } from './tax-id-edits.ts';

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function mergeEin(incoming: string, existing: string): string {
  if (incoming.trim().length === 0) return existing;
  if (isMaskedEinPlaceholder(incoming)) return existing;
  return incoming;
}

function reservedKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function copySafeIds(source: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, value] of Object.entries(source)) {
    if (!reservedKey(key)) out[key] = value;
  }
  return out;
}

function applyIncomingId(
  out: Record<string, string>,
  existing: Record<string, string>,
  key: string,
  value: unknown,
): void {
  if (typeof value !== 'string' || reservedKey(key)) return;
  out[key] = isMaskedAccountPlaceholder(value) ? (existing[key] ?? value) : value;
}

function mergeIdMap(incoming: unknown, existing: Record<string, string>): Record<string, string> {
  if (typeof incoming !== 'object' || incoming === null || Array.isArray(incoming)) return existing;
  const out = copySafeIds(existing);
  for (const [key, value] of Object.entries(incoming as Record<string, unknown>)) {
    applyIncomingId(out, existing, key, value);
  }
  return out;
}

/** GET payload: masked profile plus store identity. */
export function readProfilePayload(dir: string): unknown {
  const ctx = ensureUiStore(dir);
  const profile = loadEntityProfileIfPresent(dir) ?? loadEntityProfileIfPresent(ctx.storeDir) ?? ctx.profile;
  return {
    profile: maskProfileForUi(profile),
    clientId: ctx.store.clientId,
    clientName: ctx.store.clientName,
    taxYear: ctx.store.taxYear,
    registrations: maskRegistrations(ctx.store.registrations),
    taxIdJurisdictions: taxIdJurisdictions(),
  };
}

function rawString(raw: Record<string, unknown> | null, key: string): string | undefined {
  if (raw === null) return undefined;
  const value = raw[key];
  return typeof value === 'string' ? value : undefined;
}

function rawTaxIdsEin(raw: Record<string, unknown> | null): string | undefined {
  if (raw === null || !isRecord(raw['taxIds'])) return undefined;
  const ein = raw['taxIds']['ein'];
  return typeof ein === 'string' ? ein : undefined;
}

function diskEin(raw: Record<string, unknown> | null, fallback: string): string {
  return rawString(raw, 'ein') ?? rawString(raw, 'tin') ?? rawTaxIdsEin(raw) ?? fallback;
}

function keepStructuredAddress(raw: Record<string, unknown> | null, posted: unknown): unknown {
  if (raw === null) return posted;
  const original = raw['address'];
  if (!isRecord(original)) return posted ?? original;
  if (typeof posted === 'string' && posted === formatProfileAddress(original)) return original;
  return posted ?? original;
}

function syncTaxIdsEin(merged: Record<string, unknown>, ein: string): void {
  const taxIds = merged['taxIds'];
  if (!isRecord(taxIds) || typeof taxIds['ein'] !== 'string' || ein.trim().length === 0) return;
  merged['taxIds'] = { ...taxIds, ein };
}

function sameEntityType(left: string, right: string): boolean {
  const schemaVersion = 'sovereign.entity-profile.v1';
  const a = parseEntityProfile({ schemaVersion, legalName: 'Type Co', entityType: left }).entityType;
  const b = parseEntityProfile({ schemaVersion, legalName: 'Type Co', entityType: right }).entityType;
  return a !== undefined && a === b;
}

function keepDiskEntityType(raw: Record<string, unknown> | null, posted: unknown): unknown {
  if (raw === null || typeof raw['entityType'] !== 'string' || typeof posted !== 'string') {
    return posted ?? raw?.['entityType'];
  }
  return sameEntityType(raw['entityType'], posted) ? raw['entityType'] : posted;
}

function rawIdMap(value: unknown, fallback: Record<string, string>): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string' && !reservedKey(key)) out[key] = item;
  }
  return out;
}

function applyAccountingEdit(merged: Record<string, unknown>, raw: Record<string, unknown> | null, body: UiRequestBody): void {
  if (typeof body['accountingBasis'] !== 'string' || body['accountingMethod'] !== undefined) return;
  merged['accountingBasis'] = body['accountingBasis'];
  if (raw === null || typeof raw['accountingMethod'] === 'string' || raw['accountingMethod'] === undefined) {
    merged['accountingMethod'] = body['accountingBasis'];
  }
}

function applyFiscalEdit(merged: Record<string, unknown>, current: string | undefined, body: UiRequestBody): void {
  const start = body['fiscalYearStart'];
  if (typeof start !== 'string' || start === current || body['fiscalYearEnd'] !== undefined) return;
  const fiscal = readFiscalYear({ fiscalYearStart: start });
  merged['fiscalYearStart'] = start;
  merged['fiscalYearEnd'] = fiscal.fiscalYearEnd;
}

function nextProfile(dir: string, request: UiRequestBody): { profile: ReturnType<typeof parseEntityProfile>; changed: Map<string, string> } {
  const body = withoutTaxIdChanges(request);
  const changes = readTaxIdChanges(request['taxIdChanges']);
  const current = loadEntityProfileIfPresent(dir)
    ?? emptyEntityProfile({ companyId: asString(body['companyId'], 'COMPANY'), legalName: asString(body['legalName'], '') });
  const raw = loadRawEntityProfileIfPresent(dir);
  const base = raw ?? { ...current };
  const ein = mergeEin(asString(body['ein'], ''), diskEin(raw, current.ein ?? ''));
  const merged: Record<string, unknown> = {
    ...base,
    ...body,
    schemaVersion: 'sovereign.entity-profile.v1',
    ein,
    entityType: keepDiskEntityType(raw, body['entityType'] ?? base['entityType']),
    address: keepStructuredAddress(raw, body['address'] ?? base['address']),
    stateTaxIds: mergeIdMap(body['stateTaxIds'], rawIdMap(base['stateTaxIds'], current.stateTaxIds)),
    payrollAccountIds: mergeIdMap(body['payrollAccountIds'], rawIdMap(base['payrollAccountIds'], current.payrollAccountIds)),
  };
  const existingIds = rawIdMap(base['stateTaxIds'], current.stateTaxIds);
  const changed = changedTaxIds(existingIds, changes, body['stateTaxIds']);
  merged['stateTaxIds'] = applyTaxIdEdits(merged['stateTaxIds'] as Record<string, string>, existingIds, changes, body['stateTaxIds']);
  applyAccountingEdit(merged, raw, body);
  applyFiscalEdit(merged, current.fiscalYearStart, body);
  syncTaxIdsEin(merged, ein);
  const profile = parseEntityProfile(merged);
  removeObsoleteRegistrations(profile, changed);
  return { profile, changed };
}

/** Saves entity-profile.json and prefills the client store. */
export function writeProfilePayload(dir: string, body: UiRequestBody): unknown {
  const ctx = ensureUiStore(dir);
  const { profile, changed } = nextProfile(dir, body);
  saveEntityProfile(dir, profile);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  applyProfileToStore(store, profile);
  removeObsoleteStoreRegistrations(store, profile, changed);
  saveClientStore(ctx.storeDir, store);
  return readProfilePayload(dir);
}
