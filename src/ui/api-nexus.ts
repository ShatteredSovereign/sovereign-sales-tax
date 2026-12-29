/** 50-state + Louisiana parish nexus tracker payload. */
import { evaluateNexus } from '../nexus/evaluate.ts';
import { nexusSalesFromStore } from '../nexus/sales.ts';
import { listLouisianaParishes, listStateRates } from '../rates/lookup.ts';
import { loadEntityProfileIfPresent } from '../profile/io.ts';
import { maskAccountNumber } from '../profile/mask.ts';
import { nexusTaxIds } from './nexus-tax-ids.ts';
import { ensureUiStore } from './workspace.ts';

function maskedTaxId(raw: string): string {
  const compact = raw.replaceAll(/[^A-Za-z0-9]/g, '');
  if (raw.trim().length === 0) return '';
  // Very short identifiers would otherwise be fully revealed.
  return compact.length <= 4 ? '****' : maskAccountNumber(raw);
}

/** Builds the nexus tracker view model. Empty stores return SAFE rows, never HTTP 400. */
export function nexusPayload(dir: string, asOf: string): unknown {
  const ctx = ensureUiStore(dir);
  const profile = loadEntityProfileIfPresent(dir) ?? loadEntityProfileIfPresent(ctx.storeDir) ?? ctx.profile;
  const sales = nexusSalesFromStore(ctx.store.sales);
  const evaluations = evaluateNexus(sales, asOf, 'rolling-12');
  const byState = new Map(evaluations.map((row) => [row.state, row]));
  const ids = nexusTaxIds(profile, ctx.store.registrations);
  const states = listStateRates().map((row) => ({
    state: row.state,
    name: row.name,
    taxId: maskedTaxId(ids.state(row.state)),
    status: byState.get(row.state)?.status ?? 'SAFE',
    salesCents: byState.get(row.state)?.salesCents ?? 0,
  }));
  const parishes = listLouisianaParishes().map((row) => ({
    slug: row.slug,
    name: row.name,
    taxId: maskedTaxId(ids.parish(row.slug)),
  }));
  return {
    asOf,
    homeState: profile.state,
    salesCount: sales.length,
    empty: sales.length === 0,
    states,
    parishes,
    evaluations,
  };
}
