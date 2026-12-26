/** Client-file persistence keyed by clientId. */
import { join } from 'node:path';
import { fail } from '../core/errors.ts';
import { ensureSafeDir, readJsonOrNull, resolveContainedPath, writeJsonAtomic } from './atomic.ts';
import { emptyClientStore, parseClientStore } from './schema.ts';
import type { ClientStore } from './types.ts';

const CLIENT_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** Validates a clientId token. */
export function assertClientId(clientId: string): string {
  if (!CLIENT_ID.test(clientId)) fail('INVALID_INPUT', 'clientId must be 1-64 chars of [A-Za-z0-9._-].');
  return clientId;
}

/** Returns the JSON path for a client file. */
export function clientStorePath(dir: string, clientId: string): string {
  const root = ensureSafeDir(dir);
  return resolveContainedPath(root, `${assertClientId(clientId)}.json`);
}

/** Loads a client store or fails if missing. */
export function loadClientStore(dir: string, clientId: string): ClientStore {
  const raw = readJsonOrNull(clientStorePath(dir, clientId));
  if (raw === null) fail('NOT_FOUND', `No client file for ${clientId}.`);
  const store = parseClientStore(raw);
  if (store.clientId !== clientId) fail('INVALID_INPUT', 'clientId does not match the store file.');
  return store;
}

/** Writes a client store atomically. */
export function saveClientStore(dir: string, store: ClientStore): void {
  writeJsonAtomic(clientStorePath(dir, store.clientId), store);
}

/** Initializes a client file if it does not already exist. */
export function initClientStore(dir: string, input: {
  readonly clientId: string;
  readonly clientName: string;
  readonly taxYear: number;
  readonly engagementId?: string;
}): ClientStore {
  ensureSafeDir(dir);
  const path = clientStorePath(dir, input.clientId);
  const existing = readJsonOrNull(path);
  if (existing !== null) return parseClientStore(existing);
  const store = emptyClientStore(input);
  saveClientStore(dir, store);
  return store;
}

/** Default data directory under a workspace. */
export function defaultStoreDir(workspace: string): string {
  return join(workspace, 'sales-tax');
}
