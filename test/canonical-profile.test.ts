import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  loadEntityProfileIfPresent,
  maskAccountNumber,
  maskEin,
  parseEntityProfile,
  saveEntityProfile,
  serializeEntityProfile,
} from '../src/profile/index.ts';
import { MAX_ENTITY_PROFILE_BYTES } from '../src/profile/types.ts';

const SCHEMA = 'sovereign.entity-profile.v1';
const GOLDEN_EIN = '12' + '-' + '3456789';
const GOLDEN_SALES = 'LA-99887766';
const GOLDEN_PAYROLL = 'LA-55443322';

function goldenFixture(address: unknown = {
  line1: '400 Lakeshore Dr', city: 'Lake Charles', state: 'LA', postalCode: '70601',
}): Record<string, unknown> {
  return {
    schemaVersion: SCHEMA,
    companyId: 'co-bayou-fab',
    clientId: 'cl-bayou-fab',
    legalName: 'Bayou Fabrication LLC',
    dbaName: 'Bayou Fab',
    entityType: 'smllc',
    ein: GOLDEN_EIN,
    address,
    stateRegistrations: [
      { state: 'LA', accountType: 'sales_tax', accountNumber: GOLDEN_SALES },
      { state: 'LA', accountType: 'payroll', accountNumber: GOLDEN_PAYROLL },
    ],
    payroll: { payFrequency: 'biweekly', suiState: 'LA' },
    salesTax: { filingFrequency: 'monthly', parish: 'Calcasieu' },
    fixedAssets: { bookMethod: 'MACRS', convention: 'half-year' },
    workpapers: { binder: 'A-1' },
  };
}

