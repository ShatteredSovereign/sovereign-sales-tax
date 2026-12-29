/** Table editor for the existing state/parish tax ID map. */
const CLIENT_TAX_IDS_SCRIPT = [
  "function taxIdNexusLabel(status) {\n  const labels = new Map([\n",
  "    ['SAFE', 'Below threshold'],\n    ['APPROACHING_NEXUS', 'Approaching threshold'],\n",
  "    ['NEXUS_TRIGGERED', 'Threshold reached'],\n    ['NO_STATE_SALES_TAX', 'No state sales tax']\n",
  "  ]);\n  return labels.get(status) || 'Needs review';\n",
  "}\n\n",
  "function taxIdJurisdictionIndex(jurisdictions) {\n  const states = (jurisdictions && jurisdictions.states) || [];\n",
  "  const parishes = (jurisdictions && jurisdictions.parishes) || [];\n  function canonical(key) {\n",
  "    const k = String(key).trim();\n    const state = states.find((s) => s.key.toUpperCase() === k.toUpperCase() || s.name.toLowerCase() === k.toLowerCase());\n",
  "    if (state) return state.key;\n    const match = /^LA[:-](.+)$/i.exec(k);\n",
  "    const parish = parishes.find((p) => p.slug === (match ? match[1] : k).toLowerCase());\n    return parish ? parish.key : k;\n",
  "  }\n  function label(key) {\n",
  "    const c = canonical(key);\n    const state = states.find((s) => s.key === c);\n",
  "    if (state) return state.name + ' (' + state.key + ')';\n    const parish = parishes.find((p) => p.key === c);\n",
  "    if (parish) return parish.name + (/ parish$/i.test(parish.name) ? '' : ' Parish') + ', Louisiana';\n    return 'Previously saved jurisdiction';\n",
  "  }\n  return { states, parishes, canonical, label };\n",
  "}\n\n",
  "function createTaxIdEditor(form, stored, jurisdictions) {\n  const index = taxIdJurisdictionIndex(jurisdictions);\n",
  "  const layout = taxIdEditorLayout(form);\n  const rows = [], removed = [];\n",
  "\n  function showError(message, focus) {\n",
  "    layout.error.textContent = message;\n    layout.error.hidden = !message;\n",
  "    if (focus) focus.focus();\n  }\n",
  "  function refresh() {\n    layout.empty.hidden = rows.length > 0;\n",
  "    rows.forEach((row, i) => {\n      row.select.setAttribute('aria-label', 'State or parish, row ' + String(i + 1));\n",
  "      row.input.setAttribute('aria-label', 'Tax ID, row ' + String(i + 1));\n      row.remove.setAttribute('aria-label', 'Remove tax ID, row ' + String(i + 1));\n",
  "    });\n  }\n",
  "  function addRow(original, value, focus) {\n    const choices = [];\n",
  "    const select = el('select');\n    function addOption(parent, key, text) {\n",
  "      const o = el('option', { value: String(choices.length) }, text);\n      choices.push(key);\n",
  "      parent.appendChild(o);\n      return o.value;\n",
  "    }\n    addOption(select, null, 'Choose a state or parish');\n",
  "    const stateGroup = el('optgroup', { label: 'States' });\n    const parishGroup = el('optgroup', { label: 'Louisiana parishes' });\n",
  "    index.states.forEach((s) => addOption(stateGroup, s.key, index.label(s.key)));\n    index.parishes.forEach((p) => addOption(parishGroup, p.key, index.label(p.key)));\n",
  "    select.appendChild(stateGroup);\n    select.appendChild(parishGroup);\n",
  "    if (original !== null) {\n      let selected = choices.indexOf(original);\n",
  "      if (selected < 0) selected = Number(addOption(select, original, index.label(original)));\n      select.value = String(selected);\n",
  "    } else select.value = '0';\n\n",
  "    const input = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Enter tax ID' });\n    input.value = value;\n",
  "    const remove = el('button', { type: 'button' }, 'Remove');\n    const tr = el('tr');\n",
  "    [select, input, remove].forEach((control) => {\n      const td = el('td');\n",
  "      td.appendChild(control);\n      tr.appendChild(td);\n",
  "    });\n    const row = { original, initial: value, select, input, remove,\n",
  "      key() { return choices[Number(select.value)]; } };\n    remove.addEventListener('click', () => {\n",
  "      rows.splice(rows.indexOf(row), 1);\n      if (original !== null) removed.push(original);\n",
  "      tr.remove();\n      showError('');\n",
  "      refresh();\n      layout.add.focus();\n",
  "    });\n    select.addEventListener('change', () => showError(''));\n",
  "    input.addEventListener('input', () => showError(''));\n    rows.push(row);\n",
  "    layout.body.appendChild(tr);\n    refresh();\n",
  "    if (focus) select.focus();\n  }\n",
  "\n  Object.entries(stored || {}).forEach(([key, value]) => addRow(key, String(value), false));\n",
  "  layout.add.addEventListener('click', () => addRow(null, '', true));\n  refresh();\n",
  "\n  function read() {\n",
  "    const result = Object.create(null), moved = [], seen = new Map();\n    showError('');\n",
  "    for (let i = 0; i < rows.length; i++) {\n      const row = rows[i], key = row.key();\n",
  "      const value = row.input.value === row.initial ? row.initial : row.input.value.trim();\n      if (row.original === null && key === null && value === '') continue;\n",
  "      if (key === null) {\n        showError('Choose a state or parish for row ' + String(i + 1) + '.', row.select);\n",
  "        return null;\n      }\n",
  "      const unchanged = row.original !== null && key === row.original;\n      if (value.trim() === '' && !(unchanged && value === row.initial)) {\n",
  "        showError('Enter a tax ID for row ' + String(i + 1) + ', or remove that row.', row.input);\n        return null;\n",
  "      }\n      const c = index.canonical(key);\n",
  "      const previous = seen.get(c);\n      const legacyAliases = previous && unchanged && previous.original === previous.key() && previous.key() !== key;\n",
  "      if (previous && !legacyAliases) {\n        showError('This state or parish is entered more than once. Keep one tax ID for each.', row.select);\n",
  "        return null;\n      }\n",
  "      seen.set(c, row);\n      result[key] = value;\n",
  "      if (row.original !== null && !unchanged) moved.push({ from: row.original, to: key });\n    }\n",
  "    return { stateTaxIds: result, taxIdChanges: { removed: removed.slice(), moved } };\n  }\n",
  "  return { read, showError };\n}\n",
  "\nfunction taxIdEditorLayout(form) {\n",
  "  const section = el('section', { class: 'tax-id-editor', 'aria-labelledby': 'tax-id-heading' });\n  section.appendChild(el('h3', { id: 'tax-id-heading' }, 'State / parish tax IDs'));\n",
  "  const tbl = el('table', { class: 'tax-id-table' });\n  const cols = el('colgroup');\n",
  "  ['jurisdiction', 'number', 'action'].forEach((name) => cols.appendChild(el('col', { class: 'tax-id-' + name })));\n  tbl.appendChild(cols);\n",
  "  const head = el('thead'), headRow = el('tr'), body = el('tbody');\n  ['State / Parish', 'Tax ID', 'Actions'].forEach((name) => headRow.appendChild(el('th', { scope: 'col' }, name)));\n",
  "  head.appendChild(headRow);\n  tbl.appendChild(head);\n",
  "  tbl.appendChild(body);\n  const empty = el('p', { class: 'hint' }, 'No state or parish tax IDs added yet.');\n",
  "  const error = el('p', { class: 'danger', role: 'alert' });\n  error.hidden = true;\n",
  "  const add = el('button', { type: 'button', class: 'tax-id-add' }, 'Add tax ID');\n  [tbl, empty, error, add].forEach((node) => section.appendChild(node));\n",
  "  form.appendChild(section);\n  return { body, empty, error, add };\n",
  "}\n",
].join('');
// The profile response already contains only masked identifiers.
const TRACKER_IDS_SCRIPT = "function savedTrackerIds(ids, jurisdictions) {\n  const index = taxIdJurisdictionIndex(jurisdictions), result = new Map();\n  Object.entries(ids).forEach(([key, value]) => {\n    const canonical = index.canonical(key), raw = String(value || '').trim();\n    if (!raw || result.has(canonical)) return;\n    const compact = raw.replace(/[^A-Za-z0-9]/g, '');\n    result.set(canonical, compact.length <= 4 ? '****' : '****' + compact.slice(-4));\n  });\n  return result;\n}\n";
/** Returns the browser script for editing state and parish tax IDs. */
export function clientTaxIdsScript(): string { return CLIENT_TAX_IDS_SCRIPT + TRACKER_IDS_SCRIPT; }

// Company setup controls. Stored identifiers remain unchanged.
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
  const placeholders = { legalName: 'Enter the company or business name', ein: 'Optional, 9 digits',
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
