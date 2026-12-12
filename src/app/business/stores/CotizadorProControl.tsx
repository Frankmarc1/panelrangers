import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import Swal from 'sweetalert2';
import {
  FaCheckCircle,
  FaExclamationTriangle,
  FaMapMarkedAlt,
  FaReceipt,
  FaTimes,
} from 'react-icons/fa';

import { auth_client, db_client } from '../../../firebase/client';
import {
  actualizarCotizadorSucursal,
  actualizarPagosAcumuladosSucursal,
  canManageCotizador,
  CotizadorStoreFields,
  formatFirestoreDate,
  getCotizadorStatus,
  getDeferredPaymentRestaurantRef,
  getDeferredPaymentSchedule,
  getDeferredPaymentTerms,
  getPagosAcumuladosStatus,
  isLinkedDeferredPaymentRestaurant,
  RANGERS_DELIVERY_AGENCY_PATH,
} from './helpers/cotizadorPro';

interface CotizadorProControlProps {
  companyId: string;
  shopId: string;
  onClose?: () => void;
}

export function CotizadorStatusBadges({
  store,
  compact = false,
}: {
  store?: CotizadorStoreFields | null;
  compact?: boolean;
}) {
  const cotizador = getCotizadorStatus(store);
  const pagos = getPagosAcumuladosStatus(store);

  const cotizadorBadgeClass =
    cotizador.state === 'ACTIVE'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : cotizador.state === 'BLOCKED'
        ? 'bg-red-50 text-red-700 border-red-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  const pagosBadgeClass =
    pagos.state === 'ENABLED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : pagos.state === 'PENDING'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <div className={`flex flex-wrap gap-1.5 ${compact ? 'flex-col items-start' : ''}`}>
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${cotizadorBadgeClass}`}
      >
        Cotizador: {cotizador.label}
      </span>
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${pagosBadgeClass}`}
      >
        Pagaré después: {pagos.label}
      </span>
    </div>
  );
}

