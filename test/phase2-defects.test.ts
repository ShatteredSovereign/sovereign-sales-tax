import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { exportGlRemittance } from '../src/bridge/gl.ts';
import { runCli } from '../src/cli/main.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { computeReturnPenaltyCents, computeTexasPenaltyCents } from '../src/returns/penalty.ts';
import { canonicalizeSale, parseSalesIntake } from '../src/store/intake.ts';

import { loadClientStore } from '../src/store/vault.ts';
import type { ClientStore, ExemptionCertificate, SaleRecord } from '../src/store/types.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

function laCert(): ExemptionCertificate {
  return {
    certificateId: 'RS-1', customerId: 'CUST', certificateNumber: 'RS-1', issuingState: 'LA',
    reasonCode: 'RESALE', type: 'resale', form: 'R-1064', issueDate: '2026-01-01',
    expirationDate: '2026-12-31', status: 'active', signed: true,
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
  return { date: '2026-01-10', destinationState: 'LA', parish: 'calcasieu', domicileCode: '1008', ...over };
}

function prepLa(s: ClientStore) {
  return prepareReturn({
    store: s, periodKey: '2026-01', frequency: 'monthly', state: 'LA', timely: true,
    periodStart: '2026-01-01', periodEnd: '2026-01-31',
  });
}

function assertCase01(ws: ReturnType<typeof prepareReturn>): void {
  assert.equal(ws.grossSalesCents, 2_550_000);
  assert.equal(ws.exemptSalesCents, 50_000);
  assert.equal(ws.taxableSalesCents, 2_500_000);
  assert.equal(ws.stateTaxCents, 125_000);
  assert.equal(ws.localTaxCents, 143_750);
  assert.equal(ws.vendorCompensationCents, 1_050);
  assert.equal(ws.netDueCents, 123_950);
  assert.equal(ws.localNetDueCents, 143_750);
  const aje = exportGlRemittance(ws, '2026-01-31');
  assert.equal(aje.totalDebitCents, aje.totalCreditCents);
  assert.equal(aje.lines.find((line) => line.account === '1000')?.creditCents, 267_700);
}

describe('Phase 2 exemption import and Case 01 taxable split', () => {
  it('preserves certificateId, exemptionReason, and customerId on CSV and JSON import', () => {
    const csv = parseSalesIntake([
      'state,parish,gross_sales,date,certificate_id,customer_id,exemption_reason',
      'LA,calcasieu,500.00,2026-01-11,RS-1,CUST,RESALE',
    ].join('\n'));
    assert.equal(csv[0]?.certificateId, 'RS-1');
    assert.equal(csv[0]?.customerId, 'CUST');
    assert.equal(csv[0]?.exemptionReason, 'RESALE');
    assert.equal(csv[0]?.purchasePurpose, 'resale');
    const json = parseSalesIntake(JSON.stringify([{
      state: 'LA', parish: 'calcasieu', amountCents: 50_000, date: '2026-01-11',
      certificateId: 'RS-1', customerId: 'CUST', exemptionReason: 'RESALE',
    }]));
    assert.equal(json[0]?.certificateId, 'RS-1');
    assert.equal(json[0]?.customerId, 'CUST');
    assert.equal(json[0]?.exemptionReason, 'RESALE');
  });

  it('applies CSV exempt_sales so taxable = gross - exempt in integer cents', () => {
    const rows = parseSalesIntake(
      'state,parish,gross_sales,exempt_sales,date\nLA,calcasieu,25500.00,500.00,2026-01-10\n',
    );
    assert.equal(rows[0]?.amountCents, 2_550_000);
    assert.equal(rows[0]?.exemptSalesCents, 50_000);
    assert.throws(
      () => parseSalesIntake('state,parish,gross_sales,exempt_sales,date\nLA,calcasieu,100.00,150.00,2026-01-10\n'),
      /0 <= exempt_sales <= gross_sales/,
    );
    assert.throws(
      () => parseSalesIntake('state,parish,gross_sales,taxable_sales,exempt_sales,date\nLA,calcasieu,100.00,90.00,20.00,2026-01-10\n'),
      /taxable_sales must equal gross_sales - exempt_sales/,
    );
  });

  it('computes Case 01 totals from a vault-matched exempt resale sale', () => {
    const ws = prepLa(store({
      certificates: [laCert()],
      sales: [
        laSale({ saleId: 'S-TAX', amountCents: 2_500_000 }),
        laSale({
          saleId: 'S-EX', amountCents: 50_000, date: '2026-01-11',
          customerId: 'CUST', certificateId: 'RS-1', exemptionReason: 'RESALE', purchasePurpose: 'resale',
        }),
      ],
    }));
    assertCase01(ws);
    assert.equal(ws.blockedExemptSaleIds.length, 0);
  });

  it('computes Case 01 totals from a CSV exempt_sales column', () => {
    const sales = parseSalesIntake(
      'state,parish,gross_sales,exempt_sales,date\nLA,calcasieu,25500.00,500.00,2026-01-10\n',
    ).map((row) => ({ ...row, domicileCode: '1008' }));
    const ws = prepLa(store({ sales }));
    assert.equal(ws.taxableSalesCents, 2_500_000);
    assert.equal(ws.exemptSalesCents, 50_000);
    assertCase01(ws);
  });

  it('derives exempt cents from gross minus taxable and accepts exemptSalesCents', () => {
    const derived = parseSalesIntake(
      'state,parish,gross_sales,taxable_sales,date\nLA,calcasieu,25500.00,25000.00,2026-01-10\n',
    );
    assert.equal(derived[0]?.amountCents, 2_550_000);
    assert.equal(derived[0]?.exemptSalesCents, 50_000);
    const cents = parseSalesIntake(JSON.stringify([{
      state: 'TX', amountCents: 10_000, exemptSalesCents: 2_500, date: '2026-01-10',
    }]));
    assert.equal(cents[0]?.exemptSalesCents, 2_500);
    const rebuilt = parseSalesIntake(
      'state,parish,taxable_sales,exempt_sales,date\nLA,calcasieu,25000.00,500.00,2026-01-10\n',
    );
    assert.equal(rebuilt[0]?.amountCents, 2_550_000);
    const canonical = canonicalizeSale({
      destinationState: 'LA', amountCents: 50_000, date: '2026-01-11',
      certificate_id: 'RS-1', customer_id: 'CUST', exemption_reason: 'RESALE', parish: 'calcasieu',
    }, 0);
    assert.equal(canonical.certificateId, 'RS-1');
    assert.throws(
      () => parseSalesIntake(JSON.stringify([{
        state: 'TX', amountCents: 1000, date: '2026-01-10', purchasePurpose: 'not-a-purpose',
      }])),
      /purchasePurpose must be one of/,
    );
    assert.throws(
      () => parseSalesIntake(JSON.stringify([{
        state: 'TX', amountCents: -1000, exemptSalesCents: 50, date: '2026-01-10',
      }])),
      /credit memos/,
    );
  });

  it('still taxes a sale whose vault certificate is expired', () => {
    const ws = prepLa(store({
      certificates: [{ ...laCert(), expirationDate: '2026-01-01' }],
      sales: [laSale({
        saleId: 'S-EX', amountCents: 50_000, date: '2026-01-11',
        customerId: 'CUST', certificateId: 'RS-1', exemptionReason: 'RESALE', purchasePurpose: 'resale',
      })],
    }));
    assert.equal(ws.exemptSalesCents, 0);
    assert.equal(ws.taxableSalesCents, 50_000);
    assert.equal(ws.blockedExemptSaleIds.includes('S-EX'), true);
  });

  it('honors imported exemption fields when the vault has no matching certificate', () => {
    const ws = prepLa(store({
      sales: [
        laSale({ saleId: 'S-TAX', amountCents: 2_500_000 }),
        laSale({
          saleId: 'S-EX', amountCents: 50_000, date: '2026-01-11',
          customerId: 'CUST', certificateId: 'RS-1', exemptionReason: 'RESALE',
        }),
      ],
    }));
    assert.equal(ws.taxableSalesCents, 2_500_000);
    assert.equal(ws.netDueCents, 123_950);
    assertCase01(ws);
  });
});

describe('Phase 2 idempotent sales import and return-prep', () => {
  it('does not double gross sales when return-prep is run twice on the same file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-p2-idem-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'ACME', '--year', '2026'], capture().io), 0);
      const salesPath = join(dir, 'sales.csv');
      writeFileSync(salesPath, 'state,parish,gross_sales,exempt_sales,date\nLA,calcasieu,25500.00,500.00,2026-01-10\n');
      const first = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', salesPath, '--json',
      ], first.io), 0);
      const second = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', salesPath, '--json',
      ], second.io), 0);
      const a = JSON.parse(first.out.join('\n')) as {
        r1029: { grossSalesCents: number; taxableSalesCents: number; exemptSalesCents: number };
        skippedDuplicateSales: number;
      };
      const b = JSON.parse(second.out.join('\n')) as {
        r1029: { grossSalesCents: number; taxableSalesCents: number; exemptSalesCents: number };
        skippedDuplicateSales: number;
      };
      assert.equal(a.r1029.grossSalesCents, 2_550_000);
      assert.equal(b.r1029.grossSalesCents, 2_550_000);
      assert.equal(b.r1029.taxableSalesCents, 2_500_000);
      assert.equal(b.r1029.exemptSalesCents, 50_000);
      assert.equal(b.skippedDuplicateSales, 1);
      assert.equal(loadClientStore(dir, 'ACME').sales.length, 1);
      const text = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', salesPath,
      ], text.io), 0);
      assert.match(text.err.join('\n'), /Skipped 1 duplicate sales/);
      const rewritten = join(dir, 'sales-rewritten.csv');
      writeFileSync(rewritten, 'state,parish,gross_sales,exempt_sales,date\nLA,calcasieu,25500.00,500.00,2026-01-10\n\n');
      const hashed = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', rewritten, '--json',
      ], hashed.io), 0);
      const hashedPayload = JSON.parse(hashed.out.join('\n')) as {
        r1029: { grossSalesCents: number }; skippedDuplicateSales: number;
      };
      assert.equal(hashedPayload.r1029.grossSalesCents, 2_550_000);
      assert.equal(hashedPayload.skippedDuplicateSales, 1);
      const purchases = join(dir, 'purchases.csv');
      writeFileSync(purchases, 'state,parish,amount,tax_paid,date\nLA,orleans,200.00,0,2026-01-12\n');
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--purchases', purchases, '--json',
      ], capture().io), 0);
      const again = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--purchases', purchases, '--json',
      ], again.io), 0);
      const againPayload = JSON.parse(again.out.join('\n')) as { skippedDuplicatePurchases: number };
      assert.equal(againPayload.skippedDuplicatePurchases, 1);
      assert.equal(loadClientStore(dir, 'ACME').purchases.length, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Phase 2 CLI Case 01 certificate path and TX late penalty', () => {
  it('prepares Case 01 from imported certificate fields and a vault cert', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-p2-cert-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'ACME', '--year', '2026'], capture().io), 0);
      assert.equal(await runCli([
        'cert-add', '--dir', dir, '--client-id', 'ACME', '--customer', 'CUST',
        '--number', 'RS-1', '--state', 'LA', '--reason', 'RESALE',
        '--issued', '2026-01-01', '--expires', '2026-12-31',
      ], capture().io), 0);
      const salesPath = join(dir, 'sales.json');
      writeFileSync(salesPath, JSON.stringify([
        {
          saleId: 'S-TAX', state: 'LA', parish: 'calcasieu', amountCents: 2_500_000, date: '2026-01-10',
        },
        {
          saleId: 'S-EX', state: 'LA', parish: 'calcasieu', amountCents: 50_000, date: '2026-01-11',
          certificateId: 'RS-1', customerId: 'CUST', exemptionReason: 'RESALE', purchasePurpose: 'resale',
        },
      ]));
      const prep = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', salesPath, '--json',
      ], prep.io), 0);
      const payload = JSON.parse(prep.out.join('\n')) as { r1029: ReturnType<typeof prepareReturn> };
      assertCase01(payload.r1029);
      const stored = loadClientStore(dir, 'ACME').sales.find((row) => row.saleId === 'S-EX');
      assert.equal(stored?.certificateId, 'RS-1');
      assert.equal(stored?.customerId, 'CUST');
      assert.equal(stored?.exemptionReason, 'RESALE');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('computes the Texas 5% late-filing penalty on $625.00 tax', async () => {
    assert.equal(computeTexasPenaltyCents(62_500, 15), 3_125);
    assert.equal(computeTexasPenaltyCents(62_500, 31), 6_250);
    assert.equal(computeReturnPenaltyCents('TX', 62_500, 1), 3_125);
    assert.equal(computeTexasPenaltyCents(62_500, 0), 0);
    assert.equal(computeTexasPenaltyCents(-10, 5), 0);
    assert.throws(() => computeTexasPenaltyCents(62_500, 1.5), /non-negative integer/);
    const dir = mkdtempSync(join(tmpdir(), 'sst-p2-tx-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'ACME', '--year', '2026'], capture().io), 0);
      const salesPath = join(dir, 'tx.json');
      writeFileSync(salesPath, JSON.stringify([{
        saleId: 'TX-1', state: 'TX', amountCents: 1_000_000, date: '2026-01-10',
      }]));
      const prep = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'TX', '--sales', salesPath, '--late', '--json',
      ], prep.io), 0);
      const payload = JSON.parse(prep.out.join('\n')) as {
        r1029: { stateTaxCents: number; penaltyCents: number; daysLate: number; netDueCents: number };
      };
      assert.equal(payload.r1029.stateTaxCents, 62_500);
      assert.equal(payload.r1029.daysLate, 1);
      assert.equal(payload.r1029.penaltyCents, 3_125);
      assert.equal(payload.r1029.netDueCents, 65_625);
      const gl = capture();
      assert.equal(await runCli([
        'export-gl', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'TX', '--late',
      ], gl.io), 0);
      const aje = JSON.parse(gl.out.join('\n')) as {
        totalDebitCents: number; totalCreditCents: number;
        lines: { account: string; debitCents: number; creditCents: number }[];
      };
      assert.equal(aje.totalDebitCents, aje.totalCreditCents);
      assert.equal(aje.lines.find((line) => line.account === '6910')?.debitCents, 3_125);
      assert.equal(aje.lines.find((line) => line.account === '1000')?.creditCents, 65_625);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('computes the LA R-1029 5% penalty when --late is passed without --days-late', () => {
    const ws = prepareReturn({
      store: store({ sales: [laSale({ saleId: 'S2', amountCents: 9_000_000, date: '2026-06-10' })] }),
      periodKey: '2026-06', frequency: 'monthly', state: 'LA', timely: false,
      periodStart: '2026-06-01', periodEnd: '2026-06-30',
    });
    assert.equal(ws.daysLate, 1);
    assert.equal(ws.penaltyCents, 22_500);
    assert.equal(ws.vendorCompensationCents, 0);
  });
});
