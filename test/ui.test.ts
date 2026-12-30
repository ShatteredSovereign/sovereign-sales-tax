import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { closeActiveUiServer } from '../src/cli/ui.ts';
import { runCli } from '../src/cli/main.ts';
import { escapeHtml } from '../src/ui/brand.ts';
import { parseRecords } from '../src/ui/csv.ts';
import { headerString, isValidCsrfToken } from '../src/ui/guard.ts';
import { assertLoopbackHost, assertUiPort, isAllowedHostHeader, isAllowedOriginHeader } from '../src/ui/loopback.ts';
import { openDefaultBrowser } from '../src/ui/open-browser.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';
import { resolveUiStoreDir } from '../src/ui/workspace.ts';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out, err,
    io: { stdout: (t: string) => { out.push(t); }, stderr: (t: string) => { err.push(t); } },
  };
}

async function withUi(dir: string, fn: (url: string, csrf: string) => Promise<void>): Promise<void> {
  const server = await startSalesTaxUiServer({ dir, host: 'localhost', port: 0 });
  try {
    await fn(server.url, server.csrfToken);
  } finally {
    await server.close();
  }
}

async function get(url: string, path: string): Promise<Response> {
  return await fetch(new URL(path, url), { headers: { host: new URL(url).host } });
}

function rawRequest(
  url: string,
  path: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(path, url);
    const req = request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname + target.search,
      method: 'GET',
      headers,
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => { chunks.push(chunk); });
      res.on('end', () => { resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end();
  });
}

