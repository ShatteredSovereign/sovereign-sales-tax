/** Client-file store types. Unknown fields are preserved on round-trip. */

export type CertificateStatus = 'active' | 'expired' | 'revoked';
export type FilingFrequency = 'monthly' | 'quarterly' | 'annual';

export interface ExemptionCertificate {
  readonly certificateId: string;
  readonly customerId: string;
  readonly certificateNumber: string;
  readonly issuingState: string;
  readonly reasonCode: string;
  readonly issueDate: string;
  readonly expirationDate: string | null;
  readonly status: CertificateStatus;
  readonly [extra: string]: unknown;
}

export interface SaleRecord {
  readonly saleId: string;
  readonly date: string;
  readonly destinationState: string;
  readonly parish?: string;
  readonly domicileCode?: string;
  readonly amountCents: number;
  readonly customerId?: string;
  readonly certificateId?: string;
  readonly exemptionReason?: string;
  readonly taxCollectedCents?: number;
  readonly [extra: string]: unknown;
}

export interface PurchaseRecord {
  readonly purchaseId: string;
  readonly date: string;
  readonly destinationState: string;
  readonly parish?: string;
  readonly domicileCode?: string;
  readonly amountCents: number;
  readonly taxPaidCents: number;
  readonly [extra: string]: unknown;
}

export interface ClientRegistration {
  readonly state: string;
  readonly accountNumber?: string;
  readonly parish?: string;
  readonly [extra: string]: unknown;
}

export interface FiledReturn {
  readonly periodKey: string;
  readonly taxYear: number;
  readonly frequency: FilingFrequency;
  readonly filedAt: string;
  readonly immutable: true;
  readonly worksheet: unknown;
  readonly [extra: string]: unknown;
}

export interface ClientStore {
  schemaVersion: 1;
  clientId: string;
  engagementId?: string;
  clientName: string;
  taxYear: number;
  registrations: ClientRegistration[];
  certificates: ExemptionCertificate[];
  sales: SaleRecord[];
  purchases: PurchaseRecord[];
  nexusHistory: unknown[];
  returns: Record<string, FiledReturn>;
  rollover?: unknown;
  [extra: string]: unknown;
}
