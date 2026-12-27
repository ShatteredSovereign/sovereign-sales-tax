/**
 * Offline Ed25519 license activation store for Sovereign Sales Tax.
 * Re-verifies the signature on every read, never returns the raw key or email,
 * and keeps perpetual fallback after the update window ends.
 */
import { createHash, type KeyObject } from 'node:crypto';
import { join } from 'node:path';
import { fail } from '../core/errors.ts';
import { ensureSafeDir, readJsonOrNull, writeJsonAtomic } from '../store/atomic.ts';
import { isIsoDate } from './license-dates.ts';
import {
  readVerifiedLicenseMeta,
  salesTaxGateFailure,
  updateWindowThrough,
  type VerifiedLicenseMeta,
} from './product-entitlement.ts';
import {
  verifyLicenseEntitlement,
  type EntitlementTier,
  type LicenseEntitlement,
  type LicenseType,
} from './licensing.ts';

export const PERPETUAL_FALLBACK_NOTICE =
  'This app never phones home. After the update window, the perpetual offline fallback stays active.';

const ACTIVATION_FILE = 'license-activation.json';
const FINGERPRINT_HEX_LEN = 16;

/** PII-free license status returned to the CLI and local UI. */
export interface ActiveLicenseStatus {
  readonly status: 'community' | 'active' | 'perpetual-fallback' | 'tampered';
  readonly tier: EntitlementTier;
  readonly licenseType: LicenseType;
  readonly entitledThrough: string | null;
  readonly snapshotBranch: string | null;
  readonly productSku: string | null;
  readonly keyFingerprint: string | null;
  readonly activatedAt: string | null;
  readonly perpetualFallbackGuaranteed: true;
  readonly notice: string;
}

interface StoredActivation {
  readonly schemaVersion: '1.0.0';
  readonly licenseKey: string;
  readonly keyFingerprint: string;
  readonly activatedAt: string;
}

function fingerprintOf(licenseKey: string): string {
  return createHash('sha256').update(licenseKey.trim(), 'utf8').digest('hex').slice(0, FINGERPRINT_HEX_LEN);
}

function communityStatus(notice: string): ActiveLicenseStatus {
  return {
    status: 'community', tier: 'free', licenseType: 'community', entitledThrough: null,
    snapshotBranch: null, productSku: null, keyFingerprint: null, activatedAt: null,
    perpetualFallbackGuaranteed: true, notice,
  };
}

function tamperedStatus(reason: string): ActiveLicenseStatus {
  return { ...communityStatus(reason), status: 'tampered' };
}

function activationPath(dataDir: string): string {
  return join(ensureSafeDir(dataDir), ACTIVATION_FILE);
}

function todayIso(today: string | undefined): string {
  if (today !== undefined && isIsoDate(today)) return today;
  return new Date().toISOString().slice(0, 10);
}

function gateOrFail(key: string, entitlement: LicenseEntitlement): VerifiedLicenseMeta {
  const meta = readVerifiedLicenseMeta(key);
  if (meta === null) fail('NOT_ALLOWED', 'Offline Ed25519 license verification failed: invalid_payload');
  const gate = salesTaxGateFailure(meta, entitlement);
  if (gate !== null) fail('NOT_ALLOWED', `License key is not entitled for Sovereign Sales Tax (${gate}).`);
  return meta;
}

function verifiedKey(licenseKey: string, publicKey: string | KeyObject): {
  readonly entitlement: LicenseEntitlement;
  readonly meta: VerifiedLicenseMeta;
} {
  const trimmed = licenseKey.trim();
  if (trimmed === '') fail('INVALID_INPUT', 'License key must be a non-empty SOV1 string.');
  const verified = verifyLicenseEntitlement(trimmed, publicKey);
  if (!verified.ok) fail('NOT_ALLOWED', `Offline Ed25519 license verification failed: ${verified.reason}`);
  return { entitlement: verified.entitlement, meta: gateOrFail(trimmed, verified.entitlement) };
}

/** Verifies a signed key offline and writes the PII-free activation record. */
export function activateLicenseKey(dataDir: string, licenseKey: string, publicKey: string | KeyObject): ActiveLicenseStatus {
  const trimmed = licenseKey.trim();
  verifiedKey(trimmed, publicKey);
  const record: StoredActivation = {
    schemaVersion: '1.0.0',
    licenseKey: trimmed,
    keyFingerprint: fingerprintOf(trimmed),
    activatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(activationPath(dataDir), record);
  return getActiveLicenseStatus(dataDir, publicKey);
}

function storedKey(raw: unknown): { readonly licenseKey: string; readonly activatedAt: string | null } | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const key = typeof obj['licenseKey'] === 'string' ? obj['licenseKey'].trim() : '';
  if (key === '') return null;
  const activatedAt = typeof obj['activatedAt'] === 'string' ? obj['activatedAt'] : null;
  return { licenseKey: key, activatedAt };
}

function licensedStatus(
  fields: { readonly licenseKey: string; readonly activatedAt: string | null },
  entitlement: LicenseEntitlement,
  meta: VerifiedLicenseMeta,
  today: string,
): ActiveLicenseStatus {
  const window = updateWindowThrough(entitlement, meta);
  const lapsed = window !== null && today > window;
  const notice = lapsed
    ? `Update window ended (${window}). Perpetual offline fallback remains active forever.`
    : PERPETUAL_FALLBACK_NOTICE;
  return {
    status: lapsed ? 'perpetual-fallback' : 'active',
    tier: entitlement.tier,
    licenseType: entitlement.license_type,
    entitledThrough: window,
    snapshotBranch: entitlement.snapshot_branch,
    productSku: meta.productSku,
    keyFingerprint: fingerprintOf(fields.licenseKey),
    activatedAt: fields.activatedAt,
    perpetualFallbackGuaranteed: true,
    notice,
  };
}

/** Loads and cryptographically re-verifies the locally activated license. */
export function getActiveLicenseStatus(
  dataDir: string,
  publicKey: string | KeyObject | null,
  today?: string,
): ActiveLicenseStatus {
  const raw = readJsonOrNull(activationPath(dataDir));
  if (raw === null) return communityStatus(PERPETUAL_FALLBACK_NOTICE);
  const fields = storedKey(raw);
  if (fields === null) return tamperedStatus('Stored license activation record is malformed; re-activate with a valid SOV1 key.');
  if (publicKey === null) return tamperedStatus('Ed25519 license public key is not configured.');
  const verified = verifyLicenseEntitlement(fields.licenseKey, publicKey);
  if (!verified.ok) return tamperedStatus(`Stored license key failed offline Ed25519 verification (${verified.reason}).`);
  const meta = readVerifiedLicenseMeta(fields.licenseKey);
  if (meta === null || salesTaxGateFailure(meta, verified.entitlement) !== null) {
    return tamperedStatus('Stored license key is not entitled for Sovereign Sales Tax.');
  }
  return licensedStatus(fields, verified.entitlement, meta, todayIso(today));
}
