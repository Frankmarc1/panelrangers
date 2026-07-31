export type UnknownRecord = Record<string, any>;

export interface ApprovalReferenceSet {
  motorizedRef: unknown;
  agencyRef: unknown;
  masterRef: unknown;
  phaseRef: unknown;
}

export interface ApprovalTimestampSet {
  timeUpdate: unknown;
  updatedAt: unknown;
  approvedAt: unknown;
  reviewedAt: unknown;
  documentReviewedAt: unknown;
}

export interface ApprovalBuildOptions {
  uid: string;
  references: ApprovalReferenceSet;
  timestamps: ApprovalTimestampSet;
  reviewedBy: unknown;
  percentage?: number;
  rangerType?: string;
  phoneSearch?: string;
}

export interface ApprovalPlanInput {
  uid: string;
  subscriptionExists: boolean;
  subscriptionData?: UnknownRecord;
  motorizedExists: boolean;
  accountExists: boolean;
  buildOptions: Omit<ApprovalBuildOptions, 'uid'>;
}

export interface ApprovalTransactionPlan {
  motorizedData: UnknownRecord;
  accountUpdate: UnknownRecord;
  deleteSubscription: true;
}

export const REQUIRED_SUBSCRIPTION_FIELDS = [
  { path: 'profile.dni', label: 'DNI' },
  { path: 'profile.name', label: 'nombre' },
  { path: 'profile.lastName', label: 'apellido' },
  { path: 'profile.img', label: 'selfie de perfil' },
  { path: 'phone', label: 'celular' },
  { path: 'movilidad.tipo', label: 'tipo de movilidad' },
  { path: 'movilidad.marca', label: 'marca' },
  { path: 'movilidad.modelo', label: 'modelo' },
  { path: 'movilidad.color', label: 'color' },
  { path: 'movilidad.placa', label: 'placa' },
  { path: 'documents.dni.frontUrl', label: 'DNI frontal' },
  { path: 'documents.dni.backUrl', label: 'DNI posterior' },
  {
    path: 'documents.tarjetaPropiedad.imageUrl',
    label: 'tarjeta de propiedad',
  },
  { path: 'documents.brevete.frontUrl', label: 'brevete frontal' },
  { path: 'documents.brevete.backUrl', label: 'brevete posterior' },
  { path: 'documents.soat.imageUrl', label: 'SOAT' },
  { path: 'documents.selfie.imageUrl', label: 'selfie' },
] as const;

const APPROVABLE_STATUS = 'PENDING_REVIEW';
const APPROVED_STATUS = 'APPROVED';
const DEFAULT_PERCENTAGE = 30;
const DEFAULT_RANGER_TYPE = 'comision';
const DEFAULT_RATING = 5;

const DOCUMENT_KEYS = [
  'dni',
  'tarjetaPropiedad',
  'brevete',
  'soat',
  'selfie',
] as const;

const DOCUMENT_LABELS: Record<typeof DOCUMENT_KEYS[number], string> = {
  dni: 'DNI',
  tarjetaPropiedad: 'tarjeta de propiedad',
  brevete: 'brevete',
  soat: 'SOAT',
  selfie: 'selfie',
};

export const getValueByPath = (
  source: UnknownRecord | undefined,
  path: string
): any => {
  return path
    .split('.')
    .reduce<any>(
      (current, key) =>
        current && typeof current === 'object' ? current[key] : undefined,
      source
    );
};

const isPlainObject = (value: unknown): value is UnknownRecord => {
  if (!value || typeof value !== 'object') return false;

  const prototype = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
};

export const clonePreservingFirestoreValues = (value: any): any => {
  if (Array.isArray(value)) {
    return value.map((item) => clonePreservingFirestoreValues(item));
  }

  if (isPlainObject(value)) {
    return Object.keys(value).reduce<UnknownRecord>((result, key) => {
      result[key] = clonePreservingFirestoreValues(value[key]);
      return result;
    }, {});
  }

  return value;
};

const hasRequiredValue = (value: unknown): boolean => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;

  return true;
};

const toValidNumber = (
  value: unknown,
  fallback: number,
  options: { allowZero?: boolean } = {}
): number => {
  const numberValue = Number(value);
  const minValue = options.allowZero ? 0 : Number.MIN_VALUE;

  return Number.isFinite(numberValue) && numberValue >= minValue
    ? numberValue
    : fallback;
};

const normalizeRangerType = (value: unknown): string => {
  if (typeof value !== 'string') return DEFAULT_RANGER_TYPE;

  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : DEFAULT_RANGER_TYPE;
};

export const validateSubscriptionData = (
  subscriptionData: UnknownRecord
): string[] => {
  return REQUIRED_SUBSCRIPTION_FIELDS.filter(
    (field) => !hasRequiredValue(getValueByPath(subscriptionData, field.path))
  ).map((field) => field.label);
};

export const getPendingCorrectionDocuments = (
  subscriptionData: UnknownRecord
): string[] => {
  return DOCUMENT_KEYS.filter((key) => {
    const pendingCorrection = getValueByPath(
      subscriptionData,
      `documents.${key}.pendingCorrection`
    );

    return (
      isPlainObject(pendingCorrection) &&
      pendingCorrection.status === 'PENDING_REVIEW'
    );
  }).map((key) => DOCUMENT_LABELS[key]);
};

