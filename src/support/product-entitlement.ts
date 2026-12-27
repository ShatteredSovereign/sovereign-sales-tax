/**
 * Sales Tax SKU and scale gating for a signature-verified Sovereign license.
 * Standalone `sovereign-sales-tax` and Full Scale Bundle keys at Business,
 * Solo CPA, and Multi-Partner Firm unlock this module. Personal/core does not.
 */
import { addCalendarMonths } from '../core/dates.ts';
import { isIsoDate } from './license-dates.ts';
import type { EntitlementTier, LicenseEntitlement } from './licensing.ts';

export const SALES_TAX_SKU = 'sovereign-sales-tax';
export const SUITE_SKU = 'sovereign-suite';
const EARLY_ADOPTER_MONTHS = 24;
const MS_PER_SECOND = 1000;

const BUNDLE_SKUS: ReadonlySet<string> = new Set([
  SUITE_SKU,
  'sovereign-suite-standard',
  'sovereign-suite-complex',
  'sovereign-suite-practice',
  'sovereign-suite-firm',
]);

const PAID_TIERS: ReadonlySet<EntitlementTier> = new Set(['standard', 'complex', 'full_practice']);

/** Non-PII fields read from a key whose signature has already been checked. */
export interface VerifiedLicenseMeta {
  readonly productSku: string;
  readonly issuedAt: number;
  readonly updatesThrough: string | null;
}

/** Why a verified key does not entitle Sovereign Sales Tax. */
export type ProductGateFailure = 'sku_not_entitled' | 'tier_not_entitled';

function payloadOf(key: string): Record<string, unknown> | null {
  const payloadPart = key.trim().split('.')[1] ?? '';
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    // intentional-fallback: a verified key with unreadable JSON is treated as missing metadata.
    return null;
  }
}

function skuOf(payload: Record<string, unknown>): string {
  const sku = payload['productSku'];
  return typeof sku === 'string' ? sku.trim().toLowerCase() : '';
}

function issuedAtOf(payload: Record<string, unknown>): number {
  const issued = payload['issuedAt'];
  return typeof issued === 'number' && Number.isSafeInteger(issued) && issued >= 0 ? issued : 0;
}

function updatesThroughOf(payload: Record<string, unknown>): string | null {
  const value = payload['updatesThrough'];
  return typeof value === 'string' && isIsoDate(value) ? value : null;
}

/** Reads SKU, issue time, and optional updates window from a signature-verified key. */
export function readVerifiedLicenseMeta(key: string): VerifiedLicenseMeta | null {
  const payload = payloadOf(key);
  if (payload === null) return null;
  const productSku = skuOf(payload);
  if (productSku === '') return null;
  return { productSku, issuedAt: issuedAtOf(payload), updatesThrough: updatesThroughOf(payload) };
}

/** True when the SKU is the Sales Tax standalone edition or a Full Scale Bundle. */
export function skuCoversSalesTax(productSku: string): boolean {
  const sku = productSku.trim().toLowerCase();
  return sku === SALES_TAX_SKU || BUNDLE_SKUS.has(sku);
}

/** Returns a gate failure, or null when the verified key entitles this module. */
export function salesTaxGateFailure(meta: VerifiedLicenseMeta, entitlement: LicenseEntitlement): ProductGateFailure | null {
  if (!skuCoversSalesTax(meta.productSku)) return 'sku_not_entitled';
  if (!PAID_TIERS.has(entitlement.tier)) return 'tier_not_entitled';
  return null;
}

function laterDay(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return b > a ? b : a;
}

function issuedDay(issuedAt: number): string | null {
  const dt = new Date(issuedAt * MS_PER_SECOND);
  return Number.isFinite(dt.getTime()) ? dt.toISOString().slice(0, 10) : null;
}

function earlyAdopterThrough(issuedAt: number): string | null {
  const day = issuedDay(issuedAt);
  return day === null ? null : addCalendarMonths(day, EARLY_ADOPTER_MONTHS);
}

/**
 * Last calendar day of included updates. Perpetual snapshots include the
 * 2-Year Early Adopter Update Guarantee; subscriptions use the paid term.
 */
export function updateWindowThrough(entitlement: LicenseEntitlement, meta: VerifiedLicenseMeta): string | null {
  let window = entitlement.entitled_through;
  window = laterDay(window, meta.updatesThrough);
  if (entitlement.license_type !== 'perpetual_snapshot') return window;
  if (entitlement.entitled_through === null && meta.updatesThrough === null) return null;
  return laterDay(window, earlyAdopterThrough(meta.issuedAt));
}