describe('canonical sovereign.entity-profile.v1 checklist', () => {
  it('case 1: requires schemaVersion and accepts schema as a read alias', () => {
    assert.equal(parseEntityProfile({ schema: SCHEMA, legalName: 'Alias Co' }).schemaVersion, SCHEMA);
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'Canon Co' }).legalName, 'Canon Co');
    assert.throws(() => parseEntityProfile({ legalName: 'Missing Schema' }));
    assert.throws(() => parseEntityProfile({ schema: SCHEMA, schemaVersion: 'other', legalName: 'X' }));
  });

  it('case 2: requires legalName and accepts entityName / dba aliases', () => {
    const viaAlias = parseEntityProfile({
      schemaVersion: SCHEMA,
      entityName: 'Alias Legal LLC',
      dba: 'Alias DBA',
    });
    assert.equal(viaAlias.legalName, 'Alias Legal LLC');
    assert.equal(viaAlias.dbaName, 'Alias DBA');
    assert.throws(() => parseEntityProfile({ schemaVersion: SCHEMA, legalName: '   ' }));
    assert.throws(() => parseEntityProfile({ schemaVersion: SCHEMA, legalName: '' }));
    assert.throws(() => parseEntityProfile({ schemaVersion: SCHEMA }));
  });

  it('case 3: preserves companyId and clientId and never requires companyId', () => {
    const profile = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'Ids LLC',
      companyId: 'co-1',
      clientId: 'cl-1',
    });
    assert.equal(profile.companyId, 'co-1');
    assert.equal(profile.clientId, 'cl-1');
    const written = serializeEntityProfile(profile);
    assert.equal(written['companyId'], 'co-1');
    assert.equal(written['clientId'], 'cl-1');
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'Client Only', clientId: 'cl-9' }).clientId, 'cl-9');
  });

  it('case 4: normalizes entityType aliases in memory and fails closed on unknown values', () => {
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', entityType: 'LLC' }).entityType, 'smllc');
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', entityType: 'Single-Member LLC' }).entityType, 'smllc');
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', entityType: 's corporation' }).entityType, 's_corp');
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', entityType: 'estate' }).entityType, 'estate');
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', entityType: 'trust' }).entityType, 'trust');
    try {
      parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', entityType: 'not-a-type' });
      assert.fail('expected unknown entityType to throw');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      assert.equal(msg.includes('not-a-type'), true);
    }
  });

  it('case 5: validates ein/tin, normalizes to XX-XXXXXXX, and masks invalid values in errors', () => {
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', ein: '123456789' }).ein, GOLDEN_EIN);
    assert.equal(parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', tin: GOLDEN_EIN }).tin, GOLDEN_EIN);
    const badEin = '72' + '-' + '123456';
    try {
      parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', ein: badEin });
      assert.fail('expected invalid EIN to throw');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      assert.equal(msg.includes('**-***3456'), true);
      assert.equal(msg.includes(badEin), false);
    }
  });

  it('case 6: accepts object and string addresses, fiscalYearEnd, and hybrid books', () => {
    const objectAddr = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'Addr LLC',
      address: { street: '9 Oak', city: 'Lafayette', state: 'LA', zip: '70501' },
      fiscalYearEnd: '2026-06-30',
      accountingMethod: 'hybrid',
    });
    assert.equal(typeof objectAddr.address === 'object' && objectAddr.address !== null ? objectAddr.address.line1 : undefined, '9 Oak');
    assert.equal(objectAddr.fiscalYearEnd, '06-30');
    assert.equal(objectAddr.accountingMethod, 'hybrid');
    const fromStart = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'Start LLC',
      fiscalYearStart: '07-01',
      accountingBasis: 'cash',
    });
    assert.equal(fromStart.fiscalYearEnd, '06-30');
    assert.equal(fromStart.fiscalYearStart, '07-01');
    assert.equal(fromStart.accountingBasis, 'cash');
    const endOnly = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'End LLC',
      fiscalYearEnd: '12-31',
    });
    assert.equal(endOnly.fiscalYearEnd, '12-31');
    const stringAddr = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'String Addr',
      address: '100 Main St, Lake Charles, LA 70601',
    });
    assert.equal(stringAddr.address, '100 Main St, Lake Charles, LA 70601');
    assert.throws(() => parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', address: 12 }));
    assert.throws(() => parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', address: true }));
    assert.throws(() => parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'A', address: ['x'] }));
  });

  it('case 7: preserves unknown root and nested keys and still fails closed on hostile input', () => {
    const profile = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'Preserve LLC',
      companyId: 'co-keep',
      payroll: { cadence: 'weekly' },
      salesTax: { parish: 'Calcasieu' },
      workpapers: { binder: 'A-1' },
      address: { line1: '1 Main', city: 'Lake Charles', state: 'LA', postalCode: '70601', suiteNote: 'rear' },
    });
    assert.deepEqual(profile['payroll'], { cadence: 'weekly' });
    assert.equal((profile.address as { suiteNote?: string }).suiteNote, 'rear');
    const written = serializeEntityProfile(profile);
    assert.deepEqual(written['workpapers'], { binder: 'A-1' });
    assert.equal(written['schemaVersion'], SCHEMA);
    assert.throws(() => parseEntityProfile(null));
    assert.throws(() => parseEntityProfile(['not', 'an', 'object']));
    assert.throws(
      () => parseEntityProfile(JSON.parse(`{"schemaVersion":"${SCHEMA}","legalName":"X","__proto__":{"polluted":true}}`) as unknown),
    );
  });

  it('round-trips the golden fixture with object and string addresses without rewriting sibling namespaces', () => {
    for (const address of [
      { line1: '400 Lakeshore Dr', city: 'Lake Charles', state: 'LA', postalCode: '70601' },
      '400 Lakeshore Dr, Lake Charles, LA 70601',
    ]) {
      const golden = goldenFixture(address);
      const parsed = parseEntityProfile(golden);
      assert.equal(parsed.schemaVersion, SCHEMA);
      assert.equal(parsed.companyId, 'co-bayou-fab');
      assert.equal(parsed.clientId, 'cl-bayou-fab');
      assert.equal(parsed.legalName, 'Bayou Fabrication LLC');
      assert.equal(parsed.dbaName, 'Bayou Fab');
      assert.equal(parsed.entityType, 'smllc');
      assert.equal(parsed.ein, GOLDEN_EIN);
      assert.equal(parsed.stateRegistrations?.[0]?.accountNumber, GOLDEN_SALES);
      assert.equal(parsed.stateRegistrations?.[1]?.accountNumber, GOLDEN_PAYROLL);
      const written = serializeEntityProfile(parsed);
      assert.equal(written['entityType'], 'smllc');
      assert.deepEqual(written['payroll'], golden['payroll']);
      assert.deepEqual(written['salesTax'], golden['salesTax']);
      assert.deepEqual(written['fixedAssets'], golden['fixedAssets']);
      assert.deepEqual(written['workpapers'], golden['workpapers']);
      assert.deepEqual(written['address'], address);
      const dir = mkdtempSync(join(tmpdir(), 'sst-golden-'));
      try {
        writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify(golden));
        const loaded = loadEntityProfileIfPresent(dir);
        assert.equal(loaded?.ein, GOLDEN_EIN);
        if (loaded === null) assert.fail('expected loaded profile');
        saveEntityProfile(dir, loaded);
        const disk = JSON.parse(readFileSync(join(dir, 'entity-profile.json'), 'utf8')) as Record<string, unknown>;
        assert.equal(disk['schemaVersion'], SCHEMA);
        assert.equal(disk['entityType'], 'smllc');
        assert.equal(disk['ein'], GOLDEN_EIN);
        assert.deepEqual(disk['payroll'], golden['payroll']);
        assert.deepEqual(disk['fixedAssets'], golden['fixedAssets']);
        assert.equal(maskEin(parsed.ein ?? ''), '**-***6789');
        assert.equal(maskAccountNumber(GOLDEN_SALES), '****7766');
        assert.equal(maskAccountNumber(GOLDEN_PAYROLL), '****3322');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('serializes profiles without a remembered disk source and fills omitted canonical fields', () => {
    const built = {
      schemaVersion: SCHEMA,
      legalName: 'Built LLC',
      fiscalYearEnd: '06-30',
      accountingMethod: 'cash',
      accountingBasis: 'cash',
      state: 'LA',
      stateTaxIds: {},
      payrollAccountIds: {},
      ein: GOLDEN_EIN,
      entityType: 'smllc',
      address: '100 Main',
      payroll: { cadence: 'weekly' },
    };
    const written = serializeEntityProfile(built as never);
    assert.equal(written['schemaVersion'], SCHEMA);
    assert.equal(written['legalName'], 'Built LLC');
    assert.equal(written['ein'], GOLDEN_EIN);
    assert.equal(written['entityType'], 'smllc');
    assert.equal(written['address'], '100 Main');
    assert.deepEqual(written['payroll'], { cadence: 'weekly' });
    const parsed = parseEntityProfile({ schemaVersion: SCHEMA, legalName: 'Fill LLC' });
    parsed.ein = GOLDEN_EIN;
    parsed.entityType = 'smllc';
    parsed.address = '200 Oak';
    parsed.fiscalYearEnd = '06-30';
    parsed.accountingMethod = 'cash';
    const filled = serializeEntityProfile(parsed);
    assert.equal(filled['ein'], GOLDEN_EIN);
    assert.equal(filled['entityType'], 'smllc');
    assert.equal(filled['address'], '200 Oak');
    assert.equal(filled['fiscalYearEnd'], '06-30');
    assert.equal(filled['accountingMethod'], 'cash');
  });

  it('does not rewrite another module entityType spelling unless the field is edited', () => {
    const parsed = parseEntityProfile({
      schemaVersion: SCHEMA,
      legalName: 'Disk Spelling LLC',
      entityType: 'LLC',
      ein: '123456789',
    });
    assert.equal(parsed.entityType, 'smllc');
    const written = serializeEntityProfile(parsed);
    assert.equal(written['entityType'], 'LLC');
    assert.equal(written['ein'], '123456789');
  });

  it('fails closed on invalid JSON, oversized files, and symlinks', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-profile-hostile-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), '{');
      assert.throws(() => loadEntityProfileIfPresent(dir));
      writeFileSync(join(dir, 'entity-profile.json'), `{"schemaVersion":"${SCHEMA}","legalName":"${'x'.repeat(MAX_ENTITY_PROFILE_BYTES)}"}`);
      assert.throws(() => loadEntityProfileIfPresent(dir));
      const real = join(dir, 'real.json');
      writeFileSync(real, JSON.stringify({ schemaVersion: SCHEMA, legalName: 'Link LLC' }));
      const linkDir = mkdtempSync(join(tmpdir(), 'sst-profile-link-'));
      try {
        symlinkSync(real, join(linkDir, 'entity-profile.json'));
        assert.throws(() => loadEntityProfileIfPresent(linkDir));
      } finally {
        rmSync(linkDir, { recursive: true, force: true });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
