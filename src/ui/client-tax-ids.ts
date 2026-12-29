/** Table editor for the existing state/parish tax ID map. */
const CLIENT_TAX_IDS_SCRIPT = String.raw`function taxIdNexusLabel(status) {
  const labels = new Map([
    ['SAFE', 'Below threshold'],
    ['APPROACHING_NEXUS', 'Approaching threshold'],
    ['NEXUS_TRIGGERED', 'Threshold reached'],
    ['NO_STATE_SALES_TAX', 'No state sales tax']
  ]);
  return labels.get(status) || 'Needs review';
}

function taxIdJurisdictionIndex(jurisdictions) {
  const states = (jurisdictions && jurisdictions.states) || [];
  const parishes = (jurisdictions && jurisdictions.parishes) || [];
  function canonical(key) {
    const k = String(key).trim();
    const state = states.find((s) => s.key.toUpperCase() === k.toUpperCase() || s.name.toLowerCase() === k.toLowerCase());
    if (state) return state.key;
    const match = /^LA[:-](.+)$/i.exec(k);
    const parish = parishes.find((p) => p.slug === (match ? match[1] : k).toLowerCase());
    return parish ? parish.key : k;
  }
  function label(key) {
    const c = canonical(key);
    const state = states.find((s) => s.key === c);
    if (state) return state.name + ' (' + state.key + ')';
    const parish = parishes.find((p) => p.key === c);
    if (parish) return parish.name + (/ parish$/i.test(parish.name) ? '' : ' Parish') + ', Louisiana';
    return 'Previously saved jurisdiction';
  }
  return { states, parishes, canonical, label };
}

function createTaxIdEditor(form, stored, jurisdictions) {
  const index = taxIdJurisdictionIndex(jurisdictions);
  const layout = taxIdEditorLayout(form);
  const rows = [], removed = [];

  function showError(message, focus) {
    layout.error.textContent = message;
    layout.error.hidden = !message;
    if (focus) focus.focus();
  }
  function refresh() {
    layout.empty.hidden = rows.length > 0;
    rows.forEach((row, i) => {
      row.select.setAttribute('aria-label', 'State or parish, row ' + String(i + 1));
      row.input.setAttribute('aria-label', 'Tax ID, row ' + String(i + 1));
      row.remove.setAttribute('aria-label', 'Remove tax ID, row ' + String(i + 1));
    });
  }
  function addRow(original, value, focus) {
    const choices = [];
    const select = el('select');
    function addOption(parent, key, text) {
      const o = el('option', { value: String(choices.length) }, text);
      choices.push(key);
      parent.appendChild(o);
      return o.value;
    }
    addOption(select, null, 'Choose a state or parish');
    const stateGroup = el('optgroup', { label: 'States' });
    const parishGroup = el('optgroup', { label: 'Louisiana parishes' });
    index.states.forEach((s) => addOption(stateGroup, s.key, index.label(s.key)));
    index.parishes.forEach((p) => addOption(parishGroup, p.key, index.label(p.key)));
    select.appendChild(stateGroup);
    select.appendChild(parishGroup);
    if (original !== null) {
      let selected = choices.indexOf(original);
      if (selected < 0) selected = Number(addOption(select, original, index.label(original)));
      select.value = String(selected);
    } else select.value = '0';

    const input = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Enter tax ID' });
    input.value = value;
    const remove = el('button', { type: 'button' }, 'Remove');
    const tr = el('tr');
    [select, input, remove].forEach((control) => {
      const td = el('td');
      td.appendChild(control);
      tr.appendChild(td);
    });
    const row = { original, initial: value, select, input, remove,
      key() { return choices[Number(select.value)]; } };
    remove.addEventListener('click', () => {
      rows.splice(rows.indexOf(row), 1);
      if (original !== null) removed.push(original);
      tr.remove();
      showError('');
      refresh();
      layout.add.focus();
    });
    select.addEventListener('change', () => showError(''));
    input.addEventListener('input', () => showError(''));
    rows.push(row);
    layout.body.appendChild(tr);
    refresh();
    if (focus) select.focus();
  }

  Object.entries(stored || {}).forEach(([key, value]) => addRow(key, String(value), false));
  layout.add.addEventListener('click', () => addRow(null, '', true));
  refresh();

  function read() {
    const result = Object.create(null), moved = [], seen = new Map();
    showError('');
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], key = row.key();
      const value = row.input.value === row.initial ? row.initial : row.input.value.trim();
      if (row.original === null && key === null && value === '') continue;
      if (key === null) {
        showError('Choose a state or parish for row ' + String(i + 1) + '.', row.select);
        return null;
      }
      const unchanged = row.original !== null && key === row.original;
      if (value.trim() === '' && !(unchanged && value === row.initial)) {
        showError('Enter a tax ID for row ' + String(i + 1) + ', or remove that row.', row.input);
        return null;
      }
      const c = index.canonical(key);
      const previous = seen.get(c);
      const legacyAliases = previous && unchanged && previous.original === previous.key() && previous.key() !== key;
      if (previous && !legacyAliases) {
        showError('This state or parish is entered more than once. Keep one tax ID for each.', row.select);
        return null;
      }
      seen.set(c, row);
      result[key] = value;
      if (row.original !== null && !unchanged) moved.push({ from: row.original, to: key });
    }
    return { stateTaxIds: result, taxIdChanges: { removed: removed.slice(), moved } };
  }
  return { read, showError };
}

function taxIdEditorLayout(form) {
  const section = el('section', { class: 'tax-id-editor', 'aria-labelledby': 'tax-id-heading' });
  section.appendChild(el('h3', { id: 'tax-id-heading' }, 'State / parish tax IDs'));
  const tbl = el('table', { class: 'tax-id-table' });
  const cols = el('colgroup');
  ['jurisdiction', 'number', 'action'].forEach((name) => cols.appendChild(el('col', { class: 'tax-id-' + name })));
  tbl.appendChild(cols);
  const head = el('thead'), headRow = el('tr'), body = el('tbody');
  ['State / Parish', 'Tax ID', 'Actions'].forEach((name) => headRow.appendChild(el('th', { scope: 'col' }, name)));
  head.appendChild(headRow);
  tbl.appendChild(head);
  tbl.appendChild(body);
  const empty = el('p', { class: 'hint' }, 'No state or parish tax IDs added yet.');
  const error = el('p', { class: 'danger', role: 'alert' });
  error.hidden = true;
  const add = el('button', { type: 'button', class: 'tax-id-add' }, 'Add tax ID');
  [tbl, empty, error, add].forEach((node) => section.appendChild(node));
  form.appendChild(section);
  return { body, empty, error, add };
}
`;
export function clientTaxIdsScript(): string { return CLIENT_TAX_IDS_SCRIPT; }
