import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { evaluateExemption } from '../src/certificates/evaluate.ts';
import { exportGlRemittance } from '../src/bridge/gl.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { exportClientArchive, verifyClientArchive } from '../src/store/archive.ts';
import { rolloverClientYear } from '../src/store/rollover.ts';
import { initClientStore, loadClientStore, saveClientStore } from '../src/store/vault.ts';

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'sst-test-'));
}

describe('certificates, returns, GL, rollover, archive', () => {
  it('blocks exempt treatment when a certificate is expired on the transaction date', () => {
    const decision = evaluateExemption({
      certificates: [{
        certificateId: 'C1',
        customerId: 'CUST',
        certificateNumber: 'RS-1',
        issuingState: 'LA',
        reasonCode: 'RESALE',
        issueDate: '2025-01-01',
        expirationDate: '2026-01-31',
        status: 'active',
        signed: true,
      }],
      certificateId: 'C1',
      issuingState: 'LA',
      transactionDate: '2026-02-01',
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.reason, 'CERT_EXPIRED');
  });

  it('prepares LA R-1029 with vendor comp, use tax, and a balanced GL JE', () => {
    const dir = tempDir();
    try {
      const store = initClientStore(dir, { clientId: 'ACME', clientName: 'Acme LLC', taxYear: 2026 });
      store.certificates.push({
        certificateId: 'C1',
        customerId: 'CUST',
        certificateNumber: 'RS-1',
        issuingState: 'LA',
        reasonCode: 'RESALE',
        issueDate: '2026-01-01',
        expirationDate: '2026-12-31',
        status: 'active',
        signed: true,
      });
      store.sales.push(
        {
          saleId: 'S1',
          date: '2026-01-10',
          destinationState: 'LA',
          parish: 'calcasieu',
          domicileCode: '1008',
          amountCents: 100_000,
        },
        {
          saleId: 'S2',
          date: '2026-01-11',
          destinationState: 'LA',
          parish: 'orleans',
          domicileCode: '3600',
          amountCents: 50_000,
          customerId: 'CUST',
          certificateId: 'C1',
          exemptionReason: 'RESALE',
          purchasePurpose: 'resale',
        },
      );
      store.purchases.push({
        purchaseId: 'P1',
        date: '2026-01-12',
        destinationState: 'LA',
        parish: 'orleans',
        domicileCode: '3600',
        amountCents: 20_000,
        taxPaidCents: 0,
      });
      saveClientStore(dir, store);
      const loaded = loadClientStore(dir, 'ACME');
      const ws = prepareReturn({
        store: loaded,
        periodKey: '2026-01',
        frequency: 'monthly',
        state: 'LA',
        timely: true,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
      });
      assert.equal(ws.form, 'LA-R-1029');
      assert.equal(ws.grossSalesCents, 150_000);
      assert.equal(ws.exemptSalesCents, 50_000);
      assert.equal(ws.taxableSalesCents, 100_000);
      assert.equal(ws.stateTaxCents, 5_000);
      assert.equal(ws.localTaxCents, 5_750);
      assert.equal(ws.useTaxCents, 2_000);
      assert.equal(ws.stateUseTaxCents, 1_000);
      assert.equal(ws.localUseTaxCents, 1_000);
      assert.equal(ws.vendorCompensationCents, 50);
      assert.equal(ws.netDueCents, 5_950);
      assert.equal(ws.localNetDueCents, 6_750);
      const aje = exportGlRemittance(ws, '2026-01-31');
      assert.equal(aje.schema, 'sovereign.accounting.aje.v1');
      assert.equal(aje.totalDebitCents, aje.totalCreditCents);
      assert.ok(aje.lines.some((l) => l.account === '2150'));
      assert.ok(aje.lines.some((l) => l.account === '2155'));
      assert.equal(aje.lines.find((l) => l.account === '2155')?.debitCents, 5_750);
      assert.ok(aje.lines.some((l) => l.account === '2160'));
      assert.ok(aje.lines.some((l) => l.account === '1000'));
      assert.ok(aje.lines.some((l) => l.account === '4190'));
      assert.equal(aje.lines.find((l) => l.account === '1000')?.creditCents, ws.netDueCents + ws.localNetDueCents);
      assert.equal(aje.lines.some((l) => l.account === '6100'), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rolls a client year forward idempotently and seals a SHA-256 archive', () => {
    const dir = tempDir();
    try {
      const store = initClientStore(dir, { clientId: 'ACME', clientName: 'Acme LLC', taxYear: 2025 });
      store.registrations.push({ state: 'LA', accountNumber: 'R-1' });
      store.certificates.push({
        certificateId: 'C1',
        customerId: 'CUST',
        certificateNumber: 'RS-1',
        issuingState: 'LA',
        reasonCode: 'RESALE',
        issueDate: '2025-01-01',
        expirationDate: '2027-01-01',
        status: 'active',
        signed: true,
      });
      store.returns['2025-12'] = {
        periodKey: '2025-12',
        taxYear: 2025,
        frequency: 'monthly',
        filedAt: '2026-01-20',
        immutable: true,
        worksheet: { netDueCents: 1 },
      };
      saveClientStore(dir, store);
      const first = rolloverClientYear({ dir, clientId: 'ACME', fromYear: 2025, toYear: 2026 });
      const second = rolloverClientYear({ dir, clientId: 'ACME', fromYear: 2025, toYear: 2026 });
      assert.equal(first.created, true);
      assert.equal(second.created, false);
      assert.equal(first.store.certificates.length, 1);
      const prior = loadClientStore(dir, 'ACME');
      assert.equal(prior.returns['2025-12']?.immutable, true);

      const out = join(dir, 'archive.json');
      const archive = exportClientArchive({
        dir,
        clientId: 'ACME',
        outPath: out,
        exportedAt: '2026-12-26T00:00:00Z',
      });
      assert.equal(archive.schema, 'sovereign.sales-tax.client-archive.v1');
      assert.equal(verifyClientArchive(archive), true);
      const disk = JSON.parse(readFileSync(out, 'utf8')) as { sha256: string };
      assert.equal(disk.sha256, archive.sha256);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
