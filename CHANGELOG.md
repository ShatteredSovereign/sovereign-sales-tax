# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Features

- Align the shared `entity-profile.json` reader/writer to canonical `sovereign.entity-profile.v1`: optional `companyId`/`clientId`, `schema`/`entityName`/`dba`/`accountingBasis`/`fiscalYearStart` read aliases, `entityType` alias normalization, object or string `address`, and additive unknown-field preservation.
- Embed the Infinite Systems LLC Ed25519 license verification public key so `sst license` and `sst ui` work with zero extra configuration. `--public-key-file` and `SOVEREIGN_LICENSE_PUBLIC_KEY` still override the embedded key.
- Add offline Ed25519 license verification (`SOV1` keys) with Sales Tax SKU and Business-and-above bundle gating, 2-Year Early Adopter Update Guarantee, and perpetual fallback. `sst license status` / `sst license activate <key>` and the local `sst ui` License & Updates panel report PII-free status with zero phone-home.
- Add shared `entity-profile.json` (`sovereign.entity-profile.v1`) reader/writer with unknown-field preservation. `sst init` and `sst ui` prefill legal name, state, EIN, and state/parish tax IDs from an existing profile.
- Add loopback-only `sst ui [--host 127.0.0.1] [--port 4176] [--dir] [--open]` local web UI for company/nexus setup, exemption certificates, return prep with balanced GL journals, and local What's New / check-update notes.
- Add GitHub OIDC npm Trusted Publishing via `.github/workflows/publish.yml` on published releases and `workflow_dispatch`.

### Bug fixes

- Show Rate Lookup results as percentages (`10.75%`) instead of raw parts-per-million, format UI money as dollars, and replace remaining sales-tax jargon such as domicile codes and certificate diagnostic codes.
- Require a filing-location choice when a Louisiana parish has more than one location, show location names next to codes, and let the return period be picked by month or quarter name.
- Let a CPA import sales or purchases from a spreadsheet, compute tax, prepare a Louisiana parish return, and save the draft entirely in `sst ui`.
- Preserve imported `certificateId`, `exemptionReason`, `customerId`, and `purchasePurpose` on sales rows, match them against the exemption certificate vault, and apply CSV `exempt_sales` so taxable sales equal gross minus exempt in integer cents.
- Make `sst return-prep`, `sst nexus`, and sales/purchase import idempotent: re-importing the same file skips duplicate rows by content hash and file fingerprint and reports the skipped count.
- Compute `--late` statutory penalties in integer cents for Texas (Tax Code §151.703, 5% / 10%), Louisiana R-1029 (La. R.S. 47:1602), and other supported states, including GL remittance.
- Mask `taxIds.ein` on `GET /api/profile`, populate `einMasked` from that nested EIN, and strip raw `ein`/`ssn`/`tin` values from the browser JSON.
- Render structured `sovereign.entity-profile.v1` address objects as a single street/city/state line in Company & Nexus instead of raw JSON.
- Display nexus sales, return net-due totals, and GL debit/credit amounts as dollars (`$30,500.00`) while keeping integer cents in API storage.
- Discover `sst ui` sales-tax client files by `schemaVersion: 1` instead of the first `.json` name, skip canonical `sovereign.entity-profile.v1` documents such as `bayou-entity-profile.json`, and load those prefixed profiles to seed company display.
- Mask EIN/TIN values on `GET /api/profile` so loopback responses never include a full raw taxpayer identifier.
- Honor optional sales CSV `domicile`, `state`, and `parish` columns in `sst nexus` and `sst return-prep`, falling back to `--state` / `--parish` / `--domicile` or client-profile defaults when those columns are omitted.
- Stop `sst nexus` and `GET /api/nexus` from throwing `toUpperCase` on missing destination-state fields. Empty stores return structured SAFE nexus JSON, and sales CSV/JSON accepts `state`, `state_code`, `parish`, `jurisdiction`, `taxable_sales`, `gross_sales`, `amount`, and `transactions` aliases.
- Fail `sst return-prep` closed on unrecognized CSV headers or zero valid rows instead of silently preparing a `$0.00` worksheet. Standard aliases (`state`/`state_code`, `parish`/`county`, `gross_sales`/`taxable_sales`/`exempt_sales`/`tax_collected`) now map onto canonical integer-cent records.
- Render every `sst ui` tab independently so a Company & Nexus error cannot leave Exemption Certificates, Return Prep & GL, Rate Lookup, or License & Updates blank. Rate Lookup accepts Calcasieu Parish and Lake Charles, and License & Updates shows the embedded production Ed25519 public key.
- Include Louisiana parish/local sales tax payable (`2155`) and full use-tax payable in `export-gl` remittance journals so GL debits, credits, and worksheet tax due reconcile to the cent.
- Restore historical Louisiana local rate lookups for dates before a parish's latest published schedule, including Orleans `2024-12-31` at the 4.45% state rate.
- Keep sub-parish domicile local rates on historical dates instead of falling back to the parish default, including Calcasieu Ward 1 `1007` at 4.25% local on `2024-12-31`.
- Treat `daysLate > 0` as late for vendor compensation even when filed and paid dates look timely.
- Ignore an explicit `daysLate: 0` when `filedDate` is after `dueDate`, and derive lateness from the filing dates.
- Fail closed on `entity-profile.json` missing required fields, invalid EIN formats, and explicit `null` values.
- Mask state tax and payroll account numbers as `****XXXX` on `/api/profile`, `/api/nexus`, CLI JSON, the local UI, and client-binder archives. EIN/TIN values display as `**-***XXXX`.
- Include `[Unreleased]` changelog notes in `whats-new` and `check-update` so pre-tag changes display cleanly.
- Reject non-integer `daysLate` values such as `0.5` with a fail-closed validation error.

