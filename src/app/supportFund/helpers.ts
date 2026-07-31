import { Timestamp } from 'firebase/firestore';

import { DailyReturn } from '../../types/supportFund';

export interface ScheduleEntry {
  dayNumber: number;
  dueDate: Timestamp;
  amount: number;
}

export const ACTIVE_AGREEMENT_STATUSES = new Set([
  'ACTIVO',
  'AL_DIA',
  'EN_ATRASO',
  'OBSERVADO',
]);

export const toCents = (value: number): number => Math.round(value * 100);

export const fromCents = (value: number): number => value / 100;

export const calculateTotalReturnCents = (
  approvedAmount: number,
  serviceFeePercent: number
): number => {
  const approvedCents = toCents(approvedAmount);

  return Math.round((approvedCents * (100 + serviceFeePercent)) / 100);
};

const addDays = (date: Date, days: number): Date => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

export const parseLocalDate = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
};

export const buildSchedule = (
  totalCents: number,
  days: number,
  scheduleType: 'FIJO' | 'DECRECIENTE',
  startDate: Date
): ScheduleEntry[] => {
  if (!Number.isInteger(days) || days < 1) return [];

  let amounts: number[] = [];

  if (scheduleType === 'FIJO') {
    const baseAmount = Math.floor(totalCents / days);
    const remainder = totalCents - baseAmount * days;
    amounts = Array.from(
      { length: days },
      (_, index) => baseAmount + (index < remainder ? 1 : 0)
    );
  } else {
    const weightSum = (days * (days + 1)) / 2;
    let assignedCents = 0;

    amounts = Array.from({ length: days }, (_, index) => {
      if (index === days - 1) return totalCents - assignedCents;

      const weight = days - index;
      const amount = Math.min(
        Math.round((totalCents * weight) / weightSum),
        totalCents - assignedCents
      );
      assignedCents += amount;
      return amount;
    });
  }

  return amounts.map((amount, index) => ({
    dayNumber: index + 1,
    dueDate: Timestamp.fromDate(addDays(startDate, index)),
    amount: fromCents(amount),
  }));
};

export const getNextReturn = (
  dailyReturns: DailyReturn[]
): DailyReturn | null =>
  [...dailyReturns]
    .filter((item) => item.status !== 'VERIFICADO')
    .sort((a, b) => a.dayNumber - b.dayNumber)[0] || null;
