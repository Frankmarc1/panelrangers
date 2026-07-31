import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import toast from 'react-hot-toast';

import { auth_client, db_client } from '../../../firebase/client';
import { normalizePeruPhoneForSearch } from '../../../utils/phone';
import { createApprovedRangerTransactionPlan } from './approveSubscriptionData';

export interface SubscribeMotorizedConfig {
  agencyId: string;
  phaseId: string;
  percentage?: number;
  rangerType?: string;
}

const approvingSubscriptionIds = new Set<string>();

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'No se pudo completar la aprobación.';

export const subscribeMotorized = async (
  id: string,
  config: SubscribeMotorizedConfig
) => {
  const uid = id.trim();
  const adminUid = auth_client.currentUser?.uid || '';

  if (!uid) {
    toast.error('No se encontró el UID de la solicitud.');
    return false;
  }

  if (approvingSubscriptionIds.has(uid)) {
    toast.error('Esta solicitud ya se está aprobando.');
    return false;
  }

  if (!adminUid) {
    toast.error('No se encontró el administrador actual.');
    return false;
  }

  if (!config.agencyId) {
    toast.error('Selecciona una agencia antes de aprobar.');
    return false;
  }

  if (!config.phaseId) {
    toast.error('Selecciona una fase antes de aprobar.');
    return false;
  }

  approvingSubscriptionIds.add(uid);

  const subscriptionRef = doc(db_client, 'suscripciones', uid);
  const motorizedRef = doc(db_client, 'users_motorizados', uid);
  const accountRef = doc(db_client, 'accounts', 'rangers', 'account', uid);
  const agencyRef = doc(db_client, 'empresas_agencia', config.agencyId);
  const phaseRef = doc(db_client, 'fases', config.phaseId);
  const masterRef = doc(db_client, 'rangers_masters', adminUid);

  try {
    const [agencySnap, phaseSnap] = await Promise.all([
      getDoc(agencyRef),
      getDoc(phaseRef),
    ]);

    if (!agencySnap.exists()) {
      throw new Error('La agencia seleccionada no existe.');
    }

    if (!phaseSnap.exists()) {
      throw new Error('La fase seleccionada no existe.');
    }

    await runTransaction(db_client, async (transaction) => {
      const subscriptionSnap = await transaction.get(subscriptionRef);
      const motorizedSnap = await transaction.get(motorizedRef);
      const accountSnap = await transaction.get(accountRef);
      const subscriptionData = subscriptionSnap.exists()
        ? subscriptionSnap.data()
        : undefined;
      const timestamp = serverTimestamp();

      const plan = createApprovedRangerTransactionPlan({
        uid,
        subscriptionExists: subscriptionSnap.exists(),
        subscriptionData,
        motorizedExists: motorizedSnap.exists(),
        accountExists: accountSnap.exists(),
        buildOptions: {
          references: {
            motorizedRef,
            agencyRef,
            masterRef,
            phaseRef,
          },
          timestamps: {
            timeUpdate: timestamp,
            updatedAt: timestamp,
            approvedAt: timestamp,
            reviewedAt: timestamp,
            documentReviewedAt: timestamp,
          },
          reviewedBy: masterRef,
          percentage: config.percentage,
          rangerType: config.rangerType,
          phoneSearch: subscriptionData?.phone
            ? normalizePeruPhoneForSearch(String(subscriptionData.phone))
            : undefined,
        },
      });

      transaction.set(motorizedRef, plan.motorizedData);
      transaction.update(accountRef, plan.accountUpdate);

      if (plan.deleteSubscription) {
        transaction.delete(subscriptionRef);
      }
    });

    console.info('Aprobación de Ranger completada.', {
      uid,
      adminUid,
      result: 'success',
    });

    return true;
  } catch (error) {
    console.error('Error aprobando Ranger.', {
      uid,
      adminUid,
      result: 'error',
      message: getErrorMessage(error),
    });
    toast.error(getErrorMessage(error));
    return false;
  } finally {
    approvingSubscriptionIds.delete(uid);
  }
};
