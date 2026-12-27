/** Locate, load, and save entity-profile.json in a workspace or its parent. */
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fail } from '../core/errors.ts';
import { ensureSafeDir, readRegularFileUtf8, writeJsonAtomic } from '../store/atomic.ts';
import { isCanonicalEntityProfileJson, peekJsonObject } from '../store/peek-json.ts';
import { isRecord } from './safe.ts';
import { parseEntityProfile } from './schema.ts';
import { serializeEntityProfile } from './write.ts';
import { ENTITY_PROFILE_FILE, MAX_ENTITY_PROFILE_BYTES, type EntityProfile } from './types.ts';

const PROFILE_FILE = /^[A-Za-z0-9._-]{1,64}\.json$/;

/** Candidate profile paths: workspace dir first, then parent dir. */
export function entityProfileCandidates(dir: string): readonly string[] {
  const abs = resolve(dir);
  return [join(abs, ENTITY_PROFILE_FILE), join(dirname(abs), ENTITY_PROFILE_FILE)];
}

function canonicalProfileIn(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const names = readdirSync(dir)
    .filter((name) => PROFILE_FILE.test(name) && name !== ENTITY_PROFILE_FILE)
    .sort();
  for (const name of names) {
    const path = join(dir, name);
    if (isCanonicalEntityProfileJson(peekJsonObject(path, MAX_ENTITY_PROFILE_BYTES))) return path;
  }
  return null;
}

/** Returns the first existing canonical profile path, or null. */
export function findEntityProfilePath(dir: string): string | null {
  for (const candidate of entityProfileCandidates(dir)) {
    if (existsSync(candidate)) return candidate;
  }
  const abs = resolve(dir);
  return canonicalProfileIn(abs) ?? canonicalProfileIn(dirname(abs));
}

function readProfileText(path: string): string {
  const st = lstatSync(path);
  if (st.isSymbolicLink()) fail('SYMLINK_REJECTED', `Refusing to read symlink: ${path}`);
  if (!st.isFile()) fail('IO_ERROR', `Path is not a regular file: ${path}`);
  if (st.size > MAX_ENTITY_PROFILE_BYTES) {
    fail('INVALID_INPUT', `entity-profile.json exceeds ${String(MAX_ENTITY_PROFILE_BYTES)} bytes.`);
  }
  return readRegularFileUtf8(path);
}

function parseProfileText(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    fail('INVALID_INPUT', 'entity-profile.json is not valid JSON.');
  }
}

/** Loads a profile from the workspace or parent, or returns null when absent. */
export function loadEntityProfileIfPresent(dir: string): EntityProfile | null {
  const path = findEntityProfilePath(dir);
  if (path === null) return null;
  return parseEntityProfile(parseProfileText(readProfileText(path)));
}

/** Loads the on-disk profile document without in-memory alias normalization. */
export function loadRawEntityProfileIfPresent(dir: string): Record<string, unknown> | null {
  const path = findEntityProfilePath(dir);
  if (path === null) return null;
  const raw = parseProfileText(readProfileText(path));
  parseEntityProfile(raw);
  if (!isRecord(raw)) fail('INVALID_INPUT', 'entity-profile.json must be a JSON object.');
  return raw;
}

/** Resolves the write path: existing file, otherwise workspace dir. */
export function entityProfileWritePath(dir: string): string {
  return findEntityProfilePath(dir) ?? join(ensureSafeDir(dir), ENTITY_PROFILE_FILE);
}

/** Writes a profile atomically, preserving unknown fields already on the object. */
export function saveEntityProfile(dir: string, profile: EntityProfile): string {
  const serialized = serializeEntityProfile(profile);
  parseEntityProfile(serialized);
  const path = entityProfileWritePath(dir);
  writeJsonAtomic(path, serialized);
  return path;
}
