/** nexus, cert-add, return-prep, export-gl, rollover, archive CLI commands. */
import { evaluateNexus } from '../nexus/evaluate.ts';
import { prepareReturn } from '../returns/prepare.ts';
import { periodBounds } from '../returns/period.ts';
import { toParishEfileWorksheet, worksheetToCsv, worksheetToMarkdown } from '../returns/worksheets.ts';
import { exportGlRemittance } from '../bridge/gl.ts';
import { exportClientArchive } from '../store/archive.ts';
import { rolloverClientYear } from '../store/rollover.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import type { FilingFrequency, PurchaseRecord, SaleRecord } from '../store/types.ts';
import { emit, parseIntFlag, readJsonFile, type CliIo } from './io.ts';
import { CliUsageError, optionalFlag, parseTimelyFlag, requireFlag } from './parse.ts';
import { storeDir } from './commands-core.ts';

function asFrequency(raw: string): FilingFrequency {
  if (raw === 'monthly' || raw === 'quarterly' || raw === 'annual') return raw;
  throw new CliUsageError('--frequency must be monthly, quarterly, or annual.');
}

function mergeSales(dir: string, clientId: string, salesPath: string | undefined, purchasesPath: string | undefined): void {
  if (!salesPath && !purchasesPath) return;
  const store = loadClientStore(dir, clientId);
  if (salesPath) store.sales = [...store.sales, ...(readJsonFile(salesPath) as SaleRecord[])];
  if (purchasesPath) store.purchases = [...store.purchases, ...(readJsonFile(purchasesPath) as PurchaseRecord[])];
  saveClientStore(dir, store);
}

/** sst nexus */
export function cmdNexus(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  mergeSales(dir, clientId, optionalFlag(flags, 'sales'), undefined);
  const store = loadClientStore(dir, clientId);
  const windowRaw = optionalFlag(flags, 'window') ?? 'rolling-12';
  if (windowRaw !== 'rolling-12' && windowRaw !== 'calendar-year') {
    throw new CliUsageError('--window must be rolling-12 or calendar-year.');
  }
  const asOf = optionalFlag(flags, 'as-of') ?? `${String(store.taxYear)}-12-31`;
  const sales = store.sales.map((row) => ({
    date: row.date,
    destinationState: row.destinationState,
    amountCents: row.amountCents,
    ...(row.isMarketplaceFacilitator === true ? { isMarketplaceFacilitator: true } : {}),
    ...(row.isExemptResale === true ? { isExemptResale: true } : {}),
  }));
  const result = evaluateNexus(sales, asOf, windowRaw);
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

function prepFromFlags(flags: ReadonlyMap<string, string | true>) {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  mergeSales(dir, clientId, optionalFlag(flags, 'sales'), optionalFlag(flags, 'purchases'));
  const store = loadClientStore(dir, clientId);
  const frequency = asFrequency(optionalFlag(flags, 'frequency') ?? 'monthly');
  const year = parseIntFlag(optionalFlag(flags, 'year') ?? String(store.taxYear), '--year');
  const period = parseIntFlag(optionalFlag(flags, 'period') ?? '1', '--period');
  const bounds = periodBounds(year, frequency, period);
  const dueDate = optionalFlag(flags, 'due-date');
  const filedDate = optionalFlag(flags, 'filed-date');
  const daysLateRaw = optionalFlag(flags, 'days-late');
  const worksheet = prepareReturn({
    store,
    periodKey: bounds.periodKey,
    frequency,
    state: optionalFlag(flags, 'state') ?? 'LA',
    timely: parseTimelyFlag(flags),
    periodStart: bounds.start,
    periodEnd: bounds.end,
    ...(dueDate === undefined ? {} : { dueDate }),
    ...(filedDate === undefined ? {} : { filedDate }),
    ...(daysLateRaw === undefined ? {} : { daysLate: parseIntFlag(daysLateRaw, '--days-late') }),
  });
  return { store, worksheet, bounds };
}

/** sst return-prep */
export function cmdReturnPrep(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const { worksheet } = prepFromFlags(flags);
  const payload = {
    r1029: worksheet,
    parishEfile: worksheet.state === 'LA' ? toParishEfileWorksheet(worksheet) : null,
    markdown: worksheetToMarkdown(worksheet),
    csv: worksheetToCsv(worksheet),
  };
  emit(io, flags.get('json') === true, payload, payload.markdown);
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
