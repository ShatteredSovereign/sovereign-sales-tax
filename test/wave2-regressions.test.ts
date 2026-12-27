import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';
import { maskEin } from '../src/profile/mask.ts';
import { loadEntityProfileIfPresent } from '../src/profile/io.ts';
import { parseSalesIntake } from '../src/store/intake.ts';
import { mergeIntakeDefaults } from '../src/store/intake-defaults.ts';
import { isCanonicalEntityProfileJson, isSalesTaxWorkspaceJson, peekJsonObject } from '../src/store/peek-json.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';
import { parseEntityProfile } from '../src/profile/schema.ts';

const RAW_EIN = '72' + '-' + '1234567';
const SCHEMA = 'sovereign.entity-profile.v1';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

function profileDoc(): Record<string, unknown> {
  return {
    schemaVersion: SCHEMA,
    companyId: 'bayou',
    legalName: 'Bayou Fabrication LLC',
    ein: RAW_EIN,
    state: 'LA',
    address: '400 Lakeshore Dr',
    fiscalYearStart: '01-01',
    accountingBasis: 'cash',
    stateTaxIds: { LA: 'LA-99887766' },
    payrollAccountIds: {},
    salesTax: { parish: 'calcasieu', domicile: '1007' },
  };
}

function salesTaxDoc(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    clientId: 'bayou-sales-tax',
    clientName: 'Bayou Fabrication LLC',
    taxYear: 2026,
    registrations: [],
    certificates: [],
    sales: [],
    purchases: [],
    nexusHistory: [],
    returns: {},
  };
}

async function withUi(dir: string, fn: (url: string) => Promise<void>): Promise<void> {
  const server = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0 });
  try {
    await fn(server.url);
  } finally {
    await server.close();
  }
}

