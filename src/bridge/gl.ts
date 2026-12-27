/**
 * Balanced integer-cent GL journals for sovereign-accounting import.
 * Default Spec G accounts: Cash 1000, State Sales Tax Payable 2150,
 * Local/Parish Sales Tax Payable 2155, Use Tax Payable 2160,
 * Vendor Compensation Income 4190, Other Income 4900.
 */
import { fail } from '../core/errors.ts';
import type { ReturnWorksheet } from '../returns/types.ts';

/** Configurable chart-of-accounts map used by JE-1, JE-2, and JE-3. */
export interface GlAccountMap {
  readonly cash: string;
  readonly stateSalesTaxPayable: string;
  readonly localSalesTaxPayable: string;
  readonly useTaxPayable: string;
  readonly vendorCompensationIncome: string;
  readonly otherIncome: string;
  readonly salesRevenue: string;
  readonly useTaxExpense: string;
  readonly inventory: string;
  readonly penaltyExpense: string;
}

const GL_CASH = '1000';
const GL_STATE_SALES_TAX_PAYABLE = '2150';
const GL_LOCAL_SALES_TAX_PAYABLE = '2155';
const GL_USE_TAX_PAYABLE = '2160';
const GL_VENDOR_COMP_INCOME = '4190';
const GL_OTHER_INCOME = '4900';
const GL_SALES_REVENUE = '4000';
const GL_USE_TAX_EXPENSE = '6100';
const GL_INVENTORY = '1400';
const GL_PENALTY_EXPENSE = '6910';

/** Spec G / Sovereign Accounting default chart of accounts. */
export const DEFAULT_GL_ACCOUNTS: GlAccountMap = {
  cash: GL_CASH,
  stateSalesTaxPayable: GL_STATE_SALES_TAX_PAYABLE,
  localSalesTaxPayable: GL_LOCAL_SALES_TAX_PAYABLE,
  useTaxPayable: GL_USE_TAX_PAYABLE,
  vendorCompensationIncome: GL_VENDOR_COMP_INCOME,
  otherIncome: GL_OTHER_INCOME,
  salesRevenue: GL_SALES_REVENUE,
  useTaxExpense: GL_USE_TAX_EXPENSE,
  inventory: GL_INVENTORY,
  penaltyExpense: GL_PENALTY_EXPENSE,
};

/** One debit or credit line in a balanced adjusting journal entry. */
export interface AjeLine {
  readonly account: string;
  readonly debitCents: number;
  readonly creditCents: number;
  readonly memo: string;
}

/** Balanced sovereign.accounting.aje.v1 journal ready for import. */
export interface AccountingAje {
  readonly schema: 'sovereign.accounting.aje.v1';
  readonly date: string;
  readonly memo: string;
  readonly lines: readonly AjeLine[];
  readonly totalDebitCents: number;
  readonly totalCreditCents: number;
}

function accountsOf(override: Partial<GlAccountMap> | undefined): GlAccountMap {
  return override === undefined ? DEFAULT_GL_ACCOUNTS : { ...DEFAULT_GL_ACCOUNTS, ...override };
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
  readonly accounts?: Partial<GlAccountMap>;
}): AccountingAje {
  const gl = accountsOf(input.accounts);
  const cash = input.taxableSalesCents + input.stateTaxCents + input.localTaxCents;
  const lines: AjeLine[] = [];
  pushIf(lines, line(gl.cash, cash, 0, 'Collect sales invoice'));
  pushIf(lines, line(gl.salesRevenue, 0, input.taxableSalesCents, 'Sales revenue'));
  pushIf(lines, line(gl.stateSalesTaxPayable, 0, input.stateTaxCents, 'State sales tax payable'));
  pushIf(lines, line(gl.localSalesTaxPayable, 0, input.localTaxCents, 'Local/parish sales tax payable'));
  return seal(input.date, 'JE-1 Sales Invoice Tax Collection', lines);
}

/** JE-2 Use Tax Accrual: capitalize or expense the purchase and credit use tax payable. */
export function exportGlUseTaxAccrual(input: {
  readonly date: string;
  readonly purchaseCents: number;
  readonly stateUseTaxCents: number;
  readonly localUseTaxCents: number;
  readonly capitalize?: boolean;
  readonly accounts?: Partial<GlAccountMap>;
}): AccountingAje {
  const gl = accountsOf(input.accounts);
  const useTax = input.stateUseTaxCents + input.localUseTaxCents;
  const asset = input.capitalize === true ? gl.inventory : gl.useTaxExpense;
  const lines: AjeLine[] = [];
  pushIf(lines, line(asset, input.purchaseCents + useTax, 0, input.capitalize === true ? 'Capitalize purchase and use tax' : 'Expense purchase and use tax'));
  pushIf(lines, line(gl.cash, 0, input.purchaseCents, 'Pay vendor for taxable purchase'));
  pushIf(lines, line(gl.useTaxPayable, 0, useTax, 'Use tax payable'));
  return seal(input.date, 'JE-2 Use Tax Accrual', lines);
}

function remittanceCash(ws: ReturnWorksheet): number {
  return ws.stateTaxCents + ws.localTaxCents + ws.useTaxCents - ws.vendorCompensationCents + ws.penaltyCents;
}

/** JE-3 remittance: relieve 2150 + 2155 + 2160 and credit cash + vendor compensation. Never debits use-tax expense. */
export function exportGlRemittance(
  ws: ReturnWorksheet,
  date: string,
  accounts?: Partial<GlAccountMap>,
): AccountingAje {
  const gl = accountsOf(accounts);
  const cash = remittanceCash(ws);
  if (cash < 0) fail('INVALID_AMOUNT', 'Vendor compensation exceeds tax due.');
  const lines: AjeLine[] = [];
  pushIf(lines, line(gl.stateSalesTaxPayable, ws.stateTaxCents, 0, 'Relieve state sales tax payable'));
  pushIf(lines, line(gl.localSalesTaxPayable, ws.localTaxCents, 0, 'Relieve local/parish sales tax payable'));
  pushIf(lines, line(gl.useTaxPayable, ws.useTaxCents, 0, 'Relieve use tax payable'));
  pushIf(lines, line(gl.penaltyExpense, ws.penaltyCents, 0, 'Delinquent filing or payment penalty'));
  pushIf(lines, line(gl.cash, 0, cash, 'Remit state, local, and use tax'));
  pushIf(lines, line(gl.vendorCompensationIncome, 0, ws.vendorCompensationCents, 'Timely filing and payment vendor compensation'));
  return seal(date, `JE-3 Sales and use tax remittance ${ws.periodKey}`, lines);
}
