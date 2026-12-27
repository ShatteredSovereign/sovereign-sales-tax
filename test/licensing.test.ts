import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';
import {
  activateLicenseKey,
  getActiveLicenseStatus,
  isVersionEntitled,
  verifyLicenseEntitlement,
} from '../src/index.ts';
import { licenseStatusLabels } from '../src/ui/client-license.ts';
import { returnsPanelTitle } from '../src/ui/client-workpapers.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';
import { isIsoDate, loadLicensePublicKey } from '../src/support/licensing.ts';
import { EMBEDDED_LICENSE_PUBLIC_KEY, resolveLicensePublicKey } from '../src/support/license-public-key.ts';
import {
  readVerifiedLicenseMeta,
  salesTaxGateFailure,
  skuCoversSalesTax,
  updateWindowThrough,
} from '../src/support/product-entitlement.ts';
import { parseSemver } from '../src/support/license-dates.ts';
import type { VersionEntitlement } from '../src/support/entitlement-rules.ts';

const pair = generateKeyPairSync('ed25519');
const PUBLIC_RAW = String(pair.publicKey.export({ format: 'jwk' }).x);
const other = generateKeyPairSync('ed25519');

function b64u(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

function makeKey(payload: Record<string, unknown>, privateKey: KeyObject = pair.privateKey, prefix = 'SOV1'): string {
  const body = `${prefix}.${b64u(JSON.stringify(payload))}`;
  return `${body}.${sign(null, Buffer.from(body, 'ascii'), privateKey).toString('base64url')}`;
}

const BASE = {
  licenseId: 'lic_sales_tax_1',
  accountEmail: 'buyer@example.com',
  productSku: 'sovereign-sales-tax',
  tier: 'standard',
  seats: 1,
  issuedAt: 1_766_707_200,
  expiresAt: null,
  kind: 'paid',
  note: 'offline fixture',
  license_type: 'perpetual_snapshot',
  entitled_through: '2025-12-26',
  snapshot_branch: '0.1',
};

function tmpDir(): string {
  return mkdtempSync(join(tmpdir(), 'sst-license-'));
}

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } } };
}

