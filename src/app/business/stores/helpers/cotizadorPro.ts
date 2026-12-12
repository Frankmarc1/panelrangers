import {
  collectionGroup,
  doc,
  DocumentData,
  DocumentReference,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  refEqual,
  runTransaction,
  serverTimestamp,
  Timestamp,
  UpdateData,
  updateDoc,
  where,
} from 'firebase/firestore';

import { auth_client, db_client } from '../../../../firebase/client';

export const COTIZADOR_LIMITE_CONSULTAS = 10;
const RANGERS_DELIVERY_AGENCY_ID = 'Xqt6r8r6CWOqSj5CMeaO';
export const RANGERS_DELIVERY_AGENCY_PATH = `empresas_agencia/${RANGERS_DELIVERY_AGENCY_ID}`;

export function canManageCotizador(account: DocumentData | undefined): boolean {
  if (account?.status !== true) return false;

  return account.typeUser === 'jefe' || account.typeUser === 'VERY_ADMIN'
    || (account.role instanceof DocumentReference && refEqual(account.role, doc(db_client, 'roles', 'Cvp7Kt1sTBcilt4boJxB')));
}

export type CotizadorState = 'ACTIVE' | 'BLOCKED' | 'TRIAL';
export type PagosAcumuladosState = 'ENABLED' | 'PENDING' | 'REJECTED' | 'DISABLED';

export interface CotizadorStoreFields {
  id?: string;
  nombre?: string;
  nickName?: string;
  cotizadorIlimitadoHabilitado?: boolean;
  cotizadorConsultasSinEntrega?: number;
  cotizadorBloqueado?: boolean;
  cotizadorUltimaConsultaAt?: Timestamp | unknown;
  cotizadorActivadoAt?: Timestamp | unknown;
  cotizadorActivadoPorUid?: string;
  pagosAcumuladosHabilitado?: boolean;
  pagosAcumuladosSolicitudEstado?: string;
  pagosAcumuladosSolicitadoAt?: Timestamp | unknown;
  pagosAcumuladosSolicitadoPorUid?: string;
  pagosAcumuladosSolicitadoPorNombre?: string;
  pagosAcumuladosSolicitud?: DeferredPaymentTerms;
  pagosAcumuladosRestauranteRef?: DocumentReference;
  pagosAcumuladosVinculadoAt?: Timestamp;
  pagosAcumuladosActualizadoAt?: Timestamp | unknown;
  pagosAcumuladosActualizadoPorUid?: string;
  pagosAcumuladosActualizadoPorNombre?: string;
  pagosAcumuladosMotivoRechazo?: string | null;
}

export interface CotizadorStatusInfo {
  state: CotizadorState;
  label: string;
  consultas: number;
  limit: number;
  isUnlimited: boolean;
  isBlocked: boolean;
}

export interface PagosAcumuladosStatusInfo {
  state: PagosAcumuladosState;
  label: string;
  isEnabled: boolean;
  isPending: boolean;
  isRejected: boolean;
}

export interface DeferredPaymentTerms {
  agenciaId: string;
  restauranteId: string;
  frecuencia: 'DIARIO' | 'SEMANAL' | 'MENSUAL';
  diaSemanal?: 'MIERCOLES' | 'JUEVES' | null;
  terminosAceptados: true;
  versionTerminos: 2;
}

export interface CotizadorInboxItem {
  companyId: string;
  shopId: string;
  commercePath: string;
  storeName: string;
  data: CotizadorStoreFields;
}

