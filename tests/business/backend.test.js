const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const backend = process.env.BUSINESS_BACKEND_DIR || path.resolve(__dirname, '../../../Funciones/functions');
const admin = require(path.join(backend, 'node_modules/firebase-admin'));
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Tests require Firestore emulator.');
admin.initializeApp({ projectId: 'demo-business-backend' });
const db = admin.firestore();
const stores = require(path.join(backend, 'lib/business/stores'));
const team = require(path.join(backend, 'lib/business/team'));
const history = require(path.join(backend, 'lib/business/history'));
const policy = require(path.join(backend, 'lib/business/policy'));
const provision = require(path.join(backend, 'lib/business/provision'));
const agency = require(path.join(backend, 'lib/business/agency'));
const account = uid => db.doc(`accounts/empresas/account_empresa/${uid}`);
const input = { name: 'Centro', phone: '+51950000000', address: 'Dirección real de prueba', latitude: -5.18, longitude: -80.67, city: { admin: 'Piura', subadmin: 'Piura', locality: 'Piura', countryCode: 'PE' } };
const request = (uid, data) => ({ ...(uid ? { auth: { uid, token: {} } } : {}), data, rawRequest: {} });
const rejects = (promise, code) => assert.rejects(promise, e => { assert.equal(e.code, code); return true; });
before(async () => {
  await db.doc('roles_very/nJy62SNZiIrHvjAfyUjk').set({ name: 'admin' });
  await db.doc('roles_very/team-admin').set({ name: 'admin' });
  await db.doc('roles_very/pedidos').set({ name: 'pedidos' });
  await db.doc('roles/panel').set({ name: 'admin' });
  await db.doc('rangers_masters/master').set({ reference_rol: db.doc('roles/panel') });
  await db.doc('empresas/one').set({ status: true, dataSunat: { ruc: '12345678901', razonSocial: 'Prueba' }, billing: { status: 'active' } });
  await db.doc('empresas/two').set({ status: true });
  for (const uid of ['owner', 'inactive', 'revoked']) {
    await account(uid).set({ status: uid !== 'inactive', typeUser: 'empresa', role: db.doc(policy.OWNER_ROLE_PATH), referenceProfile: db.doc('empresas/one'),
      mobileAccess: { enabled: uid !== 'revoked', companyId: 'one' } });
    await db.doc(`businessOwnership/one/owners/${uid}`).set({ active: true, accountRef: account(uid) });
  }
  await account('original').set({ status: true, typeUser: 'empresa', role: db.doc(policy.OWNER_ROLE_PATH), referenceProfile: db.doc('empresas/one') });
  await account('admin').set({ status: true, typeUser: 'empresa', roleName: 'admin', createdBy: account('owner'), referenceProfile: db.doc('empresas/one') });
  await account('team').set({ status: true, typeUser: 'comercio', roleName: 'pedidos', companyId: 'one', shopId: 'centre', referenceProfile: db.doc('empresas/one/comercios/centre') });
  for (const shop of ['centre', 'north']) {
    await db.doc(`empresas/one/comercios/${shop}`).set({ ...stores.newStore('one', shop, policy.storeInput(input)), status: true, idSectorEconomico: 'food',
      areas: [{ status: true, distributionArea: [new admin.firestore.GeoPoint(-5.18, -80.67), new admin.firestore.GeoPoint(-5.19, -80.67), new admin.firestore.GeoPoint(-5.18, -80.68)], deliveryPrice: 5 }] });
    await db.doc(`empresas/one/comercios/${shop}/productos/food`).set({ status: true, verified: true, validationStatus: 'APPROVED', availability: 'DISPONIBLE' });
  }
  await db.doc('empresas_agencia/agency').set({ nombre: 'Rangers prueba' });
  for (const restaurant of ['centre', 'north']) await db.doc(`empresas_agencia/agency/agencia_empresas/${restaurant}`).set({ nombre: restaurant, puntos: 123 });
});
after(async () => { await admin.app().delete(); });
test('all Android and administrative functions reject anonymous requests', async () => {
  for (const fn of [...Object.values(stores).filter(f => f?.run), ...Object.values(team).filter(f => f?.run), ...Object.values(history), provision.provisionBusinessFromAgency]) {
    await rejects(fn.run(request(null, {})), 'unauthenticated');
  }
});
test('strict input coordinates and inclusive Lima dates', () => {
  for (const bad of [NaN, Infinity, '0', 91, null]) assert.throws(() => policy.storeInput({ ...input, latitude: bad }));
  const range = policy.dateRange({ from: '2026-10-16', to: '2026-10-16' });
  assert.equal(new Date(range.start).toISOString(), '2026-10-16T05:00:00.000Z');
  assert.equal(new Date(range.end).toISOString(), '2026-10-17T05:00:00.000Z');
  for (const d of [{ from: '2026-02-30', to: '2026-03-01' }, { from: '2026-01-01', to: '2026-12-31' }, { from: '2026-10-16', to: '2026-10-16', limit: 51 }]) assert.throws(() => policy.dateRange(d));
});
test('owner store creation is tenant scoped and idempotent, changed request payload conflicts', async () => {
  const data = { companyId: 'one', requestId: 'request-one', ...input };
  await rejects(stores.createBusinessStore.run(request('team', data)), 'permission-denied');
  await rejects(stores.createBusinessStore.run(request('owner', { ...data, companyId: 'two' })), 'permission-denied');
  const first = await stores.createBusinessStore.run(request('owner', data));
  assert.deepEqual(await stores.createBusinessStore.run(request('owner', data)), first);
  await rejects(stores.createBusinessStore.run(request('owner', { ...data, name: 'Otro' })), 'already-exists');
  const saved = (await db.doc(`empresas/one/comercios/${first.shopId}`).get()).data();
  assert.equal(saved.status, false); assert.equal(saved.abierto, false); assert.equal(saved.veryGo.status, 'pending');
  await rejects(stores.createBusinessStore.run(request('owner', { ...data, requestId: 'first-store' })), 'failed-precondition');
});
test('activation validates publication and coverage, is idempotent and rejects team', async () => {
  const data = { companyId: 'one', shopId: 'centre' };
  await rejects(stores.activateVeryGoStore.run(request('team', data)), 'permission-denied');
  const first = await stores.activateVeryGoStore.run(request('owner', data));
  const before = (await db.doc('empresas/one/comercios/centre').get()).data();
  assert.equal(first.status, 'active');
  assert.deepEqual(await stores.activateVeryGoStore.run(request('owner', data)), first);
  assert.deepEqual((await db.doc('empresas/one/comercios/centre').get()).data().veryGo.activatedAt, before.veryGo.activatedAt);
  await db.doc('empresas/one/comercios/north').update({ areas: [] });
  await rejects(stores.activateVeryGoStore.run(request('owner', { ...data, shopId: 'north' })), 'failed-precondition');
});
test('store updates preserve protected data and reject active location moves', async () => {
  await stores.updateBusinessStore.run(request('owner', { companyId: 'one', shopId: 'centre', ...input, phone: '+51951111111', veryGo: { status: 'pending' }, status: false }));
  const saved = (await db.doc('empresas/one/comercios/centre').get()).data();
  assert.equal(saved.veryGo.status, 'active'); assert.equal(saved.status, true);
  await rejects(stores.updateBusinessStore.run(request('owner', { companyId: 'one', shopId: 'centre', ...input, latitude: -6 })), 'failed-precondition');
});
test('enabling original owner only changes mobileAccess, never team accounts', async () => {
  const before = (await account('original').get()).data();
  await rejects(stores.enableBusinessOwnerMobileAccess.run(request('owner', { companyId: 'one', ownerUid: 'original', confirmOriginalOwner: true })), 'permission-denied');
  await stores.enableBusinessOwnerMobileAccess.run(request('master', { companyId: 'one', ownerUid: 'original', confirmOriginalOwner: true }));
  const after = (await account('original').get()).data(); delete after.mobileAccess; assert.deepEqual(after, before);
  await rejects(stores.enableBusinessOwnerMobileAccess.run(request('master', { companyId: 'one', ownerUid: 'admin', confirmOriginalOwner: true })), 'failed-precondition');
  await rejects(stores.enableBusinessOwnerMobileAccess.run(request('master', { companyId: 'one', ownerUid: 'inactive', confirmOriginalOwner: true })), 'failed-precondition');
});
test('agency links are atomic, idempotent and never overwrite a conflicting link', async () => {
  const data = { companyId: 'one', shopId: 'centre', agencyId: 'agency', restaurantId: 'centre' };
  await rejects(stores.linkBusinessAgencyRestaurant.run(request('owner', data)), 'permission-denied');
  const first = await stores.linkBusinessAgencyRestaurant.run(request('master', data));
  assert.deepEqual(await stores.linkBusinessAgencyRestaurant.run(request('master', data)), first);
  await rejects(stores.linkBusinessAgencyRestaurant.run(request('master', { ...data, shopId: 'north' })), 'already-exists');
  assert.equal((await db.doc('empresas_agencia/agency/agencia_empresas/centre').get()).data().puntos, 123);
  await stores.linkBusinessAgencyRestaurant.run(request('master', { ...data, shopId: 'north', restaurantId: 'north' }));
});
test('agency history pages bind cursors to branch, user, period and report type', async () => {
  const collection = db.collection('empresas_agencia/agency/agencia_empresas/centre/pedidos_agencia');
  for (let i = 0; i < 3; i++) await collection.doc(`order-${i}`).set({ fechaRegistro: admin.firestore.Timestamp.fromDate(new Date('2026-10-16T10:00:00-05:00')), idEmpresa: collection.parent,
    estado: 'ENTREGADO', datoPedido: 'Pedido centro', valorDelivery: 5, totalACobrar: 20 });
  const data = { companyId: 'one', shopId: 'centre', from: '2026-10-16', to: '2026-10-16', limit: 2, cursor: null };
  const first = await history.getBusinessAgencyOrders.run(request('owner', data));
  assert.equal(first.items.length, 2); assert.ok(first.nextCursor);
  const second = await history.getBusinessAgencyOrders.run(request('owner', { ...data, cursor: first.nextCursor }));
  assert.equal(second.items.length, 1); assert.equal(second.nextCursor, null);
  assert.equal(new Set([...first.items, ...second.items].map(x => x.id)).size, 3);
  await rejects(history.getBusinessAgencyOrders.run(request('owner', { ...data, shopId: 'north', cursor: first.nextCursor })), 'invalid-argument');
  await rejects(history.getBusinessAgencyReports.run(request('owner', { ...data, cursor: first.nextCursor })), 'invalid-argument');
  await rejects(history.getBusinessAgencyReports.run(request('team', data)), 'permission-denied');
  assert.equal((await history.getBusinessAgencyOrders.run(request('owner', { ...data, shopId: 'north' }))).items.length, 0);
});
test('revocation cuts callable access despite a retained auth session', async () => {
  for (const uid of ['inactive', 'revoked', 'admin']) await rejects(team.getBusinessTeam.run(request(uid, { companyId: 'one' })), 'permission-denied');
});
test('registration reuses UID and rejects duplicate, incompatible or unverified identities', async () => {
  if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Auth emulator required');
  await admin.auth().createUser({ uid: 'new-owner', email: 'new-owner@example.com', password: 'test-password', emailVerified: false });
  await rejects(stores.registerBusinessOwner.run(request('new-owner', input)), 'failed-precondition');
  await admin.auth().updateUser('new-owner', { emailVerified: true });
  const first = await stores.registerBusinessOwner.run(request('new-owner', input));
  assert.deepEqual(await stores.registerBusinessOwner.run(request('new-owner', input)), first);
  assert.equal((await account('new-owner').get()).data().referenceProfile.path, `empresas/${first.companyId}`);
  assert.equal((await db.doc(`empresas/${first.companyId}/comercios/${first.shopId}`).get()).data().veryGo.status, 'pending');
  await rejects(stores.registerBusinessOwner.run(request('new-owner', { ...input, name: 'Otro' })), 'failed-precondition');
  await admin.auth().createUser({ uid: 'incompatible', email: 'incompatible@example.com', password: 'test-password', emailVerified: true });
  await db.doc('clientes/incompatible').set({ name: 'Cliente' });
  await rejects(stores.registerBusinessOwner.run(request('incompatible', input)), 'failed-precondition');
});
test('team adds and retries without reset of existing users, rejects owners and foreign stores', async () => {
  const data = { companyId: 'one', uid: null, email: 'member@example.com', name: 'Miembro', roleName: 'pedidos', shopId: 'centre', status: true };
  await rejects(team.upsertBusinessTeamMember.run(request('owner', { ...data, shopId: 'foreign' })), 'failed-precondition');
  await rejects(team.upsertBusinessTeamMember.run(request('owner', { ...data, roleName: 'superuser' })), 'invalid-argument');
  const first = await team.upsertBusinessTeamMember.run(request('owner', data));
  assert.ok(first.setupUrl); const member = (await account(first.uid).get()).data();
  assert.equal(member.referenceProfile.path, 'empresas/one/comercios/centre');
  assert.equal(member.typeUser, 'comercio'); assert.equal(member.mobileAccess, undefined);
  const again = await team.upsertBusinessTeamMember.run(request('owner', data));
  assert.equal(again.uid, first.uid); assert.equal(again.setupUrl, undefined);
  await team.upsertBusinessTeamMember.run(request('owner', { ...data, uid: first.uid, roleName: 'admin', shopId: null }));
  const updated = (await account(first.uid).get()).data();
  assert.equal(updated.referenceProfile.path, 'empresas/one'); assert.equal(updated.mobileAccess, undefined);
  await rejects(team.upsertBusinessTeamMember.run(request('owner', { ...data, uid: first.uid, email: 'different@example.com' })), 'failed-precondition');
  const listing = await team.getBusinessTeam.run(request('owner', { companyId: 'one' }));
  assert.ok(listing.members.some(m => m.uid === first.uid && m.roleName === 'admin' && m.shopId === null));
  assert.ok(listing.members.find(m => m.uid === 'owner').isOwner);
});
test('agency provisioning creates one identity/company/store and preserves historical restaurant data', async () => {
  const restaurant = db.doc('empresas_agencia/agency/agencia_empresas/new');
  await restaurant.set({ nombre: 'Nuevo', puntos: 44 });
  const data = { agencyId: 'agency', restaurantId: 'new', email: 'agency-owner@example.com', ownerName: 'Dueño de prueba', ...input };
  const first = await provision.provisionBusinessFromAgency.run(request('master', data));
  assert.ok(first.setupUrl); assert.equal(first.status, 'pending');
  const second = await provision.provisionBusinessFromAgency.run(request('master', data));
  assert.equal(second.uid, first.uid); assert.equal(second.companyId, first.companyId); assert.equal(second.shopId, first.shopId); assert.equal(second.setupUrl, undefined);
  assert.equal((await restaurant.get()).data().puntos, 44);
  assert.equal((await restaurant.get()).data().comercio_ref.path, `empresas/${first.companyId}/comercios/${first.shopId}`);
  assert.equal((await account(first.uid).get()).data().referenceProfile.path, `empresas/${first.companyId}`);
});
test('provisioning an existing original owner without stores creates only its initial store', async () => {
  await admin.auth().createUser({ uid: 'portal-owner', email: 'portal-owner@example.com', password: 'test-password' });
  await account('portal-owner').set({ uid: 'portal-owner', status: true, typeUser: 'empresa', role: db.doc(policy.OWNER_ROLE_PATH), referenceProfile: db.doc('empresas/no-stores') });
  await db.doc('empresas/no-stores').set({ id: 'no-stores', status: false });
  await db.doc('empresas_agencia/agency/agencia_empresas/initial').set({ nombre: 'Inicial' });
  const before = (await account('portal-owner').get()).data();
  const result = await provision.provisionBusinessFromAgency.run(request('master', { agencyId: 'agency', restaurantId: 'initial', email: 'portal-owner@example.com', ownerName: 'Dueño existente', ...input }));
  assert.equal(result.uid, 'portal-owner'); assert.equal(result.companyId, 'no-stores'); assert.equal(result.setupUrl, undefined);
  assert.deepEqual((await account('portal-owner').get()).data(), before);
  assert.equal((await db.collection('empresas/no-stores/comercios').get()).size, 1);
});
test('renaming and unlinking keep the label and both references consistent', async () => {
  const ref = db.doc('empresas_agencia/agency'), before = await ref.get();
  await ref.update({ nombre: 'Nombre actualizado' }); const after = await ref.get();
  await agency.onBusinessAgencyRenamed.run({ params: { agencyId: 'agency' }, data: { before, after } });
  assert.equal((await db.doc('empresas/one/comercios/centre').get()).data().agencyDisplayName, 'Nombre actualizado');
  await rejects(agency.unlinkBusinessAgencyRestaurant.run(request('owner', { companyId: 'one', shopId: 'north' })), 'permission-denied');
  await agency.unlinkBusinessAgencyRestaurant.run(request('master', { companyId: 'one', shopId: 'north' }));
  assert.equal((await db.doc('empresas/one/comercios/north').get()).data().empresa_agencia_ref, undefined);
  assert.equal((await db.doc('empresas_agencia/agency/agencia_empresas/north').get()).data().comercio_ref, undefined);
  assert.equal((await db.doc('empresas_agencia/agency/agencia_empresas/north').get()).data().puntos, 123);
});
test('production stays closed until the security rollout is explicitly marked ready', () => {
  const access = require(path.join(backend, 'lib/business/access'));
  const emulator = process.env.FIRESTORE_EMULATOR_HOST, ready = process.env.BUSINESS_ACCESS_READY;
  try {
    delete process.env.FIRESTORE_EMULATOR_HOST; delete process.env.BUSINESS_ACCESS_READY;
    assert.throws(() => access.actor(request('owner', {})), e => e.code === 'failed-precondition');
  } finally {
    process.env.FIRESTORE_EMULATOR_HOST = emulator;
    if (ready === undefined) delete process.env.BUSINESS_ACCESS_READY; else process.env.BUSINESS_ACCESS_READY = ready;
  }
});
test('legacy restaurant pointers resolve individual orders, fall back after a move, and deduplicate mirrors across pages', async () => {
  // Re-link north after the unlink test; the two restaurant schemas are real production variants.
  await stores.linkBusinessAgencyRestaurant.run(request('master', { companyId: 'one', shopId: 'north', agencyId: 'agency', restaurantId: 'north' }));
  const restaurant = db.doc('empresas_agencia/agency/agencia_empresas/north');
  const original = db.doc('users_motorizados/ranger/agencia_reporte_pedidos/report/agencia_pedidos_reportados/original');
  await original.set({ idEmpresa: restaurant, idEmpresaPedido: restaurant.collection('pedidos_agencia').doc('canonical'),
    fechaRegistro: admin.firestore.Timestamp.fromDate(new Date('2026-10-16T15:00:00Z')), estado: 'ENTREGADO', datoPedido: 'Dato autorizado', valorDelivery: 7, totalACobrar: 23,
    privateRangerCommission: 999, cuadreTiendaSaldo: 4, cuadreTiendaMontoAsignado: 19 });
  const pointer = { ref_pedido: db.doc('users_motorizados/ranger/pedidos_agencia/original'), idPedido: original,
    fechaRegistro: admin.firestore.Timestamp.fromDate(new Date('2026-10-16T15:00:00Z')) };
  await restaurant.collection('pedidos').doc('duplicate').set(pointer);
  await restaurant.collection('pedidos_agencia').doc('canonical').set(pointer);
  const data = { companyId: 'one', shopId: 'north', from: '2026-10-16', to: '2026-10-16', limit: 1 };
  const first = await history.getBusinessAgencyOrders.run(request('owner', data));
  assert.equal(first.items.length, 1); assert.equal(first.items[0].status, 'ENTREGADO'); assert.equal(first.items[0].dateLabel, '16/10/2026 10:00');
  assert.equal(first.items[0].amountLabel, 'Delivery: S/ 7.00'); assert.ok(!JSON.stringify(first).includes('999'));
  const second = await history.getBusinessAgencyOrders.run(request('owner', { ...data, cursor: first.nextCursor }));
  assert.equal(second.items.length, 0); assert.equal(second.nextCursor, null);
  const report = await history.getBusinessAgencyReports.run(request('owner', data));
  assert.ok(report.items[0].detail.includes('Saldo registrado del cuadre: S/ 4.00'));
  await original.update({ idEmpresa: db.doc('empresas_agencia/agency/agencia_empresas/other') });
  await rejects(history.getBusinessAgencyOrders.run(request('owner', data)), 'failed-precondition');
});
test('agency location changes require an administrator and preserve affiliation, historical data and commerce coordinates', async () => {
  const ref = db.doc('empresas_agencia/agency/agencia_empresas/centre');
  const before = (await ref.get()).data(), storeBefore = (await db.doc('empresas/one/comercios/centre').get()).data();
  const data = { agencyId: 'agency', restaurantId: 'centre', address: 'Ubicación corregida', latitude: -5.2, longitude: -80.7 };
  await rejects(agency.updateAgencyRestaurantLocation.run(request(null, data)), 'unauthenticated');
  await rejects(agency.updateAgencyRestaurantLocation.run(request('owner', data)), 'permission-denied');
  await rejects(agency.updateAgencyRestaurantLocation.run(request('master', { ...data, latitude: 91 })), 'invalid-argument');
  await agency.updateAgencyRestaurantLocation.run(request('master', data));
  const saved = (await ref.get()).data();
  assert.equal(saved.direccion, data.address); assert.equal(saved.address.location.latitude, data.latitude);
  assert.equal(saved.location.longitude, data.longitude); assert.equal(saved.puntos, before.puntos);
  assert.equal(saved.comercio_ref.path, before.comercio_ref.path);
  assert.deepEqual((await db.doc('empresas/one/comercios/centre').get()).data(), storeBefore);
  const date = saved.locationUpdatedAt;
  await agency.updateAgencyRestaurantLocation.run(request('master', data));
  assert.deepEqual((await ref.get()).data().locationUpdatedAt, date);
});