const approveDocument = (
  documentData: unknown,
  reviewedAt: unknown
): UnknownRecord => ({
  ...(isPlainObject(documentData)
    ? clonePreservingFirestoreValues(documentData)
    : {}),
  status: APPROVED_STATUS,
  reviewedAt,
  rejectionReason: '',
});

const buildApprovedDocuments = (
  documents: unknown,
  reviewedAt: unknown
): UnknownRecord => {
  const approvedDocuments = isPlainObject(documents)
    ? clonePreservingFirestoreValues(documents)
    : {};

  DOCUMENT_KEYS.forEach((key) => {
    approvedDocuments[key] = approveDocument(approvedDocuments[key], reviewedAt);
  });

  return approvedDocuments;
};

const buildInitialVerygo = (source: unknown): UnknownRecord => ({
  ...(isPlainObject(source) ? clonePreservingFirestoreValues(source) : {}),
  pedidosActivos: [],
  pedidos_activos: [],
  activeOrders: [],
});

export const buildApprovedMotorizedData = (
  subscriptionData: UnknownRecord,
  options: ApprovalBuildOptions
): UnknownRecord => {
  const approvedData = clonePreservingFirestoreValues(subscriptionData);
  const percentage = toValidNumber(options.percentage, DEFAULT_PERCENTAGE);
  const existingRating = toValidNumber(
    approvedData.calificacion,
    DEFAULT_RATING
  );

  approvedData.id = options.uid;
  approvedData.thisRef = options.references.motorizedRef;
  approvedData.reference_agencia = options.references.agencyRef;
  approvedData.reference_master = options.references.masterRef;
  approvedData.reference_fase = options.references.phaseRef;
  approvedData.activo = true;
  approvedData.conectado = false;
  approvedData.very = true;
  approvedData.status = 'ENABLED';
  approvedData.porcentaje = percentage;
  approvedData.tipo_ranger = normalizeRangerType(options.rangerType);
  approvedData.calificacion = existingRating;
  approvedData.timeUpdate = options.timestamps.timeUpdate;
  approvedData.updated_at = options.timestamps.updatedAt;
  approvedData.puntos_acumulados = toValidNumber(
    approvedData.puntos_acumulados,
    0,
    { allowZero: true }
  );
  approvedData.puntos_permanentes = toValidNumber(
    approvedData.puntos_permanentes,
    0,
    { allowZero: true }
  );
  approvedData.medallas = Array.isArray(approvedData.medallas)
    ? clonePreservingFirestoreValues(approvedData.medallas)
    : [];
  approvedData.verygo = buildInitialVerygo(approvedData.verygo);
  approvedData.documents = buildApprovedDocuments(
    approvedData.documents,
    options.timestamps.documentReviewedAt
  );
  approvedData.registration = {
    ...(isPlainObject(approvedData.registration)
      ? clonePreservingFirestoreValues(approvedData.registration)
      : {}),
    approvedAt: options.timestamps.approvedAt,
    reviewedAt: options.timestamps.reviewedAt,
    reviewedBy: options.reviewedBy,
    currentStep: 'APPROVED',
  };

  if (options.phoneSearch) {
    approvedData.phoneSearch = options.phoneSearch;
  }

  return approvedData;
};

export const buildAccountUpdateData = (
  uid: string,
  motorizedRef: unknown,
  timeUpdate: unknown
): UnknownRecord => ({
  uid,
  typeUser: 'ranger',
  status: true,
  referenceProfile: motorizedRef,
  timeUpdate,
});

export const createApprovedRangerTransactionPlan = (
  input: ApprovalPlanInput
): ApprovalTransactionPlan => {
  if (!input.subscriptionExists) {
    if (input.motorizedExists) {
      throw new Error('El Ranger ya fue aprobado anteriormente.');
    }

    throw new Error('No existe la solicitud seleccionada.');
  }

  if (!input.subscriptionData) {
    throw new Error('La solicitud no tiene información para aprobar.');
  }

  if (input.subscriptionData.status !== APPROVABLE_STATUS) {
    throw new Error('La solicitud no está pendiente de revisión.');
  }

  if (input.motorizedExists) {
    throw new Error('Ya existe un Ranger definitivo con este UID.');
  }

  if (!input.accountExists) {
    throw new Error('No existe una cuenta asociada a este Ranger.');
  }

  const missingFields = validateSubscriptionData(input.subscriptionData);

  if (missingFields.length > 0) {
    throw new Error(`Faltan datos obligatorios: ${missingFields.join(', ')}.`);
  }

  const pendingCorrectionDocuments = getPendingCorrectionDocuments(
    input.subscriptionData
  );

  if (pendingCorrectionDocuments.length > 0) {
    throw new Error(
      `Hay correcciones pendientes de revisar: ${pendingCorrectionDocuments.join(
        ', '
      )}.`
    );
  }

  const motorizedData = buildApprovedMotorizedData(input.subscriptionData, {
    ...input.buildOptions,
    uid: input.uid,
  });

  return {
    motorizedData,
    accountUpdate: buildAccountUpdateData(
      input.uid,
      input.buildOptions.references.motorizedRef,
      input.buildOptions.timestamps.timeUpdate
    ),
    deleteSubscription: true,
  };
};
