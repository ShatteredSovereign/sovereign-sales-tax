/** Persist prepared return worksheets on the client file. */
import { fail } from '../core/errors.ts';
import type { ClientStore, FiledReturn } from '../store/types.ts';
import { saveClientStore } from '../store/vault.ts';
import type { ReturnWorksheet } from './types.ts';

/** One saved return as shown in the local UI. */
export interface SavedReturnSummary {
  readonly periodKey: string;
  readonly status: 'draft' | 'filed';
  readonly savedAt: string;
  readonly form: string;
  readonly netDueCents: number;
  readonly localNetDueCents: number;
}

function worksheetField(worksheet: unknown, key: string): unknown {
  if (typeof worksheet !== 'object' || worksheet === null) return undefined;
  return (worksheet as Record<string, unknown>)[key];
}

function centsField(worksheet: unknown, key: string): number {
  const value = worksheetField(worksheet, key);
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0;
}

function textField(worksheet: unknown, key: string): string {
  const value = worksheetField(worksheet, key);
  return typeof value === 'string' ? value : '';
}

/** Lists saved returns in period-key order. */
export function listSavedReturns(store: ClientStore): SavedReturnSummary[] {
  return Object.keys(store.returns).sort().map((periodKey) => {
    const row = store.returns[periodKey];
    if (row === undefined) fail('INVALID_INPUT', 'Saved return is missing.');
    return {
      periodKey,
      status: row.immutable ? 'filed' : 'draft',
      savedAt: row.filedAt,
      form: textField(row.worksheet, 'form'),
      netDueCents: centsField(row.worksheet, 'netDueCents'),
      localNetDueCents: centsField(row.worksheet, 'localNetDueCents'),
    };
  });
}

/** Writes a recomputed draft return unless that period is already filed. */
export function saveDraftReturn(input: {
  readonly dir: string;
  readonly store: ClientStore;
  readonly worksheet: ReturnWorksheet;
  readonly savedAt: string;
}): FiledReturn {
  const existing = input.store.returns[input.worksheet.periodKey];
  if (existing?.immutable) {
    fail('PERIOD_LOCKED', `Period ${input.worksheet.periodKey} is filed and cannot be changed.`);
  }
  const saved: FiledReturn = {
    periodKey: input.worksheet.periodKey,
    taxYear: input.worksheet.taxYear,
    frequency: input.worksheet.frequency,
    filedAt: input.savedAt,
    immutable: false,
    status: 'draft',
    worksheet: input.worksheet,
  };
  input.store.returns[input.worksheet.periodKey] = saved;
  saveClientStore(input.dir, input.store);
  return saved;
}
