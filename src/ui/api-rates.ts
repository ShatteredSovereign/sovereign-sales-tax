/** Rate lookup payload for the local UI Rate Lookup tab. */
import type { IncomingMessage } from 'node:http';
import { fail, safeUpper } from '../core/errors.ts';
import { findLouisianaDomicile, getLouisianaParish, resolveRate } from '../rates/lookup.ts';

function queryOf(req: IncomingMessage, key: string): string {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  return url.searchParams.get(key)?.trim() ?? '';
}

function requireChosenLocation(state: string, parish: string, domicile: string): void {
  if (state !== 'LA' || parish === '' || domicile !== '') return;
  const record = getLouisianaParish(parish);
  if (findLouisianaDomicile(record, parish) !== undefined || record.domiciles.length <= 1) return;
  fail('INVALID_INPUT', `Choose a filing location for ${record.name}.`);
}

/** Lists filing locations for one Louisiana parish or city. */
export function parishLocationsPayload(req: IncomingMessage): unknown {
  const parish = queryOf(req, 'parish');
  if (parish === '') fail('INVALID_INPUT', 'Enter a parish or city to list filing locations.');
  const record = getLouisianaParish(parish);
  const named = findLouisianaDomicile(record, parish);
  return {
    parish: record.slug,
    name: record.name,
    suggestedCode: named?.domicileCode ?? (record.domiciles.length === 1 ? record.domiciles[0]?.domicileCode : ''),
    locations: record.domiciles.map((row) => ({ code: row.domicileCode, name: row.name })),
  };
}

/** Resolves a state/parish rate from query parameters. */
export function rateLookupPayload(req: IncomingMessage): unknown {
  const state = safeUpper(queryOf(req, 'state') || 'LA') || 'LA';
  const parish = queryOf(req, 'parish');
  const domicile = queryOf(req, 'domicile');
  const date = queryOf(req, 'date') || '2026-06-15';
  requireChosenLocation(state, parish, domicile);
  return resolveRate({
    state,
    date,
    ...(parish === '' ? {} : { parish }),
    ...(domicile === '' ? {} : { domicileCode: domicile }),
  });
}
