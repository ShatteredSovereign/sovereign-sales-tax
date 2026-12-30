/** Browser scripts for importing sales, preparing returns, and saving drafts. */
const RETURNS_PANEL_TITLE = 'Prepare return';

/** Title shown on the return-prep panel. */
export function returnsPanelTitle(): string {
  return RETURNS_PANEL_TITLE;
}

function returnsAccountScript(): string {
  return `
function accountLabel(code) {
  const names = new Map([
    ['1000', 'Cash'], ['1400', 'Inventory'], ['2150', 'State sales tax payable'],
    ['2155', 'Parish sales tax payable'], ['2160', 'Use tax payable'],
    ['4000', 'Sales revenue'], ['4190', 'Vendor compensation'], ['4900', 'Other income'],
    ['6100', 'Use tax expense'], ['6910', 'Penalty expense'],
  ]);
  const name = names.get(String(code));
  return name ? name + ' (' + code + ')' : String(code);
}
`;
}

function returnsImportFields(): string {
  return `
  panel.appendChild(el('h2', { class: 'panel-subheading' }, 'Bring in sales'));
  const importForm = el('form');
  const geo = el('div', { class: 'grid' });
  [['state','State','LA'],['parish','Parish','calcasieu'],['domicile','Filing location code','']].forEach(([name, label, value]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    const input = el('input', { name, value });
    input.value = value;
    box.appendChild(input);
    geo.appendChild(box);
  });
  importForm.appendChild(geo);
  importForm.appendChild(el('label', {}, 'Sales spreadsheet or file'));
  importForm.appendChild(el('input', { type: 'file', name: 'salesFile', accept: '.csv,.json,text/csv,application/json' }));
  importForm.appendChild(el('label', {}, 'Or paste sales rows'));
  importForm.appendChild(el('textarea', { name: 'salesText' }));
  importForm.appendChild(el('label', {}, 'Purchases spreadsheet or file'));
  importForm.appendChild(el('input', { type: 'file', name: 'purchasesFile', accept: '.csv,.json,text/csv,application/json' }));
  importForm.appendChild(el('label', {}, 'Or paste purchases rows'));
  importForm.appendChild(el('textarea', { name: 'purchasesText' }));
  importForm.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Import sales'));
  const importNotice = el('p', { class: 'hint', role: 'status', id: 'import-notice' });
`;
}

function returnsPeriodFields(): string {
  return `
  panel.appendChild(el('h2', { class: 'panel-subheading' }, 'Compute tax and prepare the return'));
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  [['year','Tax year'],['period','Period'],['frequency','Filing frequency'],['state','State']].forEach(([name, label]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    if (name === 'frequency') {
      const select = el('select', { name });
      [['monthly','Monthly'],['quarterly','Quarterly'],['annual','Annual']].forEach(([value, text]) => select.appendChild(el('option', { value }, text)));
      box.appendChild(select);
    } else {
      box.appendChild(el('input', { name, value: name === 'year' ? String(new Date().getUTCFullYear()) : name === 'period' ? '6' : name === 'state' ? 'LA' : '' }));
    }
    grid.appendChild(box);
  });
  form.appendChild(grid);
  const actions = el('div', { class: 'form-actions' });
  actions.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Compute tax and prepare return'));
  const saveBtn = el('button', { type: 'button' }, 'Save return');
  actions.appendChild(saveBtn);
  form.appendChild(actions);
  const out = el('div');
  const savedBox = el('div');
`;
}

function returnsReadFileScript(): string {
  return `
async function readChosenFile(form, fileName, textName) {
  const input = form.elements[fileName];
  const file = input && input.files && input.files[0];
  if (file) return await file.text();
  return field(form, textName);
}
function returnPeriodBody(form, importForm) {
  return {
    year: field(form, 'year'), period: field(form, 'period'), frequency: field(form, 'frequency'),
    state: field(form, 'state') || field(importForm, 'state'),
    parish: field(importForm, 'parish'), domicile: field(importForm, 'domicile'),
  };
}
`;
}

