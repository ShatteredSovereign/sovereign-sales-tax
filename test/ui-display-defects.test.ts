import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { formatProfileAddress } from '../src/profile/address-format.ts';
import { maskProfileForUi } from '../src/profile/prefill.ts';
import { parseEntityProfile } from '../src/profile/schema.ts';
import { renderClientScript } from '../src/ui/client-js.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';

const RAW_EIN = ['72', '1234567'].join('-');
const RAW_SSN = ['123', '45', '6789'].join('-');
const SCHEMA = 'sovereign.entity-profile.v1';
const STRUCTURED_ADDRESS = {
  line1: '128 Oliver St',
  city: 'Lake Charles',
  state: 'LA',
  postalCode: '70607',
  country: 'US',
};

function chromeBinary(): string | undefined {
  return ['/opt/google/chrome/chrome', '/usr/bin/google-chrome-stable'].find((path) => existsSync(path));
}

async function dumpUiDom(url: string): Promise<string | undefined> {
  const bin = chromeBinary();
  if (bin === undefined) return undefined;
  const html = await new Promise<string>((resolve, reject) => {
    const child = spawn(bin, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
      '--virtual-time-budget=5000', '--dump-dom', url,
    ], { stdio: ['ignore', 'pipe', 'ignore'] });
    let stdout = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('Chrome --dump-dom timed out after 15000ms.'));
    }, 15_000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(stdout);
    });
  });
  assert.equal(html.includes('panel-company'), true, 'Chrome dump-dom produced no UI HTML.');
  return html;
}

function nestedTinProfile(): Record<string, unknown> {
  return {
    schemaVersion: SCHEMA,
    companyId: 'OLIVER',
    legalName: 'Oliver Street LLC',
    taxIds: { ein: RAW_EIN, ssn: RAW_SSN, note: 'keep-me' },
    ssn: RAW_SSN,
    address: STRUCTURED_ADDRESS,
    state: 'LA',
    fiscalYearStart: '01-01',
    accountingBasis: 'accrual',
    stateTaxIds: { LA: 'LA-99887766' },
    payrollAccountIds: {},
  };
}

function salesStore(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    clientId: 'oliver',
    clientName: 'Oliver Street LLC',
    taxYear: 2026,
    registrations: [],
    certificates: [],
    sales: [{
      saleId: 'S1', date: '2026-06-15', destinationState: 'LA', parish: 'calcasieu', amountCents: 3_050_000,
    }],
    purchases: [],
    nexusHistory: [],
    returns: {},
  };
}