describe('licensing: signed Ed25519 entitlement parsing', () => {
  it('verifies a standalone Sales Tax key and never returns PII', () => {
    const result = verifyLicenseEntitlement(makeKey(BASE), PUBLIC_RAW);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.entitlement.tier, 'standard');
    assert.equal(result.entitlement.license_type, 'perpetual_snapshot');
    const text = JSON.stringify(result);
    assert.equal(text.includes('buyer@example.com'), false);
    assert.equal(text.includes('lic_sales_tax_1'), false);
  });

  it('maps aliases and rejects tampered, foreign, and malformed keys', () => {
    const firm = verifyLicenseEntitlement(makeKey({ ...BASE, tier: 'full-practice', productSku: 'sovereign-suite' }), PUBLIC_RAW);
    assert.equal(firm.ok && firm.entitlement.tier, 'full_practice');
    const key = makeKey(BASE);
    const [prefix, payload, sig] = key.split('.') as [string, string, string];
    const forged = `${prefix}.${b64u(JSON.stringify({ ...BASE, tier: 'complex' }))}.${sig}`;
    assert.deepEqual(verifyLicenseEntitlement(forged, PUBLIC_RAW), { ok: false, reason: 'bad_signature' });
    assert.deepEqual(verifyLicenseEntitlement(makeKey(BASE, other.privateKey), PUBLIC_RAW), { ok: false, reason: 'bad_signature' });
    assert.deepEqual(verifyLicenseEntitlement(`SOV2.${payload}.${sig}`, PUBLIC_RAW), { ok: false, reason: 'malformed' });
    assert.deepEqual(verifyLicenseEntitlement(`${prefix}.${payload}`, PUBLIC_RAW), { ok: false, reason: 'malformed' });
    assert.deepEqual(verifyLicenseEntitlement('A'.repeat(5000), PUBLIC_RAW), { ok: false, reason: 'malformed' });
    assert.deepEqual(verifyLicenseEntitlement(key, 'not-a-key'), { ok: false, reason: 'bad_public_key' });
    assert.deepEqual(verifyLicenseEntitlement(`${prefix}.${payload}!.${sig}`, PUBLIC_RAW), { ok: false, reason: 'malformed' });
    assert.deepEqual(verifyLicenseEntitlement(`${prefix}.${payload}.${sig.slice(0, 10)}`, PUBLIC_RAW), { ok: false, reason: 'malformed' });
  });

  it('rejects invalid payloads and loads PEM and KeyObject public keys', () => {
    const bad: Record<string, unknown>[] = [
      { ...BASE, license_type: 'trial' },
      { ...BASE, entitled_through: '2026-02-30' },
      { ...BASE, snapshot_branch: '0.1.2' },
      { ...BASE, expiresAt: -5 },
      { ...BASE, tier: 7 },
    ];
    for (const payload of bad) {
      assert.deepEqual(verifyLicenseEntitlement(makeKey(payload), PUBLIC_RAW), { ok: false, reason: 'invalid_payload' });
    }
    const pem = pair.publicKey.export({ format: 'pem', type: 'spki' }).toString();
    assert.notEqual(loadLicensePublicKey(pem), null);
    assert.notEqual(loadLicensePublicKey(pair.publicKey), null);
    assert.equal(loadLicensePublicKey(pair.privateKey), null);
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    assert.equal(loadLicensePublicKey(rsa.publicKey), null);
    const spki = pair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
    assert.notEqual(loadLicensePublicKey(spki), null);
    const legacy = verifyLicenseEntitlement(makeKey({
      licenseId: 'lic_legacy', accountEmail: 'a@example.com', productSku: 'sovereign-sales-tax',
      tier: 'solo', seats: 1, issuedAt: 1_766_707_200, expiresAt: null, kind: 'paid', note: '',
    }), PUBLIC_RAW);
    assert.equal(legacy.ok && legacy.entitlement.license_type, 'perpetual_snapshot');
    const sub = verifyLicenseEntitlement(makeKey({ ...BASE, expiresAt: 1_798_761_600, license_type: undefined, entitled_through: undefined, snapshot_branch: undefined }), PUBLIC_RAW);
    assert.equal(sub.ok, true);
  });

  it('maps unknown tiers to core and accepts listed critical patches', () => {
    const unknown = verifyLicenseEntitlement(makeKey({ ...BASE, tier: 'enterprise', snapshot_branch: null }), PUBLIC_RAW);
    assert.equal(unknown.ok && unknown.entitlement.tier, 'core');
    const listed = verifyLicenseEntitlement(makeKey({ ...BASE, critical_patches: ['0.1.3', 42, 'bad'] }), PUBLIC_RAW);
    assert.equal(listed.ok && listed.entitlement.critical_patches?.[0], '0.1.3');
    const body = `SOV1.${b64u('[1,2,3]')}`;
    const arrKey = `${body}.${sign(null, Buffer.from(body, 'ascii'), pair.privateKey).toString('base64url')}`;
    assert.deepEqual(verifyLicenseEntitlement(arrKey, PUBLIC_RAW), { ok: false, reason: 'invalid_payload' });
    const badJson = `SOV1.${b64u('{nope')}`;
    const bj = `${badJson}.${sign(null, Buffer.from(badJson, 'ascii'), pair.privateKey).toString('base64url')}`;
    assert.deepEqual(verifyLicenseEntitlement(bj, PUBLIC_RAW), { ok: false, reason: 'invalid_payload' });
  });
});