### Tax-law updates

## [0.2.0] - 2026-12-27

- Clean Alpha release. Includes the Wave 1-3 fresh-buyer fixes: UI masks the EIN, renders structured entity-profile addresses, and shows dollar amounts instead of raw cents.

## [0.1.1] - 2026-12-26

### Features

- Add optional `paidDate` to return preparation and CLI `--paid-date`.
- Fail closed when a scope-restricted exemption certificate omits `purchasePurpose` (`CERT_PURPOSE_REQUIRED`).
- Populate per-state nexus inclusion defaults (`includeMarketplace`, `includeResale`, `includeExempt`) from the state table, with caller overrides.
- Export configurable Spec G GL account-map constants with Cash `1000`, State Sales Tax Payable `2150`, Local/Parish Sales Tax Payable `2155`, Use Tax Payable `2160`, and Vendor Compensation Income `4190` (`4900` Other Income fallback).
- Add manual `check-update` local changelog delta and dismissible `whats-new` state. Helpers never phone home and refuse vault paths.
- Add a local `feedback` command that prints a redacted GitHub issue draft and never phones home.

### Bug fixes

- Reject invalid CLI boolean values such as `--timely maybe` with exit code 2.
- Version Louisiana local and EDD rates from documented district effective dates instead of a blanket `2018-07-01`. District levy-start lookups still fail closed before the levy.

### Tax-law updates

- Vendor compensation requires both timely filing and timely payment (La. R.S. 47:306(A)(3)(a)). Late payment forfeits compensation and incurs the La. R.S. 47:1602 5% / 30-day penalty, max 25%, even when the return was filed on time.
- Louisiana marketplace-facilitated sales count toward the `$100,000` remote-seller threshold (La. R.S. 47:301(4)(m)).
- Downtown Lafayette EDD `2815` local rate is effective `2020-07-01`. City of Baker `1702` / `1707` combined local rate is effective `2003-07-01`.

## [0.1.0] - 2026-12-26

### Features

- Offline versioned jurisdiction and rate tables for all 50 US states + DC, including 0% states (AK, DE, MT, NH, OR), with `effectiveDate`, `source`, and `tableVersion` metadata.
- First-class Louisiana support: 5.00% state rate effective 2025-01-01 (Act 11 of 2024 3rd ES), all 64 parishes, Parish E-File domicile codes, and custom municipal/special-district overrides.
- Integer-cent `computeLineTaxCents` with ppm rate math and half-up / half-even statutory rounding.
- Economic nexus monitor for 45 sales-tax states + DC with rolling 12-month and calendar-year windows and SAFE / APPROACHING / TRIGGERED flags.
- Exemption certificate vault, client-file JSON store (`schemaVersion: 1`), idempotent YoY rollover, and SHA-256 client-binder archive export (`sovereign.sales-tax.client-archive.v1`).
- Period return worksheets for Louisiana Form R-1029, Parish E-File, and generic state/local schedules, including use tax and Louisiana vendor compensation.
- Balanced `sovereign.accounting.aje.v1` GL remittance journal export.
- Fail-closed `sst` / `sovereign-sales-tax` CLI with manual `check-update`.
- Product taxability (`tangible`, `saas`, `digital`, `professional-service`, `exempt-service`) with LA SaaS/digital taxable from 2025-01-01.
- Date-versioned Louisiana state rates: 4.45% through 2024-12-31, 5.00% for 2025-2029, 4.75% from 2030-01-01.
- Lafayette Downtown EDD (`2815`, 5.00% local) and EBR Baker (`1702` / `1707`, 6.00% local).
- Nexus marketplace / exempt-resale inclusion flags, canonical `APPROACHING_NEXUS` / `NEXUS_TRIGGERED` / `NO_STATE_SALES_TAX` statuses, and AK `local_arsstc_warning`.
- Structured certificate diagnostics and 30/60-day renewal alerts.
- State-first allocation of partial tax-paid credits on use tax.
- Balanced JE-1 sales-invoice and JE-2 use-tax accrual journal builders.
- Spec G golden tests for S1-01..S1-07, S2-01..S2-05, S2-UT-01, S3-06/S3-11/S3-12/S3-18, and S4-01..S4-09.

### Bug fixes

- Reject unsigned or missing-`signed` certificates, blank certificate IDs/numbers, and explicit blank `certificateId` lookups with `CERT_INVALID` instead of falling back to a customer-only match.
- Enforce purchase-purpose scope so a resale / R-1064 certificate cannot exempt `internal-use` sales (`CERT_SCOPE_MISMATCH`).
- Honor `revoked: true` as well as `status: 'revoked'` (`CERT_REVOKED`).
- Allow signed integer-cent credit memos with half-away-from-zero rounding.
- Include Louisiana state use tax in the vendor-compensation base and cap `$750` per calendar month.
- Parse CLI `--timely=false`, `--timely false`, and `--late`; late returns forfeit vendor compensation and compute the La. R.S. 47:1602 penalty.
- Report LA R-1029 `netDueCents` as state-only and keep parish local tax / local use tax on `localNetDueCents`.
- Split GL remittance across state and use-tax payable accounts and stop debiting use-tax expense at remittance.

### Tax-law updates

- Louisiana state rate 5.00% effective 2025-01-01 (Act 11 of 2024 3rd Extraordinary Session), with 4.45% through 2024-12-31 and 4.75% from 2030-01-01.
- Louisiana vendor compensation: 0.84% of state tax plus state use tax, `$750` monthly cap (La. R.S. 47:306(A)(3); RIB 25-006).
- Louisiana delinquent penalty: 5% per 30 days or fraction thereof, max 25% (La. R.S. 47:1602).
