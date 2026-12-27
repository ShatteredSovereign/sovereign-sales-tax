/** Schema, legal name, ids, TIN, and entityType readers. */
import { fail } from '../core/errors.ts';
import { maskEin } from './mask.ts';
import { aliasedText, optionalText } from './text.ts';
import {
  ENTITY_PROFILE_SCHEMA,
  type EntityProfileEntityType,
  type ProfileRecord,
} from './types.ts';

const EIN_HYPHEN = /^\d{2}-\d{7}$/;
const EIN_DIGITS = /^\d{9}$/;

const ENTITY_TYPE_ALIASES: ReadonlyMap<string, EntityProfileEntityType> = new Map([
  ['smllc', 'smllc'], ['llc', 'smllc'], ['llc_single', 'smllc'], ['single_member_llc', 'smllc'],
  ['single_member', 'smllc'], ['disregarded_entity', 'smllc'],
  ['llc_multi', 'llc_multi'], ['multi_member_llc', 'llc_multi'], ['llc_partnership', 'llc_multi'],
  ['s_corp', 's_corp'], ['scorp', 's_corp'], ['s_corporation', 's_corp'],
  ['c_corp', 'c_corp'], ['ccorp', 'c_corp'], ['c_corporation', 'c_corp'], ['corporation', 'c_corp'],
  ['sole_prop', 'sole_prop'], ['sole_proprietor', 'sole_prop'], ['sole_proprietorship', 'sole_prop'],
  ['partnership', 'partnership'], ['nonprofit', 'nonprofit'], ['trust', 'trust'],
  ['individual', 'individual'], ['estate', 'estate'],
]);

/** Read schemaVersion, accepting schema as a read alias. */
export function readSchema(rec: ProfileRecord): typeof ENTITY_PROFILE_SCHEMA {
  const schema = rec['schema'];
  const schemaVersion = rec['schemaVersion'];
  if (schema !== undefined && schemaVersion !== undefined && schema !== schemaVersion) {
    fail('INVALID_INPUT', 'schema and schemaVersion must match.');
  }
  const value = schemaVersion ?? schema;
  if (value !== ENTITY_PROFILE_SCHEMA) {
    fail('SCHEMA_UNSUPPORTED', 'Only sovereign.entity-profile.v1 is supported.');
  }
  return ENTITY_PROFILE_SCHEMA;
}

/** Required non-empty legalName, with entityName as a read alias. */
export function readLegalName(rec: ProfileRecord): string {
  const name = aliasedText(rec, 'legalName', 'entityName', 'legalName');
  if (name === undefined) fail('INVALID_INPUT', 'legalName is required.');
  return name;
}

/** Optional dbaName, with dba as a read alias. */
export function readDbaName(rec: ProfileRecord): string | undefined {
  return aliasedText(rec, 'dbaName', 'dba', 'dbaName');
}

function normalizeTin(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (EIN_HYPHEN.test(trimmed)) return trimmed;
  if (EIN_DIGITS.test(trimmed)) return `${trimmed.slice(0, 2)}-${trimmed.slice(2)}`;
  fail('INVALID_INPUT', `${label} is invalid (${maskEin(trimmed)}).`);
}

function readTinField(rec: Record<string, unknown>, key: 'ein' | 'tin'): string | undefined {
  const raw = rec[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string') fail('INVALID_INPUT', `${key} must be a string.`);
  return normalizeTin(raw, key);
}

/** Optional ein/tin; both accepted and required to match after normalization. */
export function readEinTin(rec: ProfileRecord): { ein?: string; tin?: string } {
  const ein = readTinField(rec, 'ein');
  const tin = readTinField(rec, 'tin');
  if (ein !== undefined && tin !== undefined && ein !== tin) {
    fail('INVALID_INPUT', `ein and tin must match (${maskEin(ein)}).`);
  }
  const out: { ein?: string; tin?: string } = {};
  const resolvedEin = ein ?? tin;
  const resolvedTin = tin ?? ein;
  if (resolvedEin !== undefined) out.ein = resolvedEin;
  if (resolvedTin !== undefined) out.tin = resolvedTin;
  return out;
}

function normalizeEntityTypeToken(raw: string): string {
  return raw.trim().toLowerCase().replaceAll(/[-\s]+/g, '_');
}

/** Optional entityType with alias normalization. Unknown values fail closed. */
export function readEntityType(rec: ProfileRecord): EntityProfileEntityType | undefined {
  const raw = optionalText(rec, 'entityType', 'entityType');
  if (raw === undefined) return undefined;
  const mapped = ENTITY_TYPE_ALIASES.get(normalizeEntityTypeToken(raw));
  if (mapped === undefined) {
    fail('INVALID_INPUT', `entityType is not a supported sovereign.entity-profile.v1 value: "${raw}"`);
  }
  return mapped;
}
