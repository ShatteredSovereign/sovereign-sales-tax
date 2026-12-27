/** Merge buyer sales/purchases files using CLI flags and profile geography defaults. */
import { loadEntityProfileIfPresent } from '../profile/io.ts';
import { withDefaultDomicile } from '../rates/domicile.ts';
import { mergeIntakeDefaults, type IntakeDefaults } from '../store/intake-defaults.ts';
import { canonicalizeSales, readPurchasesFile, readSalesFile } from '../store/intake.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import { optionalFlag } from './parse.ts';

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

/** Appends sales and optional purchases files onto the client store. */
export function mergeCliIntake(
  dir: string,
  clientId: string,
  flags: ReadonlyMap<string, string | true>,
  includePurchases: boolean,
): void {
  const salesPath = optionalFlag(flags, 'sales');
  const purchasesPath = includePurchases ? optionalFlag(flags, 'purchases') : undefined;
  if (!salesPath && !purchasesPath) return;
  const store = loadClientStore(dir, clientId);
  const defaults = cliIntakeDefaults(flags, dir);
  if (salesPath) {
    store.sales = [...canonicalizeSales(store.sales), ...readSalesFile(salesPath, defaults)].map((row) => withDefaultDomicile(row));
  }
  if (purchasesPath) {
    store.purchases = [...store.purchases, ...readPurchasesFile(purchasesPath, defaults)].map((row) => withDefaultDomicile(row));
  }
  saveClientStore(dir, store);
}
