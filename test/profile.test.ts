import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';
import {
  emptyEntityProfile,
  isMaskedEinPlaceholder,
  loadEntityProfileIfPresent,
  maskEin,
  parseEntityProfile,
  registrationsFromProfile,
  saveEntityProfile,
} from '../src/profile/index.ts';
import { loadClientStore } from '../src/store/vault.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

const SAMPLE = {
  schemaVersion: 'sovereign.entity-profile.v1',
  companyId: 'ACME',
  legalName: 'Acme LLC',
  entityType: 'llc',
  ein: '123456789',
  address: '100 Main',
  state: 'la',
  fiscalYearStart: '01-01',
  accountingBasis: 'accrual',
  stateTaxIds: { LA: 'LA-1', 'LA:orleans': 'ORF-9' },
  payrollAccountIds: { LA: 'PR-1' },
  suiteFlag: true,
};

describe('entity-profile.json', () => {
  it('round-trips unknown fields and normalizes state', () => {
    const parsed = parseEntityProfile(SAMPLE);
    assert.equal(parsed.state, 'LA');
    assert.equal(parsed['suiteFlag'], true);
    const dir = mkdtempSync(join(tmpdir(), 'sst-profile-'));
    try {
      saveEntityProfile(dir, parsed);
      const loaded = loadEntityProfileIfPresent(dir);
      assert.equal(loaded?.legalName, 'Acme LLC');
      assert.equal(loaded?.['suiteFlag'], true);
      const raw = JSON.parse(readFileSync(join(dir, 'entity-profile.json'), 'utf8')) as { suiteFlag: boolean };
      assert.equal(raw.suiteFlag, true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads a parent-dir profile and masks the EIN', () => {
    const parent = mkdtempSync(join(tmpdir(), 'sst-profile-parent-'));
    const child = join(parent, 'sales-tax');
    try {
      writeFileSync(join(parent, 'entity-profile.json'), JSON.stringify(SAMPLE));
      const loaded = loadEntityProfileIfPresent(child);
      assert.equal(loaded?.companyId, 'ACME');
      assert.equal(maskEin('123456789').endsWith('6789'), true);
      assert.equal(maskEin('123456789').includes('12345'), false);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('prefills sst init from an existing profile', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-init-profile-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(SAMPLE));
      const init = capture();
      assert.equal(await runCli(['init', '--dir', dir, '--year', '2026', '--json'], init.io), 0);
      const store = loadClientStore(dir, 'ACME');
      assert.equal(store.clientName, 'Acme LLC');
      assert.equal(store.registrations.some((row) => row.accountNumber === 'LA-1'), true);
      assert.equal(store['einMasked'] !== undefined, true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects an unsupported schema and a missing legalName', () => {
    assert.throws(() => parseEntityProfile({ schemaVersion: 'nope', companyId: 'A' }));
    assert.throws(() => parseEntityProfile({ schemaVersion: 'sovereign.entity-profile.v1' }));
    assert.equal(parseEntityProfile({ ...SAMPLE, accountingBasis: 'hybrid' }).accountingMethod, 'hybrid');
    assert.throws(() => parseEntityProfile({ ...SAMPLE, stateTaxIds: [] }));
    assert.equal(parseEntityProfile({ schemaVersion: 'sovereign.entity-profile.v1', legalName: 'No Company' }).companyId, undefined);
  });

  it('preserves unknown fields, trims companyId, and rejects bad maps', () => {
    const parsed = parseEntityProfile({
      ...SAMPLE,
      companyId: '  ACME  ',
      extraNote: 'keep-me',
    });
    assert.equal(parsed.companyId, 'ACME');
    assert.equal(parsed.legalName, 'Acme LLC');
    assert.equal(parsed.accountingBasis, 'accrual');
    assert.equal(parsed.fiscalYearStart, '01-01');
    assert.equal(parsed['extraNote'], 'keep-me');
    assert.throws(() => parseEntityProfile(null));
    assert.throws(() => parseEntityProfile({ ...SAMPLE, stateTaxIds: { LA: 1 } }));
    assert.throws(() => parseEntityProfile({ ...SAMPLE, payrollAccountIds: [] }));
    assert.throws(() => parseEntityProfile({ ...SAMPLE, payrollAccountIds: { LA: 9 } }));
    const empty = emptyEntityProfile({ companyId: 'Z', legalName: 'Zed', state: 'tx' });
    assert.equal(empty.state, 'TX');
    assert.equal(parseEntityProfile(empty).ein, undefined);
    assert.equal(loadEntityProfileIfPresent(join(tmpdir(), 'sst-missing-profile-dir')), null);
  });

  it('masks short EINs and detects mask placeholders', () => {
    assert.equal(maskEin(''), '');
    assert.equal(maskEin('12'), '**-***XXXX');
    assert.equal(maskEin('1234'), '**-***1234');
    assert.equal(isMaskedEinPlaceholder(''), false);
    assert.equal(isMaskedEinPlaceholder('*****6789'), true);
    assert.equal(isMaskedEinPlaceholder('**-***6789'), true);
    assert.equal(isMaskedEinPlaceholder('123456789'), false);
    const rows = registrationsFromProfile(parseEntityProfile({
      ...SAMPLE,
      stateTaxIds: { TX: 'TX-1', 'LA-orleans': 'ORF-2', 'LA:': 'SKIP' },
    }));
    assert.equal(rows.some((row) => row.state === 'TX' && row.parish === undefined), true);
    assert.equal(rows.some((row) => row.parish === 'orleans'), true);
  });

  it('saves back to a parent-dir profile and prefills init overrides', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'sst-profile-write-'));
    const child = join(parent, 'sales-tax');
    try {
      writeFileSync(join(parent, 'entity-profile.json'), JSON.stringify(SAMPLE));
      const loaded = loadEntityProfileIfPresent(child);
      assert.equal(loaded?.companyId, 'ACME');
      saveEntityProfile(child, parseEntityProfile({ ...SAMPLE, legalName: 'Acme Updated', suiteFlag: true }));
      const raw = JSON.parse(readFileSync(join(parent, 'entity-profile.json'), 'utf8')) as { legalName: string; suiteFlag: boolean };
      assert.equal(raw.legalName, 'Acme Updated');
      assert.equal(raw.suiteFlag, true);
      const init = capture();
      assert.equal(await runCli(['init', '--dir', child, '--year', '2026', '--name', 'Override LLC', '--json'], init.io), 0);
      const store = loadClientStore(child, 'ACME');
      assert.equal(store.clientName, 'Acme Updated');
      const missing = capture();
      const bare = mkdtempSync(join(tmpdir(), 'sst-init-bare-'));
      try {
        assert.equal(await runCli(['init', '--dir', bare, '--year', '2026'], missing.io), 2);
      } finally {
        rmSync(bare, { recursive: true, force: true });
      }
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});
