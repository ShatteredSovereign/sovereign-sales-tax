import { performance } from 'node:perf_hooks';
import { computeLineTaxCents } from '../dist/rates/compute.js';
import { evaluateNexus } from '../dist/nexus/evaluate.js';

function time(label, n, fn) {
  const start = performance.now();
  fn();
  const ms = performance.now() - start;
  const perSec = Math.round((n / ms) * 1000);
  console.log(`${label}: ${n} ops in ${ms.toFixed(1)} ms (~${String(perSec)}/sec)`);
  return { label, n, ms, perSec };
}

time('computeLineTaxCents LA Orleans', 10_000, () => {
  for (let i = 0; i < 10_000; i += 1) {
    computeLineTaxCents({ amountCents: 10_000, state: 'LA', parish: 'orleans', date: '2026-06-15' });
  }
});

const sales = Array.from({ length: 5_000 }, (_, i) => ({
  date: '2026-06-01',
  destinationState: i % 2 === 0 ? 'LA' : 'TX',
  amountCents: 2_500,
}));
time('evaluateNexus 51 jurisdictions', 1, () => {
  evaluateNexus(sales, '2026-06-30', 'calendar-year');
});
