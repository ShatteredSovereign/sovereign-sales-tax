/** Fail-closed JSON guards for entity-profile.json. */
import { fail } from '../core/errors.ts';
import type { ProfileRecord } from './types.ts';

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_DEPTH = 32;

/** True when value is a non-null, non-array object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rejectKey(key: string): void {
  if (FORBIDDEN.has(key)) fail('INVALID_INPUT', 'entity-profile.json contains a reserved key.');
}

function walk(value: unknown, depth: number): void {
  if (depth > MAX_DEPTH) fail('INVALID_INPUT', 'entity-profile.json is nested too deeply.');
  if (Array.isArray(value)) {
    for (const item of value) walk(item, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  for (const key of Object.keys(value)) {
    rejectKey(key);
    walk(value[key], depth + 1);
  }
}

/** Rejects null/non-object roots and prototype-pollution keys. */
export function assertSafeProfileRoot(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) fail('INVALID_INPUT', 'entity-profile.json must be a JSON object.');
  walk(value, 0);
  return value;
}

/** Deep-clones a JSON value. */
export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Copies unknown keys onto target. */
export function copyUnknownKeys(
  target: ProfileRecord,
  rec: ProfileRecord,
  known: ReadonlySet<string>,
): void {
  for (const [key, value] of Object.entries(rec)) {
    if (FORBIDDEN.has(key) || known.has(key)) continue;
    target[key] = value;
  }
}
