import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeLineTaxCents } from '../src/rates/compute.ts';
import { evaluateNexus } from '../src/nexus/evaluate.ts';

describe('stress volume', () => {
  it('computes 5,000 LA line taxes and a 2,000-row nexus window', () => {
    let total = 0;
    for (let i = 0; i < 5_000; i += 1) {
      total += computeLineTaxCents({
        amountCents: 10_000 + (i % 17),
        state: 'LA',
        parish: 'orleans',
        date: '2026-06-15',
      }).totalTaxCents;
    }
    assert.ok(total > 0);
    const sales = Array.from({ length: 2_000 }, (_, i) => ({
      date: '2026-06-01',
      destinationState: i % 2 === 0 ? 'LA' : 'TX',
      amountCents: 1_000,
    }));
    const rows = evaluateNexus(sales, '2026-06-30', 'calendar-year');
    assert.equal(rows.length, 51);
  });
});
