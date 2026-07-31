import {
  collection,
  doc,
  DocumentData,
  DocumentReference,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import Head from 'next/head';
import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  FaCheck,
  FaEye,
  FaHandHoldingUsd,
  FaSearch,
  FaTimes,
} from 'react-icons/fa';

import {
  ACTIVE_AGREEMENT_STATUSES,
  buildSchedule,
  calculateTotalReturnCents,
  fromCents,
  getNextReturn,
  parseLocalDate,
  toCents,
} from '../../app/supportFund/helpers';
import {
  formatPen,
  formatOptionalPen,
  formatSupportDateTime,
  formatSupportPercentage,
  formatSupportPeriod,
  getSuggestedSupportApprovalAmount,
  hasAvailabilitySnapshot,
  isRequestedAmountWithinSnapshot,
  validateSupportApprovalAmount,
} from '../../app/supportFund/rangerSupport';
import { currencyFormat } from '../../components/Utils/formatNumbers';
import { auth_client, db_client } from '../../firebase/client';
import { Dashboard } from '../../layout/Dashboard/Dashboard';
import {
  DailyReturn,
  SupportAgreement,
  SupportRequest,
  SupportRequestStatus,
} from '../../types/supportFund';
import {
  normalizePeruPhoneForSearch,
  normalizeTextForSearch,
} from '../../utils/phone';

type Tab =
  | 'RESUMEN'
  | 'SOLICITUDES'
  | 'APOYOS'
  | 'APOYOS_COMPLETADOS'
  | 'DEVOLUCIONES'
  | 'REPORTES';

type ObservationAction =
  | { type: 'REJECT_REQUEST'; request: SupportRequest }
  | { type: 'REQUEST_INFO'; request: SupportRequest }
  | {
      type: 'OBSERVE_RETURN';
      agreement: SupportAgreement;
      dailyReturn: DailyReturn;
    };

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'RESUMEN', label: 'Resumen' },
  { id: 'SOLICITUDES', label: 'Solicitudes' },
  { id: 'APOYOS', label: 'Apoyos activos' },
  { id: 'APOYOS_COMPLETADOS', label: 'Apoyos completados' },
  { id: 'DEVOLUCIONES', label: 'Devoluciones' },
  { id: 'REPORTES', label: 'Reportes' },
];

const REQUEST_FILTERS: Array<{
  value: 'TODAS' | SupportRequestStatus;
  label: string;
}> = [
  { value: 'TODAS', label: 'Todas' },
  { value: 'SOLICITADO', label: 'Solicitado' },
  { value: 'EN_REVISION', label: 'En revisión' },
  { value: 'APROBADO', label: 'Aprobado' },
  { value: 'COMPLETADO', label: 'Completado' },
  { value: 'RECHAZADO', label: 'Rechazado' },
];

const tableHeaderClass =
  'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500';
const tableCellClass = 'whitespace-nowrap px-4 py-3 text-sm text-gray-700';

const getTodayInput = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const timestampMillis = (value: unknown): number => {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
};

const formatDate = (value: unknown): string => {
  if (!value) return '-';
  try {
    const date =
      value instanceof Timestamp
        ? value.toDate()
        : typeof (value as { toDate?: unknown }).toDate === 'function'
          ? (value as { toDate: () => Date }).toDate()
          : new Date(String(value));
    return date.toLocaleDateString('es-PE');
  } catch {
    return '-';
  }
};

const getReferenceId = (reference: DocumentReference | null): string =>
  reference?.id || '-';

const requestStatusLabel = (status: string): string => {
  const labels: Record<string, string> = {
    SOLICITADO: 'Solicitado',
    EN_REVISION: 'En revisión',
    APROBADO: 'Aprobado',
    RECHAZADO: 'Rechazado',
    COMPLETADO: 'Completado',
  };
  return labels[status] || status.replace(/_/g, ' ');
};

const agreementStatusLabel = (status: string): string => {
  const labels: Record<string, string> = {
    ACTIVO: 'Activo',
    AL_DIA: 'Activo',
    EN_ATRASO: 'Observado',
    OBSERVADO: 'Observado',
    COMPLETADO: 'Completado',
    CERRADO: 'Completado',
  };
  return labels[status] || status.replace(/_/g, ' ');
};

const returnStatusLabel = (status: string): string => {
  const labels: Record<string, string> = {
    PENDIENTE: 'Pendiente',
    EN_REVISION: 'En revisión',
    VERIFICADO: 'Verificado',
    OBSERVADO: 'Observado',
  };
  return labels[status] || status.replace(/_/g, ' ');
};

const statusClass = (status: string): string => {
  if (['APROBADO', 'ACTIVO', 'AL_DIA', 'VERIFICADO', 'COMPLETADO', 'CERRADO'].includes(status)) {
    return 'bg-emerald-100 text-emerald-700';
  }
  if (['RECHAZADO', 'OBSERVADO', 'EN_ATRASO'].includes(status)) {
    return 'bg-red-100 text-red-700';
  }
  if (status === 'EN_REVISION') return 'bg-amber-100 text-amber-700';
  return 'bg-blue-100 text-blue-700';
};

const getAdminReference = (): DocumentReference | null => {
  const uid = auth_client.currentUser?.uid;
  return uid ? doc(db_client, 'rangers_masters', uid) : null;
};

const mapRequest = (id: string, data: DocumentData): SupportRequest =>
  ({ ...data, id }) as SupportRequest;

const mapAgreement = (id: string, data: DocumentData): SupportAgreement =>
  ({ ...data, id }) as SupportAgreement;

const mapDailyReturn = (
  id: string,
  agreementId: string,
  data: DocumentData
): DailyReturn =>
  ({ ...data, id, agreementId: data.agreementId || agreementId }) as DailyReturn;

const ErrorMessage = ({ children }: { children: ReactNode }) => (
  <div className='rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700'>
    {children}
  </div>
);

const EmptyState = ({ message }: { message: string }) => (
  <div className='flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-gray-500'>
    <FaHandHoldingUsd className='mb-3 text-4xl text-gray-300' />
    <p>{message}</p>
  </div>
);

const LoadingState = ({ message = 'Cargando información...' }: { message?: string }) => (
  <div className='flex min-h-[220px] items-center justify-center rounded-xl bg-white text-sm font-medium text-gray-500'>
    <span className='mr-3 h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent' />
    {message}
  </div>
);

