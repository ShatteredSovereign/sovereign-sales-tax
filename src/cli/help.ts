/** CLI help text. */
import { PACKAGE_NAME, PACKAGE_VERSION } from '../version.ts';

/** Returns the --help text. */
export function helpText(): string {
  return `${PACKAGE_NAME} ${PACKAGE_VERSION}

Usage: sst <command> [flags]
       sovereign-sales-tax <command> [flags]

Commands:
  init                     Create a client sales-tax file
  rate                     Look up a jurisdiction rate
  calc                     Compute line tax in integer cents
  nexus                    Evaluate economic nexus
  cert-add                 Add a resale/exemption certificate
  return-prep              Prepare a period return worksheet (--timely false|--late)
  export-gl                Export a balanced GL remittance journal
  rollover                 Roll a client file into the next tax year
  export-client-archive    Export a SHA-256 sealed client binder
  check-update             Check npm for a newer version (manual only)

Global flags:
  --help, -h               Show help
  --version, -v            Show version
  --json                   Machine-readable output

Unknown flags exit 2. No command phones home except check-update.
`;
}
