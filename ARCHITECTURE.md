# Architecture — sovereign-sales-tax

## Layer Boundaries

1. **`src/core/`**: Integer-cent money math, ISO dates, canonical JSON / SHA-256, structured errors.
2. **`src/rates/`**: Versioned state and Louisiana parish tables, lookup, and `computeLineTaxCents`.
3. **`src/nexus/`**: Economic nexus thresholds and SAFE / APPROACHING_NEXUS / NEXUS_TRIGGERED evaluation.
4. **`src/certificates/`**: Exemption certificate evaluation on the transaction date.
5. **`src/store/`**: Atomic JSON client files, flexible CSV/JSON sales intake, YoY rollover, and SHA-256 client-binder archives.
6. **`src/returns/`**: Period worksheets, vendor compensation, Markdown/CSV export.
7. **`src/bridge/`**: Balanced `sovereign.accounting.aje.v1` remittance journals.
8. **`src/cli/`**: Fail-closed `sst` command line.
9. **`src/changelog/`**: Local Keep a Changelog delta aggregation and dismissible What's New state. Zero phone-home; vault paths are refused.
10. **`src/profile/`**: Canonical `entity-profile.json` (`sovereign.entity-profile.v1`) reader/writer with alias normalization, fail-closed validation, and unknown-field preservation.
11. **`src/ui/`**: Loopback-only `sst ui` local web server, CSRF/Origin checks, and zero-CDN HTML/JS.
12. **`src/support/`**: Offline Ed25519 license verification, Sales Tax SKU/scale gating, and the local activation store. Zero phone-home.

## Invariants

- All money is integer US cents. Rates are integer ppm.
- Combined tax is the sum of independently rounded components.
- Credit memos use signed cents and half-away-from-zero rounding.
- Louisiana R-1029 net due is state sales tax + state use tax − vendor compensation + state penalty.
- Unknown CLI flags and invalid boolean values exit 2.
- Vendor compensation requires timely filing and timely payment when `paidDate` is supplied.
- Filed returns are immutable across YoY rollover.
- Library modules do not call `process.exit()`.
- `sst ui` binds loopback only and never exits on stdin EOF.
- `entity-profile.json` is additive-only; unknown fields survive read/write. `companyId` and `clientId` are both optional.
- Display surfaces mask EIN/TIN as `**-***XXXX` and state/payroll account numbers as `****XXXX`.
- License verification is offline Ed25519. Status output never includes the raw key or account email.
- Sales Tax accepts standalone `sovereign-sales-tax` keys and Business / Solo CPA / Multi-Partner Firm bundle keys. Personal/core keys are refused.
