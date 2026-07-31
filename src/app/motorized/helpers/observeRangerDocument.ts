import {
  deleteField,
  doc,
  DocumentReference,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';

import { auth_client, db_client } from '../../../firebase/client';

export type RangerDocumentKey =
  | 'dni'
  | 'tarjetaPropiedad'
  | 'brevete'
  | 'soat'
  | 'selfie';

export type RangerDocumentOwner = 'SUBSCRIPTION' | 'MOTORIZED';

export type RangerDocumentEditContext = 'REGISTRATION' | 'PROFILE';

interface BuildObservationUpdateParams {
  documentKey: RangerDocumentKey;
  reason: string;
  editContext: RangerDocumentEditContext;
  adminReference: DocumentReference | null;
  timestamp: unknown;
  owner: RangerDocumentOwner;
}

interface ObserveRangerDocumentParams {
  uid: string;
  documentKey: RangerDocumentKey;
  reason: string;
  owner: RangerDocumentOwner;
}

interface ReviewPendingCorrectionParams {
  uid: string;
  documentKey: RangerDocumentKey;
  owner: RangerDocumentOwner;
}

interface ObservePendingCorrectionParams extends ReviewPendingCorrectionParams {
  reason: string;
}

const OBSERVED_STATUS = 'OBSERVED';
const PENDING_REVIEW_STATUS = 'PENDING_REVIEW';
const APPROVED_STATUS = 'APPROVED';
const REJECTED_STATUS = 'REJECTED';

const DOCUMENT_KEYS: RangerDocumentKey[] = [
  'dni',
  'tarjetaPropiedad',
  'brevete',
  'soat',
  'selfie',
];

const DOCUMENT_URL_FIELDS: Record<RangerDocumentKey, string[]> = {
  dni: ['frontUrl', 'backUrl'],
  tarjetaPropiedad: ['imageUrl'],
  brevete: ['frontUrl', 'backUrl'],
  soat: ['imageUrl'],
  selfie: ['imageUrl'],
};

const REQUIRED_PENDING_URL_FIELDS: Record<RangerDocumentKey, string[]> = {
  dni: ['frontUrl', 'backUrl'],
  tarjetaPropiedad: ['imageUrl'],
  brevete: ['frontUrl', 'backUrl'],
  soat: ['imageUrl'],
  selfie: ['imageUrl'],
};

const getAdminReference = (): DocumentReference | null => {
  const uid = auth_client.currentUser?.uid;

  return uid ? doc(db_client, 'rangers_masters', uid) : null;
};

const isRecord = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const hasValue = (value: unknown): boolean => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;

  return true;
};

const getDocuments = (data: Record<string, any>) =>
  isRecord(data.documents) ? data.documents : {};

const hasPendingCorrection = (documentData: unknown): boolean =>
  isRecord(documentData) &&
  isRecord(documentData.pendingCorrection) &&
  documentData.pendingCorrection.status === PENDING_REVIEW_STATUS;

const hasObservedDocument = (documentData: unknown): boolean =>
  isRecord(documentData) && documentData.status === OBSERVED_STATUS;

const getRequiredMissingPendingFields = (
  documentKey: RangerDocumentKey,
  pendingCorrection: Record<string, any>
): string[] =>
  REQUIRED_PENDING_URL_FIELDS[documentKey].filter(
    (field) => !hasValue(pendingCorrection[field])
  );

const getTargetRef = (uid: string, owner: RangerDocumentOwner) =>
  owner === 'MOTORIZED'
    ? doc(db_client, 'users_motorizados', uid)
    : doc(db_client, 'suscripciones', uid);

