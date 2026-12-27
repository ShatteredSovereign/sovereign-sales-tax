/** Offline Ed25519 license verification and Sales Tax entitlement gating. */
export {
  isIsoDate,
  isVersionEntitled,
  loadLicensePublicKey,
  verifyLicenseEntitlement,
} from './licensing.ts';
export type {
  EntitlementTier,
  LicenseEntitlement,
  LicenseType,
  LicenseVerifyResult,
  PaidLicenseType,
  VersionEntitlement,
} from './licensing.ts';
export { activateLicenseKey, getActiveLicenseStatus, PERPETUAL_FALLBACK_NOTICE } from './license-store.ts';
export type { ActiveLicenseStatus } from './license-store.ts';
export { EMBEDDED_LICENSE_PUBLIC_KEY, resolveLicensePublicKey } from './license-public-key.ts';
export { salesTaxGateFailure, skuCoversSalesTax, updateWindowThrough } from './product-entitlement.ts';
