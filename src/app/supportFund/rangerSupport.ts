import type { Timestamp } from 'firebase/firestore';

import { currencyFormat } from '../../components/Utils/formatNumbers';

type FirestoreDateValue =
  | Timestamp
  | Date
  | { seconds?: number; toDate?: () => Date; toMillis?: () => number }
  | string
  | number
  | null
  | undefined;

export type SupportCalculationState = 'AVAILABLE' | 'ZERO' | 'PENDING';

export interface SupportSnapshotLike {
  requestedAmount?: number | null;
  availableAmountSnapshot?: number | null;
}

export const toSafeNumber = (value: unknown, fallback = 0): number => {
  const numberValue = Number(value);

  return Number.isFinite(numberValue) ? numberValue : fallback;
};

export const formatPen = (value: unknown): string =>
  currencyFormat(toSafeNumber(value)).replace(/\u00a0/g, ' ');

export const formatOptionalPen = (value: unknown): string => {
  if (value === null || value === undefined) return '-';
  const numberValue = Number(value);

  return Number.isFinite(numberValue) ? formatPen(numberValue) : '-';
};

export const toSafeDate = (value: FirestoreDateValue): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const date = value.toDate();
      return Number.isNaN(date.getTime()) ? null : date;
    }

    if (typeof value.seconds === 'number') {
      const date = new Date(value.seconds * 1000);
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }

  const date = new Date(value as string | number);

  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatSupportDate = (value: FirestoreDateValue): string => {
  const date = toSafeDate(value);
  if (!date) return '-';

  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
};

export const formatSupportDateTime = (value: FirestoreDateValue): string => {
  const date = toSafeDate(value);
  if (!date) return '-';

  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
};

export const formatSupportPeriod = (
  start: FirestoreDateValue,
  end: FirestoreDateValue
): string => {
  const formattedStart = formatSupportDate(start);
  const formattedEnd = formatSupportDate(end);

  if (formattedStart === '-' && formattedEnd === '-') return '-';

  return `${formattedStart} al ${formattedEnd}`;
};

export const formatSupportPercentage = (value: unknown): string => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return '-';

  return `${Number.isInteger(numberValue) ? numberValue : numberValue.toFixed(2)}%`;
};

export const getSupportCalculationState = (support?: {
  availableAmount?: number | null;
  eligibility?: { calculatedAt?: FirestoreDateValue } | null;
} | null): SupportCalculationState => {
  const calculatedAt = support?.eligibility?.calculatedAt;

  if (!toSafeDate(calculatedAt)) return 'PENDING';

  return toSafeNumber(support?.availableAmount) > 0 ? 'AVAILABLE' : 'ZERO';
};

export const getSupportCalculationLabel = (
  state: SupportCalculationState
): string => {
  if (state === 'AVAILABLE') return 'Disponible';
  if (state === 'ZERO') return 'Sin monto disponible';

  return 'Pendiente de cálculo';
};

export const hasAvailabilitySnapshot = (
  request: SupportSnapshotLike
): boolean =>
  request.availableAmountSnapshot !== undefined &&
  request.availableAmountSnapshot !== null &&
  Number.isFinite(Number(request.availableAmountSnapshot));

export const isRequestedAmountWithinSnapshot = (
  request: SupportSnapshotLike
): boolean | null => {
  if (!hasAvailabilitySnapshot(request)) return null;

  return (
    toSafeNumber(request.requestedAmount) <=
    toSafeNumber(request.availableAmountSnapshot)
  );
};

export const validateSupportApprovalAmount = ({
  approvedAmount,
  requestedAmount,
  availableAmountSnapshot,
}: {
  approvedAmount: number;
  requestedAmount?: number | null;
  availableAmountSnapshot?: number | null;
}): string | null => {
  if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
    return 'Ingresa un monto aprobado válido.';
  }

  if (approvedAmount > toSafeNumber(requestedAmount)) {
    return 'El monto aprobado no puede superar el monto solicitado.';
  }

  if (
    availableAmountSnapshot !== undefined &&
    availableAmountSnapshot !== null &&
    Number.isFinite(Number(availableAmountSnapshot)) &&
    approvedAmount > Number(availableAmountSnapshot)
  ) {
    return 'El monto aprobado no puede superar el monto disponible registrado en la solicitud.';
  }

  return null;
};

export const getSuggestedSupportApprovalAmount = (
  request: SupportSnapshotLike
): number => {
  const requestedAmount = toSafeNumber(request.requestedAmount);

  if (!hasAvailabilitySnapshot(request)) return requestedAmount;

  return Math.min(requestedAmount, toSafeNumber(request.availableAmountSnapshot));
};
