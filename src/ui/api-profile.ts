/** Company profile load/save handlers for sst ui. */
import { isMaskedEinPlaceholder } from '../profile/mask.ts';
import { loadEntityProfileIfPresent, saveEntityProfile } from '../profile/io.ts';
import { maskProfileForUi, applyProfileToStore } from '../profile/prefill.ts';
import { emptyEntityProfile, parseEntityProfile } from '../profile/schema.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import type { UiRequestBody } from './http.ts';
import { ensureUiStore } from './workspace.ts';

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function mergeEin(incoming: string, existing: string): string {
  if (incoming.trim().length === 0) return existing;
  if (isMaskedEinPlaceholder(incoming)) return existing;
  return incoming;
}

/** GET payload: masked profile plus store identity. */
export function readProfilePayload(dir: string): unknown {
  const ctx = ensureUiStore(dir);
  const profile = loadEntityProfileIfPresent(dir) ?? ctx.profile;
  return {
    profile: maskProfileForUi(profile),
    clientId: ctx.store.clientId,
    clientName: ctx.store.clientName,
    taxYear: ctx.store.taxYear,
    registrations: ctx.store.registrations,
  };
}

function nextProfile(dir: string, body: UiRequestBody) {
  const current = loadEntityProfileIfPresent(dir)
    ?? emptyEntityProfile({ companyId: asString(body['companyId'], 'COMPANY'), legalName: asString(body['legalName'], '') });
  const merged = {
    ...current,
    ...body,
    schemaVersion: 'sovereign.entity-profile.v1',
    ein: mergeEin(asString(body['ein'], ''), current.ein),
  };
  return parseEntityProfile(merged);
}

/** Saves entity-profile.json and prefills the client store. */
export function writeProfilePayload(dir: string, body: UiRequestBody): unknown {
  const ctx = ensureUiStore(dir);
  const profile = nextProfile(dir, body);
  saveEntityProfile(dir, profile);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  applyProfileToStore(store, profile);
  saveClientStore(ctx.storeDir, store);
  return readProfilePayload(dir);
}