export function normalizeConsultasCount(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

export function getCotizadorStatus(
  store?: CotizadorStoreFields | null
): CotizadorStatusInfo {
  const consultas = normalizeConsultasCount(store?.cotizadorConsultasSinEntrega);
  const isUnlimited = store?.cotizadorIlimitadoHabilitado === true;

  if (isUnlimited) {
    return {
      state: 'ACTIVE',
      label: 'Activo (sin límite)',
      consultas,
      limit: COTIZADOR_LIMITE_CONSULTAS,
      isUnlimited: true,
      isBlocked: false,
    };
  }

  const isBlocked =
    store?.cotizadorBloqueado === true ||
    consultas >= COTIZADOR_LIMITE_CONSULTAS;

  if (isBlocked) {
    return {
      state: 'BLOCKED',
      label: `Bloqueado (${COTIZADOR_LIMITE_CONSULTAS}/${COTIZADOR_LIMITE_CONSULTAS} consultas sin entrega)`,
      consultas,
      limit: COTIZADOR_LIMITE_CONSULTAS,
      isUnlimited: false,
      isBlocked: true,
    };
  }

  return {
    state: 'TRIAL',
    label: `En prueba (${consultas} / ${COTIZADOR_LIMITE_CONSULTAS} consultas)`,
    consultas,
    limit: COTIZADOR_LIMITE_CONSULTAS,
    isUnlimited: false,
    isBlocked: false,
  };
}

export function getPagosAcumuladosStatus(
  store?: CotizadorStoreFields | null
): PagosAcumuladosStatusInfo {
  if (store?.pagosAcumuladosHabilitado === true) {
    return {
      state: 'ENABLED',
      label: 'Habilitado',
      isEnabled: true,
      isPending: false,
      isRejected: false,
    };
  }

  const rawState = String(store?.pagosAcumuladosSolicitudEstado || '')
    .trim()
    .toUpperCase();

  if (rawState === 'PENDIENTE') {
    return {
      state: 'PENDING',
      label: 'Solicitado por el restaurante',
      isEnabled: false,
      isPending: true,
      isRejected: false,
    };
  }

  if (rawState === 'RECHAZADO') {
    return {
      state: 'REJECTED',
      label: 'Solo cobro directo',
      isEnabled: false,
      isPending: false,
      isRejected: true,
    };
  }

  return {
    state: 'DISABLED',
    label: 'Solo cobro directo',
    isEnabled: false,
    isPending: false,
    isRejected: false,
  };
}

export function buildCotizadorUpdatePayload(params: {
  activar: boolean;
  adminUid: string;
  reiniciarContador?: boolean;
  timestamp?: unknown;
}): UpdateData<DocumentData> {
  const payload: UpdateData<DocumentData> = {
    cotizadorIlimitadoHabilitado: params.activar,
    cotizadorActivadoAt: (params.timestamp ?? serverTimestamp()) as any,
    cotizadorActivadoPorUid: params.adminUid,
  };

  if (params.activar) {
    payload.cotizadorBloqueado = false;
  }

  if (params.reiniciarContador) {
    payload.cotizadorConsultasSinEntrega = 0;
    payload.cotizadorBloqueado = false;
  }

  return payload;
}

export function buildPagosAcumuladosUpdatePayload(params: {
  habilitar: boolean;
  adminUid: string;
  adminName?: string;
  motivo?: string;
  esRechazo?: boolean;
  timestamp?: unknown;
}): UpdateData<DocumentData> {
  const cleanMotivo = params.motivo?.trim() || null;
  const payload: UpdateData<DocumentData> = {
    pagosAcumuladosHabilitado: params.habilitar,
    pagosAcumuladosSolicitudEstado: params.habilitar
      ? 'APROBADO'
      : params.esRechazo
        ? 'RECHAZADO'
        : 'INACTIVO',
    pagosAcumuladosMotivoRechazo: params.habilitar ? null : cleanMotivo,
    pagosAcumuladosActualizadoAt: (params.timestamp ?? serverTimestamp()) as any,
    pagosAcumuladosActualizadoPorUid: params.adminUid,
  };

  if (params.adminName?.trim()) {
    payload.pagosAcumuladosActualizadoPorNombre = params.adminName.trim();
  }

  return payload;
}

export function parseCommerceIdsFromPath(path: string): {
  companyId: string;
  shopId: string;
} {
  const parts = String(path || '').split('/');
  const empresasIdx = parts.indexOf('empresas');
  const comerciosIdx = parts.indexOf('comercios');
  return {
    companyId: empresasIdx >= 0 ? parts[empresasIdx + 1] || '' : '',
    shopId: comerciosIdx >= 0 ? parts[comerciosIdx + 1] || '' : '',
  };
}

export function formatFirestoreDate(value: unknown): string {
  if (!value) return '';
  let date: Date | null = null;
  if (value instanceof Timestamp) {
    date = value.toDate();
  } else if (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    date = value;
  }

  if (!date || Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Timestamp) return value.toMillis();
  if (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export async function getCurrentAdminActor(): Promise<{
  uid: string;
  name: string;
}> {
  const user = auth_client.currentUser;
  if (!user) {
    throw new Error('No hay una sesión administrativa activa. Vuelve a iniciar sesión.');
  }

  let resolvedName = user.displayName || user.email || user.uid;

  try {
    const masterSnap = await getDoc(doc(db_client, 'rangers_masters', user.uid));
    if (masterSnap.exists()) {
      const data = masterSnap.data() as Record<string, unknown>;
      const candidate = String(
        data.nombre || data.name || data.username || data.displayName || ''
      ).trim();
      if (candidate) resolvedName = candidate;
    }
  } catch {
    // Fallback to auth displayName/email if profile lookup is unavailable.
  }

  return { uid: user.uid, name: resolvedName };
}

export function getDeferredPaymentTerms(value: unknown): DeferredPaymentTerms | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const {
    agenciaId, restauranteId, frecuencia, diaSemanal, terminosAceptados, versionTerminos,
  } = value as Partial<DeferredPaymentTerms>;

  if (
    Object.keys(value).some(key => ![
      'agenciaId', 'restauranteId', 'frecuencia', 'diaSemanal', 'terminosAceptados', 'versionTerminos',
    ].includes(key)) ||
    agenciaId !== RANGERS_DELIVERY_AGENCY_ID ||
    typeof restauranteId !== 'string' || !restauranteId || restauranteId.includes('/') ||
    terminosAceptados !== true || versionTerminos !== 2
  ) return null;

  switch (frecuencia) {
    case 'SEMANAL':
      if (diaSemanal !== 'MIERCOLES' && diaSemanal !== 'JUEVES') return null;
      break;
    case 'DIARIO':
    case 'MENSUAL':
      if (diaSemanal != null) return null;
      break;
    default:
      return null;
  }

  return { agenciaId, restauranteId, frecuencia, diaSemanal: diaSemanal ?? null, terminosAceptados, versionTerminos };
}

export function getDeferredPaymentSchedule(terms: DeferredPaymentTerms): string {
  switch (terms.frecuencia) {
    case 'DIARIO':
      return 'Diario, al cierre de labores';
    case 'SEMANAL':
      return terms.diaSemanal === 'MIERCOLES' ? 'Semanal, cada miércoles' : 'Semanal, cada jueves';
    case 'MENSUAL':
      return 'Mensual, el día 1 por el saldo del mes anterior';
  }
}

export function getDeferredPaymentRestaurantRef(
  store: CotizadorStoreFields,
  terms: DeferredPaymentTerms
): DocumentReference | null {
  const ref = store.pagosAcumuladosRestauranteRef;
  if (!(ref instanceof DocumentReference) || !(store.pagosAcumuladosVinculadoAt instanceof Timestamp)) {
    return null;
  }

  const expectedRef = doc(db_client, RANGERS_DELIVERY_AGENCY_PATH, 'agencia_empresas', terms.restauranteId);
  return refEqual(ref, expectedRef) ? ref : null;
}

export function isLinkedDeferredPaymentRestaurant(
  restaurant: DocumentData | undefined,
  shopRef: DocumentReference
): boolean {
  const reverseRef = restaurant?.comercio_ref;
  return reverseRef instanceof DocumentReference && refEqual(reverseRef, shopRef)
    && restaurant?.estado !== false && restaurant?.eliminado !== true;
}

export async function actualizarCotizadorSucursal(params: {
  companyId: string;
  shopId: string;
  activar: boolean;
  adminUid?: string;
  reiniciarContador?: boolean;
}) {
  const actor = params.adminUid
    ? { uid: params.adminUid, name: '' }
    : await getCurrentAdminActor();
  const shopRef = doc(db_client, 'empresas', params.companyId, 'comercios', params.shopId);

  const payload = buildCotizadorUpdatePayload({
    activar: params.activar,
    adminUid: actor.uid,
    reiniciarContador: params.reiniciarContador,
  });

  if (params.reiniciarContador) {
    await runTransaction(db_client, async (transaction) => {
      const snapshot = await transaction.get(shopRef);
      if (!snapshot.exists()) throw new Error('La sucursal seleccionada ya no existe.');
      if (snapshot.data().cotizadorIlimitadoHabilitado === true) {
        throw new Error('La sucursal ya tiene Cotizador Pro ilimitado.');
      }
      transaction.update(shopRef, payload);
    });
  } else {
    await updateDoc(shopRef, payload);
  }
  return payload;
}

export async function actualizarPagosAcumuladosSucursal(params: {
  companyId: string;
  shopId: string;
  habilitar: boolean;
  adminUid?: string;
  adminName?: string;
  motivo?: string;
  esRechazo?: boolean;
  reviewedTerms?: DeferredPaymentTerms;
  pendingReview?: { requestedAt: unknown };
}) {
  if (params.esRechazo && params.habilitar) throw new Error('Elige una sola decisión para la solicitud.');
  const actor =
    params.adminUid && params.adminName
      ? { uid: params.adminUid, name: params.adminName }
      : await getCurrentAdminActor();
  const shopRef = doc(db_client, 'empresas', params.companyId, 'comercios', params.shopId);

  const payload = buildPagosAcumuladosUpdatePayload({
    habilitar: params.habilitar,
    adminUid: params.adminUid || actor.uid,
    adminName: params.adminName || actor.name,
    motivo: params.motivo,
    esRechazo: params.esRechazo,
  });

  if (!params.habilitar && !params.esRechazo) {
    await updateDoc(shopRef, payload);
    return payload;
  }

  const reviewedTerms = getDeferredPaymentTerms(params.reviewedTerms);
  await runTransaction(db_client, async (transaction) => {
    const store = (await transaction.get(shopRef)).data() as CotizadorStoreFields | undefined;
    if (params.pendingReview || params.esRechazo) {
      const current = store?.pagosAcumuladosSolicitadoAt ?? null;
      const reviewed = params.pendingReview?.requestedAt ?? null;
      const sameRequest = current instanceof Timestamp && reviewed instanceof Timestamp
        ? current.isEqual(reviewed)
        : current === reviewed;
      if (!store || !getPagosAcumuladosStatus(store).isPending || !sameRequest) {
        throw new Error('La solicitud cambió. Actualiza y revisa la solicitud vigente.');
      }
      if (params.esRechazo) {
        delete payload.pagosAcumuladosHabilitado;
        transaction.update(shopRef, payload);
        return;
      }
    }
    const terms = getDeferredPaymentTerms(store?.pagosAcumuladosSolicitud);
    if (
      !store || !terms || !reviewedTerms ||
      terms.restauranteId !== reviewedTerms.restauranteId ||
      terms.frecuencia !== reviewedTerms.frecuencia ||
      terms.diaSemanal !== reviewedTerms.diaSemanal
    ) {
      throw new Error('Revisa la solicitud vigente y su calendario de pago antes de habilitar.');
    }

    const restaurantRef = getDeferredPaymentRestaurantRef(store, terms);
    if (!restaurantRef) {
      throw new Error('La solicitud requiere un vínculo vigente con Rangers Delivery.');
    }

    const [agency, restaurant] = await Promise.all([
      transaction.get(doc(db_client, RANGERS_DELIVERY_AGENCY_PATH)),
      transaction.get(restaurantRef),
    ]);
    if (!agency.exists() || !isLinkedDeferredPaymentRestaurant(restaurant.data(), shopRef)) {
      throw new Error('El restaurante de cobro de Rangers Delivery debe estar activo y vinculado a esta sucursal.');
    }

    transaction.update(shopRef, payload);
  });

  return payload;
}

function toInboxItem(docSnap: { id: string; ref: { path: string }; data: () => unknown }): CotizadorInboxItem {
  const data = docSnap.data() as CotizadorStoreFields;
  const { companyId, shopId } = parseCommerceIdsFromPath(docSnap.ref.path);
  return {
    companyId,
    shopId: shopId || docSnap.id,
    commercePath: docSnap.ref.path,
    storeName: String(data.nombre || data.nickName || shopId || docSnap.id),
    data,
  };
}

export async function fetchBlockedCotizadorStores(): Promise<CotizadorInboxItem[]> {
  const [blockedSnap, atLimitSnap] = await Promise.all([
    getDocs(
      query(
        collectionGroup(db_client, 'comercios'),
        where('cotizadorBloqueado', '==', true)
      )
    ),
    getDocs(
      query(
        collectionGroup(db_client, 'comercios'),
        where('cotizadorConsultasSinEntrega', '>=', COTIZADOR_LIMITE_CONSULTAS)
      )
    ),
  ]);

  const blockedDocs = new Map(
    [...blockedSnap.docs, ...atLimitSnap.docs].map(snap => [snap.ref.path, snap])
  );
  return Array.from(blockedDocs.values())
    .map(toInboxItem)
    .filter((item) => item.data.cotizadorIlimitadoHabilitado !== true)
    .sort(
      (a, b) =>
        timestampToMillis(b.data.cotizadorUltimaConsultaAt) -
        timestampToMillis(a.data.cotizadorUltimaConsultaAt)
    );

}

export function watchPendingPaymentRequests(
  onChange: (items: CotizadorInboxItem[]) => void,
  onError: (error: Error) => void
) {
  const pending = query(collectionGroup(db_client, 'comercios'),
    where('pagosAcumuladosSolicitudEstado', '==', 'PENDIENTE'));
  return onSnapshot(pending, (snapshot) => onChange(snapshot.docs
    .map(toInboxItem)
    .filter((item) => item.companyId && item.data.pagosAcumuladosHabilitado !== true)
    .sort((a, b) => timestampToMillis(b.data.pagosAcumuladosSolicitadoAt) -
      timestampToMillis(a.data.pagosAcumuladosSolicitadoAt))), onError);
}
