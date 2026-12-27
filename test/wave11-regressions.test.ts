import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { computeChangelogDelta } from '../src/changelog/delta.ts';
import { runCli } from '../src/cli/main.ts';
import { maskAccountNumber, maskEin } from '../src/profile/index.ts';
import { prepareReturn } from '../src/returns/prepare.ts';
import { resolveDaysLate } from '../src/returns/penalty.ts';
import { exportClientArchive } from '../src/store/archive.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';
import type { ClientStore, SaleRecord } from '../src/store/types.ts';

const SALES_ID = 'LA-99887766';
const PAYROLL_ID = 'LA-55443322';
const PARISH_ID = 'ORF-998877';
const RAW_EIN_DIGITS = '123456789';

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
    schemaVersion: 'sovereign.entity-profile.v1',
    companyId: 'ACME',
    legalName: 'Acme LLC',
    entityType: 'llc',
    ein: RAW_EIN_DIGITS,
    address: '100 Main',
    state: 'LA',
    fiscalYearStart: '01-01',
    accountingBasis: 'accrual',
    stateTaxIds: { LA: SALES_ID, 'LA:orleans': PARISH_ID },
    payrollAccountIds: { LA: PAYROLL_ID },
    stateRegistrations: [
      { state: 'LA', accountType: 'sales_tax', accountNumber: SALES_ID },
      { state: 'LA', accountType: 'payroll', accountNumber: PAYROLL_ID },
    ],
  };
}

function store(sales: SaleRecord[] = []): ClientStore {
  return {
    schemaVersion: 1, clientId: 'ACME', clientName: 'Acme LLC', taxYear: 2026,
    registrations: [{ state: 'LA', accountNumber: SALES_ID }],
    certificates: [], sales, purchases: [], nexusHistory: [], returns: {},
  };
}

