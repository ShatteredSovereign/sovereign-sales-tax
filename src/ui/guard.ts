/** Host, Origin, and CSRF enforcement for sst ui requests. */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { safeUpper } from '../core/errors.ts';
import { HTTP_FORBIDDEN, sendJson } from './http.ts';
import { isAllowedHostHeader, isAllowedOriginHeader } from './loopback.ts';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_BYTES = 24;

/** Generates a per-server CSRF token. */
export function generateCsrfToken(): string {
  return randomBytes(CSRF_BYTES).toString('hex');
}

/** Constant-time CSRF comparison. */
export function isValidCsrfToken(provided: string | undefined, expected: string): boolean {
  if (provided === undefined || provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
}

/** Reads a header value when it is a single string. */
export function headerString(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function csrfFrom(req: IncomingMessage): string | undefined {
  return headerString(req.headers['x-sovereign-csrf']) ?? headerString(req.headers['x-csrf-token']);
}

/** Returns false after writing 403 when Host, Origin, or CSRF checks fail. */
export function enforceUiSecurity(
  req: IncomingMessage,
  res: ServerResponse,
  port: number,
  csrfToken: string,
): boolean {
  if (!isAllowedHostHeader(headerString(req.headers.host), port)) {
    sendJson(res, HTTP_FORBIDDEN, { error: 'Forbidden: invalid Host header' });
    return false;
  }
  if (!isAllowedOriginHeader(headerString(req.headers.origin), port)) {
    sendJson(res, HTTP_FORBIDDEN, { error: 'Forbidden: cross-origin request blocked' });
    return false;
  }
  const method = safeUpper(req.method ?? 'GET');
  if (MUTATING.has(method) && !isValidCsrfToken(csrfFrom(req), csrfToken)) {
    sendJson(res, HTTP_FORBIDDEN, { error: 'Forbidden: missing or invalid CSRF token' });
    return false;
  }
  return true;
}
