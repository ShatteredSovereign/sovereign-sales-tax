/** sst license status | sst license activate <key> — offline Ed25519, zero phone-home. */
import { defaultStoreDir } from '../store/vault.ts';
import { activateLicenseKey, getActiveLicenseStatus, type ActiveLicenseStatus } from '../support/license-store.ts';
import { resolveLicensePublicKey } from '../support/license-public-key.ts';
import { CliUsageError, emit, optionalFlag, type CliIo } from './parse.ts';

function licenseDir(flags: ReadonlyMap<string, string | true>): string {
  return optionalFlag(flags, 'dir') ?? defaultStoreDir(process.cwd());
}

function publicKeyOf(flags: ReadonlyMap<string, string | true>): string | null {
  return resolveLicensePublicKey(optionalFlag(flags, 'public-key-file'), process.env['SOVEREIGN_LICENSE_PUBLIC_KEY']);
}

function statusText(status: ActiveLicenseStatus): string {
  return [
    `status: ${status.status}`,
    `tier: ${status.tier}`,
    `licenseType: ${status.licenseType}`,
    `entitledThrough: ${status.entitledThrough ?? 'null'}`,
    `snapshotBranch: ${status.snapshotBranch ?? 'null'}`,
    `productSku: ${status.productSku ?? 'null'}`,
    `keyFingerprint: ${status.keyFingerprint ?? 'null'}`,
    `perpetualFallbackGuaranteed: ${String(status.perpetualFallbackGuaranteed)}`,
    `notice: ${status.notice}`,
  ].join('\n');
}

function printStatus(flags: ReadonlyMap<string, string | true>, io: CliIo, status: ActiveLicenseStatus): number {
  emit(io, flags.get('json') === true, status, statusText(status));
  return status.status === 'tampered' ? 1 : 0;
}

function requirePublicKey(flags: ReadonlyMap<string, string | true>): string {
  const key = publicKeyOf(flags);
  if (key === null) {
    throw new CliUsageError('Ed25519 license public key is required (--public-key-file, SOVEREIGN_LICENSE_PUBLIC_KEY, or the embedded key).');
  }
  return key;
}

function cmdStatus(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const status = getActiveLicenseStatus(licenseDir(flags), publicKeyOf(flags), optionalFlag(flags, 'as-of'));
  return printStatus(flags, io, status);
}

function cmdActivate(flags: ReadonlyMap<string, string | true>, io: CliIo, licenseKey: string | undefined): number {
  if (licenseKey === undefined || licenseKey.trim() === '') {
    throw new CliUsageError('Usage: sst license activate <key>');
  }
  const status = activateLicenseKey(licenseDir(flags), licenseKey, requirePublicKey(flags));
  return printStatus(flags, io, status);
}

/** Dispatches `sst license status` and `sst license activate <key>`. */
export function cmdLicense(
  flags: ReadonlyMap<string, string | true>,
  io: CliIo,
  positionals: readonly string[] = [],
): number {
  const action = positionals[0] ?? 'status';
  if (action === 'status') return cmdStatus(flags, io);
  if (action === 'activate') return cmdActivate(flags, io, positionals[1]);
  throw new CliUsageError('Usage: sst license status | sst license activate <key>');
}
