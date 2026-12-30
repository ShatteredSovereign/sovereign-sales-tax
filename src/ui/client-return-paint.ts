/** Browser scripts that paint imported sales, worksheets, and journals. */
function returnsPaintSalesScript(): string {
  return `
function paintSales(panel, data) {
  const old = panel.querySelector('#imported-sales');
  if (old) old.remove();
  const box = el('div', { id: 'imported-sales' });
  box.appendChild(el('h2', { class: 'panel-subheading' }, 'Imported sales'));
  if (data.truncated) box.appendChild(el('p', { class: 'hint' }, 'Showing the first 500 sales and purchases. The full file is saved on this computer.'));
  if (!(data.sales || []).length) box.appendChild(el('p', { class: 'hint' }, 'No sales imported yet.'));
  else box.appendChild(table(['Sale', 'Date', 'State', 'Parish', 'Filing location', 'Amount', 'Exempt'],
    data.sales.map((row) => [row.saleId, row.date, row.state, parishLabel(row.parish), locationLabel(row.domicileCode, row.domicileName), formatUsd(row.amountCents), formatUsd(row.exemptSalesCents)])));
  if ((data.purchases || []).length) {
    box.appendChild(el('h2', { class: 'panel-subheading' }, 'Imported purchases'));
    box.appendChild(table(['Purchase', 'Date', 'State', 'Parish', 'Filing location', 'Amount', 'Tax paid'],
      data.purchases.map((row) => [row.purchaseId, row.date, row.state, parishLabel(row.parish), locationLabel(row.domicileCode, row.domicileName), formatUsd(row.amountCents), formatUsd(row.taxPaidCents)])));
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

function returnsPaintJournalScript(): string {
  return `
function paintJournal(out, result) {
  const lines = (result.gl && result.gl.lines) || [];
  out.appendChild(el('h2', { class: 'panel-subheading' }, 'Journal entry'));
  const journal = table(['Account', 'Debit', 'Credit', 'Memo'], lines.map((ln) => [accountLabel(ln.account), formatUsd(ln.debitCents), formatUsd(ln.creditCents), ln.memo]));
  journal.querySelector('table').classList.add('journal-table');
  out.appendChild(journal);
  const balanced = result.gl && result.gl.totalDebitCents === result.gl.totalCreditCents;
  out.appendChild(el('p', { class: balanced ? 'ok' : 'danger' }, balanced ? 'The journal entry is balanced.' : 'The journal entry is out of balance.'));
  const csvActions = el('div', { class: 'form-actions' });
  const csvBtn = el('button', { type: 'button' }, 'Download spreadsheet');
  csvBtn.addEventListener('click', () => download('return.csv', worksheetCsv(result.r1029 || {}), 'text/csv'));
  csvActions.appendChild(csvBtn);
  out.appendChild(csvActions);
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
      parishLabel(row.parish), locationLabel(row.domicileCode, row.domicileName), formatUsd(row.taxableSalesCents), formatUsd(row.localTaxCents),
    ]);
    out.appendChild(table(['Parish', 'Filing location', 'Taxable sales', 'Local tax'], rows));
  }
  paintJournal(out, result);
}
`;
}

/** Concatenates the return-result painters served with the local UI. */
export function clientReturnPaintScript(): string {
  return `${returnsPaintSalesScript()}${returnsPaintWorksheetScript()}${returnsPaintJournalScript()}${returnsPaintResultScript()}`;
}