describe('Wave 2 P1 workspace JSON discovery', () => {
  it('skips prefixed canonical profiles and serves nexus, profile, and certs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-wave2-ui-'));
    try {
      writeFileSync(join(dir, 'bayou-entity-profile.json'), JSON.stringify(profileDoc()));
      writeFileSync(join(dir, 'bayou-sales-tax.json'), JSON.stringify(salesTaxDoc()));
      writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ name: 'workspace', schemaVersion: 'manifest.v1' }));
      writeFileSync(join(dir, 'acme-profile.json'), JSON.stringify({ name: 'not-a-profile' }));
      assert.equal(loadEntityProfileIfPresent(dir)?.legalName, 'Bayou Fabrication LLC');
      await withUi(dir, async (url) => {
        for (const path of ['/api/nexus', '/api/profile', '/api/certs']) {
          const res = await fetch(new URL(path, url), { headers: { host: new URL(url).host } });
          assert.equal(res.status, 200, path);
        }
        const profile = await (await fetch(new URL('/api/profile', url), {
          headers: { host: new URL(url).host },
        })).json() as { profile: { legalName: string; ein: string; einMasked: string }; clientId: string };
        assert.equal(profile.clientId, 'bayou-sales-tax');
        assert.equal(profile.profile.legalName, 'Bayou Fabrication LLC');
        const text = JSON.stringify(profile);
        assert.equal(text.includes(RAW_EIN), false);
        assert.equal(text.includes('721234567'), false);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads bayou-entity-profile.json when it is the only canonical profile', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-wave2-bayou-'));
    try {
      writeFileSync(join(dir, 'bayou-entity-profile.json'), JSON.stringify(profileDoc()));
      writeFileSync(join(dir, 'bayou-sales-tax.json'), JSON.stringify(salesTaxDoc()));
      assert.equal('bayou-entity-profile.json' < 'bayou-sales-tax.json', true);
      await withUi(dir, async (url) => {
        const nexus = await fetch(new URL('/api/nexus', url), { headers: { host: new URL(url).host } });
        const profileRes = await fetch(new URL('/api/profile', url), { headers: { host: new URL(url).host } });
        const certs = await fetch(new URL('/api/certs', url), { headers: { host: new URL(url).host } });
        assert.equal(nexus.status, 200);
        assert.equal(profileRes.status, 200);
        assert.equal(certs.status, 200);
        const payload = await profileRes.json() as {
          profile: { legalName: string; ein: string; einMasked: string; state: string };
          clientId: string;
        };
        assert.equal(payload.clientId, 'bayou-sales-tax');
        assert.equal(payload.profile.legalName, 'Bayou Fabrication LLC');
        assert.equal(payload.profile.state, 'LA');
        assert.equal(payload.profile.ein, maskEin(RAW_EIN));
        assert.equal(payload.profile.einMasked, maskEin(RAW_EIN));
        const dumped = JSON.stringify(payload);
        assert.equal(dumped.includes(RAW_EIN), false);
        assert.equal(dumped.includes('721234567'), false);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('classifies workspace JSON by schemaVersion rather than filename', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-wave2-peek-'));
    try {
      const salesPath = join(dir, 'client.json');
      const profilePath = join(dir, 'named-anything.json');
      const badPath = join(dir, 'broken.json');
      writeFileSync(salesPath, JSON.stringify(salesTaxDoc()));
      writeFileSync(profilePath, JSON.stringify(profileDoc()));
      writeFileSync(badPath, '{');
      mkdirSync(join(dir, 'folder.json'));
      assert.equal(isSalesTaxWorkspaceJson(peekJsonObject(salesPath)), true);
      assert.equal(isCanonicalEntityProfileJson(peekJsonObject(profilePath)), true);
      assert.equal(peekJsonObject(badPath), null);
      assert.equal(peekJsonObject(join(dir, 'missing.json')), null);
      assert.equal(peekJsonObject(join(dir, 'folder.json')), null);
      assert.equal(peekJsonObject(profilePath, 8), null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Wave 2 P2 EIN masking and CSV geography', () => {
  it('masks /api/profile EIN values as last-four only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-wave2-ein-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(profileDoc()));
      await withUi(dir, async (url) => {
        const payload = await (await fetch(new URL('/api/profile', url), {
          headers: { host: new URL(url).host },
        })).json() as { profile: { ein: string; tin?: string } };
        assert.equal(payload.profile.ein, '**-***4567');
        assert.equal(JSON.stringify(payload).includes(RAW_EIN), false);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses domicile/state/parish CSV columns and CLI or profile defaults', async () => {
    const sales = parseSalesIntake('state,parish,domicile,taxable_sales,date\nLA,calcasieu,1007,1000.00,2026-01-10\n');
    assert.equal(sales[0]?.destinationState, 'LA');
    assert.equal(sales[0]?.parish, 'calcasieu');
    assert.equal(sales[0]?.domicileCode, '1007');
    const fallback = parseSalesIntake('taxable_sales,date\n1000.00,2026-01-10\n', {
      state: 'LA', parish: 'calcasieu', domicile: '1007',
    });
    assert.equal(fallback[0]?.parish, 'calcasieu');
    assert.equal(fallback[0]?.domicileCode, '1007');
    const profile = parseEntityProfile(profileDoc());
    const merged = mergeIntakeDefaults({}, profile);
    assert.equal(merged.state, 'LA');
    assert.equal(merged.parish, 'calcasieu');
    assert.equal(merged.domicile, '1007');

    const dir = mkdtempSync(join(tmpdir(), 'sst-wave2-csv-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(profileDoc()));
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'ACME', '--year', '2026'], capture().io), 0);
      const csv = join(dir, 'sales.csv');
      writeFileSync(csv, 'state,parish,domicile,taxable_sales,date\nLA,calcasieu,1007,1000.00,2026-01-10\n');
      const prep = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--sales', csv, '--json',
      ], prep.io), 0);
      const worksheet = JSON.parse(prep.out.join('\n')) as {
        r1029: { localTaxCents: number; parishSchedule: { domicileCode: string }[] };
      };
      assert.equal(worksheet.r1029.parishSchedule[0]?.domicileCode, '1007');
      assert.equal(worksheet.r1029.localTaxCents, 4250);

      const bare = join(dir, 'bare.csv');
      writeFileSync(bare, 'taxable_sales,date\n1000.00,2026-01-11\n');
      const omitted = capture();
      assert.equal(await runCli([
        'return-prep', '--dir', dir, '--client-id', 'ACME', '--year', '2026',
        '--period', '1', '--frequency', 'monthly', '--state', 'LA', '--parish', 'calcasieu',
        '--domicile', '1007', '--sales', bare, '--json',
      ], omitted.io), 0);
      const omittedWs = JSON.parse(omitted.out.join('\n')) as {
        r1029: { parishSchedule: { domicileCode: string }[] };
      };
      assert.equal(omittedWs.r1029.parishSchedule[0]?.domicileCode, '1007');

      const nexusCsv = join(dir, 'nexus.csv');
      writeFileSync(nexusCsv, 'taxable_sales,date\n250.00,2026-01-12\n');
      const nexus = capture();
      assert.equal(await runCli([
        'nexus', '--dir', dir, '--client-id', 'ACME', '--sales', nexusCsv,
        '--state', 'TX', '--as-of', '2026-06-30', '--json',
      ], nexus.io), 0);
      const rows = JSON.parse(nexus.out.join('\n')) as { state: string; salesCents: number }[];
      assert.equal(rows.find((row) => row.state === 'TX')?.salesCents, 25_000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
