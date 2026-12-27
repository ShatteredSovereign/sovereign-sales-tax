import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DEFAULT_GL_ACCOUNTS, exportGlRemittance, exportGlSalesInvoice, exportGlUseTaxAccrual } from '../src/bridge/gl.ts';
import { evaluateExemption } from '../src/certificates/evaluate.ts';
import { computeChangelogDelta, formatChangelogDelta } from '../src/changelog/index.ts';
import { runCli } from '../src/cli/main.ts';
import { parseArgv, parseTimelyFlag } from '../src/cli/parse.ts';
import { evaluateNexusState, inclusionFor } from '../src/nexus/evaluate.ts';
import { getLouisianaParish, resolveRate } from '../src/rates/lookup.ts';
import { getStateRate } from '../src/rates/lookup.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { paymentIsTimely, resolveDaysLate } from '../src/returns/penalty.ts';
import { markVersionSeen, readLastSeenVersion, shouldShowWhatsNew } from '../src/changelog/whats-new.ts';
import type { ClientStore, ExemptionCertificate, SaleRecord } from '../src/store/types.ts';

function cert(over: Partial<ExemptionCertificate> = {}): ExemptionCertificate {
  return {
    certificateId: 'C1', customerId: 'CUST', certificateNumber: 'RS-1', issuingState: 'LA',
    reasonCode: 'RESALE', type: 'resale', form: 'R-1064', issueDate: '2026-01-01',
    expirationDate: '2026-12-31', status: 'active', signed: true, ...over,
  };
}

function store(over: Partial<ClientStore> = {}): ClientStore {
  return {
    schemaVersion: 1, clientId: 'ACME', clientName: 'Acme LLC', taxYear: 2026,
    registrations: [], certificates: [], sales: [], purchases: [], nexusHistory: [], returns: {},
    ...over,
  };
}

function laSale(over: Partial<SaleRecord> & Pick<SaleRecord, 'saleId' | 'amountCents'>): SaleRecord {
  return { date: '2026-06-15', destinationState: 'LA', parish: 'calcasieu', domicileCode: '1008', ...over };
}

function prep(s: ClientStore, over: Partial<Parameters<typeof prepareReturn>[0]> = {}) {
  return prepareReturn({
    store: s, periodKey: '2026-06', frequency: 'monthly', state: 'LA', timely: true,
    periodStart: '2026-06-01', periodEnd: '2026-06-30', ...over,
  });
}

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

describe('P2-A paidDate vendor compensation and late-payment penalty', () => {
  const sales = [laSale({ saleId: 'S2', amountCents: 9_000_000, date: '2026-06-10' })];

  it('keeps vendor compensation when filed and paid on the due date', () => {
    const ws = prep(store({ sales }), { dueDate: '2026-07-20', filedDate: '2026-07-20', paidDate: '2026-07-20' });
    assert.equal(ws.vendorCompensationCents, 3_780);
    assert.equal(ws.penaltyCents, 0);
    assert.equal(ws.daysLate, 0);
  });

  it('disallows vendor compensation and computes late-payment penalty when paid after due date', () => {
    const ws = prep(store({ sales }), {
      timely: true, dueDate: '2026-07-20', filedDate: '2026-07-20', paidDate: '2026-08-19',
    });
    assert.equal(ws.vendorCompensationCents, 0);
    assert.equal(ws.daysLate, 30);
    assert.equal(ws.penaltyCents, 22_500);
    assert.equal(ws.netDueCents, 472_500);
  });

  it('preserves timely:false behavior when paidDate is omitted', () => {
    const ws = prep(store({ sales }), { timely: false, daysLate: 45 });
    assert.equal(ws.vendorCompensationCents, 0);
    assert.equal(ws.penaltyCents, 45_000);
    assert.equal(paymentIsTimely({}), true);
    assert.equal(resolveDaysLate({ dueDate: '2026-07-20', filedDate: '2026-07-20' }), 0);
  });

  it('treats daysLate > 0 as late even when filed and paid dates look timely', () => {
    const ws = prep(store({ sales }), {
      timely: true, daysLate: 45, dueDate: '2026-07-20', filedDate: '2026-07-20', paidDate: '2026-07-20',
    });
    assert.equal(ws.daysLate, 45);
    assert.equal(ws.vendorCompensationCents, 0);
    assert.equal(ws.penaltyCents, 45_000);
  });
});

