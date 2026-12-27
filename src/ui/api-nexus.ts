/** 50-state + Louisiana parish nexus tracker payload. */
import { evaluateNexus } from '../nexus/evaluate.ts';
import { listLouisianaParishes, listStateRates } from '../rates/lookup.ts';
import { loadEntityProfileIfPresent } from '../profile/io.ts';
import { maskAccountNumber } from '../profile/mask.ts';
import { ensureUiStore } from './workspace.ts';

function parishTaxId(ids: Record<string, string>, slug: string): string {
  return ids[`LA:${slug}`] ?? ids[`LA-${slug}`] ?? ids[slug] ?? '';
}

function maskedTaxId(raw: string): string {
  return raw.trim().length === 0 ? '' : maskAccountNumber(raw);
}

/** Builds the nexus tracker view model. */
export function nexusPayload(dir: string, asOf: string): unknown {
  const ctx = ensureUiStore(dir);
  const profile = loadEntityProfileIfPresent(dir) ?? ctx.profile;
  const sales = ctx.store.sales.map((row) => ({
    date: row.date,
    destinationState: row.destinationState,
    amountCents: row.amountCents,
    ...(row.isMarketplaceFacilitator === true ? { isMarketplaceFacilitator: true } : {}),
    ...(row.isExemptResale === true ? { isExemptResale: true } : {}),
  }));
  const evaluations = evaluateNexus(sales, asOf, 'rolling-12');
  const byState = new Map(evaluations.map((row) => [row.state, row]));
  const states = listStateRates().map((row) => ({
    state: row.state,
    name: row.name,
    taxId: maskedTaxId(profile.stateTaxIds[row.state] ?? ''),
    status: byState.get(row.state)?.status ?? 'SAFE',
    salesCents: byState.get(row.state)?.salesCents ?? 0,
  }));
  const parishes = listLouisianaParishes().map((row) => ({
    slug: row.slug,
    name: row.name,
    taxId: maskedTaxId(parishTaxId(profile.stateTaxIds, row.slug)),
  }));
  return { asOf, homeState: profile.state, states, parishes };
}
