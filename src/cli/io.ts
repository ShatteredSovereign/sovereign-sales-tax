/** CLI I/O helpers. */
import { readRegularFileUtf8 } from '../store/atomic.ts';
import { CliUsageError } from './parse.ts';

export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

/** Prints JSON or a fallback string. */
export function emit(io: CliIo, json: boolean, value: unknown, text: string): void {
  io.stdout(json ? JSON.stringify(value, null, 2) : text);
}

/** Parses an integer flag. */
export function parseIntFlag(raw: string, label: string): number {
  if (!/^-?\d+$/.test(raw)) throw new CliUsageError(`${label} must be an integer.`);
  return Number(raw);
}

/** Reads a JSON file of records. */
export function readJsonFile(path: string): unknown {
  return JSON.parse(readRegularFileUtf8(path)) as unknown;
}
