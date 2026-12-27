/** Attach Louisiana parish slug and default domicile to imported rows. */
import { safeUpper } from '../core/errors.ts';
import { findLouisianaDomicile, getLouisianaParish } from './lookup.ts';

function skipDomicile(row: { parish?: string; destinationState?: string }): boolean {
  if (row.parish === undefined || row.parish.trim() === '') return true;
  return row.destinationState !== undefined && safeUpper(row.destinationState) !== 'LA';
}

function domicileCodeOf(existing: string | undefined, named: string | undefined, fallback: string): string {
  return existing ?? named ?? fallback;
}

/** Fills parish slug and domicileCode when a Louisiana parish or city is present. */
export function withDefaultDomicile<T extends { parish?: string; domicileCode?: string; destinationState?: string }>(
  row: T,
): T {
  if (skipDomicile(row) || row.parish === undefined) return row;
  const parish = getLouisianaParish(row.parish);
  const named = row.domicileCode === undefined ? findLouisianaDomicile(parish, row.parish)?.domicileCode : undefined;
  return {
    ...row,
    parish: parish.slug,
    domicileCode: domicileCodeOf(row.domicileCode, named, parish.defaultDomicileCode),
  };
}