test('restaurant edits and soft deletion enforce admin, validate data, detect conflicts and preserve history and commerce', async () => {
  const restaurant = db.doc('empresas_agencia/agency/agencia_empresas/editable');
  const commerce = db.doc('empresas/one/comercios/centre');
  await restaurant.set({ nombre: 'Original', logo: 'https://example.com/original.png', direccion: 'Antigua', estado: true,
    comercio_ref: commerce, puntos: 30, temporada: 'vigente' });
  await restaurant.collection('pedidos').doc('historico').set({ total: 100 });
  const storeBefore = (await commerce.get()).data();
  const data = { agencyId: 'agency', restaurantId: 'editable', action: 'save', name: 'Nuevo nombre', logo: 'https://example.com/new.png',
    address: 'Nueva dirección', active: false, location: { latitude: -5.19, longitude: -80.65 }, expectedUpdatedAt: null };
  await rejects(agency.updateAgencyRestaurant.run(request(null, data)), 'unauthenticated');
  await rejects(agency.updateAgencyRestaurant.run(request('owner', data)), 'permission-denied');
  await rejects(agency.updateAgencyRestaurant.run(request('master', { ...data, logo: 'javascript:alert(1)' })), 'invalid-argument');
  await rejects(agency.updateAgencyRestaurant.run(request('master', { ...data, logo: '' })), 'invalid-argument');
  await rejects(agency.updateAgencyRestaurant.run(request('master', { ...data, location: { latitude: 91, longitude: 0 } })), 'invalid-argument');
  await agency.updateAgencyRestaurant.run(request('master', data));
  let saved = (await restaurant.get()).data();
  assert.equal(saved.nombre, data.name); assert.equal(saved.logo, data.logo); assert.equal(saved.estado, false);
  assert.equal(saved.address.address, data.address); assert.equal(saved.location.latitude, data.location.latitude);
  await rejects(agency.updateAgencyRestaurant.run(request('master', data)), 'aborted');
  const deletion = { agencyId: 'agency', restaurantId: 'editable', action: 'delete', expectedUpdatedAt: saved.updatedAt.toMillis() };
  await rejects(agency.updateAgencyRestaurant.run(request('owner', deletion)), 'permission-denied');
  await agency.updateAgencyRestaurant.run(request('master', deletion));
  saved = (await restaurant.get()).data();
  assert.equal(saved.eliminado, true); assert.equal(saved.estado, false); assert.equal(saved.puntos, 30);
  assert.equal(saved.comercio_ref.path, commerce.path); assert.equal(saved.temporada, 'vigente');
  assert.equal((await restaurant.collection('pedidos').doc('historico').get()).data().total, 100);
  assert.deepEqual((await commerce.get()).data(), storeBefore);
  await agency.updateAgencyRestaurant.run(request('master', { ...data, active: true, expectedUpdatedAt: saved.updatedAt.toMillis() }));
  saved = (await restaurant.get()).data(); assert.equal(saved.eliminado, false); assert.equal(saved.estado, true); assert.equal(saved.deletedAt, undefined);
});