function returnsPaintSalesScript(): string {
  return `
function paintSales(panel, data) {
  const old = panel.querySelector('#imported-sales');
  if (old) old.remove();
  const box = el('div', { id: 'imported-sales' });
  box.appendChild(el('h2', { class: 'panel-subheading' }, 'Imported sales'));
  if (data.truncated) box.appendChild(el('p', { class: 'hint' }, 'Showing the first 500 sales and purchases. The full file is saved on this computer.'));
  if (!(data.sales || []).length) box.appendChild(el('p', { class: 'hint' }, 'No sales imported yet.'));
  else box.appendChild(table(['Sale', 'Date', 'State', 'Parish', 'Amount', 'Exempt'],
    data.sales.map((row) => [row.saleId, row.date, row.state, parishLabel(row.parish), formatUsd(row.amountCents), formatUsd(row.exemptSalesCents)])));
  if ((data.purchases || []).length) {
    box.appendChild(el('h2', { class: 'panel-subheading' }, 'Imported purchases'));
    box.appendChild(table(['Purchase', 'Date', 'State', 'Parish', 'Amount', 'Tax paid'],
      data.purchases.map((row) => [row.purchaseId, row.date, row.state, parishLabel(row.parish), formatUsd(row.amountCents), formatUsd(row.taxPaidCents)])));
  }
  const anchor = panel.querySelector('#import-notice');
  if (anchor) anchor.after(box);
  else panel.appendChild(box);
}
`;
}

function returnsPaintWorksheetScript(): string {
  return `
function worksheetCsv(ws) {
  const rows = [['Line', 'Amount']].concat(worksheetRows(ws));
  return rows.map((row) => row.map((cell) => '"' + String(cell).replaceAll('"', '""') + '"').join(',')).join('\\n') + '\\n';
}
function worksheetRows(ws) {
  return [
    ['Gross sales', formatUsd(ws.grossSalesCents || 0)],
    ['Exempt sales', formatUsd(ws.exemptSalesCents || 0)],
    ['Taxable sales', formatUsd(ws.taxableSalesCents || 0)],
    ['State tax', formatUsd(ws.stateTaxCents || 0)],
    ['Local tax', formatUsd(ws.localTaxCents || 0)],
    ['State use tax', formatUsd(ws.stateUseTaxCents || 0)],
    ['Local use tax', formatUsd(ws.localUseTaxCents || 0)],
    ['Vendor compensation', formatUsd(ws.vendorCompensationCents || 0)],
    ['Penalty', formatUsd(ws.penaltyCents || 0)],
    ['State net due', formatUsd(ws.netDueCents || 0)],
    ['Parish net due', formatUsd(ws.localNetDueCents || 0)],
  ];
}
`;
}

function returnsPaintResultScript(): string {
  return `
function paintReturnResult(out, result) {
  out.replaceChildren();
  const ws = result.r1029 || {};
  out.appendChild(el('h2', { class: 'panel-subheading' }, 'Louisiana state return'));
  out.appendChild(el('p', {}, 'Form R-1029 for ' + (ws.periodKey || '') + '. State net due ' + formatUsd(ws.netDueCents || 0) + '.'));
  out.appendChild(table(['Line', 'Amount'], worksheetRows(ws)));
  if (result.parishEfile) {
    out.appendChild(el('h2', { class: 'panel-subheading' }, 'Louisiana parish return'));
    out.appendChild(el('p', {}, 'Parish net due ' + formatUsd(result.parishEfile.localNetDueCents || 0) + '.'));
    const rows = (result.parishEfile.parishSchedule || ws.parishSchedule || []).map((row) => [
      parishLabel(row.parish), row.domicileCode || '', formatUsd(row.taxableSalesCents), formatUsd(row.localTaxCents),
    ]);
    out.appendChild(table(['Parish', 'Filing location', 'Taxable sales', 'Local tax'], rows));
  }
  paintJournal(out, result);
}
`;
}

