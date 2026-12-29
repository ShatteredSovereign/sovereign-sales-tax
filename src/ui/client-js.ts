/** Browser scripts for company setup and shared DOM helpers. Served at /app.js. */
import { clientCertsScript, clientUpdatesScript } from './client-license.ts';
import { clientFormatScript, clientRatesScript, clientReturnsScript } from './client-workpapers.ts';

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
  panel.appendChild(el('h2', {}, id));
  panel.appendChild(el('p', { class: 'danger' }, err instanceof Error ? err.message : String(err)));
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
function table(headers, rows) {
  const wrap = el('div', { class: 'table-wrap' });
  const tbl = el('table');
  const hr = el('tr');
  headers.forEach((h) => hr.appendChild(el('th', {}, h)));
  tbl.appendChild(hr);
  rows.forEach((row) => {
    const tr = el('tr');
    row.forEach((cell) => tr.appendChild(el('td', {}, String(cell))));
    tbl.appendChild(tr);
  });
  wrap.appendChild(tbl);
  return wrap;
}
`;
}

/** Concatenates the shared browser helpers served at /app.js. */
export function clientCoreScript(): string {
  return `${clientDomHelpers()}${clientApiHelpers()}${clientFormatScript()}${clientTableHelper()}`;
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
    ['ein', 'EIN (masked)', p.einMasked || ''],
    ['state', 'Home state', p.state || ''],
    ['fiscalYearStart', 'Fiscal year start', p.fiscalYearStart || '01-01'],
    ['accountingBasis', 'Accounting basis', p.accountingBasis || 'accrual'],
    ['address', 'Address', formatAddress(p.address)],
  ];
  fields.forEach(([name, label, value]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    const input = el('input', { name, value });
    input.value = value;
    box.appendChild(input);
    grid.appendChild(box);
  });
  form.appendChild(grid);
  form.appendChild(el('label', {}, 'State / parish tax IDs (JSON object)'));
  const ids = el('textarea', { name: 'stateTaxIds' });
  ids.value = JSON.stringify(p.stateTaxIds || {}, null, 2);
  form.appendChild(ids);
  const actions = el('div', { class: 'form-actions' });
  actions.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Save company profile'));
  form.appendChild(actions);
`;
}

function companySaveScript(): string {
  return `
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    let stateTaxIds = {};
    try { stateTaxIds = JSON.parse(field(form, 'stateTaxIds') || '{}'); } catch (err) { alert('Tax IDs must be JSON'); return; }
    await api('/api/profile', { method: 'POST', body: JSON.stringify({
      companyId: field(form, 'companyId'), legalName: field(form, 'legalName'), entityType: field(form, 'entityType'),
      ein: field(form, 'ein'), state: field(form, 'state'), fiscalYearStart: field(form, 'fiscalYearStart'),
      accountingBasis: field(form, 'accountingBasis'), address: field(form, 'address'), stateTaxIds,
    })});
    await renderCompany();
  });
  panel.appendChild(form);
  const nexus = await api('/api/nexus');
  panel.appendChild(el('h2', { class: 'panel-subheading' }, '50-state nexus tracker'));
  panel.appendChild(table(['State', 'Name', 'Tax ID', 'Status', 'Sales'],
    (nexus.states || []).map((row) => [row.state, row.name, row.taxId, row.status, formatUsd(row.salesCents)])));
  panel.appendChild(el('h2', {}, 'Louisiana parish tracker'));
  panel.appendChild(table(['Parish', 'Name', 'Tax ID'],
    (nexus.parishes || []).map((row) => [row.slug, row.name, row.taxId])));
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
async function boot() {
  await renderTab('company', renderCompany);
  await renderTab('rates', renderRates);
  await renderTab('certs', renderCerts);
  await renderTab('returns', renderReturns);
  await renderTab('license', renderLicense);
}
boot();
`;
}
