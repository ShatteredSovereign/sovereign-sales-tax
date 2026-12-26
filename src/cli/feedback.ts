/**
 * Local feedback draft builder. Redacts secrets and paths. Never phones home.
 */
import { optionalFlag, type CliIo } from './parse.ts';

const ISSUE_BASE = 'https://github.com/ShatteredSovereign/sovereign-sales-tax/issues/new';
const SECRET_RE = /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|npm_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,})\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const HOME_RE = /(?:\/home\/|\/Users\/|C:\\Users\\)[^\s"'\\]+/g;

/** Redacts tokens, emails, and home-directory paths from feedback text. */
export function redactFeedback(text: string): string {
  return text.replace(SECRET_RE, '[REDACTED]').replace(EMAIL_RE, '[REDACTED_EMAIL]').replace(HOME_RE, '[REDACTED_PATH]');
}

function issueUrl(kind: string, title: string, summary: string): string {
  const template = kind === 'feature' ? 'feature_request.yml' : 'bug_report.yml';
  const params = new URLSearchParams({ template, title, summary });
  return `${ISSUE_BASE}?${params.toString()}`;
}

/** sst feedback [--type bug|feature] [--title text] [--summary text] [--json] */
export function cmdFeedback(flags: ReadonlyMap<string, string | true>, io: CliIo): number {
  const kind = optionalFlag(flags, 'type') ?? 'bug';
  const title = redactFeedback(optionalFlag(flags, 'title') ?? 'sovereign-sales-tax feedback');
  const summary = redactFeedback(optionalFlag(flags, 'summary') ?? 'Describe the bug or feature request.');
  const url = issueUrl(kind, title, summary);
  if (flags.get('json') === true) io.stdout(JSON.stringify({ type: kind, title, summary, url }, null, 2));
  else io.stdout(`Feedback draft (no network):\n${url}`);
  return 0;
}
