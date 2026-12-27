import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { exportGlRemittance, exportGlSalesInvoice, exportGlUseTaxAccrual } from '../src/bridge/gl.ts';
import { evaluateExemption } from '../src/certificates/evaluate.ts';
import { parseArgv, parseTimelyFlag } from '../src/cli/parse.ts';
import { applyRatePpm } from '../src/core/money.ts';
import { evaluateNexusState, NEXUS_STATUS_ALIASES } from '../src/nexus/evaluate.ts';
import { computeLineTaxCents } from '../src/rates/compute.ts';
import { getLouisianaParish, resolveRate } from '../src/rates/lookup.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { allocateUseTaxCredit } from '../src/returns/use-tax.ts';
import { computeVendorCompensationByMonth, LA_STATE_VENDOR_COMP } from '../src/returns/vendor-comp.ts';
import type { ClientStore, ExemptionCertificate, SaleRecord } from '../src/store/types.ts';

function cert(over: Partial<ExemptionCertificate> = {}): ExemptionCertificate {
  return {
    certificateId: 'C1',
    customerId: 'CUST',
    certificateNumber: 'RS-1',
    issuingState: 'LA',
    reasonCode: 'RESALE',
    type: 'resale',
    form: 'R-1064',
    issueDate: '2026-01-01',
    expirationDate: '2026-12-31',
    status: 'active',
    signed: true,
    ...over,
  };
}

function store(over: Partial<ClientStore> = {}): ClientStore {
  return {
    schemaVersion: 1,
    clientId: 'ACME',
    clientName: 'Acme LLC',
    taxYear: 2026,
    registrations: [],
    certificates: [],
    sales: [],
    purchases: [],
    nexusHistory: [],
    returns: {},
    ...over,
  };
}

function laSale(over: Partial<SaleRecord> & Pick<SaleRecord, 'saleId' | 'amountCents'>): SaleRecord {
  return {
    date: '2026-06-15',
    destinationState: 'LA',
    parish: 'orleans',
    domicileCode: '3600',
    ...over,
  };
}

function prep(s: ClientStore, over: Partial<Parameters<typeof prepareReturn>[0]> = {}) {
  return prepareReturn({
    store: s,
    periodKey: '2026-06',
    frequency: 'monthly',
    state: 'LA',
    timely: true,
    periodStart: '2026-06-01',
    periodEnd: '2026-06-30',
    ...over,
  });
}

