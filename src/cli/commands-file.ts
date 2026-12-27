/** nexus, cert-add, return-prep, export-gl, rollover, archive CLI commands. */
import { exportGlRemittance } from '../bridge/index.ts';
import { evaluateNexus } from '../nexus/index.ts';
import { nexusSalesFromStore } from '../nexus/sales.ts';
import { withDefaultDomicile } from '../rates/domicile.ts';
import {
  periodBounds,
  prepareReturn,
  toParishEfileWorksheet,
  worksheetToCsv,
  worksheetToMarkdown,
} from '../returns/index.ts';
import { canonicalizeSales, readPurchasesFile, readSalesFile } from '../store/intake.ts';
import { exportClientArchive, loadClientStore, rolloverClientYear, saveClientStore } from '../store/index.ts';
import type { FilingFrequency } from '../store/types.ts';
import { storeDir } from './commands-core.ts';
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

function mergeSales(dir: string, clientId: string, salesPath: string | undefined, purchasesPath: string | undefined): void {
  if (!salesPath && !purchasesPath) return;
  const store = loadClientStore(dir, clientId);
  if (salesPath) store.sales = [...canonicalizeSales(store.sales), ...readSalesFile(salesPath)].map((row) => withDefaultDomicile(row));
  if (purchasesPath) store.purchases = [...store.purchases, ...readPurchasesFile(purchasesPath)].map((row) => withDefaultDomicile(row));
  saveClientStore(dir, store);
}

function canonicalizeStoreSales(dir: string, clientId: string): void {
  const store = loadClientStore(dir, clientId);
  store.sales = canonicalizeSales(store.sales).map((row) => withDefaultDomicile(row));
  saveClientStore(dir, store);
}

/** sst nexus */
export function cmdNexus(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  mergeSales(dir, clientId, optionalFlag(flags, 'sales'), undefined);
  canonicalizeStoreSales(dir, clientId);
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

function prepFromFlags(flags: ReadonlyMap<string, string | true>) {
  const dir = storeDir(flags);
  const clientId = requireFlag(flags, 'client-id');
  mergeSales(dir, clientId, optionalFlag(flags, 'sales'), optionalFlag(flags, 'purchases'));
  canonicalizeStoreSales(dir, clientId);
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
