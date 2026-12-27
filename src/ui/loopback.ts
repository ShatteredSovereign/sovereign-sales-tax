/** Loopback bind and Host/Origin checks for sst ui. */
import { fail } from '../core/errors.ts';

const LOOPBACK = new Set(['127.0.0.1', 'localhost']);
const MAX_PORT = 65_535;
export const DEFAULT_UI_HOST = '127.0.0.1';
export const DEFAULT_UI_PORT = 4176;

/** Maps localhost to 127.0.0.1 and rejects every non-loopback host. */
export function assertLoopbackHost(host: string): '127.0.0.1' {
  const normalized = host.trim().toLowerCase();
  if (!LOOPBACK.has(normalized)) {
    fail('USAGE', `sst ui refuses non-loopback host "${host}". Bind 127.0.0.1 or localhost only.`);
  }
  return '127.0.0.1';
}

/** Validates a TCP port, allowing 0 for an ephemeral bind in tests. */
export function assertUiPort(port: number): number {
  if (!Number.isInteger(port) || port < 0 || port > MAX_PORT) {
    fail('USAGE', `Port must be an integer between 0 and ${String(MAX_PORT)}.`);
  }
  return port;
}

/** True when the Host header matches the bound loopback port. */
export function isAllowedHostHeader(hostHeader: string | undefined, port: number): boolean {
  if (hostHeader === undefined) return false;
  const value = hostHeader.trim().toLowerCase();
  const suffix = `:${String(port)}`;
  return value === `127.0.0.1${suffix}` || value === `localhost${suffix}`;
}

/** True when Origin is absent or a loopback origin for this port. */
export function isAllowedOriginHeader(originHeader: string | undefined, port: number): boolean {
  if (originHeader === undefined || originHeader.trim() === '') return true;
  const value = originHeader.trim().toLowerCase();
  const suffix = `:${String(port)}`;
  return value === `http://127.0.0.1${suffix}` || value === `http://localhost${suffix}`;
}
