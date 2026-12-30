/** Browser script for LA parish and 50-state rate lookup. */

function rateFormScript(): string {
  return `
  const form = el('form');
  const grid = el('div', { class: 'grid' });
  [['state','State','LA'],['parish','Parish or city','calcasieu'],['date','Date','2026-06-15'],['domicile','Filing location code','']].forEach(([name, label, value]) => {
    const box = el('div');
    box.appendChild(el('label', {}, label));
    const input = el('input', { name, value });
    input.value = value;
    box.appendChild(input);
    grid.appendChild(box);
  });
  form.appendChild(grid);
  form.appendChild(el('button', { class: 'btn-accent', type: 'submit' }, 'Look up rate'));
`;
}

function ratePaintScript(): string {
  return `
function paintRate(out, rate) {
  out.replaceChildren();
  const place = rate.state + (rate.parish ? ' / ' + parishLabel(rate.parish) : '');
  out.appendChild(el('p', {}, place));
  out.appendChild(el('p', {}, 'Filing location: ' + (rate.domicileName || 'Parish default')));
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
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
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
}
`;
}