describe('sst ui loopback server', () => {
  it('rejects non-loopback hosts and unknown CLI flags', async () => {
    assert.throws(() => assertLoopbackHost('0.0.0.0'));
    const badHost = capture();
    assert.equal(await runCli(['ui', '--host', '0.0.0.0', '--port', '0'], badHost.io), 2);
    const unknown = capture();
    assert.equal(await runCli(['ui', '--nope'], unknown.io), 2);
    assert.match(unknown.err.join('\n'), /Unknown flag/);
    const missing = capture();
    assert.equal(await runCli(['ui', '--port'], missing.io), 2);
  });

  it('serves HTML/API, prefills profile, and escapes XSS', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-'));
    try {
      writeFileSync(join(dir, 'entity-profile.json'), JSON.stringify({
        schemaVersion: 'sovereign.entity-profile.v1',
        companyId: 'ACME',
        legalName: '<script>alert(1)</script>',
        entityType: 'llc',
        ein: '123456789',
        address: '',
        state: 'LA',
        fiscalYearStart: '01-01',
        accountingBasis: 'cash',
        stateTaxIds: { LA: 'ACCT' },
        payrollAccountIds: {},
      }));
      await withUi(dir, async (url, csrf) => {
        const home = await get(url, '/');
        const html = await home.text();
        assert.equal(home.status, 200);
        assert.match(html, /Company &amp; Nexus|Company & Nexus/);
        assert.match(html, /rel="icon"/);
        assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
        const profile = await (await get(url, '/api/profile')).json() as { profile: { legalName: string; ein: string; einMasked: string } };
        assert.equal(profile.profile.legalName, '<script>alert(1)</script>');
        assert.equal(profile.profile.ein.includes('12345'), false);
        assert.equal(escapeHtml('<x>'), '&lt;x&gt;');
        const nexus = await (await get(url, '/api/nexus')).json() as { states: unknown[]; parishes: unknown[] };
        assert.equal(nexus.states.length >= 50, true);
        assert.equal(nexus.parishes.length, 64);
        const post = await fetch(new URL('/api/certs', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            customerId: 'CUST', certificateNumber: 'RS-1', issuingState: 'LA',
            reasonCode: 'RESALE', issueDate: '2026-01-01', expirationDate: '2026-12-31', purchasePurpose: 'resale', signed: true,
          }),
        });
        assert.equal(post.status, 200);
        const added = await post.json() as { certificate: { type?: string; purchasePurpose?: string } };
        assert.equal(added.certificate.type, 'resale');
        assert.equal(added.certificate.purchasePurpose, 'resale');
        const verify = await fetch(new URL('/api/certs/verify', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            certificateId: 'RS-1', issuingState: 'LA', purchasePurpose: 'resale', transactionDate: '2026-06-15',
          }),
        });
        const decision = await verify.json() as { allowed: boolean };
        assert.equal(decision.allowed, true);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks CSRF/Origin failures and prepares a balanced GL return', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-ret-'));
    try {
      await withUi(dir, async (url, csrf) => {
        const noCsrf = await fetch(new URL('/api/profile', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: new URL(url).origin },
          body: JSON.stringify({ companyId: 'X', legalName: 'X' }),
        });
        assert.equal(noCsrf.status, 403);
        const badOrigin = await fetch(new URL('/api/profile', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: 'http://evil.example' },
          body: JSON.stringify({ companyId: 'X', legalName: 'X' }),
        });
        assert.equal(badOrigin.status, 403);
        const prep = await fetch(new URL('/api/returns/prep', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            year: 2026, period: 1, frequency: 'monthly', state: 'LA',
            salesText: JSON.stringify([{ saleId: 'S1', date: '2026-01-10', destinationState: 'LA', parish: 'calcasieu', domicile: '1008', amountCents: 100000 }]),
            purchasesText: 'purchaseId,date,destinationState,parish,domicile,amountCents,taxPaidCents\nP1,2026-01-12,LA,orleans,3600,20000,0\n',
          }),
        });
        const payload = await prep.json() as {
          gl: { totalDebitCents: number; totalCreditCents: number; lines: { account: string }[] };
          csv: string;
          r1029: { taxableSalesCents: number; parishSchedule: { parish: string; domicileCode: string }[] };
        };
        assert.equal(prep.status, 200);
        assert.equal(payload.gl.totalDebitCents, payload.gl.totalCreditCents);
        assert.equal(payload.csv.includes('netDueCents'), true);
        assert.equal(payload.r1029.parishSchedule[0]?.parish, 'calcasieu');
        assert.equal(payload.r1029.parishSchedule[0]?.domicileCode, '1008');
        const prepAgain = await fetch(new URL('/api/returns/prep', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            year: 2026, period: 1, frequency: 'monthly', state: 'LA',
            salesText: JSON.stringify([{ saleId: 'S1', date: '2026-01-10', destinationState: 'LA', parish: 'calcasieu', domicile: '1008', amountCents: 100000 }]),
            purchasesText: 'purchaseId,date,destinationState,parish,domicile,amountCents,taxPaidCents\nP1,2026-01-12,LA,orleans,3600,20000,0\n',
          }),
        });
        const again = await prepAgain.json() as { r1029: { taxableSalesCents: number } };
        assert.equal(again.r1029.taxableSalesCents, payload.r1029.taxableSalesCents);
        const updates = await (await get(url, '/api/updates')).json() as { version: string; text: string };
        assert.equal(updates.version.length > 0, true);
        const css = await get(url, '/app.css');
        const js = await get(url, '/app.js');
        assert.equal(css.status, 200);
        assert.equal(js.status, 200);
        assert.match(await css.text(), /table-wrap/);
        assert.doesNotMatch(await js.text(), /cdn\./);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('treats --open as non-fatal and keeps a detached server alive after stdin EOF', { timeout: 8000 }, async () => {
    const opened = await openDefaultBrowser('http://127.0.0.1:9/', 'linux');
    assert.equal(typeof opened, 'boolean');
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-detach-'));
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, ['src/cli/bin.ts', 'ui', '--dir', dir, '--port', '0'], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      const url = await new Promise<string>((resolve, reject) => {
        child.stdout.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          const match = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(text);
          if (match) resolve(`http://127.0.0.1:${match[1]}/`);
        });
        child.once('exit', (code) => {
          reject(new Error(`ui exited early: ${String(code)}`));
        });
      });
      const health = await fetch(new URL('/api/health', url));
      assert.equal(health.status, 200);
      assert.equal(child.killed, false);
    } finally {
      child.kill('SIGTERM');
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('covers CLI host/port/open flags and fail-closed bind errors', async () => {
    assert.equal(assertLoopbackHost('localhost'), '127.0.0.1');
    assert.equal(assertUiPort(0), 0);
    assert.throws(() => assertUiPort(-1));
    assert.throws(() => assertUiPort(70_000));
    assert.equal(isAllowedHostHeader(undefined, 4176), false);
    assert.equal(isAllowedOriginHeader('', 4176), true);
    assert.equal(isValidCsrfToken(undefined, 'abc'), false);
    assert.equal(headerString(['x']), undefined);
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-cli-'));
    try {
      const started = capture();
      assert.equal(await runCli(['ui', '--dir', dir, '--host', 'localhost', '--port', '0'], started.io), 0);
      assert.match(started.out.join('\n'), /running at http:\/\/127\.0\.0\.1:\d+\//);
      await closeActiveUiServer();
      const opened = capture();
      assert.equal(await runCli(['ui', '--dir', dir, '--port', '0', '--open'], opened.io), 0);
      await closeActiveUiServer();
      const closed = capture();
      assert.equal(await runCli(['ui', '--dir', dir, '--port', '0', '--open', 'false'], closed.io), 0);
      await closeActiveUiServer();
      const badPort = capture();
      assert.equal(await runCli(['ui', '--dir', dir, '--port', '70000'], badPort.io), 2);
      const holder = await startSalesTaxUiServer({ dir, port: 0 });
      try {
        const busy = capture();
        assert.equal(await runCli(['ui', '--dir', dir, '--port', String(holder.port)], busy.io), 1);
      } finally {
        await holder.close();
      }
    } finally {
      await closeActiveUiServer();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('saves profiles, lists certs, rejects bad HTTP, and covers intake helpers', async () => {
    assert.deepEqual(parseRecords(''), []);
    assert.equal(parseRecords('{"saleId":"S1"}').length, 1);
    assert.equal(parseRecords('id,note\n1,"a,b"\n')[0]?.['note'], 'a,b');
    assert.throws(() => parseRecords('42'));
    assert.throws(() => parseRecords(',x\n1,2'));
    const openedDarwin = await openDefaultBrowser('http://127.0.0.1:9/', 'darwin');
    const openedWin = await openDefaultBrowser('http://127.0.0.1:9/', 'win32');
    assert.equal(typeof openedDarwin, 'boolean');
    assert.equal(typeof openedWin, 'boolean');
    const parent = mkdtempSync(join(tmpdir(), 'sst-ui-nested-'));
    const nested = join(parent, 'sales-tax');
    mkdirSync(nested);
    try {
      writeFileSync(join(parent, 'entity-profile.json'), JSON.stringify({
        schemaVersion: 'sovereign.entity-profile.v1',
        companyId: 'NEST',
        legalName: 'Nested LLC',
        entityType: 'llc',
        ein: '123456789',
        address: { line1: '1 Main' },
        state: 'LA',
        fiscalYearStart: '01-01',
        accountingBasis: 'accrual',
        stateTaxIds: { LA: 'ACCT', 'LA:orleans': 'ORF' },
        payrollAccountIds: {},
        suiteFlag: true,
      }));
      assert.equal(resolveUiStoreDir(parent), nested);
      await withUi(parent, async (url, csrf) => {
        const profile = await (await get(url, '/api/profile')).json() as { profile: { legalName: string; suiteFlag: boolean } };
        assert.equal(profile.profile.legalName, 'Nested LLC');
        assert.equal(profile.profile.suiteFlag, true);
        const saved = await fetch(new URL('/api/profile', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            companyId: 'NEST', legalName: 'Nested LLC', ein: '*****6789', state: 'LA',
            stateTaxIds: { LA: 'ACCT2' }, accountingBasis: 'cash',
          }),
        });
        assert.equal(saved.status, 200);
        const after = await saved.json() as { profile: { ein: string; stateTaxIds: { LA: string } } };
        assert.equal(after.profile.ein.includes('12345'), false);
        assert.equal(after.profile.stateTaxIds.LA, '****CCT2');
        const disk = JSON.parse(readFileSync(join(parent, 'entity-profile.json'), 'utf8')) as {
          entityType: string; ein: string; tin?: string; accountingBasis: string;
        };
        assert.equal(disk.entityType, 'llc');
        assert.equal(disk.ein, '123456789');
        assert.equal(disk.tin, undefined);
        assert.equal(disk.accountingBasis, 'cash');
        const aliasSave = await fetch(new URL('/api/profile', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            companyId: 'NEST', legalName: 'Nested LLC', entityType: 'smllc', ein: '**-***6789',
            state: 'LA', accountingBasis: 'cash',
          }),
        });
        assert.equal(aliasSave.status, 200);
        const aliasDisk = JSON.parse(readFileSync(join(parent, 'entity-profile.json'), 'utf8')) as { entityType: string };
        assert.equal(aliasDisk.entityType, 'llc');
        const certs = await (await get(url, '/api/certs')).json() as { certificates: unknown[] };
        assert.equal(Array.isArray(certs.certificates), true);
        const missing = await get(url, '/nope');
        assert.equal(missing.status, 404);
        const badHost = await rawRequest(url, '/api/health', { host: 'evil.example' });
        assert.equal(badHost.status, 403);
        const badJson = await fetch(new URL('/api/profile', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: '{',
        });
        assert.equal(badJson.status, 400);
        const arrayBody = await fetch(new URL('/api/profile', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: '[]',
        });
        assert.equal(arrayBody.status, 400);
        const prep = await fetch(new URL('/api/returns/prep', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: JSON.stringify({
            year: '2026', period: '1', frequency: 'quarterly', state: 'LA', timely: true,
            salesText: JSON.stringify([{
              saleId: 'S1', date: '2026-01-10', destinationState: 'LA', parish: 'calcasieu', domicile: '1008',
              amountCents: 100000, isMarketplaceFacilitator: true, isExemptResale: false,
            }]),
          }),
        });
        assert.equal(prep.status, 200);
        const nexus = await (await get(url, '/api/nexus?as-of=2026-03-31')).json() as { asOf: string };
        assert.equal(nexus.asOf, '2026-03-31');
        const updates = await fetch(new URL('/api/check-update', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: '{}',
        });
        assert.equal(updates.status, 200);
        const unknownPost = await fetch(new URL('/api/unknown', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-sovereign-csrf': csrf, origin: new URL(url).origin },
          body: '{}',
        });
        assert.equal(unknownPost.status, 404);
      });
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});