const buildReviewAggregateUpdate = ({
  documents,
  owner,
  timestamp,
  forceObserved,
}: {
  documents: Record<string, any>;
  owner: RangerDocumentOwner;
  timestamp: unknown;
  forceObserved?: boolean;
}) => {
  const hasPending = DOCUMENT_KEYS.some((key) =>
    hasPendingCorrection(documents[key])
  );
  const hasObserved = forceObserved || DOCUMENT_KEYS.some((key) =>
    hasObservedDocument(documents[key])
  );
  const update: Record<string, unknown> = {
    'documentsReview.updatedAt': timestamp,
  };

  if (owner === 'MOTORIZED') {
    update.status = 'ENABLED';

    if (hasObserved) {
      update['profileReview.status'] = OBSERVED_STATUS;
      update['profileReview.requiresDocumentUpload'] = true;
      update['documentsReview.status'] = OBSERVED_STATUS;
      update['documentsReview.hasObservedDocuments'] = true;
    } else if (hasPending) {
      update['profileReview.status'] = PENDING_REVIEW_STATUS;
      update['profileReview.requiresDocumentUpload'] = false;
      update['documentsReview.status'] = PENDING_REVIEW_STATUS;
      update['documentsReview.hasObservedDocuments'] = false;
    } else {
      update.activo = true;
      update.status = 'ENABLED';
      update['profileReview.status'] = APPROVED_STATUS;
      update['profileReview.requiresDocumentUpload'] = false;
      update['documentsReview.status'] = APPROVED_STATUS;
      update['documentsReview.hasObservedDocuments'] = false;
    }

    return update;
  }

  if (hasObserved) {
    update.status = OBSERVED_STATUS;
    update['registration.requiresDocumentUpload'] = true;
    update['registration.currentStep'] = 'DOCUMENTS_OBSERVED';
    update['documentsReview.status'] = OBSERVED_STATUS;
    update['documentsReview.hasObservedDocuments'] = true;
  } else {
    update.status = PENDING_REVIEW_STATUS;
    update['registration.requiresDocumentUpload'] = false;
    update['registration.currentStep'] = PENDING_REVIEW_STATUS;
    update['documentsReview.status'] = hasPending
      ? PENDING_REVIEW_STATUS
      : APPROVED_STATUS;
    update['documentsReview.hasObservedDocuments'] = false;
  }

  return update;
};

export const buildApprovePendingCorrectionUpdate = ({
  currentData,
  documentKey,
  owner,
  timestamp,
  adminReference,
  deleteValue,
}: {
  currentData: Record<string, any>;
  documentKey: RangerDocumentKey;
  owner: RangerDocumentOwner;
  timestamp: unknown;
  adminReference: DocumentReference | null;
  deleteValue: unknown;
}) => {
  const documents = getDocuments(currentData);
  const documentData = isRecord(documents[documentKey])
    ? documents[documentKey]
    : {};
  const pendingCorrection = isRecord(documentData.pendingCorrection)
    ? documentData.pendingCorrection
    : {};

  if (documentData.status !== PENDING_REVIEW_STATUS) {
    throw new Error('El documento no está pendiente de revisión.');
  }

  if (pendingCorrection.status !== PENDING_REVIEW_STATUS) {
    throw new Error('La corrección no está pendiente de revisión.');
  }

  const missingFields = getRequiredMissingPendingFields(
    documentKey,
    pendingCorrection
  );

  if (missingFields.length > 0) {
    throw new Error(`La corrección no tiene: ${missingFields.join(', ')}.`);
  }

  const nextDocuments = {
    ...documents,
    [documentKey]: {
      ...documentData,
      status: APPROVED_STATUS,
      pendingCorrection: undefined,
    },
  };
  const basePath = `documents.${documentKey}`;
  const updateData: Record<string, unknown> = {
    [`${basePath}.status`]: APPROVED_STATUS,
    [`${basePath}.reviewStatus`]: APPROVED_STATUS,
    [`${basePath}.requiresUpload`]: false,
    [`${basePath}.canEdit`]: false,
    [`${basePath}.adminObservation`]: '',
    [`${basePath}.observationReason`]: '',
    [`${basePath}.rejectionReason`]: '',
    [`${basePath}.uploadedAt`]: pendingCorrection.uploadedAt || null,
    [`${basePath}.reviewedAt`]: timestamp,
    [`${basePath}.updatedAt`]: timestamp,
    [`${basePath}.reviewedBy`]: adminReference,
    [`${basePath}.pendingCorrection`]: deleteValue,
    updated_at: timestamp,
    timeUpdate: timestamp,
    ...buildReviewAggregateUpdate({
      documents: nextDocuments,
      owner,
      timestamp,
    }),
  };

  DOCUMENT_URL_FIELDS[documentKey].forEach((field) => {
    if (hasValue(pendingCorrection[field])) {
      updateData[`${basePath}.${field}`] = pendingCorrection[field];
    }
  });

  if (documentKey === 'selfie' && hasValue(pendingCorrection.imageUrl)) {
    updateData['profile.img'] = pendingCorrection.imageUrl;
  }

  return updateData;
};

