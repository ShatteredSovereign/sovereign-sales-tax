/** Local UI HTML shell. Dynamic values are escaped; CSS/JS load from self. */
import { PACKAGE_VERSION } from '../version.ts';
import { escapeHtml, renderSovereignCrownSvg } from './brand.ts';

function tabButton(id: string, label: string, active: boolean): string {
  const cls = active ? 'active' : '';
  return `<button type="button" class="${cls}" data-tab="${escapeHtml(id)}">${escapeHtml(label)}</button>`;
}

/** Renders the sales-tax workspace page. */
export function renderUiHtml(csrfToken: string): string {
  const csrf = escapeHtml(csrfToken);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="csrf-token" content="${csrf}"/>
<title>${escapeHtml('Sovereign Sales Tax')}</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(renderSovereignCrownSvg())}"/>
<link rel="stylesheet" href="/app.css"/>
<script src="/app.js" defer></script>
</head>
<body>
<header>
  <div class="brand">${renderSovereignCrownSvg()}<div>Sovereign Sales Tax<div class="muted">Works privately on this computer · v${escapeHtml(PACKAGE_VERSION)}</div></div></div>
  <nav>
    ${tabButton('company', 'Company & Nexus', true)}
    ${tabButton('rates', 'Rate Lookup', false)}
    ${tabButton('certs', 'Exemption Certificates', false)}
    ${tabButton('returns', 'Prepare return', false)}
    ${tabButton('license', 'License & Updates', false)}
  </nav>
  <button type="button" id="theme-toggle">Light theme</button>
</header>
<main>
  <section id="panel-company" class="panel"></section>
  <section id="panel-rates" class="panel hidden"></section>
  <section id="panel-certs" class="panel hidden"></section>
  <section id="panel-returns" class="panel hidden"></section>
  <section id="panel-license" class="panel hidden"></section>
  <p class="hint">Workpapers only. Confirm rates and filing positions before submitting a return.</p>
</main>
</body>
</html>
`;
}