describe('P2-B fail-closed purchasePurpose on scope-restricted certificates', () => {
  it('requires purchasePurpose on resale, manufacturing, agriculture, and government certs', () => {
    assert.equal(evaluateExemption({
      certificates: [cert()], certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    }).code, 'CERT_PURPOSE_REQUIRED');
    assert.equal(evaluateExemption({
      certificates: [cert({ type: 'manufacturing', reasonCode: 'MFG' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    }).code, 'CERT_PURPOSE_REQUIRED');
    assert.equal(evaluateExemption({
      certificates: [cert({ type: 'agriculture', reasonCode: 'AG' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15', purchasePurpose: 'agriculture',
    }).allowed, true);
    assert.equal(evaluateExemption({
      certificates: [cert({ type: 'government', reasonCode: 'GOV', allowedPurposes: ['government'] })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15', purchasePurpose: 'resale',
    }).code, 'CERT_SCOPE_MISMATCH');
  });
});

describe('P2-C per-state nexus inclusion defaults', () => {
  it('reads LA marketplace inclusion from the state table and honors overrides', () => {
    assert.equal(inclusionFor('LA').includeMarketplace, true);
    assert.equal(inclusionFor('CO').includeMarketplace, false);
    assert.equal(inclusionFor('GA').includeMarketplace, false);
    const la = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'LA', amountCents: 10_000_000, isMarketplaceFacilitator: true }],
      'LA', '2026-06-30', 'calendar-year',
    );
    assert.equal(la.salesCents, 10_000_000);
    const ga = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'GA', amountCents: 10_000_000, isMarketplaceFacilitator: true }],
      'GA', '2026-06-30', 'calendar-year',
    );
    assert.equal(ga.salesCents, 0);
    const overridden = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'GA', amountCents: 10_000_000, isMarketplaceFacilitator: true }],
      'GA', '2026-06-30', { window: 'calendar-year', inclusion: { includeMarketplace: true } },
    );
    assert.equal(overridden.salesCents, 10_000_000);
  });
});

describe('P2-D Spec G GL accounts stay balanced to the cent', () => {
  it('uses 1000/2150/2155/2160/4190 and optional account-map overrides', () => {
    assert.equal(DEFAULT_GL_ACCOUNTS.cash, '1000');
    assert.equal(DEFAULT_GL_ACCOUNTS.otherIncome, '4900');
    const je1 = exportGlSalesInvoice({
      date: '2026-06-15', taxableSalesCents: 100_000, stateTaxCents: 5_000, localTaxCents: 5_000,
    });
    assert.equal(je1.lines.some((l) => l.account === '2155'), true);
    assert.equal(je1.totalDebitCents, je1.totalCreditCents);
    const je2 = exportGlUseTaxAccrual({
      date: '2026-06-15', purchaseCents: 1_200_000, stateUseTaxCents: 60_000, localUseTaxCents: 69_000,
    });
    assert.equal(je2.lines.some((l) => l.account === '2160'), true);
    const ws = prep(store({
      sales: [laSale({ saleId: 'S2', amountCents: 9_000_000, date: '2026-06-10' })],
      purchases: [{
        purchaseId: 'P-UT', date: '2026-06-12', destinationState: 'LA',
        parish: 'calcasieu', domicileCode: '1008', amountCents: 1_200_000, taxPaidCents: 0,
      }],
    }));
    const je3 = exportGlRemittance(ws, '2026-06-30', { cash: '1000' });
    assert.equal(je3.totalDebitCents, je3.totalCreditCents);
    assert.equal(je3.lines.find((l) => l.account === '2150')?.debitCents, 450_000);
  });
});

