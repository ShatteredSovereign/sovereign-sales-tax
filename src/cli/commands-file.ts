/** nexus, cert-add, return-prep, export-gl, rollover, archive CLI commands. */
import { exportGlRemittance } from '../bridge/index.ts';
import { evaluateNexus } from '../nexus/index.ts';
import { nexusSalesFromStore } from '../nexus/sales.ts';
import {
  periodBounds,
  prepareReturn,
  toParishEfileWorksheet,
  worksheetToCsv,
  worksheetToMarkdown,
} from '../returns/index.ts';
import { exportClientArchive, loadClientStore, rolloverClientYear, saveClientStore } from '../store/index.ts';
import type { FilingFrequency } from '../store/types.ts';
import { storeDir } from './commands-core.ts';
import { canonicalizeCliStoreSales, mergeCliIntake, type CliIntakeMergeResult } from './merge-intake.ts';
import {
  CliUsageError,
  emit,
  optionalFlag,
  parseIntFlag,
  parseTimelyFlag,
  requireFlag,
  type CliIo,
} from './parse.ts';

function asFrequency(raw: string): FilingFrequency {
  if (raw === 'monthly' || raw === 'quarterly' || raw === 'annual') return raw;
  throw new CliUsageError('--frequency must be monthly, quarterly, or annual.');
}

/** sst nexus */
export function cmdNexus(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  const merged = mergeCliIntake(dir, clientId, flags, false);
  canonicalizeCliStoreSales(dir, clientId);
  noticeDuplicates(io, flags.get('json') === true, merged);
  const store = loadClientStore(dir, clientId);
  const windowRaw = optionalFlag(flags, 'window') ?? 'rolling-12';
  if (windowRaw !== 'rolling-12' && windowRaw !== 'calendar-year') {
    throw new CliUsageError('--window must be rolling-12 or calendar-year.');
  }
  const asOf = optionalFlag(flags, 'as-of') ?? `${String(store.taxYear)}-12-31`;
  const result = evaluateNexus(nexusSalesFromStore(store.sales), asOf, windowRaw);
  emit(io, flags.get('json') === true, result, result.map((row) => `${row.state} ${row.status} ${String(row.salesCents)}c/${String(row.transactionCount)}`).join('\n'));
  return 0;
}

/** sst cert-add */
export function cmdCertAdd(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  const store = loadClientStore(dir, clientId);
  const cert = {
    certificateId: optionalFlag(flags, 'certificate-id') ?? requireFlag(flags, 'number'),
    customerId: requireFlag(flags, 'customer'),
    certificateNumber: requireFlag(flags, 'number'),
    issuingState: requireFlag(flags, 'state'),
    reasonCode: requireFlag(flags, 'reason'),
    issueDate: requireFlag(flags, 'issued'),
    expirationDate: optionalFlag(flags, 'expires') ?? null,
    status: 'active' as const,
    signed: true,
  };
  store.certificates = [...store.certificates.filter((row) => row.certificateId !== cert.certificateId), cert];
  saveClientStore(dir, store);
  emit(io, flags.get('json') === true, cert, `Added certificate ${cert.certificateNumber}.`);
  return 0;
}

function optionalDates(flags: ReadonlyMap<string, string | true>): {
  dueDate?: string;
  filedDate?: string;
  paidDate?: string;
  daysLate?: number;
} {
  const dueDate = optionalFlag(flags, 'due-date');
  const filedDate = optionalFlag(flags, 'filed-date');
  const paidDate = optionalFlag(flags, 'paid-date');
  const daysLateRaw = optionalFlag(flags, 'days-late');
  return {
    ...(dueDate === undefined ? {} : { dueDate }),
    ...(filedDate === undefined ? {} : { filedDate }),
    ...(paidDate === undefined ? {} : { paidDate }),
    ...(daysLateRaw === undefined ? {} : { daysLate: parseIntFlag(daysLateRaw, '--days-late') }),
  };
}

function noticeDuplicates(io: CliIo, json: boolean, merged: CliIntakeMergeResult): void {
  const skipped = merged.skippedSales + merged.skippedPurchases;
  if (json || skipped === 0) return;
  io.stderr(`Skipped ${String(merged.skippedSales)} duplicate sales and ${String(merged.skippedPurchases)} duplicate purchases.`);
}

function prepFromFlags(flags: ReadonlyMap<string, string | true>) {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  const merged = mergeCliIntake(dir, clientId, flags, true);
  canonicalizeCliStoreSales(dir, clientId);
  const store = loadClientStore(dir, clientId);
  const frequency = asFrequency(optionalFlag(flags, 'frequency') ?? 'monthly');
  const year = parseIntFlag(optionalFlag(flags, 'year') ?? String(store.taxYear), '--year');
  const period = parseIntFlag(optionalFlag(flags, 'period') ?? '1', '--period');
  const bounds = periodBounds(year, frequency, period);
  const worksheet = prepareReturn({
    store,
    periodKey: bounds.periodKey,
    frequency,
    state: optionalFlag(flags, 'state') ?? 'LA',
    timely: parseTimelyFlag(flags),
    periodStart: bounds.start,
    periodEnd: bounds.end,
    ...optionalDates(flags),
  });
  return { store, worksheet, bounds, merged };
}

/** sst return-prep */
export function cmdReturnPrep(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const { worksheet, merged } = prepFromFlags(flags);
  const json = flags.get('json') === true;
  noticeDuplicates(io, json, merged);
  const payload = {
    r1029: worksheet,
    parishEfile: worksheet.state === 'LA' ? toParishEfileWorksheet(worksheet) : null,
    markdown: worksheetToMarkdown(worksheet),
    csv: worksheetToCsv(worksheet),
    skippedDuplicateSales: merged.skippedSales,
    skippedDuplicatePurchases: merged.skippedPurchases,
  };
  emit(io, json, payload, payload.markdown);
  return 0;
}

/** sst export-gl */
export function cmdExportGl(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const { worksheet, bounds } = prepFromFlags(flags);
  const aje = exportGlRemittance(worksheet, bounds.end);
  emit(io, true, aje, JSON.stringify(aje, null, 2));
  return 0;
}

/** sst rollover */
export function cmdRollover(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const result = rolloverClientYear({
    dir: storeDir(flags),
    clientId: requireFlag(flags, 'client-id'),
    fromYear: parseIntFlag(requireFlag(flags, 'from-year'), '--from-year'),
    toYear: parseIntFlag(requireFlag(flags, 'to-year'), '--to-year'),
  });
  emit(io, flags.get('json') === true, { created: result.created, clientId: result.store.clientId, taxYear: result.store.taxYear }, `Rollover ${result.created ? 'created' : 'already present'}: ${result.store.clientId}`);
  return 0;
}

/** sst export-client-archive */
export function cmdExportArchive(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const archive = exportClientArchive({
    dir: storeDir(flags),
    clientId: requireFlag(flags, 'client-id'),
    outPath: requireFlag(flags, 'out'),
    exportedAt: optionalFlag(flags, 'exported-at') ?? '2026-12-26T00:00:00Z',
  });
  emit(io, flags.get('json') === true, { sha256: archive.sha256, out: requireFlag(flags, 'out') }, `Wrote archive sha256=${archive.sha256}`);
  return 0;
}
