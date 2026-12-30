/** Public library API for sovereign-sales-tax. */
export { PACKAGE_NAME, PACKAGE_VERSION, TABLE_VERSION, TOOL_RELEASE_DATE } from './version.ts';
export {
  computeChangelogDelta,
  formatChangelogDelta,
  markVersionSeen,
  readLastSeenVersion,
  shouldShowWhatsNew,
} from './changelog/index.ts';
export { applyRatePpm, formatCents, percentToPpm, ppmToPercent } from './core/money.ts';
export { computeLineTaxCents, listLouisianaParishes, listStateRates, resolveRate } from './rates/index.ts';
export { evaluateNexus, evaluateNexusState, inclusionFor, NEXUS_STATUS_ALIASES } from './nexus/index.ts';
export { evaluateExemption } from './certificates/index.ts';
export { initClientStore, loadClientStore, rolloverClientYear, exportClientArchive } from './store/index.ts';
export { prepareReturn, worksheetToMarkdown } from './returns/index.ts';
export { DEFAULT_GL_ACCOUNTS, exportGlRemittance, exportGlSalesInvoice, exportGlUseTaxAccrual } from './bridge/index.ts';
export {
  ENTITY_PROFILE_SCHEMA,
  loadEntityProfileIfPresent,
  parseEntityProfile,
  saveEntityProfile,
  serializeEntityProfile,
} from './profile/index.ts';
export type { EntityProfile } from './profile/index.ts';
export { startSalesTaxUiServer } from './ui/index.ts';
export {
  activateLicenseKey,
  EMBEDDED_LICENSE_PUBLIC_KEY,
  getActiveLicenseStatus,
  isVersionEntitled,
  resolveLicensePublicKey,
  verifyLicenseEntitlement,
} from './support/index.ts';
export type { ActiveLicenseStatus, LicenseEntitlement } from './support/index.ts';
