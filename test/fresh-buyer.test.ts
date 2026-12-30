import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';
import { isStateCode, requireStateCode, safeLower, safeTrim, safeUpper } from '../src/core/errors.ts';
import { canonicalizeSale, parsePurchasesIntake, parseSalesIntake } from '../src/store/intake.ts';
import { centsAmount, dollarsToCents, transactionCountOf } from '../src/store/money-intake.ts';
import { nexusSalesFromStore } from '../src/nexus/sales.ts';
import { requestMethod } from '../src/ui/http.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';
import { EMBEDDED_LICENSE_PUBLIC_KEY } from '../src/support/license-public-key.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

function chromeBinary(): string | undefined {
  return ['/opt/google/chrome/chrome', '/usr/bin/google-chrome-stable'].find((path) => existsSync(path));
}

async function dumpUiDom(url: string): Promise<string | undefined> {
  const bin = chromeBinary();
  if (bin === undefined) return undefined;
  const html = await new Promise<string>((resolve, reject) => {
    const child = spawn(bin, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
      '--virtual-time-budget=4000', '--dump-dom', url,
    ], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15_000, killSignal: 'SIGKILL' });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal === 'SIGKILL') reject(new Error('Chrome --dump-dom timed out after 15000ms.'));
      else if (code !== 0) reject(new Error(`Chrome --dump-dom exited with code ${String(code)}.`));
      else resolve(stdout);
    });
  });
  assert.equal(html.includes('panel-company'), true, 'Chrome dump-dom produced no UI HTML.');
  return html;
}

async function withUi(dir: string, fn: (url: string, csrf: string) => Promise<void>): Promise<void> {
  const server = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0 });
  try {
    await fn(server.url, server.csrfToken);
  } finally {
    await server.close();
  }
}