describe('fresh-buyer UI PII, address, and dollar display', () => {
  it('formats structured addresses and leaves string addresses unchanged', () => {
    assert.equal(formatProfileAddress(STRUCTURED_ADDRESS), '128 Oliver St, Lake Charles, LA 70607');
    assert.equal(formatProfileAddress('100 Main St, Lake Charles, LA 70601'), '100 Main St, Lake Charles, LA 70601');
    assert.equal(formatProfileAddress({ street: '9 Oak', city: 'Lafayette', state: 'LA', zip: '70501' }), '9 Oak, Lafayette, LA 70501');
    assert.equal(formatProfileAddress({ line1: '1 King', line2: 'Suite 2', city: 'Toronto', country: 'CA' }), '1 King, Suite 2, Toronto, CA');
    assert.equal(formatProfileAddress(undefined), '');
    assert.equal(formatProfileAddress(12), '');
  });

  it('masks nested taxIds EIN values and redacts raw TINs from the UI profile', () => {
    const masked = maskProfileForUi(parseEntityProfile(nestedTinProfile()));
    const dumped = JSON.stringify(masked);
    assert.equal(masked.einMasked.endsWith('4567'), true);
    assert.equal(masked.ein, '**-***4567');
    assert.equal(dumped.includes(RAW_EIN), false);
    assert.equal(dumped.includes('721234567'), false);
    assert.equal(dumped.includes(RAW_SSN), false);
    assert.equal(dumped.includes('123456789'), false);
    assert.equal((masked['taxIds'] as { note?: string }).note, 'keep-me');
    const tinOnly = maskProfileForUi(parseEntityProfile({
      schemaVersion: SCHEMA, legalName: 'Tin Co', taxIds: { tin: RAW_EIN }, state: 'LA',
    }));
    assert.equal(tinOnly.tin, '**-***4567');
    const weird = parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'Weird Co', state: 'LA' });
    weird['taxIds'] = 'not-a-map';
    assert.equal(maskProfileForUi(weird).einMasked, '');
  });

  it('returns masked taxIds EIN from GET /api/profile without leaking the raw TIN', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-taxids-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(nestedTinProfile()));
      const server = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0 });
      try {
        const res = await fetch(new URL('/api/profile', server.url), { headers: { host: new URL(server.url).host } });
        const body = await res.text();
        const payload = JSON.parse(body) as { profile: { einMasked: string; ein: string; taxIds?: { ein?: string; ssn?: string } } };
        assert.equal(res.status, 200);
        assert.equal(payload.profile.einMasked.endsWith('4567'), true);
        assert.equal(payload.profile.einMasked, '**-***4567');
        assert.equal(body.includes(RAW_EIN), false);
        assert.equal(body.includes('721234567'), false);
        assert.equal(body.includes(RAW_SSN), false);
        assert.equal(payload.profile.taxIds?.ein, undefined);
        assert.equal(payload.profile.taxIds?.ssn, undefined);
        const saved = await fetch(new URL('/api/profile', server.url), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-sovereign-csrf': server.csrfToken,
            origin: new URL(server.url).origin,
            host: new URL(server.url).host,
          },
          body: JSON.stringify({
            companyId: 'OLIVER', legalName: 'Oliver Street LLC', ein: '**-***4567',
            state: 'LA', address: '128 Oliver St, Lake Charles, LA 70607',
          }),
        });
        const after = await saved.json() as { profile: { einMasked: string; address: unknown } };
        assert.equal(saved.status, 200);
        assert.equal(after.profile.einMasked.endsWith('4567'), true);
        assert.equal(JSON.stringify(after).includes(RAW_EIN), false);
        assert.equal(typeof after.profile.address, 'object');
      } finally {
        await server.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('renders Company & Nexus addresses as text and sales as dollars', async () => {
    const js = renderClientScript();
    assert.equal(js.includes('JSON.stringify(p.address'), false);
    assert.match(js, /formatAddress\(p\.address\)/);
    assert.match(js, /formatUsd\(row\.salesCents\)/);
    assert.doesNotMatch(js, /Sales cents/);
    assert.doesNotMatch(js, /net due cents/);
    assert.match(js, /formatUsd\(ws\.netDueCents/);
    assert.match(js, /formatUsd\(ln\.debitCents\)/);

    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-display-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(nestedTinProfile()));
      writeFileSync(join(dir, 'oliver.json'), JSON.stringify(salesStore()));
      const server = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0 });
      try {
        const nexus = await (await fetch(new URL('/api/nexus', server.url), {
          headers: { host: new URL(server.url).host },
        })).json() as { states: { state: string; salesCents: number }[] };
        assert.equal(nexus.states.find((row) => row.state === 'LA')?.salesCents, 3_050_000);
        const profile = await (await fetch(new URL('/api/profile', server.url), {
          headers: { host: new URL(server.url).host },
        })).json() as { profile: { address: unknown; einMasked: string } };
        assert.equal(typeof profile.profile.address, 'object');
        assert.equal(profile.profile.einMasked.endsWith('4567'), true);

        const prep = await fetch(new URL('/api/returns/prep', server.url), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-sovereign-csrf': server.csrfToken,
            origin: new URL(server.url).origin,
            host: new URL(server.url).host,
          },
          body: JSON.stringify({
            year: 2026, period: 6, frequency: 'monthly', state: 'LA',
            salesText: JSON.stringify([{
              saleId: 'S1', date: '2026-06-15', destinationState: 'LA', parish: 'calcasieu', amountCents: 3_050_000,
            }]),
          }),
        });
        const worksheet = await prep.json() as { r1029: { taxableSalesCents: number }; gl: { lines: { debitCents: number }[] } };
        assert.equal(prep.status, 200);
        assert.equal(worksheet.r1029.taxableSalesCents, 3_050_000);
        assert.equal(worksheet.gl.lines.some((line) => Number.isInteger(line.debitCents)), true);

        const dom = await dumpUiDom(server.url);
        if (dom !== undefined) {
          assert.equal(dom.includes('128 Oliver St, Lake Charles, LA 70607'), true);
          assert.equal(dom.includes('{"line1"'), false);
          assert.equal(dom.includes(RAW_EIN), false);
          assert.equal(dom.includes('**-***4567'), true);
          assert.equal(dom.includes('$30,500.00'), true);
          assert.equal(dom.includes('Sales cents'), false);
          assert.equal(dom.includes('3050000'), false);
        }
      } finally {
        await server.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
