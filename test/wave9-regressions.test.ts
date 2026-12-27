import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { loadEntityProfileIfPresent, maskEin, parseEntityProfile } from '../src/profile/index.ts';
import { resolveRate } from '../src/rates/lookup.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { resolveDaysLate } from '../src/returns/penalty.ts';
import type { ClientStore, SaleRecord } from '../src/store/types.ts';

const SUB_PARISH = [
  { parish: 'caddo', domicileCode: '0904', localRatePpm: 46_000, parishDefaultPpm: 33_500 },
  { parish: 'calcasieu', domicileCode: '1007', localRatePpm: 42_500, parishDefaultPpm: 57_500 },
  { parish: 'jefferson', domicileCode: '2602', localRatePpm: 55_500, parishDefaultPpm: 47_500 },
  { parish: 'lafayette', domicileCode: '2804', localRatePpm: 55_000, parishDefaultPpm: 40_000 },
  { parish: 'lafourche', domicileCode: '2912', localRatePpm: 54_000, parishDefaultPpm: 46_500 },
  { parish: 'lafourche', domicileCode: '2901', localRatePpm: 53_500, parishDefaultPpm: 46_500 },
] as const;

const COMPLETE_PROFILE = {
  schemaVersion: 'sovereign.entity-profile.v1',
  companyId: 'ACME',
  legalName: 'Acme LLC',
  entityType: 'llc',
  ein: '123456789',
  address: '100 Main',
  state: 'LA',
  fiscalYearStart: '01-01',
  accountingBasis: 'accrual',
  stateTaxIds: { LA: 'LA-1' },
  payrollAccountIds: { LA: 'PR-1' },
};

function laSale(over: Partial<SaleRecord> & Pick<SaleRecord, 'saleId' | 'amountCents'>): SaleRecord {
  return { date: '2026-06-15', destinationState: 'LA', parish: 'calcasieu', domicileCode: '1008', ...over };
}

function store(sales: SaleRecord[]): ClientStore {
  return {
    schemaVersion: 1, clientId: 'ACME', clientName: 'Acme LLC', taxYear: 2026,
    registrations: [], certificates: [], sales, purchases: [], nexusHistory: [], returns: {},
  };
}

describe('Wave 9 P1 historical sub-parish locality rates', () => {
  it('keeps each sub-parish local rate on historical and current dates', () => {
    for (const row of SUB_PARISH) {
      const historical = resolveRate({
        state: 'LA', parish: row.parish, domicileCode: row.domicileCode, date: '2024-12-31',
      });
      assert.equal(historical.domicileCode, row.domicileCode);
      assert.equal(historical.stateRatePpm, 44_500);
      assert.equal(historical.localRatePpm, row.localRatePpm);
      assert.notEqual(historical.localRatePpm, row.parishDefaultPpm);

      const stateChange = resolveRate({
        state: 'LA', parish: row.parish, domicileCode: row.domicileCode, date: '2025-01-01',
      });
      assert.equal(stateChange.domicileCode, row.domicileCode);
      assert.equal(stateChange.stateRatePpm, 50_000);
      assert.equal(stateChange.localRatePpm, row.localRatePpm);

      const current = resolveRate({
        state: 'LA', parish: row.parish, domicileCode: row.domicileCode, date: '2026-06-15',
      });
      assert.equal(current.domicileCode, row.domicileCode);
      assert.equal(current.stateRatePpm, 50_000);
      assert.equal(current.localRatePpm, row.localRatePpm);
    }
  });

  it('returns Calcasieu Ward 1 1007 at 4.25% local plus 4.45% state on 2024-12-31', () => {
    const rate = resolveRate({
      state: 'LA', parish: 'calcasieu', domicileCode: '1007', date: '2024-12-31',
    });
    assert.equal(rate.domicileCode, '1007');
    assert.equal(rate.localRatePpm, 42_500);
    assert.equal(rate.stateRatePpm, 44_500);
    assert.equal(rate.combinedRatePpm, 87_000);
    const parishDefault = resolveRate({
      state: 'LA', parish: 'calcasieu', domicileCode: '1008', date: '2024-12-31',
    });
    assert.equal(parishDefault.localRatePpm, 57_500);
  });

  it('keeps locality rates across parish schedule dates after the 2025 state-rate change', () => {
    assert.equal(resolveRate({
      state: 'LA', parish: 'caddo', domicileCode: '0904', date: '2025-06-30',
    }).localRatePpm, 46_000);
    assert.equal(resolveRate({
      state: 'LA', parish: 'lafayette', domicileCode: '2804', date: '2025-09-30',
    }).localRatePpm, 55_000);
    assert.equal(resolveRate({
      state: 'LA', parish: 'caddo', domicileCode: '0904', date: '2025-07-01',
    }).localRatePpm, 46_000);
    assert.equal(resolveRate({
      state: 'LA', parish: 'lafayette', domicileCode: '2804', date: '2025-10-01',
    }).localRatePpm, 55_000);
  });
});

