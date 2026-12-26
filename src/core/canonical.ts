/** RFC 8785-inspired canonical JSON for SHA-256 seals. Keys are sorted; undefined is omitted. */
import { createHash } from 'node:crypto';

function canonicalPrimitive(value: unknown): string | undefined {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value !== 'number') return undefined;
  if (!Number.isFinite(value)) throw new Error('Non-finite number in canonical JSON.');
  return JSON.stringify(value);
}

/** Returns canonical JSON text with sorted object keys and omitted undefined fields. */
export function canonicalJson(value: unknown): string {
  const primitive = canonicalPrimitive(value);
  if (primitive !== undefined) return primitive;
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(rec[k])}`).join(',')}}`;
  }
  throw new Error('Unsupported canonical JSON value.');
}

/** True when two values seal to the same canonical JSON text. */
export function canonicalEqual(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

/** SHA-256 hex digest of canonical JSON. */
export function sha256Canonical(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

/** SHA-256 hex digest of a UTF-8 string. */
export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
