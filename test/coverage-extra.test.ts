import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { computeChangelogDelta, formatChangelogDelta, parseChangelogMarkdown } from '../src/changelog/index.ts';
import { readLocalChangelogMarkdown } from '../src/changelog/load.ts';
import {
  markVersionSeen,
  readLastSeenVersion,
  resolveWhatsNewStatePath,
  shouldShowWhatsNew,
} from '../src/changelog/whats-new.ts';
import { runCli } from '../src/cli/main.ts';
import { parseArgv, parseTimelyFlag } from '../src/cli/parse.ts';
import { evaluateNexus } from '../src/nexus/evaluate.ts';
import { resolveDaysLate } from '../src/returns/penalty.ts';
import { resolveRate } from '../src/rates/lookup.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

describe('extra branch coverage for changelog, CLI, and paidDate guards', () => {
  it('covers changelog formatter, loader, and state edge cases', () => {
    const empty = computeChangelogDelta('## [0.1.0] - 2026-12-26\n', '0.0.0', '0.1.0');
    assert.match(formatChangelogDelta(empty, 'markdown'), /No documented changes/);
    assert.match(formatChangelogDelta(null, 'json'), /"features"/);
    assert.match(formatChangelogDelta({ fromVersion: 'x', toVersion: 'y' }, 'text'), /What's New/);
    assert.equal(parseChangelogMarkdown(12).length, 0);
    assert.equal(readLocalChangelogMarkdown(undefined, ''), null);
    assert.equal(readLocalChangelogMarkdown('/no/such/bin.js', '/no/such/cwd'), null);
    const dir = mkdtempSync(join(tmpdir(), 'sst-cov-'));
    try {
      const bad = join(dir, 'bad.json');
      writeFileSync(bad, '{not json');
      assert.equal(readLastSeenVersion(bad), null);
      assert.equal(markVersionSeen(bad, 'nope'), false);
      assert.equal(shouldShowWhatsNew(bad, 'nope'), false);
      assert.equal(resolveWhatsNewStatePath({ XDG_CONFIG_HOME: dir }).includes(dir), true);
      writeFileSync(join(dir, 'CHANGELOG.md'), '## [0.1.1] - 2026-12-26\n### Features\n- Note\n');
      assert.equal(typeof readLocalChangelogMarkdown(undefined, dir), 'string');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('covers CLI whats-new modes, boolean late=false, and paidDate guards', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-cli-cov-'));
    const prev = process.env['SOVEREIGN_WHATS_NEW_STATE'];
    try {
      process.env['SOVEREIGN_WHATS_NEW_STATE'] = join(dir, 'seen.json');
      assert.equal(await runCli(['whats-new', '--all'], capture().io), 0);
      assert.equal(await runCli(['whats-new', '--peek', '--json'], capture().io), 0);
      assert.equal(parseTimelyFlag(parseArgv(['return-prep', '--late=false']).flags), true);
      assert.throws(() => resolveDaysLate({ paidDate: '2026-07-21' }));
      const rows = evaluateNexus(
        [{ date: '2026-06-01', destinationState: 'GA', amountCents: 100, isMarketplaceFacilitator: true }],
        '2026-06-30',
        'calendar-year',
        { includeMarketplace: true },
      );
      assert.equal(rows.find((row) => row.state === 'GA')?.salesCents, 100);
      const override = resolveRate({
        state: 'LA', parish: 'jefferson', domicileCode: '2699', date: '2026-06-15',
        overrides: [{ domicileCode: '2699', localRatePpm: 60_000, effectiveFrom: '2026-01-01' }],
      });
      assert.equal(override.localRatePpm, 60_000);
    } finally {
      if (prev === undefined) delete process.env['SOVEREIGN_WHATS_NEW_STATE'];
      else process.env['SOVEREIGN_WHATS_NEW_STATE'] = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('covers check-update text and json CLI paths', async () => {
    const json = capture();
    const code = await runCli(['check-update', '--json'], json.io);
    assert.ok(code === 0 || code === 2);
    const text = capture();
    const textCode = await runCli(['check-update'], text.io);
    assert.ok(textCode === 0 || textCode === 2);
  });
});