export const buildRejectPendingCorrectionUpdate = ({
  currentData,
  documentKey,
  owner,
  reason,
  timestamp,
  adminReference,
}: {
  currentData: Record<string, any>;
  documentKey: RangerDocumentKey;
  owner: RangerDocumentOwner;
  reason: string;
  timestamp: unknown;
  adminReference: DocumentReference | null;
}) => {
  const documents = getDocuments(currentData);
  const documentData = isRecord(documents[documentKey])
    ? documents[documentKey]
    : {};
  const pendingCorrection = isRecord(documentData.pendingCorrection)
    ? documentData.pendingCorrection
    : {};
  const trimmedReason = reason.trim();

  if (!trimmedReason) {
    throw new Error('Ingresa una observación para el Ranger.');
  }

  if (pendingCorrection.status !== PENDING_REVIEW_STATUS) {
    throw new Error('La corrección no está pendiente de revisión.');
  }

  const editContext: RangerDocumentEditContext =
    owner === 'MOTORIZED' ? 'PROFILE' : 'REGISTRATION';
  const nextDocuments = {
    ...documents,
    [documentKey]: {
      ...documentData,
      status: OBSERVED_STATUS,
      pendingCorrection: {
        ...pendingCorrection,
        status: REJECTED_STATUS,
      },
    },
  };
  const basePath = `documents.${documentKey}`;

  return {
    [`${basePath}.status`]: OBSERVED_STATUS,
    [`${basePath}.reviewStatus`]: OBSERVED_STATUS,
    [`${basePath}.requiresUpload`]: true,
    [`${basePath}.canEdit`]: true,
    [`${basePath}.adminObservation`]: trimmedReason,
    [`${basePath}.observationReason`]: trimmedReason,
    [`${basePath}.rejectionReason`]: trimmedReason,
    [`${basePath}.editContext`]: editContext,
    [`${basePath}.reviewedAt`]: timestamp,
    [`${basePath}.updatedAt`]: timestamp,
    [`${basePath}.reviewedBy`]: adminReference,
    [`${basePath}.pendingCorrection.status`]: REJECTED_STATUS,
    updated_at: timestamp,
    timeUpdate: timestamp,
    ...buildReviewAggregateUpdate({
      documents: nextDocuments,
      owner,
      timestamp,
      forceObserved: true,
    }),
  };
};

export const buildDocumentObservationUpdate = ({
  documentKey,
  reason,
  editContext,
  adminReference,
  timestamp,
  owner,
}: BuildObservationUpdateParams) => {
  const basePath = `documents.${documentKey}`;
  const trimmedReason = reason.trim();
  const updateData: Record<string, unknown> = {
    [`${basePath}.status`]: OBSERVED_STATUS,
    [`${basePath}.reviewStatus`]: OBSERVED_STATUS,
    [`${basePath}.requiresUpload`]: true,
    [`${basePath}.canEdit`]: true,
    [`${basePath}.adminObservation`]: trimmedReason,
    [`${basePath}.observationReason`]: trimmedReason,
    [`${basePath}.rejectionReason`]: trimmedReason,
    [`${basePath}.observedAt`]: timestamp,
    [`${basePath}.reviewedAt`]: timestamp,
    [`${basePath}.observedBy`]: adminReference,
    [`${basePath}.reviewedBy`]: adminReference,
    [`${basePath}.editContext`]: editContext,
    [`${basePath}.lastAction`]: OBSERVED_STATUS,
    'documentsReview.status': OBSERVED_STATUS,
    'documentsReview.hasObservedDocuments': true,
    'documentsReview.context': editContext,
    'documentsReview.editFrom': editContext,
    'documentsReview.lastObservedDocument': documentKey,
    'documentsReview.lastObservation': trimmedReason,
    'documentsReview.updatedAt': timestamp,
    'documentsReview.updatedBy': adminReference,
    updated_at: timestamp,
    timeUpdate: timestamp,
  };

  if (owner === 'SUBSCRIPTION') {
    updateData.status = OBSERVED_STATUS;
    updateData['registration.currentStep'] = 'DOCUMENTS_OBSERVED';
    updateData['registration.requiresDocumentUpload'] = true;
    updateData['registration.reviewedAt'] = timestamp;
    updateData['registration.reviewedBy'] = adminReference;
    updateData['registration.lastObservedDocument'] = documentKey;
    updateData['registration.lastObservation'] = trimmedReason;
  } else {
    updateData['profileReview.status'] = OBSERVED_STATUS;
    updateData['profileReview.requiresDocumentUpload'] = true;
    updateData['profileReview.reviewedAt'] = timestamp;
    updateData['profileReview.reviewedBy'] = adminReference;
    updateData['profileReview.lastObservedDocument'] = documentKey;
    updateData['profileReview.lastObservation'] = trimmedReason;
  }

  return updateData;
};

