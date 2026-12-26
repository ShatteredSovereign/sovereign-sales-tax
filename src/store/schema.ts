/** Additive-safe schemaVersion 1 client store parse/serialize. */
import { fail } from '../core/errors.ts';
import type { ClientStore } from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown, label: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail('INVALID_INPUT', `${label} must be an array.`);
  return value;
}

function asReturns(value: unknown): Record<string, ClientStore['returns'][string]> {
  if (value === undefined) return {};
  if (!isRecord(value)) fail('INVALID_INPUT', 'returns must be an object.');
  return value as Record<string, ClientStore['returns'][string]>;
}

/** Parses a client store, preserving unknown fields. */
export function parseClientStore(raw: unknown): ClientStore {
  if (!isRecord(raw)) fail('INVALID_INPUT', 'Client store must be a JSON object.');
  if (raw['schemaVersion'] !== 1) fail('SCHEMA_UNSUPPORTED', 'Only schemaVersion 1 is supported.');
  if (typeof raw['clientId'] !== 'string' || raw['clientId'].length === 0) {
    fail('INVALID_INPUT', 'clientId is required.');
  }
  if (typeof raw['clientName'] !== 'string') fail('INVALID_INPUT', 'clientName is required.');
  if (typeof raw['taxYear'] !== 'number' || !Number.isInteger(raw['taxYear'])) {
    fail('INVALID_INPUT', 'taxYear must be an integer.');
  }
  const store = raw as unknown as ClientStore;
  store.registrations = asArray(raw['registrations'], 'registrations') as ClientStore['registrations'];
  store.certificates = asArray(raw['certificates'], 'certificates') as ClientStore['certificates'];
  store.sales = asArray(raw['sales'], 'sales') as ClientStore['sales'];
  store.purchases = asArray(raw['purchases'], 'purchases') as ClientStore['purchases'];
  store.nexusHistory = asArray(raw['nexusHistory'], 'nexusHistory');
  store.returns = asReturns(raw['returns']);
  return store;
}

/** Creates an empty schemaVersion 1 store. */
export function emptyClientStore(input: {
  readonly clientId: string;
  readonly clientName: string;
  readonly taxYear: number;
  readonly engagementId?: string;
}): ClientStore {
  const store: ClientStore = {
    schemaVersion: 1,
    clientId: input.clientId,
    clientName: input.clientName,
    taxYear: input.taxYear,
    registrations: [],
    certificates: [],
    sales: [],
    purchases: [],
    nexusHistory: [],
    returns: {},
  };
  if (input.engagementId !== undefined) store.engagementId = input.engagementId;
  return store;
}
