/** Product taxability. Statutory exempt services need no buyer certificate. */
import { compareIsoDate } from '../core/dates.ts';
import { safeUpper } from '../core/errors.ts';

export type TaxabilityCategory = 'tangible' | 'saas' | 'digital' | 'professional-service' | 'exempt-service';

const CATEGORIES = new Set<string>(['tangible', 'saas', 'digital', 'professional-service', 'exempt-service']);
const LA_DIGITAL_FROM = '2025-01-01';

/** Normalizes productCategory / taxability aliases. Unknown values stay taxable. */
export function normalizeTaxability(value: string | undefined): TaxabilityCategory | undefined {
  if (value === undefined) return undefined;
  const key = value.trim().toLowerCase();
  return CATEGORIES.has(key) ? (key as TaxabilityCategory) : undefined;
}

function laDigitalTaxable(date: string): boolean {
  return compareIsoDate(date, LA_DIGITAL_FROM) >= 0;
}

function laServiceExempt(category: TaxabilityCategory): boolean {
  return category === 'professional-service' || category === 'exempt-service';
}

function laDigitalExempt(category: TaxabilityCategory, date: string): boolean {
  if (category !== 'saas' && category !== 'digital') return false;
  return !laDigitalTaxable(date);
}

/** True when the line is statutorily non-taxable without a certificate. */
export function isStatutorilyExempt(input: {
  readonly state: string;
  readonly date: string;
  readonly productCategory?: string;
  readonly taxability?: string;
}): boolean {
  const category = normalizeTaxability(input.taxability ?? input.productCategory);
  if (category === undefined) return false;
  if (safeUpper(input.state) !== 'LA') return false;
  return laServiceExempt(category) || laDigitalExempt(category, input.date);
}
