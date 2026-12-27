import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { exportGlRemittance } from '../src/bridge/gl.ts';
import { certificateCarryForward, evaluateExemption } from '../src/certificates/evaluate.ts';
import { checkForUpdate, isNewerVersion } from '../src/cli/check-update.ts';
import { runCli } from '../src/cli/main.ts';
import { parseArgv } from '../src/cli/parse.ts';
import { canonicalJson, sha256Text } from '../src/core/canonical.ts';
import { assertIsoDate, compareIsoDate } from '../src/core/dates.ts';
import { applyRatePpm, assertNonNegativeCents, percentToPpm, sumCents } from '../src/core/money.ts';
import { evaluateNexusState } from '../src/nexus/evaluate.ts';
import { resolveRate } from '../src/rates/lookup.ts';
import { periodBounds } from '../src/returns/period.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { computeVendorCompensation, LA_STATE_VENDOR_COMP, monthsForFrequency } from '../src/returns/vendor-comp.ts';
import { worksheetToMarkdown } from '../src/returns/worksheets.ts';
import { readJsonOrNull, resolveContainedPath } from '../src/store/atomic.ts';
import { parseClientStore } from '../src/store/schema.ts';
import { rolloverClientYear } from '../src/store/rollover.ts';
import { defaultStoreDir, initClientStore, loadClientStore, saveClientStore } from '../src/store/vault.ts';
import type { ReturnWorksheet } from '../src/returns/types.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (t: string) => {
        out.push(t);
      },
      stderr: (t: string) => {
        err.push(t);
      },
    },
  };
}

function emptyWorksheet(over: Partial<ReturnWorksheet> = {}): ReturnWorksheet {
  return {
    form: 'GENERIC-STATE-LOCAL',
    clientId: 'C1',
    taxYear: 2026,
    periodKey: '2026-01',
    frequency: 'monthly',
    state: 'TX',
    grossSalesCents: 0,
    exemptSalesCents: 0,
    taxableSalesCents: 0,
    taxCollectedCents: 0,
    stateTaxCents: 0,
    localTaxCents: 0,
    useTaxCents: 0,
    stateUseTaxCents: 0,
    localUseTaxCents: 0,
    vendorCompensationCents: 0,
    penaltyCents: 0,
    daysLate: 0,
    netDueCents: 0,
    localNetDueCents: 0,
    exemptByReason: [],
    parishSchedule: [],
    blockedExemptSaleIds: [],
    certificateDiagnostics: [],
    ...over,
  };
}