describe('Spec G S1 rate, credit memo, taxability, and sunset goldens', () => {
  it('S1-01 Calcasieu $100.00 is state $5.00 local $5.75 total $10.75', () => {
    const tax = computeLineTaxCents({ amountCents: 10_000, state: 'LA', parish: 'calcasieu', date: '2026-06-15' });
    assert.equal(tax.stateTaxCents, 500);
    assert.equal(tax.localTaxCents, 575);
    assert.equal(tax.totalTaxCents, 1_075);
  });

  it('S1-02 Orleans $100.00 is 5% + 5%', () => {
    const tax = computeLineTaxCents({ amountCents: 10_000, state: 'LA', parish: 'orleans', date: '2026-06-15' });
    assert.equal(tax.totalTaxCents, 1_000);
  });

  it('S1-03 Orleans SaaS $1,750.00 is taxable state $87.50 local $87.50', () => {
    const tax = computeLineTaxCents({
      amountCents: 175_000, state: 'LA', parish: 'orleans', date: '2026-06-15', productCategory: 'saas',
    });
    assert.equal(tax.stateTaxCents, 8_750);
    assert.equal(tax.localTaxCents, 8_750);
    const digital = computeLineTaxCents({
      amountCents: 175_000, state: 'LA', parish: 'orleans', date: '2026-06-15', taxability: 'digital',
    });
    assert.equal(digital.totalTaxCents, 17_500);
  });

  it('S1-04 EBR credit memo -$845.50 rounds half-away-from-zero', () => {
    const tax = computeLineTaxCents({
      amountCents: -84_550, state: 'LA', parish: 'east-baton-rouge', date: '2026-06-15',
    });
    assert.equal(tax.stateTaxCents, -4_228);
    assert.equal(tax.localTaxCents, -4_650);
    assert.equal(tax.totalTaxCents, -8_878);
    assert.equal(applyRatePpm(-84_550, 50_000), -4_228);
  });

  it('S1-05 LA professional services are non-taxable without a certificate', () => {
    const tax = computeLineTaxCents({
      amountCents: 100_000, state: 'LA', parish: 'orleans', date: '2026-06-15', productCategory: 'professional-service',
    });
    assert.equal(tax.totalTaxCents, 0);
    const ws = prep(store({
      sales: [laSale({ saleId: 'S1-05', amountCents: 100_000, productCategory: 'professional-service' })],
    }));
    assert.equal(ws.taxableSalesCents, 0);
    assert.equal(ws.exemptSalesCents, 100_000);
    assert.equal(ws.stateTaxCents, 0);
  });

  it('S1-06 Lafayette Downtown EDD $5,000.00 local $250.00 total $500.00', () => {
    const parish = getLouisianaParish('lafayette');
    assert.equal(parish.domiciles.some((d) => d.domicileCode === '2815' && d.localRatePpm === 50_000), true);
    const tax = computeLineTaxCents({
      amountCents: 500_000, state: 'LA', parish: 'lafayette', domicileCode: '2815', date: '2026-06-15',
    });
    assert.equal(tax.localTaxCents, 25_000);
    assert.equal(tax.totalTaxCents, 50_000);
    const baker = resolveRate({
      state: 'LA', parish: 'east-baton-rouge', domicileCode: '1702', date: '2026-06-15',
    });
    assert.equal(baker.localRatePpm, 60_000);
    assert.equal(getLouisianaParish('east-baton-rouge').effectiveFrom, '2025-01-01');
  });

  it('S1-07 2030-01-15 Calcasieu Ward 1 uses 4.75% state and 4.25% local', () => {
    const tax = computeLineTaxCents({
      amountCents: 200_000, state: 'LA', parish: 'calcasieu', domicileCode: '1007', date: '2030-01-15',
    });
    assert.equal(tax.stateTaxCents, 9_500);
    assert.equal(tax.localTaxCents, 8_500);
    assert.equal(tax.totalTaxCents, 18_000);
    assert.equal(resolveRate({ state: 'LA', parish: 'orleans', date: '2025-01-01' }).stateRatePpm, 50_000);
    assert.equal(resolveRate({ state: 'LA', parish: 'orleans', date: '2024-12-31' }).stateRatePpm, 44_500);
  });
});

