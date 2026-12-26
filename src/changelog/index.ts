/** Local changelog delta and What's New helpers. Zero phone-home. */
export { computeChangelogDelta, changelogDeltaHasNotes } from './delta.ts';
export type { ChangelogDelta } from './delta.ts';
export { formatChangelogDelta } from './format.ts';
export { readLocalChangelogMarkdown } from './load.ts';
export { compareSemver, normalizeVersion, parseChangelogMarkdown } from './parse.ts';
export type { ChangelogRelease } from './parse.ts';
export {
  markVersionSeen,
  readLastSeenVersion,
  resolveWhatsNewStatePath,
  shouldShowWhatsNew,
} from './whats-new.ts';