describe('licensing: isVersionEntitled', () => {
  const perpetual: VersionEntitlement = { license_type: 'perpetual_snapshot', entitled_through: '2026-06-30', snapshot_branch: '0.1' };

  it('allows covered releases and same-branch critical patches', () => {
    assert.equal(isVersionEntitled('2026-06-30', '0.4.0', perpetual), true);
    assert.equal(isVersionEntitled('2026-09-01', '0.1.2', perpetual), true);
    assert.equal(isVersionEntitled('2026-09-01', '0.2.1', perpetual), false);
    assert.equal(isVersionEntitled('2026-09-01', '0.1.3', { ...perpetual, critical_patches: ['0.1.3'] }), true);
    assert.equal(isVersionEntitled('2026-09-01', '0.1.2', { ...perpetual, critical_patches: ['0.1.3'] }), false);
  });

  it('fails closed on malformed dates and unbounded snapshots', () => {
    assert.equal(isVersionEntitled('yesterday', '0.1.0', perpetual), false);
    assert.equal(isVersionEntitled('2026-01-01', 'latest', perpetual), false);
    assert.equal(isVersionEntitled('2026-01-01', '0.1.0', { ...perpetual, entitled_through: 'soon' }), false);
    const sub: VersionEntitlement = { license_type: 'subscription', entitled_through: null, snapshot_branch: null };
    assert.equal(isVersionEntitled('2030-01-01', '9.0.0', sub), true);
    const snap: VersionEntitlement = { license_type: 'perpetual_snapshot', entitled_through: null, snapshot_branch: '0.1' };
    assert.equal(isVersionEntitled('2030-01-01', '0.1.5', snap), true);
    assert.equal(isVersionEntitled('2030-01-01', '0.2.0', snap), false);
    assert.equal(isIsoDate(20260630), false);
    assert.equal(parseSemver(12), null);
    assert.equal(isVersionEntitled('2027-01-01', '0.1.1', { ...perpetual, snapshot_branch: null }), false);
  });
});

describe('sales tax SKU gating and update window', () => {
  it('accepts standalone and bundle SKUs at Business and above', () => {
    assert.equal(skuCoversSalesTax('sovereign-sales-tax'), true);
    assert.equal(skuCoversSalesTax('sovereign-suite'), true);
    assert.equal(skuCoversSalesTax('sovereign-suite-firm'), true);
    assert.equal(skuCoversSalesTax('sovereign-payroll'), false);
    const key = makeKey(BASE);
    const meta = readVerifiedLicenseMeta(key);
    assert.equal(meta?.productSku, 'sovereign-sales-tax');
    const verified = verifyLicenseEntitlement(key, PUBLIC_RAW);
    assert.equal(verified.ok, true);
    if (!verified.ok || meta === null) return;
    assert.equal(salesTaxGateFailure(meta, verified.entitlement), null);
    assert.equal(updateWindowThrough(verified.entitlement, meta), '2027-12-26');
  });

  it('rejects other-module and Personal keys and honors updatesThrough', () => {
    const payroll = makeKey({ ...BASE, productSku: 'sovereign-payroll' });
    const payrollMeta = readVerifiedLicenseMeta(payroll);
    const payrollEnt = verifyLicenseEntitlement(payroll, PUBLIC_RAW);
    assert.equal(payrollEnt.ok && payrollMeta !== null && salesTaxGateFailure(payrollMeta, payrollEnt.entitlement), 'sku_not_entitled');
    const personal = makeKey({ ...BASE, tier: 'core' });
    const personalMeta = readVerifiedLicenseMeta(personal);
    const personalEnt = verifyLicenseEntitlement(personal, PUBLIC_RAW);
    assert.equal(personalEnt.ok && personalMeta !== null && salesTaxGateFailure(personalMeta, personalEnt.entitlement), 'tier_not_entitled');
    const guaranteed = makeKey({ ...BASE, updatesThrough: '2028-06-01' });
    const gMeta = readVerifiedLicenseMeta(guaranteed);
    const gEnt = verifyLicenseEntitlement(guaranteed, PUBLIC_RAW);
    assert.equal(gEnt.ok && gMeta !== null && updateWindowThrough(gEnt.entitlement, gMeta), '2028-06-01');
    assert.equal(readVerifiedLicenseMeta('SOV1.@@@.sig'), null);
    const sub = verifyLicenseEntitlement(makeKey({ ...BASE, license_type: 'subscription', entitled_through: '2026-06-30' }), PUBLIC_RAW);
    const subMeta = readVerifiedLicenseMeta(makeKey({ ...BASE, license_type: 'subscription', entitled_through: '2026-06-30' }));
    assert.equal(sub.ok && subMeta !== null && updateWindowThrough(sub.entitlement, subMeta), '2026-06-30');
  });
});