export const observeRangerDocument = async ({
  uid,
  documentKey,
  reason,
  owner,
}: ObserveRangerDocumentParams) => {
  const trimmedUid = uid.trim();
  const trimmedReason = reason.trim();

  if (!trimmedUid) {
    throw new Error('No se encontró el UID del Ranger.');
  }

  if (!trimmedReason) {
    throw new Error('Ingresa una observación para el Ranger.');
  }

  const adminReference = getAdminReference();
  const timestamp = serverTimestamp();
  const editContext: RangerDocumentEditContext =
    owner === 'MOTORIZED' ? 'PROFILE' : 'REGISTRATION';
  const targetRef =
    owner === 'MOTORIZED'
      ? doc(db_client, 'users_motorizados', trimmedUid)
      : doc(db_client, 'suscripciones', trimmedUid);

  await updateDoc(
    targetRef,
    buildDocumentObservationUpdate({
      documentKey,
      reason: trimmedReason,
      editContext,
      adminReference,
      timestamp,
      owner,
    }) as Record<string, any>
  );

  console.info('Documento Ranger observado.', {
    uid: trimmedUid,
    owner,
    documentKey,
    adminUid: auth_client.currentUser?.uid || null,
    result: 'success',
  });
};

export const approveRangerDocumentCorrection = async ({
  uid,
  documentKey,
  owner,
}: ReviewPendingCorrectionParams) => {
  const trimmedUid = uid.trim();

  if (!trimmedUid) {
    throw new Error('No se encontró el UID del Ranger.');
  }

  const targetRef = getTargetRef(trimmedUid, owner);
  const adminReference = getAdminReference();

  await runTransaction(db_client, async (transaction) => {
    const snapshot = await transaction.get(targetRef);

    if (!snapshot.exists()) {
      throw new Error('No se encontró el registro del Ranger.');
    }

    const timestamp = serverTimestamp();
    const updateData = buildApprovePendingCorrectionUpdate({
      currentData: snapshot.data(),
      documentKey,
      owner,
      timestamp,
      adminReference,
      deleteValue: deleteField(),
    });

    transaction.update(targetRef, updateData as Record<string, any>);
  });

  console.info('Corrección de documento Ranger aprobada.', {
    uid: trimmedUid,
    owner,
    documentKey,
    adminUid: auth_client.currentUser?.uid || null,
    result: 'success',
  });
};

export const observePendingRangerDocumentCorrection = async ({
  uid,
  documentKey,
  owner,
  reason,
}: ObservePendingCorrectionParams) => {
  const trimmedUid = uid.trim();
  const trimmedReason = reason.trim();

  if (!trimmedUid) {
    throw new Error('No se encontró el UID del Ranger.');
  }

  if (!trimmedReason) {
    throw new Error('Ingresa una observación para el Ranger.');
  }

  const targetRef = getTargetRef(trimmedUid, owner);
  const adminReference = getAdminReference();

  await runTransaction(db_client, async (transaction) => {
    const snapshot = await transaction.get(targetRef);

    if (!snapshot.exists()) {
      throw new Error('No se encontró el registro del Ranger.');
    }

    const timestamp = serverTimestamp();
    const updateData = buildRejectPendingCorrectionUpdate({
      currentData: snapshot.data(),
      documentKey,
      owner,
      reason: trimmedReason,
      timestamp,
      adminReference,
    });

    transaction.update(targetRef, updateData as Record<string, any>);
  });

  console.info('Corrección de documento Ranger observada nuevamente.', {
    uid: trimmedUid,
    owner,
    documentKey,
    adminUid: auth_client.currentUser?.uid || null,
    result: 'success',
  });
};
