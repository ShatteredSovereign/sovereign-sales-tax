/** Exemption certificate evaluation on the transaction date. Fail-closed. */
import { compareIsoDate, daysBetween } from '../core/dates.ts';
import type { ExemptionCertificate, PurchasePurpose } from '../store/types.ts';

export type CertificateDiagnosticCode =
  | 'CERT_OK'
  | 'CERT_EXPIRED'
  | 'CERT_REVOKED'
  | 'CERT_JURISDICTION_MISMATCH'
  | 'CERT_INVALID'
  | 'CERT_SCOPE_MISMATCH'
  | 'CERT_MISSING'
  | 'CERT_NOT_YET_EFFECTIVE'
  | 'RENEWAL_DUE_30D'
  | 'RENEWAL_DUE_60D';

export interface CertificateDecision {
  readonly allowed: boolean;
  readonly reason: string;
  readonly code: CertificateDiagnosticCode;
  readonly alerts: readonly CertificateDiagnosticCode[];
  readonly certificate?: ExemptionCertificate;
}

export interface EvaluateExemptionInput {
  readonly certificates: readonly ExemptionCertificate[];
  readonly certificateId?: string;
  readonly customerId?: string;
  readonly issuingState: string;
  readonly transactionDate: string;
  readonly purchasePurpose?: PurchasePurpose;
}

function blank(value: string | undefined): boolean {
  return value === undefined || value.trim().length === 0;
}

function deny(
  code: CertificateDiagnosticCode,
  certificate?: ExemptionCertificate,
): CertificateDecision {
  return certificate === undefined
    ? { allowed: false, reason: code, code, alerts: [] }
    : { allowed: false, reason: code, code, alerts: [], certificate };
}

function isRevoked(cert: ExemptionCertificate): boolean {
  return cert.revoked === true || cert.status === 'revoked';
}

function isExpiredOn(cert: ExemptionCertificate, date: string): boolean {
  if (cert.status === 'expired') return true;
  if (cert.expirationDate === null) return false;
  return compareIsoDate(date, cert.expirationDate) > 0;
}

function renewalAlerts(cert: ExemptionCertificate, date: string): CertificateDiagnosticCode[] {
  if (cert.expirationDate === null) return [];
  const days = daysBetween(date, cert.expirationDate);
  if (days < 0) return [];
  if (days <= 30) return ['RENEWAL_DUE_30D'];
  if (days <= 60) return ['RENEWAL_DUE_60D'];
  return [];
}

function certKind(cert: ExemptionCertificate): string {
  const type = typeof cert.type === 'string' ? cert.type.trim().toLowerCase() : '';
  if (type.length > 0) return type;
  const form = typeof cert.form === 'string' ? cert.form.trim().toUpperCase() : '';
  if (form.includes('R-1064') || form.includes('R1064')) return 'resale';
  return cert.reasonCode.trim().toLowerCase();
}

function purposeAllowed(kind: string, purpose: string): boolean {
  if (purpose === 'general') return true;
  if (kind === 'resale' || kind === 'wholesale') return purpose === 'resale';
  if (kind === 'manufacturing') return purpose === 'manufacturing';
  if (kind === 'nonprofit') return purpose === 'nonprofit';
  if (kind === 'government') return purpose === 'government';
  return purpose === kind;
}

function scopeMismatch(cert: ExemptionCertificate, purpose: string | undefined): boolean {
  if (purpose === undefined || purpose.trim().length === 0) return false;
  return !purposeAllowed(certKind(cert), purpose.trim().toLowerCase());
}

function idsInvalid(cert: ExemptionCertificate): boolean {
  if (blank(cert.certificateId) || blank(cert.certificateNumber)) return true;
  return cert.signed !== true;
}

/** Finds a certificate by id. */
export function findCertificate(
  certificates: readonly ExemptionCertificate[],
  certificateId: string,
): ExemptionCertificate | undefined {
  return certificates.find((row) => row.certificateId === certificateId);
}

function locate(input: EvaluateExemptionInput): ExemptionCertificate | undefined | 'blank-id' {
  if (input.certificateId !== undefined) {
    if (blank(input.certificateId)) return 'blank-id';
    return findCertificate(input.certificates, input.certificateId);
  }
  if (blank(input.customerId)) return undefined;
  return input.certificates.find((row) => row.customerId === input.customerId && row.issuingState === input.issuingState);
}

function validateFound(cert: ExemptionCertificate, input: EvaluateExemptionInput): CertificateDecision {
  if (idsInvalid(cert)) return deny('CERT_INVALID', cert);
  if (cert.issuingState !== input.issuingState) return deny('CERT_JURISDICTION_MISMATCH', cert);
  if (compareIsoDate(input.transactionDate, cert.issueDate) < 0) return deny('CERT_NOT_YET_EFFECTIVE', cert);
  if (isRevoked(cert)) return deny('CERT_REVOKED', cert);
  if (isExpiredOn(cert, input.transactionDate)) return deny('CERT_EXPIRED', cert);
  if (scopeMismatch(cert, input.purchasePurpose)) return deny('CERT_SCOPE_MISMATCH', cert);
  return {
    allowed: true,
    reason: 'CERT_OK',
    code: 'CERT_OK',
    alerts: renewalAlerts(cert, input.transactionDate),
    certificate: cert,
  };
}

/**
 * Blocks exempt treatment when a certificate is missing, unsigned, revoked, expired,
 * out of jurisdiction, or outside the purchase-purpose scope.
 */
export function evaluateExemption(input: EvaluateExemptionInput): CertificateDecision {
  const located = locate(input);
  if (located === 'blank-id') return deny('CERT_INVALID');
  if (!located) return deny('CERT_MISSING');
  return validateFound(located, input);
}

/** True when a certificate may carry forward into the next tax year. */
export function certificateCarryForward(cert: ExemptionCertificate, nextYearStart: string): boolean {
  if (cert.status !== 'active' || cert.revoked === true || cert.signed !== true) return false;
  if (blank(cert.certificateId) || blank(cert.certificateNumber)) return false;
  if (cert.expirationDate === null) return true;
  return compareIsoDate(cert.expirationDate, nextYearStart) >= 0;
}
