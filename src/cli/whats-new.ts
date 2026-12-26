/** CLI handler for whats-new. Local files only. */
import { computeChangelogDelta, changelogDeltaHasNotes } from '../changelog/delta.ts';
import { formatChangelogDelta } from '../changelog/format.ts';
import { readLocalChangelogMarkdown } from '../changelog/load.ts';
import {
  markVersionSeen,
  readLastSeenVersion,
  resolveWhatsNewStatePath,
  shouldShowWhatsNew,
} from '../changelog/whats-new.ts';
import { PACKAGE_VERSION } from '../version.ts';
import type { CliIo } from './parse.ts';

/** Optional What's New overrides for tests and local state paths. */
export interface WhatsNewIo extends CliIo {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly homedir?: string;
  readonly changelogMarkdown?: string;
  readonly statePath?: string;
  readonly cwd?: string;
  readonly scriptPath?: string;
}

function statePathOf(io: WhatsNewIo): string {
  if (io.statePath !== undefined && io.statePath.trim() !== '') return io.statePath;
  return resolveWhatsNewStatePath(io.env ?? process.env, io.homedir);
}

function loadMarkdown(io: WhatsNewIo): string {
  return io.changelogMarkdown ?? readLocalChangelogMarkdown(io.scriptPath, io.cwd ?? process.cwd()) ?? '';
}

function fromVersion(all: boolean, statePath: string): string {
  if (all) return '0.0.0';
  return readLastSeenVersion(statePath) ?? '0.0.0';
}

/** sst whats-new [--all] [--peek] [--json] */
export function cmdWhatsNew(flags: ReadonlyMap<string, string | true>, io: WhatsNewIo): number {
  const all = flags.get('all') === true;
  const peek = flags.get('peek') === true;
  const statePath = statePathOf(io);
  const show = all || shouldShowWhatsNew(statePath, PACKAGE_VERSION);
  const delta = computeChangelogDelta(loadMarkdown(io), fromVersion(all, statePath), PACKAGE_VERSION);
  if (flags.get('json') === true) {
    io.stdout(JSON.stringify({ show, version: PACKAGE_VERSION, delta }, null, 2));
  } else if (!show) {
    io.stdout('No unseen release notes.');
  } else if (!changelogDeltaHasNotes(delta) && !all) {
    io.stdout(`What's New (v${PACKAGE_VERSION})\n\nNo documented changes in this range.`);
  } else {
    io.stdout(formatChangelogDelta(delta, 'text').trimEnd());
  }
  if (show && !peek) markVersionSeen(statePath, PACKAGE_VERSION);
  return 0;
}
