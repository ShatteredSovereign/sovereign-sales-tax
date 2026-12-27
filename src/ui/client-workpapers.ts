/** Browser scripts for returns and rate lookup. Served at /app.js. */
const RETURNS_PANEL_TITLE = 'Return Prep & GL Remittance';

/** Browser helpers that format addresses and integer cents for display. */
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
`;
}

/** Browser script for LA parish and 50-state rate lookup. */
export function clientRatesScript(): string {
  return `
async function renderRates() {
  const panel = $('panel-rates');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'Rate Lookup'));
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  [['state','State','LA'],['parish','Parish or city','calcasieu'],['date','Date','2026-06-15'],['domicile','Domicile code','']].forEach(([name, label, value]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    const input = el('input', { name, value });
    input.value = value;
    box.appendChild(input);
    grid.appendChild(box);
  });
  form.appendChild(grid);
  form.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Look up rate'));
  const out = el('pre', { class: 'hint' });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const params = new URLSearchParams({
      state: field(form, 'state'), parish: field(form, 'parish'),
      date: field(form, 'date'), domicile: field(form, 'domicile'),
    });
    const rate = await api('/api/rate?' + params.toString());
    out.textContent = [
      rate.state + (rate.parish ? ' / ' + rate.parish : ''),
      'Domicile: ' + (rate.domicileName || rate.domicileCode || 'n/a'),
      'State ppm: ' + String(rate.stateRatePpm),
      'Local ppm: ' + String(rate.localRatePpm),
      'Combined ppm: ' + String(rate.combinedRatePpm),
    ].join('\\n');
  });
  panel.appendChild(form);
  panel.appendChild(out);
}
`;
}

/** Title shown on the return-prep panel. */
export function returnsPanelTitle(): string {
  return RETURNS_PANEL_TITLE;
}

function returnsFormScript(): string {
  return `
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  [['year','Tax year'],['period','Period'],['frequency','Frequency'],['state','State']].forEach(([name, label]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    box.appendChild(el('input', { name, value: name === 'year' ? String(new Date().getUTCFullYear()) : name === 'period' ? '1' : name === 'frequency' ? 'monthly' : name === 'state' ? 'LA' : '' }));
    grid.appendChild(box);
  });
  form.appendChild(grid);
  form.appendChild(el('label', {}, 'Sales JSON or CSV'));
  form.appendChild(el('textarea', { name: 'salesText' }));
  form.appendChild(el('label', {}, 'Purchases JSON or CSV'));
  form.appendChild(el('textarea', { name: 'purchasesText' }));
  form.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Prepare return'));
  const out = el('div');
`;
}

function returnsSubmitScript(): string {
  return `
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const result = await api('/api/returns/prep', { method: 'POST', body: JSON.stringify({
      year: field(form, 'year'), period: field(form, 'period'), frequency: field(form, 'frequency'),
      state: field(form, 'state'), salesText: field(form, 'salesText'), purchasesText: field(form, 'purchasesText'),
    })});
    lastSalesText = field(form, 'salesText');
    lastPurchasesText = field(form, 'purchasesText');
    lastReturn = result;
    paintReturnResult(out, result);
  });
  panel.appendChild(form);
  panel.appendChild(out);
`;
}

/** Browser script for return prep and GL remittance. */
export function clientReturnsScript(): string {
  return `
let lastReturn = null;
let lastSalesText = '';
let lastPurchasesText = '';
function paintReturnResult(out, result) {
  out.replaceChildren();
  const ws = result.r1029 || {};
  out.appendChild(el('p', {}, 'Form ' + (ws.form || '') + ' net due ' + formatUsd(ws.netDueCents || 0)));
  if (result.parishEfile) out.appendChild(el('p', {}, 'Parish E-File local net due ' + formatUsd(result.parishEfile.localNetDueCents || 0)));
  const lines = (result.gl && result.gl.lines) || [];
  out.appendChild(table(['Account', 'Debit', 'Credit', 'Memo'], lines.map((ln) => [ln.account, formatUsd(ln.debitCents), formatUsd(ln.creditCents), ln.memo])));
  const balanced = result.gl && result.gl.totalDebitCents === result.gl.totalCreditCents;
  out.appendChild(el('p', { class: balanced ? 'ok' : 'danger' }, balanced ? 'GL journal balanced (1000/2150/2155/2160/4190/4900).' : 'GL journal out of balance.'));
  const jsonBtn = el('button', { type: 'button' }, 'Download JSON');
  const csvBtn = el('button', { type: 'button' }, 'Download CSV');
  jsonBtn.addEventListener('click', () => download('return.json', JSON.stringify(result.json, null, 2), 'application/json'));
  csvBtn.addEventListener('click', () => download('return.csv', result.csv || '', 'text/csv'));
  out.appendChild(jsonBtn);
  out.appendChild(csvBtn);
}
async function renderReturns() {
  const panel = $('panel-returns');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, '${RETURNS_PANEL_TITLE}'));
${returnsFormScript()}
${returnsSubmitScript()}
  if (lastSalesText) form.elements.salesText.value = lastSalesText;
  if (lastPurchasesText) form.elements.purchasesText.value = lastPurchasesText;
  if (lastReturn) paintReturnResult(out, lastReturn);
}
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
}
`;
}