describe('license activation store', () => {
  it('activates standalone and bundle keys, then falls back after the update window', () => {
    const dir = tmpDir();
    try {
      const standalone = activateLicenseKey(dir, makeKey(BASE), PUBLIC_RAW);
      assert.equal(standalone.status, 'active');
      assert.equal(standalone.productSku, 'sovereign-sales-tax');
      assert.equal(JSON.stringify(standalone).includes('buyer@example.com'), false);
      assert.equal(JSON.stringify(standalone).includes(makeKey(BASE)), false);
      const onDisk = readFileSync(join(dir, 'license-activation.json'), 'utf8');
      assert.equal(onDisk.includes('buyer@example.com'), false);
      const stillCovered = getActiveLicenseStatus(dir, PUBLIC_RAW, '2027-12-26');
      assert.equal(stillCovered.status, 'active');
      const lapsed = getActiveLicenseStatus(dir, PUBLIC_RAW, '2027-12-27');
      assert.equal(lapsed.status, 'perpetual-fallback');
      assert.equal(lapsed.tier, 'standard');
      const bundleDir = tmpDir();
      try {
        const bundle = activateLicenseKey(bundleDir, makeKey({ ...BASE, productSku: 'sovereign-suite', tier: 'complex' }), PUBLIC_RAW);
        assert.equal(bundle.status, 'active');
        assert.equal(bundle.tier, 'complex');
        const firm = activateLicenseKey(bundleDir, makeKey({ ...BASE, productSku: 'sovereign-suite', tier: 'full-practice' }), PUBLIC_RAW);
        assert.equal(firm.tier, 'full_practice');
      } finally {
        rmSync(bundleDir, { recursive: true, force: true });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails closed on invalid, wrong-SKU, Personal, and tampered keys', () => {
    const dir = tmpDir();
    try {
      assert.equal(getActiveLicenseStatus(dir, PUBLIC_RAW).status, 'community');
      assert.throws(() => activateLicenseKey(dir, 'SOV1.bad.sig', PUBLIC_RAW));
      assert.throws(() => activateLicenseKey(dir, '   ', PUBLIC_RAW));
      assert.throws(() => activateLicenseKey(dir, makeKey({ ...BASE, productSku: 'sovereign-payroll' }), PUBLIC_RAW));
      assert.throws(() => activateLicenseKey(dir, makeKey({ ...BASE, tier: 'personal' }), PUBLIC_RAW));
      activateLicenseKey(dir, makeKey(BASE), PUBLIC_RAW);
      writeFileSync(join(dir, 'license-activation.json'), JSON.stringify({ licenseKey: 'SOV1.tampered.sig' }));
      assert.equal(getActiveLicenseStatus(dir, PUBLIC_RAW).status, 'tampered');
      writeFileSync(join(dir, 'license-activation.json'), '{');
      assert.throws(() => getActiveLicenseStatus(dir, PUBLIC_RAW));
      writeFileSync(join(dir, 'license-activation.json'), JSON.stringify({ nope: true }));
      assert.equal(getActiveLicenseStatus(dir, PUBLIC_RAW).status, 'tampered');
      activateLicenseKey(dir, makeKey(BASE), PUBLIC_RAW);
      assert.equal(getActiveLicenseStatus(dir, null).status, 'tampered');
      writeFileSync(join(dir, 'license-activation.json'), JSON.stringify({ licenseKey: makeKey({ ...BASE, productSku: 'sovereign-payroll' }) }));
      assert.equal(getActiveLicenseStatus(dir, PUBLIC_RAW).status, 'tampered');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to the embedded production key and lets overrides win', () => {
    assert.equal(EMBEDDED_LICENSE_PUBLIC_KEY, '_iYZmfKxGXABBr_iJ0CnDiTjaQaJOW7SZn9J50yg6LQ');
    assert.equal(Buffer.from(EMBEDDED_LICENSE_PUBLIC_KEY, 'base64url').length, 32);
    assert.equal(resolveLicensePublicKey(), EMBEDDED_LICENSE_PUBLIC_KEY);
    assert.equal(resolveLicensePublicKey(undefined, undefined), EMBEDDED_LICENSE_PUBLIC_KEY);
    const dir = tmpDir();
    try {
      const file = join(dir, 'override.txt');
      writeFileSync(file, PUBLIC_RAW);
      assert.equal(resolveLicensePublicKey(file, EMBEDDED_LICENSE_PUBLIC_KEY), PUBLIC_RAW);
      assert.equal(resolveLicensePublicKey(undefined, PUBLIC_RAW), PUBLIC_RAW);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves the public key from a file or the environment', () => {
    const dir = tmpDir();
    const prev = process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
    try {
      const file = join(dir, 'pub.txt');
      writeFileSync(file, `  ${PUBLIC_RAW}\n`);
      assert.equal(resolveLicensePublicKey(file), PUBLIC_RAW);
      assert.equal(resolveLicensePublicKey(join(dir, 'missing.txt')), EMBEDDED_LICENSE_PUBLIC_KEY);
      assert.equal(resolveLicensePublicKey(undefined, PUBLIC_RAW), PUBLIC_RAW);
      assert.equal(resolveLicensePublicKey(undefined, '  '), EMBEDDED_LICENSE_PUBLIC_KEY);
      writeFileSync(join(dir, 'empty.txt'), '   \n');
      assert.equal(resolveLicensePublicKey(join(dir, 'empty.txt')), EMBEDDED_LICENSE_PUBLIC_KEY);
    } finally {
      if (prev === undefined) delete process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
      else process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'] = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('sst license CLI and UI', () => {
  it('prints community status and activates a key without echoing secrets', async () => {
    const dir = tmpDir();
    const pub = join(dir, 'pub.txt');
    writeFileSync(pub, PUBLIC_RAW);
    try {
      const status = capture();
      assert.equal(await runCli(['license', 'status', '--dir', dir, '--json'], status.io), 0);
      const community = JSON.parse(status.out.join('\n')) as { status: string };
      assert.equal(community.status, 'community');
      const key = makeKey(BASE);
      const activated = capture();
      assert.equal(await runCli(['license', 'activate', key, '--dir', dir, '--public-key-file', pub, '--json'], activated.io), 0);
      const body = activated.out.join('\n');
      assert.equal(body.includes(key), false);
      assert.equal(body.includes('buyer@example.com'), false);
      assert.match(body, /"status": "active"/);
      const text = capture();
      assert.equal(await runCli(['license', '--dir', dir, '--public-key-file', pub, '--as-of', '2027-12-27'], text.io), 0);
      assert.match(text.out.join('\n'), /perpetual-fallback/);
      const missing = capture();
      assert.equal(await runCli(['license', 'activate', '--dir', dir, '--public-key-file', pub], missing.io), 2);
      const unknown = capture();
      assert.equal(await runCli(['license', 'revoke', '--dir', dir], unknown.io), 2);
      const noPub = capture();
      const prev = process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
      delete process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
      try {
        assert.equal(await runCli(['license', 'activate', key, '--dir', dir], noPub.io), 1);
      } finally {
        if (prev !== undefined) process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'] = prev;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serves license status and activation in sst ui without returning the raw key', async () => {
    const dir = tmpDir();
    const prev = process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
    process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'] = PUBLIC_RAW;
    const ui = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0, licensePublicKey: PUBLIC_RAW });
    try {
      const before = await fetch(new URL('/api/license', ui.url), { headers: { host: new URL(ui.url).host } });
      assert.equal(before.status, 200);
      assert.equal(((await before.json()) as { status: string }).status, 'community');
      const key = makeKey({ ...BASE, productSku: 'sovereign-suite', tier: 'standard' });
      const act = await fetch(new URL('/api/license/activate', ui.url), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sovereign-csrf': ui.csrfToken, origin: new URL(ui.url).origin, host: new URL(ui.url).host },
        body: JSON.stringify({ licenseKey: key }),
      });
      assert.equal(act.status, 200);
      const activated = await act.json() as { status: string; productSku: string };
      assert.equal(activated.status, 'active');
      assert.equal(activated.productSku, 'sovereign-suite');
      assert.equal(JSON.stringify(activated).includes(key), false);
      const js = await (await fetch(new URL('/app.js', ui.url), { headers: { host: new URL(ui.url).host } })).text();
      assert.match(js, /\/api\/license/);
      assert.match(js, /await renderLicense\(\)/);
      assert.match(js, /Key fingerprint/);
      assert.equal(licenseStatusLabels().some((row) => row[1] === 'Key fingerprint'), true);
      assert.equal(returnsPanelTitle(), 'Return Prep & GL Remittance');
      assert.doesNotMatch(js, /Local AI/);
    } finally {
      await ui.close();
      if (prev === undefined) delete process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
      else process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'] = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