test('quick status toggle changes only status and audit metadata and never restores a deleted restaurant', async () => {
  const ref = db.doc('empresas_agencia/agency/agencia_empresas/quick-status');
  const original = { nombre: 'Estado rápido', direccion: 'Sin editar', logo: 'https://example.com/logo.png', estado: true,
    puntos: 42, comercio_ref: db.doc('empresas/one/comercios/centre'), location: new admin.firestore.GeoPoint(-5.2, -80.6) };
  await ref.set(original);
  const data = { agencyId: 'agency', restaurantId: 'quick-status', action: 'status', active: false, expectedUpdatedAt: null };
  await rejects(agency.updateAgencyRestaurant.run(request(null, data)), 'unauthenticated');
  await rejects(agency.updateAgencyRestaurant.run(request('owner', data)), 'permission-denied');
  await rejects(agency.updateAgencyRestaurant.run(request('master', { ...data, active: 'false' })), 'invalid-argument');
  await agency.updateAgencyRestaurant.run(request('master', { ...data, name: 'No debe aplicarse' }));
  let saved = (await ref.get()).data();
  const { updatedAt, updatedBy, ...rest } = saved;
  assert.deepEqual(rest, { ...original, estado: false }); assert.equal(updatedBy, 'master');
  await rejects(agency.updateAgencyRestaurant.run(request('master', { ...data, active: true })), 'aborted');
  await agency.updateAgencyRestaurant.run(request('master', { ...data, active: true, expectedUpdatedAt: updatedAt.toMillis() }));
  saved = (await ref.get()).data(); assert.equal(saved.estado, true);
  await ref.update({ eliminado: true, estado: false });
  await rejects(agency.updateAgencyRestaurant.run(request('master', { ...data, active: true, expectedUpdatedAt: saved.updatedAt.toMillis() })), 'failed-precondition');
  assert.equal((await ref.get()).data().estado, false);
});