describe('P2-E historical local effective dates', () => {
  it('uses district dates and fails closed before those dates', () => {
    const lafayette = getLouisianaParish('lafayette');
    assert.equal(lafayette.domiciles.find((d) => d.domicileCode === '2815')?.versions[0]?.effectiveFrom, '2020-07-01');
    assert.equal(resolveRate({
      state: 'LA', parish: 'lafayette', domicileCode: '2815', date: '2020-07-01',
    }).localRatePpm, 50_000);
    assert.throws(() => resolveRate({
      state: 'LA', parish: 'lafayette', domicileCode: '2815', date: '2020-06-30',
    }));
    assert.equal(getLouisianaParish('east-baton-rouge').domiciles.find((d) => d.domicileCode === '1702')?.versions[0]?.effectiveFrom, '2003-07-01');
    assert.equal(resolveRate({
      state: 'LA', parish: 'east-baton-rouge', domicileCode: '1702', date: '2018-07-01',
    }).localRatePpm, 60_000);
    const la = getStateRate('LA');
    assert.equal(la.versions[0]?.ratePpm, 44_500);
  });

  it('resolves historical local rates before the latest parish schedule date', () => {
    const orleans = resolveRate({ state: 'LA', parish: 'orleans', date: '2024-12-31' });
    assert.equal(orleans.stateRatePpm, 44_500);
    assert.equal(orleans.localRatePpm, 50_000);
    const lafayette = resolveRate({ state: 'LA', parish: 'lafayette', date: '2025-09-30' });
    assert.equal(lafayette.stateRatePpm, 50_000);
    assert.equal(lafayette.localRatePpm, 40_000);
    const lincoln = resolveRate({ state: 'LA', parish: 'lincoln', date: '2026-09-30' });
    assert.equal(lincoln.stateRatePpm, 50_000);
    assert.equal(lincoln.localRatePpm, 37_500);
    const westFeliciana = resolveRate({ state: 'LA', parish: 'west-feliciana', date: '2026-09-30' });
    assert.equal(westFeliciana.localRatePpm, 50_000);
    assert.equal(resolveRate({ state: 'LA', parish: 'west-feliciana', date: '2026-10-01' }).localRatePpm, 45_000);
  });
});

describe('P2-F fail-closed CLI boolean parsing', () => {
  it('rejects --timely maybe with a usage error', async () => {
    assert.throws(() => parseArgv(['return-prep', '--timely', 'maybe']));
    assert.throws(() => parseArgv(['return-prep', '--timely=maybe']));
    assert.equal(parseTimelyFlag(parseArgv(['return-prep', '--timely', 'true']).flags), true);
    const cap = capture();
    assert.equal(await runCli(['return-prep', '--timely', 'maybe'], cap.io), 2);
    assert.match(cap.err.join('\n'), /true or false/);
  });
});

describe('changelog delta and Whats New', () => {
  it('aggregates versioned notes and refuses vault state paths', async () => {
    const markdown = [
      '## [0.1.1] - 2026-12-26',
      '### Features',
      '- Added paidDate',
      '### Bug fixes',
      '- Fixed boolean parse',
      '### Tax-law updates',
      '- Late payment penalty',
      '## [0.1.0] - 2026-12-26',
      '### Features',
      '- Initial engine',
    ].join('\n');
    const delta = computeChangelogDelta(markdown, '0.1.0', '0.1.1');
    assert.deepEqual(delta.features, ['Added paidDate']);
    assert.match(formatChangelogDelta(delta, 'text'), /What's New/);
    assert.equal(computeChangelogDelta('nope', 'bad', 'also-bad').releases.length, 0);
    const dir = mkdtempSync(join(tmpdir(), 'sst-wn-'));
    const prev = process.env['SOVEREIGN_WHATS_NEW_STATE'];
    try {
      const statePath = join(dir, 'whats-new.json');
      process.env['SOVEREIGN_WHATS_NEW_STATE'] = statePath;
      assert.equal(shouldShowWhatsNew(statePath, '0.1.1'), true);
      const first = capture();
      assert.equal(await runCli(['whats-new', '--json'], first.io), 0);
      assert.equal(readLastSeenVersion(statePath), '0.2.0');
      const second = capture();
      assert.equal(await runCli(['whats-new'], second.io), 0);
      assert.match(second.out.join('\n'), /No unseen release notes/);
      assert.equal(markVersionSeen(join(dir, 'vault', 'state.json'), '0.1.1'), false);
      assert.equal(readLastSeenVersion(join(dir, 'sovereign-vault', 'x.json')), null);
    } finally {
      if (prev === undefined) delete process.env['SOVEREIGN_WHATS_NEW_STATE'];
      else process.env['SOVEREIGN_WHATS_NEW_STATE'] = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
