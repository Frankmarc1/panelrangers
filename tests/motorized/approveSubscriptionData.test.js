const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const loadTsModule = (relativePath, customRequire = require) => {
  const helperPath = path.join(__dirname, relativePath);
  const source = fs.readFileSync(helperPath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2019,
      esModuleInterop: true,
    },
  });
  const helperModule = { exports: {} };

  new Function('require', 'module', 'exports', compiled.outputText)(
    customRequire,
    helperModule,
    helperModule.exports
  );

  return helperModule;
};

const helperModule = loadTsModule(
  '../../src/app/motorized/helpers/approveSubscriptionData.ts'
);
const observeHelperModule = loadTsModule(
  '../../src/app/motorized/helpers/observeRangerDocument.ts',
  (moduleName) => {
    if (moduleName === 'firebase/firestore') {
      return {
        deleteField: () => ({ __type: 'deleteField' }),
        doc: (_db, ...segments) => ({ path: segments.join('/') }),
        runTransaction: async (_db, callback) =>
          callback({
            get: async () => ({
              exists: () => false,
              data: () => ({}),
            }),
            update: () => undefined,
          }),
        serverTimestamp: () => timestamp,
        updateDoc: async () => undefined,
      };
    }

    if (moduleName.includes('firebase/client')) {
      return {
        auth_client: { currentUser: { uid: 'admin-1' } },
        db_client: {},
      };
    }

    return require(moduleName);
  }
);
const supportHelperModule = loadTsModule(
  '../../src/app/supportFund/rangerSupport.ts',
  (moduleName) => {
    if (moduleName.includes('formatNumbers')) {
      return {
        currencyFormat: (value) => `S/ ${Number(value).toFixed(2)}`,
      };
    }

    return require(moduleName);
  }
);

const {
  createApprovedRangerTransactionPlan,
  getPendingCorrectionDocuments,
  validateSubscriptionData,
} = helperModule.exports;
const {
  buildApprovePendingCorrectionUpdate,
  buildDocumentObservationUpdate,
  buildRejectPendingCorrectionUpdate,
} = observeHelperModule.exports;
const {
  formatPen,
  formatOptionalPen,
  formatSupportDate,
  formatSupportDateTime,
  getSuggestedSupportApprovalAmount,
  getSupportCalculationLabel,
  getSupportCalculationState,
  isRequestedAmountWithinSnapshot,
  toSafeDate,
  validateSupportApprovalAmount,
} = supportHelperModule.exports;

const refs = {
  motorizedRef: { path: 'users_motorizados/ranger-1' },
  agencyRef: { path: 'empresas_agencia/agency-1' },
  masterRef: { path: 'rangers_masters/admin-1' },
  phaseRef: { path: 'fases/enabled' },
};
const timestamp = { __type: 'serverTimestamp' };
const buildOptions = {
  references: refs,
  timestamps: {
    timeUpdate: timestamp,
    updatedAt: timestamp,
    approvedAt: timestamp,
    reviewedAt: timestamp,
    documentReviewedAt: timestamp,
  },
  reviewedBy: refs.masterRef,
  phoneSearch: '51999999999',
};

const baseSubscription = () => ({
  id: 'old-value',
  status: 'PENDING_REVIEW',
  thisRef: { path: 'suscripciones/ranger-1' },
  profile: {
    dni: '12345678',
    name: 'JUAN',
    lastName: 'PEREZ',
    img: 'https://storage/profile.jpg',
    phone: '999999999',
    email: 'juan@example.com',
    fecha_nacimiento: '1990-01-01',
  },
  phone: '999999999',
  phoneSearch: '999999999',
  fcm: 'token',
  movilidad: {
    tipo: 'MOTOCICLETA',
    marca: 'Honda',
    modelo: 'CB',
    color: 'Rojo',
    placa: 'ABC123',
    expiracionBrevete: '2028-01-01',
    expiracionSoat: '2027-01-01',
  },
  city: { locality: 'Lima' },
  address: { name: 'Av. Siempre Viva' },
  location: { latitude: -12, longitude: -77 },
  documents: {
    dni: {
      frontUrl: 'https://storage/dni-front.jpg',
      backUrl: 'https://storage/dni-back.jpg',
      status: 'PENDING',
      ocrText: 'DNI 12345678',
      confidence: 0.95,
    },
    tarjetaPropiedad: {
      imageUrl: 'https://storage/tarjeta.jpg',
      status: 'PENDING',
      extractedData: { placa: 'ABC123' },
    },
    brevete: {
      frontUrl: 'https://storage/brevete-front.jpg',
      backUrl: 'https://storage/brevete-back.jpg',
      status: 'PENDING',
    },
    soat: {
      imageUrl: 'https://storage/soat.jpg',
      status: 'PENDING',
    },
    selfie: {
      imageUrl: 'https://storage/selfie.jpg',
      status: 'PENDING',
      source: 'camera',
    },
  },
  registration: {
    createdAt: { seconds: 1 },
    currentStep: 'DOCUMENTS',
  },
  analysis: {
    requiresManualReview: true,
    overallStatus: 'WARNING',
  },
  customNewField: {
    nested: true,
  },
});

