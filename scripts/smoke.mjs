import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const bin = resolve('dist/cli/bin.js');
const tmp = mkdtempSync(join(tmpdir(), 'sst-smoke-'));
try {
  const version = execFileSync(process.execPath, [bin, '--version'], { encoding: 'utf8' }).trim();
  assert.equal(version, 'sovereign-sales-tax 0.1.1');

  const rateOut = execFileSync(
    process.execPath,
    [bin, 'rate', '--state', 'LA', '--parish', 'calcasieu', '--date', '2026-06-15', '--json'],
    { encoding: 'utf8' },
  );
  const rate = JSON.parse(rateOut);
  assert.equal(rate.stateRatePpm, 50000);
  assert.equal(rate.localRatePpm, 57500);

  execFileSync(
    process.execPath,
    [bin, 'init', '--dir', tmp, '--client-id', 'SMOKE', '--name', 'Smoke Client', '--year', '2026'],
    { encoding: 'utf8' },
  );

  const calcOut = execFileSync(
    process.execPath,
    [bin, 'calc', '--amount-cents', '10000', '--state', 'LA', '--parish', 'orleans', '--date', '2026-06-15', '--json'],
    { encoding: 'utf8' },
  );
  const calc = JSON.parse(calcOut);
  assert.equal(calc.stateTaxCents, 500);
  assert.equal(calc.localTaxCents, 500);

  const licenseOut = execFileSync(
    process.execPath,
    [bin, 'license', 'status', '--dir', tmp, '--json'],
    { encoding: 'utf8' },
  );
  const license = JSON.parse(licenseOut);
  assert.equal(license.status, 'community');
  assert.equal(license.perpetualFallbackGuaranteed, true);
  assert.equal(Object.hasOwn(license, 'licenseKey'), false);

  console.log('Smoke test passed: CLI version, LA rates, init, Orleans 10% math, and community license status.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
