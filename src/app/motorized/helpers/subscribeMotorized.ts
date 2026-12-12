import { getFunctions, httpsCallable } from 'firebase/functions';
import toast from 'react-hot-toast';
import { auth_client, db_client } from '../../../firebase/client';

export interface SubscribeMotorizedConfig {
  agencyId?: string;
  phaseId?: string;
  percentage?: number;
  rangerType?: string;
}

const approvingSubscriptionIds = new Set<string>();
const approvalOperations = new Map<string, string>();

export const subscribeMotorized = async (
  id: string,
  config: SubscribeMotorizedConfig
): Promise<boolean> => {
  const uid = id.trim();
  if (!uid || !auth_client.currentUser) {
    toast.error('Inicia sesión y selecciona una suscripción válida.');
    return false;
  }
  if (approvingSubscriptionIds.has(uid)) return false;
  if (!approvalOperations.has(uid)) approvalOperations.set(uid, crypto.randomUUID());
  approvingSubscriptionIds.add(uid);
  try {
    const approve = httpsCallable(getFunctions(db_client.app, 'us-central1'), 'approveRangerAcademySubscription');
    await approve({
      uid,
      operationId: approvalOperations.get(uid),
      agencyId: config.agencyId || null,
      phaseId: config.phaseId || null,
      percentage: config.percentage ?? 30,
      contractType: config.rangerType || 'comision',
    });
    approvalOperations.delete(uid);
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'No se pudo completar la aprobación.');
    return false;
  } finally {
    approvingSubscriptionIds.delete(uid);
  }
};
