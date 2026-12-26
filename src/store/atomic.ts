/** Fail-closed atomic filesystem helpers. */
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fail } from '../core/errors.ts';

/** Ensures a directory exists and is not a symlink. */
export function ensureSafeDir(dirPath: string): string {
  const abs = resolve(dirPath);
  mkdirSync(abs, { recursive: true });
  const stat = lstatSync(abs);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    fail('SYMLINK_REJECTED', `Directory path is not a real directory: ${abs}`);
  }
  return realpathSync(abs);
}

/** Resolves a relative path inside rootDir and enforces realpath containment. */
export function resolveContainedPath(rootDir: string, relPath: string): string {
  if (relPath.length === 0 || isAbsolute(relPath)) {
    fail('PATH_TRAVERSAL', `Path must be relative and non-empty: ${relPath}`);
  }
  const safeRoot = ensureSafeDir(rootDir);
  const candidate = resolve(safeRoot, relPath);
  const rel = relative(safeRoot, candidate);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    fail('PATH_TRAVERSAL', `Path escapes root directory: ${relPath}`);
  }
  const parentDir = ensureSafeDir(dirname(candidate));
  if (parentDir !== safeRoot && !parentDir.startsWith(safeRoot + sep)) {
    fail('PATH_TRAVERSAL', `Parent directory escapes root: ${relPath}`);
  }
  return candidate;
}

/** Reads a regular file safely, rejecting symlinks. */
export function readRegularFileUtf8(filePath: string): string {
  const st = lstatSync(filePath);
  if (st.isSymbolicLink()) fail('SYMLINK_REJECTED', `Refusing to read symlink: ${filePath}`);
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW || 0);
  const fd = openSync(filePath, flags);
  try {
    const fst = fstatSync(fd);
    if (!fst.isFile()) fail('IO_ERROR', `Path is not a regular file: ${filePath}`);
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

const TMP_SUFFIX_BYTES = 6;
const FILE_MODE_PRIVATE = 0o600;

/** Atomically writes UTF-8 text via temp file + fsync + rename. */
export function writeFileAtomic(filePath: string, content: string): void {
  const dir = ensureSafeDir(dirname(filePath));
  const tmpPath = resolve(dir, `.tmp-${process.pid}-${randomBytes(TMP_SUFFIX_BYTES).toString('hex')}`);
  const fd = openSync(tmpPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, FILE_MODE_PRIVATE);
  try {
    writeFileSync(fd, content, 'utf8');
    fsyncSync(fd);
  } catch (err) {
    closeSync(fd);
    unlinkSync(tmpPath);
    throw err;
  }
  closeSync(fd);
  renameSync(tmpPath, filePath);
}

/** Atomically writes formatted JSON to disk. */
export function writeJsonAtomic(filePath: string, value: unknown): void {
  writeFileAtomic(filePath, JSON.stringify(value, null, 2) + '\n');
}

/** Reads and parses a JSON file, or returns null when it does not exist. */
export function readJsonOrNull(filePath: string): unknown {
  try {
    return JSON.parse(readRegularFileUtf8(filePath)) as unknown;
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') return null;
    throw err;
  }
}
