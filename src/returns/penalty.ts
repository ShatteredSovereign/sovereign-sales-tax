/** Louisiana delinquent penalty: 5% per 30-day period, max 25% (La. R.S. 47:1602). */
import { assertIsoDate, daysBetween } from '../core/dates.ts';
import { fail } from '../core/errors.ts';
import { applyRatePpm, assertSafeCents } from '../core/money.ts';

const PERIOD_DAYS = 30;
const MAX_PERIODS = 5;
const RATE_PPM_PER_PERIOD = 50_000;

/** Filing, payment, and due dates used to compute days late. */
export interface DelinquencyInput {
  readonly dueDate?: string;
  readonly filedDate?: string;
  readonly paidDate?: string;
  readonly daysLate?: number;
}

function daysAfterDue(dueDate: string, eventDate: string): number {
  const days = daysBetween(dueDate, eventDate);
  return days > 0 ? days : 0;
}

function explicitDaysLate(daysLate: number | undefined): number {
  if (daysLate === undefined) return 0;
  if (!Number.isInteger(daysLate) || daysLate < 0) {
    fail('INVALID_INPUT', 'daysLate must be a non-negative integer.');
  }
  return daysLate > 0 ? daysLate : 0;
}

function filingDaysFromDates(input: DelinquencyInput): number {
  if (input.dueDate === undefined || input.filedDate === undefined) return 0;
  return daysAfterDue(assertIsoDate(input.dueDate, 'dueDate'), assertIsoDate(input.filedDate, 'filedDate'));
}

function filingDaysLate(input: DelinquencyInput): number {
  const fromDates = filingDaysFromDates(input);
  const explicit = explicitDaysLate(input.daysLate);
  return explicit > fromDates ? explicit : fromDates;
}

function paymentDaysLate(input: DelinquencyInput): number {
  if (input.paidDate === undefined) return 0;
  if (input.dueDate === undefined) fail('INVALID_INPUT', 'paidDate requires dueDate.');
  return daysAfterDue(assertIsoDate(input.dueDate, 'dueDate'), assertIsoDate(input.paidDate, 'paidDate'));
}

/** Resolves days late from filing dates, payment date, or an explicit count. */
export function resolveDaysLate(input: DelinquencyInput): number {
  const filing = filingDaysLate(input);
  const payment = paymentDaysLate(input);
  return filing > payment ? filing : payment;
}

/** True when paidDate is on or before dueDate. Omitted paidDate preserves prior timely behavior. */
export function paymentIsTimely(input: DelinquencyInput): boolean {
  if (input.paidDate === undefined) return true;
  return paymentDaysLate(input) === 0;
}

/** Number of 30-day penalty periods, capped at 5. */
export function penaltyPeriods(daysLate: number): number {
  if (!Number.isInteger(daysLate) || daysLate < 0) {
    fail('INVALID_INPUT', 'daysLate must be a non-negative integer.');
  }
  if (daysLate <= 0) return 0;
  const periods = Math.ceil(daysLate / PERIOD_DAYS);
  return periods > MAX_PERIODS ? MAX_PERIODS : periods;
}

/** Penalty cents on unpaid tax. Zero when timely. */
export function computeDelinquentPenaltyCents(unpaidTaxCents: number, daysLate: number): number {
  const periods = penaltyPeriods(daysLate);
  if (periods === 0) return 0;
  const base = unpaidTaxCents > 0 ? unpaidTaxCents : 0;
  return applyRatePpm(assertSafeCents(base, 'unpaidTaxCents'), periods * RATE_PPM_PER_PERIOD, 'half-up');
}

const TX_LATE_PPM = 50_000;
const TX_LATE_OVER_30_PPM = 100_000;
const TX_SECOND_TIER_DAYS = 30;

/** Texas Tax Code §151.703: 5% for 1-30 days late, 10% after 30 days. */
export function computeTexasPenaltyCents(unpaidTaxCents: number, daysLate: number): number {
  if (!Number.isInteger(daysLate) || daysLate < 0) {
    fail('INVALID_INPUT', 'daysLate must be a non-negative integer.');
  }
  if (daysLate <= 0) return 0;
  const base = unpaidTaxCents > 0 ? unpaidTaxCents : 0;
  const rate = daysLate > TX_SECOND_TIER_DAYS ? TX_LATE_OVER_30_PPM : TX_LATE_PPM;
  return applyRatePpm(assertSafeCents(base, 'unpaidTaxCents'), rate, 'half-up');
}

/**
 * Statutory late-filing penalty for a supported state.
 * Louisiana uses La. R.S. 47:1602. Texas uses Tax Code §151.703.
 * Other states use the 5% / 10% late-filing schedule.
 */
export function computeReturnPenaltyCents(state: string, unpaidTaxCents: number, daysLate: number): number {
  if (state === 'LA') return computeDelinquentPenaltyCents(unpaidTaxCents, daysLate);
  return computeTexasPenaltyCents(unpaidTaxCents, daysLate);
}

/** When a return is marked untimely with no measured delay, treat it as one day late. */
export function daysLateForFiling(timely: boolean, daysLate: number): number {
  if (daysLate > 0) return daysLate;
  return timely ? 0 : 1;
}
