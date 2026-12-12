const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { initializeApp } = require('firebase/app');
const firestore = require('firebase/firestore');

const source = fs.readFileSync('src/app/business/stores/helpers/cotizadorPro.ts', 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const moduleUnderTest = { exports: {} };
const db = firestore.getFirestore(initializeApp({ projectId: 'demo-cotizador' }));
const transactionDocs = new Map();
const transactionUpdates = [];
const fakeRequire = (id) => {
  if (id === 'firebase/firestore') {
    return {
      ...firestore,
      getDoc: async () => ({ exists: () => false }),
      runTransaction: async (_db, perform) => perform({
        get: async ref => ({
          data: () => transactionDocs.get(ref.path),
          exists: () => transactionDocs.has(ref.path),
        }),
        update: (ref, payload) => transactionUpdates.push({ path: ref.path, payload }),
      }),
      serverTimestamp: () => 'SERVER_TS',
      updateDoc: async () => undefined,
    };
  }
  if (id === '../../../../firebase/client') {
    return { auth_client: { currentUser: null }, db_client: db };
  }
  return require(id);
};

new Function('exports', 'require', 'module', compiled)(
  moduleUnderTest.exports,
  fakeRequire,
  moduleUnderTest
);

const {
  COTIZADOR_LIMITE_CONSULTAS,
  RANGERS_DELIVERY_AGENCY_PATH,
  actualizarCotizadorSucursal,
  actualizarPagosAcumuladosSucursal,
  getCotizadorStatus,
  getDeferredPaymentSchedule,
  getDeferredPaymentTerms,
  getPagosAcumuladosStatus,
  buildCotizadorUpdatePayload,
  buildPagosAcumuladosUpdatePayload,
  parseCommerceIdsFromPath,
  normalizeConsultasCount,
} = moduleUnderTest.exports;

const weeklyTerms = {
  agenciaId: 'Xqt6r8r6CWOqSj5CMeaO',
  restauranteId: 'restaurante',
  frecuencia: 'SEMANAL',
  diaSemanal: 'MIERCOLES',
  terminosAceptados: true,
  versionTerminos: 2,
};

test('cotizador status covers trial, blocked at 10 queries, and unlimited active states', () => {
  assert.equal(COTIZADOR_LIMITE_CONSULTAS, 10);

  const fresh = getCotizadorStatus({});
  assert.equal(fresh.state, 'TRIAL');
  assert.equal(fresh.consultas, 0);
  assert.equal(fresh.isBlocked, false);
  assert.equal(fresh.isUnlimited, false);
  assert.equal(fresh.label, 'En prueba (0 / 10 consultas)');

  const trial = getCotizadorStatus({ cotizadorConsultasSinEntrega: 7 });
  assert.equal(trial.state, 'TRIAL');
  assert.equal(trial.label, 'En prueba (7 / 10 consultas)');

  const blockedByCount = getCotizadorStatus({ cotizadorConsultasSinEntrega: 10 });
  assert.equal(blockedByCount.state, 'BLOCKED');
  assert.equal(blockedByCount.isBlocked, true);
  assert.equal(blockedByCount.label, 'Bloqueado (10/10 consultas sin entrega)');

  const blockedByFlag = getCotizadorStatus({
    cotizadorConsultasSinEntrega: 4,
    cotizadorBloqueado: true,
  });
  assert.equal(blockedByFlag.state, 'BLOCKED');
  assert.equal(blockedByFlag.isBlocked, true);

  const unlimited = getCotizadorStatus({
    cotizadorIlimitadoHabilitado: true,
    cotizadorConsultasSinEntrega: 10,
    cotizadorBloqueado: true,
  });
  assert.equal(unlimited.state, 'ACTIVE');
  assert.equal(unlimited.isUnlimited, true);
  assert.equal(unlimited.isBlocked, false);
  assert.equal(unlimited.label, 'Activo (sin límite)');
});

test('pagos acumulados status handles enabled, pending, rejected, and default direct payment', () => {
  assert.deepEqual(getPagosAcumuladosStatus({}), {
    state: 'DISABLED',
    label: 'Solo cobro directo',
    isEnabled: false,
    isPending: false,
    isRejected: false,
  });

  assert.equal(
    getPagosAcumuladosStatus({ pagosAcumuladosSolicitudEstado: 'PENDIENTE' }).state,
    'PENDING'
  );
  assert.equal(
    getPagosAcumuladosStatus({ pagosAcumuladosSolicitudEstado: 'RECHAZADO' }).state,
    'REJECTED'
  );
  assert.equal(
    getPagosAcumuladosStatus({
      pagosAcumuladosHabilitado: true,
      pagosAcumuladosSolicitudEstado: 'PENDIENTE',
    }).state,
    'ENABLED'
  );
});

test('update payloads match Firestore schema for Cotizador Pro and Pagaré después', () => {
  const activate = buildCotizadorUpdatePayload({
    activar: true,
    adminUid: 'admin-1',
    timestamp: 'TS',
  });
  assert.deepEqual(activate, {
    cotizadorIlimitadoHabilitado: true,
    cotizadorActivadoAt: 'TS',
    cotizadorActivadoPorUid: 'admin-1',
    cotizadorBloqueado: false,
  });

  const deactivateAndReset = buildCotizadorUpdatePayload({
    activar: false,
    adminUid: 'admin-1',
    reiniciarContador: true,
    timestamp: 'TS',
  });
  assert.deepEqual(deactivateAndReset, {
    cotizadorIlimitadoHabilitado: false,
    cotizadorActivadoAt: 'TS',
    cotizadorActivadoPorUid: 'admin-1',
    cotizadorConsultasSinEntrega: 0,
    cotizadorBloqueado: false,
  });

  const approvePayments = buildPagosAcumuladosUpdatePayload({
    habilitar: true,
    adminUid: 'admin-1',
    adminName: 'Admin Rangers',
    motivo: 'ignored when enabling',
    timestamp: 'TS',
  });
  assert.deepEqual(approvePayments, {
    pagosAcumuladosHabilitado: true,
    pagosAcumuladosSolicitudEstado: 'APROBADO',
    pagosAcumuladosMotivoRechazo: null,
    pagosAcumuladosActualizadoAt: 'TS',
    pagosAcumuladosActualizadoPorUid: 'admin-1',
    pagosAcumuladosActualizadoPorNombre: 'Admin Rangers',
  });

  const rejectPayments = buildPagosAcumuladosUpdatePayload({
    habilitar: false,
    adminUid: 'admin-1',
    adminName: 'Admin Rangers',
    esRechazo: true,
    motivo: '  Falta vincular agencia  ',
    timestamp: 'TS',
  });
  assert.deepEqual(rejectPayments, {
    pagosAcumuladosHabilitado: false,
    pagosAcumuladosSolicitudEstado: 'RECHAZADO',
    pagosAcumuladosMotivoRechazo: 'Falta vincular agencia',
    pagosAcumuladosActualizadoAt: 'TS',
    pagosAcumuladosActualizadoPorUid: 'admin-1',
    pagosAcumuladosActualizadoPorNombre: 'Admin Rangers',
  });

  const disablePayments = buildPagosAcumuladosUpdatePayload({
    habilitar: false,
    adminUid: 'admin-1',
    timestamp: 'TS',
  });
  assert.equal(disablePayments.pagosAcumuladosSolicitudEstado, 'INACTIVO');
  assert.equal(disablePayments.pagosAcumuladosMotivoRechazo, null);
});

test('path parsing and query count normalization handle edge cases', () => {
  assert.deepEqual(parseCommerceIdsFromPath('empresas/comp1/comercios/shop2'), {
    companyId: 'comp1',
    shopId: 'shop2',
  });
  assert.equal(normalizeConsultasCount(-5), 0);
  assert.equal(normalizeConsultasCount(NaN), 0);
  assert.equal(normalizeConsultasCount(3.9), 3);
});

test('payment schedules match the current terms and incomplete legacy requests need an update', () => {
  const thursday = { ...weeklyTerms, diaSemanal: 'JUEVES' };
  const daily = { ...weeklyTerms, frecuencia: 'DIARIO', diaSemanal: null };
  const monthly = { ...weeklyTerms, frecuencia: 'MENSUAL', diaSemanal: null };
  assert.equal(getDeferredPaymentSchedule(getDeferredPaymentTerms(weeklyTerms)), 'Semanal, cada miércoles');
  assert.equal(getDeferredPaymentSchedule(getDeferredPaymentTerms(thursday)), 'Semanal, cada jueves');
  assert.equal(getDeferredPaymentSchedule(getDeferredPaymentTerms(daily)), 'Diario, al cierre de labores');
  assert.equal(getDeferredPaymentSchedule(getDeferredPaymentTerms(monthly)), 'Mensual, el día 1 por el saldo del mes anterior');

  assert.equal(getDeferredPaymentTerms({ agenciaId: weeklyTerms.agenciaId }), null);
  assert.equal(getDeferredPaymentTerms({ ...weeklyTerms, versionTerminos: 1 }), null);
  assert.equal(getDeferredPaymentTerms({ ...weeklyTerms, terminosAceptados: false }), null);
  assert.equal(getDeferredPaymentTerms({ ...daily, diaSemanal: 'JUEVES' }), null);
  assert.equal(getDeferredPaymentTerms({ ...weeklyTerms, diaSemanal: null }), null);
});

test('activation rechecks reviewed terms and the Rangers Delivery link before writing', async () => {
  const shopRef = firestore.doc(db, 'empresas/comp1/comercios/shop2');
  const restaurantRef = firestore.doc(db, RANGERS_DELIVERY_AGENCY_PATH, 'agencia_empresas', 'restaurante');
  const store = {
    empresa_agencia_ref: firestore.doc(db, 'empresas_agencia/otra/agencia_empresas/restaurante'),
    pagosAcumuladosSolicitud: weeklyTerms,
    pagosAcumuladosRestauranteRef: restaurantRef,
    pagosAcumuladosVinculadoAt: firestore.Timestamp.now(),
  };
  transactionDocs.set(shopRef.path, store);
  transactionDocs.set(RANGERS_DELIVERY_AGENCY_PATH, {});
  transactionDocs.set(restaurantRef.path, { comercio_ref: shopRef });
  const params = {
    companyId: 'comp1',
    shopId: 'shop2',
    habilitar: true,
    adminUid: 'admin-1',
    adminName: 'Admin Rangers',
    reviewedTerms: getDeferredPaymentTerms(weeklyTerms),
  };

  await assert.rejects(actualizarPagosAcumuladosSucursal({
    ...params, reviewedTerms: getDeferredPaymentTerms({ ...weeklyTerms, diaSemanal: 'JUEVES' }),
  }), /Revisa la solicitud vigente/);
  transactionDocs.set(restaurantRef.path, { comercio_ref: shopRef, eliminado: true });
  await assert.rejects(actualizarPagosAcumuladosSucursal(params), /debe estar activo y vinculado/);
  assert.equal(transactionUpdates.length, 0);

  transactionDocs.set(restaurantRef.path, { comercio_ref: shopRef });
  await actualizarPagosAcumuladosSucursal(params);
  assert.equal(transactionUpdates.length, 1);
  assert.equal(transactionUpdates[0].path, shopRef.path);
  assert.equal(transactionUpdates[0].payload.pagosAcumuladosSolicitudEstado, 'APROBADO');
});

test('pending rejection records the decision without changing the payment switch', async () => {
  const shop = 'empresas/comp1/comercios/request-review';
  const requestedAt = new firestore.Timestamp(100, 50);
  transactionDocs.set(shop, {
    pagosAcumuladosSolicitudEstado: 'PENDIENTE',
    pagosAcumuladosSolicitadoAt: requestedAt,
  });
  const params = { companyId: 'comp1', shopId: 'request-review', habilitar: false, esRechazo: true, adminUid: 'admin-1', adminName: 'Admin' };
  const previousWrites = transactionUpdates.length;
  await assert.rejects(actualizarPagosAcumuladosSucursal({
    ...params, pendingReview: { requestedAt: new firestore.Timestamp(100, 51) },
  }), /La solicitud cambió/);
  assert.equal(transactionUpdates.length, previousWrites);

  await actualizarPagosAcumuladosSucursal({ ...params, pendingReview: { requestedAt } });
  const { payload } = transactionUpdates.at(-1);
  assert.equal(payload.pagosAcumuladosSolicitudEstado, 'RECHAZADO');
  assert.equal('pagosAcumuladosHabilitado' in payload, false);

  transactionDocs.set(shop, {
    pagosAcumuladosSolicitudEstado: 'APROBADO', pagosAcumuladosHabilitado: true, pagosAcumuladosSolicitadoAt: requestedAt,
  });
  await assert.rejects(actualizarPagosAcumuladosSucursal({ ...params, pendingReview: { requestedAt } }), /La solicitud cambió/);
  assert.equal(transactionUpdates.length, previousWrites + 1);
});

test('the counter reset preserves a concurrent unlimited activation', async () => {
  const shop = 'empresas/comp1/comercios/otra';
  transactionDocs.set(shop, { cotizadorIlimitadoHabilitado: true, cotizadorConsultasSinEntrega: 10 });
  const params = { companyId: 'comp1', shopId: 'otra', activar: false, adminUid: 'admin-1', reiniciarContador: true };
  const previousWrites = transactionUpdates.length;
  await assert.rejects(actualizarCotizadorSucursal(params), /ya tiene Cotizador Pro ilimitado/);
  assert.equal(transactionUpdates.length, previousWrites);

  transactionDocs.set(shop, { cotizadorIlimitadoHabilitado: false, cotizadorConsultasSinEntrega: 10 });
  await actualizarCotizadorSucursal(params);
  const { payload } = transactionUpdates.at(-1);
  assert.equal(payload.cotizadorConsultasSinEntrega, 0);
  assert.equal(payload.cotizadorBloqueado, false);
});
