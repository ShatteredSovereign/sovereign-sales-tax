/** Browser scripts for certificates, returns, and updates. Served at /app.js. */
function certFormScript(): string {
  return `
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  [['customerId','Customer'],['certificateNumber','Number'],['issuingState','State'],['reasonCode','Reason'],['issueDate','Issued'],['expirationDate','Expires'],['purchasePurpose','Purpose']].forEach(([name, label]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    box.appendChild(el('input', { name }));
    grid.appendChild(box);
  });
  form.appendChild(grid);
  form.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Add certificate'));
  form.appendChild(el('button', { type: 'button', id: 'verify-cert' }, 'Verify selected'));
  const out = el('pre', { class: 'hint' }); form.appendChild(out);
`;
}

function certHandlersScript(): string {
  return `
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await api('/api/certs', { method: 'POST', body: JSON.stringify({
      customerId: field(form, 'customerId'), certificateNumber: field(form, 'certificateNumber'),
      issuingState: field(form, 'issuingState'), reasonCode: field(form, 'reasonCode') || 'RESALE',
      issueDate: field(form, 'issueDate'), expirationDate: field(form, 'expirationDate'), purchasePurpose: field(form, 'purchasePurpose'), signed: true,
    })});
    await renderCerts();
  });
  form.querySelector('#verify-cert').addEventListener('click', async () => {
    const result = await api('/api/certs/verify', { method: 'POST', body: JSON.stringify({
      certificateId: field(form, 'certificateNumber'), customerId: field(form, 'customerId'),
      issuingState: field(form, 'issuingState'), purchasePurpose: field(form, 'purchasePurpose'),
      transactionDate: field(form, 'issueDate') || undefined,
    })});
    out.textContent = result.code + (result.allowed ? ' allowed' : ' blocked');
  });
  panel.appendChild(form);
  selectCertRows(panel, form, data.certificates || []);
`;
}

function certSelectScript(): string {
  return `
function fillCertForm(form, cert) {
  if (!cert) return;
  ['customerId','certificateNumber','issuingState','reasonCode','issueDate','expirationDate'].forEach((name) => {
    form.elements[name].value = cert[name] || '';
  });
  form.elements.purchasePurpose.value = (cert.purchasePurpose || cert.type || cert.reasonCode || 'resale').toLowerCase();
}
function selectCertRows(panel, form, certs) {
  fillCertForm(form, certs[certs.length - 1]);
  const rows = [...panel.querySelectorAll('table tr')];
  rows.forEach((tr, idx) => {
    if (idx === 0 || !certs[idx - 1]) return;
    if (idx === rows.length - 1) tr.classList.add('selected');
    tr.addEventListener('click', () => {
      rows.forEach((row) => row.classList.remove('selected'));
      tr.classList.add('selected');
      fillCertForm(form, certs[idx - 1]);
    });
  });
}
`;
}

/** Browser script for exemption certificates. */
export function clientCertsScript(): string {
  return `
${certSelectScript()}
async function renderCerts() {
  const panel = $('panel-certs');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'Exemption Certificates'));
  const data = await api('/api/certs');
  panel.appendChild(table(['ID', 'Customer', 'Number', 'State', 'Reason', 'Purpose', 'Issued', 'Expires', 'Status'],
    (data.certificates || []).map((c) => [c.certificateId, c.customerId, c.certificateNumber, c.issuingState, c.reasonCode, c.purchasePurpose || c.type || '', c.issueDate || '', c.expirationDate || '', c.status])));
${certFormScript()}
${certHandlersScript()}
}
`;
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
    out.replaceChildren();
    const ws = result.r1029 || {};
    out.appendChild(el('p', {}, 'Form ' + (ws.form || '') + ' net due cents ' + String(ws.netDueCents || 0)));
    if (result.parishEfile) out.appendChild(el('p', {}, 'Parish E-File local net due cents ' + String(result.parishEfile.localNetDueCents || 0)));
    const lines = (result.gl && result.gl.lines) || [];
    out.appendChild(table(['Account', 'Debit', 'Credit', 'Memo'], lines.map((ln) => [ln.account, ln.debitCents, ln.creditCents, ln.memo])));
    const balanced = result.gl && result.gl.totalDebitCents === result.gl.totalCreditCents;
    out.appendChild(el('p', { class: balanced ? 'ok' : 'danger' }, balanced ? 'GL journal balanced (1000/2150/2155/2160/4190/4900).' : 'GL journal out of balance.'));
    const jsonBtn = el('button', { type: 'button' }, 'Download JSON');
    const csvBtn = el('button', { type: 'button' }, 'Download CSV');
    jsonBtn.addEventListener('click', () => download('return.json', JSON.stringify(result.json, null, 2), 'application/json'));
    csvBtn.addEventListener('click', () => download('return.csv', result.csv || '', 'text/csv'));
    out.appendChild(jsonBtn);
    out.appendChild(csvBtn);
  });
  panel.appendChild(form);
  panel.appendChild(out);
`;
}

/** Browser script for return prep and GL remittance. */
export function clientReturnsScript(): string {
  return `
async function renderReturns() {
  const panel = $('panel-returns');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'Return Prep & GL Remittance'));
${returnsFormScript()}
${returnsSubmitScript()}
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

/** Browser script for license notes and the manual update check. */
export function clientUpdatesScript(): string {
  return `
async function renderLicense() {
  const panel = $('panel-license');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'License & Updates'));
  const local = await api('/api/updates');
  panel.appendChild(el('p', {}, 'Installed version ' + local.version));
  const pre = el('pre', { class: 'hint' });
  pre.textContent = local.text || '';
  panel.appendChild(pre);
  const btn = el('button', { class: 'btn-accent', type: 'button' }, 'Check for updates');
  const remote = el('pre', { class: 'hint' });
  btn.addEventListener('click', async () => {
    const result = await api('/api/check-update', { method: 'POST', body: '{}' });
    remote.textContent = (result.status || '') + '\\n' + (result.text || '');
  });
  panel.appendChild(btn);
  panel.appendChild(remote);
}
async function boot() {
  await renderCompany();
  await renderCerts();
  await renderReturns();
  await renderLicense();
}
boot().catch((err) => {
  const panel = $('panel-company');
  panel.textContent = err instanceof Error ? err.message : String(err);
});
`;
}
