/** HTTP route dispatch for the local sales-tax UI. */
import { CPA_PRESENTATION_CSS, CPA_PRESENTATION_JS } from './cpa-presentation.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SalesTaxError } from '../core/errors.ts';
import { addCertPayload, listCertsPayload, verifyCertPayload } from './api-certs.ts';
import { nexusPayload } from './api-nexus.ts';
import { parishLocationsPayload, rateLookupPayload } from './api-rates.ts';
import { readProfilePayload, writeProfilePayload } from './api-profile.ts';
import { importUiIntake, listReturnsPayload, listSalesPayload, prepReturnPayload, saveReturnPayload } from './api-returns.ts';
import { activateLicensePayload, checkUpdatePayload, licenseStatusPayload, whatsNewPayload } from './api-updates.ts';
import {
  HTTP_BAD_REQUEST,
  HTTP_NOT_FOUND,
  HTTP_OK,
  readJsonBody,
  requestMethod,
  sendJson,
  sendText,
  type UiRequestBody,
} from './http.ts';
import { renderClientScript, renderStylesheet, renderUiHtml } from './page.ts';

/** Workspace directory and CSRF token for one UI request. */
export interface UiRouteContext {
  readonly dir: string;
  readonly csrfToken: string;
  readonly licensePublicKey: string | null;
}

function pathOf(req: IncomingMessage): string {
  return (req.url ?? '/').split('?')[0] ?? '/';
}

function queryOf(req: IncomingMessage, key: string): string | undefined {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  return url.searchParams.get(key) ?? undefined;
}

async function readBodyOrFail(req: IncomingMessage, res: ServerResponse): Promise<UiRequestBody | null> {
  const body = await readJsonBody(req);
  if (body.ok) return body.data;
  sendJson(res, body.status, { error: body.error });
  return null;
}

function sendCaught(res: ServerResponse, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  const status = err instanceof SalesTaxError ? HTTP_BAD_REQUEST : HTTP_BAD_REQUEST;
  sendJson(res, status, { error: message });
}

async function handlePost(req: IncomingMessage, res: ServerResponse, ctx: UiRouteContext, path: string): Promise<boolean> {
  const body = await readBodyOrFail(req, res);
  if (body === null) return true;
  if (path === '/api/check-update') {
    sendJson(res, HTTP_OK, await checkUpdatePayload());
    return true;
  }
  const writers = new Map<string, () => unknown>([
    ['/api/profile', () => writeProfilePayload(ctx.dir, body)],
    ['/api/certs', () => addCertPayload(ctx.dir, body)],
    ['/api/certs/verify', () => verifyCertPayload(ctx.dir, body)],
    ['/api/returns/prep', () => prepReturnPayload(ctx.dir, body)],
    ['/api/returns/save', () => saveReturnPayload(ctx.dir, body)],
    ['/api/sales/import', () => importUiIntake(ctx.dir, body)],
    ['/api/license/activate', () => activateLicensePayload(ctx.dir, body, ctx.licensePublicKey)],
  ]);
  const writer = writers.get(path);
  if (writer === undefined) return false;
  sendJson(res, HTTP_OK, writer());
  return true;
}

function handleGet(req: IncomingMessage, res: ServerResponse, ctx: UiRouteContext, path: string): boolean {
  const pages = new Map<string, () => void>([
    ['/', () => { sendText(res, HTTP_OK, 'text/html; charset=utf-8', renderUiHtml(ctx.csrfToken)); }],
    ['/app.css', () => { sendText(res, HTTP_OK, 'text/css; charset=utf-8', renderStylesheet() + '\n' + CPA_PRESENTATION_CSS); }],
    ['/app.js', () => { sendText(res, HTTP_OK, 'text/javascript; charset=utf-8', renderClientScript() + '\n;\n' + CPA_PRESENTATION_JS); }],
    ['/api/health', () => { sendJson(res, HTTP_OK, { ok: true }); }],
    ['/api/profile', () => { sendJson(res, HTTP_OK, readProfilePayload(ctx.dir)); }],
    ['/api/nexus', () => { sendJson(res, HTTP_OK, nexusPayload(ctx.dir, queryOf(req, 'as-of') ?? '2026-12-31')); }],
    ['/api/rate', () => { sendJson(res, HTTP_OK, rateLookupPayload(req)); }],
    ['/api/locations', () => { sendJson(res, HTTP_OK, parishLocationsPayload(req)); }],
    ['/api/certs', () => { sendJson(res, HTTP_OK, listCertsPayload(ctx.dir)); }],
    ['/api/sales', () => { sendJson(res, HTTP_OK, listSalesPayload(ctx.dir)); }],
    ['/api/returns', () => { sendJson(res, HTTP_OK, listReturnsPayload(ctx.dir)); }],
    ['/api/updates', () => { sendJson(res, HTTP_OK, whatsNewPayload()); }],
    ['/api/license', () => { sendJson(res, HTTP_OK, licenseStatusPayload(ctx.dir, ctx.licensePublicKey)); }],
  ]);
  const handler = pages.get(path);
  if (handler === undefined) return false;
  handler();
  return true;
}

/** Dispatches one UI request after security checks have passed. */
export async function dispatchUiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: UiRouteContext,
): Promise<void> {
  const path = pathOf(req);
  const method = requestMethod(req);
  try {
    if (method === 'GET' && handleGet(req, res, ctx, path)) return;
    if (method === 'POST' && await handlePost(req, res, ctx, path)) return;
    sendJson(res, HTTP_NOT_FOUND, { error: 'Not found' });
  } catch (err) {
    sendCaught(res, err);
  }
}