describe('Spec G S2 returns, vendor compensation, penalty, and use tax', () => {
  const sales90k: SaleRecord[] = [laSale({
    saleId: 'S2', amountCents: 9_000_000, parish: 'calcasieu', domicileCode: '1008', date: '2026-06-10',
  })];

  it('S2-01 LA R-1029 net due is state-only $4,462.20', () => {
    const ws = prep(store({ sales: sales90k }));
    assert.equal(ws.stateTaxCents, 450_000);
    assert.equal(ws.vendorCompensationCents, 3_780);
    assert.equal(ws.netDueCents, 446_220);
    assert.equal(ws.localNetDueCents, 517_500);
    assert.ok(ws.netDueCents !== ws.stateTaxCents + ws.localTaxCents);
  });

  it('S2-02 parish local tax stays off the R-1029 state net due', () => {
    const ws = prep(store({ sales: sales90k }));
    assert.equal(ws.form, 'LA-R-1029');
    assert.equal(ws.localTaxCents, 517_500);
    assert.equal(ws.netDueCents, ws.stateTaxCents - ws.vendorCompensationCents);
  });

  it('S2-03 late 45 days penalty $450.00 net $4,950.00 and vendor comp forfeited', () => {
    const ws = prep(store({ sales: sales90k }), { timely: false, daysLate: 45 });
    assert.equal(ws.penaltyCents, 45_000);
    assert.equal(ws.vendorCompensationCents, 0);
    assert.equal(ws.netDueCents, 495_000);
  });

  it('S2-04 max 25% penalty $1,125.00 net $5,625.00', () => {
    const ws = prep(store({ sales: sales90k }), { timely: false, daysLate: 150 });
    assert.equal(ws.penaltyCents, 112_500);
    assert.equal(ws.netDueCents, 562_500);
  });

  it('S2-05 vendor compensation base includes state use tax: $42.84', () => {
    const ws = prep(store({
      sales: sales90k,
      purchases: [{
        purchaseId: 'P-UT', date: '2026-06-12', destinationState: 'LA',
        parish: 'calcasieu', domicileCode: '1008', amountCents: 1_200_000, taxPaidCents: 0,
      }],
    }));
    assert.equal(ws.stateTaxCents, 450_000);
    assert.equal(ws.stateUseTaxCents, 60_000);
    assert.equal(ws.vendorCompensationCents, 4_284);
    const aje = exportGlRemittance(ws, '2026-06-30');
    assert.equal(aje.lines.find((l) => l.account === '2150')?.debitCents, 450_000);
    assert.equal(aje.lines.find((l) => l.account === '2155')?.debitCents, 517_500);
    assert.equal(aje.lines.find((l) => l.account === '2160')?.debitCents, 129_000);
    assert.equal(aje.lines.find((l) => l.account === '1000')?.creditCents, 1_092_216);
    assert.equal(aje.lines.find((l) => l.account === '4190')?.creditCents, 4_284);
    assert.equal(aje.lines.some((l) => l.memo.includes('Use Tax Expense') || l.account === '6100'), false);
  });

  it('S2-UT-01 splits state use tax $600.00 and local use tax $690.00', () => {
    const ws = prep(store({
      purchases: [{
        purchaseId: 'P1', date: '2026-06-12', destinationState: 'LA',
        parish: 'calcasieu', domicileCode: '1008', amountCents: 1_200_000, taxPaidCents: 0,
      }],
    }));
    assert.equal(ws.stateUseTaxCents, 60_000);
    assert.equal(ws.localUseTaxCents, 69_000);
    assert.equal(ws.useTaxCents, 129_000);
  });

  it('caps vendor compensation per calendar month at $750 on quarterly returns', () => {
    const monthly = computeVendorCompensationByMonth({
      monthly: [{ month: '2026-03', taxDueCents: 12_500_000 }],
      timely: true,
      rule: LA_STATE_VENDOR_COMP,
    });
    assert.equal(monthly, 75_000);
    const ws = prepareReturn({
      store: store({
        sales: [laSale({
          saleId: 'MAR', amountCents: 250_000_000, parish: 'orleans', domicileCode: '3600', date: '2026-03-15',
        })],
      }),
      periodKey: '2026-Q1',
      frequency: 'quarterly',
      state: 'LA',
      timely: true,
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
    });
    assert.equal(ws.stateTaxCents, 12_500_000);
    assert.equal(ws.vendorCompensationCents, 75_000);
  });
});

