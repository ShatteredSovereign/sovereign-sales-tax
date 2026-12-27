/** Rate lookup payload for the local UI Rate Lookup tab. */
import type { IncomingMessage } from 'node:http';
import { safeUpper } from '../core/errors.ts';
import { resolveRate } from '../rates/lookup.ts';

function queryOf(req: IncomingMessage, key: string): string {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  return url.searchParams.get(key)?.trim() ?? '';
}

/** Resolves a state/parish rate from query parameters. */
export function rateLookupPayload(req: IncomingMessage): unknown {
  const state = safeUpper(queryOf(req, 'state') || 'LA') || 'LA';
  const parish = queryOf(req, 'parish');
  const domicile = queryOf(req, 'domicile');
  const date = queryOf(req, 'date') || '2026-06-15';
  return resolveRate({
    state,
    date,
    ...(parish === '' ? {} : { parish }),
    ...(domicile === '' ? {} : { domicileCode: domicile }),
  });
}
