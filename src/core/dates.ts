/** ISO calendar-date helpers. Dates are YYYY-MM-DD strings with no timezone conversion. */
import { fail } from './errors.ts';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns true when value is a real Gregorian YYYY-MM-DD date. */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

/** Validates and returns an ISO date string. */
export function assertIsoDate(value: string, label: string): string {
  if (!isIsoDate(value)) fail('INVALID_DATE', `${label} must be a valid YYYY-MM-DD date.`);
  return value;
}

/** Compares two ISO dates: negative if a < b, zero if equal, positive if a > b. */
export function compareIsoDate(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Adds calendar months to an ISO date, clamping the day to the target month length. */
export function addCalendarMonths(iso: string, months: number): string {
  assertIsoDate(iso, 'date');
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const total = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const clamped = Math.min(day, lastDay);
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
}

/** Subtracts 12 calendar months from an ISO date (rolling 12-month window start, exclusive of as-of). */
export function rollingTwelveMonthStart(asOf: string): string {
  return addCalendarMonths(asOf, -12);
}

/** Returns YYYY-01-01 for the calendar year of an ISO date. */
export function calendarYearStart(asOf: string): string {
  assertIsoDate(asOf, 'asOf');
  return `${asOf.slice(0, 4)}-01-01`;
}

/** Returns true when date is inside [start, end] inclusive. */
export function dateInRange(date: string, start: string, end: string): boolean {
  return compareIsoDate(date, start) >= 0 && compareIsoDate(date, end) <= 0;
}
