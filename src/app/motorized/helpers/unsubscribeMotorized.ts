import { getFunctions, httpsCallable } from 'firebase/functions';
import toast from 'react-hot-toast';
import { db_client } from '../../../firebase/client';

const pendingReversals = new Set<string>();
const reversalOperations = new Map<string, string>();

export const unsubscribeMotorized = async (id: string): Promise<boolean> => {
  if (pendingReversals.has(id)) return false;
  const reason = window.prompt('Motivo para retornar esta cuenta a revisión de suscripción');
  if (!reason?.trim()) return false;
  if (!reversalOperations.has(id)) reversalOperations.set(id, crypto.randomUUID());
  pendingReversals.add(id);
  try {
    const revert = httpsCallable(getFunctions(db_client.app, 'us-central1'), 'revertRangerAcademySubscription');
    await revert({ uid: id, reason: reason.trim(), operationId: reversalOperations.get(id) });
    reversalOperations.delete(id);
    toast.success('Cuenta trasladada a revisión de suscripción.');
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'No se pudo retornar la cuenta a revisión.');
    return false;
  } finally {
    pendingReversals.delete(id);
  }
};
