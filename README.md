# sovereign-sales-tax

[![CI](https://github.com/ShatteredSovereign/sovereign-sales-tax/actions/workflows/ci.yml/badge.svg)](https://github.com/ShatteredSovereign/sovereign-sales-tax/actions/workflows/ci.yml)
[![License: Source-Available](https://img.shields.io/badge/license-Source--Available-blue.svg)](LICENSE)
[![Node 22+](https://img.shields.io/badge/node-22%2B-339933.svg)](https://nodejs.org/)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen.svg)](package.json)

Standalone local-first multi-state and Louisiana parish sales & use tax engine for Sovereign Suite. Built with Grok Build.

Zero runtime dependencies. Integer-cent money math. No telemetry and no background phone-home.

## What it does

- Offline versioned rate tables for all 50 states + DC, including the 0% states (AK, DE, MT, NH, OR).
- First-class Louisiana: 5.00% state rate effective 2025-01-01 (Act 11 of 2024 3rd Extraordinary Session), all 64 parishes, Parish E-File domicile codes, and custom municipal/special-district overrides.
- Economic nexus monitor with rolling 12-month and calendar-year windows. Status is `SAFE`, `APPROACHING_NEXUS` (>= 80%), or `NEXUS_TRIGGERED` (>= 100%). Colorado excludes marketplace-facilitated and exempt-resale receipts; Alaska emits `local_arsstc_warning` at $100,000.
- Exemption / resale certificate vault keyed by `clientId`. Unsigned, blank-ID, revoked, expired, jurisdiction-mismatched, or out-of-scope certificates block exempt treatment and emit structured `CERT_*` codes.
- Period return worksheets for Louisiana Form R-1029 (state), Parish E-File (local), and generic state/local schedules, including split state/local use tax, monthly `$750` vendor-compensation caps, and delinquent penalties. Vendor compensation requires timely filing and timely payment (`paidDate`).
- Balanced integer-cent GL journals (`sovereign.accounting.aje.v1`) for sales-invoice collection, use-tax accrual, and remittance of state (`2150`) plus parish/local (`2155`) sales tax, use tax (`2160`), cash (`1000`), and vendor compensation (`4190`).
- Idempotent year-over-year client rollover and a SHA-256 client-binder archive (`sovereign.sales-tax.client-archive.v1`).

This is a workpaper and computation engine. Confirm rates, exemptions, and filing positions against the current Department of Revenue and parish collector publications before filing.

> **Source-Available for public code audit, math verification, and non-commercial evaluation.** This repository is part of Sovereign Suite, which is commercial software, not a free MIT npm package. For production or commercial use, get the official Sovereign Suite desktop installer and a license at https://infinitesystems.org.

## Install

Requires Node.js 22.12 or newer.

```sh
git clone https://github.com/ShatteredSovereign/sovereign-sales-tax.git
cd sovereign-sales-tax
npm ci
npm run build
npx sst --help
```

## CLI

```sh
sst init --dir ./sales-tax --client-id ACME --name "Acme LLC" --year 2026
sst rate --state LA --parish calcasieu --date 2026-06-15 --json
sst calc --amount-cents 10000 --state LA --parish orleans --date 2026-06-15 --json
sst cert-add --dir ./sales-tax --client-id ACME --customer CUST --number RS-1 --state LA --reason RESALE --issued 2026-01-01 --expires 2026-12-31
sst nexus --dir ./sales-tax --client-id ACME --as-of 2026-06-30 --window rolling-12 --json
sst return-prep --dir ./sales-tax --client-id ACME --year 2026 --period 1 --frequency monthly --state LA --sales sales.json --purchases purchases.json
sst export-gl --dir ./sales-tax --client-id ACME --year 2026 --period 1 --frequency monthly --state LA
sst rollover --dir ./sales-tax --client-id ACME --from-year 2026 --to-year 2027
sst export-client-archive --dir ./sales-tax --client-id ACME --out acme-2026.json
sst check-update --json
sst whats-new
sst ui --dir ./sales-tax --host 127.0.0.1 --port 4176 --open
sst license status --dir ./sales-tax --json
sst license activate "$SOV1_KEY" --dir ./sales-tax
```

Unknown flags and unknown commands exit 2 with a stderr error.

`sst nexus`, `sst return-prep`, and `sst export-gl` accept JSON or CSV sales files. Column aliases include `state`/`state_code`/`destinationState`, `parish`/`county`, `domicile`/`domicileCode`, `taxable_sales`/`gross_sales`/`amount` (dollars) or `amountCents`, `exempt_sales`, `certificateId`/`customerId`/`exemptionReason`, and `date`. When a row omits geography, `--state`, `--parish`, `--domicile`, or the client profile fills the gap. Unrecognized headers exit non-zero with the expected column list. Re-importing the same sales file is idempotent and skips duplicate rows. `--late` applies the statutory late-filing penalty.

`sst ui` serves a local HTML workspace on loopback only (`127.0.0.1` / `localhost`) with Company & Nexus, Rate Lookup, Exemption Certificates, Prepare return, and License & Updates tabs. Rate Lookup shows percentages, money is shown as dollars, and a CPA can import sales, compute tax, and save a Louisiana parish return from the Prepare return tab. It loads `entity-profile.json` or another canonical `sovereign.entity-profile.v1` file (for example `bayou-entity-profile.json`) from the workspace or parent directory and pre-fills legal name, home state, masked EIN (`**-***XXXX`), and masked state/parish tax IDs (`****XXXX`). Sales-tax client discovery skips those profile documents and any other JSON whose `schemaVersion` is not `1`. The same profile prefills `sst init` so company identity is typed once. `companyId` is optional; `clientId` is accepted as well.

`check-update` is the only command that contacts the network, and only when you run it. It makes one read-only HTTPS request to the npm registry, prints the local `CHANGELOG.md` delta, and installs nothing. `whats-new` reads local files only and refuses vault paths.

`sst license status` and `sst license activate <key>` verify Infinite Systems `SOV1` Ed25519 keys entirely offline. Standalone `sovereign-sales-tax` keys and Business (`standard`), Solo CPA (`complex`), and Multi-Partner Firm (`full-practice`) bundle keys are accepted. After the update window, including the 2-Year Early Adopter Update Guarantee, the install stays on perpetual fallback. Status output shows a key fingerprint only. The Infinite Systems LLC verification public key is embedded in the build. Pass `--public-key-file` or set `SOVEREIGN_LICENSE_PUBLIC_KEY` to override it.

## Money math

Amounts are integer cents. Rates are integer parts-per-million (`50_000` ppm = 5.00%). Tax is computed with BigInt arithmetic and either half-up or half-even rounding. Combined Louisiana tax is the sum of independently rounded state and local components.

Example: `$100.00` in unincorporated Calcasieu Parish on 2026-06-15:

- State 5.00% → 500 cents
- Local 5.75% → 575 cents
- Combined → 1,075 cents

## Louisiana vendor compensation

For timely filed and timely paid state returns, vendor compensation is 0.84% of state tax due (the effective equivalent of 1.05% of the 4% statutory base inside the 5.00% rate), capped at $750 per month. Late payment forfeits compensation and incurs the La. R.S. 47:1602 penalty even when the return itself was filed on time. See La. R.S. 47:306(A)(3) and LDR RIB 25-006.

## Library

```ts
import { computeLineTaxCents, evaluateNexus, prepareReturn } from 'sovereign-sales-tax';

const tax = computeLineTaxCents({
  amountCents: 10_000,
  state: 'LA',
  parish: 'calcasieu',
  date: '2026-06-15',
});
```

## Rate sources and limits

- State baseline rates: state revenue department published general rates and the 2026 Tax Foundation state rate table.
- Louisiana state rate: LDR, 5.00% effective 2025-01-01.
- Louisiana parish local rates: LATA city-to-parish tables and Parish E-File / Remote Sellers domicile codes, compiled for the parishwide or unincorporated baseline. City, ward, hospital-district, and EDD rates inside a parish often differ. Supply `--domicile` or a custom override for those jurisdictions.
- Cameron Parish is carried at 0% local because LATA publishes no parish rate table; confirm with the parish before collecting.
- Alaska local ARSSTC rates, home-rule city rates, and product taxability matrices are outside the v0.1.0 baseline.
- Nexus thresholds follow the Sales Tax Institute chart as of 2026-08-01. Louisiana is $100,000 only.

Always verify against the current official publications before filing.

## Development

```sh
npm ci
npm run typecheck
npm run test
npm run build
npm run verify
```

CI runs on Ubuntu, macOS, and Windows with Node 22 and Node 24.

## License

**Source-Available (Infinite Systems Commercial License)** — public and auditable for inspection and math verification; production/commercial use requires a Sovereign Suite license from https://infinitesystems.org.

Copyright (c) 2026 Infinite Systems, LLC. See [LICENSE](LICENSE).