test('restaurant creation requires admin, agency and real location, is retry-safe and cannot create a commerce affiliation', async () => {
  const data = { agencyId: 'agency', restaurantId: 'new-restaurant', name: 'Restaurante nuevo', address: 'Dirección del nuevo restaurante',
    logo: 'https://example.com/square.jpg', active: false, location: { latitude: -5.18, longitude: -80.63 }, comercio_ref: db.doc('empresas/one/comercios/centre'),
    reference_agencia: db.doc('empresas_agencia/other'), puntos: 999 };
  await rejects(agency.createAgencyRestaurant.run(request(null, data)), 'unauthenticated');
  await rejects(agency.createAgencyRestaurant.run(request('owner', data)), 'permission-denied');
  await rejects(agency.createAgencyRestaurant.run(request('master', { ...data, location: null })), 'invalid-argument');
  await rejects(agency.createAgencyRestaurant.run(request('master', { ...data, agencyId: 'missing' })), 'failed-precondition');
  await rejects(agency.createAgencyRestaurant.run(request('master', { ...data, active: 'true' })), 'invalid-argument');
  await rejects(agency.createAgencyRestaurant.run(request('master', { ...data, name: '  ' })), 'invalid-argument');
  await rejects(agency.createAgencyRestaurant.run(request('master', { ...data, logo: '' })), 'invalid-argument');
  const ref = db.doc('empresas_agencia/agency/agencia_empresas/new-restaurant');
  await agency.createAgencyRestaurant.run(request('master', data));
  const saved = (await ref.get()).data();
  assert.equal(saved.id, data.restaurantId); assert.equal(saved.nombre, data.name); assert.equal(saved.estado, false);
  assert.equal(saved.reference_agencia.path, 'empresas_agencia/agency'); assert.equal(saved.eliminado, false);
  assert.equal(saved.address.location.latitude, data.location.latitude); assert.equal(saved.location.longitude, data.location.longitude);
  assert.equal(saved.comercio_ref, undefined); assert.equal(saved.puntos, undefined); assert.equal(saved.createdBy, 'master');
  assert.ok(saved.fecha_registro.toMillis());
  await agency.createAgencyRestaurant.run(request('master', data));
  assert.deepEqual((await ref.get()).data(), saved);
  await rejects(agency.createAgencyRestaurant.run(request('master', { ...data, name: 'Otro nombre' })), 'already-exists');
  assert.deepEqual((await ref.get()).data(), saved);
});

