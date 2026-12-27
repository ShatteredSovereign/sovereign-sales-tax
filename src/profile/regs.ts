/** stateRegistrations, stateTaxIds, and payrollAccountIds readers. */
import { fail } from '../core/errors.ts';
import { copyUnknownKeys, isRecord } from './safe.ts';
import { aliasedText, optionalText } from './text.ts';
import type { EntityProfileStateRegistration, ProfileRecord } from './types.ts';

const MAX_STATE_REGS = 64;
const STATE_REG_KEYS: ReadonlySet<string> = new Set([
  'state', 'accountType', 'accountNumber', 'registrationId', 'effectiveDate',
]);
const US_STATE = /^[A-Za-z]{2}$/;

function readUsState(value: string, label: string): string {
  if (!US_STATE.test(value.trim())) fail('INVALID_INPUT', `${label} must be a 2-letter US state or DC code.`);
  return value.trim().toUpperCase();
}

function requireRegText(rec: Record<string, unknown>, key: string, label: string): string {
  const text = optionalText(rec, key, label);
  if (text === undefined) fail('INVALID_INPUT', `${label} is required.`);
  return text;
}

function readStateReg(value: unknown, index: number): EntityProfileStateRegistration {
  if (!isRecord(value)) fail('INVALID_INPUT', `stateRegistrations[${String(index)}] must be an object.`);
  const rec = value;
  const state = requireRegText(rec, 'state', `stateRegistrations[${String(index)}].state`);
  const accountType = optionalText(rec, 'accountType', `stateRegistrations[${String(index)}].accountType`) ?? 'state_tax';
  const accountNumber = aliasedText(
    rec, 'accountNumber', 'registrationId', `stateRegistrations[${String(index)}].accountNumber`,
  );
  if (accountNumber === undefined) {
    fail('INVALID_INPUT', `stateRegistrations[${String(index)}].accountNumber is required.`);
  }
  const row: EntityProfileStateRegistration = {
    state: readUsState(state, `stateRegistrations[${String(index)}].state`),
    accountType,
    accountNumber,
  };
  const effectiveDate = optionalText(rec, 'effectiveDate', `stateRegistrations[${String(index)}].effectiveDate`);
  if (effectiveDate !== undefined) row.effectiveDate = effectiveDate;
  copyUnknownKeys(row, rec, STATE_REG_KEYS);
  return row;
}

function reservedMapKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function putIdMapValue(out: Record<string, string>, key: string, item: unknown, label: string): void {
  if (reservedMapKey(key)) return;
  if (typeof item !== 'string') fail('INVALID_INPUT', `${label}.${key} must be a string.`);
  out[key] = item;
}

/** Optional string map used by stateTaxIds and payrollAccountIds. */
export function readIdMap(value: unknown, label: string): Record<string, string> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) fail('INVALID_INPUT', `${label} must be an object.`);
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, item] of Object.entries(value)) putIdMapValue(out, key, item, label);
  return out;
}

function mapKeyState(key: string): string {
  const token = key.split(/[:_-]/)[0] ?? key;
  return token.trim().toUpperCase();
}

function regsFromMap(
  map: Record<string, string> | undefined,
  accountType: string,
): EntityProfileStateRegistration[] {
  if (map === undefined) return [];
  return Object.entries(map).map(([key, accountNumber]) => ({
    state: mapKeyState(key),
    accountType,
    accountNumber,
  }));
}

function mapsFromRegs(rows: readonly EntityProfileStateRegistration[]): {
  stateTaxIds: Record<string, string>;
  payrollAccountIds: Record<string, string>;
} {
  const stateTaxIds: Record<string, string> = {};
  const payrollAccountIds: Record<string, string> = {};
  for (const row of rows) {
    if (row.accountType === 'payroll') payrollAccountIds[row.state] = row.accountNumber;
    else stateTaxIds[row.state] = row.accountNumber;
  }
  return { stateTaxIds, payrollAccountIds };
}

/** Optional account maps. */
export function readAccountMaps(rec: ProfileRecord): {
  stateTaxIds?: Record<string, string>;
  payrollAccountIds?: Record<string, string>;
} {
  const out: { stateTaxIds?: Record<string, string>; payrollAccountIds?: Record<string, string> } = {};
  const tax = readIdMap(rec['stateTaxIds'], 'stateTaxIds');
  const payroll = readIdMap(rec['payrollAccountIds'], 'payrollAccountIds');
  if (tax !== undefined) out.stateTaxIds = tax;
  if (payroll !== undefined) out.payrollAccountIds = payroll;
  return out;
}

function readRegArray(value: unknown): EntityProfileStateRegistration[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail('INVALID_INPUT', 'stateRegistrations must be an array.');
  if (value.length > MAX_STATE_REGS) fail('INVALID_INPUT', `stateRegistrations exceeds ${String(MAX_STATE_REGS)} entries.`);
  return value.map((item, i) => readStateReg(item, i));
}

/** Optional stateRegistrations array, plus map aliases. */
export function readStateRegistrations(
  rec: ProfileRecord,
  maps: { stateTaxIds?: Record<string, string>; payrollAccountIds?: Record<string, string> },
): {
  stateRegistrations: EntityProfileStateRegistration[];
  stateTaxIds: Record<string, string>;
  payrollAccountIds: Record<string, string>;
} {
  const rows = readRegArray(rec['stateRegistrations']);
  const derived = mapsFromRegs(rows);
  const stateTaxIds = maps.stateTaxIds ?? derived.stateTaxIds;
  const payrollAccountIds = maps.payrollAccountIds ?? derived.payrollAccountIds;
  const merged = [
    ...rows,
    ...(maps.stateTaxIds === undefined ? [] : regsFromMap(maps.stateTaxIds, 'state_tax')),
    ...(maps.payrollAccountIds === undefined ? [] : regsFromMap(maps.payrollAccountIds, 'payroll')),
  ];
  return { stateRegistrations: merged, stateTaxIds, payrollAccountIds };
}
