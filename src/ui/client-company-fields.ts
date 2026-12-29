/** Accessible company setup controls. Stored identifiers and values remain unchanged. */
const SCRIPT = `
function companySelect(name, options) {
  const select = el('select', { name });
  const current = String(options.current || '');
  if (!options.choices.some(([value]) => value === current)) {
    options.choices.unshift([current, options.unknown ? options.unknown : 'Not specified']);
  }
  options.choices.forEach(([value, label]) => select.appendChild(el('option', { value }, label)));
  select.value = current;
  return select;
}

function companyBasisControl(value) {
  const current = String(value || 'accrual').toLowerCase();
  const choices = [['accrual', 'Accrual'], ['cash', 'Cash']];
  if (current === 'hybrid') choices.push(['hybrid', 'Hybrid (accrual and cash)']);
  return companySelect('accountingBasis', { current, choices });
}

function companyEntityControl(value) {
  return companySelect('entityType', { current: value, choices: [
    ['', 'Not specified'], ['sole_prop', 'Sole proprietorship'], ['smllc', 'Single-member LLC'],
    ['llc_multi', 'Multi-member LLC'], ['partnership', 'Partnership'], ['s_corp', 'S corporation'],
    ['c_corp', 'C corporation'], ['nonprofit', 'Nonprofit organization'], ['trust', 'Trust'],
    ['individual', 'Individual'], ['estate', 'Estate'],
  ] });
}

function companyStateControl(value, jurisdictions) {
  const states = (jurisdictions && jurisdictions.states) || [];
  return companySelect('state', { current: value, choices: [
    ['', 'Choose a state'], ...states.map((s) => [s.key, s.name + ' (' + s.key + ')']),
  ] });
}

function companyFiscalControl(value) {
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  return companySelect('fiscalYearStart', { current: value || '01-01', unknown: 'Previously saved date (' + value + ')',
    choices: months.map((month, i) => [String(i + 1).padStart(2, '0') + '-01', month + ' 1' + (i === 0 ? ' (calendar year)' : '')]) });
}

function companyReferenceControl(value, data) {
  // Keep the internal identifier for existing books without asking the user to manage it.
  return el('input', { type: 'hidden', name: 'companyId', value: value || data.clientId || 'COMPANY' });
}

function companyControl(name, value, data) {
  const controls = {
    accountingBasis: () => companyBasisControl(value),
    entityType: () => companyEntityControl(value),
    state: () => companyStateControl(value, data.taxIdJurisdictions),
    fiscalYearStart: () => companyFiscalControl(value),
  };
  if (Object.prototype.hasOwnProperty.call(controls, name)) return controls[name]();
  const placeholders = { legalName: 'Enter the company or business name', ein: 'Optional, e.g. 12-3456789',
    address: 'Street, city, state, ZIP code' };
  const input = el('input', { name, value, placeholder: placeholders[name] || '' });
  input.value = value;
  return input;
}

function appendCompanyField(grid, definition, data) {
  const [name, label, value] = definition;
  if (name === 'companyId') {
    grid.appendChild(companyReferenceControl(value, data));
    return;
  }
  const box = el('div');
  const id = 'company-profile-' + name;
  const labelNode = el('label', { for: id }, label);
  const control = companyControl(name, value, data);
  control.setAttribute('id', id);
  box.appendChild(labelNode);
  box.appendChild(control);
  grid.appendChild(box);
}
`;
/** Browser controls for the company setup form. */
export function clientCompanyFieldsScript(): string { return SCRIPT; }
