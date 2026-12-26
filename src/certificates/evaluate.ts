/** Exemption certificate evaluation on the transaction date. Fail-closed. */
import { compareIsoDate } from '../core/dates.ts';
import type { ExemptionCertificate } from '../store/types.ts';

export interface CertificateDecision {
  readonly allowed: boolean;
  readonly reason: string;
  readonly certificate?: ExemptionCertificate;
}

function isExpiredOn(cert: ExemptionCertificate, date: string): boolean {
  if (cert.status === 'expired' || cert.status === 'revoked') return true;
  if (cert.expirationDate === null) return false;
  return compareIsoDate(date, cert.expirationDate) > 0;
}

/** Finds a certificate by id. */
export function findCertificate(
  certificates: readonly ExemptionCertificate[],
  certificateId: string,
): ExemptionCertificate | undefined {
  return certificates.find((row) => row.certificateId === certificateId);
}

/**
 * Blocks exempt treatment when a certificate is missing, revoked, or expired on the transaction date.
 */
export function evaluateExemption(input: {
  readonly certificates: readonly ExemptionCertificate[];
  readonly certificateId?: string;
  readonly customerId?: string;
  readonly issuingState: string;
  readonly transactionDate: string;
}): CertificateDecision {
  const cert = input.certificateId
    ? findCertificate(input.certificates, input.certificateId)
    : input.certificates.find((row) => row.customerId === input.customerId && row.issuingState === input.issuingState);
  if (!cert) return { allowed: false, reason: 'missing-certificate' };
  if (cert.issuingState !== input.issuingState) return { allowed: false, reason: 'state-mismatch', certificate: cert };
  if (compareIsoDate(input.transactionDate, cert.issueDate) < 0) {
    return { allowed: false, reason: 'not-yet-effective', certificate: cert };
  }
  if (isExpiredOn(cert, input.transactionDate)) return { allowed: false, reason: 'expired-or-revoked', certificate: cert };
  return { allowed: true, reason: 'active', certificate: cert };
}

/** True when a certificate may carry forward into the next tax year. */
export function certificateCarryForward(cert: ExemptionCertificate, nextYearStart: string): boolean {
  if (cert.status !== 'active') return false;
  if (cert.expirationDate === null) return true;
  return compareIsoDate(cert.expirationDate, nextYearStart) >= 0;
}
