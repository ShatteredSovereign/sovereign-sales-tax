# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Reject unsigned or missing-`signed` certificates, blank certificate IDs/numbers, and explicit blank `certificateId` lookups with `CERT_INVALID` instead of falling back to a customer-only match.
- Enforce purchase-purpose scope so a resale / R-1064 certificate cannot exempt `internal-use` sales (`CERT_SCOPE_MISMATCH`).
- Honor `revoked: true` as well as `status: 'revoked'` (`CERT_REVOKED`).
- Allow signed integer-cent credit memos with half-away-from-zero rounding.
- Include Louisiana state use tax in the vendor-compensation base and cap `$750` per calendar month.
- Parse CLI `--timely=false`, `--timely false`, and `--late`; late returns forfeit vendor compensation and compute the La. R.S. 47:1602 penalty.
- Report LA R-1029 `netDueCents` as state-only and keep parish local tax / local use tax on `localNetDueCents`.
- Split GL remittance across `2210` / `2230` / `1010` / `4910` and stop debiting use-tax expense at remittance.

### Added

- Product taxability (`tangible`, `saas`, `digital`, `professional-service`, `exempt-service`) with LA SaaS/digital taxable from 2025-01-01.
- Date-versioned Louisiana state rates: 4.45% through 2024-12-31, 5.00% for 2025-2029, 4.75% from 2030-01-01.
- Lafayette Downtown EDD (`2815`, 5.00% local) and EBR Baker (`1702` / `1707`, 6.00% local); EBR `effectiveFrom` metadata is `2025-01-01`.
- Nexus marketplace / exempt-resale inclusion flags, canonical `APPROACHING_NEXUS` / `NEXUS_TRIGGERED` / `NO_STATE_SALES_TAX` statuses, and AK `local_arsstc_warning`.
- Structured certificate diagnostics and 30/60-day renewal alerts.
- State-first allocation of partial tax-paid credits on use tax.
- Balanced JE-1 sales-invoice and JE-2 use-tax accrual journal builders.
- Spec G golden tests for S1-01..S1-07, S2-01..S2-05, S2-UT-01, S3-06/S3-11/S3-12/S3-18, and S4-01..S4-09.

## [0.1.0] - 2026-12-26

### Added

- Offline versioned jurisdiction and rate tables for all 50 US states + DC, including 0% states (AK, DE, MT, NH, OR), with `effectiveDate`, `source`, and `tableVersion` metadata.
- First-class Louisiana support: 5.00% state rate effective 2025-01-01 (Act 11 of 2024 3rd ES), all 64 parishes, Parish E-File domicile codes, and custom municipal/special-district overrides.
- Integer-cent `computeLineTaxCents` with ppm rate math and half-up / half-even statutory rounding.
- Economic nexus monitor for 45 sales-tax states + DC with rolling 12-month and calendar-year windows and SAFE / APPROACHING / TRIGGERED flags.
- Exemption certificate vault, client-file JSON store (`schemaVersion: 1`), idempotent YoY rollover, and SHA-256 client-binder archive export (`sovereign.sales-tax.client-archive.v1`).
- Period return worksheets for Louisiana Form R-1029, Parish E-File, and generic state/local schedules, including use tax and Louisiana vendor compensation.
- Balanced `sovereign.accounting.aje.v1` GL remittance journal export.
- Fail-closed `sst` / `sovereign-sales-tax` CLI with manual `check-update`.
