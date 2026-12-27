/** SHA-256 client-binder archive export. */
import { sha256Canonical } from '../core/canonical.ts';
import { maskEin } from '../profile/mask.ts';
import { maskRegistrations } from '../profile/prefill.ts';
import { PACKAGE_NAME, PACKAGE_VERSION } from '../version.ts';
import { writeJsonAtomic } from './atomic.ts';
import { loadClientStore } from './vault.ts';
import type { ClientStore } from './types.ts';

/** SHA-256 sealed client binder. */
export interface ClientArchive {
  readonly schema: 'sovereign.sales-tax.client-archive.v1';
  readonly package: string;
  readonly packageVersion: string;
  readonly clientId: string;
  readonly taxYear: number;
  readonly exportedAt: string;
  readonly payload: ClientStore;
  readonly sha256: string;
}

function maskedArchiveStore(store: ClientStore): ClientStore {
  const payload: ClientStore = { ...store, registrations: maskRegistrations(store.registrations) };
  const einMasked = payload['einMasked'];
  if (typeof einMasked === 'string') payload['einMasked'] = maskEin(einMasked);
  return payload;
}

/** Builds a sealed client archive. exportedAt is caller-supplied for determinism. */
export function buildClientArchive(store: ClientStore, exportedAt: string): ClientArchive {
  const unsigned = {
    schema: 'sovereign.sales-tax.client-archive.v1' as const,
    package: PACKAGE_NAME,
    packageVersion: PACKAGE_VERSION,
    clientId: store.clientId,
    taxYear: store.taxYear,
    exportedAt,
    payload: maskedArchiveStore(store),
  };
  return { ...unsigned, sha256: sha256Canonical(unsigned) };
}

/** Loads a client file and writes a sealed archive. */
export function exportClientArchive(input: {
  readonly dir: string;
  readonly clientId: string;
  readonly outPath: string;
  readonly exportedAt: string;
}): ClientArchive {
  const store = loadClientStore(input.dir, input.clientId);
  const archive = buildClientArchive(store, input.exportedAt);
  writeJsonAtomic(input.outPath, archive);
  return archive;
}

/** Recomputes the archive seal and returns whether it matches. */
export function verifyClientArchive(archive: ClientArchive): boolean {
  const { sha256, ...unsigned } = archive;
  return sha256Canonical(unsigned) === sha256;
}
