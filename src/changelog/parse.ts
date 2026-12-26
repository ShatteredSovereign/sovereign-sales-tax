/** Keep a Changelog parser. Malformed input yields an empty list and never throws. */

export type ChangelogGroup = 'features' | 'bugFixes' | 'taxLawUpdates' | 'changed';

/** One Keep a Changelog release section. */
export interface ChangelogRelease {
  readonly version: string;
  readonly date: string | null;
  readonly features: readonly string[];
  readonly bugFixes: readonly string[];
  readonly taxLawUpdates: readonly string[];
  readonly changed: readonly string[];
}

interface MutableRelease {
  version: string;
  date: string | null;
  features: string[];
  bugFixes: string[];
  taxLawUpdates: string[];
  changed: string[];
}

const VERSION_HEADER = /^##\s+\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?(?:\s+-\s+(\d{4}-\d{2}-\d{2}))?\s*$/;
const UNRELEASED_HEADER = /^##\s+\[?unreleased\]?\s*$/i;
const SECTION_HEADER = /^###\s+(.+?)\s*$/;
const BULLET = /^\s*[-*+]\s+(.+?)\s*$/;
const SEMVER_CORE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

const SECTION_GROUPS: Readonly<Record<string, ChangelogGroup>> = {
  added: 'features',
  features: 'features',
  'new features': 'features',
  'new feature': 'features',
  fixed: 'bugFixes',
  'bug fixes': 'bugFixes',
  'bug fix': 'bugFixes',
  'tax-law updates': 'taxLawUpdates',
  'tax law updates': 'taxLawUpdates',
  'statutory updates': 'taxLawUpdates',
  changed: 'changed',
  breaking: 'changed',
};

/** Normalize a version or tag. Returns null when missing or not semver-shaped. */
export function normalizeVersion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  return SEMVER_CORE.exec(raw.trim())?.[1] ?? null;
}

function emptyMutable(version: string, date: string | null): MutableRelease {
  return { version, date, features: [], bugFixes: [], taxLawUpdates: [], changed: [] };
}

function parseVersionHeader(line: string): MutableRelease | null {
  if (UNRELEASED_HEADER.test(line)) return emptyMutable('unreleased', null);
  const match = VERSION_HEADER.exec(line);
  if (match?.[1] === undefined) return null;
  return emptyMutable(match[1], match[2] ?? null);
}

function sectionGroup(title: string): ChangelogGroup {
  return SECTION_GROUPS[title.trim().toLowerCase().replace(/[:#]+$/g, '').trim()] ?? 'changed';
}

function appendBullet(current: MutableRelease, group: ChangelogGroup | null, line: string): void {
  const item = BULLET.exec(line)?.[1]?.trim();
  if (item === undefined || item === '') return;
  current[group ?? 'changed'].push(item);
}

function freezeRelease(entry: MutableRelease): ChangelogRelease {
  return {
    version: entry.version,
    date: entry.date,
    features: entry.features,
    bugFixes: entry.bugFixes,
    taxLawUpdates: entry.taxLawUpdates,
    changed: entry.changed,
  };
}

interface ParseState {
  readonly releases: MutableRelease[];
  current: MutableRelease | null;
  group: ChangelogGroup | null;
}

function consumeLine(state: ParseState, rawLine: string): void {
  const line = rawLine.replace(/\s+$/, '');
  const next = parseVersionHeader(line);
  if (next !== null) {
    if (state.current !== null) state.releases.push(state.current);
    state.current = next;
    state.group = null;
    return;
  }
  if (state.current === null) return;
  if (SECTION_HEADER.test(line)) {
    state.group = sectionGroup(SECTION_HEADER.exec(line)?.[1] ?? '');
    return;
  }
  appendBullet(state.current, state.group, line);
}

/** Parse Keep a Changelog markdown. Unreleased sections use version `unreleased`. */
export function parseChangelogMarkdown(markdown: unknown): ChangelogRelease[] {
  if (typeof markdown !== 'string' || markdown.trim() === '') return [];
  const state: ParseState = { releases: [], current: null, group: null };
  for (const rawLine of markdown.split(/\r?\n/)) consumeLine(state, rawLine);
  if (state.current !== null) state.releases.push(state.current);
  return state.releases.map(freezeRelease);
}

/** Compare two normalized semver cores. */
export function compareSemver(a: string, b: string): number {
  const left = a.split('.').map((part) => Number(part.split('-')[0]));
  const right = b.split('.').map((part) => Number(part.split('-')[0]));
  for (let i = 0; i < 3; i += 1) {
    const delta = (left[i] ?? 0) - (right[i] ?? 0);
    if (delta !== 0) return delta > 0 ? 1 : -1;
  }
  return 0;
}
