/** Strict CLI flag parser. Unknown flags fail closed. */
import { readRegularFileUtf8 } from '../store/atomic.ts';

/** Parsed argv: command name, flags, and leftover positionals. */
export interface ParsedCli {
  readonly command: string | undefined;
  readonly flags: ReadonlyMap<string, string | true>;
  readonly positionals: readonly string[];
}

/** CLI usage error that maps to exit code 2. */
export class CliUsageError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

const BOOLEAN_FLAGS = new Set(['help', 'version', 'json', 'late', 'all', 'peek', 'open']);

const KNOWN = new Set([
  'help', 'version', 'json', 'dir', 'client-id', 'engagement-id', 'name', 'year',
  'state', 'parish', 'domicile', 'date', 'amount-cents', 'as-of', 'window',
  'customer', 'number', 'reason', 'issued', 'expires', 'certificate-id',
  'period', 'frequency', 'timely', 'late', 'due-date', 'filed-date', 'paid-date',
  'days-late', 'out', 'from-year', 'to-year', 'sales', 'purchases', 'exported-at',
  'all', 'peek', 'type', 'title', 'summary', 'host', 'port', 'open',
  'public-key-file',
]);

/** Injected stdout/stderr writers for the CLI. */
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

function shortFlag(token: string, i: number): { key: string; value: string | true; next: number } | undefined {
  if (token === '-h') return { key: 'help', value: true, next: i };
  if (token === '-v') return { key: 'version', value: true, next: i };
  return undefined;
}

function booleanValue(name: string, raw: string): string {
  if (raw === 'true' || raw === 'false') return raw;
  throw new CliUsageError(`--${name} must be true or false.`);
}

function valuedBoolean(
  argv: readonly string[],
  i: number,
  name: string,
  eqValue: string | undefined,
): { key: string; value: string | true; next: number } {
  if (eqValue !== undefined) return { key: name, value: booleanValue(name, eqValue), next: i };
  const next = argv[i + 1];
  if (next === 'true' || next === 'false') return { key: name, value: next, next: i + 1 };
  if (next !== undefined && !next.startsWith('-')) {
    throw new CliUsageError(`--${name} must be true or false.`);
  }
  return { key: name, value: true, next: i };
}

function valuedFlag(argv: readonly string[], i: number, body: string): { key: string; value: string | true; next: number } {
  if (body === 'timely' || BOOLEAN_FLAGS.has(body)) return valuedBoolean(argv, i, body, undefined);
  if (!KNOWN.has(body)) return { key: body, value: true, next: i };
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('-')) throw new CliUsageError(`Flag --${body} requires a value.`);
  return { key: body, value: next, next: i + 1 };
}

function readFlag(argv: readonly string[], i: number): { key: string; value: string | true; next: number } {
  const token = argv[i] ?? '';
  const short = shortFlag(token, i);
  if (short) return short;
  if (!token.startsWith('--')) throw new CliUsageError(`Unexpected argument: ${token}`);
  const body = token.slice(2);
  const eq = body.indexOf('=');
  if (eq >= 0) {
    const key = body.slice(0, eq);
    if (key === 'timely' || key === 'late' || BOOLEAN_FLAGS.has(key)) {
      return valuedBoolean(argv, i, key, body.slice(eq + 1));
    }
    return { key, value: body.slice(eq + 1), next: i };
  }
  return valuedFlag(argv, i, body);
}

interface ParseState {
  readonly flags: Map<string, string | true>;
  readonly positionals: string[];
  command: string | undefined;
}

function recordToken(argv: readonly string[], i: number, state: ParseState): number {
  const token = argv[i] ?? '';
  if (token.startsWith('-')) {
    const parsed = readFlag(argv, i);
    if (state.flags.has(parsed.key)) throw new CliUsageError(`Duplicate flag --${parsed.key}.`);
    state.flags.set(parsed.key, parsed.value);
    return parsed.next;
  }
  if (state.command === undefined) state.command = token;
  else state.positionals.push(token);
  return i;
}

/** Parses argv into command, flags, and positionals. */
export function parseArgv(argv: readonly string[]): ParsedCli {
  const state: ParseState = { flags: new Map(), positionals: [], command: undefined };
  for (let i = 0; i < argv.length; i += 1) i = recordToken(argv, i, state);
  return { command: state.command, flags: state.flags, positionals: state.positionals };
}

/** Returns a required string flag. */
export function requireFlag(flags: ReadonlyMap<string, string | true>, name: string): string {
  const value = flags.get(name);
  if (typeof value !== 'string' || value.length === 0) throw new CliUsageError(`Missing required flag --${name}.`);
  return value;
}

/** Returns an optional string flag. */
export function optionalFlag(flags: ReadonlyMap<string, string | true>, name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === 'string' ? value : undefined;
}

function flagIsFalse(raw: string | true | undefined): boolean {
  return raw === 'false';
}

/** Parses --timely / --late into a boolean. Defaults to timely. */
export function parseTimelyFlag(flags: ReadonlyMap<string, string | true>): boolean {
  const late = flags.get('late');
  if (late === true || late === 'true') return false;
  if (flagIsFalse(late)) return true;
  const raw = flags.get('timely');
  if (raw === undefined || raw === true || raw === 'true') return true;
  if (raw === 'false') return false;
  throw new CliUsageError('--timely must be true or false.');
}

/** Fails closed on unknown flags. */
export function assertKnownFlags(flags: ReadonlyMap<string, string | true>): void {
  for (const key of flags.keys()) {
    if (!KNOWN.has(key)) throw new CliUsageError(`Unknown flag --${key}.`);
  }
}
