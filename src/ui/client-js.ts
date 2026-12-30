/** Browser scripts for company setup and shared DOM helpers. Served at /app.js. */
import { clientCompanyFieldsScript, clientTaxIdsScript } from './client-tax-ids.ts';
import { clientCertsScript, clientUpdatesScript } from './client-license.ts';
import { clientChoiceScript, clientFormatScript, clientRatesScript, clientReturnsScript } from './client-workpapers.ts';

function clientDomHelpers(): string {
  return `
const csrf = document.querySelector('meta[name="csrf-token"]').getAttribute('content');
const $ = (id) => document.getElementById(id);
function el(tag, attrs, text) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'class') node.className = v; else node.setAttribute(k, v); });
  if (text !== undefined) node.textContent = text;
  return node;
}
function field(form, name) { return form.elements[name] ? form.elements[name].value : ''; }
`;
}

function clientApiHelpers(): string {
  return `
async function api(path, opts) {
  const headers = { 'x-sovereign-csrf': csrf, ...(opts && opts.body ? { 'content-type': 'application/json' } : {}) };
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}
function showTab(id) {
  document.querySelectorAll('nav button').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === id));
  ['company', 'rates', 'certs', 'returns', 'license'].forEach((name) => {
    document.getElementById('panel-' + name).classList.toggle('hidden', name !== id);
  });
}
function showPanelError(id, err) {
  const panel = $('panel-' + id);
  if (!panel) return;
  panel.replaceChildren();
  const titles = new Map([['company', 'Company & Nexus Setup'], ['rates', 'Rate Lookup'], ['certs', 'Exemption Certificates'], ['returns', 'Prepare return'], ['license', 'License & Updates']]);
  panel.appendChild(el('h2', {}, titles.get(id) || 'Sales Tax'));
  panel.appendChild(el('p', { class: 'danger', role: 'alert' }, 'This section could not be loaded. Select the tab again to retry.'));
}
async function renderTab(id, renderer) {
  try { await renderer(); }
  catch (err) { showPanelError(id, err); }
}
document.querySelectorAll('nav button').forEach((btn) => btn.addEventListener('click', () => {
  const id = btn.dataset.tab;
  showTab(id);
  const renderers = { company: renderCompany, rates: renderRates, certs: renderCerts, returns: renderReturns, license: renderLicense };
  if (renderers[id]) renderTab(id, renderers[id]);
}));
`;
}

function clientTableHelper(): string {
  return `
function numericCell(value) {
  return /^\\s*(?:[-−+]?\\$\\s*[-−]?[\\d,]+(?:\\.\\d+)?|\\(\\s*\\$?\\s*[\\d,]+(?:\\.\\d+)?\\s*\\)|[-−]?\\d+(?:\\.\\d+)?\\s*%)\\s*$/.test(String(value));
}
function table(headers, rows) {
  const wrap = el('div', { class: 'table-wrap' });
  const tbl = el('table');
  const head = el('thead');
  const hr = el('tr');
  const numeric = headers.map((h, i) => /^(amount|percent|debit|credit|taxable sales|local tax|state tax|sales|exempt|tax paid|state net due|parish net due)$/i.test(h) || (rows.length > 0 && rows.every((row) => numericCell(row[i]))));
  headers.forEach((h, i) => hr.appendChild(el('th', numeric[i] ? { class: 'num', scope: 'col' } : { scope: 'col' }, h)));
  head.appendChild(hr);
  tbl.appendChild(head);
  const body = el('tbody');
  rows.forEach((row) => {
    const tr = el('tr');
    row.forEach((cell, i) => tr.appendChild(el('td', numeric[i] ? { class: 'num' } : {}, String(cell))));
    body.appendChild(tr);
  });
  tbl.appendChild(body);
  wrap.appendChild(tbl);
  return wrap;
}
`;
}

/** Concatenates the shared browser helpers served at /app.js. */
export function clientCoreScript(): string {
  return `${clientDomHelpers()}${clientApiHelpers()}${clientFormatScript()}${clientChoiceScript()}${clientTableHelper()}`;
}

