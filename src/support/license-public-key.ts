/**
 * Resolves the Ed25519 license verification public key. The public key is not
 * a secret. Resolution never contacts a server.
 */
import { readRegularFileUtf8 } from '../store/atomic.ts';

/**
 * Production public key embedded at release. Empty until the Infinite Systems
 * signing key is published to the desktop/CLI apps; tests and operators supply
 * the key through the environment or `--public-key-file`.
 */
export const EMBEDDED_LICENSE_PUBLIC_KEY = '';

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function fromFile(path: string | undefined): string | undefined {
  if (path === undefined) return undefined;
  try {
    return nonEmpty(readRegularFileUtf8(path));
  } catch {
    // intentional-fallback: an unreadable public-key file means verification cannot proceed.
    return undefined;
  }
}

/** Loads the verification public key from a file, a caller-supplied env value, or the embedded constant. */
export function resolveLicensePublicKey(publicKeyFile?: string, envValue?: string): string | null {
  return fromFile(publicKeyFile) ?? nonEmpty(envValue) ?? nonEmpty(EMBEDDED_LICENSE_PUBLIC_KEY) ?? null;
}
