import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { readProfilePayload, writeProfilePayload } from '../src/ui/api-profile.ts';
import { nexusPayload } from '../src/ui/api-nexus.ts';

interface Nexus {
  states: { state: string; taxId: string }[];
  parishes: { slug: string; taxId: string }[];
}

it('shows saved state and parish tax IDs masked and keeps accounting basis and fiscal year edits', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sst-nexus-ids-'));
  try {
    writeProfilePayload(dir, {
      legalName: 'Acme LLC', accountingBasis: 'cash', fiscalYearStart: '07-01',
      stateTaxIds: { LA: 'LA-99887766', 'LA:orleans': 'ORLEANS-12345', TX: '123' },
    });
    const read = () => nexusPayload(dir, '2026-12-29') as Nexus;
    const state = (code: string) => read().states.find((s) => s.state === code)?.taxId;
    assert.equal(state('LA'), '****7766');
    assert.equal(state('TX'), '****');
    assert.equal(state('AL'), '');
    assert.match(read().parishes.find((p) => p.slug === 'orleans')?.taxId ?? '', /2345$/);
    const profile = () => (readProfilePayload(dir) as { profile: { accountingBasis: string; fiscalYearStart: string; fiscalYearEnd: string } }).profile;
    assert.equal(profile().accountingBasis, 'cash');
    assert.equal(profile().fiscalYearStart, '07-01');
    assert.equal(profile().fiscalYearEnd, '06-30');
    writeProfilePayload(dir, { accountingBasis: 'accrual' });
    assert.equal(profile().accountingBasis, 'accrual');

    writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify({
      schemaVersion: 'sovereign.entity-profile.v1', legalName: 'Acme LLC',
      stateTaxIds: { louisiana: 'LA-11112222', 'texas:sales-tax': 'TX-33334444', 'LA-jefferson': 'JEFF-55556666' },
      stateRegistrations: [
        { state: 'OK', accountType: 'state_tax', accountNumber: 'OK-77778888' },
        { state: 'FL', accountType: 'payroll', accountNumber: 'FL-99990000' },
      ],
    }));
    assert.equal(state('LA'), '****2222');
    assert.equal(state('TX'), '****4444');
    assert.equal(state('OK'), '****8888');
    assert.equal(state('FL'), '');
    assert.match(read().parishes.find((p) => p.slug === 'jefferson')?.taxId ?? '', /6666$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