describe('fresh-buyer P0/P1 blockers', () => {
  it('maps alias sales columns and rejects unrecognized CSVs', () => {
    const sales = parseSalesIntake('state,parish,taxable_sales,date\nLA,calcasieu,1000.00,2026-01-10\n');
    assert.equal(sales[0]?.destinationState, 'LA');
    assert.equal(sales[0]?.amountCents, 100_000);
    assert.equal(sales[0]?.parish, 'calcasieu');
    assert.throws(() => parseSalesIntake('foo,bar,baz\n1,2,3\n'), /missing required columns/);
    assert.throws(() => parseSalesIntake('state,parish,taxable_sales,date\n'), /zero valid rows/);
    assert.equal(safeUpper(undefined), '');
    assert.equal(safeLower(12), '');
    assert.equal(safeTrim('  la '), 'la');
    assert.equal(safeTrim(null), '');
    assert.equal(isStateCode('la'), true);
    assert.equal(isStateCode('Louisiana'), false);
    assert.throws(() => requireStateCode('Louisiana'), /2-letter/);
    const juris = parseSalesIntake('jurisdiction,taxable_sales,date\ncalcasieu,25.50,2026-01-10\n');
    assert.equal(juris[0]?.destinationState, 'LA');
    assert.equal(juris[0]?.parish, 'calcasieu');
    assert.equal(juris[0]?.amountCents, 2550);
    const extras = parseSalesIntake(JSON.stringify([{
      state: 'TX', amountCents: '2500', date: '2026-01-10', taxCollectedCents: 100, transactions: '3', exempt_sales: '1.00',
    }]));
    assert.equal(extras[0]?.amountCents, 2500);
    assert.equal(extras[0]?.taxCollectedCents, 100);
    const purchases = parsePurchasesIntake('state,amount,tax_paid,date\nTX,10.00,0.80,2026-01-12\n');
    assert.equal(purchases[0]?.amountCents, 1000);
    assert.equal(purchases[0]?.taxPaidCents, 80);
    assert.throws(() => parseSalesIntake('state,parish,taxable_sales,date\nLA,calcasieu,nope,2026-01-10\n'), /dollar amount/);
    assert.throws(() => parseSalesIntake('state,date,taxable_sales\nLA,2026-01-10,10\n'), /parish or county/);
    assert.throws(() => parsePurchasesIntake('foo,bar\n1,2\n'), /missing required columns/);
    assert.throws(() => canonicalizeSale('bad', 0), /object/);
    assert.equal(dollarsToCents(-1.25, 'x'), -125);
    assert.throws(() => centsAmount(1.5, 'x'), /integer cent/);
    assert.throws(() => transactionCountOf(0), /positive integer/);
    assert.equal(nexusSalesFromStore([{ bad: true }]).length, 0);
    assert.equal(nexusSalesFromStore([{
      destinationState: 'la', date: '2026-01-10', amountCents: 100, isMarketplaceFacilitator: true, isExemptResale: true,
    }])[0]?.destinationState, 'LA');
  });

  it('runs nexus on empty stores and alias JSON without crashing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-buyer-nexus-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'ACME', '--year', '2026'], capture().io), 0);
      const empty = capture();
      assert.equal(await runCli(['nexus', '--dir', dir, '--client-id', 'ACME', '--json'], empty.io), 0);
      const aliasPath = join(dir, 'sales-alias.json');
      writeFileSync(aliasPath, JSON.stringify([{
        state: 'LA', parish: 'calcasieu', taxable_sales: '1000.00', date: '2026-01-10', transactions: 2,
      }]));
      const alias = capture();
      assert.equal(
        await runCli(['nexus', '--dir', dir, '--client-id', 'ACME', '--sales', aliasPath, '--as-of', '2026-06-30', '--json'], alias.io),
        0,
      );
      const rows = JSON.parse(alias.out.join('\n')) as { state: string; salesCents: number; transactionCount: number }[];
      const la = rows.find((row) => row.state === 'LA');
      assert.equal(la?.salesCents, 100_000);
      assert.equal(la?.transactionCount, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails return-prep on mismatched CSV and accepts alias CSV', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-buyer-prep-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'ACME', '--year', '2026'], capture().io), 0);
      const bad = join(dir, 'bad.csv');
      writeFileSync(bad, 'foo,bar,baz\n1,2,3\n');
      const badRun = capture();
      assert.notEqual(
        await runCli(['return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026', '--period', '1', '--sales', bad], badRun.io),
        0,
      );
      assert.match(badRun.err.join('\n'), /missing required columns|Expected:/);
      const good = join(dir, 'sales.csv');
      writeFileSync(good, 'state_code,county,gross_sales,taxable_sales,exempt_sales,tax_collected,date\nLA,calcasieu,31150.00,31150.00,0,3348.63,2026-01-10\n');
      const prep = capture();
      assert.equal(
        await runCli([
          'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
          '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', good, '--json',
        ], prep.io),
        0,
      );
      const payload = JSON.parse(prep.out.join('\n')) as {
        r1029: { localTaxCents: number; taxableSalesCents: number; netDueCents: number; localNetDueCents: number };
      };
      assert.equal(payload.r1029.taxableSalesCents, 3_115_000);
      assert.equal(payload.r1029.localTaxCents, 179_113);
      const gl = capture();
      assert.equal(
        await runCli(['export-gl', '--dir', dir, '--client-id', 'ACME', '--year', '2026', '--period', '1', '--frequency', 'monthly', '--state', 'LA'], gl.io),
        0,
      );
      const aje = JSON.parse(gl.out.join('\n')) as {
        totalDebitCents: number; totalCreditCents: number;
        lines: { account: string; debitCents: number; creditCents: number }[];
      };
      assert.equal(aje.lines.find((line) => line.account === '2150')?.debitCents, 155_750);
      assert.equal(aje.lines.find((line) => line.account === '2155')?.debitCents, 179_113);
      assert.equal(aje.totalDebitCents, aje.totalCreditCents);
      assert.equal(aje.lines.find((line) => line.account === '1000')?.creditCents, payload.r1029.netDueCents + payload.r1029.localNetDueCents);
      const purchases = join(dir, 'purchases.csv');
      writeFileSync(purchases, 'state,parish,amount,tax_paid,date\nLA,orleans,200.00,0,2026-01-12\n');
      const withPurchases = capture();
      assert.equal(
        await runCli([
          'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
          '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--purchases', purchases, '--json',
        ], withPurchases.io),
        0,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serves every UI tab, empty nexus JSON, rates, certs, returns, and the embedded public key', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-buyer-ui-'));
    try {
      await withUi(dir, async (url, csrf) => {
        assert.equal(requestMethod({ method: 'post' }), 'POST');
        assert.equal(requestMethod({}), 'GET');
        assert.equal(requestMethod({ method: '  ' }), 'GET');
        const html = await (await fetch(url)).text();
        for (const tab of ['Company &amp; Nexus', 'Rate Lookup', 'Exemption Certificates', 'Prepare return', 'License &amp; Updates']) {
          assert.match(html, new RegExp(tab));
        }
        for (const panel of ['panel-company', 'panel-rates', 'panel-certs', 'panel-returns', 'panel-license']) {
          assert.match(html, new RegExp(panel));
        }
        const js = await (await fetch(new URL('/app.js', url))).text();
        assert.match(js, /renderCompany/);
        assert.match(js, /renderRates/);
        assert.match(js, /renderCerts/);
        assert.match(js, /renderReturns/);
        assert.match(js, /renderLicense/);
        assert.match(js, /renderTab\('company'/);
        assert.match(js, /renderTab\('certs'/);
        assert.match(js, /renderTab\('returns'/);
        assert.match(js, /renderTab\('license'/);
        assert.match(js, /async function boot\(\)/);
        const dom = await dumpUiDom(url);
        if (dom !== undefined) {
          for (const needle of [
            'Company &amp; Nexus Setup', 'Rate Lookup', 'Exemption Certificates',
            'Prepare return', 'License &amp; Updates',
            '50-state nexus tracker', 'Look up rate', 'Add certificate', 'Prepare return',
            'Licenses are checked on this computer.',
          ]) {
            assert.equal(dom.includes(needle), true, needle);
          }
        }
        const nexusRes = await fetch(new URL('/api/nexus', url));
        assert.equal(nexusRes.status, 200);
        const nexus = await nexusRes.json() as { empty: boolean; states: unknown[]; parishes: unknown[] };
        assert.equal(nexus.empty, true);
        assert.equal(nexus.states.length >= 50, true);
        assert.equal(nexus.parishes.length, 64);
        const rate = await (await fetch(new URL('/api/rate?state=LA&parish=Lake%20Charles&date=2026-06-15', url))).json() as {
          parish: string; domicileCode: string; localRatePpm: number;
        };
        assert.equal(rate.parish, 'calcasieu');
        assert.equal(rate.domicileCode, '1001');
        assert.equal(rate.localRatePpm, 57_500);
        const calcasieuBare = await fetch(new URL('/api/rate?state=LA&parish=calcasieu&date=2026-06-15', url));
        assert.equal(calcasieuBare.status, 400);
        const calcasieu = await (await fetch(new URL('/api/rate?state=LA&parish=calcasieu&domicile=1008&date=2026-06-15', url))).json() as { combinedRatePpm: number };
        assert.equal(calcasieu.combinedRatePpm, 107_500);
        const texas = await (await fetch(new URL('/api/rate?state=TX&date=2026-06-15', url))).json() as { state: string };
        assert.equal(texas.state, 'TX');
        const ward = await (await fetch(new URL('/api/rate?state=LA&parish=calcasieu&domicile=1007&date=2026-06-15', url))).json() as { domicileCode: string };
        assert.equal(ward.domicileCode, '1007');
        const certPost = await fetch(new URL('/api/certs', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            customerId: 'CUST', certificateNumber: 'RS-1', issuingState: 'LA',
            reasonCode: 'RESALE', issueDate: '2026-01-01', expirationDate: '2026-12-31', purchasePurpose: 'resale', signed: true,
          }),
        });
        assert.equal(certPost.status, 200);
        const certs = await (await fetch(new URL('/api/certs', url))).json() as { certificates: unknown[] };
        assert.equal(certs.certificates.length, 1);
        const prep = await fetch(new URL('/api/returns/prep', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            year: 2026, period: 1, frequency: 'monthly', state: 'LA',
            salesText: 'state,parish,domicile,taxable_sales,date\nLA,calcasieu,1008,31150.00,2026-01-10\n',
          }),
        });
        assert.equal(prep.status, 200);
        const worksheet = await prep.json() as {
          r1029: { localTaxCents: number; netDueCents: number; localNetDueCents: number };
          gl: { totalDebitCents: number; totalCreditCents: number; lines: { account: string; creditCents: number }[] };
        };
        assert.equal(worksheet.r1029.localTaxCents, 179_113);
        assert.equal(worksheet.gl.lines.some((line) => line.account === '2155'), true);
        assert.equal(worksheet.gl.totalDebitCents, worksheet.gl.totalCreditCents);
        assert.equal(
          worksheet.gl.lines.find((line) => line.account === '1000')?.creditCents,
          worksheet.r1029.netDueCents + worksheet.r1029.localNetDueCents,
        );
        const badPrep = await fetch(new URL('/api/returns/prep', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({ year: 2026, period: 1, salesText: 'foo,bar\n1,2\n' }),
        });
        assert.equal(badPrep.status, 400);
        const license = await (await fetch(new URL('/api/license', url))).json() as { publicKey: string };
        assert.equal(license.publicKey, EMBEDDED_LICENSE_PUBLIC_KEY);
        const aliasNexusDirSales = await fetch(new URL('/api/returns/prep', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            year: 2026, period: 1, frequency: 'monthly', state: 'LA',
            salesText: JSON.stringify([{ state: 'la', parish: 'calcasieu', domicile: '1008', amount: 100, date: '2026-01-11' }]),
          }),
        });
        assert.equal(aliasNexusDirSales.status, 200);
        const after = await fetch(new URL('/api/nexus', url));
        assert.equal(after.status, 200);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