const StatusBadge = ({ status, kind }: { status: string; kind: 'request' | 'agreement' | 'return' }) => {
  const label =
    kind === 'request'
      ? requestStatusLabel(status)
      : kind === 'agreement'
        ? agreementStatusLabel(status)
        : returnStatusLabel(status);
  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusClass(status)}`}>
      {label}
    </span>
  );
};

const Modal = ({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) => (
  <div className='fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4'>
    <div className={`max-h-[92vh] w-full overflow-y-auto rounded-2xl bg-white shadow-2xl ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>
      <div className='sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-4'>
        <h2 className='text-lg font-bold text-gray-900'>{title}</h2>
        <button type='button' onClick={onClose} className='rounded-full p-2 text-gray-500 hover:bg-gray-100' aria-label='Cerrar'>
          <FaTimes />
        </button>
      </div>
      <div className='p-6'>{children}</div>
    </div>
  </div>
);

const StatCard = ({ label, value, accent = 'blue' }: { label: string; value: string | number; accent?: 'blue' | 'amber' | 'green' | 'purple' }) => {
  const accentClass = {
    blue: 'border-blue-500',
    amber: 'border-amber-500',
    green: 'border-emerald-500',
    purple: 'border-purple-500',
  }[accent];
  return (
    <div className={`rounded-xl border border-gray-200 border-l-4 bg-white p-5 shadow-sm ${accentClass}`}>
      <p className='text-sm text-gray-500'>{label}</p>
      <p className='mt-2 text-2xl font-bold text-gray-900'>{value}</p>
    </div>
  );
};

const SupportRequestSnapshotDetail = ({
  request,
}: {
  request: SupportRequest;
}) => {
  const hasSnapshot = hasAvailabilitySnapshot(request);
  const comparison = isRequestedAmountWithinSnapshot(request);
  const suggestedAmount = getSuggestedSupportApprovalAmount(request);

  if (!hasSnapshot) {
    return (
      <div className='rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600'>
        Información de disponibilidad no registrada en esta solicitud.
      </div>
    );
  }

  return (
    <div className='rounded-xl border border-blue-100 bg-blue-50 p-4'>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
        <h3 className='font-bold text-blue-950'>
          Disponibilidad registrada en la solicitud
        </h3>
        {comparison === true && (
          <span className='rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700'>
            Dentro del monto disponible
          </span>
        )}
        {comparison === false && (
          <span className='rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800'>
            El monto solicitado supera el monto disponible registrado.
          </span>
        )}
      </div>
      <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        <Detail
          label='Monto solicitado'
          value={formatPen(request.requestedAmount)}
        />
        <Detail
          label='Monto disponible al solicitar'
          value={formatPen(request.availableAmountSnapshot)}
        />
        <Detail
          label='Monto sugerido'
          value={formatPen(suggestedAmount)}
        />
        <Detail
          label='Periodo evaluado al solicitar'
          value={formatSupportPeriod(
            request.eligibilityPeriodStartSnapshot,
            request.eligibilityPeriodEndSnapshot
          )}
        />
        <Detail
          label='Total de deliveries'
          value={formatOptionalPen(request.eligibilityTotalDeliveriesSnapshot)}
        />
        <Detail
          label='Valor de reportes'
          value={formatOptionalPen(request.eligibilityTotalReportValueSnapshot)}
        />
        <Detail
          label='Base evaluada'
          value={formatOptionalPen(request.eligibilityBaseAmountSnapshot)}
        />
        <Detail
          label='Fecha del cálculo utilizado'
          value={formatSupportDateTime(
            request.eligibilityCalculatedAtSnapshot
          )}
        />
        <Detail
          label='Porcentaje aplicado'
          value={formatSupportPercentage(
            request.eligibilityPercentageSnapshot
          )}
        />
        <Detail
          label='Actualizado por'
          value={request.eligibilityCalculatedByNameSnapshot || '-'}
        />
      </div>
    </div>
  );
};