describe('Spec G S3 nexus inclusion, canonical status, and AK warning', () => {
  it('S3-06 LA approaching uses APPROACHING_NEXUS', () => {
    const row = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'LA', amountCents: 8_000_000 }],
      'LA', '2026-06-30', 'calendar-year',
    );
    assert.equal(row.status, 'APPROACHING_NEXUS');
    assert.equal(NEXUS_STATUS_ALIASES.APPROACHING, 'APPROACHING_NEXUS');
  });

  it('S3-11 TX $500,000 triggers NEXUS_TRIGGERED and includes marketplace receipts', () => {
    const row = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'TX', amountCents: 50_000_000, isMarketplaceFacilitator: true }],
      'TX', '2026-06-30', 'rolling-12',
    );
    assert.equal(row.status, 'NEXUS_TRIGGERED');
    assert.equal(row.salesCents, 50_000_000);
  });

  it('S3-12 CO excludes marketplace and exempt-resale so the seller stays below threshold', () => {
    const row = evaluateNexusState(
      [
        { date: '2026-03-01', destinationState: 'CO', amountCents: 7_000_000 },
        { date: '2026-04-01', destinationState: 'CO', amountCents: 2_000_000, isMarketplaceFacilitator: true },
        { date: '2026-05-01', destinationState: 'CO', amountCents: 1_500_000, isExemptResale: true },
      ],
      'CO', '2026-06-30', 'calendar-year',
    );
    assert.equal(row.salesCents, 7_000_000);
    assert.equal(row.status, 'SAFE');
  });

  it('S3-18 AK emits local_arsstc_warning at $100,000', () => {
    const row = evaluateNexusState(
      [{ date: '2026-06-01', destinationState: 'AK', amountCents: 10_000_000 }],
      'AK', '2026-06-30', 'calendar-year',
    );
    assert.equal(row.status, 'NO_STATE_SALES_TAX');
    assert.deepEqual(row.warnings, ['local_arsstc_warning']);
    assert.equal(NEXUS_STATUS_ALIASES.NO_SALES_TAX, 'NO_STATE_SALES_TAX');
  });
});

