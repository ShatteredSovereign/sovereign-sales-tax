/** Locate, load, and save entity-profile.json in a workspace or its parent. */
import { dirname, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { ensureSafeDir, readJsonOrNull, writeJsonAtomic } from '../store/atomic.ts';
import { parseEntityProfile } from './schema.ts';
import { ENTITY_PROFILE_FILE, type EntityProfile } from './types.ts';

/** Candidate profile paths: workspace dir first, then parent dir. */
export function entityProfileCandidates(dir: string): readonly string[] {
  const abs = resolve(dir);
  return [join(abs, ENTITY_PROFILE_FILE), join(dirname(abs), ENTITY_PROFILE_FILE)];
}

/** Returns the first existing entity-profile.json path, or null. */
export function findEntityProfilePath(dir: string): string | null {
  for (const candidate of entityProfileCandidates(dir)) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Loads a profile from the workspace or parent, or returns null when absent. */
export function loadEntityProfileIfPresent(dir: string): EntityProfile | null {
  const path = findEntityProfilePath(dir);
  if (path === null) return null;
  const raw = readJsonOrNull(path);
  if (raw === null) return null;
  return parseEntityProfile(raw);
}

/** Resolves the write path: existing file, otherwise workspace dir. */
export function entityProfileWritePath(dir: string): string {
  return findEntityProfilePath(dir) ?? join(ensureSafeDir(dir), ENTITY_PROFILE_FILE);
}

/** Writes a profile atomically, preserving unknown fields already on the object. */
export function saveEntityProfile(dir: string, profile: EntityProfile): string {
  const parsed = parseEntityProfile(profile);
  const path = entityProfileWritePath(dir);
  writeJsonAtomic(path, parsed);
  return path;
}