const FondoApoyoPage = () => {
  const [activeTab, setActiveTab] = useState<Tab>('RESUMEN');
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [agreements, setAgreements] = useState<SupportAgreement[]>([]);
  const [returnsByAgreement, setReturnsByAgreement] = useState<Record<string, DailyReturn[]>>({});
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [agreementsLoading, setAgreementsLoading] = useState(true);
  const [returnsLoading, setReturnsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [requestFilter, setRequestFilter] = useState<'TODAS' | SupportRequestStatus>('TODAS');
  const [search, setSearch] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<SupportRequest | null>(null);
  const [approvalRequest, setApprovalRequest] = useState<SupportRequest | null>(null);
  const [selectedAgreement, setSelectedAgreement] = useState<SupportAgreement | null>(null);
  const [manualAgreement, setManualAgreement] = useState<SupportAgreement | null>(null);
  const [observationAction, setObservationAction] = useState<ObservationAction | null>(null);
  const [observation, setObservation] = useState('');
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState({
    amount: '',
    serviceFeePercent: '25',
    days: '30',
    scheduleType: 'FIJO' as 'FIJO' | 'DECRECIENTE',
    startDate: getTodayInput(),
  });
  const [manualReturn, setManualReturn] = useState({ dailyReturnId: '', operationCode: '' });

  useEffect(() => {
    const user = auth_client.currentUser;

    if (!user) {
      console.warn('[Fondo de Apoyo] Usuario Firebase no disponible al montar la página.');
      return;
    }

    const accountRef = doc(
      db_client,
      'accounts',
      'very-masters',
      'account',
      user.uid
    );

    getDoc(accountRef)
      .then((snapshot) => {
        const account = snapshot.data();

        console.info('[Fondo de Apoyo] Cuenta administrativa resuelta', {
          uid: user.uid,
          accountPath: accountRef.path,
          exists: snapshot.exists(),
          roleField: 'typeUser',
          resolvedRole: account?.typeUser || null,
          status: account?.status ?? null,
        });
      })
      .catch((error) => {
        console.error('[Fondo de Apoyo] No se pudo resolver la cuenta administrativa.', {
          uid: user.uid,
          accountPath: accountRef.path,
          error,
        });
      });
  }, []);

  useEffect(() => {
    setRequestsLoading(true);
    const unsubscribe = onSnapshot(
      collection(db_client, 'support_requests'),
      (snapshot) => {
        const data = snapshot.docs
          .map((item) => mapRequest(item.id, item.data()))
          .sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
        setRequests(data);
        setRequestsLoading(false);
      },
      (error) => {
        console.error(error);
        setLoadError('No se pudieron cargar las solicitudes.');
        setRequestsLoading(false);
        toast.error('No se pudieron cargar las solicitudes.');
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    setAgreementsLoading(true);
    const unsubscribe = onSnapshot(
      collection(db_client, 'support_agreements'),
      (snapshot) => {
        const data = snapshot.docs
          .map((item) => mapAgreement(item.id, item.data()))
          .sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt));
        setAgreements(data);
        setAgreementsLoading(false);
      },
      (error) => {
        console.error(error);
        setLoadError('No se pudieron cargar los apoyos.');
        setAgreementsLoading(false);
        toast.error('No se pudieron cargar los apoyos.');
      }
    );
    return unsubscribe;
  }, []);

  const agreementIds = useMemo(
    () => agreements.map((agreement) => agreement.id).sort().join('|'),
    [agreements]
  );

  useEffect(() => {
    const ids = agreementIds ? agreementIds.split('|') : [];
    if (ids.length === 0) {
      setReturnsByAgreement({});
      setReturnsLoading(false);
      return;
    }

    setReturnsLoading(true);
    setReturnsByAgreement((current) =>
      ids.reduce<Record<string, DailyReturn[]>>((next, id) => {
        next[id] = current[id] || [];
        return next;
      }, {})
    );
    const initialized = new Set<string>();
    const unsubscribes = ids.map((agreementId) =>
      onSnapshot(
        collection(db_client, 'support_agreements', agreementId, 'daily_returns'),
        (snapshot) => {
          const data = snapshot.docs
            .map((item) => mapDailyReturn(item.id, agreementId, item.data()))
            .sort((a, b) => a.dayNumber - b.dayNumber);
          setReturnsByAgreement((current) => ({ ...current, [agreementId]: data }));
          initialized.add(agreementId);
          if (initialized.size === ids.length) setReturnsLoading(false);
        },
        (error) => {
          console.error(error);
          initialized.add(agreementId);
          setReturnsByAgreement((current) => ({ ...current, [agreementId]: [] }));
          if (initialized.size === ids.length) setReturnsLoading(false);
          toast.error('No se pudo cargar un cronograma.');
        }
      )
    );
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [agreementIds]);

  useEffect(() => {
    setSelectedAgreement((current) => {
      if (!current) return current;
      return agreements.find((agreement) => agreement.id === current.id) || current;
    });
  }, [agreements]);

  const activeAgreements = useMemo(
    () => agreements.filter((agreement) => ACTIVE_AGREEMENT_STATUSES.has(agreement.status)),
    [agreements]
  );

  const completedAgreements = useMemo(
    () => agreements.filter((agreement) => ['COMPLETADO', 'CERRADO'].includes(agreement.status)),
    [agreements]
  );

  const allReturns = useMemo(
    () => Object.values(returnsByAgreement).reduce<DailyReturn[]>((all, items) => all.concat(items), []),
    [returnsByAgreement]
  );

  const returnsInReview = useMemo(() => {
    const activeIds = new Set(activeAgreements.map((agreement) => agreement.id));
    return allReturns
      .filter((item) => item.status === 'EN_REVISION' && activeIds.has(item.agreementId))
      .sort((a, b) => timestampMillis(a.uploadedAt) - timestampMillis(b.uploadedAt));
  }, [activeAgreements, allReturns]);

  const agreementMap = useMemo(
    () => new Map(agreements.map((agreement) => [agreement.id, agreement])),
    [agreements]
  );

  const stats = useMemo(() => ({
    pendingRequests: requests.filter((item) => item.status === 'SOLICITADO').length,
    inReview: requests.filter((item) => item.status === 'EN_REVISION').length,
    active: activeAgreements.length,
    completed: completedAgreements.length,
    delivered: agreements.reduce((sum, item) => sum + Number(item.approvedAmount || 0), 0),
    returned: agreements.reduce((sum, item) => sum + Number(item.totalReturned || 0), 0),
    pending: agreements.reduce((sum, item) => sum + Number(item.pendingReturnAmount || 0), 0),
    observedReturns: allReturns.filter((item) => item.status === 'OBSERVADO').length,
  }), [activeAgreements, allReturns, agreements, completedAgreements, requests]);

  const filteredRequests = useMemo(() => {
    const normalizedSearch = normalizeTextForSearch(search);
    const phoneSearch = normalizePeruPhoneForSearch(search);
    return requests.filter((request) => {
      if (requestFilter !== 'TODAS' && request.status !== requestFilter) return false;
      if (!normalizedSearch) return true;
      const searchable = normalizeTextForSearch(
        `${request.applicantName || ''} ${request.applicantDni || ''} ${request.applicantPhone || ''}`
      );
      const phone = normalizePeruPhoneForSearch(request.applicantPhone);
      return searchable.includes(normalizedSearch) || Boolean(phoneSearch && phone.includes(phoneSearch));
    });
  }, [requestFilter, requests, search]);

  const openApproval = (request: SupportRequest) => {
    const suggestedAmount = getSuggestedSupportApprovalAmount(request);

    setSelectedRequest(null);
    setApprovalRequest(request);
    setApproval({
      amount: String(suggestedAmount || ''),
      serviceFeePercent: '25',
      days: '30',
      scheduleType: 'FIJO',
      startDate: getTodayInput(),
    });
  };

  const approveRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (!approvalRequest || busy) return;
    const approvedAmount = Number(approval.amount);
    const serviceFeePercent = Number(approval.serviceFeePercent);
    const days = Number(approval.days);
    const approvalError = validateSupportApprovalAmount({
      approvedAmount,
      requestedAmount: approvalRequest.requestedAmount,
      availableAmountSnapshot: approvalRequest.availableAmountSnapshot,
    });

    if (approvalError) return toast.error(approvalError);
    if (!Number.isFinite(serviceFeePercent) || serviceFeePercent < 0) return toast.error('Ingresa un porcentaje válido.');
    if (!Number.isInteger(days) || days < 1 || days > 365) return toast.error('Los días deben estar entre 1 y 365.');
    if (!approval.startDate) return toast.error('Selecciona una fecha de inicio.');

    setBusy(true);
    try {
      const existingSnapshot = await getDocs(
        query(
          collection(db_client, 'support_agreements'),
          where('applicantUid', '==', approvalRequest.applicantUid)
        )
      );
      const hasActiveAgreement = existingSnapshot.docs.some((item) =>
        ACTIVE_AGREEMENT_STATUSES.has(String(item.data().status))
      );
      if (hasActiveAgreement) throw new Error('El Ranger ya tiene un apoyo activo.');

      const totalCents = calculateTotalReturnCents(approvedAmount, serviceFeePercent);
      const totalReturnAmount = fromCents(totalCents);
      const startDate = parseLocalDate(approval.startDate);
      const schedule = buildSchedule(totalCents, days, approval.scheduleType, startDate);
      const agreementRef = doc(collection(db_client, 'support_agreements'));
      const requestRef = doc(db_client, 'support_requests', approvalRequest.id);
      const adminReference = getAdminReference();
      const batch = writeBatch(db_client);
      const endDate = schedule[schedule.length - 1].dueDate;

      batch.set(agreementRef, {
        id: agreementRef.id,
        requestId: approvalRequest.id,
        applicantUid: approvalRequest.applicantUid,
        applicantType: 'RANGER',
        applicantName: approvalRequest.applicantName || '',
        applicantDni: approvalRequest.applicantDni || '',
        applicantPhone: approvalRequest.applicantPhone || '',
        rangerRef: approvalRequest.rangerRef || null,
        agencyRef: approvalRequest.agencyRef || null,
        approvedAmount: fromCents(toCents(approvedAmount)),
        serviceFeePercent,
        totalReturnAmount,
        totalReturned: 0,
        pendingReturnAmount: totalReturnAmount,
        days,
        scheduleType: approval.scheduleType,
        status: 'ACTIVO',
        startDate: Timestamp.fromDate(startDate),
        endDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(requestRef, {
        status: 'APROBADO',
        reviewedAt: serverTimestamp(),
        reviewedBy: adminReference,
        updatedAt: serverTimestamp(),
      });

      schedule.forEach((entry) => {
        const dailyReturnRef = doc(collection(agreementRef, 'daily_returns'));
        batch.set(dailyReturnRef, {
          id: dailyReturnRef.id,
          agreementId: agreementRef.id,
          dayNumber: entry.dayNumber,
          dueDate: entry.dueDate,
          amount: entry.amount,
          status: 'PENDIENTE',
          proofImageUrl: '',
          operationCode: '',
          userComment: '',
          adminObservation: '',
          uploadedAt: null,
          verifiedAt: null,
          verifiedBy: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      setApprovalRequest(null);
      toast.success('Solicitud aprobada y cronograma creado.');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'No se pudo aprobar la solicitud.');
    } finally {
      setBusy(false);
    }
  };

  const saveObservation = async (event: FormEvent) => {
    event.preventDefault();
    if (!observationAction || busy) return;
    const value = observation.trim();
    if (!value) return toast.error('La observación es obligatoria.');
    setBusy(true);
    try {
      if (observationAction.type === 'REJECT_REQUEST') {
        await updateDoc(doc(db_client, 'support_requests', observationAction.request.id), {
          status: 'RECHAZADO',
          adminObservation: value,
          reviewedAt: serverTimestamp(),
          reviewedBy: getAdminReference(),
          updatedAt: serverTimestamp(),
        });
        toast.success('Solicitud rechazada.');
      } else if (observationAction.type === 'REQUEST_INFO') {
        await updateDoc(doc(db_client, 'support_requests', observationAction.request.id), {
          status: 'EN_REVISION',
          adminObservation: value,
          updatedAt: serverTimestamp(),
        });
        toast.success('La solicitud quedó en revisión.');
      } else {
        await updateDoc(
          doc(
            db_client,
            'support_agreements',
            observationAction.agreement.id,
            'daily_returns',
            observationAction.dailyReturn.id
          ),
          {
            status: 'OBSERVADO',
            adminObservation: value,
            updatedAt: serverTimestamp(),
          }
        );
        toast.success('Devolución observada.');
      }
      setObservationAction(null);
      setObservation('');
      setSelectedRequest(null);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo guardar la observación.');
    } finally {
      setBusy(false);
    }
  };

  const verifyReturn = async (
    agreement: SupportAgreement,
    dailyReturn: DailyReturn,
    manualOperationCode?: string
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      const agreementRef = doc(db_client, 'support_agreements', agreement.id);
      const dailyReturnRef = doc(agreementRef, 'daily_returns', dailyReturn.id);
      await runTransaction(db_client, async (transaction) => {
        const returnSnapshot = await transaction.get(dailyReturnRef);
        const agreementSnapshot = await transaction.get(agreementRef);
        if (!returnSnapshot.exists() || !agreementSnapshot.exists()) {
          throw new Error('No se encontró la devolución o el apoyo.');
        }
        const currentReturn = returnSnapshot.data();
        if (currentReturn.status === 'VERIFICADO') {
          throw new Error('Esta devolución ya fue verificada.');
        }
        const currentAgreement = agreementSnapshot.data();
        const totalCents = toCents(Number(currentAgreement.totalReturnAmount || 0));
        const returnedCents = toCents(Number(currentAgreement.totalReturned || 0));
        const amountCents = toCents(Number(currentReturn.amount || 0));
        const newReturnedCents = returnedCents + amountCents;
        const pendingCents = Math.max(totalCents - newReturnedCents, 0);

        transaction.update(dailyReturnRef, {
          status: 'VERIFICADO',
          verifiedAt: serverTimestamp(),
          verifiedBy: getAdminReference(),
          updatedAt: serverTimestamp(),
          ...(manualOperationCode !== undefined
            ? {
                operationCode: manualOperationCode.trim(),
                userComment: 'Registro manual desde el panel administrativo',
                uploadedAt: serverTimestamp(),
              }
            : {}),
        });
        transaction.update(agreementRef, {
          totalReturned: fromCents(newReturnedCents),
          pendingReturnAmount: fromCents(pendingCents),
          status: pendingCents <= 0 ? 'COMPLETADO' : 'ACTIVO',
          updatedAt: serverTimestamp(),
        });
      });
      toast.success('Devolución verificada.');
      if (manualOperationCode !== undefined) {
        setManualAgreement(null);
        setManualReturn({ dailyReturnId: '', operationCode: '' });
      }
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'No se pudo verificar la devolución.');
    } finally {
      setBusy(false);
    }
  };

  const submitManualReturn = async (event: FormEvent) => {
    event.preventDefault();
    if (!manualAgreement) return;
    const dailyReturn = (returnsByAgreement[manualAgreement.id] || []).find(
      (item) => item.id === manualReturn.dailyReturnId
    );
    if (!dailyReturn) return toast.error('Selecciona una devolución del cronograma.');
    await verifyReturn(manualAgreement, dailyReturn, manualReturn.operationCode);
  };

  const analyzeRequestStatus = async (request: SupportRequest) => {
    if (busy) return;

    setBusy(true);
    try {
      let agreementDocs = (
        await getDocs(
          query(
            collection(db_client, 'support_agreements'),
            where('requestId', '==', request.id)
          )
        )
      ).docs;

      if (agreementDocs.length === 0 && request.applicantUid) {
        agreementDocs = (
          await getDocs(
            query(
              collection(db_client, 'support_agreements'),
              where('applicantUid', '==', request.applicantUid)
            )
          )
        ).docs;
      }

      if (agreementDocs.length === 0) {
        throw new Error('No se encontró un apoyo asociado a esta solicitud.');
      }

      const agreementDoc =
        agreementDocs.find((item) => item.data().requestId === request.id) ||
        agreementDocs.find((item) =>
          ACTIVE_AGREEMENT_STATUSES.has(String(item.data().status)) ||
          ['COMPLETADO', 'CERRADO'].includes(String(item.data().status))
        ) ||
        agreementDocs[0];

      const agreementData = agreementDoc.data();
      const agreementRef = doc(db_client, 'support_agreements', agreementDoc.id);
      const dailyReturnsSnapshot = await getDocs(
        collection(agreementRef, 'daily_returns')
      );

      if (dailyReturnsSnapshot.empty) {
        throw new Error('El cronograma aún no tiene registros para analizar.');
      }

      const dailyReturns = dailyReturnsSnapshot.docs.map((item) =>
        mapDailyReturn(item.id, agreementDoc.id, item.data())
      );
      const expectedDays = Number(agreementData.days || dailyReturns.length);
      const hasCompleteSchedule =
        Number.isFinite(expectedDays) &&
        expectedDays > 0 &&
        dailyReturns.length >= expectedDays;
      const allVerified = dailyReturns.every(
        (dailyReturn) => dailyReturn.status === 'VERIFICADO'
      );
      const verifiedCents = dailyReturns.reduce(
        (sum, dailyReturn) =>
          dailyReturn.status === 'VERIFICADO'
            ? sum + toCents(Number(dailyReturn.amount || 0))
            : sum,
        0
      );
      const totalCents = toCents(Number(agreementData.totalReturnAmount || 0));
      const canComplete = hasCompleteSchedule && allVerified;
      const returnedCents = canComplete
        ? Math.max(verifiedCents, totalCents)
        : verifiedCents;
      const pendingCents = canComplete
        ? 0
        : Math.max(totalCents - verifiedCents, 0);

      const batch = writeBatch(db_client);
      batch.update(agreementRef, {
        requestId: agreementData.requestId || request.id,
        totalReturned: fromCents(returnedCents),
        pendingReturnAmount: fromCents(pendingCents),
        status: canComplete ? 'COMPLETADO' : 'ACTIVO',
        updatedAt: serverTimestamp(),
      });

      if (canComplete) {
        batch.update(doc(db_client, 'support_requests', request.id), {
          status: 'COMPLETADO',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      if (!hasCompleteSchedule) {
        toast('El cronograma todavía no tiene todos los registros esperados.', {
          icon: 'ℹ️',
        });
        return;
      }

      if (!allVerified) {
        toast('Aún hay devoluciones pendientes de verificar.', {
          icon: 'ℹ️',
        });
        return;
      }

      toast.success('Solicitud completada.');
      setSelectedRequest(null);
      setActiveTab('APOYOS_COMPLETADOS');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'No se pudo analizar el estado.');
    } finally {
      setBusy(false);
    }
  };

  const closeAgreement = async (agreement: SupportAgreement) => {
    if (Number(agreement.pendingReturnAmount || 0) > 0 || busy) return;
    setBusy(true);
    try {
      await updateDoc(doc(db_client, 'support_agreements', agreement.id), {
        status: 'COMPLETADO',
        updatedAt: serverTimestamp(),
      });
      toast.success('Apoyo completado.');
    } catch (error) {
      console.error(error);
      toast.error('No se pudo completar el apoyo.');
    } finally {
      setBusy(false);
    }
  };

  const loading = requestsLoading || agreementsLoading;

  const renderSummary = () => (
    <div className='space-y-6'>
      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        <StatCard label='Solicitudes pendientes' value={stats.pendingRequests} accent='amber' />
        <StatCard label='En revisión' value={stats.inReview} accent='amber' />
        <StatCard label='Apoyos activos' value={stats.active} accent='blue' />
        <StatCard label='Completados' value={stats.completed} accent='green' />
        <StatCard label='Monto entregado' value={currencyFormat(stats.delivered)} accent='purple' />
        <StatCard label='Monto recuperado' value={currencyFormat(stats.returned)} accent='green' />
        <StatCard label='Saldo pendiente' value={currencyFormat(stats.pending)} accent='blue' />
      </div>
      {requests.length === 0 && agreements.length === 0 && (
        <EmptyState message='Aún no hay solicitudes ni apoyos registrados.' />
      )}
    </div>
  );

  const renderRequests = () => (
    <div className='space-y-4'>
      <div className='flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between'>
        <div className='relative w-full lg:max-w-md'>
          <FaSearch className='absolute left-3 top-3.5 text-gray-400' />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder='Buscar por nombre, DNI o celular'
            className='input input-bordered w-full pl-10'
          />
        </div>
        <div className='flex flex-wrap gap-2'>
          {REQUEST_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type='button'
              onClick={() => setRequestFilter(filter.value)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                requestFilter === filter.value ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      {filteredRequests.length === 0 ? (
        <EmptyState message={requests.length === 0 ? 'No hay solicitudes registradas.' : 'No hay solicitudes que coincidan con los filtros.'} />
      ) : (
        <div className='overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm'>
          <table className='w-full'>
            <thead className='bg-gray-50'><tr>
              {[
                'Foto',
                'Ranger',
                'DNI',
                'Celular',
                'Monto solicitado',
                'Monto disponible',
                'Base evaluada',
                'Fecha cálculo',
                'Fecha solicitud',
                'Estado',
                'Acciones',
              ].map((header) => <th key={header} className={tableHeaderClass}>{header}</th>)}
            </tr></thead>
            <tbody className='divide-y divide-gray-100'>
              {filteredRequests.map((request) => (
                <tr key={request.id} className='hover:bg-gray-50'>
                  <td className={tableCellClass}>
                    <img src={request.applicantPhoto || '/Usuario.png'} alt={request.applicantName || 'Ranger'} className='h-10 w-10 rounded-full border object-cover' />
                  </td>
                  <td className={`${tableCellClass} font-semibold text-gray-900`}>{request.applicantName || '-'}</td>
                  <td className={tableCellClass}>{request.applicantDni || '-'}</td>
                  <td className={tableCellClass}>{request.applicantPhone || '-'}</td>
                  <td className={`${tableCellClass} font-semibold`}>{currencyFormat(Number(request.requestedAmount || 0))}</td>
                  <td className={`${tableCellClass} font-semibold text-blue-700`}>{hasAvailabilitySnapshot(request) ? formatPen(request.availableAmountSnapshot) : '-'}</td>
                  <td className={tableCellClass}>{formatOptionalPen(request.eligibilityBaseAmountSnapshot)}</td>
                  <td className={tableCellClass}>{formatSupportDateTime(request.eligibilityCalculatedAtSnapshot)}</td>
                  <td className={tableCellClass}>{formatDate(request.createdAt)}</td>
                  <td className={tableCellClass}><StatusBadge status={request.status} kind='request' /></td>
                  <td className={tableCellClass}>
                    <button type='button' onClick={() => setSelectedRequest(request)} className='btn btn-outline btn-sm'><FaEye className='mr-2' />Ver</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const renderAgreements = () => (
    activeAgreements.length === 0 ? (
      <EmptyState message='No hay apoyos activos.' />
    ) : (
      <div className='overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm'>
        <table className='w-full'>
          <thead className='bg-gray-50'><tr>
            {['Ranger', 'Monto aprobado', 'Total devuelto', 'Saldo pendiente', 'Próxima devolución', 'Estado', 'Acciones'].map((header) => <th key={header} className={tableHeaderClass}>{header}</th>)}
          </tr></thead>
          <tbody className='divide-y divide-gray-100'>
            {activeAgreements.map((agreement) => {
              const nextReturn = getNextReturn(returnsByAgreement[agreement.id] || []);
              return (
                <tr key={agreement.id} className='hover:bg-gray-50'>
                  <td className={`${tableCellClass} font-semibold text-gray-900`}>{agreement.applicantName || '-'}</td>
                  <td className={tableCellClass}>{currencyFormat(Number(agreement.approvedAmount || 0))}</td>
                  <td className={tableCellClass}>{currencyFormat(Number(agreement.totalReturned || 0))}</td>
                  <td className={`${tableCellClass} font-semibold`}>{currencyFormat(Number(agreement.pendingReturnAmount || 0))}</td>
                  <td className={tableCellClass}>{nextReturn ? `${formatDate(nextReturn.dueDate)} · ${currencyFormat(Number(nextReturn.amount || 0))}` : '-'}</td>
                  <td className={tableCellClass}><StatusBadge status={agreement.status} kind='agreement' /></td>
                  <td className={tableCellClass}><button type='button' onClick={() => setSelectedAgreement(agreement)} className='btn btn-outline btn-sm'><FaEye className='mr-2' />Ver</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )
  );

  const renderCompletedAgreements = () => (
    completedAgreements.length === 0 ? (
      <EmptyState message='No hay apoyos completados.' />
    ) : (
      <div className='overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm'>
        <table className='w-full'>
          <thead className='bg-gray-50'><tr>
            {['Ranger', 'Monto aprobado', 'Total devuelto', 'Fecha final', 'Estado', 'Acciones'].map((header) => <th key={header} className={tableHeaderClass}>{header}</th>)}
          </tr></thead>
          <tbody className='divide-y divide-gray-100'>
            {completedAgreements.map((agreement) => (
              <tr key={agreement.id} className='hover:bg-gray-50'>
                <td className={`${tableCellClass} font-semibold text-gray-900`}>{agreement.applicantName || '-'}</td>
                <td className={tableCellClass}>{currencyFormat(Number(agreement.approvedAmount || 0))}</td>
                <td className={tableCellClass}>{currencyFormat(Number(agreement.totalReturned || 0))}</td>
                <td className={tableCellClass}>{formatDate(agreement.updatedAt || agreement.endDate)}</td>
                <td className={tableCellClass}><StatusBadge status={agreement.status} kind='agreement' /></td>
                <td className={tableCellClass}><button type='button' onClick={() => setSelectedAgreement(agreement)} className='btn btn-outline btn-sm'><FaEye className='mr-2' />Ver</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  );

  const renderReturns = () => {
    if (returnsLoading) return <LoadingState message='Cargando devoluciones...' />;
    if (returnsInReview.length === 0) return <EmptyState message='No hay devoluciones en revisión.' />;
    return (
      <div className='overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm'>
        <table className='w-full'>
          <thead className='bg-gray-50'><tr>
            {['Ranger', 'Día', 'Monto', 'Fecha', 'Captura', 'Código operación', 'Comentario', 'Acciones'].map((header) => <th key={header} className={tableHeaderClass}>{header}</th>)}
          </tr></thead>
          <tbody className='divide-y divide-gray-100'>
            {returnsInReview.map((dailyReturn) => {
              const agreement = agreementMap.get(dailyReturn.agreementId);
              if (!agreement) return null;
              return (
                <tr key={`${dailyReturn.agreementId}-${dailyReturn.id}`} className='hover:bg-gray-50'>
                  <td className={`${tableCellClass} font-semibold text-gray-900`}>{agreement.applicantName || '-'}</td>
                  <td className={tableCellClass}>{dailyReturn.dayNumber}</td>
                  <td className={`${tableCellClass} font-semibold`}>{currencyFormat(Number(dailyReturn.amount || 0))}</td>
                  <td className={tableCellClass}>{formatDate(dailyReturn.uploadedAt || dailyReturn.dueDate)}</td>
                  <td className={tableCellClass}>{dailyReturn.proofImageUrl ? <a href={dailyReturn.proofImageUrl} target='_blank' rel='noreferrer' className='font-semibold text-blue-600 hover:underline'>Ver captura</a> : '-'}</td>
                  <td className={tableCellClass}>{dailyReturn.operationCode || '-'}</td>
                  <td className='max-w-[240px] px-4 py-3 text-sm text-gray-700'><span className='line-clamp-2'>{dailyReturn.userComment || '-'}</span></td>
                  <td className={tableCellClass}>
                    <div className='flex gap-2'>
                      <button type='button' disabled={busy} onClick={() => verifyReturn(agreement, dailyReturn)} className='btn btn-success btn-sm text-white'><FaCheck className='mr-1' />Verificar</button>
                      <button type='button' disabled={busy} onClick={() => { setObservation(''); setObservationAction({ type: 'OBSERVE_RETURN', agreement, dailyReturn }); }} className='btn btn-outline btn-sm'>Observar</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderReports = () => (
    <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
      <StatCard label='Monto entregado' value={currencyFormat(stats.delivered)} accent='purple' />
      <StatCard label='Monto recuperado' value={currencyFormat(stats.returned)} accent='green' />
      <StatCard label='Saldo pendiente' value={currencyFormat(stats.pending)} accent='blue' />
      <StatCard label='Apoyos activos' value={stats.active} accent='blue' />
      <StatCard label='Completados' value={stats.completed} accent='green' />
      <StatCard label='Devoluciones observadas' value={stats.observedReturns} accent='amber' />
    </div>
  );

  const renderContent = () => {
    if (loading) return <LoadingState />;
    if (loadError && requests.length === 0 && agreements.length === 0) return <ErrorMessage>{loadError}</ErrorMessage>;
    if (activeTab === 'RESUMEN') return renderSummary();
    if (activeTab === 'SOLICITUDES') return renderRequests();
    if (activeTab === 'APOYOS') return renderAgreements();
    if (activeTab === 'APOYOS_COMPLETADOS') return renderCompletedAgreements();
    if (activeTab === 'DEVOLUCIONES') return renderReturns();
    return renderReports();
  };

  const selectedAgreementReturns = selectedAgreement ? returnsByAgreement[selectedAgreement.id] || [] : [];
  const selectedAgreementIsCompleted = selectedAgreement
    ? ['COMPLETADO', 'CERRADO'].includes(selectedAgreement.status)
    : false;
  const selectedProgress = selectedAgreement && Number(selectedAgreement.totalReturnAmount || 0) > 0
    ? Math.min((Number(selectedAgreement.totalReturned || 0) / Number(selectedAgreement.totalReturnAmount)) * 100, 100)
    : 0;
  const manualOptions = manualAgreement
    ? (returnsByAgreement[manualAgreement.id] || []).filter((item) => item.status !== 'VERIFICADO')
    : [];

  return (
    <Dashboard>
      <Head><title>Fondo de Apoyo</title></Head>
      <main className='min-w-0 pb-10'>
        <div className='mb-6 flex items-center gap-3'>
          <span className='rounded-xl bg-blue-100 p-3 text-2xl text-blue-700'><FaHandHoldingUsd /></span>
          <div><h1 className='text-2xl font-bold text-gray-900'>Fondo de Apoyo</h1><p className='text-sm text-gray-500'>Gestión de solicitudes, apoyos y devoluciones.</p></div>
        </div>
        <div className='mb-6 overflow-x-auto border-b border-gray-200'>
          <div className='flex min-w-max gap-1'>
            {TABS.map((tab) => (
              <button key={tab.id} type='button' onClick={() => setActiveTab(tab.id)} className={`border-b-2 px-4 py-3 text-sm font-semibold ${activeTab === tab.id ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        {renderContent()}
      </main>

      {selectedRequest && (
        <Modal title='Detalle de la solicitud' onClose={() => setSelectedRequest(null)} wide>
          <div className='grid gap-6 md:grid-cols-[220px_1fr]'>
            <div>
              <img src={selectedRequest.applicantPhoto || '/Usuario.png'} alt={selectedRequest.applicantName || 'Ranger'} className='h-52 w-full rounded-xl border object-cover' />
              <div className='mt-3 text-center'><StatusBadge status={selectedRequest.status} kind='request' /></div>
            </div>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Detail label='Nombre completo' value={selectedRequest.applicantName || '-'} />
              <Detail label='DNI' value={selectedRequest.applicantDni || '-'} />
              <Detail label='Celular' value={selectedRequest.applicantPhone || '-'} />
              <Detail label='Agencia' value={getReferenceId(selectedRequest.agencyRef)} />
              <Detail label='Monto solicitado' value={currencyFormat(Number(selectedRequest.requestedAmount || 0))} />
              <Detail label='Método preferido' value={selectedRequest.preferredMethod || '-'} />
              <Detail label='Motivo' value={selectedRequest.reason || '-'} full />
              <Detail label='Garantía ofrecida' value={selectedRequest.guaranteeType || '-'} />
              <Detail label='Descripción de garantía' value={selectedRequest.guaranteeDescription || '-'} full />
              <Detail label='Observación admin' value={selectedRequest.adminObservation || '-'} full />
              {selectedRequest.guaranteeImageUrl && <div className='sm:col-span-2'><p className='mb-2 text-xs font-semibold uppercase text-gray-500'>Imagen adjunta</p><a href={selectedRequest.guaranteeImageUrl} target='_blank' rel='noreferrer'><img src={selectedRequest.guaranteeImageUrl} alt='Garantía adjunta' className='max-h-64 rounded-xl border object-contain' /></a></div>}
            </div>
          </div>
          <div className='mt-6'>
            <SupportRequestSnapshotDetail request={selectedRequest} />
          </div>
          {['SOLICITADO', 'EN_REVISION'].includes(selectedRequest.status) && (
            <div className='mt-6 flex flex-wrap justify-end gap-2 border-t pt-5'>
              <button type='button' onClick={() => { setObservation(''); setObservationAction({ type: 'REQUEST_INFO', request: selectedRequest }); }} className='btn btn-outline'>Solicitar información</button>
              <button type='button' onClick={() => { setObservation(''); setObservationAction({ type: 'REJECT_REQUEST', request: selectedRequest }); }} className='btn btn-error text-white'>Rechazar</button>
              <button type='button' onClick={() => openApproval(selectedRequest)} className='btn btn-success text-white'>Aprobar</button>
            </div>
          )}
          {selectedRequest.status === 'APROBADO' && (
            <div className='mt-6 flex flex-wrap justify-end gap-2 border-t pt-5'>
              <button type='button' disabled={busy} onClick={() => analyzeRequestStatus(selectedRequest)} className='btn btn-primary'>
                {busy ? 'Analizando...' : 'Analizar estado'}
              </button>
            </div>
          )}
        </Modal>
      )}

      {approvalRequest && (
        <Modal title={`Aprobar solicitud de ${approvalRequest.applicantName || 'Ranger'}`} onClose={() => !busy && setApprovalRequest(null)}>
          <form onSubmit={approveRequest} className='space-y-4'>
            <SupportRequestSnapshotDetail request={approvalRequest} />
            <FormField label='Monto aprobado'><input type='number' min='0.01' step='0.01' required value={approval.amount} onChange={(event) => setApproval((current) => ({ ...current, amount: event.target.value }))} className='input input-bordered w-full' /></FormField>
            <FormField label='Porcentaje de cargo interno'><input type='number' min='0' step='0.01' required value={approval.serviceFeePercent} onChange={(event) => setApproval((current) => ({ ...current, serviceFeePercent: event.target.value }))} className='input input-bordered w-full' /></FormField>
            <FormField label='Días'><input type='number' min='1' max='365' step='1' required value={approval.days} onChange={(event) => setApproval((current) => ({ ...current, days: event.target.value }))} className='input input-bordered w-full' /></FormField>
            <FormField label='Tipo de cronograma'><select value={approval.scheduleType} onChange={(event) => setApproval((current) => ({ ...current, scheduleType: event.target.value as 'FIJO' | 'DECRECIENTE' }))} className='select select-bordered w-full'><option value='FIJO'>Fijo</option><option value='DECRECIENTE'>Decreciente</option></select></FormField>
            <FormField label='Fecha de inicio'><input type='date' required value={approval.startDate} onChange={(event) => setApproval((current) => ({ ...current, startDate: event.target.value }))} className='input input-bordered w-full' /></FormField>
            <div className='rounded-lg bg-blue-50 p-3 text-sm text-blue-800'>Total programado: <strong>{currencyFormat(fromCents(calculateTotalReturnCents(Number(approval.amount || 0), Number(approval.serviceFeePercent || 0))))}</strong></div>
            <div className='flex justify-end gap-2 pt-2'><button type='button' disabled={busy} onClick={() => setApprovalRequest(null)} className='btn btn-ghost'>Cancelar</button><button type='submit' disabled={busy} className='btn btn-success text-white'>{busy ? 'Guardando...' : 'Confirmar aprobación'}</button></div>
          </form>
        </Modal>
      )}

      {observationAction && (
        <Modal title={observationAction.type === 'REJECT_REQUEST' ? 'Rechazar solicitud' : observationAction.type === 'REQUEST_INFO' ? 'Solicitar información' : 'Observar devolución'} onClose={() => !busy && setObservationAction(null)}>
          <form onSubmit={saveObservation} className='space-y-4'>
            <FormField label='Observación obligatoria'><textarea required rows={5} value={observation} onChange={(event) => setObservation(event.target.value)} className='textarea textarea-bordered w-full' placeholder='Escribe el detalle para el Ranger.' /></FormField>
            <div className='flex justify-end gap-2'><button type='button' disabled={busy} onClick={() => setObservationAction(null)} className='btn btn-ghost'>Cancelar</button><button type='submit' disabled={busy} className='btn btn-primary'>{busy ? 'Guardando...' : 'Guardar'}</button></div>
          </form>
        </Modal>
      )}

      {selectedAgreement && (
        <Modal title='Detalle del apoyo' onClose={() => setSelectedAgreement(null)} wide>
          <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
            <Detail label='Ranger' value={selectedAgreement.applicantName || '-'} />
            <Detail label='DNI' value={selectedAgreement.applicantDni || '-'} />
            <Detail label='Celular' value={selectedAgreement.applicantPhone || '-'} />
            <Detail label='Agencia' value={getReferenceId(selectedAgreement.agencyRef)} />
            <Detail label='Monto aprobado' value={currencyFormat(Number(selectedAgreement.approvedAmount || 0))} />
            <Detail label='Total programado' value={currencyFormat(Number(selectedAgreement.totalReturnAmount || 0))} />
            <Detail label='Total devuelto' value={currencyFormat(Number(selectedAgreement.totalReturned || 0))} />
            <Detail label='Saldo pendiente' value={currencyFormat(Number(selectedAgreement.pendingReturnAmount || 0))} />
          </div>
          <div className='my-6'><div className='mb-2 flex justify-between text-sm font-semibold text-gray-600'><span>Progreso</span><span>{selectedProgress.toFixed(1)}%</span></div><progress className='progress progress-success w-full' value={selectedProgress} max='100' /></div>
          <div className='mb-4 flex flex-wrap justify-between gap-2'>
            <h3 className='text-lg font-bold text-gray-900'>Cronograma</h3>
            {!selectedAgreementIsCompleted && (
              <div className='flex gap-2'>
                <button type='button' onClick={() => { setManualAgreement(selectedAgreement); setManualReturn({ dailyReturnId: '', operationCode: '' }); }} className='btn btn-primary btn-sm'>Registrar devolución manual</button>
                {Number(selectedAgreement.pendingReturnAmount || 0) <= 0 && <button type='button' disabled={busy} onClick={() => closeAgreement(selectedAgreement)} className='btn btn-success btn-sm text-white'>Cerrar apoyo</button>}
              </div>
            )}
          </div>
          {returnsLoading ? <LoadingState message='Cargando cronograma...' /> : selectedAgreementReturns.length === 0 ? <EmptyState message='El cronograma aún no tiene registros.' /> : (
            <div className='max-h-[360px] overflow-auto rounded-xl border'><table className='w-full'><thead className='sticky top-0 bg-gray-50'><tr>{['Día', 'Fecha', 'Monto', 'Estado', 'Código', 'Observación'].map((header) => <th key={header} className={tableHeaderClass}>{header}</th>)}</tr></thead><tbody className='divide-y'>{selectedAgreementReturns.map((item) => <tr key={item.id}><td className={tableCellClass}>{item.dayNumber}</td><td className={tableCellClass}>{formatDate(item.dueDate)}</td><td className={tableCellClass}>{currencyFormat(Number(item.amount || 0))}</td><td className={tableCellClass}><StatusBadge status={item.status} kind='return' /></td><td className={tableCellClass}>{item.operationCode || '-'}</td><td className='px-4 py-3 text-sm text-gray-700'>{item.adminObservation || '-'}</td></tr>)}</tbody></table></div>
          )}
        </Modal>
      )}

      {manualAgreement && (
        <Modal title='Registrar devolución manual' onClose={() => !busy && setManualAgreement(null)}>
          <form onSubmit={submitManualReturn} className='space-y-4'>
            <FormField label='Día del cronograma'><select required value={manualReturn.dailyReturnId} onChange={(event) => setManualReturn((current) => ({ ...current, dailyReturnId: event.target.value }))} className='select select-bordered w-full'><option value=''>Seleccionar</option>{manualOptions.map((item) => <option key={item.id} value={item.id}>Día {item.dayNumber} · {formatDate(item.dueDate)} · {currencyFormat(Number(item.amount || 0))}</option>)}</select></FormField>
            <FormField label='Código de operación (opcional)'><input value={manualReturn.operationCode} onChange={(event) => setManualReturn((current) => ({ ...current, operationCode: event.target.value }))} className='input input-bordered w-full' /></FormField>
            {manualOptions.length === 0 && <p className='rounded-lg bg-gray-100 p-3 text-sm text-gray-600'>No hay devoluciones pendientes para registrar.</p>}
            <div className='flex justify-end gap-2'><button type='button' disabled={busy} onClick={() => setManualAgreement(null)} className='btn btn-ghost'>Cancelar</button><button type='submit' disabled={busy || manualOptions.length === 0} className='btn btn-primary'>{busy ? 'Guardando...' : 'Registrar'}</button></div>
          </form>
        </Modal>
      )}
    </Dashboard>
  );
};

const Detail = ({ label, value, full = false }: { label: string; value: ReactNode; full?: boolean }) => (
  <div className={full ? 'sm:col-span-2' : ''}><p className='text-xs font-semibold uppercase tracking-wide text-gray-500'>{label}</p><div className='mt-1 break-words text-sm font-medium text-gray-900'>{value}</div></div>
);

const FormField = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className='block'><span className='mb-1.5 block text-sm font-semibold text-gray-700'>{label}</span>{children}</label>
);

export default FondoApoyoPage;

