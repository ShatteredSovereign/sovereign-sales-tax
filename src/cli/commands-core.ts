/** init, rate, and calc CLI commands. */
import { computeLineTaxCents } from '../rates/compute.ts';
import { resolveRate } from '../rates/lookup.ts';
import { formatCents } from '../core/money.ts';
import { loadEntityProfileIfPresent } from '../profile/io.ts';
import { applyProfileToStore } from '../profile/prefill.ts';
import { defaultStoreDir, initClientStore, saveClientStore } from '../store/vault.ts';
import { CliUsageError, emit, optionalFlag, parseIntFlag, requireFlag, type CliIo } from './parse.ts';

function storeDir(flags: ReadonlyMap<string, string | true>): string {
  return optionalFlag(flags, 'dir') ?? defaultStoreDir(process.cwd());
}

function profileClientId(profile: { companyId?: string; clientId?: string } | null): string | undefined {
  if (profile === null) return undefined;
  if (profile.companyId !== undefined && profile.companyId.length > 0) return profile.companyId;
  if (profile.clientId !== undefined && profile.clientId.length > 0) return profile.clientId;
  return undefined;
}

function initIdentity(flags: ReadonlyMap<string, string | true>, dir: string): { clientId: string; clientName: string } {
  const profile = loadEntityProfileIfPresent(dir);
  const clientId = optionalFlag(flags, 'client-id') ?? profileClientId(profile);
  if (clientId === undefined || clientId.length === 0) throw new CliUsageError('Missing required flag --client-id.');
  const clientName = optionalFlag(flags, 'name') ?? profile?.legalName ?? clientId;
  return { clientId, clientName };
}

/** sst init */
export function cmdInit(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const engagementId = optionalFlag(flags, 'engagement-id');
  const dir = storeDir(flags);
  const identity = initIdentity(flags, dir);
  const store = initClientStore(dir, {
    clientId: identity.clientId,
    clientName: identity.clientName,
    taxYear: parseIntFlag(requireFlag(flags, 'year'), '--year'),
    ...(engagementId === undefined ? {} : { engagementId }),
  });
  const profile = loadEntityProfileIfPresent(dir);
  if (profile !== null) {
    applyProfileToStore(store, profile);
    saveClientStore(dir, store);
  }
  emit(io, flags.get('json') === true, { initialized: true, clientId: store.clientId, taxYear: store.taxYear }, `Initialized ${store.clientId} for ${String(store.taxYear)}.`);
  return 0;
}

/** sst rate */
export function cmdRate(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const parish = optionalFlag(flags, 'parish');
  const domicile = optionalFlag(flags, 'domicile');
  const rate = resolveRate({
    state: requireFlag(flags, 'state'),
    date: optionalFlag(flags, 'date') ?? '2026-12-26',
    ...(parish === undefined ? {} : { parish }),
    ...(domicile === undefined ? {} : { domicileCode: domicile }),
  });
  emit(
    io,
    flags.get('json') === true,
    rate,
    `${rate.state} combined ${String(rate.combinedRatePpm)} ppm (state ${String(rate.stateRatePpm)} + local ${String(rate.localRatePpm)})`,
  );
  return 0;
}

/** sst calc */
export function cmdCalc(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const parish = optionalFlag(flags, 'parish');
  const domicile = optionalFlag(flags, 'domicile');
  const result = computeLineTaxCents({
    amountCents: parseIntFlag(requireFlag(flags, 'amount-cents'), '--amount-cents'),
    state: requireFlag(flags, 'state'),
    date: optionalFlag(flags, 'date') ?? '2026-12-26',
    ...(parish === undefined ? {} : { parish }),
    ...(domicile === undefined ? {} : { domicileCode: domicile }),
  });
  emit(
    io,
    flags.get('json') === true,
    result,
    `Tax ${formatCents(result.totalTaxCents)} on ${formatCents(result.amountCents)}`,
  );
  return 0;
}

export { storeDir };
