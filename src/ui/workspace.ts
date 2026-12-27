/** Resolve the sales-tax store directory and active client for sst ui. */
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadEntityProfileIfPresent } from '../profile/io.ts';
import { applyProfileToStore } from '../profile/prefill.ts';
import { emptyEntityProfile } from '../profile/schema.ts';
import { isSalesTaxWorkspaceJson, peekJsonObject } from '../store/peek-json.ts';
import { defaultStoreDir } from '../store/vault.ts';
import { initClientStore, loadClientStore, saveClientStore } from '../store/vault.ts';
import type { ClientStore } from '../store/types.ts';
import type { EntityProfile } from '../profile/types.ts';

const CLIENT_FILE = /^[A-Za-z0-9._-]{1,64}\.json$/;

/** Picks the client JSON directory: --dir/sales-tax when present, otherwise --dir. */
export function resolveUiStoreDir(dir: string): string {
  const abs = resolve(dir);
  const nested = defaultStoreDir(abs);
  return existsSync(nested) ? nested : abs;
}

function isSalesTaxClientFile(path: string): boolean {
  return isSalesTaxWorkspaceJson(peekJsonObject(path));
}

function clientIdsIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => CLIENT_FILE.test(name) && isSalesTaxClientFile(join(dir, name)))
    .sort()
    .map((name) => name.slice(0, -5));
}

function yearNow(): number {
  return new Date().getUTCFullYear();
}

function profileOrEmpty(dir: string, storeDir: string): EntityProfile | null {
  return loadEntityProfileIfPresent(dir) ?? loadEntityProfileIfPresent(storeDir);
}

/** Ensures a client store exists, prefilling from entity-profile.json when present. */
export function ensureUiStore(dir: string): { readonly storeDir: string; readonly store: ClientStore; readonly profile: EntityProfile } {
  const storeDir = resolveUiStoreDir(dir);
  const loaded = profileOrEmpty(dir, storeDir);
  const profile = loaded ?? emptyEntityProfile({ companyId: 'COMPANY', legalName: 'Company' });
  const ids = clientIdsIn(storeDir);
  const clientId = ids[0] ?? profile.companyId ?? profile.clientId ?? 'COMPANY';
  const store = initClientStore(storeDir, {
    clientId,
    clientName: profile.legalName || clientId,
    taxYear: yearNow(),
  });
  if (loaded !== null) {
    applyProfileToStore(store, loaded);
    saveClientStore(storeDir, store);
  }
  return { storeDir, store: loadClientStore(storeDir, store.clientId), profile };
}
