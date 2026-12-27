/** Local What's New, check-update, and offline license payloads for the UI. */
import { computeChangelogDelta } from '../changelog/delta.ts';
import { formatChangelogDelta } from '../changelog/format.ts';
import { readLocalChangelogMarkdown } from '../changelog/load.ts';
import { fail } from '../core/errors.ts';
import { EMBEDDED_LICENSE_PUBLIC_KEY } from '../support/license-public-key.ts';
import { activateLicenseKey, getActiveLicenseStatus } from '../support/license-store.ts';
import { checkForUpdate } from '../updates/check-update.ts';
import { PACKAGE_NAME, PACKAGE_VERSION } from '../version.ts';
import type { UiRequestBody } from './http.ts';
import { resolveUiStoreDir } from './workspace.ts';

function localMarkdown(): string {
  return readLocalChangelogMarkdown(undefined, process.cwd()) ?? '';
}

/** Local changelog delta from 0.0.0 through the current package version. */
export function whatsNewPayload(): unknown {
  const delta = computeChangelogDelta(localMarkdown(), '0.0.0', PACKAGE_VERSION);
  return {
    version: PACKAGE_VERSION,
    delta,
    text: formatChangelogDelta(delta, 'text'),
  };
}

/** Manual npm check plus the local changelog delta. Never installs. */
export async function checkUpdatePayload(): Promise<unknown> {
  const result = await checkForUpdate({ packageName: PACKAGE_NAME, currentVersion: PACKAGE_VERSION });
  const toVersion = result.latestVersion ?? PACKAGE_VERSION;
  const delta = computeChangelogDelta(localMarkdown(), PACKAGE_VERSION, toVersion);
  return { ...result, changelogDelta: delta, text: formatChangelogDelta(delta, 'text') };
}

/** Re-verified PII-free license status for the License & Updates panel. */
export function licenseStatusPayload(dir: string, publicKey: string | null): unknown {
  const status = getActiveLicenseStatus(resolveUiStoreDir(dir), publicKey);
  return { ...status, publicKey: publicKey ?? EMBEDDED_LICENSE_PUBLIC_KEY };
}

function licenseKeyOf(body: UiRequestBody): string {
  const value = body['licenseKey'];
  return typeof value === 'string' ? value : '';
}

/** Activates a signed SOV1 key offline and returns the re-verified status. */
export function activateLicensePayload(dir: string, body: UiRequestBody, publicKey: string | null): unknown {
  if (publicKey === null) fail('NOT_ALLOWED', 'Ed25519 license public key is not configured.');
  return activateLicenseKey(resolveUiStoreDir(dir), licenseKeyOf(body), publicKey);
}
