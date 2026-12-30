import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ppmToPercent } from '../src/core/money.ts';
import { renderClientScript } from '../src/ui/client-js.ts';
import { renderUiHtml } from '../src/ui/html.ts';
import { renderStylesheet } from '../src/ui/styles.ts';
import { startSalesTaxUiServer } from '../src/ui/server.ts';
import { resolveRate } from '../src/rates/lookup.ts';

const SALES_CSV = [
  'saleId,date,destinationState,parish,domicile,amount',
  'S1,2026-06-15,LA,calcasieu,1008,100.00',
  'S2,2026-06-20,LA,orleans,3600,50.00',
].join('\n');

async function withUi(dir: string, fn: (url: string, csrf: string) => Promise<void>): Promise<void> {
  const server = await startSalesTaxUiServer({ dir, host: '127.0.0.1', port: 0 });
  try {
    await fn(server.url, server.csrfToken);
  } finally {
    await server.close();
  }
}

function post(url: string, csrf: string, path: string, body: unknown): Promise<Response> {
  return fetch(new URL(path, url), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-sovereign-csrf': csrf,
      origin: new URL(url).origin,
      host: new URL(url).host,
    },
    body: JSON.stringify(body),
  });
}

describe('CPA display formatting and return flow', () => {
  it('formats Calcasieu combined tax as 10.75 percent', () => {
    const rate = resolveRate({ state: 'LA', parish: 'calcasieu', date: '2026-06-15' });
    assert.equal(ppmToPercent(rate.stateRatePpm), '5.00%');
    assert.equal(ppmToPercent(rate.localRatePpm), '5.75%');
    assert.equal(ppmToPercent(rate.combinedRatePpm), '10.75%');
    assert.throws(() => ppmToPercent(1.5), /integer rate/);
    assert.throws(() => ppmToPercent(-1), /integer rate/);
  });

  it('keeps ppm, cents, and JSON jargon out of the browser UI', () => {
    const js = renderClientScript();
    const html = renderUiHtml('token');
    const css = renderStylesheet();
    assert.match(js, /formatRate\(rate\.stateRatePpm\)/);
    assert.match(js, /formatRate\(rate\.combinedRatePpm\)/);
    assert.doesNotMatch(js, /Combined ppm/);
    assert.doesNotMatch(js, /State ppm/);
    assert.doesNotMatch(js, /Sales JSON or CSV/);
    assert.doesNotMatch(js, /Download JSON/);
    assert.match(js, /\/api\/sales\/import/);
    assert.match(js, /\/api\/returns\/save/);
    assert.match(js, /Compute tax and prepare return/);
    assert.match(js, /Louisiana parish return/);
    assert.match(html, /Prepare return/);
    assert.doesNotMatch(html, /No telemetry/);
    assert.match(css, /td\.num/);
    assert.match(css, /data-theme="light"/);
    assert.match(css, /--link:/);
    assert.match(css, /max-width:1024px/);
    assert.match(css, /journal-table/);
    assert.match(css, /file-selector-button/);
    assert.match(js, /Choose a filing location/);
    assert.match(js, /fillPeriodSelect/);
    assert.match(js, /June/);
  });

  it('imports sales, prepares a parish return, and saves the draft', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-flow-'));
    try {
      await withUi(dir, async (url, csrf) => {
        const empty = await post(url, csrf, '/api/sales/import', { salesText: '', purchasesText: '' });
        assert.equal(empty.status, 400);
        const imported = await post(url, csrf, '/api/sales/import', {
          state: 'LA', parish: 'calcasieu', domicile: '1008', salesText: SALES_CSV,
          purchasesText: 'purchaseId,date,destinationState,parish,amount,taxPaid\nP1,2026-06-18,LA,calcasieu,20.00,0\n',
        });
        const counts = await imported.json() as { importedSales: number; skippedSales: number };
        assert.equal(imported.status, 200);
        assert.equal(counts.importedSales, 2);
        const again = await post(url, csrf, '/api/sales/import', {
          state: 'LA', parish: 'calcasieu', domicile: '1008', salesText: SALES_CSV,
        });
        const skipped = await again.json() as { importedSales: number; skippedSales: number };
        assert.equal(skipped.importedSales, 0);
        assert.equal(skipped.skippedSales, 2);
        const listed = await (await fetch(new URL('/api/sales', url), { headers: { host: new URL(url).host } })).json() as {
          salesCount: number; purchasesCount: number; sales: { amountCents: number }[];
        };
        assert.equal(listed.salesCount, 2);
        assert.equal(listed.sales[0]?.amountCents, 10_000);
        assert.equal(listed.purchasesCount, 1);

        const missing = await post(url, csrf, '/api/returns/prep', {
          year: 2026, period: 1, frequency: 'monthly', state: 'LA',
        });
        assert.equal(missing.status, 400);

        const prep = await post(url, csrf, '/api/returns/prep', {
          year: 2026, period: 6, frequency: 'monthly', state: 'LA',
        });
        const worksheet = await prep.json() as {
          r1029: { taxableSalesCents: number; localTaxCents: number; parishSchedule: { parish: string }[] };
          parishEfile: { form: string; localNetDueCents: number };
        };
        assert.equal(prep.status, 200);
        assert.equal(worksheet.r1029.taxableSalesCents, 15_000);
        assert.equal(worksheet.parishEfile.form, 'LA-PARISH-EFILE');
        assert.equal(worksheet.r1029.parishSchedule.some((row) => row.parish === 'calcasieu'), true);
        assert.equal(worksheet.r1029.localTaxCents > 0, true);

        const saved = await post(url, csrf, '/api/returns/save', {
          year: 2026, period: 6, frequency: 'monthly', state: 'LA', savedAt: '2026-07-01T00:00:00Z',
        });
        const savedBody = await saved.json() as { saved: { periodKey: string; status: string; immutable: boolean } };
        assert.equal(saved.status, 200);
        assert.equal(savedBody.saved.periodKey, '2026-06');
        assert.equal(savedBody.saved.status, 'draft');
        assert.equal(savedBody.saved.immutable, false);

        const listedReturns = await (await fetch(new URL('/api/returns', url), {
          headers: { host: new URL(url).host },
        })).json() as { savedReturns: { periodKey: string; localNetDueCents: number }[] };
        assert.equal(listedReturns.savedReturns[0]?.periodKey, '2026-06');
        assert.equal(listedReturns.savedReturns[0]?.localNetDueCents, worksheet.parishEfile.localNetDueCents);

        const disk = JSON.parse(readFileSync(join(dir, 'COMPANY.json'), 'utf8')) as {
          returns: { '2026-06': { status: string } }; sales: unknown[];
        };
        assert.equal(disk.sales.length, 2);
        assert.equal(disk.returns['2026-06']?.status, 'draft');
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses to overwrite a filed period and rejects malformed sales files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sst-ui-lock-'));
    try {
      await withUi(dir, async (url, csrf) => {
        const bad = await post(url, csrf, '/api/sales/import', { salesText: 'not-a-sales-file' });
        assert.equal(bad.status, 400);
        const missingLocation = await post(url, csrf, '/api/sales/import', {
          state: 'LA', parish: 'calcasieu',
          salesText: 'saleId,date,destinationState,parish,amount\nS1,2026-06-15,LA,calcasieu,100.00\n',
        });
        assert.equal(missingLocation.status, 400);
        await post(url, csrf, '/api/sales/import', { state: 'LA', parish: 'calcasieu', domicile: '1008', salesText: SALES_CSV });
        await post(url, csrf, '/api/returns/save', {
          year: 2026, period: 6, frequency: 'monthly', state: 'LA', savedAt: '2026-07-01T00:00:00Z',
        });
        const file = join(dir, 'COMPANY.json');
        const store = JSON.parse(readFileSync(file, 'utf8')) as {
          returns: Record<string, { immutable: boolean; status: string }>;
        };
        store.returns['2026-06'] = { ...store.returns['2026-06'], immutable: true, status: 'filed' };
        writeFileSync(file, JSON.stringify(store));
        const locked = await post(url, csrf, '/api/returns/prep', {
          year: 2026, period: 6, frequency: 'monthly', state: 'LA',
        });
        assert.equal(locked.status, 400);
        const saveLocked = await post(url, csrf, '/api/returns/save', {
          year: 2026, period: 6, frequency: 'monthly', state: 'LA',
        });
        assert.equal(saveLocked.status, 400);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
