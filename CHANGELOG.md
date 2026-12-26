# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