export function CotizadorProControl({
  companyId,
  shopId,
  onClose,
}: CotizadorProControlProps) {
  const [store, setStore] = useState<CotizadorStoreFields | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingCotizador, setSavingCotizador] = useState(false);
  const [savingPagos, setSavingPagos] = useState(false);
  const [canManage, setCanManage] = useState<boolean | null>(null);
  const [linkCheck, setLinkCheck] = useState<
    { path: string; restaurantName: string } | { path: string; warning: string } | null
  >(null);

  useEffect(() => {
    if (!companyId || !shopId) return;
    setLoading(true);
    setLoadError('');

    const shopRef = doc(db_client, 'empresas', companyId, 'comercios', shopId);
    const unsubscribe = onSnapshot(
      shopRef,
      (snap) => {
        if (!snap.exists()) {
          setStore(null);
          setLoadError('La sucursal seleccionada no existe.');
          setLoading(false);
          return;
        }
        setStore({ id: snap.id, ...(snap.data() as CotizadorStoreFields) });
        setLoading(false);
      },
      (err) => {
        console.error('COTIZADOR_PRO_SNAPSHOT_ERROR:', err);
        setLoadError('No se pudo leer la configuración de esta sucursal.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [companyId, shopId]);

  const uid = auth_client.currentUser?.uid;
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db_client, 'accounts', 'very-masters', 'account', uid),
      (snap) => setCanManage(canManageCotizador(snap.data())),
      () => setCanManage(false)
    );
  }, [uid]);

  const terms = getDeferredPaymentTerms(store?.pagosAcumuladosSolicitud);
  const restaurantPath = store && terms ? getDeferredPaymentRestaurantRef(store, terms)?.path : undefined;

  useEffect(() => {
    if (!restaurantPath) return;

    setLinkCheck(null);
    let agencyExists: boolean | undefined;
    let restaurantName: string | null | undefined;
    const shopRef = doc(db_client, 'empresas', companyId, 'comercios', shopId);
    const updateCheck = () => {
      if (agencyExists === false) {
        setLinkCheck({ path: restaurantPath, warning: 'Falta la agencia de cobro Rangers Delivery.' });
      } else if (restaurantName === null) {
        setLinkCheck({
          path: restaurantPath,
          warning: 'El restaurante de cobro de Rangers Delivery debe estar activo y vinculado a esta sucursal.',
        });
      } else if (agencyExists && restaurantName !== undefined) {
        setLinkCheck({ path: restaurantPath, restaurantName });
      }
    };
    const handleError = () =>
      setLinkCheck({ path: restaurantPath, warning: 'No se pudo verificar el vínculo con Rangers Delivery.' });

    const unsubscribeAgency = onSnapshot(doc(db_client, RANGERS_DELIVERY_AGENCY_PATH), (snap) => {
      agencyExists = snap.exists();
      updateCheck();
    }, handleError);
    const unsubscribeRestaurant = onSnapshot(doc(db_client, restaurantPath), (snap) => {
      const restaurant = snap.data();
      restaurantName = isLinkedDeferredPaymentRestaurant(restaurant, shopRef)
        ? String(restaurant?.nombre || '')
        : null;
      updateCheck();
    }, handleError);

    return () => {
      unsubscribeAgency();
      unsubscribeRestaurant();
    };
  }, [companyId, shopId, restaurantPath]);

  const paymentLink = restaurantPath && linkCheck?.path === restaurantPath ? linkCheck : null;

  const cotizador = getCotizadorStatus(store);
  const pagos = getPagosAcumuladosStatus(store);
  const canEnablePayments = paymentLink !== null && 'restaurantName' in paymentLink;
  const paymentRequirement = !terms
    ? 'La sucursal debe completar el calendario y aceptar los términos vigentes desde el Cotizador Pro de la app.'
    : !restaurantPath
      ? 'La solicitud necesita un vínculo con el restaurante de cobro de Rangers Delivery. La sucursal puede actualizarla desde la app.'
      : paymentLink && 'warning' in paymentLink ? paymentLink.warning : '';
  const storeName = String(store?.nombre || store?.nickName || shopId);
  const lastQueryDate = formatFirestoreDate(store?.cotizadorUltimaConsultaAt);
  const lastActivatedDate = formatFirestoreDate(store?.cotizadorActivadoAt);
  const lastPaymentRequestDate = formatFirestoreDate(store?.pagosAcumuladosSolicitadoAt);
  const lastPaymentUpdatedDate = formatFirestoreDate(store?.pagosAcumuladosActualizadoAt);

  const handleToggleCotizador = async (activar: boolean, reiniciarContador = false) => {
    if (!canManage) return;
    try {
      setSavingCotizador(true);
      await actualizarCotizadorSucursal({
        companyId,
        shopId,
        activar,
        reiniciarContador,
      });
      toast.success(
        reiniciarContador
          ? 'Consultas reiniciadas a 0 de 10.'
          : activar
            ? 'Cotizador Pro activado sin límite para esta sucursal.'
            : 'Cotizador Pro devuelto al límite de 10 consultas sin entrega.'
      );
    } catch (error: any) {
      console.error('UPDATE_COTIZADOR_ERROR:', error);
      toast.error(
        error?.code === 'permission-denied'
          ? 'Sin permisos para modificar Cotizador Pro en esta sucursal.'
          : error?.message || 'No se pudo actualizar Cotizador Pro.'
      );
    } finally {
      setSavingCotizador(false);
    }
  };

  const handleResetCotizador = async () => {
    const result = await Swal.fire({
      title: '¿Reiniciar las consultas?',
      text: `El contador de ${storeName} volverá a 0 de 10 y se levantará el bloqueo de prueba.`,
      showCancelButton: true,
      confirmButtonText: 'Reiniciar',
      cancelButtonText: 'Cancelar',
    });
    if (result.isConfirmed) await handleToggleCotizador(false, true);
  };

  const handleTogglePagos = async (habilitar: boolean, esRechazo = false) => {
    if (!canManage || (habilitar && !canEnablePayments) || (esRechazo && !pagos.isPending)) return;

    try {
      setSavingPagos(true);
      await actualizarPagosAcumuladosSucursal({
        companyId,
        shopId,
        habilitar,
        reviewedTerms: terms ?? undefined,
        esRechazo,
        pendingReview: pagos.isPending ? { requestedAt: store?.pagosAcumuladosSolicitadoAt } : undefined,
      });
      toast.success(
        esRechazo
          ? 'Solicitud de pagos acumulados rechazada.'
          : habilitar
          ? 'Pagos «Pagaré después» habilitados en esta sucursal.'
          : 'Pagos «Pagaré después» deshabilitados (solo cobro directo).'
      );
    } catch (error: any) {
      console.error('UPDATE_PAGOS_ACUMULADOS_ERROR:', error);
      toast.error(
        error?.code === 'permission-denied'
          ? 'Sin permisos para modificar «Pagaré después» en esta sucursal.'
          : error?.message || 'No se pudo actualizar «Pagaré después».'
      );
    } finally {
      setSavingPagos(false);
    }
  };

  const handleRejectPayment = async () => {
    const result = await Swal.fire({
      title: '¿Rechazar la solicitud?',
      text: `Se rechazará la solicitud de pagos acumulados de ${storeName}.`,
      showCancelButton: true,
      confirmButtonText: 'Rechazar',
      cancelButtonText: 'Cancelar',
    });
    if (result.isConfirmed) await handleTogglePagos(false, true);
  };

  const cotizadorBadgeClass =
    cotizador.state === 'ACTIVE'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : cotizador.state === 'BLOCKED'
        ? 'bg-red-100 text-red-800 border-red-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  const pagosBadgeClass =
    pagos.state === 'ENABLED'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : pagos.state === 'PENDING'
        ? 'bg-amber-100 text-amber-800 border-amber-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-indigo-600">
            Cotizador Pro · Control por sucursal
          </p>
          <h3 className="mt-0.5 text-lg font-black text-slate-900">
            {loading ? 'Cargando sucursal…' : storeName}
          </h3>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
            empresas/{companyId}/comercios/{shopId}
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            className="btn btn-ghost btn-sm gap-1 text-slate-600"
            onClick={onClose}
            aria-label="Cerrar panel de Cotizador Pro"
          >
            <FaTimes /> Cerrar
          </button>
        )}
      </div>

      {!loading && !loadError && canManage === false && (
        <p className="mb-4 text-sm text-slate-600">
          Para cambiar esta configuración se requiere un perfil activo de Very Admin o jefe.
        </p>
      )}
      {loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700"
        >
          {loadError}
        </div>
      ) : loading ? (
        <div className="py-6 text-center text-sm font-semibold text-slate-500">
          Cargando estado en tiempo real…
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Control 1: Cotizador Pro (Consultas de mapa / Directions) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                    <FaMapMarkedAlt />
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      Cotizador Pro (Consultas de mapa / Directions)
                    </h4>
                    <p className="text-xs text-slate-500">
                      Límite de 10 rutas de Google Maps hasta concretar 1 pedido entregado.
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${cotizadorBadgeClass}`}
                >
                  {cotizador.label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-400">Consultas sin entrega</p>
                  <p className="mt-0.5 text-base font-black text-slate-800">
                    {cotizador.consultas} / {cotizador.limit}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-400">Última consulta</p>
                  <p className="mt-0.5 font-semibold text-slate-700">
                    {lastQueryDate || 'Sin registro'}
                  </p>
                </div>
              </div>

              {lastActivatedDate && (
                <p className="text-[11px] text-slate-500">
                  Último cambio administrativo:{' '}
                  <span className="font-semibold text-slate-700">
                    {lastActivatedDate}
                  </span>
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
              {pagos.isPending ? (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-sm btn-success"
                    disabled={savingPagos || canManage !== true || !canEnablePayments}
                    onClick={() => handleTogglePagos(true)}>
                    Aprobar solicitud
                  </button>
                  <button type="button" className="btn btn-sm btn-outline btn-error"
                    disabled={savingPagos || canManage !== true}
                    onClick={handleRejectPayment}>
                    Rechazar solicitud
                  </button>
                </div>
              ) : (
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="toggle toggle-success"
                  checked={cotizador.isUnlimited}
                  role="switch"
                  disabled={savingCotizador || canManage !== true}
                  onChange={(e) => handleToggleCotizador(e.target.checked)}
                />
                <span className="text-sm font-bold text-slate-800">
                  {savingCotizador
                    ? 'Guardando…'
                    : cotizador.isUnlimited
                      ? 'Cotizador Pro activado'
                      : 'Activar Cotizador Pro'}
                </span>
              </label>
              )}
              {!cotizador.isUnlimited && (cotizador.consultas > 0 || cotizador.isBlocked) && (
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  disabled={savingCotizador || canManage !== true}
                  onClick={handleResetCotizador}
                >
                  Reiniciar consultas
                </button>
              )}
            </div>
          </div>

          {/* Control 2: Pagos «Pagaré después» (Cuenta pendiente) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <FaReceipt />
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      Pagos «Pagaré después» (Cuenta pendiente)
                    </h4>
                    <p className="text-xs text-slate-500">
                      Permite registrar deliverys como deuda en Cuadres y saldos.
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${pagosBadgeClass}`}
                >
                  {pagos.label}
                </span>
              </div>

              {paymentRequirement ? (
                <div id="payment-requirement" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <FaExclamationTriangle className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <p>{paymentRequirement}</p>
                </div>
              ) : canEnablePayments ? (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <FaCheckCircle className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <p className="font-bold">
                    Rangers Delivery{paymentLink.restaurantName ? ` · ${paymentLink.restaurantName}` : ' · Vínculo verificado'}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Verificando vínculo con Rangers Delivery…</p>
              )}

              {(terms || pagos.isPending || lastPaymentRequestDate) && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
                  <p className="font-bold text-slate-800">Solicitud desde la app</p>
                  {terms && <p className="mt-0.5 font-semibold">{getDeferredPaymentSchedule(terms)}</p>}
                  <p className="mt-0.5">
                    Fecha:{' '}
                    <span className="font-semibold">
                      {lastPaymentRequestDate || 'Sin fecha'}
                    </span>
                    {store?.pagosAcumuladosSolicitadoPorNombre
                      ? ` · Sucursal: ${store.pagosAcumuladosSolicitadoPorNombre}`
                      : ''}
                  </p>
                </div>
              )}

              {store?.pagosAcumuladosMotivoRechazo && !pagos.isEnabled && (
                <p className="text-xs font-semibold text-red-700">
                  Motivo registrado: {store.pagosAcumuladosMotivoRechazo}
                </p>
              )}

              {lastPaymentUpdatedDate && (
                <p className="text-[11px] text-slate-500">
                  Última actualización:{' '}
                  <span className="font-semibold text-slate-700">
                    {lastPaymentUpdatedDate}
                  </span>
                  {store?.pagosAcumuladosActualizadoPorNombre
                    ? ` por ${store.pagosAcumuladosActualizadoPorNombre}`
                    : ''}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="toggle toggle-success"
                  checked={pagos.isEnabled}
                  role="switch"
                  aria-describedby={paymentRequirement ? 'payment-requirement' : undefined}
                  disabled={savingPagos || canManage !== true || (!pagos.isEnabled && !canEnablePayments)}
                  onChange={(e) => handleTogglePagos(e.target.checked)}
                />
                <span className="text-sm font-bold text-slate-800">
                  {savingPagos
                    ? 'Guardando…'
                    : pagos.isEnabled
                      ? 'Pagaré después habilitado'
                      : 'Habilitar Pagaré después'}
                </span>
              </label>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
