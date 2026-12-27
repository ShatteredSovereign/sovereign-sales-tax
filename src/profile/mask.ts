/** EIN masking helpers for UI and logs. Never logs a full EIN. */

const EIN_DIGITS = 9;
const VISIBLE_TAIL = 4;

/** Strips punctuation from an EIN-like value. */
export function einDigits(raw: string): string {
  return raw.replaceAll(/\D/g, '');
}

/** Masks an EIN, leaving only the last four digits when present. */
export function maskEin(raw: string): string {
  const digits = einDigits(raw);
  if (digits.length === 0) return '';
  if (digits.length <= VISIBLE_TAIL) return '*'.repeat(digits.length);
  const hidden = Math.max(EIN_DIGITS, digits.length) - VISIBLE_TAIL;
  return `${'*'.repeat(hidden)}${digits.slice(-VISIBLE_TAIL)}`;
}

/** True when a submitted EIN is a mask placeholder rather than a new value. */
export function isMaskedEinPlaceholder(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return false;
  return /^[*xX-]+[0-9]{0,4}$/.test(trimmed) && trimmed.includes('*');
}
