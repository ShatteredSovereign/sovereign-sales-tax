/** Client-file store types. Unknown fields are preserved on round-trip. */

export type CertificateStatus = 'active' | 'expired' | 'revoked';
export type FilingFrequency = 'monthly' | 'quarterly' | 'annual';
export type PurchasePurpose = 'resale' | 'manufacturing' | 'agriculture' | 'nonprofit' | 'government' | 'internal-use' | 'general';
export type ProductCategory = 'tangible' | 'saas' | 'digital' | 'professional-service' | 'exempt-service';
export type CertificateKind = 'resale' | 'manufacturing' | 'agriculture' | 'nonprofit' | 'government' | 'direct-pay' | 'other';

/** Stored exemption or resale certificate. */
export interface ExemptionCertificate {
  readonly certificateId: string;
  readonly customerId: string;
  readonly certificateNumber: string;
  readonly issuingState: string;
  readonly reasonCode: string;
  readonly issueDate: string;
  readonly expirationDate: string | null;
  readonly status: CertificateStatus;
  readonly signed?: boolean;
  readonly revoked?: boolean;
  readonly type?: CertificateKind;
  readonly form?: string;
  readonly scope?: string;
  readonly allowedPurposes?: readonly PurchasePurpose[];
  readonly [extra: string]: unknown;
}

/** One recorded destination sale. */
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
  readonly exemptSalesCents?: number;
  readonly taxCollectedCents?: number;
  readonly purchasePurpose?: PurchasePurpose;
  readonly productCategory?: ProductCategory;
  readonly taxability?: ProductCategory;
  readonly isMarketplaceFacilitator?: boolean;
  readonly isExemptResale?: boolean;
  readonly [extra: string]: unknown;
}

/** One recorded taxable purchase. */
export interface PurchaseRecord {
  readonly purchaseId: string;
  readonly date: string;
  readonly destinationState: string;
  readonly parish?: string;
  readonly domicileCode?: string;
  readonly amountCents: number;
  readonly taxPaidCents: number;
  readonly productCategory?: ProductCategory;
  readonly taxability?: ProductCategory;
  readonly [extra: string]: unknown;
}

/** One state or parish registration on a client file. */
export interface ClientRegistration {
  readonly state: string;
  readonly accountNumber?: string;
  readonly parish?: string;
  readonly [extra: string]: unknown;
}

/** Saved return snapshot. Drafts stay editable; filed returns are immutable. */
export interface FiledReturn {
  readonly periodKey: string;
  readonly taxYear: number;
  readonly frequency: FilingFrequency;
  readonly filedAt: string;
  readonly immutable: boolean;
  readonly status?: 'draft' | 'filed';
  readonly worksheet: unknown;
  readonly [extra: string]: unknown;
}

/** schemaVersion 1 client sales-tax file. */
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
