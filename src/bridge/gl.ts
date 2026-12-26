/** Balanced integer-cent GL journals for sovereign-accounting import. */
import { fail } from '../core/errors.ts';
import type { ReturnWorksheet } from '../returns/types.ts';

export const GL_CASH = '1010';
export const GL_STATE_SALES_TAX_PAYABLE = '2210';
export const GL_LOCAL_SALES_TAX_PAYABLE = '2220';
export const GL_USE_TAX_PAYABLE = '2230';
export const GL_VENDOR_COMP_INCOME = '4910';
export const GL_SALES_REVENUE = '4000';
export const GL_USE_TAX_EXPENSE = '6100';
export const GL_INVENTORY = '1400';
export const GL_PENALTY_EXPENSE = '6910';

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

function pushIf(lines: AjeLine[], entry: AjeLine): void {
  if (entry.debitCents === 0 && entry.creditCents === 0) return;
  lines.push(entry);
}

function seal(date: string, memo: string, lines: readonly AjeLine[]): AccountingAje {
  const totalDebitCents = lines.reduce((s, row) => s + row.debitCents, 0);
  const totalCreditCents = lines.reduce((s, row) => s + row.creditCents, 0);
  if (totalDebitCents !== totalCreditCents) fail('INVALID_AMOUNT', 'GL journal does not balance.');
  return { schema: 'sovereign.accounting.aje.v1', date, memo, lines, totalDebitCents, totalCreditCents };
}

/** JE-1 Sales Invoice Tax Collection: cash/AR, revenue, state and local tax payable. */
export function exportGlSalesInvoice(input: {
  readonly date: string;
  readonly taxableSalesCents: number;
  readonly stateTaxCents: number;
  readonly localTaxCents: number;
}): AccountingAje {
  const cash = input.taxableSalesCents + input.stateTaxCents + input.localTaxCents;
  const lines: AjeLine[] = [];
  pushIf(lines, line(GL_CASH, cash, 0, 'Collect sales invoice'));
  pushIf(lines, line(GL_SALES_REVENUE, 0, input.taxableSalesCents, 'Sales revenue'));
  pushIf(lines, line(GL_STATE_SALES_TAX_PAYABLE, 0, input.stateTaxCents, 'State sales tax payable'));
  pushIf(lines, line(GL_LOCAL_SALES_TAX_PAYABLE, 0, input.localTaxCents, 'Local/parish sales tax payable'));
  return seal(input.date, 'JE-1 Sales Invoice Tax Collection', lines);
}

/** JE-2 Use Tax Accrual: capitalize or expense the purchase and credit use tax payable. */
export function exportGlUseTaxAccrual(input: {
  readonly date: string;
  readonly purchaseCents: number;
  readonly stateUseTaxCents: number;
  readonly localUseTaxCents: number;
  readonly capitalize?: boolean;
}): AccountingAje {
  const useTax = input.stateUseTaxCents + input.localUseTaxCents;
  const asset = input.capitalize === true ? GL_INVENTORY : GL_USE_TAX_EXPENSE;
  const lines: AjeLine[] = [];
  pushIf(lines, line(asset, input.purchaseCents + useTax, 0, input.capitalize === true ? 'Capitalize purchase and use tax' : 'Expense purchase and use tax'));
  pushIf(lines, line(GL_CASH, 0, input.purchaseCents, 'Pay vendor for taxable purchase'));
  pushIf(lines, line(GL_USE_TAX_PAYABLE, 0, useTax, 'Use tax payable'));
  return seal(input.date, 'JE-2 Use Tax Accrual', lines);
}

function remittanceCash(ws: ReturnWorksheet): number {
  return ws.stateTaxCents + ws.stateUseTaxCents - ws.vendorCompensationCents + ws.penaltyCents;
}

/** JE-3 remittance: relieve 2210 + 2230 and credit cash + vendor compensation. Never debits use-tax expense. */
export function exportGlRemittance(ws: ReturnWorksheet, date: string): AccountingAje {
  const cash = remittanceCash(ws);
  if (cash < 0) fail('INVALID_AMOUNT', 'Vendor compensation exceeds tax due.');
  const lines: AjeLine[] = [];
  pushIf(lines, line(GL_STATE_SALES_TAX_PAYABLE, ws.stateTaxCents, 0, 'Relieve state sales tax payable'));
  pushIf(lines, line(GL_USE_TAX_PAYABLE, ws.stateUseTaxCents, 0, 'Relieve use tax payable'));
  pushIf(lines, line(GL_PENALTY_EXPENSE, ws.penaltyCents, 0, 'Delinquent filing penalty'));
  pushIf(lines, line(GL_CASH, 0, cash, 'Remit state sales and use tax'));
  pushIf(lines, line(GL_VENDOR_COMP_INCOME, 0, ws.vendorCompensationCents, 'Timely filing vendor compensation'));
  return seal(date, `JE-3 Sales and use tax remittance ${ws.periodKey}`, lines);
}
