/**
 * CLI dispatcher. Unknown commands and flags exit 2.
 * check-update is manual and prints a local changelog delta when an update exists.
 */
import { computeChangelogDelta } from '../changelog/delta.ts';
import { compareSemver } from '../changelog/parse.ts';
import { formatChangelogDelta } from '../changelog/format.ts';
import { readLocalChangelogMarkdown } from '../changelog/load.ts';
import { SalesTaxError } from '../core/errors.ts';
import { PACKAGE_NAME, PACKAGE_VERSION, packageBanner } from '../version.ts';
import { checkForUpdate, type CheckUpdateResult } from '../updates/check-update.ts';
import { helpText } from './help.ts';
import { assertKnownFlags, CliUsageError, parseArgv, type CliIo } from './parse.ts';
import { commandHandler } from './registry.ts';

function localDelta(toVersion: string) {
  const markdown = readLocalChangelogMarkdown(undefined, process.cwd()) ?? '';
  // A release bump can land before npm publishes it, so the registry may still report an older version.
  // Never compute the delta backwards: keep the upper bound at least at the installed version.
  const upper = compareSemver(toVersion, PACKAGE_VERSION) < 0 ? PACKAGE_VERSION : toVersion;
  return computeChangelogDelta(markdown, PACKAGE_VERSION, upper);
}

function statusLine(result: CheckUpdateResult): string {
  if (result.status === 'unpublished') return 'No published version was found on npm.';
  if (result.updateAvailable) return `Update available: ${result.latestVersion ?? ''}`;
  return `${packageBanner()} is up to date.`;
}

function printCheckUpdate(result: CheckUpdateResult, json: boolean, io: CliIo): void {
  const delta = localDelta(result.latestVersion ?? PACKAGE_VERSION);
  if (json) {
    io.stdout(JSON.stringify({ ...result, changelogDelta: delta }, null, 2));
    return;
  }
  if (result.status === 'error') io.stderr(`Could not check for updates: ${result.error ?? 'unknown error'}`);
  else io.stdout(statusLine(result));
  if (result.updateAvailable || delta.releases.some((row) => row.version === 'unreleased')) {
    io.stdout(formatChangelogDelta(delta, 'text').trimEnd());
  }
}

async function cmdCheckUpdate(flags: ReadonlyMap<string, string | true>, io: CliIo): Promise<number> {
  const result = await checkForUpdate({ packageName: PACKAGE_NAME, currentVersion: PACKAGE_VERSION });
  printCheckUpdate(result, flags.get('json') === true, io);
  return result.status === 'error' ? 2 : 0;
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

async function runParsed(argv: readonly string[], io: CliIo): Promise<number> {
  const parsed = parseArgv(argv);
  assertKnownFlags(parsed.flags);
  if (wantsVersion(parsed.command, parsed.flags)) {
    io.stdout(packageBanner());
    return 0;
  }
  if (wantsHelp(parsed.command, parsed.flags)) {
    io.stdout(helpText());
    return 0;
  }
  const handler = commandHandler(parsed.command ?? '', cmdCheckUpdate);
  if (!handler) throw new CliUsageError(`Unknown command: ${parsed.command ?? ''}`);
  return await handler(parsed.flags, io, parsed.positionals);
}

/** Runs the CLI and returns an exit code. */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  try {
    return await runParsed(argv, io);
  } catch (err) {
    return exitForError(err, io);
  }
}