describe('Spec G S4 exemption certificates', () => {
  it('S4-01 signed in-scope resale certificate exempts a resale purchase', () => {
    const decision = evaluateExemption({
      certificates: [cert()], certificateId: 'C1', issuingState: 'LA',
      transactionDate: '2026-06-15', purchasePurpose: 'resale',
    });
    assert.equal(decision.allowed, true);
    const ws = prep(store({
      certificates: [cert()],
      sales: [laSale({
        saleId: 'S4-01', amountCents: 100_000, customerId: 'CUST',
        certificateId: 'C1', purchasePurpose: 'resale',
      })],
    }));
    assert.equal(ws.exemptSalesCents, 100_000);
    assert.equal(ws.stateTaxCents, 0);
  });

  it('S4-02 missing certificate charges tax', () => {
    const decision = evaluateExemption({
      certificates: [], customerId: 'CUST', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(decision.code, 'CERT_MISSING');
  });

  it('S4-03 expired certificate emits CERT_EXPIRED', () => {
    const decision = evaluateExemption({
      certificates: [cert({ expirationDate: '2026-01-31' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-02-01', purchasePurpose: 'resale',
    });
    assert.equal(decision.code, 'CERT_EXPIRED');
  });

  it('S4-04 jurisdiction mismatch emits CERT_JURISDICTION_MISMATCH', () => {
    const decision = evaluateExemption({
      certificates: [cert({ issuingState: 'TX' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(decision.code, 'CERT_JURISDICTION_MISMATCH');
  });

  it('S4-05 renewal alerts fire at 60 and 30 days', () => {
    const d60 = evaluateExemption({
      certificates: [cert({ expirationDate: '2026-08-01' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15', purchasePurpose: 'resale',
    });
    assert.equal(d60.allowed, true);
    assert.deepEqual(d60.alerts, ['RENEWAL_DUE_60D']);
    const d30 = evaluateExemption({
      certificates: [cert({ expirationDate: '2026-07-10' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15', purchasePurpose: 'resale',
    });
    assert.deepEqual(d30.alerts, ['RENEWAL_DUE_30D']);
  });

  it('S4-06 resale certificate never exempts internal-use; tax $97.50', () => {
    const decision = evaluateExemption({
      certificates: [cert()], certificateId: 'C1', issuingState: 'LA',
      transactionDate: '2026-06-15', purchasePurpose: 'internal-use',
    });
    assert.equal(decision.code, 'CERT_SCOPE_MISMATCH');
    const ws = prep(store({
      certificates: [cert()],
      sales: [laSale({
        saleId: 'S4-06', amountCents: 97_500, customerId: 'CUST',
        certificateId: 'C1', purchasePurpose: 'internal-use',
      })],
    }));
    assert.equal(ws.stateTaxCents + ws.localTaxCents, 9_750);
    assert.deepEqual(ws.certificateDiagnostics, [{ saleId: 'S4-06', code: 'CERT_SCOPE_MISMATCH' }]);
  });

  it('S4-07 unsigned or blank-id certificates emit CERT_INVALID and charge $135.00', () => {
    const unsigned = evaluateExemption({
      certificates: [cert({ signed: false })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(unsigned.code, 'CERT_INVALID');
    const { signed, ...missingSignedCert } = cert();
    assert.equal(signed, true);
    const missingSigned = evaluateExemption({
      certificates: [missingSignedCert],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(missingSigned.code, 'CERT_INVALID');
    const blank = evaluateExemption({
      certificates: [cert()],
      certificateId: '', customerId: 'CUST', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(blank.code, 'CERT_INVALID');
    const ws = prep(store({
      certificates: [cert({ signed: false })],
      sales: [laSale({
        saleId: 'S4-07', amountCents: 135_000, customerId: 'CUST', certificateId: 'C1',
      })],
    }));
    assert.equal(ws.stateTaxCents + ws.localTaxCents, 13_500);
  });

  it('S4-08 revoked flag or status emits CERT_REVOKED and charges $250.00', () => {
    const byFlag = evaluateExemption({
      certificates: [cert({ revoked: true })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(byFlag.code, 'CERT_REVOKED');
    const ws = prep(store({
      certificates: [cert({ status: 'revoked' })],
      sales: [laSale({
        saleId: 'S4-08', amountCents: 250_000, customerId: 'CUST', certificateId: 'C1',
      })],
    }));
    assert.equal(ws.stateTaxCents + ws.localTaxCents, 25_000);
  });

  it('S4-09 blank certificateNumber is CERT_INVALID', () => {
    const decision = evaluateExemption({
      certificates: [cert({ certificateNumber: '  ' })],
      certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
    });
    assert.equal(decision.code, 'CERT_INVALID');
  });
});

describe('Spec G P1-5 CLI timely flag, P2-6 credit allocation, and JE-1/JE-2', () => {
  it('parses --timely=false, --timely false, and --late', () => {
    assert.equal(parseTimelyFlag(parseArgv(['return-prep', '--timely=false']).flags), false);
    assert.equal(parseTimelyFlag(parseArgv(['return-prep', '--timely', 'false']).flags), false);
    assert.equal(parseTimelyFlag(parseArgv(['return-prep', '--late']).flags), false);
    assert.equal(parseTimelyFlag(parseArgv(['return-prep', '--timely']).flags), true);
  });

  it('allocates partial tax-paid credits state first, then local', () => {
    const split = allocateUseTaxCredit(60_000, 69_000, 70_000);
    assert.equal(split.stateUseTaxCents, 0);
    assert.equal(split.localUseTaxCents, 59_000);
    const none = allocateUseTaxCredit(60_000, 69_000, 0);
    assert.equal(none.totalUseTaxCents, 129_000);
  });

  it('builds balanced JE-1 and JE-2 without remitting through use-tax expense', () => {
    const je1 = exportGlSalesInvoice({
      date: '2026-06-15', taxableSalesCents: 100_000, stateTaxCents: 5_000, localTaxCents: 5_000,
    });
    assert.equal(je1.totalDebitCents, je1.totalCreditCents);
    const je2 = exportGlUseTaxAccrual({
      date: '2026-06-15', purchaseCents: 1_200_000, stateUseTaxCents: 60_000, localUseTaxCents: 69_000,
    });
    assert.equal(je2.lines.some((l) => l.account === '2160' && l.creditCents === 129_000), true);
    assert.equal(je2.totalDebitCents, je2.totalCreditCents);
  });
});
