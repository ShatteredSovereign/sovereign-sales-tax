/** Idempotent year-over-year client rollover. Prior-year filed returns stay immutable. */
import { fail } from '../core/errors.ts';
import { certificateCarryForward } from '../certificates/evaluate.ts';
import { loadClientStore, saveClientStore } from './vault.ts';
import type { ClientStore } from './types.ts';

function alreadyRolled(store: ClientStore, toYear: number): boolean {
  const marker = store.rollover;
  if (typeof marker !== 'object' || marker === null) return false;
  return (marker as { toYear?: unknown }).toYear === toYear;
}

function nextYearStore(prior: ClientStore, toYear: number): ClientStore {
  const nextStart = `${String(toYear)}-01-01`;
  const next: ClientStore = {
    ...prior,
    schemaVersion: 1,
    taxYear: toYear,
    sales: [],
    purchases: [],
    returns: {},
    certificates: prior.certificates.filter((cert) => certificateCarryForward(cert, nextStart)),
    registrations: prior.registrations.map((row) => ({ ...row })),
    nexusHistory: [...prior.nexusHistory, { fromYear: prior.taxYear, rolledAtYear: toYear }],
    rollover: { fromYear: prior.taxYear, toYear, idempotent: true },
  };
  return next;
}

/**
 * Rolls a client file into the next tax year.
 * Re-running with the same years is a no-op that returns the existing next-year file.
 */
export function rolloverClientYear(input: {
  readonly dir: string;
  readonly clientId: string;
  readonly fromYear: number;
  readonly toYear: number;
}): { readonly store: ClientStore; readonly created: boolean } {
  if (input.toYear !== input.fromYear + 1) fail('INVALID_INPUT', 'toYear must be fromYear + 1.');
  const prior = loadPriorStore(input.dir, input.clientId, input.fromYear);
  const nextId = `${input.clientId}-${String(input.toYear)}`;
  const existing = tryLoad(input.dir, nextId);
  if (existing && (alreadyRolled(existing, input.toYear) || existing.taxYear === input.toYear)) {
    return { store: existing, created: false };
  }
  const next = nextYearStore(prior, input.toYear);
  next.clientId = nextId;
  saveClientStore(input.dir, next);
  return { store: next, created: true };
}

function tryLoad(dir: string, clientId: string): ClientStore | null {
  try {
    return loadClientStore(dir, clientId);
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'NOT_FOUND') return null;
    throw err;
  }
}

function loadPriorStore(dir: string, clientId: string, fromYear: number): ClientStore {
  const yearly = tryLoad(dir, `${clientId}-${String(fromYear)}`);
  const prior = yearly ?? loadClientStore(dir, clientId);
  if (prior.taxYear !== fromYear) fail('INVALID_INPUT', 'Prior client file taxYear mismatch.');
  return prior;
}
