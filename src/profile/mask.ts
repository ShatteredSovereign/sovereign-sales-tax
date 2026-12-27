/** EIN, TIN, and state-account masking helpers. Never logs a full identifier. */

const VISIBLE_TAIL = 4;

/** Strips punctuation from an EIN-like value. */
export function einDigits(raw: string): string {
  return raw.replaceAll(/\D/g, '');
}

/** Masks an EIN or TIN as `**-***XXXX`. Empty input stays empty. */
export function maskEin(raw: string): string {
  const digits = einDigits(raw);
  if (digits.length === 0) return '';
  if (digits.length < VISIBLE_TAIL) return '**-***XXXX';
  return `**-***${digits.slice(-VISIBLE_TAIL)}`;
}

/** Masks a state or payroll account number as `****XXXX`. */
export function maskAccountNumber(raw: string): string {
  const compact = raw.replaceAll(/[^A-Za-z0-9]/g, '');
  if (compact.length === 0) return raw.trim().length === 0 ? '' : '****';
  return `****${compact.slice(-VISIBLE_TAIL)}`;
}

function looksMasked(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.includes('*') && /^[*xX-]+[0-9A-Za-z]{0,4}$/.test(trimmed);
}

/** True when a submitted EIN is a mask placeholder rather than a new value. */
export function isMaskedEinPlaceholder(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return false;
  return looksMasked(trimmed);
}

/** True when a submitted account number is a mask placeholder. */
export function isMaskedAccountPlaceholder(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return false;
  return trimmed.startsWith('****') || looksMasked(trimmed);
}

const RESERVED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Masks every string value in an id map. */
export function maskIdMap(map: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  if (map === undefined) return out;
  for (const [key, value] of Object.entries(map)) {
    if (RESERVED_KEYS.has(key)) continue;
    out[key] = maskAccountNumber(value);
  }
  return out;
}
