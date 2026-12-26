/** Local first-launch What's New state. Refuses vault paths. Never phones home. */
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { compareSemver, normalizeVersion } from './parse.ts';

const STATE_FILE_MODE = 0o600;
const MAX_STATE_BYTES = 4096;
const VAULT_SEGMENTS = new Set(['vault', 'vaults', '.vault', 'sovereign-vault', '.sovereign-vault']);

function isVaultPath(resolved: string): boolean {
  return resolved.split(/[\\/]/).some((segment) => VAULT_SEGMENTS.has(segment.toLowerCase()));
}

function safeStatePath(statePath: unknown): string | null {
  if (typeof statePath !== 'string' || statePath.trim() === '' || statePath.includes('\0')) return null;
  const resolved = resolve(statePath);
  return isVaultPath(resolved) ? null : resolved;
}

/** Resolve the default local state path. Override with SOVEREIGN_WHATS_NEW_STATE. */
export function resolveWhatsNewStatePath(
  env: Readonly<Record<string, string | undefined>>,
  home: string = homedir(),
): string {
  const override = env['SOVEREIGN_WHATS_NEW_STATE']?.trim();
  if (override !== undefined && override !== '') return override;
  const xdg = env['XDG_CONFIG_HOME']?.trim();
  const base = xdg !== undefined && xdg !== '' ? xdg : join(home, '.config');
  return join(base, 'sovereign-sales-tax', 'whats-new.json');
}

function readStateFile(resolved: string): string | null {
  try {
    const stat = statSync(resolved);
    if (!stat.isFile() || stat.size > MAX_STATE_BYTES) return null;
    return readFileSync(resolved, 'utf8');
  } catch {
    return null;
  }
}

/** Read the last seen version. Missing, malformed, or vault paths return null. */
export function readLastSeenVersion(statePath: unknown): string | null {
  const resolved = safeStatePath(statePath);
  if (resolved === null) return null;
  const raw = readStateFile(resolved);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as { lastSeenVersion?: unknown };
    return normalizeVersion(parsed.lastSeenVersion);
  } catch {
    return null;
  }
}

/** Persist version as seen. Returns false when the path is unsafe or the write fails. */
export function markVersionSeen(statePath: unknown, version: unknown): boolean {
  const resolved = safeStatePath(statePath);
  const normalized = normalizeVersion(version);
  if (resolved === null || normalized === null) return false;
  const payload = `${JSON.stringify({ lastSeenVersion: normalized }, null, 2)}\n`;
  const tmp = `${resolved}.tmp`;
  try {
    mkdirSync(dirname(resolved), { recursive: true });
    writeFileSync(tmp, payload, { encoding: 'utf8', mode: STATE_FILE_MODE });
    renameSync(tmp, resolved);
    return true;
  } catch {
    return false;
  }
}

/** True on first launch and after an upgrade. */
export function shouldShowWhatsNew(statePath: unknown, currentVersion: unknown): boolean {
  const current = normalizeVersion(currentVersion);
  if (current === null) return false;
  const lastSeen = readLastSeenVersion(statePath);
  if (lastSeen === null) return true;
  return compareSemver(current, lastSeen) > 0;
}
