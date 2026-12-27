/** Address, state, fiscal year, and accounting-method readers. */
import { fail, safeUpper } from '../core/errors.ts';
import { isIsoDate } from '../core/dates.ts';
import { copyUnknownKeys, isRecord } from './safe.ts';
import { aliasedText, optionalText, put } from './text.ts';
import {
  DEFAULT_ACCOUNTING_METHOD,
  DEFAULT_FISCAL_YEAR_END,
  type AccountingMethod,
  type EntityProfileAddress,
  type ProfileRecord,
} from './types.ts';

const FISCAL_MM_DD = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const ACCOUNTING_METHODS: ReadonlySet<string> = new Set(['cash', 'accrual', 'hybrid']);
const ADDRESS_KEYS: ReadonlySet<string> = new Set([
  'line1', 'line2', 'city', 'state', 'postalCode', 'country', 'street', 'zip',
]);
const US_STATE = /^[A-Za-z]{2}$/;

function readUsState(value: string, label: string): string {
  if (!US_STATE.test(value.trim())) fail('INVALID_INPUT', `${label} must be a 2-letter US state or DC code.`);
  return safeUpper(value);
}

function readAddressObject(rec: Record<string, unknown>): EntityProfileAddress {
  const address: EntityProfileAddress = {};
  put(address, 'line1', aliasedText(rec, 'line1', 'street', 'address.line1'));
  put(address, 'line2', optionalText(rec, 'line2', 'address.line2'));
  put(address, 'city', optionalText(rec, 'city', 'address.city'));
  const state = optionalText(rec, 'state', 'address.state');
  if (state !== undefined) address.state = readUsState(state, 'address.state');
  put(address, 'postalCode', aliasedText(rec, 'postalCode', 'zip', 'address.postalCode'));
  put(address, 'country', optionalText(rec, 'country', 'address.country'));
  copyUnknownKeys(address, rec, ADDRESS_KEYS);
  return address;
}

/** Optional address object or plain string fallback. Rejects numeric/boolean/array values. */
export function readAddress(value: unknown): EntityProfileAddress | string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') {
    const clean = value.trim();
    return clean.length === 0 ? undefined : clean;
  }
  if (!isRecord(value)) fail('INVALID_INPUT', 'address must be an object or string.');
  return readAddressObject(value);
}

/** Optional 2-letter state from state, filingState, or address.state. */
export function readState(
  rec: ProfileRecord,
  address: EntityProfileAddress | string | undefined,
): string {
  const direct = aliasedText(rec, 'state', 'filingState', 'state');
  if (direct !== undefined) return readUsState(direct, 'state');
  if (address !== undefined && typeof address !== 'string' && address.state !== undefined) return address.state;
  return '';
}

function pad2(n: number): string {
  return n < 10 ? `0${String(n)}` : String(n);
}

function reduceFiscalToken(raw: string, label: string): string {
  if (FISCAL_MM_DD.test(raw)) return raw;
  if (isIsoDate(raw)) return raw.slice(5);
  fail('INVALID_INPUT', `${label} must be MM-DD or a real YYYY-MM-DD calendar date.`);
}

function shiftMmDd(mmDd: string, deltaDays: number): string {
  const month = Number(mmDd.slice(0, 2));
  const day = Number(mmDd.slice(3, 5));
  const dt = new Date(Date.UTC(2001, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return `${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** Optional fiscalYearEnd MM-DD; fiscalYearStart maps to the day before start. */
export function readFiscalYear(rec: ProfileRecord): { fiscalYearEnd: string; fiscalYearStart?: string } {
  const endRaw = optionalText(rec, 'fiscalYearEnd', 'fiscalYearEnd');
  const startRaw = optionalText(rec, 'fiscalYearStart', 'fiscalYearStart');
  const start = startRaw === undefined ? undefined : reduceFiscalToken(startRaw, 'fiscalYearStart');
  if (endRaw !== undefined) {
    const out: { fiscalYearEnd: string; fiscalYearStart?: string } = {
      fiscalYearEnd: reduceFiscalToken(endRaw, 'fiscalYearEnd'),
    };
    put(out, 'fiscalYearStart', start ?? shiftMmDd(out.fiscalYearEnd, 1));
    return out;
  }
  if (start !== undefined) return { fiscalYearEnd: shiftMmDd(start, -1), fiscalYearStart: start };
  return { fiscalYearEnd: DEFAULT_FISCAL_YEAR_END, fiscalYearStart: '01-01' };
}

/** Optional accountingMethod with accountingBasis alias; default accrual. */
export function readAccountingMethod(rec: ProfileRecord): AccountingMethod {
  const canonical = optionalText(rec, 'accountingMethod', 'accountingMethod');
  const alias = optionalText(rec, 'accountingBasis', 'accountingBasis');
  const raw = canonical ?? alias;
  if (raw === undefined) return DEFAULT_ACCOUNTING_METHOD;
  const token = raw.trim().toLowerCase();
  if (!ACCOUNTING_METHODS.has(token)) fail('INVALID_INPUT', 'accountingMethod must be cash, accrual, or hybrid.');
  return token as AccountingMethod;
}
