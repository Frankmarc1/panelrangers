const { before, after, test } = require('node:test');
const { readFileSync } = require('node:fs');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { collection, collectionGroup, deleteDoc, doc, GeoPoint, getDoc, getDocs, setDoc, updateDoc, writeBatch, serverTimestamp } = require('firebase/firestore');
let env;
const account = uid => `accounts/empresas/account_empresa/${uid}`;
const shop = (company = 'one', store = 'centre') => `empresas/${company}/comercios/${store}`;
const order = (company = 'one', store = 'centre') => `${shop(company, store)}/very-menu/order`;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-business-access', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const company of ['one', 'two']) {
      await setDoc(doc(db, `empresas/${company}`), { id: company, status: true });
      for (const store of ['centre', 'north']) {
        await setDoc(doc(db, shop(company, store)), { id: store, status: true, address: { location: new GeoPoint(-5.18, -80.67) }, referenceEmpresa: doc(db, `empresas/${company}`), veryGo: { status: store === 'centre' ? 'active' : 'pending' } });
        await setDoc(doc(db, `${shop(company, store)}/very-menu/order`), { status: 'NUEVO', dispatchStatus: 'NO_ENVIADO', source: 'VERYGO', total: 20, paymentStatus: 'PENDING', agencyId: 'agency' });
      }
    }
    for (const uid of ['owner', 'disabled', 'revoked', 'wrongref', 'wrongcompany']) {
      await setDoc(doc(db, account(uid)), { status: uid !== 'disabled', typeUser: 'empresa', referenceProfile: doc(db, `empresas/${uid === 'wrongref' ? 'two' : 'one'}`), mobileAccess: { enabled: uid !== 'revoked', companyId: uid === 'wrongcompany' ? 'two' : 'one' } });
      await setDoc(doc(db, `businessOwnership/one/owners/${uid}`), { active: true, accountRef: doc(db, account(uid)) });
    }
    await setDoc(doc(db, account('team')), { status: true, typeUser: 'comercio', roleName: 'pedidos', companyId: 'one', shopId: 'centre', referenceProfile: doc(db, shop()) });
    await setDoc(doc(db, account('portal-admin')), { status: true, typeUser: 'empresa', roleName: 'admin', referenceProfile: doc(db, 'empresas/one') });
    await setDoc(doc(db, 'roles/panel'), { name: 'admin' });
    await setDoc(doc(db, 'rangers_masters/master'), { reference_rol: doc(db, 'roles/panel') });
    await setDoc(doc(db, 'accounts/very-masters/account/jefe'), { status: true, typeUser: 'jefe' });
    await setDoc(doc(db, 'accounts/very-masters/account/very-admin'), { status: true, typeUser: 'VERY_ADMIN' });
    await setDoc(doc(db, 'accounts/very-masters/account/role-admin'), { status: true, role: doc(db, 'roles/Cvp7Kt1sTBcilt4boJxB') });
    await setDoc(doc(db, 'accounts/very-masters/account/inactive-jefe'), { status: false, typeUser: 'jefe' });
    await setDoc(doc(db, 'empresas_agencia/agency'), { nombre: 'Agencia' });
    await setDoc(doc(db, 'empresas_agencia/agency/agencia_empresas/restaurant'), { comercio_ref: doc(db, shop()) });
    await setDoc(doc(db, 'users_motorizados/ranger/agencia_reporte_pedidos/private'), { amount: 99 });
    await setDoc(doc(db, 'users_motorizados/ranger/very_reportes/private/very_pedidos_reportados/order'), { amount: 88 });
    await setDoc(doc(db, 'clientes/customer/orders/private'), { amount: 45 });
  });
});
after(async () => { if (env) await env.cleanup(); });
test('owner reads own account and company stores, never account list or global stores', async () => {
  const db = env.authenticatedContext('owner').firestore();
  await assertSucceeds(getDoc(doc(db, account('owner'))));
  await assertSucceeds(getDocs(collection(db, 'empresas/one/comercios')));
  await assertFails(getDocs(collection(db, 'accounts/empresas/account_empresa')));
  await assertFails(getDocs(collectionGroup(db, 'comercios')));
  await assertFails(getDoc(doc(db, shop('two'))));
});
test('owner only receives orders for active store; team keeps legacy store access', async () => {
  await assertSucceeds(getDoc(doc(env.authenticatedContext('owner').firestore(), order())));
  await assertFails(getDoc(doc(env.authenticatedContext('owner').firestore(), order('one', 'north'))));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('team').firestore(), order())));
  await assertFails(getDoc(doc(env.authenticatedContext('team').firestore(), order('one', 'north'))));
  await assertFails(getDoc(doc(env.authenticatedContext('portal-admin').firestore(), order())));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('portal-admin').firestore(), shop())));
});
test('disabled, revoked and mismatched owner cannot read operational resources', async () => {
  for (const uid of ['disabled', 'revoked', 'wrongref', 'wrongcompany']) {
    await assertFails(getDoc(doc(env.authenticatedContext(uid).firestore(), order())));
    await assertFails(getDocs(collection(env.authenticatedContext(uid).firestore(), 'empresas/one/comercios')));
  }
});
test('no client or panel client may grant owner access, activation, or affiliation', async () => {
  for (const uid of ['owner', 'team', 'master']) {
    const db = env.authenticatedContext(uid).firestore();
    await assertFails(updateDoc(doc(db, account('owner')), { mobileAccess: { enabled: true, companyId: 'two' } }));
    await assertFails(updateDoc(doc(db, account(uid === 'master' ? 'owner' : uid)), { status: true, roleName: 'admin' }));
    await assertFails(updateDoc(doc(db, shop()), { 'veryGo.status': 'pending' }));
    await assertFails(updateDoc(doc(db, shop()), { empresa_agencia_ref: doc(db, 'empresas_agencia/agency/agencia_empresas/restaurant') }));
    await assertFails(updateDoc(doc(db, 'empresas_agencia/agency/agencia_empresas/restaurant'), { comercio_ref: doc(db, shop('two')) }));
  }
});
test('owner has no agency-wide, ranger financial, or customer order access', async () => {
  const db = env.authenticatedContext('owner').firestore();
  await assertFails(getDoc(doc(db, 'empresas_agencia/agency/agencia_empresas/restaurant')));
  await assertFails(getDoc(doc(db, 'users_motorizados/ranger/agencia_reporte_pedidos/private')));
  await assertFails(getDoc(doc(db, 'users_motorizados/ranger/very_reportes/private/very_pedidos_reportados/order')));
  await assertFails(setDoc(doc(db, 'category_store_index/forged'), { companyId: 'two', status: true }));
  await assertFails(getDoc(doc(db, 'clientes/customer/orders/private')));
});
test('panel remains authorized and can list company accounts', async () => {
  const db = env.authenticatedContext('master').firestore();
  await assertSucceeds(getDocs(collection(db, 'accounts/empresas/account_empresa')));
  await assertSucceeds(getDocs(collection(db, 'empresas/one/comercios')));
  await assertSucceeds(updateDoc(doc(db, shop()), { nombre: 'Centro' }));
});
test('client cannot change money or claim ranger assignment', async () => {
  const db = env.authenticatedContext('owner').firestore();
  await assertFails(updateDoc(doc(db, order()), { total: 0 }));
  await assertFails(updateDoc(doc(db, order()), { dispatchStatus: 'ASIGNADO_RANGER', assignedRangerId: 'intruder' }));
});
test('public catalog categories remain readable without business credentials', async () => {
  await env.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(), `${shop()}/categorias/food`), { name: 'Comida' }));
  await assertSucceeds(getDocs(collection(env.unauthenticatedContext().firestore(), `${shop()}/categorias`)));
});
test('Android store transitions and customer index update commit together', async () => {
  const db = env.authenticatedContext('owner').firestore();
  const orderRef = doc(db, order());
  await env.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(), 'clientes/customer/orderRefs/order'), {
    companyId: 'one', shopId: 'centre', orderRef: doc(ctx.firestore(), order()), statusSnapshot: 'NUEVO', dispatchStatusSnapshot: 'NO_ENVIADO', paymentStatusSnapshot: 'PENDING'
  }));
  const batch = writeBatch(db);
  const pickupData = { type: 'STORE', name: 'Centro', phone: '+51950000000', address: 'Dirección real', reference: '', location: { lat: -5.18, lng: -80.67 }, source: 'STORE_ACCEPTANCE', updatedAt: serverTimestamp() };
  batch.update(orderRef, { status: 'ACEPTADO_RESTAURANTE', updated_at: serverTimestamp(), updatedAt: serverTimestamp(), 'storeFlow.lastActionAt': serverTimestamp(), 'storeFlow.acceptedAt': serverTimestamp(),
    pickupData, pickupName: 'Centro', pickupPhone: '+51950000000', pickupAddress: 'Dirección real', pickupReference: '', pickupType: 'STORE', pickupLatitude: -5.18, pickupLongitude: -80.67,
    'rangerFlow.pickupData': pickupData, 'rangerFlow.pickupDataConfirmedAt': serverTimestamp(), statusHistory: [{ status: 'ACEPTADO_RESTAURANTE', actorType: 'STORE', actorId: 'centre' }] });
  batch.update(doc(db, 'clientes/customer/orderRefs/order'), { statusSnapshot: 'ACEPTADO_RESTAURANTE', dispatchStatusSnapshot: 'NO_ENVIADO', paymentStatusSnapshot: 'PENDING', updated_at: serverTimestamp(), updatedAt: serverTimestamp() });
  await assertSucceeds(batch.commit());
  await assertSucceeds(updateDoc(orderRef, { status: 'PREPARANDO', 'storeFlow.preparingAt': serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(orderRef, { status: 'CANCELADO' }));
});
test('Android dispatch only permits initial handoff and bounded preparation time', async () => {
  const db = env.authenticatedContext('owner').firestore();
  const ref = doc(db, order());
  const fields = { dispatchStatus: 'ENVIADO_A_RANGER', fulfillmentOwner: 'RANGER', lockedByRanger: true, dispatchChannel: 'RANGER_APP',
    rangerFlow: { sentToRanger: true, sentToRangerAt: serverTimestamp(), readyInMinutes: 20, storeEstimatedReadyMinutes: 20, companyStatus: 'PENDING', assignmentStatus: 'NONE' } };
  await assertSucceeds(updateDoc(ref, fields));
  await assertFails(updateDoc(ref, { ...fields, rangerFlow: { ...fields.rangerFlow, readyInMinutes: 99, storeEstimatedReadyMinutes: 99 } }));
  await assertFails(updateDoc(ref, { status: 'CANCELADO' }));
  await assertSucceeds(updateDoc(ref, { status: 'LISTO', 'storeFlow.readyAt': serverTimestamp(), 'rangerFlow.storeMarkedReadyAt': serverTimestamp(), 'rangerFlow.storeReadyNotified': true, 'storeBell.active': false }));
});
test('own ranger root cannot be used to grant agency privileges', async () => {
  const db = env.authenticatedContext('ranger').firestore();
  await env.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(), 'users_motorizados/ranger'), { activo: false }));
  await assertFails(updateDoc(doc(db, 'users_motorizados/ranger'), { activo: true, reference_agencia: doc(db, 'empresas_agencia/agency') }));
});
test('authorized administrators can unlock Cotizador Pro and branch users can record queries', async () => {
  const ownerDb = env.authenticatedContext('owner').firestore();
  const teamDb = env.authenticatedContext('team').firestore();
  const masterDb = env.authenticatedContext('master').firestore();
  const jefeDb = env.authenticatedContext('jefe').firestore();
  const adminDb = env.authenticatedContext('very-admin').firestore();
  const target = shop('one', 'centre');

  for (const db of [ownerDb, teamDb, masterDb, env.authenticatedContext('inactive-jefe').firestore()]) {
    await assertFails(updateDoc(doc(db, target), { cotizadorIlimitadoHabilitado: true }));
    await assertFails(updateDoc(doc(db, target), { pagosAcumuladosHabilitado: true }));
    await assertFails(updateDoc(doc(db, target), { pagosAcumuladosSolicitudEstado: 'APROBADO' }));
    await assertFails(updateDoc(doc(db, target), { cotizadorBloqueado: false }));
  }

  await assertSucceeds(updateDoc(doc(teamDb, target), {
    cotizadorConsultasSinEntrega: 1,
    cotizadorBloqueado: false,
    cotizadorUltimaConsultaAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(teamDb, target), { cotizadorConsultasSinEntrega: 0 }));
  await assertSucceeds(updateDoc(doc(ownerDb, target), {
    cotizadorConsultasSinEntrega: 10,
    cotizadorBloqueado: true,
  }));
  await assertFails(updateDoc(doc(ownerDb, target), { cotizadorBloqueado: false }));
  await assertFails(updateDoc(doc(ownerDb, target), {
    pagosAcumuladosSolicitudEstado: 'PENDIENTE',
    pagosAcumuladosSolicitadoAt: serverTimestamp(),
    pagosAcumuladosSolicitadoPorUid: 'owner',
    pagosAcumuladosSolicitadoPorNombre: 'Centro',
  }));
  await assertSucceeds(updateDoc(doc(adminDb, target), {
    cotizadorIlimitadoHabilitado: true,
    cotizadorBloqueado: false,
    cotizadorActivadoAt: serverTimestamp(),
    cotizadorActivadoPorUid: 'very-admin',
  }));
  await assertSucceeds(updateDoc(doc(jefeDb, target), {
    cotizadorIlimitadoHabilitado: false,
    cotizadorActivadoAt: serverTimestamp(),
    cotizadorActivadoPorUid: 'jefe',
  }));
  await assertFails(updateDoc(doc(jefeDb, target), { nombre: 'No permitido' }));
});

test('Pagaré después requires current terms and an active Rangers Delivery restaurant linked to the branch', async () => {
  const agencyPath = 'empresas_agencia/Xqt6r8r6CWOqSj5CMeaO';
  const restaurantPath = `${agencyPath}/agencia_empresas/cobro`;
  const target = shop('one', 'north');
  const jefeDb = env.authenticatedContext('jefe').firestore();
  const adminDb = env.authenticatedContext('very-admin').firestore();
  const roleAdminDb = env.authenticatedContext('role-admin').firestore();
  const approval = uid => ({
    pagosAcumuladosHabilitado: true,
    pagosAcumuladosSolicitudEstado: 'APROBADO',
    pagosAcumuladosActualizadoAt: serverTimestamp(),
    pagosAcumuladosActualizadoPorUid: uid,
  });
  const terms = {
    agenciaId: 'Xqt6r8r6CWOqSj5CMeaO', restauranteId: 'cobro', frecuencia: 'SEMANAL',
    diaSemanal: 'MIERCOLES', terminosAceptados: true, versionTerminos: 2,
  };
  const seed = (storeFields = () => ({}), restaurantFields = () => ({})) =>
    env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, agencyPath), {});
      await setDoc(doc(db, restaurantPath), { comercio_ref: doc(db, target), ...restaurantFields(db) });
      await updateDoc(doc(db, target), {
        empresa_agencia_ref: doc(db, 'empresas_agencia/agency/agencia_empresas/restaurant'),
        pagosAcumuladosSolicitudEstado: 'PENDIENTE',
        pagosAcumuladosHabilitado: false,
        pagosAcumuladosSolicitud: terms,
        pagosAcumuladosRestauranteRef: doc(db, restaurantPath),
        pagosAcumuladosVinculadoAt: serverTimestamp(),
        ...storeFields(db),
      });
    });

  await assertFails(updateDoc(doc(adminDb, target), approval('very-admin')));
  await seed(() => ({ pagosAcumuladosSolicitud: null }));
  await assertFails(updateDoc(doc(jefeDb, target), approval('jefe')));
  await seed(() => ({ pagosAcumuladosSolicitud: { ...terms, versionTerminos: 1 } }));
  await assertFails(updateDoc(doc(adminDb, target), approval('very-admin')));
  await seed(() => ({ pagosAcumuladosSolicitud: { ...terms, diaSemanal: 'VIERNES' } }));
  await assertFails(updateDoc(doc(jefeDb, target), approval('jefe')));
  await seed(db => ({ pagosAcumuladosRestauranteRef: doc(db, 'empresas_agencia/agency/agencia_empresas/restaurant') }));
  await assertFails(updateDoc(doc(adminDb, target), approval('very-admin')));
  await seed(undefined, db => ({ comercio_ref: doc(db, shop()) }));
  await assertFails(updateDoc(doc(jefeDb, target), approval('jefe')));
  await seed(undefined, () => ({ estado: false }));
  await assertFails(updateDoc(doc(adminDb, target), approval('very-admin')));
  await seed();
  await env.withSecurityRulesDisabled(async ctx => deleteDoc(doc(ctx.firestore(), agencyPath)));
  await assertFails(updateDoc(doc(jefeDb, target), approval('jefe')));

  await seed();
  await assertFails(updateDoc(doc(adminDb, target), {
    ...approval('very-admin'),
    pagosAcumuladosSolicitud: { ...terms, diaSemanal: 'JUEVES' },
  }));
  const masterDb = env.authenticatedContext('master').firestore();
  await assertFails(updateDoc(doc(masterDb, target), approval('master')));
  await assertSucceeds(getDoc(doc(jefeDb, agencyPath)));
  await assertSucceeds(getDoc(doc(jefeDb, restaurantPath)));
  await assertSucceeds(updateDoc(doc(jefeDb, target), approval('jefe')));
  await env.withSecurityRulesDisabled(async ctx => deleteDoc(doc(ctx.firestore(), restaurantPath)));
  await assertSucceeds(updateDoc(doc(jefeDb, target), {
    pagosAcumuladosHabilitado: false, pagosAcumuladosSolicitudEstado: 'INACTIVO',
  }));

  await seed();
  const batch = writeBatch(adminDb);
  batch.update(doc(adminDb, target), approval('very-admin'));
  batch.update(doc(adminDb, restaurantPath), { estado: false });
  await assertFails(batch.commit());

  await seed(() => ({ pagosAcumuladosSolicitud: { ...terms, frecuencia: 'MENSUAL', diaSemanal: null } }));
  await assertSucceeds(updateDoc(doc(roleAdminDb, target), approval('role-admin')));
});
