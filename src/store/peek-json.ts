/** Peek JSON objects while discovering workspace client and profile files. */
import { lstatSync } from 'node:fs';
import { ENTITY_PROFILE_SCHEMA } from '../profile/types.ts';
import { readRegularFileUtf8 } from './atomic.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oversized(size: number, maxBytes: number | undefined): boolean {
  return maxBytes !== undefined && size > maxBytes;
}

function readObject(path: string): Record<string, unknown> | null {
  const raw = JSON.parse(readRegularFileUtf8(path)) as unknown;
  return isRecord(raw) ? raw : null;
}

/** Reads a regular JSON object, or null when the file cannot be used. */
export function peekJsonObject(path: string, maxBytes?: number): Record<string, unknown> | null {
  try {
    const st = lstatSync(path);
    if (st.isSymbolicLink() || !st.isFile() || oversized(st.size, maxBytes)) return null;
    return readObject(path);
  } catch {
    // intentional-fallback: unreadable or non-object JSON is skipped during workspace discovery.
    return null;
  }
}

/** True when a JSON value is a schemaVersion 1 sales-tax client workspace file. */
export function isSalesTaxWorkspaceJson(raw: unknown): boolean {
  return isRecord(raw) && raw['schemaVersion'] === 1;
}

/** True when a JSON value is a canonical sovereign.entity-profile.v1 document. */
export function isCanonicalEntityProfileJson(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  const version = raw['schemaVersion'] ?? raw['schema'];
  return version === ENTITY_PROFILE_SCHEMA;
}
