/** Browser scripts for returns, rate lookup, and display formatting. */
export { clientReturnsScript, returnsPanelTitle } from './client-returns.ts';

/** Browser helpers that format addresses, dollars, and tax rates for display. */
export function clientFormatScript(): string {
  return `
function formatAddress(address) {
  if (typeof address === 'string') return address;
  if (!address || typeof address !== 'object' || Array.isArray(address)) return '';
  const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : '');
  const line1 = text(address.line1) || text(address.street);
  const region = [text(address.state), text(address.postalCode) || text(address.zip)].filter(Boolean).join(' ');
  const locality = [text(address.city), region].filter(Boolean).join(', ');
  const country = text(address.country);
  const parts = [line1, text(address.line2), locality];
  if (country && country.toUpperCase() !== 'US') parts.push(country);
  return parts.filter(Boolean).join(', ');
}
function formatUsd(cents) {
  const n = Number(cents);
  const safe = Number.isFinite(n) ? Math.trunc(n) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const grouped = String(Math.floor(abs / 100)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
  return sign + '$' + grouped + '.' + String(abs % 100).padStart(2, '0');
}
function formatRate(ppm) {
  const n = Number(ppm);
  if (!Number.isFinite(n) || n < 0) return '0.00%';
  const whole = Math.floor(n / 10000);
  let frac = String(Math.trunc(n) % 10000).padStart(4, '0');
  while (frac.length > 2 && frac.endsWith('0')) frac = frac.slice(0, -1);
  return String(whole) + '.' + frac + '%';
}
function parishLabel(slug) {
  const text = String(slug || '').trim();
  if (!text) return '';
  return text.split(/[-_\\s]+/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}
`;
}

/** Browser helpers for filing-location and filing-period choices. */
export function clientChoiceScript(): string {
  return `
function locationLabel(code, name) {
  const id = String(code || '').trim();
  const label = String(name || '').trim();
  if (label && id) return label + ' (' + id + ')';
  return label || id;
}
async function fillLocationSelect(select, parish, preferred) {
  select.replaceChildren();
  select.appendChild(el('option', { value: '' }, 'Choose a filing location'));
  if (!String(parish || '').trim()) return;
  const data = await api('/api/locations?parish=' + encodeURIComponent(parish));
  (data.locations || []).forEach((row) => select.appendChild(el('option', { value: row.code }, locationLabel(row.code, row.name))));
  const pick = preferred || data.suggestedCode || '';
  if (pick) select.value = pick;
}
function periodChoices(frequency) {
  if (frequency === 'quarterly') return [['1', 'First quarter'], ['2', 'Second quarter'], ['3', 'Third quarter'], ['4', 'Fourth quarter']];
  if (frequency === 'annual') return [['1', 'Full year']];
  return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((name, i) => [String(i + 1), name]);
}
function fillPeriodSelect(select, frequency, current) {
  const choices = periodChoices(frequency);
  select.replaceChildren();
  choices.forEach(([value, label]) => select.appendChild(el('option', { value }, label)));
  select.value = choices.some(([value]) => value === current) ? current : choices[0][0];
}
`;
}

function rateFormScript(): string {
  return `
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  [['state','State','LA'],['parish','Parish or city','calcasieu'],['date','Date','2026-06-15']].forEach(([name, label, value]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    const input = el('input', { name, value });
    input.value = value;
    box.appendChild(input);
    grid.appendChild(box);
  });
  form.appendChild(grid);
  const locationBox = el('div', { class: 'location-choice' });
  locationBox.appendChild(el('label', {}, 'Filing location'));
  const locationSelect = el('select', { name: 'domicile' });
  locationBox.appendChild(locationSelect);
  form.appendChild(locationBox);
  const lookupActions = el('div', { class: 'form-actions' });
  lookupActions.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Look up rate'));
  form.appendChild(lookupActions);
`;
}

function ratePaintScript(): string {
  return `
function paintRate(out, rate) {
  out.replaceChildren();
  const place = rate.state + (rate.parish ? ' / ' + parishLabel(rate.parish) : '');
  out.appendChild(el('p', {}, place));
  out.appendChild(el('p', {}, 'Filing location: ' + locationLabel(rate.domicileCode, rate.domicileName)));
  out.appendChild(table(['Component', 'Percent'], [
    ['State', formatRate(rate.stateRatePpm)],
    ['Local', formatRate(rate.localRatePpm)],
    ['Combined', formatRate(rate.combinedRatePpm)],
  ]));
}
`;
}

/** Browser script for LA parish and 50-state rate lookup. */
export function clientRatesScript(): string {
  return `${ratePaintScript()}
async function renderRates() {
  const panel = $('panel-rates');
  panel.replaceChildren();
  panel.appendChild(el('h2', {}, 'Rate Lookup'));
${rateFormScript()}
  const out = el('div', { class: 'rate-result' });
  const refreshLocations = async () => {
    try { await fillLocationSelect(form.elements.domicile, field(form, 'parish'), ''); }
    catch (err) {
      out.replaceChildren();
      out.appendChild(el('p', { class: 'danger', role: 'alert' }, err instanceof Error ? err.message : 'Filing locations could not be loaded.'));
    }
  };
  form.elements.parish.addEventListener('change', refreshLocations);
  form.elements.state.addEventListener('change', refreshLocations);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      if (field(form, 'state').toUpperCase() === 'LA' && !field(form, 'domicile')) {
        throw new Error('Choose a filing location before looking up the rate.');
      }
      const params = new URLSearchParams({
        state: field(form, 'state'), parish: field(form, 'parish'),
        date: field(form, 'date'), domicile: field(form, 'domicile'),
      });
      paintRate(out, await api('/api/rate?' + params.toString()));
    } catch (err) {
      out.replaceChildren();
      out.appendChild(el('p', { class: 'danger', role: 'alert' }, err instanceof Error ? err.message : 'The rate could not be looked up.'));
    }
  });
  panel.appendChild(form);
  panel.appendChild(out);
  await refreshLocations();
}
`;
}
