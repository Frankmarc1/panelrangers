import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  FaExternalLinkAlt,
  FaMapMarkedAlt,
  FaReceipt,
  FaSyncAlt,
} from 'react-icons/fa';

import {
  CotizadorProControl,
  CotizadorStatusBadges,
} from '../../app/business/stores/CotizadorProControl';
import {
  CotizadorInboxItem,
  fetchBlockedCotizadorStores,
  formatFirestoreDate,
  getDeferredPaymentRestaurantRef,
  getDeferredPaymentSchedule,
  getDeferredPaymentTerms,
  watchPendingPaymentRequests,
} from '../../app/business/stores/helpers/cotizadorPro';
import { Dashboard } from '../../layout/Dashboard/Dashboard';

type ActiveTab = 'PENDING_PAYMENTS' | 'BLOCKED_QUOTER';

const CotizadorProInboxPage = () => {
  const [blocked, setBlocked] = useState<CotizadorInboxItem[]>([]);
  const [pendingPayments, setPendingPayments] = useState<CotizadorInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadingPending, setLoadingPending] = useState(true);
  const [pendingError, setPendingError] = useState('');
  const [pendingVersion, setPendingVersion] = useState(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>('PENDING_PAYMENTS');
  const [selected, setSelected] = useState<{ companyId: string; shopId: string } | null>(
    null
  );

  const loadInbox = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setBlocked(await fetchBlockedCotizadorStores());
    } catch (err: any) {
      console.error('COTIZADOR_INBOX_LOAD_ERROR:', err);
      const code = String(err?.code || '');
      if (code === 'failed-precondition') {
        setError(
          'La bandeja requiere los índices de grupo de colecciones de Cotizador Pro. Puedes gestionar cada sucursal directamente desde Empresas → Tiendas.'
        );
      } else if (code === 'permission-denied') {
        setError(
          'Sin permisos para consultar el grupo de colecciones comercios. Verifica que hayas iniciado sesión con una cuenta administrativa activa.'
        );
      } else {
        setError('No se pudo cargar la bandeja de Cotizador Pro.');
      }
      toast.error('No se pudo actualizar la bandeja de Cotizador Pro.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    setLoadingPending(true);
    setPendingError('');
    return watchPendingPaymentRequests((items) => {
      setPendingPayments(items);
      setLoadingPending(false);
    }, () => {
      setPendingError('No se pudo consultar la bandeja de solicitudes pendientes.');
      setLoadingPending(false);
    });
  }, [pendingVersion]);

  const currentItems =
    activeTab === 'PENDING_PAYMENTS' ? pendingPayments : blocked;
  const currentError = activeTab === 'PENDING_PAYMENTS' ? pendingError : error;
  const currentLoading = activeTab === 'PENDING_PAYMENTS' ? loadingPending : loading;

  return (
    <Dashboard>
      <div className="mx-auto max-w-6xl space-y-5">
        <section className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
          <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-6 py-5 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.24em] text-indigo-300">
                  Cotizador Pro · Bandeja administrativa
                </p>
                <h1 className="mt-1 text-2xl font-black">
                  Activación de Cotizador y Pagos «Pagaré después»
                </h1>
                <p className="mt-1 max-w-2xl text-sm text-slate-300">
                  Revisa en un solo lugar las sucursales bloqueadas al llegar a 10 consultas de Google Directions sin entregas y las solicitudes pendientes para habilitar «Pagaré después».
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm gap-2 border-white/15 bg-white/10 text-white hover:bg-white/20"
                disabled={currentLoading}
                onClick={() => { loadInbox(); setPendingVersion((value) => value + 1); }}
              >
                <FaSyncAlt className={currentLoading ? 'animate-spin' : ''} />
                {currentLoading ? 'Actualizando…' : 'Actualizar'}
              </button>
            </div>
          </div>

          <div className="grid gap-3 border-b border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setActiveTab('PENDING_PAYMENTS')}
              className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
                activeTab === 'PENDING_PAYMENTS'
                  ? 'border-amber-300 bg-amber-50 shadow-sm'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <FaReceipt />
                </span>
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-slate-500">
                    Solicitudes «Pagaré después»
                  </p>
                  <p className="text-sm font-bold text-slate-800">
                    Pendientes de revisión
                  </p>
                </div>
              </div>
              <span className="text-2xl font-black text-amber-700">
                {pendingPayments.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('BLOCKED_QUOTER')}
              className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
                activeTab === 'BLOCKED_QUOTER'
                  ? 'border-red-300 bg-red-50 shadow-sm'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-100 text-red-700">
                  <FaMapMarkedAlt />
                </span>
                <div>
                  <p className="text-xs font-black uppercase tracking-wide text-slate-500">
                    Cotizador Pro bloqueado
                  </p>
                  <p className="text-sm font-bold text-slate-800">
                    10/10 consultas sin entrega
                  </p>
                </div>
              </div>
              <span className="text-2xl font-black text-red-700">
                {blocked.length}
              </span>
            </button>
          </div>
        </section>

        {selected && (
          <CotizadorProControl
            key={`${selected.companyId}/${selected.shopId}`}
            companyId={selected.companyId}
            shopId={selected.shopId}
            onClose={() => {
              setSelected(null);
              loadInbox();
            }}
          />
        )}

        {currentError && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900"
          >
            {currentError}
          </div>
        )}

        <section className="overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-black text-slate-900">
              {activeTab === 'PENDING_PAYMENTS'
                ? 'Sucursales que solicitaron «Pagaré después»'
                : 'Sucursales bloqueadas por límite de 10 consultas Directions'}
            </h2>
          </div>

          {currentLoading ? (
            <div className="p-8 text-center text-sm font-semibold text-slate-500">
              Consultando sucursales…
            </div>
          ) : currentItems.length === 0 ? (
            <div className="p-8 text-center text-sm font-semibold text-slate-500">
              {activeTab === 'PENDING_PAYMENTS'
                ? 'No hay solicitudes pendientes de pagos acumulados en este momento.'
                : 'No hay sucursales bloqueadas en Cotizador Pro en este momento.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Sucursal</th>
                    <th>Solicitud de pago</th>
                    <th>Estado Cotizador Pro</th>
                    <th>Fecha</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {currentItems.map((item) => {
                    const terms = getDeferredPaymentTerms(item.data.pagosAcumuladosSolicitud);
                    const hasPaymentLink = terms && getDeferredPaymentRestaurantRef(item.data, terms);
                    const isSelected =
                      selected?.companyId === item.companyId &&
                      selected?.shopId === item.shopId;

                    return (
                      <tr key={item.commercePath}>
                        <td>
                          <p className="font-bold text-slate-900">{item.storeName}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            Empresa: {item.companyId} · Sucursal: {item.shopId}
                          </p>
                        </td>
                        <td>
                          {hasPaymentLink ? (
                            <div className="text-xs text-slate-600">
                              <p className="font-bold text-slate-900">Rangers Delivery</p>
                              <p>{getDeferredPaymentSchedule(terms)}</p>
                            </div>
                          ) : item.data.pagosAcumuladosSolicitudEstado === 'PENDIENTE' ? (
                            <span className="text-xs font-semibold text-amber-800">Por completar en la app</span>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </td>
                        <td>
                          <CotizadorStatusBadges store={item.data} compact />
                        </td>
                        <td className="text-xs font-semibold text-slate-600">
                          {activeTab === 'PENDING_PAYMENTS'
                            ? formatFirestoreDate(item.data.pagosAcumuladosSolicitadoAt) ||
                              'Sin fecha'
                            : formatFirestoreDate(item.data.cotizadorUltimaConsultaAt) ||
                              'Sin fecha'}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              className={`btn btn-xs ${
                                isSelected ? 'btn-primary' : 'btn-outline btn-primary'
                              }`}
                              onClick={() =>
                                setSelected({
                                  companyId: item.companyId,
                                  shopId: item.shopId,
                                })
                              }
                            >
                              {isSelected ? 'Editando' : 'Gestionar'}
                            </button>

                            <Link
                              href={`/empresas/${item.companyId}/tiendas?shopId=${item.shopId}`}
                            >
                              <a className="btn btn-ghost btn-xs gap-1">
                                Tienda <FaExternalLinkAlt className="text-[10px]" />
                              </a>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Dashboard>
  );
};

export default CotizadorProInboxPage;
