/** Merge buyer sales/purchases files using CLI flags and profile geography defaults. */
import { loadEntityProfileIfPresent } from '../profile/io.ts';
import { withDefaultDomicile } from '../rates/domicile.ts';
import { sha256Text } from '../core/canonical.ts';
import { readRegularFileUtf8 } from '../store/atomic.ts';
import {
  fingerprintList,
  mergePurchasesIdempotent,
  mergeSalesIdempotent,
} from '../store/idempotent.ts';
import { mergeIntakeDefaults, type IntakeDefaults } from '../store/intake-defaults.ts';
import { canonicalizeSales, readPurchasesFile, readSalesFile } from '../store/intake.ts';
import type { ClientStore } from '../store/types.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import { optionalFlag } from './parse.ts';

/** Duplicate-skip counts from the latest CLI intake merge. */
export interface CliIntakeMergeResult {
  readonly skippedSales: number;
  readonly skippedPurchases: number;
  readonly importedSales: number;
  readonly importedPurchases: number;
}

const EMPTY_MERGE: CliIntakeMergeResult = {
  skippedSales: 0, skippedPurchases: 0, importedSales: 0, importedPurchases: 0,
};

function flagDefaults(flags: ReadonlyMap<string, string | true>): IntakeDefaults {
  const state = optionalFlag(flags, 'state');
  const parish = optionalFlag(flags, 'parish');
  const domicile = optionalFlag(flags, 'domicile');
  return {
    ...(state === undefined ? {} : { state }),
    ...(parish === undefined ? {} : { parish }),
    ...(domicile === undefined ? {} : { domicile }),
  };
}

/** Resolves CSV geography defaults from CLI flags, then the client profile. */
export function cliIntakeDefaults(
  flags: ReadonlyMap<string, string | true>,
  dir: string,
): IntakeDefaults {
  return mergeIntakeDefaults(flagDefaults(flags), loadEntityProfileIfPresent(dir));
}

/** Canonicalizes stored sales and fills default Louisiana domiciles. */
export function canonicalizeCliStoreSales(dir: string, clientId: string): void {
  const store = loadClientStore(dir, clientId);
  store.sales = canonicalizeSales(store.sales).map((row) => withDefaultDomicile(row));
  saveClientStore(dir, store);
}

function rememberFingerprint(store: ClientStore, key: string, fingerprint: string): void {
  const prior = fingerprintList(store[key]);
  if (!prior.includes(fingerprint)) store[key] = [...prior, fingerprint];
}

function alreadyImported(store: ClientStore, key: string, fingerprint: string): boolean {
  return fingerprintList(store[key]).includes(fingerprint);
}

function mergeSalesFile(store: ClientStore, path: string, defaults: IntakeDefaults): { skipped: number; imported: number } {
  const fingerprint = sha256Text(readRegularFileUtf8(path));
  const incoming = readSalesFile(path, defaults).map((row) => withDefaultDomicile(row));
  if (alreadyImported(store, 'salesImportFingerprints', fingerprint)) {
    return { skipped: incoming.length, imported: 0 };
  }
  const existing = canonicalizeSales(store.sales).map((row) => withDefaultDomicile(row));
  const merged = mergeSalesIdempotent(existing, incoming);
  store.sales = merged.rows;
  rememberFingerprint(store, 'salesImportFingerprints', fingerprint);
  return { skipped: merged.counts.skipped, imported: merged.counts.imported };
}

function mergePurchasesFile(store: ClientStore, path: string, defaults: IntakeDefaults): { skipped: number; imported: number } {
  const fingerprint = sha256Text(readRegularFileUtf8(path));
  const incoming = readPurchasesFile(path, defaults).map((row) => withDefaultDomicile(row));
  if (alreadyImported(store, 'purchasesImportFingerprints', fingerprint)) {
    return { skipped: incoming.length, imported: 0 };
  }
  const existing = store.purchases.map((row) => withDefaultDomicile(row));
  const merged = mergePurchasesIdempotent(existing, incoming);
  store.purchases = merged.rows;
  rememberFingerprint(store, 'purchasesImportFingerprints', fingerprint);
  return { skipped: merged.counts.skipped, imported: merged.counts.imported };
}

/** Appends sales and optional purchases files onto the client store without duplicating rows. */
export function mergeCliIntake(
  dir: string,
  clientId: string,
  flags: ReadonlyMap<string, string | true>,
  includePurchases: boolean,
): CliIntakeMergeResult {
  const salesPath = optionalFlag(flags, 'sales');
  const purchasesPath = includePurchases ? optionalFlag(flags, 'purchases') : undefined;
  if (!salesPath && !purchasesPath) return EMPTY_MERGE;
  const store = loadClientStore(dir, clientId);
  const defaults = cliIntakeDefaults(flags, dir);
  const sales = salesPath === undefined ? { skipped: 0, imported: 0 } : mergeSalesFile(store, salesPath, defaults);
  const purchases = purchasesPath === undefined
    ? { skipped: 0, imported: 0 }
    : mergePurchasesFile(store, purchasesPath, defaults);
  saveClientStore(dir, store);
  return {
    skippedSales: sales.skipped,
    skippedPurchases: purchases.skipped,
    importedSales: sales.imported,
    importedPurchases: purchases.imported,
  };
}
