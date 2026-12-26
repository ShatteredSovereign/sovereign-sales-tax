/** Strict CLI flag parser. Unknown flags fail closed. */

export interface ParsedCli {
  readonly command: string | undefined;
  readonly flags: ReadonlyMap<string, string | true>;
  readonly positionals: readonly string[];
}

export class CliUsageError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

const BOOLEAN_FLAGS = new Set(['help', 'version', 'json', 'timely']);

const KNOWN = new Set([
  'help', 'version', 'json', 'dir', 'client-id', 'engagement-id', 'name', 'year',
  'state', 'parish', 'domicile', 'date', 'amount-cents', 'as-of', 'window',
  'customer', 'number', 'reason', 'issued', 'expires', 'certificate-id',
  'period', 'frequency', 'timely', 'out', 'from-year', 'to-year', 'sales',
  'purchases', 'exported-at',
]);

function shortFlag(token: string, i: number): { key: string; value: string | true; next: number } | undefined {
  if (token === '-h') return { key: 'help', value: true, next: i };
  if (token === '-v') return { key: 'version', value: true, next: i };
  return undefined;
}

function valuedFlag(argv: readonly string[], i: number, body: string): { key: string; value: string | true; next: number } {
  if (!KNOWN.has(body) || BOOLEAN_FLAGS.has(body)) return { key: body, value: true, next: i };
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
  if (eq >= 0) return { key: body.slice(0, eq), value: body.slice(eq + 1), next: i };
  return valuedFlag(argv, i, body);
}

/** Parses argv into command, flags, and positionals. */
export function parseArgv(argv: readonly string[]): ParsedCli {
  const flags = new Map<string, string | true>();
  const positionals: string[] = [];
  let command: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (token.startsWith('-')) {
      const parsed = readFlag(argv, i);
      if (flags.has(parsed.key)) throw new CliUsageError(`Duplicate flag --${parsed.key}.`);
      flags.set(parsed.key, parsed.value);
      i = parsed.next;
      continue;
    }
    if (command === undefined) command = token;
    else positionals.push(token);
  }
  return { command, flags, positionals };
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

/** Fails closed on unknown flags. */
export function assertKnownFlags(flags: ReadonlyMap<string, string | true>): void {
  for (const key of flags.keys()) {
    if (!KNOWN.has(key)) throw new CliUsageError(`Unknown flag --${key}.`);
  }
}
