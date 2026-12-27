/** HTTP response helpers and bounded JSON body reader. */
import type { IncomingMessage, ServerResponse } from 'node:http';

export const HTTP_OK = 200;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_FORBIDDEN = 403;
export const HTTP_NOT_FOUND = 404;
export const HTTP_TOO_LARGE = 413;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

export const UI_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

/** Uppercases an HTTP method; missing values become GET. */
export function requestMethod(req: { readonly method?: string | undefined }): string {
  const method = req.method;
  return typeof method === 'string' && method.trim() !== '' ? method.trim().toUpperCase() : 'GET';
}

/** Sends a JSON payload with security headers. */
export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { ...UI_SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(payload)}\n`);
}

/** Sends text (HTML/CSS/JS) with security headers. */
export function sendText(res: ServerResponse, status: number, contentType: string, body: string): void {
  res.writeHead(status, { ...UI_SECURITY_HEADERS, 'Content-Type': contentType });
  res.end(body);
}

/** JSON object body accepted by local UI POST handlers. */
export interface UiRequestBody {
  readonly [field: string]: unknown;
}

/** Result of reading a bounded JSON request body. */
export type UiBodyResult =
  | { readonly ok: true; readonly data: UiRequestBody }
  | { readonly ok: false; readonly status: number; readonly error: string };

interface BodyState {
  readonly chunks: Buffer[];
  total: number;
  settled: boolean;
}

function parseObject(raw: string): UiRequestBody | null {
  if (raw.trim() === '') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as UiRequestBody;
  } catch (err) {
    if (err instanceof SyntaxError) return null;
    throw err;
  }
}

function finishBody(state: BodyState, resolve: (result: UiBodyResult) => void, result: UiBodyResult): void {
  if (state.settled) return;
  state.settled = true;
  resolve(result);
}

function takeChunk(state: BodyState, chunk: Buffer, finish: (result: UiBodyResult) => void): void {
  state.total += chunk.byteLength;
  if (state.total > MAX_BODY_BYTES) finish({ ok: false, status: HTTP_TOO_LARGE, error: 'Request body exceeds size cap' });
  else if (!state.settled) state.chunks.push(chunk);
}

function parsedBody(chunks: readonly Buffer[]): UiBodyResult {
  const parsed = parseObject(Buffer.concat(chunks).toString('utf8'));
  if (parsed === null) return { ok: false, status: HTTP_BAD_REQUEST, error: 'Malformed JSON body' };
  return { ok: true, data: parsed };
}

/** Reads a bounded JSON object body. */
export function readJsonBody(req: IncomingMessage): Promise<UiBodyResult> {
  return new Promise((resolve) => {
    const state: BodyState = { chunks: [], total: 0, settled: false };
    const finish = (result: UiBodyResult): void => {
      finishBody(state, resolve, result);
    };
    req.on('data', (chunk: Buffer) => {
      takeChunk(state, chunk, finish);
    });
    req.on('end', () => {
      finish(parsedBody(state.chunks));
    });
    req.on('error', () => {
      finish({ ok: false, status: HTTP_BAD_REQUEST, error: 'Request stream error' });
    });
  });
}
