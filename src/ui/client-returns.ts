/** Browser scripts for importing sales, preparing returns, and saving drafts. */
import { clientReturnPaintScript } from './client-return-paint.ts';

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
  [['state','State','LA'],['parish','Parish','calcasieu']].forEach(([name, label, value]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    const input = el('input', { name, value });
    input.value = value;
    box.appendChild(input);
    geo.appendChild(box);
  });
  importForm.appendChild(geo);
  const locationBox = el('div', { class: 'location-choice' });
  locationBox.appendChild(el('label', {}, 'Filing location'));
  locationBox.appendChild(el('select', { name: 'domicile' }));
  importForm.appendChild(locationBox);
  importForm.appendChild(el('label', {}, 'Sales spreadsheet or file'));
  importForm.appendChild(el('input', { type: 'file', name: 'salesFile', accept: '.csv,.json,text/csv,application/json' }));
  importForm.appendChild(el('label', {}, 'Or paste sales rows'));
  importForm.appendChild(el('textarea', { name: 'salesText' }));
  importForm.appendChild(el('label', {}, 'Purchases spreadsheet or file'));
  importForm.appendChild(el('input', { type: 'file', name: 'purchasesFile', accept: '.csv,.json,text/csv,application/json' }));
  importForm.appendChild(el('label', {}, 'Or paste purchases rows'));
  importForm.appendChild(el('textarea', { name: 'purchasesText' }));
  const importActions = el('div', { class: 'form-actions' });
  importActions.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Import sales'));
  importForm.appendChild(importActions);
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
    if (name === 'frequency' || name === 'period') {
      const select = el('select', { name });
      if (name === 'frequency') {
        [['monthly','Monthly'],['quarterly','Quarterly'],['annual','Annual']].forEach(([value, text]) => select.appendChild(el('option', { value }, text)));
      }
      box.appendChild(select);
    } else {
      box.appendChild(el('input', { name, value: name === 'year' ? String(new Date().getUTCFullYear()) : name === 'state' ? 'LA' : '' }));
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

function returnsHandlersScript(): string {
  return `
  const refreshImportLocations = async () => {
    try { await fillLocationSelect(importForm.elements.domicile, field(importForm, 'parish'), ''); }
    catch (err) {
      importNotice.className = 'danger';
      importNotice.textContent = err instanceof Error ? err.message : 'Filing locations could not be loaded.';
    }
  };
  importForm.elements.parish.addEventListener('change', refreshImportLocations);
  importForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      if (field(importForm, 'state').toUpperCase() === 'LA' && !field(importForm, 'domicile')) {
        throw new Error('Choose a filing location before importing sales.');
      }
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
${clientReturnPaintScript()}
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
  fillPeriodSelect(form.elements.period, field(form, 'frequency'), '6');
  form.elements.frequency.addEventListener('change', () => fillPeriodSelect(form.elements.period, field(form, 'frequency'), field(form, 'period')));
  await refreshImportLocations();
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