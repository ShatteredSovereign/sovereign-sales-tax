/** Balanced integer-cent GL remittance journal for sovereign-accounting import. */
import { fail } from '../core/errors.ts';
import type { ReturnWorksheet } from '../returns/types.ts';

export interface AjeLine {
  readonly account: string;
  readonly debitCents: number;
  readonly creditCents: number;
  readonly memo: string;
}

export interface AccountingAje {
  readonly schema: 'sovereign.accounting.aje.v1';
  readonly date: string;
  readonly memo: string;
  readonly lines: readonly AjeLine[];
  readonly totalDebitCents: number;
  readonly totalCreditCents: number;
}

function line(account: string, debitCents: number, creditCents: number, memo: string): AjeLine {
  return { account, debitCents, creditCents, memo };
}

/** Builds Dr Sales Tax Payable / Dr Use Tax Expense / Cr Cash / Cr Vendor Compensation Income. */
export function exportGlRemittance(ws: ReturnWorksheet, date: string): AccountingAje {
  const payable = ws.taxCollectedCents;
  const useTax = ws.useTaxCents;
  const vendor = ws.vendorCompensationCents;
  const cash = payable + useTax - vendor;
  if (cash < 0) fail('INVALID_AMOUNT', 'Vendor compensation exceeds tax due.');
  const lines: AjeLine[] = [];
  if (payable > 0) lines.push(line('Sales Tax Payable', payable, 0, 'Relieve sales tax payable'));
  if (useTax > 0) lines.push(line('Use Tax Expense', useTax, 0, 'Accrue consumer use tax'));
  if (cash > 0) lines.push(line('Cash', 0, cash, 'Remit sales and use tax'));
  if (vendor > 0) lines.push(line('Vendor Compensation Income', 0, vendor, 'Timely filing vendor compensation'));
  const totalDebitCents = lines.reduce((s, row) => s + row.debitCents, 0);
  const totalCreditCents = lines.reduce((s, row) => s + row.creditCents, 0);
  if (totalDebitCents !== totalCreditCents) fail('INVALID_AMOUNT', 'GL remittance journal does not balance.');
  return {
    schema: 'sovereign.accounting.aje.v1',
    date,
    memo: `Sales and use tax remittance ${ws.periodKey}`,
    lines,
    totalDebitCents,
    totalCreditCents,
  };
}
