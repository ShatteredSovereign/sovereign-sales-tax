import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (t: string) => {
        out.push(t);
      },
      stderr: (t: string) => {
        err.push(t);
      },
    },
  };
}

describe('CLI fail-closed flags', () => {
  it('prints help and version', async () => {
    const help = capture();
    assert.equal(await runCli(['--help'], help.io), 0);
    assert.match(help.out.join('\n'), /return-prep/);
    assert.match(help.out.join('\n'), /feedback/);
    assert.match(help.out.join('\n'), /license/);
    const ver = capture();
    assert.equal(await runCli(['--version'], ver.io), 0);
    assert.match(ver.out.join('\n'), /0\.1\.1/);
  });

  it('prints a redacted feedback draft without network access', async () => {
    const feedback = capture();
    assert.equal(await runCli(['feedback', '--title', 'path /home/ubuntu/secret-store', '--summary', 'mail me@example.com'], feedback.io), 0);
    assert.match(feedback.out.join('\n'), /REDACTED/);
    assert.doesNotMatch(feedback.out.join('\n'), /me@example.com/);
  });

  it('exits 2 on unknown flags and unknown commands', async () => {
    const unknownFlag = capture();
    assert.equal(await runCli(['rate', '--state', 'TX', '--nope'], unknownFlag.io), 2);
    assert.match(unknownFlag.err.join('\n'), /Unknown flag/);
    const unknownCmd = capture();
    assert.equal(await runCli(['explode'], unknownCmd.io), 2);
    assert.match(unknownCmd.err.join('\n'), /Unknown command/);
  });

  it('runs init, rate, and calc', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-cli-'));
    try {
      const init = capture();
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'C1', '--year', '2026', '--json'], init.io), 0);
      const rate = capture();
      assert.equal(await runCli(['rate', '--state', 'LA', '--parish', 'calcasieu', '--json'], rate.io), 0);
      const parsed = JSON.parse(rate.out.join('\n')) as { combinedRatePpm: number };
      assert.equal(parsed.combinedRatePpm, 107_500);
      const calc = capture();
      assert.equal(
        await runCli(['calc', '--amount-cents', '10000', '--state', 'TX', '--json'], calc.io),
        0,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs cert-add, nexus, return-prep, export-gl, rollover, and archive', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-cli-flow-'));
    try {
      assert.equal(await runCli(['init', '--dir', dir, '--client-id', 'C1', '--year', '2026'], capture().io), 0);
      const cert = capture();
      assert.equal(
        await runCli([
          'cert-add', '--dir', dir, '--client-id', 'C1', '--customer', 'CUST',
          '--number', 'RS-1', '--state', 'LA', '--reason', 'RESALE',
          '--issued', '2026-01-01', '--expires', '2026-12-31', '--json',
        ], cert.io),
        0,
      );
      const salesPath = join(dir, 'sales.json');
      const purchasesPath = join(dir, 'purchases.json');
      const { writeFileSync } = await import('node:fs');
      writeFileSync(salesPath, JSON.stringify([{
        saleId: 'S1', date: '2026-01-10', destinationState: 'LA',
        parish: 'calcasieu', domicileCode: '1008', amountCents: 100000,
      }]));
      writeFileSync(purchasesPath, JSON.stringify([{
        purchaseId: 'P1', date: '2026-01-12', destinationState: 'LA',
        parish: 'orleans', domicileCode: '3600', amountCents: 20000, taxPaidCents: 0,
      }]));
      const nexus = capture();
      assert.equal(
        await runCli([
          'nexus', '--dir', dir, '--client-id', 'C1', '--sales', salesPath,
          '--as-of', '2026-06-30', '--window', 'calendar-year', '--json',
        ], nexus.io),
        0,
      );
      const prep = capture();
      assert.equal(
        await runCli([
          'return-prep', '--dir', dir, '--client-id', 'C1', '--year', '2026',
          '--period', '1', '--frequency', 'monthly', '--state', 'LA',
          '--purchases', purchasesPath, '--json',
        ], prep.io),
        0,
      );
      const gl = capture();
      assert.equal(
        await runCli([
          'export-gl', '--dir', dir, '--client-id', 'C1', '--year', '2026',
          '--period', '1', '--frequency', 'monthly', '--state', 'LA',
        ], gl.io),
        0,
      );
      const aje = JSON.parse(gl.out.join('\n')) as { totalDebitCents: number; totalCreditCents: number };
      assert.equal(aje.totalDebitCents, aje.totalCreditCents);
      const roll = capture();
      assert.equal(
        await runCli([
          'rollover', '--dir', dir, '--client-id', 'C1', '--from-year', '2026', '--to-year', '2027', '--json',
        ], roll.io),
        0,
      );
      const archive = capture();
      assert.equal(
        await runCli([
          'export-client-archive', '--dir', dir, '--client-id', 'C1',
          '--out', join(dir, 'archive.json'), '--exported-at', '2026-12-26T00:00:00Z', '--json',
        ], archive.io),
        0,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
