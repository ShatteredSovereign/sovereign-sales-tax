/** CLI dispatcher. Unknown commands and flags exit 2. */
import { SalesTaxError } from '../core/errors.ts';
import { PACKAGE_NAME, PACKAGE_VERSION } from '../version.ts';
import { checkForUpdate } from './check-update.ts';
import { cmdCalc, cmdInit, cmdRate } from './commands-core.ts';
import {
  cmdCertAdd,
  cmdExportArchive,
  cmdExportGl,
  cmdNexus,
  cmdReturnPrep,
  cmdRollover,
} from './commands-file.ts';
import { helpText } from './help.ts';
import type { CliIo } from './io.ts';
import { assertKnownFlags, CliUsageError, parseArgv } from './parse.ts';

async function cmdCheckUpdate(flags: ReadonlyMap<string, string | true>, io: CliIo): Promise<number> {
  const result = await checkForUpdate({ packageName: PACKAGE_NAME, currentVersion: PACKAGE_VERSION });
  if (flags.get('json') === true) io.stdout(JSON.stringify(result, null, 2));
  else if (result.status === 'error') io.stderr(`Could not check for updates: ${result.error ?? 'unknown error'}`);
  else if (result.status === 'unpublished') io.stdout('No published version was found on npm.');
  else if (result.updateAvailable) io.stdout(`Update available: ${result.latestVersion ?? ''}`);
  else io.stdout(`${PACKAGE_NAME} ${PACKAGE_VERSION} is up to date.`);
  return result.status === 'error' ? 2 : 0;
}

type CommandHandler = (flags: ReadonlyMap<string, string | true>, io: CliIo) => number | Promise<number>;

const COMMANDS: ReadonlyMap<string, CommandHandler> = new Map<string, CommandHandler>([
  ['init', cmdInit],
  ['rate', cmdRate],
  ['calc', cmdCalc],
  ['nexus', cmdNexus],
  ['cert-add', cmdCertAdd],
  ['return-prep', cmdReturnPrep],
  ['export-gl', cmdExportGl],
  ['rollover', cmdRollover],
  ['export-client-archive', cmdExportArchive],
  ['check-update', cmdCheckUpdate],
]);

function dispatch(command: string, flags: ReadonlyMap<string, string | true>, io: CliIo): number | Promise<number> {
  const handler = COMMANDS.get(command);
  if (!handler) throw new CliUsageError(`Unknown command: ${command}`);
  return handler(flags, io);
}

function wantsVersion(command: string | undefined, flags: ReadonlyMap<string, string | true>): boolean {
  return flags.get('version') === true || command === 'version';
}

function wantsHelp(command: string | undefined, flags: ReadonlyMap<string, string | true>): boolean {
  return flags.get('help') === true || command === undefined || command === 'help';
}

function exitForError(err: unknown, io: CliIo): number {
  if (err instanceof CliUsageError) {
    io.stderr(err.message);
    return 2;
  }
  if (err instanceof SalesTaxError) {
    io.stderr(`${err.code}: ${err.message}`);
    return err.code === 'USAGE' ? 2 : 1;
  }
  io.stderr(err instanceof Error ? err.message : String(err));
  return 1;
}

/** Runs the CLI and returns an exit code. */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  try {
    const parsed = parseArgv(argv);
    assertKnownFlags(parsed.flags);
    if (wantsVersion(parsed.command, parsed.flags)) {
      io.stdout(`${PACKAGE_NAME} ${PACKAGE_VERSION}`);
      return 0;
    }
    if (wantsHelp(parsed.command, parsed.flags)) {
      io.stdout(helpText());
      return 0;
    }
    return await dispatch(parsed.command ?? '', parsed.flags, io);
  } catch (err) {
    return exitForError(err, io);
  }
}
