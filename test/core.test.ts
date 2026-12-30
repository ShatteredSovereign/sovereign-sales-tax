import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkForUpdate, isNewerVersion } from '../src/cli/check-update.ts';
import { canonicalEqual, canonicalJson } from '../src/core/canonical.ts';
import { isCurrentPackageVersion, packageBanner, tableReleaseLabel } from '../src/version.ts';
import { addCalendarMonths, isIsoDate } from '../src/core/dates.ts';
import { encodeCsv, formatCents, percentToPpm, ppmToPercent } from '../src/core/money.ts';
import { evaluateExemption } from '../src/certificates/evaluate.ts';
import { evaluateNexusState } from '../src/nexus/evaluate.ts';
import { computeVendorCompensation, LA_STATE_VENDOR_COMP, monthsForFrequency } from '../src/returns/vendor-comp.ts';
import { periodBounds } from '../src/returns/period.ts';
import { getLouisianaParish, resolveRate } from '../src/rates/lookup.ts';

describe('core money, dates, canonical, and update helpers', () => {
  it('formats cents, percents, and CSV without floats', () => {
    assert.equal(formatCents(1075), '10.75');
    assert.equal(formatCents(-5), '-0.05');
    assert.equal(percentToPpm('5.00'), 50_000);
    assert.equal(percentToPpm('6.875'), 68_750);
    assert.equal(ppmToPercent(50_000), '5.00%');
    assert.equal(ppmToPercent(107_500), '10.75%');
    assert.equal(ppmToPercent(68_750), '6.875%');
    assert.equal(ppmToPercent(0), '0.00%');
    assert.match(encodeCsv([['=1+1', 'a,b']]), /'=1\+1/);
  });

  it('validates ISO dates and clamps month arithmetic', () => {
    assert.equal(isIsoDate('2026-02-29'), false);
    assert.equal(isIsoDate('2024-02-29'), true);
    assert.equal(addCalendarMonths('2026-03-31', -1), '2026-02-28');
  });

  it('canonicalizes objects with sorted keys', () => {
    assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
    assert.equal(canonicalEqual({ b: 1, a: 2 }, { a: 2, b: 1 }), true);
    assert.equal(packageBanner(), 'sovereign-sales-tax 0.2.0');
    assert.equal(isCurrentPackageVersion('0.2.0'), true);
    assert.equal(tableReleaseLabel(), '2026.12.26 (2026-12-26)');
  });

  it('compares semver and interprets a mocked registry', async () => {
    assert.equal(isNewerVersion('0.1.0', '0.1.1'), true);
    const unpublished = await checkForUpdate({
      packageName: 'sovereign-sales-tax',
      currentVersion: '0.1.0',
      fetcher: () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) }),
    });
    assert.equal(unpublished.status, 'unpublished');
    const newer = await checkForUpdate({
      packageName: 'sovereign-sales-tax',
      currentVersion: '0.1.0',
      fetcher: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '0.2.0' }) }),
    });
    assert.equal(newer.status, 'update-available');
  });
});

describe('exemption, nexus, vendor comp, and period helpers', () => {
  it('blocks missing certificates and NOMAD nexus states', () => {
    const missing = evaluateExemption({
      certificates: [],
      issuingState: 'LA',
      transactionDate: '2026-06-01',
      customerId: 'CUST',
    });
    assert.equal(missing.allowed, false);
    assert.equal(missing.reason, 'CERT_MISSING');
    const de = evaluateNexusState([], 'DE', '2026-06-30', 'calendar-year');
    assert.equal(de.status, 'NO_STATE_SALES_TAX');
  });

  it('zeros untimely vendor compensation and resolves quarterly bounds', () => {
    assert.equal(
      computeVendorCompensation({
        taxDueCents: 5_000,
        timely: false,
        monthsInPeriod: 1,
        rule: LA_STATE_VENDOR_COMP,
      }),
      0,
    );
    assert.equal(monthsForFrequency('quarterly'), 3);
    const q = periodBounds(2026, 'quarterly', 1);
    assert.equal(q.periodKey, '2026-Q1');
    assert.equal(q.end, '2026-03-31');
  });

  it('looks up first-class Louisiana parishes and rejects unknown domiciles', () => {
    assert.equal(getLouisianaParish('10').slug, 'calcasieu');
    assert.throws(() => resolveRate({
      state: 'LA',
      parish: 'calcasieu',
      domicileCode: '9999',
      date: '2026-06-15',
    }));
  });
});
