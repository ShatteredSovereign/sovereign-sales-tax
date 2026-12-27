/**
 * Manual opt-in update check against the public npm registry.
 * Never runs automatically on startup or in the background.
 */

/** Result of a manual npm registry version check. */
export interface CheckUpdateResult {
  readonly package: string;
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly updateAvailable: boolean;
  readonly status: 'up-to-date' | 'update-available' | 'unpublished' | 'error';
  readonly upgradeCommand?: string;
  readonly error?: string;
}

/** Injectable registry fetcher used by tests. */
export type RegistryFetcher = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const HTTP_NOT_FOUND = 404;
const REGISTRY_TIMEOUT_MS = 5000;

function parseSemver(v: string): readonly [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Returns true when latest is strictly newer than current. */
export function isNewerVersion(current: string, latest: string): boolean {
  const a = parseSemver(current);
  const b = parseSemver(latest);
  if (!a || !b) return false;
  if (b[0] !== a[0]) return b[0] > a[0];
  if (b[1] !== a[1]) return b[1] > a[1];
  return b[2] > a[2];
}

function makeErrorResult(pkg: string, currentVersion: string, error: string): CheckUpdateResult {
  return { package: pkg, currentVersion, latestVersion: null, updateAvailable: false, status: 'error', error };
}

function interpretRegistryBody(pkg: string, currentVersion: string, body: unknown): CheckUpdateResult {
  const versionField = typeof body === 'object' && body !== null && 'version' in body ? body.version : null;
  const latest = typeof versionField === 'string' ? versionField : null;
  const newer = latest !== null && isNewerVersion(currentVersion, latest);
  return {
    package: pkg,
    currentVersion,
    latestVersion: latest,
    updateAvailable: newer,
    status: newer ? 'update-available' : 'up-to-date',
    ...(newer ? { upgradeCommand: `npm install -g ${pkg}@latest` } : {}),
  };
}

/** Checks npm registry for the latest version when explicitly invoked. */
export async function checkForUpdate(options: {
  packageName: string;
  currentVersion: string;
  fetcher?: RegistryFetcher;
}): Promise<CheckUpdateResult> {
  const url = `https://registry.npmjs.org/${encodeURIComponent(options.packageName)}/latest`;
  const runFetch = options.fetcher ?? ((u: string) => fetch(u, { signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS) }));
  try {
    const res = await runFetch(url);
    if (res.status === HTTP_NOT_FOUND) {
      return {
        package: options.packageName,
        currentVersion: options.currentVersion,
        latestVersion: null,
        updateAvailable: false,
        status: 'unpublished',
      };
    }
    if (!res.ok) return makeErrorResult(options.packageName, options.currentVersion, `HTTP ${String(res.status)}`);
    return interpretRegistryBody(options.packageName, options.currentVersion, await res.json());
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return makeErrorResult(options.packageName, options.currentVersion, msg);
  }
}
