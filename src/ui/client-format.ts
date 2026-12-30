/** Browser helpers that format addresses, dollars, and tax rates for display. */
export function clientFormatScript(): string {
  return `
function formatAddress(address) {
  if (typeof address === 'string') return address;
  if (!address || typeof address !== 'object' || Array.isArray(address)) return '';
  const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : '');
  const line1 = text(address.line1) || text(address.street);
  const region = [text(address.state), text(address.postalCode) || text(address.zip)].filter(Boolean).join(' ');
  const locality = [text(address.city), region].filter(Boolean).join(', ');
  const country = text(address.country);
  const parts = [line1, text(address.line2), locality];
  if (country && country.toUpperCase() !== 'US') parts.push(country);
  return parts.filter(Boolean).join(', ');
}
function formatUsd(cents) {
  const n = Number(cents);
  const safe = Number.isFinite(n) ? Math.trunc(n) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const grouped = String(Math.floor(abs / 100)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
  return sign + '$' + grouped + '.' + String(abs % 100).padStart(2, '0');
}
function formatRate(ppm) {
  const n = Number(ppm);
  if (!Number.isFinite(n) || n < 0) return '0.00%';
  const whole = Math.floor(n / 10000);
  let frac = String(Math.trunc(n) % 10000).padStart(4, '0');
  while (frac.length > 2 && frac.endsWith('0')) frac = frac.slice(0, -1);
  return String(whole) + '.' + frac + '%';
}
function parishLabel(slug) {
  const text = String(slug || '').trim();
  if (!text) return '';
  return text.split(/[-_\\s]+/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}
`;
}
