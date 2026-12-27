/** sst ui — loopback local web UI. */
import { SalesTaxError } from '../core/errors.ts';
import { resolveLicensePublicKey } from '../support/license-public-key.ts';
import { startSalesTaxUiServer, type SalesTaxUiServer } from '../ui/server.ts';
import { openDefaultBrowser } from '../ui/open-browser.ts';
import { DEFAULT_UI_HOST, DEFAULT_UI_PORT } from '../ui/loopback.ts';
import { CliUsageError, optionalFlag, parseIntFlag, type CliIo } from './parse.ts';

let activeUi: SalesTaxUiServer | undefined;

/** Closes the in-process sst ui server started by cmdUi. Tests use this to drain the event loop. */
export async function closeActiveUiServer(): Promise<void> {
  const current = activeUi;
  activeUi = undefined;
  if (current !== undefined) await current.close();
}

function uiDir(flags: ReadonlyMap<string, string | true>): string {
  return optionalFlag(flags, 'dir') ?? process.cwd();
}

function uiPort(flags: ReadonlyMap<string, string | true>): number {
  const raw = optionalFlag(flags, 'port');
  return raw === undefined ? DEFAULT_UI_PORT : parseIntFlag(raw, '--port');
}

function wantsOpen(flags: ReadonlyMap<string, string | true>): boolean {
  const raw = flags.get('open');
  return raw === true || raw === 'true';
}

/** Starts sst ui and returns 0 after listen. The HTTP server keeps the process alive. */
export async function cmdUi(flags: ReadonlyMap<string, string | true>, io: CliIo): Promise<number> {
  try {
    await closeActiveUiServer();
    const server = await startSalesTaxUiServer({
      dir: uiDir(flags),
      host: optionalFlag(flags, 'host') ?? DEFAULT_UI_HOST,
      port: uiPort(flags),
      licensePublicKey: resolveLicensePublicKey(
        optionalFlag(flags, 'public-key-file'),
        process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'],
      ),
    });
    activeUi = server;
    io.stdout(`Sovereign Sales Tax UI running at ${server.url}`);
    if (wantsOpen(flags)) await openDefaultBrowser(server.url);
    return 0;
  } catch (err) {
    if (err instanceof SalesTaxError && err.code === 'USAGE') throw new CliUsageError(err.message);
    throw err;
  }
}
