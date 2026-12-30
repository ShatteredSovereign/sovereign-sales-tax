/** Attach Louisiana parish slug and default domicile to imported rows. */
import { fail, safeUpper } from '../core/errors.ts';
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

function chosenCodeForParish(
  parishSlug: string,
  chosen: { readonly parish?: string; readonly domicile?: string },
): string | undefined {
  if (chosen.domicile === undefined || chosen.domicile.trim() === '') return undefined;
  if (chosen.parish === undefined || chosen.parish.trim() === '') return chosen.domicile.trim();
  return getLouisianaParish(chosen.parish).slug === parishSlug ? chosen.domicile.trim() : undefined;
}

function namedDomicileCode(
  parish: ReturnType<typeof getLouisianaParish>,
  row: { parish?: string; domicileCode?: string },
): string | undefined {
  if (row.domicileCode !== undefined || row.parish === undefined) return undefined;
  return findLouisianaDomicile(parish, row.parish)?.domicileCode;
}

function soleDomicileCode(parish: ReturnType<typeof getLouisianaParish>): string | undefined {
  return parish.domiciles.length === 1 ? parish.domiciles[0]?.domicileCode : undefined;
}

function assertParishDomicile(parish: ReturnType<typeof getLouisianaParish>, code: string | undefined): string {
  if (code === undefined) fail('INVALID_INPUT', `Choose a filing location for ${parish.name}.`);
  if (!findLouisianaDomicile(parish, code)) fail('UNSUPPORTED_DOMICILE', `Unknown filing location ${code} in ${parish.name}.`);
  return code;
}

function resolveChosenCode(
  parish: ReturnType<typeof getLouisianaParish>,
  row: { parish?: string; domicileCode?: string },
  chosen: { readonly parish?: string; readonly domicile?: string },
): string {
  const code = row.domicileCode ?? namedDomicileCode(parish, row) ?? chosenCodeForParish(parish.slug, chosen) ?? soleDomicileCode(parish);
  return assertParishDomicile(parish, code);
}

/** Fills a named city domicile, or a user-chosen location. Does not apply a silent parish default. */
export function withChosenDomicile<T extends { parish?: string; domicileCode?: string; destinationState?: string }>(
  row: T,
  chosen: { readonly parish?: string; readonly domicile?: string } = {},
): T {
  if (skipDomicile(row) || row.parish === undefined) return row;
  const parish = getLouisianaParish(row.parish);
  return { ...row, parish: parish.slug, domicileCode: resolveChosenCode(parish, row, chosen) };
}
