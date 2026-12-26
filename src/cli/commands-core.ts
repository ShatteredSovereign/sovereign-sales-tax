/** init, rate, and calc CLI commands. */
import { computeLineTaxCents } from '../rates/compute.ts';
import { resolveRate } from '../rates/lookup.ts';
import { formatCents } from '../core/money.ts';
import { defaultStoreDir, initClientStore } from '../store/vault.ts';
import { emit, parseIntFlag, type CliIo } from './io.ts';
import { optionalFlag, requireFlag } from './parse.ts';

function storeDir(flags: ReadonlyMap<string, string | true>): string {
  return optionalFlag(flags, 'dir') ?? defaultStoreDir(process.cwd());
}

/** sst init */
export function cmdInit(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const engagementId = optionalFlag(flags, 'engagement-id');
  const store = initClientStore(storeDir(flags), {
    clientId: requireFlag(flags, 'client-id'),
    clientName: optionalFlag(flags, 'name') ?? requireFlag(flags, 'client-id'),
    taxYear: parseIntFlag(requireFlag(flags, 'year'), '--year'),
    ...(engagementId === undefined ? {} : { engagementId }),
  });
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
