/**
 * CLI help text for sst / sovereign-sales-tax.
 * Interactive help lists every command; JSON and CI callers receive the same text.
 */
import { packageBanner } from '../version.ts';

const COMMAND_LINES = [
  '  init                     Create a client sales-tax file',
  '  rate                     Look up a jurisdiction rate',
  '  calc                     Compute line tax in integer cents',
  '  nexus                    Evaluate economic nexus',
  '  cert-add                 Add a resale/exemption certificate',
  '  return-prep              Prepare a period return worksheet (--timely false|--late)',
  '  export-gl                Export a balanced GL remittance journal',
  '  rollover                 Roll a client file into the next tax year',
  '  export-client-archive    Export a SHA-256 sealed client binder',
  '  check-update             Check npm for a newer version (manual only)',
  '  whats-new                Show local What\'s New notes (--all|--peek)',
  '  ui                       Start the loopback local web UI (--host|--port|--open)',
  '  license                  Show or activate an offline Ed25519 license (status|activate)',
  '  feedback                 Print a redacted GitHub issue draft (no network)',
] as const;

/** Returns the --help text. */
export function helpText(): string {
  return `${packageBanner()}

Usage: sst <command> [flags]
       sovereign-sales-tax <command> [flags]

Commands:
${COMMAND_LINES.join('\n')}

Global flags:
  --help, -h               Show help
  --version, -v            Show version
  --json                   Machine-readable output

Unknown flags exit 2. No command phones home except check-update.
whats-new, changelog deltas, and feedback read local files only.
`;
}