test('all active Pedidos users of one commerce share its agency link without email or UID whitelists', async () => {
  const shop = db.doc('empresas/shared-company/comercios/shared-shop');
  const restaurant = db.doc('empresas_agencia/agency/agencia_empresas/shared-team');
  await shop.set({ referenceEmpresa: db.doc('empresas/shared-company'), empresa_agencia_ref: restaurant, status: true });
  await restaurant.set({ nombre: 'Restaurante compartido', comercio_ref: shop });
  await restaurant.collection('pedidos').doc('shared-order').set({ idEmpresa: restaurant, datoPedido: 'Pedido del mismo restaurante',
    fechaRegistro: admin.firestore.Timestamp.fromDate(new Date('2026-10-19T12:00:00-05:00')), estado: 'ENTREGADO', valorDelivery: 5 });
  const data = { companyId: 'shared-company', shopId: 'shared-shop', from: '2026-10-19', to: '2026-10-19' };
  const fields = { status: true, roleName: 'pedidos', typeUser: 'comercio', companyId: data.companyId, shopId: data.shopId, referenceProfile: shop };
  for (const uid of ['shared-user-one', 'shared-user-two', 'shared-user-added-later']) {
    await account(uid).set({ ...fields, email: `${uid}@example.com` });
    const result = await history.getBusinessAgencyOrders.run(request(uid, data));
    assert.equal(result.items.length, 1); assert.equal(result.items[0].id, 'shared-order');
  }
  assert.equal((await shop.get()).data().empresa_agencia_ref.path, restaurant.path);
  await account('shared-inactive').set({ ...fields, status: false });
  await account('shared-admin').set({ ...fields, roleName: 'admin' });
  await account('shared-other-shop').set({ ...fields, shopId: 'another-shop', referenceProfile: db.doc('empresas/shared-company/comercios/another-shop') });
  for (const uid of ['shared-inactive', 'shared-admin', 'shared-other-shop']) await rejects(history.getBusinessAgencyOrders.run(request(uid, data)), 'permission-denied');
});
