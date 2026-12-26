import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateNexusState, getNexusThreshold } from '../src/nexus/evaluate.ts';
import { NEXUS_THRESHOLDS } from '../src/nexus/thresholds-data.ts';

describe('economic nexus monitor', () => {
  it('covers 45 sales-tax states + DC and notes LA $100,000 only', () => {
    assert.equal(NEXUS_THRESHOLDS.length, 51);
    const taxed = NEXUS_THRESHOLDS.filter((r) => r.combinator !== 'none');
    assert.equal(taxed.length, 46);
    const ak = getNexusThreshold('AK');
    assert.equal(ak.combinator, 'none');
    const la = getNexusThreshold('LA');
    assert.equal(la.salesThresholdCents, 10_000_000);
    assert.equal(la.transactionThreshold, null);
    assert.equal(la.combinator, 'sales-only');
  });

  it('flags APPROACHING at 80% and TRIGGERED at 100% with exact cents', () => {
    const approaching = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'LA', amountCents: 8_000_000 }],
      'LA',
      '2026-06-30',
      'calendar-year',
    );
    assert.equal(approaching.status, 'APPROACHING_NEXUS');
    assert.equal(approaching.salesCents, 8_000_000);
    assert.equal(approaching.salesRatioBps, 8_000);

    const triggered = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'LA', amountCents: 10_000_000 }],
      'LA',
      '2026-06-30',
      'calendar-year',
    );
    assert.equal(triggered.status, 'NEXUS_TRIGGERED');
    assert.equal(triggered.transactionCount, 1);
  });

  it('uses rolling 12-month windows and transaction tests where applicable', () => {
    const sales = Array.from({ length: 200 }, () => ({
      date: '2026-03-01',
      destinationState: 'GA',
      amountCents: 100,
    }));
    const ga = evaluateNexusState(sales, 'GA', '2026-06-30', 'rolling-12');
    assert.equal(ga.status, 'NEXUS_TRIGGERED');
    assert.equal(ga.transactionCount, 200);

    const old = evaluateNexusState(
      [{ date: '2024-01-01', destinationState: 'LA', amountCents: 10_000_000 }],
      'LA',
      '2026-06-30',
      'rolling-12',
    );
    assert.equal(old.status, 'SAFE');
    assert.equal(old.salesCents, 0);
  });
});
