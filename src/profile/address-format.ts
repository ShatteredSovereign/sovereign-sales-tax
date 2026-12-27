/** Human-readable formatting for sovereign.entity-profile.v1 address values. */
import { isRecord } from './safe.ts';

function addrText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value.trim();
  return clean.length === 0 ? undefined : clean;
}

function cityLine(
  city: string | undefined,
  state: string | undefined,
  postal: string | undefined,
): string | undefined {
  const region = [state, postal].filter((part) => part !== undefined).join(' ');
  const parts = [city, region.length === 0 ? undefined : region].filter((part) => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(', ');
}

function structuredAddress(address: Record<string, unknown>): string {
  const line1 = addrText(address['line1']) ?? addrText(address['street']);
  const locality = cityLine(
    addrText(address['city']),
    addrText(address['state']),
    addrText(address['postalCode']) ?? addrText(address['zip']),
  );
  const country = addrText(address['country']);
  const parts = [line1, addrText(address['line2']), locality];
  if (country !== undefined && country.toUpperCase() !== 'US') parts.push(country);
  return parts.filter((part) => part !== undefined).join(', ');
}

/** Formats a string or structured address for UI display. */
export function formatProfileAddress(address: unknown): string {
  if (typeof address === 'string') return address;
  if (!isRecord(address)) return '';
  return structuredAddress(address);
}
