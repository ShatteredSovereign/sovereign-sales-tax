/** Browser scripts for certificates and the License & Updates panel. */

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
    out.textContent = certDecisionText(result);
  });
  panel.appendChild(form);
  selectCertRows(panel, form, data.certificates || []);
`;
}

function certSelectScript(): string {
  return `
function certDecisionText(result) {
  const labels = new Map([
    ['CERT_OK', 'This certificate can be used for the sale.'],
    ['CERT_EXPIRED', 'This certificate has expired.'],
    ['CERT_REVOKED', 'This certificate was revoked.'],
    ['CERT_JURISDICTION_MISMATCH', 'This certificate is for a different state.'],
    ['CERT_INVALID', 'This certificate is missing required information.'],
    ['CERT_SCOPE_MISMATCH', 'This certificate does not cover this type of purchase.'],
    ['CERT_PURPOSE_REQUIRED', 'Enter the purchase purpose before checking this certificate.'],
    ['CERT_MISSING', 'No matching certificate was found.'],
    ['CERT_NOT_YET_EFFECTIVE', 'This certificate is not in effect on that date.'],
  ]);
  return labels.get(result.code) || (result.allowed ? 'This certificate can be used for the sale.' : 'This certificate cannot be used for the sale.');
}
function fillCertForm(form, cert) {
  if (!cert) return;
  ['customerId','certificateNumber','issuingState','reasonCode','issueDate','expirationDate'].forEach((name) => {
    form.elements[name].value = cert[name] || '';
  });
  form.elements.purchasePurpose.value = String(cert.purchasePurpose || cert.type || cert.reasonCode || 'resale').toLowerCase();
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
    (data.certificates || []).map((c) => [c.certificateId, c.customerId, c.certificateNumber, c.issuingState, c.reasonCode, c.purchasePurpose || c.type || '', c.issueDate || '', c.expirationDate || '', c.status === 'active' ? 'Active' : c.status === 'expired' ? 'Expired' : c.status === 'revoked' ? 'Revoked' : c.status])));
${certFormScript()}
${certHandlersScript()}
}
`;
}

const LICENSE_STATUS_LABELS: readonly (readonly [string, string])[] = [
  ['status', 'Status'],
  ['tier', 'Tier'],
  ['licenseType', 'License type'],
  ['entitledThrough', 'Entitled through'],
  ['productSku', 'License plan'],
  ['keyFingerprint', 'License reference'],
];

/** Field labels shown in the License & Updates panel. */
export function licenseStatusLabels(): readonly (readonly [string, string])[] {
  return LICENSE_STATUS_LABELS;
}

function licenseStatusLines(): string {
  const rows = LICENSE_STATUS_LABELS.map(([key, label]) => {
    const fallback = key === 'status' || key === 'licenseType' ? 'community' : key === 'tier' ? 'free' : 'n/a';
    return `    '${label}: ' + (status.${key} || '${fallback}'),`;
  });
  return `
function licenseLines(status) {
  return [
${rows.join('\n')}
    status.notice || '',
  ].join('\\n');
}
`;
}

function licenseActivateForm(): string {
  return `
  const form = el('form');
  form.appendChild(el('label', {}, 'Activate license key'));
  const input = el('input', { name: 'licenseKey', type: 'password', autocomplete: 'off' });
  form.appendChild(input);
  form.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Activate'));
  const activateOut = el('pre', { class: 'hint' });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await api('/api/license/activate', { method: 'POST', body: JSON.stringify({ licenseKey: input.value }) });
      input.value = '';
      await renderLicense();
    } catch (err) {
      activateOut.textContent = err instanceof Error ? err.message : String(err);
    }
  });
  panel.appendChild(form);
  panel.appendChild(activateOut);
`;
}

/** License status, activation, What's New, and the manual update check. */
export function clientUpdatesScript(): string {
  return `${licenseStatusLines()}
async function renderLicense() {
  const panel = $('panel-license');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'License & Updates'));
  const status = await api('/api/license');
  const statusPre = el('pre', { class: 'hint' });
  statusPre.textContent = licenseLines(status);
  panel.appendChild(statusPre);
  panel.appendChild(el('p', { class: 'hint' }, 'Licenses are checked on this computer.'));
${licenseActivateForm()}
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
`;
}
