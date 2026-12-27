/** Exemption certificate list/add/verify handlers. */
import { evaluateExemption } from '../certificates/evaluate.ts';
import { safeUpper } from '../core/errors.ts';
import type { CertificateKind, ExemptionCertificate, PurchasePurpose } from '../store/types.ts';
import { loadClientStore, saveClientStore } from '../store/vault.ts';
import type { UiRequestBody } from './http.ts';
import { ensureUiStore } from './workspace.ts';

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function firstString(body: UiRequestBody, keys: readonly string[], fallback = ''): string {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return fallback;
}

const KIND_BY_REASON: Readonly<Record<string, CertificateKind>> = {
  resale: 'resale', wholesale: 'resale', mfg: 'manufacturing', manufacturing: 'manufacturing',
  ag: 'agriculture', agriculture: 'agriculture', gov: 'government', government: 'government',
  nonprofit: 'nonprofit',
};

function certType(reason: string): CertificateKind {
  const key = reason.trim().toLowerCase();
  return Object.hasOwn(KIND_BY_REASON, key) ? KIND_BY_REASON[key] ?? 'other' : 'other';
}

function certFromBody(body: UiRequestBody): ExemptionCertificate {
  const number = firstString(body, ['certificateNumber', 'number']);
  const expires = firstString(body, ['expirationDate', 'expires']);
  const reasonCode = firstString(body, ['reasonCode', 'reason'], 'RESALE');
  const purpose = firstString(body, ['purchasePurpose', 'purpose']);
  return {
    certificateId: firstString(body, ['certificateId'], number),
    customerId: firstString(body, ['customerId', 'customer']),
    certificateNumber: number,
    issuingState: safeUpper(firstString(body, ['issuingState', 'state'])),
    reasonCode,
    issueDate: firstString(body, ['issueDate', 'issued']),
    expirationDate: expires === '' ? null : expires,
    status: 'active',
    signed: body['signed'] !== false,
    type: certType(reasonCode),
    ...(purpose === '' ? {} : { purchasePurpose: purpose.toLowerCase() }),
  };
}

/** Lists certificates on the active client file. */
export function listCertsPayload(dir: string): unknown {
  const ctx = ensureUiStore(dir);
  return { certificates: ctx.store.certificates };
}

/** Adds or replaces a certificate. */
export function addCertPayload(dir: string, body: UiRequestBody): unknown {
  const ctx = ensureUiStore(dir);
  const store = loadClientStore(ctx.storeDir, ctx.store.clientId);
  const cert = certFromBody(body);
  store.certificates = [...store.certificates.filter((row) => row.certificateId !== cert.certificateId), cert];
  saveClientStore(ctx.storeDir, store);
  return { certificate: cert, certificates: store.certificates };
}

function purposeOf(raw: unknown): PurchasePurpose | undefined {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  return raw.trim().toLowerCase() as PurchasePurpose;
}

/** Verifies a certificate for purpose, jurisdiction, and expiration. */
export function verifyCertPayload(dir: string, body: UiRequestBody): unknown {
  const ctx = ensureUiStore(dir);
  const purpose = purposeOf(body['purchasePurpose'] ?? body['purpose']);
  return evaluateExemption({
    certificates: ctx.store.certificates,
    certificateId: asString(body['certificateId'] ?? body['certificateNumber']),
    customerId: asString(body['customerId']),
    issuingState: safeUpper(asString(body['issuingState'] ?? body['state'], ctx.profile.state || 'LA')) || 'LA',
    transactionDate: asString(body['transactionDate'] ?? body['date'], `${String(ctx.store.taxYear)}-06-15`),
    ...(purpose === undefined ? {} : { purchasePurpose: purpose }),
  });
}
