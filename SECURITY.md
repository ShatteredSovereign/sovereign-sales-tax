# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities privately via GitHub Security Advisories at:
https://github.com/ShatteredSovereign/sovereign-sales-tax/security/advisories/new

## Security Design

- Local-first execution. Client files stay on disk. No telemetry.
- The only network call is the manual `check-update` command.
- Atomic JSON writes, symlink rejection, and path containment on the client store.
- CSV export neutralizes spreadsheet formula prefixes.
