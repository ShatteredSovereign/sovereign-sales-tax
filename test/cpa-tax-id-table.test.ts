import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { readProfilePayload, writeProfilePayload } from '../src/ui/api-profile.ts';

it('preserves existing state and parish tax IDs and saves explicit table edits in the same format', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sst-tax-id-table-'));
  try {
    const file = join(dir, 'entity-profile.json');
    const original = JSON.stringify({
      schemaVersion: 'sovereign.entity-profile.v1', companyId: 'ACME', legalName: 'Acme LLC',
      entityType: 'llc', ein: '123456789', address: '', state: 'LA', fiscalYearStart: '01-01',
      accountingBasis: 'cash',
      stateTaxIds: { LA: 'LA-99887766', 'LA:orleans': 'ORLEANS-12345', TX: 'TX-12345678' },
      payrollAccountIds: {},
    });
    writeFileSync(file, original);
    const loaded = readProfilePayload(dir) as {
      profile: { stateTaxIds: Record<string, string> };
      taxIdJurisdictions: { states: { key: string }[]; parishes: { key: string }[] };
    };
    assert.equal(readFileSync(file, 'utf8'), original);
    assert.ok(loaded.taxIdJurisdictions.states.some((s) => s.key === 'LA'));
    assert.ok(loaded.taxIdJurisdictions.parishes.some((p) => p.key === 'LA:orleans'));
    const stored = () => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> & { stateTaxIds: Record<string, string> };

    writeProfilePayload(dir, {
      companyId: 'ACME', legalName: 'Acme LLC',
      stateTaxIds: loaded.profile.stateTaxIds,
      taxIdChanges: { removed: [], moved: [] },
    });
    assert.deepEqual(stored().stateTaxIds, JSON.parse(original).stateTaxIds);
    assert.equal(Object.hasOwn(stored(), 'taxIdChanges'), false);

    const ids = loaded.profile.stateTaxIds;
    writeProfilePayload(dir, {
      companyId: 'ACME', legalName: 'Acme LLC',
      stateTaxIds: { LA: ids['LA'], 'LA:jefferson': ids['LA:orleans'], OK: 'OK-55556666' },
      taxIdChanges: { removed: ['TX'], moved: [{ from: 'LA:orleans', to: 'LA:jefferson' }] },
    });
    assert.deepEqual(stored().stateTaxIds, {
      LA: 'LA-99887766', 'LA:jefferson': 'ORLEANS-12345', OK: 'OK-55556666',
    });
    const before = readFileSync(file, 'utf8');
    assert.throws(() => writeProfilePayload(dir, {
      companyId: 'ACME', legalName: 'Acme LLC',
      taxIdChanges: { removed: 'LA', moved: [] },
    }), /could not be read/);
    assert.equal(readFileSync(file, 'utf8'), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
