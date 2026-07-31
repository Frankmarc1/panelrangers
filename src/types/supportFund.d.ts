import { DocumentReference, Timestamp } from 'firebase/firestore';

export type SupportRequestStatus =
  | 'SOLICITADO'
  | 'EN_REVISION'
  | 'APROBADO'
  | 'RECHAZADO'
  | 'COMPLETADO';

export type SupportAgreementStatus =
  | 'ACTIVO'
  | 'AL_DIA'
  | 'EN_ATRASO'
  | 'OBSERVADO'
  | 'COMPLETADO'
  | 'CERRADO';

export type DailyReturnStatus =
  | 'PENDIENTE'
  | 'EN_REVISION'
  | 'VERIFICADO'
  | 'OBSERVADO';

export interface SupportRequest {
  id: string;
  applicantUid: string;
  applicantType: 'RANGER';
  applicantName: string;
  applicantDni: string;
  applicantPhone: string;
  applicantPhoto: string;
  rangerRef: DocumentReference | null;
  agencyRef: DocumentReference | null;
  requestedAmount: number;
  availableAmountSnapshot?: number;
  eligibilityTotalDeliveriesSnapshot?: number;
  eligibilityTotalReportValueSnapshot?: number;
  eligibilityBaseAmountSnapshot?: number;
  eligibilityPeriodStartSnapshot?: Timestamp | Date | null;
  eligibilityPeriodEndSnapshot?: Timestamp | Date | null;
  eligibilityCalculatedAtSnapshot?: Timestamp | Date | null;
  eligibilityPercentageSnapshot?: number;
  eligibilityCalculatedByUidSnapshot?: string | null;
  eligibilityCalculatedByNameSnapshot?: string | null;
  reason: string;
  guaranteeType: string;
  guaranteeDescription: string;
  guaranteeImageUrl: string;
  preferredMethod: string;
  yapeNumber: string;
  status: SupportRequestStatus;
  adminObservation: string;
  searchTerms: string[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  reviewedAt: Timestamp | null;
  reviewedBy: DocumentReference | null;
}

export interface SupportAgreement {
  id: string;
  requestId: string;
  applicantUid: string;
  applicantType: 'RANGER';
  applicantName: string;
  applicantDni: string;
  applicantPhone: string;
  rangerRef: DocumentReference | null;
  agencyRef: DocumentReference | null;
  approvedAmount: number;
  serviceFeePercent: number;
  totalReturnAmount: number;
  totalReturned: number;
  pendingReturnAmount: number;
  days: number;
  scheduleType: 'FIJO' | 'DECRECIENTE';
  status: SupportAgreementStatus;
  startDate: Timestamp | null;
  endDate: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DailyReturn {
  id: string;
  agreementId: string;
  dayNumber: number;
  dueDate: Timestamp | null;
  amount: number;
  status: DailyReturnStatus;
  proofImageUrl: string;
  operationCode: string;
  userComment: string;
  adminObservation: string;
  uploadedAt: Timestamp | null;
  verifiedAt: Timestamp | null;
  verifiedBy: DocumentReference | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}
