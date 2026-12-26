import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { evaluateExemption } from '../src/certificates/evaluate.ts';
import { runCli } from '../src/cli/main.ts';
import { assertKnownFlags, parseArgv } from '../src/cli/parse.ts';
import { resolveContainedPath } from '../src/store/atomic.ts';
import { initClientStore } from '../src/store/vault.ts';
import { markVersionSeen } from '../src/changelog/whats-new.ts';

function capture() {
  const err: string[] = [];
  return { err, io: { stdout: () => undefined, stderr: (t: string) => { err.push(t); } } };
}

describe('red-team fail-closed paths', () => {
  it('rejects traversal, symlink stores, ReDoS-shaped flags, and vault whats-new paths', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-rt-'));
    try {
      assert.throws(() => resolveContainedPath(dir, '../escape.json'));
      assert.throws(() => resolveContainedPath(dir, '/abs.json'));
      if (process.platform !== 'win32') {
        const real = join(dir, 'real');
        const link = join(dir, 'link');
        mkdirSync(real);
        symlinkSync(real, link);
        assert.throws(() => initClientStore(link, { clientId: 'C1', clientName: 'C1', taxYear: 2026 }));
      }
      const started = Date.now();
      assert.throws(() => assertKnownFlags(parseArgv(['rate', `--${'a'.repeat(200)}`]).flags));
      assert.ok(Date.now() - started < 1000);
      const unknown = capture();
      assert.equal(await runCli(['rate', '--state', 'TX', '--timely', 'maybe'], unknown.io), 2);
      assert.equal(evaluateExemption({
        certificates: [{
          certificateId: 'C1', customerId: 'CUST', certificateNumber: 'RS-1', issuingState: 'LA',
          reasonCode: 'RESALE', type: 'resale', issueDate: '2026-01-01', expirationDate: null,
          status: 'active', signed: true,
        }],
        certificateId: 'C1', issuingState: 'LA', transactionDate: '2026-06-15',
      }).allowed, false);
      assert.equal(markVersionSeen(join(dir, '.sovereign-vault', 'wn.json'), '0.1.1'), false);
      writeFileSync(join(dir, 'ok.json'), '{}\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
