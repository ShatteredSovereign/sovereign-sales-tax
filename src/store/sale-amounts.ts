/** Gross, taxable, and exempt integer-cent amounts from buyer sales rows. */
import { fail } from '../core/errors.ts';
import { assertSafeCents } from '../core/money.ts';
import {
  CENTS_ALIASES,
  EXEMPT_CENTS_ALIASES,
  EXEMPT_DOLLAR_ALIASES,
  fieldValue,
  GENERIC_DOLLAR_ALIASES,
  GROSS_DOLLAR_ALIASES,
  TAXABLE_DOLLAR_ALIASES,
  type IntakeRow,
} from './columns.ts';
import { centsAmount, dollarsToCents } from './money-intake.ts';

/** Canonical gross and optional exempt cents parsed from one sales row. */
export interface SaleAmounts {
  readonly grossCents: number;
  readonly exemptCents: number | undefined;
}

function optionalCentsAlias(row: IntakeRow, aliases: readonly string[], label: string): number | undefined {
  const raw = fieldValue(row, aliases);
  if (raw === undefined) return undefined;
  return centsAmount(raw, label);
}

function optionalDollarAlias(row: IntakeRow, aliases: readonly string[], label: string): number | undefined {
  const raw = fieldValue(row, aliases);
  if (raw === undefined) return undefined;
  return dollarsToCents(raw, label);
}

function exemptCentsOf(row: IntakeRow): number | undefined {
  const cents = optionalCentsAlias(row, EXEMPT_CENTS_ALIASES, 'exemptSalesCents');
  if (cents !== undefined) return cents;
  return optionalDollarAlias(row, EXEMPT_DOLLAR_ALIASES, 'exempt_sales');
}

function present(row: IntakeRow, aliases: readonly string[]): boolean {
  return fieldValue(row, aliases) !== undefined;
}

/** Fail-closed range check: 0 <= exempt <= gross for sales, mirrored for credit memos. */
export function assertExemptRange(grossCents: number, exemptCents: number): void {
  assertSafeCents(grossCents, 'gross sales');
  assertSafeCents(exemptCents, 'exempt_sales');
  if (grossCents >= 0) {
    if (exemptCents < 0 || exemptCents > grossCents) {
      fail('INVALID_AMOUNT', 'exempt_sales must satisfy 0 <= exempt_sales <= gross_sales.');
    }
    return;
  }
  if (exemptCents > 0 || exemptCents < grossCents) {
    fail('INVALID_AMOUNT', 'exempt_sales must satisfy gross_sales <= exempt_sales <= 0 for credit memos.');
  }
}

function grossFromColumns(row: IntakeRow, exemptCents: number | undefined, expected: string): number {
  const cents = optionalCentsAlias(row, CENTS_ALIASES, 'Sale amountCents');
  if (cents !== undefined) return cents;
  const gross = optionalDollarAlias(row, GROSS_DOLLAR_ALIASES, 'gross_sales');
  if (gross !== undefined) return gross;
  const taxable = optionalDollarAlias(row, TAXABLE_DOLLAR_ALIASES, 'taxable_sales');
  if (taxable !== undefined) return exemptCents === undefined ? taxable : taxable + exemptCents;
  const generic = optionalDollarAlias(row, GENERIC_DOLLAR_ALIASES, 'Sale amount');
  if (generic !== undefined) return generic;
  fail('INVALID_INPUT', `Sale amount is required. Expected columns: ${expected}.`);
}

function reconcileTaxable(grossCents: number, taxableCents: number | undefined, exemptCents: number | undefined): void {
  if (taxableCents === undefined || exemptCents === undefined) return;
  if (grossCents - exemptCents !== taxableCents) {
    fail('INVALID_AMOUNT', 'taxable_sales must equal gross_sales - exempt_sales.');
  }
}

function derivedExempt(grossCents: number, taxableCents: number | undefined, exemptCents: number | undefined): number | undefined {
  if (exemptCents !== undefined) return exemptCents;
  if (taxableCents === undefined) return undefined;
  return grossCents - taxableCents;
}

/** Parses sale gross and exempt amounts in integer cents. */
export function saleAmountsOf(row: IntakeRow, expected: string): SaleAmounts {
  const listedExempt = exemptCentsOf(row);
  const grossCents = grossFromColumns(row, listedExempt, expected);
  const taxableCents = optionalDollarAlias(row, TAXABLE_DOLLAR_ALIASES, 'taxable_sales');
  const grossListed = present(row, GROSS_DOLLAR_ALIASES) || present(row, CENTS_ALIASES);
  if (grossListed) reconcileTaxable(grossCents, taxableCents, listedExempt);
  const exemptCents = grossListed ? derivedExempt(grossCents, taxableCents, listedExempt) : listedExempt;
  if (exemptCents !== undefined) assertExemptRange(grossCents, exemptCents);
  return { grossCents, exemptCents };
}
