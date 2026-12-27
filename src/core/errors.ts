/**
 * Structured fail-closed error type for sovereign-sales-tax.
 */

export type SalesTaxErrorCode =
  | 'INVALID_AMOUNT'
  | 'INVALID_INPUT'
  | 'INVALID_DATE'
  | 'UNSUPPORTED_STATE'
  | 'UNSUPPORTED_PARISH'
  | 'UNSUPPORTED_DOMICILE'
  | 'PATH_TRAVERSAL'
  | 'SYMLINK_REJECTED'
  | 'PERIOD_LOCKED'
  | 'CERTIFICATE_BLOCKED'
  | 'NOT_FOUND'
  | 'SCHEMA_UNSUPPORTED'
  | 'IO_ERROR'
  | 'NOT_ALLOWED'
  | 'USAGE';

/** Typed fail-closed error carrying a machine-readable SalesTaxErrorCode. */
export class SalesTaxError extends Error {
  public readonly code: SalesTaxErrorCode;

  public constructor(code: SalesTaxErrorCode, message: string) {
    super(message);
    this.name = 'SalesTaxError';
    this.code = code;
  }
}

/** Throws a typed SalesTaxError. */
export function fail(code: SalesTaxErrorCode, message: string): never {
  throw new SalesTaxError(code, message);
}

const STATE_CODE = /^[A-Z]{2}$/;

/** Trims a string; missing or non-string values become ''. */
export function safeTrim(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Uppercases a string; missing or non-string values become ''. */
export function safeUpper(value: unknown): string {
  return safeTrim(value).toUpperCase();
}

/** Lowercases a string; missing or non-string values become ''. */
export function safeLower(value: unknown): string {
  return safeTrim(value).toLowerCase();
}

/** Canonicalizes a column header or alias for case-insensitive matching. */
export function canonKey(raw: string): string {
  return safeLower(raw).replaceAll(/[^a-z0-9]/g, '');
}

/** True when value is a non-empty trimmed string. */
export function hasText(value: unknown): value is string {
  return safeTrim(value) !== '';
}

/** True when value is a 2-letter US state or DC code after normalization. */
export function isStateCode(value: unknown): boolean {
  return STATE_CODE.test(safeUpper(value));
}

/** Requires a 2-letter US state or DC code. */
export function requireStateCode(value: unknown, label = 'state'): string {
  const code = safeUpper(value);
  if (!isStateCode(code)) {
    fail('INVALID_INPUT', `${label} must be a 2-letter US state or DC code.`);
  }
  return code;
}
