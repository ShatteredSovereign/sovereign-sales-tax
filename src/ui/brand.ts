/** Sovereign Flagship tokens and crown emblem for the local sales-tax UI. */

/** Escapes HTML special characters to prevent XSS. */
export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const SOVEREIGN_DARK_TOKENS = {
  bgCanvas: '#0C0C10',
  bgSurface: '#13131A',
  bgSubtle: '#1B1626',
  bgNav: '#09090D',
  border: '#241B35',
  borderStrong: '#3B2667',
  inkPrimary: '#F3F1F8',
  inkSecondary: '#CFC9DC',
  inkMuted: '#948CA8',
  accent: '#C9A24B',
  gold: '#D4AF37',
  emerald: '#2E9E6B',
  danger: '#E0525E',
} as const;

/** Inline 4-pointed Sovereign Crown SVG. */
export function renderSovereignCrownSvg(): string {
  return [
    '<svg class="sov-crown" width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">',
    '<rect x="2" y="2" width="28" height="28" rx="6" fill="#13131A" stroke="#3B2667" stroke-width="1.5"/>',
    '<path d="M8.4 21.2L6.5 13.4L10.4 17.2L13.3 10.2L16 15.8L18.7 10.2L21.6 17.2L25.5 13.4L23.6 21.2H8.4Z" fill="#C9A24B"/>',
    '</svg>',
  ].join('');
}
