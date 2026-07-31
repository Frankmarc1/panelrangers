import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';

import { db_client } from '../../../firebase/client';

export const RANGER_DISABLED_STATUSES = [
  'DISABLED',
  'INACTIVO',
  'BLOQUEADO',
] as const;

export type RangerDisabledStatus = typeof RANGER_DISABLED_STATUSES[number];
export type RangerAccessStatus = 'ENABLED' | RangerDisabledStatus;

export const isRangerSupportEnabled = (
  activo: unknown,
  status: unknown
): boolean => activo === true && status === 'ENABLED';

export const buildRangerProfileAccessUpdate = (status: RangerAccessStatus) => {
  const timestamp = serverTimestamp();

  return {
    activo: status === 'ENABLED',
    status,
    timeUpdate: timestamp,
    updated_at: timestamp,
  };
};

export const updateRangerProfileAccess = async (
  rangerId: string,
  status: RangerAccessStatus
) => {
  const trimmedId = rangerId.trim();

  if (!trimmedId) throw new Error('No se encontró el ID del Ranger.');

  await updateDoc(
    doc(db_client, 'users_motorizados', trimmedId),
    buildRangerProfileAccessUpdate(status)
  );
};
