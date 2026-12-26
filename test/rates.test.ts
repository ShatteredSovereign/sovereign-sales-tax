import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyRatePpm } from '../src/core/money.ts';
import { computeLineTaxCents } from '../src/rates/compute.ts';
import { listLouisianaParishes, listStateRates, resolveRate } from '../src/rates/lookup.ts';

describe('state and Louisiana rate tables', () => {
  it('covers 50 states + DC including 0% NOMAD states', () => {
    const rows = listStateRates();
    assert.equal(rows.length, 51);
    for (const code of ['AK', 'DE', 'MT', 'NH', 'OR']) {
      const row = rows.find((r) => r.state === code);
      assert.equal(row?.stateRatePpm, 0);
    }
    const la = rows.find((r) => r.state === 'LA');
    assert.equal(la?.stateRatePpm, 50_000);
    assert.equal(la?.effectiveDate, '2025-01-01');
    assert.ok(la?.tableVersion);
    assert.ok(la?.source);
  });

  it('covers all 64 Louisiana parishes with domicile codes', () => {
    const parishes = listLouisianaParishes();
    assert.equal(parishes.length, 64);
    const codes = new Set(parishes.map((p) => p.parishCode));
    assert.equal(codes.size, 64);
    assert.ok(parishes.every((p) => p.defaultDomicileCode.length === 4));
  });

  it('computes LA 5% + Calcasieu 5.75% and Orleans 5% + 5% in integer cents', () => {
    const calc = computeLineTaxCents({
      amountCents: 10_000,
      state: 'LA',
      parish: 'calcasieu',
      date: '2026-06-15',
    });
    assert.equal(calc.stateTaxCents, 500);
    assert.equal(calc.localTaxCents, 575);
    assert.equal(calc.totalTaxCents, 1075);

    const orleans = computeLineTaxCents({
      amountCents: 10_000,
      state: 'LA',
      parish: 'Orleans',
      date: '2026-06-15',
    });
    assert.equal(orleans.totalTaxCents, 1000);
  });

  it('applies custom municipal overrides and half-even rounding', () => {
    const rate = resolveRate({
      state: 'LA',
      parish: 'jefferson',
      domicileCode: '2699',
      date: '2026-06-15',
      overrides: [{ domicileCode: '2699', localRatePpm: 60_000, name: 'Custom EDD' }],
    });
    assert.equal(rate.localRatePpm, 60_000);
    assert.equal(applyRatePpm(1, 500_000, 'half-up'), 1);
    assert.equal(applyRatePpm(1, 500_000, 'half-even'), 0);
  });
});