function returnsPaintJournalScript(): string {
  return `
function paintJournal(out, result) {
  const lines = (result.gl && result.gl.lines) || [];
  out.appendChild(el('h2', { class: 'panel-subheading' }, 'Journal entry'));
  out.appendChild(table(['Account', 'Debit', 'Credit', 'Memo'], lines.map((ln) => [accountLabel(ln.account), formatUsd(ln.debitCents), formatUsd(ln.creditCents), ln.memo])));
  const balanced = result.gl && result.gl.totalDebitCents === result.gl.totalCreditCents;
  out.appendChild(el('p', { class: balanced ? 'ok' : 'danger' }, balanced ? 'The journal entry is balanced.' : 'The journal entry is out of balance.'));
  const csvBtn = el('button', { type: 'button' }, 'Download spreadsheet');
  csvBtn.addEventListener('click', () => download('return.csv', worksheetCsv(result.r1029 || {}), 'text/csv'));
  out.appendChild(csvBtn);
}
function paintSavedReturns(box, rows) {
  box.replaceChildren();
  box.appendChild(el('h2', { class: 'panel-subheading' }, 'Saved returns'));
  if (!(rows || []).length) {
    box.appendChild(el('p', { class: 'hint' }, 'No returns saved yet.'));
    return;
  }
  box.appendChild(table(['Period', 'Status', 'State net due', 'Parish net due'],
    rows.map((row) => [row.periodKey, row.status === 'filed' ? 'Filed' : 'Draft', formatUsd(row.netDueCents), formatUsd(row.localNetDueCents)])));
}
`;
}

function returnsHandlersScript(): string {
  return `
  importForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const result = await api('/api/sales/import', { method: 'POST', body: JSON.stringify({
        state: field(importForm, 'state'), parish: field(importForm, 'parish'), domicile: field(importForm, 'domicile'),
        salesText: await readChosenFile(importForm, 'salesFile', 'salesText'),
        purchasesText: await readChosenFile(importForm, 'purchasesFile', 'purchasesText'),
      })});
      importNotice.textContent = 'Imported ' + result.importedSales + ' sales and ' + result.importedPurchases + ' purchases.';
      paintSales(panel, await api('/api/sales'));
    } catch (err) {
      importNotice.className = 'danger';
      importNotice.textContent = err instanceof Error ? err.message : 'The sales file could not be imported.';
    }
  });
`;
}

function returnsPrepHandlersScript(): string {
  return `
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      lastReturn = await api('/api/returns/prep', { method: 'POST', body: JSON.stringify(returnPeriodBody(form, importForm)) });
      paintReturnResult(out, lastReturn);
      paintSavedReturns(savedBox, lastReturn.savedReturns || []);
    } catch (err) {
      out.replaceChildren();
      out.appendChild(el('p', { class: 'danger', role: 'alert' }, err instanceof Error ? err.message : 'The return could not be prepared.'));
    }
  });
  saveBtn.addEventListener('click', async () => {
    try {
      lastReturn = await api('/api/returns/save', { method: 'POST', body: JSON.stringify(returnPeriodBody(form, importForm)) });
      paintReturnResult(out, lastReturn);
      paintSavedReturns(savedBox, lastReturn.savedReturns || []);
      out.appendChild(el('p', { class: 'ok', role: 'status' }, 'Return saved.'));
    } catch (err) {
      out.appendChild(el('p', { class: 'danger', role: 'alert' }, err instanceof Error ? err.message : 'The return could not be saved.'));
    }
  });
`;
}

/** Browser script for return prep, parish schedules, and saved drafts. */
export function clientReturnsScript(): string {
  return `
let lastReturn = null;
${returnsAccountScript()}
${returnsReadFileScript()}
${returnsPaintSalesScript()}
${returnsPaintWorksheetScript()}
${returnsPaintJournalScript()}
${returnsPaintResultScript()}
async function renderReturns() {
  const panel = $('panel-returns');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, '${RETURNS_PANEL_TITLE}'));
${returnsImportFields()}
  panel.appendChild(importForm);
  panel.appendChild(importNotice);
${returnsPeriodFields()}
  panel.appendChild(form);
  panel.appendChild(out);
  panel.appendChild(savedBox);
${returnsHandlersScript()}
${returnsPrepHandlersScript()}
  paintSales(panel, await api('/api/sales'));
  paintSavedReturns(savedBox, (await api('/api/returns')).savedReturns || []);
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