function companyFormScript(): string {
  return `
  const data = await api('/api/profile');
  const p = data.profile || {};
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  const fields = [
    ['companyId', 'Company ID', p.companyId || ''],
    ['legalName', 'Legal name', p.legalName || data.clientName || ''],
    ['entityType', 'Entity type', p.entityType || ''],
    ['ein', 'Employer tax ID (EIN)', p.einMasked || ''],
    ['state', 'Home state', p.state || ''],
    ['fiscalYearStart', 'Fiscal year start', p.fiscalYearStart || '01-01'],
    ['accountingBasis', 'Accounting basis', p.accountingBasis || 'accrual'],
    ['address', 'Address', formatAddress(p.address)],
  ];
  fields.forEach((definition) => appendCompanyField(grid, definition, data));
  form.appendChild(grid);
  const taxIdEditor = createTaxIdEditor(form, p.stateTaxIds || {}, data.taxIdJurisdictions);
  const actions = el('div', { class: 'form-actions' });
  actions.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Save company profile'));
  form.appendChild(actions);
`;
}

function companySaveScript(): string {
  return `
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const taxIds = taxIdEditor.read();
    if (!taxIds) return;
    const save = form.querySelector('button[type="submit"]');
    save.disabled = true;
    try {
      await api('/api/profile', { method: 'POST', body: JSON.stringify({
        companyId: field(form, 'companyId'), legalName: field(form, 'legalName'), entityType: field(form, 'entityType'),
        ein: field(form, 'ein'), state: field(form, 'state'), fiscalYearStart: field(form, 'fiscalYearStart'),
        accountingBasis: field(form, 'accountingBasis'), address: field(form, 'address'),
        stateTaxIds: taxIds.stateTaxIds, taxIdChanges: taxIds.taxIdChanges,
      })});
      await renderCompany();
      const notice = el('p', { class: 'ok', role: 'status' }, 'Company profile saved.');
      $('panel-company').querySelector('h2').after(notice);
    } catch (err) {
      taxIdEditor.showError('The company profile could not be saved. Check the company details and tax IDs, then try again.');
    } finally {
      save.disabled = false;
    }
  });
  panel.appendChild(form);
  const nexus = await api('/api/nexus');
  panel.appendChild(el('h2', { class: 'panel-subheading' }, '50-state nexus tracker'));
  const saved = savedTrackerIds(p.stateTaxIds || {}, data.taxIdJurisdictions);
  panel.appendChild(table(['State', 'Name', 'Tax ID', 'Status', 'Sales'],
    (nexus.states || []).map((row) => [row.state, row.name, row.taxId || saved.get(row.state) || 'Not added', taxIdNexusLabel(row.status), formatUsd(row.salesCents)])));
  panel.appendChild(el('h2', {}, 'Louisiana parish tracker'));
  panel.appendChild(table(['Parish', 'State', 'Tax ID'],
    (nexus.parishes || []).map((row) => [row.name, 'Louisiana', row.taxId || saved.get('LA:' + row.slug) || 'Not added'])));
`;
}

/** Browser script for the company and nexus panel. */
export function clientCompanyScript(): string {
  return `
async function renderCompany() {
  const panel = $('panel-company');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'Company & Nexus Setup'));
${companyFormScript()}
${companySaveScript()}
}
`;
}

/** Full browser script. Uses DOM text APIs; never assigns untrusted HTML. */
export function renderClientScript(): string {
  return [
    clientCoreScript(),
    clientCompanyFieldsScript(),
    clientTaxIdsScript(),
    clientCompanyScript(),
    clientRatesScript(),
    clientCertsScript(),
    clientReturnsScript(),
    clientUpdatesScript(),
    clientBootScript(),
  ].join('\n');
}

function clientBootScript(): string {
  return `
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const toggle = $('theme-toggle');
  if (toggle) toggle.textContent = theme === 'light' ? 'Dark theme' : 'Light theme';
  try { localStorage.setItem('sst-theme', theme); } catch (_) { /* fail-open-ok: theme preference is optional */ }
}
function bootTheme() {
  let theme = 'dark';
  try { theme = localStorage.getItem('sst-theme') || theme; } catch (_) { /* fail-open-ok: theme preference is optional */ }
  applyTheme(theme === 'light' ? 'light' : 'dark');
  const toggle = $('theme-toggle');
  if (toggle) toggle.addEventListener('click', () => {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
  });
}
async function boot() {
  bootTheme();
  await renderTab('company', renderCompany);
  await renderTab('rates', renderRates);
  await renderTab('certs', renderCerts);
  await renderTab('returns', renderReturns);
  await renderTab('license', renderLicense);
}
boot();
`;
}