describe('branch coverage for fail-closed paths', () => {
  it('covers money, date, canonical, and lookup guards', () => {
    assert.throws(() => assertNonNegativeCents(-1, 'x'));
    assert.throws(() => applyRatePpm(1, 1_000_001));
    assert.throws(() => percentToPpm('nope'));
    assert.equal(sumCents([1, 2, 3]), 6);
    assert.throws(() => assertIsoDate('2026-13-01', 'd'));
    assert.equal(compareIsoDate('2026-01-01', '2026-01-01'), 0);
    assert.throws(() => canonicalJson(Number.NaN));
    assert.throws(() => canonicalJson(undefined));
    assert.equal(sha256Text('abc').length, 64);
    assert.throws(() => resolveRate({ state: 'ZZ', date: '2026-06-15' }));
    assert.throws(() => resolveRate({ state: 'LA', parish: 'no-such', date: '2026-06-15' }));
    assert.equal(resolveRate({ state: 'LA', parish: 'orleans', date: '2025-01-01' }).stateRatePpm, 50_000);
    assert.equal(resolveRate({ state: 'LA', parish: 'orleans', date: '2024-12-31' }).stateRatePpm, 44_500);
    const named = resolveRate({ state: 'LA', parish: 'East Baton Rouge', date: '2026-07-15' });
    assert.equal(named.parish, 'east-baton-rouge');
  });

  it('covers certificate, nexus combinators, vendor cap, and periods', () => {
    const certs = [{
      certificateId: 'C1', customerId: 'CUST', certificateNumber: 'RS-1', issuingState: 'TX',
      reasonCode: 'RESALE', issueDate: '2026-06-01', expirationDate: null, status: 'active' as const, signed: true,
    }];
    assert.equal(evaluateExemption({
      certificates: certs, certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-07-01',
    }).reason, 'CERT_JURISDICTION_MISMATCH');
    assert.equal(evaluateExemption({
      certificates: certs, certificateId: 'C1', issuingState: 'TX', transactionDate: '2026-05-01',
    }).reason, 'CERT_NOT_YET_EFFECTIVE');
    assert.equal(evaluateExemption({
      certificates: [{ ...certs[0]!, issuingState: 'LA', status: 'revoked' }],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-07-01',
    }).reason, 'CERT_REVOKED');
    assert.equal(certificateCarryForward({ ...certs[0]!, expirationDate: null }, '2027-01-01'), true);
    assert.equal(certificateCarryForward({ ...certs[0]!, status: 'expired' }, '2027-01-01'), false);
    const nySales = Array.from({ length: 80 }, () => ({
      date: '2026-03-01',
      destinationState: 'NY',
      amountCents: 500_000,
    }));
    const ny = evaluateNexusState(nySales, 'NY', '2026-06-30', 'rolling-12');
    assert.equal(ny.status, 'APPROACHING_NEXUS');
    assert.throws(() => evaluateNexusState([], 'ZZ', '2026-06-30', 'calendar-year'));
    assert.equal(
      computeVendorCompensation({
        taxDueCents: 20_000_000, timely: true, monthsInPeriod: 1, rule: LA_STATE_VENDOR_COMP,
      }),
      75_000,
    );
    assert.equal(monthsForFrequency('annual'), 12);
    assert.equal(periodBounds(2026, 'annual', 1).periodKey, '2026');
    assert.throws(() => periodBounds(2026, 'quarterly', 5));
    assert.throws(() => periodBounds(2026, 'monthly', 13));
  });

  it('covers GL zero lines, locked periods, schema, vault, and rollover guards', () => {
    const zero = exportGlRemittance(emptyWorksheet(), '2026-01-31');
    assert.equal(zero.lines.length, 0);
    assert.throws(() => exportGlRemittance(emptyWorksheet({ vendorCompensationCents: 1 }), '2026-01-31'));
    const dir = mkdtempSync(join(tmpdir(), 'sst-br-'));
    try {
      const store = initClientStore(dir, {
        clientId: 'C1', clientName: 'C1', taxYear: 2026, engagementId: 'E1',
      });
      store.returns['2026-01'] = {
        periodKey: '2026-01', taxYear: 2026, frequency: 'monthly',
        filedAt: '2026-02-01', immutable: true, worksheet: {},
      };
      saveClientStore(dir, store);
      assert.throws(() => prepareReturn({
        store: loadClientStore(dir, 'C1'),
        periodKey: '2026-01', frequency: 'monthly', state: 'TX', timely: true,
        periodStart: '2026-01-01', periodEnd: '2026-01-31',
      }));
      const generic = prepareReturn({
        store: { ...loadClientStore(dir, 'C1'), returns: {} },
        periodKey: '2026-02', frequency: 'monthly', state: 'TX', timely: true,
        periodStart: '2026-02-01', periodEnd: '2026-02-28',
      });
      assert.equal(generic.form, 'GENERIC-STATE-LOCAL');
      assert.match(worksheetToMarkdown(generic), /GENERIC-STATE-LOCAL/);
      assert.throws(() => parseClientStore(null));
      assert.throws(() => parseClientStore({ schemaVersion: 2, clientId: 'C', clientName: 'C', taxYear: 2026 }));
      assert.throws(() => parseClientStore({ schemaVersion: 1, clientId: '', clientName: 'C', taxYear: 2026 }));
      assert.throws(() => parseClientStore({ schemaVersion: 1, clientId: 'C', clientName: 1, taxYear: 2026 }));
      assert.throws(() => parseClientStore({ schemaVersion: 1, clientId: 'C', clientName: 'C', taxYear: 1.5 }));
      assert.throws(() => parseClientStore({
        schemaVersion: 1, clientId: 'C', clientName: 'C', taxYear: 2026, registrations: {},
      }));
      assert.throws(() => parseClientStore({
        schemaVersion: 1, clientId: 'C', clientName: 'C', taxYear: 2026, returns: [],
      }));
      const preserved = parseClientStore({
        schemaVersion: 1, clientId: 'C', clientName: 'C', taxYear: 2026, extraNote: 'keep',
      });
      assert.equal(preserved['extraNote'], 'keep');
      assert.throws(() => loadClientStore(dir, 'missing'));
      assert.throws(() => initClientStore(dir, { clientId: 'bad id', clientName: 'x', taxYear: 2026 }));
      assert.equal(defaultStoreDir('/tmp/ws').endsWith('sales-tax'), true);
      assert.throws(() => rolloverClientYear({ dir, clientId: 'C1', fromYear: 2026, toYear: 2028 }));
      assert.throws(() => resolveContainedPath(dir, '../escape.json'));
      assert.equal(readJsonOrNull(join(dir, 'nope.json')), null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('covers CLI usage errors, text output, and check-update branches', async () => {
    const parsed = parseArgv(['-h']);
    assert.equal(parsed.flags.get('help'), true);
    const eq = parseArgv(['rate', '--state=TX']);
    assert.equal(eq.flags.get('state'), 'TX');
    assert.throws(() => parseArgv(['rate', '--state', 'TX', '--state', 'LA']));
    assert.throws(() => parseArgv(['calc', '--amount-cents']));
    const missing = capture();
    assert.equal(await runCli(['rate'], missing.io), 2);
    const badState = capture();
    assert.equal(await runCli(['rate', '--state', 'ZZ'], badState.io), 1);
    const text = capture();
    assert.equal(await runCli(['rate', '--state', 'TX'], text.io), 0);
    const dir = mkdtempSync(join(tmpdir(), 'sst-cli-br-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'C1', '--year', '2026', '--engagement-id', 'E1'], capture().io), 0);
      assert.equal(await runCli(['nexus', '--dir', dir, '--client-id', 'C1', '--window', 'weekly'], capture().io), 2);
      assert.equal(await runCli(['return-prep', '--dir', dir, '--client-id', 'C1', '--frequency', 'weekly'], capture().io), 2);
      assert.equal(await runCli(['return-prep', '--dir', dir, '--client-id', 'C1', '--frequency', 'annual', '--state', 'TX'], capture().io), 0);
      assert.equal(await runCli(['cert-add', '--dir', dir, '--client-id', 'C1', '--customer', 'CUST', '--number', 'N1', '--state', 'TX', '--reason', 'RESALE', '--issued', '2026-01-01'], capture().io), 0);
      assert.equal(await runCli(['rollover', '--dir', dir, '--client-id', 'C1', '--from-year', '2026', '--to-year', '2027'], capture().io), 0);
      assert.equal(await runCli(['export-client-archive', '--dir', dir, '--client-id', 'C1', '--out', join(dir, 'a.json')], capture().io), 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(isNewerVersion('1.0.0', '0.9.9'), false);
    assert.equal(isNewerVersion('bad', '1.0.0'), false);
    const httpErr = await checkForUpdate({
      packageName: 'sovereign-sales-tax', currentVersion: '0.1.0',
      fetcher: () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }),
    });
    assert.equal(httpErr.status, 'error');
    const thrown = await checkForUpdate({
      packageName: 'sovereign-sales-tax', currentVersion: '0.1.0',
      fetcher: () => Promise.reject(new Error('offline')),
    });
    assert.equal(thrown.status, 'error');
    const current = await checkForUpdate({
      packageName: 'sovereign-sales-tax', currentVersion: '0.1.0',
      fetcher: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '0.1.0' }) }),
    });
    assert.equal(current.status, 'up-to-date');
    const noVersion = await checkForUpdate({
      packageName: 'sovereign-sales-tax', currentVersion: '0.1.0',
      fetcher: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }),
    });
    assert.equal(noVersion.latestVersion, null);
  });

  it('rejects symlink store directories when the platform supports them', () => {
    if (process.platform === 'win32') return;
    const dir = mkdtempSync(join(tmpdir(), 'sst-sym-'));
    try {
      const real = join(dir, 'real');
      const link = join(dir, 'link');
      mkdirSync(real);
      symlinkSync(real, link);
      assert.throws(() => initClientStore(link, { clientId: 'C1', clientName: 'C1', taxYear: 2026 }));
      writeFileSync(join(real, 'x.json'), '{}\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
