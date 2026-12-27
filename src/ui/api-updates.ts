/** Local What's New and manual check-update payloads for the UI. */
import { computeChangelogDelta } from '../changelog/delta.ts';
import { formatChangelogDelta } from '../changelog/format.ts';
import { readLocalChangelogMarkdown } from '../changelog/load.ts';
import { checkForUpdate } from '../updates/check-update.ts';
import { PACKAGE_NAME, PACKAGE_VERSION } from '../version.ts';

function localMarkdown(): string {
  return readLocalChangelogMarkdown(undefined, process.cwd()) ?? '';
}

/** Local changelog delta from 0.0.0 through the current package version. */
export function whatsNewPayload(): unknown {
  const delta = computeChangelogDelta(localMarkdown(), '0.0.0', PACKAGE_VERSION);
  return {
    version: PACKAGE_VERSION,
    delta,
    text: formatChangelogDelta(delta, 'text'),
  };
}

/** Manual npm check plus the local changelog delta. Never installs. */
export async function checkUpdatePayload(): Promise<unknown> {
  const result = await checkForUpdate({ packageName: PACKAGE_NAME, currentVersion: PACKAGE_VERSION });
  const toVersion = result.latestVersion ?? PACKAGE_VERSION;
  const delta = computeChangelogDelta(localMarkdown(), PACKAGE_VERSION, toVersion);
  return { ...result, changelogDelta: delta, text: formatChangelogDelta(delta, 'text') };
}