const subscriptionWithApprovedDocuments = () => {
  const subscription = baseSubscription();

  Object.keys(subscription.documents).forEach((key) => {
    subscription.documents[key].status = 'APPROVED';
  });

  return subscription;
};

const makePlan = (overrides = {}, options = {}) =>
  createApprovedRangerTransactionPlan({
    uid: 'ranger-1',
    subscriptionExists: true,
    subscriptionData: { ...baseSubscription(), ...overrides },
    motorizedExists: false,
    accountExists: true,
    buildOptions: { ...buildOptions, ...options },
  });

const tests = [
  [
    'aprobacion correcta',
    () => {
      const plan = makePlan();

      assert.strictEqual(plan.deleteSubscription, true);
      assert.strictEqual(plan.motorizedData.id, 'ranger-1');
      assert.strictEqual(plan.motorizedData.status, 'ENABLED');
      assert.strictEqual(plan.motorizedData.activo, true);
      assert.strictEqual(plan.motorizedData.documents.dni.status, 'APPROVED');
      assert.strictEqual(plan.motorizedData.registration.currentStep, 'APPROVED');
    },
  ],
  [
    'copia campos nuevos',
    () => {
      const plan = makePlan();

      assert.deepStrictEqual(plan.motorizedData.customNewField, {
        nested: true,
      });
      assert.strictEqual(plan.motorizedData.documents.dni.ocrText, 'DNI 12345678');
      assert.strictEqual(plan.motorizedData.analysis.overallStatus, 'WARNING');
    },
  ],
  [
    'conserva referencias como objetos',
    () => {
      const plan = makePlan();

      assert.strictEqual(plan.motorizedData.thisRef, refs.motorizedRef);
      assert.strictEqual(plan.motorizedData.reference_agencia, refs.agencyRef);
      assert.strictEqual(plan.motorizedData.reference_master, refs.masterRef);
      assert.strictEqual(plan.motorizedData.reference_fase, refs.phaseRef);
    },
  ],
  [
    'actualiza referenceProfile',
    () => {
      const plan = makePlan();

      assert.strictEqual(plan.accountUpdate.uid, 'ranger-1');
      assert.strictEqual(plan.accountUpdate.typeUser, 'ranger');
      assert.strictEqual(plan.accountUpdate.status, true);
      assert.strictEqual(plan.accountUpdate.referenceProfile, refs.motorizedRef);
    },
  ],
  [
    'elimina suscripcion solo cuando todo es valido',
    () => {
      const plan = makePlan();

      assert.strictEqual(plan.deleteSubscription, true);
    },
  ],
  [
    'mantiene suscripcion si falla la cuenta',
    () => {
      assert.throws(
        () =>
          createApprovedRangerTransactionPlan({
            uid: 'ranger-1',
            subscriptionExists: true,
            subscriptionData: baseSubscription(),
            motorizedExists: false,
            accountExists: false,
            buildOptions,
          }),
        /cuenta asociada/
      );
    },
  ],
  [
    'rechaza si ya existe users_motorizados',
    () => {
      assert.throws(
        () =>
          createApprovedRangerTransactionPlan({
            uid: 'ranger-1',
            subscriptionExists: true,
            subscriptionData: baseSubscription(),
            motorizedExists: true,
            accountExists: true,
            buildOptions,
          }),
        /Ranger definitivo/
      );
    },
  ],
  [
    'rechaza si faltan documentos',
    () => {
      const subscription = baseSubscription();
      delete subscription.documents.soat.imageUrl;

      assert.deepStrictEqual(validateSubscriptionData(subscription), ['SOAT']);
      assert.throws(
        () =>
          createApprovedRangerTransactionPlan({
            uid: 'ranger-1',
            subscriptionExists: true,
            subscriptionData: subscription,
            motorizedExists: false,
            accountExists: true,
            buildOptions,
          }),
        /SOAT/
      );
    },
  ],
  [
    'aplica valores predeterminados',
    () => {
      const plan = makePlan(
        { porcentaje: undefined, tipo_ranger: '', calificacion: undefined },
        {
          percentage: undefined,
          rangerType: '',
        }
      );

      assert.strictEqual(plan.motorizedData.porcentaje, 30);
      assert.strictEqual(plan.motorizedData.tipo_ranger, 'comision');
      assert.strictEqual(plan.motorizedData.calificacion, 5);
    },
  ],
  [
    'conserva profile.img y documents.selfie.imageUrl',
    () => {
      const plan = makePlan();

      assert.strictEqual(
        plan.motorizedData.profile.img,
        'https://storage/profile.jpg'
      );
      assert.strictEqual(
        plan.motorizedData.documents.selfie.imageUrl,
        'https://storage/selfie.jpg'
      );
    },
  ],
  [
    'observacion para suscripcion habilita edicion desde registro',
    () => {
      const update = buildDocumentObservationUpdate({
        documentKey: 'soat',
        reason: 'Volver a subir imagen legible',
        editContext: 'REGISTRATION',
        adminReference: refs.masterRef,
        timestamp,
        owner: 'SUBSCRIPTION',
      });

      assert.strictEqual(update['documents.soat.status'], 'OBSERVED');
      assert.strictEqual(update['documents.soat.requiresUpload'], true);
      assert.strictEqual(update['documents.soat.canEdit'], true);
      assert.strictEqual(update['documents.soat.editContext'], 'REGISTRATION');
      assert.strictEqual(update.status, 'OBSERVED');
      assert.strictEqual(
        update['registration.currentStep'],
        'DOCUMENTS_OBSERVED'
      );
      assert.strictEqual(update['registration.requiresDocumentUpload'], true);
    },
  ],
  [
    'observacion para motorizado habilita edicion desde perfil sin cambiar status raiz',
    () => {
      const update = buildDocumentObservationUpdate({
        documentKey: 'dni',
        reason: 'Actualizar reverso',
        editContext: 'PROFILE',
        adminReference: refs.masterRef,
        timestamp,
        owner: 'MOTORIZED',
      });

      assert.strictEqual(update['documents.dni.status'], 'OBSERVED');
      assert.strictEqual(update['documents.dni.requiresUpload'], true);
      assert.strictEqual(update['documents.dni.editContext'], 'PROFILE');
      assert.strictEqual(update['profileReview.status'], 'OBSERVED');
      assert.strictEqual(update['profileReview.requiresDocumentUpload'], true);
      assert.strictEqual(update.status, undefined);
    },
  ],
  [
    'bloquea migracion si existen correcciones pendientes',
    () => {
      const subscription = baseSubscription();
      subscription.documents.brevete.status = 'PENDING_REVIEW';
      subscription.documents.brevete.pendingCorrection = {
        frontUrl: 'https://storage/new-brevete-front.jpg',
        backUrl: 'https://storage/new-brevete-back.jpg',
        status: 'PENDING_REVIEW',
        editContext: 'REGISTRATION',
      };

      assert.deepStrictEqual(getPendingCorrectionDocuments(subscription), [
        'brevete',
      ]);
      assert.throws(
        () =>
          createApprovedRangerTransactionPlan({
            uid: 'ranger-1',
            subscriptionExists: true,
            subscriptionData: subscription,
            motorizedExists: false,
            accountExists: true,
            buildOptions,
          }),
        /correcciones pendientes/
      );
    },
  ],
  [
    'aprobacion de correccion copia solo urls pendientes y elimina pendingCorrection',
    () => {
      const subscription = subscriptionWithApprovedDocuments();
      subscription.documents.dni.status = 'PENDING_REVIEW';
      subscription.documents.dni.frontUrl = 'https://storage/old-dni-front.jpg';
      subscription.documents.dni.backUrl = 'https://storage/old-dni-back.jpg';
      subscription.documents.dni.pendingCorrection = {
        frontUrl: 'https://storage/new-dni-front.jpg',
        backUrl: 'https://storage/new-dni-back.jpg',
        status: 'PENDING_REVIEW',
        editContext: 'REGISTRATION',
        uploadedAt: { seconds: 50 },
      };

      const update = buildApprovePendingCorrectionUpdate({
        currentData: subscription,
        documentKey: 'dni',
        owner: 'SUBSCRIPTION',
        timestamp,
        adminReference: refs.masterRef,
        deleteValue: { __type: 'deleteField' },
      });

      assert.strictEqual(
        update['documents.dni.frontUrl'],
        'https://storage/new-dni-front.jpg'
      );
      assert.strictEqual(
        update['documents.dni.backUrl'],
        'https://storage/new-dni-back.jpg'
      );
      assert.deepStrictEqual(update['documents.dni.pendingCorrection'], {
        __type: 'deleteField',
      });
      assert.strictEqual(update['documents.dni.status'], 'APPROVED');
      assert.strictEqual(update['documentsReview.status'], 'APPROVED');
      assert.strictEqual(update.status, 'PENDING_REVIEW');
    },
  ],
  [
    'observar nuevamente conserva urls oficiales y rechaza pendingCorrection',
    () => {
      const subscription = subscriptionWithApprovedDocuments();
      subscription.documents.soat.status = 'PENDING_REVIEW';
      subscription.documents.soat.imageUrl = 'https://storage/official-soat.jpg';
      subscription.documents.soat.pendingCorrection = {
        imageUrl: 'https://storage/pending-soat.jpg',
        status: 'PENDING_REVIEW',
        editContext: 'REGISTRATION',
      };

      const update = buildRejectPendingCorrectionUpdate({
        currentData: subscription,
        documentKey: 'soat',
        owner: 'SUBSCRIPTION',
        reason: 'Imagen borrosa',
        timestamp,
        adminReference: refs.masterRef,
      });

      assert.strictEqual(update['documents.soat.imageUrl'], undefined);
      assert.strictEqual(update['documents.soat.status'], 'OBSERVED');
      assert.strictEqual(update['documents.soat.requiresUpload'], true);
      assert.strictEqual(
        update['documents.soat.pendingCorrection.status'],
        'REJECTED'
      );
      assert.strictEqual(update.status, 'OBSERVED');
      assert.strictEqual(update['registration.requiresDocumentUpload'], true);
    },
  ],
  [
    'aprobacion de selfie actualiza selfie oficial y profile.img',
    () => {
      const motorized = subscriptionWithApprovedDocuments();
      motorized.status = 'ENABLED';
      motorized.documents.selfie.status = 'PENDING_REVIEW';
      motorized.documents.selfie.imageUrl = 'https://storage/official-selfie.jpg';
      motorized.profile.img = 'https://storage/official-profile.jpg';
      motorized.documents.selfie.pendingCorrection = {
        imageUrl: 'https://storage/pending-selfie.jpg',
        status: 'PENDING_REVIEW',
        editContext: 'PROFILE',
        uploadedAt: { seconds: 80 },
      };

      const update = buildApprovePendingCorrectionUpdate({
        currentData: motorized,
        documentKey: 'selfie',
        owner: 'MOTORIZED',
        timestamp,
        adminReference: refs.masterRef,
        deleteValue: { __type: 'deleteField' },
      });

      assert.strictEqual(
        update['documents.selfie.imageUrl'],
        'https://storage/pending-selfie.jpg'
      );
      assert.strictEqual(update['profile.img'], 'https://storage/pending-selfie.jpg');
      assert.strictEqual(update.status, 'ENABLED');
      assert.strictEqual(update['profileReview.status'], 'APPROVED');
      assert.strictEqual(update['documentsReview.status'], 'APPROVED');
    },
  ],
  [
    'observacion de correccion en motorizado mantiene status ENABLED',
    () => {
      const motorized = subscriptionWithApprovedDocuments();
      motorized.status = 'ENABLED';
      motorized.documents.tarjetaPropiedad.status = 'PENDING_REVIEW';
      motorized.documents.tarjetaPropiedad.pendingCorrection = {
        imageUrl: 'https://storage/pending-tarjeta.jpg',
        status: 'PENDING_REVIEW',
        editContext: 'PROFILE',
      };

      const update = buildRejectPendingCorrectionUpdate({
        currentData: motorized,
        documentKey: 'tarjetaPropiedad',
        owner: 'MOTORIZED',
        reason: 'La placa no coincide',
        timestamp,
        adminReference: refs.masterRef,
      });

      assert.strictEqual(update.status, 'ENABLED');
      assert.strictEqual(update['profileReview.status'], 'OBSERVED');
      assert.strictEqual(update['profileReview.requiresDocumentUpload'], true);
      assert.strictEqual(update['documentsReview.hasObservedDocuments'], true);
    },
  ],
  [
    'monto disponible se formatea con dos decimales',
    () => {
      assert.strictEqual(formatPen(42), 'S/ 42.00');
      assert.strictEqual(formatPen(undefined), 'S/ 0.00');
      assert.strictEqual(formatOptionalPen(undefined), '-');
      assert.strictEqual(formatOptionalPen(140), 'S/ 140.00');
    },
  ],
  [
    'estado pendiente cuando no existe calculatedAt',
    () => {
      const state = getSupportCalculationState({
        availableAmount: 42,
        eligibility: null,
      });

      assert.strictEqual(state, 'PENDING');
      assert.strictEqual(getSupportCalculationLabel(state), 'Pendiente de cálculo');
    },
  ],
  [
    'estado sin monto disponible cuando el calculo existe y el monto es cero',
    () => {
      const state = getSupportCalculationState({
        availableAmount: 0,
        eligibility: { calculatedAt: { seconds: 1785465000 } },
      });

      assert.strictEqual(state, 'ZERO');
      assert.strictEqual(getSupportCalculationLabel(state), 'Sin monto disponible');
    },
  ],
  [
    'estado disponible cuando calculatedAt existe y el monto es mayor a cero',
    () => {
      const state = getSupportCalculationState({
        availableAmount: 42,
        eligibility: { calculatedAt: { seconds: 1785465000 } },
      });

      assert.strictEqual(state, 'AVAILABLE');
      assert.strictEqual(getSupportCalculationLabel(state), 'Disponible');
    },
  ],
  [
    'convierte timestamps firestore, date y campos vacios de forma segura',
    () => {
      const firestoreLike = {
        toDate: () => new Date('2026-07-31T19:30:00.000Z'),
      };

      assert.strictEqual(
        toSafeDate(firestoreLike).toISOString(),
        '2026-07-31T19:30:00.000Z'
      );
      assert.strictEqual(formatSupportDate({ seconds: 1785465000 }).includes('2026'), true);
      assert.strictEqual(formatSupportDateTime(null), '-');
    },
  ],
  [
    'snapshot indica si la solicitud esta dentro del monto disponible',
    () => {
      assert.strictEqual(
        isRequestedAmountWithinSnapshot({
          requestedAmount: 40,
          availableAmountSnapshot: 42,
        }),
        true
      );
      assert.strictEqual(
        isRequestedAmountWithinSnapshot({
          requestedAmount: 50,
          availableAmountSnapshot: 42,
        }),
        false
      );
      assert.strictEqual(
        isRequestedAmountWithinSnapshot({
          requestedAmount: 50,
        }),
        null
      );
    },
  ],
  [
    'aprobacion no supera monto solicitado ni snapshot disponible',
    () => {
      assert.match(
        validateSupportApprovalAmount({
          approvedAmount: 60,
          requestedAmount: 50,
          availableAmountSnapshot: 80,
        }),
        /monto solicitado/
      );
      assert.match(
        validateSupportApprovalAmount({
          approvedAmount: 45,
          requestedAmount: 50,
          availableAmountSnapshot: 42,
        }),
        /monto disponible/
      );
      assert.strictEqual(
        validateSupportApprovalAmount({
          approvedAmount: 40,
          requestedAmount: 50,
          availableAmountSnapshot: 42,
        }),
        null
      );
    },
  ],
  [
    'monto sugerido usa el menor entre solicitud y disponible del snapshot',
    () => {
      assert.strictEqual(
        getSuggestedSupportApprovalAmount({
          requestedAmount: 100,
          availableAmountSnapshot: 42,
        }),
        42
      );
      assert.strictEqual(
        getSuggestedSupportApprovalAmount({
          requestedAmount: 40,
          availableAmountSnapshot: 42,
        }),
        40
      );
      assert.strictEqual(
        getSuggestedSupportApprovalAmount({
          requestedAmount: 55,
        }),
        55
      );
    },
  ],
];

let passed = 0;

for (const [name, run] of tests) {
  run();
  passed += 1;
  console.log(`✓ ${name}`);
}

console.log(`\n${passed} pruebas de aprobación Ranger completadas.`);
