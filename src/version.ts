/**
 * Package identity baked into CLI --version, archive metadata, and update checks.
 */

/** npm package name. */
export const PACKAGE_NAME = 'sovereign-sales-tax';
/** Published semver for this build. */
export const PACKAGE_VERSION = '0.1.1';
/** Rate and nexus table stamp. */
export const TABLE_VERSION = '2026.12.26';
/** ISO date of this tool release, used by offline update hints. */
export const TOOL_RELEASE_DATE = '2026-12-26';

/** Structured package identity used by CLI banners and archives. */
export interface PackageIdentity {
  readonly name: string;
  readonly version: string;
  readonly tableVersion: string;
  readonly released: string;
}

/** Returns the baked package identity. */
export function packageIdentity(): PackageIdentity {
  return {
    name: PACKAGE_NAME,
    version: PACKAGE_VERSION,
    tableVersion: TABLE_VERSION,
    released: TOOL_RELEASE_DATE,
  };
}

/** CLI --version banner. */
export function packageBanner(): string {
  const identity = packageIdentity();
  return `${identity.name} ${identity.version}`;
}

/** True when value matches the baked package version. */
export function isCurrentPackageVersion(value: string): boolean {
  return value.trim() === PACKAGE_VERSION;
}

/** Human-readable table and release stamp. */
export function tableReleaseLabel(): string {
  const identity = packageIdentity();
  return `${identity.tableVersion} (${identity.released})`;
}
