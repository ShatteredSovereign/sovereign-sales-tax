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