describe('Wave 11 P2 state account masking', () => {
  it('masks EIN and account numbers as **-***XXXX and ****XXXX', () => {
    assert.equal(maskEin(RAW_EIN_DIGITS), '**-***6789');
    assert.equal(maskAccountNumber(SALES_ID), '****7766');
    assert.equal(maskAccountNumber(PAYROLL_ID), '****3322');
  });

  it('masks /api/profile, /api/nexus, and archive outputs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-wave11-mask-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(profileDoc()));
      const server = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0 });
      try {
        const profile = await (await fetch(new URL('/api/profile', server.url), {
          headers: { host: new URL(server.url).host },
        })).json() as {
          profile: {
            ein: string;
            stateTaxIds: Record<string, string>;
            payrollAccountIds: Record<string, string>;
            stateRegistrations?: { accountNumber: string }[];
          };
          registrations: { accountNumber?: string }[];
        };
        const profileText = JSON.stringify(profile);
        assert.equal(profile.profile.ein, '**-***6789');
        assert.equal(profile.profile.stateTaxIds['LA'], '****7766');
        assert.equal(profile.profile.payrollAccountIds['LA'], '****3322');
        assert.equal(profile.profile.stateRegistrations?.[0]?.accountNumber, '****7766');
        assert.equal(profile.profile.stateRegistrations?.[1]?.accountNumber, '****3322');
        assert.equal(profileText.includes(SALES_ID), false);
        assert.equal(profileText.includes(PAYROLL_ID), false);
        assert.equal(profileText.includes(RAW_EIN_DIGITS), false);
        const nexus = await (await fetch(new URL('/api/nexus', server.url), {
          headers: { host: new URL(server.url).host },
        })).json() as { states: { state: string; taxId: string }[]; parishes: { slug: string; taxId: string }[] };
        const la = nexus.states.find((row) => row.state === 'LA');
        assert.equal(la?.taxId, '****7766');
        const orleans = nexus.parishes.find((row) => row.slug === 'orleans');
        assert.equal(orleans?.taxId, '****8877');
        assert.equal(JSON.stringify(nexus).includes(SALES_ID), false);
        assert.equal(JSON.stringify(nexus).includes(PARISH_ID), false);
      } finally {
        await server.close();
      }
      const init = capture();
      assert.equal(await runCli(['init', '--dir', dir, '--year', '2026', '--json'], init.io), 0);
      const archivePath = join(dir, 'archive.json');
      exportClientArchive({
        dir, clientId: 'ACME', outPath: archivePath, exportedAt: '2026-12-26T00:00:00Z',
      });
      const archiveText = readFileSync(archivePath, 'utf8');
      assert.equal(archiveText.includes(SALES_ID), false);
      assert.equal(archiveText.includes('****7766'), true);
      const cliArchive = capture();
      assert.equal(await runCli([
        'export-client-archive', '--dir', dir, '--client-id', 'ACME',
        '--out', join(dir, 'archive-cli.json'), '--exported-at', '2026-12-26T00:00:00Z', '--json',
      ], cliArchive.io), 0);
      assert.equal(cliArchive.out.join('\n').includes(SALES_ID), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Wave 11 P2 Unreleased changelog notes', () => {
  it('includes [Unreleased] entries in whats-new and check-update deltas', async () => {
    const markdown = [
      '## [Unreleased]',
      '### Features',
      '- Canonical entity profile',
      '## [0.1.1] - 2026-12-26',
      '### Features',
      '- Prior release',
    ].join('\n');
    const delta = computeChangelogDelta(markdown, '0.1.1', '0.1.1');
    assert.equal(delta.releases.some((row) => row.version === 'unreleased'), true);
    assert.equal(delta.features.includes('Canonical entity profile'), true);
    const spanned = computeChangelogDelta(markdown, '0.0.0', '0.1.1');
    assert.equal(spanned.features.includes('Canonical entity profile'), true);
    const dir = mkdtempSync(join(tmpdir(), 'sst-wave11-notes-'));
    const prev = process.env['SOVEREIGN_WHATS_NEW_STATE'];
    try {
      process.env['SOVEREIGN_WHATS_NEW_STATE'] = join(dir, 'seen.json');
      const notes = capture();
      assert.equal(await runCli(['whats-new', '--all', '--json'], {
        ...notes.io,
      }), 0);
      const body = JSON.parse(notes.out.join('\n')) as { delta: { features: string[]; releases: { version: string }[] } };
      assert.equal(body.delta.releases.some((row) => row.version === 'unreleased'), true);
      assert.equal(body.delta.features.some((item) => item.includes('canonical') || item.includes('Canonical') || item.includes('entity-profile')), true);
      const update = capture();
      const updateCode = await runCli(['check-update', '--json'], update.io);
      assert.ok(updateCode === 0 || updateCode === 2);
      const updateBody = JSON.parse(update.out.join('\n')) as { changelogDelta: { releases: { version: string }[] } };
      assert.equal(updateBody.changelogDelta.releases.some((row) => row.version === 'unreleased'), true);
    } finally {
      if (prev === undefined) delete process.env['SOVEREIGN_WHATS_NEW_STATE'];
      else process.env['SOVEREIGN_WHATS_NEW_STATE'] = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Wave 11 P2 fractional daysLate', () => {
  it('rejects non-integer daysLate fail-closed', () => {
    assert.throws(() => resolveDaysLate({ daysLate: 0.5 }), /non-negative integer/);
    assert.throws(() => resolveDaysLate({ daysLate: 1.25 }), /non-negative integer/);
    assert.throws(() => prepareReturn({
      store: store([{ saleId: 'S1', date: '2026-06-10', destinationState: 'LA', parish: 'calcasieu', amountCents: 1000 }]),
      periodKey: '2026-06',
      frequency: 'monthly',
      state: 'LA',
      timely: false,
      periodStart: '2026-06-01',
      periodEnd: '2026-06-30',
      daysLate: 0.5,
    }), /non-negative integer/);
    assert.equal(resolveDaysLate({ daysLate: 0 }), 0);
    assert.equal(resolveDaysLate({ daysLate: 45 }), 45);
  });
});