describe('Wave 9 P2 explicit daysLate 0 vs late filedDate', () => {
  it('derives days late from filedDate when daysLate is explicitly 0', () => {
    assert.equal(resolveDaysLate({
      daysLate: 0, dueDate: '2026-07-20', filedDate: '2026-07-25',
    }), 5);
    assert.equal(resolveDaysLate({
      daysLate: 0, dueDate: '2026-07-20', filedDate: '2026-07-20',
    }), 0);
    assert.equal(resolveDaysLate({ daysLate: 0 }), 0);
    assert.equal(resolveDaysLate({
      daysLate: 45, dueDate: '2026-07-20', filedDate: '2026-07-20',
    }), 45);
  });

  it('does not let daysLate 0 suppress a late-filing penalty', () => {
    const ws = prepareReturn({
      store: store([laSale({ saleId: 'S2', amountCents: 9_000_000, date: '2026-06-10' })]),
      periodKey: '2026-06',
      frequency: 'monthly',
      state: 'LA',
      timely: true,
      periodStart: '2026-06-01',
      periodEnd: '2026-06-30',
      dueDate: '2026-07-20',
      filedDate: '2026-07-25',
      daysLate: 0,
    });
    assert.equal(ws.daysLate, 5);
    assert.equal(ws.penaltyCents, 22_500);
    assert.equal(ws.vendorCompensationCents, 0);
  });
});

describe('Wave 9 P2 strict entity-profile.json schema validation', () => {
  it('fails closed on missing required fields and explicit null values', () => {
    assert.throws(() => parseEntityProfile({
      schemaVersion: 'sovereign.entity-profile.v1',
      companyId: 'ACME',
    }));
    assert.throws(() => parseEntityProfile({ ...COMPLETE_PROFILE, legalName: null }));
    assert.equal(parseEntityProfile({ ...COMPLETE_PROFILE, ein: null }).ein, undefined);
    assert.equal(parseEntityProfile({ ...COMPLETE_PROFILE, address: null }).address, undefined);
    assert.equal(parseEntityProfile({ ...COMPLETE_PROFILE, accountingBasis: null }).accountingMethod, 'accrual');
    assert.deepEqual(parseEntityProfile({ ...COMPLETE_PROFILE, stateTaxIds: null }).stateTaxIds, {});
    assert.deepEqual(parseEntityProfile({ ...COMPLETE_PROFILE, payrollAccountIds: null }).payrollAccountIds, {});
    const missingLegal = { ...COMPLETE_PROFILE } as Record<string, unknown>;
    delete missingLegal['legalName'];
    assert.throws(() => parseEntityProfile(missingLegal));
  });

  it('rejects invalid EIN formats and keeps last-4 masking', () => {
    assert.throws(() => parseEntityProfile({ ...COMPLETE_PROFILE, ein: '12345' }));
    assert.throws(() => parseEntityProfile({ ...COMPLETE_PROFILE, ein: 'ABCDEFGHI' }));
    assert.throws(() => parseEntityProfile({ ...COMPLETE_PROFILE, ein: '12 3456789' }));
    const digits = parseEntityProfile(COMPLETE_PROFILE);
    assert.equal(digits.ein, '12' + '-' + '3456789');
    assert.equal(maskEin(digits.ein ?? '').endsWith('6789'), true);
    assert.equal(maskEin(digits.ein ?? '').includes('12345'), false);
    const hyphenated = parseEntityProfile({
      ...COMPLETE_PROFILE,
      ein: '12' + '-' + '3456789',
    });
    assert.equal(maskEin(hyphenated.ein ?? '').endsWith('6789'), true);
    assert.equal(parseEntityProfile({ ...COMPLETE_PROFILE, ein: '' }).ein, undefined);
  });

  it('fails closed when entity-profile.json is JSON null', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-profile-null-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), 'null\n');
      assert.throws(() => loadEntityProfileIfPresent(dir));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
