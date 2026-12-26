/** Load a local CHANGELOG.md. Zero network calls. Never throws. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MAX_CHANGELOG_BYTES = 1_048_576;
const MAX_ROOT_WALK = 6;

function readChangelogFile(changelogAbs: string): string | null {
  try {
    const stat = statSync(changelogAbs);
    if (!stat.isFile() || stat.size > MAX_CHANGELOG_BYTES) return null;
    return readFileSync(changelogAbs, 'utf8');
  } catch {
    return null;
  }
}

function findPackageRoot(scriptPath: string | undefined): string | null {
  if (scriptPath === undefined || scriptPath.trim() === '') return null;
  let dir = dirname(resolve(scriptPath));
  for (let i = 0; i < MAX_ROOT_WALK; i += 1) {
    if (existsSync(join(dir, 'package.json'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

/** Read CHANGELOG.md from the package root, then the working directory. */
export function readLocalChangelogMarkdown(scriptPath: string | undefined, cwd: string): string | null {
  const roots: string[] = [];
  const packageRoot = findPackageRoot(scriptPath);
  if (packageRoot !== null) roots.push(packageRoot);
  if (cwd.trim() !== '') roots.push(resolve(cwd));
  for (const root of roots) {
    const text = readChangelogFile(join(root, 'CHANGELOG.md'));
    if (text !== null) return text;
  }
  return null;
}
