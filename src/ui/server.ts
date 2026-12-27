/** Loopback-only HTTP server for sst ui. Does not read stdin. */
import { createServer, type Server } from 'node:http';
import { enforceUiSecurity, generateCsrfToken } from './guard.ts';
import { assertLoopbackHost, assertUiPort, DEFAULT_UI_HOST, DEFAULT_UI_PORT } from './loopback.ts';
import { dispatchUiRequest } from './routes.ts';

/** Running local UI server handle. */
export interface SalesTaxUiServer {
  readonly url: string;
  readonly host: string;
  readonly port: number;
  readonly csrfToken: string;
  close(): Promise<void>;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) reject(err);
      else resolve();
    });
    server.closeAllConnections();
  });
}

function boundPort(server: Server, fallback: number): number {
  const addr = server.address();
  return typeof addr === 'object' && addr !== null ? addr.port : fallback;
}

/** Starts the local UI on a loopback host. Never attaches to stdin. */
export async function startSalesTaxUiServer(options: {
  readonly dir: string;
  readonly host?: string;
  readonly port?: number;
  readonly licensePublicKey?: string | null;
}): Promise<SalesTaxUiServer> {
  const host = assertLoopbackHost(options.host ?? DEFAULT_UI_HOST);
  const requested = assertUiPort(options.port ?? DEFAULT_UI_PORT);
  const csrfToken = generateCsrfToken();
  const licensePublicKey = options.licensePublicKey ?? null;
  const server = createServer((req, res) => {
    const port = boundPort(server, requested);
    if (!enforceUiSecurity(req, res, port, csrfToken)) return;
    void dispatchUiRequest(req, res, { dir: options.dir, csrfToken, licensePublicKey });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requested, host, () => {
      resolve();
    });
  });
  const port = boundPort(server, requested);
  return {
    url: `http://${host}:${String(port)}/`,
    host,
    port,
    csrfToken,
    close: () => closeServer(server),
  };
}
